import { MISSION_DEFS } from '../missions/types';
import type { GameSave } from '../save/SaveManager';
import { KIEZPAKET_COUNT, countCollectedKiezpakete } from './extrasData';
import { countJobs2Certificates, countJobs2Completed } from '../jobs2/jobs2Data';
import { countFurnitureItems, countFurnitureTypes } from './furnitureData';

/**
 * Reine Daten und Ableitungen für Erfolge, Pausen-Statistik und Debug.
 * Ohne Three/DOM, dadurch deterministisch testbar.
 */

export type AchievementId =
  | 'firstJob'
  | 'cityFamous'
  | 'packageCollector'
  | 'taxiTycoon'
  | 'cleanDriver'
  | 'escapeWanted'
  | 'firstWeapon'
  | 'tuner'
  | 'mechanic'
  | 'regular'
  | 'coldKiller'
  | 'moneyRain';

export interface AchievementDef {
  id: AchievementId;
  title: string;
  description: string;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'firstJob', title: 'Erster Job', description: 'Erste Mission erledigt' },
  { id: 'cityFamous', title: 'Stadtbekannt', description: 'Alle Missionen erledigt' },
  { id: 'packageCollector', title: 'Paketsammler', description: 'Alle 25 Kiezpakete gesammelt' },
  { id: 'taxiTycoon', title: 'Taxi-Tycoon', description: '5 Taxifahrten abgeschlossen' },
  { id: 'cleanDriver', title: 'Sauberer Fahrer', description: 'Lieferung mit mindestens 90 % Paket' },
  { id: 'escapeWanted', title: 'Fahndung entkommen', description: 'Fahndung ab 3 Sternen auf 0 gebracht' },
  { id: 'firstWeapon', title: 'Erste Waffe', description: 'Vesper MK-2 oder Bellwether 12 gekauft' },
  { id: 'tuner', title: 'Tuner', description: 'Ein Auto umlackiert' },
  { id: 'mechanic', title: 'Schrauber', description: 'Ein Auto repariert' },
  { id: 'regular', title: 'Stammgast', description: 'Einen Hotdog gegessen' },
  { id: 'coldKiller', title: 'Kalter Krieger', description: '10 Ziele ausgeschaltet' },
  { id: 'moneyRain', title: 'Geldregen', description: 'Mindestens 2000 $ Kasse' },
];

export const ACHIEVEMENT_TOTAL = ACHIEVEMENTS.length;

export interface AchievementView extends AchievementDef {
  unlocked: boolean;
}

/** Anzahl der Missionen, die für "Stadtbekannt" zählen (mindestens 3). */
export function getMissionTarget(): number {
  return Math.max(3, Object.keys(MISSION_DEFS).length);
}

/** Zählt gültige, eindeutige erledigte Missionen. */
export function countCompletedMissions(save: GameSave): number {
  const known = MISSION_DEFS as Record<string, unknown>;
  const seen = new Set<string>();
  for (const id of save.missions.completed) {
    if (Object.prototype.hasOwnProperty.call(known, id)) seen.add(id);
  }
  return seen.size;
}

export interface MenuStats {
  missionsDone: number;
  missionsTotal: number;
  packages: number;
  packagesTotal: number;
  taxiJobs: number;
  cash: number;
  wantedStars: number;
  distanceM: number;
  playTimeSec: number;
  distanceFootM: number;
  distanceCarM: number;
  moneyEarned: number;
  racesCompleted: number;
  jobsCompleted: number;
  wantedEscapes: number;
  arrests: number;
  vehiclesOwned: number;
  /** Verdiente Job-Zertifikate aus Nebenjobs Runde 2 (additiv ab v4.0). */
  jobCertificates?: number;
  /** Erfolgreich erledigte Aufträge der Nebenjobs Runde 2 (additiv ab v4.0). */
  jobs2Completed?: number;
  /** Platzierte Möbelstücke in allen Wohnungen (additiv ab v6.3). */
  furnitureItems?: number;
  /** Verschiedene Möbelarten in allen Wohnungen (additiv ab v6.3). */
  furnitureTypes?: number;
}

/** Werte für den Statistik-Abschnitt im Pausenmenü. */
export function computeMenuStats(save: GameSave): MenuStats {
  const storedCount = Object.values(save.garages?.stored ?? {}).reduce((sum, list) => sum + list.length, 0);
  return {
    missionsDone: countCompletedMissions(save),
    missionsTotal: getMissionTarget(),
    packages: countCollectedKiezpakete(save.pickups.collected),
    packagesTotal: KIEZPAKET_COUNT,
    taxiJobs: save.stats.taxiJobs,
    cash: save.player.cash,
    wantedStars: Math.max(0, Math.min(5, Math.round(save.wanted.level))),
    distanceM: save.stats.distanceM,
    playTimeSec: save.stats.playTimeSec,
    distanceFootM: save.stats.distanceFootM ?? 0,
    distanceCarM: save.stats.distanceCarM ?? 0,
    moneyEarned: save.stats.moneyEarned ?? 0,
    racesCompleted: save.stats.racesCompleted ?? 0,
    jobsCompleted: save.stats.jobsCompleted ?? 0,
    wantedEscapes: save.stats.wantedEscapes ?? 0,
    arrests: save.justice?.arrests ?? 0,
    vehiclesOwned: save.garage.owned.length + storedCount,
    jobCertificates: countJobs2Certificates(save.jobs2),
    jobs2Completed: countJobs2Completed(save.jobs2),
    furnitureItems: countFurnitureItems(save.furniture?.layouts),
    furnitureTypes: countFurnitureTypes(save.furniture?.layouts),
  };
}

/** Erfolgsliste inkl. Abhak-Status aus dem Spielstand. */
export function getAchievementViews(save: GameSave): AchievementView[] {
  return ACHIEVEMENTS.map((def) => ({
    ...def,
    unlocked: save.achievements[def.id] === true,
  }));
}

/** Alle Erfolge, die sich direkt aus Save-Werten ableiten lassen. */
export function deriveAchievementIds(save: GameSave): AchievementId[] {
  const ids: AchievementId[] = [];
  const missionsDone = countCompletedMissions(save);
  if (missionsDone >= 1) ids.push('firstJob');
  if (missionsDone >= getMissionTarget()) ids.push('cityFamous');
  if (countCollectedKiezpakete(save.pickups.collected) >= KIEZPAKET_COUNT) ids.push('packageCollector');
  if (save.stats.taxiJobs >= 5) ids.push('taxiTycoon');
  if (save.weapons.owned.includes('smg') || save.weapons.owned.includes('shotgun')) ids.push('firstWeapon');
  if (save.stats.repaints >= 1) ids.push('tuner');
  if (save.stats.repairs >= 1) ids.push('mechanic');
  if (save.stats.hotdogs >= 1) ids.push('regular');
  if (save.stats.kills >= 10) ids.push('coldKiller');
  if (save.player.cash >= 2000) ids.push('moneyRain');
  return ids;
}

/** Ausserhalb des Spielstands abgeleitete Erfolge (Events). */
export const EVENT_ACHIEVEMENT_IDS: readonly AchievementId[] = ['cleanDriver', 'escapeWanted'];
