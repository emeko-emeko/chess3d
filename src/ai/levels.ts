/** Уровни сложности: `Skill Level` Stockfish (0–20) и время на ход. */
export const LEVELS = [
  { name: 'Новичок', skill: 0, movetime: 150 },
  { name: 'Любитель', skill: 5, movetime: 300 },
  { name: 'Средний', skill: 10, movetime: 600 },
  { name: 'Сильный', skill: 15, movetime: 1000 },
  { name: 'Максимум', skill: 20, movetime: 1500 },
] as const;

export type Level = (typeof LEVELS)[number];
export const DEFAULT_LEVEL = 2; // индекс в LEVELS

/** Партия на время: не больше 1/30 остатка на ход, чтобы компьютер не проигрывал по часам. */
export const movetimeFor = (movetime: number, remainingMs: number) =>
  Math.max(50, Math.min(movetime, Math.floor(remainingMs / 30)));
