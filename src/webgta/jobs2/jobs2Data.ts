/**
 * Nebenjobs Runde 2 (ab v4.2): Fahrdienst, Rettungsdienst, Feuerwehr und Fischer.
 * Reine Daten/Logik ohne Three/DOM – vollständig testbar.
 *
 * - Fahrdienst: Fahrgäste mit eigenem Auto (oder Miet-Taxi) abholen/zubringen,
 *   Trinkgeld bei schneller Fahrt ohne Unfall, Streik-/Sturmlage als Extra.
 * - Rettungsdienst: Patient mit Krankenwagen abholen, EKG-/Reanimations-Minispiel
 *   (Rhythmus tippen), ins Krankenhaus bringen.
 * - Feuerwehr: Brandstellen in Stadt/Dorf mit dem Feuerwehrauto löschen,
 *   Hindernis räumen, Person retten, Ausbreitungsgefahr.
 * - Fischer: Netze/Kisten am Kiefernsee mit Pickup einsammeln und an
 *   Hofladen/Dorfkneipe liefern, Schmugglerfund als Bonus.
 */

export type Jobs2JobId = 'fahrdienst' | 'rettung' | 'feuerwehr' | 'fischer';

export type Jobs2FailReason =
  | 'timeout'
  | 'wasted'
  | 'busted'
  | 'wanted'
  | 'vehicle_destroyed'
  | 'vehicle_left'
  | 'patient_lost'
  | 'fire_spread';

export const JOBS2_FAIL_TEXTS: Readonly<Record<Jobs2FailReason, string>> = {
  timeout: 'Zeit abgelaufen',
  wasted: 'Ausgeschieden',
  busted: 'Verhaftet',
  wanted: 'Fahndung zu hoch',
  vehicle_destroyed: 'Fahrzeug zerstört',
  vehicle_left: 'Fahrzeug verlassen',
  patient_lost: 'Patient verloren – Rhythmus verfehlt',
  fire_spread: 'Feuer hat sich zu weit ausgebreitet',
};

export interface Jobs2Stop {
  x: number;
  z: number;
  radius: number;
  label: string;
}

export interface Jobs2StartDef {
  x: number;
  z: number;
  yaw: number;
  radius: number;
  label: string;
}

export interface Jobs2Def {
  id: Jobs2JobId;
  title: string;
  tagline: string;
  description: string;
  briefing: string;
  contactName: string;
  contactRole: string;
  start: Jobs2StartDef;
  /** Garantierte Mindestauszahlung auf Stufe 1 (Basis + feste Boni, ohne Zeit-/Glück-Boni). */
  baseReward: number;
  rewardLabel: string;
  color: number;
  accent: string;
}

/* ------------------------------------------------------------------ Stufen/Ränge */

export const JOBS2_ORDER: readonly Jobs2JobId[] = ['fahrdienst', 'rettung', 'feuerwehr', 'fischer'];
export const JOBS2_MAX_TIER = 3;
/** Erfolgreiche Aufträge pro Stufe bis zum Zertifikat / Aufstieg. */
export const JOBS2_RUNS_PER_TIER = 3;
export const JOBS2_TIER_MULTIPLIERS: readonly number[] = [1, 1.3, 1.6];
export const JOBS2_TIER_NAMES: readonly string[] = ['Aushilfe', 'Profi', 'Meister'];

export function isJobs2JobId(value: unknown): value is Jobs2JobId {
  return typeof value === 'string' && (JOBS2_ORDER as readonly string[]).includes(value);
}

export function jobs2PayMultiplier(tier: number): number {
  const t = Math.max(1, Math.min(JOBS2_MAX_TIER, Math.round(Number.isFinite(tier) ? tier : 1)));
  return JOBS2_TIER_MULTIPLIERS[t - 1] ?? 1;
}

/** Rangbezeichnung für Anzeige/Handy, z. B. „Stufe 2 · Profi (Zertifikat)“. */
export function jobs2RankLabel(tier: number, certificates: number): string {
  const t = Math.max(1, Math.min(JOBS2_MAX_TIER, Math.round(Number.isFinite(tier) ? tier : 1)));
  const certs = Math.max(0, Math.min(3, Math.round(Number.isFinite(certificates) ? certificates : 0)));
  const base = `Stufe ${t} · ${JOBS2_TIER_NAMES[t - 1] ?? 'Aushilfe'}`;
  return certs > 0 ? `${base} (Zertifikat)` : base;
}

/* ------------------------------------------------------------------ Startorte */

