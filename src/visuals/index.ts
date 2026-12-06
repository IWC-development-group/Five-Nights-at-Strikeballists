/**
 * Точка входа слоя VISUALS.
 *
 *   mountVisuals(root, core)
 *
 * `root` — #app после mountUi: внутри уже есть #stage (офис) и .feed-visual
 * (фид камеры). Слой читает только getSnapshot() и рисует окружение;
 * игровая логика и звук остаются в ядре.
 */

import type { GameCoreApi } from '../types/game';
import { createCameraView, type CameraViewHandle } from './CameraView';
import { createOfficeScene, type OfficeSceneHandle } from './OfficeScene';
import './visuals.css';

export interface VisualsHandle {
  dispose(): void;
}

export function mountVisuals(root: HTMLElement, core: GameCoreApi): VisualsHandle {
  const stage = root.querySelector<HTMLElement>('#stage');
  const feed = root.querySelector<HTMLElement>('.feed-visual');

  const office: OfficeSceneHandle | null = stage ? createOfficeScene(stage, core) : null;
  const camera: CameraViewHandle | null = feed ? createCameraView(feed, core) : null;

  let frame = 0;
  let last = performance.now();
  let disposed = false;

  const loop = (now: number): void => {
    if (disposed) return;
    const dt = Math.min(80, Math.max(0, now - last));
    last = now;

    const snapshot = core.getSnapshot();
    office?.render(snapshot, now, dt);
    camera?.render(snapshot);

    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  if (import.meta.env.DEV) {
    (window as unknown as { __visualsDebug?: unknown }).__visualsDebug = { office, camera };
  }

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      office?.dispose();
      camera?.dispose();
    },
  };
}
