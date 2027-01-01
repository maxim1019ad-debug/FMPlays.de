/**
 * Vollgas v1.0: Neue Stadtteile Hafen und Altstadt.
 * Reine Daten und Hilfsfunktionen (kein Three.js), damit Welten, Verkehr,
 * Fußgänger, Karte und Tests dieselben Grenzen und Straßen nutzen.
 */

export type DistrictId = 'hafen' | 'altstadt';

export interface DistrictZone {
  id: DistrictId;
  name: string;
  /** Farbe auf der Karte (CSS). */
  color: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
}

export const DISTRICTS: readonly DistrictZone[] = [
  {
    id: 'hafen',
    name: 'Hafen',
    color: '#2f7f9e',
    minX: 250,
    maxX: 372,
    minZ: 68,
    maxZ: 190,
    cx: 311,
    cz: 129,
  },
  {
    id: 'altstadt',
    name: 'Altstadt',
    color: '#b8743a',
    minX: -388,
    maxX: -250,
    minZ: -68,
    maxZ: 88,
    cx: -319,
    cz: 10,
  },
];

export function getDistrict(id: DistrictId): DistrictZone {
  return DISTRICTS.find((d) => d.id === id)!;
}

/** Punkt in einem Viertel (mit Rand margin, positiv = größer). */
export function inDistrict(id: DistrictId, x: number, z: number, margin = 0): boolean {
  const d = getDistrict(id);
  return x >= d.minX - margin && x <= d.maxX + margin && z >= d.minZ - margin && z <= d.maxZ + margin;
}

/** Welches Viertel liegt hier? (null = kein neues Viertel) */
export function districtAt(x: number, z: number): DistrictId | null {
  if (inDistrict('hafen', x, z)) return 'hafen';
  if (inDistrict('altstadt', x, z)) return 'altstadt';
  return null;
}

/** Rechteck, das kein zufälliges Stadtgebäude und kein Baum belegen darf. */
export function inDistrictReserved(x: number, z: number, margin = 0): boolean {
  return inDistrict('hafen', x, z, margin) || inDistrict('altstadt', x, z, margin);
}

// ---------- Hafen: Wasser, Kai, Straßen ----------

/** Wasserfläche östlich des Kais (rein visuell; Einfahrt ist versperrt). */
export const HAFEN_WATER = { minX: 335.5, maxX: 430, minZ: 30, maxZ: 230 } as const;

/** Beton-Kai am Wasser (Gehweg, Poller, Geländer, Kräne). */
export const HAFEN_QUAY = { minX: 328, maxX: 335.5, minZ: 78, maxZ: 180 } as const;

/** Container im Hof: x, z, Breite (x), Tiefe (z), Stapel (1..3), Farbe. */
export interface ContainerDef {
  x: number;
  z: number;
  levels: number;
  color: number;
}

export const HAFEN_CONTAINERS: readonly ContainerDef[] = [
  { x: 282.5, z: 99.5, levels: 2, color: 0x9a3b2c },
  { x: 296.5, z: 99.5, levels: 1, color: 0x2f5f73 },
  { x: 309, z: 99.5, levels: 3, color: 0xb3842c },
  { x: 282.5, z: 116.5, levels: 1, color: 0x3d6250 },
  { x: 296.5, z: 116.5, levels: 3, color: 0x7d3b46 },
  { x: 309, z: 116.5, levels: 2, color: 0x4a5d7a },
  { x: 283, z: 140, levels: 3, color: 0xb3842c },
  { x: 297.5, z: 140, levels: 2, color: 0x9a3b2c },
  { x: 310, z: 140, levels: 1, color: 0x3d6250 },
  { x: 283, z: 157, levels: 1, color: 0x4a5d7a },
  { x: 297.5, z: 157, levels: 3, color: 0x2f5f73 },
  { x: 310, z: 157, levels: 2, color: 0x7d3b46 },
];

export const CONTAINER_SIZE = { w: 6.06, h: 2.6, d: 2.44 } as const;

export interface DistrictSegment {
  id: string;
  district: DistrictId;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfWidth: number;
  sidewalk: number;
}

