import * as THREE from 'three';
import type { VollgasAssets } from './assets.ts';
import { tiledTexture } from './assets.ts';
import {
  BERG_BOUNDS,
  BERG_JUNCTION,
  BERG_LOOKOUTS,
  BERG_ROAD_HALF,
  BERG_ROUTE,
  BERG_TUNNEL,
  BERG_TUNNEL_S,
  bergNearest,
  bergPoseAt,
  bergTerrainHeight,
} from '../sim/berg.ts';
import { nearestOnTrack } from '../sim/track.ts';

/**
 * Vollgas v1.21: Bergwelt im Nordwesten.
 * Terrain, Passstrasse, Tunnel mit Licht, Aussichtspunkte, Felswaende, Gelaender,
 * Leitpfosten, Schneestangen, Felsbrocken, Bergwiese und Nadelwald (instanziiert).
 */

interface InstItem {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  color?: number;
}

const smooth = (t: number): number => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

function makeSeed(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createBergVisual(parent: THREE.Group, assets: VollgasAssets): { dispose(): void } {
  const group = new THREE.Group();
  group.name = 'bergwelt';
  parent.add(group);
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(v: T): T => {
    disposables.push(v);
    return v;
  };
  const rnd = makeSeed(0xbe27a11);
  const unitBox = keep(new THREE.BoxGeometry(1, 1, 1));
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  const addMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, receive = true, cast = false): THREE.Mesh => {
    keep(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.receiveShadow = receive;
    mesh.castShadow = cast;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    return mesh;
  };

  const addInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: InstItem[],
    name: string,
    cast = false,
    receive = true,
  ): THREE.InstancedMesh | null => {
    if (items.length === 0) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (it.color !== undefined) mesh.setColorAt(i, colorTmp.setHex(it.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    return mesh;
  };

  // ---------- Terrain: Bergflanke mit Wiese, Fels und Waldboden ----------
  {
    const x0 = BERG_BOUNDS.minX - 16;
    const x1 = BERG_BOUNDS.maxX + 18;
    const z0 = BERG_BOUNDS.minZ - 16;
    const z1 = BERG_BOUNDS.maxZ + 18;
    const nx = 78;
    const nz = 62;
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const cLow = new THREE.Color(0x4c5a40);
    const cMid = new THREE.Color(0x59654f);
    const cRock = new THREE.Color(0x66695e);
    const cDark = new THREE.Color(0x374636);
    for (let iz = 0; iz <= nz; iz += 1) {
      for (let ix = 0; ix <= nx; ix += 1) {
        const x = x0 + ((x1 - x0) * ix) / nx;
        const z = z0 + ((z1 - z0) * iz) / nz;
        let y = bergTerrainHeight(x, z);
        // Landstrasse und Anschluss nicht zuschuetten.
        const road = nearestOnTrack(x, z);
        let ground = 0;
        if (road.dist < 37) {
          const carve = smooth((road.dist - 11) / 26);
          y = -0.07 * (1 - carve) + y * carve;
          ground = smooth((road.dist - 13) / 24);
        } else {
          ground = 1;
        }
        pos.push(x, y, z);
        uv.push(x / 16, z / 16);
        const n = 0.5 + 0.5 * Math.sin(x * 0.05 + z * 0.037) * Math.sin(z * 0.061 - x * 0.021);
        const hi = Math.max(0, Math.min(1, (y - 12) / 62));
        colorTmp.copy(cLow).lerp(cMid, n).lerp(cRock, hi * 0.8);
        colorTmp.lerp(cDark, Math.max(0, n - 0.55) * 0.55 * ground);
        col.push(colorTmp.r, colorTmp.g, colorTmp.b);
      }
    }
    for (let iz = 0; iz < nz; iz += 1) {
      for (let ix = 0; ix < nx; ix += 1) {
        const a = iz * (nx + 1) + ix;
        const b = a + 1;
        const c = a + (nx + 1);
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = keep(
      new THREE.MeshStandardMaterial({
        map: tiledTexture(assets.pbr.grass.map, 1, 1),
        vertexColors: true,
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.38,
        side: THREE.DoubleSide,
      }),
    );
    addMesh(geo, mat, 'berg-terrain', true);
  }

  // ---------- Passstrasse als Band mit Hoehenprofil ----------
  const pts = BERG_ROUTE.points;
  const n = pts.length;
  const makeRibbon = (latA: number, latB: number, dy: number, mat: THREE.Material, name: string) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const p = pts[i]!;
      const y = p.y + dy;
      pos.push(p.x + p.nx * latA, y, p.z + p.nz * latA, p.x + p.nx * latB, y, p.z + p.nz * latB);
      uv.push(p.s / 8, 0, p.s / 8, 1);
    }
    for (let i = 0; i < n; i += 1) {
      const a = i * 2;
      const b = a + 1;
      const c = ((i + 1) % n) * 2;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return addMesh(geo, mat, name, true);
  };
  const asphaltMat = keep(
    new THREE.MeshStandardMaterial({
      map: tiledTexture(assets.pbr.asphalt.map, 1, 1),
      color: 0xb6b4aa,
      roughness: 0.93,
      metalness: 0,
      envMapIntensity: 0.42,
      side: THREE.DoubleSide,
    }),
  );
  makeRibbon(-BERG_ROAD_HALF, BERG_ROAD_HALF, 0.045, asphaltMat, 'berg-passstrasse');
  const lineMat = keep(
    new THREE.MeshStandardMaterial({ color: 0xd8cfb6, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }),
  );
  makeRibbon(-BERG_ROAD_HALF + 0.24, -BERG_ROAD_HALF + 0.42, 0.062, lineMat, 'berg-linie-links');
  makeRibbon(BERG_ROAD_HALF - 0.42, BERG_ROAD_HALF - 0.24, 0.062, lineMat, 'berg-linie-rechts');
  const dashItems: InstItem[] = [];
  for (let s = 4; s < BERG_ROUTE.length - 4; s += 9) {
    if (s > BERG_TUNNEL_S.start - 4 && s < BERG_TUNNEL_S.end + 4) continue;
    const p = bergPoseAt(s);
    dashItems.push({ x: p.x, y: p.y + 0.064, z: p.z, sx: 0.12, sy: 0.012, sz: 2.8, yaw: p.yaw });
  }
  addInstanced(unitBox, lineMat, dashItems, 'berg-mittellinie');

  // Parkbuchten der beiden Aussichtspunkte.
  const bayMat = keep(
    new THREE.MeshStandardMaterial({
      map: tiledTexture(assets.pbr.asphalt.map, 1, 1),
      color: 0xa9a79d,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.36,
    }),
  );
  for (const l of BERG_LOOKOUTS) {
    const geo = new THREE.CircleGeometry(l.radius, 28).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, bayMat);
    keep(geo);
    mesh.position.set(l.x, l.y + 0.05, l.z);
    mesh.receiveShadow = true;
    mesh.name = `berg-aussicht-${l.id}`;
    group.add(mesh);
  }

  // ---------- Tunnel: Waende, Decke, Portale und warmes Licht ----------
  {
    const wallMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a4d48, roughness: 0.94, metalness: 0, envMapIntensity: 0.25 }));
    const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0x333733, roughness: 0.96, metalness: 0, envMapIntensity: 0.2 }));
    const portalMat = keep(new THREE.MeshStandardMaterial({ color: 0x64645b, roughness: 0.96, metalness: 0, envMapIntensity: 0.28 }));
    const walls: InstItem[] = [];
    const roofs: InstItem[] = [];
    const portals: InstItem[] = [];
    const half = BERG_TUNNEL.halfWidth;
    const inTunnel = pts.filter((p) => p.s >= BERG_TUNNEL_S.start && p.s <= BERG_TUNNEL_S.end);
    for (let i = 0; i < inTunnel.length - 1; i += 1) {
      const a = inTunnel[i]!;
      const b = inTunnel[i + 1]!;
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      const my = (a.y + b.y) / 2;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) + 0.25;
      const yaw = Math.atan2(dx, dz);
      const nx = -dz / Math.max(0.01, Math.hypot(dx, dz));
      const nz = dx / Math.max(0.01, Math.hypot(dx, dz));
      for (const side of [-1, 1]) {
        walls.push({ x: mx + nx * (half + 0.32) * side, y: my + BERG_TUNNEL.height / 2, z: mz + nz * (half + 0.32) * side, sx: 0.62, sy: BERG_TUNNEL.height, sz: len, yaw });
      }
      roofs.push({ x: mx, y: my + BERG_TUNNEL.height + 0.28, z: mz, sx: half * 2 + 1.3, sy: 0.56, sz: len, yaw });
    }
    // Portale an beiden Enden (dunkler Steinrahmen).
    for (const s of [BERG_TUNNEL_S.start, BERG_TUNNEL_S.end]) {
      const p = bergPoseAt(s);
      const dir = s === BERG_TUNNEL_S.start ? -1 : 1;
      const px = p.x + p.tx * dir * 1.2;
      const pz = p.z + p.tz * dir * 1.2;
      const nx = -p.tz;
      const nz = p.tx;
      for (const side of [-1, 1]) {
        portals.push({ x: px + nx * (half + 1.1) * side, y: p.y + 3.6, z: pz + nz * (half + 1.1) * side, sx: 2.1, sy: 7.2, sz: 2.4, yaw: p.yaw });
      }
      portals.push({ x: px, y: p.y + 7.35, z: pz, sx: half * 2 + 4.4, sy: 1.5, sz: 2.5, yaw: p.yaw });
      portals.push({ x: px, y: p.y + 8.35, z: pz, sx: half * 2 + 2.6, sy: 0.7, sz: 2.1, yaw: p.yaw });
    }
    addInstanced(unitBox, wallMat, walls, 'berg-tunnel-waende', false, true);
    addInstanced(unitBox, roofMat, roofs, 'berg-tunnel-decke', false, true);
    addInstanced(unitBox, portalMat, portals, 'berg-tunnel-portale', false, true);

    const lampMat = keep(
      new THREE.MeshStandardMaterial({ color: 0x4a3a24, emissive: 0xffc27a, emissiveIntensity: 3.2, roughness: 0.5, metalness: 0 }),
    );
    const lamps: InstItem[] = [];
    const lampStep = 10;
    const tunnelLen = BERG_TUNNEL_S.end - BERG_TUNNEL_S.start;
    const lampCount = Math.max(4, Math.round(tunnelLen / lampStep));
    for (let i = 0; i <= lampCount; i += 1) {
      const s = BERG_TUNNEL_S.start + 5 + ((tunnelLen - 10) * i) / lampCount;
      const p = bergPoseAt(s);
      // Deckenleuchte plus je eine warme Wandlampe links und rechts.
      lamps.push({ x: p.x, y: p.y + BERG_TUNNEL.height - 0.28, z: p.z, sx: 1.35, sy: 0.1, sz: 0.5, yaw: p.yaw });
      for (const side of [-1, 1]) {
        const lat = side * (half - 0.05);
        lamps.push({
          x: p.x - Math.sin(p.yaw) * lat,
          y: p.y + 3.15,
          z: p.z + Math.cos(p.yaw) * lat,
          sx: 0.1,
          sy: 0.36,
          sz: 1.15,
          yaw: p.yaw,
        });
      }
    }
    addInstanced(unitBox, lampMat, lamps, 'berg-tunnel-lampen');
    // Warme Lichtsaeume an den Waenden und ein aufgehellter Boden machen den Tunnel auch ohne
    // zusaetzliche Punktlichter (die alle Materialien teurer machen) sichtbar beleuchtet.
    const glowMat = keep(
      new THREE.MeshBasicMaterial({ color: 0xffd39a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    );
    const glowItems: InstItem[] = [];
    for (let i = 0; i <= lampCount; i += 1) {
      const s = BERG_TUNNEL_S.start + 5 + ((tunnelLen - 10) * i) / lampCount;
      const p = bergPoseAt(s);
      for (const side of [-1, 1]) {
        const lat = side * (half - 0.12);
        glowItems.push({
          x: p.x - Math.sin(p.yaw) * lat,
          y: p.y + 2.9,
          z: p.z + Math.cos(p.yaw) * lat,
          sx: 0.02,
          sy: 2.6,
          sz: 3.6,
          yaw: p.yaw,
        });
      }
    }
    const glowMesh = addInstanced(unitBox, glowMat, glowItems, 'berg-tunnel-lichtsaeume');
    if (glowMesh) glowMesh.renderOrder = 1;
  }

  // ---------- Gelaender, Felswaende, Leitpfosten, Schneestangen ----------
  const wrapAngle = (a: number): number => {
    let x = a;
    while (x > Math.PI) x -= Math.PI * 2;
    while (x < -Math.PI) x += Math.PI * 2;
    return x;
  };
  const yaws = pts.map((p) => Math.atan2(p.tx, p.tz));
  const nearLookoutRoad = (x: number, z: number, r: number): boolean => BERG_LOOKOUTS.some((l) => Math.hypot(x - l.roadX, z - l.roadZ) < r);
  const validRoadside = (p: { x: number; z: number; s: number }, allowTunnel = false): boolean => {
    if (Math.hypot(p.x - BERG_JUNCTION.x, p.z - BERG_JUNCTION.z) < 30) return false;
    if (!allowTunnel && p.s > BERG_TUNNEL_S.start - 5 && p.s < BERG_TUNNEL_S.end + 5) return false;
    if (nearLookoutRoad(p.x, p.z, 17)) return false;
    return true;
  };

  const railMat = keep(new THREE.MeshStandardMaterial({ color: 0x8d9088, roughness: 0.48, metalness: 0.65, envMapIntensity: 0.9 }));
  const railPosts: InstItem[] = [];
  const railBeams: InstItem[] = [];
  const rockItems: InstItem[] = [];
  const delineators: InstItem[] = [];
  const snowPoles: InstItem[] = [];
  const lookBay = (x: number, z: number, r = 2): boolean => BERG_LOOKOUTS.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius + r);

  for (let i = 0; i < n; i += 1) {
    const p = pts[i]!;
    const pyaw = yaws[i]!;
    const prev = pts[(i - 1 + n) % n]!;
    const next = pts[(i + 1) % n]!;
    const turn = wrapAngle(yaws[(i + 1) % n]! - yaws[(i - 1 + n) % n]!);
    const curved = Math.abs(turn) > 0.055;
    const sideOuter = turn > 0 ? -1 : 1;
    // Gelaender aussen an den Serpentinen (und an steilen Kurven).
    if (curved && validRoadside(p)) {
      const lat = sideOuter * 5.55;
      const x = p.x + p.nx * lat;
      const z = p.z + p.nz * lat;
      if (!lookBay(x, z, 0.2)) {
        railPosts.push({ x, y: p.y + 0.52, z, sx: 0.13, sy: 1.04, sz: 0.13, yaw: pyaw });
        // Verbindung zum naechsten Punkt auf derselben Seite.
        const segDx = next.x - p.x;
        const segDz = next.z - p.z;
        const segLen = Math.hypot(segDx, segDz);
        if (segLen < 7 && validRoadside(next)) {
          const nlat = sideOuter * 5.55;
          const nx2 = next.x + next.nx * nlat;
          const nz2 = next.z + next.nz * nlat;
          const ddx = nx2 - x;
          const ddz = nz2 - z;
          const dlen = Math.hypot(ddx, ddz) + 0.12;
          if (dlen < 8) {
            railBeams.push({ x: x + ddx / 2, y: (p.y + next.y) / 2 + 0.86, z: z + ddz / 2, sx: 0.09, sy: 0.27, sz: dlen, yaw: Math.atan2(ddx, ddz) });
          }
        }
      }
    }
    // Felswand: unregelmaessige Bloecke ausserhalb der Fahrbahn, streckenweise auf beiden Seiten.
    if (i % 2 === 0 && validRoadside(p) && p.s < BERG_TUNNEL_S.start - 10) {
      const stretch = Math.floor(p.s / 46);
      const sideRock = stretch % 3 === 0 ? 1 : stretch % 3 === 1 ? -1 : 0;
      if (sideRock !== 0) {
        for (let k = 0; k < 2; k += 1) {
          const lat = sideRock * (7.8 + rnd() * 2.2);
          const x = p.x + p.nx * lat + (rnd() - 0.5) * 1.6;
          const z = p.z + p.nz * lat + (rnd() - 0.5) * 1.6;
          if (lookBay(x, z, 2)) continue;
          const h = 4.2 + rnd() * 5.6;
          const shade = 0x4d5349 + Math.floor(rnd() * 3) * 0x040504;
          rockItems.push({
            x,
            y: p.y + h * 0.42 - 0.5,
            z,
            sx: 2.9 + rnd() * 1.8,
            sy: h,
            sz: 5.0 + rnd() * 3.0,
            yaw: pyaw + (rnd() - 0.5) * 0.35,
            color: shade,
          });
        }
      }
    }
    // Leitpfosten alle ~12 m, abwechselnd links/rechts.
    if (p.s > 8 && p.s % 12 < 3 && validRoadside(p)) {
      const side = Math.floor(p.s / 12) % 2 === 0 ? 1 : -1;
      const lat = side * 5.45;
      delineators.push({ x: p.x + p.nx * lat, y: p.y + 0.48, z: p.z + p.nz * lat, sx: 0.13, sy: 0.95, sz: 0.13, yaw: pyaw });
    }
    // Schneestangen alle ~22 m, an Kurven und hoeheren Abschnitten auf der Aussenseite.
    if (p.s > 14 && p.s % 22 < 3 && validRoadside(p)) {
      const lat = (curved ? sideOuter : Math.floor(p.s / 22) % 2 === 0 ? 1 : -1) * 5.85;
      const x = p.x + p.nx * lat;
      const z = p.z + p.nz * lat;
      if (!lookBay(x, z, 0.2)) snowPoles.push({ x, y: p.y + 1.65, z, sx: 1, sy: 1, sz: 1, yaw: pyaw });
    }
    void prev;
  }

  const rockMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.22 }));
  addInstanced(unitBox, rockMat, rockItems, 'berg-felswaende', false, false);
  addInstanced(unitBox, railMat, railPosts, 'berg-gelaender-pfosten');
  addInstanced(unitBox, railMat, railBeams, 'berg-gelaender-holme');
  const delinMat = keep(new THREE.MeshStandardMaterial({ color: 0xe3dcc6, roughness: 0.72, metalness: 0, envMapIntensity: 0.4 }));
  addInstanced(unitBox, delinMat, delineators, 'berg-leitpfosten');
  const poleGeo = keep(new THREE.CylinderGeometry(0.045, 0.055, 3.3, 5));
  const poleMat = keep(new THREE.MeshStandardMaterial({ color: 0xd6c9a4, roughness: 0.78, metalness: 0, envMapIntensity: 0.35 }));
  addInstanced(poleGeo, poleMat, snowPoles, 'berg-schneestangen');

  // ---------- Aussichtspunkte: Holzzaun, Bank, Schild ----------
  const woodMat = keep(new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.92, metalness: 0, envMapIntensity: 0.25 }));
  const woodDark = keep(new THREE.MeshStandardMaterial({ color: 0x42372c, roughness: 0.94, metalness: 0, envMapIntensity: 0.22 }));
  const fencePosts: InstItem[] = [];
  const fenceRails: InstItem[] = [];
  for (const l of BERG_LOOKOUTS) {
    const toRoad = Math.atan2(l.roadX - l.x, l.roadZ - l.z);
    const R = l.radius - 0.35;
    const angles: number[] = [];
    const steps = 16;
    for (let k = 0; k < steps; k += 1) {
      const a = (k / steps) * Math.PI * 2;
      if (Math.abs(wrapAngle(a - toRoad)) < 0.75) continue;
      angles.push(a);
      fencePosts.push({ x: l.x + Math.sin(a) * R, y: l.y + 0.55, z: l.z + Math.cos(a) * R, sx: 0.15, sy: 1.1, sz: 0.15, yaw: a });
    }
    // Pfosten nach Winkel sortieren, damit die Holme rundherum verbinden.
    angles.sort((a, b) => a - b);
    for (let k = 0; k < angles.length; k += 1) {
      const a = angles[k]!;
      const b = angles[k + 1];
      if (b === undefined || b - a > 0.7) continue;
      const ax = l.x + Math.sin(a) * R;
      const az = l.z + Math.cos(a) * R;
      const bx = l.x + Math.sin(b) * R;
      const bz = l.z + Math.cos(b) * R;
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      fenceRails.push({ x: (ax + bx) / 2, y: l.y + 0.86, z: (az + bz) / 2, sx: 0.1, sy: 0.13, sz: len + 0.15, yaw: Math.atan2(dx, dz) });
      fenceRails.push({ x: (ax + bx) / 2, y: l.y + 0.48, z: (az + bz) / 2, sx: 0.1, sy: 0.11, sz: len + 0.15, yaw: Math.atan2(dx, dz) });
    }
    // Bank und Hinweistafel.
    const lookDir = toRoad + Math.PI;
    const bx = l.x + Math.sin(lookDir) * 2.2;
    const bz = l.z + Math.cos(lookDir) * 2.2;
    fenceRails.push({ x: bx, y: l.y + 0.52, z: bz, sx: 0.55, sy: 0.14, sz: 2.0, yaw: lookDir + Math.PI / 2 });
    fenceRails.push({ x: bx - Math.sin(lookDir) * 0.32, y: l.y + 1.02, z: bz - Math.cos(lookDir) * 0.32, sx: 0.14, sy: 0.55, sz: 2.0, yaw: lookDir + Math.PI / 2 });
    for (const off of [-0.75, 0.75]) {
      fencePosts.push({ x: bx + Math.cos(lookDir) * off, y: l.y + 0.27, z: bz - Math.sin(lookDir) * off, sx: 0.14, sy: 0.54, sz: 0.14, yaw: lookDir });
    }
    const tx = l.x - Math.sin(toRoad) * 5.2 + Math.cos(toRoad) * 3.0;
    const tz = l.z - Math.cos(toRoad) * 5.2 - Math.sin(toRoad) * 3.0;
    fencePosts.push({ x: tx, y: l.y + 0.9, z: tz, sx: 0.14, sy: 1.8, sz: 0.14, yaw: toRoad });
    fenceRails.push({ x: tx, y: l.y + 1.55, z: tz, sx: 1.7, sy: 0.8, sz: 0.1, yaw: toRoad + Math.PI / 2 });
  }
  addInstanced(unitBox, woodMat, fencePosts, 'berg-aussicht-pfosten');
  addInstanced(unitBox, woodMat, fenceRails, 'berg-aussicht-holme');
  void woodDark;

  // ---------- Felsbrocken auf den Haengen ----------
  {
    const boulderGeo = keep(new THREE.DodecahedronGeometry(1, 0));
    const items: InstItem[] = [];
    for (let k = 0; k < 120 && items.length < 72; k += 1) {
      const s = 30 + rnd() * (BERG_ROUTE.length - 60);
      const p = bergPoseAt(s);
      const side = rnd() < 0.5 ? 1 : -1;
      const lat = side * (9.5 + rnd() * 24);
      const x = p.x - Math.sin(p.yaw) * lat;
      const z = p.z + Math.cos(p.yaw) * lat;
      if (inLookoutClear(x, z, 4)) continue;
      if (nearestOnTrack(x, z).dist < 14) continue;
      const y = bergTerrainHeight(x, z);
      if (y < 1) continue;
      const sc = 0.6 + rnd() * 1.9;
      items.push({
        x,
        y: y + sc * 0.45,
        z,
        sx: sc * (0.9 + rnd() * 0.5),
        sy: sc * (0.65 + rnd() * 0.45),
        sz: sc * (0.9 + rnd() * 0.5),
        yaw: rnd() * Math.PI * 2,
        color: rnd() < 0.5 ? 0x5d6057 : 0x6a6b61,
      });
    }
    addInstanced(boulderGeo, rockMat, items, 'berg-felsbrocken', false, true);
  }

  // ---------- Nadelwald (Stamm, zwei Nadel-Etagen) ----------
  {
    const trunkGeo = keep(new THREE.CylinderGeometry(0.16, 0.28, 3.6, 6).translate(0, 1.8, 0));
    const lowerGeo = keep(new THREE.ConeGeometry(2.15, 5.0, 7).translate(0, 4.9, 0));
    const upperGeo = keep(new THREE.ConeGeometry(1.4, 4.2, 7).translate(0, 8.0, 0));
    const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x3f3125, roughness: 0.95, metalness: 0 }));
    const needleMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0, envMapIntensity: 0.22 }));
    const trunks: InstItem[] = [];
    const lower: InstItem[] = [];
    const upper: InstItem[] = [];
    for (let k = 0; k < 950 && lower.length < 380; k += 1) {
      const x = BERG_BOUNDS.minX + 8 + rnd() * (BERG_BOUNDS.maxX - BERG_BOUNDS.minX - 16);
      const z = BERG_BOUNDS.minZ + 8 + rnd() * (BERG_BOUNDS.maxZ - BERG_BOUNDS.minZ - 16);
      const near = bergNearest(x, z);
      if (near.dist < 12.5) continue;
      if (nearLookoutRoad(x, z, 18) || inLookoutClear(x, z, 11)) continue;
      if (nearestOnTrack(x, z).dist < 17) continue;
      const y = bergTerrainHeight(x, z);
      if (y < 1.2) continue;
      const sc = 0.8 + rnd() * 0.95;
      const yaw = rnd() * Math.PI * 2;
      const green = rnd() < 0.5 ? 0x2b3f2f : rnd() < 0.5 ? 0x334735 : 0x263829;
      trunks.push({ x, y, z, sx: sc, sy: sc, sz: sc, yaw });
      lower.push({ x, y, z, sx: sc, sy: sc, sz: sc, yaw, color: green });
      upper.push({ x, y, z, sx: sc, sy: sc, sz: sc, yaw, color: green });
    }
    addInstanced(trunkGeo, trunkMat, trunks, 'berg-nadelwald-staemme', false, true);
    addInstanced(lowerGeo, needleMat, lower, 'berg-nadelwald-unten', false, false);
    addInstanced(upperGeo, needleMat, upper, 'berg-nadelwald-oben', false, false);
  }

  // ---------- Bergwiese: Grasbueschel entlang der Haenge ----------
  {
    const tuftGeo = keep(new THREE.ConeGeometry(0.26, 0.62, 4).translate(0, 0.3, 0));
    const tuftMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.2 }));
    const items: InstItem[] = [];
    for (let k = 0; k < 1100 && items.length < 620; k += 1) {
      const x = BERG_BOUNDS.minX + 6 + rnd() * (BERG_BOUNDS.maxX - BERG_BOUNDS.minX - 12);
      const z = BERG_BOUNDS.minZ + 6 + rnd() * (BERG_BOUNDS.maxZ - BERG_BOUNDS.minZ - 12);
      const near = bergNearest(x, z);
      if (near.dist < 6.4) continue;
      if (nearLookoutRoad(x, z, 15) || inLookoutClear(x, z, 10)) continue;
      if (nearestOnTrack(x, z).dist < 13) continue;
      const y = bergTerrainHeight(x, z);
      if (y < 0.8) continue;
      const sc = 0.7 + rnd() * 0.9;
      items.push({ x, y, z, sx: sc, sy: sc, sz: sc, yaw: rnd() * Math.PI * 2, color: rnd() < 0.45 ? 0x62704b : rnd() < 0.5 ? 0x536343 : 0x6d7353 });
    }
    addInstanced(tuftGeo, tuftMat, items, 'berg-wiese', false, true);
  }

  return {
    dispose: () => {
      for (const d of disposables) d.dispose();
      group.removeFromParent();
    },
  };
}

function inLookoutClear(x: number, z: number, margin: number): boolean {
  return BERG_LOOKOUTS.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius + margin);
}
