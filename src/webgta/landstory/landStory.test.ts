import assert from 'node:assert/strict';
import test from 'node:test';
import { LAND_MIN_X, LAND_MAX_X, LAND_MIN_Z, LAND_MAX_Z } from '../rural/ruralPlan.ts';
import {
  LAND_CONTACT,
  LAND_MISSION_DEFS,
  LAND_MISSION_ORDER,
  LAND_STORY_START,
  getLandStepPoint,
  isLandMissionId,
  nextLandMissionId,
} from './landStoryData.ts';
import {
  LandStoryCore,
  createDefaultLandStorySave,
  getLandStoryOverview,
  getLandStoryProgressText,
  getNextOpenLandMission,
  isLandMissionUnlockedInSave,
  migrateLandStorySave,
  sanitizeLandStorySave,
} from './landStoryCore.ts';
import type { LandMissionId, LandMissionSignal, LandMissionSnapshot, LandStepDef } from './landStoryTypes.ts';
import {
  PHONE_STORY_CONTACTS,
  ensureLandContact,
  landMissionCompletedScripts,
  landMissionStartedScripts,
  landStoryPhoneModel,
} from '../phone/phoneState.ts';
import { sanitizeSave, createDefaultSave } from '../save/SaveManager.ts';

function snap(overrides: Partial<LandMissionSnapshot> = {}): LandMissionSnapshot {
  return { x: 0, z: 0, mode: 'foot', wantedLevel: 0, playerDead: false, ...overrides };
}

function modeOf(step: LandStepDef): LandMissionSnapshot['mode'] {
  const mode = step.mode ?? 'any';
  return mode === 'car' ? 'car' : 'foot';
}

/** Spielt den aktuellen Schritt regelkonform durch. */
function finishStep(core: LandStoryCore, step: LandStepDef, out: LandMissionSignal[], decisionOptionId?: string): void {
  switch (step.kind) {
    case 'reach':
    case 'escape':
      core.tick(0.1, snap({ x: step.x ?? 0, z: step.z ?? 0, mode: modeOf(step) }), out);
      return;
    case 'interact': {
      const total = step.holdSec ?? 3;
      for (let t = 0; t <= total + 0.2; t += 0.5) {
        core.tick(0.5, snap({ x: step.x ?? 0, z: step.z ?? 0, mode: modeOf(step) }), out);
      }
      return;
    }
    case 'collect': {
      for (const point of step.points ?? []) {
        if (point.holdSec > 0) {
          for (let t = 0; t <= point.holdSec + 0.2; t += 0.4) {
            core.tick(0.4, snap({ x: point.x, z: point.z, mode: modeOf(step) }), out);
          }
        } else {
          core.tick(0.2, snap({ x: point.x, z: point.z, mode: modeOf(step) }), out);
        }
      }
      return;
    }
    case 'shoot': {
      core.tick(0.1, snap({ x: step.x ?? 0, z: step.z ?? 0, mode: 'foot' }), out);
      const enemies = step.enemies ?? 1;
      for (let i = 0; i < enemies; i += 1) core.reportKill(out);
      return;
    }
    case 'chase': {
      const chase = step.chase!;
      for (let t = 0; t < chase.finishHoldSec + 0.3; t += 0.2) {
        core.tick(
          0.2,
          snap({
            x: chase.destX,
            z: chase.destZ,
            mode: modeOf(step),
            targetX: chase.destX,
            targetZ: chase.destZ,
            targetStopped: true,
          }),
          out,
        );
      }
      return;
    }
    case 'race': {
      for (const cp of step.checkpoints ?? []) {
        core.tick(0.2, snap({ x: cp.x, z: cp.z, mode: modeOf(step) }), out);
      }
      return;
    }
    case 'decision': {
      const option = decisionOptionId
        ? step.decision?.options.find((entry) => entry.id === decisionOptionId)
        : step.decision?.options[0];
      assert.ok(option, 'Entscheidung braucht Optionen');
      assert.equal(core.choose(option!.id, out), true);
      return;
    }
  }
}

function unlockedCore(): LandStoryCore {
  // Alle Missionen freigeschaltet (Wiederholung erlaubt) – für Einzeltests.
  const core = new LandStoryCore();
  core.reset({ completed: [...LAND_MISSION_ORDER] });
  return core;
}

