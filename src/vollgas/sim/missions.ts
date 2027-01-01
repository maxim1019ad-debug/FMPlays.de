/**
 * Vollgas v0.6: Aufträge, Geld, Bestzeiten und Fortschritt.
 * Reine Logik ohne Three.js, damit Belohnungen, Sterne, Drift-Punkte, Combo und
 * Speichern/Laden testbar sind. Die Engine zeichnet nur Ringe, Pfeile und die Schanze.
 */
import { pointAtDistance, nearestOnTrack } from './track.ts';
import { racePrize, raceStartPose, starsForRacePlace, type RaceLevel, type RaceRouteId } from './race.ts';
import { bergPoseAt } from './berg.ts';
import { getStuntRamp, type StuntMode, type StuntRampId } from './stuntpark.ts';

export type MissionType = 'race' | 'duel' | 'drift' | 'delivery' | 'stunt' | 'rennen' | 'escape' | 'courier';
export type MissionLevel = 'leicht' | 'mittel' | 'hart';
export type Medal = 'bronze' | 'silber' | 'gold';

export interface MissionDef {
  id: string;
  name: string;
  type: MissionType;
  level: MissionLevel;
  /** Belohnung in Geld (ohne Tages-Bonus). */
  reward: number;
  /** So viele Sterne müssen gesammelt sein, damit der Auftrag sichtbar ist. */
  requiredStars: number;
  brief: string;
  /** Start auf der Runde (Bogenlänge in Metern). */
  startS: number;
  /** Checkpoints für Zeitrennen und Duell (Bogenlänge). */
  checkpointsS: number[];
  /** Zeitlimit in Sekunden (Zeitrennen, Duell, Lieferung, Stunt, Drift). */
  timeLimit: number;
  /** Schwellen: bei Zeitaufträgen Sekunden (kleiner ist besser), sonst Punkte oder Meter. */
  gold: number;
  silver: number;
  bronze: number;
  /** Nur Drift: Zielpunktzahl (mindestens Bronze). */
  targetPoints?: number;
  /** Nur Lieferung: Ziel und Mindest-Ladung in Prozent. */
  destination?: { x: number; z: number; name: string };
  /** Nur Kurierhatz (v1.20): vier feste Lieferpunkte in Reihenfolge (in checkpoints). */
  minCargo?: number;
  /** Nur Duell: Grundtempo des Gegners in m/s. */
  opponentBase?: number;
  /** Nur Stunt: Ort der Schanze (Bogenlänge) und Start davor. */
  rampS?: number;
  /** Viertel-Aufträge (v1.0): eigener Startplatz statt Start auf der Runde. */
  start?: { x: number; z: number; yaw: number };
  /** Viertel-Aufträge: Checkpoints als freie Punkte (statt Bogenlänge auf der Runde). */
  checkpoints?: ReadonlyArray<{ x: number; z: number }>;
  /** Rennen (v1.4): Strecke, Rundenzahl und Gegnerstärke. */
  raceTrack?: RaceRouteId;
  laps?: number;
  raceLevel?: RaceLevel;
  /** v1.27: Meisterschafts-Rennen (Liga und Rennen 0..2); nicht in MISSIONS gelistet. */
  championship?: { leagueId: 'stadt' | 'hafen' | 'berg' | 'autobahn'; raceIndex: number };
  /** Stuntpark (v1.22): Art des Stunt-Auftrags und welche Schanze zaehlt. */
  stuntMode?: StuntMode;
  rampId?: StuntRampId;
  requiredJumps?: number;
  minFlightTime?: number;
}

/** Schanze am östlichen Stadtrand (auf der Geraden zwischen Nord- und Ostkurve). */
export const STUNT_RAMP_S = 215;
export const STUNT_RAMP = (() => {
  const p = pointAtDistance(STUNT_RAMP_S);
  return { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz, height: 1.05, width: 3.8, length: 5.2 };
})();

/** Startplatz auf der Runde: auf der rechten Fahrspur, Blick in Fahrtrichtung. */
export function poseAtS(s: number, lane = 2.6, yawOffset = 0): { x: number; z: number; yaw: number } {
  const p = pointAtDistance(s);
  return { x: p.x + p.nx * lane, z: p.z + p.nz * lane, yaw: Math.atan2(p.tx, p.tz) + yawOffset };
}

const PASS_KURIER_START = bergPoseAt(60);
const PASS_KURIER_CHECKS = [190, 350, 700, 900].map((s) => {
  const p = bergPoseAt(s);
  return { x: p.x, z: p.z };
});

