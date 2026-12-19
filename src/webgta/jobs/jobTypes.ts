/**
 * Nebenjobs, Straßenrennen und der große Heist "Neon-Bank" (ab v2.7).
 * Reine Daten und Typen ohne Three/DOM – dadurch voll testbar.
 */

export type JobId =
  | 'taxi'
  | 'courier'
  | 'tow'
  | 'burglary'
  | 'race-city'
  | 'race-harbor'
  | 'race-kiez'
  | 'heist-neon';

export type JobCategory = 'job' | 'illegal' | 'race' | 'heist';
export type JobStatus = 'open' | 'active' | 'completed';

export type JobFailReason =
  | 'timeout'
  | 'wasted'
  | 'busted'
  | 'wanted'
  | 'vehicle_destroyed'
  | 'vehicle_left'
  | 'not_at_night';

export const JOB_FAIL_TEXTS: Readonly<Record<JobFailReason, string>> = {
  timeout: 'Zeit abgelaufen',
  wasted: 'Ausgeschieden',
  busted: 'Verhaftet',
  wanted: 'Fahndung zu hoch',
  vehicle_destroyed: 'Fahrzeug zerstört',
  vehicle_left: 'Fahrzeug verlassen',
  not_at_night: 'Geht nur bei Nacht (21–5 Uhr)',
};

export interface JobStopDef {
  x: number;
  z: number;
  radius: number;
  label: string;
}

export interface JobStartDef {
  x: number;
  z: number;
  yaw: number;
  radius: number;
  label: string;
}

export interface JobDef {
  id: JobId;
  category: JobCategory;
  title: string;
  tagline: string;
  description: string;
  briefing: string;
  contactName: string;
  contactRole: string;
  start: JobStartDef;
  /** Grundbelohnung bzw. Maximalbelohnung für die Anzeige. */
  reward: number;
  rewardLabel: string;
  timeLimitSec: number;
  color: number;
  accent: string;
}

/* ------------------------------------------------------------------ Fahrzeuge */

export type JobVehicleKind = 'taxi' | 'courier' | 'tow' | 'race' | 'getaway';

export interface VehicleSpecLite {
  id: string;
  name: string;
}

/** Muster für Zweirad-/Abschleppfahrzeuge, die andere Chats ergänzen können. */
const VEHICLE_PATTERNS: Readonly<Record<JobVehicleKind, RegExp>> = {
  taxi: /citycab|taxi/i,
  courier: /bike|bicycle|fahrrad|rad|scooter|roller|moped|moofa/i,
  tow: /tow|abschlepp|lkw|truck|transporter|hauler|van/i,
  race: /vipera|sport/i,
  getaway: /bronto|muscle|vipera|sport/i,
};

const VEHICLE_FALLBACKS: Readonly<Record<JobVehicleKind, string>> = {
  taxi: 'cityCab90',
  courier: 'kestrel240',
  tow: 'terraHauler',
  race: 'viperaRS',
  getaway: 'bronto440',
};

/**
 * Wählt das passende Fahrzeug aus den verfügbaren Specs. Sind die neuen Zweiräder
 * (Motorrad/Roller/Fahrrad) oder ein LKW schon da, werden sie bevorzugt; sonst
 * greift ein vorhandenes Ersatzfahrzeug, damit der Job immer fahrbar bleibt.
 */
export function pickJobVehicleId(kind: JobVehicleKind, specs: readonly VehicleSpecLite[]): string {
  const pattern = VEHICLE_PATTERNS[kind];
  const fallback = VEHICLE_FALLBACKS[kind];
  // Neue, extra passende Fahrzeuge (z. B. Motorrad/Roller/LKW) bevorzugen – der
  // Ersatzwagen zählt nicht als neues Wunschfahrzeug, auch wenn sein Name passt.
  const match = specs.find(
    (spec) => spec.id !== fallback && (pattern.test(spec.id) || pattern.test(spec.name)),
  );
  if (match) return match.id;
  if (specs.some((spec) => spec.id === fallback)) return fallback;
  return specs[0]?.id ?? fallback;
}

/* ------------------------------------------------------------------ Startorte */

