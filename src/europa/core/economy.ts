// Europa-Krone – Wirtschaft, Bau, Forschung und Truppenbewegung.

import type {CityState, CommandResult, GameState, NationState, UnitCount, UnitType} from './types';
import {nextId, pushEvent} from './types';
import {
  BASE_INCOME,
  CITY_UPGRADE_MANPOWER_COST,
  MAX_BUILD_COUNT,
  MAX_UNITS_PER_CITY,
  MIN_TRUST_FOR_ALLIANCE,
  MANPOWER_BASE_PER_CITY,
  MANPOWER_PER_CITY_LEVEL,
  MANPOWER_POP_DIVISOR,
  POLITICAL_POWER_PER_TICK,
  TECH_BY_ID,
  UNIT_DEFS,
  UNIT_TYPES,
  WAR_EXHAUSTION_FREE_WARS,
  WAR_EXHAUSTION_MAX_PCT,
  WAR_EXHAUSTION_PENALTY_PCT,
  addUnits,
  cityIncome,
  cityUpgradeCost,
  defenseUpgradeCost,
  emptyUnits,
  normalizeUnitSelection,
  subtractUnits,
  techTotal,
  totalUnits,
  unitBuildTicks,
  unitCost,
  unitCount,
  unitMarchTicks,
} from './balance';
import {describeUnits} from './combat';
import {atWar, getRelation} from './diplomacy';
import {HAFEN_EINKOMMEN, handelsrouteErtragFuerNation, stadtIstGedaempft} from '../wirtschaft/wirtschaft';
import {
  bewegungsZusatz,
  einkommensAnpassung,
  forschungsRabatt,
  manpowerFaktor,
} from '../ereignisse/wirkung';
import {
  VERTRAUEN_REKRUTIERUNG_MIN,
  steuerErtragFaktor,
  vertrauenFaktor,
} from '../game/vertrauen';

export type ReachResult = {ok: true; ticks: number} | {ok: false; reason: string};

// --- Laufende Werte pro Tick ---

/** Anzahl aktiver Kriege einer Nation (0 = Frieden). */
export function nationWarCount(state: GameState, nationId: string): number {
  let count = 0;
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'war') {
      continue;
    }
    const other = relation.a === nationId ? relation.b : relation.b === nationId ? relation.a : null;
    if (other && state.nations[other]?.active) {
      count += 1;
    }
  }
  return count;
}

/** Einkommensstrafe in Prozent durch zu viele gleichzeitige Kriege (0 bis MAX). */
export function warExhaustionPct(state: GameState, nationId: string): number {
  const extraWars = Math.max(0, nationWarCount(state, nationId) - WAR_EXHAUSTION_FREE_WARS);
  return Math.min(WAR_EXHAUSTION_MAX_PCT, extraWars * WAR_EXHAUSTION_PENALTY_PCT);
}

/**
 * Tages-Einkommen einer einzelnen Stadt: Stufe + Hafen, mal Vertrauensfaktor (0,6 + Vertrauen/250),
 * mal Steuerfaktor, bei Eroberung halbiert.
 */
export function cityIncomeMitVertrauen(state: GameState, city: CityState): number {
  const roh = cityIncome(city.level) + (city.harbor ? HAFEN_EINKOMMEN : 0);
  const mitVertrauen = Math.floor(roh * vertrauenFaktor(city.vertrauen) * steuerErtragFaktor(city.steuer));
  return stadtIstGedaempft(state, city) ? Math.floor(mitVertrauen / 2) : mitVertrauen;
}

/** Einkommen einer Nation pro Tag (Grundwert + Städte, inkl. Techs, minus Kriegsstrafe). */
export function nationIncome(state: GameState, nationId: string, handelsBonus?: number): number {
  const nation = state.nations[nationId];
  if (!nation) {
    return 0;
  }
  let staedteSumme = 0;
  let hafenAnteil = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) {
      staedteSumme += cityIncomeMitVertrauen(state, city);
      if (city.harbor) {
        const hafenRoh = Math.floor(HAFEN_EINKOMMEN * vertrauenFaktor(city.vertrauen) * steuerErtragFaktor(city.steuer));
        hafenAnteil += stadtIstGedaempft(state, city) ? Math.floor(hafenRoh / 2) : hafenRoh;
      }
    }
  }
  // Zufallsereignisse (Duerre, Unwetter, Hungersnot) senken die Staedte-Einnahmen.
  let sum = BASE_INCOME + einkommensAnpassung(state, nationId, staedteSumme, hafenAnteil);
  if (state.wirtschaft && state.wirtschaft.routes.length > 0) {
    sum += handelsrouteErtragFuerNation(state, nationId);
  }
  const pct = techTotal(nation.technologies, 'incomePct');
  const exhaustion = warExhaustionPct(state, nationId);
  // v7.8: Laufende Handelsabkommen zahlen exakt den vereinbarten Betrag pro Tag.
  let handel = handelsBonus;
  if (handel === undefined) {
    handel = 0;
    for (const relation of Object.values(state.relations)) {
      if (relation.a !== nationId && relation.b !== nationId) continue;
      const deal = relation.tradeDeal;
      if (deal && state.tick < deal.endsTick) handel += deal.goldPerDay;
    }
  }
  return Math.floor((sum * (100 + pct) * (100 - exhaustion)) / 10000) + handel;
}

