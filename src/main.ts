import { acceptsDraw } from './ai/draw';
import { createSounds, endSound, soundKind, type SoundKind } from './audio/sounds';
import { applyStyle } from './scene/styles';
import { applyTheme, BACKGROUND } from './ui/theme';
import { createStockfish, type Engine } from './ai/engine';
import { LEVELS, movetimeFor } from './ai/levels';
import { createGame, type Color } from './game/game';
import { eventSquares, eventText } from './game/events';
import { boardBalance } from './game/material';
import { createEventBanner } from './ui/eventbanner';
import { createClock, parseTimeControl, remaining, TIME_IDS } from './game/clock';
import { closePromotion } from './ui/promotion';
import { loadSettings, resolveHuman, saveSettings, type Settings } from './game/settings';
import { persist, restore } from './game/storage';
import { createController } from './input/controller';
import { createScene } from './scene/scene';
import { pickMate } from './scene/finale';
import { createFinaleOverlay, type FinaleKind } from './ui/finale';
import { createPanel, resultText } from './ui/panel';
import { createSetup } from './ui/setup';
import { createShowcase } from './ui/showcase';
import { createViewBar } from './ui/views';
import { createInvite } from './ui/invite';
import { createReview } from './ui/review';
import { createSearch } from './ui/search';
import { createMenu } from './ui/menu';
import { handicapFen } from './game/handicap';
import { fen960, POSITIONS_960 } from './game/chess960';
import { checkPosition, createEditor } from './ui/editor';
import { createImportDialog } from './ui/importDialog';
import { FIRST_MOVE_MS, matchTime } from './game/match';
import { connectRoom, inviteLink, newRoomId, roomIdFromUrl, type RoomState } from './net/room';
import { setupApp } from './ui/app';
import { createBackdrops } from './scenes';

const { scene, rig, camera, renderer, pieces, highlights, animator, tray, finale, wake, setBackground, avoid, onFrame, labels, roomEnvironment, plainBackground } =
  createScene(document.body);
rig.watchView(createViewBar((id) => rig.setView(id)).setActive);
// Онлайн: адрес `?room=...`. События разыгрывает сервер, браузер получает их вместе с состоянием.
const roomId = roomIdFromUrl();
const online = roomId !== null;
const game = createGame(undefined, online ? null : Math.random);
const settings = loadSettings();
const clock = createClock();
// Контроль времени текущей партии. В онлайне его и потраченное время присылает сервер.
const timeControl = () => parseTimeControl(game.timeControl());
/** Что показывают часы: остаток в партии на время, иначе потраченное. */
const shownTime = (): Record<Color, number> => {
  const tc = timeControl();
  return tc ? remaining(tc, clock.read(), game.history().length, game.timeOdds(), game.skipped()) : clock.read();
};
const backdrops = createBackdrops({
  renderer, scene, wake, roomEnvironment, plainBackground,
  ctx: { clock: shownTime, moves: () => game.history(), wake },
});
onFrame(backdrops.update);
void backdrops.set(settings.scene, false);
const sounds = createSounds();

// Место и состояние онлайн-партии приходят с сервера, локальная партия их повторяет.
let seat: Color | null = null;
let link: ReturnType<typeof connectRoom> | null = null;
let lastState: RoomState | null = null;
let remoteDraw: Color | null = null;
let status = 'Подключение…';

/** Тема, фон сцены и материалы по текущим настройкам. */
function applyLook() {
  applyTheme(settings.theme);
  setBackground(BACKGROUND[settings.theme]);
  applyStyle(settings.style);
  labels.visible = settings.coords;
  backdrops.setAnimated(settings.bgAnim);
  wake();
}
applyLook();
const playSound = (kind: SoundKind) => settings.sound && sounds.play(kind, settings.soundSet);
const overlay = createFinaleOverlay();
let finaleToken = 0; // растёт при отмене и новой партии: отложенные эффекты прошлого финала не сработают

/**
 * Финал партии: король проигравшего падает или рассыпается (мат) либо ложится (сдача), затем звук, надпись и
 * конфетти победителя. `delayMs` — пауза, чтобы последний ход успел дойти до клетки.
 */
