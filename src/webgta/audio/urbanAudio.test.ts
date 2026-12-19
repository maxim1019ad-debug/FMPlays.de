import assert from 'node:assert/strict';
import test from 'node:test';
import { AIRPORT } from '../airport/airportPlan';
import {
  ENGINE_SOUND_CLASSES,
  engineLayerPlaybackRate,
  engineLayerSample,
  engineLayerWeights,
  engineSoundClassForSpec,
  lakeDistanceAt,
  roomCutoffHz,
  roomDampingFor,
  voiceBudgetForPreset,
  waterDistanceAt,
} from './urbanAudioLogic';

test('Fahrzeugklassen: Kleinwagen, Sport, Muscle, Bus, Motorrad, Quad', () => {
  assert.equal(engineSoundClassForSpec({ classId: 'sedan', profileId: 'sedan' }), 'compact');
  assert.equal(engineSoundClassForSpec({ classId: 'compact' }), 'compact');
  assert.equal(engineSoundClassForSpec({ classId: 'sport', profileId: 'sport' }), 'sport');
  assert.equal(engineSoundClassForSpec({ classId: 'muscle', profileId: 'muscle' }), 'muscle');
  assert.equal(engineSoundClassForSpec({ classId: 'bus', profileId: 'bus', category: 'bus' }), 'bus');
  assert.equal(engineSoundClassForSpec({ classId: 'coach', profileId: 'coach', category: 'bus' }), 'bus');
  assert.equal(engineSoundClassForSpec({ classId: 'bike', profileId: 'superbike', category: 'bike' }), 'motorcycle');
  assert.equal(engineSoundClassForSpec({ classId: 'quad', profileId: 'quad' }), 'quad');
  assert.equal(engineSoundClassForSpec({ classId: 'suv', profileId: 'suv' }), 'compact');
  assert.equal(engineSoundClassForSpec(null), 'compact');
  for (const cls of ENGINE_SOUND_CLASSES) {
    assert.equal(engineLayerSample(cls, 'idle'), `engine_${cls}_idle`);
    assert.equal(engineLayerSample(cls, 'accel'), `engine_${cls}_accel`);
    assert.equal(engineLayerSample(cls, 'cruise'), `engine_${cls}_cruise`);
    assert.equal(engineLayerSample(cls, 'decel'), `engine_${cls}_decel`);
  }
});

test('Motor-Layer: Standgas, Beschleunigen, Dahinrollen und Gaswegnehmen werden sinnvoll gemischt', () => {
  const sum = (w: { idle: number; accel: number; cruise: number; decel: number }): number =>
    w.idle + w.accel + w.cruise + w.decel;

  const idle = engineLayerWeights(850, 0, 0);
  assert.ok(idle.idle > 0.85, `Standgas ${JSON.stringify(idle)}`);
  assert.ok(Math.abs(sum(idle) - 1) < 1e-6);

  const accel = engineLayerWeights(5200, 1, 25);
  assert.ok(accel.accel > 0.6, `Beschleunigen ${JSON.stringify(accel)}`);
  assert.ok(Math.abs(sum(accel) - 1) < 1e-6);

  // Gas wegnehmen: vorher viel Last, jetzt keine -> Schub-Layer dominiert.
  const decel = engineLayerWeights(2500, 0, 15, 0.9);
  assert.ok(decel.decel > 0.6, `Gaswegnehmen ${JSON.stringify(decel)}`);
  assert.ok(Math.abs(sum(decel) - 1) < 1e-6);

  const cruise = engineLayerWeights(2200, 0.12, 20, 0.12);
  assert.ok(cruise.cruise > 0.55, `Dahinrollen ${JSON.stringify(cruise)}`);
  assert.ok(Math.abs(sum(cruise) - 1) < 1e-6);

  // Tonhöhe steigt mit Drehzahl und bleibt begrenzt.
  assert.ok(engineLayerPlaybackRate('accel', 5000) > engineLayerPlaybackRate('accel', 2000));
  assert.ok(engineLayerPlaybackRate('idle', 650, 0.1) >= 0.55);
  assert.ok(engineLayerPlaybackRate('accel', 9000, 2.4) <= 4.0);
});

test('Grafikstufen: schwache Handys bekommen weniger Stimmen als hohe Stufen', () => {
  const low = voiceBudgetForPreset('low');
  const medium = voiceBudgetForPreset('medium');
  const high = voiceBudgetForPreset('high');
  const ultra = voiceBudgetForPreset('ultra');
  assert.equal(low.lowQuality, true);
  assert.equal(medium.lowQuality, false);
  assert.ok(low.ambientLayers < medium.ambientLayers);
  assert.ok(medium.ambientLayers <= high.ambientLayers);
  assert.ok(high.ambientLayers <= ultra.ambientLayers);
  assert.ok(low.oneShots < medium.oneShots);
  assert.ok(medium.oneShots < high.oneShots);
  assert.ok(high.oneShots < ultra.oneShots);
  assert.ok(low.ambientLayers <= 4);
  assert.equal(voiceBudgetForPreset(undefined).preset, 'high');
});

test('Raumhall: Gebäude, Garagen und Tunnel dämpfen zunehmend', () => {
  const outside = roomDampingFor('outside');
  const interior = roomDampingFor('interior');
  const garage = roomDampingFor('garage');
  const tunnel = roomDampingFor('tunnel');
  assert.equal(outside, 0);
  assert.ok(interior > 0.4 && interior < garage);
  assert.ok(garage < tunnel);
  assert.equal(roomCutoffHz(0), 20000);
  assert.ok(roomCutoffHz(interior) < 20000);
  assert.ok(roomCutoffHz(tunnel) < roomCutoffHz(interior));
  assert.ok(roomCutoffHz(tunnel) < 3000, 'Tunnel klingt deutlich dumpfer');
});

test('Wasser- und See-Abstand für Ambient und Schritte', () => {
  assert.equal(waterDistanceAt(0, 800), 0);
  assert.equal(waterDistanceAt(0, 700), 20);
  assert.ok(waterDistanceAt(0, 0) > 300, 'weit weg vom Wasser in der Innenstadt');
  assert.equal(waterDistanceAt(-1250, -250), 0, 'Kiefernsee');
  assert.equal(lakeDistanceAt(AIRPORT.lake.x, AIRPORT.lake.z), 0);
  assert.ok(lakeDistanceAt(-1250 + AIRPORT.lake.rx + 10, -250) > 0);
  assert.ok(lakeDistanceAt(-1250, -250 + AIRPORT.lake.rz + 80) > 30);
  assert.equal(lakeDistanceAt(0, 0), 999);
});
