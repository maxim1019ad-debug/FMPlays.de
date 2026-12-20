import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  FESTIVAL_ACHIEVEMENTS,
  FESTIVAL_CYCLE_DAYS,
  FESTIVAL_DURATION_DAYS,
  SEASONAL_FESTIVALS,
  activeFestivalsForDay,
  claimStallIncome,
  contestHudText,
  createContestState,
  createDefaultFestivalYearSave,
  festivalNewsHeadline,
  festivalStatusForDay,
  hasFestivalAchievement,
  nextFestivalStart,
  recordContestWin,
  sanitizeFestivalYearSave,
  seasonalFestivalById,
  stallIncomeKey,
  tickFestivalContest,
} from './festivalYearData.ts';
import { FestivalYearWorld } from './FestivalYearWorld.ts';
import { seasonForDay } from '../gfx/weather.ts';
import { pickNewsItem } from '../audio/radioNews.ts';
import { SAVE_KEY, SaveManager, createDefaultSave, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';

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

test('Zeitplan je Jahreszeit: fünf Feste, jedes startet in seiner Jahreszeit und steht zwei Spieltage', () => {
  assert.equal(SEASONAL_FESTIVALS.length, 5);
  const ids = SEASONAL_FESTIVALS.map((entry) => entry.id);
  assert.deepEqual(new Set(ids), new Set(['fruehlingsfest', 'sommerfest', 'erntedank', 'lichterfest', 'karneval']));

  for (const festival of SEASONAL_FESTIVALS) {
    assert.equal(festival.durationDays, FESTIVAL_DURATION_DAYS);
    assert.equal(seasonForDay(festival.startDay), festival.season, `${festival.id} startet in der richtigen Jahreszeit`);
    // Am Starttag und Folgetag aktiv, davor und danach nicht.
    for (let offset = 0; offset < festival.durationDays; offset += 1) {
      const active = activeFestivalsForDay(festival.startDay + offset);
      assert.ok(active.some((entry) => entry.id === festival.id), `${festival.id} aktiv an Tag ${festival.startDay + offset}`);
    }
    const previousDay = festival.startDay === 1 ? FESTIVAL_CYCLE_DAYS : festival.startDay - 1;
    assert.equal(activeFestivalsForDay(previousDay).some((entry) => entry.id === festival.id), false);
    assert.equal(activeFestivalsForDay(festival.startDay + festival.durationDays).some((entry) => entry.id === festival.id), false);
  }

  // Über einen vollen Zyklus kommt jedes Fest vor; der Starttag liegt immer in seiner Jahreszeit.
  const seen = new Set<string>();
  for (let day = 1; day <= FESTIVAL_CYCLE_DAYS; day += 1) {
    for (const festival of activeFestivalsForDay(day)) {
      seen.add(festival.id);
      if (day === festival.startDay) {
        assert.equal(festival.season, seasonForDay(day), `${festival.id} an Tag ${day} passt zur Jahreszeit`);
      }
    }
  }
  assert.equal(seen.size, 5);

  // Nach 20 Spieltagen beginnt der Zyklus von vorn.
  assert.deepEqual(
    activeFestivalsForDay(FESTIVAL_CYCLE_DAYS + 1).map((entry) => entry.id),
    activeFestivalsForDay(1).map((entry) => entry.id),
  );
  const next = nextFestivalStart(3);
  assert.ok(next.inDays > 0 && next.inDays <= FESTIVAL_CYCLE_DAYS);
});

test('Auf- und Abbau: Aufbau am Vortag, aktiv an den Festtagen, Abbau am Folgetag, dann weg', () => {
  const spring = seasonalFestivalById('fruehlingsfest')!;
  // Tag 20 = Aufbau für Tag 1 (Zykluswechsel).
  const build = festivalStatusForDay(FESTIVAL_CYCLE_DAYS);
  assert.equal(build.phase, 'aufbau');
  assert.equal(build.festival?.id, spring.id);
  assert.equal(build.active, false);

  const day1 = festivalStatusForDay(1);
  assert.equal(day1.phase, 'aktiv');
  assert.equal(day1.active, true);
  assert.equal(day1.dayOfFestival, 1);
  assert.equal(day1.daysLeft, 2);

  const day2 = festivalStatusForDay(2);
  assert.equal(day2.phase, 'aktiv');
  assert.equal(day2.dayOfFestival, 2);
  assert.equal(day2.daysLeft, 1);

  const teardown = festivalStatusForDay(3);
  assert.equal(teardown.phase, 'abbau');
  assert.equal(teardown.festival?.id, spring.id);
  assert.equal(teardown.active, false);

  const later = festivalStatusForDay(4);
  assert.equal(later.phase, 'keins');
  assert.equal(later.festival, null);

  // Sichtbare Welt: Gruppe kommt beim Aufbau hinzu und wird beim Abbau wieder entfernt.
  const parent = new THREE.Group();
  const world = new FestivalYearWorld({ parent, getGroundHeight: () => 0.16, preset: 'low' });
  assert.equal(world.root.children.length >= 2, true, 'Partikel-Pools vorhanden');
  const before = world.root.children.length;
  world.setActive(['fruehlingsfest']);
  assert.equal(world.getActiveIds().includes('fruehlingsfest'), true);
  assert.ok(world.root.children.length > before, 'Festgruppe ist aufgebaut');
  assert.ok(world.root.children.some((child: THREE.Object3D) => child.name === 'SeasonalFestival_fruehlingsfest'));
  // Niedrig: auch Besucher und Karussell sind dabei.
  const group = world.root.children.find((child: THREE.Object3D) => child.name === 'SeasonalFestival_fruehlingsfest')!;
  assert.ok(group.children.some((child: THREE.Object3D) => child.name === 'FestCarousel'));
  assert.ok(group.children.some((child: THREE.Object3D) => child.name.startsWith('FestVisitor_')));
  world.setActive([]);
  assert.equal(world.getActiveIds().length, 0);
  assert.equal(world.root.children.some((child: THREE.Object3D) => child.name === 'SeasonalFestival_fruehlingsfest'), false);
  world.dispose();
});

test('Wettbewerb: Stationen der Reihe nach, Zeitlimit, Belohnung und Erfolg', () => {
  for (const festival of SEASONAL_FESTIVALS) {
    assert.ok(festival.contest.checkpoints.length >= 3, `${festival.id} hat Stationen`);
    assert.ok(festival.contest.rewardCash > 0 && festival.contest.rewardCash <= 200);
    assert.ok(festival.stalls.length >= 3 && festival.visitors.length >= 8);
  }

  const festival = seasonalFestivalById('fruehlingsfest')!;
  const state = createContestState(festival);
  assert.equal(state.checkpointIndex, 0);
  assert.equal(state.timeLeft, festival.contest.timeLimitSec);

  // Weit weg: läuft weiter, Zeit sinkt.
  const far = tickFestivalContest(festival, state, 5, 0, 0);
  assert.equal(far.result, 'running');
  assert.equal(state.timeLeft, festival.contest.timeLimitSec - 5);

  const checkpoints = festival.contest.checkpoints;
  for (let i = 0; i < checkpoints.length; i += 1) {
    const cp = checkpoints[i]!;
    const tick = tickFestivalContest(festival, state, 1, cp.x, cp.z);
    if (i < checkpoints.length - 1) {
      assert.equal(tick.result, 'checkpoint');
      assert.equal(state.checkpointIndex, i + 1);
    } else {
      assert.equal(tick.result, 'completed');
      assert.equal(tick.checkpoint?.label, cp.label);
    }
  }
  assert.match(contestHudText(festival, state), /Ziel erreicht/);

  // Zeitlimit: schlägt fehl.
  const late = createContestState(festival);
  assert.equal(tickFestivalContest(festival, late, festival.contest.timeLimitSec + 1, 0, 0).result, 'failed');

  // Sieg: Geld, Eintrag, Erfolg; Wiederholung bringt nur Trostpreis.
  const base = createDefaultFestivalYearSave();
  const win = recordContestWin(base, festival);
  assert.equal(win.firstWin, true);
  assert.equal(win.cash, festival.contest.rewardCash);
  assert.deepEqual(win.save.completedFestivals, [festival.id]);
  assert.equal(win.achievementUnlocked, true);
  assert.equal(hasFestivalAchievement(win.save, FESTIVAL_ACHIEVEMENTS[0]!.id), true);
  const repeat = recordContestWin(win.save, festival);
  assert.equal(repeat.firstWin, false);
  assert.ok(repeat.cash > 0 && repeat.cash < win.cash);
  assert.equal(repeat.achievementUnlocked, false);
  assert.equal(repeat.save.completedFestivals.length, 1);
});

test('Stand-Einnahmen: kleine Einnahme, einmal pro Spieltag und nur während des Festes', () => {
  const festival = seasonalFestivalById('sommerfest')!;
  const stall = festival.stalls[0]!;
  assert.ok(stall.incomeCash > 0 && stall.incomeCash <= 25);
  const base = createDefaultFestivalYearSave();

  const first = claimStallIncome(base, festival.id, stall.id, festival.startDay);
  assert.equal(first.ok, true);
  assert.equal(first.reason, 'ok');
  assert.equal(first.cash, stall.incomeCash);
  assert.equal(first.save.incomeTotal, stall.incomeCash);
  assert.equal(first.achievementUnlocked, true);
  assert.equal(first.save.incomeDays.includes(stallIncomeKey(festival.id, festival.startDay)), true);

  // Zweites Mal am selben Tag: kein Geld.
  const again = claimStallIncome(first.save, festival.id, stall.id, festival.startDay);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'already');
  assert.equal(again.cash, 0);
  assert.equal(again.save.incomeTotal, first.save.incomeTotal);

  // Nächster Spieltag des Festes: wieder Einnahme möglich.
  const nextDay = claimStallIncome(first.save, festival.id, stall.id, festival.startDay + 1);
  assert.equal(nextDay.ok, true);
  assert.equal(nextDay.save.incomeTotal, stall.incomeCash * 2);

  // Außerhalb des Festes: geschlossen.
  const closed = claimStallIncome(base, festival.id, stall.id, festival.startDay + 2);
  assert.equal(closed.ok, false);
  assert.equal(closed.reason, 'inactive');
  // Unbekannter Stand / Fest.
  assert.equal(claimStallIncome(base, festival.id, 'gibt-es-nicht', festival.startDay).reason, 'invalid');
  assert.equal(claimStallIncome(base, 'quatsch', stall.id, festival.startDay).reason, 'invalid');
});

