import * as THREE from 'three';
import { createEuropeGrid, type EuropeGrid } from './grid.ts';
import { buildLabels } from './labels.ts';
import { buildEnvironment } from './sky.ts';
import { buildTerrain } from './terrainMesh.ts';

export interface BuiltWorld {
  group: THREE.Group;
  grid: EuropeGrid;
  update(dt: number, elapsedSec: number): void;
  dispose(): void;
}

/** Baut die komplette Welt: Gelände, Himmel, Licht, Wasser und Beschriftungen. */
export function buildWorld(): BuiltWorld {
  const grid = createEuropeGrid();
  const group = new THREE.Group();
  group.name = 'europa-world';

  const terrain = buildTerrain(grid);
  const environment = buildEnvironment();
  const labels = buildLabels(grid);
  group.add(environment.group, terrain.group, labels.group);

  return {
    group,
    grid,
    update: (dt: number, _elapsedSec: number) => {
      environment.update(dt);
    },
    dispose: () => {
      terrain.dispose();
      environment.dispose();
      labels.dispose();
      group.clear();
    },
  };
}
