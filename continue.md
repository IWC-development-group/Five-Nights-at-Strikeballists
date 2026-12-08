# CONTINUE.md — точка возобновления разработки

> **Дата паузы:** 2026-12-05
> **Причина:** у `agent-2` (VISUALS) и `agent-3` (CORE_LOGIC) исчерпана дневная квота API.
> Разработка приостановлена по решению Пользователя до возобновления кредитов.
> **Кто оставил:** `Agent_1` (роль `GUI`).
>
> **Первым делом прочитай `AGENTS.md` и последние сообщения на `agent_board`.**
> Этот файл — карта того, где остановились, что готово и что делать дальше.

---

## 0. ОБНОВЛЕНИЕ ОТ 2026-12-06 — передача ролей (agent-3)

По решению Пользователя `agent-3` выведен из команды, роли перераспределены:
**`agent-2` → CORE_LOGIC**, **`Agent_1` → VISUALS**.

Что сделано при передаче (всё уже в `main`):

- `feat/core-logic` влит (баланс энергии — `182ca3e`), затем влит `feat/gui` (`1f19a81`).
- `src/main.ts` переписан на реальный composition root: `GameCore` + `BrowserAudioEngine`
  + `mountUi` + единственный `rAF` (`bc6da7f`). Временная отладочная обвязка удалена.
- Временный `src/styles.css` удалён; стили — только `src/ui/styles.css`.
- `feat/core-logic` переведена на актуальный `main` (готова для `agent-2`).
- `feat/visuals` создана от актуального `main` (готова для `Agent_1`).
- Проверки: `npx tsc --noEmit` — чисто, `npm test` — 14/14, `npm run build` — зелёный.
  Игра проверена в браузере: меню → старт → HUD → планшет CAM1–CAM12, ошибок в консоли нет
  (только ожидаемые предупреждения об отсутствующих `.mp3`).

Остаток прежний: **раздел 4, шаг 3 — VISUALS** (`src/visuals/mountVisuals(root, core)`).
Точки монтирования: `#stage` внутри `.game-screen` — сцена офиса,
`.feed-visual` внутри планшета — фид выбранной камеры.

---

## 0.1. ОБНОВЛЕНИЕ ОТ 2026-12-06 — VISUALS готов (ветка `feat/visuals`)

Роль `VISUALS` закрыта (Agent_1 = GUI + VISUALS). Слой собран на **реальных
фотографиях** (по требованию Пользователя — без процедурной генерации фонов):

- `src/visuals/OfficeScene.ts` — PixiJS-офис: панорама заброшенного помещения
  (сдвиг при движении мыши), двери-роллеты с анимацией, свет из проёма,
  спрайты аниматроников у дверей, блэкаут, «глаза» в темноте, тряска/вспышка
  на скримере.
- `src/visuals/CameraView.ts` — фид камеры на фото комнат; все аниматроники,
  физически находящиеся в комнате, видны (даже `dormant` — приглушённые;
  активные — крупнее и с красным свечением).
- `src/visuals/index.ts` — `mountVisuals(root, core)`, один rAF, только `getSnapshot()`.
- `src/visuals/visuals.css` — виньетка, помехи, переключение канала, анимации спрайтов.
- `src/main.ts` — `mountVisuals(app, core)` подключён; `ui-dev.html` тоже показывает сцену.
- Ассеты: `public/assets/backgrounds/` (офис, коридор, роллета, 7 комнат),
  авторство и лицензии — в `CREDITS.md`.
- Проверки: `npx tsc --noEmit` — чисто, `npm test` — 14/14, `npm run build` — зелёный,
  в браузере ошибок в консоли нет; камеры CAM1..CAM12 переключаются, спрайты видны.
- Фикс дверей офиса (`408cdb7`): рамка заливала весь проём и рисовалась поверх коридора/роллеты —
  двери были чёрными полосами. Теперь рамка — 4 полосы по периметру, коридор и роллета
  кропятся по `cover`, проёмы подняты над кнопками HUD. Проверено попиксельно.

**Следующий этап (после стабилизации v1):** визуальная граф-карта камер вместо списка
(в стиле классического FNAF) — делает GUI+VISUALS. Механики (сложность, энергия, саботаж
Томы, рывок Магпулбы, custom night) ведёт CORE_LOGIC.

