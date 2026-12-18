import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { MODEL_FILES, type ModelTemplate } from './assets.ts';
import { applyBuildingLods, applyTemplateLods, lodKeyFor } from './assetLods.ts';
import {
  BUILDING_ASSET_PREFIX,
  PROCEDURAL_BUILDING_KEYS,
  REAL_BUILDING_MODELS,
  buildingAssetKeyFor,
  buildingLodAssetKey,
  realBuildingAssetKey,
  realBuildingModelFiles,
} from './buildingModels.ts';
import { getBlockPlansInChunk } from './cityPlan.ts';

const ASSET_ROOT = path.resolve(process.cwd(), 'public/assets/webgta');

function glbInfo(file: string): { bytes: number; triangles: number; images: number } {
  const data = fs.readFileSync(file);
  assert.equal(data.toString('ascii', 0, 4), 'glTF', `${file} ist kein GLB`);
  const jsonLength = data.readUInt32LE(12);
  // Streng wie der GLTFLoader parsen (nur Leerzeichen-Padding erlaubt, keine Nullbytes).
  const json = JSON.parse(data.toString('utf8', 20, 20 + jsonLength));
  let triangles = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const accessor = json.accessors[prim.indices ?? prim.attributes.POSITION];
      triangles += Math.floor(accessor.count / 3);
    }
  }
  return { bytes: data.length, triangles, images: (json.images ?? []).length };
}

test('Gebäude-Modelle: jeder Stadtplan-Typ hat eine Zuordnung oder ist als prozedural dokumentiert', () => {
  const keys = new Set<string>();
  for (let cx = 0; cx < 10; cx += 1) {
    for (let cz = 0; cz < 10; cz += 1) {
      for (const plan of getBlockPlansInChunk(cx, cz)) {
        for (const building of plan.buildings) keys.add(building.key);
      }
    }
  }
  assert.ok(keys.size >= 20, `zu wenige Gebäudetypen im Plan: ${keys.size}`);
  const unmapped: string[] = [];
  for (const key of keys) {
    if (realBuildingAssetKey(key)) continue;
    assert.ok(PROCEDURAL_BUILDING_KEYS.includes(key), `Gebäudetyp ${key} hat weder Modell noch dokumentierten Fallback`);
    unmapped.push(key);
  }
  // Nur die bewusst prozeduralen Sonderbauten (Schornstein, Tank) bleiben ohne Modell.
  assert.deepEqual(unmapped.sort(), [...PROCEDURAL_BUILDING_KEYS].sort());
  // Die vier Distrikte nutzen unterschiedliche Modellgruppen.
  assert.ok(REAL_BUILDING_MODELS['skyscraper-a'] && REAL_BUILDING_MODELS['house-a'] && REAL_BUILDING_MODELS['house-k']);
  assert.ok(REAL_BUILDING_MODELS['industrial-a'] && REAL_BUILDING_MODELS['commercial-g'] && REAL_BUILDING_MODELS['water-tower']);
});

test('Gebäude-Modelle: Dateien liegen im Asset-Ordner, sind gültige GLBs und im Größenbudget', () => {
  const entries = Object.entries(REAL_BUILDING_MODELS);
  assert.ok(entries.length >= 25, `zu wenige echte Gebäude-Modelle: ${entries.length}`);
  let totalBytes = 0;
  for (const [key, info] of entries) {
    const file = path.join(ASSET_ROOT, 'buildings', `${key}.glb`);
    assert.ok(fs.existsSync(file), `Modelldatei für ${key} fehlt: ${info.file}`);
    assert.equal(info.file, `buildings/${key}.glb`);
    assert.ok(info.sourceUrl.startsWith('https://mint.gg/free-3d-models/'), `Quell-URL für ${key}`);
    const infoGlb = glbInfo(file);
    assert.ok(infoGlb.triangles > 5000 && infoGlb.triangles < 40000, `${key}: unerwartete Dreieckszahl ${infoGlb.triangles}`);
    assert.equal(infoGlb.images, 3, `${key}: Diffuse/ORM/Normal-Texturen erwartet`);
    assert.ok(infoGlb.bytes < 2 * 1024 * 1024, `${key}: Datei zu groß (${(infoGlb.bytes / 1048576).toFixed(2)} MB)`);
    totalBytes += infoGlb.bytes;
  }
  // Rekomprimierte Modelle: zusammen unter 50 MB (Rohdownload waren ~72 MB).
  assert.ok(totalBytes < 50 * 1024 * 1024, `Gebäude-Modelle zu groß: ${(totalBytes / 1048576).toFixed(1)} MB`);
  // Keine ungenutzten Dateien im buildings-Ordner.
  const files = fs.readdirSync(path.join(ASSET_ROOT, 'buildings')).filter((f) => f.endsWith('.glb'));
  assert.equal(files.length, entries.length);
});

