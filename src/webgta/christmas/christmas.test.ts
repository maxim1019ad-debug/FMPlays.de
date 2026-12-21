import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_ITEMS_BONUS_CASH,
  BELL_CASH,
  CHRISTMAS_ITEMS,
  CHRISTMAS_ITEM_COUNT,
  CHRISTMAS_MARKET,
  CHRISTMAS_MISSION,
  CHRISTMAS_NPCS,
  CHRISTMAS_STALLS,
  CHRISTMAS_VILLAGE,
  COLLECT_ALL_OUTFIT,
  GIFT_CASH,
  MISSION_OUTFIT,
  SNOW_FLAKES,
  ChristmasItemsState,
  christmasLightGroups,
  christmasPointLightsEnabled,
  createDefaultChristmasSave,
  formatMissionTime,
  isChristmasOutfitUnlocked,
  outfitUnlockHint,
  sanitizeChristmasSave,
  tickChristmasMission,
  winterShiftHours,
  type MissionTickState,
} from './christmasData.ts';
import { isInWorldBounds } from '../rural/ruralPlan.ts';
import {
  SAVE_KEY,
  SaveManager,
  createDefaultSave,
  sanitizeSave,
  type StorageLike,
} from '../save/SaveManager.ts';
import { OUTFITS, isOutfitId, outfitById } from '../player/outfits.ts';
import { evaluateDayCycle, getDayPhase } from '../gfx/dayCycle.ts';
import { POIS } from '../world/cityPlan.ts';
import { COURIER_STOPS } from '../jobs/jobTypes.ts';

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

test('Weihnachtsmarkt: 4 Buden, 5 NPCs, Baum und Dorfplatz in der Welt', () => {
  assert.equal(CHRISTMAS_MARKET.x, -41.5);
  assert.ok(CHRISTMAS_STALLS.length >= 4, 'mindestens 4 Holzbuden');
  assert.ok(CHRISTMAS_NPCS.length >= 4, 'mindestens 4 sprechende NPCs');
  const ids = new Set<string>();
  for (const npc of [...CHRISTMAS_NPCS]) {
    assert.ok(!ids.has(npc.id), `doppelte NPC-ID ${npc.id}`);
    ids.add(npc.id);
    assert.ok(npc.lines.length >= 2, `${npc.id} braucht Dialogzeilen`);
    assert.ok(npc.tips.length >= 1, `${npc.id} braucht Tipps`);
    assert.ok(isInWorldBounds(npc.x, npc.z), `${npc.id} außerhalb der Welt`);
  }
  assert.ok(CHRISTMAS_NPCS.some((npc) => npc.id === 'santa'), 'Weihnachtsmann für die Mission fehlt');
  assert.ok(isInWorldBounds(CHRISTMAS_MARKET.x, CHRISTMAS_MARKET.z));
  assert.ok(isInWorldBounds(CHRISTMAS_VILLAGE.x, CHRISTMAS_VILLAGE.z));
  // Stände stehen auf dem Marktplatz (nicht auf der Straße) und kollidieren nicht miteinander.
  for (const stall of CHRISTMAS_STALLS) {
    assert.ok(Math.hypot(stall.x - CHRISTMAS_MARKET.x, stall.z - CHRISTMAS_MARKET.z) < 35, stall.id);
  }
});

test('10 Fundstücke: 6 Geschenke + 4 Glöckchen in Stadt und Dorf, eindeutige IDs', () => {
  assert.equal(CHRISTMAS_ITEM_COUNT, 10);
  assert.equal(CHRISTMAS_ITEMS.length, 10);
  assert.equal(new Set(CHRISTMAS_ITEMS.map((item) => item.id)).size, 10);
  const gifts = CHRISTMAS_ITEMS.filter((item) => item.kind === 'gift');
  const bells = CHRISTMAS_ITEMS.filter((item) => item.kind === 'bell');
  assert.equal(gifts.length, 6);
  assert.equal(bells.length, 4);
  assert.ok(gifts.every((item) => item.cash === GIFT_CASH));
  assert.ok(bells.every((item) => item.cash === BELL_CASH));
  assert.ok(CHRISTMAS_ITEMS.some((item) => item.region === 'city'));
  assert.ok(CHRISTMAS_ITEMS.some((item) => item.region === 'village'));
  for (const item of CHRISTMAS_ITEMS) {
    assert.ok(Number.isFinite(item.x) && Number.isFinite(item.z), item.id);
    assert.ok(isInWorldBounds(item.x, item.z), `${item.id} außerhalb der Welt`);
  }
});

