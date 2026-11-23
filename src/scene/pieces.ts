import * as THREE from 'three';
import { parseFen, type PieceColor, type PieceType } from './fen';
import type { Animator } from './animator';
import { BOARD_TOP, squareToPosition } from './squares';

const COLORS: Record<PieceColor, number> = { w: 0xf2ede0, b: 0x2b2b30 };

const materials = {
  w: new THREE.MeshStandardMaterial({ color: COLORS.w, roughness: 0.45, flatShading: true }),
  b: new THREE.MeshStandardMaterial({ color: COLORS.b, roughness: 0.4, flatShading: true }),
};

/** Профиль [радиус, высота] для LatheGeometry, снизу вверх. */
function lathe(profile: [number, number][]): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    8, // восьмигранник: угловатый силуэт
  );
}

const BASE: [number, number][] = [
  [0, 0],
  [0.36, 0],
  [0.38, 0.06],
  [0.34, 0.12],
  [0.26, 0.18],
];

/** Форма фигуры: набор мешей без материала. Высоты растут pawn < rook < bishop < queen < king. */
const builders: Record<PieceType, (color: PieceColor) => THREE.Mesh[]> = {
  n: (color) => {
    // силуэт головы и шеи в плоскости XY (x вперёд), выдавленный по ширине
    const s = new THREE.Shape();
    s.moveTo(-0.16, 0.2);
    for (const [x, y] of [
      [0.16, 0.2], [0.12, 0.5], [0.12, 0.58], // колонна шеи
      [0.26, 0.58], [0.42, 0.6], [0.5, 0.74], // нижняя часть лица срезана наискось
      [0.22, 1.02], [0.16, 1.06], [0.1, 1.18], [0.04, 1.04], // линия носа от лба вниз ровно под 45°, ухо
      [-0.06, 1.02], [-0.02, 0.94], [-0.14, 0.9], [-0.1, 0.82], [-0.2, 0.76], // грива зубцами
      [-0.14, 0.66], [-0.22, 0.6], [-0.16, 0.5],
    ]) s.lineTo(x, y);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.28, bevelEnabled: false });
    geo.translate(0, 0, -0.14);
    const head = mesh(geo);
    head.rotation.y = color === 'w' ? Math.PI / 2 : -Math.PI / 2; // морда к сопернику
    // основание шире остальных (радиус 0.44 против 0.38)
    return [mesh(lathe([[0, 0], [0.44, 0], [0.46, 0.07], [0.4, 0.14], [0.3, 0.2], [0, 0.2]])), head];
  },
  p: () => [
    // основание уже общего (радиус 0.31 против 0.36)
    mesh(lathe([[0, 0], [0.31, 0], [0.33, 0.05], [0.29, 0.1], [0.21, 0.16], [0.14, 0.3], [0.11, 0.5], [0.2, 0.56], [0.12, 0.6]])),
    mesh(new THREE.SphereGeometry(0.17, 8, 6), 0, 0.68, 0),
  ],
  r: () => {
    // тело с площадкой наверху и кольцо зубцов по краю: между зубцами видны проёмы
    // площадка выше, зубцы ниже: общая высота прежняя (1.06)
    const parts = [mesh(lathe([...BASE, [0.22, 0.3], [0.2, 0.8], [0.3, 0.86], [0.3, 0.94], [0, 0.94]]))];
    const merlon = new THREE.BoxGeometry(0.15, 0.12, 0.08);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const m = mesh(merlon, Math.cos(a) * 0.25, 1.0, Math.sin(a) * 0.25);
      m.rotation.y = -(a + Math.PI / 2); // длинной стороной вдоль окружности
      parts.push(m);
    }
    return parts;
  },
  b: () => [
    mesh(lathe([...BASE, [0.16, 0.3], [0.12, 0.6], [0.24, 0.75], [0.2, 0.95], [0.1, 1.1], [0, 1.12]])),
    mesh(new THREE.OctahedronGeometry(0.08), 0, 1.17, 0),
  ],
  q: () => [
    mesh(lathe([...BASE, [0.2, 0.3], [0.13, 0.8], [0.3, 1.0], [0.26, 1.15], [0.1, 1.2], [0, 1.2]])),
    mesh(new THREE.OctahedronGeometry(0.13), 0, 1.32, 0),
  ],
  k: () => [
    mesh(lathe([...BASE, [0.2, 0.3], [0.13, 0.9], [0.3, 1.1], [0.26, 1.28], [0.1, 1.32], [0, 1.32]])),
    mesh(new THREE.BoxGeometry(0.1, 0.34, 0.1), 0, 1.5, 0),
    mesh(new THREE.BoxGeometry(0.28, 0.1, 0.1), 0, 1.52, 0),
  ],
};

