import type { GameSave } from '../save/SaveManager';
import { DEFAULT_TUNING, sanitizeTuning, type VehicleTuning } from '../vehicle/tuning';
import {
  DEFAULT_OWNED_CLOTHING,
  DEFAULT_OWNED_HAIR_COLORS,
  DEFAULT_OWNED_HAIR_STYLES,
} from '../appearance/clothingData';
import { SIDE_MISSION_ORDER } from '../sidemissions/sideMissionsData';
import { RACE_TRACK_DEFS, RACE_TRACK_ORDER, formatRaceTime, type RaceTrackId } from '../races/raceData';
import { BUSINESS_ORDER } from '../business/businessData';
import { STORY_MISSION_ORDER } from '../story/missions/storyMissionsData';
import { KIEZPAKETE } from '../gameplay/extrasData';
import { countFurnitureItems, countFurnitureTypes } from '../gameplay/furnitureData';
import {
  COLLECTION_TOTAL,
  PHOTO_MOTIF_TOTAL,
  getCollectionProgress,
} from '../collections/collectionData';
import { computeFullStats } from '../gameplay/achievementsData';
import { STORY_ENDING_ORDER } from '../story/storyData';
import { FISH_SPECIES, FISH_SPECIES_ORDER } from '../leisure/leisureData';

/**
 * Karriere: 30 Erfolge in 9 Gruppen und die Statistik-Seite (ab v6.0).
 * Reine Daten und Ableitungen ohne Three/DOM, dadurch deterministisch testbar.
 * Additiv im Spielstand unter `career`; alte Stände starten mit Zähler 0.
 */

export type CareerGroupId =
  | 'story'
  | 'police'
  | 'vehicles'
  | 'business'
  | 'side'
  | 'clothing'
  | 'range'
  | 'explore'
  | 'multiplayer';

export interface CareerGroupDef {
  id: CareerGroupId;
  label: string;
}

export const CAREER_GROUPS: readonly CareerGroupDef[] = [
  { id: 'story', label: 'Story' },
  { id: 'police', label: 'Polizei und Flucht' },
  { id: 'vehicles', label: 'Fahrzeuge und Tuning' },
  { id: 'business', label: 'Firmen' },
  { id: 'side', label: 'Nebenmissionen' },
  { id: 'clothing', label: 'Kleidung' },
  { id: 'range', label: 'Schießstand' },
  { id: 'explore', label: 'Entdecken' },
  { id: 'multiplayer', label: 'Multiplayer' },
];

export type CareerAchievementId =
  | 'story-first'
  | 'story-five'
  | 'story-all'
  | 'story-end'
  | 'police-first'
  | 'police-escape'
  | 'police-star'
  | 'police-prison'
  | 'vehicle-two'
  | 'vehicle-six'
  | 'tuning-one'
  | 'tuning-five'
  | 'business-one'
  | 'business-three'
  | 'business-tasks'
  | 'side-one'
  | 'side-ten'
  | 'side-kinds'
  | 'cloth-one'
  | 'cloth-five'
  | 'cloth-hair'
  | 'range-one'
  | 'range-acc'
  | 'range-time'
  | 'explore-packs'
  | 'explore-packs15'
  | 'explore-distance'
  | 'mp-session'
  | 'mp-coop'
  | 'mp-win';

export interface CareerCounters {
  /** Fahndung ausgelöst (Anstieg der Sterne). */
  starActions: number;
  /** Einer Fahndung ab 2 Sternen entkommen. */
  wantedEscapes: number;
  /** Schüsse, die ein Ziel getroffen haben. */
  shotsHit: number;
  /** Multiplayer-Sitzungen, an denen teilgenommen wurde. */
  mpSessions: number;
  /** Abgeschlossene Multiplayer-Aktivitäten (Rennen/Coop). */
  mpActivities: number;
  /** Gewonnene Multiplayer-Stadtrennen. */
  mpWins: number;
  /** Abgeschlossene Coop-Paketjagden. */
  mpCoopDone: number;
}

export interface CareerSave {
  unlocked: Record<string, boolean>;
  counters: CareerCounters;
  /** Höchster erreichter Fahndungsstand (0..5). */
  maxWantedLevel: number;
}

