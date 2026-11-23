/** Компьютер принимает ничью, если позиция для него не лучше равной и партия уже не дебют. */
export const DRAW_ACCEPT_CP = 0; // сотые пешки с точки зрения компьютера
export const DRAW_MIN_PLIES = 20; // 10 ходов каждой стороны

export const acceptsDraw = (engineScore: number, plies: number) =>
  plies >= DRAW_MIN_PLIES && engineScore <= DRAW_ACCEPT_CP;
