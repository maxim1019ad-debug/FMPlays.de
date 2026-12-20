/**
 * Web GTA – Raubüberfälle mit Planung (v7.4).
 * Reine Daten und Save-Logik ohne Three/DOM:
 * - Drei Heists: Juwelier (Altstadt), Bank (Kronenmarkt), Geldtransporter (Hafenkai).
 * - Zugang (Haupteingang, Hinterhof, Dach), Vorbereitung (Dietrich, Sprengsatz, Fluchtauto),
 *   Crew (Fahrer, Schütze, Hackerin), Alarm-Zeitfenster, Beute, Fahndung, Versteck.
 * - Wiederholbar nach ein paar Spieltagen mit anderer Wachen-Aufstellung und steigender Schwierigkeit.
 * Alles im Spielstand additiv; alte Stände bleiben lesbar.
 */

export type HeistId = 'juwelier' | 'bank' | 'transporter';
export const HEIST_IDS: readonly HeistId[] = ['juwelier', 'bank', 'transporter'];

export type HeistEntryKind = 'main' | 'backyard' | 'roof';
export const HEIST_ENTRY_KINDS: readonly HeistEntryKind[] = ['main', 'backyard', 'roof'];

export type HeistPrepId = 'lockpick' | 'explosive' | 'getaway';
export const HEIST_PREP_IDS: readonly HeistPrepId[] = ['lockpick', 'explosive', 'getaway'];

export type HeistCrewId = 'driver' | 'shooter' | 'hacker';
export const HEIST_CREW_IDS: readonly HeistCrewId[] = ['driver', 'shooter', 'hacker'];

export type HeistPhase = 'planning' | 'prep' | 'execution' | 'escape' | 'done' | 'failed';

export interface HeistVec {
  x: number;
  z: number;
}

/* ------------------------------------------------------------------ Einstieg / Risiko */

export interface HeistEntryMod {
  kind: HeistEntryKind;
  /** Standard-Label (je Heist ggf. angepasst). */
  label: string;
  /** Beute-Faktor: lauter = mehr Beute. */
  lootMult: number;
  /** Veränderung des Alarm-Zeitfensters in Sekunden. */
  alarmDelayDeltaSec: number;
  /** Zusätzliche Wachen. */
  guardsDelta: number;
  /** Lärmwert (bestimmt die Fahndung beim Alarm). */
  noise: number;
}

export const HEIST_ENTRY_MODS: Readonly<Record<HeistEntryKind, HeistEntryMod>> = {
  main: { kind: 'main', label: 'Haupteingang', lootMult: 1.25, alarmDelayDeltaSec: -6, guardsDelta: 1, noise: 30 },
  backyard: { kind: 'backyard', label: 'Hinterhof', lootMult: 1.0, alarmDelayDeltaSec: 0, guardsDelta: 0, noise: 16 },
  roof: { kind: 'roof', label: 'Dach', lootMult: 0.8, alarmDelayDeltaSec: 8, guardsDelta: -1, noise: 6 },
};

/* ------------------------------------------------------------------ Vorbereitung */

export interface HeistPrepDef {
  id: HeistPrepId;
  name: string;
  description: string;
  cost: number;
}

export const HEIST_PREP_DEFS: Readonly<Record<HeistPrepId, HeistPrepDef>> = {
  lockpick: {
    id: 'lockpick',
    name: 'Dietrich',
    description: 'Öffnet den Zugang leise: +8 s Zeitfenster bis zum Alarm.',
    cost: 70,
  },
  explosive: {
    id: 'explosive',
    name: 'Sprengsatz',
    description: 'Mehr Beute (+10 %), löst beim Zugriff aber sofort den Alarm aus.',
    cost: 150,
  },
  getaway: {
    id: 'getaway',
    name: 'Fluchtauto',
    description: 'Fluchtwagen wartet am Ausgang und senkt die Fahndung (−15 %).',
    cost: 90,
  },
};

/* ------------------------------------------------------------------ Crew (erfundene Namen) */

export interface HeistCrewDef {
  id: HeistCrewId;
  name: string;
  roleLabel: string;
  fee: number;
  help: string;
  callLine: string;
}