/** Straßen in den neuen Vierteln (Zufahrten von der Runde stehen in track.ts). */
export const DISTRICT_SEGMENTS: readonly DistrictSegment[] = [
  // Hafen: Rundkurs um den Containerhof plus Mittelstraße durch den Hof.
  { id: 'hafen-nord', district: 'hafen', x1: 272, z1: 88, x2: 322, z2: 88, halfWidth: 4.2, sidewalk: 1.8 },
  { id: 'hafen-sued', district: 'hafen', x1: 272, z1: 170, x2: 322, z2: 170, halfWidth: 4.2, sidewalk: 1.8 },
  { id: 'hafen-west', district: 'hafen', x1: 272, z1: 88, x2: 272, z2: 170, halfWidth: 4.2, sidewalk: 1.8 },
  { id: 'hafen-ost', district: 'hafen', x1: 322, z1: 88, x2: 322, z2: 170, halfWidth: 4.2, sidewalk: 1.8 },
  { id: 'hafen-mitte', district: 'hafen', x1: 272, z1: 128, x2: 322, z2: 128, halfWidth: 3.6, sidewalk: 1.4 },
  // Altstadt: enge Gassen (6 m Fahrbahn, 1,2 m Rand) als Raster.
  { id: 'alt-v1', district: 'altstadt', x1: -370, z1: -54, x2: -370, z2: 76, halfWidth: 3.0, sidewalk: 1.2 },
  { id: 'alt-v2', district: 'altstadt', x1: -332, z1: -54, x2: -332, z2: 76, halfWidth: 3.0, sidewalk: 1.2 },
  { id: 'alt-v3', district: 'altstadt', x1: -294, z1: -54, x2: -294, z2: 76, halfWidth: 3.0, sidewalk: 1.2 },
  { id: 'alt-h1', district: 'altstadt', x1: -370, z1: -48, x2: -294, z2: -48, halfWidth: 3.0, sidewalk: 1.2 },
  { id: 'alt-h2', district: 'altstadt', x1: -370, z1: 8, x2: -294, z2: 8, halfWidth: 3.0, sidewalk: 1.2 },
  { id: 'alt-h3', district: 'altstadt', x1: -370, z1: 66, x2: -294, z2: 66, halfWidth: 3.0, sidewalk: 1.2 },
];

/** Kleiner Platz mit Brunnen in der Altstadt. */
export const ALTSTADT_SQUARE = { x: -332, z: 8, radius: 12.5 } as const;

/** Torbogen am Eingang der Altstadt (auf der Zufahrtsstraße, Abstand ab Ringmitte). */
export const ALTSTADT_GATE = { along: 44, opening: 8.0, pillar: 1.5 } as const;

/** Abstand eines Punktes zu einer geraden Straße (nächster Punkt, Querabstand). */
export function segmentDistance(seg: DistrictSegment, x: number, z: number): { along: number; lateral: number; length: number } {
  const dx = seg.x2 - seg.x1;
  const dz = seg.z2 - seg.z1;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const px = x - seg.x1;
  const pz = z - seg.z1;
  const along = px * ux + pz * uz;
  const t = Math.min(1, Math.max(0, along / len));
  const lateral = Math.hypot(px - ux * t * len, pz - uz * t * len);
  return { along, lateral, length: len };
}

/** Untergrund in den neuen Vierteln: 'road', 'kerb' oder null (kein Viertel). */
export function districtSurfaceAt(x: number, z: number): 'road' | 'kerb' | null {
  if (inDistrict('hafen', x, z)) {
    // Wasser ist nicht befahrbar (wird von der Kollision ganz gesperrt).
    if (x >= HAFEN_WATER.minX) return null;
    return 'road';
  }
  if (inDistrict('altstadt', x, z)) {
    const dsq = (x - ALTSTADT_SQUARE.x) ** 2 + (z - ALTSTADT_SQUARE.z) ** 2;
    if (dsq <= ALTSTADT_SQUARE.radius ** 2) return 'road';
    for (const seg of DISTRICT_SEGMENTS) {
      if (seg.district !== 'altstadt') continue;
      const { lateral } = segmentDistance(seg, x, z);
      if (lateral <= seg.halfWidth) return 'road';
      if (lateral <= seg.halfWidth + seg.sidewalk) return 'kerb';
    }
    return null;
  }
  return null;
}

/** true, wenn der Punkt auf einer Straße/Gehweg der neuen Viertel liegt. */
export function nearDistrictRoad(x: number, z: number, margin = 0): boolean {
  for (const seg of DISTRICT_SEGMENTS) {
    const { lateral } = segmentDistance(seg, x, z);
    if (lateral <= seg.halfWidth + seg.sidewalk + margin) return true;
  }
  return false;
}

/** Brunnen in der Altstadt (Mittelpunkt, Radius der Einfassung für Kollision). */
export const ALTSTADT_FOUNTAIN = { x: ALTSTADT_SQUARE.x, z: ALTSTADT_SQUARE.z, radius: 2.4 } as const;

// ---------- Geschlossene Wege für Verkehr und Fußgänger ----------

export type LoopPoint = readonly [number, number];

