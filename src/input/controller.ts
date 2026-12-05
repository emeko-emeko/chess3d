import * as THREE from 'three';
import type { EventEntry, Game, MoveResult, PromotionType, Target } from '../game/game';
import type { Animator } from '../scene/animator';
import type { Highlights } from '../scene/highlights';
import { animateEvent, animateMove, resetPieces, type Drop, type EventAnim } from '../scene/pieces';
import { BOARD_TOP, positionToSquare, squareToPosition } from '../scene/squares';
import { askPromotion } from '../ui/promotion';

const TAP_SLOP_PX = 8; // как в camera.ts: сдвиг больше этого — не клик и не простое нажатие
const MARKER_RADIUS = 0.4; // накрывает точку хода и большую часть кольца взятия
const DRAG_LIFT =0.35; // высота фигуры над доской при перетаскивании
const DRAG_LIMIT = 3.9; // фигуру не утащить за край доски

interface Deps {
  dom: HTMLElement;
  camera: THREE.Camera;
  pieces: THREE.Group;
  animator: Animator;
  highlights: Highlights;
  game: Game;
  /** После каждого изменения партии (ход, undo, новая партия): для автосохранения. */
  onChange?: () => void;
  /** Ходит ли сейчас человек; false — ввод закрыт (очередь компьютера). По умолчанию всегда true. */
  isHuman?: () => boolean;
  /** Ход (с анимацией) завершён и ввод снова свободен: отсюда можно запускать ход компьютера. */
  onSettled?: () => void;
  /** Ход сделан (до анимации): для звука. */
  onMove?: (move: MoveResult) => void;
  /** Куда улетает взятая фигура (лоток у доски). */
  toTray?: Drop;
  /** Последняя проверка перед ходом, после диалога превращения: false — ход не засчитывается (вышло время). */
  canMove?: () => boolean;
  /** true — ход без анимации (буллет). */
  instant?: () => boolean;
  /** Можно ли ставить премув, пока ходит соперник (против компьютера и онлайн). */
  premove?: () => boolean;
  /** Ввод отключён (открыт конструктор позиции). */
  disabled?: () => boolean;
  /** Случайное событие началось (после хода): плашка и звук. */
  onEvent?: (entry: EventEntry) => void;
  /** Системная настройка «уменьшить движение»: событие без анимации. */
  reducedMotion?: () => boolean;
}

/**
 * Ввод: клик-клик и перетаскивание (мышь). Клетка берётся по лучу в плоскость доски, а не по мешу фигуры.
 * На touch ход делается двумя тапами (фигура, клетка); перетаскивание пальцем не делаем: палец вращает камеру (CHE-7).
 */
