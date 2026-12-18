/**
 * Zuordnung der Gebäudetypen aus dem Stadtplan (cityPlan.ts) zu echten 3D-Gebäude-Modellen.
 *
 * Alle Modelle stammen von Mint (https://mint.gg), stehen unter CC0 1.0 und wurden ohne Login
 * als GLB mit eingebetteten PBR-Texturen (Diffuse, ORM, Normal) geladen. Die Texturen wurden
 * für die mobile Nutzung auf 1024 px (Diffuse/Normal) bzw. 512 px (ORM) verkleinert.
 * Dateien liegen unter /assets/webgta/buildings/<typ>.glb, Nachweis in NOTICE.md.
 *
 * Gebäudetypen ohne Eintrag hier (derzeit `chimney` und `tank`) haben kein realistisches,
 * frei nutzbares Modell gefunden und nutzen weiter die prozedurale Lösung in buildings.ts.
 */

export interface RealBuildingModelInfo {
  /** Dateiname unter /assets/webgta/buildings/. */
  file: string;
  /** Quellseite des Modells (dort steht die CC0-1.0-Lizenz). */
  sourceUrl: string;
  /** Name des Modells bei der Quelle. */
  title: string;
}

export const REAL_BUILDING_SOURCE = 'Mint (mint.gg)';
export const REAL_BUILDING_LICENSE = 'CC0 1.0';

function mint(slug: string, title: string): RealBuildingModelInfo {
  return {
    file: `buildings/${slug.replace(/-/g, '_')}.glb`,
    sourceUrl: `https://mint.gg/free-3d-models/${slug}`,
    title,
  };
}

/**
 * Schlüssel = Gebäudetyp aus dem Stadtplan (BuildingSpec.key),
 * Datei = public/assets/webgta/buildings/<typ>.glb (gleicher Name wie der Typ).
 */
export const REAL_BUILDING_MODELS: Readonly<Record<string, RealBuildingModelInfo>> = {
  // Hochhäuser (Neon Heights)
  'skyscraper-a': { ...mint('glass-skyscraper-tower', 'Glass Skyscraper Tower'), file: 'buildings/skyscraper-a.glb' },
  'skyscraper-b': { ...mint('modern-office-skyscraper', 'Modern Office Skyscraper'), file: 'buildings/skyscraper-b.glb' },
  'skyscraper-c': { ...mint('art-deco-skyscraper', 'Art Deco Skyscraper'), file: 'buildings/skyscraper-c.glb' },
  // Geschäfts-/Wohnblöcke
  'commercial-a': { ...mint('mid-rise-office-building', 'Mid-Rise Office Building'), file: 'buildings/commercial-a.glb' },
  'commercial-b': { ...mint('modern-office-building', 'Modern Office Building'), file: 'buildings/commercial-b.glb' },
  'commercial-c': { ...mint('modern-apartment-building', 'Modern Apartment Building'), file: 'buildings/commercial-c.glb' },
  'commercial-d': { ...mint('brick-apartment-building', 'Brick Apartment Building'), file: 'buildings/commercial-d.glb' },
  'commercial-e': { ...mint('hospital-building', 'Hospital Building'), file: 'buildings/commercial-e.glb' },
  'commercial-f': { ...mint('police-station-building', 'Police Station Building'), file: 'buildings/commercial-f.glb' },
  'commercial-g': { ...mint('hotel-building', 'Hotel Building'), file: 'buildings/commercial-g.glb' },
  'commercial-h': { ...mint('city-block-corner-building', 'City Block Corner Building'), file: 'buildings/commercial-h.glb' },
  // Wohnhäuser (Palmenhain)
  'house-a': { ...mint('modern-house', 'Modern House'), file: 'buildings/house-a.glb' },
  'house-b': { ...mint('modern-bungalow-house', 'Modern Bungalow House'), file: 'buildings/house-b.glb' },
  'house-c': { ...mint('suburban-family-house', 'Suburban Family House'), file: 'buildings/house-c.glb' },
  'house-d': { ...mint('brick-bungalow-house', 'Brick Bungalow House'), file: 'buildings/house-d.glb' },
  'house-e': { ...mint('cape-cod-house', 'Cape Cod House'), file: 'buildings/house-e.glb' },
  'house-f': { ...mint('ranch-style-house', 'Ranch Style House'), file: 'buildings/house-f.glb' },
  'house-g': { ...mint('three-storey-house', 'Three-Storey House'), file: 'buildings/house-g.glb' },
  'house-h': { ...mint('mediterranean-villa', 'Mediterranean Villa'), file: 'buildings/house-h.glb' },
  'house-i': { ...mint('modern-minimalist-villa', 'Modern Minimalist Villa'), file: 'buildings/house-i.glb' },
  'house-j': { ...mint('scandinavian-modern-house', 'Scandinavian Modern House'), file: 'buildings/house-j.glb' },
  // Strandhäuser (Lagunenbucht)
  'house-k': { ...mint('beach-house-on-stilts', 'Beach House on Stilts'), file: 'buildings/house-k.glb' },
  'house-l': { ...mint('mid-century-modern-house', 'Mid-Century Modern House'), file: 'buildings/house-l.glb' },
  // Industrie / Hafen (Eisenkai)
  'industrial-a': { ...mint('industrial-metal-warehouse', 'Industrial Metal Warehouse'), file: 'buildings/industrial-a.glb' },
  'industrial-b': { ...mint('industrial-factory-building', 'Industrial Factory Building'), file: 'buildings/industrial-b.glb' },
  'industrial-c': { ...mint('modern-factory-building', 'Modern Factory Building'), file: 'buildings/industrial-c.glb' },
  'industrial-d': { ...mint('abandoned-warehouse-building', 'Abandoned Warehouse Building'), file: 'buildings/industrial-d.glb' },
  'industrial-e': { ...mint('aircraft-hangar', 'Aircraft Hangar'), file: 'buildings/industrial-e.glb' },
  'industrial-f': { ...mint('abandoned-factory-building', 'Abandoned Factory Building'), file: 'buildings/industrial-f.glb' },
  'water-tower': { ...mint('metal-water-tower', 'Metal Water Tower'), file: 'buildings/water-tower.glb' },
  // Seecontainer (Stapel am Kai)
  container: { ...mint('shipping-container', 'Shipping Container'), file: 'buildings/container.glb' },
};

