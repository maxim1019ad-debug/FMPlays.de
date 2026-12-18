import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ModelTemplate, TemplatePart } from './assets';

/**
 * Leistungs-LODs für die teuren Poly-Haven-Modelle.
 *
 * Die Originale sind für Einzelpräsentationen gebaut (z. B. Grasbüschel mit ~25k Dreiecken,
 * Hydrant ~25k, Absperrung ~61k). In der offenen Stadt werden sie hundertfach instanziert.
 * Hier entstehen leichte, optisch passende Ersatzvorlagen:
 *  - Gras/Blumen: gekreuzte Alpha-Karten mit der Original-Textur (6 Dreiecke statt 25k/14k)
 *  - Hydrant/Absperrung/Müllbeutel/Findling: einfache Low-Poly-Körper
 *  - Baum/Busch/Fels: günstige Fern-LODs zusätzlich zu den Originalen
 */

function triangleCount(geometry: THREE.BufferGeometry): number {
  const index = geometry.getIndex();
  const count = index ? index.count : geometry.getAttribute('position')?.count ?? 0;
  return Math.floor(count / 3);
}

function templateTriangles(template: ModelTemplate): number {
  return template.parts.reduce((sum, part) => sum + triangleCount(part.geometry), 0);
}

function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  const list = Array.isArray(material) ? material : [material];
  for (const m of list) {
    const std = m as THREE.MeshStandardMaterial;
    std.map?.dispose();
    std.normalMap?.dispose();
    std.roughnessMap?.dispose();
    std.metalnessMap?.dispose();
    std.emissiveMap?.dispose();
    std.aoMap?.dispose();
    m.dispose();
  }
}

function replaceParts(template: ModelTemplate, parts: TemplatePart[]): void {
  for (const part of template.parts) {
    part.geometry.dispose();
    disposeMaterial(part.material);
  }
  template.parts = parts;
  template.triangles = parts.reduce((sum, part) => sum + triangleCount(part.geometry), 0);
  const box = new THREE.Box3();
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
    part.geometry.computeBoundingSphere();
  }
  const size = box.getSize(new THREE.Vector3());
  template.aspectX = Math.max(0.05, size.x);
  template.aspectZ = Math.max(0.05, size.z);
}

function mergeParts(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geometries.length === 0) return null;
  if (geometries.length === 1) return geometries[0]!;
  const merged = mergeGeometries(geometries, false);
  for (const g of geometries) g.dispose();
  return merged;
}

/** Gekreuzte Alpha-Karten (3 Ebenen) mit der Original-Textur – für Gras und Blumen. */
function buildCards(source: ModelTemplate): TemplatePart[] | null {
  const sourcePart = source.parts[0];
  if (!sourcePart) return null;
  const material = (Array.isArray(sourcePart.material) ? sourcePart.material[0] : sourcePart.material) as THREE.MeshStandardMaterial;
  const cardMaterial = material.clone();
  cardMaterial.transparent = false;
  cardMaterial.alphaTest = 0.42;
  cardMaterial.depthWrite = true;
  cardMaterial.side = THREE.DoubleSide;
  cardMaterial.alphaToCoverage = false;
  cardMaterial.needsUpdate = true;

  const width = Math.max(0.35, Math.min(1.4, Math.max(source.aspectX, source.aspectZ) * 0.85));
  const half = width / 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const planes = 3;
  for (let p = 0; p < planes; p += 1) {
    const angle = (p / planes) * Math.PI;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const base = positions.length / 3;
    const corners: Array<[number, number, number, number]> = [
      [-half, 0, 0, 0],
      [half, 0, 1, 0],
      [half, 1, 1, 1],
      [-half, 1, 0, 1],
    ];
    for (const [lx, ly, u, v] of corners) {
      positions.push(lx * cos, ly, lx * sin);
      normals.push(-sin, 0.35, cos);
      uvs.push(u, v);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return [{ geometry, material: cardMaterial }];
}

function boxPart(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function mat(color: number, roughness = 0.8, metalness = 0.05, flatShading = false): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.4, flatShading });
}