/** Mannstärke-Zuwachs einer Nation pro Tick (inkl. Techs). */
export function nationManpowerGain(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  if (!nation) {
    return 0;
  }
  let sum = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) {
      // Unter 25 Vertrauen: keine Rekrutierung in dieser Stadt.
      if (city.vertrauen < VERTRAUEN_REKRUTIERUNG_MIN) continue;
      const basis = MANPOWER_BASE_PER_CITY + MANPOWER_PER_CITY_LEVEL * city.level + Math.floor(city.population / MANPOWER_POP_DIVISOR);
      sum += Math.floor(basis * vertrauenFaktor(city.vertrauen));
    }
  }
  const pct = techTotal(nation.technologies, 'manpowerPct');
  // Grippewelle und Fluechtlingsstrom aendern den Zuwachs prozentual.
  const faktor = manpowerFaktor(state, nationId);
  return Math.floor((sum * (100 + pct) * faktor) / 10000);
}

/** Zuwachs an politischer Macht pro Tick. */
export function nationPoliticalPowerGain(nation: NationState): number {
  return POLITICAL_POWER_PER_TICK + techTotal(nation.technologies, 'politicalPowerPerTick');
}

// --- Hilfsfunktionen ---

export function countNationCities(state: GameState, nationId: string): number {
  let count = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) {
      count++;
    }
  }
  return count;
}

export function getOwnedCity(state: GameState, nationId: string, cityId: string): CityState | null {
  if (typeof cityId !== 'string') {
    return null;
  }
  const city = state.cities[cityId];
  if (!city || city.ownerId !== nationId) {
    return null;
  }
  return city;
}

/**
 * v6.9: True, wenn zwei Nachbarstaedte nur ueber See verbunden sind (Hafen-Hafen oder
 * Festschleife ueber See). Landtruppen duerfen solche Kanten nicht nutzen.
 */
export function istSeeVerbindung(state: GameState, aCityId: string, bCityId: string): boolean {
  return state.cities[aCityId]?.seaNeighbors?.includes(bCityId) === true || state.cities[bCityId]?.seaNeighbors?.includes(aCityId) === true;
}

/**
 * Kürzeste Entfernung (Anzahl Stadt-Hops) im Landwege-Graph, max. `maxHops`; -1 = nicht erreichbar.
 * v6.9: Mit `nurLand = true` bleiben Seeverbindungen gesperrt (fuer Landtruppen).
 */
export function cityDistance(state: GameState, fromCityId: string, toCityId: string, maxHops: number, nurLand = false): number {
  if (fromCityId === toCityId) {
    return 0;
  }
  const visited = new Set<string>([fromCityId]);
  let frontier: string[] = [fromCityId];
  for (let depth = 1; depth <= maxHops; depth++) {
    const next: string[] = [];
    for (const id of frontier) {
      const city = state.cities[id];
      if (!city) {
        continue;
      }
      for (const neighborId of city.neighbors) {
        if (nurLand && istSeeVerbindung(state, id, neighborId)) {
          continue;
        }
        if (neighborId === toCityId) {
          return depth;
        }
        if (!visited.has(neighborId) && state.cities[neighborId]) {
          visited.add(neighborId);
          next.push(neighborId);
        }
      }
    }
    frontier = next;
    if (frontier.length === 0) {
      break;
    }
  }
  return -1;
}

