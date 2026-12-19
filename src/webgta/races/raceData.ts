import { GRAVEL_TRACK, MOUNTAIN_ROAD } from '../outskirts/mountainPlan';

/**
 * Straßenrennen (ab v6.3): sechs Strecken über Neon Bay und das Berggebiet.
 * Reine Daten/Formatierung ohne Three/DOM – vollständig testbar.
 */

export type RaceTrackId =
  | 'neon-strip'
  | 'altstadt'
  | 'bergstrasse'
  | 'tunnel'
  | 'strand'
  | 'schotter';

export type RaceTrackKind = 'Stadtrunde' | 'Bergstraße' | 'Tunnel' | 'Strandrunde' | 'Schotterpiste';

export interface RacePoint {
  x: number;
  z: number;
}

export interface RaceStartDef {
  x: number;
  z: number;
  /** Blickrichtung/Fahrtrichtung am Start (Bogenmaß, 0 = +z). */
  heading: number;
}

export interface RaceCheckpointDef {
  x: number;
  z: number;
  /** Trefferradius in Metern. */
  radius: number;
  label: string;
  /** true = Ziel-/Rundenlinie (am Startpunkt). */
  finish?: boolean;
}

export interface RaceTrackDef {
  id: RaceTrackId;
  name: string;
  shortName: string;
  kind: RaceTrackKind;
  description: string;
  color: number;
  accent: string;
  start: RaceStartDef;
  /** Geschlossener Streckenverlauf (erster Punkt = letzter Punkt, Start/Ziel). */
  path: readonly RacePoint[];
  /** Checkpoints in Fahrtrichtung; der letzte ist die Ziel-/Rundenlinie. */
  checkpoints: readonly RaceCheckpointDef[];
  defaultLaps: number;
  maxLaps: number;
  /** Basis-Belohnung für Platz 1 auf Normal. */
  baseReward: number;
  /** Vom Veranstalter gestelltes Fahrzeug. */
  providedVehicleId: string;
}

function headingBetween(a: RacePoint, b: RacePoint): number {
  return Math.atan2(b.x - a.x, b.z - a.z);
}

function points(list: readonly { x: number; z: number }[]): RacePoint[] {
  return list.map((p) => ({ x: p.x, z: p.z }));
}

/**
 * Bergstraße: Serpentinen hinauf zur Adlerwarte und auf demselben Weg zurück
 * (geschlossener Rundkurs aus Hin- und Rückweg).
 */
const MOUNTAIN_PATH: RacePoint[] = (() => {
  const out = points(MOUNTAIN_ROAD);
  return [...out, ...out.slice(0, -1).reverse()];
})();

/**
 * Schotterpiste: von der ersten Piste hinter dem Tunnel bis zur Blockhütte und
 * zurück. Die Sprungrampen liegen auf den Geraden (Sprung 1–3).
 */
const GRAVEL_POINTS = points(GRAVEL_TRACK);
const GRAVEL_OUT = GRAVEL_POINTS.slice(1);
const GRAVEL_PATH: RacePoint[] = [...GRAVEL_OUT, ...GRAVEL_OUT.slice(0, -1).reverse()];

const NEON_PATH: RacePoint[] = [
  { x: 640, z: -320 },
  { x: 640, z: 0 },
  { x: 640, z: 320 },
  { x: 720, z: 320 },
  { x: 720, z: 0 },
  { x: 720, z: -320 },
  { x: 640, z: -320 },
];

const ALTSTADT_PATH: RacePoint[] = [
  { x: 0, z: -720 },
  { x: 320, z: -720 },
  { x: 320, z: -640 },
  { x: 320, z: -560 },
  { x: 0, z: -560 },
  { x: -320, z: -560 },
  { x: -320, z: -640 },
  { x: -320, z: -720 },
  { x: 0, z: -720 },
];

const TUNNEL_PATH: RacePoint[] = [
  { x: 560, z: -160 },
  { x: 640, z: -160 },
  { x: 720, z: -160 },
  { x: 800, z: -160 },
  { x: 848, z: -160 },
  { x: 925, z: -160 },
  { x: 975, z: -160 },
  { x: 925, z: -160 },
  { x: 848, z: -160 },
  { x: 800, z: -160 },
  { x: 720, z: -160 },
  { x: 640, z: -160 },
  { x: 560, z: -160 },
];

