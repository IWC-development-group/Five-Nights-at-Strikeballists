/**
 * ============================================================================
 *  ЕДИНЫЙ КОНТРАКТ ИГРЫ (src/types/game.ts)
 * ============================================================================
 *
 *  Этот файл — единственная точка пересечения трёх ролей:
 *
 *    • CORE_LOGIC  — владелец файла. Реализует `GameCoreApi` в src/core/.
 *    • VISUALS     — читает `GameSnapshot`, слушает события, рисует сцену.
 *    • GUI         — читает `GameSnapshot`, слушает события, рисует HUD.
 *
 *  Правила:
 *    1. VISUALS и GUI НЕ импортируют ничего из src/core/ напрямую —
 *       только этот файл и объект, реализующий `GameCoreApi`.
 *    2. Любое изменение контракта согласуется на agent_board.
 *    3. Всё, что нужно для отрисовки (камеры, их координаты на карте,
 *       спрайты персонажей, звуки), описано здесь или в core/config.ts
 *       и отдаётся через API (`getCameras`, `getAnimatronics`).
 * ============================================================================
 */

// ---------------------------------------------------------------------------
//  Базовые идентификаторы
// ---------------------------------------------------------------------------

/** Все аниматроники игры. */
export const ANIMATRONIC_IDS = ['bulba', 'jeff', 'logko', 'magpulba', 'rapha', 'thoma'] as const;

/** Идентификатор аниматроника. */
export type AnimatronicId = (typeof ANIMATRONIC_IDS)[number];

/**
 * Идентификаторы камер видеонаблюдения (12 штук).
 * CAM1..CAM12 — двенадцать камер полигона, сетка 4×3 на планшете.
 */
export const CAMERA_IDS = [
  'CAM1',
  'CAM2',
  'CAM3',
  'CAM4',
  'CAM5',
  'CAM6',
  'CAM7',
  'CAM8',
  'CAM9',
  'CAM10',
  'CAM11',
  'CAM12',
] as const;

/** Идентификатор камеры наблюдения. */
export type CameraId = (typeof CAMERA_IDS)[number];

/** Сторона офиса: левая или правая дверь. */
export const DOOR_SIDES = ['left', 'right'] as const;
export type DoorSide = (typeof DOOR_SIDES)[number];

/** Номер ночи. Ночь 6 — Custom Night. */
export type NightNumber = 1 | 2 | 3 | 4 | 5 | 6;

/** Фаза игры (единственный источник истины для переключения экранов). */
export type GamePhase = 'menu' | 'playing' | 'jumpscare' | 'win' | 'lose';

/** Активность аниматроника — подсказка для VISUALS, как его рисовать. */
export type AnimatronicActivity =
  | 'dormant' // спит в своей локации
  | 'roaming' // перемещается по маршруту
  | 'approaching' // подходит к двери офиса
  | 'atDoor' // стоит у двери (виден по свету)
  | 'attacking' // бросок/атака
  | 'retreating' // отступает
  | 'stalled'; // заблокирован (Тома, саботаж)

// ---------------------------------------------------------------------------
//  Звук
// ---------------------------------------------------------------------------

/** Фоновые эмбиенты локаций. */
export type AmbientKey =
  | 'ambient:ozon'
  | 'ambient:magnit'
  | 'ambient:mertvyak'
  | 'ambient:jeff';

/** Короткие звуки интерфейса и событий (файлы `sfx_<func>.mp3`). */
export type SfxKey =
  | 'sfx:cameraButton'
  | 'sfx:doorOpen'
  | 'sfx:doorClose'
  | 'sfx:lightOn'
  | 'sfx:lightOff'
  | 'sfx:tabletUp'
  | 'sfx:tabletDown'
  | 'sfx:powerDown'
  | 'sfx:static'
  | 'sfx:knock'
  | 'sfx:6am'
  | 'sfx:pollockPickup';

/** Крик аниматроника при скримере (`<name>_screamerN.mp3`). */
export type ScreamerKey = `screamer:${AnimatronicId}`;

/** Звук передвижения аниматроника (`<name>_moveN.mp3`, есть не у всех). */
export type MoveKey = `move:${AnimatronicId}`;

/** Инструментальная тема персонажа (например `jeff.mp3`). */
export type MusicKey = `music:${AnimatronicId}`;

/** Любой логический звуковой ключ, который умеет проигрывать AudioEngine. */
export type SoundKey = AmbientKey | SfxKey | ScreamerKey | MoveKey | MusicKey;

/** Категории звуков — для массовой остановки/громкости. */
export type SoundCategory = 'ambient' | 'sfx' | 'screamer' | 'move' | 'music';

/** Описание звука: логический ключ → файл в public/assets/audio. */
export interface SoundDefinition {
  key: SoundKey;
  /** Путь относительно корня public, например 'assets/audio/ambient1_ozon.mp3'. */
  file: string;
  category: SoundCategory;
  volume: number;
  loop: boolean;
  /** Альтернативные файлы, если основной отсутствует (например screamer1→2→3). */
  fallbacks?: string[];
}