export const JOB_STARTS: Readonly<Record<JobId, JobStartDef>> = {
  taxi: { x: -240, z: 80, yaw: 0, radius: 7, label: 'Taxi-Zentrale Eisenkai' },
  courier: { x: -80, z: -80, yaw: 0, radius: 7, label: 'Kurierdepot Neon Heights' },
  tow: { x: -240, z: 240, yaw: Math.PI, radius: 8, label: 'Abschlepphof Eisenkai' },
  burglary: { x: 40, z: -80, yaw: -Math.PI / 2, radius: 6, label: '24/7 Späti Palmenhain' },
  'race-city': { x: 0, z: 320, yaw: Math.PI / 2, radius: 8, label: 'Stadtkurs Start – Lagunenallee' },
  'race-harbor': { x: -240, z: 560, yaw: Math.PI, radius: 8, label: 'Hafenrundkurs Start – Hafenkai' },
  'race-kiez': { x: -80, z: -240, yaw: -Math.PI / 2, radius: 8, label: 'Kiez-Sprint Start – Amselgasse' },
  'heist-neon': { x: 320, z: -80, yaw: Math.PI, radius: 8, label: 'Neon-Bank Palmenhain' },
};

/* ------------------------------------------------------------------ Job-Definitionen */

export const JOB_ORDER: readonly JobId[] = [
  'taxi',
  'courier',
  'tow',
  'burglary',
  'race-city',
  'race-harbor',
  'race-kiez',
  'heist-neon',
];

