import { describe, expect, it } from 'vitest';
import { createClock, formatClock, formatRemaining, parseTimeControl, remaining } from '../src/game/clock';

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

describe('контроль времени', () => {
  it('разбирает "секунды+добавка", мусор и "none" → без лимита', () => {
    expect(parseTimeControl('180+2')).toEqual({ base: 180000, inc: 2000 });
    for (const bad of ['none', '', 'abc', '3', '-1+0', '0+0', null]) expect(parseTimeControl(bad)).toBeNull();
  });

  it('остаток: база плюс добавка за свои ходы минус потраченное, не ниже нуля', () => {
    const tc = { base: 60000, inc: 2000 };
    expect(remaining(tc, { w: 10000, b: 5000 }, 3)).toEqual({ w: 54000, b: 57000 });
    expect(remaining(tc, { w: 99000, b: 0 }, 0)).toEqual({ w: 0, b: 60000 });
  });

  it('обратный отсчёт: секунды вверх, меньше 10 с — десятые', () => {
    expect(formatRemaining(180000)).toBe('3:00');
    expect(formatRemaining(59001)).toBe('1:00');
    expect(formatRemaining(10000)).toBe('0:10');
    expect(formatRemaining(9999)).toBe('0:09.9');
    expect(formatRemaining(0)).toBe('0:00.0');
  });

  it('восстановление потраченного времени', () => {
    let t = 0;
    const clock = createClock(() => t);
    clock.reset({ w: 4000, b: 1000 });
    clock.run('b');
    t = 500;
    expect(clock.read()).toEqual({ w: 4000, b: 1500 });
  });

  it('добавка не начисляется за пропущенные ходы', () => {
    expect(remaining({ base: 1000, inc: 100 }, { w: 0, b: 0 }, 11, { w: 0, b: 0 }, { w: 1, b: 0 })).toEqual({ w: 1500, b: 1500 });
  });
});
