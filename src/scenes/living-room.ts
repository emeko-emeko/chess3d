import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TABLE_Y } from '../scene/board';
import { disposeTree, pbr, softDot, tableTop, type Backdrop, type SceneContext } from './types';

// Масштаб: клетка 5.5 см = 1 единица. Предметы стоят вне поля и лотков и ниже линии взгляда на доску из любого ракурса.
const CUP = new THREE.Vector3(6.9, TABLE_Y, 2.0); // чашка 8 см ≈ 1.45 клетки; сбоку от доски, ниже линии взгляда на поле
const PUFFS = 8;

/** Гостиная: HDRI с камином, ореховый стол, чашка с паром, плед и книга, мерцающий отсвет огня. */
export function createLivingRoom({ wake }: SceneContext): Backdrop {
  const root = new THREE.Group();
  let time = 0;
  let fire: THREE.PointLight | null = null;
  const puffs: { sprite: THREE.Sprite; phase: number }[] = [];

  return {
    hdri: 'fireplace_2k.hdr', // Poly Haven, CC0
    background: 'hdri',
    backgroundBlur: 0.3,
    backgroundIntensity: 0.55,
    environmentIntensity: 1.25,
    fog: { color: 0x1c120b, near: 30, far: 90 },
    // камин на HDRI по +x чуть ниже горизонта: тёплый свет оттуда, выше, чтобы тени были короткими
    light: {
      sun: 0xffcf9e, sunIntensity: 3.0, sunPosition: [9, 11, 3],
      hemiSky: 0xffdcb4, hemiGround: 0x2a1a10, hemiIntensity: 0.45, rim: 0xffb070, rimIntensity: 0.6,
    },
    table: true,
    load() {
      const walnut = pbr('wood066', { tile: 14, color: 0x8a6a55, roughness: 0.9, normalScale: 0.35, wake }); // ~77 см на повтор; слабые нормали: блик огня не проявляет сжатие
      root.add(tableTop({ top: TABLE_Y, width: 40, depth: 28, thickness: 0.75, material: walnut }));

      // чашка 8×9 см: стенка (снаружи вверх, внутри вниз), ручка, блюдце 14 см, кофе
      const glaze = new THREE.MeshPhysicalMaterial({ color: 0x2f4a40, roughness: 0.22, clearcoat: 0.6, side: THREE.DoubleSide });
      const profile = [[0, 0.12], [0.55, 0.12], [0.64, 0.2], [0.69, 0.6], [0.73, 1.64], [0.67, 1.64], [0.63, 0.62], [0.56, 0.28], [0, 0.26]];
      const cup = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48), glaze);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.07, 12, 24, Math.PI).rotateZ(-Math.PI / 2).translate(0.72, 0.92, 0), glaze);
      const saucerProfile = [[0, 0], [1.0, 0], [1.27, 0.1], [1.25, 0.14], [0.98, 0.07], [0, 0.07]];
      const saucer = new THREE.Mesh(new THREE.LatheGeometry(saucerProfile.map(([x, y]) => new THREE.Vector2(x, y)), 48), glaze);
      const coffee = new THREE.Mesh(
        new THREE.CircleGeometry(0.65, 32).rotateX(-Math.PI / 2).translate(0, 1.42, 0),
        new THREE.MeshStandardMaterial({ color: 0x24130a, roughness: 0.15 }),
      );
      const set = new THREE.Group().add(cup, handle, saucer, coffee);
      set.traverse((o) => (o.castShadow = o.receiveShadow = true));
      set.position.copy(CUP);
      set.rotation.y = -0.6;
      root.add(set);

      // пар: мягкие пятна поднимаются над кофе и тают
      const steamMap = softDot('rgba(255,255,255,0.9)');
      for (let i = 0; i < PUFFS; i++) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamMap, depthWrite: false, transparent: true }));
        puffs.push({ sprite, phase: i / PUFFS });
        root.add(sprite);
      }

      // сложенный шерстяной плед в дальнем левом углу: три слоя ткани
      const wool = pbr('fabric030', { tile: 4, color: 0x7a2e2a, roughness: 1, normalScale: 1.5, wake });
      const plaid = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const layer = new THREE.Mesh(new RoundedBoxGeometry(6.4 - i * 0.12, 0.42, 4.6 - i * 0.1, 4, 0.2), wool);
        layer.position.set(i * 0.06, 0.21 + i * 0.4, -i * 0.04);
        plaid.add(layer);
      }
      plaid.position.set(-10.4, TABLE_Y, -7.6);
      plaid.rotation.y = 0.35;
      plaid.traverse((o) => (o.castShadow = o.receiveShadow = true));
      root.add(plaid);

      // книга 23×16×3 см в коже, лежит на пледе
      const leather = pbr('leather030', { tile: 3, color: 0x5a3324, roughness: 0.85, wake });
      const paper = new THREE.MeshStandardMaterial({ color: 0xe6d9bf, roughness: 0.95 });
      const cover = new THREE.Mesh(new RoundedBoxGeometry(4.2, 0.55, 2.9, 3, 0.08), leather);
      const pages = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.42, 2.72), paper);
      pages.position.x = 0.1; // корешок слева, страницы видны с трёх сторон
      const book = new THREE.Group().add(cover, pages);
      book.position.set(-10.2, TABLE_Y + 1.26 + 0.275, -7.5); // на сложенном пледе
      book.rotation.y = 0.15;
      book.traverse((o) => (o.castShadow = o.receiveShadow = true));
      root.add(book);

      // огонь камина: тёплый отсвет на доске и фигурах, мерцает
      fire = new THREE.PointLight(0xff7a2e, 2.2, 0, 0);
      fire.position.set(30, 4, 6);
      root.add(fire);
      this.update(0);
      return root;
    },
    update(dt) {
      time += dt;
      if (fire) fire.intensity = 2.2 * (0.82 + 0.1 * Math.sin(time * 7.3) + 0.06 * Math.sin(time * 13.1 + 1.7) + 0.04 * Math.sin(time * 23.7));
      for (const p of puffs) {
        const k = (p.phase + time * 0.22) % 1; // 0 — у кофе, 1 — растаяло
        p.sprite.position.set(CUP.x + Math.sin(k * 5 + p.phase * 9) * 0.25, CUP.y + 1.7 + k * 3, CUP.z);
        p.sprite.scale.setScalar(0.5 + k * 1.1);
        p.sprite.material.opacity = Math.sin(Math.PI * k) * 0.16;
      }
    },
    dispose() {
      disposeTree(root);
    },
  };
}
