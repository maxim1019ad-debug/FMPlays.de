import { mulberry32 } from '../gfx/noise';

/**
 * Reiner Plan der Landregion "Kiefernbrunn" (ohne Three/DOM, testbar).
 * Die Region liegt westlich der Stadt Neon Bay: x von -1500 bis -800, z von -800 bis 720.
 * Die Landstraße knüpft am Westrand an die Ringautobahn A1 (z = -560) an,
 * die Küstenstraße an den Südboulevard (z = 160). Die Bucht im Süden (z > 720)
 * dient als Meer; der Kiefernsee liegt im Landesinneren.
 */

export const LAND_MIN_X = -1500;
export const LAND_MAX_X = -800;
export const LAND_MIN_Z = -800;
export const LAND_MAX_Z = 800;

export const RURAL_NAMES = {
  region: 'Landkreis Kiefernbrunn',
  village: 'Kiefernbrunn',
  lake: 'Kiefernsee',
  hill: 'Aussichtshügel',
  coast: 'Klippenküste',
} as const;

export interface RuralPoint {
  x: number;
  z: number;
}

export type RuralRoadSurface = 'asphalt' | 'gravel';

export interface RuralRoadDef {
  id: string;
  name: string;
  surface: RuralRoadSurface;
  width: number;
  speedLimit: number;
  /** Knoten-IDs (siehe RURAL_NODES) in Reihenfolge. */
  nodes: string[];
  /** Mittellinie/Seitenlinien zeichnen. */
  markings: boolean;
}

/** Knoten des Landstraßennetzes. Zwei Stadtknoten (n_-720_-560 / n_-720_160) werden angelinkt. */
export const RURAL_NODES: Readonly<Record<string, RuralPoint>> = {
  r0: { x: -800, z: -560 },
  r1: { x: -960, z: -560 },
  r2: { x: -1040, z: -560 },
  v1: { x: -1120, z: -470 },
  v2: { x: -1120, z: -660 },
  v3: { x: -1120, z: -360 },
  l1: { x: -1240, z: -360 },
  l2: { x: -1300, z: -200 },
  j3: { x: -1280, z: 160 },
  j4: { x: -1340, z: 420 },
  j5: { x: -1340, z: 620 },
  cp: { x: -1330, z: 646 },
  r3: { x: -800, z: 160 },
  r4: { x: -1000, z: 160 },
  r5: { x: -1140, z: 160 },
  w1: { x: -990, z: -200 },
  f1: { x: -1050, z: -660 },
  f2: { x: -992, z: -662 },
  p1: { x: -1250, z: -345 },
  p2: { x: -1250, z: -305 },
  h1: { x: -1118, z: -700 },
  h2: { x: -1122, z: -728 },
  h3: { x: -1128, z: -744 },
  // Umland-Erweiterung (ab v9.8): Sägewerk, Feldweg, Waldpfad, Steinbruch, See-Rundweg, Stellplatz, Tankstelle.
  sw0: { x: -997, z: 95 },
  sw1: { x: -1035, z: 92 },
  fd1: { x: -955, z: 210 },
  fd2: { x: -915, z: 290 },
  fd3: { x: -920, z: 380 },
  wp1: { x: -920, z: 405 },
  wp2: { x: -950, z: 445 },
  wp3: { x: -965, z: 475 },
  wp4: { x: -1030, z: 520 },
  wp5: { x: -1080, z: 560 },
  q1: { x: -1375, z: 470 },
  q2: { x: -1405, z: 520 },
  q3: { x: -1410, z: 548 },
  srE: { x: -1178, z: -252 },
  srS: { x: -1250, z: -140 },
  srW: { x: -1328, z: -250 },
  cp1: { x: -1345, z: -300 },
  cp2: { x: -1350, z: -325 },
  as0: { x: -1288.3, z: -20 },
  as1: { x: -1312, z: -20 },
};

/** Stadtknoten, an die das Landstraßennetz andockt (Namen wie in roadGraph.nodeIdAt). */
export const RURAL_ATTACHMENTS: readonly { cityNode: string; ruralNode: string; roadId: string }[] = [
  { cityNode: 'n_-720_-560', ruralNode: 'r0', roadId: 'landstrasse' },
  { cityNode: 'n_-720_160', ruralNode: 'r3', roadId: 'kuestenstrasse' },
];

