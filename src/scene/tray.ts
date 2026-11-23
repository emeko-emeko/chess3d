import * as THREE from 'three';
import type { PieceColor, PieceType } from './fen';
import { createPiece } from './pieces';
import { BOARD_TOP, SQUARE_SIZE } from './squares';
import { boardMaterials } from './styles';

const SCALE = 0.45; // взятые фигуры мельче настоящих
const STEP = 0.42; // шаг между фигурками вдоль края (15 штук занимают около 6,3 клетки)
const LEDGE_CENTER = 4.8; // z середины полки: рамка доски кончается на 4.4, полка шириной 0.7 примыкает к ней
const LEDGE_DEPTH = 0.7;
const ORDER = 'qrbnp'; // сначала ценные

/**
 * Полка вдоль каждой длинной стороны доски с фигурками, взятыми игроком этой стороны:
 * белые у края белых (z>0), чёрные у края чёрных (z<0). Фигурки слева направо с точки зрения игрока.
 */
export function createTray() {
  const group = new THREE.Group();
  const ledge = new THREE.BoxGeometry(8 * SQUARE_SIZE + 0.8, 0.2, LEDGE_DEPTH);
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(ledge, boardMaterials.frame);
    m.position.set(0, 0, side * LEDGE_CENTER);
    m.receiveShadow = true;
    group.add(m);
  }

  const figures = new THREE.Group();
  group.add(figures);
  let shown = '';

  return {
    group,
    /** `captured[цвет]` — типы фигур, которые взял этот цвет. true — набор изменился и кадр нужен. */
    set(captured: Record<PieceColor, string[]>): boolean {
      const key = JSON.stringify(captured);
      if (key === shown) return false;
      shown = key;
      for (const old of [...figures.children]) {
        old.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); // материалы общие, их не трогаем
        figures.remove(old);
      }
      for (const taker of ['w', 'b'] as const) {
        const side = taker === 'w' ? 1 : -1;
        const color: PieceColor = taker === 'w' ? 'b' : 'w'; // взята фигура противоположного цвета
        [...captured[taker]]
          .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
          .forEach((type, i) => {
            const p = createPiece(type as PieceType, color, 'a1');
            p.scale.setScalar(SCALE);
            p.position.set(side * (-3.8 + i * STEP), BOARD_TOP, side * LEDGE_CENTER);
            figures.add(p);
          });
      }
      return true;
    },
  };
}