export const HEIST_CREW_DEFS: Readonly<Record<HeistCrewId, HeistCrewDef>> = {
  driver: {
    id: 'driver',
    name: 'Bene Kurz',
    roleLabel: 'Fahrer',
    fee: 80,
    help: 'Bringt das Fluchtauto und senkt die Fahndung auf der Flucht (−25 %).',
    callLine: 'Funk Fahrer Bene Kurz: „Fluchtauto steht bereit, ich warte am Ausgang.“',
  },
  shooter: {
    id: 'shooter',
    name: 'Tarek Holm',
    roleLabel: 'Schütze',
    fee: 120,
    help: 'Schaltet vor Ort nach 5 s eine Wache aus (ohne Alarm).',
    callLine: 'Funk Schütze Tarek Holm: „Bin dabei, eine Wache übernehme ich.“',
  },
  hacker: {
    id: 'hacker',
    name: 'Lena Pfahl',
    roleLabel: 'Hackerin',
    fee: 100,
    help: 'Verlängert das Zeitfenster (+12 s) und senkt die Alarm-Fahndung (−20 %).',
    callLine: 'Funk Hackerin Lena Pfahl: „Kameras sind geblendet, du hast mehr Zeit.“',
  },
};

/* ------------------------------------------------------------------ Heist-Definitionen */

export interface HeistDef {
  id: HeistId;
  name: string;
  place: string;
  description: string;
  /** Ort von Beute/Gebäude (Mitte der Wachen-Aufstellung). */
  x: number;
  z: number;
  color: string;
  /** Planungstisch in der Welt. */
  table: HeistVec & { label: string };
  /** Beutepunkt (Geldkoffer, Tresor, Juwelen). */
  loot: HeistVec & { label: string };
  /** Zugangspunkte je Zugang. */
  entryPoints: Readonly<Record<HeistEntryKind, HeistVec>>;
  /** Zugangs-Beschriftungen (z. B. Fahrerseite beim Transporter). */
  entryLabels: Readonly<Record<HeistEntryKind, string>>;
  /** Vorbereitungs-Standorte (Besorgen in der Nähe des Tisches). */
  prepSpots: Readonly<Record<HeistPrepId, HeistVec & { label: string }>>;
  /** Versteck (Fluchtziel). */
  hideout: HeistVec & { label: string };
  baseLoot: number;
  baseGuards: number;
  baseAlarmDelaySec: number;
  lootTimeSec: number;
}

