// Партии из поиска соперника: общие для сервера и браузера правила и формат идентификатора комнаты.
import { TIME_IDS, type TimeId } from './clock';

/** Время, доступное в поиске: без лимита в поиске нет. */
export const SEARCH_TIMES = TIME_IDS.filter((t): t is Exclude<TimeId, 'none'> => t !== 'none');

/** Партия из поиска отменяется, если первый ход не сделан за это время. */
export const FIRST_MOVE_MS = 30_000;

/** Время и режим «Случайные события» зашиты в идентификатор комнаты: сервер берёт их отсюда, а не от игроков. */
export const matchRoomId = (time: string, id: string, events = false) => `${events ? 'me' : 'm'}_${time.replace('+', '_')}_${id}`;

/** Контроль комнаты из поиска; null — обычная партия по ссылке. */
export function matchTime(room: string) {
  const m = /^me?_(\d+)_(\d+)_./.exec(room);
  return (m && SEARCH_TIMES.find((t) => t === `${m[1]}+${m[2]}`)) || null;
}

/** Партия из поиска со случайными событиями. */
export const matchEvents = (room: string) => matchTime(room) !== null && room.startsWith('me_');
