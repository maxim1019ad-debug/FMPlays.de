import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AssetLibrary } from './assets';
import type { ColliderWorld } from './colliders';

/**
 * Zerstörbare Straßenmöbel: Laternen, Mülltonnen, Müllcontainer und Zaunstücke.
 *
 * Stehende Props werden als InstancedMesh je Chunk gezeichnet (0 zusätzliche Draw Calls).
 * Trifft ein Rammstoß sie (hit / hitAt), wird die Instanz ausgeblendet und ein einzelnes
 * Mesh fällt mit einem einfachen, stabilen Kipp-Modell (1 Freiheitsgrad um die Kippachse) um.
 */

export type DestructibleKind = 'lamp' | 'trashcan' | 'dumpster' | 'fence';

export interface PropKindDef {
  kind: DestructibleKind;
  height: number;
  halfWidth: number;
  halfDepth: number;
  /** Maximaler Kippwinkel in Radiant (kurz vor 90°). */
  maxTheta: number;
  /** Masse-ähnlicher Faktor: kleiner = fällt leichter/schneller. */
  inertia: number;
  /** Dichte des umgefallenen Props (Länge des liegenden Körpers) für den Kollider. */
  fallenHeight: number;
}

const PROP_DEFS: Readonly<Record<DestructibleKind, PropKindDef>> = {
  lamp: { kind: 'lamp', height: 7.2, halfWidth: 0.26, halfDepth: 0.26, maxTheta: 1.47, inertia: 1, fallenHeight: 0.5 },
  trashcan: { kind: 'trashcan', height: 1.08, halfWidth: 0.36, halfDepth: 0.36, maxTheta: 1.5, inertia: 0.6, fallenHeight: 0.7 },
  dumpster: { kind: 'dumpster', height: 1.5, halfWidth: 1.15, halfDepth: 0.72, maxTheta: 1.5, inertia: 0.85, fallenHeight: 1.5 },
  fence: { kind: 'fence', height: 1.25, halfWidth: 1.55, halfDepth: 0.12, maxTheta: 1.48, inertia: 0.5, fallenHeight: 0.3 },
};

export interface PropVisual {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** true, wenn die Geometrie prozedural (Fallback) erzeugt wurde und von der Library entsorgt wird. */
  ownedGeometry: boolean;
  ownedMaterial: boolean;
}

function mergeBoxes(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) return new THREE.BoxGeometry(0.5, 1, 0.5);
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function cylinder(rTop: number, rBottom: number, h: number, y: number, segments = 10): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
  g.translate(0, y, 0);
  return g;
}

function buildProcedural(kind: DestructibleKind): { geometry: THREE.BufferGeometry; material: THREE.Material } {
  if (kind === 'lamp') {
    const geometry = mergeBoxes([
      cylinder(0.07, 0.11, 6.6, 3.3, 8),
      box(1.3, 0.09, 0.09, 0.6, 6.62, 0),
      box(0.95, 0.16, 0.34, 1.2, 6.56, 0),
      cylinder(0.22, 0.26, 0.25, 0.125, 8),
    ]);
    const material = new THREE.MeshStandardMaterial({
      color: 0x2b3038,
      roughness: 0.45,
      metalness: 0.7,
      emissive: 0xffcf8f,
      emissiveIntensity: 0.35,
    });
    return { geometry, material };
  }
  if (kind === 'trashcan') {
    const geometry = mergeBoxes([
      cylinder(0.34, 0.3, 1.0, 0.5, 12),
      cylinder(0.37, 0.37, 0.09, 1.04, 12),
      box(0.42, 0.06, 0.08, 0, 1.11, 0),
      cylinder(0.32, 0.32, 0.06, 0.03, 12),
    ]);
    const material = new THREE.MeshStandardMaterial({ color: 0x356250, roughness: 0.55, metalness: 0.45, envMapIntensity: 0.7 });
    return { geometry, material };
  }
  if (kind === 'dumpster') {
    const geometry = mergeBoxes([
      box(2.2, 1.2, 1.36, 0, 0.72, 0),
      box(2.24, 0.14, 1.4, 0, 1.37, 0),
      box(0.18, 0.3, 1.3, -1.0, 0.15, 0),
      box(0.18, 0.3, 1.3, 1.0, 0.15, 0),
    ]);
    const material = new THREE.MeshStandardMaterial({ color: 0x3d6b52, roughness: 0.6, metalness: 0.4, envMapIntensity: 0.7 });
    return { geometry, material };
  }
  // fence: 3 m Zaunstück mit Pfosten, Holmen und Brettern
  const parts: THREE.BufferGeometry[] = [
    box(0.14, 1.3, 0.14, -1.45, 0.65, 0),
    box(0.14, 1.3, 0.14, 1.45, 0.65, 0),
    box(3.0, 0.1, 0.07, 0, 0.42, 0),
    box(3.0, 0.1, 0.07, 0, 1.0, 0),
  ];
  for (let i = 0; i < 7; i += 1) {
    parts.push(box(0.24, 1.12, 0.05, -1.2 + i * 0.4, 0.64, 0.045));
  }
  const geometry = mergeBoxes(parts);
  const material = new THREE.MeshStandardMaterial({ color: 0x9a8a70, roughness: 0.9, metalness: 0.02 });
  return { geometry, material };
}