export const RURAL_ROADS: readonly RuralRoadDef[] = [
  {
    id: 'landstrasse',
    name: 'Kiefernbrunner Landstraße',
    surface: 'asphalt',
    width: 10,
    speedLimit: 22,
    nodes: ['r0', 'r1', 'r2', 'v1'],
    markings: true,
  },
  {
    id: 'dorfstrasse',
    name: 'Dorfstraße',
    surface: 'asphalt',
    width: 7,
    speedLimit: 12,
    nodes: ['v2', 'v1', 'v3'],
    markings: true,
  },
  {
    id: 'seestrasse',
    name: 'Seestraße',
    surface: 'asphalt',
    width: 6.5,
    speedLimit: 12,
    nodes: ['v3', 'l1'],
    markings: true,
  },
  {
    id: 'klippenstrasse',
    name: 'Klippenstraße',
    surface: 'asphalt',
    width: 7.5,
    speedLimit: 16,
    nodes: ['l1', 'l2', 'as0', 'j3', 'j4', 'j5', 'cp'],
    markings: true,
  },
  {
    id: 'kuestenstrasse',
    name: 'Küstenstraße',
    surface: 'asphalt',
    width: 9,
    speedLimit: 18,
    nodes: ['r3', 'r4', 'r5', 'j3'],
    markings: true,
  },
  {
    id: 'waldstrasse',
    name: 'Waldstraße',
    surface: 'asphalt',
    width: 6.5,
    speedLimit: 13,
    nodes: ['r1', 'w1', 'sw0', 'r4'],
    markings: true,
  },
  {
    id: 'hofweg',
    name: 'Hofweg',
    surface: 'gravel',
    width: 4.5,
    speedLimit: 7,
    nodes: ['v2', 'f1', 'f2'],
    markings: false,
  },
  {
    id: 'bergpfad',
    name: 'Aussichtspfad',
    surface: 'gravel',
    width: 3.6,
    speedLimit: 6,
    nodes: ['f1', 'h1', 'h2', 'h3'],
    markings: false,
  },
  {
    id: 'seeweg',
    name: 'Seeweg',
    surface: 'gravel',
    width: 4.5,
    speedLimit: 7,
    nodes: ['l1', 'p1', 'p2'],
    markings: false,
  },
  // Umland-Erweiterung (ab v9.8): Feldwege, Waldpfade für Motorrad/Quad, Schotter zum Steinbruch, Seerundweg.
  {
    id: 'feldweg',
    name: 'Feldweg',
    surface: 'gravel',
    width: 4.2,
    speedLimit: 7,
    nodes: ['r4', 'fd1', 'fd2', 'fd3'],
    markings: false,
  },
  {
    id: 'saegeweg',
    name: 'Sägewerksweg',
    surface: 'gravel',
    width: 4,
    speedLimit: 7,
    nodes: ['sw0', 'sw1'],
    markings: false,
  },
  {
    id: 'waldpfad',
    name: 'Waldpfad',
    surface: 'gravel',
    width: 2.8,
    speedLimit: 5,
    nodes: ['fd3', 'wp1', 'wp2', 'wp3', 'wp4', 'wp5'],
    markings: false,
  },
  {
    id: 'quarry-weg',
    name: 'Steinbruchweg',
    surface: 'gravel',
    width: 5,
    speedLimit: 8,
    nodes: ['j4', 'q1', 'q2', 'q3'],
    markings: false,
  },
  {
    id: 'seerundweg',
    name: 'Seerundweg',
    surface: 'gravel',
    width: 3.2,
    speedLimit: 6,
    nodes: ['l1', 'srE', 'srS', 'srW', 'l1'],
    markings: false,
  },
  {
    id: 'stellplatzweg',
    name: 'Stellplatzweg',
    surface: 'gravel',
    width: 4,
    speedLimit: 6,
    nodes: ['srW', 'cp1', 'cp2'],
    markings: false,
  },
  {
    id: 'tankstellen-weg',
    name: 'Tankstellenweg',
    surface: 'gravel',
    width: 4,
    speedLimit: 6,
    nodes: ['as0', 'as1'],
    markings: false,
  },
];

export interface RuralPadDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  surface: 'asphalt' | 'gravel';
}

/** Befestigte Plätze (Vorplatz Raststätte, Tankstelle, Hof, Dorfplatz, Küstenparkplatz). */
export const RURAL_PADS: readonly RuralPadDef[] = [
  { id: 'rast-vorplatz', x: -928, z: -581, w: 30, d: 30, surface: 'asphalt' },
  // Endet vor dem Gehweg an der Scheune (z = -683), damit die Hofladen-Tür nicht auf der Fahrbahn liegt.
  { id: 'hof-platz', x: -1000, z: -660, w: 46, d: 46, surface: 'gravel' },
  { id: 'dorf-platz', x: -1108, z: -462, w: 20, d: 22, surface: 'gravel' },
  { id: 'see-parkplatz', x: -1240, z: -348, w: 16, d: 14, surface: 'gravel' },
  { id: 'kueste-parkplatz', x: -1330, z: 640, w: 22, d: 16, surface: 'gravel' },
  { id: 'saegewerk-platz', x: -1055, z: 95, w: 22, d: 18, surface: 'gravel' },
  { id: 'stellplatz', x: -1352, z: -335, w: 26, d: 20, surface: 'gravel' },
  { id: 'tankstelle-alt', x: -1324, z: -20, w: 22, d: 16, surface: 'gravel' },
  { id: 'waldhuette-platz', x: -972, z: 482, w: 14, d: 12, surface: 'gravel' },
  { id: 'steinbruch-platz', x: -1415, z: 552, w: 32, d: 26, surface: 'gravel' },
];