function announceEnd(delayMs: number) {
  const token = ++finaleToken;
  setTimeout(() => {
    const o = game.outcome();
    if (token !== finaleToken || !o.over || o.reason === 'aborted') return; // у отменённой партии нет финала
    const human = online ? seat : vsCpu() ? settings.human : null;
    const kind = endSound(o, human) as FinaleKind; // конец партии: win, lose или draw
    const winner = o.winner;
    const kingScene = !!winner; // победа бывает только матом, сдачей или по времени
    if (kingScene) finale.mate(winner === 'w' ? 'b' : 'w', o.reason === 'checkmate' ? pickMate() : 'fall');
    setTimeout(() => {
      if (token !== finaleToken) return;
      playSound(kind);
      const title = kind === 'draw' ? 'Ничья' : human ? (kind === 'win' ? 'Победа' : 'Поражение') : `Победа ${winner === 'w' ? 'белых' : 'чёрных'}`;
      overlay.show(kind, title, resultText(o));
      if (kind === 'win' && winner) finale.confetti(winner);
    }, kingScene ? 900 : 0);
  }, delayMs);
}

const vsCpu = () => settings.mode === 'cpu';
const humanTurn = () => (online ? game.turn() === seat : !vsCpu() || game.turn() === settings.human);
const faceHuman = () => {
  if (vsCpu()) rig.setView(settings.human === 'b' ? 'black' : 'white');
};

// Stockfish создаём при первом ходе компьютера: в игре вдвоём он не нужен.
let engine: Engine | null = null;
let epoch = 0; // растёт при отмене: ответ устаревшего расчёта игнорируется
let thinking = false;

/** Движок, а после сбоя новый: сломанный выбрасываем. Сообщение показываем после сброса индикатора расчёта. */
const stockfish = () =>
  (engine ??= createStockfish(() => {
    engine = null;
    setTimeout(() => setup.say('Компьютер не загрузился. Обновите страницу', true));
  }));

function stopThinking() {
  epoch++;
  thinking = false;
  engine?.cancel();
  setup.thinking(false);
}

/** Ход компьютера, если сейчас его очередь. Безопасно вызывать когда угодно: лишние вызовы ничего не делают. */
async function think() {
  if (online || humanTurn() || thinking || game.outcome().over) return;
  const mine = ++epoch;
  thinking = true;
  setup.thinking(true);
  let move = null;
  try {
    const level = LEVELS[settings.level];
    const movetime = timeControl() ? movetimeFor(level.movetime, shownTime()[game.turn()]) : level.movetime;
    move = await stockfish().bestMove(game.fen(), { ...level, movetime });
  } catch (err) {
    console.error('Stockfish:', err);
  }
  if (mine !== epoch) return; // отменено: индикатор уже сброшен
  thinking = false;
  setup.thinking(false);
  if (move) await controller.play(move.from, move.to, move.promotion);
}

/** Настройки для списков панели: онлайн «Время» показывает контроль комнаты. */
const shownSettings = (): Settings =>
  online ? { ...settings, time: TIME_IDS.find((id) => id === game.timeControl()) ?? 'none', events: game.eventsOn() } : settings;

function applySettings(patch: Partial<Settings>) {
  if (online && ('mode' in patch || 'side' in patch || 'level' in patch || 'time' in patch || 'events' in patch)) {
    setup.say('Вы в онлайн-партии: режим, сторону и время не сменить. Нажмите «Выйти» вверху панели');
    return setup.set(shownSettings());
  }
  Object.assign(settings, patch);
  if (patch.side) settings.human = resolveHuman(patch.side); // «случайно» бросает жребий сразу
  saveSettings(settings);
  if (patch.soundSet) playSound('move'); // сразу дать послушать выбранный набор
  if (patch.scene) void backdrops.set(patch.scene);
  setup.set(shownSettings());
  applyLook();
  if (patch.time) {
    if (game.history().length) setup.say('Новое время начнёт действовать с новой партии');
    else showState();
  }
  if ('events' in patch && game.history().length) setup.say('Случайные события начнут действовать с новой партии');
  if (!('mode' in patch || 'side' in patch || 'level' in patch)) return; // звук и оформление партию не трогают
  if (!review.view()) stopThinking(); // в разборе движок занят его расчётом, а компьютер не ходит
  if (patch.mode || patch.side) faceHuman();
  showState(); // подписи кнопок «Сдаться» зависят от режима и цвета
  void think();
}

