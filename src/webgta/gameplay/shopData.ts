import type { WeaponId } from '../core/events';
import { WEAPONS, isGun } from '../player/playerConfig';
import { WANTED_THRESHOLDS, starsForHeat } from '../police/wanted';

/**
 * Reine Daten und Kauf-Logik der kleinen Läden in Neon Bay (ohne Three/DOM).
 * Alle Namen sind fiktiv, alle Preise sind auf die Missionsbelohnungen (300–800 $)
 * abgestimmt: 1–2 Missionen reichen für Reparatur + Munition + 1 Waffe.
 */

export type ShopId = 'workshop' | 'weaponShop' | 'foodStand';
export type ShopOptionId = 'repair' | 'repaint' | 'ammo' | 'buySmg' | 'buyShotgun' | 'eat';

export interface ShopDef {
  id: ShopId;
  name: string;
  district: string;
  /** Weltposition auf begehbarem Gebiet (Gehweg/Promenade, nicht im Gebäude). */
  x: number;
  z: number;
  yaw: number;
  /** Radius in Metern, in dem der Hinweis erscheint. */
  radius: number;
  /** 3D-Marker-Farbe (Hex). */
  color: number;
  /** Minimap-Farbe (bewusst anders als das Gelb der Missionsziele). */
  accent: string;
}

export const SHOPS: readonly ShopDef[] = [
  {
    id: 'workshop',
    name: 'Schrauberei Kalle',
    district: 'Eisenkai',
    x: -234,
    z: 200,
    yaw: Math.PI / 2,
    radius: 9,
    color: 0xff8a3d,
    accent: '#ff8a3d',
  },
  {
    id: 'weaponShop',
    name: 'Eisen & Oel',
    district: 'Palmenhain',
    x: 246,
    z: -200,
    yaw: -Math.PI / 2,
    radius: 8,
    color: 0xb388ff,
    accent: '#b388ff',
  },
  {
    id: 'foodStand',
    name: 'Kuestenwurst',
    district: 'Lagunenbucht',
    x: 300,
    z: 648,
    yaw: Math.PI,
    radius: 7,
    color: 0xff6fb5,
    accent: '#ff6fb5',
  },
];

export const SHOP_BY_ID: Readonly<Record<ShopId, ShopDef>> = {
  workshop: SHOPS[0]!,
  weaponShop: SHOPS[1]!,
  foodStand: SHOPS[2]!,
};

export const REPAIR_MIN_PRICE = 50;
export const REPAIR_MAX_PRICE = 150;
export const REPAINT_PRICE = 100;
export const HOTDOG_PRICE = 15;
/** Umlackieren senkt die Fahndung nur unterhalb dieser Hitze (0..100). */
export const REPAINT_MAX_HEAT = 50;

export const AMMO_PRICES: Readonly<Record<Exclude<WeaponId, 'fists'>, number>> = {
  pistol: 20,
  smg: 35,
  shotgun: 40,
};

export const WEAPON_PRICES: Readonly<Partial<Record<WeaponId, number>>> = {
  smg: 350,
  shotgun: 600,
};

/** Fiktive Lackfarben fürs Umlackieren (Reihenfolge = Wechselreihenfolge). */
export const PAINT_COLORS: readonly number[] = [
  0xd7263d, 0x1b6ca8, 0x2a9d8f, 0xe9c46a, 0x7b2cbf, 0xf4f1de, 0x222831, 0xff7f11,
];

/** Reparaturpreis nach Schaden: 50 $ (fast heil) bis 150 $ (1 HP). 0 = nichts zu tun. */
export function repairPrice(health: number, maxHealth: number): number {
  if (!Number.isFinite(health) || !Number.isFinite(maxHealth) || maxHealth <= 0) return 0;
  if (health >= maxHealth) return 0;
  const frac = Math.max(0, Math.min(1, (maxHealth - health) / maxHealth));
  return Math.round(REPAIR_MIN_PRICE + frac * (REPAIR_MAX_PRICE - REPAIR_MIN_PRICE));
}

/** Hitze nach dem Umlackieren: unter 50 Hitze einen Stern weniger, sonst unverändert. */
export function repaintHeatAfter(heat: number): number {
  const safe = Math.max(0, Math.min(100, Number.isFinite(heat) ? heat : 0));
  if (safe >= REPAINT_MAX_HEAT) return safe;
  const level = starsForHeat(safe);
  if (level <= 0) return safe;
  const target = level - 1;
  return target === 0 ? 0 : (WANTED_THRESHOLDS[target] ?? 0);
}

