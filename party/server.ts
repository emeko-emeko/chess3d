import type * as Party from 'partykit/server';
import type { Color } from '../src/game/game';
import { createRoom, type ActionMsg } from './room';

const MAX_TOKEN_LENGTH = 64;

type ClientMsg = { type: 'join'; token?: string; color?: Color } | ActionMsg;

/**
 * Серверная комната на PartyKit: принимает JSON-сообщения, отдаёт их в room.ts,
 * рассылает публичное состояние всем. Токен места уходит только своему соединению.
 * shortcut: состояние в памяти, пропадает, когда комната усыплена; сохранять в storage, если понадобится возврат спустя часы.
 */
export default class ChessRoom implements Party.Server {
  private room = createRoom();
  /** Соединение -> токен места. */
  private tokens = new Map<string, string>();

  constructor(readonly party: Party.Room) {}

  onMessage(raw: string | ArrayBuffer | ArrayBufferView, sender: Party.Connection) {
    const fail = (error: string) => sender.send(JSON.stringify({ type: 'error', error }));

    let msg: ClientMsg;
    try {
      msg = JSON.parse(String(raw)) as ClientMsg;
    } catch {
      return fail('Битое сообщение');
    }

    if (msg.type === 'join') {
      if (msg.token !== undefined && (typeof msg.token !== 'string' || msg.token.length > MAX_TOKEN_LENGTH)) {
        return fail('Некорректный токен');
      }
      const r = this.room.join(msg.color, msg.token);
      if (!r.ok) return fail(r.error);
      this.tokens.set(sender.id, r.token);
      // Токен отдаём только этому соединению; остальным уходит лишь состояние без токенов.
      sender.send(JSON.stringify({ type: 'seat', seat: r.seat, token: r.token }));
      return this.party.broadcast(JSON.stringify({ type: 'state', state: r.state }));
    }

    const token = this.tokens.get(sender.id);
    if (!token) return fail('Сначала присоединитесь к комнате');

    const r = this.room.act(token, msg);
    if (!r.ok) return fail(r.error);
    this.party.broadcast(JSON.stringify({ type: 'state', state: r.state }));
  }

  onClose(conn: Party.Connection) {
    // Место не освобождаем: вернуться можно по токену.
    this.tokens.delete(conn.id);
  }
}