export function createController({ dom, camera, pieces, animator, highlights, game, onChange, isHuman, onSettled, onMove, toTray, canMove, instant, premove, disabled, onEvent, reducedMotion }: Deps) {
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP);
  const hit = new THREE.Vector3();
  const ndc = new THREE.Vector2();

  let selected: string | null = null;
  let targets: Target[] = [];
  let pre: { from: string; to: string; promotion?: PromotionType }[] = []; // очередь премувов
  let rightDown: { square: string; shift: boolean } | null = null; // где и с каким Shift нажата правая кнопка
  let drawn: { from: string; to: string }[] = []; // стрелки и круги игрока
  const clearDrawn = () => {
    if (!drawn.length) return;
    drawn = [];
    highlights.draw(drawn);
  };
  /** Ходит соперник, а ввод разрешён как премув. */
  const waiting = () => !(isHuman?.() ?? true) && !!premove?.() && !game.outcome().over;

  /** Луч из камеры через точку курсора. */
  function aim(e: PointerEvent) {
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }

  /** Клетка на плоскости доски под курсором (точка попадания остаётся в `hit`). */
  function ground(e: PointerEvent): string | null {
    aim(e);
    return ray.ray.intersectPlane(plane, hit) ? positionToSquare(hit.x, hit.z) : null;
  }

  /**
   * Клетка под курсором. Точка/кольцо хода нарисованы поверх фигур, поэтому попадание в них главнее;
   * иначе, если луч попал в тело фигуры, это её клетка (иначе клик по голове выбирал бы клетку за ней).
   */
  function squareAt(e: PointerEvent): string | null {
    const g = ground(e);
    const marker = targets.find((t) => {
      if (t.to !== g) return false;
      const c = squareToPosition(t.to);
      return Math.hypot(hit.x - c.x, hit.z - c.z) < MARKER_RADIUS;
    });
    if (marker) return marker.to;

    const body = ray.intersectObjects(pieces.children, true)[0]?.object;
    let piece: THREE.Object3D | null = body ?? null;
    while (piece && piece.parent !== pieces) piece = piece.parent;
    return piece ? piece.name : g;
  }

  let hold: { from: string; to: string } | null = null; // последний ход, пока идёт анимация события после него
  function refresh() {
    highlights.set({ selected, targets, last: hold ?? game.lastMove(), check: game.checkSquare(), premove: pre });
  }

  /** Что показать сцене для события (правила шахмат сцена не знает). */
  function animationOf({ event }: EventEntry): EventAnim {
    switch (event.kind) {
      case 'change': return { moves: [], morph: { square: event.square, type: event.to } };
      case 'promote': return { moves: [], morph: { square: event.square, type: 'q' } };
      case 'jump': return { moves: [{ from: event.from, to: event.to }] };
      case 'exchange': return { moves: [{ from: event.a.square, to: event.b.square }, { from: event.b.square, to: event.a.square }] };
      case 'skip': return { moves: [] };
    }
  }

  /** Событие после хода: плашка, звук, анимация; в конце фигуры точно по позиции партии. */
  async function playEvent(entry: EventEntry) {
    onEvent?.(entry);
    if (!instant?.() && !reducedMotion?.()) await animateEvent(pieces, animator, animationOf(entry));
    resetPieces(pieces, game.fen());
  }

  function select(square: string | null) {
    selected = square;
    targets = square ? (waiting() ? game.premoveTargets(square, pre) : game.legalMoves(square)) : [];
    refresh();
  }

  let busy = false; // анимация хода или диалог превращения: ввод игнорируется

  async function guard(task: () => Promise<unknown>) {
    busy = true;
    try {
      await task();
    } finally {
      busy = false;
    }
    onSettled?.();
  }

  /** Делает ход (с диалогом при превращении). false — хода не было, выбор сохраняется. */
  async function commit(from: string, to: string, needsPromotion: boolean, preset?: PromotionType): Promise<boolean> {
    let promotion = preset;
    if (needsPromotion && !promotion) {
      promotion = (await askPromotion(game.turn())) ?? undefined;
      if (!promotion) return false; // диалог отменён
    }
    if (canMove && !canMove()) return false;
    const result = game.move(from, to, promotion);
    if (!result) return false;
    clearDrawn();
    onChange?.();
    onMove?.(result);
    hold = result.event ? { from: result.from, to: result.to } : null;
    select(null); // подсветка последнего хода и шаха сразу, не ждём конца анимации
    if (instant?.()) {
      resetPieces(pieces, result.event ? result.event.before : game.fen()); // буллет: фигура сразу на месте
    } else await animateMove(pieces, animator, result, toTray);
    if (result.event) {
      await playEvent(result.event);
      hold = null;
      refresh(); // теперь подсвечены клетки события
    }
    return true;
  }

  /** Ввод закрыт: идёт анимация или диалог, либо партия окончена. */
  const locked = () => busy || game.outcome().over || !(isHuman?.() ?? true);

  /** Ставит премув в очередь; при превращении спрашивает фигуру. */
  async function addPremove(from: string, target: Target) {
    let promotion: PromotionType | undefined;
    if (target.promotion) {
      promotion = (await askPromotion(game.turn() === 'w' ? 'b' : 'w')) ?? undefined; // цвет — до диалога: очередь может смениться
      if (!promotion) return;
    }
    pre.push({ from, to: target.to, promotion });
    refresh();
    if (!waiting()) firePremove(); // очередь дошла, пока выбирали фигуру
  }

  function clickPremove(square: string | null) {
    const target = selected && square ? targets.find((t) => t.to === square) : undefined;
    if (selected && target) {
      const from = selected;
      select(null);
      void addPremove(from, target);
      return;
    }
    select(square && square !== selected ? square : null);
    if (!targets.length) select(null); // пустая клетка или фигура без ходов
  }

  function click(square: string | null) {
    if (busy || game.outcome().over) return;
    if (waiting()) return clickPremove(square);
    if (locked()) return;
    if (!square) return select(null);
    const target = selected && targets.find((t) => t.to === square);
    if (selected && target) {
      const from = selected;
      void guard(() => commit(from, square, target.promotion));
      return;
    }
    const piece = game.pieceAt(square);
    select(piece && piece.color === game.turn() && square !== selected ? square : null);
  }

  // Перетаскивание: нажатие на свою фигуру + сдвиг больше порога.
  let press: { x: number; y: number; dragSquare: string | null } | null = null;
  let drag: { square: string; piece: THREE.Object3D } | null = null;

  function moveDragged(e: PointerEvent) {
    if (!drag) return;
    aim(e);
    if (!ray.ray.intersectPlane(plane, hit)) return;
    const c = (v: number) => THREE.MathUtils.clamp(v, -DRAG_LIMIT, DRAG_LIMIT);
    drag.piece.position.set(c(hit.x), BOARD_TOP + DRAG_LIFT, c(hit.z));
  }

  /** Бросок: на легальную клетку — ход, иначе фигура возвращается на место (выбор остаётся). */
  function drop(e: PointerEvent | null) {
    if (!drag) return;
    const { square: from, piece } = drag;
    drag = null;
    const to = e ? ground(e) : null;
    const target = to ? targets.find((t) => t.to === to) : undefined;
    if (waiting()) {
      select(null);
      if (to && target) void addPremove(from, target);
      void guard(() => animateMove(pieces, animator, { from, to: from }));
      return;
    }
    void guard(async () => {
      if (to && target) {
        const c = squareToPosition(to);
        piece.position.set(c.x, BOARD_TOP + DRAG_LIFT, c.z); // над клеткой, пока открыт диалог превращения
        if (await commit(from, to, target.promotion)) return;
      }
      await animateMove(pieces, animator, { from, to: from }); // скользит из текущей точки на свою клетку
    });
  }

  dom.addEventListener('pointerdown', (e) => {
    if (disabled?.()) return;
    // не основной указатель (второй палец) — это щипок камеры, не клик
    if (e.button !== 0 || !e.isPrimary) {
      press = null;
      const square = e.button === 2 ? ground(e) : null;
      rightDown = square ? { square, shift: e.shiftKey } : null;
      return;
    }
    const square = (!locked() || (waiting() && !busy)) && e.pointerType === 'mouse' ? squareAt(e) : null;
    const mine = waiting() ? (game.turn() === 'w' ? 'b' : 'w') : game.turn();
    const own = square && game.pieceAt(square)?.color === mine;
    press = { x: e.clientX, y: e.clientY, dragSquare: own ? square : null };
  });

  dom.addEventListener('pointermove', (e) => {
    if (disabled?.()) return;
    if (!press) return;
    if (!drag) {
      if (!press.dragSquare || Math.hypot(e.clientX - press.x, e.clientY - press.y) <= TAP_SLOP_PX) return;
      const piece = pieces.children.find((c) => c.name === press!.dragSquare);
      if (!piece) return;
      select(press.dragSquare);
      drag = { square: press.dragSquare, piece };
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {
        /* указатель уже снят: pointerup всё равно придёт или сработает pointercancel */
      }
    }
    moveDragged(e);
  });

  dom.addEventListener('pointercancel', () => {
    press = null;
    drop(null);
  });

  dom.addEventListener('pointerup', (e) => {
    if (disabled?.()) return;
    const p = press;
    press = null;
    if (e.button === 2 && rightDown) {
      const { square: from, shift } = rightDown;
      const to = ground(e);
      rightDown = null;
      if (!to) return;
      if (!shift) {
        // обычный правый клик по месту: отмена премувов; рисовать можно только с Shift
        if (from === to && waiting() && (pre.length || selected)) {
          pre = [];
          select(null);
        }
        return;
      }
      const i = drawn.findIndex((d) => d.from === from && d.to === to);
      if (i >= 0) drawn.splice(i, 1);
      else drawn.push({ from, to });
      highlights.draw(drawn);
      return;
    }
    if (!p || e.button !== 0) return;
    clearDrawn();
    if (drag) return drop(e);
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > TAP_SLOP_PX) return;
    click(squareAt(e));
  });

  /** Перерисовывает фигуры и подсветку по состоянию партии. */
  function sync() {
    pre = [];
    clearDrawn();
    resetPieces(pieces, game.fen());
    select(null);
  }

  /** Изменение партии извне; игнорируется во время анимации, диалога и перетаскивания. */
  function change(action: () => boolean): boolean {
    if (busy || drag || !action()) return false;
    sync();
    onChange?.();
    return true;
  }

  /** Ход компьютера с анимацией. false — ход не сделан (ввод занят, партия окончена или ход нелегален). */
  async function play(from: string, to: string, promotion?: PromotionType): Promise<boolean> {
    if (busy || drag || game.outcome().over) return false;
    let done = false;
    await guard(async () => {
      done = await commit(from, to, !!promotion, promotion);
    });
    return done;
  }

  /**
   * Ход соперника онлайн: партия уже в новом состоянии, а на доске ещё прежняя позиция. Играет ход и событие
   * после него только визуально. `result` null — на доске уже наш ход, пришло только событие после него.
   * false — ввод занят, вызывающий просто ставит позицию через `sync`.
   */
  async function showRemote(result: MoveResult | null, event?: EventEntry): Promise<boolean> {
    if (busy || drag) return false;
    await guard(async () => {
      clearDrawn();
      hold = event && result ? { from: result.from, to: result.to } : null;
      select(null);
      if (result) {
        if (instant?.()) resetPieces(pieces, event ? event.before : game.fen());
        else await animateMove(pieces, animator, result, toTray);
      }
      if (event) await playEvent(event);
      hold = null;
      resetPieces(pieces, game.fen());
      refresh();
    });
    return true;
  }

  /** Показывает позицию из разбора (партия не меняется); вернуться к партии — `sync`. */
  function preview(fen: string, state: Parameters<Highlights['set']>[0]) {
    selected = null;
    targets = [];
    resetPieces(pieces, fen);
    highlights.set(state);
  }

  /** Очередь дошла до нас: играет отложенный ход. true — ход запущен (дальше `onSettled` придёт сам). */
  function firePremove(): boolean {
    if (!pre.length || busy || game.outcome().over || !(isHuman?.() ?? true)) return false;
    const p = pre.shift()!;
    refresh();
    void guard(async () => {
      if (!(await commit(p.from, p.to, !!p.promotion, p.promotion))) {
        pre = []; // ход нелегален: остальные премувы строились на нём
        refresh();
      }
    });
    return true;
  }

  return {
    play,
    showRemote,
    firePremove,
    sync,
    preview,
    /** Снимает выбор клетки и подсветку ходов (после сдачи или ничьей). */
    deselect: () => select(null),
    /** Снимает сдачу или ничью, ходы остаются; false, если снимать нечего или ввод занят. */
    reopen: () => change(() => game.reopen()),
    undo: () => change(() => !!game.undo()),
    reset: () => change(() => (game.reset(), true)),
  };
}
