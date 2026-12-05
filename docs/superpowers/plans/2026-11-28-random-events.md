# Режим «Случайные события» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Отдельный режим, в котором после каждых 10 ходов случайное событие меняет позицию: вдвоём, против компьютера, онлайн по ссылке и в поиске соперника.

**Architecture:** Партия в `game/` становится цепочкой отрезков `chess.js`: событие закрывает отрезок и открывает новый с изменённой позиции. Сохранение хранит отрезки и события, поэтому повторного розыгрыша нет. Сцена получает только перемещения и превращения фигур; события разыгрывает та сторона, у которой есть генератор (локальная игра или сервер).

**Tech Stack:** TypeScript, chess.js 1.4, three.js, Vitest, partyserver (Cloudflare).

**Spec:** `docs/superpowers/specs/2026-11-28-random-events-design.md`

## Global Constraints

- Новых зависимостей нет.
- `src/game/` не знает о three.js; `src/scene/` не содержит правил шахмат.
- Обычная партия сохраняется прежним PGN, старые сохранения и существующие тесты остаются рабочими.
- Событие: после каждых 10 сделанных ходов на двоих; откладывается, если ход дал шах или закончил партию; само не даёт шах, мат, пат, ничью.
- Онлайн события разыгрывает только сервер.
- Тексты интерфейса на русском.
- Работа в ветке `che-23-random-events`; коммиты локальные, без `Co-Authored-By`; перед коммитом кода `/verify`. Push и деплой только после разрешения владельца.

## Review Focus

1. Событие соперника приходит, пока игрок тащит или выбрал фигуру: перетаскивание отменяется, на доске позиция сервера (задачи 5, 7).
2. Перезагрузка или переподключение сразу после события: та же позиция, без повторного розыгрыша (задача 2, тест «загрузка не разыгрывает»).
3. «Новая», отмена или разбор рядом с плашкой и анимацией: нет старых фигур, плашка убрана (задачи 5, 6).
4. Просрочка времени после пропуска хода: сервер и браузер считают добавки одинаково (задача 4).
5. Игроки поиска с разным положением переключателя не соединяются (задача 4).

---

### Task 1: Розыгрыш события

**Files:**
- Create: `src/game/events.ts`
- Test: `tests/events.test.ts`

**Interfaces:**
- Consumes: `type Color` из `src/game/game.ts` (только тип).
- Produces:

```ts
export type EventPiece = 'p' | 'n' | 'b' | 'r' | 'q';
export interface Placed { square: string; piece: EventPiece }
export type GameEvent = { fen: string } & ( // fen — позиция после события
  | { kind: 'change'; color: Color; square: string; from: EventPiece; to: EventPiece }
  | { kind: 'jump'; color: Color; piece: EventPiece; from: string; to: string }
  | { kind: 'exchange'; color: Color; a: Placed; b: Placed } // a и b — как стояли до обмена
  | { kind: 'promote'; color: Color; square: string }
  | { kind: 'skip'; color: Color }                           // color — кто пропускает
);
export const EVENT_KINDS: readonly GameEvent['kind'][]; // change, jump, exchange, promote, skip
export function rollEvent(fen: string, rnd: () => number, kinds?: readonly GameEvent['kind'][]): GameEvent | null;
export function eventText(e: GameEvent): string;
export function eventSquares(e: GameEvent): { from: string; to: string } | null; // skip → null; change, promote → from === to
export function isGameEvent(v: unknown): v is GameEvent; // проверка записи из сохранения
```

- [ ] **Step 1: Тесты**

