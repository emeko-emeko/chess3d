import { Chess, IllegalSetup, isStandardMaterial, type Position } from 'chessops/chess';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { makeSan, parseSan } from 'chessops/san';
import type { NormalMove, Role, Square } from 'chessops/types';
import { eventMatches, eventSquares, isGameEvent, rollEvent, type GameEvent } from './events';
import { charToRole, kingCastlesTo, makeSquare, parseSquare, rookCastlesTo, roleToChar, squareRank } from 'chessops/util';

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
  /** Куда пришла ходящая фигура; при рокировке — конечная клетка короля. */
  to: string;
  san: string;
  color: Color;
  /** Снятая фигура; для en passant клетка отличается от `to`. */
  captured?: { square: string; type: string };
  /** Ход ладьи при рокировке. */
  rook?: { from: string; to: string };
  promotion?: PromotionType;
  /** Событие, которое вызвал этот ход (режим «Случайные события»). */
  event?: EventEntry;
}

/** После каждых стольких ходов на двоих разыгрывается событие. */
export const EVENT_EVERY = 10;

/** Событие в партии: `ply` — номер вызвавшего хода в `history()` с 1, `before` — позиция до события. */
export interface EventEntry {
  ply: number;
  before: string;
  event: GameEvent;
}

/** Шаг партии для разбора: ход или событие (пропуск хода — событие, а не ход). */
export type Step =
  | { type: 'move'; before: string; after: string; move: MoveResult & { raw: { from: string; to: string } } }
  | { type: 'event'; before: string; after: string; entry: EventEntry };