export const JOBS2_STARTS: Readonly<Record<Jobs2JobId, Jobs2StartDef>> = {
  fahrdienst: { x: -400, z: 0, yaw: 0, radius: 7, label: 'Fahrdienst-Zentrale Lindenallee' },
  rettung: { x: 160, z: 160, yaw: 0, radius: 7, label: 'Rettungswache Lagune' },
  feuerwehr: { x: 240, z: 160, yaw: Math.PI, radius: 7, label: 'Feuerwache Lagune' },
  fischer: { x: -1250, z: -345, yaw: Math.PI, radius: 7, label: 'Fischerhütte Kiefernsee' },
};

export const JOBS2_DEFS: Readonly<Record<Jobs2JobId, Jobs2Def>> = {
  fahrdienst: {
    id: 'fahrdienst',
    title: 'Fahrdienst',
    tagline: 'Fahrgäste mit dem eigenen Auto',
    description:
      'Fahre Fahrgäste mit deinem eigenen Auto (oder dem Miet-Taxi) abholen und zum Ziel bringen. Schnell und ohne Unfall = Trinkgeld. Bei Streik oder Sturm gibt es eine Extra-Fahrt und mehr Lohn.',
    briefing: 'Eigenes Auto nutzen oder Miet-Taxi nehmen, Fahrgast anfahren und anhalten.',
    contactName: 'Zentrale Lindenallee',
    contactRole: 'Fahrdienst-Vermittlung',
    start: JOBS2_STARTS.fahrdienst,
    baseReward: 265,
    rewardLabel: 'ab $265',
    color: 0x35e8c9,
    accent: '#35e8c9',
  },
  rettung: {
    id: 'rettung',
    title: 'Rettungsdienst',
    tagline: 'Patient versorgen & ins Krankenhaus',
    description:
      'Fahre mit dem Krankenwagen zum Patienten, stabilisiere ihn im Takt-Minispiel (E/Tippen) und bringe ihn im Zeitfenster ins Neon Medical Center. Mehr Takt-Treffer = mehr Lohn.',
    briefing: 'Krankenwagen steht bereit – Patient anfahren, dann Rhythmus tippen.',
    contactName: 'Rettungswache Lagune',
    contactRole: 'Leitstelle 112',
    start: JOBS2_STARTS.rettung,
    baseReward: 200,
    rewardLabel: 'ab $200',
    color: 0xff5d6c,
    accent: '#ff5d6c',
  },
  feuerwehr: {
    id: 'feuerwehr',
    title: 'Feuerwehr',
    tagline: 'Brandstelle löschen & Personen retten',
    description:
      'Fahre das Feuerwehrauto zur Brandstelle in Stadt oder Dorf, lösche mit dem Wasserwerfer, bevor sich das Feuer ausbreitet, räume das Hindernis und rette die Person.',
    briefing: 'Feuerwehrauto an der Brandstelle in Reichweite bringen – Wasserwerfer läuft automatisch.',
    contactName: 'Feuerwache Lagune',
    contactRole: 'Einsatzleitung 112',
    start: JOBS2_STARTS.feuerwehr,
    baseReward: 180,
    rewardLabel: 'ab $180',
    color: 0xff8a3d,
    accent: '#ff8a3d',
  },
  fischer: {
    id: 'fischer',
    title: 'Fischer-Lieferant',
    tagline: 'Netze & Kisten vom Kiefernsee',
    description:
      'Sammle mit dem Pickup Fischernetze und Kisten rund um den Kiefernsee ein (auch über den Hofweg/Feldweg) und liefere sie an Hofladen oder Dorfkneipe. Manchmal steckt ein Schmugglerfund im Netz.',
    briefing: 'Pickup steht an der Fischerhütte – Netze und Kisten einsammeln, dann zum Hofladen oder zur Dorfkneipe.',
    contactName: 'Fischerhütte Kiefernsee',
    contactRole: 'Fischerei Brandl',
    start: JOBS2_STARTS.fischer,
    baseReward: 240,
    rewardLabel: 'ab $240',
    color: 0x5cc8ff,
    accent: '#5cc8ff',
  },
};

/* ------------------------------------------------------------------ Fahrdienst */

export interface FahrdienstRide {
  pickup: Jobs2Stop;
  drop: Jobs2Stop;
  timeLimitSec: number;
}