const STRAND_PATH: RacePoint[] = [
  { x: 0, z: 480 },
  { x: 160, z: 480 },
  { x: 320, z: 480 },
  { x: 560, z: 480 },
  { x: 560, z: 560 },
  { x: 320, z: 560 },
  { x: 160, z: 560 },
  { x: 0, z: 560 },
  { x: 0, z: 480 },
];

export const RACE_TRACK_ORDER: readonly RaceTrackId[] = [
  'neon-strip',
  'altstadt',
  'bergstrasse',
  'tunnel',
  'strand',
  'schotter',
];

export const RACE_TRACK_DEFS: Readonly<Record<RaceTrackId, RaceTrackDef>> = {
  'neon-strip': {
    id: 'neon-strip',
    name: 'Neon Strip Runde',
    shortName: 'Neon Strip',
    kind: 'Stadtrunde',
    description: 'Zwei lange Geraden über den Strip, Casino und Riesenrad links liegen lassen.',
    color: 0xff5fd2,
    accent: '#ff5fd2',
    start: { x: 640, z: -320, heading: headingBetween(NEON_PATH[0]!, NEON_PATH[1]!) },
    path: NEON_PATH,
    checkpoints: [
      { x: 640, z: 0, radius: 12, label: 'Neon Strip Mitte' },
      { x: 640, z: 320, radius: 12, label: 'Neon Strip Süd' },
      { x: 720, z: 320, radius: 12, label: 'Ostufer-Kurve' },
      { x: 720, z: 0, radius: 12, label: 'Neonrad' },
      { x: 720, z: -320, radius: 12, label: 'Rückweg Nord' },
      { x: 640, z: -320, radius: 13, label: 'Ziel Neon Strip', finish: true },
    ],
    defaultLaps: 2,
    maxLaps: 3,
    baseReward: 480,
    providedVehicleId: 'kometRS',
  },
  altstadt: {
    id: 'altstadt',
    name: 'Altstadt-Runde',
    shortName: 'Altstadt',
    kind: 'Stadtrunde',
    description: 'Enge Altstadtstraßen rund um Marktplatz, Kronenturm und Ring Nord.',
    color: 0xffc76b,
    accent: '#ffc76b',
    start: { x: 0, z: -720, heading: headingBetween(ALTSTADT_PATH[0]!, ALTSTADT_PATH[1]!) },
    path: ALTSTADT_PATH,
    checkpoints: [
      { x: 320, z: -720, radius: 12, label: 'Altstadt Ost' },
      { x: 320, z: -560, radius: 12, label: 'Ring Nord' },
      { x: 0, z: -560, radius: 12, label: 'Kronenstraße' },
      { x: -320, z: -560, radius: 12, label: 'Westtor' },
      { x: -320, z: -720, radius: 12, label: 'Altstadt Nord' },
      { x: 0, z: -720, radius: 13, label: 'Ziel Altstadt', finish: true },
    ],
    defaultLaps: 2,
    maxLaps: 3,
    baseReward: 500,
    providedVehicleId: 'roadRebel',
  },
  bergstrasse: {
    id: 'bergstrasse',
    name: 'Bergstraße',
    shortName: 'Bergstraße',
    kind: 'Bergstraße',
    description: 'Serpentinen hinauf zur Adlerwarte – oben wenden und den Berg wieder hinunter.',
    color: 0xf0b95c,
    accent: '#f0b95c',
    start: { x: MOUNTAIN_PATH[0]!.x, z: MOUNTAIN_PATH[0]!.z, heading: headingBetween(MOUNTAIN_PATH[0]!, MOUNTAIN_PATH[1]!) },
    path: MOUNTAIN_PATH,
    checkpoints: [
      { ...MOUNTAIN_ROAD[1]!, radius: 10, label: 'Tunnelausgang' },
      { ...MOUNTAIN_ROAD[3]!, radius: 11, label: 'Serpentine 1' },
      { ...MOUNTAIN_ROAD[7]!, radius: 11, label: 'Mittelstation' },
      { ...MOUNTAIN_ROAD[11]!, radius: 11, label: 'Nordhang' },
      { ...MOUNTAIN_ROAD[15]!, radius: 12, label: 'Adlerwarte (Wende)' },
      { ...MOUNTAIN_ROAD[11]!, radius: 11, label: 'Abfahrt Nordhang' },
      { ...MOUNTAIN_ROAD[7]!, radius: 11, label: 'Abfahrt Mittelstation' },
      { ...MOUNTAIN_ROAD[3]!, radius: 11, label: 'Abfahrt Serpentine' },
      { ...MOUNTAIN_ROAD[1]!, radius: 10, label: 'Abfahrt Tunnelausgang' },
      { x: MOUNTAIN_PATH[0]!.x, z: MOUNTAIN_PATH[0]!.z, radius: 13, label: 'Ziel Bergstraße', finish: true },
    ],
    defaultLaps: 1,
    maxLaps: 2,
    baseReward: 550,
    providedVehicleId: 'kometRS',
  },
  tunnel: {
    id: 'tunnel',
    name: 'Bergtunnel-Sprint',
    shortName: 'Tunnel',
    kind: 'Tunnel',
    description: 'Durch den Bergtunnel bis zum Ostportal, wenden und zurück in die Stadt.',
    color: 0xffd27a,
    accent: '#ffd27a',
    start: { x: 560, z: -160, heading: headingBetween(TUNNEL_PATH[0]!, TUNNEL_PATH[1]!) },
    path: TUNNEL_PATH,
    checkpoints: [
      { x: 640, z: -160, radius: 11, label: 'Stadttor' },
      { x: 720, z: -160, radius: 11, label: 'Tunneleinfahrt' },
      { x: 848, z: -160, radius: 12, label: 'Im Bergtunnel' },
      { x: 975, z: -160, radius: 12, label: 'Tunnelausgang (Wende)' },
      { x: 848, z: -160, radius: 12, label: 'Rückweg im Tunnel' },
      { x: 720, z: -160, radius: 11, label: 'Stadteinfahrt' },
      { x: 560, z: -160, radius: 13, label: 'Ziel Tunnel', finish: true },
    ],
    defaultLaps: 1,
    maxLaps: 2,
    baseReward: 430,
    providedVehicleId: 'viperaRS',
  },
  strand: {
    id: 'strand',
    name: 'Strandrunde',
    shortName: 'Strand',
    kind: 'Strandrunde',
    description: 'Entlang der Lagunenallee, über das Südufer und die Promenade zurück.',
    color: 0x2ee6c5,
    accent: '#2ee6c5',
    start: { x: 0, z: 480, heading: headingBetween(STRAND_PATH[0]!, STRAND_PATH[1]!) },
    path: STRAND_PATH,
    checkpoints: [
      { x: 320, z: 480, radius: 12, label: 'Lagunenallee' },
      { x: 560, z: 480, radius: 12, label: 'Strandkurve' },
      { x: 560, z: 560, radius: 12, label: 'Südufer' },
      { x: 160, z: 560, radius: 12, label: 'Promenade' },
      { x: 0, z: 560, radius: 12, label: 'Weststrand' },
      { x: 0, z: 480, radius: 13, label: 'Ziel Strand', finish: true },
    ],
    defaultLaps: 2,
    maxLaps: 3,
    baseReward: 460,
    providedVehicleId: 'piratGT',
  },
  schotter: {
    id: 'schotter',
    name: 'Schotterpiste',
    shortName: 'Schotter',
    kind: 'Schotterpiste',
    description: 'Grobkorn bis zur Blockhütte, mit drei Sprungrampen auf dem Weg hin und zurück.',
    color: 0xd9a066,
    accent: '#d9a066',
    start: {
      x: GRAVEL_POINTS[1]!.x,
      z: GRAVEL_POINTS[1]!.z,
      heading: headingBetween(GRAVEL_POINTS[1]!, GRAVEL_POINTS[2]!),
    },
    path: GRAVEL_PATH,
    checkpoints: [
      { ...GRAVEL_POINTS[2]!, radius: 9, label: 'Schotterkurve' },
      { ...GRAVEL_POINTS[4]!, radius: 9, label: 'Piste Nord' },
      { ...GRAVEL_POINTS[5]!, radius: 9, label: 'Sprung 1' },
      { ...GRAVEL_POINTS[7]!, radius: 9, label: 'Kurve Hütte' },
      { ...GRAVEL_POINTS[9]!, radius: 9, label: 'Sprung 2' },
      { ...GRAVEL_POINTS[10]!, radius: 9, label: 'Waldgerade' },
      { ...GRAVEL_POINTS[12]!, radius: 9, label: 'Sprung 3' },
      { ...GRAVEL_POINTS[14]!, radius: 10, label: 'Blockhütte (Wende)' },
      { ...GRAVEL_POINTS[12]!, radius: 9, label: 'Rückweg Sprung 3' },
      { ...GRAVEL_POINTS[10]!, radius: 9, label: 'Rückweg Waldgerade' },
      { ...GRAVEL_POINTS[7]!, radius: 9, label: 'Rückweg Hüttenkurve' },
      { ...GRAVEL_POINTS[5]!, radius: 9, label: 'Rückweg Sprung 1' },
      { ...GRAVEL_POINTS[2]!, radius: 9, label: 'Rückweg Schotterkurve' },
      { x: GRAVEL_POINTS[1]!.x, z: GRAVEL_POINTS[1]!.z, radius: 11, label: 'Ziel Schotter', finish: true },
    ],
    defaultLaps: 1,
    maxLaps: 2,
    baseReward: 580,
    providedVehicleId: 'sandfloh400',
  },
};

