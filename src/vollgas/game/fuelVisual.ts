import * as THREE from 'three';
import type { VollgasAssets } from './assets.ts';
import { FUEL_STATIONS, formatPrice, stationPrice, type FuelStation } from '../sim/fuel.ts';
import { GeoBatch, addRibbon, createOutskirtMaterials, type OutskirtMaterials } from './outskirtsKit.ts';

/** Tankstellen in der Welt (v1.10): Hof, Dach, Zapfsäulen, Shop, Preisschild und Beleuchtung. */
export interface FuelVisuals {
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

const toWorld = (st: FuelStation, lx: number, lz: number): { x: number; z: number } => {
  const c = Math.cos(st.rot);
  const s = Math.sin(st.rot);
  return { x: st.x + lx * c + lz * s, z: st.z - lx * s + lz * c };
};

function makeNameTexture(name: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#21362c';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#c6a15b';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 500, 116);
  g.fillStyle = '#f3efe4';
  g.font = '900 58px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name.toUpperCase(), 256, 52);
  g.fillStyle = '#c6a15b';
  g.font = '700 26px Arial, Helvetica, sans-serif';
  g.fillText('KRAFTSTOFF · SHOP', 256, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePriceTexture(name: string, price: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2efe6';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#28352e';
  g.lineWidth = 12;
  g.strokeRect(6, 6, 244, 244);
  g.fillStyle = '#28352e';
  g.font = '800 28px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name.toUpperCase(), 128, 42);
  g.fillStyle = '#8a3a2c';
  g.font = '900 78px Arial, Helvetica, sans-serif';
  g.fillText(formatPrice(price), 128, 122);
  g.fillStyle = '#28352e';
  g.font = '800 34px Arial, Helvetica, sans-serif';
  g.fillText('€ / Liter', 128, 192);
  g.fillStyle = '#59655e';
  g.font = '700 20px Arial, Helvetica, sans-serif';
  g.fillText('SUPER · DIESEL', 128, 232);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFuelVisuals(scene: THREE.Scene, assets: VollgasAssets): FuelVisuals {
  const group = new THREE.Group();
  group.name = 'tankstellen';
  scene.add(group);
  const mats: OutskirtMaterials = createOutskirtMaterials(assets);
  const disposables: Array<{ dispose(): void }> = [];

  // Hofflächen (Beton) und Zufahrten (Asphalt) als je ein Mesh.
  const pads = new GeoBatch();
  const drives = new GeoBatch();
  const boxes: BoxDef[] = [];
  const darkBoxes: BoxDef[] = [];
  const lightBoxes: BoxDef[] = [];
  const colliders: FuelVisuals['colliders'] = [];

  const pushBox = (st: FuelStation, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, color: number) => {
    const p = toWorld(st, lx, lz);
    boxes.push({ x: p.x, y: ly, z: p.z, sx, sy, sz, rot: st.rot, color });
  };
  const pushDark = (st: FuelStation, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, color: number) => {
    const p = toWorld(st, lx, lz);
    darkBoxes.push({ x: p.x, y: ly, z: p.z, sx, sy, sz, rot: st.rot, color });
  };
  const pushLight = (st: FuelStation, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => {
    const p = toWorld(st, lx, lz);
    lightBoxes.push({ x: p.x, y: ly, z: p.z, sx, sy, sz, rot: st.rot, color: 0xffffff });
  };

  const nameTex: THREE.Texture[] = [];
  const priceTex: THREE.Texture[] = [];
  const priceDates: number[] = [];
  const nameMeshes: THREE.Mesh[] = [];
  const priceMeshes: THREE.Mesh[] = [];
  let second = 0;
  let texTimer = 0;

  for (const st of FUEL_STATIONS) {
    // Hofplatte 32 × 24 m, lokal x ±16, z −13,5 .. +10,5.
    const a = toWorld(st, -16, -13.5);
    const b = toWorld(st, 16, -13.5);
    const c = toWorld(st, 16, 10.5);
    const d = toWorld(st, -16, 10.5);
    pads.addQuad([a.x, 0.032, a.z], [b.x, 0.032, b.z], [c.x, 0.032, c.z], [d.x, 0.032, d.z], [0, 1, 0], [0, 0, 8, 0, 8, 6, 0, 6]);
    // Zufahrt zur Straße.
    addRibbon(drives, st.access.map((p) => ({ x: p.x, z: p.z })), 6.4, 0.026, 0.18);

    // Vordach: 4 Pfosten, Faschenband, Dach.
    for (const px of [-6.6, 6.6]) {
      for (const pz of [-4.2, 4.2]) pushBox(st, px, 2.45, pz, 0.48, 4.9, 0.48, 0xdcd9d0);
    }
    pushBox(st, 0, 4.72, 0, 17.2, 0.38, 10.8, 0x9a4136);
    pushBox(st, 0, 5.06, 0, 16.4, 0.34, 10.0, 0xefede4);
    // Beleuchtung unter dem Dach (helle Leuchtbalken).
    for (const lx of [-4.6, 0, 4.6]) {
      for (const lz of [-2.6, 2.6]) pushLight(st, lx, 4.49, lz, 1.7, 0.09, 0.36);
    }

    // Zwei Zapfsäulen-Inseln mit je einer Säule.
    for (const px of [-3.3, 3.3]) {
      pushBox(st, px, 0.12, 1.8, 2.0, 0.22, 4.2, 0x8f8d86);
      pushBox(st, px, 1.18, 1.8, 1.0, 1.95, 0.72, 0xeeeae0);
      pushBox(st, px, 2.26, 1.8, 1.08, 0.24, 0.8, 0x8a3a2c);
      pushDark(st, px, 1.55, 2.18, 0.62, 0.52, 0.06, 0x1d2a2f);
      pushDark(st, px + 0.56, 1.15, 1.8, 0.1, 1.3, 0.34, 0x1e2123);
      pushDark(st, px - 0.56, 1.05, 1.8, 0.1, 1.1, 0.28, 0x1e2123);
    }

    // Shop-Gebäude hinter den Säulen.
    pushBox(st, 0, 1.8, -9.5, 10.4, 3.6, 6.2, 0xe8e1cf);
    pushBox(st, 0, 3.82, -9.5, 11.0, 0.42, 6.8, 0x5c615c);
    // Schaufenster und Tür an der Vorderseite (z = −6.38).
    for (const wx of [-3.2, 3.2]) {
      pushDark(st, wx, 1.75, -6.34, 2.4, 1.7, 0.1, 0x223038);
      pushBox(st, wx, 2.72, -6.3, 2.7, 0.14, 0.16, 0x4f5a52);
    }
    pushDark(st, 0, 1.15, -6.34, 1.2, 2.3, 0.12, 0x3a2c22);
    pushBox(st, 0, 2.36, -6.3, 1.5, 0.14, 0.16, 0x4f5a52);

    // Preisschild am Hofrand.
    pushBox(st, 10.8, 2.2, 6.4, 0.34, 4.4, 0.34, 0x8a8c86);
    pushBox(st, 10.8, 0.15, 6.4, 1.2, 0.3, 1.2, 0x9a9a94);

    // Kollision nur für den Shop (Hof und Säulen bleiben frei befahrbar).
    const shopCorners = [
      toWorld(st, -5.4, -12.8),
      toWorld(st, 5.4, -12.8),
      toWorld(st, 5.4, -6.2),
      toWorld(st, -5.4, -6.2),
    ];
    colliders.push({
      minX: Math.min(...shopCorners.map((p) => p.x)) - 0.3,
      maxX: Math.max(...shopCorners.map((p) => p.x)) + 0.3,
      minZ: Math.min(...shopCorners.map((p) => p.z)) - 0.3,
      maxZ: Math.max(...shopCorners.map((p) => p.z)) + 0.3,
    });

    // Namensschild über dem Shop.
    const nTex = makeNameTexture(st.name);
    const pTex = makePriceTexture(st.name, stationPrice(st, 0));
    disposables.push(nTex, pTex);
    nameTex.push(nTex);
    priceTex.push(pTex);
    priceDates.push(stationPrice(st, 0));

    const nameMat = new THREE.MeshStandardMaterial({ map: nTex, roughness: 0.65, metalness: 0.05 });
    const priceMat = new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide });
    disposables.push(nameMat, priceMat);
    const nameGeo = new THREE.PlaneGeometry(5.2, 1.3);
    const priceGeo = new THREE.PlaneGeometry(2.4, 2.4);
    disposables.push(nameGeo, priceGeo);
    const nameP = toWorld(st, 0, -6.28);
    const nameMesh = new THREE.Mesh(nameGeo, nameMat);
    nameMesh.position.set(nameP.x, 3.12, nameP.z);
    nameMesh.rotation.y = st.rot;
    nameMeshes.push(nameMesh);
    group.add(nameMesh);
    const priceP = toWorld(st, 10.8, 6.6);
    const priceMesh = new THREE.Mesh(priceGeo, priceMat);
    priceMesh.position.set(priceP.x, 4.15, priceP.z);
    priceMesh.rotation.y = st.rot;
    priceMeshes.push(priceMesh);
    group.add(priceMesh);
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
  addBatch(pads.build(), mats.concrete, 'tankstellen-hoefe', true);
  addBatch(drives.build(), mats.asphalt, 'tankstellen-zufahrten', true);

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
    emissiveIntensity: 1.5,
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
  makeInst(boxes, boxMat, 'tankstellen-gebaeude', true);
  makeInst(darkBoxes, darkMat, 'tankstellen-glas', true);
  makeInst(lightBoxes, lightMat, 'tankstellen-licht', false);

  return {
    colliders,
    update(dt: number) {
      second += dt;
      texTimer -= dt;
      if (texTimer > 0) return;
      texTimer = 1.0;
      FUEL_STATIONS.forEach((st, i) => {
        const p = stationPrice(st, second);
        if (Math.abs(p - priceDates[i]!) < 0.0005) return;
        priceDates[i] = p;
        const next = makePriceTexture(st.name, p);
        priceTex[i]!.dispose();
        priceTex[i] = next;
        const mesh = priceMeshes[i]!;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.map = next;
        mat.needsUpdate = true;
        disposables.push(next);
      });
    },
    dispose() {
      for (const d of disposables) d.dispose();
      mats.dispose();
      scene.remove(group);
    },
  };
}
