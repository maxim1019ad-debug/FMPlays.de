import * as THREE from 'three';
import { mulberry32 } from '../gfx/noise';

const RAIN_COUNT = 700;
const RAIN_AREA = 46;
const RAIN_HEIGHT = 24;
const RAIN_Y_MIN = 6;
const RIPPLE_COUNT = 44;
const RIPPLE_AREA = 30;
const SNOW_COUNT = 420;
const SNOW_AREA = 46;
const SNOW_HEIGHT = 24;
const SNOW_Y_MIN = 6;
const LEAF_COUNT = 220;
const LEAF_AREA = 44;
const LEAF_HEIGHT = 14;
const LEAF_Y_MIN = 3;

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
  private wind = 0.2;
  private disposed = false;

  // Regen-Ringe auf Straße und Wasser (1 InstancedMesh, Additive).
  private readonly rippleMesh: THREE.InstancedMesh;
  private readonly rippleGeometry: THREE.PlaneGeometry;
  private readonly rippleMaterial: THREE.MeshBasicMaterial;
  private readonly rippleTexture: THREE.CanvasTexture;
  private readonly rippleAge = new Float32Array(RIPPLE_COUNT).fill(1);
  private readonly rippleLife = new Float32Array(RIPPLE_COUNT).fill(1);
  private readonly rippleX = new Float32Array(RIPPLE_COUNT);
  private readonly rippleZ = new Float32Array(RIPPLE_COUNT);
  private readonly rippleMax = new Float32Array(RIPPLE_COUNT);
  private readonly rippleMatrix = new THREE.Matrix4();
  private readonly rippleColor = new THREE.Color();
  private waterlineZ = Number.POSITIVE_INFINITY;
  private waterY = -0.32;

  // Schnee: EIN Points-Pool (1 Draw Call), fällt langsam und taumelt seitlich.
  private readonly snowGeometry: THREE.BufferGeometry;
  private readonly snowMaterial: THREE.PointsMaterial;
  private readonly snowPoints: THREE.Points;
  private readonly snowPositions: Float32Array;
  private readonly snowAttr: THREE.BufferAttribute;
  private readonly snowX: Float32Array;
  private readonly snowY: Float32Array;
  private readonly snowZ: Float32Array;
  private readonly snowSpeed: Float32Array;
  private readonly snowPhase: Float32Array;
  private snowTarget = 0;
  private snowLevel = 0;

  // Herbstlaub: EIN Points-Pool (1 Draw Call), weht seitlich über die Straße (nur Mittel+).
  private readonly leafGeometry: THREE.BufferGeometry;
  private readonly leafMaterial: THREE.PointsMaterial;
  private readonly leafPoints: THREE.Points;
  private readonly leafPositions: Float32Array;
  private readonly leafColors: Float32Array;
  private readonly leafAttr: THREE.BufferAttribute;
  private readonly leafX: Float32Array;
  private readonly leafY: Float32Array;
  private readonly leafZ: Float32Array;
  private readonly leafSpeed: Float32Array;
  private readonly leafPhase: Float32Array;
  private leafTarget = 0;
  private leafLevel = 0;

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
      color: new THREE.Color(0.5, 0.6, 0.8),
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      toneMapped: true,
      fog: true,
    });
    this.object = new THREE.LineSegments(this.geometry, this.material);
    this.object.name = 'VfxRain';
    this.object.frustumCulled = false;
    this.object.renderOrder = 20;

    // Regen-Ringe (Pfützen/Wasser): kleine aufpoppende Kreise auf dem Boden.
    this.rippleGeometry = new THREE.PlaneGeometry(1, 1);
    this.rippleGeometry.rotateX(-Math.PI / 2);
    this.rippleTexture = createRippleTexture();
    this.rippleMaterial = new THREE.MeshBasicMaterial({
      map: this.rippleTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: true,
    });
    this.rippleMesh = new THREE.InstancedMesh(this.rippleGeometry, this.rippleMaterial, RIPPLE_COUNT);
    this.rippleMesh.name = 'VfxRainRipples';
    this.rippleMesh.frustumCulled = false;
    this.rippleMesh.renderOrder = 4;
    this.rippleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < RIPPLE_COUNT; i += 1) {
      this.rippleMesh.setMatrixAt(i, hidden);
      this.rippleMesh.setColorAt(i, this.rippleColor.setRGB(0, 0, 0));
    }
    this.rippleMesh.instanceMatrix.needsUpdate = true;
    if (this.rippleMesh.instanceColor) this.rippleMesh.instanceColor.needsUpdate = true;
    this.object.add(this.rippleMesh);
    this.rippleMesh.visible = false;

    // Schnee-Pool (1 Points-Objekt, günstig).
    this.snowPositions = new Float32Array(SNOW_COUNT * 3);
    this.snowX = new Float32Array(SNOW_COUNT);
    this.snowY = new Float32Array(SNOW_COUNT);
    this.snowZ = new Float32Array(SNOW_COUNT);
    this.snowSpeed = new Float32Array(SNOW_COUNT);
    this.snowPhase = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i += 1) {
      this.snowX[i] = (this.rng() - 0.5) * SNOW_AREA;
      this.snowY[i] = this.rng() * SNOW_HEIGHT - SNOW_Y_MIN;
      this.snowZ[i] = (this.rng() - 0.5) * SNOW_AREA;
      this.snowSpeed[i] = 1.4 + this.rng() * 1.6;
      this.snowPhase[i] = this.rng() * Math.PI * 2;
    }
    this.snowGeometry = new THREE.BufferGeometry();
    this.snowAttr = new THREE.BufferAttribute(this.snowPositions, 3).setUsage(THREE.DynamicDrawUsage);
    this.snowGeometry.setAttribute('position', this.snowAttr);
    this.snowGeometry.setDrawRange(0, 0);
    this.snowMaterial = new THREE.PointsMaterial({
      color: new THREE.Color(0.92, 0.95, 1),
      size: 0.16,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: true,
      fog: true,
    });
    this.snowPoints = new THREE.Points(this.snowGeometry, this.snowMaterial);
    this.snowPoints.name = 'VfxSnow';
    this.snowPoints.frustumCulled = false;
    this.snowPoints.renderOrder = 19;
    this.snowPoints.visible = false;
    this.snowPoints.position.copy(this.object.position);
    this.object.add(this.snowPoints);

    // Herbstlaub-Pool (gelb/orange/rot).
    this.leafPositions = new Float32Array(LEAF_COUNT * 3);
    this.leafColors = new Float32Array(LEAF_COUNT * 3);
    this.leafX = new Float32Array(LEAF_COUNT);
    this.leafY = new Float32Array(LEAF_COUNT);
    this.leafZ = new Float32Array(LEAF_COUNT);
    this.leafSpeed = new Float32Array(LEAF_COUNT);
    this.leafPhase = new Float32Array(LEAF_COUNT);
    const leafPalette: ReadonlyArray<readonly [number, number, number]> = [
      [0.95, 0.7, 0.12],
      [0.9, 0.42, 0.08],
      [0.74, 0.16, 0.08],
    ];
    for (let i = 0; i < LEAF_COUNT; i += 1) {
      this.leafX[i] = (this.rng() - 0.5) * LEAF_AREA;
      this.leafY[i] = this.rng() * LEAF_HEIGHT - LEAF_Y_MIN;
      this.leafZ[i] = (this.rng() - 0.5) * LEAF_AREA;
      this.leafSpeed[i] = 2.2 + this.rng() * 2.4;
      this.leafPhase[i] = this.rng() * Math.PI * 2;
      const col = leafPalette[i % leafPalette.length]!;
      this.leafColors[i * 3] = col[0];
      this.leafColors[i * 3 + 1] = col[1];
      this.leafColors[i * 3 + 2] = col[2];
    }
    this.leafGeometry = new THREE.BufferGeometry();
    this.leafAttr = new THREE.BufferAttribute(this.leafPositions, 3).setUsage(THREE.DynamicDrawUsage);
    this.leafGeometry.setAttribute('position', this.leafAttr);
    this.leafGeometry.setAttribute('color', new THREE.BufferAttribute(this.leafColors, 3));
    this.leafGeometry.setDrawRange(0, 0);
    this.leafMaterial = new THREE.PointsMaterial({
      size: 0.24,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      toneMapped: true,
      fog: true,
    });
    this.leafPoints = new THREE.Points(this.leafGeometry, this.leafMaterial);
    this.leafPoints.name = 'VfxLeaves';
    this.leafPoints.frustumCulled = false;
    this.leafPoints.renderOrder = 18;
    this.leafPoints.visible = false;
    this.object.add(this.leafPoints);
  }

  /** Ziel-Blätterflug 0..1 (Herbst, weich). */
  setLeaves(value: number): void {
    this.leafTarget = THREE.MathUtils.clamp(Number.isFinite(value) ? value : 0, 0, 1);
  }

  get leafIntensity(): number {
    return this.leafLevel;
  }

  /** Ziel-Schneestärke 0..1 (weich über ~1,5 s). */
  setSnow(value: number): void {
    this.snowTarget = THREE.MathUtils.clamp(Number.isFinite(value) ? value : 0, 0, 1);
  }

  get snowIntensity(): number {
    return this.snowLevel;
  }

  /** Setzt die Wasserlinie, damit Ringe auf dem Wasser die richtige Höhe bekommen. */
  setWaterSurface(z: number, y: number): void {
    this.waterlineZ = z;
    this.waterY = y;
  }

  /** Ziel-Regenstärke 0..1 (wird weich über ~1,5 s erreicht). */
  setIntensity(value: number): void {
    this.targetIntensity = THREE.MathUtils.clamp(value, 0, 1);
  }

  /** Windstärke 0..1: kippt die Regentropfen leicht schräg (Böen). */
  setWind(wind: number): void {
    this.wind = THREE.MathUtils.clamp(Number.isFinite(wind) ? wind : 0.2, 0, 1);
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

    const snowBlend = Math.min(1, step * 0.9);
    this.snowLevel += (this.snowTarget - this.snowLevel) * snowBlend;
    if (Math.abs(this.snowTarget - this.snowLevel) < 0.002) this.snowLevel = this.snowTarget;
    this.updateSnow(step, camera);
    this.leafLevel += (this.leafTarget - this.leafLevel) * snowBlend;
    if (Math.abs(this.leafTarget - this.leafLevel) < 0.002) this.leafLevel = this.leafTarget;
    this.updateLeaves(step, camera);
    this.updateRipples(step, camera);

    const visible = Math.round(RAIN_COUNT * this.intensity);
    this.object.visible = visible > 0;
    if (visible === 0) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    this.object.position.set(camera.position.x, camera.position.y, camera.position.z);
    this.material.opacity = 0.09 + 0.11 * this.intensity;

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
      // Windböen: Tropfen driften seitlich und fallen leicht schräg.
      const gust = 0.6 + 0.4 * Math.sin(step * 1.7 + i * 0.37);
      const slant = (0.06 + this.wind * 0.42) * len * gust;
      this.x[i] = this.x[i]! + this.wind * step * 2.2 * gust;
      // Lokale Koordinaten relativ zur Kamera (Objekt sitzt auf der Kamera).
      this.positions[p6] = this.x[i]!;
      this.positions[p6 + 1] = y;
      this.positions[p6 + 2] = this.z[i]!;
      this.positions[p6 + 3] = this.x[i]! + slant;
      this.positions[p6 + 4] = y + len;
      this.positions[p6 + 5] = this.z[i]! + 0.04 * len;
      if (this.x[i]! > half) this.x[i] = -half;
      else if (this.x[i]! < -half) this.x[i] = half;
    }
    this.posAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, visible * 2);
  }

  private updateSnow(step: number, camera: THREE.Camera): void {
    const visible = Math.round(SNOW_COUNT * this.snowLevel);
    this.snowPoints.visible = visible > 0;
    if (visible === 0) {
      this.snowGeometry.setDrawRange(0, 0);
      return;
    }
    this.snowPoints.position.set(camera.position.x, camera.position.y, camera.position.z);
    this.snowMaterial.size = 0.13 + 0.05 * this.snowLevel;
    this.snowMaterial.opacity = 0.65 + 0.25 * this.snowLevel;
    const half = SNOW_AREA / 2;
    const t = this.snowPhase[0]! + performanceNowSeconds();
    for (let i = 0; i < visible; i += 1) {
      let y = this.snowY[i]! - this.snowSpeed[i]! * step;
      if (y < -SNOW_Y_MIN) {
        y += SNOW_HEIGHT;
        this.snowX[i] = (this.rng() - 0.5) * SNOW_AREA;
        this.snowZ[i] = (this.rng() - 0.5) * SNOW_AREA;
      }
      this.snowY[i] = y;
      const phase = this.snowPhase[i]!;
      const drift = Math.sin(t * 0.9 + phase) * 0.55 + this.wind * 1.1;
      let x = this.snowX[i]! + drift * step;
      if (x > half) x = -half;
      else if (x < -half) x = half;
      this.snowX[i] = x;
      const p3 = i * 3;
      this.snowPositions[p3] = x;
      this.snowPositions[p3 + 1] = y;
      this.snowPositions[p3 + 2] = this.snowZ[i]! + Math.cos(t * 0.7 + phase) * 0.3;
    }
    this.snowAttr.needsUpdate = true;
    this.snowGeometry.setDrawRange(0, visible);
  }

  private updateLeaves(step: number, camera: THREE.Camera): void {
    const visible = Math.round(LEAF_COUNT * this.leafLevel);
    this.leafPoints.visible = visible > 0;
    if (visible === 0) {
      this.leafGeometry.setDrawRange(0, 0);
      return;
    }
    this.leafPoints.position.set(camera.position.x, camera.position.y, camera.position.z);
    this.leafMaterial.size = 0.2 + 0.1 * this.leafLevel;
    const half = LEAF_AREA / 2;
    const t = performanceNowSeconds();
    const windPush = 1.6 + this.wind * 3.2;
    for (let i = 0; i < visible; i += 1) {
      const phase = this.leafPhase[i]!;
      let y = this.leafY[i]! - this.leafSpeed[i]! * 0.35 * step;
      if (y < -LEAF_Y_MIN) {
        y += LEAF_HEIGHT;
        this.leafX[i] = -half + this.rng() * LEAF_AREA;
        this.leafZ[i] = (this.rng() - 0.5) * LEAF_AREA;
      }
      this.leafY[i] = y;
      // Blätter wirbeln seitlich über die Straße (Böen + Auf und Ab).
      let x = this.leafX[i]! + windPush * step + Math.sin(t * 1.4 + phase) * 0.9 * step;
      if (x > half) x = -half;
      const z = this.leafZ[i]! + Math.cos(t * 0.9 + phase) * 0.8 * step;
      this.leafX[i] = x;
      const p3 = i * 3;
      this.leafPositions[p3] = x;
      this.leafPositions[p3 + 1] = y + Math.sin(t * 2.1 + phase) * 0.25;
      this.leafPositions[p3 + 2] = z;
    }
    this.leafAttr.needsUpdate = true;
    this.leafGeometry.setDrawRange(0, visible);
  }

  private updateRipples(step: number, camera: THREE.Camera): void {
    // Bei Schnee keine Regen-Ringe (Schnee ist kein Aufprall-Regen).
    const show = this.intensity > 0.04 && this.snowLevel < 0.5;
    this.rippleMesh.visible = show;
    if (!show) return;
    // Spawn: Rate skaliert mit Regenstärke, deterministisch über den RNG.
    const spawnRate = this.intensity * 26 * step;
    for (let i = 0; i < RIPPLE_COUNT; i += 1) {
      this.rippleAge[i] = this.rippleAge[i]! + step;
    }
    let toSpawn = spawnRate;
    while (toSpawn > 0) {
      if (this.rng() < toSpawn) this.spawnRipple(camera);
      toSpawn -= 1;
    }
    for (let i = 0; i < RIPPLE_COUNT; i += 1) {
      const age = this.rippleAge[i]!;
      const life = this.rippleLife[i]!;
      if (age >= life) {
        this.rippleMatrix.makeScale(0, 0, 0);
        this.rippleMesh.setMatrixAt(i, this.rippleMatrix);
        continue;
      }
      const t = age / life;
      const radius = 0.18 + t * this.rippleMax[i]!;
      const z = this.rippleZ[i]!;
      const y = z > this.waterlineZ - 1 ? this.waterY + 0.015 : 0.035;
      this.rippleMatrix.makeScale(radius * 2, 1, radius * 2);
      this.rippleMatrix.setPosition(this.rippleX[i]!, y, z);
      this.rippleMesh.setMatrixAt(i, this.rippleMatrix);
      const fade = Math.sin(Math.min(1, t) * Math.PI) * (1 - t * 0.4);
      const bright = fade * this.intensity * 0.65;
      this.rippleMesh.setColorAt(i, this.rippleColor.setRGB(bright * 0.75, bright * 0.85, bright * 1.05));
    }
    this.rippleMesh.instanceMatrix.needsUpdate = true;
    if (this.rippleMesh.instanceColor) this.rippleMesh.instanceColor.needsUpdate = true;
    void camera;
  }

  private spawnRipple(camera: THREE.Camera): void {
    // Ältesten Ring überschreiben.
    let slot = 0;
    let oldest = -1;
    for (let i = 0; i < RIPPLE_COUNT; i += 1) {
      const progress = this.rippleAge[i]! / Math.max(0.001, this.rippleLife[i]!);
      if (progress > oldest) {
        oldest = progress;
        slot = i;
      }
    }
    this.rippleX[slot] = camera.position.x + (this.rng() - 0.5) * RIPPLE_AREA;
    this.rippleZ[slot] = camera.position.z + (this.rng() - 0.5) * RIPPLE_AREA;
    this.rippleAge[slot] = 0;
    this.rippleLife[slot] = 0.45 + this.rng() * 0.4;
    this.rippleMax[slot] = 0.35 + this.rng() * 0.55;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.surfaces) this.restoreSurface(entry);
    this.surfaces.length = 0;
    this.geometry.dispose();
    this.material.dispose();
    this.rippleMesh.dispose();
    this.rippleGeometry.dispose();
    this.rippleMaterial.dispose();
    this.rippleTexture.dispose();
    this.snowGeometry.dispose();
    this.snowMaterial.dispose();
    this.leafGeometry.dispose();
    this.leafMaterial.dispose();
  }
}

function performanceNowSeconds(): number {
  return typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
}

/** Kleine Prozedur-Textur: heller Ring mit weichem Rand, Mitte transparent. */
function createRippleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x + 0.5) / size - 0.5;
        const dy = (y + 0.5) / size - 0.5;
        const r = Math.hypot(dx, dy) * 2;
        const ring = Math.exp(-Math.pow((r - 0.72) / 0.16, 2));
        const a = Math.max(0, Math.min(1, ring * (1 - Math.max(0, r - 0.9) * 4)));
        const i = (y * size + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 255;
        image.data[i + 2] = 255;
        image.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
