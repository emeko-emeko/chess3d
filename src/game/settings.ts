import { DEFAULT_LEVEL, LEVELS } from '../ai/levels';
import type { Color } from './game';

export const THEMES = ['dark', 'light'] as const;
export type Theme = (typeof THEMES)[number];
/** Набор материалов доски и фигур; параметры лежат в `scene/styles.ts`. */
export const STYLE_IDS = ['classic', 'wood', 'marble'] as const;
export type StyleId = (typeof STYLE_IDS)[number];
/** Набор звуков ходов; сами звуки лежат в `audio/sounds.ts`. */
export const SOUND_SET_IDS = ['wood', 'soft'] as const;
export type SoundSetId = (typeof SOUND_SET_IDS)[number];
/** Фон-сцена вокруг доски; сами сцены лежат в `src/scenes/`. */
export const SCENE_IDS = ['none', 'living-room', 'tournament', 'space'] as const;
export type SceneId = (typeof SCENE_IDS)[number];

/** Контроль времени: "секунды+добавка" (как в PGN); подписи в `ui/setup.ts`. */
export const TIME_IDS = ['none', '60+0', '180+2', '300+0', '600+0', '900+10'] as const;
export type TimeId = (typeof TIME_IDS)[number];

/** Системная настройка «уменьшить движение»: тогда анимации фона по умолчанию выключены. */
const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface Settings {
  mode: 'pvp' | 'cpu';
  /** Выбор игрока; `random` разрешается в `human` при смене выбора и при новой партии. */
  side: Color | 'random';
  /** Цвет, за который играет человек против компьютера. */
  human: Color;
  /** Индекс в LEVELS. */
  level: number;
  sound: boolean;
  soundSet: SoundSetId;
  theme: Theme;
  style: StyleId;
  /** Подписи координат на рамке. */
  coords: boolean;
  /** Вдвоём: камера после хода поворачивается к стороне, которая ходит. */
  autoRotate: boolean;
  scene: SceneId;
  /** Живые детали фона (звёзды, листья, пар). */
  bgAnim: boolean;
  /** Действует с новой партии. */
  time: TimeId;
}

export const DEFAULT_SETTINGS: Settings = {
  mode: 'pvp', side: 'w', human: 'w', level: DEFAULT_LEVEL, sound: true, soundSet: 'wood', theme: 'dark', style: 'classic',
  coords: true, autoRotate: false, scene: 'none', bgAnim: !reducedMotion(), time: 'none',
};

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
      sound: raw?.sound !== false, // по умолчанию звук включён
      soundSet: SOUND_SET_IDS.find((id) => id === raw?.soundSet) ?? DEFAULT_SETTINGS.soundSet,
      theme: THEMES.find((t) => t === raw?.theme) ?? DEFAULT_SETTINGS.theme,
      style: STYLE_IDS.find((s) => s === raw?.style) ?? DEFAULT_SETTINGS.style,
      coords: raw?.coords !== false,
      autoRotate: raw?.autoRotate === true,
      scene: SCENE_IDS.find((id) => id === raw?.scene) ?? DEFAULT_SETTINGS.scene,
      bgAnim: typeof raw?.bgAnim === 'boolean' ? raw.bgAnim : DEFAULT_SETTINGS.bgAnim,
      time: TIME_IDS.find((id) => id === raw?.time) ?? DEFAULT_SETTINGS.time,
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
