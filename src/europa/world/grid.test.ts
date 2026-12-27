import assert from 'node:assert/strict';
import test from 'node:test';
import { CELL_SIZE, GRID_COLS, GRID_ROWS, PLAYER_STEP_HEIGHT, SPAWN_COL, SPAWN_ROW, WATER_LEVEL } from '../shared/constants.ts';
import { CITIES, COUNTRIES, EUROPE_ROWS, SEA } from './europeGrid.ts';
import { createEuropeGrid, countryHeight } from './grid.ts';
import { QUALITY_ORDER, QUALITY_SETTINGS } from './quality.ts';
import { borderBandRadius } from './terrainField.ts';

const grid = createEuropeGrid();

test('Raster hat 36 Zeilen mit je GRID_COLS Zeichen und nur bekannte Codes', () => {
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
    ['Manchester', -2.24, 53.48],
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

test('Gelände hat sanfte Höhen, Unterzellen und Küstensand', () => {
  grid.setResolution(3);
  assert.equal(grid.subCols, GRID_COLS * 3);
  assert.ok(grid.subRows === GRID_ROWS * 3);
  let maxHeight = 0;
  let hasBeach = false;
  let rockCells = 0;
  let landCells = 0;
  for (let sr = 0; sr < grid.subRows; sr += 1) {
    for (let sc = 0; sc < grid.subCols; sc += 1) {
      if (!grid.subCodeAt(sc, sr)) continue;
      landCells += 1;
      maxHeight = Math.max(maxHeight, grid.subHeightAt(sc, sr));
      if (grid.subBiomeAt(sc, sr) === 3) hasBeach = true;
      if (grid.subBiomeAt(sc, sr) === 4 || grid.subBiomeAt(sc, sr) === 5) rockCells += 1;
    }
  }
  // Berge sind niedriger und begehbar, nicht mehr die hohen Felswände von v0.6.
  assert.ok(maxHeight > 1.0, 'es gibt Berge in echten Gebirgen');
  assert.ok(maxHeight < 2.0, `Berge bleiben niedrig (max ${maxHeight.toFixed(2)})`);
  assert.ok(hasBeach, 'es gibt Sandstrände an der Küste');
  // Fels und Schnee gibt es nur in echten Gebirgen, nicht auf dem halben Land.
  assert.ok(rockCells > 0, 'in den Alpen gibt es Fels');
  assert.ok(rockCells < landCells * 0.2, 'Fels bleibt auf echte Gebirge beschränkt');
  grid.setResolution(2);
});

test('Gelände ist begehbar: keine Steilhänge zwischen benachbarten Blöcken', () => {
  for (const level of QUALITY_ORDER) {
    grid.setResolution(QUALITY_SETTINGS[level].resolution);
    let maxStep = 0;
    for (let sr = 0; sr < grid.subRows; sr += 1) {
      for (let sc = 0; sc < grid.subCols; sc += 1) {
        if (!grid.subCodeAt(sc, sr)) continue;
        const h = grid.subHeightAt(sc, sr);
        for (const [dc, dr] of [[1, 0], [0, 1]] as const) {
          if (!grid.subCodeAt(sc + dc, sr + dr)) continue;
          maxStep = Math.max(maxStep, Math.abs(h - grid.subHeightAt(sc + dc, sr + dr)));
        }
      }
    }
    assert.ok(maxStep < PLAYER_STEP_HEIGHT, `${level}: Stufe ${maxStep.toFixed(2)} ist zu steil`);
  }
  grid.setResolution(2);
});

test('Küste ist flach: Strand liegt knapp über dem Wasser, kein Klotz am Meer', () => {
  grid.setResolution(3);
  let checked = 0;
  for (let sr = 0; sr < grid.subRows; sr += 1) {
    for (let sc = 0; sc < grid.subCols; sc += 1) {
      if (!grid.subCodeAt(sc, sr)) continue;
      const beach = grid.subBiomeAt(sc, sr) === 3;
      if (!beach) continue;
      const h = grid.subHeightAt(sc, sr);
      assert.ok(h > WATER_LEVEL && h < WATER_LEVEL + 0.35, `Strandhöhe ${h.toFixed(2)} zu hoch`);
      checked += 1;
    }
  }
  assert.ok(checked > 50, 'es gibt viele Strandzellen');
  grid.setResolution(2);
});

test('Island ist ein eigenes Land mit Reykjavík und über Wasser erreichbar', () => {
  const iceland = grid.countries['i'];
  assert.ok(iceland, 'Island fehlt in der Länderliste');
  assert.equal(iceland!.name, 'Island');
  const reykjavik = CITIES.find((c) => c.name === 'Reykjavík');
  assert.ok(reykjavik, 'Reykjavík fehlt');
  assert.equal(reykjavik!.country, 'i');
  assert.equal(reykjavik!.kind, 'capital');
  const rv = grid.lonLatToWorld(reykjavik!.lon, reykjavik!.lat);
  assert.equal(grid.countryAt(rv.x, rv.z)?.code, 'i', 'Reykjavík liegt in Island');
  assert.equal(grid.landAt(rv.x, rv.z), true);
  // Island ist eine Insel: rundherum Wasser, kein direkter Landkontakt.
  let islandCells = 0;
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      if (grid.cellAt(col, row).code !== 'i') continue;
      islandCells += 1;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const other = grid.cellAt(col + dc, row + dr).code;
        assert.ok(other === null || other === 'i', `Island berührt ${other} bei ${col},${row}`);
      }
    }
  }
  assert.ok(islandCells >= 8, 'Island hat genug Fläche');
  // Der Weg von Deutschland nach Island führt nur über begehbares Wasser und Land.
  const start = grid.colRowToWorld(SPAWN_COL, SPAWN_ROW);
  for (let i = 0; i <= 200; i += 1) {
    const t = i / 200;
    const x = start.x + (rv.x - start.x) * t;
    const z = start.z + (rv.z - start.z) * t;
    assert.equal(grid.isLandAt(x, z), true, 'Weg nach Island ist begehbar');
  }
});

