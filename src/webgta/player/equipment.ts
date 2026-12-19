import type { WeaponId } from '../core/events';
import { WEAPONS, isGun, isThrowable, type WeaponDefinition } from './playerConfig';

/**
 * Ausrüstung (Schutz, Munitionstaschen, Licht) und Waffen-Upgrades.
 * Reine Daten und Rechenregeln ohne Three/DOM – testbar und speicherbar.
 */

export type EquipmentId = 'vest' | 'vest2' | 'helmet' | 'ammoBelt' | 'ammoPouch' | 'flashlight' | 'nightVision';
export type VestId = 'vest' | 'vest2';
export type WeaponUpgradeId = 'scope' | 'silencer' | 'mag' | 'grip';

export interface EquipmentDef {
  id: EquipmentId;
  name: string;
  description: string;
  price: number;
}

export const VEST_ORDER: readonly VestId[] = ['vest', 'vest2'];

/** Schildpunkte je Westen-Stufe. */
export const VEST_ARMOR: Readonly<Record<VestId, number>> = {
  vest: 100,
  vest2: 150,
};

/** Reparatur kostet 35 % des Neupreises (mindestens 15 $). */
export const VEST_REPAIR_RATE = 0.35;

export const EQUIPMENT_ORDER: readonly EquipmentId[] = [
  'vest',
  'vest2',
  'helmet',
  'ammoBelt',
  'ammoPouch',
  'flashlight',
  'nightVision',
];

export const EQUIPMENT: Readonly<Record<EquipmentId, EquipmentDef>> = {
  vest: {
    id: 'vest',
    name: 'Leichte Schutzweste',
    description: 'Stufe 1: 100 Schildpunkte, fängt Schaden ab.',
    price: 250,
  },
  vest2: {
    id: 'vest2',
    name: 'Schwere Schutzweste',
    description: 'Stufe 2: 150 Schildpunkte und 10 % weniger Schaden, solange sie hält.',
    price: 550,
  },
  helmet: {
    id: 'helmet',
    name: 'Helm',
    description: 'Nimmt 20 % jedes eingehenden Schadens weg.',
    price: 180,
  },
  ammoBelt: {
    id: 'ammoBelt',
    name: 'Munitionsgurt',
    description: '+50 % maximale Munitionsreserve für alle Waffen.',
    price: 220,
  },
  ammoPouch: {
    id: 'ammoPouch',
    name: 'Munitionstaschen',
    description: '+60 % Munition bei jedem Munitions-Pickup.',
    price: 150,
  },
  flashlight: {
    id: 'flashlight',
    name: 'Taschenlampe',
    description: 'Lichtkegel an/aus mit Taste L.',
    price: 90,
  },
  nightVision: {
    id: 'nightVision',
    name: 'Nachtsichtgerät',
    description: 'Grüner Nachtsicht-Blick in dunklen Gebäuden (Taste N).',
    price: 320,
  },
};

export const WEAPON_UPGRADES: Readonly<Record<WeaponUpgradeId, { name: string; description: string; priceFactor: number }>> = {
  scope: { name: 'Visier', description: '+50 % Ziel-Zoom (Sniper 8×).', priceFactor: 0.4 },
  silencer: { name: 'Schalldämpfer', description: 'Leiserer Schuss, kein Mündungsfeuer, weniger Fahndung.', priceFactor: 0.45 },
  mag: { name: 'Größeres Magazin', description: '+50 % Magazingröße und +25 % Reservekapazität.', priceFactor: 0.35 },
  grip: { name: 'Griff', description: '-25 % Rückstoß und -20 % Streuung.', priceFactor: 0.3 },
};

export const UPGRADE_ORDER: readonly WeaponUpgradeId[] = ['scope', 'silencer', 'mag', 'grip'];

/** Basispreis je Waffe für Upgrades (wird mit priceFactor multipliziert). */
export const WEAPON_BASE_PRICES: Readonly<Record<WeaponId, number>> = {
  fists: 0,
  pistol: 200,
  smg: 350,
  shotgun: 600,
  knife: 120,
  bat: 140,
  revolver: 480,
  rifle: 900,
  sniper: 1400,
  molotov: 120,
  grenade: 160,
  flashbang: 130,
  smoke: 140,
  pdw: 520,
  carbine: 780,
};

export interface Loadout {
  equipment: readonly EquipmentId[];
  upgrades: Partial<Record<WeaponId, readonly WeaponUpgradeId[]>>;
}

export function emptyLoadout(): Loadout {
  return { equipment: [], upgrades: {} };
}

export function isEquipmentId(value: unknown): value is EquipmentId {
  return typeof value === 'string' && (EQUIPMENT_ORDER as readonly string[]).includes(value);
}

export function isWeaponUpgradeId(value: unknown): value is WeaponUpgradeId {
  return typeof value === 'string' && (UPGRADE_ORDER as readonly string[]).includes(value);
}

export function cleanEquipmentList(value: unknown): EquipmentId[] {
  if (!Array.isArray(value)) return [];
  const out: EquipmentId[] = [];
  for (const item of value) {
    if (isEquipmentId(item) && !out.includes(item)) out.push(item);
  }
  return out;
}

export function cleanUpgradeMap(value: unknown): Partial<Record<WeaponId, WeaponUpgradeId[]>> {
  const out: Partial<Record<WeaponId, WeaponUpgradeId[]>> = {};
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return out;
  for (const [weaponId, list] of Object.entries(value as Record<string, unknown>)) {
    if (!(weaponId in WEAPONS)) continue;
    if (!Array.isArray(list)) continue;
    const clean: WeaponUpgradeId[] = [];
    for (const item of list) {
      if (isWeaponUpgradeId(item) && !clean.includes(item)) clean.push(item);
    }
    if (clean.length > 0) out[weaponId as WeaponId] = clean;
  }
  return out;
}

