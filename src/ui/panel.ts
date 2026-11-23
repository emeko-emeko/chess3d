import './panel.css';
import type { Color, Outcome } from '../game/game';
import { materialBalance } from '../game/material';

export interface PanelState {
  moves: string[]; // SAN по порядку
  captured: Record<Color, string[]>; // по цвету взявшего
  outcome: Outcome;
  /** Кто может сдаться и подпись кнопки; сторона без подписи — кнопки нет. */
  resign: Partial<Record<Color, string>>;
}

const REASON = {
  agreement: 'Ничья по соглашению',
  stalemate: 'Пат. Ничья',
  repetition: 'Ничья: троекратное повторение',
  insufficient: 'Ничья: недостаточно материала',
  fifty: 'Ничья: правило 50 ходов',
  draw: 'Ничья',
} as const;

export const resultText = (o: Outcome) => {
  if (!o.over) return '';
  const winner = o.winner === 'w' ? 'белые' : 'чёрные';
  if (o.reason === 'checkmate') return `Мат. Победили ${winner}`;
  if (o.reason === 'resign') return `Победили ${winner}: соперник сдался`;
  return REASON[o.reason];
};

// Иконки в духе chess.com: контур 2 px, без заливки, кроме флага (цвет стороны)
const ICON = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  fresh: '<path d="M12 5v14M5 12h14"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4.5h12l-3 4.2 3 4.3H6"/>',
};
const FLAG_FILL: Record<Color, string> = { w: '#f3ead7', b: '#1b1d22' };

/** Панель: список ходов, перевес материала и ряд кнопок-иконок (отмена, новая партия, сдача, ничья). */
export function createPanel(
  onUndo: () => void,
  onNew: () => void,
  setup: HTMLElement,
  onResign: (loser: Color) => void,
  onDraw: () => void,
) {
  const el = document.createElement('aside');
  el.className = 'panel';
  el.setAttribute('aria-label', 'Партия');

  const material = document.createElement('div');
  material.className = 'material';
  const list = document.createElement('ol');
  list.className = 'moves';
  list.setAttribute('aria-label', 'Ходы');

  /** Кнопка-иконка: подпись только в `aria-label` и подсказке. `inner` — содержимое SVG 24×24 или текст. */
  const iconButton = (label: string, inner: string, onClick: () => void, svg = true) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    if (svg) {
      b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
    } else {
      b.textContent = inner;
      b.classList.add('glyph');
    }
    b.addEventListener('click', onClick);
    return b;
  };
  const undo = iconButton('Отмена хода', ICON.undo, onUndo);
  const fresh = iconButton('Новая партия', ICON.fresh, onNew);
  const resignW = iconButton('', ICON.flag, () => onResign('w'));
  const resignB = iconButton('', ICON.flag, () => onResign('b'));
  resignW.querySelector('svg')!.style.fill = FLAG_FILL.w;
  resignB.querySelector('svg')!.style.fill = FLAG_FILL.b;
  const draw = iconButton('Предложить ничью', '½', onDraw, false);
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(undo, resignW, resignB, draw, fresh);

  const result = document.createElement('div');
  result.className = 'result';
  result.setAttribute('role', 'status'); // скринридер зачитает итог сам

  // На узком экране панель закрывает доску: по умолчанию свёрнута в одну кнопку (на широком кнопка скрыта CSS)
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.textContent = 'Меню';
  toggle.className = 'panel-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    toggle.setAttribute('aria-expanded', String(el.classList.toggle('open')));
  });

  el.append(toggle, setup, list, material, result, actions);
  document.body.appendChild(el);

  return {
    update({ moves, captured, outcome, resign }: PanelState) {
      for (const [btn, color] of [[resignW, 'w'], [resignB, 'b']] as const) {
        btn.hidden = !resign[color];
        btn.title = resign[color] ?? '';
        btn.setAttribute('aria-label', btn.title);
        btn.disabled = outcome.over;
      }
      draw.disabled = outcome.over;
      list.replaceChildren(
        ...Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => {
          const li = document.createElement('li');
          li.textContent = `${i + 1}. ${moves[2 * i]}${moves[2 * i + 1] ? ' ' + moves[2 * i + 1] : ''}`;
          return li;
        }),
      );
      list.scrollTop = list.scrollHeight;
      const lead = materialBalance(captured);
      material.hidden = lead === 0;
      material.textContent = lead === 0 ? '' : `Перевес ${lead > 0 ? 'белых' : 'чёрных'}: +${Math.abs(lead)}`;
      result.textContent = resultText(outcome);
      result.hidden = !outcome.over;
      // после сдачи в пустой партии кнопки нужны: undo снимает сдачу, «Новая партия» начинает заново
      undo.disabled = fresh.disabled = moves.length === 0 && !outcome.over;
    },
  };
}
