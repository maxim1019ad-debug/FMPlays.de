import type { WeaponId } from '../core/events';
import {
  EQUIPMENT,
  EQUIPMENT_ORDER,
  UPGRADE_ORDER,
  VEST_ARMOR,
  VEST_ORDER,
  WEAPON_BASE_PRICES,
  WEAPON_UPGRADES,
  effectiveMaxReserve,
  equippedVest,
  hasEquipment,
  hasUpgrade,
  upgradeAvailable,
  upgradePrice,
  vestRepairPrice,
  weaponAmmoPerPurchase,
  weaponPurchasePrice,
  type EquipmentId,
  type VestId,
  type WeaponUpgradeId,
} from '../player/equipment';
import { WEAPONS, isGun, isThrowable } from '../player/playerConfig';
import { WANTED_THRESHOLDS, starsForHeat } from '../police/wanted';

/**
 * Reine Daten und Kauf-Logik der kleinen Läden in Neon Bay (ohne Three/DOM).
 * Alle Namen sind fiktiv, alle Preise sind auf die Missionsbelohnungen (300–800 $)
 * abgestimmt: 1–2 Missionen reichen für Reparatur + Munition + 1 Waffe.
 */

export type ShopId = 'workshop' | 'weaponShop' | 'foodStand';
export type ShopOptionId =
  | 'repair'
  | 'repaint'
  | 'ammo'
  | 'buySmg'
  | 'buyShotgun'
  | 'eat'
  | `buy:${WeaponId}`
  | `ammo:${WeaponId}`
  | `upgrade:${WeaponId}:${WeaponUpgradeId}`
  | `equip:${EquipmentId}`
  | `repair:${VestId}`
  | `renew:${VestId}`;

/** Zwei Westen-Stufen: leicht (100) und schwer (150). */
export const VEST_PRICES: Readonly<Record<VestId, number>> = {
  vest: EQUIPMENT.vest.price,
  vest2: EQUIPMENT.vest2.price,
};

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
/** Hotdog heilt 30 Leben (nicht mehr auf 100 %), damit Essen nicht die Heilung ersetzt. */
export const HOTDOG_HEAL = 30;
/** Umlackieren senkt die Fahndung nur unterhalb dieser Hitze (0..100): bis 3★ (ab 78 Hitze = 4★). */
export const REPAINT_MAX_HEAT = 78;

export const AMMO_PRICES: Readonly<Record<WeaponId, number>> = {
  fists: 0,
  pistol: 20,
  smg: 40,
  shotgun: 50,
  knife: 0,
  bat: 0,
  revolver: 35,
  rifle: 60,
  sniper: 75,
  molotov: 30,
  grenade: 45,
  flashbang: 35,
  smoke: 30,
  pdw: 40,
  carbine: 55,
  magnum: 35,
  mp: 45,
  doublebarrel: 55,
  marksman: 70,
};

/** Legacy-Preise (SMG, Schrotflinte) + alle neuen Waffen. */
export const WEAPON_PRICES: Readonly<Partial<Record<WeaponId, number>>> = {
  ...WEAPON_BASE_PRICES,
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
  /** Aktuelles Schild (Panzerung) 0..100 (optional, Standard 0). */
  armor?: number;
  /** Ausrüstung im Besitz (optional). */
  equipment?: readonly EquipmentId[];
  /** Waffen-Upgrades (optional). */
  upgrades?: Partial<Record<WeaponId, readonly WeaponUpgradeId[]>>;
  /** Aktiver Tagesaufgaben-Rabatt in Prozent (optional, ab v9.0). */
  discountPct?: number;
}

export interface ShopOption {
  id: ShopOptionId;
  label: string;
  detail: string;
  price: number;
  enabled: boolean;
  reason?: string;
  /** Gruppe im Ladenmenü (z. B. Waffen, Munition, Upgrades, Ausrüstung). */
  group?: string;
}

function weaponPrice(weaponId: WeaponId): number {
  return weaponPurchasePrice(weaponId);
}

function loadoutOf(ctx: ShopContext) {
  return { equipment: ctx.equipment ?? [], upgrades: ctx.upgrades ?? {} };
}

