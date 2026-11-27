import * as THREE from 'three';

// Свет «Без фона»; у фонов-сцен свои значения (src/scenes/*.ts, поле light).
const SUN = { color: 0xfff2dd, intensity: 2.5, position: [6, 9, 6] as const }; // основной: сверху сбоку
const FILL = { color: 0xcfe0ff, intensity: 1.4, position: [-4, 6, -9] as const }; // заполняющий с противоположной стороны
const AMBIENT = { sky: 0xfff6e8, ground: 0x3a2f28, intensity: 0.4 }; // окружающий

export function createLights(): THREE.Object3D[] {
  // рассеянный свет: подсвечивает тени, основную заливку даёт карта окружения (scene.ts)
  const hemi = new THREE.HemisphereLight(AMBIENT.sky, AMBIENT.ground, AMBIENT.intensity);

  // наклон ~47°: тень выходит из-под основания на свободную клетку, но не тянется длинным силуэтом
  const sun = new THREE.DirectionalLight(SUN.color, SUN.intensity);
  sun.position.set(...SUN.position);
  sun.castShadow = true;
  const shadowSize = matchMedia('(pointer: coarse)').matches ? 1024 : 2048; // телефону хватает меньшей карты теней
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.radius = 8; // мягкий край тени (PCFSoftShadowMap в three r187 удалён)
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  // ±11: тени от предметов в углах стола (сцены), не только от доски
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });

  // контровой свет сзади-сверху: светлый ободок по краю, чтобы чёрные фигуры не сливались с тёмным фоном
  const rim = new THREE.DirectionalLight(FILL.color, FILL.intensity);
  rim.position.set(...FILL.position);

  // по именам свет находит и перекрашивает фон-сцена (src/scenes/index.ts)
  hemi.name = 'hemi';
  sun.name = 'sun';
  rim.name = 'rim';
  return [hemi, sun, rim];
}
