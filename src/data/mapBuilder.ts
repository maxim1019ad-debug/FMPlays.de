/**
 * Generisches Map-Builder-Schema (Roblox-Style) für ALLE Spiele auf FMPlays.de.
 * Eine Map besteht aus einem gameId + einer Liste von Objekten auf einem Grid.
 * Jedes Spiel kann dieselbe Struktur lesen und in seine eigene Spielwelt übersetzen.
 */

export type BuilderObjectType =
  | 'start'
  | 'finish'
  | 'platform'
  | 'block'
  | 'ramp'
  | 'train'
  | 'barrier'
  | 'coin'
  | 'boost'
  | 'deco';

export interface BuilderObject {
  id: string;
  type: BuilderObjectType;
  /** Grid-Spalte (0 .. cols-1) */
  x: number;
  /** Grid-Zeile (0 .. rows-1) */
  y: number;
  /** Rotation in 90°-Schritten (0..3) */
  rot: 0 | 1 | 2 | 3;
}

export interface CustomMapDefinition {
  id: string;
  name: string;
  gameId: string;
  schemaVersion: 1;
  cols: number;
  rows: number;
  objects: BuilderObject[];
  updatedAt: number;
}

export interface BuilderGameSpec {
  id: string;
  name: string;
  shortName: string;
  statusLabel: string;
  accentHex: string;
  skyHex: string;
  floorHex: string;
  playerGlyph: string;
  /** Kurzer Hinweis, wie die Map an das Spiel angebunden ist */
  integration: string;
  starterHint: string;
}

export const MAP_BUILDER_GAMES: BuilderGameSpec[] = [
  {
    id: 'subway-surfers-fm',
    name: 'Subway Surfers: FM',
    shortName: 'Subway Surfers',
    statusLabel: 'Live angebunden',
    accentHex: '#38bdf8',
    skyHex: '#0b1628',
    floorHex: '#132238',
    playerGlyph: '🏃',
    integration:
      'Subway Surfers liest das Schema v1 direkt: Züge, Barrieren, Rampen, Münzen & Boosts werden in Gleis-Wellen übersetzt.',
    starterHint: 'Baue eine Teststrecke mit Zügen, Rampen und Münzen.',
  },
  {
    id: 'fm-motocross',
    name: 'FM Motocross',
    shortName: 'FM Motocross',
    statusLabel: 'Anbindbar',
    accentHex: '#f97316',
    skyHex: '#1a1208',
    floorHex: '#2a1c0e',
    playerGlyph: '🏍️',
    integration:
      'FM Motocross kann Rampen, Plattformen und Boost-Pads direkt aus derselben Map-Definition laden.',
    starterHint: 'Setze Rampen und Sprünge für eine Motocross-Strecke.',
  },
  {
    id: 'fm-obby',
    name: 'FM Obby',
    shortName: 'FM Obby',
    statusLabel: 'Anbindbar',
    accentHex: '#a855f7',
    skyHex: '#160b26',
    floorHex: '#241238',
    playerGlyph: '🧍',
    integration:
      'FM Obby nutzt Plattformen, Blöcke und das Ziel aus dem gemeinsamen Schema v1.',
    starterHint: 'Baue einen Parkour mit Plattformen und einem Ziel.',
  },
  {
    id: 'fm-racing',
    name: 'FM Racing',
    shortName: 'FM Racing',
    statusLabel: 'Anbindbar',
    accentHex: '#22c55e',
    skyHex: '#071a12',
    floorHex: '#0d2a1c',
    playerGlyph: '🏎️',
    integration:
      'FM Racing kann Barrieren, Boost-Pads und das Ziel aus demselben Map-Format übernehmen.',
    starterHint: 'Markiere eine Rennstrecke mit Barrieren und Boost-Pads.',
  },
];

export function getBuilderGame(gameId: string): BuilderGameSpec {
  return MAP_BUILDER_GAMES.find((g) => g.id === gameId) ?? MAP_BUILDER_GAMES[0];
}

export interface BuilderObjectSpec {
  type: BuilderObjectType;
  label: string;
  color: string;
  border: string;
  glyph: string;
  solid: boolean;
  collectible?: boolean;
  isStart?: boolean;
  isFinish?: boolean;
  description: string;
}

