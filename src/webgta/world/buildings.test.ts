import assert from 'node:assert/strict';
import test from 'node:test';
import { wallBox } from './buildings.ts';
import { GeoBuilder } from './geo.ts';

test('wallBox: Höhenversatz cy wird auf die Geometrie addiert', () => {
  const b = new GeoBuilder();
  // Box mit Mittelpunkt y = 10 und Höhe 4 → Unterkante 8, Oberkante 12.
  wallBox(b, 0, 10, 0, 4, 4, 4, 0, 4, 4);
  const geometry = b.build();
  assert.ok(geometry);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  assert.ok(Math.abs(box.min.y - 8) < 1e-4, `min.y=${box.min.y}`);
  assert.ok(Math.abs(box.max.y - 12) < 1e-4, `max.y=${box.max.y}`);
  geometry.dispose();
});

test('wallBox: Gebäudesockel auf baseY steht auf dem Boden statt in der Mitte', () => {
  const b = new GeoBuilder();
  const baseY = 0.16;
  const height = 4.2;
  wallBox(b, 10, baseY + height / 2, 20, 8, height, 8, 0.3, 3, 3);
  const geometry = b.build();
  assert.ok(geometry);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  assert.ok(Math.abs(box.min.y - baseY) < 1e-4, `Sockel beginnt bei ${baseY}, nicht ${box.min.y}`);
  assert.ok(Math.abs(box.max.y - (baseY + height)) < 1e-4);
  geometry.dispose();
});
