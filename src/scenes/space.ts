import * as THREE from 'three';
import { TABLE_Y } from '../scene/board';
import { disposeTree, pbr, roundedRect, tableTop, type Backdrop, type SceneContext } from './types';

const STARS = 4000;
const PLATE_X = 11.5; // плита: доска 9 по x
const PLATE_Z = 14; // и лотки взятых фигур по z
const SUN_DIR = new THREE.Vector3(0.55, 0.35, 0.75).normalize(); // откуда светит звезда для планеты

// Шум для туманности и полос планеты: value noise + fbm, без текстур
const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

/** Космос: каменная плита с рельефом и подсвеченной гранью, туманность, плотное звёздное поле, газовый гигант. */
export function createSpace({ wake }: SceneContext): Backdrop {
  const root = new THREE.Group();
  let time = 0;
  const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } };
  const asteroids: { mesh: THREE.Mesh; radius: number; speed: number; angle: number; y: number; spin: THREE.Vector3 }[] = [];
  let planet: THREE.Group | null = null;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  /** Неровный камень: икосаэдр со сдвинутыми вершинами. */
  const rock = (r: number, detail = 3) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 1 + 0.18 * Math.sin(v.x * 3.1 / r + 1.3) * Math.sin(v.y * 2.7 / r) + 0.08 * Math.sin(v.z * 7 / r);
      p.setXYZ(i, v.x * k, v.y * k * 0.85, v.z * k);
    }
    g.computeVertexNormals();
    return g;
  };

  return {
    hdri: null, // HDRI космоса на Poly Haven нет: небо процедурное, отражения от нейтральной «комнаты»
    background: 'own',
    environmentIntensity: 0.35,
    // холодная белая звезда спереди-справа и мягкий бирюзовый контровой: фигуры остаются своего цвета
    light: {
      sun: 0xe6edff, sunIntensity: 2.6, sunPosition: [6, 12, 5],
      hemiSky: 0x8a9ccc, hemiGround: 0x0b0d16, hemiIntensity: 0.25, rim: 0x86d6ff, rimIntensity: 1.1,
    },
    table: true,
    load() {
      // плита: камень с рельефом, металлическая окантовка, светящаяся грань по верхнему краю, скала снизу
      const stone = pbr('rock035', { tile: 6, color: 0x7a7f8c, roughness: 1, normalScale: 2, wake });
      root.add(tableTop({ top: TABLE_Y, width: PLATE_X, depth: PLATE_Z, thickness: 1.4, material: stone }));
      const metal = pbr('metal055a', { tile: 4, color: 0x8b8f96, roughness: 0.55, metalness: 1, wake });
      const trimShape = roundedRect(PLATE_X + 0.3, PLATE_Z + 0.3, 1.35);
      trimShape.holes.push(new THREE.Path(roundedRect(PLATE_X - 0.02, PLATE_Z - 0.02, 1.2).getPoints(48).reverse()));
      const trim = new THREE.Mesh(new THREE.ExtrudeGeometry(trimShape, { depth: 0.35, bevelEnabled: false, curveSegments: 12 }).rotateX(-Math.PI / 2), metal);
      trim.position.y = TABLE_Y - 1.0;
      trim.castShadow = trim.receiveShadow = true;
      const edge = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(roundedRect(PLATE_X + 0.32, PLATE_Z + 0.32, 1.36).getPoints(24).map((p) => new THREE.Vector3(p.x, 0, -p.y)), true), 160, 0.018, 6, true),
        new THREE.MeshBasicMaterial({ color: 0x4fa8c8 }),
      );
      edge.position.y = TABLE_Y - 0.64;
      const crag = new THREE.Mesh(rock(5.6, 4), stone);
      crag.scale.set(1, 0.6, 1.15);
      crag.position.y = TABLE_Y - 1.4 - 3.6; // верх скалы прячется под плитой
      root.add(trim, edge, crag);

      // туманность: купол с шумом, тёмно-синие и бирюзовые облака, мелкая звёздная пыль
      const sky = new THREE.Mesh(
        new THREE.SphereGeometry(95, 64, 32),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          fog: false,
          uniforms,
          vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `${NOISE}
            uniform float uTime; varying vec3 vDir;
            void main() {
              vec3 d = vDir;
              float band = exp(-pow(dot(d, normalize(vec3(0.3, 0.9, -0.3))) * 2.2, 2.0)); // полоса Млечного пути
              float n = fbm(d * 3.0 + vec3(0.0, uTime * 0.004, 0.0));
              float m = fbm(d * 6.0 + n * 1.5);
              vec3 col = vec3(0.012, 0.014, 0.03);
              col += vec3(0.20, 0.10, 0.32) * pow(n, 3.0) * band * 1.6;
              col += vec3(0.04, 0.22, 0.26) * pow(m, 4.0) * band * 1.8;
              col += vec3(0.9) * step(0.995, hash(floor(d * 900.0))) * 0.25; // пыль
              gl_FragColor = vec4(col, 1.0);
            }`,
        }),
      );
      sky.renderOrder = -2;
      root.add(sky);

      // звёзды: разная яркость (степенной закон) и цвет (голубые, белые, жёлтые, оранжевые), мерцание
      const pos = new Float32Array(STARS * 3);
      const col = new Float32Array(STARS * 3);
      const size = new Float32Array(STARS);
      const phase = new Float32Array(STARS);
      const tints = [[0.75, 0.85, 1], [1, 1, 1], [1, 0.95, 0.82], [1, 0.8, 0.6]];
      for (let i = 0; i < STARS; i++) {
        const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(70 + rnd() * 20);
        pos.set([v.x, v.y, v.z], i * 3);
        col.set(tints[Math.floor(rnd() * rnd() * 4)], i * 3);
        size[i] = 0.8 + Math.pow(rnd(), 6) * 3.4;
        phase[i] = rnd() * Math.PI * 2;
      }
      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      starGeo.setAttribute('size', new THREE.BufferAttribute(size, 1));
      starGeo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
      const stars = new THREE.Points(
        starGeo,
        new THREE.ShaderMaterial({
          uniforms,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `attribute float size; attribute float phase; attribute vec3 color; uniform float uTime; uniform float uPixelRatio;
            varying vec3 vColor; varying float vGlow;
            void main() {
              vColor = color;
              vGlow = 0.65 + 0.35 * sin(uTime * (0.6 + fract(phase) * 1.8) + phase);
              gl_PointSize = size * uPixelRatio;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
          fragmentShader: `varying vec3 vColor; varying float vGlow;
            void main() {
              float d = length(gl_PointCoord - 0.5);
              gl_FragColor = vec4(vColor * vGlow, smoothstep(0.5, 0.0, d));
            }`,
        }),
      );
      stars.renderOrder = -1;
      root.add(stars);

      // газовый гигант с полосами, атмосферой и кольцами, освещён той же звездой
      planet = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(13, 64, 32),
        new THREE.ShaderMaterial({
          fog: false,
          uniforms: { uSun: { value: SUN_DIR } },
          vertexShader: `varying vec3 vN; varying vec3 vP; void main() { vN = normalize(mat3(modelMatrix) * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `${NOISE}
            uniform vec3 uSun; varying vec3 vN; varying vec3 vP;
            void main() {
              float lat = vP.y / 13.0;
              float bands = sin(lat * 22.0 + fbm(vP * 0.25) * 3.0);
              vec3 base = mix(vec3(0.42, 0.33, 0.26), vec3(0.72, 0.62, 0.48), bands * 0.5 + 0.5);
              base = mix(base, vec3(0.30, 0.36, 0.42), smoothstep(0.6, 1.0, abs(lat)));
              float lit = smoothstep(-0.15, 0.6, dot(vN, uSun));
              gl_FragColor = vec4(base * (0.03 + 0.9 * lit), 1.0);
            }`,
        }),
      );
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(17, 25, 128, 1),
        new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          transparent: true,
          depthWrite: false,
          fog: false,
          vertexShader: `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `varying vec3 vP;
            void main() {
              float r = length(vP.xy);
              float t = (r - 17.0) / 8.0;
              float a = (0.35 + 0.35 * sin(r * 5.0) * sin(r * 1.3)) * smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.85, t);
              gl_FragColor = vec4(vec3(0.62, 0.55, 0.46) * 0.55, a * 0.7);
            }`,
        }),
      );
      ring.rotation.x = Math.PI / 2 - 0.35;
      planet.add(body, ring);
      planet.position.set(-46, 14, -62);
      planet.rotation.z = 0.25;
      root.add(planet);

      // астероиды медленно кружат далеко за камерой любого ракурса (камера не дальше ~30 от центра)
      const grey = pbr('rock035', { tile: 2, color: 0x6a6e78, roughness: 1, normalScale: 1.5, wake });
      for (let i = 0; i < 5; i++) {
        const mesh = new THREE.Mesh(rock(1.2 + rnd() * 2.2), grey);
        asteroids.push({
          mesh, radius: 48 + rnd() * 18, speed: (0.008 + rnd() * 0.01) * (i % 2 ? 1 : -1), angle: rnd() * Math.PI * 2,
          y: 6 + rnd() * 18, spin: new THREE.Vector3(rnd(), rnd(), rnd()).multiplyScalar(0.3),
        });
        mesh.castShadow = true;
        root.add(mesh);
      }
      this.update(0);
      return root;
    },
    update(dt) {
      time += dt;
      uniforms.uTime.value = time;
      if (planet) planet.rotation.y = time * 0.004;
      for (const a of asteroids) {
        a.angle += a.speed * dt;
        a.mesh.position.set(Math.cos(a.angle) * a.radius, a.y, Math.sin(a.angle) * a.radius);
        a.mesh.rotation.x += a.spin.x * dt;
        a.mesh.rotation.y += a.spin.y * dt;
      }
    },
    dispose() {
      disposeTree(root);
    },
  };
}
