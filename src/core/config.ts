/**
 * Статические данные мира и баланс.
 * Владелец: CORE_LOGIC. VISUALS/GUI читают через GameCoreApi.getCameras()/getAnimatronics().
 */

import type {
  AmbientKey,
  AnimatronicDefinition,
  AnimatronicId,
  CameraDefinition,
  CameraId,
  NightConfig,
  NightNumber,
  SfxKey,
  SoundDefinition,
  SoundKey,
} from '../types/game';
import { ANIMATRONIC_IDS } from '../types/game';

// ---------------------------------------------------------------------------
//  Камеры (12 штук, сетка 4×3 на планшете)
// ---------------------------------------------------------------------------

export const CAMERAS: readonly CameraDefinition[] = [
  {
    id: 'CAM1',
    label: 'CAM 1',
    name: 'Бар «Сталкер»',
    location: 'bar',
    map: { x: 18, y: 14 },
    connections: ['CAM2', 'CAM4', 'CAM9'],
    ambient: 'ambient:jeff',
    description: 'Главный зал бара: стойка, столы, стены в нашивках группировок.',
  },
  {
    id: 'CAM2',
    label: 'CAM 2',
    name: 'Сцена бара',
    location: 'bar',
    map: { x: 50, y: 14 },
    connections: ['CAM1', 'CAM3'],
    ambient: 'ambient:jeff',
    description: 'Небольшая сцена. Джефф любит играть здесь соло.',
  },
  {
    id: 'CAM3',
    label: 'CAM 3',
    name: 'Мертвяк',
    location: 'mertvyak',
    map: { x: 82, y: 14 },
    connections: ['CAM4', 'CAM2'],
    ambient: 'ambient:mertvyak',
    description: 'Склад сломанных аниматроников. Здесь сидит Салим.',
  },
  {
    id: 'CAM4',
    label: 'CAM 4',
    name: 'Коридор Мертвяка',
    location: 'mertvyak',
    map: { x: 18, y: 38 },
    connections: ['CAM1', 'CAM3', 'CAM9'],
    ambient: 'ambient:mertvyak',
    description: 'Узкий коридор с мигающей лампой. Ведёт к левой двери офиса.',
  },
  {
    id: 'CAM5',
    label: 'CAM 5',
    name: 'Fix Price',
    location: 'fixprice',
    map: { x: 50, y: 38 },
    connections: ['CAM6', 'CAM9', 'CAM11'],
    ambient: 'ambient:magnit',
    description: 'Продуктовый магазин. Полки, ценники, шарики для страйкбола.',
  },
  {
    id: 'CAM6',
    label: 'CAM 6',
    name: 'Кассы Fix Price',
    location: 'fixprice',
    map: { x: 82, y: 38 },
    connections: ['CAM5', 'CAM8'],
    ambient: 'ambient:magnit',
    description: 'Выход из магазина и кассовая зона.',
  },
  {
    id: 'CAM7',
    label: 'CAM 7',
    name: 'Ozon ПВЗ',
    location: 'ozon',
    map: { x: 18, y: 62 },
    connections: ['CAM8', 'CAM9', 'CAM10'],
    ambient: 'ambient:ozon',
    description: 'Пункт выдачи заказов: стеллажи с посылками.',
  },
  {
    id: 'CAM8',
    label: 'CAM 8',
    name: 'Парковка Ozon',
    location: 'ozon',
    map: { x: 50, y: 62 },
    connections: ['CAM7', 'CAM6'],
    ambient: 'ambient:ozon',
    description: 'Парковка перед ПВЗ, фонари и брошенные машины.',
  },
  {
    id: 'CAM9',
    label: 'CAM 9',
    name: 'Плац',
    location: 'outdoor',
    map: { x: 82, y: 62 },
    connections: ['CAM1', 'CAM5', 'CAM7', 'CAM10', 'CAM11'],
    ambient: null,
    description: 'Открытая площадь полигона. Отсюда дороги расходятся во все стороны.',
  },
  {
    id: 'CAM10',
    label: 'CAM 10',
    name: 'Бетонка',
    location: 'outdoor',
    map: { x: 18, y: 86 },
    connections: ['CAM7', 'CAM9', 'CAM12'],
    ambient: null,
    description: 'Бетонная дорога вдоль забора. Прямой выход к правой двери офиса.',
  },
  {
    id: 'CAM11',
    label: 'CAM 11',
    name: 'Склад',
    location: 'warehouse',
    map: { x: 50, y: 86 },
    connections: ['CAM5', 'CAM9'],
    ambient: null,
    description: 'Ангар со сломанным светом и штабелями ящиков.',
  },
  {
    id: 'CAM12',
    label: 'CAM 12',
    name: 'Укрытие Магпулбы',
    location: 'cove',
    map: { x: 82, y: 86 },
    connections: ['CAM10'],
    ambient: null,
    description: 'Заброшенная засада у забора. Магпулба сидит тут и давится магазином.',
  },
];

// ---------------------------------------------------------------------------
//  Аниматроники
// ---------------------------------------------------------------------------

