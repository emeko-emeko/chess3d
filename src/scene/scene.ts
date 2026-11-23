import * as THREE from 'three';
import { createAnimator } from './animator';
import { createBoard } from './board';
import { createCameraRig } from './camera';
import { createHighlights } from './highlights';
import { createLights } from './lights';
import { createPieces, START_FEN } from './pieces';

export function createScene(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1d22);
  const animator = createAnimator();
  const pieces = createPieces(START_FEN);
  const highlights = createHighlights();
  scene.add(createBoard(), highlights.group, pieces, ...createLights());

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  const rig = createCameraRig(camera, renderer.domElement);

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  let last = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.1); // clamp: после паузы вкладки не прыгаем
    last = now;
    rig.update(dt);
    animator.update(dt);
    renderer.render(scene, camera);
  });
  return { scene, camera, renderer, rig, pieces, highlights, animator };
}