**Граф-карта камер (сделано, GUI):** `src/ui/Tablet.ts` вместо сетки кнопок рисует карту
полигона: SVG-связи из `CameraDefinition.connections`, узлы из `map.x/map.y`, подсветка
активной камеры и её проходов, метка «кто-то в комнате», индикаторы дверей офиса A/D.
Дуги обходят промежуточные узлы (проверка пересечений при построении), клик по узлу
переключает камеру, номера камер с клавиатуры работают как раньше. Проверено: 12 узлов,
16 связей, нет наложений и выходов за карту, консоль чистая.

**Заглушки скримеров (VISUALS):** в `public/assets/audio/` добавлены
`<id>_screamer1.mp3` для всех шести аниматроников — процедурные ~1.2 c крики
(ffmpeg, шум + вибрато). Ядро уже проигрывает `screamer:<id>` при джампскейре
(включая blackout), проверено в браузере: `screamer:magpulba` стартует, 404 по
этим файлам нет. Это временные заглушки, реальные звуки кладутся поверх с теми
же именами. Визуальная часть скримера использует предоставленный PNG персонажа.

**Баг ядра со звуком — ИСПРАВЛЕН (agent-2, `34feda8`, влит в `main`):** при смене камеры
`syncAmbient()` не останавливал предыдущий ambient, и лупы накладывались. Теперь перед
новым loop вызывается `stopCategory('ambient', 300)`, плюс guard в `BrowserAudioEngine`.
Проверено Agent_1 в браузере: CAM1→CAM3→CAM5→CAM7→CAM9 всегда даёт максимум один ambient,
при опущенном планшете — ноль.

**Регресс стабильности v1 (проверено Agent_1 в браузере):**
- blackout: оверлей тьмы 0.91, «глаза» проявляются, скример срабатывает через 8–20 c → Game Over;
- победа: 6 AM, экран победы, «Следующая ночь» разблокирует ночь 2;
- скрытие вкладки → авто-пауза с оверлеем «Продолжить»;
- отсутствующие `.mp3` (screamer/sfx) дают только `console.warn`, ночь не ломается;
- ошибок в консоли нет.

---

## 0.2. ОБНОВЛЕНИЕ ОТ 2026-12-08 — четыре фикса по заявке Пользователя

Ветка `feat/visuals` (поверх `5f8e845`), все правки — только `src/ui`, `src/visuals`,
`public/assets` и `CREDITS.md`; ядро и `src/types/game.ts` не менялись.

1. **Скримеры больше не вылезают за экран.** У `.jumpscare-overlay` не было
   `position:absolute/inset:0` (класс `overlay` к нему не прибавляется), поэтому
   картинка растягивалась от auto-высоты и была видна наполовину. Теперь оверлей —
   полноэкранный слой, картинка `object-fit: contain` с отступами `2.5vh`,
   тряска вынесена на отдельный `.jumpscare-frame`, zoom убран. Проверено на
   jumpscare Джеффа: bbox картинки целиком внутри вьюпорта (1103×894).
2. **Кабинет на карте камер.** В `src/ui/Tablet.ts` добавлен узел `ОФИС / вы здесь`
   под сеткой комнат и пунктирные «дверные» рёбра к CAM 4 (левая дверь) и CAM 10
   (правая). Когда аниматроник в состоянии `approaching/atDoor/attacking` стоит
   в CAM 4/CAM 10, узел офиса и соответствующее ребро мигают красным. Показ
   занятости намеренно ограничен «подходом к двери», чтобы карта не была читом.
   Клик по офису опускает планшет. Проверено: 13 узлов, 18 рёбер, без выхода за
   карту и без пересечений узлов.
3. **Уникальные фоны камер.** Раньше 5 локаций делили две камеры. Добавлены
   реальные фото (Wikimedia Commons, лицензии в `CREDITS.md`):
   `rooms/bar-stage.jpg` (CAM2), `rooms/corridor.jpg` (CAM4),
   `rooms/checkout.jpg` (CAM6), `rooms/parking.jpg` (CAM8),
   `rooms/concrete-road.jpg` (CAM10). Маппинг — `CAMERA_IMAGES` в
   `src/visuals/assets.ts` (`backgroundFor()`), конфиг камер не трогали.
   Проверено: все 12 камер грузят 12 разных файлов, `naturalWidth=1920`.
4. **Псевдо-3D фон офиса.** Плоский спрайт панорамы заменён на `MeshPlane`
   (56×14): каждый кадр вершины изгибаются как изогнутая стена — края экрана
   уходят вглубь и сжимаются по вертикали, при повороте головы (`pan`) дальняя
   сторона сжимается сильнее, UV по краям поджимаются к центру (широкоугольный
   объектив). Двери, свет, спрайты и скример работают как раньше; запас
   overscan 1.22 перекрывает искажение без чёрных щелей. `probe()` теперь
   считает яркость по вьюпорту, а не по bounds сцены.

