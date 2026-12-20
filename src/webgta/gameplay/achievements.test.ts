import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import { MISSION_DEFS } from '../missions/types.ts';
import type { WebGtaEvents } from '../core/events.ts';
import { SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { AchievementManager } from './Achievements.ts';
import {
  ACHIEVEMENTS,
  computeFullStats,
  computeMenuStats,
  deriveAchievementIds,
  getAchievementProgress,
  getAchievementViews,
  getMissionTarget,
} from './achievementsData.ts';
import { KIEZPAKETE } from './extrasData.ts';
import { defaultFurnitureLayout } from './furnitureData.ts';
import { DEFAULT_TUNING } from '../vehicle/tuning.ts';
import { PHOTO_MOTIFS } from '../collections/collectionData.ts';
import { getCareerStats } from '../career/careerData.ts';

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function setup(storage = new MemoryStorage()) {
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  const bus = new EventBus<WebGtaEvents>();
  save.attachToBus(bus);
  const toasts: WebGtaEvents['onNotification'][] = [];
  bus.on('onNotification', (payload) => toasts.push(payload));
  let sounds = 0;
  const achievements = new AchievementManager({
    save,
    bus,
    onUnlock: () => {
      sounds += 1;
    },
  });
  return { storage, save, bus, toasts, achievements, sounds: () => sounds };
}

test('Erfolgsliste: 29 Erfolge, anfangs alle offen', () => {
  const { save, achievements } = setup();
  assert.equal(ACHIEVEMENTS.length, 29);
  assert.deepEqual(ACHIEVEMENTS.map((item) => item.id).sort(), [
    'cityFamous',
    'cleanDriver',
    'coldKiller',
    'escapeWanted',
    'firstJob',
    'firstWeapon',
    'mechanic',
    'moneyRain',
    'packageCollector',
    'regular',
    'tuner',
    'taxiTycoon',
    'subwayRing',
    'angler',
    'cleanHeist',
    'allHeists',
    'workshopMaster',
    'auctionWinner',
    'dailyStreak5',
    'dailyStreak7',
    'containerStealth',
    'festivalChampion',
    'prisonEscapeDual',
    'homeFurnished',
    'photoCollector',
    'streetTalker',
    'fullTuner',
    'eisenkaiAbgang',
    'eisenkaiWaechter',
  ].sort());
  const list = achievements.getList();
  assert.equal(list.length, 29);
  assert.ok(list.every((item) => !item.unlocked));
  assert.ok(getMissionTarget() >= 3);
  assert.equal(save.state.achievements.firstJob, undefined);
});

test('Erster Job: erste Mission schaltet frei, Toast und Sound einmalig, kein Doppel', () => {
  const { save, bus, toasts, achievements, sounds } = setup();
  bus.emit('onMissionUpdate', {
    missionId: 'race',
    status: 'completed',
    checkpointIndex: 8,
    checkpointTotal: 8,
    timeLeftSec: null,
    message: 'Fertig',
  });
  assert.equal(save.hasAchievement('firstJob'), true);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0]!.text, /Erster Job/);
  assert.equal(sounds(), 1);

  // Zweite Meldung derselben Mission darf nicht erneut freischalten.
  bus.emit('onMissionUpdate', {
    missionId: 'race',
    status: 'completed',
    checkpointIndex: 8,
    checkpointTotal: 8,
    timeLeftSec: null,
    message: 'Fertig',
  });
  assert.equal(toasts.length, 1);
  assert.equal(sounds(), 1);
  assert.equal(achievements.getDebugState().unlocked.filter((id) => id === 'firstJob').length, 1);
});

test('Stadtbekannt: alle vorhandenen Missionen erledigt', () => {
  const { save, bus, achievements } = setup();
  const target = getMissionTarget();
  const ids = Object.keys(MISSION_DEFS).slice(0, target);
  assert.equal(ids.length, target);
  for (const id of ids) {
    bus.emit('onMissionUpdate', {
      missionId: id,
      status: 'completed',
      checkpointIndex: 1,
      checkpointTotal: 1,
      timeLeftSec: null,
      message: 'Fertig',
    });
  }
  assert.equal(save.hasAchievement('cityFamous'), true);
  assert.equal(achievements.getDebugState().unlocked.includes('cityFamous'), true);
});