function lowPolyHydrant(aspectX: number, aspectZ: number): TemplatePart[] {
  const r = Math.max(0.12, Math.min(aspectX, aspectZ) * 0.32);
  const parts: THREE.BufferGeometry[] = [];
  const cylinder = (rt: number, rb: number, h: number, y: number, seg = 8): THREE.BufferGeometry => {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    g.translate(0, y, 0);
    return g;
  };
  parts.push(cylinder(r * 1.25, r * 1.4, 0.09, 0.045));
  parts.push(cylinder(r * 0.95, r * 1.05, 0.62, 0.39));
  parts.push(cylinder(r * 1.15, r * 1.05, 0.08, 0.73));
  parts.push(cylinder(r * 0.55, r * 0.85, 0.14, 0.84));
  parts.push(cylinder(r * 0.32, r * 0.32, 0.34, 0.8, 6).rotateZ(Math.PI / 2));
  const sideGeo = cylinder(r * 0.3, r * 0.36, r * 1.5, 0, 6).rotateX(Math.PI / 2);
  parts.push(sideGeo.translate(0, 0.52, 0));
  const merged = mergeParts(parts);
  return merged ? [{ geometry: merged, material: mat(0xa6342a, 0.55, 0.35) }] : [];
}

function lowPolyBarrier(aspectX: number, aspectZ: number): TemplatePart[] {
  const width = Math.max(1.4, aspectX);
  const depth = Math.max(0.28, Math.min(0.9, aspectZ));
  const parts: THREE.BufferGeometry[] = [
    boxPart(width, 0.26, depth, 0, 0.13, 0),
    boxPart(width, 0.42, depth * 0.62, 0, 0.47, 0),
    boxPart(width, 0.32, depth * 0.4, 0, 0.84, 0),
    boxPart(width * 0.98, 0.04, depth * 0.42, 0, 1.01, 0),
  ];
  const merged = mergeParts(parts);
  return merged ? [{ geometry: merged, material: mat(0x9a9a94, 0.93, 0.02) }] : [];
}

function lowPolyTrashbag(aspectX: number, aspectZ: number): TemplatePart[] {
  const g = new THREE.IcosahedronGeometry(0.5, 1);
  g.scale(Math.max(0.5, aspectX), 0.95, Math.max(0.5, aspectZ));
  g.translate(0, 0.48, 0);
  return [{ geometry: g, material: mat(0x23272b, 0.62, 0.05, true) }];
}

function lowPolyBoulder(aspectX: number, aspectZ: number, key: string): TemplatePart[] {
  const g = new THREE.IcosahedronGeometry(0.5, 1);
  g.scale(Math.max(0.4, aspectX), 0.8, Math.max(0.4, aspectZ));
  g.translate(0, 0.38, 0);
  return [{ geometry: g, material: mat(key === 'real-boulder' ? 0x77736c : 0x8a8880, 0.95, 0.02, true) }];
}

function colorize(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const flat = geometry.getIndex() ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const count = flat.getAttribute('position').count;
  const c = new THREE.Color(color).convertSRGBToLinear();
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

function buildTreeLod(key: string): ModelTemplate {
  const trunk = new THREE.CylinderGeometry(0.032, 0.06, 0.56, 6, 1, true);
  trunk.translate(0, 0.28, 0);
  const crownParts: THREE.BufferGeometry[] = [];
  const blobs: Array<[number, number, number, number]> = [
    [0, 0.72, 0, 0.34],
    [0.2, 0.64, 0.08, 0.24],
    [-0.18, 0.66, -0.1, 0.25],
    [0.02, 0.9, 0.02, 0.22],
  ];
  for (const [x, y, z, r] of blobs) {
    const blob = new THREE.IcosahedronGeometry(r, 1);
    blob.scale(1, 1.12, 1);
    blob.translate(x, y, z);
    crownParts.push(blob);
  }
  // Stamm und Krone zu EINER Geometrie mit Vertex-Farben (1 Draw Call statt 2).
  const colored: THREE.BufferGeometry[] = [colorize(trunk, 0x584531)];
  for (const blob of crownParts) colored.push(colorize(blob, 0x4c6a38));
  const merged = mergeGeometries(colored, false);
  for (const g of colored) g.dispose();
  if (!merged) throw new Error('Tree-LOD konnte nicht gebaut werden.');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.91,
    metalness: 0.0,
    envMapIntensity: 0.4,
    flatShading: true,
  });
  const parts: TemplatePart[] = [{ geometry: merged, material }];
  const template: ModelTemplate = {
    key,
    category: 'nature',
    parts,
    aspectX: 0.62,
    aspectZ: 0.62,
    triangles: parts.reduce((sum, part) => sum + triangleCount(part.geometry), 0),
  };
  return template;
}

