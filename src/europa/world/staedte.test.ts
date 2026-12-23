import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  TREFFER_RADIUS_PX,
  lonLatZuWelt,
  scheibchenDurchmesser,
  schildWeltHoehe,
  staedteAusKarte,
  staedteAnkerHoehe,
  staedteTreffer,
  weltZuLonLat,
  type StadtAnzeige,
} from './staedteMathe.ts';
import {erstelleStaedte3d} from './staedte3d.ts';

test('Städte: Koordinaten hin und zurück', () => {
  const p = lonLatZuWelt(13.405, 52.52);
  const [lon, lat] = weltZuLonLat(p.x, p.z);
  assert.ok(Math.abs(lon - 13.405) < 1e-6);
  assert.ok(Math.abs(lat - 52.52) < 1e-6);
  assert.equal(staedteAusKarte().length, 327);
});

test('Städte: Scheibchengröße und Schildhöhe sind begrenzt', () => {
  // v5.7: kleine weiße Ovale, 1,2 bis 1,8 m breit.
  assert.ok(scheibchenDurchmesser(800) >= 1.2);
  assert.ok(scheibchenDurchmesser(20_000_000) <= 2);
  assert.ok(schildWeltHoehe(0) >= 0.9);
  assert.ok(schildWeltHoehe(1000) <= 9);
});

test('Städte: Antippen ohne Renderer trifft die Stadt', () => {
  assert.equal(TREFFER_RADIUS_PX, 22);
  const stadt: StadtAnzeige = {
    id: 's1',
    name: 'Teststadt',
    lat: 50,
    lon: 10,
    einwohner: 5000,
    landId: 'de',
    farbe: '#ff0000',
    truppen: 4,
  };
  const cam = new THREE.PerspectiveCamera(60, 390 / 844, 0.1, 2000);
  cam.position.set(0, 28, 45);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  const pos = lonLatZuWelt(stadt.lon, stadt.lat);
  // v4.0: Treffer nur innerhalb 44 px um den weißen Punkt (Anker über dem höchsten Bauteil).
  const ndc = new THREE.Vector3(pos.x, staedteAnkerHoehe(stadt), pos.z).project(cam);
  const sx = (ndc.x * 0.5 + 0.5) * 390;
  const sy = (1 - (ndc.y * 0.5 + 0.5)) * 844;
  assert.equal(staedteTreffer([stadt], sx, sy, 390, 844, cam), 's1');
  assert.equal(staedteTreffer([stadt], 2, 2, 390, 844, cam), null);
  assert.equal(typeof erstelleStaedte3d, 'function');
});
