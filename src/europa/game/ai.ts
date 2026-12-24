// Einfacher Regel-Bot fuer die KI-Laender: baut Einheiten, baut Staedte aus und
// greift gelegentlich Nachbarstaedte an. Deterministisch (kein Zufall), wenige Millisekunden je Tick.
import type {CityState, Command, GameState, NationState, UnitCount, UnitType} from '../core/types';
import {
  CITY_UPGRADE_MANPOWER_COST,
  COMBAT_MIN_DAMAGE,
  PP_COST_DECLARE_WAR,
  UNIT_DEFS,
  cityUpgradeCost,
  defenseUpgradeCost,
  cityDefenseBonusPct,
  totalUnits,
  unitCost,
} from '../core/balance';
import {attackPowerOf} from '../core/combat';
import {relationKey} from '../core/diplomacy';
import {applyCommand} from '../core/state';
import {VERTRAUEN_REKRUTIERUNG_MIN} from './vertrauen';
import {enthaeltLandeinheiten, landwegFrei} from './autoAngriff';

/** Geld, das die KI als Reserve fuer Ausbauten zurueckhaelt. */
export const AI_MONEY_RESERVE = 120;
/** Ab diesem Tick darf die KI den ersten Krieg erklaeren (45 Sekunden Schonzeit). */
export const AI_FIRST_WAR_TICK = 45;
/** Hoechstens so viele gleichzeitige Bauauftraege je KI-Nation. */
export const AI_MAX_ACTIVE_BUILDS = 4;
/** So viel staerker als der Verteidiger muss die KI sein, bevor sie angreift. */
export const AI_ATTACK_RATIO = 2.2;