/** Кто может сдаться: онлайн и против компьютера — человек в любой момент, вдвоём — сторона, которая ходит. */
const resignLabels = (): Partial<Record<Color, string>> =>
  online
    ? seat ? { [seat]: 'Сдаться' } : {}
    : vsCpu() ? { [settings.human]: 'Сдаться' } : { [game.turn()]: game.turn() === 'w' ? 'Белые сдаются' : 'Чёрные сдаются' };

/** Подписи игроков в карточках: «Вы» и соперник, вдвоём — цвета. */
const playerNames = (): Record<Color, string> => {
  const me = online ? seat : vsCpu() ? settings.human : null;
  if (!me) return { w: 'Белые', b: 'Чёрные' };
  const other = online ? 'Соперник' : `Компьютер · ${LEVELS[settings.level].name}`;
  return me === 'w' ? { w: 'Вы', b: other } : { w: other, b: 'Вы' };
};

const tickClock = () => panel.clock(shownTime(), !!timeControl());

/** Вышло время — партия окончена. Вызывается по таймеру и перед каждым действием: фоновая вкладка тормозит таймеры. */
function checkFlag() {
  const side = game.turn();
  if (online || !timeControl() || game.outcome().over || shownTime()[side] > 0) return; // онлайн: судит сервер
  game.flag(side);
  stopThinking();
  closePromotion();
  controller.deselect();
  showState();
  save();
  announceEnd(150);
}
setInterval(() => {
  checkFlag();
  tickClock();
}, 100);

const aborted = () => {
  const o = game.outcome();
  return o.over && o.reason === 'aborted';
};

/** Сохраняет партию вместе с остатком времени. */
function save() {
  if (online) return; // сетевую партию хранит сервер; здесь она затёрла бы локальную
  if (timeControl()) game.setSpent(clock.read());
  persist(game);
}
// Пока страница закрыта, время не идёт: запоминаем остаток, уходя со страницы.
const saveClock = () => timeControl() && save();
addEventListener('pagehide', saveClock);
document.addEventListener('visibilitychange', () => document.hidden && saveClock());

const showState = () => {
  const captured = game.captured();
  const moves = game.history();
  if (!moves.length && !game.outcome().over) {
    clock.reset(); // новая партия (своя или с сервера)
    if (!online) {
      game.setTimeControl(settings.time);
      game.setEvents(settings.events);
    }
  }
  // на контроле времени часы стоят до первого хода белых
  const waiting = !!timeControl() && !moves.length;
  clock.run(game.outcome().over || waiting ? null : game.turn());
  const shown = review.view();
  panel.update({
    moves, captured, outcome: game.outcome(), turn: game.turn(), resign: resignLabels(), names: playerNames(),
    bottom: (online ? seat : vsCpu() ? settings.human : null) ?? 'w',
    canUndo: !timeControl(),
    review: shown,
    notes: Object.fromEntries(game.events().map((e) => [e.ply, eventText(e.event)])),
    lead: game.eventsOn() ? boardBalance(shown ? shown.position.fen : game.fen()) : undefined, // взятые фигуры при событиях силу не показывают
  });
  tickClock();
  if (tray.set(shown ? shown.position.captured : captured)) wake();
  if (!game.outcome().over) {
    finaleToken++; // партия идёт (новая или после отмены): убираем осколки, конфетти и надпись
    finale.clear();
    overlay.clear();
  }
};