export const JOB_DEFS: Readonly<Record<JobId, JobDef>> = {
  taxi: {
    id: 'taxi',
    category: 'job',
    title: 'Nachtfahrt-Kette',
    tagline: '5 Fahrten am Stück',
    description:
      'Fahre das Taxi. Sammle 5 Fahrgäste an der Straße ein (anhalten, einsteigen lassen), bringe sie zum Ziel und kassiere Trinkgeld bei schneller Fahrt.',
    briefing: 'Fahrgast am Straßenrand einsammeln – anhalten und warten.',
    contactName: 'Taxi-Zentrale',
    contactRole: 'Vermittlung Eisenkai',
    start: JOB_STARTS.taxi,
    reward: 750,
    rewardLabel: 'bis $750',
    timeLimitSec: 90,
    color: 0x35e8c9,
    accent: '#35e8c9',
  },
  courier: {
    id: 'courier',
    category: 'job',
    title: 'Stadtkurier',
    tagline: 'Pakete per Zweirad',
    description:
      'Hol die Pakete am Kurierdepot und liefere sie mit Fahrrad oder Roller in der Stadt aus. Die Uhr läuft – bleib flott.',
    briefing: 'Paket am Kurierdepot abholen.',
    contactName: 'Kurierdepot',
    contactRole: 'Chef vom Dienst',
    start: JOB_STARTS.courier,
    reward: 640,
    rewardLabel: 'bis $640',
    timeLimitSec: 240,
    color: 0xffb347,
    accent: '#ffb347',
  },
  tow: {
    id: 'tow',
    category: 'job',
    title: 'Abschleppdienst',
    tagline: 'Panne zur Werkstatt',
    description:
      'Fahr mit dem Abschleppwagen bzw. Transporter zum liegengebliebenen Auto, kupple es an und bringe es zur Schrauberei Kalle.',
    briefing: 'Mit dem Abschleppwagen zum liegengebliebenen Auto fahren.',
    contactName: 'Schrauberei Kalle',
    contactRole: 'Werkstattmeister',
    start: JOB_STARTS.tow,
    reward: 450,
    rewardLabel: '$450',
    timeLimitSec: 180,
    color: 0xff8a3d,
    accent: '#ff8a3d',
  },
  burglary: {
    id: 'burglary',
    category: 'illegal',
    title: 'Mitternachtsbeute',
    tagline: 'Einbruch im 24/7',
    description:
      'Schleiche nachts zum 24/7 Späti, öffne die Hintertür in der Hocke (C/Strg), nimm die Beute und verschwinde zum Hehlertreff – ohne Fahndung.',
    briefing: 'Nur bei Nacht (21–5 Uhr). Geduckt zum 24/7 Späti schleichen.',
    contactName: 'Schatten',
    contactRole: 'Hehler',
    start: JOB_STARTS.burglary,
    reward: 800,
    rewardLabel: 'bis $800',
    timeLimitSec: 210,
    color: 0xb388ff,
    accent: '#b388ff',
  },
  'race-city': {
    id: 'race-city',
    category: 'race',
    title: 'Stadtkurs',
    tagline: 'Rennen durch die Innenstadt',
    description: 'Startampel, 8 Checkpoints durch die Innenstadt und 4 Konkurrenten. Platz 1–3 bringt Preisgeld, die Bestzeit wird gespeichert.',
    briefing: 'Startampel beachten – bei Grün los!',
    contactName: 'Tarek',
    contactRole: 'Rennveranstalter',
    start: JOB_STARTS['race-city'],
    reward: 1000,
    rewardLabel: 'Platz 1: $1000',
    timeLimitSec: 150,
    color: 0xffd23f,
    accent: '#ffd23f',
  },
  'race-harbor': {
    id: 'race-harbor',
    category: 'race',
    title: 'Hafenrundkurs',
    tagline: 'Rennen am Hafenkai',
    description: 'Enge Kurven am Hafen, 7 Checkpoints und 4 Konkurrenten. Platz 1–3 bringt Preisgeld, die Bestzeit wird gespeichert.',
    briefing: 'Startampel beachten – bei Grün los!',
    contactName: 'Tarek',
    contactRole: 'Rennveranstalter',
    start: JOB_STARTS['race-harbor'],
    reward: 1000,
    rewardLabel: 'Platz 1: $1000',
    timeLimitSec: 150,
    color: 0xffa53f,
    accent: '#ffa53f',
  },
  'race-kiez': {
    id: 'race-kiez',
    category: 'race',
    title: 'Kiez-Sprint',
    tagline: 'Kurzsprint durch Neon Heights',
    description: 'Kurzer, schneller Sprint über 6 Checkpoints im Kiez. Platz 1–3 bringt Preisgeld, die Bestzeit wird gespeichert.',
    briefing: 'Startampel beachten – bei Grün los!',
    contactName: 'Tarek',
    contactRole: 'Rennveranstalter',
    start: JOB_STARTS['race-kiez'],
    reward: 800,
    rewardLabel: 'Platz 1: $800',
    timeLimitSec: 120,
    color: 0xffcf5c,
    accent: '#ffcf5c',
  },
  'heist-neon': {
    id: 'heist-neon',
    category: 'heist',
    title: 'Neon-Bank',
    tagline: 'Der große Coup',
    description:
      'Großer Heist in 7 Abschnitten: Fluchtauto besorgen, Verkleidung und Werkzeug holen, vor Ort planen, Alarm auslösen, Beute nehmen und mit Fahndung und Heli zum Kontakt fliehen. Belohnung $5000 und der Vipera RS für die Garage.',
    briefing: 'Vorbereitung: Fluchtauto am Parkplatz holen und zur Bank bringen.',
    contactName: 'Mara',
    contactRole: 'Auftraggeberin',
    start: JOB_STARTS['heist-neon'],
    reward: 5000,
    rewardLabel: '$5000 + Fahrzeug',
    timeLimitSec: 480,
    color: 0x5cffa8,
    accent: '#5cffa8',
  },
};

/* ------------------------------------------------------------------ Taxi */

export interface TaxiRideDef {
  pickup: JobStopDef;
  drop: JobStopDef;
  timeLimitSec: number;
}