test('Paketsammler, Taxi-Tycoon, Geldregen und erste Waffe aus Save-Werten', () => {
  const { save, achievements } = setup();
  for (const paket of KIEZPAKETE) save.addCollectedPickup(paket.id);
  save.updateStats({ taxiJobs: 5 });
  save.updatePlayer({ cash: 2000 });
  save.updateWeapons({ owned: ['fists', 'pistol', 'smg'] });
  save.save('manual');
  const list = achievements.getList();
  const done = new Set(list.filter((item) => item.unlocked).map((item) => item.id));
  assert.ok(done.has('packageCollector'));
  assert.ok(done.has('taxiTycoon'));
  assert.ok(done.has('moneyRain'));
  assert.ok(done.has('firstWeapon'));
});

test('Tuner, Schrauber, Stammgast und Kalter Krieger über Zähler', () => {
  const { save, bus } = setup();
  save.updateStats({ repaints: 1, repairs: 1, hotdogs: 1 });
  save.save('manual');
  for (let i = 0; i < 10; i += 1) {
    bus.emit('onDamage', {
      targetId: `npc-${i}`,
      targetKind: 'npc',
      amount: 50,
      health: 0,
      sourceId: 'player',
      position: { x: 0, y: 0, z: 0 },
    });
  }
  assert.equal(save.state.stats.kills, 10);
  const unlocked = new Set(deriveAchievementIds(save.state));
  assert.ok(unlocked.has('tuner'));
  assert.ok(unlocked.has('mechanic'));
  assert.ok(unlocked.has('regular'));
  assert.ok(unlocked.has('coldKiller'));
  assert.equal(getAchievementViews(save.state).filter((item) => item.unlocked).length >= 4, true);
});

test('Sauberer Fahrer: Lieferung mit mindestens 90 % Paket', () => {
  const { save, bus } = setup();
  save.updateMissions({ active: 'delivery', packageCondition: 90 });
  bus.emit('onMissionUpdate', {
    missionId: 'delivery',
    status: 'started',
    checkpointIndex: 0,
    checkpointTotal: 3,
    timeLeftSec: 75,
    message: 'Paket 90 %',
  });
  assert.equal(save.hasAchievement('cleanDriver'), false);
  bus.emit('onMissionUpdate', {
    missionId: 'delivery',
    status: 'completed',
    checkpointIndex: 3,
    checkpointTotal: 3,
    timeLeftSec: 20,
    message: 'Abgeliefert',
  });
  assert.equal(save.hasAchievement('cleanDriver'), true);

  // Unsaubere Lieferung in einem frischen Spiel schaltet nicht frei.
  const second = setup();
  second.save.updateMissions({ active: 'delivery', packageCondition: 60 });
  second.bus.emit('onMissionUpdate', {
    missionId: 'delivery',
    status: 'completed',
    checkpointIndex: 3,
    checkpointTotal: 3,
    timeLeftSec: 20,
    message: 'Abgeliefert',
  });
  assert.equal(second.save.hasAchievement('cleanDriver'), false);
});

test('Fahndung entkommen: ab 3 Sternen auf 0', () => {
  const { save, bus } = setup();
  bus.emit('onWantedChange', { level: 2, previousLevel: 0, heat: 15, inPursuit: true, reason: 'test' });
  bus.emit('onWantedChange', { level: 0, previousLevel: 2, heat: 0, inPursuit: false, reason: 'test' });
  assert.equal(save.hasAchievement('escapeWanted'), false);

  bus.emit('onWantedChange', { level: 3, previousLevel: 0, heat: 50, inPursuit: true, reason: 'test' });
  bus.emit('onWantedChange', { level: 1, previousLevel: 3, heat: 20, inPursuit: true, reason: 'test' });
  assert.equal(save.hasAchievement('escapeWanted'), false);
  bus.emit('onWantedChange', { level: 0, previousLevel: 1, heat: 0, inPursuit: false, reason: 'test' });
  assert.equal(save.hasAchievement('escapeWanted'), true);
});

