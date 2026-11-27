import './promotion.css';
import type { Color, PromotionType } from '../game/game';

const CHOICES: { type: PromotionType; label: string; glyph: Record<Color, string> }[] = [
  { type: 'q', label: 'Ферзь', glyph: { w: '♕', b: '♛' } },
  { type: 'r', label: 'Ладья', glyph: { w: '♖', b: '♜' } },
  { type: 'b', label: 'Слон', glyph: { w: '♗', b: '♝' } },
  { type: 'n', label: 'Конь', glyph: { w: '♘', b: '♞' } },
];

let dismiss: (() => void) | null = null;

/** Закрывает открытый диалог как отменённый (например, вышло время). */
export const closePromotion = () => dismiss?.();

/** Диалог выбора фигуры при превращении. null — отмена (клик мимо или Esc): ход не делается. */
export function askPromotion(color: Color): Promise<PromotionType | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'promo-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Превращение пешки: выберите фигуру');
    const box = document.createElement('div');
    box.className = 'promo-box';

    const close = (value: PromotionType | null) => {
      window.removeEventListener('keydown', onKey, true);
      overlay.remove();
      dismiss = null;
      resolve(value);
    };
    dismiss = () => close(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      e.stopPropagation();
      close(null);
    };

    for (const c of CHOICES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const glyph = document.createElement('span');
      glyph.className = 'glyph';
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = c.glyph[color];
      btn.append(glyph, c.label);
      btn.addEventListener('click', () => close(c.type));
      box.appendChild(btn);
    }
    overlay.appendChild(box);
    overlay.addEventListener('pointerdown', (e) => {
      if (e.target === overlay) close(null);
    });
    window.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    box.querySelector('button')?.focus();
  });
}
