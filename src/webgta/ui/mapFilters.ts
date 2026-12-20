/**
 * Karten-Filter, Legende und Suche (v7.0).
 * Reine Daten/Logik ohne DOM – von großer Karte, Pause-Karte, Handy-Karte und Minimap genutzt.
 * Die Auswahl der Filter bleibt im Browser (localStorage) gespeichert.
 */

export type MapFilterId =
  | 'shops'
  | 'companies'
  | 'jobs'
  | 'races'
  | 'leisure'
  | 'collect'
  | 'festivals'
  | 'homes'
  | 'gangs'
  | 'police'
  | 'industrie'
  | 'turniere'
  | 'umland';

export interface MapFilterDef {
  id: MapFilterId;
  label: string;
  /** Einfaches Symbol für Schalter und Legende. */
  icon: string;
  color: string;
  /** Eigene Form im Farbenblind-Modus (nicht nur Farbe, ab v8.5). */
  colorblindShape: 'square' | 'diamond' | 'flag' | 'circle' | 'star' | 'cross' | 'triangle' | 'house' | 'chevron' | 'shield' | 'hex' | 'pentagon' | 'mountain';
  /** Kontrastreichere Ersatzfarbe für den Farbenblind-Modus. */
  colorblindColor: string;
}

/** Reihenfolge der Schalter und Legenden-Einträge (wie im Menü gewünscht). */
export const MAP_FILTER_DEFS: readonly MapFilterDef[] = [
  { id: 'shops', label: 'Läden', icon: '▣', color: '#ff9d5c', colorblindShape: 'square', colorblindColor: '#e69f00' },
  { id: 'jobs', label: 'Jobs', icon: '◆', color: '#4be3ff', colorblindShape: 'diamond', colorblindColor: '#56b4e9' },
  { id: 'races', label: 'Rennen', icon: '⚑', color: '#ffd23f', colorblindShape: 'flag', colorblindColor: '#f0e442' },
  { id: 'leisure', label: 'Freizeit', icon: '⚽', color: '#b388ff', colorblindShape: 'circle', colorblindColor: '#cc79a7' },
  { id: 'collect', label: 'Sammeln', icon: '●', color: '#7dffb2', colorblindShape: 'cross', colorblindColor: '#009e73' },
  { id: 'festivals', label: 'Feste', icon: '✦', color: '#ff6f91', colorblindShape: 'star', colorblindColor: '#d55e00' },
  { id: 'companies', label: 'Firmen', icon: '$', color: '#5cffa8', colorblindShape: 'triangle', colorblindColor: '#0072b2' },
  { id: 'homes', label: 'Wohnungen', icon: '⌂', color: '#7dffb2', colorblindShape: 'house', colorblindColor: '#009e73' },
  { id: 'gangs', label: 'Banden', icon: '⚔', color: '#ff8a3d', colorblindShape: 'chevron', colorblindColor: '#d55e00' },
  { id: 'police', label: 'Polizei', icon: '★', color: '#4f8cff', colorblindShape: 'shield', colorblindColor: '#0072b2' },
  { id: 'industrie', label: 'Industrie', icon: '⚙', color: '#ff8a3d', colorblindShape: 'hex', colorblindColor: '#8c564b' },
  { id: 'turniere', label: 'Turniere', icon: '🏆', color: '#ffd23f', colorblindShape: 'pentagon', colorblindColor: '#e6a100' },
  { id: 'umland', label: 'Umland', icon: '🌲', color: '#9be26a', colorblindShape: 'mountain', colorblindColor: '#4e8f6a' },
];

/** Symbol und Farbe eines Kartenfilters – im Farbenblind-Modus mit eigener Form und Palette. */
export function filterMarkerStyle(
  filter: MapFilterDef,
  colorblind: boolean,
): { icon: string; color: string; shape: MapFilterDef['colorblindShape'] } {
  return colorblind
    ? { icon: filter.icon, color: filter.colorblindColor, shape: filter.colorblindShape }
    : { icon: filter.icon, color: filter.color, shape: filter.colorblindShape };
}