function runMissionToEnd(id: LandMissionId, decisionOptionId?: string): { out: LandMissionSignal[]; core: LandStoryCore } {
  const core = unlockedCore();
  const out: LandMissionSignal[] = [];
  assert.equal(core.start(id, out), true);
  let guard = 0;
  while (core.isActive && guard < 200) {
    guard += 1;
    const step = core.getCurrentStep();
    assert.ok(step, 'aktiver Schritt fehlt');
    finishStep(core, step!, out, decisionOptionId);
  }
  return { out, core };
}

test('Landluft-Daten: 8 Missionen, Reihenfolge, Dialoge, Start im Dorf, Koordinaten im Land', () => {
  assert.equal(LAND_MISSION_ORDER.length, 8);
  assert.equal(new Set(LAND_MISSION_ORDER).size, 8);
  assert.equal(LAND_CONTACT.name, 'Hannes Brandl');
  for (let i = 0; i < LAND_MISSION_ORDER.length; i += 1) {
    const id = LAND_MISSION_ORDER[i]!;
    const def = LAND_MISSION_DEFS[id];
    assert.equal(def.id, id);
    assert.equal(def.order, i);
    assert.equal(isLandMissionId(id), true);
    assert.equal(isLandMissionId('land-quatsch'), false);
    assert.equal(def.contactId, 'hannes');
    assert.ok(def.dialog.length >= 2 && def.dialog.length <= 4, `${id}: 2–4 Sätze Dialog`);
    assert.deepEqual(def.start, LAND_STORY_START);
    assert.ok(def.steps.length >= 1);
    assert.ok(def.reward.cash > 0);
    assert.ok(def.timeLimitSec >= 120);
    for (const step of def.steps) {
      const point = getLandStepPoint(step);
      if (!point) continue;
      assert.ok(point.x >= LAND_MIN_X && point.x <= LAND_MAX_X + 60, `${id}: x im Land`);
      assert.ok(point.z >= LAND_MIN_Z && point.z <= LAND_MAX_Z, `${id}: z im Land`);
    }
    assert.equal(nextLandMissionId(id), LAND_MISSION_ORDER[i + 1] ?? null);
  }
  // Finale gibt Geld und ein Fahrzeug als Andenken.
  const finale = LAND_MISSION_DEFS['land-finale'];
  assert.ok(finale.reward.cash >= 2000);
  assert.ok((finale.reward.vehicles ?? []).some((v) => v.specId === 'pickup90'));
});

for (const id of LAND_MISSION_ORDER) {
  test(`Landluft-Mission ${id}: Erfolg und Belohnung`, () => {
    const { out, core } = runMissionToEnd(id);
    const def = LAND_MISSION_DEFS[id];
    assert.equal(core.isActive, false);
    assert.equal(core.getStatus(id), 'completed');
    assert.equal(core.isCompleted(id), true);
    const completed = out.find((sig) => sig.type === 'completed');
    assert.ok(completed && completed.type === 'completed');
    assert.equal(completed!.missionId, id);
    assert.equal(completed!.rewardCash, def.reward.cash);
    assert.equal(core.lastRewardCash, def.reward.cash);
    assert.equal(core.lastFailReason, null);
    assert.ok(core.elapsedSec < def.timeLimitSec);
    assert.ok(completed!.message.includes(def.title));
  });

  test(`Landluft-Mission ${id}: Fehlschlag bei Zeitablauf und Wiederholung`, () => {
    const core = new LandStoryCore();
    core.reset({ completed: [...LAND_MISSION_ORDER.slice(0, LAND_MISSION_ORDER.indexOf(id))] });
    const out: LandMissionSignal[] = [];
    assert.equal(core.start(id, out), true);
    const def = LAND_MISSION_DEFS[id];
    core.tick(def.timeLimitSec + 1, snap({ x: 500, z: 500, mode: 'foot' }), out);
    const failed = out.find((sig) => sig.type === 'failed');
    assert.ok(failed && failed.type === 'failed');
    assert.equal(failed!.reason, 'timeout');
    assert.equal(failed!.message, 'Zeit abgelaufen');
    assert.equal(core.isActive, false);
    assert.equal(core.getStatus(id), 'failed');
    assert.equal(core.lastRewardCash, 0);
    assert.equal(core.isCompleted(id), false);
    // Wiederholen ist erlaubt.
    assert.equal(core.start(id, out), true);
    assert.equal(core.getStatus(id), 'active');
  });
}