/** Fahrtzeit in Ticks für einen einzelnen Einheitentyp; Fehlertext, wenn nicht erlaubt. */
function reachTicksForUnit(state: GameState, fromCity: CityState, toCity: CityState, unit: UnitType): {ticks: number} | {reason: string} {
  const def = UNIT_DEFS[unit];
  if (def.harborToHarbor) {
    if (!fromCity.harbor || !toCity.harbor) {
      return {reason: 'Schlachtschiffe fahren nur von Hafen zu Hafen.'};
    }
    return {ticks: def.seaTicks > 0 ? def.seaTicks : 1};
  }
  // v6.9: Landtruppen nur ueber Landwege, Flugzeuge duerfen weiter ueber See-Kanten fliegen.
  const nurLand = !def.needsAirport;
  const distance = cityDistance(state, fromCity.id, toCity.id, def.maxHops, nurLand);
  if (distance < 1) {
    return {reason: `${def.name} kann ${toCity.name} nicht erreichen (zu weit oder kein Landweg).`};
  }
  if (def.needsAirport && !toCity.airport) {
    return {reason: `Flugzeuge brauchen am Ziel einen Flughafen (${toCity.name}).`};
  }
  return {ticks: distance};
}

/** Prüft, ob alle gewählten Einheiten die Zielstadt erreichen; liefert die gemeinsame Fahrtzeit. */
export function reachTicks(state: GameState, fromCity: CityState, toCity: CityState, units: UnitCount): ReachResult {
  let ticks = 0;
  for (const type of UNIT_TYPES) {
    if ((units[type] ?? 0) <= 0) {
      continue;
    }
    const reach = reachTicksForUnit(state, fromCity, toCity, type);
    if ('reason' in reach) {
      return {ok: false, reason: reach.reason};
    }
    ticks = Math.max(ticks, reach.ticks);
  }
  if (ticks <= 0) {
    return {ok: false, reason: 'Keine Truppen ausgewählt.'};
  }
  return {ok: true, ticks};
}

/**
 * Truppen kommen in einer eigenen Stadt an: Läuft dort eine Belagerung,
 * verstärken sie direkt die Verteidiger, sonst die Stadtbesatzung.
 */
export function deliverDefenders(state: GameState, city: CityState, units: UnitCount): void {
  const battle = state.battles.find((entry) => entry.cityId === city.id && entry.defenderId === city.ownerId);
  if (battle) {
    addUnits(battle.defenderUnits, units);
  } else {
    addUnits(city.units, units);
  }
}

// --- Befehle ---

/** Stadtausbau: kostet Geld und Mannstärke, erhöht Stufe um 1 (max. 10). */
export function upgradeCity(state: GameState, nationId: string, cityId: string): CommandResult {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  const city = getOwnedCity(state, nationId, cityId);
  if (!city) {
    return {ok: false, reason: 'Stadt gehört nicht dem Spieler.'};
  }
  const cost = cityUpgradeCost(city.level);
  if (cost === null) {
    return {ok: false, reason: `${city.name} ist bereits auf Maximalstufe ${city.level}.`};
  }
  if (nation.money < cost) {
    return {ok: false, reason: `Nicht genug Geld (${cost} nötig).`};
  }
  if (nation.manpower < CITY_UPGRADE_MANPOWER_COST) {
    return {ok: false, reason: `Nicht genug Mannstärke (${CITY_UPGRADE_MANPOWER_COST} nötig).`};
  }
  nation.money -= cost;
  nation.manpower -= CITY_UPGRADE_MANPOWER_COST;
  city.level += 1;
  pushEvent(state, 'build', `${nation.name} baut ${city.name} auf Stufe ${city.level} aus.`, {
    actorId: nationId,
    cityId,
  });
  return {ok: true};
}

/** Verteidigung ausbauen: kostet Geld, erhöht Verteidigung um 1 (max. 10). */
export function upgradeDefense(state: GameState, nationId: string, cityId: string): CommandResult {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  const city = getOwnedCity(state, nationId, cityId);
  if (!city) {
    return {ok: false, reason: 'Stadt gehört nicht dem Spieler.'};
  }
  const cost = defenseUpgradeCost(city.defense);
  if (cost === null) {
    return {ok: false, reason: `Verteidigung von ${city.name} ist bereits auf Maximalstufe ${city.defense}.`};
  }
  if (nation.money < cost) {
    return {ok: false, reason: `Nicht genug Geld (${cost} nötig).`};
  }
  nation.money -= cost;
  city.defense += 1;
  pushEvent(state, 'build', `${nation.name} verstärkt die Verteidigung von ${city.name} auf Stufe ${city.defense}.`, {
    actorId: nationId,
    cityId,
  });
  return {ok: true};
}

