import { createClock, parseTimeControl, remaining, TIME_IDS, type TimeId } from '../src/game/clock';
import { checkFen, createGame, type Color, type PromotionType } from '../src/game/game';
import { FIRST_MOVE_MS } from '../src/game/match';

/** Ходы и действия игрока (вход в место — отдельно, через join). */
export type ActionMsg =
  | { type: 'move'; from: string; to: string; promotion?: PromotionType }
  | { type: 'resign' }
  | { type: 'offerDraw' }
  | { type: 'acceptDraw' };

/** Публичное состояние: токены мест сюда не входят, только занятость. */
export interface RoomState {
  fen: string;
  pgn: string;
  /** Занято ли место. Кто за ним сидит, не раскрывается. */
  seats: Record<Color, boolean>;
  over: boolean;
  /** Сторона, предложившая ничью; null, если предложения нет. */
  drawOffer: Color | null;
  /** Потраченное время сторон в мс на момент отправки. */
  spent: Record<Color, number>;
}

export type RoomResult = { ok: true; state: RoomState } | { ok: false; error: string };
export type JoinResult = { ok: true; seat: Color; token: string; state: RoomState } | { ok: false; error: string };

/**
 * Комната партии. Не знает про WebSocket.
 * Место занимает игрок и получает секретный токен, который выдаёт сервер. Токен виден только
 * своему соединению; по нему же возвращаются на место после переподключения.
 * Правила (легальность, исход) берутся из game/, поэтому подменённый клиентом ход отклоняется.
 */
export function createRoom(now: () => number = Date.now, rnd: () => number = Math.random) {
  const game = createGame(undefined, rnd); // события разыгрывает только сервер
  const clock = createClock(now);
  // Токены мест секретны: наружу уходит только занятость (см. state()).
  const tokens: Record<Color, string | null> = { w: null, b: null };
  let drawOffer: Color | null = null;
  let matched: TimeId | null = null; // время партии из поиска; null — партия по ссылке
  let abortAt: number | null = null; // срок первого хода в партии из поиска

  const state = (): RoomState => ({
    fen: game.fen(),
    pgn: game.save(),
    seats: { w: tokens.w !== null, b: tokens.b !== null },
    over: game.outcome().over,
    drawOffer,
    spent: clock.read(),
  });

  const seatOf = (token: string): Color | null =>
    tokens.w === token ? 'w' : tokens.b === token ? 'b' : null;

  /** Часы идут у ходящей стороны с первого хода белых до конца партии. */
  const runClock = () => clock.run(game.outcome().over || !game.history().length ? null : game.turn());

  /**
   * Мс до того, как партия кончится по времени: до первого хода — отмена партии из поиска, дальше — просрочка
   * ходящей стороны. null — ждать нечего.
   */
  function timeLeft(): number | null {
    if (game.outcome().over) return null;
    const plies = game.history().length;
    if (!plies) return abortAt === null ? null : Math.max(0, abortAt - now());
    const tc = parseTimeControl(game.timeControl());
    return tc ? remaining(tc, clock.read(), plies, undefined, game.skipped())[game.turn()] : null;
  }

  /** Отменяет партию или объявляет просрочку, если срок вышел; true — партия окончена этим вызовом. */
  function checkFlag(): boolean {
    if (timeLeft() !== 0) return false;
    drawOffer = null;
    if (!game.history().length) return game.abort();
    const side = game.turn();
    // Сервер мог проверить позже срока: потраченным считаем ровно весь запас стороны.
    const budget = remaining(parseTimeControl(game.timeControl())!, { w: 0, b: 0 }, game.history().length, undefined, game.skipped());
    clock.reset({ ...clock.read(), [side]: budget[side] });
    return game.flag(side);
  }

  /** Комната пары из поиска: время задано поиском, цвета случайные, на первый ход ограниченный срок. */
  function forMatch(time: TimeId, events = false) {
    matched = time;
    if (events) game.setEvents(true);
  }

  /** `time`, `start` (FEN расстановки 960) и `events` — от создателя комнаты (первого); чужая или битая позиция игнорируется, второй игрок режим не меняет. */
  function join(color?: Color, token?: string, time?: string, start?: string, events?: unknown): JoinResult {
    checkFlag();
    if (token) {
      const seat = seatOf(token);
      if (!seat) return { ok: false, error: 'Место не найдено' };
      return { ok: true, seat, token, state: state() };
    }
    const free = (c: Color) => tokens[c] === null;
    const first = free('w') && free('b');
    // в партии из поиска цвет решает сервер
    const wanted: Color | undefined = !matched ? color : first ? (rnd() < 0.5 ? 'w' : 'b') : undefined;
    const pick: Color | undefined = wanted ? (free(wanted) ? wanted : undefined) : (['w', 'b'] as Color[]).find(free);
    if (!pick) return { ok: false, error: 'Нет свободного места' };
    if (first) {
      if (start && !matched && start.length < 100 && checkFen(start) === null) game.reset(start);
      game.setTimeControl(matched ?? TIME_IDS.find((id) => id === time) ?? 'none');
      if (events === true && !matched) game.setEvents(true); // партия из поиска получила режим из идентификатора комнаты
      if (matched) abortAt = now() + FIRST_MOVE_MS;
    }
    const fresh = crypto.randomUUID();
    tokens[pick] = fresh;
    return { ok: true, seat: pick, token: fresh, state: state() };
  }

  function act(token: string, msg: ActionMsg): RoomResult {
    const fail = (error: string): RoomResult => ({ ok: false, error });
    const me = seatOf(token);
    if (!me) return fail('Вы не занимаете место в комнате');
    // Действие после срока не засчитывается: всем уходит итог по времени.
    if (checkFlag()) return { ok: true, state: state() };
    if (game.outcome().over) return fail('Партия окончена');

    switch (msg.type) {
      case 'move': {
        if (game.turn() !== me) return fail('Сейчас ход соперника');
        const m = game.move(msg.from, msg.to, msg.promotion);
        if (!m) return fail('Нелегальный ход');
        drawOffer = null;
        runClock();
        return { ok: true, state: state() };
      }
      case 'resign':
        game.resign(me);
        runClock();
        return { ok: true, state: state() };
      case 'offerDraw':
        drawOffer = me;
        return { ok: true, state: state() };
      case 'acceptDraw':
        if (!drawOffer || drawOffer === me) return fail('Нет предложения ничьи от соперника');
        game.agreeDraw();
        drawOffer = null;
        runClock();
        return { ok: true, state: state() };
    }
  }

  return { join, act, state, timeLeft, checkFlag, forMatch };
}

export type Room = ReturnType<typeof createRoom>;
