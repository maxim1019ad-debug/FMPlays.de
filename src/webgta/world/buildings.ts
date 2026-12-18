import { mulberry32 } from '../gfx/noise';
import { LANDMARKS, type BuildingSpec, type DistrictId } from './cityPlan';
import { GeoBuilder } from './geo';
import type { FacadeMaterialKey, SignKey } from './materials';

/**
 * Erzeugt realistische, mehrteilige Gebäude mit echten PBR-Fassaden (ambientCG):
 * Sockel, Ladenfront, Fassadenkörper, Dachrand, Dachaufbauten (Lüftungen, Wassertanks,
 * Antennen, Werbetafeln, Neon) sowie markante Wahrzeichen (Riesenrad, Hafenkran, Turmkran).
 * Die Kollisionsboxen bleiben unverändert beim BuildingSpec (x, z, w, d, h).
 */

export type BuildingBuilders = Record<FacadeMaterialKey, GeoBuilder> & {
  windowGlass: GeoBuilder;
  windowLit: GeoBuilder;
  neon: GeoBuilder;
  /** Warm beleuchtete Schaufenster im Erdgeschoss (eigenes Material mit Emissive). */
  shopWindow: GeoBuilder;
};

const SHOP_SIGNS: readonly { label: SignKey; color: string }[] = [
  { label: 'lumen', color: '#b48cff' },
  { label: 'pixel', color: '#4dff9a' },
  { label: 'kai7', color: '#ffbe3d' },
  { label: 'turbowash', color: '#35c8ff' },
  { label: 'orbit', color: '#ff5a6e' },
  { label: 'mondbar', color: '#ff4fd8' },
];

function pickShopSign(rng: () => number): SignKey {
  return SHOP_SIGNS[Math.floor(rng() * SHOP_SIGNS.length)]!.label;
}

export interface SignRequest {
  label: SignKey;
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
}

const NEON_COLORS = [0x35d7ff, 0xff3fa4, 0xffb347, 0x6dff8a, 0xa46bff, 0xff4a3d] as const;

function hashSeed(x: number, z: number, extra = 0): number {
  return (Math.round(x * 17.13) * 73856093) ^ (Math.round(z * 31.71) * 19349663) ^ (extra * 83492791 + 0x9e3779b9);
}

interface Local {
  c: number;
  s: number;
  cx: number;
  cz: number;
}

function localAt(cx: number, cz: number, yaw: number): Local {
  return { c: Math.cos(yaw), s: Math.sin(yaw), cx, cz };
}

function worldPoint(l: Local, lx: number, ly: number, lz: number): [number, number, number] {
  return [l.cx + lx * l.c + lz * l.s, ly, l.cz - lx * l.s + lz * l.c];
}

/** Quader mit 4 Fassadenflächen; UVs in Metern, um uOff/vOff versetzt (kein sichtbares Kachelraster). */
export function wallBox(
  b: GeoBuilder,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  tileW: number,
  tileH: number,
  uOff = 0,
  vOff = 0,
  color = 0xffffff,
): void {
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  const l = localAt(cx, cz, yaw);
  // cy ist die absolute Mittelhöhe in der Welt; worldPoint setzt nur lokale Höhen um.
  const p = (lx: number, ly: number, lz: number): [number, number, number] => worldPoint(l, lx, cy + ly, lz);
  const uvFor = (ly: number, u: number): [number, number] => [
    u / tileW + uOff,
    (cy + ly) / tileH + vOff,
  ];
  // -Z
  b.addQuadUV(
    p(-hx, -hy, -hz),
    p(hx, -hy, -hz),
    p(hx, hy, -hz),
    p(-hx, hy, -hz),
    color,
    uvFor(-hy, 0),
    uvFor(-hy, w),
    uvFor(hy, w),
    uvFor(hy, 0),
  );
  // +Z
  b.addQuadUV(
    p(hx, -hy, hz),
    p(-hx, -hy, hz),
    p(-hx, hy, hz),
    p(hx, hy, hz),
    color,
    uvFor(-hy, 0),
    uvFor(-hy, w),
    uvFor(hy, w),
    uvFor(hy, 0),
  );
  // +X
  b.addQuadUV(
    p(hx, -hy, hz),
    p(hx, -hy, -hz),
    p(hx, hy, -hz),
    p(hx, hy, hz),
    color,
    uvFor(-hy, 0),
    uvFor(-hy, d),
    uvFor(hy, d),
    uvFor(hy, 0),
  );
  // -X
  b.addQuadUV(
    p(-hx, -hy, -hz),
    p(-hx, -hy, hz),
    p(-hx, hy, hz),
    p(-hx, hy, -hz),
    color,
    uvFor(-hy, 0),
    uvFor(-hy, d),
    uvFor(hy, d),
    uvFor(hy, 0),
  );
}

/** Waagerechte Fläche (Dach) mit planaren UVs. */
function slabQuad(
  b: GeoBuilder,
  cx: number,
  y: number,
  cz: number,
  w: number,
  d: number,
  yaw: number,
  tile: number,
  color = 0xffffff,
): void {
  const hx = w / 2;
  const hz = d / 2;
  const l = localAt(cx, cz, yaw);
  const p = (lx: number, lz: number): [number, number, number] => worldPoint(l, lx, y, lz);
  const uv = (lx: number, lz: number): [number, number] => [lx / tile, lz / tile];
  b.addQuadUV(p(-hx, hz), p(hx, hz), p(hx, -hz), p(-hx, -hz), color, uv(-hx, hz), uv(hx, hz), uv(hx, -hz), uv(-hx, -hz));
}

/** Freistehender Balken zwischen zwei 3D-Punkten (Kran, Riesenrad, Streben). */
function addBeam(
  b: GeoBuilder,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  width: number,
  height: number,
  color: number,
  tile = 4,
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const fx = dx / len;
  const fy = dy / len;
  const fz = dz / len;
  // Senkrechte Achse: möglichst nach oben, sonst X.
  let ux = 0;
  let uy = 1;
  let uz = 0;
  if (Math.abs(fy) > 0.92) {
    ux = 1;
    uy = 0;
    uz = 0;
  }
  // right = f × up, realUp = right × f
  let rx = fy * uz - fz * uy;
  let ry = fz * ux - fx * uz;
  let rz = fx * uy - fy * ux;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl;
  ry /= rl;
  rz /= rl;
  const vx = ry * fz - rz * fy;
  const vy = rz * fx - rx * fz;
  const vz = rx * fy - ry * fx;
  const hw = width / 2;
  const hh = height / 2;
  const corners = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ] as const;
  const ring = (t: number): [number, number, number][] =>
    corners.map(([cw, ch]): [number, number, number] => [
      ax + fx * len * t + rx * cw + vx * ch,
      ay + fy * len * t + ry * cw + vy * ch,
      az + fz * len * t + rz * cw + vz * ch,
    ]);
  const r0 = ring(0);
  const r1 = ring(1);
  const uLen = len / tile;
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    b.addQuadUV(r0[i]!, r0[j]!, r1[j]!, r1[i]!, color, [0, 0], [1, 0], [1, uLen], [0, uLen]);
  }
  // Endkappen
  b.addQuadUV(r0[3]!, r0[2]!, r0[1]!, r0[0]!, color, [0, 0], [1, 0], [1, 1], [0, 1]);
  b.addQuadUV(r1[0]!, r1[1]!, r1[2]!, r1[3]!, color, [0, 0], [1, 0], [1, 1], [0, 1]);
}

type StyleKind = 'tower' | 'midrise' | 'house' | 'industrial' | 'chimney' | 'tank' | 'water-tower' | 'beach-house';

function kindFor(spec: BuildingSpec, district: DistrictId): StyleKind {
  const key = spec.key;
  if (key.startsWith('skyscraper')) return 'tower';
  if (key.startsWith('commercial')) return 'midrise';
  if (key.startsWith('house')) return district === 'beach' ? 'beach-house' : 'house';
  if (key === 'chimney') return 'chimney';
  if (key === 'tank') return 'tank';
  if (key === 'water-tower') return 'water-tower';
  if (key === 'container') return 'industrial';
  return 'industrial';
}

interface FacadeChoice {
  key: FacadeMaterialKey;
  tileW: number;
  tileH: number;
}

function pickFacade(kind: StyleKind, district: DistrictId, rng: () => number): FacadeChoice {
  if (kind === 'tower') {
    const roll = rng();
    if (roll < 0.45) return { key: 'glass', tileW: 13, tileH: 17 };
    if (roll < 0.75) return { key: 'office', tileW: 11, tileH: 15 };
    return { key: 'officeAlt', tileW: 11, tileH: 15 };
  }
  if (kind === 'midrise') {
    if (district === 'downtown' || district === 'neonstrip' || district === 'altstadt') {
      const roll = rng();
      if (district === 'altstadt' && roll < 0.35) return { key: 'brick', tileW: 8, tileH: 9 };
      if (roll < 0.4) return { key: 'office', tileW: 11, tileH: 15 };
      if (roll < 0.75) return { key: 'modern', tileW: 12, tileH: 15 };
      return { key: 'officeAlt', tileW: 11, tileH: 15 };
    }
    if (district === 'wohnpark') return rng() < 0.6 ? { key: 'residential', tileW: 12, tileH: 13 } : { key: 'modern', tileW: 12, tileH: 14 };
    if (district === 'industrial') return { key: 'office', tileW: 11, tileH: 15 };
    return rng() < 0.5 ? { key: 'modern', tileW: 12, tileH: 15 } : { key: 'residential', tileW: 12, tileH: 13 };
  }
  if (kind === 'beach-house') return rng() < 0.6 ? { key: 'modern', tileW: 12, tileH: 14 } : { key: 'residential', tileW: 12, tileH: 13 };
  if (kind === 'house') return { key: 'brick', tileW: 4.2, tileH: 4.2 };
  if (kind === 'industrial') return { key: 'steel', tileW: 6.5, tileH: 6.5 };
  return { key: 'concrete', tileW: 3.5, tileH: 3.5 };
}

