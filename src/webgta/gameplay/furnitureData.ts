import {
  SAFEHOUSE_BY_ID,
  SAFEHOUSE_IDS,
  type SafehouseDef,
  type SafehouseId,
} from './safehouseData';

/**
 * Möbelkatalog und Einrichtung der Wohnungen (ab v6.3).
 * Reine Daten und Logik ohne Three/DOM, damit testbar.
 * Die 3D-Umsetzung liegt in furnitureRooms.ts / safehouseRooms.ts, die Bedienung in Interiors.ts.
 */

export type FurnitureType =
  | 'sofa'
  | 'table'
  | 'chair'
  | 'bed'
  | 'shelf'
  | 'lamp'
  | 'rug'
  | 'tv'
  | 'plant'
  | 'poster'
  | 'kitchen'
  | 'shower'
  | 'sink'
  | 'fridge'
  | 'wardrobe'
  | 'dresser'
  | 'kettle'
  | 'coffeeMachine'
  | 'desk';

export interface FurnitureColor {
  id: string;
  label: string;
  /** Hex-Farbe für 3D und Vorschau. */
  hex: string;
}

export interface FurnitureDef {
  type: FurnitureType;
  name: string;
  /** Preis in Dollar (40 bis 900). */
  price: number;
  /** Grundfläche in Metern (Breite x Tiefe, ohne Drehung). */
  width: number;
  depth: number;
  height: number;
  /** Flach (Teppich) oder an der Wand (Poster): kein Kollisionsblocker. */
  noCollider?: boolean;
  colors: readonly FurnitureColor[];
}

/** Ein platziertes Möbelstück in einer Wohnung. */
export interface FurnitureItem {
  id: string;
  type: FurnitureType;
  color: string;
  x: number;
  z: number;
  /** Drehung um die Hochachse im Bogenmaß. */
  rot: number;
}

/** Einrichtung je Wohnung (additiv im Spielstand). */
export interface FurnitureSave {
  layouts: Record<SafehouseId, FurnitureItem[]>;
}

export const FURNITURE_ROTATION_STEP = Math.PI / 4;
export const FURNITURE_WALL_MARGIN = 0.06;
/** Heilung durch eine Mahlzeit an der Küchenzeile. */
export const KITCHEN_MEAL_HEAL = 30;
/** Bevorratung je Wohnung: so viele Teile passen maximal hinein. */
export const FURNITURE_MAX_ITEMS = 40;

