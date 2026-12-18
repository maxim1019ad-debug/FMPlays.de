import assert from 'node:assert/strict';
import test from 'node:test';
import { MISSION_DEFS } from '../missions/types';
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

test('Teleport zu Fuß: Spieler landet am Missionsstart, nicht am Ziel', () => {
  const goal = target({
    x: 280,
    z: 320,
    label: 'Grand Lagoon Hotel – Ziel',
    start: { x: -160, z: -80, label: 'Kurierstand Neon Heights', requiresVehicle: false },
  });
  const plan = planTeleport(goal, { x: 0, z: 0, heading: 0 });
  assert.equal(plan.mode, 'foot');
  assert.equal(plan.x, -160);
  assert.equal(plan.z, -80);
  assert.notEqual(plan.x, goal.x);
  assert.equal(plan.label, 'Kurierstand Neon Heights');
  // Blickrichtung zeigt vom alten Stand zum Start.
  assert.ok(Math.abs(plan.heading - Math.atan2(-160, -80)) < 1e-9);
  assert.equal(plan.vehicleSpecId, null);
  assert.equal(plan.vehicleId, null);
});

test('Teleport zur Fahr-Mission: passendes Auto am Missionsstart, nicht am Checkpoint', () => {
  const checkpoint = target({
    x: 160,
    z: 320,
    label: 'Lagunenallee',
    requiresVehicle: true,
    vehicleSpecId: 'kestrel240',
    start: {
      x: -160,
      z: -80,
      label: 'Kurierstand Neon Heights',
      requiresVehicle: true,
      vehicleSpecId: 'kestrel240',
      heading: 0,
    },
  });
  const plan = planTeleport(checkpoint, { x: 500, z: 500, heading: 1 });
  assert.equal(plan.mode, 'vehicle');
  assert.equal(plan.x, -160);
  assert.equal(plan.z, -80);
  assert.equal(plan.vehicleSpecId, 'kestrel240');
  assert.equal(plan.vehicleId, null);
  assert.equal(plan.heading, 0, 'Start-Blickrichtung der Mission wird benutzt');
  assert.equal(plan.label, 'Kurierstand Neon Heights');

  // Rennen: Vipera RS am Start.
  const race = planTeleport(
    target({
      x: 320,
      z: 400,
      requiresVehicle: true,
      vehicleSpecId: 'viperaRS',
      start: { x: 220, z: 462, requiresVehicle: true, vehicleSpecId: 'viperaRS', heading: Math.PI / 2 },
    }),
    { x: 0, z: 0, heading: 0 },
  );
  assert.equal(race.mode, 'vehicle');
  assert.equal(race.x, 220);
  assert.equal(race.z, 462);
  assert.equal(race.vehicleSpecId, 'viperaRS');

  // Heisse Ware: bestehender Vipera RS wird durchgereicht.
  const heist = planTeleport(
    target({
      x: 160,
      z: 400,
      requiresVehicle: true,
      vehicleSpecId: 'viperaRS',
      start: { x: -243.5, z: 512, requiresVehicle: true, vehicleSpecId: 'viperaRS', vehicleId: 'veh-7' },
    }),
    { x: 0, z: 0, heading: 0 },
  );
  assert.equal(heist.mode, 'vehicle');
  assert.equal(heist.x, -243.5);
  assert.equal(heist.z, 512);
  assert.equal(heist.vehicleId, 'veh-7');

  // Ohne Spec: Standard-Auto für Fahrten.
  const fallback = planTeleport(
    target({ x: 99, z: 99, start: { x: 10, z: 10, requiresVehicle: true } }),
    { x: 0, z: 0, heading: 0 },
  );
  assert.equal(fallback.mode, 'vehicle');
  assert.equal(fallback.x, 10);
  assert.equal(fallback.z, 10);
  assert.equal(fallback.vehicleSpecId, DEFAULT_TELEPORT_VEHICLE);
});

test('Kapitelstart: Story-Beats teleportieren an den Startpunkt des Beats', () => {
  // Kapitel 1: Kapitelkarte und Dialoge → Kapitelanker Kurierstand.
  const chapter1 = STORY_CHAPTERS[0]!;
  const card = getStoryBeatTarget(chapter1.beats[0]!, 0)!;
  assert.equal(card.kind, 'story');
  assert.ok(card.start, 'Startpunkt vorhanden');
  assert.equal(card.start!.x, STORY_CHAPTER_ANCHORS[0]!.x);
  assert.equal(card.start!.z, STORY_CHAPTER_ANCHORS[0]!.z);
  const cardPlan = planTeleport(card, { x: 300, z: 300, heading: 0 });
  assert.equal(cardPlan.mode, 'foot');
  assert.equal(cardPlan.x, STORY_CHAPTER_ANCHORS[0]!.x);
  assert.equal(cardPlan.z, STORY_CHAPTER_ANCHORS[0]!.z);

  // Missions-Beat: Start = Missionsstart (zu Fuß, E startet die Mission).
  const deliveryBeat = chapter1.beats.find((beat) => beat.kind === 'mission')!;
  const delivery = getStoryBeatTarget(deliveryBeat, 0)!;
  assert.equal(delivery.id, 'story-ch1-mission-delivery');
  assert.equal(delivery.x, MISSION_DEFS.delivery.start.x);
  assert.equal(delivery.z, MISSION_DEFS.delivery.start.z);
  assert.equal(delivery.start!.x, MISSION_DEFS.delivery.start.x);
  assert.equal(delivery.start!.z, MISSION_DEFS.delivery.start.z);
  assert.equal(delivery.start!.requiresVehicle, false);
  assert.equal(delivery.start!.heading, MISSION_DEFS.delivery.start.yaw);
  const deliveryPlan = planTeleport(delivery, { x: 300, z: 300, heading: 0 });
  assert.equal(deliveryPlan.mode, 'foot');
  assert.equal(deliveryPlan.x, -160);
  assert.equal(deliveryPlan.z, -80);

  // Kapitel 2: Entscheidung bei Kalle → Kapitelstart Schrauberei Kalle.
  const chapter2 = STORY_CHAPTERS[1]!;
  const decision = chapter2.beats.find((beat) => beat.kind === 'decision')!;
  const decisionTarget = getStoryBeatTarget(decision, 1)!;
  assert.equal(decisionTarget.start!.x, STORY_CHAPTER_ANCHORS[1]!.x);
  assert.equal(decisionTarget.start!.z, STORY_CHAPTER_ANCHORS[1]!.z);

  // Kapitel 3: Rennen startet am Parkplatz Lagunenbucht (nicht am Checkpoint-Ziel).
  const chapter3 = STORY_CHAPTERS[2]!;
  const raceBeat = chapter3.beats.find((beat) => beat.kind === 'mission')!;
  const race = getStoryBeatTarget(raceBeat, 2)!;
  assert.equal(race.x, 220);
  assert.equal(race.z, 462);
  assert.equal(race.vehicleSpecId, 'viperaRS');

  // Alle Kapitel haben einen Anker.
  assert.equal(STORY_CHAPTER_ANCHORS.length, STORY_CHAPTERS.length);
});

test('Teleport am gleichen Punkt behält die Blickrichtung', () => {
  const plan = planTeleport(target({ x: 5, z: 5 }), { x: 5, z: 5, heading: 2.4 });
  assert.equal(plan.mode, 'foot');
  assert.equal(plan.heading, 2.4);
});
