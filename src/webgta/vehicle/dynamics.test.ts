import assert from 'node:assert/strict';
import test from 'node:test';
import { VehiclePhysics, torqueCurve, type VehicleInputState } from './VehiclePhysics';
import { VEHICLE_SPECS, getVehicleSpec, type VehicleSpec } from './vehicleData';
import {
  VEHICLE_CLASS_PROFILES,
  VEHICLE_PROFILE_IDS,
  isVehicleProfileId,
  profileForTrafficKind,
  resolveVehicleProfile,
} from './vehicleClasses';
import { baseSurfaceAt, isIceAt, surfaceAt, surfaceFactors, type SurfaceKind } from './surface';

const DT = 1 / 60;
const gas: VehicleInputState = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false };
const coast: VehicleInputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
const brakeInput: VehicleInputState = { throttle: 0, brake: 1, steer: 0, handbrake: false, nitro: false };

function run(
  p: VehiclePhysics,
  input: VehicleInputState,
  seconds: number,
  env?: { surface?: SurfaceKind; wetness?: number },
): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) p.step(DT, input, [], env);
}

function lateralAfter(surface: SurfaceKind, wetness = 0): number {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  p.vz = 20;
  p.vx = -8;
  run(p, coast, 0.2, { surface, wetness });
  return Math.abs(p.vLat);
}

function brakeDistance(surface: SurfaceKind, wetness = 0): number {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  p.vz = 25;
  let dist = 0;
  for (let i = 0; i < 2400; i += 1) {
    p.step(DT, brakeInput, [], { surface, wetness });
    dist += p.speed * DT;
    if (p.speed < 0.5) break;
  }
  return dist;
}

test('Untergrund: Lateralgrip ist auf Asphalt am höchsten, dann Bordstein, Schotter, Gras, Eis', () => {
  const asphalt = lateralAfter('asphalt');
  const curb = lateralAfter('curb');
  const gravel = lateralAfter('gravel');
  const grass = lateralAfter('grass');
  const ice = lateralAfter('ice');
  assert.ok(asphalt < curb, `Bordstein ${curb} vs Asphalt ${asphalt}`);
  assert.ok(curb < gravel, `Schotter ${gravel} vs Bordstein ${curb}`);
  assert.ok(gravel < grass, `Gras ${grass} vs Schotter ${gravel}`);
  assert.ok(grass < ice, `Eis ${ice} vs Gras ${grass}`);
  assert.ok(ice > asphalt * 2, `Eis deutlich rutschiger: ${ice} vs ${asphalt}`);
});

test('Untergrund: Bremsweg trocken < nass < Schotter < Eis, Regen macht rutschiger', () => {
  const dry = brakeDistance('asphalt', 0);
  const wet = brakeDistance('asphalt', 1);
  const gravel = brakeDistance('gravel', 0);
  const ice = brakeDistance('ice', 0);
  assert.ok(wet > dry * 1.15, `Nass ${wet} vs trocken ${dry}`);
  assert.ok(gravel > dry, `Schotter ${gravel} vs Asphalt ${dry}`);
  assert.ok(ice > gravel * 1.5, `Eis ${ice} vs Schotter ${gravel}`);
  assert.ok(lateralAfter('asphalt', 1) > lateralAfter('asphalt', 0), 'Regen senkt den Quergrip');
  assert.ok(surfaceFactors('asphalt', 1).tractionMul < surfaceFactors('asphalt', 0).tractionMul);
});

test('Untergrund-Erkennung nutzt Stadtplan (Straße, Gehweg, Park, Sand, seltenes Eis)', () => {
  assert.equal(baseSurfaceAt(0, 0), 'asphalt', 'Kreuzung Boulevard ist Asphalt');
  assert.equal(baseSurfaceAt(10, 30), 'curb', 'Gehweg neben der Straße ist Bordstein');
  assert.equal(baseSurfaceAt(40, -40), 'grass', 'Parkblock Palmenhain ist Gras');
  assert.equal(baseSurfaceAt(40, 580), 'gravel', 'Strandblock ist Sand/Schotter');
  assert.equal(surfaceAt(0, 0, 1).gripMul < surfaceAt(0, 0, 0).gripMul, true);

  let iceCount = 0;
  let total = 0;
  for (let x = -760; x <= 760; x += 24) {
    for (let z = -760; z <= 760; z += 24) {
      total += 1;
      if (isIceAt(x, z)) iceCount += 1;
    }
  }
  assert.ok(iceCount > 0, 'Es sollte irgendwo seltene Eis-Flecken geben');
  assert.ok(iceCount / total < 0.04, `Eis zu häufig: ${iceCount}/${total}`);
});

