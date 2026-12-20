import * as THREE from 'three';
import type { Pedestrian } from '../traffic/pedestrianSim';
import { PED_LOOKS } from '../traffic/trafficTypes';

/**
 * Wetter-Details an Fußgängern (v7.8): Regenschirme bei Regen und Atemwolken bei Kälte.
 * Liest nur die Fußgänger-Positionen und zeichnet 2 günstige Pools (1 InstancedMesh, 1 Points).
 * Auf Grafikstufe Niedrig komplett aus (keine zusätzlichen Draw Calls in der Stadt).
 */
const MAX_PEDS = 110;
const PUFFS_PER_PED = 2;

export class PedestrianWeather {
  readonly root = new THREE.Group();
  private readonly umbrellas: THREE.InstancedMesh;
  private readonly umbrellaGeo: THREE.ConeGeometry;
  private readonly umbrellaMat: THREE.MeshStandardMaterial;
  private readonly breath: THREE.Points;
  private readonly breathGeo: THREE.BufferGeometry;
  private readonly breathMat: THREE.PointsMaterial;
  private readonly breathPositions: Float32Array;
  private readonly breathAttr: THREE.BufferAttribute;
  private readonly dummy = new THREE.Object3D();
  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly color = new THREE.Color();
  private readonly colors: readonly number[] = [0x1d2433, 0x7a1f2b, 0x1f4a6b, 0x2c2c34, 0x5a3a7a];
  private enabled = false;
  private disposed = false;

  constructor() {
    this.root.name = 'PedestrianWeather';
    this.umbrellaGeo = new THREE.ConeGeometry(0.62, 0.22, 8, 1, true);
    this.umbrellaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    this.umbrellas = new THREE.InstancedMesh(this.umbrellaGeo, this.umbrellaMat, MAX_PEDS);
    this.umbrellas.name = 'PedUmbrellas';
    this.umbrellas.frustumCulled = false;
    this.umbrellas.count = MAX_PEDS;
    this.umbrellas.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_PEDS; i += 1) {
      this.umbrellas.setMatrixAt(i, this.zero);
      this.umbrellas.setColorAt(i, this.color.setHex(this.colors[i % this.colors.length]!));
    }
    this.umbrellas.instanceMatrix.needsUpdate = true;
    if (this.umbrellas.instanceColor) this.umbrellas.instanceColor.needsUpdate = true;
    this.umbrellas.visible = false;
    this.root.add(this.umbrellas);

    this.breathPositions = new Float32Array(MAX_PEDS * PUFFS_PER_PED * 3);
    this.breathGeo = new THREE.BufferGeometry();
    this.breathAttr = new THREE.BufferAttribute(this.breathPositions, 3).setUsage(THREE.DynamicDrawUsage);
    this.breathGeo.setAttribute('position', this.breathAttr);
    this.breathGeo.setDrawRange(0, 0);
    this.breathMat = new THREE.PointsMaterial({
      color: new THREE.Color(0.92, 0.95, 1),
      size: 0.2,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      fog: true,
    });
    this.breath = new THREE.Points(this.breathGeo, this.breathMat);
    this.breath.name = 'PedBreath';
    this.breath.frustumCulled = false;
    this.breath.visible = false;
    this.root.add(this.breath);
  }

  /** Nur auf Mittel+ aktiv; Niedrig bleibt ohne zusätzliche Draw Calls. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.umbrellas.visible = false;
      this.breath.visible = false;
    }
  }

  update(
    peds: readonly Pedestrian[],
    cameraX: number,
    cameraZ: number,
    elapsedSeconds: number,
    rain: number,
    groundSnow: number,
    drawDistance = 55,
  ): void {
    if (this.disposed) return;
    if (!this.enabled) return;
    const showUmbrella = rain > 0.2;
    const showBreath = groundSnow > 0.3 && rain < 0.6;
    if (!showUmbrella && !showBreath) {
      this.umbrellas.visible = false;
      this.breath.visible = false;
      return;
    }
    const maxSq = drawDistance * drawDistance;
    let umbrellaCount = 0;
    let puffCount = 0;
    for (let i = 0; i < peds.length && umbrellaCount < MAX_PEDS; i += 1) {
      const ped = peds[i]!;
      if (!ped.active || ped.state === 'down') continue;
      const dx = ped.x - cameraX;
      const dz = ped.z - cameraZ;
      if (dx * dx + dz * dz > maxSq) continue;
      const look = PED_LOOKS[ped.lookIndex % PED_LOOKS.length]!;
      const height = look.height;
      if (showUmbrella) {
        // Schirm dicht über dem Kopf, leicht in Laufrichtung geneigt.
        this.dummy.position.set(ped.x, 2.02 * height, ped.z);
        this.dummy.rotation.set(Math.sin(ped.phase) * 0.08, ped.heading, Math.cos(ped.phase) * 0.06);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.umbrellas.setMatrixAt(umbrellaCount, this.dummy.matrix);
        umbrellaCount += 1;
      }
      if (showBreath && ped.speed > 0.1 && puffCount + PUFFS_PER_PED <= MAX_PEDS * PUFFS_PER_PED) {
        // Atemwolke: zwei kleine Puffs, die vor dem Mund aufsteigen.
        const fx = Math.sin(ped.heading);
        const fz = Math.cos(ped.heading);
        for (let k = 0; k < PUFFS_PER_PED; k += 1) {
          const age = (elapsedSeconds * 0.8 + i * 0.37 + k * 0.5) % 1;
          const p3 = puffCount * 3;
          this.breathPositions[p3] = ped.x + fx * (0.28 + age * 0.35);
          this.breathPositions[p3 + 1] = 1.58 * height + age * 0.28;
          this.breathPositions[p3 + 2] = ped.z + fz * (0.28 + age * 0.35);
          puffCount += 1;
        }
      }
    }
    if (showUmbrella) {
      for (let i = umbrellaCount; i < MAX_PEDS; i += 1) this.umbrellas.setMatrixAt(i, this.zero);
      this.umbrellas.instanceMatrix.needsUpdate = true;
      this.umbrellas.visible = umbrellaCount > 0;
    } else {
      this.umbrellas.visible = false;
    }
    if (showBreath) {
      this.breathAttr.needsUpdate = true;
      this.breathGeo.setDrawRange(0, puffCount);
      this.breath.visible = puffCount > 0;
    } else {
      this.breath.visible = false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.umbrellas.dispose();
    this.umbrellaGeo.dispose();
    this.umbrellaMat.dispose();
    this.breathGeo.dispose();
    this.breathMat.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
