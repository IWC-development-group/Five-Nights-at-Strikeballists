import './styles.css';

export { mountUi } from './App';
export type { UiHandle } from './App';
export { createHud } from './Hud';
export type { HudView } from './Hud';
export { createMenuScreen } from './MenuScreen';
export type { MenuScreenView } from './MenuScreen';
export { createTablet } from './Tablet';
export type { TabletView } from './Tablet';
export {
  createIntroOverlay,
  createJumpscareOverlay,
  createPauseOverlay,
  createResultOverlay,
} from './Overlays';
export type { OverlayView, PauseHandlers } from './Overlays';
export * from './types';