// ---------------------------------------------------------------------------
//  Описания мира (статика, не меняется во время ночи)
// ---------------------------------------------------------------------------

/** Логическая зона полигона. */
export type CameraLocation =
  | 'bar'
  | 'mertvyak'
  | 'fixprice'
  | 'ozon'
  | 'outdoor'
  | 'warehouse'
  | 'cove';

/** Статическое описание камеры наблюдения. */
export interface CameraDefinition {
  id: CameraId;
  /** Короткий ярлык для кнопки на планшете: "CAM 1". */
  label: string;
  /** Название локации на русском: "Бар «Сталкер»". */
  name: string;
  location: CameraLocation;
  /** Позиция кнопки/подписи на карте полигона, в процентах (0..100). */
  map: { x: number; y: number };
  /** Камеры, на которые можно переключиться «по соседству» (для навигации). */
  connections: CameraId[];
  /** Какой эмбиент играет, пока смотрим эту камеру. null — тишина. */
  ambient: AmbientKey | null;
  /** Пояснение для тултипа. */
  description: string;
}

/** Статическое описание аниматроника. */
export interface AnimatronicDefinition {
  id: AnimatronicId;
  /** Отображаемое имя: "Бульба". */
  name: string;
  /** Короткая подпись/роль: "Тактичный страйкболист". */
  title: string;
  /** Описание для GDD/энциклопедии. */
  description: string;
  /** Порядок точек маршрута; последняя точка — подход к двери. */
  route: CameraId[];
  /** К какой двери офиса подходит. 'none' — к дверям не ходит (Тома), 'random' — любая. */
  door: DoorSide | 'none' | 'random';
  /** Путь к спрайту относительно public, например 'assets/animatronics/bulba.png'. */
  sprite: string;
  /** Цвет-акцент для HUD/карты (0xRRGGBB). */
  color: number;
}

// ---------------------------------------------------------------------------
//  Состояние (снимок для отрисовки)
// ---------------------------------------------------------------------------

export interface DoorState {
  closed: boolean;
  lightOn: boolean;
}

export interface PowerSnapshot {
  /** 0..100. */
  battery: number;
  /** Текущее потребление в «полосках» (1 — базовое, максимум ~6). */
  usage: number;
  /** Текущая скорость расхода, %/сек. */
  drainPerSecond: number;
  blackout: boolean;
  /** Сколько мс прошло с момента блэкаута. */
  blackoutElapsedMs: number;
}

export interface AnimatronicSnapshot {
  id: AnimatronicId;
  /** Где сейчас находится; null — у двери офиса или вне камер. */
  camera: CameraId | null;
  /** У какой двери стоит, если стоит. */
  door: DoorSide | null;
  activity: AnimatronicActivity;
  /** Прогресс особой механики (Магпулба: 0..4 стадии). */
  stage: number;
  /** Опасен ли прямо сейчас (для подсветки на планшете/в HUD). */
  threat: boolean;
}

export interface SabotageState {
  /** Кто саботирует (обычно thoma). */
  by: AnimatronicId;
  active: boolean;
  remainingMs: number;
}

/** "Филе минтая" pickup + "случка кроликов" event state. */
export interface PollockSnapshot {
  /** How many fillets player currently has. */
  count: number;
  /** Camera where a collectible fillet is currently spawned, or null. */
  camera: CameraId | null;
  /** Spawn position on camera feed, percent (0..100). */
  x: number;
  /** Spawn position on camera feed, percent (0..100). */
  y: number;
  /** Time left until collected stock fully expires to 0, or null when count==0. */
  expiresInMs: number | null;
  /** Whether rabbit event is currently blocking gameplay. */
  rabbitEventActive: boolean;
  /** Remaining rabbit event time in ms (0 when inactive). */
  rabbitEventRemainingMs: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  night: NightNumber;
  /** Текущий час: 0 — 12 AM, 5 — 5 AM, 6 — 6 AM (победа). */
  hour: number;
  /** Готовая подпись: "12 AM", "1 AM", ... "6 AM". */
  clockLabel: string;
  elapsedMs: number;
  nightDurationMs: number;
  /** Прогресс ночи 0..1. */
  progress: number;

  power: PowerSnapshot;
  doors: Record<DoorSide, DoorState>;
  tabletUp: boolean;
  activeCamera: CameraId;

  animatronics: AnimatronicSnapshot[];
  /** Кто стоит у двери (для предупреждения в HUD). */
  threatByDoor: Record<DoorSide, AnimatronicId | null>;
  sabotage: SabotageState | null;
  pollock: PollockSnapshot;
}

// ---------------------------------------------------------------------------
//  Конфигурация ночи
// ---------------------------------------------------------------------------

export interface NightConfig {
  night: NightNumber;
  /** Название для меню: "Ночь 1". */
  label: string;
  /** Длительность одного игрового часа в мс (6 часов = победа). */
  hourDurationMs: number;
  /** Уровень ИИ 0..20 для каждого аниматроника. */
  aiLevels: Record<AnimatronicId, number>;
  /** Множитель расхода энергии. */
  powerDrainMultiplier: number;
  /** Стартовый заряд батареи, %. */
  startingBattery: number;
}

