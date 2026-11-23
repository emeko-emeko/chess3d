import type { Color } from './game';

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** Перевес материала по взятым фигурам (`captured[цвет]` — что взял этот цвет): >0 белые впереди, <0 чёрные. */
export function materialBalance(captured: Record<Color, string[]>): number {
  const sum = (types: string[]) => types.reduce((s, t) => s + (VALUE[t] ?? 0), 0);
  return sum(captured.w) - sum(captured.b);
}
