/**
 * GameCore — сердце игры. Единственная реализация GameCoreApi.
 *
 * Никакого DOM и PixiJS: ядро можно гонять в Node-тестах.
 * Время приходит снаружи (main.ts вызывает update(dt) из rAF).
 */

import type {
  AmbientKey,
  AnimatronicDefinition,
  AnimatronicId,
  AudioEngine,
  CameraDefinition,
  CameraId,
  DoorSide,
  GameCoreApi,
  GameCoreOptions,
  GameEventHandler,
  GameEventMap,
  GameEventName,
  GamePhase,
  GameSnapshot,
  NightConfig,
  NightNumber,
  SoundKey,
} from '../types/game';
import { DOOR_SIDES } from '../types/game';
import { Animatronics, type AIWorld } from './ai';
import { BrowserAudioEngine } from './BrowserAudioEngine';
import { CAMERAS, ANIMATRONICS, BALANCE, ambientFor, getNightConfigStatic } from './config';
import { EventBus } from './EventBus';
import { NullAudioEngine } from './NullAudioEngine';
import { PowerSystem } from './PowerSystem';
import { Rng } from './rng';

const HOURS_PER_NIGHT = 6;
const JUMPSCARE_DURATION_MS = 1500;

function clockLabel(hour: number): string {
  if (hour >= HOURS_PER_NIGHT) return '6 AM';
  if (hour === 0) return '12 AM';
  return `${hour} AM`;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.document !== 'undefined';
}

export class GameCore implements GameCoreApi {
  private readonly bus = new EventBus<GameEventMap>();
  private readonly rng: Rng;
  private readonly audio: AudioEngine;
  private readonly power = new PowerSystem();
  private readonly ai: Animatronics;

  private phase: GamePhase = 'menu';
  private night: NightNumber = 1;
  private config: NightConfig = getNightConfigStatic(1);

  private elapsedMs = 0;
  private hour = 0;

  private doors: Record<DoorSide, { closed: boolean; lightOn: boolean }> = {
    left: { closed: false, lightOn: false },
    right: { closed: false, lightOn: false },
  };
  private tabletUp = false;
  private activeCamera: CameraId = 'CAM1';

  private pausedFlag = false;
  private jumpscareTimer = 0;
  private blackoutDelayMs = 0;
  private lastBattery = 100;

  private currentAmbient: AmbientKey | null = null;
  private jeffMusicOn = false;

  private pendingLose: { cause: 'jumpscare' | 'blackout'; by: AnimatronicId | null } | null = null;

  // Pollock / rabbit event
  private pollockCount = 0;
  private pollockCamera: CameraId | null = null;
  private pollockX = 50;
  private pollockY = 50;
  private pollockSpawnTimerMs = 0;
  private pollockStockExpiresInMs: number | null = null;
  private rabbitEventActive = false;
  private rabbitEventRemainingMs = 0;
  private rabbitCheckTimerMs = 0;
  private rabbitEligible = false;

  constructor(options: GameCoreOptions = {}) {
    this.rng = new Rng(options.random);
    this.audio = options.audio ?? (isBrowser() ? new BrowserAudioEngine() : new NullAudioEngine());
    this.ai = new Animatronics(this.bus, this.rng);

    if (options.autoStartNight) this.startNight(options.autoStartNight);
  }

  // -------------------------------------------------------------------------
  //  Управление ночью
  // -------------------------------------------------------------------------

  startNight(night: NightNumber): void {
    this.night = night;
    this.config = getNightConfigStatic(night);

    this.elapsedMs = 0;
    this.hour = 0;
    this.pausedFlag = false;
    this.jumpscareTimer = 0;
    this.pendingLose = null;

    this.doors = {
      left: { closed: false, lightOn: false },
      right: { closed: false, lightOn: false },
    };
    this.tabletUp = false;
    this.activeCamera = 'CAM1';

    this.power.reset(this.config.startingBattery);
    this.lastBattery = this.power.battery;
    this.blackoutDelayMs = this.rng.int(BALANCE.blackout.minDelayMs, BALANCE.blackout.maxDelayMs);

    this.ai.reset(this.config);
    this.currentAmbient = null;
    this.jeffMusicOn = false;

    this.resetPollockState();
    this.scheduleNextPollockSpawn();

    this.setPhase('playing');
    this.bus.emit('night:start', { night, config: this.config });
    this.bus.emit('hour:change', { hour: 0, clockLabel: clockLabel(0) });
    this.bus.emit('power:change', { battery: this.power.battery, usage: this.usage() });
    this.bus.emit('ambient:change', { key: null });
  }

