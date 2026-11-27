import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TABLE_Y } from '../scene/board';
import type { Color } from '../game/game';
import { disposeTree, pbr, tableTop, type Backdrop, type SceneContext } from './types';

// Масштаб: клетка 5.5 см = 1 единица. Стол 75 см ≈ 13.6, человек 175 см ≈ 32.
const FLOOR = TABLE_Y - 13.6;
const PERSON_H = 32;
const PEOPLE = 8;
const CLOCK = new THREE.Vector3(7.6, TABLE_Y, -6.9); // в углу у стороны чёрных: ни в одном ракурсе не стоит перед доской
const SHEET = new THREE.Vector3(-6.5, TABLE_Y, 2.4); // бланк белых слева от доски, вплотную к рамке

/** Циферблат: светлое поле, деления, цифры 12/3/6/9. */
function dialTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#efe8da';
  g.beginPath();
  g.arc(128, 128, 126, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#2a2420';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r0 = i % 5 ? 112 : 100;
    g.lineWidth = i % 5 ? 2 : 5;
    g.beginPath();
    g.moveTo(128 + Math.sin(a) * r0, 128 - Math.cos(a) * r0);
    g.lineTo(128 + Math.sin(a) * 120, 128 - Math.cos(a) * 120);
    g.stroke();
  }
  g.fillStyle = '#2a2420';
  g.font = "600 34px 'Cormorant Garamond', Georgia, serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [t, x, y] of [['12', 128, 64], ['3', 192, 128], ['6', 128, 192], ['9', 64, 128]] as const) g.fillText(t, x, y);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Бланк записи партии (A5): шапка, колонки №/Белые/Чёрные, ходы партии. */
function drawSheet(g: CanvasRenderingContext2D, moves: string[]) {
  const W = 512, H = 720;
  g.fillStyle = '#f1ead9';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#2a2420';
  g.font = "600 34px 'Cormorant Garamond', Georgia, serif";
  g.fillText('Бланк записи партии', 36, 64);
  g.font = "400 20px 'Source Sans 3', sans-serif";
  g.fillStyle = '#6f6356';
  g.fillText('Белые', 120, 112);
  g.fillText('Чёрные', 312, 112);
  g.strokeStyle = 'rgba(42, 36, 32, 0.35)';
  g.lineWidth = 1;
  const row = 26;
  for (let i = 0; i <= 22; i++) {
    const y = 124 + i * row;
    g.beginPath();
    g.moveTo(36, y);
    g.lineTo(W - 36, y);
    g.stroke();
  }
  for (const x of [96, 288]) {
    g.beginPath();
    g.moveTo(x, 124);
    g.lineTo(x, 124 + 22 * row);
    g.stroke();
  }
  // последние 22 хода, если партия длиннее: как перевёрнутый лист
  const start = Math.max(0, Math.ceil(moves.length / 2) - 22);
  g.font = "400 19px 'JetBrains Mono', monospace";
  for (let i = start; i < Math.ceil(moves.length / 2); i++) {
    const y = 124 + (i - start) * row + 19;
    g.fillStyle = '#8a7d6c';
    g.fillText(String(i + 1), 44, y);
    g.fillStyle = '#1f2a44'; // синие чернила
    g.fillText(moves[2 * i], 112, y);
    if (moves[2 * i + 1]) g.fillText(moves[2 * i + 1], 304, y);
  }
}

