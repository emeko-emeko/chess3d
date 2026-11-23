import { createGame } from './game/game';
import { createController } from './input/controller';
import { createScene } from './scene/scene';
import { createViewBar } from './ui/views';

const { rig, camera, renderer, pieces, highlights, animator } = createScene(document.body);
createViewBar((id) => rig.setView(id));
createController({ dom: renderer.domElement, camera, pieces, animator, highlights, game: createGame() });
