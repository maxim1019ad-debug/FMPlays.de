/**
 * Kaufbare, begehbare Wohnungen (Safehouses) in Neon Bay.
 * Reine Daten und Logik ohne Three/DOM, damit testbar.
 * Die 3D-/DOM-Umsetzung liegt in safehouseRooms.ts und Interiors.ts.
 */

export type SafehouseId = 'bude-eisenkai' | 'wohnung-lagune' | 'penthouse-heights';

/** Preisklasse bestimmt Größe und Ausstattung des Innenraums. */
export type SafehouseClass = 'budget' | 'seaview' | 'penthouse';

export interface SafehouseDef {
  id: SafehouseId;
  name: string;
  /** Kurzname für Minimap / Pausenmenü. */
  shortName: string;
  district: string;
  priceClass: SafehouseClass;
  priceLabel: string;
  /** Kaufpreis in Dollar. */
  price: number;
  doorX: number;
  doorZ: number;
  /** Blickrichtung der Tür nach draußen (Spieler schaut beim Verlassen in diese Richtung). */
  doorYaw: number;
  /** Radius in Metern, in dem der Hinweis an der Tür erscheint. */
  radius: number;
  color: number;
  /** Akzentfarbe als CSS-String. */
  accent: string;
  description: string;
  /** Innenraum-Maße in Metern. */
  width: number;
  depth: number;
  height: number;
  /** Wohnfläche in Quadratmetern (ab v9.3). */
  sqm: number;
  /** Miete je Spieltag in Dollar (ab v9.3). */
  rent: number;
}

/** Abstand vor der Tür, an dem der Spieler nach dem Verlassen bzw. Respawn steht. */
export const SAFEHOUSE_DOOR_EXIT_OFFSET = 1.3;

/** Stunden Schlaf: spult die Uhrzeit vor und heilt den Spieler danach voll. */
export const SAFEHOUSE_SLEEP_HOURS = 8;

/** Aufwachen im Safehouse: morgens um 8:00 Uhr (v3.2). */
export const SAFEHOUSE_WAKE_HOUR = 8;

export const SAFEHOUSES: readonly SafehouseDef[] = [
  {
    id: 'bude-eisenkai',
    name: 'Bude am Eisenkai',
    shortName: 'Bude',
    district: 'Eisenkai',
    priceClass: 'budget',
    priceLabel: 'Günstig',
    price: 1200,
    doorX: -234,
    doorZ: 280,
    doorYaw: Math.PI / 2,
    radius: 3.4,
    color: 0xffa94d,
    accent: '#ffa94d',
    description: 'Kleine Arbeiterbude mit Bett, Regal und Kochnische.',
    width: 9,
    depth: 7,
    height: 2.9,
    sqm: 63,
    rent: 18,
  },
  {
    id: 'wohnung-lagune',
    name: 'Wohnung Lagunenblick',
    shortName: 'Lagune',
    district: 'Lagunenbucht',
    priceClass: 'seaview',
    priceLabel: 'Mittel · Meerblick',
    price: 4500,
    doorX: 246,
    doorZ: 320,
    doorYaw: -Math.PI / 2,
    radius: 3.4,
    color: 0x2ee6c5,
    accent: '#2ee6c5',
    description: 'Helle Wohnung mit großem Fenster zum Meer, Sofa und Esstisch.',
    width: 13,
    depth: 9,
    height: 3.4,
    sqm: 117,
    rent: 55,
  },
  {
    id: 'penthouse-heights',
    name: 'Penthouse Neon Heights',
    shortName: 'Penthouse',
    district: 'Neon Heights',
    priceClass: 'penthouse',
    priceLabel: 'Luxus',
    price: 12000,
    doorX: -169.5,
    doorZ: -320,
    doorYaw: Math.PI / 2,
    radius: 3.6,
    color: 0xffd27a,
    accent: '#ffd27a',
    description: 'Penthouse mit Panoramafenster, Lounge, Bar und Neonlicht.',
    width: 18,
    depth: 13,
    height: 4.2,
    sqm: 234,
    rent: 140,
  },
];

