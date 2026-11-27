import * as THREE from 'three';
import type { Animator } from './animator';
import type { PieceColor } from './fen';
import { PIECE_BASE } from './pieces';
import { BOARD_TOP, SQUARE_SIZE } from './squares';
import { pieceMaterials } from './styles';

export const MATE_ANIMATIONS = ['fall', 'shatter', 'grave'] as const;
export type MateAnimation = (typeof MATE_ANIMATIONS)[number];

/** Случайная анимация короля при мате. `rnd` подставляется в тестах. */
export const pickMate = (rnd: () => number = Math.random): MateAnimation =>
  MATE_ANIMATIONS[Math.min(MATE_ANIMATIONS.length - 1, Math.floor(rnd() * MATE_ANIMATIONS.length))];

const GRAVITY = 14;
const EDGE_X = 4.3; // граница разлёта осколков: рамка доски
const EDGE_Z = 5.0; // по длинной стороне ещё полка с взятыми фигурами
const KING_RADIUS = (PIECE_BASE * SQUARE_SIZE) / 2; // радиус основания: король падает, пока не ляжет на бок
const CONFETTI_COLORS = ['#ffd479', '#ff6b6b', '#4dd0e1', '#9ccc65', '#ba68c8', '#ffffff'];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const sign = () => (Math.random() < 0.5 ? -1 : 1);

interface Debris {
  obj: THREE.Object3D;
  v: THREE.Vector3; // скорость, клеток/с
  w: THREE.Vector3; // вращение, рад/с
  rest: number; // высота центра, когда лежит на доске
  done: boolean;
}

/**
 * Финал партии в сцене: анимации короля проигравшего (падение, осколки, потеря креста) и конфетти победителя.
 * Всё лежит в отдельной группе `fx`: расстановка фигур её не трогает, чистит только `clear()`.
 */
