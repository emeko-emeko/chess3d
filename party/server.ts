import { routePartykitRequest, Server, type Connection } from 'partyserver';
import type { Color } from '../src/game/game';
import { createRoom, type ActionMsg } from './room';

type ClientMsg = { type: 'join'; token?: string; color?: Color } | ActionMsg;

interface Env {
  Main: DurableObjectNamespace<ChessRoom>;
}

const MAX_TOKEN_LENGTH = 64;

/**
 * Комната партии на PartyServer (Durable Object). Принимает JSON-сообщения, отдаёт их в room.ts,
 * рассылает публичное состояние всем. Токен места уходит только своему соединению.
 * shortcut: состояние в памяти объекта, без hibernation; пропадает, когда Durable Object выгружен. Сохранять в storage, если понадобится возврат спустя часы.
 */
export class ChessRoom extends Server<Env> {
  private room = createRoom();
  /** Соединение -> токен места. */
  private tokens = new Map<string, string>();

  onMessage(conn: Connection, message: string | ArrayBuffer | ArrayBufferView) {
    const fail = (error: string) => conn.send(JSON.stringify({ type: 'error', error }));

    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(message)) as ClientMsg;
    } catch {
      return fail('Битое сообщение');
    }

    if (msg.type === 'join') {
      if (msg.token !== undefined && (typeof msg.token !== 'string' || msg.token.length > MAX_TOKEN_LENGTH)) {
        return fail('Некорректный токен');
      }
      const r = this.room.join(msg.color, msg.token);
      if (!r.ok) return fail(r.error);
      this.tokens.set(conn.id, r.token);
      // Токен отдаём только этому соединению; остальным уходит лишь состояние без токенов.
      conn.send(JSON.stringify({ type: 'seat', seat: r.seat, token: r.token }));
      return this.broadcast(JSON.stringify({ type: 'state', state: r.state }));
    }

    const token = this.tokens.get(conn.id);
    if (!token) return fail('Сначала присоединитесь к комнате');

    const r = this.room.act(token, msg);
    if (!r.ok) return fail(r.error);
    this.broadcast(JSON.stringify({ type: 'state', state: r.state }));
  }

  onClose(conn: Connection) {
    // Место не освобождаем: вернуться можно по токену.
    this.tokens.delete(conn.id);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return (await routePartykitRequest(request, env)) ?? new Response('Not found', { status: 404 });
  },
};
