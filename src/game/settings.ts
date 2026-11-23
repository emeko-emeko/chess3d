import { DEFAULT_LEVEL, LEVELS } from '../ai/levels';
import type { Color } from './game';

export interface Settings {
  mode: 'pvp' | 'cpu';
  /** Выбор игрока; `random` разрешается в `human` при смене выбора и при новой партии. */
  side: Color | 'random';
  /** Цвет, за который играет человек против компьютера. */
  human: Color;
  /** Индекс в LEVELS. */
  level: number;
}

export const DEFAULT_SETTINGS: Settings = { mode: 'pvp', side: 'w', human: 'w', level: DEFAULT_LEVEL };

const KEY = 'chess3d.settings';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStore = (): Store | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export const resolveHuman = (side: Settings['side'], rnd: () => number = Math.random): Color =>
  side === 'random' ? (rnd() < 0.5 ? 'w' : 'b') : side;

const isColor = (v: unknown): v is Color => v === 'w' || v === 'b';

/** Читает настройки; всё неверное заменяется значением по умолчанию. */
export function loadSettings(store: Store | null = defaultStore()): Settings {
  try {
    const raw = JSON.parse(store?.getItem(KEY) ?? 'null') as Partial<Settings> | null;
    const side = raw?.side === 'random' || isColor(raw?.side) ? raw.side : DEFAULT_SETTINGS.side;
    const level = raw?.level;
    return {
      mode: raw?.mode === 'cpu' ? 'cpu' : 'pvp',
      side,
      human: isColor(raw?.human) ? raw.human : resolveHuman(side),
      level: Number.isInteger(level) && level! >= 0 && level! < LEVELS.length ? level! : DEFAULT_LEVEL,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings, store: Store | null = defaultStore()): void {
  try {
    store?.setItem(KEY, JSON.stringify(s));
  } catch {
    /* настройки не должны ломать игру */
  }
}