export const ANIMATRONICS: readonly AnimatronicDefinition[] = [
  {
    id: 'bulba',
    name: 'Бульба',
    title: 'Тактичный страйкболист',
    description:
      'Угрожает шариками для магазина и не выпускает подик из рук. Идёт через бар и Мертвяк к левой двери.',
    route: ['CAM1', 'CAM2', 'CAM3', 'CAM4'],
    door: 'left',
    sprite: 'assets/animatronics/bulba.png',
    color: 0xffa028,
  },
  {
    id: 'jeff',
    name: 'Джефф',
    title: 'Гитарный солист',
    description:
      'Играет соло на гитаре, которую держит под мотнёй. Перед атакой слышно его музыку с правой стороны.',
    route: ['CAM2', 'CAM1', 'CAM9', 'CAM10'],
    door: 'right',
    sprite: 'assets/animatronics/jeff.png',
    color: 0x3fa9f5,
  },
  {
    id: 'logko',
    name: 'Логко',
    title: 'Мексиканский жизнелюб',
    description:
      'Жизнерадостный и шумный. Быстро проходит Fix Price и Кассы, выходит на плац и ломится в правую дверь.',
    route: ['CAM5', 'CAM6', 'CAM9'],
    door: 'right',
    sprite: 'assets/animatronics/logko.png',
    color: 0x39d353,
  },
  {
    id: 'magpulba',
    name: 'Магпулба',
    title: 'Быстрый страйкболист',
    description:
      'Сидит в укрытии (CAM 12) с резиновым магазином от АК в зубах. Если долго не смотреть на его укрытие — делает рывок в правую дверь.',
    route: ['CAM12', 'CAM10'],
    door: 'right',
    sprite: 'assets/animatronics/magpulba.png',
    color: 0xb26bff,
  },
  {
    id: 'rapha',
    name: 'Рафа',
    title: 'Топ-1 Quake Live',
    description:
      'Страф-прыжками телепортируется между точками и бьёт с непредсказуемой двери. Свет у двери заставляет его отступить.',
    route: ['CAM11', 'CAM9', 'CAM10', 'CAM7'],
    door: 'random',
    sprite: 'assets/animatronics/rapha.png',
    color: 0xff5c5c,
  },
  {
    id: 'thoma',
    name: 'Тома',
    title: 'Главная мразь IWC',
    description:
      'К дверям не ходит. Саботирует системы: всплеск расхода энергии и помехи на планшете.',
    route: ['CAM8', 'CAM6', 'CAM11', 'CAM3'],
    door: 'none',
    sprite: 'assets/animatronics/thoma.png',
    color: 0x9aa4b2,
  },
];

// ---------------------------------------------------------------------------
//  Баланс
// ---------------------------------------------------------------------------

export const BALANCE = {
  /** Время ночи: 6 игровых часов * 45 секунд. */
  hourDurationMs: 45_000,
  /** Как часто аниматроник проверяет, не пора ли двинуться. */
  moveCheckMs: 4_800,
  /** Сколько стоит у двери до попытки зайти (окно реакции игрока). */
  doorDwellMs: 2_800,
  /** Откат после того, как игрок закрыл дверь. */
  retreatCooldownMs: 9_000,
  /** Базовый расход энергии (%/с) при usage = 1. 0.14 => ночь в 270 c съедает ~38%. */
  baseDrainPerSecond: 0.14,
  /** Потолок usage (для HUD-полосок). */
  maxUsage: 6,

  magpulba: {
    /** Период роста стадии, если игрок не смотрит на CAM 12. */
    stageIntervalMs: 6_500,
    /** Задержка рывка до удара в дверь. */
    rushDelayMs: 1_800,
  },

  rapha: {
    /** Период телепорта между камерами. */
    teleportMs: 3_200,
    /** Сколько ждёт у двери до атаки. */
    doorWaitMs: 2_000,
  },

  thoma: {
    /** Интервал между саботажами. */
    sabotageIntervalMs: 34_000,
    /** Длительность саботажа. */
    sabotageDurationMs: 6_000,
    /** Дополнительные полоски расхода во время саботажа. */
    sabotageUsage: 2,
  },

  blackout: {
    /** Минимальная пауза тьмы перед скримером. */
    minDelayMs: 8_000,
    /** Максимальная пауза тьмы перед скримером. */
    maxDelayMs: 20_000,
  },

  pollock: {
    /** Delay before spawning the next pollock pickup when none is on map. */
    spawnMinMs: 18_000,
    spawnMaxMs: 30_000,
    /** How long collected stock lasts before fully resetting to 0. */
    stockLifetimeMs: 25_000,
    /** While count is 0, check rabbit-event chance every N ms. */
    rabbitCheckMs: 8_000,
    /** Chance to trigger rabbit event on each check when count is 0. */
    rabbitChance: 0.35,
    /** Rabbit event duration range. */
    rabbitMinMs: 10_000,
    rabbitMaxMs: 15_000,
  },
} as const;

// ---------------------------------------------------------------------------
//  Ночи
// ---------------------------------------------------------------------------

