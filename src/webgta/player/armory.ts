import type { WeaponId } from '../core/events';
import {
  EQUIPMENT,
  UPGRADE_ORDER,
  VEST_ARMOR,
  WEAPON_BASE_PRICES,
  WEAPON_UPGRADES,
  effectiveAimAssistMultiplier,
  effectiveAimZoom,
  effectiveMagazineSize,
  effectiveMaxReserve,
  effectivePenetration,
  effectiveRange,
  effectiveRecoil,
  effectiveReloadTime,
  effectiveSpreadMultiplier,
  equippedVest,
  hasCamo,
  hasSilencer,
  hasUpgrade,
  upgradeAvailable,
  upgradePrice,
  vestRepairPrice,
  type EquipmentId,
  type Loadout,
  type VestId,
  type WeaponUpgradeId,
} from './equipment';
import { WEAPONS, isThrowable } from './playerConfig';

/**
 * Waffenkammer (ab v9.12): reine Logik ohne Three/DOM.
 * Zwei Waffenplätze, Anbauteile kaufen, Wirkung in Zahlen, Waffen verkaufen
 * und Ausrüstung (Westen-Stufen, Helm, Munitionstaschen) kaufen.
 */

export type WeaponSlotIndex = 0 | 1;
export type WeaponSlots = [WeaponId | null, WeaponId | null];

export const MAX_WEAPON_SLOTS = 2;
/** Verkauf bringt 55 % des Waffenpreises und 50 % der Anbauteile zurück. */
export const WEAPON_SELL_RATE = 0.55;
export const ATTACHMENT_SELL_RATE = 0.5;

export type ArmoryLoadout = Loadout;

function copyUpgrades(
  upgrades: Partial<Record<WeaponId, readonly WeaponUpgradeId[]>>,
): Partial<Record<WeaponId, WeaponUpgradeId[]>> {
  const out: Partial<Record<WeaponId, WeaponUpgradeId[]>> = {};
  for (const [id, list] of Object.entries(upgrades)) {
    if (list && list.length > 0) out[id as WeaponId] = [...list];
  }
  return out;
}

function isOwnedWeapon(value: unknown, owned: readonly WeaponId[]): value is WeaponId {
  return typeof value === 'string' && value !== 'fists' && value in WEAPONS && owned.includes(value as WeaponId);
}

/** Zwei Waffenplätze aus dem Besitz: die ersten beiden Waffen ohne Fäuste. */
export function defaultWeaponSlots(owned: readonly WeaponId[]): WeaponSlots {
  const picks = owned.filter((id) => id !== 'fists' && id in WEAPONS).slice(0, MAX_WEAPON_SLOTS);
  return [picks[0] ?? null, picks[1] ?? null];
}

/** Lädt gespeicherte Waffenplätze; fehlt das Feld, werden die ersten beiden Waffen genommen. */
export function cleanWeaponSlots(raw: unknown, owned: readonly WeaponId[]): WeaponSlots {
  if (!Array.isArray(raw)) return defaultWeaponSlots(owned);
  const out: WeaponSlots = [null, null];
  for (let i = 0; i < MAX_WEAPON_SLOTS; i += 1) {
    const value = raw[i];
    if (isOwnedWeapon(value, owned) && !out.includes(value)) out[i] = value;
  }
  return out;
}

/** Legt eine Waffe in Platz 1 oder 2 (null = Platz leeren). */
export function assignWeaponSlot(
  slots: WeaponSlots,
  owned: readonly WeaponId[],
  index: WeaponSlotIndex,
  weaponId: WeaponId | null,
): WeaponSlots {
  const next: WeaponSlots = [slots[0], slots[1]];
  const other: WeaponSlotIndex = index === 0 ? 1 : 0;
  if (weaponId === null) {
    next[index] = null;
    return next;
  }
  if (!isOwnedWeapon(weaponId, owned)) return [slots[0], slots[1]];
  if (next[other] === weaponId) next[other] = null;
  next[index] = weaponId;
  return next;
}

/** Waffe aus den Plätzen entfernen (z. B. nach Verkauf). */
export function removeWeaponFromSlots(slots: WeaponSlots, weaponId: WeaponId): WeaponSlots {
  return [slots[0] === weaponId ? null : slots[0], slots[1] === weaponId ? null : slots[1]];
}

export function weaponSellPrice(weaponId: WeaponId, upgrades: Partial<Record<WeaponId, readonly WeaponUpgradeId[]>> = {}): number {
  if (weaponId === 'fists') return 0;
  const base = WEAPON_BASE_PRICES[weaponId] ?? 0;
  if (base <= 0) return 0;
  let total = base * WEAPON_SELL_RATE;
  for (const upgrade of upgrades[weaponId] ?? []) {
    total += upgradePrice(weaponId, upgrade) * ATTACHMENT_SELL_RATE;
  }
  return Math.round(total);
}