export type CareerCounterKey = keyof CareerCounters;

export function createDefaultCareerSave(): CareerSave {
  return {
    unlocked: {},
    counters: {
      starActions: 0,
      wantedEscapes: 0,
      shotsHit: 0,
      mpSessions: 0,
      mpActivities: 0,
      mpWins: 0,
      mpCoopDone: 0,
    },
    maxWantedLevel: 0,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

/** Bereinigt den Karriere-Teil; fehlt er (alter Spielstand), starten alle Zähler bei 0. */
export function sanitizeCareerSave(raw: unknown): CareerSave {
  const base = createDefaultCareerSave();
  const src = asRecord(raw);
  const countersRaw = asRecord(src.counters);
  const unlockedRaw = asRecord(src.unlocked);
  const unlocked: Record<string, boolean> = {};
  for (const def of CAREER_ACHIEVEMENTS) {
    if (unlockedRaw[def.id] === true) unlocked[def.id] = true;
  }
  return {
    unlocked,
    counters: {
      starActions: clampInt(countersRaw.starActions, 0, 1e9, 0),
      wantedEscapes: clampInt(countersRaw.wantedEscapes, 0, 1e9, 0),
      shotsHit: clampInt(countersRaw.shotsHit, 0, 1e9, 0),
      mpSessions: clampInt(countersRaw.mpSessions, 0, 1e9, 0),
      mpActivities: clampInt(countersRaw.mpActivities, 0, 1e9, 0),
      mpWins: clampInt(countersRaw.mpWins, 0, 1e9, 0),
      mpCoopDone: clampInt(countersRaw.mpCoopDone, 0, 1e9, 0),
    },
    maxWantedLevel: clampInt(src.maxWantedLevel, 0, 5, base.maxWantedLevel),
  };
}

export type CareerMetricKey =
  | 'storyDone'
  | 'storyFinished'
  | 'maxWanted'
  | 'starActions'
  | 'wantedEscapes'
  | 'prisonEscapes'
  | 'ownedVehicles'
  | 'tuningParts'
  | 'businessesOwned'
  | 'businessTasks'
  | 'sideMissionsDone'
  | 'sideMissionKinds'
  | 'clothingBought'
  | 'hairChanges'
  | 'rangeRuns'
  | 'rangeAccuracy'
  | 'rangeBestTime'
  | 'kiezipakete'
  | 'distanceM'
  | 'mpSessions'
  | 'mpCoopDone'
  | 'mpWins'
  | 'mpActivities';

export type CareerMetrics = Record<CareerMetricKey, number>;

export interface CareerAchievementDef {
  id: CareerAchievementId;
  group: CareerGroupId;
  title: string;
  description: string;
  condition: string;
  metric: CareerMetricKey;
  target: number;
  /** 'min' = kleiner/gleich Ziel ist gut (z. B. Bestzeit). */
  mode?: 'max' | 'min';
  unit?: string;
  decimals?: number;
}

export const CAREER_ACHIEVEMENTS: readonly CareerAchievementDef[] = [
  // Story (4)
  {
    id: 'story-first',
    group: 'story',
    title: 'Erster Auftrag',
    description: 'Eine Story-Mission abschließen.',
    condition: '1 Story-Mission erledigt',
    metric: 'storyDone',
    target: 1,
  },
  {
    id: 'story-five',
    group: 'story',
    title: 'Kapiteljäger',
    description: 'Fünf Story-Missionen abschließen.',
    condition: '5 Story-Missionen erledigt',
    metric: 'storyDone',
    target: 5,
  },
  {
    id: 'story-all',
    group: 'story',
    title: 'Ganz Neon Bay',
    description: 'Alle Story-Missionen abschließen.',
    condition: `Alle ${STORY_MISSION_ORDER.length} Story-Missionen erledigt`,
    metric: 'storyDone',
    target: STORY_MISSION_ORDER.length,
  },
  {
    id: 'story-end',
    group: 'story',
    title: 'Ein Ende gefunden',
    description: 'Die Story bis zum Ende spielen.',
    condition: 'Story abgeschlossen',
    metric: 'storyFinished',
    target: 1,
  },
  // Polizei und Flucht (4)
  {
    id: 'police-first',
    group: 'police',
    title: 'Gesucht',
    description: 'Mindestens einen Fahndungsstern erhalten.',
    condition: '1 Stern Fahndung erreicht',
    metric: 'maxWanted',
    target: 1,
  },
  {
    id: 'police-escape',
    group: 'police',
    title: 'Abgehängt',
    description: 'Einer Fahndung ab 2 Sternen entkommen.',
    condition: '1 Fahndung ab 2 Sternen entkommen',
    metric: 'wantedEscapes',
    target: 1,
  },
  {
    id: 'police-star',
    group: 'police',
    title: 'Ganzer Kerl',
    description: 'Zehnmal Fahndung auslösen.',
    condition: '10 Sterne-Aktionen',
    metric: 'starActions',
    target: 10,
  },
  {
    id: 'police-prison',
    group: 'police',
    title: 'Ausbruchskünstler',
    description: 'Einmal aus dem Gefängnis ausbrechen.',
    condition: '1 Gefängnis-Ausbruch',
    metric: 'prisonEscapes',
    target: 1,
  },
  // Fahrzeuge und Tuning (4)
  {
    id: 'vehicle-two',
    group: 'vehicles',
    title: 'Zweiter Wagen',
    description: 'Zwei Fahrzeuge in der Garage haben.',
    condition: '2 Fahrzeuge besitzen',
    metric: 'ownedVehicles',
    target: 2,
  },
  {
    id: 'vehicle-six',
    group: 'vehicles',
    title: 'Autosammler',
    description: 'Sechs Fahrzeuge in der Garage haben.',
    condition: '6 Fahrzeuge besitzen',
    metric: 'ownedVehicles',
    target: 6,
  },
  {
    id: 'tuning-one',
    group: 'vehicles',
    title: 'Erste Schraube',
    description: 'Ein Tuning-Teil an einem Fahrzeug einbauen.',
    condition: '1 Tuning-Teil eingebaut',
    metric: 'tuningParts',
    target: 1,
  },
  {
    id: 'tuning-five',
    group: 'vehicles',
    title: 'Tuning-Profi',
    description: 'Fünf Tuning-Teile an eigenen Fahrzeugen einbauen.',
    condition: '5 Tuning-Teile eingebaut',
    metric: 'tuningParts',
    target: 5,
  },
  // Firmen (3)
  {
    id: 'business-one',
    group: 'business',
    title: 'Eigener Chef',
    description: 'Eine Firma kaufen.',
    condition: '1 Firma besitzen',
    metric: 'businessesOwned',
    target: 1,
  },
  {
    id: 'business-three',
    group: 'business',
    title: 'Kleines Imperium',
    description: 'Drei Firmen besitzen.',
    condition: '3 Firmen besitzen',
    metric: 'businessesOwned',
    target: 3,
  },
  {
    id: 'business-tasks',
    group: 'business',
    title: 'Tagwerk',
    description: 'Fünf Tagesaufgaben in eigenen Firmen erledigen.',
    condition: '5 Tagesaufgaben erledigt',
    metric: 'businessTasks',
    target: 5,
  },
  // Nebenmissionen (3)
  {
    id: 'side-one',
    group: 'side',
    title: 'Aushilfe',
    description: 'Eine Nebenmission abschließen.',
    condition: '1 Nebenmission erledigt',
    metric: 'sideMissionsDone',
    target: 1,
  },
  {
    id: 'side-ten',
    group: 'side',
    title: 'Stammkraft',
    description: 'Zehn Nebenmissionen abschließen.',
    condition: '10 Nebenmissionen erledigt',
    metric: 'sideMissionsDone',
    target: 10,
  },
  {
    id: 'side-kinds',
    group: 'side',
    title: 'Allrounder',
    description: 'Jede der zehn Nebenmissionen einmal abschließen.',
    condition: '10 verschiedene Nebenmissionen erledigt',
    metric: 'sideMissionKinds',
    target: SIDE_MISSION_ORDER.length,
  },
  // Kleidung (3)
  {
    id: 'cloth-one',
    group: 'clothing',
    title: 'Neuer Look',
    description: 'Ein Kleidungsstück kaufen.',
    condition: '1 Kleidungsstück gekauft',
    metric: 'clothingBought',
    target: 1,
  },
  {
    id: 'cloth-five',
    group: 'clothing',
    title: 'Modebewusst',
    description: 'Fünf Kleidungsstücke kaufen.',
    condition: '5 Kleidungsstücke gekauft',
    metric: 'clothingBought',
    target: 5,
  },
  {
    id: 'cloth-hair',
    group: 'clothing',
    title: 'Friseurbesuch',
    description: 'Eine neue Frisur oder Haarfarbe kaufen.',
    condition: '1 Frisur oder Haarfarbe gekauft',
    metric: 'hairChanges',
    target: 1,
  },
  // Schießstand (3)
  {
    id: 'range-one',
    group: 'range',
    title: 'Erste Übung',
    description: 'Eine Schießstand-Übung abschließen.',
    condition: '1 Übung abgeschlossen',
    metric: 'rangeRuns',
    target: 1,
  },
  {
    id: 'range-acc',
    group: 'range',
    title: 'Sicherer Schütze',
    description: '80 % Trefferquote in einer Schießstand-Übung erreichen.',
    condition: '80 % Trefferquote',
    metric: 'rangeAccuracy',
    target: 80,
    unit: ' %',
  },
  {
    id: 'range-time',
    group: 'range',
    title: 'Schnellschütze',
    description: 'Eine Schießstand-Übung in höchstens 15 Sekunden schaffen.',
    condition: 'Bestzeit ≤ 15 s',
    metric: 'rangeBestTime',
    target: 15,
    mode: 'min',
    unit: ' s',
    decimals: 1,
  },
  // Entdecken (3)
  {
    id: 'explore-packs',
    group: 'explore',
    title: 'Kiezkenner',
    description: 'Fünf Kiezpakete einsammeln.',
    condition: '5 Kiezpakete gesammelt',
    metric: 'kiezipakete',
    target: 5,
  },
  {
    id: 'explore-packs15',
    group: 'explore',
    title: 'Stadtforscher',
    description: '15 Kiezpakete einsammeln.',
    condition: '15 Kiezpakete gesammelt',
    metric: 'kiezipakete',
    target: 15,
  },
  {
    id: 'explore-distance',
    group: 'explore',
    title: 'Weltenbummler',
    description: 'Zehn Kilometer zu Fuß oder im Fahrzeug zurücklegen.',
    condition: '10 km Gesamtstrecke',
    metric: 'distanceM',
    target: 10000,
    unit: ' m',
  },
  // Multiplayer (3)
  {
    id: 'mp-session',
    group: 'multiplayer',
    title: 'Erste Runde',
    description: 'An einer Multiplayer-Sitzung teilnehmen.',
    condition: '1 Multiplayer-Sitzung',
    metric: 'mpSessions',
    target: 1,
  },
  {
    id: 'mp-coop',
    group: 'multiplayer',
    title: 'Teamgeist',
    description: 'Eine Coop-Paketjagd abschließen.',
    condition: '1 Coop-Paketjagd abgeschlossen',
    metric: 'mpCoopDone',
    target: 1,
  },
  {
    id: 'mp-win',
    group: 'multiplayer',
    title: 'Stadtmeister',
    description: 'Ein Multiplayer-Stadtrennen gewinnen.',
    condition: '1 Stadtrennen gewonnen',
    metric: 'mpWins',
    target: 1,
  },
];

export const CAREER_ACHIEVEMENT_TOTAL = CAREER_ACHIEVEMENTS.length;

/** Zählt eingebaute Tuning-Teile: Felder, die vom Serienzustand abweichen, je Fahrzeug. */
export function countTuningParts(tuning: Record<string, VehicleTuning> | undefined): number {
  if (!tuning) return 0;
  const base = DEFAULT_TUNING;
  const baseKeys = Object.keys(base) as Array<keyof VehicleTuning>;
  let total = 0;
  for (const raw of Object.values(tuning)) {
    const clean = sanitizeTuning(raw);
    for (const key of baseKeys) {
      if (clean[key] !== base[key]) total += 1;
    }
  }
  return total;
}

/** Leitet alle Kennzahlen aus Spielstand + Karriere-Zählern ab. */
export function collectCareerMetrics(save: GameSave): CareerMetrics {
  const career = save.career ?? createDefaultCareerSave();
  const storyDoneSet = new Set(save.story?.completedStoryMissions ?? []);
  const storyDone = STORY_MISSION_ORDER.filter((id) => storyDoneSet.has(id)).length;
  const counters = career.counters;
  const sideRaw = save.sideMissions?.completed ?? ({} as Record<string, number>);
  let sideMissionsDone = 0;
  let sideMissionKinds = 0;
  for (const id of SIDE_MISSION_ORDER) {
    const n = Math.max(0, Math.round(Number(sideRaw[id]) || 0));
    sideMissionsDone += n;
    if (n > 0) sideMissionKinds += 1;
  }
  const businesses = save.businesses?.businesses;
  let businessesOwned = 0;
  for (const id of BUSINESS_ORDER) {
    if (businesses?.[id]?.owned === true) businessesOwned += 1;
  }
  const wardrobe = save.appearance?.wardrobe;
  const clothingBought = Math.max(0, (wardrobe?.owned?.length ?? 0) - DEFAULT_OWNED_CLOTHING.length);
  const hairChanges = Math.max(
    0,
    (wardrobe?.ownedHairStyles?.length ?? 0) - DEFAULT_OWNED_HAIR_STYLES.length,
  ) + Math.max(0, (wardrobe?.ownedHairColors?.length ?? 0) - DEFAULT_OWNED_HAIR_COLORS.length);
  const range = save.shootingRange;
  const knownPackages = new Set(KIEZPAKETE.map((item) => item.id));
  const collected = new Set((save.pickups?.collected ?? []).filter((id) => knownPackages.has(id)));
  return {
    storyDone,
    storyFinished: save.story?.finished === true ? 1 : 0,
    maxWanted: Math.max(career.maxWantedLevel, 0),
    starActions: counters.starActions,
    wantedEscapes: counters.wantedEscapes,
    prisonEscapes: Math.max(0, save.justice?.escapes ?? 0),
    ownedVehicles: save.garage?.owned?.length ?? 0,
    tuningParts: countTuningParts(save.garage?.tuning),
    businessesOwned,
    businessTasks: Math.max(0, save.businesses?.tasksDone ?? 0),
    sideMissionsDone,
    sideMissionKinds,
    clothingBought,
    hairChanges,
    rangeRuns: Math.max(0, range?.runs ?? 0),
    rangeAccuracy: Math.round(Math.max(0, Math.min(1, range?.bestAccuracy ?? 0)) * 100),
    rangeBestTime: range?.bestTimeSec && range.bestTimeSec > 0 ? range.bestTimeSec : 0,
    kiezipakete: collected.size,
    distanceM: Math.max(0, save.stats?.distanceM ?? 0),
    mpSessions: counters.mpSessions,
    mpCoopDone: counters.mpCoopDone,
    mpWins: counters.mpWins,
    mpActivities: counters.mpActivities,
  };
}

export interface CareerAchievementView {
  id: CareerAchievementId;
  group: CareerGroupId;
  groupLabel: string;
  title: string;
  description: string;
  condition: string;
  current: number;
  target: number;
  mode: 'max' | 'min';
  /** Bedingung erfüllt (unabhängig davon, ob schon gespeichert). */
  done: boolean;
  /** Dauerhaft freigeschaltet im Spielstand. */
  unlocked: boolean;
  progressText: string;
  progressRatio: number;
}

function formatMetricValue(value: number, def: CareerAchievementDef): string {
  if (def.decimals !== undefined) {
    return `${value.toFixed(def.decimals).replace('.', ',')}${def.unit ?? ''}`;
  }
  const rounded = Math.max(0, Math.round(value));
  if (def.unit === ' m' && rounded >= 1000) {
    return `${(rounded / 1000).toFixed(1).replace('.', ',')} km`;
  }
  const digits = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${digits}${def.unit ?? ''}`;
}

function formatPlain(value: number): string {
  const rounded = Math.max(0, Math.round(value));
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function careerProgressText(def: CareerAchievementDef, current: number, target: number): string {
  const mode = def.mode ?? 'max';
  if (mode === 'min') {
    if (current <= 0) return `– / Ziel ${formatMetricValue(target, def)}`;
    return `${formatMetricValue(current, def)} / Ziel ${formatMetricValue(target, def)}`;
  }
  if (def.unit === ' m' && target >= 1000) {
    const cur = formatMetricValue(Math.min(Math.max(0, current), target), def);
    return `${cur}/${formatMetricValue(target, def)}`;
  }
  return `${formatPlain(current)}/${formatPlain(target)}${def.unit ?? ''}`;
}

export function isCareerConditionMet(def: CareerAchievementDef, current: number, target: number): boolean {
  if (def.mode === 'min') return current > 0 && current <= target;
  return current >= target;
}

/** Erfolgsliste inkl. Fortschritt und Abhak-Status aus dem Spielstand. */
export function getCareerAchievementViews(save: GameSave): CareerAchievementView[] {
  const metrics = collectCareerMetrics(save);
  const unlockedMap = save.career?.unlocked ?? {};
  const groupLabels = new Map(CAREER_GROUPS.map((group) => [group.id, group.label]));
  return CAREER_ACHIEVEMENTS.map((def) => {
    const current = metrics[def.metric];
    const mode = def.mode ?? 'max';
    const done = isCareerConditionMet(def, current, def.target);
    const ratio =
      mode === 'min'
        ? current > 0 && current <= def.target
          ? 1
          : 0
        : def.target > 0
          ? Math.max(0, Math.min(1, current / def.target))
          : 1;
    return {
      id: def.id,
      group: def.group,
      groupLabel: groupLabels.get(def.group) ?? def.group,
      title: def.title,
      description: def.description,
      condition: def.condition,
      current,
      target: def.target,
      mode,
      done,
      unlocked: unlockedMap[def.id] === true,
      progressText: careerProgressText(def, current, def.target),
      progressRatio: ratio,
    };
  });
}

export function countUnlockedCareer(save: GameSave): number {
  const unlockedMap = save.career?.unlocked ?? {};
  return CAREER_ACHIEVEMENTS.filter((def) => unlockedMap[def.id] === true).length;
}

export interface CareerStatsRow {
  label: string;
  value: string;
}

export interface CareerStatsSummary {
  playTimeSec: number;
  distanceCarKm: number;
  moneyEarned: number;
  missionsDone: number;
  sideMissionsDone: number;
  starActions: number;
  accuracyPct: number | null;
  bestShootingSec: number | null;
  bestBoatRaceSec: number | null;
  bestAirRaceSec: number | null;
  bestRaceTimesSec: Record<RaceTrackId, number | null>;
  racesCompleted: number;
  racesWon: number;
  vehiclesBought: number;
  businessesOwned: number;
  rows: CareerStatsRow[];
}

function formatPlayTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${m} min`;
  return `${m}:${String(s).padStart(2, '0')} min`;
}

function formatCash(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}$${digits}`;
}

function formatSeconds(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value <= 0) return '–';
  return `${value.toFixed(1).replace('.', ',')} s`;
}

/** Werte für die Statistik-Seite (Start-/Pausenmenü und Handy-App). */
export function getCareerStats(save: GameSave): CareerStatsSummary {
  const metrics = collectCareerMetrics(save);
  const stats = save.stats;
  const baseMissions = new Set(save.missions?.completed ?? []).size;
  const missionsDone = baseMissions + metrics.storyDone;
  const shotsFired = Math.max(0, stats?.shotsFired ?? 0);
  const shotsHit = Math.min(shotsFired, save.career?.counters?.shotsHit ?? 0);
  const accuracyPct = shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 100) : null;
  const distanceCarKm = Math.max(0, (stats?.distanceCarM ?? 0) / 1000);
  const moneyEarned = Math.max(0, stats?.moneyEarned ?? 0);
  const bestShootingSec = save.shootingRange?.bestTimeSec ?? null;
  const bestBoatRaceSec = save.airwater?.boatRaceBestSec ?? null;
  const bestAirRaceSec = save.airwater?.airRaceBestSec ?? null;
  const vehiclesBought = Math.max(0, (save.garage?.owned?.length ?? 0) - 1);
  const collection = getCollectionProgress(save.collections);
  const racesSave = save.races;
  const bestRaceTimesSec = {} as Record<RaceTrackId, number | null>;
  let racesWon = 0;
  for (const id of RACE_TRACK_ORDER) {
    const best = racesSave?.bestTimesSec?.[id] ?? null;
    bestRaceTimesSec[id] = best;
    racesWon += Math.max(0, Math.round(racesSave?.wins?.[id] ?? 0));
  }
  const racesCompleted = Math.max(0, Math.round(stats?.racesCompleted ?? 0));
  const full = computeFullStats(save);
  const fishRows: CareerStatsRow[] = FISH_SPECIES_ORDER.map((id) => ({
    label: `Fisch · ${FISH_SPECIES[id].name}`,
    value: String(Math.max(0, Math.round(full.fishBySpecies[id] ?? 0))),
  }));
  const rows: CareerStatsRow[] = [
    { label: 'Spielzeit', value: formatPlayTime(stats?.playTimeSec ?? 0) },
    { label: 'Fahrten (Taxi)', value: String(full.rides) },
    { label: 'Gefahrene Kilometer', value: `${distanceCarKm.toFixed(1).replace('.', ',')} km` },
    { label: 'Verdientes Geld', value: formatCash(moneyEarned) },
    { label: 'Ausgegebenes Geld', value: formatCash(full.moneySpent) },
    { label: 'Straftaten', value: String(full.crimes) },
    { label: 'Festnahmen', value: String(full.arrests) },
    { label: 'Ausbrüche (Gefängnis)', value: String(full.prisonEscapes) },
    { label: 'Rennen', value: `${full.racesWon} gewonnen · ${full.racesCompleted} gefahren` },
    { label: 'Jobs', value: String(full.jobsCompleted) },
    { label: 'Feste', value: String(full.festivalsWon) },
    { label: 'Heists', value: String(full.heistsCompleted) },
    { label: 'Umland-Missionen (Landluft)', value: String(full.ruralMissionsDone) },
    { label: 'Gesehene Story-Enden', value: `${full.storyEndingsSeen}/${STORY_ENDING_ORDER.length}` },
    { label: 'Fische gesamt', value: String(full.fishCaught) },
    ...fishRows,
    { label: 'Missionen', value: String(missionsDone) },
    { label: 'Nebenmissionen', value: String(metrics.sideMissionsDone) },
    { label: 'Sterne-Aktionen', value: String(metrics.starActions) },
    { label: 'Trefferquote', value: accuracyPct === null ? '–' : `${accuracyPct} %` },
    { label: 'Bestzeit Schießstand', value: formatSeconds(bestShootingSec) },
    { label: 'Bestzeit Bootsrennen', value: formatSeconds(bestBoatRaceSec) },
    { label: 'Bestzeit Luftrennen', value: formatSeconds(bestAirRaceSec) },
    ...RACE_TRACK_ORDER.map((id) => ({
      label: `Bestzeit ${RACE_TRACK_DEFS[id].shortName}`,
      value: formatRaceTime(bestRaceTimesSec[id]),
    })),
    { label: 'Gekaufte Fahrzeuge', value: String(vehiclesBought) },
    { label: 'Firmen', value: `${metrics.businessesOwned}/${BUSINESS_ORDER.length}` },
    { label: 'Sammlung', value: `${collection.found}/${COLLECTION_TOTAL}` },
    { label: 'Foto-Album', value: `${collection.photosFound}/${PHOTO_MOTIF_TOTAL}` },
    { label: 'Platzierte Möbel', value: String(countFurnitureItems(save.furniture?.layouts)) },
    { label: 'Möbelarten', value: String(countFurnitureTypes(save.furniture?.layouts)) },
  ];
  return {
    playTimeSec: Math.max(0, stats?.playTimeSec ?? 0),
    distanceCarKm,
    moneyEarned,
    missionsDone,
    sideMissionsDone: metrics.sideMissionsDone,
    starActions: metrics.starActions,
    accuracyPct,
    bestShootingSec,
    bestBoatRaceSec,
    bestAirRaceSec,
    bestRaceTimesSec,
    racesCompleted,
    racesWon,
    vehiclesBought,
    businessesOwned: metrics.businessesOwned,
    rows,
  };
}
