// Europa-Krone v5.16/v6.9: Auto-Angriff je Trupp oder Gruppe.
// Regel-KI ohne Netz: schickt Angriffe gesammelt mit klarer Uebermacht, waehlt nahe und
// guenstige Ziele, haelt eine Verteidigungsreserve in der Stadt, schiebt nach einem
// gewonnenen Angriff automatisch den naechsten nach und beachtet die Landwege (v6.5):
// Landeinheiten marschieren nur ueber Land, nie ueber See.
import type {AutoAngriffAuftrag, CityState, CommandResult, GameState, UnitCount, UnitType} from '../core/types';
import {UNIT_DEFS, UNIT_TYPES, normalizeUnitSelection, totalUnits} from '../core/balance';
import {attackMultsFor, attackPowerAgainst, defenseMultsFor, defensePowerAgainst, describeUnits} from '../core/combat';
import {nextId, pushEvent} from '../core/types';
import {attackCity} from '../core/economy';
import {truppenZielPruefen, truppenZiele} from '../actions/truppen';

/** So viel staerker muss der Trupp sein, bevor die Regel-KI angreift. */
export const AUTO_ANGRIFF_MIN_VERHAELTNIS = 1.3;
export const AUTO_ANGRIFF_NAME_MAX = 40;
/** So viel Prozent der Stadtbesatzung bleiben als Verteidigung in der Stadt (abgerundet). */
export const AUTO_ANGRIFF_GARNISON_PCT = 15;

/** Prueft einen Landweg zwischen zwei Staedten (v6.5). null/undefined = unbekannt. */
export type LandwegPruefer = (vonCityId: string, nachCityId: string) => boolean | null | undefined;
let landwegPruefer: LandwegPruefer | null = null;

/** Setzt den Landweg-Pruefer (in der Laufwelt: Landweg-Netz aus v6.5); null = Standard (erlaubt). */
export function setzeLandwegPruefer(pruefer: LandwegPruefer | null): void {
  landwegPruefer = pruefer;
}

/**
 * true, wenn Landeinheiten zwischen den Staedten ueber Landwege fahren duerfen.
 * Unbekannt (z. B. Laufwelt noch nicht bereit oder Test ohne Karte) zaehlt als erlaubt,
 * wie in der Oberflaeche seit v6.5.
 */
export function landwegFrei(vonCityId: string, nachCityId: string): boolean {
  if (!landwegPruefer) return true;
  return landwegPruefer(vonCityId, nachCityId) !== false;
}

/** Landeinheit = braucht weder Hafen noch Flughafen (Infanterie, Panzer, Artillerie). */
export function istLandeinheit(unit: UnitType): boolean {
  const def = UNIT_DEFS[unit];
  return !def.harborToHarbor && !def.needsAirport;
}

/** true, wenn die Truppen Auswahl mindestens eine Landeinheit enthaelt. */
export function enthaeltLandeinheiten(units: UnitCount): boolean {
  for (const type of UNIT_TYPES) {
    if ((units[type] ?? 0) > 0 && istLandeinheit(type)) return true;
  }
  return false;
}

export interface AutoAngriffZiel {
  fromCityId: string;
  toCityId: string;
  toName: string;
  meineStaerke: number;
  gegnerStaerke: number;
  verhaeltnis: number | null;
  verhaeltnisText: string;
  ticks: number;
  units: UnitCount;
}

export interface AutoAngriffAnzeige {
  id: string;
  cityId: string;
  cityName: string;
  name: string;
  units: UnitCount;
  anzahl: number;
  /** Bestes Ziel fuer den naechsten Angriff (null = gerade keins). */
  ziel: AutoAngriffZiel | null;
  grund: string | null;
}

function formatVerhaeltnis(wert: number | null): string {
  if (wert === null || !Number.isFinite(wert)) return '—';
  return `${wert.toFixed(1).replace('.', ',')}x`;
}

/** Einheiten eines Auftrags, die gerade in der Stadt stehen ("Trupp" = alle Truppen der Stadt). */
function auftragsEinheiten(order: AutoAngriffAuftrag, city: CityState): UnitCount {
  const result: UnitCount = {};
  for (const type of UNIT_TYPES) {
    const vorhanden = city.units[type] ?? 0;
    const anzahl = order.name === 'Trupp' ? vorhanden : Math.min(order.units[type] ?? 0, vorhanden);
    if (anzahl > 0) result[type] = anzahl;
  }
  return result;
}