function addShopfront(b: BuildingBuilders, spec: BuildingSpec, l: Local, baseY: number, district: DistrictId, rng: () => number, signs: SignRequest[]): void {
  const bandH = 4.2;
  // Sockel (leicht vorstehend) mit echtem Beton
  wallBox(
    b.concrete,
    spec.x,
    baseY + bandH / 2,
    spec.z,
    spec.w + 0.4,
    bandH,
    spec.d + 0.4,
    spec.yaw,
    3.2,
    3.2,
    rng(),
    rng(),
    0xa6a4a0,
  );
  // Schaufensterband (dunkles Glas) auf allen 4 Seiten, leicht vor dem Sockel
  const glassH = 2.7;
  const glassY = baseY + 1.65;
  wallBox(b.windowGlass, spec.x, glassY, spec.z, spec.w + 0.46, glassH, spec.d + 0.46, spec.yaw, 1, 1, 0, 0);
  // Dunkle Fensterrahmen (Sockel, Pfosten, Sturz) — gibt der Ladenfront echte Tiefe.
  wallBox(b.metal, spec.x, baseY + 0.28, spec.z, spec.w + 0.62, 0.4, spec.d + 0.62, spec.yaw, 2, 2, 0, 0, 0x2b2f35);
  wallBox(b.metal, spec.x, baseY + 3.16, spec.z, spec.w + 0.58, 0.24, spec.d + 0.58, spec.yaw, 2, 2, 0, 0, 0x23272d);
  const frames = Math.max(2, Math.round(spec.w / 3.2));
  for (let i = 0; i <= frames; i += 1) {
    const lateral = -spec.w / 2 + (i / frames) * spec.w;
    const pF = worldPoint(l, lateral, glassY, spec.d / 2 + 0.27);
    wallBox(b.metal, pF[0], pF[1], pF[2], 0.14, glassH, 0.1, spec.yaw, 1, 1, 0, 0, 0x1e2227);
    const pB = worldPoint(l, lateral, glassY, -spec.d / 2 - 0.27);
    wallBox(b.metal, pB[0], pB[1], pB[2], 0.14, glassH, 0.1, spec.yaw, 1, 1, 0, 0, 0x1e2227);
    const pE = worldPoint(l, spec.w / 2 + 0.27, glassY, lateral * (spec.d / Math.max(1, spec.w)));
    if (Math.abs(lateral) <= spec.d / 2) wallBox(b.metal, pE[0], pE[1], pE[2], 0.1, glassH, 0.14, spec.yaw, 1, 1, 0, 0, 0x1e2227);
  }
  // Warme Schaufenster auf der Straßenseite (+Z), teils dunkel
  const shopPanels = Math.max(2, Math.floor(spec.w / 3.4));
  const panelW = Math.min(3.0, spec.w / shopPanels - 0.5);
  for (let i = 0; i < shopPanels; i += 1) {
    const lateral = -spec.w / 2 + ((i + 0.5) / shopPanels) * spec.w;
    const p = worldPoint(l, lateral, glassY + 0.02, spec.d / 2 + 0.26);
    if (rng() < 0.7) {
      wallBox(b.shopWindow, p[0], p[1], p[2], panelW, 2.3, 0.06, spec.yaw, 1, 1, 0, 0, 0xffffff);
    } else {
      wallBox(b.windowGlass, p[0], p[1], p[2], panelW, 2.3, 0.06, spec.yaw, 1, 1, 0, 0);
    }
  }
  // Markise / Vordach mit farbigem Stoffstreifen
  slabQuad(b.concrete, spec.x, baseY + bandH + 0.12, spec.z, spec.w + 1.3, spec.d + 1.3, spec.yaw, 3.2, 0x707274);
  const awningColor = [0x8a2f2f, 0x2f5a7a, 0x3a6a4a, 0x8a6a2a][Math.floor(rng() * 4)]!;
  const awning = worldPoint(l, 0, baseY + bandH - 0.12, spec.d / 2 + 0.75);
  wallBox(b.concrete, awning[0], awning[1], awning[2], spec.w * 0.82, 0.12, 1.15, spec.yaw, 2, 2, 0, 0, awningColor);
  // Werbe-Neonstreifen über der Ladenfront (nur Innenstadt / Gewerbe)
  if (district === 'downtown' || rng() < 0.45) {
    const color = NEON_COLORS[Math.floor(rng() * NEON_COLORS.length)]!;
    wallBox(b.neon, spec.x, baseY + bandH + 0.26, spec.z, spec.w + 0.55, 0.16, spec.d + 0.55, spec.yaw, 1, 1, 0, 0, color);
  }
  // Beleuchtetes Neon-Namensschild über dem Eingang (fiktive Marke, mit Bloom)
  if (rng() < (district === 'downtown' ? 0.85 : 0.55)) {
    const label = pickShopSign(rng);
    const signW = Math.min(7.5, spec.w * 0.5);
    const p = worldPoint(l, (rng() - 0.5) * Math.max(0, spec.w - signW - 1), baseY + bandH + 0.95, spec.d / 2 + 0.34);
    signs.push({ label, x: p[0], y: p[1], z: p[2], yaw: spec.yaw, w: signW, h: signW * 0.3125 });
  }
}

