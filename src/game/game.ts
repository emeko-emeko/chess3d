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
      reason:
        | 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'fifty' | 'draw' | 'resign' | 'agreement'
        | 'timeout' | 'timeout-material' // вышло время: поражение или ничья, если сопернику нечем матовать
        | 'aborted'; // партия отменена до первого хода
      winner?: Color;
    };

const FORFEIT = 'time forfeit'; // значения тега PGN Termination
const ABANDONED = 'abandoned';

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
      const { Result: result, Termination: termination } = chess.getHeaders();
      const timeout = termination === FORFEIT;
      if (termination === ABANDONED) return { over: true, reason: 'aborted' };
      if (result === '1-0' || result === '0-1') {
        return { over: true, reason: timeout ? 'timeout' : 'resign', winner: result === '1-0' ? 'w' : 'b' };
      }
      if (result === '1/2-1/2') return { over: true, reason: timeout ? 'timeout-material' : 'agreement' };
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

    /**
     * У `loser` вышло время; false, если партия уже окончена. Ничья, если у соперника только король
     * или король с одним конём или слоном.
     */
    flag(loser: Color): boolean {
      if (this.outcome().over) return false;
      const foe: Color = loser === 'w' ? 'b' : 'w';
      const army = chess.board().flat().filter((p) => p?.color === foe && p.type !== 'k');
      const cantMate = army.length === 0 || (army.length === 1 && (army[0]!.type === 'n' || army[0]!.type === 'b'));
      chess.setHeader('Result', cantMate ? '1/2-1/2' : foe === 'w' ? '1-0' : '0-1');
      chess.setHeader('Termination', FORFEIT);
      return true;
    },

    /** Отменяет партию без единого хода; false, если ходы уже есть или партия окончена. */
    abort(): boolean {
      if (this.outcome().over || chess.history().length) return false;
      chess.setHeader('Termination', ABANDONED);
      return true;
    },

    /** Снимает сдачу, ничью по соглашению или просрочку, ходы остаются; false, если снимать нечего. */
    reopen(): boolean {
      const result = chess.getHeaders().Result;
      if (!result || result === '*') return false;
      chess.removeHeader('Result');
      chess.removeHeader('Termination');
      return true;
    },

    /** Контроль времени этой партии ("180+2"); null — без лимита. Лежит в PGN и сохраняется вместе с ней. */
    timeControl: (): string | null => chess.getHeaders().TimeControl ?? null,
    setTimeControl(id: string) {
      if (/^\d+\+\d+$/.test(id)) chess.setHeader('TimeControl', id);
      else chess.removeHeader('TimeControl');
    },

    /** Потраченное время сторон в мс из сохранения; нет или битое — нули. */
    spent(): Record<Color, number> {
      const m = /^(\d+),(\d+)$/.exec(chess.getHeaders().ClockSpent ?? '');
      return { w: Number(m?.[1] ?? 0), b: Number(m?.[2] ?? 0) };
    },
    setSpent({ w, b }: Record<Color, number>) {
      chess.setHeader('ClockSpent', `${Math.round(w)},${Math.round(b)}`);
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
