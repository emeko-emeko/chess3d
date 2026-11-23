import * as THREE from 'three';
import { SQUARE_SIZE, squareToPosition } from './squares';

const EDGE = 4 * SQUARE_SIZE + 0.2; // середина рамки (ширина 0.4, board.ts)
const SIZE = 0.3;
const COLOR = '#e8d9b5';
const FRAME_TOP = -0.01; // верх рамки (board.ts: центр -0.11, высота 0.2)
const FONT = "600 96px Inter, system-ui, sans-serif";

export interface LabelSpec {
  text: string;
  x: number;
  z: number;
  /** Поворот вокруг вертикали: 0 читается со стороны белых, π — со стороны чёрных. */
  turn: 0 | typeof Math.PI;
}

/**
 * Буквы у обеих длинных сторон, цифры у обеих коротких. Ближняя к игроку сторона читается прямо:
 * буквы у белых и цифры слева читаются за белых, буквы у чёрных и цифры справа за чёрных.
 */
export function labelSpecs(): LabelSpec[] {
  const out: LabelSpec[] = [];
  for (let i = 0; i < 8; i++) {
    const { x } = squareToPosition(`${'abcdefgh'[i]}1`);
    const { z } = squareToPosition(`a${i + 1}`);
    out.push(
      { text: 'abcdefgh'[i], x, z: EDGE, turn: 0 },
      { text: 'abcdefgh'[i], x, z: -EDGE, turn: Math.PI },
      { text: String(i + 1), x: -EDGE, z, turn: 0 },
      { text: String(i + 1), x: EDGE, z, turn: Math.PI },
    );
  }
  return out;
}

const geo = new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2); // плашмя, верх текста к -z

/** Один материал на символ: 16 текстур вместо 32. */
function glyphMaterial(text: string): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const draw = () => {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = COLOR;
    g.font = FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 68);
  };
  draw();
  const map = new THREE.CanvasTexture(canvas);
  // Inter подгружается позже первой отрисовки: перерисовываем буквы, когда шрифт готов
  void document.fonts?.load(FONT).then(() => {
    draw();
    map.needsUpdate = true;
  });
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}

export function createLabels(): THREE.Group {
  const group = new THREE.Group();
  const mats = new Map<string, THREE.MeshBasicMaterial>();
  for (const s of labelSpecs()) {
    if (!mats.has(s.text)) mats.set(s.text, glyphMaterial(s.text));
    const m = new THREE.Mesh(geo, mats.get(s.text));
    m.position.set(s.x, FRAME_TOP + 0.015, s.z);
    m.rotation.y = s.turn;
    group.add(m);
  }
  return group;
}
