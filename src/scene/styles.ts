import * as THREE from 'three';
import type { StyleId } from '../game/settings';

interface Look {
  label: string;
  white: { color: number; roughness: number; metalness: number; clearcoat: number };
  black: { color: number; roughness: number; metalness: number; clearcoat: number };
  light: { color: number; roughness: number };
  dark: { color: number; roughness: number };
  frame: number;
  /** Тонкий светлый кант между полем и рамкой. */
  inlay: number;
}

export const STYLES: Record<StyleId, Look> = {
  classic: {
    label: 'Классика',
    white: { color: 0xdccfb6, roughness: 0.5, metalness: 0, clearcoat: 0.2 }, // слоновая кость: тон темнее и лак слабее, иначе сверху верх фигуры выгорает в белый круг
    black: { color: 0x42362d, roughness: 0.4, metalness: 0, clearcoat: 0.6 }, // тёмно-коричневый: почти чёрные фигуры сливаются в силуэт
    light: { color: 0xdcc59a, roughness: 0.7 }, // темнее белых фигур (#dccfb6), иначе сверху они сливаются с клеткой
    dark: { color: 0x8b5a3c, roughness: 0.7 },
    frame: 0x3a2517, // тёплый тёмный орех
    inlay: 0xd8bf8a,
  },
  wood: {
    label: 'Дерево',
    white: { color: 0xe3c28f, roughness: 0.6, metalness: 0, clearcoat: 0.25 },
    black: { color: 0x4a2c1a, roughness: 0.55, metalness: 0, clearcoat: 0.25 },
    light: { color: 0xd9b77e, roughness: 0.8 },
    dark: { color: 0x6e4423, roughness: 0.8 },
    frame: 0x2a1a0f,
    inlay: 0xe0c48e,
  },
  marble: {
    label: 'Мрамор',
    white: { color: 0xf4f4f0, roughness: 0.15, metalness: 0.05, clearcoat: 0.9 },
    black: { color: 0x1c1c22, roughness: 0.12, metalness: 0.1, clearcoat: 0.9 },
    light: { color: 0xdcdcd8, roughness: 0.25 },
    dark: { color: 0x6b7078, roughness: 0.25 },
    frame: 0x2b2e33,
    inlay: 0xc9c9c4,
  },
};

// Материалы общие на всю сцену: пресет меняет их параметры на месте, фигуры и клетки пересобирать не нужно.
export const pieceMaterials = {
  w: new THREE.MeshPhysicalMaterial({ clearcoatRoughness: 0.25 }),
  b: new THREE.MeshPhysicalMaterial({ clearcoatRoughness: 0.25 }),
};
/** Те же материалы для слона: в них вырезается прорезь (`pieces.ts`), стенки внутри головы видны через неё. */
export const bishopMaterials = {
  w: new THREE.MeshPhysicalMaterial({ clearcoatRoughness: 0.25, side: THREE.DoubleSide }),
  b: new THREE.MeshPhysicalMaterial({ clearcoatRoughness: 0.25, side: THREE.DoubleSide }),
};
/**
 * Шпон в оттенках серого: прямые волокна вдоль x с низким контрастом, редкие поры и широкие полосы тона.
 * Цвет материала умножается на текстуру, поэтому одна текстура годится всем пресетам.
 * Соседние клетки повёрнуты на 90° (board.ts): направление волокон чередуется, как в наборной доске.
 * В тестах (node) canvas нет: материалы остаются без текстуры.
 */
function woodGrain(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  let seed = 7; // свой генератор: рисунок одинаковый при каждой загрузке
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // широкие полосы тона: годичные слои, видны издалека
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(90, 60, 30, ${0.02 + rnd() * 0.04})`;
    g.fillRect(0, rnd() * size, size, 6 + rnd() * 26);
  }
  // тонкие волокна: почти прямые линии, слабая волна с целым числом периодов (шов по краю не виден)
  for (let i = 0; i < 160; i++) {
    const y0 = rnd() * size;
    const amp = 0.3 + rnd() * 1.2;
    const freq = (1 + Math.floor(rnd() * 2)) * ((2 * Math.PI) / size);
    const phase = rnd() * 2 * Math.PI;
    g.strokeStyle = `rgba(70, 45, 20, ${0.03 + rnd() * 0.06})`;
    g.lineWidth = 0.5 + rnd() * 1.3;
    g.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  // поры: короткие чёрточки вдоль волокон
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(60, 40, 20, ${0.05 + rnd() * 0.08})`;
    g.fillRect(rnd() * size, rnd() * size, 2 + rnd() * 7, 1);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
const grain = woodGrain();

export const boardMaterials = {
  light: new THREE.MeshStandardMaterial({ map: grain }),
  dark: new THREE.MeshStandardMaterial({ map: grain }),
  frame: new THREE.MeshStandardMaterial({ map: grain, roughness: 0.55 }),
  inlay: new THREE.MeshStandardMaterial({ roughness: 0.5 }),
};
// карта окружения засвечивала бы светлые клетки почти до белого, а верх белых фигур — в плоский блик
for (const m of Object.values(boardMaterials)) m.envMapIntensity = 0.5;
for (const m of [pieceMaterials.w, bishopMaterials.w]) m.envMapIntensity = 0.45;

export function applyStyle(id: StyleId): void {
  const s = STYLES[id];
  pieceMaterials.w.setValues(s.white);
  pieceMaterials.b.setValues(s.black);
  bishopMaterials.w.setValues(s.white);
  bishopMaterials.b.setValues(s.black);
  boardMaterials.light.setValues(s.light);
  boardMaterials.dark.setValues(s.dark);
  boardMaterials.frame.color.set(s.frame);
  boardMaterials.inlay.color.set(s.inlay);
}

applyStyle('classic');