function ammoOptionFor(weaponId: WeaponId, ctx: ShopContext, id: ShopOptionId, label: string): ShopOption {
  const def = WEAPONS[weaponId];
  const price = AMMO_PRICES[weaponId] ?? 0;
  const state = ctx.ammo[weaponId];
  const max = effectiveMaxReserve(def, loadoutOf(ctx));
  if (state.reserve >= max) {
    return {
      id,
      label,
      detail: `${def.name}: Munition ist voll`,
      price,
      enabled: false,
      reason: 'Munition ist voll',
      group: 'Munition',
    };
  }
  const amount = weaponAmmoPerPurchase(def);
  const unit = isThrowable(weaponId) ? 'Stück' : 'Schuss';
  return {
    id,
    label,
    detail: `+${amount} ${unit} ${def.name} (${price} $)`,
    price,
    enabled: true,
    group: 'Munition',
  };
}

function buildShopOptions(shopId: ShopId, ctx: ShopContext): ShopOption[] {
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
    // 1) Munition für die Waffe in der Hand (bisheriges Verhalten).
    if (!isGun(weaponId) || !ctx.owned.includes(weaponId)) {
      options.push({
        id: 'ammo',
        label: 'Munition kaufen',
        detail: 'Keine Schusswaffe in der Hand',
        price: 0,
        enabled: false,
        reason: 'Keine Schusswaffe in der Hand',
        group: 'Munition',
      });
    } else {
      options.push(ammoOptionFor(weaponId, ctx, 'ammo', 'Munition kaufen'));
    }

    // 2) Munition für weitere besessene Waffen (Schusswaffen + Wurfwaffen).
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      if (!ctx.owned.includes(id)) continue;
      if (isGun(id) || isThrowable(id)) {
        if (id === weaponId && isGun(weaponId)) continue;
        options.push(ammoOptionFor(id, ctx, `ammo:${id}`, `Munition ${WEAPONS[id].name}`));
      }
    }

    // 3) Waffen kaufen (nicht im Besitz).
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      if (id === 'fists' || ctx.owned.includes(id)) continue;
      const def = WEAPONS[id];
      const price = weaponPrice(id);
      if (id === 'smg') {
        options.push({
          id: 'buySmg',
          label: 'Vesper MK-2 kaufen',
          detail: `SMG inkl. ${def.magazineSize + def.startReserve} Schuss (${price} $)`,
          price,
          enabled: true,
          group: 'Waffen',
        });
      } else if (id === 'shotgun') {
        options.push({
          id: 'buyShotgun',
          label: 'Bellwether 12 kaufen',
          detail: `Schrotflinte inkl. ${def.magazineSize + def.startReserve} Schuss (${price} $)`,
          price,
          enabled: true,
          group: 'Waffen',
        });
      } else if (isThrowable(id)) {
        options.push({
          id: `buy:${id}`,
          label: `${def.name} kaufen`,
          detail: `${def.description} (${price} $)`,
          price,
          enabled: true,
          group: 'Waffen',
        });
      } else {
        options.push({
          id: `buy:${id}`,
          label: `${def.name} kaufen`,
          detail: `${def.description} (${price} $)`,
          price,
          enabled: true,
          group: 'Waffen',
        });
      }
    }

    // 4) Upgrades für besessene Schusswaffen.
    const upgrades = ctx.upgrades ?? {};
    for (const id of ctx.owned) {
      if (!isGun(id)) continue;
      for (const upgrade of UPGRADE_ORDER) {
        if (!upgradeAvailable(id, upgrade)) continue;
        const owned = upgrades[id]?.includes(upgrade) === true;
        if (owned) continue;
        const def = WEAPONS[id];
        const price = upgradePrice(id, upgrade);
        options.push({
          id: `upgrade:${id}:${upgrade}`,
          label: `${WEAPON_UPGRADES[upgrade].name} für ${def.name}`,
          detail: `${WEAPON_UPGRADES[upgrade].description} (${price} $)`,
          price,
          enabled: true,
          group: 'Upgrades',
        });
      }
    }

    // 5) Schutzwesten in zwei Stufen (leicht 100 / schwer 150), reparierbar und neu kaufbar.
    const ownedEquip = ctx.equipment ?? [];
    const armor = Math.max(0, ctx.armor ?? 0);
    const currentVest = equippedVest(ownedEquip);
    for (const vestId of VEST_ORDER) {
      const def = EQUIPMENT[vestId];
      const owned = ownedEquip.includes(vestId);
      const cap = VEST_ARMOR[vestId];
      // Leichte Weste nicht mehr anbieten, wenn die schwere schon da ist.
      if (vestId === 'vest' && ownedEquip.includes('vest2')) continue;
      if (!owned) {
        options.push({
          id: `equip:${vestId}`,
          label: `${def.name} kaufen`,
          detail: `${def.description} (${def.price} $)`,
          price: def.price,
          enabled: true,
          group: 'Schutzwesten',
        });
        continue;
      }
      if (currentVest === vestId && armor < cap) {
        const repair = vestRepairPrice(ownedEquip, armor);
        options.push({
          id: `repair:${vestId}`,
          label: `${def.name} reparieren`,
          detail:
            armor <= 0
              ? `Weste ist kaputt · Schild wieder auf ${cap} (${repair} $)`
              : `Schild von ${Math.round(armor)} auf ${cap} (${repair} $)`,
          price: repair,
          enabled: true,
          group: 'Schutzwesten',
        });
      }
      if (armor <= 0) {
        options.push({
          id: `renew:${vestId}`,
          label: `${def.name} neu kaufen`,
          detail: `Kaputte Weste ersetzen · Schild sofort auf ${cap} (${def.price} $)`,
          price: def.price,
          enabled: true,
          group: 'Schutzwesten',
        });
      }
    }

    // 6) weitere Ausrüstung: Helm, Munitionsgurt, Taschen, Taschenlampe, Nachtsicht.
    for (const equipId of EQUIPMENT_ORDER) {
      if (equipId === 'vest' || equipId === 'vest2') continue;
      const def = EQUIPMENT[equipId];
      const owned = hasEquipment(loadoutOf(ctx), equipId);
      if (owned) continue;
      options.push({
        id: `equip:${equipId}`,
        label: `${def.name} kaufen`,
        detail: `${def.description} (${def.price} $)`,
        price: def.price,
        enabled: true,
        group: 'Ausrüstung',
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
      detail: `+${HOTDOG_HEAL} Leben (${HOTDOG_PRICE} $)`,
      price: HOTDOG_PRICE,
      enabled: true,
    });
  }
  return options;
}

