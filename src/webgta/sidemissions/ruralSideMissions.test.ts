import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SIDE_MISSION_DEFS,
  SIDE_MISSION_ORDER,
  countSideMissionsCompleted,
  createDefaultSideMissionsSave,
  sanitizeSideMissionsSave,
  sideMissionCooldownLeft,
  sideMissionMapMarkers,
  sideMissionPhoneJobList,
  type SideMissionId,
} from './sideMissionsData.ts';
import { SideMissionCore, type SideMissionSignal, type SideMissionSnapshot } from './SideMissionCore.ts';
import {
  RURAL_BUILDINGS,
  isInWorldBounds,
  isOnRuralRoad,
  LAND_MAX_X,
  LAND_MIN_X,
} from '../rural/ruralPlan.ts';

const RURAL_SIDE_MISSIONS: readonly SideMissionId[] = [
  'vieh-einfangen',
  'traktorrennen',
  'holzlieferung',
  'sturmwarnung',
  'nachtwache-see',
  'heuernte',
];

const COOLDOWN_DAYS = 3;

function snap(x: number, z: number, mode: SideMissionSnapshot['mode'] = 'foot'): SideMissionSnapshot {
  return { x, z, mode, playerDead: false, vehicleDestroyed: false };
}

function stepMode(step: { mode?: string }): SideMissionSnapshot['mode'] {
  if (step.mode === 'car') return 'car';
  if (step.mode === 'foot') return 'foot';
  return 'car';
}

/** Spielt alle Schritte einer Mission sauber durch und liefert die Signale. */
function playMission(core: SideMissionCore, id: SideMissionId): SideMissionSignal[] {
  const def = SIDE_MISSION_DEFS[id];
  const out: SideMissionSignal[] = [];
  for (const step of def.steps) {
    const mode = stepMode(step);
    if (step.kind === 'interact') {
      const hold = (step.holdSec ?? 2) + 0.2;
      let remaining = hold;
      while (remaining > 0) {
        const dt = Math.min(0.2, remaining);
        core.tick(dt, snap(step.x, step.z, mode), out);
        remaining -= dt;
      }
    } else {
      core.tick(0.1, snap(step.x, step.z, mode), out);
    }
  }
  return out;
}

test('Sechs Land-Nebenmissionen: eigene Figur, Dialog, Lohn 150–400 $, ländliche Startpunkte', () => {
  assert.equal(RURAL_SIDE_MISSIONS.length, 6);
  for (const id of SIDE_MISSION_ORDER) assert.equal(SIDE_MISSION_DEFS[id].id, id);
  const contacts = new Set<string>();
  for (const id of RURAL_SIDE_MISSIONS) {
    const def = SIDE_MISSION_DEFS[id];
    assert.ok(def.title.length > 2, `${id}: Titel`);
    assert.ok(def.contactName.length > 1, `${id}: eigene Figur`);
    assert.ok(def.contactRole.length > 2, `${id}: Rolle`);
    assert.ok(def.startLine.length > 10 && def.doneLine.length > 10, `${id}: Dialog`);
    assert.ok(def.reward >= 150 && def.reward <= 400, `${id}: Lohn ${def.reward}`);
    assert.equal(def.cooldownDays, COOLDOWN_DAYS, `${id}: Pause nach Spieltagen`);
    assert.equal(def.repeatable, true);
    assert.ok(def.steps.length >= 2 && def.steps.length <= 5, `${id}: klarer Ablauf`);
    // Startpunkt liegt im Umland (Landregion), ist eindeutig und nicht in einem Gebäude.
    assert.ok(def.start.x >= LAND_MIN_X && def.start.x < LAND_MAX_X, `${id}: Start im Land`);
    assert.ok(isInWorldBounds(def.start.x, def.start.z), `${id}: Start in der Welt`);
    for (const b of RURAL_BUILDINGS) {
      const inside =
        Math.abs(def.start.x - b.x) <= b.w / 2 && Math.abs(def.start.z - b.z) <= b.d / 2;
      assert.equal(inside, false, `${id}: Start nicht in ${b.id}`);
    }
    for (const step of def.steps) {
      assert.ok(isInWorldBounds(step.x, step.z), `${id}: Ziel in der Welt`);
    }
    contacts.add(def.contactName);
  }
  assert.equal(contacts.size, 6, 'jede Mission hat eine eigene Figur');
  // Missionen sind auf dem Land und am See verteilt.
  const xs = RURAL_SIDE_MISSIONS.map((id) => SIDE_MISSION_DEFS[id].start.x);
  const zs = RURAL_SIDE_MISSIONS.map((id) => SIDE_MISSION_DEFS[id].start.z);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 200, 'Startpunkte verteilen sich im Umland');
  assert.ok(Math.max(...zs) - Math.min(...zs) > 600, 'Startpunkte reichen bis zum See und Südfeld');
});

