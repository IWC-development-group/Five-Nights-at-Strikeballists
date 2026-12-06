import { el, toggleClass } from './dom';
import type { CameraInfo, TabletHandlers, TabletProps } from './types';

export interface TabletView {
  readonly root: HTMLElement;
  /** Host element for the camera feed rendering (owned by VISUALS / App). */
  readonly feedHost: HTMLElement;
  update(props: TabletProps): void;
}

function readableCamera(camera: CameraInfo): string {
  return `${camera.code} — ${camera.name}`;
}

export function createTablet(handlers: TabletHandlers): TabletView {
  const mapGrid = el('div', { class: 'cam-map-grid', attrs: { role: 'group', 'aria-label': 'Список камер' } });
  const mapPanel = el('div', { class: 'cam-map' }, [
    el('div', { class: 'map-title', text: 'Камеры наблюдения' }),
    mapGrid,
  ]);

  const feedHost = el('div', { class: 'feed-visual' });
  const feedStatic = el('div', { class: 'feed-static' });
  const feedScan = el('div', { class: 'feed-scan' });
  const feedLabel = el('div', { class: 'feed-label', text: 'CAM —' });
  const feedTime = el('div', { class: 'feed-label', text: 'Night — // —' });
  const feedSignal = el('div', { class: 'feed-corner', text: 'Signal 100%' });
  const feedJam = el('div', { class: 'feed-jam hidden' }, [
    el('span', { text: 'Сигнал потерян' }),
    el('span', { text: '// Глушение канала //' }),
  ]);

  const feed = el('div', { class: 'feed' }, [
    feedHost,
    feedStatic,
    feedScan,
    el('div', { class: 'feed-overlay' }, [
      el('div', { class: 'feed-top' }, [
        feedLabel,
        el('div', { class: 'feed-corner' }, [el('span', { class: 'dot' }), 'REC']),
      ]),
      el('div', { class: 'feed-bottom' }, [feedTime, feedSignal]),
    ]),
    feedJam,
  ]);

  const closeButton = el(
    'button',
    { class: 'btn btn--ghost', attrs: { type: 'button' }, title: 'Опустить планшет (Esc)' },
    ['Опустить'],
  );
  closeButton.addEventListener('click', () => handlers.onClose());

  const footer = el('div', { class: 'tablet-footer' }, [
    el('span', { class: 'hint', text: 'Клик по камере — переключить. Esc / «Опустить» — вернуться в офис.' }),
    closeButton,
  ]);

  const header = el('div', { class: 'tablet-header' }, [
    el('div', { class: 'title' }, [el('span', { class: 'dot' }), el('span', { text: 'Surveillance // Camera system' })]),
    el('div', { class: 'status' }, [
      el('span', { text: 'LIVE' }),
      el('span', { text: 'Night shift' }),
    ]),
  ]);

  const tablet = el('div', { class: 'tablet' }, [
    header,
    el('div', { class: 'tablet-body' }, [mapPanel, feed]),
    footer,
  ]);

  const root = el('div', { class: 'tablet-layer' }, [tablet]);
  root.addEventListener('click', (event) => {
    if (event.target === root) handlers.onClose();
  });

  let cameraSignature = '';
  const buttons = new Map<string, HTMLButtonElement>();

  const syncCameraButtons = (cameras: readonly CameraInfo[]): void => {
    const signature = cameras.map((camera) => `${camera.id}:${camera.code}:${camera.name}`).join('|');
    if (signature === cameraSignature) return;
    cameraSignature = signature;
    buttons.clear();
    mapGrid.replaceChildren();

    for (const camera of cameras) {
      const button = el(
        'button',
        {
          class: 'cam-btn',
          attrs: { type: 'button', 'aria-label': readableCamera(camera) },
          title: camera.description ?? readableCamera(camera),
        },
        [
          el('span', { class: 'cam-id', text: camera.code }),
          el('span', { class: 'cam-name', text: camera.name }),
        ],
      );
      button.addEventListener('click', () => handlers.onSelectCamera(camera.id));
      buttons.set(camera.id, button);
      mapGrid.appendChild(button);
    }
  };

  return {
    root,
    feedHost,
    update(props: TabletProps) {
      syncCameraButtons(props.cameras);

      const occupied = new Set(props.occupied);
      for (const camera of props.cameras) {
        const button = buttons.get(camera.id);
        if (!button) continue;
        toggleClass(button, 'is-active', props.selectedId === camera.id);
        toggleClass(button, 'has-entity', occupied.has(camera.id));
        toggleClass(button, 'is-jammed', props.jammed);
      }

      const selected = props.cameras.find((camera) => camera.id === props.selectedId);
      feedLabel.textContent = selected ? readableCamera(selected) : 'CAM —';
      feedTime.textContent = `${props.nightLabel} // ${props.timeLabel}`;

      const level = Math.max(0, Math.min(1, props.staticLevel));
      feedStatic.style.opacity = String(0.08 + level * 0.6);
      toggleClass(feedStatic, 'is-heavy', level > 0.45);
      toggleClass(feedJam, 'hidden', !props.jammed);
      feedSignal.textContent = props.jammed ? 'Signal lost' : `Signal ${Math.round((1 - level) * 100)}%`;
      feed.dataset.camera = selected?.id ?? '';
    },
  };
}
