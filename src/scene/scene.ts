import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { N8AOPass } from 'n8ao';
import { createAnimator } from './animator';
import { createBoard } from './board';
import { createCameraRig } from './camera';
import { createHighlights } from './highlights';
import { createLights } from './lights';
import { createPieces, START_FEN } from './pieces';
import { createFinale } from './finale';
import { createTray } from './tray';
import { BOARD_TOP, positionToSquare } from './squares';

// --- Настройки картинки (камера: views.ts, свет: lights.ts, цвета: styles.ts, фигуры: pieces.ts) ---
const MSAA_SAMPLES = 4; // сглаживание краёв
const MAX_PIXEL_RATIO = 2; // потолок плотности пикселей на компьютере
const TOUCH_PIXEL_RATIO = 1.5; // на телефоне ниже: ради частоты кадров
const IDLE_MS = 1500;
const FOV = 38; // вертикальный угол обзора, °: меньше — камера дальше и слабее искажение перспективы
const FIT_TAN = 0.38; // tan(половина горизонтального угла), при котором доска влезает по ширине на расстоянии вида
const MAX_FOV = 70; // шире искажает перспективу
const HOVER_LIFT = 0.12; // подъём фигуры под курсором

export function createScene(container: HTMLElement) {
  const touch = matchMedia('(pointer: coarse)').matches;
  // плотность экрана меняется при переносе окна между мониторами, поэтому читаем её и в resize
  const pixelRatio = () => Math.min(window.devicePixelRatio, touch ? TOUCH_PIXEL_RATIO : MAX_PIXEL_RATIO);
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true }); // antialias холста не нужен: сглаживается буфер N8AO ниже
  } catch (err) {
    // без WebGL играть нечем: объясняем и прерываем запуск
    const note = document.createElement('p');
    note.className = 'no-webgl';
    note.setAttribute('role', 'alert');
    note.textContent =
      '3D-графика в этом браузере недоступна. Включите аппаратное ускорение в настройках браузера, ' +
      'перезапустите его или откройте игру в другом браузере.';
    container.appendChild(note);
    throw err;
  }
  renderer.setPixelRatio(pixelRatio());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMappingExposure = 0.78; // без этого слоновая кость и светлые клетки выгорают до белого
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // мягкие отражения от «комнаты»: лак фигур бликует, тёмные стороны не проваливаются в черноту
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnvironment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // фон-сцена с HDRI заменяет его своим
  scene.environment = roomEnvironment;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  // «Без фона»: светлое пятно под доской и тёмные края, текстурой (постобработка рисует кадр непрозрачным)
  const plainCanvas = document.createElement('canvas');
  plainCanvas.width = 512;
  plainCanvas.height = 512;
  const plainBackground = new THREE.CanvasTexture(plainCanvas);
  plainBackground.colorSpace = THREE.SRGBColorSpace;
  scene.background = plainBackground;
  const animator = createAnimator();
  const pieces = createPieces(START_FEN);
  const highlights = createHighlights();
  const tray = createTray();
  const finale = createFinale(scene, pieces, animator);
  const board = createBoard();
  const labels = board.getObjectByName('labels')!;
  scene.add(board, highlights.group, pieces, tray.group, ...createLights());

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 300); // небо «Космоса» и панорамы дальше 100
  const rig = createCameraRig(camera, renderer.domElement);

  // Постобработка: мягкое затенение в углах и у оснований (N8AO), вывод цвета, лёгкая виньетка для глубины.
  const composer = new EffectComposer(renderer);
  const ao = new N8AOPass(scene, camera, 1, 1);
  Object.assign(ao.configuration, {
    aoRadius: 0.6, // в клетках: тень у основания фигуры и в стыке доски со столом
    distanceFalloff: 1,
    intensity: 2.2,
    gammaCorrection: false, // цвет выводит OutputPass
  });
  // MSAA: N8AOPass сам рисует сцену в этот буфер, поэтому сглаживание включается здесь, а не на холсте.
  ao.beautyRenderTarget.samples = MSAA_SAMPLES;
  // halfRes у n8ao 1.10 несовместим с three 0.187 (MRT-цель без textures): ошибка в каждом кадре, холст остаётся пустым.
  // Телефону дешевле иначе: меньше выборок и ниже плотность пикселей.
  if (touch) {
    ao.configuration.aoSamples = 8;
    ao.configuration.denoiseSamples = 4;
  }
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  const vignette = new ShaderPass(VignetteShader);
  vignette.uniforms.offset.value = 1.05;
  vignette.uniforms.darkness.value = 1.15;
  composer.addPass(vignette);

  // Рисуем по требованию: после последнего события или движения ещё IDLE_MS, потом кадры не тратим (батарея телефона).
  let awakeUntil = 0;
  const wake = () => {
    awakeUntil = performance.now() + IDLE_MS;
  };
  for (const type of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'click', 'change'])
    window.addEventListener(type, wake, { capture: true, passive: true });
  window.addEventListener('pointermove', (e) => e.buttons && wake(), { capture: true, passive: true });

  // Элементы интерфейса поверх холста (панель, кнопки ракурсов): доска вписывается в место рядом с ними.
  const obstacles: Element[] = [];
  const GAP = 12; // px между доской и интерфейсом

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(w, h);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    // вертикальный экран: расширяем угол обзора, чтобы доска помещалась по ширине
    camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(FIT_TAN / camera.aspect)), FOV, MAX_FOV);
    // Свободный прямоугольник: справа отрезаем панель, снизу ряд кнопок, сверху свёрнутую панель телефона.
    let left = 0, right = w, top = 0, bottom = h;
    for (const el of obstacles) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue; // скрыт
      if (r.left > w / 2) right = Math.min(right, r.left - GAP);
      else if (r.top > h / 2) bottom = Math.min(bottom, r.top - GAP);
      else if (r.bottom < h / 2) top = Math.max(top, r.bottom + GAP);
      // иначе элемент закрывает середину (раскрытое меню на телефоне): доску под ним не двигаем
    }
    if (right - left < w * 0.4) (left = 0), (right = w); // слишком узко: лучше под панелью, чем крошечная доска
    // центр доски переносим в центр свободного места
    camera.setViewOffset(w, h, w / 2 - (left + right) / 2, h / 2 - (top + bottom) / 2, w, h);
    camera.updateProjectionMatrix();
    // та же область в NDC холста (−1…1, y вверх), с полями по 2% её размера
    const mx = (right - left) * 0.02;
    const my = (bottom - top) * 0.02;
    const ndcX = (px: number) => (2 * px) / w - 1;
    const ndcY = (py: number) => 1 - (2 * py) / h;
    rig.setBox({ x0: ndcX(left + mx), x1: ndcX(right - mx), y0: ndcY(bottom - my), y1: ndcY(top + my) });
    wake();
  };
  window.addEventListener('resize', resize);
  resize();
  const watcher = new ResizeObserver(resize);
  /** Следить за элементами интерфейса поверх доски: при смене их размера доска вписывается заново. */
  const avoid = (...els: Element[]) => {
    for (const el of els) obstacles.push(el), watcher.observe(el);
    resize();
  };

  // Наведение мышью: фигура под курсором приподнимается. Только вид: выбор и ходы в input/controller.ts.
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP);
  const hit = new THREE.Vector3();
  let hovered: THREE.Object3D | null = null;
  const hover = (next: THREE.Object3D | null) => {
    if (next !== hovered) (hovered = next), wake();
  };
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return hover(null); // на телефоне и при перетаскивании не нужно
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const square = ray.ray.intersectPlane(boardPlane, hit) && positionToSquare(hit.x, hit.z);
    hover((square && pieces.children.find((p) => p.name === square)) || null);
  });
  renderer.domElement.addEventListener('pointerleave', () => hover(null));

  /** Подъём фигур к цели: меши внутри группы, чтобы не спорить с анимацией хода (она двигает саму группу). */
  function liftPieces(dt: number): boolean {
    let moving = false;
    const k = 1 - Math.exp(-18 * dt);
    for (const piece of pieces.children) {
      const goal = piece === hovered ? HOVER_LIFT : 0;
      for (const part of piece.children) {
        const d = goal - part.position.y;
        if (Math.abs(d) < 0.001) continue;
        part.position.y += Math.abs(d) < 0.003 ? d : d * k;
        moving = true;
      }
    }
    return moving;
  }

  /**
   * Подписи поворачиваются к камере с шагом 90°: читаются прямо, с какой стороны ни смотри.
   * Видны только у ближней стороны и у стороны слева от зрителя: дальние мелкие из-за перспективы и не читаются.
   */
  let labelTurn = NaN;
  function turnLabels() {
    const t = rig.controls.target;
    const dx = camera.position.x - t.x;
    const dz = camera.position.z - t.z;
    const len = Math.hypot(dx, dz) || 1;
    // к зрителю плюс немного влево от него: сбоку от доски выбирается левая сторона, как на плоской доске
    const bx = (dx - 0.35 * dz) / len;
    const bz = (dz + 0.35 * dx) / len;
    for (const l of labels.children) {
      const [nx, nz] = l.userData.side as [number, number];
      l.visible = nx * bx + nz * bz > 0;
    }
    const snapped = Math.round(Math.atan2(dx, dz) / (Math.PI / 2)) * (Math.PI / 2);
    if (snapped === labelTurn) return;
    labelTurn = snapped;
    for (const l of labels.children) l.rotation.y = snapped;
  }

  // Покадровые обработчики снаружи (фон-сцена): true — что-то двигается, кадр нужен.
  const frameHooks: ((dt: number) => boolean)[] = [];
  const onFrame = (fn: (dt: number) => boolean) => void frameHooks.push(fn);

  let last = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.1); // clamp: после паузы вкладки не прыгаем
    last = now;
    const animating = animator.busy; // до update: кадр, в котором твин доходит до конца, тоже рисуем
    const moved = rig.update(dt);
    animator.update(dt);
    const lifting = liftPieces(dt);
    turnLabels();
    let hooked = false;
    for (const fn of frameHooks) hooked = fn(dt) || hooked;
    if (moved || animating || lifting || hooked) wake();
    if (performance.now() < awakeUntil) composer.render(dt);
  });
  /** Фон «Без фона»: светлое пятно под доской, к краям темнее. Тон по теме интерфейса. */
  const setBackground = (hex: number) => {
    const c = new THREE.Color(hex);
    const shade = (dl: number) => '#' + c.clone().offsetHSL(0, 0, dl).getHexString();
    const g = plainCanvas.getContext('2d')!;
    const grad = g.createRadialGradient(256, 245, 0, 256, 256, 360);
    grad.addColorStop(0, shade(0.09));
    grad.addColorStop(0.55, shade(0));
    grad.addColorStop(1, shade(-0.07));
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 512);
    plainBackground.needsUpdate = true;
    wake();
  };
  return { scene, camera, renderer, rig, pieces, highlights, animator, tray, finale, wake, setBackground, avoid, onFrame, labels, roomEnvironment, plainBackground };
}