export class PropLibrary {
  readonly visuals = new Map<DestructibleKind, PropVisual>();

  constructor(assets: AssetLibrary) {
    for (const kind of Object.keys(PROP_DEFS) as DestructibleKind[]) {
      this.visuals.set(kind, this.buildVisual(kind, assets));
    }
  }

  def(kind: DestructibleKind): PropKindDef {
    return PROP_DEFS[kind];
  }

  private buildVisual(kind: DestructibleKind, assets: AssetLibrary): PropVisual {
    const fallback = buildProcedural(kind);
    // Laternen und Mülltonnen sind als leichte Prozedur-Modelle (~150–250 Dreiecke)
    // deutlich günstiger als die Poly-Haven-Originale (4k–8k) und werden hundertfach instanziert.
    const lightKind = kind === 'lamp' || kind === 'trashcan';
    const template = lightKind
      ? undefined
      : kind === 'dumpster'
        ? assets.get('dumpster')
        : undefined;
    if (template && template.parts.length > 0) {
      const def = PROP_DEFS[kind];
      const source = template.parts[0]!;
      const geometry = source.geometry.clone();
      let sx: number;
      const sy = def.height;
      let sz: number;
      if (kind === 'lamp') {
        sx = sy * template.aspectX;
        sz = sy * template.aspectZ * 0.7;
      } else {
        sx = (def.halfWidth * 2) / template.aspectX;
        sz = (def.halfDepth * 2) / template.aspectZ;
        // Echte Modelle haben oft ein anderes Seitenverhältnis: Breite/Tiefe auf den Kollider begrenzen.
        const maxSpan = Math.max(def.halfWidth, def.halfDepth) * 2;
        sx = Math.min(sx, maxSpan);
        sz = Math.min(sz, maxSpan);
      }
      geometry.applyMatrix4(new THREE.Matrix4().makeScale(sx, sy, sz));
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      // Fallback-Geometrie nicht mehr nötig.
      fallback.geometry.dispose();
      fallback.material.dispose();
      return { geometry, material: source.material as THREE.Material, ownedGeometry: true, ownedMaterial: false };
    }
    return { ...fallback, ownedGeometry: true, ownedMaterial: true };
  }

  dispose(): void {
    for (const visual of this.visuals.values()) {
      if (visual.ownedGeometry) visual.geometry.dispose();
      if (visual.ownedMaterial) visual.material.dispose();
    }
    this.visuals.clear();
  }
}

/* ------------------------------------------------------------------ Physik / System */

export type PropState = 'standing' | 'falling' | 'fallen';

export interface DestructibleProp {
  id: string;
  kind: DestructibleKind;
  owner: string;
  x: number;
  z: number;
  yaw: number;
  baseY: number;
  state: PropState;
  colliderId: string;
  fallenColliderId: string | null;
  /** Kipprichtung (normiert) und Kippwinkel/Fallgeschwindigkeit. */
  dirX: number;
  dirZ: number;
  theta: number;
  omega: number;
  time: number;
  /** Stehende Darstellung in der InstancedMesh des Chunks. */
  instanceMesh: THREE.InstancedMesh | null;
  instanceIndex: number;
  /** Physisches Mesh während des Fallens / danach. */
  mesh: THREE.Mesh | null;
}

export interface PropStats {
  total: number;
  standing: number;
  falling: number;
  fallen: number;
}

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

