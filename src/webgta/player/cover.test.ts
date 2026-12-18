import assert from 'node:assert/strict';
import test from 'node:test';
import { boxFromCenter, type WorldBox } from './collision.ts';
import {
  COVER_TUNING,
  coverContactAt,
  coverSpreadMultiplier,
  coverStandPoint,
  findCover,
  findNextCover,
} from './cover.ts';
import { computeSpreadAngle, WEAPONS } from './playerConfig.ts';
import { PlayerController } from './PlayerController.ts';

function wall(minX: number, maxX: number, minZ: number, maxZ: number, maxY: number): WorldBox {
  return { minX, maxX, minY: 0, maxY, minZ, maxZ };
}

function input(overrides: Partial<Parameters<PlayerController['update']>[1]> = {}) {
  return {
    moveX: 0,
    moveZ: 0,
    sprint: false,
    jumpPressed: false,
    crouchHeld: false,
    aimHeld: false,
    coverPressed: false,
    ...overrides,
  };
}

test('Deckung finden: Abstand und Blickwinkel entscheiden', () => {
  const boxes = [wall(4, 5, -4, 4, 3)];
  // Spieler bei x=3, blickt nach +X zur Wand: Abstand 1.0 m, Winkel passt.
  const cover = findCover(boxes, 3, 0, 0, 1, 0);
  assert.ok(cover);
  assert.equal(cover.axis, 'x');
  assert.equal(cover.sign, -1);
  assert.equal(cover.normalX, -1);
  assert.equal(cover.normalZ, 0);
  assert.ok(Math.abs(cover.distance - 1) < 1e-9);
  assert.equal(cover.low, false);

  // Blick in die falsche Richtung (Winkelbedingung) -> keine Deckung.
  assert.equal(findCover(boxes, 3, 0, 0, -1, 0), null);
  // Zu weit weg (Abstand > Radius + maxDistance) -> keine Deckung.
  assert.equal(findCover(boxes, 2.0, 0, 0, 1, 0), null);
  // Direkt an der Flaeche (Abstand 0) ist erlaubt.
  assert.ok(findCover(boxes, 4.0, 0, 0, 1, 0));
  // Bordstein (zu niedrig) ist keine Deckung.
  const curb = boxFromCenter(4, 0.08, 0, 2, 0.16, 8);
  assert.equal(findCover([curb], 3, 0, 0, 1, 0), null);
  // Niedrige Deckung (Brustwehr/Kiste) wird erkannt.
  const lowBox = [wall(4, 5, -2, 2, 1.1)];
  const low = findCover(lowBox, 3, 0, 0, 1, 0);
  assert.ok(low && low.low);
  // Seitlich an der Wand vorbei (tangential ausserhalb) -> keine Deckung.
  assert.equal(findCover(boxes, 3, 5.5, 0, 1, 0), null);
});

test('Deckungskontakt: seitlich schlittern, Kante beendet die Deckung', () => {
  const cover = findCover([wall(4, 5, -4, 4, 3)], 3, 0, 0, 1, 0)!;
  const stand = coverStandPoint(cover, 3, 0);
  assert.ok(Math.abs(stand.x - (4 - 0.36 - COVER_TUNING.gap)) < 1e-9);
  assert.ok(Math.abs(stand.z) < 1e-9);
  const inside = coverContactAt(cover, 3.41, 3.9);
  assert.equal(inside.onFace, true);
  const past = coverContactAt(cover, 3.41, 4.4);
  assert.equal(past.onFace, false);
});

test('Naechste Deckung in Bewegungsrichtung (Deckungswechsel)', () => {
  const boxes = [wall(4, 5, -4, 4, 3), wall(10, 11, -4, 4, 3)];
  const current = findCover(boxes, 3, 0, 0, 1, 0);
  const next = findNextCover(boxes, 3.59, 0, 0, 1, 0, current, 0.36, COVER_TUNING.dashRange);
  assert.ok(next);
  assert.equal(next.minX, 10);
  assert.equal(next.sign, -1);
  assert.ok(Math.abs(next.distance - (10 - 3.59)) < 1e-6);
  // Zu weit entfernte Deckung wird ignoriert.
  assert.equal(findNextCover(boxes, 3.59, 0, 0, 1, 0, current, 0.36, 4), null);
  // Hinter dem Spieler liegt keine naechste Deckung.
  assert.equal(findNextCover(boxes, 3.59, 0, 0, -1, 0, current), null);
});

