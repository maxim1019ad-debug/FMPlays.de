import * as THREE from 'three';
import type { VehicleSpec } from '../sim/vehicles.ts';

export interface VehicleVisual {
  id: VehicleSpec['id'];
  /** Wurzel in der Szene: Position und Gieren kommen aus der Physik. */
  root: THREE.Group;
  /** Neigung (Wheelie, Nicken, Wanken) relativ zur Wurzel. */
  tilt: THREE.Group;
  spec: VehicleSpec;
  /** Roll-Pivots aller Raeder (drehen sich um X). */
  wheels: THREE.Object3D[];
  /** Lenk-Pivots der Vorderraeder (drehen sich um Y). */
  frontPivots: THREE.Object3D[];
  steerNode: THREE.Object3D | null;
  steerAxis: THREE.Vector3;
  headlights: THREE.SpotLight[];
  setHeadlights(on: boolean): void;
  setBrake(on: boolean): void;
  setPaint(color: number | null): void;
  /** Cockpit-Innenraum zeigen und das Aussenmodell ausblenden. */
  setCockpit(on: boolean): void;
  /** Lenkrad im Cockpit drehen. */
  setSteer(angle: number): void;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

function capsuleBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material, radial = 10): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = Math.max(0.02, dir.length() - radius * 1.4);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 5, radial), material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

