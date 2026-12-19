/**
 * Kleidung, Frisuren und Outfit-Speicher der Spielerfigur (v5.6).
 * Reine Daten und Logik ohne Three/DOM – testbar und additiv im Save.
 * Alle Teile sind fiktiv, ohne Markennamen und ohne Logos.
 */

export type ClothingSlot = 'top' | 'pants' | 'shoes' | 'jacket' | 'hat';
export type HatStyle = 'cap' | 'beanie' | 'bucket';
export type HairStyleId = 'short' | 'side' | 'bun' | 'long' | 'mohawk' | 'bald';

export const CLOTHING_SLOT_ORDER: readonly ClothingSlot[] = ['top', 'pants', 'shoes', 'jacket', 'hat'];

export const CLOTHING_SLOT_LABELS: Readonly<Record<ClothingSlot, string>> = {
  top: 'Oberteile',
  pants: 'Hosen',
  shoes: 'Schuhe',
  jacket: 'Jacken',
  hat: 'Hüte',
};

export interface ClothingItem {
  id: string;
  slot: ClothingSlot;
  name: string;
  /** Farbe als Hex-Wert (0xRRGGBB). */
  color: number;
  /** Zweitfarbe (dunklerer Ton) für Nähte/Kragen; sonst aus color abgeleitet. */
  darkColor?: number;
  /** Nur für Hüte: Form der Kopfbedeckung. */
  hatStyle?: HatStyle;
  /** Preis in Dollar; alle Kleidungsstücke liegen zwischen 20 und 400 $. */
  price: number;
}

export interface HairStyleDef {
  id: HairStyleId;
  name: string;
  price: number;
  description: string;
}

export interface HairColorDef {
  id: string;
  name: string;
  color: number;
  price: number;
}