```ts
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { EVENT_KINDS, eventSquares, eventText, rollEvent } from '../src/game/events';

const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const MID = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5';

describe('розыгрыш события', () => {
  it.each(EVENT_KINDS)('%s: легальная неоконченная позиция без шаха', (kind) => {
    for (let s = 1; s <= 100; s++) {
      const e = rollEvent(MID, seeded(s * 7919), [kind])!;
      expect(e.kind).toBe(kind);
      const c = new Chess(e.fen); // бросит на пешке на крайней горизонтали
      for (const color of ['w', 'b'] as const) {
        const [king] = c.findPiece({ type: 'k', color });
        expect(c.isAttacked(king, color === 'w' ? 'b' : 'w')).toBe(false);
      }
      expect(c.isGameOver()).toBe(false);
      expect(e.fen.split(' ').slice(3, 5)).toEqual(['-', '0']);
      if (e.kind === 'change') {
        expect('nbrq').toContain(e.to);
        expect(e.to).not.toBe(e.from);
      }
      if (e.kind === 'exchange') expect(e.a.piece).not.toBe(e.b.piece);
    }
  });

  it('пропуск хода передаёт очередь', () => {
    const e = rollEvent(MID, seeded(1), ['skip'])!;
    expect(e).toMatchObject({ kind: 'skip', color: 'w' });
    expect(e.fen.split(' ')[1]).toBe('b');
  });

  it('право на рокировку снимается, когда ладья ушла', () => {
    const e = rollEvent('4k3/8/8/8/8/8/8/4K2R w K - 0 1', seeded(3), ['jump'])!;
    expect(e.fen.split(' ')[2]).toBe('-');
  });

  it('нет допустимого варианта — null', () => {
    expect(rollEvent('4k3/8/8/8/8/8/8/4K3 w - - 0 1', seeded(1))).toBeNull();
    expect(rollEvent('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1', seeded(1), ['skip'])).toBeNull();
  });

  it('тексты и клетки', () => {
    const jump = { kind: 'jump', color: 'b', piece: 'r', from: 'a8', to: 'd5', fen: MID } as const;
    expect(eventText({ kind: 'change', color: 'w', square: 'f3', from: 'n', to: 'r', fen: MID })).toBe('Конь белых на f3 стал ладьёй');
    expect(eventText(jump)).toBe('Ладья чёрных прыгнула с a8 на d5');
    expect(eventText({ kind: 'exchange', color: 'w', a: { square: 'd1', piece: 'q' }, b: { square: 'e2', piece: 'p' }, fen: MID }))
      .toBe('Ферзь и пешка белых поменялись местами: d1 и e2');
    expect(eventText({ kind: 'promote', color: 'w', square: 'e4', fen: MID })).toBe('Пешка белых на e4 стала ферзём');
    expect(eventText({ kind: 'skip', color: 'b', fen: MID })).toBe('Чёрные пропускают ход');
    expect(eventSquares(jump)).toEqual({ from: 'a8', to: 'd5' });
  });
});
```

- [ ] **Step 2:** `npx vitest run tests/events.test.ts` — FAIL, модуля нет.
- [ ] **Step 3: Реализация.** Порядок: перемешать `kinds`; для каждого перемешать его кандидатов и вернуть первого допустимого (так тип равновероятен среди возможных). Допустимость: `new Chess(fen)` не бросает, ни один король не атакован, есть ходы, материал достаточен. FEN после события: рокировка сохраняется только там, где она была и король и ладья стоят на своих клетках; en passant `-`; счётчик 50 ходов `0`; номер хода растёт при пропуске чёрных.
- [ ] **Step 4:** тот же запуск — PASS.
- [ ] **Step 5:** commit `Chess 3D: розыгрыш случайных событий (CHE-23)`.

### Task 2: Партия с событиями, сохранение и отмена

**Files:**
- Modify: `src/game/game.ts`
- Test: `tests/game-events.test.ts`

**Interfaces:**
- Consumes: `rollEvent`, `eventSquares`, `isGameEvent`, `GameEvent`.
- Produces:

```ts
export const EVENT_EVERY = 10;
export interface EventEntry { ply: number; before: string; event: GameEvent } // ply — номер в history() вызвавшего хода, с 1
export type Step = { type: 'move'; move: import('chess.js').Move } | { type: 'event'; entry: EventEntry };
export function createGame(fen?: string, rnd?: (() => number) | null /* по умолчанию Math.random; null — не разыгрывает */);
// MoveResult.event?: EventEntry
// новые методы: setEvents(on: boolean): void (только пока history() пуста), eventsOn(): boolean,
// events(): EventEntry[], skipped(): Record<Color, number>, steps(): Step[], startFen(): string
```

- `history()` содержит `'—'` на месте пропущенного хода.
- Признак режима: заголовок `[RandomEvents "on"]`. Все заголовки (результат, время, часы) живут в первом отрезке.
- `save()`: без событий — PGN как сейчас; с событиями — JSON `{"v":1,"segments":[pgn…],"events":[GameEvent…]}`. `load()` принимает оба; при битой записи возвращает false и не меняет партию (отрезков на один больше, чем событий; каждый отрезок начинается с `fen` своего события).
- `undo()`: если в последнем отрезке нет ходов, сначала убрать его и событие, затем отменить ход.
- `lastMove()`: пока после события нет ходов — `eventSquares`, для пропуска — последний настоящий ход.
- `captured()`, `history()`, `steps()` идут по всем отрезкам; `outcome`, ходы, шах — по последнему.

