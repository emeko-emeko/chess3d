import type { Color } from './game';

/**
 * Часы партии без контроля времени: сколько каждая сторона уже думала.
 * shortcut: время живёт только в памяти вкладки и обнуляется при перезагрузке; хранить вместе с партией, если понадобится.
 */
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
    reset() {
      spent = { w: 0, b: 0 };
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