/** Ход партии: результат для сцены и «сырые» клетки как их понимает движок (рокировка — король на свою ладью). */
interface Entry extends MoveResult {
  raw: { from: string; to: string };
  /** Запись «—»: сторона пропустила ход из-за события. */
  skip?: true;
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

const colorOf = (c: 'white' | 'black'): Color => (c === 'white' ? 'w' : 'b');
const fenOf = (p: Position) => makeFen(p.toSetup());
const positionFromFen = (fen: string): Position => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

/** Проверка позиции: null — допустима. */
export function checkFen(fen: string): 'kings' | 'backrank' | 'check' | 'material' | 'invalid' | null {
  const setup = parseFen(fen);
  if (setup.isErr) return 'invalid';
  const pos = Chess.fromSetup(setup.value);
  if (pos.isOk) return isStandardMaterial(pos.value) ? null : 'material'; // Stockfish падает на невозможном материале
  const why = pos.error.message;
  return why === IllegalSetup.Kings ? 'kings' : why === IllegalSetup.PawnsOnBackrank ? 'backrank' : why === IllegalSetup.OppositeCheck ? 'check' : 'invalid';
}

/** Цели фигуры; рокировка показана клеткой, куда придёт король, а если она совпадает с обычным ходом или стартом, то клеткой ладьи. */
function targetsOf(pos: Position, square: string): Target[] {
  const from = parseSquare(square);
  const piece = from === undefined ? undefined : pos.board.get(from);
  if (from === undefined || !piece) return [];
  const dests = pos.dests(from);
  const castling = (d: Square) => piece.role === 'king' && pos.board[pos.turn].has(d); // король «берёт» свою ладью
  const plain = new Set<Square>();
  for (const d of dests) if (!castling(d)) plain.add(d);
  const out = new Map<string, Target>();
  for (const d of dests) {
    if (castling(d)) {
      const kingTo = kingCastlesTo(pos.turn, d < from ? 'a' : 'h');
      const shown = makeSquare(kingTo === from || plain.has(kingTo) ? d : kingTo);
      out.set(shown, { to: shown, capture: false, promotion: false });
    } else {
      const target = pos.board.get(d);
      const capture = (!!target && target.color !== piece.color) || (piece.role === 'pawn' && d === pos.epSquare);
      const promotion = piece.role === 'pawn' && squareRank(d) === (pos.turn === 'white' ? 7 : 0);
      out.set(makeSquare(d), { to: makeSquare(d), capture, promotion });
    }
  }
  return [...out.values()];
}

const PROMOTIONS: readonly PromotionType[] = ['q', 'r', 'b', 'n'];

/** Ход по клеткам интерфейса или движка: рокировку понимаем и как «король на g1», и как «король на свою ладью». */
function resolve(pos: Position, from: string, to: string, promotion?: PromotionType): NormalMove | undefined {
  const f = parseSquare(from);
  const t = parseSquare(to);
  const piece = f === undefined ? undefined : pos.board.get(f);
  if (f === undefined || t === undefined || !piece) return undefined;
  const dests = pos.dests(f);
  let target: Square | undefined = dests.has(t) ? t : undefined;
  if (target === undefined && piece.role === 'king') {
    for (const side of ['a', 'h'] as const) {
      const rook = pos.castles.rook[pos.turn][side];
      if (rook !== undefined && dests.has(rook) && kingCastlesTo(pos.turn, side) === t) target = rook;
    }
  }
  if (target === undefined) return undefined;
  if (piece.role === 'pawn' && squareRank(target) === (pos.turn === 'white' ? 7 : 0)) {
    // без выбора фигуры хода нет; значение приходит и от клиента онлайн, поэтому принимаем только ферзя, ладью, слона и коня (не короля, не пешку)
    return PROMOTIONS.includes(promotion as PromotionType) ? { from: f, to: target, promotion: charToRole(promotion!) } : undefined;
  }
  return { from: f, to: target };
}

function describe(pos: Position, move: NormalMove, san: string): Entry {
  const piece = pos.board.get(move.from)!;
  const color = colorOf(pos.turn);
  const raw = { from: makeSquare(move.from), to: makeSquare(move.to) };
  if (piece.role === 'king' && pos.board[pos.turn].has(move.to)) {
    const side = move.to < move.from ? 'a' : 'h';
    return {
      from: raw.from, to: makeSquare(kingCastlesTo(pos.turn, side)), san, color, raw,
      rook: { from: raw.to, to: makeSquare(rookCastlesTo(pos.turn, side)) },
    };
  }
  const result: Entry = { from: raw.from, to: raw.to, san, color, raw };
  const target = pos.board.get(move.to);
  if (target) result.captured = { square: raw.to, type: roleToChar(target.role) };
  else if (piece.role === 'pawn' && move.to === pos.epSquare) {
    // en passant: пешка стоит на линии `to`, но на ряду, откуда ходила взявшая
    result.captured = { square: raw.to[0] + raw.from[1], type: 'p' };
  }
  if (move.promotion) result.promotion = roleToChar(move.promotion) as PromotionType;
  return result;
}

/** Линия игры: стартовая позиция, текущая, снимки до каждого хода и сами ходы. */
interface Line {
  start: Position;
  pos: Position;
  snaps: Position[];
  entries: Entry[];
  events: EventEntry[];
}
const newLine = (start: Position): Line => ({ start, pos: start.clone(), snaps: [], entries: [], events: [] });

function play(line: Line, move: NormalMove): Entry {
  const entry = describe(line.pos, move, makeSan(line.pos, move));
  line.snaps.push(line.pos.clone());
  line.pos.play(move);
  line.entries.push(entry);
  return entry;
}

/** Применяет событие к линии: позиция меняется, пропуск хода записывается в историю как «—». */
function applyEvent(line: Line, entry: EventEntry): void {
  const { event } = entry;
  if (event.kind === 'skip') {
    line.snaps.push(line.pos.clone());
    line.entries.push({ san: '—', color: event.color, from: '', to: '', raw: { from: '', to: '' }, skip: true });
  }
  line.pos = positionFromFen(event.fen);
  line.events.push(entry);
}

/** Нестандартная расстановка (шахматы 960): король не на e или ладьи не на a/h. */
function isFischer(pos: Position): boolean {
  return (['white', 'black'] as const).some((c) => {
    const rooks = pos.castles.rook[c];
    const king = pos.board.kingOf(c);
    if (king === undefined || (rooks.a === undefined && rooks.h === undefined)) return false;
    const base = c === 'white' ? 0 : 56;
    return king !== base + 4 || (rooks.a !== undefined && rooks.a !== base) || (rooks.h !== undefined && rooks.h !== base + 7);
  });
}

/** `rnd` — генератор для событий; `null` — события не разыгрываются (клиент онлайн-партии получает их от сервера). */
export function createGame(fen?: string, rnd: (() => number) | null = Math.random) {
  const headers = new Map<string, string>();
  let line = newLine(fen ? positionFromFen(fen) : Chess.default());

  /** Начальная позиция партии → теги PGN, по которым её можно восстановить. */
  const tagStart = (start: Position) => {
    if (fenOf(start) !== INITIAL_FEN) {
      headers.set('SetUp', '1');
      headers.set('FEN', fenOf(start));
    }
    if (isFischer(start)) headers.set('Variant', 'Chess960');
  };
  if (fen) tagStart(line.start);

  const pieceAt = (pos: Position, square: string) => {
    const sq = parseSquare(square);
    const p = sq === undefined ? undefined : pos.board.get(sq);
    return p ? { type: roleToChar(p.role), color: colorOf(p.color) } : null;
  };

  const eventsOn = () => headers.get('RandomEvents') === 'on';

  function currentOutcome(): Outcome {
    // Сдача и ничья по соглашению лежат в заголовке Result: он сохраняется вместе с PGN.
    const result = headers.get('Result');
    const termination = headers.get('Termination');
    const timeout = termination === FORFEIT;
    if (termination === ABANDONED) return { over: true, reason: 'aborted' };
    if (result === '1-0' || result === '0-1') {
      return { over: true, reason: timeout ? 'timeout' : 'resign', winner: result === '1-0' ? 'w' : 'b' };
    }
    if (result === '1/2-1/2') return { over: true, reason: timeout ? 'timeout-material' : 'agreement' };
    const { pos } = line;
    if (pos.isCheckmate()) return { over: true, reason: 'checkmate', winner: pos.turn === 'white' ? 'b' : 'w' };
    if (pos.isStalemate()) return { over: true, reason: 'stalemate' };
    const key = (p: Position) => makeFen(p.toSetup(), { epd: true });
    const now = key(pos);
    if ([...line.snaps, pos].filter((p) => key(p) === now).length >= 3) return { over: true, reason: 'repetition' };
    if (pos.isInsufficientMaterial()) return { over: true, reason: 'insufficient' };
    if (pos.halfmoves >= 100) return { over: true, reason: 'fifty' };
    return { over: false };
}

  /** После хода: если пора и позиция позволяет, разыгрывает событие. Шах и конец партии откладывают его. */
  function maybeEvent(result: MoveResult): void {
    if (!rnd || !eventsOn() || currentOutcome().over || line.pos.isCheck()) return;
    const real = line.entries.filter((e) => !e.skip).length;
    if (line.events.length >= Math.floor(real / EVENT_EVERY)) return;
    const event = rollEvent(fenOf(line.pos), rnd);
    if (!event) return;
    const entry: EventEntry = { ply: line.entries.length, before: fenOf(line.pos), event };
    applyEvent(line, entry);
    result.event = entry;
  }

  return {
    turn: (): Color => colorOf(line.pos.turn),
    fen: () => fenOf(line.pos),
    lastMove: () => {
      let i = line.entries.length - 1;
      while (i >= 0 && line.entries[i].skip) i--;
      const m = line.entries[i];
      const event = line.events.at(-1);
      // пока после события нет ходов, подсвечиваем его клетки (у пропуска хода их нет)
      const squares = event && event.ply === i + 1 ? eventSquares(event.event) : null;
      return squares ?? (m ? { from: m.from, to: m.to } : null);
    },
    /** Ходы в SAN по порядку, с первого хода партии. */
    history: () => line.entries.map((e) => e.san),
    pieceAt: (square: string) => pieceAt(line.pos, square),

    /** Легальные цели фигуры на клетке; превращение даёт одну цель, а не четыре. */
    legalMoves: (square: string): Target[] => targetsOf(line.pos, square),

    /**
     * Цели премува: ходы своей фигуры так, будто сейчас её очередь. `queue` — уже поставленные премувы:
     * считаем позицию после них, соперник при этом «пропускает». En passant не учитывается.
     */
    premoveTargets(square: string, queue: { from: string; to: string; promotion?: PromotionType }[] = []): Target[] {
      const mine = line.pos.turn === 'white' ? 'black' : 'white';
      const flipped = (p: Position): Position => {
        const setup = p.toSetup();
        setup.turn = mine;
        setup.epSquare = undefined;
        return Chess.fromSetup(setup).unwrap();
      };
      try {
        let p = flipped(line.pos);
        for (const q of queue) {
          const move = resolve(p, q.from, q.to, q.promotion);
          if (!move) return [];
          p.play(move);
          p = flipped(p);
        }
        return pieceAt(p, square)?.color === colorOf(mine) ? targetsOf(p, square) : [];
      } catch {
        return []; // позиция при смене очереди недопустима (например, шах сопернику): премува нет
      }
    },

    /** Делает ход; null, если ход нелегален (в том числе превращение без выбора фигуры). */
    move(from: string, to: string, promotion?: PromotionType): MoveResult | null {
      const move = resolve(line.pos, from, to, promotion);
      if (!move) return null;
      const entry = play(line, move);
      maybeEvent(entry);
      return entry;
    },

    /** Ход в записи SAN (для готовых дебютов); false, если нелегален. */
    moveSan(san: string): boolean {
      const move = parseSan(line.pos, san) as NormalMove | undefined;
      if (!move) return false;
      maybeEvent(play(line, move));
      return true;
    },

    /** Откат одного полухода; null, если ходов нет. */
    undo(): MoveResult | null {
      let entry = line.entries.pop();
      if (!entry) return null;
      line.pos = line.snaps.pop()!;
      if (entry.skip) {
        // пропуск хода отменяется вместе с ходом, который его вызвал
        entry = line.entries.pop()!;
        line.pos = line.snaps.pop()!;
      }
      line.events = line.events.filter((e) => e.ply <= line.entries.length); // событие уходит вместе со своим ходом
      return entry;
    },

    /** Новая партия (по умолчанию с начальной позиции; `fen` может быть расстановкой шахмат 960). */
    reset(startFen?: string) {
      headers.clear();
      line = newLine(startFen ? positionFromFen(startFen) : Chess.default());
      if (startFen) tagStart(line.start);
    },

    /** Результат партии. */
    outcome: currentOutcome,

    /** Игрок `loser` сдаётся в любой момент; false, если партия уже окончена. */
    resign(loser: Color): boolean {
      if (this.outcome().over) return false;
      headers.set('Result', loser === 'w' ? '0-1' : '1-0');
      return true;
    },

    /** Ничья по соглашению игроков; false, если партия уже окончена. */
    agreeDraw(): boolean {
      if (this.outcome().over) return false;
      headers.set('Result', '1/2-1/2');
      return true;
    },

    /**
     * У `loser` вышло время; false, если партия уже окончена. Ничья, если у соперника только король
     * или король с одним конём или слоном.
     */
    flag(loser: Color): boolean {
      if (this.outcome().over) return false;
      const foe: Color = loser === 'w' ? 'b' : 'w';
      const army: Role[] = [];
      for (const sq of line.pos.board.occupied) {
        const p = line.pos.board.get(sq);
        if (p && colorOf(p.color) === foe && p.role !== 'king') army.push(p.role);
      }
      const cantMate = army.length === 0 || (army.length === 1 && (army[0] === 'knight' || army[0] === 'bishop'));
      headers.set('Result', cantMate ? '1/2-1/2' : foe === 'w' ? '1-0' : '0-1');
      headers.set('Termination', FORFEIT);
      return true;
    },

    /** Отменяет партию без единого хода; false, если ходы уже есть или партия окончена. */
    abort(): boolean {
      if (this.outcome().over || line.entries.length) return false;
      headers.set('Termination', ABANDONED);
      return true;
    },

    /** Снимает сдачу, ничью по соглашению или просрочку, ходы остаются; false, если снимать нечего. */
    reopen(): boolean {
      const result = headers.get('Result');
      if (!result || result === '*') return false;
      headers.delete('Result');
      headers.delete('Termination');
      return true;
    },

    /** Фора по времени в мс (заголовок PGN TimeOdds, "w180" — белым +180 секунд). */
    timeOdds(): Record<Color, number> {
      const m = /^([wb])(\d+)$/.exec(headers.get('TimeOdds') ?? '');
      return { w: m?.[1] === 'w' ? Number(m[2]) * 1000 : 0, b: m?.[1] === 'b' ? Number(m[2]) * 1000 : 0 };
    },
    setTimeOdds(color: Color, seconds: number) {
      if (seconds > 0) headers.set('TimeOdds', `${color}${seconds}`);
      else headers.delete('TimeOdds');
    },

    /** Контроль времени этой партии ("180+2"); null — без лимита. Лежит в PGN и сохраняется вместе с ней. */
    timeControl: (): string | null => headers.get('TimeControl') ?? null,
    setTimeControl(id: string) {
      if (/^\d+\+\d+$/.test(id)) headers.set('TimeControl', id);
      else headers.delete('TimeControl');
    },

    /** Потраченное время сторон в мс из сохранения; нет или битое — нули. */
    spent(): Record<Color, number> {
      const m = /^(\d+),(\d+)$/.exec(headers.get('ClockSpent') ?? '');
      return { w: Number(m?.[1] ?? 0), b: Number(m?.[2] ?? 0) };
    },
    setSpent({ w, b }: Record<Color, number>) {
      headers.set('ClockSpent', `${Math.round(w)},${Math.round(b)}`);
    },

    /** Взятые фигуры по цвету взявшего (p, n, b, r, q). */
    captured(): Record<Color, string[]> {
      const out: Record<Color, string[]> = { w: [], b: [] };
      for (const e of line.entries) if (e.captured) out[e.color].push(e.captured.type);
      return out;
    },

    /** Включает режим «Случайные события»; только пока ходов нет. */
    setEvents(on: boolean) {
      if (line.entries.length) return;
      if (on) headers.set('RandomEvents', 'on');
      else headers.delete('RandomEvents');
    },
    eventsOn,
    events: (): EventEntry[] => line.events,
    /** Сколько ходов пропустила каждая сторона: добавка времени за них не начисляется. */
    skipped(): Record<Color, number> {
      const out: Record<Color, number> = { w: 0, b: 0 };
      for (const e of line.entries) if (e.skip) out[e.color]++;
      return out;
    },

    /** Шаги партии с позициями до и после: для разбора. Пропуск хода — шаг-событие. `raw` — клетки так, как их называет движок. */
    steps(): Step[] {
      const out: Step[] = [];
      line.entries.forEach((e, i) => {
        if (e.skip) return;
        const event = line.events.find((x) => x.ply === i + 1);
        out.push({ type: 'move', before: fenOf(line.snaps[i]), after: event ? event.before : fenOf(line.snaps[i + 1] ?? line.pos), move: e });
        if (event) out.push({ type: 'event', before: event.before, after: event.event.fen, entry: event });
      });
      return out;
    },
    /** Начальная позиция партии. */
    startFen: () => fenOf(line.start),

    /** Партия для сохранения; восстанавливается через `load`. С событиями это JSON, без них обычный PGN. */
    save(): string {
      if (eventsOn()) {
        const steps: unknown[] = [];
        line.entries.forEach((e, i) => {
          if (e.skip) return;
          steps.push({ san: e.san });
          const event = line.events.find((x) => x.ply === i + 1);
          if (event) steps.push({ event: event.event });
        });
        return JSON.stringify({ v: 1, headers: Object.fromEntries(headers), start: fenOf(line.start), steps });
      }
      const tag = (k: string, v: string) => `[${k} "${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
      const tags = [...headers].map(([k, v]) => tag(k, v));
      if (!headers.has('Result')) tags.push(tag('Result', '*')); // обязательный тег PGN
      const blackFirst = line.start.turn === 'black';
      const first = line.start.fullmoves;
      const moves = line.entries.map((e, i) => {
        const ply = i + (blackFirst ? 1 : 0);
        const number = first + Math.floor(ply / 2);
        return ply % 2 === 0 ? `${number}. ${e.san}` : i === 0 ? `${number}... ${e.san}` : e.san;
      });
      const result = headers.get('Result') ?? '*';
      return (tags.length ? tags.join('\n') + '\n\n' : '') + [...moves, result].join(' ');
    },

    /** Загружает партию из `save` (или чужую PGN); false (и позиция не меняется), если запись битая. */
    load(text: string): boolean {
      try {
        const parsed = text.trimStart().startsWith('{') ? parseEvents(text) : parseMoves(text);
        if (!parsed) return false;
        headers.clear();
        for (const [k, v] of parsed.headers) headers.set(k, v);
        line = parsed.line;
        return true;
      } catch {
        return false;
      }
    },

    /** Клетка короля стороны, стоящей под шахом; иначе null. */
    checkSquare(): string | null {
      if (!line.pos.isCheck()) return null;
      const king = line.pos.board.kingOf(line.pos.turn);
      return king === undefined ? null : makeSquare(king);
    },
  };
}

export type Game = ReturnType<typeof createGame>;

interface Loaded {
  line: Line;
  headers: Map<string, string>;
}

/** Обычная запись PGN. Парсер молча пропускает мусор: непустой текст без ходов, тегов и результата считаем битым. */
function parseMoves(pgn: string): Loaded | null {
  const [game] = parsePgn(pgn, () => new Map());
  if (!game) return null;
  const line = newLine(startingPosition(game.headers).unwrap());
  for (const node of game.moves.mainline()) {
    const move = parseSan(line.pos, node.san) as NormalMove | undefined;
    if (!move) return null; // нелегальный ход: запись битая
    play(line, move);
  }
  if (!line.entries.length && !game.headers.size && !/^\s*(\*|1-0|0-1|1\/2-1\/2)?\s*$/.test(pgn)) return null;
  return { line, headers: game.headers };
}

/** Запись партии с событиями: ходы в SAN и события с результатом; события не разыгрываются заново, а проверяются. */
function parseEvents(text: string): Loaded | null {
  const data = JSON.parse(text) as { v?: unknown; headers?: unknown; start?: unknown; steps?: unknown };
  if (data.v !== 1 || typeof data.start !== 'string' || !Array.isArray(data.steps) || !data.headers || typeof data.headers !== 'object') return null;
  if (checkFen(data.start) !== null) return null;
  const headers = new Map<string, string>();
  for (const [k, v] of Object.entries(data.headers)) if (typeof v === 'string') headers.set(k, v);
  const line = newLine(positionFromFen(data.start));
  let moved = false; // событие бывает только сразу после хода
  for (const step of data.steps as Array<Record<string, unknown>>) {
    if (typeof step.san === 'string') {
      const move = parseSan(line.pos, step.san) as NormalMove | undefined;
      if (!move) return null;
      play(line, move);
      moved = true;
    } else if (isGameEvent(step.event)) {
      const event = step.event;
      const before = fenOf(line.pos);
      if (!moved || checkFen(event.fen) !== null || !eventMatches(before, event)) return null;
      applyEvent(line, { ply: line.entries.length, before, event });
      moved = false;
    } else return null;
  }
  return { line, headers };
}

/** SAN хода в позиции `fen`; клетки на случай, если ход не найден. */
export function sanFor(fen: string, move: { from: string; to: string; promotion?: string }): string {
  try {
    const pos = positionFromFen(fen);
    const m = resolve(pos, move.from, move.to, move.promotion as PromotionType | undefined);
    return m ? makeSan(pos, m) : move.from + move.to;
  } catch {
    return move.from + move.to;
  }
}

/** Мат, пат и нехватка материала в позиции: для оценок разбора без движка. */
export function positionStatus(fen: string): { turn: Color; checkmate: boolean; stalemate: boolean; insufficient: boolean } {
  const pos = positionFromFen(fen);
  return { turn: colorOf(pos.turn), checkmate: pos.isCheckmate(), stalemate: pos.isStalemate(), insufficient: pos.isInsufficientMaterial() };
}