/** Einheiten bauen: kostet sofort Geld und Mannstärke, Fertigstellung nach Bauzeit. */
export function buildUnit(state: GameState, nationId: string, cityId: string, unit: UnitType, count = 1): CommandResult {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  if (!UNIT_TYPES.includes(unit)) {
    return {ok: false, reason: `Unbekannter Einheitentyp: ${String(unit)}.`};
  }
  if (!Number.isInteger(count) || count < 1 || count > MAX_BUILD_COUNT) {
    return {ok: false, reason: `Ungültige Stückzahl (1 bis ${MAX_BUILD_COUNT}).`};
  }
  const city = getOwnedCity(state, nationId, cityId);
  if (!city) {
    return {ok: false, reason: 'Stadt gehört nicht dem Spieler.'};
  }
  if (city.vertrauen < VERTRAUEN_REKRUTIERUNG_MIN) {
    return {
      ok: false,
      reason: `Zu wenig Vertrauen in ${city.name} (${city.vertrauen}). Erst ab ${VERTRAUEN_REKRUTIERUNG_MIN} kann die Stadt Truppen rekrutieren.`,
    };
  }
  const def = UNIT_DEFS[unit];
  if (def.needsHarbor && !city.harbor) {
    return {ok: false, reason: `${def.name} braucht einen Hafen (${city.name} hat keinen).`};
  }
  if (def.needsAirport && !city.airport) {
    return {ok: false, reason: `${def.name} braucht einen Flughafen (${city.name} hat keinen).`};
  }
  const cost = unitCost(nation.technologies, unit);
  const totalMoney = cost.money * count;
  const totalManpower = cost.manpower * count;
  if (nation.money < totalMoney) {
    return {ok: false, reason: `Nicht genug Geld (${totalMoney} nötig).`};
  }
  if (nation.manpower < totalManpower) {
    return {ok: false, reason: `Nicht genug Mannstärke (${totalManpower} nötig).`};
  }
  nation.money -= totalMoney;
  nation.manpower -= totalManpower;
  const ticks = unitBuildTicks(nation.technologies, unit);
  for (let index = 0; index < count; index++) {
    state.builds.push({
      id: nextId(state, 'build'),
      nationId,
      cityId,
      unit,
      ticksLeft: ticks,
      totalTicks: ticks,
    });
  }
  pushEvent(state, 'build', `${nation.name} baut ${count} ${def.name} in ${city.name} (${ticks} Ticks Bauzeit).`, {
    actorId: nationId,
    cityId,
  });
  return {ok: true};
}

/** Forschung starten: kostet Geld, dauert researchTicks, immer nur ein Projekt je Nation. */
export function startResearch(state: GameState, nationId: string, techId: string): CommandResult {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  const tech = TECH_BY_ID[techId];
  if (!tech) {
    return {ok: false, reason: `Unbekannte Technologie: ${String(techId)}.`};
  }
  if (nation.technologies.includes(techId)) {
    return {ok: false, reason: `${tech.name} ist bereits erforscht.`};
  }
  if (nation.research) {
    return {ok: false, reason: `Es läuft bereits eine Forschung (${TECH_BY_ID[nation.research.techId]?.name ?? nation.research.techId}).`};
  }
  // Technikdurchbruch: eine Technik kostet fuer einige Tage weniger.
  const rabatt = forschungsRabatt(state, nationId, techId);
  const kosten = rabatt > 0 ? Math.max(1, Math.ceil((tech.cost * (100 - rabatt)) / 100)) : tech.cost;
  if (nation.money < kosten) {
    return {ok: false, reason: `Nicht genug Geld (${kosten} nötig).`};
  }
  nation.money -= kosten;
  nation.research = {techId, ticksLeft: tech.researchTicks, totalTicks: tech.researchTicks};
  if (rabatt > 0) {
    pushEvent(state, 'research', `${nation.name} forscht ${tech.name} ${rabatt} % billiger (${kosten} Geld).`, {actorId: nationId});
  }
  const forschungsDauer = tech.researchTicks === 1 ? '1 Tag' : `${tech.researchTicks} Tage`;
  pushEvent(state, 'research', `${nation.name} startet die Forschung ${tech.name} (${forschungsDauer}).`, {
    actorId: nationId,
  });
  return {ok: true};
}

/** Einheiten in eine eigene Nachbarstadt verlegen. */
export function moveUnits(state: GameState, nationId: string, fromCityId: string, toCityId: string, units: UnitCount): CommandResult {
  return orderTroops(state, nationId, 'move', fromCityId, toCityId, units);
}

/** Einheiten auf eine Stadt einer Nation im Krieg schicken. */
export function attackCity(state: GameState, nationId: string, fromCityId: string, toCityId: string, units: UnitCount): CommandResult {
  return orderTroops(state, nationId, 'attack', fromCityId, toCityId, units);
}

