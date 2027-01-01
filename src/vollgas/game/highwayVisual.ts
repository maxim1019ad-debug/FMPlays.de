import * as THREE from 'three';
import type { VollgasAssets } from './assets.ts';
import {
  HW_LANES,
  HW_MEDIAN_HALF,
  HW_RADIUS,
  HW_ROADS,
  HighwayTraffic,
  carriagewayRange,
  laneRadius,
  type HwRoadPath,
} from '../sim/highway.ts';
import {
  GeoBatch,
  addRingDashes,
  addRingLine,
  addRingStrip,
  addRibbon,
  addWallRibbon,
  createOutskirtMaterials,
  type OutskirtMaterials,
  type P2,
} from './outskirtsKit.ts';

/** Autobahnring, Anschlussstellen, Schilder, Brücken, Lärmschutzwand und Autobahn-Verkehr (v1.9). */
export interface HighwayVisuals {
  update(dt: number): void;
  setHidden(on: boolean): void;
  /** v1.29: Hält den Autobahn-Verkehr im Rennen ruhig (rechte Spur, weniger Autos). */
  setRaceMode(on: boolean): void;
  debug(): { bots: number; activeBots: number; raceMode: boolean; maxSpeedKmh: number; minSpeedKmh: number; laneChanges: number };
  dispose(): void;
}

function ringPoints(r: number, a0 = 0, a1 = Math.PI * 2, segs = 96): P2[] {
  const pts: P2[] = [];
  for (let i = 0; i <= segs; i += 1) {
    const a = a0 + ((a1 - a0) * i) / segs;
    pts.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
  }
  return pts;
}

function addPathDashes(batch: GeoBatch, pts: P2[], width: number, dash: number, gap: number, y: number): void {
  let acc = 0;
  let drawing = true;
  let left: P2[] = [];
  const flush = () => {
    if (left.length >= 2) {
      for (let i = 1; i < left.length; i += 1) {
        const a = left[i - 1]!;
        const b = left[i]!;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        const nx = (-dz * width) / 2;
        const nz = (dx * width) / 2;
        batch.addQuad(
          [a.x + nx, y, a.z + nz],
          [a.x - nx, y, a.z - nz],
          [b.x - nx, y, b.z - nz],
          [b.x + nx, y, b.z + nz],
          [0, 1, 0],
        );
      }
    }
    left = [];
  };
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const steps = Math.max(1, Math.ceil(len / 2));
    for (let k = 0; k < steps; k += 1) {
      const t0 = k / steps;
      const t1 = (k + 1) / steps;
      const segLen = len / steps;
      acc += segLen;
      const target = drawing ? dash : gap;
      const p0: P2 = { x: a.x + (b.x - a.x) * t0, z: a.z + (b.z - a.z) * t0 };
      const p1: P2 = { x: a.x + (b.x - a.x) * t1, z: a.z + (b.z - a.z) * t1 };
      if (drawing) {
        left.push(p0, p1);
      }
      if (acc >= target) {
        acc = 0;
        if (drawing) flush();
        drawing = !drawing;
      }
    }
  }
  flush();
}

function offsetPoints(pts: P2[], offset: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    out.push({ x: pts[i]!.x - dz * offset, z: pts[i]!.z + dx * offset });
  }
  return out;
}

function createSpeedSignTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = '#f4f2ea';
  g.beginPath();
  g.arc(128, 128, 118, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#b22a22';
  g.lineWidth = 28;
  g.beginPath();
  g.arc(128, 128, 100, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#151515';
  g.font = '900 100px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('120', 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMotorwaySignTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1f4f8f';
  g.fillRect(0, 0, 512, 192);
  g.strokeStyle = '#eef2f5';
  g.lineWidth = 10;
  g.strokeRect(10, 10, 492, 172);
  g.fillStyle = '#f2f5f7';
  g.font = '800 64px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('AUTOBAHN', 256, 78);
  g.font = '700 38px Arial, Helvetica, sans-serif';
  g.fillText('RING  ·  STADT', 256, 142);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface BoxDef {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rot: number;
}

function addBridgeBoxes(boxes: BoxDef[], theta: number): void {
  const n: P2 = { x: Math.cos(theta), z: Math.sin(theta) };
  const t: P2 = { x: -Math.sin(theta), z: Math.cos(theta) };
  const at = (r: number, side: number, y: number): { x: number; y: number; z: number } => ({
    x: n.x * r + t.x * side,
    y,
    z: n.z * r + t.z * side,
  });
  const rot = -theta;
  const push = (r: number, side: number, y: number, sx: number, sy: number, sz: number) => {
    const p = at(r, side, y);
    boxes.push({ ...p, sx, sy, sz, rot });
  };
  // Brückendeck quer über beide Fahrbahnen, 46 m lang, 11 m breit.
  push(HW_RADIUS, 0, 7.5, 46, 1.0, 11);
  // Fahrbahnplatte und Mittellinie auf der Brücke.
  push(HW_RADIUS, 0, 8.06, 45.4, 0.1, 8.6);
  push(HW_RADIUS, 0, 8.14, 45.4, 0.04, 0.18);
  // Brüstungen links und rechts.
  push(HW_RADIUS, 5.25, 8.55, 45.4, 0.9, 0.4);
  push(HW_RADIUS, -5.25, 8.55, 45.4, 0.9, 0.4);
  // Pfeiler außerhalb der Fahrbahnen.
  for (const r of [HW_RADIUS - 20, HW_RADIUS + 20]) {
    for (const side of [-3.6, 3.6]) push(r, side, 3.4, 2.2, 6.8, 1.5);
  }
}

export function createHighwayVisuals(scene: THREE.Scene, assets: VollgasAssets): HighwayVisuals {
  const group = new THREE.Group();
  group.name = 'autobahn';
  scene.add(group);
  const mats: OutskirtMaterials = createOutskirtMaterials(assets);
  const disposables: Array<{ dispose(): void }> = [];

  const addMesh = (geo: THREE.BufferGeometry, material: THREE.Material, name: string, cast = false, receive = true): THREE.Mesh => {
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    return mesh;
  };

  // ---------- Fahrbahnen, Zubringer und Rampen ----------
  const roadBatch = new GeoBatch();
  const outer = carriagewayRange('outer');
  const inner = carriagewayRange('inner');
  addRingStrip(roadBatch, outer.inner, outer.outer, 0.02, 180);
  addRingStrip(roadBatch, inner.inner, inner.outer, 0.02, 180);
  const medianBatch = new GeoBatch();
  addRingStrip(medianBatch, inner.outer, outer.inner, -0.01, 120, 0.3);
  for (const road of HW_ROADS) addRibbon(roadBatch, road.points, road.width, 0.025, 0.16);
  addMesh(roadBatch.build(), mats.asphalt, 'autobahn-asphalt', false, true);
  addMesh(medianBatch.build(), mats.grass, 'autobahn-mittelstreifen', false, true);

  // ---------- Markierungen ----------
  const paint = new GeoBatch();
  for (const dir of ['outer', 'inner'] as const) {
    const r0 = carriagewayRange(dir);
    // Durchgezogene Randlinien (Standstreifen und Mittelstreifen).
    addRingLine(paint, r0.inner + 0.35, 0.18, 0.045);
    addRingLine(paint, r0.outer - 0.35, 0.18, 0.045);
    // Gestrichelte Trennlinien zwischen den 3 Spuren.
    for (let l = 0; l < HW_LANES - 1; l += 1) {
      const r = (laneRadius(dir, l) + laneRadius(dir, l + 1)) * 0.5;
      addRingDashes(paint, r, 0.17, 3.0, 9.0, 0.045);
    }
  }
  for (const road of HW_ROADS) {
    const half = road.width * 0.5 - 0.28;
    addRibbon(paint, offsetPoints(road.points, half), 0.15, 0.055, 0.4);
    addRibbon(paint, offsetPoints(road.points, -half), 0.15, 0.055, 0.4);
    if (road.kind === 'connector') addPathDashes(paint, road.points, 0.16, 3.0, 6.0, 0.055);
  }
  addMesh(paint.build(), mats.paint, 'autobahn-markierung', false, false);

  // ---------- Mittelleitplanke ----------
  const rail = new GeoBatch();
  for (const r of [inner.outer + 0.75, outer.inner - 0.75]) {
    addWallRibbon(rail, ringPoints(r, 0, Math.PI * 2, 110), 0.36, 0, 0.42, 0.5);
    addWallRibbon(rail, ringPoints(r, 0, Math.PI * 2, 110), 0.16, 0, 0.66, 0.5);
  }
  addMesh(rail.build(), mats.metal, 'autobahn-leitplanke', false, false);

  const postGeo = new THREE.BoxGeometry(0.14, 0.78, 0.14);
  disposables.push(postGeo);
  const railPostCount = 2 * 260;
  const railPosts = new THREE.InstancedMesh(postGeo, mats.postDark, railPostCount);
  railPosts.name = 'autobahn-leitplanke-pfosten';
  const dummy = new THREE.Object3D();
  let pi = 0;
  for (const r of [inner.outer + 0.75, outer.inner - 0.75]) {
    for (let i = 0; i < 260; i += 1) {
      const a = (i / 260) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * r, 0.38, Math.sin(a) * r);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      railPosts.setMatrixAt(pi, dummy.matrix);
      pi += 1;
    }
  }
  railPosts.instanceMatrix.needsUpdate = true;
  railPosts.castShadow = false;
  group.add(railPosts);

  // ---------- Leitpfosten am Fahrbahnrand ----------
  const postPts: Array<{ x: number; z: number; rot: number }> = [];
  const outerPostR = outer.outer + 1.1;
  const innerPostR = inner.inner - 1.1;
  const nPosts = 96;
  for (let i = 0; i < nPosts; i += 1) {
    const a = (i / nPosts) * Math.PI * 2;
    for (const r of [outerPostR, innerPostR]) {
      postPts.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, rot: -a });
    }
  }
  const postBodyGeo = new THREE.BoxGeometry(0.16, 1.05, 0.1);
  const postBandGeo = new THREE.BoxGeometry(0.17, 0.13, 0.11);
  disposables.push(postBodyGeo, postBandGeo);
  const leitBodies = new THREE.InstancedMesh(postBodyGeo, mats.postWhite, postPts.length);
  const leitBands = new THREE.InstancedMesh(postBandGeo, mats.postDark, postPts.length);
  leitBodies.name = 'autobahn-leitpfosten';
  leitBodies.castShadow = false;
  leitBands.castShadow = false;
  postPts.forEach((p, idx) => {
    dummy.position.set(p.x, 0.52, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    leitBodies.setMatrixAt(idx, dummy.matrix);
    dummy.position.y = 0.86;
    dummy.updateMatrix();
    leitBands.setMatrixAt(idx, dummy.matrix);
  });
  leitBodies.instanceMatrix.needsUpdate = true;
  leitBands.instanceMatrix.needsUpdate = true;
  group.add(leitBodies, leitBands);

  // ---------- Tempolimit-Schilder 120 ----------
  const signTex = createSpeedSignTexture();
  const motorwayTex = createMotorwaySignTexture();
  disposables.push(signTex, motorwayTex);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide });
  const motorwayMat = new THREE.MeshStandardMaterial({ map: motorwayTex, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide });
  disposables.push(signMat, motorwayMat);
  const signGeo = new THREE.PlaneGeometry(1.8, 1.8);
  const mwGeo = new THREE.PlaneGeometry(6.4, 2.4);
  const signPostGeo = new THREE.CylinderGeometry(0.07, 0.07, 3.2, 6);
  disposables.push(signGeo, mwGeo, signPostGeo);
  const signSpots: Array<{ x: number; z: number; yaw: number }> = [];
  const mwSpots: Array<{ x: number; z: number; yaw: number }> = [];
  for (const a of [0.42, 1.35, 2.25, 3.05, 3.95, 4.85, 5.7]) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    // Äußere Richtung: Schild rechts außen, schaut den entgegenkommenden Autos entgegen.
    const txO = -s;
    const tzO = c;
    signSpots.push({ x: c * (outer.outer + 1.9), z: s * (outer.outer + 1.9), yaw: Math.atan2(txO, tzO) });
    // Innere Richtung: Schild rechts innen (Richtung Stadt), Fahrtrichtung ist umgekehrt.
    const txI = s;
    const tzI = -c;
    signSpots.push({ x: c * (inner.inner - 1.9), z: s * (inner.inner - 1.9), yaw: Math.atan2(txI, tzI) });
  }
  // Schilder stehen auf der rechten Seite und schauen den Fahrern entgegen (Rückseite = Fahrtrichtung).
  const signMesh = new THREE.InstancedMesh(signGeo, signMat, signSpots.length);
  const signPosts = new THREE.InstancedMesh(signPostGeo, mats.metal, signSpots.length);
  signMesh.name = 'autobahn-schilder-120';
  signSpots.forEach((sp, idx) => {
    dummy.position.set(sp.x, 3.15, sp.z);
    dummy.rotation.set(0, sp.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    signMesh.setMatrixAt(idx, dummy.matrix);
    dummy.position.y = 1.6;
    dummy.updateMatrix();
    signPosts.setMatrixAt(idx, dummy.matrix);
  });
  signMesh.instanceMatrix.needsUpdate = true;
  signPosts.instanceMatrix.needsUpdate = true;
  signMesh.castShadow = false;
  signPosts.castShadow = false;
  group.add(signMesh, signPosts);

  // Blaue Hinweisschilder an den Anschlussstellen.
  for (const road of HW_ROADS) {
    if (road.kind !== 'connector') continue;
    const end = road.points[road.points.length - 1]!;
    const prev = road.points[road.points.length - 2]!;
    const yaw = Math.atan2(end.x - prev.x, end.z - prev.z);
    mwSpots.push({ x: end.x + Math.cos(yaw) * 0.9, z: end.z - Math.sin(yaw) * 0.9, yaw: yaw + Math.PI });
  }
  for (const sp of mwSpots) {
    const mesh = new THREE.Mesh(mwGeo, motorwayMat);
    mesh.position.set(sp.x, 3.4, sp.z);
    mesh.rotation.y = sp.yaw;
    mesh.castShadow = false;
    group.add(mesh);
    const postL = new THREE.Mesh(signPostGeo, mats.metal);
    postL.position.set(sp.x + Math.cos(sp.yaw) * 2.2, 1.7, sp.z - Math.sin(sp.yaw) * 2.2);
    const postR = new THREE.Mesh(signPostGeo, mats.metal);
    postR.position.set(sp.x - Math.cos(sp.yaw) * 2.2, 1.7, sp.z + Math.sin(sp.yaw) * 2.2);
    postL.castShadow = false;
    postR.castShadow = false;
    group.add(postL, postR);
  }

  // ---------- Brückenüberführungen und Lärmschutzwand ----------
  const concreteBoxes: BoxDef[] = [];
  for (const a of [1.62, 4.08]) addBridgeBoxes(concreteBoxes, a);
  // Lärmschutzwand auf der Außenseite (Bogen etwa 0.12 bis 0.52 rad).
  const wallPts = ringPoints(HW_RADIUS + 17.5, 0.12, 0.52, 28);
  const wallBatch = new GeoBatch();
  addWallRibbon(wallBatch, wallPts, 4.4, 0, 0, 0.24);
  addMesh(wallBatch.build(), mats.concrete, 'autobahn-laermschutzwand', false, true);
  for (let i = 0; i < wallPts.length; i += 2) {
    const p = wallPts[i]!;
    concreteBoxes.push({ x: p.x, y: 2.2, z: p.z, sx: 0.42, sy: 4.5, sz: 0.42, rot: -Math.atan2(p.z, p.x) });
  }
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(unitBox);
  const concreteInst = new THREE.InstancedMesh(unitBox, mats.concrete, concreteBoxes.length);
  concreteInst.name = 'autobahn-bruecken-beton';
  concreteBoxes.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.rot, 0);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    concreteInst.setMatrixAt(i, dummy.matrix);
  });
  concreteInst.instanceMatrix.needsUpdate = true;
  concreteInst.castShadow = false;
  concreteInst.receiveShadow = true;
  group.add(concreteInst);
  // Fahrbahnplatten und Mittellinien der Brücken als eigene Instanzen.
  const deckBoxes = concreteBoxes.filter((b) => b.sy === 0.1 || b.sy === 0.04);
  const deckAsphalt = new THREE.InstancedMesh(unitBox, mats.asphalt, 2);
  const deckPaint = new THREE.InstancedMesh(unitBox, mats.paint, 2);
  deckAsphalt.name = 'autobahn-bruecken-asphalt';
  deckPaint.name = 'autobahn-bruecken-markierung';
  for (let i = 0; i < 2; i += 1) {
    const a = deckBoxes[i * 2]!;
    const p = deckBoxes[i * 2 + 1]!;
    dummy.position.set(a.x, a.y, a.z);
    dummy.rotation.set(0, a.rot, 0);
    dummy.scale.set(a.sx, a.sy, a.sz);
    dummy.updateMatrix();
    deckAsphalt.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.updateMatrix();
    deckPaint.setMatrixAt(i, dummy.matrix);
  }
  deckAsphalt.instanceMatrix.needsUpdate = true;
  deckPaint.instanceMatrix.needsUpdate = true;
  group.add(deckAsphalt, deckPaint);

  // ---------- Autobahn-Verkehr: 12 Autos, 3 InstancedMeshes ----------
  const traffic = new HighwayTraffic();
  const nBots = traffic.bots.length;
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const cabinGeo = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(bodyGeo, cabinGeo);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.3, envMapIntensity: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b2428, roughness: 0.25, metalness: 0.35, envMapIntensity: 1.0 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.85, metalness: 0.0 });
  disposables.push(bodyMat, glassMat, tireMat);
  const botBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, nBots);
  const botCabins = new THREE.InstancedMesh(cabinGeo, glassMat, nBots);
  const botWheels = new THREE.InstancedMesh(bodyGeo, tireMat, nBots * 4);
  botBodies.name = 'autobahn-verkehr-karosserie';
  botBodies.castShadow = false;
  botBodies.receiveShadow = false;
  botCabins.castShadow = false;
  botWheels.castShadow = false;
  botBodies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(nBots * 3), 3);
  traffic.bots.forEach((b, i) => {
    const c = new THREE.Color(b.color);
    botBodies.setColorAt(i, c);
  });
  if (botBodies.instanceColor) botBodies.instanceColor.needsUpdate = true;
  group.add(botBodies, botCabins, botWheels);

  const tmpColor = new THREE.Color();
  const place = (mesh: THREE.InstancedMesh, idx: number, px: number, pz: number, yaw: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    dummy.position.set(px + ox * c + oz * s, oy, pz - ox * s + oz * c);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
  };
  const hideBot = (i: number) => {
    dummy.position.set(0, -1000, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    botBodies.setMatrixAt(i, dummy.matrix);
    botCabins.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 4; k += 1) botWheels.setMatrixAt(i * 4 + k, dummy.matrix);
  };
  const updateBots = () => {
    traffic.bots.forEach((b, i) => {
      if (!b.active) {
        hideBot(i);
        return;
      }
      const pose = traffic.pose(b);
      place(botBodies, i, pose.x, pose.z, pose.yaw, 0, 0.64, 0, 1.86, 0.62, 4.35);
      place(botCabins, i, pose.x, pose.z, pose.yaw, 0, 1.18, -0.15, 1.62, 0.56, 2.15);
      const wheelPos: Array<[number, number]> = [
        [0.9, 1.36],
        [-0.9, 1.36],
        [0.9, -1.36],
        [-0.9, -1.36],
      ];
      wheelPos.forEach(([ox, oz], k) => {
        // Räder als flache, leicht gedrehte Boxen (quasi Zylinder im LOD).
        place(botWheels, i * 4 + k, pose.x, pose.z, pose.yaw, ox, 0.33, oz, 0.24, 0.64, 0.66);
      });
    });
    botBodies.instanceMatrix.needsUpdate = true;
    botCabins.instanceMatrix.needsUpdate = true;
    botWheels.instanceMatrix.needsUpdate = true;
  };
  updateBots();
  void tmpColor;

  let laneChanges = 0;
  const lastLane = traffic.bots.map((b) => b.lane);
  let hidden = false;
  let raceMode = false;
  let acc = 0;

  return {
    update(dt: number) {
      acc += dt;
      traffic.update(dt);
      traffic.bots.forEach((b, i) => {
        if (b.lane !== lastLane[i] && b.mix >= 1) {
          lastLane[i] = b.lane;
          laneChanges += 1;
        }
      });
      if (acc > 0.008) {
        acc = 0;
        updateBots();
      }
    },
    setHidden(on: boolean) {
      hidden = on;
      group.visible = !hidden;
    },
    setRaceMode(on: boolean) {
      raceMode = on;
      traffic.setRaceMode(on);
      updateBots();
    },
    debug() {
      const active = traffic.bots.filter((b) => b.active);
      const speeds = active.map((b) => b.speed * 3.6);
      return {
        bots: active.length,
        activeBots: active.length,
        raceMode,
        maxSpeedKmh: Math.round(Math.max(...speeds)),
        minSpeedKmh: Math.round(Math.min(...speeds)),
        laneChanges,
      };
    },
    dispose() {
      for (const d of disposables) d.dispose();
      mats.dispose();
      scene.remove(group);
    },
  };
}
