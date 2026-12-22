// Reine Rechen-Helfer fuer die Anzeige (ohne DOM): Kosten, Machbarkeit, Farben.
import type {CityState, NationState, UnitType} from '../core/types';
import {
  CITY_UPGRADE_MANPOWER_COST,
  UNIT_DEFS,
  UNIT_TYPES,
  cityDefenseBonusPct,
  cityIncome,
  cityUpgradeCost,
  defenseUpgradeCost,
  unitBuildTicks,
  unitCost,
} from '../core/balance';
import {VERTRAUEN_REKRUTIERUNG_MIN} from './vertrauen';

/** Farbe des Spieler-Landes auf der Karte (auffaellig gold). */
export const PLAYER_COLOR = '#ffd45c';

export interface CityUpgradeOffer {
  /** null = bereits Maximalstufe. */
  cost: number | null;
  manpowerCost: number;
  atMax: boolean;
  missingMoney: boolean;
  missingManpower: boolean;
  enabled: boolean;
  reason: string | null;
}

export function cityUpgradeOffer(nation: NationState, city: CityState): CityUpgradeOffer {
  const cost = cityUpgradeCost(city.level);
  const atMax = cost === null;
  const missingMoney = cost !== null && nation.money < cost;
  const missingManpower = nation.manpower < CITY_UPGRADE_MANPOWER_COST;
  let reason: string | null = null;
  if (atMax) reason = 'Maximalstufe erreicht.';
  else if (missingMoney) reason = `Nicht genug Geld (${cost} nötig).`;
  else if (missingManpower) reason = `Nicht genug Mannstärke (${CITY_UPGRADE_MANPOWER_COST} nötig).`;
  return {
    cost,
    manpowerCost: CITY_UPGRADE_MANPOWER_COST,
    atMax,
    missingMoney,
    missingManpower,
    enabled: reason === null,
    reason,
  };
}

export interface DefenseUpgradeOffer {
  cost: number | null;
  atMax: boolean;
  missingMoney: boolean;
  enabled: boolean;
  reason: string | null;
}

export function defenseUpgradeOffer(nation: NationState, city: CityState): DefenseUpgradeOffer {
  const cost = defenseUpgradeCost(city.defense);
  const atMax = cost === null;
  const missingMoney = cost !== null && nation.money < cost;
  let reason: string | null = null;
  if (atMax) reason = 'Verteidigung ist auf Maximalstufe.';
  else if (missingMoney) reason = `Nicht genug Geld (${cost} nötig).`;
  return {cost, atMax, missingMoney, enabled: reason === null, reason};
}

export interface UnitBuildOffer {
  unit: UnitType;
  name: string;
  money: number;
  manpower: number;
  ticks: number;
  missingMoney: boolean;
  missingManpower: boolean;
  missingHarbor: boolean;
  missingAirport: boolean;
  /** Unter 25 Vertrauen: in dieser Stadt wird nicht rekrutiert. */
  missingTrust: boolean;
  enabled: boolean;
  reason: string | null;
}

/** Alle Einheiten aus balance.ts mit Kosten, Bauzeit und Machbarkeit fuer diese Stadt. */
export function unitBuildOffers(nation: NationState, city: CityState): UnitBuildOffer[] {
  return UNIT_TYPES.map((unit) => {
    const def = UNIT_DEFS[unit];
    const cost = unitCost(nation.technologies, unit);
    const ticks = unitBuildTicks(nation.technologies, unit);
    const missingHarbor = def.needsHarbor && !city.harbor;
    const missingAirport = def.needsAirport && !city.airport;
    const missingTrust = city.vertrauen < VERTRAUEN_REKRUTIERUNG_MIN;
    const missingMoney = nation.money < cost.money;
    const missingManpower = nation.manpower < cost.manpower;
    let reason: string | null = null;
    if (missingHarbor) reason = `${def.name} braucht einen Hafen.`;
    else if (missingAirport) reason = `${def.name} braucht einen Flughafen.`;
    else if (missingTrust) reason = `Zu wenig Vertrauen in ${city.name} (${city.vertrauen}). Erst ab ${VERTRAUEN_REKRUTIERUNG_MIN} wird rekrutiert.`;
    else if (missingMoney) reason = `Nicht genug Geld (${cost.money} nötig).`;
    else if (missingManpower) reason = `Nicht genug Mannstärke (${cost.manpower} nötig).`;
    return {
      unit,
      name: def.name,
      money: cost.money,
      manpower: cost.manpower,
      ticks,
      missingMoney,
      missingManpower,
      missingHarbor,
      missingAirport,
      missingTrust,
      enabled: reason === null,
      reason,
    };
  });
}

/** Kleines Anzeige-Paket fuer das Stadtpanel. */
export function citySummary(city: CityState): {
  income: number;
  defenseBonusPct: number;
} {
  return {
    income: cityIncome(city.level),
    defenseBonusPct: cityDefenseBonusPct(city.defense, city.level),
  };
}

/** Zahl mit deutschen Tausenderpunkten: 2000 -> "2.000". */
export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('de-DE');
}

/**
 * Farbe jeder Nation auf der Karte: Spieler = Gold, KI-Laender = eigene, gut
 * unterscheidbare Farben (Goldbereich wird gemieden). Deterministisch je Nationen-Id.
 */
export function buildNationColors(nationIds: readonly string[], playerNationId: string): Record<string, string> {
  const colors: Record<string, string> = {};
  const aiIds = nationIds.filter((id) => id !== playerNationId).sort();
  colors[playerNationId] = PLAYER_COLOR;
  aiIds.forEach((id, index) => {
    // Goldener Winkel fuer gut verteilte Farbtoene; 40..80 Grad (Gelb/Gold) ueberspringen.
    let hue = (index * 137.508 + 205) % 360;
    if (hue >= 35 && hue <= 85) hue = (hue + 110) % 360;
    const saturation = 48 + (index % 3) * 7;
    const lightness = 42 + (index % 4) * 5;
    colors[id] = hslToHex(hue, saturation, lightness);
  });
  return colors;
}

export function hslToHex(hue: number, saturationPct: number, lightnessPct: number): string {
  const s = saturationPct / 100;
  const l = lightnessPct / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (hue % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let rgb: [number, number, number];
  if (hp < 1) rgb = [c, x, 0];
  else if (hp < 2) rgb = [x, c, 0];
  else if (hp < 3) rgb = [0, c, x];
  else if (hp < 4) rgb = [0, x, c];
  else if (hp < 5) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  const m = l - c / 2;
  return (
    '#' +
    rgb
      .map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}