export const TAXI_RIDES: readonly TaxiRideDef[] = [
  { pickup: { x: -160, z: 80, radius: 8, label: 'Fahrgast Kesselgasse' }, drop: { x: 160, z: 160, radius: 9, label: 'Grand Lagoon Hotel' }, timeLimitSec: 80 },
  { pickup: { x: 240, z: 160, radius: 8, label: 'Fahrgast Lagunenallee' }, drop: { x: 280, z: 320, radius: 9, label: 'Lagunenstraße' }, timeLimitSec: 70 },
  { pickup: { x: 320, z: 400, radius: 8, label: 'Fahrgast Lagunenbucht' }, drop: { x: 160, z: 400, radius: 9, label: 'Südallee' }, timeLimitSec: 70 },
  { pickup: { x: 0, z: 320, radius: 8, label: 'Fahrgast Innenstadt' }, drop: { x: -160, z: 240, radius: 9, label: 'Eisenkai' }, timeLimitSec: 80 },
  { pickup: { x: -320, z: 320, radius: 8, label: 'Fahrgast Werftweg' }, drop: { x: -240, z: 80, radius: 9, label: 'Taxi-Zentrale' }, timeLimitSec: 80 },
];
export const TAXI_RIDE_COUNT = TAXI_RIDES.length;
export const TAXI_PICKUP_HOLD_SEC = 1.2;
export const TAXI_STOP_SPEED = 1.8;
export const TAXI_RIDE_BASE = 70;
export const TAXI_MAX_TIP = 60;
export const TAXI_CHAIN_BONUS = 250;

/** Trinkgeld: ab 40 % Restzeit gibt es Trinkgeld, ab 90 % den vollen Betrag. */
export function taxiTip(timeLeftSec: number, timeLimitSec: number): number {
  const limit = Number.isFinite(timeLimitSec) && timeLimitSec > 0 ? timeLimitSec : 1;
  const frac = Math.max(0, Math.min(1, (Number.isFinite(timeLeftSec) ? timeLeftSec : 0) / limit));
  if (frac < 0.4) return 0;
  return Math.round(Math.max(0, Math.min(1, (frac - 0.4) / 0.5)) * TAXI_MAX_TIP);
}

/* ------------------------------------------------------------------ Kurier */

export const COURIER_DEPOT: JobStopDef = { x: -80, z: -80, radius: 8, label: 'Kurierdepot' };
export const COURIER_STOPS: readonly JobStopDef[] = [
  { x: 160, z: -160, radius: 8, label: 'Paket: Neon Heights' },
  { x: 280, z: 320, radius: 9, label: 'Paket: Grand Lagoon Hotel' },
  { x: -160, z: 240, radius: 8, label: 'Paket: Eisenkai' },
  { x: 320, z: 400, radius: 9, label: 'Paket: Lagunenbucht' },
  { x: -960, z: -560, radius: 9, label: 'Paket: Kiefernbrunn' },
  // Weihnachts-Update (v3.6): Kurierstopp am Altstadt-Weihnachtsmarkt.
  { x: -41.5, z: -640, radius: 10, label: 'Paket: Weihnachtsmarkt' },
];
export const COURIER_PICKUP_HOLD_SEC = 1.0;
export const COURIER_PACKAGE_BASE = 110;
export const COURIER_PACKAGE_TIME_BONUS = 50;

/* ------------------------------------------------------------------ Abschleppdienst */

export const TOW_CAR_SPOT: JobStopDef = { x: -240, z: 400, radius: 9, label: 'Liegengebliebenes Auto' };
export const TOW_SHOP_SPOT: JobStopDef = { x: -240, z: 200, radius: 9, label: 'Schrauberei Kalle' };
export const TOW_HOOK_HOLD_SEC = 2.0;
export const TOW_STOP_SPEED = 2.5;

/* ------------------------------------------------------------------ Einbruch */

export const BURGLARY_SPOTS = {
  door: { x: 40, z: -88, radius: 4.5, label: '24/7 Späti – Hintertür' },
  fence: { x: -80, z: -240, radius: 8, label: 'Hehlertreff Amselgasse' },
} as const;
export const BURGLARY_NIGHT_START_HOUR = 21;
export const BURGLARY_NIGHT_END_HOUR = 5;
export const BURGLARY_SNEAK_HOLD_SEC = 1.5;
export const BURGLARY_LOOT_HOLD_SEC = 3.0;
export const BURGLARY_SUSPICION_SEC = 2.5;
export const BURGLARY_ALARM_HEAT = 35;
export const BURGLARY_REWARD = 650;
export const BURGLARY_STEALTH_BONUS = 150;

export function isJobNightHour(hours: number): boolean {
  if (!Number.isFinite(hours)) return false;
  const h = ((hours % 24) + 24) % 24;
  return h >= BURGLARY_NIGHT_START_HOUR || h < BURGLARY_NIGHT_END_HOUR;
}

