import './panel.css';
import type { Color, Outcome } from '../game/game';
import { formatClock, formatRemaining } from '../game/clock';
import { materialBalance } from '../game/material';
import { MARK_NAMES, type Mark } from '../game/review';

export interface PanelState {
  moves: string[]; // SAN по порядку
  captured: Record<Color, string[]>; // по цвету взявшего
  outcome: Outcome;
  turn: Color; // чей ход
  /** Кто может сдаться и подпись кнопки; сторона без подписи — кнопки нет. */
  resign: Partial<Record<Color, string>>;
  /** Подписи игроков: «Белые», «Вы», «Компьютер · Любитель». */
  names: Record<Color, string>;
  /** Чья карточка внизу (ближе к игроку). */
  bottom: Color;
  /** false в партии на время: отмена хода отключена. */
  canUndo: boolean;
  /** Открытый разбор: показанный ход, пометки по ходам и переход по нажатию. */
  review: { ply: number; marks: Array<Mark | null>; select(ply: number): void } | null;
  /** Режим событий: текст события под строкой вызвавшего хода (ключ — номер хода с 1). */
  notes?: Record<number, string>;
  /** Режим событий: перевес по фигурам на доске вместо взятых. */
  lead?: number;
}

const REASON = {
  agreement: 'Ничья по соглашению',
  stalemate: 'Пат. Ничья',
  repetition: 'Ничья: троекратное повторение',
  insufficient: 'Ничья: недостаточно материала',
  fifty: 'Ничья: правило 50 ходов',
  draw: 'Ничья',
  'timeout-material': 'Ничья: время вышло, а мат поставить нечем',
  aborted: 'Партия отменена: первый ход не сделан за 30 секунд',
} as const;

export const resultText = (o: Outcome) => {
  if (!o.over) return '';
  const winner = o.winner === 'w' ? 'белые' : 'чёрные';
  if (o.reason === 'checkmate') return `Мат. Победили ${winner}`;
  if (o.reason === 'resign') return `Победили ${winner}: соперник сдался`;
  if (o.reason === 'timeout') return `Победили ${winner}: у соперника вышло время`;
  return REASON[o.reason];
};

// Линейные иконки 24×24, штрих 1.5, цвет текста
const ICON = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  fresh: '<path d="M12 5v14M5 12h14"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4.5h12l-3 4.2 3 4.3H6"/>',
  draw: '<path d="M5 9h14M5 15h14"/>',
};

/** Силуэты фигур 24×24 для взятых и для кружка игрока. */
const PIECE: Record<string, string> = {
  p: '<circle cx="12" cy="7" r="3"/><path d="M9.5 10.5h5l1.5 6.5h-8zM6.5 18h11l.8 2.5H5.7z"/>',
  n: '<path d="M8 20.5h10.5l-.8-3.5c.3-3.8-.6-7.4-2.9-9.7L13.5 4l-1.2 2.2L8.6 8.8 6.5 13l1.8 1.3 3-1.8 1.2 1.1L9 17.2z"/>',
  b: '<path d="M12 3.5c2.6 1.8 4 3.9 4 6 0 1.9-1 3.2-2.3 3.9l1 3.6H9.3l1-3.6C9 12.7 8 11.4 8 9.5c0-2.1 1.4-4.2 4-6z"/><path d="M6.5 18h11l.8 2.5H5.7z"/>',
  r: '<path d="M7 4h2.2v2h1.7V4h2.2v2h1.7V4H17v4.5l-1.8 1.7V16H8.8v-5.8L7 8.5z"/><path d="M6.5 17h11l.8 3.5H5.7z"/>',
  q: '<circle cx="5" cy="7" r="1.5"/><circle cx="12" cy="4.5" r="1.5"/><circle cx="19" cy="7" r="1.5"/><path d="M5.5 9l2.3 7h8.4l2.3-7-3.6 3L12 6.5 9.1 12z"/><path d="M6.5 17h11l.8 3.5H5.7z"/>',
  k: '<path d="M11.2 2.5h1.6v1.7h1.7v1.6h-1.7v2H11.2v-2H9.5V4.2h1.7z"/><path d="M12 8c3.5 0 5.5 1.7 5.5 3.8 0 1.5-1 2.8-2.2 3.7l.7 1H8l.7-1C7.5 14.6 6.5 13.3 6.5 11.8 6.5 9.7 8.5 8 12 8z"/><path d="M6.5 17.5h11l.8 3H5.7z"/>',
};
const pieceSvg = (type: string, color: Color, size: number) =>
  `<svg class="piece ${color}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${PIECE[type]}</svg>`;