/** Завершает партию (сдача или ничья): отменяет расчёт компьютера, сохраняет и обновляет панель. */
function endGame(action: () => boolean) {
  checkFlag(); // время могло выйти, пока был открыт вопрос «Сдаться?»
  stopThinking();
  if (!action()) return;
  controller.deselect();
  showState();
  save();
  announceEnd(150);
}

function resign(loser: Color) {
  if (game.outcome().over) return;
  if (online) {
    if (loser === seat && confirm('Сдаться?')) link?.send({ type: 'resign' });
    return;
  }
  const who = vsCpu() ? 'Сдаться?' : `${loser === 'w' ? 'Белые' : 'Чёрные'} сдаются?`;
  if (confirm(who)) endGame(() => game.resign(loser));
}

let evaluating = false;

/** Вдвоём — подтверждение обоих; против компьютера решает оценка позиции Stockfish. */
async function offerDraw() {
  if (game.outcome().over || evaluating) return;
  if (online) {
    if (!seat) return;
    if (remoteDraw && remoteDraw !== seat) {
      if (confirm('Принять ничью?')) link?.send({ type: 'acceptDraw' });
    } else {
      link?.send({ type: 'offerDraw' });
      setup.say('Предложение ничьи отправлено');
    }
    return;
  }
  if (!vsCpu()) {
    if (confirm('Оба игрока согласны на ничью?')) endGame(() => game.agreeDraw());
    return;
  }
  stopThinking();
  evaluating = true;
  setup.say('Компьютер оценивает позицию…');
  const fen = game.fen();
  const plies = game.history().length;
  let score: number | null = null;
  try {
    score = await stockfish().evaluate(fen);
  } catch (err) {
    console.error('Stockfish:', err);
  }
  evaluating = false;
  if (score === null || game.fen() !== fen || game.outcome().over) return; // отменено или позиция изменилась
  const engineScore = game.turn() === settings.human ? -score : score; // оценка идёт для стороны, чей ход
  if (acceptsDraw(engineScore, plies)) return endGame(() => game.agreeDraw());
  setup.say('Компьютер отклонил ничью');
  void think();
}
let editor: ReturnType<typeof createEditor> | null = null;
const banner = createEventBanner();
const controller = createController({
  dom: renderer.domElement, camera, pieces, animator, highlights, game,
  isHuman: humanTurn,
  toTray: (type, color) => tray.reserve(color === 'w' ? 'b' : 'w', type), // взял противоположный цвет
  premove: () => (online ? !!seat : vsCpu()),
  onSettled: () => {
    if (controller.firePremove()) return; // думать компьютеру снова будем после этого хода
    // вдвоём за одним экраном: доска поворачивается к тому, кто ходит
    if (settings.autoRotate && !online && !vsCpu() && !game.outcome().over) rig.setView(game.turn() === 'w' ? 'white' : 'black');
    void think();
  },
  onMove: (m) => {
    playSound(soundKind(m));
    link?.send({ type: 'move', from: m.from, to: m.to, promotion: m.promotion });
    if (game.outcome().over) announceEnd(700);
  },
  onChange: () => {
    showState(); // сначала переключаются часы, потом сохранение
    save();
  },
  disabled: () => !!editor?.active,
  onEvent: ({ event }) => {
    banner.show(eventText(event));
    playSound('event');
  },
  reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  instant: () => (timeControl()?.base ?? Infinity) <= 60_000, // буллет (минута и меньше)
  canMove: () => {
    checkFlag();
    return !game.outcome().over;
  },
});

/** Доска и панель по состоянию разбора; после закрытия — снова позиция партии. */
function showReview() {
  const shown = review.view();
  if (!shown) controller.sync();
  else {
    const { fen, move } = shown.position;
    const at = createGame(fen);
    const best = shown.best;
    // лучший ход: подсветка фигуры и точка (или кольцо взятия) на клетке назначения
    controller.preview(fen, {
      selected: best?.from ?? null,
      targets: best ? at.legalMoves(best.from).filter((t) => t.to === best.to) : [],
      last: shown.position.event ? eventSquares(shown.position.event) : move,
      check: at.checkSquare(),
    });
  }
  showState();
  wake();
}

