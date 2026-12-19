import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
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
      gl_FragColor = vec4(base.rgb + bloom, base.a);
    }
  `,
};

/**
 * Leichte Bewegungsunschärfe (läuft auf 0..1-Bildwerten): zieht eine Handvoll Proben
 * entlang der Bildschirm-Geschwindigkeit der Kamera. Die Stärke kommt aus GameRenderer
 * (nur bei hoher Geschwindigkeit > 0) und ist im Menü abschaltbar.
 */
const MOTION_BLUR_SHADER = {
  name: 'WebGtaMotionBlur',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVelocity: { value: new THREE.Vector2(0, 0) },
    uStrength: { value: 0 },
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
    uniform vec2 uVelocity;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      float s = clamp(uStrength, 0.0, 1.0);
      if (s <= 0.001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 stepUv = uVelocity * s;
      vec3 acc = texture2D(tDiffuse, vUv).rgb * 0.3;
      acc += texture2D(tDiffuse, clamp(vUv + stepUv * 0.25, 0.0, 1.0)).rgb * 0.2;
      acc += texture2D(tDiffuse, clamp(vUv - stepUv * 0.25, 0.0, 1.0)).rgb * 0.2;
      acc += texture2D(tDiffuse, clamp(vUv + stepUv * 0.6, 0.0, 1.0)).rgb * 0.15;
      acc += texture2D(tDiffuse, clamp(vUv - stepUv * 0.6, 0.0, 1.0)).rgb * 0.15;
      gl_FragColor = vec4(acc, 1.0);
    }
  `,
};

/**
 * Nachbearbeitung nach ACES/sRGB (läuft auf 0..1-Bildwerten):
 * Color Grading (Neon Bay: kühle Schatten, warme Lichter, etwas Sättigung/Kontrast),
 * Vignette und leichte Filmkörnung. Alle Stärken kommen aus dem Grafik-Preset.
 */
