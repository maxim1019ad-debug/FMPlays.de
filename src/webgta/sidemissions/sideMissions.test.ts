import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SIDE_MISSION_DEFS,
  SIDE_MISSION_ORDER,
  SIDE_MISSION_PHONE_PREFIX,
  countSideMissionsCompleted,
  createDefaultSideMissionsSave,
  isSideMissionId,
  sanitizeSideMissionsSave,
  sideMissionPhoneJobList,
  type SideMissionId,
} from './sideMissionsData.ts';
import { SideMissionCore, type SideMissionSignal } from './SideMissionCore.ts';

// Startpunkte der Story-Missionen (Kapitel 1–3 + Kapitel 4–8), dürfen nicht exakt überlappen.
const STORY_STARTS: ReadonlyArray<[number, number]> = [
  [220, 462],
  [-240, 604],
  [-160, -80],
  [-156, -236],
  [-243.5, 512],
  [-80, -640],
  [169.2, -680],
  [640, -136],
  [640, -160],
  [640, 24],
  [640, -420],
  [-640, -360],
  [100, -640],
  [280, 650],
  [250, 700],
  [-40, -680],
];

function simpleSnapshot(x: number, z: number, mode: 'foot' | 'car' = 'foot') {
  return { x, z, mode, playerDead: false, vehicleDestroyed: false };
}

test('10 Nebenmissionen mit vollständigen Daten', () => {
  assert.equal(SIDE_MISSION_ORDER.length, 10);
  assert.equal(new Set(SIDE_MISSION_ORDER).size, 10);
  for (const id of SIDE_MISSION_ORDER) {
    assert.equal(isSideMissionId(id), true);
    const def = SIDE_MISSION_DEFS[id];
    assert.equal(def.id, id);
    assert.ok(def.title.length > 2, `${id}: Titel`);
    assert.ok(def.category.length > 2, `${id}: Kategorie`);
    assert.ok(def.contactName.length > 1, `${id}: Kontakt`);
    assert.ok(def.startLine.length > 10, `${id}: Startdialog`);
    assert.ok(def.doneLine.length > 10, `${id}: Enddialog`);
    assert.ok(def.start.radius >= 5, `${id}: Startradius`);
    assert.ok(def.start.label.length > 2, `${id}: Startlabel`);
    assert.ok(def.steps.length >= 2 && def.steps.length <= 5, `${id}: Schritte ${def.steps.length}`);
    for (const step of def.steps) {
      assert.ok(step.label.length > 2);
      assert.ok(step.hint.length > 5);
      assert.ok(step.radius > 0);
      if (step.kind === 'interact') assert.ok((step.holdSec ?? 2) > 0);
    }
    assert.ok(def.timeLimitSec >= 60 && def.timeLimitSec <= 220, `${id}: Zeitlimit`);
    assert.ok(def.reward >= 150 && def.reward <= 600, `${id}: Belohnung`);
    assert.equal(def.repeatable, true);
    assert.match(def.accent, /^#[0-9a-f]{6}$/i);
  }
  // Verschiedene Kategorien (Kurier, Abschleppen, Personenschutz, Foto, Wettlauf, ...).
  const categories = new Set(SIDE_MISSION_ORDER.map((id) => SIDE_MISSION_DEFS[id].category));
  assert.ok(categories.size >= 8);
  assert.equal(isSideMissionId('gibt-es-nicht'), false);
});

test('Nebenmissionen sind über die ganze Stadt verteilt und überlappen nicht mit Story-Starts', () => {
  const xs = SIDE_MISSION_ORDER.map((id) => SIDE_MISSION_DEFS[id].start.x);
  const zs = SIDE_MISSION_ORDER.map((id) => SIDE_MISSION_DEFS[id].start.z);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 800, 'Startpunkte verteilen sich über die Stadt');
  assert.ok(Math.max(...zs) - Math.min(...zs) > 1000, 'Startpunkte verteilen sich über die Stadt');
  for (const id of SIDE_MISSION_ORDER) {
    const start = SIDE_MISSION_DEFS[id].start;
    for (const [sx, sz] of STORY_STARTS) {
      const dist = Math.hypot(start.x - sx, start.z - sz);
      assert.ok(dist > 12, `${id} liegt zu nah an Story-Start (${sx}, ${sz}): ${dist.toFixed(1)} m`);
    }
  }
});

