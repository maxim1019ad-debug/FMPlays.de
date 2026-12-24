import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  TREFFER_RADIUS_PX,
  lonLatZuWelt,
  scheibchenDurchmesser,
  schildTreffer,
  schildWeltHoehe,
  staedteAusKarte,
  staedteAnkerHoehe,
  staedteTreffer,
  weltZuLonLat,
  type SchildFlaeche,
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

test('Städte: Klick auf das Namensschild trifft die Stadt des Schildes (nicht den Boden)', () => {
  const stadt: StadtAnzeige = {
    id: 's1',
    name: 'Magdeburg',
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
  const ndc = new THREE.Vector3(pos.x, staedteAnkerHoehe(stadt), pos.z).project(cam);
  const sx = (ndc.x * 0.5 + 0.5) * 390;
  const sy = (1 - (ndc.y * 0.5 + 0.5)) * 844;
  // Pille "Magdeburg" liegt mittig um den Anker (ca. 40 px halbe Breite, 24 px hoch).
  const schild: SchildFlaeche = {id: 's1', links: sx - 40, rechts: sx + 40, oben: sy - 12, unten: sy + 12};
  // 30 px rechts: außerhalb des 22-px-Punktes, aber auf dem Schild.
  assert.equal(staedteTreffer([stadt], sx + 30, sy, 390, 844, cam), null);
  assert.equal(staedteTreffer([stadt], sx + 30, sy, 390, 844, cam, 22, [schild]), 's1');
  assert.equal(schildTreffer([schild], sx + 30, sy), 's1');
  assert.equal(schildTreffer([schild], sx + 41, sy), null);
  // Liegen zwei Schilder übereinander, gewinnt das obere (spätere) und der Klick fällt nicht durch.
  const unten: SchildFlaeche = {id: 's0', links: sx - 40, rechts: sx + 40, oben: sy - 12, unten: sy + 12};
  const oben: SchildFlaeche = {id: 's2', links: sx + 20, rechts: sx + 60, oben: sy - 12, unten: sy + 12};
  assert.equal(schildTreffer([unten, oben], sx + 30, sy), 's2');
});