- [ ] **Step 1: Тесты**

```ts
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/game';

const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const QUIET = ['e2e3', 'e7e6', 'd2d3', 'd7d6', 'a2a3', 'a7a6', 'b2b3', 'b7b6', 'h2h3', 'h7h6'];
const play = (g: ReturnType<typeof createGame>, moves: string[]) =>
  moves.map((m) => g.move(m.slice(0, 2), m.slice(2, 4))!);
const chaos = (seed = 5) => {
  const g = createGame(undefined, seeded(seed));
  g.setEvents(true);
  return g;
};
/** Партия, где на 10-м ходу выпал пропуск. */
function skipped() {
  for (let s = 1; s < 500; s++) {
    const g = chaos(s * 7919);
    play(g, QUIET);
    if (g.events()[0].event.kind === 'skip') return g;
  }
  throw new Error('пропуск не выпал');
}

describe('партия с событиями', () => {
  it('в обычной партии событий нет, сохранение — PGN', () => {
    const g = createGame(undefined, seeded(1));
    play(g, QUIET);
    expect(g.events()).toEqual([]);
    expect(g.save()).toMatch(/^\[/);
  });

  it('без генератора не разыгрывает', () => {
    const g = createGame(undefined, null);
    g.setEvents(true);
    play(g, QUIET);
    expect(g.events()).toEqual([]);
  });

  it('событие после десятого хода, не раньше', () => {
    const g = chaos();
    play(g, QUIET.slice(0, 9));
    expect(g.events()).toEqual([]);
    const [m] = play(g, QUIET.slice(9));
    const plain = createGame();
    play(plain, QUIET);
    expect(m.event).toEqual(g.events()[0]);
    expect(m.event).toMatchObject({ ply: 10, before: plain.fen() });
    expect(g.fen()).toBe(m.event!.event.fen);
  });

  it('после шаха откладывается до следующего хода', () => {
    const g = chaos();
    play(g, ['d2d4', 'e7e6', 'a2a3', 'a7a6', 'b2b3', 'b7b6', 'g2g3', 'g7g6', 'h2h3', 'f8b4']);
    expect(g.events()).toEqual([]);
    play(g, ['c2c3']);
    expect(g.events()).toHaveLength(1);
    expect(g.events()[0].ply).toBe(11);
  });

  it('загрузка восстанавливает позицию и не разыгрывает заново', () => {
    const a = chaos();
    play(a, QUIET);
    const b = createGame(undefined, seeded(999));
    expect(b.load(a.save())).toBe(true);
    expect([b.fen(), b.history(), b.events(), b.eventsOn()]).toEqual([a.fen(), a.history(), a.events(), true]);
    expect(b.save()).toBe(a.save());
  });

  it('отмена убирает ход вместе с событием', () => {
    const g = chaos();
    play(g, QUIET);
    expect(g.undo()).toMatchObject({ from: 'h7', to: 'h6' });
    expect(g.events()).toEqual([]);
    expect(g.history()).toHaveLength(9);
  });

  it('пропуск хода занимает место в списке', () => {
    const g = skipped();
    expect(g.history()[10]).toBe('—');
    expect(g.turn()).toBe('b');
    expect(g.skipped()).toEqual({ w: 1, b: 0 });
    g.undo();
    expect(g.history()).toHaveLength(9);
  });

  it('сдача и контроль времени переживают событие и загрузку', () => {
    const g = chaos();
    g.setTimeControl('180+2');
    play(g, QUIET);
    g.resign('w');
    const b = createGame(undefined, null);
    b.load(g.save());
    expect(b.timeControl()).toBe('180+2');
    expect(b.outcome()).toEqual({ over: true, reason: 'resign', winner: 'b' });
  });

  it('битая запись не меняет партию', () => {
    const a = chaos();
    play(a, QUIET);
    const broken = JSON.parse(a.save());
    broken.events[0].fen = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
    const g = createGame();
    for (const bad of ['{', '{"v":1}', JSON.stringify(broken)]) {
      expect(g.load(bad)).toBe(false);
      expect(g.history()).toEqual([]);
    }
  });
});
```

