import assert from 'node:assert/strict';
import test from 'node:test';
import { STORY_CHAPTERS } from '../story/storyData';
import { getStoryBeatTarget, STORY_CHAPTER_ANCHORS } from '../story/storyTargets';
import type { NavTarget } from './navTypes';
import { DEFAULT_TELEPORT_VEHICLE, planTeleport } from './teleportPlan';

function target(partial: Partial<NavTarget>): NavTarget {
  return {
    id: 'test',
    x: 0,
    z: 0,
    label: 'Ziel',
    requiresVehicle: false,
    kind: 'mission',
    ...partial,
  };
}

test('Teleport zu Fuß: Spieler landet am Ziel und schaut in Ankunftsrichtung', () => {
  const plan = planTeleport(target({ x: 100, z: 50 }), { x: 0, z: 0, heading: 0 });
  assert.equal(plan.mode, 'foot');
  assert.equal(plan.x, 100);
  assert.equal(plan.z, 50);
  assert.ok(Math.abs(plan.heading - Math.atan2(100, 50)) < 1e-9);
  assert.equal(plan.vehicleSpecId, null);
  assert.equal(plan.vehicleId, null);
});

test('Teleport zum Fahrziel: passendes Fahrzeug direkt am Ziel', () => {
  const drive = planTeleport(
    target({ x: 280, z: 320, requiresVehicle: true, vehicleSpecId: 'viperaRS' }),
    { x: 0, z: 0, heading: 1 },
  );
  assert.equal(drive.mode, 'vehicle');
  assert.equal(drive.x, 280);
  assert.equal(drive.z, 320);
  assert.equal(drive.vehicleSpecId, 'viperaRS');
  assert.equal(drive.vehicleId, null);
  assert.ok(Math.abs(drive.heading - Math.atan2(280, 320)) < 1e-9);

  // Ohne Spec: Standard-Auto für Fahrten.
  const fallback = planTeleport(target({ x: 10, z: 10, requiresVehicle: true }), { x: 0, z: 0, heading: 0 });
  assert.equal(fallback.mode, 'vehicle');
  assert.equal(fallback.vehicleSpecId, DEFAULT_TELEPORT_VEHICLE);

  // Bestehendes Fahrzeug (Heisse Ware) wird durchgereicht.
  const heist = planTeleport(
    target({ x: 160, z: 400, requiresVehicle: true, vehicleId: 'veh-7', vehicleSpecId: 'viperaRS' }),
    { x: -240, z: 512, heading: 0 },
  );
  assert.equal(heist.mode, 'vehicle');
  assert.equal(heist.vehicleId, 'veh-7');
});

test('Teleport am gleichen Punkt behält die Blickrichtung', () => {
  const plan = planTeleport(target({ x: 5, z: 5 }), { x: 5, z: 5, heading: 2.4 });
  assert.equal(plan.mode, 'foot');
  assert.equal(plan.heading, 2.4);
});

test('Kapitel- und Beat-Ziele: Missionsstart und Kapitelanker', () => {
  // Kapitel 1: Kapitelkarte und Dialoge zeigen auf den Kurierstand, Missions-Beat auf den Missionsstart.
  const chapter1 = STORY_CHAPTERS[0]!;
  const card = getStoryBeatTarget(chapter1.beats[0]!, 0)!;
  assert.equal(card.kind, 'story');
  assert.equal(card.requiresVehicle, false);
  assert.equal(card.x, STORY_CHAPTER_ANCHORS[0]!.x);
  assert.equal(card.z, STORY_CHAPTER_ANCHORS[0]!.z);

  const deliveryBeat = chapter1.beats.find((beat) => beat.kind === 'mission')!;
  const delivery = getStoryBeatTarget(deliveryBeat, 0)!;
  assert.equal(delivery.id, 'story-ch1-mission-delivery');
  assert.equal(delivery.x, -160);
  assert.equal(delivery.z, -80);
  assert.equal(delivery.requiresVehicle, false, 'Missionsstart zu Fuß, E startet die Mission');

  // Kapitel 2: Entscheidung bei Kalle → Kapitelanker Schrauberei Kalle.
  const chapter2 = STORY_CHAPTERS[1]!;
  const decision = chapter2.beats.find((beat) => beat.kind === 'decision')!;
  const decisionTarget = getStoryBeatTarget(decision, 1)!;
  assert.equal(decisionTarget.x, STORY_CHAPTER_ANCHORS[1]!.x);
  assert.equal(decisionTarget.z, STORY_CHAPTER_ANCHORS[1]!.z);

  // Kapitel 3: Funk- und Missions-Beats haben eigene Ziele.
  const chapter3 = STORY_CHAPTERS[2]!;
  const radio = chapter3.beats.find((beat) => beat.kind === 'radio')!;
  const radioTarget = getStoryBeatTarget(radio, 2)!;
  assert.equal(radioTarget.label, STORY_CHAPTER_ANCHORS[2]!.label);
  const race = getStoryBeatTarget(chapter3.beats.find((beat) => beat.kind === 'mission')!, 2)!;
  assert.equal(race.x, 220);
  assert.equal(race.z, 462);
  assert.equal(race.vehicleSpecId, 'viperaRS');

  // Alle Kapitel haben einen Anker.
  assert.equal(STORY_CHAPTER_ANCHORS.length, STORY_CHAPTERS.length);
});