export const CLOTHING_ITEMS: readonly ClothingItem[] = [
  // Oberteile
  { id: 'top-teal', slot: 'top', name: 'Hoodie Türkis', color: 0x1f6f78, darkColor: 0x164f57, price: 45 },
  { id: 'top-white', slot: 'top', name: 'Shirt Weiß', color: 0xe6e2d6, price: 30 },
  { id: 'top-black', slot: 'top', name: 'Hoodie Schwarz', color: 0x1c2028, price: 55 },
  { id: 'top-red', slot: 'top', name: 'Hoodie Rot', color: 0xb83a3a, price: 60 },
  { id: 'top-blue', slot: 'top', name: 'Shirt Blau', color: 0x2b5fa8, price: 40 },
  { id: 'top-green', slot: 'top', name: 'Hoodie Grün', color: 0x2e8b3a, price: 65 },
  { id: 'top-yellow', slot: 'top', name: 'Shirt Gelb', color: 0xe0b02e, price: 50 },
  { id: 'top-purple', slot: 'top', name: 'Hoodie Lila', color: 0x6b3fa0, price: 70 },
  { id: 'top-pink', slot: 'top', name: 'Shirt Pink', color: 0xd94f9a, price: 60 },
  // Hosen
  { id: 'pants-dark', slot: 'pants', name: 'Jeans Dunkel', color: 0x232a36, price: 55 },
  { id: 'pants-black', slot: 'pants', name: 'Hose Schwarz', color: 0x14161c, price: 50 },
  { id: 'pants-blue', slot: 'pants', name: 'Jeans Blau', color: 0x2a4d8f, price: 75 },
  { id: 'pants-khaki', slot: 'pants', name: 'Hose Khaki', color: 0x8a7a55, price: 65 },
  { id: 'pants-grey', slot: 'pants', name: 'Hose Grau', color: 0x4a4f58, price: 45 },
  { id: 'pants-red', slot: 'pants', name: 'Hose Rot', color: 0x8a2f3a, price: 95 },
  // Schuhe
  { id: 'shoes-white', slot: 'shoes', name: 'Sneaker Weiß', color: 0xd9d4c7, price: 45 },
  { id: 'shoes-black', slot: 'shoes', name: 'Sneaker Schwarz', color: 0x1a1c20, price: 50 },
  { id: 'shoes-blue', slot: 'shoes', name: 'Sneaker Blau', color: 0x2f5fa8, price: 75 },
  { id: 'shoes-red', slot: 'shoes', name: 'Sneaker Rot', color: 0xb53838, price: 80 },
  { id: 'shoes-green', slot: 'shoes', name: 'Sneaker Grün', color: 0x2f8a5a, price: 85 },
  { id: 'shoes-brown', slot: 'shoes', name: 'Stiefel Braun', color: 0x6b4423, price: 120 },
  // Jacken
  { id: 'jacket-denim', slot: 'jacket', name: 'Jeansjacke Blau', color: 0x35558a, price: 140 },
  { id: 'jacket-yellow', slot: 'jacket', name: 'Regenjacke Gelb', color: 0xe0b02e, price: 180 },
  { id: 'jacket-green', slot: 'jacket', name: 'Parka Oliv', color: 0x4a5d3a, price: 220 },
  { id: 'jacket-beige', slot: 'jacket', name: 'Trenchcoat Beige', color: 0xcbb58f, price: 260 },
  { id: 'jacket-red', slot: 'jacket', name: 'Lederjacke Rot', color: 0x9e2a2a, price: 300 },
  { id: 'jacket-black', slot: 'jacket', name: 'Lederjacke Schwarz', color: 0x1b1c22, price: 340 },
  { id: 'jacket-purple', slot: 'jacket', name: 'Jacke Lila', color: 0x5a2a8a, price: 400 },
  // Hüte
  { id: 'hat-cap-red', slot: 'hat', name: 'Kappe Rot', color: 0xc4553f, hatStyle: 'cap', price: 30 },
  { id: 'hat-cap-blue', slot: 'hat', name: 'Kappe Blau', color: 0x2a4d8f, hatStyle: 'cap', price: 35 },
  { id: 'hat-cap-black', slot: 'hat', name: 'Kappe Schwarz', color: 0x1a1c20, hatStyle: 'cap', price: 40 },
  { id: 'hat-beanie-grey', slot: 'hat', name: 'Wollmütze Grau', color: 0x5a5f68, hatStyle: 'beanie', price: 50 },
  { id: 'hat-beanie-green', slot: 'hat', name: 'Wollmütze Grün', color: 0x2e6b3a, hatStyle: 'beanie', price: 55 },
  { id: 'hat-beanie-yellow', slot: 'hat', name: 'Wollmütze Gelb', color: 0xd9a62e, hatStyle: 'beanie', price: 60 },
  { id: 'hat-bucket-sand', slot: 'hat', name: 'Bucket-Hut Sand', color: 0xc9b27c, hatStyle: 'bucket', price: 90 },
];

export const HAIR_STYLES: readonly HairStyleDef[] = [
  { id: 'short', name: 'Kurz', price: 30, description: 'Kurzer, sauberer Schnitt' },
  { id: 'side', name: 'Seitenscheitel', price: 50, description: 'Seitlich gescheitelt mit Schwung' },
  { id: 'bun', name: 'Dutt', price: 70, description: 'Haare hinten zusammengebunden' },
  { id: 'long', name: 'Schulterlang', price: 90, description: 'Offen bis zu den Schultern' },
  { id: 'mohawk', name: 'Irokesenschnitt', price: 120, description: 'Schmaler Kamm in der Mitte' },
  { id: 'bald', name: 'Glatze', price: 30, description: 'Kahl rasiert' },
];

export const HAIR_COLORS: readonly HairColorDef[] = [
  { id: 'dark', name: 'Schwarz', color: 0x1b1a1c, price: 30 },
  { id: 'brown', name: 'Braun', color: 0x5a3a22, price: 40 },
  { id: 'grey', name: 'Grau', color: 0x8a8d92, price: 60 },
  { id: 'blond', name: 'Blond', color: 0xc9a45a, price: 70 },
  { id: 'red', name: 'Rot', color: 0xa8452a, price: 90 },
  { id: 'white', name: 'Weiß', color: 0xe8e8e8, price: 110 },
  { id: 'purple', name: 'Lila', color: 0x6b3fa0, price: 120 },
  { id: 'blue', name: 'Blau', color: 0x2f5fa8, price: 140 },
  { id: 'green', name: 'Grün', color: 0x2e8b3a, price: 140 },
  { id: 'pink', name: 'Pink', color: 0xd94f9a, price: 160 },
];

