/**
 * Reine Daten und Logik für den Hehler (v6.7, additiv im Spielstand).
 *
 * - Hehlerwerkstatt im Hinterhof Eisenkai (Ort, Halle, Theke, Dialogzeilen).
 * - Ankauf gestohlener Autos: Preis aus Zustand, Fahndung und optionalem Fahrzeugbrief.
 * - Warenverkauf: Sammelobjekte (verbraucht Fortschritt, klar ausgewiesen) und Transporter-Beute.
 * - Schwarzmarkt: 2–3 wechselnde Angebote pro Spieltag (deterministisch aus dem Spieltag).
 * - Risiko: kleine Chance auf eine Polizeimeldung direkt nach einem Verkauf.
 *
 * Ohne Three/DOM, dadurch deterministisch testbar.
 */
import {
  COLLECTION_GROUP_BY_ID,
  COLLECTION_GROUP_SIZE,
  COLLECTION_ITEM_BY_ID,
  COLLECTION_TOTAL,
  sanitizeCollectionSave,
  type CollectionGroupId,
  type CollectionSave,
} from '../collections/collectionData.ts';

/* ------------------------------------------------------------------ Ort */

/** Hehlerwerkstatt im Hinterhof Eisenkai (Block 7,12; abseits der Hauptstraßen). */
export const HEHLER_LOCATION = {
  x: -190,
  z: 202,
  /** Interaktionspunkt vor der Theke (Spieler steht auf der südlichen Seite). */
  interactX: -190,
  interactZ: 203.6,
  interactRadius: 3.8,
  /** Marker auf Minimap/Handy-Karte (Einfahrt zum Hof). */
  markerX: -185,
  markerZ: 189,
  color: '#5cffa8',
  label: 'Hehlerwerkstatt · Hinterhof Eisenkai',
  shortLabel: 'Hehlerwerkstatt Eisenkai',
  name: 'Schraube',
  role: 'Hehler',
} as const;

/** Halle (offen nach Süden, 6 m Toreinfahrt) und Theke – für Darstellung und Kollision. */
export const HEHLER_HALL = {
  x0: -197,
  x1: -183,
  z0: 197,
  z1: 207,
  height: 4.4,
  doorX0: -193,
  doorX1: -187,
} as const;

export const HEHLER_COUNTER = {
  x0: -193.5,
  x1: -186.5,
  z0: 204.1,
  z1: 204.8,
  height: 1.1,
} as const;

export const HEHLER_NPC = { x: -190, z: 205.8 } as const;

/** Autos, die hier abgestellt/abgegeben werden (Halle + Vorplatz), zählen als Angebot. */
export function inCarSaleBay(x: number, z: number): boolean {
  return Number.isFinite(x) && Number.isFinite(z) && x >= -199 && x <= -170 && z >= 183 && z <= 208;
}

export const FENCE_GREETINGS: readonly string[] = [
  'Psst. Rein mit dir, ich kauf alles – solange es nicht nach Polizei riecht.',
  'Autos in die Halle, Ware auf die Theke. Preise sind fair, solange du sauber bist.',
  'Keine Namen, keine Fragen. Zeig mir, was du hast.',
];

export const FENCE_CHAT_LINES: readonly string[] = [
  'Der Rostige Anker ist nur zum Darts spielen da. Hier läuft das echte Geschäft.',
  'Wenn die Bullen hinter dir her sind, drückt das den Preis. Komm ohne Sterne wieder.',
  'Sammelstücke kauf ich dir ab – aber dann fehlen sie dir für deine Belohnungen.',
  'Auf dem Schwarzmarkt wechselt das Angebot jeden Tag. Schau morgen wieder rein.',
  'Ein Dietrich ist sein Geld wert. Weniger Risiko, weniger Aufmerksamkeit.',
];

/* ------------------------------------------------------------------ Spielstand (additiv) */

export type OfferId = 'fakePapers' | 'lockpick' | 'spareTires' | 'cleanTitle';

