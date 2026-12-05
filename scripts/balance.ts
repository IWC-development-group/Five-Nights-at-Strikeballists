/**
 * Headless-симуляция баланса: простой «идеально информированный» бот играет
 * ночи 1–6, чтобы проверить, что расход энергии и агрессия ИИ дают адекватный
 * процент побед. Запуск: npx vite-node scripts/balance.ts
 */

import { GameCore } from '../src/core/GameCore';
import { NullAudioEngine } from '../src/core/NullAudioEngine';
import { createSeededRng } from '../src/core/rng';
import type { DoorSide, NightNumber } from '../src/types/game';

interface RunResult {
  win: boolean;
  battery: number;
  seconds: number;
  reason: string;
}

const STEP = 100;

function playNight(night: NightNumber, seed: number): RunResult {
  const rng = createSeededRng(seed);
  const core = new GameCore({ random: () => rng.next(), audio: new NullAudioEngine() });
  core.startNight(night);

  const cameras = core.getCameras().map((c) => c.id);
  const closeUntil: Record<DoorSide, number> = { left: -1, right: -1 };

  let t = 0;
  let camTimer = 0;
  let coveSlot = -1;
  let camIndex = 0;
  let outcome: 'win' | 'lose' | null = null;
  let lastScare = '';

  core.on('night:win', () => {
    outcome = 'win';
  });
  core.on('jumpscare', ({ id }) => {
    outcome = 'lose';
    lastScare = id;
  });

  while (t < 400_000 && outcome === null) {
    const s = core.getSnapshot();
    if (s.phase === 'lose') {
      outcome = 'lose';
      break;
    }

    if (s.phase === 'playing' && !s.power.blackout) {
      for (const side of ['left', 'right'] as const) {
        const threat = s.threatByDoor[side];
        if (threat && !s.doors[side].closed) {
          core.setDoor(side, true);
          closeUntil[side] = t + 3_500;
        } else if (s.doors[side].closed && t > closeUntil[side]) {
          core.setDoor(side, false);
        }
      }

      // Держим планшет поднятым примерно 2/3 времени.
      const wantTablet = Math.floor(t / 6_000) % 3 !== 2;
      if (s.tabletUp !== wantTablet) core.setTabletUp(wantTablet);

      if (wantTablet) {
        camTimer -= STEP;
        if (camTimer <= 0) {
          camTimer = 4_000;
          const slot = Math.floor(t / 12_000);
          if (slot !== coveSlot) {
            coveSlot = slot;
            core.selectCamera('CAM12');
          } else {
            camIndex = (camIndex + 1) % cameras.length;
            core.selectCamera(cameras[camIndex] as (typeof cameras)[number]);
          }
        }
      }
    }

    core.update(STEP);
    t += STEP;
  }

  const snapshot = core.getSnapshot();
  return {
    win: outcome === 'win',
    battery: snapshot.power.battery,
    seconds: Math.round(snapshot.elapsedMs / 1000),
    reason: outcome === 'win' ? '6 AM' : snapshot.power.blackout ? `blackout (${lastScare})` : `scare (${lastScare})`,
  };
}

const RUNS = Number(process.env.RUNS ?? 25);

console.log(`Баланс: ${RUNS} прогонов на ночь, бот с полной информацией\n`);
console.log('Ночь | Побед | Средняя батарея | Среднее время | Причины поражений');

for (const night of [1, 2, 3, 4, 5, 6] as const) {
  const results: RunResult[] = [];
  for (let seed = 1; seed <= RUNS; seed += 1) results.push(playNight(night, seed * 7919));

  const wins = results.filter((r) => r.win);
  const avgBattery = wins.reduce((sum, r) => sum + r.battery, 0) / Math.max(1, wins.length);
  const avgSeconds = results.reduce((sum, r) => sum + r.seconds, 0) / results.length;
  const reasons = new Map<string, number>();
  for (const r of results.filter((x) => !x.win)) {
    const key = r.reason.split(' (')[0] ?? r.reason;
    reasons.set(key, (reasons.get(key) ?? 0) + 1);
  }
  const reasonText = [...reasons].map(([k, v]) => `${k}:${v}`).join(', ') || '—';

  console.log(
    `${night}    | ${String(wins.length).padStart(3)}/${RUNS} | ${avgBattery.toFixed(1).padStart(14)}% | ${String(avgSeconds).padStart(9)}s     | ${reasonText}`,
  );
}