export interface SellWeaponInput {
  owned: readonly WeaponId[];
  upgrades: Partial<Record<WeaponId, readonly WeaponUpgradeId[]>>;
  slots: WeaponSlots;
  active: WeaponId;
  weaponId: WeaponId;
}

export interface SellWeaponResult {
  ok: boolean;
  message: string;
  cashDelta: number;
  owned: WeaponId[];
  upgrades: Partial<Record<WeaponId, WeaponUpgradeId[]>>;
  slots: WeaponSlots;
  active: WeaponId;
}

/** Verkauft eine Waffe (nicht Fäuste) und erstattet Teil des Preises samt Anbauteilen. */
export function sellWeapon(input: SellWeaponInput): SellWeaponResult {
  const { weaponId } = input;
  const unchanged: SellWeaponResult = {
    ok: false,
    message: '',
    cashDelta: 0,
    owned: [...input.owned],
    upgrades: copyUpgrades(input.upgrades),
    slots: [input.slots[0], input.slots[1]],
    active: input.active,
  };
  if (weaponId === 'fists' || !(weaponId in WEAPONS)) {
    return { ...unchanged, message: 'Diese Waffe lässt sich nicht verkaufen' };
  }
  if (!input.owned.includes(weaponId)) {
    return { ...unchanged, message: 'Waffe ist nicht im Besitz' };
  }
  const price = weaponSellPrice(weaponId, input.upgrades);
  if (price <= 0) {
    return { ...unchanged, message: 'Diese Waffe lässt sich nicht verkaufen' };
  }
  const owned = input.owned.filter((id) => id !== weaponId);
  if (!owned.includes('fists')) owned.unshift('fists');
  const upgrades: Partial<Record<WeaponId, WeaponUpgradeId[]>> = {};
  for (const [id, list] of Object.entries(input.upgrades)) {
    if (id === weaponId || !list) continue;
    upgrades[id as WeaponId] = [...list];
  }
  const slots = removeWeaponFromSlots(input.slots, weaponId);
  const active = input.active === weaponId || !owned.includes(input.active) ? 'fists' : input.active;
  return {
    ok: true,
    message: `${WEAPONS[weaponId].name} verkauft (+${price} $)`,
    cashDelta: price,
    owned,
    upgrades,
    slots,
    active,
  };
}

export interface AttachmentBuyResult {
  ok: boolean;
  message: string;
  cashDelta: number;
  upgrades: Partial<Record<WeaponId, WeaponUpgradeId[]>>;
}

/** Baut ein Anbauteil an eine besessene Waffe an. */
export function buyAttachment(
  cash: number,
  owned: readonly WeaponId[],
  upgrades: Partial<Record<WeaponId, readonly WeaponUpgradeId[]>>,
  weaponId: WeaponId,
  upgrade: WeaponUpgradeId,
): AttachmentBuyResult {
  const unchanged: AttachmentBuyResult = {
    ok: false,
    message: '',
    cashDelta: 0,
    upgrades: copyUpgrades(upgrades),
  };
  if (!(weaponId in WEAPONS) || weaponId === 'fists') return { ...unchanged, message: 'Unbekannte Waffe' };
  if (!owned.includes(weaponId)) return { ...unchanged, message: 'Waffe ist nicht im Besitz' };
  if (!(UPGRADE_ORDER as readonly string[]).includes(upgrade) || !upgradeAvailable(weaponId, upgrade)) {
    return { ...unchanged, message: 'Anbauteil passt nicht zu dieser Waffe' };
  }
  if (hasUpgrade({ equipment: [], upgrades }, weaponId, upgrade)) {
    return { ...unchanged, message: 'Schon angebaut' };
  }
  const price = upgradePrice(weaponId, upgrade);
  if (!Number.isFinite(cash) || cash < price) return { ...unchanged, message: 'Zu wenig Geld' };
  const next = copyUpgrades(upgrades);
  next[weaponId] = [...(upgrades[weaponId] ?? []), upgrade];
  return {
    ok: true,
    message: `${WEAPON_UPGRADES[upgrade].name} für ${WEAPONS[weaponId].name} angebaut (${price} $)`,
    cashDelta: -price,
    upgrades: next,
  };
}

export interface EquipmentBuyResult {
  ok: boolean;
  message: string;
  cashDelta: number;
  equipment: EquipmentId[];
  armor?: number;
}