export interface FenceOfferPurchase {
  id: OfferId;
  day: number;
}

export interface FenceSave {
  /** Abgelieferte Geldkoffer aus dem Transporter-Überfall (noch nicht verkauft). */
  transporterLoot: number;
  /** Verkaufte Sammelobjekte (bleiben dauerhaft weg und zählen nicht mehr zur Sammlung). */
  soldCollectibles: string[];
  /** Tageskäufe im Schwarzmarkt (je Artikel einmal pro Spieltag). */
  offerBuys: FenceOfferPurchase[];
  /** Dietrich gekauft (halbiertes Polizeimeldungs-Risiko nach Verkäufen). */
  hasLockpick: boolean;
  /** Gefälschter Fahrzeugbrief für den nächsten Autoverkauf (+25 %). */
  cleanTitle: boolean;
  saleCount: number;
  carsSold: number;
  totalEarned: number;
}

export function createDefaultFenceSave(): FenceSave {
  return {
    transporterLoot: 0,
    soldCollectibles: [],
    offerBuys: [],
    hasLockpick: false,
    cleanTitle: false,
    saleCount: 0,
    carsSold: 0,
    totalEarned: 0,
  };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function isOfferId(value: unknown): value is OfferId {
  return typeof value === 'string' && value in OFFER_BY_ID;
}

export function sanitizeFenceSave(raw: unknown): FenceSave {
  const source = asRecord(raw);
  const out = createDefaultFenceSave();
  out.transporterLoot = Math.round(clampNumber(source.transporterLoot, 0, 0, 999));
  if (Array.isArray(source.soldCollectibles)) {
    for (const entry of source.soldCollectibles) {
      if (typeof entry === 'string' && entry in COLLECTION_ITEM_BY_ID && !out.soldCollectibles.includes(entry)) {
        out.soldCollectibles.push(entry);
      }
    }
  }
  if (Array.isArray(source.offerBuys)) {
    for (const entry of source.offerBuys) {
      const row = asRecord(entry);
      if (!isOfferId(row.id)) continue;
      const day = Math.round(clampNumber(row.day, 1, 1, 1e6));
      if (out.offerBuys.some((buy) => buy.id === row.id && buy.day === day)) continue;
      out.offerBuys.push({ id: row.id, day });
    }
    if (out.offerBuys.length > 240) out.offerBuys = out.offerBuys.slice(out.offerBuys.length - 240);
  }
  out.hasLockpick = source.hasLockpick === true;
  out.cleanTitle = source.cleanTitle === true;
  out.saleCount = Math.round(clampNumber(source.saleCount, 0, 0, 1e6));
  out.carsSold = Math.round(clampNumber(source.carsSold, 0, 0, 1e6));
  out.totalEarned = Math.round(clampNumber(source.totalEarned, 0, 0, 1e12));
  return out;
}

/** Abgelieferten Geldkoffer (Transporter-Beute) in den Hehlerbestand legen. */
export function addTransporterLoot(save: FenceSave | undefined): FenceSave {
  const clean = sanitizeFenceSave(save);
  clean.transporterLoot = Math.min(999, clean.transporterLoot + 1);
  return clean;
}

/* ------------------------------------------------------------------ Schwarzmarkt (Tagesangebote) */

export interface OfferDef {
  id: OfferId;
  name: string;
  description: string;
  /** Wirkung kurz für Bestätigung/Meldung. */
  effectLabel: string;
  price: number;
  /** Einmalig dauerhaft (kein erneuter Kauf nach Besitz). */
  oneTime: boolean;
}

export const OFFER_DEFS: readonly OfferDef[] = [
  {
    id: 'fakePapers',
    name: 'Gefälschte Papiere',
    description: 'Senkt sofort die Fahndung um etwa 2 Sterne (Hitze −40).',
    effectLabel: 'Fahndung gesenkt',
    price: 1200,
    oneTime: false,
  },
  {
    id: 'lockpick',
    name: 'Dietrich',
    description: 'Halbiert die Chance auf eine Polizeimeldung nach Verkäufen (dauerhaft).',
    effectLabel: 'Dietrich im Werkzeugkasten – Risiko halbiert',
    price: 800,
    oneTime: true,
  },
  {
    id: 'spareTires',
    name: 'Ersatzreifen-Set',
    description: 'Repariert sofort alle platten Reifen deiner Fahrzeuge.',
    effectLabel: 'Alle Reifen gewechselt',
    price: 650,
    oneTime: false,
  },
  {
    id: 'cleanTitle',
    name: 'Gefälschter Fahrzeugbrief',
    description: 'Gibt beim nächsten Autoverkauf +25 % auf den Angebotspreis.',
    effectLabel: 'Fahrzeugbrief bereit – nächster Autoverkauf +25 %',
    price: 900,
    oneTime: true,
  },
];

export const OFFER_BY_ID: Readonly<Record<OfferId, OfferDef>> = Object.fromEntries(
  OFFER_DEFS.map((def) => [def.id, def]),
) as Record<OfferId, OfferDef>;

function seededRng(seed: number): () => number {
  let state = (Math.imul(seed >>> 0, 2654435761) + 0x9e3779b9) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Tagesangebote des Schwarzmarkts: deterministisch aus dem Spieltag, 2 oder 3 wechselnde Artikel.
 * Jeder Artikel erscheint höchstens einmal; die Reihenfolge wechselt ebenfalls.
 */
export function offersForDay(day: number): OfferDef[] {
  const safeDay = Math.max(1, Math.round(Number.isFinite(day) ? day : 1));
  const rng = seededRng(safeDay);
  const pool: OfferId[] = OFFER_DEFS.map((def) => def.id);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  const count = 2 + (safeDay % 2);
  return pool.slice(0, count).map((id) => OFFER_BY_ID[id]!);
}

export function offerBoughtToday(save: FenceSave | undefined, id: OfferId, day: number): boolean {
  const clean = sanitizeFenceSave(save);
  const safeDay = Math.max(1, Math.round(Number.isFinite(day) ? day : 1));
  return clean.offerBuys.some((buy) => buy.id === id && buy.day === safeDay);
}

export function offerOwned(save: FenceSave | undefined, id: OfferId): boolean {
  const clean = sanitizeFenceSave(save);
  if (id === 'lockpick') return clean.hasLockpick;
  if (id === 'cleanTitle') return clean.cleanTitle;
  return false;
}

export interface PurchaseOfferOptions {
  /** Anzahl Fahrzeuge mit platten Reifen (für das Ersatzreifen-Set). */
  flatTires?: number;
}

export interface PurchaseOfferResult {
  ok: boolean;
  save: FenceSave;
  cost: number;
  reason: string;
}

/** Kauf eines Schwarzmarkt-Artikels prüfen und im Spielstand verbuchen (ohne Geldabzug). */
export function purchaseOffer(
  save: FenceSave | undefined,
  id: OfferId,
  day: number,
  cash: number,
  options: PurchaseOfferOptions = {},
): PurchaseOfferResult {
  const clean = sanitizeFenceSave(save);
  const def = OFFER_BY_ID[id];
  const safeDay = Math.max(1, Math.round(Number.isFinite(day) ? day : 1));
  if (!def || !offersForDay(safeDay).some((offer) => offer.id === id)) {
    return { ok: false, save: clean, cost: 0, reason: 'Dieser Artikel ist heute nicht im Angebot.' };
  }
  if (def.oneTime && offerOwned(clean, id)) {
    return { ok: false, save: clean, cost: 0, reason: `${def.name} ist bereits im Besitz.` };
  }
  if (offerBoughtToday(clean, id, safeDay)) {
    return { ok: false, save: clean, cost: 0, reason: `${def.name} wurde heute schon gekauft.` };
  }
  if (id === 'spareTires' && (options.flatTires ?? 0) <= 0) {
    return { ok: false, save: clean, cost: 0, reason: 'Deine Fahrzeuge haben keine platten Reifen.' };
  }
  const safeCash = Number.isFinite(cash) ? cash : 0;
  if (safeCash < def.price) {
    return { ok: false, save: clean, cost: 0, reason: `Zu wenig Bargeld: ${def.name} kostet $${def.price}.` };
  }
  clean.offerBuys.push({ id, day: safeDay });
  if (id === 'lockpick') clean.hasLockpick = true;
  if (id === 'cleanTitle') clean.cleanTitle = true;
  return { ok: true, save: sanitizeFenceSave(clean), cost: def.price, reason: '' };
}

/* ------------------------------------------------------------------ Autos ankaufen */

export function carConditionRatio(health: number, maxHealth: number): number {
  if (!Number.isFinite(maxHealth) || maxHealth <= 0) return 0;
  const safeHealth = Number.isFinite(health) ? health : 0;
  return Math.min(1, Math.max(0, safeHealth / maxHealth));
}

export function conditionLabel(ratio: number): string {
  const r = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0));
  if (r >= 0.9) return 'Topzustand';
  if (r >= 0.7) return 'gut';
  if (r >= 0.45) return 'gebraucht';
  if (r >= 0.2) return 'stark beschädigt';
  return 'Schrott';
}

