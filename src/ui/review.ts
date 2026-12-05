import type { EngineMove } from '../ai/engine';
import { eventText } from '../game/events';
import { sanFor, type Outcome } from '../game/game';
import {
  analyseGame, formatScore, MARK_NAMES, markMove, reviewPositions, winChance, type Evaluation, type Mark, type ReviewPosition,
} from '../game/review';

interface Deps {
  analyse: Parameters<typeof analyseGame>[2];
  /** Прерывает идущий расчёт движка. */
  cancel(): void;
  /** Позиция, подсказка или пометки изменились (в том числе при закрытии): перерисовать доску и панель. */
  onChange(): void;
}

/** "12. Nf3" или "12… Nf3" */
const moveLabel = (ply: number, san: string) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'} ${san}`;

const san = (fen: string, m: EngineMove) => sanFor(fen, m);

/** Разбор партии: листание ходов (кнопки, ←/→, Home/End), шкала оценки, лучший ход, пометки. Партию не меняет. */
export function createReview({ analyse, cancel, onChange }: Deps) {
  const el = document.createElement('section');
  el.className = 'review';
  el.setAttribute('aria-label', 'Разбор партии');
  el.hidden = true;
  el.innerHTML =
    '<div class="eval" role="img"><span class="eval-fill"></span></div>' +
    '<p class="eval-line"><span class="eval-score"></span><span class="eval-best"></span></p>' +
    '<p class="eval-move" role="status"></p>' +
    '<p class="eval-progress"></p>' +
    '<div class="review-nav"></div>';
  const [bar, line, moveText, progress, nav] = Array.from(el.children) as HTMLElement[];
  const fill = bar.firstElementChild as HTMLElement;
  const [scoreText, bestText] = Array.from(line.children) as HTMLElement[];

  const button = (text: string, label: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    nav.append(b);
    return b;
  };
  const first = button('⏮', 'К началу', () => go(0));
  const prev = button('◀', 'Ход назад', () => go(ply - 1));
  const next = button('▶', 'Ход вперёд', () => go(ply + 1));
  const last = button('⏭', 'К концу', () => go(positions.length - 1));
  const exit = button('Закрыть', 'Закрыть разбор', () => close());
  exit.className = 'review-exit';

  let positions: ReviewPosition[] = [];
  let evals: Evaluation[] = [];
  let ply = 0;
  let session = 0; // растёт при открытии и закрытии: ответы прошлого разбора игнорируются
  let active = false;
  let failed = false;

  const markAt = (n: number) => {
    const move = positions[n]?.move;
    return move && evals[n - 1] && evals[n] ? markMove(evals[n - 1], evals[n], move) : null;
  };

  /** Пометки по номерам из списка ходов: [0] — первый ход. */
  function historyMarks(): Array<Mark | null> {
    const marks: Array<Mark | null> = [];
    positions.forEach((p, i) => {
      if (p.move) marks[p.ply - 1] = markAt(i);
    });
    return Array.from(marks, (m) => m ?? null);
  }

  function render() {
    const { fen, move } = positions[ply];
    const e = evals[ply];
    const done = evals.filter(Boolean).length;
    fill.style.width = `${e ? winChance(e.score) : 50}%`;
    scoreText.textContent = e ? formatScore(e.score) : '…';
    bar.setAttribute('aria-label', e ? `Оценка ${formatScore(e.score)}, плюс — перевес белых` : 'Оценка считается');
    bestText.textContent = e?.best ? `Лучший ход: ${san(fen, e.best)}` : '';
    const mark = markAt(ply);
    const better = mark && evals[ply - 1]?.best;
    const here = positions[ply];
    moveText.textContent = here.event
      ? `✦ ${eventText(here.event)}`
      : !move
      ? 'Начальная позиция'
      : moveLabel(here.ply, move.san) + (mark ? ` ${mark} ${MARK_NAMES[mark]}.` : '') +
        (better ? ` Лучше было ${san(positions[ply - 1].fen, better)}` : '');
    moveText.dataset.mark = mark ?? '';
    progress.textContent = failed ? 'Не удалось посчитать оценки' : `Расчёт: ${done} из ${positions.length}`;
    progress.hidden = !failed && done === positions.length;
    first.disabled = prev.disabled = ply === 0;
    next.disabled = last.disabled = ply === positions.length - 1;
  }

  function go(n: number) {
    const to = Math.max(0, Math.min(positions.length - 1, n));
    if (to === ply) return;
    ply = to;
    render();
    onChange();
  }

  function close() {
    if (!active) return;
    active = false;
    session++;
    cancel();
    el.hidden = true;
    onChange();
  }

  const KEYS: Record<string, () => number> = {
    ArrowLeft: () => ply - 1, ArrowRight: () => ply + 1, Home: () => 0, End: () => positions.length - 1,
  };
  addEventListener('keydown', (e) => {
    const to = KEYS[e.key];
    if (!active || !to || e.ctrlKey || e.altKey || e.metaKey) return;
    if ((e.target as Element).closest?.('select, input, textarea')) return;
    e.preventDefault();
    go(to());
  });

  return {
    el,
    open(pgn: string, outcome: Outcome) {
      positions = reviewPositions(pgn);
      evals = [];
      ply = positions.length - 1;
      active = true;
      failed = false;
      const mine = ++session;
      const alive = () => mine === session;
      el.hidden = false;
      render();
      onChange();
      analyseGame(positions, outcome, analyse, (i, e) => {
        evals[i] = e;
        render();
        onChange();
      }, alive).catch((err) => {
        console.error('Stockfish:', err);
        if (!alive()) return;
        failed = true;
        render();
      });
    },
    close,
    /** Что показать на доске и в списке ходов; null, если разбор закрыт. */
    view: () =>
      active
        ? {
            position: positions[ply], best: evals[ply]?.best ?? null, ply: positions[ply].ply,
            // пометки и выбор хода в панели считаются по списку ходов, где события не занимают места (пропуск занимает «—»)
            marks: historyMarks(),
            select: (h: number) => go(Math.max(0, positions.findIndex((p) => p.ply === h && (p.move || p.event?.kind === 'skip')))),
          }
        : null,
  };
}
