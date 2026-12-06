/**
 * Статические ассеты VISUALS.
 *
 * Все фоны и текстуры — реальные фотографии (см. CREDITS.md), никакой
 * процедурной генерации окружения. Спрайты аниматроников приходят из
 * `AnimatronicDefinition.sprite` (public/assets/animatronics/*.png).
 */

import type { CameraLocation } from '../types/game';

export const OFFICE_IMAGE = 'assets/backgrounds/office.jpg';
export const HALL_IMAGE = 'assets/backgrounds/hall.jpg';
export const DOOR_IMAGE = 'assets/backgrounds/shutter.jpg';

export const ROOM_IMAGES: Readonly<Record<CameraLocation, string>> = {
  bar: 'assets/backgrounds/rooms/bar.jpg',
  mertvyak: 'assets/backgrounds/rooms/mertvyak.jpg',
  fixprice: 'assets/backgrounds/rooms/fixprice.jpg',
  ozon: 'assets/backgrounds/rooms/ozon.jpg',
  outdoor: 'assets/backgrounds/rooms/outdoor.jpg',
  warehouse: 'assets/backgrounds/rooms/warehouse.jpg',
  cove: 'assets/backgrounds/rooms/cove.jpg',
};

/** Путь из public/ → URL с учётом base (Vite/Electron). */
export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}
