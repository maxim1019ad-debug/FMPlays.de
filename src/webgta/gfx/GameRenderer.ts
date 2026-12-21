import * as THREE from 'three';
import { RainSystem } from '../vfx/RainSystem';
import { Atmosphere } from '../vfx/Atmosphere';
import { NightLights } from '../vfx/NightLights';
import { VfxSystem } from '../vfx/VfxSystem';
import { ContactShadows } from '../vfx/ContactShadows';
import { WetRoadReflections } from '../vfx/WetRoadReflections';
import { GroundFog } from '../vfx/GroundFog';
import { WATERLINE_Z } from '../world/cityPlan';
import { evaluateDayCycle, morningFogAmount, type DayCycleState } from './dayCycle';
import {
  SEASON_PROFILES,
  WeatherSystem,
  applySeasonToDayState,
  applyWeatherToDayState,
  type WeatherState,
} from './weather';
import { EnvironmentMap } from './Environment';
import {
  GRAPHICS_PRESETS,
  getPreset,
  type GraphicsPreset,
  type GraphicsPresetName,
} from './GraphicsPresets';
import { BLOOM_LAYER } from './Materials';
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
  /** Dynamische Auflösung bei anhaltend langsamen Frames (Standard true). */
  adaptiveQuality?: boolean;
  /** Blitz im Gewitter: delayMs = Donner-Verzögerung, strength 0..1. */
  onLightning?: (delayMs: number, strength: number) => void;
}

const PERF_WARMUP_SECONDS = 1.2;
/** Wie oft die Auflösungsskalierung nachjustiert wird (Sekunden). */
const RESOLUTION_ADJUST_INTERVAL = 0.6;

/**
 * Zentrale Render-Schicht: WebGL2-Renderer, Kamera, Szene, Tag-/Nacht-Licht,
 * Schatten, Nebel, Sky-Dome, HDRI-Umgebung, Post-Processing, VFX und Regen.
 * Enthält keine Gameplay-Logik.
 */
