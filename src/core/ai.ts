/**
 * ИИ аниматроников.
 *
 * Общая модель (как в FNAF 1):
 *   — раз в BALANCE.moveCheckMs аниматроник бросает d20 против своего aiLevel;
 *   — успех — шаг по маршруту камер;
 *   — с последней камеры маршрута он подходит к двери и ждёт окно реакции;
 *   — закрытая дверь отбрасывает его в начало маршрута с откатом.
 *
 * Особые механики:
 *   • Магпулба — 4 стадии в укрытии CAM 12; взгляд на его камеру сбрасывает
 *     стадии, игнорирование — рывок в правую дверь.
 *   • Рафа — телепорт между камерами, атака с непредсказуемой двери,
 *     включённый свет заставляет отступить.
 *   • Тома — не ходит к дверям, периодически саботирует энергию и планшет.
 */

import type {
  AnimatronicId,
  AnimatronicSnapshot,
  CameraId,
  DoorSide,
  GameEventMap,
  NightConfig,
  SoundKey,
} from '../types/game';
import { ANIMATRONICS, BALANCE } from './config';
import type { EventBus } from './EventBus';
import type { Rng } from './rng';

export interface AIWorld {
  activeCamera: CameraId;
  tabletUp: boolean;
  doorClosed(side: DoorSide): boolean;
  lightOn(side: DoorSide): boolean;
}

type UnitState = 'idle' | 'atDoor' | 'retreating';

interface Unit {
  def: (typeof ANIMATRONICS)[number];
  aiLevel: number;
  index: number;
  state: UnitState;
  moveTimer: number;
  doorTimer: number;
  cooldown: number;
  /** Стадии Магпулбы 0..4. */
  stage: number;
  stageTimer: number;
  rushTimer: number;
  side: DoorSide;
  sabotageTimer: number;
  sabotageRemaining: number;
}

export class Animatronics {
  private readonly units: Unit[];
  private readonly bus: EventBus<GameEventMap>;
  private readonly rng: Rng;

  constructor(bus: EventBus<GameEventMap>, rng: Rng) {
    this.bus = bus;
    this.rng = rng;
    this.units = ANIMATRONICS.map((def) => ({
      def,
      aiLevel: 0,
      index: 0,
      state: 'idle',
      moveTimer: 0,
      doorTimer: 0,
      cooldown: 0,
      stage: 0,
      stageTimer: BALANCE.magpulba.stageIntervalMs,
      rushTimer: 0,
      side: 'right',
      sabotageTimer: BALANCE.thoma.sabotageIntervalMs,
      sabotageRemaining: 0,
    }));
  }

  reset(config: NightConfig): void {
    for (const unit of this.units) {
      unit.aiLevel = config.aiLevels[unit.def.id];
      unit.index = 0;
      unit.state = 'idle';
      unit.moveTimer = BALANCE.moveCheckMs * this.speed(unit);
      unit.doorTimer = 0;
      unit.cooldown = 0;
      unit.stage = 0;
      unit.stageTimer = BALANCE.magpulba.stageIntervalMs;
      unit.rushTimer = 0;
      unit.side = 'right';
      unit.sabotageTimer = BALANCE.thoma.sabotageIntervalMs;
      unit.sabotageRemaining = 0;
    }
  }

  get sabotageActive(): boolean {
    return this.units.some((u) => u.sabotageRemaining > 0);
  }

  get sabotage(): { by: AnimatronicId; active: boolean; remainingMs: number } | null {
    const unit = this.units.find((u) => u.sabotageRemaining > 0);
    if (!unit) return null;
    return { by: unit.def.id, active: true, remainingMs: Math.max(0, unit.sabotageRemaining) };
  }

  /** Стоит ли аниматроник прямо сейчас на указанной камере. */
  hasOnCamera(id: AnimatronicId, camera: CameraId): boolean {
    const unit = this.units.find((u) => u.def.id === id);
    if (!unit || unit.state === 'atDoor') return false;
    if (unit.def.id === 'magpulba') {
      return unit.rushTimer <= 0 && camera === 'CAM12';
    }
    return unit.def.route[unit.index] === camera;
  }

  /**
   * Шаг ИИ. Возвращает id того, кто добрался до игрока (скример), либо null.
   */
  update(dtMs: number, world: AIWorld): AnimatronicId | null {
    for (const unit of this.units) {
      if (unit.aiLevel <= 0) {
        unit.state = 'idle';
        continue;
      }

      switch (unit.def.id) {
        case 'magpulba': {
          const attacker = this.updateMagpulba(unit, dtMs, world);
          if (attacker) return attacker;
          break;
        }
        case 'rapha': {
          const attacker = this.updateRapha(unit, dtMs, world);
          if (attacker) return attacker;
          break;
        }
        case 'thoma': {
          this.updateThoma(unit, dtMs, world);
          break;
        }
        default: {
          const attacker = this.updateWalker(unit, dtMs, world);
          if (attacker) return attacker;
        }
      }
    }
    return null;
  }