test('Fahndung entkommen: Neustart uebernimmt die alte Sterne-Spitze nicht', () => {
  const { save, bus } = setup();
  bus.emit('onWantedChange', { level: 3, previousLevel: 0, heat: 50, inPursuit: true, reason: 'test' });
  assert.equal(save.hasAchievement('escapeWanted'), false);

  // Neues Spiel: Fortschritt zurueck, laufende Fahndung endet nicht als "entkommen".
  save.resetProgress();
  save.save('manual');
  bus.emit('onWantedChange', { level: 1, previousLevel: 0, heat: 12, inPursuit: true, reason: 'test' });
  bus.emit('onWantedChange', { level: 0, previousLevel: 1, heat: 0, inPursuit: false, reason: 'test' });
  assert.equal(save.hasAchievement('escapeWanted'), false);

  // Auch ohne save() zwischen Reset und Ereignis darf die alte Spitze nicht durchschlagen.
  bus.emit('onWantedChange', { level: 3, previousLevel: 0, heat: 50, inPursuit: true, reason: 'test' });
  save.resetProgress();
  bus.emit('onWantedChange', { level: 1, previousLevel: 0, heat: 12, inPursuit: true, reason: 'test' });
  bus.emit('onWantedChange', { level: 0, previousLevel: 1, heat: 0, inPursuit: false, reason: 'test' });
  assert.equal(save.hasAchievement('escapeWanted'), false);
});

test('Nach dem Laden: bereits freigeschaltete Erfolge werden nicht erneut gemeldet', () => {
  const storage = new MemoryStorage();
  const first = setup(storage);
  first.save.updatePlayer({ cash: 2500 });
  first.save.save('manual');
  assert.equal(first.save.hasAchievement('moneyRain'), true);
  assert.ok(first.toasts.length >= 1);
  const toastCount = first.toasts.length;
  first.achievements.dispose();

  // Neuer Manager auf demselben Speicher: keine neuen Toasts, kein Doppel.
  const second = setup(storage);
  assert.equal(second.save.hasAchievement('moneyRain'), true);
  assert.equal(second.toasts.length, 0);
  second.bus.emit('onPlayerStatsChange', { health: 100, armor: 0, stamina: 100, cash: 2500 });
  assert.equal(second.toasts.length, 0);
  assert.ok(toastCount >= 1);
});

test('Save-Roundtrip: Erfolge, neue Zähler und Zielhilfe-Einstellung', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  // Standard: Zielhilfe an (auch Touch).
  assert.equal(save.state.settings.aimAssist, true);
  save.updateSettings({ aimAssist: false });
  assert.equal(save.state.settings.aimAssist, false);
  save.setAchievement('firstJob');
  // Nochmal setzen liefert false (kein Doppel-Freischalten).
  assert.equal(save.setAchievement('firstJob'), false);
  save.updateStats({ repairs: 2, repaints: 3, hotdogs: 4, kills: 7 });
  save.save('manual');

  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.state.settings.aimAssist, false);
  assert.deepEqual(loaded.state.achievements, { firstJob: true });
  assert.equal(loaded.state.stats.repairs, 2);
  assert.equal(loaded.state.stats.repaints, 3);
  assert.equal(loaded.state.stats.hotdogs, 4);
  assert.equal(loaded.state.stats.kills, 7);

  // Alte Spielstände ohne Zielhilfe/Erfolge: Startwerte (Zielhilfe an, keine Erfolge).
  const old = sanitizeSave({ player: { cash: 123 }, settings: { preset: 'low' } });
  assert.equal(old.settings.aimAssist, true);
  assert.deepEqual(old.achievements, {});
  // Ungültige Erfolgswerte werden verworfen.
  const dirty = sanitizeSave({ achievements: { firstJob: true, broken: 'ja', no: false } });
  assert.deepEqual(dirty.achievements, { firstJob: true });
});