export const CLOTHING_ITEM_BY_ID: Readonly<Record<string, ClothingItem>> = Object.fromEntries(
  CLOTHING_ITEMS.map((item) => [item.id, item]),
);
export const HAIR_STYLE_BY_ID: Readonly<Record<string, HairStyleDef>> = Object.fromEntries(
  HAIR_STYLES.map((style) => [style.id, style]),
);
export const HAIR_COLOR_BY_ID: Readonly<Record<string, HairColorDef>> = Object.fromEntries(
  HAIR_COLORS.map((color) => [color.id, color]),
);

export const DEFAULT_TOP = 'top-teal';
export const DEFAULT_PANTS = 'pants-dark';
export const DEFAULT_SHOES = 'shoes-white';
export const DEFAULT_HAT = 'hat-cap-red';
export const DEFAULT_HAIR_STYLE: HairStyleId = 'short';
export const DEFAULT_HAIR_COLOR = 'dark';

/** Grundgarderobe, die jeder Spieler ab Start besitzt. */
export const DEFAULT_OWNED_CLOTHING: readonly string[] = [DEFAULT_TOP, DEFAULT_PANTS, DEFAULT_SHOES, DEFAULT_HAT];
export const DEFAULT_OWNED_HAIR_STYLES: readonly string[] = [DEFAULT_HAIR_STYLE];
export const DEFAULT_OWNED_HAIR_COLORS: readonly string[] = [DEFAULT_HAIR_COLOR];

export const OUTFIT_SLOT_COUNT = 3;

export interface WardrobeEquipped {
  top: string;
  pants: string;
  shoes: string;
  jacket: string | null;
  hat: string | null;
}

export interface WardrobeLook extends WardrobeEquipped {
  hairStyle: HairStyleId;
  hairColor: string;
}

export interface WardrobeSave {
  owned: string[];
  ownedHairStyles: string[];
  ownedHairColors: string[];
  equipped: WardrobeEquipped;
  hairStyle: HairStyleId;
  hairColor: string;
  /** false = klassisches Outfit (alten Spielstände) gilt; true = eigene Teile bestimmen den Look. */
  custom: boolean;
  /** Drei speicherbare Outfits (null = leer). */
  slots: Array<WardrobeLook | null>;
}

export function defaultEquipped(): WardrobeEquipped {
  return { top: DEFAULT_TOP, pants: DEFAULT_PANTS, shoes: DEFAULT_SHOES, jacket: null, hat: DEFAULT_HAT };
}

export function createDefaultWardrobeSave(): WardrobeSave {
  return {
    owned: [...DEFAULT_OWNED_CLOTHING],
    ownedHairStyles: [...DEFAULT_OWNED_HAIR_STYLES],
    ownedHairColors: [...DEFAULT_OWNED_HAIR_COLORS],
    equipped: defaultEquipped(),
    hairStyle: DEFAULT_HAIR_STYLE,
    hairColor: DEFAULT_HAIR_COLOR,
    custom: false,
    slots: Array.from({ length: OUTFIT_SLOT_COUNT }, () => null),
  };
}

export function itemsForSlot(slot: ClothingSlot): ClothingItem[] {
  return CLOTHING_ITEMS.filter((item) => item.slot === slot);
}

export function isClothingOwned(wardrobe: WardrobeSave, itemId: string): boolean {
  return wardrobe.owned.includes(itemId);
}

export function isHairStyleOwned(wardrobe: WardrobeSave, styleId: string): boolean {
  return wardrobe.ownedHairStyles.includes(styleId);
}

export function isHairColorOwned(wardrobe: WardrobeSave, colorId: string): boolean {
  return wardrobe.ownedHairColors.includes(colorId);
}

export function currentLook(wardrobe: WardrobeSave): WardrobeLook {
  return {
    top: wardrobe.equipped.top,
    pants: wardrobe.equipped.pants,
    shoes: wardrobe.equipped.shoes,
    jacket: wardrobe.equipped.jacket,
    hat: wardrobe.equipped.hat,
    hairStyle: wardrobe.hairStyle,
    hairColor: wardrobe.hairColor,
  };
}

