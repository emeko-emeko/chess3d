import * as THREE from 'three';
import { BOARD_TOP, SQUARE_SIZE, squareToPosition } from './squares';

export interface HighlightState {
  selected: string | null;
  targets: { to: string; capture: boolean }[];
  last: { from: string; to: string } | null;
  check: string | null;
}

const flat = <T extends THREE.BufferGeometry>(g: T) => g.rotateX(-Math.PI / 2); // из XY в плоскость доски
const tile = flat(new THREE.PlaneGeometry(SQUARE_SIZE, SQUARE_SIZE));
const dot = flat(new THREE.CircleGeometry(0.16, 24));
const ring = flat(new THREE.RingGeometry(0.38, 0.47, 32));

/** onTop: точки и кольца рисуются поверх фигур, чтобы высокая фигура не скрывала цель хода. */
const mat = (color: number, opacity: number, onTop = false) =>
  new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, depthTest: !onTop });

const M = {
  last: mat(0xf6e05e, 0.35),
  selected: mat(0xf6e05e, 0.6),
  check: mat(0xe5534b, 0.65),
  dot: mat(0x2f9e44, 0.9, true),
  ring: mat(0xe5534b, 0.95, true),
};

export function createHighlights() {
  const group = new THREE.Group();

  function put(geo: THREE.BufferGeometry, material: THREE.Material, square: string, lift: number, order: number) {
    const m = new THREE.Mesh(geo, material);
    const { x, z } = squareToPosition(square);
    m.position.set(x, BOARD_TOP + 0.01 + lift, z); // лёгкий подъём слоёв против мерцания
    m.renderOrder = order;
    group.add(m);
  }

  function set(s: HighlightState) {
    group.clear(); // геометрии и материалы общие, освобождать нечего
    if (s.last) {
      put(tile, M.last, s.last.from, 0, 1);
      put(tile, M.last, s.last.to, 0, 1);
    }
    if (s.check) put(tile, M.check, s.check, 0.002, 2);
    if (s.selected) put(tile, M.selected, s.selected, 0.004, 3);
    for (const t of s.targets) put(t.capture ? ring : dot, t.capture ? M.ring : M.dot, t.to, 0.006, 4);
  }

  return { group, set };
}

export type Highlights = ReturnType<typeof createHighlights>;
