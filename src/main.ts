/**
 * Composition root — единственная точка, где встречаются ядро, звук и слои.
 *
 *   GameCore  → игровая логика, сама играет звук через BrowserAudioEngine
 *   mountUi   → HUD, меню, планшет, оверлеи (src/ui)
 *   mountVisuals → сцена офиса и камеры (src/visuals, подключается, когда готово)
 *
 * Здесь же крутится единственный requestAnimationFrame: UI и VISUALS рисуют
 * из getSnapshot()/событий и не запускают собственный игровой цикл.
 */

import { BrowserAudioEngine, GameCore } from './core';
import { mountUi } from './ui';
import { mountVisuals } from './visuals';

const audio = new BrowserAudioEngine();
const core = new GameCore({ audio });

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Не найден #app в index.html');

// GUI монтируется первым: он создаёт каркас экранов и контейнер #stage,
// в который затем сможет встроиться VISUALS.
mountUi(app, core, audio);

// VISUALS монтируется после GUI: он находит #stage (офис) и .feed-visual
// (фид камеры), созданные mountUi. Контракт: только getSnapshot().
mountVisuals(app, core);

if (import.meta.env.DEV) {
  // Отладочная ручка для автотестов/консоли; в прод-сборку не попадает.
  (window as unknown as { __fnas?: unknown }).__fnas = { core, audio };
}

let lastFrame = performance.now();

function frame(now: number): void {
  const dt = now - lastFrame;
  lastFrame = now;
  core.update(dt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
