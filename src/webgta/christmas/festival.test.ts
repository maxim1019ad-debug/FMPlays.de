import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADVENT_DAYS,
  ADVENT_DAY24_CASH,
  ADVENT_DAY24_OUTFIT,
  CREPE_HEAL_AMOUNT,
  FEST_EVENT,
  FEST_EVENT_OUTFIT,
  FESTIVAL_MODES,
  GLUEHWEIN_WARM_SECONDS,
  MARKET_PURCHASES,
  NYE_GIFT_CASH,
  NYE_SPEECH,
  adventDoorState,
  adventProgress,
  claimAdventDay,
  createDefaultFestivalSave,
  createFestEventState,
  festEventHudText,
  formatCountdown,
  getFestivalInfo,
  isFestivalMode,
  marketPurchaseById,
  nyeCountdownLabel,
  nyeGiftClaimable,
  remainingFestOrnaments,
  resolveFestivalClock,
  sanitizeFestivalSave,
  tickFestEvent,
} from './festivalData.ts';
import {
  SAVE_KEY,
  SaveManager,
  createDefaultSave,
  sanitizeSave,
  type StorageLike,
} from '../save/SaveManager.ts';
import { OUTFITS, isOutfitId } from '../player/outfits.ts';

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

const at = (y: number, m: number, d: number, h = 12, min = 0, s = 0): number =>
  new Date(y, m - 1, d, h, min, s).getTime();

test('Datumslogik: echte Kalendertage steuern Weihnachten, Advent und Silvester', () => {
  assert.deepEqual([...FESTIVAL_MODES], ['auto', 'christmas', 'silvester']);
  assert.equal(isFestivalMode('auto'), true);
  assert.equal(isFestivalMode('quatsch'), false);

  // Normaler Novembertag: kein Weihnachtsmarkt, kein Advent, kein Silvester.
  const nov = getFestivalInfo(at(2026, 11, 15, 12), 'auto');
  assert.equal(nov.christmasSeason, false);
  assert.equal(nov.adventUnlockedDay, 0);
  assert.equal(nov.nye.phase, 'none');
  assert.equal(nov.forced, false);

  // 19. Dezember: Weihnachtszeit, 19 Türchen offen (rückwirkend ab dem 1.).
  const dec19 = getFestivalInfo(at(2026, 12, 19, 15), 'auto');
  assert.equal(dec19.christmasSeason, true);
  assert.equal(dec19.adventUnlockedDay, 19);
  assert.equal(dec19.nye.phase, 'none');

  // 31.12. 23:49 Uhr: noch kein Countdown. 23:51 Uhr: Countdown bis Mitternacht.
  const before = getFestivalInfo(at(2026, 12, 31, 23, 49, 0), 'auto');
  assert.equal(before.nye.phase, 'none');
  const countdown = getFestivalInfo(at(2026, 12, 31, 23, 51, 0), 'auto');
  assert.equal(countdown.nye.phase, 'countdown');
  assert.equal(countdown.nye.year, 2027);
  assert.equal(countdown.nye.secondsToMidnight, 540);
  assert.match(nyeCountdownLabel(countdown), /09:00/);
  assert.equal(formatCountdown(540), '09:00');
  assert.equal(formatCountdown(3661), '1:01:01');

  // 1. Januar: Neujahr, Geschenk für das neue Jahr abholbar.
  const jan1 = getFestivalInfo(at(2027, 1, 1, 0, 1, 0), 'auto');
  assert.equal(jan1.nye.phase, 'newyear');
  assert.equal(jan1.nye.year, 2027);
  assert.match(nyeCountdownLabel(jan1), /2027/);
  const fresh = createDefaultFestivalSave();
  assert.equal(nyeGiftClaimable(fresh, jan1), true);
  assert.equal(nyeGiftClaimable({ ...fresh, nyeYear: 2027 }, jan1), false);

  // Testmodus Weihnachten: 24. Dezember, 18 Uhr, alle Türchen offen.
  const forcedXmas = getFestivalInfo(at(2026, 7, 4, 10), 'christmas');
  assert.equal(forcedXmas.forced, true);
  assert.equal(forcedXmas.clock.month, 12);
  assert.equal(forcedXmas.clock.day, 24);
  assert.equal(forcedXmas.christmasSeason, true);
  assert.equal(forcedXmas.adventUnlockedDay, 24);

  // Testmodus Silvester: startet 23:59:50 am 31.12. und läuft in Echtzeit.
  const start = at(2026, 7, 4, 10);
  const forcedNye = getFestivalInfo(start, 'silvester', start);
  assert.equal(forcedNye.nye.phase, 'countdown');
  assert.equal(forcedNye.nye.year, 2027);
  assert.equal(forcedNye.nye.secondsToMidnight, 10);
  const afterMidnight = getFestivalInfo(start + 12000, 'silvester', start);
  assert.equal(afterMidnight.nye.phase, 'newyear');
  assert.equal(afterMidnight.nye.year, 2027);
  const clock = resolveFestivalClock(start + 12000, 'silvester', start);
  assert.equal(clock.month, 1);
  assert.equal(clock.day, 1);
});