/** Kauft Ausrüstung (Weste mit Stufe, Helm, Munitionstaschen, Licht) zum Ladenpreis. */
export function buyEquipment(cash: number, owned: readonly EquipmentId[], equipId: EquipmentId): EquipmentBuyResult {
  const def = EQUIPMENT[equipId];
  const unchanged: EquipmentBuyResult = {
    ok: false,
    message: '',
    cashDelta: 0,
    equipment: [...owned],
  };
  if (!def) return { ...unchanged, message: 'Unbekannte Ausrüstung' };
  if (owned.includes(equipId)) return { ...unchanged, message: 'Schon im Besitz' };
  if (!Number.isFinite(cash) || cash < def.price) return { ...unchanged, message: 'Zu wenig Geld' };
  const equipment = [...owned, equipId];
  const armor =
    equipId === 'vest' || equipId === 'vest2' ? VEST_ARMOR[equipId as VestId] : undefined;
  return {
    ok: true,
    message: `${def.name} gekauft (${def.price} $)`,
    cashDelta: -def.price,
    equipment,
    armor,
  };
}

function fmt(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '–';
  const rounded = Number.isInteger(value) ? value : Number(value.toFixed(digits));
  return String(rounded).replace('.', ',');
}

function withBase(current: number, base: number, unit: string, digits = 0): { value: string; modified: boolean } {
  const modified = Math.abs(current - base) > 1e-6;
  return {
    value: modified ? `${fmt(current, digits)} ${unit} (Basis ${fmt(base, digits)} ${unit})` : `${fmt(current, digits)} ${unit}`,
    modified,
  };
}

export interface EffectLine {
  id: string;
  label: string;
  value: string;
  /** true = ein Anbauteil verändert diesen Wert. */
  modified: boolean;
}

/**
 * Wirkung einer Waffe in Zahlen (Basis und mit Anbauteilen) für Waffenkammer,
 * Handy-App und Tests. Nur Schusswaffen haben Magazin, Rückstoß und Zielhilfe.
 */
export function weaponEffectLines(weaponId: WeaponId, loadout: ArmoryLoadout): EffectLine[] {
  const def = WEAPONS[weaponId];
  const base: ArmoryLoadout = { equipment: [], upgrades: {} };
  const lines: EffectLine[] = [];
  if (!def) return lines;

  if (def.kind === 'melee') {
    lines.push({ id: 'damage', label: 'Schaden', value: `${fmt(def.damage)}${def.finisherMultiplier ? ` (Finisher ×${fmt(def.finisherMultiplier, 2)})` : ''}`, modified: false });
    lines.push({ id: 'range', label: 'Reichweite', value: `${fmt(def.range, 1)} m`, modified: false });
    lines.push({ id: 'camo', label: 'Tarnfarbe', value: hasCamo(loadout, weaponId) ? 'an (nur Optik)' : 'aus', modified: hasCamo(loadout, weaponId) });
    return lines;
  }

  if (def.kind === 'throwable' || isThrowable(weaponId)) {
    if (def.blastDamage) lines.push({ id: 'blast', label: 'Explosionsschaden', value: fmt(def.blastDamage), modified: false });
    if (def.blastRadius) lines.push({ id: 'radius', label: 'Radius', value: `${fmt(def.blastRadius, 1)} m`, modified: false });
    if (def.fuse) lines.push({ id: 'fuse', label: 'Zünder', value: `${fmt(def.fuse, 1)} s`, modified: false });
    lines.push({ id: 'camo', label: 'Tarnfarbe', value: hasCamo(loadout, weaponId) ? 'an (nur Optik)' : 'aus', modified: hasCamo(loadout, weaponId) });
    return lines;
  }

  const pellets = def.pellets > 1 ? ` × ${def.pellets} Kugeln = ${fmt(def.damage * def.pellets)}` : '';
  lines.push({ id: 'damage', label: 'Schaden', value: `${fmt(def.damage)}${pellets}`, modified: false });

  const range = withBase(effectiveRange(def, loadout), def.range, 'm', 1);
  lines.push({ id: 'range', label: 'Reichweite', value: range.value, modified: range.modified });

  const penBase = def.penetration ?? 0;
  const pen = effectivePenetration(def, loadout);
  const penValue =
    pen <= 0
      ? '0 % (nur großes Kaliber)'
      : penBase > 0 && pen !== penBase
        ? `${fmt(pen * 100)} % (Basis ${fmt(penBase * 100)} %)`
        : `${fmt(pen * 100)} %`;
  lines.push({ id: 'penetration', label: 'Durchschlag', value: penValue, modified: pen !== penBase });

  const mag = withBase(effectiveMagazineSize(def, loadout), def.magazineSize, 'Patronen');
  lines.push({ id: 'magazine', label: 'Magazin', value: mag.value, modified: mag.modified });

  const reserve = withBase(effectiveMaxReserve(def, loadout), def.maxReserve, 'Patronen');
  lines.push({ id: 'reserve', label: 'Reserve max.', value: reserve.value, modified: reserve.modified });

  const reload = withBase(effectiveReloadTime(def, loadout), def.reloadTime, 's', 2);
  lines.push({ id: 'reload', label: 'Nachladen', value: reload.value, modified: reload.modified });

  const recoilEff = effectiveRecoil(def, loadout);
  const recoilBase = effectiveRecoil(def, base);
  const recoil = withBase(recoilEff.pitch, recoilBase.pitch, '°', 1);
  lines.push({ id: 'recoil', label: 'Rückstoß', value: recoil.value, modified: recoil.modified });

  const spreadMul = effectiveSpreadMultiplier(weaponId, loadout);
  const spreadBase = def.spreadAim;
  const spread = withBase(spreadBase * spreadMul, spreadBase, '°', 2);
  lines.push({ id: 'spread', label: 'Streuung (Zielen)', value: spread.value, modified: spread.modified });

  const zoom = withBase(effectiveAimZoom(def, loadout), def.aimZoom, '×', 1);
  lines.push({ id: 'zoom', label: 'Ziel-Zoom', value: zoom.value, modified: zoom.modified });

  const assistPct = Math.round((effectiveAimAssistMultiplier(weaponId, loadout) - 1) * 100);
  lines.push({
    id: 'aimAssist',
    label: 'Zielhilfe',
    value: assistPct > 0 ? `+${assistPct} % (Visier)` : 'Standard',
    modified: assistPct > 0,
  });

  const silenced = hasSilencer(loadout, weaponId);
  lines.push({
    id: 'noise',
    label: 'Lärm / Polizei',
    value: silenced ? '−65 % (Schalldämpfer, kein Mündungsfeuer)' : 'normal',
    modified: silenced,
  });

  lines.push({
    id: 'camo',
    label: 'Tarnfarbe',
    value: hasCamo(loadout, weaponId) ? 'an (nur Optik)' : 'aus',
    modified: hasCamo(loadout, weaponId),
  });
  return lines;
}

