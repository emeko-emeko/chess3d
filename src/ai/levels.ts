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
