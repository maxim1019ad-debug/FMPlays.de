/**
 * Web GTA – Umland-Erweiterung (ab v9.8): reine Daten und Logik ohne Three/DOM.
 *
 * Ergänzt Kiefernbrunn um Sägewerk, Aussichtsturm, Wohnmobil-Stellplatz, verlassene
 * Tankstelle, Waldhütte, Steinbruch, Windräder und die Kapelle, außerdem Feldwege,
 * Waldpfade, einen Rundweg um den See und das Leben draußen (Bauern, Spaziergänger,
 * Radfahrer, Jäger, Rehe, Vögel, Kühe).
 */
import { RURAL_LAKE, RURAL_HILL, ruralGroundHeight } from './ruralPlan';
import type { MapFilterId, MapSearchEntry } from '../ui/mapFilters';
import { mulberry32 } from '../gfx/noise';

export type CountrysideSiteKind =
  | 'farm'
  | 'sawmill'
  | 'tower'
  | 'campsite'
  | 'gasstation'
  | 'cabin'
  | 'quarry'
  | 'windfarm'
  | 'chapel';

export interface CountrysideSiteDef {
  id: string;
  name: string;
  kind: CountrysideSiteKind;
  x: number;
  z: number;
  radius: number;
  description: string;
  color: string;
  icon: string;
  /** Foto-Motiv an diesem Ort (nur Aussichtsturm). */
  photoMotif?: string;
  /** Aussichtspunkt (in Suche/Karte als solcher geführt). */
  viewpoint?: boolean;
}

export const COUNTRYSIDE_SITES: readonly CountrysideSiteDef[] = [
  {
    id: 'umland-bauernhof',
    name: 'Bauernhof mit Hofladen',
    kind: 'farm',
    x: -990,
    z: -668,
    radius: 26,
    description: 'Bauernhof Kiefernbrunn mit Scheune, Hofladen, Weide und Feldern.',
    color: '#f0c060',
    icon: '▣',
  },
  {
    id: 'umland-saegewerk',
    name: 'Sägewerk Kiefernbrunn',
    kind: 'sawmill',
    x: -1055,
    z: 95,
    radius: 16,
    description: 'Kleines Sägewerk am Waldrand mit Holzlager und Gatter.',
    color: '#c98a4a',
    icon: '⚒',
  },
  {
    id: 'umland-aussichtsturm',
    name: 'Aussichtsturm Kiefernbrunn',
    kind: 'tower',
    x: -1135,
    z: -752,
    radius: 12,
    description: 'Holzturm auf dem Hügel mit Fernblick über Dorf, See und Küste – Foto-Motiv.',
    color: '#9be26a',
    icon: '⌖',
    photoMotif: 'Fernblick vom Aussichtsturm Kiefernbrunn',
    viewpoint: true,
  },
  {
    id: 'umland-stellplatz',
    name: 'Wohnmobil-Stellplatz am See',
    kind: 'campsite',
    x: -1352,
    z: -335,
    radius: 16,
    description: 'Ruhiger Stellplatz am Kiefernsee – hier kannst du im Wohnmobil übernachten.',
    color: '#5ad1ff',
    icon: '⌂',
  },
  {
    id: 'umland-tankstelle',
    name: 'Verlassene Tankstelle',
    kind: 'gasstation',
    x: -1324,
    z: -20,
    radius: 14,
    description: 'Stillgelegte Tankstelle an der Klippenstraße mit rostiger Säule.',
    color: '#b58a7a',
    icon: '⛽',
  },
  {
    id: 'umland-waldhuette',
    name: 'Waldhütte',
    kind: 'cabin',
    x: -980,
    z: 482,
    radius: 12,
    description: 'Blockhütte am Ende des Waldpfads – Ziel für Motorrad und Quad.',
    color: '#8a6a4a',
    icon: '⌂',
  },
  {
    id: 'umland-steinbruch',
    name: 'Steinbruch',
    kind: 'quarry',
    x: -1415,
    z: 552,
    radius: 22,
    description: 'Steinbruch über die Schotterstrecke: Sprengstoff für Gestein, Werkzeugkiste für Diebe.',
    color: '#b0a89a',
    icon: '⚒',
  },
  {
    id: 'umland-windraeder',
    name: 'Windräder auf dem Hügel',
    kind: 'windfarm',
    x: -1125,
    z: -752,
    radius: 26,
    description: 'Drei Windräder auf dem Aussichtshügel – weithin sichtbar.',
    color: '#e6f2ff',
    icon: '✦',
  },
  {
    id: 'umland-kapelle',
    name: 'Kleine Kapelle',
    kind: 'chapel',
    x: -1082,
    z: -628,
    radius: 10,
    description: 'Waldkapelle Kiefernbrunn am Dorfrand – stiller Ort zum Innehalten.',
    color: '#f0ece2',
    icon: '✝',
  },
];

