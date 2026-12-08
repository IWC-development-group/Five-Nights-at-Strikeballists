/**
 * GUI-local presentation types. These intentionally do NOT import src/core or
 * src/types/game.ts: the adapter in App.ts maps the core contract onto them.
 * Owner: Agent_1 (GUI).
 */

export type UiDoorSide = 'left' | 'right';

export interface NightOption {
  id: number;
  label: string;
  subtitle?: string;
  locked: boolean;
}

export interface MenuProps {
  nights: readonly NightOption[];
  selectedNight: number;
  canStart: boolean;
}

export interface MenuHandlers {
  onSelectNight: (id: number) => void;
  onStart: () => void;
}

export interface DoorUiState {
  doorClosed: boolean;
  lightOn: boolean;
}

export interface HudProps {
  nightLabel: string;
  timeLabel: string;
  powerPercent: number;
  usageBars: number;
  maxUsageBars: number;
  left: DoorUiState;
  right: DoorUiState;
  monitorUp: boolean;
  blackout: boolean;
  /** Сколько «филе минтая» собрано (0 — скоро возможна случка кроликов). */
  filletCount: number;
}

export interface HudHandlers {
  onToggleDoor: (side: UiDoorSide) => void;
  onToggleLight: (side: UiDoorSide) => void;
  onToggleMonitor: () => void;
}

export type MessageKind = 'info' | 'warn' | 'danger';

export interface CameraInfo {
  id: string;
  code: string;
  name: string;
  description?: string;
  /** Позиция комнаты на карте полигона в координатах 0..100 (из контракта ядра). */
  mapX?: number;
  mapY?: number;
  /** Соседние камеры — из них строится граф проходов. */
  connections?: readonly string[];
}

export interface TabletDoorState {
  closed: boolean;
  lightOn: boolean;
}

export interface TabletProps {
  cameras: readonly CameraInfo[];
  selectedId: string | null;
  staticLevel: number;
  jammed: boolean;
  occupied: readonly string[];
  nightLabel: string;
  timeLabel: string;
  /** Состояние дверей офиса для индикаторов на карте. */
  doors?: { left: TabletDoorState; right: TabletDoorState };
}

export interface TabletHandlers {
  onSelectCamera: (id: string) => void;
  onClose: () => void;
}

export interface ResultStat {
  label: string;
  value: string;
}

export interface ResultAction {
  label: string;
  primary?: boolean;
  onClick: () => void;
}

export interface ResultProps {
  kind: 'gameover' | 'victory';
  kicker: string;
  title: string;
  subtitle: string;
  stats: readonly ResultStat[];
}
