import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/game';
import {
  analyseGame, formatScore, MATE_SCORE, markMove, reviewPositions, winChance, type Evaluation,
} from '../src/game/review';

/** PGN партии из ходов "e2e4". */
function pgnOf(...moves: string[]) {
  const g = createGame();
  for (const m of moves) if (!g.move(m.slice(0, 2), m.slice(2, 4))) throw new Error(m);
  return g.save();
}

/** Детский мат: 7 полуходов, побеждают белые. */
const MATE = pgnOf('e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7');

describe('позиции разбора', () => {
  it('начальная позиция и по одной после каждого хода', () => {
    const p = reviewPositions(MATE);
    expect(p).toHaveLength(8);
    expect(p[0].move).toBeNull();
    expect(p[1].move).toMatchObject({ from: 'e2', to: 'e4', san: 'e4', color: 'w' });
    expect(p[7].move?.san).toBe('Qxf7#');
  });

  it('взятые фигуры считаются на каждую позицию отдельно', () => {
    const p = reviewPositions(MATE);
    expect(p[6].captured).toEqual({ w: [], b: [] });
    expect(p[7].captured).toEqual({ w: ['p'], b: [] });
  });

  it('пустая партия — одна позиция', () => {
    expect(reviewPositions(createGame().save())).toHaveLength(1);
  });
});

describe('оценка и пометки', () => {
  const ev = (score: number, from = 'a2', to = 'a3'): Evaluation => ({ score, best: { from, to } });
  const move = { from: 'e2', to: 'e4', color: 'w' as const };

  it('шансы: равенство 50, перевес белых больше, мат у края', () => {
    expect(winChance(0)).toBe(50);
    expect(winChance(100)).toBeGreaterThan(55);
    expect(winChance(-100)).toBeLessThan(45);
    expect(winChance(MATE_SCORE)).toBeGreaterThan(99.9);
  });

  it('пометка зависит от потерянных шансов ходившего', () => {
    expect(markMove(ev(0), ev(-30), move)).toBeNull();
    expect(markMove(ev(0), ev(-70), move)).toBe('?!');
    expect(markMove(ev(0), ev(-130), move)).toBe('?');
    expect(markMove(ev(0), ev(-300), move)).toBe('??');
  });

  it('для чёрных потеря — рост оценки', () => {
    const black = { ...move, color: 'b' as const };
    expect(markMove(ev(0), ev(300), black)).toBe('??');
    expect(markMove(ev(0), ev(-300), black)).toBeNull();
  });

  it('ход, который советовал движок, пометки не получает', () => {
    expect(markMove(ev(0, 'e2', 'e4'), ev(-300), move)).toBeNull();
  });

  it('другое превращение — уже не лучший ход', () => {
    const before: Evaluation = { score: 900, best: { from: 'e7', to: 'e8', promotion: 'q' } };
    expect(markMove(before, ev(0), { from: 'e7', to: 'e8', color: 'w', promotion: 'n' })).toBe('??');
  });

  it('подпись оценки', () => {
    expect(formatScore(0)).toBe('0.0');
    expect(formatScore(135)).toBe('+1.4');
    expect(formatScore(-250)).toBe('−2.5');
    expect(formatScore(MATE_SCORE)).toBe('+мат');
    expect(formatScore(-MATE_SCORE)).toBe('−мат');
  });
});

describe('расчёт партии', () => {
  /** Движок-заглушка: оценка +20 для стороны, чей ход. */
  const engine = (seen: string[]) => async (fen: string) => {
    seen.push(fen);
    return { score: 20, best: { from: 'a2', to: 'a3' } };
  };
  const run = async (pgn: string, outcome: Parameters<typeof analyseGame>[1]) => {
    const seen: string[] = [];
    const got: Evaluation[] = [];
    await analyseGame(reviewPositions(pgn), outcome, engine(seen), (i, e) => (got[i] = e), () => true);
    return { seen, got };
  };

  it('оценка переводится в сторону белых, мат считается без движка', async () => {
    const { seen, got } = await run(MATE, { over: true, reason: 'checkmate', winner: 'w' });
    expect(seen).toHaveLength(7);
    expect(got[0].score).toBe(20); // ход белых
    expect(got[1].score).toBe(-20); // ход чёрных
    expect(got[7]).toEqual({ score: MATE_SCORE, best: null });
  });

  it('ничья по правилам — последняя позиция равна нулю', async () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const { got } = await run(pgnOf(...shuffle, ...shuffle), { over: true, reason: 'repetition' });
    expect(got.at(-1)).toEqual({ score: 0, best: null });
  });

  it('после сдачи последняя позиция считается движком', async () => {
    const { seen } = await run(pgnOf('e2e4'), { over: true, reason: 'resign', winner: 'w' });
    expect(seen).toHaveLength(2);
  });

  it('закрытие разбора останавливает расчёт', async () => {
    const got: Evaluation[] = [];
    let open = true;
    await analyseGame(reviewPositions(MATE), { over: false }, engine([]), (i, e) => {
      got[i] = e;
      if (i === 1) open = false;
    }, () => open);
    expect(got).toHaveLength(2);
  });

  it('отменённый движком расчёт останавливает разбор', async () => {
    const got: Evaluation[] = [];
    await analyseGame(reviewPositions(MATE), { over: false }, async () => null, (i, e) => (got[i] = e), () => true);
    expect(got).toHaveLength(0);
  });
});

describe('разбор партии с событиями', () => {
  const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  it('событие — отдельная позиция без хода', () => {
    const g = createGame(undefined, seeded(5));
    g.setEvents(true);
    for (const m of ['e2e3', 'e7e6', 'd2d3', 'd7d6', 'a2a3', 'a7a6', 'b2b3', 'b7b6', 'h2h3', 'h7h6']) g.move(m.slice(0, 2), m.slice(2, 4));
    const e = g.events()[0].event;
    const p = reviewPositions(g.save());
    const skip = e.kind === 'skip' ? 1 : 0;
    expect(p).toHaveLength(12);
    expect(p[11]).toMatchObject({ move: null, fen: e.fen, event: e, ply: 10 + skip });
    expect(p[10]).toMatchObject({ ply: 10 });
    expect(p[10].move).not.toBeNull();
  });
});
