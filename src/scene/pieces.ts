import * as THREE from 'three';
import { parseFen, type PieceColor, type PieceType } from './fen';
import type { Animator } from './animator';
import { BOARD_TOP, SQUARE_SIZE, squareToPosition } from './squares';
import { bishopMaterials, pieceMaterials } from './styles';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { knightHead } from './knight';

/** Ширина основания фигуры в долях клетки (разумно 0.6–0.75). Высота меняется вместе с ней: пропорции те же. */
export const PIECE_BASE = 0.68;

type Profile = [number, number][];
const v2 = (pts: Profile) => pts.map(([x, y]) => new THREE.Vector2(x, y));

/** Тело вращения по профилю [радиус, высота] снизу вверх; 40 сегментов и сглаженные нормали дают гладкую фигуру. */
const lathe = (profile: Profile) => new THREE.LatheGeometry(v2(profile), 40);

/** Деталь, повёрнутая вокруг вертикали и сдвинутая в точку. */
const at = (geo: THREE.BufferGeometry, x: number, y: number, z = 0, turnY = 0) => geo.rotateY(turnY).translate(x, y, z);

const sphere = (r: number, x: number, y: number, z = 0) => at(new THREE.SphereGeometry(r, 24, 16), x, y, z);

/** n деталей по кругу радиуса r на высоте y, каждая развёрнута вдоль окружности. */
const around = (n: number, r: number, y: number, make: () => THREE.BufferGeometry) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n + Math.PI / 2; // первая деталь смотрит к белым (+z)
    return at(make(), Math.cos(a) * r, y, Math.sin(a) * r, Math.PI / 2 - a);
  });

/** Общее основание всех фигур: диск (в профиле 0.82, на доске PIECE_BASE клетки) и кант-валик над ним. */
const BASE: Profile = [
  [0, 0], [0.4, 0], [0.41, 0.03], [0.4, 0.06], [0.36, 0.075],
  [0.37, 0.1], [0.36, 0.125], [0.31, 0.145], [0.27, 0.18],
];

/** Профили задуманы с основанием 0.82; готовую фигуру равномерно уменьшаем до PIECE_BASE клетки. */
const PIECE_SCALE = (PIECE_BASE * SQUARE_SIZE) / 0.82;

interface Parts {
  body: THREE.BufferGeometry[]; // материал цвета фигуры
  detail?: THREE.BufferGeometry[]; // тот же цвет, но без прорези: дно паза у слона
}