export const COUNTRYSIDE_SITE_BY_ID: Readonly<Record<string, CountrysideSiteDef>> = Object.fromEntries(
  COUNTRYSIDE_SITES.map((site) => [site.id, site]),
);

/** Neue Wege (IDs aus RURAL_ROADS): Feldwege, Waldpfade, Schotter, Rundweg. */
export const COUNTRYSIDE_ROADS: readonly { id: string; name: string; surface: 'gravel'; note: string }[] = [
  { id: 'feldweg', name: 'Feldweg', surface: 'gravel', note: 'Feldwege zwischen Waldstraße und Südfeld' },
  { id: 'saegeweg', name: 'Sägewerksweg', surface: 'gravel', note: 'Schotterzufahrt zum Sägewerk' },
  { id: 'waldpfad', name: 'Waldpfad', surface: 'gravel', note: 'Schmaler Waldpfad für Motorrad und Quad' },
  { id: 'quarry-weg', name: 'Steinbruchweg', surface: 'gravel', note: 'Schotterstrecke zum Steinbruch' },
  { id: 'seerundweg', name: 'Seerundweg', surface: 'gravel', note: 'Rundweg um den Kiefernsee' },
  { id: 'stellplatzweg', name: 'Stellplatzweg', surface: 'gravel', note: 'Zufahrt zum Wohnmobil-Stellplatz' },
  { id: 'tankstellen-weg', name: 'Tankstellenweg', surface: 'gravel', note: 'Kurze Zufahrt zur verlassenen Tankstelle' },
];

/** Geländepunkte für den Rundweg um den See (Bänke/Grillplatz liegen daran). */
export const LAKE_LOOP: readonly { x: number; z: number }[] = [
  { x: -1240, z: -360 },
  { x: -1178, z: -252 },
  { x: -1250, z: -140 },
  { x: -1328, z: -250 },
];

/** Bänke und Rastplätze am See-Rundweg. */
export interface CountrysidePropDef {
  id: string;
  label: string;
  x: number;
  z: number;
  /** Kollisionsgröße (0 = nur Deko). */
  w: number;
  d: number;
  h: number;
  color: number;
}

export const COUNTRYSIDE_BENCHES: readonly CountrysidePropDef[] = [
  { id: 'bank-see-nord', label: 'Bank am Nordweg', x: -1212, z: -352, w: 2.2, d: 0.7, h: 0.85, color: 0x7a5a3a },
  { id: 'bank-see-ost', label: 'Bank am Ostweg', x: -1198, z: -250, w: 0.7, d: 2.2, h: 0.85, color: 0x7a5a3a },
  { id: 'bank-see-sued', label: 'Bank am Südweg', x: -1244, z: -148, w: 2.2, d: 0.7, h: 0.85, color: 0x7a5a3a },
  { id: 'bank-see-west', label: 'Bank am Westweg', x: -1312, z: -250, w: 0.7, d: 2.2, h: 0.85, color: 0x7a5a3a },
];

/** Grillplatz am Südufer des Rundwegs. */
export const GRILLPLATZ = {
  id: 'umland-grillplatz',
  name: 'Grillplatz am Kiefernsee',
  x: -1248,
  z: -138,
  radius: 5.5,
  description: 'Grillstelle mit Picknicktisch am Seerundweg.',
} as const;

/** Bauobjekte der neuen Orte (nur Darstellung + Kollider), ohne teure Modelle. */
export interface CountrysideBuildingDef {
  id: string;
  siteId: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  wall: number;
  roof: number;
  yaw?: number;
}

