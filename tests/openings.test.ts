import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/game';
import { OPENINGS } from '../src/game/openings';

describe('openings', () => {
  it.each(OPENINGS.map((o) => [o.name, o.moves] as const))('%s: все ходы легальны', (_, moves) => {
    const g = createGame();
    for (const san of moves) expect(g.moveSan(san), san).toBe(true);
    expect(g.history()).toEqual(moves);
  });

  it('названия не повторяются', () => {
    expect(new Set(OPENINGS.map((o) => o.name)).size).toBe(OPENINGS.length);
  });
});