/** Формы фигур (в координатах профиля). Высоты относительно пешки (0.8): ладья 1.3, конь 1.45, слон 1.5, ферзь 1.75, король 1.95. */
const builders: Record<PieceType, (color: PieceColor) => Parts> = {
  p: () => ({
    body: [
      lathe([...BASE, [0.24, 0.21], [0.17, 0.3], [0.12, 0.43], [0.1, 0.5], [0.19, 0.52], [0.2, 0.55], [0.12, 0.575], [0.09, 0.6], [0, 0.6]]),
      sphere(0.15, 0, 0.65), // шар на тонкой шейке с воротничком: сверху круг в кольце
    ],
  }),
  r: () => ({
    body: [
      // башня с площадкой-чашей наверху и пятью зубцами по краю, между зубцами промежутки
      lathe([...BASE, [0.27, 0.21], [0.22, 0.3], [0.2, 0.7], [0.23, 0.76], [0.3, 0.82], [0.31, 0.92], [0.19, 0.92], [0.19, 0.86], [0, 0.86]]),
      // 4 зубца внутри края площадки (радиус 0.31): сверху читается башня, а не шестерёнка
      ...around(4, 0.235, 0.98, () => new THREE.BoxGeometry(0.15, 0.12, 0.1)),
    ],
  }),
  n: (color) => {
    // морда к сопернику (белые к -z, чёрные к +z) и чуть вбок: игрок видит профиль, а не плоский затылок
    const turn = (color === 'w' ? Math.PI / 2 : -Math.PI / 2) + 0.45;
    return { body: [lathe([...BASE, [0.28, 0.21], [0.26, 0.25], [0, 0.25]]), knightHead().rotateY(turn)] };
  },
  b: () => ({
    body: [
      // каплевидная голова (митра) на воротничке и шарик наверху
      lathe([
        ...BASE, [0.25, 0.21], [0.17, 0.3], [0.12, 0.6], [0.11, 0.66], [0.21, 0.69], [0.22, 0.73], [0.14, 0.75], [0.12, 0.78],
        [0.15, 0.82], [0.18, 0.88], [0.185, 0.94], [0.17, 1.0], [0.13, 1.05], [0.07, 1.09], [0, 1.1],
      ]),
      sphere(0.055, 0, 1.15),
    ],
    // дно паза: диск в плоскости прорези, меньше головы. Сквозь щель видна стенка того же цвета, а не фон.
    detail: [
      new THREE.CylinderGeometry(0.13, 0.13, 0.04, 32)
        .rotateZ(Math.atan2(-0.565, 0.825) + Math.PI / 2) // ось диска по нормали прорези (0.825, -0.565)
        .translate(0.008, 0.924, 0),
    ],
  }),
  q: () => ({
    body: [
      lathe([
        ...BASE, [0.26, 0.21], [0.18, 0.3], [0.13, 0.78], [0.12, 0.84], [0.23, 0.86], [0.24, 0.9], [0.15, 0.92], [0.14, 0.95],
        [0.18, 1.05], [0.24, 1.16], [0.26, 1.19], [0.21, 1.2], [0.16, 1.15], [0, 1.15],
      ]),
      // корона: восемь шипов с шариками по кругу, большой шар в центре и маленький над ним
      ...around(8, 0.225, 1.235, () => new THREE.ConeGeometry(0.035, 0.08, 12)),
      ...around(8, 0.225, 1.29, () => new THREE.SphereGeometry(0.038, 12, 8)),
      sphere(0.1, 0, 1.24),
      sphere(0.045, 0, 1.36),
    ],
  }),
  k: () => ({
    body: [
      lathe([
        ...BASE, [0.27, 0.21], [0.19, 0.3], [0.14, 0.88], [0.13, 0.94], [0.24, 0.96], [0.25, 1.0], [0.16, 1.02], [0.15, 1.05],
        [0.2, 1.13], [0.25, 1.2], [0.25, 1.24], [0.16, 1.26], [0.1, 1.3], [0, 1.31], // плоская корона с невысоким куполом
      ]),
      // объёмный крест: перекладины по x и по z, сверху виден как «+»
      at(new THREE.BoxGeometry(0.07, 0.26, 0.07), 0, 1.43),
      at(new THREE.BoxGeometry(0.21, 0.07, 0.07), 0, 1.46),
      at(new THREE.BoxGeometry(0.07, 0.07, 0.21), 0, 1.46),
    ],
  }),
};

/** Детали в одну геометрию: одна фигура — один-два меша. */
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;

/**
 * Сквозная косая прорезь в голове слона: точки внутри тонкого слоя не рисуются, в глубине щели дно паза того же цвета (detail слона).
 * Слой задан в координатах фигуры: идёт от правого верхнего края головы вниз чуть дальше оси.
 */
