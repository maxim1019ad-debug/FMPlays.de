import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import { SaveManager, createDefaultSave, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { CareerSystem } from './CareerSystem.ts';
import {
  CAREER_ACHIEVEMENTS,
  CAREER_ACHIEVEMENT_TOTAL,
  CAREER_GROUPS,
  collectCareerMetrics,
  countTuningParts,
  getCareerAchievementViews,
  getCareerStats,
  sanitizeCareerSave,
} from './careerData.ts';
import { DEFAULT_TUNING } from '../vehicle/tuning.ts';
import { SIDE_MISSION_ORDER } from '../sidemissions/sideMissionsData.ts';
import { BUSINESS_ORDER } from '../business/businessData.ts';
import { STORY_MISSION_ORDER } from '../story/missions/storyMissionsData.ts';
import { STORY_CHAPTERS } from '../story/storyData.ts';
import { KIEZPAKETE } from '../gameplay/extrasData.ts';
import {
  CLOTHING_ITEMS,
  DEFAULT_OWNED_HAIR_COLORS,
  DEFAULT_OWNED_HAIR_STYLES,
  HAIR_COLORS,
  HAIR_STYLES,
} from '../appearance/clothingData.ts';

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
  const hints: Array<{ id: string; title: string }> = [];
  const career = new CareerSystem({
    save,
    bus,
    onUnlock: (view) => hints.push({ id: view.id, title: view.title }),
  });
  return { storage, save, bus, career, hints };
}

test('30 Erfolge in 9 Gruppen, jeder mit Name, Text und Bedingung', () => {
  assert.equal(CAREER_ACHIEVEMENT_TOTAL, 30);
  assert.equal(CAREER_ACHIEVEMENTS.length, 30);
  assert.equal(CAREER_GROUPS.length, 9);
  const ids = new Set(CAREER_ACHIEVEMENTS.map((item) => item.id));
  assert.equal(ids.size, 30);
  const groupIds = new Set(CAREER_GROUPS.map((group) => group.id));
  for (const group of CAREER_GROUPS) {
    assert.ok(CAREER_ACHIEVEMENTS.some((item) => item.group === group.id), `Gruppe ${group.id} hat keine Erfolge`);
  }
  for (const def of CAREER_ACHIEVEMENTS) {
    assert.ok(groupIds.has(def.group));
    assert.ok(def.title.length > 0);
    assert.ok(def.description.length > 0);
    assert.ok(def.condition.length > 0);
    assert.ok(def.target > 0);
  }
  const expected: Record<string, number> = {
    story: 4,
    police: 4,
    vehicles: 4,
    business: 3,
    side: 3,
    clothing: 3,
    range: 3,
    explore: 3,
    multiplayer: 3,
  };
  for (const group of CAREER_GROUPS) {
    const count = CAREER_ACHIEVEMENTS.filter((item) => item.group === group.id).length;
    assert.equal(count, expected[group.id], `Gruppe ${group.id}`);
  }
});

test('Neuer Stand: alle 30 Erfolge offen, Fortschritt 0, keine Hinweise beim Laden', () => {
  const { save, career, hints } = setup();
  const views = career.getViews();
  assert.equal(views.length, 30);
  assert.ok(views.every((view) => !view.unlocked && !view.done));
  assert.equal(hints.length, 0);
  const side = views.find((view) => view.id === 'side-ten')!;
  assert.equal(side.progressText, '0/10');
  const rangeTime = views.find((view) => view.id === 'range-time')!;
  assert.equal(rangeTime.progressText, '– / Ziel 15,0 s');
  assert.equal(save.state.career.counters.starActions, 0);
});

test('Story-Erfolge: Missionen zählen und Fortschritt 1/22 usw.', () => {
  const { save, career } = setup();
  save.updateStory({ ...save.state.story, completedStoryMissions: STORY_MISSION_ORDER.slice(0, 1) });
  save.save('manual');
  const afterOne = career.getViews().find((view) => view.id === 'story-first')!;
  assert.equal(afterOne.unlocked, true);
  assert.equal(afterOne.done, true);
  const all = career.getViews().find((view) => view.id === 'story-all')!;
  assert.equal(all.target, STORY_MISSION_ORDER.length);
  assert.equal(all.progressText, `1/${STORY_MISSION_ORDER.length}`);

  save.updateStory({ ...save.state.story, completedStoryMissions: STORY_MISSION_ORDER.slice(0, 5) });
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'story-five')!.unlocked, true);

  save.updateStory({
    ...save.state.story,
    completedStoryMissions: [...STORY_MISSION_ORDER],
    completedBeats: STORY_CHAPTERS.flatMap((chapter) => chapter.beats.map((beat) => beat.id)),
    finished: true,
    ending: 'lagunenlegende',
    endingsSeen: ['lagunenlegende'],
  });
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'story-all')!.unlocked, true);
  assert.equal(career.getViews().find((view) => view.id === 'story-end')!.unlocked, true);
  assert.equal(save.state.career.unlocked['story-end'], true);
});