export type MapFilterState = Record<MapFilterId, boolean>;

export const MAP_FILTER_STORAGE_KEY = 'webgta.mapFilters.v1';

export function defaultMapFilters(): MapFilterState {
  return {
    shops: true,
    companies: true,
    jobs: true,
    races: true,
    leisure: true,
    collect: true,
    festivals: true,
    homes: true,
    gangs: true,
    police: true,
    industrie: true,
    turniere: true,
    umland: true,
  };
}

/** Bereinigt eine gespeicherte Filter-Auswahl (unbekannte Werte = Standard an). */
export function sanitizeMapFilters(raw: unknown): MapFilterState {
  const out = defaultMapFilters();
  if (typeof raw !== 'object' || raw === null) return out;
  const record = raw as Record<string, unknown>;
  for (const def of MAP_FILTER_DEFS) {
    if (typeof record[def.id] === 'boolean') out[def.id] = record[def.id] as boolean;
  }
  return out;
}

function storageOrNull(): Storage | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? (globalThis as { localStorage?: Storage }).localStorage ?? null
      : null;
  } catch {
    return null;
  }
}

export function loadMapFilters(storage: Pick<Storage, 'getItem'> | null = storageOrNull()): MapFilterState {
  if (!storage) return defaultMapFilters();
  try {
    const raw = storage.getItem(MAP_FILTER_STORAGE_KEY);
    if (!raw) return defaultMapFilters();
    return sanitizeMapFilters(JSON.parse(raw));
  } catch {
    return defaultMapFilters();
  }
}

export function saveMapFilters(
  state: MapFilterState,
  storage: Pick<Storage, 'setItem'> | null = storageOrNull(),
): void {
  if (!storage) return;
  try {
    storage.setItem(MAP_FILTER_STORAGE_KEY, JSON.stringify(sanitizeMapFilters(state)));
  } catch {
    // Speicher voll oder gesperrt – Filter gelten weiter für die laufende Sitzung.
  }
}

export type MapSearchCategory = MapFilterId | 'mission' | 'waypoint' | 'poi';

/** Kartenmarker für Startorte/Aktivitäten; optional mit eigenem Filter (z. B. Industrie). */
export interface JobMapMarker {
  x: number;
  z: number;
  color: string;
  label: string;
  category?: MapFilterId;
  icon?: string;
  sublabel?: string;
}

export interface MapSearchEntry {
  label: string;
  x: number;
  z: number;
  category: MapSearchCategory;
  icon: string;
  color?: string;
  sublabel?: string;
}

/** Filter-Kategorie eines Sucheintrags (Missionen, Wegpunkt und übrige POIs bleiben immer sichtbar). */
export function isEntryVisible(entry: MapSearchEntry, filters: MapFilterState): boolean {
  if (entry.category === 'mission' || entry.category === 'waypoint' || entry.category === 'poi') return true;
  return filters[entry.category] !== false;
}

/** Einfache Namenssuche (Groß-/Kleinschreibung egal, Teiltreffer). */
export function searchMapEntries(
  entries: readonly MapSearchEntry[],
  query: string,
  limit = 12,
): MapSearchEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const starts: MapSearchEntry[] = [];
  const contains: MapSearchEntry[] = [];
  for (const entry of entries) {
    const label = entry.label.toLowerCase();
    if (label.startsWith(needle)) starts.push(entry);
    else if (label.includes(needle)) contains.push(entry);
    if (starts.length + contains.length >= limit * 3) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

export function filterIcon(category: MapSearchCategory): string {
  const def = MAP_FILTER_DEFS.find((entry) => entry.id === category);
  if (def) return def.icon;
  if (category === 'mission') return '★';
  if (category === 'waypoint') return '⚑';
  return '●';
}

export function filterLabel(category: MapSearchCategory): string {
  const def = MAP_FILTER_DEFS.find((entry) => entry.id === category);
  if (def) return def.label;
  if (category === 'mission') return 'Mission';
  if (category === 'waypoint') return 'Wegpunkt';
  return 'Ort';
}
