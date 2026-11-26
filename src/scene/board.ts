import * as THREE from 'three';
import { createLabels } from './labels';
import { BOARD_TOP, SQUARE_SIZE, squareToPosition } from './squares';
import { boardMaterials } from './styles';

/** Половина рамки: борт 0.5 со всех сторон. */
export const FRAME_HALF_X = 4 * SQUARE_SIZE + 0.5;
export const FRAME_HALF_Z = FRAME_HALF_X;
const FRAME_DEPTH = 0.3;
const FRAME_BEVEL = 0.05;
/** Уровень «стола»: низ рамки. На нём стоят взятые фигуры (tray.ts). */
export const TABLE_Y = BOARD_TOP - FRAME_DEPTH - 2 * FRAME_BEVEL;

export function createBoard(): THREE.Group {
  const board = new THREE.Group();
  const mats = [boardMaterials.light, boardMaterials.dark];

  for (let f = 0; f < 8; f++) {
    for (let r = 0; r < 8; r++) {
      const square = `${'abcdefgh'[f]}${r + 1}`;
      // своя копия бруска со сдвигом UV: у каждой клетки свой участок волокон, рисунок не повторяется
      const geo = new THREE.BoxGeometry(SQUARE_SIZE, 0.2, SQUARE_SIZE);
      const uv = geo.attributes.uv;
      const du = (f * 0.37 + r * 0.61) % 1;
      const dv = (f * 0.53 + r * 0.29) % 1;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5 + du, uv.getY(i) * 0.5 + dv);
      if ((f + r) % 2) geo.rotateY(Math.PI / 2); // волокна соседних клеток поперёк друг друга, как в наборной доске
      const mesh = new THREE.Mesh(geo, mats[(f + r) % 2 === 0 ? 1 : 0]); // a1 тёмная
      const { x, z } = squareToPosition(square);
      mesh.position.set(x, 0, z);
      mesh.receiveShadow = true;
      mesh.name = square;
      board.add(mesh);
    }
  }

  board.add(createFrame(), createInlay(), createLabels(), createTable());
  return board;
}

/**
 * Рамка одной деталью: прямоугольник с вырезом под поле, выдавленный вниз, с фаской по наружному краю.
 * Верх вровень с клетками: ни ступеньки, ни щели.
 */
function createFrame(): THREE.Mesh {
  const outer = new THREE.Shape();
  outer.moveTo(-FRAME_HALF_X, -FRAME_HALF_Z);
  outer.lineTo(FRAME_HALF_X, -FRAME_HALF_Z);
  outer.lineTo(FRAME_HALF_X, FRAME_HALF_Z);
  outer.lineTo(-FRAME_HALF_X, FRAME_HALF_Z);
  const h = 4 * SQUARE_SIZE;
  const hole = new THREE.Path();
  hole.moveTo(-h, -h);
  hole.lineTo(-h, h);
  hole.lineTo(h, h);
  hole.lineTo(h, -h);
  outer.holes.push(hole);

  const depth = FRAME_DEPTH;
  const bevel = FRAME_BEVEL;
  const geo = new THREE.ExtrudeGeometry(outer, { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
  // выдавливание шло по z: кладём плашмя (z -> y) и поднимаем верх к уровню клеток
  geo.rotateX(-Math.PI / 2).translate(0, BOARD_TOP - depth - bevel, 0);
  // UV выдавленной формы — координаты в клетках; волокна мельче клетки выглядят как дерево
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);

  const frame = new THREE.Mesh(geo, boardMaterials.frame);
  frame.receiveShadow = true;
  return frame;
}

/** Невидимый стол: на нём видны только тени доски и взятых фигур, поэтому они не висят в воздухе. */
function createTable(): THREE.Mesh {
  const table = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 }));
  table.position.y = TABLE_Y;
  table.name = 'shadow-table'; // фон-сцена со своим столом его выключает (src/scenes/index.ts)
  table.receiveShadow = true;
  return table;
}

/** Тонкий светлый кант по краю поля: отделяет клетки от тёмной рамки. */
function createInlay(): THREE.Mesh {
  const ring = (h: number) => [new THREE.Vector2(-h, -h), new THREE.Vector2(h, -h), new THREE.Vector2(h, h), new THREE.Vector2(-h, h)];
  const shape = new THREE.Shape(ring(4 * SQUARE_SIZE + 0.05));
  shape.holes.push(new THREE.Path(ring(4 * SQUARE_SIZE + 0.01).reverse()));
  const inlay = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), boardMaterials.inlay);
  inlay.position.y = BOARD_TOP + 0.002; // над рамкой, без мерцания
  inlay.receiveShadow = true;
  return inlay;
}