function buildBushLod(key: string): ModelTemplate {
  const g = new THREE.IcosahedronGeometry(0.5, 1);
  g.scale(1, 0.85, 1);
  g.translate(0, 0.4, 0);
  const parts: TemplatePart[] = [{ geometry: g, material: mat(0x476436, 0.9, 0.0, true) }];
  return {
    key,
    category: 'nature',
    parts,
    aspectX: 1,
    aspectZ: 1,
    triangles: triangleCount(g),
  };
}

function buildPalmLod(key: string): ModelTemplate {
  // Leichte Palme: 5-seitiger Stamm + 7 Wedel als einfache Blätter (Vertex-Farben, 1 Draw Call).
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.028, 0.045, 0.82, 5, 1, true);
  trunk.translate(0, 0.41, 0);
  trunk.deleteAttribute('uv');
  parts.push(colorize(trunk, 0x7a6448));
  const frondCount = 7;
  for (let f = 0; f < frondCount; f += 1) {
    const a = (f / frondCount) * Math.PI * 2 + 0.3;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const px = -sin;
    const pz = cos;
    const w = 0.055;
    const pts: Array<[number, number, number]> = [
      [cos * 0.02 + px * w * 0.4, 0.84, sin * 0.02 + pz * w * 0.4],
      [cos * 0.02 - px * w * 0.4, 0.84, sin * 0.02 - pz * w * 0.4],
      [cos * 0.2 - px * w, 0.86, sin * 0.2 - pz * w],
      [cos * 0.2 + px * w, 0.86, sin * 0.2 + pz * w],
      [cos * 0.36, 0.72, sin * 0.36],
    ];
    const pos: number[] = [];
    const idx: number[] = [];
    const pushTri = (i0: number, i1: number, i2: number): void => {
      const base = pos.length / 3;
      for (const i of [i0, i1, i2]) pos.push(pts[i]![0], pts[i]![1], pts[i]![2]);
      idx.push(base, base + 1, base + 2);
    };
    pushTri(0, 1, 2);
    pushTri(0, 2, 3);
    pushTri(3, 2, 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(colorize(g, f % 2 === 0 ? 0x4f7a3a : 0x5d8a42));
  }
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (!merged) throw new Error('Palm-LOD konnte nicht gebaut werden.');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  const templateParts: TemplatePart[] = [{ geometry: merged, material }];
  return {
    key,
    category: 'nature',
    parts: templateParts,
    aspectX: 0.72,
    aspectZ: 0.72,
    triangles: templateParts.reduce((sum, part) => sum + triangleCount(part.geometry), 0),
  };
}

function buildRockLod(key: string): ModelTemplate {
  const g = new THREE.DodecahedronGeometry(0.5, 0);
  g.scale(1.1, 0.7, 0.9);
  g.translate(0, 0.28, 0);
  const parts: TemplatePart[] = [{ geometry: g, material: mat(0x807c74, 0.95, 0.02, true) }];
  return {
    key,
    category: 'nature',
    parts,
    aspectX: 1.1,
    aspectZ: 0.9,
    triangles: triangleCount(g),
  };
}

/**
 * Leichte Fern-LOD für ein echtes Gebäude-Modell: ein Kasten mit den Maßen der Vorlage und der
 * Durchschnittsfarbe der Diffuse-Textur (12 Dreiecke statt ~19.000). Wird für Chunks ab ~1,15
 * Chunk Entfernung genutzt, damit Handys nicht alle Fassaden-Dreiecke zeichnen müssen.
 */
