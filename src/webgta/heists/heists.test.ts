import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HEIST_CREW_DEFS,
  HEIST_CREW_IDS,
  HEIST_DEFS,
  HEIST_ENTRY_KINDS,
  HEIST_ENTRY_MODS,
  HEIST_IDS,
  HEIST_PREP_DEFS,
  HEIST_PREP_IDS,
  alarmHeatFor,
  alarmWindowSec,
  applyHeistResult,
  createDefaultHeistSave,
  finalWantedHeat,
  guardCountFor,
  guardLayoutFor,
  heistCooldownDaysLeft,
  heistDifficulty,
  heistPrepCost,
  heistStarsForHeat,
  isHeistAvailable,
  lootAmountFor,
  sanitizeHeistSave,
} from './heistData.ts';
import {
  beginExecution,
  beginPrep,
  buyPrep,
  createDefaultHeistPlan,
  createHeistSession,
  failHeist,
  guardDefeated,
  heistObjective,
  planSetEntry,
  planToggleCrew,
  tickHeist,
  triggerAlarm,
  type HeistEvent,
} from './heistEngine.ts';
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

/** Tickt eine Session in kleinen Schritten an einer Position. */
function runTicks(
  session: ReturnType<typeof createHeistSession>,
  def: (typeof HEIST_DEFS)['juwelier'],
  seconds: number,
  pos: { x: number; z: number },
): HeistEvent[] {
  const out: HeistEvent[] = [];
  const steps = Math.ceil(seconds / 0.25);
  for (let i = 0; i < steps; i += 1) out.push(...tickHeist(session, def, 0.25, pos));
  return out;
}

/* ------------------------------------------------------------------ Definitionen */

test('Drei Heists: Juwelier Altstadt, Bank Kronenmarkt, Geldtransporter Hafenkai', () => {
  assert.deepEqual([...HEIST_IDS], ['juwelier', 'bank', 'transporter']);
  const juwelier = HEIST_DEFS.juwelier;
  const bank = HEIST_DEFS.bank;
  const transporter = HEIST_DEFS.transporter;
  assert.equal(juwelier.name, 'Juwelier Alte Münze');
  assert.equal(juwelier.place, 'Altstadt');
  assert.equal(bank.name, 'Kronenbank');
  assert.equal(bank.place, 'Kronenmarkt');
  assert.equal(transporter.name, 'Geldtransporter Hafenkai');
  assert.match(transporter.place, /Hafenkai/);

  for (const id of HEIST_IDS) {
    const def = HEIST_DEFS[id];
    assert.ok(def.baseLoot > 0 && def.baseGuards >= 3 && def.baseAlarmDelaySec >= 10 && def.lootTimeSec >= 3);
    assert.ok(def.table.label && def.loot.label && def.hideout.label);
    for (const kind of HEIST_ENTRY_KINDS) {
      assert.ok(def.entryPoints[kind].x !== undefined && def.entryPoints[kind].z !== undefined);
      assert.ok(def.entryLabels[kind].length > 0);
    }
    for (const prepId of HEIST_PREP_IDS) {
      assert.ok(def.prepSpots[prepId].label.length > 0);
    }
  }
  // Verschiedene Zugänge, Beute-Orte und Verstecke.
  assert.notDeepEqual(juwelier.loot, bank.loot);
  assert.notDeepEqual(bank.loot, transporter.loot);
  assert.notDeepEqual(juwelier.hideout, bank.hideout);
  assert.notDeepEqual(bank.hideout, transporter.hideout);
  // Haupteingang ist laut, Dach leise; mehr Beute bei lauterem Zugang.
  assert.ok(HEIST_ENTRY_MODS.main.lootMult > HEIST_ENTRY_MODS.backyard.lootMult);
  assert.ok(HEIST_ENTRY_MODS.backyard.lootMult > HEIST_ENTRY_MODS.roof.lootMult);
  assert.ok(HEIST_ENTRY_MODS.main.noise > HEIST_ENTRY_MODS.roof.noise);
});

