/**
 * CC0-Umgebungs-Assets für GTA FM (alle Dateien lokal unter `public/assets/gta/`).
 *
 * - Gebäude: Kenney City Kits (Commercial, Industrial, Suburban), CC0
 * - Straßen-/Stadt-Props: Kenney City Kit Roads, CC0 (Laternen, Kegel, Barrieren, Schilder, Ampeln …)
 * - Natur: Kenney Nature Kit, CC0 (Palmen, Laubbäume, Kiefern, Büsche, Gras, Blumen, Zäune, Steine)
 * - PBR-Texturen: Poly Haven (Asphalt, Gehweg, Beton, Gras, Fassade, Backstein, Wellblech), CC0
 * - HDRI: Poly Haven „industrial_sunset_02_puresky“ (1k), CC0
 *
 * Die Lizenz- und Quellenhinweise liegen als NOTICE-/LICENSE-Dateien daneben.
 */

export const GTA_MODEL_BASE = '/assets/gta';

/** Ordnet jede Stadt-Building-ID einem GLB-Modell zu. */
export const GTA_BUILDING_MODEL_FILES: Record<string, string> = {
  'fm-garage': 'city/building-n.glb',
  'south-west-tower': 'city/building-skyscraper-b.glb',
  'liberty-diner': 'city/building-k.glb',
  'south-east-tower': 'city/building-skyscraper-d.glb',
  'contact-hq': 'city/building-j.glb',
  'north-west-block': 'city/building-h.glb',
  'radio-tower-base': 'city/building-l.glb',
  'north-east-block': 'city/building-skyscraper-a.glb',
  // West- und Ostviertel (Innenreihe)
  'west-inner-apartments': 'city/building-a.glb',
  'west-inner-offices': 'city/building-c.glb',
  'west-inner-hotel': 'city/building-e.glb',
  'west-inner-mall': 'city/building-g.glb',
  'east-inner-apartments': 'city/building-i.glb',
  'east-inner-offices': 'city/building-m.glb',
  'east-inner-hotel': 'city/building-skyscraper-c.glb',
  'east-inner-mall': 'city/building-skyscraper-e.glb',
  // Außenviertel
  'west-outer-tower': 'city-industrial/building-a.glb',
  'west-outer-block': 'city-industrial/building-l.glb',
  'west-outer-factory': 'city-industrial/building-e.glb',
  'west-outer-houses': 'city-suburban/building-type-a.glb',
  'east-outer-tower': 'city-industrial/building-m.glb',
  'east-outer-block': 'city-suburban/building-type-e.glb',
  'east-outer-factory': 'city-industrial/building-f.glb',
  'east-outer-houses': 'city-suburban/building-type-g.glb',
  // Nordviertel
  'north-mid-west': 'city-suburban/building-type-k.glb',
  'north-mid-west-2': 'city-suburban/building-type-m.glb',
  'north-mid-east': 'city-suburban/building-type-o.glb',
  'north-mid-east-2': 'city/building-k.glb',
  // Industrie- & Speedway-Zone im Süden (vorher prozedurale Boxen)
  'industrial-warehouse-west': 'city-industrial/building-l.glb',
  'industrial-depot-south': 'city-industrial/building-a.glb',
  'speedway-paddock': 'city-industrial/building-f.glb',
};

/** Zusätzliche Kulissen-Gebäude (außerhalb der Stadtgrenzen, nur Optik). */
export const GTA_SCENERY_BUILDING_FILES: readonly string[] = [
  'city/building-a.glb',
  'city/building-c.glb',
  'city/building-e.glb',
  'city/building-g.glb',
  'city/building-h.glb',
  'city/building-i.glb',
  'city/building-j.glb',
  'city/building-k.glb',
  'city/building-l.glb',
  'city/building-m.glb',
  'city/building-n.glb',
  'city/building-skyscraper-a.glb',
  'city/building-skyscraper-b.glb',
  'city/building-skyscraper-c.glb',
  'city/building-skyscraper-d.glb',
  'city/building-skyscraper-e.glb',
  'city-industrial/building-a.glb',
  'city-industrial/building-e.glb',
  'city-industrial/building-f.glb',
  'city-industrial/building-l.glb',
  'city-industrial/building-m.glb',
  'city-suburban/building-type-a.glb',
  'city-suburban/building-type-e.glb',
  'city-suburban/building-type-g.glb',
  'city-suburban/building-type-k.glb',
  'city-suburban/building-type-m.glb',
  'city-suburban/building-type-o.glb',
];

/** Umgebungs-Props als GLB (Kenney City Kit Roads + Nature Kit). */
export const GTA_ENV_PROP_MODEL_FILES: Record<string, string> = {
  lampCurvedDouble: 'roads/light-curved-double.glb',
  lampCurved: 'roads/light-curved.glb',
  cone: 'roads/construction-cone.glb',
  barrier: 'roads/construction-barrier.glb',
  constructionFence: 'roads/construction-fence.glb',
  signStreet: 'roads/road-sign-street.glb',
  signWarning: 'roads/road-sign-warning.glb',
  signStop: 'roads/road-sign-object-stop.glb',
  signHighway: 'roads/sign-highway-wide.glb',
  trafficLight: 'roads/traffic-light.glb',
  dumpster: 'roads/dumpster.glb',
  powerPole: 'roads/electricity-pole.glb',
  palmTall: 'nature/tree_palmDetailedTall.glb',
  palmBend: 'nature/tree_palmTall.glb',
  treeDefault: 'nature/tree_default.glb',
  treeOak: 'nature/tree_oak.glb',
  treePine: 'nature/tree_pineRoundB.glb',
  treeDetailed: 'nature/tree_detailed.glb',
  treeSmall: 'nature/tree_small.glb',
  bush: 'nature/plant_bush.glb',
  bushDetailed: 'nature/plant_bushDetailed.glb',
  bushLarge: 'nature/plant_bushLarge.glb',
  grassTuft: 'nature/grass.glb',
  grassLarge: 'nature/grass_large.glb',
  flowerPurple: 'nature/flower_purpleA.glb',
  flowerYellow: 'nature/flower_yellowA.glb',
  fencePlanks: 'nature/fence_planks.glb',
  fenceGate: 'nature/fence_gate.glb',
  woodSign: 'nature/sign.glb',
  rockSmall: 'nature/rock_smallA.glb',
  rockLarge: 'nature/rock_largeA.glb',
};

/** PBR-Textursätze (je `_color`, `_normal`, `_rough` als WebP unter /assets/gta/tex/). */
export const GTA_PBR_TEXTURE_SETS = [
  'asphalt',
  'sidewalk',
  'concrete',
  'grass',
  'facade',
  'brick',
  'corrugated',
] as const;

export type GtaPbrSetName = (typeof GTA_PBR_TEXTURE_SETS)[number];

export const GTA_PBR_TEXTURE_DIR = `${GTA_MODEL_BASE}/tex`;

/** Sonnenuntergangs-HDRI (Poly Haven, CC0) für Umgebungslicht und Reflexionen. */
export const GTA_HDRI_FILE = `${GTA_MODEL_BASE}/hdri/industrial_sunset_02_puresky_1k.hdr`;
