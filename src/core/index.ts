/** Публичная точка входа ядра для main.ts / UI / VISUALS. */

export { GameCore } from './GameCore';
export { BrowserAudioEngine } from './BrowserAudioEngine';
export { NullAudioEngine } from './NullAudioEngine';
export { EventBus } from './EventBus';
export { Rng, createSeededRng } from './rng';
export {
  ANIMATRONICS,
  BALANCE,
  CAMERAS,
  NIGHTS,
  SOUND_BY_KEY,
  SOUND_LIBRARY,
  ambientFor,
  getNightConfigStatic,
  spriteFor,
} from './config';
export type { AIWorld } from './ai';