export function isRaceTrackId(value: unknown): value is RaceTrackId {
  return typeof value === 'string' && (RACE_TRACK_ORDER as readonly string[]).includes(value);
}

export function getRaceTrack(id: RaceTrackId): RaceTrackDef {
  return RACE_TRACK_DEFS[id];
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

/** Freischaltbares Turnier-Fahrzeug (Garage-Spec-ID). */
export const RACE_TOURNAMENT_UNLOCK_VEHICLE = 'phantomX';
export const RACE_TOURNAMENT_UNLOCK_NAME = 'Phantom X';

export interface RacesSave {
  /** Bestzeit je Strecke in Sekunden (null = noch keine Zeit gefahren). */
  bestTimesSec: Record<RaceTrackId, number | null>;
  /** Abgeschlossene Rennen je Strecke. */
  completed: Record<RaceTrackId, number>;
  /** Siege je Strecke. */
  wins: Record<RaceTrackId, number>;
  /** Podiumsplätze insgesamt. */
  podiums: number;
  /** Gewonnene Turniere. */
  tournamentWins: number;
  /** Beste Turnier-Punktzahl. */
  tournamentBestPoints: number;
  /** Beendete Turniere. */
  tournamentRuns: number;
  /** Freigeschaltetes Turnierfahrzeug (Spec-ID) oder null. */
  unlockedVehicle: string | null;
}

export function createDefaultRacesSave(): RacesSave {
  const bestTimesSec = {} as Record<RaceTrackId, number | null>;
  const completed = {} as Record<RaceTrackId, number>;
  const wins = {} as Record<RaceTrackId, number>;
  for (const id of RACE_TRACK_ORDER) {
    bestTimesSec[id] = null;
    completed[id] = 0;
    wins[id] = 0;
  }
  return {
    bestTimesSec,
    completed,
    wins,
    podiums: 0,
    tournamentWins: 0,
    tournamentBestPoints: 0,
    tournamentRuns: 0,
    unlockedVehicle: null,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, n));
}

