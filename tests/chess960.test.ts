import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { describe, expect, it } from 'vitest';
import { backRank960, fen960, POSITIONS_960 } from '../src/game/chess960';

describe('chess960', () => {
  it('номер 518 — обычная расстановка', () => {
    expect(backRank960(518)).toBe('RNBQKBNR');
  });

  it('все 960 расстановок разные и правильные: король между ладьями, слоны на полях разного цвета', () => {
    const seen = new Set<string>();
    for (let n = 0; n < POSITIONS_960; n++) {
      const r = backRank960(n);
      seen.add(r);
      expect([...r].sort().join('')).toBe('BBKNNQRR');
      expect(r.indexOf('R')).toBeLessThan(r.indexOf('K'));
      expect(r.lastIndexOf('R')).toBeGreaterThan(r.indexOf('K'));
      expect(r.indexOf('B') % 2).not.toBe(r.lastIndexOf('B') % 2);
      expect(Chess.fromSetup(parseFen(fen960(n)).unwrap()).isOk).toBe(true);
    }
    expect(seen.size).toBe(960);
  });

  it('вне диапазона — ошибка', () => {
    expect(() => backRank960(960)).toThrow(RangeError);
    expect(() => backRank960(-1)).toThrow(RangeError);
  });
});
