/**
 * Reine Daten und Logik für Sammlungen & Foto-Aufträge (v6.1, additiv im Spielstand).
 *
 * - 60 Sammelobjekte in 6 Gruppen zu je 10: Versteckte Pakete, Postkarten, Glücksbringer,
 *   Schallplatten, Werkzeugteile, Alte Münzen. Verteilt über die Stadt, auf Dächern,
 *   im Bergtunnel, am Berg, am Strand und in begehbaren Gebäuden.
 * - Belohnung je Gruppe (Geld, Fahrzeug oder Outfit) und für die volle Sammlung.
 * - 12 Foto-Motive (Aussichtspunkte, Hafen, Neon Strip bei Nacht, Tunnel, Strand) mit
 *   Nähe-Erkennung für die Handy-Kamera, Album und Belohnungen.
 * - Optionale Sammelansicht: grobe Gebiete mit offenen Fundstücken (nicht die genaue Stelle).
 *
 * Ohne Three/DOM, dadurch deterministisch testbar.
 */
import { getBlockPlan, SIDEWALK_HEIGHT } from '../world/cityPlan';
import type { InteriorId } from '../gameplay/interiorData';

/* ------------------------------------------------------------------ Gruppen */

export type CollectionGroupId = 'packages' | 'postcards' | 'charms' | 'vinyls' | 'tools' | 'coins';

export type CollectionAreaId =
  | 'downtown'
  | 'residential'
  | 'industrial'
  | 'beach'
  | 'altstadt'
  | 'wohnpark'
  | 'neonstrip'
  | 'mountain';

export interface CollectionRewardDef {
  cash?: number;
  vehicleId?: string;
  outfitId?: string;
}

export interface CollectionGroupDef {
  id: CollectionGroupId;
  name: string;
  /** Einzahl für Meldungen („Paket gefunden“). */
  itemLabel: string;
  color: string;
  reward: CollectionRewardDef;
  rewardLabel: string;
}

export const COLLECTION_GROUPS: readonly CollectionGroupDef[] = [
  {
    id: 'packages',
    name: 'Versteckte Pakete',
    itemLabel: 'Paket',
    color: '#ffb347',
    reward: { cash: 1000 },
    rewardLabel: '1.000 $',
  },
  {
    id: 'postcards',
    name: 'Postkarten',
    itemLabel: 'Postkarte',
    color: '#59e6ff',
    reward: { cash: 1200 },
    rewardLabel: '1.200 $',
  },
  {
    id: 'charms',
    name: 'Glücksbringer',
    itemLabel: 'Glücksbringer',
    color: '#6dff8f',
    reward: { cash: 1500 },
    rewardLabel: '1.500 $',
  },
  {
    id: 'vinyls',
    name: 'Schallplatten',
    itemLabel: 'Schallplatte',
    color: '#ff5fd2',
    reward: { cash: 2000 },
    rewardLabel: '2.000 $',
  },
  {
    id: 'tools',
    name: 'Werkzeugteile',
    itemLabel: 'Werkzeugteil',
    color: '#ff8a3d',
    reward: { vehicleId: 'sandfloh400' },
    rewardLabel: 'Fahrzeug Sandfloh 400 (Quad)',
  },
  {
    id: 'coins',
    name: 'Alte Münzen',
    itemLabel: 'Alte Münze',
    color: '#ffd23f',
    reward: { vehicleId: 'kometRS' },
    rewardLabel: 'Fahrzeug Komet RS (Sportwagen)',
  },
];

export const COLLECTION_GROUP_BY_ID: Readonly<Record<CollectionGroupId, CollectionGroupDef>> = Object.fromEntries(
  COLLECTION_GROUPS.map((group) => [group.id, group]),
) as Record<CollectionGroupId, CollectionGroupDef>;

export const COLLECTION_GROUP_SIZE = 10;
export const COLLECTION_TOTAL = 60;

export const FULL_COLLECTION_REWARD: CollectionRewardDef = { cash: 15000, outfitId: 'koenig' };
export const FULL_COLLECTION_REWARD_LABEL = '15.000 $ + Outfit „König“';

/* ------------------------------------------------------------------ Gebiete (grob) */

export interface CollectionAreaDef {
  id: CollectionAreaId;
  label: string;
  /** Ungefähre Mitte und Radius in Metern für die Sammelansicht. */
  x: number;
  z: number;
  radius: number;
  color: string;
}

export const COLLECTION_AREAS: readonly CollectionAreaDef[] = [
  { id: 'downtown', label: 'Neon Heights', x: -280, z: -280, radius: 270, color: '#35d7ff' },
  { id: 'residential', label: 'Palmenhain', x: 280, z: -280, radius: 270, color: '#ffd27a' },
  { id: 'industrial', label: 'Eisenkai & Hafen', x: -280, z: 330, radius: 290, color: '#ff8a3d' },
  { id: 'beach', label: 'Lagunenbucht & Strand', x: 280, z: 430, radius: 300, color: '#2ee6c5' },
  { id: 'altstadt', label: 'Altstadt Kronenviertel', x: 0, z: -680, radius: 290, color: '#ffc76b' },
  { id: 'wohnpark', label: 'Lindenpark', x: -680, z: 0, radius: 270, color: '#b6e388' },
  { id: 'neonstrip', label: 'Neon Strip', x: 680, z: 0, radius: 270, color: '#ff5fd2' },
  { id: 'mountain', label: 'Berg & Bergtunnel', x: 960, z: -80, radius: 230, color: '#c9d6ff' },
];