test('Jede Land-Mission: Start, Ziel, Schritte, Erfolg und Lohn', () => {
  for (const id of RURAL_SIDE_MISSIONS) {
    const def = SIDE_MISSION_DEFS[id];
    const core = new SideMissionCore();
    core.setDay(1);
    const out: SideMissionSignal[] = [];
    assert.equal(core.start(id, out), true, `${id}: Start`);
    assert.equal(core.isActive, true);
    assert.equal(core.getStatus(id), 'active');
    assert.ok(out.some((s) => s.type === 'started' && s.missionId === id && s.message === def.startLine));
    assert.equal(core.getCurrentStepIndex(), 0);
    const target = core.getTarget();
    assert.ok(target, `${id}: Ziel vorhanden`);
    assert.equal(target!.x, def.steps[0]!.x);
    assert.equal(target!.z, def.steps[0]!.z);
    assert.equal(target!.label, def.steps[0]!.label);

    const signals = playMission(core, id);
    assert.equal(core.isActive, false, `${id}: nach letztem Schritt beendet`);
    const done = signals.find((s) => s.type === 'completed');
    assert.ok(done && done.type === 'completed', `${id}: Erfolg gemeldet`);
    if (done && done.type === 'completed') {
      assert.equal(done.reward, def.reward, `${id}: Lohn`);
      assert.equal(done.dialogue, def.doneLine, `${id}: Enddialog`);
    }
    assert.equal(core.lastReward, def.reward, `${id}: letzter Lohn`);
    assert.equal(core.getCompletedCount(id), 1, `${id}: Zähler`);
  }
});

test('Land-Missionen: Pause nach 3 Spieltagen, danach wiederholbar', () => {
  for (const id of RURAL_SIDE_MISSIONS) {
    const def = SIDE_MISSION_DEFS[id];
    const core = new SideMissionCore();
    core.setDay(1);
    assert.equal(core.start(id), true);
    playMission(core, id);
    assert.equal(core.getCompletedCount(id), 1);
    assert.equal(core.getStatus(id), 'cooldown');
    assert.equal(core.getCooldownLeft(id), COOLDOWN_DAYS);
    // Tag 2 und 3: noch gesperrt.
    core.setDay(2);
    assert.equal(core.getCooldownLeft(id), 2);
    assert.equal(core.start(id), false, `${id}: Tag 2 noch Pause`);
    core.setDay(3);
    assert.equal(core.getCooldownLeft(id), 1);
    assert.equal(core.start(id), false, `${id}: Tag 3 noch Pause`);
    // Tag 4 (= nach 3 Spieltagen): wieder startbar, Zähler steigt.
    core.setDay(4);
    assert.equal(core.getCooldownLeft(id), 0);
    assert.equal(core.start(id), true, `${id}: Tag 4 wiederholbar`);
    const signals = playMission(core, id);
    assert.ok(signals.some((s) => s.type === 'completed'), `${id}: zweiter Erfolg`);
    assert.equal(core.getCompletedCount(id), 2, `${id}: zweiter Lohn zählt`);
    assert.equal(core.lastReward, def.reward);
  }
});