/**
 * Konkrete Wirkung eines Anbauteils für eine Waffe in Zahlen.
 * Zeigt Basis → Wert mit Anbauteil, z. B. „Magazin 12 → 18 Patronen“.
 */
export function attachmentEffectText(weaponId: WeaponId, upgrade: WeaponUpgradeId, loadout: ArmoryLoadout): string {
  const def = WEAPONS[weaponId];
  const withUpgrade: ArmoryLoadout = {
    equipment: loadout.equipment,
    upgrades: { ...loadout.upgrades, [weaponId]: [...(loadout.upgrades[weaponId] ?? []), upgrade] },
  };
  switch (upgrade) {
    case 'scope': {
      const before = effectiveAimZoom(def, loadout);
      const after = effectiveAimZoom(def, withUpgrade);
      return `Ziel-Zoom ${fmt(before, 1)}× → ${fmt(after, 1)}×, Zielhilfe +25 %`;
    }
    case 'grip': {
      const before = effectiveRecoil(def, loadout).pitch;
      const after = effectiveRecoil(def, withUpgrade).pitch;
      return `Rückstoß ${fmt(before, 1)}° → ${fmt(after, 1)}°, Streuung −20 %`;
    }
    case 'barrel': {
      const rangeBefore = effectiveRange(def, loadout);
      const rangeAfter = effectiveRange(def, withUpgrade);
      const penBefore = effectivePenetration(def, loadout);
      const penAfter = effectivePenetration(def, withUpgrade);
      const rangeText = `Reichweite ${fmt(rangeBefore, 1)} → ${fmt(rangeAfter, 1)} m`;
      if (penBefore > 0) return `${rangeText}, Durchschlag ${fmt(penBefore * 100)} → ${fmt(penAfter * 100)} %`;
      return `${rangeText}, Durchschlag nur großes Kaliber`;
    }
    case 'mag': {
      const magBefore = effectiveMagazineSize(def, loadout);
      const magAfter = effectiveMagazineSize(def, withUpgrade);
      const reserveBefore = effectiveMaxReserve(def, loadout);
      const reserveAfter = effectiveMaxReserve(def, withUpgrade);
      const reloadBefore = effectiveReloadTime(def, loadout);
      const reloadAfter = effectiveReloadTime(def, withUpgrade);
      return `Magazin ${magBefore} → ${magAfter}, Reserve ${reserveBefore} → ${reserveAfter}, Nachladen ${fmt(reloadBefore, 2)} → ${fmt(reloadAfter, 2)} s`;
    }
    case 'silencer':
      return 'Mündungsfeuer aus, Polizei-Aufmerksamkeit −65 %';
    case 'camo':
      return 'Nur Optik: Waffe in Tarnfarbe';
  }
}

