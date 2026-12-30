import * as THREE from 'three';
import type { VehicleSpec } from '../sim/vehicles.ts';

export interface VehicleVisual {
  id: VehicleSpec['id'];
  /** Wurzel in der Szene: Position und Gieren kommen aus der Physik. */
  root: THREE.Group;
  /** Neigung (Wheelie, Nicken, Wanken) relativ zur Wurzel. */
  tilt: THREE.Group;
  spec: VehicleSpec;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  steerNode: THREE.Object3D | null;
  steerAxis: THREE.Vector3;
  headlights: THREE.SpotLight[];
  setHeadlights(on: boolean): void;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

function upgradeStandard(material: THREE.MeshStandardMaterial, kind: 'paint' | 'glass' | 'chrome'): THREE.Material {
  if (kind === 'glass') {
    const glass = material.clone();
    glass.transparent = true;
    glass.opacity = 0.4;
    glass.depthWrite = false;
    glass.color.setRGB(0.05, 0.08, 0.12);
    glass.roughness = 0.05;
    glass.metalness = 0.35;
    glass.envMapIntensity = 2.4;
    glass.side = THREE.DoubleSide;
    return glass;
  }
  if (kind === 'chrome') {
    const chrome = material.clone();
    chrome.envMapIntensity = 1.8;
    chrome.roughness = Math.min(chrome.roughness, 0.32);
    if (chrome.metalness < 0.5) chrome.metalness = 0.6;
    return chrome;
  }
  // MeshPhysicalMaterial.copy verlangt eine Physical-Vorlage, darum die Werte einzeln übernehmen.
  const paint = new THREE.MeshPhysicalMaterial();
  paint.name = material.name;
  paint.color.copy(material.color);
  paint.map = material.map;
  paint.normalMap = material.normalMap;
  paint.normalScale.copy(material.normalScale);
  paint.normalMapType = material.normalMapType;
  paint.roughnessMap = material.roughnessMap;
  paint.metalnessMap = material.metalnessMap;
  paint.aoMap = material.aoMap;
  paint.aoMapIntensity = material.aoMapIntensity;
  paint.emissiveMap = material.emissiveMap;
  paint.emissive.copy(material.emissive);
  paint.emissiveIntensity = material.emissiveIntensity;
  paint.metalness = material.metalness;
  paint.opacity = material.opacity;
  paint.transparent = material.transparent;
  paint.alphaTest = material.alphaTest;
  paint.side = material.side;
  paint.envMapIntensity = 1.25;
  paint.roughness = Math.max(0.22, (material.roughness ?? 0.6) * 0.8);
  paint.clearcoat = 1;
  paint.clearcoatRoughness = 0.06;
  paint.needsUpdate = true;
  return paint;
}

function classifyMaterial(name: string): 'paint' | 'glass' | 'chrome' | null {
  const lower = name.toLowerCase();
  if (lower.includes('window') || lower.includes('glass')) return 'glass';
  if (lower.includes('body_pbr') || lower.includes('paint') || lower.includes('seat_walnut')) return 'paint';
  if (lower.includes('metal') || lower.includes('chrome') || lower.includes('rim') || lower.includes('hubcap') || lower.includes('engine')) return 'chrome';
  return null;
}

function capsuleBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material, radial = 10): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = Math.max(0.02, dir.length() - radius * 1.4);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 5, radial), material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

