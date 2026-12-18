import * as THREE from 'three';
import { isOnRoad } from '../world/cityPlan';

/**
 * Spiegelungen auf nassem Asphalt bei Regen (Spiegelungs-Textur, sehr leicht):
 * EIN InstancedMesh mit additiven, langgezogenen Neon-/Laternen-Streifen, die auf
 * Straßen rund um die Kamera liegen. Sie erscheinen nur bei Nässe (Regen) und
 * werden mit der Nacht stärker – blasse Reflexe warme Laternen, kräftige Reflexe
 * Magenta/Cyan/Violett. Kostet 1 Draw Call, kein Render-Target.
 */

const COUNT = 44;
const GRID = 7;
const SPACING = 18;

const PALETTE: ReadonlyArray<readonly [number, number, number, number]> = [
  // r, g, b, Gewicht (Summe der Gewichte unten)
  [1.0, 0.25, 0.62, 0.24], // Magenta
  [0.28, 0.85, 1.0, 0.24], // Cyan
  [1.0, 0.66, 0.3, 0.2], // warme Laterne
  [0.58, 0.42, 1.0, 0.16], // Violett
  [1.0, 0.32, 0.3, 0.16], // Rot (Bremslicht/Schild)
];

function createStreakTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const u = (x - w / 2) / (w / 2);
        const v = y / h;
        const across = Math.exp(-u * u * 4.2);
        const along = Math.pow(Math.sin(Math.min(1, Math.max(0, v)) * Math.PI), 0.9);
        const ripple = 0.72 + 0.28 * Math.sin(v * 38 + Math.sin(u * 7) * 1.8);
        const a = Math.max(0, Math.min(1, across * along * ripple));
        const i = (y * w + x) * 4;
        img.data[i] = 255;
        img.data[i + 1] = 255;
        img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export class WetRoadReflections {
  readonly root = new THREE.Group();

  private readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly texture: THREE.CanvasTexture;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  private enabled = false;
  private lastCamX = Number.NaN;
  private lastCamZ = Number.NaN;
  private readonly slots: Array<{
    x: number;
    z: number;
    yaw: number;
    w: number;
    l: number;
    r: number;
    g: number;
    b: number;
    phase: number;
  }> = [];
  private disposed = false;

  constructor() {
    this.root.name = 'WetRoadReflections';
    this.texture = createStreakTexture();
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.geometry.rotateX(-Math.PI / 2);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      fog: true,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, COUNT);
    this.mesh.name = 'WetRoadReflectionStreaks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.visible = false;
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < COUNT; i += 1) {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, this.color.setRGB(0, 0, 0));
      this.slots.push({ x: 0, z: 0, yaw: 0, w: 2, l: 8, r: 0, g: 0, b: 0, phase: 0 });
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.root.add(this.mesh);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.mesh.visible = false;
  }

  update(camera: THREE.Camera, wetness: number, nightFactor: number, elapsedSeconds: number): void {
    if (this.disposed) return;
    if (!this.enabled || wetness < 0.05) {
      this.mesh.visible = false;
      return;
    }
    const camX = camera.position.x;
    const camZ = camera.position.z;
    if (!Number.isFinite(this.lastCamX) || Math.hypot(camX - this.lastCamX, camZ - this.lastCamZ) > 6) {
      this.lastCamX = camX;
      this.lastCamZ = camZ;
      this.rebuildSlots(camX, camZ);
    }
    // Nachts/Regen: stärker; tagsüber bei Regen nur blass.
    const strength = wetness * (0.22 + 0.78 * nightFactor);
    if (strength < 0.02) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.material.opacity = 0.35 + 0.4 * wetness;
    for (let i = 0; i < COUNT; i += 1) {
      const s = this.slots[i]!;
      if (s.l <= 0) {
        this.dummy.position.set(s.x, -10, s.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const flicker = 0.72 + 0.28 * Math.sin(elapsedSeconds * (0.9 + (i % 4) * 0.3) + s.phase);
      // Regen lässt die Spiegelung leicht flirren.
      const ripple = 1 + 0.08 * Math.sin(elapsedSeconds * 3.1 + i * 1.7);
      this.dummy.position.set(s.x, 0.045, s.z);
      this.dummy.rotation.set(0, s.yaw, 0);
      this.dummy.scale.set(s.w, 1, s.l * ripple);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      const k = strength * flicker;
      this.mesh.setColorAt(i, this.color.setRGB(s.r * k, s.g * k, s.b * k));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private rebuildSlots(camX: number, camZ: number): void {
    const cellX = Math.floor(camX / SPACING);
    const cellZ = Math.floor(camZ / SPACING);
    const half = Math.floor(GRID / 2);
    let cursor = 0;
    for (let ix = -half; ix <= half && cursor < COUNT; ix += 1) {
      for (let iz = -half; iz <= half && cursor < COUNT; iz += 1) {
        const gx = cellX + ix;
        const gz = cellZ + iz;
        const x = (gx + 0.5) * SPACING + (hash(gx, gz) - 0.5) * (SPACING * 0.7);
        const z = (gz + 0.5) * SPACING + (hash(gz + 17, gx - 9) - 0.5) * (SPACING * 0.7);
        const slot = this.slots[cursor]!;
        if (!isOnRoad(x, z)) {
          slot.l = 0;
          slot.x = x;
          slot.z = z;
          cursor += 1;
          continue;
        }
        // Farbe deterministisch aus der Palette ziehen.
        let pick = hash(gx * 3.1 + 5, gz * 1.7 - 3);
        let chosen = PALETTE[0]!;
        for (const entry of PALETTE) {
          chosen = entry;
          if (pick < entry[3]) break;
          pick -= entry[3];
        }
        slot.x = x;
        slot.z = z;
        // Straßen laufen in Neon Bay achsparallel; leicht schräg wirkt wie eine Spiegelung.
        slot.yaw = hash(gx + 2, gz + 7) > 0.5 ? 0.06 : Math.PI * 0.5 + 0.06;
        slot.w = 1.6 + hash(gx - 4, gz + 1) * 2.6;
        slot.l = 6 + hash(gx + 9, gz - 2) * 11;
        slot.r = chosen[0];
        slot.g = chosen[1];
        slot.b = chosen[2];
        slot.phase = hash(gx, gz) * 6.28;
        cursor += 1;
      }
    }
    for (; cursor < COUNT; cursor += 1) {
      this.slots[cursor]!.l = 0;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