export const COLLECTION_AREA_BY_ID: Readonly<Record<CollectionAreaId, CollectionAreaDef>> = Object.fromEntries(
  COLLECTION_AREAS.map((area) => [area.id, area]),
) as Record<CollectionAreaId, CollectionAreaDef>;

/* ------------------------------------------------------------------ Sammelobjekte */

export type CollectionItemKind = 'ground' | 'roof' | 'tunnel' | 'mountain' | 'beach' | 'interior';

export interface CollectionItemDef {
  id: string;
  group: CollectionGroupId;
  /** Kurzer Name für Meldungen/Hinweis. */
  name: string;
  /** Ort/Stadtteil als Suchhinweis. */
  place: string;
  area: CollectionAreaId;
  /** Weltkoordinaten; bei interiorId lokale Koordinaten im Raum. */
  x: number;
  z: number;
  /** Senkrechte Lage des Objekts in Metern (nur bei Dächern/Innenräumen fest vorgegeben). */
  y: number | null;
  kind: CollectionItemKind;
  interiorId: InteriorId | null;
  /** Nur bei kind = 'roof': Block und Gebäude-Index im deterministischen Stadtplan. */
  roof: { bx: number; bz: number; index: number } | null;
}

interface RawItem {
  id: string;
  group: CollectionGroupId;
  name: string;
  place: string;
  area: CollectionAreaId;
  x?: number;
  z?: number;
  kind?: 'ground' | 'tunnel' | 'mountain' | 'beach';
  interiorId?: InteriorId;
  roof?: { bx: number; bz: number; index: number };
}

/** Höhe eines Dachpunkts aus dem Stadtplan (Basis + Gebäudehöhe + 1 m Schwebehöhe). */
function roofPoint(spot: { bx: number; bz: number; index: number }): { x: number; z: number; y: number } {
  const plan = getBlockPlan(spot.bx, spot.bz);
  const building = plan.buildings[spot.index];
  if (!building) {
    return { x: (spot.bx - 10) * 80, z: (spot.bz - 10) * 80, y: SIDEWALK_HEIGHT + 8 + 1.1 };
  }
  const baseY = plan.outer && plan.bounds.z0 >= 560 ? 0.04 : SIDEWALK_HEIGHT;
  return { x: building.x, z: building.z, y: baseY + building.h + 1.1 };
}

function buildItems(raws: readonly RawItem[]): CollectionItemDef[] {
  return raws.map((raw) => {
    const roof = raw.roof ?? null;
    const interiorId = raw.interiorId ?? null;
    const kind: CollectionItemKind = interiorId ? 'interior' : roof ? 'roof' : raw.kind ?? 'ground';
    let x = raw.x ?? 0;
    let z = raw.z ?? 0;
    let y: number | null = null;
    if (roof) {
      const point = roofPoint(roof);
      x = point.x;
      z = point.z;
      y = point.y;
    } else if (interiorId) {
      y = 1.0;
    }
    return {
      id: raw.id,
      group: raw.group,
      name: raw.name,
      place: raw.place,
      area: raw.area,
      x,
      z,
      y,
      kind,
      interiorId,
      roof,
    };
  });
}

