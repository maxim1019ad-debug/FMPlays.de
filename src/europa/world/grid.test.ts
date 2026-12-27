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

test('Meer ist Wasser, begehbar, aber kein Land; außerhalb der Karte ist gesperrt', () => {
  // Mitten im Atlantik (lon -10, lat 45)
  const sea = grid.lonLatToWorld(-10, 45);
  assert.equal(grid.landAt(sea.x, sea.z), false);
  assert.equal(grid.isLandAt(sea.x, sea.z), true, 'Wasser muss begehbar sein');
  assert.ok(Math.abs(grid.heightAt(sea.x, sea.z) - WATER_LEVEL) < 1e-4, 'Wasser liegt auf Wasserhöhe');
  assert.equal(grid.countryAt(sea.x, sea.z), null);

  const bern = grid.lonLatToWorld(7.45, 46.95);
  assert.equal(grid.countryAt(bern.x, bern.z)?.code, 'W');
  assert.equal(grid.landAt(bern.x, bern.z), true);
  assert.ok(grid.heightAt(bern.x, bern.z) > WATER_LEVEL + 0.3, 'Alpenland liegt über dem Wasser');
  assert.ok(grid.heightAt(bern.x, bern.z) > grid.heightAt(11.63, 52.13), 'Berge sind höher als das Flachland');
  assert.ok(grid.countries.W!.height > countryHeight(grid, 'G'));

  assert.equal(grid.isLandAt(999, 0), false);
  assert.equal(grid.inBounds(999, 0), false);
});

test('Großbritannien, Irland und Inseln liegen an der richtigen Stelle und sind Land', () => {
  for (const [name, lon, lat] of [
    ['London', -0.13, 51.51],
    ['Edinburgh', -3.19, 55.95],
    ['Belfast', -5.93, 54.6],
    ['Dublin', -6.26, 53.35],
    ['Rom', 12.5, 41.9],
    ['Athen', 23.73, 37.98],
  ] as const) {
    const p = grid.lonLatToWorld(lon, lat);
    assert.equal(grid.landAt(p.x, p.z), true, `${name} muss auf Land liegen`);
    assert.ok(grid.heightAt(p.x, p.z) > WATER_LEVEL, `${name} liegt über dem Wasser`);
  }
  // Die Irische See trennt Irland und Großbritannien.
  const irishSea = grid.lonLatToWorld(-5.5, 53.5);
  assert.equal(grid.landAt(irishSea.x, irishSea.z), false, 'Zwischen Irland und Britannien liegt Wasser');
  // Über das Wasser kommt man trotzdem from Dublin nach London.
  const dublin = grid.lonLatToWorld(-6.26, 53.35);
  const london = grid.lonLatToWorld(-0.13, 51.51);
  const steps = 80;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = dublin.x + (london.x - dublin.x) * t;
    const z = dublin.z + (london.z - dublin.z) * t;
    assert.equal(grid.isLandAt(x, z), true, 'Weg über das Wasser muss begehbar sein');
  }
});

test('Gelände hat Höhen, Unterzellen und Küstensand', () => {
  grid.setResolution(3);
  assert.equal(grid.subCols, GRID_COLS * 3);
  assert.ok(grid.subRows === GRID_ROWS * 3);
  // In den Alpen gibt es hohe Felsen oder Schnee.
  let maxHeight = 0;
  let hasBeach = false;
  for (let sr = 0; sr < grid.subRows; sr += 1) {
    for (let sc = 0; sc < grid.subCols; sc += 1) {
      if (!grid.subCodeAt(sc, sr)) continue;
      maxHeight = Math.max(maxHeight, grid.subHeightAt(sc, sr));
      if (grid.subBiomeAt(sc, sr) === 3) hasBeach = true;
    }
  }
  assert.ok(maxHeight > 2.5, 'es gibt Berge');
  assert.ok(hasBeach, 'es gibt Sandstrände an der Küste');
  grid.setResolution(2);
});

test('Startpunkt Magdeburg: Ortsinfo nennt Deutschland und die Stadt', () => {
  const p = grid.colRowToWorld(23, 17);
  const region = grid.regionAt(p.x, p.z);
  assert.equal(region.countryName, 'Deutschland');
  assert.equal(region.cityName, 'Magdeburg');
});
