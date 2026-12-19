import type { GraphicsPresetName } from '../gfx/GraphicsPresets';

/**
 * Reine Daten und Logik für das erweiterte Straßenleben (v4.6):
 * - Marktstände, Café-Tische, Zeitungsstände (feste Orte in der Stadt)
 * - Straßenmusiker, Zeitungsverkäufer, Hunde an der Leine, Passanten mit Alltagsrouten
 * - Zusatzgäste in Läden und Gebäuden (Innenräume)
 * Ohne Three/DOM, deterministisch testbar.
 */

export type StreetActorKind = 'musician' | 'newsSeller' | 'dogWalker' | 'commuter';
export type StreetClusterKind = 'market' | 'cafe' | 'newspaper';

export interface StreetPoint {
  x: number;
  z: number;
}

export interface StreetClusterDef {
  id: string;
  kind: StreetClusterKind;
  x: number;
  z: number;
  /** Drehung um Y (Bogenmaß). */
  rot: number;
  /** Farbvariante für Markisen/Stühle. */
  variant: number;
}

export interface StreetActorDef {
  id: string;
  kind: StreetActorKind;
  label: string;
  /** Anzeige-Standort (erster Routenpunkt bzw. fester Platz). */
  anchor: StreetPoint;
  /** Feste Blickrichtung für stehende Figuren. */
  facing: number;
  /** Aktive Stunden [von, bis] (0..24, darf über Mitternacht gehen). */
  activeHours: readonly [number, number];
  /** Route für laufende Figuren (mindestens 2 Punkte). Leer = steht am Anker. */
  route: readonly StreetPoint[];
  /** Ganggeschwindigkeit in Routen-Durchläufen pro Stunde (nur laufende Figuren). */
  tempo: number;
  /** Startversatz 0..1 auf der Route. */
  phase: number;
  /** Kleidungsfarbe (Hex). */
  color: number;
}

export interface AmbientGuestDef {
  /** Position als Anteil der halben Raumbreite/-tiefe (-1..1). */
  fx: number;
  fz: number;
  facing: number;
  scale: number;
  color: number;
}

/** Feste Straßen-Cluster: Marktstände, Café-Tische und Zeitungsstände. */
export const STREET_CLUSTERS: readonly StreetClusterDef[] = [
  // Altstadt / Kronenmarkt (Ränder des Marktplatzes, Weihnachtsmarkt bleibt frei)
  { id: 'altstadt-market', kind: 'market', x: -78, z: -700, rot: 0.4, variant: 0 },
  { id: 'altstadt-cafe', kind: 'cafe', x: -84, z: -652, rot: -0.5, variant: 1 },
  { id: 'altstadt-news', kind: 'newspaper', x: -8, z: -652, rot: 2.4, variant: 0 },
  // Neon Strip / Boulevard
  { id: 'neon-cafe', kind: 'cafe', x: 648, z: 18, rot: 1.2, variant: 0 },
  { id: 'neon-market', kind: 'market', x: 640, z: -112, rot: -0.3, variant: 1 },
  { id: 'neon-news', kind: 'newspaper', x: 652, z: -44, rot: -1.6, variant: 1 },
  // Palmenhain (Nähe 24/7 Späti)
  { id: 'palmen-cafe', kind: 'cafe', x: 62, z: -62, rot: 0.2, variant: 2 },
  { id: 'palmen-news', kind: 'newspaper', x: 28, z: -70, rot: 3.1, variant: 0 },
  // Lagunenpromenade
  { id: 'lagune-market', kind: 'market', x: 156, z: 436, rot: 1.9, variant: 2 },
  { id: 'lagune-cafe', kind: 'cafe', x: 196, z: 452, rot: -1.1, variant: 1 },
  // Eisenkai / Hafen
  { id: 'hafen-market', kind: 'market', x: -262, z: 590, rot: 0.9, variant: 0 },
  { id: 'hafen-cafe', kind: 'cafe', x: -202, z: 606, rot: 2.2, variant: 2 },
  // Lindenpark
  { id: 'linden-cafe', kind: 'cafe', x: -656, z: -44, rot: 0.6, variant: 0 },
  { id: 'linden-market', kind: 'market', x: -684, z: -18, rot: -0.8, variant: 1 },
];

