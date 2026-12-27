import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  CAMERA_DISTANCE,
  CAMERA_START_PITCH,
  CAMERA_TARGET_HEIGHT,
  SPAWN_COL,
  SPAWN_ROW,
} from '../shared/constants.ts';
import { createEuropeGrid, type EuropeGrid } from './grid.ts';
import { CITIES, COUNTRIES } from './europeGrid.ts';
import {
  buildLabelSpecs,
  computeLabelLayout,
  isCompactViewport,
  labelFontPx,
  pickCountryLabelAnchor,
  type LayoutObstacle,
  type LayoutPlacement,
  type ProjectedPoint,
} from './labelLayout.ts';

const grid = createEuropeGrid();

/** Grobe, eher breite Textbreite für Tests ohne Canvas. */
function approximateWidth(text: string, fontPx: number): number {
  let width = 0;
  for (const ch of text) {
    if (ch === ' ') width += 0.32 * fontPx;
    else if ('ilííI.,'.includes(ch)) width += 0.3 * fontPx;
    else if ('MW'.includes(ch)) width += 0.9 * fontPx;
    else if (ch === ch.toUpperCase() && ch !== ch.toLowerCase()) width += 0.68 * fontPx;
    else width += 0.58 * fontPx;
  }
  return width * 1.08;
}

interface SpawnView {
  grid: EuropeGrid;
  spawn: { x: number; z: number };
  spawnHeight: number;
  camera: THREE.PerspectiveCamera;
}

function createSpawnView(
  width: number,
  height: number,
  yaw = 0,
  pitch = CAMERA_START_PITCH,
  target?: { x: number; z: number },
): SpawnView {
  const spawn = target ?? grid.colRowToWorld(SPAWN_COL, SPAWN_ROW);
  const spawnHeight = grid.heightAt(spawn.x, spawn.z);
  const targetY = spawnHeight + CAMERA_TARGET_HEIGHT;
  const cosPitch = Math.cos(pitch);
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 420);
  camera.position.set(
    spawn.x + Math.sin(yaw) * cosPitch * CAMERA_DISTANCE,
    targetY + Math.sin(pitch) * CAMERA_DISTANCE,
    spawn.z + Math.cos(yaw) * cosPitch * CAMERA_DISTANCE,
  );
  camera.lookAt(spawn.x, targetY, spawn.z);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return { grid, spawn, spawnHeight, camera };
}

function projectWith(view: SpawnView, width: number, height: number) {
  const vec = new THREE.Vector3();
  return (position: { x: number; y: number; z: number }): ProjectedPoint => {
    vec.set(position.x, position.y, position.z).applyMatrix4(view.camera.matrixWorldInverse);
    const depth = -vec.z;
    if (depth <= 0.1) return { x: 0, y: 0, depth };
    vec.applyMatrix4(view.camera.projectionMatrix);
    return { x: ((vec.x + 1) / 2) * width, y: ((1 - vec.y) / 2) * height, depth };
  };
}

function layoutAt(width: number, height: number, yaw = 0, target?: { x: number; z: number }) {
  const view = createSpawnView(width, height, yaw, CAMERA_START_PITCH, target);
  const specs = buildLabelSpecs(grid, approximateWidth, grid.colRowToWorld(SPAWN_COL, SPAWN_ROW));
  const project = projectWith(view, width, height);
  const avatar = project({ x: view.spawn.x, y: view.spawnHeight + 1, z: view.spawn.z });
  const compact = isCompactViewport(width, height);
  const avatarObstacle: LayoutObstacle = {
    x: avatar.x,
    y: avatar.y,
    halfWidth: compact ? 20 : 28,
    halfHeight: compact ? 42 : 58,
  };
  const placements = computeLabelLayout(specs, { width, height }, project, [avatarObstacle]);
  return { view, specs, project, avatar, avatarObstacle, placements };
}

function visibleOf(placements: Map<string, LayoutPlacement>): LayoutPlacement[] {
  return [...placements.values()].filter((p) => p.visible);
}

