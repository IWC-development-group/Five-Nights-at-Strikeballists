import type {
  AnimatronicId,
  AudioEngine,
  CameraId,
  GameCoreApi,
  GameSnapshot,
  NightNumber,
} from '../types/game';
import { assetUrl, el, toggleClass } from './dom';
import { createHud } from './Hud';
import { createMenuScreen } from './MenuScreen';
import {
  createIntroOverlay,
  createJumpscareOverlay,
  createPauseOverlay,
  createRabbitOverlay,
  createResultOverlay,
  type OverlayView,
} from './Overlays';
import { createTablet } from './Tablet';
import type { CameraInfo, NightOption, ResultAction } from './types';

export interface UiHandle {
  dispose(): void;
}

interface ProgressState {
  unlocked: NightNumber[];
  completed: NightNumber[];
}

/**
 * Необязательное поле новой механики. Контракт добавляет его в GameSnapshot
 * (CORE_LOGIC); GUI читает защитно, чтобы ветки можно было вести параллельно.
 */
interface PollockSnapshotView {
  count: number;
  camera: string | null;
  x?: number;
  y?: number;
  expiresInMs?: number | null;
  rabbitEventActive: boolean;
  rabbitEventRemainingMs?: number;
}

type ExtendedSnapshot = GameSnapshot & {
  pollock?: PollockSnapshotView;
};

const STORAGE_KEY = 'fnas.progress.v1';
const ALL_NIGHTS: readonly NightNumber[] = [1, 2, 3, 4, 5, 6];

function isNight(value: unknown): value is NightNumber {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
}

function loadProgress(): ProgressState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { unlocked: [1], completed: [] };
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    const unlocked: NightNumber[] = Array.isArray(parsed.unlocked) ? parsed.unlocked.filter(isNight) : [1];
    const completed: NightNumber[] = Array.isArray(parsed.completed) ? parsed.completed.filter(isNight) : [];
    if (!unlocked.includes(1)) unlocked.push(1);
    return {
      unlocked: [...new Set(unlocked)].sort((a, b) => a - b),
      completed: [...new Set(completed)].sort((a, b) => a - b),
    };
  } catch {
    return { unlocked: [1], completed: [] };
  }
}

function saveProgress(progress: ProgressState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* localStorage may be unavailable (file://, private mode) — progress is optional. */
  }
}

/**
 * Mounts the whole GUI layer and returns a disposal handle.
 *
 * Signature agreed with CORE_LOGIC:
 *   mountUi(root, core, audio)
 *
 * The core keeps running in the composition root; this layer only reads
 * `getSnapshot()` and listens to events, never mutates the core directly.
 */
