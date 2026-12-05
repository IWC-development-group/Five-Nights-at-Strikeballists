/**
 * Composition root: ядро + звук + временная DOM-обвязка.
 *
 * Отдельные модули VISUALS (src/visuals/) и GUI (src/ui/) подключаются сюда
 * через свои export-функции после слияния веток:
 *   mountVisuals(root, core)
 *   mountUi(root, core, audio)
 * Пока их нет — работает эта отладочная обвязка (не финальный арт).
 */

import './styles.css';
import { BrowserAudioEngine, GameCore } from './core';
import type {
  AnimatronicId,
  CameraId,
  CameraLocation,
  DoorSide,
  GamePhase,
  GameSnapshot,
  NightNumber,
} from './types/game';

const audio = new BrowserAudioEngine();
const core = new GameCore({ audio });

const cameras = core.getCameras();
const animatronics = core.getAnimatronics();
const animById = new Map(animatronics.map((a) => [a.id, a]));

const CAM_BG: Record<CameraLocation, string> = {
  bar: 'radial-gradient(ellipse at 50% 30%, #2a2119, #0b0a08 70%)',
  mertvyak: 'radial-gradient(ellipse at 50% 30%, #1a2320, #070908 70%)',
  fixprice: 'radial-gradient(ellipse at 50% 30%, #22303a, #080b0d 70%)',
  ozon: 'radial-gradient(ellipse at 50% 30%, #1b2b3c, #070a0d 70%)',
  outdoor: 'radial-gradient(ellipse at 50% 30%, #1c2126, #060708 70%)',
  warehouse: 'radial-gradient(ellipse at 50% 30%, #232019, #070605 70%)',
  cove: 'radial-gradient(ellipse at 50% 30%, #1e1a24, #060507 70%)',
};

let selectedNight: NightNumber = 1;

// ---------------------------------------------------------------------------
//  Разметка
// ---------------------------------------------------------------------------

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Не найден #app');

app.innerHTML = `
  <div class="game">
    <section class="office" id="office">
      <div class="office-bg"></div>
      <div class="desk"></div>

      <div class="doorway" data-side="left">
        <div class="door-glow"></div>
        <div class="door-anims"></div>
        <div class="door-panel"></div>
        <div class="door-tag">ЛЕВАЯ ДВЕРЬ</div>
      </div>

      <div class="doorway" data-side="right">
        <div class="door-glow"></div>
        <div class="door-anims"></div>
        <div class="door-panel"></div>
        <div class="door-tag">ПРАВАЯ ДВЕРЬ</div>
      </div>

      <div class="office-hint">A / D — двери · Q / E — свет · ПРОБЕЛ — планшет · ESC — меню</div>
      <div class="vignette"></div>
      <div class="danger-flash" id="danger-flash"></div>
    </section>

    <div class="office-controls left">
      <button class="ctrl" data-action="light" data-side="left">СВЕТ</button>
      <button class="ctrl danger" data-action="door" data-side="left">ДВЕРЬ</button>
    </div>
    <div class="office-controls right">
      <button class="ctrl" data-action="light" data-side="right">СВЕТ</button>
      <button class="ctrl danger" data-action="door" data-side="right">ДВЕРЬ</button>
    </div>

    <section class="tablet" id="tablet">
      <header class="tablet-head">
        <span class="rec">● REC</span>
        <span class="cam-title" id="cam-title"></span>
        <span class="sabotage-warn" id="sabotage-warn">ПОМЕХИ</span>
      </header>
      <div class="tablet-view" id="cam-view">
        <div class="cam-stage" id="cam-stage"></div>
        <div class="cam-loc" id="cam-loc"></div>
        <div class="stage-badge" id="stage-badge"></div>
        <div class="cam-static" id="cam-static"></div>
      </div>
      <div class="cam-grid" id="cam-grid"></div>
    </section>

    <footer class="hud">
      <div class="hud-left">
        <div class="battery-label">ЭНЕРГИЯ <b id="battery">100%</b></div>
        <div class="battery-bar"><i id="battery-fill"></i></div>
        <div class="usage">USAGE <span class="usage-bars" id="usage-bars"></span></div>
      </div>

      <button class="tablet-toggle" id="tablet-toggle">ПЛАНШЕТ</button>

      <div class="hud-right">
        <div class="night" id="night">НОЧЬ 1</div>
        <div class="clock" id="clock">12 AM</div>
      </div>
    </footer>

    <div class="blackout" id="blackout"></div>

    <div class="screen menu" id="screen-menu">
      <h1>FIVE NIGHTS<br /><span>AT STRIKEBALLISTS</span></h1>
      <p class="sub">Страйкбольный полигон · Ленинградская область</p>
      <div class="menu-sprites"></div>
      <div class="night-picker" id="night-picker"></div>
      <button class="big-btn" id="start-btn">НАЧАТЬ НОЧЬ</button>
      <p class="hint">
        Следи за камерами, закрывай двери и береги энергию. Доживи до 6 AM.
        Магпулба не любит, когда его укрытие (CAM 12) остаётся без внимания.
      </p>
    </div>

    <div class="screen win" id="screen-win">
      <h2>6 AM</h2>
      <p class="sub" id="win-sub">Ночь пройдена</p>
      <div class="win-actions" style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
        <button class="big-btn" data-act="next">СЛЕДУЮЩАЯ НОЧЬ</button>
        <button class="ghost-btn" data-act="menu">В МЕНЮ</button>
      </div>
    </div>

    <div class="screen lose" id="screen-lose">
      <h2>GAME OVER</h2>
      <p class="sub" id="lose-sub">Тебя достали</p>
      <div style="display:flex; gap:12px; flex-wrap:wrap; justify-content:center;">
        <button class="big-btn" data-act="retry">ЕЩЁ РАЗ</button>
        <button class="ghost-btn" data-act="menu">В МЕНЮ</button>
      </div>
    </div>

    <div class="jumpscare" id="jumpscare"><img id="jumpscare-img" alt="скример" /></div>
    <div class="debug-badge">CORE_LOGIC · TEMPORARY RENDER LAYER</div>
  </div>
`;

