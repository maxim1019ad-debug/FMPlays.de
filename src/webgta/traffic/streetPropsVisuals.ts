import * as THREE from 'three';
import type { NpcCar } from './trafficSim';
import { CONSTRUCTION_SITES, constructionSiteOrigin, type ConstructionSiteId } from './trafficLife';

/**
 * Billige Stadtleben-Deko (wenige Draw Calls, keine neuen Modelle):
 * - Zwei wechselnde Baustellen mit Absperrung, Pylonen, Bagger und Umleitungstafel.
 * - Fahrer-Figuren, die bei liegengebliebenen Autos aussteigen und nachschauen.
 */

const MAX_DRIVERS = 6;

export class ConstructionVisuals {
  readonly root = new THREE.Group();
  private readonly groups = new Map<ConstructionSiteId, THREE.Group>();
  private readonly arms: THREE.Group[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];

  constructor() {
    this.root.name = 'ConstructionVisuals';
    const orange = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.75, metalness: 0.05 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.8, metalness: 0.05 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b318, roughness: 0.65, metalness: 0.15 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.8, metalness: 0.2 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x1b4fa8, roughness: 0.6, metalness: 0.1 });
    this.mats.push(orange, white, yellow, dark, blue);

    for (const site of CONSTRUCTION_SITES) {
      const origin = constructionSiteOrigin(site);
      const group = new THREE.Group();
      group.name = `Construction_${site.id}`;
      group.position.set(origin.x, 0, origin.z);
      group.rotation.y = origin.heading;
      // 'x' = Längsrichtung entlang der gesperrten Fahrspur, 'z' = quer (Straßenbreite).
      const along = (len: number, h: number, w: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
        const geo = new THREE.BoxGeometry(w, h, len);
        this.geos.push(geo);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        group.add(mesh);
        return mesh;
      };
      const half = site.halfLen;
      // Absperrbaken an beiden Enden und an der offenen Seite (orange/weiß).
      for (const zPos of [-half, half]) {
        along(0.22, 1.0, 1.5, orange, -2.4, 0.6, zPos);
        along(0.22, 1.0, 1.5, white, 0, 0.6, zPos);
        along(0.22, 1.0, 1.5, orange, 2.4, 0.6, zPos);
        along(0.1, 0.18, 0.1, dark, -3.0, 0.1, zPos);
        along(0.1, 0.18, 0.1, dark, 3.0, 0.1, zPos);
        along(0.1, 0.18, 0.1, dark, 0, 0.1, zPos);
      }
      // Pylonen am Rand.
      for (let i = -1; i <= 1; i += 1) {
        along(0.4, 0.75, 0.4, orange, 3.2, 0.38, i * (half * 0.5));
        along(0.4, 0.75, 0.4, white, -3.2, 0.38, i * (half * 0.5));
      }
      // Bagger: Ketten, Kabine, Ausleger mit Schaufel.
      along(3.0, 0.5, 2.2, dark, -1.4, 0.3, half * 0.35);
      along(2.2, 1.1, 2.0, yellow, -1.4, 1.1, half * 0.35);
      along(1.0, 1.0, 1.1, dark, -1.4, 2.05, half * 0.35 + 0.3);
      const arm = new THREE.Group();
      arm.position.set(-0.6, 1.4, half * 0.35 - 0.6);
      const armGeo = new THREE.BoxGeometry(0.35, 0.35, 2.6);
      this.geos.push(armGeo);
      const armMesh = new THREE.Mesh(armGeo, yellow);
      armMesh.position.set(0, 0.55, -1.0);
      armMesh.rotation.x = -0.55;
      arm.add(armMesh);
      const stickGeo = new THREE.BoxGeometry(0.28, 0.28, 1.8);
      this.geos.push(stickGeo);
      const stick = new THREE.Mesh(stickGeo, yellow);
      stick.position.set(0, 0.2, -2.1);
      stick.rotation.x = 0.9;
      arm.add(stick);
      const bucketGeo = new THREE.BoxGeometry(0.9, 0.6, 0.7);
      this.geos.push(bucketGeo);
      const bucket = new THREE.Mesh(bucketGeo, dark);
      bucket.position.set(0, -0.6, -2.6);
      arm.add(bucket);
      group.add(arm);
      this.arms.push(arm);
      // Umleitungstafel (blau mit gelbem Pfeil) vor der Baustelle.
      along(0.1, 1.2, 1.8, blue, 0, 2.1, -half - 4.5);
      along(0.08, 0.24, 1.0, yellow, 0, 2.25, -half - 4.56);
      along(0.08, 0.24, 0.5, yellow, 0.26, 2.25, -half - 4.56);
      along(0.08, 0.24, 0.5, yellow, -0.26, 2.25, -half - 4.56);
      along(0.12, 2.1, 0.12, dark, 0, 1.05, -half - 4.5);
      group.visible = false;
      this.groups.set(site.id, group);
      this.root.add(group);
    }
  }

  update(activeId: ConstructionSiteId | null, timeSeconds: number, focusX: number, focusZ: number, maxDistance = 185): void {
    let armIndex = 0;
    for (const site of CONSTRUCTION_SITES) {
      const group = this.groups.get(site.id);
      if (!group) continue;
      const origin = constructionSiteOrigin(site);
      const dx = origin.x - focusX;
      const dz = origin.z - focusZ;
      const visible = site.id === activeId && dx * dx + dz * dz < maxDistance * maxDistance;
      group.visible = visible;
      if (visible) {
        const arm = this.arms[armIndex];
        if (arm) arm.rotation.y = Math.sin(timeSeconds * 0.55) * 0.35;
      }
      armIndex += 1;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.clear();
    for (const geo of this.geos) geo.dispose();
    this.geos.length = 0;
    for (const mat of this.mats) mat.dispose();
    this.mats.length = 0;
    this.groups.clear();
    this.arms.length = 0;
  }
}

