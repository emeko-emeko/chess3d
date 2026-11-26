import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PieceColor, PieceType } from './fen';
import { createPiece } from './pieces';
import { FRAME_HALF_Z, TABLE_Y } from './board';
import { boardMaterials } from './styles';

const SCALE = 0.5; // взятые фигуры мельче настоящих
const STEP = 0.52; // шаг между фигурками вдоль лотка: 15 штук занимают 7.3 клетки
const ROW_Z = FRAME_HALF_Z + 0.85; // ось лотка: вплотную к рамке, на столе
const LENGTH = 8.6;
const WIDTH = 1.15;
const RIM = 0.2; // высота бортика
const FELT_TOP = TABLE_Y + 0.06; // фигурки стоят на сукне
const ORDER = 'qrbnp'; // сначала ценные

const felt = new THREE.MeshStandardMaterial({ color: 0x1f3a2e, roughness: 1 }); // зелёное сукно

/** Деревянный лоток с бортиком и сукном; длинной стороной вдоль x. */
function trayMesh(): THREE.Group {
  const g = new THREE.Group();
  const t = 0.1; // толщина бортика
  const wall = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, RIM, d, 2, 0.03), boardMaterials.frame);
    m.position.set(x, TABLE_Y + RIM / 2, z);
    return m;
  };
  g.add(
    wall(LENGTH, t, 0, WIDTH / 2 - t / 2),
    wall(LENGTH, t, 0, -WIDTH / 2 + t / 2),
    wall(t, WIDTH, LENGTH / 2 - t / 2, 0),
    wall(t, WIDTH, -LENGTH / 2 + t / 2, 0),
  );
  const base = new THREE.Mesh(new THREE.BoxGeometry(LENGTH - 2 * t, 0.06, WIDTH - 2 * t), felt);
  base.position.y = TABLE_Y + 0.03;
  g.add(base);
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

/** Где фигурка с номером i стоит в лотке взявшего `taker` (слева направо с точки зрения игрока). */
function slot(taker: PieceColor, i: number) {
  const side = taker === 'w' ? 1 : -1;
  return new THREE.Vector3(side * (-LENGTH / 2 + 0.45 + i * STEP), FELT_TOP, side * ROW_Z);
}

/**
 * Лотки вдоль длинных сторон доски с фигурками, взятыми игроком этой стороны:
 * белые у края белых (z>0), чёрные у края чёрных (z<0).
 */
export function createTray() {
  const group = new THREE.Group();
  for (const z of [ROW_Z, -ROW_Z]) group.add(trayMesh().translateZ(z));
  const figures = new THREE.Group();
  group.add(figures);
  let shown = '';
  const rows: Record<PieceColor, THREE.Object3D[]> = { w: [], b: [] };
  let held: THREE.Object3D | null = null;

  return {
    group,
    /** `captured[цвет]` — типы фигур, которые взял этот цвет. true — набор изменился и кадр нужен. */
    set(captured: Record<PieceColor, string[]>): boolean {
      const key = JSON.stringify(captured);
      if (key === shown) return false;
      shown = key;
      figures.clear(); // геометрия фигур общая (pieces.ts), освобождать нечего
      held = null;
      for (const taker of ['w', 'b'] as const) {
        const color: PieceColor = taker === 'w' ? 'b' : 'w'; // взята фигура противоположного цвета
        rows[taker] = [...captured[taker]]
          .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
          .map((type, i) => {
            const p = createPiece(type as PieceType, color, 'a1');
            p.scale.setScalar(SCALE);
            p.position.copy(slot(taker, i));
            figures.add(p);
            return p;
          });
      }
      return true;
    },
    /**
     * Место для фигуры, которая сейчас летит в лоток: фигурка этого типа уже стоит в ряду (set вызван раньше
     * анимации), её прячем до приземления, чтобы не было двух. release() показывает её обратно.
     */
    reserve(taker: PieceColor, type: PieceType): { position: THREE.Vector3; scale: number; release: () => void } | null {
      const target = [...rows[taker]].reverse().find((p) => p.userData.type === type);
      if (!target) return null;
      target.visible = false;
      held = target;
      return {
        position: target.position.clone(),
        scale: SCALE,
        release: () => {
          if (held === target) target.visible = true;
        },
      };
    },
  };
}