function addRoofDetails(
  b: BuildingBuilders,
  spec: BuildingSpec,
  l: Local,
  topY: number,
  kind: StyleKind,
  rng: () => number,
  allowHeavy: boolean,
): void {
  const w = spec.w;
  const d = spec.d;
  // Dachplatte + Attika umlaufend
  slabQuad(b.concrete, spec.x, topY + 0.06, spec.z, w, d, spec.yaw, 3.2, 0x303336);
  const parapetH = 0.9;
  const parapetT = 0.35;
  const top = topY + parapetH / 2;
  wallBox(b.concrete, spec.x, top, spec.z, w, parapetH, parapetT, spec.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  const pN = worldPoint(l, 0, top, -d / 2 + parapetT / 2);
  const pS = worldPoint(l, 0, top, d / 2 - parapetT / 2);
  wallBox(b.concrete, pN[0], top, pN[2], w, parapetH, parapetT, spec.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  wallBox(b.concrete, pS[0], top, pS[2], w, parapetH, parapetT, spec.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  const pW = worldPoint(l, -w / 2 + parapetT / 2, top, 0);
  const pE = worldPoint(l, w / 2 - parapetT / 2, top, 0);
  wallBox(b.concrete, pW[0], top, pW[2], parapetT, parapetH, d, spec.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  wallBox(b.concrete, pE[0], top, pE[2], parapetT, parapetH, d, spec.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);

  // Technikzentrale (Aufbau)
  if (w > 9 && d > 9) {
    const pw = w * (0.28 + rng() * 0.14);
    const pd = d * (0.26 + rng() * 0.12);
    const ph = 2.4 + rng() * 1.8;
    const offX = (rng() - 0.5) * (w - pw - 2.4);
    const offZ = (rng() - 0.5) * (d - pd - 2.4);
    const p = worldPoint(l, offX, topY + ph / 2, offZ);
    wallBox(b.concrete, p[0], p[1], p[2], pw, ph, pd, spec.yaw, 3.2, 3.2, rng(), rng(), 0xbcbcba);
    slabQuad(b.metal, p[0], topY + ph + 0.08, p[2], pw + 0.3, pd + 0.3, spec.yaw, 3, 0x7d838a);
  }
  if (!allowHeavy) return;

  // Lüftungskästen
  const vents = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < vents; i += 1) {
    const vw = 1.4 + rng() * 1.8;
    const vh = 0.9 + rng() * 0.8;
    const vd = 1.2 + rng() * 1.4;
    const offX = (rng() - 0.5) * (w - vw - 1.6);
    const offZ = (rng() - 0.5) * (d - vd - 1.6);
    const p = worldPoint(l, offX, topY + 0.1 + vh / 2, offZ);
    wallBox(b.metal, p[0], p[1], p[2], vw, vh, vd, spec.yaw, 2.2, 2.2, rng(), rng(), 0x9aa0a8);
  }

  // Wassertank auf Ständern (Wohn-/Mittelhäuser)
  if ((kind === 'midrise' || kind === 'house' || kind === 'beach-house') && rng() < 0.5 && w > 8 && d > 8) {
    const offX = (rng() - 0.5) * (w - 4);
    const offZ = (rng() - 0.5) * (d - 4);
    const p = worldPoint(l, offX, topY + 2.6, offZ);
    const r = 1.1;
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      addBeam(b.metal, p[0] + sx * 0.85, topY, p[2] + sz * 0.85, p[0] + sx * 0.85, topY + 2.2, p[2] + sz * 0.85, 0.12, 0.12, 0x4a4f56, 2);
    }
    b.metal.addCylinder(p[0], topY + 2.2, p[2], r, r, 2.4, 8, 0x8a8f96, 2.4);
    b.neon.addCylinder(p[0], topY + 4.7, p[2], r * 0.95, 0.05, 0.6, 8, 0xff5a3a, 0);
  }

  // Gewächshaus / Dachgarten auf Dächern
  if ((kind === 'midrise' || kind === 'house' || kind === 'beach-house') && w > 10 && d > 10 && rng() < 0.34) {
    const gw = Math.min(6.5, w * 0.3);
    const gd = Math.min(4.5, d * 0.26);
    const gh = 2.2;
    const offX = (rng() - 0.5) * Math.max(1, w - gw - 3);
    const offZ = (rng() - 0.5) * Math.max(1, d - gd - 3);
    const base = worldPoint(l, offX, topY + 0.12, offZ);
    // Sockel + Rahmen
    wallBox(b.concrete, base[0], topY + 0.3, base[2], gw + 0.35, 0.6, gd + 0.35, spec.yaw, 2, 2, 0, 0, 0x5c5f62);
    wallBox(b.metal, base[0], topY + 0.6 + gh / 2, base[2], gw, gh, gd, spec.yaw, 1.4, 1.4, 0, 0, 0x3a4046);
    // Glasseiten etwas kleiner als Rahmen
    wallBox(b.windowGlass, base[0], topY + 0.6 + gh / 2, base[2], gw - 0.18, gh - 0.16, gd - 0.18, spec.yaw, 1, 1, 0, 0);
    // Pultdach aus Glas
    const ridgeH = 1.1;
    const hw = gw / 2 + 0.1;
    const hd = gd / 2 + 0.1;
    const y0 = topY + 0.6 + gh;
    const wp = (lx: number, ly: number, lz: number): [number, number, number] => worldPoint(l, offX + lx, ly, offZ + lz);
    b.windowGlass.addQuadUV(
      wp(-hw, y0, -hd), wp(hw, y0, -hd), wp(hw, y0 + ridgeH, 0), wp(-hw, y0 + ridgeH, 0),
      0xffffff, [0, 0], [1, 0], [1, 1], [0, 1],
    );
    b.windowGlass.addQuadUV(
      wp(hw, y0, hd), wp(-hw, y0, hd), wp(-hw, y0 + ridgeH, 0), wp(hw, y0 + ridgeH, 0),
      0xffffff, [0, 0], [1, 0], [1, 1], [0, 1],
    );
    // Dachfirst + Pfosten
    addBeam(b.metal, ...wp(-hw, y0 + ridgeH + 0.04, 0), ...wp(hw, y0 + ridgeH + 0.04, 0), 0.12, 0.12, 0x30353b, 1.5);
    // Warmes Pflanzenlicht im Gewächshaus
    wallBox(b.shopWindow, base[0], y0 - 0.35, base[2], gw * 0.7, 0.12, gd * 0.4, spec.yaw, 1, 1, 0, 0, 0x9cffb0);
  }

  // Funk-/Truthahnantenne mit Flugbefeuerung
  if (kind === 'tower' || kind === 'midrise') {
    const offX = (rng() - 0.5) * (w * 0.5);
    const offZ = (rng() - 0.5) * (d * 0.5);
    const p = worldPoint(l, offX, topY, offZ);
    if (rng() < 0.38) {
      // Gitter-Funkturm aus drei Beinen + Querstreben
      const h = kind === 'tower' ? 9 + rng() * 9 : 5 + rng() * 5;
      const spread = 0.75;
      for (const [sx, sz] of [[-1, -1], [1, -1], [0, 1]] as const) {
        addBeam(b.metal, p[0] + sx * spread, topY, p[2] + sz * spread, p[0] + sx * 0.14, topY + h, p[2] + sz * 0.14, 0.09, 0.09, 0x777d85, 2);
      }
      for (let y = 1.2; y < h; y += 1.5) {
        const k = 1 - (y / h) * 0.82;
        addBeam(b.metal, p[0] - spread * k, topY + y, p[2] - spread * k, p[0] + spread * k * 0.4, topY + y + 0.7, p[2] - spread * k, 0.05, 0.05, 0x8a9098, 1.5);
        addBeam(b.metal, p[0] + spread * k, topY + y, p[2] - spread * k, p[0] - spread * k * 0.4, topY + y + 0.7, p[2] + spread * k * 0.4, 0.05, 0.05, 0x8a9098, 1.5);
      }
      b.neon.addCylinder(p[0], topY + h, p[2], 0.24, 0.1, 0.38, 6, 0xff2a2a, 0);
    } else {
      const h = kind === 'tower' ? 6 + rng() * 8 : 3 + rng() * 4;
      b.metal.addCylinder(p[0], topY + 0.2, p[2], 0.16, 0.05, h, 6, 0x6a7078, 2);
      // Querstreben (Truthahn-Antenne)
      for (let i = 1; i <= 3; i += 1) {
        const yy = topY + 0.4 + (h * i) / 4;
        const len = 0.9 - i * 0.16;
        addBeam(b.metal, p[0] - len, yy, p[2], p[0] + len, yy, p[2], 0.05, 0.05, 0x7a8088, 1.2);
      }
      const blink = rng() < 0.4 ? 0xff2a2a : 0xff3b3b;
      b.neon.addCylinder(p[0], topY + 0.2 + h, p[2], 0.24, 0.1, 0.36, 6, blink, 0);
    }
  }

  // Lüftungsrohre auf kleinen Dächern
  if (kind === 'midrise' || kind === 'house' || kind === 'beach-house') {
    if (rng() < 0.55) {
      const vp = worldPoint(l, (rng() - 0.5) * w * 0.6, topY + 0.9, (rng() - 0.5) * d * 0.6);
      b.metal.addCylinder(vp[0], topY, vp[2], 0.28, 0.24, 1.1, 8, 0x8a9098, 2);
      addBeam(b.metal, vp[0], topY + 1.1, vp[2], vp[0] + 0.45, topY + 1.1, vp[2], 1, 1, 0x8a9098, 2);
      b.metal.addCylinder(vp[0] + 0.55, topY + 1.05, vp[2], 0.05, 0.3, 0.28, 8, 0x8a9098, 2);
    }
  }
}

/** Fassaden-Tiefe: Gesimsbänder, Eckpfeiler, Balkone und Klimageräte. */
function addFacadeDepth(
  b: BuildingBuilders,
  sp: BuildingSpec,
  l: Local,
  bodyBaseY: number,
  bodyH: number,
  _tileW: number,
  _tileH: number,
  rng: () => number,
  kind: 'tower' | 'midrise',
): void {
  // Horizontale Gesimsbänder alle 3-4 Etagen (leicht vorstehend)
  const floors = Math.max(1, Math.floor(bodyH / 3.4));
  const bandEvery = kind === 'tower' ? 3 : 2;
  for (let f = bandEvery; f < floors; f += bandEvery) {
    const y = bodyBaseY + f * 3.4;
    wallBox(b.concrete, sp.x, y, sp.z, sp.w + 0.24, 0.16, sp.d + 0.24, sp.yaw, 3.2, 3.2, rng(), rng(), 0x8f9294);
  }
  // Eckpfeiler (Pilaster) aus Beton
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = worldPoint(l, sx * (sp.w / 2 - 0.05), bodyBaseY + bodyH / 2, sz * (sp.d / 2 - 0.05));
      wallBox(b.concrete, p[0], p[1], p[2], 0.5, bodyH, 0.5, sp.yaw, 3.2, 3.2, rng(), rng(), 0x9a9c9e);
    }
  }
  // Balkone an der Straßenseite (+Z) für Wohn-/Nebengebäude
  if (kind === 'midrise' && sp.w > 9) {
    const balconyFloors = Math.min(floors - 1, 4);
    for (let f = 1; f <= balconyFloors; f += 1) {
      if (rng() < 0.5) continue;
      const y = bodyBaseY + f * 3.4 - 1.55;
      const bw = Math.min(4.4, sp.w * 0.36);
      const lateral = (rng() - 0.5) * Math.max(0, sp.w - bw - 1.4);
      const slab = worldPoint(l, lateral, y, sp.d / 2 + 0.62);
      wallBox(b.concrete, slab[0], slab[1], slab[2], bw, 0.16, 1.3, sp.yaw, 2, 2, 0, 0, 0x8a8c8e);
      // Geländer: Pfosten + Holm
      const railY = y + 1.0;
      for (const s of [-0.5, 0, 0.5]) {
        const rp = worldPoint(l, lateral + s * (bw - 0.3), railY, sp.d / 2 + 1.24);
        wallBox(b.metal, rp[0], rp[1], rp[2], 0.07, 1.05, 0.07, sp.yaw, 1, 1, 0, 0, 0x30353b);
      }
      const top = worldPoint(l, lateral, railY + 0.5, sp.d / 2 + 1.24);
      wallBox(b.metal, top[0], top[1], top[2], bw, 0.07, 0.07, sp.yaw, 1, 1, 0, 0, 0x30353b);
    }
  }
  // Klimageräte an der Fassade
  const acCount = kind === 'tower' ? 2 : 1;
  for (let i = 0; i < acCount; i += 1) {
    const y = bodyBaseY + (1 + Math.floor(rng() * Math.max(1, floors - 1))) * 3.4 + 1.0;
    const side = rng() < 0.5 ? 1 : -1;
    const lateral = (rng() - 0.5) * Math.max(0, sp.w - 3);
    const ac = worldPoint(l, lateral, y, side * (sp.d / 2 + 0.24));
    wallBox(b.metal, ac[0], ac[1], ac[2], 1.1, 0.72, 0.42, sp.yaw, 1.5, 1.5, 0, 0, 0x9aa0a6);
    const grille = worldPoint(l, lateral, y, side * (sp.d / 2 + 0.47));
    wallBox(b.metal, grille[0], grille[1], grille[2], 0.8, 0.48, 0.05, sp.yaw, 1, 1, 0, 0, 0x3a3f45);
  }
}

