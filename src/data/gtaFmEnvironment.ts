/**
 * Optik-Daten für GTA FM: zusätzliche CC0-Kulissen-Gebäude, echte GLB-Umgebungs-Props
 * (Laternen, Bäume, Büsche, Zäune, Schilder, Kegel, Barrieren, Leitkegel …),
 * Grünflächen und Reifenstapel.
 *
 * Wichtig: Alles hier ist reine Optik und liegt außerhalb der Fahrspuren, der
 * Speedway-Bahn, des Drift-Geländes und der Parkbuchten. Die Fahrzeugphysik und
 * `GTA_COLLIDERS` bleiben unverändert.
 */

export type GtaEnvDensity = 'all' | 'normal' | 'high';

export interface GtaEnvBuilding {
  id: string;
  /** GLB-Datei relativ zu /assets/gta/ (muss in GTA_SCENERY_BUILDING_FILES gelistet sein). */
  model: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotation?: number;
  density: GtaEnvDensity;
}

export interface GtaEnvPlacement {
  id: string;
  /** Schlüssel aus GTA_ENV_PROP_MODEL_FILES. */
  model: string;
  x: number;
  z: number;
  rotation?: number;
  /** Optionale Zielmaße; sonst gelten die Standardmaße des Modells. */
  height?: number;
  width?: number;
  depth?: number;
  density?: GtaEnvDensity;
  /** Feste Bodenhöhe (z. B. auf einer Planter-Kante); sonst aus der Lage berechnet. */
  y?: number;
}

/* -------------------------------------------------------------------------- */
/* Kulissen-Gebäude (außerhalb von GTA_BLOCK_BOUNDS, nur als Stadt-Silhouette) */
/* -------------------------------------------------------------------------- */

export const GTA_ENV_BUILDINGS: GtaEnvBuilding[] = [
  // Südliche Reihe hinter dem Speedway (z ≈ 204, außerhalb der Stadtgrenze 196)
  { id: 'south-01', model: 'city-industrial/building-l.glb', x: -112, z: 204, width: 22, depth: 14, height: 11, density: 'all' },
  { id: 'south-02', model: 'city-industrial/building-a.glb', x: -83, z: 204, width: 24, depth: 14, height: 15, density: 'all' },
  { id: 'south-03', model: 'city-industrial/building-e.glb', x: -54, z: 204, width: 22, depth: 14, height: 9, density: 'normal' },
  { id: 'south-04', model: 'city-industrial/building-f.glb', x: -26, z: 204, width: 22, depth: 14, height: 12, density: 'all' },
  { id: 'south-05', model: 'city-suburban/building-type-g.glb', x: 2, z: 205, width: 18, depth: 12, height: 8, density: 'all' },
  { id: 'south-06', model: 'city-industrial/building-m.glb', x: 26, z: 204, width: 22, depth: 14, height: 13, density: 'all' },
  { id: 'south-07', model: 'city-industrial/building-a.glb', x: 54, z: 204, width: 24, depth: 14, height: 10, density: 'normal' },
  { id: 'south-08', model: 'city-industrial/building-l.glb', x: 82, z: 204, width: 22, depth: 14, height: 14, density: 'all' },
  { id: 'south-09', model: 'city-industrial/building-e.glb', x: 108, z: 204, width: 20, depth: 13, height: 10, density: 'high' },
  { id: 'south-10', model: 'city-industrial/building-f.glb', x: 136, z: 202, width: 22, depth: 14, height: 13, density: 'normal' },
  { id: 'south-11', model: 'city-industrial/building-m.glb', x: -136, z: 202, width: 20, depth: 13, height: 9, density: 'high' },
  // Östliche und westliche Randzeile (x ≈ ±138, außerhalb der Stadtgrenze ±124)
  { id: 'east-01', model: 'city/building-c.glb', x: 138.5, z: -28, width: 18, depth: 14, height: 16, density: 'normal' },
  { id: 'east-02', model: 'city/building-g.glb', x: 138.5, z: -4, width: 18, depth: 14, height: 12, density: 'all' },
  { id: 'east-03', model: 'city/building-e.glb', x: 138.5, z: 20, width: 18, depth: 14, height: 18, density: 'all' },
  { id: 'east-04', model: 'city-suburban/building-type-k.glb', x: 138.5, z: 44, width: 18, depth: 14, height: 11, density: 'normal' },
  { id: 'east-05', model: 'city/building-h.glb', x: 138.5, z: 68, width: 18, depth: 14, height: 15, density: 'all' },
  { id: 'east-06', model: 'city/building-skyscraper-b.glb', x: 138.5, z: 92, width: 18, depth: 14, height: 20, density: 'normal' },
  { id: 'east-07', model: 'city/building-i.glb', x: 138.5, z: 116, width: 18, depth: 14, height: 13, density: 'all' },
  { id: 'east-08', model: 'city-industrial/building-m.glb', x: 138.5, z: 142, width: 18, depth: 14, height: 11, density: 'all' },
  { id: 'east-09', model: 'city-industrial/building-a.glb', x: 138.5, z: 162, width: 18, depth: 14, height: 14, density: 'all' },
  { id: 'east-10', model: 'city-industrial/building-f.glb', x: 138.5, z: 182, width: 18, depth: 14, height: 9, density: 'normal' },
  { id: 'west-01', model: 'city/building-h.glb', x: -138.5, z: -26, width: 18, depth: 14, height: 15, density: 'normal' },
  { id: 'west-02', model: 'city-suburban/building-type-o.glb', x: -138.5, z: -2, width: 18, depth: 14, height: 11, density: 'all' },
  { id: 'west-03', model: 'city/building-l.glb', x: -138.5, z: 22, width: 18, depth: 14, height: 17, density: 'all' },
  { id: 'west-04', model: 'city/building-a.glb', x: -138.5, z: 46, width: 18, depth: 14, height: 12, density: 'normal' },
  { id: 'west-05', model: 'city/building-g.glb', x: -138.5, z: 70, width: 18, depth: 14, height: 14, density: 'all' },
  { id: 'west-06', model: 'city-suburban/building-type-e.glb', x: -138.5, z: 94, width: 18, depth: 14, height: 10, density: 'normal' },
  { id: 'west-07', model: 'city/building-skyscraper-a.glb', x: -138.5, z: 118, width: 18, depth: 14, height: 18, density: 'all' },
  { id: 'west-08', model: 'city-industrial/building-e.glb', x: -138.5, z: 142, width: 18, depth: 14, height: 10, density: 'all' },
  { id: 'west-09', model: 'city-industrial/building-l.glb', x: -138.5, z: 162, width: 18, depth: 14, height: 13, density: 'normal' },
  { id: 'west-10', model: 'city-industrial/building-a.glb', x: -138.5, z: 182, width: 18, depth: 14, height: 9, density: 'all' },
  // Gegenüber der Bucht (nördlicher Horizont, z ≈ -112..-120, hinter dem Wasser)
  { id: 'bay-01', model: 'city/building-skyscraper-c.glb', x: -96, z: -114, width: 22, depth: 14, height: 26, density: 'all' },
  { id: 'bay-02', model: 'city/building-l.glb', x: -62, z: -118, width: 18, depth: 14, height: 20, density: 'normal' },
  { id: 'bay-03', model: 'city/building-skyscraper-a.glb', x: -28, z: -120, width: 24, depth: 16, height: 34, density: 'all' },
  { id: 'bay-04', model: 'city/building-j.glb', x: 8, z: -116, width: 20, depth: 14, height: 18, density: 'all' },
  { id: 'bay-05', model: 'city/building-skyscraper-d.glb', x: 42, z: -120, width: 22, depth: 14, height: 30, density: 'normal' },
  { id: 'bay-06', model: 'city/building-m.glb', x: 76, z: -116, width: 20, depth: 14, height: 22, density: 'all' },
  { id: 'bay-07', model: 'city/building-skyscraper-e.glb', x: 106, z: -114, width: 18, depth: 14, height: 28, density: 'high' },
  { id: 'bay-08', model: 'city/building-i.glb', x: -128, z: -112, width: 20, depth: 14, height: 18, density: 'high' },
  { id: 'bay-09', model: 'city/building-skyscraper-b.glb', x: 136, z: -110, width: 20, depth: 14, height: 24, density: 'normal' },
];