function must<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Не найден элемент: ${selector}`);
  return el;
}

// ---------------------------------------------------------------------------
//  Ссылки на DOM
// ---------------------------------------------------------------------------

const office = must<HTMLElement>('#office');
const tablet = must<HTMLElement>('#tablet');
const tabletToggle = must<HTMLButtonElement>('#tablet-toggle');
const camView = must<HTMLElement>('#cam-view');
const camStage = must<HTMLElement>('#cam-stage');
const camTitle = must<HTMLElement>('#cam-title');
const camLoc = must<HTMLElement>('#cam-loc');
const stageBadge = must<HTMLElement>('#stage-badge');
const camStatic = must<HTMLElement>('#cam-static');
const sabotageWarn = must<HTMLElement>('#sabotage-warn');
const batteryEl = must<HTMLElement>('#battery');
const batteryFill = must<HTMLElement>('#battery-fill');
const usageBars = must<HTMLElement>('#usage-bars');
const clockEl = must<HTMLElement>('#clock');
const nightEl = must<HTMLElement>('#night');
const blackoutEl = must<HTMLElement>('#blackout');
const dangerFlash = must<HTMLElement>('#danger-flash');

const screens: Record<'menu' | 'win' | 'lose', HTMLElement> = {
  menu: must<HTMLElement>('#screen-menu'),
  win: must<HTMLElement>('#screen-win'),
  lose: must<HTMLElement>('#screen-lose'),
};

const jumpscareEl = must<HTMLElement>('#jumpscare');
const jumpscareImg = must<HTMLImageElement>('#jumpscare-img');

// ---------------------------------------------------------------------------
//  Статическая сборка элементов
// ---------------------------------------------------------------------------

// Спрайты в меню.
const menuSprites = must<HTMLElement>('.menu-sprites');
for (const def of animatronics) {
  const img = document.createElement('img');
  img.src = def.sprite;
  img.alt = def.name;
  img.title = `${def.name} — ${def.title}`;
  menuSprites.appendChild(img);
}

// Кнопки ночей.
const nightPicker = must<HTMLElement>('#night-picker');
const nightButtons = new Map<NightNumber, HTMLButtonElement>();
for (const n of [1, 2, 3, 4, 5, 6] as const) {
  const btn = document.createElement('button');
  btn.textContent = n === 6 ? 'C' : String(n);
  btn.title = core.getNightConfig(n).label;
  btn.addEventListener('click', () => {
    selectedNight = n;
    syncNightPicker();
  });
  nightPicker.appendChild(btn);
  nightButtons.set(n, btn);
}

function syncNightPicker(): void {
  for (const [n, btn] of nightButtons) btn.classList.toggle('active', n === selectedNight);
}
syncNightPicker();

// Полоски потребления.
const usageBarEls: HTMLElement[] = [];
for (let i = 0; i < 6; i += 1) {
  const bar = document.createElement('i');
  usageBars.appendChild(bar);
  usageBarEls.push(bar);
}

// Спрайты у дверей офиса.
const doorImgs = new Map<string, HTMLImageElement>();
for (const side of ['left', 'right'] as const) {
  const holder = must<HTMLElement>(`.doorway[data-side="${side}"] .door-anims`);
  for (const def of animatronics) {
    const img = document.createElement('img');
    img.src = def.sprite;
    img.alt = def.name;
    img.className = 'anim';
    holder.appendChild(img);
    doorImgs.set(`${side}:${def.id}`, img);
  }
}

// Спрайты в окне камеры.
const camImgs = new Map<AnimatronicId, HTMLImageElement>();
for (const def of animatronics) {
  const img = document.createElement('img');
  img.src = def.sprite;
  img.alt = def.name;
  img.className = 'cam-anim';
  camStage.appendChild(img);
  camImgs.set(def.id, img);
}

// Кнопки камер.
const camGrid = must<HTMLElement>('#cam-grid');
const camButtons = new Map<CameraId, HTMLButtonElement>();
for (const cam of cameras) {
  const btn = document.createElement('button');
  btn.className = 'cam-btn';
  btn.textContent = cam.label;
  btn.title = cam.name;
  btn.addEventListener('click', () => {
    core.setTabletUp(true);
    core.selectCamera(cam.id);
  });
  camGrid.appendChild(btn);
  camButtons.set(cam.id, btn);
}

// ---------------------------------------------------------------------------
//  Управление
// ---------------------------------------------------------------------------

tabletToggle.addEventListener('click', () => core.toggleTablet());

for (const btn of document.querySelectorAll<HTMLButtonElement>('.ctrl')) {
  btn.addEventListener('click', () => {
    const side = btn.dataset.side as DoorSide;
    if (btn.dataset.action === 'door') core.toggleDoor(side);
    else core.toggleLight(side);
  });
}

document.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  const key = event.key.toLowerCase();

  switch (key) {
    case ' ':
    case 'tab':
      event.preventDefault();
      core.toggleTablet();
      break;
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
    case 'escape':
      core.returnToMenu();
      break;
    default:
      break;
  }

  if (core.getSnapshot().tabletUp && /^[1-9]$/.test(key)) {
    const index = Number(key) - 1;
    const cam = cameras[index];
    if (cam) core.selectCamera(cam.id);
  }
});

// Клики по экранам результатов.
document.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!target) return;
  const snapshot = core.getSnapshot();

  switch (target.dataset.act) {
    case 'retry':
      void startNight(snapshot.night);
      break;
    case 'next': {
      const next = Math.min(6, snapshot.night + 1) as NightNumber;
      void startNight(next);
      break;
    }
    case 'menu':
      core.returnToMenu();
      break;
    default:
      break;
  }
});

async function startNight(night: NightNumber): Promise<void> {
  selectedNight = night;
  syncNightPicker();
  await audio.unlock();
  core.startNight(night);
}

must<HTMLButtonElement>('#start-btn').addEventListener('click', () => {
  void startNight(selectedNight);
});

// Мышь/тач тоже разблокируют звук (на случай, если старт прошёл мимо кнопки).
document.addEventListener(
  'pointerdown',
  () => {
    if (!audio.unlocked) void audio.unlock();
  },
  { once: true },
);

// ---------------------------------------------------------------------------
//  Реакция на события ядра
// ---------------------------------------------------------------------------

core.on('jumpscare', ({ id }) => {
  const def = animById.get(id);
  if (def) jumpscareImg.src = def.sprite;
  jumpscareEl.classList.add('on');
});

core.on('phase:change', ({ phase }) => {
  if (phase !== 'jumpscare') jumpscareEl.classList.remove('on');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    core.pause();
  } else {
    lastFrame = performance.now();
    core.resume();
  }
});

// ---------------------------------------------------------------------------
//  Рендер
// ---------------------------------------------------------------------------

function renderScreen(phase: GamePhase): void {
  screens.menu.classList.toggle('on', phase === 'menu');
  screens.win.classList.toggle('on', phase === 'win');
  screens.lose.classList.toggle('on', phase === 'lose');
}

function render(snapshot: GameSnapshot): void {
  const { power, doors } = snapshot;

  clockEl.textContent = snapshot.clockLabel;
  nightEl.textContent = `НОЧЬ ${snapshot.night}`;

  const battery = Math.max(0, Math.round(power.battery));
  batteryEl.textContent = `${battery}%`;
  batteryFill.style.width = `${battery}%`;
  batteryFill.className = battery <= 15 ? 'critical' : battery <= 35 ? 'low' : '';

  const usage = Math.round(power.usage);
  usageBarEls.forEach((bar, index) => {
    const level = index + 1;
    bar.classList.toggle('on', level <= usage);
    bar.classList.toggle('mid', level >= 3 && level <= 4);
    bar.classList.toggle('high', level >= 5);
  });

  for (const side of ['left', 'right'] as const) {
    const sideDoors = doors[side];
    const doorway = must<HTMLElement>(`.doorway[data-side="${side}"]`);
    doorway.classList.toggle('closed', sideDoors.closed);
    doorway.classList.toggle('lit', sideDoors.lightOn && !sideDoors.closed);

    const doorBtn = must<HTMLButtonElement>(`.ctrl[data-action="door"][data-side="${side}"]`);
    const lightBtn = must<HTMLButtonElement>(`.ctrl[data-action="light"][data-side="${side}"]`);
    doorBtn.classList.toggle('active', sideDoors.closed);
    lightBtn.classList.toggle('active', sideDoors.lightOn);
  }

  const threatHere = (['left', 'right'] as const).some(
    (side) => snapshot.threatByDoor[side] !== null && doors[side].lightOn,
  );
  dangerFlash.classList.toggle('on', threatHere);

  for (const [key, img] of doorImgs) {
    const [side, id] = key.split(':') as [DoorSide, AnimatronicId];
    img.classList.toggle(
      'visible',
      snapshot.threatByDoor[side] === id && doors[side].lightOn && !doors[side].closed,
    );
  }

  tablet.classList.toggle('open', snapshot.tabletUp);
  document.body.classList.toggle('tablet-open', snapshot.tabletUp);

  const active = cameras.find((c) => c.id === snapshot.activeCamera) ?? cameras[0];
  if (active) {
    camTitle.textContent = `${active.label} · ${active.name}`;
    camLoc.innerHTML = `${active.label}<small>${active.name.toUpperCase()}</small>`;
    camView.style.background = CAM_BG[active.location];
  }

  for (const [id, img] of camImgs) {
    const state = snapshot.animatronics.find((a) => a.id === id);
    img.classList.toggle('visible', state?.camera === snapshot.activeCamera);
  }

  for (const [id, btn] of camButtons) {
    btn.classList.toggle('active', id === snapshot.activeCamera);
  }

  const magpulba = snapshot.animatronics.find((a) => a.id === 'magpulba');
  if (snapshot.activeCamera === 'CAM12' && magpulba && magpulba.stage > 0) {
    stageBadge.textContent = `СТАДИЯ ${magpulba.stage}/4`;
  } else {
    stageBadge.textContent = '';
  }

  const sabotage = snapshot.sabotage;
  camStatic.classList.toggle('heavy', Boolean(sabotage?.active));
  sabotageWarn.classList.toggle('on', Boolean(sabotage?.active));

  blackoutEl.classList.toggle('on', power.blackout);
  office.style.filter = power.blackout ? 'brightness(0.12)' : '';

  renderScreen(snapshot.phase);
  screens.win.classList.toggle('on', snapshot.phase === 'win');
  screens.lose.classList.toggle('on', snapshot.phase === 'lose');

  if (snapshot.phase === 'win') {
    must<HTMLElement>('#win-sub').textContent = `Ночь ${snapshot.night} пройдена. 6 AM.`;
  }
  if (snapshot.phase === 'lose') {
    const by = snapshot.animatronics.find((a) => a.door !== null && a.activity === 'atDoor');
    must<HTMLElement>('#lose-sub').textContent = by
      ? `${animById.get(by.id)?.name ?? 'Аниматроник'} добрался до тебя.`
      : 'Энергия кончилась. Свет погас.';
  }
}

// ---------------------------------------------------------------------------
//  Главный цикл
// ---------------------------------------------------------------------------

let lastFrame = performance.now();

function frame(now: number): void {
  const dt = now - lastFrame;
  lastFrame = now;
  core.update(dt);
  render(core.getSnapshot());
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