export interface RuralWalkwayDef {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

/** Befestigte Gehwege (begehbar, keine Fahrbahn): vor dem Hofladen an der Scheune. */
export const RURAL_WALKWAYS: readonly RuralWalkwayDef[] = [
  { id: 'hofladen-gehweg', x: -992, z: -685, w: 30, d: 4 },
];

/** true, wenn (x, z) auf einem Gehweg im Land liegt. */
export function isOnRuralWalkway(x: number, z: number): boolean {
  for (const walk of RURAL_WALKWAYS) {
    if (Math.abs(x - walk.x) <= walk.w / 2 && Math.abs(z - walk.z) <= walk.d / 2) return true;
  }
  return false;
}

export const RURAL_HILL = { x: -1125, z: -748, radius: 52, height: 15 };
export const RURAL_LAKE = { x: -1250, z: -250, rx: 62, rz: 48, waterY: -0.1 };
export const RURAL_PIER = { x: -1250, z0: -330, z1: -292, halfWidth: 2.2 };
/** Sandstrand-Abschnitt an der Klippenküste (Minimap + Terrainfarbe). */
export const RURAL_BEACH = { x0: -1410, z0: 650, x1: -1250, z1: 720 };
/** Südlich dieser Linie beginnt der Küstenabfall (Sand/Klippen). */
export const RURAL_COAST_START_Z = 655;
/** Spieler-Grenze im Meer vor der Küste (Kollisionswand). */
export const RURAL_SEA_BLOCK_Z = 716;

export const RURAL_VILLAGE_CENTER: RuralPoint = { x: -1120, z: -520 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function distPointSegmentSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  let t = lenSq > 0 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
  t = clamp(t, 0, 1);
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

export function nodePoint(id: string): RuralPoint {
  const node = RURAL_NODES[id];
  if (!node) throw new Error(`Unbekannter Landknoten: ${id}`);
  return node;
}

/** Abstand eines Punktes zur nächsten Landstraße (Meter). */
export function distanceToRuralRoad(x: number, z: number): number {
  let best = Infinity;
  for (const road of RURAL_ROADS) {
    for (let i = 0; i < road.nodes.length - 1; i += 1) {
      const a = nodePoint(road.nodes[i]!);
      const b = nodePoint(road.nodes[i + 1]!);
      const dSq = distPointSegmentSq(x, z, a.x, a.z, b.x, b.z);
      const d = Math.sqrt(dSq) - road.width / 2;
      if (d < best) best = d;
    }
  }
  return best;
}

/** true, wenn (x, z) auf einer Landstraße, einem Schotterweg oder einem Vorplatz liegt. */
export function isOnRuralRoad(x: number, z: number): boolean {
  if (x > LAND_MAX_X || x < LAND_MIN_X - 20 || z < LAND_MIN_Z || z > LAND_MAX_Z) return false;
  for (const road of RURAL_ROADS) {
    for (let i = 0; i < road.nodes.length - 1; i += 1) {
      const a = nodePoint(road.nodes[i]!);
      const b = nodePoint(road.nodes[i + 1]!);
      const r = road.width / 2 + 0.25;
      if (distPointSegmentSq(x, z, a.x, a.z, b.x, b.z) <= r * r) return true;
    }
  }
  if (isOnRuralWalkway(x, z)) return false;
  for (const pad of RURAL_PADS) {
    if (Math.abs(x - pad.x) <= pad.w / 2 && Math.abs(z - pad.z) <= pad.d / 2) return true;
  }
  return false;
}

/** Untergrund-Art auf dem Land (Asphalt/Schotter/Gras) für die vorhandene Grip-Logik. */
export function ruralSurfaceAt(x: number, z: number): 'asphalt' | 'gravel' | 'grass' {
  for (const road of RURAL_ROADS) {
    for (let i = 0; i < road.nodes.length - 1; i += 1) {
      const a = nodePoint(road.nodes[i]!);
      const b = nodePoint(road.nodes[i + 1]!);
      const r = road.width / 2 + 0.3;
      if (distPointSegmentSq(x, z, a.x, a.z, b.x, b.z) <= r * r) {
        return road.surface === 'asphalt' ? 'asphalt' : 'gravel';
      }
    }
  }
  if (isOnRuralWalkway(x, z)) return 'asphalt';
  for (const pad of RURAL_PADS) {
    if (Math.abs(x - pad.x) <= pad.w / 2 && Math.abs(z - pad.z) <= pad.d / 2) return pad.surface === 'asphalt' ? 'asphalt' : 'gravel';
  }
  if (z >= RURAL_COAST_START_Z) return 'gravel';
  return 'grass';
}

export function isOnRuralPier(x: number, z: number): boolean {
  return Math.abs(x - RURAL_PIER.x) <= RURAL_PIER.halfWidth && z >= RURAL_PIER.z0 && z <= RURAL_PIER.z1;
}

function ruralTerrainBase(x: number, z: number): number {
  let h = 0;
  // Sanfter Aussichtshügel.
  const hd = ((x - RURAL_HILL.x) ** 2 + (z - RURAL_HILL.z) ** 2) / (RURAL_HILL.radius * RURAL_HILL.radius);
  if (hd < 3) h += RURAL_HILL.height * Math.exp(-2.3 * hd);
  // Küstenabfall zum Meer (Sandstrand / Klippen).
  if (z > RURAL_COAST_START_Z) {
    const t = clamp((z - RURAL_COAST_START_Z) / (720 - RURAL_COAST_START_Z), 0, 1);
    h -= 0.4 * t;
  }
  // Seebecken (flach, zum Waten).
  const lr = ((x - RURAL_LAKE.x) / RURAL_LAKE.rx) ** 2 + ((z - RURAL_LAKE.z) / RURAL_LAKE.rz) ** 2;
  if (lr < 1) h -= 0.42 * (1 - lr);
  return h;
}

/**
 * Bodenhöhe im Land: Straßen 0, Wiesen 0.04, Hügel bis ~15 m, Strand fällt ab,
 * Seebecken flach unter Wasser, Steg 0.12.
 */
export function ruralGroundHeight(x: number, z: number): number {
  if (isOnRuralPier(x, z)) return 0.12;
  const base = ruralTerrainBase(x, z);
  if (isOnRuralWalkway(x, z)) return base + 0.12;
  if (isOnRuralRoad(x, z)) return base;
  return base + 0.04;
}

/** Ist (x, z) innerhalb der erweiterten Spielwelt (Stadt + Land)? */
export function isInWorldBounds(x: number, z: number): boolean {
  return x >= LAND_MIN_X && x <= 1240 && z >= -800 && z <= 800;
}

/* ------------------------------------------------------------------ Gebäude im Dorf */

export type RuralBuildingKind = 'barn' | 'inn' | 'gas' | 'farmhouse' | 'chapel' | 'house' | 'canopy';

export interface RuralBuildingDef {
  id: string;
  name: string;
  kind: RuralBuildingKind;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Farbe der Wand/Daches für den Code-Bau. */
  wall: number;
  roof: number;
  /** Türposition (nur für begehbare Gebäude, passend zu interiorData.ts). */
  door?: { x: number; z: number; yaw: number; interiorId?: string };
}

export const RURAL_BUILDINGS: readonly RuralBuildingDef[] = [
  {
    id: 'hofladen',
    name: 'Hofladen & Scheune Kiefernbrunn',
    kind: 'barn',
    x: -992,
    z: -692,
    w: 18,
    d: 12,
    h: 7.5,
    wall: 0x8a5a36,
    roof: 0x5a2f24,
    door: { x: -992, z: -686, yaw: 0, interiorId: 'landBarn' },
  },
  {
    id: 'dorfkneipe',
    name: 'Kiefernbrunner Stube',
    kind: 'inn',
    x: -1140,
    z: -452,
    w: 12,
    d: 9,
    h: 4.6,
    wall: 0xe8dcc0,
    roof: 0x7a3a2a,
    door: { x: -1134, z: -452, yaw: Math.PI / 2, interiorId: 'landInn' },
  },
  {
    id: 'raststaette',
    name: 'Raststätte Kiefernbrunn',
    kind: 'gas',
    x: -938,
    z: -606,
    w: 15,
    d: 10,
    h: 4.8,
    wall: 0xe6e8e4,
    roof: 0x9a2f2f,
    door: { x: -938, z: -601, yaw: 0, interiorId: 'landRast' },
  },
  { id: 'bauernhaus', name: 'Bauernhaus Kiefernbrunn', kind: 'farmhouse', x: -1044, z: -710, w: 10, d: 8, h: 5.2, wall: 0xd8c9a8, roof: 0x6a3a2a },
  { id: 'kapelle', name: 'Waldkapelle Kiefernbrunn', kind: 'chapel', x: -1082, z: -628, w: 7, d: 11, h: 6.4, wall: 0xf0ece2, roof: 0x4a4f5a },
  { id: 'haus-1', name: 'Wohnhaus Dorfstraße 2', kind: 'house', x: -1166, z: -608, w: 9, d: 7, h: 4.8, wall: 0xe8dcc0, roof: 0x8a3a2a },
  { id: 'haus-2', name: 'Wohnhaus Dorfstraße 4', kind: 'house', x: -1166, z: -542, w: 9, d: 7, h: 4.8, wall: 0xdfd3b8, roof: 0x5a4030 },
  { id: 'haus-3', name: 'Wohnhaus Am Anger', kind: 'house', x: -1070, z: -430, w: 9, d: 7, h: 4.6, wall: 0xe2d4b6, roof: 0x7a3a2a },
  { id: 'haus-4', name: 'Wohnhaus Seestraße 1', kind: 'house', x: -1166, z: -396, w: 8, d: 6, h: 4.2, wall: 0xd6cbb4, roof: 0x6a4a3a },
  { id: 'tankstelle-dach', name: 'Tankstellendach', kind: 'canopy', x: -912, z: -580, w: 16, d: 9, h: 4.6, wall: 0xd8dde0, roof: 0x2f8a5a },
];

/** Begehbare Land-Innenräume: Türdaten (identisch zu INTERIORS in interiorData.ts). */
export const RURAL_INTERIOR_DOORS: readonly { interiorId: 'landBarn' | 'landInn' | 'landRast'; x: number; z: number; yaw: number; radius: number }[] = [
  { interiorId: 'landBarn', x: -992, z: -686, yaw: 0, radius: 3.8 },
  { interiorId: 'landInn', x: -1134, z: -452, yaw: Math.PI / 2, radius: 3.6 },
  { interiorId: 'landRast', x: -938, z: -601, yaw: 0, radius: 3.6 },
];

/** Kollisionsflächen der Landgebäude (AABB) für Spieler, Fahrzeuge und Tests. */
export function ruralBuildingColliders(): { id: string; x0: number; x1: number; z0: number; z1: number; h: number }[] {
  const out: { id: string; x0: number; x1: number; z0: number; z1: number; h: number }[] = [];
  for (const b of RURAL_BUILDINGS) {
    if (b.kind === 'canopy') continue;
    out.push({ id: b.id, x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2, h: b.h });
  }
  // Zapfsäulen unter dem Tankstellendach.
  out.push({ id: 'zapfsaeule-1', x0: -918.6, x1: -917.4, z0: -581.4, z1: -578.6, h: 1.8 });
  out.push({ id: 'zapfsaeule-2', x0: -908.6, x1: -907.4, z0: -581.4, z1: -578.6, h: 1.8 });
  return out;
}

/* ------------------------------------------------------------------ Orte (POIs) */

export interface RuralPoiDef {
  id: string;
  name: string;
  kind: 'center' | 'hospital' | 'police' | 'rescue' | 'park' | 'beach' | 'harbor' | 'landmark' | 'stunt' | 'market' | 'fun';
  district: 'land';
  x: number;
  z: number;
  description: string;
}

export const RURAL_POIS: readonly RuralPoiDef[] = [
  {
    id: 'kiefernbrunn',
    name: 'Dorf Kiefernbrunn',
    kind: 'center',
    district: 'land',
    x: -1120,
    z: -470,
    description: 'Dorfmitte mit Dorfstraße, Kapelle, Bauernhof und Hofladen.',
  },
  {
    id: 'hofladen-kiefernbrunn',
    name: 'Hofladen & Scheune',
    kind: 'market',
    district: 'land',
    x: -992,
    z: -686,
    description: 'Begehbarer Hofladen in der alten Scheune am Bauernhof.',
  },
  {
    id: 'dorfkneipe-kiefernbrunn',
    name: 'Kiefernbrunner Stube',
    kind: 'fun',
    district: 'land',
    x: -1134,
    z: -452,
    description: 'Dorfkneipe an der Dorfstraße – begehbar mit Wirt und Gästen.',
  },
  {
    id: 'raststaette-kiefernbrunn',
    name: 'Raststätte Kiefernbrunn',
    kind: 'market',
    district: 'land',
    x: -938,
    z: -601,
    description: 'Tankstelle und Raststätte an der Landstraße mit Shop.',
  },
  {
    id: 'kiefernsee',
    name: 'Kiefernsee mit Steg',
    kind: 'park',
    district: 'land',
    x: -1250,
    z: -250,
    description: 'Waldsee mit Badesteg am Seeweg.',
  },
  {
    id: 'aussichtspunkt-huegel',
    name: 'Aussichtshügel Kiefernbrunn',
    kind: 'landmark',
    district: 'land',
    x: -1125,
    z: -748,
    description: 'Aussichtspunkt auf dem Hügel mit Blick über Dorf, See und Küste.',
  },
  {
    id: 'klippenkueeste',
    name: 'Klippenküste & Strand',
    kind: 'beach',
    district: 'land',
    x: -1330,
    z: 646,
    description: 'Strand und Klippen am Meer, erreichbar über die Klippenstraße.',
  },
  {
    id: 'stunt-landschaft',
    name: 'Stunt-Rampe Feldweg',
    kind: 'stunt',
    district: 'land',
    x: -1100,
    z: 300,
    description: 'Sprungschanze auf der Wiese zwischen Waldstraße und Küste.',
  },
];

/** Zusätzliche Stunt-Rampe im Land (wird in cityPlan.STUNT_RAMPS eingetragen). */
export const RURAL_STUNT_RAMPS = [
  { id: 'stunt-landschaft', x: -1100, z: 300, yaw: 0, length: 10, width: 7, height: 2.4 },
] as const;

/* ------------------------------------------------------------------ Landschaft */

export interface RuralFieldDef {
  id: string;
  name: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  kind: 'field' | 'meadow';
  color: number;
}

export const RURAL_FIELDS: readonly RuralFieldDef[] = [
  { id: 'weizen-ost', name: 'Weizenfeld', x0: -950, z0: -430, x1: -880, z1: -260, kind: 'field', color: 0xb9a44a },
  { id: 'wiese-see', name: 'Seewiese', x0: -1160, z0: -250, x1: -1030, z1: -120, kind: 'meadow', color: 0x4f7a3a },
  { id: 'acker-ost', name: 'Ackerland', x0: -960, z0: 20, x1: -860, z1: 120, kind: 'field', color: 0x7a5a3a },
  { id: 'weizen-sued', name: 'Südfeld', x0: -1220, z0: 240, x1: -1100, z1: 400, kind: 'field', color: 0xc2ad55 },
  { id: 'wiese-kueste', name: 'Küstenwiese', x0: -1220, z0: 430, x1: -1100, z1: 570, kind: 'meadow', color: 0x588443 },
];

export interface RuralForestDef {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export const RURAL_FORESTS: readonly RuralForestDef[] = [
  { x0: -1480, z0: -790, x1: -1290, z1: -560 },
  { x0: -1480, z0: -520, x1: -1390, z1: 360 },
  { x0: -1080, z0: 260, x1: -830, z1: 600 },
  { x0: -1280, z0: -790, x1: -1180, z1: -700 },
];

/** Grünflächen/Orte für die Minimap (zusätzlich zu den Straßen). */
export function ruralMinimapAreas(): { x0: number; z0: number; x1: number; z1: number; kind: 'forest' | 'field' | 'meadow' | 'beach' }[] {
  const out: { x0: number; z0: number; x1: number; z1: number; kind: 'forest' | 'field' | 'meadow' | 'beach' }[] = [];
  for (const f of RURAL_FORESTS) out.push({ ...f, kind: 'forest' });
  for (const f of RURAL_FIELDS) out.push({ x0: f.x0, z0: f.z0, x1: f.x1, z1: f.z1, kind: f.kind });
  out.push({ ...RURAL_BEACH, kind: 'beach' });
  return out;
}

export interface RuralLandmarkDef {
  id: string;
  kind: string;
  x: number;
  z: number;
}

export const RURAL_LANDMARKS: readonly RuralLandmarkDef[] = [
  { id: 'aussichtspunkt-huegel', kind: 'observation', x: RURAL_HILL.x, z: RURAL_HILL.z },
  { id: 'waldkapelle', kind: 'church', x: -1082, z: -628 },
];

/* ------------------------------------------------------------------ Bäume (deterministisch) */

export interface RuralTree {
  x: number;
  z: number;
  kind: 'pine' | 'leaf';
  scale: number;
}

const TREE_SEED = 0x5eed1a;

const COUNTRYSIDE_CLEARINGS: readonly { x: number; z: number; r: number }[] = [
  { x: -1055, z: 95, r: 17 },
  { x: -1058, z: 100, r: 13 },
  { x: -1135, z: -752, r: 9 },
  { x: -1100, z: -765, r: 8 },
  { x: -1150, z: -778, r: 8 },
  { x: -1162, z: -716, r: 8 },
  { x: -1352, z: -335, r: 18 },
  { x: -1324, z: -20, r: 14 },
  { x: -972, z: 482, r: 14 },
  { x: -1415, z: 552, r: 24 },
];

function isInCountrysideClearing(x: number, z: number): boolean {
  for (const c of COUNTRYSIDE_CLEARINGS) {
    if (Math.hypot(x - c.x, z - c.z) < c.r) return true;
  }
  return false;
}

function isNearBuilding(x: number, z: number, margin: number): boolean {
  for (const b of RURAL_BUILDINGS) {
    if (Math.abs(x - b.x) <= b.w / 2 + margin && Math.abs(z - b.z) <= b.d / 2 + margin) return true;
  }
  return false;
}

function inField(x: number, z: number, margin: number): boolean {
  for (const f of RURAL_FIELDS) {
    if (x >= f.x0 - margin && x <= f.x1 + margin && z >= f.z0 - margin && z <= f.z1 + margin) return true;
  }
  return false;
}

function buildTreeList(): RuralTree[] {
  const rng = mulberry32(TREE_SEED);
  const trees: RuralTree[] = [];
  const tryAdd = (x: number, z: number): void => {
    if (x < LAND_MIN_X + 12 || x > LAND_MAX_X - 8 || z < LAND_MIN_Z + 10 || z > 600) return;
    if (distanceToRuralRoad(x, z) < 3.2) return;
    if (isNearBuilding(x, z, 5)) return;
    if (inField(x, z, 2)) return;
    const lr = ((x - RURAL_LAKE.x) / (RURAL_LAKE.rx + 5)) ** 2 + ((z - RURAL_LAKE.z) / (RURAL_LAKE.rz + 5)) ** 2;
    if (lr < 1) return;
    // Aussichtspunkt und neue Umland-Orte auf dem Hügel frei halten.
    if (Math.hypot(x - RURAL_HILL.x, z - RURAL_HILL.z) < 14) return;
    if (isInCountrysideClearing(x, z)) return;
    const kind: RuralTree['kind'] = rng() < 0.62 ? 'pine' : 'leaf';
    trees.push({ x, z, kind, scale: 0.8 + rng() * 0.65 });
  };
  // 1) Wälder: Raster mit Versatz.
  for (const forest of RURAL_FORESTS) {
    const step = 10;
    for (let gx = forest.x0; gx <= forest.x1; gx += step) {
      for (let gz = forest.z0; gz <= forest.z1; gz += step) {
        const x = gx + (rng() - 0.5) * step * 0.8;
        const z = gz + (rng() - 0.5) * step * 0.8;
        if (rng() < 0.62) tryAdd(x, z);
      }
    }
  }
  // 2) Einzelbäume am Dorfrand, am See und an der Küste.
  const scatterSpots: Array<[number, number, number, number]> = [
    [-1200, -680, -900, -220],
    [-1240, -520, -1040, -360],
    [-1420, 580, -1150, 640],
    [-1240, -760, -1080, -700],
  ];
  for (const [x0, z0, x1, z1] of scatterSpots) {
    for (let gx = x0; gx <= x1; gx += 22) {
      for (let gz = z0; gz <= z1; gz += 22) {
        const x = gx + (rng() - 0.5) * 16;
        const z = gz + (rng() - 0.5) * 16;
        if (rng() < 0.35) tryAdd(x, z);
      }
    }
  }
  return trees;
}

const TREE_LIST: readonly RuralTree[] = buildTreeList();

/** Baumpositionen (deterministisch), auf `maxCount` begrenzt – für Qualitätsstufen/LOD. */
export function ruralTreePositions(maxCount: number): RuralTree[] {
  return TREE_LIST.slice(0, Math.max(0, Math.floor(maxCount)));
}

export function ruralTreeTotal(): number {
  return TREE_LIST.length;
}

/* ------------------------------------------------------------------ Leben: Personen, Tiere, Verkehr, Kisten */

export interface RuralPedPath {
  id: string;
  points: RuralPoint[];
  /** Startfortschritt 0..1 auf dem Rundweg. */
  start: number;
  speed: number;
}

export const RURAL_PED_PATHS: readonly RuralPedPath[] = [
  {
    id: 'dorf',
    points: [
      { x: -1110, z: -478 },
      { x: -1108, z: -540 },
      { x: -1104, z: -600 },
      { x: -1092, z: -640 },
      { x: -1078, z: -640 },
      { x: -1096, z: -560 },
      { x: -1106, z: -500 },
    ],
    start: 0.05,
    speed: 1.35,
  },
  {
    id: 'dorf-2',
    points: [
      { x: -1108, z: -640 },
      { x: -1090, z: -650 },
      { x: -1086, z: -560 },
      { x: -1102, z: -500 },
      { x: -1108, z: -430 },
      { x: -1110, z: -500 },
    ],
    start: 0.52,
    speed: 1.15,
  },
  {
    id: 'hof',
    points: [
      { x: -1004, z: -652 },
      { x: -978, z: -650 },
      { x: -956, z: -636 },
      { x: -940, z: -648 },
      { x: -962, z: -664 },
      { x: -986, z: -662 },
    ],
    start: 0.2,
    speed: 1.3,
  },
  {
    id: 'see',
    points: [
      { x: -1236, z: -350 },
      { x: -1250, z: -336 },
      { x: -1252, z: -314 },
      { x: -1251, z: -300 },
      { x: -1247, z: -316 },
      { x: -1242, z: -336 },
    ],
    start: 0.4,
    speed: 1.1,
  },
  {
    id: 'klippe',
    points: [
      { x: -1326, z: 636 },
      { x: -1298, z: 630 },
      { x: -1274, z: 644 },
      { x: -1296, z: 658 },
      { x: -1322, z: 654 },
    ],
    start: 0.65,
    speed: 1.25,
  },
  {
    id: 'huegel',
    points: [
      { x: -1118, z: -662 },
      { x: -1117, z: -700 },
      { x: -1121, z: -728 },
      { x: -1127, z: -742 },
      { x: -1123, z: -730 },
      { x: -1119, z: -702 },
    ],
    start: 0.15,
    speed: 1.2,
  },
  {
    id: 'landstrasse',
    points: [
      { x: -905, z: -548 },
      { x: -940, z: -549 },
      { x: -985, z: -548 },
      { x: -1020, z: -546 },
      { x: -1024, z: -558 },
      { x: -980, z: -558 },
      { x: -930, z: -557 },
      { x: -900, z: -556 },
    ],
    start: 0.33,
    speed: 1.4,
  },
  {
    id: 'wanderweg',
    points: [
      { x: -1070, z: 150 },
      { x: -1120, z: 152 },
      { x: -1180, z: 150 },
      { x: -1220, z: 152 },
      { x: -1180, z: 160 },
      { x: -1120, z: 162 },
      { x: -1070, z: 160 },
    ],
    start: 0.7,
    speed: 1.5,
  },
];

export type RuralAnimalKind = 'cow' | 'sheep' | 'dog';

export interface RuralAnimalDef {
  id: string;
  kind: RuralAnimalKind;
  x: number;
  z: number;
  /** Bewegungsradius um die Startposition (Meter). */
  radius: number;
  color: number;
}

export const RURAL_ANIMALS: readonly RuralAnimalDef[] = [
  { id: 'kuh-1', kind: 'cow', x: -936, z: -668, radius: 16, color: 0xf2efe6 },
  { id: 'kuh-2', kind: 'cow', x: -954, z: -684, radius: 14, color: 0x4a3426 },
  { id: 'kuh-3', kind: 'cow', x: -918, z: -650, radius: 13, color: 0xe8e2d2 },
  { id: 'schaf-1', kind: 'sheep', x: -1198, z: -412, radius: 14, color: 0xf4f1e8 },
  { id: 'schaf-2', kind: 'sheep', x: -1212, z: -398, radius: 13, color: 0xece8dc },
  { id: 'schaf-3', kind: 'sheep', x: -1184, z: -388, radius: 12, color: 0xf6f3ea },
  { id: 'schaf-4', kind: 'sheep', x: -1205, z: -380, radius: 12, color: 0xefeadd },
  { id: 'hund-1', kind: 'dog', x: -1004, z: -650, radius: 9, color: 0x8a5a2f },
];

export type RuralVehicleKind = 'pickup' | 'tractor' | 'minibus' | 'truck';

export interface RuralVehicleDef {
  id: string;
  kind: RuralVehicleKind;
  color: number;
  /** Startposition auf dem Rundkurs 0..1. */
  start: number;
  speed: number;
}

/** Rundkurs für den Landverkehr: Landstraße → Dorf → See → Küstenstraße → Waldstraße. */
export const RURAL_TRAFFIC_LOOP: readonly string[] = ['r1', 'r2', 'v1', 'v3', 'l1', 'l2', 'j3', 'r5', 'r4', 'w1'];

export const RURAL_TRAFFIC: readonly RuralVehicleDef[] = [
  { id: 'pickup-1', kind: 'pickup', color: 0xc23b2e, start: 0.02, speed: 10.5 },
  { id: 'traktor-1', kind: 'tractor', color: 0x2f8a3a, start: 0.17, speed: 6.2 },
  { id: 'kleinbus-1', kind: 'minibus', color: 0x3a6ea8, start: 0.33, speed: 9.5 },
  { id: 'pickup-2', kind: 'pickup', color: 0xe8e2d2, start: 0.5, speed: 11 },
  { id: 'lkw-1', kind: 'truck', color: 0xd9a441, start: 0.66, speed: 8.2 },
  { id: 'traktor-2', kind: 'tractor', color: 0xb84a2a, start: 0.84, speed: 6 },
];

/** Hofkisten (kleine Aufgabe im Dorf): einsammeln für je 60 $, alle 5 zusammen +300 $. */
export interface RuralCrateDef {
  id: string;
  label: string;
  x: number;
  z: number;
}

export const RURAL_CRATES: readonly RuralCrateDef[] = [
  { id: 'kiste-brunnen', label: 'Milchkiste am Dorfplatz', x: -1110, z: -458 },
  { id: 'kiste-hof', label: 'Heukiste am Bauernhof', x: -1008, z: -650 },
  { id: 'kiste-steg', label: 'Angelkiste am Steg', x: -1250, z: -300 },
  { id: 'kiste-huegel', label: 'Aussichtskiste auf dem Hügel', x: -1130, z: -742 },
  { id: 'kiste-strand', label: 'Strandkorb an der Klippenküste', x: -1322, z: 640 },
];

export const RURAL_CRATE_CASH = 60;
export const RURAL_CRATE_BONUS = 300;

export interface RuralSignDef {
  x: number;
  z: number;
  yaw: number;
  title: string;
  subtitle: string;
}

export const RURAL_SIGNS: readonly RuralSignDef[] = [
  { x: -806, z: -546, yaw: 0, title: 'Kiefernbrunn', subtitle: 'Landstraße · 1 km' },
  { x: -806, z: 148, yaw: 0, title: 'Klippenküste', subtitle: 'Küstenstraße · 6 km' },
  { x: -1104, z: -466, yaw: 0, title: 'Kiefernbrunn', subtitle: 'Hofladen · Stube · Kapelle' },
  { x: -1262, z: -352, yaw: 0, title: 'Kiefernsee', subtitle: 'Steg · Rastplatz' },
  { x: -1312, z: 638, yaw: 0, title: 'Klippenküste', subtitle: 'Strand · Aussicht' },
  { x: -976, z: -694, yaw: 0, title: 'Hofladen', subtitle: 'Frisch vom Hof' },
];

/** Geländepunkt auf dem Rundkurs inkl. rechtem Fahrstreifen-Versatz (für NPC-Fahrzeuge). */
export interface RuralLoopSample {
  x: number;
  z: number;
  heading: number;
  length: number;
}

export function buildTrafficLoop(): { samples: RuralPoint[]; length: number; cumulative: number[] } {
  const raw: RuralPoint[] = RURAL_TRAFFIC_LOOP.map((id) => nodePoint(id));
  // Rundkurs schließen: letzter Knoten → erster Knoten.
  const closed = [...raw, raw[0]!];
  const samples: RuralPoint[] = [];
  const cumulative: number[] = [];
  let total = 0;
  for (let i = 0; i < closed.length - 1; i += 1) {
    const a = closed[i]!;
    const b = closed[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    // Rechtsversatz (Rechtsverkehr): Fahrtrichtung (dx, dz) → rechts ist (dz, -dx) normalisiert? 
    // In X/Z mit X=Ost, Z=Süd: Blick nach +Z → rechts ist -X. Also rechts = (-dz, dx) / len? 
    // Prüfe: Fahrt +Z (dx=0,dz=1) → rechts = (-1, 0) = -X. Passt.
    const rx = -dz / len;
    const rz = dx / len;
    const offset = 2.2;
    samples.push({ x: a.x + rx * offset, z: a.z + rz * offset });
    cumulative.push(total);
    total += len;
  }
  samples.push({ ...samples[0]! });
  cumulative.push(total);
  return { samples, length: total, cumulative };
}

export function sampleTrafficLoop(t: number, loop = buildTrafficLoop()): RuralLoopSample {
  const total = loop.length;
  const wrapped = ((t % 1) + 1) % 1;
  const target = wrapped * total;
  let i = 0;
  while (i < loop.cumulative.length - 2 && loop.cumulative[i + 1]! < target) i += 1;
  const a = loop.samples[i]!;
  const b = loop.samples[i + 1]!;
  const segStart = loop.cumulative[i]!;
  const segLen = Math.max(0.001, loop.cumulative[i + 1]! - segStart);
  const f = clamp((target - segStart) / segLen, 0, 1);
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    heading: Math.atan2(b.x - a.x, b.z - a.z),
    length: total,
  };
}

/** Nächster Punkt auf dem Landstraßennetz (für Tests/Debug). */
export function nearestRuralNode(x: number, z: number): { id: string; x: number; z: number; dist: number } {
  let best = { id: 'r0', x: RURAL_NODES.r0!.x, z: RURAL_NODES.r0!.z, dist: Infinity };
  for (const [id, node] of Object.entries(RURAL_NODES)) {
    const d = Math.hypot(node.x - x, node.z - z);
    if (d < best.dist) best = { id, x: node.x, z: node.z, dist: d };
  }
  return best;
}

/** Grafikkanten des Landstraßennetzes (für roadGraph.ts). */
export interface RuralGraphEdgeDef {
  id: string;
  from: string;
  to: string;
  roadId: string;
  roadName: string;
  surface: RuralRoadSurface;
  width: number;
  speedLimit: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

const CITY_ATTACH_COORDS: Readonly<Record<string, RuralPoint>> = {
  'n_-720_-560': { x: -720, z: -560 },
  'n_-720_160': { x: -720, z: 160 },
};

export function ruralGraphEdges(): RuralGraphEdgeDef[] {
  const out: RuralGraphEdgeDef[] = [];
  const roadById = new Map(RURAL_ROADS.map((r) => [r.id, r]));
  for (const road of RURAL_ROADS) {
    for (let i = 0; i < road.nodes.length - 1; i += 1) {
      const fromId = road.nodes[i]!;
      const toId = road.nodes[i + 1]!;
      const a = nodePoint(fromId);
      const b = nodePoint(toId);
      out.push({
        id: `rural:${road.id}:${i}`,
        from: fromId,
        to: toId,
        roadId: road.id,
        roadName: road.name,
        surface: road.surface,
        width: road.width,
        speedLimit: road.speedLimit,
        fromX: a.x,
        fromZ: a.z,
        toX: b.x,
        toZ: b.z,
      });
    }
  }
  for (const att of RURAL_ATTACHMENTS) {
    const road = roadById.get(att.roadId)!;
    const city = CITY_ATTACH_COORDS[att.cityNode]!;
    const rural = nodePoint(att.ruralNode);
    out.push({
      id: `rural:${att.roadId}:attach-${att.cityNode}`,
      from: att.cityNode,
      to: att.ruralNode,
      roadId: road.id,
      roadName: road.name,
      surface: road.surface,
      width: road.width,
      speedLimit: road.speedLimit,
      fromX: city.x,
      fromZ: city.z,
      toX: rural.x,
      toZ: rural.z,
    });
  }
  return out;
}
