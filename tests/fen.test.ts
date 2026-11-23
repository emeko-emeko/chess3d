import { describe, expect, it } from 'vitest';
import { parseFen } from '../src/scene/fen';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('parseFen', () => {
  it('начальная позиция: 32 фигуры, углы и короли на местах', () => {
    const p = parseFen(START);
    expect(p).toHaveLength(32);
    expect(p).toContainEqual({ square: 'a1', type: 'r', color: 'w' });
    expect(p).toContainEqual({ square: 'e1', type: 'k', color: 'w' });
    expect(p).toContainEqual({ square: 'e8', type: 'k', color: 'b' });
    expect(p).toContainEqual({ square: 'h7', type: 'p', color: 'b' });
  });
  it('пустая доска', () => {
    expect(parseFen('8/8/8/8/8/8/8/8')).toEqual([]);
  });
  it('ошибки: мало рядов, длинный ряд, короткий ряд, неизвестный символ', () => {
    expect(() => parseFen('8/8')).toThrow();
    expect(() => parseFen('9/8/8/8/8/8/8/8')).toThrow();
    expect(() => parseFen('7/8/8/8/8/8/8/8')).toThrow();
    expect(() => parseFen('x7/8/8/8/8/8/8/8')).toThrow();
  });
});
