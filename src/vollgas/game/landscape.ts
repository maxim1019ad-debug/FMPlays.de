import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VollgasAssets } from './assets.ts';
import { tiledTexture } from './assets.ts';
import { WORLD_RADIUS } from '../shared/constants.ts';
import { HW_ROADS, HW_RADIUS, distanceToPath } from '../sim/highway.ts';
import { inBergReserved } from '../sim/berg.ts';
import { inStuntReserved } from '../sim/stuntpark.ts';
import { GeoBatch, addRibbon, createOutskirtMaterials, type OutskirtMaterials, type P2 } from './outskirtsKit.ts';

/** Landschaft um die Stadt: Berge, Wälder, Felder, See, Bach, Feldwege, Höfe und Dorf (v1.9). */

export const LAKE = { x: -360, z: 430, r: 96 } as const;
export const VILLAGE = { x: 245, z: 520 } as const;
export const POND = { x: -245, z: 640, r: 22 } as const;

/** Berge beginnen erst außerhalb der befahrbaren Fläche (Weltradius 1150 m). */
export const MOUNTAIN_START = WORLD_RADIUS;
const MOUNTAIN_END = 1600;

export function terrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= MOUNTAIN_START) return -0.065;
  const theta = Math.atan2(z, x);
  const t = Math.min(1, (r - MOUNTAIN_START) / (MOUNTAIN_END - MOUNTAIN_START));
  const s = t * t * (3 - 2 * t);
  const ridge = 0.62 + 0.22 * Math.sin(theta * 3 + 1.1) + 0.12 * Math.sin(theta * 7 + 0.3) + 0.06 * Math.sin(theta * 13 + 2.1);
  const peak = 0.55 + 0.45 * Math.pow(t, 0.7);
  const h = Math.pow(s, 1.15) * (150 * ridge * peak + 18);
  return -0.065 + Math.max(0, h);
}


function makeWaterNormalTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const h = (x: number, y: number): number =>
    Math.sin((x / size) * Math.PI * 2 * 3 + (y / size) * 2.2) + 0.55 * Math.sin((y / size) * Math.PI * 2 * 5 - (x / size) * 1.7);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = h((x + 1) % size, y) - h((x - 1 + size) % size, y);
      const dy = h(x, (y + 1) % size) - h(x, (y - 1 + size) % size);
      let nx = -dx * 0.9;
      let ny = -dy * 0.9;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.needsUpdate = true;
  return tex;
}

interface InstBox {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  color: number;
}

const localToWorld = (x: number, z: number, yaw: number, lx: number, lz: number): { x: number; z: number } => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
};

const pushLocalBox = (
  list: InstBox[],
  ox: number,
  oz: number,
  yaw: number,
  lx: number,
  ly: number,
  lz: number,
  sx: number,
  sy: number,
  sz: number,
  color: number,
): void => {
  const p = localToWorld(ox, oz, yaw, lx, lz);
  list.push({ x: p.x, y: ly, z: p.z, sx, sy, sz, yaw, color });
};

