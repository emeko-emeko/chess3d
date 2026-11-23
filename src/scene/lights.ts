import * as THREE from 'three';

export function createLights(): THREE.Object3D[] {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x3a2f28, 0.9);

  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(5, 10, 6);
  sun.castShadow = true;
  const shadowSize = matchMedia('(pointer: coarse)').matches ? 1024 : 2048; // телефону хватает меньшей карты теней
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });

  return [hemi, sun];
}
