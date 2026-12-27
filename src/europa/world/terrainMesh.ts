import * as THREE from 'three';
import { WATER_LEVEL } from '../shared/constants.ts';
import type { EuropeGrid } from './grid.ts';
import type { QualitySettings } from './quality.ts';
import { BIOME, borderBandRadius } from './terrainField.ts';
import type { WorldTextures } from './textures.ts';

export interface BuiltTerrain {
  group: THREE.Group;
  dispose(): void;
}

/** Farben der Geländearten, werden mit der Landesfarbe gemischt. */
const BIOME_COLORS: Record<number, number> = {
  [BIOME.plain]: 0x8aa562,
  [BIOME.hill]: 0x82995c,
  [BIOME.forest]: 0x628450,
  [BIOME.beach]: 0xd9c89e,
  [BIOME.rock]: 0x96928a,
  [BIOME.snow]: 0xeef2f4,
};

/** Wie stark die Landesfarbe je Geländeart durchscheint (v0.7: Boden klar in Landesfarben). */
const COUNTRY_BLEND: Record<number, number> = {
  [BIOME.plain]: 0.72,
  [BIOME.hill]: 0.68,
  [BIOME.forest]: 0.56,
  [BIOME.beach]: 0.16,
  [BIOME.rock]: 0.28,
  [BIOME.snow]: 0.08,
};

const TRUNK_COLOR = 0x6b4a34;
/** Dunkle, klar abgesetzte Ländergrenze auf dem Boden (v0.7). */
const BORDER_COLOR = 0xffd23f;
const CANOPY_COLORS = [0x3f6b3a, 0x4d7a42, 0x5a8746, 0x46703c, 0x668f4c];
const BUSH_COLORS = [0x567a45, 0x62864b, 0x4c7040];
const ROCK_COLORS = [0x8e8c86, 0x9d9a92, 0x7f7d77, 0xa5a29a];
const WALL_COLORS = [0xe9ddc6, 0xdfcfae, 0xe4d4b6, 0xd7c5a4, 0xf0e6d2];
const ROOF_COLORS = [0xa6513c, 0x8f4a3a, 0x7f5a48, 0xb35f45];