export function createLandscape(scene: THREE.Scene, assets: VollgasAssets): { update(dt: number): void; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'landschaft';
  scene.add(group);
  const mats: OutskirtMaterials = createOutskirtMaterials(assets);
  const disposables: Array<{ dispose(): void }> = [];
  let seed = 1234567;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const addMesh = (geo: THREE.BufferGeometry, material: THREE.Material, name: string, receive = true): THREE.Mesh => {
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    return mesh;
  };

  // ---------- Gebirgsring am Rand (Horizont) ----------
  const rings = [775, 840, 920, 1000, 1080, 1149, 1180, 1225, 1285, 1355, 1430, 1510, 1600];
  const segs = 128;
  {
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const cLow = new THREE.Color(0x7d8c62);
    const cMid = new THREE.Color(0x5d6f55);
    const cRock = new THREE.Color(0x7c7a74);
    const cHigh = new THREE.Color(0x8f8d88);
    const tmp = new THREE.Color();
    for (let ri = 0; ri < rings.length; ri += 1) {
      const r = rings[ri]!;
      for (let si = 0; si <= segs; si += 1) {
        const a = (si / segs) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = terrainHeight(x, z);
        pos.push(x, y, z);
        const h = Math.max(0, y);
        if (h < 35) tmp.copy(cLow).lerp(cMid, h / 35);
        else tmp.copy(cMid).lerp(cRock, Math.min(1, (h - 35) / 55)).lerp(cHigh, Math.max(0, (h - 90) / 110));
        const v = 0.86 + 0.14 * Math.sin(a * 19 + r * 0.013);
        col.push(tmp.r * v, tmp.g * v, tmp.b * v);
        uv.push((si / segs) * 26, (r - 775) * 0.028);
      }
    }
    for (let ri = 0; ri < rings.length - 1; ri += 1) {
      for (let si = 0; si < segs; si += 1) {
        const a = ri * (segs + 1) + si;
        const b = a + 1;
        const c = a + (segs + 1);
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: tiledTexture(assets.pbr.grass.map, 1, 1),
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
    });
    disposables.push(terrainMat);
    addMesh(geo, terrainMat, 'berge-horizont', true);
  }

  // ---------- Wiese zwischen Stadt und Autobahnring (Grüntöne statt brauner Fläche) ----------
  {
    const meadowMat = new THREE.MeshStandardMaterial({
      map: tiledTexture(assets.pbr.grass.map, 1, 1),
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.5,
      side: THREE.DoubleSide,
    });
    disposables.push(meadowMat);
    const radii = [0, 470, 540, 620, 700, 778];
    const segs = 112;
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const cA = new THREE.Color(0x8fa66c);
    const cB = new THREE.Color(0x9db27a);
    const cC = new THREE.Color(0xa8b884);
    const tmp = new THREE.Color();
    for (let si = 0; si <= segs; si += 1) {
      const a = (si / segs) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // Hafenbecken im Osten aussparen.
      const harbor = cosA > 0.7 && sinA > 0.05 && sinA < 0.58;
      for (let ri = 0; ri < radii.length; ri += 1) {
        const r = ri === 0 ? (harbor ? 505 : 416) : radii[ri]!;
        const x = cosA * r;
        const z = sinA * r;
        const y = -0.053;
        pos.push(x, y, z);
        const v = 0.5 + 0.5 * Math.sin(a * 3 + r * 0.011) * Math.cos(a * 7 - r * 0.007);
        tmp.copy(cA).lerp(cB, v).lerp(cC, 0.35 * Math.max(0, Math.sin(a * 11 + r * 0.02)));
        const shade = 0.9 + 0.1 * Math.sin(a * 17 + r * 0.03);
        col.push(tmp.r * shade, tmp.g * shade, tmp.b * shade);
        uv.push(cosA * r * 0.055, sinA * r * 0.055);
      }
    }
    for (let si = 0; si < segs; si += 1) {
      for (let ri = 0; ri < radii.length - 1; ri += 1) {
        const a = si * radii.length + ri;
        const b = a + 1;
        const c = a + radii.length;
        const d2 = c + 1;
        idx.push(a, b, c, b, d2, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    addMesh(geo, meadowMat, 'wiesenflaeche', true);
  }

  // ---------- See: Sandstrand, Uferwiese, Wellen, Schilf, Steg, Uferweg, Bänke ----------
  const waterNormalTex = makeWaterNormalTexture();
  disposables.push(waterNormalTex);
  const lakeWaterMat = new THREE.MeshStandardMaterial({
    color: 0x345a63,
    roughness: 0.14,
    metalness: 0.2,
    envMapIntensity: 1.05,
    normalMap: waterNormalTex,
    normalScale: new THREE.Vector2(0.38, 0.38),
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
  });
  disposables.push(lakeWaterMat);
  const decoWood: InstBox[] = [];
  const decoTrim: InstBox[] = [];
  const decoDark: InstBox[] = [];
  const decoBush: Array<{ x: number; y: number; z: number; s: number; color: number }> = [];
  {
    // Unregelmäßiger Sandstrand mit weichem Übergang ins Gras.
    const sand = new GeoBatch();
    const shoreGrass = new GeoBatch();
    const shoreMix = new GeoBatch();
    const n = 72;
    const outerAt = (a: number): number => LAKE.r + 26 + 8 * Math.sin(a * 5 + 0.4) + 4.5 * Math.sin(a * 9 + 1.3);
    for (let i = 0; i < n; i += 1) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const o0 = outerAt(a0);
      const o1 = outerAt(a1);
      const p = (a: number, r: number, y: number): [number, number, number] => [LAKE.x + Math.cos(a) * r, y, LAKE.z + Math.sin(a) * r];
      const inR = LAKE.r - 6;
      sand.addQuad(p(a0, inR, -0.032), p(a0, o0, -0.03), p(a1, o1, -0.03), p(a1, inR, -0.032), [0, 1, 0], [a0 * 7, 0, a0 * 7, 2.4, a1 * 7, 2.4, a1 * 7, 0]);
      // Schmaler Übergangsstreifen Sand/Wiese.
      shoreMix.addQuad(p(a0, o0, -0.031), p(a0, o0 + 3, -0.036), p(a1, o1 + 3, -0.036), p(a1, o1, -0.031), [0, 1, 0]);
      // Uferwiese bis zum Uferweg.
      shoreGrass.addQuad(p(a0, o0 + 3, -0.038), p(a0, o0 + 22, -0.04), p(a1, o1 + 22, -0.04), p(a1, o1 + 3, -0.038), [0, 1, 0], [a0 * 3, 0, a0 * 3, 2, a1 * 3, 2, a1 * 3, 0]);
    }
    addMesh(sand.build(), mats.sand, 'see-strand', true);
    const mixMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.grass.map, 1, 1), color: 0xaeb08a, roughness: 1, envMapIntensity: 0.45, side: THREE.DoubleSide });
    disposables.push(mixMat);
    addMesh(shoreMix.build(), mixMat, 'see-uferuebergang', true);
    const shoreGrassMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.grass.map, 1, 1), color: 0xa9bb84, roughness: 1, envMapIntensity: 0.5, side: THREE.DoubleSide });
    disposables.push(shoreGrassMat);
    addMesh(shoreGrass.build(), shoreGrassMat, 'see-uferwiese', true);

    const lakeGeo = new THREE.CircleGeometry(LAKE.r + 1, 64);
    disposables.push(lakeGeo);
    lakeGeo.rotateX(-Math.PI / 2);
    const lake = addMesh(lakeGeo, lakeWaterMat, 'see-wasser', false);
    lake.position.set(LAKE.x, 0.018, LAKE.z);
    lake.updateMatrix();

    // Uferweg als heller Schotterweg rund um den See.
    const pathPts: P2[] = [];
    for (let i = 0; i <= 48; i += 1) {
      const a = (i / 48) * Math.PI * 2;
      const rr = LAKE.r + 47 + 2.0 * Math.sin(a * 4);
      pathPts.push({ x: LAKE.x + Math.cos(a) * rr, z: LAKE.z + Math.sin(a) * rr });
    }
    const pathBatch = new GeoBatch();
    addRibbon(pathBatch, pathPts, 3.4, -0.018, 0.3);
    addMesh(pathBatch.build(), mats.dirt, 'see-uferweg', true);

    // Schilf am Ufer (InstancedMesh, drei Halme pro Büschel).
    const reedParts: THREE.BufferGeometry[] = [];
    const reedPaint = (geoIn: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
      const g = geoIn.index ? geoIn.toNonIndexed() : geoIn;
      const c = new THREE.Color(color);
      const cnt = g.getAttribute('position').count;
      const cols = new Float32Array(cnt * 3);
      for (let k = 0; k < cnt; k += 1) {
        cols[k * 3] = c.r;
        cols[k * 3 + 1] = c.g;
        cols[k * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      return g;
    };
    for (const [ox, oz, h, tilt] of [[0, 0, 2.0, 0], [0.28, 0.12, 1.65, 0.12], [-0.24, -0.1, 1.8, -0.15]] as const) {
      const g = new THREE.ConeGeometry(0.06, h, 4, 1);
      g.translate(ox, h / 2, oz);
      if (tilt) g.rotateZ(tilt);
      reedParts.push(reedPaint(g, 0x6b7a4a));
      const head = new THREE.ConeGeometry(0.09, 0.42, 4, 1);
      head.translate(ox, h + 0.12, oz);
      reedParts.push(reedPaint(head, 0x7d6a44));
    }
    const reedGeo = mergeGeometries(reedParts, false)!;
    reedParts.forEach((g) => g.dispose());
    disposables.push(reedGeo);
    const reedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, envMapIntensity: 0.35 });
    disposables.push(reedMat);
    const reedSpots: Array<{ x: number; z: number; yaw: number; s: number }> = [];
    const jettyAngle = 0.91;
    for (let i = 0; i < 150; i += 1) {
      const a = rnd() * Math.PI * 2;
      if (Math.abs(((a - jettyAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.16) continue;
      // Schilf gern in Gruppen an einigen Uferabschnitten.
      const cluster = Math.sin(a * 4 + 0.7);
      if (cluster < 0.05 && i % 3 !== 0) continue;
      const rr = LAKE.r + 1 + rnd() * 10;
      reedSpots.push({ x: LAKE.x + Math.cos(a) * rr, z: LAKE.z + Math.sin(a) * rr, yaw: rnd() * Math.PI * 2, s: 0.75 + rnd() * 0.65 });
    }
    const reeds = new THREE.InstancedMesh(reedGeo, reedMat, reedSpots.length);
    reeds.name = 'see-schilf';
    const rd = new THREE.Object3D();
    reedSpots.forEach((sp, i) => {
      rd.position.set(sp.x, -0.04, sp.z);
      rd.rotation.set(0, sp.yaw, 0);
      rd.scale.set(sp.s, sp.s, sp.s);
      rd.updateMatrix();
      reeds.setMatrixAt(i, rd.matrix);
    });
    reeds.instanceMatrix.needsUpdate = true;
    group.add(reeds);

    // Holzsteg am Südostufer (Richtung Kamerastandort).
    const dirX = Math.cos(jettyAngle);
    const dirZ = Math.sin(jettyAngle);
    const jettyYaw = Math.atan2(-dirX, -dirZ);
    const shoreX = LAKE.x + dirX * (LAKE.r + 5);
    const shoreZ = LAKE.z + dirZ * (LAKE.r + 5);
    const jettyCenter = { x: shoreX - dirX * 10.5, z: shoreZ - dirZ * 10.5 };
    for (let i = 0; i < 11; i += 1) {
      const t = i - 5;
      const p = { x: jettyCenter.x - dirX * (t * 1.85), z: jettyCenter.z - dirZ * (t * 1.85) };
      decoWood.push({ x: p.x, y: 0.38, z: p.z, sx: 2.7, sy: 0.14, sz: 1.7, yaw: jettyYaw, color: 0x8a6c48 });
    }
    // Stegpfosten im Wasser.
    for (const along of [-8.2, -3.0, 2.4, 8.0]) {
      for (const side of [-1.18, 1.18]) {
        const bx = jettyCenter.x - dirX * along + dirZ * side * -1;
        const bz = jettyCenter.z - dirZ * along + dirX * side;
        decoWood.push({ x: bx, y: 0.25, z: bz, sx: 0.24, sy: 1.5, sz: 0.24, yaw: jettyYaw, color: 0x6a5238 });
      }
    }
    // Uferbänke mit Blick auf den See.
    const benchSpots: Array<[number, number]> = [
      [jettyAngle + 0.32, LAKE.r + 35],
      [jettyAngle - 0.42, LAKE.r + 35],
      [jettyAngle + 0.95, LAKE.r + 36],
    ];
    for (const [a, rr] of benchSpots) {
      const cx = LAKE.x + Math.cos(a) * rr;
      const cz = LAKE.z + Math.sin(a) * rr;
      const yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
      pushLocalBox(decoWood, cx, cz, yaw, 0, 0.52, 0, 1.9, 0.12, 0.52, 0x8a6c48);
      pushLocalBox(decoWood, cx, cz, yaw, 0, 0.88, -0.24, 1.9, 0.5, 0.1, 0x8a6c48);
      pushLocalBox(decoDark, cx, cz, yaw, -0.72, 0.3, 0, 0.12, 0.6, 0.46, 0x2c2e2c);
      pushLocalBox(decoDark, cx, cz, yaw, 0.72, 0.3, 0, 0.12, 0.6, 0.46, 0x2c2e2c);
    }
    // Sträucher am Uferrand.
    for (let i = 0; i < 46; i += 1) {
      const a = rnd() * Math.PI * 2;
      if (Math.abs(((a - jettyAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.2) continue;
      const rr = LAKE.r + 42 + rnd() * 18;
      decoBush.push({ x: LAKE.x + Math.cos(a) * rr, y: 0.4, z: LAKE.z + Math.sin(a) * rr, s: 0.8 + rnd() * 0.9, color: 0x5c7446 + ((i % 3) * 0x040502) });
    }
  }

  // ---------- Bach vom See in einen kleinen Teich ----------
  {
    const stream: P2[] = [
      { x: LAKE.x + 18, z: LAKE.z + LAKE.r - 4 },
      { x: -330, z: 548 },
      { x: -300, z: 585 },
      { x: -268, z: 618 },
      { x: POND.x, z: POND.z },
    ];
    const bank = new GeoBatch();
    addRibbon(bank, stream, 15, -0.028, 0.2);
    addMesh(bank.build(), mats.sand, 'bach-ufer', true);
    const water = new GeoBatch();
    addRibbon(water, stream, 6.2, 0.012, 0.2);
    addMesh(water.build(), mats.water, 'bach-wasser', false);
    const pondGeo = new THREE.CircleGeometry(POND.r, 36);
    disposables.push(pondGeo);
    pondGeo.rotateX(-Math.PI / 2);
    const pond = addMesh(pondGeo, mats.water, 'teich-wasser', false);
    pond.position.set(POND.x, 0.014, POND.z);
    pond.updateMatrix();
    const pondBank = new GeoBatch();
    for (let i = 0; i < 32; i += 1) {
      const a0 = (i / 32) * Math.PI * 2;
      const a1 = ((i + 1) / 32) * Math.PI * 2;
      const p = (a: number, r: number): [number, number, number] => [POND.x + Math.cos(a) * r, -0.026, POND.z + Math.sin(a) * r];
      pondBank.addQuad(p(a0, POND.r - 1), p(a0, POND.r + 7), p(a1, POND.r + 7), p(a1, POND.r - 1), [0, 1, 0]);
    }
    addMesh(pondBank.build(), mats.sand, 'teich-ufer', true);
  }

  // ---------- Felder ----------
  const fields: Array<{ x: number; z: number; w: number; d: number; rot: number; mat: number }> = [
    { x: 70, z: 560, w: 150, d: 105, rot: 0.12, mat: 0 },
    { x: -90, z: 555, w: 125, d: 92, rot: -0.07, mat: 1 },
    { x: 430, z: 570, w: 100, d: 82, rot: 0.3, mat: 2 },
    { x: -150, z: 475, w: 105, d: 78, rot: 0.05, mat: 3 },
    { x: 85, z: 690, w: 160, d: 78, rot: 0.04, mat: 4 },
    { x: 420, z: 395, w: 82, d: 58, rot: -0.15, mat: 5 },
    { x: -430, z: -40, w: 90, d: 62, rot: 0.2, mat: 1 },
    { x: -500, z: 180, w: 86, d: 58, rot: -0.25, mat: 2 },
    { x: 540, z: -220, w: 110, d: 74, rot: 0.18, mat: 0 },
    { x: -260, z: -520, w: 100, d: 70, rot: 0.1, mat: 3 },
    { x: 140, z: -560, w: 120, d: 72, rot: -0.12, mat: 4 },
  ];
  const fieldColorMatCache = mats.fields;
  fields.forEach((f, i) => {
    const geo = new THREE.PlaneGeometry(f.w, f.d, 1, 1);
    disposables.push(geo);
    geo.rotateX(-Math.PI / 2);
    // UV auf Meter bringen, damit die Textur nicht verzerrt.
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k += 1) uv.setXY(k, uv.getX(k) * f.w * 0.08, uv.getY(k) * f.d * 0.08);
    uv.needsUpdate = true;
    const mesh = addMesh(geo, fieldColorMatCache[f.mat % fieldColorMatCache.length]!, `feld-${i}`, true);
    mesh.position.set(f.x, -0.042, f.z);
    mesh.rotation.y = f.rot;
    mesh.updateMatrix();
  });

  // ---------- Reihenkulturen auf den Feldern (InstancedMesh) ----------
  {
    const rowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0, envMapIntensity: 0.4 });
    disposables.push(rowMat);
    const rowColors = [0x9fb06a, 0x8ba162, 0xb4aa70, 0x7f9962, 0xb0a96c, 0x8ea368];
    const defs: Array<{ x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; color: number }> = [];
    for (const f of fields) {
      const rows = Math.max(5, Math.floor(f.w / 4.4));
      const baseCol = rowColors[f.mat % rowColors.length]!;
      const c = Math.cos(f.rot);
      const sn = Math.sin(f.rot);
      for (let r = 0; r < rows; r += 1) {
        const lx = -f.w / 2 + (r + 0.5) * (f.w / rows);
        defs.push({
          x: f.x + lx * c,
          y: 0.08,
          z: f.z - lx * sn,
          yaw: f.rot,
          sx: Math.min(1.25, f.w / rows * 0.48),
          sy: 0.24,
          sz: f.d - 6,
          color: r % 2 === 0 ? baseCol : (baseCol ^ 0x0a0a06),
        });
      }
    }
    const rowGeo = new THREE.BoxGeometry(1, 1, 1);
    disposables.push(rowGeo);
    const rows = new THREE.InstancedMesh(rowGeo, rowMat, defs.length);
    rows.name = 'feld-reihen';
    const o = new THREE.Object3D();
    defs.forEach((r, i) => {
      o.position.set(r.x, r.y, r.z);
      o.rotation.set(0, r.yaw, 0);
      o.scale.set(r.sx, r.sy, r.sz);
      o.updateMatrix();
      rows.setMatrixAt(i, o.matrix);
      rows.setColorAt(i, new THREE.Color(r.color));
    });
    rows.instanceMatrix.needsUpdate = true;
    if (rows.instanceColor) rows.instanceColor.needsUpdate = true;
    rows.castShadow = false;
    rows.receiveShadow = true;
    group.add(rows);
  }

  // ---------- Feldwege (Sand/Erde) ----------
  {
    const paths: P2[][] = [
      [{ x: 245, z: 520 }, { x: 150, z: 496 }, { x: 40, z: 476 }, { x: -80, z: 470 }, { x: -180, z: 456 }, { x: -262, z: 446 }],
      [{ x: 245, z: 520 }, { x: 200, z: 568 }, { x: 120, z: 604 }],
      [{ x: 372, z: 290 }, { x: 345, z: 365 }, { x: 298, z: 445 }, { x: 245, z: 520 }],
      [{ x: -470, z: 16 }, { x: -468, z: 122 }, { x: -438, z: 230 }, { x: -392, z: 322 }, { x: -372, z: 338 }],
      [{ x: -302, z: 522 }, { x: -180, z: 560 }, { x: -60, z: 600 }, { x: 60, z: 622 }],
      [{ x: 245, z: 520 }, { x: 300, z: 504 }, { x: 360, z: 494 }, { x: 430, z: 480 }],
      [{ x: -120, z: 608 }, { x: -185, z: 590 }, { x: -220, z: 560 }],
    ];
    const batch = new GeoBatch();
    for (const path of paths) addRibbon(batch, path, 3.6, -0.02, 0.28);
    addMesh(batch.build(), mats.dirt, 'feldwege', true);
    // Dorfstraße: heller Belag mit Bordstein, Bürgersteig und Grünstreifen.
    const streetLine: P2[] = [{ x: 186, z: 496.6 }, { x: 245, z: 520 }, { x: 306, z: 538.2 }];
    const offsetLine = (pts: P2[], off: number): P2[] => pts.map((pt, i) => {
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      return { x: pt.x + (-dz / len) * off, z: pt.z + (dx / len) * off };
    });
    const street = new GeoBatch();
    addRibbon(street, streetLine, 5.4, -0.015, 0.25);
    addMesh(street.build(), mats.asphaltWorn, 'dorfstrasse', true);
    const sideMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.concrete.map, 1, 1), color: 0xd8d2c4, roughness: 0.95, envMapIntensity: 0.4, side: THREE.DoubleSide });
    const greenStripMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.grass.map, 1, 1), color: 0x9db27a, roughness: 1.0, envMapIntensity: 0.45, side: THREE.DoubleSide });
    disposables.push(sideMat, greenStripMat);
    const curbs = new GeoBatch();
    const walks = new GeoBatch();
    const strips = new GeoBatch();
    for (const side of [-1, 1]) {
      addRibbon(curbs, offsetLine(streetLine, side * 2.86), 0.36, 0.035, 0.25);
      addRibbon(walks, offsetLine(streetLine, side * 3.65), 1.2, -0.012, 0.25);
      addRibbon(strips, offsetLine(streetLine, side * 5.2), 1.7, -0.036, 0.25);
    }
    addMesh(curbs.build(), sideMat, 'dorfstrasse-bordstein', true);
    addMesh(walks.build(), sideMat, 'dorfstrasse-buergersteig', true);
    addMesh(strips.build(), greenStripMat, 'dorfstrasse-gruenstreifen', true);
  }

  // ---------- Dorf, Höfe, Scheunen (Instancing) ----------
  interface HouseDef {
    x: number;
    z: number;
    yaw: number;
    w: number;
    h: number;
    d: number;
    roofH: number;
    wall: number;
    roof: number;
    kind: 'house' | 'church' | 'barn' | 'shed' | 'farmhouse';
    timber: boolean;
    shutters: number;
  }
  const houses: HouseDef[] = [];
  const streetDx = 110;
  const streetDz = 38;
  const sLen = Math.hypot(streetDx, streetDz);
  const sdx = streetDx / sLen;
  const sdz = streetDz / sLen;
  const nrmX = -sdz;
  const nrmZ = sdx;
  const streetYaw = Math.atan2(-sdz, sdx);
  const streetAt = (t: number, side: number, off: number): { x: number; z: number } => ({
    x: 190 + sdx * sLen * t + nrmX * side * off,
    z: 498 + sdz * sLen * t + nrmZ * side * off,
  });
  const wallColors = [0xfff6e4, 0xf6ecd8, 0xfff8ea, 0xeadfc8];
  const roofColors = [0xa4573f, 0x8e4c3c, 0xb0684c, 0x7a4a40];
  const shutterColors = [0x5c6f58, 0x7a4a48, 0x566a78, 0x6e5a46];
  for (let i = 0; i < 10; i += 1) {
    const t = 0.08 + i * 0.092;
    const side = i % 2 === 0 ? 1 : -1;
    const jitter = ((i * 37) % 11) / 11 - 0.5;
    const p = streetAt(t + jitter * 0.03, side, 11.5 + (i % 3) * 1.3);
    houses.push({
      x: p.x,
      z: p.z,
      yaw: streetYaw + (side > 0 ? 0 : Math.PI) + jitter * 0.12,
      w: 9.5 + (i % 3) * 1.6,
      h: 3.1 + (i % 2) * 0.7,
      d: 7.2 + (i % 2) * 0.8,
      roofH: 2.7 + (i % 3) * 0.35,
      wall: wallColors[i % wallColors.length]!,
      roof: roofColors[i % roofColors.length]!,
      kind: 'house',
      timber: i % 3 === 1,
      shutters: shutterColors[i % shutterColors.length]!,
    });
  }
  // Kirche mit Turm im Dorf.
  const churchPos = streetAt(0.5, 1, 27);
  houses.push({ x: churchPos.x, z: churchPos.z, yaw: streetYaw, w: 13, h: 6.2, d: 8.5, roofH: 4.2, wall: 0xfff9ee, roof: 0x6e5a50, kind: 'church', timber: false, shutters: 0 });
  // Drei Bauernhöfe mit Scheune, Schuppen und Wohnhaus.
  const farms: Array<{ x: number; z: number; yaw: number }> = [
    { x: 55, z: 625, yaw: 0.25 },
    { x: -140, z: 612, yaw: -0.2 },
    { x: 470, z: 470, yaw: 0.5 },
  ];
  for (const f of farms) {
    houses.push({ x: f.x, z: f.z, yaw: f.yaw, w: 16, h: 5.8, d: 10, roofH: 4.1, wall: 0x8d6446, roof: 0x6b5b53, kind: 'barn', timber: false, shutters: 0 });
    houses.push({ x: f.x + Math.cos(f.yaw) * 15, z: f.z - Math.sin(f.yaw) * 15, yaw: f.yaw + 0.1, w: 8.5, h: 3.4, d: 6.5, roofH: 2.4, wall: 0x9c7754, roof: 0x74605a, kind: 'shed', timber: false, shutters: 0 });
    houses.push({ x: f.x - Math.cos(f.yaw) * 14, z: f.z + Math.sin(f.yaw) * 14, yaw: f.yaw - 0.25, w: 10, h: 3.6, d: 8, roofH: 2.9, wall: 0xf6ecd8, roof: 0xa4573f, kind: 'farmhouse', timber: true, shutters: shutterColors[(Math.round(f.x) + 4) % shutterColors.length]! });
  }
  {
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    // Dach: Dreiecksprisma mit First entlang der lokalen x-Achse.
    const roofPos: number[] = [];
    const roofNor: number[] = [];
    const roofUv: number[] = [];
    const roofIdx: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
      const base = roofPos.length / 3;
      roofPos.push(...a, ...b, ...c, ...d);
      for (let k = 0; k < 4; k += 1) roofNor.push(...n);
      roofUv.push(0, 0, 1, 0, 1, 1, 0, 1);
      roofIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    // Zwei Dachschrägen.
    quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0], [-0.5, 1, 0], [0, 0.7, 0.7]);
    quad([0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, 0], [0.5, 1, 0], [0, 0.7, -0.7]);
    // Giebel links/rechts.
    quad([-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [-0.5, 1, 0], [-1, 0, 0]);
    quad([0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, 0], [0.5, 1, 0], [1, 0, 0]);
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
    roofGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roofNor, 3));
    roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roofUv, 2));
    roofGeo.setIndex(roofIdx);
    disposables.push(wallGeo, roofGeo);
    const wallMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.plaster.map, 1, 1), color: 0xffffff, roughness: 0.95, metalness: 0, envMapIntensity: 0.45 });
    const roofMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.roof.map, 1, 1), color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.45 });
    disposables.push(wallMat, roofMat);
    const walls = new THREE.InstancedMesh(wallGeo, wallMat, houses.length);
    const roofs = new THREE.InstancedMesh(roofGeo, roofMat, houses.length);
    walls.name = 'dorf-haeuser';
    roofs.name = 'dorf-daecher';
    walls.castShadow = false;
    walls.receiveShadow = true;
    roofs.castShadow = false;
    roofs.receiveShadow = true;
    const d = new THREE.Object3D();
    houses.forEach((h, i) => {
      d.position.set(h.x, h.h / 2 - 0.02, h.z);
      d.rotation.set(0, h.yaw, 0);
      d.scale.set(h.w, h.h, h.d);
      d.updateMatrix();
      walls.setMatrixAt(i, d.matrix);
      walls.setColorAt(i, new THREE.Color(h.wall));
      d.position.set(h.x, h.h - 0.03, h.z);
      d.rotation.set(0, h.yaw, 0);
      d.scale.set(h.w + 0.9, h.roofH, h.d + 0.9);
      d.updateMatrix();
      roofs.setMatrixAt(i, d.matrix);
      roofs.setColorAt(i, new THREE.Color(h.roof));
    });
    walls.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    if (walls.instanceColor) walls.instanceColor.needsUpdate = true;
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
    group.add(walls, roofs);

    // Fassadendetails: Gläser, Rahmen mit Kreuz, Läden, Türen, Blumenkästen, Fachwerk, Kamine, Scheunentore.
    const glassDefs: Array<{ x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number }> = [];
    const trim = decoTrim;
    const addGlass = (h: HouseDef, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number): void => {
      const p = localToWorld(h.x, h.z, h.yaw, lx, lz);
      glassDefs.push({ x: p.x, y: ly, z: p.z, yaw: h.yaw, sx, sy, sz });
    };
    const flowerColors = [0xb85a4a, 0xc9b05a, 0xb07888, 0xd08a4a];
    for (let hi = 0; hi < houses.length; hi += 1) {
      const h = houses[hi]!;
      const front = -1;
      if (h.kind === 'barn') {
        // Großes Scheunentor, Rahmen, Eckpfosten und senkrechte Holzschalung.
        pushLocalBox(trim, h.x, h.z, h.yaw, 0, 1.92, front * (h.d / 2 + 0.06), 5.0, 3.8, 0.1, 0xd6c8ab);
        pushLocalBox(trim, h.x, h.z, h.yaw, 0, 1.82, front * (h.d / 2 + 0.1), 4.4, 3.5, 0.14, 0x5a422c);
        pushLocalBox(trim, h.x, h.z, h.yaw, 0, 2.2, front * (h.d / 2 + 0.19), 4.4, 0.22, 0.08, 0x45331f);
        pushLocalBox(trim, h.x, h.z, h.yaw, 0, 1.1, front * (h.d / 2 + 0.19), 4.4, 0.22, 0.08, 0x45331f);
        pushLocalBox(trim, h.x, h.z, h.yaw, 0, 1.8, front * (h.d / 2 + 0.19), 0.22, 3.5, 0.08, 0x45331f);
        const battens = 11;
        for (let k = 0; k < battens; k += 1) {
          const lx = -h.w / 2 + 0.5 + (k / (battens - 1)) * (h.w - 1.0);
          if (Math.abs(lx) < 2.6) continue;
          for (const side of [-1, 1]) {
            pushLocalBox(trim, h.x, h.z, h.yaw, lx, h.h / 2, side * (h.d / 2 + 0.035), 0.2, h.h, 0.08, 0x5c4530);
          }
          pushLocalBox(trim, h.x, h.z, h.yaw, lx, h.h / 2, front * (h.d / 2 + 0.16), 0.2, h.h, 0.08, 0x5c4530);
        }
        for (const side of [-1, 1]) {
          pushLocalBox(trim, h.x, h.z, h.yaw, 0, h.h * 0.56, side * (h.d / 2 + 0.045), h.w, 0.28, 0.09, 0x4a3624);
          pushLocalBox(trim, h.x, h.z, h.yaw, 0, 0.45, side * (h.d / 2 + 0.045), h.w, 0.4, 0.09, 0x7f766a);
        }
        // Kleines Seitenfenster.
        pushLocalBox(trim, h.x, h.z, h.yaw, h.w * 0.36, h.h * 0.6, front * (h.d / 2 + 0.045), 1.2, 1.1, 0.08, 0xd6c8ab);
        addGlass(h, h.w * 0.36, h.h * 0.6, front * (h.d / 2 + 0.09), 0.9, 0.85, 0.08);
        continue;
      }
      const isChurch = h.kind === 'church';
      const isShed = h.kind === 'shed';
      const cols = isChurch ? 3 : isShed ? 1 : Math.max(2, Math.floor(h.w / 3.6));
      const wW = isChurch ? 0.95 : 1.0;
      const hW = isChurch ? 2.5 : 1.3;
      const yWin = isChurch ? h.h * 0.55 : h.h * 0.56;
      const doorOx = isShed ? 0 : h.w * 0.5 - 1.3;
      const doorCol = [0x5c4030, 0x4f5d52, 0x51453c, 0x4d5a66][hi % 4]!;
      for (const side of [-1, 1]) {
        if (isShed && side === 1) continue;
        for (let c = 0; c < cols; c += 1) {
          const ox = cols === 1 ? 0 : (c - (cols - 1) / 2) * (h.w / Math.max(2, cols + (isShed ? 0 : 0.4)));
          if (side === front && !isChurch) {
            if (isShed && Math.abs(ox - doorOx) < 1.6) continue;
            if (!isShed && Math.abs(ox - doorOx) < 1.55) continue;
          }
          const zf = side * (h.d / 2);
          addGlass(h, ox, yWin, zf + side * 0.07, wW, hW, 0.08);
          pushLocalBox(trim, h.x, h.z, h.yaw, ox, yWin, zf + side * 0.04, wW + 0.28, hW + 0.28, 0.09, 0xf1ece0);
          pushLocalBox(trim, h.x, h.z, h.yaw, ox, yWin, zf + side * 0.125, 0.075, hW, 0.05, 0xe6e0d2);
          pushLocalBox(trim, h.x, h.z, h.yaw, ox, yWin, zf + side * 0.125, wW, 0.075, 0.05, 0xe6e0d2);
          pushLocalBox(trim, h.x, h.z, h.yaw, ox, yWin - hW / 2 - 0.12, zf + side * 0.17, wW + 0.42, 0.1, 0.26, 0xd9d2c2);
          if (h.shutters && !isShed) {
            for (const sh of [-1, 1]) {
              pushLocalBox(trim, h.x, h.z, h.yaw, ox + sh * (wW / 2 + 0.35), yWin, zf + side * 0.11, 0.44, hW + 0.12, 0.09, h.shutters);
            }
          }
          if (side === front && !isChurch) {
            pushLocalBox(trim, h.x, h.z, h.yaw, ox, yWin - hW / 2 - 0.28, zf + side * 0.3, wW + 0.2, 0.22, 0.32, 0x6a4a36);
            for (let f = 0; f < 3; f += 1) {
              const fx = ox + (f - 1) * (wW * 0.32);
              pushLocalBox(trim, h.x, h.z, h.yaw, fx, yWin - hW / 2 - 0.12, zf + side * 0.3, 0.17, 0.16, 0.18, flowerColors[(hi + f) % flowerColors.length]!);
            }
          }
        }
      }
      // Haustür mit Rahmen und Stufe.
      if (!isChurch) {
        pushLocalBox(trim, h.x, h.z, h.yaw, doorOx, 1.22, front * (h.d / 2 + 0.045), 1.46, 2.36, 0.09, 0xf1ece0);
        pushLocalBox(trim, h.x, h.z, h.yaw, doorOx, 1.12, front * (h.d / 2 + 0.09), 1.16, 2.1, 0.13, doorCol);
        pushLocalBox(trim, h.x, h.z, h.yaw, doorOx + 0.38, 1.15, front * (h.d / 2 + 0.17), 0.1, 0.1, 0.08, 0xc9b36a);
        pushLocalBox(trim, h.x, h.z, h.yaw, doorOx, 0.09, front * (h.d / 2 + 0.55), 1.7, 0.18, 0.9, 0xa9a294);
      } else {
        pushLocalBox(trim, h.x, h.z, h.yaw, 0, 1.85, front * (h.d / 2 + 0.05), 2.8, 3.8, 0.09, 0xe2dac8);
        pushLocalBox(trim, h.x, h.z, h.yaw, 0, 1.75, front * (h.d / 2 + 0.1), 2.2, 3.5, 0.14, 0x4c3626);
        pushLocalBox(trim, h.x, h.z, h.yaw, 0, 0.1, front * (h.d / 2 + 0.6), 3.2, 0.2, 1.3, 0xa9a294);
      }
      // Fachwerk an einigen Häusern.
      if (h.timber) {
        for (const side of [-1, 1]) {
          const zf = side * (h.d / 2 + 0.035);
          for (const px of [-1, 1]) {
            pushLocalBox(trim, h.x, h.z, h.yaw, px * (h.w / 2 - 0.18), h.h / 2, zf, 0.3, h.h, 0.08, 0x5a4636);
          }
          pushLocalBox(trim, h.x, h.z, h.yaw, 0, h.h * 0.5, zf, h.w, 0.26, 0.08, 0x5a4636);
          for (const px of [-1, 1]) {
            pushLocalBox(trim, h.x, h.z, h.yaw, px * h.w * 0.24, h.h * 0.5, zf, 0.2, h.h * 0.5, 0.08, 0x5a4636);
          }
        }
      }
      // Kamin auf dem Dach.
      if (h.kind !== 'church' && h.kind !== 'shed') {
        const cx = h.w * 0.24;
        const cz = h.d * 0.12;
        const cy = h.h + h.roofH * 0.66 + 0.4;
        pushLocalBox(trim, h.x, h.z, h.yaw, cx, cy, cz, 0.72, 1.6, 0.72, 0x8a5a4a);
        pushLocalBox(trim, h.x, h.z, h.yaw, cx, cy + 0.84, cz, 0.9, 0.14, 0.9, 0x4a4038);
      }
    }
    {
      const winGeo = new THREE.BoxGeometry(1, 1, 1);
      const winMat = new THREE.MeshStandardMaterial({ color: 0x2b3a42, roughness: 0.28, metalness: 0.2, envMapIntensity: 0.85 });
      disposables.push(winGeo, winMat);
      const wins = new THREE.InstancedMesh(winGeo, winMat, glassDefs.length);
      wins.name = 'dorf-fenster';
      glassDefs.forEach((w, i) => {
        d.position.set(w.x, w.y, w.z);
        d.rotation.set(0, w.yaw, 0);
        d.scale.set(w.sx, w.sy, w.sz);
        d.updateMatrix();
        wins.setMatrixAt(i, d.matrix);
      });
      wins.instanceMatrix.needsUpdate = true;
      wins.castShadow = false;
      wins.receiveShadow = false;
      group.add(wins);
    }

    // Rasenflächen unter den Wohnhäusern und gepflasterte Höfe an den Bauernhöfen.
    {
      const lawnGeo = new THREE.PlaneGeometry(1, 1);
      lawnGeo.rotateX(-Math.PI / 2);
      const lawnMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.grass.map, 1, 1), color: 0xffffff, roughness: 1, envMapIntensity: 0.45 });
      disposables.push(lawnGeo, lawnMat);
      const lawnHouses = houses.filter((h) => h.kind === 'house' || h.kind === 'farmhouse' || h.kind === 'church');
      const lawns = new THREE.InstancedMesh(lawnGeo, lawnMat, lawnHouses.length);
      lawns.name = 'dorf-rasen';
      const lawnCols = [0x9fb680, 0xa8bd88, 0x97ae78, 0xa3b884];
      lawnHouses.forEach((h, i) => {
        d.position.set(h.x, -0.046, h.z);
        d.rotation.set(0, h.yaw, 0);
        d.scale.set(h.w + 6.4, 1, h.d + 6.4);
        d.updateMatrix();
        lawns.setMatrixAt(i, d.matrix);
        lawns.setColorAt(i, new THREE.Color(lawnCols[i % lawnCols.length]!));
      });
      lawns.instanceMatrix.needsUpdate = true;
      if (lawns.instanceColor) lawns.instanceColor.needsUpdate = true;
      lawns.castShadow = false;
      lawns.receiveShadow = true;
      group.add(lawns);
      const yard = new GeoBatch();
      for (const f of farms) {
        const c = Math.cos(f.yaw);
        const sn = Math.sin(f.yaw);
        const hw = 19;
        const hd = 13;
        const corner = (lx: number, lz: number): [number, number, number] => [f.x + lx * c + lz * sn, -0.043, f.z - lx * sn + lz * c];
        yard.addQuad(corner(-hw, -hd), corner(-hw, hd), corner(hw, hd), corner(hw, -hd), [0, 1, 0], [0, 0, 5, 0, 5, 4, 0, 4]);
      }
      addMesh(yard.build(), mats.dirt, 'hof-flaechen', true);
    }

    // Kirchturm mit Spitze.
    const towerGeo = new THREE.BoxGeometry(3.4, 13, 3.4);
    const spireGeo = new THREE.ConeGeometry(2.7, 7.5, 4);
    const towerMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.plaster.map, 1, 2), color: 0xdcd7cc, roughness: 0.95 });
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x4d4741, roughness: 0.8, metalness: 0.1 });
    disposables.push(towerGeo, spireGeo, towerMat, spireMat);
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(churchPos.x - 7.8 * Math.cos(streetYaw), 6.5, churchPos.z + 7.8 * Math.sin(streetYaw));
    tower.rotation.y = streetYaw + Math.PI / 4;
    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.copy(tower.position);
    spire.position.y = 16.7;
    spire.rotation.y = Math.PI / 4;
    group.add(tower, spire);

    // Silos an den Höfen.
    const siloGeo = new THREE.CylinderGeometry(2.1, 2.1, 9, 10);
    disposables.push(siloGeo);
    const siloMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.concrete.map, 2, 2), color: 0xb9b5aa, roughness: 0.85, metalness: 0.1 });
    disposables.push(siloMat);
    const silos = new THREE.InstancedMesh(siloGeo, siloMat, farms.length * 2);
    silos.name = 'silos';
    farms.forEach((f, i) => {
      for (let k = 0; k < 2; k += 1) {
        const ox = (k === 0 ? 7 : 10.5) * Math.cos(f.yaw) - (k === 0 ? -6 : -8) * Math.sin(f.yaw);
        const oz = (k === 0 ? 7 : 10.5) * Math.sin(f.yaw) + (k === 0 ? -6 : -8) * Math.cos(f.yaw);
        d.position.set(f.x + ox, 4.45, f.z + oz);
        d.rotation.set(0, 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        silos.setMatrixAt(i * 2 + k, d.matrix);
      }
    });
    silos.instanceMatrix.needsUpdate = true;
    group.add(silos);
  }

  // ---------- Dorf-Deko: Zäune, geparkte Autos, Sträucher ----------
  {
    // Zaun entlang der Dorfstraße, mit Lücken vor den Haustüren.
    const doorWorlds: Array<{ x: number; z: number }> = [];
    for (const h of houses) {
      if (h.kind === 'house' || h.kind === 'farmhouse' || h.kind === 'shed') {
        doorWorlds.push(localToWorld(h.x, h.z, h.yaw, h.w * 0.5 - 1.3, -(h.d / 2 + 1.0)));
      }
    }
    const fenceCol = 0x8a6c48;
    for (const side of [-1, 1]) {
      let prev: { x: number; z: number } | null = null;
      for (let d = 5; d <= sLen - 4; d += 1.75) {
        const p = streetAt(d / sLen, side, 8.4);
        let gap = false;
        for (const dw of doorWorlds) {
          if (Math.hypot(p.x - dw.x, p.z - dw.z) < 2.7) { gap = true; break; }
          // Auch vor der Hausfront (Fenster/Blumenkästen) etwas Abstand halten.
          const dx = p.x - (dw.x + sdx * 1.3);
          const dz = p.z - (dw.z + sdz * 1.3);
          if (Math.hypot(dx, dz) < 2.0) { gap = true; break; }
        }
        if (gap) { prev = null; continue; }
        decoWood.push({ x: p.x, y: 0.55, z: p.z, sx: 0.14, sy: 1.1, sz: 0.14, yaw: 0, color: fenceCol });
        if (prev) {
          const dx = p.x - prev.x;
          const dz = p.z - prev.z;
          const len = Math.hypot(dx, dz);
          const yaw = Math.atan2(dx, dz);
          const mx = (p.x + prev.x) / 2;
          const mz = (p.z + prev.z) / 2;
          decoWood.push({ x: mx, y: 0.44, z: mz, sx: 0.08, sy: 0.1, sz: len, yaw, color: fenceCol });
          decoWood.push({ x: mx, y: 0.82, z: mz, sx: 0.08, sy: 0.1, sz: len, yaw, color: fenceCol });
        }
        prev = p;
      }
    }
    // Ein paar geparkte Autos am Straßenrand.
    const cars: Array<{ t: number; side: number; color: number }> = [
      { t: 0.2, side: 1, color: 0x8f544c },
      { t: 0.54, side: -1, color: 0x4f6374 },
      { t: 0.82, side: 1, color: 0xc7bfa8 },
    ];
    for (const car of cars) {
      const p = streetAt(car.t, car.side, 4.35);
      const yaw = streetYaw;
      pushLocalBox(decoTrim, p.x, p.z, yaw, 0, 0.63, 0, 1.82, 0.58, 4.15, car.color);
      pushLocalBox(decoTrim, p.x, p.z, yaw, 0, 0.72, 0, 1.86, 0.3, 3.6, 0x3a3c3c);
      pushLocalBox(decoDark, p.x, p.z, yaw, 0, 1.06, -0.1, 1.58, 0.56, 2.05, 0x2c3438);
      pushLocalBox(decoDark, p.x, p.z, yaw, 0, 0.42, 1.32, 1.9, 0.62, 0.68, 0x242626);
      pushLocalBox(decoDark, p.x, p.z, yaw, 0, 0.42, -1.32, 1.9, 0.62, 0.68, 0x242626);
      pushLocalBox(decoTrim, p.x, p.z, yaw, 0, 0.62, 2.08, 1.86, 0.26, 0.12, 0xd9d6cc);
      pushLocalBox(decoTrim, p.x, p.z, yaw, 0, 0.62, -2.08, 1.86, 0.26, 0.12, 0xd9d6cc);
    }
    // Sträucher an den Häusern.
    for (const h of houses) {
      if (h.kind !== 'house' && h.kind !== 'farmhouse' && h.kind !== 'shed') continue;
      const spots: Array<[number, number, number]> = [
        [h.w / 2 + 2.7, -(h.d / 2 + 1.8), 0.85],
        [-(h.w / 2 + 2.7), h.d / 2 + 1.6, 0.75],
        [h.w * 0.2, h.d / 2 + 2.5, 0.7],
      ];
      for (const [lx, lz, sc] of spots) {
        const p = localToWorld(h.x, h.z, h.yaw, lx, lz);
        decoBush.push({ x: p.x, y: 0.36, z: p.z, s: sc, color: 0x5c7446 + (decoBush.length % 3) * 0x050603 });
      }
    }
  }

  // ---------- Höfe: Strohballen, Traktor mit Anhänger ----------
  {
    const baleDefs: Array<{ x: number; z: number; yaw: number; s: number }> = [];
    const offsets: Array<[number, number, number]> = [
      [-11.5, -4.2, 0.3], [-11.8, -2.2, 0.1], [-10.1, -3.4, 0.5],
      [-10.0, -1.3, 0.2], [13.0, 4.2, 0.4], [13.3, 6.2, 0.1], [11.6, 5.2, 0.7],
      [-8.4, 6.4, 0.6],
    ];
    for (const f of farms) {
      offsets.forEach(([lx, lz, dy], i) => {
        const p = localToWorld(f.x, f.z, f.yaw, lx, lz);
        baleDefs.push({ x: p.x, z: p.z, yaw: f.yaw + dy, s: 0.92 + (i % 2) * 0.1 });
      });
    }
    const baleGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.5, 12);
    const baleMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.plaster.map, 1, 1), color: 0xcdb874, roughness: 0.95, envMapIntensity: 0.4 });
    disposables.push(baleGeo, baleMat);
    const bales = new THREE.InstancedMesh(baleGeo, baleMat, baleDefs.length);
    bales.name = 'strohballen';
    const bo = new THREE.Object3D();
    baleDefs.forEach((b, i) => {
      bo.position.set(b.x, 0.82 * b.s, b.z);
      bo.rotation.set(0, b.yaw, Math.PI / 2);
      bo.scale.set(b.s, b.s, b.s);
      bo.updateMatrix();
      bales.setMatrixAt(i, bo.matrix);
    });
    bales.instanceMatrix.needsUpdate = true;
    bales.castShadow = false;
    bales.receiveShadow = true;
    group.add(bales);

    // Traktor und Anhänger auf dem ersten Hof (als Instanz-Boxen).
    const f0 = farms[0]!;
    const tp = localToWorld(f0.x, f0.z, f0.yaw, 7.5, 3.0);
    const ty = f0.yaw + 0.45;
    const green = 0x4f6b3f;
    const dark = 0x262a2a;
    pushLocalBox(decoTrim, tp.x, tp.z, ty, 0, 1.22, 0, 2.0, 1.1, 3.3, green);
    pushLocalBox(decoTrim, tp.x, tp.z, ty, 0, 1.58, 1.45, 1.3, 0.72, 1.5, green);
    pushLocalBox(decoTrim, tp.x, tp.z, ty, 0, 1.2, 1.9, 1.5, 0.36, 0.2, 0x3a3c3c);
    pushLocalBox(decoDark, tp.x, tp.z, ty, 0, 2.5, -0.55, 1.52, 1.42, 1.45, 0x39474b);
    pushLocalBox(decoTrim, tp.x, tp.z, ty, 0, 3.28, -0.55, 1.74, 0.14, 1.66, green);
    for (const wx of [-1.02, 1.02]) {
      pushLocalBox(decoDark, tp.x, tp.z, ty, wx, 0.84, -0.85, 0.55, 1.62, 1.62, dark);
    }
    for (const wx of [-0.94, 0.94]) {
      pushLocalBox(decoDark, tp.x, tp.z, ty, wx, 0.48, 1.3, 0.42, 0.96, 0.96, dark);
    }
    pushLocalBox(decoDark, tp.x, tp.z, ty, 0.58, 2.9, 1.7, 0.14, 1.4, 0.14, dark);
    // Anhänger hinter dem Traktor.
    pushLocalBox(decoWood, tp.x, tp.z, ty, 0, 1.15, -4.4, 2.1, 1.0, 3.7, 0x7a5a3a);
    pushLocalBox(decoWood, tp.x, tp.z, ty, 0, 1.75, -4.4, 2.14, 0.16, 3.74, 0x6a4e32);
    pushLocalBox(decoDark, tp.x, tp.z, ty, 0, 0.62, -3.2, 0.16, 0.16, 1.6, dark);
    for (const wx of [-1.05, 1.05]) {
      pushLocalBox(decoDark, tp.x, tp.z, ty, wx, 0.44, -4.7, 0.4, 0.88, 0.88, dark);
    }
    // Zweiter Traktor (kleiner, andersfarbig) auf dem Hof am See.
    const f2 = farms[2]!;
    const tp2 = localToWorld(f2.x, f2.z, f2.yaw, -7.0, 5.5);
    const ty2 = f2.yaw - 0.5;
    const blue = 0x4c6478;
    pushLocalBox(decoTrim, tp2.x, tp2.z, ty2, 0, 1.2, 0, 1.9, 1.05, 3.1, blue);
    pushLocalBox(decoTrim, tp2.x, tp2.z, ty2, 0, 1.54, 1.35, 1.25, 0.7, 1.4, blue);
    pushLocalBox(decoDark, tp2.x, tp2.z, ty2, 0, 2.42, -0.5, 1.45, 1.35, 1.4, 0x39474b);
    pushLocalBox(decoTrim, tp2.x, tp2.z, ty2, 0, 3.15, -0.5, 1.66, 0.14, 1.6, 0x4c6478);
    for (const wx of [-0.98, 0.98]) {
      pushLocalBox(decoDark, tp2.x, tp2.z, ty2, wx, 0.8, -0.8, 0.5, 1.54, 1.54, dark);
    }
    for (const wx of [-0.9, 0.9]) {
      pushLocalBox(decoDark, tp2.x, tp2.z, ty2, wx, 0.46, 1.22, 0.4, 0.92, 0.92, dark);
    }
  }

  // ---------- Instanz-Boxen (Holz, Rahmen/Farben, dunkle Teile) und Sträucher bauen ----------
  {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    disposables.push(boxGeo);
    const woodMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.plaster.map, 1, 1), color: 0xffffff, roughness: 0.92, envMapIntensity: 0.4 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, envMapIntensity: 0.45 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.05, envMapIntensity: 0.45 });
    disposables.push(woodMat, trimMat, darkMat);
    const buildBoxes = (list: InstBox[], mat: THREE.Material, name: string): void => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(boxGeo, mat, list.length);
      mesh.name = name;
      const o = new THREE.Object3D();
      list.forEach((b, i) => {
        o.position.set(b.x, b.y, b.z);
        o.rotation.set(0, b.yaw, 0);
        o.scale.set(b.sx, b.sy, b.sz);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        mesh.setColorAt(i, new THREE.Color(b.color));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    buildBoxes(decoWood, woodMat, 'holz-deko');
    buildBoxes(decoTrim, trimMat, 'fassaden-und-farben');
    buildBoxes(decoDark, darkMat, 'dunkle-deko');

    const bushGeo = new THREE.IcosahedronGeometry(1, 0);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, flatShading: true, envMapIntensity: 0.35 });
    disposables.push(bushGeo, bushMat);
    if (decoBush.length) {
      const bushes = new THREE.InstancedMesh(bushGeo, bushMat, decoBush.length);
      bushes.name = 'straeucher';
      const o = new THREE.Object3D();
      decoBush.forEach((b, i) => {
        o.position.set(b.x, b.y, b.z);
        o.rotation.set(0, (i * 1.7) % 6.28, 0);
        o.scale.set(b.s * 1.15, b.s * 0.8, b.s * 1.15);
        o.updateMatrix();
        bushes.setMatrixAt(i, o.matrix);
        bushes.setColorAt(i, new THREE.Color(b.color));
      });
      bushes.instanceMatrix.needsUpdate = true;
      if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
      bushes.castShadow = false;
      bushes.receiveShadow = true;
      group.add(bushes);
    }
  }

  // ---------- Bäume: zwei InstancedMeshes (Nadel- und Laubbäume) mit LOD ----------
  interface TreeDef {
    x: number;
    z: number;
    y: number;
    s: number;
    tint: number;
    kind: 0 | 1;
  }
  const trees: TreeDef[] = [];
  const treeClear = (x: number, z: number): boolean => {
    // v1.21: Im Berggebiet steht der eigene Nadelwald, keine ebenen Streubaeume.
    if (inBergReserved(x, z, 9)) return false;
    if (inStuntReserved(x, z, 10)) return false;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 10) return false;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 52) return false;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 8) return false;
    for (const f of farms) if (Math.hypot(x - f.x, z - f.z) < 26) return false;
    for (const road of HW_ROADS) if (distanceToPath(x, z, road).dist < road.width * 0.5 + 7) return false;
    return true;
  };
  const addTree = (x: number, z: number, y: number, kind: 0 | 1, scale: number) => {
    trees.push({ x, z, y, kind, s: scale, tint: 0.82 + rnd() * 0.3 });
  };
  // Innere Baumgruppen zwischen Stadt und Autobahnring.
  const clusters: Array<[number, number, number, number]> = [
    [-440, -160, 62, 22],
    [440, -120, 58, 22],
    [120, -500, 66, 26],
    [330, -430, 52, 20],
    [-190, -520, 58, 22],
    [-500, 310, 48, 18],
    [-90, 675, 48, 18],
    [560, -300, 42, 16],
    [-560, -400, 46, 18],
    [600, 110, 40, 15],
    [-560, 460, 42, 16],
  ];
  for (const [cx, cz, radius, count] of clusters) {
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < count * 6) {
      tries += 1;
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * radius;
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      const r = Math.hypot(x, z);
      if (r < 440 || r > HW_RADIUS - 28 || !treeClear(x, z)) continue;
      let onField = false;
      for (const f of fields) {
        // grob: Feld-Rechteck in lokalen Achsen
        const dx = x - f.x;
        const dz = z - f.z;
        const c = Math.cos(-f.rot);
        const s = Math.sin(-f.rot);
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;
        if (Math.abs(lx) < f.w / 2 + 3 && Math.abs(lz) < f.d / 2 + 3) {
          onField = true;
          break;
        }
      }
      if (onField) continue;
      addTree(x, z, -0.06, rnd() < 0.68 ? 0 : 1, 0.85 + rnd() * 0.65);
      placed += 1;
    }
  }
  // Vereinzelte Bäume und kleine Gruppen zwischen Stadt und Ring.
  for (let i = 0; i < 150; i += 1) {
    const a = rnd() * Math.PI * 2;
    const rr = 450 + rnd() * 270;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    if (!treeClear(x, z)) continue;
    let onField = false;
    for (const f of fields) {
      const dx = x - f.x;
      const dz = z - f.z;
      const c = Math.cos(-f.rot);
      const s = Math.sin(-f.rot);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) < f.w / 2 + 3 && Math.abs(lz) < f.d / 2 + 3) { onField = true; break; }
    }
    if (onField) continue;
    addTree(x, z, -0.06, rnd() < 0.6 ? 0 : 1, 0.8 + rnd() * 0.7);
  }
  // Bäume am Seeufer und im Dorf.
  for (let i = 0; i < 22; i += 1) {
    const a = (i / 22) * Math.PI * 2 + 0.2;
    if (i % 3 === 0) continue;
    const rr = LAKE.r + 56 + rnd() * 14;
    const x = LAKE.x + Math.cos(a) * rr;
    const z = LAKE.z + Math.sin(a) * rr;
    if (treeClear(x, z)) addTree(x, z, -0.06, i % 2 === 0 ? 1 : 0, 0.9 + rnd() * 0.4);
  }
  // Hofbäume an den Dorfhäusern.
  for (let i = 0; i < 10; i += 1) {
    if (i % 2 === 1) continue;
    const h = houses[i]!;
    if (h.kind !== 'house') continue;
    const sideSign = i % 4 === 0 ? 1 : -1;
    const p = localToWorld(h.x, h.z, h.yaw, sideSign * (h.w / 2 + 3.4), -(h.d / 2 + 2.6));
    addTree(p.x, p.z, -0.06, 1, 0.85 + rnd() * 0.3);
  }
  // Je ein Obstbaum im Hof jedes Wohnhauses.
  for (let i = 1; i < houses.length; i += 3) {
    const h = houses[i]!;
    if (h.kind !== 'house' && h.kind !== 'farmhouse') continue;
    const p = localToWorld(h.x, h.z, h.yaw, h.w / 2 + 4.2, h.d / 2 + 2.2);
    addTree(p.x, p.z, -0.06, 1, 0.7 + rnd() * 0.25);
  }
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const x = VILLAGE.x + Math.cos(a) * (58 + rnd() * 10);
    const z = VILLAGE.z + Math.sin(a) * (58 + rnd() * 10);
    if (Math.hypot(x, z) < HW_RADIUS - 30) addTree(x, z, -0.06, i % 2 === 0 ? 1 : 0, 0.9 + rnd() * 0.5);
  }
  // Waldgürtel außerhalb des Autobahnrings (LOD: einfache Gehölze, dicht).
  for (let i = 0; i < 360; i += 1) {
    const a = rnd() * Math.PI * 2;
    const rr = 835 + rnd() * 300;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    addTree(x, z, -0.06, rnd() < 0.82 ? 0 : 1, 1.0 + rnd() * 0.9);
  }
  // Wald an den Berghängen.
  for (let i = 0; i < 170; i += 1) {
    const a = rnd() * Math.PI * 2;
    const rr = MOUNTAIN_START + 15 + rnd() * 190;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    const y = terrainHeight(x, z);
    if (y > 105) continue;
    addTree(x, z, y - 0.4, rnd() < 0.9 ? 0 : 1, 1.1 + rnd() * 0.9);
  }

  const paintGeo = (geoIn: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
    const geo = geoIn.index ? geoIn.toNonIndexed() : geoIn;
    const c = new THREE.Color(color);
    const count = geo.getAttribute('position').count;
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  };
  // v1.15: drei Baumstufen – nah mit mehr Etagen/Blättern, mittel, weit ganz leicht.
  const buildConifer = (lod: 0 | 1 | 2): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    if (lod === 0) {
      const trunk = new THREE.CylinderGeometry(0.24, 0.34, 2.8, 8, 2);
      trunk.translate(0, 1.4, 0);
      parts.push(paintGeo(trunk, 0x4a3b2c));
      const tiers: Array<[number, number, number, number, number]> = [
        [2.3, 2.9, 2.9, 10, 0x2c4429],
        [1.95, 2.7, 4.35, 9, 0x324e2d],
        [1.6, 2.5, 5.55, 9, 0x395834],
        [1.2, 2.3, 6.65, 8, 0x415f3a],
        [0.75, 2.1, 7.75, 8, 0x496742],
      ];
      for (const [r, h, y, seg, color] of tiers) {
        const cone = new THREE.ConeGeometry(r, h, seg, 2, true);
        cone.translate(0, y, 0);
        parts.push(paintGeo(cone, color));
      }
    } else if (lod === 1) {
      const trunk = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6, 1);
      trunk.translate(0, 1.3, 0);
      parts.push(paintGeo(trunk, 0x4a3b2c));
      const tiers: Array<[number, number, number, number]> = [
        [2.2, 3.4, 3.3, 0x2c4429],
        [1.65, 3.0, 5.2, 0x355030],
        [1.05, 2.6, 7.0, 0x3f5c38],
      ];
      for (const [r, h, y, color] of tiers) {
        const cone = new THREE.ConeGeometry(r, h, 7, 1, true);
        cone.translate(0, y, 0);
        parts.push(paintGeo(cone, color));
      }
    } else {
      const trunk = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 4, 1);
      trunk.translate(0, 1.3, 0);
      parts.push(paintGeo(trunk, 0x4a3b2c));
      const c1 = new THREE.ConeGeometry(2.2, 3.8, 5, 1, true);
      c1.translate(0, 3.5, 0);
      parts.push(paintGeo(c1, 0x2f4a2c));
      const c2 = new THREE.ConeGeometry(1.3, 3.2, 5, 1, true);
      c2.translate(0, 6.2, 0);
      parts.push(paintGeo(c2, 0x3b5735));
    }
    const merged = mergeGeometries(parts, false)!;
    parts.forEach((p) => p.dispose());
    return merged;
  };
  const buildBroadleaf = (lod: 0 | 1 | 2): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    if (lod === 0) {
      const trunk = new THREE.CylinderGeometry(0.27, 0.42, 3.6, 8, 2);
      trunk.translate(0, 1.8, 0);
      parts.push(paintGeo(trunk, 0x4f4030));
      const blobs: Array<[number, number, number, number, number]> = [
        [2.35, 1, 0, 5.1, 0.9],
        [1.45, 0, 1.35, 4.4, 0.9],
        [1.4, 0, -1.3, 4.55, 0.9],
        [1.35, 0, 0.25, 6.35, 0.95],
        [1.25, 0, -0.65, 5.65, 0.9],
      ];
      const colors = [0x49603a, 0x456238, 0x557545, 0x5c7d4a, 0x4f6b3f];
      blobs.forEach(([r, detail, x, y, sy], i) => {
        const blob = new THREE.IcosahedronGeometry(r, detail);
        blob.scale(1, sy, 1);
        blob.translate(x, y, i % 2 === 0 ? 0.4 : -0.35);
        parts.push(paintGeo(blob, colors[i]!));
      });
    } else if (lod === 1) {
      const trunk = new THREE.CylinderGeometry(0.26, 0.4, 3.4, 6, 1);
      trunk.translate(0, 1.7, 0);
      parts.push(paintGeo(trunk, 0x4f4030));
      const b1 = new THREE.IcosahedronGeometry(2.5, 0);
      b1.scale(1.05, 0.9, 1.0);
      b1.translate(0, 5.2, 0);
      parts.push(paintGeo(b1, 0x49603a));
      const b2 = new THREE.IcosahedronGeometry(1.9, 0);
      b2.translate(0.9, 6.2, 0.4);
      parts.push(paintGeo(b2, 0x526b40));
    } else {
      const trunk = new THREE.CylinderGeometry(0.26, 0.4, 3.4, 4, 1);
      trunk.translate(0, 1.7, 0);
      parts.push(paintGeo(trunk, 0x4f4030));
      const crown = new THREE.IcosahedronGeometry(2.7, 0);
      crown.scale(1.05, 0.9, 1.0);
      crown.translate(0, 5.3, 0);
      parts.push(paintGeo(crown, 0x4c663c));
    }
    const merged = mergeGeometries(parts, false)!;
    parts.forEach((p) => p.dispose());
    return merged;
  };
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.12, flatShading: true });
  const treeNearMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.12 });
  disposables.push(treeMat, treeNearMat);
  const coniferDefs = trees.filter((t) => t.kind === 0);
  const broadDefs = trees.filter((t) => t.kind === 1);
  const coniferGeos = [buildConifer(0), buildConifer(1), buildConifer(2)];
  const broadGeos = [buildBroadleaf(0), buildBroadleaf(1), buildBroadleaf(2)];
  disposables.push(...coniferGeos, ...broadGeos);
  interface TreeLodSet {
    defs: TreeDef[];
    meshes: THREE.InstancedMesh[];
  }
  const makeTreeLodSet = (label: string, defs: TreeDef[], geos: THREE.BufferGeometry[]): TreeLodSet => {
    const meshes = geos.map((geo, lod) => {
      const mat = lod === 0 ? treeNearMat : treeMat;
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, defs.length));
      mesh.name = `wald-${label}-lod${lod}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      group.add(mesh);
      return mesh;
    });
    return { defs, meshes };
  };
  const treeSets: TreeLodSet[] = [
    makeTreeLodSet('nadel', coniferDefs, coniferGeos),
    makeTreeLodSet('laub', broadDefs, broadGeos),
  ];
  const td = new THREE.Object3D();
  const tc = new THREE.Color();
  let lastTreeLx = Infinity;
  let lastTreeLz = Infinity;
  const updateTreeLod = (px: number, pz: number, force = false) => {
    if (!force && Math.hypot(px - lastTreeLx, pz - lastTreeLz) < 10) return;
    lastTreeLx = px;
    lastTreeLz = pz;
    for (const set of treeSets) {
      const counts = [0, 0, 0];
      set.defs.forEach((t, i) => {
        const d = Math.hypot(t.x - px, t.z - pz);
        const lod = d < 60 ? 0 : d < 170 ? 1 : 2;
        const mesh = set.meshes[lod]!;
        const idx = counts[lod]!;
        counts[lod] = idx + 1;
        td.position.set(t.x, t.y, t.z);
        td.rotation.set(0, (i * 2.39996) % (Math.PI * 2), 0);
        td.scale.set(t.s, t.s * (0.9 + (i % 5) * 0.05), t.s);
        td.updateMatrix();
        mesh.setMatrixAt(idx, td.matrix);
        tc.setScalar(t.tint);
        mesh.setColorAt(idx, tc);
      });
      set.meshes.forEach((mesh, lod) => {
        mesh.count = counts[lod]!;
        mesh.visible = counts[lod]! > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      });
    }
  };
  updateTreeLod(0, 0, true);
  void HW_RADIUS;

  return {
    update(dt: number, playerX?: number, playerZ?: number) {
      // Leichte Wellen: Normalmap langsam verschieben.
      waterNormalTex.offset.x = (waterNormalTex.offset.x + dt * 0.012) % 1;
      waterNormalTex.offset.y = (waterNormalTex.offset.y + dt * 0.007) % 1;
      if (playerX !== undefined && playerZ !== undefined) updateTreeLod(playerX, playerZ);
    },
    dispose() {
      for (const d of disposables) d.dispose();
      mats.dispose();
      scene.remove(group);
    },
  };
}