export class DestructiblePropSystem {
  readonly root = new THREE.Group();
  private readonly props = new Map<string, DestructibleProp>();
  private readonly colliderToProp = new Map<string, DestructibleProp>();
  private readonly falling: DestructibleProp[] = [];
  private readonly qYaw = new THREE.Quaternion();
  private readonly qTip = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private nextId = 1;

  constructor(
    private readonly colliders: ColliderWorld,
    private readonly library: PropLibrary,
  ) {
    this.root.name = 'Destructibles';
  }

  get propCount(): number {
    return this.props.size;
  }

  stats(): PropStats {
    let standing = 0;
    let falling = 0;
    let fallen = 0;
    for (const prop of this.props.values()) {
      if (prop.state === 'standing') standing += 1;
      else if (prop.state === 'falling') falling += 1;
      else fallen += 1;
    }
    return { total: this.props.size, standing, falling, fallen };
  }

  getProp(id: string): DestructibleProp | undefined {
    return this.props.get(id);
  }

  /** Registriert ein stehendes Prop und seinen Kollisionskasten. */
  addStanding(
    kind: DestructibleKind,
    x: number,
    z: number,
    yaw: number,
    baseY: number,
    owner: string,
    instanceMesh: THREE.InstancedMesh,
    instanceIndex: number,
  ): DestructibleProp {
    const def = this.library.def(kind);
    const swapped = Math.abs(Math.sin(yaw)) > 0.5;
    const hw = swapped ? def.halfDepth : def.halfWidth;
    const hd = swapped ? def.halfWidth : def.halfDepth;
    const box = {
      minX: x - hw,
      maxX: x + hw,
      minY: baseY,
      maxY: baseY + def.height,
      minZ: z - hd,
      maxZ: z + hd,
    };
    const prop: DestructibleProp = {
      id: `prop-${this.nextId++}`,
      kind,
      owner,
      x,
      z,
      yaw,
      baseY,
      state: 'standing',
      colliderId: '',
      fallenColliderId: null,
      dirX: 0,
      dirZ: 0,
      theta: 0,
      omega: 0,
      time: 0,
      instanceMesh,
      instanceIndex,
      mesh: null,
    };
    prop.colliderId = this.colliders.add(box, 'prop', owner);
    this.props.set(prop.id, prop);
    this.colliderToProp.set(prop.colliderId, prop);
    return prop;
  }

  /**
   * Rammstoß gegen ein Prop. `dirX/dirZ` ist die Stoßrichtung (z. B. Fahrtrichtung),
   * `strength` die Stärke (z. B. Aufprallgeschwindigkeit in m/s). Liefert true, wenn das Prop fällt.
   */
  hit(propId: string, dirX: number, dirZ: number, strength: number): boolean {
    if (!(strength >= 0.25)) return false;
    const prop = this.props.get(propId);
    if (!prop || prop.state !== 'standing') return false;
    const len = Math.hypot(dirX, dirZ);
    let dx = len > 1e-4 ? dirX / len : 1;
    let dz = len > 1e-4 ? dirZ / len : 0;

    const visual = this.library.visuals.get(prop.kind);
    if (!visual) return false;
    const def = this.library.def(prop.kind);

    // Instanz ausblenden.
    if (prop.instanceMesh) {
      prop.instanceMesh.setMatrixAt(prop.instanceIndex, ZERO_MATRIX);
      prop.instanceMesh.instanceMatrix.needsUpdate = true;
    }
    prop.instanceMesh = null;

    // Stehender Kollider aus, neues Einzel-Mesh rein.
    this.colliders.setActive(prop.colliderId, false);
    const mesh = new THREE.Mesh(visual.geometry, visual.material);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.position.set(prop.x, prop.baseY, prop.z);
    this.qYaw.setFromAxisAngle(this.up, prop.yaw);
    mesh.quaternion.copy(this.qYaw);
    mesh.matrixAutoUpdate = true;
    this.root.add(mesh);
    prop.mesh = mesh;

    prop.dirX = dx;
    prop.dirZ = dz;
    prop.theta = 0;
    prop.time = 0;
    prop.omega = Math.min(4.2, 0.9 + strength * 0.55) / Math.max(0.35, def.inertia);
    prop.state = 'falling';
    this.falling.push(prop);
    return true;
  }

