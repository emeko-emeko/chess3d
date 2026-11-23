import { describe, expect, it } from 'vitest';
import { positionToSquare, squareToPosition } from '../src/scene/squares';

describe('positionToSquare', () => {
  it('обратно к squareToPosition для всех 64 клеток', () => {
    for (const f of 'abcdefgh') {
      for (let r = 1; r <= 8; r++) {
        const { x, z } = squareToPosition(`${f}${r}`);
        expect(positionToSquare(x, z)).toBe(`${f}${r}`);
      }
    }
  });
  it('углы клетки принадлежат ей, вне доски null', () => {
    expect(positionToSquare(-3.9, 3.9)).toBe('a1');
    expect(positionToSquare(3.9, -3.9)).toBe('h8');
    expect(positionToSquare(4.1, 0)).toBeNull();
    expect(positionToSquare(0, -4.1)).toBeNull();
  });
});

describe('squareToPosition', () => {
  it('a1 — у белых слева', () => {
    expect(squareToPosition('a1')).toEqual({ x: -3.5, z: 3.5 });
  });
  it('h8 — у чёрных справа', () => {
    expect(squareToPosition('h8')).toEqual({ x: 3.5, z: -3.5 });
  });
  it('неверная клетка бросает ошибку', () => {
    expect(() => squareToPosition('i9')).toThrow();
    expect(() => squareToPosition('a')).toThrow();
  });
});