export function wantedLabel(wantedLevel: number): string {
  const level = Math.max(0, Math.min(5, Math.round(Number.isFinite(wantedLevel) ? wantedLevel : 0)));
  if (level <= 0) return 'keine Fahndung';
  return `${level} ★ Fahndung`;
}

export interface CarOfferInput {
  maxHealth: number;
  health: number;
  wantedLevel: number;
  /** Summe der Fahrzeugwerte (Tempo + Beschleunigung + Handling). */
  statsSum: number;
  /** Gefälschter Fahrzeugbrief aktiv (+25 %, wird beim Verkauf verbraucht). */
  cleanTitle?: boolean;
  /** Echter Kfz-Brief/Papiere am Auto (Auktion/Garage, +25 %, bleibt beim Auto). */
  papers?: boolean;
}

export interface CarOffer {
  baseValue: number;
  conditionPct: number;
  conditionRatio: number;
  conditionFactor: number;
  conditionLabel: string;
  wantedLevel: number;
  wantedFactor: number;
  wantedLabel: string;
  titleFactor: number;
  price: number;
  breakdown: string[];
}

/** Preis für ein gestohlenes Auto: besser bei wenig Schaden und ohne Fahndung. */
export function computeCarOffer(input: CarOfferInput): CarOffer {
  const ratio = carConditionRatio(input.health, input.maxHealth);
  const conditionFactor = 0.35 + 0.65 * ratio;
  const wantedLevel = Math.max(0, Math.min(5, Math.round(Number.isFinite(input.wantedLevel) ? input.wantedLevel : 0)));
  const wantedFactor = Math.max(0.4, 1 - 0.12 * wantedLevel);
  const titleFactor = input.cleanTitle === true || input.papers === true ? 1.25 : 1;
  const statsSum = Math.max(0, Number.isFinite(input.statsSum) ? input.statsSum : 0);
  const maxHealth = Math.max(1, Number.isFinite(input.maxHealth) ? input.maxHealth : 1);
  const baseValue = Math.round((900 + maxHealth * 10 + statsSum * 450) / 10) * 10;
  const raw = baseValue * conditionFactor * wantedFactor * titleFactor;
  const price = Math.max(100, Math.round(raw / 10) * 10);
  const pct = Math.round(ratio * 100);
  const breakdown = [
    `Basiswert: $${baseValue}`,
    `Zustand ${pct} % (${conditionLabel(ratio)}): ×${conditionFactor.toFixed(2)}`,
    `Fahndung: ${wantedLabel(wantedLevel)}: ×${wantedFactor.toFixed(2)}`,
  ];
  if (titleFactor > 1) breakdown.push(input.papers === true ? 'Kfz-Brief/Papiere: +25 %' : 'Gefälschter Fahrzeugbrief: +25 %');
  return {
    baseValue,
    conditionPct: pct,
    conditionRatio: ratio,
    conditionFactor,
    conditionLabel: conditionLabel(ratio),
    wantedLevel,
    wantedFactor,
    wantedLabel: wantedLabel(wantedLevel),
    titleFactor,
    price,
    breakdown,
  };
}

