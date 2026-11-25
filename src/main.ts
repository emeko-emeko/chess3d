import { acceptsDraw } from './ai/draw';
import { createSounds, endSound, soundKind, type SoundKind } from './audio/sounds';
import { applyStyle } from './scene/styles';
import { applyTheme, BACKGROUND } from './ui/theme';
import { createStockfish, type Engine } from './ai/engine';
import { LEVELS } from './ai/levels';
import { createGame, type Color } from './game/game';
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

const { rig, camera, renderer, pieces, highlights, animator, tray, finale, wake, setBackground } = createScene(document.body);
createViewBar((id) => rig.setView(id));
const game = createGame();
const settings = loadSettings();
const sounds = createSounds();

/** Тема, фон сцены и материалы по текущим настройкам. */
function applyLook() {
  applyTheme(settings.theme);
  setBackground(BACKGROUND[settings.theme]);
  applyStyle(settings.style);
  wake();
}
applyLook();
const playSound = (kind: SoundKind) => settings.sound && sounds.play(kind);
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
    if (token !== finaleToken || !o.over) return;
    const human = vsCpu() ? settings.human : null;
    const kind = endSound(o, human) as FinaleKind; // конец партии: win, lose или draw
    const winner = o.winner;
    const kingScene = !!winner && (o.reason === 'checkmate' || o.reason === 'resign');
    if (kingScene) finale.mate(winner === 'w' ? 'b' : 'w', o.reason === 'resign' ? 'fall' : pickMate());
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
const humanTurn = () => !vsCpu() || game.turn() === settings.human;
const faceHuman = () => {
  if (vsCpu()) rig.setView(settings.human === 'b' ? 'black' : 'white');
};

// Stockfish создаём при первом ходе компьютера: в игре вдвоём он не нужен.
let engine: Engine | null = null;
let epoch = 0; // растёт при отмене: ответ устаревшего расчёта игнорируется
let thinking = false;

function stopThinking() {
  epoch++;
  thinking = false;
  engine?.cancel();
  setup.thinking(false);
}

/** Ход компьютера, если сейчас его очередь. Безопасно вызывать когда угодно: лишние вызовы ничего не делают. */
async function think() {
  if (humanTurn() || thinking || game.outcome().over) return;
  const mine = ++epoch;
  thinking = true;
  setup.thinking(true);
  let move = null;
  try {
    move = await (engine ??= createStockfish()).bestMove(game.fen(), LEVELS[settings.level]);
  } catch (err) {
    console.error('Stockfish:', err);
  }
  if (mine !== epoch) return; // отменено: индикатор уже сброшен
  thinking = false;
  setup.thinking(false);
  if (move) await controller.play(move.from, move.to, move.promotion);
}

function applySettings(patch: Partial<Settings>) {
  Object.assign(settings, patch);
  if (patch.side) settings.human = resolveHuman(patch.side); // «случайно» бросает жребий сразу
  saveSettings(settings);
  setup.set(settings);
  applyLook();
  if (!('mode' in patch || 'side' in patch || 'level' in patch)) return; // звук и оформление партию не трогают
  stopThinking();
  if (patch.mode || patch.side) faceHuman();
  showState(); // подписи кнопок «Сдаться» зависят от режима и цвета
  void think();
}

/** Сдача доступна любому игроку в любой момент: вдвоём две кнопки, против компьютера одна. */
const resignLabels = (): Partial<Record<Color, string>> =>
  vsCpu() ? { [settings.human]: 'Сдаться' } : { w: 'Сдаются белые', b: 'Сдаются чёрные' };

const showState = () => {
  const captured = game.captured();
  panel.update({ moves: game.history(), captured, outcome: game.outcome(), resign: resignLabels() });
  if (tray.set(captured)) wake();
  if (!game.outcome().over) {
    finaleToken++; // партия идёт (новая или после отмены): убираем осколки, конфетти и надпись
    finale.clear();
    overlay.clear();
  }
};

/** Завершает партию (сдача или ничья): отменяет расчёт компьютера, сохраняет и обновляет панель. */
function endGame(action: () => boolean) {
  stopThinking();
  if (!action()) return;
  controller.deselect();
  persist(game);
  showState();
  announceEnd(150);
}

function resign(loser: Color) {
  if (game.outcome().over) return;
  const who = vsCpu() ? 'Сдаться?' : `${loser === 'w' ? 'Белые' : 'Чёрные'} сдаются?`;
  if (confirm(who)) endGame(() => game.resign(loser));
}

let evaluating = false;

/** Вдвоём — подтверждение обоих; против компьютера решает оценка позиции Stockfish. */
async function offerDraw() {
  if (game.outcome().over || evaluating) return;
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
    score = await (engine ??= createStockfish()).evaluate(fen);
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
  onSettled: () => void think(),
  onMove: (m) => {
    playSound(soundKind(m));
    if (game.outcome().over) announceEnd(700);
  },
  onChange: () => {
    persist(game);
    showState();
  },
});

const setup = createSetup(applySettings);
const panel = createPanel(
  () => {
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
    if (!confirm('Начать новую партию? Текущая будет потеряна.') || !controller.reset()) return;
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
);

setup.set(settings);
if (restore(game)) controller.sync();
showState();
faceHuman();
void think();

// ВРЕМЕННО: витрина финалов и звуков по адресу ?showcase. Удалить вместе с src/ui/showcase.ts.
if (new URLSearchParams(location.search).has('showcase')) {
  createShowcase({
    reset: () => controller.reset(),
    mate: (kind) => finale.mate('b', kind),
    celebrate: () => finale.confetti('w'),
    show: () => overlay.show('win', 'Победа белых', 'Витрина'),
    sound: (kind) => sounds.play(kind),
  });
}
