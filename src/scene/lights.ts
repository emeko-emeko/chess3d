import * as THREE from 'three';

export function createLights(): THREE.Object3D[] {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x3a2f28, 0.9);

  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(5, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });

  return [hemi, sun];
}
