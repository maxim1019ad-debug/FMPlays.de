import * as THREE from 'three';
import { enableBloom } from '../gfx/Materials';
import { mulberry32 } from '../gfx/noise';

/**
 * Leichte Atmosphären-Effekte (auf Low komplett aus):
 * - Vogelschwärme als dunkle Silhouetten am Tag (1 LineSegments-Objekt)
 * - Flugzeugblinker am Nachthimmel (kleine leuchtende Punkte, 1 Mesh)
 * - Neon-Wasserreflexionen am Strand nachts (wenige additive Streifen)
 */
export class Atmosphere {
  readonly root = new THREE.Group();

  private readonly birdGeometry: THREE.BufferGeometry;
  private readonly birdMaterial: THREE.LineBasicMaterial;
  private readonly birds: THREE.LineSegments;
  private readonly birdPositions: Float32Array;
  private readonly birdCount = 14;
  private readonly birdPhase: Float32Array;
  private readonly birdRadius: Float32Array;
  private readonly birdHeight: Float32Array;
  private readonly birdSpeed: Float32Array;

  private readonly plane: THREE.Mesh;
  private readonly planeGeometry: THREE.BoxGeometry;
  private readonly planeMat: THREE.MeshBasicMaterial;
  private readonly planeBeacon: THREE.Mesh;
  private readonly planeBeaconGeo: THREE.BoxGeometry;
  private readonly planeBeaconMat: THREE.MeshBasicMaterial;

  /** Neon-Wasserreflexionen: EIN InstancedMesh (1 Draw Call) für Strand + Hafen. */
  private readonly reflectionMesh: THREE.InstancedMesh;
  private readonly reflectionGeo: THREE.PlaneGeometry;
  private readonly reflectionMat: THREE.MeshBasicMaterial;
  private readonly reflectionTextures: THREE.CanvasTexture[] = [];
  private readonly reflectionDefs: { x: number; z: number; baseScaleZ: number; r: number; g: number; b: number; phase: number }[] = [];
  private readonly reflectionDummy = new THREE.Object3D();
  private readonly reflectionColor = new THREE.Color();

  private readonly rng = mulberry32(0x47a1);
  private elapsed = 0;
  private enabled = true;
  private disposed = false;