test('Landluft: Freischaltung – Mission 2 erst nach Mission 1, gesperrte nicht startbar', () => {
  const core = new LandStoryCore();
  const out: LandMissionSignal[] = [];
  assert.equal(core.isUnlocked('land-ernte'), true);
  assert.equal(core.isUnlocked('land-schmuggler'), false);
  assert.equal(core.start('land-schmuggler', out), false);
  assert.equal(core.isActive, false);
  assert.equal(core.start('land-ernte', out), true);
  finishStep(core, core.getCurrentStep()!, out);
  assert.equal(core.isCompleted('land-ernte'), true);
  assert.equal(core.isUnlocked('land-schmuggler'), true);
  assert.equal(core.isUnlocked('land-feldbrand'), false);
  // Abgeschlossene Mission darf wiederholt werden.
  assert.equal(core.start('land-ernte', out), true);
  assert.equal(core.cancelActive(), 'land-ernte');
  assert.equal(core.getStatus('land-ernte'), 'completed');
  assert.equal(core.start('land-schmuggler', out), true);
  core.cancelActive();
});

test('Landluft: Save-Freischaltung und Übersicht', () => {
  const save = createDefaultLandStorySave();
  assert.equal(isLandMissionUnlockedInSave(save, 'land-ernte'), true);
  assert.equal(isLandMissionUnlockedInSave(save, 'land-schmuggler'), false);
  assert.equal(getNextOpenLandMission(save), 'land-ernte');
  assert.equal(getLandStoryProgressText(save), '0/8 Missionen erledigt');
  save.completed.push('land-ernte');
  assert.equal(isLandMissionUnlockedInSave(save, 'land-schmuggler'), true);
  assert.equal(getNextOpenLandMission(save), 'land-schmuggler');
  assert.equal(getLandStoryProgressText(save), '1/8 Missionen erledigt');
  const overview = getLandStoryOverview(save);
  assert.equal(overview.length, 8);
  assert.equal(overview[0]!.status, 'completed');
  assert.equal(overview[1]!.status, 'open');
  assert.equal(overview[1]!.isNext, true);
  assert.equal(overview[2]!.status, 'locked');
});

test('Landluft: Save-Migration – alte Spielstände ohne landStory laden weiter', () => {
  const fresh = createDefaultSave();
  assert.deepEqual(fresh.landStory, { completed: [], decisions: {}, bestTimesSec: {} });
  // Altes Save (v2) ohne landStory-Feld.
  const old = { version: 2, player: { cash: 123 }, story: fresh.story } as unknown;
  const migrated = sanitizeSave(old);
  assert.deepEqual(migrated.landStory, { completed: [], decisions: {}, bestTimesSec: {} });
  assert.equal(migrated.player.cash, 123);
  // Kaputte Werte werden bereinigt.
  const cleaned = migrateLandStorySave({
    completed: ['land-ernte', 'land-ernte', 'quatsch', 7],
    decisions: { landfinale: 'einsacken', wilderer: 'unfug', fremd: 'x' },
    bestTimesSec: { 'land-ernte': 42.37, 'land-vieh': -3, foo: 10 },
  });
  assert.deepEqual(cleaned.completed, ['land-ernte']);
  assert.deepEqual(cleaned.decisions, { landfinale: 'einsacken' });
  assert.deepEqual(cleaned.bestTimesSec, { 'land-ernte': 42.4 });
  assert.deepEqual(sanitizeLandStorySave('kaputt'), createDefaultLandStorySave());
  // Reset aus Save übernimmt Fortschritt und Entscheidungen.
  const core = new LandStoryCore();
  core.reset(cleaned);
  assert.equal(core.isCompleted('land-ernte'), true);
  assert.equal(core.isUnlocked('land-schmuggler'), true);
  assert.deepEqual(core.getDecisions(), { landfinale: 'einsacken' });
});

