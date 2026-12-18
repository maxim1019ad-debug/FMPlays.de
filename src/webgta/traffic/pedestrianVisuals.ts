import * as THREE from 'three';
import type { Pedestrian } from './pedestrianSim';
import { PED_LOOKS } from './trafficTypes';

/**
 * Darstellung aller Fußgänger über 6 InstancedMeshes (Körper, Kopf, 2 Beine, 2 Arme).
 * Prozedurale Gehanimation: Beine und Arme schwingen gegenphasig, Körper wippt leicht.
 * Umgefallene Personen liegen seitlich (Rotation um X). Entfernte Personen werden ausgeblendet.
 */

const MAX_PEDS = 110;

export class PedestrianVisuals {
  readonly root = new THREE.Group();
  private readonly torso: THREE.InstancedMesh;
  private readonly head: THREE.InstancedMesh;
  private readonly armL: THREE.InstancedMesh;
  private readonly armR: THREE.InstancedMesh;
  private readonly legL: THREE.InstancedMesh;
  private readonly legR: THREE.InstancedMesh;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly lastLookSerial = new Int32Array(MAX_PEDS);
  private readonly prevCounts = new Int32Array(6);
  private readonly rootM = new THREE.Matrix4();
  private readonly partM = new THREE.Matrix4();
  private readonly localM = new THREE.Matrix4();
  private readonly limbM = new THREE.Matrix4();
  private readonly rotM = new THREE.Matrix4();
  private readonly zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly tmpColor = new THREE.Color();
  private shadows = false;
  private disposed = false;

