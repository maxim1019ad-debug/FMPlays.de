import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { evaluateDayCycle, type DayCycleState } from './dayCycle';
import { lerp } from './noise';
import { SkyDome } from './SkyDome';

/** HDRI-Dateien (Poly Haven, CC0) unter public/assets/webgta/hdri/. */
const HDRI_URLS = {
  day: `${import.meta.env.BASE_URL}assets/webgta/hdri/sky_day_1k.hdr`,
  night: `${import.meta.env.BASE_URL}assets/webgta/hdri/sky_night_1k.hdr`,
};

interface EnvSlot {
  target: THREE.WebGLRenderTarget;
  /** true = echtes HDRI geladen, false = prozeduraler Sky-Fallback. */
  hdri: boolean;
}

/**
 * Umgebungskarte für Reflexionen (Autolack, Glas, nasse Straße).
 * Lädt Tag- und Nacht-HDRI über RGBELoader und backt sie per PMREMGenerator.
 * Fehlt eine HDRI, wird sie sauber durch einen PMREM-Bake des prozeduralen Sky-Domes ersetzt.
 */
export class EnvironmentMap {
  private readonly pmrem: THREE.PMREMGenerator;
  private day: EnvSlot | null = null;
  private night: EnvSlot | null = null;
  private loading: Promise<void> | null = null;
  private disposed = false;
  private activeSlot: EnvSlot | null = null;
  private appliedIntensity = -1;
  private lastNightFactor = -1;
  private readonly useHdri: boolean;

  constructor(renderer: THREE.WebGLRenderer, options: { hdri?: boolean } = {}) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.useHdri = options.hdri ?? true;
  }

  /** true, sobald mindestens eine Umgebung (HDRI oder Fallback) bereitsteht. */
  get isReady(): boolean {
    return this.day !== null || this.night !== null;
  }

  /** true, wenn beide Karten echte HDRIs sind. */
  get hasHdri(): boolean {
    return this.day?.hdri === true && this.night?.hdri === true;
  }

  /**
   * Lädt beide HDRIs parallel. Ein Fehler pro Datei führt nur für diese Tageszeit
   * zum prozeduralen Fallback. Mehrfache Aufrufe teilen sich denselben Ladevorgang.
   */
  load(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = (async () => {
      if (!this.useHdri) {
        // Low: keine 1k-HDRIs laden/baken – der prozedurale Sky-Dome reicht als Reflexionsquelle.
        this.day = this.bakeProcedural(evaluateDayCycle(12.5));
        this.night = this.bakeProcedural(evaluateDayCycle(0));
        this.lastNightFactor = -1;
        return;
      }
      const loader = new RGBELoader();
      const [dayResult, nightResult] = await Promise.allSettled([
        this.bakeEquirectangular(loader, HDRI_URLS.day),
        this.bakeEquirectangular(loader, HDRI_URLS.night),
      ]);
      if (this.disposed) {
        for (const result of [dayResult, nightResult]) {
          if (result.status === 'fulfilled' && result.value) result.value.target.dispose();
        }
        return;
      }
      this.day =
        dayResult.status === 'fulfilled' && dayResult.value
          ? dayResult.value
          : this.bakeProcedural(evaluateDayCycle(12.5));
      this.night =
        nightResult.status === 'fulfilled' && nightResult.value
          ? nightResult.value
          : this.bakeProcedural(evaluateDayCycle(0));
      this.lastNightFactor = -1;
    })();
    return this.loading;
  }

  private async bakeEquirectangular(loader: RGBELoader, url: string): Promise<EnvSlot | null> {
    try {
      const texture = await loader.loadAsync(url);
      try {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        const target = this.pmrem.fromEquirectangular(texture);
        return { target, hdri: true };
      } finally {
        texture.dispose();
      }
    } catch (error) {
      console.warn(`[WebGTA] HDRI nicht ladbar (${url}), nutze Sky-Fallback:`, error);
      return null;
    }
  }

  /** Prozeduraler Fallback: Sky-Dome in eine PMREM-Karte backen. */
  private bakeProcedural(state: DayCycleState): EnvSlot {
    const envScene = new THREE.Scene();
    const sky = new SkyDome();
    sky.update(state, 0);
    envScene.add(sky.mesh);
    const target = this.pmrem.fromScene(envScene, 0.04);
    sky.dispose();
    return { target, hdri: false };
  }

  /**
   * Wählt Tag-/Nacht-Umgebung nach Nachtfaktor und setzt sie auf die Szene.
   * Um den Umschaltpunkt (Dämmerung) wird die Intensität weich abgesenkt, damit der
   * Wechsel der Karte nicht als harter Reflexionssprung sichtbar ist. Bewölkung/Regen
   * (`gloom` 0..1) dämpft die Umgebungsreflexion zusätzlich.
   * Gibt true zurück, wenn sich die Umgebung geändert hat.
   */
  applyTo(scene: THREE.Scene, nightFactor: number, gloom = 0): boolean {
    if (this.disposed || !this.isReady) return false;
    const nf = THREE.MathUtils.clamp(nightFactor, 0, 1);
    const useNight = nf > 0.5;
    const slot = (useNight ? this.night : this.day) ?? this.day ?? this.night;
    if (!slot) return false;
    // Nachts etwas schwächer, damit Neon und Scheinwerfer dominieren.
    const base = lerp(0.95, 0.5, nf);
    // Weicher Dip genau am Kartenwechsel (0.5): Reflexionen blenden kurz aus/ein.
    const switchDip = 1 - 0.55 * Math.exp(-(((nf - 0.5) / 0.11) ** 2));
    const weatherDim = 1 - THREE.MathUtils.clamp(gloom, 0, 1) * 0.38;
    const intensity = base * switchDip * weatherDim;
    const changed = this.activeSlot !== slot || Math.abs(intensity - this.appliedIntensity) > 0.004;
    if (changed) {
      this.activeSlot = slot;
      this.appliedIntensity = intensity;
      scene.environment = slot.target.texture;
      scene.environmentIntensity = intensity;
    }
    this.lastNightFactor = nightFactor;
    return changed;
  }

  get nightFactor(): number {
    return this.lastNightFactor;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.day?.target.dispose();
    this.night?.target.dispose();
    this.day = null;
    this.night = null;
    this.activeSlot = null;
    this.pmrem.dispose();
  }
}
