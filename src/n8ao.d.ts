// У пакета n8ao нет своих типов: описываем только то, что использует scene/scene.ts.
declare module 'n8ao' {
  import type { Camera, Scene } from 'three';
  import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

  export class N8AOPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    beautyRenderTarget: import('three').WebGLRenderTarget; // сюда пасс рисует сцену
    configuration: {
      aoRadius: number;
      distanceFalloff: number;
      intensity: number;
      gammaCorrection: boolean;
      halfRes: boolean;
      [key: string]: unknown;
    };
  }
}