const GRADE_SHADER = {
  name: 'WebGtaGrade',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uGrading: { value: 1 },
    uVignette: { value: 0.22 },
    uGrain: { value: 0.02 },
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
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uGrading;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;
    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      if (uGrading > 0.001) {
        float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
        // Sättigung leicht anheben und Kontrast sanft als S-Kurve.
        vec3 graded = mix(vec3(luma), color, 1.0 + 0.14 * uGrading);
        graded = mix(vec3(0.5), graded, 1.0 + 0.06 * uGrading);
        // Kühle Schatten (Cyan/Blau), warme Lichter (Gold) – Neon-Bay-Look.
        float shadows = 1.0 - smoothstep(0.0, 0.55, luma);
        float highlights = smoothstep(0.45, 1.0, luma);
        graded += vec3(-0.012, 0.008, 0.028) * shadows * uGrading;
        graded += vec3(0.03, 0.014, -0.016) * highlights * uGrading;
        color = graded;
      }
      // Vignette: Ecken leicht abdunkeln.
      if (uVignette > 0.001) {
        vec2 centered = vUv * 2.0 - 1.0;
        float edge = smoothstep(0.45, 1.55, dot(centered, centered));
        color *= 1.0 - uVignette * edge;
      }
      // Leichte Filmkörnung (statisch pro Pixel + Zeit, sehr dezent).
      if (uGrain > 0.001) {
        vec2 px = floor(vUv * uResolution);
        float n = fract(sin(dot(px + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
        color += (n - 0.5) * uGrain;
      }
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `,
};

/**
 * Selektiver Post-Processing-Pfad: ACESFilmic + sRGB über OutputPass.
 *
 * 1. Hauptkette: RenderPass (ganze Szene) → [SSAO] → BloomMix → OutputPass → [Bewegungsunschärfe] → Color Grading/Vignette/Korn → [SMAA].
 * 2. Bloom-Kette (separater Composer, halbe/volle Auflösung): rendert NUR Layer `BLOOM_LAYER`
 *    auf schwarzem Hintergrund und lässt UnrealBloomPass die Lichter verwischen.
 *    Nur die reine Bloom-Textur wird additiv auf das Hauptbild gelegt.
 *
 * Dadurch bloomt der Himmel nicht mit – nur Laternen, Scheinwerfer, Bremslichter, Sirenen,
 * Neon, Mündungsfeuer, Funken und Explosionen (siehe `enableBloom` in Materials.ts).
 * Wird für Presets mit aktivem Bloom erzeugt; Low rendert direkt.
 */
export class PostProcessor {
  readonly composer: EffectComposer;
  readonly bloomComposer: EffectComposer;
  readonly bloomPass: UnrealBloomPass;
  readonly mixPass: ShaderPass;
  readonly gradePass: ShaderPass;
  readonly motionBlurPass: ShaderPass;
  readonly ssaoPass: SSAOPass | null = null;
  readonly smaaPass: SMAAPass | null = null;
  /** Aktuell angewandte Bewegungsunschärfe 0..1 (0 = aus; für Debug/HUD). */
  motionBlurStrength = 0;
  /** Ob die Stufe Bewegungsunschärfe erlaubt (Hoch/Ultra). */
  readonly motionBlurAllowed: boolean;
  private readonly renderPass: RenderPass;
  private readonly bloomRenderPass: RenderPass;
  private readonly outputPass: OutputPass;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly bloomTarget: THREE.WebGLRenderTarget;
  private bloomScale: number;
  private width: number;
  private height: number;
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
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));

    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.motionBlurAllowed = preset.motionBlur;
    if (preset.ssao) {
      const ssao = new SSAOPass(scene, camera, width, height);
      ssao.kernelRadius = preset.ssaoIntensity >= 0.95 ? 14 : 8;
      ssao.minDistance = 0.002;
      ssao.maxDistance = 0.16;
      ssao.output = SSAOPass.OUTPUT.Default;
      this.ssaoPass = ssao;
      this.composer.addPass(ssao);
    }

    this.mixPass = new ShaderPass(BLOOM_MIX_SHADER);
    this.composer.addPass(this.mixPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.motionBlurPass = new ShaderPass(MOTION_BLUR_SHADER);
    this.composer.addPass(this.motionBlurPass);

    this.gradePass = new ShaderPass(GRADE_SHADER);
    const gu = this.gradePass.uniforms;
    gu.uGrading!.value = preset.colorGrading ? 1 : 0;
    gu.uVignette!.value = preset.vignette;
    gu.uGrain!.value = preset.filmGrain;
    this.composer.addPass(this.gradePass);

    // SMAA glättet als letzter Schritt die Kanten (auch nach SSAO/Bloom) auf Hoch/Ultra.
    if (preset.postAntialias) {
      const smaa = new SMAAPass();
      this.smaaPass = smaa;
      this.composer.addPass(smaa);
    }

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
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    const pixelRatio = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.ssaoPass?.setSize(width, height);
    this.bloomComposer.setPixelRatio(1);
    this.bloomComposer.setSize(width * this.bloomScale, height * this.bloomScale);
    const targetWidth = Math.max(1, Math.round(width * pixelRatio * this.bloomScale));
    const targetHeight = Math.max(1, Math.round(height * pixelRatio * this.bloomScale));
    this.bloomPass.setSize(targetWidth, targetHeight);
  }

  /** Setzt Bildschirm-Geschwindigkeit (UV-Anteil) und Stärke der Bewegungsunschärfe. */
  setMotionBlur(velocityX: number, velocityY: number, strength: number, enabled: boolean): void {
    const s = enabled && this.motionBlurAllowed ? Math.max(0, Math.min(1, strength)) : 0;
    this.motionBlurStrength = s;
    const u = this.motionBlurPass.uniforms;
    (u.uVelocity!.value as THREE.Vector2).set(
      Number.isFinite(velocityX) ? velocityX : 0,
      Number.isFinite(velocityY) ? velocityY : 0,
    );
    u.uStrength!.value = s;
  }

  render(dt: number, elapsedSeconds = 0): void {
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

    // 2. Hauptkette: volle Szene + [SSAO] + reine Bloom-Textur + ACES/sRGB + Grading.
    this.mixPass.uniforms.tBloom!.value = this.bloomPass.renderTargetsHorizontal[0]?.texture ?? null;
    this.gradePass.uniforms.uTime!.value = elapsedSeconds;
    const pixelRatio = this.renderer.getPixelRatio();
    (this.gradePass.uniforms.uResolution!.value as THREE.Vector2).set(
      Math.max(1, Math.round(this.width * pixelRatio)),
      Math.max(1, Math.round(this.height * pixelRatio)),
    );
    this.composer.render(dt);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ssaoPass?.dispose();
    this.smaaPass?.dispose();
    this.motionBlurPass.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.renderPass.dispose();
    this.bloomRenderPass.dispose();
    this.mixPass.dispose();
    this.gradePass.dispose();
    this.bloomComposer.dispose();
    this.composer.dispose();
    this.bloomTarget.dispose();
  }
}