export const HEIST_DEFS: Readonly<Record<HeistId, HeistDef>> = {
  juwelier: {
    id: 'juwelier',
    name: 'Juwelier Alte Münze',
    place: 'Altstadt',
    description: 'Goldschmiede in der Altstadt. Kleine Beute, wenig Wachen, kurze Flucht.',
    x: -160,
    z: -600,
    color: '#ffd27a',
    table: { x: -170, z: -588, label: 'Planungstisch Juwelier (Altstadt)' },
    loot: { x: -160, z: -600, label: 'Vitrine Juwelier' },
    entryPoints: {
      main: { x: -162, z: -594 },
      backyard: { x: -174, z: -610 },
      roof: { x: -154, z: -588 },
    },
    entryLabels: { main: 'Haupteingang', backyard: 'Hinterhof', roof: 'Dach' },
    prepSpots: {
      lockpick: { x: -178, z: -582, label: 'Dietrich' },
      explosive: { x: -188, z: -590, label: 'Sprengsatz' },
      getaway: { x: -164, z: -578, label: 'Fluchtauto' },
    },
    hideout: { x: -240, z: -80, label: 'Parkhaus Neon Heights' },
    baseLoot: 1800,
    baseGuards: 3,
    baseAlarmDelaySec: 18,
    lootTimeSec: 4,
  },
  bank: {
    id: 'bank',
    name: 'Kronenbank',
    place: 'Kronenmarkt',
    description: 'Bank am Kronenmarkt. Große Beute, viele Wachen, lange Flucht.',
    x: -40,
    z: -668,
    color: '#8fd3ff',
    table: { x: -52, z: -650, label: 'Planungstisch Kronenbank' },
    loot: { x: -40, z: -668, label: 'Tresor Kronenbank' },
    entryPoints: {
      main: { x: -42, z: -660 },
      backyard: { x: -60, z: -678 },
      roof: { x: -26, z: -656 },
    },
    entryLabels: { main: 'Haupteingang', backyard: 'Hinterhof', roof: 'Dach' },
    prepSpots: {
      lockpick: { x: -64, z: -640, label: 'Dietrich' },
      explosive: { x: -74, z: -650, label: 'Sprengsatz' },
      getaway: { x: -34, z: -644, label: 'Fluchtauto' },
    },
    hideout: { x: -234, z: 280, label: 'Bude am Eisenkai' },
    baseLoot: 4200,
    baseGuards: 5,
    baseAlarmDelaySec: 22,
    lootTimeSec: 5.5,
  },
  transporter: {
    id: 'transporter',
    name: 'Geldtransporter Hafenkai',
    place: 'Hafenkai Eisenkai',
    description: 'Geldtransporter am Hafenkai. Mitschnitt der Route, schnelle Flucht ins Versteck.',
    x: -240,
    z: 700,
    color: '#ff9f5a',
    table: { x: -224, z: 676, label: 'Planungstisch Hafenkai' },
    loot: { x: -240, z: 700, label: 'Geldkoffer im Transporter' },
    entryPoints: {
      main: { x: -238, z: 692 },
      backyard: { x: -258, z: 704 },
      roof: { x: -240, z: 706 },
    },
    entryLabels: { main: 'Fahrerseite', backyard: 'Heckklappe', roof: 'Dachluke' },
    prepSpots: {
      lockpick: { x: -216, z: 668, label: 'Dietrich' },
      explosive: { x: -230, z: 662, label: 'Sprengsatz' },
      getaway: { x: -248, z: 672, label: 'Fluchtauto' },
    },
    hideout: { x: -190, z: 202, label: 'Hinterhof Eisenkai' },
    baseLoot: 2800,
    baseGuards: 4,
    baseAlarmDelaySec: 14,
    lootTimeSec: 4.5,
  },
};

export const HEIST_DEFAULT_TABLE: HeistVec & { label: string } = HEIST_DEFS.juwelier.table;

export function isHeistId(value: unknown): value is HeistId {
  return typeof value === 'string' && (HEIST_IDS as readonly string[]).includes(value);
}

export function isHeistEntryKind(value: unknown): value is HeistEntryKind {
  return typeof value === 'string' && (HEIST_ENTRY_KINDS as readonly string[]).includes(value);
}

export function isHeistPrepId(value: unknown): value is HeistPrepId {
  return typeof value === 'string' && (HEIST_PREP_IDS as readonly string[]).includes(value);
}

export function isHeistCrewId(value: unknown): value is HeistCrewId {
  return typeof value === 'string' && (HEIST_CREW_IDS as readonly string[]).includes(value);
}

export function heistById(id: string): HeistDef | null {
  return isHeistId(id) ? HEIST_DEFS[id] : null;
}

export function heistEntryLabel(def: HeistDef, kind: HeistEntryKind): string {
  return def.entryLabels[kind] ?? HEIST_ENTRY_MODS[kind].label;
}

/* ------------------------------------------------------------------ Regeln / Balance */