function assertInsideAndSeparate(placements: Map<string, LayoutPlacement>, width: number, height: number, label: string) {
  const visible = visibleOf(placements);
  for (const p of visible) {
    assert.ok(p.cx - p.width / 2 >= 0, `${label}: ${p.id} läuft links über`);
    assert.ok(p.cx + p.width / 2 <= width, `${label}: ${p.id} läuft rechts über`);
    assert.ok(p.cy - p.height / 2 >= 0, `${label}: ${p.id} läuft oben über`);
    assert.ok(p.cy + p.height / 2 <= height, `${label}: ${p.id} läuft unten über`);
  }
  for (let i = 0; i < visible.length; i += 1) {
    for (let j = i + 1; j < visible.length; j += 1) {
      const a = visible[i]!;
      const b = visible[j]!;
      const apartX = Math.abs(a.cx - b.cx) >= (a.width + b.width) / 2 - 0.01;
      const apartY = Math.abs(a.cy - b.cy) >= (a.height + b.height) / 2 - 0.01;
      assert.ok(apartX || apartY, `${label}: ${a.id} überlappt ${b.id}`);
    }
  }
}

function overlapsRect(p: LayoutPlacement, rect: LayoutObstacle): boolean {
  return (
    Math.abs(p.cx - rect.x) < p.width / 2 + rect.halfWidth &&
    Math.abs(p.cy - rect.y) < p.height / 2 + rect.halfHeight
  );
}

test('Jedes Land bekommt einen Anker auf eigenem Land, nicht am Rand und möglichst nicht am Wasser', () => {
  const hasSeaNeighbor = (col: number, row: number): boolean => {
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dc === 0 && dr === 0) continue;
        const p = grid.colRowToWorld(col + dc, row + dr);
        if (!grid.isLandAt(p.x, p.z)) return true;
      }
    }
    return false;
  };
  for (const country of COUNTRIES) {
    const cells: Array<{ col: number; row: number }> = [];
    for (let row = 0; row < grid.rows; row += 1) {
      for (let col = 0; col < grid.cols; col += 1) {
        if (grid.cellAt(col, row).code === country.code) cells.push({ col, row });
      }
    }
    const anyLandlocked = cells.some((c) => !hasSeaNeighbor(c.col, c.row));
    const anchor = pickCountryLabelAnchor(grid, country.code);
    assert.ok(anchor, `${country.name} hat keinen Anker`);
    const { col, row } = grid.worldToColRow(anchor!.x, anchor!.z);
    assert.equal(grid.cellAt(col, row).code, country.code, `${country.name}: Anker nicht auf eigenem Land`);
    assert.ok(col >= 1 && col <= grid.cols - 2 && row >= 1 && row <= grid.rows - 2, `${country.name}: Anker am Kartenrand`);
    if (anyLandlocked) {
      assert.ok(!hasSeaNeighbor(col, row), `${country.name}: Anker klebt am Wasser`);
    }
  }
});

test('Deutschland-Anker liegt im Land und nicht auf dem Avatar am Startpunkt', () => {
  const spawn = grid.colRowToWorld(SPAWN_COL, SPAWN_ROW);
  const anchor = pickCountryLabelAnchor(grid, 'G', spawn);
  assert.ok(anchor);
  const { col, row } = grid.worldToColRow(anchor!.x, anchor!.z);
  assert.equal(grid.cellAt(col, row).code, 'G');
  const distance = Math.hypot(anchor!.x - spawn.x, anchor!.z - spawn.z);
  assert.ok(distance > 3.5, `Deutschland-Anker ist nur ${distance.toFixed(2)} vom Start weg`);
  const spawnCell = grid.worldToColRow(spawn.x, spawn.z);
  const anchorCell = grid.worldToColRow(anchor!.x, anchor!.z);
  assert.ok(anchorCell.col !== spawnCell.col || anchorCell.row !== spawnCell.row, 'Deutschland-Anker liegt auf der Startzelle');
});

test('Desktop 1440x900 am Start: keine Überlappung, alles im Bild, Deutschland nicht über dem Avatar', () => {
  const width = 1440;
  const height = 900;
  const { placements, avatarObstacle, project, view } = layoutAt(width, height);
  assertInsideAndSeparate(placements, width, height, 'Desktop');

  const deutschland = placements.get('country:G');
  assert.ok(deutschland?.visible, 'Deutschland muss am Start sichtbar sein');
  assert.ok(!overlapsRect(deutschland!, avatarObstacle), 'Deutschland liegt über dem Avatar');

  for (const p of visibleOf(placements)) {
    assert.ok(!overlapsRect(p, avatarObstacle), `${p.id} liegt über dem Avatar`);
  }

  const spawnAnchor = project({ x: view.spawn.x, y: view.spawnHeight + 1, z: view.spawn.z });
  assert.ok(Math.hypot(spawnAnchor.x - deutschland!.cx, spawnAnchor.y - deutschland!.cy) > 60);
});

