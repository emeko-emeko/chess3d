// Партии из поиска соперника: общие для сервера и браузера правила и формат идентификатора комнаты.
import { TIME_IDS, type TimeId } from './clock';

/** Время, доступное в поиске: без лимита в поиске нет. */
export const SEARCH_TIMES = TIME_IDS.filter((t): t is Exclude<TimeId, 'none'> => t !== 'none');

/** Партия из поиска отменяется, если первый ход не сделан за это время. */
export const FIRST_MOVE_MS = 30_000;

/** Время зашито в идентификатор комнаты: сервер берёт его отсюда, а не от игроков. */
export const matchRoomId = (time: string, id: string) => `m_${time.replace('+', '_')}_${id}`;

/** Контроль комнаты из поиска; null — обычная партия по ссылке. */
export function matchTime(room: string) {
  const m = /^m_(\d+)_(\d+)_./.exec(room);
  return (m && SEARCH_TIMES.find((t) => t === `${m[1]}+${m[2]}`)) || null;
}
