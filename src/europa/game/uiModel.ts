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
import {getLandNeighbors} from '../data/adjacency';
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

/** v5.16: Mindest-Farbtonabstand (Grad) zwischen zwei Landnachbarn auf der Karte. */
export const NACHBAR_FARBABSTAND = 22;

/** Farbton (0..360) einer Hex-Farbe (#rrggbb). */
export function hexFarbton(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-6) return 0;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return (h + 360) % 360;
}

/** Kuerzester Abstand zweier Farbtoene auf dem Farbkreis (0..180 Grad). */
export function farbtonAbstand(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Farbe jeder Nation auf der Karte: Spieler = Gold, KI-Laender = eigene, gut
 * unterscheidbare Farben (Goldbereich wird gemieden). Deterministisch je Nationen-Id.
 * v5.16: Landnachbarn bekommen nie dieselbe Farbe und halten mindestens NACHBAR_FARBABSTAND
 * Grad Farbtonabstand ein, damit angrenzende Gebiete klar getrennt sind.
 */
export function buildNationColors(nationIds: readonly string[], playerNationId: string): Record<string, string> {
  const colors: Record<string, string> = {};
  const vorhanden = new Set(nationIds.filter((id) => typeof id === 'string' && id.length > 0));
  const info = new Map<string, {hex: string; hue: number}>();
  colors[playerNationId] = PLAYER_COLOR;
  info.set(playerNationId, {hex: PLAYER_COLOR, hue: hexFarbton(PLAYER_COLOR)});
  const aiIds = [...vorhanden].filter((id) => id !== playerNationId);
  const nachbarn = (id: string): string[] =>
    getLandNeighbors(id.toLowerCase())
      .map((n) => n.toUpperCase())
      .filter((n) => vorhanden.has(n));
  // Laender mit vielen Nachbarn zuerst einfaerben (gute Verteilung, deterministisch).
  const reihenfolge = aiIds.slice().sort((a, b) => nachbarn(b).length - nachbarn(a).length || a.localeCompare(b));
  // Kandidaten ueber den goldenen Winkel: alle verschieden, Gelb/Gold (35..85 Grad) ueberspringen.
  const kandidaten: {hex: string; hue: number}[] = [];
  const gesehen = new Set<string>([PLAYER_COLOR]);
  for (let i = 0; kandidaten.length < 400 && i < 4000; i++) {
    const hue = (i * 137.508 + 205) % 360;
    if (hue >= 35 && hue <= 85) continue;
    const hex = hslToHex(hue, 48 + (i % 3) * 7, 42 + (i % 4) * 5);
    if (gesehen.has(hex)) continue;
    gesehen.add(hex);
    kandidaten.push({hex, hue});
  }
  const benutzt = new Set<string>([PLAYER_COLOR]);
  for (const id of reihenfolge) {
    const nb = nachbarn(id)
      .map((n) => info.get(n))
      .filter((e): e is {hex: string; hue: number} => Boolean(e));
    let wahl = kandidaten.find(
      (k) =>
        !benutzt.has(k.hex) &&
        nb.every((n) => n.hex !== k.hex && farbtonAbstand(n.hue, k.hue) >= NACHBAR_FARBABSTAND),
    );
    if (!wahl) wahl = kandidaten.find((k) => !benutzt.has(k.hex) && nb.every((n) => n.hex !== k.hex));
    if (!wahl) wahl = kandidaten.find((k) => nb.every((n) => n.hex !== k.hex)) ?? kandidaten[0];
    colors[id] = wahl.hex;
    benutzt.add(wahl.hex);
    info.set(id, wahl);
  }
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