/** Nächste Lackfarbe in der Palette (unbekannte Farbe → erste Palette-Farbe). */
export function nextPaintColor(current: number): number {
  const index = PAINT_COLORS.indexOf(current);
  if (index < 0) return PAINT_COLORS[0]!;
  return PAINT_COLORS[(index + 1) % PAINT_COLORS.length]!;
}

export interface ShopVehicleContext {
  health: number;
  maxHealth: number;
  color: number;
}

export interface ShopContext {
  cash: number;
  health: number;
  maxHealth: number;
  /** Aktives oder nahes Fahrzeug; null, wenn keins in der Nähe ist. */
  vehicle: ShopVehicleContext | null;
  /** Fahndungshitze 0..100. */
  wantedHeat: number;
  weaponId: WeaponId;
  owned: readonly WeaponId[];
  ammo: Readonly<Record<WeaponId, { magazine: number; reserve: number }>>;
}

export interface ShopOption {
  id: ShopOptionId;
  label: string;
  detail: string;
  price: number;
  enabled: boolean;
  reason?: string;
}

export function getShopOptions(shopId: ShopId, ctx: ShopContext): ShopOption[] {
  const options: ShopOption[] = [];
  if (shopId === 'workshop') {
    const vehicle = ctx.vehicle;
    if (!vehicle) {
      options.push({
        id: 'repair',
        label: 'Reparieren',
        detail: 'Kein Auto in der Nähe',
        price: 0,
        enabled: false,
        reason: 'Kein Auto in der Nähe',
      });
      options.push({
        id: 'repaint',
        label: 'Umlackieren',
        detail: 'Kein Auto in der Nähe',
        price: REPAINT_PRICE,
        enabled: false,
        reason: 'Kein Auto in der Nähe',
      });
      return options;
    }
    const price = repairPrice(vehicle.health, vehicle.maxHealth);
    if (price <= 0) {
      options.push({
        id: 'repair',
        label: 'Reparieren',
        detail: 'Auto ist wie neu',
        price: 0,
        enabled: false,
        reason: 'Auto ist wie neu',
      });
    } else {
      options.push({
        id: 'repair',
        label: 'Reparieren',
        detail: `Auto auf 100 % (${price} $)`,
        price,
        enabled: true,
      });
    }
    const lowersWanted = ctx.wantedHeat < REPAINT_MAX_HEAT && starsForHeat(ctx.wantedHeat) > 0;
    options.push({
      id: 'repaint',
      label: 'Umlackieren',
      detail: lowersWanted
        ? `Neue Farbe + Fahndung -1 Stern (${REPAINT_PRICE} $)`
        : `Neue Farbe (${REPAINT_PRICE} $)`,
      price: REPAINT_PRICE,
      enabled: true,
    });
    return options;
  }

  if (shopId === 'weaponShop') {
    const weaponId = ctx.weaponId;
    if (!isGun(weaponId) || !ctx.owned.includes(weaponId)) {
      options.push({
        id: 'ammo',
        label: 'Munition kaufen',
        detail: 'Keine Schusswaffe in der Hand',
        price: 0,
        enabled: false,
        reason: 'Keine Schusswaffe in der Hand',
      });
    } else {
      const def = WEAPONS[weaponId];
      const price = AMMO_PRICES[weaponId];
      const state = ctx.ammo[weaponId];
      if (state.reserve >= def.maxReserve) {
        options.push({
          id: 'ammo',
          label: 'Munition kaufen',
          detail: `${def.name}: Munition ist voll`,
          price,
          enabled: false,
          reason: 'Munition ist voll',
        });
      } else {
        options.push({
          id: 'ammo',
          label: 'Munition kaufen',
          detail: `+${def.magazineSize} Schuss ${def.name} (${price} $)`,
          price,
          enabled: true,
        });
      }
    }
    if (!ctx.owned.includes('smg')) {
      const price = WEAPON_PRICES.smg ?? 0;
      options.push({
        id: 'buySmg',
        label: 'Vesper MK-2 kaufen',
        detail: `SMG inkl. ${WEAPONS.smg.magazineSize + WEAPONS.smg.startReserve} Schuss (${price} $)`,
        price,
        enabled: true,
      });
    }
    if (!ctx.owned.includes('shotgun')) {
      const price = WEAPON_PRICES.shotgun ?? 0;
      options.push({
        id: 'buyShotgun',
        label: 'Bellwether 12 kaufen',
        detail: `Schrotflinte inkl. ${WEAPONS.shotgun.magazineSize + WEAPONS.shotgun.startReserve} Schuss (${price} $)`,
        price,
        enabled: true,
      });
    }
    return options;
  }

  // foodStand
  if (ctx.health >= ctx.maxHealth) {
    options.push({
      id: 'eat',
      label: 'Hotdog essen',
      detail: 'schon satt',
      price: HOTDOG_PRICE,
      enabled: false,
      reason: 'schon satt',
    });
  } else {
    options.push({
      id: 'eat',
      label: 'Hotdog essen',
      detail: `Leben auf 100 % (${HOTDOG_PRICE} $)`,
      price: HOTDOG_PRICE,
      enabled: true,
    });
  }
  return options;
}

