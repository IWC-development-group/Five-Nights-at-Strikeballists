/**
 * Детерминированный генератор случайных чисел.
 * В тестах можно подменить источник и воспроизводить ночи.
 */

export class Rng {
  private readonly next01: () => number;

  constructor(next01: () => number = Math.random) {
    this.next01 = next01;
  }

  /** 0..1. */
  next(): number {
    return this.next01();
  }

  /** Целое число в диапазоне [min, max] включительно. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Вероятностный бросок: true с вероятностью p (0..1). */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Случайный элемент непустого массива. */
  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length - 1)] as T;
  }
}

/** Mulberry32 — быстрый сидируемый PRNG для воспроизводимых прогонов. */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return new Rng(() => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}