export const COUNTRYSIDE_BUILDINGS: readonly CountrysideBuildingDef[] = [
  { id: 'saegewerk-halle', siteId: 'umland-saegewerk', x: -1058, z: 100, w: 14, d: 10, h: 4.8, wall: 0x8a6a4a, roof: 0x5a4030 },
  { id: 'tankstelle-ruine', siteId: 'umland-tankstelle', x: -1328, z: -27, w: 12, d: 8, h: 3.6, wall: 0xb8b0a2, roof: 0x6a5a4a },
  { id: 'waldhuette-haus', siteId: 'umland-waldhuette', x: -980, z: 482, w: 7, d: 6, h: 3.2, wall: 0x6a4a2a, roof: 0x3a2a1a },
  { id: 'steinbruch-buero', siteId: 'umland-steinbruch', x: -1402, z: 540, w: 6, d: 4, h: 2.8, wall: 0x8a8478, roof: 0x4a4f5a },
];

/** Windräder auf dem Aussichtshügel. */
export interface WindTurbineDef {
  id: string;
  x: number;
  z: number;
  height: number;
  rotorRadius: number;
  phase: number;
}

export const WIND_TURBINES: readonly WindTurbineDef[] = [
  { id: 'windrad-1', x: -1100, z: -765, height: 30, rotorRadius: 12, phase: 0 },
  { id: 'windrad-2', x: -1150, z: -778, height: 34, rotorRadius: 13, phase: 1.1 },
  { id: 'windrad-3', x: -1162, z: -716, height: 28, rotorRadius: 11, phase: 2.3 },
];

/** Wohnmobil-Stellplatz: drei Wohnmobile (Deko + Kollider). */
export const CAMPSITE_CAMPERS: readonly { id: string; x: number; z: number; yaw: number; color: number }[] = [
  { id: 'wohnmobil-1', x: -1362, z: -340, yaw: 0.1, color: 0xf2efe6 },
  { id: 'wohnmobil-2', x: -1346, z: -342, yaw: -0.08, color: 0xd8d2b8 },
  { id: 'wohnmobil-3', x: -1355, z: -329, yaw: 1.55, color: 0x9ac0c8 },
];

/** Interaktionspunkte (E / AKTION). */
export type CountrysideActionId = 'shop' | 'tower' | 'grill' | 'stay' | 'blast' | 'theft';

export interface CountrysideActionDef {
  id: string;
  action: CountrysideActionId;
  label: string;
  hint: string;
  x: number;
  z: number;
  radius: number;
}

export const COUNTRYSIDE_ACTIONS: readonly CountrysideActionDef[] = [
  {
    id: 'hofladen-stand',
    action: 'shop',
    label: 'Hofladen Kiefernbrunn',
    hint: 'E / AKTION: Hofladen öffnen – regionale Waren kaufen',
    x: -975,
    z: -662,
    radius: 3.8,
  },
  {
    id: 'aussichtsturm',
    action: 'tower',
    label: 'Aussichtsturm Kiefernbrunn',
    hint: 'E / AKTION: Fernblick genießen · Foto-Motiv: Fernblick vom Aussichtsturm Kiefernbrunn',
    x: -1135,
    z: -752,
    radius: 5.0,
  },
  {
    id: 'grillplatz',
    action: 'grill',
    label: GRILLPLATZ.name,
    hint: 'E / AKTION: Picknick am Grillplatz (einmal pro Tag)',
    x: GRILLPLATZ.x,
    z: GRILLPLATZ.z,
    radius: GRILLPLATZ.radius,
  },
  {
    id: 'stellplatz',
    action: 'stay',
    label: 'Wohnmobil-Stellplatz am See',
    hint: 'E / AKTION: Im Wohnmobil übernachten (+8 Stunden, Heilung)',
    x: -1352,
    z: -335,
    radius: 6.0,
  },
  {
    id: 'steinbruch-sprengung',
    action: 'blast',
    label: 'Sprengung im Steinbruch',
    hint: 'E / AKTION: Sprengung vorbereiten (30 $ Sprengstoff, einmal pro Tag)',
    x: -1424,
    z: 556,
    radius: 6.0,
  },
  {
    id: 'steinbruch-kiste',
    action: 'theft',
    label: 'Werkzeugkiste Steinbruch',
    hint: 'E / AKTION: Kleiner Diebstahl aus der Kasse (einmal pro Tag)',
    x: -1405,
    z: 555,
    radius: 3.4,
  },
];