export const MISSIONS: readonly MissionDef[] = [
  {
    id: 'rundkurs',
    name: 'Rundkurs am Stadtrand',
    type: 'race',
    level: 'leicht',
    reward: 450,
    requiredStars: 0,
    brief: 'Sieben Ringe auf der Nordrunde. Bleib am Gas, die Uhr läuft.',
    startS: 20,
    checkpointsS: [80, 140, 200, 260, 320, 380, 440],
    timeLimit: 26,
    gold: 18.5,
    silver: 21.5,
    bronze: 26,
  },
  {
    id: 'duell-nord',
    name: 'Duell auf der Nordgeraden',
    type: 'duel',
    level: 'leicht',
    reward: 600,
    requiredStars: 0,
    brief: 'Ein Gegner fährt die gleiche Strecke. Komm vor ihm ins Ziel.',
    startS: 60,
    checkpointsS: [120, 180, 240, 300, 360],
    timeLimit: 24,
    gold: 17,
    silver: 19.5,
    bronze: 24,
    opponentBase: 22.2,
  },
  {
    id: 'lieferung-allee',
    name: 'Lieferung an die Allee',
    type: 'delivery',
    level: 'leicht',
    reward: 500,
    requiredStars: 0,
    brief: 'Heiße Fracht bis ans Ende der Allee. Jeder harte Crash kostet Zeit und Ladung.',
    startS: 40,
    checkpointsS: [],
    timeLimit: 24,
    gold: 14.5,
    silver: 17.5,
    bronze: 24,
    destination: { x: -58, z: 48.5, name: 'Allee-Süd' },
    minCargo: 70,
  },
  {
    id: 'drift-platz',
    name: 'Drift auf dem Platz',
    type: 'drift',
    level: 'mittel',
    reward: 900,
    requiredStars: 2,
    brief: '60 Sekunden Querschlupf auf dem Platz. Combo steigt, solange du keinen Crash baust.',
    startS: 0,
    checkpointsS: [],
    timeLimit: 60,
    gold: 4200,
    silver: 3000,
    bronze: 2000,
    targetPoints: 2000,
  },
  {
    id: 'stunt-schanze',
    name: 'Sprung an der Schanze',
    type: 'stunt',
    level: 'mittel',
    reward: 1200,
    requiredStars: 2,
    brief: 'Mit Tempo über die Schanze am Stadtrand. Weit und sauber landen, sonst zählt es nicht.',
    startS: 186,
    checkpointsS: [],
    timeLimit: 45,
    gold: 34,
    silver: 24,
    bronze: 14,
    rampS: STUNT_RAMP_S,
    rampId: 'old',
  },
  {
    id: 'schanzensprung',
    name: 'Schanzensprung',
    type: 'stunt',
    level: 'mittel',
    reward: 1500,
    requiredStars: 0,
    brief: 'Mit Tempo über die 5-m-Schanze im Stuntpark. Weit springen und sauber landen – schief zählt nicht.',
    startS: 0,
    start: { x: 262, z: -34, yaw: Math.PI / 2 },
    checkpointsS: [],
    timeLimit: 50,
    gold: 40,
    silver: 32,
    bronze: 22,
    stuntMode: 'distance',
    rampId: 'large',
  },
  {
    id: 'luftshow',
    name: 'Luftshow',
    type: 'stunt',
    level: 'mittel',
    reward: 1700,
    requiredStars: 0,
    brief: 'Drei saubere Sprünge im Stuntpark mit mindestens 1,0 s Flugzeit. Jeder Sprung hebt die Combo.',
    startS: 0,
    start: { x: 262, z: -70, yaw: Math.PI / 2 },
    checkpointsS: [],
    timeLimit: 100,
    gold: 90,
    silver: 72,
    bronze: 55,
    stuntMode: 'airshow',
    requiredJumps: 3,
    minFlightTime: 1.0,
  },
  {
    id: 'container-rampe',
    name: 'Container-Rampe',
    type: 'stunt',
    level: 'mittel',
    reward: 1700,
    requiredStars: 0,
    brief: 'Über die grosse Schanze und ohne Berührung über den Containerstapel. Ein Streifer ist ein Fehlschlag.',
    startS: 0,
    start: { x: 262, z: -34, yaw: Math.PI / 2 },
    checkpointsS: [],
    timeLimit: 45,
    gold: 40,
    silver: 32,
    bronze: 22,
    stuntMode: 'container',
    rampId: 'large',
  },
  {
    id: 'stadt-sprint',
    name: 'Stadt-Sprint',
    type: 'race',
    level: 'hart',
    reward: 1500,
    requiredStars: 5,
    brief: 'Neun Ringe durch die Südkurve. Kein Fehler, keine Zeit zu verlieren.',
    startS: 470,
    checkpointsS: [520, 580, 640, 700, 760, 820, 880, 940, 1000],
    timeLimit: 30,
    gold: 22,
    silver: 25,
    bronze: 30,
  },
  {
    id: 'duell-sued',
    name: 'Duell in der Südkurve',
    type: 'duel',
    level: 'hart',
    reward: 1800,
    requiredStars: 5,
    brief: 'Der Gegner kennt die Kurven. Halte dagegen und komm zuerst an.',
    startS: 690,
    checkpointsS: [740, 780, 820, 860, 900, 940, 980],
    timeLimit: 29,
    gold: 21,
    silver: 24,
    bronze: 29,
    opponentBase: 21.5,
  },
  {
    id: 'lieferung-ost',
    name: 'Nachtlieferung ans Ostende',
    type: 'delivery',
    level: 'hart',
    reward: 2500,
    requiredStars: 5,
    brief: 'Weit weg und zerbrechlich. Zwei harte Crashes und die Ladung ist hin.',
    startS: 300,
    checkpointsS: [],
    timeLimit: 30,
    gold: 20,
    silver: 24,
    bronze: 30,
    destination: { x: 88, z: 10.6, name: 'Ostende' },
    minCargo: 70,
  },
  {
    id: 'hafenrundkurs',
    name: 'Hafenrundkurs',
    type: 'race',
    level: 'mittel',
    reward: 1300,
    requiredStars: 1,
    brief: 'Sieben Ringe zwischen den Containern im Hafen. Enge Kurven am Kai, kein Platz zum Trödeln.',
    startS: 0,
    start: { x: 296, z: 88, yaw: Math.PI / 2 },
    checkpointsS: [],
    checkpoints: [
      { x: 322, z: 104 },
      { x: 322, z: 148 },
      { x: 300, z: 170 },
      { x: 276, z: 170 },
      { x: 272, z: 140 },
      { x: 272, z: 100 },
      { x: 294, z: 88 },
    ],
    timeLimit: 30,
    gold: 19,
    silver: 23,
    bronze: 30,
  },
  {
    id: 'kai-zeitrennen',
    name: 'Zeitrennen am Kai',
    type: 'race',
    level: 'leicht',
    reward: 750,
    requiredStars: 0,
    brief: 'Fünf Ringe am Wasser entlang: erst am Kai nach Norden, dann oben zurück. Die Uhr läuft am Hafen.',
    startS: 0,
    start: { x: 276, z: 170, yaw: Math.PI / 2 },
    checkpointsS: [],
    checkpoints: [
      { x: 300, z: 170 },
      { x: 322, z: 160 },
      { x: 322, z: 126 },
      { x: 322, z: 94 },
      { x: 300, z: 88 },
    ],
    timeLimit: 20,
    gold: 11.5,
    silver: 14,
    bronze: 20,
  },
  {
    id: 'rennen-altstadt',
    name: 'Altstadt-Rennen',
    type: 'rennen',
    level: 'leicht',
    reward: 800,
    requiredStars: 0,
    brief: 'Drei Gegner, zwei Runden durch die engen Gassen. Erst im Ziel zählt der Platz.',
    startS: 0,
    checkpointsS: [],
    timeLimit: 999,
    gold: 0,
    silver: 0,
    bronze: 0,
    raceTrack: 'altstadt',
    laps: 2,
    raceLevel: 'leicht',
  },
  {
    id: 'rennen-hafen',
    name: 'Hafen-Rennen',
    type: 'rennen',
    level: 'mittel',
    reward: 1600,
    requiredStars: 1,
    brief: 'Drei Runden um den Containerhof. Drei Gegner, die auf der Geraden zupacken.',
    startS: 0,
    checkpointsS: [],
    timeLimit: 999,
    gold: 0,
    silver: 0,
    bronze: 0,
    raceTrack: 'hafen',
    laps: 3,
    raceLevel: 'mittel',
  },
  {
    id: 'rennen-stadt',
    name: 'Stadt-Rennen',
    type: 'rennen',
    level: 'hart',
    reward: 2500,
    requiredStars: 2,
    brief: 'Eine Runde auf der Stadtstrecke. Drei starke Gegner, jeder Fehler kostet den Sieg.',
    startS: 0,
    checkpointsS: [],
    timeLimit: 999,
    gold: 0,
    silver: 0,
    bronze: 0,
    raceTrack: 'stadt',
    laps: 1,
    raceLevel: 'hart',
  },
  {
    id: 'passjagd',
    name: 'Passjagd',
    type: 'rennen',
    level: 'mittel',
    reward: 2500,
    requiredStars: 0,
    brief: 'Eine Runde über die Passstrasse: neun Serpentinen, Tunnel und Gipfel. Drei Gegner, die in den Kehren deutlich herausnehmen.',
    startS: 0,
    checkpointsS: [],
    timeLimit: 999,
    gold: 0,
    silver: 0,
    bronze: 0,
    raceTrack: 'berg',
    laps: 1,
    raceLevel: 'mittel',
  },
  {
    id: 'gassen-sprint',
    name: 'Gassen-Sprint',
    type: 'race',
    level: 'hart',
    reward: 1900,
    requiredStars: 2,
    brief: 'Zehn Ringe durch die Altstadt: enge Gassen, Kopfsteinpflaster und der Brunnen mitten im Weg.',
    startS: 0,
    start: { x: -294, z: 64, yaw: Math.PI },
    checkpointsS: [],
    checkpoints: [
      { x: -294, z: 26 },
      { x: -294, z: 8 },
      { x: -332, z: -4 },
      { x: -352, z: 8 },
      { x: -370, z: -20 },
      { x: -370, z: -48 },
      { x: -332, z: -48 },
      { x: -294, z: -48 },
      { x: -294, z: 20 },
      { x: -294, z: 50 },
    ],
    timeLimit: 42,
    gold: 26,
    silver: 32,
    bronze: 42,
  },
  {
    id: 'fluchtfahrt',
    name: 'Fluchtfahrt',
    type: 'escape',
    level: 'mittel',
    reward: 2000,
    requiredStars: 0,
    brief: 'Erst die Polizei auf Stufe 3 reizen, dann innerhalb von 60 s wieder auf Stufe 0 kommen – ohne erwischt zu werden.',
    startS: 0,
    start: { x: 800, z: -296, yaw: -Math.PI / 2 },
    checkpointsS: [],
    timeLimit: 60,
    gold: 20,
    silver: 35,
    bronze: 60,
  },
  {
    id: 'kurierhatz',
    name: 'Kurierhatz',
    type: 'courier',
    level: 'mittel',
    reward: 1500,
    requiredStars: 0,
    brief: 'Vier Lieferpunkte in der Stadt in fester Reihenfolge. Je mehr Restzeit du hast, desto mehr Geld gibt es.',
    startS: 0,
    start: poseAtS(0, 2.6),
    checkpointsS: [],
    checkpoints: [
      { x: 199.5, z: 129.6 },
      { x: 55.7, z: -116.9 },
      { x: -133.8, z: -176.9 },
      { x: -226.7, z: 26.6 },
    ],
    timeLimit: 100,
    gold: 35,
    silver: 65,
    bronze: 100,
  },
  {
    id: 'kurier-pass',
    name: 'Passkurier',
    type: 'courier',
    level: 'leicht',
    reward: 800,
    requiredStars: 0,
    brief: 'Vier Lieferpunkte auf der Passstrasse: Berg, Tunnel und Gipfel. Je mehr Restzeit du hast, desto mehr Geld gibt es.',
    startS: 0,
    start: { x: PASS_KURIER_START.x, z: PASS_KURIER_START.z, yaw: PASS_KURIER_START.yaw },
    checkpointsS: [],
    checkpoints: PASS_KURIER_CHECKS,
    timeLimit: 160,
    gold: 80,
    silver: 120,
    bronze: 160,
  },
];