/** Wiederholbar nach 3 Spieltagen Pause. */
export const HEIST_COOLDOWN_DAYS = 3;
export const HEIST_ALARM_BONUS_LOCKPICK_SEC = 8;
export const HEIST_ALARM_BONUS_HACKER_SEC = 12;
export const HEIST_ALARM_PENALTY_PER_LEVEL_SEC = 1;
export const HEIST_MIN_ALARM_WINDOW_SEC = 6;
export const HEIST_EXPLOSIVE_LOOT_BONUS = 0.1;
export const HEIST_LOOT_REPEAT_BONUS = 0.1;
export const HEIST_LOOT_REPEAT_CAP = 5;
export const HEIST_GUARD_MAX = 8;
export const HEIST_GUARD_HEALTH = 60;
export const HEIST_GUARD_DAMAGE = 6;
export const HEIST_GUARD_HIT_CHANCE = 0.55;
export const HEIST_GUARD_ATTACK_INTERVAL_SEC = 1.5;
export const HEIST_GUARD_ATTACK_RANGE = 18;
export const HEIST_GUARD_RUN_SPEED = 3.1;
export const HEIST_SHOOTER_DELAY_SEC = 5;
export const HEIST_ALARM_HEAT_BASE = 12;
export const HEIST_ALARM_HEAT_PER_LEVEL = 3;
export const HEIST_ALARM_HEAT_PER_KILL = 6;
export const HEIST_EXPLOSIVE_HEAT_BONUS = 10;
export const HEIST_HACKER_HEAT_MULT = 0.8;
export const HEIST_DRIVER_HEAT_MULT = 0.75;
export const HEIST_GETAWAY_HEAT_MULT = 0.85;
export const HEIST_LOOT_RADIUS = 5;
export const HEIST_INTERACT_RADIUS = 4.5;
export const HEIST_HIDEOUT_RADIUS = 7;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Crew-Gebühren gesamt. */
export function heistCrewCost(crew: readonly HeistCrewId[]): number {
  let sum = 0;
  for (const id of crew) sum += HEIST_CREW_DEFS[id]?.fee ?? 0;
  return sum;
}

/** Vorbereitungs-Kosten gesamt. */
export function heistPrepCost(prep: readonly HeistPrepId[]): number {
  let sum = 0;
  for (const id of prep) sum += HEIST_PREP_DEFS[id]?.cost ?? 0;
  return sum;
}

/** Anzahl Wachen: Grundwert + Zugang + jede zweite Wiederholung eine mehr (max. 8). */
export function guardCountFor(def: HeistDef, entry: HeistEntryKind, difficulty: number): number {
  const level = Math.max(0, Math.floor(Number.isFinite(difficulty) ? difficulty : 0));
  const raw = def.baseGuards + HEIST_ENTRY_MODS[entry].guardsDelta + Math.floor(level / 2);
  return clamp(raw, 1, HEIST_GUARD_MAX);
}

/** Alarm-Zeitfenster in Sekunden (Zugang, Dietrich, Hackerin, Schwierigkeit). */
export function alarmWindowSec(
  def: HeistDef,
  entry: HeistEntryKind,
  prep: readonly HeistPrepId[],
  crew: readonly HeistCrewId[],
  difficulty: number,
): number {
  const level = Math.max(0, Math.floor(Number.isFinite(difficulty) ? difficulty : 0));
  let sec = def.baseAlarmDelaySec + HEIST_ENTRY_MODS[entry].alarmDelayDeltaSec;
  if (prep.includes('lockpick')) sec += HEIST_ALARM_BONUS_LOCKPICK_SEC;
  if (crew.includes('hacker')) sec += HEIST_ALARM_BONUS_HACKER_SEC;
  sec -= level * HEIST_ALARM_PENALTY_PER_LEVEL_SEC;
  return Math.round(Math.max(HEIST_MIN_ALARM_WINDOW_SEC, sec));
}

/** Erwartete Beute: Zugang (laut = mehr) × Sprengsatz × Wiederholungsbonus, auf 10 $ gerundet. */
export function lootAmountFor(
  def: HeistDef,
  entry: HeistEntryKind,
  prep: readonly HeistPrepId[],
  difficulty: number,
): number {
  const level = Math.max(0, Math.floor(Number.isFinite(difficulty) ? difficulty : 0));
  const bonus = 1 + HEIST_LOOT_REPEAT_BONUS * Math.min(HEIST_LOOT_REPEAT_CAP, level);
  const mult = HEIST_ENTRY_MODS[entry].lootMult * (prep.includes('explosive') ? 1 + HEIST_EXPLOSIVE_LOOT_BONUS : 1) * bonus;
  return Math.round((def.baseLoot * mult) / 10) * 10;
}

