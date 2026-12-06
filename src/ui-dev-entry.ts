/**
 * Dev-only composition root for previewing the GUI without touching src/main.ts
 * (owned by CORE_LOGIC). Run `npm run dev` and open /ui-dev.html.
 * This file is not part of the game build.
 */

import { BrowserAudioEngine, GameCore } from './core';
import { mountUi } from './ui';
import { mountVisuals } from './visuals';

const audio = new BrowserAudioEngine();
const core = new GameCore({ audio });

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Нет #app');

mountUi(app, core, audio);
mountVisuals(app, core);

// Dev-only handle so automated checks can fast-forward the night.
(window as unknown as { __fnas?: unknown }).__fnas = { core, audio };

let last = performance.now();
function frame(now: number): void {
  const dt = now - last;
  last = now;
  core.update(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
