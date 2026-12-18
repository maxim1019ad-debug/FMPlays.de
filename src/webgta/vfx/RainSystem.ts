import * as THREE from 'three';
import { mulberry32 } from '../gfx/noise';

const RAIN_COUNT = 700;
const RAIN_AREA = 46;
const RAIN_HEIGHT = 24;
const RAIN_Y_MIN = 6;

interface RegisteredSurface {
  material: THREE.MeshStandardMaterial;
  dryRoughness: number;
  dryEnvIntensity: number;
}

/**
 * Leichtes Regen-System: ein LineSegments-Pool (1 Draw Call) mit fallenden Regentropfen
 * rund um die Kamera. Über `setIntensity` (0..1) wird der Regen ein-/ausgeblendet.
 * Gleichzeitig steuert der Regen die Nässe registrierter Straßen-Materialien
 * (`registerSurface`): nasse Oberflächen werden glatter und reflektieren die HDRI-Umgebung stärker.
 */
export class RainSystem {
  readonly object: THREE.LineSegments;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.LineBasicMaterial;
  private readonly positions: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly z: Float32Array;
  private readonly speed: Float32Array;
  private readonly length: Float32Array;
  private readonly rng = mulberry32(0x7a1f);
  private readonly surfaces: RegisteredSurface[] = [];
  private targetIntensity = 0;
  private intensity = 0;
  private wetness = 0;
  private disposed = false;

  constructor() {
    this.positions = new Float32Array(RAIN_COUNT * 6);
    this.x = new Float32Array(RAIN_COUNT);
    this.y = new Float32Array(RAIN_COUNT);
    this.z = new Float32Array(RAIN_COUNT);
    this.speed = new Float32Array(RAIN_COUNT);
    this.length = new Float32Array(RAIN_COUNT);
    for (let i = 0; i < RAIN_COUNT; i += 1) {
      this.x[i] = (this.rng() - 0.5) * RAIN_AREA;
      this.y[i] = this.rng() * RAIN_HEIGHT - RAIN_Y_MIN;
      this.z[i] = (this.rng() - 0.5) * RAIN_AREA;
      this.speed[i] = 18 + this.rng() * 10;
      this.length[i] = 0.45 + this.rng() * 0.55;
    }
    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setDrawRange(0, 0);
    this.material = new THREE.LineBasicMaterial({
      color: new THREE.Color(0.62, 0.72, 0.9),
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      toneMapped: true,
      fog: true,
    });
    this.object = new THREE.LineSegments(this.geometry, this.material);
    this.object.name = 'VfxRain';
    this.object.frustumCulled = false;
    this.object.renderOrder = 20;
  }

  /** Ziel-Regenstärke 0..1 (wird weich über ~1,5 s erreicht). */
  setIntensity(value: number): void {
    this.targetIntensity = THREE.MathUtils.clamp(value, 0, 1);
  }

  get currentIntensity(): number {
    return this.intensity;
  }

  /** Aktuelle Nässe der Straße 0..1 (für Gameplay/Reifenhaftung lesbar). */
  get wetnessLevel(): number {
    return this.wetness;
  }

  /** Registriert ein Straßen-/Bodenmaterial, das bei Regen glänzend nass wird. */
  registerSurface(material: THREE.MeshStandardMaterial): void {
    if (this.surfaces.some((entry) => entry.material === material)) return;
    this.surfaces.push({
      material,
      dryRoughness: material.roughness,
      dryEnvIntensity: material.envMapIntensity,
    });
  }

  unregisterSurface(material: THREE.MeshStandardMaterial): void {
    const index = this.surfaces.findIndex((entry) => entry.material === material);
    if (index >= 0) {
      this.restoreSurface(this.surfaces[index]!);
      this.surfaces.splice(index, 1);
    }
  }

  private restoreSurface(entry: RegisteredSurface): void {
    entry.material.roughness = entry.dryRoughness;
    entry.material.envMapIntensity = entry.dryEnvIntensity;
  }

  update(dt: number, camera: THREE.Camera): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.1);

    // Intensität weich nachführen.
    const blend = Math.min(1, step * 0.9);
    this.intensity += (this.targetIntensity - this.intensity) * blend;
    if (Math.abs(this.targetIntensity - this.intensity) < 0.002) this.intensity = this.targetIntensity;
    this.wetness += (this.intensity - this.wetness) * Math.min(1, step * 0.35);
    if (Math.abs(this.intensity - this.wetness) < 0.002) this.wetness = this.intensity;

    // Nässe auf registrierte Materialien anwenden.
    if (this.surfaces.length > 0) {
      const wet = this.wetness;
      for (const entry of this.surfaces) {
        entry.material.roughness = entry.dryRoughness * (1 - 0.58 * wet);
        entry.material.envMapIntensity = entry.dryEnvIntensity * (1 + 1.05 * wet);
      }
    }

    const visible = Math.round(RAIN_COUNT * this.intensity);
    this.object.visible = visible > 0;
    if (visible === 0) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    this.object.position.set(camera.position.x, camera.position.y, camera.position.z);
    this.material.opacity = 0.2 + 0.2 * this.intensity;

    const half = RAIN_AREA / 2;
    for (let i = 0; i < visible; i += 1) {
      let y = this.y[i]! - this.speed[i]! * step;
      if (y < -RAIN_Y_MIN) {
        y += RAIN_HEIGHT;
        this.x[i] = (this.rng() - 0.5) * RAIN_AREA;
        this.z[i] = (this.rng() - 0.5) * RAIN_AREA;
      }
      this.y[i] = y;
      const len = this.length[i]!;
      const p6 = i * 6;
      // Lokale Koordinaten relativ zur Kamera (Objekt sitzt auf der Kamera).
      this.positions[p6] = this.x[i]!;
      this.positions[p6 + 1] = y;
      this.positions[p6 + 2] = this.z[i]!;
      this.positions[p6 + 3] = this.x[i]! + 0.14 * len;
      this.positions[p6 + 4] = y + len;
      this.positions[p6 + 5] = this.z[i]! + 0.04 * len;
      if (this.x[i]! > half) this.x[i] = -half;
    }
    this.posAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, visible * 2);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.surfaces) this.restoreSurface(entry);
    this.surfaces.length = 0;
    this.geometry.dispose();
    this.material.dispose();
  }
}
