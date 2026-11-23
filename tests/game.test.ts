import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/game';

const targets = (g: ReturnType<typeof createGame>, sq: string) =>
  g.legalMoves(sq).map((t) => t.to).sort();

describe('game', () => {
  it('легальные ходы пешки и коня из начальной позиции', () => {
    const g = createGame();
    expect(targets(g, 'e2')).toEqual(['e3', 'e4']);
    expect(targets(g, 'g1')).toEqual(['f3', 'h3']);
    expect(targets(g, 'e1')).toEqual([]);
  });

  it('pieceAt: фигура клетки или null', () => {
    const g = createGame();
    expect(g.pieceAt('e1')).toMatchObject({ type: 'k', color: 'w' });
    expect(g.pieceAt('e4')).toBeNull();
  });

  it('ход меняет очередь и запоминает последний ход', () => {
    const g = createGame();
    expect(g.move('e2', 'e4')?.san).toBe('e4');
    expect(g.turn()).toBe('b');
    expect(g.lastMove()).toEqual({ from: 'e2', to: 'e4' });
  });

  it('нелегальный ход возвращает null и не меняет позицию', () => {
    const g = createGame();
    const fen = g.fen();
    expect(g.move('e2', 'e5')).toBeNull();
    expect(g.fen()).toBe(fen);
    expect(g.lastMove()).toBeNull();
  });

  it('взятие: снятая фигура на клетке назначения', () => {
    const g = createGame('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1');
    expect(g.legalMoves('e4').find((t) => t.to === 'd5')?.capture).toBe(true);
    const r = g.move('e4', 'd5');
    expect(r?.captured).toEqual({ square: 'd5', type: 'p' });
  });

  it('en passant: снятая пешка не на клетке назначения', () => {
    const g = createGame('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    const r = g.move('e5', 'd6');
    expect(r?.to).toBe('d6');
    expect(r?.captured).toEqual({ square: 'd5', type: 'p' });
  });

  it('рокировка: ход ладьи в обе стороны, обоими цветами', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const g = createGame(fen);
    expect(g.move('e1', 'g1')?.rook).toEqual({ from: 'h1', to: 'f1' });
    expect(g.move('e8', 'c8')?.rook).toEqual({ from: 'a8', to: 'd8' });
    expect(createGame(fen).move('e1', 'c1')?.rook).toEqual({ from: 'a1', to: 'd1' });
  });

  it('превращение: одна цель, ход без фигуры отклоняется', () => {
    const g = createGame('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(g.legalMoves('a7')).toEqual([{ to: 'a8', capture: false, promotion: true }]);
    expect(g.move('a7', 'a8')).toBeNull();
    expect(g.move('a7', 'a8', 'n')?.promotion).toBe('n');
  });

  it('шах: клетка короля под шахом, иначе null', () => {
    const g = createGame();
    expect(g.checkSquare()).toBeNull();
    for (const [f, t] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) g.move(f, t);
    expect(g.checkSquare()).toBe('e1');
  });
});
