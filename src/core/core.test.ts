import { describe, expect, it } from 'vitest';
import { GameCore } from './GameCore';
import { NullAudioEngine } from './NullAudioEngine';
import { PowerSystem } from './PowerSystem';
import { Rng } from './rng';
import type { DoorSide, GameEventMap } from '../types/game';

function createCore(random: () => number): GameCore {
  return new GameCore({ random, audio: new NullAudioEngine() });
}

function simulate(core: GameCore, totalMs: number, stepMs = 100): void {
  for (let elapsed = 0; elapsed < totalMs; elapsed += stepMs) {
    core.update(stepMs);
  }
}

/** Собирает имена событий шины ядра. */
function record<K extends keyof GameEventMap>(core: GameCore, name: K): GameEventMap[K][] {
  const list: GameEventMap[K][] = [];
  core.on(name, (payload) => list.push(payload));
  return list;
}

describe('Rng', () => {
  it('детерминирован при одном сиде', () => {
    const a = new Rng(() => 0.5);
    const b = new Rng(() => 0.5);
    expect([a.int(1, 20), a.next()]).toEqual([b.int(1, 20), b.next()]);
  });
});

describe('PowerSystem', () => {
  it('базовая нагрузка — 1 полоска', () => {
    const power = new PowerSystem();
    power.reset(100);
    const input = {
      doorsClosed: 0,
      lightsOn: 0,
      tabletUp: false,
      sabotageActive: false,
      multiplier: 1,
    };
    expect(power.usage(input)).toBe(1);
    expect(power.drainPerSecond(input)).toBeCloseTo(0.14, 5);
  });

  it('считает двери, свет и планшет', () => {
    const power = new PowerSystem();
    power.reset(100);
    const usage = power.usage({
      doorsClosed: 2,
      lightsOn: 1,
      tabletUp: true,
      sabotageActive: false,
      multiplier: 1,
    });
    expect(usage).toBe(5);
  });

  it('уходит в блэкаут и фиксирует время тьмы', () => {
    const power = new PowerSystem();
    power.reset(1);
    const input = {
      doorsClosed: 2,
      lightsOn: 2,
      tabletUp: true,
      sabotageActive: false,
      multiplier: 1,
    };
    let blackout = false;
    for (let i = 0; i < 1000 && !blackout; i += 1) {
      blackout = power.update(100, input);
    }
    expect(power.blackout).toBe(true);
    power.update(500, input);
    expect(power.blackoutElapsedMs).toBe(500);
  });
});

describe('GameCore: ночь и время', () => {
  it('доживает до 6 AM на Ночи 1 без движения ИИ', () => {
    // random ≈ 1 => d20 всегда 20, аниматроники с уровнем < 20 не двигаются.
    const core = createCore(() => 0.999);
    const won = record(core, 'night:win');
    core.startNight(1);
    simulate(core, core.getSnapshot().nightDurationMs + 500);

    expect(won).toHaveLength(1);
    expect(core.getSnapshot().phase).toBe('win');
    expect(core.getSnapshot().clockLabel).toBe('6 AM');
  });

  it('поднимает час каждые 45 секунд', () => {
    const core = createCore(() => 0.999);
    const hours: number[] = [];
    core.on('hour:change', ({ hour }) => hours.push(hour));
    core.startNight(1);
    simulate(core, 91_000);

    expect(hours).toContain(1);
    expect(hours).toContain(2);
    expect(core.getSnapshot().clockLabel).toBe('2 AM');
  });

  it('считает энергию и увеличивает usage от дверей', () => {
    const core = createCore(() => 0.999);
    core.startNight(1);
    const base = core.getSnapshot().power.usage;

    core.toggleDoor('left');
    core.toggleDoor('right');
    core.toggleLight('left');

    const powered = core.getSnapshot().power;
    expect(powered.usage).toBe(base + 3);
    expect(powered.drainPerSecond).toBeGreaterThan(0.4);
  });
});