/** Alltagsfiguren: Musiker, Zeitungsverkäufer, Hundehalter, Pendler. */
export const STREET_ACTORS: readonly StreetActorDef[] = [
  {
    id: 'musician-altstadt',
    kind: 'musician',
    label: 'Straßenmusiker am Kronenmarkt',
    anchor: { x: -18, z: -664 },
    facing: 1.9,
    activeHours: [10, 23],
    route: [],
    tempo: 0,
    phase: 0,
    color: 0xc2453d,
  },
  {
    id: 'musician-neon',
    kind: 'musician',
    label: 'Straßenmusiker am Neon Strip',
    anchor: { x: 644, z: -62 },
    facing: -1.2,
    activeHours: [12, 24],
    route: [],
    tempo: 0,
    phase: 0.3,
    color: 0x2f7fd0,
  },
  {
    id: 'musician-hafen',
    kind: 'musician',
    label: 'Straßenmusiker am Hafenkai',
    anchor: { x: -238, z: 618 },
    facing: 2.8,
    activeHours: [11, 22],
    route: [],
    tempo: 0,
    phase: 0.6,
    color: 0x7a4ec9,
  },
  {
    id: 'news-altstadt',
    kind: 'newsSeller',
    label: 'Zeitungsverkäufer Altstadt',
    anchor: { x: -6.5, z: -654 },
    facing: 2.2,
    activeHours: [6, 20],
    route: [],
    tempo: 0,
    phase: 0.1,
    color: 0xe0b23c,
  },
  {
    id: 'news-neon',
    kind: 'newsSeller',
    label: 'Zeitungsverkäufer Neon Strip',
    anchor: { x: 650.5, z: -42 },
    facing: -1.5,
    activeHours: [6, 21],
    route: [],
    tempo: 0,
    phase: 0.4,
    color: 0xd94f3d,
  },
  {
    id: 'news-palmen',
    kind: 'newsSeller',
    label: 'Zeitungsverkäufer Palmenhain',
    anchor: { x: 30, z: -72 },
    facing: 3.0,
    activeHours: [7, 19],
    route: [],
    tempo: 0,
    phase: 0.7,
    color: 0x3f8f5a,
  },
  {
    id: 'dog-altstadt',
    kind: 'dogWalker',
    label: 'Hundehalter Altstadt',
    anchor: { x: -60, z: -674 },
    facing: 0,
    activeHours: [7, 22],
    route: [
      { x: -64, z: -666 },
      { x: -30, z: -646 },
      { x: -20, z: -684 },
      { x: -58, z: -700 },
    ],
    tempo: 0.16,
    phase: 0.15,
    color: 0x4b8c5a,
  },
  {
    id: 'dog-lagune',
    kind: 'dogWalker',
    label: 'Hundehalter Lagunenpromenade',
    anchor: { x: 170, z: 448 },
    facing: 0,
    activeHours: [7, 22],
    route: [
      { x: 140, z: 430 },
      { x: 190, z: 438 },
      { x: 230, z: 470 },
      { x: 180, z: 492 },
    ],
    tempo: 0.14,
    phase: 0.5,
    color: 0xd07a3a,
  },
  {
    id: 'dog-linden',
    kind: 'dogWalker',
    label: 'Hundehalter Lindenpark',
    anchor: { x: -668, z: -38 },
    facing: 0,
    activeHours: [6, 23],
    route: [
      { x: -690, z: -42 },
      { x: -656, z: -58 },
      { x: -638, z: -28 },
      { x: -676, z: -12 },
    ],
    tempo: 0.15,
    phase: 0.8,
    color: 0x8a5cc9,
  },
  {
    id: 'commuter-palmen',
    kind: 'commuter',
    label: 'Pendler Palmenhain (Zuhause ↔ Bus ↔ Arbeit)',
    anchor: { x: 52, z: -60 },
    facing: 0,
    activeHours: [6, 22],
    route: [
      { x: 78, z: -96 },
      { x: 52, z: -74 },
      { x: 34, z: -36 },
      { x: 16, z: -72 },
      { x: 40, z: -96 },
    ],
    tempo: 0.12,
    phase: 0.2,
    color: 0x3b5b8c,
  },
  {
    id: 'commuter-neon',
    kind: 'commuter',
    label: 'Pendler Neon Heights (Zuhause ↔ Bus ↔ Arbeit)',
    anchor: { x: 642, z: -84 },
    facing: 0,
    activeHours: [6, 22],
    route: [
      { x: 656, z: -140 },
      { x: 634, z: -100 },
      { x: 646, z: -58 },
      { x: 630, z: -12 },
      { x: 654, z: -124 },
    ],
    tempo: 0.13,
    phase: 0.6,
    color: 0xa8553f,
  },
  {
    id: 'commuter-hafen',
    kind: 'commuter',
    label: 'Pendler Eisenkai (Zuhause ↔ Bus ↔ Arbeit)',
    anchor: { x: -226, z: 590 },
    facing: 0,
    activeHours: [5, 23],
    route: [
      { x: -252, z: 572 },
      { x: -224, z: 586 },
      { x: -214, z: 614 },
      { x: -246, z: 626 },
      { x: -258, z: 594 },
    ],
    tempo: 0.12,
    phase: 0.35,
    color: 0x4f7a6a,
  },
];