  constructor() {
    this.root.name = 'Atmosphere';

    // ------------------------------------------------------------ Vögel
    this.birdPositions = new Float32Array(this.birdCount * 6 * 2);
    this.birdPhase = new Float32Array(this.birdCount);
    this.birdRadius = new Float32Array(this.birdCount);
    this.birdHeight = new Float32Array(this.birdCount);
    this.birdSpeed = new Float32Array(this.birdCount);
    for (let i = 0; i < this.birdCount; i += 1) {
      this.birdPhase[i] = this.rng() * Math.PI * 2;
      this.birdRadius[i] = 26 + this.rng() * 34;
      this.birdHeight[i] = 26 + this.rng() * 20;
      this.birdSpeed[i] = 0.14 + this.rng() * 0.1;
    }
    this.birdGeometry = new THREE.BufferGeometry();
    const birdAttr = new THREE.BufferAttribute(this.birdPositions, 3).setUsage(THREE.DynamicDrawUsage);
    this.birdGeometry.setAttribute('position', birdAttr);
    this.birdGeometry.setDrawRange(0, 0);
    this.birdMaterial = new THREE.LineBasicMaterial({
      color: 0x161a20,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    this.birds = new THREE.LineSegments(this.birdGeometry, this.birdMaterial);
    this.birds.frustumCulled = false;
    this.birds.renderOrder = 5;
    this.root.add(this.birds);

    // ------------------------------------------------------------ Flugzeug
    this.planeGeometry = new THREE.BoxGeometry(0.6, 0.2, 0.6);
    this.planeMat = new THREE.MeshBasicMaterial({ color: 0x98a4b8, toneMapped: true });
    this.plane = new THREE.Mesh(this.planeGeometry, this.planeMat);
    this.plane.frustumCulled = false;
    this.planeBeaconGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
    this.planeBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false });
    this.planeBeacon = new THREE.Mesh(this.planeBeaconGeo, this.planeBeaconMat);
    this.planeBeacon.position.set(0, 0.2, -1.2);
    enableBloom(this.planeBeacon);
    this.plane.add(this.planeBeacon);
    this.root.add(this.plane);

    // ------------------------------------------------------------ Neon-Wasserreflexionen
    this.reflectionGeo = new THREE.PlaneGeometry(1, 1);
    this.reflectionGeo.rotateX(-Math.PI / 2);
    const colors = [
      [0.35, 0.85, 1],
      [1, 0.3, 0.68],
      [1, 0.62, 0.25],
      [0.55, 0.4, 1],
    ] as const;
    const tex = this.makeStreakTexture();
    this.reflectionTextures.push(tex);
    // Strand (Lagunenbucht) + Hafen (Eisenkai): je 12 Streifen in einem InstancedMesh.
    for (let i = 0; i < 12; i += 1) {
      const c = colors[i % colors.length]!;
      this.reflectionDefs.push({
        x: 220 + (i % 6) * 76 + (this.rng() - 0.5) * 16,
        z: 706 + Math.floor(i / 6) * 22 + this.rng() * 8,
        baseScaleZ: 18 + this.rng() * 16,
        r: c[0],
        g: c[1],
        b: c[2],
        phase: this.rng() * 6,
      });
    }
    for (let i = 0; i < 12; i += 1) {
      const c = colors[(i + 1) % colors.length]!;
      this.reflectionDefs.push({
        x: -470 + (i % 6) * 52 + (this.rng() - 0.5) * 12,
        z: 692 + Math.floor(i / 6) * 20 + this.rng() * 8,
        baseScaleZ: 16 + this.rng() * 14,
        r: c[0],
        g: c[1],
        b: c[2],
        phase: this.rng() * 6,
      });
    }
    this.reflectionMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
      side: THREE.DoubleSide,
    });
    this.reflectionMesh = new THREE.InstancedMesh(this.reflectionGeo, this.reflectionMat, this.reflectionDefs.length);
    this.reflectionMesh.name = 'NeonWaterReflections';
    this.reflectionMesh.frustumCulled = false;
    this.reflectionMesh.renderOrder = 2;
    this.reflectionMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    enableBloom(this.reflectionMesh);
    for (let i = 0; i < this.reflectionDefs.length; i += 1) {
      const def = this.reflectionDefs[i]!;
      this.reflectionDummy.position.set(def.x, -0.32, def.z);
      this.reflectionDummy.scale.set(5 + this.rng() * 5, 1, def.baseScaleZ);
      this.reflectionDummy.rotation.set(0, 0, 0);
      this.reflectionDummy.updateMatrix();
      this.reflectionMesh.setMatrixAt(i, this.reflectionDummy.matrix);
      this.reflectionMesh.setColorAt(i, this.reflectionColor.setRGB(0, 0, 0));
    }
    this.reflectionMesh.instanceMatrix.needsUpdate = true;
    if (this.reflectionMesh.instanceColor) this.reflectionMesh.instanceColor.needsUpdate = true;
    this.reflectionMesh.visible = false;
    this.root.add(this.reflectionMesh);
  }

  private makeStreakTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(64, 256);
      for (let y = 0; y < 256; y += 1) {
        for (let x = 0; x < 64; x += 1) {
          const u = (x - 32) / 32;
          const v = y / 256;
          const across = Math.exp(-u * u * 5.5);
          const along = 0.25 + 0.75 * Math.pow(Math.sin(v * Math.PI), 1.2);
          const ripple = 0.65 + 0.35 * Math.sin(v * 42 + Math.sin(u * 9) * 2);
          const a = Math.max(0, Math.min(1, across * along * ripple * 0.85));
          const i = (y * 64 + x) * 4;
          img.data[i] = 255;
          img.data[i + 1] = 255;
          img.data[i + 2] = 255;
          img.data[i + 3] = Math.round(a * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.birds.visible = false;
      this.plane.visible = false;
      this.reflectionMesh.visible = false;
    }
  }

  update(dt: number, elapsedSeconds: number, nightFactor: number, dayFactor: number): void {
    if (this.disposed) return;
    void elapsedSeconds;
    this.elapsed += Math.min(Math.max(dt, 0), 0.1);
    if (!this.enabled) return;

    // Vögel: tagsüber, kreisen langsam über der Szene
    const showBirds = dayFactor > 0.35;
    this.birds.visible = showBirds;
    if (showBirds) {
      const attr = this.birdGeometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < this.birdCount; i += 1) {
        const t = this.elapsed * this.birdSpeed[i]! + this.birdPhase[i]!;
        const r = this.birdRadius[i]!;
        const cx = Math.cos(t) * r + i * 2.2;
        const cz = Math.sin(t * 0.9) * r * 0.7;
        const cy = this.birdHeight[i]! + Math.sin(t * 2.1) * 1.6;
        const flap = Math.sin(this.elapsed * 7 + i * 1.7) * 0.55;
        const wing = 0.75 + i * 0.04;
        const base = i * 12;
        // Erstes Segment (linker Flügel) und zweites Segment (rechter Flügel)
        arr[base] = cx;
        arr[base + 1] = cy;
        arr[base + 2] = cz;
        arr[base + 3] = cx - wing;
        arr[base + 4] = cy + flap;
        arr[base + 5] = cz - wing * 0.35;
        arr[base + 6] = cx;
        arr[base + 7] = cy;
        arr[base + 8] = cz;
        arr[base + 9] = cx + wing;
        arr[base + 10] = cy + flap;
        arr[base + 11] = cz - wing * 0.35;
      }
      attr.needsUpdate = true;
      this.birdGeometry.setDrawRange(0, this.birdCount * 4);
      this.birdMaterial.opacity = 0.55 + 0.25 * dayFactor;
    }

    // Flugzeug: nachts blinkend über den Himmel
    const showPlane = nightFactor > 0.45;
    this.plane.visible = showPlane;
    if (showPlane) {
      const travel = ((this.elapsed * 14 + 120) % 900) - 450;
      this.plane.position.set(travel, 120 + Math.sin(this.elapsed * 0.08) * 6, -180 + Math.sin(this.elapsed * 0.05) * 60);
      this.plane.rotation.y = Math.PI;
      const blink = Math.sin(this.elapsed * 5.2) > 0.55;
      this.planeBeaconMat.color.setRGB(blink ? 6.5 : 0.15, blink ? 0.3 : 0.02, blink ? 0.25 : 0.02);
      this.plane.visible = true;
    }

    // Neon-Wasserreflexionen: nur nachts, leicht flackernd (Strand + Hafen, 1 Draw Call)
    const showReflections = nightFactor > 0.4;
    this.reflectionMesh.visible = showReflections;
    if (showReflections) {
      this.reflectionMat.opacity = 0.46 * nightFactor;
      for (let i = 0; i < this.reflectionDefs.length; i += 1) {
        const def = this.reflectionDefs[i]!;
        const flicker = 0.68 + 0.32 * Math.sin(this.elapsed * (1.1 + (i % 3) * 0.35) + i * 1.7 + def.phase);
        this.reflectionDummy.position.set(def.x, -0.32, def.z);
        this.reflectionDummy.scale.set(i < 12 ? 5 + (i % 4) * 1.3 : 4.5 + (i % 4) * 1.2, 1, def.baseScaleZ + Math.sin(this.elapsed * 0.5 + i) * 2);
        this.reflectionDummy.rotation.set(0, 0, 0);
        this.reflectionDummy.updateMatrix();
        this.reflectionMesh.setMatrixAt(i, this.reflectionDummy.matrix);
        this.reflectionMesh.setColorAt(i, this.reflectionColor.setRGB(def.r * flicker, def.g * flicker, def.b * flicker));
      }
      this.reflectionMesh.instanceMatrix.needsUpdate = true;
      if (this.reflectionMesh.instanceColor) this.reflectionMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.birdGeometry.dispose();
    this.birdMaterial.dispose();
    this.planeGeometry.dispose();
    this.planeMat.dispose();
    this.planeBeaconGeo.dispose();
    this.planeBeaconMat.dispose();
    this.reflectionMesh.dispose();
    this.reflectionGeo.dispose();
    this.reflectionMat.dispose();
    for (const tex of this.reflectionTextures) tex.dispose();
    this.root.clear();
    this.root.removeFromParent();
  }
}