test('Polizei: Sterne-Aktionen, Fahndung entkommen, Gefängnis-Ausbruch', () => {
  const { save, bus, career, hints } = setup();
  bus.emit('onWantedChange', { level: 1, previousLevel: 0, heat: 15, inPursuit: true, reason: 'test' });
  assert.equal(save.state.career.counters.starActions, 1);
  assert.equal(save.state.career.maxWantedLevel, 1);
  assert.ok(hints.some((hint) => hint.id === 'police-first'));
  assert.equal(career.getViews().find((view) => view.id === 'police-first')!.unlocked, true);

  // Gleicher Stand feuert erneut: keine neue Sterne-Aktion.
  bus.emit('onWantedChange', { level: 1, previousLevel: 1, heat: 20, inPursuit: true, reason: 'test' });
  assert.equal(save.state.career.counters.starActions, 1);

  // Fahndung ab 2 Sternen auf 0 = entkommen.
  bus.emit('onWantedChange', { level: 2, previousLevel: 1, heat: 40, inPursuit: true, reason: 'test' });
  assert.equal(save.state.career.counters.starActions, 2);
  assert.equal(save.state.career.maxWantedLevel, 2);
  assert.equal(career.getViews().find((view) => view.id === 'police-escape')!.unlocked, false);
  bus.emit('onWantedChange', { level: 0, previousLevel: 2, heat: 0, inPursuit: false, reason: 'test' });
  assert.equal(save.state.career.counters.wantedEscapes, 1);
  assert.equal(career.getViews().find((view) => view.id === 'police-escape')!.unlocked, true);

  // 10 Sterne-Aktionen.
  for (let i = 0; i < 8; i += 1) {
    bus.emit('onWantedChange', { level: 0, previousLevel: 0, heat: 0, inPursuit: false, reason: 'test' });
    bus.emit('onWantedChange', { level: 1, previousLevel: 0, heat: 10, inPursuit: true, reason: 'test' });
  }
  assert.equal(save.state.career.counters.starActions, 10);
  assert.equal(career.getViews().find((view) => view.id === 'police-star')!.unlocked, true);

  save.updateJustice({ escapes: 1 });
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'police-prison')!.unlocked, true);
});

test('Fahndung: 1 Stern entkommt nicht als "abgehängt"', () => {
  const { save, bus, career } = setup();
  bus.emit('onWantedChange', { level: 1, previousLevel: 0, heat: 10, inPursuit: true, reason: 'test' });
  bus.emit('onWantedChange', { level: 0, previousLevel: 1, heat: 0, inPursuit: false, reason: 'test' });
  assert.equal(save.state.career.counters.wantedEscapes, 0);
  assert.equal(career.getViews().find((view) => view.id === 'police-escape')!.unlocked, false);
});

test('Fahrzeuge und Tuning: Garage, gekaufte Fahrzeuge und eingebaute Teile', () => {
  const { save, career } = setup();
  assert.equal(countTuningParts({}), 0);
  save.addOwnedVehicle('flitzer130');
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'vehicle-two')!.unlocked, true);
  for (const id of ['fernweh240', 'kompass280', 'nomade300', 'kolibri45']) save.addOwnedVehicle(id);
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'vehicle-six')!.unlocked, true);

  // Ein Teil = ein abweichendes Feld gegenüber der Serie.
  save.setVehicleTuning('flitzer130', { ...DEFAULT_TUNING, engine: 1 });
  save.save('manual');
  assert.equal(countTuningParts(save.state.garage.tuning), 1);
  assert.equal(career.getViews().find((view) => view.id === 'tuning-one')!.unlocked, true);
  assert.equal(career.getViews().find((view) => view.id === 'tuning-five')!.unlocked, false);

  save.setVehicleTuning('flitzer130', {
    ...DEFAULT_TUNING,
    engine: 2,
    turbo: 1,
    brakes: 1,
    tint: 'dark',
    spoiler: 'gt',
  });
  save.save('manual');
  assert.equal(countTuningParts(save.state.garage.tuning), 5);
  assert.equal(career.getViews().find((view) => view.id === 'tuning-five')!.unlocked, true);
});