test('Landluft: Handy-Kontakt Hannes, Nachrichten und Missionen-Modell', () => {
  assert.equal(PHONE_STORY_CONTACTS.hannes.name, 'Hannes Brandl');
  assert.ok(PHONE_STORY_CONTACTS.hannes.role.includes('Kiefernbrunn'));
  const save = createDefaultLandStorySave();
  const withContact = ensureLandContact({ messages: [], contacts: [], waypoint: null, transactions: [], notes: [], photos: [], radio: { stationIndex: -1, muted: false }, calls: [] });
  assert.equal(withContact.added, true);
  assert.equal(withContact.phone.contacts[0]!.id, 'hannes');
  assert.equal(withContact.phone.contacts[0]!.name, 'Hannes Brandl');
  assert.equal(ensureLandContact(withContact.phone).added, false);
  for (const id of LAND_MISSION_ORDER) {
    const startScript = landMissionStartedScripts(id)[0]!;
    assert.equal(startScript.threadId, 'hannes');
    assert.equal(startScript.senderName, 'Hannes Brandl');
    assert.ok(startScript.text.length > 20);
    const doneScript = landMissionCompletedScripts(id)[0]!;
    assert.equal(doneScript.threadId, 'hannes');
    assert.ok(doneScript.text.includes('Belohnung'));
  }
  const finaleDone = landMissionCompletedScripts('land-finale', 3500)[0]!;
  assert.ok(finaleDone.text.includes('+$3500'));
  assert.ok(finaleDone.text.includes('Pickup „Grimm“'));
  const model = landStoryPhoneModel(save);
  assert.equal(model.title, 'Landluft');
  assert.equal(model.nextId, 'land-ernte');
  assert.equal(model.missions.length, 8);
  assert.equal(model.missions[0]!.playable, true);
  assert.equal(model.missions[1]!.playable, false);
  assert.equal(model.missions[1]!.status, 'locked');
  const after = landStoryPhoneModel({ completed: ['land-ernte'], decisions: {}, bestTimesSec: {} });
  assert.equal(after.progressText, '1/8 Missionen erledigt');
  assert.equal(after.nextId, 'land-schmuggler');
  assert.equal(after.missions[1]!.playable, true);
});

test('Landluft: Wilderer – Überreden überspringt den Kampf, Festnehmen kämpft', () => {
  const peaceful = runMissionToEnd('land-wilderer', 'ueberreden');
  assert.equal(peaceful.core.getStatus('land-wilderer'), 'completed');
  assert.equal(peaceful.core.getDecisions().wilderer, 'ueberreden');
  const fight = runMissionToEnd('land-wilderer', 'festnehmen');
  assert.equal(fight.core.getStatus('land-wilderer'), 'completed');
  assert.equal(fight.core.getDecisions().wilderer, 'festnehmen');
  const shootSignals = fight.out.filter((sig) => sig.type === 'step' && sig.stepKind === 'shoot');
  assert.ok(shootSignals.length >= 1, 'Festnehmen führt in den Kampf');
  const peacefulShoot = peaceful.out.filter((sig) => sig.type === 'step' && sig.stepKind === 'shoot');
  assert.equal(peacefulShoot.length, 0, 'Überreden kämpft nicht');
  // Kampf: Gegner melden, bis der Schritt endet.
  const core = unlockedCore();
  const out: LandMissionSignal[] = [];
  core.start('land-wilderer', out);
  finishStep(core, core.getCurrentStep()!, out);
  finishStep(core, core.getCurrentStep()!, out);
  assert.equal(core.choose('festnehmen', out), true);
  const shootStep = core.getCurrentStep()!;
  assert.equal(shootStep.kind, 'shoot');
  core.tick(0.1, snap({ x: shootStep.x!, z: shootStep.z! }), out);
  assert.equal(core.reportKill(out), true);
  assert.equal(core.reportKill(out), true);
  assert.equal(core.reportKill(out), true);
  assert.notEqual(core.getCurrentStep()?.kind, 'shoot');
});

test('Landluft: Finale – Einsacken bringt Bonus, Verpfeifen nicht', () => {
  const sack = runMissionToEnd('land-finale', 'einsacken');
  assert.equal(sack.core.getDecisions().landfinale, 'einsacken');
  assert.equal(sack.core.lastRewardCash, LAND_MISSION_DEFS['land-finale'].reward.cash + 1000);
  const snitch = runMissionToEnd('land-finale', 'verpfeifen');
  assert.equal(snitch.core.getDecisions().landfinale, 'verpfeifen');
  assert.equal(snitch.core.lastRewardCash, LAND_MISSION_DEFS['land-finale'].reward.cash);
  // Falsche Option wird abgelehnt.
  const core = unlockedCore();
  const out: LandMissionSignal[] = [];
  core.start('land-finale', out);
  finishStep(core, core.getCurrentStep()!, out);
  assert.equal(core.getCurrentStep()?.kind, 'decision');
  assert.equal(core.choose('quatsch', out), false);
  assert.equal(core.choose('verpfeifen', out), true);
});

