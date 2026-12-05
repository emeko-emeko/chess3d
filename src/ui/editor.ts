import './editor.css';
import * as THREE from 'three';
import { checkFen } from '../game/game';
import { BOARD_TOP, positionToSquare } from '../scene/squares';

type Mode = 'cpu' | 'pvp';

interface Deps {
  dom: HTMLElement;
  camera: THREE.Camera;
  /** Позиция изменилась: перерисовать доску. */
  onChange: (fen: string) => void;
  /** Играть с этой позиции (проверенной). */
  onPlay: (mode: Mode, fen: string) => void;
  onClose: () => void;
}

const GLYPH: Record<string, string> = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙', k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};
const NAME: Record<string, string> = { k: 'король', q: 'ферзь', r: 'ладья', b: 'слон', n: 'конь', p: 'пешка' };
const FILES = 'abcdefgh';
const TAP_SLOP_PX = 8;

/** Проверка позиции перед игрой; null — всё в порядке. Один король на сторону, пешки не на крайних рядах, нет шаха стороне без хода. */
export function checkPosition(fen: string): string | null {
  switch (checkFen(fen)) {
    case null: return null;
    case 'kings': return 'Нужен ровно один король каждого цвета';
    case 'backrank': return 'Пешки не могут стоять на первой и восьмой горизонталях';
    case 'check': return 'Королю стороны, которая не ходит, угрожает шах';
    case 'material': return 'Слишком много фигур для восьми пешек: такой материал невозможен в партии';
    default: return 'Такая позиция невозможна';
  }
}