test('Firmen: Kauf, Anzahl und Tagesaufgaben', () => {
  const { save, career } = setup();
  const ids = [...BUSINESS_ORDER];
  const owned = (list: string[], tasksDone: number) => {
    const businesses = { ...save.state.businesses.businesses };
    for (const id of list) {
      businesses[id as keyof typeof businesses] = { ...businesses[id as keyof typeof businesses], owned: true };
    }
    save.updateBusinesses({ ...save.state.businesses, businesses, tasksDone });
  };
  owned([ids[0]!], 0);
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'business-one')!.unlocked, true);
  assert.equal(career.getViews().find((view) => view.id === 'business-three')!.unlocked, false);
  owned(ids.slice(0, 3), 5);
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'business-three')!.unlocked, true);
  assert.equal(career.getViews().find((view) => view.id === 'business-tasks')!.unlocked, true);
});

test('Nebenmissionen: Anzahl, Wiederholungen und alle 10 Arten', () => {
  const { save, career } = setup();
  const first = SIDE_MISSION_ORDER[0]!;
  const completed: Record<string, number> = {};
  for (const id of SIDE_MISSION_ORDER) completed[id] = 0;
  completed[first] = 3;
  save.updateSideMissions({ completed: completed as never, lastPlayed: first });
  save.save('manual');
  const views = career.getViews();
  assert.equal(views.find((view) => view.id === 'side-one')!.unlocked, true);
  assert.equal(views.find((view) => view.id === 'side-ten')!.progressText, '3/10');
  assert.equal(views.find((view) => view.id === 'side-kinds')!.progressText, '1/10');
  for (const id of SIDE_MISSION_ORDER) completed[id] = 1;
  save.updateSideMissions({ completed: completed as never, lastPlayed: first });
  save.save('manual');
  const after = career.getViews();
  assert.equal(after.find((view) => view.id === 'side-ten')!.unlocked, true);
  assert.equal(after.find((view) => view.id === 'side-kinds')!.unlocked, true);
});

test('Kleidung und Friseur: gekaufte Teile, Frisur und Haarfarbe', () => {
  const { save, career } = setup();
  const wardrobe = save.state.appearance.wardrobe;
  const addOwned = (extra: string[]) =>
    save.updateWardrobe({ ...save.state.appearance.wardrobe, owned: [...save.state.appearance.wardrobe.owned, ...extra] });
  const extra = CLOTHING_ITEMS.find((item) => !wardrobe.owned.includes(item.id))!;
  addOwned([extra.id]);
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'cloth-one')!.unlocked, true);
  assert.equal(career.getViews().find((view) => view.id === 'cloth-five')!.unlocked, false);

  const more = CLOTHING_ITEMS.filter((item) => !save.state.appearance.wardrobe.owned.includes(item.id))
    .slice(0, 4)
    .map((item) => item.id);
  addOwned(more);
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'cloth-five')!.unlocked, true);

  assert.equal(career.getViews().find((view) => view.id === 'cloth-hair')!.unlocked, false);
  const style = HAIR_STYLES.find((entry) => !DEFAULT_OWNED_HAIR_STYLES.includes(entry.id))!;
  save.updateWardrobe({
    ...save.state.appearance.wardrobe,
    ownedHairStyles: [...save.state.appearance.wardrobe.ownedHairStyles, style.id],
  });
  save.save('manual');
  assert.equal(career.getViews().find((view) => view.id === 'cloth-hair')!.unlocked, true);
  assert.ok(DEFAULT_OWNED_HAIR_COLORS.length > 0 && HAIR_COLORS.length > 0);
});