test('Einsammeln: einmalig, Belohnung, Bonus bei allen 10 und Save-Sync', () => {
  const state = new ChristmasItemsState();
  assert.equal(state.count, 0);
  assert.equal(state.total, 10);
  let totalCash = 0;
  let bonus = 0;
  for (let i = 0; i < CHRISTMAS_ITEMS.length; i += 1) {
    const item = CHRISTMAS_ITEMS[i]!;
    const result = state.collect(item.id);
    assert.equal(result.ok, true);
    assert.equal(result.count, i + 1);
    totalCash += result.cash;
    bonus += result.allDoneBonus;
    assert.equal(state.collect(item.id).ok, false, 'doppelt einsammeln ist gesperrt');
  }
  assert.equal(bonus, ALL_ITEMS_BONUS_CASH);
  assert.equal(totalCash, 6 * GIFT_CASH + 4 * BELL_CASH + ALL_ITEMS_BONUS_CASH);
  assert.equal(state.allCollected(), true);
  assert.equal(state.collect('gibt-es-nicht').ok, false);

  const restored = new ChristmasItemsState();
  restored.syncFromSave(['geschenk-markt', 'glocke-dorfplatz', 'unbekannt', 'geschenk-markt']);
  assert.equal(restored.count, 2);
  assert.equal(restored.has('geschenk-markt'), true);
  assert.equal(restored.has('geschenk-lindenpark'), false);
});

test('Weihnachtsmann-Lieferung: Stationen der Reihe nach, Zeitlimit und Lohn', () => {
  assert.equal(CHRISTMAS_MISSION.stops.length, 3);
  assert.ok(CHRISTMAS_MISSION.timeLimitSec >= 120);
  assert.ok(CHRISTMAS_MISSION.rewardCash > 0);
  assert.equal(formatMissionTime(240), '4:00');
  assert.equal(formatMissionTime(59.4), '1:00');
  assert.equal(formatMissionTime(-5), '0:00');

  const state: MissionTickState = { stopIndex: 0, timeLeft: CHRISTMAS_MISSION.timeLimitSec };
  // Falsche Station zählt nicht.
  const second = CHRISTMAS_MISSION.stops[1]!;
  assert.equal(tickChristmasMission(state, 1, second.x, second.z), 'running');
  assert.equal(state.stopIndex, 0);
  const first = CHRISTMAS_MISSION.stops[0]!;
  assert.equal(tickChristmasMission(state, 1, first.x, first.z), 'delivered');
  assert.equal(state.stopIndex, 1);
  assert.equal(tickChristmasMission(state, 1, second.x, second.z), 'delivered');
  const third = CHRISTMAS_MISSION.stops[2]!;
  assert.equal(tickChristmasMission(state, 1, third.x, third.z), 'completed');
  assert.equal(state.stopIndex, 3);

  const timedOut: MissionTickState = { stopIndex: 0, timeLeft: 0.5 };
  assert.equal(tickChristmasMission(timedOut, 1, 9999, 9999), 'failed');
  assert.equal(timedOut.timeLeft, 0);
});

