// Europa-Krone – deterministischer Kampf ohne Zufall.
// Eine Schlacht läuft Runde für Runde (1 Runde pro Tick). Jede Runde:
//   Schaden beim Gegner = max(1, floor(eigene Kampfkraft * COMBAT_ROUND_FACTOR))
// Die Kampfkraft kommt aus Angriff (Angreifer) bzw. Verteidigung (Verteidiger),
// dem Typ-gegen-Typ-Faktor (UNIT_EFFECTIVENESS) und in Städten aus dem Gelände-Faktor.
// Verluste werden in fester Reihenfolge (schwächste Einheit zuerst) abgezogen.
// Rest-Schaden bleibt als "Carry" erhalten, damit auch einzelne starke Einheiten fallen.

import type {CityState, NationState, UnitCount, UnitType} from './types';
import {
  AIRCRAFT_VS_INFANTRY_CITY_FACTOR,
  ARTILLERY_ALONE_DEFENSE_FACTOR,
  CASUALTY_ORDER,
  CITY_ATTACK_FACTORS,
  CITY_DEFENSE_FACTORS,
  COMBAT_MIN_DAMAGE,
  COMBAT_ROUND_FACTOR,
  UNIT_DEFS,
  UNIT_EFFECTIVENESS,
  UNIT_TYPES,
  cityDefenseBonusPct,
  emptyUnits,
  techTotal,
  totalUnits,
  unitAttackMultiplier,
} from './balance';

export type UnitMults = Record<UnitType, number>;

export interface BattleContext {
  /** true = Kampf um eine Stadt (Gelände-Faktoren fuer Angriff und Verteidigung). */
  inCity?: boolean;
}

function fillMults(value: (unit: UnitType) => number): UnitMults {
  return {
    infantry: value('infantry'),
    tank: value('tank'),
    artillery: value('artillery'),
    aircraft: value('aircraft'),
    battleship: value('battleship'),
  };
}

/** Angriffs-Multiplikatoren je Einheitentyp inkl. erforschter Technologien. */
export function attackMultsFor(technologies: readonly string[]): UnitMults {
  return fillMults((unit) => unitAttackMultiplier(technologies, unit));
}

/** Verteidigungs-Multiplikatoren je Einheitentyp: Techs + Verteidigungsstufe + Stadtstufe. */
export function defenseMultsFor(technologies: readonly string[], city: Pick<CityState, 'defense' | 'level'>): UnitMults {
  const techPct = techTotal(technologies, 'defensePct');
  const bonusPct = cityDefenseBonusPct(city.defense, city.level);
  const mult = 1 + (techPct + bonusPct) / 100;
  return fillMults(() => mult);
}

/** Kampfkraft einer Truppenmenge fuer grobe Vergleiche (Angriffswert je Einheit * Multiplikator * Anzahl). */
export function powerOf(units: UnitCount, mults: UnitMults): number {
  let power = 0;
  for (const type of UNIT_TYPES) {
    power += (units[type] ?? 0) * UNIT_DEFS[type].attack * mults[type];
  }
  return power;
}

/** Anteil je Typ in einer Truppenmenge (Summe 1, leere Menge = leer). */
function typeShares(units: UnitCount): {type: UnitType; share: number}[] {
  const total = totalUnits(units);
  if (total <= 0) return [];
  const shares: {type: UnitType; share: number}[] = [];
  for (const type of UNIT_TYPES) {
    const amount = units[type] ?? 0;
    if (amount > 0) shares.push({type, share: amount / total});
  }
  return shares;
}

/**
 * Angriffskraft gegen eine bestimmte Verteidigung:
 * Angriff * Multiplikator * Typ-Faktor gegen die Gegnerzusammensetzung * Stadt-Faktor.
 * Artillerie ist im Sturm stark, Panzer schwach; Flugzeuge schwach gegen Infanterie in Staedten.
 */
export function attackPowerAgainst(attackers: UnitCount, defenders: UnitCount, attackMults: UnitMults, context: BattleContext = {}): number {
  const enemy = typeShares(defenders);
  const infantryShare = enemy.find((entry) => entry.type === 'infantry')?.share ?? 0;
  let power = 0;
  for (const type of UNIT_TYPES) {
    const count = attackers[type] ?? 0;
    if (count <= 0) continue;
    let matchup = 1;
    if (enemy.length > 0) {
      matchup = 0;
      for (const entry of enemy) matchup += entry.share * UNIT_EFFECTIVENESS[type][entry.type];
    }
    let factor = context.inCity ? CITY_ATTACK_FACTORS[type] : 1;
    if (context.inCity && type === 'aircraft') {
      factor *= 1 - infantryShare * (1 - AIRCRAFT_VS_INFANTRY_CITY_FACTOR);
    }
    power += count * UNIT_DEFS[type].attack * attackMults[type] * factor * matchup;
  }
  return power;
}

/**
 * Verteidigungskraft gegen einen bestimmten Angreifer:
 * Verteidigung * Multiplikator * Typ-Faktor gegen die Angreiferzusammensetzung * Stadt-Faktor.
 * Infanterie verteidigt in Staedten stark, Panzer/Flugzeuge schwach; Artillerie allein schwach.
 */