test('Holzlieferung: zu lange aus dem Fahrzeug = Ladung verloren; im Auto bleibt die Ladung', () => {
  const def = SIDE_MISSION_DEFS.holzlieferung;
  const core = new SideMissionCore();
  core.setDay(1);
  assert.equal(core.start('holzlieferung'), true);
  // Schritt 0: im Fahrzeug am Waldrand beladen.
  let t = (def.steps[0]!.holdSec ?? 2) + 0.2;
  while (t > 0) {
    core.tick(Math.min(0.2, t), snap(def.steps[0]!.x, def.steps[0]!.z, 'car'));
    t -= 0.2;
  }
  assert.equal(core.getCurrentStepIndex(), 1);
  // Kurz aussteigen schadet nicht (unter 8 s).
  core.tick(5, snap(def.steps[1]!.x, def.steps[1]!.z, 'foot'));
  assert.equal(core.isActive, true);
  // Wieder im Auto: Zähler läuft zurück, Ankunft an der Sägemühle = Erfolg.
  const done: SideMissionSignal[] = [];
  core.tick(1, snap(def.steps[1]!.x, def.steps[1]!.z, 'car'), done);
  assert.ok(done.some((s) => s.type === 'completed'));

  // Zweiter Lauf: länger als 8 s zu Fuß unterwegs → Ladung verloren.
  const core2 = new SideMissionCore();
  core2.setDay(10);
  assert.equal(core2.start('holzlieferung'), true);
  let t2 = (def.steps[0]!.holdSec ?? 2) + 0.2;
  while (t2 > 0) {
    core2.tick(Math.min(0.2, t2), snap(def.steps[0]!.x, def.steps[0]!.z, 'car'));
    t2 -= 0.2;
  }
  const failOut: SideMissionSignal[] = [];
  for (let i = 0; i < 10; i += 1) core2.tick(1, snap(def.steps[1]!.x, def.steps[1]!.z, 'foot'), failOut);
  assert.equal(core2.isActive, false);
  assert.equal(core2.lastFailReason, 'cargo_lost');
  assert.ok(failOut.some((s) => s.type === 'failed' && s.reason === 'cargo_lost'));
  assert.equal(core2.getCompletedCount('holzlieferung'), 0, 'Fehlschlag bringt keinen Lohn');
});

test('Nachtwache am See: Wilderer zu nah = erwischt; Versteck und Meldung klappen', () => {
  const def = SIDE_MISSION_DEFS['nachtwache-see'];
  assert.ok(def.avoid, 'Wilderer-Lager definiert');
  const core = new SideMissionCore();
  core.setDay(1);
  assert.equal(core.start('nachtwache-see'), true);
  const failOut: SideMissionSignal[] = [];
  core.tick(0.1, snap(def.avoid!.x, def.avoid!.z, 'foot'), failOut);
  assert.equal(core.isActive, false);
  assert.equal(core.lastFailReason, 'caught');
  assert.ok(failOut.some((s) => s.type === 'failed' && s.reason === 'caught'));

  // Versteck liegt sicher außerhalb des Sperrbereichs.
  const hide = def.steps[0]!;
  assert.ok(Math.hypot(hide.x - def.avoid!.x, hide.z - def.avoid!.z) > def.avoid!.radius + 5);
  const core2 = new SideMissionCore();
  core2.setDay(1);
  assert.equal(core2.start('nachtwache-see'), true);
  const signals = playMission(core2, 'nachtwache-see');
  assert.ok(signals.some((s) => s.type === 'completed'));
  assert.equal(core2.getCompletedCount('nachtwache-see'), 1);
});

