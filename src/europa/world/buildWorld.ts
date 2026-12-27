import * as THREE from 'three';
import { createEuropeGrid, type EuropeGrid } from './grid.ts';
import { buildLabels } from './labels.ts';
import { defaultQuality, loadSavedQuality, parseQuality, QUALITY_SETTINGS, saveQuality, type QualityLevel } from './quality.ts';
import { createQualityControl, type QualityControl } from './qualityUi.ts';
import { buildEnvironment, type BuiltEnvironment } from './sky.ts';
import { buildTerrain, type BuiltTerrain } from './terrainMesh.ts';
import { loadWorldTextures, type WorldTextures } from './textures.ts';

export interface BuiltWorld {
  group: THREE.Group;
  grid: EuropeGrid;
  /** Aktuelle Qualitätsstufe. */
  quality: QualityLevel;
  update(dt: number, elapsedSec: number): void;
  dispose(): void;
}

function deviceMemory(): number | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const value = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return typeof value === 'number' ? value : undefined;
}

/** Startstufe: URL-Parameter (?q=ultra) schlägt Speicher, sonst Gerät. */
function resolveInitialQuality(): QualityLevel {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = parseQuality(params.get('q')) ?? parseQuality(params.get('qualitaet'));
    if (fromUrl) return fromUrl;
  }
  const saved = loadSavedQuality();
  if (saved) return saved;
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : false;
  return defaultQuality({
    coarsePointer: coarse,
    viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
    deviceMemory: deviceMemory(),
  });
}

/** Baut die komplette Welt: Gelände, Himmel, Licht, Wasser und Beschriftungen. */
export function buildWorld(): BuiltWorld {
  const grid = createEuropeGrid();
  const group = new THREE.Group();
  group.name = 'europa-world';
  const textures: WorldTextures = loadWorldTextures();

  let quality: QualityLevel = resolveInitialQuality();
  let terrain: BuiltTerrain | null = null;
  let environment: BuiltEnvironment | null = null;
  let labels: ReturnType<typeof buildLabels> | null = null;

  const build = () => {
    const settings = QUALITY_SETTINGS[quality];
    grid.setResolution(settings.resolution);
    environment = buildEnvironment(settings, grid);
    terrain = buildTerrain(grid, settings, textures);
    labels = buildLabels(grid, {
      onRenderer: (renderer) => environment?.attachRenderer(renderer),
    });
    group.add(environment.group, terrain.group, labels.group);
  };

  const teardown = () => {
    labels?.dispose();
    terrain?.dispose();
    environment?.dispose();
    labels = null;
    terrain = null;
    environment = null;
    group.clear();
  };

  build();

  const control: QualityControl = createQualityControl({
    initial: quality,
    onChange: (next) => {
      if (next === quality) return;
      quality = next;
      saveQuality(next);
      teardown();
      build();
    },
  });

  return {
    group,
    grid,
    get quality() {
      return quality;
    },
    update: (dt: number, elapsedSec: number) => {
      environment?.update(dt, elapsedSec);
    },
    dispose: () => {
      control.dispose();
      teardown();
      textures.dispose();
    },
  };
}