function ownedCities(state: GameState, nationId: string): CityState[] {
  return Object.values(state.cities)
    .filter((city) => city.ownerId === nationId)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function run(state: GameState, nation: NationState, command: Command): boolean {
  return applyCommand(state, nation.playerId, command).ok;
}

/** Schaetzt die Kampfkraft einer Stadt ein (Angriff ohne Multiplikatoren). */
function defensePower(state: GameState, city: CityState): number {
  const owner = state.nations[city.ownerId];
  const techs = owner ? owner.technologies : [];
  const bonusPct = cityDefenseBonusPct(city.defense, city.level);
  const mult = 1 + bonusPct / 100;
  return attackPowerOf(city.units, {technologies: techs}) * mult;
}

/** Wirtschaft: Stadtausbau, Verteidigung und Einheitenbau. */
function aiEconomy(state: GameState, nation: NationState): void {
  const cities = ownedCities(state, nation.id);
  if (cities.length === 0) return;

  // Stadtausbau: die niedrigste Stufe zuerst.
  const lowest = cities.slice().sort((a, b) => a.level - b.level || b.population - a.population)[0];
  const upgradeCost = cityUpgradeCost(lowest.level);
  if (
    upgradeCost !== null &&
    nation.money >= upgradeCost + AI_MONEY_RESERVE &&
    nation.manpower >= CITY_UPGRADE_MANPOWER_COST + 400
  ) {
    run(state, nation, {type: 'upgradeCity', cityId: lowest.id});
  }

  // Verteidigung: alle drei Tage eine Stadt mit niedriger Verteidigung.
  if (state.tick % 3 === 0) {
    const weakest = cities.slice().sort((a, b) => a.defense - b.defense || b.population - a.population)[0];
    const defCost = defenseUpgradeCost(weakest.defense);
    if (defCost !== null && nation.money >= defCost + AI_MONEY_RESERVE + 60) {
      run(state, nation, {type: 'upgradeDefense', cityId: weakest.id});
    }
  }

  // Einheitenbau: bevorzugt in der Hauptstadt (falls noch eigener Besitz).
  // Nur jeden zweiten Tag, damit die KI nicht zu schnell zu stark wird.
  const seed = hashString(nation.id);
  if ((state.tick + seed) % 2 !== 0) return;
  const activeBuilds = state.builds.filter((order) => order.nationId === nation.id).length;
  if (activeBuilds >= AI_MAX_ACTIVE_BUILDS) return;
  // In Staedten unter 25 Vertrauen wird nicht rekrutiert.
  const baustaedte = cities.filter((city) => city.vertrauen >= VERTRAUEN_REKRUTIERUNG_MIN);
  if (baustaedte.length === 0) return;
  const buildCity = baustaedte.find((city) => city.id === nation.capitalCityId) ?? baustaedte[0];
  const wantsTank = (state.tick + seed) % 8 === 0;
  const money = nation.money - AI_MONEY_RESERVE;

  const choices: UnitType[] = wantsTank ? ['tank', 'artillery', 'infantry'] : ['infantry'];
  for (const unit of choices) {
    const cost = unitCost(nation.technologies, unit);
    const def = UNIT_DEFS[unit];
    if (def.needsHarbor && !buildCity.harbor) continue;
    if (def.needsAirport && !buildCity.airport) continue;
    if (money >= cost.money && nation.manpower >= cost.manpower) {
      if (run(state, nation, {type: 'buildUnit', cityId: buildCity.id, unit, count: 1})) {
        return;
      }
    }
  }
}

interface AttackCandidate {
  from: CityState;
  to: CityState;
  units: UnitCount;
  myPower: number;
  theirPower: number;
  score: number;
}

/** Militaer: passende Nachbarstadt angreifen, bei Bedarf vorher Krieg erklaeren. */
function aiMilitary(state: GameState, nation: NationState): void {
  const cities = ownedCities(state, nation.id);
  const candidates: AttackCandidate[] = [];

  for (const from of cities) {
    if (totalUnits(from.units) === 0) continue;
    const myPower = attackPowerOf(from.units, nation);
    if (myPower <= 0) continue;
    for (const neighborId of from.neighbors) {
      const to = state.cities[neighborId];
      if (!to || to.ownerId === nation.id) continue;
      const owner = state.nations[to.ownerId];
      if (!owner || !owner.active) continue;
      // v6.9/v6.5: Landtruppen nur ueber Landwege schicken; ohne Landweg anderes Ziel suchen.
      if (enthaeltLandeinheiten(from.units) && !landwegFrei(from.id, to.id)) continue;
      const theirPower = defensePower(state, to);
      // Klare Uebermacht noetig, damit die KI nicht sinnlos Truppen verheizt.
      if (myPower < theirPower * AI_ATTACK_RATIO + COMBAT_MIN_DAMAGE * 10 + 30) continue;
      candidates.push({from, to, units: {...from.units}, myPower, theirPower, score: myPower - theirPower});
    }
  }
  if (candidates.length === 0) return;
  candidates.sort((a, b) => b.score - a.score);

  const atWarTarget = candidates.find((c) => relationStatus(state, nation.id, c.to.ownerId) === 'war');
  if (atWarTarget) {
    // Nicht jeden Tag angreifen, damit die KI Zeit zum Sammeln hat.
    if (state.tick % 2 === 0) {
      run(state, nation, {
        type: 'attackCity',
        fromCityId: atWarTarget.from.id,
        toCityId: atWarTarget.to.id,
        units: atWarTarget.units,
      });
    }
    return;
  }

  // Kein laufender Krieg: gelegentlich einem Nachbarn den Krieg erklaeren.
  if (state.tick < AI_FIRST_WAR_TICK) return;
  const seed = hashString(nation.id);
  if ((state.tick + seed) % 25 !== 0) return;
  if (nation.politicalPower < PP_COST_DECLARE_WAR + 10) return;

  for (const candidate of candidates) {
    const relation = state.relations[relationKey(nation.id, candidate.to.ownerId)];
    if (!relation || relation.status !== 'peace') continue;
    if (relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick) continue;
    if (avoidTarget(state, nation.id, candidate.to.ownerId)) continue;
    if (run(state, nation, {type: 'declareWar', targetNationId: candidate.to.ownerId})) {
      run(state, nation, {
        type: 'attackCity',
        fromCityId: candidate.from.id,
        toCityId: candidate.to.id,
        units: candidate.units,
      });
      return;
    }
  }
}

/** Nicht gegen Nationen in den Krieg ziehen, die selbst schon mit vielen Kriegen beschaeftigt sind. */
function avoidTarget(state: GameState, nationId: string, targetId: string): boolean {
  let wars = 0;
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'war') continue;
    if (relation.a === targetId || relation.b === targetId) wars += 1;
  }
  if (wars >= 2) return true;
  const me = state.nations[nationId];
  return !me || !me.active;
}

function relationStatus(state: GameState, a: string, b: string): string {
  return state.relations[relationKey(a, b)]?.status ?? 'peace';
}

/** Kleiner stabiler Hash fuer deterministische Zeitplaene je Nation. */
export function hashString(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) % 1000003;
  }
  return hash;
}

/** Ein KI-Zug: alle KI-Nationen (ohne die des Spielers) bauen und kaempfen einmal. */
export function runAiTurn(state: GameState, humanNationId: string): void {
  if (state.winnerId) return;
  const ids = Object.keys(state.nations).sort();
  for (const id of ids) {
    if (id === humanNationId) continue;
    const nation = state.nations[id];
    if (!nation || !nation.active) continue;
    aiEconomy(state, nation);
    aiMilitary(state, nation);
  }
}
