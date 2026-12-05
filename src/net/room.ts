import type { Color, PromotionType } from '../game/game';

/** Публичное состояние комнаты с сервера (без токенов). */
export interface RoomState {
  fen: string;
  pgn: string;
  seats: Record<Color, boolean>;
  over: boolean;
  drawOffer: Color | null;
  /** Потраченное время сторон в мс на момент отправки; часы считает сервер. */
  spent: Record<Color, number>;
}

/** Действия игрока, которые уходят на сервер. */
export type Action =
  | { type: 'move'; from: string; to: string; promotion?: PromotionType }
  | { type: 'resign' }
  | { type: 'offerDraw' }
  | { type: 'acceptDraw' };

interface Handlers {
  onSeat(seat: Color): void;
  onState(state: RoomState): void;
  onError(error: string): void;
  onStatus(text: string): void;
}

/** Адрес сервера PartyKit; в продакшене задаётся при сборке через VITE_PARTY_HOST. */
export const HOST: string = import.meta.env.VITE_PARTY_HOST ?? 'localhost:1999';

/** Адрес сайта: ссылка из приложения должна открываться у соперника в браузере. */
const SITE = 'https://chess3d-two.vercel.app/';
/** Так Tauri на Windows называет страницу собранного приложения. */
const APP_HOSTNAME = 'tauri.localhost';

type Page = Pick<Location, 'protocol' | 'hostname' | 'search' | 'href'>;

/** Адрес WebSocket сервера: в приложении страница по http, но связь с сервером должна быть защищённой. */
export function socketUrl(path: string, page: Page = location): string {
  const secure = page.protocol === 'https:' || page.hostname === APP_HOSTNAME;
  return `${secure ? 'wss' : 'ws'}://${HOST}${path}`;
}

/** Ссылка-приглашение в текущую комнату. */
export const inviteLink = (page: Page = location): string =>
  page.hostname === APP_HOSTNAME ? SITE + page.search : page.href;

const tokenKey = (room: string) => `chess3d-seat:${room}`;

// localStorage может быть недоступен (приватный режим, заблокированные данные сайта): тогда место не сохранится.
function readToken(room: string): string | null {
  try {
    return localStorage.getItem(tokenKey(room));
  } catch {
    return null;
  }
}
function writeToken(room: string, token: string | null) {
  try {
    if (token) localStorage.setItem(tokenKey(room), token);
    else localStorage.removeItem(tokenKey(room));
  } catch {
    /* без сохранения место потеряется при перезагрузке; игра при этом продолжается */
  }
}

/** Идентификатор комнаты из адреса `?room=...`; null, если это офлайн-партия. */
export function roomIdFromUrl(): string | null {
  return new URLSearchParams(location.search).get('room');
}

/** Новый случайный идентификатор комнаты (несекретный: место защищает токен). */
export const newRoomId = () => crypto.randomUUID().slice(0, 8);

/**
 * Подключение к комнате с переподключением. Токен места хранится отдельно для каждой комнаты,
 * чтобы вернуться на своё место по той же ссылке. `time` и `start` (FEN расстановки 960) — если комнату создаём мы.
 */
export function connectRoom(room: string, time: string, h: Handlers, start?: string, events = false) {
  let ws: WebSocket | null = null;
  let closed = false;
  let delay = 1000;

  const open = () => {
    ws = new WebSocket(socketUrl(`/parties/main/${room}`));
    ws.onopen = () => {
      delay = 1000;
      h.onStatus('Подключено');
      ws?.send(JSON.stringify({ type: 'join', token: readToken(room) ?? undefined, time, start, events }));
    };
    ws.onmessage = (e) => {
      let m: { type: string; [k: string]: unknown };
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (m.type === 'seat') {
        writeToken(room, m.token as string);
        h.onSeat(m.seat as Color);
      } else if (m.type === 'state') {
        h.onState(m.state as RoomState);
      } else if (m.type === 'error') {
        const error = m.error as string;
        // Токен устарел (комната пересоздана): забываем его и садимся заново.
        if (error === 'Место не найдено') {
          writeToken(room, null);
          ws?.send(JSON.stringify({ type: 'join', time, start, events }));
          return;
        }
        h.onError(error);
      }
    };
    ws.onclose = () => {
      if (closed) return;
      h.onStatus('Нет связи, переподключаем…');
      setTimeout(open, delay);
      delay = Math.min(delay * 2, 8000);
    };
  };
  open();

  return {
    send(action: Action): boolean {
      if (ws?.readyState !== WebSocket.OPEN) {
        h.onError('Нет связи с сервером');
        return false;
      }
      ws.send(JSON.stringify(action));
      return true;
    },
    close() {
      closed = true;
      ws?.close();
    },
  };
}