/* ------------------------------------------------------------------ Rennen */

export const RACE_PLACE_REWARDS: readonly number[] = [1000, 750, 500];
export const RACE_FIELD_SIZE = 5;
export const RACE_COUNTDOWN_SEC = 3;

export interface RaceDef {
  id: Extract<JobId, 'race-city' | 'race-harbor' | 'race-kiez'>;
  checkpoints: readonly JobStopDef[];
  rewards: readonly number[];
}

export const RACE_DEFS: Readonly<Record<string, RaceDef>> = {
  'race-city': {
    id: 'race-city',
    checkpoints: [
      { x: 160, z: 320, radius: 10, label: 'Innenstadt Ost' },
      { x: 320, z: 320, radius: 10, label: 'Lagunenallee' },
      { x: 320, z: 160, radius: 10, label: 'Palmenhain Süd' },
      { x: 320, z: 0, radius: 10, label: 'Skyline-Allee' },
      { x: 160, z: 0, radius: 10, label: 'Neon Heights Tor' },
      { x: 0, z: 0, radius: 10, label: 'Innenstadt' },
      { x: 0, z: 160, radius: 10, label: 'Lagunenallee Nord' },
      { x: 0, z: 320, radius: 12, label: 'Ziel Stadtkurs' },
    ],
    rewards: RACE_PLACE_REWARDS,
  },
  'race-harbor': {
    id: 'race-harbor',
    checkpoints: [
      { x: -320, z: 480, radius: 10, label: 'Hafenkai West' },
      { x: -320, z: 240, radius: 10, label: 'Werftstraße' },
      { x: -240, z: 160, radius: 10, label: 'Eisenkai Nord' },
      { x: -160, z: 240, radius: 10, label: 'Lagerhaus' },
      { x: -160, z: 400, radius: 10, label: 'Südkai' },
      { x: -160, z: 560, radius: 10, label: 'Hafenpromenade' },
      { x: -240, z: 560, radius: 12, label: 'Ziel Hafenrundkurs' },
    ],
    rewards: RACE_PLACE_REWARDS,
  },
  'race-kiez': {
    id: 'race-kiez',
    checkpoints: [
      { x: -160, z: -240, radius: 9, label: 'Amselgasse' },
      { x: -240, z: -240, radius: 9, label: 'Kesselgasse' },
      { x: -240, z: -160, radius: 9, label: 'Neon Heights West' },
      { x: -160, z: -160, radius: 9, label: 'Skyline-Allee' },
      { x: -80, z: -160, radius: 9, label: 'Marktweg' },
      { x: -80, z: -240, radius: 11, label: 'Ziel Kiez-Sprint' },
    ],
    rewards: RACE_PLACE_REWARDS,
  },
};

export function isRaceJob(id: JobId): boolean {
  return id === 'race-city' || id === 'race-harbor' || id === 'race-kiez';
}

export function isJobId(value: unknown): value is JobId {
  return typeof value === 'string' && (JOB_ORDER as readonly string[]).includes(value);
}

export function raceRewardForPlace(raceId: JobId, place: number): number {
  if (!isRaceJob(raceId)) return 0;
  const rewards = RACE_DEFS[raceId]?.rewards ?? RACE_PLACE_REWARDS;
  const index = Math.round(place) - 1;
  if (!Number.isFinite(place) || index < 0 || index >= rewards.length) return 0;
  return rewards[index]!;
}

/* ------------------------------------------------------------------ Heist "Neon-Bank" */

export const HEIST_GETAWAY_SPEC_KIND = 'getaway' as const;
export const HEIST_SPOTS = {
  bank: { x: 320, z: -80, radius: 9, label: 'Neon-Bank Palmenhain' },
  getawayCar: { x: 160, z: -240, radius: 6, label: 'Fluchtauto Parkplatz' },
  disguise: { x: 240, z: -160, radius: 5, label: 'Verkleidung: Café Palmenhof' },
  tool: { x: -240, z: 200, radius: 6, label: 'Werkzeug: Schrauberei Kalle' },
  handover: { x: 480, z: 320, radius: 10, label: 'Übergabe Kontakt Lagunenbucht' },
} as const;