  getSnapshots(): AnimatronicSnapshot[] {
    return this.units.map((u) => {
      const rushing = u.rushTimer > 0;
      const atDoor = u.state === 'atDoor';

      let camera: CameraId | null;
      if (atDoor || rushing) camera = null;
      else if (u.def.id === 'magpulba') camera = 'CAM12';
      else camera = u.def.route[u.index];

      let activity: AnimatronicSnapshot['activity'];
      if (atDoor) activity = 'atDoor';
      else if (rushing) activity = 'attacking';
      else if (u.cooldown > 0) activity = 'retreating';
      else if (u.sabotageRemaining > 0) activity = 'stalled';
      else if (u.index === 0) activity = 'dormant';
      else if (u.index >= u.def.route.length - 1) activity = 'approaching';
      else activity = 'roaming';

      return {
        id: u.def.id,
        camera,
        door: atDoor ? u.side : null,
        activity,
        stage: u.def.id === 'magpulba' ? u.stage : 0,
        threat: atDoor || rushing,
      };
    });
  }

  // -------------------------------------------------------------------------
  //  Общие шаги
  // -------------------------------------------------------------------------

  private speed(unit: Unit): number {
    // Множитель интервала проверки: <1 — быстрее.
    switch (unit.def.id) {
      case 'logko':
        return 0.85;
      case 'rapha':
        return 0.8;
      case 'magpulba':
        return 0.9;
      default:
        return 1;
    }
  }

  private doorSide(unit: Unit): DoorSide {
    return unit.def.door === 'left' ? 'left' : 'right';
  }

  private emitSound(key: SoundKey): void {
    this.bus.emit('sound', { key });
  }

  private returnHome(unit: Unit, side: DoorSide): void {
    unit.state = 'retreating';
    unit.cooldown = BALANCE.retreatCooldownMs;
    unit.index = 0;
    this.bus.emit('animatronic:retreat', { id: unit.def.id, side });
    this.emitSound(`move:${unit.def.id}`);
  }

