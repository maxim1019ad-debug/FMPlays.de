// Europa-Krone v5.16: Truppen auf der Karte spawnen (eigenes Land oder Buendnispartner).
// Reine Logik ohne DOM: Pruefung, Start, Tick-Fortschritt und Anzeige.
import type {CommandResult, GameState, SpawnOrder, UnitType} from '../core/types';
import {MAX_BUILD_COUNT, UNIT_DEFS, UNIT_TYPES, unitBuildTicks, unitCost, unitMarchTicks} from '../core/balance';
import {nextId, pushEvent} from '../core/types';
import {areAllied} from '../core/diplomacy';
import {deliverDefenders} from '../core/economy';
import {VERTRAUEN_REKRUTIERUNG_MIN} from './vertrauen';

export type EinsatzZielArt = 'eigen' | 'verbuendet' | 'fremd';

export interface MilitaerEinsatzAnzeige {
  id: string;
  cityId: string;
  cityName: string;
  unit: UnitType;
  name: string;
  ticksLeft: number;
  totalTicks: number;
  prozent: number;
  zielArt: 'eigen' | 'verbuendet';
  zielLand: string;
}

export type EinsatzPruefung =
  | {ok: true; ticks: number; money: number; manpower: number; zielArt: 'eigen' | 'verbuendet'}
  | {ok: false; reason: string};

/** Art des Feldes fuer diese Nation: eigen, Buendnispartner oder gesperrt. */
export function einsatzZielArt(state: GameState, nationId: string, cityId: string): EinsatzZielArt | null {
  const city = state.cities[cityId];
  if (!city) return null;
  if (city.ownerId === nationId) return 'eigen';
  if (areAllied(state, nationId, city.ownerId)) return 'verbuendet';
  return 'fremd';
}

/** Wartezeit in Ticks bis die Truppe auf dem Feld steht (Bauzeit, verkuerzt durch Marsch-Tech). */
export function einsatzTicks(state: GameState, nationId: string, unit: UnitType): number {
  const nation = state.nations[nationId];
  const techs = nation ? nation.technologies : [];
  return unitMarchTicks(techs, unitBuildTicks(techs, unit));
}