function addTower(sp: BuildingSpec, b: BuildingBuilders, baseY: number, district: DistrictId, rng: () => number, signs: SignRequest[]): void {
  const l = localAt(sp.x, sp.z, sp.yaw);
  const facade = pickFacade('tower', district, rng);
  const uOff = rng() * 4;
  const vOff = rng() * 4;
  const plinthH = 4.6;
  addShopfront(b, sp, l, baseY, district, rng, signs);
  const bodyH = Math.max(6, sp.h - plinthH - 3.2);
  wallBox(b[facade.key], sp.x, baseY + plinthH + bodyH / 2, sp.z, sp.w, bodyH, sp.d, sp.yaw, facade.tileW, facade.tileH, uOff, vOff);
  // Rücksprung-Krone
  const crownY = baseY + plinthH + bodyH;
  const crownH = 3.2;
  wallBox(b[facade.key], sp.x, crownY + crownH / 2, sp.z, sp.w - 2.2, crownH, sp.d - 2.2, sp.yaw, facade.tileW, facade.tileH, uOff + 0.37, vOff + 0.21);
  // Neon-Kranz unter der Krone (doppelt: kräftiger Rahmen + dünne Konturlinie)
  const neonColor = NEON_COLORS[Math.floor(rng() * NEON_COLORS.length)]!;
  const neonColor2 = NEON_COLORS[Math.floor(rng() * NEON_COLORS.length)]!;
  wallBox(b.neon, sp.x, crownY - 0.35, sp.z, sp.w + 0.24, 0.22, sp.d + 0.24, sp.yaw, 1, 1, 0, 0, neonColor);
  wallBox(b.neon, sp.x, crownY + crownH + 0.12, sp.z, sp.w - 2.0, 0.16, sp.d - 2.0, sp.yaw, 1, 1, 0, 0, neonColor2);
  if (sp.h > 60) {
    // Senkrechte Lichtstreifen an den Ecken (Skyline-Neon, nachts mit Bloom)
    const corners: Array<[number, number]> = [
      [sp.w / 2 + 0.14, sp.d / 2 + 0.14],
      [-sp.w / 2 - 0.14, sp.d / 2 + 0.14],
    ];
    if (sp.h > 90) corners.push([sp.w / 2 + 0.14, -sp.d / 2 - 0.14]);
    for (const [ox, oz] of corners) {
      const p = worldPoint(l, ox, baseY + plinthH + bodyH / 2, oz);
      wallBox(b.neon, p[0], p[1], p[2], 0.22, bodyH, 0.22, sp.yaw, 1, 1, 0, 0, neonColor);
    }
  }
  addFacadeDepth(b, sp, l, baseY + plinthH, bodyH, facade.tileW, facade.tileH, rng, 'tower');
  addRoofDetails(b, sp, l, crownY + crownH, 'tower', rng, true);
  // Antennen-/Aussichtsspitze auf hohen Türmen (Skyline-Silhouette)
  if (sp.h > 82) {
    const spireH = sp.h > 110 ? 18 : 12;
    b.metal.addCylinder(sp.x, crownY + crownH + 0.5, sp.z, 1.0, 0.2, spireH, 8, 0xb9bec5, 3);
    b.neon.addCylinder(sp.x, crownY + crownH + 0.5 + spireH + 0.4, sp.z, 0.28, 0.08, 1.0, 6, 0xff2a2a, 0);
  }
  // Baukran auf einigen hohen Türmen (Wahrzeichen)
  if (sp.h > 74 && rng() < 0.35) {
    addRooftopCrane(b, l, sp, crownY + crownH + 0.4, rng);
  }
  // Werbetafel / Namensschild
  if (sp.name) {
    const label = signForName(sp.name);
    if (label) {
      const billboardY = baseY + sp.h - 2.4;
      const p = worldPoint(l, 0, billboardY, sp.d / 2 + 0.35);
      addBillboard(b, signs, label, p[0], p[1], p[2], sp.yaw, Math.min(14, sp.w * 0.7), 3.2);
    }
  } else if (rng() < 0.55) {
    const label: SignKey = rng() < 0.6 ? 'neon-heights' : rng() < 0.5 ? 'grand-lagoon' : 'eisenkai';
    const billboardY = baseY + sp.h - 2.0;
    const p = worldPoint(l, 0, billboardY, sp.d / 2 + 0.35);
    addBillboard(b, signs, label, p[0], p[1], p[2], sp.yaw, Math.min(13, sp.w * 0.68), 2.8);
  }
}

