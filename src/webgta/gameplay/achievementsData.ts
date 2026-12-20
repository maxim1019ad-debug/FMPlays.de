import { MISSION_DEFS } from '../missions/types';
import type { GameSave } from '../save/SaveManager';
import { KIEZPAKET_COUNT, countCollectedKiezpakete } from './extrasData';
import { countJobs2Certificates, countJobs2Completed } from '../jobs2/jobs2Data';
import { countFurnitureItems, countFurnitureTypes, defaultFurnitureLayout } from './furnitureData';
import { SAFEHOUSE_IDS } from './safehouseData';
import { HEIST_IDS } from '../heists/heistData';
import { sanitizeTuning, type VehicleTuning } from '../vehicle/tuning';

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
  | 'moneyRain'
  | 'subwayRing'
  | 'angler'
  | 'cleanHeist'
  | 'allHeists'
  | 'workshopMaster'
  | 'auctionWinner'
  | 'dailyStreak5'
  | 'dailyStreak7'
  | 'containerStealth'
  | 'festivalChampion'
  | 'prisonEscapeDual'
  | 'homeFurnished'
  | 'photoCollector'
  | 'streetTalker'
  | 'fullTuner'
  | 'eisenkaiAbgang'
  | 'eisenkaiWaechter';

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
  { id: 'subwayRing', title: 'Ringfahrer', description: 'Einen U-Bahn-Ring komplett abgefahren' },
  { id: 'angler', title: 'Angler', description: '10 Fische gefangen' },
  { id: 'cleanHeist', title: 'Sauberer Heist', description: 'Einen Heist mit 0 Sternen abgeschlossen' },
  { id: 'allHeists', title: 'Alle drei Heists', description: 'Juwelier, Kronenbank und Geldtransporter je einmal erledigt' },
  { id: 'workshopMaster', title: 'Meisterwerkstatt', description: 'Die Werkstatt auf Stufe 3 ausgebaut' },
  { id: 'auctionWinner', title: 'Auktionssieger', description: 'Eine Auktion gewonnen' },
  { id: 'dailyStreak5', title: 'Dranbleiber', description: '5 Tage in Folge alle Tagesaufgaben erledigt' },
  { id: 'dailyStreak7', title: 'Serienwoche', description: '7 Tage in Folge alle Tagesaufgaben erledigt' },
  { id: 'containerStealth', title: 'Container-Überfall ohne Alarm', description: 'Container-Überfall mit 0 Fahndungssternen abgeschlossen' },
  { id: 'festivalChampion', title: 'Fest-Sieger', description: 'Einen Fest-Wettbewerb gewonnen' },
  { id: 'prisonEscapeDual', title: 'Ausbrecherkönig', description: 'Aus dem Gefängnis auf zwei verschiedenen Wegen ausgebrochen' },
  { id: 'homeFurnished', title: 'Wohnung möbliert', description: 'Zusätzliche Möbel in einer Wohnung aufgestellt' },
  { id: 'photoCollector', title: 'Fotograf', description: '5 Bilder aus der Kamera im Album gesammelt' },
  { id: 'streetTalker', title: 'Stadtgespräch', description: '10 Gespräche mit Passanten geführt' },
  { id: 'fullTuner', title: 'Volltuning', description: '3 Fahrzeuge voll getunt' },
  { id: 'eisenkaiAbgang', title: 'Abgang mit Beute', description: 'Kapitel 12 mit „Geld nehmen und verschwinden“ beendet' },
  { id: 'eisenkaiWaechter', title: 'Wächter der Stadt', description: 'Kapitel 12 mit „Bleiben und die Stadt beschützen“ beendet' },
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

/** Zählt Fahrzeuge, bei denen alle Leistungsteile auf der höchsten Stufe sind. */
export function countFullyTunedVehicles(tuning: Record<string, VehicleTuning> | undefined): number {
  if (!tuning) return 0;
  let count = 0;
  for (const raw of Object.values(tuning)) {
    const clean = sanitizeTuning(raw);
    if (
      clean.engine >= 3 &&
      clean.turbo >= 2 &&
      clean.brakes >= 2 &&
      clean.gearbox >= 2 &&
      clean.exhaust >= 2 &&
      clean.suspension >= 2
    ) {
      count += 1;
    }
  }
  return count;
}