const review = createReview({
  analyse: (fen) => stockfish().analyse(fen),
  cancel: () => engine?.cancel(),
  onChange: showReview,
});

function openReview() {
  if (!game.outcome().over) return;
  banner.clear();
  finaleToken++; // убираем эффекты конца партии: на доске будут позиции из разбора
  finale.clear();
  overlay.clear();
  review.open(game.save(), game.outcome());
}

/** Новая партия (с позиции `fen`, если она есть); `extra` — доп. настройка партии до расстановки. */
function beginFrom(mode: Settings['mode'], fen: string | null, extra?: () => void): boolean {
  applySettings({ mode });
  if (!newGame()) return false;
  stopThinking(); // newGame уже запустил расчёт для начальной позиции
  if (fen) game.reset(fen);
  game.setTimeControl(settings.time);
  game.setEvents(settings.events);
  extra?.();
  controller.sync();
  faceHuman();
  showState();
  save();
  void think();
  return true;
}

function newGame(): boolean {
  review.close();
  banner.clear();
  if (!controller.reset()) return false;
  stopThinking();
  if (settings.side === 'random') {
    settings.human = resolveHuman('random'); // в каждой новой партии жребий заново
    saveSettings(settings);
  }
  faceHuman();
  void think();
  return true;
}

const setup = createSetup(applySettings);
const panel = createPanel(
  () => {
    if (online) return setup.say('В онлайн-партии отмена хода недоступна');
    if (timeControl()) return setup.say('В партии на время отмена хода недоступна');
    if (controller.reopen()) { // сначала снимаем сдачу или ничью, ходы остаются
      stopThinking();
      void think();
      return;
    }
    if (!controller.undo()) return;
    stopThinking();
    // против компьютера откатываем до своего хода: ход человека и ответ компьютера
    while (vsCpu() && game.turn() !== settings.human && controller.undo()); // после события ходов может быть больше двух
    banner.clear();
    void think();
  },
  () => {
    if (online) return setup.say('В онлайн-партии новая партия недоступна');
    if (!confirm('Начать новую партию? Текущая будет потеряна.')) return;
    newGame();
  },
  setup.el,
  resign,
  () => void offerDraw(),
  openReview,
);
// над карточками игроков: на телефоне управление разбором видно без прокрутки
document.querySelector('.panel .player')!.before(review.el);

avoid(document.querySelector('.panel')!, document.querySelector('.view-bar')!);
setup.set(settings);
if (!online && restore(game)) {
  controller.sync();
  clock.reset(game.spent());
}
showState();
faceHuman();
void think();

// Строка онлайн-статуса с ссылкой: в офлайне скрыта, рядом кнопка входа в онлайн.
const info = document.createElement('div');
info.className = 'online';
info.hidden = !online;
const infoText = document.createElement('div');
info.append(infoText);
// комната из поиска: соперника уже подобрали, приглашать некого
const fromSearch = roomId !== null && matchTime(roomId) !== null;
if (online && !fromSearch) info.append(createInvite(inviteLink()));
setup.el.append(info);

function renderInfo() {
  const who = seat ? `Вы играете ${seat === 'w' ? 'белыми' : 'чёрными'}` : 'Место не занято';
  const opp = lastState && seat ? (lastState.seats[seat === 'w' ? 'b' : 'w'] ? 'соперник в комнате' : 'ждём соперника') : '';
  const hint = !fromSearch
    ? ''
    : aborted()
      ? 'Нажмите «Выйти», чтобы искать снова'
      : !game.history().length && !game.outcome().over ? `Первый ход нужно сделать за ${FIRST_MOVE_MS / 1000} секунд` : '';
  const events = game.eventsOn() ? 'случайные события включены' : '';
  infoText.textContent = [who, opp, events, status, hint].filter(Boolean).join('. ') + '.';
}

