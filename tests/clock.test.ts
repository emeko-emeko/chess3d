import { describe, expect, it } from 'vitest';
import { createClock, formatClock } from '../src/game/clock';

describe('часы партии', () => {
  it('время идёт только у той стороны, чей ход, и стоит после конца', () => {
    let t = 0;
    const clock = createClock(() => t);
    clock.run('w');
    t = 5000;
    clock.run('b');
    t = 8000;
    expect(clock.read()).toEqual({ w: 5000, b: 3000 });
    clock.run('b'); // тот же ход: отсчёт не сбивается
    t = 9000;
    clock.run(null);
    t = 60000;
    expect(clock.read()).toEqual({ w: 5000, b: 4000 });
    clock.reset();
    expect(clock.read()).toEqual({ w: 0, b: 0 });
  });

  it('формат минут и часов', () => {
    expect(formatClock(7000)).toBe('0:07');
    expect(formatClock(765000)).toBe('12:45');
    expect(formatClock(3723000)).toBe('1:02:03');
  });
});
