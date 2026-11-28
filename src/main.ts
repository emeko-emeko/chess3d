import { acceptsDraw } from './ai/draw';
import { createSounds, endSound, soundKind, type SoundKind } from './audio/sounds';
import { applyStyle } from './scene/styles';
import { applyTheme, BACKGROUND } from './ui/theme';
import { createStockfish, type Engine } from './ai/engine';
import { LEVELS, movetimeFor } from './ai/levels';
import { createGame, type Color } from './game/game';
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
import { FIRST_MOVE_MS, matchTime } from './game/match';
import { connectRoom, inviteLink, newRoomId, roomIdFromUrl, type RoomState } from './net/room';
import { setupApp } from './ui/app';
import { createBackdrops } from './scenes';

const { scene, rig, camera, renderer, pieces, highlights, animator, tray, finale, wake, setBackground, avoid, onFrame, labels, roomEnvironment, plainBackground } =
  createScene(document.body);
rig.watchView(createViewBar((id) => rig.setView(id)).setActive);
const game = createGame();
const settings = loadSettings();
const clock = createClock();
// Контроль времени текущей партии. В онлайне его и потраченное время присылает сервер.
const timeControl = () => parseTimeControl(game.timeControl());
/** Что показывают часы: остаток в партии на время, иначе потраченное. */
const shownTime = (): Record<Color, number> => {
  const tc = timeControl();
  return tc ? remaining(tc, clock.read(), game.history().length) : clock.read();
};
const backdrops = createBackdrops({
  renderer, scene, wake, roomEnvironment, plainBackground,
  ctx: { clock: shownTime, moves: () => game.history(), wake },
});
onFrame(backdrops.update);
void backdrops.set(settings.scene, false);
const sounds = createSounds();

// Онлайн: адрес `?room=...`. Место и состояние приходят с сервера, локальная партия их повторяет.
const roomId = roomIdFromUrl();
const online = roomId !== null;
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
  online ? { ...settings, time: TIME_IDS.find((id) => id === game.timeControl()) ?? 'none' } : settings;

function applySettings(patch: Partial<Settings>) {
  if (online && ('mode' in patch || 'side' in patch || 'level' in patch || 'time' in patch)) {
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
    if (!online) game.setTimeControl(settings.time);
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
const controller = createController({
  dom: renderer.domElement, camera, pieces, animator, highlights, game,
  isHuman: humanTurn,
  toTray: (type, color) => tray.reserve(color === 'w' ? 'b' : 'w', type), // взял противоположный цвет
  onSettled: () => {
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
      last: move,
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
  finaleToken++; // убираем эффекты конца партии: на доске будут позиции из разбора
  finale.clear();
  overlay.clear();
  review.open(game.save(), game.outcome());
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
    if (vsCpu() && game.turn() !== settings.human) controller.undo();
    void think();
  },
  () => {
    if (online) return setup.say('В онлайн-партии новая партия недоступна');
    if (!confirm('Начать новую партию? Текущая будет потеряна.')) return;
    review.close();
    if (!controller.reset()) return;
    stopThinking();
    if (settings.side === 'random') {
      settings.human = resolveHuman('random'); // в каждой новой партии жребий заново
      saveSettings(settings);
    }
    faceHuman();
    void think();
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
  infoText.textContent = [who, opp, status, hint].filter(Boolean).join('. ') + '.';
}

/** Состояние от сервера: подтягиваем партию, если она отличается от локальной (свой ход приходит эхом). */
function applyRemote(s: RoomState) {
  const wasOver = game.outcome().over;
  if (s.pgn !== game.save()) {
    review.close(); // партия на сервере другая: разбор прежней не к месту
    if (s.pgn) game.load(s.pgn);
    else game.reset();
    controller.sync();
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
  });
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
