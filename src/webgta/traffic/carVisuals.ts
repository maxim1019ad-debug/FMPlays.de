import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { NpcCar } from './trafficSim';
import { TRAFFIC_CAR_KINDS, TRAFFIC_CAR_SPECS, type TrafficCarKind } from './trafficTypes';

/**
 * Darstellung der NPC-Autos mit zwei LOD-Stufen:
 * - Nah (< carFarLod): detaillierte, gepoolte Gruppen (Karosserie, Glas, Räder, Lichter, Taxischild).
 * - Fern: ein InstancedMesh je Fahrzeugart (zusammengefasste Karosserie + Kabine, Farbe je Instanz).
 * Es wird pro Frame nichts neu erzeugt.
 */

const MAX_CARS = 52;

interface NearVisual {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  bodyMeshes: THREE.Mesh[];
  color: number;
}

interface KindVisual {
  kind: TrafficCarKind;
  template: THREE.Group;
  geometries: THREE.BufferGeometry[];
  farMesh: THREE.InstancedMesh;
  farGeometry: THREE.BufferGeometry;
  farPrevCount: number;
  freeNear: THREE.Group[];
  inUse: Map<number, NearVisual>; // car.slot -> Visual
}

function box(
  geometries: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  name: string,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  geometries.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.name = name;
  return mesh;
}

export class CarVisuals {
  readonly root = new THREE.Group();
  private readonly kinds = new Map<TrafficCarKind, KindVisual>();
  private readonly colorMaterials = new Map<number, THREE.MeshStandardMaterial>();
  private readonly glassMat: THREE.MeshStandardMaterial;
  private readonly wheelMat: THREE.MeshStandardMaterial;
  private readonly headMat: THREE.MeshStandardMaterial;
  private readonly tailMat: THREE.MeshStandardMaterial;
  private readonly signMat: THREE.MeshStandardMaterial;
  private readonly farMat: THREE.MeshStandardMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private shadows = false;
  private disposed = false;