export function getMission(id: string): MissionDef | undefined {
  return MISSIONS.find((m) => m.id === id);
}

/** Rennen: Preisgeld und Sterne nach Platz (für HUD und Tests). */
export { racePrize, starsForRacePlace };

export function totalStars(progress: Progress): number {
  let sum = 0;
  for (const m of MISSIONS) sum += progress.best[m.id]?.stars ?? 0;
  return sum;
}

/** Ist der Auftrag bei diesem Sternestand schon freigeschaltet? */
export function isMissionUnlocked(def: MissionDef, stars: number): boolean {
  return stars >= def.requiredStars;
}

/** Aufträge, die bei diesem Sternestand freigeschaltet sind. */
export function visibleMissions(stars: number): MissionDef[] {
  return MISSIONS.filter((m) => isMissionUnlocked(m, stars));
}

/** Aufträge, die bei diesem Sternestand noch gesperrt sind. */
export function lockedMissions(stars: number): MissionDef[] {
  return MISSIONS.filter((m) => !isMissionUnlocked(m, stars));
}

/** Nächste Stufe: wie viele Sterne fehlen bis zum nächsten versteckten Auftrag. */
export function nextUnlock(stars: number): { requiredStars: number; missing: number } | null {
  let next: number | null = null;
  for (const m of MISSIONS) {
    if (m.requiredStars > stars && (next === null || m.requiredStars < next)) next = m.requiredStars;
  }
  return next === null ? null : { requiredStars: next, missing: next - stars };
}

