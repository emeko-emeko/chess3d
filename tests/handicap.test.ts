import { describe, expect, it } from 'vitest';
import { checkFen, createGame } from '../src/game/game';
import { handicapFen } from '../src/game/handicap';

describe('handicapFen', () => {
  it('белые без ферзя', () => {
    expect(handicapFen({ color: 'w', piece: 'q' })).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1');
  });
  it('чёрные без ладьи: нет длинной рокировки чёрных', () => {
    expect(handicapFen({ color: 'b', piece: 'r' })).toBe('1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQk - 0 1');
  });
  it('все позиции допустимы и ходят белые', () => {
    for (const color of ['w', 'b'] as const)
      for (const piece of ['n', 'r', 'q'] as const) {
        const fen = handicapFen({ color, piece });
        expect(checkFen(fen)).toBeNull();
        const g = createGame(fen);
        expect(g.turn()).toBe('w');
        expect(g.legalMoves('e2').length).toBeGreaterThan(0);
      }
  });

  it('партия с форой переживает сохранение и загрузку, вместе с форой по времени', () => {
    const g = createGame();
    g.reset(handicapFen({ color: 'b', piece: 'q' }));
    g.setTimeControl('180+2');
    g.setTimeOdds('b', 60);
    g.move('e2', 'e4');
    const copy = createGame();
    expect(copy.load(g.save())).toBe(true);
    expect(copy.fen()).toBe(g.fen());
    expect(copy.timeOdds()).toEqual({ w: 0, b: 60000 });
  });
});
