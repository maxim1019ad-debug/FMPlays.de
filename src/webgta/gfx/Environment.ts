import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { evaluateDayCycle, type DayCycleState } from './dayCycle';
import {
  ENVIRONMENT_KINDS,
  environmentHdriUrl,
  environmentIntensity,
  environmentSwitchDip,
  lowEnvironmentColor,
  selectEnvironment,
  type EnvironmentKind,
} from './environmentSelect';
import { SkyDome } from './SkyDome';

interface EnvSlot {
  target: THREE.WebGLRenderTarget;
  /** true = echtes HDRI geladen, false = prozeduraler Sky-Fallback. */
  hdri: boolean;
}

export interface EnvironmentApplyOptions {
  sunAltitude?: number;
  rain?: number;
}

/**
 * Umgebungskarte für Reflexionen (Autolack, Glas, Schaufenster, Wasser, nasse Straßen).
 * Lädt bis zu vier CC0-HDRIs von Poly Haven (Tag, Sonnenuntergang, Nacht, Regen/Bewölkt)
 * über RGBELoader und backt sie einmalig per PMREMGenerator.
 * Fehlt eine HDRI, ersetzt sie sauber ein PMREM-Bake des prozeduralen Sky-Domes.
 * Auf Stufe Niedrig (`hdri: false`) wird keine HDRI geladen: dort gilt eine einfache,
 * tageszeitabhängige Environment-Farbe (1×1-Textur).
 */
export class EnvironmentMap {
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly slots: Partial<Record<EnvironmentKind, EnvSlot>> = {};
  private loading: Promise<void> | null = null;
  private disposed = false;
  private useHdri: boolean;
  private presetScale = 1;
  private activeKey = '';
  private appliedIntensity = -1;
  private lastNightFactor = -1;
  private lastKind: EnvironmentKind | null = null;
  private lowTexture: THREE.DataTexture | null = null;
  private pendingLoad = false;