export const FURNITURE_DEFS: readonly FurnitureDef[] = [
  {
    type: 'sofa',
    name: 'Sofa',
    price: 320,
    width: 2.2,
    depth: 0.95,
    height: 0.85,
    colors: [
      { id: 'grau', label: 'Grau', hex: '#7a8794' },
      { id: 'blau', label: 'Blau', hex: '#3f6fa8' },
      { id: 'gruen', label: 'Grün', hex: '#4a8a5c' },
    ],
  },
  {
    type: 'table',
    name: 'Tisch',
    price: 120,
    width: 1.2,
    depth: 0.7,
    height: 0.75,
    colors: [
      { id: 'eiche', label: 'Eiche', hex: '#8a5a36' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
      { id: 'weiss', label: 'Weiß', hex: '#e8e4dc' },
    ],
  },
  {
    type: 'chair',
    name: 'Stuhl',
    price: 60,
    width: 0.55,
    depth: 0.55,
    height: 0.9,
    colors: [
      { id: 'schwarz', label: 'Schwarz', hex: '#262a30' },
      { id: 'rot', label: 'Rot', hex: '#b8433c' },
      { id: 'beige', label: 'Beige', hex: '#cbb99a' },
    ],
  },
  {
    type: 'bed',
    name: 'Bett',
    price: 420,
    width: 1.6,
    depth: 2.1,
    height: 0.6,
    colors: [
      { id: 'weiss', label: 'Weiß', hex: '#eee9df' },
      { id: 'grau', label: 'Grau', hex: '#8a929c' },
      { id: 'blau', label: 'Blau', hex: '#4a6a9a' },
    ],
  },
  {
    type: 'shelf',
    name: 'Regal',
    price: 180,
    width: 1.2,
    depth: 0.4,
    height: 1.9,
    colors: [
      { id: 'eiche', label: 'Eiche', hex: '#8a5a36' },
      { id: 'weiss', label: 'Weiß', hex: '#e8e4dc' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
    ],
  },
  {
    type: 'lamp',
    name: 'Lampe',
    price: 90,
    width: 0.4,
    depth: 0.4,
    height: 1.65,
    colors: [
      { id: 'warm', label: 'Warm', hex: '#ffcf8a' },
      { id: 'weiss', label: 'Weiß', hex: '#f2f4f6' },
      { id: 'neon', label: 'Neon', hex: '#ff5fc8' },
    ],
  },
  {
    type: 'rug',
    name: 'Teppich',
    price: 70,
    width: 2.6,
    depth: 1.8,
    height: 0.03,
    noCollider: true,
    colors: [
      { id: 'grau', label: 'Grau', hex: '#5a6470' },
      { id: 'rot', label: 'Rot', hex: '#8a3a3a' },
      { id: 'petrol', label: 'Petrol', hex: '#2f6b6b' },
    ],
  },
  {
    type: 'tv',
    name: 'Fernseher',
    price: 650,
    width: 1.4,
    depth: 0.4,
    height: 1.3,
    colors: [
      { id: 'schwarz', label: 'Schwarz', hex: '#17191d' },
      { id: 'silber', label: 'Silber', hex: '#b8bec6' },
    ],
  },
  {
    type: 'plant',
    name: 'Pflanze',
    price: 40,
    width: 0.5,
    depth: 0.5,
    height: 1.4,
    colors: [
      { id: 'gruen', label: 'Grün', hex: '#2e8b4a' },
      { id: 'oliv', label: 'Oliv', hex: '#6a7a3a' },
    ],
  },
  {
    type: 'poster',
    name: 'Poster',
    price: 45,
    width: 0.7,
    depth: 0.08,
    height: 1.0,
    noCollider: true,
    colors: [
      { id: 'blau', label: 'Blau', hex: '#3a7bd5' },
      { id: 'pink', label: 'Pink', hex: '#ff5fa2' },
      { id: 'gold', label: 'Gold', hex: '#d9a441' },
    ],
  },
  {
    type: 'kitchen',
    name: 'Küchenzeile',
    price: 900,
    width: 2.4,
    depth: 0.65,
    height: 0.95,
    colors: [
      { id: 'weiss', label: 'Weiß', hex: '#e8e4dc' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
      { id: 'holz', label: 'Holz', hex: '#8a5a36' },
    ],
  },
  {
    type: 'shower',
    name: 'Dusche',
    price: 380,
    width: 1.0,
    depth: 1.0,
    height: 2.1,
    colors: [
      { id: 'weiss', label: 'Weiß', hex: '#eef1f3' },
      { id: 'silber', label: 'Silber', hex: '#b8bec6' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
    ],
  },
  {
    type: 'sink',
    name: 'Waschbecken',
    price: 160,
    width: 0.6,
    depth: 0.45,
    height: 0.85,
    colors: [
      { id: 'weiss', label: 'Weiß', hex: '#eef1f3' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
      { id: 'holz', label: 'Holz', hex: '#8a5a36' },
    ],
  },
  {
    type: 'fridge',
    name: 'Kühlschrank',
    price: 450,
    width: 0.7,
    depth: 0.7,
    height: 1.85,
    colors: [
      { id: 'silber', label: 'Silber', hex: '#b8bec6' },
      { id: 'weiss', label: 'Weiß', hex: '#eef1f3' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
    ],
  },
  {
    type: 'wardrobe',
    name: 'Kleiderschrank',
    price: 340,
    width: 1.2,
    depth: 0.6,
    height: 2.05,
    colors: [
      { id: 'eiche', label: 'Eiche', hex: '#8a5a36' },
      { id: 'weiss', label: 'Weiß', hex: '#e8e4dc' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
    ],
  },
  {
    type: 'dresser',
    name: 'Ankleide',
    price: 260,
    width: 1.0,
    depth: 0.5,
    height: 1.1,
    colors: [
      { id: 'eiche', label: 'Eiche', hex: '#8a5a36' },
      { id: 'weiss', label: 'Weiß', hex: '#e8e4dc' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
    ],
  },
  {
    type: 'kettle',
    name: 'Wasserkocher',
    price: 65,
    width: 0.35,
    depth: 0.35,
    height: 0.32,
    colors: [
      { id: 'silber', label: 'Silber', hex: '#b8bec6' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
    ],
  },
  {
    type: 'coffeeMachine',
    name: 'Kaffeemaschine',
    price: 190,
    width: 0.4,
    depth: 0.4,
    height: 0.45,
    colors: [
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
      { id: 'silber', label: 'Silber', hex: '#b8bec6' },
      { id: 'rot', label: 'Rot', hex: '#b8433c' },
    ],
  },
  {
    type: 'desk',
    name: 'Schreibtisch',
    price: 300,
    width: 1.4,
    depth: 0.7,
    height: 0.78,
    colors: [
      { id: 'eiche', label: 'Eiche', hex: '#8a5a36' },
      { id: 'schwarz', label: 'Schwarz', hex: '#22252b' },
      { id: 'weiss', label: 'Weiß', hex: '#e8e4dc' },
    ],
  },
];

export const FURNITURE_TYPES: readonly FurnitureType[] = FURNITURE_DEFS.map((def) => def.type);
export const FURNITURE_BY_TYPE: Readonly<Record<FurnitureType, FurnitureDef>> = Object.fromEntries(
  FURNITURE_DEFS.map((def) => [def.type, def]),
) as Record<FurnitureType, FurnitureDef>;

export function isFurnitureType(value: unknown): value is FurnitureType {
  return typeof value === 'string' && (FURNITURE_TYPES as readonly string[]).includes(value);
}

export function getFurnitureDef(type: FurnitureType): FurnitureDef {
  return FURNITURE_BY_TYPE[type];
}

export function getFurnitureColor(def: FurnitureDef, colorId: string): FurnitureColor {
  return def.colors.find((color) => color.id === colorId) ?? def.colors[0]!;
}

export function furniturePrice(type: FurnitureType, colorId?: string): number {
  const def = FURNITURE_BY_TYPE[type];
  if (!def) return 0;
  // Jede Farbe kostet gleich viel; unbekannte Farben fallen auf die erste Farbe zurück.
  void colorId;
  return def.price;
}

/** Drehung auf 45°-Schritte normalisieren (0 bis < 2π). */
export function snapFurnitureRotation(rot: number): number {
  const safe = Number.isFinite(rot) ? rot : 0;
  const step = Math.round(safe / FURNITURE_ROTATION_STEP) * FURNITURE_ROTATION_STEP;
  const tau = Math.PI * 2;
  return ((step % tau) + tau) % tau;
}

/** Halbe Ausdehnung der gedrehten Grundfläche entlang X und Z (Achsen-Box). */
export function furnitureFootprint(type: FurnitureType, rot: number): { ex: number; ez: number } {
  const def = FURNITURE_BY_TYPE[type];
  const hw = def.width / 2;
  const hd = def.depth / 2;
  const c = Math.abs(Math.cos(rot));
  const s = Math.abs(Math.sin(rot));
  return { ex: c * hw + s * hd, ez: s * hw + c * hd };
}

/** Liegt das Möbelstück vollständig im Raum (mit Wandabstand)? */
export function isInsideRoom(def: SafehouseDef, item: Pick<FurnitureItem, 'type' | 'x' | 'z' | 'rot'>): boolean {
  if (!Number.isFinite(item.x) || !Number.isFinite(item.z) || !Number.isFinite(item.rot)) return false;
  const { ex, ez } = furnitureFootprint(item.type, item.rot);
  const halfW = def.width / 2;
  const halfD = def.depth / 2;
  const eps = 0.001;
  return (
    ex <= halfW - FURNITURE_WALL_MARGIN + eps &&
    ez <= halfD - FURNITURE_WALL_MARGIN + eps &&
    Math.abs(item.x) + ex <= halfW - FURNITURE_WALL_MARGIN + eps &&
    Math.abs(item.z) + ez <= halfD - FURNITURE_WALL_MARGIN + eps
  );
}

/** Position so verschieben, dass das Möbelstück nicht in die Wände ragt. */
export function clampFurniturePosition(
  def: SafehouseDef,
  type: FurnitureType,
  rot: number,
  x: number,
  z: number,
): { x: number; z: number } {
  const { ex, ez } = furnitureFootprint(type, rot);
  const maxX = Math.max(0, def.width / 2 - FURNITURE_WALL_MARGIN - ex);
  const maxZ = Math.max(0, def.depth / 2 - FURNITURE_WALL_MARGIN - ez);
  const safeX = Number.isFinite(x) ? x : 0;
  const safeZ = Number.isFinite(z) ? z : 0;
  return {
    x: Math.max(-maxX, Math.min(maxX, safeX)),
    z: Math.max(-maxZ, Math.min(maxZ, safeZ)),
  };
}

/** Überlappen sich zwei Möbelstücke? Teppich und Poster blockieren nicht. */
export function furnitureOverlap(a: FurnitureItem, b: FurnitureItem): boolean {
  const defA = FURNITURE_BY_TYPE[a.type];
  const defB = FURNITURE_BY_TYPE[b.type];
  if (defA.noCollider || defB.noCollider) return false;
  const fa = furnitureFootprint(a.type, a.rot);
  const fb = furnitureFootprint(b.type, b.rot);
  const gap = 0.02;
  return (
    Math.abs(a.x - b.x) < fa.ex + fb.ex - gap &&
    Math.abs(a.z - b.z) < fa.ez + fb.ez - gap
  );
}

/** Prüft einen Platzierungsvorschlag gegen Wände und andere Möbel. */
export function canPlaceFurniture(
  def: SafehouseDef,
  items: readonly FurnitureItem[],
  candidate: Pick<FurnitureItem, 'id' | 'type' | 'x' | 'z' | 'rot'>,
  ignoreId?: string,
): boolean {
  if (!isInsideRoom(def, candidate)) return false;
  const probe: FurnitureItem = {
    id: candidate.id,
    type: candidate.type,
    color: 'x',
    x: candidate.x,
    z: candidate.z,
    rot: candidate.rot,
  };
  for (const other of items) {
    if (other.id === ignoreId || other.id === candidate.id) continue;
    if (furnitureOverlap(probe, other)) return false;
  }
  return true;
}

function makeItemId(existing: readonly FurnitureItem[], seq: number): string {
  const used = new Set(existing.map((item) => item.id));
  let n = seq;
  let id = `m-${n}`;
  while (used.has(id)) {
    n += 1;
    id = `m-${n}`;
  }
  return id;
}

/** Fügt ein Möbelstück an einer freien Stelle hinzu (Reihen-Gitter). */
export function findFreeFurnitureSpot(
  room: SafehouseDef,
  items: readonly FurnitureItem[],
  type: FurnitureType,
  colorId: string,
): { items: FurnitureItem[]; item: FurnitureItem } | null {
  if (items.length >= FURNITURE_MAX_ITEMS) return null;
  const def = FURNITURE_BY_TYPE[type];
  const color = getFurnitureColor(def, colorId);
  const { ex, ez } = furnitureFootprint(type, 0);
  const stepX = Math.max(ex * 2 + 0.35, 0.7);
  const stepZ = Math.max(ez * 2 + 0.35, 0.7);
  const maxX = Math.max(0, room.width / 2 - FURNITURE_WALL_MARGIN - ex);
  const maxZ = Math.max(0, room.depth / 2 - FURNITURE_WALL_MARGIN - ez);
  for (let z = -maxZ; z <= maxZ + 0.001; z += stepZ) {
    for (let x = -maxX; x <= maxX + 0.001; x += stepX) {
      const id = makeItemId(items, items.length + 1);
      const candidate: FurnitureItem = { id, type, color: color.id, x, z, rot: 0 };
      if (!canPlaceFurniture(room, items, candidate)) continue;
      return { items: [...items, candidate], item: candidate };
    }
  }
  return null;
}

export type FurnitureOrderResult =
  | {
      ok: true;
      items: FurnitureItem[];
      item: FurnitureItem;
      cashDelta: number;
      price: number;
      message: string;
    }
  | { ok: false; reason: 'unknown' | 'color' | 'poor' | 'no-space'; message: string };

/** Möbelstück bestellen: Geld abziehen und an einer freien Stelle in den Raum setzen. */
export function orderFurniture(
  room: SafehouseDef,
  items: readonly FurnitureItem[],
  type: string,
  colorId: string,
  cash: number,
): FurnitureOrderResult {
  if (!isFurnitureType(type)) return { ok: false, reason: 'unknown', message: 'Unbekanntes Möbelstück' };
  const def = FURNITURE_BY_TYPE[type];
  if (!def.colors.some((color) => color.id === colorId)) {
    return { ok: false, reason: 'color', message: 'Unbekannte Farbe' };
  }
  const safeCash = Number.isFinite(cash) ? cash : 0;
  if (safeCash < def.price) {
    return {
      ok: false,
      reason: 'poor',
      message: `Zu wenig Geld (${def.price - Math.floor(safeCash)} $ fehlen)`,
    };
  }
  const placed = findFreeFurnitureSpot(room, items, def.type, colorId);
  if (!placed) {
    return { ok: false, reason: 'no-space', message: 'Kein Platz mehr frei – erst etwas verschieben oder entfernen' };
  }
  return {
    ok: true,
    items: placed.items,
    item: placed.item,
    cashDelta: -def.price,
    price: def.price,
    message: `${def.name} geliefert (−${def.price} $)`,
  };
}

/** Möbelstück verschieben (an Wände geklemmt; blockiert bei Kollision mit anderen Möbeln). */
export function moveFurnitureItem(
  room: SafehouseDef,
  items: readonly FurnitureItem[],
  id: string,
  x: number,
  z: number,
): { items: FurnitureItem[]; item: FurnitureItem } | null {
  const current = items.find((item) => item.id === id);
  if (!current) return null;
  const clamped = clampFurniturePosition(room, current.type, current.rot, x, z);
  const moved: FurnitureItem = { ...current, x: clamped.x, z: clamped.z };
  if (!canPlaceFurniture(room, items, moved, id)) return null;
  return { items: items.map((item) => (item.id === id ? moved : item)), item: moved };
}

/** Möbelstück um 45°-Schritte drehen (blockiert, wenn es danach irgendwo anstößt). */
export function rotateFurnitureItem(
  room: SafehouseDef,
  items: readonly FurnitureItem[],
  id: string,
  steps = 1,
): { items: FurnitureItem[]; item: FurnitureItem } | null {
  const current = items.find((item) => item.id === id);
  if (!current) return null;
  const rot = snapFurnitureRotation(current.rot + steps * FURNITURE_ROTATION_STEP);
  const clamped = clampFurniturePosition(room, current.type, rot, current.x, current.z);
  const rotated: FurnitureItem = { ...current, rot, x: clamped.x, z: clamped.z };
  if (!canPlaceFurniture(room, items, rotated, id)) return null;
  return { items: items.map((item) => (item.id === id ? rotated : item)), item: rotated };
}

export function removeFurnitureItem(items: readonly FurnitureItem[], id: string): FurnitureItem[] {
  return items.filter((item) => item.id !== id);
}

export function hasFurniture(items: readonly FurnitureItem[], type: FurnitureType): boolean {
  return items.some((item) => item.type === type);
}

export function findFurniture(items: readonly FurnitureItem[], type: FurnitureType): FurnitureItem | null {
  return items.find((item) => item.type === type) ?? null;
}

// ------------------------------------------------------------ Standard-Einrichtung

function defaultItem(
  id: SafehouseId,
  type: FurnitureType,
  colorId: string,
  x: number,
  z: number,
  rot = 0,
): FurnitureItem {
  return { id: `std-${id}-${type}`, type, color: colorId, x, z, rot };
}

/** Standardmöbel je Wohnung (auch für alte Spielstände ohne Einrichtung). */
export function defaultFurnitureLayout(id: SafehouseId): FurnitureItem[] {
  switch (id) {
    case 'bude-eisenkai':
      return [
        defaultItem(id, 'bed', 'grau', -2.9, -2.0),
        defaultItem(id, 'kitchen', 'weiss', 2.6, -3.05),
        defaultItem(id, 'tv', 'schwarz', 0.5, -3.1),
        defaultItem(id, 'lamp', 'warm', -4.0, 2.5),
        defaultItem(id, 'rug', 'grau', 0.4, 0.6),
        defaultItem(id, 'shelf', 'eiche', 2.5, 3.05),
        defaultItem(id, 'poster', 'blau', -1.2, -3.38),
        defaultItem(id, 'desk', 'eiche', -1.15, -3.05),
        defaultItem(id, 'fridge', 'silber', 4.0, -1.4),
        defaultItem(id, 'shower', 'weiss', -3.9, 0.9),
        defaultItem(id, 'sink', 'weiss', 4.15, 0, Math.PI / 2),
        defaultItem(id, 'wardrobe', 'eiche', 4.1, 2.0, Math.PI / 2),
        defaultItem(id, 'dresser', 'eiche', -4.1, -2.0, Math.PI / 2),
        defaultItem(id, 'kettle', 'silber', 4.1, 0.85),
        defaultItem(id, 'coffeeMachine', 'schwarz', -4.05, 1.9),
      ];
    case 'wohnung-lagune':
      return [
        defaultItem(id, 'bed', 'weiss', -5.2, -3.2),
        defaultItem(id, 'kitchen', 'weiss', 2.2, -4.05),
        defaultItem(id, 'tv', 'schwarz', 3.4, 4.15),
        defaultItem(id, 'sofa', 'blau', 3.5, 1.9),
        defaultItem(id, 'table', 'eiche', 3.5, 0.3),
        defaultItem(id, 'rug', 'petrol', 3.5, 1.1),
        defaultItem(id, 'lamp', 'warm', -6.0, 3.6),
        defaultItem(id, 'plant', 'gruen', -0.8, -4.1),
        defaultItem(id, 'shelf', 'eiche', 0.8, 4.15),
        defaultItem(id, 'poster', 'blau', -5.2, -4.38),
        defaultItem(id, 'desk', 'eiche', -2.6, -4.05),
        defaultItem(id, 'fridge', 'silber', 4.2, -4.05),
        defaultItem(id, 'shower', 'weiss', -5.8, 2.5),
        defaultItem(id, 'sink', 'weiss', -6.2, 0, Math.PI / 2),
        defaultItem(id, 'wardrobe', 'eiche', 6.1, -1.5, Math.PI / 2),
        defaultItem(id, 'dresser', 'eiche', 6.15, -3.5, Math.PI / 2),
        defaultItem(id, 'kettle', 'silber', 6.0, 3.4),
        defaultItem(id, 'coffeeMachine', 'schwarz', 5.2, -4.05),
      ];
    case 'penthouse-heights':
    default:
      return [
        defaultItem(id, 'bed', 'blau', -7.2, -4.8),
        defaultItem(id, 'kitchen', 'schwarz', -4.0, -6.05),
        defaultItem(id, 'tv', 'silber', 1.0, -5.9),
        defaultItem(id, 'sofa', 'grau', 2.4, 4.8),
        defaultItem(id, 'table', 'schwarz', 2.4, 3.1),
        defaultItem(id, 'chair', 'schwarz', 0.9, 3.1),
        defaultItem(id, 'rug', 'grau', 2.4, 3.9),
        defaultItem(id, 'lamp', 'warm', -8.2, 4.8),
        defaultItem(id, 'plant', 'gruen', 8.0, -5.8),
        defaultItem(id, 'shelf', 'schwarz', 4.6, 5.9),
        defaultItem(id, 'poster', 'pink', -1.5, -6.38),
        defaultItem(id, 'desk', 'eiche', -0.8, -6.05),
        defaultItem(id, 'fridge', 'silber', -1.9, -6.05),
        defaultItem(id, 'shower', 'weiss', -8.0, 2.0),
        defaultItem(id, 'sink', 'weiss', -8.65, 0, Math.PI / 2),
        defaultItem(id, 'wardrobe', 'eiche', 8.6, -1.5, Math.PI / 2),
        defaultItem(id, 'dresser', 'eiche', 8.65, -4.0, Math.PI / 2),
        defaultItem(id, 'kettle', 'silber', 8.4, 3.0),
        defaultItem(id, 'coffeeMachine', 'schwarz', 4.0, -6.05),
      ];
  }
}

export function createDefaultFurnitureSave(): FurnitureSave {
  const layouts = {} as Record<SafehouseId, FurnitureItem[]>;
  for (const id of SAFEHOUSE_IDS) layouts[id] = defaultFurnitureLayout(id);
  return { layouts };
}

/** Einzelne Einrichtung bereinigen (ungültige Teile verwerfen, Positionen in den Raum klemmen). */
export function sanitizeFurnitureLayout(room: SafehouseDef, raw: unknown): FurnitureItem[] {
  if (!Array.isArray(raw)) return defaultFurnitureLayout(room.id);
  const result: FurnitureItem[] = [];
  const usedIds = new Set<string>();
  for (const entry of raw) {
    if (result.length >= FURNITURE_MAX_ITEMS) break;
    if (typeof entry !== 'object' || entry === null) continue;
    const src = entry as Record<string, unknown>;
    if (!isFurnitureType(src.type)) continue;
    const def = FURNITURE_BY_TYPE[src.type];
    const color = typeof src.color === 'string' && def.colors.some((c) => c.id === src.color) ? src.color : def.colors[0]!.id;
    const rot = snapFurnitureRotation(typeof src.rot === 'number' ? src.rot : 0);
    const x = typeof src.x === 'number' && Number.isFinite(src.x) ? src.x : 0;
    const z = typeof src.z === 'number' && Number.isFinite(src.z) ? src.z : 0;
    const clamped = clampFurniturePosition(room, def.type, rot, x, z);
    const baseId =
      typeof src.id === 'string' && src.id.trim().length > 0 ? src.id.trim().slice(0, 48) : `m-${result.length + 1}`;
    let id = baseId;
    let n = 1;
    while (usedIds.has(id)) {
      n += 1;
      id = `${baseId}-${n}`;
    }
    usedIds.add(id);
    const item: FurnitureItem = { id, type: def.type, color, x: clamped.x, z: clamped.z, rot };
    // Kollidierende Teile verwerfen, damit der Raum begehbar bleibt.
    if (!canPlaceFurniture(room, result, item)) continue;
    result.push(item);
  }
  return result;
}

/** Gesamte Einrichtung bereinigen: fehlende Wohnungen erhalten Standardmöbel. */
export function sanitizeFurnitureSave(raw: unknown): FurnitureSave {
  const src = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const rawLayouts = typeof src.layouts === 'object' && src.layouts !== null ? (src.layouts as Record<string, unknown>) : {};
  const layouts = {} as Record<SafehouseId, FurnitureItem[]>;
  for (const id of SAFEHOUSE_IDS) {
    const room = SAFEHOUSE_BY_ID[id];
    layouts[id] = Array.isArray(rawLayouts[id]) ? sanitizeFurnitureLayout(room, rawLayouts[id]) : defaultFurnitureLayout(id);
  }
  return { layouts };
}

// ------------------------------------------------------------ Nutzen statt Deko

/** Küchenmahlzeit: heilt bis zu 30 Leben, höchstens bis 100. */
export function eatInKitchen(health: number): { health: number; healed: number } {
  const safe = Number.isFinite(health) ? Math.max(0, Math.min(100, health)) : 0;
  const healed = Math.max(0, Math.min(KITCHEN_MEAL_HEAL, 100 - safe));
  return { health: safe + healed, healed };
}

/** Schlagzeile der Fernsehnachrichten mit Hinweis auf die Fahndung. */
export function tvNewsHeadline(wantedLevel: number): string {
  const level = Number.isFinite(wantedLevel) ? Math.max(0, Math.min(5, Math.round(wantedLevel))) : 0;
  if (level === 0) return 'Neon Bay ruhig: Keine offene Fahndung gegen dich.';
  const stars = level === 1 ? '1 Stern' : `${level} Sterne`;
  return `Fahndung in Neon Bay: Die Polizei sucht dich (${stars})!`;
}

export const TV_NEWS_PROGRAM = 'Neon Bay Nachrichten · Verkehr und Wetter im Anschluss';

/** Nächster Lampenzustand. */
export function toggleLampState(on: boolean): boolean {
  return !on;
}

export function countFurnitureItems(layouts: Partial<Record<SafehouseId, readonly FurnitureItem[]>> | undefined): number {
  if (!layouts) return 0;
  let total = 0;
  for (const id of SAFEHOUSE_IDS) total += layouts[id]?.length ?? 0;
  return total;
}

export function countFurnitureTypes(layouts: Partial<Record<SafehouseId, readonly FurnitureItem[]>> | undefined): number {
  const types = new Set<FurnitureType>();
  if (!layouts) return 0;
  for (const id of SAFEHOUSE_IDS) {
    for (const item of layouts[id] ?? []) types.add(item.type);
  }
  return types.size;
}
