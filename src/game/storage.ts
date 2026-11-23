import type { Game } from './game';

const KEY = 'chess3d.game';

// Только то, что нужно нам: в тестах подставляем Map-подобную заглушку.
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const defaultStore = (): Store | null => {
  try {
    return localStorage; // доступ может бросить в приватном режиме
  } catch {
    return null;
  }
};

/** Сохраняет партию; тихо ничего не делает, если хранилище недоступно или переполнено. */
export function persist(game: Game, store: Store | null = defaultStore()): void {
  try {
    store?.setItem(KEY, game.save());
  } catch {
    /* автосохранение не должно ломать игру */
  }
}

/** Восстанавливает сохранённую партию; false, если сохранения нет или оно битое (тогда запись удаляется). */
export function restore(game: Game, store: Store | null = defaultStore()): boolean {
  try {
    const pgn = store?.getItem(KEY);
    if (!pgn) return false;
    if (game.load(pgn)) return true;
    store?.removeItem(KEY);
  } catch {
    /* хранилище недоступно */
  }
  return false;
}