test('Handy 360x640: kleiner, weniger Städte, nichts läuft seitlich über, keine Überlappung', () => {
  const desktop = layoutAt(1440, 900);
  const phone = layoutAt(360, 640);
  assertInsideAndSeparate(phone.placements, 360, 640, 'Handy');

  assert.ok(labelFontPx('country', 360) < labelFontPx('country', 1440));
  assert.ok(labelFontPx('city', 360) < labelFontPx('city', 1440));

  const phoneVisible = visibleOf(phone.placements);
  const desktopVisible = visibleOf(desktop.placements);
  assert.equal(phone.placements.get('city:Kiel')?.visible, false, 'Kiel soll am Handy ausgeblendet sein');
  const phoneCities = phoneVisible.filter((p) => p.id.startsWith('city:')).length;
  const desktopCities = desktopVisible.filter((p) => p.id.startsWith('city:')).length;
  assert.ok(phoneCities <= desktopCities, 'Am Handy dürfen nicht mehr Städte sichtbar sein als auf dem Desktop');

  const deutschland = phone.placements.get('country:G');
  assert.ok(deutschland?.visible, 'Deutschland muss auch am Handy sichtbar sein');
  assert.ok(!overlapsRect(deutschland!, phone.avatarObstacle), 'Deutschland liegt am Handy über dem Avatar');
  for (const p of phoneVisible) {
    assert.ok(!overlapsRect(p, phone.avatarObstacle), `${p.id} liegt am Handy über dem Avatar`);
    assert.ok(p.cx - p.width / 2 >= 0 && p.cx + p.width / 2 <= 360);
  }
});

test('Handy quer 640x360 und gedrehte Kamera: keine Überlappung, alles im Bild', () => {
  for (const [width, height, yaw] of [[640, 360, 0], [1440, 900, 0.7], [1440, 900, -1.1]] as const) {
    const { placements } = layoutAt(width, height, yaw);
    assertInsideAndSeparate(placements, width, height, `${width}x${height} yaw=${yaw}`);
  }
});

test('Hamburg und Kiel sowie Slowakei und Ungarn werden entzerrt oder ausgeblendet', () => {
  const { placements } = layoutAt(1440, 900);
  const hamburg = placements.get('city:Hamburg');
  const kiel = placements.get('city:Kiel');
  assert.ok(hamburg?.visible, 'Hamburg muss sichtbar sein');
  if (kiel?.visible) {
    const apart = Math.abs(hamburg!.cx - kiel.cx) >= (hamburg!.width + kiel.width) / 2 - 0.01 ||
      Math.abs(hamburg!.cy - kiel.cy) >= (hamburg!.height + kiel.height) / 2 - 0.01;
    assert.ok(apart, 'Hamburg und Kiel überlappen');
  }

  // Blick auf den Osten: Slowakei und Ungarn liegen zusammen im Blickfeld.
  const south = layoutAt(1440, 900, 0, { x: 19, z: 7 });
  const slowakei = south.placements.get('country:V');
  const ungarn = south.placements.get('country:M');
  assert.ok(slowakei?.visible && ungarn?.visible, 'Slowakei und Ungarn müssen im Südblick sichtbar sein');
  const apart = Math.abs(slowakei!.cx - ungarn.cx) >= (slowakei!.width + ungarn.width) / 2 - 0.01 ||
    Math.abs(slowakei!.cy - ungarn.cy) >= (slowakei!.height + ungarn.height) / 2 - 0.01;
  assert.ok(apart, 'Slowakei und Ungarn überlappen');
  assertInsideAndSeparate(south.placements, 1440, 900, 'Südblick');
});

test('Jede Stadt hat einen Eintrag in der Beschriftungsliste', () => {
  const specs = buildLabelSpecs(grid, approximateWidth, grid.colRowToWorld(SPAWN_COL, SPAWN_ROW));
  for (const city of CITIES) {
    assert.ok(specs.some((s) => s.id === `city:${city.name}`), `${city.name} fehlt`);
  }
});
