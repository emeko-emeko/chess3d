import * as THREE from 'three';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';

/*
 * Голова коня как скульптура: форма задана функцией расстояния (SDF) из гладко слитых объёмов —
 * шея, затылок, лицо, сужающееся к морде, щёки, уши, грива; ноздри, глазницы и линия рта вычитаются.
 * Marching Cubes из three.js превращает её в гладкую сетку один раз при первом коне (pieces.ts кэширует).
 * Координаты фигуры: морда к +x, верх +y, бока ±z; основание (BASE в pieces.ts) кончается на y≈0.25.
 */

type V = [number, number, number];
const RES = 96; // ~1 мм на клетку 5.5 см: глаз и ноздри различимы
const CENTER: V = [0.07, 0.68, 0];
const HALF = 0.5;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Гладкое объединение: швы между объёмами скругляются радиусом k. */
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
/** Гладкое вычитание b из a. */
const ssub = (a: number, b: number, k: number) => -smin(-a, b, k);

const sphere = (x: number, y: number, z: number, c: V, r: number) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
/** Капсула с радиусом, плавно меняющимся от ra у точки a до rb у точки b. */
function cone(x: number, y: number, z: number, a: V, b: V, ra: number, rb: number) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const h = clamp01((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
}

/** Расстояние до поверхности головы (меньше нуля — внутри). */
function horse(x: number, y: number, z: number): number {
  // шея с грудью, наклонена вперёд
  let d = cone(x, y, z * 1.1, [-0.06, 0.24, 0], [0.02, 0.8, 0], 0.21, 0.13);
  d = smin(d, sphere(x, y, z * 1.15, [0.07, 0.4, 0], 0.16), 0.12);
  // затылок, лицо к морде, щёки и скругление носа; голова уже шеи
  d = smin(d, sphere(x, y, z * 1.2, [0.02, 0.9, 0], 0.125), 0.08);
  d = smin(d, cone(x, y, z * 1.3, [0.05, 0.88, 0], [0.32, 0.705, 0], 0.115, 0.07), 0.06);
  d = smin(d, sphere(x, y, z * 1.05, [0.07, 0.78, 0], 0.105), 0.07);
  d = smin(d, sphere(x, y, z * 1.2, [0.31, 0.7, 0], 0.08), 0.05);
  // уши: тонкие конусы, разведены и чуть назад
  for (const s of [-1, 1]) d = smin(d, cone(x, y, z, [0.0, 0.97, s * 0.055], [-0.025, 1.13, s * 0.075], 0.036, 0.008), 0.025);
  // грива: гребень по затылку и шее, волнистый, тонкий по бокам
  const ripple = 0.012 * Math.sin(y * 48);
  d = smin(d, cone(x, y, z * 1.7, [-0.07, 1.0, 0], [-0.21, 0.33, 0], 0.05 + ripple, 0.065 + ripple), 0.04);
  d = smin(d, sphere(x, y, z * 1.3, [0.035, 1.0, 0], 0.045), 0.03); // чёлка
  // ноздри, глазницы с глазом, линия рта
  for (const s of [-1, 1]) {
    d = ssub(d, sphere(x, y, z, [0.39, 0.715, s * 0.035], 0.022), 0.012);
    d = ssub(d, sphere(x, y, z, [0.13, 0.865, s * 0.088], 0.03), 0.012);
    d = smin(d, sphere(x, y, z, [0.13, 0.865, s * 0.074], 0.019), 0.006);
  }
  d = ssub(d, cone(x, y, z * 0.15, [0.25, 0.655, 0], [0.42, 0.672, 0], 0.009, 0.009), 0.008);
  return Math.max(d, 0.24 - y); // снизу срез: голова стоит на основании
}

let sculpted: THREE.BufferGeometry | null = null;

/** Гладкая сетка головы коня (копия: вызывающий поворачивает её к сопернику); UV нулевые — только для склейки. */
export function knightHead(): THREE.BufferGeometry {
  sculpted ??= sculpt();
  return sculpted.clone();
}

function sculpt(): THREE.BufferGeometry {
  const mc = new MarchingCubes(RES, new THREE.MeshBasicMaterial(), false, false, 120000);
  mc.isolation = 0;
  const n = RES;
  for (let k = 0; k < n; k++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const f = (t: number) => (t - n / 2) / (n / 2); // так считает сам MarchingCubes
        mc.field[k * n * n + j * n + i] = -horse(CENTER[0] + f(i) * HALF, CENTER[1] + f(j) * HALF, CENTER[2] + f(k) * HALF);
      }
  mc.update();

  const count = mc.geometry.drawRange.count;
  const pos = mc.positionArray.slice(0, count * 3);
  for (let i = 0; i < count; i++)
    for (let a = 0; a < 3; a++) pos[i * 3 + a] = CENTER[a] + pos[i * 3 + a] * HALF;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(mc.normalArray.slice(0, count * 3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  mc.geometry.dispose();
  (mc.material as THREE.Material).dispose();
  return geo;
}