/** Preis nach Rabatt (auf ganze $ gerundet, mindestens 1 $). */
export function discountedShopPrice(price: number, discountPct?: number): number {
  if (!Number.isFinite(price) || price <= 0) return price;
  const pct = Number.isFinite(discountPct) ? Math.max(0, Math.min(50, discountPct ?? 0)) : 0;
  if (pct <= 0) return price;
  return Math.max(1, Math.round(price * (1 - pct / 100)));
}

/**
 * Läden-Optionen mit aktivem Tagesaufgaben-Rabatt (v9.0): Preis und Text zeigen den
 * reduzierten Betrag; ohne Rabatt bleibt alles unverändert.
 */
export function getShopOptions(shopId: ShopId, ctx: ShopContext): ShopOption[] {
  const options = buildShopOptions(shopId, ctx);
  const pct = ctx.discountPct ?? 0;
  if (!Number.isFinite(pct) || pct <= 0) return options;
  return options.map((option) => {
    const price = discountedShopPrice(option.price, pct);
    if (price === option.price) return option;
    return {
      ...option,
      price,
      detail: option.detail.split(`(${option.price} $)`).join(`(${price} $)`),
    };
  });
}

export interface PurchaseEffect {
  /** Negativ = Geld wird abgezogen. */
  cashDelta: number;
  health?: number;
  armor?: number;
  vehicleHealth?: number;
  vehicleColor?: number;
  wantedHeat?: number;
  owned?: WeaponId[];
  ammo?: { weaponId: WeaponId; magazine: number; reserve: number };
  equip?: WeaponId;
  /** Neue Ausrüstung (komplette Liste inkl. neuem Teil). */
  equipment?: EquipmentId[];
  /** Neues Waffen-Upgrade. */
  upgrade?: { weaponId: WeaponId; upgrade: WeaponUpgradeId };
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
      const max = effectiveMaxReserve(def, loadoutOf(ctx));
      const newReserve = Math.min(max, state.reserve + def.magazineSize);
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
      const healed = Math.min(ctx.maxHealth, ctx.health + HOTDOG_HEAL);
      return {
        ok: true,
        message: `Gegessen – +${Math.round(healed - ctx.health)} Leben (${option.price} $)`,
        effect: { cashDelta, health: healed, sound: 'eat' },
      };
    }
    default:
      break;
  }

  // Neue Optionen: buy:<weapon>, ammo:<weapon>, upgrade:<weapon>:<upgrade>, equip:<equip>
  if (optionId.startsWith('buy:')) {
    const weaponId = optionId.slice(4) as WeaponId;
    const def = WEAPONS[weaponId];
    if (!def || weaponId === 'fists') return { ok: false, message: 'Unbekannte Aktion' };
    if (ctx.owned.includes(weaponId)) return { ok: false, message: 'Schon im Besitz' };
    let magazine = def.magazineSize;
    let reserve = def.startReserve;
    if (isThrowable(weaponId)) {
      magazine = 0;
      reserve = 3;
    }
    return {
      ok: true,
      message: `${def.name} gekauft (${option.price} $)`,
      effect: {
        cashDelta,
        owned: [...ctx.owned, weaponId],
        ammo: { weaponId, magazine, reserve },
        equip: weaponId,
        sound: 'buy',
      },
    };
  }
  if (optionId.startsWith('ammo:')) {
    const weaponId = optionId.slice(5) as WeaponId;
    const def = WEAPONS[weaponId];
    if (!def) return { ok: false, message: 'Unbekannte Aktion' };
    const state = ctx.ammo[weaponId];
    const max = effectiveMaxReserve(def, loadoutOf(ctx));
    const amount = weaponAmmoPerPurchase(def);
    const newReserve = Math.min(max, state.reserve + amount);
    const added = newReserve - state.reserve;
    if (added <= 0) return { ok: false, message: 'Munition ist voll' };
    return {
      ok: true,
      message: `Munition gekauft: +${added} (${option.price} $)`,
      effect: {
        cashDelta,
        ammo: { weaponId, magazine: state.magazine, reserve: newReserve },
        sound: 'buy',
      },
    };
  }
  if (optionId.startsWith('upgrade:')) {
    const [, weaponIdRaw, upgradeRaw] = optionId.split(':');
    const weaponId = weaponIdRaw as WeaponId;
    const upgrade = upgradeRaw as WeaponUpgradeId;
    if (!WEAPONS[weaponId] || !WEAPON_UPGRADES[upgrade]) return { ok: false, message: 'Unbekannte Aktion' };
    if (hasUpgrade(loadoutOf(ctx), weaponId, upgrade)) return { ok: false, message: 'Schon eingebaut' };
    return {
      ok: true,
      message: `${WEAPON_UPGRADES[upgrade].name} für ${WEAPONS[weaponId].name} eingebaut (${option.price} $)`,
      effect: {
        cashDelta,
        upgrade: { weaponId, upgrade },
        sound: 'buy',
      },
    };
  }
  if (optionId.startsWith('equip:')) {
    const equipId = optionId.slice(6) as EquipmentId;
    const def = EQUIPMENT[equipId];
    if (!def) return { ok: false, message: 'Unbekannte Aktion' };
    const current = ctx.equipment ?? [];
    const next = current.includes(equipId) ? [...current] : [...current, equipId];
    const vestArmor =
      equipId === 'vest' ? VEST_ARMOR.vest : equipId === 'vest2' ? VEST_ARMOR.vest2 : undefined;
    return {
      ok: true,
      message: `${def.name} gekauft (${option.price} $)`,
      effect: {
        cashDelta,
        equipment: next,
        armor: vestArmor,
        sound: 'buy',
      },
    };
  }
  if (optionId.startsWith('repair:')) {
    const vestId = optionId.slice(7) as VestId;
    const def = EQUIPMENT[vestId];
    const current = ctx.equipment ?? [];
    if (!def || !current.includes(vestId)) return { ok: false, message: 'Keine Weste im Besitz' };
    const cap = VEST_ARMOR[vestId];
    if ((ctx.armor ?? 0) >= cap) return { ok: false, message: 'Weste ist schon heil' };
    return {
      ok: true,
      message: `${def.name} repariert · Schild ${cap} (${option.price} $)`,
      effect: {
        cashDelta,
        armor: cap,
        sound: 'buy',
      },
    };
  }
  if (optionId.startsWith('renew:')) {
    const vestId = optionId.slice(6) as VestId;
    const def = EQUIPMENT[vestId];
    const current = ctx.equipment ?? [];
    if (!def || !current.includes(vestId)) return { ok: false, message: 'Keine Weste im Besitz' };
    const cap = VEST_ARMOR[vestId];
    return {
      ok: true,
      message: `${def.name} neu gekauft · Schild ${cap} (${option.price} $)`,
      effect: {
        cashDelta,
        armor: cap,
        sound: 'buy',
      },
    };
  }
  return { ok: false, message: 'Unbekannte Aktion' };
}

/** Preis für ein Magazin am Munitionsautomaten. */
export const AMMO_MACHINE_PRICE = 15;

export function ammoMachinePurchase(weaponId: WeaponId): boolean {
  return isGun(weaponId);
}
