import * as THREE from 'three';
import type { Color } from '../game/game';

/** Свет сцены поверх общего света доски (scene/lights.ts). Не заданное остаётся по умолчанию. */
export interface LightLook {
  sun: number;
  sunIntensity: number;
  /** Откуда светит основной свет (тени); подбирается под самое яркое место HDRI. */
  sunPosition: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rim: number;
  rimIntensity: number;
}

/** Что сцена может узнать об игре: время сторон (часы в «Турнире»), ходы (бланк), просьба перерисовать кадр. */
export interface SceneContext {
  clock: () => Record<Color, number>;
  moves: () => string[];
  wake: () => void;
}

/**
 * Фон-сцена вокруг доски. Как добавить новую: src/scenes/README.md.
 * load() строит стол и предметы одной группой; update(dt) двигает живые детали (dt = 0: анимация фона выключена,
 * но состояние партии — бланк, часы — обновляется); dispose() освобождает созданное.
 */
export interface Backdrop {
  /** HDRI в public/assets/hdri: фон и освещение (отражения). null — свет от нейтральной «комнаты». */
  hdri: string | null;
  /** Что за доской: панорама HDRI, градиент «Без фона» или ничего (сцена рисует небо сама, как «Космос»). */
  background: 'hdri' | 'plain' | 'own';
  backgroundBlur?: number;
  backgroundIntensity?: number;
  environmentIntensity?: number;
  /** Поворот панорамы вокруг вертикали: камин или окна туда, где они смотрятся лучше. */
  rotation?: number;
  /** Туман в цвет дальнего плана: край стола растворяется, а не обрывается. */
  fog?: { color: number; near: number; far: number };
  light?: Partial<LightLook>;
  /** Есть свой стол: невидимый стол-тень доски (board.ts) не нужен. */
  table: boolean;
  load(): THREE.Object3D;
  update(dt: number): void;
  dispose(): void;
}

/** Освобождает геометрии, материалы и их текстуры во всём поддереве. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}

/** Мягкое пятно (пар): канвас с радиальным градиентом. */
export function softDot(color: string, size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const loader = new THREE.TextureLoader();

/**
 * PBR-материал из public/assets/textures/<имя>/ (color, roughness, normal; ambientCG, CC0).
 * `tile` — сколько единиц сцены (клетка = 5.5 см) занимает один повтор текстуры. Карты грузятся фоном, кадр перерисовывается.
 */
export function pbr(
  name: string,
  o: { tile: number; color?: number; roughness?: number; metalness?: number; normalScale?: number; wake: () => void },
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? 0xffffff, roughness: o.roughness ?? 1, metalness: o.metalness ?? 0 });
  const base = `${import.meta.env.BASE_URL}assets/textures/${name}/`;
  const map = (file: string, srgb = false) =>
    loader.load(base + file, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.setScalar(1 / o.tile);
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      m.needsUpdate = true;
      o.wake();
    });
  m.map = map('color.jpg', true);
  m.roughnessMap = map('roughness.jpg');
  m.normalMap = map('normal.jpg');
  m.normalScale.setScalar(o.normalScale ?? 1);
  return m;
}

/** Прямоугольник со скруглёнными углами (для столешницы и плиты). */
export function roundedRect(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/**
 * Столешница: толстая плита со скруглёнными углами и фаской по краю, верх на высоте `top`.
 * UV выдавливания — координаты в единицах сцены, поэтому текстура ложится в масштабе `tile` из pbr().
 */
export function tableTop(o: { top: number; width: number; depth: number; thickness: number; material: THREE.Material }): THREE.Mesh {
  const bevel = Math.min(0.3, o.thickness / 3);
  const geo = new THREE.ExtrudeGeometry(roundedRect(o.width - 2 * bevel, o.depth - 2 * bevel, 1.2), {
    depth: o.thickness - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2).translate(0, o.top - o.thickness + bevel, 0); // плашмя, верх фаски на высоте top
  const mesh = new THREE.Mesh(geo, o.material);
  mesh.receiveShadow = true;
  return mesh;
}