function addMidrise(sp: BuildingSpec, b: BuildingBuilders, baseY: number, district: DistrictId, rng: () => number, signs: SignRequest[]): void {
  const l = localAt(sp.x, sp.z, sp.yaw);
  const facade = pickFacade('midrise', district, rng);
  const uOff = rng() * 4;
  const vOff = rng() * 4;
  const plinthH = Math.min(4.4, sp.h * 0.45);
  addShopfront(b, sp, l, baseY, district, rng, signs);
  const bodyH = Math.max(3, sp.h - plinthH);
  wallBox(b[facade.key], sp.x, baseY + plinthH + bodyH / 2, sp.z, sp.w, bodyH, sp.d, sp.yaw, facade.tileW, facade.tileH, uOff, vOff);
  addFacadeDepth(b, sp, l, baseY + plinthH, bodyH, facade.tileW, facade.tileH, rng, 'midrise');
  // Dachrand
  slabQuad(b.concrete, sp.x, baseY + sp.h + 0.04, sp.z, sp.w + 0.2, sp.d + 0.2, sp.yaw, 3.2, 0x303336);
  const parapetH = 0.8;
  const top = baseY + sp.h + parapetH / 2;
  wallBox(b.concrete, sp.x, top, sp.z, sp.w + 0.2, parapetH, 0.3, sp.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  const pN = worldPoint(l, 0, top, -sp.d / 2 + 0.15);
  const pS = worldPoint(l, 0, top, sp.d / 2 - 0.15);
  wallBox(b.concrete, pN[0], top, pN[2], sp.w + 0.2, parapetH, 0.3, sp.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  wallBox(b.concrete, pS[0], top, pS[2], sp.w + 0.2, parapetH, 0.3, sp.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  const pW = worldPoint(l, -sp.w / 2 + 0.15, top, 0);
  const pE = worldPoint(l, sp.w / 2 - 0.15, top, 0);
  wallBox(b.concrete, pW[0], top, pW[2], 0.3, parapetH, sp.d + 0.2, sp.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  wallBox(b.concrete, pE[0], top, pE[2], 0.3, parapetH, sp.d + 0.2, sp.yaw, 3.2, 3.2, rng(), rng(), 0x4a4d50);
  // Leuchtreklame an der Fassade
  if (district === 'downtown' || district === 'neonstrip' || rng() < 0.4) {
    const color = NEON_COLORS[Math.floor(rng() * NEON_COLORS.length)]!;
    const sideSign = rng() < 0.5;
    const p = worldPoint(l, sideSign ? sp.w / 2 + 0.22 : 0, baseY + sp.h * 0.62, sideSign ? 0 : sp.d / 2 + 0.22);
    wallBox(
      b.neon,
      p[0],
      p[1],
      p[2],
      sideSign ? 0.2 : Math.min(5, sp.w * 0.32),
      Math.min(4.5, sp.h * 0.26),
      sideSign ? Math.min(5, sp.d * 0.32) : 0.2,
      sp.yaw,
      1,
      1,
      0,
      0,
      color,
    );
  }
  if (sp.name) {
    const label = signForName(sp.name);
    if (label) {
      const p = worldPoint(l, 0, baseY + sp.h + 1.8, sp.d / 2 - 0.6);
      addBillboard(b, signs, label, p[0], p[1], p[2], sp.yaw, Math.min(14, sp.w * 0.75), 3.2);
      return;
    }
  }
  addRoofDetails(b, sp, l, baseY + sp.h, 'midrise', rng, true);
  if (rng() < (district === 'downtown' || district === 'neonstrip' ? 0.45 : 0.28)) {
    const label: SignKey =
      district === 'industrial'
        ? 'eisenkai'
        : district === 'beach'
          ? 'grand-lagoon'
          : district === 'altstadt'
            ? 'altstadt'
            : district === 'wohnpark'
              ? 'lindenpark'
              : district === 'neonstrip'
                ? 'neonstrip'
                : 'neon-heights';
    const p = worldPoint(l, 0, baseY + sp.h + 3.4, -sp.d / 2 + 1.2);
    addBillboard(b, signs, label, p[0], p[1], p[2], sp.yaw + Math.PI, Math.min(11, sp.w * 0.62), 2.6);
  }
}

function signForName(name: string): SignKey | null {
  if (name.includes('Medical')) return 'neon-medical';
  if (name.includes('Polizeiwache Altstadt')) return 'polizei-altstadt';
  if (name.includes('Revier') || name.includes('Polizei')) return 'polizei';
  if (name.includes('Grand Lagoon')) return 'grand-lagoon';
  if (name.includes('Krone & Kelle')) return 'restaurant';
  if (name.includes('Tankstelle')) return 'tankstelle';
  if (name.includes('Casino')) return 'casino';
  if (name.includes('Lichtspielhaus')) return 'kino';
  if (name.includes('Kontorhaus')) return 'altstadt';
  return null;
}

function addBillboard(b: BuildingBuilders, signs: SignRequest[], label: SignKey, x: number, y: number, z: number, yaw: number, w: number, h: number): void {
  const l = localAt(x, z, yaw);
  // Rahmen (dunkles Metall) + Stützen
  wallBox(b.metal, x, y, z, w + 0.3, h + 0.3, 0.16, yaw, 3, 3, 0, 0, 0x2b2f35);
  const back = worldPoint(l, 0, y - h / 2 - 0.8, -0.35);
  addBeam(b.metal, back[0], y - h / 2 - 1.6, back[2], back[0], y + h / 2 - 0.2, back[2], 0.14, 0.14, 0x30343a, 2);
  const front = worldPoint(l, 0, y, 0.12);
  signs.push({ label, x: front[0], y, z: front[2], yaw, w, h });
}

function addWindowQuad(
  b: GeoBuilder,
  sp: BuildingSpec,
  l: Local,
  side: 'n' | 's' | 'e' | 'w',
  lateral: number,
  y: number,
  ww: number,
  wh: number,
  color: number,
): void {
  let lx = 0;
  let lz = 0;
  let bw = 0;
  let bd = 0;
  if (side === 'n') {
    lx = lateral;
    lz = -sp.d / 2 - 0.03;
    bw = ww;
    bd = 0.08;
  } else if (side === 's') {
    lx = lateral;
    lz = sp.d / 2 + 0.03;
    bw = ww;
    bd = 0.08;
  } else if (side === 'e') {
    lx = sp.w / 2 + 0.03;
    lz = lateral;
    bw = 0.08;
    bd = ww;
  } else {
    lx = -sp.w / 2 - 0.03;
    lz = lateral;
    bw = 0.08;
    bd = ww;
  }
  const p = worldPoint(l, lx, y, lz);
  wallBox(b, p[0], p[1], p[2], bw, wh, bd, sp.yaw, 1, 1, 0, 0, color);
}

function addHouseWindows(b: BuildingBuilders, sp: BuildingSpec, l: Local, baseY: number, floors: number, rng: () => number): void {
  const cols = Math.max(1, Math.floor(sp.w / 3.4));
  for (let f = 0; f < floors; f += 1) {
    const y = baseY + 1.75 + f * 2.9;
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const span = side === 'n' || side === 's' ? sp.w : sp.d;
      const count = side === 'n' || side === 's' ? cols : Math.max(1, Math.floor(sp.d / 3.6));
      for (let i = 0; i < count; i += 1) {
        if (rng() < 0.25) continue;
        const lateral = -span / 2 + ((i + 0.5) / count) * span;
        const lit = rng() < 0.42;
        addWindowQuad(lit ? b.windowLit : b.windowGlass, sp, l, side, lateral, y, 1.15, 1.35, lit ? 0xffdca8 : 0xffffff);
      }
    }
  }
}

function addHouse(sp: BuildingSpec, b: BuildingBuilders, baseY: number, district: DistrictId, rng: () => number): void {
  const l = localAt(sp.x, sp.z, sp.yaw);
  const isBeach = district === 'beach';
  const facadeKey: FacadeMaterialKey = isBeach ? 'modern' : 'brick';
  const tile = isBeach ? 11 : 4.2;
  // Sockel
  wallBox(b.concrete, sp.x, baseY + 0.3, sp.z, sp.w + 0.12, 0.6, sp.d + 0.12, sp.yaw, 3, 3, rng(), rng(), 0xc8c4bc);
  const wallH = sp.h - 0.6;
  wallBox(b[facadeKey], sp.x, baseY + 0.6 + wallH / 2, sp.z, sp.w, wallH, sp.d, sp.yaw, tile, isBeach ? 13 : tile, rng() * 3, rng() * 3);
  addHouseWindows(b, sp, l, baseY, Math.max(1, Math.round(wallH / 2.9)), rng);
  // Haustür + kleiner Vorbau (Bungalow-Charakter)
  const door = worldPoint(l, 0, baseY + 1.15, sp.d / 2 + 0.06);
  wallBox(b.metal, door[0], door[1], door[2], 1.05, 2.2, 0.1, sp.yaw, 2, 2, 0, 0, 0x4a3524);
  const porch = worldPoint(l, 0, baseY + 0.12, sp.d / 2 + 0.95);
  wallBox(b.concrete, porch[0], porch[1], porch[2], 3.2, 0.16, 1.7, sp.yaw, 2, 2, 0, 0, 0xcfc8b8);
  for (const s of [-1.35, 1.35]) {
    const post = worldPoint(l, s, baseY + 1.35, sp.d / 2 + 1.65);
    wallBox(b.concrete, post[0], post[1], post[2], 0.16, 2.5, 0.16, sp.yaw, 2, 2, 0, 0, 0xe8e2d4);
  }
  const porchRoof = worldPoint(l, 0, baseY + 2.62, sp.d / 2 + 0.95);
  slabQuad(b.roof, porchRoof[0], porchRoof[1], porchRoof[2], 3.6, 1.9, sp.yaw, 3, 0x8a5a44);
  const roofBase = baseY + sp.h;
  if (isBeach) {
    // Flachdach mit Terrasse und Attika
    slabQuad(b.concrete, sp.x, roofBase + 0.08, sp.z, sp.w + 0.3, sp.d + 0.3, sp.yaw, 3.2, 0x5e6062);
    const top = roofBase + 0.55;
    wallBox(b.concrete, sp.x, top, sp.z, sp.w + 0.3, 0.8, 0.28, sp.yaw, 3, 3, 0, 0, 0x8a8880);
    const pN = worldPoint(l, 0, top, -sp.d / 2 + 0.14);
    const pS = worldPoint(l, 0, top, sp.d / 2 - 0.14);
    wallBox(b.concrete, pN[0], top, pN[2], sp.w + 0.3, 0.8, 0.28, sp.yaw, 3, 3, 0, 0, 0x8a8880);
    wallBox(b.concrete, pS[0], top, pS[2], sp.w + 0.3, 0.8, 0.28, sp.yaw, 3, 3, 0, 0, 0x8a8880);
    // Hotel-Balkon mit Glasgeländer zur Straße (+Z)
    const balY = baseY + Math.min(sp.h * 0.55, 6.2);
    const bal = worldPoint(l, 0, balY, sp.d / 2 + 0.75);
    wallBox(b.concrete, bal[0], bal[1], bal[2], sp.w * 0.72, 0.16, 1.4, sp.yaw, 2, 2, 0, 0, 0xd8d2c4);
    const rail = worldPoint(l, 0, balY + 0.62, sp.d / 2 + 1.42);
    wallBox(b.windowGlass, rail[0], rail[1], rail[2], sp.w * 0.72, 1.05, 0.07, sp.yaw, 1, 1, 0, 0);
    addRoofDetails(b, sp, l, roofBase, 'beach-house', rng, true);
    return;
  }
  // Solarpanel auf dem Dach (nur Wohnviertel, günstig)
  if (rng() < 0.45) {
    const sx = (rng() - 0.5) * sp.w * 0.4;
    const panel = worldPoint(l, sx, roofBase + Math.min(3.4, 1.8 + sp.d * 0.16) * 0.55 + 0.16, sp.d * 0.22);
    wallBox(b.metal, panel[0], panel[1], panel[2], 2.2, 0.08, 1.4, sp.yaw, 1, 1, 0, 0, 0x1c2a44);
  }
  // Satteldach mit Ziegeln (First entlang X)
  const ridgeH = Math.min(3.4, 1.8 + sp.d * 0.16);
  const overhang = 0.55;
  const hw = sp.w / 2 + overhang;
  const hd = sp.d / 2 + overhang;
  const lx = localAt(sp.x, sp.z, sp.yaw);
  const p = (x: number, y: number, z: number): [number, number, number] => worldPoint(lx, x, y, z);
  const eaveY = roofBase - 0.05;
  const topY = roofBase + ridgeH;
  const tileSize = 3.2;
  const roofUV = (x: number, z: number, slope: number): [number, number] => [x / tileSize, (slope + z) / tileSize];
  // Süd- und Nordhang (+Z / -Z)
  const slopeLen = Math.hypot(hd, ridgeH);
  b.roof.addQuadUV(
    p(-hw, eaveY, hd),
    p(hw, eaveY, hd),
    p(hw, topY, 0),
    p(-hw, topY, 0),
    0xffffff,
    roofUV(-hw, 0, 0),
    roofUV(hw, 0, 0),
    roofUV(hw, 0, slopeLen),
    roofUV(-hw, 0, slopeLen),
  );
  b.roof.addQuadUV(
    p(hw, eaveY, -hd),
    p(-hw, eaveY, -hd),
    p(-hw, topY, 0),
    p(hw, topY, 0),
    0xffffff,
    roofUV(hw, 0, 0),
    roofUV(-hw, 0, 0),
    roofUV(-hw, 0, slopeLen),
    roofUV(hw, 0, slopeLen),
  );
  // Giebeldreiecke
  const gableColor = 0xc4b6a4;
  const gw = sp.w / 2;
  const gz = sp.d / 2;
  const gy = roofBase + ridgeH * gz / hd;
  b.brick.addTriangle(p(gw, roofBase, gz), p(gw, gy, 0), p(gw, roofBase, -gz), gableColor, 3);
  b.brick.addTriangle(p(-gw, roofBase, -gz), p(-gw, gy, 0), p(-gw, roofBase, gz), gableColor, 3);
  // Schornstein
  if (rng() < 0.8) {
    const offX = (rng() - 0.5) * sp.w * 0.5;
    const cp = worldPoint(lx, offX, roofBase + ridgeH * 0.75, -0.6);
    wallBox(b.brick, cp[0], cp[1], cp[2], 0.8, 2.6, 0.8, sp.yaw, 2, 2, rng(), rng(), 0xb08a74);
    const cap = worldPoint(lx, offX, roofBase + ridgeH * 0.75 + 1.36, -0.6);
    wallBox(b.concrete, cap[0], cap[1], cap[2], 1.0, 0.16, 1.0, sp.yaw, 2, 2, 0, 0, 0x8a8a88);
  }
}

function addIndustrial(sp: BuildingSpec, b: BuildingBuilders, baseY: number, district: DistrictId, rng: () => number): void {
  const l = localAt(sp.x, sp.z, sp.yaw);
  const plinthH = Math.min(2.4, sp.h * 0.28);
  wallBox(b.concrete, sp.x, baseY + plinthH / 2, sp.z, sp.w + 0.2, plinthH, sp.d + 0.2, sp.yaw, 3.2, 3.2, rng(), rng(), 0xc2c0bc);
  const bodyH = Math.max(3, sp.h - plinthH);
  wallBox(b.steel, sp.x, baseY + plinthH + bodyH / 2, sp.z, sp.w, bodyH, sp.d, sp.yaw, 6.5, 6.5, rng() * 3, rng() * 3);
  // Flachdach mit Lichtkuppeln
  const roofY = baseY + sp.h;
  slabQuad(b.roof, sp.x, roofY + 0.05, sp.z, sp.w + 0.4, sp.d + 0.4, sp.yaw, 4, 0x9a9da2);
  const skyCount = Math.max(1, Math.floor(sp.w / 9));
  for (let i = 0; i < skyCount; i += 1) {
    const lateral = -sp.w / 2 + ((i + 0.5) / skyCount) * sp.w;
    const p = worldPoint(l, lateral, roofY + 0.28, 0);
    wallBox(b.windowGlass, p[0], p[1], p[2], Math.min(4, sp.w / skyCount - 2), 0.4, Math.min(3.2, sp.d * 0.35), sp.yaw, 1, 1, 0, 0);
    if (rng() < 0.5) {
      const q = worldPoint(l, lateral, roofY + 0.5, 0);
      wallBox(b.windowLit, q[0], q[1], q[2], Math.min(2.2, sp.w / skyCount - 3), 0.05, Math.min(2, sp.d * 0.2), sp.yaw, 1, 1, 0, 0, 0xffe6c0);
    }
  }
  // Rolltore an der Südseite
  const doors = Math.max(1, Math.floor(sp.w / 10));
  for (let i = 0; i < doors; i += 1) {
    const lateral = -sp.w / 2 + ((i + 0.5) / doors) * sp.w;
    const p = worldPoint(l, lateral, baseY + 2.6, sp.d / 2 + 0.06);
    wallBox(b.metal, p[0], p[1], p[2], Math.min(5.2, sp.w / doors - 2), 4.2, 0.12, sp.yaw, 2.5, 2.5, rng(), rng(), 0x6c737b);
  }
  // Lüftungskamine auf dem Dach
  const stacks = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < stacks; i += 1) {
    const offX = (rng() - 0.5) * (sp.w - 3);
    const offZ = (rng() - 0.5) * (sp.d - 3);
    const p = worldPoint(l, offX, roofY + 0.1, offZ);
    const h = 1.2 + rng() * 1.8;
    b.metal.addCylinder(p[0], p[1], p[2], 0.45, 0.3, h, 8, 0x8a9098, 2);
  }
  // Kühlturm / Tank neben der Halle
  if (sp.w > 14 && rng() < 0.5) {
    const p = worldPoint(l, sp.w / 2 + 1.6, baseY + 0.1, -sp.d / 4);
    b.metal.addCylinder(p[0], p[1], p[2], 1.5, 1.3, 3.4, 10, 0x9aa0a6, 3);
  }
  // Firmenschild in Industrie
  if (rng() < 0.3) {
    const p = worldPoint(l, 0, baseY + sp.h - 2.2, sp.d / 2 + 0.3);
    wallBox(b.neon, p[0], p[1], p[2], Math.min(9, sp.w * 0.5), 0.9, 0.18, sp.yaw, 1, 1, 0, 0, 0xff8a3d);
  }
  // Rohrleitungen an der Seitenwand (Industrie-Look)
  const pipeY = baseY + Math.min(3.2, sp.h * 0.45);
  const pipeA = worldPoint(l, sp.w / 2 + 0.35, pipeY, 0);
  b.metal.addCylinder(pipeA[0], baseY, pipeA[2], 0.22, 0.22, sp.h * 0.72, 6, 0x8a8f96, 2);
  const pipeB = worldPoint(l, sp.w / 2 + 0.35, pipeY, sp.d * 0.3);
  b.metal.addCylinder(pipeB[0], baseY, pipeB[2], 0.16, 0.16, sp.h * 0.55, 6, 0xb06a3a, 2);
  const pipeC = worldPoint(l, 0, pipeY, sp.d / 2 + 0.3);
  wallBox(b.metal, pipeC[0], pipeC[1], pipeC[2], sp.w * 0.7, 0.24, 0.24, sp.yaw, 2, 2, 0, 0, 0x8a8f96);
  void district;
}

function addChimney(sp: BuildingSpec, b: BuildingBuilders, baseY: number, rng: () => number): void {
  const r = Math.max(0.9, Math.min(sp.w, sp.d) * 0.2);
  b.concrete.addCylinder(sp.x, baseY, sp.z, r * 1.25, r * 0.62, sp.h, 12, 0xb8b6b0, 3.5);
  // Metallringe
  for (let i = 1; i <= 3; i += 1) {
    const y = baseY + (sp.h * i) / 4;
    const rr = r * (1.25 - 0.63 * (i / 4)) + 0.08;
    b.metal.addCylinder(sp.x, y - 0.16, sp.z, rr, rr, 0.32, 12, 0x525860, 2);
  }
  b.neon.addCylinder(sp.x, baseY + sp.h, sp.z, r * 0.7, 0.12, 0.6, 8, 0xff3020, 0);
  void rng;
}

function addTank(sp: BuildingSpec, b: BuildingBuilders, baseY: number, rng: () => number): void {
  const r = Math.max(1.4, Math.min(sp.w, sp.d) * 0.4);
  wallBox(b.concrete, sp.x, baseY + 0.5, sp.z, r * 2.4, 1.0, r * 2.4, sp.yaw, 3, 3, rng(), rng(), 0xbfbdb8);
  b.metal.addCylinder(sp.x, baseY + 1.0, sp.z, r, r, sp.h - 1.4, 14, 0x9aa1a8, 3.5);
  b.metal.addCylinder(sp.x, baseY + sp.h - 0.4, sp.z, r * 1.04, 0.2, 0.8, 14, 0x7c838a, 3);
  b.neon.addCylinder(sp.x, baseY + sp.h + 0.4, sp.z, 0.16, 0.16, 0.3, 6, 0xffa040, 0);
}

function addWaterTower(sp: BuildingSpec, b: BuildingBuilders, baseY: number, rng: () => number): void {
  const r = Math.max(1.6, Math.min(sp.w, sp.d) * 0.34);
  const legH = sp.h * 0.52;
  const tankH = sp.h * 0.26;
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const lx = sx * r * 0.78;
    const lz = sz * r * 0.78;
    addBeam(b.metal, sp.x + lx, baseY, sp.z + lz, sp.x + lx * 0.6, baseY + legH, sp.z + lz * 0.6, 0.28, 0.28, 0x5c626a, 2.5);
  }
  // Kreuzstreben
  addBeam(b.metal, sp.x - r * 0.78, baseY + legH * 0.45, sp.z - r * 0.78, sp.x + r * 0.5, baseY + legH * 0.9, sp.z + r * 0.5, 0.14, 0.14, 0x5c626a, 2.5);
  addBeam(b.metal, sp.x + r * 0.78, baseY + legH * 0.45, sp.z - r * 0.78, sp.x - r * 0.5, baseY + legH * 0.9, sp.z + r * 0.5, 0.14, 0.14, 0x5c626a, 2.5);
  b.metal.addCylinder(sp.x, baseY + legH, sp.z, r, r, tankH, 14, 0xa7adb3, 3);
  b.metal.addCylinder(sp.x, baseY + legH + tankH, sp.z, r * 1.06, 0.25, sp.h * 0.16, 14, 0x7c838a, 3);
  b.neon.addCylinder(sp.x, baseY + sp.h + 0.05, sp.z, 0.14, 0.14, 0.28, 6, 0xff5040, 0);
  void rng;
}

function addRooftopCrane(b: BuildingBuilders, l: Local, sp: BuildingSpec, roofY: number, rng: () => number): void {
  const offX = sp.w * 0.22 * (rng() < 0.5 ? -1 : 1);
  const p = worldPoint(l, offX, roofY, 0);
  const mastH = 9 + rng() * 4;
  // Gittermast (2 Pfosten + Streben)
  for (const s of [-0.4, 0.4]) {
    addBeam(b.metal, p[0] + s, roofY, p[2], p[0] + s, roofY + mastH, p[2], 0.16, 0.16, 0xffb21f, 2.5);
  }
  for (let y = 1.2; y < mastH; y += 1.6) {
    addBeam(b.metal, p[0] - 0.4, roofY + y, p[2], p[0] + 0.4, roofY + y + 0.8, p[2], 0.09, 0.09, 0xffb21f, 2);
  }
  const topY = roofY + mastH;
  // Ausleger (Jib) + Gegenausleger
  const jib = 13 + rng() * 5;
  addBeam(b.metal, p[0], topY, p[2], p[0] + jib, topY + 0.4, p[2], 0.22, 0.34, 0xffb21f, 2.5);
  addBeam(b.metal, p[0], topY, p[2], p[0] - 5, topY + 0.1, p[2], 0.22, 0.3, 0xffb21f, 2.5);
  // Gegengewicht
  const cw = p[0] - 4.6;
  wallBox(b.concrete, cw, topY - 0.15, p[2], 1.4, 1.1, 0.9, 0, 2, 2, 0, 0, 0x9c9c98);
  // Turmspitze + Haken
  addBeam(b.metal, p[0], topY, p[2], p[0], topY + 2.6, p[2], 0.12, 0.12, 0xffb21f, 2);
  addBeam(b.metal, p[0] + jib - 1.6, topY + 0.2, p[2], p[0] + jib - 1.6, topY - 4.2, p[2], 0.06, 0.06, 0x2f343a, 1);
  wallBox(b.neon, p[0], topY + 2.75, p[2], 0.26, 0.26, 0.26, 0, 1, 1, 0, 0, 0xff2a2a);
}

/* ------------------------------------------------------------------ Markante Wahrzeichen */

export function addLandmarks(cx: number, cz: number, b: BuildingBuilders, signs?: SignRequest[]): void {
  // Riesenrad am Strand (Lagunenbucht), sichtbar von der Promenade.
  if (cx === 7 && cz === 9) addFerrisWheel(b, 430, 672, 0.0);
  // Beleuchtetes Stadtschild "NEON BAY" an der Einfallstrasse (Nordring, Blick in die Stadt).
  if (cx === 5 && cz === 1) addCityGatewaySign(b, signs);
  // Weitere Wahrzeichen aus dem Stadtplan (Kräne, Leuchtturm, Rettungstürme).
  for (const lm of LANDMARKS) {
    const lcx = Math.floor((lm.x + 800) / 160);
    const lcz = Math.floor((lm.z + 800) / 160);
    if (lcx !== cx || lcz !== cz) continue;
    if (lm.kind === 'crane') addHarborCrane(b, lm.x, lm.z, lm.yaw);
    else if (lm.kind === 'lighthouse') addLighthouse(b, lm.x, lm.z, 0.05);
    else if (lm.kind === 'observation') addObservationTower(b, lm.x, lm.z, 0.16);
    else if (lm.kind === 'stadium') addStadium(b, lm.x, lm.z, 0.16);
    else if (lm.kind === 'ferris') addFerrisWheel(b, lm.x, lm.z, 0.16);
    else addLifeguardTower(b, lm.x, lm.z, 0.05);
  }
}

/** Kronenturm: hoher Aussichtsturm mit verglastem Korb, Neonring und Antenne (Altstadt). */
function addObservationTower(b: BuildingBuilders, x: number, z: number, baseY: number): void {
  b.concrete.addCylinder(x, baseY, z, 4.2, 3.4, 1.4, 14, 0xb8b0a2, 3);
  b.concrete.addCylinder(x, baseY + 1.4, z, 2.6, 2.0, 28, 14, 0xd8d2c6, 3);
  // Drei Stützstreben
  for (let i = 0; i < 3; i += 1) {
    const a = (i * Math.PI * 2) / 3;
    addBeam(b.metal, x + Math.cos(a) * 3.4, baseY, z + Math.sin(a) * 3.4, x + Math.cos(a) * 1.3, baseY + 13, z + Math.sin(a) * 1.3, 0.32, 0.32, 0x4a5058, 2);
  }
  // Aussichtskorb (Glas + Metallring + Neon)
  b.metal.addCylinder(x, baseY + 29.4, z, 4.8, 4.8, 0.5, 16, 0x2f343a, 2);
  b.windowGlass.addCylinder(x, baseY + 31.2, z, 4.3, 4.3, 3.0, 16, 0x35d7ff, 1);
  b.metal.addCylinder(x, baseY + 33.0, z, 5.0, 3.6, 0.6, 16, 0x3a4048, 2);
  b.neon.addCylinder(x, baseY + 34.1, z, 4.5, 4.5, 0.45, 16, 0xffc76b, 0);
  b.neon.addCylinder(x, baseY + 12.0, z, 2.9, 2.9, 0.3, 14, 0xffc76b, 0);
  // Antenne mit Flugbefeuerung
  b.metal.addCylinder(x, baseY + 34.4, z, 0.32, 0.12, 11, 6, 0x8a9098, 2);
  b.neon.addCylinder(x, baseY + 45.6, z, 0.5, 0.5, 0.6, 8, 0xff2a2a, 0);
}

/** Lindenstadion: Rasen, Tribünen, Dächer, Flutlicht und Tore (Lindenpark). */
function addStadium(b: BuildingBuilders, x: number, z: number, baseY: number): void {
  wallBox(b.concrete, x, baseY + 0.08, z, 54, 0.16, 42, 0, 3, 3, 0, 0, 0x3f7a45);
  // Spielfeldlinien
  for (const off of [-20, 20]) wallBox(b.concrete, x, baseY + 0.17, z + off, 52, 0.02, 0.16, 0, 1, 1, 0, 0, 0xf2f4f6);
  wallBox(b.concrete, x, baseY + 0.17, z, 0.16, 0.02, 40, 0, 1, 1, 0, 0, 0xf2f4f6);
  // Tribünen ringsum
  wallBox(b.concrete, x, baseY + 2.6, z - 24, 58, 5.2, 6, 0, 3, 3, 0, 0, 0xc8c4bc);
  wallBox(b.concrete, x, baseY + 2.6, z + 24, 58, 5.2, 6, 0, 3, 3, 0, 0, 0xc8c4bc);
  wallBox(b.concrete, x - 25, baseY + 2.6, z, 6, 5.2, 42, 0, 3, 3, 0, 0, 0xc8c4bc);
  wallBox(b.concrete, x + 25, baseY + 2.6, z, 6, 5.2, 42, 0, 3, 3, 0, 0, 0xc8c4bc);
  // Dächer
  wallBox(b.roof, x, baseY + 5.6, z - 24, 61, 0.5, 7.5, 0, 3, 3, 0, 0, 0x2f6f8a);
  wallBox(b.roof, x, baseY + 5.6, z + 24, 61, 0.5, 7.5, 0, 3, 3, 0, 0, 0x2f6f8a);
  wallBox(b.roof, x - 25, baseY + 5.6, z, 7.5, 0.5, 43, 0, 3, 3, 0, 0, 0x2f6f8a);
  wallBox(b.roof, x + 25, baseY + 5.6, z, 7.5, 0.5, 43, 0, 3, 3, 0, 0, 0x2f6f8a);
  // LED-Banden
  wallBox(b.neon, x, baseY + 4.2, z - 20.92, 54, 0.32, 0.12, 0, 1, 1, 0, 0, 0x8fd8ff);
  wallBox(b.neon, x, baseY + 4.2, z + 20.92, 54, 0.32, 0.12, 0, 1, 1, 0, 0, 0x8fd8ff);
  // Flutlichttürme
  for (const sx of [-28, 28]) {
    for (const sz of [-26, 26]) {
      addBeam(b.metal, x + sx, baseY, z + sz, x + sx, baseY + 18, z + sz, 0.5, 0.5, 0x3a4048, 2);
      wallBox(b.neon, x + sx, baseY + 18.3, z + sz, 3.2, 1.4, 0.5, 0, 1, 1, 0, 0, 0xfff2c8);
    }
  }
  // Tore
  wallBox(b.metal, x - 27.2, baseY + 2.2, z, 0.3, 2.6, 7.4, 0, 2, 2, 0, 0, 0xf2f4f6);
  wallBox(b.metal, x + 27.2, baseY + 2.2, z, 0.3, 2.6, 7.4, 0, 2, 2, 0, 0, 0xf2f4f6);
}

/** Leuchtturm am Strand (weiß-rot gestreift, Laterne mit Neonlicht). */
function addLighthouse(b: BuildingBuilders, x: number, z: number, baseY: number): void {
  // Sockel
  b.concrete.addCylinder(x, baseY, z, 3.1, 2.7, 1.2, 12, 0xb8b4aa, 3);
  // Turm in drei Abschnitten (weiß / rot / weiß)
  const sections: Array<[number, number, number, number]> = [
    [2.4, 2.0, 6.5, 0xf2f0ea],
    [2.0, 1.7, 5.5, 0xc93a32],
    [1.7, 1.45, 5.5, 0xf2f0ea],
  ];
  let y = baseY + 1.2;
  for (const [rb, rt, h, color] of sections) {
    b.concrete.addCylinder(x, y, z, rb, rt, h, 12, color, 3);
    y += h;
  }
  // Galerie + Laternenraum
  b.metal.addCylinder(x, y, z, 2.2, 2.2, 0.35, 12, 0x2f343a, 2);
  b.metal.addCylinder(x, y + 0.35, z, 1.35, 1.35, 0.9, 10, 0x1d2228, 2);
  b.neon.addCylinder(x, y + 1.25, z, 1.5, 1.5, 1.1, 10, 0xfff0b0, 0);
  b.metal.addCylinder(x, y + 2.35, z, 1.7, 0.25, 1.5, 10, 0xb03a32, 2);
  b.neon.addCylinder(x, y + 3.85, z, 0.2, 0.08, 0.8, 6, 0xff2a2a, 0);
}

/** Rettungsturm am Strand (Holzplattform, Kabine, Rampe, Flagge). */
function addLifeguardTower(b: BuildingBuilders, x: number, z: number, baseY: number): void {
  const wood = 0xb98a54;
  const woodDark = 0x8a6238;
  const deckY = baseY + 2.3;
  for (const [sx, sz] of [
    [-1.3, -1.3],
    [1.3, -1.3],
    [1.3, 1.3],
    [-1.3, 1.3],
  ] as const) {
    addBeam(b.concrete, x + sx, baseY, z + sz, x + sx * 0.85, deckY, z + sz * 0.85, 0.2, 0.2, woodDark, 2);
  }
  // Plattform + Geländer
  wallBox(b.concrete, x, deckY + 0.08, z, 3.6, 0.16, 3.6, 0, 2, 2, 0, 0, wood);
  for (const side of [-1, 1]) {
    wallBox(b.concrete, x, deckY + 0.55, z + side * 1.72, 3.6, 0.08, 0.08, 0, 2, 2, 0, 0, woodDark);
    wallBox(b.concrete, x + side * 1.72, deckY + 0.55, z, 0.08, 0.08, 3.6, 0, 2, 2, 0, 0, woodDark);
  }
  // Kabine
  wallBox(b.concrete, x, deckY + 1.25, z - 0.2, 2.4, 2.1, 2.2, 0, 2, 2, 0, 0, 0xf0e6d2);
  slabQuad(b.roof, x, deckY + 2.42, z - 0.2, 2.9, 2.7, 0, 2, 0xc93a32);
  wallBox(b.windowGlass, x, deckY + 1.45, z + 0.92, 1.5, 0.9, 0.08, 0, 1, 1, 0, 0);
  // Rampe zum Strand
  addBeam(b.concrete, x, baseY + 0.1, z + 3.4, x, deckY, z + 1.8, 1.2, 0.12, wood, 2);
  // Flagge
  addBeam(b.metal, x + 1.5, deckY, z - 1.5, x + 1.5, deckY + 3.2, z - 1.5, 0.08, 0.08, 0xd8dde2, 1);
  wallBox(b.neon, x + 1.95, deckY + 2.85, z - 1.5, 0.9, 0.55, 0.05, 0, 1, 1, 0, 0, 0xffd23f);
}

/** Große Schildbrücke über der Einfallstrasse: Stahlportal + Leuchtschild "NEON BAY". */
function addCityGatewaySign(b: BuildingBuilders, signs?: SignRequest[]): void {
  const x = 0;
  const z = -572;
  const baseY = 0.04;
  const signW = 17;
  const signH = 5.3;
  const signY = 12.6;
  // Zwei Stahlpfeiler rechts und links der Fahrbahn
  for (const sx of [-1, 1]) {
    wallBox(b.concrete, x + sx * 13.5, baseY + 0.5, z, 1.4, 1.0, 1.4, 0, 2, 2, 0, 0, 0x8a8f96);
    addBeam(b.metal, x + sx * 13.5, baseY, z, x + sx * 13.5, signY + signH / 2 + 0.8, z, 0.55, 0.55, 0x2c3238, 2.5);
    addBeam(b.metal, x + sx * 13.5, signY - signH / 2 - 0.4, z, x + sx * 8.5, signY - signH / 2 - 0.4, z, 0.3, 0.3, 0x2c3238, 2);
    addBeam(b.metal, x + sx * 13.5, signY + signH / 2 + 0.4, z, x + sx * 8.5, signY + signH / 2 + 0.4, z, 0.3, 0.3, 0x2c3238, 2);
  }
  // Rückwand + Neonrahmen (pink/cyan), Schild selbst kommt in den Sign-Atlas.
  wallBox(b.concrete, x, signY, z - 0.18, signW + 0.8, signH + 0.8, 0.35, 0, 2, 2, 0, 0, 0x14171c);
  wallBox(b.neon, x, signY + signH / 2 + 0.36, z + 0.04, signW + 0.5, 0.16, 0.12, 0, 1, 1, 0, 0, 0xff4fd8);
  wallBox(b.neon, x, signY - signH / 2 - 0.36, z + 0.04, signW + 0.5, 0.16, 0.12, 0, 1, 1, 0, 0, 0x35d7ff);
  wallBox(b.neon, x - signW / 2 - 0.34, signY, z + 0.04, 0.16, signH + 0.5, 0.12, 0, 1, 1, 0, 0, 0xff4fd8);
  wallBox(b.neon, x + signW / 2 + 0.34, signY, z + 0.04, 0.16, signH + 0.5, 0.12, 0, 1, 1, 0, 0, 0x35d7ff);
  signs?.push({ label: 'neon-bay', x, y: signY, z: z + 0.06, yaw: 0, w: signW, h: signH });
}

function addFerrisWheel(b: BuildingBuilders, x: number, z: number, baseY: number): void {
  const R = 17;
  const hubY = 20.5;
  const segments = 28;
  // A-Fußgestelle
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBeam(b.metal, x + sx * 8.5, baseY, z + sz * 4.2, x, hubY, z, 0.55, 0.55, 0xd8dde2, 3);
    }
  }
  // Radfelge in der X-Y-Ebene (leicht schräg zur Promenade)
  let prev: [number, number, number] | null = null;
  for (let i = 0; i <= segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const p: [number, number, number] = [x + Math.cos(a) * R, hubY + Math.sin(a) * R, z];
    if (prev) {
      addBeam(b.metal, prev[0], prev[1], prev[2], p[0], p[1], p[2], 0.34, 0.5, 0xf2f4f6, 3);
      // Glühbirnen zwischen den Speichen
      if (i % 2 === 0) {
        const am = a - Math.PI / segments;
        const q: [number, number, number] = [x + Math.cos(am) * (R + 0.5), hubY + Math.sin(am) * (R + 0.5), z + 0.35];
        wallBox(b.neon, q[0], q[1], q[2], 0.42, 0.42, 0.42, 0, 1, 1, 0, 0, i % 4 === 0 ? 0xff4fa3 : 0x35d7ff);
      }
    }
    prev = p;
  }
  // Speichen + Gondeln
  const colors = [0xff5a5a, 0xffc24a, 0x4ad6ff, 0x7dff8a, 0xff7ad9, 0xffffff];
  for (let i = 0; i < segments; i += 2) {
    const a = (i / segments) * Math.PI * 2;
    const px = x + Math.cos(a) * R;
    const py = hubY + Math.sin(a) * R;
    addBeam(b.metal, x, hubY, z, px, py, z, 0.12, 0.12, 0xe6e9ec, 2);
    // Gondel hängt unterhalb des Aufhängers
    const gy = py - 1.5;
    const color = colors[(i / 2) % colors.length]!;
    wallBox(b.metal, px, gy, z, 1.9, 1.7, 2.1, 0, 1.6, 1.6, 0, 0, color);
    wallBox(b.neon, px, gy + 0.95, z, 1.7, 0.14, 1.9, 0, 1, 1, 0, 0, 0xfff0c0);
  }
  // Nabe
  b.metal.addCylinder(x, hubY - 0.6, z + 0.4, 1.5, 1.5, 1.2, 12, 0xb8bec6, 2);
  wallBox(b.neon, x, hubY, z + 1.05, 2.6, 0.3, 0.12, 0, 1, 1, 0, 0, 0xffd27a);
}