test('Drehmomentkurve: Mitte am stärksten, oben und unten schwächer', () => {
  assert.ok(torqueCurve(0.65) > torqueCurve(0.05));
  assert.ok(torqueCurve(0.65) > torqueCurve(1));
  assert.ok(torqueCurve(0) > 0.4);
});

test('Automatikgetriebe schaltet hoch, Drehzahl fällt und Schaltpause greift', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  assert.equal(p.gear, 1);
  let sawShiftPause = false;
  let gearsSeen = new Set<number>();
  for (let i = 0; i < 60 * 8; i += 1) {
    p.step(DT, gas, [], { surface: 'asphalt' });
    gearsSeen.add(p.gear);
    if (p.shifting) sawShiftPause = true;
  }
  assert.ok(p.shiftCount >= 2, `zu wenig Gangwechsel: ${p.shiftCount}`);
  assert.ok(gearsSeen.has(1) && gearsSeen.has(2), `Gänge: ${[...gearsSeen].join(',')}`);
  assert.ok(gearsSeen.size >= 3, 'beschleunigt über mehrere Gänge');
  assert.ok(sawShiftPause, 'Schaltpause wird angezeigt');
  assert.ok(p.rpm > 700 && p.rpm < 7600, `Drehzahl plausibel: ${p.rpm}`);
  assert.ok(p.gear >= 1 && p.gear <= p.spec.gearCount);
});

test('Rückwärtsgang: Bremsen aus dem Stand schaltet auf -1', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  run(p, brakeInput, 2, { surface: 'asphalt' });
  assert.ok(p.vLong < -1);
  assert.equal(p.gear, -1);
});

test('ABS hält das Auto beim Vollbremsen lenkbar, Traktionskontrolle begrenzt auf Eis', () => {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  p.vz = 25;
  let sawAbs = false;
  for (let i = 0; i < 60; i += 1) {
    p.step(DT, { ...brakeInput, steer: 1 }, [], { surface: 'asphalt' });
    if (p.absActive) sawAbs = true;
  }
  assert.ok(sawAbs, 'ABS sollte bei Vollbremsung regeln');
  assert.ok(Math.abs(p.heading) > 0.05, 'Lenkung bleibt beim Bremsen wirksam');

  const ice = new VehiclePhysics(getVehicleSpec('kestrel240'));
  ice.reset(0, 0, 0);
  let sawTc = false;
  for (let i = 0; i < 120; i += 1) {
    ice.step(DT, gas, [], { surface: 'ice' });
    if (ice.tcActive) sawTc = true;
  }
  assert.ok(sawTc, 'Traktionskontrolle sollte auf Eis regeln');
  const dry = new VehiclePhysics(getVehicleSpec('kestrel240'));
  dry.reset(0, 0, 0);
  run(dry, gas, 2, { surface: 'asphalt' });
  assert.ok(dry.speed > ice.speed * 1.5, `Eis zu schnell: ${ice.speed} vs ${dry.speed}`);
  assert.ok(p.surface === 'asphalt' || p.surface === 'curb');
});

