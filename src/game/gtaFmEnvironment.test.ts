import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  GTA_BLOCK_BOUNDS,
  GTA_BUILDINGS,
  GTA_DRIFT_YARD,
  GTA_PARKING_BAYS,
  GTA_ROAD_HALF_WIDTH,
  GTA_ROAD_X,
  GTA_ROAD_Z,
  GTA_SPEEDWAY,
  getGtaParkingBayRect,
} from '../data/gtaFm';
import {
  GTA_BUILDING_MODEL_FILES,
  GTA_ENV_PROP_MODEL_FILES,
  GTA_HDRI_FILE,
  GTA_MODEL_BASE,
  GTA_PBR_TEXTURE_DIR,
  GTA_PBR_TEXTURE_SETS,
  GTA_SCENERY_BUILDING_FILES,
} from '../data/gtaFmAssets';
import {
  GTA_ENV_BOLLARDS,
  GTA_ENV_BUILDINGS,
  GTA_ENV_GREENERY,
  GTA_ENV_GROUND_PATCHES,
  GTA_ENV_LAMPS,
  GTA_ENV_PROPS,
  GTA_ENV_TIRE_STACKS,
} from '../data/gtaFmEnvironment';

const publicDir = path.join(process.cwd(), 'public');
const assetPath = (url: string) => path.join(publicDir, url.replace(/^\//, ''));
const exists = (url: string) => fs.existsSync(assetPath(url));
const sizeOf = (url: string) => fs.statSync(assetPath(url)).size;

test('jedes Stadt-Gebäude hat ein lokales GLB-Modell', () => {
  for (const building of GTA_BUILDINGS) {
    const file = GTA_BUILDING_MODEL_FILES[building.id];
    assert.ok(file, `kein GLB-Mapping für ${building.id}`);
    assert.ok(exists(`${GTA_MODEL_BASE}/${file}`), `GLB fehlt: ${file}`);
  }
});

test('alle Umgebungs-GLBs und Kulissen-Gebäude liegen lokal im Repo', () => {
  for (const file of [...Object.values(GTA_BUILDING_MODEL_FILES), ...GTA_SCENERY_BUILDING_FILES]) {
    assert.ok(exists(`${GTA_MODEL_BASE}/${file}`), `Gebäude-GLB fehlt: ${file}`);
  }
  for (const [key, file] of Object.entries(GTA_ENV_PROP_MODEL_FILES)) {
    assert.ok(exists(`${GTA_MODEL_BASE}/${file}`), `Umgebungs-GLB fehlt (${key}): ${file}`);
  }
  for (const gb of GTA_ENV_BUILDINGS) {
    assert.ok(GTA_SCENERY_BUILDING_FILES.includes(gb.model), `Kulissen-Modell nicht gelistet: ${gb.model}`);
  }
  for (const placement of [...GTA_ENV_LAMPS, ...GTA_ENV_GREENERY]) {
    assert.ok(GTA_ENV_PROP_MODEL_FILES[placement.model], `unbekanntes Prop-Modell: ${placement.model}`);
  }
  for (const placement of GTA_ENV_PROPS) {
    if (placement.model === 'bollard') continue;
    assert.ok(GTA_ENV_PROP_MODEL_FILES[placement.model], `unbekanntes Prop-Modell: ${placement.model}`);
  }
});

test('PBR-Texturen und HDRI sind vollständig, lokal und klein genug', () => {
  let total = 0;
  for (const set of GTA_PBR_TEXTURE_SETS) {
    for (const suffix of ['color', 'normal', 'rough']) {
      const url = `${GTA_PBR_TEXTURE_DIR}/${set}_${suffix}.webp`;
      assert.ok(exists(url), `PBR-Textur fehlt: ${url}`);
      const size = sizeOf(url);
      assert.ok(size > 1000, `PBR-Textur zu klein/leer: ${url}`);
      total += size;
    }
  }
  assert.ok(total < 3 * 1024 * 1024, `PBR-Texturen zu groß: ${(total / 1024 / 1024).toFixed(2)} MB`);
  assert.ok(exists(GTA_HDRI_FILE), `HDRI fehlt: ${GTA_HDRI_FILE}`);
  assert.ok(sizeOf(GTA_HDRI_FILE) < 2 * 1024 * 1024, 'HDRI zu groß');
});

test('Kulissen-Gebäude liegen außerhalb der Stadt- und Fahrgrenzen', () => {
  for (const gb of GTA_ENV_BUILDINGS) {
    const insideCity =
      gb.x + gb.width / 2 > GTA_BLOCK_BOUNDS.minX &&
      gb.x - gb.width / 2 < GTA_BLOCK_BOUNDS.maxX &&
      gb.z + gb.depth / 2 > GTA_BLOCK_BOUNDS.minZ &&
      gb.z - gb.depth / 2 < GTA_BLOCK_BOUNDS.maxZ;
    assert.equal(insideCity, false, `Kulissen-Gebäude ${gb.id} ragt in die Stadt`);
  }
});

test('Umgebungs-Props stehen nicht auf Fahrspuren, Speedway, Drift-Gelände oder Parkbuchten', () => {
  const inRect = (x: number, z: number, r: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
    x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
  const onRoad = (x: number, z: number): boolean => {
    for (const rz of GTA_ROAD_Z) {
      if (Math.abs(z - rz) < GTA_ROAD_HALF_WIDTH - 0.3) return true;
    }
    for (const rx of GTA_ROAD_X) {
      if (Math.abs(x - rx) < GTA_ROAD_HALF_WIDTH - 0.3 && z <= 132) return true;
    }
    return false;
  };
  const onSpeedwayLanes = (x: number, z: number): boolean =>
    inRect(x, z, GTA_SPEEDWAY.outer) && !inRect(x, z, GTA_SPEEDWAY.inner);
  const onDrift = (x: number, z: number): boolean => inRect(x, z, GTA_DRIFT_YARD);
  const onParkingBay = (x: number, z: number): boolean =>
    GTA_PARKING_BAYS.some((bay) => inRect(x, z, getGtaParkingBayRect(bay)));

  const check = (label: string, x: number, z: number) => {
    assert.equal(onRoad(x, z), false, `${label} (${x}, ${z}) steht auf einer Straße`);
    assert.equal(onSpeedwayLanes(x, z), false, `${label} (${x}, ${z}) steht auf der Rennbahn`);
    assert.equal(onDrift(x, z), false, `${label} (${x}, ${z}) steht im Drift-Gelände`);
    assert.equal(onParkingBay(x, z), false, `${label} (${x}, ${z}) steht in einer Parkbucht`);
  };
  for (const p of [...GTA_ENV_PROPS, ...GTA_ENV_LAMPS, ...GTA_ENV_GREENERY]) check(p.id, p.x, p.z);
  for (const t of GTA_ENV_TIRE_STACKS) check('Reifenstapel', t.x, t.z);
  for (const b of GTA_ENV_BOLLARDS) check('Poller', b.x, b.z);
});

test('Boden-Patches sind Grün-/Betonflächen innerhalb der Karte', () => {
  const ids = new Set<string>();
  for (const patch of GTA_ENV_GROUND_PATCHES) {
    assert.equal(ids.has(patch.id), false, `doppelte Patch-ID: ${patch.id}`);
    ids.add(patch.id);
    assert.ok(patch.maxX > patch.minX && patch.maxZ > patch.minZ, `ungültiger Patch: ${patch.id}`);
    assert.ok(patch.minX >= GTA_BLOCK_BOUNDS.minX - 0.5, `Patch ${patch.id} links außerhalb`);
    assert.ok(patch.maxX <= GTA_BLOCK_BOUNDS.maxX + 0.5, `Patch ${patch.id} rechts außerhalb`);
    assert.ok(patch.minZ >= GTA_BLOCK_BOUNDS.minZ, `Patch ${patch.id} nördlich außerhalb`);
    assert.ok(patch.maxZ <= GTA_BLOCK_BOUNDS.maxZ + 1, `Patch ${patch.id} südlich außerhalb`);
  }
});