  constructor() {
    this.root.name = 'PedestrianVisuals';
    const mk = (w: number, h: number, d: number, offsetY: number, mat: THREE.Material, name: string): [THREE.InstancedMesh, THREE.BufferGeometry] => {
      const geo = new THREE.BoxGeometry(w, h, d);
      geo.translate(0, offsetY, 0);
      this.geometries.push(geo);
      const mesh = new THREE.InstancedMesh(geo, mat, MAX_PEDS);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.count = MAX_PEDS;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < MAX_PEDS; i += 1) mesh.setMatrixAt(i, this.zeroM);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.setColorAt(0, this.tmpColor.setRGB(1, 1, 1));
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
      this.root.add(mesh);
      return [mesh, geo];
    };

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.02 });
    const clothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.0 });
    this.materials.push(bodyMat, clothMat, skinMat);

    // Torso: Ursprung in der Körpermitte (Hüfthöhe 0.88 + halbe Höhe).
    [this.torso] = mk(0.36, 0.56, 0.24, 1.14, bodyMat, 'PedTorso');
    this.head = mk(0.24, 0.26, 0.24, 1.6, skinMat, 'PedHead')[0];
    // Arme: Ursprung an der Schulter (Drehpunkt), nach unten translatiert.
    this.armL = mk(0.1, 0.56, 0.12, -0.28, clothMat, 'PedArmL')[0];
    this.armR = mk(0.1, 0.56, 0.12, -0.28, clothMat, 'PedArmR')[0];
    // Beine: Ursprung an der Hüfte.
    this.legL = mk(0.14, 0.86, 0.16, -0.43, clothMat, 'PedLegL')[0];
    this.legR = mk(0.14, 0.86, 0.16, -0.43, clothMat, 'PedLegR')[0];
  }

  setShadows(shadows: boolean): void {
    if (this.shadows === shadows) return;
    this.shadows = shadows;
    for (const mesh of [this.torso, this.head, this.armL, this.armR, this.legL, this.legR]) {
      mesh.castShadow = shadows;
    }
  }

  private setColor(mesh: THREE.InstancedMesh, index: number, color: number): void {
    this.tmpColor.setHex(color);
    mesh.setColorAt(index, this.tmpColor);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private composeLimb(root: THREE.Matrix4, ox: number, oy: number, oz: number, rotX: number, out: THREE.Matrix4): void {
    this.localM.makeTranslation(ox, oy, oz);
    if (rotX !== 0) {
      this.rotM.makeRotationX(rotX);
      this.localM.multiply(this.rotM);
    }
    out.multiplyMatrices(root, this.localM);
  }

  update(peds: readonly Pedestrian[], focusX: number, focusZ: number, drawDistance: number): void {
    if (this.disposed) return;
    const maxSq = drawDistance * drawDistance;
    const counts = [0, 0, 0, 0, 0, 0];
    const meshes = [this.torso, this.head, this.armL, this.armR, this.legL, this.legR];
    const ids = [0, 1, 2, 3, 4, 5];

    for (let i = 0; i < peds.length; i += 1) {
      const ped = peds[i]!;
      const idx = ped.slot;
      if (!ped.active) {
        // Look-Zustand zurücksetzen, damit ein neuer Ped auf dem Slot neu eingefärbt wird.
        this.lastLookSerial[idx] = 0;
        continue;
      }
      const dx = ped.x - focusX;
      const dz = ped.z - focusZ;
      if (dx * dx + dz * dz > maxSq) continue;

      // Farben bei neuem Look setzen.
      if (this.lastLookSerial[idx] !== ped.lookSerial) {
        this.lastLookSerial[idx] = ped.lookSerial;
        const look = PED_LOOKS[ped.lookIndex % PED_LOOKS.length]!;
        this.setColor(this.torso, idx, look.top);
        this.setColor(this.head, idx, look.skin);
        // Helle Haut/Haar-Mischung für den Kopf ist nicht nötig; Arme = Oberteil, Beine = Hose.
        this.setColor(this.armL, idx, look.top);
        this.setColor(this.armR, idx, look.top);
        this.setColor(this.legL, idx, look.bottom);
        this.setColor(this.legR, idx, look.bottom);
      }
      const look = PED_LOOKS[ped.lookIndex % PED_LOOKS.length]!;
      const scale = look.height;

      // Wurzelmatrix: Position + Blickrichtung; umgefallen → liegt auf dem Boden.
      const bob = ped.state === 'down' ? 0 : Math.abs(Math.sin(ped.phase)) * 0.03;
      this.partM.makeRotationY(ped.heading);
      if (ped.state === 'down') {
        this.rotM.makeRotationX(-Math.PI * 0.5);
        this.partM.multiply(this.rotM);
        this.rootM.makeTranslation(ped.x, 0.22, ped.z);
        this.rootM.multiply(this.partM);
        this.localM.makeScale(scale, scale, scale);
        this.rootM.multiply(this.localM);
      } else {
        this.rootM.makeTranslation(ped.x, bob, ped.z);
        this.rootM.multiply(this.partM);
        this.localM.makeScale(scale, scale, scale);
        this.rootM.multiply(this.localM);
      }

      const moving = ped.speed > 0.1 && ped.state !== 'down';
      const amp = ped.state === 'flee' ? 0.95 : ped.state === 'return' ? 0.7 : 0.55;
      const swing = moving ? Math.sin(ped.phase) * amp : 0;
      const armAmp = ped.state === 'flee' ? 1.0 : 0.7;

      // Torso
      this.torso.setMatrixAt(counts[0]!, this.rootM);
      counts[0] = counts[0]! + 1;
      // Kopf (leichtes Nicken beim Laufen)
      this.composeLimb(this.rootM, 0, 0, 0, 0, this.limbM);
      this.head.setMatrixAt(counts[1]!, this.limbM);
      counts[1] = counts[1]! + 1;
      // Arme (gegenphasig zu den Beinen)
      this.composeLimb(this.rootM, -0.24, 1.4, 0, -swing * armAmp, this.limbM);
      this.armL.setMatrixAt(counts[2]!, this.limbM);
      counts[2] = counts[2]! + 1;
      this.composeLimb(this.rootM, 0.24, 1.4, 0, swing * armAmp, this.limbM);
      this.armR.setMatrixAt(counts[3]!, this.limbM);
      counts[3] = counts[3]! + 1;
      // Beine
      this.composeLimb(this.rootM, -0.1, 0.88, 0, swing, this.limbM);
      this.legL.setMatrixAt(counts[4]!, this.limbM);
      counts[4] = counts[4]! + 1;
      this.composeLimb(this.rootM, 0.1, 0.88, 0, -swing, this.limbM);
      this.legR.setMatrixAt(counts[5]!, this.limbM);
      counts[5] = counts[5]! + 1;
    }

    for (let m = 0; m < 6; m += 1) {
      const mesh = meshes[ids[m]!]!;
      const count = counts[m]!;
      if (count > 0 || this.prevCounts[m]! > 0) {
        for (let i = count; i < this.prevCounts[m]!; i += 1) {
          mesh.setMatrixAt(i, this.zeroM);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
      this.prevCounts[m] = count;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    for (const mesh of [this.torso, this.head, this.armL, this.armR, this.legL, this.legR]) {
      mesh.dispose();
    }
    for (const geo of this.geometries) geo.dispose();
    this.geometries.length = 0;
    for (const mat of this.materials) mat.dispose();
    this.materials.length = 0;
    this.root.clear();
  }
}