const NIGHT_LABELS: Record<NightNumber, string> = {
  1: 'Ночь 1',
  2: 'Ночь 2',
  3: 'Ночь 3',
  4: 'Ночь 4',
  5: 'Ночь 5',
  6: 'Ночь 6 — Custom Night',
};

const NIGHT_AI: Record<NightNumber, Record<AnimatronicId, number>> = {
  1: { bulba: 1, jeff: 2, logko: 3, magpulba: 1, rapha: 0, thoma: 0 },
  2: { bulba: 3, jeff: 5, logko: 5, magpulba: 3, rapha: 2, thoma: 1 },
  3: { bulba: 5, jeff: 7, logko: 8, magpulba: 5, rapha: 4, thoma: 3 },
  4: { bulba: 8, jeff: 10, logko: 11, magpulba: 8, rapha: 7, thoma: 5 },
  5: { bulba: 11, jeff: 13, logko: 14, magpulba: 12, rapha: 10, thoma: 8 },
  6: { bulba: 20, jeff: 20, logko: 20, magpulba: 20, rapha: 20, thoma: 20 },
};

export const NIGHTS: readonly NightConfig[] = ([1, 2, 3, 4, 5, 6] as const).map((night) => ({
  night,
  label: NIGHT_LABELS[night],
  hourDurationMs: BALANCE.hourDurationMs,
  aiLevels: NIGHT_AI[night],
  powerDrainMultiplier: 1,
  startingBattery: 100,
}));

export function getNightConfigStatic(night: NightNumber): NightConfig {
  const found = NIGHTS.find((n) => n.night === night);
  if (!found) throw new Error(`Неизвестная ночь: ${night}`);
  return found;
}

// ---------------------------------------------------------------------------
//  Библиотека звуков
// ---------------------------------------------------------------------------

const A = (file: string) => `assets/audio/${file}`;
const SFX_FILES: ReadonlyArray<readonly [SfxKey, string]> = [
  ['sfx:cameraButton', 'sfx_cameraButton.mp3'],
  ['sfx:doorOpen', 'sfx_doorOpen.mp3'],
  ['sfx:doorClose', 'sfx_doorClose.mp3'],
  ['sfx:lightOn', 'sfx_lightOn.mp3'],
  ['sfx:lightOff', 'sfx_lightOff.mp3'],
  ['sfx:tabletUp', 'sfx_tabletUp.mp3'],
  ['sfx:tabletDown', 'sfx_tabletDown.mp3'],
  ['sfx:powerDown', 'sfx_powerDown.mp3'],
  ['sfx:static', 'sfx_static.mp3'],
  ['sfx:knock', 'sfx_knock.mp3'],
  ['sfx:6am', 'sfx_6am.mp3'],
  ['sfx:pollockPickup', 'sfx_pollockPickup.mp3'],
];

function addScreamer(sounds: SoundDefinition[], id: AnimatronicId): void {
  sounds.push({
    key: `screamer:${id}`,
    file: A(`${id}_screamer1.mp3`),
    category: 'screamer',
    volume: 0.9,
    loop: false,
    fallbacks: [A(`${id}_screamer2.mp3`), A(`${id}_screamer3.mp3`)],
  });
}

function addMove(sounds: SoundDefinition[], id: AnimatronicId): void {
  sounds.push({
    key: `move:${id}`,
    file: A(`${id}_move1.mp3`),
    category: 'move',
    volume: 0.5,
    loop: false,
    fallbacks: [A(`${id}_move2.mp3`), A(`${id}_move3.mp3`)],
  });
}

export const SOUND_LIBRARY: readonly SoundDefinition[] = (() => {
  const sounds: SoundDefinition[] = [
    { key: 'ambient:ozon', file: A('ambient1_ozon.mp3'), category: 'ambient', volume: 0.32, loop: true },
    { key: 'ambient:magnit', file: A('ambient1_magnit.mp3'), category: 'ambient', volume: 0.32, loop: true },
    { key: 'ambient:mertvyak', file: A('ambient1_mertvyak.mp3'), category: 'ambient', volume: 0.32, loop: true },
    { key: 'ambient:jeff', file: A('ambient1_jeff.mp3'), category: 'ambient', volume: 0.3, loop: true },
    { key: 'music:jeff', file: A('jeff.mp3'), category: 'music', volume: 0.45, loop: true },
  ];

  for (const [key, file] of SFX_FILES) {
    sounds.push({ key, file: A(file), category: 'sfx', volume: 0.6, loop: false });
  }

  for (const id of ANIMATRONIC_IDS) {
    addScreamer(sounds, id);
    addMove(sounds, id);
  }

  return sounds;
})();

export const SOUND_BY_KEY: ReadonlyMap<SoundKey, SoundDefinition> = new Map(
  SOUND_LIBRARY.map((s) => [s.key, s]),
);

/** Спрайт аниматроника по id (для VISUALS). */
export function spriteFor(id: AnimatronicId): string {
  return ANIMATRONICS.find((a) => a.id === id)?.sprite ?? '';
}

/** Эмбиент для камеры (null — тишина). */
export function ambientFor(camera: CameraId): AmbientKey | null {
  return CAMERAS.find((c) => c.id === camera)?.ambient ?? null;
}