/* -------------------------------------------------------------------------- */
/* Grünflächen und befestigte Flächen in der Süd-Zone (nur Optik)             */
/* -------------------------------------------------------------------------- */

export interface GtaEnvGroundPatch {
  id: string;
  material: 'grass' | 'concrete';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

export const GTA_ENV_GROUND_PATCHES: GtaEnvGroundPatch[] = [
  // Gras im Speedway-Infield (Paddock, Container undProps stehen darauf)
  { id: 'speedway-infield-grass', material: 'grass', minX: 16.2, maxX: 111.8, minZ: 152.2, maxZ: 183.8, y: 0.03 },
  // Beton-Apron vor dem Paddock (Boxengasse)
  { id: 'speedway-pit-apron', material: 'concrete', minX: 37, maxX: 91, minZ: 155.8, maxZ: 160, y: 0.036 },
  // Betonfläche unter der neuen Tribüne im Infield
  { id: 'speedway-fan-zone', material: 'concrete', minX: 62.5, maxX: 94.5, minZ: 174.6, maxZ: 183.6, y: 0.036 },
  // Grünstreifen zwischen Drift-Gelände und Speedway
  { id: 'speedway-median-grass', material: 'grass', minX: -8.8, maxX: 6.6, minZ: 143, maxZ: 196, y: 0.028 },
  // Grünstreifen hinter der südlichen und östlichen Leitplanke
  { id: 'speedway-south-verge', material: 'grass', minX: 7, maxX: 124, minZ: 193.4, maxZ: 196, y: 0.028 },
  { id: 'speedway-east-verge', material: 'grass', minX: 121.4, maxX: 124, minZ: 143, maxZ: 193.4, y: 0.028 },
  // Grünstreifen südlich des Drift-Geländes
  { id: 'drift-south-verge', material: 'grass', minX: -116, maxX: -9.2, minZ: 191.2, maxZ: 196, y: 0.028 },
  // Stadtparks in den freien Blöcken (liegen auf dem Pflaster der Stadtblöcke)
  { id: 'park-lawn-1', material: 'grass', minX: -44, maxX: -10, minZ: 40, maxZ: 52, y: 0.012 },
  { id: 'park-lawn-2', material: 'grass', minX: 12, maxX: 44, minZ: 40, maxZ: 52, y: 0.012 },
  { id: 'park-lawn-3', material: 'grass', minX: -44, maxX: -12, minZ: 70, maxZ: 91, y: 0.012 },
  { id: 'park-lawn-4', material: 'grass', minX: 12, maxX: 44, minZ: 70, maxZ: 91, y: 0.012 },
  { id: 'park-lawn-5', material: 'grass', minX: -44, maxX: -12, minZ: 109, maxZ: 121, y: 0.012 },
  { id: 'park-lawn-6', material: 'grass', minX: 12, maxX: 42, minZ: 109, maxZ: 121, y: 0.012 },
];

/* -------------------------------------------------------------------------- */
/* Laternen (Kenney City Kit Roads)                                           */
/* -------------------------------------------------------------------------- */

const ARM_NORTH = Math.PI / 2;
const ARM_SOUTH = -Math.PI / 2;
const ARM_WEST = Math.PI;
const ARM_EAST = 0;

let placementSeq = 0;
function makePlacement(
  prefix: string,
  model: string,
  x: number,
  z: number,
  opts: Partial<Omit<GtaEnvPlacement, 'id' | 'model' | 'x' | 'z'>> = {},
): GtaEnvPlacement {
  placementSeq += 1;
  return {
    id: `${prefix}-${placementSeq}`,
    model,
    x,
    z,
    rotation: opts.rotation ?? ((placementSeq * 1.618) % (Math.PI * 2)),
    density: opts.density ?? 'normal',
    ...(opts.height !== undefined ? { height: opts.height } : {}),
    ...(opts.width !== undefined ? { width: opts.width } : {}),
    ...(opts.depth !== undefined ? { depth: opts.depth } : {}),
    ...(opts.y !== undefined ? { y: opts.y } : {}),
  };
}

const lamps: GtaEnvPlacement[] = [];
const addLamp = (x: number, z: number, arm: number, density: GtaEnvDensity, model: 'lampCurvedDouble' | 'lampCurved' = 'lampCurvedDouble') => {
  lamps.push(makePlacement('lamp', model, x, z, { rotation: arm, density }));
};

// Straße z = 0 (Süd- und Nordseite, Parkbuchten bleiben frei)
for (const [x, density] of [
  [-74, 'normal'], [-52, 'normal'], [-36, 'all'], [30, 'all'], [54, 'normal'], [76, 'all'], [98, 'normal'],
] as const) {
  addLamp(x, 6.2, ARM_NORTH, density);
}
for (const [x, density, model] of [
  [-74, 'all', 'lampCurved'], [-64, 'normal', 'lampCurvedDouble'], [-20, 'all', 'lampCurved'], [22, 'normal', 'lampCurved'],
  [58, 'normal', 'lampCurvedDouble'], [72, 'all', 'lampCurved'], [98, 'normal', 'lampCurvedDouble'],
] as const) {
  addLamp(x, -6.2, ARM_SOUTH, density, model);
}
// Straße x = 0 (West- und Ostseite)
for (const [z, density] of [[-16, 'all'], [44, 'all'], [70, 'normal'], [92, 'normal'], [116, 'normal']] as const) {
  addLamp(-6.2, z, ARM_EAST, density);
}
for (const [z, density] of [[-32, 'normal'], [44, 'all'], [70, 'normal'], [92, 'normal'], [116, 'normal']] as const) {
  addLamp(6.2, z, ARM_WEST, density);
}
// Straße z = 80
for (const x of [-66, -40, 38, 64]) addLamp(x, 73.8, ARM_NORTH, 'normal');
for (const x of [-58, -32, 30, 56]) addLamp(x, 86.2, ARM_SOUTH, 'normal');
// Straße z = 132
for (const x of [-60, -36, 36, 60]) addLamp(x, 125.8, ARM_NORTH, 'normal');
for (const [x, density] of [[-98, 'normal'], [-68, 'normal'], [-22, 'all'], [22, 'all'], [96, 'normal']] as const) {
  addLamp(x, 138.2, ARM_SOUTH, density);
}
// Straßen x = ±80
for (const z of [-24, 24, 52, 100]) addLamp(-86.2, z, ARM_EAST, 'normal');
for (const z of [-24, 24, 52, 100]) addLamp(-73.8, z, ARM_WEST, 'normal');
for (const z of [-24, 24, 52, 100]) addLamp(73.8, z, ARM_EAST, 'normal');
for (const z of [-24, 24, 52, 100]) addLamp(86.2, z, ARM_WEST, 'normal');
// Süd-Zone: Zufahrten, Boxengasse, Drift-Ränder
addLamp(-50.5, 137.2, ARM_SOUTH, 'normal');
addLamp(-29.5, 137.2, ARM_SOUTH, 'normal');
addLamp(56.0, 137.5, ARM_SOUTH, 'normal');
addLamp(72.0, 137.5, ARM_SOUTH, 'normal');
addLamp(39.2, 159.5, ARM_EAST, 'all');
addLamp(88.8, 159.5, ARM_WEST, 'all');
addLamp(-72.6, 150.5, ARM_EAST, 'normal', 'lampCurved');
addLamp(-7.4, 150.5, ARM_WEST, 'normal', 'lampCurved');
addLamp(-72.6, 188.5, ARM_EAST, 'normal', 'lampCurved');
addLamp(-7.4, 188.5, ARM_WEST, 'normal', 'lampCurved');
// Waterfront-Promenade an der Bucht (Bogenlampen mit Arm zum Wasser)
for (const x of [-120, -100, -68, -44, -16, 16, 44, 68, 100, 120]) {
  addLamp(x, -37.0, ARM_NORTH, x % 3 === 0 ? 'normal' : 'all', 'lampCurved');
}
// Stadtparks: je eine Laterne pro Park an der Rasenkante
for (const [x, z, arm] of [
  [-32, 41.4, ARM_SOUTH], [36, 50.4, ARM_NORTH],
  [-32, 71.4, ARM_SOUTH], [36, 88.4, ARM_SOUTH],
  [-32, 110.4, ARM_SOUTH], [26, 120.2, ARM_NORTH],
] as const) {
  addLamp(x, z, arm, 'normal', 'lampCurved');
}

export const GTA_ENV_LAMPS: GtaEnvPlacement[] = lamps;

/* -------------------------------------------------------------------------- */
/* Bäume, Palmen, Büsche, Gras, Blumen, Steine (Kenney Nature Kit)           */
/* -------------------------------------------------------------------------- */

const treeHeights: Record<string, number> = {
  palmTall: 6.4,
  treeDefault: 6.4,
  treeOak: 5.8,
  treePine: 7.4,
  treeDetailed: 7.6,
  treeSmall: 4.2,
};
const treeCycle = ['treeDefault', 'treeOak', 'treeDetailed', 'treePine'];
const treeCycleAlt = ['treeOak', 'treeDefault', 'treePine', 'treeDetailed'];

const greenery: GtaEnvPlacement[] = [];
const addGreenery = (
  model: string,
  x: number,
  z: number,
  density: GtaEnvDensity = 'normal',
  opts: Partial<Omit<GtaEnvPlacement, 'id' | 'model' | 'x' | 'z' | 'density'>> = {},
) => {
  greenery.push(makePlacement('plant', model, x, z, { density, ...opts }));
};
const addTreeRow = (
  xs: readonly number[],
  z: number,
  cycle: readonly string[],
  densities: readonly GtaEnvDensity[] | GtaEnvDensity,
  offset = 0,
) => {
  xs.forEach((x, i) => {
    const model = cycle[(i + offset) % cycle.length];
    const density = typeof densities === 'string' ? densities : densities[i] ?? 'normal';
    addGreenery(model, x, z, density, { height: treeHeights[model] });
  });
};

// Straßen z = 0 (Bäume auf den Gehwegrändern, Ladenfronten bleiben frei)
addTreeRow([-108, -96, -64, -42, 36, 56, 72, 96, 108], 8.75, treeCycle, ['normal', 'normal', 'all', 'all', 'all', 'all', 'normal', 'normal', 'all']);
addTreeRow([-108, -96, -62, -40, 38, 58, 74, 96, 108], -8.75, treeCycleAlt, ['normal', 'normal', 'all', 'all', 'all', 'all', 'normal', 'normal', 'all'], 1);

// Straße z = 80
const rowZ80 = [-108, -94, -64, -38, 38, 64, 94, 108];
addTreeRow(rowZ80, 71.2, treeCycle, ['normal', 'normal', 'all', 'all', 'all', 'all', 'normal', 'normal']);
addTreeRow(rowZ80, 88.8, treeCycleAlt, ['normal', 'normal', 'all', 'all', 'all', 'all', 'normal', 'normal'], 1);

// Straße z = 132 (Nord- und Südseite; Zufahrten bleiben ausgespart)
addTreeRow([-112, -94, -58, -36, 36, 58, 94, 112], 123.4, treeCycle, ['normal', 'normal', 'all', 'normal', 'normal', 'all', 'normal', 'normal']);
addTreeRow(
  [-116, -98, -62, -20, 14, 28, 42, 54, 72, 90, 104, 116],
  141.2,
  treeCycleAlt,
  ['all', 'normal', 'all', 'all', 'all', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal'],
  2,
);

// Straße x = 0
for (const [z, density] of [[-24, 'normal'], [22, 'all'], [46, 'all'], [68, 'normal'], [92, 'all'], [116, 'normal']] as const) {
  const m = treeCycle[(Math.abs(z) / 2) % treeCycle.length];
  addGreenery(m, 8.6, z, density, { height: treeHeights[m] });
}
for (const [z, density] of [[-22, 'normal'], [22, 'all'], [44, 'all'], [92, 'all'], [116, 'normal']] as const) {
  const m = treeCycleAlt[(Math.abs(z) / 2) % treeCycleAlt.length];
  addGreenery(m, -8.6, z, density, { height: treeHeights[m] });
}

// Straßen x = ±80
for (const zList of [
  { x: -88.6, cycle: treeCycle, offset: 0 },
  { x: -71.4, cycle: treeCycleAlt, offset: 1 },
  { x: 71.4, cycle: treeCycle, offset: 2 },
  { x: 88.6, cycle: treeCycleAlt, offset: 3 },
]) {
  [-24, 24, 52, 100].forEach((z, i) => {
    const m = zList.cycle[(i + zList.offset) % zList.cycle.length];
    addGreenery(m, zList.x, z, i === 0 || i === 2 ? 'all' : 'normal', { height: treeHeights[m] });
  });
}

// Grüne Randstreifen westlich und östlich der Außenbezirke
for (const side of [-1, 1] as const) {
  const x = side * 116.5;
  [-30, -12, 20, 42, 62, 96, 112].forEach((z, i) => {
    const m = i % 3 === 0 ? 'treePine' : i % 3 === 1 ? 'treeDefault' : 'treeOak';
    addGreenery(m, x, z, i % 2 === 0 ? 'all' : 'normal', { height: treeHeights[m] + 0.4 });
  });
}

// Kleine Parks in den freien Blöcken zwischen den Gebäuden
const parks: Array<[string, number, number, GtaEnvDensity]> = [
  ['treeOak', -38, 43, 'all'],
  ['treePine', -29, 47, 'all'],
  ['treeDetailed', -20, 42, 'all'],
  ['treeDefault', -14, 49, 'normal'],
  ['treeDefault', 16, 44, 'all'],
  ['treeOak', 26, 48, 'all'],
  ['treePine', 36, 43, 'all'],
  ['treeDetailed', 41, 49, 'normal'],
  ['treePine', -36, 72, 'normal'],
  ['treeDetailed', -22, 74.2, 'all'],
  ['treeOak', -38, 86, 'normal'],
  ['treeDefault', -18, 88, 'normal'],
  ['treeDetailed', 18, 73, 'normal'],
  ['treePine', 34, 87.2, 'normal'],
  ['treeOak', 24, 86, 'all'],
  ['treeDefault', 38, 88, 'normal'],
  ['treeOak', -36, 112, 'normal'],
  ['treeDefault', -20, 115, 'all'],
  ['treePine', 18, 112, 'normal'],
  ['treeDetailed', 36, 115, 'normal'],
  ['treeSmall', -40, 120, 'high'],
  ['treeSmall', 24, 119, 'high'],
];
for (const [model, x, z, density] of parks) {
  addGreenery(model, x, z, density, { height: treeHeights[model] });
}

// Waterfront-Promenade an der Bucht (hinter der Stadtgrenze, nur Optik)
for (const [model, x, density] of [
  ['treePine', -112, 'normal'],
  ['treeDefault', -84, 'normal'],
  ['treeOak', -56, 'all'],
  ['palmTall', -30, 'all'],
  ['palmTall', 30, 'all'],
  ['treeOak', 56, 'all'],
  ['treeDefault', 84, 'normal'],
  ['treePine', 112, 'normal'],
] as const) {
  addGreenery(model, x, -38.8, density, { height: treeHeights[model] });
}

// Median zwischen Drift-Gelände und Speedway
const medianTrees: Array<[string, number, number, GtaEnvDensity]> = [
  ['treePine', -4, 147, 'all'],
  ['treeDefault', 3, 153, 'all'],
  ['treeDetailed', -3, 160, 'all'],
  ['treeOak', 4, 167, 'all'],
  ['treePine', -2, 174, 'normal'],
  ['treeDefault', 3, 181, 'normal'],
  ['treeOak', -3, 188, 'normal'],
];
for (const [model, x, z, density] of medianTrees) addGreenery(model, x, z, density, { height: treeHeights[model] });

// Infield des Speedways
for (const [model, x, z, density] of [
  ['treePine', 22, 156, 'all'],
  ['treeDefault', 35, 156.6, 'normal'],
  ['treeOak', 94, 156, 'normal'],
  ['treeDetailed', 107, 156, 'all'],
  ['treeDefault', 22, 181, 'normal'],
  ['treePine', 34, 181.5, 'normal'],
    ['treeOak', 99, 181.2, 'normal'], ['treeDetailed', 104, 181.5, 'normal'],
] as const) {
  addGreenery(model, x, z, density, { height: treeHeights[model] });
}

// Grünstreifen hinter der Süd- und Ost-Leitplanke
for (const [model, x, density] of [
  ['treeDefault', 12, 'normal'],
  ['treeOak', 26, 'normal'],
  ['treePine', 40, 'all'],
  ['treeDetailed', 54, 'normal'],
  ['treeDefault', 68, 'normal'],
  ['treeOak', 82, 'all'],
  ['treePine', 96, 'normal'],
  ['treeDetailed', 110, 'normal'],
] as const) {
  addGreenery(model, x, 195.0, density, { height: treeHeights[model] });
}
for (const [z, density] of [[150, 'normal'], [164, 'all'], [178, 'normal'], [190, 'normal']] as const) {
  addGreenery('treePine', 123.0, z, density, { height: 6.8 });
}

// Westlich des Drift-Geländes, südlich der Industriehallen
for (const [z, density] of [[151, 'normal'], [162, 'all'], [173, 'normal'], [184, 'normal']] as const) {
  addGreenery('treeDefault', -77, z, density, { height: 6.0 });
}
for (const [x, density] of [[-72, 'normal'], [-60, 'all'], [-44, 'normal'], [-28, 'all'], [-16, 'normal']] as const) {
  addGreenery('treeOak', x, 193.7, density, { height: 5.6 });
}
for (const [x, density] of [[-108, 'normal'], [-96, 'normal'], [-84, 'normal']] as const) {
  addGreenery('treePine', x, 194.4, density, { height: 6.6 });
}

// Büsche, Gras, Blumen und Steine (dichte, aber günstige Props)
const smallNature: Array<[string, number, number, GtaEnvDensity]> = [
  // Park 1
  ['bushDetailed', -34, 45, 'normal'], ['bush', -24, 44, 'all'], ['bushLarge', -17, 46, 'normal'],
  ['bushDetailed', -40, 48, 'high'], ['bush', -27, 50, 'normal'], ['flowerYellow', -31, 45, 'normal'],
  ['flowerPurple', -22, 49, 'normal'], ['grassTuft', -36, 50, 'normal'], ['rockSmall', -40, 41, 'normal'],
  // Park 2
  ['bush', 20, 46, 'all'], ['bushDetailed', 30, 44, 'normal'], ['bushLarge', 38, 47, 'normal'],
  ['bush', 16, 50, 'normal'], ['grassLarge', 41, 45, 'high'], ['flowerPurple', 24, 46, 'normal'],
  ['flowerYellow', 33, 49, 'normal'], ['grassTuft', 28, 50, 'normal'],
  // Park 3
  ['bush', -32, 74.4, 'all'], ['bushDetailed', -26, 73.2, 'normal'], ['bushLarge', -40, 74.2, 'normal'],
  ['bush', -15, 86.2, 'high'], ['bush', -24, 87, 'all'], ['grassLarge', -39, 74, 'high'],
  ['grassLarge', -34, 89, 'normal'], ['flowerYellow', -19, 75, 'normal'], ['flowerPurple', -31, 84, 'normal'],
  // Park 4
  ['bush', 22, 74.4, 'all'], ['bushDetailed', 30, 86.4, 'normal'], ['bushLarge', 40, 74.0, 'normal'],
  ['bush', 16, 86, 'normal'], ['grassLarge', 29, 90, 'high'], ['flowerPurple', 27, 73.6, 'normal'],
  ['flowerYellow', 35, 84, 'normal'], ['rockSmall', 42, 84, 'high'],
  // Park 5
  ['bush', -30, 118, 'all'], ['bushDetailed', -16, 112, 'normal'], ['bush', 24, 118, 'normal'],
  ['bushLarge', 40, 112, 'high'], ['flowerYellow', -34, 111, 'normal'], ['flowerPurple', 30, 120, 'normal'],
  // Waterfront
  ['bush', -100, -38.6, 'normal'], ['bushDetailed', -68, -38.6, 'normal'], ['bush', -42, -38.6, 'high'],
  ['bushDetailed', 42, -38.6, 'normal'], ['bushLarge', 68, -38.6, 'normal'], ['bush', 100, -38.6, 'normal'],
  // Median
  ['bush', -6, 149, 'normal'], ['bush', 5, 156, 'all'], ['bushDetailed', -5, 163, 'normal'],
  ['bush', 6, 170, 'normal'], ['bushLarge', -4, 177, 'high'], ['bush', 5, 184, 'normal'],
  ['bush', 0, 190, 'normal'], ['grassLarge', -7, 152, 'normal'], ['grassLarge', 6, 160, 'normal'],
  ['grassLarge', -6, 168, 'normal'], ['grassLarge', 5, 176, 'high'], ['flowerYellow', -1, 158, 'normal'],
  ['flowerPurple', 2, 166, 'normal'], ['flowerYellow', -1, 180, 'normal'], ['rockSmall', -7, 186, 'normal'],
  // Infield
  ['bush', 19, 160, 'normal'], ['bush', 30, 154, 'normal'], ['bushDetailed', 50, 154, 'all'],
  ['bushDetailed', 80, 154, 'all'], ['bush', 96, 154, 'normal'], ['bush', 109, 170, 'normal'],
  ['bush', 18, 174, 'normal'], ['bushLarge', 30, 178, 'normal'], ['bushLarge', 60, 183, 'normal'],
  ['bushLarge', 96, 183, 'normal'], ['grassLarge', 24, 168, 'normal'], ['grassLarge', 46, 153.5, 'high'],
  ['grassLarge', 72, 153.5, 'high'], ['grassLarge', 98, 170, 'normal'], ['flowerPurple', 20, 168, 'normal'],
  ['flowerYellow', 104, 164, 'normal'], ['rockSmall', 26, 180, 'normal'], ['rockSmall', 108, 178, 'high'],
  // Süd- und Oststreifen
  ['bush', 19, 194.3, 'normal'], ['bush', 33, 194.3, 'normal'], ['bushDetailed', 47, 194.3, 'normal'],
  ['bush', 61, 194.3, 'normal'], ['bushDetailed', 75, 194.3, 'normal'], ['bush', 89, 194.3, 'normal'],
  ['bushLarge', 103, 194.3, 'normal'], ['grassLarge', 14, 195.4, 'normal'], ['grassLarge', 40, 195.4, 'high'],
  ['bush', 122.9, 157, 'normal'], ['bush', 122.9, 171, 'normal'], ['bushDetailed', 122.9, 185, 'normal'],
  // Westlich des Drift-Geländes
  ['bush', -79.3, 156, 'normal'], ['bushDetailed', -79.3, 168, 'normal'], ['bush', -79.3, 180, 'normal'],
  ['bush', -104, 193.6, 'normal'], ['bush', -88, 193.6, 'normal'],
  ['bush', -116, 145, 'normal'], ['bushDetailed', -106, 145, 'normal'],
  ['bushLarge', -116, 168, 'high'], ['bush', -118, 187, 'normal'],
];
for (const [model, x, z, density] of smallNature) addGreenery(model, x, z, density);

// Zusätzliche Blumen und Büsche an den Rändern der sechs Stadtparks
const parkFlowers: Array<[string, number, number, GtaEnvDensity]> = [
  ['flowerYellow', -42, 41.2, 'normal'], ['flowerPurple', -12, 50.4, 'normal'], ['bush', -42, 50, 'normal'], ['bushDetailed', -11.5, 42, 'normal'],
  ['flowerPurple', 42.5, 41.2, 'normal'], ['flowerYellow', 14, 50.4, 'normal'], ['bushDetailed', 42.6, 50.2, 'normal'], ['bush', 14, 41.4, 'normal'],
  ['flowerYellow', -42, 71.4, 'normal'], ['flowerPurple', -13, 71.6, 'normal'], ['bush', -42.4, 88.4, 'normal'], ['bushDetailed', -13.2, 88.2, 'normal'],
  ['flowerPurple', 42.4, 71.4, 'normal'], ['flowerYellow', 14, 71.6, 'normal'], ['bush', 42.4, 88.4, 'normal'], ['bushDetailed', 14, 88.2, 'normal'],
  ['flowerYellow', -42, 110.6, 'high'], ['flowerPurple', -14, 120.2, 'normal'], ['bush', 13, 110.8, 'normal'],
  ['flowerPurple', 41, 110.8, 'normal'], ['flowerYellow', 14, 119.8, 'high'],
];
for (const [model, x, z, density] of parkFlowers) addGreenery(model, x, z, density);

// Grüne Randstreifen: Büsche, Gras und Steine
for (const side of [-1, 1] as const) {
  const x = side * 116.5;
  [-30, -12, 20, 42, 62, 96, 112].forEach((z, i) => {
    const model = i % 4 === 0 ? 'bushLarge' : i % 4 === 1 ? 'bush' : i % 4 === 2 ? 'grassLarge' : 'rockSmall';
    addGreenery(model, x + (side === -1 ? 2.2 : -2.2), z + 2.4, i % 2 === 0 ? 'normal' : 'high');
  });
}

export const GTA_ENV_GREENERY: GtaEnvPlacement[] = greenery;

/* -------------------------------------------------------------------------- */
/* Props: Kegel, Barrieren, Zäune, Schilder, Container, Poller, Reifenstapel  */
/* -------------------------------------------------------------------------- */

const props: GtaEnvPlacement[] = [];
const addProp = (model: string, x: number, z: number, rotation = 0, density: GtaEnvDensity = 'normal', opts: Partial<GtaEnvPlacement> = {}) => {
  props.push(makePlacement('prop', model, x, z, { rotation, density, ...opts }));
};

// Absperrkegel: Garagen-Vorplatz, Diner, Zufahrten, Boxengasse
for (const [x, z] of [
  [-28.4, 9.5], [-25.2, 9.5], [-11.6, 9.3],
  [12.0, 9.4], [26.0, 9.4],
  [-47.4, 137.5], [-47.4, 140.6], [-32.6, 137.5], [-32.6, 140.6],
  [-47.8, 147.8], [-32.2, 147.8],
  [57.6, 137.6], [70.4, 137.6], [57.6, 140.6], [70.4, 140.6],
  [57.4, 141.6], [70.6, 141.6],
] as const) {
  addProp('cone', x, z, 0, 'all');
}
for (let i = 0; i < 6; i++) addProp('cone', 44 + i * 8, 158.9, 0, 'normal');

// Kunststoff-Barrieren (Kenney Roads) an Zufahrten und als Boxenmauer
for (const [x, z, rot, density] of [
  [-48.2, 138.4, Math.PI / 2, 'all'], [-48.2, 140.8, Math.PI / 2, 'normal'],
  [-31.8, 138.4, Math.PI / 2, 'all'], [-31.8, 140.8, Math.PI / 2, 'normal'],
  [-47.4, 147.4, 0, 'normal'], [-32.6, 147.4, 0, 'normal'],
  [57.2, 138.4, Math.PI / 2, 'all'], [57.2, 141.0, Math.PI / 2, 'normal'],
  [70.8, 138.4, Math.PI / 2, 'all'], [70.8, 141.0, Math.PI / 2, 'normal'],
] as const) {
  addProp('barrier', x, z, rot, density);
}
for (let i = 0; i < 14; i++) addProp('barrier', 42 + i * 3.3, 157.4, 0, i % 3 === 0 ? 'all' : 'normal');

// Bauzäune an Industriehalle und Depot
for (let i = 0; i < 5; i++) addProp('constructionFence', -82.2, 152 + i * 3.25, Math.PI / 2, i % 2 === 0 ? 'normal' : 'high');
for (let i = 0; i < 4; i++) addProp('constructionFence', -106 + i * 3.25, 179.2, 0, i % 2 === 0 ? 'normal' : 'high');
for (let i = 0; i < 3; i++) addProp('constructionFence', 8 + i * 3.25, 195.2, 0, 'high');

// Holzzäune als Parkbegrenzung
for (let i = 0; i < 4; i++) addProp('fencePlanks', -41 + i * 3.0, 39.0, 0, 'normal');
for (let i = 0; i < 4; i++) addProp('fencePlanks', 17 + i * 3.0, 39.0, 0, 'normal');
for (let i = 0; i < 3; i++) addProp('fencePlanks', 42.2, 41 + i * 3.0, Math.PI / 2, 'high');

// Schilder
for (const [model, x, z, rot, density] of [
  ['signStreet', 7.0, 25.5, -Math.PI / 2, 'all'],
  ['signStreet', -7.0, 42.0, Math.PI / 2, 'normal'],
  ['signStreet', 7.0, 66.0, -Math.PI / 2, 'normal'],
  ['signStreet', -7.0, 95.0, Math.PI / 2, 'normal'],
  ['signStreet', 7.0, 112.0, -Math.PI / 2, 'all'],
  ['signStreet', -37.0, 7.2, 0, 'normal'],
  ['signStreet', 37.0, -7.2, Math.PI, 'normal'],
  ['signWarning', -50.6, 138.8, Math.PI / 2, 'all'],
  ['signWarning', 73.6, 138.8, -Math.PI / 2, 'all'],
  ['signWarning', -50.6, 146.2, Math.PI / 2, 'normal'],
  ['signStop', 55.6, 140.8, 0, 'normal'],
  ['signStop', -51.4, 144.2, 0, 'normal'],
  ['signHighway', -55.8, 141.0, Math.PI / 2, 'normal'],
  ['signHighway', 76.2, 141.0, -Math.PI / 2, 'normal'],
  ['woodSign', -49.2, 146.6, 0, 'all'],
  ['woodSign', 55.0, 141.4, -Math.PI / 2, 'all'],
  ['woodSign', -44.5, 40.2, 0, 'normal'],
] as const) {
  addProp(model, x, z, rot, density);
}

// Müllcontainer
addProp('dumpster', 29.6, 21.0, 0.15, 'normal');
addProp('dumpster', -81.2, 178.8, Math.PI / 2, 'normal');
addProp('dumpster', 38.2, 159.3, 0, 'all');
addProp('dumpster', 61.5, 178.6, 0.1, 'normal');

// Strommasten am Westrand der Süd-Zone
for (const z of [150, 170, 190]) addProp('powerPole', -120.5, z, 0, 'normal');

// Poller vor Garage und Diner
for (const x of [-27.6, -25.0, -22.4, -19.8, -17.2, -14.6, -12.0]) addProp('bollard', x, 9.35, 0, 'all');
for (const x of [12.2, 14.8, 17.4, 20.0, 22.6, 25.2]) addProp('bollard', x, 9.35, 0, 'normal');

export const GTA_ENV_PROPS: GtaEnvPlacement[] = props;

/** Reifenstapel (werden als InstancedMesh aus echten Torus-Reifen gebaut). */
export interface GtaEnvTireStack {
  x: number;
  z: number;
  tires: number;
  density: GtaEnvDensity;
}

export const GTA_ENV_TIRE_STACKS: GtaEnvTireStack[] = [
  // Drift-Gelände: außerhalb der Reifenwände (Fahrfläche bleibt frei)
  { x: -66, z: 146.1, tires: 3, density: 'all' },
  { x: -58, z: 146.1, tires: 2, density: 'normal' },
  { x: -24, z: 146.1, tires: 3, density: 'normal' },
  { x: -14, z: 146.1, tires: 2, density: 'high' },
  { x: -66, z: 191.8, tires: 3, density: 'normal' },
  { x: -56, z: 191.8, tires: 2, density: 'normal' },
  { x: -40, z: 191.8, tires: 3, density: 'all' },
  { x: -26, z: 191.8, tires: 2, density: 'normal' },
  { x: -14, z: 191.8, tires: 3, density: 'high' },
  { x: -72.0, z: 164, tires: 2, density: 'normal' },
  { x: -72.0, z: 178, tires: 2, density: 'normal' },
  // Boxengasse / Infield
  { x: 39.5, z: 159.2, tires: 3, density: 'all' },
  { x: 89.5, z: 159.2, tires: 3, density: 'all' },
  { x: 62, z: 159.2, tires: 2, density: 'normal' },
  { x: 30.5, z: 157.2, tires: 2, density: 'normal' },
  { x: 104, z: 157.2, tires: 2, density: 'normal' },
  { x: 36, z: 177, tires: 3, density: 'normal' },
  { x: 96, z: 177, tires: 2, density: 'high' },
  { x: 45, z: 178.4, tires: 2, density: 'normal' },
  { x: 56, z: 179, tires: 2, density: 'normal' },
  // Paddock neben den Team-Zelten
  { x: 40.6, z: 166.6, tires: 3, density: 'normal' },
  { x: 89.2, z: 166.6, tires: 2, density: 'normal' },
  // Grünstreifen hinter der Leitplanke
  { x: 10.5, z: 195.0, tires: 2, density: 'normal' },
  { x: 62, z: 195.0, tires: 2, density: 'normal' },
  { x: 114, z: 195.0, tires: 3, density: 'normal' },
];

/** Gelbe Poller (eigene Zylinder-Geometrie, kein Box-Platzhalter). */
export interface GtaEnvBollard {
  x: number;
  z: number;
}

export const GTA_ENV_BOLLARDS: GtaEnvBollard[] = GTA_ENV_PROPS.filter((p) => p.model === 'bollard').map((p) => ({ x: p.x, z: p.z }));