const RAW_ITEMS: readonly RawItem[] = [
  // ---- Versteckte Pakete (10)
  { id: 'pk-1', group: 'packages', name: 'Paket Hinterhof Amselgasse', place: 'Neon Heights · Amselgasse', area: 'downtown', x: -234, z: -280 },
  { id: 'pk-2', group: 'packages', name: 'Paket Ecke Wolkenstraße', place: 'Neon Heights · Wolkenstraße', area: 'downtown', x: -86, z: -340 },
  { id: 'pk-3', group: 'packages', name: 'Paket auf dem Dach', place: 'Neon Heights · Kontorhaus-Dach', area: 'downtown', roof: { bx: 8, bz: 4, index: 3 } },
  { id: 'pk-4', group: 'packages', name: 'Paket Aurora-Park', place: 'Palmenhain · Aurora-Park Nord', area: 'residential', x: 86, z: -280 },
  { id: 'pk-5', group: 'packages', name: 'Paket auf dem Hausdach', place: 'Palmenhain · Hausdach', area: 'residential', roof: { bx: 11, bz: 5, index: 2 } },
  { id: 'pk-6', group: 'packages', name: 'Paket Werftweg', place: 'Eisenkai · Werftweg Container', area: 'industrial', x: -234, z: 120 },
  { id: 'pk-7', group: 'packages', name: 'Paket auf dem Hallendach', place: 'Eisenkai · Hallendach', area: 'industrial', roof: { bx: 9, bz: 12, index: 0 } },
  { id: 'pk-8', group: 'packages', name: 'Paket Lagunenpromenade', place: 'Lagunenbucht · Promenade', area: 'beach', x: 151, z: 420 },
  { id: 'pk-9', group: 'packages', name: 'Paket Lobby', place: 'Neon Heights Tower · Lobby', area: 'downtown', x: 4.5, z: -3.5, interiorId: 'lobby' },
  { id: 'pk-10', group: 'packages', name: 'Paket Schotterpiste', place: 'Berg · Schotterpiste', area: 'mountain', x: 1110, z: -40, kind: 'mountain' },

  // ---- Postkarten (10)
  { id: 'pc-1', group: 'postcards', name: 'Postkarte Skyline-Allee', place: 'Neon Heights · Nebengasse', area: 'downtown', x: -169, z: -220 },
  { id: 'pc-2', group: 'postcards', name: 'Postkarte Kinofoyer', place: 'Neon Strip · Lichtspielhaus', area: 'neonstrip', x: 5, z: -3.5, interiorId: 'cinema' },
  { id: 'pc-3', group: 'postcards', name: 'Postkarte Marktweg', place: 'Palmenhain · Marktweg Ecke', area: 'residential', x: 169, z: -200 },
  { id: 'pc-4', group: 'postcards', name: 'Postkarte Palmenhain Süd', place: 'Palmenhain · Südrand', area: 'residential', x: 329, z: -360 },
  { id: 'pc-5', group: 'postcards', name: 'Postkarte Stegkopf', place: 'Hafenkai Eisenkai', area: 'industrial', x: -240, z: 690, kind: 'beach' },
  { id: 'pc-6', group: 'postcards', name: 'Postkarte Leuchtturm-Pfad', place: 'Lagunenbucht · Strand', area: 'beach', x: 280, z: 686, kind: 'beach' },
  { id: 'pc-7', group: 'postcards', name: 'Postkarte Promenade West', place: 'Lagunenbucht · Promenade', area: 'beach', x: 80, z: 650, kind: 'beach' },
  { id: 'pc-8', group: 'postcards', name: 'Postkarte Marktplatz', place: 'Altstadt · Marktplatz', area: 'altstadt', x: -40, z: -676 },
  { id: 'pc-9', group: 'postcards', name: 'Postkarte Billiardclub', place: 'Altstadt · Alte Münze', area: 'altstadt', x: 5, z: -4, interiorId: 'billiardClub' },
  { id: 'pc-10', group: 'postcards', name: 'Postkarte Casino-Vorplatz', place: 'Neon Strip · Casino', area: 'neonstrip', x: 643, z: -116 },

  // ---- Glücksbringer (10)
  { id: 'gl-1', group: 'charms', name: 'Glücksbringer Lindenweg', place: 'Neon Heights · Lindenweg', area: 'downtown', x: -246, z: -200 },
  { id: 'gl-2', group: 'charms', name: 'Glücksbringer Parkplatz West', place: 'Neon Heights · Parkplatz West', area: 'downtown', x: -260, z: -74 },
  { id: 'gl-3', group: 'charms', name: 'Glücksbringer Späti-Regal', place: 'Palmenhain · 24/7 Späti', area: 'residential', x: 4, z: -3, interiorId: 'shop247' },
  { id: 'gl-4', group: 'charms', name: 'Glücksbringer Café Palmenhof', place: 'Palmenhain · Café Palmenhof', area: 'residential', x: 4, z: -3, interiorId: 'cafe' },
  { id: 'gl-5', group: 'charms', name: 'Glücksbringer Werftstraße', place: 'Eisenkai · Kreuzung Werftstraße', area: 'industrial', x: -320, z: 160 },
  { id: 'gl-6', group: 'charms', name: 'Glücksbringer Werkstatt', place: 'Eisenkai · Schrauberei Kalle', area: 'industrial', x: -4, z: -3, interiorId: 'workshop' },
  { id: 'gl-7', group: 'charms', name: 'Glücksbringer Promenade Mitte', place: 'Lagunenbucht · Strandpromenade', area: 'beach', x: 320, z: 650, kind: 'beach' },
  { id: 'gl-8', group: 'charms', name: 'Glücksbringer auf dem Reihenhausdach', place: 'Lindenpark · Reihenhausdach', area: 'wohnpark', roof: { bx: 2, bz: 12, index: 3 } },
  { id: 'gl-9', group: 'charms', name: 'Glücksbringer Kronenviertel', place: 'Altstadt · Gasse', area: 'altstadt', x: 80, z: -720 },
  { id: 'gl-10', group: 'charms', name: 'Glücksbringer Adlerwarte', place: 'Berg · Aussichtspunkt Adlerwarte', area: 'mountain', x: 810, z: -97, kind: 'mountain' },

  // ---- Schallplatten (10)
  { id: 'vi-1', group: 'vinyls', name: 'Schallplatte Casino-Saal', place: 'Neon Strip · Casino Neon Bay', area: 'neonstrip', x: -5, z: -4, interiorId: 'casino' },
  { id: 'vi-2', group: 'vinyls', name: 'Schallplatte Wolkenstraße', place: 'Neon Heights · Kreuzung', area: 'downtown', x: -400, z: -160 },
  { id: 'vi-3', group: 'vinyls', name: 'Schallplatte Palmenhain Allee', place: 'Palmenhain · Allee', area: 'residential', x: 240, z: -80 },
  { id: 'vi-4', group: 'vinyls', name: 'Schallplatte Aurora-Park Süd', place: 'Palmenhain · Aurora-Park Süd', area: 'residential', x: 160, z: -400 },
  { id: 'vi-5', group: 'vinyls', name: 'Schallplatte Lagerhalle', place: 'Eisenkai · Lagerhalle', area: 'industrial', x: -480, z: 240 },
  { id: 'vi-6', group: 'vinyls', name: 'Schallplatte Kneipe', place: 'Hafen · Zum Rostigen Anker', area: 'industrial', x: 4, z: -3, interiorId: 'harborBar' },
  { id: 'vi-7', group: 'vinyls', name: 'Schallplatte Lagunenallee', place: 'Lagunenbucht · Lagunenallee', area: 'beach', x: 240, z: 320 },
  { id: 'vi-8', group: 'vinyls', name: 'Schallplatte Ostkai', place: 'Lagunenbucht · Ostkai Parkplatz', area: 'beach', x: 400, z: 80 },
  { id: 'vi-9', group: 'vinyls', name: 'Schallplatte Neon Strip Allee', place: 'Neon Strip · Allee', area: 'neonstrip', x: 720, z: -80 },
  { id: 'vi-10', group: 'vinyls', name: 'Schallplatte Neonrad', place: 'Neon Strip · Riesenrad', area: 'neonstrip', x: 640, z: -320 },

  // ---- Werkzeugteile (10)
  { id: 'wo-1', group: 'tools', name: 'Werkzeugteil Westrand', place: 'Neon Heights · Westrand', area: 'downtown', x: -480, z: -80 },
  { id: 'wo-2', group: 'tools', name: 'Werkzeugteil Kesselgasse', place: 'Neon Heights · Kesselgasse', area: 'downtown', x: -320, z: -400 },
  { id: 'wo-3', group: 'tools', name: 'Werkzeugteil Palmenhain Rand', place: 'Palmenhain · Ostrand', area: 'residential', x: 320, z: -480 },
  { id: 'wo-4', group: 'tools', name: 'Werkzeugteil Industriehof', place: 'Eisenkai · Industriehof', area: 'industrial', x: -160, z: 400 },
  { id: 'wo-5', group: 'tools', name: 'Werkzeugteil Containerlager', place: 'Eisenkai · Containerlager', area: 'industrial', x: -400, z: 480 },
  { id: 'wo-6', group: 'tools', name: 'Werkzeugteil Werftstraße Süd', place: 'Eisenkai · Werftstraße Süd', area: 'industrial', x: -80, z: 240 },
  { id: 'wo-7', group: 'tools', name: 'Werkzeugteil auf dem Reihenhausdach', place: 'Lindenpark · Reihenhausdach', area: 'wohnpark', roof: { bx: 2, bz: 12, index: 1 } },
  { id: 'wo-8', group: 'tools', name: 'Werkzeugteil Altstadt West', place: 'Altstadt · Westrand', area: 'altstadt', x: -320, z: -640 },
  { id: 'wo-9', group: 'tools', name: 'Werkzeugteil Bergstraße', place: 'Berg · Serpentine', area: 'mountain', x: 945, z: -70, kind: 'mountain' },
  { id: 'wo-10', group: 'tools', name: 'Werkzeugteil Bergtunnel', place: 'Bergtunnel · Mitte', area: 'mountain', x: 870, z: -160, kind: 'tunnel' },

  // ---- Alte Münzen (10)
  { id: 'mu-1', group: 'coins', name: 'Alte Münze Zentrum West', place: 'Neon Heights · Zentrum', area: 'downtown', x: -160, z: -80 },
  { id: 'mu-2', group: 'coins', name: 'Alte Münze Polizeiwache', place: 'Altstadt · Polizeiwache', area: 'altstadt', x: -4.5, z: -3.5, interiorId: 'policeStation' },
  { id: 'mu-3', group: 'coins', name: 'Alte Münze Aurora-Park West', place: 'Palmenhain · Aurora-Park West', area: 'residential', x: 80, z: -160 },
  { id: 'mu-4', group: 'coins', name: 'Alte Münze Hafenwache', place: 'Eisenkai · Hafenwache', area: 'industrial', x: -80, z: 80 },
  { id: 'mu-5', group: 'coins', name: 'Alte Münze Promenade Ost', place: 'Lagunenbucht · Promenade Ost', area: 'beach', x: 360, z: 648, kind: 'beach' },
  { id: 'mu-6', group: 'coins', name: 'Alte Münze Leuchtturm-Düne', place: 'Lagunenbucht · Leuchtturm', area: 'beach', x: 525, z: 710, kind: 'beach' },
  { id: 'mu-7', group: 'coins', name: 'Alte Münze Kuestenwurst', place: 'Lagunenbucht · Kuestenwurst', area: 'beach', x: -4, z: -3, interiorId: 'foodStand' },
  { id: 'mu-8', group: 'coins', name: 'Alte Münze Kronenviertel Ost', place: 'Altstadt · Ostrand', area: 'altstadt', x: 160, z: -720 },
  { id: 'mu-9', group: 'coins', name: 'Alte Münze Pixel-Palast', place: 'Neon Strip · Pixel-Palast', area: 'neonstrip', x: -5, z: -4, interiorId: 'arcadeHall' },
  { id: 'mu-10', group: 'coins', name: 'Alte Münze Bergtunnel Ost', place: 'Bergtunnel · Ostportal', area: 'mountain', x: 915, z: -160, kind: 'tunnel' },
];

