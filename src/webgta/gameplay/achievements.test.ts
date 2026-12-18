import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import { MISSION_DEFS } from '../missions/types.ts';
import type { WebGtaEvents } from '../core/events.ts';
import { SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { AchievementManager } from './Achievements.ts';
import {
  ACHIEVEMENTS,
  computeMenuStats,
  deriveAchievementIds,
  getAchievementViews,
  getMissionTarget,
} from './achievementsData.ts';
import { KIEZPAKETE } from './extrasData.ts';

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

test('Erfolgsliste: 12 Erfolge, anfangs alle offen', () => {
  const { save, achievements } = setup();
  assert.equal(ACHIEVEMENTS.length, 12);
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
  ].sort());
  const list = achievements.getList();
  assert.equal(list.length, 12);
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