  returnToMenu(): void {
    this.audio.stopAll(150);
    this.tabletUp = false;
    this.currentAmbient = null;
    this.jeffMusicOn = false;
    this.pendingLose = null;
    this.resetPollockState();
    this.setPhase('menu');
  }

  update(dtMs: number): void {
    if (this.pausedFlag) return;
    const dt = Math.min(Math.max(dtMs, 0), 250);

    if (this.phase === 'jumpscare') {
      this.jumpscareTimer -= dt;
      if (this.jumpscareTimer <= 0) this.finishLose();
      return;
    }

    if (this.phase !== 'playing') return;

    // Rabbit event blocks player actions and pauses gameplay timers.
    if (this.rabbitEventActive) {
      this.updateRabbitEvent(dt);
      return;
    }

    // 1. Часы.
    this.elapsedMs += dt;
    const nextHour = Math.min(HOURS_PER_NIGHT, Math.floor(this.elapsedMs / this.config.hourDurationMs));
    if (nextHour !== this.hour) {
      this.hour = nextHour;
      this.bus.emit('hour:change', { hour: nextHour, clockLabel: clockLabel(nextHour) });
      if (nextHour >= HOURS_PER_NIGHT) {
        this.winNight();
        return;
      }
    }

    // 2. Энергия.
    const prevUsage = this.usage();
    const startedBlackout = this.power.update(dt, this.powerInput());
    const usageNow = this.usage();
    if (startedBlackout || Math.abs(this.power.battery - this.lastBattery) >= 0.5 || usageNow !== prevUsage) {
      this.lastBattery = this.power.battery;
      this.bus.emit('power:change', { battery: this.power.battery, usage: usageNow });
    }
    if (startedBlackout) this.beginBlackout();

    if (this.power.blackout) {
      if (this.power.blackoutElapsedMs >= this.blackoutDelayMs) {
        this.triggerJumpscare(this.pickBlackoutAttacker(), 'blackout');
      }
      return;
    }

    // 3. Аниматроники.
    const attacker = this.ai.update(dt, this.world());
    if (attacker) {
      this.triggerJumpscare(attacker, 'jumpscare');
      return;
    }

    // 4. Звуковое окружение (зависит от положения Джеффа).
    // 4. Pollock pickup / rabbit-event timers.
    this.updatePollock(dt);

    this.syncAmbient();
  }

  // -------------------------------------------------------------------------
  //  Действия игрока
  // -------------------------------------------------------------------------

  toggleDoor(side: DoorSide): void {
    this.setDoor(side, !this.doors[side].closed);
  }

  setDoor(side: DoorSide, closed: boolean): void {
    if (!this.canInteract()) return;
    const door = this.doors[side];
    if (door.closed === closed) return;
    door.closed = closed;
    this.bus.emit('door:change', { side, closed });
    this.playSound(closed ? 'sfx:doorClose' : 'sfx:doorOpen');
  }

  toggleLight(side: DoorSide): void {
    this.setLight(side, !this.doors[side].lightOn);
  }

  setLight(side: DoorSide, on: boolean): void {
    if (!this.canInteract()) return;
    const door = this.doors[side];
    if (door.lightOn === on) return;
    door.lightOn = on;
    this.bus.emit('light:change', { side, on });
    this.playSound(on ? 'sfx:lightOn' : 'sfx:lightOff');
  }

  setTabletUp(up: boolean): void {
    if (!this.canInteract()) return;
    if (this.tabletUp === up) return;
    this.tabletUp = up;
    this.bus.emit('tablet:change', { up });
    this.playSound(up ? 'sfx:tabletUp' : 'sfx:tabletDown');
    this.syncAmbient();
  }