export const COLLECTION_ITEMS: readonly CollectionItemDef[] = buildItems(RAW_ITEMS);

export const COLLECTION_ITEM_BY_ID: Readonly<Record<string, CollectionItemDef>> = Object.fromEntries(
  COLLECTION_ITEMS.map((item) => [item.id, item]),
);

export const ROOF_ITEM_COUNT = COLLECTION_ITEMS.filter((item) => item.kind === 'roof').length;
export const TUNNEL_ITEM_COUNT = COLLECTION_ITEMS.filter((item) => item.kind === 'tunnel').length;
export const INTERIOR_ITEM_COUNT = COLLECTION_ITEMS.filter((item) => item.kind === 'interior').length;

/** Sammelradius zu Fuß, im Fahrzeug und für E/AKTION. */
export const COLLECT_RADIUS_FOOT = 2.3;
export const COLLECT_RADIUS_VEHICLE = 4.2;
export const COLLECT_RADIUS_INTERACT = 4.6;
/** Senkrechte Toleranz (Spielerfüße zu Objekt-Standfläche), damit Dach-Funde nicht von unten zählen. */
export const COLLECT_MAX_HEIGHT_DIFF = 2.6;

export function isValidCollectionItemId(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(COLLECTION_ITEM_BY_ID, id);
}

