import type { AudioEngine, SoundKey } from '../types/game';

/** Заглушка звукового движка: для Node-тестов и SSR-сборки. */
export class NullAudioEngine implements AudioEngine {
  readonly unlocked = false;

  async unlock(): Promise<void> {
    /* тишина */
  }

  play(): void {
    /* тишина */
  }

  stop(): void {
    /* тишина */
  }

  stopCategory(): void {
    /* тишина */
  }

  stopAll(): void {
    /* тишина */
  }

  setMasterVolume(): void {
    /* тишина */
  }

  dispose(): void {
    /* тишина */
  }
}

export type { SoundKey };
