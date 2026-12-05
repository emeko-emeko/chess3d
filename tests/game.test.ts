import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/game';

const targets = (g: ReturnType<typeof createGame>, sq: string) =>
  g.legalMoves(sq).map((t) => t.to).sort();

describe('game', () => {
  it('превращение только в ферзя, ладью, слона или коня: король, пешка и мусор отклоняются', () => {
    for (const bad of ['k', 'p', 'x', '', 5, {}]) {
      const g = createGame('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
      expect(g.move('a7', 'a8', bad as never)).toBeNull();
      expect(g.fen()).toBe('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    }
    const g = createGame('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(g.move('a7', 'a8', 'n')).toMatchObject({ promotion: 'n' });
  });

  it('premoveTargets: очередь премувов считает позицию после предыдущих', () => {
    const g = createGame();
    g.move('e2', 'e4'); // ходят чёрные; белые ставят премувы
    const q = [{ from: 'g1', to: 'f3' }];
    expect(g.premoveTargets('g1', q)).toEqual([]); // конь уже ушёл
    expect(g.premoveTargets('f3', q).map((t) => t.to)).toContain('g5');
    expect(g.premoveTargets('f3', [{ from: 'g1', to: 'a5' }])).toEqual([]); // нелегальная очередь
  });

  it('premoveTargets: ходы фигуры не в свою очередь, чужие фигуры и своя очередь не считаются', () => {
    const g = createGame();
    g.move('e2', 'e4'); // теперь ходят чёрные
    expect(g.premoveTargets('g1').map((t) => t.to).sort()).toEqual(['e2', 'f3', 'h3']);
    expect(g.premoveTargets('g8')).toEqual([]);
  });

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

describe('состояние партии', () => {
  const play = (g: ReturnType<typeof createGame>, moves: string[][]) =>
    moves.forEach(([f, t]) => g.move(f, t));

  it('history, undo на один полуход, lastMove после undo', () => {
    const g = createGame();
    play(g, [['e2', 'e4'], ['e7', 'e5']]);
    expect(g.history()).toEqual(['e4', 'e5']);
    expect(g.undo()?.san).toBe('e5');
    expect(g.history()).toEqual(['e4']);
    expect(g.turn()).toBe('b');
    expect(g.lastMove()).toEqual({ from: 'e2', to: 'e4' });
    g.undo();
    expect(g.lastMove()).toBeNull();
    expect(g.undo()).toBeNull();
  });

  it('reset возвращает начальную позицию', () => {
    const g = createGame();
    const start = g.fen();
    play(g, [['e2', 'e4']]);
    g.reset();
    expect(g.fen()).toBe(start);
    expect(g.history()).toEqual([]);
  });

  it('мат: детский мат, победили белые', () => {
    const g = createGame();
    play(g, [['e2', 'e4'], ['e7', 'e5'], ['d1', 'h5'], ['b8', 'c6'], ['f1', 'c4'], ['g8', 'f6'], ['h5', 'f7']]);
    expect(g.outcome()).toEqual({ over: true, reason: 'checkmate', winner: 'w' });
  });

  it('пат и недостаток материала', () => {
    expect(createGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').outcome()).toEqual({ over: true, reason: 'stalemate' });
    expect(createGame('8/8/4k3/8/8/4K3/8/8 w - - 0 1').outcome()).toMatchObject({ reason: 'insufficient' });
    expect(createGame().outcome()).toEqual({ over: false });
  });

  it('повтор позиции трижды', () => {
    const g = createGame();
    for (let i = 0; i < 2; i++) play(g, [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']]);
    expect(g.outcome()).toMatchObject({ over: true, reason: 'repetition' });
  });

  it('captured по цвету взявшего', () => {
    const g = createGame();
    play(g, [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5'], ['d8', 'd5']]);
    expect(g.captured()).toEqual({ w: ['p'], b: ['p'] });
  });

  it('save/load: партия восстанавливается, битая запись не ломает позицию', () => {
    const g = createGame();
    play(g, [['e2', 'e4'], ['e7', 'e5']]);
    const saved = g.save();
    const h = createGame();
    expect(h.load(saved)).toBe(true);
    expect(h.fen()).toBe(g.fen());
    expect(h.history()).toEqual(['e4', 'e5']);
    expect(h.load('1. zz9 мусор')).toBe(false);
    expect(h.fen()).toBe(g.fen());
  });
});