/** Standhöhe des Objekts (Bodenhöhe für Nicht-Dächer/Nicht-Innenräume). */
export function itemRestY(item: CollectionItemDef, groundHeight: (x: number, z: number) => number): number {
  return item.interiorId ? 0 : item.roof ? (item.y ?? 0) - 1.0 : groundHeight(item.x, item.z);
}

/** Objektmitte (1 m über der Standfläche). */
export function itemWorldY(item: CollectionItemDef, groundHeight: (x: number, z: number) => number): number {
  return itemRestY(item, groundHeight) + 1.0;
}

/** Prüft, ob ein Spielerstand ein Objekt einsammeln kann (2D-Abstand + Höhe). */
export function canCollectItem(
  item: CollectionItemDef,
  player: { x: number; y: number; z: number },
  options: { radius: number; interiorId?: string | null; groundHeight?: (x: number, z: number) => number },
): boolean {
  if (item.interiorId) {
    if (options.interiorId !== item.interiorId) return false;
    return Math.hypot(item.x - player.x, item.z - player.z) <= options.radius;
  }
  if (options.interiorId) return false;
  const ground = options.groundHeight ?? (() => 0);
  const restY = itemRestY(item, ground);
  if (Math.abs(player.y - restY) > COLLECT_MAX_HEIGHT_DIFF) return false;
  return Math.hypot(item.x - player.x, item.z - player.z) <= options.radius;
}

/* ------------------------------------------------------------------ Foto-Motive */

export interface PhotoMotifDef {
  id: string;
  name: string;
  /** Kurzer Hinweis, wo/wie das Motiv zu finden ist (Album, unentdeckt). */
  hint: string;
  area: CollectionAreaId;
  x: number;
  z: number;
  radius: number;
  /** Nur bei Nacht (20–5 Uhr) gültig (Neon Strip bei Nacht). */
  nightOnly: boolean;
}

export const PHOTO_MOTIFS: readonly PhotoMotifDef[] = [
  {
    id: 'stadtblick',
    name: 'Stadtblick über Neon Bay',
    hint: 'Aussichtspunkt Stadtblick auf der Bergstraße',
    area: 'mountain',
    x: 814,
    z: -134,
    radius: 18,
    nightOnly: false,
  },
  {
    id: 'adlerwarte',
    name: 'Skyline-Panorama von der Adlerwarte',
    hint: 'Höchster Aussichtspunkt der Bergstraße',
    area: 'mountain',
    x: 810,
    z: -97,
    radius: 18,
    nightOnly: false,
  },
  {
    id: 'bergtunnel',
    name: 'Bergtunnel Kiefernberg',
    hint: 'Im Bergtunnel am östlichen Stadtrand',
    area: 'mountain',
    x: 865,
    z: -160,
    radius: 62,
    nightOnly: false,
  },
  {
    id: 'containerterminal',
    name: 'Containerterminal Eisenkai',
    hint: 'Zwischen den Containern im Hafen',
    area: 'industrial',
    x: -400,
    z: 520,
    radius: 60,
    nightOnly: false,
  },
  {
    id: 'hafenkai',
    name: 'Hafenkai Eisenkai',
    hint: 'An den Stegen am Hafenkai',
    area: 'industrial',
    x: -240,
    z: 690,
    radius: 48,
    nightOnly: false,
  },
  {
    id: 'lagunenstrand',
    name: 'Lagunenstrand',
    hint: 'Am Sandstrand der Lagunenbucht',
    area: 'beach',
    x: 280,
    z: 690,
    radius: 55,
    nightOnly: false,
  },
  {
    id: 'leuchtturm',
    name: 'Leuchtturm Lagunenbucht',
    hint: 'Am Leuchtturm am Ostende des Strandes',
    area: 'beach',
    x: 520,
    z: 700,
    radius: 38,
    nightOnly: false,
  },
  {
    id: 'promenade',
    name: 'Lagunenpromenade',
    hint: 'Auf der Promenade an der Lagune',
    area: 'beach',
    x: 160,
    z: 650,
    radius: 38,
    nightOnly: false,
  },
  {
    id: 'neonstrip-nacht',
    name: 'Neon Strip bei Nacht',
    hint: 'Neon Strip bei Nacht (20–5 Uhr)',
    area: 'neonstrip',
    x: 680,
    z: -120,
    radius: 70,
    nightOnly: true,
  },
  {
    id: 'neonrad',
    name: 'Neonrad – Riesenrad',
    hint: 'Am Riesenrad auf dem Neon Strip',
    area: 'neonstrip',
    x: 680,
    z: -440,
    radius: 48,
    nightOnly: false,
  },
  {
    id: 'marktplatz',
    name: 'Marktplatz Altstadt',
    hint: 'Auf dem Marktplatz im Kronenviertel',
    area: 'altstadt',
    x: -40,
    z: -680,
    radius: 42,
    nightOnly: false,
  },
  {
    id: 'lindenpark',
    name: 'Lindenpark mit Teich',
    hint: 'Am Teich im Lindenpark',
    area: 'wohnpark',
    x: -680,
    z: -40,
    radius: 48,
    nightOnly: false,
  },
];