test('Pausen-Statistik wird aus dem Spielstand berechnet', () => {
  const { save } = setup();
  save.updateMissions({ completed: ['race'] });
  save.addCollectedPickup(KIEZPAKETE[0]!.id);
  save.updateStats({ taxiJobs: 2, distanceM: 1500, playTimeSec: 125 });
  save.updatePlayer({ cash: 1234 });
  save.updateWanted({ level: 3, heat: 0.5, inPursuit: true });
  const stats = computeMenuStats(save.state);
  assert.equal(stats.missionsDone, 1);
  assert.equal(stats.missionsTotal, getMissionTarget());
  assert.equal(stats.packages, 1);
  assert.equal(stats.packagesTotal, 25);
  assert.equal(stats.taxiJobs, 2);
  assert.equal(stats.cash, 1234);
  assert.equal(stats.wantedStars, 3);
  assert.equal(stats.distanceM, 1500);
  assert.equal(stats.playTimeSec, 125);
});

function fullTuning() {
  return {
    ...DEFAULT_TUNING,
    engine: 3,
    turbo: 2,
    brakes: 2,
    gearbox: 2,
    exhaust: 2,
    suspension: 2,
  };
}

test('Neue Erfolge: Standardstand schaltet keinen davon frei', () => {
  const { save } = setup();
  const ids = new Set(deriveAchievementIds(save.state));
  for (const id of [
    'subwayRing',
    'angler',
    'cleanHeist',
    'allHeists',
    'workshopMaster',
    'auctionWinner',
    'dailyStreak5',
    'dailyStreak7',
    'containerStealth',
    'festivalChampion',
    'prisonEscapeDual',
    'homeFurnished',
    'photoCollector',
    'streetTalker',
    'fullTuner',
  ]) {
    assert.equal(ids.has(id as never), false, `${id} darf am Start nicht freigeschaltet sein`);
  }
});

test('Neuer Erfolg: U-Bahn-Ring komplett abgefahren', () => {
  const { save } = setup();
  assert.equal(deriveAchievementIds(save.state).includes('subwayRing'), false);
  save.updateStats({ trainLinesCompleted: 1 });
  assert.ok(deriveAchievementIds(save.state).includes('subwayRing'));
});

test('Neuer Erfolg: 10 Fische gefangen', () => {
  const { save } = setup();
  save.state.leisure.fishCaught = 9;
  assert.equal(deriveAchievementIds(save.state).includes('angler'), false);
  save.state.leisure.fishCaught = 10;
  assert.ok(deriveAchievementIds(save.state).includes('angler'));
});

test('Neuer Erfolg: sauberer Heist ohne Sterne', () => {
  const { save } = setup();
  save.state.heists.heists.juwelier.completed = 1;
  save.state.heists.heists.juwelier.lastStars = 2;
  assert.equal(deriveAchievementIds(save.state).includes('cleanHeist'), false);
  save.state.heists.heists.juwelier.lastStars = 0;
  assert.ok(deriveAchievementIds(save.state).includes('cleanHeist'));
});

test('Neuer Erfolg: alle drei Heists einmal', () => {
  const { save } = setup();
  for (const id of ['juwelier', 'bank'] as const) {
    save.state.heists.heists[id].completed = 1;
    save.state.heists.heists[id].lastStars = 2;
  }
  assert.equal(deriveAchievementIds(save.state).includes('allHeists'), false);
  save.state.heists.heists.transporter.completed = 1;
  save.state.heists.heists.transporter.lastStars = 2;
  assert.ok(deriveAchievementIds(save.state).includes('allHeists'));
});

test('Neuer Erfolg: Werkstatt auf Stufe 3', () => {
  const { save } = setup();
  save.state.workshopBusiness.owned = true;
  save.state.workshopBusiness.level = 2;
  assert.equal(deriveAchievementIds(save.state).includes('workshopMaster'), false);
  save.state.workshopBusiness.level = 3;
  assert.ok(deriveAchievementIds(save.state).includes('workshopMaster'));
});

