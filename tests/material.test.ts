import { describe, expect, it } from 'vitest';
import { materialBalance } from '../src/game/material';

describe('materialBalance', () => {
  it('поровну → 0', () => {
    expect(materialBalance({ w: [], b: [] })).toBe(0);
    expect(materialBalance({ w: ['p', 'n'], b: ['b', 'p'] })).toBe(0);
  });
  it('считает по стоимости: >0 белые впереди, <0 чёрные', () => {
    expect(materialBalance({ w: ['q'], b: ['r'] })).toBe(4);
    expect(materialBalance({ w: ['p'], b: ['n', 'n'] })).toBe(-5);
  });
});