test('Save: additive Felder, alte Stände ohne lastCompletedDay, Handy-Status Pause', () => {
  const fresh = createDefaultSideMissionsSave();
  assert.deepEqual(fresh.lastCompletedDay, {});
  for (const id of SIDE_MISSION_ORDER) assert.equal(fresh.completed[id], 0);

  // Alter Stand ohne lastCompletedDay und ohne die neuen IDs lädt weiter.
  const old = sanitizeSideMissionsSave({
    completed: { 'kurier-nacht': 2 },
    lastPlayed: 'kurier-nacht',
  });
  assert.equal(old.completed['kurier-nacht'], 2);
  assert.equal(old.lastPlayed, 'kurier-nacht');
  assert.deepEqual(old.lastCompletedDay, {});
  assert.equal(old.completed['vieh-einfangen'], 0);
  assert.equal(old.completed.heuernte, 0);
  assert.equal(countSideMissionsCompleted(old), 2);

  // Neuer Stand speichert die Spieltage; ungültige Werte werden bereinigt.
  const saved = sanitizeSideMissionsSave({
    completed: { heuernte: 1, traktorrennen: 2 },
    lastPlayed: 'heuernte',
    lastCompletedDay: { heuernte: 5, traktorrennen: -1, quatsch: 3, holzlieferung: 'alt' },
  });
  assert.equal(saved.lastCompletedDay?.heuernte, 5);
  assert.equal(saved.lastCompletedDay?.traktorrennen, undefined);
  assert.equal((saved.lastCompletedDay as Record<string, unknown>).quatsch, undefined);
  assert.equal(sideMissionCooldownLeft(saved, 'heuernte', 6), 2);
  assert.equal(sideMissionCooldownLeft(saved, 'heuernte', 8), 0);
  assert.equal(sideMissionCooldownLeft(saved, 'vieh-einfangen', 6), 0);
  // Alte Stadt-Missionen haben keine Pause.
  assert.equal(sideMissionCooldownLeft(saved, 'kurier-nacht', 1), 0);

  const list = sideMissionPhoneJobList(saved, null, 6);
  const heuer = list.find((entry) => entry.id === 'sm-heuernte')!;
  assert.equal(heuer.status, 'cooldown');
  assert.match(heuer.tagline, /wiederholbar in 2 Spieltagen/);
  assert.equal(heuer.rewardLabel, '$280');
  const vieh = list.find((entry) => entry.id === 'sm-vieh-einfangen')!;
  assert.equal(vieh.status, 'open');
  const traktor = list.find((entry) => entry.id === 'sm-traktorrennen')!;
  assert.equal(traktor.status, 'completed', 'ungültiger Spieltag = keine Pause');
  const later = sideMissionPhoneJobList(saved, null, 8);
  assert.equal(later.find((entry) => entry.id === 'sm-heuernte')!.status, 'completed');
});

test('Core: Save-Restore mit lastCompletedDay stellt die Pause wieder her', () => {
  const core = new SideMissionCore({ heuernte: 1 }, { heuernte: 5 });
  core.setDay(6);
  assert.equal(core.getCooldownLeft('heuernte'), 2);
  assert.equal(core.getStatus('heuernte'), 'cooldown');
  assert.equal(core.start('heuernte'), false);
  core.setDay(8);
  assert.equal(core.getStatus('heuernte'), 'completed');
  assert.equal(core.start('heuernte'), true);
});

test('Karte: alle Land-Missionen liefern Marker für die Kategorie Jobs', () => {
  const markers = sideMissionMapMarkers('heuernte');
  assert.equal(markers.length, SIDE_MISSION_ORDER.length);
  for (const id of RURAL_SIDE_MISSIONS) {
    const def = SIDE_MISSION_DEFS[id];
    const marker = markers.find((entry) => entry.id === `sm-${id}`);
    assert.ok(marker, `${id}: Kartenmarker`);
    assert.equal(marker!.x, def.start.x);
    assert.equal(marker!.z, def.start.z);
    assert.equal(marker!.color, def.accent);
    assert.match(marker!.title, /^Nebenmission: /);
    // Minimap/Filters erkennen Rennen nur an „Rennen…“ – Nebenmissions-Marker bleiben Jobs.
    assert.equal(marker!.title.startsWith('Rennen'), false, `${id}: Kategorie Jobs, nicht Rennen`);
    assert.equal(marker!.active, id === 'heuernte');
  }
  // Startpunkte liegen im Umland (nicht in der Stadt) und teils abseits der Straße (Weide/Waldrand).
  const rural = RURAL_SIDE_MISSIONS.map((id) => SIDE_MISSION_DEFS[id].start);
  assert.ok(rural.every((start) => start.x < LAND_MAX_X));
  const offRoad = rural.filter((start) => !isOnRuralRoad(start.x, start.z));
  assert.ok(offRoad.length >= 2, 'Weide, Waldrand und Feld liegen abseits der Fahrbahn');
});
