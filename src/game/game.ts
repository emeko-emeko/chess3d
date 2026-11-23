import { Chess, type Move } from 'chess.js';

export type Color = 'w' | 'b';
export type PromotionType = 'q' | 'r' | 'b' | 'n';

export interface Target {
  to: string;
  capture: boolean;
  promotion: boolean;
}

/** Что изменилось на доске: сцене достаточно этого, правила ей знать не нужно. */
export interface MoveResult {
  from: string;
  to: string;
  san: string;
  color: Color;
  /** Снятая фигура; для en passant клетка отличается от `to`. */
  captured?: { square: string; type: string };
  /** Ход ладьи при рокировке. */
  rook?: { from: string; to: string };
  promotion?: PromotionType;
}

function toResult(m: Move): MoveResult {
  const rank = m.color === 'w' ? '1' : '8';
  const result: MoveResult = { from: m.from, to: m.to, san: m.san, color: m.color };
  if (m.captured) {
    // en passant: пешка стоит на линии `to`, но на ряду, откуда ходила взявшая
    const square = m.isEnPassant() ? m.to[0] + m.from[1] : m.to;
    result.captured = { square, type: m.captured };
  }
  if (m.isKingsideCastle()) result.rook = { from: 'h' + rank, to: 'f' + rank };
  if (m.isQueensideCastle()) result.rook = { from: 'a' + rank, to: 'd' + rank };
  if (m.promotion) result.promotion = m.promotion as PromotionType;
  return result;
}

export type Outcome =
  | { over: false }
  | {
      over: true;
      reason: 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'fifty' | 'draw' | 'resign' | 'agreement';
      winner?: Color;
    };

export function createGame(fen?: string) {
  const chess = new Chess(fen);

  return {
    turn: (): Color => chess.turn(),
    fen: () => chess.fen(),
    lastMove: () => {
      const m = chess.history({ verbose: true }).at(-1);
      return m ? { from: m.from, to: m.to } : null;
    },
    /** Ходы в SAN по порядку, с первого хода партии. */
    history: () => chess.history(),
    pieceAt: (square: string) => chess.get(square as never) ?? null,

    /** Легальные цели фигуры на клетке; превращение даёт одну цель, а не четыре. */
    legalMoves(square: string): Target[] {
      const targets = new Map<string, Target>();
      for (const m of chess.moves({ square: square as never, verbose: true })) {
        targets.set(m.to, { to: m.to, capture: !!m.captured, promotion: !!m.promotion });
      }
      return [...targets.values()];
    },

    /** Делает ход; null, если ход нелегален (в том числе превращение без выбора фигуры). */
    move(from: string, to: string, promotion?: PromotionType): MoveResult | null {
      try {
        const m = chess.move({ from, to, promotion });
        return toResult(m);
      } catch {
        return null;
      }
    },

    /** Откат одного полухода; null, если ходов нет. */
    undo(): MoveResult | null {
      const m = chess.undo();
      return m ? toResult(m) : null;
    },

    /** Новая партия (по умолчанию с начальной позиции). */
    reset(fen?: string) {
      if (fen) chess.load(fen);
      else chess.reset();
    },

    /** Результат партии. */
    outcome(): Outcome {
      // Сдача и ничья по соглашению лежат в заголовке Result: он сохраняется вместе с PGN.
      const result = chess.getHeaders().Result;
      if (result === '1-0' || result === '0-1') return { over: true, reason: 'resign', winner: result === '1-0' ? 'w' : 'b' };
      if (result === '1/2-1/2') return { over: true, reason: 'agreement' };
      if (!chess.isGameOver()) return { over: false };
      if (chess.isCheckmate()) return { over: true, reason: 'checkmate', winner: chess.turn() === 'w' ? 'b' : 'w' };
      if (chess.isStalemate()) return { over: true, reason: 'stalemate' };
      if (chess.isThreefoldRepetition()) return { over: true, reason: 'repetition' };
      if (chess.isInsufficientMaterial()) return { over: true, reason: 'insufficient' };
      if (chess.isDrawByFiftyMoves()) return { over: true, reason: 'fifty' };
      return { over: true, reason: 'draw' };
    },

    /** Игрок `loser` сдаётся в любой момент; false, если партия уже окончена. */
    resign(loser: Color): boolean {
      if (this.outcome().over) return false;
      chess.setHeader('Result', loser === 'w' ? '0-1' : '1-0');
      return true;
    },

    /** Ничья по соглашению игроков; false, если партия уже окончена. */
    agreeDraw(): boolean {
      if (this.outcome().over) return false;
      chess.setHeader('Result', '1/2-1/2');
      return true;
    },

    /** Снимает сдачу или ничью по соглашению, ходы остаются; false, если снимать нечего. */
    reopen(): boolean {
      const result = chess.getHeaders().Result;
      if (!result || result === '*') return false;
      chess.removeHeader('Result');
      return true;
    },

    /** Взятые фигуры по цвету взявшего (типы chess.js: p, n, b, r, q). */
    captured(): Record<Color, string[]> {
      const out: Record<Color, string[]> = { w: [], b: [] };
      for (const m of chess.history({ verbose: true })) if (m.captured) out[m.color].push(m.captured);
      return out;
    },

    /** Партия для сохранения; восстанавливается через `load`. */
    save: () => chess.pgn(),

    /** Загружает партию из `save`; false (и позиция не меняется), если запись битая. */
    load(pgn: string): boolean {
      const prev = chess.pgn();
      try {
        chess.loadPgn(pgn);
        return true;
      } catch {
        if (prev) chess.loadPgn(prev);
        else chess.reset();
        return false;
      }
    },

    /** Клетка короля стороны, стоящей под шахом; иначе null. */
    checkSquare(): string | null {
      if (!chess.inCheck()) return null;
      const turn = chess.turn();
      for (const row of chess.board()) {
        for (const p of row) if (p && p.type === 'k' && p.color === turn) return p.square;
      }
      return null;
    },
  };
}

export type Game = ReturnType<typeof createGame>;