function roundedLoop(corners: ReadonlyArray<LoopPoint>, radius: number, step = 2.5): LoopPoint[] {
  const out: LoopPoint[] = [];
  const n = corners.length;
  for (let i = 0; i < n; i += 1) {
    const prev = corners[(i - 1 + n) % n]!;
    const cur = corners[i]!;
    const next = corners[(i + 1) % n]!;
    const ix = cur[0] - prev[0];
    const iz = cur[1] - prev[1];
    const il = Math.hypot(ix, iz) || 1;
    const ox = next[0] - cur[0];
    const oz = next[1] - cur[1];
    const ol = Math.hypot(ox, oz) || 1;
    const r = Math.min(radius, il / 2.5, ol / 2.5);
    const a: LoopPoint = [cur[0] - (ix / il) * r, cur[1] - (iz / il) * r];
    const b: LoopPoint = [cur[0] + (ox / ol) * r, cur[1] + (oz / ol) * r];
    // Gerade vom vorigen Bogenende bis zum Bogenanfang.
    const startIdx = out.length;
    const last = out[startIdx - 1];
    if (last) {
      const dx = a[0] - last[0];
      const dz = a[1] - last[1];
      const len = Math.hypot(dx, dz);
      const parts = Math.max(1, Math.ceil(len / step));
      for (let k = 1; k <= parts; k += 1) out.push([last[0] + (dx * k) / parts, last[1] + (dz * k) / parts]);
    } else {
      out.push(a);
    }
    // Viertelkreis um die Ecke.
    const parts = Math.max(3, Math.ceil((Math.PI / 2) * r / step));
    for (let k = 1; k <= parts; k += 1) {
      const t = k / parts;
      const u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * cur[0] + t * t * b[0], u * u * a[1] + 2 * u * t * cur[1] + t * t * b[1]]);
    }
  }
  // Geschlossen: erster Punkt noch einmal am Ende.
  out.push(out[0]!);
  return out;
}

/** Verkehrsrunde Hafen: um den Containerhof (eine Richtung). */
export const HAFEN_TRAFFIC_LOOP: readonly LoopPoint[] = roundedLoop(
  [
    [322, 88],
    [322, 170],
    [272, 170],
    [272, 88],
  ],
  4.5,
);

/** Verkehrsrunde Altstadt: außen um die Gassen (eine Richtung). */
export const ALTSTADT_TRAFFIC_LOOP: readonly LoopPoint[] = roundedLoop(
  [
    [-294, -48],
    [-294, 66],
    [-370, 66],
    [-370, -48],
  ],
  4.2,
);

/**
 * Rennrunde Altstadt (v1.16): echte Viertelkreise mit Radius 10 m statt enger
 * Quadrat-Beziers (vorher effektiver Radius nur ca. 3 m). Die Bogen liegen im
 * freien Kreuzungsbereich der Gassen und lassen sich mit dem Scherzwagen fahren.
 */
export const ALTSTADT_RACE_LOOP: readonly LoopPoint[] = (() => {
  const corners: ReadonlyArray<LoopPoint> = [
    [-294, -48],
    [-294, 66],
    [-370, 66],
    [-370, -48],
  ];
  const radius = 10;
  const out: LoopPoint[] = [];
  const n = corners.length;
  for (let i = 0; i < n; i += 1) {
    const prev = corners[(i - 1 + n) % n]!;
    const cur = corners[i]!;
    const next = corners[(i + 1) % n]!;
    const ix = cur[0] - prev[0];
    const iz = cur[1] - prev[1];
    const il = Math.hypot(ix, iz) || 1;
    const ox = next[0] - cur[0];
    const oz = next[1] - cur[1];
    const ol = Math.hypot(ox, oz) || 1;
    const r = Math.min(radius, il / 2.2, ol / 2.2);
    const a: LoopPoint = [cur[0] - (ix / il) * r, cur[1] - (iz / il) * r];
    const b: LoopPoint = [cur[0] + (ox / ol) * r, cur[1] + (oz / ol) * r];
    // Gerade vom vorigen Bogenende bis zum Bogenanfang.
    const last = out[out.length - 1];
    if (last) {
      const dx = a[0] - last[0];
      const dz = a[1] - last[1];
      const len = Math.hypot(dx, dz);
      const parts = Math.max(1, Math.ceil(len / 2.5));
      for (let k = 1; k <= parts; k += 1) out.push([last[0] + (dx * k) / parts, last[1] + (dz * k) / parts]);
    } else {
      out.push(a);
    }
    // Kreisbogen um den Mittelpunkt (Mitte zwischen a und b liegt auf der Winkelhalbierenden).
    const cx = a[0] + (b[0] - cur[0]);
    const cz = a[1] + (b[1] - cur[1]);
    const a0 = Math.atan2(a[1] - cz, a[0] - cx);
    const a1 = Math.atan2(b[1] - cz, b[0] - cx);
    let da = a1 - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const parts = Math.max(5, Math.ceil((Math.abs(da) * r) / 2.2));
    for (let k = 1; k <= parts; k += 1) {
      const ang = a0 + (da * k) / parts;
      out.push([cx + Math.cos(ang) * r, cz + Math.sin(ang) * r]);
    }
  }
  out.push(out[0]!);
  return out;
})();

