/**
 * Фид камеры внутри планшета.
 *
 * Фон — реальная фотография локации из public/assets/backgrounds/rooms
 * (см. CREDITS.md). Аниматроники — их PNG-спрайты. Слой живёт внутри
 * `.feed-visual`, которым владеет планшет GUI, и не рисует собственный HUD:
 * рамки, REC и шум уже накладывает GUI.
 */

import type { AnimatronicDefinition, CameraDefinition, CameraId, GameCoreApi, GameSnapshot } from '../types/game';
import { CAMERA_IMAGES, ROOM_IMAGES, assetUrl, backgroundFor } from './assets';

function spread(count: number): number[] {
  if (count <= 1) return [50];
  if (count === 2) return [34, 66];
  if (count === 3) return [26, 50, 74];
  return Array.from({ length: count }, (_, index) => 14 + (72 * index) / (count - 1));
}

function rgbOf(color: number): string {
  return `${(color >> 16) & 0xff}, ${(color >> 8) & 0xff}, ${color & 0xff}`;
}

/** Необязательная часть контракта: филе на камерах (добавляет CORE_LOGIC). */
interface PollockSnapshotView {
  camera: string | null;
  x?: number;
  y?: number;
  rabbitEventActive?: boolean;
}

export interface CameraViewHandle {
  render(snapshot: GameSnapshot): void;
  dispose(): void;
}