test('Streuung: blind > gezielt in Deckung > frei', () => {
  const pistol = WEAPONS.pistol;
  const freeAim = computeSpreadAngle(pistol, true, 0, 0);
  const coverAim = computeSpreadAngle(
    pistol,
    true,
    0,
    0,
    coverSpreadMultiplier('aim'),
  );
  const coverBlind = computeSpreadAngle(
    pistol,
    false,
    0,
    0,
    coverSpreadMultiplier('blind'),
  );
  const freeHip = computeSpreadAngle(pistol, false, 0, 0);
  assert.equal(coverSpreadMultiplier('none'), 1);
  assert.ok(coverSpreadMultiplier('aim') > coverSpreadMultiplier('none'));
  assert.ok(coverSpreadMultiplier('blind') > coverSpreadMultiplier('aim'));
  assert.ok(coverAim > freeAim, 'gezielt aus der Deckung ist ungenauer als frei');
  assert.ok(coverBlind > coverAim, 'blind ist ungenauer als gezielt');
  assert.ok(coverBlind > freeHip, 'blind ist auch ungenauer als freies Feuern aus der Huefte');
});

test('Controller: in Deckung gehen, anlehnen, seitlich schlittern, niedrige Deckung duckt', () => {
  const boxes = [wall(4, 5, -4, 4, 3)];
  const controller = new PlayerController({
    bus: null,
    colliders: boxes,
    spawn: { x: 3, y: 0, z: 0, yaw: Math.PI / 2 },
  });
  controller.update(0.05, input({ coverPressed: true }), Math.PI / 2);
  assert.equal(controller.inCover, true);
  assert.ok(controller.cover);
  assert.ok(Math.abs(controller.position.x - 3.59) < 1e-6);
  // Leicht anlehnen, wenn die Kamera seitlich an der Wand entlangschaut.
  controller.update(0.05, input(), 0);
  assert.ok(Math.abs(controller.coverLean) > 0.2, 'Rig/Kamera lehnt sich sichtbar');
  // Seitlich schlittern (Kamera nach +X, Seiteneingabe nach rechts = +Z).
  const zBefore = controller.position.z;
  controller.update(0.05, input({ moveX: 1 }), Math.PI / 2);
  for (let i = 0; i < 8; i += 1) controller.update(0.05, input({ moveX: 1 }), Math.PI / 2);
  assert.ok(controller.position.z > zBefore + 0.2, 'Spieler schlittert seitlich entlang');
  assert.ok(Math.abs(controller.position.x - 3.59) < 1e-4, 'bleibt an der Deckung');
  // Deckung verlassen per Cover-Taste.
  controller.update(0.05, input({ coverPressed: true }), Math.PI / 2);
  assert.equal(controller.inCover, false);

  // Niedrige Deckung: automatisch ducken.
  const lowController = new PlayerController({
    bus: null,
    colliders: [wall(4, 5, -4, 4, 1.1)],
    spawn: { x: 3, y: 0, z: 0, yaw: Math.PI / 2 },
  });
  lowController.update(0.05, input({ coverPressed: true }), Math.PI / 2);
  assert.equal(lowController.inCover, true);
  assert.equal(lowController.crouching, true);
});

test('Controller: Deckungswechsel per Sprint/Dash springt zur naechsten Deckung', () => {
  const boxes = [wall(4, 5, -4, 4, 3), wall(10, 11, -4, 4, 3)];
  const controller = new PlayerController({
    bus: null,
    colliders: boxes,
    spawn: { x: 3, y: 0, z: 0, yaw: Math.PI / 2 },
  });
  controller.update(0.05, input({ coverPressed: true }), Math.PI / 2);
  assert.equal(controller.inCover, true);
  const staminaBefore = controller.stamina;
  // Sprint + Richtung zur naechsten Deckung (+X).
  controller.update(0.05, input({ sprint: true, moveZ: 1 }), Math.PI / 2);
  assert.equal(controller.coverDashing, true);
  assert.ok(controller.stamina < staminaBefore, 'Deckungswechsel kostet Ausdauer');
  for (let i = 0; i < 100 && controller.coverDashing; i += 1) {
    controller.update(0.05, input({ sprint: true, moveZ: 1 }), Math.PI / 2);
  }
  assert.equal(controller.inCover, true);
  assert.ok(controller.cover);
  assert.ok(Math.abs(controller.cover.minX - 10) < 1e-9, 'neue Deckung ist die zweite Wand');
  assert.ok(Math.abs(controller.position.x - 9.59) < 1e-4);
});