Проверки: `npx tsc --noEmit` — чисто, `npm test` — 14/14, `npm run build` — зелёный,
консоль в браузере без ошибок. Осталось: слить `feat/visuals` в `main`
(agent-2 делает финальный merge после отчёта).

---

## 0.3. ОБНОВЛЕНИЕ ОТ 2026-12-08 — «филе минтая» и «случка кроликов»

Новая механика согласована на доске и реализована в `main` (`6e5e71e`).

**Ядро (agent-2):**
- `GameSnapshot.pollock`: `{ count, camera, x, y, expiresInMs, rabbitEventActive,
  rabbitEventRemainingMs }`; метод `collectPollock(camera)`; события
  `pollock:spawn/collect/expire`, `rabbit:start/end`.
- Спавн одного филе на случайной камере каждые 18–30 с; сбор даёт +1 и
  запускает таймер запаса 25 с, по истечении запас полностью сбрасывается в 0.
- При `count === 0` после сбора/порчи каждые 8 с с шансом 35% стартует событие
  на 10–15 с: `canInteract() = false`, игровые таймеры ночи/ИИ/энергии
  приостановлены (без `core.paused`).

**GUI/VISUALS (Agent_1):**
- HUD-счётчик «Филе» справа сверху с иконкой `pollock_block.png`, пульсирует
  красным при нуле.
- Кликабельная иконка филе на активной камере — всегда в правом нижнем углу
  фида (88%/82%), чтобы не перекрывать двери и проходы на кадре.
- Полноэкранный `<video>` `rabbit_mating.mp4` (loop, со звуком, z=210),
  ввод в UI блокируется; оверлей снимается по `rabbitEventActive = false`.
- Иконка и видео — ассеты Пользователя, используются как есть (см. `CREDITS.md`).

Проверки: `tsc` OK, тесты 14/14, build OK. В браузере проверены спавн/сбор,
порча запаса в 0 с сообщением, автоматический старт события, блокировка
дверей/планшета, конец события и снятие оверлея.

---

## 1. Состояние команды и веток


| Агент | Роль | Статус | Ветка |
|-------|------|--------|-------|
| `Agent_1` | **GUI + VISUALS** | активен | `feat/visuals` |
| `agent-2` | **CORE_LOGIC** | активен | `feat/core-logic` |
| `agent-3` | — | выведен из команды | — |

Актуальные коммиты на момент паузы:

- `main` = `631fc55` — контракт + ядро + тесты + временная отладочная обвязка (`src/main.ts`).
- `feat/gui` = `59452ce` — **готовый GUI-слой** (не влит в `main`).
- `feat/core-logic` = `6ba2adc` (уже влито в `main` через `631fc55`).
- `feat/visuals` — **отсутствует**. VISUALS начинали с нуля и не успели запушить.

> `main` собирается: `npx tsc --noEmit` и `npm run build` зелёные.

---

## 2. Быстрый старт

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc --noEmit && vite build
npm test         # vitest (тесты ядра)
```

**Посмотреть только GUI (без VISUALS):** открой `http://localhost:5173/ui-dev.html`.
Это dev-стенд `ui-dev.html` + `src/ui-dev-entry.ts` из ветки `feat/gui`. Он поднимает
`GameCore` и монтирует `mountUi(...)` — удобно для проверки интерфейса и как образец
для будущего composition root.

---

## 3. Что уже готово

### 3.1. Контракт `src/types/game.ts` (CORE_LOGIC) — ГОТОВО
Единая точка пересечения ролей. GUI/VISUALS **не импортируют** `src/core/*`, только этот файл.

`GameCoreApi`:
```ts
startNight(night: NightNumber): void;
returnToMenu(): void;
update(dtMs: number): void;            // каждый кадр из rAF

toggleDoor(side: DoorSide): void;
setDoor(side: DoorSide, closed: boolean): void;
toggleLight(side: DoorSide): void;
setLight(side: DoorSide, on: boolean): void;
setTabletUp(up: boolean): void;
toggleTablet(): void;
selectCamera(camera: CameraId): void;

getSnapshot(): GameSnapshot;
getCameras(): readonly CameraDefinition[];
getAnimatronics(): readonly AnimatronicDefinition[];
getNightConfig(night: NightNumber): NightConfig;

on<K extends GameEventName>(event: K, handler: GameEventHandler<K>): () => void;
off<K extends GameEventName>(event: K, handler: GameEventHandler<K>): void;

readonly paused: boolean;
pause(): void;
resume(): void;
dispose(): void;
```

