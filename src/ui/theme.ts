import './fonts.css';
import './theme.css';
import type { Theme } from '../game/settings';

/** Фон сцены и страницы под каждую тему. */
export const BACKGROUND: Record<Theme, number> = { dark: 0x1b1d22, light: 0xe6e0d2 };

/** Переключает CSS-переменные интерфейса; фон сцены ставит вызывающий код (`BACKGROUND`). */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.background = `#${BACKGROUND[theme].toString(16).padStart(6, '0')}`;
}