function addHarborCrane(b: BuildingBuilders, x: number, z: number, baseY: number): void {
  const col = 0xff8a3d;
  // Portalbeine
  for (const sx of [-4.5, 4.5]) {
    for (const sz of [-4, 4]) {
      addBeam(b.metal, x + sx, baseY, z + sz, x + sx * 0.75, 20, z + sz * 0.7, 0.7, 0.7, col, 3);
    }
  }
  // Querstreben
  addBeam(b.metal, x - 4.2, 16.5, z - 3.6, x + 4.2, 16.5, z - 3.6, 0.45, 0.45, col, 3);
  addBeam(b.metal, x - 4.2, 16.5, z + 3.6, x + 4.2, 16.5, z + 3.6, 0.45, 0.45, col, 3);
  // Kranplattform
  wallBox(b.metal, x, 20.4, z - 0.5, 11.5, 0.7, 9.0, 0, 3, 3, 0, 0, 0x5a6068);
  wallBox(b.metal, x, 23.2, z - 2.4, 6.4, 5.2, 4.2, 0, 3, 3, 1, 1, 0x7b828a);
  // Ausleger (Boom) über das Wasser (+Z) und Gegengewicht (−Z)
  addBeam(b.metal, x, 25.4, z - 2.5, x, 31.5, z + 30, 1.0, 1.0, col, 3);
  addBeam(b.metal, x, 26.2, z - 4.0, x, 24.2, z - 14, 0.85, 0.85, col, 3);
  wallBox(b.metal, x, 23.4, z - 12.8, 3.4, 1.5, 2.6, 0, 2, 2, 0, 0, 0x4a4f55);
  // Zugseile
  addBeam(b.metal, x, 32.4, z + 2, x, 31.2, z + 19, 0.09, 0.09, 0x2f343a, 2);
  addBeam(b.metal, x, 32.4, z + 2, x, 31.2, z + 29, 0.09, 0.09, 0x2f343a, 2);
  // Laufkatze + Greifer + Container
  addBeam(b.metal, x, 30.6, z + 16, x, 12.5, z + 16, 0.1, 0.1, 0x2f343a, 2);
  addBeam(b.metal, x, 30.6, z + 16.6, x, 12.5, z + 16.6, 0.1, 0.1, 0x2f343a, 2);
  wallBox(b.metal, x, 12.0, z + 16.3, 2.8, 0.7, 2.2, 0, 2, 2, 0, 0, 0x353a40);
  wallBox(b.metal, x, 10.2, z + 16.3, 6.04, 2.58, 2.44, 0, 2.4, 2.4, 0, 0, 0x2e6f8a);
  // Flugbefeuerung
  wallBox(b.neon, x, 31.9, z + 30, 0.5, 0.5, 0.5, 0, 1, 1, 0, 0, 0xff2a2a);
  wallBox(b.neon, x, 27.0, z - 2.4, 0.35, 0.35, 0.35, 0, 1, 1, 0, 0, 0xff2a2a);
}