/** Autoverkauf im Spielstand verbuchen (ohne Geldgutschrift). */
export function recordCarSale(save: FenceSave | undefined, price: number, usedCleanTitle: boolean): FenceSave {
  const clean = sanitizeFenceSave(save);
  const safePrice = Math.max(0, Math.round(Number.isFinite(price) ? price : 0));
  clean.saleCount += 1;
  clean.carsSold += 1;
  clean.totalEarned += safePrice;
  if (usedCleanTitle) clean.cleanTitle = false;
  return sanitizeFenceSave(clean);
}

/* ------------------------------------------------------------------ Warenverkauf */

export const COLLECTIBLE_SELL_PRICES: Readonly<Record<CollectionGroupId, number>> = {
  packages: 120,
  postcards: 140,
  charms: 200,
  vinyls: 260,
  tools: 320,
  coins: 380,
};

export const TRANSPORTER_LOOT_PRICE = 2500;

export interface CollectibleSaleOffer {
  itemId: string;
  name: string;
  place: string;
  groupId: CollectionGroupId;
  groupName: string;
  price: number;
  /** 1-basierter Fortschritt der Gruppe vor dem Verkauf. */
  groupFound: number;
  groupTotal: number;
  groupRewardClaimed: boolean;
  /** Klartext, was der Verkauf kostet (Fortschritt/Belohnung). */
  costLabel: string;
}

