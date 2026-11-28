import { describe, expect, it } from 'vitest';
import { acceptsDraw } from '../src/ai/draw';
import { createEngine, parseScore, type WorkerLike } from '../src/ai/engine';
import { createGame } from '../src/game/game';
import { persist, restore } from '../src/game/storage';

const fakeStore = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('сдача и ничья по соглашению', () => {
  it('сдаться можно в любой момент, победитель — соперник', () => {
    const g = createGame();
    expect(g.resign('w')).toBe(true); // даже до первого хода и не в свой ход
    expect(g.outcome()).toEqual({ over: true, reason: 'resign', winner: 'b' });
    const h = createGame();
    h.move('e2', 'e4');
    expect(h.resign('w')).toBe(true); // ход чёрных, а сдаются белые
    expect(h.outcome()).toMatchObject({ reason: 'resign', winner: 'b' });
  });

  it('ничья по соглашению; после конца партии ни сдача, ни ничья не меняют итог', () => {
    const g = createGame();
    expect(g.agreeDraw()).toBe(true);
    expect(g.outcome()).toEqual({ over: true, reason: 'agreement' });
    expect(g.resign('b')).toBe(false);
    expect(g.agreeDraw()).toBe(false);
    expect(g.outcome()).toEqual({ over: true, reason: 'agreement' });
  });

  it('итог переживает сохранение и восстановление', () => {
    const store = fakeStore();
    const a = createGame();
    a.move('e2', 'e4');
    a.resign('b');
    persist(a, store);
    const b = createGame();
    expect(restore(b, store)).toBe(true);
    expect(b.outcome()).toMatchObject({ reason: 'resign', winner: 'w' });
    expect(b.history()).toEqual(['e4']);
  });

  it('reopen снимает итог и оставляет ходы; reset тоже сбрасывает итог', () => {
    const g = createGame();
    g.move('e2', 'e4');
    expect(g.reopen()).toBe(false); // снимать нечего
    g.agreeDraw();
    expect(g.reopen()).toBe(true);
    expect(g.outcome().over).toBe(false);
    expect(g.history()).toEqual(['e4']);
    g.resign('w');
    g.reset();
    expect(g.outcome().over).toBe(false);
  });

  it('мат остаётся матом, а не сдачей', () => {
    const g = createGame();
    for (const [f, t] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) g.move(f, t);
    expect(g.outcome()).toEqual({ over: true, reason: 'checkmate', winner: 'b' });
    expect(g.resign('b')).toBe(false);
  });
});

describe('отмена партии без ходов', () => {
  it('партия окончена без победителя и это переживает сохранение', () => {
    const g = createGame();
    expect(g.abort()).toBe(true);
    expect(g.outcome()).toEqual({ over: true, reason: 'aborted' });
    const loaded = createGame();
    loaded.load(g.save());
    expect(loaded.outcome()).toEqual({ over: true, reason: 'aborted' });
    expect(g.abort()).toBe(false);
    g.reset();
    expect(g.outcome()).toEqual({ over: false });
  });

  it('после первого хода отменить нельзя', () => {
    const g = createGame();
    g.move('e2', 'e4');
    expect(g.abort()).toBe(false);
    expect(g.outcome()).toEqual({ over: false });
  });
});

describe('решение компьютера о ничьей', () => {
  it('принимает ровную и худшую позицию, но не в дебюте и не при перевесе', () => {
    expect(acceptsDraw(0, 30)).toBe(true);
    expect(acceptsDraw(-150, 30)).toBe(true);
    expect(acceptsDraw(40, 30)).toBe(false);
    expect(acceptsDraw(-150, 10)).toBe(false);
  });
});

describe('оценка позиции', () => {
  it('parseScore: cp, мат, чужие строки', () => {
    expect(parseScore('info depth 12 seldepth 15 multipv 1 score cp -35 nodes 100 pv e2e4')).toBe(-35);
    expect(parseScore('info depth 5 score mate 3 nodes 1')).toBe(100000);
    expect(parseScore('info depth 5 score mate -2 nodes 1')).toBe(-100000);
    expect(parseScore('bestmove e2e4')).toBeNull();
    expect(parseScore('info string NNUE evaluation')).toBeNull();
  });

  it('evaluate берёт последнюю оценку перед bestmove и шлёт Skill Level 20', async () => {
    const sent: string[] = [];
    const w: WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(line) {
        sent.push(line);
        const reply = (s: string) => queueMicrotask(() => w.onmessage?.({ data: s } as MessageEvent));
        if (line === 'uci') reply('uciok');
        if (line === 'isready') reply('readyok');
        if (line.startsWith('go')) {
          reply('info depth 1 score cp 10');
          reply('info depth 9 score cp -42');
          reply('bestmove e2e4');
        }
      },
      terminate() {},
    };
    expect(await createEngine(w).evaluate('FEN')).toBe(-42);
    expect(sent).toContain('setoption name Skill Level value 20');
  });
});

describe('партия на время', () => {
  it('просрочка — поражение; повторно и после конца партии не срабатывает', () => {
    const g = createGame();
    g.move('e2', 'e4');
    expect(g.flag('b')).toBe(true);
    expect(g.outcome()).toEqual({ over: true, reason: 'timeout', winner: 'w' });
    expect(g.flag('w')).toBe(false);
  });

  it('ничья, если у соперника только король или король с одной лёгкой фигурой', () => {
    for (const fen of ['4k3/8/8/8/8/8/PPPP4/4K3 w - - 0 1', '4k1n1/8/8/8/8/8/PPPP4/4K3 w - - 0 1', '4kb2/8/8/8/8/8/PPPP4/4K3 w - - 0 1']) {
      const g = createGame(fen);
      expect(g.flag('w')).toBe(true);
      expect(g.outcome()).toEqual({ over: true, reason: 'timeout-material' });
    }
    for (const fen of ['4k3/4p3/8/8/8/8/PPPP4/4K3 w - - 0 1', '4k1nn/8/8/8/8/8/PPPP4/4K3 w - - 0 1', '4k2r/8/8/8/8/8/PPPP4/4K3 w - - 0 1']) {
      const g = createGame(fen);
      g.flag('w');
      expect(g.outcome()).toEqual({ over: true, reason: 'timeout', winner: 'b' });
    }
  });

  it('контроль, потраченное время и итог переживают сохранение; reset всё очищает', () => {
    const store = fakeStore();
    const a = createGame();
    a.setTimeControl('180+2');
    a.move('e2', 'e4');
    a.setSpent({ w: 1234.6, b: 50 });
    persist(a, store);
    const b = createGame();
    expect(restore(b, store)).toBe(true);
    expect(b.timeControl()).toBe('180+2');
    expect(b.spent()).toEqual({ w: 1235, b: 50 });
    b.flag('b');
    persist(b, store);
    const c = createGame();
    restore(c, store);
    expect(c.outcome()).toEqual({ over: true, reason: 'timeout', winner: 'w' });
    c.reopen();
    expect(c.outcome().over).toBe(false);
    c.reset();
    expect(c.timeControl()).toBeNull();
    expect(c.spent()).toEqual({ w: 0, b: 0 });
  });

  it('"none" убирает контроль; без контроля PGN не меняется', () => {
    const g = createGame();
    const plain = g.save();
    g.setTimeControl('none');
    expect(g.save()).toBe(plain);
    g.setTimeControl('60+0');
    g.setTimeControl('none');
    expect(g.timeControl()).toBeNull();
  });
});
