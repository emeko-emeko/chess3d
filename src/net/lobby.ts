import { HOST } from './room';

interface Handlers {
  /** Сколько игроков сейчас в поиске, включая нас. */
  onWaiting(count: number): void;
  onMatch(room: string): void;
  onError(error: string): void;
}

/**
 * Ставит в очередь поиска соперника. Возвращает отмену: закрытие соединения убирает из очереди.
 * Переподключения нет: при обрыве игрок видит ошибку и запускает поиск заново.
 */
export function findOpponent(time: string, h: Handlers): () => void {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${HOST}/parties/lobby/main`);
  let done = false;
  const stop = () => {
    done = true;
    ws.close();
  };
  ws.onopen = () => ws.send(JSON.stringify({ type: 'find', time }));
  ws.onmessage = (e) => {
    let m: { type?: string; count?: number; room?: string; error?: string };
    try {
      m = JSON.parse(String(e.data));
    } catch {
      return;
    }
    if (done) return;
    if (m.type === 'waiting') h.onWaiting(m.count!);
    else if (m.type === 'match') {
      stop();
      h.onMatch(m.room!);
    } else if (m.type === 'error') {
      stop();
      h.onError(m.error!);
    }
  };
  ws.onclose = () => {
    if (done) return;
    done = true;
    h.onError('Нет связи с сервером поиска. Попробуйте ещё раз');
  };
  return stop;
}
