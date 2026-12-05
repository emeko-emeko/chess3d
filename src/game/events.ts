import { Chess, isStandardMaterial } from 'chessops/chess';
import { makeBoardFen, makeFen, parseFen } from 'chessops/fen';
import { SquareSet } from 'chessops/squareSet';
import type { Piece, Role, Square } from 'chessops/types';
import { makeSquare, parseSquare, roleToChar, charToRole } from 'chessops/util';
import type { Setup } from 'chessops/setup';
import type { Color } from './game';

export type EventPiece = 'p' | 'n' | 'b' | 'r' | 'q';
export interface Placed {
  square: string;
  piece: EventPiece;
}
/** `fen` — позиция после события. */
export type GameEvent = { fen: string } & (
  | { kind: 'change'; color: Color; square: string; from: EventPiece; to: EventPiece }
  | { kind: 'jump'; color: Color; piece: EventPiece; from: string; to: string }
  | { kind: 'exchange'; color: Color; a: Placed; b: Placed } // a и b — как стояли до обмена
  | { kind: 'promote'; color: Color; square: string }
  | { kind: 'skip'; color: Color } // color — кто пропускает ход
);
export const EVENT_KINDS = ['change', 'jump', 'exchange', 'promote', 'skip'] as const satisfies readonly GameEvent['kind'][];

const PIECES: readonly EventPiece[] = ['p', 'n', 'b', 'r', 'q'];
/** Название, творительный падеж и глаголы по роду фигуры. */
const NAMES: Record<EventPiece, { name: string; tool: string; jumped: string; became: string }> = {
  p: { name: 'Пешка', tool: 'пешкой', jumped: 'прыгнула', became: 'стала' },
  n: { name: 'Конь', tool: 'конём', jumped: 'прыгнул', became: 'стал' },
  b: { name: 'Слон', tool: 'слоном', jumped: 'прыгнул', became: 'стал' },
  r: { name: 'Ладья', tool: 'ладьёй', jumped: 'прыгнула', became: 'стала' },
  q: { name: 'Ферзь', tool: 'ферзём', jumped: 'прыгнул', became: 'стал' },
};
const SIDE = { w: 'белых', b: 'чёрных' } as const;

const colorName = (c: Color) => (c === 'w' ? 'white' : 'black') as 'white' | 'black';
const eventPiece = (role: Role): EventPiece | null => (role === 'king' ? null : (roleToChar(role) as EventPiece));
const role = (p: EventPiece): Role => charToRole(p);

