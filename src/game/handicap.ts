import type { Color } from './game';

export type OddsPiece = 'n' | 'r' | 'q';

/** Фора: сторона `color` начинает без фигуры (ферзевый конь или ладья, ферзь). */
export interface PieceOdds {
  color: Color;
  piece: OddsPiece;
}

const BACK = 'rnbqkbnr';
const SLOT: Record<OddsPiece, number> = { r: 0, n: 1, q: 3 };

/** Начальная позиция без одной фигуры стороны; без ферзевой ладьи теряется и право на длинную рокировку. */
export function handicapFen({ color, piece }: PieceOdds): string {
  const cells = [...BACK];
  cells[SLOT[piece]] = '1';
  const rank = (color === 'w' ? cells.join('').toUpperCase() : cells.join(''));
  const white = color === 'w' ? rank : 'RNBQKBNR';
  const black = color === 'b' ? rank : 'rnbqkbnr';
  let castling = 'KQkq';
  if (piece === 'r') castling = castling.replace(color === 'w' ? 'Q' : 'q', '');
  return `${black}/pppppppp/8/8/8/8/PPPPPPPP/${white} w ${castling} - 0 1`;
}
