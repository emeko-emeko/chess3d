export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceColor = 'w' | 'b';
export interface PlacedPiece {
  square: string;
  type: PieceType;
  color: PieceColor;
}

/** Расстановка из первого поля FEN. Легальность позиции не проверяет: это дело game/. */
export function parseFen(fen: string): PlacedPiece[] {
  const rows = fen.split(' ')[0].split('/');
  if (rows.length !== 8) throw new Error(`Неверный FEN: ${fen}`);
  const pieces: PlacedPiece[] = [];
  rows.forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (/[1-8]/.test(ch)) {
        file += Number(ch);
      } else if (/[pnbrqk]/i.test(ch) && file < 8) {
        pieces.push({
          square: `${'abcdefgh'[file]}${8 - i}`,
          type: ch.toLowerCase() as PieceType,
          color: ch === ch.toLowerCase() ? 'b' : 'w',
        });
        file++;
      } else {
        throw new Error(`Неверный FEN: ${fen}`);
      }
    }
    if (file !== 8) throw new Error(`Неверный FEN: ${fen}`);
  });
  return pieces;
}