export const PHOTO_MOTIF_TOTAL = PHOTO_MOTIFS.length;
export const PHOTO_MOTIF_BY_ID: Readonly<Record<string, PhotoMotifDef>> = Object.fromEntries(
  PHOTO_MOTIFS.map((motif) => [motif.id, motif]),
);

export const NIGHT_START_HOUR = 20;
export const NIGHT_END_HOUR = 5;
export const PHOTO_REWARD_CASH = 120;
export const PHOTO_ALBUM_REWARD: CollectionRewardDef = { cash: 3000, vehicleId: 'rabe600' };
export const PHOTO_ALBUM_REWARD_LABEL = '3.000 $ + Fahrzeug Rabe 600 (Motorrad)';
export const MAX_ALBUM_PHOTO_CHARS = 180000;

/** Nacht für das Motiv „Neon Strip bei Nacht“ (20:00 bis 05:00). */
export function isNightHour(hours: number): boolean {
  const h = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 12;
  return h >= NIGHT_START_HOUR || h < NIGHT_END_HOUR;
}

export interface PhotoDetection {
  /** Passendes Motiv zur Position (und Tageszeit) oder null. */
  motif: PhotoMotifDef | null;
  /** Motiv in Reichweite, aber nur bei Nacht gültig (tagsüber). */
  wrongTime: PhotoMotifDef | null;
}

