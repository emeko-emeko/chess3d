import { createGame } from './game/game';
import { persist, restore } from './game/storage';
import { createController } from './input/controller';
import { createScene } from './scene/scene';
import { createPanel } from './ui/panel';
import { createViewBar } from './ui/views';

const { rig, camera, renderer, pieces, highlights, animator } = createScene(document.body);
createViewBar((id) => rig.setView(id));
const game = createGame();
const showState = () => panel.update({ moves: game.history(), captured: game.captured(), outcome: game.outcome() });
const controller = createController({
  dom: renderer.domElement, camera, pieces, animator, highlights, game,
  onChange: () => {
    persist(game);
    showState();
  },
});
const panel = createPanel(
  () => controller.undo(),
  () => {
    if (confirm('Начать новую партию? Текущая будет потеряна.')) controller.reset();
  },
);
if (restore(game)) controller.sync();
showState();
