import type { PromotionType } from '../game/game';
import type { Level } from './levels';

export interface EngineMove {
  from: string;
  to: string;
  promotion?: PromotionType;
}

/** Что нужно от Web Worker: в тестах подставляем заглушку. */
export interface WorkerLike {
  postMessage(line: string): void;
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  terminate(): void;
}

/** "bestmove e7e8q ponder ..." → ход; null для "bestmove (none)" и чужих строк. */
export function parseBestMove(line: string): EngineMove | null {
  const m = /^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?(?:\s|$)/.exec(line.trim());
  return m ? { from: m[1], to: m[2], promotion: m[3] as PromotionType | undefined } : null;
}

const EVAL_MOVETIME = 500; // мс на оценку позиции при предложении ничьей
const ANALYSE_MOVETIME = 300; // мс на позицию в разборе: партия из 40 ходов считается около 25 с

/** "info ... score cp 35 ..." → 35; "score mate 3" → ±100000; иначе null. */
export function parseScore(line: string): number | null {
  const m = /^info .*\bscore (cp|mate) (-?\d+)/.exec(line);
  if (!m) return null;
  const n = Number(m[2]);
  return m[1] === 'cp' ? n : n > 0 ? 100000 : -100000;
}

// shortcut: на сети, где 1,9 МБ грузятся дольше, движок сочтётся сломанным; тогда увеличить
const READY_TIMEOUT = 30_000;

/**
 * UCI-обёртка над worker. Ходы считаются по одному: новый запрос ждёт конца предыдущего.
 * Если движок не загрузился или упал, все запросы отклоняются, а `onFail` вызывается один раз.
 */
export function createEngine(worker: WorkerLike, onFail?: () => void) {
  const waiters: Array<(line: string) => void> = [];
  worker.onmessage = (e) => {
    if (typeof e.data !== 'string') return;
    for (const w of [...waiters]) w(e.data);
  };

  let reject!: (err: Error) => void;
  const dead = new Promise<never>((_, r) => (reject = r));
  dead.catch(() => {}); // отказ получают запросы; без запросов он не должен считаться необработанным
  let failed = false;
  function fail() {
    if (failed) return;
    failed = true;
    reject(new Error('Stockfish не загрузился'));
    worker.terminate();
    onFail?.();
  }
  worker.onerror = fail;
  // отсутствие .wasm не даёт никакого события: остаётся только ждать с ограничением
  const timer = setTimeout(fail, READY_TIMEOUT);

  /** Шлёт команды и ждёт строку, на которой `done` вернёт true. */
  const until = (done: (line: string) => boolean) =>
    Promise.race([
      dead,
      new Promise<string>((resolve) => {
        const w = (line: string) => {
          if (!done(line)) return;
          waiters.splice(waiters.indexOf(w), 1);
          resolve(line);
        };
        waiters.push(w);
      }),
    ]);

  const ready = (async () => {
    const uciok = until((l) => l === 'uciok');
    worker.postMessage('uci');
    await uciok;
    worker.postMessage('setoption name UCI_Chess960 value true'); // рокировка 960 и обычная: король ходит на свою ладью
    const readyok = until((l) => l === 'readyok');
    worker.postMessage('isready');
    await readyok;
    clearTimeout(timer);
  })();

  let tail: Promise<unknown> = ready.catch(() => null);
  let cancelled = false;
  let thinking = false;

  /** Один расчёт: строка bestmove и последняя оценка из info; null, если расчёт отменён. */
  function search(fen: string, skill: number, movetime: number) {
    const run = async () => {
      cancelled = false;
      thinking = true;
      let score: number | null = null;
      const done = until((l) => {
        score = parseScore(l) ?? score;
        return l.startsWith('bestmove');
      });
      worker.postMessage(`setoption name Skill Level value ${skill}`);
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go movetime ${movetime}`);
      const line = await done;
      thinking = false;
      return cancelled ? null : { line, score };
    };
    const result = tail.then(run);
    tail = result.catch(() => null);
    return result;
  }

  return {
    /** Лучший ход для позиции; null, если запрос отменён или ходов нет. */
    async bestMove(fen: string, level: Pick<Level, 'skill'> & { movetime: number }): Promise<EngineMove | null> {
      const r = await search(fen, level.skill, level.movetime);
      return r && parseBestMove(r.line);
    },

    /** Оценка позиции в сотых пешки для стороны, чей ход (мат ±100000); null, если расчёт отменён. */
    async evaluate(fen: string): Promise<number | null> {
      const r = await search(fen, 20, EVAL_MOVETIME);
      return r?.score ?? null;
    },

    /** Оценка и лучший ход для разбора партии; null, если расчёт отменён. */
    async analyse(fen: string): Promise<{ score: number | null; best: EngineMove | null } | null> {
      const r = await search(fen, 20, ANALYSE_MOVETIME);
      return r && { score: r.score, best: parseBestMove(r.line) };
    },

    /** Прерывает текущий расчёт: его bestMove вернёт null. */
    cancel() {
      if (!thinking) return;
      cancelled = true;
      worker.postMessage('stop');
    },

    dispose() {
      worker.terminate();
    },
  };
}

export type Engine = ReturnType<typeof createEngine>;

/** Реальный Stockfish (lite, один поток) из `public/stockfish/`: рядом с .js лежит .wasm. */
export function createStockfish(onFail: () => void): Engine {
  return createEngine(new Worker(`${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`), onFail);
}
