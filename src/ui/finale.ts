import './finale.css';

export type FinaleKind = 'win' | 'lose' | 'draw';

/** Экранные эффекты конца партии: цветная виньетка по краям и надпись («Победа», «Поражение», «Ничья»). */
export function createFinaleOverlay() {
  const el = document.createElement('div');
  el.className = 'finale';
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true'); // итог читается скринридером из панели (role=status)
  const title = document.createElement('div');
  title.className = 'finale-title';
  const sub = document.createElement('div');
  sub.className = 'finale-sub';
  el.append(title, sub);
  document.body.appendChild(el);

  return {
    show(kind: FinaleKind, text: string, reason: string) {
      el.hidden = true;
      void el.offsetWidth; // перезапуск CSS-анимации при повторном показе
      el.className = `finale ${kind}`;
      title.textContent = text;
      sub.textContent = reason;
      el.hidden = false;
    },
    clear() {
      el.hidden = true;
    },
  };
}