/** Motiv-Erkennung in der Nähe der Spielerposition (Innenräume zählen nicht). */
export function detectPhotoMotif(
  x: number,
  z: number,
  hours: number,
  options: { inside?: boolean } = {},
): PhotoDetection {
  if (options.inside) return { motif: null, wrongTime: null };
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { motif: null, wrongTime: null };
  const night = isNightHour(hours);
  let best: PhotoMotifDef | null = null;
  let bestDist = Infinity;
  let wrong: PhotoMotifDef | null = null;
  let wrongDist = Infinity;
  for (const motif of PHOTO_MOTIFS) {
    const d = Math.hypot(motif.x - x, motif.z - z);
    if (d > motif.radius) continue;
    if (motif.nightOnly && !night) {
      if (d < wrongDist) {
        wrongDist = d;
        wrong = motif;
      }
      continue;
    }
    if (d < bestDist) {
      bestDist = d;
      best = motif;
    }
  }
  return { motif: best, wrongTime: wrong };
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface CollectionPhotoEntry {
  motifId: string;
  at: number;
  /** Kleines JPEG als Data-URL (kann bei fehlender Quelle null sein). */
  data: string | null;
}

export interface CollectionSave {
  /** IDs der eingesammelten Objekte (einmalig). */
  found: string[];
  /** Bereits ausgezahlte Gruppen-Belohnungen. */
  groupRewards: CollectionGroupId[];
  /** Belohnung für alle 60 Objekte ausgezahlt. */
  fullReward: boolean;
  /** Foto-Album: erkannte Motive mit Bild. */
  photoAlbum: CollectionPhotoEntry[];
  /** Je Motiv bereits ausgezahlte Foto-Belohnung. */
  photoRewards: string[];
  /** Belohnung für alle 12 Foto-Motive ausgezahlt. */
  albumReward: boolean;
  /** Optionale Sammelansicht auf der Handy-Karte (grobe Gebiete). */
  mapView: boolean;
}

export function createDefaultCollectionSave(): CollectionSave {
  return {
    found: [],
    groupRewards: [],
    fullReward: false,
    photoAlbum: [],
    photoRewards: [],
    albumReward: false,
    mapView: false,
  };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

export function sanitizeCollectionSave(raw: unknown): CollectionSave {
  const source = asRecord(raw);
  const out = createDefaultCollectionSave();
  if (Array.isArray(source.found)) {
    for (const entry of source.found) {
      if (typeof entry === 'string' && isValidCollectionItemId(entry) && !out.found.includes(entry)) out.found.push(entry);
    }
  }
  if (Array.isArray(source.groupRewards)) {
    for (const entry of source.groupRewards) {
      if (typeof entry === 'string' && entry in COLLECTION_GROUP_BY_ID && !out.groupRewards.includes(entry as CollectionGroupId)) {
        out.groupRewards.push(entry as CollectionGroupId);
      }
    }
  }
  out.fullReward = source.fullReward === true;
  if (Array.isArray(source.photoAlbum)) {
    for (const entry of source.photoAlbum) {
      const row = asRecord(entry);
      const motifId = row.motifId;
      if (typeof motifId !== 'string' || !(motifId in PHOTO_MOTIF_BY_ID)) continue;
      if (out.photoAlbum.some((item) => item.motifId === motifId)) continue;
      const at = typeof row.at === 'number' && Number.isFinite(row.at) ? Math.max(0, Math.round(row.at)) : 0;
      const data = typeof row.data === 'string' && row.data.startsWith('data:image/') && row.data.length <= MAX_ALBUM_PHOTO_CHARS
        ? row.data
        : null;
      out.photoAlbum.push({ motifId, at, data });
    }
  }
  out.photoAlbum.sort((a, b) => a.at - b.at);
  if (Array.isArray(source.photoRewards)) {
    for (const entry of source.photoRewards) {
      if (typeof entry === 'string' && entry in PHOTO_MOTIF_BY_ID && !out.photoRewards.includes(entry)) {
        out.photoRewards.push(entry);
      }
    }
  }
  out.albumReward = source.albumReward === true;
  out.mapView = source.mapView === true;
  return out;
}

/* ------------------------------------------------------------------ Belohnungen & Fortschritt */

export interface CollectionRewardEvent {
  kind: 'cash' | 'vehicle' | 'outfit';
  amount?: number;
  vehicleId?: string;
  outfitId?: string;
  label: string;
}

function rewardEvents(def: CollectionRewardDef, label: string): CollectionRewardEvent[] {
  const events: CollectionRewardEvent[] = [];
  if (typeof def.cash === 'number' && def.cash > 0) {
    events.push({ kind: 'cash', amount: Math.round(def.cash), label });
  }
  if (def.vehicleId) events.push({ kind: 'vehicle', vehicleId: def.vehicleId, label });
  if (def.outfitId) events.push({ kind: 'outfit', outfitId: def.outfitId, label });
  return events;
}

export interface CollectItemResult {
  save: CollectionSave;
  collected: CollectionItemDef | null;
  /** Bereits vorher eingesammelt (kein neuer Fund). */
  already: boolean;
  /** In diesem Schritt abgeschlossene Gruppen. */
  completedGroups: CollectionGroupDef[];
  /** Volle Sammlung in diesem Schritt erreicht. */
  completedFull: boolean;
  rewards: CollectionRewardEvent[];
}

/** Reines Einsammeln: markiert ein Objekt, schließt Gruppen ab und vergibt Belohnungen genau einmal. */
export function collectItem(save: CollectionSave, itemId: string): CollectItemResult {
  const clean = sanitizeCollectionSave(save);
  const def = COLLECTION_ITEM_BY_ID[itemId];
  if (!def) return { save: clean, collected: null, already: false, completedGroups: [], completedFull: false, rewards: [] };
  if (clean.found.includes(itemId)) {
    return { save: clean, collected: def, already: true, completedGroups: [], completedFull: false, rewards: [] };
  }
  clean.found.push(itemId);
  const next = sanitizeCollectionSave(clean);

  const completedGroups: CollectionGroupDef[] = [];
  const rewards: CollectionRewardEvent[] = [];
  const group = COLLECTION_GROUP_BY_ID[def.group];
  const groupFound = next.found.filter((id) => COLLECTION_ITEM_BY_ID[id]?.group === def.group).length;
  if (groupFound >= COLLECTION_GROUP_SIZE && !next.groupRewards.includes(group.id)) {
    next.groupRewards.push(group.id);
    completedGroups.push(group);
    rewards.push(...rewardEvents(group.reward, `Sammlung komplett: ${group.name}`));
  }
  let completedFull = false;
  if (next.found.length >= COLLECTION_TOTAL && !next.fullReward) {
    next.fullReward = true;
    completedFull = true;
    rewards.push(...rewardEvents(FULL_COLLECTION_REWARD, 'Volle Sammlung (60/60)'));
  }
  return { save: sanitizeCollectionSave(next), collected: def, already: false, completedGroups, completedFull, rewards };
}

export interface RegisterPhotoResult {
  save: CollectionSave;
  motif: PhotoMotifDef | null;
  status: 'new' | 'already' | 'invalid';
  rewards: CollectionRewardEvent[];
  albumComplete: boolean;
}

/** Reines Eintragen eines erkannten Foto-Motivs ins Album (mit Belohnungen genau einmal). */
export function registerPhoto(save: CollectionSave, motifId: string, data: string | null, at: number): RegisterPhotoResult {
  const clean = sanitizeCollectionSave(save);
  const motif = PHOTO_MOTIF_BY_ID[motifId];
  if (!motif) return { save: clean, motif: null, status: 'invalid', rewards: [], albumComplete: false };
  if (clean.photoAlbum.some((entry) => entry.motifId === motifId)) {
    return { save: clean, motif, status: 'already', rewards: [], albumComplete: clean.photoAlbum.length >= PHOTO_MOTIF_TOTAL };
  }
  const safeAt = Number.isFinite(at) && at > 0 ? Math.round(at) : 0;
  const safeData = typeof data === 'string' && data.startsWith('data:image/') && data.length <= MAX_ALBUM_PHOTO_CHARS ? data : null;
  clean.photoAlbum.push({ motifId, at: safeAt, data: safeData });
  clean.photoAlbum.sort((a, b) => a.at - b.at);
  const rewards: CollectionRewardEvent[] = [];
  if (!clean.photoRewards.includes(motifId)) {
    clean.photoRewards.push(motifId);
    rewards.push(...rewardEvents({ cash: PHOTO_REWARD_CASH }, `Foto-Motiv: ${motif.name}`));
  }
  let albumComplete = false;
  if (clean.photoAlbum.length >= PHOTO_MOTIF_TOTAL && !clean.albumReward) {
    clean.albumReward = true;
    albumComplete = true;
    rewards.push(...rewardEvents(PHOTO_ALBUM_REWARD, 'Foto-Album komplett (12/12)'));
  }
  return { save: sanitizeCollectionSave(clean), motif, status: 'new', rewards, albumComplete };
}

export interface CollectionGroupProgress {
  id: CollectionGroupId;
  name: string;
  itemLabel: string;
  color: string;
  found: number;
  total: number;
  done: boolean;
  rewardClaimed: boolean;
  rewardLabel: string;
}

export interface PhotoMotifProgress {
  id: string;
  name: string;
  hint: string;
  area: CollectionAreaId;
  found: boolean;
  at: number | null;
  photo: CollectionPhotoEntry | null;
}

export interface CollectionProgress {
  found: number;
  total: number;
  groups: CollectionGroupProgress[];
  fullRewardClaimed: boolean;
  fullRewardLabel: string;
  photosFound: number;
  photosTotal: number;
  photos: PhotoMotifProgress[];
  albumRewardClaimed: boolean;
  albumRewardLabel: string;
  mapView: boolean;
}

/** Fortschritt für HUD, Handy-Album und Statistik. */
export function getCollectionProgress(save: CollectionSave | undefined): CollectionProgress {
  const data = sanitizeCollectionSave(save);
  const foundSet = new Set(data.found);
  const groups: CollectionGroupProgress[] = COLLECTION_GROUPS.map((group) => {
    const found = COLLECTION_ITEMS.filter((item) => item.group === group.id && foundSet.has(item.id)).length;
    return {
      id: group.id,
      name: group.name,
      itemLabel: group.itemLabel,
      color: group.color,
      found,
      total: COLLECTION_GROUP_SIZE,
      done: found >= COLLECTION_GROUP_SIZE,
      rewardClaimed: data.groupRewards.includes(group.id),
      rewardLabel: group.rewardLabel,
    };
  });
  const albumById = new Map(data.photoAlbum.map((entry) => [entry.motifId, entry]));
  const photos: PhotoMotifProgress[] = PHOTO_MOTIFS.map((motif) => {
    const entry = albumById.get(motif.id) ?? null;
    return {
      id: motif.id,
      name: motif.name,
      hint: motif.hint,
      area: motif.area,
      found: entry !== null,
      at: entry ? entry.at : null,
      photo: entry,
    };
  });
  return {
    found: data.found.length,
    total: COLLECTION_TOTAL,
    groups,
    fullRewardClaimed: data.fullReward,
    fullRewardLabel: FULL_COLLECTION_REWARD_LABEL,
    photosFound: data.photoAlbum.length,
    photosTotal: PHOTO_MOTIF_TOTAL,
    photos,
    albumRewardClaimed: data.albumReward,
    albumRewardLabel: PHOTO_ALBUM_REWARD_LABEL,
    mapView: data.mapView,
  };
}

/** Kurzer HUD-Text: „Sammlung 3/60 · Album 1/12“. */
export function formatCollectionHud(save: CollectionSave | undefined): string {
  const data = sanitizeCollectionSave(save);
  return `Sammlung ${data.found.length}/${COLLECTION_TOTAL} · Album ${data.photoAlbum.length}/${PHOTO_MOTIF_TOTAL}`;
}

/* ------------------------------------------------------------------ Sammelansicht (grobe Gebiete) */

export interface CollectionMapArea {
  id: CollectionAreaId;
  label: string;
  x: number;
  z: number;
  radius: number;
  color: string;
  remaining: number;
  total: number;
}

/**
 * Gebiete für die optionale Sammelansicht: zeigt nur ungefähre Regionen mit offenen
 * Objekten und deren Anzahl – nie die genaue Stelle. Fertige Gebiete verschwinden.
 */
export function getCollectionMapAreas(save: CollectionSave | undefined): CollectionMapArea[] {
  const data = sanitizeCollectionSave(save);
  const foundSet = new Set(data.found);
  const out: CollectionMapArea[] = [];
  for (const area of COLLECTION_AREAS) {
    const items = COLLECTION_ITEMS.filter((item) => item.area === area.id);
    if (items.length === 0) continue;
    const remaining = items.filter((item) => !foundSet.has(item.id)).length;
    if (remaining === 0) continue;
    out.push({
      id: area.id,
      label: area.label,
      x: area.x,
      z: area.z,
      radius: area.radius,
      color: area.color,
      remaining,
      total: items.length,
    });
  }
  return out;
}
