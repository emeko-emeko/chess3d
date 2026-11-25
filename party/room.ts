import { createGame, type Color, type PromotionType } from '../src/game/game';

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
}

export type RoomResult = { ok: true; state: RoomState } | { ok: false; error: string };
export type JoinResult = { ok: true; seat: Color; token: string; state: RoomState } | { ok: false; error: string };

/**
 * Комната партии. Не знает про WebSocket.
 * Место занимает игрок и получает секретный токен, который выдаёт сервер. Токен виден только
 * своему соединению; по нему же возвращаются на место после переподключения.
 * Правила (легальность, исход) берутся из game/, поэтому подменённый клиентом ход отклоняется.
 */
export function createRoom() {
  const game = createGame();
  // Токены мест секретны: наружу уходит только занятость (см. state()).
  const tokens: Record<Color, string | null> = { w: null, b: null };
  let drawOffer: Color | null = null;

  const state = (): RoomState => ({
    fen: game.fen(),
    pgn: game.save(),
    seats: { w: tokens.w !== null, b: tokens.b !== null },
    over: game.outcome().over,
    drawOffer,
  });

  const seatOf = (token: string): Color | null =>
    tokens.w === token ? 'w' : tokens.b === token ? 'b' : null;

  function join(color?: Color, token?: string): JoinResult {
    if (token) {
      const seat = seatOf(token);
      if (!seat) return { ok: false, error: 'Место не найдено' };
      return { ok: true, seat, token, state: state() };
    }
    const free = (c: Color) => tokens[c] === null;
    const pick: Color | undefined = color ? (free(color) ? color : undefined) : (['w', 'b'] as Color[]).find(free);
    if (!pick) return { ok: false, error: 'Нет свободного места' };
    const fresh = crypto.randomUUID();
    tokens[pick] = fresh;
    return { ok: true, seat: pick, token: fresh, state: state() };
  }

  function act(token: string, msg: ActionMsg): RoomResult {
    const fail = (error: string): RoomResult => ({ ok: false, error });
    const me = seatOf(token);
    if (!me) return fail('Вы не занимаете место в комнате');
    if (game.outcome().over) return fail('Партия окончена');

    switch (msg.type) {
      case 'move': {
        if (game.turn() !== me) return fail('Сейчас ход соперника');
        const m = game.move(msg.from, msg.to, msg.promotion);
        if (!m) return fail('Нелегальный ход');
        drawOffer = null;
        return { ok: true, state: state() };
      }
      case 'resign':
        game.resign(me);
        return { ok: true, state: state() };
      case 'offerDraw':
        drawOffer = me;
        return { ok: true, state: state() };
      case 'acceptDraw':
        if (!drawOffer || drawOffer === me) return fail('Нет предложения ничьи от соперника');
        game.agreeDraw();
        drawOffer = null;
        return { ok: true, state: state() };
    }
  }

  return { join, act };
}

export type Room = ReturnType<typeof createRoom>;
