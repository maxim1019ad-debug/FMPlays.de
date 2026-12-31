import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VollgasAssets } from './assets.ts';
import { tiledTexture } from './assets.ts';
import { WORLD_RADIUS } from '../shared/constants.ts';
import { HW_ROADS, HW_RADIUS, distanceToPath } from '../sim/highway.ts';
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

export function createLandscape(scene: THREE.Scene, assets: VollgasAssets): { dispose(): void } {
  const group = new THREE.Group();
  group.name = 'landschaft';
  scene.add(group);
  const mats: OutskirtMaterials = createOutskirtMaterials(assets);
  const disposables: Array<{ dispose(): void }> = [];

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

  // ---------- See mit Sandufer ----------
  {
    const basin = new GeoBatch();
    // Sandring als Band um den See.
    for (let i = 0; i < 48; i += 1) {
      const a0 = (i / 48) * Math.PI * 2;
      const a1 = ((i + 1) / 48) * Math.PI * 2;
      const innerR = LAKE.r - 4;
      const outerR = LAKE.r + 26;
      const p = (a: number, r: number): [number, number, number] => [LAKE.x + Math.cos(a) * r, -0.03, LAKE.z + Math.sin(a) * r];
      basin.addQuad(p(a0, innerR), p(a0, outerR), p(a1, outerR), p(a1, innerR), [0, 1, 0], [a0 * 6, 0, a0 * 6, 2, a1 * 6, 2, a1 * 6, 0]);
    }
    addMesh(basin.build(), mats.sand, 'see-ufer', true);
    const lakeGeo = new THREE.CircleGeometry(LAKE.r + 1, 56);
    disposables.push(lakeGeo);
    lakeGeo.rotateX(-Math.PI / 2);
    const lake = addMesh(lakeGeo, mats.water, 'see-wasser', false);
    lake.position.set(LAKE.x, 0.015, LAKE.z);
    lake.updateMatrix();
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
    // Dorfstraße (fester, heller Belag).
    const street = new GeoBatch();
    addRibbon(street, [{ x: 190, z: 498 }, { x: 245, z: 520 }, { x: 300, z: 536 }], 5.4, -0.015, 0.25);
    addMesh(street.build(), mats.asphaltWorn, 'dorfstrasse', true);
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
    });
  }
  // Kirche mit Turm im Dorf.
  const churchPos = streetAt(0.5, 1, 27);
  houses.push({ x: churchPos.x, z: churchPos.z, yaw: streetYaw, w: 13, h: 6.2, d: 8.5, roofH: 4.2, wall: 0xfff9ee, roof: 0x6e5a50 });
  // Drei Bauernhöfe mit Scheune, Schuppen und Wohnhaus.
  const farms: Array<{ x: number; z: number; yaw: number }> = [
    { x: 55, z: 625, yaw: 0.25 },
    { x: -140, z: 612, yaw: -0.2 },
    { x: 470, z: 470, yaw: 0.5 },
  ];
  for (const f of farms) {
    houses.push({ x: f.x, z: f.z, yaw: f.yaw, w: 16, h: 5.8, d: 10, roofH: 4.1, wall: 0xa8553e, roof: 0x64524a });
    houses.push({ x: f.x + Math.cos(f.yaw) * 15, z: f.z - Math.sin(f.yaw) * 15, yaw: f.yaw + 0.1, w: 8.5, h: 3.4, d: 6.5, roofH: 2.4, wall: 0xb06e50, roof: 0x74605a });
    houses.push({ x: f.x - Math.cos(f.yaw) * 14, z: f.z + Math.sin(f.yaw) * 14, yaw: f.yaw - 0.25, w: 10, h: 3.6, d: 8, roofH: 2.9, wall: 0xf6ecd8, roof: 0xa4573f });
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
    const wallMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.plaster.map, 1, 1), color: 0xffffff, roughness: 0.95, metalness: 0, envMapIntensity: 0.2 });
    const roofMat = new THREE.MeshStandardMaterial({ map: tiledTexture(assets.pbr.roof.map, 1, 1), color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.2 });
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

    // Fenster an den Häusern (ein InstancedMesh, dunkles Glas).
    {
      const winGeo = new THREE.BoxGeometry(1, 1, 1);
      const winMat = new THREE.MeshStandardMaterial({ color: 0x26343b, roughness: 0.3, metalness: 0.2, envMapIntensity: 0.7 });
      disposables.push(winGeo, winMat);
      const winDefs: Array<{ x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number }> = [];
      for (const h of houses) {
        const isBarn = h.w > 14;
        const cols = Math.max(2, Math.floor(h.w / 4));
        for (const side of [-1, 1]) {
          for (let c = 0; c < cols; c += 1) {
            const ox = (c - (cols - 1) / 2) * (h.w / cols);
            const oz = side * (h.d / 2 + 0.06);
            const cs = Math.cos(h.yaw);
            const sn = Math.sin(h.yaw);
            winDefs.push({
              x: h.x + ox * cs + oz * sn,
              y: isBarn ? h.h * 0.62 : h.h * 0.56,
              z: h.z - ox * sn + oz * cs,
              yaw: h.yaw,
              sx: isBarn ? 2.6 : 1.15,
              sy: isBarn ? 2.8 : 1.35,
              sz: 0.12,
            });
          }
        }
      }
      const wins = new THREE.InstancedMesh(winGeo, winMat, winDefs.length);
      wins.name = 'dorf-fenster';
      winDefs.forEach((w, i) => {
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
  let seed = 1234567;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const treeClear = (x: number, z: number): boolean => {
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
    const rr = LAKE.r + 20 + rnd() * 12;
    const x = LAKE.x + Math.cos(a) * rr;
    const z = LAKE.z + Math.sin(a) * rr;
    if (treeClear(x, z)) addTree(x, z, -0.06, i % 2 === 0 ? 1 : 0, 0.9 + rnd() * 0.4);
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

  const buildConifer = (): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    const paint = (geoIn: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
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
    const trunk = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 5, 1);
    trunk.translate(0, 1.3, 0);
    parts.push(paint(trunk, 0x4a3b2c));
    const c1 = new THREE.ConeGeometry(2.2, 3.4, 7, 1);
    c1.translate(0, 3.3, 0);
    parts.push(paint(c1, 0x2c4429));
    const c2 = new THREE.ConeGeometry(1.65, 3.0, 7, 1);
    c2.translate(0, 5.2, 0);
    parts.push(paint(c2, 0x355030));
    const c3 = new THREE.ConeGeometry(1.05, 2.6, 7, 1);
    c3.translate(0, 7.0, 0);
    parts.push(paint(c3, 0x3f5c38));
    const merged = mergeGeometries(parts, false)!;
    parts.forEach((p) => p.dispose());
    return merged;
  };
  const buildBroadleaf = (): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    const paint = (geoIn: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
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
    const trunk = new THREE.CylinderGeometry(0.28, 0.42, 3.4, 5, 1);
    trunk.translate(0, 1.7, 0);
    parts.push(paint(trunk, 0x4f4030));
    const b1 = new THREE.IcosahedronGeometry(2.5, 0);
    b1.scale(1.05, 0.9, 1.0);
    b1.translate(0, 5.2, 0);
    parts.push(paint(b1, 0x49603a));
    const b2 = new THREE.IcosahedronGeometry(1.8, 0);
    b2.translate(1.2, 6.4, 0.5);
    parts.push(paint(b2, 0x526b40));
    const b3 = new THREE.IcosahedronGeometry(1.7, 0);
    b3.translate(-1.1, 6.0, -0.6);
    parts.push(paint(b3, 0x425836));
    const merged = mergeGeometries(parts, false)!;
    parts.forEach((p) => p.dispose());
    return merged;
  };
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.12, flatShading: true });
  disposables.push(treeMat);
  const coniferDefs = trees.filter((t) => t.kind === 0);
  const broadDefs = trees.filter((t) => t.kind === 1);
  const coniferGeo = buildConifer();
  const broadGeo = buildBroadleaf();
  disposables.push(coniferGeo, broadGeo);
  const conifers = new THREE.InstancedMesh(coniferGeo, treeMat, coniferDefs.length);
  const broadleaf = new THREE.InstancedMesh(broadGeo, treeMat, broadDefs.length);
  conifers.name = 'wald-nadelbaeume';
  broadleaf.name = 'wald-laubbaeume';
  conifers.castShadow = false;
  broadleaf.castShadow = false;
  conifers.receiveShadow = false;
  broadleaf.receiveShadow = false;
  const td = new THREE.Object3D();
  const tc = new THREE.Color();
  const placeTrees = (mesh: THREE.InstancedMesh, defs: TreeDef[]) => {
    defs.forEach((t, i) => {
      td.position.set(t.x, t.y, t.z);
      td.rotation.set(0, (i * 2.39996) % (Math.PI * 2), 0);
      td.scale.set(t.s, t.s * (0.9 + (i % 5) * 0.05), t.s);
      td.updateMatrix();
      mesh.setMatrixAt(i, td.matrix);
      tc.setScalar(t.tint);
      mesh.setColorAt(i, tc);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };
  placeTrees(conifers, coniferDefs);
  placeTrees(broadleaf, broadDefs);
  void HW_RADIUS;

  return {
    dispose() {
      for (const d of disposables) d.dispose();
      mats.dispose();
      scene.remove(group);
    },
  };
}