/** Fahndungshitze beim Alarm (vor Flucht-Abzügen durch Fahrer/Fluchtauto). */
export function alarmHeatFor(
  _def: HeistDef,
  entry: HeistEntryKind,
  prep: readonly HeistPrepId[],
  crew: readonly HeistCrewId[],
  difficulty: number,
  lethalDowns = 0,
): number {
  const level = Math.max(0, Math.floor(Number.isFinite(difficulty) ? difficulty : 0));
  const mod = HEIST_ENTRY_MODS[entry];
  let heat =
    HEIST_ALARM_HEAT_BASE +
    mod.noise +
    level * HEIST_ALARM_HEAT_PER_LEVEL +
    Math.max(0, Math.floor(lethalDowns)) * HEIST_ALARM_HEAT_PER_KILL;
  if (prep.includes('explosive')) heat += HEIST_EXPLOSIVE_HEAT_BONUS;
  if (crew.includes('hacker')) heat *= HEIST_HACKER_HEAT_MULT;
  return Math.round(clamp(heat, 0, 100));
}

/** Endgültige Fahndungshitze: sauberer Weg (kein Alarm, kein Sprengsatz, keine getötete Wache) = 0. */
export function finalWantedHeat(
  def: HeistDef,
  entry: HeistEntryKind,
  prep: readonly HeistPrepId[],
  crew: readonly HeistCrewId[],
  difficulty: number,
  opts: { alarm: boolean; lethalDowns: number; clean: boolean },
): number {
  if (!opts.alarm || opts.clean) return 0;
  let heat = alarmHeatFor(def, entry, prep, crew, difficulty, opts.lethalDowns);
  if (crew.includes('driver')) heat *= HEIST_DRIVER_HEAT_MULT;
  else if (prep.includes('getaway')) heat *= HEIST_GETAWAY_HEAT_MULT;
  return Math.round(clamp(heat, 0, 100));
}

/** Sterne aus Fahndungshitze (gleiche Schwellen wie die Polizei: 0/10/25/50/78/96). */
export const HEIST_HEAT_THRESHOLDS: readonly number[] = [0, 10, 25, 50, 78, 96];
export function heistStarsForHeat(heat: number): number {
  const safe = clamp(Number.isFinite(heat) ? heat : 0, 0, 100);
  if (safe >= 96) return 5;
  if (safe >= 78) return 4;
  if (safe >= 50) return 3;
  if (safe >= 25) return 2;
  if (safe >= 10) return 1;
  return 0;
}

export interface HeistGuardSpawn extends HeistVec {
  heading: number;
}

/**
 * Wachen-Aufstellung je Versuch: Ring um den Tatort, Drehung und Radius variieren
 * deterministisch mit dem Versuch → jede Wiederholung hat eine andere Aufstellung.
 */
export function guardLayoutFor(
  def: HeistDef,
  entry: HeistEntryKind,
  difficulty: number,
  attempt = difficulty,
): HeistGuardSpawn[] {
  const count = guardCountFor(def, entry, difficulty);
  const seed = Math.max(0, Math.floor(Number.isFinite(attempt) ? attempt : 0));
  const rotation = 0.4 + seed * 0.9;
  const spread = 4.6 + (seed % 3) * 0.9;
  const out: HeistGuardSpawn[] = [];
  const [ex, ez] = entryAnchor(def, entry);
  for (let i = 0; i < count; i += 1) {
    const angle = rotation + (i / count) * Math.PI * 2;
    const radius = spread + ((i * 7 + seed * 3) % 5) * 0.7;
    const gx = round2(def.x + Math.cos(angle) * radius);
    const gz = round2(def.z + Math.sin(angle) * radius);
    // Erste Wache steht am gewählten Zugang, die übrigen um die Beute.
    const px = i === 0 ? ex + (gx - def.x) * 0.25 : gx;
    const pz = i === 0 ? ez + (gz - def.z) * 0.25 : gz;
    out.push({
      x: round2(px),
      z: round2(pz),
      heading: round2(Math.atan2(def.x - px, def.z - pz)),
    });
  }
  return out;
}