test('Landluft: Schmuggler-Verfolgung – Ziel entwischt bei zu großem Abstand', () => {
  const core = unlockedCore();
  const out: LandMissionSignal[] = [];
  core.start('land-schmuggler', out);
  finishStep(core, core.getCurrentStep()!, out);
  finishStep(core, core.getCurrentStep()!, out);
  const chaseStep = core.getCurrentStep()!;
  assert.equal(chaseStep.kind, 'chase');
  const chase = chaseStep.chase!;
  // Weit weg vom Zielwagen, Ziel fährt weiter → Fehlschlag nach Gnadenfrist.
  for (let t = 0; t < chase.farGraceSec + 1; t += 0.5) {
    core.tick(0.5, snap({ x: 0, z: 0, mode: 'car', targetX: chase.destX, targetZ: chase.destZ, targetStopped: false }), out);
  }
  const failed = out.find((sig) => sig.type === 'failed');
  assert.ok(failed && failed.type === 'failed' && failed.reason === 'target_escaped');
  assert.equal(core.getStatus('land-schmuggler'), 'failed');
});

test('Landluft: Feldbrand – Feuerstelle braucht Haltezeit, Absturz beendet Mission', () => {
  const core = unlockedCore();
  const out: LandMissionSignal[] = [];
  core.start('land-feldbrand', out);
  finishStep(core, core.getCurrentStep()!, out);
  const collectStep = core.getCurrentStep()!;
  assert.equal(collectStep.kind, 'collect');
  const first = collectStep.points![0]!;
  assert.ok(first.holdSec > 0);
  // Kurz am Brandherd: noch nicht erledigt.
  core.tick(first.holdSec * 0.5, snap({ x: first.x, z: first.z }), out);
  assert.equal(core.getRuntime()?.collectIndex, 0);
  // Weit weg: Haltezeit startet neu.
  core.tick(0.2, snap({ x: 0, z: 0 }), out);
  assert.equal(core.getRuntime()?.collectHoldSec, 0);
  // Lang genug am Brandherd: erledigt.
  core.tick(first.holdSec + 0.1, snap({ x: first.x, z: first.z }), out);
  assert.equal(core.getRuntime()?.collectIndex, 1);
  // Spieler ausgeschieden → Fehlschlag.
  core.tick(0.1, snap({ x: first.x, z: first.z, playerDead: true }), out);
  const failed = out.find((sig) => sig.type === 'failed');
  assert.ok(failed && failed.type === 'failed' && failed.reason === 'wasted');
  assert.equal(core.lastRewardCash, 0);
});

test('Landluft: Collect-Zeitlimit (Kutter-Sturm) und Fahrzeug zerstört', () => {
  const core = unlockedCore();
  const out: LandMissionSignal[] = [];
  core.start('land-kutter', out);
  finishStep(core, core.getCurrentStep()!, out);
  const collectStep = core.getCurrentStep()!;
  assert.equal(collectStep.kind, 'collect');
  const limit = collectStep.timeLimitSec ?? 0;
  assert.ok(limit > 0);
  core.tick(limit + 0.5, snap({ x: 0, z: 0 }), out);
  const failed = out.find((sig) => sig.type === 'failed');
  assert.ok(failed && failed.type === 'failed' && failed.reason === 'timeout');
  // Fahrzeug zerstört in einer Fahr-Mission.
  const core2 = unlockedCore();
  const out2: LandMissionSignal[] = [];
  core2.start('land-ernte', out2);
  core2.tick(0.1, snap({ x: -930, z: -410, mode: 'car', vehicleDestroyed: true }), out2);
  const failed2 = out2.find((sig) => sig.type === 'failed');
  assert.ok(failed2 && failed2.type === 'failed' && failed2.reason === 'vehicle_destroyed');
});
