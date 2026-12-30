import * as THREE from 'three';
import { KERB_HEIGHT, KERB_WIDTH, ROAD_HALF_WIDTH, WORLD_RADIUS } from '../shared/constants.ts';
import { MOODS, tiledTexture, type PbrName, type VollgasAssets } from './assets.ts';
import { TRACK_CONTROL_POINTS, TRACK_PATH, nearestOnTrack, pointAtDistance, type TrackPath } from '../sim/track.ts';
import type { MoodId } from '../sim/vehicles.ts';

export interface Collider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface VollgasWorld {
  group: THREE.Group;
  colliders: Collider[];
  isBlocked(x: number, z: number): boolean;
  applyMood(mood: MoodId, hdri: THREE.Texture, env: THREE.Texture): void;
  update(dt: number, playerX: number, playerZ: number): void;
  dispose(): void;
}

type WallKind = PbrName & ('plaster' | 'brick' | 'concrete');
type BuildingKind = 'tower' | 'block' | 'house';

interface BuildingDef {
  kind: BuildingKind;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  wall: WallKind;
  tint: number;
  seed: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function insideLoop(x: number, z: number): boolean {
  let inside = false;
  const poly = TRACK_CONTROL_POINTS;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i]![0];
    const zi = poly[i]![1];
    const xj = poly[j]![0];
    const zj = poly[j]![1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Setzt die UVs einer Box so, dass die Textur pro Fläche in Metern kachelt. */
function scaleBoxUv(geo: THREE.BoxGeometry, w: number, h: number, d: number, tile: number): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const faceScale: Array<[number, number]> = [
    [d / tile, h / tile],
    [d / tile, h / tile],
    [w / tile, d / tile],
    [w / tile, d / tile],
    [w / tile, h / tile],
    [w / tile, h / tile],
  ];
  for (let face = 0; face < 6; face += 1) {
    const [su, sv] = faceScale[face]!;
    for (let v = 0; v < 4; v += 1) {
      const idx = face * 4 + v;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
}

/** Band entlang der Strecke: zwischen zwei Quer-Versätzen (a < b) und optional schräg in der Höhe. */
function ribbonGeometry(
  path: TrackPath,
  lateralA: number,
  lateralB: number,
  yA: number,
  yB: number,
  tileAlong: number,
  acrossRepeat: number,
  sStart = 0,
  sEnd = path.length,
): THREE.BufferGeometry {
  const pts = path.points;
  const n = pts.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  // Bei Teilstücken nur die Punkte im Bereich [sStart, sEnd] verwenden.
  const selected = pts.filter((p) => p.s >= sStart && p.s <= sEnd);
  const list = selected.length >= 2 ? selected : pts;
  const closed = list === pts;
  const count = list.length;
  for (let i = 0; i <= count; i += 1) {
    if (!closed && i === count) break;
    const p = list[i % count]!;
    const s = i === count ? path.length : p.s;
    positions.push(p.x + p.nx * lateralA, yA, p.z + p.nz * lateralA);
    positions.push(p.x + p.nx * lateralB, yB, p.z + p.nz * lateralB);
    uvs.push(0, s / tileAlong, acrossRepeat, s / tileAlong);
    if (i < count - (closed ? 0 : 1)) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function roofGeometry(w: number, d: number, rh: number, overhang = 0.5): THREE.BufferGeometry {
  const W = w / 2 + overhang;
  const D = d / 2 + overhang;
  const A: [number, number, number] = [-W, 0, D];
  const B: [number, number, number] = [W, 0, D];
  const C: [number, number, number] = [W, 0, -D];
  const E: [number, number, number] = [-W, 0, -D];
  const F: [number, number, number] = [W, rh, 0];
  const G: [number, number, number] = [-W, rh, 0];
  const tris: Array<[number[], number[], number[]]> = [
    [A, B, F], [A, F, G], // vordere Dachschräge
    [C, E, G], [C, G, F], // hintere Dachschräge
    [B, C, F], [E, A, G], // Giebel
  ];
  const uvTris: Array<Array<[number, number]>> = [
    [[0, 0], [2 * W * 0.5, 0], [2 * W * 0.5, rh * 0.7]],
    [[0, 0], [2 * W * 0.5, rh * 0.7], [0, rh * 0.7]],
    [[0, 0], [2 * W * 0.5, 0], [2 * W * 0.5, rh * 0.7]],
    [[0, 0], [2 * W * 0.5, rh * 0.7], [0, rh * 0.7]],
    [[0, 0], [2 * D * 0.5, 0], [D * 0.5, rh * 0.7]],
    [[0, 0], [2 * D * 0.5, 0], [D * 0.5, rh * 0.7]],
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let t = 0; t < tris.length; t += 1) {
    const tri = tris[t]!;
    const tuv = uvTris[t]!;
    for (let k = 0; k < 3; k += 1) {
      positions.push(tri[k]![0]!, tri[k]![1]!, tri[k]![2]!);
      uvs.push(tuv[k]![0]!, tuv[k]![1]!);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function createPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPuddleAlpha(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const blobs: Array<[number, number, number]> = [
      [64, 64, 52], [40, 58, 30], [84, 66, 32], [60, 44, 26], [66, 86, 28],
    ];
    for (const [cx, cy, r] of blobs) {
      const grad = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.72, 'rgba(255,255,255,0.8)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

interface InstanceItem {
  matrix: THREE.Matrix4;
  color?: THREE.Color;
}

function makeInstanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: InstanceItem[],
  name: string,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.count = items.length;
  let hasColor = false;
  for (const item of items) if (item.color) hasColor = true;
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    mesh.setMatrixAt(i, item.matrix);
    if (hasColor) mesh.setColorAt(i, item.color ?? white);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = name;
  return mesh;
}

/** Baut Strecke, Stadt, Häuser, Laternen, Bäume, Hügel und Himmel-Anbindung. */
export function buildWorld(scene: THREE.Scene, assets: VollgasAssets, options: { shadowMapSize?: number } = {}): VollgasWorld {
  const group = new THREE.Group();
  group.name = 'vollgas-world';
  scene.add(group);

  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const rng = mulberry32(20261230);
  const colliders: Collider[] = [];

  scene.fog = new THREE.Fog(MOODS.day.fogColor, MOODS.day.fogNear, MOODS.day.fogFar);

  // ---------- Materialien ----------
  const pbr = assets.pbr;
  const asphaltMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: pbr.asphalt.map,
      normalMap: pbr.asphalt.normalMap,
      roughnessMap: pbr.asphalt.roughnessMap,
      aoMap: pbr.asphalt.aoMap,
      aoMapIntensity: 0.85,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: 0xa7abb0,
      roughness: 0.5,
      metalness: 0.0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.5,
    }),
  );
  const concreteMat = keep(
    new THREE.MeshStandardMaterial({
      map: pbr.concrete.map,
      normalMap: pbr.concrete.normalMap,
      roughnessMap: pbr.concrete.roughnessMap,
      aoMap: pbr.concrete.aoMap,
      aoMapIntensity: 0.8,
      roughness: 0.92,
      metalness: 0.0,
      color: 0xb6b2a8,
      envMapIntensity: 0.3,
    }),
  );
  const curbMat = keep(concreteMat.clone());
  curbMat.side = THREE.DoubleSide;
  curbMat.color.set(0xaaa69c);
  const sandMat = keep(
    new THREE.MeshStandardMaterial({
      map: pbr.sand.map,
      normalMap: pbr.sand.normalMap,
      roughnessMap: pbr.sand.roughnessMap,
      aoMap: pbr.sand.aoMap,
      aoMapIntensity: 0.7,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.45,
    }),
  );
  const paintMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xe3e0d5,
      roughness: 0.55,
      metalness: 0.0,
      envMapIntensity: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );

  // ---------- Himmel, Licht, Grund ----------
  const sun = new THREE.DirectionalLight(0xfff1dc, MOODS.day.sunIntensity);
  sun.name = 'sun';
  const shadowSize = options.shadowMapSize ?? 2048;
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const shadowCam = sun.shadow.camera;
  shadowCam.left = -78;
  shadowCam.right = 78;
  shadowCam.top = 78;
  shadowCam.bottom = -78;
  shadowCam.near = 12;
  shadowCam.far = 320;
  shadowCam.updateProjectionMatrix();
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  group.add(sun);
  group.add(sun.target);

  const hemi = new THREE.HemisphereLight(MOODS.day.hemiSky, MOODS.day.hemiGround, MOODS.day.hemiIntensity);
  group.add(hemi);

  const groundTex = keep(tiledTexture(pbr.grass.map, 260, 260));
  const groundNor = keep(tiledTexture(pbr.grass.normalMap!, 260, 260));
  const groundRough = keep(tiledTexture(pbr.grass.roughnessMap!, 260, 260));
  const groundMat = keep(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      normalMap: groundNor,
      roughnessMap: groundRough,
      roughness: 0.96,
      metalness: 0,
      color: 0x9ba984,
      envMapIntensity: 0.25,
    }),
  );
  const groundGeo = keep(new THREE.PlaneGeometry(2400, 2400, 1, 1));
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  ground.name = 'ground';
  group.add(ground);

  // ---------- Straße, Bordsteine, Sand, Markierungen ----------
  const roadGeo = keep(ribbonGeometry(TRACK_PATH, -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH, 0, 0, 7, (ROAD_HALF_WIDTH * 2) / 7));
  const road = new THREE.Mesh(roadGeo, asphaltMat);
  road.receiveShadow = true;
  road.name = 'road';
  group.add(road);

  const addRibbon = (
    name: string,
    lateralA: number,
    lateralB: number,
    yA: number,
    yB: number,
    tileAlong: number,
    acrossRepeat: number,
    material: THREE.Material,
    receiveShadow = true,
    renderOrder = 0,
  ): THREE.Mesh => {
    const geo = keep(ribbonGeometry(TRACK_PATH, lateralA, lateralB, yA, yB, tileAlong, acrossRepeat));
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = receiveShadow;
    mesh.renderOrder = renderOrder;
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };

  // Gehwege links und rechts, leicht erhöht.
  addRibbon('kerb-right', ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + KERB_WIDTH, KERB_HEIGHT, KERB_HEIGHT, 2.6, KERB_WIDTH / 2.6, concreteMat);
  addRibbon('kerb-left', -(ROAD_HALF_WIDTH + KERB_WIDTH), -ROAD_HALF_WIDTH, KERB_HEIGHT, KERB_HEIGHT, 2.6, KERB_WIDTH / 2.6, concreteMat);
  // Bordsteinkanten zum Gehweg.
  addRibbon('curb-right-face', ROAD_HALF_WIDTH, ROAD_HALF_WIDTH, 0, KERB_HEIGHT, 2.6, 0.5, curbMat, false);
  addRibbon('curb-left-face', -ROAD_HALF_WIDTH, -ROAD_HALF_WIDTH, 0, KERB_HEIGHT, 2.6, 0.5, curbMat, false);
  addRibbon('curb-left-outer', -(ROAD_HALF_WIDTH + KERB_WIDTH), -(ROAD_HALF_WIDTH + KERB_WIDTH), 0, KERB_HEIGHT, 2.6, 0.5, curbMat, false);

  // Sandstreifen am Stadtrand (außerhalb der Gehwege).
  const sandInner = ROAD_HALF_WIDTH + KERB_WIDTH;
  const sandOuter = sandInner + 8;
  addRibbon('sand-shoulder', -sandOuter, -sandInner, 0.004, 0.004, 5, 1.6, sandMat, true, -1);

  // Weiße Fahrbahnmarkierungen.
  addRibbon('edge-line-right', ROAD_HALF_WIDTH - 0.62, ROAD_HALF_WIDTH - 0.48, 0.012, 0.012, 4, 1, paintMat, false, 1);
  addRibbon('edge-line-left', -(ROAD_HALF_WIDTH - 0.48), -(ROAD_HALF_WIDTH - 0.62), 0.012, 0.012, 4, 1, paintMat, false, 1);

  const dashGeo = keep(new THREE.BoxGeometry(0.16, 0.014, 3.1));
  const dashItems: InstanceItem[] = [];
  for (let s = 3; s < TRACK_PATH.length; s += 9) {
    const p = pointAtDistance(s);
    const yaw = Math.atan2(p.tx, p.tz);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x, 0.014, p.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    dashItems.push({ matrix: m });
  }
  const dashes = makeInstanced(dashGeo, paintMat, dashItems, 'center-dashes');
  dashes.renderOrder = 1;
  group.add(dashes);

  // Pfützen: dunkle, spiegelnde Flächen auf der nassen Straße.
  const puddleAlpha = keep(createPuddleAlpha());
  const puddleMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x05070a,
      roughness: 0.03,
      metalness: 0.0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 0.56,
      alphaMap: puddleAlpha,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const puddleGeo = keep(new THREE.CircleGeometry(1, 26));
  puddleGeo.rotateX(-Math.PI / 2);
  const puddleItems: InstanceItem[] = [];
  for (let i = 0; i < 40; i += 1) {
    const s = rng() * TRACK_PATH.length;
    const lane = (rng() * 2 - 1) * (ROAD_HALF_WIDTH - 2.4);
    const p = pointAtDistance(s);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x + p.nx * lane, 0.02, p.z + p.nz * lane),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * Math.PI, 0)),
      new THREE.Vector3(1.4 + rng() * 2.4, 1, 0.7 + rng() * 1.3),
    );
    puddleItems.push({ matrix: m });
  }
  const puddles = makeInstanced(puddleGeo, puddleMat, puddleItems, 'puddles');
  puddles.renderOrder = 2;
  group.add(puddles);

  // ---------- Laternen ----------
  const poolTex = keep(createPoolTexture());
  const lampHeadMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x2b2b2e,
      roughness: 0.5,
      metalness: 0.5,
      emissive: 0xffd39a,
      emissiveIntensity: 0,
    }),
  );
  const lampMetalMat = keep(new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: 0.55, metalness: 0.65, envMapIntensity: 0.9 }));
  const poolMat = keep(
    new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0xffb066,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: true,
    }),
  );
  const poleItems: InstanceItem[] = [];
  const armItems: InstanceItem[] = [];
  const headItems: InstanceItem[] = [];
  const poolItems: InstanceItem[] = [];
  const upVec = new THREE.Vector3(0, 1, 0);
  let lampIndex = 0;
  for (let s = 6; s < TRACK_PATH.length; s += 30) {
    const p = pointAtDistance(s);
    const side = lampIndex % 2 === 0 ? 1 : -1;
    const lateral = side * (ROAD_HALF_WIDTH + KERB_WIDTH + 0.35);
    const px = p.x + p.nx * lateral;
    const pz = p.z + p.nz * lateral;
    // Richtung von der Laterne zur Straße.
    const dirX = -side * p.nx;
    const dirZ = -side * p.nz;
    const armYaw = Math.atan2(-dirZ, dirX);
    const yawQuat = new THREE.Quaternion().setFromAxisAngle(upVec, armYaw);

    poleItems.push({
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(px, 3.6 + KERB_HEIGHT, pz), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)),
    });
    armItems.push({
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(px + dirX * 1.5, 7.15 + KERB_HEIGHT, pz + dirZ * 1.5), yawQuat, new THREE.Vector3(1, 1, 1)),
    });
    const hx = px + dirX * 2.85;
    const hz = pz + dirZ * 2.85;
    headItems.push({
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(hx, 7.08 + KERB_HEIGHT, hz), yawQuat, new THREE.Vector3(1, 1, 1)),
    });
    poolItems.push({
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(hx - dirX * 1.2, 0.13, hz - dirZ * 1.2), new THREE.Quaternion(), new THREE.Vector3(8.5, 1, 8.5)),
    });
    lampIndex += 1;
  }
  const poleGeo = keep(new THREE.CylinderGeometry(0.07, 0.115, 7.2, 8));
  const armGeo = keep(new THREE.BoxGeometry(3.0, 0.085, 0.085));
  const headGeo = keep(new THREE.BoxGeometry(0.66, 0.12, 0.28));
  const lampPoolGeo = keep(new THREE.CircleGeometry(1, 28));
  lampPoolGeo.rotateX(-Math.PI / 2);
  const poles = makeInstanced(poleGeo, lampMetalMat, poleItems, 'lamp-poles');
  poles.castShadow = true;
  const arms = makeInstanced(armGeo, lampMetalMat, armItems, 'lamp-arms');
  const heads = makeInstanced(headGeo, lampHeadMat, headItems, 'lamp-heads');
  const pools = makeInstanced(lampPoolGeo, poolMat, poolItems, 'lamp-pools');
  pools.renderOrder = 3;
  group.add(poles, arms, heads, pools);

  // ---------- Gebäude planen ----------
  const plasterTints = [0xffffff, 0xf4ead8, 0xe9dcc8, 0xdfe3e6, 0xead9c9, 0xd8cbb8, 0xf0e2cf];
  const brickTints = [0xffffff, 0xe9d6c8, 0xd9c4b6];
  const concreteTints = [0xffffff, 0xe6e3dc, 0xd9d6cf, 0xcfd2d4];
  const tintPalette: Record<WallKind, number[]> = { plaster: plasterTints, brick: brickTints, concrete: concreteTints };

  const buildings: BuildingDef[] = [];
  const overlap = (x: number, z: number, w: number, d: number, margin: number) => {
    for (const c of colliders) {
      if (x + w / 2 + margin > c.minX && x - w / 2 - margin < c.maxX && z + d / 2 + margin > c.minZ && z - d / 2 - margin < c.maxZ) {
        return true;
      }
    }
    return false;
  };

  const GRID_STEP = 42;
  for (let gx = -336; gx <= 336; gx += GRID_STEP) {
    for (let gz = -336; gz <= 336; gz += GRID_STEP) {
      const x = gx + (rng() * 2 - 1) * 4.5;
      const z = gz + (rng() * 2 - 1) * 4.5;
      const r = Math.hypot(x, z);
      if (r > 372) continue;
      if (rng() < 0.08) continue;
      const inside = insideLoop(x, z);
      const closeness = Math.min(1, Math.max(0, 1 - r / 230));
      let kind: BuildingKind;
      if (inside) {
        kind = rng() < 0.42 ? 'tower' : 'block';
      } else {
        const roll = rng();
        kind = roll < 0.7 ? 'house' : 'block';
      }
      let w: number;
      let d: number;
      let h: number;
      if (kind === 'tower') {
        w = 22 + rng() * 6;
        d = 22 + rng() * 6;
        h = 24 + closeness * 26 + rng() * 10;
      } else if (kind === 'block') {
        w = 18 + rng() * 9;
        d = 18 + rng() * 9;
        h = inside ? 12 + closeness * 10 + rng() * 5 : 9 + rng() * 6;
      } else {
        w = 9.5 + rng() * 4;
        d = 8.5 + rng() * 3.5;
        h = 5.6 + rng() * 2.2;
      }
      const halfDiag = Math.hypot(w, d) / 2;
      const clearance = ROAD_HALF_WIDTH + KERB_WIDTH + (inside ? 7.5 : 9.5) + halfDiag;
      if (nearestOnTrack(x, z).dist < clearance) continue;
      if (overlap(x, z, w, d, 5)) continue;

      let wall: WallKind;
      if (kind === 'house') wall = rng() < 0.72 ? 'plaster' : 'brick';
      else if (kind === 'tower') wall = (['plaster', 'concrete', 'brick'] as WallKind[])[Math.floor(rng() * 3)]!;
      else wall = rng() < 0.45 ? 'plaster' : rng() < 0.75 ? 'brick' : 'concrete';
      const palette = tintPalette[wall];
      const tint = palette[Math.floor(rng() * palette.length)]!;

      buildings.push({ kind, x, z, w, d, h, wall, tint, seed: Math.floor(rng() * 1e9) });
      colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    }
  }

  // Materialien für Wände (nach Wandart + Farbton geteilt).
  const wallMaterials = new Map<string, THREE.Material>();
  const wallMaterial = (wall: WallKind, tint: number): THREE.Material => {
    const key = `${wall}-${tint}`;
    const cached = wallMaterials.get(key);
    if (cached) return cached;
    const set = pbr[wall];
    const mat = keep(
      new THREE.MeshStandardMaterial({
        map: set.map,
        normalMap: set.normalMap,
        roughnessMap: set.roughnessMap,
        aoMap: set.aoMap,
        aoMapIntensity: 0.75,
        roughness: 0.9,
        metalness: 0.0,
        color: tint,
        envMapIntensity: 0.3,
      }),
    );
    wallMaterials.set(key, mat);
    return mat;
  };

  const roofMap = keep(tiledTexture(pbr.brick.map, 2, 2));
  const roofNor = keep(tiledTexture(pbr.brick.normalMap!, 2, 2));
  const flatRoofMat = keep(new THREE.MeshStandardMaterial({ color: 0x3a3c41, roughness: 0.88, metalness: 0.1, envMapIntensity: 0.5 }));
  const tileRoofMat = keep(
    new THREE.MeshStandardMaterial({
      map: roofMap,
      normalMap: roofNor,
      color: 0x6e5a52,
      roughness: 0.82,
      metalness: 0.05,
      envMapIntensity: 0.45,
    }),
  );
  const doorMat = keep(new THREE.MeshStandardMaterial({ color: 0x37281d, roughness: 0.62, metalness: 0.05 }));
  const doorStepMat = keep(new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.9 }));

  // Fenster sammeln (Rahmen, Glas, beleuchtete Fenster).
  const frameGeo = keep(new THREE.PlaneGeometry(1, 1));
  const glassGeo = keep(new THREE.PlaneGeometry(1, 1));
  const frameItems: InstanceItem[] = [];
  const glassItems: InstanceItem[] = [];
  const litItems: InstanceItem[] = [];
  const doorItems: InstanceItem[] = [];
  const stepItems: InstanceItem[] = [];

  const frameDark = new THREE.Color(0x23262b);
  const frameLight = new THREE.Color(0xc9c3b6);
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpMatrix = new THREE.Matrix4();

  const addWindow = (
    faceX: number,
    faceZ: number,
    yaw: number,
    outX: number,
    outZ: number,
    y: number,
    winW: number,
    winH: number,
    frameColor: THREE.Color,
    litChance: number,
    localRng: () => number,
  ) => {
    const baseR = 1.0;
    // Rahmen
    tmpPos.set(faceX + outX * 0.03, y, faceZ + outZ * 0.03);
    tmpQuat.setFromEuler(tmpEuler.set(0, yaw, 0));
    tmpScale.set(winW + 0.24, winH + 0.24, 1);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    frameItems.push({ matrix: tmpMatrix.clone(), color: frameColor });
    // Glas
    tmpPos.set(faceX + outX * 0.055, y, faceZ + outZ * 0.055);
    tmpScale.set(winW, winH, 1);
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
    const shade = baseR * (0.78 + localRng() * 0.32);
    glassItems.push({ matrix: tmpMatrix.clone(), color: new THREE.Color(0.12 * shade, 0.17 * shade, 0.25 * shade) });
    // Licht (nur abends sichtbar)
    if (localRng() < litChance) {
      tmpPos.set(faceX + outX * 0.075, y, faceZ + outZ * 0.075);
      tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
      const cool = localRng() < 0.18;
      const bright = 0.72 + localRng() * 0.4;
      const color = cool
        ? new THREE.Color(0.9 * bright, 1.1 * bright, 1.4 * bright)
        : new THREE.Color(1.5 * bright, 0.92 * bright, 0.45 * bright);
      litItems.push({ matrix: tmpMatrix.clone(), color });
    }
  };

  for (const b of buildings) {
    const localRng = mulberry32(b.seed);
    const isHouse = b.kind === 'house';
    const wallMat = wallMaterial(b.wall, b.tint);
    const boxGeo = keep(new THREE.BoxGeometry(b.w, b.h, b.d));
    scaleBoxUv(boxGeo as THREE.BoxGeometry, b.w, b.h, b.d, isHouse ? 3.2 : 3.8);
    const shell = new THREE.Mesh(boxGeo, wallMat);
    shell.position.set(b.x, b.h / 2, b.z);
    shell.castShadow = true;
    shell.receiveShadow = true;
    group.add(shell);

    if (isHouse) {
      const roofH = 2.1 + localRng() * 1.1;
      const roofGeo = keep(roofGeometry(b.w, b.d, roofH));
      const roof = new THREE.Mesh(roofGeo, tileRoofMat);
      roof.position.set(b.x, b.h, b.z);
      roof.castShadow = true;
      roof.receiveShadow = true;
      group.add(roof);
      const chimneyGeo = keep(new THREE.BoxGeometry(0.75, 1.9, 0.75));
      const chimney = new THREE.Mesh(chimneyGeo, wallMat);
      chimney.position.set(b.x + b.w * 0.24, b.h + roofH * 0.72, b.z + (localRng() * 2 - 1) * 0.6);
      chimney.castShadow = true;
      group.add(chimney);
    } else {
      const capGeo = keep(new THREE.BoxGeometry(b.w + 0.6, 0.65, b.d + 0.6));
      scaleBoxUv(capGeo as THREE.BoxGeometry, b.w + 0.6, 0.65, b.d + 0.6, 3.8);
      const cap = new THREE.Mesh(capGeo, flatRoofMat);
      cap.position.set(b.x, b.h + 0.32, b.z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);
      if (b.kind === 'tower' || localRng() < 0.45) {
        const phW = b.w * 0.36;
        const phD = b.d * 0.36;
        const phH = 2.4 + localRng() * 2.2;
        const phGeo = keep(new THREE.BoxGeometry(phW, phH, phD));
        scaleBoxUv(phGeo as THREE.BoxGeometry, phW, phH, phD, 3.8);
        const penthouse = new THREE.Mesh(phGeo, wallMat);
        penthouse.position.set(b.x + (localRng() - 0.5) * b.w * 0.2, b.h + 0.65 + phH / 2, b.z + (localRng() - 0.5) * b.d * 0.2);
        penthouse.castShadow = true;
        group.add(penthouse);
        if (b.kind === 'tower') {
          const antGeo = keep(new THREE.CylinderGeometry(0.07, 0.09, 5.5, 6));
          const antenna = new THREE.Mesh(antGeo, lampMetalMat);
          antenna.position.set(penthouse.position.x + 0.4, b.h + 0.65 + phH + 2.75, penthouse.position.z);
          group.add(antenna);
        }
      }
    }

    // Fenster
    const winW = isHouse ? 1.05 : 1.45;
    const winH = isHouse ? 1.25 : 1.7;
    const floorH = isHouse ? 2.85 : 3.25;
    const groundOffset = isHouse ? 0.85 : 1.35;
    const spacing = isHouse ? 2.35 : 2.95;
    const floors = Math.max(1, Math.floor((b.h - groundOffset - 0.4) / floorH));
    const fill = isHouse ? 0.82 : 0.86;
    const litChance = isHouse ? 0.26 : 0.17;
    const frameColor = isHouse ? frameLight : frameDark;

    // +Z und -Z Flächen
    for (const sign of [1, -1]) {
      const cols = Math.max(0, Math.floor((b.w - 1.4) / spacing));
      for (let f = 0; f < floors; f += 1) {
        const y = groundOffset + f * floorH + winH / 2 + 0.25;
        if (y + winH / 2 > b.h - 0.3) continue;
        for (let c = 0; c < cols; c += 1) {
          const offset = (c - (cols - 1) / 2) * spacing;
          const faceX = b.x + offset;
          const faceZ = b.z + sign * (b.d / 2);
          const floorFill = f === 0 && !isHouse ? 0.5 : fill;
          if (localRng() > floorFill) continue;
          addWindow(faceX, faceZ, sign > 0 ? 0 : Math.PI, 0, sign, y, winW, winH, frameColor, litChance, localRng);
        }
      }
    }
    // +X und -X Flächen
    for (const sign of [1, -1]) {
      const cols = Math.max(0, Math.floor((b.d - 1.4) / spacing));
      for (let f = 0; f < floors; f += 1) {
        const y = groundOffset + f * floorH + winH / 2 + 0.25;
        if (y + winH / 2 > b.h - 0.3) continue;
        for (let c = 0; c < cols; c += 1) {
          const offset = (c - (cols - 1) / 2) * spacing;
          const faceX = b.x + sign * (b.w / 2);
          const faceZ = b.z + offset;
          const floorFill = f === 0 && !isHouse ? 0.5 : fill;
          if (localRng() > floorFill) continue;
          addWindow(faceX, faceZ, sign > 0 ? Math.PI / 2 : -Math.PI / 2, sign, 0, y, winW, winH, frameColor, litChance, localRng);
        }
      }
    }

    // Haustür zeigt zur nächsten Straße.
    if (isHouse) {
      const hit = nearestOnTrack(b.x, b.z);
      const ddx = hit.x - b.x;
      const ddz = hit.z - b.z;
      const doorQuatX = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
      if (Math.abs(ddx) >= Math.abs(ddz)) {
        // Tür in der Fläche ±X: Box um 90 Grad drehen, damit sie in der Wand liegt.
        const sign = ddx >= 0 ? 1 : -1;
        const doorZ = b.z + (localRng() * 2 - 1) * (b.d * 0.22);
        doorItems.push({
          matrix: new THREE.Matrix4().compose(
            new THREE.Vector3(b.x + sign * (b.w / 2 + 0.07), 1.1, doorZ),
            doorQuatX,
            new THREE.Vector3(1, 1, 1),
          ),
        });
        stepItems.push({
          matrix: new THREE.Matrix4().compose(
            new THREE.Vector3(b.x + sign * (b.w / 2 + 0.42), 0.08, doorZ),
            doorQuatX,
            new THREE.Vector3(1, 1, 1),
          ),
        });
      } else {
        const sign = ddz >= 0 ? 1 : -1;
        const doorX = b.x + (localRng() * 2 - 1) * (b.w * 0.22);
        doorItems.push({
          matrix: new THREE.Matrix4().compose(
            new THREE.Vector3(doorX, 1.1, b.z + sign * (b.d / 2 + 0.07)),
            new THREE.Quaternion(),
            new THREE.Vector3(1.05, 2.15, 0.12),
          ),
        });
        stepItems.push({
          matrix: new THREE.Matrix4().compose(
            new THREE.Vector3(doorX, 0.08, b.z + sign * (b.d / 2 + 0.42)),
            new THREE.Quaternion(),
            new THREE.Vector3(1.5, 0.16, 0.75),
          ),
        });
      }
    }
  }

  // Türen als eigene Instanzen (Box-Maße 1.05 x 2.15 x 0.12).
  const doorGeo = keep(new THREE.BoxGeometry(1.05, 2.15, 0.12));
  const stepGeo = keep(new THREE.BoxGeometry(1.5, 0.16, 0.75));
  const doors = makeInstanced(doorGeo, doorMat, doorItems, 'doors');
  doors.castShadow = true;
  const steps = makeInstanced(stepGeo, doorStepMat, stepItems, 'door-steps');
  steps.receiveShadow = true;
  group.add(doors, steps);

  // Fenster-Instanzen
  const frameMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.1 }));
  const glassMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.55,
      envMapIntensity: 1.15,
    }),
  );
  const litMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }));
  const frames = makeInstanced(frameGeo, frameMat, frameItems, 'window-frames');
  const glasses = makeInstanced(glassGeo, glassMat, glassItems, 'window-glass');
  const litWindows = makeInstanced(glassGeo, litMat, litItems, 'window-lit');
  litWindows.visible = false;
  group.add(frames, glasses, litWindows);

  // ---------- Bäume ----------
  const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.92 }));
  const leafMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0, flatShading: true, envMapIntensity: 0.12 }));
  const trunkGeo = keep(new THREE.CylinderGeometry(0.15, 0.24, 3.2, 7));
  const leafGeo = keep(new THREE.IcosahedronGeometry(1, 1));
  const trunkItems: InstanceItem[] = [];
  const leafItems: InstanceItem[] = [];
  const addTree = (x: number, z: number, scale: number) => {
    trunkItems.push({
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, 1.6 * scale, z), new THREE.Quaternion(), new THREE.Vector3(scale, scale, scale)),
    });
    const hue = 0.8 + rng() * 0.3;
    const color = new THREE.Color(0.1 * hue, 0.2 * hue, 0.065 * hue);
    const h1 = 4.2 * scale;
    leafItems.push({
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(x, h1, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * Math.PI, 0)),
        new THREE.Vector3(2.1 * scale, 2.0 * scale, 2.1 * scale),
      ),
      color,
    });
    leafItems.push({
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(x + (rng() - 0.5) * 1.2 * scale, h1 + 1.3 * scale, z + (rng() - 0.5) * 1.2 * scale),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * Math.PI, 0)),
        new THREE.Vector3(1.35 * scale, 1.3 * scale, 1.35 * scale),
      ),
      color: color.clone().multiplyScalar(1.12),
    });
  };
  let treeIndex = 0;
  for (let s = 18; s < TRACK_PATH.length; s += 23) {
    const p = pointAtDistance(s);
    const side = treeIndex % 2 === 0 ? -1 : 1;
    const lateral = side * (ROAD_HALF_WIDTH + KERB_WIDTH + 4.2 + rng() * 5.5);
    const x = p.x + p.nx * lateral;
    const z = p.z + p.nz * lateral;
    if (Math.hypot(x, z) < 360 && !overlap(x, z, 1.5, 1.5, 1.0)) addTree(x, z, 0.9 + rng() * 0.35);
    treeIndex += 1;
  }
  // Ein paar Bäume im Innenbereich (Park)
  let parkTrees = 0;
  for (let attempt = 0; attempt < 90 && parkTrees < 26; attempt += 1) {
    const x = (rng() * 2 - 1) * 170;
    const z = -10 + (rng() * 2 - 1) * 150;
    if (!insideLoop(x, z)) continue;
    if (nearestOnTrack(x, z).dist < 32) continue;
    if (overlap(x, z, 2, 2, 3)) continue;
    addTree(x, z, 1.0 + rng() * 0.4);
    parkTrees += 1;
  }
  const trunks = makeInstanced(trunkGeo, trunkMat, trunkItems, 'tree-trunks');
  trunks.castShadow = true;
  const leaves = makeInstanced(leafGeo, leafMat, leafItems, 'tree-leaves');
  leaves.castShadow = true;
  group.add(trunks, leaves);

  // ---------- Hügel in der Ferne ----------
  const hillTex = keep(tiledTexture(pbr.grass.map, 9, 4));
  const hillNor = keep(tiledTexture(pbr.grass.normalMap!, 9, 4));
  const hillMatA = keep(new THREE.MeshStandardMaterial({ map: hillTex, normalMap: hillNor, color: 0x93a57e, roughness: 1, metalness: 0, envMapIntensity: 0.25 }));
  const hillMatB = keep(new THREE.MeshStandardMaterial({ map: hillTex, normalMap: hillNor, color: 0x879a74, roughness: 1, metalness: 0, envMapIntensity: 0.25 }));
  const hillMatSand = keep(new THREE.MeshStandardMaterial({ map: keep(tiledTexture(pbr.sand.map, 9, 4)), color: 0xbfae8c, roughness: 1, metalness: 0, envMapIntensity: 0.25 }));
  const hillGeo = keep(new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2));
  const hillCount = 20;
  for (let i = 0; i < hillCount; i += 1) {
    const angle = (i / hillCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const dist = 445 + rng() * 250;
    const rx = 85 + rng() * 75;
    const ry = 30 + rng() * 46;
    const rz = 75 + rng() * 60;
    const mat = i % 7 === 3 ? hillMatSand : i % 2 === 0 ? hillMatA : hillMatB;
    const hill = new THREE.Mesh(hillGeo, mat);
    hill.position.set(Math.cos(angle) * dist, -1.5, Math.sin(angle) * dist);
    hill.scale.set(rx, ry, rz);
    hill.rotation.y = rng() * Math.PI;
    hill.name = 'hill';
    group.add(hill);
  }

  const isBlocked = (x: number, z: number): boolean => {
    if (x * x + z * z > WORLD_RADIUS * WORLD_RADIUS) return true;
    for (let i = 0; i < colliders.length; i += 1) {
      const c = colliders[i]!;
      if (x > c.minX - 1.1 && x < c.maxX + 1.1 && z > c.minZ - 1.1 && z < c.maxZ + 1.1) return true;
    }
    return false;
  };

  let sunDir = new THREE.Vector3(...MOODS.day.sunDir).normalize();

  const applyMood = (mood: MoodId, hdri: THREE.Texture, env: THREE.Texture): void => {
    const cfg = MOODS[mood];
    scene.background = hdri;
    scene.environment = env;
    scene.backgroundIntensity = cfg.bgIntensity;
    scene.environmentIntensity = cfg.envIntensity;
    const fog = scene.fog as THREE.Fog;
    fog.color.set(cfg.fogColor);
    fog.near = cfg.fogNear;
    fog.far = cfg.fogFar;
    sunDir = new THREE.Vector3(...cfg.sunDir).normalize();
    sun.color.set(cfg.sunColor);
    sun.intensity = cfg.sunIntensity;
    hemi.color.set(cfg.hemiSky);
    hemi.groundColor.set(cfg.hemiGround);
    hemi.intensity = cfg.hemiIntensity;
    litWindows.visible = cfg.litWindows;
    lampHeadMat.emissiveIntensity = cfg.lampEmissive;
    poolMat.opacity = cfg.lampPool;
    pools.visible = cfg.lampPool > 0.01;
  };

  const update = (_dt: number, playerX: number, playerZ: number): void => {
    sun.position.set(playerX + sunDir.x * 130, Math.max(6, sunDir.y * 130), playerZ + sunDir.z * 130);
    sun.target.position.set(playerX, 0, playerZ);
    sun.target.updateMatrixWorld();
  };

  return {
    group,
    colliders,
    isBlocked,
    applyMood,
    update,
    dispose: () => {
      for (const item of disposables) item.dispose();
      group.removeFromParent();
    },
  };
}
