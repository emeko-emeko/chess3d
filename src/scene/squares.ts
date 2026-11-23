export const SQUARE_SIZE = 1;
export const BOARD_TOP = 0.1; // верх клеток (board.ts: высота 0.2, центр y=0)

/** Обратное к squareToPosition: точка на плоскости доски -> клетка, вне доски null. */
export function positionToSquare(x: number, z: number): string | null {
  const file = Math.floor(x / SQUARE_SIZE + 4);
  const rank = Math.floor(4 - z / SQUARE_SIZE);
  if (!(file >= 0 && file < 8 && rank >= 0 && rank < 8)) return null;
  return `${'abcdefgh'[file]}${rank + 1}`;
}

/** Клетка ("a1".."h8") -> центр в мировых координатах. Доска центрирована в (0,0), белые у +z. */
export function squareToPosition(square: string): { x: number; z: number } {
  const file = square.charCodeAt(0) - 97; // a..h -> 0..7
  const rank = Number(square[1]) - 1; // 1..8 -> 0..7
  if (square.length !== 2 || !(file >= 0 && file < 8) || !(rank >= 0 && rank < 8)) {
    throw new Error(`Неверная клетка: ${square}`);
  }
  return { x: (file - 3.5) * SQUARE_SIZE, z: (3.5 - rank) * SQUARE_SIZE };
}