/** Alle noch nicht verkauften, gefundenen Sammelobjekte mit Preis und Verkaufskosten. */
export function listSellableCollectibles(
  fenceSave: FenceSave | undefined,
  collections: CollectionSave | undefined,
): CollectibleSaleOffer[] {
  const fence = sanitizeFenceSave(fenceSave);
  const clean = sanitizeCollectionSave(collections);
  const sold = new Set(fence.soldCollectibles);
  const out: CollectibleSaleOffer[] = [];
  for (const itemId of clean.found) {
    if (sold.has(itemId)) continue;
    const offer = collectibleSaleOffer(fence, clean, itemId);
    if (offer) out.push(offer);
  }
  return out;
}

export function collectibleSaleOffer(
  fenceSave: FenceSave | undefined,
  collections: CollectionSave | undefined,
  itemId: string,
): CollectibleSaleOffer | null {
  const fence = sanitizeFenceSave(fenceSave);
  const clean = sanitizeCollectionSave(collections);
  const item = COLLECTION_ITEM_BY_ID[itemId];
  if (!item) return null;
  if (!clean.found.includes(itemId)) return null;
  if (fence.soldCollectibles.includes(itemId)) return null;
  const group = COLLECTION_GROUP_BY_ID[item.group];
  const groupFound = clean.found.filter((id) => COLLECTION_ITEM_BY_ID[id]?.group === item.group).length;
  const groupRewardClaimed = clean.groupRewards.includes(group.id);
  const fullRewardClaimed = clean.fullReward;
  let costLabel: string;
  if (!groupRewardClaimed) {
    costLabel =
      groupFound >= COLLECTION_GROUP_SIZE
        ? `Kostet den Abschluss der Gruppe „${group.name}“ – Belohnung (${group.rewardLabel}) entfällt.`
        : `Kostet 1/${COLLECTION_GROUP_SIZE} Fortschritt bei „${group.name}“ – Gruppenbelohnung (${group.rewardLabel}) bleibt offen.`;
  } else {
    costLabel = `Belohnung der Gruppe „${group.name}“ ist schon erhalten – der Sammlungszähler sinkt um 1.`;
  }
  if (!fullRewardClaimed) {
    costLabel += ` Volle Sammlung (${COLLECTION_TOTAL}/${COLLECTION_TOTAL}) rückt weiter weg.`;
  }
  return {
    itemId,
    name: item.name,
    place: item.place,
    groupId: item.group,
    groupName: group.name,
    price: COLLECTIBLE_SELL_PRICES[item.group],
    groupFound,
    groupTotal: COLLECTION_GROUP_SIZE,
    groupRewardClaimed,
    costLabel,
  };
}