test('Schießstand, Entdecken und Statistik-Seite', () => {
  const { save, career } = setup();
  save.updateShootingRange({ bestTimeSec: 14.2, bestAccuracy: 0.85, runs: 1, earned: 180 });
  save.updateStats({ playTimeSec: 3725, distanceM: 12000, distanceCarM: 23500, moneyEarned: 4321, shotsFired: 10 });
  save.updateCareer({ counters: { ...save.state.career.counters, shotsHit: 8 } });
  for (const paket of KIEZPAKETE.slice(0, 5)) save.addCollectedPickup(paket.id);
  save.updateMissions({ completed: ['race'] });
  save.save('manual');
  const views = career.getViews();
  assert.equal(views.find((view) => view.id === 'range-one')!.unlocked, true);
  assert.equal(views.find((view) => view.id === 'range-acc')!.unlocked, true);
  assert.equal(views.find((view) => view.id === 'range-time')!.unlocked, true);
  assert.equal(views.find((view) => view.id === 'range-acc')!.progressText, '85/80 %');
  assert.equal(views.find((view) => view.id === 'explore-packs')!.unlocked, true);
  assert.equal(views.find((view) => view.id === 'explore-packs15')!.unlocked, false);
  assert.equal(views.find((view) => view.id === 'explore-packs15')!.progressText, '5/15');
  assert.equal(views.find((view) => view.id === 'explore-distance')!.unlocked, true);

  const stats = getCareerStats(save.state);
  assert.equal(stats.playTimeSec, 3725);
  assert.equal(stats.distanceCarKm, 23.5);
  assert.equal(stats.moneyEarned, 4321);
  assert.equal(stats.missionsDone, 1);
  assert.equal(stats.sideMissionsDone, 0);
  assert.equal(stats.accuracyPct, 80);
  assert.equal(stats.bestShootingSec, 14.2);
  assert.equal(stats.vehiclesBought, 0);
  const labels = stats.rows.map((row) => row.label);
  for (const label of [
    'Spielzeit',
    'Gefahrene Kilometer',
    'Verdientes Geld',
    'Missionen',
    'Nebenmissionen',
    'Sterne-Aktionen',
    'Trefferquote',
    'Bestzeit Schießstand',
    'Gekaufte Fahrzeuge',
    'Firmen',
  ]) {
    assert.ok(labels.includes(label), `Statistik-Zeile fehlt: ${label}`);
  }
});

test('Freischalten: genau einmal mit Hinweis, Laden ohne Hinweis, Neustart bei 0', () => {
  const first = setup();
  first.save.updateShootingRange({ bestTimeSec: 12, bestAccuracy: 0.9, runs: 1, earned: 50 });
  first.save.save('manual');
  const rangeHints = first.hints.filter(
    (hint) => hint.id === 'range-one' || hint.id === 'range-acc' || hint.id === 'range-time',
  );
  assert.equal(rangeHints.length, 3);
  const before = first.hints.length;
  first.save.save('manual');
  assert.equal(first.hints.length, before, 'kein zweiter Hinweis für schon freigeschaltete Erfolge');

  // Neuer Systemstart auf demselben Speicher: keine Hinweise, Erfolge bleiben.
  const second = setup(first.storage);
  assert.equal(second.hints.length, 0);
  assert.equal(second.save.state.career.unlocked['range-time'], true);
  second.career.dispose();
  first.career.dispose();

  // Neustart setzt Karriere zurück.
  first.save.resetProgress();
  first.save.save('manual');
  assert.equal(first.save.state.career.unlocked['range-time'], undefined);
  assert.equal(first.save.state.career.counters.shotsHit, 0);
});