function entryAnchor(def: HeistDef, entry: HeistEntryKind): [number, number] {
  const p = def.entryPoints[entry];
  return [p.x, p.z];
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface HeistRecord {
  completed: number;
  failed: number;
  /** Spieltag (1-basiert) der letzten erfolgreichen Durchführung; -999 = nie. */
  lastCompletedDay: number;
  bestLoot: number;
  lastStars: number;
  totalEarned: number;
}

export interface HeistSave {
  heists: Record<HeistId, HeistRecord>;
  totalCompleted: number;
  totalFailed: number;
}

export function createDefaultHeistRecord(): HeistRecord {
  return { completed: 0, failed: 0, lastCompletedDay: -999, bestLoot: 0, lastStars: 0, totalEarned: 0 };
}

export function createDefaultHeistSave(): HeistSave {
  return {
    heists: {
      juwelier: createDefaultHeistRecord(),
      bank: createDefaultHeistRecord(),
      transporter: createDefaultHeistRecord(),
    },
    totalCompleted: 0,
    totalFailed: 0,
  };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeHeistSave(raw: unknown): HeistSave {
  const source = asRecord(raw);
  const heistsRaw = asRecord(source.heists);
  const heists = {} as Record<HeistId, HeistRecord>;
  for (const id of HEIST_IDS) {
    const entry = asRecord(heistsRaw[id]);
    const completed = Math.round(clampNumber(entry.completed, 0, 0, 1e6));
    heists[id] = {
      completed,
      failed: Math.round(clampNumber(entry.failed, 0, 0, 1e6)),
      lastCompletedDay: Math.round(clampNumber(entry.lastCompletedDay, -999, -999, 1e9)),
      bestLoot: Math.round(clampNumber(entry.bestLoot, 0, 0, 1e9)),
      lastStars: Math.round(clampNumber(entry.lastStars, 0, 0, 5)),
      totalEarned: Math.round(clampNumber(entry.totalEarned, 0, 0, 1e12)),
    };
  }
  const derivedCompleted = HEIST_IDS.reduce((sum, id) => sum + heists[id].completed, 0);
  const derivedFailed = HEIST_IDS.reduce((sum, id) => sum + heists[id].failed, 0);
  return {
    heists,
    totalCompleted: Math.max(derivedCompleted, Math.round(clampNumber(source.totalCompleted, derivedCompleted, 0, 1e6))),
    totalFailed: Math.max(derivedFailed, Math.round(clampNumber(source.totalFailed, derivedFailed, 0, 1e6))),
  };
}

export function heistRecord(save: HeistSave, id: HeistId): HeistRecord {
  return save.heists[id] ?? createDefaultHeistRecord();
}

/** Bisherige erfolgreiche Durchführungen = Schwierigkeitsstufe (0 = erster Versuch). */
export function heistDifficulty(save: HeistSave, id: HeistId): number {
  return Math.max(0, Math.floor(heistRecord(save, id).completed));
}

/** Verbleibende Spieltage bis zur nächsten Wiederholung (0 = jetzt möglich). */
export function heistCooldownDaysLeft(save: HeistSave, id: HeistId, day: number): number {
  const rec = heistRecord(save, id);
  if (rec.completed <= 0) return 0;
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const elapsed = safeDay - rec.lastCompletedDay;
  if (elapsed >= HEIST_COOLDOWN_DAYS) return 0;
  return Math.max(0, HEIST_COOLDOWN_DAYS - elapsed);
}

export function isHeistAvailable(save: HeistSave, id: HeistId, day: number): boolean {
  return heistCooldownDaysLeft(save, id, day) === 0;
}

export interface HeistOutcome {
  success: boolean;
  loot: number;
  heat: number;
  stars: number;
  clean: boolean;
}

/** Schreibt das Ergebnis additiv in den Spielstand (unveränderlich). */
export function applyHeistResult(
  save: HeistSave,
  id: HeistId,
  outcome: HeistOutcome,
  day: number,
): HeistSave {
  const current = heistRecord(save, id);
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const loot = Math.max(0, Math.round(Number.isFinite(outcome.loot) ? outcome.loot : 0));
  const next: HeistRecord = outcome.success
    ? {
        completed: current.completed + 1,
        failed: current.failed,
        lastCompletedDay: safeDay,
        bestLoot: Math.max(current.bestLoot, loot),
        lastStars: clamp(Math.round(Number.isFinite(outcome.stars) ? outcome.stars : 0), 0, 5),
        totalEarned: current.totalEarned + loot,
      }
    : {
        ...current,
        failed: current.failed + 1,
      };
  return {
    heists: { ...save.heists, [id]: next },
    totalCompleted: save.totalCompleted + (outcome.success ? 1 : 0),
    totalFailed: save.totalFailed + (outcome.success ? 0 : 1),
  };
}
