// Europa-Krone v7.6: Krieg verstehen und verteidigen (reine Rechen-Helfer ohne DOM).
// Liefert die echte Verteidigung einer Stadt (Einheiten + Bonus inkl. Forschung/Shop,
// gleiche Rechnung wie im Kampf), die Kriegsstrafe fuer das Aktionsmenue und eine
// Angriffsvorschau (eigene Staerke gegen die Verteidigung der Nachbarstadt).
import type {GameState, UnitCount} from '../core/types';
import {
  UNIT_TYPES,
  WAR_EXHAUSTION_FREE_WARS,
  WAR_EXHAUSTION_MAX_PCT,
  WAR_EXHAUSTION_PENALTY_PCT,
  cityDefenseBonusPct,
  techTotal,
  totalUnits,
} from '../core/balance';
import {attackMultsFor, attackPowerAgainst, defenseMultsFor, defensePowerAgainst} from '../core/combat';
import {atWar} from '../core/diplomacy';
import {nationWarCount, warExhaustionPct} from '../core/economy';
import {formatVerhaeltnis} from './militaer';

export interface StadtVerteidigung {
  /** Kopie der Einheiten in der Stadt (nur Arten mit Bestand). */
  einheiten: UnitCount;
  anzahl: number;
  /** Bonus aus Heimvorteil, Verteidigungsstufe und Stadtstufe (Prozent). */
  basisPct: number;
  /** Bonus aus Forschung und Shop (z. B. "Mehr Verteidigung" +15 %). */
  techPct: number;
  /** Gesamtbonus in Prozent, wie er im Kampf wirkt. */
  gesamtPct: number;
  /** Gerundete Verteidigungskraft der Stadt (gleiche Rechnung wie im Gefecht). */
  staerke: number;
}

function nurPositive(units: UnitCount): UnitCount {
  const aus: UnitCount = {};
  for (const type of UNIT_TYPES) {
    const anzahl = units[type] ?? 0;
    if (anzahl > 0) aus[type] = anzahl;
  }
  return aus;
}

/** v7.6: Wie stark eine Stadt verteidigt wird: Einheiten + Verteidigungs-Bonus inkl. Technik/Shop. */
export function stadtVerteidigung(state: GameState, nationId: string, cityId: string): StadtVerteidigung | null {
  const city = state.cities[cityId];
  if (!city) return null;
  const nation = state.nations[nationId] ?? state.nations[city.ownerId];
  const technologien = nation ? nation.technologies : [];
  const basisPct = cityDefenseBonusPct(city.defense, city.level);
  const techPct = techTotal(technologien, 'defensePct');
  const einheiten = nurPositive(city.units);
  const staerke = Math.round(
    defensePowerAgainst(einheiten, {}, defenseMultsFor(technologien, city), {inCity: true}),
  );
  return {einheiten, anzahl: totalUnits(einheiten), basisPct, techPct, gesamtPct: basisPct + techPct, staerke};
}

export interface KriegsstrafeLage {
  /** Aktive Kriege der Nation. */
  kriege: number;
  /** Einkommensstrafe jetzt (Prozent). */
  jetztPct: number;
  /** Einkommensstrafe, wenn der angefragte Krieg dazukommt (Prozent). */
  nachPct: number;
  text: string;
}

/** v7.6: Klartext zur Kriegsstrafe fuer das Aktionsmenue eines Landes. */
export function kriegsstrafeLage(state: GameState, nationId: string, targetId: string | null = null): KriegsstrafeLage {
  const kriege = nationWarCount(state, nationId);
  const jetztPct = warExhaustionPct(state, nationId);
  const schonKrieg = Boolean(targetId && atWar(state, nationId, targetId));
  const kriegeNach = schonKrieg ? kriege : kriege + 1;
  const extra = Math.max(0, kriegeNach - WAR_EXHAUSTION_FREE_WARS);
  const nachPct = Math.min(WAR_EXHAUSTION_MAX_PCT, extra * WAR_EXHAUSTION_PENALTY_PCT);
  let text: string;
  if (schonKrieg) {
    if (jetztPct > 0) {
      text = `Kriegsstrafe: ${kriege} Kriege senken dein Einkommen um ${jetztPct} % (höchstens ${WAR_EXHAUSTION_MAX_PCT} %).`;
    } else {
      text = `Kriegsstrafe: Der erste Krieg ist gratis. Jeder weitere gleichzeitige Krieg senkt dein Einkommen um ${WAR_EXHAUSTION_PENALTY_PCT} % (höchstens ${WAR_EXHAUSTION_MAX_PCT} %).`;
    }
  } else if (nachPct === jetztPct) {
    text = `Kriegsstrafe: Der erste Krieg ist gratis (0 %). Jeder weitere gleichzeitige Krieg senkt dein Einkommen um ${WAR_EXHAUSTION_PENALTY_PCT} % (höchstens ${WAR_EXHAUSTION_MAX_PCT} %).`;
  } else {
    text = `Kriegsstrafe: Mit diesem Krieg ${kriegeNach} Kriege – dein Einkommen sinkt von ${jetztPct} % auf ${nachPct} % Strafe.`;
  }
  return {kriege, jetztPct, nachPct, text};
}

export interface AngriffVorschau {
  fromCityId: string;
  fromName: string;
  toCityId: string;
  toName: string;
  einheiten: UnitCount;
  anzahl: number;
  meineStaerke: number;
  gegnerStaerke: number;
  verhaeltnis: number | null;
  verhaeltnisText: string;
}

/**
 * v7.6: Beste Angriffschance auf ein Nachbarland (auch vor der Kriegserklaerung):
 * eigene Staerke gegen die Verteidigung der Nachbarstadt inkl. Verteidigungs-Bonus.
 */
export function angriffVorschau(state: GameState, nationId: string, landId: string): AngriffVorschau | null {
  const nation = state.nations[nationId];
  const owner = state.nations[landId];
  if (!nation || !nation.active || !owner || !owner.active) return null;
  let beste: AngriffVorschau | null = null;
  let besterWert = -Infinity;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== nationId) continue;
    const einheiten = nurPositive(city.units);
    const anzahl = totalUnits(einheiten);
    if (anzahl <= 0) continue;
    for (const nachbarId of city.neighbors) {
      const ziel = state.cities[nachbarId];
      if (!ziel || ziel.ownerId !== landId) continue;
      const meineStaerke = Math.round(
        attackPowerAgainst(einheiten, ziel.units, attackMultsFor(nation.technologies), {inCity: true}),
      );
      const gegnerStaerke = Math.round(
        defensePowerAgainst(ziel.units, einheiten, defenseMultsFor(owner.technologies, ziel), {inCity: true}),
      );
      const verhaeltnis = gegnerStaerke > 0 ? meineStaerke / gegnerStaerke : null;
      const wert = verhaeltnis ?? 99;
      if (wert > besterWert) {
        besterWert = wert;
        beste = {
          fromCityId: city.id,
          fromName: city.name,
          toCityId: ziel.id,
          toName: ziel.name,
          einheiten,
          anzahl,
          meineStaerke,
          gegnerStaerke,
          verhaeltnis,
          verhaeltnisText: formatVerhaeltnis(verhaeltnis),
        };
      }
    }
  }
  return beste;
}
