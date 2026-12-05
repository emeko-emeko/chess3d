import { routePartykitRequest, Server, type Connection } from 'partyserver';
import type { Color } from '../src/game/game';
import { matchEvents, matchTime } from '../src/game/match';
import { createLobby } from './lobby';
import { createRoom, type ActionMsg, type RoomState } from './room';

type ClientMsg = { type: 'join'; token?: string; color?: Color; time?: string; start?: string; events?: boolean } | ActionMsg;

interface Env {
  Main: DurableObjectNamespace<ChessRoom>;
  Lobby: DurableObjectNamespace<Lobby>;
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
  private flagTimer: ReturnType<typeof setTimeout> | null = null;

  onStart() {
    const time = matchTime(this.name);
    if (time) this.room.forMatch(time, matchEvents(this.name));
  }

  /** Рассылает состояние и заводит таймер на окончание времени ходящей стороны. */
  private publish(state: RoomState) {
    this.broadcast(JSON.stringify({ type: 'state', state }));
    this.armFlag();
  }

  private armFlag() {
    clearTimeout(this.flagTimer);
    const left = this.room.timeLeft();
    if (left === null) return;
    this.flagTimer = setTimeout(() => {
      if (this.room.checkFlag()) this.publish(this.room.state());
      else this.armFlag(); // таймер сработал чуть раньше часов
    }, left);
  }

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
      const r = this.room.join(msg.color, msg.token, msg.time, typeof msg.start === 'string' ? msg.start : undefined, msg.events);
      if (!r.ok) return fail(r.error);
      this.tokens.set(conn.id, r.token);
      // Токен отдаём только этому соединению; остальным уходит лишь состояние без токенов.
      conn.send(JSON.stringify({ type: 'seat', seat: r.seat, token: r.token }));
      return this.publish(r.state);
    }

    const token = this.tokens.get(conn.id);
    if (!token) return fail('Сначала присоединитесь к комнате');

    const r = this.room.act(token, msg);
    if (!r.ok) return fail(r.error);
    this.publish(r.state);
  }

  onClose(conn: Connection) {
    // Место не освобождаем: вернуться можно по токену.
    this.tokens.delete(conn.id);
  }
}

/**
 * Поиск соперника: один объект на всех (`/parties/lobby/main`). Принимает `{type:'find', time}`; паре отдаёт
 * `{type:'match', room}`, ожидающим — число игроков в поиске. Отмена поиска — закрытие соединения.
 */
export class Lobby extends Server<Env> {
  private lobby = createLobby();

  onMessage(conn: Connection, message: string | ArrayBuffer | ArrayBufferView) {
    let msg: { type?: unknown; time?: unknown; events?: unknown } | null;
    try {
      msg = JSON.parse(String(message));
    } catch {
      msg = null;
    }
    if (msg?.type !== 'find') return conn.send(JSON.stringify({ type: 'error', error: 'Битое сообщение' }));

    const r = this.lobby.join(conn.id, msg.time, msg.events);
    if (!r.ok) return conn.send(JSON.stringify({ type: 'error', error: r.error }));
    if (r.match) {
      const found = JSON.stringify({ type: 'match', room: r.match.room });
      for (const id of r.match.ids) this.getConnection(id)?.send(found);
    }
    this.announce();
  }

  onClose(conn: Connection) {
    this.lobby.leave(conn.id);
    this.announce();
  }

  onError(conn: Connection) {
    this.onClose(conn);
  }

  /** Сообщает всем, сколько игроков сейчас в поиске. */
  private announce() {
    this.broadcast(JSON.stringify({ type: 'waiting', count: this.lobby.count() }));
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return (await routePartykitRequest(request, env)) ?? new Response('Not found', { status: 404 });
  },
};
