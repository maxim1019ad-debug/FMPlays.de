import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HEAVY_OFFICER_FROM_LEVEL,
  SPIKE_STRIP_HALF_LENGTH,
  SWAT_FROM_LEVEL,
  computeStealth,
  distanceToSegment,
  motorcyclesForLevel,
  officerGear,
  officerLoadout,
  roadblocksForLevel,
  spikeFlatMask,
  swatGear,
  swatShouldDeploy,
  swatTeamSize,
  vehicleHitsSpikeStrip,
  type SpikeStrip,
} from './response.ts';

test('Reifenstachel: Fahrzeug über der Leiste wird erkannt, daneben nicht', () => {
  const strip: SpikeStrip = {
    x: 0,
    z: 0,
    dirX: 1,
    dirZ: 0,
    halfLength: SPIKE_STRIP_HALF_LENGTH,
    active: true,
  };
  // Fahrzeug fährt in +Z über die quer liegende Leiste.
  assert.equal(vehicleHitsSpikeStrip(strip, 0, 0.5, 0, 1, 2.3, 12), true);
  assert.equal(vehicleHitsSpikeStrip(strip, 3, -0.4, 0, 1, 2.3, 10), true);
  // Weit neben der Leiste: kein Treffer.
  assert.equal(vehicleHitsSpikeStrip(strip, 9, 0, 0, 1, 2.3, 12), false);
  // Zu langsam: Stacheln greifen nicht.
  assert.equal(vehicleHitsSpikeStrip(strip, 0, 0, 0, 1, 2.3, 1), false);
  // Inaktive Leiste: kein Treffer.
  assert.equal(vehicleHitsSpikeStrip({ ...strip, active: false }, 0, 0, 0, 1, 2.3, 12), false);

  // Streckenabstand: Punkt neben der Mitte.
  assert.ok(Math.abs(distanceToSegment(0, 3, -4, 0, 4, 0) - 3) < 1e-9);
  assert.ok(Math.abs(distanceToSegment(6, 0, -4, 0, 4, 0) - 2) < 1e-9);
});

test('Reifenstachel: macht zwei Reifen platt und überschreibt nichts', () => {
  const mask = spikeFlatMask(0, 2, () => 0.1);
  assert.equal(mask & (1 | 2), 1 | 2, 'beide Vorderreifen platt');
  // Schon platte Reifen werden nicht doppelt gezählt, sondern die nächsten genommen.
  const next = spikeFlatMask(mask, 2, () => 0.9);
  assert.equal(next, 15);
  assert.equal(spikeFlatMask(15, 2), 15);
});

test('Motorrad-Polizei und Strassensperren skalieren mit Sternen', () => {
  assert.equal(motorcyclesForLevel(0), 0);
  assert.equal(motorcyclesForLevel(1), 0);
  assert.ok(motorcyclesForLevel(2) >= 1, 'ab 2 Sternen Motorrad-Polizei');
  assert.ok(motorcyclesForLevel(5) > motorcyclesForLevel(3));
  assert.ok(motorcyclesForLevel(3, 'low') <= motorcyclesForLevel(3, 'high'));
  assert.ok(roadblocksForLevel(3) >= 1, 'ab 3 Sternen Strassensperren');
  assert.ok(roadblocksForLevel(5) >= 1);
});

test('Schwer bewaffnete Beamte ab 3 Sternen, SWAT-Transporter ab 4 Sternen', () => {
  assert.equal(officerLoadout(1, 0), 'pistol');
  assert.equal(officerGear(1, 0).vest, false);
  assert.ok(HEAVY_OFFICER_FROM_LEVEL === 3);
  assert.equal(officerLoadout(3, 0), 'shotgun');
  assert.equal(officerLoadout(3, 1), 'smg');
  assert.equal(officerLoadout(4, 0), 'shotgun');
  assert.equal(officerLoadout(5, 1), 'smg');
  const heavy = officerGear(3, 0);
  assert.equal(heavy.vest, true);
  assert.ok(heavy.health > officerGear(1, 0).health);

  assert.ok(SWAT_FROM_LEVEL === 4);
  assert.equal(swatShouldDeploy(3), false);
  assert.equal(swatShouldDeploy(4), true);
  assert.equal(swatShouldDeploy(5), true);
  const swat = swatGear();
  assert.equal(swat.loadout, 'swat');
  assert.equal(swat.helmet, true);
  assert.equal(swat.shield, true);
  assert.equal(swat.vest, true);
  assert.ok(swat.health > heavy.health, 'Weste: mehr Treffer nötig');
  assert.ok(swatTeamSize('high') >= 4, '4 Beamte im Transporter');
  assert.ok(swatTeamSize('low') >= 2 && swatTeamSize('low') < swatTeamSize('high'));
});

test('Sicht: Gebäude und Dach verstecken, dunkle Ecken und Verkleidung senken die Sichtweite', () => {
  const open = computeStealth({
    crouching: false,
    inCover: false,
    inBuilding: false,
    onRoof: false,
    night: 0,
    darkSpot: false,
    disguiseSec: 0,
    vehicleSwitchSec: 0,
    inVehicle: false,
  });
  assert.equal(open.multiplier, 1);
  assert.equal(open.hiddenFromGround, false);

  const building = computeStealth({
    crouching: false,
    inCover: false,
    inBuilding: true,
    onRoof: false,
    night: 0,
    darkSpot: false,
    disguiseSec: 0,
    vehicleSwitchSec: 0,
    inVehicle: false,
  });
  assert.equal(building.hiddenFromGround, true);
  assert.equal(building.multiplier, 0);

  const roof = computeStealth({
    crouching: false,
    inCover: false,
    inBuilding: false,
    onRoof: true,
    night: 0,
    darkSpot: false,
    disguiseSec: 0,
    vehicleSwitchSec: 0,
    inVehicle: false,
  });
  assert.equal(roof.hiddenFromGround, true);
  assert.ok(roof.heliMultiplier < 1, 'Heli sieht auf dem Dach schlechter');

  const dark = computeStealth({
    crouching: true,
    inCover: false,
    inBuilding: false,
    onRoof: false,
    night: 0.8,
    darkSpot: true,
    disguiseSec: 0,
    vehicleSwitchSec: 0,
    inVehicle: false,
  });
  assert.ok(dark.multiplier < 0.5, `dunkle Ecke + geduckt (${dark.multiplier})`);
  assert.equal(dark.hiddenFromGround, false);

  // Tagsüber bringt die dunkle Ecke nichts.
  const day = computeStealth({
    crouching: false,
    inCover: false,
    inBuilding: false,
    onRoof: false,
    night: 0,
    darkSpot: true,
    disguiseSec: 0,
    vehicleSwitchSec: 0,
    inVehicle: false,
  });
  assert.equal(day.multiplier, 1);

  const disguised = computeStealth({
    crouching: false,
    inCover: false,
    inBuilding: false,
    onRoof: false,
    night: 0,
    darkSpot: false,
    disguiseSec: 20,
    vehicleSwitchSec: 0,
    inVehicle: true,
  });
  assert.ok(disguised.multiplier <= 0.5, 'Verkleidung/Umlackieren senkt Sichtweite');

  const swapped = computeStealth({
    crouching: false,
    inCover: false,
    inBuilding: false,
    onRoof: false,
    night: 0,
    darkSpot: false,
    disguiseSec: 0,
    vehicleSwitchSec: 8,
    inVehicle: true,
  });
  assert.ok(swapped.multiplier <= 0.5, 'Fahrzeugwechsel senkt Sichtweite');
});
