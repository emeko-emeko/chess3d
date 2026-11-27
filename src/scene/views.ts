import * as THREE from 'three';

export const LIMITS = {
  minPolar: 0.05, // почти строго сверху, но без переворота камеры
  maxPolar: (80 * Math.PI) / 180, // не опускаемся к самому столу и не уходим под доску
  minDistance: 8,
  maxDistance: 22,
};

/** Угол от вертикали для видов за игроков. Меньше — камера выше: высокие фигуры меньше закрывают пешки за собой (CHE-12, CHE-31). */
const DEFAULT_POLAR = (32 * Math.PI) / 180;

/** Цель камеры (центр взгляда) не выходит за доску: половина стороны 4 + запас на рамку. */
export const PAN_LIMIT = 4.5;

export function clampTarget(t: { x: number; z: number }): { x: number; z: number } {
  const c = (v: number) => Math.max(-PAN_LIMIT, Math.min(PAN_LIMIT, v));
  return { x: c(t.x), z: c(t.z) };
}

/** Доля пути к цели за кадр: не зависит от fps. */
export function smoothFactor(dt: number, rate: number): number {
  return 1 - Math.exp(-rate * dt);
}

/** Шаг колеса в пикселях: строки и страницы приводим к пикселям, выбросы ограничиваем. */
export function normalizeWheel(e: { deltaY: number; deltaMode: number }, pageHeight = 800): number {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? pageHeight : 1;
  return Math.max(-300, Math.min(300, e.deltaY * unit));
}

export type ViewId = 'white' | 'black' | 'top' | 'left' | 'right';

export interface View {
  id: ViewId;
  label: string;
  /** Цифра клавиши (Digit/Numpad). */
  key: string;
  /** Угол вокруг доски: 0 — со стороны белых (+z), π — со стороны чёрных. */
  azimuth: number;
  /** Угол от вертикали: 0 — строго сверху. */
  polar: number;
  distance: number;
  /** Множитель угла обзора: меньше 1 — почти без перспективы (сверху высокие фигуры не «вылезают» из клеток). */
  fovScale?: number;
}

export const VIEWS: readonly View[] = [
  { id: 'white', label: 'За белых', key: '1', azimuth: 0, polar: DEFAULT_POLAR, distance: 15.5 },
  { id: 'black', label: 'За чёрных', key: '2', azimuth: Math.PI, polar: DEFAULT_POLAR, distance: 15.5 },
  { id: 'top', label: 'Сверху', key: '3', azimuth: 0, polar: LIMITS.minPolar, distance: 15, fovScale: 0.47 }, // ≈18° при базовых 38° (FOV в scene.ts)
  { id: 'left', label: 'Слева', key: '4', azimuth: -Math.PI / 2, polar: 1.15, distance: 15 },
  { id: 'right', label: 'Справа', key: '5', azimuth: Math.PI / 2, polar: 1.15, distance: 15 },
];

export const DEFAULT_VIEW: ViewId = 'white';

export function getView(id: ViewId): View {
  return VIEWS.find((v) => v.id === id)!;
}

export function viewPosition(view: View): THREE.Vector3 {
  return new THREE.Vector3().setFromSphericalCoords(view.distance, view.polar, view.azimuth);
}
