import * as THREE from 'three';
import type { VollgasAssets } from './assets.ts';
import { tiledTexture } from './assets.ts';

/** Kleine Geometrie-Hilfen und Materialien für Autobahn und Landschaft (v1.9). */

export type P2 = { x: number; z: number };

export class GeoBatch {
  pos: number[] = [];
  norm: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  /** Viereck aus vier Punkten; Normal für die ganze Fläche. */
  addQuad(p: [number, number, number], q: [number, number, number], r: [number, number, number], s: [number, number, number], n: [number, number, number], uv: [number, number, number, number, number, number, number, number] = [0, 0, 1, 0, 1, 1, 0, 1]): void {
    const base = this.pos.length / 3;
    this.pos.push(...p, ...q, ...r, ...s);
    for (let i = 0; i < 4; i += 1) this.norm.push(...n);
    this.uv.push(...uv);
    // Reihenfolge so, dass die Vorderseite zur angegebenen Normalität zeigt (Sonne beleuchtet oben).
    this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    return geo;
  }
}

/** Flaches Band entlang einer Polylinie (Asphalt, Sand, Wasser …). */
export function addRibbon(batch: GeoBatch, pts: P2[], width: number, y: number, uvPerMeter = 0.2, offset = 0): void {
  if (pts.length < 2) return;
  const left: P2[] = [];
  const right: P2[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nx = -dz;
    const nz = dx;
    const cx = pts[i]!.x + nx * offset;
    const cz = pts[i]!.z + nz * offset;
    left.push({ x: cx + nx * (width * 0.5), z: cz + nz * (width * 0.5) });
    right.push({ x: cx - nx * (width * 0.5), z: cz - nz * (width * 0.5) });
  }
  let along = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const segLen = Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
    const u0 = along * uvPerMeter;
    const u1 = (along + segLen) * uvPerMeter;
    const l0 = left[i - 1]!;
    const l1 = left[i]!;
    const r0 = right[i - 1]!;
    const r1 = right[i]!;
    // DoubleSide-Material: Reihenfolge nur für die UVs wichtig.
    batch.addQuad([l0.x, y, l0.z], [r0.x, y, r0.z], [r1.x, y, r1.z], [l1.x, y, l1.z], [0, 1, 0], [u0, 0, u1, 0, u1, 1, u0, 1]);
    along += segLen;
  }
}

/** Senkrechte Wand entlang einer Polylinie (z. B. Lärmschutzwand). */
export function addWallRibbon(batch: GeoBatch, pts: P2[], height: number, offset: number, yBase = 0, uvPerMeter = 0.25): void {
  let along = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    let dx = b.x - a.x;
    let dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz) || 1;
    dx /= segLen;
    dz /= segLen;
    const nx = -dz;
    const nz = dx;
    const ax = a.x + nx * offset;
    const az = a.z + nz * offset;
    const bx = b.x + nx * offset;
    const bz = b.z + nz * offset;
    const u0 = along * uvPerMeter;
    const u1 = (along + segLen) * uvPerMeter;
    batch.addQuad(
      [ax, yBase, az],
      [bx, yBase, bz],
      [bx, yBase + height, bz],
      [ax, yBase + height, az],
      [nx, 0.15, nz],
      [u0, 0, u1, 0, u1, height * uvPerMeter, u0, height * uvPerMeter],
    );
    along += segLen;
  }
}

/** Ringstreifen (z. B. Autobahnfahrbahn) um den Ursprung. */
export function addRingStrip(batch: GeoBatch, rInner: number, rOuter: number, y: number, segments: number, uvPerMeter = 0.16): void {
  let prev: { li: [number, number]; lo: [number, number]; u: number } | null = null;
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const u = a * rOuter * uvPerMeter;
    const cur = {
      li: [c * rInner, s * rInner] as [number, number],
      lo: [c * rOuter, s * rOuter] as [number, number],
      u,
    };
    if (prev) {
      const w = (rOuter - rInner) * uvPerMeter;
      batch.addQuad(
        [prev.li[0], y, prev.li[1]],
        [prev.lo[0], y, prev.lo[1]],
        [cur.lo[0], y, cur.lo[1]],
        [cur.li[0], y, cur.li[1]],
        [0, 1, 0],
        [prev.u, 0, prev.u, w, cur.u, w, cur.u, 0],
      );
    }
    prev = cur;
  }
}

/** Kreisförmige Linie (durchgezogene Fahrbahnmarkierung). */
export function addRingLine(batch: GeoBatch, r: number, width: number, y: number, segments = 220): void {
  addRingStrip(batch, r - width * 0.5, r + width * 0.5, y, segments, 0.5);
}