export const SAFEHOUSE_IDS: readonly SafehouseId[] = SAFEHOUSES.map((def) => def.id);

export const SAFEHOUSE_BY_ID: Readonly<Record<SafehouseId, SafehouseDef>> = Object.fromEntries(
  SAFEHOUSES.map((def) => [def.id, def]),
) as Record<SafehouseId, SafehouseDef>;

export function isSafehouseId(value: unknown): value is SafehouseId {
  return typeof value === 'string' && (SAFEHOUSE_IDS as readonly string[]).includes(value);
}

/** Position vor der Tür nach dem Verlassen / beim Respawn. */
export function safehouseExitPosition(def: SafehouseDef): { x: number; z: number; yaw: number } {
  return {
    x: def.doorX + Math.sin(def.doorYaw) * SAFEHOUSE_DOOR_EXIT_OFFSET,
    z: def.doorZ + Math.cos(def.doorYaw) * SAFEHOUSE_DOOR_EXIT_OFFSET,
    yaw: def.doorYaw,
  };
}

/** Innenraum-Startpunkt: direkt an der Innentür, Blick in den Raum (-z). */
export function safehouseInteriorSpawn(def: SafehouseDef): { x: number; y: number; z: number; yaw: number } {
  return { x: 0, y: 0, z: def.depth / 2 - 1.6, yaw: Math.PI };
}

/** Nächste Wohnungstür in Reichweite (null = keine in der Nähe). */
export function findNearbySafehouse(x: number, z: number): SafehouseDef | null {
  let best: SafehouseDef | null = null;
  let bestDist = Infinity;
  for (const def of SAFEHOUSES) {
    const dist = Math.hypot(def.doorX - x, def.doorZ - z);
    if (dist <= def.radius && dist < bestDist) {
      best = def;
      bestDist = dist;
    }
  }
  return best;
}

export type SafehouseEnterCheck =
  | { ok: true }
  | { ok: false; reason: 'unknown' | 'not-owned' | 'already-inside' };

/** Darf die Wohnung betreten werden? Nur wenn gekauft, bekannt und nicht schon drinnen. */
export function evaluateSafehouseEnter(
  id: string,
  ctx: { owned: readonly SafehouseId[]; inside: boolean },
): SafehouseEnterCheck {
  if (!isSafehouseId(id)) return { ok: false, reason: 'unknown' };
  if (!ctx.owned.includes(id)) return { ok: false, reason: 'not-owned' };
  if (ctx.inside) return { ok: false, reason: 'already-inside' };
  return { ok: true };
}

export interface SafehouseContext {
  cash: number;
  owned: readonly SafehouseId[];
}

export type SafehousePurchaseResult =
  | { ok: true; message: string; cashDelta: number; id: SafehouseId }
  | { ok: false; reason: 'unknown' | 'owned' | 'poor'; message: string };

/** Prüft einen Wohnungskauf: unbekannt, schon gekauft oder zu wenig Geld. */
export function evaluateSafehousePurchase(id: string, ctx: SafehouseContext): SafehousePurchaseResult {
  if (!isSafehouseId(id)) return { ok: false, reason: 'unknown', message: 'Unbekannte Wohnung' };
  const def = SAFEHOUSE_BY_ID[id];
  if (ctx.owned.includes(id)) {
    return { ok: false, reason: 'owned', message: 'Wohnung ist schon in deinem Besitz' };
  }
  const cash = Number.isFinite(ctx.cash) ? ctx.cash : 0;
  if (cash < def.price) {
    return { ok: false, reason: 'poor', message: `Zu wenig Geld (${def.price - Math.floor(cash)} $ fehlen)` };
  }
  return {
    ok: true,
    message: `${def.name} gekauft (−${def.price} $)`,
    cashDelta: -def.price,
    id,
  };
}