export const FAHRDIENST_RIDES: readonly FahrdienstRide[] = [
  {
    pickup: { x: -160, z: 80, radius: 8, label: 'Fahrgast Kesselgasse' },
    drop: { x: 160, z: 160, radius: 9, label: 'Grand Lagoon Hotel' },
    timeLimitSec: 80,
  },
  {
    pickup: { x: 240, z: 160, radius: 8, label: 'Fahrgast Lagunenallee' },
    drop: { x: 280, z: 320, radius: 9, label: 'Lagunenstraße' },
    timeLimitSec: 70,
  },
  {
    pickup: { x: 320, z: 400, radius: 8, label: 'Fahrgast Lagunenbucht' },
    drop: { x: 160, z: 400, radius: 9, label: 'Südallee' },
    timeLimitSec: 70,
  },
];
export const FAHRDIENST_SPECIAL_RIDE: FahrdienstRide = {
  pickup: { x: 0, z: 320, radius: 8, label: 'Fahrgast Innenstadt (Andrang)' },
  drop: { x: -160, z: 240, radius: 9, label: 'Eisenkai' },
  timeLimitSec: 85,
};
export type FahrdienstSpecial = 'strike' | 'storm';
export const FAHRDIENST_SPECIAL_TEXTS: Readonly<Record<FahrdienstSpecial, string>> = {
  strike: 'Streik-Lage: Andrang – Extra-Fahrt und +50 % Lohn',
  storm: 'Sturmlage: Extra-Fahrt und +50 % Lohn',
};
export const FAHRDIENST_STOP_SPEED = 1.8;
export const FAHRDIENST_PICKUP_HOLD_SEC = 1.2;
export const FAHRDIENST_RIDE_BASE = 55;
export const FAHRDIENST_MAX_TIP = 40;
export const FAHRDIENST_ACCIDENT_TIP_PENALTY = 15;
export const FAHRDIENST_CHAIN_BONUS = 100;
export const FAHRDIENST_SPECIAL_BONUS = 120;
export const FAHRDIENST_SPECIAL_CHANCE = 0.35;
export const FAHRDIENST_JOB_VEHICLE_ID = 'cityCab90';

/** Trinkgeld: ab 40 % Restzeit, voll ab 90 %; Unfälle ziehen ab. */
export function fahrdienstTip(timeLeftSec: number, timeLimitSec: number, accidents = 0): number {
  const limit = Number.isFinite(timeLimitSec) && timeLimitSec > 0 ? timeLimitSec : 1;
  const frac = Math.max(0, Math.min(1, (Number.isFinite(timeLeftSec) ? timeLeftSec : 0) / limit));
  if (frac < 0.4) return 0;
  const raw = Math.round(Math.max(0, Math.min(1, (frac - 0.4) / 0.5)) * FAHRDIENST_MAX_TIP);
  const penalty = Math.max(0, Math.round(Number.isFinite(accidents) ? accidents : 0)) * FAHRDIENST_ACCIDENT_TIP_PENALTY;
  return Math.max(0, raw - penalty);
}

export function fahrdienstRideList(special: FahrdienstSpecial | null): readonly FahrdienstRide[] {
  return special ? [...FAHRDIENST_RIDES, FAHRDIENST_SPECIAL_RIDE] : FAHRDIENST_RIDES;
}

/* ------------------------------------------------------------------ Rettungsdienst */

export const RETTUNG_PATIENTS: readonly Jobs2Stop[] = [
  { x: 80, z: 160, radius: 8, label: 'Patient Lagunenallee' },
  { x: -320, z: 160, radius: 8, label: 'Patient Hafenrand' },
  { x: 240, z: 160, radius: 8, label: 'Patient Palmenhain' },
];
export const RETTUNG_HOSPITAL: Jobs2Stop = { x: -280, z: -240, radius: 10, label: 'Neon Medical Center' };
export const RETTUNG_JOB_VEHICLE_ID = 'ambulance';
export const RETTUNG_PICKUP_SPEED = 3;
export const RETTUNG_PICKUP_HOLD_SEC = 0.8;
/** EKG-/Reanimations-Minispiel: 4 Takte, großzügiges Zeitfenster. */
export const RETTUNG_CPR_BEATS = 4;
export const RETTUNG_CPR_BEAT_PERIOD = 1.0;
export const RETTUNG_CPR_FIRST_BEAT = 0.9;
export const RETTUNG_CPR_WINDOW = 0.3;
export const RETTUNG_CPR_MAX_MISSES = 3;
export const RETTUNG_BASE_REWARD = 160;
export const RETTUNG_STABILITY_BONUS = 80;
export const RETTUNG_TIME_BONUS = 60;
export const RETTUNG_TIME_LIMIT_SEC = 115;