test('Vorbereitung und Crew: Dietrich, Sprengsatz, Fluchtauto; Fahrer, Schütze, Hackerin', () => {
  assert.deepEqual([...HEIST_PREP_IDS], ['lockpick', 'explosive', 'getaway']);
  assert.equal(HEIST_PREP_DEFS.lockpick.name, 'Dietrich');
  assert.equal(HEIST_PREP_DEFS.explosive.name, 'Sprengsatz');
  assert.equal(HEIST_PREP_DEFS.getaway.name, 'Fluchtauto');
  assert.deepEqual([...HEIST_CREW_IDS], ['driver', 'shooter', 'hacker']);
  assert.equal(HEIST_CREW_DEFS.driver.roleLabel, 'Fahrer');
  assert.equal(HEIST_CREW_DEFS.shooter.roleLabel, 'Schütze');
  assert.equal(HEIST_CREW_DEFS.hacker.roleLabel, 'Hackerin');
  for (const id of HEIST_CREW_IDS) {
    const crew = HEIST_CREW_DEFS[id];
    assert.ok(crew.name.length > 0 && crew.fee > 0 && crew.help.length > 0 && crew.callLine.length > 0);
  }
  // Erfundene Namen, keine echten Marken.
  const names = HEIST_CREW_IDS.map((id) => HEIST_CREW_DEFS[id].name).join(' ');
  for (const brand of ['BMW', 'Mercedes', 'Audi', 'Porsche', 'Ferrari', 'Adidas', 'Nike']) {
    assert.ok(!names.includes(brand));
  }
  assert.equal(heistPrepCost(['lockpick', 'getaway']), HEIST_PREP_DEFS.lockpick.cost + HEIST_PREP_DEFS.getaway.cost);
});

/* ------------------------------------------------------------------ Planung */

test('Planung am Tisch: Zugang, Crew anrufen, Gebühren', () => {
  const save = createDefaultHeistSave();
  const def = HEIST_DEFS.juwelier;
  const session = createHeistSession(def, save, { nowSec: 100 });
  assert.equal(session.phase, 'planning');
  assert.deepEqual(session.plan, createDefaultHeistPlan());
  assert.equal(session.difficulty, 0);

  assert.equal(planSetEntry(session, 'roof'), true);
  assert.equal(session.plan.entry, 'roof');
  assert.equal(planSetEntry(session, 'main'), true);
  assert.equal(session.plan.entry, 'main');

  assert.equal(planToggleCrew(session, 'hacker'), true);
  assert.deepEqual(session.plan.crew, ['hacker']);
  assert.equal(planToggleCrew(session, 'shooter'), true);
  assert.equal(planToggleCrew(session, 'hacker'), true);
  assert.deepEqual(session.plan.crew, ['shooter']);

  // Zu wenig Geld: Vorbereitung startet nicht.
  const poor = beginPrep(session, 50);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'cash');
  assert.equal(poor.cost, HEIST_CREW_DEFS.shooter.fee);
  assert.equal(session.phase, 'planning');

  // Genug Geld: Gebühr wird berechnet, Planung ist abgeschlossen.
  const ok = beginPrep(session, 500);
  assert.equal(ok.ok, true);
  assert.equal(ok.cost, HEIST_CREW_DEFS.shooter.fee);
  assert.equal(session.spent, ok.cost);
  assert.equal(session.phase, 'prep');
  assert.ok(session.log.some((line) => line.includes(HEIST_CREW_DEFS.shooter.name)));
  // Danach keine Planungsänderung mehr.
  assert.equal(planSetEntry(session, 'backyard'), false);
  assert.equal(planToggleCrew(session, 'driver'), false);
  assert.equal(beginPrep(session, 500).ok, false);
});

/* ------------------------------------------------------------------ Vorbereitung */

test('Vorbereitung: Werkzeuge besorgen kostet Geld und geht nur in der Vorbereitung', () => {
  const save = createDefaultHeistSave();
  const def = HEIST_DEFS.bank;
  const session = createHeistSession(def, save);
  assert.equal(planSetEntry(session, 'backyard'), true);

  // In der Planung noch kein Werkzeugkauf.
  assert.equal(buyPrep(session, 'lockpick', 1000).ok, false);
  assert.equal(buyPrep(session, 'lockpick', 1000).reason, 'phase');
  assert.equal(beginPrep(session, 0).ok, true);

  // Zu wenig Geld.
  const poor = buyPrep(session, 'explosive', 100);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'cash');
  assert.deepEqual(session.plan.prep, []);

  const lock = buyPrep(session, 'lockpick', 200);
  assert.equal(lock.ok, true);
  assert.equal(lock.cost, HEIST_PREP_DEFS.lockpick.cost);
  // Doppelt kaufen nicht möglich.
  const again = buyPrep(session, 'lockpick', 500);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'owned');

  assert.equal(buyPrep(session, 'explosive', 500).ok, true);
  assert.equal(buyPrep(session, 'getaway', 500).ok, true);
  assert.deepEqual([...session.plan.prep].sort(), ['explosive', 'getaway', 'lockpick']);
  assert.equal(session.spent, heistPrepCost(['lockpick', 'explosive', 'getaway']));
  assert.equal(session.phase, 'prep');
});