/** Schlaf-Logik: Uhrzeit um `SAFEHOUSE_SLEEP_HOURS` vorspulen, Tag bei Mitternacht hochzählen. */
export function advanceTimeForSleep(
  hours: number,
  day: number,
  sleepHours = SAFEHOUSE_SLEEP_HOURS,
): { hours: number; day: number; sleptHours: number } {
  const safeHours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.round(day)) : 1;
  const step = Number.isFinite(sleepHours) && sleepHours > 0 ? sleepHours : SAFEHOUSE_SLEEP_HOURS;
  const total = safeHours + step;
  const dayAdvance = Math.floor(total / 24);
  const nextHours = total % 24;
  return { hours: nextHours, day: safeDay + dayAdvance, sleptHours: step };
}

/**
 * Safehouse-Schlaf (v3.2): spult bis 8:00 Uhr morgens vor. Ist es schon 8:00 oder später,
 * wird bis zum nächsten Morgen geschlafen (Tag +1).
 */
export function planSleepToMorning(
  hours: number,
  day: number,
  wakeHour = SAFEHOUSE_WAKE_HOUR,
): { hours: number; day: number; sleptHours: number } {
  const safeHours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 0;
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.round(day)) : 1;
  const target = ((Number.isFinite(wakeHour) ? wakeHour : SAFEHOUSE_WAKE_HOUR) % 24 + 24) % 24;
  let slept = target - safeHours;
  if (slept <= 0) slept += 24;
  const dayAdvance = Math.floor((safeHours + slept) / 24);
  return { hours: target, day: safeDay + dayAdvance, sleptHours: slept };
}

/**
 * Fahndung nach dem Schlafen: ein Stern weniger, Hitze kühlt stark ab.
 * Bei 0 Sternen bleibt die Fahndung weg. So ist der Effekt nachvollziehbar.
 */
export function reduceWantedAfterSleep(
  level: number,
  heat: number,
): { level: number; heat: number; inPursuit: false; dropped: boolean } {
  const safeLevel = Number.isFinite(level) ? Math.max(0, Math.min(5, Math.round(level))) : 0;
  const safeHeat = Number.isFinite(heat) ? Math.max(0, Math.min(1, heat)) : 0;
  const nextLevel = safeLevel > 0 ? safeLevel - 1 : 0;
  const nextHeat = nextLevel === 0 ? 0 : safeHeat * 0.25;
  return { level: nextLevel, heat: nextHeat, inPursuit: false, dropped: nextLevel < safeLevel };
}

export interface SafehouseOverviewItem {
  id: SafehouseId;
  name: string;
  shortName: string;
  district: string;
  priceClass: SafehouseClass;
  price: number;
  priceLabel: string;
  owned: boolean;
  last: boolean;
  /** Kurzer Hinweis für das Pausenmenü. */
  hint: string;
}

/** Übersicht für das Pausenmenü „Meine Wohnungen“ (alle Wohnungen, gekaufte markiert). */
export function getSafehouseOverview(
  owned: readonly SafehouseId[],
  last: SafehouseId | null,
): SafehouseOverviewItem[] {
  return SAFEHOUSES.map((def) => {
    const isOwned = owned.includes(def.id);
    const isLast = isOwned && last === def.id;
    return {
      id: def.id,
      name: def.name,
      shortName: def.shortName,
      district: def.district,
      priceClass: def.priceClass,
      price: def.price,
      priceLabel: def.priceLabel,
      owned: isOwned,
      last: isLast,
      hint: isOwned
        ? isLast
          ? 'Deine Wohnung · Respawn hier · an der Tür „Betreten“'
          : 'Gekauft · an der Tür „Betreten“'
        : `Zu kaufen für ${def.price} $ · an der Tür kaufen`,
    };
  });
}
