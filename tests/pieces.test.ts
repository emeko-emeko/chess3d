import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createPieces, START_FEN } from '../src/scene/pieces';
import { BOARD_TOP, SQUARE_SIZE, squareToPosition } from '../src/scene/squares';

describe('фигуры на доске', () => {
  const pieces = createPieces(START_FEN);
  pieces.updateMatrixWorld(true);

  it.each(pieces.children.map((p) => [`${p.userData.color}${p.userData.type} ${p.name}`, p] as const))(
    '%s: по центру клетки, на поверхности, не шире клетки',
    (_, piece) => {
      const { x, z } = squareToPosition(piece.name);
      const box = new THREE.Box3().setFromObject(piece, true);
      expect(box.min.y).toBeCloseTo(BOARD_TOP, 3); // не парит и не проваливается

      // основание: вершины нижнего диска фигуры
      const base = new THREE.Box3();
      const v = new THREE.Vector3();
      piece.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          if (v.y < BOARD_TOP + 0.05) base.expandByPoint(v);
        }
      });
      const centre = base.getCenter(new THREE.Vector3());
      expect(centre.x).toBeCloseTo(x, 2);
      expect(centre.z).toBeCloseTo(z, 2);
      const width = (base.max.x - base.min.x) / SQUARE_SIZE;
      expect(width).toBeGreaterThanOrEqual(0.6);
      expect(width).toBeLessThanOrEqual(0.75);

      // ни одна часть фигуры не выходит за свою клетку
      const half = SQUARE_SIZE / 2;
      expect(box.min.x).toBeGreaterThanOrEqual(x - half);
      expect(box.max.x).toBeLessThanOrEqual(x + half);
      expect(box.min.z).toBeGreaterThanOrEqual(z - half);
      expect(box.max.z).toBeLessThanOrEqual(z + half);
    },
  );
});
