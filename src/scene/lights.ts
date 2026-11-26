import * as THREE from 'three';

export function createLights(): THREE.Object3D[] {
  // рассеянный свет: подсвечивает тени, основную заливку даёт карта окружения (scene.ts)
  const hemi = new THREE.HemisphereLight(0xfff6e8, 0x3a2f28, 0.4);

  // солнце высоко над доской: тени короткие и не ложатся силуэтами на рамку
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.5);
  sun.position.set(4, 10, 5); // наклон ~55°: на куполах фигур есть светотень, тени ещё короткие
  sun.castShadow = true;
  const shadowSize = matchMedia('(pointer: coarse)').matches ? 1024 : 2048; // телефону хватает меньшей карты теней
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.radius = 8; // мягкий край тени (PCFSoftShadowMap в three r187 удалён)
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  // ±11: тени от предметов в углах стола (сцены), не только от доски
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });

  // контровой свет сзади-сверху: светлый ободок по краю, чтобы чёрные фигуры не сливались с тёмным фоном
  const rim = new THREE.DirectionalLight(0xcfe0ff, 1.4);
  rim.position.set(-4, 6, -9);

  // по именам свет находит и перекрашивает фон-сцена (src/scenes/index.ts)
  hemi.name = 'hemi';
  sun.name = 'sun';
  rim.name = 'rim';
  return [hemi, sun, rim];
}