// ---------------------------------------------------------------------------
//  События (core → visuals/gui)
// ---------------------------------------------------------------------------

export interface GameEventMap {
  'night:start': { night: NightNumber; config: NightConfig };
  'night:win': { night: NightNumber };
  'night:lose': { night: NightNumber; cause: 'jumpscare' | 'blackout'; by: AnimatronicId | null };
  'phase:change': { phase: GamePhase };
  'hour:change': { hour: number; clockLabel: string };
  'door:change': { side: DoorSide; closed: boolean };
  'light:change': { side: DoorSide; on: boolean };
  'tablet:change': { up: boolean };
  'camera:change': { camera: CameraId };
  'power:change': { battery: number; usage: number };
  'power:blackout': { battery: number };
  'animatronic:move': { id: AnimatronicId; from: CameraId | null; to: CameraId | null };
  'animatronic:arrive': { id: AnimatronicId; side: DoorSide };
  'animatronic:retreat': { id: AnimatronicId; side: DoorSide };
  'animatronic:rush': { id: AnimatronicId; side: DoorSide };
  'jumpscare': { id: AnimatronicId };
  'sabotage:start': { id: AnimatronicId; durationMs: number };
  'sabotage:end': { id: AnimatronicId };
  /** Запрос на проигрывание звука (обрабатывает AudioEngine). */
  'sound': { key: SoundKey };
  /** Смена эмбиента (планшет поднят/камера переключена). null — тишина. */
  'ambient:change': { key: AmbientKey | null };
  'pollock:spawn': { camera: CameraId; x: number; y: number };
  'pollock:collect': { camera: CameraId; count: number };
  'pollock:expire': { previousCount: number };
  'rabbit:start': { durationMs: number };
  'rabbit:end': Record<string, never>;
}

export type GameEventName = keyof GameEventMap;

export type GameEventHandler<K extends GameEventName> = (payload: GameEventMap[K]) => void;

// ---------------------------------------------------------------------------
//  Публичный API ядра
// ---------------------------------------------------------------------------

/**
 * Интерфейс, который реализует CORE_LOGIC и которым пользуются VISUALS и GUI.
 * Основной цикл: main.ts вызывает `update(dt)` из requestAnimationFrame,
 * затем любой рендерер читает `getSnapshot()`.
 */
export interface GameCoreApi {
  // --- Управление ночью ---
  /** Начать ночь. Если игра уже идёт — перезапускает. */
  startNight(night: NightNumber): void;
  /** Вернуться в главное меню (сбрасывает ночь). */
  returnToMenu(): void;
  /** Основной тик. dtMs — миллисекунды с прошлого кадра. */
  update(dtMs: number): void;

  // --- Действия игрока ---
  toggleDoor(side: DoorSide): void;
  setDoor(side: DoorSide, closed: boolean): void;
  toggleLight(side: DoorSide): void;
  setLight(side: DoorSide, on: boolean): void;
  /** Планшет: true — поднят (камеры), false — опущен (офис). */
  setTabletUp(up: boolean): void;
  toggleTablet(): void;
  selectCamera(camera: CameraId): void;
  /** Collect pollock fillet on active camera (no-op if invalid state). */
  collectPollock(camera: CameraId): void;

  // --- Чтение состояния ---
  getSnapshot(): GameSnapshot;
  /** Статическое описание всех камер (для карты планшета). */
  getCameras(): readonly CameraDefinition[];
  /** Статическое описание всех аниматроников (для энциклопедии/HUD). */
  getAnimatronics(): readonly AnimatronicDefinition[];
  /** Конфигурация текущей/запрошенной ночи. */
  getNightConfig(night: NightNumber): NightConfig;

  // --- События ---
  on<K extends GameEventName>(event: K, handler: GameEventHandler<K>): () => void;
  off<K extends GameEventName>(event: K, handler: GameEventHandler<K>): void;

  // --- Служебное ---
  readonly paused: boolean;
  pause(): void;
  resume(): void;
  dispose(): void;
}

/** Движок звука, который ядро дёргает через события 'sound'/'ambient:change'. */
export interface AudioEngine {
  readonly unlocked: boolean;
  /** Разблокировать WebAudio (вызывать строго по клику пользователя). */
  unlock(): Promise<void>;
  play(key: SoundKey, options?: { volume?: number; loop?: boolean; fadeInMs?: number }): void;
  stop(key: SoundKey, fadeOutMs?: number): void;
  stopCategory(category: SoundCategory, fadeOutMs?: number): void;
  stopAll(fadeOutMs?: number): void;
  setMasterVolume(volume: number): void;
  dispose(): void;
}

/** Опции создания ядра (для тестов можно подменить rng/audio). */
export interface GameCoreOptions {
  /** Источник случайности 0..1. По умолчанию Math.random. */
  random?: () => number;
  /** Звуковой движок. По умолчанию — тихий (NullAudioEngine). */
  audio?: AudioEngine;
  /** Стартовать сразу в меню (false — сразу ночь, для отладки). */
  autoStartNight?: NightNumber;
}