export function createCameraView(host: HTMLElement, core: GameCoreApi): CameraViewHandle {
  const cameras = new Map<CameraId, CameraDefinition>(core.getCameras().map((camera) => [camera.id, camera]));
  const animatronics = new Map<string, AnimatronicDefinition>(
    core.getAnimatronics().map((definition) => [definition.id, definition]),
  );

  // Убираем заглушку GUI: дальше фид рисует VISUALS.
  host.querySelector('.feed-fallback')?.remove();

  const root = document.createElement('div');
  root.className = 'visuals-camera is-hidden';

  const background = document.createElement('img');
  background.className = 'visuals-camera-bg';
  background.alt = '';
  background.draggable = false;

  const entities = document.createElement('div');
  entities.className = 'visuals-camera-entities';

  // Кликабельное «филе минтая» поверх картинки камеры.
  const fillets = document.createElement('div');
  fillets.className = 'visuals-fillets';

  const offline = document.createElement('div');
  offline.className = 'visuals-camera-offline';
  const offlineTitle = document.createElement('span');
  offlineTitle.textContent = 'NO POWER';
  const offlineSub = document.createElement('span');
  offlineSub.textContent = '// SIGNAL LOST //';
  offline.append(offlineTitle, offlineSub);

  root.append(background, entities, fillets, offline);
  host.prepend(root);

  // Прогреваем кэш браузера, чтобы переключение камер было мгновенным.
  for (const path of [...Object.values(ROOM_IMAGES), ...Object.values(CAMERA_IMAGES)]) {
    const image = new Image();
    image.src = assetUrl(path);
  }

  let lastCamera: CameraId | null = null;
  let lastSignature = '';
  let lastFilletSignature = '';
  let lastBlackout: boolean | null = null;
  let lastJammed: boolean | null = null;
  let switchTimer = 0;
  let disposed = false;

  function syncEntities(snapshot: GameSnapshot): void {
    // Показываем всех, кто физически стоит в выбранной комнате: даже в
    // состоянии dormant аниматроник виден на камере (иначе пустые комнаты).
    const visible = snapshot.animatronics.filter((state) => state.camera === snapshot.activeCamera);
    const signature = `${snapshot.activeCamera}|${visible.map((state) => `${state.id}:${state.activity}`).join(',')}`;
    if (signature === lastSignature) return;
    lastSignature = signature;
    entities.replaceChildren();

    // «Спящие»/нейтральные — ниже и тише, чтобы активные читались силуэтом.
    const ordered = [...visible].sort((a, b) => {
      const rank = (activity: string): number =>
        activity === 'atDoor' || activity === 'attacking' ? 2 : activity === 'approaching' ? 1 : 0;
      return rank(b.activity) - rank(a.activity);
    });
    const positions = spread(ordered.length);

    ordered.forEach((state, index) => {
      const definition = animatronics.get(state.id);
      if (!definition) return;

      const alert =
        state.activity === 'atDoor' ||
        state.activity === 'attacking' ||
        state.activity === 'approaching';
      const idle = state.activity === 'dormant' || state.activity === 'stalled';

      const image = document.createElement('img');
      image.className = 'visuals-entity';
      image.src = assetUrl(definition.sprite);
      image.alt = definition.name;
      image.title = `${definition.name} — ${definition.title}`;
      image.draggable = false;
      image.style.left = `${positions[index]}%`;
      image.style.height = `${alert ? 86 : idle ? 66 : 76}%`;
      image.style.animationDelay = `${index * 0.7}s`;
      image.style.filter = alert
        ? 'drop-shadow(0 0 24px rgba(255, 74, 48, 0.5)) saturate(0.85)'
        : idle
          ? `brightness(0.72) saturate(0.7) drop-shadow(0 0 22px rgba(${rgbOf(definition.color)}, 0.22))`
          : `drop-shadow(0 0 26px rgba(${rgbOf(definition.color)}, 0.28))`;
      if (alert) image.classList.add('is-alert');
      else if (idle) image.classList.add('is-idle');
      entities.appendChild(image);
    });
  }

  function collectFillet(camera: CameraId): void {
    const api = core as unknown as { collectPollock?: (cameraId: CameraId) => void };
    if (typeof api.collectPollock !== 'function') return;
    api.collectPollock(camera);
  }

  function syncFillets(snapshot: GameSnapshot): void {
    const pollock = (snapshot as GameSnapshot & { pollock?: PollockSnapshotView }).pollock;
    const visible = Boolean(pollock && pollock.camera === snapshot.activeCamera && !pollock.rabbitEventActive);
    // Иконку всегда держим в правом нижнем углу фида: в центре/у краёв она
    // перекрывала двери и проходы на кадре камеры.
    const x = 88;
    const y = 82;
    const signature = `${snapshot.activeCamera}|${visible ? '1' : '0'}`;
    if (signature === lastFilletSignature) return;
    lastFilletSignature = signature;
    fillets.replaceChildren();

    if (!visible) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'visuals-fillet';
    button.dataset.filletCamera = snapshot.activeCamera;
    button.style.left = `${x}%`;
    button.style.top = `${y}%`;
    button.title = 'Собрать филе минтая';

    const image = document.createElement('img');
    image.src = assetUrl('assets/images/pollock_block.png');
    image.alt = 'Филе минтая';
    image.draggable = false;

    button.appendChild(image);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      collectFillet(snapshot.activeCamera);
    });
    fillets.appendChild(button);
  }

  function render(snapshot: GameSnapshot): void {
    if (disposed) return;

    const active = snapshot.phase === 'playing' && snapshot.tabletUp;
    root.classList.toggle('is-hidden', !active);
    if (!active) return;

    const camera = cameras.get(snapshot.activeCamera);
    if (!camera) return;

    if (lastCamera !== snapshot.activeCamera) {
      lastCamera = snapshot.activeCamera;
      background.src = assetUrl(backgroundFor(camera.id, camera.location));
      root.classList.remove('is-switching');
      // Перезапуск CSS-анимации «переключения канала».
      void root.offsetWidth;
      root.classList.add('is-switching');
      if (switchTimer) window.clearTimeout(switchTimer);
      switchTimer = window.setTimeout(() => {
        switchTimer = 0;
        root.classList.remove('is-switching');
      }, 260);
    }

    syncEntities(snapshot);
    syncFillets(snapshot);

    if (snapshot.power.blackout !== lastBlackout) {
      lastBlackout = snapshot.power.blackout;
      root.classList.toggle('is-blackout', snapshot.power.blackout);
    }
    const jammed = Boolean(snapshot.sabotage?.active);
    if (jammed !== lastJammed) {
      lastJammed = jammed;
      root.classList.toggle('is-jammed', jammed);
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (switchTimer) window.clearTimeout(switchTimer);
    root.remove();
    entities.replaceChildren();
    fillets.replaceChildren();
  }

  return { render, dispose };
}