test('Klassenprofile: 29 Klassen, jedes Fahrzeug hat ein gültiges Profil mit Werten', () => {
  assert.equal(VEHICLE_PROFILE_IDS.length, 29);
  for (const id of VEHICLE_PROFILE_IDS) {
    const profile = VEHICLE_CLASS_PROFILES[id];
    assert.ok(profile.label.length > 0, `${id} ohne Label`);
    assert.ok(profile.mass > 50, `${id} Masse`);
    // Auflieger haben absichtlich keinen eigenen Antrieb (werden gezogen).
    if (profile.family !== 'trailer') {
      assert.ok(profile.powerMul > 0.3 && profile.topSpeedMul > 0.3, `${id} Antrieb`);
    }
    assert.ok(profile.gripMul > 0.3 && profile.brakeMul > 0.3);
    assert.ok(profile.family === 'trailer' ? profile.steerMul > 0.05 : profile.steerMul >= 0.3, `${id} Lenkung`);
    assert.ok(profile.engineTone > 0.4 && profile.engineTone < 2, `${id} Tonhöhe`);
  }
  for (const spec of Object.values(VEHICLE_SPECS)) {
    assert.ok(spec.profileId && isVehicleProfileId(spec.profileId), `${spec.id} ohne gültiges Profil`);
    const profile = resolveVehicleProfile(spec);
    assert.equal(profile.id, spec.profileId);
  }
  const vanSpec: VehicleSpec = { ...getVehicleSpec('kestrel240'), id: 'neonVan', classId: 'suv', profileId: 'van' };
  assert.equal(resolveVehicleProfile(vanSpec).id, 'van');
  for (const kind of [
    'sedan', 'taxi', 'suv', 'sport', 'van', 'truck',
    'pickup', 'boxtruck', 'bus', 'coach', 'garbage', 'tipper', 'tractor',
  ] as const) {
    assert.ok(profileForTrafficKind(kind).mass > 0, `${kind} ohne Verkehrsprofil`);
  }
});

test('Klassenwerte bleiben ausgewogen: Sport/Hyper schnell aber rutschig, Offroad stark auf Schotter, Van träge', () => {
  const profile = (id: string) => VEHICLE_CLASS_PROFILES[id as keyof typeof VEHICLE_CLASS_PROFILES];
  assert.ok(profile('sport').powerMul > profile('sedan').powerMul);
  assert.ok(profile('hyper').topSpeedMul > profile('sport').topSpeedMul);
  assert.ok(profile('hyper').gripMul < profile('sedan').gripMul, 'Hyper rutschiger als Limousine');
  assert.ok(profile('sport').gripMul < profile('sedan').gripMul, 'Sport rutschiger als Limousine');
  assert.ok(profile('offroad').offRoadGrip > profile('sport').offRoadGrip + 0.4, 'Offroad stark auf Schotter');
  assert.ok(profile('van').powerMul < profile('sedan').powerMul && profile('van').steerMul < profile('sedan').steerMul);
  assert.ok(profile('stretch').mass > profile('van').mass);
  assert.ok(profile('muscle').driftFactor > profile('sedan').driftFactor);

  // Direkter Fahrvergleich: Sport schneller als Van, Offroad haftet auf Schotter besser als Sport.
  const vipera = new VehiclePhysics(getVehicleSpec('viperaRS'));
  const vanSpec: VehicleSpec = { ...getVehicleSpec('cityCab90'), id: 'neonVan', profileId: 'van' };
  const van = new VehiclePhysics(vanSpec);
  vipera.reset(0, 0, 0);
  van.reset(0, 0, 0);
  run(vipera, gas, 4, { surface: 'asphalt' });
  run(van, gas, 4, { surface: 'asphalt' });
  assert.ok(vipera.speed > van.speed * 1.15, `Sport ${vipera.speed} vs Van ${van.speed}`);

  const offroadSpec: VehicleSpec = { ...getVehicleSpec('terraHauler'), profileId: 'offroad' };
  const offroad = new VehiclePhysics(offroadSpec);
  const sportGravel = new VehiclePhysics(getVehicleSpec('viperaRS'));
  offroad.reset(0, 0, 0);
  sportGravel.reset(0, 0, 0);
  offroad.vz = 20;
  offroad.vx = -6;
  sportGravel.vz = 20;
  sportGravel.vx = -6;
  run(offroad, coast, 0.25, { surface: 'gravel' });
  run(sportGravel, coast, 0.25, { surface: 'gravel' });
  assert.ok(Math.abs(offroad.vLat) < Math.abs(sportGravel.vLat), 'Offroad hält auf Schotter besser');
});