test('Adventskalender: 24 Türchen, rückwirkend im Dezember, Tag 24 besonders', () => {
  assert.equal(ADVENT_DAYS.length, 24);
  assert.equal(ADVENT_DAYS[0]!.day, 1);
  assert.equal(ADVENT_DAYS[23]!.day, 24);
  assert.equal(ADVENT_DAYS[23]!.rewardCash, ADVENT_DAY24_CASH);
  assert.equal(ADVENT_DAYS[23]!.specialOutfit, ADVENT_DAY24_OUTFIT);
  assert.ok(ADVENT_DAYS.slice(0, 23).every((day) => day.rewardCash > 0 && day.rewardCash < 100));
  assert.ok(ADVENT_DAYS.slice(0, 23).every((day) => !day.specialOutfit));

  // Am 19. Dezember: Türchen 1–19 sind offen, 20–24 gesperrt.
  const now = at(2026, 12, 19, 16);
  const info = getFestivalInfo(now, 'auto');
  let save = createDefaultFestivalSave();
  assert.equal(adventDoorState(save, 1, info), 'open');
  assert.equal(adventDoorState(save, 19, info), 'open');
  assert.equal(adventDoorState(save, 20, info), 'locked');

  // Rückwirkend alle offenen Tage abholen.
  let total = 0;
  for (let day = 1; day <= 19; day += 1) {
    const result = claimAdventDay(save, day, now, 'auto');
    assert.equal(result.ok, true, `Türchen ${day}`);
    assert.equal(result.rewardCash, ADVENT_DAYS[day - 1]!.rewardCash);
    save = result.save;
    total += result.rewardCash;
  }
  assert.equal(save.adventClaimed.length, 19);
  assert.equal(total, ADVENT_DAYS.slice(0, 19).reduce((sum, day) => sum + day.rewardCash, 0));

  // Doppelt öffnen und gesperrte Tage werden abgelehnt.
  assert.equal(claimAdventDay(save, 5, now, 'auto').reason, 'claimed');
  assert.equal(claimAdventDay(save, 20, now, 'auto').reason, 'locked');
  assert.equal(claimAdventDay(save, 25, now, 'auto').reason, 'invalid');
  assert.equal(adventDoorState(save, 5, info), 'claimed');

  // Im Testmodus ist Tag 24 offen und gibt das besondere Geschenk.
  const forced = getFestivalInfo(now, 'christmas');
  const day24 = claimAdventDay(save, 24, now, 'christmas');
  assert.equal(day24.ok, true);
  assert.equal(day24.rewardCash, ADVENT_DAY24_CASH);
  assert.equal(day24.specialOutfit, 'glitzer');
  assert.equal(adventDoorState(day24.save, 24, forced), 'claimed');
  assert.deepEqual(adventProgress(day24.save, forced), { claimed: 20, unlocked: 24, open: 4 });

  // Außerhalb der Adventszeit bleibt alles gesperrt.
  const novInfo = getFestivalInfo(at(2026, 11, 20, 12), 'auto');
  assert.equal(claimAdventDay(createDefaultFestivalSave(), 1, at(2026, 11, 20, 12), 'auto').reason, 'locked');
  assert.equal(adventProgress(createDefaultFestivalSave(), novInfo).unlocked, 0);
});

test('Fest-Event „Baum schmücken“: Kugeln sammeln, zum Baum bringen, Zeitlimit', () => {
  assert.equal(FEST_EVENT.ornaments.length, 5);
  assert.equal(FEST_EVENT.outfitId, 'fest');
  assert.ok(FEST_EVENT.rewardCash >= 300);
  assert.equal(new Set(FEST_EVENT.ornaments.map((o) => o.id)).size, 5);

  const state = createFestEventState();
  assert.equal(state.phase, 'collect');
  assert.equal(remainingFestOrnaments(state).length, 5);

  // Falsche Stelle: läuft weiter, Zeit sinkt.
  const far = tickFestEvent(state, 10, FEST_EVENT.treeX, FEST_EVENT.treeZ);
  assert.equal(far.result, 'running');
  assert.equal(state.timeLeft, FEST_EVENT.timeLimitSec - 10);

  // Kugeln der Reihe nach einsammeln.
  for (let i = 0; i < FEST_EVENT.ornaments.length; i += 1) {
    const ornament = FEST_EVENT.ornaments[i]!;
    const tick = tickFestEvent(state, 1, ornament.x, ornament.z);
    assert.equal(tick.picked?.id, ornament.id);
    if (i < FEST_EVENT.ornaments.length - 1) {
      assert.equal(tick.result, 'picked');
      assert.equal(state.phase, 'collect');
    } else {
      assert.equal(tick.result, 'allCollected');
      assert.equal(state.phase, 'return');
    }
  }
  assert.equal(remainingFestOrnaments(state).length, 0);
  assert.match(festEventHudText(state), /Zurück zum großen Baum/);

  // Zurück zum Baum: Event abgeschlossen.
  const done = tickFestEvent(state, 1, FEST_EVENT.treeX, FEST_EVENT.treeZ);
  assert.equal(done.result, 'completed');

  // Zeitlimit: läuft ab und schlägt fehl.
  const timedOut = createFestEventState();
  const failed = tickFestEvent(timedOut, FEST_EVENT.timeLimitSec + 1, 0, 0);
  assert.equal(failed.result, 'failed');
  assert.equal(timedOut.timeLeft, 0);

  // Rückweg mit Zeitablauf schlägt ebenfalls fehl.
  const late = createFestEventState();
  late.collected = FEST_EVENT.ornaments.map((o) => o.id);
  late.phase = 'return';
  late.timeLeft = 2;
  assert.equal(tickFestEvent(late, 3, 0, 0).result, 'failed');
});

