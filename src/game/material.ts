import type { Color } from './game';

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** Перевес материала по взятым фигурам (`captured[цвет]` — что взял этот цвет): >0 белые впереди, <0 чёрные. */
export function materialBalance(captured: Record<Color, string[]>): number {
  const sum = (types: string[]) => types.reduce((s, t) => s + (VALUE[t] ?? 0), 0);
  return sum(captured.w) - sum(captured.b);
}

/** Перевес по фигурам на доске (в режиме событий взятые фигуры уже не показывают силу): >0 белые впереди. */
export function boardBalance(fen: string): number {
  let sum = 0;
  for (const ch of fen.split(' ')[0]) {
    const v = VALUE[ch.toLowerCase()];
    if (v) sum += ch === ch.toLowerCase() ? -v : v;
  }
  return sum;
}
