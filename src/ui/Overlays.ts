import { el } from './dom';
import type { ResultAction, ResultProps } from './types';

export type OverlayView = HTMLElement;

/** Full-screen jumpscare. The portrait must already be a resolved URL. */
export function createJumpscareOverlay(portraitUrl: string): OverlayView {
  const image = el('img', { attrs: { src: portraitUrl, alt: '' } });
  // Отдельный слой для тряски: scale-анимация на самой картинке не должна
  // перебивать shake (две анимации одного transform конфликтуют).
  const frame = el('div', { class: 'jumpscare-frame' }, [image]);
  return el('div', { class: 'jumpscare-overlay', attrs: { role: 'alert' } }, [
    frame,
    el('div', { class: 'jumpscare-flash' }),
  ]);
}

export function createResultOverlay(props: ResultProps, actions: readonly ResultAction[]): OverlayView {
  const isLoss = props.kind === 'gameover';
  const stats = el('div', { class: 'result-stats' }, []);

  for (const stat of props.stats) {
    stats.appendChild(
      el('div', { class: 'result-stat' }, [
        el('div', { class: 'k', text: stat.label }),
        el('div', { class: 'v', text: stat.value }),
      ]),
    );
  }

  const actionHost = el('div', { class: 'result-actions' }, []);
  for (const action of actions) {
    const button = el(
      'button',
      { class: `btn${action.primary ? ' btn--primary' : ''}`, attrs: { type: 'button' } },
      [action.label],
    );
    button.addEventListener('click', action.onClick);
    actionHost.appendChild(button);
  }

  return el('div', { class: 'overlay' }, [
    el('div', { class: 'result-card' }, [
      el('div', { class: 'kicker', text: props.kicker }),
      el('h2', { class: `result-title ${isLoss ? 'is-loss' : 'is-win'}`, text: props.title }),
      el('p', { class: 'result-sub', text: props.subtitle }),
      stats,
      actionHost,
    ]),
  ]);
}

export function createIntroOverlay(nightLabel: string): OverlayView {
  return el('div', { class: 'overlay intro-overlay' }, [
    el('div', { class: 'intro-night', text: nightLabel }),
    el('div', { class: 'intro-sub', text: '12 AM — смена начинается' }),
  ]);
}

/**
 * Полноэкранное видео события «случка кроликов». Видео зациклено и играет,
 * пока ядро не завершит событие; слой перекрывает весь интерфейс, поэтому
 * игрок физически не может нажимать двери/планшет.
 */
export function createRabbitOverlay(videoUrl: string): OverlayView {
  const video = el('video', {
    class: 'rabbit-video',
    attrs: { src: videoUrl, playsinline: '', loop: '', preload: 'auto' },
  });
  video.loop = true;
  video.playsInline = true;

  const start = (): void => {
    video.muted = false;
    void video.play().catch(() => {
      // Политика автоплея может запретить звук — тогда играем без него.
      video.muted = true;
      void video.play().catch(() => {});
    });
  };

  if (video.readyState >= 2) start();
  else video.addEventListener('loadeddata', start, { once: true });

  return el('div', { class: 'rabbit-overlay', attrs: { role: 'alert', 'aria-label': 'Случка кроликов' } }, [
    video,
    el('div', { class: 'rabbit-scanlines' }),
    el('div', { class: 'rabbit-caption' }, [
      el('span', { class: 'rabbit-caption-kicker', text: '// АВАРИЙНЫЙ СИГНАЛ //' }),
      el('strong', { text: 'СЛУЧКА КРОЛИКОВ' }),
    ]),
  ]);
}

export interface PauseHandlers {
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
}

export function createPauseOverlay(handlers: PauseHandlers): OverlayView {
  const actions = el('div', { class: 'result-actions' }, []);

  const add = (label: string, primary: boolean, onClick: () => void): void => {
    const button = el('button', { class: `btn${primary ? ' btn--primary' : ''}`, attrs: { type: 'button' } }, [label]);
    button.addEventListener('click', onClick);
    actions.appendChild(button);
  };

  add('Продолжить', true, handlers.onResume);
  add('Начать ночь заново', false, handlers.onRestart);
  add('В главное меню', false, handlers.onMenu);

  return el('div', { class: 'overlay' }, [
    el('div', { class: 'pause-card' }, [
      el('h2', { text: 'Пауза' }),
      el('p', { text: 'Смена приостановлена' }),
      actions,
    ]),
  ]);
}