  private tickCooldown(unit: Unit, dtMs: number): boolean {
    if (unit.cooldown <= 0) return false;
    unit.cooldown -= dtMs;
    if (unit.cooldown <= 0) {
      unit.cooldown = 0;
      unit.state = 'idle';
      unit.index = 0;
      unit.moveTimer = 0;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  //  Обычный «ходок»: Бульба, Джефф, Логко
  // -------------------------------------------------------------------------

  private updateWalker(unit: Unit, dtMs: number, world: AIWorld): AnimatronicId | null {
    if (this.tickCooldown(unit, dtMs)) return null;

    if (unit.state === 'atDoor') {
      if (world.doorClosed(unit.side)) {
        this.returnHome(unit, unit.side);
        return null;
      }
      unit.doorTimer -= dtMs;
      if (unit.doorTimer <= 0) return unit.def.id;
      return null;
    }

    unit.moveTimer -= dtMs;
    if (unit.moveTimer > 0) return null;
    unit.moveTimer = BALANCE.moveCheckMs * this.speed(unit);

    const current = unit.def.route[unit.index] as CameraId;
    // Пока игрок смотрит прямо на него через планшет — аниматроник замирает.
    if (world.tabletUp && unit.index > 0 && world.activeCamera === current) return null;

    if (this.rng.int(1, 20) > unit.aiLevel) return null;

    const nextIndex = unit.index + 1;
    if (nextIndex >= unit.def.route.length) {
      const side = this.doorSide(unit);
      if (world.doorClosed(side)) return null; // дверь закрыта — ждёт за ней
      unit.side = side;
      unit.state = 'atDoor';
      unit.doorTimer = BALANCE.doorDwellMs;
      this.bus.emit('animatronic:arrive', { id: unit.def.id, side });
      this.emitSound('sfx:knock');
      return null;
    }

    unit.index = nextIndex;
    this.bus.emit('animatronic:move', {
      id: unit.def.id,
      from: current,
      to: unit.def.route[nextIndex] as CameraId,
    });
    this.emitSound(`move:${unit.def.id}`);
    return null;
  }

  // -------------------------------------------------------------------------
  //  Рафа — телепорт + свет
  // -------------------------------------------------------------------------

  private updateRapha(unit: Unit, dtMs: number, world: AIWorld): AnimatronicId | null {
    if (this.tickCooldown(unit, dtMs)) return null;

    if (unit.state === 'atDoor') {
      unit.doorTimer -= dtMs;
      if (world.lightOn(unit.side)) {
        this.returnHome(unit, unit.side);
        return null;
      }
      if (world.doorClosed(unit.side)) {
        if (unit.doorTimer <= 0) this.returnHome(unit, unit.side);
        return null;
      }
      if (unit.doorTimer <= 0) return unit.def.id;
      return null;
    }

    unit.moveTimer -= dtMs;
    if (unit.moveTimer > 0) return null;
    unit.moveTimer = BALANCE.rapha.teleportMs * this.speed(unit);

    if (world.tabletUp && world.activeCamera === (unit.def.route[unit.index] as CameraId)) {
      return null;
    }
    if (this.rng.int(1, 20) > unit.aiLevel) return null;

    if (unit.index >= unit.def.route.length - 1) {
      const leftLit = world.lightOn('left');
      const rightLit = world.lightOn('right');
      let side: DoorSide;
      if (leftLit && !rightLit) side = 'right';
      else if (rightLit && !leftLit) side = 'left';
      else side = this.rng.chance(0.5) ? 'left' : 'right';

      unit.side = side;
      unit.state = 'atDoor';
      unit.doorTimer = BALANCE.rapha.doorWaitMs;
      this.bus.emit('animatronic:arrive', { id: 'rapha', side });
      this.emitSound('move:rapha');
      return null;
    }

    const from = unit.def.route[unit.index] as CameraId;
    let next = this.rng.int(0, unit.def.route.length - 1);
    if (next === unit.index) next = (next + 1) % unit.def.route.length;
    unit.index = next;
    this.bus.emit('animatronic:move', {
      id: 'rapha',
      from,
      to: unit.def.route[next] as CameraId,
    });
    this.emitSound('move:rapha');
    return null;
  }

  // -------------------------------------------------------------------------
  //  Магпулба — аналог Фокси
  // -------------------------------------------------------------------------

  private updateMagpulba(unit: Unit, dtMs: number, world: AIWorld): AnimatronicId | null {
    if (unit.cooldown > 0) {
      unit.cooldown -= dtMs;
      if (unit.cooldown <= 0) {
        unit.cooldown = 0;
        unit.stage = 0;
        unit.stageTimer = BALANCE.magpulba.stageIntervalMs;
      }
      return null;
    }

    if (unit.rushTimer > 0) {
      unit.rushTimer -= dtMs;
      if (unit.rushTimer > 0) return null;
      if (world.doorClosed('right')) {
        this.returnHome(unit, 'right');
        unit.rushTimer = 0;
        unit.stage = 0;
        unit.cooldown = BALANCE.retreatCooldownMs;
        return null;
      }
      return 'magpulba';
    }

    const watching = world.tabletUp && world.activeCamera === 'CAM12';
    if (watching) {
      if (unit.stage > 0) this.bus.emit('animatronic:move', { id: 'magpulba', from: 'CAM10', to: 'CAM12' });
      unit.stage = 0;
      unit.stageTimer = BALANCE.magpulba.stageIntervalMs;
      return null;
    }

    unit.stageTimer -= dtMs;
    if (unit.stageTimer > 0) return null;
    unit.stageTimer = BALANCE.magpulba.stageIntervalMs;
    if (this.rng.int(1, 20) > unit.aiLevel) return null;

    unit.stage = Math.min(4, unit.stage + 1);
    if (unit.stage >= 4) {
      unit.rushTimer = BALANCE.magpulba.rushDelayMs;
      this.bus.emit('animatronic:rush', { id: 'magpulba', side: 'right' });
      this.emitSound('move:magpulba');
    } else {
      this.bus.emit('animatronic:move', {
        id: 'magpulba',
        from: 'CAM12',
        to: unit.stage >= 2 ? 'CAM10' : 'CAM12',
      });
      this.emitSound('move:magpulba');
    }
    return null;
  }

  // -------------------------------------------------------------------------
  //  Тома — саботаж + блуждание по камерам
  // -------------------------------------------------------------------------

  private updateThoma(unit: Unit, dtMs: number, world: AIWorld): void {
    if (unit.sabotageRemaining > 0) {
      unit.sabotageRemaining -= dtMs;
      if (unit.sabotageRemaining <= 0) {
        unit.sabotageRemaining = 0;
        this.bus.emit('sabotage:end', { id: 'thoma' });
      }
    } else {
      unit.sabotageTimer -= dtMs;
      if (unit.sabotageTimer <= 0) {
        unit.sabotageTimer = BALANCE.thoma.sabotageIntervalMs;
        if (this.rng.int(1, 20) <= unit.aiLevel) {
          unit.sabotageRemaining = BALANCE.thoma.sabotageDurationMs;
          this.bus.emit('sabotage:start', {
            id: 'thoma',
            durationMs: BALANCE.thoma.sabotageDurationMs,
          });
          this.emitSound('sfx:static');
        }
      }
    }

    unit.moveTimer -= dtMs;
    if (unit.moveTimer > 0) return;
    unit.moveTimer = BALANCE.moveCheckMs * this.speed(unit);

    const current = unit.def.route[unit.index] as CameraId;
    if (world.tabletUp && world.activeCamera === current) return;
    if (this.rng.int(1, 20) > unit.aiLevel) return;

    const next = (unit.index + 1) % unit.def.route.length;
    unit.index = next;
    this.bus.emit('animatronic:move', {
      id: 'thoma',
      from: current,
      to: unit.def.route[next] as CameraId,
    });
    this.emitSound('move:thoma');
  }
}