test('Neuer Erfolg: Auktion gewonnen', () => {
  const { save } = setup();
  assert.equal(deriveAchievementIds(save.state).includes('auctionWinner'), false);
  save.state.auction.wonCount = 1;
  assert.ok(deriveAchievementIds(save.state).includes('auctionWinner'));
});

test('Neue Erfolge: 5 und 7 Tage Tagesaufgaben-Serie', () => {
  const { save } = setup();
  save.state.dailyTasks.bestStreak = 4;
  assert.equal(deriveAchievementIds(save.state).includes('dailyStreak5'), false);
  save.state.dailyTasks.bestStreak = 5;
  assert.ok(deriveAchievementIds(save.state).includes('dailyStreak5'));
  assert.equal(deriveAchievementIds(save.state).includes('dailyStreak7'), false);
  save.state.dailyTasks.bestStreak = 7;
  assert.ok(deriveAchievementIds(save.state).includes('dailyStreak7'));
});

test('Neuer Erfolg: Container-Überfall ohne Alarm (0 Sterne)', () => {
  const { save } = setup();
  assert.equal(deriveAchievementIds(save.state).includes('containerStealth'), false);
  save.updateStats({ containerRaidsStealth: 1 });
  assert.ok(deriveAchievementIds(save.state).includes('containerStealth'));
});

test('Neuer Erfolg: Fest-Wettbewerb gewonnen', () => {
  const { save } = setup();
  assert.equal(deriveAchievementIds(save.state).includes('festivalChampion'), false);
  save.state.festivalYear.completedFestivals = ['fruehlingsfest'];
  assert.ok(deriveAchievementIds(save.state).includes('festivalChampion'));
});

test('Neuer Erfolg: Gefängnis-Ausbruch auf zwei Wegen', () => {
  const { save } = setup();
  assert.equal(deriveAchievementIds(save.state).includes('prisonEscapeDual'), false);
  save.state.justice.escapes = 1;
  save.state.justice.escapeRoutes.laundry = 1;
  assert.equal(deriveAchievementIds(save.state).includes('prisonEscapeDual'), false);
  save.state.justice.escapes = 2;
  save.state.justice.escapeRoutes.yard = 1;
  assert.ok(deriveAchievementIds(save.state).includes('prisonEscapeDual'));

  // Alte Stände: Ausbruch über Lüftung (escapes) und Bestechung (bribes).
  const legacy = setup();
  legacy.save.state.justice.escapes = 1;
  assert.equal(deriveAchievementIds(legacy.save.state).includes('prisonEscapeDual'), false);
  legacy.save.state.justice.bribes = 1;
  assert.ok(deriveAchievementIds(legacy.save.state).includes('prisonEscapeDual'));
});

test('Neuer Erfolg: Wohnung möbliert', () => {
  const { save } = setup();
  assert.equal(deriveAchievementIds(save.state).includes('homeFurnished'), false);
  save.state.furniture.layouts['bude-eisenkai'] = [
    ...defaultFurnitureLayout('bude-eisenkai'),
    { id: 'extra-sofa', type: 'sofa', color: 'grau', x: 0, z: 0, rot: 0 },
  ];
  assert.ok(deriveAchievementIds(save.state).includes('homeFurnished'));
});

test('Neuer Erfolg: Bilder aus der Kamera gesammelt', () => {
  const { save } = setup();
  save.state.collections.photoAlbum = PHOTO_MOTIFS.slice(0, 4).map((motif, index) => ({
    motifId: motif.id,
    at: index + 1,
    data: null,
  }));
  assert.equal(deriveAchievementIds(save.state).includes('photoCollector'), false);
  save.state.collections.photoAlbum.push({ motifId: PHOTO_MOTIFS[4]!.id, at: 5, data: null });
  assert.ok(deriveAchievementIds(save.state).includes('photoCollector'));
});