  toggleTablet(): void {
    this.setTabletUp(!this.tabletUp);
  }

  selectCamera(camera: CameraId): void {
    if (!this.canInteract() || !this.tabletUp) return;
    if (this.activeCamera === camera) return;
    this.activeCamera = camera;
    this.bus.emit('camera:change', { camera });
    this.playSound('sfx:cameraButton');
    this.syncAmbient();
  }

  // -------------------------------------------------------------------------
  //  Чтение состояния
  // -------------------------------------------------------------------------

  getSnapshot(): GameSnapshot {
    const animatronics = this.ai.getSnapshots();
    const threatByDoor: Record<DoorSide, AnimatronicId | null> = { left: null, right: null };
    for (const a of animatronics) {
      if (a.door) threatByDoor[a.door] = a.id;
    }

    const nightDurationMs = this.config.hourDurationMs * HOURS_PER_NIGHT;
    return {
      phase: this.phase,
      night: this.night,
      hour: this.hour,
      clockLabel: clockLabel(this.hour),
      elapsedMs: this.elapsedMs,
      nightDurationMs,
      progress: Math.min(1, this.elapsedMs / nightDurationMs),
      power: {
        battery: this.power.battery,
        usage: this.usage(),
        drainPerSecond: this.power.drainPerSecond(this.powerInput()),
        blackout: this.power.blackout,
        blackoutElapsedMs: this.power.blackoutElapsedMs,
      },
      doors: {
        left: { ...this.doors.left },
        right: { ...this.doors.right },
      },
      tabletUp: this.tabletUp,
      activeCamera: this.activeCamera,
      animatronics,
      threatByDoor,
      sabotage: this.ai.sabotage,
      pollock: {
        count: this.pollockCount,
        camera: this.pollockCamera,
        x: this.pollockX,
        y: this.pollockY,
        expiresInMs: this.pollockStockExpiresInMs,
        rabbitEventActive: this.rabbitEventActive,
        rabbitEventRemainingMs: this.rabbitEventRemainingMs,
      },
    };
  }

  getCameras(): readonly CameraDefinition[] {
    return CAMERAS;
  }

  getAnimatronics(): readonly AnimatronicDefinition[] {
    return ANIMATRONICS;
  }

  getNightConfig(night: NightNumber): NightConfig {
    return getNightConfigStatic(night);
  }

  // -------------------------------------------------------------------------
  //  События
  // -------------------------------------------------------------------------

  on<K extends GameEventName>(event: K, handler: GameEventHandler<K>): () => void {
    return this.bus.on(event, handler);
  }

  off<K extends GameEventName>(event: K, handler: GameEventHandler<K>): void {
    this.bus.off(event, handler);
  }

  // -------------------------------------------------------------------------
  //  Пауза / жизненный цикл
  // -------------------------------------------------------------------------

  get paused(): boolean {
    return this.pausedFlag;
  }

  pause(): void {
    this.pausedFlag = true;
  }

  resume(): void {
    this.pausedFlag = false;
  }

  dispose(): void {
    this.audio.dispose();
    this.bus.clear();
    this.setPhase('menu');
  }

  // -------------------------------------------------------------------------
  //  Внутреннее
  // -------------------------------------------------------------------------

  collectPollock(camera: CameraId): void {
    if (!this.canInteract()) return;
    if (!this.tabletUp || this.activeCamera !== camera) return;
    if (this.pollockCamera !== camera) return;

    this.pollockCamera = null;
    this.pollockCount += 1;
    this.pollockStockExpiresInMs = BALANCE.pollock.stockLifetimeMs;
    this.rabbitCheckTimerMs = BALANCE.pollock.rabbitCheckMs;
    this.rabbitEligible = true;
    this.bus.emit('pollock:collect', { camera, count: this.pollockCount });
    this.playSound('sfx:pollockPickup');
    this.scheduleNextPollockSpawn();
  }

