import { assetUrl, clamp, el, toggleClass } from './dom';
import type { HudHandlers, HudProps, MessageKind, UiDoorSide } from './types';

export interface HudView {
  readonly root: HTMLElement;
  update(props: HudProps): void;
  showMessage(text: string, kind?: MessageKind): void;
  clearMessage(): void;
}

interface ControlRefs {
  root: HTMLButtonElement;
  state: HTMLElement;
}

function createControl(caption: string, activeLabel: string, idleLabel: string, onClick: () => void): ControlRefs {
  const state = el('span', { class: 'state', text: idleLabel });
  const root = el('button', { class: 'control-btn', attrs: { type: 'button' } }, [
    el('span', { class: 'cap', text: caption }),
    state,
  ]);
  root.dataset.active = activeLabel;
  root.dataset.idle = idleLabel;
  root.addEventListener('click', onClick);
  return { root, state };
}

export function createHud(handlers: HudHandlers): HudView {
  const nightValue = el('span', { class: 'value', text: 'Night 1' });
  const clockTime = el('div', { class: 'time', text: '12 AM' });
  const clockMeta = el('div', { class: 'meta', text: 'Shift in progress' });

  const powerPercent = el('span', { class: 'percent', text: '100%' });
  const batteryFill = el('div', { class: 'battery-fill' });
  const powerPanel = el('div', { class: 'power-panel' }, [
    el('div', { class: 'row' }, [el('span', { class: 'label', text: 'Power left' }), powerPercent]),
    el('div', { class: 'battery' }, [batteryFill]),
  ]);

  const usageBars: HTMLElement[] = [];
  const usageHost = el('div', { class: 'usage-bars' });
  for (let i = 0; i < 6; i += 1) {
    const bar = el('span', { class: 'usage-bar' });
    usageBars.push(bar);
    usageHost.appendChild(bar);
  }
  const usageRow = el('div', { class: 'usage' }, [el('span', { class: 'label', text: 'Usage' }), usageHost]);
  powerPanel.appendChild(usageRow);

  const makeSide = (side: UiDoorSide): { door: ControlRefs; light: ControlRefs } => {
    const door = createControl('Дверь', 'Закрыта', 'Открыта', () => handlers.onToggleDoor(side));
    const light = createControl('Свет', 'Вкл', 'Выкл', () => handlers.onToggleLight(side));
    return { door, light };
  };

  const left = makeSide('left');
  const right = makeSide('right');

  const monitorButton = el(
    'button',
    { class: 'monitor-toggle', attrs: { type: 'button' }, title: 'Планшет видеонаблюдения' },
    ['Поднять планшет'],
  );
  monitorButton.addEventListener('click', () => handlers.onToggleMonitor());

  const message = el('div', { class: 'hud-message', attrs: { role: 'status', 'aria-live': 'polite' } });

  // Филе минтая: собранный запас. При нуле появляется риск «случки кроликов»,
  // поэтому панель мигает красным, когда запас пуст.
  const filletValue = el('span', { class: 'fillet-count', text: '0' });
  const filletPanel = el(
    'div',
    {
      class: 'hud-fillet is-empty',
      title: 'Филе минтая: собирайте кликом по камерам. Если запас опустеет — может начаться случка кроликов.',
    },
    [
      el('img', {
        class: 'fillet-icon',
        attrs: { src: assetUrl('assets/images/pollock_block.png'), alt: '', draggable: 'false' },
      }),
      el('div', { class: 'fillet-meta' }, [
        el('span', { class: 'label', text: 'Филе' }),
        filletValue,
      ]),
    ],
  );

  const leftColumn = el('div', { class: 'door-controls is-left' }, [left.door.root, left.light.root]);
  const rightColumn = el('div', { class: 'door-controls is-right' }, [right.door.root, right.light.root]);

  const root = el('div', { class: 'hud' }, [
    el('div', { class: 'hud-top' }, [
      el('div', { class: 'hud-night' }, [
        el('span', { class: 'label', text: 'Night' }),
        nightValue,
      ]),
      el('div', { class: 'hud-clock' }, [clockTime, clockMeta]),
      el('div', { class: 'hud-rec' }, [el('span', { class: 'dot' }), el('span', { text: 'REC' })]),
    ]),
    powerPanel,
    filletPanel,
    leftColumn,
    rightColumn,
    monitorButton,
    message,
  ]);

  let messageTimer: ReturnType<typeof setTimeout> | null = null;

  const syncControl = (control: ControlRefs, active: boolean, disabled: boolean): void => {
    toggleClass(control.root, 'is-active', active);
    toggleClass(control.root, 'is-disabled', disabled);
    control.root.disabled = disabled;
    const nextLabel = active ? control.root.dataset.active ?? '' : control.root.dataset.idle ?? '';
    if (control.state.textContent !== nextLabel) control.state.textContent = nextLabel;
  };

  return {
    root,
    update(props: HudProps) {
      nightValue.textContent = props.nightLabel;
      clockTime.textContent = props.timeLabel;

      const percent = clamp(props.powerPercent, 0, 100);
      const rounded = Math.floor(percent);
      powerPercent.textContent = `${rounded}%`;
      batteryFill.style.width = `${percent}%`;
      toggleClass(batteryFill, 'is-low', percent <= 35 && percent > 15);
      toggleClass(batteryFill, 'is-critical', percent <= 15);
      toggleClass(powerPanel, 'is-blackout', props.blackout);

      const maxBars = Math.max(1, Math.min(props.maxUsageBars, usageBars.length));
      for (let i = 0; i < usageBars.length; i += 1) {
        const bar = usageBars[i];
        if (!bar) continue;
        const on = i < props.usageBars && i < maxBars;
        toggleClass(bar, 'is-on', on);
        toggleClass(bar, 'is-high', on && props.usageBars >= 4);
        toggleClass(bar, 'is-max', on && props.usageBars >= 5);
        toggleClass(bar, 'hidden', i >= maxBars);
      }

      syncControl(left.door, props.left.doorClosed, props.blackout);
      syncControl(left.light, props.left.lightOn, props.blackout);
      syncControl(right.door, props.right.doorClosed, props.blackout);
      syncControl(right.light, props.right.lightOn, props.blackout);

      toggleClass(monitorButton, 'is-up', props.monitorUp);
      monitorButton.textContent = props.monitorUp ? 'Опустить планшет' : 'Поднять планшет';
      monitorButton.disabled = props.blackout;

      const fillet = Math.max(0, Math.floor(props.filletCount));
      filletValue.textContent = String(fillet);
      toggleClass(filletPanel, 'is-empty', fillet <= 0);

      clockMeta.textContent = props.blackout ? 'Power failure' : 'Shift in progress';
    },
    showMessage(text: string, kind: MessageKind = 'info') {
      message.textContent = text;
      message.classList.add('is-visible');
      message.classList.toggle('is-danger', kind === 'danger');
      message.classList.toggle('is-warn', kind === 'warn');

      if (messageTimer !== null) clearTimeout(messageTimer);
      messageTimer = setTimeout(() => {
        message.classList.remove('is-visible');
        messageTimer = null;
      }, 2600);
    },
    clearMessage() {
      if (messageTimer !== null) {
        clearTimeout(messageTimer);
        messageTimer = null;
      }
      message.classList.remove('is-visible');
    },
  };
}