export interface ArmoryAttachmentView {
  id: WeaponUpgradeId;
  name: string;
  description: string;
  price: number;
  enabled: boolean;
  owned: boolean;
  effect: string;
  reason?: string;
}

/** Anbauteile einer Waffe mit Preis, Wirkung in Zahlen und Verfügbarkeit. */
export function attachmentCatalog(
  weaponId: WeaponId,
  loadout: ArmoryLoadout,
  owned: readonly WeaponId[],
): ArmoryAttachmentView[] {
  const views: ArmoryAttachmentView[] = [];
  for (const id of UPGRADE_ORDER) {
    if (!upgradeAvailable(weaponId, id)) continue;
    const ownedUpgrade = hasUpgrade(loadout, weaponId, id);
    const price = upgradePrice(weaponId, id);
    const isOwnedWeapon = owned.includes(weaponId);
    views.push({
      id,
      name: WEAPON_UPGRADES[id].name,
      description: WEAPON_UPGRADES[id].description,
      price,
      enabled: !ownedUpgrade && isOwnedWeapon,
      owned: ownedUpgrade,
      effect: attachmentEffectText(weaponId, id, loadout),
      reason: ownedUpgrade ? 'Schon angebaut' : !isOwnedWeapon ? 'Waffe ist nicht im Besitz' : undefined,
    });
  }
  return views;
}

export interface ArmoryEquipmentView {
  id: EquipmentId;
  name: string;
  description: string;
  price: number;
  owned: boolean;
  enabled: boolean;
  effect: string;
  reason?: string;
}

/** Ausrüstung für die Waffenkammer: Westen-Stufen, Helm, Munitionstaschen usw. */
export function equipmentCatalog(
  equipment: readonly EquipmentId[],
  armor: number,
): ArmoryEquipmentView[] {
  const rows: ArmoryEquipmentView[] = [];
  const vest = equippedVest(equipment);
  const armorValue = Math.max(0, Math.round(Number.isFinite(armor) ? armor : 0));
  for (const id of ['vest', 'vest2', 'helmet', 'ammoBelt', 'ammoPouch'] as const) {
    const def = EQUIPMENT[id];
    const owned = equipment.includes(id);
    let effect = def.description;
    if (id === 'vest' || id === 'vest2') {
      const cap = VEST_ARMOR[id];
      effect = owned
        ? vest === id
          ? `Schild ${armorValue}/${cap}${armorValue < cap ? ` · Reparatur ${vestRepairPrice(equipment, armorValue)} $ im Laden` : ''}`
          : `${cap} Schildpunkte (Stufe ${id === 'vest' ? 1 : 2}, nicht aktiv)`
        : `${cap} Schildpunkte (Stufe ${id === 'vest' ? 1 : 2})`;
    }
    rows.push({
      id,
      name: def.name,
      description: def.description,
      price: def.price,
      owned,
      enabled: !owned,
      effect,
      reason: owned ? 'Im Besitz' : undefined,
    });
  }
  return rows;
}

export interface ArmoryWeaponSummary {
  id: WeaponId;
  name: string;
  owned: boolean;
  sellPrice: number;
  slots: { index: WeaponSlotIndex; active: boolean }[];
  attachments: WeaponUpgradeId[];
}

/** Kompakte Übersicht für die Handy-App: zwei Plätze, Anbauteile, Munition, Wirkung. */
export function armoryWeaponSummaries(
  owned: readonly WeaponId[],
  slots: WeaponSlots,
  upgrades: Partial<Record<WeaponId, readonly WeaponUpgradeId[]>>,
): ArmoryWeaponSummary[] {
  const ids = owned.filter((id) => id !== 'fists' && id in WEAPONS);
  return ids.map((id) => ({
    id,
    name: WEAPONS[id].name,
    owned: true,
    sellPrice: weaponSellPrice(id, upgrades),
    slots: ([0, 1] as WeaponSlotIndex[])
      .filter((index) => slots[index] === id)
      .map((index) => ({ index, active: true })),
    attachments: [...(upgrades[id] ?? [])],
  }));
}