  constructor(renderer: THREE.WebGLRenderer, options: { hdri?: boolean } = {}) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.useHdri = options.hdri ?? true;
  }

  /** true, sobald mindestens eine Umgebung (HDRI oder Fallback) bereitsteht. */
  get isReady(): boolean {
    return ENVIRONMENT_KINDS.some((kind) => this.slots[kind] !== undefined) || (!this.useHdri && this.lowTexture !== null);
  }

  /** true, wenn alle vier Karten echte HDRIs sind. */
  get hasHdri(): boolean {
    return ENVIRONMENT_KINDS.every((kind) => this.slots[kind]?.hdri === true);
  }

  /** Aktuell verwendete Karte (null = Niedrig ohne HDRI). */
  get activeKind(): EnvironmentKind | null {
    return this.lastKind;
  }

  get usesHdri(): boolean {
    return this.useHdri;
  }

  /**
   * Lädt die vier HDRIs parallel. Ein Fehler pro Datei führt nur für diese Karte
   * zum prozeduralen Fallback. Mehrfache Aufrufe teilen sich denselben Ladevorgang.
   * Auf Niedrig wird nur die 1×1-Ersatzfarbe angelegt (keine HDRI, kein PMREM-Bake).
   */
  load(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.loading) return this.loading;
    if (!this.useHdri) {
      this.ensureLowTexture();
      this.resetApplied();
      return Promise.resolve();
    }
    this.pendingLoad = false;
    const loader = new RGBELoader();
    const base = import.meta.env.BASE_URL;
    // Reihenfolge für den Start: Sonnenuntergang zuerst (Startzeit 17,5 Uhr), damit die
    // erste Umgebung schnell bereitsteht. Die übrigen drei Karten laufen danach parallel.
    const priority: EnvironmentKind = 'sunset';
    const rest = ENVIRONMENT_KINDS.filter((kind) => kind !== priority);
    this.loading = (async () => {
      const first = await this.bakeEquirectangular(loader, environmentHdriUrl(priority, base));
      if (this.disposed) {
        first?.target.dispose();
        return;
      }
      this.slots[priority]?.target.dispose();
      this.slots[priority] = first ?? this.bakeProcedural(fallbackState(priority));
      this.resetApplied();
      const results = await Promise.all(
        rest.map(async (kind) => ({ kind, slot: await this.bakeEquirectangular(loader, environmentHdriUrl(kind, base)) })),
      );
      if (this.disposed) {
        for (const { slot } of results) slot?.target.dispose();
        return;
      }
      for (const { kind, slot } of results) {
        this.slots[kind]?.target.dispose();
        this.slots[kind] = slot ?? this.bakeProcedural(fallbackState(kind));
      }
      this.resetApplied();
    })().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private resetApplied(): void {
    this.activeKey = '';
    this.appliedIntensity = -1;
  }

  private ensureLowTexture(): THREE.DataTexture {
    if (!this.lowTexture) {
      const data = new Uint8Array([150, 184, 240, 255]);
      const texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
      texture.mapping = THREE.EquirectangularReflectionMapping;
      texture.colorSpace = THREE.LinearSRGBColorSpace;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      this.lowTexture = texture;
    }
    return this.lowTexture;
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
   * Grafikstufe wechseln: HDRI an/aus (Niedrig ↔ höher) und Reflexionsstärke setzen.
   * Beim Wechsel auf eine Stufe mit HDRI werden die Karten nachgeladen, falls noch nicht da.
   */
  setPreset(options: { hdri: boolean; envIntensity: number }): void {
    if (this.disposed) return;
    this.presetScale = Math.max(0.2, Math.min(2, options.envIntensity));
    const nextHdri = options.hdri;
    if (nextHdri !== this.useHdri) {
      this.useHdri = nextHdri;
      this.resetApplied();
      if (this.useHdri) {
        if (!this.pendingLoad && ENVIRONMENT_KINDS.some((kind) => !this.slots[kind])) {
          this.pendingLoad = true;
          void this.load();
        }
      } else {
        this.ensureLowTexture();
      }
    }
    // Intensität im nächsten applyTo neu setzen (Preset-Skalierung).
    this.appliedIntensity = -1;
  }

  /**
   * Wählt die Umgebungskarte nach Tageszeit und Wetter und setzt sie auf die Szene.
   * - Niedrig: einfache Environment-Farbe (1×1-Textur), kein HDRI.
   * - Sonst: Tag / Sonnenuntergang / Nacht / Regen-Bewölkt aus `selectEnvironment`.
   * Um die Umschaltpunkte wird die Intensität weich abgesenkt (kein harter Sprung).
   * Gibt true zurück, wenn sich die Umgebung geändert hat.
   */
  applyTo(scene: THREE.Scene, nightFactor: number, gloom = 0, options: EnvironmentApplyOptions = {}): boolean {
    if (this.disposed || !this.isReady) return false;
    const nf = THREE.MathUtils.clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);
    const sunAltitude = options.sunAltitude;
    const rain = THREE.MathUtils.clamp(options.rain ?? 0, 0, 1);
    const kind = selectEnvironment({ nightFactor: nf, sunAltitude, gloom, hdri: this.useHdri });
    this.lastNightFactor = nightFactor;

    if (kind === null) {
      // Niedrig: einfache Environment-Farbe statt HDRI.
      const color = lowEnvironmentColor(nf, sunAltitude, gloom);
      const texture = this.ensureLowTexture();
      const data = texture.image.data as Uint8Array;
      data[0] = Math.round(color.r * 255);
      data[1] = Math.round(color.g * 255);
      data[2] = Math.round(color.b * 255);
      data[3] = 255;
      texture.needsUpdate = true;
      const intensity = environmentIntensity(null, nf, gloom) * this.presetScale;
      const key = 'low';
      const changed = this.activeKey !== key || Math.abs(intensity - this.appliedIntensity) > 0.004;
      this.lastKind = null;
      if (changed) {
        this.activeKey = key;
        this.appliedIntensity = intensity;
        if (scene.environment !== texture) scene.environment = texture;
        scene.environmentIntensity = intensity;
      }
      return changed;
    }

    const slot = this.slots[kind];
    if (!slot) {
      // Karte noch nicht geladen (z. B. direkt nach Hochschalten von Niedrig): alten Zustand lassen.
      return false;
    }
    const base = environmentIntensity(kind, nf, gloom);
    const dip = environmentSwitchDip(nf, sunAltitude, gloom);
    // Regen dämpft zusätzlich ein wenig, Sonnenuntergang bleibt warm und kräftig.
    const intensity = base * dip * (1 - rain * 0.08) * this.presetScale;
    const key = `${kind}`;
    const changed = this.activeKey !== key || Math.abs(intensity - this.appliedIntensity) > 0.004;
    this.lastKind = kind;
    if (changed) {
      this.activeKey = key;
      this.appliedIntensity = intensity;
      if (scene.environment !== slot.target.texture) scene.environment = slot.target.texture;
      scene.environmentIntensity = intensity;
    }
    return changed;
  }

  get nightFactor(): number {
    return this.lastNightFactor;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const kind of ENVIRONMENT_KINDS) {
      this.slots[kind]?.target.dispose();
      delete this.slots[kind];
    }
    this.lowTexture?.dispose();
    this.lowTexture = null;
    this.activeKey = '';
    this.pmrem.dispose();
  }
}

function fallbackState(kind: EnvironmentKind): DayCycleState {
  switch (kind) {
    case 'night':
      return evaluateDayCycle(0);
    case 'sunset':
      return evaluateDayCycle(17.5);
    case 'overcast':
      return evaluateDayCycle(11);
    case 'day':
    default:
      return evaluateDayCycle(12.5);
  }
}