export interface SellCollectibleResult {
  ok: boolean;
  reason: string;
  save: FenceSave;
  collections: CollectionSave;
  price: number;
  offer: CollectibleSaleOffer | null;
}

/** Sammelobjekt an den Hehler verkaufen (ohne Geldgutschrift). */
export function sellCollectible(
  fenceSave: FenceSave | undefined,
  collections: CollectionSave | undefined,
  itemId: string,
): SellCollectibleResult {
  const cleanFence = sanitizeFenceSave(fenceSave);
  const cleanCollections = sanitizeCollectionSave(collections);
  const offer = collectibleSaleOffer(cleanFence, cleanCollections, itemId);
  if (!offer) {
    return {
      ok: false,
      reason: 'Dieses Sammelobjekt steht nicht zum Verkauf (nicht gefunden oder schon verkauft).',
      save: cleanFence,
      collections: cleanCollections,
      price: 0,
      offer: null,
    };
  }
  const nextFence = sanitizeFenceSave({
    ...cleanFence,
    soldCollectibles: [...cleanFence.soldCollectibles, itemId],
    saleCount: cleanFence.saleCount + 1,
    totalEarned: cleanFence.totalEarned + offer.price,
  });
  const nextCollections = sanitizeCollectionSave({
    ...cleanCollections,
    found: cleanCollections.found.filter((id) => id !== itemId),
  });
  return {
    ok: true,
    reason: '',
    save: nextFence,
    collections: nextCollections,
    price: offer.price,
    offer,
  };
}

export interface SellLootResult {
  ok: boolean;
  reason: string;
  save: FenceSave;
  price: number;
}

/** Einen Geldkoffer aus dem Transporter-Überfall beim Hehler zu Geld machen. */
export function sellTransporterLoot(save: FenceSave | undefined): SellLootResult {
  const clean = sanitizeFenceSave(save);
  if (clean.transporterLoot <= 0) {
    return { ok: false, reason: 'Keine Transporter-Beute im Bestand.', save: clean, price: 0 };
  }
  clean.transporterLoot -= 1;
  clean.saleCount += 1;
  clean.totalEarned += TRANSPORTER_LOOT_PRICE;
  return { ok: true, reason: '', save: sanitizeFenceSave(clean), price: TRANSPORTER_LOOT_PRICE };
}

/* ------------------------------------------------------------------ Risiko nach Verkauf */

export const SALE_RISK_WINDOW_SEC = 30;
export const SALE_RISK_BASE_CHANCE = 0.14;
export const SALE_RISK_LOCKPICK_MULT = 0.5;
/** Hitze einer Polizeimeldung (ab 10 Hitze = 1 Stern). */
export const SALE_RISK_HEAT = 26;

export function saleRiskChance(hasLockpick: boolean): number {
  return hasLockpick ? SALE_RISK_BASE_CHANCE * SALE_RISK_LOCKPICK_MULT : SALE_RISK_BASE_CHANCE;
}

/** Direkt nach einem Verkauf: kleine Chance auf eine Polizeimeldung (Dietrich halbiert sie). */
export function rollSaleRisk(rng: () => number, hasLockpick: boolean): boolean {
  const raw = rng();
  const r = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 1;
  return r < saleRiskChance(hasLockpick);
}