export const COUNTRYSIDE_ACTION_BY_ID: Readonly<Record<string, CountrysideActionDef>> = Object.fromEntries(
  COUNTRYSIDE_ACTIONS.map((action) => [action.id, action]),
);

/* ------------------------------------------------------------------ Hofladen */

export interface RegionalGoodDef {
  id: string;
  name: string;
  price: number;
  description: string;
}

export const REGIONAL_GOODS: readonly RegionalGoodDef[] = [
  { id: 'brot', name: 'Bauernbrot', price: 12, description: 'Frisch aus dem Holzofen.' },
  { id: 'kaese', name: 'Hofkäse', price: 18, description: 'Aus der eigenen Käserei.' },
  { id: 'honig', name: 'Waldhonig', price: 14, description: 'Von den Bienen am Kiefernsee.' },
  { id: 'eier', name: 'Freilandeier', price: 9, description: 'Sechs Eier von glücklichen Hühnern.' },
  { id: 'speck', name: 'Geräucherter Speck', price: 22, description: 'Nach alter Hofrezeptur.' },
];

export const REGIONAL_GOOD_BY_ID: Readonly<Record<string, RegionalGoodDef>> = Object.fromEntries(
  REGIONAL_GOODS.map((good) => [good.id, good]),
);

export interface CountrysideState {
  shopPurchases: number;
  goods: Record<string, number>;
  lastGrillDay: number;
  stays: number;
  lastStayDay: number;
  quarryBlasts: number;
  lastBlastDay: number;
  quarryThefts: number;
  lastTheftDay: number;
  towerVisits: number;
}

export function createDefaultCountrysideState(): CountrysideState {
  return {
    shopPurchases: 0,
    goods: {},
    lastGrillDay: -999,
    stays: 0,
    lastStayDay: -999,
    quarryBlasts: 0,
    lastBlastDay: -999,
    quarryThefts: 0,
    lastTheftDay: -999,
    towerVisits: 0,
  };
}

export interface BuyGoodResult {
  ok: boolean;
  reason?: 'unknown' | 'cash';
  cash: number;
  state: CountrysideState;
  good?: RegionalGoodDef;
}

/** Kauft eine regionale Ware im Hofladen (rein, testbar). */
export function buyRegionalGood(
  state: CountrysideState,
  goodId: string,
  cash: number,
): BuyGoodResult {
  const good = REGIONAL_GOOD_BY_ID[goodId];
  if (!good) return { ok: false, reason: 'unknown', cash, state };
  const safeCash = Math.max(0, Math.round(Number.isFinite(cash) ? cash : 0));
  if (safeCash < good.price) return { ok: false, reason: 'cash', cash: safeCash, state, good };
  const next: CountrysideState = {
    ...state,
    shopPurchases: state.shopPurchases + 1,
    goods: { ...state.goods, [good.id]: (state.goods[good.id] ?? 0) + 1 },
  };
  return { ok: true, cash: safeCash - good.price, state: next, good };
}

/* ------------------------------------------------------------------ Tagesaktionen */

/** true, wenn die Aktion an diesem Spieltag noch nicht gemacht wurde. */
export function isDailyActionAvailable(lastDay: number, day: number): boolean {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  return safeDay > lastDay;
}

export interface PicnicResult {
  ok: boolean;
  cash: number;
  heal: number;
  state: CountrysideState;
}

export const PICNIC_CASH = 35;
export const PICNIC_HEAL = 20;

/** Kleiner Picknick-Bonus am Grillplatz (einmal pro Spieltag). */
export function applyPicnic(state: CountrysideState, day: number, cash: number): PicnicResult {
  const safeCash = Math.max(0, Math.round(Number.isFinite(cash) ? cash : 0));
  if (!isDailyActionAvailable(state.lastGrillDay, day)) return { ok: false, cash: safeCash, heal: 0, state };
  return {
    ok: true,
    cash: safeCash + PICNIC_CASH,
    heal: PICNIC_HEAL,
    state: { ...state, lastGrillDay: Math.floor(day) },
  };
}

export const BLAST_COST = 30;
export const BLAST_STONE = 3;
export const BLAST_CASH = 60;
export const THEFT_CASH = 90;
export const THEFT_HEAT = 8;

export interface BlastResult {
  ok: boolean;
  reason?: 'cash' | 'cooldown';
  cash: number;
  stone: number;
  state: CountrysideState;
}