function orderTroops(
  state: GameState,
  nationId: string,
  kind: 'move' | 'attack',
  fromCityId: string,
  toCityId: string,
  rawUnits: UnitCount,
): CommandResult {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  const selection = normalizeUnitSelection(rawUnits);
  if (!selection.ok) {
    return {ok: false, reason: selection.reason};
  }
  const units = selection.units;
  const fromCity = getOwnedCity(state, nationId, fromCityId);
  if (!fromCity) {
    return {ok: false, reason: 'Ausgangsstadt gehört nicht dem Spieler.'};
  }
  const toCity = state.cities[toCityId];
  if (!toCity) {
    return {ok: false, reason: 'Zielstadt existiert nicht.'};
  }
  if (toCity.id === fromCity.id) {
    return {ok: false, reason: 'Ziel ist die Ausgangsstadt.'};
  }
  let defenderNation: NationState | null = null;
  if (kind === 'move') {
    if (toCity.ownerId !== nationId) {
      return {ok: false, reason: 'Zielstadt gehört nicht dem Spieler.'};
    }
  } else {
    if (toCity.ownerId === nationId) {
      return {ok: false, reason: 'Eigene Städte können nicht angegriffen werden.'};
    }
    if (!atWar(state, nationId, toCity.ownerId)) {
      const owner = state.nations[toCity.ownerId];
      return {ok: false, reason: `Kein Krieg mit ${owner ? owner.name : toCity.ownerId}. Zuerst Krieg erklären.`};
    }
    defenderNation = state.nations[toCity.ownerId] ?? null;
  }
  for (const type of UNIT_TYPES) {
    const wanted = units[type] ?? 0;
    if (wanted > unitCount(fromCity.units, type)) {
      return {ok: false, reason: `Nicht genug ${UNIT_DEFS[type].name} in ${fromCity.name}.`};
    }
  }
  const reach = reachTicks(state, fromCity, toCity, units);
  if (!reach.ok) {
    return reach;
  }
  if (kind === 'attack') {
    const existing = state.battles.find((battle) => battle.cityId === toCity.id);
    if (existing && existing.attackerId !== nationId) {
      const other = state.nations[existing.attackerId];
      return {ok: false, reason: `${toCity.name} wird bereits von ${other ? other.name : existing.attackerId} belagert.`};
    }
    if (existing) {
      // Verstärkung für eine laufende eigene Belagerung.
      subtractUnits(fromCity.units, units);
      addUnits(existing.attackerUnits, units);
      pushEvent(state, 'movement', `${nation.name} schickt ${describeUnits(units)} zur Verstärkung nach ${toCity.name}.`, {
        actorId: nationId,
        targetId: toCity.ownerId,
        cityId: toCity.id,
      });
      return {ok: true};
    }
  }
  subtractUnits(fromCity.units, units);
  // v5.16: Marsch-Tech verkuerzt die Fahrtzeit; Wintersturm: Zuege und Angriffe dauern einen Tag laenger.
  const fahrtTicks = unitMarchTicks(nation.technologies, reach.ticks) + bewegungsZusatz(state, nationId);
  state.missions.push({
    id: nextId(state, 'mission'),
    nationId,
    kind,
    fromCityId: fromCity.id,
    toCityId: toCity.id,
    units: {...units},
    ticksLeft: fahrtTicks,
    totalTicks: fahrtTicks,
  });
  if (kind === 'move') {
    pushEvent(state, 'movement', `${nation.name} verlegt ${describeUnits(units)} von ${fromCity.name} nach ${toCity.name}.`, {
      actorId: nationId,
      cityId: toCity.id,
    });
  } else {
    pushEvent(
      state,
      'movement',
      `${nation.name} greift ${toCity.name} (${defenderNation ? defenderNation.name : toCity.ownerId}) mit ${describeUnits(units)} an.`,
      {actorId: nationId, targetId: toCity.ownerId, cityId: toCity.id},
    );
  }
  return {ok: true};
}

/** Wird für den KI-/Testbetrieb gebraucht: kann diese Nation gerade ein Bündnis anbieten? */
export function allianceTrustOk(state: GameState, a: string, b: string): boolean {
  return getRelation(state, a, b).trust >= MIN_TRUST_FOR_ALLIANCE;
}

/** Leere Truppenmenge als frische Kopie (für Aufrufer). */
export function noUnits(): UnitCount {
  return emptyUnits();
}

/** Gesamtzahl der Einheiten in einer Stadt (für Anzeige/Tests). */
export function cityUnitTotal(city: CityState): number {
  return totalUnits(city.units);
}

/** Prüft, ob eine Stadt sicher Einheiten lagern kann (Obergrenze je Typ). */
export function canStoreUnits(units: UnitCount): boolean {
  return UNIT_TYPES.every((type) => (units[type] ?? 0) <= MAX_UNITS_PER_CITY);
}