test('Großbritannien liegt weiter vom Festland weg, Ärmelkanal ist breit', () => {
  const cellsOf = (code: string) => {
    const out: Array<{ col: number; row: number }> = [];
    for (let row = 0; row < grid.rows; row += 1) {
      for (let col = 0; col < grid.cols; col += 1) {
        if (grid.cellAt(col, row).code === code) out.push({ col, row });
      }
    }
    return out;
  };
  const mainland = new Set(cellsOf('F').map((p) => `${p.col},${p.row}`));
  const britain = cellsOf('K');
  assert.ok(britain.length > 10, 'Großbritannien hat Fläche');
  // Keine britische Zelle ist direkt (auch diagonal) ein Nachbar von Frankreich.
  for (const p of britain) {
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        assert.equal(mainland.has(`${p.col + dc},${p.row + dr}`), false, `Großbritannien klebt an Frankreich bei ${p.col},${p.row}`);
      }
    }
  }
  // Zwischen England und Frankreich liegt mindestens eine Zelle Wasser.
  const london = grid.lonLatToWorld(-0.13, 51.51);
  const paris = grid.lonLatToWorld(2.35, 48.86);
  assert.equal(grid.countryAt(london.x, london.z)?.code, 'K');
  assert.equal(grid.countryAt(paris.x, paris.z)?.code, 'F');
  const channel = grid.lonLatToWorld(1.0, 50.3);
  assert.equal(grid.landAt(channel.x, channel.z), false, 'Im Ärmelkanal liegt Wasser');
});

test('Grenzlinie ist auf jeder Grafikstufe mindestens 2 Blöcke breit', () => {
  for (const level of QUALITY_ORDER) {
    const { resolution } = QUALITY_SETTINGS[level];
    const subSize = CELL_SIZE / resolution;
    const radius = borderBandRadius(subSize);
    const blocksAcross = radius * 2;
    const worldWidth = blocksAcross * subSize;
    assert.ok(blocksAcross >= 2, `${level}: Grenze nur ${blocksAcross} Blöcke breit`);
    assert.ok(worldWidth >= 1, `${level}: Grenze nur ${worldWidth.toFixed(2)} Welteinheiten breit`);
  }
});

test('Startpunkt Magdeburg: Ortsinfo nennt Deutschland und die Stadt', () => {
  const p = grid.colRowToWorld(SPAWN_COL, SPAWN_ROW);
  const region = grid.regionAt(p.x, p.z);
  assert.equal(region.countryName, 'Deutschland');
  assert.equal(region.cityName, 'Magdeburg');
});
