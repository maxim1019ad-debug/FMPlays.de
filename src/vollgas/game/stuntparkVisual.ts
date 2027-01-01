import * as THREE from 'three';
import type { VollgasAssets } from './assets.ts';
import {
  STUNTPARK_BOUNDS,
  STUNTPARK_CONTAINER,
  STUNTPARK_ENTRANCE,
  STUNTPARK_LANDINGS,
  STUNTPARK_RAMPS,
  type StuntRamp,
} from '../sim/stuntpark.ts';

/**
 * Vollgas v1.22: Stuntpark sichtbar machen.
 * Vollgas v1.23: Boxen je Material instanziert, Schilder als ein Atlas, Flutlicht und Tribuene mit LOD,
 * Kleinteile nur in kurzer Sichtweite, Schatten nur im Nahbereich.
 * Palette Gruenschwarz/Elfenbein/Gold, kein Neon.
 */

interface BatchItem {
  matrix: THREE.Matrix4;
  castShadow: boolean;
}

interface SignItem {
  lines: string[];
  w: number;
  h: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const PARK_CENTER_X = 370;
const PARK_CENTER_Z = -60;
const FLOOD_XZ: ReadonlyArray<readonly [number, number]> = [
  [278, -124],
  [474, -124],
  [278, 4],
  [474, 4],
];
const TRIBUNE_X = 372;
const TRIBUNE_Z = STUNTPARK_BOUNDS.minZ + 10.2;

function drawSignTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number, lines: string[]): void {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.fillStyle = '#16211a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#c6a15b';
  ctx.lineWidth = 16;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.fillStyle = '#f3efe4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const n = Math.max(1, lines.length);
  lines.forEach((line, i) => {
    const size = i === 0 ? (n > 1 ? 88 : 104) : 54;
    ctx.font = `900 ${size}px Arial, Helvetica, sans-serif`;
    const y = n === 1 ? h / 2 + 4 : 88 + i * 84;
    ctx.fillText(line, w / 2, y);
  });
  ctx.restore();
}

function makeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,238,196,0.9)');
    g.addColorStop(0.35, 'rgba(220,190,132,0.35)');
    g.addColorStop(1, 'rgba(220,190,132,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

export function createStuntParkVisual(parent: THREE.Group, _assets: VollgasAssets): { dispose(): void; update(playerX: number, playerZ: number): void } {
  const group = new THREE.Group();
  group.name = 'stuntpark';
  parent.add(group);
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(v: T): T => {
    disposables.push(v);
    return v;
  };

  const matAsphalt = keep(new THREE.MeshStandardMaterial({ color: 0x252b27, roughness: 0.92, metalness: 0.04, envMapIntensity: 0.35 }));
  const matConcrete = keep(new THREE.MeshStandardMaterial({ color: 0x6f7168, roughness: 0.9, metalness: 0.06, envMapIntensity: 0.3 }));
  const matDark = keep(new THREE.MeshStandardMaterial({ color: 0x141b16, roughness: 0.75, metalness: 0.25, envMapIntensity: 0.4 }));
  const matGold = keep(new THREE.MeshStandardMaterial({ color: 0xc6a15b, roughness: 0.55, metalness: 0.25, envMapIntensity: 0.5, emissive: 0x2a2114, emissiveIntensity: 0.25 }));
  const matIvory = keep(new THREE.MeshStandardMaterial({ color: 0xf3efe4, roughness: 0.7, metalness: 0.05, envMapIntensity: 0.35 }));
  const matGreen = keep(new THREE.MeshStandardMaterial({ color: 0x2f6b4b, roughness: 0.7, metalness: 0.1, envMapIntensity: 0.35 }));
  const matTire = keep(new THREE.MeshStandardMaterial({ color: 0x141614, roughness: 0.95, metalness: 0.0 }));
  const matLamp = keep(new THREE.MeshStandardMaterial({ color: 0xfff0c4, emissive: 0xffdca0, emissiveIntensity: 2.1, roughness: 0.4 }));
  const matSteel = keep(new THREE.MeshStandardMaterial({ color: 0x3a443d, roughness: 0.55, metalness: 0.6, envMapIntensity: 0.5 }));
  const matContainerA = keep(new THREE.MeshStandardMaterial({ color: 0x263a2d, roughness: 0.78, metalness: 0.25, envMapIntensity: 0.35 }));
  const matContainerB = keep(new THREE.MeshStandardMaterial({ color: 0x8f8567, roughness: 0.8, metalness: 0.2, envMapIntensity: 0.3 }));

  /** Alle statischen Boxen werden je Material in einem InstancedMesh gesammelt. */
  const batchItems = new Map<THREE.Material, BatchItem[]>();
  const boxGeo = keep(new THREE.BoxGeometry(1, 1, 1));
  const pushMatrix = (mat: THREE.Material, matrix: THREE.Matrix4, castShadow: boolean): BatchItem => {
    const item: BatchItem = { matrix, castShadow };
    let list = batchItems.get(mat);
    if (!list) {
      list = [];
      batchItems.set(mat, list);
    }
    list.push(item);
    return item;
  };
  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, yaw = 0): BatchItem => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
      new THREE.Vector3(w, h, d),
    );
    return pushMatrix(mat, m, false);
  };
  /** Box in lokalen Koordinaten einer Schanze oder Landerampe (Yaw-Elternteil plus Neigung um X). */
  const addLocalBox = (
    parent: THREE.Matrix4,
    w: number, h: number, d: number,
    mat: THREE.Material,
    lx: number, ly: number, lz: number,
    rotX: number,
    castShadow = false,
  ): void => {
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(lx, ly, lz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, 0)),
      new THREE.Vector3(w, h, d),
    );
    pushMatrix(mat, parent.clone().multiply(local), castShadow);
  };

  /** Alle Textschilder kommen in eine gemeinsame Textur und ein gemeinsames Mesh. */
  const signItems: SignItem[] = [];
  const addSign = (lines: string[], w: number, h: number, x: number, y: number, z: number, yaw: number): void => {
    signItems.push({ lines, w, h, x, y, z, yaw });
  };

  // ---------- Flaeche: Parkplatz und Zufahrt ----------
  {
    const cx = (STUNTPARK_BOUNDS.minX + STUNTPARK_BOUNDS.maxX) / 2;
    const cz = (STUNTPARK_BOUNDS.minZ + STUNTPARK_BOUNDS.maxZ) / 2;
    const w = STUNTPARK_BOUNDS.maxX - STUNTPARK_BOUNDS.minX;
    const d = STUNTPARK_BOUNDS.maxZ - STUNTPARK_BOUNDS.minZ;
    addBox(w, 0.16, d, matAsphalt, cx, -0.06, cz, 0);
    const ex = (STUNTPARK_ENTRANCE.minX + STUNTPARK_ENTRANCE.maxX) / 2;
    const ez = (STUNTPARK_ENTRANCE.minZ + STUNTPARK_ENTRANCE.maxZ) / 2;
    addBox(STUNTPARK_ENTRANCE.maxX - STUNTPARK_ENTRANCE.minX, 0.14, STUNTPARK_ENTRANCE.maxZ - STUNTPARK_ENTRANCE.minZ, matAsphalt, ex, -0.07, ez, 0);
    addBox(w + 2.0, 0.12, 1.8, matConcrete, cx, -0.01, STUNTPARK_BOUNDS.minZ - 0.4, 0);
    addBox(w + 2.0, 0.12, 1.8, matConcrete, cx, -0.01, STUNTPARK_BOUNDS.maxZ + 0.4, 0);
    addBox(1.8, 0.12, d + 2.0, matConcrete, STUNTPARK_BOUNDS.maxX + 0.4, -0.01, cz, 0);
    addBox(1.4, 0.07, 33, matGold, STUNTPARK_ENTRANCE.minX + 2, 0.015, ez, 0);
    addBox(70, 0.05, 0.8, matConcrete, ex, -0.02, STUNTPARK_ENTRANCE.minZ, 0);
    addBox(70, 0.05, 0.8, matConcrete, ex, -0.02, STUNTPARK_ENTRANCE.maxZ, 0);
  }

  // ---------- Streifenmarkierung, Startlinien, Landefelder (ein InstancedMesh) ----------
  const stripeItems: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number; color: number }> = [];
  const addStripe = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, color: number): void => {
    stripeItems.push({ x, y, z, sx, sy, sz, yaw, color });
  };
  {
    for (const zLine of [-87, -52, -17]) {
      for (let x = 268; x < 476; x += 6) addStripe(x, 0.035, zLine, 3.0, 0.025, 0.16, 0, 0xf3efe4);
    }
    for (const zLane of [-104, -70, -34]) {
      addStripe(266, 0.04, zLane, 0.65, 0.03, 18, 0, 0xc6a15b);
      addStripe(262.5, 0.04, zLane, 0.22, 0.03, 18, 0, 0xf3efe4);
    }
    for (let x = 268, i = 0; x < 476; x += 4.2, i += 1) {
      const col = i % 2 === 0 ? 0xc6a15b : 0x141b16;
      addStripe(x, 0.04, STUNTPARK_BOUNDS.minZ + 2.6, 2.3, 0.03, 0.55, 0.55, col);
      addStripe(x + 1.4, 0.04, STUNTPARK_BOUNDS.maxZ - 2.6, 2.3, 0.03, 0.55, -0.55, col);
    }
    for (const l of STUNTPARK_LANDINGS) {
      for (let i = 0; i < 5; i += 1) {
        const col = i % 2 === 0 ? 0xf3efe4 : 0xc6a15b;
        addStripe(l.x + 1.2 + i * 1.8, 0.02, l.z, 0.55, 0.02, l.width - 1.2, 0, col);
      }
    }
    for (let d = 0; d < 4; d += 1) addStripe(372 + d * 6, 0.04, -34, 0.35, 0.03, 11, 0, d % 2 === 0 ? 0xc6a15b : 0xf3efe4);
  }
  {
    const mat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.02 }));
    const mesh = new THREE.InstancedMesh(boxGeo, mat, stripeItems.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    stripeItems.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(it.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    mesh.name = 'stunt-stripes';
    group.add(mesh);
  }

  // ---------- Schanzen (alle Bauteile in den Material-Batches) ----------
  const buildRamp = (r: StuntRamp): void => {
    const parent = new THREE.Matrix4().compose(
      new THREE.Vector3(r.lowX, 0, r.lowZ),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.yaw, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const hyp = Math.hypot(r.length, r.height);
    const angle = Math.atan2(r.height, r.length);
    const deckMat = r.inPark ? matDark : matGreen;
    const midZ = (Math.cos(angle) * r.length) / 2;
    addLocalBox(parent, r.width, 0.24, hyp, deckMat, 0, r.height / 2 + 0.02, midZ, -angle, true);
    for (const sx of [-r.width / 2 + 0.12, r.width / 2 - 0.12]) {
      addLocalBox(parent, 0.2, 0.26, hyp, matGold, sx, r.height / 2 + 0.16, midZ, -angle);
      addLocalBox(parent, 0.22, r.height, 0.28, matSteel, sx, r.height / 2, Math.cos(angle) * r.length * 0.98, 0);
    }
    const bands = 6;
    for (let i = 0; i < bands; i += 1) {
      const t = 0.12 + (0.76 * i) / (bands - 1);
      addLocalBox(parent, r.width * 0.82, 0.05, 0.6, i % 2 === 0 ? matIvory : matGold, 0, r.height * t + 0.15, t * Math.cos(angle) * r.length, -angle);
    }
    addLocalBox(parent, r.width, r.height, 0.32, matGreen, 0, r.height / 2, Math.cos(angle) * r.length + 0.05, 0, true);
    addLocalBox(parent, r.width * 0.86, 0.38, 0.06, matGold, 0, r.height * 0.62, Math.cos(angle) * r.length + 0.23, 0);
    const signZ = r.z + r.width / 2 + 1.4;
    const signX = r.lowX - 2.4;
    addBox(0.14, 2.0, 0.14, matSteel, signX, 1.0, signZ);
    addSign(['ACHTUNG', r.label.toUpperCase()], 2.9, 1.35, signX, 2.15, signZ, -Math.PI / 2);
  };
  for (const r of STUNTPARK_RAMPS) {
    if (r.id === 'old') continue;
    buildRamp(r);
  }

  // ---------- Doppelte Landung (zwei abfallende Rampen, ebenfalls gebatcht) ----------
  for (const [idx, l] of STUNTPARK_LANDINGS.entries()) {
    const parent = new THREE.Matrix4().compose(
      new THREE.Vector3(l.x, 0, l.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const hyp = Math.hypot(l.length, l.height);
    const angle = Math.atan2(l.height, l.length);
    const midZ = (Math.cos(angle) * l.length) / 2;
    addLocalBox(parent, l.width, 0.22, hyp, matDark, 0, l.height / 2, midZ, angle);
    for (const sx of [-l.width / 2 + 0.1, l.width / 2 - 0.1]) {
      addLocalBox(parent, 0.18, 0.24, hyp, matGold, sx, l.height / 2 + 0.12, midZ, angle);
    }
    const bands = 5;
    for (let i = 0; i < bands; i += 1) {
      const t = (i + 0.5) / bands;
      addLocalBox(parent, l.width * 0.84, 0.05, 0.55, i % 2 === 0 ? matIvory : matGold, 0, l.height * (1 - t) + 0.14, t * Math.cos(angle) * l.length, angle);
    }
    const signX = l.x - 0.5;
    const signZ = l.z + l.width / 2 + 1.8;
    addBox(0.14, 1.9, 0.14, matSteel, signX, 0.95, signZ);
    addSign(['LANDEZONE', String(idx + 1)], 2.6, 1.2, signX, 2.0, signZ, -Math.PI / 2);
  }

  // ---------- Containerstapel (Boxen landen in den Material-Batches) ----------
  {
    const c = STUNTPARK_CONTAINER;
    const addContainer = (y: number, mat: THREE.Material): void => {
      addBox(2.6, 2.59, 6.3, mat, c.x, y, c.z, 0).castShadow = true;
      for (let i = -5; i <= 5; i += 1) {
        addBox(0.12, 2.3, 0.16, matSteel, c.x - 1.33, y, c.z + i * 0.52, 0);
        addBox(0.12, 2.3, 0.16, matSteel, c.x + 1.33, y, c.z + i * 0.52, 0);
      }
      addBox(2.72, 0.16, 6.42, matGold, c.x, y - 1.25, c.z, 0);
      addBox(2.72, 0.16, 6.42, matGold, c.x, y + 1.25, c.z, 0);
      for (const dz of [-2.2, -1.1, 0, 1.1, 2.2]) addBox(0.1, 2.2, 0.1, matSteel, c.x + 1.38, y, c.z + dz, 0);
    };
    addContainer(1.32, matContainerA);
    addContainer(3.94, matContainerB);
    addBox(0.14, 2.2, 0.14, matSteel, 352, 1.1, -27.0);
    addSign(['ACHTUNG', 'CONTAINER'], 2.8, 1.3, 352, 2.3, -27.0, -Math.PI / 2);
  }

  // ---------- Flutlicht mit LOD: nah vier Masten mit Lampen und Bodenglow, fern ein einfaches Instanzmodell ----------
  const floodNear = new THREE.Group();
  floodNear.name = 'stunt-flood-near';
  const floodFar = new THREE.Group();
  floodFar.name = 'stunt-flood-far';
  group.add(floodNear, floodFar);
  const floodShadowMeshes: THREE.Mesh[] = [];
  const glowGeo = keep(new THREE.CircleGeometry(14, 12));
  let glowMesh: THREE.InstancedMesh | null = null;
  {
    const glowTex = keep(makeGlowTexture());
    const glowMat = keep(new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffe6b0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true }));
    const nearPoles = new THREE.InstancedMesh(boxGeo, matSteel, FLOOD_XZ.length);
    const nearHeads = new THREE.InstancedMesh(boxGeo, matDark, FLOOD_XZ.length);
    const nearLamps = new THREE.InstancedMesh(boxGeo, matLamp, FLOOD_XZ.length * 3);
    glowMesh = new THREE.InstancedMesh(glowGeo, glowMat, FLOOD_XZ.length);
    const dummy = new THREE.Object3D();
    let li = 0;
    FLOOD_XZ.forEach(([x, z], i) => {
      dummy.position.set(x, 5.75, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.38, 11.5, 0.38);
      dummy.updateMatrix();
      nearPoles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, 11.4, z);
      dummy.scale.set(2.6, 0.5, 1.2);
      dummy.updateMatrix();
      nearHeads.setMatrixAt(i, dummy.matrix);
      for (const dx of [-0.7, 0, 0.7]) {
        dummy.position.set(x + dx, 11.1, z);
        dummy.scale.set(0.55, 0.14, 0.95);
        dummy.updateMatrix();
        nearLamps.setMatrixAt(li, dummy.matrix);
        li += 1;
      }
      dummy.position.set(x + (x < 370 ? 6 : -6), 0.05, z + (z < -60 ? 6 : -6));
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      glowMesh.setMatrixAt(i, dummy.matrix);
    });
    nearPoles.instanceMatrix.needsUpdate = true;
    nearHeads.instanceMatrix.needsUpdate = true;
    nearLamps.instanceMatrix.needsUpdate = true;
    glowMesh.instanceMatrix.needsUpdate = true;
    nearPoles.name = 'stunt-flood-poles';
    nearHeads.name = 'stunt-flood-heads';
    nearLamps.name = 'stunt-flood-lamps';
    glowMesh.name = 'stunt-flood-glow';
    glowMesh.renderOrder = 1;
    floodNear.add(nearPoles, nearHeads, nearLamps, glowMesh);
    floodShadowMeshes.push(nearPoles, nearHeads);

    // Fern-LOD: acht schlichte Balken (Mast + Kopf) in einem Aufruf.
    const farMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.2, envMapIntensity: 0.3 }));
    const farMesh = new THREE.InstancedMesh(boxGeo, farMat, FLOOD_XZ.length * 2);
    const fc = new THREE.Color();
    FLOOD_XZ.forEach(([x, z], i) => {
      dummy.position.set(x, 5.75, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.45, 11.5, 0.45);
      dummy.updateMatrix();
      farMesh.setMatrixAt(i * 2, dummy.matrix);
      farMesh.setColorAt(i * 2, fc.setHex(0x3a443d));
      dummy.position.set(x, 11.4, z);
      dummy.scale.set(2.6, 0.5, 1.2);
      dummy.updateMatrix();
      farMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
      farMesh.setColorAt(i * 2 + 1, fc.setHex(0x141b16));
    });
    farMesh.instanceMatrix.needsUpdate = true;
    if (farMesh.instanceColor) farMesh.instanceColor.needsUpdate = true;
    farMesh.name = 'stunt-flood-far';
    floodFar.add(farMesh);
  }

  // ---------- Reifenstapel (instanziert, nur nah sichtbar) ----------
  let tiresMesh: THREE.InstancedMesh | null = null;
  {
    const tirePositions: Array<{ x: number; z: number; n: number }> = [
      { x: 296, z: -116, n: 3 }, { x: 344, z: -116, n: 3 }, { x: 402, z: -116, n: 2 }, { x: 460, z: -116, n: 3 },
      { x: 300, z: -90, n: 2 }, { x: 352, z: -84, n: 3 }, { x: 410, z: -86, n: 2 }, { x: 458, z: -80, n: 2 },
      { x: 300, z: -55, n: 3 }, { x: 350, z: -52, n: 2 }, { x: 402, z: -53, n: 3 }, { x: 456, z: -50, n: 3 },
      { x: 304, z: -20, n: 2 }, { x: 398, z: -18, n: 2 }, { x: 450, z: -18, n: 3 },
    ];
    const tireGeo = keep(new THREE.CylinderGeometry(0.62, 0.62, 0.34, 8));
    const total = tirePositions.reduce((sum, p) => sum + p.n, 0);
    const tires = new THREE.InstancedMesh(tireGeo, matTire, total);
    const dummy = new THREE.Object3D();
    let ti = 0;
    for (const p of tirePositions) {
      for (let k = 0; k < p.n; k += 1) {
        dummy.position.set(p.x + (k % 2 === 0 ? 0 : 0.18), 0.17 + k * 0.34, p.z + (k % 2 === 0 ? 0 : 0.12));
        dummy.rotation.set(0, k * 0.7, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tires.setMatrixAt(ti, dummy.matrix);
        ti += 1;
      }
    }
    tires.instanceMatrix.needsUpdate = true;
    tires.receiveShadow = true;
    tires.name = 'stunt-tires';
    group.add(tires);
    tiresMesh = tires;
  }

  // ---------- Zuschauerbaender (instanziert, nur nah sichtbar) ----------
  let railsMesh: THREE.InstancedMesh | null = null;
  {
    const railItems: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; color: number }> = [];
    const addPost = (x: number, z: number): void => {
      railItems.push({ x, y: 0.62, z, sx: 0.14, sy: 1.24, sz: 0.14, color: 0x2f3b34 });
    };
    const addRail = (x: number, z: number, len: number, alongX: boolean, color: number): void => {
      railItems.push({ x, y: 1.05, z, sx: alongX ? len : 0.1, sy: 0.42, sz: alongX ? 0.1 : len, color });
      railItems.push({ x, y: 0.58, z, sx: alongX ? len : 0.08, sy: 0.12, sz: alongX ? 0.08 : len, color: 0x8f8567 });
    };
    for (let x = 268; x <= 472; x += 8) {
      addPost(x, STUNTPARK_BOUNDS.minZ + 4.2);
      addPost(x, STUNTPARK_BOUNDS.maxZ - 4.2);
    }
    for (let x = 268; x < 472; x += 8) {
      const col = Math.round((x - 268) / 8) % 2 === 0 ? 0x2f6b4b : 0xc6a15b;
      addRail(x + 4, STUNTPARK_BOUNDS.minZ + 4.2, 7.5, true, col);
      addRail(x + 4, STUNTPARK_BOUNDS.maxZ - 4.2, 7.5, true, col === 0x2f6b4b ? 0xf3efe4 : 0x2f6b4b);
    }
    for (const z of [-41, -27]) {
      for (let x = 346; x <= 376; x += 6) addPost(x, z);
      addRail(361, z, 30, true, 0xc6a15b);
    }
    const rmat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.05 }));
    const rails = new THREE.InstancedMesh(boxGeo, rmat, railItems.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    railItems.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      rails.setMatrixAt(i, dummy.matrix);
      rails.setColorAt(i, color.setHex(it.color));
    });
    rails.instanceMatrix.needsUpdate = true;
    if (rails.instanceColor) rails.instanceColor.needsUpdate = true;
    rails.receiveShadow = true;
    rails.name = 'stunt-barriers';
    group.add(rails);
    railsMesh = rails;
  }

  // ---------- Tribuene mit LOD: nah vier Stufen, fern ein flacher Block ----------
  const tribuneNear = new THREE.Group();
  tribuneNear.name = 'stunt-stand-near';
  const tribuneFar = new THREE.Group();
  tribuneFar.name = 'stunt-stand-far';
  group.add(tribuneNear, tribuneFar);
  {
    const stepMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.06 }));
    const steps = new THREE.InstancedMesh(boxGeo, stepMat, 4);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let step = 0; step < 4; step += 1) {
      dummy.position.set(TRIBUNE_X, 0.21 + step * 0.42, STUNTPARK_BOUNDS.minZ + 6.8 + step * 1.7);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(34, 0.42 + step * 0.42, 1.9);
      dummy.updateMatrix();
      steps.setMatrixAt(step, dummy.matrix);
      steps.setColorAt(step, col.setHex(step % 2 === 0 ? 0x2f6b4b : 0x141b16));
    }
    steps.instanceMatrix.needsUpdate = true;
    if (steps.instanceColor) steps.instanceColor.needsUpdate = true;
    steps.receiveShadow = true;
    steps.name = 'stunt-stand-steps';
    tribuneNear.add(steps);
    const farBox = new THREE.Mesh(keep(new THREE.BoxGeometry(34, 1.7, 6.4)), matGreen);
    farBox.position.set(TRIBUNE_X, 0.85, TRIBUNE_Z);
    farBox.name = 'stunt-stand-simple';
    tribuneFar.add(farBox);
  }

  // ---------- Beschilderung: grosses Eingangsschild ----------
  {
    const ex = (STUNTPARK_ENTRANCE.minX + STUNTPARK_ENTRANCE.maxX) / 2;
    const ez = (STUNTPARK_ENTRANCE.minZ + STUNTPARK_ENTRANCE.maxZ) / 2;
    const signX = STUNTPARK_ENTRANCE.minX + 2;
    for (const dz of [-13, 13]) addBox(0.3, 5.6, 0.3, matSteel, signX, 2.8, ez + dz, 0);
    addBox(0.22, 0.3, 29, matSteel, signX, 5.1, ez, 0);
    addSign(['STUNT PARK', 'SCHANZEN · LUFT · LANDUNG'], 11.5, 3.4, signX - 0.1, 4.0, ez, -Math.PI / 2);
    addSign(['STUNT PARK'], 3.2, 1.5, 268, 2.8, -14, -Math.PI / 2);
    addBox(0.14, 2.3, 0.14, matSteel, 268.3, 1.1, -14);
  }

  // ---------- Material-Batches bauen (Schatten nur nah) ----------
  const batchMeshes: Array<{ mesh: THREE.InstancedMesh; casts: boolean }> = [];
  {
    for (const [mat, items] of batchItems) {
      for (const casts of [false, true]) {
        const list = items.filter((it) => it.castShadow === casts);
        if (list.length === 0) continue;
        const mesh = new THREE.InstancedMesh(boxGeo, mat, list.length);
        list.forEach((it, i) => mesh.setMatrixAt(i, it.matrix));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.receiveShadow = true;
        mesh.castShadow = casts;
        mesh.name = 'stunt-boxes';
        group.add(mesh);
        batchMeshes.push({ mesh, casts });
      }
    }
  }

  // ---------- Alle Schilder in einem Atlas und einem Mesh ----------
  let signMesh: THREE.Mesh | null = null;
  {
    const cols = 2;
    const rows = 4;
    const tileW = 512;
    const tileH = 256;
    const canvas = document.createElement('canvas');
    canvas.width = cols * tileW;
    canvas.height = rows * tileH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      signItems.forEach((s, i) => {
        const c = i % cols;
        const r = Math.floor(i / cols);
        drawSignTile(ctx, c * tileW, r * tileH, tileW, tileH, s.lines);
      });
    }
    const atlas = keep(new THREE.CanvasTexture(canvas));
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = 4;
    const signMat = keep(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.7, metalness: 0.05, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0.22, side: THREE.DoubleSide }));

    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    signItems.forEach((s, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const u0 = c / cols;
      const u1 = (c + 1) / cols;
      const v1 = 1 - r / rows;
      const v0 = 1 - (r + 1) / rows;
      const rx = Math.cos(s.yaw) * (s.w / 2);
      const rz = -Math.sin(s.yaw) * (s.w / 2);
      const nx = Math.sin(s.yaw);
      const nz = Math.cos(s.yaw);
      const hy = s.h / 2;
      const base = pos.length / 3;
      // Unten links, unten rechts, oben rechts, oben links.
      const corners: Array<[number, number, number, number, number]> = [
        [s.x - rx, s.y - hy, s.z - rz, u0, v0],
        [s.x + rx, s.y - hy, s.z + rz, u1, v0],
        [s.x + rx, s.y + hy, s.z + rz, u1, v1],
        [s.x - rx, s.y + hy, s.z - rz, u0, v1],
      ];
      for (const [x, y, z, u, v] of corners) {
        pos.push(x, y, z);
        norm.push(nx, 0, nz);
        uv.push(u, v);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, signMat);
    mesh.name = 'stunt-signs';
    group.add(mesh);
    signMesh = mesh;
  }

  // ---------- LOD und Sichtweite ----------
  const update = (playerX: number, playerZ: number): void => {
    const parkDist = Math.hypot(playerX - PARK_CENTER_X, playerZ - PARK_CENTER_Z);
    let floodDist = Infinity;
    for (const [x, z] of FLOOD_XZ) floodDist = Math.min(floodDist, Math.hypot(playerX - x, playerZ - z));
    const floodNearOn = floodDist < 125;
    floodNear.visible = floodNearOn;
    floodFar.visible = !floodNearOn && parkDist < 460;
    const shadowOn = parkDist < 120;
    for (const m of floodShadowMeshes) m.castShadow = floodNearOn && floodDist < 85;
    for (const b of batchMeshes) b.mesh.castShadow = b.casts && shadowOn;
    const tribuneDist = Math.hypot(playerX - TRIBUNE_X, playerZ - TRIBUNE_Z);
    const tribuneNearOn = tribuneDist < 85;
    tribuneNear.visible = tribuneNearOn;
    tribuneFar.visible = !tribuneNearOn && parkDist < 380;
    if (tiresMesh) tiresMesh.visible = parkDist < 135;
    if (railsMesh) railsMesh.visible = parkDist < 115;
    if (signMesh) signMesh.visible = parkDist < 340;
  };
  update(0, 0);

  return {
    dispose: () => {
      for (const item of disposables) item.dispose();
      group.removeFromParent();
    },
    update,
  };
}