export class DriverLookVisuals {
  readonly root = new THREE.Group();
  private readonly bodies: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly bodyGeo: THREE.BoxGeometry;
  private readonly headGeo: THREE.BoxGeometry;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly headMat: THREE.MeshStandardMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor() {
    this.root.name = 'DriverLookVisuals';
    this.bodyGeo = new THREE.BoxGeometry(0.42, 0.9, 0.3);
    this.headGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    this.bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.05 });
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xd9a07a, roughness: 0.85, metalness: 0.05 });
    this.bodies = new THREE.InstancedMesh(this.bodyGeo, this.bodyMat, MAX_DRIVERS);
    this.heads = new THREE.InstancedMesh(this.headGeo, this.headMat, MAX_DRIVERS);
    for (const mesh of [this.bodies, this.heads]) {
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(mesh);
    }
    this.bodies.setColorAt(0, this.color.setHex(0x3b6ea5));
    this.bodies.instanceColor?.setUsage(THREE.DynamicDrawUsage);
  }

  update(cars: readonly NpcCar[], timeSeconds: number, focusX: number, focusZ: number, maxDistance = 75): void {
    let count = 0;
    const maxSq = maxDistance * maxDistance;
    for (const car of cars) {
      if (count >= MAX_DRIVERS) break;
      if (!car.active || car.state !== 'broken' || !car.driverOut) continue;
      const dx = car.x - focusX;
      const dz = car.z - focusZ;
      if (dx * dx + dz * dz > maxSq) continue;
      const fx = Math.sin(car.heading);
      const fz = Math.cos(car.heading);
      const rx = -fz;
      const rz = fx;
      const side = car.spec.width * 0.5 + 0.85;
      const look = Math.sin(timeSeconds * 0.8 + car.slot) * 0.55;
      const px = car.x + rx * side + fx * (car.spec.length * 0.12 + look);
      const pz = car.z + rz * side + fz * (car.spec.length * 0.12 + look);
      // Fahrer schaut zum Auto (leicht gedreht, schaut ab und zu umher).
      const heading = car.heading - Math.PI / 2 + Math.sin(timeSeconds * 0.6 + car.slot * 1.7) * 0.5;
      this.dummy.position.set(px, 0.95, pz);
      this.dummy.rotation.set(0, heading, 0);
      this.dummy.updateMatrix();
      this.bodies.setMatrixAt(count, this.dummy.matrix);
      this.color.setHSL(0.56 + ((car.slot * 7) % 5) * 0.04, 0.45, 0.42);
      this.bodies.setColorAt(count, this.color);
      this.dummy.position.set(px, 1.56, pz);
      this.dummy.updateMatrix();
      this.heads.setMatrixAt(count, this.dummy.matrix);
      count += 1;
    }
    this.bodies.count = count;
    this.bodies.visible = count > 0;
    this.heads.count = count;
    this.heads.visible = count > 0;
    if (count > 0) {
      this.bodies.instanceMatrix.needsUpdate = true;
      if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true;
      this.heads.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.clear();
    this.bodyGeo.dispose();
    this.headGeo.dispose();
    this.bodyMat.dispose();
    this.headMat.dispose();
    this.bodies.dispose();
    this.heads.dispose();
  }
}
