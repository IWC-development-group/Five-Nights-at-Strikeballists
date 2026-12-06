import { clear, el, toggleClass } from './dom';
import type { MenuHandlers, MenuProps } from './types';

export interface MenuScreenView {
  readonly root: HTMLElement;
  update(props: MenuProps): void;
}

/**
 * Title screen. The START button doubles as the browser audio-unlock gesture:
 * the adapter calls AudioManager.unlock() from `onStart`.
 */
export function createMenuScreen(handlers: MenuHandlers): MenuScreenView {
  const nightsHost = el('div', { class: 'menu-nights', attrs: { role: 'group', 'aria-label': 'Выбор ночи' } });

  const startButton = el(
    'button',
    { class: 'btn btn--primary', attrs: { type: 'button' }, title: 'Начать смену' },
    ['Начать смену'],
  );
  startButton.addEventListener('click', () => handlers.onStart());

  const root = el('section', { class: 'screen menu-screen scanlines vignette' }, [
    el('div', { class: 'menu-emblem' }, [
      el('span', { class: 'menu-kicker', text: 'IWC Development Group presents' }),
      el('h1', { class: 'menu-title' }, [
        'Five Nights',
        el('span', { class: 'accent', text: 'at Strikeballists' }),
      ]),
      el('p', {
        class: 'menu-subtitle',
        text: 'Страйкбольный полигон. Ленинградская область. 00:00 — 06:00. Ты не один на смене.',
      }),
    ]),
    nightsHost,
    el('div', { class: 'menu-actions' }, [
      startButton,
      el('p', {
        class: 'menu-hint',
        text: 'Нажми «Начать смену», чтобы разблокировать звук. Наушники рекомендуются.',
      }),
    ]),
    el('footer', { class: 'menu-footer' }, [
      el('span', { text: 'v0.1 // Night Shift Protocol' }),
      el('span', { text: 'Strikeball Polygon // Leningrad Oblast' }),
    ]),
    el('div', { class: 'noise' }),
  ]);

  return {
    root,
    update(props: MenuProps) {
      clear(nightsHost);

      for (const night of props.nights) {
        const selected = night.id === props.selectedNight;
        const button = el(
          'button',
          {
            class: 'night-btn',
            title: night.locked ? 'Ночь заблокирована' : night.subtitle ?? `Ночь ${night.id}`,
            attrs: {
              type: 'button',
              'aria-pressed': selected ? 'true' : 'false',
              'aria-label': `Ночь ${night.id}${night.locked ? ' (заблокирована)' : ''}`,
            },
          },
          [
            el('span', { class: 'night-num', text: night.label }),
            el('span', { class: 'night-cap', text: night.subtitle ?? 'Night' }),
          ],
        );

        toggleClass(button, 'is-selected', selected);
        toggleClass(button, 'is-locked', night.locked);
        button.disabled = night.locked;

        if (!night.locked) {
          button.addEventListener('click', () => handlers.onSelectNight(night.id));
        }

        nightsHost.appendChild(button);
      }

      const disabled = !props.canStart;
      startButton.disabled = disabled;
      toggleClass(startButton, 'btn--ghost', disabled);
    },
  };
}