export interface ResolvedLook {
  top: number;
  topDark: number;
  pants: number;
  shoes: number;
  sole: number;
  jacket: number | null;
  hat: number | null;
  hatStyle: HatStyle | null;
  hairStyle: HairStyleId;
  hairColor: number;
  shoeStyle: 'sneaker' | 'boot';
}

function darken(color: number, factor = 0.72): number {
  const r = Math.max(0, Math.min(255, Math.round(((color >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((color >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((color & 255) * factor)));
  return (r << 16) | (g << 8) | b;
}

function itemColor(itemId: string | null, fallback: number): number {
  if (!itemId) return fallback;
  return CLOTHING_ITEM_BY_ID[itemId]?.color ?? fallback;
}

/** Wandelt einen Wardrobe-Look in Farben/Formen für die 3D-Figur um. */
export function resolveLookColors(look: WardrobeLook): ResolvedLook {
  const topItem = CLOTHING_ITEM_BY_ID[look.top];
  const top = topItem?.color ?? 0x1f6f78;
  const pants = itemColor(look.pants, 0x232a36);
  const shoesItem = CLOTHING_ITEM_BY_ID[look.shoes];
  const shoes = shoesItem?.color ?? 0xd9d4c7;
  const jacketItem = look.jacket ? CLOTHING_ITEM_BY_ID[look.jacket] : undefined;
  const hatItem = look.hat ? CLOTHING_ITEM_BY_ID[look.hat] : undefined;
  const hair = HAIR_COLOR_BY_ID[look.hairColor]?.color ?? 0x1b1a1c;
  return {
    top,
    topDark: topItem?.darkColor ?? darken(top),
    pants,
    shoes,
    sole: shoesItem?.id === 'shoes-brown' ? 0x2a1f14 : 0x2a2d33,
    jacket: jacketItem ? jacketItem.color : null,
    hat: hatItem ? hatItem.color : null,
    hatStyle: hatItem ? (hatItem.hatStyle ?? 'cap') : null,
    hairStyle: HAIR_STYLE_BY_ID[look.hairStyle] ? look.hairStyle : DEFAULT_HAIR_STYLE,
    hairColor: hair,
    shoeStyle: shoesItem?.id === 'shoes-brown' ? 'boot' : 'sneaker',
  };
}

/** Farben des klassischen Outfit-Presets (alten Spielstände / Safehaus-Kleiderschrank). */
export function legacyLookColors(outfit: {
  top: number;
  topDark: number;
  pants: number;
  cap: number;
}): ResolvedLook {
  return {
    top: outfit.top,
    topDark: outfit.topDark,
    pants: outfit.pants,
    shoes: 0xd9d4c7,
    sole: 0x2a2d33,
    jacket: null,
    hat: outfit.cap,
    hatStyle: 'cap',
    hairStyle: DEFAULT_HAIR_STYLE,
    hairColor: 0x1b1a1c,
    shoeStyle: 'sneaker',
  };
}

function sanitizeLook(raw: unknown, owned: readonly string[]): WardrobeLook | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;
  const pick = (value: unknown, fallback: string): string => {
    if (typeof value === 'string' && owned.includes(value)) return value;
    return fallback;
  };
  const base = defaultEquipped();
  const top = pick(source.top, base.top);
  const pants = pick(source.pants, base.pants);
  const shoes = pick(source.shoes, base.shoes);
  const jacketRaw = source.jacket;
  const jacket =
    typeof jacketRaw === 'string' && CLOTHING_ITEM_BY_ID[jacketRaw]?.slot === 'jacket' && owned.includes(jacketRaw)
      ? jacketRaw
      : null;
  const hatRaw = source.hat;
  const hat =
    typeof hatRaw === 'string' && CLOTHING_ITEM_BY_ID[hatRaw]?.slot === 'hat' && owned.includes(hatRaw)
      ? hatRaw
      : null;
  const hairStyleRaw = typeof source.hairStyle === 'string' && HAIR_STYLE_BY_ID[source.hairStyle] ? source.hairStyle : DEFAULT_HAIR_STYLE;
  const hairColorRaw = typeof source.hairColor === 'string' && HAIR_COLOR_BY_ID[source.hairColor] ? source.hairColor : DEFAULT_HAIR_COLOR;
  return {
    top,
    pants,
    shoes,
    jacket,
    hat,
    hairStyle: hairStyleRaw as HairStyleId,
    hairColor: hairColorRaw,
  };
}

/** Bereinigt den Kleiderschrank eines Spielstands; alte Stände bekommen die Grundgarderobe. */
export function sanitizeWardrobeSave(raw: unknown): WardrobeSave {
  const out = createDefaultWardrobeSave();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const source = raw as Record<string, unknown>;

  if (Array.isArray(source.owned)) {
    for (const entry of source.owned) {
      if (typeof entry === 'string' && CLOTHING_ITEM_BY_ID[entry] && !out.owned.includes(entry)) {
        out.owned.push(entry);
      }
    }
  }
  for (const id of DEFAULT_OWNED_CLOTHING) {
    if (!out.owned.includes(id)) out.owned.push(id);
  }
  if (Array.isArray(source.ownedHairStyles)) {
    for (const entry of source.ownedHairStyles) {
      if (typeof entry === 'string' && HAIR_STYLE_BY_ID[entry] && !out.ownedHairStyles.includes(entry)) {
        out.ownedHairStyles.push(entry);
      }
    }
  }
  for (const id of DEFAULT_OWNED_HAIR_STYLES) {
    if (!out.ownedHairStyles.includes(id)) out.ownedHairStyles.push(id);
  }
  if (Array.isArray(source.ownedHairColors)) {
    for (const entry of source.ownedHairColors) {
      if (typeof entry === 'string' && HAIR_COLOR_BY_ID[entry] && !out.ownedHairColors.includes(entry)) {
        out.ownedHairColors.push(entry);
      }
    }
  }
  for (const id of DEFAULT_OWNED_HAIR_COLORS) {
    if (!out.ownedHairColors.includes(id)) out.ownedHairColors.push(id);
  }

  const equippedRaw = typeof source.equipped === 'object' && source.equipped !== null && !Array.isArray(source.equipped)
    ? (source.equipped as Record<string, unknown>)
    : {};
  const base = defaultEquipped();
  const pickOwned = (value: unknown, slot: ClothingSlot, fallback: string): string =>
    typeof value === 'string' &&
    CLOTHING_ITEM_BY_ID[value] &&
    CLOTHING_ITEM_BY_ID[value]!.slot === slot &&
    out.owned.includes(value)
      ? value
      : fallback;
  out.equipped = {
    top: pickOwned(equippedRaw.top, 'top', base.top),
    pants: pickOwned(equippedRaw.pants, 'pants', base.pants),
    shoes: pickOwned(equippedRaw.shoes, 'shoes', base.shoes),
    jacket:
      typeof equippedRaw.jacket === 'string' &&
      CLOTHING_ITEM_BY_ID[equippedRaw.jacket]?.slot === 'jacket' &&
      out.owned.includes(equippedRaw.jacket)
        ? equippedRaw.jacket
        : null,
    hat:
      typeof equippedRaw.hat === 'string' &&
      CLOTHING_ITEM_BY_ID[equippedRaw.hat]?.slot === 'hat' &&
      out.owned.includes(equippedRaw.hat)
        ? equippedRaw.hat
        : base.hat,
  };
  out.hairStyle =
    typeof source.hairStyle === 'string' && out.ownedHairStyles.includes(source.hairStyle)
      ? (source.hairStyle as HairStyleId)
      : DEFAULT_HAIR_STYLE;
  out.hairColor =
    typeof source.hairColor === 'string' && out.ownedHairColors.includes(source.hairColor)
      ? source.hairColor
      : DEFAULT_HAIR_COLOR;
  out.custom = source.custom === true;

  if (Array.isArray(source.slots)) {
    for (let i = 0; i < OUTFIT_SLOT_COUNT; i += 1) {
      const look = sanitizeLook(source.slots[i], out.owned);
      if (!look) continue;
      // Gespeicherte Outfits dürfen nur getragene Frisuren/Farben nutzen (sonst auf Besitz prüfen).
      if (!out.ownedHairStyles.includes(look.hairStyle)) look.hairStyle = DEFAULT_HAIR_STYLE;
      if (!out.ownedHairColors.includes(look.hairColor)) look.hairColor = DEFAULT_HAIR_COLOR;
      out.slots[i] = look;
    }
  }
  return out;
}

// ------------------------------------------------------------ Kauf & Anziehen

export interface AppearancePurchaseResult {
  ok: boolean;
  message: string;
  /** Negativ = Geld wird abgezogen (0 bei bereits besessenem Teil). */
  cashDelta: number;
  wardrobe: WardrobeSave;
  /** true, wenn das Teil bereits im Besitz war und nur angezogen wurde. */
  equippedOnly?: boolean;
}

export function buyOrEquipClothing(
  wardrobe: WardrobeSave,
  itemId: string,
  cash: number,
  confirm = true,
): AppearancePurchaseResult {
  const item = CLOTHING_ITEM_BY_ID[itemId];
  if (!item) {
    return { ok: false, message: 'Unbekanntes Kleidungsstück', cashDelta: 0, wardrobe };
  }
  const owned = wardrobe.owned.includes(itemId);
  const next: WardrobeSave = {
    ...wardrobe,
    owned: [...wardrobe.owned],
    equipped: { ...wardrobe.equipped },
    slots: [...wardrobe.slots],
  };
  if (!owned) {
    if (confirm === false) {
      return { ok: false, message: 'Kauf nicht bestätigt', cashDelta: 0, wardrobe };
    }
    if (!Number.isFinite(cash) || cash < item.price) {
      return { ok: false, message: 'Zu wenig Geld', cashDelta: 0, wardrobe };
    }
    next.owned.push(itemId);
  }
  if (item.slot === 'jacket') next.equipped.jacket = itemId;
  else if (item.slot === 'hat') next.equipped.hat = itemId;
  else next.equipped[item.slot] = itemId;
  next.custom = true;
  const cashDelta = owned ? 0 : -item.price;
  return {
    ok: true,
    message: owned
      ? `${item.name} angezogen`
      : `${item.name} gekauft und angezogen (${item.price} $)`,
    cashDelta,
    wardrobe: next,
    equippedOnly: owned,
  };
}

/** Zieht ein bereits besessenes Teil an (slot = 'jacket'|'hat' erlaubt auch Ablegen mit null). */
export function equipClothing(wardrobe: WardrobeSave, itemId: string | null, slot?: ClothingSlot): WardrobeSave {
  const next: WardrobeSave = {
    ...wardrobe,
    owned: [...wardrobe.owned],
    equipped: { ...wardrobe.equipped },
    slots: [...wardrobe.slots],
  };
  if (itemId === null) {
    if (slot === 'jacket') next.equipped.jacket = null;
    else if (slot === 'hat') next.equipped.hat = null;
    next.custom = true;
    return next;
  }
  const item = CLOTHING_ITEM_BY_ID[itemId];
  if (!item || !next.owned.includes(itemId)) return wardrobe;
  if (item.slot === 'jacket') next.equipped.jacket = itemId;
  else if (item.slot === 'hat') next.equipped.hat = itemId;
  else next.equipped[item.slot] = itemId;
  next.custom = true;
  return next;
}

export function buyOrEquipHairStyle(
  wardrobe: WardrobeSave,
  styleId: string,
  cash: number,
  confirm = true,
): AppearancePurchaseResult {
  const style = HAIR_STYLE_BY_ID[styleId];
  if (!style) return { ok: false, message: 'Unbekannter Haarschnitt', cashDelta: 0, wardrobe };
  const owned = wardrobe.ownedHairStyles.includes(styleId);
  if (!owned) {
    if (confirm === false) return { ok: false, message: 'Kauf nicht bestätigt', cashDelta: 0, wardrobe };
    if (!Number.isFinite(cash) || cash < style.price) {
      return { ok: false, message: 'Zu wenig Geld', cashDelta: 0, wardrobe };
    }
  }
  const next: WardrobeSave = {
    ...wardrobe,
    ownedHairStyles: owned ? [...wardrobe.ownedHairStyles] : [...wardrobe.ownedHairStyles, styleId],
    slots: [...wardrobe.slots],
    hairStyle: style.id,
    hairColor: wardrobe.hairColor,
    custom: true,
  };
  return {
    ok: true,
    message: owned
      ? `Haarschnitt: ${style.name}`
      : `Haarschnitt ${style.name} (${style.price} $)`,
    cashDelta: owned ? 0 : -style.price,
    wardrobe: next,
    equippedOnly: owned,
  };
}

export function buyOrEquipHairColor(
  wardrobe: WardrobeSave,
  colorId: string,
  cash: number,
  confirm = true,
): AppearancePurchaseResult {
  const color = HAIR_COLOR_BY_ID[colorId];
  if (!color) return { ok: false, message: 'Unbekannte Haarfarbe', cashDelta: 0, wardrobe };
  const owned = wardrobe.ownedHairColors.includes(colorId);
  if (!owned) {
    if (confirm === false) return { ok: false, message: 'Kauf nicht bestätigt', cashDelta: 0, wardrobe };
    if (!Number.isFinite(cash) || cash < color.price) {
      return { ok: false, message: 'Zu wenig Geld', cashDelta: 0, wardrobe };
    }
  }
  const next: WardrobeSave = {
    ...wardrobe,
    ownedHairColors: owned ? [...wardrobe.ownedHairColors] : [...wardrobe.ownedHairColors, colorId],
    slots: [...wardrobe.slots],
    hairStyle: wardrobe.hairStyle,
    hairColor: color.id,
    custom: true,
  };
  return {
    ok: true,
    message: owned ? `Haarfarbe: ${color.name}` : `Haarfarbe ${color.name} (${color.price} $)`,
    cashDelta: owned ? 0 : -color.price,
    wardrobe: next,
    equippedOnly: owned,
  };
}

// ------------------------------------------------------------ Outfit-Speicher (3 Plätze)

/** Speichert den aktuell getragenen Look in einen der drei Outfit-Plätze. */
export function saveOutfitSlot(wardrobe: WardrobeSave, index: number): { ok: boolean; message: string; wardrobe: WardrobeSave } {
  if (index < 0 || index >= OUTFIT_SLOT_COUNT) {
    return { ok: false, message: 'Ungültiger Outfit-Platz', wardrobe };
  }
  const slots = [...wardrobe.slots];
  slots[index] = currentLook(wardrobe);
  return {
    ok: true,
    message: `Outfit ${index + 1} gespeichert`,
    wardrobe: { ...wardrobe, slots },
  };
}

export function clearOutfitSlot(wardrobe: WardrobeSave, index: number): WardrobeSave {
  if (index < 0 || index >= OUTFIT_SLOT_COUNT) return wardrobe;
  const slots = [...wardrobe.slots];
  slots[index] = null;
  return { ...wardrobe, slots };
}

/** Wendet ein gespeichertes Outfit an (nur Besitz aus dem Kleiderschrank). */
export function applyOutfitSlot(
  wardrobe: WardrobeSave,
  index: number,
): { ok: boolean; message: string; wardrobe: WardrobeSave } {
  if (index < 0 || index >= OUTFIT_SLOT_COUNT) {
    return { ok: false, message: 'Ungültiger Outfit-Platz', wardrobe };
  }
  const look = wardrobe.slots[index];
  if (!look) return { ok: false, message: `Outfit ${index + 1} ist leer`, wardrobe };
  if (look.top) {
    // Nichts zu tun, nur Typ-Prüfung; Besitz wird in sanitizeLook geprüft.
  }
  const next: WardrobeSave = {
    ...wardrobe,
    equipped: {
      top: look.top,
      pants: look.pants,
      shoes: look.shoes,
      jacket: look.jacket,
      hat: look.hat,
    },
    hairStyle: look.hairStyle,
    hairColor: look.hairColor,
    custom: true,
    slots: [...wardrobe.slots],
  };
  return { ok: true, message: `Outfit ${index + 1} angezogen`, wardrobe: next };
}