export function mountUi(root: HTMLElement, core: GameCoreApi, audio?: AudioEngine): UiHandle {
  if (!root) throw new Error('mountUi: не передан корневой элемент');

  const cameras = core.getCameras();
  const animatronics = core.getAnimatronics();
  const cameraById = new Map(cameras.map((camera) => [camera.id, camera]));
  const animatronicById = new Map(animatronics.map((animatronic) => [animatronic.id, animatronic]));

  let progress = loadProgress();
  let selectedNight: NightNumber = 1;
  let currentPhase = core.getSnapshot().phase;
  let pausedByUi = false;
  let introActive = false;
  let introTimer: number | null = null;

  let jumpscareNode: OverlayView | null = null;
  let resultNode: OverlayView | null = null;
  let pauseNode: OverlayView | null = null;
  let rabbitNode: OverlayView | null = null;
  let rabbitActive = false;
  let lastFilletCount = 0;

  let disposed = false;

  // ---------------------------------------------------------------------
  //  DOM skeleton
  // ---------------------------------------------------------------------

  const stage = el('div', { id: 'stage' });
  const hud = createHud({
    onToggleDoor: (side) => core.toggleDoor(side),
    onToggleLight: (side) => core.toggleLight(side),
    onToggleMonitor: () => core.toggleTablet(),
  });

  const gameScreen = el('div', { class: 'screen game-screen hidden' }, [stage, hud.root]);
  const menu = createMenuScreen({
    onSelectNight: (id) => {
      if (!isNight(id) || !progress.unlocked.includes(id)) return;
      selectedNight = id;
      renderMenu();
    },
    onStart: () => {
      void startNight(selectedNight);
    },
  });

  const tablet = createTablet({
    onSelectCamera: (id) => {
      core.setTabletUp(true);
      core.selectCamera(id as CameraId);
    },
    onClose: () => core.setTabletUp(false),
  });
  tablet.root.classList.add('hidden');

  // Temporary, logic-light feed: VISUALS can replace `.feed-fallback` with a
  // Pixi canvas inside #camera-feed without fighting this layer.
  const feedFallback = el('div', { class: 'feed-fallback' });
  tablet.feedHost.appendChild(feedFallback);

  const overlayHost = el('div', { class: 'ui-overlays' });
  const appLayer = el('div', { class: 'ui-root' }, [gameScreen, menu.root, tablet.root, overlayHost]);
  root.appendChild(appLayer);

  // ---------------------------------------------------------------------
  //  Menu / progress
  // ---------------------------------------------------------------------

  function nightOptions(): NightOption[] {
    return ALL_NIGHTS.map((night) => {
      const completed = progress.completed.includes(night);
      return {
        id: night,
        label: night === 6 ? 'C' : String(night),
        subtitle: completed ? 'Пройдена' : night === 6 ? 'Custom' : 'Ночь',
        locked: !progress.unlocked.includes(night),
      };
    });
  }

  function renderMenu(): void {
    menu.update({
      nights: nightOptions(),
      selectedNight,
      canStart: progress.unlocked.includes(selectedNight),
    });
  }

  function completeNight(night: NightNumber): void {
    if (!progress.completed.includes(night)) progress.completed.push(night);
    if (night < 6) {
      const next = (night + 1) as NightNumber;
      if (!progress.unlocked.includes(next)) progress.unlocked.push(next);
      selectedNight = next;
    }
    progress.unlocked.sort((a, b) => a - b);
    progress.completed.sort((a, b) => a - b);
    saveProgress(progress);
    renderMenu();
  }

  // ---------------------------------------------------------------------
  //  Overlay helpers
  // ---------------------------------------------------------------------

  function clearOverlay(node: OverlayView | null): null {
    node?.remove();
    return null;
  }

  function clearAllOverlays(): void {
    jumpscareNode = clearOverlay(jumpscareNode);
    resultNode = clearOverlay(resultNode);
    pauseNode = clearOverlay(pauseNode);
    syncRabbit(false);
  }

  /** Показывает/убирает полноэкранное видео «случки кроликов» по состоянию ядра. */
  function syncRabbit(active: boolean): void {
    rabbitActive = active;

    if (active && !rabbitNode) {
      rabbitNode = createRabbitOverlay(assetUrl('assets/videos/rabbit_mating.mp4'));
      overlayHost.appendChild(rabbitNode);
      return;
    }

    if (!active && rabbitNode) {
      rabbitNode.querySelector('video')?.pause();
      rabbitNode = clearOverlay(rabbitNode);
    }
  }

  function clearIntro(): void {
    if (introTimer !== null) {
      window.clearTimeout(introTimer);
      introTimer = null;
    }
    introActive = false;
    overlayHost.querySelector('.intro-overlay')?.remove();
  }

  function finishIntro(): void {
    if (!introActive) return;
    clearIntro();
    pausedByUi = false;
    core.resume();
  }

  function showIntro(night: NightNumber): void {
    clearIntro();
    introActive = true;
    overlayHost.appendChild(createIntroOverlay(core.getNightConfig(night).label));
    introTimer = window.setTimeout(() => {
      introTimer = null;
      finishIntro();
    }, 1800);
  }

  function showResult(kind: 'win' | 'lose', night: NightNumber, subtitle: string): void {
    resultNode = clearOverlay(resultNode);

    const snapshot = core.getSnapshot();
    const actions: ResultAction[] = [];

    if (kind === 'win' && night < 6) {
      const next = (night + 1) as NightNumber;
      actions.push({ label: 'Следующая ночь', primary: true, onClick: () => void startNight(next) });
    }
    if (kind === 'win') {
      actions.push({ label: 'В главное меню', onClick: () => core.returnToMenu() });
    } else {
      actions.push({ label: 'Ещё раз', primary: true, onClick: () => void startNight(night) });
      actions.push({ label: 'В главное меню', onClick: () => core.returnToMenu() });
    }

    resultNode = createResultOverlay(
      {
        kind: kind === 'win' ? 'victory' : 'gameover',
        kicker: kind === 'win' ? 'Night shift report' : 'Signal lost',
        title: kind === 'win' ? '6 AM' : 'Game Over',
        subtitle,
        stats: [
          { label: 'Ночь', value: night === 6 ? 'Custom' : String(night) },
          { label: 'Время', value: kind === 'win' ? '6 AM' : snapshot.clockLabel },
          { label: 'Энергия', value: `${Math.max(0, Math.round(snapshot.power.battery))}%` },
        ],
      },
      actions,
    );
    overlayHost.appendChild(resultNode);
  }

  function showJumpscare(id: AnimatronicId): void {
    jumpscareNode = clearOverlay(jumpscareNode);
    const definition = animatronicById.get(id);
    if (!definition) return;
    jumpscareNode = createJumpscareOverlay(assetUrl(definition.sprite));
    overlayHost.appendChild(jumpscareNode);
  }

  function pauseGame(): void {
    if (pausedByUi || currentPhase !== 'playing') return;
    pausedByUi = true;
    core.pause();
    pauseNode = clearOverlay(pauseNode);
    pauseNode = createPauseOverlay({
      onResume: resumeGame,
      onRestart: () => void startNight(core.getSnapshot().night),
      onMenu: () => core.returnToMenu(),
    });
    overlayHost.appendChild(pauseNode);
  }

  function resumeGame(): void {
    if (!pausedByUi) return;
    pausedByUi = false;
    pauseNode = clearOverlay(pauseNode);
    core.resume();
  }

  function togglePause(): void {
    if (pausedByUi) resumeGame();
    else pauseGame();
  }

  // ---------------------------------------------------------------------
  //  Night lifecycle
  // ---------------------------------------------------------------------

  async function startNight(night: NightNumber): Promise<void> {
    if (!progress.unlocked.includes(night)) return;
    selectedNight = night;
    clearAllOverlays();
    clearIntro();
    renderMenu();

    try {
      await audio?.unlock();
    } catch {
      /* Audio is optional; the core silently ignores missing files. */
    }

    core.startNight(night);
    currentPhase = 'playing';
    core.pause();
    pausedByUi = true;
    showIntro(night);
  }

  // ---------------------------------------------------------------------
  //  Rendering
  // ---------------------------------------------------------------------

  function renderTablet(snapshot: GameSnapshot): void {
    const visible = snapshot.phase === 'playing' && snapshot.tabletUp;
    toggleClass(tablet.root, 'hidden', !visible);
    if (!visible) return;

    const camera: CameraInfo[] = cameras.map((item) => ({
      id: item.id,
      code: item.label,
      name: item.name,
      description: item.description,
      mapX: item.map.x,
      mapY: item.map.y,
      connections: item.connections,
    }));
    // На карте показываем не всех, иначе планшет становится читом: только тех,
    // кто уже подходит к двери офиса. Обычное «гуляние» по камерам остаётся
    // скрытым, а угроза у двери подсвечивает и комнату, и ребро к офису.
    const occupied = snapshot.animatronics.flatMap((animatronic) => {
      if (!animatronic.camera) return [];
      const threatening =
        animatronic.activity === 'approaching' ||
        animatronic.activity === 'atDoor' ||
        animatronic.activity === 'attacking';
      return threatening ? [animatronic.camera] : [];
    });

    tablet.update({
      cameras: camera,
      selectedId: snapshot.activeCamera,
      staticLevel: snapshot.sabotage?.active ? 0.72 : 0.06,
      jammed: Boolean(snapshot.sabotage?.active),
      occupied,
      nightLabel: snapshot.night === 6 ? 'Custom' : `Night ${snapshot.night}`,
      timeLabel: snapshot.clockLabel,
      doors: {
        left: { closed: snapshot.doors.left.closed, lightOn: snapshot.doors.left.lightOn },
        right: { closed: snapshot.doors.right.closed, lightOn: snapshot.doors.right.lightOn },
      },
    });

    const definition = cameraById.get(snapshot.activeCamera);
    tablet.feedHost.dataset.location = definition?.location ?? 'outdoor';
    tablet.feedHost.dataset.camera = snapshot.activeCamera;

    const visibleAnimatronics = snapshot.animatronics.filter(
      (animatronic) => animatronic.camera === snapshot.activeCamera && animatronic.activity !== 'dormant',
    );
    const signature = `${snapshot.activeCamera}:${visibleAnimatronics.map((a) => a.id).join(',')}`;
    if (feedFallback.dataset.signature === signature) return;
    feedFallback.dataset.signature = signature;
    feedFallback.replaceChildren();

    for (const animatronic of visibleAnimatronics) {
      const item = animatronicById.get(animatronic.id);
      if (!item) continue;
      feedFallback.appendChild(
        el('img', {
          class: 'feed-anim',
          attrs: { src: assetUrl(item.sprite), alt: item.name, draggable: 'false' },
          title: `${item.name} — ${item.title}`,
        }),
      );
    }
  }

  function render(snapshot: GameSnapshot): void {
    const inGame = snapshot.phase !== 'menu';
    toggleClass(menu.root, 'hidden', inGame);
    toggleClass(gameScreen, 'hidden', !inGame);

    if (!inGame) {
      toggleClass(tablet.root, 'hidden', true);
      syncRabbit(false);
      return;
    }

    const extended = snapshot as ExtendedSnapshot;
    const filletCount = Math.max(0, Math.floor(extended.pollock?.count ?? 0));
    syncRabbit(snapshot.phase === 'playing' && Boolean(extended.pollock?.rabbitEventActive));
    if (lastFilletCount > 0 && filletCount === 0) {
      hud.showMessage('Филе испортилось — запас пуст. Осторожно: кролики.', 'warn');
    }
    lastFilletCount = filletCount;

    hud.update({
      nightLabel: snapshot.night === 6 ? 'Custom' : `Night ${snapshot.night}`,
      timeLabel: snapshot.clockLabel,
      powerPercent: snapshot.power.battery,
      usageBars: Math.round(snapshot.power.usage),
      maxUsageBars: 6,
      left: {
        doorClosed: snapshot.doors.left.closed,
        lightOn: snapshot.doors.left.lightOn,
      },
      right: {
        doorClosed: snapshot.doors.right.closed,
        lightOn: snapshot.doors.right.lightOn,
      },
      monitorUp: snapshot.tabletUp,
      blackout: snapshot.power.blackout,
      filletCount,
    });

    renderTablet(snapshot);
  }

  // ---------------------------------------------------------------------
  //  Core event wiring
  // ---------------------------------------------------------------------

  const unsubscribers: Array<() => void> = [];

  unsubscribers.push(
    core.on('phase:change', ({ phase }) => {
      currentPhase = phase;

      if (phase === 'menu') {
        clearAllOverlays();
        clearIntro();
        pausedByUi = false;
        renderMenu();
        return;
      }

      if (phase !== 'jumpscare') {
        jumpscareNode = clearOverlay(jumpscareNode);
      }

      if (phase === 'playing') {
        menu.root.classList.add('hidden');
        gameScreen.classList.remove('hidden');
      }
    }),
  );

  unsubscribers.push(
    core.on('jumpscare', ({ id }) => {
      showJumpscare(id);
    }),
  );

  unsubscribers.push(
    core.on('night:win', ({ night }) => {
      completeNight(night);
      showResult('win', night, `Ночь ${night} пройдена. Смена окончена — 6 AM.`);
    }),
  );

  unsubscribers.push(
    core.on('night:lose', ({ night, cause, by }) => {
      const name = by ? animatronicById.get(by)?.name ?? 'Аниматроник' : 'Аниматроник';
      const subtitle =
        cause === 'blackout'
          ? 'Энергия кончилась. Свет погас, и темнота пришла за тобой.'
          : `${name} добрался до тебя. Дверь не выдержала.`;
      showResult('lose', night, subtitle);
    }),
  );

  unsubscribers.push(
    core.on('power:blackout', () => {
      hud.showMessage('Энергия отключена. Двери открыты.', 'danger');
    }),
  );

  unsubscribers.push(
    core.on('sabotage:start', ({ id }) => {
      const name = animatronicById.get(id)?.name ?? 'Помехи';
      hud.showMessage(`${name}: помехи на каналах и скачок энергии`, 'warn');
    }),
  );

  unsubscribers.push(
    core.on('sabotage:end', () => {
      hud.showMessage('Сигнал восстановлен', 'info');
    }),
  );

  // ---------------------------------------------------------------------
  //  Input
  // ---------------------------------------------------------------------

  const cameraHotkeys: Record<string, CameraId> = {
    '1': 'CAM1',
    '2': 'CAM2',
    '3': 'CAM3',
    '4': 'CAM4',
    '5': 'CAM5',
    '6': 'CAM6',
    '7': 'CAM7',
    '8': 'CAM8',
    '9': 'CAM9',
    '0': 'CAM10',
    '-': 'CAM11',
    '=': 'CAM12',
  };

  function onKeyDown(event: KeyboardEvent): void {
    if (event.repeat) return;
    // Во время «случки кроликов» ввод полностью заблокирован.
    if (rabbitActive) {
      event.preventDefault();
      return;
    }
    const key = event.key.toLowerCase();
    const snapshot = core.getSnapshot();

    if (snapshot.phase === 'menu') {
      if (key === 'enter' && progress.unlocked.includes(selectedNight)) {
        event.preventDefault();
        void startNight(selectedNight);
      }
      return;
    }

    if (introActive) {
      if (key === 'escape' || key === ' ' || key === 'enter') {
        event.preventDefault();
        finishIntro();
      }
      return;
    }

    if (snapshot.phase === 'win' || snapshot.phase === 'lose' || snapshot.phase === 'jumpscare') return;

    if (key === 'escape') {
      event.preventDefault();
      if (snapshot.tabletUp) core.setTabletUp(false);
      else togglePause();
      return;
    }

    if (key === 'p') {
      event.preventDefault();
      togglePause();
      return;
    }

    if (pausedByUi) return;

    if (key === ' ' || key === 'tab') {
      event.preventDefault();
      core.toggleTablet();
      return;
    }

    if (snapshot.tabletUp) {
      const camera = cameraHotkeys[key];
      if (camera) {
        event.preventDefault();
        core.selectCamera(camera);
        return;
      }
    }

    switch (key) {
      case 'a':
      case 'ф':
        core.toggleDoor('left');
        break;
      case 'd':
      case 'в':
        core.toggleDoor('right');
        break;
      case 'q':
      case 'й':
        core.toggleLight('left');
        break;
      case 'e':
      case 'у':
        core.toggleLight('right');
        break;
      default:
        break;
    }
  }

  function onVisibilityChange(): void {
    if (document.hidden && currentPhase === 'playing' && !pausedByUi) pauseGame();
  }

  function unlockAudioOnGesture(): void {
    if (audio && !audio.unlocked) void audio.unlock().catch(() => undefined);
  }

  window.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('pointerdown', unlockAudioOnGesture, { once: true });

  // ---------------------------------------------------------------------
  //  Boot + render loop
  // ---------------------------------------------------------------------

  renderMenu();
  render(core.getSnapshot());

  let frameRequest = 0;
  const frame = (): void => {
    if (disposed) return;
    render(core.getSnapshot());
    frameRequest = requestAnimationFrame(frame);
  };
  frameRequest = requestAnimationFrame(frame);

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameRequest);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('pointerdown', unlockAudioOnGesture);
      for (const unsubscribe of unsubscribers) unsubscribe();
      for (const node of [jumpscareNode, resultNode, pauseNode]) node?.remove();
      if (introTimer !== null) window.clearTimeout(introTimer);
      appLayer.remove();
    },
  };
}