/* ------------------------------------------------------------------ Alarm */

test('Alarm mit Zeitfenster: Zugang betreten, Fenster läuft, Alarm erst nach Ablauf', () => {
  const save = createDefaultHeistSave();
  const def = HEIST_DEFS.juwelier;
  const session = createHeistSession(def, save, { nowSec: 50 });
  assert.equal(planSetEntry(session, 'roof'), true);
  assert.equal(planToggleCrew(session, 'hacker'), true);
  assert.equal(beginPrep(session, 500).ok, true);
  assert.equal(buyPrep(session, 'lockpick', 500).ok, true);

  // Zeitfenster: Basis 18 + Dach 8 + Dietrich 8 + Hackerin 12 = 46 s.
  assert.equal(alarmWindowSec(def, 'roof', ['lockpick'], ['hacker'], 0), 46);

  // Weit weg von Zugang und Beute passiert in der Vorbereitung nichts.
  assert.deepEqual(runTicks(session, def, 1, { x: 500, z: 500 }), []);
  assert.equal(session.phase, 'prep');

  // Am Zugang (Dach) startet die Durchführung.
  const entry = def.entryPoints.roof;
  const startEvents = tickHeist(session, def, 0.25, entry);
  assert.ok(startEvents.some((e) => e.type === 'execution'));
  assert.equal(session.phase, 'execution');
  assert.equal(session.alarmWindow, 46);
  assert.ok(session.windowLeft > 45 && session.windowLeft <= 46);
  assert.equal(session.guardsRequired, guardCountFor(def, 'roof', 0));

  // Nach 10 s ist noch kein Alarm, das Fenster ist kleiner.
  runTicks(session, def, 10, { x: 500, z: 500 });
  assert.equal(session.alarm, false);
  assert.ok(session.windowLeft <= 36 && session.windowLeft > 29);

  // Nach Ablauf des Fensters kommt der Alarm.
  const alarmEvents = runTicks(session, def, 40, { x: 500, z: 500 });
  const alarm = alarmEvents.find((e) => e.type === 'alarm');
  assert.ok(alarm);
  assert.equal(session.alarm, true);
  assert.equal(session.windowLeft, 0);
  assert.ok(session.heat > 0);
  // Alarm nur einmal.
  assert.equal(triggerAlarm(session, def, 'nochmal'), false);

  // Ohne Hackerin steigt die Fahndung stärker.
  assert.ok(alarmHeatFor(def, 'roof', [], [], 0) > alarmHeatFor(def, 'roof', [], ['hacker'], 0));
});

test('Alarm durch Sprengsatz und durch eine niedergestreckte Wache', () => {
  const save = createDefaultHeistSave();
  const def = HEIST_DEFS.transporter;

  // Sprengsatz: lautes Vorgehen löst beim Zugriff auf die Beute sofort den Alarm aus.
  const boom = createHeistSession(def, save, { plan: { entry: 'backyard', crew: [], prep: ['explosive'] } });
  beginPrep(boom, 0);
  buyPrep(boom, 'explosive', 500);
  beginExecution(boom, def);
  const events = tickHeist(boom, def, 0.25, def.loot);
  assert.equal(events[0]?.type, 'alarm');
  assert.equal(boom.alarm, true);
  assert.equal(boom.alarmReason, 'Sprengsatz');

  // Wache tödlich getroffen: Alarm, Fahndung steigt mit jeder Wache.
  const loud = createHeistSession(def, save, { plan: { entry: 'roof', crew: [], prep: [] } });
  beginPrep(loud, 0);
  beginExecution(loud, def);
  assert.equal(loud.guardsRequired, guardCountFor(def, 'roof', 0));
  assert.equal(triggerAlarm(loud, def, 'test'), true);
  const heatBefore = loud.heat;
  guardDefeated(loud, def, true);
  assert.ok(loud.heat > heatBefore);
  assert.equal(loud.lethalDowns, 1);
  // Lautlos ausgeschaltete Wache (Schütze) kostet keine Fahndung.
  const quiet = createHeistSession(def, save, { plan: { entry: 'roof', crew: ['shooter'], prep: [] } });
  beginPrep(quiet, 200);
  beginExecution(quiet, def);
  const shooterEvents = runTicks(quiet, def, 6, { x: 900, z: 900 });
  assert.ok(shooterEvents.some((e) => e.type === 'shooterGuard'));
  assert.equal(quiet.guardsDown, 1);
  assert.equal(quiet.alarm, false);
  assert.equal(quiet.heat, 0);
});