/** Состояние от сервера: подтягиваем партию, если она отличается от локальной (свой ход приходит эхом). */
function applyRemote(s: RoomState) {
  const wasOver = game.outcome().over;
  if (s.pgn !== game.save()) {
    review.close(); // партия на сервере другая: разбор прежней не к месту
    const prev = game.history();
    const prevEvents = game.events().length;
    if (s.pgn) game.load(s.pgn);
    else game.reset();
    const now = game.history();
    const added = now.slice(prev.length);
    const steps = game.steps();
    const tail = steps.at(-1);
    const moveStep = [...steps].reverse().find((x) => x.type === 'move');
    // ровно один новый ход соперника (и, может быть, событие после него): показываем его, а не просто ставим позицию
    const one =
      moveStep?.type === 'move' && added.filter((m) => m !== '—').length === 1 && prev.every((m, i) => m === now[i]) && moveStep.move.san === added[0];
    if (one) {
      playSound(soundKind(moveStep.move));
      const event = tail?.type === 'event' ? tail.entry : undefined;
      void controller.showRemote(moveStep.move, event).then((ok) => ok || controller.sync()); // ввод был занят: без анимации
    } else if (tail?.type === 'event' && game.events().length === prevEvents + 1 && added.every((m) => m === '—')) {
      // наш ход вызвал событие: ход уже на доске, показываем только событие
      void controller.showRemote(null, tail.entry).then((ok) => ok || controller.sync());
    } else controller.sync();
  }
  lastState = s;
  remoteDraw = s.drawOffer;
  save();
  if (timeControl()) clock.reset(s.spent); // дальше часы идут от серверного времени
  setup.set(shownSettings()); // в списке «Время» — контроль комнаты, а не свой
  if (!wasOver && game.outcome().over) {
    closePromotion(); // партия кончилась, пока выбирали фигуру
    controller.deselect();
  }
  showState();
  if (!wasOver && game.outcome().over) announceEnd(150);
  if (s.drawOffer && s.drawOffer !== seat) setup.say('Соперник предлагает ничью: нажмите «Ничья», чтобы принять');
  renderInfo();
}

// Расстановка 960 от создателя комнаты: `?room=…&c960=N`
const n960 = Number(new URLSearchParams(location.search).get('c960') ?? NaN);
const start960 = Number.isInteger(n960) && n960 >= 0 && n960 < POSITIONS_960 ? fen960(n960) : undefined;

if (online) {
  // Заметная плашка вверху панели: видно, что партия онлайн, и есть выход в обычный режим
  const banner = document.createElement('div');
  banner.className = 'online-banner';
  banner.innerHTML = '<span class="dot" aria-hidden="true"></span><span class="label">Онлайн-партия</span>';
  const leave = document.createElement('button');
  leave.type = 'button';
  leave.textContent = 'Выйти';
  leave.addEventListener('click', () => {
    if (game.history().length && !game.outcome().over && !confirm('Выйти из онлайн-партии? Соперник останется в комнате.')) return;
    location.href = location.pathname; // адрес без ?room: обычный режим
  });
  banner.append(leave);
  document.querySelector('.panel .fold')!.after(banner);

  renderInfo();
  link = connectRoom(roomId, settings.time, {
    onSeat: (s) => {
      seat = s;
      rig.setView(s === 'b' ? 'black' : 'white');
      renderInfo();
    },
    onState: applyRemote,
    onError: (e) => setup.say(e),
    onStatus: (t) => {
      status = t;
      renderInfo();
    },
  }, start960, settings.events);
} else {
  const start = document.createElement('button');
  start.className = 'online-start';
  start.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>Играть по ссылке';
  start.addEventListener('click', () => {
    location.href = `${location.pathname}?room=${newRoomId()}`;
  });
  setup.el.append(start, createSearch((room) => (location.href = `${location.pathname}?room=${encodeURIComponent(room)}`)));
}

setupApp();