/** Sprengung im Steinbruch: kostet Sprengstoff, bringt Gestein und einen Fund (einmal/Tag). */
export function applyQuarryBlast(state: CountrysideState, day: number, cash: number): BlastResult {
  const safeCash = Math.max(0, Math.round(Number.isFinite(cash) ? cash : 0));
  if (!isDailyActionAvailable(state.lastBlastDay, day)) return { ok: false, reason: 'cooldown', cash: safeCash, stone: 0, state };
  if (safeCash < BLAST_COST) return { ok: false, reason: 'cash', cash: safeCash, stone: 0, state };
  return {
    ok: true,
    cash: safeCash - BLAST_COST + BLAST_CASH,
    stone: BLAST_STONE,
    state: {
      ...state,
      quarryBlasts: state.quarryBlasts + 1,
      lastBlastDay: Math.floor(day),
      goods: { ...state.goods, gestein: (state.goods.gestein ?? 0) + BLAST_STONE },
    },
  };
}

export interface TheftResult {
  ok: boolean;
  cash: number;
  heat: number;
  state: CountrysideState;
}

/** Kleiner Diebstahl aus der Werkzeugkiste im Steinbruch (einmal/Tag, kleiner Fahndungsreiz). */
export function applyQuarryTheft(state: CountrysideState, day: number, cash: number): TheftResult {
  const safeCash = Math.max(0, Math.round(Number.isFinite(cash) ? cash : 0));
  if (!isDailyActionAvailable(state.lastTheftDay, day)) return { ok: false, cash: safeCash, heat: 0, state };
  return {
    ok: true,
    cash: safeCash + THEFT_CASH,
    heat: THEFT_HEAT,
    state: { ...state, quarryThefts: state.quarryThefts + 1, lastTheftDay: Math.floor(day) },
  };
}

export const CAMPER_HOURS = 8;

export interface CamperNightPlan {
  hours: number;
  day: number;
  sleptHours: number;
}

/** Plant eine Übernachtung im Wohnmobil: +8 Stunden, Tag bei Mitternacht hoch. */
export function planCamperNight(hours: number, day: number): CamperNightPlan {
  const safeHours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const total = safeHours + CAMPER_HOURS;
  return {
    hours: total % 24,
    day: safeDay + Math.floor(total / 24),
    sleptHours: CAMPER_HOURS,
  };
}

export interface StayResult {
  ok: boolean;
  state: CountrysideState;
  plan?: CamperNightPlan;
}

export function applyCamperStay(state: CountrysideState, hours: number, day: number): StayResult {
  const plan = planCamperNight(hours, day);
  return {
    ok: true,
    plan,
    state: { ...state, stays: state.stays + 1, lastStayDay: Math.floor(day) },
  };
}

/* ------------------------------------------------------------------ Foto & Aussichtspunkt */

const TOWER_PHOTO_RADIUS = 18;

/** Foto-Motiv an (x, z): nur am Aussichtsturm. */
export function countrysidePhotoMotifAt(x: number, z: number): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const tower = COUNTRYSIDE_SITE_BY_ID['umland-aussichtsturm']!;
  return Math.hypot(x - tower.x, z - tower.z) <= TOWER_PHOTO_RADIUS ? tower.photoMotif ?? null : null;
}

/* ------------------------------------------------------------------ Karten */

export function countrysideMapMarkers(): {
  id: string;
  x: number;
  z: number;
  color: string;
  label: string;
  sublabel: string;
  icon: string;
  category: MapFilterId;
}[] {
  return COUNTRYSIDE_SITES.map((site) => ({
    id: site.id,
    x: site.x,
    z: site.z,
    color: site.color,
    label: site.name,
    sublabel: site.viewpoint ? 'Umland · Aussichtspunkt' : 'Umland · Ort',
    icon: site.icon,
    category: 'umland' as MapFilterId,
  }));
}

/** Such- und Navigationseinträge für alle Karten (inkl. Aussichtspunkte). */
export function countrysideSearchEntries(): MapSearchEntry[] {
  const entries: MapSearchEntry[] = COUNTRYSIDE_SITES.map((site) => ({
    label: site.name,
    x: site.x,
    z: site.z,
    category: 'umland' as MapFilterId,
    icon: site.icon,
    color: site.color,
    sublabel: site.viewpoint ? 'Umland · Aussichtspunkt' : 'Umland · Ort',
  }));
  entries.push({
    label: GRILLPLATZ.name,
    x: GRILLPLATZ.x,
    z: GRILLPLATZ.z,
    category: 'umland',
    icon: '✦',
    color: '#ff9d5c',
    sublabel: 'Umland · Grillplatz',
  });
  return entries;
}