- [ ] **Step 2:** `npx vitest run tests/game-events.test.ts` — FAIL.
- [ ] **Step 3: Реализация** по описанию выше. Розыгрыш в `move()` после успешного хода: есть `rnd`, режим включён, нет шаха, партия не окончена, `events().length < floor(настоящие ходы / EVENT_EVERY)`.
- [ ] **Step 4:** `npm test` — все тесты, включая прежние `game`, `finish`, `storage`, PASS.
- [ ] **Step 5:** commit `Chess 3D: партия со случайными событиями (CHE-23)`.

### Task 3: Часы, перевес и разбор

**Files:**
- Modify: `src/game/clock.ts`, `src/game/material.ts`, `src/game/review.ts`
- Test: `tests/clock.test.ts`, `tests/material.test.ts`, `tests/review.test.ts`

**Interfaces:**
- Consumes: `createGame(undefined, null)`, `steps()`, `startFen()`.
- Produces:

```ts
remaining(tc, spent, plies, skipped: Record<Color, number> = { w: 0, b: 0 }) // добавка только за настоящие ходы
boardBalance(fen: string): number // как materialBalance, но по фигурам на доске
interface ReviewPosition { fen; move; captured; ply: number; event?: GameEvent }
```

`reviewPositions(save)`: позиция на старт, на каждый ход и на каждое событие (у события `move: null`); вместо позиции для `'—'` служит само событие пропуска. `ply` события равен `ply` вызвавшего хода, у пропуска на 1 больше.

- [ ] **Step 1: Тесты**

```ts
// clock
expect(remaining({ base: 1000, inc: 100 }, { w: 0, b: 0 }, 11, { w: 1, b: 0 })).toEqual({ w: 1500, b: 1500 });
// material
expect(boardBalance('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(0);
expect(boardBalance('4k3/8/8/8/8/8/8/QQ2K3 w - - 0 1')).toBe(18);
// review: g = chaos() из задачи 2, 10 ходов QUIET и ещё один допустимый ход после события
const p = reviewPositions(g.save());
expect(p).toHaveLength(13); // старт, 11 ходов, событие
expect(p[11]).toMatchObject({ move: null, fen: g.events()[0].event.fen });
expect(p[11].event).toEqual(g.events()[0].event);
expect(p[12].move).not.toBeNull();
expect(p.at(-1)!.ply).toBe(g.history().length);
```

Ход после события взять первым из `legalMoves` по клеткам доски.

- [ ] **Step 2:** `npx vitest run tests/clock.test.ts tests/material.test.ts tests/review.test.ts` — FAIL на новых.
- [ ] **Step 3:** реализовать три функции.
- [ ] **Step 4:** `npm test` — PASS.
- [ ] **Step 5:** commit.

### Task 4: Сервер: комната и поиск

**Files:**
- Modify: `src/game/match.ts`, `party/lobby.ts`, `party/room.ts`, `party/server.ts`
- Test: `tests/lobby.test.ts`, `tests/room.test.ts`

**Interfaces:**
- Produces:

```ts
matchRoomId(time: string, id: string, events = false) // 'm_180_2_id' | 'me_180_2_id'
matchTime(room)                                      // понимает оба вида
matchEvents(room: string): boolean
lobby.join(id: string, time: unknown, events?: unknown) // очередь на пару (время, events === true)
room.join(color?, token?, time?: string, events?: unknown) // действует только от создателя комнаты
room.forMatch(time: TimeId, events = false)             // для поиска флаг берётся из id комнаты
```

Комната создаёт партию как `createGame(undefined, rnd)` и считает остаток с `game.skipped()` в `timeLeft` и `checkFlag`. `server.ts`: поле `events` в сообщениях `join` и `find`; `onStart` передаёт `matchEvents(this.name)`.

- [ ] **Step 1: Тесты**

```ts
// lobby
const l = lobby();
l.join('a', '180+2');
expect(l.join('b', '180+2', true)).toEqual({ ok: true, match: null });
expect(l.join('c', '180+2', true)).toEqual({ ok: true, match: { ids: ['b', 'c'], room: 'me_180_2_id' } });
expect(matchEvents('me_180_2_id')).toBe(true);
expect(matchTime('me_180_2_id')).toBe('180+2');
expect(matchEvents('m_180_2_id')).toBe(false);
// room: флаг создателя действует, флаг второго нет (seeded и QUIET как в задаче 2)
const room = createRoom(() => 0, seeded(5));
const a = room.join(undefined, undefined, '180+2', true);
const b = room.join(undefined, undefined, 'none', false);
expect(room.state().pgn).toContain('[RandomEvents "on"]');
// после 10 ходов QUIET состояние читается клиентом без генератора
const client = createGame(undefined, null);
expect(client.load(room.state().pgn)).toBe(true);
expect(client.events()).toHaveLength(1);
expect(client.fen()).toBe(room.state().fen);
```