  constructor() {
    this.root.name = 'TrafficCarVisuals';
    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0x0e141c,
      metalness: 0.4,
      roughness: 0.12,
      envMapIntensity: 1.2,
    });
    this.wheelMat = new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.85, metalness: 0.1 });
    this.headMat = new THREE.MeshStandardMaterial({
      color: 0xfff2d0,
      emissive: new THREE.Color(0xfff0c8),
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    this.tailMat = new THREE.MeshStandardMaterial({
      color: 0x520808,
      emissive: new THREE.Color(0xff2014),
      emissiveIntensity: 1.4,
      roughness: 0.35,
    });
    this.signMat = new THREE.MeshStandardMaterial({
      color: 0xe8c24a,
      emissive: new THREE.Color(0xffc94a),
      emissiveIntensity: 0.9,
      roughness: 0.4,
    });
    this.farMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.3 });

    for (const kind of TRAFFIC_CAR_KINDS) {
      this.kinds.set(kind, this.buildKind(kind));
    }
  }

  private buildKind(kind: TrafficCarKind): KindVisual {
    const spec = TRAFFIC_CAR_SPECS[kind];
    const L = spec.length;
    const W = spec.width;
    const H = spec.height;
    const geometries: THREE.BufferGeometry[] = [];
    const template = new THREE.Group();
    template.name = `CarTemplate_${kind}`;
    const placeholder = this.farMat;

    let wheelRadius = Math.max(0.3, Math.min(0.48, H * 0.21));
    if (kind === 'truck') wheelRadius = 0.5;

    const isTruck = kind === 'truck';
    const isVan = kind === 'van';
    const cabinFactor = kind === 'sport' ? 0.4 : kind === 'suv' ? 0.56 : isTruck ? 0.2 : isVan ? 0.66 : 0.48;
    const cabinHeight = H * (isTruck ? 0.36 : isVan ? 0.38 : 0.33);
    const bodyLowerH = H * (isTruck ? 0.34 : 0.42);
    const floor = 0.3;

    // Unterbau / Karosserie
    if (isTruck) {
      // Fahrerhaus vorn
      template.add(
        box(geometries, W * 0.94, bodyLowerH + cabinHeight * 0.5, L * 0.24, 0, floor + (bodyLowerH + cabinHeight * 0.5) * 0.5, L * 0.3, placeholder, 'Body'),
      );
      // Ladefläche/Container hinten
      template.add(
        box(geometries, W, H * 0.72, L * 0.62, 0, floor + 0.1 + H * 0.36, -L * 0.17, placeholder, 'Body'),
      );
      // Frontscheibe
      template.add(
        box(geometries, W * 0.8, cabinHeight * 0.62, 0.06, 0, floor + bodyLowerH + cabinHeight * 0.45, L * 0.42, this.glassMat, 'Glass'),
      );
    } else {
      template.add(
        box(geometries, W, bodyLowerH, L * 0.96, 0, floor + bodyLowerH * 0.5, 0, placeholder, 'Body'),
      );
      const cabinLen = L * cabinFactor;
      const cabinY = floor + bodyLowerH + cabinHeight * 0.5 - 0.02;
      const cabinZ = kind === 'sport' ? -L * 0.07 : -L * 0.04;
      template.add(box(geometries, W * 0.82, cabinHeight, cabinLen, 0, cabinY, cabinZ, this.glassMat, 'Glass'));
      template.add(
        box(geometries, W * 0.76, H * 0.07, cabinLen * 0.84, 0, cabinY + cabinHeight * 0.5, cabinZ, placeholder, 'Body'),
      );
    }

    // Stoßstangen
    template.add(box(geometries, W * 0.96, 0.16, 0.16, 0, 0.38, L * 0.49, this.wheelMat, 'Bumper'));
    template.add(box(geometries, W * 0.96, 0.16, 0.16, 0, 0.38, -L * 0.49, this.wheelMat, 'Bumper'));

    // Räder
    const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.24, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    geometries.push(wheelGeo);
    const axleZ = spec.wheelBase * 0.5;
    const trackX = W * 0.5 - 0.1;
    for (const z of [axleZ, -axleZ]) {
      for (const x of [trackX, -trackX]) {
        const wheel = new THREE.Mesh(wheelGeo, this.wheelMat);
        wheel.position.set(x, wheelRadius, z);
        wheel.name = 'Wheel';
        template.add(wheel);
      }
    }

    // Scheinwerfer / Rücklichter
    const lightY = floor + bodyLowerH * 0.72;
    for (const x of [W * 0.5 - 0.3, -(W * 0.5 - 0.3)]) {
      template.add(box(geometries, 0.32, 0.12, 0.07, x, lightY, L * 0.48, this.headMat, 'LightFront'));
      template.add(box(geometries, 0.34, 0.11, 0.07, x, lightY + 0.04, -L * 0.48, this.tailMat, 'LightRear'));
    }
    if (kind === 'taxi') {
      template.add(box(geometries, 0.5, 0.14, 0.2, 0, H + 0.02, -L * 0.04, this.signMat, 'Sign'));
    }

    template.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = this.shadows;
        obj.receiveShadow = false;
      }
    });

    // Einfaches Fern-LOD: Karosserie + Kabine zu einer Geometrie verschmolzen.
    const farParts: THREE.BufferGeometry[] = [];
    const lower = new THREE.BoxGeometry(W, H * 0.46, L * 0.96);
    lower.translate(0, floor + H * 0.23, 0);
    farParts.push(lower);
    if (isTruck) {
      const cargo = new THREE.BoxGeometry(W, H * 0.7, L * 0.62);
      cargo.translate(0, floor + 0.1 + H * 0.35, -L * 0.17);
      farParts.push(cargo);
    } else {
      const cabin = new THREE.BoxGeometry(W * 0.82, H * 0.36, L * (cabinFactor + 0.02));
      cabin.translate(0, floor + H * 0.46 + H * 0.16, -L * 0.04);
      farParts.push(cabin);
    }
    const farGeometry = mergeGeometries(farParts, false) ?? lower;
    if (farGeometry !== lower) lower.dispose();
    for (const part of farParts) {
      if (part !== farGeometry && part !== lower) part.dispose();
    }
    const farMesh = new THREE.InstancedMesh(farGeometry, this.farMat, MAX_CARS);
    farMesh.name = `FarCars_${kind}`;
    farMesh.count = MAX_CARS;
    farMesh.frustumCulled = false;
    farMesh.castShadow = this.shadows;
    farMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_CARS; i += 1) {
      farMesh.setMatrixAt(i, zero);
      farMesh.setColorAt(i, this.tmpColor.setRGB(1, 1, 1));
    }
    farMesh.instanceMatrix.needsUpdate = true;
    if (farMesh.instanceColor) farMesh.instanceColor.needsUpdate = true;
    this.root.add(farMesh);

    return {
      kind,
      template,
      geometries,
      farMesh,
      farGeometry,
      farPrevCount: 0,
      freeNear: [],
      inUse: new Map(),
    };
  }

  private getColorMaterial(color: number): THREE.MeshStandardMaterial {
    let mat = this.colorMaterials.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.35, envMapIntensity: 1.0 });
      this.colorMaterials.set(color, mat);
    }
    return mat;
  }

  private acquireNear(kv: KindVisual, car: NpcCar): NearVisual {
    let visual = kv.inUse.get(car.slot);
    if (visual) return visual;
    let group = kv.freeNear.pop();
    if (!group) {
      group = kv.template.clone(true);
      group.name = `NpcCar_${kv.kind}`;
    }
    group.visible = true;
    this.root.add(group);
    const wheels: THREE.Mesh[] = [];
    const bodyMeshes: THREE.Mesh[] = [];
    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name === 'Wheel') wheels.push(obj);
      else if (obj.name === 'Body') bodyMeshes.push(obj);
    });
    visual = { group, wheels, bodyMeshes, color: -1 };
    kv.inUse.set(car.slot, visual);
    return visual;
  }

  private releaseNear(kv: KindVisual, slot: number): void {
    const visual = kv.inUse.get(slot);
    if (!visual) return;
    kv.inUse.delete(slot);
    this.root.remove(visual.group);
    visual.group.visible = false;
    kv.freeNear.push(visual.group);
  }

  setShadows(shadows: boolean): void {
    if (this.shadows === shadows) return;
    this.shadows = shadows;
    for (const kv of this.kinds.values()) {
      kv.farMesh.castShadow = shadows;
      kv.template.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.castShadow = shadows;
      });
      for (const visual of kv.inUse.values()) {
        visual.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.castShadow = shadows;
        });
      }
    }
  }

  /** Aktualisiert alle sichtbaren Autos. `camX/camZ` bestimmen das LOD. */
  update(cars: readonly NpcCar[], camX: number, camZ: number, farLod: number): void {
    if (this.disposed) return;
    const farSq = farLod * farLod;
    const farCounts = new Map<TrafficCarKind, number>();
    for (const kind of TRAFFIC_CAR_KINDS) farCounts.set(kind, 0);

    for (const car of cars) {
      if (!car.active) continue;
      const kv = this.kinds.get(car.kind)!;
      const dx = car.x - camX;
      const dz = car.z - camZ;
      const near = dx * dx + dz * dz < farSq;
      if (near) {
        const visual = this.acquireNear(kv, car);
        const color = car.spec.colors[car.colorIndex % car.spec.colors.length] ?? 0x888888;
        if (visual.color !== color) {
          visual.color = color;
          const mat = this.getColorMaterial(color);
          for (const mesh of visual.bodyMeshes) mesh.material = mat;
          // Schaden → dunklerer, matterer Lack.
          const soot = Math.max(0, Math.min(1, car.soot));
          mat.roughness = 0.35 + soot * 0.5;
          mat.color.setHex(color);
        }
        visual.group.position.set(car.x, 0, car.z);
        visual.group.rotation.y = car.heading;
        for (const wheel of visual.wheels) wheel.rotation.x = car.wheelSpin;
        visual.group.visible = true;
      } else {
        // Nah-Visual freigeben und in die Instanzliste aufnehmen.
        if (kv.inUse.has(car.slot)) this.releaseNear(kv, car.slot);
        const idx = farCounts.get(car.kind)!;
        if (idx >= MAX_CARS) continue;
        farCounts.set(car.kind, idx + 1);
        this.dummy.position.set(car.x, 0, car.z);
        this.dummy.rotation.set(0, car.heading, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        kv.farMesh.setMatrixAt(idx, this.dummy.matrix);
        const color = car.spec.colors[car.colorIndex % car.spec.colors.length] ?? 0x888888;
        const soot = Math.max(0, Math.min(1, car.soot));
        this.tmpColor.setHex(color).multiplyScalar(1 - soot * 0.75);
        kv.farMesh.setColorAt(idx, this.tmpColor);
      }
    }

    // Nicht mehr belegte Fern-Instanzen ausblenden.
    for (const kind of TRAFFIC_CAR_KINDS) {
      const kv = this.kinds.get(kind)!;
      const count = farCounts.get(kind)!;
      if (count > 0 || kv.farPrevCount > 0) {
        const zero = this.dummy;
        zero.position.set(0, 0, 0);
        zero.rotation.set(0, 0, 0);
        zero.scale.set(0, 0, 0);
        zero.updateMatrix();
        for (let i = count; i < kv.farPrevCount; i += 1) {
          kv.farMesh.setMatrixAt(i, zero.matrix);
        }
        kv.farMesh.instanceMatrix.needsUpdate = true;
        if (kv.farMesh.instanceColor) kv.farMesh.instanceColor.needsUpdate = true;
      }
      kv.farPrevCount = count;
    }

    // Nah-Visuals entfernter/entladener Autos freigeben.
    for (const kv of this.kinds.values()) {
      if (kv.inUse.size === 0) continue;
      for (const slot of Array.from(kv.inUse.keys())) {
        const car = cars[slot];
        if (!car || !car.active) {
          this.releaseNear(kv, slot);
          continue;
        }
        const dx = car.x - camX;
        const dz = car.z - camZ;
        if (dx * dx + dz * dz >= farSq) this.releaseNear(kv, slot);
      }
    }
  }

  hasNearVisual(slot: number): boolean {
    for (const kv of this.kinds.values()) {
      if (kv.inUse.has(slot)) return true;
    }
    return false;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    for (const kv of this.kinds.values()) {
      for (const visual of kv.inUse.values()) {
        this.root.remove(visual.group);
      }
      kv.inUse.clear();
      kv.freeNear.length = 0;
      for (const geo of kv.geometries) geo.dispose();
      kv.geometries.length = 0;
      kv.farMesh.dispose();
      kv.farGeometry.dispose();
    }
    this.kinds.clear();
    for (const mat of this.colorMaterials.values()) mat.dispose();
    this.colorMaterials.clear();
    this.glassMat.dispose();
    this.wheelMat.dispose();
    this.headMat.dispose();
    this.tailMat.dispose();
    this.signMat.dispose();
    this.farMat.dispose();
    this.root.clear();
  }
}