for (const m of Object.values(bishopMaterials)) {
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vSlit;\nvoid main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSlit = position / float(${PIECE_SCALE});`); // в координатах профиля, до уменьшения
    shader.fragmentShader = shader.fragmentShader.replace(
      'void main() {',
      `varying vec3 vSlit;
      void main() {
        vec2 p = vSlit.xy - vec2(0.04, 0.97);
        if (abs(dot(p, vec2(0.825, -0.565))) < 0.016 && dot(p, vec2(0.565, 0.825)) > -0.12 && vSlit.y > 0.8) discard;`,
    );
  };
}

// Геометрия общая для одинаковых фигур (у коня своя на цвет: морда к сопернику), поэтому её не освобождаем.
const cache = new Map<string, { body: THREE.BufferGeometry; detail?: THREE.BufferGeometry }>();
function shape(type: PieceType, color: PieceColor) {
  const key = type === 'n' ? type + color : type;
  let g = cache.get(key);
  if (!g) {
    const { body, detail } = builders[type](color);
    const fit = (parts: THREE.BufferGeometry[]) => merge(parts).scale(PIECE_SCALE, PIECE_SCALE, PIECE_SCALE);
    g = { body: fit(body), detail: detail && fit(detail) };
    cache.set(key, g);
  }
  return g;
}

/** Одна фигура: Group с именем-клеткой и userData {type, color}. */
export function createPiece(type: PieceType, color: PieceColor, square: string): THREE.Group {
  const piece = new THREE.Group();
  const g = shape(type, color);
  const body = new THREE.Mesh(g.body, (type === 'b' ? bishopMaterials : pieceMaterials)[color]);
  body.castShadow = true;
  piece.add(body);
  if (g.detail) {
    const detail = new THREE.Mesh(g.detail, pieceMaterials[color]);
    detail.castShadow = true;
    piece.add(detail);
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

const MOVE_SECONDS = 0.3; // подъём, полёт по дуге, опускание
const LIFT = 0.25; // высота дуги на коротком ходу; на длинном выше (ARC_PER_SQUARE)
const ARC_PER_SQUARE = 0.06;
const KNIGHT_LIFT = 0.7; // конь перепрыгивает
const FLY_SECONDS = 0.5; // взятая фигура летит в лоток
const FLY_LIFT = 1.4;

/** Куда положить взятую фигуру: ячейка лотка (tray.ts). null — лотка нет, фигура растворяется на месте. */
export type Drop = (type: PieceType, color: PieceColor) => { position: THREE.Vector3; scale: number; release: () => void } | null;

/** Что нужно знать сцене о ходе; структурно совместимо с MoveResult из game/, но без импорта. */
export interface MoveAnim {
  from: string;
  to: string;
  captured?: { square: string };
  rook?: { from: string; to: string };
  promotion?: PieceType;
}

/** Временные прозрачные копии материалов: взятая фигура растворяется, не задевая общие материалы остальных фигур. */
function fadeable(piece: THREE.Object3D): THREE.Material[] {
  const copies: THREE.Material[] = [];
  piece.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const src = o.material as THREE.Material;
    const copy = src.clone();
    copy.onBeforeCompile = src.onBeforeCompile; // прорезь слона: clone() шейдерную вставку не копирует
    copy.transparent = true;
    o.material = copy;
    o.castShadow = false;
    copies.push(copy);
  });
  return copies;
}

/**
 * Ход: фигура (и ладья при рокировке) поднимается, летит по дуге и опускается; взятая фигура улетает в лоток
 * (или растворяется, если лотка нет).
 * Имена-клетки обновляются в конце: пока фигура в пути, `to` ещё занята снятой фигурой.
 */
export async function animateMove(root: THREE.Group, animator: Animator, m: MoveAnim, drop?: Drop): Promise<void> {
  const leg = (from: string, to: string) => {
    const piece = pieceAt(root, from);
    if (!piece) return null;
    const start = piece.position.clone();
    const end = squareToPosition(to);
    const squares = Math.hypot(end.x - start.x, end.z - start.z) / SQUARE_SIZE;
    const lift = piece.userData.type === 'n' ? KNIGHT_LIFT : LIFT + ARC_PER_SQUARE * squares;
    return { piece, to, start, end, lift };
  };
  const legs = [leg(m.from, m.to), m.rook && leg(m.rook.from, m.rook.to)].filter((l) => !!l);
  if (!legs.length) return;
  const captured = m.captured ? pieceAt(root, m.captured.square) : undefined;
  if (captured) captured.name = ''; // больше не занимает клетку: ходящая фигура переименуется без путаницы
  const target = captured && drop?.(captured.userData.type, captured.userData.color);
  const fading = captured && !target ? fadeable(captured) : [];

  const move = animator.run(MOVE_SECONDS, (k) => {
    for (const l of legs) {
      l.piece.position.set(
        l.start.x + (l.end.x - l.start.x) * k,
        l.start.y + (BOARD_TOP - l.start.y) * k + Math.sin(Math.PI * k) * l.lift, // start.y > BOARD_TOP у брошенной фигуры
        l.start.z + (l.end.z - l.start.z) * k,
      );
    }
    for (const mat of fading) mat.opacity = 1 - k;
  });
  // взятая фигура взлетает, пока ходящая к ней летит, и опускается в свою ячейку лотка, уменьшаясь
  const flight =
    captured && target
      ? (() => {
          const from = captured.position.clone();
          return animator.run(FLY_SECONDS, (k) => {
            captured.position.lerpVectors(from, target.position, k);
            captured.position.y += Math.sin(Math.PI * k) * FLY_LIFT;
            captured.scale.setScalar(1 + (target.scale - 1) * k);
          });
        })()
      : null;
  await Promise.all([move, flight]);

  if (captured) root.remove(captured); // геометрия и материалы общие; в лотке уже стоит такая же фигурка
  target?.release();
  for (const mat of fading) mat.dispose();
  for (const l of legs) l.piece.name = l.to;
  if (m.promotion) promotePiece(root, m.to, m.promotion);
}

/** Что показать на доске при событии: одновременные перелёты фигур и (или) превращение одной из них. Правил шахмат сцена не знает. */
export interface EventAnim {
  moves: Array<{ from: string; to: string }>;
  morph?: { square: string; type: PieceType };
}

const EVENT_SECONDS = 0.5; // перелёты
const MORPH_SECONDS = 0.35; // фигура сжимается, затем новая вырастает

/** Анимация события, около 0,8 с: фигуры меняются местами или прыгают по дуге, замена и превращение — «схлопывание». */
export async function animateEvent(root: THREE.Group, animator: Animator, e: EventAnim): Promise<void> {
  const legs = e.moves
    .map(({ from, to }) => {
      const piece = pieceAt(root, from);
      if (!piece) return null;
      const start = piece.position.clone();
      const end = squareToPosition(to);
      const squares = Math.hypot(end.x - start.x, end.z - start.z) / SQUARE_SIZE;
      const lift = piece.userData.type === 'n' ? KNIGHT_LIFT : LIFT + ARC_PER_SQUARE * squares;
      return { piece, to, start, end, lift };
    })
    .filter((l) => !!l);
  if (legs.length) {
    await animator.run(EVENT_SECONDS, (k) => {
      for (const l of legs) {
        l.piece.position.set(
          l.start.x + (l.end.x - l.start.x) * k,
          BOARD_TOP + Math.sin(Math.PI * k) * l.lift,
          l.start.z + (l.end.z - l.start.z) * k,
        );
      }
    });
    for (const l of legs) l.piece.name = l.to; // переименуем разом: при обмене клетки друг друга занимают
  }
  if (e.morph) {
    const old = pieceAt(root, e.morph.square);
    if (!old) return;
    await animator.run(MORPH_SECONDS, (k) => old.scale.setScalar(1 - 0.95 * k));
    const color: PieceColor = old.userData.color;
    removePiece(root, e.morph.square);
    const fresh = createPiece(e.morph.type, color, e.morph.square);
    fresh.scale.setScalar(0.05);
    root.add(fresh);
    await animator.run(MORPH_SECONDS, (k) => fresh.scale.setScalar(0.05 + 0.95 * k));
    fresh.scale.setScalar(1);
  }
}

function removePiece(root: THREE.Group, square: string): void {
  const piece = pieceAt(root, square);
  if (!piece) return;
  root.remove(piece); // геометрия и материалы общие, освобождать нечего
}

function promotePiece(root: THREE.Group, square: string, type: PieceType): void {
  const old = pieceAt(root, square);
  if (!old) return;
  const color: PieceColor = old.userData.color;
  removePiece(root, square);
  root.add(createPiece(type, color, square));
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