test('Trefferquote über onWeaponFire und Multiplayer-Zähler', () => {
  const { save, bus, career, hints } = setup();
  bus.emit('onWeaponFire', {
    weaponId: 'pistol',
    ammoInMagazine: 9,
    origin: { x: 0, y: 0, z: 0 },
    direction: { x: 0, y: 0, z: -1 },
    hit: true,
  });
  bus.emit('onWeaponFire', {
    weaponId: 'pistol',
    ammoInMagazine: 8,
    origin: { x: 0, y: 0, z: 0 },
    direction: { x: 0, y: 0, z: -1 },
    hit: false,
  });
  assert.equal(save.state.stats.shotsFired, 2);
  assert.equal(save.state.career.counters.shotsHit, 1);
  assert.equal(getCareerStats(save.state).accuracyPct, 50);

  const baseView = {
    phase: 'playing' as const,
    role: 'host' as const,
    code: 'ABCD',
    selfId: 'me',
    players: [],
    latencyMs: null,
    maxPlayers: 8,
    roomKind: 'private' as const,
    roomName: '',
    publicRoomId: null,
    access: 'open' as const,
    chat: [],
    hostInBackground: false,
    muted: false,
    turnReady: false,
    myEmote: null,
  };
  career.handleMultiplayerView({ ...baseView, activity: null });
  career.handleMultiplayerView({ ...baseView, activity: null });
  assert.equal(save.state.career.counters.mpSessions, 1);
  assert.equal(career.getViews().find((view) => view.id === 'mp-session')!.unlocked, true);

  const activity = {
    kind: 'race' as const,
    phase: 'finished' as const,
    startsAt: 1,
    endsAt: 2,
    total: 8,
    reward: 500,
    startedAt: 10,
    updatedAt: 20,
    winnerId: 'me',
    winnerName: 'Max',
    participants: [{ id: 'me', name: 'Max', progress: 8, finished: true, finishedAt: 20, place: 1 }],
  };
  career.handleMultiplayerView({ ...baseView, activity });
  career.handleMultiplayerView({ ...baseView, activity });
  assert.equal(save.state.career.counters.mpActivities, 1);
  assert.equal(save.state.career.counters.mpWins, 1);
  assert.equal(career.getViews().find((view) => view.id === 'mp-win')!.unlocked, true);
  assert.equal(career.getViews().find((view) => view.id === 'mp-coop')!.unlocked, false);

  const coop = {
    ...activity,
    kind: 'coop' as const,
    startedAt: 30,
    updatedAt: 40,
    winnerId: null,
    winnerName: null,
    participants: [{ id: 'me', name: 'Max', progress: 5, finished: true, finishedAt: 40, place: 1 }],
  };
  career.handleMultiplayerView({ ...baseView, activity: coop });
  assert.equal(save.state.career.counters.mpCoopDone, 1);
  assert.equal(career.getViews().find((view) => view.id === 'mp-coop')!.unlocked, true);
  assert.ok(hints.some((hint) => hint.id === 'mp-win'));
});

test('Save-Migration: alter Stand ohne career bleibt lesbar, Zähler starten bei 0', () => {
  const old = sanitizeSave({ player: { cash: 777 }, stats: { playTimeSec: 120 } });
  assert.equal(old.player.cash, 777);
  assert.equal(old.stats.playTimeSec, 120);
  assert.equal(old.career.maxWantedLevel, 0);
  assert.deepEqual(old.career.unlocked, {});
  assert.equal(old.career.counters.starActions, 0);
  assert.equal(old.career.counters.shotsHit, 0);
  assert.equal(old.career.counters.mpSessions, 0);
  assert.equal(getCareerAchievementViews(old).filter((view) => view.unlocked).length, 0);

  // Defekte Werte werden bereinigt, bekannte Erfolge bleiben.
  const dirty = sanitizeCareerSave({
    unlocked: { 'story-first': true, broken: true, 'story-five': 'ja' },
    counters: { starActions: -5, shotsHit: 'viel', mpWins: 3.7 },
    maxWantedLevel: 99,
  });
  assert.deepEqual(dirty.unlocked, { 'story-first': true });
  assert.equal(dirty.counters.starActions, 0);
  assert.equal(dirty.counters.shotsHit, 0);
  assert.equal(dirty.counters.mpWins, 4);
  assert.equal(dirty.maxWantedLevel, 5);

  // Roundtrip über Speicher.
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.updateCareer({ counters: { starActions: 4, mpSessions: 2 }, maxWantedLevel: 3 });
  assert.equal(save.setCareerAchievement('police-first'), true);
  assert.equal(save.setCareerAchievement('police-first'), false);
  save.save('manual');
  const loaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(loaded.state.career.counters.starActions, 4);
  assert.equal(loaded.state.career.counters.mpSessions, 2);
  assert.equal(loaded.state.career.maxWantedLevel, 3);
  assert.equal(loaded.state.career.unlocked['police-first'], true);
});

test('Standard-Spielstand enthält Karriere; Kennzahlen zählen nichts doppelt', () => {
  const save = createDefaultSave(1000);
  assert.ok(save.career);
  const metrics = collectCareerMetrics(save);
  assert.equal(metrics.storyDone, 0);
  assert.equal(metrics.ownedVehicles, 1);
  assert.equal(metrics.clothingBought, 0);
  assert.equal(metrics.tuningParts, 0);
  assert.equal(metrics.businessesOwned, 0);
  assert.equal(metrics.sideMissionsDone, 0);
});