export const BUILDER_OBJECT_TYPES: BuilderObjectSpec[] = [
  { type: 'start', label: 'Start', color: '#16a34a', border: '#86efac', glyph: '▶', solid: false, isStart: true, description: 'Spawnpunkt im Test' },
  { type: 'finish', label: 'Ziel', color: '#ca8a04', border: '#fde047', glyph: '★', solid: false, isFinish: true, description: 'Ziel im Test' },
  { type: 'platform', label: 'Plattform', color: '#475569', border: '#94a3b8', glyph: '▬', solid: false, description: 'Begehbare Fläche' },
  { type: 'block', label: 'Block', color: '#334155', border: '#cbd5e1', glyph: '■', solid: true, description: 'Solides Hindernis' },
  { type: 'ramp', label: 'Rampe', color: '#0891b2', border: '#67e8f9', glyph: '◢', solid: false, description: 'Sprung-Rampe' },
  { type: 'train', label: 'Zug', color: '#b91c1c', border: '#fca5a5', glyph: '▣', solid: true, description: 'Zug-Waggon' },
  { type: 'barrier', label: 'Barrikade', color: '#c2410c', border: '#fdba74', glyph: '╫', solid: true, description: 'Absperrung' },
  { type: 'coin', label: 'Münze', color: '#eab308', border: '#fef08a', glyph: '●', solid: false, collectible: true, description: 'Sammel-Münze' },
  { type: 'boost', label: 'Boost', color: '#7c3aed', border: '#c4b5fd', glyph: '⚡', solid: false, collectible: true, description: 'Boost-Pad' },
  { type: 'deco', label: 'Deko', color: '#db2777', border: '#f9a8d4', glyph: '✦', solid: false, description: 'Dekoration' },
];

export function getBuilderObjectSpec(type: BuilderObjectType): BuilderObjectSpec {
  return BUILDER_OBJECT_TYPES.find((o) => o.type === type) ?? BUILDER_OBJECT_TYPES[3];
}

export const BUILDER_COLS = 12;
export const BUILDER_ROWS = 9;
export const CUSTOM_MAPS_STORAGE_KEY = 'fmplays_custom_maps_v1';

let builderIdCounter = 1;
export function createBuilderObjectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `obj_${crypto.randomUUID().slice(0, 8)}`;
  }
  builderIdCounter += 1;
  return `obj_${Date.now().toString(36)}_${builderIdCounter}`;
}

export function createBuilderObject(
  type: BuilderObjectType,
  x: number,
  y: number,
  rot: 0 | 1 | 2 | 3 = 0,
): BuilderObject {
  return { id: createBuilderObjectId(), type, x, y, rot };
}

export function createEmptyMap(gameId: string = MAP_BUILDER_GAMES[0].id): CustomMapDefinition {
  return {
    id: '',
    name: 'Meine Map',
    gameId: getBuilderGame(gameId).id,
    schemaVersion: 1,
    cols: BUILDER_COLS,
    rows: BUILDER_ROWS,
    objects: [
      createBuilderObject('start', 1, BUILDER_ROWS - 2, 0),
      createBuilderObject('finish', BUILDER_COLS - 2, 1, 0),
    ],
    updatedAt: 0,
  };
}

export function createSampleMap(gameId: string = MAP_BUILDER_GAMES[0].id): CustomMapDefinition {
  const spec = getBuilderGame(gameId);
  const objs: BuilderObject[] = [
    createBuilderObject('start', 1, 7, 0),
    createBuilderObject('platform', 2, 7, 0),
    createBuilderObject('platform', 3, 7, 0),
    createBuilderObject('ramp', 4, 7, 0),
    createBuilderObject('coin', 3, 6, 0),
    createBuilderObject('coin', 4, 6, 0),
    createBuilderObject('coin', 5, 5, 0),
    createBuilderObject('boost', 5, 6, 0),
    createBuilderObject('train', 6, 7, 0),
    createBuilderObject('barrier', 5, 4, 1),
    createBuilderObject('block', 7, 5, 0),
    createBuilderObject('coin', 8, 4, 0),
    createBuilderObject('deco', 9, 7, 0),
    createBuilderObject('finish', 10, 1, 0),
  ];
  return {
    id: '',
    name: `Beispiel · ${spec.shortName}`,
    gameId: spec.id,
    schemaVersion: 1,
    cols: BUILDER_COLS,
    rows: BUILDER_ROWS,
    objects: objs,
    updatedAt: 0,
  };
}

