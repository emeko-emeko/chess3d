import { describe, expect, it } from 'vitest';
import { EVENT_KINDS, eventSquares, eventText, isGameEvent, rollEvent } from '../src/game/events';
import { checkFen, createGame, positionStatus } from '../src/game/game';

const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const MID = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5';

describe('розыгрыш события', () => {
  it.each(EVENT_KINDS)('%s: допустимая неоконченная позиция без шаха', (kind) => {
    for (let s = 1; s <= 100; s++) {
      const e = rollEvent(MID, seeded(s * 7919), [kind])!;
      expect(e.kind).toBe(kind);
      expect(checkFen(e.fen)).toBeNull(); // короли, пешки на крайних горизонталях, шах стороне без хода, материал как в настоящей партии
      const g = createGame(e.fen);
      expect(g.checkSquare()).toBeNull(); // и ходящему шаха нет
      expect(g.outcome().over).toBe(false);
      expect(positionStatus(e.fen).insufficient).toBe(false);
      expect(e.fen.split(' ').slice(3, 5)).toEqual(['-', '0']);
      expect(isGameEvent(e)).toBe(true);
      if (e.kind === 'change') {
        expect('nbrq').toContain(e.to);
        expect(e.to).not.toBe(e.from);
      }
      if (e.kind === 'exchange') expect(e.a.piece).not.toBe(e.b.piece);
    }
  });

  it('пропуск хода передаёт очередь', () => {
    const e = rollEvent(MID, seeded(1), ['skip'])!;
    expect(e).toMatchObject({ kind: 'skip', color: 'w' });
    expect(e.fen.split(' ')[1]).toBe('b');
  });

  it('право на рокировку снимается, когда ладья ушла', () => {
    const e = rollEvent('4k3/8/8/8/8/8/8/4K2R w K - 0 1', seeded(3), ['jump'])!;
    expect(e.fen.split(' ')[2]).toBe('-');
  });

  it('нет допустимого варианта — null', () => {
    expect(rollEvent('4k3/8/8/8/8/8/8/4K3 w - - 0 1', seeded(1))).toBeNull();
    expect(rollEvent('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1', seeded(1), ['skip'])).toBeNull();
  });

  it('тексты и клетки', () => {
    const jump = { kind: 'jump', color: 'b', piece: 'r', from: 'a8', to: 'd5', fen: MID } as const;
    expect(eventText({ kind: 'change', color: 'w', square: 'f3', from: 'n', to: 'r', fen: MID })).toBe('Конь белых на f3 стал ладьёй');
    expect(eventText({ kind: 'change', color: 'b', square: 'a7', from: 'r', to: 'q', fen: MID })).toBe('Ладья чёрных на a7 стала ферзём');
    expect(eventText(jump)).toBe('Ладья чёрных прыгнула с a8 на d5');
    expect(eventText({ kind: 'exchange', color: 'w', a: { square: 'd1', piece: 'q' }, b: { square: 'e2', piece: 'p' }, fen: MID }))
      .toBe('Ферзь и пешка белых поменялись местами: d1 и e2');
    expect(eventText({ kind: 'promote', color: 'w', square: 'e4', fen: MID })).toBe('Пешка белых на e4 стала ферзём');
    expect(eventText({ kind: 'skip', color: 'b', fen: MID })).toBe('Чёрные пропускают ход');
    expect(eventSquares(jump)).toEqual({ from: 'a8', to: 'd5' });
    expect(eventSquares({ kind: 'skip', color: 'b', fen: MID })).toBeNull();
  });

  it('isGameEvent отклоняет мусор', () => {
    for (const bad of [null, 5, {}, { kind: 'jump', color: 'w', fen: 'x', piece: 'k', from: 'a1', to: 'a2' }, { kind: 'skip', color: 'x', fen: 'x' }]) {
      expect(isGameEvent(bad)).toBe(false);
    }
  });
});