export function defensePowerAgainst(defenders: UnitCount, attackers: UnitCount, defenseMults: UnitMults, context: BattleContext = {}): number {
  const enemy = typeShares(attackers);
  const aloneArtillery =
    (defenders.artillery ?? 0) > 0 &&
    (defenders.infantry ?? 0) <= 0 &&
    (defenders.tank ?? 0) <= 0 &&
    (defenders.battleship ?? 0) <= 0;
  let power = 0;
  for (const type of UNIT_TYPES) {
    const count = defenders[type] ?? 0;
    if (count <= 0) continue;
    let matchup = 1;
    if (enemy.length > 0) {
      matchup = 0;
      for (const entry of enemy) matchup += entry.share * UNIT_EFFECTIVENESS[type][entry.type];
    }
    let factor = context.inCity ? CITY_DEFENSE_FACTORS[type] : 1;
    if (context.inCity && type === 'artillery' && aloneArtillery) {
      factor *= ARTILLERY_ALONE_DEFENSE_FACTOR;
    }
    power += count * UNIT_DEFS[type].defense * defenseMults[type] * factor * matchup;
  }
  return power;
}

export interface DamageResult {
  lost: UnitCount;
  /** Schaden, der nicht mehr für eine ganze Einheit gereicht hat. */
  carry: number;
}

/**
 * Zieht Schaden von Truppen ab. Es fallen zuerst die schwächsten Einheiten
 * (Reihenfolge CASUALTY_ORDER). Rest-Schaden wird zurückgegeben.
 */
export function applyDamage(units: UnitCount, damage: number): DamageResult {
  const lost: UnitCount = emptyUnits();
  let remaining = Math.max(0, damage);
  for (const type of CASUALTY_ORDER) {
    const available = units[type] ?? 0;
    if (available <= 0) {
      continue;
    }
    const strength = UNIT_DEFS[type].strength;
    const totalStrength = available * strength;
    if (remaining >= totalStrength) {
      lost[type] = available;
      delete units[type];
      remaining -= totalStrength;
    } else {
      const killed = Math.floor(remaining / strength);
      remaining -= killed * strength;
      if (killed > 0) {
        lost[type] = killed;
        const left = available - killed;
        if (left > 0) {
          units[type] = left;
        } else {
          delete units[type];
        }
      }
      break;
    }
  }
  return {lost, carry: remaining};
}

export interface RoundResult {
  attackerPower: number;
  defenderPower: number;
  attackerLosses: UnitCount;
  defenderLosses: UnitCount;
  attackerLeft: UnitCount;
  defenderLeft: UnitCount;
  attackerCarry: number;
  defenderCarry: number;
}

/**
 * Spielt eine einzelne Kampfrunde (alte Regel: Schaden = 30 % der Kampfkraft, min. 1).
 * attackerCarry = Rest-Schaden, der noch beim Angreifer anliegt;
 * defenderCarry = Rest-Schaden, der noch beim Verteidiger anliegt.
 */
export function combatRound(
  attackerUnits: UnitCount,
  defenderUnits: UnitCount,
  attackerMults: UnitMults,
  defenderMults: UnitMults,
  attackerCarry = 0,
  defenderCarry = 0,
  context: BattleContext = {},
): RoundResult {
  const attackerPower = attackPowerAgainst(attackerUnits, defenderUnits, attackerMults, context);
  const defenderPower = defensePowerAgainst(defenderUnits, attackerUnits, defenderMults, context);

  const damageToDefender =
    attackerPower > 0 ? Math.max(COMBAT_MIN_DAMAGE, Math.floor(attackerPower * COMBAT_ROUND_FACTOR)) + defenderCarry : defenderCarry;
  const damageToAttacker =
    defenderPower > 0 ? Math.max(COMBAT_MIN_DAMAGE, Math.floor(defenderPower * COMBAT_ROUND_FACTOR)) + attackerCarry : attackerCarry;

  const defenderHit = applyDamage(defenderUnits, damageToDefender);
  const attackerHit = applyDamage(attackerUnits, damageToAttacker);

  return {
    attackerPower,
    defenderPower,
    attackerLosses: attackerHit.lost,
    defenderLosses: defenderHit.lost,
    attackerLeft: {...attackerUnits},
    defenderLeft: {...defenderUnits},
    attackerCarry: attackerHit.carry,
    defenderCarry: defenderHit.carry,
  };
}

/** Text wie "10 Infanterie, 2 Panzer" (leer = "keine Truppen"). */
export function describeUnits(units: UnitCount): string {
  const parts: string[] = [];
  for (const type of UNIT_TYPES) {
    const amount = units[type] ?? 0;
    if (amount > 0) {
      parts.push(`${amount} ${UNIT_DEFS[type].name}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'keine Truppen';
}

/** Nur fuer Anzeige/Tests: Kampfkraft inkl. Techs. */
export function attackPowerOf(units: UnitCount, nation: Pick<NationState, 'technologies'>): number {
  return powerOf(units, attackMultsFor(nation.technologies));
}
