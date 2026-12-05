import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createAnimator } from '../src/scene/animator';
import { animateEvent, createPieces, START_FEN } from '../src/scene/pieces';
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

describe('анимация события', () => {
  async function run(e: Parameters<typeof animateEvent>[2]) {
    const root = createPieces(START_FEN);
    const animator = createAnimator();
    const done = animateEvent(root, animator, e);
    for (let i = 0; i < 100; i++) {
      animator.update(0.1);
      await Promise.resolve();
    }
    await done;
    return { count: root.children.length, typeAt: (s: string) => root.children.find((c) => c.name === s)?.userData.type };
  }

  it('обмен местами', async () => {
    const r = await run({ moves: [{ from: 'd1', to: 'e2' }, { from: 'e2', to: 'd1' }] });
    expect([r.typeAt('e2'), r.typeAt('d1'), r.count]).toEqual(['q', 'p', 32]);
  });

  it('прыжок на пустую клетку', async () => {
    const r = await run({ moves: [{ from: 'a1', to: 'd4' }] });
    expect([r.typeAt('d4'), r.typeAt('a1'), r.count]).toEqual(['r', undefined, 32]);
  });

  it('замена фигуры', async () => {
    const r = await run({ moves: [], morph: { square: 'b1', type: 'r' } });
    expect([r.typeAt('b1'), r.count]).toEqual(['r', 32]);
  });
});