/** Конструктор позиции: палитра фигур, клик по клетке ставит фигуру; готовую позицию можно играть. */
export function createEditor({ dom, camera, onChange, onPlay, onClose }: Deps) {
  const cells = new Map<string, string>(); // клетка -> символ FEN
  let turn: 'w' | 'b' = 'w';
  let brush = 'P'; // символ или '' — ластик
  let isOpen = false;

  const el = document.createElement('aside');
  el.className = 'editor';
  el.hidden = true;
  el.setAttribute('aria-label', 'Конструктор позиции');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');

  const fen = () => {
    const rows: string[] = [];
    for (let rank = 8; rank >= 1; rank--) {
      let row = '';
      let gap = 0;
      for (const f of FILES) {
        const ch = cells.get(f + rank);
        if (ch) {
          row += (gap || '') + ch;
          gap = 0;
        } else gap++;
      }
      rows.push(row + (gap || ''));
    }
    return `${rows.join('/')} ${turn} ${rights() || '-'} - 0 1`;
  };

  /** Права на рокировку (X-FEN): король на своей горизонтали, права дают крайние ладьи по обе стороны от него. Подходит и для 960. */
  const rights = () => {
    let out = '';
    for (const [king, rook, rank, side] of [['K', 'R', 1, 'w'], ['k', 'r', 8, 'b']] as const) {
      const files = [...FILES].filter((f) => cells.get(f + rank) === king);
      if (files.length !== 1) continue;
      const k = FILES.indexOf(files[0]);
      const rooks = [...FILES].map((f, i) => (cells.get(f + rank) === rook ? i : -1)).filter((i) => i >= 0);
      const letters = side === 'w' ? ['K', 'Q'] : ['k', 'q'];
      if (rooks.some((i) => i > k)) out += letters[0];
      if (rooks.some((i) => i < k)) out += letters[1];
    }
    return out;
  };

  const load = (text: string): boolean => {
    const [placement] = text.trim().split(/\s+/);
    const rows = placement.split('/');
    if (rows.length !== 8) return false;
    const next = new Map<string, string>();
    for (let i = 0; i < 8; i++) {
      let file = 0;
      for (const c of rows[i]) {
        if (/[1-8]/.test(c)) file += Number(c);
        else if (/[KQRBNPkqrbnp]/.test(c) && file < 8) next.set(FILES[file++] + (8 - i), c);
        else return false;
      }
      if (file !== 8) return false;
    }
    cells.clear();
    next.forEach((v, k) => cells.set(k, v));
    turn = text.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
    return true;
  };

  const refresh = () => {
    turnSelect.value = turn;
    fenInput.value = fen();
    onChange(fen());
  };

  // палитра
  const palette = document.createElement('div');
  palette.className = 'editor-palette';
  const brushes: HTMLButtonElement[] = [];
  const brushButton = (ch: string, label: string, text: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => {
      brush = ch;
      brushes.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
    brushes.push(b);
    palette.append(b);
    return b;
  };
  for (const set of ['KQRBNP', 'kqrbnp']) for (const ch of set) brushButton(ch, `${ch === ch.toUpperCase() ? 'Белый' : 'Чёрный'} ${NAME[ch.toLowerCase()]}`, GLYPH[ch]);
  brushButton('', 'Ластик', '⌫');
  brushes[5].setAttribute('aria-pressed', 'true');

  const turnSelect = document.createElement('select');
  turnSelect.setAttribute('aria-label', 'Чей ход');
  turnSelect.add(new Option('Ход белых', 'w'));
  turnSelect.add(new Option('Ход чёрных', 'b'));
  turnSelect.addEventListener('change', () => {
    turn = turnSelect.value as 'w' | 'b';
    refresh();
  });

  const fenInput = document.createElement('input');
  fenInput.type = 'text';
  fenInput.setAttribute('aria-label', 'FEN');
  fenInput.spellcheck = false;
  const button = (text: string, onClick: () => void, cls = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    if (cls) b.className = cls;
    b.addEventListener('click', onClick);
    return b;
  };
  const say = (t: string) => (status.textContent = t);
  const play = (mode: Mode) => {
    const error = checkPosition(fen());
    if (error) return say(error);
    say('');
    onPlay(mode, fen());
  };
  const row = (...items: HTMLElement[]) => {
    const d = document.createElement('div');
    d.append(...items);
    return d;
  };
  const title = document.createElement('h2');
  title.textContent = 'Конструктор';
  el.append(
    title, palette, turnSelect,
    row(
      button('Очистить', () => (cells.clear(), refresh())),
      button('Начальная', () => (load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w'), refresh())),
    ),
    row(fenInput, button('Загрузить', () => (load(fenInput.value) ? (say(''), refresh()) : say('Не удалось прочитать FEN')))),
    status,
    button('Играть против компьютера', () => play('cpu'), 'primary'),
    button('Играть вдвоём', () => play('pvp'), 'primary'),
    button('Закрыть', () => close()),
  );
  document.body.append(el);

  // клик по клетке: луч в плоскость доски, как в controller.ts
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP);
  const hit = new THREE.Vector3();
  let down: { x: number; y: number } | null = null;
  dom.addEventListener('pointerdown', (e) => {
    down = isOpen && e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
  });
  dom.addEventListener('pointerup', (e) => {
    const d = down;
    down = null;
    if (!isOpen || !d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP_PX) return;
    const r = dom.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const sq = ray.ray.intersectPlane(plane, hit) ? positionToSquare(hit.x, hit.z) : null;
    if (!sq) return;
    if (!brush || cells.get(sq) === brush) cells.delete(sq); // ластик; повторный клик той же фигурой убирает её
    else cells.set(sq, brush);
    say('');
    refresh();
  });

  addEventListener('keydown', (e) => {
    if (isOpen && e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) close();
  });

  function close() {
    if (!isOpen) return;
    isOpen = false;
    el.hidden = true;
    document.body.classList.remove('editing');
    onClose();
  }

  return {
    el,
    open(startFen: string) {
      load(startFen);
      isOpen = true;
      el.hidden = false;
      document.body.classList.add('editing');
      say('');
      refresh();
    },
    close,
    get active() {
      return isOpen;
    },
  };
}