test('Weihnachts-Outfits: nur mit Fortschritt freigeschaltet, Kleiderschrank und Save', () => {
  assert.equal(isOutfitId('weihnachtsmann'), true);
  assert.equal(isOutfitId('elf'), true);
  assert.ok(OUTFITS.some((outfit) => outfit.id === COLLECT_ALL_OUTFIT));
  assert.ok(OUTFITS.some((outfit) => outfit.id === MISSION_OUTFIT));
  assert.ok(outfitUnlockHint(COLLECT_ALL_OUTFIT).length > 0);
  assert.ok(outfitUnlockHint(MISSION_OUTFIT).length > 0);

  const fresh = createDefaultChristmasSave();
  assert.equal(isChristmasOutfitUnlocked('klassik', fresh), true);
  assert.equal(isChristmasOutfitUnlocked('weihnachtsmann', fresh), false);
  assert.equal(isChristmasOutfitUnlocked('elf', fresh), false);
  const allCollected = { ...fresh, collected: CHRISTMAS_ITEMS.map((item) => item.id) };
  assert.equal(isChristmasOutfitUnlocked('weihnachtsmann', allCollected), true);
  assert.equal(isChristmasOutfitUnlocked('elf', allCollected), false);
  const delivered = { ...fresh, missionCompleted: true };
  assert.equal(isChristmasOutfitUnlocked('elf', delivered), true);

  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.setOutfit('weihnachtsmann');
  assert.equal(save.outfit, 'klassik', 'gesperrtes Outfit wird ignoriert');
  assert.equal(save.isOutfitUnlocked('weihnachtsmann'), false);
  assert.equal(save.unlockOutfit('weihnachtsmann'), true);
  assert.equal(save.unlockOutfit('weihnachtsmann'), false);
  assert.equal(save.isOutfitUnlocked('weihnachtsmann'), true);
  save.setOutfit('weihnachtsmann');
  assert.equal(save.outfit, 'weihnachtsmann');
  assert.equal(outfitById(save.outfit).name, 'Weihnachtsmann');
  assert.equal(save.save('manual'), true);

  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.outfit, 'weihnachtsmann');
  assert.deepEqual(again.state.appearance.unlockedOutfits, ['weihnachtsmann']);
  assert.equal(again.isOutfitUnlocked('elf'), false);
});

test('Save-Kompatibilität: alte Stände bekommen Weihnachtsfelder automatisch', () => {
  const oldSave = {
    version: 1,
    savedAt: 500,
    player: { x: 12, z: -34, heading: 0.5, health: 80, armor: 10, cash: 777, stamina: 90 },
    missions: { completed: ['delivery'], failed: [], active: null },
    settings: { preset: 'low' },
  };
  const storage = new MemoryStorage();
  storage.setItem(SAVE_KEY, JSON.stringify(oldSave));
  const loaded = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.player.cash, 777);
  assert.deepEqual(loaded.state.christmas, { collected: [], missionCompleted: false, missionRuns: 0, talkedNpcs: [] });
  assert.equal(loaded.state.settings.christmasMode, true);
  assert.deepEqual(loaded.state.appearance.unlockedOutfits, []);
  assert.equal(loaded.state.appearance.outfit, 'klassik');

  // Neuer Standardspielstand enthält die Weihnachtsfelder.
  const fresh = createDefaultSave(0);
  assert.equal(fresh.settings.christmasMode, true);
  assert.deepEqual(fresh.christmas, { collected: [], missionCompleted: false, missionRuns: 0, talkedNpcs: [] });

  // Manipulierter Stand: unbekannte IDs/Outfits werden bereinigt, gesperrtes Outfit fällt auf Klassik zurück.
  const dirty = sanitizeSave({
    version: 2,
    savedAt: 10,
    appearance: { outfit: 'weihnachtsmann', unlockedOutfits: ['elf', 'quatsch', 'elf'] },
    settings: { christmasMode: false },
    christmas: {
      collected: ['geschenk-markt', 'quatsch', 'geschenk-markt'],
      missionCompleted: true,
      missionRuns: 3,
      talkedNpcs: ['bruno', 'nobody', 'bruno'],
    },
  });
  assert.deepEqual(dirty.christmas.collected, ['geschenk-markt']);
  assert.equal(dirty.christmas.missionCompleted, true);
  assert.equal(dirty.christmas.missionRuns, 3);
  assert.deepEqual(dirty.christmas.talkedNpcs, ['bruno']);
  // Ohne alle 10 Fundstücke ist das Weihnachtsmann-Outfit gesperrt.
  assert.equal(dirty.appearance.outfit, 'klassik');
  assert.deepEqual(dirty.appearance.unlockedOutfits, ['elf']);
  assert.equal(dirty.settings.christmasMode, false);
  assert.deepEqual(sanitizeChristmasSave('kaputt'), {
    collected: [],
    missionCompleted: false,
    missionRuns: 0,
    talkedNpcs: [],
  });
});

