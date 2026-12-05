import { describe, expect, it, vi } from 'vitest';
import { createEngine, parseBestMove, type WorkerLike } from '../src/ai/engine';
import { LEVELS, movetimeFor } from '../src/ai/levels';

/** Заглушка Stockfish: handshake и stop отвечает сама, а bestmove отдаёт, когда тест вызовет `answer`. */
function fakeWorker() {
  const sent: string[] = [];
  const w: WorkerLike & { answer(line: string): void } = {
    onmessage: null,
    onerror: null,
    postMessage(line) {
      sent.push(line);
      const reply = (s: string) => queueMicrotask(() => w.answer(s));
      if (line === 'uci') reply('uciok');
      if (line === 'isready') reply('readyok');
      if (line === 'stop') reply('bestmove e2e4');
    },
    terminate() {},
    answer: (line) => w.onmessage?.({ data: line } as MessageEvent),
  };
  return { w, sent };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('parseBestMove', () => {
  it('обычный ход и ход с ponder', () => {
    expect(parseBestMove('bestmove e2e4')).toEqual({ from: 'e2', to: 'e4', promotion: undefined });
    expect(parseBestMove('bestmove g1f3 ponder d7d5')).toEqual({ from: 'g1', to: 'f3', promotion: undefined });
  });
  it('превращение', () => {
    expect(parseBestMove('bestmove e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
  });
  it('нет хода и мусор → null', () => {
    expect(parseBestMove('bestmove (none)')).toBeNull();
    expect(parseBestMove('info depth 5')).toBeNull();
  });
});

describe('createEngine: движок не загрузился', () => {
  /** Worker, который ни на что не отвечает: так ведёт себя Stockfish без .wasm. */
  const mute = () => {
    const w: WorkerLike = { onmessage: null, onerror: null, postMessage() {}, terminate: vi.fn() };
    return w;
  };

  it('ошибка worker: расчёт отклоняется, worker остановлен, onFail вызван один раз', async () => {
    const w = mute();
    const onFail = vi.fn();
    const engine = createEngine(w, onFail);
    const p = expect(engine.bestMove('A', LEVELS[0])).rejects.toThrow('Stockfish');
    w.onerror!({} as ErrorEvent);
    w.onerror!({} as ErrorEvent);
    await p;
    await expect(engine.analyse('B')).rejects.toThrow('Stockfish'); // следующий запрос тоже не зависает
    expect(w.terminate).toHaveBeenCalled();
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('движок молчит 30 секунд: расчёт отклоняется', async () => {
    vi.useFakeTimers();
    try {
      const engine = createEngine(mute());
      const p = expect(engine.evaluate('A')).rejects.toThrow('Stockfish');
      await vi.advanceTimersByTimeAsync(30_000);
      await p;
    } finally {
      vi.useRealTimers();
    }
  });

  it('загрузившийся движок через 30 секунд работает дальше', async () => {
    vi.useFakeTimers();
    try {
      const { w } = fakeWorker();
      const onFail = vi.fn();
      const engine = createEngine(w, onFail);
      await vi.advanceTimersByTimeAsync(60_000);
      const p = engine.bestMove('A', LEVELS[0]);
      await vi.advanceTimersByTimeAsync(0);
      w.answer('bestmove a2a3');
      expect(await p).toEqual({ from: 'a2', to: 'a3', promotion: undefined });
      expect(onFail).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('createEngine', () => {
  it('handshake, затем уровень, позиция и go; возвращает ход', async () => {
    const { w, sent } = fakeWorker();
    const engine = createEngine(w);
    const p = engine.bestMove('FEN-1', LEVELS[1]);
    await tick();
    expect(sent).toEqual([
      'uci', 'setoption name UCI_Chess960 value true', 'isready',
      `setoption name Skill Level value ${LEVELS[1].skill}`,
      'position fen FEN-1',
      `go movetime ${LEVELS[1].movetime}`,
    ]);
    w.answer('info depth 3');
    w.answer('bestmove d2d4 ponder d7d5');
    expect(await p).toEqual({ from: 'd2', to: 'd4', promotion: undefined });
  });

  it('cancel: ответ устаревшего расчёта отбрасывается, следующий запрос работает', async () => {
    const { w, sent } = fakeWorker();
    const engine = createEngine(w);
    const first = engine.bestMove('A', LEVELS[0]);
    await tick();
    engine.cancel(); // шлёт stop, заглушка отвечает bestmove
    expect(await first).toBeNull();
    expect(sent).toContain('stop');

    const second = engine.bestMove('B', LEVELS[0]);
    await tick();
    w.answer('bestmove a2a3');
    expect(await second).toEqual({ from: 'a2', to: 'a3', promotion: undefined });
  });

  it('analyse: полная сила, возвращает оценку и лучший ход', async () => {
    const { w, sent } = fakeWorker();
    const engine = createEngine(w);
    const p = engine.analyse('FEN-2');
    await tick();
    expect(sent).toContain('setoption name Skill Level value 20');
    w.answer('info depth 12 score cp -45 pv e7e5');
    w.answer('bestmove e7e5');
    expect(await p).toEqual({ score: -45, best: { from: 'e7', to: 'e5', promotion: undefined } });
  });

  it('cancel без расчёта ничего не шлёт', async () => {
    const { w, sent } = fakeWorker();
    const engine = createEngine(w);
    await tick();
    engine.cancel();
    expect(sent).not.toContain('stop');
  });
});

describe('время на ход в партии на время', () => {
  it('при запасе — обычное, при малом остатке меньше, но не ниже 50 мс', () => {
    expect(movetimeFor(1500, 600000)).toBe(1500);
    expect(movetimeFor(1500, 9000)).toBe(300);
    expect(movetimeFor(1500, 100)).toBe(50);
  });
});