export interface PurchaseEffect {
  /** Negativ = Geld wird abgezogen. */
  cashDelta: number;
  health?: number;
  vehicleHealth?: number;
  vehicleColor?: number;
  wantedHeat?: number;
  owned?: WeaponId[];
  ammo?: { weaponId: WeaponId; magazine: number; reserve: number };
  equip?: WeaponId;
  sound: 'repair' | 'spray' | 'buy' | 'eat';
}

export type PurchaseResult =
  | { ok: true; message: string; effect: PurchaseEffect }
  | { ok: false; message: string };

export function evaluatePurchase(
  shopId: ShopId,
  optionId: ShopOptionId,
  ctx: ShopContext,
): PurchaseResult {
  const options = getShopOptions(shopId, ctx);
  const option = options.find((candidate) => candidate.id === optionId);
  if (!option) return { ok: false, message: 'Unbekannte Aktion' };
  if (!option.enabled) return { ok: false, message: option.reason ?? 'Nicht verfügbar' };
  if (ctx.cash < option.price) return { ok: false, message: 'Zu wenig Geld' };

  const cashDelta = -option.price;

  switch (optionId) {
    case 'repair': {
      const vehicle = ctx.vehicle;
      if (!vehicle) return { ok: false, message: 'Kein Auto in der Nähe' };
      return {
        ok: true,
        message: `Auto repariert (${option.price} $)`,
        effect: { cashDelta, vehicleHealth: vehicle.maxHealth, sound: 'repair' },
      };
    }
    case 'repaint': {
      const vehicle = ctx.vehicle;
      if (!vehicle) return { ok: false, message: 'Kein Auto in der Nähe' };
      const newHeat = repaintHeatAfter(ctx.wantedHeat);
      const lowered = newHeat < ctx.wantedHeat;
      return {
        ok: true,
        message: lowered
          ? `Lackierung geändert · Fahndung -1 Stern (${option.price} $)`
          : `Lackierung geändert (${option.price} $)`,
        effect: {
          cashDelta,
          vehicleColor: nextPaintColor(vehicle.color),
          wantedHeat: newHeat,
          sound: 'spray',
        },
      };
    }
    case 'ammo': {
      const weaponId = ctx.weaponId;
      if (!isGun(weaponId)) return { ok: false, message: 'Keine Schusswaffe in der Hand' };
      const def = WEAPONS[weaponId];
      const state = ctx.ammo[weaponId];
      const newReserve = Math.min(def.maxReserve, state.reserve + def.magazineSize);
      const added = newReserve - state.reserve;
      if (added <= 0) return { ok: false, message: 'Munition ist voll' };
      return {
        ok: true,
        message: `Munition gekauft: +${added} Schuss (${option.price} $)`,
        effect: {
          cashDelta,
          ammo: { weaponId, magazine: state.magazine, reserve: newReserve },
          sound: 'buy',
        },
      };
    }
    case 'buySmg':
    case 'buyShotgun': {
      const weaponId: WeaponId = optionId === 'buySmg' ? 'smg' : 'shotgun';
      if (ctx.owned.includes(weaponId)) return { ok: false, message: 'Schon im Besitz' };
      const def = WEAPONS[weaponId];
      return {
        ok: true,
        message: `${def.name} gekauft (${option.price} $)`,
        effect: {
          cashDelta,
          owned: [...ctx.owned, weaponId],
          ammo: { weaponId, magazine: def.magazineSize, reserve: def.startReserve },
          equip: weaponId,
          sound: 'buy',
        },
      };
    }
    case 'eat': {
      if (ctx.health >= ctx.maxHealth) return { ok: false, message: 'schon satt' };
      return {
        ok: true,
        message: `Gegessen – Leben auf 100 % (${option.price} $)`,
        effect: { cashDelta, health: ctx.maxHealth, sound: 'eat' },
      };
    }
  }
}
