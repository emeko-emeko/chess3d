import { matchRoomId, SEARCH_TIMES } from '../src/game/match';

export type LobbyResult =
  | { ok: true; match: { ids: [string, string]; room: string } | null }
  | { ok: false; error: string };

/** Очередь поиска соперника, по одной на каждое время и режим (с событиями или без). Не знает про WebSocket; игрок — это идентификатор соединения. */
export function createLobby(newId: () => string = () => crypto.randomUUID()) {
  // Пара образуется сразу, поэтому на каждое время ждёт не больше одного игрока.
  const waiting = new Map<string, string>(); // `время|события` -> соединение

  function leave(id: string) {
    for (const [key, who] of waiting) if (who === id) waiting.delete(key);
  }

  function join(id: string, time: unknown, events: unknown = false): LobbyResult {
    const known = SEARCH_TIMES.find((t) => t === time);
    if (!known) return { ok: false, error: 'Неизвестный контроль времени' };
    const withEvents = events === true;
    const key = `${known}|${withEvents}`;
    leave(id); // повторный запрос заменяет прежний
    const other = waiting.get(key);
    if (!other) {
      waiting.set(key, id);
      return { ok: true, match: null };
    }
    waiting.delete(key);
    return { ok: true, match: { ids: [other, id], room: matchRoomId(known, newId(), withEvents) } };
  }

  return { join, leave, count: () => waiting.size };
}