test('Save: festivalYear additiv, Bereinigung, Roundtrip und neues Spiel', () => {
  const fresh = createDefaultSave(0);
  assert.deepEqual(fresh.festivalYear, createDefaultFestivalYearSave());

  // Alter Spielstand ohne festivalYear lädt weiter.
  const old = sanitizeSave({ version: 3, player: { cash: 321 } });
  assert.deepEqual(old.festivalYear, createDefaultFestivalYearSave());
  assert.equal(old.player.cash, 321);

  const dirty = sanitizeFestivalYearSave({
    achievements: ['festival-goer', 'festival-goer', 'quatsch'],
    completedFestivals: ['sommerfest', 'unbekannt', 'sommerfest'],
    incomeDays: ['sommerfest:6', 'kaputt', 'sommerfest:6'],
    incomeTotal: -99,
    announcedKey: 'x'.repeat(200),
  });
  assert.deepEqual(dirty.achievements, ['festival-goer']);
  assert.deepEqual(dirty.completedFestivals, ['sommerfest']);
  assert.deepEqual(dirty.incomeDays, ['sommerfest:6']);
  assert.equal(dirty.incomeTotal, 0);
  assert.equal(dirty.announcedKey.length, 80);
  assert.deepEqual(sanitizeFestivalYearSave('kaputt'), createDefaultFestivalYearSave());

  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  manager.updateFestivalYear({
    achievements: ['festival-goer'],
    completedFestivals: ['fruehlingsfest'],
    incomeDays: ['fruehlingsfest:1'],
    incomeTotal: 22,
    announcedKey: 'fruehlingsfest:0',
  });
  assert.equal(manager.save('manual'), true);
  const raw = JSON.parse(storage.map.get(SAVE_KEY) ?? '{}') as { festivalYear?: unknown };
  assert.deepEqual(raw.festivalYear, {
    achievements: ['festival-goer'],
    completedFestivals: ['fruehlingsfest'],
    incomeDays: ['fruehlingsfest:1'],
    incomeTotal: 22,
    announcedKey: 'fruehlingsfest:0',
  });

  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.deepEqual(again.state.festivalYear, manager.state.festivalYear);

  // Neues Spiel (Garage/Reset) setzt den Fest-Fortschritt zurück.
  again.resetGarage();
  assert.deepEqual(again.state.festivalYear, createDefaultFestivalYearSave());
});

test('Ankündigung: Nachrichtensender bekommt eine wechselnde Fest-Zeile', () => {
  const headline = festivalNewsHeadline(1);
  assert.ok(headline.includes('Frühlingsfest'));
  const summer = festivalNewsHeadline(6);
  assert.ok(summer.includes('Sommerfest'));
  assert.equal(festivalNewsHeadline(4), '');

  let found = false;
  for (let step = 0; step < 20; step += 1) {
    const item = pickNewsItem(step, { weatherKind: 'clear', festivalHeadline: headline });
    if (item.topic === 'festival') {
      assert.equal(item.text, headline);
      found = true;
    }
  }
  assert.equal(found, true, 'Fest-Zeile kommt im Nachrichtensender-Umlauf vor');
});