const LOW_TIME_MS = 20000; // остаток меньше этого — время красным
const ORDER = 'qrbnp';
const NAME_OF: Record<string, string> = { q: 'ферзь', r: 'ладья', b: 'слон', n: 'конь', p: 'пешка' };

/** Карточка игрока: фигура его цвета, имя, взятые им фигуры с перевесом и время. */
function playerCard() {
  const el = document.createElement('section');
  el.className = 'player';
  el.innerHTML =
    '<span class="avatar"></span><span class="name"></span><span class="time"></span><span class="taken"></span>';
  const [avatar, name, time, taken] = Array.from(el.children) as HTMLElement[];
  return { el, avatar, name, time, taken };
}

/** Панель: карточки игроков сверху и снизу, бланк ходов, итог, кнопки и настройки. */
export function createPanel(
  onUndo: () => void,
  onNew: () => void,
  setup: HTMLElement,
  onResign: (loser: Color) => void,
  onDraw: () => void,
  onReview: () => void,
) {
  const el = document.createElement('aside');
  el.className = 'panel';
  el.setAttribute('aria-label', 'Партия');

  // для скринридера: чей ход (визуально это подсветка карточки)
  const turn = document.createElement('div');
  turn.className = 'sr-only';
  turn.setAttribute('aria-live', 'polite');

  const top = playerCard();
  const bottom = playerCard();

  // Бланк записи: номер хода, белые, чёрные
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  const list = document.createElement('ol');
  list.setAttribute('aria-label', 'Ходы');
  sheet.append(list);

  const result = document.createElement('div');
  result.className = 'result';
  const summary = document.createElement('p');
  summary.setAttribute('role', 'status'); // скринридер зачитает итог сам
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'primary';
  again.textContent = 'Новая партия';
  again.addEventListener('click', onNew);
  const analyse = document.createElement('button');
  analyse.type = 'button';
  analyse.className = 'secondary';
  analyse.textContent = 'Разбор';
  analyse.addEventListener('click', onReview);
  result.append(summary, again, analyse);

  /** Кнопка-иконка с подписью под ней. */
  const iconButton = (label: string, inner: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = label;
    b.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg><span class="caption">${label}</span>`;
    b.addEventListener('click', onClick);
    return b;
  };
  const undo = iconButton('Отмена', ICON.undo, onUndo);
  const resignW = iconButton('Сдаться', ICON.flag, () => onResign('w'));
  const resignB = iconButton('Сдаться', ICON.flag, () => onResign('b'));
  const draw = iconButton('Ничья', ICON.draw, onDraw);
  const fresh = iconButton('Новая', ICON.fresh, onNew);
  undo.setAttribute('aria-label', 'Отмена хода');
  fresh.setAttribute('aria-label', 'Новая партия');
  draw.setAttribute('aria-label', 'Предложить ничью');
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(undo, resignW, resignB, draw, fresh);

  // Телефон: панель сворачивается в одну полоску, чтобы не закрывать доску
  const fold = document.createElement('button');
  fold.type = 'button';
  fold.className = 'fold';
  fold.setAttribute('aria-expanded', 'true');
  fold.innerHTML = '<span class="fold-grip" aria-hidden="true"></span><span class="fold-label">Свернуть меню</span>';
  fold.addEventListener('click', () => {
    const collapsed = el.toggleAttribute('data-collapsed');
    document.body.toggleAttribute('data-panel-collapsed', collapsed);
    fold.setAttribute('aria-expanded', String(!collapsed));
    fold.querySelector('.fold-label')!.textContent = collapsed ? 'Меню' : 'Свернуть меню';
  });

  el.append(fold, turn, top.el, sheet, result, bottom.el, actions, setup);
  document.body.appendChild(el);

  let cards: Record<Color, ReturnType<typeof playerCard>> = { w: bottom, b: top };

  return {
    update({ moves, captured, outcome, turn: side, resign, names, bottom: near, canUndo, review, notes = {}, lead: boardLead }: PanelState) {
      cards = near === 'w' ? { w: bottom, b: top } : { w: top, b: bottom };
      const running = outcome.over ? null : side;
      turn.textContent = running ? (side === 'w' ? 'Ход белых' : 'Ход чёрных') : '';
      const lead = boardLead ?? materialBalance(captured);
      for (const c of ['w', 'b'] as const) {
        const card = cards[c];
        card.el.dataset.active = String(running === c);
        card.avatar.innerHTML = pieceSvg('k', c, 22);
        card.name.textContent = names[c];
        const foe: Color = c === 'w' ? 'b' : 'w';
        const sorted = [...captured[c]].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
        const plus = (c === 'w' ? lead > 0 : lead < 0) ? `<span class="lead">+${Math.abs(lead)}</span>` : '';
        card.taken.innerHTML = sorted.map((t) => pieceSvg(t, foe, 16)).join('') + plus; // пусто — просто пусто
        card.taken.setAttribute('aria-label', sorted.length ? `Взято: ${sorted.map((t) => NAME_OF[t]).join(', ')}` : 'Ничего не взято');
      }
      for (const [btn, color] of [[resignW, 'w'], [resignB, 'b']] as const) {
        btn.hidden = !resign[color];
        btn.title = resign[color] ?? '';
        btn.setAttribute('aria-label', btn.title);
        btn.querySelector('.caption')!.textContent = resign[color] ?? '';
        btn.disabled = outcome.over;
      }
      draw.disabled = outcome.over;
      /** Ячейка хода; в разборе — кнопка с пометкой, ведущая к этому ходу. */
      const cell = (ply: number) => {
        const san = moves[ply - 1] ?? '';
        if (!review || !san) {
          const s = document.createElement('span');
          s.textContent = san;
          return s;
        }
        const mark = review.marks[ply - 1];
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.ply = String(ply);
        b.dataset.mark = mark ?? '';
        b.textContent = san + (mark ?? '');
        if (mark) b.title = MARK_NAMES[mark];
        if (mark) b.setAttribute('aria-label', `${san}, ${MARK_NAMES[mark].toLowerCase()}`);
        if (ply === review.ply) b.setAttribute('aria-current', 'step');
        b.addEventListener('click', () => review.select(ply));
        return b;
      };
      // список строится заново: фокус клавиатуры возвращаем на тот же ход
      const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.ply : undefined;
      const scroll = list.scrollTop;
      list.replaceChildren(
        ...Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => {
          const li = document.createElement('li');
          const n = document.createElement('span');
          n.className = 'n';
          n.textContent = String(i + 1);
          li.append(n, cell(2 * i + 1), cell(2 * i + 2));
          if (!review && 2 * i + 2 >= moves.length) li.className = 'last';
          // событие, вызванное одним из ходов этой строки, — отдельная строка под ней
          const text = [notes[2 * i + 1], notes[2 * i + 2]].filter(Boolean);
          return text.length ? [li, ...text.map((t) => Object.assign(document.createElement('li'), { className: 'event', textContent: `✦ ${t}` }))] : [li];
        }).flat(),
      );
      sheet.hidden = !moves.length;
      if (review) {
        list.scrollTop = scroll;
        // прокручиваем только список: scrollIntoView увёл бы и панель
        const current = list.querySelector('[aria-current]');
        if (current) {
          const c = current.getBoundingClientRect();
          const box = list.getBoundingClientRect();
          list.scrollTop += Math.min(0, c.top - box.top) + Math.max(0, c.bottom - box.bottom);
        }
        if (focused) list.querySelector<HTMLElement>(`[data-ply="${focused}"]`)?.focus({ preventScroll: true });
      } else list.scrollTop = list.scrollHeight;
      summary.textContent = resultText(outcome);
      result.hidden = !outcome.over || !!review;
      analyse.hidden = !moves.length;
      again.hidden = outcome.over && outcome.reason === 'aborted'; // онлайн: выход есть вверху панели
      // после сдачи в пустой партии кнопки нужны: undo снимает сдачу, «Новая партия» начинает заново
      fresh.disabled = moves.length === 0 && !outcome.over;
      undo.disabled = !canUndo || !!review || fresh.disabled;
    },
    /** Время игроков: потраченное или, при `countdown`, остаток. */
    clock(ms: Record<Color, number>, countdown: boolean) {
      for (const c of ['w', 'b'] as const) {
        cards[c].time.textContent = (countdown ? formatRemaining : formatClock)(ms[c]);
        cards[c].time.toggleAttribute('data-low', countdown && ms[c] < LOW_TIME_MS);
      }
    },
  };
}