  private resetPollockState(): void {
    this.pollockCount = 0;
    this.pollockCamera = null;
    this.pollockX = 50;
    this.pollockY = 50;
    this.pollockSpawnTimerMs = 0;
    this.pollockStockExpiresInMs = null;
    this.rabbitEventActive = false;
    this.rabbitEventRemainingMs = 0;
    this.rabbitCheckTimerMs = BALANCE.pollock.rabbitCheckMs;
    this.rabbitEligible = false;
  }

  private scheduleNextPollockSpawn(): void {
    this.pollockSpawnTimerMs = this.rng.int(BALANCE.pollock.spawnMinMs, BALANCE.pollock.spawnMaxMs);
  }

  private randomPollockCamera(): CameraId {
    const idx = this.rng.int(0, CAMERAS.length - 1);
    return CAMERAS[idx].id;
  }

  private spawnPollock(): void {
    this.pollockCamera = this.randomPollockCamera();
    this.pollockX = this.rng.int(25, 75);
    this.pollockY = this.rng.int(35, 72);
    this.pollockSpawnTimerMs = 0;
    this.bus.emit('pollock:spawn', { camera: this.pollockCamera, x: this.pollockX, y: this.pollockY });
  }

  private startRabbitEvent(): void {
    if (this.rabbitEventActive || this.phase !== 'playing') return;
    this.rabbitEventActive = true;
    this.rabbitEventRemainingMs = this.rng.int(BALANCE.pollock.rabbitMinMs, BALANCE.pollock.rabbitMaxMs);
    this.rabbitCheckTimerMs = BALANCE.pollock.rabbitCheckMs;
    this.rabbitEligible = false;
    // Hide current pickup while the blocking event is active.
    this.pollockCamera = null;
    this.bus.emit('rabbit:start', { durationMs: this.rabbitEventRemainingMs });
  }

  private endRabbitEvent(): void {
    if (!this.rabbitEventActive) return;
    this.rabbitEventActive = false;
    this.rabbitEventRemainingMs = 0;
    this.rabbitCheckTimerMs = 0;
    this.bus.emit('rabbit:end', {});
    if (this.pollockCamera === null) this.scheduleNextPollockSpawn();
  }

  private updateRabbitEvent(dt: number): void {
    this.rabbitEventRemainingMs -= dt;
    if (this.rabbitEventRemainingMs <= 0) {
      this.endRabbitEvent();
    }
  }

  private updatePollock(dt: number): void {
    if (this.phase !== 'playing' || this.power.blackout || this.rabbitEventActive) return;

    if (this.pollockCount > 0 && this.pollockStockExpiresInMs !== null) {
      this.pollockStockExpiresInMs -= dt;
      if (this.pollockStockExpiresInMs <= 0) {
        const previousCount = this.pollockCount;
        this.pollockCount = 0;
        this.pollockStockExpiresInMs = null;
        this.rabbitCheckTimerMs = BALANCE.pollock.rabbitCheckMs;
        this.rabbitEligible = true;
        this.bus.emit('pollock:expire', { previousCount });
      }
    }

    if (this.pollockCamera === null && this.pollockCount >= 0 && !this.rabbitEventActive) {
      // Spawn only when there is no active pickup.
      if (this.pollockSpawnTimerMs <= 0) this.scheduleNextPollockSpawn();
      this.pollockSpawnTimerMs -= dt;
      if (this.pollockSpawnTimerMs <= 0) {
        this.spawnPollock();
      }
    }

    if (this.rabbitEligible && this.pollockCount === 0 && this.pollockCamera === null && !this.rabbitEventActive) {
      this.rabbitCheckTimerMs -= dt;
      if (this.rabbitCheckTimerMs <= 0) {
        this.rabbitCheckTimerMs = BALANCE.pollock.rabbitCheckMs;
        if (this.rng.chance(BALANCE.pollock.rabbitChance)) {
          this.startRabbitEvent();
        }
      }
    }
  }

  private canInteract(): boolean {
    return this.phase === 'playing' && !this.power.blackout && !this.rabbitEventActive;
  }