export function createFinale(scene: THREE.Scene, pieces: THREE.Group, animator: Animator) {
  const fx = new THREE.Group();
  scene.add(fx);
  let epoch = 0; // clear() увеличивает: процессы прошлой партии сами останавливаются
  let owned: Array<{ dispose(): void }> = [];

  const king = (color: PieceColor) => pieces.children.find((c) => c.userData.type === 'k' && c.userData.color === color);

  /** Осколки падают, отскакивают от доски и затихают. */
  function simulate(list: Debris[]) {
    const mine = epoch;
    animator.tick((dt) => {
      if (mine !== epoch) return true;
      let active = false;
      for (const d of list) {
        if (d.done) continue;
        d.v.y -= GRAVITY * dt;
        d.obj.position.addScaledVector(d.v, dt);
        d.obj.rotation.x += d.w.x * dt;
        d.obj.rotation.y += d.w.y * dt;
        d.obj.rotation.z += d.w.z * dt;
        // не улетаем за доску вместе с полкой: у края отскакиваем, иначе осколки зависли бы в пустоте на высоте доски
        const p = d.obj.position;
        if (Math.abs(p.x) > EDGE_X) (p.x = Math.sign(p.x) * EDGE_X), (d.v.x *= -0.4);
        if (Math.abs(p.z) > EDGE_Z) (p.z = Math.sign(p.z) * EDGE_Z), (d.v.z *= -0.4);
        if (d.obj.position.y <= d.rest) {
          d.obj.position.y = d.rest;
          if (Math.abs(d.v.y) < 0.6) {
            d.done = true;
            continue;
          }
          d.v.y *= -0.35;
          d.v.x *= 0.7;
          d.v.z *= 0.7;
          d.w.multiplyScalar(0.6);
        }
        active = true;
      }
      return !active;
    });
  }

  /** Король заваливается на бок через край основания, в сторону центра доски, и слегка отскакивает. */
  async function fall(k: THREE.Object3D) {
    const d = new THREE.Vector3(0, 0, k.position.z > 0 ? -1 : 1);
    const axis = new THREE.Vector3(0, 1, 0).cross(d).normalize(); // поворот вокруг него клонит «вверх» к d
    const pivot = k.position.clone().addScaledVector(d, KING_RADIUS);
    const tilt = (th: number) => {
      k.quaternion.setFromAxisAngle(axis, th);
      k.position.set(pivot.x - d.x * KING_RADIUS * Math.cos(th), pivot.y + KING_RADIUS * Math.sin(th), pivot.z - d.z * KING_RADIUS * Math.cos(th));
    };
    const LAID = Math.PI / 2;
    const mine = epoch;
    await animator.run(0.75, (t) => tilt(LAID * t * t)); // ускоряется, как падающее тело
    if (mine !== epoch) return;
    await animator.run(0.3, (t) => tilt(LAID - 0.14 * Math.sin(Math.PI * t))); // отскок
  }

  /** Король рассыпается на осколки того же материала. */
  function shatter(k: THREE.Object3D, color: PieceColor) {
    const shapes = [new THREE.TetrahedronGeometry(1), new THREE.BoxGeometry(1, 1, 1)];
    owned.push(...shapes);
    const list: Debris[] = [];
    k.visible = false;
    for (let i = 0; i < 48; i++) {
      const s = rand(0.04, 0.12);
      const mesh = new THREE.Mesh(shapes[i % 2], pieceMaterials[color]);
      mesh.scale.set(s * rand(0.7, 1.5), s * rand(0.7, 1.5), s * rand(0.7, 1.5));
      mesh.castShadow = true;
      const phi = rand(0, Math.PI * 2);
      const r = rand(0, 0.25);
      mesh.position.set(k.position.x + Math.cos(phi) * r, BOARD_TOP + rand(0.05, 1.5), k.position.z + Math.sin(phi) * r);
      mesh.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
      fx.add(mesh);
      const out = rand(0.6, 2.2);
      list.push({
        obj: mesh,
        v: new THREE.Vector3(Math.cos(phi) * out, rand(0.5, 2.6), Math.sin(phi) * out),
        w: new THREE.Vector3(sign() * rand(3, 12), sign() * rand(3, 12), sign() * rand(3, 12)),
        rest: BOARD_TOP + s * 0.6,
        done: false,
      });
    }
    simulate(list);
  }

  const SIDE = 0.6; // на сколько голова отлетает в сторону при уходе под землю
  const SHIFT = 0.2; // сдвиг креста победителя по x; крест проигравшего садится зеркально, с другой стороны

  /**
   * Свой крест победителя сдвигается в сторону и наклоняется, не отрываясь от головы. Крест проигравшего по дуге
   * падает на голову и садится зеркально ему. Оба становятся деталями короля победителя.
   */
  function crossScene(loser: THREE.Object3D, winner: THREE.Object3D | undefined) {
    if (!winner) return;
    const mine = epoch;
    for (const part of winner.children.slice(1)) {
      const home = part.position.clone(); // крест на голове, положение относительно короля
      const shifted = home.clone().add(new THREE.Vector3(SHIFT, 0, 0));
      void animator.run(0.6, (k) => {
        if (mine !== epoch) return;
        part.position.lerpVectors(home, shifted, k); // съезжает по голове, не отрываясь
      });
    }
    for (const part of loser.children.slice(1)) {
      const local = part.position.clone(); // место на кресте проигравшего относительно короля
      fx.attach(part);
      const from = part.position.clone();
      const seat = new THREE.Vector3(-SHIFT, local.y, 0); // зеркально кресту победителя
      const to = winner.localToWorld(seat.clone());
      void animator.run(1.1, (k) => {
        if (mine !== epoch) return;
        part.position.lerpVectors(from, to, k);
        part.position.y += Math.sin(Math.PI * k) * 1.4; // дуга
        part.rotation.y = k * Math.PI * 3;
      }).then(() => {
        if (mine !== epoch) return;
        winner.add(part);
        part.position.copy(seat);
        part.rotation.set(0, 0, 0);
      });
    }
  }

  /**
   * Король уходит под землю: тело опускается сквозь доску, из земли поднимается надгробие, а голова отлетает
   * рядом и ложится на бок.
   */
  function grave(k: THREE.Object3D, color: PieceColor) {
    const mine = epoch;
    const headGeo = new THREE.LatheGeometry(
      [new THREE.Vector2(0.3, 0), new THREE.Vector2(0.26, 0.18), new THREE.Vector2(0.1, 0.22), new THREE.Vector2(0, 0.22)],
      8,
    );
    const slabGeo = new THREE.BoxGeometry(0.36, 0.46, 0.08);
    const topGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12);
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#9aa0a6', roughness: 0.9 });
    owned.push(headGeo, slabGeo, topGeo, stoneMat);

    const stone = new THREE.Group();
    const slab = new THREE.Mesh(slabGeo, stoneMat);
    slab.position.y = 0.23;
    const top = new THREE.Mesh(topGeo, stoneMat);
    top.rotation.x = Math.PI / 2; // полукруглая шапка надгробия
    top.position.y = 0.46;
    stone.add(slab, top);
    stone.position.set(k.position.x, BOARD_TOP - 0.6, k.position.z);
    fx.add(stone);

    const head = new THREE.Mesh(headGeo, pieceMaterials[color]);
    head.castShadow = true;
    const from = new THREE.Vector3(k.position.x, BOARD_TOP + 1.1, k.position.z); // верх короля
    const to = new THREE.Vector3(k.position.x + SIDE, BOARD_TOP + 0.3, k.position.z); // лежит на боку рядом
    head.position.copy(from);
    fx.add(head);

    void animator.run(1.6, (t) => {
      if (mine !== epoch) return;
      k.position.y = BOARD_TOP - 1.8 * t; // тело уходит сквозь доску
      stone.position.y = BOARD_TOP - 0.6 * (1 - t); // надгробие поднимается из земли
      head.position.lerpVectors(from, to, t);
      head.position.y += Math.sin(Math.PI * t) * 0.8;
      head.rotation.z = t * (Math.PI / 2);
    });
  }

  /** Конфетти: залп над королём победителя и дождь над его половиной доски. */
  function confetti(winner: PieceColor) {
    const COUNT = 240;
    const BURST = 100; // из них залп над королём
    const geo = new THREE.PlaneGeometry(0.14, 0.09);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    mesh.frustumCulled = false; // ограничивающая сфера считается по первому кадру, а частицы разлетаются
    const color = new THREE.Color();
    const k = king(winner);
    const origin = k ? k.position.clone().add(new THREE.Vector3(0, 1.9, 0)) : new THREE.Vector3(0, 2, winner === 'w' ? 3.5 : -3.5);
    const half = winner === 'w' ? 1 : -1; // доска делится по z: белые на z>0, чёрные на z<0

    const p = Array.from({ length: COUNT }, (_, i) => {
      color.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
      mesh.setColorAt(i, color);
      const burst = i < BURST;
      return {
        at: burst ? rand(0, 0.25) : rand(0, 3), // время появления, с
        pos: new THREE.Vector3(),
        v: new THREE.Vector3(),
        spin: new THREE.Vector3(rand(-8, 8), rand(-8, 8), rand(-8, 8)),
        rot: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)),
        phase: rand(0, 6),
        burst,
        live: false,
        dead: false,
      };
    });
    fx.add(mesh);
    owned.push(geo, mat, mesh);

    const dummy = new THREE.Object3D();
    const mine = epoch;
    let t = 0;
    animator.tick((dt) => {
      if (mine !== epoch) return true;
      t += dt;
      let alive = 0;
      p.forEach((c, i) => {
        if (!c.live && !c.dead && t >= c.at) {
          c.live = true;
          if (c.burst) {
            c.pos.copy(origin);
            const a = rand(0, Math.PI * 2);
            const out = rand(0.8, 3);
            c.v.set(Math.cos(a) * out, rand(3, 6.5), Math.sin(a) * out);
          } else {
            c.pos.set(rand(-4, 4), rand(4, 6.5), half * rand(0.5, 4.5));
            c.v.set(0, -rand(0.5, 1.2), 0);
          }
        }
        if (c.live) {
          c.v.y = Math.max(c.v.y - 6 * dt, -1.9); // сопротивление воздуха: конфетти планирует
          c.pos.x += (c.v.x + Math.sin(t * 3 + c.phase) * 0.5) * dt;
          c.pos.y += c.v.y * dt;
          c.pos.z += (c.v.z + Math.cos(t * 2.4 + c.phase) * 0.5) * dt;
          c.v.x *= 1 - 0.8 * dt;
          c.v.z *= 1 - 0.8 * dt;
          c.rot.x += c.spin.x * dt;
          c.rot.y += c.spin.y * dt;
          if (c.pos.y <= BOARD_TOP + 0.01) {
            c.live = false;
            c.dead = true;
          }
        }
        if (c.live) {
          alive++;
          dummy.position.copy(c.pos);
          dummy.rotation.copy(c.rot);
          dummy.scale.setScalar(1);
        } else {
          dummy.scale.setScalar(0); // ещё не появилась или уже упала: не рисуем
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      return t > 3 && alive === 0;
    });
  }

  return {
    /** Анимация короля проигравшего при мате или сдаче. */
    mate(loser: PieceColor, kind: MateAnimation = pickMate()) {
      const k = king(loser);
      if (!k) return;
      crossScene(k, king(loser === 'w' ? 'b' : 'w'));
      if (kind === 'fall') void fall(k);
      else if (kind === 'shatter') shatter(k, loser);
      else grave(k, loser);
    },
    confetti,
    /** Убирает осколки, конфетти и останавливает их процессы (новая партия, отмена хода). */
    clear() {
      epoch++;
      for (const c of [...fx.children]) fx.remove(c);
      owned.forEach((o) => o.dispose());
      owned = [];
    },
  };
}