function clampTime(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return Math.min(86400, Math.round(value * 100) / 100);
}

/** Bereinigt den races-Teil eines Spielstands; alte Stände ohne Feld bekommen Standardwerte. */
export function sanitizeRacesSave(raw: unknown): RacesSave {
  const out = createDefaultRacesSave();
  const src = asRecord(raw);
  const bestRaw = asRecord(src.bestTimesSec);
  const completedRaw = asRecord(src.completed);
  const winsRaw = asRecord(src.wins);
  for (const id of RACE_TRACK_ORDER) {
    out.bestTimesSec[id] = clampTime(bestRaw[id]);
    out.completed[id] = clampInt(completedRaw[id], 0, 100000, 0);
    out.wins[id] = clampInt(winsRaw[id], 0, 100000, 0);
  }
  out.podiums = clampInt(src.podiums, 0, 1e6, 0);
  out.tournamentWins = clampInt(src.tournamentWins, 0, 1e6, 0);
  out.tournamentBestPoints = clampInt(src.tournamentBestPoints, 0, 1e6, 0);
  out.tournamentRuns = clampInt(src.tournamentRuns, 0, 1e6, 0);
  out.unlockedVehicle =
    typeof src.unlockedVehicle === 'string' && src.unlockedVehicle.length > 0
      ? src.unlockedVehicle.slice(0, 80)
      : null;
  return out;
}

/** Rennzeit lesbar formatieren: „1:23,45“ bzw. „0:42,10“. */
export function formatRaceTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '–';
  const totalCs = Math.round(seconds * 100);
  const minutes = Math.floor(totalCs / 6000);
  const secs = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${minutes}:${String(secs).padStart(2, '0')},${String(cs).padStart(2, '0')}`;
}