/* ------------------------------------------------------------------ Beute */

test('Beute: lauter = mehr Geld, Sprengsatz +10 %, Wiederholung steigert Beute', () => {
  const def = HEIST_DEFS.bank;
  const main = lootAmountFor(def, 'main', [], 0);
  const backyard = lootAmountFor(def, 'backyard', [], 0);
  const roof = lootAmountFor(def, 'roof', [], 0);
  assert.ok(main > backyard && backyard > roof && roof > 0);
  assert.equal(main, Math.round((def.baseLoot * 1.25) / 10) * 10);
  assert.equal(roof, Math.round((def.baseLoot * 0.8) / 10) * 10);

  const withBoom = lootAmountFor(def, 'backyard', ['explosive'], 0);
  assert.equal(withBoom, Math.round((def.baseLoot * 1.1) / 10) * 10);
  assert.ok(withBoom > backyard);

  const repeat2 = lootAmountFor(def, 'backyard', [], 2);
  assert.ok(repeat2 > backyard);
  const repeat99 = lootAmountFor(def, 'backyard', [], 99);
  assert.equal(repeat99, lootAmountFor(def, 'backyard', [], 5), 'Bonus gedeckelt');
});

test('Beute nehmen: am Beutepunkt bleiben, dann Fluchtphase', () => {
  const save = createDefaultHeistSave();
  const def = HEIST_DEFS.juwelier;
  const session = createHeistSession(def, save, { plan: { entry: 'roof', crew: [], prep: [] } });
  beginPrep(session, 0);
  beginExecution(session, def);
  // Ein Tick am Zugang startet die Durchführung nicht erneut, an der Beute läuft der Fortschritt.
  runTicks(session, def, 2, def.loot);
  assert.equal(session.lootTaken, false);
  assert.ok(session.lootProgressSec > 1.5);
  // Weggehen lässt den Fortschritt verfallen.
  runTicks(session, def, 3, { x: 900, z: 900 });
  assert.equal(session.lootProgressSec, 0);
  // Am Beutepunkt bleiben bis zur Beute-Zeit (4 s + Schwierigkeit).
  const events = runTicks(session, def, 4.5, def.loot);
  const loot = events.find((e) => e.type === 'loot');
  assert.ok(loot && loot.type === 'loot');
  assert.equal(loot.loot, lootAmountFor(def, 'roof', [], 0));
  assert.equal(session.lootTaken, true);
  assert.equal(session.phase, 'escape');
  assert.equal(session.alarm, false);
  assert.equal(heistObjective(session, def)?.x, def.hideout.x);
});

/* ------------------------------------------------------------------ Flucht */