/** Gebäudetypen, für die es bewusst kein Modell gibt (prozeduraler Fallback bleibt aktiv). */
export const PROCEDURAL_BUILDING_KEYS: readonly string[] = ['chimney', 'tank'];

/** Präfix der Modellschlüssel in der AssetLibrary (MODEL_FILES). */
export const BUILDING_ASSET_PREFIX = 'bld-';

/** Liefert den AssetLibrary-Schlüssel (`bld-<typ>`) für einen Gebäudetyp oder null. */
export function realBuildingAssetKey(key: string): string | null {
  return Object.prototype.hasOwnProperty.call(REAL_BUILDING_MODELS, key) ? `${BUILDING_ASSET_PREFIX}${key}` : null;
}

/** AssetLibrary-Einträge für alle echten Gebäude-Modelle. */
export function realBuildingModelFiles(): Record<string, { path: string; category: 'building'; real: true }> {
  const out: Record<string, { path: string; category: 'building'; real: true }> = {};
  for (const [key, info] of Object.entries(REAL_BUILDING_MODELS)) {
    out[`${BUILDING_ASSET_PREFIX}${key}`] = { path: info.file, category: 'building', real: true };
  }
  return out;
}

/**
 * Liefert den Asset-Schlüssel des vollen Modells (`bld-<typ>`), wenn es geladen ist.
 * Die leichte Fern-LOD heißt `bld-<typ>-lod` und wird im Chunk-Builder parallel instanziert;
 * die Welt schaltet je Chunk zwischen beiden um (setChunkLod).
 */
export function buildingAssetKeyFor(key: string, hasTemplate: (assetKey: string) => boolean): string | null {
  const base = realBuildingAssetKey(key);
  if (!base) return null;
  return hasTemplate(base) ? base : null;
}

/** Asset-Schlüssel der leichten Fern-LOD zu einem Gebäude-Asset (oder null). */
export function buildingLodAssetKey(baseAssetKey: string): string | null {
  return baseAssetKey.startsWith(BUILDING_ASSET_PREFIX) && !baseAssetKey.endsWith('-lod') ? `${baseAssetKey}-lod` : null;
}