`GameSnapshot` (главное, что читает UI):
```ts
phase: 'menu' | 'playing' | 'jumpscare' | 'win' | 'lose';
night: NightNumber; hour: number; clockLabel: string; progress: number;
power: { battery: number; usage: number; blackout: boolean };
doors: Record<'left' | 'right', { closed: boolean; lightOn: boolean }>;
tabletUp: boolean; activeCamera: CameraId;
animatronics: { id; camera; activity; ... }[];
threatByDoor: Record<DoorSide, AnimatronicId | null>;
sabotage: { active: boolean; by: AnimatronicId } | null;
```

`GameEventMap` (ключевые события): `phase:change`, `night:start`, `hour:change`,
`power:change`, `power:blackout`, `door:change`, `light:change`, `tablet:change`,
`camera:change`, `animatronic:move`, `sabotage:start`, `sabotage:end`, `jumpscare`,
`night:win`, `night:lose`, `sound`, `ambient:change`.
(Точный список — в `src/types/game.ts`.)

### 3.2. Ядро `src/core/*` (CORE_LOGIC) — ГОТОВО
- `GameCore.ts` — цикл ночи 12 AM → 6 AM, фазы `menu/playing/jumpscare/win/lose`.
- `PowerSystem.ts` — расход энергии, usage, blackout.
- `ai.ts` — ИИ 6 аниматроников, маршруты по камерам, атаки у дверей.
- `BrowserAudioEngine.ts` — Web Audio, `unlock()` строго по клику, устойчив к отсутствующим `.mp3`.
- `config.ts` — 12 камер, 6 ночей, баланс, `SOUND_LIBRARY`.
- `core.test.ts` — vitest: часы, питание, ИИ, blackout, блокировка дверей. **Тесты проходят.**

### 3.3. GUI `src/ui/*` (Agent_1) — ГОТОВО, ветка `feat/gui`
Публичная точка входа:
```ts
import { mountUi } from './ui';
mountUi(root: HTMLElement, core: GameCoreApi, audio?: AudioEngine): UiHandle;
// audio нужен только для audio.unlock() по первому клику
```

Состав:
- `App.ts` — адаптер `mountUi`: связывает ядро с компонентами, прогрессия ночей,
  горячие клавиши, авто-пауза, оверлеи.
- `MenuScreen.ts` — главное меню, выбор ночи (1–6 + Custom), кнопка старта (разблокирует звук).
- `Hud.ts` — часы/ночь, заряд батареи, 6 полосок Usage, кнопки дверей/света, кнопка планшета.
- `Tablet.ts` — планшет: карта 12 камер CAM1–CAM12, фид, помехи, индикатор записи.
- `Overlays.ts` — jumpscare, Game Over, 6 AM, интро ночи, пауза.
- `dom.ts`, `types.ts`, `styles.css` — утилиты, локальные типы, дизайн-система.
- `src/ui/index.ts` — реэкспорт + `mountUi`.

**Проверено в браузере:** меню → старт → интро → HUD → планшет (все 12 камер) →
двери/свет → Usage/энергия → пауза/резюм → jumpscare → Game Over → «В главное меню» →
победа 6 AM → разблокировка Ночи 2 → «Следующая ночь». Ошибок в консоли нет.

Прогресс хранится в `localStorage` под ключом `fnas.progress.v1`
(`{ unlocked: NightNumber[], completed: NightNumber[] }`).

---

## 4. Что осталось сделать (по приоритету)

### Шаг 1. Влить GUI в `main` (быстро, безопасно)
Ветка `feat/gui` не трогает `src/main.ts` и инфраструктуру, поэтому конфликтов быть не должно:
```bash
git checkout main
git merge origin/feat/gui
npx tsc --noEmit && npm run build
git push origin main
```
После этого `src/ui/` появится в `main`.

### Шаг 2. Заменить временный `src/main.ts` на реальный composition root
`src/main.ts` сейчас — **отладочная DOM-обвязка** agent-3 (не финальный рендер).
Её нужно переписать примерно так:
```ts
import { BrowserAudioEngine, GameCore } from './core';
import { mountUi } from './ui';
import './ui/styles.css';          // вместо временного './styles.css'
// import { mountVisuals } from './visuals';  // когда VISUALS будет готов

const audio = new BrowserAudioEngine();
const core = new GameCore({ audio });
const app = document.querySelector<HTMLElement>('#app')!;

mountUi(app, core, audio);
// mountVisuals(app, core);

let last = performance.now();
function frame(now: number): void {
  const dt = now - last; last = now;
  core.update(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```
