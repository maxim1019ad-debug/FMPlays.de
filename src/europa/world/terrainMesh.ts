import * as THREE from 'three';
import { CELL_SIZE, GRID_COLS, GRID_ROWS } from '../shared/constants.ts';
import type { EuropeGrid } from './grid.ts';

export interface BuiltTerrain {
  group: THREE.Group;
  dispose(): void;
}

/** Stabile Pseudozufallszahl 0..1 aus Spalte und Zeile (für leichte Farbvariation). */
function cellNoise(col: number, row: number): number {
  const n = Math.sin(col * 12.9898 + row * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Blockige Landkarte: eine InstancedMesh für alle Landzellen, eine für die
 * Städte-Markierungen. So bleibt es bei wenigen Draw-Calls.
 */
export function buildTerrain(grid: EuropeGrid): BuiltTerrain {
  const group = new THREE.Group();
  group.name = 'terrain';

  const landCells: Array<{ x: number; z: number; height: number; color: string }> = [];
  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let col = 0; col < GRID_COLS; col += 1) {
      const cell = grid.cellAt(col, row);
      if (!cell.code) continue;
      const def = grid.countries[cell.code];
      if (!def) continue;
      const p = grid.colRowToWorld(col, row);
      landCells.push({ x: p.x, z: p.z, height: cell.height, color: def.color });
    }
  }

  const box = new THREE.BoxGeometry(1, 1, 1);
  const landMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const landMesh = new THREE.InstancedMesh(box, landMaterial, landCells.length);
  landMesh.name = 'land';
  landMesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  const blockWidth = CELL_SIZE - 0.12;

  for (let i = 0; i < landCells.length; i += 1) {
    const cell = landCells[i]!;
    // Farbvariation je Zelle, damit die Fläche blockig und nicht flach wirkt.
    const variation = (cellNoise(i % GRID_COLS, Math.floor(i / GRID_COLS)) - 0.5) * 0.08;
    color.set(cell.color);
    color.offsetHSL(0, 0, variation);
    position.set(cell.x, cell.height / 2, cell.z);
    scale.set(blockWidth, cell.height, blockWidth);
    matrix.compose(position, quaternion, scale);
    landMesh.setMatrixAt(i, matrix);
    landMesh.setColorAt(i, color);
  }
  landMesh.instanceMatrix.needsUpdate = true;
  if (landMesh.instanceColor) landMesh.instanceColor.needsUpdate = true;
  group.add(landMesh);

  // Städte-Markierungen: kleine goldene Klötze auf dem jeweiligen Land.
  const markerGeo = new THREE.BoxGeometry(1, 1, 1);
  const markerMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const markerMesh = new THREE.InstancedMesh(markerGeo, markerMat, grid.cities.length);
  markerMesh.name = 'city-markers';
  markerMesh.frustumCulled = false;
  for (let i = 0; i < grid.cities.length; i += 1) {
    const city = grid.cities[i]!;
    const p = grid.lonLatToWorld(city.lon, city.lat);
    const top = grid.heightAt(p.x, p.z);
    const size = city.kind === 'capital' ? 0.56 : 0.4;
    position.set(p.x, top + size / 2, p.z);
    scale.set(size, size, size);
    matrix.compose(position, quaternion, scale);
    markerMesh.setMatrixAt(i, matrix);
    color.set(city.kind === 'capital' ? 0xfacc15 : 0xfde68a);
    markerMesh.setColorAt(i, color);
  }
  markerMesh.instanceMatrix.needsUpdate = true;
  if (markerMesh.instanceColor) markerMesh.instanceColor.needsUpdate = true;
  group.add(markerMesh);

  return {
    group,
    dispose: () => {
      box.dispose();
      landMaterial.dispose();
      landMesh.dispose();
      markerGeo.dispose();
      markerMat.dispose();
      markerMesh.dispose();
    },
  };
}
