import * as THREE from 'three';
import { createLabels } from './labels';
import { SQUARE_SIZE, squareToPosition } from './squares';

import { boardMaterials } from './styles';

export function createBoard(): THREE.Group {
  const board = new THREE.Group();
  const geo = new THREE.BoxGeometry(SQUARE_SIZE, 0.2, SQUARE_SIZE);
  const mats = [boardMaterials.light, boardMaterials.dark];

  for (let f = 0; f < 8; f++) {
    for (let r = 0; r < 8; r++) {
      const square = `${'abcdefgh'[f]}${r + 1}`;
      const mesh = new THREE.Mesh(geo, mats[(f + r) % 2 === 0 ? 1 : 0]); // a1 тёмная
      const { x, z } = squareToPosition(square);
      mesh.position.set(x, 0, z);
      mesh.receiveShadow = true;
      mesh.name = square;
      board.add(mesh);
    }
  }

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(8 * SQUARE_SIZE + 0.8, 0.2, 8 * SQUARE_SIZE + 0.8),
    boardMaterials.frame,
  );
  frame.position.y = -0.11; // под клетками, видна только рамка по краю
  frame.receiveShadow = true;
  board.add(frame, createLabels());
  return board;
}