test('Core: Start, Schritte, Erfolg und Wiederholung zählen hoch', () => {
  const core = new SideMissionCore();
  const def = SIDE_MISSION_DEFS['kurier-nacht'];
  const out: SideMissionSignal[] = [];
  assert.equal(core.start('kurier-nacht', out), true);
  assert.equal(core.isActive, true);
  assert.equal(core.start('abschleppen'), false, 'nur eine Mission gleichzeitig');
  assert.ok(out.some((s) => s.type === 'started'));
  assert.equal(core.getCurrentStepIndex(), 0);

  // Schritt 1: interact am Eisenkai (2 s halten).
  core.tick(1, simpleSnapshot(def.steps[0]!.x, def.steps[0]!.z), []);
  assert.equal(core.getCurrentStepIndex(), 0);
  core.tick(1.2, simpleSnapshot(def.steps[0]!.x, def.steps[0]!.z), []);
  assert.equal(core.getCurrentStepIndex(), 1);

  // Schritt 2: Ziel am Hotel erreichen → Erfolg.
  const done: SideMissionSignal[] = [];
  core.tick(0.1, simpleSnapshot(def.steps[1]!.x, def.steps[1]!.z), done);
  assert.equal(core.isActive, false);
  const completed = done.find((s) => s.type === 'completed');
  assert.ok(completed && completed.type === 'completed');
  if (completed && completed.type === 'completed') {
    assert.equal(completed.reward, def.reward);
    assert.equal(completed.dialogue, def.doneLine);
  }
  assert.equal(core.getCompletedCount('kurier-nacht'), 1);
  assert.equal(core.getStatus('kurier-nacht'), 'completed');

  // Wiederholbar: zweiter Durchlauf erhöht den Zähler.
  assert.equal(core.start('kurier-nacht'), true);
  core.tick(2.1, simpleSnapshot(def.steps[0]!.x, def.steps[0]!.z), []);
  core.tick(0.1, simpleSnapshot(def.steps[1]!.x, def.steps[1]!.z), []);
  assert.equal(core.getCompletedCount('kurier-nacht'), 2);
});

test('Core: Modus-Prüfung, Haltezeit-Reset, Abbruch, Zeitablauf und Tod', () => {
  const core = new SideMissionCore();
  const ab = SIDE_MISSION_DEFS['abschleppen'];
  core.start('abschleppen');
  // Schritt 1 verlangt Auto: zu Fuß kein Fortschritt.
  core.tick(1, simpleSnapshot(ab.steps[0]!.x, ab.steps[0]!.z, 'foot'));
  assert.equal(core.getCurrentStepIndex(), 0);
  core.tick(1, simpleSnapshot(ab.steps[0]!.x, ab.steps[0]!.z, 'car'));
  assert.equal(core.getCurrentStepIndex(), 1);
  // Fahrzeug zerstört im Auto-Schritt → Fehlschlag.
  const failOut: SideMissionSignal[] = [];
  core.tick(0.1, {
    x: ab.steps[1]!.x,
    z: ab.steps[1]!.z,
    mode: 'car',
    playerDead: false,
    vehicleDestroyed: true,
  }, failOut);
  assert.equal(core.isActive, false);
  assert.equal(failOut.find((s) => s.type === 'failed')?.type, 'failed');
  assert.equal(core.lastFailReason, 'vehicle_destroyed');

  // interact: außerhalb des Radius wird die Haltezeit zurückgesetzt.
  const pann = SIDE_MISSION_DEFS.pannenhilfe;
  core.start('pannenhilfe');
  core.tick(0.1, simpleSnapshot(pann.steps[0]!.x, pann.steps[0]!.z, 'car'));
  assert.equal(core.getCurrentStepIndex(), 2 - 1 + 0);
  core.tick(2, simpleSnapshot(pann.steps[1]!.x, pann.steps[1]!.z, 'foot'));
  assert.equal(core.getCurrentStepIndex(), 1);
  core.tick(0.5, simpleSnapshot(0, 0, 'foot'));
  assert.equal(core.holdSec, 0);
  core.tick(3.1, simpleSnapshot(pann.steps[1]!.x, pann.steps[1]!.z, 'foot'));
  assert.equal(core.getCurrentStepIndex(), 2);

  // Abbruch setzt zurück und erlaubt erneuten Start.
  const cancelOut: SideMissionSignal[] = [];
  const cancelled = core.cancelActive(cancelOut);
  assert.equal(cancelled, 'pannenhilfe');
  assert.ok(cancelOut.some((s) => s.type === 'cancelled'));
  assert.equal(core.isActive, false);
  assert.equal(core.start('pannenhilfe'), true);

  // Zeitablauf → timeout.
  const out: SideMissionSignal[] = [];
  core.tick(999, simpleSnapshot(0, 0, 'foot'), out);
  assert.equal(core.isActive, false);
  assert.equal(core.lastFailReason, 'timeout');
  assert.equal(core.getCompletedCount('pannenhilfe'), 0, 'Fehlschlag zählt nicht als Erfolg');

  // Tod → wasted.
  core.start('beobachtung');
  const deadOut: SideMissionSignal[] = [];
  core.tick(0.1, { x: 0, z: 0, mode: 'foot', playerDead: true }, deadOut);
  assert.equal(core.lastFailReason, 'wasted');
});