/** Zusätzlich aufgestellte Möbel gegenüber der Standardeinrichtung je Wohnung. */
export function countExtraFurniture(save: GameSave): number {
  let total = 0;
  for (const id of SAFEHOUSE_IDS) {
    const items = save.furniture?.layouts?.[id]?.length ?? 0;
    total += Math.max(0, items - defaultFurnitureLayout(id).length);
  }
  return total;
}

/** Vollständige Zahlen der Handy-Statistik. */
export interface FullStats {
  rides: number;
  km: number;
  moneyEarned: number;
  moneySpent: number;
  crimes: number;
  arrests: number;
  prisonEscapes: number;
  racesWon: number;
  racesCompleted: number;
  jobsCompleted: number;
  festivalsWon: number;
  fishCaught: number;
  fishBySpecies: Record<string, number>;
  heistsCompleted: number;
  ruralMissionsDone: number;
  /** Gesehene Story-Enden (Kapitel 1–12, additiv ab v10.0). */
  storyEndingsSeen: number;
  playTimeSec: number;
}

export function computeFullStats(save: GameSave): FullStats {
  const stats = save.stats;
  const racesWon = Object.values(save.races?.wins ?? {}).reduce((sum, n) => sum + Math.max(0, Math.round(n ?? 0)), 0);
  let fishBySpecies: Record<string, number> = { ...(save.leisure?.speciesCounts ?? {}) };
  if (Object.keys(fishBySpecies).length === 0) {
    fishBySpecies = {};
    for (const fish of save.leisure?.fish ?? []) {
      fishBySpecies[fish.species] = (fishBySpecies[fish.species] ?? 0) + 1;
    }
  }
  return {
    rides: Math.max(0, Math.round(stats.taxiJobs ?? 0)),
    km: Math.max(0, (stats.distanceM ?? 0) / 1000),
    moneyEarned: Math.max(0, Math.round(stats.moneyEarned ?? 0)),
    moneySpent: Math.max(0, Math.round(stats.moneySpent ?? 0)),
    crimes: Math.max(0, Math.round(save.career?.counters?.starActions ?? 0)),
    arrests: Math.max(0, Math.round(save.justice?.arrests ?? 0)),
    prisonEscapes: Math.max(0, Math.round((save.justice?.escapes ?? 0) + (save.justice?.bribes ?? 0))),
    racesWon,
    racesCompleted: Math.max(0, Math.round(stats.racesCompleted ?? 0)),
    jobsCompleted: Math.max(0, Math.round(stats.jobsCompleted ?? 0) + countJobs2Completed(save.jobs2) + (save.industrie?.totalCompleted ?? 0)),
    festivalsWon: save.festivalYear?.completedFestivals?.length ?? 0,
    fishCaught: Math.max(0, Math.round(save.leisure?.fishCaught ?? 0)),
    fishBySpecies,
    heistsCompleted: Math.max(0, Math.round(save.heists?.totalCompleted ?? 0)),
    ruralMissionsDone: save.landStory?.completed?.length ?? 0,
    storyEndingsSeen: save.story?.endingsSeen?.length ?? 0,
    playTimeSec: Math.max(0, stats.playTimeSec ?? 0),
  };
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
  /** Ausgegebenes Geld in Dollar (additiv ab v9.4). */
  moneySpent?: number;
  /** Gespräche mit Passanten (additiv ab v9.4). */
  pedestrianTalks?: number;
  /** Container-Überfälle ohne Sterne (additiv ab v9.4). */
  containerRaidsStealth?: number;
  /** Abgefahrene U-Bahn-Ringe (additiv ab v9.4). */
  trainLinesCompleted?: number;
  /** Gefangene Fische (additiv ab v9.4). */
  fishCaught?: number;
  /** Erledigte Heists (additiv ab v9.4). */
  heistsCompleted?: number;
  /** Gewonnene Fest-Wettbewerbe (additiv ab v9.4). */
  festivalsWon?: number;
  /** Erledigte Umland-Missionen (Landluft, additiv ab v9.4). */
  landMissionsDone?: number;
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
    moneySpent: save.stats.moneySpent ?? 0,
    pedestrianTalks: save.stats.pedestrianTalks ?? 0,
    containerRaidsStealth: save.stats.containerRaidsStealth ?? 0,
    trainLinesCompleted: save.stats.trainLinesCompleted ?? 0,
    fishCaught: save.leisure?.fishCaught ?? 0,
    heistsCompleted: save.heists?.totalCompleted ?? 0,
    festivalsWon: save.festivalYear?.completedFestivals?.length ?? 0,
    landMissionsDone: save.landStory?.completed?.length ?? 0,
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
  if ((save.stats.trainLinesCompleted ?? 0) >= 1) ids.push('subwayRing');
  if ((save.leisure?.fishCaught ?? 0) >= 10) ids.push('angler');
  const heistSave = save.heists;
  if (heistSave) {
    const doneIds = HEIST_IDS.filter((id) => (heistSave.heists?.[id]?.completed ?? 0) > 0);
    if (doneIds.some((id) => (heistSave.heists?.[id]?.lastStars ?? 0) === 0)) ids.push('cleanHeist');
    if (doneIds.length >= HEIST_IDS.length) ids.push('allHeists');
  }
  if (save.workshopBusiness?.owned === true && (save.workshopBusiness.level ?? 0) >= 3) ids.push('workshopMaster');
  if ((save.auction?.wonCount ?? 0) >= 1) ids.push('auctionWinner');
  const bestStreak = save.dailyTasks?.bestStreak ?? 0;
  if (bestStreak >= 5) ids.push('dailyStreak5');
  if (bestStreak >= 7) ids.push('dailyStreak7');
  if ((save.stats.containerRaidsStealth ?? 0) >= 1) ids.push('containerStealth');
  if ((save.festivalYear?.completedFestivals?.length ?? 0) >= 1) ids.push('festivalChampion');
  const justice = save.justice;
  const escapeRoutes = justice?.escapeRoutes;
  const distinctEscapeRoutes = escapeRoutes
    ? Object.values(escapeRoutes).filter((count) => (count ?? 0) > 0).length
    : 0;
  const legacyTwoWays = (justice?.escapes ?? 0) >= 1 && (justice?.bribes ?? 0) >= 1;
  if (distinctEscapeRoutes >= 2 || legacyTwoWays) ids.push('prisonEscapeDual');
  if (countExtraFurniture(save) >= 1) ids.push('homeFurnished');
  if ((save.collections?.photoAlbum?.length ?? 0) >= 5) ids.push('photoCollector');
  if ((save.stats.pedestrianTalks ?? 0) >= 10) ids.push('streetTalker');
  if (countFullyTunedVehicles(save.garage?.tuning) >= 3) ids.push('fullTuner');
  const storyEndings = save.story?.endingsSeen ?? [];
  if (storyEndings.includes('beute')) ids.push('eisenkaiAbgang');
  if (storyEndings.includes('waechter')) ids.push('eisenkaiWaechter');
  return ids;
}