/**
 * Hängt das beleuchtete Namensschild einer Wahrzeichen-Landmarke (z. B. „Neon Medical Center“)
 * an die Signal-Liste. Für Gebäude aus echten Modellen, die keine prozedurale Fassade haben.
 * Liefert true, wenn ein Schild gesetzt wurde.
 */
export function addBuildingNameSign(
  builders: BuildingBuilders,
  signs: SignRequest[],
  spec: BuildingSpec,
  baseY: number,
): boolean {
  if (!spec.name) return false;
  const label = signForName(spec.name);
  if (!label) return false;
  const l = localAt(spec.x, spec.z, spec.yaw);
  const p = worldPoint(l, 0, baseY + spec.h + 1.8, spec.d / 2 - 0.6);
  addBillboard(builders, signs, label, p[0], p[1], p[2], spec.yaw, Math.min(14, spec.w * 0.75), 3.2);
  return true;
}

export function addRealBuilding(
  builders: BuildingBuilders,
  spec: BuildingSpec,
  district: DistrictId,
  baseY: number,
  signs: SignRequest[],
): void {
  const rng = mulberry32(hashSeed(spec.x, spec.z, spec.h));
  const kind = kindFor(spec, district);
  switch (kind) {
    case 'tower':
      addTower(spec, builders, baseY, district, rng, signs);
      break;
    case 'midrise':
      addMidrise(spec, builders, baseY, district, rng, signs);
      break;
    case 'house':
    case 'beach-house':
      addHouse(spec, builders, baseY, district, rng);
      break;
    case 'chimney':
      addChimney(spec, builders, baseY, rng);
      break;
    case 'tank':
      addTank(spec, builders, baseY, rng);
      break;
    case 'water-tower':
      addWaterTower(spec, builders, baseY, rng);
      break;
    default:
      addIndustrial(spec, builders, baseY, district, rng);
      break;
  }
}