export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly textures: TextureLibrary;
  readonly environment: EnvironmentMap;
  readonly hemisphereLight: THREE.HemisphereLight;
  readonly keyLight: THREE.DirectionalLight;
  readonly fog: THREE.FogExp2;
  readonly sky: SkyDome;
  /** VFX-Pools: spawnSpark, spawnSmoke, spawnTireSmoke, spawnFire, spawnExplosion, spawnMuzzleFlash, spawnTracer, spawnDebris. */
  readonly vfx: VfxSystem;
  /** Regen-System + nasse Straßen (registerSurface). */
  readonly rain: RainSystem;
  /** Vögel, Flugzeugblinker, Neon-Wasserreflexionen (Low: aus). */
  readonly atmosphere: Atmosphere;
  /** Gepoolte Scheinwerferkegel und Blaulicht-Reflexionen am Boden (2 Draw Calls). */
  readonly nightLights: NightLights;
  /** Wetterzustand (klar/bewölkt/Regen/Gewitter/Nebel/Schnee) mit weichen Übergängen. */
  readonly weather: WeatherSystem;
  /** Aktueller Blitz-Aufheller 0..1 (für Debug/Tests). */
  lightningFlash = 0;
  /** Anzahl ausgelöster Blitze (Debug). */
  lightningStrikes = 0;
  /** Spiegelungen auf nassem Asphalt (High/Ultra, 1 Draw Call). */
  readonly wetReflections: WetRoadReflections;
  /** Kontaktschatten unter Fahrzeugen (High/Ultra, 1 Draw Call). */
  readonly contactShadows: ContactShadows;
  /** Morgen-Bodennebel (1 Draw Call, Low aus). */
  readonly groundFog: GroundFog;

  private post: PostProcessor | null = null;
  /** Bewegungsunschärfe vom Nutzer erlaubt (Menü-Schalter, Standard an). */
  private motionBlurEnabled = true;
  private readonly prevCamPos = new THREE.Vector3();
  private hasPrevCam = false;
  private readonly camDelta = new THREE.Vector3();
  private readonly camQuatInv = new THREE.Quaternion();
  private readonly fogTint = new THREE.Color();
  private currentPreset: GraphicsPreset;
  /** Ungefilterter Tag-/Nacht-Zustand (Basis) und der mit Wetter überblendete Zustand. */
  private baseState: DayCycleState;
  private state: DayCycleState;
  private readonly onPresetChange?: (preset: GraphicsPreset) => void;
  private readonly shadowFocus = new THREE.Vector3();
  private width = 1;
  private height = 1;
  private disposed = false;
  /** Dynamische Auflösungsskalierung (0.6..1.0), multipliziert den Pixel-Ratio. */
  private resolutionScale = 1;
  /** Helligkeitsfaktor (Einstellung Bild, additiv ab v8.5). */
  private brightness = 1;
  /** Kantenglättung an/aus (Einstellung Bild, additiv ab v8.5). */
  private antialiasEnabled = true;

  // Schatten nur bei Bedarf neu rendern (statische Welt).
  private readonly lastShadowDir = new THREE.Vector3(1, 1, 1);
  private readonly lastShadowColor = new THREE.Color(0, 0, 0);
  private lastShadowIntensity = -1;
  private lastShadowCenterX = Number.NaN;
  private lastShadowCenterZ = Number.NaN;

  // Adaptive Auflösung: echte Frame-Zeit (nicht das Loop-dt).
  private lastFrameClock = 0;
  private perfWarmup = PERF_WARMUP_SECONDS;
  private perfEmaSeconds = 0;
  private resolutionTimer = 0;
  private lastShadowUpdateMs = -1e9;
  private readonly adaptiveResolution: boolean;
  private readonly onLightning?: (delayMs: number, strength: number) => void;
  private lightningTimer = 4;
  private lightningRngState = 0x1b873593;

  constructor(options: GameRendererOptions) {
    const preset = getPreset(options.preset ?? 'medium');
    this.currentPreset = preset;
    this.onPresetChange = options.onPresetChange;
    this.adaptiveResolution = options.adaptiveQuality ?? true;
    this.onLightning = options.onLightning;

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: preset.antialias,
      alpha: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    // Statistik pro Frame manuell zurücksetzen, damit Post-Processing-Pässe
    // (Bloom + Output) in Draw Calls/Dreiecken mitgezählt werden.
    this.renderer.info.autoReset = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Schatten werden nur aktualisiert, wenn sich Licht oder Fokus bewegt hat.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = preset.shadows;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070f);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.15, preset.renderDistance);
    this.camera.position.set(26, 15, 34);
    this.camera.lookAt(0, 4, 0);
    // Layer 1 = Bloom-Objekte; in der Hauptansicht müssen beide Layer sichtbar sein.
    this.camera.layers.enable(BLOOM_LAYER);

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
    this.sky.setDetail(preset.skyDetail);
    this.sky.setGodRays(preset.godRays);
    this.scene.add(this.sky.mesh);

    // HDRI-Umgebung (Tag/Sonnenuntergang/Nacht/Regen-Bewölkt) mit sauberem Sky-Fallback,
    // asynchron geladen. Low überspringt die 1k-HDRIs und nutzt eine einfache Environment-Farbe.
    this.environment = new EnvironmentMap(this.renderer, { hdri: preset.hdri });
    this.environment.setPreset({ hdri: preset.hdri, envIntensity: preset.envIntensity });
    void this.environment.load().then(() => {
      if (this.disposed) return;
      this.applyEnvironment();
      this.invalidateShadows();
    });

    this.textures = new TextureLibrary({
      size: preset.textureSize,
      anisotropy: preset.anisotropy,
    });

    this.vfx = new VfxSystem({ particleBudget: preset.particleBudget });
    this.scene.add(this.vfx.root);

    this.rain = new RainSystem();
    this.scene.add(this.rain.object);

    this.atmosphere = new Atmosphere();
    this.atmosphere.setEnabled(preset.atmosphere);
    this.scene.add(this.atmosphere.root);

    this.nightLights = new NightLights();
    this.scene.add(this.nightLights.root);

    this.wetReflections = new WetRoadReflections();
    this.wetReflections.setEnabled(preset.reflections);
    this.scene.add(this.wetReflections.root);

    this.contactShadows = new ContactShadows();
    this.contactShadows.setEnabled(preset.contactShadows);
    this.scene.add(this.contactShadows.root);

    this.groundFog = new GroundFog();
    this.scene.add(this.groundFog.root);

    this.weather = new WeatherSystem();
    this.rain.setWaterSurface(WATERLINE_Z, -0.32);

    this.baseState = evaluateDayCycle(options.startHours ?? 17.5);
    this.state = this.effectiveState(this.baseState);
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
      if (this.post.smaaPass) this.post.smaaPass.enabled = this.antialiasEnabled;
    }
    this.invalidateShadows();
  }

  get preset(): GraphicsPreset {
    return this.currentPreset;
  }

  /** Aktuelle, wirksame Render-Schalter (für Debug/HUD/Tests). */
  get graphicsState(): {
    preset: GraphicsPresetName;
    pixelRatio: number;
    shadows: boolean;
    shadowMapSize: number;
    bloom: boolean;
    ssao: boolean;
    postAntialias: boolean;
    motionBlur: boolean;
    motionBlurEnabled: boolean;
    motionBlurActive: boolean;
    groundFog: number;
    colorGrading: boolean;
    vignette: number;
    filmGrain: number;
    reflections: boolean;
    contactShadows: boolean;
    antialias: boolean;
    renderDistance: number;
    fogDensity: number;
    /** Aktive HDRI-Karte (null = Niedrig ohne HDRI). */
    environment: string | null;
    /** true, wenn echte HDRIs geladen sind. */
    hdri: boolean;
    envIntensity: number;
    materialReflection: number;
  } {
    return {
      preset: this.currentPreset.name,
      pixelRatio: Math.round(this.renderer.getPixelRatio() * 1000) / 1000,
      shadows: this.renderer.shadowMap.enabled,
      shadowMapSize: this.currentPreset.shadowMapSize,
      bloom: !!this.post,
      ssao: !!this.post?.ssaoPass,
      postAntialias: !!this.post?.smaaPass,
      motionBlur: this.currentPreset.motionBlur,
      motionBlurEnabled: this.motionBlurEnabled,
      motionBlurActive: this.post?.motionBlurStrength ? this.post.motionBlurStrength > 0.01 : false,
      groundFog: Math.round(this.groundFog.strength * 100) / 100,
      colorGrading: !!this.post && this.currentPreset.colorGrading,
      vignette: this.currentPreset.vignette,
      filmGrain: this.currentPreset.filmGrain,
      reflections: this.currentPreset.reflections,
      contactShadows: this.currentPreset.contactShadows,
      antialias: this.currentPreset.antialias,
      renderDistance: this.camera.far,
      fogDensity: Math.round(this.fog.density * 100000) / 100000,
      environment: this.environment.activeKind,
      hdri: this.environment.usesHdri && this.environment.hasHdri,
      envIntensity: this.currentPreset.envIntensity,
      materialReflection: this.currentPreset.materialReflection,
    };
  }

  get dayState(): DayCycleState {
    return this.state;
  }

  /** Aktuelle Render-Skalierung (dynamische Auflösung 0.6..1.0). */
  get renderScale(): number {
    return this.resolutionScale;
  }

  /** Bewegungsunschärfe zur Laufzeit an-/abschalten (Menü). */
  setMotionBlurEnabled(enabled: boolean): void {
    this.motionBlurEnabled = enabled !== false;
    if (!this.motionBlurEnabled) this.post?.setMotionBlur(0, 0, 0, false);
  }

  /** Helligkeit (0,7..1,4) als Faktor auf die Belichtung (additiv ab v8.5). */
  setBrightness(brightness: number): void {
    const next = Number.isFinite(brightness) ? Math.max(0.5, Math.min(1.8, brightness)) : 1;
    if (Math.abs(next - this.brightness) < 0.001) return;
    this.brightness = next;
    this.applyDayState(this.state);
  }

  /** Kantenglättung (SMAA) zur Laufzeit an-/abschalten, sofern die Stufe sie nutzt (additiv ab v8.5). */
  setAntialiasEnabled(enabled: boolean): void {
    this.antialiasEnabled = enabled !== false;
    if (this.post?.smaaPass) {
      this.post.smaaPass.enabled = this.antialiasEnabled;
    }
  }

  /** Jahreszeit + Wetter weich auf den Tag-/Nacht-Zustand anwenden. */
  private effectiveState(base: DayCycleState): DayCycleState {
    return applyWeatherToDayState(applySeasonToDayState(base, this.weather.state.season), this.weather.state);
  }

  /** Aktueller Basis-Tag-/Nacht-Zustand (für die Jahreszeit bei Neuberechnung der Uhrzeit). */
  get baseDayState(): DayCycleState {
    return this.baseState;
  }

  /** Aktualisiert den Basis-Tag-/Nacht-Zustand; Jahreszeit und Wetter werden weich darübergeblendet. */
  setDayState(state: DayCycleState): void {
    this.baseState = state;
    this.state = this.effectiveState(state);
    this.applyDayState(this.state);
  }

  /**
   * Ein Frame Wetter fortschreiben (Auto-Schauer, weiche Übergänge) und den effektiven
   * Tag-/Nacht-Zustand neu anwenden. Im Pause-/Startmenü nicht aufrufen -> Wetter steht.
   */
  stepWeather(dt: number): WeatherState {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.weather.update(dt);
    this.updateLightning(step);
    this.state = this.effectiveState(this.baseState);
    this.applyDayState(this.state);
    this.applyRainIntensity();
    return this.weather.state;
  }

  private lightningRandom(): number {
    // Kleiner deterministischer LCG für Blitzabstände (kein Math.random nötig).
    this.lightningRngState = (Math.imul(this.lightningRngState, 1664525) + 1013904223) >>> 0;
    return this.lightningRngState / 0x100000000;
  }

  private updateLightning(step: number): void {
    const thunder = this.weather.state.thunder;
    if (thunder > 0.2) {
      this.lightningTimer -= step;
      if (this.lightningTimer <= 0) {
        const strength = 0.55 + this.lightningRandom() * 0.45;
        this.lightningFlash = Math.max(this.lightningFlash, strength * (0.6 + 0.4 * thunder));
        this.lightningStrikes += 1;
        this.lightningTimer = 2.8 + this.lightningRandom() * 5.2;
        // Donner kommt je nach Entfernung 0,35–2,4 s nach dem Blitz.
        this.onLightning?.(350 + this.lightningRandom() * 2000, strength);
      }
    } else {
      this.lightningTimer = Math.max(this.lightningTimer, 1.8);
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - step * 3.4 - step * this.lightningFlash * 2.2);
      if (this.lightningFlash < 0.01) this.lightningFlash = 0;
    }
  }

  private applyRainIntensity(): void {
    // Partikel-Anteil je Grafikstufe: Niedrig aus (Regen/Schnee nur als Nässe/Dunst),
    // Mittel reduziert, Hoch voll, Ultra leicht erhöht. Schont Handy-FPS.
    const name = this.currentPreset.name;
    const scale = !this.currentPreset.rainEnabled ? 0 : name === 'medium' ? 0.65 : name === 'high' ? 1 : 1.2;
    const rainLevel = this.weather.state.rain * scale;
    const snowLevel = this.weather.state.snow * scale;
    this.rain.setIntensity(rainLevel);
    this.rain.setSnow(snowLevel);
    // Herbstlaub nur auf Mittel+ (Niedrig: keine zusätzlichen Partikel-Draw-Calls).
    this.rain.setLeaves(this.weather.state.leaves * scale);
  }

  /** Markiert die Schattenkarte für den nächsten Frame als neu zu rendern. */
  invalidateShadows(): void {
    if (this.disposed || !this.currentPreset.shadows) return;
    this.renderer.shadowMap.needsUpdate = true;
    this.lastShadowUpdateMs = typeof performance !== 'undefined' ? performance.now() : 0;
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
    // Tief stehende Sonne (Morgen/Abend) wirft lange Schatten; flacher als ~8° kippt die Karte weg.
    const dirY = Math.max(0.14, dir.g);
    this.keyLight.position.set(
      snappedX + dir.r * distance,
      focus.y + dirY * distance,
      snappedZ + dir.b * distance,
    );
    this.keyLight.target.position.set(snappedX, focus.y, snappedZ);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.shadow.camera.updateProjectionMatrix();

    if (!preset.shadows) return;
    // Schatten nur neu backen, wenn sich Fokus, Lichtrichtung, -farbe oder -stärke merklich ändern.
    const centerMoved = snappedX !== this.lastShadowCenterX || snappedZ !== this.lastShadowCenterZ;
    const dirChanged = this.lastShadowDir.distanceToSquared(this.sceneDir()) > 0.0016 * 0.0016;
    const colorChanged = Math.abs(this.lastShadowColor.r - this.keyLight.color.r) + Math.abs(this.lastShadowColor.g - this.keyLight.color.g) + Math.abs(this.lastShadowColor.b - this.keyLight.color.b) > 0.02;
    const intensityChanged = Math.abs(this.lastShadowIntensity - this.keyLight.intensity) > 0.04;
    if (centerMoved || dirChanged || colorChanged || intensityChanged) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
      const hz = preset.shadowUpdateHz;
      const timeReady = hz <= 0 || nowMs - this.lastShadowUpdateMs >= 1000 / hz - 1;
      if (!timeReady) return;
      this.lastShadowUpdateMs = nowMs;
      this.lastShadowCenterX = snappedX;
      this.lastShadowCenterZ = snappedZ;
      this.lastShadowDir.copy(this.sceneDir());
      this.lastShadowColor.copy(this.keyLight.color);
      this.lastShadowIntensity = this.keyLight.intensity;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private readonly tmpDir = new THREE.Vector3();
  private sceneDir(): THREE.Vector3 {
    const dir = this.state.keyDirection;
    return this.tmpDir.set(dir.r, dir.g, dir.b);
  }

  /** Wechselt das Grafik-Preset zur Laufzeit (Pixelverhältnis, Schatten, Bloom, Nebel, VFX). */
  applyPreset(name: GraphicsPresetName): void {
    if (this.disposed) return;
    const preset = GRAPHICS_PRESETS[name];
    if (preset.name === this.currentPreset.name) return;
    this.currentPreset = preset;
    this.resolutionScale = Math.max(this.resolutionScale, preset.minResolutionScale);
    this.sky.setDetail(preset.skyDetail);
    this.sky.setGodRays(preset.godRays);
    this.environment.setPreset({ hdri: preset.hdri, envIntensity: preset.envIntensity });

    this.renderer.setPixelRatio(this.clippedPixelRatio());
    this.renderer.setSize(this.width, this.height, false);
    if (this.post) this.post.setSize(this.width, this.height);

    // Schatten
    this.renderer.shadowMap.enabled = preset.shadows;
    this.keyLight.castShadow = preset.shadows;
    const shadow = this.keyLight.shadow;
    if (shadow.map) {
      shadow.map.dispose();
      shadow.map = null;
    }
    this.configureShadow(preset);
    this.lastShadowCenterX = Number.NaN;
    this.lastShadowCenterZ = Number.NaN;
    if (preset.shadows) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    // Bloom / Composer
    if (this.post) {
      this.post.dispose();
      this.post = null;
    }
    if (preset.bloom) {
      this.renderer.setPixelRatio(this.clippedPixelRatio());
      this.post = new PostProcessor(this.renderer, this.scene, this.camera, preset, this.width, this.height);
    }

    // VFX-Budget, Regen, Reflexionen, Kontaktschatten, Sichtweite & Nebel
    this.vfx.setBudget(preset.particleBudget);
    this.atmosphere.setEnabled(preset.atmosphere);
    this.wetReflections.setEnabled(preset.reflections);
    this.contactShadows.setEnabled(preset.contactShadows);
    this.applyRainIntensity();
    this.camera.far = preset.renderDistance;
    this.camera.updateProjectionMatrix();
    this.applyDayState(this.state);
    this.perfWarmup = 1.2;
    this.perfEmaSeconds = 0;
    this.resolutionTimer = 0;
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
    this.renderer.info.reset();
    this.trackFrameTime();

    this.applyRainIntensity();
    // Blitz-Aufheller läuft auch im Render-Takt weiter (z. B. wenn die Simulation pausiert).
    if (this.lightningFlash > 0) {
      const flashStep = Math.min(Math.max(dt, 0), 0.1);
      this.lightningFlash = Math.max(0, this.lightningFlash - flashStep * 3.4 - flashStep * this.lightningFlash * 2.2);
      if (this.lightningFlash < 0.01) this.lightningFlash = 0;
      this.applyDayState(this.state);
    }
    this.sky.followCamera(this.camera);
    this.sky.setFlash(this.lightningFlash);
    this.sky.update(this.state, elapsedSeconds, this.weather.state.wind);
    this.rain.setWind(this.weather.state.wind);
    this.applyEnvironment();

    const vfxStep = Math.min(Math.max(dt, 0), 0.1);
    const viewportHeightPx = Math.max(1, Math.round(this.height * this.renderer.getPixelRatio()));
    this.vfx.update(vfxStep, this.camera, viewportHeightPx);
    this.rain.update(vfxStep, this.camera);
    const birdsDay = (1 - this.state.nightFactor) * (1 - this.weather.state.cloudiness * 0.85);
    this.atmosphere.update(vfxStep, elapsedSeconds, this.state.nightFactor, Math.max(0, birdsDay));
    this.wetReflections.update(
      this.camera,
      this.rain.wetnessLevel,
      this.state.nightFactor,
      elapsedSeconds,
    );

    // Morgen-Bodennebel: Stärke aus Uhrzeit (Morgen) + Wetternebel, geschaltet über das Preset.
    const seasonFogMul = SEASON_PROFILES[this.weather.state.season]?.morningFogMul ?? 1;
    const groundStrength = Math.min(
      1,
      ((morningFogAmount(this.state.timeHours) * seasonFogMul * (1 - this.weather.state.rain * 0.25) + this.weather.state.fog * 0.6) *
        this.currentPreset.groundFog),
    );
    this.fogTint.setRGB(
      Math.min(1, this.state.fogColor.r * 1.15 + 0.05),
      Math.min(1, this.state.fogColor.g * 1.12 + 0.05),
      Math.min(1, this.state.fogColor.b * 1.1 + 0.05),
    );
    this.groundFog.update(this.camera, elapsedSeconds, groundStrength, this.weather.state.wind, this.fogTint);

    if (this.post) {
      // Leichte Bewegungsunschärfe: nur bei hoher Kamerageschwindigkeit (Fahren/Fliegen).
      this.updateMotionBlur(dt);
      this.post.render(vfxStep, elapsedSeconds);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.hasPrevCam = true;
    this.prevCamPos.copy(this.camera.position);
  }

  /** Bildschirm-Geschwindigkeit der Kamera für die Bewegungsunschärfe (0 = aus). */
  private updateMotionBlur(dt: number): void {
    const post = this.post;
    if (!post) return;
    let vx = 0;
    let vy = 0;
    let strength = 0;
    if (
      this.motionBlurEnabled &&
      this.currentPreset.motionBlur &&
      this.hasPrevCam &&
      dt > 0.0005 &&
      dt < 0.2
    ) {
      this.camDelta.copy(this.camera.position).sub(this.prevCamPos);
      const dist = this.camDelta.length();
      const speed = dist / dt;
      // Teleport/Schnitt (großer Sprung) nicht verwischen; erst ab ~16 m/s, voll ab ~48 m/s.
      if (dist < 30 && speed > 14) {
        this.camQuatInv.copy(this.camera.quaternion).invert();
        this.camDelta.applyQuaternion(this.camQuatInv);
        const halfFov = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
        const ref = 10;
        const tan = Math.tan(halfFov);
        // Bildschirmverschiebung eines Punkts in 10 m Entfernung, in UV-Einheiten (0..1).
        vx = (this.camDelta.x / (ref * tan * Math.max(0.1, this.camera.aspect))) * 0.5;
        vy = (this.camDelta.y / (ref * tan)) * 0.5;
        const speedFactor = THREE.MathUtils.smoothstep(speed, 16, 48);
        strength = speedFactor * this.currentPreset.motionBlurStrength;
        // Zu große Einzel-Schritte begrenzen (Ruckler/Netzwerk-Sprünge).
        const mag = Math.hypot(vx, vy);
        if (mag > 0.05) {
          vx = (vx / mag) * 0.05;
          vy = (vy / mag) * 0.05;
        }
      }
    }
    post.setMotionBlur(vx, vy, strength, this.motionBlurEnabled);
  }

  /**
   * Zeichnet eine eigene kleine Szene (z. B. Innenraum eines Gebäudes) mit derselben Kamera.
   * Die Stadt, Partikel, Regen und Post-Processing werden dabei nicht gerendert.
   */
  renderInterior(scene: THREE.Scene, _dt: number, _elapsedSeconds: number): void {
    if (this.disposed) return;
    this.renderer.info.reset();
    this.trackFrameTime();
    this.hasPrevCam = false;
    this.renderer.render(scene, this.camera);
  }

  /**
   * Misst die echte Frame-Zeit und skaliert die Render-Auflösung dynamisch
   * zwischen `minResolutionScale` und 1.0. Das gewählte Preset bleibt unverändert.
   */
  private trackFrameTime(): void {
    if (!this.adaptiveResolution) return;
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (this.lastFrameClock > 0) {
      const frameSeconds = (now - this.lastFrameClock) / 1000;
      // Sehr lange Frames (Tab-Wechsel, Haltezeit) nicht mitzählen.
      if (frameSeconds > 0.002 && frameSeconds < 1.5) {
        if (this.perfWarmup > 0) {
          this.perfWarmup -= frameSeconds;
        } else {
          this.perfEmaSeconds = this.perfEmaSeconds === 0 ? frameSeconds : this.perfEmaSeconds * 0.9 + frameSeconds * 0.1;
          this.resolutionTimer += frameSeconds;
          if (this.resolutionTimer >= RESOLUTION_ADJUST_INTERVAL) {
            this.resolutionTimer = 0;
            this.adjustResolution();
          }
        }
      }
    }
    this.lastFrameClock = now;
  }

  private adjustResolution(): void {
    const preset = this.currentPreset;
    const targetMs = preset.maxFps > 0 ? 1000 / preset.maxFps : 16.7;
    const frameMs = this.perfEmaSeconds * 1000;
    let next = this.resolutionScale;
    if (frameMs > targetMs * 1.18) next -= 0.08;
    else if (frameMs < targetMs * 0.85) next += 0.05;
    next = Math.max(preset.minResolutionScale, Math.min(1, next));
    if (Math.abs(next - this.resolutionScale) >= 0.02) {
      this.resolutionScale = next;
      this.applyResolution();
    }
  }

  private applyResolution(): void {
    if (this.disposed) return;
    this.renderer.setPixelRatio(this.clippedPixelRatio());
    this.renderer.setSize(this.width, this.height, false);
    this.post?.setSize(this.width, this.height);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.post?.dispose();
    this.post = null;
    this.vfx.dispose();
    this.rain.dispose();
    this.atmosphere.dispose();
    this.nightLights.dispose();
    this.wetReflections.dispose();
    this.contactShadows.dispose();
    this.groundFog.dispose();
    this.environment.dispose();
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
    return Math.min(dpr, this.currentPreset.pixelRatioCap) * this.resolutionScale;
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
    shadow.camera.far = Math.max(460, camSize * 5.6);
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.00035;
    shadow.normalBias = Math.max(0.02, 0.09 / Math.max(1, preset.shadowMapSize / 1024));
    // Weichere Schattenkanten (PCF-Soft-Radius) je Stufe; Ultra hat die weichsten und weitesten Schatten.
    shadow.radius = preset.shadowSoftness > 0 ? preset.shadowSoftness : 2;
  }

  /** Umgebungskarte nach Tageszeit und Wetter anwenden (Tag/Sonnenuntergang/Nacht/Regen). */
  private applyEnvironment(): void {
    this.environment.applyTo(this.scene, this.state.nightFactor, this.weather.state.gloom, {
      sunAltitude: this.state.sunAltitude,
      rain: this.weather.state.rain,
    });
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
    const flash = this.lightningFlash;
    this.keyLight.color.setRGB(
      Math.min(1, state.keyColor.r + flash * 0.35),
      Math.min(1, state.keyColor.g + flash * 0.38),
      Math.min(1, state.keyColor.b + flash * 0.45),
    );
    this.keyLight.intensity = state.keyIntensity + flash * 5.2;
    this.hemisphereLight.intensity = state.hemisphereIntensity + flash * 1.6;
    this.renderer.toneMappingExposure = (state.exposure + flash * 0.42) * this.brightness;
    this.updateShadowFollow(this.shadowFocus);
  }

  private readCanvasSize(canvas: HTMLCanvasElement): { width: number; height: number } {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width || canvas.clientWidth || window.innerWidth || 1280));
    const height = Math.max(1, Math.floor(rect.height || canvas.clientHeight || window.innerHeight || 720));
    return { width, height };
  }
}