/** Силуэт человека: голова, плечи, руки вдоль тела, ноги; размыт, без деталей лица. */
function silhouette(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 400;
  const g = c.getContext('2d')!;
  g.filter = 'blur(5px)';
  const grad = g.createLinearGradient(0, 0, 0, 400);
  grad.addColorStop(0, '#4a4f58');
  grad.addColorStop(1, '#2a2d33');
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(80, 42, 21, 26, 0, 0, Math.PI * 2); // голова
  g.fill();
  g.beginPath(); // шея, плечи, туловище, руки
  g.moveTo(70, 66);
  g.lineTo(90, 66);
  g.bezierCurveTo(118, 74, 128, 84, 130, 112);
  g.lineTo(134, 226);
  g.lineTo(120, 228);
  g.lineTo(114, 140);
  g.lineTo(110, 236);
  g.lineTo(50, 236);
  g.lineTo(46, 140);
  g.lineTo(40, 228);
  g.lineTo(26, 226);
  g.lineTo(30, 112);
  g.bezierCurveTo(32, 84, 42, 74, 70, 66);
  g.fill();
  g.beginPath(); // ноги
  g.moveTo(52, 232);
  g.lineTo(108, 232);
  g.lineTo(104, 392);
  g.lineTo(84, 392);
  g.lineTo(80, 270);
  g.lineTo(76, 392);
  g.lineTo(56, 392);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Турнирный зал: HDRI зала, стол, часы со временем партии, бланк с ходами, люди вдалеке. */
export function createTournament({ clock, moves, wake }: SceneContext): Backdrop {
  const root = new THREE.Group();
  let time = 0;
  const hands: Record<Color, { min: THREE.Object3D; sec: THREE.Object3D; button: THREE.Object3D }> = {} as never;
  const people: { sprite: THREE.Sprite; a: THREE.Vector3; b: THREE.Vector3; speed: number; phase: number }[] = [];
  let sheet: { g: CanvasRenderingContext2D; tex: THREE.CanvasTexture; shown: string } | null = null;
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  return {
    hdri: 'dancing_hall_2k.hdr', // Poly Haven, CC0
    background: 'hdri',
    backgroundBlur: 0.3,
    backgroundIntensity: 0.42,
    environmentIntensity: 0.45,
    fog: { color: 0x77726d, near: 40, far: 140 },
    // свет HDRI почти строго сверху, холодный белый: ровный верхний свет
    light: {
      sun: 0xf2f4ff, sunIntensity: 2.2, sunPosition: [1.5, 14, 1],
      hemiSky: 0xf0f3ff, hemiGround: 0x3a3836, hemiIntensity: 0.35, rim: 0xe8eeff, rimIntensity: 0.6,
    },
    table: true,
    load() {
      const wood = pbr('wood051', { tile: 14, color: 0x9a8a80, roughness: 0.85, normalScale: 0.5, wake });
      root.add(tableTop({ top: TABLE_Y, width: 36, depth: 24, thickness: 0.7, material: wood }));

      // шахматные часы 18×10×9 см: корпус, два циферблата к доске, стрелки, кнопки
      const body = new THREE.Mesh(new RoundedBoxGeometry(1.64, 1.6, 3.27, 4, 0.12), new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.45 }));
      body.position.y = 0.8;
      const dial = new THREE.MeshStandardMaterial({ map: dialTexture(), roughness: 0.35 });
      const brass = new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 1, roughness: 0.35 });
      const ink = new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.4 });
      const red = new THREE.MeshStandardMaterial({ color: 0x8c2a22, roughness: 0.5 });
      const clockGroup = new THREE.Group().add(body);
      for (const [side, z] of [['w', 0.8], ['b', -0.8]] as const) {
        const face = new THREE.Mesh(new THREE.CircleGeometry(0.6, 48), dial);
        const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 10, 48), brass);
        const min = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.02).translate(0, 0.2, 0), ink);
        const sec = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.52, 0.02).translate(0, 0.22, 0), red);
        const dialGroup = new THREE.Group().add(face, bezel, min, sec);
        dialGroup.position.set(-0.83, 0.82, z);
        dialGroup.rotation.y = -Math.PI / 2; // циферблаты смотрят на доску (−x)
        const button = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 24), brass);
        button.position.set(0, 1.7, z);
        hands[side] = { min, sec, button };
        clockGroup.add(dialGroup, button);
      }
      clockGroup.position.copy(CLOCK);
      clockGroup.rotation.y = Math.atan2(-CLOCK.z, CLOCK.x); // циферблаты (нормаль −x) повёрнуты к центру доски
      clockGroup.traverse((o) => (o.castShadow = o.receiveShadow = true));
      root.add(clockGroup);

      // бланк A5 (14.8×21 см) с ходами партии и ручка на нём
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 720;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      sheet = { g: canvas.getContext('2d')!, tex, shown: '' };
      const paper = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 3.8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
      paper.position.copy(SHEET).add(new THREE.Vector3(0, 0.012, 0));
      paper.rotation.y = 0.1;
      paper.receiveShadow = true;
      const pen = new THREE.Group().add(
        new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.3, 20).rotateZ(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x14161c, roughness: 0.25, clearcoat: 1 })),
        new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 20).rotateZ(-Math.PI / 2).translate(1.3, 0, 0), brass),
      );
      pen.position.copy(SHEET).add(new THREE.Vector3(0.6, 0.14, -0.4));
      pen.rotation.y = 0.7;
      pen.traverse((o) => (o.castShadow = true));
      root.add(paper, pen);

      // люди медленно ходят вдали, за столом; размыты туманом и рисунком
      const look = silhouette();
      for (let i = 0; i < PEOPLE; i++) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: look, transparent: true, opacity: 0.55, depthWrite: false }));
        sprite.scale.set(PERSON_H * 0.4, PERSON_H, 1);
        const angle = (i / PEOPLE) * Math.PI * 2 + rnd() * 0.5;
        const r = 40 + rnd() * 18;
        const center = new THREE.Vector3(Math.cos(angle) * r, FLOOR + PERSON_H / 2, Math.sin(angle) * r);
        const along = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(5 + rnd() * 8);
        people.push({ sprite, a: center.clone().sub(along), b: center.clone().add(along), speed: 0.025 + rnd() * 0.02, phase: rnd() });
        root.add(sprite);
      }
      this.update(0);
      return root;
    },
    update(dt) {
      time += dt;
      // стрелки показывают то же время, что и панель (остаток или потраченное); кнопка ходящей стороны поднята
      const shown = clock();
      for (const c of ['w', 'b'] as const) {
        const s = shown[c] / 1000;
        hands[c].sec.rotation.z = -(s % 60) / 60 * Math.PI * 2;
        hands[c].min.rotation.z = -(s / 3600) * Math.PI * 2;
      }
      const running: Color = moves().length % 2 === 0 ? 'w' : 'b';
      for (const c of ['w', 'b'] as const) hands[c].button.position.y = c === running ? 1.7 : 1.62;
      // бланк перерисовывается, только когда ходы изменились
      const list = moves();
      const key = list.join(' ');
      if (sheet && key !== sheet.shown) {
        sheet.shown = key;
        drawSheet(sheet.g, list);
        sheet.tex.needsUpdate = true;
        wake();
      }
      for (const p of people) {
        const k = 0.5 - 0.5 * Math.cos((p.phase + time * p.speed) * Math.PI * 2); // туда-обратно с замедлением на концах
        p.sprite.position.lerpVectors(p.a, p.b, k);
        p.sprite.position.y += Math.abs(Math.sin(time * 3.2 + p.phase * 10)) * 0.35; // шаг
        p.sprite.material.rotation = Math.sin(time * 1.6 + p.phase * 10) * 0.015; // покачивание
      }
    },
    dispose() {
      disposeTree(root); // текстура силуэта общая: повторный dispose безвреден
    },
  };
}