/**
 * Buendelt alle aktiven Auftraege einer Stadt zu einer Streitmacht: Gruppen und Trupp
 * schlagen zusammen mit demselben Ziel zu, nicht jeder Trupp einzeln. Eine kleine
 * Verteidigungsreserve bleibt in der Stadt, damit nach einem Sieg nachgeschoben werden kann.
 */
function angriffsTruppe(city: CityState, orders: readonly AutoAngriffAuftrag[]): UnitCount {
  const wunsch: UnitCount = {};
  for (const order of orders) {
    const einheiten = auftragsEinheiten(order, city);
    for (const type of UNIT_TYPES) {
      const anzahl = einheiten[type] ?? 0;
      if (anzahl > 0) wunsch[type] = (wunsch[type] ?? 0) + anzahl;
    }
  }
  const result: UnitCount = {};
  for (const type of UNIT_TYPES) {
    const vorhanden = city.units[type] ?? 0;
    if (vorhanden <= 0) continue;
    // Mindestens eine Einheit bleibt als Besatzung in der Stadt, nie die letzte.
    const reserve = vorhanden >= 2 ? Math.max(1, Math.floor((vorhanden * AUTO_ANGRIFF_GARNISON_PCT) / 100)) : vorhanden;
    const verfuegbar = Math.max(0, vorhanden - reserve);
    const anzahl = Math.min(wunsch[type] ?? 0, verfuegbar);
    if (anzahl > 0) result[type] = anzahl;
  }
  return result;
}

/**
 * Bestes Ziel fuer alle Auftraege einer Stadt suchen (ohne den Spielstand zu aendern).
 * Die Streitmacht ist gebuendelt; Landeinheiten brauchen einen Landweg (v6.5).
 */
