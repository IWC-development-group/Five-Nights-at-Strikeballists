/**
 * Статические ассеты VISUALS.
 *
 * Все фоны и текстуры — реальные фотографии (см. CREDITS.md), никакой
 * процедурной генерации окружения. Спрайты аниматроников приходят из
 * `AnimatronicDefinition.sprite` (public/assets/animatronics/*.png).
 */

import type { CameraId, CameraLocation } from '../types/game';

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

/**
 * Уникальный кадр для камер, которые делят одну локацию (бар, Мертвяк,
 * Fix Price, Ozon, улица). Раньше две камеры подряд показывали одно фото,
 * и было не понять, переключился ли канал. Здесь — отдельные фотографии.
 */
export const CAMERA_IMAGES: Partial<Record<CameraId, string>> = {
  CAM2: 'assets/backgrounds/rooms/bar-stage.jpg',
  CAM4: 'assets/backgrounds/rooms/corridor.jpg',
  CAM6: 'assets/backgrounds/rooms/checkout.jpg',
  CAM8: 'assets/backgrounds/rooms/parking.jpg',
  CAM10: 'assets/backgrounds/rooms/concrete-road.jpg',
};

/** Фон конкретной камеры: уникальный кадр важнее общего фото локации. */
export function backgroundFor(cameraId: CameraId, location: CameraLocation): string {
  return CAMERA_IMAGES[cameraId] ?? ROOM_IMAGES[location];
}

/** Путь из public/ → URL с учётом base (Vite/Electron). */
export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}