function shuffle<T>(items: T[], rnd: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Допустима ли позиция после события: король и пешки на месте, ни один король не под шахом,
 * партия не окончена, материал возможен в обычной партии (Stockfish аварийно завершается на невозможном: три ладьи при восьми пешках). Права на рокировку остаются только там, где король и ладья стоят на своих клетках.
 */
function finish(before: Setup, after: Setup): string | null {
  let rights = SquareSet.empty();
  for (const rook of before.castlingRights) {
    const piece = after.board.get(rook);
    const color = before.board.get(rook)?.color;
    if (!color || piece?.role !== 'rook' || piece.color !== color) continue;
    // король той же стороны на том же месте, что и до события
    const kings = before.board.pieces(color, 'king');
    if (kings.nonEmpty() && after.board.pieces(color, 'king').equals(kings)) rights = rights.with(rook);
  }
  after.castlingRights = rights;
  after.epSquare = undefined;
  after.halfmoves = 0;
  const pos = Chess.fromSetup(after);
  if (pos.isErr) return null;
  const p = pos.value;
  return p.isCheck() || p.isEnd() || p.isInsufficientMaterial() || !isStandardMaterial(p) ? null : makeFen(p.toSetup());
}

function clone(setup: Setup): Setup {
  return { ...setup, board: setup.board.clone(), castlingRights: setup.castlingRights };
}

/** Фигуры стороны без короля, в случайном порядке. */
function movable(setup: Setup, color: Color, rnd: () => number): Array<{ square: Square; piece: Piece; kind: EventPiece }> {
  const out: Array<{ square: Square; piece: Piece; kind: EventPiece }> = [];
  for (const square of setup.board[colorName(color)]) {
    const piece = setup.board.get(square)!;
    const kind = eventPiece(piece.role);
    if (kind) out.push({ square, piece, kind });
  }
  return shuffle(out, rnd);
}

type Roll = (setup: Setup, color: Color, rnd: () => number) => GameEvent | null;

const rolls: Record<GameEvent['kind'], Roll> = {
  change(setup, color, rnd) {
    for (const { square, piece, kind } of movable(setup, color, rnd)) {
      for (const to of shuffle((['n', 'b', 'r', 'q'] as EventPiece[]).filter((t) => t !== kind), rnd)) {
        const after = clone(setup);
        after.board.set(square, { color: piece.color, role: role(to) });
        const fen = finish(setup, after);
        if (fen) return { kind: 'change', color, square: makeSquare(square), from: kind, to, fen };
      }
    }
    return null;
  },
  jump(setup, color, rnd) {
    const empty = shuffle([...Array(64).keys()].filter((s) => !setup.board.occupied.has(s)), rnd);
    for (const { square, piece, kind } of movable(setup, color, rnd)) {
      for (const to of empty) {
        const after = clone(setup);
        after.board.take(square);
        after.board.set(to, piece);
        const fen = finish(setup, after);
        if (fen) return { kind: 'jump', color, piece: kind, from: makeSquare(square), to: makeSquare(to), fen };
      }
    }
    return null;
  },
  exchange(setup, color, rnd) {
    const mine = movable(setup, color, rnd);
    for (const a of mine) {
      for (const b of mine) {
        if (a.square >= b.square || a.kind === b.kind) continue;
        const after = clone(setup);
        after.board.set(a.square, b.piece);
        after.board.set(b.square, a.piece);
        const fen = finish(setup, after);
        if (fen) {
          return {
            kind: 'exchange', color, fen,
            a: { square: makeSquare(a.square), piece: a.kind }, b: { square: makeSquare(b.square), piece: b.kind },
          };
        }
      }
    }
    return null;
  },
  promote(setup, color, rnd) {
    for (const { square, piece, kind } of movable(setup, color, rnd)) {
      if (kind !== 'p') continue;
      const after = clone(setup);
      after.board.set(square, { color: piece.color, role: 'queen' });
      const fen = finish(setup, after);
      if (fen) return { kind: 'promote', color, square: makeSquare(square), fen };
    }
    return null;
  },
  skip(setup) {
    const color: Color = setup.turn === 'white' ? 'w' : 'b';
    const after = clone(setup);
    after.turn = setup.turn === 'white' ? 'black' : 'white';
    if (setup.turn === 'black') after.fullmoves += 1;
    const fen = finish(setup, after);
    return fen ? { kind: 'skip', color, fen } : null;
  },
};

/**
 * Случайное событие в позиции `fen`. Тип выбирается равновероятно среди тех, для которых есть допустимый вариант;
 * null — подходящего события нет, его откладывают.
 */
export function rollEvent(fen: string, rnd: () => number, kinds: readonly GameEvent['kind'][] = EVENT_KINDS): GameEvent | null {
  const setup = parseFen(fen).unwrap();
  for (const kind of shuffle([...kinds], rnd)) {
    const colors = shuffle<Color>(['w', 'b'], rnd);
    for (const color of kind === 'skip' ? (['w'] as Color[]) : colors) {
      const e = rolls[kind](setup, color, rnd);
      if (e) return e;
    }
  }
  return null;
}

export function eventText(e: GameEvent): string {
  switch (e.kind) {
    case 'change': return `${NAMES[e.from].name} ${SIDE[e.color]} на ${e.square} ${NAMES[e.from].became} ${NAMES[e.to].tool}`;
    case 'jump': return `${NAMES[e.piece].name} ${SIDE[e.color]} ${NAMES[e.piece].jumped} с ${e.from} на ${e.to}`;
    case 'exchange': return `${NAMES[e.a.piece].name} и ${NAMES[e.b.piece].name.toLowerCase()} ${SIDE[e.color]} поменялись местами: ${e.a.square} и ${e.b.square}`;
    case 'promote': return `Пешка ${SIDE[e.color]} на ${e.square} стала ферзём`;
    case 'skip': return `${e.color === 'w' ? 'Белые' : 'Чёрные'} пропускают ход`;
  }
}

/** Клетки события для подсветки; пропуск — null; замена и превращение — одна клетка. */
export function eventSquares(e: GameEvent): { from: string; to: string } | null {
  switch (e.kind) {
    case 'change': case 'promote': return { from: e.square, to: e.square };
    case 'jump': return { from: e.from, to: e.to };
    case 'exchange': return { from: e.a.square, to: e.b.square };
    case 'skip': return null;
  }
}

const isSquare = (v: unknown): v is string => typeof v === 'string' && parseSquare(v) !== undefined;
const isPiece = (v: unknown): v is EventPiece => typeof v === 'string' && (PIECES as readonly string[]).includes(v);
const isColor = (v: unknown): v is Color => v === 'w' || v === 'b';

/** Структурная проверка записи события из сохранения или от сервера; позицию проверяет вызывающий. */
export function isGameEvent(v: unknown): v is GameEvent {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, any>;
  if (typeof e.fen !== 'string' || e.fen.length > 100 || !isColor(e.color)) return false;
  switch (e.kind) {
    case 'change': return isSquare(e.square) && isPiece(e.from) && isPiece(e.to);
    case 'jump': return isPiece(e.piece) && isSquare(e.from) && isSquare(e.to);
    case 'exchange': return [e.a, e.b].every((p) => p && isSquare(p.square) && isPiece(p.piece));
    case 'promote': return isSquare(e.square);
    case 'skip': return true;
    default: return false;
  }
}

/** Описание события применимо к позиции `before` и даёт расстановку из `e.fen` (защита от подмены записи). */
export function eventMatches(before: string, e: GameEvent): boolean {
  const setup = parseFen(before).unwrap();
  const at = (sq: string) => parseSquare(sq)!;
  const b = setup.board;
  switch (e.kind) {
    case 'change': {
      const p = b.get(at(e.square));
      if (!p || roleToChar(p.role) !== e.from || p.color !== colorName(e.color)) return false;
      b.set(at(e.square), { color: p.color, role: role(e.to) });
      break;
    }
    case 'jump': {
      const p = b.get(at(e.from));
      if (!p || roleToChar(p.role) !== e.piece || p.color !== colorName(e.color) || b.get(at(e.to))) return false;
      b.take(at(e.from));
      b.set(at(e.to), p);
      break;
    }
    case 'exchange': {
      const pa = b.get(at(e.a.square));
      const pb = b.get(at(e.b.square));
      if (!pa || !pb || roleToChar(pa.role) !== e.a.piece || roleToChar(pb.role) !== e.b.piece) return false;
      b.set(at(e.a.square), pb);
      b.set(at(e.b.square), pa);
      break;
    }
    case 'promote': {
      const p = b.get(at(e.square));
      if (!p || p.role !== 'pawn' || p.color !== colorName(e.color)) return false;
      b.set(at(e.square), { color: p.color, role: 'queen' });
      break;
    }
    case 'skip':
      if ((setup.turn === 'white' ? 'w' : 'b') !== e.color) return false;
      break;
  }
  return makeBoardFen(b) === e.fen.split(' ')[0];
}
