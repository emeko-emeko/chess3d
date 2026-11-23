import { acceptsDraw } from './ai/draw';
import { createStockfish, type Engine } from './ai/engine';
import { LEVELS } from './ai/levels';
import { createGame, type Color } from './game/game';
import { loadSettings, resolveHuman, saveSettings, type Settings } from './game/settings';
import { persist, restore } from './game/storage';
import { createController } from './input/controller';
import { createScene } from './scene/scene';
import { createPanel } from './ui/panel';
import { createSetup } from './ui/setup';
import { createViewBar } from './ui/views';

const { rig, camera, renderer, pieces, highlights, animator } = createScene(document.body);
createViewBar((id) => rig.setView(id));
const game = createGame();
const settings = loadSettings();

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
  stopThinking();
  if (patch.mode || patch.side) faceHuman();
  showState(); // подписи кнопок «Сдаться» зависят от режима и цвета
  void think();
}

/** Сдача доступна любому игроку в любой момент: вдвоём две кнопки, против компьютера одна. */
const resignLabels = (): Partial<Record<Color, string>> =>
  vsCpu() ? { [settings.human]: 'Сдаться' } : { w: 'Сдаются белые', b: 'Сдаются чёрные' };

const showState = () =>
  panel.update({ moves: game.history(), captured: game.captured(), outcome: game.outcome(), resign: resignLabels() });

/** Завершает партию (сдача или ничья): отменяет расчёт компьютера, сохраняет и обновляет панель. */
function endGame(action: () => boolean) {
  stopThinking();
  if (!action()) return;
  controller.deselect();
  persist(game);
  showState();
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