if (!online) {
  const unfinished = () => game.history().length > 0 && !game.outcome().over;
  /** Текст из окна импорта: PGN открывается в разборе, FEN начинает партию вдвоём. null — принято. */
  const importText = (raw: string): string | null => {
    const text = raw.trim();
    if (!text) return 'Вставьте запись партии или позицию';
    const probe = createGame();
    const isPgn = probe.load(text) && probe.history().length > 0;
    const isFen = !isPgn && text.includes('/') && !text.includes('.');
    if (!isPgn && !isFen) return 'Не удалось прочитать запись. Нужен PGN с ходами или FEN';
    if (isFen && checkPosition(text)) return checkPosition(text);
    if (unfinished() && !confirm('Заменить текущую партию? Она будет потеряна.')) return '';
    finaleToken++; // убираем эффекты конца прежней партии
    finale.clear();
    overlay.clear();
    review.close();
    if (isFen) {
      if (!beginFrom('pvp', text)) return 'Не удалось начать партию: доска занята';
    } else {
      applySettings({ mode: 'pvp' });
      stopThinking();
      game.load(text);
      game.setTimeControl('none'); // часы из чужой партии не нужны
      controller.sync();
      faceHuman();
      showState();
      save();
      review.open(game.save(), game.outcome());
    }
    menu.close();
    return null;
  };
  const importer = createImportDialog(importText);
  const menu = createMenu({
    canContinue: unfinished,
    onNew: (mode) => {
      if (unfinished() && !confirm('Начать новую партию? Текущая будет потеряна.')) return;
      applySettings({ mode });
      if (newGame()) menu.close();
    },
    onOpening: (mode, opening) => {
      if (unfinished() && !confirm('Начать новую партию? Текущая будет потеряна.')) return;
      applySettings({ mode });
      if (!newGame()) return;
      stopThinking(); // newGame уже запустил расчёт для начальной позиции
      game.setTimeControl(settings.time); // ходы дебюта уже в истории: showState время не поставит
      game.setEvents(settings.events);
      for (const san of opening.moves) game.moveSan(san);
      controller.sync();
      faceHuman();
      showState();
      save();
      void think();
      menu.close();
    },
    onHandicap: (mode, odds) => {
      if (unfinished() && !confirm('Начать новую партию? Текущая будет потеряна.')) return;
      const withTime = () => odds.time && settings.time !== 'none' && game.setTimeOdds(odds.time.color, odds.time.seconds);
      if (beginFrom(mode, odds.piece ? handicapFen(odds.piece) : null, withTime)) menu.close();
    },
    onImport: () => importer.open(),
    on960: (mode, n) => {
      if (mode === 'link') {
        location.href = `${location.pathname}?room=${newRoomId()}&c960=${n}`;
        return;
      }
      if (unfinished() && !confirm('Начать новую партию? Текущая будет потеряна.')) return;
      if (!beginFrom(mode, fen960(n))) return;
      menu.close();
      setup.say(`Шахматы 960, расстановка № ${n}`);
    },
    onEditor: () => {
      menu.close();
      editor!.open(game.fen());
    },
    onLink: () => {
      location.href = `${location.pathname}?room=${newRoomId()}`;
    },
    onMatch: (room) => {
      location.href = `${location.pathname}?room=${encodeURIComponent(room)}`;
    },
  });
  editor = createEditor({
    dom: renderer.domElement,
    camera,
    onChange: (fen) => controller.preview(fen, { selected: null, targets: [], last: null, check: null }),
    onPlay: (mode, fen) => {
      if (unfinished() && !confirm('Начать новую партию? Текущая будет потеряна.')) return;
      if (!beginFrom(mode, fen)) return;
      editor!.close(); // вернёт доску к партии, уже с новой позицией
    },
    onClose: () => controller.sync(),
  });
  avoid(editor.el); // доска вписывается левее панели конструктора
  menu.open(true);
}

// ВРЕМЕННО: витрина финалов и звуков по адресу ?showcase. Удалить вместе с src/ui/showcase.ts.
if (new URLSearchParams(location.search).has('showcase')) {
  createShowcase({
    reset: () => controller.reset(),
    mate: (kind) => finale.mate('b', kind),
    celebrate: () => finale.confetti('w'),
    show: () => overlay.show('win', 'Победа белых', 'Витрина'),
    sound: (kind) => sounds.play(kind, settings.soundSet),
  });
}
