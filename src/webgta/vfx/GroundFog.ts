import * as THREE from 'three';

/**
 * Morgen-Bodennebel: ein InstancedMesh aus weichen, flachen Nebelschwaden dicht über
 * dem Boden rund um die Kamera. Wird nur morgens (ca. 4,3–8,3 Uhr) und bei starkem
 * Wetternebel eingeblendet; Stärke kommt aus dem Grafik-Preset (Low = aus).
 * Kostet 1 Draw Call, kein Render-Target.
 */

const COUNT = 18;
const GRID_X = 6;
const GRID_Z = 3;
const SPACING_X = 24;
const SPACING_Z = 22;

function createFogTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const u = (x + 0.5) / w - 0.5;
        const v = (y + 0.5) / h - 0.5;
        const r = Math.hypot(u, v) * 2;
        const edge = Math.max(0, 1 - r * r);
        // Weiche Wolkenflecken, damit die Schwaden nicht wie flache Scheiben wirken.
        const n =
          0.62 +
          0.2 * Math.sin(x * 0.21 + Math.sin(y * 0.11) * 2.1) +
          0.18 * Math.sin(y * 0.27 + Math.sin(x * 0.09) * 1.7);
        const a = Math.max(0, Math.min(1, edge * edge * n));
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

export class GroundFog {
  readonly root = new THREE.Group();
  /** Aktuelle Nebelstärke 0..1 (für Debug/HUD). */
  strength = 0;

  private readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly texture: THREE.CanvasTexture;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private disposed = false;

  constructor() {
    this.root.name = 'GroundFog';
    this.texture = createFogTexture();
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.geometry.rotateX(-Math.PI / 2);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      color: 0xdfe6ee,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: true,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, COUNT);
    this.mesh.name = 'GroundFogBanks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.visible = false;
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < COUNT; i += 1) {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, this.color.setRGB(1, 1, 1));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.root.add(this.mesh);
  }

  update(
    camera: THREE.Camera,
    elapsedSeconds: number,
    strength: number,
    wind: number,
    tint: THREE.Color,
  ): void {
    if (this.disposed) return;
    const s = Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 0));
    this.strength = s;
    if (s < 0.02) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.material.opacity = 0.26 * s;
    this.color.copy(tint);
    const camX = camera.position.x;
    const camZ = camera.position.z;
    const drift = elapsedSeconds * (0.35 + Math.max(0, Math.min(1, wind)) * 0.9);
    const cellX = Math.floor(camX / SPACING_X);
    const cellZ = Math.floor(camZ / SPACING_Z);
    let i = 0;
    for (let ix = -Math.floor(GRID_X / 2); ix <= Math.floor(GRID_X / 2) && i < COUNT; ix += 1) {
      for (let iz = -Math.floor(GRID_Z / 2); iz <= Math.floor(GRID_Z / 2) && i < COUNT; iz += 1) {
        const gx = cellX + ix;
        const gz = cellZ + iz;
        const jx = (hash(gx, gz) - 0.5) * SPACING_X * 0.8;
        const jz = (hash(gz + 11, gx - 7) - 0.5) * SPACING_Z * 0.8;
        const x = (gx + 0.5) * SPACING_X + jx + ((drift + hash(gx + 3, gz + 5) * 20) % SPACING_X) - SPACING_X * 0.5;
        const z = (gz + 0.5) * SPACING_Z + jz;
        const y = 0.7 + hash(gx - 2, gz + 9) * 1.3;
        const size = 18 + hash(gx + 4, gz - 1) * 18;
        const rot = hash(gx + 8, gz + 2) * Math.PI * 2 + elapsedSeconds * 0.015;
        this.dummy.position.set(x, y, z);
        this.dummy.rotation.set(0, rot, 0);
        this.dummy.scale.set(size, 1, size * (0.7 + hash(gx, gz + 4) * 0.5));
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        const shade = 0.85 + hash(gx + 1, gz - 3) * 0.2;
        this.mesh.setColorAt(i, this.tintTmp.setRGB(this.color.r * shade, this.color.g * shade, this.color.b * shade));
        i += 1;
      }
    }
    for (; i < COUNT; i += 1) {
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private readonly tintTmp = new THREE.Color();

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