/** Zeitpunkt (Sekunden im Minispiel) für Takt k (0-basiert). */
export function rettungBeatCenter(beat: number): number {
  return RETTUNG_CPR_FIRST_BEAT + beat * RETTUNG_CPR_BEAT_PERIOD;
}

/* ------------------------------------------------------------------ Feuerwehr */

export interface FeuerwehrScene {
  id: string;
  label: string;
  x: number;
  z: number;
  kind: 'car' | 'trash' | 'building';
  /** Anzahl Brände zu Beginn. */
  fires: number;
  /** Max. zusätzliche Brände durch Ausbreitung. */
  maxSpread: number;
  /** Sekunden bis zur nächsten Ausbreitung. */
  spreadSec: number;
  rescueDx: number;
  rescueDz: number;
  obstacleDx: number;
  obstacleDz: number;
}

export const FEUERWEHR_SCENES: readonly FeuerwehrScene[] = [
  {
    id: 'stadtstrasse',
    label: 'Brandstelle Stadtstraße',
    x: 160,
    z: 0,
    kind: 'car',
    fires: 2,
    maxSpread: 1,
    spreadSec: 20,
    rescueDx: -6,
    rescueDz: 3,
    obstacleDx: 5,
    obstacleDz: -3,
  },
  {
    id: 'dorfplatz',
    label: 'Brandstelle Dorfplatz Kiefernbrunn',
    x: -1120,
    z: -470,
    kind: 'building',
    fires: 3,
    maxSpread: 1,
    spreadSec: 24,
    rescueDx: -7,
    rescueDz: -2,
    obstacleDx: 6,
    obstacleDz: 4,
  },
];
export const FEUERWEHR_JOB_VEHICLE_ID = 'firetruck';
export const FEUERWEHR_SCENE_RADIUS = 18;
export const FEUERWEHR_CLEAR_RADIUS = 5.5;
export const FEUERWEHR_RESCUE_RADIUS = 5.5;
export const FEUERWEHR_CLEAR_HOLD_SEC = 1.5;
export const FEUERWEHR_RESCUE_HOLD_SEC = 1.5;
export const FEUERWEHR_BASE_REWARD = 180;
export const FEUERWEHR_TIME_BONUS = 80;
export const FEUERWEHR_NO_SPREAD_BONUS = 60;
export const FEUERWEHR_TIME_LIMIT_SEC = 170;

/** Positionen der Brände einer Szene (inkl. optionaler Ausbreitungs-Brände). */
export function feuerwehrFireSpots(scene: FeuerwehrScene, spreadCount = 0): Array<{ x: number; z: number }> {
  const spots: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < scene.fires; i += 1) {
    const angle = (i / Math.max(1, scene.fires)) * Math.PI * 2;
    spots.push({ x: scene.x + Math.cos(angle) * 3.5, z: scene.z + Math.sin(angle) * 3.5 });
  }
  for (let i = 0; i < spreadCount; i += 1) {
    const angle = Math.PI * 0.75 + i * 1.3;
    spots.push({ x: scene.x + Math.cos(angle) * 8.5, z: scene.z + Math.sin(angle) * 8.5 });
  }
  return spots;
}

/* ------------------------------------------------------------------ Fischer */

export const FISCHER_JOB_VEHICLE_ID = 'pickup90';
export const FISCHER_SPOTS: readonly Jobs2Stop[] = [
  { x: -1240, z: -360, radius: 8, label: 'Fischernetz Seebucht' },
  { x: -1000, z: -640, radius: 8, label: 'Fischkisten Feldweg-Schuppen' },
  { x: -1300, z: -200, radius: 8, label: 'Reuse Ostufer' },
];
export const FISCHER_DELIVERIES: readonly Jobs2Stop[] = [
  { x: -1000, z: -660, radius: 11, label: 'Hofladen & Scheune Kiefernbrunn' },
  { x: -1108, z: -462, radius: 11, label: 'Dorfkneipe Kiefernbrunner Stube' },
];
export const FISCHER_STOP_SPEED = 6;
export const FISCHER_COLLECT_HOLD_SEC = 0.8;
export const FISCHER_BASE_REWARD = 150;
export const FISCHER_PER_SPOT_REWARD = 30;
export const FISCHER_TIME_BONUS = 60;
export const FISCHER_SMUGGLER_BONUS = 120;
export const FISCHER_SMUGGLER_CHANCE = 0.35;
export const FISCHER_TIME_LIMIT_SEC = 130;

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface Jobs2JobProgress {
  /** Erfolgreich abgeschlossene Aufträge (wiederholbar). */
  completed: number;
  /** Aktuelle Stufe 1–3. */
  tier: number;
  /** Erfolgreiche Aufträge in der aktuellen Stufe (0–3). */
  tierProgress: number;
  /** Verdiente Zertifikate (0–3: Stufe 2, Stufe 3, Meister). */
  certificates: number;
}