describe('GameCore: аниматроники', () => {
  it('открытые двери => скример', () => {
    const core = createCore(() => 0);
    const scares = record(core, 'jumpscare');
    core.startNight(1);
    simulate(core, 40_000);

    expect(scares.length).toBeGreaterThan(0);
    expect(['jumpscare', 'lose']).toContain(core.getSnapshot().phase);
  });

  it('закрытые двери => никто не заходит, но энергия тратится', () => {
    const core = createCore(() => 0);
    const scares = record(core, 'jumpscare');
    const retreats = record(core, 'animatronic:retreat');
    core.startNight(2);
    core.toggleDoor('left');
    core.toggleDoor('right');
    const batteryBefore = core.getSnapshot().power.battery;

    simulate(core, 45_000);

    expect(scares).toHaveLength(0);
    expect(retreats.length).toBeGreaterThan(0);
    expect(core.getSnapshot().power.battery).toBeLessThan(batteryBefore);
    expect(core.getSnapshot().phase).toBe('playing');
  });

  it('закрытие двери прямо перед атакой спасает игрока', () => {
    const core = createCore(() => 0);
    const scares = record(core, 'jumpscare');
    const retreats = record(core, 'animatronic:retreat');
    core.startNight(1);

    let reacted = false;
    core.on('animatronic:arrive', ({ side }) => {
      reacted = true;
      core.setDoor(side as DoorSide, true);
    });

    simulate(core, 25_000);

    expect(reacted).toBe(true);
    expect(retreats.length).toBeGreaterThan(0);
    expect(scares).toHaveLength(0);
  });

  it('Тома запускает саботаж со Ночи 2', () => {
    const core = createCore(() => 0);
    const starts = record(core, 'sabotage:start');
    core.startNight(2);
    core.toggleDoor('left');
    core.toggleDoor('right');

    let maxUsage = 0;
    for (let elapsed = 0; elapsed < 40_000; elapsed += 100) {
      core.update(100);
      maxUsage = Math.max(maxUsage, core.getSnapshot().power.usage);
    }

    expect(starts.some((s) => s.id === 'thoma')).toBe(true);
    expect(maxUsage).toBeGreaterThan(3);
  });

  it('Магпулба накапливает стадии, если не смотреть на CAM 12', () => {
    const core = createCore(() => 0);
    core.startNight(2);
    core.toggleDoor('left');
    core.toggleDoor('right');

    let maxStage = 0;
    for (let elapsed = 0; elapsed < 20_000; elapsed += 100) {
      core.update(100);
      const magpulba = core.getSnapshot().animatronics.find((a) => a.id === 'magpulba');
      maxStage = Math.max(maxStage, magpulba?.stage ?? 0);
    }

    expect(maxStage).toBeGreaterThan(0);
  });

  it('взгляд на CAM 12 сбрасывает стадии Магпулбы', () => {
    const core = createCore(() => 0);
    core.startNight(2);
    core.toggleDoor('left');
    core.toggleDoor('right');
    core.setTabletUp(true);
    core.selectCamera('CAM12');

    simulate(core, 20_000);

    const magpulba = core.getSnapshot().animatronics.find((a) => a.id === 'magpulba');
    expect(magpulba?.stage).toBe(0);
  });

  it('блэкаут наступает при нуле батареи и ведёт к скримеру', () => {
    const core = createCore(() => 0.999);
    const blackouts = record(core, 'power:blackout');
    const scares = record(core, 'jumpscare');
    core.startNight(1);

    // Загоняем батарею в ноль нагрузкой.
    core.toggleDoor('left');
    core.toggleDoor('right');
    core.toggleLight('left');
    core.toggleLight('right');
    core.setTabletUp(true);

    simulate(core, 200_000, 250);

    expect(blackouts.length).toBe(1);
    expect(scares.length).toBe(1);
  });
});