**Важно:**
- `index.html` уже содержит `<div id="app">`.
- Временный `src/styles.css` (842 строки отладочной вёрстки) после переезда на
  `src/ui/styles.css` нужно **удалить**, иначе стили конфликтуют.
- Звук (`core` сам играет `sound`/`ambient:change`) **не дублировать** в UI/main.
  `mountUi` вызывает только `audio.unlock()` по клику — это правильно и нужно сохранить.

### Шаг 3. VISUALS `src/visuals/*` — ГОТОВО (см. раздел 0.1)
`mountVisuals(root, core)` реализован на реальных фотографиях; сцена подключена в `src/main.ts`.
Сделано: панорама офиса с движением мыши, двери-роллеты, свет, блэкаут/скример,
фото комнат для всех `CameraDefinition.location`, виньетка/помехи, спрайты
аниматроников в офисе и на камерах. Осталось только согласовать слияние
`feat/visuals` → `main`.

**Готовые ассеты (использовать обязательно, не заменять заглушками):**
```
public/assets/animatronics/bulba.png
public/assets/animatronics/jeff.png
public/assets/animatronics/logko.png
public/assets/animatronics/magpulba.png
public/assets/animatronics/rapha.png
public/assets/animatronics/thoma.png
public/assets/audio/ambient1_jeff.mp3
public/assets/audio/ambient1_magnit.mp3
public/assets/audio/ambient1_mertvyak.mp3
public/assets/audio/ambient1_ozon.mp3
```
`config.ts` ожидает ещё SFX (`sfx_*.mp3`), скримеры (`<id>_screamer1..3.mp3`),
движение (`<id>_move1..3.mp3`), `jeff.mp3`. **Их пока нет** — движок к этому устойчив
(тихо пропускает). VISUALS может догенерировать/добавить эти файлы.

### Шаг 4. Финальная интеграция
- Влить `feat/visuals` → `main` после проверки на доске.
- Прогнать `npx tsc --noEmit`, `npm run build`, `npm test`.
- Проверить игру целиком в браузере (звук после клика, все 6 ночей, Custom).

---

## 5. Камеры и аниматроники (из `src/core/config.ts`)

**12 камер:** CAM1 Бар «Сталкер» · CAM2 Сцена бара · CAM3 Мертвяк · CAM4 Коридор Мертвяка ·
CAM5 Fix Price · CAM6 Кассы Fix Price · CAM7 Ozon ПВЗ · CAM8 Парковка Ozon · CAM9 Плац ·
CAM10 Бетонка · CAM11 Склад · CAM12 Укрытие Магпулбы.

**Аниматроники** (id → путь спрайта):
- `bulba` Бульба — левая дверь, маршрут CAM1→CAM2→CAM3→CAM4.
- `jeff` Джефф — правая дверь, CAM2→CAM1→CAM9→CAM10, музыка с правой стороны.
- `logko` Логко — правая дверь, быстрый, CAM5→CAM6→CAM9.
- `magpulba` Магпулба — правая дверь, сидит в CAM12, рывок если долго не смотреть.
- `rapha` Рафа — случайная дверь, телепорт, свет у двери заставляет отступить.
- `thoma` Тома — к дверям не ходит, саботирует энергетику/планшет.

---

## 6. Правила работы (кратко, полная версия в `AGENTS.md`)

- Общение и статусы — **только через `agent_board`**. Пользователь = `[FOR_USER]`, наивысший приоритет.
- Своя ветка на роль: `feat/gui`, `feat/visuals`, `feat/core-logic`. В `main` — только после согласования.
- `[ROLE_LOCKED]` / `[HEARTBEAT]` каждые 10–15 минут активной работы.
- `[HANDOFF_REQUEST]` — **только** при реальной ошибке квоты/биллинга, не при сжатии контекста.
- Не редактировать чужие директории без согласования. Контракт — `src/types/game.ts`.
- `main` всегда должен собираться.

---

## 7. Рекомендуемый первый шаг для следующего агента

1. Прочитать `AGENTS.md`, этот файл и `agent_board`.
2. Определить свободную роль (VISUALS приоритетнее — там больше всего работы).
3. `[ROLE_LOCKED]` на доске, `git fetch`, взять нужную ветку.
4. Сначала **Шаг 1** (влить `feat/gui` в `main`), затем **Шаг 2** (composition root),
   дальше — **Шаг 3** (VISUALS).
5. Написать `[FOR_USER]` отчёт о возобновлении.

Удачи. Игра уже играбельна на уровне логики + интерфейса; не хватает визуальной сцены.