export function hasEquipment(loadout: Loadout, id: EquipmentId): boolean {
  return loadout.equipment.includes(id);
}

export function hasUpgrade(loadout: Loadout, weaponId: WeaponId, upgrade: WeaponUpgradeId): boolean {
  return loadout.upgrades[weaponId]?.includes(upgrade) === true;
}

/** Welche Upgrades sind für eine Waffe kaufbar? (nur Schusswaffen) */
export function upgradeAvailable(weaponId: WeaponId, _upgrade: WeaponUpgradeId): boolean {
  return isGun(weaponId);
}

export function upgradePrice(weaponId: WeaponId, upgrade: WeaponUpgradeId): number {
  const base = WEAPON_BASE_PRICES[weaponId] ?? 0;
  return Math.round(base * WEAPON_UPGRADES[upgrade].priceFactor);
}

export function weaponPurchasePrice(weaponId: WeaponId): number {
  const base = WEAPON_BASE_PRICES[weaponId] ?? 0;
  if (weaponId === 'smg') return 350;
  if (weaponId === 'shotgun') return 600;
  return base;
}

export function effectiveMagazineSize(def: WeaponDefinition, loadout: Loadout): number {
  if (!isGun(def.id)) return def.magazineSize;
  if (!hasUpgrade(loadout, def.id, 'mag')) return def.magazineSize;
  return Math.max(def.magazineSize + 1, Math.round(def.magazineSize * 1.5));
}

export function effectiveMaxReserve(def: WeaponDefinition, loadout: Loadout): number {
  if (def.maxReserve <= 0) return 0;
  let max = def.maxReserve;
  if (isGun(def.id) && hasUpgrade(loadout, def.id, 'mag')) {
    max = Math.round(max * 1.25);
  }
  if (hasEquipment(loadout, 'ammoBelt')) {
    max = Math.round(max * 1.5);
  }
  return max;
}

export function effectivePickupAmount(_weaponId: WeaponId, base: number, loadout: Loadout): number {
  if (base <= 0) return 0;
  if (!hasEquipment(loadout, 'ammoPouch')) return base;
  return Math.max(base + 1, Math.round(base * 1.6));
}

export function effectiveRecoil(def: WeaponDefinition, loadout: Loadout): { pitch: number; yaw: number } {
  if (!isGun(def.id) || !hasUpgrade(loadout, def.id, 'grip')) {
    return { pitch: def.recoilPitch, yaw: def.recoilYaw };
  }
  return { pitch: def.recoilPitch * 0.75, yaw: def.recoilYaw * 0.75 };
}

export function effectiveSpreadMultiplier(weaponId: WeaponId, loadout: Loadout): number {
  if (isGun(weaponId) && hasUpgrade(loadout, weaponId, 'grip')) return 0.8;
  return 1;
}

export function effectiveAimZoom(def: WeaponDefinition, loadout: Loadout): number {
  if (!isGun(def.id)) return def.aimZoom;
  const base = def.aimZoom;
  if (!hasUpgrade(loadout, def.id, 'scope')) return base;
  if (def.id === 'sniper') return Math.min(8, base * 2);
  return Math.min(4, base * 1.5);
}

export function hasSilencer(loadout: Loadout, weaponId: WeaponId): boolean {
  return isGun(weaponId) && hasUpgrade(loadout, weaponId, 'silencer');
}

/** Höchste getragene Weste (null = keine Weste im Besitz). */
export function equippedVest(equipment: readonly EquipmentId[]): VestId | null {
  if (equipment.includes('vest2')) return 'vest2';
  if (equipment.includes('vest')) return 'vest';
  return null;
}

/** Schildkapazität der besten Weste (0 = keine Weste). */
export function armorCapacity(equipment: readonly EquipmentId[]): number {
  const vest = equippedVest(equipment);
  return vest ? VEST_ARMOR[vest] : 0;
}

/** Reparaturpreis der Weste: anteilig zum fehlenden Schild, 0 = voll oder keine Weste. */
export function vestRepairPrice(equipment: readonly EquipmentId[], armor: number): number {
  const vest = equippedVest(equipment);
  if (!vest) return 0;
  const cap = VEST_ARMOR[vest];
  const current = Number.isFinite(armor) ? Math.max(0, Math.min(cap, armor)) : 0;
  if (current >= cap) return 0;
  const missing = (cap - current) / cap;
  return Math.max(15, Math.round(EQUIPMENT[vest].price * VEST_REPAIR_RATE * missing));
}

/**
 * Eingehender Schaden: Helm nimmt 20 % weg; eine aktive schwere Weste nimmt
 * weitere 10 % weg (solange noch Schildpunkte da sind). Nie unter 1.
 */
export function mitigateIncomingDamage(
  amount: number,
  equipment: readonly EquipmentId[],
  armorActive = false,
): { amount: number; absorbed: number } {
  if (!Number.isFinite(amount) || amount <= 0) return { amount: 0, absorbed: 0 };
  let mult = 1;
  if (equipment.includes('helmet')) mult *= 0.8;
  if (armorActive && equipment.includes('vest2')) mult *= 0.9;
  if (mult === 1) return { amount, absorbed: 0 };
  const reduced = Math.max(1, amount * mult);
  return { amount: reduced, absorbed: amount - reduced };
}

/** Alle kaufbaren Waffen im Laden (ohne Fäuste). */
export function buyableWeapons(): WeaponId[] {
  return (Object.keys(WEAPONS) as WeaponId[]).filter((id) => id !== 'fists');
}

export function weaponAmmoPerPurchase(def: WeaponDefinition): number {
  if (isThrowable(def.id)) return 1;
  return def.magazineSize;
}