/** Minimap-Gebäude der neuen Orte. */
export function countrysideMinimapBuildings(): { x: number; z: number; w: number; d: number; kind: string }[] {
  return COUNTRYSIDE_BUILDINGS.map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, kind: `rural-${b.siteId.replace('umland-', '')}` }));
}

/* ------------------------------------------------------------------ Leben draußen */

export type CountrysidePersonKind = 'farmer' | 'walker' | 'cyclist' | 'hunter';

export interface CountrysidePersonDef {
  id: string;
  kind: CountrysidePersonKind;
  name: string;
  /** Punkte des Rundwegs. */
  points: readonly { x: number; z: number }[];
  start: number;
  speed: number;
  color: number;
}

export const COUNTRYSIDE_PEOPLE: readonly CountrysidePersonDef[] = [
  {
    id: 'bauer-lukas',
    kind: 'farmer',
    name: 'Landwirt auf dem Weizenfeld',
    points: [
      { x: -940, z: -420 },
      { x: -905, z: -400 },
      { x: -895, z: -300 },
      { x: -930, z: -310 },
      { x: -955, z: -390 },
    ],
    start: 0.1,
    speed: 1.25,
    color: 0x3a6a8a,
  },
  {
    id: 'bauer-marta',
    kind: 'farmer',
    name: 'Bäuerin am Hof',
    points: [
      { x: -980, z: -650 },
      { x: -958, z: -640 },
      { x: -948, z: -625 },
      { x: -968, z: -630 },
    ],
    start: 0.4,
    speed: 1.1,
    color: 0x8a3a5a,
  },
  {
    id: 'spaziergaenger-see',
    kind: 'walker',
    name: 'Spaziergänger am See',
    points: [
      { x: -1240, z: -350 },
      { x: -1178, z: -252 },
      { x: -1250, z: -140 },
      { x: -1326, z: -250 },
      { x: -1240, z: -350 },
    ],
    start: 0.2,
    speed: 1.45,
    color: 0xc85a3a,
  },
  {
    id: 'spaziergaenger-dorf',
    kind: 'walker',
    name: 'Spaziergänger Dorfstraße',
    points: [
      { x: -1118, z: -372 },
      { x: -1180, z: -360 },
      { x: -1225, z: -348 },
      { x: -1240, z: -336 },
      { x: -1225, z: -348 },
      { x: -1180, z: -360 },
    ],
    start: 0.6,
    speed: 1.3,
    color: 0x4a8a5a,
  },
  {
    id: 'radfahrer-feldweg',
    kind: 'cyclist',
    name: 'Radfahrer auf dem Feldweg',
    points: [
      { x: -1000, z: 160 },
      { x: -955, z: 210 },
      { x: -915, z: 290 },
      { x: -920, z: 380 },
      { x: -915, z: 290 },
      { x: -955, z: 210 },
      { x: -1000, z: 160 },
    ],
    start: 0.15,
    speed: 5.2,
    color: 0xd9b23a,
  },
  {
    id: 'jaeger-waldrand',
    kind: 'hunter',
    name: 'Jäger am Waldrand',
    points: [
      { x: -1075, z: 278 },
      { x: -1062, z: 292 },
      { x: -1080, z: 310 },
      { x: -1090, z: 290 },
    ],
    start: 0.3,
    speed: 0.85,
    color: 0x3d4a2a,
  },
];

export interface CountrysideCowDef {
  id: string;
  x: number;
  z: number;
  radius: number;
  color: number;
}

/** Weidekühe auf der Seewiese. */
export const COUNTRYSIDE_COWS: readonly CountrysideCowDef[] = [
  { id: 'weidekuh-1', x: -1130, z: -230, radius: 11, color: 0xf2efe6 },
  { id: 'weidekuh-2', x: -1118, z: -212, radius: 10, color: 0x4a3426 },
  { id: 'weidekuh-3', x: -1145, z: -214, radius: 10, color: 0xe8e2d2 },
  { id: 'weidekuh-4', x: -1100, z: -228, radius: 9, color: 0xc8a878 },
];