export interface Jobs2Save {
  jobs: Record<Jobs2JobId, Jobs2JobProgress>;
}

export function createDefaultJobs2Save(): Jobs2Save {
  return {
    jobs: {
      fahrdienst: { completed: 0, tier: 1, tierProgress: 0, certificates: 0 },
      rettung: { completed: 0, tier: 1, tierProgress: 0, certificates: 0 },
      feuerwehr: { completed: 0, tier: 1, tierProgress: 0, certificates: 0 },
      fischer: { completed: 0, tier: 1, tierProgress: 0, certificates: 0 },
    },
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

/** Bereinigt den jobs2-Teil eines Spielstands; alte Stände ohne jobs2 bekommen Standardwerte. */
export function sanitizeJobs2Save(raw: unknown): Jobs2Save {
  const out = createDefaultJobs2Save();
  const jobsRaw = asRecord(asRecord(raw).jobs);
  for (const id of JOBS2_ORDER) {
    const src = asRecord(jobsRaw[id]);
    const completed = clampInt(src.completed, 0, 1e6, 0);
    const certificates = clampInt(src.certificates, 0, 3, 0);
    // Stufe ergibt sich aus den Zertifikaten: 0 → Stufe 1, 1 → Stufe 2, 2 oder 3 → Stufe 3.
    const tier = Math.min(JOBS2_MAX_TIER, 1 + Math.min(2, certificates));
    const tierProgress = certificates >= 3 ? 0 : clampInt(src.tierProgress, 0, JOBS2_RUNS_PER_TIER, 0);
    out.jobs[id] = { completed, tier, tierProgress, certificates };
  }
  return out;
}

/** Zählt alle verdienten Zertifikate (für Pausen-Statistik). */
export function countJobs2Certificates(save: Jobs2Save | undefined | null): number {
  if (!save) return 0;
  let total = 0;
  for (const id of JOBS2_ORDER) total += Math.max(0, Math.min(3, Math.round(save.jobs?.[id]?.certificates ?? 0)));
  return total;
}

/** Gesamtzahl erfolgreich erledigter Jobs-2-Aufträge (für Pausen-Statistik). */
export function countJobs2Completed(save: Jobs2Save | undefined | null): number {
  if (!save) return 0;
  let total = 0;
  for (const id of JOBS2_ORDER) total += Math.max(0, Math.round(save.jobs?.[id]?.completed ?? 0));
  return total;
}

/* ------------------------------------------------------------------ Handy-Modell */

export interface Jobs2PhoneJob {
  id: string;
  title: string;
  tagline: string;
  category: string;
  status: 'open' | 'active' | 'completed';
  rewardLabel: string;
  bestTimeSec: number | null;
  completedCount: number;
}

/** Handy-Einträge (IDs mit Präfix „j2-“) für die Jobs-Liste im Missionen-App-Bereich. */
export function jobs2PhoneJobList(
  save: Jobs2Save | undefined | null,
  activeId: Jobs2JobId | null = null,
): Jobs2PhoneJob[] {
  const data = save ?? createDefaultJobs2Save();
  return JOBS2_ORDER.map((id) => {
    const def = JOBS2_DEFS[id];
    const prog = data.jobs?.[id] ?? { completed: 0, tier: 1, tierProgress: 0, certificates: 0 };
    const status: Jobs2PhoneJob['status'] = activeId === id ? 'active' : prog.completed > 0 ? 'completed' : 'open';
    const pay = Math.round(def.baseReward * jobs2PayMultiplier(prog.tier));
    const certs = prog.certificates > 0 ? ` · ${prog.certificates} Zertifikat${prog.certificates > 1 ? 'e' : ''}` : '';
    return {
      id: `j2-${id}`,
      title: def.title,
      tagline: `${def.tagline} · ${jobs2RankLabel(prog.tier, prog.certificates)}${certs}`,
      category: 'job',
      status,
      rewardLabel: `ab $${pay}`,
      bestTimeSec: null,
      completedCount: prog.completed,
    };
  });
}

/** Formatiert Sekunden als M:SS (für Panel/Anzeige). */
export function formatJobs2Time(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