test('Markt: Glühwein wärmt, Crêpe heilt, Preise und Stände stimmen', () => {
  assert.equal(MARKET_PURCHASES.length, 2);
  const gluehwein = marketPurchaseById('gluehwein');
  const crepe = marketPurchaseById('crepe');
  assert.ok(gluehwein && crepe);
  assert.equal(gluehwein.kind, 'warm');
  assert.equal(gluehwein.warmSec, GLUEHWEIN_WARM_SECONDS);
  assert.ok(gluehwein.price > 0 && gluehwein.price < 20);
  assert.equal(crepe.kind, 'heal');
  assert.equal(crepe.heal, CREPE_HEAL_AMOUNT);
  assert.ok(crepe.heal > 0 && crepe.heal <= 50);
  assert.ok(crepe.price > 0 && crepe.price < 20);
  assert.equal(marketPurchaseById('gibt-es-nicht'), null);
  assert.ok(NYE_SPEECH.length >= 2);
});

test('Outfits: Fest-Outfit und Advents-Spezialoutfit sind bekannt', () => {
  assert.equal(isOutfitId('fest'), true);
  assert.equal(isOutfitId('glitzer'), true);
  assert.ok(OUTFITS.some((outfit) => outfit.id === FEST_EVENT_OUTFIT));
  assert.ok(OUTFITS.some((outfit) => outfit.id === ADVENT_DAY24_OUTFIT));
});

test('Fest-Save: Standard, Bereinigung, Roundtrip und Migration alter Stände', () => {
  assert.deepEqual(createDefaultFestivalSave(), {
    adventClaimed: [],
    nyeYear: 0,
    eventCompleted: false,
    eventRuns: 0,
  });
  const dirty = sanitizeFestivalSave({
    adventClaimed: [3, 1, 1, 99, 0, 'x', 2.5, 24],
    nyeYear: 99999,
    eventCompleted: true,
    eventRuns: -4,
  });
  assert.deepEqual(dirty.adventClaimed, [1, 3, 24]);
  assert.equal(dirty.nyeYear, 9999);
  assert.equal(dirty.eventCompleted, true);
  assert.equal(dirty.eventRuns, 0);
  assert.deepEqual(sanitizeFestivalSave('kaputt'), createDefaultFestivalSave());

  // Neuer Standardspielstand enthält die Festfelder und Einstellung Auto.
  const fresh = createDefaultSave(0);
  assert.deepEqual(fresh.festivals, createDefaultFestivalSave());
  assert.equal(fresh.settings.festivalMode, 'auto');

  // Alter Stand ohne festivals/festivalMode bekommt Standardwerte.
  const old = sanitizeSave({ version: 3, player: { cash: 1234 } });
  assert.deepEqual(old.festivals, createDefaultFestivalSave());
  assert.equal(old.settings.festivalMode, 'auto');
  assert.equal(old.player.cash, 1234);

  // Ungültiger Festivalmodus fällt auf Auto zurück.
  const bad = sanitizeSave({ version: 3, settings: { festivalMode: 'halloween' } });
  assert.equal(bad.settings.festivalMode, 'auto');

  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  manager.updateSettings({ festivalMode: 'silvester' });
  manager.updateFestivals({ adventClaimed: [1, 2, 24], nyeYear: 2027, eventCompleted: true, eventRuns: 2 });
  assert.equal(manager.save('manual'), true);
  const raw = JSON.parse(storage.map.get(SAVE_KEY) ?? '{}') as { festivals?: unknown; settings?: { festivalMode?: string } };
  assert.deepEqual(raw.festivals, {
    adventClaimed: [1, 2, 24],
    nyeYear: 2027,
    eventCompleted: true,
    eventRuns: 2,
  });
  assert.equal(raw.settings?.festivalMode, 'silvester');

  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.deepEqual(again.state.festivals.adventClaimed, [1, 2, 24]);
  assert.equal(again.state.festivals.nyeYear, 2027);
  assert.equal(again.state.festivals.eventCompleted, true);
  assert.equal(again.state.festivals.eventRuns, 2);
  assert.equal(again.state.settings.festivalMode, 'silvester');

  // Neues Spiel behält Einstellungen, setzt aber den Fest-Fortschritt zurück.
  again.resetProgress();
  assert.equal(again.state.settings.festivalMode, 'silvester');
  assert.deepEqual(again.state.festivals, createDefaultFestivalSave());
  assert.equal(NYE_GIFT_CASH, 250);
});
