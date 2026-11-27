// Разбор партии: позиции, оценки и пометки ходов. Движок подставляется снаружи, о сцене модуль не знает.
import { Chess } from 'chess.js';
import type { EngineMove } from '../ai/engine';
import type { Color, Outcome } from './game';

export interface ReviewPosition {
  fen: string;
  /** Ход, который привёл к позиции; у начальной null. */
  move: { from: string; to: string; san: string; color: Color; promotion?: string } | null;
  /** Взятые к этому моменту фигуры по цвету взявшего. */
  captured: Record<Color, string[]>;
}

export interface Evaluation {
  /** Сотые пешки с точки зрения белых; мат ±MATE_SCORE. */
  score: number;
  /** Лучший ход в этой позиции; null, если партия здесь окончена. */
  best: EngineMove | null;
}

export type Mark = '?!' | '?' | '??';
export const MARK_NAMES: Record<Mark, string> = { '?!': 'Неточность', '?': 'Ошибка', '??': 'Зевок' };
/** То же значение, что отдаёт `parseScore` в ai/engine для мата. */
export const MATE_SCORE = 100000;

// Пороги потери шансов на победу в процентных пунктах (по образцу lichess).
const LOSS: Array<[number, Mark]> = [[15, '??'], [10, '?'], [5, '?!']];
const RULE_DRAWS = ['stalemate', 'repetition', 'insufficient', 'fifty', 'draw'];

export function reviewPositions(pgn: string): ReviewPosition[] {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const moves = chess.history({ verbose: true });
  const captured: Record<Color, string[]> = { w: [], b: [] };
  const copy = () => ({ w: [...captured.w], b: [...captured.b] });
  const start: ReviewPosition = { fen: moves[0]?.before ?? chess.fen(), move: null, captured: copy() };
  return [
    start,
    ...moves.map((m) => {
      if (m.captured) captured[m.color].push(m.captured);
      const { from, to, san, color, promotion } = m;
      return { fen: m.after, move: { from, to, san, color, promotion }, captured: copy() };
    }),
  ];
}

/** Шансы белых на победу в процентах по оценке позиции. */
export const winChance = (score: number) => 100 / (1 + Math.exp(-0.00368208 * score));

/** Пометка хода по оценкам до и после него; ход, который советовал движок, не помечается. */
export function markMove(
  before: Evaluation,
  after: Evaluation,
  move: { from: string; to: string; color: Color; promotion?: string },
): Mark | null {
  const b = before.best;
  if (b && b.from === move.from && b.to === move.to && b.promotion === move.promotion) return null;
  const loss = (winChance(before.score) - winChance(after.score)) * (move.color === 'w' ? 1 : -1);
  return LOSS.find(([min]) => loss >= min)?.[1] ?? null;
}

export function formatScore(score: number): string {
  const sign = score > 0 ? '+' : score < 0 ? '−' : '';
  return Math.abs(score) >= MATE_SCORE ? `${sign}мат` : `${sign}${(Math.abs(score) / 100).toFixed(1)}`;
}

/** Оценка без движка для мата и ничьей по правилам; null — считать движком. */
function finalScore(fen: string, isLast: boolean, outcome: Outcome): number | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
  // повторение и правило 50 ходов по одной позиции не видны: берём из итога партии
  if (isLast && outcome.over && RULE_DRAWS.includes(outcome.reason)) return 0;
  return chess.isStalemate() || chess.isInsufficientMaterial() ? 0 : null;
}

/** Считает позиции по порядку и отдаёт оценки по мере готовности; останавливается, когда `alive` вернёт false. */
export async function analyseGame(
  positions: ReviewPosition[],
  outcome: Outcome,
  analyse: (fen: string) => Promise<{ score: number | null; best: EngineMove | null } | null>,
  onEval: (index: number, evaluation: Evaluation) => void,
  alive: () => boolean,
): Promise<void> {
  for (const [i, { fen }] of positions.entries()) {
    if (!alive()) return;
    const fixed = finalScore(fen, i === positions.length - 1, outcome);
    if (fixed !== null) {
      onEval(i, { score: fixed, best: null });
      continue;
    }
    const r = await analyse(fen);
    if (!r || r.score === null || !alive()) return;
    const toWhite = fen.split(' ')[1] === 'w' ? 1 : -1; // движок считает за сторону, чей ход
    onEval(i, { score: r.score * toWhite || 0, best: r.best });
  }
}