export interface CountrysideDeerDef {
  id: string;
  name: string;
  homeX: number;
  homeZ: number;
  radius: number;
  color: number;
}

export const COUNTRYSIDE_DEER: readonly CountrysideDeerDef[] = [
  { id: 'reh-1', name: 'Reh am Westwald', homeX: -1360, homeZ: 120, radius: 10, color: 0x8a5a34 },
  { id: 'reh-2', name: 'Reh im Südfeld', homeX: -995, homeZ: 340, radius: 9, color: 0x9a6a40 },
  { id: 'reh-3', name: 'Reh am Waldrand', homeX: -880, homeZ: 320, radius: 9, color: 0x7a4e2c },
  { id: 'reh-4', name: 'Reh im Westwald', homeX: -1430, homeZ: -600, radius: 11, color: 0x8a5a34 },
];

export const DEER_FLEE_RADIUS = 18;
export const DEER_FLEE_SPEED = 8;
export const DEER_FLEE_DISTANCE = 26;

export interface DeerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  fleeing: boolean;
  fleeTimer: number;
  phase: number;
  /** true, wenn das Reh gerade wegläuft (für Tests). */
  didFlee: boolean;
}

export function createDeerState(def: CountrysideDeerDef): DeerState {
  return { x: def.homeX, z: def.homeZ, vx: 0, vz: 0, fleeing: false, fleeTimer: 0, phase: 0, didFlee: false };
}

/**
 * Reh-Logik: Kommt der Spieler näher als DEER_FLEE_RADIUS, läuft das Reh vom
 * Spieler weg und kehrt später zu seinem Platz zurück.
 */
export function stepDeer(state: DeerState, def: CountrysideDeerDef, dt: number, playerX: number, playerZ: number): DeerState {
  const step = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
  const dxP = state.x - playerX;
  const dzP = state.z - playerZ;
  const distP = Math.hypot(dxP, dzP);
  const next: DeerState = { ...state, didFlee: false };

  if (distP < DEER_FLEE_RADIUS && distP > 0.001) {
    next.fleeing = true;
    next.fleeTimer = Math.max(next.fleeTimer, 5.5);
    const ux = dxP / distP;
    const uz = dzP / distP;
    const nx = state.x + ux * DEER_FLEE_SPEED * step;
    const nz = state.z + uz * DEER_FLEE_SPEED * step;
    // Nicht unendlich weit von zu Hause weglaufen.
    const homeDist = Math.hypot(nx - def.homeX, nz - def.homeZ);
    if (homeDist > DEER_FLEE_DISTANCE + def.radius) {
      next.x = state.x;
      next.z = state.z;
    } else {
      next.x = nx;
      next.z = nz;
    }
    next.vx = ux;
    next.vz = uz;
    next.didFlee = true;
    next.phase += step * 14;
    return next;
  }

  if (next.fleeTimer > 0) {
    next.fleeTimer = Math.max(0, next.fleeTimer - step);
    // Noch ein Stück weiter vom Spieler weg, dann beruhigen.
    const ux = distP > 0.001 ? dxP / distP : 0;
    const uz = distP > 0.001 ? dzP / distP : 0;
    const homeDist = Math.hypot(state.x - def.homeX, state.z - def.homeZ);
    if (homeDist < DEER_FLEE_DISTANCE + def.radius) {
      next.x = state.x + ux * DEER_FLEE_SPEED * 0.35 * step;
      next.z = state.z + uz * DEER_FLEE_SPEED * 0.35 * step;
    }
    return next;
  }

  next.fleeing = false;
  const dHome = Math.hypot(def.homeX - state.x, def.homeZ - state.z);
  if (dHome > 0.6) {
    const t = Math.min(1, (1.8 * step) / dHome);
    next.x = state.x + (def.homeX - state.x) * t;
    next.z = state.z + (def.homeZ - state.z) * t;
  }
  return next;
}

export interface BirdDef {
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  phase: number;
  color: number;
}

