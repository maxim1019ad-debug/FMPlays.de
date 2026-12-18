import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { GraphicsPreset } from './GraphicsPresets';

/**
 * Post-Processing-Kette: RenderPass → UnrealBloomPass → OutputPass.
 * Der OutputPass übernimmt ACESFilmicToneMapping und die sRGB-Ausgabe.
 * Wird nur für Presets mit aktivem Bloom erzeugt; Low rendert direkt.
 */
export class PostProcessor {
  readonly composer: EffectComposer;
  readonly bloomPass: UnrealBloomPass;
  private readonly renderPass: RenderPass;
  private readonly outputPass: OutputPass;
  private readonly renderer: THREE.WebGLRenderer;
  private disposed = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    preset: GraphicsPreset,
    width: number,
    height: number,
  ) {
    this.renderer = renderer;
    const drawingSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(1, drawingSize.x || width);
    const h = Math.max(1, drawingSize.y || height);

    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    const bloomWidth = Math.max(64, Math.round(w * preset.bloomResolutionScale));
    const bloomHeight = Math.max(64, Math.round(h * preset.bloomResolutionScale));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(bloomWidth, bloomHeight),
      preset.bloomStrength,
      preset.bloomRadius,
      preset.bloomThreshold,
    );
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  setSize(width: number, height: number): void {
    if (this.disposed) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  render(dt: number): void {
    if (this.disposed) return;
    this.composer.render(dt);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.renderPass.dispose();
    this.composer.dispose();
  }
}