test('Flucht: sauberer Weg gibt weniger Geld und keine Sterne, lauter Weg mehr Fahndung', () => {
  const save = createDefaultHeistSave();
  const def = HEIST_DEFS.juwelier;

  // Sauberer Weg: Dach, Dietrich statt Sprengsatz, kein Alarm, keine Wache getötet, rechtzeitig mit Beute weg.
  const clean = createHeistSession(def, save, { plan: { entry: 'roof', crew: [], prep: [] } });
  beginPrep(clean, 0);
  assert.equal(buyPrep(clean, 'lockpick', 500).ok, true);
  beginExecution(clean, def);
  const cleanLoot = runTicks(clean, def, 4.5, def.loot).find((e) => e.type === 'loot');
  assert.ok(cleanLoot);
  assert.equal(clean.alarm, false, 'Beute vor Ablauf des Zeitfensters genommen');
  const cleanEvents = tickHeist(clean, def, 0.25, def.hideout);
  const cleanEscape = cleanEvents.find((e) => e.type === 'escape');
  assert.ok(cleanEscape && cleanEscape.type === 'escape');
  assert.equal(clean.phase, 'done');
  assert.equal(cleanEscape.result.clean, true);
  assert.equal(cleanEscape.result.heat, 0);
  assert.equal(cleanEscape.result.stars, 0);
  assert.equal(cleanEscape.result.loot, lootAmountFor(def, 'roof', [], 0));
  assert.equal(cleanEscape.result.loot, cleanLoot.type === 'loot' ? cleanLoot.loot : 0);
  assert.ok(cleanEscape.result.net < cleanEscape.result.loot, 'Nebenkosten sind abgezogen');

  // Lauter Weg: Haupteingang, Alarm (Wache getötet) → mehr Beute, Fahndung und Sterne.
  const loud = createHeistSession(def, save, { plan: { entry: 'main', crew: [], prep: ['explosive'] } });
  beginPrep(loud, 500);
  buyPrep(loud, 'explosive', 500);
  beginExecution(loud, def);
  guardDefeated(loud, def, true);
  const loudResult = runTicks(loud, def, 5, def.loot);
  assert.ok(loudResult.some((e) => e.type === 'loot'));
  const loudEscape = tickHeist(loud, def, 0.25, def.hideout).find((e) => e.type === 'escape');
  assert.ok(loudEscape && loudEscape.type === 'escape');
  assert.equal(loudEscape.result.clean, false);
  assert.ok(loudEscape.result.loot > cleanEscape.result.loot);
  assert.ok(loudEscape.result.heat > 0);
  assert.ok(loudEscape.result.stars >= 2);
  assert.equal(loudEscape.result.stars, heistStarsForHeat(loudEscape.result.heat));

  // Fahrer und Fluchtauto senken die Fahndung auf der Flucht.
  const withDriver = finalWantedHeat(def, 'main', [], ['driver'], 0, { alarm: true, lethalDowns: 0, clean: false });
  const withGetaway = finalWantedHeat(def, 'main', ['getaway'], [], 0, { alarm: true, lethalDowns: 0, clean: false });
  const without = finalWantedHeat(def, 'main', [], [], 0, { alarm: true, lethalDowns: 0, clean: false });
  assert.ok(withDriver < without);
  assert.ok(withGetaway < without);
  assert.equal(finalWantedHeat(def, 'roof', [], [], 0, { alarm: false, lethalDowns: 0, clean: true }), 0);

  // Dach ist leiser als Hinterhof, Hinterhof leiser als Haupteingang.
  assert.ok(
    alarmHeatFor(def, 'main', [], [], 0) > alarmHeatFor(def, 'backyard', [], [], 0) &&
      alarmHeatFor(def, 'backyard', [], [], 0) > alarmHeatFor(def, 'roof', [], [], 0),
  );

  // Scheitern (z. B. Story-Mission startet oder Tod) zählt als Fehlversuch.
  const failed = createHeistSession(def, save, { plan: { entry: 'roof', crew: [], prep: [] } });
  beginPrep(failed, 0);
  beginExecution(failed, def);
  assert.equal(failHeist(failed, def, 'Story-Mission läuft'), true);
  assert.equal(failed.phase, 'failed');
  assert.equal(failed.result?.success, false);
  assert.equal(failHeist(failed, def, 'nochmal'), false);
});

/* ------------------------------------------------------------------ Wiederholung */

