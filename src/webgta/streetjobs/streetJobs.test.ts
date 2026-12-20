import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STREET_JOB_DEFS,
  STREET_JOB_FRAUD_HEAT,
  STREET_JOB_HAIL_RANGE,
  STREET_JOB_NEIGHBOR_BONUS,
  STREET_JOB_ORDER,
  STREET_JOB_PHONE_PREFIX,
  STREET_JOB_TOURIST_BONUS,
  createDefaultStreetJobsSave,
  isStreetJobId,
  sanitizeStreetJobsSave,
  streetJobMapMarkers,
  streetJobPhoneJobList,
  type StreetJobId,
} from './streetJobsData.ts';
import { StreetJobsCore, type StreetJobSignal } from './StreetJobsCore.ts';
import { starsForHeat } from '../police/wanted.ts';
import { createDefaultSave, sanitizeSave } from '../save/SaveManager.ts';

function snap(x: number, z: number, mode: 'foot' | 'car' | 'other' = 'foot', extra: { dead?: boolean; destroyed?: boolean } = {}) {
  return { x, z, mode, playerDead: extra.dead === true, vehicleDestroyed: extra.destroyed === true };
}

/** Spielt einen Auftrag ohne Portemonnaie bis zum Ende durch. */
function runToEnd(core: StreetJobsCore, id: StreetJobId): StreetJobSignal[] {
  const def = STREET_JOB_DEFS[id];
  const out: StreetJobSignal[] = [];
  core.start(id, out);
  for (const step of def.steps) {
    const mode = step.mode === 'car' ? 'car' : step.mode === 'foot' ? 'foot' : 'any' === 'any' ? 'foot' : 'foot';
    if (step.kind === 'interact') {
      const hold = step.holdSec ?? 2;
      core.tick(hold + 0.05, snap(step.x, step.z, mode), out);
    } else {
      core.tick(0.1, snap(step.x, step.z, mode), out);
    }
  }
  return out;
}