// ---------- Sterne, Medaillen, Belohnung ----------

export function starsForTime(time: number, gold: number, silver: number, limit: number): number {
  if (!Number.isFinite(time) || time > limit) return 0;
  if (time <= gold) return 3;
  if (time <= silver) return 2;
  return 1;
}

export function starsForScore(score: number, bronze: number, silver: number, gold: number): number {
  if (!Number.isFinite(score) || score < bronze) return 0;
  if (score >= gold) return 3;
  if (score >= silver) return 2;
  return 1;
}

export function medalForStars(stars: number): Medal | null {
  if (stars >= 3) return 'gold';
  if (stars === 2) return 'silber';
  if (stars === 1) return 'bronze';
  return null;
}

/** Belohnung: nur bei Erfolg, Tagesauftrag zahlt doppelt. */
export function moneyForResult(mission: MissionDef, success: boolean, daily = false): number {
  if (!success) return 0;
  return Math.round(mission.reward * (daily ? 2 : 1));
}

/** Kurierhatz (v1.20): Belohnung nach Restzeit, mindestens 150 €, Tages-Auftrag doppelt. */
export function courierPayout(reward: number, remaining: number, limit: number, daily = false): number {
  const share = Math.min(1, Math.max(0, remaining / Math.max(1, limit)));
  return Math.round(Math.max(150, reward * share) * (daily ? 2 : 1));
}

// ---------- Fortschritt: Geld und Bestzeiten (localStorage) ----------

export const PROGRESS_STORAGE_KEY = 'fmplays_vollgas_progress_v1';

export interface BestEntry {
  stars: number;
  /** Beste Zeit in Sekunden (Zeitrennen, Duell, Lieferung). */
  time?: number;
  /** Beste Punktzahl (Drift). */
  points?: number;
  /** Beste Weite in Metern (Stunt). */
  distance?: number;
  /** Bester Platz im Rennen (1..4). */
  place?: number;
  medal?: Medal;
  runs: number;
}

export interface Progress {
  money: number;
  best: Record<string, BestEntry>;
}

export function emptyProgress(): Progress {
  return { money: 0, best: {} };
}

export function parseProgress(raw: string | null): Progress {
  if (!raw) return emptyProgress();
  try {
    const data = JSON.parse(raw) as { money?: unknown; best?: unknown };
    const money = typeof data.money === 'number' && Number.isFinite(data.money) ? Math.max(0, Math.floor(data.money)) : 0;
    const best: Record<string, BestEntry> = {};
    if (data.best && typeof data.best === 'object') {
      for (const [id, value] of Object.entries(data.best as Record<string, unknown>)) {
        if (!getMission(id) || !value || typeof value !== 'object') continue;
        const v = value as Record<string, unknown>;
        const entry: BestEntry = {
          stars: clampInt(v.stars, 0, 3),
          runs: clampInt(v.runs, 0, 100000),
        };
        if (typeof v.time === 'number' && Number.isFinite(v.time) && v.time > 0) entry.time = v.time;
        if (typeof v.points === 'number' && Number.isFinite(v.points) && v.points > 0) entry.points = v.points;
        if (typeof v.distance === 'number' && Number.isFinite(v.distance) && v.distance > 0) entry.distance = v.distance;
        if (typeof v.place === 'number' && Number.isFinite(v.place)) entry.place = clampInt(v.place, 1, 4);
        const medal = medalForStars(entry.stars);
        if (medal) entry.medal = medal;
        best[id] = entry;
      }
    }
    return { money, best };
  } catch {
    return emptyProgress();
  }
}

export function serializeProgress(progress: Progress): string {
  return JSON.stringify({ v: 1, money: progress.money, best: progress.best });
}

function clampInt(value: unknown, lo: number, hi: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.min(hi, Math.max(lo, n));
}

export interface FinishPayload {
  missionId: string;
  success: boolean;
  stars: number;
  timeUsed?: number;
  points?: number;
  distance?: number;
  cargo?: number;
  /** Rennen: Platz 1..4 und ausgezahltes Preisgeld. */
  place?: number;
  prize?: number;
  /** v1.24: Anzahl der Wandkorrekturen im Rennen (für die Tages-Challenge). */
  wallCorrections?: number;
  /** v1.27: Zielreihenfolge im Rennen (Gegner 0..2, Spieler 3) für die Meisterschaftstabelle. */
  order?: number[];
  /** v1.27: Meisterschafts-Rennen (Liga und Rennen 0..2). */
  championship?: { leagueId: 'stadt' | 'hafen' | 'berg' | 'autobahn'; raceIndex: number };
  reason?: string;
  /** Auftrag war der Tages-Auftrag (zahlt doppelt). */
  daily?: boolean;
  /** Kurierhatz: Restzeit in Sekunden und ausgezahlte Belohnung. */
  remaining?: number;
  reward?: number;
}

export interface AppliedResult {
  progress: Progress;
  reward: number;
  stars: number;
  record: boolean;
  medal: Medal | null;
}