/** Gestrichelte Ringlinie (Leitlinie zwischen Spuren). */
export function addRingDashes(batch: GeoBatch, r: number, width: number, dashLen: number, gapLen: number, y: number): void {
  const total = Math.PI * 2 * r;
  const step = dashLen + gapLen;
  const count = Math.round(total / step);
  const dTheta = dashLen / r;
  for (let i = 0; i < count; i += 1) {
    const a0 = (i / count) * Math.PI * 2;
    const a1 = a0 + dTheta;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const ri = r - width * 0.5;
    const ro = r + width * 0.5;
    batch.addQuad(
      [c0 * ri, y, s0 * ri],
      [c0 * ro, y, s0 * ro],
      [c1 * ro, y, s1 * ro],
      [c1 * ri, y, s1 * ri],
      [0, 1, 0],
    );
  }
}

export interface OutskirtMaterials {
  asphalt: THREE.MeshStandardMaterial;
  asphaltWorn: THREE.MeshStandardMaterial;
  paint: THREE.MeshStandardMaterial;
  paintYellow: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  sand: THREE.MeshStandardMaterial;
  dirt: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  postWhite: THREE.MeshStandardMaterial;
  postDark: THREE.MeshStandardMaterial;
  wallWood: THREE.MeshStandardMaterial;
  fields: THREE.MeshStandardMaterial[];
  dispose(): void;
}

/** Materialien aus den vorhandenen CC0-Texturen (Asphalt, Beton, Sand, Gras, Putz, Dach). */
export function createOutskirtMaterials(assets: VollgasAssets): OutskirtMaterials {
  const tex = (name: 'asphalt' | 'concrete' | 'sand' | 'grass' | 'plaster' | 'roof', rx = 1, ry = 1) => tiledTexture(assets.pbr[name].map, rx, ry);
  const disposables: Array<{ dispose(): void }> = [];
  const mat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };
  const textures: THREE.Texture[] = [];
  const t = (name: Parameters<typeof tex>[0]) => {
    const x = tex(name);
    textures.push(x);
    return x;
  };
  const asphalt = mat(new THREE.MeshStandardMaterial({ map: t('asphalt'), color: 0xc6c6c0, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.65, side: THREE.DoubleSide }));
  const asphaltWorn = mat(new THREE.MeshStandardMaterial({ map: t('asphalt'), color: 0xd6d2c6, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.5, side: THREE.DoubleSide }));
  const paint = mat(new THREE.MeshStandardMaterial({ color: 0xe6e3d6, roughness: 0.72, metalness: 0.0, envMapIntensity: 0.25, side: THREE.DoubleSide }));
  const paintYellow = mat(new THREE.MeshStandardMaterial({ color: 0xd8b75c, roughness: 0.75, metalness: 0.0, side: THREE.DoubleSide }));
  const concrete = mat(new THREE.MeshStandardMaterial({ map: t('concrete'), color: 0xe2ded4, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.55, side: THREE.DoubleSide }));
  const sand = mat(new THREE.MeshStandardMaterial({ map: t('sand'), color: 0xfff2d8, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.65, side: THREE.DoubleSide }));
  const dirt = mat(new THREE.MeshStandardMaterial({ map: t('sand'), color: 0xfff0d0, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.65, side: THREE.DoubleSide }));
  const grass = mat(new THREE.MeshStandardMaterial({ map: t('grass'), color: 0xc2d09c, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.55, side: THREE.DoubleSide }));
  const water = mat(new THREE.MeshStandardMaterial({ color: 0x2c505b, roughness: 0.24, metalness: 0.12, envMapIntensity: 0.45, transparent: true, opacity: 0.95, side: THREE.DoubleSide }));
  const metal = mat(new THREE.MeshStandardMaterial({ color: 0xa9aeb2, roughness: 0.45, metalness: 0.7, envMapIntensity: 0.9, side: THREE.DoubleSide }));
  const postWhite = mat(new THREE.MeshStandardMaterial({ color: 0xe2e0d6, roughness: 0.7, metalness: 0.0, side: THREE.DoubleSide }));
  const postDark = mat(new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.7, metalness: 0.2 }));
  const wallWood = mat(new THREE.MeshStandardMaterial({ map: t('plaster'), color: 0x8a7a5c, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide }));
  const fieldColors = [0xc2cc92, 0xd0ca8c, 0xb4c48a, 0xd8c996, 0xc9b382, 0xaec090];
  const fields = fieldColors.map((c) =>
    mat(
      new THREE.MeshStandardMaterial({
        map: t(c === 0xa3906a ? 'sand' : 'grass'),
        color: c,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: 0.5,
        side: THREE.DoubleSide,
      }),
    ),
  );
  return {
    asphalt,
    asphaltWorn,
    paint,
    paintYellow,
    concrete,
    sand,
    dirt,
    grass,
    water,
    metal,
    postWhite,
    postDark,
    wallWood,
    fields,
    dispose() {
      for (const d of disposables) d.dispose();
      for (const tx of textures) tx.dispose();
    },
  };
}