/** Qualitätsstufen für das Straßenleben (Handy-freundlich). */
export interface StreetLifePreset {
  maxClusters: number;
  clusterDistance: number;
  maxActors: number;
  actorDistance: number;
  detail: boolean;
}

export const STREET_LIFE_PRESETS: Readonly<Record<GraphicsPresetName, StreetLifePreset>> = {
  low: { maxClusters: 3, clusterDistance: 75, maxActors: 3, actorDistance: 65, detail: false },
  medium: { maxClusters: 5, clusterDistance: 120, maxActors: 5, actorDistance: 95, detail: true },
  high: { maxClusters: 9, clusterDistance: 170, maxActors: 8, actorDistance: 140, detail: true },
  ultra: { maxClusters: 14, clusterDistance: 220, maxActors: 12, actorDistance: 180, detail: true },
};

/** Prüft, ob eine Figur zu dieser Uhrzeit aktiv ist (auch über Mitternacht). */
export function actorActiveAt(def: StreetActorDef, hours: number): boolean {
  if (!Number.isFinite(hours)) return false;
  const h = ((hours % 24) + 24) % 24;
  const [from, to] = def.activeHours;
  if (from === to) return true;
  if (from < to) return h >= from && h < to;
  return h >= from || h < to;
}

export interface RouteSample {
  x: number;
  z: number;
  heading: number;
}

/**
 * Position auf einer Route: t = 0..1 läuft die Route ab (0 = Anfang, 1 = Ende).
 * Liefert auch die Blickrichtung entlang des Segments.
 */
