import { BALANCE } from './config';

export interface PowerInput {
  /** Сколько дверей закрыто (0..2). */
  doorsClosed: number;
  /** Сколько ламп включено (0..2). */
  lightsOn: number;
  tabletUp: boolean;
  /** Активен ли саботаж Томы. */
  sabotageActive: boolean;
  /** Множитель расхода из конфигурации ночи. */
  multiplier: number;
}

/**
 * Система энергии.
 *
 * Базовая нагрузка — 1 полоска. Каждая закрытая дверь, включённый свет и
 * поднятый планшет добавляют по полоске. Всё вместе высаживает батарею
 * быстрее, чем закончится ночь.
 */
export class PowerSystem {
  battery = 100;
  blackout = false;
  blackoutElapsedMs = 0;

  reset(startingBattery: number): void {
    this.battery = startingBattery;
    this.blackout = false;
    this.blackoutElapsedMs = 0;
  }

  /** Отображаемое и фактическое потребление в полосках. */
  usage(input: PowerInput): number {
    return (
      1 +
      input.doorsClosed +
      input.lightsOn +
      (input.tabletUp ? 1 : 0) +
      (input.sabotageActive ? BALANCE.thoma.sabotageUsage : 0)
    );
  }

  drainPerSecond(input: PowerInput): number {
    if (this.blackout) return 0;
    return this.usage(input) * BALANCE.baseDrainPerSecond * input.multiplier;
  }

  /** Возвращает true, если блэкаут случился именно на этом тике. */
  update(dtMs: number, input: PowerInput): boolean {
    if (this.blackout) {
      this.blackoutElapsedMs += dtMs;
      return false;
    }

    const drain = this.drainPerSecond(input) * (dtMs / 1000);
    this.battery = Math.max(0, this.battery - drain);
    if (this.battery <= 0) {
      this.battery = 0;
      this.blackout = true;
      this.blackoutElapsedMs = 0;
      return true;
    }
    return false;
  }
}
