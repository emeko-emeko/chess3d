import './panel.css';
import type { Color, Outcome } from '../game/game';

export interface PanelState {
  moves: string[]; // SAN по порядку
  captured: Record<Color, string[]>; // по цвету взявшего
  outcome: Outcome;
}

const REASON = {
  stalemate: 'Пат. Ничья',
  repetition: 'Ничья: троекратное повторение',
  insufficient: 'Ничья: недостаточно материала',
  fifty: 'Ничья: правило 50 ходов',
  draw: 'Ничья',
} as const;

const resultText = (o: Outcome) =>
  !o.over ? '' : o.reason === 'checkmate' ? `Мат. Победили ${o.winner === 'w' ? 'белые' : 'чёрные'}` : REASON[o.reason];

// Взятые фигуры рисуем цветом самой фигуры: белые взяли чёрные, и наоборот.
const GLYPH: Record<Color, Record<string, string>> = {
  b: { q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
  w: { q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
};
const ORDER = 'qrbnp';

/** Панель: список ходов, взятые фигуры, «Отмена хода» и «Новая партия». */
export function createPanel(onUndo: () => void, onNew: () => void) {
  const el = document.createElement('aside');
  el.className = 'panel';
  el.setAttribute('aria-label', 'Партия');

  const lost = (cls: string) => {
    const d = document.createElement('div');
    d.className = `captured ${cls}`;
    return d;
  };
  const byWhite = lost('by-white'); // взято белыми (чёрные фигуры)
  const byBlack = lost('by-black');
  const list = document.createElement('ol');
  list.className = 'moves';
  list.setAttribute('aria-label', 'Ходы');

  const button = (text: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };
  const undo = button('Отмена хода', onUndo);
  const fresh = button('Новая партия', onNew);
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(undo, fresh);

  const result = document.createElement('div');
  result.className = 'result';
  result.setAttribute('role', 'status'); // скринридер зачитает итог сам

  el.append(byBlack, list, byWhite, result, actions);
  document.body.appendChild(el);

  const glyphs = (color: Color, types: string[]) =>
    [...types].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((t) => GLYPH[color === 'w' ? 'b' : 'w'][t]).join('');

  return {
    update({ moves, captured, outcome }: PanelState) {
      list.replaceChildren(
        ...Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => {
          const li = document.createElement('li');
          li.textContent = `${i + 1}. ${moves[2 * i]}${moves[2 * i + 1] ? ' ' + moves[2 * i + 1] : ''}`;
          return li;
        }),
      );
      list.scrollTop = list.scrollHeight;
      byWhite.textContent = glyphs('w', captured.w);
      byBlack.textContent = glyphs('b', captured.b);
      result.textContent = resultText(outcome);
      result.hidden = !outcome.over;
      undo.disabled = moves.length === 0;
      fresh.disabled = moves.length === 0;
    },
  };
}