function hash(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Einfacher Zufallsgenerator, damit die Welt bei jedem Start gleich aussieht. */
function createRng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Placement {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
  color: number;
}

/** Sammelt Quader und baut daraus am Ende ein InstancedMesh (ein Draw-Call). */
class InstanceBatch {
  private items: Placement[] = [];
  add(item: Placement): void {
    this.items.push(item);
  }
  get count(): number {
    return this.items.length;
  }
  build(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, shadows: boolean): THREE.InstancedMesh | null {
    if (this.items.length === 0) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, this.items.length);
    mesh.name = name;
    mesh.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    for (let i = 0; i < this.items.length; i += 1) {
      const it = this.items[i]!;
      position.set(it.x, it.y, it.z);
      euler.set(0, it.ry, 0);
      quaternion.setFromEuler(euler);
      scale.set(it.sx, it.sy, it.sz);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
      color.setHex(it.color);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    return mesh;
  }
}

/**
 * Blockige Landkarte: Höhenblöcke aus Unterzellen, Grenzlinien, Bäume, Büsche,
 * Felsen und Städte als kleine Häuserblöcke. Alles läuft über InstancedMeshes,
 * damit die ganze Welt mit wenigen Draw-Calls auskommt.
 */
export function buildTerrain(grid: EuropeGrid, quality: QualitySettings, textures: WorldTextures): BuiltTerrain {
  const group = new THREE.Group();
  group.name = 'terrain';
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const meshes: THREE.InstancedMesh[] = [];
  const shadows = quality.shadows;

  const subCols = grid.subCols;
  const subRows = grid.subRows;
  const subSize = grid.subSize;
  const res = grid.resolution;

  const box = new THREE.BoxGeometry(1, 1, 1);
  geometries.push(box);
  const cone = new THREE.ConeGeometry(0.72, 1, 4, 1);
  geometries.push(cone);

  const makeMaterial = (map: THREE.Texture, name: string) => {
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff, map });
    material.name = name;
    materials.push(material);
    return material;
  };
  const groundMat = makeMaterial(textures.ground, 'terrain-ground');
  const rockMat = makeMaterial(textures.rock, 'terrain-rock');
  const sandMat = makeMaterial(textures.sand, 'terrain-sand');
  const plainMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  materials.push(plainMat);
  const borderMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  materials.push(borderMat);

  const groundBatch = new InstanceBatch();
  const rockBatch = new InstanceBatch();
  const sandBatch = new InstanceBatch();
  const borderBatch = new InstanceBatch();
  const trunkBatch = new InstanceBatch();
  const canopyBatch = new InstanceBatch();
  const bushBatch = new InstanceBatch();
  const rockPropBatch = new InstanceBatch();
  const wallBatch = new InstanceBatch();
  const roofBatch = new InstanceBatch();

  // Landesfarben leicht entsättigen und je Land einmischen.
  const countryColors = new Map<string, THREE.Color>();
  for (const [code, def] of Object.entries(grid.countries)) {
    const c = new THREE.Color(def.color);
    c.offsetHSL(0, -0.06, 0.02);
    countryColors.set(code, c);
  }

  // 1) Höhenblöcke mit dicken Ländergrenzen.
  const borderRadius = borderBandRadius(subSize);
  const nearForeignLand = (sc: number, sr: number, code: string): boolean => {
    for (let dr = -borderRadius; dr <= borderRadius; dr += 1) {
      for (let dc = -borderRadius; dc <= borderRadius; dc += 1) {
        if (dc === 0 && dr === 0) continue;
        // Nur gerade Nachbarn, damit die Linie sauber der Grenze folgt.
        if (Math.abs(dc) + Math.abs(dr) > borderRadius) continue;
        const other = grid.subCodeAt(sc + dc, sr + dr);
        if (other && other !== code) return true;
      }
    }
    return false;
  };
  const color = new THREE.Color();
  const biomeColor = new THREE.Color();
  for (let sr = 0; sr < subRows; sr += 1) {
    for (let sc = 0; sc < subCols; sc += 1) {
      const code = grid.subCodeAt(sc, sr);
      if (!code) continue;
      const height = grid.subHeightAt(sc, sr);
      const biome = grid.subBiomeAt(sc, sr);
      const p = grid.subCenter(sc, sr);
      const tint = countryColors.get(code) ?? new THREE.Color(0x8aa562);
      biomeColor.setHex(BIOME_COLORS[biome] ?? BIOME_COLORS[BIOME.plain]!);
      const blend = COUNTRY_BLEND[biome] ?? 0.35;
      color.copy(biomeColor).lerp(tint, blend);
      // Körnung: grobe und feine Helligkeitsschwankung wie Erde und Gras.
      const grain = (hash(sc * 12.9898 + sr * 78.233) - 0.5) * 0.08 + (hash(sc * 3.17 + sr * 9.71) - 0.5) * 0.06;
      color.offsetHSL(0, 0, grain);
      // Texturen sind grau und dunkeln ab: etwas aufhellen.
      color.multiplyScalar(1.18);

      const isBorder = biome !== BIOME.beach && nearForeignLand(sc, sr, code);
      const top = Math.max(height, 0.28) + (isBorder ? 0.06 : 0);
      const bottom = -0.25;
      const blockH = top - bottom;
      const blockW = subSize * 0.985;
      const placement: Placement = {
        x: p.x,
        y: bottom + blockH / 2,
        z: p.z,
        sx: blockW,
        sy: blockH,
        sz: blockW,
        ry: 0,
        color: isBorder ? BORDER_COLOR : color.getHex(),
      };
      if (isBorder) borderBatch.add(placement);
      else if (biome === BIOME.beach) sandBatch.add(placement);
      else if (biome === BIOME.rock || biome === BIOME.snow) rockBatch.add(placement);
      else groundBatch.add(placement);
    }
  }

  const addBatch = (batch: InstanceBatch, name: string, material: THREE.Material, geometry: THREE.BufferGeometry = box, castShadows = false) => {
    const mesh = batch.build(name, geometry, material, castShadows);
    if (mesh) {
      meshes.push(mesh);
      group.add(mesh);
    }
  };
  addBatch(groundBatch, 'land-ground', groundMat, box, false);
  addBatch(rockBatch, 'land-rock', rockMat, box, false);
  addBatch(sandBatch, 'land-sand', sandMat, box, false);
  // 2) Grenzblöcke: dunkle, 2 bis 3 Blöcke breite Linie auf dem Boden.
  addBatch(borderBatch, 'country-borders', borderMat, box, false);

  // 3) Städte als kleine Häuserblöcke.
  const cityPoints: Array<{ x: number; z: number; radius: number }> = [];
  const offsets: Array<[number, number]> = [
    [0, 0],
    [0.52, 0.14],
    [-0.46, 0.3],
    [0.08, -0.5],
    [-0.34, -0.42],
    [0.6, -0.36],
    [-0.66, -0.06],
    [0.34, 0.56],
  ];
  for (const city of grid.cities) {
    const p = grid.lonLatToWorld(city.lon, city.lat);
    const capital = city.kind === 'capital';
    cityPoints.push({ x: p.x, z: p.z, radius: capital ? 1.25 : 0.95 });
    const houses = Math.min(offsets.length, quality.housesPerCity + (capital ? 2 : 0));
    const scale = capital ? 1.12 : 0.92;
    for (let i = 0; i < houses; i += 1) {
      const [ox, oz] = offsets[i]!;
      const hx = p.x + ox * scale;
      const hz = p.z + oz * scale;
      if (!grid.landAt(hx, hz)) continue;
      const ground = grid.heightAt(hx, hz);
      const seed = i * 7.13 + city.lon * 3.1 + city.lat * 1.7;
      const w = (0.32 + hash(seed) * 0.1) * scale;
      const d = (0.32 + hash(seed + 1.7) * 0.1) * scale;
      const wallH = (0.22 + hash(seed + 3.1) * 0.14) * scale;
      const ry = hash(seed + 5.3) < 0.5 ? 0 : Math.PI / 2;
      const wallColor = WALL_COLORS[Math.floor(hash(seed + 9.1) * WALL_COLORS.length) % WALL_COLORS.length]!;
      const roofColor = ROOF_COLORS[Math.floor(hash(seed + 11.7) * ROOF_COLORS.length) % ROOF_COLORS.length]!;
      wallBatch.add({ x: hx, y: ground + wallH / 2, z: hz, sx: w, sy: wallH, sz: d, ry, color: wallColor });
      roofBatch.add({
        x: hx,
        y: ground + wallH + 0.13 * scale,
        z: hz,
        sx: w * 1.08,
        sy: (0.26 + hash(seed + 13.3) * 0.08) * scale,
        sz: d * 1.08,
        ry: ry + Math.PI / 4,
        color: roofColor,
      });
    }
  }
  addBatch(wallBatch, 'city-walls', plainMat, box, shadows);
  addBatch(roofBatch, 'city-roofs', plainMat, cone, shadows);

  // 4) Bäume, Büsche und Felsen, verteilt nach Geländeart.
  const rng = createRng(20261227);
  const halfW = (grid.cols * grid.cellSize) / 2;
  const halfD = (grid.rows * grid.cellSize) / 2;
  const inCity = (x: number, z: number): boolean => {
    for (const c of cityPoints) {
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz < c.radius * c.radius) return true;
    }
    return false;
  };
  const biomeWeight = (biome: number): number => {
    if (biome === BIOME.forest) return 1;
    if (biome === BIOME.hill) return 0.32;
    if (biome === BIOME.plain) return 0.16;
    if (biome === BIOME.beach) return 0.015;
    return 0;
  };

  const scatter = (
    target: InstanceBatch,
    count: number,
    maxAttempts: number,
    weightOf: (biome: number, height: number) => number,
    place: (x: number, z: number, ground: number, biome: number) => void,
  ) => {
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < maxAttempts) {
      attempts += 1;
      const x = (rng() * 2 - 1) * (halfW - 0.5);
      const z = (rng() * 2 - 1) * (halfD - 0.5);
      const spot = grid.subCellAt(x, z);
      if (!spot) continue;
      if (!grid.subCodeAt(spot.sc, spot.sr)) continue;
      const biome = grid.subBiomeAt(spot.sc, spot.sr);
      const ground = grid.subHeightAt(spot.sc, spot.sr);
      const weight = weightOf(biome, ground);
      if (weight <= 0 || rng() > weight) continue;
      if (inCity(x, z)) continue;
      place(x, z, ground, biome);
      placed += 1;
    }
    void target;
  };

  scatter(
    trunkBatch,
    quality.trees,
    quality.trees * 14,
    (biome) => biomeWeight(biome),
    (x, z, ground, biome) => {
      const size = 0.8 + rng() * 0.45;
      const trunkH = 0.34 * size;
      const ry = rng() * Math.PI;
      const leaf = CANOPY_COLORS[Math.floor(rng() * CANOPY_COLORS.length) % CANOPY_COLORS.length]!;
      const sway = biome === BIOME.forest ? 0.9 : 1;
      trunkBatch.add({ x, y: ground + trunkH / 2, z, sx: 0.13 * size, sy: trunkH, sz: 0.13 * size, ry, color: TRUNK_COLOR });
      canopyBatch.add({
        x,
        y: ground + trunkH + 0.24 * size * sway,
        z,
        sx: 0.56 * size,
        sy: 0.46 * size * sway,
        sz: 0.56 * size,
        ry,
        color: leaf,
      });
      canopyBatch.add({
        x,
        y: ground + trunkH + 0.54 * size * sway,
        z,
        sx: 0.36 * size,
        sy: 0.3 * size,
        sz: 0.36 * size,
        ry: ry + 0.7,
        color: leaf,
      });
    },
  );

  scatter(
    bushBatch,
    quality.bushes,
    quality.bushes * 14,
    (biome) => (biome === BIOME.plain || biome === BIOME.forest || biome === BIOME.hill ? 0.6 : 0),
    (x, z, ground) => {
      const size = 0.24 + rng() * 0.14;
      const leaf = BUSH_COLORS[Math.floor(rng() * BUSH_COLORS.length) % BUSH_COLORS.length]!;
      bushBatch.add({ x, y: ground + size * 0.36, z, sx: size * 1.15, sy: size * 0.72, sz: size * 1.15, ry: rng() * Math.PI, color: leaf });
    },
  );

  scatter(
    rockPropBatch,
    quality.rocks,
    quality.rocks * 16,
    (biome) => (biome === BIOME.rock ? 0.85 : biome === BIOME.snow ? 0.6 : biome === BIOME.hill ? 0.28 : biome === BIOME.beach ? 0.14 : 0.03),
    (x, z, ground, biome) => {
      const size = biome === BIOME.rock || biome === BIOME.snow ? 0.32 + rng() * 0.6 : 0.18 + rng() * 0.24;
      const tone = ROCK_COLORS[Math.floor(rng() * ROCK_COLORS.length) % ROCK_COLORS.length]!;
      rockPropBatch.add({
        x,
        y: ground + size * 0.3,
        z,
        sx: size * (0.9 + rng() * 0.5),
        sy: size * (0.6 + rng() * 0.5),
        sz: size * (0.9 + rng() * 0.5),
        ry: rng() * Math.PI,
        color: tone,
      });
    },
  );

  addBatch(trunkBatch, 'tree-trunks', plainMat, box, shadows);
  addBatch(canopyBatch, 'tree-canopies', plainMat, box, shadows);
  addBatch(bushBatch, 'bushes', plainMat, box, shadows);
  addBatch(rockPropBatch, 'rocks', plainMat, box, shadows);

  void res;
  void WATER_LEVEL;

  return {
    group,
    dispose: () => {
      for (const mesh of meshes) mesh.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.clear();
    },
  };
}