/** Ausserhalb des Spielstands abgeleitete Erfolge (Events). */
export const EVENT_ACHIEVEMENT_IDS: readonly AchievementId[] = ['cleanDriver', 'escapeWanted'];

export interface AchievementProgress {
  total: number;
  unlocked: number;
  percent: number;
  lastUnlocked: AchievementView[];
  nextGoals: AchievementView[];
}

/** Fortschritts-Übersicht: Prozent, letzte drei Erfolge und nächste drei Ziele. */
export function getAchievementProgress(save: GameSave): AchievementProgress {
  const views = getAchievementViews(save);
  const total = views.length;
  const unlockedViews = views.filter((view) => view.unlocked);
  const unlocked = unlockedViews.length;
  const byId = new Map(views.map((view) => [view.id, view]));
  const unlockOrder = Object.keys(save.achievements ?? {}).filter((id) => save.achievements[id] === true);
  const lastUnlocked = unlockOrder
    .slice(-3)
    .reverse()
    .map((id) => byId.get(id as AchievementId))
    .filter((view): view is AchievementView => view !== undefined);
  const nextGoals = views.filter((view) => !view.unlocked).slice(0, 3);
  return {
    total,
    unlocked,
    percent: total > 0 ? Math.round((unlocked / total) * 100) : 0,
    lastUnlocked,
    nextGoals,
  };
}