/**
 * Rennrunde Hafen (v1.19): weitere Viertelkreise mit Radius 9 m innerhalb des
 * 8,4 m breiten Straßenkreuzungsbereichs. Vorher 4,5 m – mit echtem Fahrwerk
 * nur bei Schrittgeschwindigkeit zu schaffen, während die KI mit 34 km/h abbog.
 */
export const HAFEN_RACE_LOOP: readonly LoopPoint[] = (() => {
  const corners: ReadonlyArray<LoopPoint> = [
    [322, 88],
    [322, 170],
    [272, 170],
    [272, 88],
  ];
  const radius = 9;
  const out: LoopPoint[] = [];
  const n = corners.length;
  for (let i = 0; i < n; i += 1) {
    const prev = corners[(i - 1 + n) % n]!;
    const cur = corners[i]!;
    const next = corners[(i + 1) % n]!;
    const ix = cur[0] - prev[0];
    const iz = cur[1] - prev[1];
    const il = Math.hypot(ix, iz) || 1;
    const ox = next[0] - cur[0];
    const oz = next[1] - cur[1];
    const ol = Math.hypot(ox, oz) || 1;
    const r = Math.min(radius, il / 2.2, ol / 2.2);
    const a: LoopPoint = [cur[0] - (ix / il) * r, cur[1] - (iz / il) * r];
    const b: LoopPoint = [cur[0] + (ox / ol) * r, cur[1] + (oz / ol) * r];
    const last = out[out.length - 1];
    if (last) {
      const dx = a[0] - last[0];
      const dz = a[1] - last[1];
      const len = Math.hypot(dx, dz);
      const parts = Math.max(1, Math.ceil(len / 2.5));
      for (let k = 1; k <= parts; k += 1) out.push([last[0] + (dx * k) / parts, last[1] + (dz * k) / parts]);
    } else {
      out.push(a);
    }
    const cx = a[0] + (b[0] - cur[0]);
    const cz = a[1] + (b[1] - cur[1]);
    const a0 = Math.atan2(a[1] - cz, a[0] - cx);
    const a1 = Math.atan2(b[1] - cz, b[0] - cx);
    let da = a1 - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const parts = Math.max(5, Math.ceil((Math.abs(da) * r) / 2.2));
    for (let k = 1; k <= parts; k += 1) {
      const ang = a0 + (da * k) / parts;
      out.push([cx + Math.cos(ang) * r, cz + Math.sin(ang) * r]);
    }
  }
  // v1.19: Schlussgerade (vom letzten Bogenende zurück zum ersten Bogenanfang)
  // mit Stützpunkten auffüllen und Start/Ziel etwa 13 m vor die erste Kurve legen.
  const firstP = out[0]!;
  const lastP = out[out.length - 1]!;
  const closeDx = firstP[0] - lastP[0];
  const closeDz = firstP[1] - lastP[1];
  const closeLen = Math.hypot(closeDx, closeDz);
  const closeParts = Math.max(1, Math.ceil(closeLen / 2.2));
  for (let k = 1; k < closeParts; k += 1) {
    out.push([lastP[0] + (closeDx * k) / closeParts, lastP[1] + (closeDz * k) / closeParts]);
  }
  let startIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < out.length; i += 1) {
    const d = Math.hypot(out[i]![0] - 300, out[i]![1] - 88);
    if (d < bestD) { bestD = d; startIdx = i; }
  }
  const rotated = [...out.slice(startIdx), ...out.slice(0, startIdx)];
  rotated.push(rotated[0]!);
  return rotated;
})();

/** Fußgänger-Runde am Kai (Gehweg am Wasser). */
export const HAFEN_PED_LOOP: readonly LoopPoint[] = [
  [330.6, 84],
  [333.6, 84],
  [333.6, 172],
  [330.6, 172],
  [330.6, 84],
];

/** Fußgänger-Runde um den Brunnen auf dem Altstadt-Platz. */
export const ALTSTADT_PED_LOOP: readonly LoopPoint[] = Array.from({ length: 13 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  return [ALTSTADT_SQUARE.x + Math.cos(a) * 10.0, ALTSTADT_SQUARE.z + Math.sin(a) * 10.0] as const;
});

/** Kartenbeschriftung für die Viertel. */
export const DISTRICT_SIGN_LABEL: Record<DistrictId, string> = {
  hafen: 'HAFEN',
  altstadt: 'ALTSTADT',
};
