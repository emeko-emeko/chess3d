import './menu.css';
import type { Color } from '../game/game';
import { POSITIONS_960, random960 } from '../game/chess960';
import { OPENINGS, type Opening } from '../game/openings';
import type { OddsPiece, PieceOdds } from '../game/handicap';
import { createSearch } from './search';

export interface MenuDeps {
  /** Есть начатая неоконченная партия. */
  canContinue: () => boolean;
  onNew: (mode: 'cpu' | 'pvp') => void;
  /** Новая партия с форой: фигурой и (или) временем. */
  onHandicap: (mode: 'cpu' | 'pvp', odds: { piece: PieceOdds | null; time: { color: Color; seconds: number } | null }) => void;
  /** Новая партия, начатая с готового дебюта. */
  onOpening: (mode: 'cpu' | 'pvp', opening: Opening) => void;
  /** Шахматы 960: расстановка `n`; `link` — комната для игры по ссылке. */
  on960: (mode: 'cpu' | 'pvp' | 'link', n: number) => void;
  onEditor: () => void;
  onImport: () => void;
  onLink: () => void;
  onMatch: (room: string) => void;
}

/** Главное меню: стартовый экран поверх сцены и кнопка «Меню» для возврата. Пункты новых режимов добавляются в `items`. */
export function createMenu({ canContinue, onNew, onOpening, onHandicap, on960, onEditor, onImport, onLink, onMatch }: MenuDeps) {
  const el = document.createElement('div');
  el.className = 'menu';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Главное меню');
  el.hidden = true;
  const box = document.createElement('div');
  box.className = 'menu-box';
  const title = document.createElement('h1');
  title.textContent = 'Chess 3D';
  box.append(title);

  const button = (text: string, onClick: () => void, primary = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    if (primary) b.className = 'primary';
    b.addEventListener('click', onClick);
    box.append(b);
    return b;
  };
  const resume = button('Продолжить', () => close(), true);
  button('Против компьютера', () => onNew('cpu'));
  button('Вдвоём на одном экране', () => onNew('pvp'));
  // С готового дебюта: выбор из списка или случайный, затем режим
  const openings = document.createElement('details');
  openings.className = 'menu-section';
  const summary = document.createElement('summary');
  summary.textContent = 'С готового дебюта';
  const pick = document.createElement('select');
  pick.setAttribute('aria-label', 'Дебют');
  pick.add(new Option('Случайный дебют', 'random'));
  OPENINGS.forEach((o, i) => pick.add(new Option(o.name, String(i))));
  const chosen = () => OPENINGS[pick.value === 'random' ? Math.floor(Math.random() * OPENINGS.length) : Number(pick.value)];
  const row = document.createElement('div');
  for (const [text, mode] of [['Против компьютера', 'cpu'], ['Вдвоём', 'pvp']] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => onOpening(mode, chosen()));
    row.append(b);
  }
  openings.append(summary, pick, row);
  box.append(openings);
  // Фора: фигурой и временем
  const handicap = document.createElement('details');
  handicap.className = 'menu-section';
  const hSummary = document.createElement('summary');
  hSummary.textContent = 'Фора';
  const field = (label: string, options: Array<[string, string]>) => {
    const row = document.createElement('label');
    row.textContent = label;
    const select = document.createElement('select');
    for (const [value, text] of options) select.add(new Option(text, value));
    row.append(select);
    handicap.append(row);
    return select;
  };
  const pieceNames: Record<OddsPiece, string> = { n: 'коня', r: 'ладьи', q: 'ферзя' };
  const sides: Record<Color, string> = { w: 'Белые', b: 'Чёрные' };
  const pieceOptions: Array<[string, string]> = [['', 'Без форы']];
  for (const c of ['w', 'b'] as const) for (const p of ['n', 'r', 'q'] as const) pieceOptions.push([c + p, `${sides[c]} без ${pieceNames[p]}`]);
  const timeOptions: Array<[string, string]> = [['', 'Без форы']];
  for (const c of ['w', 'b'] as const) for (const min of [1, 3, 5]) timeOptions.push([`${c}${min * 60}`, `${sides[c]}: +${min} мин`]);
  handicap.prepend(hSummary);
  const pieceSelect = field('Фора фигурой', pieceOptions);
  const timeSelect = field('Фора по времени (если выбран контроль времени)', timeOptions);
  const hRow = document.createElement('div');
  for (const [text, mode] of [['Против компьютера', 'cpu'], ['Вдвоём', 'pvp']] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => {
      const pv = pieceSelect.value;
      const tv = timeSelect.value;
      onHandicap(mode, {
        piece: pv ? { color: pv[0] as Color, piece: pv[1] as OddsPiece } : null,
        time: tv ? { color: tv[0] as Color, seconds: Number(tv.slice(1)) } : null,
      });
    });
    hRow.append(b);
  }
  handicap.append(hRow);
  box.append(handicap);
  // Шахматы 960: номер расстановки или случайная
  const fischer = document.createElement('details');
  fischer.className = 'menu-section';
  const fSummary = document.createElement('summary');
  fSummary.textContent = 'Шахматы 960';
  const fLabel = document.createElement('label');
  fLabel.textContent = `Номер расстановки (0–${POSITIONS_960 - 1}), пусто — случайная`;
  const fNumber = document.createElement('input');
  fNumber.type = 'number';
  fNumber.min = '0';
  fNumber.max = String(POSITIONS_960 - 1);
  fNumber.placeholder = 'Случайная';
  fLabel.append(fNumber);
  const fRow = document.createElement('div');
  for (const [text, mode] of [['Против компьютера', 'cpu'], ['Вдвоём', 'pvp'], ['По ссылке', 'link']] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => {
      const typed = fNumber.value.trim();
      const n = typed === '' ? random960() : Number(typed);
      if (!Number.isInteger(n) || n < 0 || n >= POSITIONS_960) return fNumber.setCustomValidity('Нужно целое число от 0 до 959'), fNumber.reportValidity();
      fNumber.setCustomValidity('');
      on960(mode, n);
    });
    fRow.append(b);
  }
  fischer.append(fSummary, fLabel, fRow);
  box.append(fischer);
  button('Конструктор позиции', onEditor);
  button('Разобрать партию (PGN, FEN)', onImport);
  button('Играть по ссылке', onLink);
  box.append(createSearch(onMatch));
  el.append(box);

  /** `full` — стартовый экран на весь экран; иначе окно поверх партии. */
  const open = (full = false) => {
    el.classList.toggle('full', full);
    resume.textContent = canContinue() ? 'Продолжить' : 'К доске';
    el.hidden = false;
    toggle.hidden = true;
    (box.querySelector('button.primary') as HTMLElement).focus();
  };
  const close = () => {
    el.hidden = true;
    toggle.hidden = false;
  };

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'menu-toggle';
  toggle.textContent = '☰ Меню';
  toggle.addEventListener('click', () => open());

  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || document.querySelector('.promo-overlay') || document.body.classList.contains('editing')) return; // Esc диалога превращения не наш
    if (el.hidden) open();
    else close();
  });
  document.body.append(el, toggle);
  return { open, close };
}
