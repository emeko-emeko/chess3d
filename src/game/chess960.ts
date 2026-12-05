/** Число расстановок шахмат 960. Номер 518 — обычные шахматы. */
export const POSITIONS_960 = 960;

const KNIGHTS: Array<[number, number]> = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];

/** Расстановка фигур первой горизонтали по номеру 0..959 (схема Шарнагля), например "RNBQKBNR" для 518. */
export function backRank960(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= POSITIONS_960) throw new RangeError(`Номер расстановки 0..959, получено ${n}`);
  const rank: string[] = Array(8).fill('');
  rank[[1, 3, 5, 7][n % 4]] = 'B'; // слон на светлом поле
  n = Math.floor(n / 4);
  rank[[0, 2, 4, 6][n % 4]] = 'B'; // слон на тёмном поле
  n = Math.floor(n / 4);
  const free = () => rank.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
  rank[free()[n % 6]] = 'Q';
  n = Math.floor(n / 6);
  const spots = free(); // индексы коней считаются по списку до их расстановки
  for (const k of KNIGHTS[n]) rank[spots[k]] = 'N';
  const left = free();
  rank[left[0]] = 'R';
  rank[left[1]] = 'K';
  rank[left[2]] = 'R';
  return rank.join('');
}

/** FEN начальной позиции 960 с этим номером. */
export function fen960(n: number): string {
  const white = backRank960(n);
  return `${white.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${white} w KQkq - 0 1`;
}

/** Случайный номер расстановки. */
export const random960 = (rnd: () => number = Math.random) => Math.floor(rnd() * POSITIONS_960);