function besterAutoAngriff(
  state: GameState,
  nationId: string,
  city: CityState,
  orders: readonly AutoAngriffAuftrag[],
): {ziel: AutoAngriffZiel | null; grund: string} {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return {ziel: null, grund: 'Nation ist nicht aktiv.'};
  if (city.ownerId !== nationId) return {ziel: null, grund: 'Stadt ist nicht mehr in eigener Hand.'};
  // Eigene Stadt wird belagert: Truppen bleiben zur Verteidigung.
  if (state.battles.some((battle) => battle.cityId === city.id && battle.defenderId === city.ownerId)) {
    return {ziel: null, grund: 'Stadt wird belagert – Truppen bleiben zur Verteidigung.'};
  }
  if (state.missions.some((mission) => mission.nationId === nationId && mission.fromCityId === city.id && mission.kind === 'attack')) {
    return {ziel: null, grund: 'Trupp ist schon unterwegs.'};
  }
  const verfuegbar = angriffsTruppe(city, orders);
  if (totalUnits(verfuegbar) <= 0) return {ziel: null, grund: 'Keine Truppen des Trupps in der Stadt.'};

  const kandidaten = truppenZiele(state, nationId, city.id).filter((ziel) => ziel.art === 'attack' && ziel.erreichbar);
  if (kandidaten.length === 0) return {ziel: null, grund: 'Kein erreichbares Angriffsziel in der Nähe.'};

  let bester: {ziel: AutoAngriffZiel; score: number} | null = null;
  let landBlockiert = 0;
  for (const kandidat of kandidaten) {
    const toCity = state.cities[kandidat.toCityId];
    if (!toCity) continue;
    const owner = state.nations[toCity.ownerId];
    if (!owner || !owner.active) continue;
    // v6.5: Landeinheiten nur ueber Landwege schicken; ohne Landweg wird das Ziel uebersprungen.
    const wegFrei = landwegFrei(city.id, toCity.id);
    const auswahl: UnitCount = {};
    let landAbgelehnt = false;
    for (const type of UNIT_TYPES) {
      const anzahl = verfuegbar[type] ?? 0;
      if (anzahl <= 0) continue;
      if (istLandeinheit(type) && !wegFrei) {
        landAbgelehnt = true;
        continue;
      }
      if (truppenZielPruefen(state, nationId, city.id, toCity.id, {[type]: anzahl}).ok) auswahl[type] = anzahl;
    }
    if (totalUnits(auswahl) <= 0) {
      if (landAbgelehnt) landBlockiert += 1;
      continue;
    }
    const pruefung = truppenZielPruefen(state, nationId, city.id, toCity.id, auswahl);
    if (!pruefung.ok || pruefung.art !== 'attack') continue;
    const belagerung = state.battles.find((battle) => battle.cityId === toCity.id && battle.defenderId === toCity.ownerId);
    const verteidiger = belagerung ? belagerung.defenderUnits : toCity.units;
    const meineStaerke = Math.round(
      attackPowerAgainst(auswahl, verteidiger, attackMultsFor(nation.technologies), {inCity: true}),
    );
    const gegnerStaerke = Math.round(
      defensePowerAgainst(verteidiger, auswahl, defenseMultsFor(owner.technologies, toCity), {inCity: true}),
    );
    if (meineStaerke <= 0) continue;
    const verhaeltnis = gegnerStaerke > 0 ? meineStaerke / gegnerStaerke : null;
    // Nicht sinnlos in Uebermacht laufen: klare Uebermacht noetig (wehrlose Stadt ist immer ein Ziel).
    if (verhaeltnis !== null && verhaeltnis < AUTO_ANGRIFF_MIN_VERHAELTNIS) continue;
    const effektiv = verhaeltnis === null ? 10 : verhaeltnis;
    const ticks = Math.max(1, pruefung.ticks ?? 1);
    // Naehe zaehlt: weit entfernte Ziele brauchen deutlich mehr Uebermacht fuer denselben Vorrang.
    const score = effektiv / (1 + 0.5 * ticks);
    const eintrag: AutoAngriffZiel = {
      fromCityId: city.id,
      toCityId: toCity.id,
      toName: toCity.name,
      meineStaerke,
      gegnerStaerke,
      verhaeltnis,
      verhaeltnisText: formatVerhaeltnis(verhaeltnis),
      ticks,
      units: auswahl,
    };
    if (
      !bester ||
      score > bester.score + 1e-9 ||
      (Math.abs(score - bester.score) <= 1e-9 &&
        (eintrag.toName.localeCompare(bester.ziel.toName, 'de') < 0 ||
          (eintrag.toName === bester.ziel.toName && eintrag.toCityId < bester.ziel.toCityId)))
    ) {
      bester = {ziel: eintrag, score};
    }
  }
  if (!bester) {
    if (landBlockiert > 0 && landBlockiert === kandidaten.length) {
      return {ziel: null, grund: 'Kein erreichbares Ziel über Land – Landeinheiten umgehen das Meer.'};
    }
    return {ziel: null, grund: `Kein günstiges Ziel (mindestens ${AUTO_ANGRIFF_MIN_VERHAELTNIS.toFixed(1).replace('.', ',')}-fache Stärke nötig).`};
  }
  return {ziel: bester.ziel, grund: ''};
}

/** Schaltet den Auto-Angriff fuer einen Trupp oder eine Gruppe an oder aus. */
export function setzeAutoAngriff(
  state: GameState,
  nationId: string,
  cityId: string,
  roherName: string,
  rawUnits: UnitCount,
  an: boolean,
): CommandResult {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return {ok: false, reason: 'Nation ist nicht aktiv.'};
  const city = state.cities[cityId];
  if (!city || city.ownerId !== nationId) return {ok: false, reason: 'Stadt gehört nicht dem Spieler.'};
  const name = (typeof roherName === 'string' ? roherName.trim() : '').slice(0, AUTO_ANGRIFF_NAME_MAX) || 'Trupp';
  if (!Array.isArray(state.autoAngriffe)) state.autoAngriffe = [];
  const index = state.autoAngriffe.findIndex(
    (auftrag) => auftrag.nationId === nationId && auftrag.cityId === cityId && auftrag.name === name,
  );
  if (!an) {
    if (index < 0) return {ok: true};
    state.autoAngriffe.splice(index, 1);
    pushEvent(state, 'info', `${nation.name}: Auto-Angriff für ${name} in ${city.name} aus.`, {actorId: nationId});
    return {ok: true};
  }
  const selection = normalizeUnitSelection(rawUnits);
  if (!selection.ok) return {ok: false, reason: selection.reason};
  if (totalUnits(city.units) <= 0) return {ok: false, reason: `Keine Truppen in ${city.name}.`};
  if (index >= 0) {
    state.autoAngriffe[index].units = selection.units;
  } else {
    state.autoAngriffe.push({
      id: nextId(state, 'auto'),
      nationId,
      cityId,
      name,
      units: selection.units,
    });
  }
  pushEvent(state, 'info', `${nation.name}: Auto-Angriff für ${name} in ${city.name} an.`, {actorId: nationId});
  return {ok: true};
}