test('SaveManager: Weihnachtsfortschritt speichern, laden und beim Neustart zurücksetzen', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  save.updateChristmas({
    collected: ['geschenk-markt', 'glocke-dorfplatz'],
    missionCompleted: true,
    missionRuns: 1,
    talkedNpcs: ['santa'],
  });
  save.updateSettings({ christmasMode: false });
  assert.equal(save.save('manual'), true);

  const raw = JSON.parse(storage.map.get(SAVE_KEY) ?? '{}') as { christmas?: unknown; version?: number };
  assert.equal(raw.version, 3);
  assert.deepEqual(raw.christmas, {
    collected: ['geschenk-markt', 'glocke-dorfplatz'],
    missionCompleted: true,
    missionRuns: 1,
    talkedNpcs: ['santa'],
  });

  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.deepEqual(again.state.christmas.collected, ['geschenk-markt', 'glocke-dorfplatz']);
  assert.equal(again.state.christmas.missionCompleted, true);
  assert.equal(again.state.settings.christmasMode, false);

  // Neues Spiel behält die Einstellung, setzt aber den Weihnachtsfortschritt zurück.
  again.resetProgress();
  assert.equal(again.state.settings.christmasMode, false);
  assert.deepEqual(again.state.christmas.collected, []);
  assert.equal(again.state.christmas.missionCompleted, false);
  assert.deepEqual(again.state.appearance.unlockedOutfits, []);
});

test('Wintermodus: kürzere Tage, längere Abende, warmes Licht, Normalmodus unverändert', () => {
  assert.equal(winterShiftHours(12), 12);
  assert.ok(winterShiftHours(18) > 18, 'Abend kommt im Winter früher');
  assert.ok(winterShiftHours(6) < 6, 'Morgen kommt im Winter später');

  // Normalmodus bleibt wie bisher (Standardargument).
  assert.equal(getDayPhase(18.0), 'goldenHour');
  assert.equal(getDayPhase(18.0, { winter: true }), 'dusk');
  assert.equal(getDayPhase(18.8), 'dusk');
  assert.equal(getDayPhase(18.8, { winter: true }), 'blueHour');
  assert.equal(getDayPhase(7.4), 'morning');
  assert.equal(getDayPhase(7.4, { winter: true }), 'dawn');

  const normalEvening = evaluateDayCycle(17.0);
  const winterEvening = evaluateDayCycle(17.0, { winter: true });
  assert.equal(winterEvening.timeHours, 17.0, 'Uhrzeit bleibt erhalten');
  assert.ok(winterEvening.nightFactor > normalEvening.nightFactor, 'abends früher dunkel');
  assert.ok(winterEvening.windowGlow >= normalEvening.windowGlow, 'Fenster glühen früher/länger');

  const normalNoon = evaluateDayCycle(12.0);
  const winterNoon = evaluateDayCycle(12.0, { winter: true });
  assert.ok(winterNoon.sunColor.r / winterNoon.sunColor.b > normalNoon.sunColor.r / normalNoon.sunColor.b, 'wärmeres Sonnenlicht');
  assert.ok(winterNoon.hemisphereIntensity > 0 && normalNoon.hemisphereIntensity > 0);
});

test('Qualitätsstufen: Schnee und Lichter bleiben auf Niedrig sparsam', () => {
  assert.ok(SNOW_FLAKES.low > 0 && SNOW_FLAKES.low < SNOW_FLAKES.medium);
  assert.ok(SNOW_FLAKES.medium < SNOW_FLAKES.high);
  assert.ok(SNOW_FLAKES.high < SNOW_FLAKES.ultra);
  assert.equal(christmasLightGroups('low'), 1);
  assert.ok(christmasLightGroups('medium') >= 2);
  assert.equal(christmasPointLightsEnabled('low'), false);
  assert.equal(christmasPointLightsEnabled('medium'), true);
});

test('Integration: Markt auf Karte und als Kurierstopp bekannt', () => {
  assert.ok(POIS.some((poi) => poi.id === 'weihnachtsmarkt-altstadt' && poi.kind === 'fun'));
  assert.ok(COURIER_STOPS.some((stop) => /Weihnachtsmarkt/.test(stop.label)));
});