test('Wiederholung: 3 Spieltage Pause, andere Wachen-Aufstellung, steigende Schwierigkeit', () => {
  const def = HEIST_DEFS.juwelier;
  let save = createDefaultHeistSave();
  assert.equal(isHeistAvailable(save, 'juwelier', 1), true);
  assert.equal(heistCooldownDaysLeft(save, 'juwelier', 1), 0);

  const result = { success: true, loot: 1500, heat: 0, stars: 0, clean: true };
  save = applyHeistResult(save, 'juwelier', result, 1);
  assert.equal(heistDifficulty(save, 'juwelier'), 1);
  assert.equal(save.heists.juwelier.lastCompletedDay, 1);
  assert.equal(save.heists.juwelier.bestLoot, 1500);
  assert.equal(save.totalCompleted, 1);
  assert.equal(isHeistAvailable(save, 'juwelier', 2), false);
  assert.equal(heistCooldownDaysLeft(save, 'juwelier', 2), 2);
  assert.equal(heistCooldownDaysLeft(save, 'juwelier', 3), 1);
  assert.equal(isHeistAvailable(save, 'juwelier', 4), true);
  // Andere Heists bleiben unabhängig.
  assert.equal(isHeistAvailable(save, 'bank', 2), true);

  // Fehlversuch blockiert nicht und ändert den letzten Erfolgstag nicht.
  const failed = applyHeistResult(save, 'juwelier', { success: false, loot: 0, heat: 0, stars: 0, clean: false }, 2);
  assert.equal(failed.heists.juwelier.failed, 1);
  assert.equal(failed.heists.juwelier.lastCompletedDay, 1);
  assert.equal(failed.totalFailed, 1);
  assert.equal(isHeistAvailable(failed, 'juwelier', 4), true);

  // Steigende Schwierigkeit: mehr Wachen (bis max. 8), kürzeres Zeitfenster, mehr Beute.
  const g0 = guardCountFor(def, 'main', 0);
  const g2 = guardCountFor(def, 'main', 2);
  const g4 = guardCountFor(def, 'main', 4);
  assert.ok(g2 > g0 && g4 > g2);
  assert.equal(guardCountFor(def, 'main', 40), 8);
  assert.ok(alarmWindowSec(def, 'main', [], [], 0) > alarmWindowSec(def, 'main', [], [], 2));
  assert.ok(alarmWindowSec(def, 'main', [], [], 20) >= 6);
  assert.ok(lootAmountFor(def, 'main', [], 2) > lootAmountFor(def, 'main', [], 0));

  // Andere Wachen-Aufstellung je Versuch.
  const layout0 = guardLayoutFor(def, 'roof', 0, 0);
  const layout1 = guardLayoutFor(def, 'roof', 0, 1);
  assert.equal(layout0.length, guardCountFor(def, 'roof', 0));
  assert.notDeepEqual(
    layout0.map((g) => `${g.x},${g.z}`),
    layout1.map((g) => `${g.x},${g.z}`),
  );
});

/* ------------------------------------------------------------------ Save */

test('Save: Heists additiv, alte Stände lesbar, SaveManager-Runde', () => {
  const fresh = createDefaultSave(1000);
  assert.deepEqual(fresh.heists, createDefaultHeistSave());
  assert.equal(fresh.heists.heists.bank.completed, 0);
  assert.equal(fresh.heists.heists.bank.lastCompletedDay, -999);

  // Alter Stand ohne heists-Feld bleibt lesbar und startet mit leeren Zählern.
  const old = sanitizeSave({ version: 3, player: { cash: 900 } });
  assert.equal(old.player.cash, 900);
  assert.deepEqual(old.heists, createDefaultHeistSave());

  // Kaputte Werte werden begrenzt.
  const dirty = sanitizeHeistSave({
    heists: { bank: { completed: -5, failed: 'x', lastCompletedDay: 1e9, bestLoot: -10, lastStars: 99, totalEarned: -1 } },
    totalCompleted: -3,
  });
  assert.equal(dirty.heists.bank.completed, 0);
  assert.equal(dirty.heists.bank.failed, 0);
  assert.equal(dirty.heists.bank.lastCompletedDay, 1e9);
  assert.equal(dirty.heists.bank.bestLoot, 0);
  assert.equal(dirty.heists.bank.lastStars, 5);
  assert.equal(dirty.totalCompleted, 0);

  // SaveManager: aktualisieren, speichern, neu laden.
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  const next = applyHeistResult(manager.state.heists, 'transporter', { success: true, loot: 3100, heat: 28, stars: 3, clean: false }, 5);
  manager.updateHeists(next);
  manager.save('manual');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}');
  assert.equal(raw.heists.heists.transporter.completed, 1);
  assert.equal(raw.heists.heists.transporter.lastStars, 3);
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.heists.heists.transporter.completed, 1);
  assert.equal(reloaded.state.heists.heists.transporter.bestLoot, 3100);
  assert.equal(reloaded.state.heists.totalCompleted, 1);
  assert.equal(isHeistAvailable(reloaded.state.heists, 'transporter', 6), false);
  assert.equal(isHeistAvailable(reloaded.state.heists, 'transporter', 8), true);

  // Alles zurücksetzen leert auch die Heists.
  reloaded.resetProgress();
  assert.deepEqual(reloaded.state.heists, createDefaultHeistSave());
});
