import type { Color } from './game';

/** Контроль времени в мс: запас на партию и добавка за каждый свой ход. */
export interface TimeControl {
  base: number;
  inc: number;
}

/** Разрешённые варианты, "секунды+добавка"; подписи в `ui/setup.ts`. Здесь, чтобы список знал и сервер. */
export const TIME_IDS = ['none', '60+0', '180+2', '300+0', '600+0', '900+10'] as const;
export type TimeId = (typeof TIME_IDS)[number];

/** Формат тега PGN TimeControl, "180+2" (секунды + добавка); всё прочее — без лимита. */
export function parseTimeControl(id: string | null): TimeControl | null {
  const m = /^(\d+)\+(\d+)$/.exec(id ?? '');
  return m && Number(m[1]) > 0 ? { base: Number(m[1]) * 1000, inc: Number(m[2]) * 1000 } : null;
}

/** Остаток времени сторон; `plies` — сколько полуходов сделано (первый ход белых). */
export function remaining(
  tc: TimeControl,
  spent: Record<Color, number>,
  plies: number,
  odds: Record<Color, number> = { w: 0, b: 0 }, // фора по времени: дополнительные мс стороне
  skipped: Record<Color, number> = { w: 0, b: 0 }, // пропущенные из-за события ходы: добавка за них не начисляется
): Record<Color, number> {
  const left = (c: Color, moves: number) => Math.max(0, tc.base + odds[c] + tc.inc * (moves - skipped[c]) - spent[c]);
  return { w: left('w', Math.ceil(plies / 2)), b: left('b', Math.floor(plies / 2)) };
}

/** Часы партии: сколько каждая сторона уже думала. Остаток на контроле времени считает `remaining`. */
export function createClock(now: () => number = () => performance.now()) {
  let spent: Record<Color, number> = { w: 0, b: 0 };
  let running: Color | null = null;
  let since = 0;

  const settle = () => {
    if (running) spent[running] += now() - since;
    since = now();
  };

  return {
    /** Чьи часы идут; null — стоят (конец партии). Повторный вызов с той же стороной ничего не сбивает. */
    run(side: Color | null) {
      if (side === running) return;
      settle();
      running = side;
    },
    /** Часы встают; `from` — время из сохранённой партии. */
    reset(from: Record<Color, number> = { w: 0, b: 0 }) {
      spent = { ...from };
      running = null;
    },
    /** Потраченное время в мс, с учётом идущего хода. */
    read(): Record<Color, number> {
      const s = { ...spent };
      if (running) s[running] += now() - since;
      return s;
    },
  };
}

/** 0:07, 12:45, 1:02:03 */
export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Обратный отсчёт: 3:00, а меньше 10 секунд — с десятыми (0:09.4). */
export function formatRemaining(ms: number): string {
  if (ms >= 10000) return formatClock(Math.ceil(ms / 1000) * 1000);
  return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`;
}