test('Neuer Erfolg: 10 Gespräche mit Passanten', () => {
  const { save } = setup();
  save.updateStats({ pedestrianTalks: 9 });
  assert.equal(deriveAchievementIds(save.state).includes('streetTalker'), false);
  save.updateStats({ pedestrianTalks: 10 });
  assert.ok(deriveAchievementIds(save.state).includes('streetTalker'));
});

test('Neuer Erfolg: 3 Fahrzeuge voll getunt', () => {
  const { save } = setup();
  save.state.garage.tuning = { a: fullTuning(), b: fullTuning(), c: { ...DEFAULT_TUNING, engine: 3 } };
  assert.equal(deriveAchievementIds(save.state).includes('fullTuner'), false);
  save.state.garage.tuning.c = fullTuning();
  assert.ok(deriveAchievementIds(save.state).includes('fullTuner'));
});

test('Erfolgs-Zählung und Prozentanzeige mit letzten drei und nächsten Zielen', () => {
  const { save } = setup();
  const fresh = getAchievementProgress(save.state);
  assert.equal(fresh.total, 29);
  assert.equal(fresh.unlocked, 0);
  assert.equal(fresh.percent, 0);
  assert.equal(fresh.lastUnlocked.length, 0);
  assert.deepEqual(fresh.nextGoals.map((item) => item.id), ['firstJob', 'cityFamous', 'packageCollector']);

  save.setAchievement('firstJob');
  save.setAchievement('tuner');
  save.setAchievement('mechanic');
  const mid = getAchievementProgress(save.state);
  assert.equal(mid.unlocked, 3);
  assert.equal(mid.percent, Math.round((3 / 29) * 100));
  assert.deepEqual(mid.lastUnlocked.map((item) => item.id), ['mechanic', 'tuner', 'firstJob']);
  assert.deepEqual(mid.nextGoals.map((item) => item.id), ['cityFamous', 'packageCollector', 'taxiTycoon']);

  for (const def of ACHIEVEMENTS) save.setAchievement(def.id);
  const done = getAchievementProgress(save.state);
  assert.equal(done.unlocked, 29);
  assert.equal(done.percent, 100);
  assert.equal(done.nextGoals.length, 0);
});

test('Handy-Statistik zählt neue Systeme vollständig', () => {
  const { save } = setup();
  save.updateStats({ taxiJobs: 4, distanceM: 2500, moneyEarned: 4000, racesCompleted: 3, jobsCompleted: 2, playTimeSec: 600 });
  save.state.stats.moneySpent = 1500;
  save.state.career.counters.starActions = 5;
  save.state.justice.arrests = 2;
  save.state.justice.escapes = 1;
  save.state.justice.bribes = 1;
  save.state.heists.totalCompleted = 3;
  save.state.landStory.completed = ['land-ernte', 'land-vieh'];
  save.state.festivalYear.completedFestivals = ['fruehlingsfest'];
  save.state.leisure.fishCaught = 3;
  save.state.leisure.speciesCounts.rotfeder = 2;
  save.state.leisure.speciesCounts.barsch = 1;
  save.state.industrie.totalCompleted = 1;
  const full = computeFullStats(save.state);
  assert.equal(full.rides, 4);
  assert.equal(full.km, 2.5);
  assert.equal(full.moneyEarned, 4000);
  assert.equal(full.moneySpent, 1500);
  assert.equal(full.crimes, 5);
  assert.equal(full.arrests, 2);
  assert.equal(full.prisonEscapes, 2);
  assert.equal(full.racesCompleted, 3);
  assert.equal(full.jobsCompleted, 3);
  assert.equal(full.festivalsWon, 1);
  assert.equal(full.fishCaught, 3);
  assert.equal(full.fishBySpecies.rotfeder, 2);
  assert.equal(full.heistsCompleted, 3);
  assert.equal(full.ruralMissionsDone, 2);
  save.state.story.endingsSeen = ['sauber', 'waechter'];
  const fullWithStory = computeFullStats(save.state);
  assert.equal(fullWithStory.storyEndingsSeen, 2);
  assert.equal(full.playTimeSec, 600);

  const rows = new Map(getCareerStats(save.state).rows.map((row) => [row.label, row.value]));
  assert.equal(rows.get('Fahrten (Taxi)'), '4');
  assert.equal(rows.get('Ausgegebenes Geld'), '$1.500');
  assert.equal(rows.get('Straftaten'), '5');
  assert.equal(rows.get('Festnahmen'), '2');
  assert.equal(rows.get('Ausbrüche (Gefängnis)'), '2');
  assert.equal(rows.get('Heists'), '3');
  assert.equal(rows.get('Umland-Missionen (Landluft)'), '2');
  assert.equal(rows.get('Gesehene Story-Enden'), '2/10');
  assert.equal(rows.get('Feste'), '1');
  assert.equal(rows.get('Fisch · Rotfeder'), '2');
  assert.equal(rows.get('Fisch · Barsch'), '1');
});

