import { matchRoomId, SEARCH_TIMES } from '../src/game/match';

export type LobbyResult =
  | { ok: true; match: { ids: [string, string]; room: string } | null }
  | { ok: false; error: string };

/** Очередь поиска соперника, по одной на каждое время. Не знает про WebSocket; игрок — это идентификатор соединения. */
export function createLobby(newId: () => string = () => crypto.randomUUID()) {
  // Пара образуется сразу, поэтому на каждое время ждёт не больше одного игрока.
  const waiting = new Map<string, string>(); // время -> соединение

  function leave(id: string) {
    for (const [time, who] of waiting) if (who === id) waiting.delete(time);
  }

  function join(id: string, time: unknown): LobbyResult {
    const known = SEARCH_TIMES.find((t) => t === time);
    if (!known) return { ok: false, error: 'Неизвестный контроль времени' };
    leave(id); // повторный запрос заменяет прежний
    const other = waiting.get(known);
    if (!other) {
      waiting.set(known, id);
      return { ok: true, match: null };
    }
    waiting.delete(known);
    return { ok: true, match: { ids: [other, id], room: matchRoomId(known, newId()) } };
  }

  return { join, leave, count: () => waiting.size };
}