test('Gebäude-Modelle: AssetLibrary-Einträge und LOD-Schlüssel passen zusammen', () => {
  const files = realBuildingModelFiles();
  for (const key of Object.keys(REAL_BUILDING_MODELS)) {
    const assetKey = `${BUILDING_ASSET_PREFIX}${key}`;
    assert.equal(realBuildingAssetKey(key), assetKey);
    assert.ok(MODEL_FILES[assetKey], `MODEL_FILES fehlt ${assetKey}`);
    assert.equal(MODEL_FILES[assetKey]!.category, 'building');
    assert.equal(MODEL_FILES[assetKey]!.real, true);
    assert.deepEqual(files[assetKey], MODEL_FILES[assetKey]);
  }
  assert.equal(realBuildingAssetKey('chimney'), null);
  assert.equal(realBuildingAssetKey('tank'), null);
  // Volle Modelle und ihre Fern-LOD-Schlüssel (`bld-…` → `bld-…-lod`).
  assert.equal(lodKeyFor('bld-house-a'), 'bld-house-a-lod');
  assert.equal(lodKeyFor('bld-house-a-lod'), null);
  assert.equal(buildingLodAssetKey('bld-house-a'), 'bld-house-a-lod');
  assert.equal(buildingLodAssetKey('bld-house-a-lod'), null);
  assert.equal(buildingLodAssetKey('real-tree'), null);
  assert.equal(buildingAssetKeyFor('house-a', (k) => k === 'bld-house-a'), 'bld-house-a');
  assert.equal(buildingAssetKeyFor('house-a', () => false), null);
  assert.equal(buildingAssetKeyFor('chimney', () => true), null);
  // Schwere Modelle werden für Fern-Chunks nur über die LOD gezeichnet (12 statt ~19.000 Dreiecke).
  for (const key of Object.keys(REAL_BUILDING_MODELS)) {
    assert.ok(lodKeyFor(`bld-${key}`), `LOD-Schlüssel fehlt für ${key}`);
  }
});

test('Gebäude-LOD: leichte Kasten-Vorlage mit Durchschnittsfarbe statt 19k-Dreiecke-Fassade', () => {
  const geometry = new THREE.BoxGeometry(1.2, 1, 0.8);
  geometry.translate(0, 0.5, 0);
  const source: ModelTemplate = {
    key: 'bld-testhaus',
    category: 'building',
    parts: [{ geometry, material: new THREE.MeshStandardMaterial({ color: 0xffffff }) }],
    aspectX: 1.2,
    aspectZ: 0.8,
    triangles: 12,
    avgColor: 0x9a6b55,
  };
  const templates = new Map<string, ModelTemplate>([['bld-testhaus', source]]);
  applyBuildingLods(templates);
  const lod = templates.get('bld-testhaus-lod');
  assert.ok(lod, 'LOD-Vorlage fehlt');
  assert.equal(lod!.category, 'building');
  assert.equal(lod!.parts.length, 1);
  const lodGeometry = lod!.parts[0]!.geometry as THREE.BufferGeometry;
  lodGeometry.computeBoundingBox();
  const box = lodGeometry.boundingBox!;
  assert.ok(Math.abs(box.min.y - 0) < 1e-5 && Math.abs(box.max.y - 1) < 1e-5, 'LOD steht auf y=0 und ist 1 hoch');
  assert.ok(Math.abs(box.max.x - box.min.x - 1.2) < 1e-5, 'LOD übernimmt die Breite der Vorlage');
  assert.ok(Math.abs(box.max.z - box.min.z - 0.8) < 1e-5, 'LOD übernimmt die Tiefe der Vorlage');
  assert.ok(lod!.triangles <= 12, `LOD hat ${lod!.triangles} Dreiecke`);
  const material = lod!.parts[0]!.material as THREE.MeshStandardMaterial;
  assert.equal(material.color.getHex(), 0x9a6b55);
  // Keine Endlos-LODs und keine LODs für andere Kategorien.
  applyBuildingLods(templates);
  assert.equal(templates.size, 2);
  const treeMap = new Map<string, ModelTemplate>([
    ['real-tree', { ...source, key: 'real-tree', category: 'nature' }],
  ]);
  applyTemplateLods(treeMap);
  assert.equal(treeMap.has('real-tree-lod'), false);
});
