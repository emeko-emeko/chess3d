import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/game';

const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const QUIET = ['e2e3', 'e7e6', 'd2d3', 'd7d6', 'a2a3', 'a7a6', 'b2b3', 'b7b6', 'h2h3', 'h7h6'];
const play = (g: ReturnType<typeof createGame>, moves: string[]) =>
  moves.map((m) => g.move(m.slice(0, 2), m.slice(2, 4))!);
const chaos = (seed = 5) => {
  const g = createGame(undefined, seeded(seed));
  g.setEvents(true);
  return g;
};
/** Партия, где на 10-м ходу выпал пропуск. */
function skipped() {
  for (let s = 1; s < 500; s++) {
    const g = chaos(s * 7919);
    play(g, QUIET);
    if (g.events()[0]?.event.kind === 'skip') return g;
  }
  throw new Error('пропуск не выпал');
}

describe('партия с событиями', () => {
  it('в обычной партии событий нет, сохранение — PGN', () => {
    const g = createGame(undefined, seeded(1));
    play(g, QUIET);
    expect(g.events()).toEqual([]);
    expect(g.save()).toMatch(/^\[/);
  });

  it('без генератора не разыгрывает', () => {
    const g = createGame(undefined, null);
    g.setEvents(true);
    play(g, QUIET);
    expect(g.events()).toEqual([]);
  });

  it('событие после десятого хода, не раньше', () => {
    const g = chaos();
    play(g, QUIET.slice(0, 9));
    expect(g.events()).toEqual([]);
    const [m] = play(g, QUIET.slice(9));
    const plain = createGame();
    play(plain, QUIET);
    expect(m.event).toEqual(g.events()[0]);
    expect(m.event).toMatchObject({ ply: 10, before: plain.fen() });
    expect(g.fen()).toBe(m.event!.event.fen);
  });

  it('после шаха откладывается до следующего хода', () => {
    const g = chaos();
    play(g, ['d2d4', 'e7e6', 'a2a3', 'a7a6', 'b2b3', 'b7b6', 'g2g3', 'g7g6', 'h2h3', 'f8b4']);
    expect(g.events()).toEqual([]);
    play(g, ['c2c3']);
    expect(g.events()).toHaveLength(1);
    expect(g.events()[0].ply).toBe(11);
  });

  it('загрузка восстанавливает позицию и не разыгрывает заново', () => {
    const a = chaos();
    play(a, QUIET);
    const b = createGame(undefined, seeded(999));
    expect(b.load(a.save())).toBe(true);
    expect([b.fen(), b.history(), b.events(), b.eventsOn()]).toEqual([a.fen(), a.history(), a.events(), true]);
    expect(b.save()).toBe(a.save());
  });

  it('отмена убирает ход вместе с событием', () => {
    const g = chaos();
    play(g, QUIET);
    expect(g.undo()).toMatchObject({ from: 'h7', to: 'h6' });
    expect(g.events()).toEqual([]);
    expect(g.history()).toHaveLength(9);
  });

  it('пропуск хода занимает место в списке', () => {
    const g = skipped();
    expect(g.history()[10]).toBe('—');
    expect(g.turn()).toBe('b');
    expect(g.skipped()).toEqual({ w: 1, b: 0 });
    g.undo();
    expect(g.history()).toHaveLength(9);
    expect(g.skipped()).toEqual({ w: 0, b: 0 });
  });

  it('сдача и контроль времени переживают событие и загрузку', () => {
    const g = chaos();
    g.setTimeControl('180+2');
    play(g, QUIET);
    g.resign('w');
    const b = createGame(undefined, null);
    b.load(g.save());
    expect(b.timeControl()).toBe('180+2');
    expect(b.outcome()).toEqual({ over: true, reason: 'resign', winner: 'b' });
  });

  it('steps: ход, событие, ход', () => {
    const g = chaos();
    play(g, QUIET);
    const next = g.legalMoves(g.turn() === 'w' ? 'e1' : 'e8').length ? null : null;
    void next;
    const steps = g.steps();
    expect(steps.map((s) => s.type).slice(-2)).toEqual(['move', 'event']);
    expect(steps.at(-1)).toMatchObject({ after: g.fen() });
  });

  it('подсветка последнего хода: после события — его клетки', () => {
    const g = chaos();
    play(g, QUIET);
    const ev = g.events()[0].event;
    if (ev.kind !== 'skip') expect(g.lastMove()).not.toEqual({ from: 'h7', to: 'h6' });
    else expect(g.lastMove()).toEqual({ from: 'h7', to: 'h6' });
  });

  it('битая запись не меняет партию', () => {
    const a = chaos();
    play(a, QUIET);
    const broken = JSON.parse(a.save());
    broken.steps.find((s: { event?: { fen: string } }) => s.event).event.fen = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
    const g = createGame();
    for (const bad of ['{', '{"v":1}', JSON.stringify(broken)]) {
      expect(g.load(bad)).toBe(false);
      expect(g.history()).toEqual([]);
    }
  });
});
