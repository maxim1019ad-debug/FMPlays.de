import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { GraphicsPreset } from './GraphicsPresets';
import { BLOOM_LAYER } from './Materials';

const BLOOM_MIX_SHADER = {
  name: 'WebGtaBloomMix',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBloom;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 bloom = texture2D(tBloom, vUv).rgb;
      vec3 color = base.rgb + bloom;
      // Dezente Vignette und leichte Farbtiefe (nur High/Medium mit Post-Pipeline).
      vec2 centered = vUv * 2.0 - 1.0;
      float vignette = 1.0 - 0.22 * smoothstep(0.55, 1.55, dot(centered, centered));
      color *= vignette;
      gl_FragColor = vec4(color, base.a);
    }
  `,
};

/**
 * Selektiver Post-Processing-Pfad: ACESFilmic + sRGB über OutputPass.
 *
 * 1. Hauptkette: RenderPass (ganze Szene) → BloomMix → OutputPass → Bildschirm.
 * 2. Bloom-Kette (separater Composer, halbe/volle Auflösung): rendert NUR Layer `BLOOM_LAYER`
 *    auf schwarzem Hintergrund und lässt UnrealBloomPass die Lichter verwischen.
 *    Nur die reine Bloom-Textur wird additiv auf das Hauptbild gelegt.
 *
 * Dadurch bloomt der Himmel nicht mit – nur Laternen, Scheinwerfer, Bremslichter, Sirenen,
 * Neon, Mündungsfeuer, Funken und Explosionen (siehe `enableBloom` in Materials.ts).
 * Wird nur für Presets mit aktivem Bloom erzeugt; Low/Touch rendert direkt.
 */
export class PostProcessor {
  readonly composer: EffectComposer;
  readonly bloomComposer: EffectComposer;
  readonly bloomPass: UnrealBloomPass;
  readonly mixPass: ShaderPass;
  private readonly renderPass: RenderPass;
  private readonly bloomRenderPass: RenderPass;
  private readonly outputPass: OutputPass;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly bloomTarget: THREE.WebGLRenderTarget;
  private bloomScale: number;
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
    this.scene = scene;
    this.camera = camera;
    this.bloomScale = preset.bloomResolutionScale;

    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.mixPass = new ShaderPass(BLOOM_MIX_SHADER);
    this.composer.addPass(this.mixPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // --- Bloom-Kette auf eigenem Render-Target
    const targetWidth = Math.max(1, Math.round(width * renderer.getPixelRatio() * this.bloomScale));
    const targetHeight = Math.max(1, Math.round(height * renderer.getPixelRatio() * this.bloomScale));
    this.bloomTarget = new THREE.WebGLRenderTarget(targetWidth, targetHeight, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.bloomTarget.texture.name = 'WebGtaBloomSource';

    this.bloomComposer = new EffectComposer(renderer, this.bloomTarget);
    this.bloomComposer.setPixelRatio(1);
    this.bloomComposer.setSize(width * this.bloomScale, height * this.bloomScale);

    // Schwarzer Clear, damit nur die Bloom-Objekte im Puffer stehen.
    this.bloomRenderPass = new RenderPass(scene, camera, null, new THREE.Color(0x000000), 1);
    this.bloomComposer.addPass(this.bloomRenderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(targetWidth, targetHeight),
      preset.bloomStrength,
      preset.bloomRadius,
      preset.bloomThreshold,
    );
    this.bloomComposer.addPass(this.bloomPass);
  }

  setSize(width: number, height: number): void {
    if (this.disposed) return;
    const pixelRatio = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomComposer.setPixelRatio(1);
    this.bloomComposer.setSize(width * this.bloomScale, height * this.bloomScale);
    const targetWidth = Math.max(1, Math.round(width * pixelRatio * this.bloomScale));
    const targetHeight = Math.max(1, Math.round(height * pixelRatio * this.bloomScale));
    this.bloomPass.setSize(targetWidth, targetHeight);
  }

  render(dt: number): void {
    if (this.disposed) return;

    // 1. Bloom-Quelle: nur Layer BLOOM_LAYER, schwarzer Hintergrund, kein Sky-Dome.
    // Die Schattenkarte darf dabei nicht neu gebacken werden (nur Bloom-Objekte sichtbar).
    const savedMask = this.camera.layers.mask;
    const savedBackground = this.scene.background;
    const pendingShadowUpdate = this.renderer.shadowMap.needsUpdate;
    this.renderer.shadowMap.needsUpdate = false;
    this.camera.layers.set(BLOOM_LAYER);
    this.scene.background = null;
    this.bloomComposer.render(dt);
    this.camera.layers.mask = savedMask;
    this.scene.background = savedBackground;
    this.renderer.shadowMap.needsUpdate = pendingShadowUpdate;

    // 2. Hauptkette: volle Szene + reine Bloom-Textur addieren + ACES/sRGB.
    this.mixPass.uniforms.tBloom!.value = this.bloomPass.renderTargetsHorizontal[0]?.texture ?? null;
    this.composer.render(dt);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.renderPass.dispose();
    this.bloomRenderPass.dispose();
    this.mixPass.dispose();
    this.bloomComposer.dispose();
    this.composer.dispose();
    this.bloomTarget.dispose();
  }
}