/** Geld hübsch mit deutschem Tausenderpunkt, z. B. "1.250 €". */
export function formatMoney(value: number): string {
  const n = Math.max(0, Math.round(value));
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} €`;
}

/** Schreibt Erfolg in den Fortschritt: Geld gutschreiben, Bestzeit/Punkte/Weite nur verbessern. */
export function applyMissionResult(progress: Progress, mission: MissionDef, result: FinishPayload, daily = false): AppliedResult {
  if (mission.type === 'rennen') {
    // Rennen: jedes Ziel zahlt Preisgeld nach Platz (4. Platz = Trostgeld), Bestzeit und bester Platz werden gespeichert.
    if (!result.success || !result.place || result.place < 1) {
      return { progress, reward: 0, stars: 0, record: false, medal: null };
    }
    const place = clampInt(result.place, 1, 4);
    const reward = racePrize(mission.reward, place, daily);
    const prev = progress.best[mission.id];
    const entry: BestEntry = prev ? { ...prev } : { stars: 0, runs: 0 };
    let record = !prev;
    if (entry.place === undefined || place < entry.place) {
      if (entry.place !== undefined) record = true;
      entry.place = place;
    }
    const time = result.timeUsed ?? 0;
    if (time > 0 && (entry.time === undefined || time < entry.time)) {
      if (entry.time !== undefined) record = true;
      entry.time = time;
    }
    const stars = starsForRacePlace(place);
    if (stars > entry.stars) {
      entry.stars = stars;
      if (prev) record = true;
    }
    entry.runs += 1;
    entry.medal = medalForStars(entry.stars) ?? undefined;
    const best = { ...progress.best, [mission.id]: entry };
    return {
      progress: { money: progress.money + reward, best },
      reward,
      stars,
      record,
      medal: medalForStars(stars),
    };
  }
  if (!result.success || result.stars <= 0) {
    return { progress, reward: 0, stars: 0, record: false, medal: null };
  }
  const reward = mission.type === 'courier'
    ? Math.max(0, Math.round(result.reward ?? moneyForResult(mission, true, daily)))
    : moneyForResult(mission, true, daily);
  const prev = progress.best[mission.id];
  const stars = clampInt(result.stars, 1, 3);
  const entry: BestEntry = prev ? { ...prev } : { stars, runs: 0 };
  let record = false;
  if (!prev) record = true;
  if (stars > entry.stars) {
    entry.stars = stars;
    record = true;
  }
  if (mission.type === 'drift') {
    const points = result.points ?? 0;
    if (entry.points === undefined || points > entry.points) {
      if (entry.points !== undefined) record = true;
      entry.points = points;
    }
  } else if (mission.type === 'stunt') {
    if (mission.stuntMode === 'airshow') {
      const points = result.points ?? 0;
      if (entry.points === undefined || points > entry.points) {
        if (entry.points !== undefined) record = true;
        entry.points = points;
      }
    } else {
      const distance = result.distance ?? 0;
      if (entry.distance === undefined || distance > entry.distance) {
        if (entry.distance !== undefined) record = true;
        entry.distance = distance;
      }
    }
  } else {
    const time = result.timeUsed ?? 0;
    if (entry.time === undefined || (time > 0 && time < entry.time)) {
      if (entry.time !== undefined) record = true;
      entry.time = time;
    }
  }
  entry.runs += 1;
  entry.medal = medalForStars(entry.stars) ?? undefined;
  const best = { ...progress.best, [mission.id]: entry };
  return {
    progress: { money: progress.money + reward, best },
    reward,
    stars,
    record,
    medal: medalForStars(stars),
  };
}

/** Bucht freie Fahrt: Combo in kleines Geld umwandeln (gedeckelt, keine Inflation). */
export function bankFreeRide(progress: Progress, combo: number): { progress: Progress; amount: number } {
  const amount = freeRoamPayout(combo);
  if (amount <= 0) return { progress, amount: 0 };
  return { progress: { ...progress, money: progress.money + amount }, amount };
}

// ---------- Tages-Auftrag ----------

/** Lokales Kalenderdatum als JJJJ-MM-TT. */
export function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Gleiches Datum, gleicher Auftrag: deterministisch aus den frühen Aufträgen gewählt. */
export function dailyMissionFor(key: string, missions: readonly MissionDef[] = MISSIONS): MissionDef {
  const pool = missions.filter((m) => m.requiredStars <= 2);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return pool[hash % pool.length]!;
}

// ---------- Drift-Punkte und Combo ----------

export function slipAngleDeg(lateralSpeed: number, speed: number): number {
  return (Math.atan2(Math.abs(lateralSpeed), Math.max(Math.abs(speed), 0.5)) * 180) / Math.PI;
}

/** Punkte pro Sekunde: Querschlupf über 12 Grad mal Tempo mal Combo (Deckung 2,2). */
export function driftPointsPerSecond(slipDeg: number, kmh: number, combo: number): number {
  if (slipDeg <= 12 || kmh <= 20) return 0;
  const angle = Math.min(2.2, (slipDeg - 12) / 13);
  return angle * (kmh / 3.6) * 2.2 * Math.max(1, combo);
}

/** Combo: steigt beim Driften bis 4, fällt sonst langsam auf 1, Crash setzt auf 1 zurück. */
export function driftComboStep(combo: number, drifting: boolean, crashed: boolean, dt: number): number {
  if (crashed) return 1;
  if (drifting) return Math.min(4, combo + 0.35 * dt);
  return Math.max(1, combo - 0.8 * dt);
}

// ---------- Freie Fahrt: Combo und Auszahlung ----------

export interface FreeRideSample {
  kmh: number;
  skid: number;
  drifting: boolean;
  nearMiss: boolean;
  crashed: boolean;
}

export const FREE_RIDE_MIN_COMBO = 150;

/** Combo in freier Fahrt: Speed über 100 km/h, Drift und Beinahe-Crashes; Unfall setzt auf 0. */
export function freeRideComboStep(combo: number, sample: FreeRideSample, dt: number): number {
  if (sample.crashed) return 0;
  let next = combo;
  if (sample.kmh > 100) next += ((sample.kmh - 100) / 100) * 6 * dt;
  if (sample.drifting) next += sample.skid * sample.kmh * 0.12 * dt;
  if (sample.nearMiss) next += 25;
  return Math.min(600, next);
}

/** Am Ende der Fahrt: Combo in Geld, klein und gedeckelt. */
export function freeRoamPayout(combo: number): number {
  if (!Number.isFinite(combo) || combo < FREE_RIDE_MIN_COMBO) return 0;
  return Math.min(20, Math.floor(combo / 80));
}

// ---------- Laufender Auftrag (Laufzeit-Logik) ----------

export type MissionStatus = 'idle' | 'running' | 'success' | 'failed';
export type TargetKind = 'checkpoint' | 'destination' | 'ramp' | 'none';

export interface RunSample {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  lateralSpeed: number;
  skid: number;
  /** Harter Crash in diesem Bild (Wand, Haus, Weltgrenze). */
  crashed: boolean;
  /** Fluchtfahrt (v1.20): aktuelle Fahndungsstufe und ob die Polizei gerade erwischt hat. */
  policeLevel?: number;
  busted?: boolean;
}

export interface MissionHud {
  id: string;
  name: string;
  type: MissionType;
  daily: boolean;
  status: MissionStatus;
  timeLeft: number;
  elapsed: number;
  checkpointIndex: number;
  checkpointCount: number;
  targetKind: TargetKind;
  targetX: number;
  targetZ: number;
  distance: number;
  /** Winkeldifferenz zum Ziel in Radiant: 0 = geradeaus, positiv = links, negativ = rechts. */
  bearing: number;
  points: number;
  combo: number;
  cargo: number;
  opponentX: number | null;
  opponentZ: number | null;
  opponentProgress: number;
  /** Fluchtfahrt (v1.20): aktuelle Fahndungsstufe und ob Stufe 3 schon erreicht wurde. */
  policeLevel: number;
  armed: boolean;
  /** Stuntpark (v1.22): Art, Spruenge, Mindest-Flugzeit und beste Weite im Lauf. */
  stuntMode?: StuntMode;
  jumps: number;
  jumpsNeeded: number;
  minFlightTime: number;
  bestDistance: number;
}

export interface JumpResult {
  distance: number;
  yawError: number;
  roll: number;
  /** Stuntpark (v1.22): Schanze, Flugzeit und Landungsbewertung. */
  rampId?: StuntRampId;
  flightTime?: number;
  clean?: boolean;
  hard?: boolean;
  contact?: boolean;
  clearedContainer?: boolean;
  reason?: string;
}

const wrapAngle = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};

export class MissionRun {
  def: MissionDef | null = null;
  daily = false;
  status: MissionStatus = 'idle';
  elapsed = 0;
  timeLeft = 0;
  cpIndex = 0;
  points = 0;
  combo = 1;
  cargo = 100;
  oppS = 0;
  opponentBase = 0;
  policeLevel = 0;
  escapeArmed = false;
  jumps = 0;
  bestDistance = 0;
  private escapeStart = 0;
  private lastCrashAt = -10;
  private lastTargetX = 0;
  private lastTargetZ = 0;
  private lastTargetKind: TargetKind = 'none';
  private lastDistance = 0;
  private lastBearing = 0;
  private result: FinishPayload | null = null;

  start(def: MissionDef, daily: boolean): void {
    this.def = def;
    this.daily = daily;
    this.status = 'running';
    this.elapsed = 0;
    this.timeLeft = def.timeLimit;
    this.cpIndex = 0;
    this.points = 0;
    this.combo = 1;
    this.cargo = 100;
    this.oppS = def.startS + 6;
    this.opponentBase = def.opponentBase ?? 22;
    this.policeLevel = 0;
    this.escapeArmed = false;
    this.jumps = 0;
    this.bestDistance = 0;
    this.escapeStart = 0;
    this.lastCrashAt = -10;
    this.result = null;
  }

  abort(): FinishPayload | null {
    if (this.status !== 'running' || !this.def) return null;
    this.status = 'failed';
    this.result = { missionId: this.def.id, success: false, stars: 0, reason: 'Abgebrochen' };
    return this.result;
  }

  /** Ergebnis abholen (einmal) und Auftrag beenden. Ohne Ergebnis bleibt der Auftrag stehen. */
  takeResult(): FinishPayload | null {
    if (!this.result) return null;
    const r = this.result;
    this.result = null;
    this.def = null;
    this.status = 'idle';
    return r;
  }

  private finish(success: boolean, reason?: string, extra: Partial<FinishPayload> = {}): void {
    if (!this.def || this.status !== 'running') return;
    this.status = success ? 'success' : 'failed';
    this.result = {
      missionId: this.def.id,
      success,
      stars: extra.stars ?? 0,
      timeUsed: extra.timeUsed ?? this.elapsed,
      points: extra.points,
      distance: extra.distance,
      cargo: extra.cargo ?? this.cargo,
      remaining: extra.remaining,
      reward: extra.reward,
      reason,
    };
  }

  private isHardCrash(sample: RunSample): boolean {
    if (!sample.crashed) return false;
    if (this.elapsed - this.lastCrashAt < 0.6) return false;
    this.lastCrashAt = this.elapsed;
    return true;
  }

  /** Ein Bild weiterrechnen. Gibt true zurück, wenn gerade ein Checkpoint erreicht wurde. */
  update(sample: RunSample, dt: number): boolean {
    const def = this.def;
    if (!def || this.status !== 'running') return false;
    let passedCheckpoint = false;
    this.elapsed += dt;

    // Fluchtfahrt (v1.20): erst Fahndung Stufe 3 aufbauen, dann in 60 s auf Stufe 0 – ohne Bust.
    if (def.type === 'escape') {
      this.policeLevel = sample.policeLevel ?? 0;
      this.lastTargetKind = 'none';
      this.lastDistance = 0;
      this.lastBearing = 0;
      if (!this.escapeArmed) {
        this.timeLeft = def.timeLimit;
        if (this.policeLevel >= 3) {
          this.escapeArmed = true;
          this.escapeStart = this.elapsed;
        }
        return false;
      }
      const escapeTime = Math.max(0, this.elapsed - this.escapeStart);
      this.timeLeft = Math.max(0, def.timeLimit - escapeTime);
      if (sample.busted) {
        this.finish(false, 'Erwischt – kein Entkommen', { timeUsed: escapeTime });
        return false;
      }
      if (this.policeLevel <= 0) {
        const stars = Math.max(1, starsForTime(escapeTime, def.gold, def.silver, def.timeLimit));
        this.finish(true, undefined, { stars, timeUsed: escapeTime });
        return false;
      }
      if (this.timeLeft <= 0) {
        this.finish(false, 'Zeit abgelaufen', { timeUsed: escapeTime });
      }
      return false;
    }

    this.timeLeft = Math.max(0, def.timeLimit - this.elapsed);

    if (def.type === 'drift') {
      const slip = slipAngleDeg(sample.lateralSpeed, sample.speed);
      const kmh = Math.abs(sample.speed) * 3.6;
      const drifting = slip > 12 && kmh > 20 && !sample.crashed;
      const crashed = sample.crashed && this.isHardCrash(sample);
      this.combo = driftComboStep(this.combo, drifting, crashed, dt);
      if (drifting) this.points += driftPointsPerSecond(slip, kmh, this.combo) * dt;
      this.lastTargetKind = 'none';
      this.lastDistance = 0;
      this.lastBearing = 0;
      if (this.elapsed >= def.timeLimit) {
        const stars = starsForScore(this.points, def.bronze, def.silver, def.gold);
        if (stars > 0) this.finish(true, undefined, { stars, points: Math.round(this.points) });
        else this.finish(false, 'Zielpunktzahl nicht erreicht', { points: Math.round(this.points) });
      }
      return false;
    }

    // Zeitaufträge: Zeit abgelaufen -> Fehlschlag.
    if (this.timeLeft <= 0) {
      this.finish(false, 'Zeit abgelaufen');
      return false;
    }

    if (def.type === 'race' || def.type === 'duel') {
      const target = checkpointPose(def, this.cpIndex);
      this.setTarget('checkpoint', target.x, target.z, sample);
      const hitRadius = 6.5;
      if (Math.hypot(sample.x - target.x, sample.z - target.z) <= hitRadius) {
        this.cpIndex += 1;
        passedCheckpoint = true;
        if (this.cpIndex >= checkpointCount(def)) {
          const stars = starsForTime(this.elapsed, def.gold, def.silver, def.timeLimit);
          this.finish(true, undefined, { stars: Math.max(1, stars), timeUsed: this.elapsed });
          return passedCheckpoint;
        }
      }
      if (def.type === 'duel') {
        // Gummiband: liegt der Gegner vorn, wird er etwas langsamer, liegt er hinten, zieht er an.
        const playerS = nearestOnTrack(sample.x, sample.z).s;
        const lead = this.oppS - playerS;
        const band = Math.max(-1, Math.min(1, lead / 60));
        const v = this.opponentBase * (1 - 0.12 * band);
        this.oppS += v * dt;
        const endS = def.checkpointsS[def.checkpointsS.length - 1]!;
        if (this.oppS >= endS && this.status === 'running') {
          this.finish(false, 'Gegner war zuerst da');
        }
      }
      return passedCheckpoint;
    }

    if (def.type === 'courier') {
      const target = checkpointPose(def, this.cpIndex);
      this.setTarget('checkpoint', target.x, target.z, sample);
      if (Math.hypot(sample.x - target.x, sample.z - target.z) <= 7.5) {
        this.cpIndex += 1;
        passedCheckpoint = true;
        if (this.cpIndex >= checkpointCount(def)) {
          const remaining = Math.max(0, def.timeLimit - this.elapsed);
          const stars = Math.max(1, starsForTime(this.elapsed, def.gold, def.silver, def.timeLimit));
          this.finish(true, undefined, {
            stars,
            timeUsed: this.elapsed,
            remaining,
            reward: courierPayout(def.reward, remaining, def.timeLimit, this.daily),
          });
        }
      }
      return passedCheckpoint;
    }

    if (def.type === 'delivery' && def.destination) {
      this.setTarget('destination', def.destination.x, def.destination.z, sample);
      if (this.isHardCrash(sample)) {
        this.cargo = Math.max(0, this.cargo - 30);
        this.elapsed += 3;
        this.timeLeft = Math.max(0, def.timeLimit - this.elapsed);
        if (this.cargo < (def.minCargo ?? 70)) {
          this.finish(false, 'Ladung gebrochen');
          return false;
        }
      }
      if (Math.hypot(sample.x - def.destination.x, sample.z - def.destination.z) <= 7.5) {
        const stars = starsForTime(this.elapsed, def.gold, def.silver, def.timeLimit);
        if (stars > 0) this.finish(true, undefined, { stars, timeUsed: this.elapsed, cargo: this.cargo });
        else this.finish(false, 'Zeit abgelaufen', { cargo: this.cargo });
      }
      return false;
    }

    if (def.type === 'stunt') {
      const ramp = def.rampId
        ? getStuntRamp(def.rampId)
        : def.stuntMode === 'airshow'
          ? getStuntRamp('medium')
          : null;
      const target = ramp ? { x: ramp.x, z: ramp.z } : poseAtS(def.rampS ?? STUNT_RAMP_S, 0);
      this.setTarget('ramp', target.x, target.z, sample);
      return false;
    }

    this.lastTargetKind = 'none';
    return false;
  }

  /** Landung der Schanze melden. */
  reportJump(j: JumpResult): void {
    const def = this.def;
    if (!def || this.status !== 'running' || def.type !== 'stunt') return;
    const mode = def.stuntMode ?? 'distance';
    // Alte Schanze und neue Park-Schanzen zaehlen nur, wenn der Auftrag sie verlangt.
    if (mode !== 'airshow' && def.rampId && j.rampId && j.rampId !== def.rampId) return;
    const distance = Math.round(j.distance * 10) / 10;
    const contact = j.contact === true;
    const hard = j.hard === true;
    const cleanByAngles = Math.abs(j.yawError) <= 0.35 && Math.abs(j.roll) <= 0.25;
    const clean = j.clean ?? (cleanByAngles && !contact && !hard);
    const flightTime = j.flightTime ?? 0;
    if (!contact) this.bestDistance = Math.max(this.bestDistance, distance);

    if (mode === 'airshow') {
      if (contact) {
        this.finish(false, 'Container berührt', { distance });
        return;
      }
      if (!clean || hard) {
        this.finish(false, j.reason ?? 'Schief gelandet', { distance });
        return;
      }
      if (flightTime + 1e-6 < (def.minFlightTime ?? 1)) {
        this.finish(false, 'Flugzeit zu kurz', { distance, points: Math.round(this.points) });
        return;
      }
      this.jumps += 1;
      this.combo = this.jumps;
      this.points += Math.max(1, Math.round(flightTime * 10)) * this.combo;
      if (this.jumps >= (def.requiredJumps ?? 3)) {
        const stars = starsForScore(this.points, def.bronze, def.silver, def.gold);
        if (stars > 0) this.finish(true, undefined, { stars, points: Math.round(this.points), distance });
        else this.finish(false, 'Punkte zu niedrig', { points: Math.round(this.points), distance });
      }
      return;
    }

    if (contact) {
      this.finish(false, 'Container berührt', { distance });
      return;
    }
    if (mode === 'container' && j.clearedContainer === false) {
      this.finish(false, 'Container nicht überquert', { distance });
      return;
    }
    if (!clean || hard) {
      this.finish(false, j.reason ?? 'Schief gelandet', { distance });
      return;
    }
    const stars = starsForScore(distance, def.bronze, def.silver, def.gold);
    if (stars <= 0) {
      this.finish(false, 'Zu kurz gesprungen', { distance });
      return;
    }
    this.finish(true, undefined, { stars, distance });
  }

  private setTarget(kind: TargetKind, x: number, z: number, sample: RunSample): void {
    this.lastTargetKind = kind;
    this.lastTargetX = x;
    this.lastTargetZ = z;
    const dx = x - sample.x;
    const dz = z - sample.z;
    this.lastDistance = Math.hypot(dx, dz);
    this.lastBearing = wrapAngle(Math.atan2(dx, dz) - sample.yaw);
  }

  /** Position des Duell-Gegners (gleiche Runde, rechte Fahrspur). */
  opponentPose(): { x: number; z: number; yaw: number } | null {
    const def = this.def;
    if (!def || def.type !== 'duel') return null;
    const p = poseAtS(this.oppS, 2.6);
    return p;
  }

  /** Kompass zum Startpunkt (vor dem Start) oder zum aktuellen Ziel. */
  hud(startPose?: { x: number; z: number } | null, player?: { x: number; z: number; yaw: number } | null): MissionHud | null {
    const def = this.def;
    if (!def) return null;
    let targetKind = this.lastTargetKind;
    let targetX = this.lastTargetX;
    let targetZ = this.lastTargetZ;
    let distance = this.lastDistance;
    let bearing = this.lastBearing;
    if (this.status === 'idle' && startPose && player) {
      targetKind = def.type === 'drift' ? 'none' : 'checkpoint';
      targetX = startPose.x;
      targetZ = startPose.z;
      const dx = targetX - player.x;
      const dz = targetZ - player.z;
      distance = Math.hypot(dx, dz);
      bearing = wrapAngle(Math.atan2(dx, dz) - player.yaw);
    }
    if (def.type === 'drift' || def.type === 'escape') targetKind = 'none';
    const opp = this.opponentPose();
    const endS = def.checkpointsS[def.checkpointsS.length - 1] ?? def.startS;
    const oppProgress = def.type === 'duel' ? Math.max(0, Math.min(1, (this.oppS - def.startS) / Math.max(1, endS - def.startS))) : 0;
    return {
      id: def.id,
      name: def.name,
      type: def.type,
      daily: this.daily,
      status: this.status,
      timeLeft: this.timeLeft,
      elapsed: this.elapsed,
      checkpointIndex: this.cpIndex,
      checkpointCount: checkpointCount(def),
      targetKind,
      targetX,
      targetZ,
      distance,
      bearing,
      points: Math.round(this.points),
      combo: this.combo,
      cargo: this.cargo,
      opponentX: opp ? opp.x : null,
      opponentZ: opp ? opp.z : null,
      opponentProgress: oppProgress,
      policeLevel: this.policeLevel,
      armed: this.escapeArmed,
      stuntMode: def.stuntMode,
      jumps: this.jumps,
      jumpsNeeded: def.requiredJumps ?? 1,
      minFlightTime: def.minFlightTime ?? 1,
      bestDistance: Math.round(this.bestDistance * 10) / 10,
    };
  }
}

/** Anzahl der Checkpoints eines Auftrags (Runde oder freie Punkte). */
export function checkpointCount(def: MissionDef): number {
  return def.checkpoints ? def.checkpoints.length : def.checkpointsS.length;
}

/** Ziel eines Checkpoints: freie Punkte für Viertel-Aufträge, sonst Bogenlänge auf der Runde. */
export function checkpointPose(def: MissionDef, index: number): { x: number; z: number; yaw: number } {
  if (def.checkpoints) {
    const cp = def.checkpoints[Math.min(index, def.checkpoints.length - 1)]!;
    return { x: cp.x, z: cp.z, yaw: 0 };
  }
  const s = def.checkpointsS[Math.min(index, def.checkpointsS.length - 1)] ?? def.startS;
  return poseAtS(s, 0);
}

/** Ziel-Schanze eines Stunt-Auftrags (für Pfeil und Marker). */
export function missionRampPose(def: MissionDef): { x: number; z: number; yaw: number } {
  if (def.rampId) {
    const r = getStuntRamp(def.rampId);
    return { x: r.x, z: r.z, yaw: r.yaw };
  }
  if (def.type === 'stunt' && def.stuntMode === 'airshow') {
    const r = getStuntRamp('medium');
    return { x: r.x, z: r.z, yaw: r.yaw };
  }
  return poseAtS(def.rampS ?? STUNT_RAMP_S, 0);
}

/** Startplatz eines Auftrags (für Teleport und Marker). */
export function missionStartPose(def: MissionDef): { x: number; z: number; yaw: number } {
  if (def.type === 'rennen' && def.raceTrack) return raceStartPose(def.raceTrack);
  if (def.start) return def.start;
  // Drift startet auf dem offenen Platz südlich des Brunnens (nicht im Brunnen).
  if (def.type === 'drift') return { x: -58, z: 33, yaw: 0 };
  if (def.type === 'stunt') return poseAtS(def.startS, 0);
  return poseAtS(def.startS, 2.6);
}