Ещё два теста: `forMatch('180+2', true)` включает режим, а `join` с `events: false` его не выключает; после пропуска хода `timeLeft()` равен `remaining(…, client.skipped())[client.turn()]`.

- [ ] **Step 2:** `npx vitest run tests/lobby.test.ts tests/room.test.ts` — FAIL.
- [ ] **Step 3:** реализация.
- [ ] **Step 4:** `npm test` и `npx tsc -p tsconfig.party.json --noEmit` — без ошибок.
- [ ] **Step 5:** commit.

### Task 5: Доска: анимация, звук, плашка

**Files:**
- Create: `src/ui/eventbanner.ts`, `src/ui/eventbanner.css`
- Modify: `src/scene/pieces.ts`, `src/input/controller.ts`, `src/audio/sounds.ts`
- Test: `tests/pieces.test.ts`

**Interfaces:**
- Produces:

```ts
// scene/pieces.ts — без импорта из game/
export interface EventAnim { moves: Array<{ from: string; to: string }>; morph?: { square: string; type: PieceType } }
export function animateEvent(root: THREE.Group, animator: Animator, e: EventAnim): Promise<void> // около 0.8 с
// input/controller.ts
Deps.onEvent?: (entry: EventEntry) => void;
Deps.reducedMotion?: () => boolean;
controller.showEvent(entry: EventEntry): Promise<void>
// audio: SoundKind дополняется 'event' в обоих наборах
// ui/eventbanner.ts
createEventBanner(): { show(text: string): void; clear(): void } // role="status", гаснет через 4 с, pointer-events: none
```

`showEvent`: встаёт в очередь после идущей анимации, отменяет перетаскивание и выбор, вызывает `onEvent`, ставит фигуры по `entry.before`, анимирует (при `reducedMotion` пропускает), ставит по `game.fen()` и обновляет подсветку. `busy` становится счётчиком, чтобы ввод оставался закрытым, пока очередь не пуста. `commit` вызывает `showEvent`, если у хода есть `event`.

- [ ] **Step 1: Тесты** (в `tests/pieces.test.ts`, импортировать `createAnimator` и `animateEvent`)

```ts
async function run(e: Parameters<typeof animateEvent>[2]) {
  const root = createPieces(START_FEN);
  const animator = createAnimator();
  const done = animateEvent(root, animator, e);
  for (let i = 0; i < 100; i++) { animator.update(0.1); await Promise.resolve(); }
  await done;
  return { count: root.children.length, typeAt: (s: string) => root.children.find((c) => c.name === s)?.userData.type };
}

it('обмен местами', async () => {
  const r = await run({ moves: [{ from: 'd1', to: 'e2' }, { from: 'e2', to: 'd1' }] });
  expect([r.typeAt('e2'), r.typeAt('d1'), r.count]).toEqual(['q', 'p', 32]);
});

it('замена фигуры', async () => {
  const r = await run({ moves: [], morph: { square: 'b1', type: 'r' } });
  expect([r.typeAt('b1'), r.count]).toEqual(['r', 32]);
});
```

- [ ] **Step 2:** `npx vitest run tests/pieces.test.ts` — FAIL.
- [ ] **Step 3:** реализация: `moves` — одновременные дуги, как в `animateMove`; `morph` — фигура сжимается, заменяется и вырастает.
- [ ] **Step 4:** `npm test`, `npm run build` — PASS.
- [ ] **Step 5:** commit.

### Task 6: Настройка, панель, разбор и локальная игра

**Files:**
- Modify: `src/game/settings.ts`, `src/ui/setup.ts`, `src/ui/panel.ts`, `src/ui/panel.css`, `src/ui/review.ts`, `src/main.ts`
- Test: `tests/settings.test.ts`

**Interfaces:**
- `Settings.events: boolean`, по умолчанию false, читается как `raw?.events === true`.
- `PanelState.notes: Record<number, string>` (ply → текст события), `PanelState.lead?: number` (если задан, заменяет перевес по взятым).

