import './fonts.css';
import './theme.css';
import type { Theme } from '../game/settings';

/** Фон сцены и страницы под каждую тему. */
export const BACKGROUND: Record<Theme, number> = { dark: 0x1d1a17, light: 0xe9e1d3 }; // тёплый графит и бумага «Шахматного клуба»

/** Переключает CSS-переменные интерфейса; фон сцены ставит вызывающий код (`BACKGROUND`). */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.background = `#${BACKGROUND[theme].toString(16).padStart(6, '0')}`;
}