function mesh(geo: THREE.BufferGeometry, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo);
  m.position.set(x, y, z);
  return m;
}

/** Одна фигура: Group с именем-клеткой и userData {type, color}. */
export function createPiece(type: PieceType, color: PieceColor, square: string): THREE.Group {
  const piece = new THREE.Group();
  for (const part of builders[type](color)) {
    part.material = materials[color];
    part.castShadow = true;
    piece.add(part);
  }
  const { x, z } = squareToPosition(square);
  piece.position.set(x, BOARD_TOP, z);
  piece.name = square;
  piece.userData = { type, color };
  return piece;
}

/** Фигуры позиции. */
export function createPieces(fen: string): THREE.Group {
  const root = new THREE.Group();
  for (const { square, type, color } of parseFen(fen)) root.add(createPiece(type, color, square));
  return root;
}

/** Заново расставляет фигуры по FEN (после undo, новой партии, загрузки). */
export function resetPieces(root: THREE.Group, fen: string): void {
  for (const c of [...root.children]) removePiece(root, c.name);
  for (const { square, type, color } of parseFen(fen)) root.add(createPiece(type, color, square));
}

const pieceAt = (root: THREE.Group, square: string) => root.children.find((c) => c.name === square);

const LIFT = 0.15; // фигура слегка приподнимается при скольжении
const KNIGHT_LIFT = 0.7; // конь перепрыгивает

/** Что нужно знать сцене о ходе; структурно совместимо с MoveResult из game/, но без импорта. */
export interface MoveAnim {
  from: string;
  to: string;
  captured?: { square: string };
  rook?: { from: string; to: string };
  promotion?: PieceType;
}

/**
 * Ход одним твином: фигура (и ладья при рокировке) скользит, снятая фигура сжимается во второй половине.
 * Имена-клетки обновляются в конце: пока фигура в пути, `to` ещё занята снятой фигурой.
 */
export async function animateMove(root: THREE.Group, animator: Animator, m: MoveAnim): Promise<void> {
  const leg = (from: string, to: string) => {
    const piece = pieceAt(root, from);
    return piece && { piece, to, start: piece.position.clone(), end: squareToPosition(to), lift: piece.userData.type === 'n' ? KNIGHT_LIFT : LIFT };
  };
  const legs = [leg(m.from, m.to), m.rook && leg(m.rook.from, m.rook.to)].filter((l) => !!l);
  const main = legs[0];
  if (!main) return;
  const captured = m.captured && pieceAt(root, m.captured.square);

  const dist = Math.hypot(main.end.x - main.start.x, main.end.z - main.start.z);
  const seconds = Math.min(0.25, Math.max(0.1, 0.08 + 0.035 * dist));
  await animator.run(seconds, (k) => {
    for (const l of legs) {
      l.piece.position.set(
        l.start.x + (l.end.x - l.start.x) * k,
        l.start.y + (BOARD_TOP - l.start.y) * k + Math.sin(Math.PI * k) * l.lift, // start.y > BOARD_TOP у брошенной фигуры
        l.start.z + (l.end.z - l.start.z) * k,
      );
    }
    if (captured) captured.scale.setScalar(Math.max(0.001, 1 - Math.max(0, (k - 0.5) * 2)));
  });

  if (m.captured) removePiece(root, m.captured.square); // до переименования: иначе два «to»
  for (const l of legs) l.piece.name = l.to;
  if (m.promotion) promotePiece(root, m.to, m.promotion);
}

function removePiece(root: THREE.Group, square: string): void {
  const piece = pieceAt(root, square);
  if (!piece) return;
  root.remove(piece);
  piece.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose()); // материалы общие, не трогаем
}

function promotePiece(root: THREE.Group, square: string, type: PieceType): void {
  const old = pieceAt(root, square);
  if (!old) return;
  const color: PieceColor = old.userData.color;
  removePiece(root, square);
  root.add(createPiece(type, color, square));
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