/** Prueft, ob eine Truppe jetzt auf diesem Feld eingesetzt werden darf (gleiche Regeln wie einsatzStarten). */
export function einsatzPruefung(
  state: GameState,
  nationId: string,
  cityId: string,
  unit: UnitType,
  count = 1,
): EinsatzPruefung {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return {ok: false, reason: 'Nation ist nicht aktiv.'};
  if (!UNIT_TYPES.includes(unit)) return {ok: false, reason: `Unbekannter Einheitentyp: ${String(unit)}.`};
  if (!Number.isInteger(count) || count < 1 || count > MAX_BUILD_COUNT) {
    return {ok: false, reason: `Ungültige Stückzahl (1 bis ${MAX_BUILD_COUNT}).`};
  }
  const city = state.cities[cityId];
  if (!city) return {ok: false, reason: 'Feld gibt es nicht.'};
  const art = einsatzZielArt(state, nationId, cityId);
  if (art === null || art === 'fremd') {
    return {ok: false, reason: `${city.name}: Truppen können nur auf eigenem Land oder bei Bündnispartnern eingesetzt werden.`};
  }
  const owner = state.nations[city.ownerId];
  if (!owner || !owner.active) return {ok: false, reason: `Das Land von ${city.name} ist nicht aktiv.`};
  if (art === 'eigen' && city.vertrauen < VERTRAUEN_REKRUTIERUNG_MIN) {
    return {
      ok: false,
      reason: `Zu wenig Vertrauen in ${city.name} (${city.vertrauen}). Erst ab ${VERTRAUEN_REKRUTIERUNG_MIN} werden Truppen aufgestellt.`,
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
  if (nation.money < totalMoney) return {ok: false, reason: `Nicht genug Geld (${totalMoney} nötig).`};
  if (nation.manpower < totalManpower) return {ok: false, reason: `Nicht genug Mannstärke (${totalManpower} nötig).`};
  return {
    ok: true,
    ticks: einsatzTicks(state, nationId, unit),
    money: totalMoney,
    manpower: totalManpower,
    zielArt: art,
  };
}

/** Startet einen Einsatz: kostet Geld und Mannstaerke, die Truppe entsteht nach der Wartezeit. */
export function einsatzStarten(
  state: GameState,
  nationId: string,
  cityId: string,
  unit: UnitType,
  count = 1,
): CommandResult {
  const pruefung = einsatzPruefung(state, nationId, cityId, unit, count);
  if (!pruefung.ok) return {ok: false, reason: pruefung.reason};
  const nation = state.nations[nationId];
  const city = state.cities[cityId];
  nation.money -= pruefung.money;
  nation.manpower -= pruefung.manpower;
  if (!Array.isArray(state.spawns)) state.spawns = [];
  for (let index = 0; index < count; index += 1) {
    const order: SpawnOrder = {
      id: nextId(state, 'spawn'),
      nationId,
      cityId,
      unit,
      ticksLeft: pruefung.ticks,
      totalTicks: pruefung.ticks,
    };
    state.spawns.push(order);
  }
  pushEvent(
    state,
    'build',
    `${nation.name} entsendet ${count} ${UNIT_DEFS[unit].name} nach ${city.name} (fertig in ${pruefung.ticks} ${pruefung.ticks === 1 ? 'Tag' : 'Tagen'}).`,
    {actorId: nationId, cityId},
  );
  return {ok: true};
}

/** Ein Tick fuer alle laufenden Einsaetze: Wartezeit runter, danach steht die Truppe auf dem Feld. */
export function stepEinsaetze(state: GameState): void {
  const offen = state.spawns ?? [];
  if (offen.length === 0) {
    state.spawns = [];
    return;
  }
  const rest: SpawnOrder[] = [];
  for (const order of offen) {
    const nation = state.nations[order.nationId];
    const city = state.cities[order.cityId];
    const art = city && nation ? einsatzZielArt(state, order.nationId, city.id) : null;
    if (!nation || !nation.active || !city || (art !== 'eigen' && art !== 'verbuendet')) {
      pushEvent(state, 'cancelled', `Einsatz in ${city ? city.name : order.cityId} wurde abgebrochen.`, {
        actorId: order.nationId,
        cityId: order.cityId,
      });
      continue;
    }
    order.ticksLeft -= 1;
    if (order.ticksLeft > 0) {
      rest.push(order);
      continue;
    }
    deliverDefenders(state, city, {[order.unit]: 1});
    pushEvent(state, 'build', `${nation.name}: 1 ${UNIT_DEFS[order.unit].name} erreicht ${city.name}.`, {
      actorId: order.nationId,
      cityId: city.id,
    });
  }
  state.spawns = rest;
}

/** Laufende Einsaetze einer Nation mit Restzeit und Fortschritt fuer das Militaer-Panel. */
export function einsatzLage(state: GameState, nationId: string): MilitaerEinsatzAnzeige[] {
  const result: MilitaerEinsatzAnzeige[] = [];
  for (const order of state.spawns ?? []) {
    if (order.nationId !== nationId) continue;
    const city = state.cities[order.cityId];
    if (!city) continue;
    const art = einsatzZielArt(state, nationId, city.id);
    if (art !== 'eigen' && art !== 'verbuendet') continue;
    const total = Math.max(1, order.totalTicks);
    const left = Math.max(0, order.ticksLeft);
    result.push({
      id: order.id,
      cityId: city.id,
      cityName: city.name,
      unit: order.unit,
      name: UNIT_DEFS[order.unit].name,
      ticksLeft: left,
      totalTicks: total,
      prozent: Math.max(0, Math.min(100, Math.round(((total - left) / total) * 100))),
      zielArt: art,
      zielLand: state.nations[city.ownerId]?.name ?? city.ownerId,
    });
  }
  return result;
}