  /** Trifft alle stehenden Props im Umkreis (nutzt die Kollisionswelt, schnelle Abfrage). */
  hitAt(x: number, z: number, radius: number, dirX: number, dirZ: number, strength: number): number {
    const boxes = this.colliders.queryCircle(x, z, radius, 'prop');
    let hitCount = 0;
    for (const box of boxes) {
      const prop = this.colliderToProp.get(box.id);
      if (!prop || prop.state !== 'standing') continue;
      if (this.hit(prop.id, dirX, dirZ, strength)) hitCount += 1;
    }
    return hitCount;
  }

  /** Treffer über eine Kollider-ID (z. B. wenn ein Fahrzeug direkt einen Prop-Kasten getroffen hat). */
  hitCollider(colliderId: string, dirX: number, dirZ: number, strength: number): boolean {
    const prop = this.colliderToProp.get(colliderId);
    return prop ? this.hit(prop.id, dirX, dirZ, strength) : false;
  }

  update(dt: number): void {
    if (this.falling.length === 0) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) return;

    for (let i = this.falling.length - 1; i >= 0; i -= 1) {
      const prop = this.falling[i]!;
      const def = this.library.def(prop.kind);
      const mesh = prop.mesh;
      if (!mesh) {
        this.falling.splice(i, 1);
        continue;
      }
      // Kipp-Beschleunigung: je höher das Prop, desto gemächlicher fällt es.
      const gravityTip = (1.25 * 9.81) / Math.max(0.8, def.height);
      const alpha = Math.min(9, gravityTip * (0.3 + Math.sin(prop.theta)) / Math.max(0.35, def.inertia));
      prop.omega = Math.max(-7, Math.min(7, prop.omega + alpha * step));
      prop.theta += prop.omega * step;
      prop.time += step;

      if (prop.theta >= def.maxTheta) {
        prop.theta = def.maxTheta;
        if (prop.omega > 1.5 && prop.time < 3) {
          // Ein kleiner, gedämpfter Aufpraller – danach liegt es.
          prop.omega = -prop.omega * 0.18;
        } else {
          this.settle(prop);
          this.falling.splice(i, 1);
        }
      } else if (prop.time > 7) {
        this.settle(prop);
        this.falling.splice(i, 1);
      }

      // Kippachse = (dz, 0, -dx), damit kippt die Hochachse in Stoßrichtung.
      this.axis.set(prop.dirZ, 0, -prop.dirX);
      this.qTip.setFromAxisAngle(this.axis, prop.theta);
      mesh.quaternion.copy(this.qTip).multiply(this.qYaw);
      mesh.position.set(prop.x, prop.baseY, prop.z);
    }
  }

  private settle(prop: DestructibleProp): void {
    prop.state = 'fallen';
    prop.theta = this.library.def(prop.kind).maxTheta;
    const def = this.library.def(prop.kind);
    const reach = def.height * 0.9;
    const ex = prop.x + prop.dirX * reach;
    const ez = prop.z + prop.dirZ * reach;
    const pad = Math.max(def.halfWidth, def.halfDepth) * 0.9;
    const box = {
      minX: Math.min(prop.x, ex) - pad,
      maxX: Math.max(prop.x, ex) + pad,
      minY: prop.baseY,
      maxY: prop.baseY + def.fallenHeight,
      minZ: Math.min(prop.z, ez) - pad,
      maxZ: Math.max(prop.z, ez) + pad,
    };
    prop.fallenColliderId = this.colliders.add(box, 'prop', prop.owner);
  }

  /** Entfernt alle Props eines Chunks (beim Entladen). Die Kollider räumt der ColliderWorld auf. */
  removeByOwner(owner: string): void {
    for (const [id, prop] of Array.from(this.props.entries())) {
      if (prop.owner !== owner) continue;
      if (prop.mesh && prop.mesh.parent === this.root) this.root.remove(prop.mesh);
      this.colliderToProp.delete(prop.colliderId);
      this.props.delete(id);
    }
    for (let i = this.falling.length - 1; i >= 0; i -= 1) {
      if (this.falling[i]!.owner === owner) this.falling.splice(i, 1);
    }
  }

  dispose(): void {
    for (const prop of this.props.values()) {
      if (prop.mesh && prop.mesh.parent === this.root) this.root.remove(prop.mesh);
    }
    this.props.clear();
    this.colliderToProp.clear();
    this.falling.length = 0;
  }
}