/**
 * Ein Tick Auto-Angriff: alle Schalter einer Stadt wirken als eine Gruppe. Fuer jede Stadt
 * mit Auftraegen wird ein Ziel gewaehlt und die gebuendelte Streitmacht geschlossen
 * losgeschickt. Nach einem gewonnenen Angriff prueft der naechste Tick erneut und schiebt
 * den naechsten Angriff aus derselben Stadt nach, solange Truppen und ein Ziel da sind.
 */
export function stepAutoAngriff(state: GameState): void {
  const auftraege = state.autoAngriffe ?? [];
  if (auftraege.length === 0) return;
  // Stadt verloren oder Land ausgeschieden: Auftrag sauber entfernen.
  state.autoAngriffe = auftraege.filter((order) => {
    const nation = state.nations[order.nationId];
    const stadt = state.cities[order.cityId];
    return Boolean(nation && nation.active && stadt && stadt.ownerId === nation.id);
  });
  // Nach Nation und Stadt buendeln (alle Trupp-/Gruppen-Schalter einer Stadt ziehen mit).
  const stadtAuftraege = new Map<string, AutoAngriffAuftrag[]>();
  for (const order of state.autoAngriffe) {
    const key = `${order.nationId}|${order.cityId}`;
    const liste = stadtAuftraege.get(key) ?? [];
    liste.push(order);
    stadtAuftraege.set(key, liste);
  }
  for (const liste of stadtAuftraege.values()) {
    const nation = state.nations[liste[0].nationId];
    const stadt = state.cities[liste[0].cityId];
    if (!nation || !stadt) continue;
    const plan = besterAutoAngriff(state, nation.id, stadt, liste);
    if (!plan.ziel) continue;
    const ziel = plan.ziel;
    const result = attackCity(state, nation.id, ziel.fromCityId, ziel.toCityId, ziel.units);
    if (!result.ok) continue;
    pushEvent(
      state,
      'movement',
      `Auto-Angriff: ${nation.name} schickt ${describeUnits(ziel.units)} nach ${ziel.toName} (Verhältnis ${ziel.verhaeltnisText}).`,
      {actorId: nation.id, targetId: state.cities[ziel.toCityId]?.ownerId, cityId: ziel.toCityId},
    );
  }
}

/** Anzeige aller Auto-Angriffe einer Nation inklusive naechstem Ziel fuer das Militaer-Panel. */
export function autoAngriffLage(state: GameState, nationId: string): AutoAngriffAnzeige[] {
  const result: AutoAngriffAnzeige[] = [];
  for (const order of state.autoAngriffe ?? []) {
    if (order.nationId !== nationId) continue;
    const city = state.cities[order.cityId];
    // Alle Schalter derselben Stadt teilen sich das gebuendelte Ziel.
    const stadtAuftraege = (state.autoAngriffe ?? []).filter(
      (auftrag) => auftrag.nationId === nationId && auftrag.cityId === order.cityId,
    );
    const plan = city
      ? besterAutoAngriff(state, nationId, city, stadtAuftraege)
      : {ziel: null, grund: 'Stadt ist nicht mehr in eigener Hand.'};
    result.push({
      id: order.id,
      cityId: order.cityId,
      cityName: city ? city.name : order.cityId,
      name: order.name,
      units: {...order.units},
      anzahl: totalUnits(order.units),
      ziel: plan.ziel,
      grund: plan.ziel ? null : plan.grund,
    });
  }
  return result;
}