function buildBuildingLod(source: ModelTemplate): ModelTemplate {
  const geometry = new THREE.BoxGeometry(Math.max(0.05, source.aspectX), 1, Math.max(0.05, source.aspectZ));
  geometry.translate(0, 0.5, 0);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const color = source.avgColor ?? 0x8f959c;
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.5,
  });
  return {
    key: `${source.key}-lod`,
    category: 'building',
    parts: [{ geometry, material }],
    aspectX: Math.max(0.05, source.aspectX),
    aspectZ: Math.max(0.05, source.aspectZ),
    triangles: triangleCount(geometry),
    avgColor: source.avgColor,
  };
}

/** Ergänzt für jede echte Gebäude-Vorlage (`bld-…`) eine leichte Kasten-LOD (`bld-…-lod`). */
export function applyBuildingLods(templates: Map<string, ModelTemplate>): void {
  for (const [key, template] of [...templates.entries()]) {
    if (!key.startsWith('bld-') || key.endsWith('-lod')) continue;
    if (template.category !== 'building' || template.parts.length === 0) continue;
    const lodKey = `${key}-lod`;
    if (templates.has(lodKey)) continue;
    try {
      templates.set(lodKey, buildBuildingLod(template));
    } catch {
      // Ohne LOD bleibt das volle Modell aktiv.
    }
  }
}

/** Ersetzt schwere Vorlagen durch leichte Varianten und ergänzt Fern-LOD-Vorlagen. */
export function applyTemplateLods(templates: Map<string, ModelTemplate>): void {
  const grass = templates.get('real2-grass');
  if (grass && templateTriangles(grass) > 400) {
    const cards = buildCards(grass);
    if (cards) replaceParts(grass, cards);
  }
  const flower = templates.get('real2-flower');
  if (flower && templateTriangles(flower) > 400) {
    const cards = buildCards(flower);
    if (cards) replaceParts(flower, cards);
  }
  const hydrant = templates.get('real-hydrant');
  if (hydrant && templateTriangles(hydrant) > 600) {
    replaceParts(hydrant, lowPolyHydrant(hydrant.aspectX, hydrant.aspectZ));
  }
  const barrier = templates.get('real2-barrier');
  if (barrier && templateTriangles(barrier) > 600) {
    replaceParts(barrier, lowPolyBarrier(barrier.aspectX, barrier.aspectZ));
  }
  const trashbag = templates.get('real2-trashbag');
  if (trashbag && templateTriangles(trashbag) > 600) {
    replaceParts(trashbag, lowPolyTrashbag(trashbag.aspectX, trashbag.aspectZ));
  }
  for (const key of ['real-rock', 'real-boulder'] as const) {
    const rock = templates.get(key);
    if (rock && templateTriangles(rock) > 600) {
      replaceParts(rock, lowPolyBoulder(rock.aspectX, rock.aspectZ, key));
    }
  }

  applyBuildingLods(templates);
  if (!templates.has('tree-lod')) templates.set('tree-lod', buildTreeLod('tree-lod'));
  if (!templates.has('bush-lod')) templates.set('bush-lod', buildBushLod('bush-lod'));
  if (!templates.has('rock-lod')) templates.set('rock-lod', buildRockLod('rock-lod'));
  if (!templates.has('palm-lod')) templates.set('palm-lod', buildPalmLod('palm-lod'));
}

/** Liefert den Schlüssel einer leichten Fern-Vorlage für ein Modell (oder null). */
export function lodKeyFor(modelKey: string): string | null {
  if (modelKey === 'real-tree') return 'tree-lod';
  if (modelKey.startsWith('real-bush')) return 'bush-lod';
  if (modelKey === 'real-rock' || modelKey === 'real-boulder') return 'rock-lod';
  if (modelKey === 'palm-a' || modelKey === 'palm-b' || modelKey === 'real-palm') return 'palm-lod';
  if (modelKey.startsWith('bld-') && !modelKey.endsWith('-lod')) return `${modelKey}-lod`;
  return null;
}
