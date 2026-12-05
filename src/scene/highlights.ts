import * as THREE from 'three';
import { BOARD_TOP, SQUARE_SIZE, squareToPosition } from './squares';

export interface HighlightState {
  selected: string | null;
  targets: { to: string; capture: boolean }[];
  last: { from: string; to: string } | null;
  check: string | null;
  /** Отложенный ход (премув), пока ходит соперник. */
  premove?: { from: string; to: string }[];
}

const flat = <T extends THREE.BufferGeometry>(g: T) => g.rotateX(-Math.PI / 2); // из XY в плоскость доски
const tile = flat(new THREE.PlaneGeometry(SQUARE_SIZE, SQUARE_SIZE));
const dot = flat(new THREE.CircleGeometry(0.16, 24));
const ring = flat(new THREE.RingGeometry(0.38, 0.47, 32));
const circle = flat(new THREE.RingGeometry(0.4, 0.49, 40));

/** onTop: точки и кольца рисуются поверх фигур, чтобы высокая фигура не скрывала цель хода. */
const mat = (color: number, opacity: number, onTop = false) =>
  new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, depthTest: !onTop, toneMapped: false });

const M = {
  last: mat(0xf6e05e, 0.35),
  selected: mat(0xf6e05e, 0.6),
  check: mat(0xe5534b, 0.4), // клетка под свечением (checkGlow) слабее, чтобы не забивать его
  premove: mat(0x3b82f6, 0.55),
  dot: mat(0x2f9e44, 0.9, true),
  ring: mat(0xe5534b, 0.95, true),
  drawn: mat(0x2f9e44, 0.8, true), // стрелки и круги, нарисованные игроком
};

/** Красное свечение под королём при шахе: радиальный градиент, ярче в центре, шире клетки. */
function checkGlow(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 60, 45, 1)');
  grad.addColorStop(0.45, 'rgba(235, 40, 30, 0.6)');
  grad.addColorStop(1, 'rgba(200, 20, 20, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  return new THREE.Mesh(flat(new THREE.PlaneGeometry(SQUARE_SIZE * 1.5, SQUARE_SIZE * 1.5)), material);
}

/** Стрелка по центрам клеток: тонкое древко и наконечник, лежит на доске. */
function arrowGeometry(from: string, to: string) {
  const a = squareToPosition(from);
  const b = squareToPosition(to);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const start = 0.25; // отступ от центра начальной клетки и до конца у конечной
  const len = Math.hypot(dx, dz) - start - 0.1;
  const head = 0.38;
  const shaft = Math.max(len - head, 0.01);
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.07).lineTo(shaft, -0.07).lineTo(shaft, -0.22).lineTo(len, 0).lineTo(shaft, 0.22).lineTo(shaft, 0.07).lineTo(0, 0.07).closePath();
  const mesh = new THREE.Mesh(flat(new THREE.ShapeGeometry(shape)), M.drawn);
  const k = start / Math.hypot(dx, dz);
  mesh.position.set(a.x + dx * k, BOARD_TOP + 0.02, a.z + dz * k);
  mesh.rotation.y = Math.atan2(-dz, dx);
  mesh.renderOrder = 5;
  return mesh;
}

export function createHighlights() {
  const group = new THREE.Group();
  const drawn = new THREE.Group(); // стрелки игрока переживают `set`
  const glow = checkGlow();

  function put(geo: THREE.BufferGeometry, material: THREE.Material, square: string, lift: number, order: number) {
    const m = new THREE.Mesh(geo, material);
    const { x, z } = squareToPosition(square);
    m.position.set(x, BOARD_TOP + 0.01 + lift, z); // лёгкий подъём слоёв против мерцания
    m.renderOrder = order;
    group.add(m);
  }

  function set(s: HighlightState) {
    group.clear(); // геометрии и материалы общие, освобождать нечего
    group.add(drawn);
    if (s.last) {
      put(tile, M.last, s.last.from, 0, 1);
      put(tile, M.last, s.last.to, 0, 1);
    }
    if (s.check) {
      put(tile, M.check, s.check, 0.002, 2);
      const { x, z } = squareToPosition(s.check);
      glow.position.set(x, BOARD_TOP + 0.013, z);
      glow.renderOrder = 2;
      group.add(glow);
    }
    for (const p of s.premove ?? []) {
      put(tile, M.premove, p.from, 0.003, 3);
      put(tile, M.premove, p.to, 0.003, 3);
    }
    if (s.selected) put(tile, M.selected, s.selected, 0.004, 3);
    for (const t of s.targets) put(t.capture ? ring : dot, t.capture ? M.ring : M.dot, t.to, 0.006, 4);
  }

  /** Стрелки и круги игрока; `from === to` — круг на клетке. */
  function draw(list: { from: string; to: string }[]) {
    for (const m of drawn.children) if (m instanceof THREE.Mesh && m.geometry !== circle) m.geometry.dispose(); // стрелки создаются заново
    drawn.clear();
    for (const { from, to } of list) {
      if (from === to) {
        const m = new THREE.Mesh(circle, M.drawn);
        const { x, z } = squareToPosition(from);
        m.position.set(x, BOARD_TOP + 0.02, z);
        m.renderOrder = 5;
        drawn.add(m);
      } else drawn.add(arrowGeometry(from, to));
    }
  }
  group.add(drawn);

  return { group, set, draw };
}

export type Highlights = ReturnType<typeof createHighlights>;