/** Einfacher, aber stimmiger Fahrer für das Motorrad (kein echtes Vorbild). */
function buildRider(): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'rider';
  const jacket = new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.48, metalness: 0.12 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xd9902a, roughness: 0.42, metalness: 0.15 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x17191e, roughness: 0.78 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.6 });
  const helmet = new THREE.MeshPhysicalMaterial({ color: 0x2a2e36, roughness: 0.22, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05 });
  const visor = new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, roughness: 0.04, metalness: 0.9, clearcoat: 1 });
  const gloves = new THREE.MeshStandardMaterial({ color: 0x121317, roughness: 0.55 });
  const materials = [jacket, stripe, pants, boots, helmet, visor, gloves];
  const geometries: THREE.BufferGeometry[] = [];
  const add = (mesh: THREE.Mesh) => {
    group.add(mesh);
    return mesh;
  };
  const cap = (a: [number, number, number], b: [number, number, number], r: number, mat: THREE.Material, radial = 10) => {
    const mesh = capsuleBetween(new THREE.Vector3(...a), new THREE.Vector3(...b), r, mat, radial);
    geometries.push(mesh.geometry);
    add(mesh);
    return mesh;
  };

  // Rumpf: Sitzposition leicht nach vorn gebeugt.
  cap([0, 0.98, -0.26], [0, 1.38, 0.03], 0.18, jacket, 12);
  // Bruststreifen
  cap([0, 1.24, -0.085], [0, 1.31, -0.04], 0.183, stripe, 12);
  // Kopf und Helm
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.158, 20, 14), helmet);
  head.position.set(0, 1.62, 0.1);
  head.scale.set(1, 1.04, 1.08);
  head.castShadow = true;
  geometries.push(head.geometry);
  add(head);
  const visorMesh = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 10, Math.PI * 0.72, Math.PI * 0.56, Math.PI * 0.34, Math.PI * 0.3), visor);
  visorMesh.position.copy(head.position);
  visorMesh.scale.copy(head.scale);
  visorMesh.rotation.y = -Math.PI / 2;
  add(visorMesh);
  geometries.push(visorMesh.geometry);

  for (const side of [-1, 1]) {
    // Arme zum Lenker
    cap([side * 0.21, 1.36, 0.03], [side * 0.3, 1.16, 0.22], 0.062, jacket);
    cap([side * 0.3, 1.16, 0.22], [side * 0.3, 1.04, 0.44], 0.055, jacket);
    cap([side * 0.3, 1.04, 0.44], [side * 0.3, 1.03, 0.5], 0.06, gloves, 8);
    // Beine zu den Fußrasten
    cap([side * 0.13, 0.96, -0.22], [side * 0.23, 0.74, 0.1], 0.088, pants);
    cap([side * 0.23, 0.74, 0.1], [side * 0.25, 0.44, -0.04], 0.075, pants);
    cap([side * 0.25, 0.42, -0.06], [side * 0.25, 0.4, 0.08], 0.07, boots, 8);
  }

  return {
    group,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/** Bereitet ein geladenes GLB fürs Spiel auf: Lack, Glas, Räder, Lenkung, Scheinwerfer. */
export function buildVehicleVisual(spec: VehicleSpec, scene: THREE.Group): VehicleVisual {
  const root = new THREE.Group();
  root.name = `vehicle-${spec.id}`;
  const tilt = new THREE.Group();
  root.add(tilt);

  const model = scene;
  tilt.add(model);

  const upgraded = new Map<THREE.Material, THREE.Material>();
  const ownMaterials: THREE.Material[] = [];
  const windowsNode = model.getObjectByName(`${spec.nodePrefix}_windows`);

  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const inWindows = windowsNode ? isDescendant(mesh, windowsNode) : false;
    mesh.castShadow = !inWindows;
    mesh.receiveShadow = false;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = mats.map((mat) => {
      if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return mat;
      const kind = inWindows ? 'glass' : classifyMaterial(mat.name ?? '');
      if (!kind) return mat;
      let replacement = upgraded.get(mat);
      if (!replacement) {
        replacement = upgradeStandard(mat as THREE.MeshStandardMaterial, kind);
        upgraded.set(mat, replacement);
        ownMaterials.push(replacement);
      }
      return replacement;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
  });

  // Modell auf den Boden setzen (tiefster Punkt auf y = 0).
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.005) {
    model.position.y -= box.min.y;
  }

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  let steerNode: THREE.Object3D | null = null;
  const steerAxis = new THREE.Vector3(0, 0.899, -0.438).normalize();

  const byName = (name: string) => model.getObjectByName(name) ?? null;

  if (spec.kind === 'car') {
    const front = ['fl', 'fr'].map((suffix) => byName(`${spec.nodePrefix}_wheel_${suffix}`));
    const rear = ['rl', 'rr'].map((suffix) => byName(`${spec.nodePrefix}_wheel_${suffix}`));
    for (const wheel of front) {
      if (!wheel || !wheel.parent) continue;
      const parent = wheel.parent;
      const pivot = new THREE.Group();
      pivot.name = `${wheel.name}-pivot`;
      pivot.position.copy(wheel.position);
      parent.add(pivot);
      pivot.add(wheel);
      wheel.position.set(0, 0, 0);
      frontPivots.push(pivot);
      wheels.push(wheel);
    }
    for (const wheel of rear) {
      if (wheel) wheels.push(wheel);
    }
  } else {
    const frontWheel = byName(`${spec.nodePrefix}_wheel_front`);
    const rearWheel = byName(`${spec.nodePrefix}_wheel_rear`);
    steerNode = byName(`${spec.nodePrefix}_steering`);
    if (steerNode && frontWheel) {
      // Vorderrad hängt an der Lenkachse, damit es mit dem Lenker mitdreht.
      steerNode.attach(frontWheel);
    }
    if (frontWheel) wheels.push(frontWheel);
    if (rearWheel) wheels.push(rearWheel);
    const rider = buildRider();
    tilt.add(rider.group);
    const riderDispose = rider.dispose;
    const previousDispose = ownMaterials.length;
    ownMaterials.push({ dispose: riderDispose } as unknown as THREE.Material);
    void previousDispose;
  }

  // Scheinwerfer für die Abendstimmung.
  const headlights: THREE.SpotLight[] = [];
  const beamColor = 0xfff0d2;
  const lampPositions: Array<[number, number, number]> = spec.kind === 'car' ? [[-0.62, 0.82, 1.95], [0.62, 0.82, 1.95]] : [[0, 0.95, 0.72]];
  for (const pos of lampPositions) {
    const light = new THREE.SpotLight(beamColor, 0, 70, 0.46, 0.6, 1.4);
    light.position.set(pos[0], pos[1], pos[2]);
    light.target.position.set(pos[0] * 0.4, 0.25, 26);
    light.visible = false;
    light.castShadow = false;
    tilt.add(light);
    tilt.add(light.target);
    headlights.push(light);
  }
  const setHeadlights = (on: boolean) => {
    for (const light of headlights) {
      light.visible = on;
      light.intensity = on ? (spec.kind === 'car' ? 950 : 700) : 0;
    }
  };

  return {
    id: spec.id,
    root,
    tilt,
    spec,
    wheels,
    frontPivots,
    steerNode,
    steerAxis,
    headlights,
    setHeadlights,
    dispose: () => {
      for (const mat of ownMaterials) mat.dispose();
      root.removeFromParent();
    },
  };
}

function isDescendant(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}
