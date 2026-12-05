import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  DEFAULT_VIEW,
  LIMITS,
  clampTarget,
  getView,
  normalizeWheel,
  smoothFactor,
  viewPosition,
  type ViewId,
} from './views';

const FLY_SECONDS = 0.6;
// Что должно влезть в кадр: рамка доски (board.ts, 4.5 с фаской) и ряды взятых фигур на столе вдоль длинных сторон
// (лотки tray.ts, до z ≈ 5.95), от стола до верха короля.
const FIT_CORNERS = [-1, 1].flatMap((sx) =>
  [-1, 1].flatMap((sz) => [-0.3, 1.7].map((y) => new THREE.Vector3(sx * 4.55, y, sz * 5.95))),
);

/** Свободная от интерфейса часть кадра в координатах NDC (−1…1); доска вписывается в неё. */
export interface FitBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
const ZOOM_SPEED = 0.0015; // на пиксель колеса; обычный щелчок (~100 px) даёт около 16%
const ZOOM_SMOOTH = 12; // 1/с: чем больше, тем быстрее камера догоняет цель зума
const DOUBLE_TAP_MS = 300;
const TAP_SLOP_PX = 8;
const ORIGIN = new THREE.Vector3();

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function createCameraRig(camera: THREE.PerspectiveCamera, dom: HTMLElement) {
  const controls = new OrbitControls(camera, dom);
  // ПКМ — вращение, колёсико (зажать) — перемещение по доске, ЛКМ свободна для ввода ходов.
  controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  controls.enablePan = true;
  // Shift + правая кнопка рисует стрелки и круги (input/controller.ts): камера на этот жест не реагирует.
  // Слушаем в фазе перехвата на window, до OrbitControls, который читает кнопки в момент нажатия.
  addEventListener('pointerdown', (e) => (controls.mouseButtons.RIGHT = e.shiftKey ? null : THREE.MOUSE.ROTATE), true);
  controls.screenSpacePanning = false; // скользим по плоскости доски, не взлетаем
  controls.enableDamping = true;
  controls.minPolarAngle = LIMITS.minPolar;
  controls.maxPolarAngle = LIMITS.maxPolar;
  controls.minDistance = LIMITS.minDistance;
  controls.maxDistance = LIMITS.maxDistance;
  controls.target.set(0, 0, 0);
  dom.addEventListener('contextmenu', (e) => e.preventDefault());

  let box: FitBox = { x0: -0.94, x1: 0.94, y0: -0.84, y1: 0.84 };
  let fly: { from: THREE.Spherical; to: THREE.Spherical; fromTarget: THREE.Vector3; t: number; fromFov: number; toFov: number } | null = null;
  // Угол обзора: базовый задаёт scene.ts по форме окна, ракурс умножает его на fovScale.
  let baseFov = camera.fov;
  let fovScale = 1;
  const applyFov = (scale: number) => {
    fovScale = scale;
    camera.fov = baseFov * scale;
    camera.updateProjectionMatrix();
  };
  let zoomGoal: number | null = null; // целевая дистанция от прокрутки колеса

  const probe = new THREE.PerspectiveCamera();
  const p = new THREE.Vector3();
  /** Наименьшее расстояние до центра доски, при котором вся доска видна под углами phi/theta (бинарный поиск). */
  function fitDistance(phi: number, theta: number, scale = fovScale): number {
    probe.copy(camera);
    probe.fov = baseFov * scale;
    probe.updateProjectionMatrix();
    let lo = 3;
    let hi = 80;
    for (let i = 0; i < 24; i++) {
      const d = (lo + hi) / 2;
      probe.position.setFromSphericalCoords(d, phi, theta);
      probe.lookAt(ORIGIN);
      probe.updateMatrixWorld();
      const fits = FIT_CORNERS.every((c) => {
        p.copy(c).project(probe);
        return p.z < 1 && p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1;
      });
      if (fits) hi = d;
      else lo = d;
    }
    controls.maxDistance = Math.max(LIMITS.maxDistance, hi * 1.25); // узкий экран: дать отъехать дальше вписанного
    return hi;
  }

  /** Вписывает доску в кадр, не меняя угол обзора (после ресайза окна). */
  function fit() {
    if (fly) {
      fly.to.radius = fitDistance(fly.to.phi, fly.to.theta, fly.toFov);
      return;
    }
    zoomGoal = null;
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    s.radius = fitDistance(s.phi, s.theta);
    camera.position.setFromSpherical(s).add(controls.target);
    controls.update();
  }

  // Текущий быстрый вид для подсветки кнопки; ручное вращение или сдвиг камеры его сбрасывает.
  let current: ViewId | null = null;
  let onView: (id: ViewId | null) => void = () => {};
  const announce = (id: ViewId | null) => {
    current = id;
    onView(id);
  };
  controls.addEventListener('start', () => announce(null));

  function setView(id: ViewId, animate = true) {
    announce(id);
    const v = getView(id);
    const to = new THREE.Spherical().setFromVector3(viewPosition(v));
    const toFov = v.fovScale ?? 1;
    to.radius = fitDistance(to.phi, to.theta, toFov);
    zoomGoal = null;
    if (!animate) {
      applyFov(toFov);
      controls.target.set(0, 0, 0);
      camera.position.setFromSpherical(to);
      camera.lookAt(0, 0, 0);
      controls.update();
      return;
    }
    const fromTarget = controls.target.clone();
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(fromTarget));
    // кратчайший путь по азимуту
    const d = ((((to.theta - from.theta) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    to.theta = from.theta + d;
    fly = { from, to, fromTarget, t: 0, fromFov: fovScale, toFov };
    controls.enabled = false; // во время перехода ввод заблокирован
  }

  /** Двигает камеру; true — картинка изменилась (переход, зум, вращение с инерцией) и кадр нужен. */
  function update(dt: number): boolean {
    let moving = fly !== null || zoomGoal !== null;
    if (fly) {
      fly.t = Math.min(1, fly.t + dt / FLY_SECONDS);
      const k = ease(fly.t);
      const { from, to } = fly;
      const s = new THREE.Spherical(
        from.radius + (to.radius - from.radius) * k,
        from.phi + (to.phi - from.phi) * k,
        from.theta + (to.theta - from.theta) * k,
      );
      controls.target.lerpVectors(fly.fromTarget, ORIGIN, k);
      applyFov(fly.fromFov + (fly.toFov - fly.fromFov) * k);
      camera.position.setFromSpherical(s).add(controls.target);
      camera.lookAt(controls.target);
      if (fly.t >= 1) {
        fly = null;
        controls.enabled = true;
      }
    } else if (zoomGoal !== null) {
      const offset = camera.position.clone().sub(controls.target);
      const cur = offset.length();
      const next = cur + (zoomGoal - cur) * smoothFactor(dt, ZOOM_SMOOTH);
      const done = Math.abs(zoomGoal - next) < 0.005;
      camera.position.copy(controls.target).add(offset.setLength(done ? zoomGoal : next));
      if (done) zoomGoal = null;
    }
    moving = controls.update() || moving;

    // Цель не выходит за доску: сдвигаем цель и камеру вместе, чтобы угол обзора не менялся.
    const t = controls.target;
    const c = clampTarget(t);
    const dx = c.x - t.x;
    const dz = c.z - t.z;
    if (dx || dz) {
      t.x += dx;
      t.z += dz;
      camera.position.x += dx;
      camera.position.z += dz;
      moving = true;
    }
    return moving;
  }

  // Прокрутка: плавный зум. Перехватываем колесо раньше OrbitControls (он зумит ступенями);
  // щипок двумя пальцами по-прежнему обрабатывает сам OrbitControls.
  dom.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (fly) return;
      const base = zoomGoal ?? camera.position.distanceTo(controls.target);
      const goal = base * Math.exp(normalizeWheel(e, window.innerHeight) * ZOOM_SPEED);
      zoomGoal = THREE.MathUtils.clamp(goal, LIMITS.minDistance, controls.maxDistance);
    },
    { capture: true, passive: false },
  );

  // Двойной клик/тап (ЛКМ и touch) сбрасывает вид. Перетаскивание не считается тапом.
  let down: { x: number; y: number } | null = null;
  let lastTap = { t: 0, x: 0, y: 0 };
  dom.addEventListener('pointerdown', (e) => {
    zoomGoal = null; // ручное управление (щипок, вращение) отменяет догоняющий зум
    down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
  });
  dom.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP_PX) return;
    const near = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) <= TAP_SLOP_PX * 3;
    if (e.timeStamp - lastTap.t < DOUBLE_TAP_MS && near) {
      setView(DEFAULT_VIEW);
      lastTap.t = 0;
    } else {
      lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    }
  });

  setView(DEFAULT_VIEW, false);
  /** Подписка на смену быстрого вида (null — камеру повернули вручную); сразу сообщает текущий. */
  function watchView(fn: (id: ViewId | null) => void) {
    onView = fn;
    fn(current);
  }

  /** Новая свободная область (панель и кнопки поменяли размер) и вписывание в неё. */
  function setBox(next: FitBox) {
    baseFov = camera.fov; // scene.ts только что выставил угол по форме окна
    applyFov(fovScale);
    box = next;
    fit();
  }

  return { controls, setView, update, fit, setBox, watchView };
}
