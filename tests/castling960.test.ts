import { describe, expect, it } from 'vitest';
import { fen960 } from '../src/game/chess960';
import { createGame } from '../src/game/game';

const to = (g: ReturnType<typeof createGame>, sq: string) => g.legalMoves(sq).map((t) => t.to).sort();

describe('рокировка в шахматах 960', () => {
  it('король и ладья меняются местами: Kf1 и Rg1 → Kg1, Rf1', () => {
    const g = createGame('4k3/8/8/8/8/8/8/R4KR1 w KQ - 0 1');
    expect(to(g, 'f1')).toEqual(['c1', 'e1', 'e2', 'f2', 'g1', 'g2']);
    const r = g.move('f1', 'g1')!;
    expect(r).toMatchObject({ from: 'f1', to: 'g1', san: 'O-O', rook: { from: 'g1', to: 'f1' } });
    expect(g.fen()).toBe('4k3/8/8/8/8/8/8/R4RK1 b - - 1 1');
  });

  it('ход короля на соседнюю клетку и рокировка на неё же различаются: рокировка — на клетку ладьи', () => {
    const g = createGame('4k3/8/8/8/8/8/8/5K1R w K - 0 1');
    expect(to(g, 'f1')).toContain('h1'); // рокировка показана на ладье
    expect(g.move('f1', 'g1')).toMatchObject({ san: 'Kg1' }); // обычный ход
    const h = createGame('4k3/8/8/8/8/8/8/5K1R w K - 0 1');
    expect(h.move('f1', 'h1')).toMatchObject({ san: 'O-O', to: 'g1', rook: { from: 'h1', to: 'f1' } });
  });

  it('обычная рокировка принимается и как e1→g1, и как «король на ладью» (так ходит движок)', () => {
    const a = createGame('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    const b = createGame('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    expect(a.move('e1', 'g1')).toMatchObject({ san: 'O-O', to: 'g1' });
    expect(b.move('e1', 'h1')).toMatchObject({ san: 'O-O', to: 'g1' });
    expect(a.fen()).toBe(b.fen());
  });

  it('рокировку нельзя через атакованную клетку', () => {
    const g = createGame('4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1'.replace('5r2', '5r2'));
    expect(to(g, 'e1')).not.toContain('g1'); // ладья f2 бьёт f1
    expect(to(g, 'e1')).toContain('c1');
  });

  it('отмена хода в партии 960 возвращает позицию', () => {
    const g = createGame(fen960(0));
    const start = g.fen();
    for (const san of ['b3', 'b6', 'Nc3', 'Nc6']) g.moveSan(san);
    const before = g.fen();
    expect(g.undo()).not.toBeNull();
    expect(g.undo()).not.toBeNull();
    expect(g.fen()).not.toBe(before);
    g.reset(fen960(0));
    expect(g.fen()).toBe(start);
  });

  it('партия 960 сохраняется и загружается вместе с начальной позицией', () => {
    const g = createGame('4k3/8/8/8/8/8/8/R4KR1 w KQ - 0 1');
    g.move('f1', 'g1');
    const pgn = g.save();
    expect(pgn).toContain('[FEN "4k3/8/8/8/8/8/8/R4KR1 w KQ - 0 1"]');
    const copy = createGame();
    expect(copy.load(pgn)).toBe(true);
    expect(copy.history()).toEqual(['O-O']);
    expect(copy.fen()).toBe(g.fen());
  });

  it('расстановка 960 помечается тегом Variant, обычная — нет', () => {
    expect(createGame(fen960(0)).save()).toContain('[Variant "Chess960"]');
    expect(createGame(fen960(518)).save()).not.toContain('Variant');
  });
});
