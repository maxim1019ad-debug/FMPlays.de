import assert from 'node:assert/strict';
import test from 'node:test';
import { CELL_SIZE, GRID_COLS, GRID_ROWS, WATER_LEVEL } from '../shared/constants.ts';
import { CITIES, COUNTRIES, EUROPE_ROWS, SEA } from './europeGrid.ts';
import { createEuropeGrid, countryHeight } from './grid.ts';

const grid = createEuropeGrid();

test('Raster hat 36 Zeilen mit je 56 Zeichen und nur bekannte Codes', () => {
  assert.equal(EUROPE_ROWS.length, GRID_ROWS);
  const known = new Set(COUNTRIES.map((c) => c.code));
  for (const [row, line] of EUROPE_ROWS.entries()) {
    assert.equal(line.length, GRID_COLS, `Zeile ${row} hat ${line.length} Zeichen`);
    for (const ch of line) {
      assert.ok(ch === SEA || known.has(ch), `Unbekannter Code "${ch}" in Zeile ${row}`);
    }
  }
});

test('Jedes Land hat Zellen auf der Karte und eine Beschriftungsposition', () => {
  const seen = new Set<string>();
  for (const line of EUROPE_ROWS) for (const ch of line) if (ch !== SEA) seen.add(ch);
  for (const country of COUNTRIES) {
    assert.ok(seen.has(country.code), `${country.name} fehlt im Raster`);
    const anchor = grid.labelAnchor(country.code);
    assert.ok(anchor, `${country.name} hat keinen Mittelpunkt`);
    assert.ok(grid.isLandAt(anchor!.x, anchor!.z), `${country.name}: Mittelpunkt liegt nicht auf Land`);
  }
});

test('Alle Städte liegen auf Land ihres eigenen Landes', () => {
  for (const city of CITIES) {
    const p = grid.lonLatToWorld(city.lon, city.lat);
    const cell = grid.cellAt(grid.worldToColRow(p.x, p.z).col, grid.worldToColRow(p.x, p.z).row);
    assert.equal(cell.code, city.country, `${city.name} liegt in ${cell.code} statt ${city.country}`);
  }
});

test('Hamburg, Kiel und Magdeburg sind in Deutschland und nah beieinander', () => {
  const hamburg = grid.lonLatToWorld(9.99, 53.55);
  const kiel = grid.lonLatToWorld(10.13, 54.32);
  const magdeburg = grid.lonLatToWorld(11.63, 52.13);
  for (const p of [hamburg, kiel, magdeburg]) {
    assert.equal(grid.countryAt(p.x, p.z)?.name, 'Deutschland');
  }
  assert.ok(Math.hypot(hamburg.x - kiel.x, hamburg.z - kiel.z) < 2 * CELL_SIZE + 0.01);
  assert.ok(grid.nearestCity(magdeburg.x, magdeburg.z, 2)?.city.name === 'Magdeburg');
});

test('Meer hat Wasserhöhe, Land hat Länderhöhe, außerhalb der Karte ist Meer', () => {
  // Mitten im Atlantik (lon -10, lat 45)
  const sea = grid.lonLatToWorld(-10, 45);
  assert.equal(grid.isLandAt(sea.x, sea.z), false);
  assert.equal(grid.heightAt(sea.x, sea.z), WATER_LEVEL);
  assert.equal(grid.countryAt(sea.x, sea.z), null);

  const bern = grid.lonLatToWorld(7.45, 46.95);
  assert.equal(grid.countryAt(bern.x, bern.z)?.code, 'W');
  assert.equal(grid.heightAt(bern.x, bern.z), grid.countries.W!.height);
  assert.ok(grid.countries.W!.height > countryHeight(grid, 'G'));

  assert.equal(grid.isLandAt(999, 0), false);
  assert.equal(grid.inBounds(999, 0), false);
});

test('Startpunkt Magdeburg: Ortsinfo nennt Deutschland und die Stadt', () => {
  const p = grid.colRowToWorld(23, 17);
  const region = grid.regionAt(p.x, p.z);
  assert.equal(region.countryName, 'Deutschland');
  assert.equal(region.cityName, 'Magdeburg');
});