test('Geld-Zählung: Einnahmen und Ausgaben über Transaktionen', () => {
  const { save, bus } = setup();
  bus.emit('onCashTransaction', { label: 'Job', amount: 500, kind: 'reward' });
  bus.emit('onCashTransaction', { label: 'Waffe', amount: -250, kind: 'purchase' });
  bus.emit('onCashTransaction', { label: 'Bußgeld', amount: -100, kind: 'fine' });
  assert.equal(save.state.stats.moneyEarned, 500);
  assert.equal(save.state.stats.moneySpent, 350);
  assert.equal(computeFullStats(save.state).moneySpent, 350);
});

test('Neue Statistik-Zähler werden gespeichert und alte Stände bleiben kompatibel', () => {
  const old = sanitizeSave({ achievements: { firstJob: true }, stats: { taxiJobs: 3 } });
  assert.deepEqual(old.achievements, { firstJob: true });
  assert.equal(old.stats.moneySpent, 0);
  assert.equal(old.stats.pedestrianTalks, 0);
  assert.equal(old.stats.containerRaidsStealth, 0);
  assert.equal(old.stats.trainLinesCompleted, 0);
  const oldIds = new Set(deriveAchievementIds(old));
  assert.equal(oldIds.has('streetTalker'), false);
  assert.equal(oldIds.has('subwayRing'), false);

  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.setAchievement('firstJob');
  save.updateStats({ moneySpent: 250, pedestrianTalks: 10, containerRaidsStealth: 1, trainLinesCompleted: 2 });
  save.save('manual');
  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.state.achievements.firstJob, true);
  assert.equal(loaded.state.achievements.streetTalker ?? undefined, undefined);
  assert.equal(loaded.state.stats.moneySpent, 250);
  assert.equal(loaded.state.stats.pedestrianTalks, 10);
  assert.equal(loaded.state.stats.containerRaidsStealth, 1);
  assert.equal(loaded.state.stats.trainLinesCompleted, 2);
});

test('Neue Erfolge: beide Ausgänge von Kapitel 12 aus dem Story-Spielstand', () => {
  const { save, achievements } = setup();
  assert.equal(deriveAchievementIds(save.state).includes('eisenkaiAbgang'), false);
  assert.equal(deriveAchievementIds(save.state).includes('eisenkaiWaechter'), false);
  // Alter Spielstand mit Kapitel-10-Ende zählt nicht als Kapitel-12-Erfolg.
  save.state.story.endingsSeen = ['sauber'];
  assert.equal(deriveAchievementIds(save.state).includes('eisenkaiAbgang'), false);
  assert.equal(deriveAchievementIds(save.state).includes('eisenkaiWaechter'), false);
  save.state.story.endingsSeen = ['sauber', 'beute'];
  assert.ok(deriveAchievementIds(save.state).includes('eisenkaiAbgang'));
  assert.equal(deriveAchievementIds(save.state).includes('eisenkaiWaechter'), false);
  save.state.story.endingsSeen = ['sauber', 'beute', 'waechter'];
  save.save('manual');
  const unlocked = new Set(achievements.getList().filter((item) => item.unlocked).map((item) => item.id));
  assert.ok(unlocked.has('eisenkaiAbgang'));
  assert.ok(unlocked.has('eisenkaiWaechter'));
});
