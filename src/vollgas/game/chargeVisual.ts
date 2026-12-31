import * as THREE from 'three';
import type { VollgasAssets } from './assets.ts';
import { CHARGING_STATIONS, type ChargingStation } from '../sim/electric.ts';
import { GeoBatch, addRibbon, createOutskirtMaterials, type OutskirtMaterials } from './outskirtsKit.ts';

/** Ladestationen in der Welt (v1.13): Hof, Vordach, Ladesäulen, Schild und Beleuchtung. */
export interface ChargeVisuals {
  colliders: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  update(dt: number): void;
  dispose(): void;
}

interface BoxDef {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rot: number;
  color: number;
}

const toWorld = (st: ChargingStation, lx: number, lz: number): { x: number; z: number } => {
  const c = Math.cos(st.rot);
  const s = Math.sin(st.rot);
  return { x: st.x + lx * c + lz * s, z: st.z - lx * s + lz * c };
};

function makeSignTexture(name: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1d2b24';
  g.fillRect(0, 0, 640, 160);
  g.strokeStyle = '#c6a15b';
  g.lineWidth = 9;
  g.strokeRect(7, 7, 626, 146);
  g.fillStyle = '#c6a15b';
  g.font = '900 26px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('LADEN · ELEKTRO', 320, 36);
  g.fillStyle = '#f3efe4';
  g.font = '900 58px Arial, Helvetica, sans-serif';
  g.fillText(name.toUpperCase(), 320, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createChargeVisuals(scene: THREE.Scene, assets: VollgasAssets): ChargeVisuals {
  const group = new THREE.Group();
  group.name = 'ladestationen';
  scene.add(group);
  const mats: OutskirtMaterials = createOutskirtMaterials(assets);
  const disposables: Array<{ dispose(): void }> = [];

  const pads = new GeoBatch();
  const drives = new GeoBatch();
  const boxes: BoxDef[] = [];
  const darkBoxes: BoxDef[] = [];
  const lightBoxes: BoxDef[] = [];
  const colliders: ChargeVisuals['colliders'] = [];

  const pushBox = (st: ChargingStation, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, color: number) => {
    const p = toWorld(st, lx, lz);
    boxes.push({ x: p.x, y: ly, z: p.z, sx, sy, sz, rot: st.rot, color });
  };
  const pushDark = (st: ChargingStation, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, color: number) => {
    const p = toWorld(st, lx, lz);
    darkBoxes.push({ x: p.x, y: ly, z: p.z, sx, sy, sz, rot: st.rot, color });
  };
  const pushLight = (st: ChargingStation, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => {
    const p = toWorld(st, lx, lz);
    lightBoxes.push({ x: p.x, y: ly, z: p.z, sx, sy, sz, rot: st.rot, color: 0xffffff });
  };

  for (const st of CHARGING_STATIONS) {
    const pts = [
      toWorld(st, -12, -9),
      toWorld(st, 12, -9),
      toWorld(st, 12, 7.5),
      toWorld(st, -12, 7.5),
    ];
    pads.addQuad(
      [pts[0]!.x, 0.032, pts[0]!.z],
      [pts[1]!.x, 0.032, pts[1]!.z],
      [pts[2]!.x, 0.032, pts[2]!.z],
      [pts[3]!.x, 0.032, pts[3]!.z],
      [0, 1, 0],
      [0, 0, 8, 0, 8, 6, 0, 6],
    );
    addRibbon(drives, st.access.map((p) => ({ x: p.x, z: p.z })), 5.6, 0.026, 0.18);

    // Vordach mit vier Pfosten und grünem Rand.
    for (const px of [-6.2, 6.2]) {
      for (const pz of [-3.1, 2.9]) pushBox(st, px, 2.2, pz, 0.4, 4.4, 0.4, 0xdcd9d0);
    }
    pushBox(st, 0, 4.28, -0.1, 14.4, 0.32, 8.4, 0x2f5b45);
    pushBox(st, 0, 4.58, -0.1, 13.8, 0.28, 7.8, 0xefede4);
    for (const lx of [-4.2, 0, 4.2]) {
      pushLight(st, lx, 4.06, 0, 1.5, 0.08, 0.32);
    }

    // Zwei Ladesäulen auf kleinen Inseln.
    for (const px of [-3.1, 3.1]) {
      pushBox(st, px, 0.1, 0.6, 1.8, 0.2, 3.6, 0x8f8d86);
      pushBox(st, px, 1.1, 0.6, 0.72, 1.8, 0.5, 0xeeeae0);
      pushBox(st, px, 2.04, 0.6, 0.8, 0.2, 0.58, 0x2f5b45);
      pushDark(st, px, 1.5, 0.88, 0.46, 0.5, 0.06, 0x1d2a2f);
      pushDark(st, px + 0.42, 0.95, 0.6, 0.09, 1.15, 0.3, 0x1e2123);
    }

    // Kleiner Service-Raum hinten.
    pushBox(st, 0, 1.45, -7.2, 7.4, 2.9, 3.4, 0xe8e1cf);
    pushBox(st, 0, 3.05, -7.2, 7.9, 0.34, 3.9, 0x5c615c);
    pushDark(st, -1.8, 1.55, -5.46, 1.9, 1.3, 0.1, 0x223038);
    pushBox(st, -1.8, 2.33, -5.42, 2.2, 0.12, 0.14, 0x4f5a52);
    pushDark(st, 1.7, 1.12, -5.46, 1.05, 2.0, 0.12, 0x3a2c22);

    // Eigenes Schild am Hofrand.
    pushBox(st, 8.8, 2.2, -3.8, 0.3, 4.4, 0.3, 0x8a8c86);
    pushBox(st, 8.8, 0.15, -3.8, 1.0, 0.3, 1.0, 0x9a9a94);

    const corners = [
      toWorld(st, -3.7, -9.0),
      toWorld(st, 3.7, -9.0),
      toWorld(st, 3.7, -5.4),
      toWorld(st, -3.7, -5.4),
    ];
    colliders.push({
      minX: Math.min(...corners.map((p) => p.x)) - 0.25,
      maxX: Math.max(...corners.map((p) => p.x)) + 0.25,
      minZ: Math.min(...corners.map((p) => p.z)) - 0.25,
      maxZ: Math.max(...corners.map((p) => p.z)) + 0.25,
    });

    const tex = makeSignTexture(st.name);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(4.6, 1.15);
    disposables.push(tex, mat, geo);
    const signPos = toWorld(st, 8.8, -3.55);
    const sign = new THREE.Mesh(geo, mat);
    sign.position.set(signPos.x, 4.05, signPos.z);
    sign.rotation.y = st.rot;
    group.add(sign);
  }

  const addBatch = (geo: THREE.BufferGeometry, material: THREE.Material, name: string, receive = true): void => {
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
  };
  addBatch(pads.build(), mats.concrete, 'ladestationen-hoefe', true);
  addBatch(drives.build(), mats.asphalt, 'ladestationen-zufahrten', true);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(unitBox);
  const boxMat = new THREE.MeshStandardMaterial({
    map: mats.concrete.map ?? null,
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.05,
    envMapIntensity: 0.45,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.2, envMapIntensity: 0.7 });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: 0xffe9b0,
    emissiveIntensity: 1.4,
    roughness: 0.4,
    metalness: 0.0,
  });
  disposables.push(boxMat, darkMat, lightMat);
  const makeInst = (defs: BoxDef[], mat: THREE.Material, name: string, colored: boolean): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(unitBox, mat, defs.length);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const d = new THREE.Object3D();
    defs.forEach((b, i) => {
      d.position.set(b.x, b.y, b.z);
      d.rotation.set(0, b.rot, 0);
      d.scale.set(b.sx, b.sy, b.sz);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      if (colored) mesh.setColorAt(i, new THREE.Color(b.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    return mesh;
  };
  makeInst(boxes, boxMat, 'ladestationen-gebaeude', true);
  makeInst(darkBoxes, darkMat, 'ladestationen-glas', true);
  makeInst(lightBoxes, lightMat, 'ladestationen-licht', false);

  return {
    colliders,
    update() {
      // Schilder sind statisch; keine laufende Aktualisierung nötig.
    },
    dispose() {
      for (const d of disposables) d.dispose();
      mats.dispose();
      scene.remove(group);
    },
  };
}