export function normalizeBuilderObject(raw: unknown): BuilderObject | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const type = BUILDER_OBJECT_TYPES.some((t) => t.type === o.type)
    ? (o.type as BuilderObjectType)
    : null;
  if (!type) return null;
  const x = typeof o.x === 'number' && Number.isFinite(o.x) ? Math.round(o.x) : -1;
  const y = typeof o.y === 'number' && Number.isFinite(o.y) ? Math.round(o.y) : -1;
  if (x < 0 || x >= 64 || y < 0 || y >= 64) return null;
  const rot = o.rot === 1 || o.rot === 2 || o.rot === 3 ? o.rot : 0;
  return {
    id: typeof o.id === 'string' && o.id ? o.id : createBuilderObjectId(),
    type,
    x,
    y,
    rot,
  };
}

export function normalizeCustomMap(raw: unknown): CustomMapDefinition | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== 'string' || !m.id) return null;
  const gameSpec = MAP_BUILDER_GAMES.find((g) => g.id === m.gameId);
  if (!gameSpec) return null;
  const cols = typeof m.cols === 'number' && Number.isFinite(m.cols)
    ? Math.max(4, Math.min(16, Math.round(m.cols)))
    : BUILDER_COLS;
  const rows = typeof m.rows === 'number' && Number.isFinite(m.rows)
    ? Math.max(4, Math.min(12, Math.round(m.rows)))
    : BUILDER_ROWS;
  const seen = new Set<number>();
  const objects: BuilderObject[] = [];
  if (Array.isArray(m.objects)) {
    for (const rawObj of m.objects) {
      const obj = normalizeBuilderObject(rawObj);
      if (!obj) continue;
      if (obj.x >= cols || obj.y >= rows) continue;
      const cellKey = obj.y * cols + obj.x;
      if (seen.has(cellKey)) continue;
      seen.add(cellKey);
      objects.push(obj);
    }
  }
  return {
    id: m.id,
    name:
      typeof m.name === 'string' && m.name.trim()
        ? m.name.trim().slice(0, 32)
        : 'Unbenannte Map',
    gameId: gameSpec.id,
    schemaVersion: 1,
    cols,
    rows,
    objects,
    updatedAt:
      typeof m.updatedAt === 'number' && Number.isFinite(m.updatedAt) ? m.updatedAt : Date.now(),
  };
}

export function normalizeCustomMaps(raw: unknown): CustomMapDefinition[] {
  if (!Array.isArray(raw)) return [];
  const result: CustomMapDefinition[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    const map = normalizeCustomMap(item);
    if (!map || ids.has(map.id)) continue;
    ids.add(map.id);
    result.push(map);
  }
  return result;
}

export function loadCustomMaps(): CustomMapDefinition[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_MAPS_STORAGE_KEY);
    if (!raw) return [];
    return normalizeCustomMaps(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function persistCustomMaps(maps: CustomMapDefinition[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(CUSTOM_MAPS_STORAGE_KEY, JSON.stringify(maps));
    return true;
  } catch {
    return false;
  }
}

export interface BuilderTestMoveResult {
  blocked: boolean;
  won: boolean;
  collectedId: string | null;
}

/** Reine Test-Logik: prüft einen Schritt im Map-Test (für alle Spiele identisch). */
export function resolveBuilderTestStep(
  objects: readonly BuilderObject[],
  targetX: number,
  targetY: number,
  cols: number,
  rows: number,
): BuilderTestMoveResult {
  if (targetX < 0 || targetY < 0 || targetX >= cols || targetY >= rows) {
    return { blocked: true, won: false, collectedId: null };
  }
  const target = objects.find((o) => o.x === targetX && o.y === targetY);
  if (!target) return { blocked: false, won: false, collectedId: null };
  const spec = getBuilderObjectSpec(target.type);
  if (spec.solid) return { blocked: true, won: false, collectedId: null };
  if (spec.collectible) return { blocked: false, won: false, collectedId: target.id };
  if (spec.isFinish) return { blocked: false, won: true, collectedId: null };
  return { blocked: false, won: false, collectedId: null };
}