Что сделать:
- `setup.ts`: поле «Случайные события» («Выключены» / «Включены») под «Временем», не внутри «Настроек».
- `panel.ts`: после строки с ходом `ply` добавить `<li class="event">✦ текст</li>` на всю ширину; класс `last` остаётся на строке последнего хода.
- `review.ts`: индекс позиции и `position.ply` разделены; подпись хода и `view().ply` берут `position.ply`; `marks` строятся по номерам `history()`; нажатие на ход ведёт к его позиции (для `—` к событию пропуска); у события вместо подписи хода `eventText`.
- `main.ts`: `createGame(undefined, online ? null : Math.random)` (`roomId` объявить выше); `setEvents(settings.events)` там же, где `setTimeControl`; сообщение «Случайные события начнут действовать с новой партии», если ходы уже есть; в онлайне настройка закрыта вместе с режимом и временем; `remaining` получает `game.skipped()`; `onEvent` показывает плашку и играет `event`; плашка убирается при новой партии и отмене; в разборе подсветка события через `eventSquares`; `notes` и `lead` (`boardBalance`, в разборе по позиции разбора); отмена против компьютера: после первой `while (game.turn() !== settings.human && controller.undo());`.

- [ ] **Step 1: Тест:** в `tests/settings.test.ts` добавить `events: true` в объект «сохраняются и читаются обратно» и проверку `expect(loadSettings(fakeStore('{"events":"yes"}')).events).toBe(false)`.
- [ ] **Step 2:** `npx vitest run tests/settings.test.ts` — FAIL.
- [ ] **Step 3:** внести изменения.
- [ ] **Step 4:** `npm test`, `npm run build` — PASS.
- [ ] **Step 5: Браузер** (`npm run dev`): партия вдвоём и против компьютера до двух событий; перезагрузка; отмена через событие; «Новая» во время плашки; разбор; ширина 390 px, плашка не закрывает доску; обычный режим без изменений.
- [ ] **Step 6:** commit.

### Task 7: Онлайн и поиск соперника

**Files:**
- Modify: `src/net/room.ts`, `src/net/lobby.ts`, `src/ui/search.ts`, `src/ui/panel.css`, `src/main.ts`

**Interfaces:**
- `connectRoom(room: string, time: string, events: boolean, h)` — `events` уходит в `join` (и при повторном входе).
- `findOpponent(time: string, events: boolean, h)`.

Что сделать:
- `search.ts`: рядом с кнопкой «Искать» переключатель `<input type="checkbox" role="switch" name="search-events">` с подписью «Случайные события», выключен по умолчанию, высота цели 44 px. Выбор времени читать как `input[name="search-time"]:checked` (иначе переключатель попадёт в выборку). Ожидание: «Ищем соперника… 3+2, случайные события».
- `main.ts`: `shownSettings` берёт `events: game.eventsOn()`; в строке статуса «Случайные события включены»; `applyRemote`: если событий стало ровно на одно больше, чем было, и после него нет ходов, то `controller.showEvent(game.events().at(-1)!)` вместо `controller.sync()`; на первом состоянии после загрузки страницы анимации нет.

- [ ] **Step 1:** внести изменения; `npm test`, `npm run build` — PASS.
- [ ] **Step 2: Локальный сервер**, две команды в разных терминалах:

```powershell
npx wrangler dev --port 1999
```

```powershell
$env:VITE_PARTY_HOST='localhost:1999'; npm run dev
```

- [ ] **Step 3: Два окна:** по ссылке и через поиск; оба видят событие и одну позицию; переподключение после события; событие соперника во время перетаскивания; разное положение переключателя не соединяет. Убедиться, что запросы идут на `localhost:1999`, а не на боевой сервер.
- [ ] **Step 4:** commit.

### Task 8: Проверка целиком и документы

**Files:**
- Modify: `JOURNAL.md`, `CLAUDE.md` (строка «Режимы»), статус в спецификации

- [ ] **Step 1: Stockfish на необычных позициях.** В открытой странице dev-сервера выполнить цикл: через `import('/src/game/game.ts')` и `import('/src/ai/engine.ts')` сыграть не меньше 200 событий, чередуя ходы движка (`movetime` 20) и случайные. Ожидается: ни одного сбоя движка. Сбой — остановиться и сообщить владельцу.
- [ ] **Step 2:** `npm test`, `npm run build`, `/verify` — вывод показать владельцу.
- [ ] **Step 3:** журнал, `CLAUDE.md`, Linear: комментарий в CHE-23; `Done` после проверки владельцем.
- [ ] **Step 4:** спросить владельца о push, деплое сайта и сервера (`npx wrangler deploy`) и новой сборке `.exe`.
