import * as THREE from 'three';
import type { StyleId } from '../game/settings';

interface Look {
  label: string;
  white: { color: number; roughness: number; metalness: number };
  black: { color: number; roughness: number; metalness: number };
  light: { color: number; roughness: number };
  dark: { color: number; roughness: number };
  frame: number;
}

export const STYLES: Record<StyleId, Look> = {
  classic: {
    label: 'Классика',
    white: { color: 0xf2ede0, roughness: 0.45, metalness: 0 },
    black: { color: 0x2b2b30, roughness: 0.4, metalness: 0 },
    light: { color: 0xe8d9b5, roughness: 0.7 },
    dark: { color: 0x8b5a3c, roughness: 0.7 },
    frame: 0x3a2517,
  },
  wood: {
    label: 'Дерево',
    white: { color: 0xe3c28f, roughness: 0.65, metalness: 0 },
    black: { color: 0x4a2c1a, roughness: 0.6, metalness: 0 },
    light: { color: 0xd9b77e, roughness: 0.8 },
    dark: { color: 0x6e4423, roughness: 0.8 },
    frame: 0x2a1a0f,
  },
  marble: {
    label: 'Мрамор',
    white: { color: 0xf4f4f0, roughness: 0.15, metalness: 0.05 },
    black: { color: 0x1c1c22, roughness: 0.12, metalness: 0.1 },
    light: { color: 0xdcdcd8, roughness: 0.25 },
    dark: { color: 0x6b7078, roughness: 0.25 },
    frame: 0x2b2e33,
  },
};

// Материалы общие на всю сцену: пресет меняет их параметры на месте, фигуры и клетки пересобирать не нужно.
export const pieceMaterials = {
  w: new THREE.MeshStandardMaterial({ flatShading: true }),
  b: new THREE.MeshStandardMaterial({ flatShading: true }),
};
export const boardMaterials = {
  light: new THREE.MeshStandardMaterial(),
  dark: new THREE.MeshStandardMaterial(),
  frame: new THREE.MeshStandardMaterial({ roughness: 0.8 }),
};

export function applyStyle(id: StyleId): void {
  const s = STYLES[id];
  pieceMaterials.w.setValues(s.white);
  pieceMaterials.b.setValues(s.black);
  boardMaterials.light.setValues(s.light);
  boardMaterials.dark.setValues(s.dark);
  boardMaterials.frame.color.set(s.frame);
}

applyStyle('classic');