export const COUNTRYSIDE_BIRDS: readonly BirdDef[] = (() => {
  const rng = mulberry32(0xb12d5);
  const flocks: Array<{ x: number; z: number; r: number; n: number }> = [
    { x: RURAL_LAKE.x, z: RURAL_LAKE.z, r: 55, n: 5 },
    { x: -920, z: -360, r: 45, n: 4 },
    { x: -1180, z: -640, r: 40, n: 3 },
    { x: -1125, z: -748, r: 35, n: 3 },
  ];
  const out: BirdDef[] = [];
  let idx = 0;
  for (const flock of flocks) {
    for (let i = 0; i < flock.n; i += 1) {
      idx += 1;
      out.push({
        id: `vogel-${idx}`,
        x: flock.x + (rng() - 0.5) * flock.r,
        z: flock.z + (rng() - 0.5) * flock.r,
        radius: 8 + rng() * 10,
        height: 3.5 + rng() * 4,
        phase: rng() * Math.PI * 2,
        color: rng() < 0.5 ? 0x3a3a44 : 0x5a4a3a,
      });
    }
  }
  return out;
})();

export const BIRD_FLEE_RADIUS = 14;

export interface BirdState {
  baseX: number;
  baseZ: number;
  x: number;
  y: number;
  z: number;
  scared: boolean;
  scaredTimer: number;
  phase: number;
}

export function createBirdState(def: BirdDef): BirdState {
  return { baseX: def.x, baseZ: def.z, x: def.x, y: def.height, z: def.z, scared: false, scaredTimer: 0, phase: def.phase };
}

/** Vogel-Logik: fliegt über dem Platz, erschrickt und fliegt auf, wenn der Spieler kommt. */
export function stepBird(state: BirdState, def: BirdDef, dt: number, playerX: number, playerZ: number): BirdState {
  const step = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
  const next: BirdState = { ...state, phase: state.phase + step * 1.7 };
  const dist = Math.hypot(state.x - playerX, state.z - playerZ);
  if (dist < BIRD_FLEE_RADIUS) {
    next.scared = true;
    next.scaredTimer = Math.max(next.scaredTimer, 4);
  }
  if (next.scared) {
    next.scaredTimer = Math.max(0, next.scaredTimer - step);
    next.y += 5 * step;
    next.x += (state.x - playerX) * 0.4 * step;
    next.z += (state.z - playerZ) * 0.4 * step;
    if (next.scaredTimer <= 0) {
      next.scared = false;
      next.x = def.x + Math.cos(next.phase) * def.radius;
      next.z = def.z + Math.sin(next.phase) * def.radius;
      next.y = def.height;
    }
    return next;
  }
  next.x = def.x + Math.cos(next.phase) * def.radius;
  next.z = def.z + Math.sin(next.phase) * def.radius;
  next.y = def.height + Math.sin(next.phase * 2.3) * 0.8;
  return next;
}

/* ------------------------------------------------------------------ Sichtbarkeit (Bildrate) */

/** Auf Niedrig nur in der Nähe zeigen/laden; sonst weitere Sichtweite. */
export function countrysideVisibleAt(distanceM: number, preset: string): boolean {
  if (!Number.isFinite(distanceM)) return false;
  return distanceM <= (preset === 'low' ? 250 : 900);
}

/** Nächstgelegener Umland-Ort zu (x, z) mit Abstand (für Sichtbarkeit/Streaming). */
export function nearestCountrysideSiteDistance(x: number, z: number): number {
  let best = Infinity;
  for (const site of COUNTRYSIDE_SITES) {
    const d = Math.hypot(site.x - x, site.z - z) - site.radius;
    if (d < best) best = d;
  }
  return Math.max(0, best);
}

/** Hilfsprüfung: liegt ein Punkt auf dem Pfadnetz des Umlands? */
export function isInCountrysideArea(x: number, z: number): boolean {
  return x >= -1500 && x <= -800 && z >= -800 && z <= 720;
}

/** Fluchtrichtung eines Rehs (für Tests/Debug). */
export function deerFleeVector(state: DeerState, playerX: number, playerZ: number): { x: number; z: number } {
  const dx = state.x - playerX;
  const dz = state.z - playerZ;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

/** Liegt ein Ort begehbar im Umland (nicht in einem Gebäude, über dem Wasserspiegel)? */
export function siteReachableOnFoot(site: CountrysideSiteDef): boolean {
  return isInCountrysideArea(site.x, site.z) && ruralGroundHeight(site.x, site.z) > -0.2;
}

/** Unbenutzte Importe vermeiden (RURAL_HILL für Doku/Test). */
export const COUNTRYSIDE_HILL = { ...RURAL_HILL };
