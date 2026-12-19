import assert from 'node:assert/strict';
import test from 'node:test';
import { StoryMissionCore } from './storyMissionCore.ts';
import { STORY_MISSION_DEFS, STORY_MISSION_ORDER } from './storyMissionsData.ts';
import type { StoryMissionId, StoryMissionSignal, StoryMissionSnapshot, StoryStepDef } from './storyMissionTypes.ts';

function snap(overrides: Partial<StoryMissionSnapshot> = {}): StoryMissionSnapshot {
  return {
    x: 0,
    z: 0,
    mode: 'foot',
    wantedLevel: 0,
    playerDead: false,
    ...overrides,
  };
}

function modeOf(step: StoryStepDef): StoryMissionSnapshot['mode'] {
  const mode = step.mode ?? 'any';
  if (mode === 'any' || mode === 'foot') return 'foot';
  return mode;
}

/** Spielt einen Schritt regelkonform durch (für den kompletten Missionsdurchlauf). */
function finishStep(core: StoryMissionCore, step: StoryStepDef, out: StoryMissionSignal[]): void {
  switch (step.kind) {
    case 'reach':
    case 'stealth':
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
    case 'shoot': {
      core.tick(0.1, snap({ x: step.x ?? 0, z: step.z ?? 0, mode: 'foot' }), out);
      const enemies = step.enemies ?? 1;
      for (let i = 0; i < enemies; i += 1) core.reportKill(out);
      return;
    }
    case 'chase': {
      const chase = step.chase!;
      const hold = chase.finishHoldSec + 0.3;
      for (let t = 0; t < hold; t += 0.2) {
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
      const first = step.decision?.options[0];
      assert.ok(first, 'Entscheidung braucht Optionen');
      assert.equal(core.choose(first!.id, out), true);
      return;
    }
  }
}

function runMissionToEnd(id: StoryMissionId): { out: StoryMissionSignal[]; core: StoryMissionCore } {
  const core = new StoryMissionCore();
  const out: StoryMissionSignal[] = [];
  assert.equal(core.start(id, out), true);
  let guard = 0;
  while (core.isActive && guard < 200) {
    guard += 1;
    const step = core.getCurrentStep();
    assert.ok(step, 'aktiver Schritt fehlt');
    finishStep(core, step!, out);
  }
  return { out, core };
}

test('Jede der 24 Story-Missionen läuft über die Zustandsmaschine bis zum Erfolg', () => {
  assert.equal(STORY_MISSION_ORDER.length, 24);
  for (const id of STORY_MISSION_ORDER) {
    const def = STORY_MISSION_DEFS[id];
    const { out, core } = runMissionToEnd(id);
    assert.equal(core.isActive, false, `${id}: Mission sollte beendet sein`);
    assert.equal(core.getStatus(id), 'completed', `${id}: Status completed erwartet`);
    assert.equal(core.isCompleted(id), true);
    const completed = out.find((signal) => signal.type === 'completed');
    assert.ok(completed, `${id}: completed-Signal fehlt`);
    if (completed && completed.type === 'completed') {
      assert.equal(completed.missionId, id);
      assert.equal(completed.rewardCash, def.reward.cash, `${id}: Belohnung`);
      assert.deepEqual(completed.reward, def.reward);
      assert.ok(completed.message.includes(def.title));
    }
    assert.equal(core.lastRewardCash, def.reward.cash);
    // Start-Signal ist vorhanden.
    assert.ok(out.some((signal) => signal.type === 'started' && signal.missionId === id));
  }
});

test('Alle geforderten Zieltypen und Fortbewegungsarten kommen vor', () => {
  const kinds = new Set<string>();
  const modes = new Set<string>();
  for (const id of STORY_MISSION_ORDER) {
    for (const step of STORY_MISSION_DEFS[id].steps) {
      kinds.add(step.kind);
      modes.add(step.mode ?? 'any');
      if (step.kind === 'chase') {
        assert.ok(step.chase);
        assert.ok(step.chase!.leashDist > 0);
      }
      if (step.kind === 'shoot') {
        assert.ok((step.enemies ?? 0) >= 2);
        assert.ok((step.waveSize ?? 0) >= 1);
        assert.ok((step.waveSize ?? 99) < (step.enemies ?? 0), `${id}: Wellen müssen kleiner als Gesamtzahl sein`);
      }
      if (step.kind === 'race') {
        assert.ok((step.checkpoints?.length ?? 0) >= 3);
        assert.ok((step.timeLimitSec ?? 0) > 0);
      }
    }
  }
  for (const kind of ['reach', 'stealth', 'interact', 'shoot', 'chase', 'race', 'escape', 'decision']) {
    assert.ok(kinds.has(kind), `Zieltyp fehlt: ${kind}`);
  }
  for (const mode of ['foot', 'car', 'boat', 'air']) {
    assert.ok(modes.has(mode), `Fortbewegungsart fehlt: ${mode}`);
  }
});

test('Fehlschlag: Zeit abgelaufen, ausgeschieden, entdeckt, Ziel entwischt, Fahrzeug zerstört', () => {
  // Timeout
  {
    const core = new StoryMissionCore();
    const out: StoryMissionSignal[] = [];
    core.start('ch4-fluesterpost', out);
    out.length = 0;
    core.tick(999, snap({ x: 0, z: 0 }), out);
    assert.equal(core.getStatus('ch4-fluesterpost'), 'failed');
    const failed = out.find((signal) => signal.type === 'failed');
    assert.ok(failed && failed.type === 'failed' && failed.reason === 'timeout');
    assert.equal(core.lastFailReason, 'timeout');
  }
  // Wasted
  {
    const core = new StoryMissionCore();
    const out: StoryMissionSignal[] = [];
    core.start('ch4-fluesterpost', out);
    core.tick(0.1, snap({ playerDead: true }), out);
    assert.equal(core.lastFailReason, 'wasted');
  }
  // Entdeckt beim Schleichen
  {
    const core = new StoryMissionCore();
    const out: StoryMissionSignal[] = [];
    core.start('ch4-fluesterpost', out);
    const markt = STORY_MISSION_DEFS['ch4-fluesterpost'].steps[0]!;
    core.tick(0.1, snap({ x: markt.x!, z: markt.z! }), out);
    assert.equal(core.getCurrentStep()?.kind, 'stealth');
    core.tick(0.1, snap({ wantedLevel: 1 }), out);
    assert.equal(core.lastFailReason, 'detected');
  }
  // Ziel entwischt beim Verfolgen
  {
    const core = new StoryMissionCore();
    const out: StoryMissionSignal[] = [];
    core.start('ch4-fussjagd', out);
    const step = STORY_MISSION_DEFS['ch4-fussjagd'].steps[0]!;
    const chase = step.chase!;
    out.length = 0;
    for (let t = 0; t <= chase.farGraceSec + 0.5; t += 0.5) {
      core.tick(0.5, snap({ x: 0, z: 0, targetX: 500, targetZ: 500, targetStopped: false }), out);
    }
    assert.equal(core.lastFailReason, 'target_escaped');
  }
  // Fahrzeug zerstört beim Rennen
  {
    const core = new StoryMissionCore();
    const out: StoryMissionSignal[] = [];
    core.start('ch5-neon-rennen', out);
    core.tick(0.1, snap({ mode: 'car', vehicleDestroyed: true }), out);
    assert.equal(core.lastFailReason, 'vehicle_destroyed');
  }
});

test('Rennen: Zeitlimit des Schritts lässt die Mission scheitern; Checkpoints zählen hoch', () => {
  const core = new StoryMissionCore();
  const out: StoryMissionSignal[] = [];
  const def = STORY_MISSION_DEFS['ch5-neon-rennen'];
  const step = def.steps[0]!;
  core.start('ch5-neon-rennen', out);
  const first = step.checkpoints![0]!;
  out.length = 0;
  core.tick(0.2, snap({ x: first.x, z: first.z, mode: 'car' }), out);
  assert.equal(core.getRuntime()?.checkpointIndex, 1);
  assert.ok(out.some((signal) => signal.type === 'step' && signal.message.includes('Checkpoint 1/')));
  // Restzeit des Schritts ablaufen lassen (das Missionslimit ist länger).
  core.tick((step.timeLimitSec ?? 0) + 1, snap({ mode: 'car' }), out);
  assert.equal(core.lastFailReason, 'timeout');
  assert.equal(core.getStatus('ch5-neon-rennen'), 'failed');
});

test('Gegnerwellen: reportKill zählt hoch, Welle wechselt, Schritt endet nach allen Gegnern', () => {
  const core = new StoryMissionCore();
  const out: StoryMissionSignal[] = [];
  const def = STORY_MISSION_DEFS['ch4-kalte-spur'];
  core.start('ch4-kalte-spur', out);
  const first = def.steps[0]!;
  core.tick(0.1, snap({ x: first.x!, z: first.z! }), out);
  const shoot = core.getCurrentStep()!;
  assert.equal(shoot.kind, 'shoot');
  const waveSize = shoot.waveSize!;
  const enemies = shoot.enemies!;
  core.tick(0.1, snap({ x: shoot.x!, z: shoot.z! }), out);
  assert.equal(core.getRuntime()?.inCombatZone, true);
  assert.equal(core.getRuntime()?.wave, 1);
  for (let i = 1; i <= waveSize; i += 1) {
    assert.equal(core.reportKill(out), true);
  }
  assert.equal(core.getRuntime()?.wave, 2);
  assert.equal(core.getCurrentStep()?.kind, 'shoot');
  for (let i = waveSize; i < enemies; i += 1) core.reportKill(out);
  assert.equal(core.getCurrentStep()?.kind, 'interact');
  assert.equal(core.reportKill(out), false, 'außerhalb eines shoot-Schritts zählt kein Kill');
});

test('Entscheidungen: 2-3 Optionen, Folgen werden gemeldet und gespeichert', () => {
  const core = new StoryMissionCore();
  const out: StoryMissionSignal[] = [];
  core.start('ch4-anklage', out);
  const first = STORY_MISSION_DEFS['ch4-anklage'].steps[0]!;
  core.tick(0.1, snap({ x: first.x!, z: first.z! }), out);
  assert.equal(core.decisionOpen, true);
  assert.equal(core.choose('gibt-es-nicht', out), false);
  out.length = 0;
  assert.equal(core.choose('kommissar', out), true);
  assert.equal(core.getDecisions().anklage, 'kommissar');
  const made = out.find((signal) => signal.type === 'decisionMade');
  assert.ok(made && made.type === 'decisionMade');
  if (made && made.type === 'decisionMade') {
    assert.equal(made.optionId, 'kommissar');
    assert.ok(made.consequence.length > 10);
  }
  assert.equal(core.getCurrentStep()?.kind, 'reach');

  const core2 = new StoryMissionCore();
  const out2: StoryMissionSignal[] = [];
  core2.start('ch6-letzte-entscheidung', out2);
  const reach = STORY_MISSION_DEFS['ch6-letzte-entscheidung'].steps[0]!;
  core2.tick(0.1, snap({ x: reach.x!, z: reach.z! }), out2);
  assert.equal(core2.decisionOpen, true);
  const decisionSignal = out2.find((signal) => signal.type === 'decision');
  assert.ok(decisionSignal && decisionSignal.type === 'decision');
  if (decisionSignal && decisionSignal.type === 'decision') {
    assert.equal(decisionSignal.options.length, 3);
  }
  assert.equal(core2.choose('flucht', out2), true);
  assert.equal(core2.isCompleted('ch6-letzte-entscheidung'), true);
  assert.equal(core2.getDecisions().finale6, 'flucht');
});

test('Abbrechen setzt die Mission zurück und erlaubt einen Neustart; reset stellt erledigte wieder her', () => {
  const core = new StoryMissionCore();
  const out: StoryMissionSignal[] = [];
  core.start('ch4-fluesterpost', out);
  assert.equal(core.start('ch5-casino-glueck', out), false, 'nur eine aktive Mission');
  assert.equal(core.cancelActive(), 'ch4-fluesterpost');
  assert.equal(core.isActive, false);
  assert.equal(core.getStatus('ch4-fluesterpost'), 'open');
  assert.equal(core.start('ch4-fluesterpost', out), true);
  runMissionToEnd('ch5-neon-rennen');
  core.reset(['ch4-fluesterpost', 'ch5-neon-rennen']);
  assert.equal(core.getStatus('ch4-fluesterpost'), 'completed');
  assert.equal(core.getStatus('ch5-neon-rennen'), 'completed');
  assert.equal(core.getStatus('ch6-kronenturm'), 'open');
  assert.deepEqual(core.getCompletedIds(), ['ch4-fluesterpost', 'ch5-neon-rennen']);
});
