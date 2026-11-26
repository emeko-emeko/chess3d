import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { SceneId } from '../game/settings';
import { createLivingRoom } from './living-room';
import { createSpace } from './space';
import { createTournament } from './tournament';
import type { Backdrop, LightLook, SceneContext } from './types';

/** Все сцены: подпись в «Настройках» и фабрика. Новая сцена — строка здесь и id в SCENE_IDS (game/settings.ts). */
export const SCENES: Record<SceneId, { label: string; create: (ctx: SceneContext) => Backdrop }> = {
  none: {
    label: 'Без фона',
    create: () => ({ hdri: null, background: 'plain', table: false, load: () => new THREE.Group(), update() {}, dispose() {} }),
  },
  'living-room': { label: 'Гостиная', create: createLivingRoom },
  tournament: { label: 'Турнирный зал', create: createTournament },
  space: { label: 'Космос', create: createSpace },
};

const FADE_MS = 250; // затемнение и проявление: вместе около 0.5 с

interface Deps {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  wake: () => void;
  /** Нейтральные отражения и фон «Без фона» из scene.ts: к ним возвращаемся, когда у сцены своих нет. */
  roomEnvironment: THREE.Texture;
  plainBackground: THREE.Texture;
  ctx: SceneContext;
}

/** Переключатель фонов-сцен: грузит HDRI лениво, меняет свет и туман, освобождает старую сцену. */
export function createBackdrops({ renderer, scene, wake, roomEnvironment, plainBackground, ctx }: Deps) {
  const hdrLoader = new HDRLoader();
  const sun = scene.getObjectByName('sun') as THREE.DirectionalLight;
  const hemi = scene.getObjectByName('hemi') as THREE.HemisphereLight;
  const rim = scene.getObjectByName('rim') as THREE.DirectionalLight;
  const shadowTable = scene.getObjectByName('shadow-table')!;
  const defaults: LightLook = {
    sun: sun.color.getHex(), sunIntensity: sun.intensity, sunPosition: sun.position.toArray(),
    hemiSky: hemi.color.getHex(), hemiGround: hemi.groundColor.getHex(), hemiIntensity: hemi.intensity,
    rim: rim.color.getHex(), rimIntensity: rim.intensity,
  };
  const defaultEnvIntensity = scene.environmentIntensity;

  const fade = document.createElement('div');
  fade.className = 'scene-fade';
  Object.assign(fade.style, {
    position: 'fixed', inset: '0', zIndex: '1', background: '#000', opacity: '0', pointerEvents: 'none',
    transition: `opacity ${FADE_MS}ms ease`,
  });
  document.body.appendChild(fade);

  let current: { backdrop: Backdrop; root: THREE.Object3D; env: THREE.WebGLRenderTarget | null } | null = null;
  let token = 0;
  let animated = true;

  /** HDRI → карта отражений (PMREM). Нет файла — null: сцена работает на нейтральной «комнате». */
  async function environment(b: Backdrop): Promise<THREE.WebGLRenderTarget | null> {
    if (!b.hdri) return null;
    try {
      const tex = await hdrLoader.loadAsync(`${import.meta.env.BASE_URL}assets/hdri/${b.hdri}`);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const rt = pmrem.fromEquirectangular(tex);
      pmrem.dispose();
      tex.dispose();
      return rt;
    } catch (err) {
      console.warn('HDRI не загрузился, свет от нейтральной комнаты:', b.hdri, err);
      return null;
    }
  }

  function applyLight(l: Partial<LightLook> = {}) {
    const v = { ...defaults, ...l };
    sun.color.setHex(v.sun);
    sun.intensity = v.sunIntensity;
    sun.position.fromArray(v.sunPosition);
    hemi.color.setHex(v.hemiSky);
    hemi.groundColor.setHex(v.hemiGround);
    hemi.intensity = v.hemiIntensity;
    rim.color.setHex(v.rim);
    rim.intensity = v.rimIntensity;
  }

  /** Убирает текущую сцену и освобождает её память (геометрии, материалы, текстуры, HDRI). */
  function unload() {
    if (!current) return;
    scene.remove(current.root);
    current.backdrop.dispose();
    current.env?.dispose();
    current = null;
  }

  async function load(id: SceneId) {
    const mine = token;
    const backdrop = SCENES[id].create(ctx);
    const env = await environment(backdrop);
    if (mine !== token) return env?.dispose(); // пока грузилось, выбрали другую сцену
    unload();
    scene.environment = env?.texture ?? roomEnvironment;
    scene.environmentIntensity = backdrop.environmentIntensity ?? defaultEnvIntensity;
    scene.environmentRotation.y = scene.backgroundRotation.y = backdrop.rotation ?? 0;
    scene.background =
      backdrop.background === 'plain' ? plainBackground : backdrop.background === 'hdri' && env ? env.texture : new THREE.Color(0x05060b);
    scene.backgroundBlurriness = backdrop.backgroundBlur ?? 0.25;
    scene.backgroundIntensity = backdrop.backgroundIntensity ?? 0.6;
    scene.fog = backdrop.fog ? new THREE.Fog(backdrop.fog.color, backdrop.fog.near, backdrop.fog.far) : null;
    const root = backdrop.load();
    scene.add(root);
    shadowTable.visible = !backdrop.table;
    applyLight(backdrop.light);
    current = { backdrop, root, env };
    wake();
  }

  return {
    /** Ставит сцену; fadeIn — с затемнением (смена в настройках), без него — сразу (загрузка страницы). */
    async set(id: SceneId, fadeIn = true) {
      const mine = ++token;
      if (fadeIn) {
        fade.style.opacity = '1';
        await new Promise((r) => setTimeout(r, FADE_MS));
        if (mine !== token) return;
      }
      await load(id);
      if (mine === token) fade.style.opacity = '0';
    },
    /** Живые детали: выключены — сцена стоит. */
    setAnimated(on: boolean) {
      animated = on;
      wake();
    },
    /** Из цикла отрисовки. true — сцена двигается, кадр нужен. */
    update(dt: number): boolean {
      if (!current) return false;
      // без анимации сцена всё равно показывает состояние партии (бланк, часы), но живые детали стоят
      current.backdrop.update(animated ? dt : 0);
      return animated && current.backdrop.background !== 'plain';
    },
  };
}