export const HEIST_REWARD = 5000;
export const HEIST_ALARM_HEAT = 75;
export const HEIST_PLAN_HOLD_SEC = 3;
export const HEIST_LOOT_HOLD_SEC = 4;
export const HEIST_PICKUP_HOLD_SEC = 1.5;
export const HEIST_HANDOVER_HOLD_SEC = 2;
export const HEIST_UNLOCK_VEHICLE = 'viperaRS';
export const HEIST_STAGES = ['getaway', 'disguise', 'tool', 'plan', 'loot', 'escape', 'handover'] as const;
export type HeistStage = (typeof HEIST_STAGES)[number];

export const HEIST_STAGE_TEXTS: Readonly<Record<HeistStage, string>> = {
  getaway: 'Fluchtauto besorgen und zur Bank bringen',
  disguise: 'Verkleidung am Café Palmenhof abholen',
  tool: 'Werkzeug bei Schrauberei Kalle holen',
  plan: 'Planung am Ort: an der Neon-Bank 3 s warten',
  loot: 'Beute nehmen (4 s am Tresor) – Alarm läuft!',
  escape: 'Flucht zum Übergabeort in der Lagunenbucht',
  handover: 'Beute an den Kontakt übergeben (2 s warten)',
};

/* ------------------------------------------------------------------ Spielstand */

export interface JobActiveSave {
  id: JobId;
  stage: string;
  step: number;
  timeLeftSec: number;
  earned: number;
  alarmTriggered: boolean;
  raceElapsedSec: number;
}

export interface JobsSaveData {
  /** Abgeschlossene Durchläufe je Job (wiederholbar). */
  completed: Record<string, number>;
  /** Bestzeit je Rennen in Sekunden. */
  bestTimes: Record<string, number>;
  active: JobActiveSave | null;
}

export function createDefaultJobsSave(): JobsSaveData {
  return { completed: {}, bestTimes: {}, active: null };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Bereinigt den jobs-Teil eines Spielstands; alte Spielstände ohne jobs bekommen Standardwerte. */
export function sanitizeJobsSave(raw: unknown): JobsSaveData {
  const out = createDefaultJobsSave();
  const root = asRecord(raw);
  const completedRaw = asRecord(root.completed);
  for (const id of JOB_ORDER) {
    const value = completedRaw[id];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      out.completed[id] = Math.min(1e6, Math.round(value));
    }
  }
  const bestRaw = asRecord(root.bestTimes);
  for (const id of JOB_ORDER) {
    if (!isRaceJob(id)) continue;
    const value = bestRaw[id];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      out.bestTimes[id] = Math.round(value * 100) / 100;
    }
  }
  const activeRaw = asRecord(root.active);
  if (isJobId(activeRaw.id)) {
    const id = activeRaw.id;
    const def = JOB_DEFS[id];
    const stage = typeof activeRaw.stage === 'string' ? activeRaw.stage.slice(0, 40) : 'start';
    const stepRaw = typeof activeRaw.step === 'number' && Number.isFinite(activeRaw.step) ? activeRaw.step : 0;
    const timeRaw = typeof activeRaw.timeLeftSec === 'number' && Number.isFinite(activeRaw.timeLeftSec)
      ? activeRaw.timeLeftSec
      : def.timeLimitSec;
    const earnedRaw = typeof activeRaw.earned === 'number' && Number.isFinite(activeRaw.earned)
      ? activeRaw.earned
      : 0;
    const raceElapsedRaw =
      typeof activeRaw.raceElapsedSec === 'number' && Number.isFinite(activeRaw.raceElapsedSec)
        ? activeRaw.raceElapsedSec
        : 0;
    out.active = {
      id,
      stage,
      step: Math.max(0, Math.round(stepRaw)),
      timeLeftSec: Math.max(0, Math.min(def.timeLimitSec, timeRaw)),
      earned: Math.max(0, Math.min(1e7, Math.round(earnedRaw))),
      alarmTriggered: activeRaw.alarmTriggered === true,
      raceElapsedSec: Math.max(0, Math.min(3600, raceElapsedRaw)),
    };
  }
  return out;
}

/** Formatiert Sekunden als M:SS. */
export function formatJobTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