/** Einfacher Fahrer fuer das Motorrad (kein echtes Vorbild). */
function buildRider(): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'rider';
  const jacket = new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.48, metalness: 0.12 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0x2f6b4b, roughness: 0.42, metalness: 0.15 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x17191e, roughness: 0.78 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.6 });
  const helmet = new THREE.MeshPhysicalMaterial({ color: 0x2a2e36, roughness: 0.22, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05 });
  const visor = new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, roughness: 0.04, metalness: 0.9, clearcoat: 1 });
  const gloves = new THREE.MeshStandardMaterial({ color: 0x121317, roughness: 0.55 });
  const materials = [jacket, stripe, pants, boots, helmet, visor, gloves];
  const geometries: THREE.BufferGeometry[] = [];
  const cap = (a: [number, number, number], b: [number, number, number], r: number, mat: THREE.Material, radial = 10) => {
    const mesh = capsuleBetween(new THREE.Vector3(...a), new THREE.Vector3(...b), r, mat, radial);
    geometries.push(mesh.geometry);
    group.add(mesh);
    return mesh;
  };
  cap([0, 0.98, -0.26], [0, 1.38, 0.03], 0.18, jacket, 12);
  cap([0, 1.24, -0.085], [0, 1.31, -0.04], 0.183, stripe, 12);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.158, 20, 14), helmet);
  head.position.set(0, 1.62, 0.1);
  head.scale.set(1, 1.04, 1.08);
  head.castShadow = true;
  geometries.push(head.geometry);
  group.add(head);
  const visorMesh = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 10, Math.PI * 0.72, Math.PI * 0.56, Math.PI * 0.34, Math.PI * 0.3), visor);
  visorMesh.position.copy(head.position);
  visorMesh.scale.copy(head.scale);
  visorMesh.rotation.y = -Math.PI / 2;
  group.add(visorMesh);
  geometries.push(visorMesh.geometry);
  for (const side of [-1, 1]) {
    cap([side * 0.21, 1.36, 0.03], [side * 0.3, 1.16, 0.22], 0.062, jacket);
    cap([side * 0.3, 1.16, 0.22], [side * 0.3, 1.04, 0.44], 0.055, jacket);
    cap([side * 0.3, 1.04, 0.44], [side * 0.3, 1.03, 0.5], 0.06, gloves, 8);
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

function isDescendant(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

/** Bereitet ein echtes GLB fuer das Spiel auf: Lack, Raeder, Licht, Kontaktschatten. */
export function buildVehicleVisual(spec: VehicleSpec, scene: THREE.Group): VehicleVisual {
  const root = new THREE.Group();
  root.name = `vehicle-${spec.id}`;
  const tilt = new THREE.Group();
  root.add(tilt);

  const model = scene;
  if (spec.visualScale) model.scale.set(spec.visualScale[0], spec.visualScale[1], spec.visualScale[2]);
  if (spec.modelRotY) model.rotation.y = spec.modelRotY;
  tilt.add(model);

  const ownMaterials: THREE.Material[] = [];
  const ownGeometries: THREE.BufferGeometry[] = [];
  const paintMats: Array<{ mat: THREE.MeshStandardMaterial; base: THREE.Color }> = [];
  const paintMaterials = new Set((spec.paintMaterials ?? []).map((n) => n.toLowerCase()));

  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    // v1.14: Performance – Fahrzeugmodelle werfen keinen eigenen Schatten mehr (der Kontaktschatten unten reicht),
    // sonst kostet jedes Detail-Modell im Schattenlauf noch einmal 100+ Draw-Calls und ~130k Dreiecke.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = mats.map((rawMat) => {
      const mat = rawMat as THREE.MeshStandardMaterial;
      if (!mat || !mat.isMeshStandardMaterial) return rawMat;
      const name = mat.name ?? '';
      const lower = name.toLowerCase();
      const isPaint = lower.startsWith('paint_') || paintMaterials.has(lower) || (spec.paintMaterials?.length && lower.includes('carrosserie'));
      if (!isPaint) return rawMat;
      // Eigenes Lack-Material, damit Werkstatt und Gegner-Lacke unabhaengig faerben.
      const paint = mat.clone();
      paint.envMapIntensity = 1.2;
      if ((paint as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
        const pm = paint as THREE.MeshPhysicalMaterial;
        pm.clearcoat = Math.max(pm.clearcoat ?? 0, 0.85);
        pm.clearcoatRoughness = Math.min(pm.clearcoatRoughness ?? 0.08, 0.08);
      }
      ownMaterials.push(paint);
      if (spec.paint !== undefined) paint.color.set(spec.paint);
      paintMats.push({ mat: paint, base: paint.color.clone() });
      return paint;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
  });

  // Modell auf den Boden setzen (tiefster Punkt auf y = 0).
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.005) model.position.y -= box.min.y;
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  const boxW = Math.max(0.5, box.max.x - box.min.x);
  const boxL = Math.max(0.5, box.max.z - box.min.z);
  const boxH = Math.max(0.5, box.max.y - box.min.y);
  const isCar = spec.kind === 'car';

  // Kontaktschatten unter dem Fahrzeug.
  {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(geo, mat);
    shadow.scale.set(boxW * 1.18, 1, boxL * 1.1);
    shadow.position.set((box.min.x + box.max.x) / 2, 0.025, (box.min.z + box.max.z) / 2);
    shadow.renderOrder = 1;
    shadow.name = 'contact-shadow';
    root.add(shadow);
    ownGeometries.push(geo);
    ownMaterials.push(mat);
  }

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  let steerNode: THREE.Object3D | null = null;
  const steerAxis = new THREE.Vector3(0, 1, 0).normalize();
  const byName = (name: string) => model.getObjectByName(name) ?? null;
  tilt.updateMatrixWorld(true);

  const wrapWheel = (node: THREE.Object3D | null, steer: boolean) => {
    if (!node) return;
    const centerW = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
    const centerL = tilt.worldToLocal(centerW.clone());
    const steerPivot = new THREE.Group();
    steerPivot.position.copy(centerL);
    const rollPivot = new THREE.Group();
    steerPivot.add(rollPivot);
    tilt.add(steerPivot);
    tilt.updateMatrixWorld(true);
    rollPivot.attach(node);
    wheels.push(rollPivot);
    if (steer) frontPivots.push(steerPivot);
  };

  if (isCar) {
    let names: { fl: string; fr: string; rl: string; rr: string } | null = spec.wheelNames
      ? { ...spec.wheelNames }
      : { fl: 'Wheel_FL', fr: 'Wheel_FR', rl: 'Wheel_RL', rr: 'Wheel_RR' };
    let nodes: Array<THREE.Object3D | null> = [byName(names.fl), byName(names.fr), byName(names.rl), byName(names.rr)];
    if (nodes.every((n) => !n)) {
      // Modelle ohne einheitliche Radnamen (z. B. Pickup): Radgruppen ueber ihre Mitte finden.
      const groups: THREE.Object3D[] = [];
      model.traverse((o) => {
        if (/^roda\.\d+_\d+$/.test(o.name)) groups.push(o);
      });
      if (groups.length >= 4) {
        const withCenter = groups.map((g) => ({ g, c: new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3()) }));
        withCenter.sort((a, b) => b.c.z - a.c.z);
        const front = withCenter.slice(0, 2).sort((a, b) => a.c.x - b.c.x);
        const rear = withCenter.slice(2, 4).sort((a, b) => a.c.x - b.c.x);
        nodes = [front[0]?.g ?? null, front[1]?.g ?? null, rear[0]?.g ?? null, rear[1]?.g ?? null];
        names = { fl: 'auto', fr: 'auto', rl: 'auto', rr: 'auto' };
      }
    }
    void names;
    wrapWheel(nodes[0] ?? null, true);
    wrapWheel(nodes[1] ?? null, true);
    wrapWheel(nodes[2] ?? null, false);
    wrapWheel(nodes[3] ?? null, false);
  } else {
    const frontWheel = byName('Wheel_Front') ?? byName('Wheel_FR');
    const rearWheel = byName('Wheel_Rear') ?? byName('Wheel_RL');
    steerNode = byName('Fork');
    wrapWheel(frontWheel, true);
    wrapWheel(rearWheel, false);
    const rider = buildRider();
    tilt.add(rider.group);
    ownMaterials.push({ dispose: rider.dispose } as unknown as THREE.Material);
  }

  // Scheinwerfer: ein SpotLight pro Fahrzeug. Kein additiver Leuchtkegel mehr:
  // der war zusammen mit Bloom und Tonemapping fuer den weissen Schleier am Handy verantwortlich.
  const beamColor = 0xfff0d2;
  const headlight = new THREE.SpotLight(beamColor, 0, 85, 0.62, 0.75, 1.4);
  headlight.position.set(0, isCar ? 0.85 : 0.95, boxL * 0.36);
  headlight.target.position.set(0, 0.15, boxL * 0.36 + 28);
  headlight.visible = false;
  headlight.castShadow = false;
  tilt.add(headlight);
  tilt.add(headlight.target);
  const beamIntensity = isCar ? 420 : 280;

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x2a0404,
    emissive: 0xff1d0d,
    emissiveIntensity: 0.4,
    roughness: 0.35,
    metalness: 0.1,
  });
  ownMaterials.push(brakeMat);

  const headlights: THREE.SpotLight[] = [headlight];
  const setHeadlights = (on: boolean) => {
    headlight.visible = on;
    headlight.intensity = on ? beamIntensity : 0;
  };
  const setBrake = (on: boolean) => {
    brakeMat.emissiveIntensity = on ? 3.4 : 0.4;
  };
  const setPaint = (color: number | null) => {
    for (const entry of paintMats) {
      if (color === null) entry.mat.color.copy(entry.base);
      else entry.mat.color.set(color);
    }
  };

  // ---------- Cockpit-Innenraum (Lenkrad, Armaturenbrett, Anzeigen) ----------
  const cockpit = new THREE.Group();
  cockpit.name = 'cockpit-interior';
  cockpit.visible = false;
  tilt.add(cockpit);
  let cockpitWheel: THREE.Group | null = null;
  if (isCar) {
    const cc = spec.cockpitCamera;
    const dashMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.85, metalness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.6, metalness: 0.25 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffb24a });
    const glowCool = new THREE.MeshBasicMaterial({ color: 0x7fd6ff });
    const needleMat = new THREE.MeshBasicMaterial({ color: 0xff5a3a });
    ownMaterials.push(dashMat, trimMat, glowMat, glowCool, needleMat);
    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const g = new THREE.BoxGeometry(w, h, d);
      ownGeometries.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      cockpit.add(m);
      return m;
    };
    const dashY = cc[1] - 0.24;
    const dashZ = cc[2] + 0.78;
    addBox(1.42, 0.2, 0.34, -0.05, dashY, dashZ, dashMat); // Armaturentafel
    addBox(1.5, 0.045, 0.42, -0.05, dashY + 0.11, dashZ, trimMat); // Oberkante
    addBox(0.22, 0.46, 0.16, -0.56, cc[1] - 0.56, dashZ - 0.3, dashMat); // Mittelkonsole
    addBox(0.86, 0.012, 0.012, 0.05, dashY + 0.05, dashZ - 0.172, trimMat); // Zierleiste
    // Tacho und Drehzahlmesser (leuchtende Rundinstrumente, ueber dem Lenkrad sichtbar).
    for (const [dx, color] of [[cc[0] - 0.12, glowMat], [cc[0] + 0.12, glowCool]] as Array<[number, THREE.Material]>) {
      const dial = new THREE.Mesh(new THREE.CircleGeometry(0.062, 24), color);
      ownGeometries.push(dial.geometry);
      dial.position.set(dx, cc[1] - 0.02, dashZ - 0.171);
      dial.rotation.y = Math.PI;
      cockpit.add(dial);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), dashMat);
      ownGeometries.push(inner.geometry);
      inner.position.set(dx, cc[1] - 0.02, dashZ - 0.174);
      inner.rotation.y = Math.PI;
      cockpit.add(inner);
      const needle = addBox(0.008, 0.044, 0.006, dx, cc[1] - 0.006, dashZ - 0.178, needleMat);
      needle.rotation.z = dx < cc[0] ? 0.6 : -0.8;
    }
    // Kleiner mittiger Info-Streifen zwischen den Instrumenten.
    addBox(0.08, 0.03, 0.01, cc[0], cc[1] - 0.025, dashZ - 0.176, glowCool);
    // Lenkrad: Kranz, Speichen, Nabe.
    cockpitWheel = new THREE.Group();
    cockpitWheel.position.set(cc[0], cc[1] - 0.15, cc[2] + 0.47);
    cockpitWheel.rotation.x = -0.34;
    const rimGeo = new THREE.TorusGeometry(0.15, 0.02, 10, 28);
    ownGeometries.push(rimGeo);
    const rim = new THREE.Mesh(rimGeo, trimMat);
    cockpitWheel.add(rim);
    const spokeGeo = new THREE.BoxGeometry(0.02, 0.13, 0.018);
    ownGeometries.push(spokeGeo);
    for (const ang of [0, Math.PI * 0.66, Math.PI * 1.34]) {
      const sp = new THREE.Mesh(spokeGeo, trimMat);
      sp.position.set(Math.sin(ang) * 0.065, -Math.cos(ang) * 0.065, 0);
      sp.rotation.z = -ang;
      cockpitWheel.add(sp);
    }
    const hubGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.03, 16);
    hubGeo.rotateX(Math.PI / 2);
    ownGeometries.push(hubGeo);
    cockpitWheel.add(new THREE.Mesh(hubGeo, dashMat));
    cockpit.add(cockpitWheel);
    // Sonnenblende oben, damit der Blick wie durch die Windschutzscheibe wirkt.
    addBox(1.4, 0.06, 0.04, -0.05, cc[1] + 0.3, cc[2] + 0.62, dashMat);
  }
  const setCockpit = (on: boolean) => {
    const show = on && isCar;
    cockpit.visible = show;
    model.visible = !show;
  };
  const setSteer = (angle: number) => {
    if (cockpitWheel) cockpitWheel.rotation.z = -angle * 2.2;
  };

  void boxH;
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
    setBrake,
    setPaint,
    setCockpit,
    setSteer,
    dispose: () => {
      for (const geo of ownGeometries) geo.dispose();
      for (const mat of ownMaterials) mat.dispose();
      root.removeFromParent();
    },
  };
}