  private setPhase(phase: GamePhase): void {
    if (this.phase === phase) return;
    this.phase = phase;
    this.bus.emit('phase:change', { phase });
  }

  private powerInput() {
    return {
      doorsClosed: Number(this.doors.left.closed) + Number(this.doors.right.closed),
      lightsOn: Number(this.doors.left.lightOn) + Number(this.doors.right.lightOn),
      tabletUp: this.tabletUp,
      sabotageActive: this.ai.sabotageActive,
      multiplier: this.config.powerDrainMultiplier,
    };
  }

  private usage(): number {
    return this.power.usage(this.powerInput());
  }

  private world(): AIWorld {
    return {
      activeCamera: this.activeCamera,
      tabletUp: this.tabletUp,
      doorClosed: (side) => this.doors[side].closed || this.power.blackout,
      lightOn: (side) => this.doors[side].lightOn && !this.power.blackout,
    };
  }

  private winNight(): void {
    this.audio.stopCategory('ambient', 400);
    this.audio.stop('music:jeff', 300);
    this.setPhase('win');
    this.bus.emit('night:win', { night: this.night });
    this.playSound('sfx:6am');
  }

  private beginBlackout(): void {
    this.pollockCamera = null;
    for (const side of DOOR_SIDES) {
      if (this.doors[side].closed) {
        this.doors[side].closed = false;
        this.bus.emit('door:change', { side, closed: false });
      }
      if (this.doors[side].lightOn) {
        this.doors[side].lightOn = false;
        this.bus.emit('light:change', { side, on: false });
      }
    }
    if (this.tabletUp) {
      this.tabletUp = false;
      this.bus.emit('tablet:change', { up: false });
    }
    this.currentAmbient = null;
    this.jeffMusicOn = false;
    this.bus.emit('ambient:change', { key: null });
    this.audio.stopCategory('ambient', 300);
    this.audio.stop('music:jeff', 200);
    this.playSound('sfx:powerDown');
    this.bus.emit('power:blackout', { battery: 0 });
  }

  private pickBlackoutAttacker(): AnimatronicId {
    const candidates = this.ai
      .getSnapshots()
      .map((a) => a.id)
      .filter((id) => this.config.aiLevels[id] > 0);
    if (candidates.length === 0) return 'thoma';
    return this.rng.pick(candidates);
  }

  private triggerJumpscare(id: AnimatronicId, cause: 'jumpscare' | 'blackout'): void {
    if (this.phase !== 'playing') return;
    this.pendingLose = { cause, by: id };
    this.jumpscareTimer = JUMPSCARE_DURATION_MS;

    this.audio.stopCategory('ambient', 0);
    this.audio.stop('music:jeff', 0);
    this.audio.play(`screamer:${id}`, { volume: 1 });

    this.setPhase('jumpscare');
    this.bus.emit('jumpscare', { id });
  }

  private finishLose(): void {
    const lose = this.pendingLose ?? { cause: 'jumpscare' as const, by: null };
    this.setPhase('lose');
    this.bus.emit('night:lose', { night: this.night, cause: lose.cause, by: lose.by });
  }

  private syncAmbient(): void {
    const key = this.tabletUp ? ambientFor(this.activeCamera) : null;
    if (key !== this.currentAmbient) {
      this.currentAmbient = key;
      this.bus.emit('ambient:change', { key });
      // Stop previous camera ambient before starting a new one to avoid overlap.
      this.audio.stopCategory('ambient', 300);
      if (key) this.audio.play(key, { loop: true, fadeInMs: 300 });
    }

    const jeffOnStage =
      this.tabletUp && this.activeCamera === 'CAM2' && this.ai.hasOnCamera('jeff', 'CAM2');
    if (jeffOnStage !== this.jeffMusicOn) {
      this.jeffMusicOn = jeffOnStage;
      if (jeffOnStage) this.audio.play('music:jeff', { loop: true, fadeInMs: 400 });
      else this.audio.stop('music:jeff', 500);
    }
  }

  private playSound(key: SoundKey): void {
    this.bus.emit('sound', { key });
    this.audio.play(key);
  }
}
