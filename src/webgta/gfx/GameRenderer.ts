import * as THREE from 'three';
import { evaluateDayCycle, type DayCycleState } from './dayCycle';
import {
  GRAPHICS_PRESETS,
  getPreset,
  type GraphicsPreset,
  type GraphicsPresetName,
} from './GraphicsPresets';
import { PostProcessor } from './PostProcessing';
import { TextureLibrary } from './ProceduralTextures';
import { SkyDome } from './SkyDome';

export interface GameRendererOptions {
  canvas: HTMLCanvasElement;
  preset?: GraphicsPresetName;
  /** Wird bei jedem Preset-Wechsel aufgerufen (z. B. für HUD/EventBus). */
  onPresetChange?: (preset: GraphicsPreset) => void;
  /** Start-Uhrzeit (0..24), Standard 17,5 = Golden Hour. */
  startHours?: number;
}

/**
 * Zentrale Render-Schicht: WebGL2-Renderer, Kamera, Szene, Tag-/Nacht-Licht,
 * Schatten, Nebel, Sky-Dome und Post-Processing. Enthält keine Gameplay-Logik.
 */
export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly textures: TextureLibrary;
  readonly hemisphereLight: THREE.HemisphereLight;
  readonly keyLight: THREE.DirectionalLight;
  readonly fog: THREE.FogExp2;
  readonly sky: SkyDome;

  private post: PostProcessor | null = null;
  private currentPreset: GraphicsPreset;
  private state: DayCycleState;
  private readonly onPresetChange?: (preset: GraphicsPreset) => void;
  private readonly shadowFocus = new THREE.Vector3();
  private width = 1;
  private height = 1;
  private disposed = false;

  constructor(options: GameRendererOptions) {
    const preset = getPreset(options.preset ?? 'medium');
    this.currentPreset = preset;
    this.onPresetChange = options.onPresetChange;

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: preset.antialias,
      alpha: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070f);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.15, preset.renderDistance);
    this.camera.position.set(26, 15, 34);
    this.camera.lookAt(0, 4, 0);

    this.fog = new THREE.FogExp2(0x9db8d6, 0.0025);
    this.scene.fog = this.fog;

    this.hemisphereLight = new THREE.HemisphereLight(0xbcd8ff, 0x554b3e, 0.8);
    this.scene.add(this.hemisphereLight);

    this.keyLight = new THREE.DirectionalLight(0xfff3e0, 2.6);
    this.keyLight.castShadow = preset.shadows;
    this.configureShadow(preset);
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.sky = new SkyDome();
    this.scene.add(this.sky.mesh);

    this.textures = new TextureLibrary({
      size: preset.textureSize,
      anisotropy: preset.anisotropy,
    });

    this.state = evaluateDayCycle(options.startHours ?? 17.5);
    this.applyDayState(this.state);

    const size = this.readCanvasSize(options.canvas);
    this.width = size.width;
    this.height = size.height;
    this.renderer.setPixelRatio(this.clippedPixelRatio());
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    if (preset.bloom) {
      this.post = new PostProcessor(this.renderer, this.scene, this.camera, preset, this.width, this.height);
    }
  }

  get preset(): GraphicsPreset {
    return this.currentPreset;
  }

  get dayState(): DayCycleState {
    return this.state;
  }

  /** Aktualisiert Licht, Nebel, Himmel und Belichtung aus dem Tag-/Nacht-Zustand. */
  setDayState(state: DayCycleState): void {
    this.state = state;
    this.applyDayState(state);
  }

  /** Aktualisiert die Schattenkamera, sodass sie dem Fokuspunkt (Spieler/Fahrzeug) folgt. */
  updateShadowFollow(focus: THREE.Vector3): void {
    this.shadowFocus.copy(focus);
    const preset = this.currentPreset;
    const camSize = preset.shadowCameraSize;
    const mapSize = Math.max(1, preset.shadowMapSize);
    // Texel-Snapping verhindert Flimmern der Schattenkanten beim Fahren.
    const texel = (camSize * 2) / mapSize;
    const snappedX = Math.round(focus.x / texel) * texel;
    const snappedZ = Math.round(focus.z / texel) * texel;

    const dir = this.state.keyDirection;
    const distance = 150;
    const dirY = Math.max(0.22, dir.g);
    this.keyLight.position.set(
      snappedX + dir.r * distance,
      focus.y + dirY * distance,
      snappedZ + dir.b * distance,
    );
    this.keyLight.target.position.set(snappedX, focus.y, snappedZ);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.shadow.camera.updateProjectionMatrix();
  }

  /** Wechselt das Grafik-Preset zur Laufzeit (Pixelverhältnis, Schatten, Bloom, Nebel). */
  applyPreset(name: GraphicsPresetName): void {
    if (this.disposed) return;
    const preset = GRAPHICS_PRESETS[name];
    if (preset.name === this.currentPreset.name) return;
    this.currentPreset = preset;

    this.renderer.setPixelRatio(this.clippedPixelRatio());
    this.renderer.setSize(this.width, this.height, false);

    // Schatten
    this.renderer.shadowMap.enabled = preset.shadows;
    this.keyLight.castShadow = preset.shadows;
    const shadow = this.keyLight.shadow;
    if (shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
    this.configureShadow(preset);
    this.renderer.shadowMap.needsUpdate = true;

    // Bloom / Composer
    if (this.post) {
      this.post.dispose();
      this.post = null;
    }
    if (preset.bloom) {
      this.renderer.setPixelRatio(this.clippedPixelRatio());
      this.post = new PostProcessor(this.renderer, this.scene, this.camera, preset, this.width, this.height);
    }

    // Sichtweite & Nebel
    this.camera.far = preset.renderDistance;
    this.camera.updateProjectionMatrix();
    this.applyDayState(this.state);
    this.onPresetChange?.(preset);
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.clippedPixelRatio());
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post?.setSize(w, h);
  }

  /** Zeichnet einen Frame. `elapsedSeconds` treibt Wolken und Flimmern. */
  render(dt: number, elapsedSeconds: number): void {
    if (this.disposed) return;
    this.sky.followCamera(this.camera);
    this.sky.update(this.state, elapsedSeconds);
    if (this.post) {
      this.post.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.post?.dispose();
    this.post = null;
    this.sky.dispose();
    this.textures.dispose();
    this.keyLight.shadow.map?.dispose();
    this.keyLight.dispose();
    this.hemisphereLight.dispose();
    this.scene.clear();
    this.renderer.dispose();
  }

  private clippedPixelRatio(): number {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    return Math.min(dpr, this.currentPreset.pixelRatioCap);
  }

  private configureShadow(preset: GraphicsPreset): void {
    const shadow = this.keyLight.shadow;
    const camSize = preset.shadowCameraSize;
    shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    shadow.camera.left = -camSize;
    shadow.camera.right = camSize;
    shadow.camera.top = camSize;
    shadow.camera.bottom = -camSize;
    shadow.camera.near = 1;
    shadow.camera.far = 380;
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.00035;
    shadow.normalBias = 0.045;
    shadow.radius = 2.4;
  }

  private applyDayState(state: DayCycleState): void {
    const preset = this.currentPreset;
    this.fog.color.setRGB(state.fogColor.r, state.fogColor.g, state.fogColor.b);
    this.fog.density = state.fogDensity * preset.fogDensityScale;
    this.hemisphereLight.color.setRGB(state.hemisphereSky.r, state.hemisphereSky.g, state.hemisphereSky.b);
    this.hemisphereLight.groundColor.setRGB(
      state.hemisphereGround.r,
      state.hemisphereGround.g,
      state.hemisphereGround.b,
    );
    this.hemisphereLight.intensity = state.hemisphereIntensity;
    this.keyLight.color.setRGB(state.keyColor.r, state.keyColor.g, state.keyColor.b);
    this.keyLight.intensity = state.keyIntensity;
    this.renderer.toneMappingExposure = state.exposure;
    this.updateShadowFollow(this.shadowFocus);
  }

  private readCanvasSize(canvas: HTMLCanvasElement): { width: number; height: number } {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || canvas.clientWidth || window.innerWidth || 1280));
    const height = Math.max(1, Math.floor(rect.height || canvas.clientHeight || window.innerHeight || 720));
    return { width, height };
  }
}