test('Core: reset stellt Zähler wieder her (Save-Restore)', () => {
  const core = new SideMissionCore({ abschleppen: 3, 'foto-auftrag': 1 });
  assert.equal(core.getCompletedCount('abschleppen'), 3);
  assert.equal(core.getStatus('abschleppen'), 'completed');
  assert.equal(core.getStatus('kurier-nacht'), 'open');
  core.reset({ 'wettlauf-hafen': 2 });
  assert.equal(core.getCompletedCount('abschleppen'), 0);
  assert.equal(core.getCompletedCount('wettlauf-hafen'), 2);
});

test('Save: Standardwerte, Sanitize und alte Saves', () => {
  const fresh = createDefaultSideMissionsSave();
  for (const id of SIDE_MISSION_ORDER) assert.equal(fresh.completed[id], 0);
  assert.equal(fresh.lastPlayed, null);
  assert.equal(countSideMissionsCompleted(fresh), 0);

  const migrated = sanitizeSideMissionsSave(undefined);
  assert.deepEqual(migrated, fresh);
  assert.deepEqual(sanitizeSideMissionsSave(null), fresh);
  assert.deepEqual(sanitizeSideMissionsSave('kaputt'), fresh);

  const repaired = sanitizeSideMissionsSave({
    completed: { 'kurier-nacht': 4, abschleppen: -3, 'foto-auftrag': 'viel', unbekannt: 9, 'rennen-neon': 2.6 },
    lastPlayed: 'rennen-neon',
    extra: 'bleibt egal',
  });
  assert.equal(repaired.completed['kurier-nacht'], 4);
  assert.equal(repaired.completed.abschleppen, 0);
  assert.equal(repaired.completed['foto-auftrag'], 0);
  assert.equal(repaired.completed['rennen-neon'], 3);
  assert.equal(repaired.lastPlayed, 'rennen-neon');
  assert.equal((repaired.completed as unknown as Record<string, unknown>).unbekannt, undefined);
  assert.equal(sanitizeSideMissionsSave({ lastPlayed: 'quatsch' }).lastPlayed, null);
  assert.equal(countSideMissionsCompleted(repaired), 7);
});

test('Handy-Liste: 10 Einträge mit sm-Präfix, Status und Belohnung', () => {
  const save = createDefaultSideMissionsSave();
  save.completed['kurier-nacht'] = 2;
  const list = sideMissionPhoneJobList(save, 'abschleppen');
  assert.equal(list.length, 10);
  for (const entry of list) {
    assert.ok(entry.id.startsWith(SIDE_MISSION_PHONE_PREFIX));
    assert.ok(isSideMissionId(entry.id.slice(SIDE_MISSION_PHONE_PREFIX.length)));
    assert.match(entry.rewardLabel, /^\$\d+$/);
    assert.equal(entry.bestTimeSec, null);
  }
  const kurier = list.find((entry) => entry.id === 'sm-kurier-nacht')!;
  assert.equal(kurier.status, 'completed');
  assert.equal(kurier.completedCount, 2);
  const abschleppen = list.find((entry) => entry.id === 'sm-abschleppen')!;
  assert.equal(abschleppen.status, 'active');
  const beobachtung = list.find((entry) => entry.id === 'sm-beobachtung')!;
  assert.equal(beobachtung.status, 'open');
  // Ohne Save trotzdem 10 offene Einträge.
  const empty = sideMissionPhoneJobList(undefined, null);
  assert.equal(empty.length, 10);
  assert.ok(empty.every((entry) => entry.status === 'open'));
});

test('Alle IDs und Startpunkte sind eindeutig', () => {
  const ids = new Set<SideMissionId>(SIDE_MISSION_ORDER);
  assert.equal(ids.size, 10);
  const starts = SIDE_MISSION_ORDER.map((id) => `${SIDE_MISSION_DEFS[id].start.x},${SIDE_MISSION_DEFS[id].start.z}`);
  assert.equal(new Set(starts).size, 10);
});