test('8 Straßenaufträge mit vollständigen Daten, Lohn 40–150 $ und fairen Zielen', () => {
  assert.equal(STREET_JOB_ORDER.length, 8);
  assert.equal(new Set(STREET_JOB_ORDER).size, 8);
  assert.ok(STREET_JOB_HAIL_RANGE >= 5);
  for (const id of STREET_JOB_ORDER) {
    assert.equal(isStreetJobId(id), true);
    const def = STREET_JOB_DEFS[id];
    assert.equal(def.id, id);
    assert.ok(def.title.length > 2, `${id}: Titel`);
    assert.ok(def.category.length > 2, `${id}: Kategorie`);
    assert.ok(def.giverName.length > 1, `${id}: Auftraggeber`);
    assert.ok(def.giverRole.length > 2, `${id}: Rolle`);
    assert.ok(def.hailLine.length > 10, `${id}: Ansprache`);
    assert.ok(def.offerLine.length > 20, `${id}: Dialog`);
    assert.ok(def.acceptLine.length > 10, `${id}: Startdialog`);
    assert.ok(def.doneLine.length > 10, `${id}: Enddialog`);
    assert.ok(def.contact.radius >= 4, `${id}: Kontaktradius`);
    assert.ok(def.contact.label.length > 2, `${id}: Kontaktlabel`);
    assert.ok(def.steps.length >= 1 && def.steps.length <= 3, `${id}: Schritte`);
    for (const step of def.steps) {
      assert.ok(step.label.length > 2);
      assert.ok(step.hint.length > 5);
      assert.ok(step.radius > 0);
      if (step.kind === 'interact') assert.ok((step.holdSec ?? 2) > 0);
    }
    if (def.wallet) {
      assert.ok(def.wallet.returnReward >= 40 && def.wallet.returnReward <= 150, `${id}: Finderlohn`);
      assert.ok(def.wallet.keepReward >= 40 && def.wallet.keepReward <= 150, `${id}: Behalten-Lohn`);
      assert.ok(def.wallet.keepReward > def.wallet.returnReward, `${id}: Betrug bringt mehr`);
    } else {
      assert.ok(def.reward >= 40 && def.reward <= 150, `${id}: Belohnung ${def.reward}`);
    }
    assert.match(def.accent, /^#[0-9a-f]{6}$/i);
  }
  // Fahrradkurier: Paket im Hinterhof, Abgabe in 5 Minuten.
  const kurier = STREET_JOB_DEFS.fahrradkurier;
  assert.equal(kurier.timeLimitSec, 300);
  assert.equal(kurier.steps[0]!.kind, 'interact');
  assert.equal(kurier.steps[1]!.kind, 'reach');
  // Alter Mann: Auto darf nicht den Geist aufgeben.
  assert.equal(STREET_JOB_DEFS['opa-werkstatt'].failOnVehicleDestroyed, true);
  assert.equal(STREET_JOB_DEFS['opa-werkstatt'].steps[0]!.mode, 'car');
  assert.equal(isStreetJobId('gibt-es-nicht'), false);
});

test('Start, Ziel, Fortschritt und Erfolg: Fahrradkurier', () => {
  const core = new StreetJobsCore();
  const def = STREET_JOB_DEFS.fahrradkurier;
  const out: StreetJobSignal[] = [];
  assert.equal(core.start('fahrradkurier', out), true);
  assert.equal(core.isActive, true);
  assert.equal(core.start('hund-park'), false, 'nur ein Straßenauftrag gleichzeitig');
  assert.ok(out.some((s) => s.type === 'started'));
  // Ziel ist der erste Schritt (Paket im Hinterhof).
  const target = core.getTarget();
  assert.ok(target);
  assert.equal(target!.x, def.steps[0]!.x);
  assert.equal(target!.z, def.steps[0]!.z);
  assert.equal(target!.label, def.steps[0]!.label);
  assert.equal(core.timeLeftSec, 300);

  // Außerhalb des Ziels passiert nichts, die Zeit läuft.
  core.tick(1, snap(0, 0), out);
  assert.equal(core.getCurrentStepIndex(), 0);
  assert.ok(Math.abs(core.timeLeftSec - 299) < 0.001);

  // 2 s im Ziel halten → nächster Schritt (Hotel).
  core.tick(1, snap(def.steps[0]!.x, def.steps[0]!.z), out);
  assert.equal(core.getCurrentStepIndex(), 0);
  assert.ok(out.some((s) => s.type === 'progress'));
  core.tick(1.1, snap(def.steps[0]!.x, def.steps[0]!.z), out);
  assert.equal(core.getCurrentStepIndex(), 1);
  assert.equal(core.getTarget()!.x, def.steps[1]!.x);
  assert.ok(out.some((s) => s.type === 'step'));

  // Ziel Hotel erreichen → Erfolg mit Belohnung.
  const done: StreetJobSignal[] = [];
  core.tick(0.1, snap(def.steps[1]!.x, def.steps[1]!.z), done);
  assert.equal(core.isActive, false);
  const completed = done.find((s) => s.type === 'completed');
  assert.ok(completed && completed.type === 'completed');
  if (completed && completed.type === 'completed') {
    assert.equal(completed.jobId, 'fahrradkurier');
    assert.equal(completed.reward, def.reward);
    assert.equal(completed.baseReward, def.reward);
    assert.equal(completed.outcome, null);
    assert.equal(completed.dialogue, def.doneLine);
  }
  assert.equal(core.getCompletedCount('fahrradkurier'), 1);
  assert.equal(core.getStatus('fahrradkurier'), 'completed');
  assert.equal(core.lastReward, def.reward);
  // Wiederholbar.
  assert.equal(core.start('fahrradkurier'), true);
  assert.equal(core.getCompletedCount('fahrradkurier'), 1);
});

test('Fehlschlag: Zeit abgelaufen, Tod und zerstörtes Auto beim alten Mann', () => {
  const core = new StreetJobsCore();
  core.start('strom-konzert');
  const timeout: StreetJobSignal[] = [];
  core.tick(999, snap(0, 0), timeout);
  assert.equal(core.isActive, false);
  assert.equal(core.lastFailReason, 'timeout');
  assert.equal(core.getCompletedCount('strom-konzert'), 0);

  core.start('hund-park');
  const dead: StreetJobSignal[] = [];
  core.tick(0.1, snap(0, 0, 'foot', { dead: true }), dead);
  assert.equal(core.lastFailReason, 'wasted');

  const opa = STREET_JOB_DEFS['opa-werkstatt'];
  core.start('opa-werkstatt');
  // Zu Fuß kein Fortschritt (Auto verlangt).
  core.tick(0.1, snap(opa.steps[0]!.x, opa.steps[0]!.z, 'foot'), []);
  assert.equal(core.isActive, true);
  // Zerstörtes Auto → Fehlschlag.
  const wrecked: StreetJobSignal[] = [];
  core.tick(0.1, snap(opa.steps[0]!.x, opa.steps[0]!.z, 'car', { destroyed: true }), wrecked);
  assert.equal(core.isActive, false);
  assert.equal(core.lastFailReason, 'vehicle_destroyed');
  assert.ok(wrecked.some((s) => s.type === 'failed'));
});

test('Portemonnaie: zwei Ausgänge mit zwei Folgen (zurückgeben vs. behalten)', () => {
  const def = STREET_JOB_DEFS.portemonnaie;
  assert.ok(def.wallet);

  // Ausgang 1: zurückgeben → Finderlohn 40 $ und Empfehlung für den nächsten Auftrag.
  const good = new StreetJobsCore();
  const outGood: StreetJobSignal[] = [];
  good.start('portemonnaie', outGood);
  good.tick(0.1, snap(def.steps[0]!.x, def.steps[0]!.z), outGood);
  assert.equal(good.getCurrentStepIndex(), 1);
  good.tick(2.1, snap(def.steps[1]!.x, def.steps[1]!.z, 'foot'), outGood);
  assert.equal(good.decisionOpen, true, 'Entscheidung öffnet sich');
  assert.equal(good.isActive, true);
  const decision = outGood.find((s) => s.type === 'decision');
  assert.ok(decision && decision.type === 'decision');
  if (decision && decision.type === 'decision') {
    assert.equal(decision.options.length, 2);
    assert.deepEqual(decision.options.map((o) => o.id), ['returned', 'kept']);
    assert.equal(decision.options[0]!.reward, 40);
    assert.equal(decision.options[1]!.reward, 120);
  }
  // Während der Entscheidung läuft die Zeit nicht ab.
  good.tick(999, snap(0, 0), []);
  assert.equal(good.decisionOpen, true);

  const outReturn: StreetJobSignal[] = [];
  assert.equal(good.choose('returned', outReturn), true);
  const ret = outReturn.find((s) => s.type === 'completed');
  assert.ok(ret && ret.type === 'completed');
  if (ret && ret.type === 'completed') {
    assert.equal(ret.jobId, 'portemonnaie');
    assert.equal(ret.outcome, 'returned');
    assert.equal(ret.reward, 40);
    assert.equal(ret.grantTouristRecommend, true);
    assert.equal(ret.dialogue, def.wallet!.returnLine);
  }
  assert.equal(good.lastOutcome, 'returned');
  assert.equal(good.touristRecommend, 1, 'Tourist empfiehlt dich');
  assert.equal(good.neighborFavor, 0);

  // Folge: nächster Straßenauftrag bekommt +25 $ Empfehlungsbonus.
  const next = runToEnd(good, 'hund-park');
  const nextDone = next.find((s) => s.type === 'completed');
  assert.ok(nextDone && nextDone.type === 'completed');
  if (nextDone && nextDone.type === 'completed') {
    assert.equal(nextDone.baseReward, STREET_JOB_DEFS['hund-park'].reward);
    assert.equal(nextDone.touristBonus, STREET_JOB_TOURIST_BONUS);
    assert.equal(nextDone.neighborBonus, 0);
    assert.equal(nextDone.reward, STREET_JOB_DEFS['hund-park'].reward + STREET_JOB_TOURIST_BONUS);
    assert.equal(nextDone.grantTouristRecommend, false);
  }
  assert.equal(good.touristRecommend, 0, 'Empfehlung ist verbraucht');

  // Ausgang 2: behalten → mehr Geld (120 $), aber keine Empfehlung.
  const bad = new StreetJobsCore();
  const outBad: StreetJobSignal[] = [];
  bad.start('portemonnaie', outBad);
  bad.tick(0.1, snap(def.steps[0]!.x, def.steps[0]!.z), outBad);
  bad.tick(2.1, snap(def.steps[1]!.x, def.steps[1]!.z, 'foot'), outBad);
  assert.equal(bad.decisionOpen, true);
  assert.equal(bad.choose('kept', outBad), true);
  const kept = outBad.find((s) => s.type === 'completed');
  assert.ok(kept && kept.type === 'completed');
  if (kept && kept.type === 'completed') {
    assert.equal(kept.outcome, 'kept');
    assert.equal(kept.reward, 120);
    assert.equal(kept.grantTouristRecommend, false);
    assert.equal(kept.dialogue, def.wallet!.keepLine);
    assert.ok(kept.reward > 40, 'Betrug bringt mehr Geld');
  }
  assert.equal(bad.lastOutcome, 'kept');
  assert.equal(bad.touristRecommend, 0, 'keine Empfehlung');
  // Ärger: Fahndungshitze ergibt mindestens einen Stern.
  assert.ok(STREET_JOB_FRAUD_HEAT > 0);
  assert.ok(starsForHeat(STREET_JOB_FRAUD_HEAT) >= 1, 'Betrug löst Fahndung aus');
  // Ohne Entscheidung kein Abschluss.
  assert.equal(bad.choose('kept'), false);
});

test('Nachbarin hilft später: Medikament gibt +20 $ auf den nächsten Auftrag', () => {
  const core = new StreetJobsCore();
  const first = runToEnd(core, 'medikament');
  const med = first.find((s) => s.type === 'completed');
  assert.ok(med && med.type === 'completed');
  if (med && med.type === 'completed') {
    assert.equal(med.reward, STREET_JOB_DEFS.medikament.reward);
    assert.equal(med.neighborBonus, 0);
  }
  assert.equal(core.neighborFavor, 1, 'Nachbarin steht in der Schuld');

  const second = runToEnd(core, 'werkzeug-bus');
  const done = second.find((s) => s.type === 'completed');
  assert.ok(done && done.type === 'completed');
  if (done && done.type === 'completed') {
    assert.equal(done.neighborBonus, STREET_JOB_NEIGHBOR_BONUS);
    assert.equal(done.reward, STREET_JOB_DEFS['werkzeug-bus'].reward + STREET_JOB_NEIGHBOR_BONUS);
  }
  assert.equal(core.neighborFavor, 0);
});

test('Abbruch und Reset stellen Status und Zähler wieder her', () => {
  const core = new StreetJobsCore({ fahrradkurier: 2 });
  assert.equal(core.getCompletedCount('fahrradkurier'), 2);
  assert.equal(core.getStatus('fahrradkurier'), 'completed');
  core.start('hund-park');
  const out: StreetJobSignal[] = [];
  assert.equal(core.cancelActive(out), 'hund-park');
  assert.equal(core.isActive, false);
  assert.ok(out.some((s) => s.type === 'cancelled'));
  assert.equal(core.getStatus('hund-park'), 'open');
  core.reset({ medikament: 1 }, 2, 3);
  assert.equal(core.getCompletedCount('fahrradkurier'), 0);
  assert.equal(core.getCompletedCount('medikament'), 1);
  assert.equal(core.neighborFavor, 2);
  assert.equal(core.touristRecommend, 3);
});

test('Save: Standardwerte, Sanitize und alte Spielstände', () => {
  const fresh = createDefaultStreetJobsSave();
  for (const id of STREET_JOB_ORDER) assert.equal(fresh.completed[id], 0);
  assert.equal(fresh.walletOutcome, null);
  assert.equal(fresh.neighborFavor, 0);
  assert.equal(fresh.touristRecommend, 0);

  assert.deepEqual(sanitizeStreetJobsSave(undefined), fresh);
  assert.deepEqual(sanitizeStreetJobsSave(null), fresh);
  assert.deepEqual(sanitizeStreetJobsSave('kaputt'), fresh);

  const repaired = sanitizeStreetJobsSave({
    completed: { fahrradkurier: 4, 'hund-park': -3, medikament: 'viel', 'werkzeug-bus': 2.6, unbekannt: 9 },
    walletOutcome: 'quatsch',
    neighborFavor: 99,
    touristRecommend: -5,
    extra: 'egal',
  });
  assert.equal(repaired.completed.fahrradkurier, 4);
  assert.equal(repaired.completed['hund-park'], 0);
  assert.equal(repaired.completed.medikament, 0);
  assert.equal(repaired.completed['werkzeug-bus'], 3);
  assert.equal(repaired.walletOutcome, null);
  assert.equal(repaired.neighborFavor, 5);
  assert.equal(repaired.touristRecommend, 0);
  assert.equal(sanitizeStreetJobsSave({ walletOutcome: 'kept' }).walletOutcome, 'kept');
  assert.equal(sanitizeStreetJobsSave({ walletOutcome: 'returned' }).walletOutcome, 'returned');

  // SaveManager: neue Spielstände haben streetJobs, alte ohne Feld bekommen Standardwerte.
  const save = createDefaultSave();
  assert.deepEqual(save.streetJobs, fresh);
  const old = sanitizeSave({ version: 3, player: { cash: 900 } });
  assert.deepEqual(old.streetJobs, fresh);
  const migrated = sanitizeSave({
    version: 3,
    streetJobs: { completed: { portemonnaie: 1 }, walletOutcome: 'kept', neighborFavor: 1, touristRecommend: 2 },
  });
  assert.equal(migrated.streetJobs.completed.portemonnaie, 1);
  assert.equal(migrated.streetJobs.walletOutcome, 'kept');
  assert.equal(migrated.streetJobs.neighborFavor, 1);
  assert.equal(migrated.streetJobs.touristRecommend, 2);
});

test('Handy-Liste und Kartenmarker: 8 Einträge mit sj-Präfix', () => {
  const save = createDefaultStreetJobsSave();
  save.completed.fahrradkurier = 2;
  const list = streetJobPhoneJobList(save, 'hund-park');
  assert.equal(list.length, 8);
  for (const entry of list) {
    assert.ok(entry.id.startsWith(STREET_JOB_PHONE_PREFIX));
    assert.ok(isStreetJobId(entry.id.slice(STREET_JOB_PHONE_PREFIX.length)));
    assert.equal(entry.category, 'street');
    assert.equal(entry.bestTimeSec, null);
    assert.match(entry.rewardLabel, /^\$\d+/);
  }
  assert.equal(list.find((e) => e.id === 'sj-fahrradkurier')!.status, 'completed');
  assert.equal(list.find((e) => e.id === 'sj-fahrradkurier')!.completedCount, 2);
  assert.equal(list.find((e) => e.id === 'sj-hund-park')!.status, 'active');
  assert.equal(list.find((e) => e.id === 'sj-medikament')!.status, 'open');
  assert.equal(streetJobPhoneJobList(undefined, null).length, 8);

  const markers = streetJobMapMarkers('portemonnaie');
  assert.equal(markers.length, 8);
  for (const marker of markers) {
    assert.ok(marker.id.startsWith(STREET_JOB_PHONE_PREFIX));
    assert.ok(marker.title.startsWith('Straßenauftrag: '));
    assert.match(marker.color, /^#[0-9a-f]{6}$/i);
    assert.equal(marker.active, marker.id === 'sj-portemonnaie');
  }
});
