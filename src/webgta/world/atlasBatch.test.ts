import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildAtlasQuads, pixelRectToUv, type AtlasQuad } from './atlasBatch';
import { applyTemplateLods } from './assetLods';
import type { ModelTemplate } from './assets';

test('Atlas-UV: Pixel-Rechteck wird mit Y-Flip in 0..1 umgerechnet', () => {
  const uv = pixelRectToUv(256, 128, 256, 128, 1024, 512);
  assert.deepEqual(uv, [0.25, 0.5, 0.5, 0.75]);
  const full = pixelRectToUv(0, 0, 1024, 512, 1024, 512);
  assert.deepEqual(full, [0, 0, 1, 1]);
});

test('Atlas-Quads: bündelt mehrere Quads in eine Geometrie mit UV, Normale und Farbe', () => {
  const uvA = pixelRectToUv(0, 0, 512, 256, 2048, 1024);
  const uvB = pixelRectToUv(512, 0, 512, 256, 2048, 1024);
  const quads: AtlasQuad[] = [
    { x: 0, y: 2, z: 0, yaw: 0, w: 4, h: 2, uv: uvA },
    { x: 10, y: 2, z: 5, yaw: Math.PI / 2, w: 4, h: 2, uv: uvB, color: [0.2, 0.4, 0.6] },
  ];
  const geo = buildAtlasQuads(quads);
  assert.ok(geo);
  assert.equal(geo!.getAttribute('position').count, 12);
  assert.equal(geo!.getIndex(), null, 'nicht-indiziert für mergeGeometries');
  assert.equal(geo!.getAttribute('uv').count, 12);
  const colors = geo!.getAttribute('color');
  assert.equal(colors.count, 12);
  assert.equal(colors.getX(0), 1);
  assert.ok(Math.abs(colors.getX(6) - 0.2) < 1e-6);
  assert.ok(Math.abs(colors.getY(6) - 0.4) < 1e-6);
  assert.ok(Math.abs(colors.getZ(6) - 0.6) < 1e-6);

  // Bounding-Box umfasst beide Quads (zweites um 90° gedreht: Breite 4 m in Z).
  geo!.computeBoundingBox();
  const box = geo!.boundingBox!;
  assert.ok(box.min.x <= -2 && box.max.x >= 10);
  assert.ok(box.min.z <= 3 && box.max.z >= 7);
  assert.ok(box.min.y <= 1 && box.max.y >= 3);

  // Normale des gedrehten Quads zeigt nach +X.
  const n = geo!.getAttribute('normal');
  const base = 6;
  assert.ok(Math.abs(n.getX(base) - 1) < 1e-6);
  assert.ok(Math.abs(n.getZ(base)) < 1e-6);

  // UV des ersten Quads entspricht der Atlasspalte.
  const uvs = geo!.getAttribute('uv');
  assert.ok(Math.abs(uvs.getX(0) - uvA[0]) < 1e-6);
  assert.ok(Math.abs(uvs.getX(6) - uvB[0]) < 1e-6);
  geo!.dispose();
  assert.equal(buildAtlasQuads([]), null);
});

test('Baum-LOD: Stamm und Krone werden zu einem Part mit Vertex-Farben verschmolzen', () => {
  const templates = new Map<string, ModelTemplate>();
  applyTemplateLods(templates);
  const tree = templates.get('tree-lod');
  assert.ok(tree);
  assert.equal(tree!.parts.length, 1, 'ein Draw Call je Baum-LOD');
  const geo = tree!.parts[0]!.geometry;
  assert.ok(geo.getAttribute('color'), 'Vertex-Farben für Stamm/Krone');
  assert.ok(geo.getAttribute('position').count > 0);
  const material = tree!.parts[0]!.material as THREE.MeshStandardMaterial;
  assert.equal(material.vertexColors, true);
  // Bush- und Fels-LOD bleiben einfarbig in einem Part.
  assert.equal(templates.get('bush-lod')!.parts.length, 1);
  assert.equal(templates.get('rock-lod')!.parts.length, 1);
});
