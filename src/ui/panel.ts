import './panel.css';
import type { Color, Outcome } from '../game/game';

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

const resultText = (o: Outcome) => {
  if (!o.over) return '';
  const winner = o.winner === 'w' ? 'белые' : 'чёрные';
  if (o.reason === 'checkmate') return `Мат. Победили ${winner}`;
  if (o.reason === 'resign') return `Победили ${winner}: соперник сдался`;
  return REASON[o.reason];
};

// Взятые фигуры рисуем цветом самой фигуры: белые взяли чёрные, и наоборот.
const GLYPH: Record<Color, Record<string, string>> = {
  b: { q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
  w: { q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
};
const ORDER = 'qrbnp';

/** Панель: список ходов, взятые фигуры, «Отмена хода» и «Новая партия». */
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

  const resignW = button('', () => onResign('w'));
  const resignB = button('', () => onResign('b'));
  const draw = button('Предложить ничью', onDraw);
  const finish = document.createElement('div');
  finish.className = 'actions finish';
  finish.append(resignW, resignB, draw);

  const result = document.createElement('div');
  result.className = 'result';
  result.setAttribute('role', 'status'); // скринридер зачитает итог сам

  el.append(setup, byBlack, list, byWhite, result, finish, actions);
  document.body.appendChild(el);

  const glyphs = (color: Color, types: string[]) =>
    [...types].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((t) => GLYPH[color === 'w' ? 'b' : 'w'][t]).join('');

  return {
    update({ moves, captured, outcome, resign }: PanelState) {
      for (const [btn, color] of [[resignW, 'w'], [resignB, 'b']] as const) {
        btn.hidden = !resign[color];
        btn.textContent = resign[color] ?? '';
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
      byWhite.textContent = glyphs('w', captured.w);
      byBlack.textContent = glyphs('b', captured.b);
      result.textContent = resultText(outcome);
      result.hidden = !outcome.over;
      // после сдачи в пустой партии кнопки нужны: undo снимает сдачу, «Новая партия» начинает заново
      undo.disabled = fresh.disabled = moves.length === 0 && !outcome.over;
    },
  };
}
