import * as THREE from 'three';

/**
 * Kontaktschatten unter Fahrzeugen: EIN InstancedMesh mit dunklen, weichen
 * Boden-Quadern (pro Auto ein Fleck). Ergänzt die gerichteten Schatten und
 * erdet Fahrzeuge auch ohne Schattenwurf (High/Ultra). 1 Draw Call.
 */

const MAX_SHADOWS = 72;

function createBlobTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x + 0.5) / size - 0.5;
        const dy = (y + 0.5) / size - 0.5;
        const r = Math.hypot(dx * 1.15, dy * 1.5) * 2;
        const a = Math.max(0, Math.min(1, Math.pow(Math.max(0, 1 - r), 1.6) * 0.85));
        const i = (y * size + x) * 4;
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

export class ContactShadows {
  readonly root = new THREE.Group();

  private readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly texture: THREE.CanvasTexture;
  private readonly dummy = new THREE.Object3D();
  private count = 0;
  private enabled = false;
  private disposed = false;

  constructor() {
    this.root.name = 'ContactShadows';
    this.texture = createBlobTexture();
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.geometry.rotateX(-Math.PI / 2);
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      color: 0x000000,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      toneMapped: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, MAX_SHADOWS);
    this.mesh.name = 'VehicleContactShadows';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.root.add(this.mesh);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.mesh.visible = enabled && this.count > 0;
    if (!enabled) this.mesh.count = 0;
  }

  begin(): void {
    this.count = 0;
  }

  /** Fügt einen Kontaktschatten für ein Auto hinzu (Mitte x/z, heading, halbe Breite/Länge). */
  add(x: number, z: number, heading: number, halfWidth: number, halfLength: number, groundY = 0): void {
    if (!this.enabled || this.count >= MAX_SHADOWS) return;
    this.dummy.position.set(x, groundY + 0.04, z);
    this.dummy.rotation.set(0, heading, 0);
    // Etwas größer als das Auto, damit die weiche Kante außen liegt.
    this.dummy.scale.set(halfWidth * 3.1, 1, halfLength * 2.5);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(this.count, this.dummy.matrix);
    this.count += 1;
  }

  end(): void {
    if (this.disposed) return;
    this.mesh.count = this.enabled ? this.count : 0;
    this.mesh.visible = this.enabled && this.count > 0;
    if (this.enabled && this.count > 0) this.mesh.instanceMatrix.needsUpdate = true;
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