export function sampleRoute(route: readonly StreetPoint[], t: number, out?: RouteSample): RouteSample | null {
  if (route.length === 0) return null;
  const target = out ?? { x: 0, z: 0, heading: 0 };
  if (route.length === 1) {
    target.x = route[0]!.x;
    target.z = route[0]!.z;
    target.heading = 0;
    return target;
  }
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < route.length - 1; i += 1) {
    const a = route[i]!;
    const b = route[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    segLengths.push(len);
    total += len;
  }
  if (total <= 1e-6) {
    target.x = route[0]!.x;
    target.z = route[0]!.z;
    target.heading = 0;
    return target;
  }
  if (t >= 1) {
    const a = route[route.length - 2]!;
    const b = route[route.length - 1]!;
    target.x = b.x;
    target.z = b.z;
    target.heading = Math.atan2(b.x - a.x, b.z - a.z);
    return target;
  }
  const clamped = Math.max(0, t);
  let remaining = clamped * total;
  for (let i = 0; i < segLengths.length; i += 1) {
    const len = segLengths[i]!;
    if (remaining <= len || i === segLengths.length - 1) {
      const a = route[i]!;
      const b = route[i + 1]!;
      const f = len > 1e-6 ? Math.min(1, remaining / len) : 0;
      target.x = a.x + (b.x - a.x) * f;
      target.z = a.z + (b.z - a.z) * f;
      target.heading = Math.atan2(b.x - a.x, b.z - a.z);
      return target;
    }
    remaining -= len;
  }
  return target;
}

/** Heben-/Senken-Parameter für laufende Figuren: 0..1 hin und zurück über die aktive Zeit. */
export function routineParam(def: StreetActorDef, hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  const [from, to] = def.activeHours;
  let span = to - from;
  if (span <= 0) span += 24;
  let offset = h - from;
  if (offset < 0) offset += 24;
  const cycle = ((offset * def.tempo + def.phase) % 1 + 1) % 1;
  // Dreieckswelle: 0 → 1 → 0, damit die Figur Hin- und Rückweg geht.
  return cycle < 0.5 ? cycle * 2 : 2 - cycle * 2;
}

/** Anzahl zusätzlicher Gäste je Innenraum (nur begehbare Läden/Gebäude). */
export const AMBIENT_GUEST_COUNTS: Readonly<Record<string, number>> = {
  workshop: 1,
  weaponShop: 2,
  ammuNeon: 2,
  foodStand: 2,
  autohaus: 2,
  lobby: 2,
  cafe: 3,
  harborBar: 3,
  shop247: 2,
  restaurant: 3,
  gasStation: 1,
  casino: 3,
  cinema: 3,
  airportTerminal: 3,
  landInn: 2,
  landRast: 2,
  // Freizeit-Innenräume (ab v4.6 auf main, hier ebenfalls mit Gästen).
  neonBowl: 3,
  billiardClub: 3,
  arcadeHall: 2,
};

/** Deterministische Zusatzgäste für einen Innenraum (Anteile der halben Raumgröße). */
export function buildAmbientGuests(interiorId: string, seed = 7): AmbientGuestDef[] {
  const count = AMBIENT_GUEST_COUNTS[interiorId] ?? 0;
  const guests: AmbientGuestDef[] = [];
  // Feste, freundliche Muster: Seiten/Frontbereiche, Theke (hinten) bleibt frei.
  const layouts: ReadonlyArray<readonly [number, number, number]> = [
    [0.62, 0.32, -2.2],
    [-0.68, 0.22, 2.4],
    [0.5, -0.28, 2.9],
    [-0.52, 0.52, 0.4],
  ];
  const palette = [0xb03a2e, 0x2f6f9e, 0x3f8f5a, 0x8a5cc9, 0xd07a3a];
  for (let i = 0; i < count; i += 1) {
    const base = layouts[i % layouts.length]!;
    const jitter = ((seed * 31 + i * 17 + interiorId.length * 13) % 11) / 100;
    guests.push({
      fx: Math.min(0.82, Math.max(-0.82, base[0] + (i % 2 === 0 ? jitter : -jitter))),
      fz: Math.min(0.7, Math.max(-0.5, base[1] + jitter * 0.5)),
      facing: base[2],
      scale: 0.9 + ((i * 7 + interiorId.length) % 5) * 0.025,
      color: palette[(i + interiorId.length) % palette.length]!,
    });
  }
  return guests;
}
