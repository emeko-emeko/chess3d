import * as THREE from 'three';
import { createAnimator } from './animator';
import { createBoard } from './board';
import { createCameraRig } from './camera';
import { createHighlights } from './highlights';
import { createLights } from './lights';
import { createPieces, START_FEN } from './pieces';
import { createFinale } from './finale';
import { createTray } from './tray';

const IDLE_MS = 1500;
const FIT_TAN = 0.38; // tan(половина горизонтального угла), при котором доска влезает по ширине на расстоянии вида
const MAX_FOV = 70; // шире искажает перспективу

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
  const tray = createTray();
  const finale = createFinale(scene, pieces, animator);
  scene.add(createBoard(), highlights.group, pieces, tray.group, ...createLights());

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  const rig = createCameraRig(camera, renderer.domElement);

  // Рисуем по требованию: после последнего события или движения ещё IDLE_MS, потом кадры не тратим (батарея телефона).
  let awakeUntil = 0;
  const wake = () => {
    awakeUntil = performance.now() + IDLE_MS;
  };
  for (const type of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'click', 'change'])
    window.addEventListener(type, wake, { capture: true, passive: true });
  window.addEventListener('pointermove', (e) => e.buttons && wake(), { capture: true, passive: true });

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // вертикальный экран: расширяем угол обзора, чтобы доска помещалась по ширине
    camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(FIT_TAN / camera.aspect)), 45, MAX_FOV);
    camera.updateProjectionMatrix();
    wake();
  };
  window.addEventListener('resize', resize);
  resize();

  let last = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.1); // clamp: после паузы вкладки не прыгаем
    last = now;
    const animating = animator.busy; // до update: кадр, в котором твин доходит до конца, тоже рисуем
    const moved = rig.update(dt);
    animator.update(dt);
    if (moved || animating) wake();
    if (performance.now() < awakeUntil) renderer.render(scene, camera);
  });
  const setBackground = (hex: number) => {
    (scene.background as THREE.Color).set(hex);
    wake();
  };
  return { scene, camera, renderer, rig, pieces, highlights, animator, tray, finale, wake, setBackground };
}
