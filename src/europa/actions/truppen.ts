// Europa-Krone – Aktionen für Truppen: Zielprüfung, mögliche Ziele und Befehle.
// Reine Logik ohne DOM. Alle Regeln kommen aus core (reachTicks, atWar, normalizeUnitSelection).
import type {CityState, Command, GameState, UnitCount, UnitType} from '../core/types';
import {UNIT_DEFS, UNIT_TYPES, normalizeUnitSelection, totalUnits, unitMarchTicks} from '../core/balance';
import {atWar, getRelation} from '../core/diplomacy';
import {reachTicks} from '../core/economy';
import {describeUnits} from '../core/combat';

export type TruppenArt = 'move' | 'attack';

export interface TruppenPruefung {
  ok: boolean;
  art: TruppenArt | null;
  ticks: number | null;
  reason: string | null;
}

export interface TruppenZiel {
  toCityId: string;
  toName: string;
  ownerId: string;
  ownerName: string;
  art: TruppenArt;
  erreichbar: boolean;
  ticks: number | null;
  reason: string | null;
}

function nationAktiv(state: GameState, nationId: string): boolean {
  const nation = state.nations[nationId];
  return Boolean(nation && nation.active);
}

function eigeneStadt(state: GameState, nationId: string, cityId: string): CityState | null {
  const city = state.cities[cityId];
  if (!city || city.ownerId !== nationId) return null;
  return city;
}

/** Alle wählbaren Einheiten einer Stadt als frische Kopie (nur positive Typen). */
export function alleTruppen(city: CityState): UnitCount {
  const result: UnitCount = {};
  for (const type of UNIT_TYPES) {
    const amount = city.units[type] ?? 0;
    if (amount > 0) result[type] = amount;
  }
  return result;
}

/** Einheiten einer Stadt mit Bestand (für die Mengenauswahl in der Oberfläche). */
export function vorhandeneEinheiten(city: CityState): {unit: UnitType; name: string; anzahl: number}[] {
  const result: {unit: UnitType; name: string; anzahl: number}[] = [];
  for (const type of UNIT_TYPES) {
    const anzahl = city.units[type] ?? 0;
    if (anzahl > 0) result.push({unit: type, name: UNIT_DEFS[type].name, anzahl});
  }
  return result;
}

/** Beschriftung einer Truppenauswahl für Meldungen. */
export function truppenText(units: UnitCount): string {
  return describeUnits(units);
}

/**
 * Prüft, ob Truppen von einer eigenen Stadt zur Zielstadt geschickt werden können.
 * Eigene Stadt = move, fremde Stadt = attack (nur im Krieg). Nutzt dieselben Regeln wie applyCommand.
 */
export function truppenZielPruefen(
  state: GameState,
  nationId: string,
  fromCityId: string,
  toCityId: string,
  units: UnitCount,
): TruppenPruefung {
  if (!nationAktiv(state, nationId)) {
    return {ok: false, art: null, ticks: null, reason: 'Nation ist nicht aktiv.'};
  }
  const fromCity = eigeneStadt(state, nationId, fromCityId);
  if (!fromCity) {
    return {ok: false, art: null, ticks: null, reason: 'Ausgangsstadt gehört nicht dem Spieler.'};
  }
  const toCity = state.cities[toCityId];
  if (!toCity) {
    return {ok: false, art: null, ticks: null, reason: 'Zielstadt existiert nicht.'};
  }
  if (toCity.id === fromCity.id) {
    return {ok: false, art: null, ticks: null, reason: 'Ziel ist die Ausgangsstadt.'};
  }
  const art: TruppenArt = toCity.ownerId === nationId ? 'move' : 'attack';
  if (art === 'attack') {
    const owner = state.nations[toCity.ownerId];
    if (!owner || !owner.active) {
      return {ok: false, art, ticks: null, reason: 'Zielstadt gehört keinem aktiven Land mehr.'};
    }
    if (!atWar(state, nationId, toCity.ownerId)) {
      return {ok: false, art, ticks: null, reason: `Kein Krieg mit ${owner.name}. Zuerst Krieg erklären.`};
    }
    const existing = state.battles.find((battle) => battle.cityId === toCity.id);
    if (existing && existing.attackerId !== nationId) {
      const other = state.nations[existing.attackerId];
      return {
        ok: false,
        art,
        ticks: null,
        reason: `${toCity.name} wird bereits von ${other ? other.name : existing.attackerId} belagert.`,
      };
    }
  }
  const selection = normalizeUnitSelection(units);
  if (!selection.ok) {
    return {ok: false, art, ticks: null, reason: selection.reason};
  }
  for (const type of UNIT_TYPES) {
    const wanted = selection.units[type] ?? 0;
    if (wanted > (fromCity.units[type] ?? 0)) {
      return {ok: false, art, ticks: null, reason: `Nicht genug ${UNIT_DEFS[type].name} in ${fromCity.name}.`};
    }
  }
  const reach = reachTicks(state, fromCity, toCity, selection.units);
  if (!reach.ok) {
    return {ok: false, art, ticks: null, reason: reach.reason};
  }
  // v5.16: Marsch-Tech verkuerzt die Fahrtzeit (gleiche Regel wie orderTroops).
  const nation = state.nations[nationId];
  const ticks = unitMarchTicks(nation ? nation.technologies : [], reach.ticks);
  return {ok: true, art, ticks, reason: null};
}

/** Kandidaten für die Zielwahl: eigene Städte und fremde Städte in erreichbarer Nähe. */
function zielKandidaten(state: GameState, fromCity: CityState): CityState[] {
  const kandidaten = new Map<string, CityState>();
  const fromNation = state.nations[fromCity.ownerId];
  const hatFlugzeug = (fromCity.units.aircraft ?? 0) > 0;
  const hatSchiff = (fromCity.units.battleship ?? 0) > 0 && fromCity.harbor;

  // Direkte Nachbarn (Landwege) und deren Nachbarn (Flugzeuge: 2 Hops).
  for (const neighborId of fromCity.neighbors) {
    const neighbor = state.cities[neighborId];
    if (!neighbor) continue;
    if (neighbor.id !== fromCity.id) kandidaten.set(neighbor.id, neighbor);
    if (hatFlugzeug) {
      for (const secondId of neighbor.neighbors) {
        const second = state.cities[secondId];
        if (second && second.id !== fromCity.id) kandidaten.set(second.id, second);
      }
    }
  }
  // Seeweg: von jedem Hafen zu jedem anderen Hafen (Schlachtschiffe).
  if (hatSchiff) {
    for (const city of Object.values(state.cities)) {
      if (city.harbor && city.id !== fromCity.id) kandidaten.set(city.id, city);
    }
  }
  kandidaten.delete(fromCity.id);
  // Ausgeschiedene Nationen und Städte ohne aktiven Besitzer nicht als Ziel anbieten.
  const liste = [...kandidaten.values()].filter((city) => {
    const owner = state.nations[city.ownerId];
    if (!owner || !owner.active) return false;
    if (city.ownerId === fromCity.ownerId) return true;
    // Fremde Städte: nur im Krieg oder als Hinweis auf fehlende Kriegserklärung bei Nachbarn.
    if (atWar(state, fromCity.ownerId, city.ownerId)) return true;
    return fromCity.neighbors.includes(city.id);
  });
  return liste;
}

/**
 * Alle Ziele, die von einer Stadt aus in Frage kommen, mit Machbarkeit und Grund.
 * Eigene Städte = verschieben, fremde Städte = Angriff (nur im Krieg).
 */
export function truppenZiele(state: GameState, nationId: string, fromCityId: string): TruppenZiel[] {
  const fromCity = eigeneStadt(state, nationId, fromCityId);
  if (!fromCity || !nationAktiv(state, nationId)) return [];
  const verfügbar = alleTruppen(fromCity);
  const hatTruppen = totalUnits(verfügbar) > 0;

  const ziele: TruppenZiel[] = [];
  for (const toCity of zielKandidaten(state, fromCity)) {
    const owner = state.nations[toCity.ownerId];
    const art: TruppenArt = toCity.ownerId === nationId ? 'move' : 'attack';
    const eintrag: TruppenZiel = {
      toCityId: toCity.id,
      toName: toCity.name,
      ownerId: toCity.ownerId,
      ownerName: owner ? owner.name : toCity.ownerId,
      art,
      erreichbar: false,
      ticks: null,
      reason: null,
    };
    if (!hatTruppen) {
      eintrag.reason = `Keine Truppen in ${fromCity.name}.`;
      ziele.push(eintrag);
      continue;
    }
    if (art === 'attack' && !atWar(state, nationId, toCity.ownerId)) {
      eintrag.reason = `Kein Krieg mit ${eintrag.ownerName}. Zuerst Krieg erklären.`;
      ziele.push(eintrag);
      continue;
    }
    // Das schnellste verfügbare Einzel-Teil prüfen, damit das Ziel ohne Auswahl beurteilt werden kann.
    let besterGrund: string | null = null;
    let besteZeit: number | null = null;
    for (const type of UNIT_TYPES) {
      if ((verfügbar[type] ?? 0) <= 0) continue;
      const pruefung = truppenZielPruefen(state, nationId, fromCity.id, toCity.id, {[type]: 1});
      if (pruefung.ok) {
        if (besteZeit === null || (pruefung.ticks ?? 0) < besteZeit) besteZeit = pruefung.ticks;
      } else if (besterGrund === null && art === 'move') {
        besterGrund = pruefung.reason;
      }
    }
    if (besteZeit !== null) {
      eintrag.erreichbar = true;
      eintrag.ticks = besteZeit;
    } else if (art === 'attack') {
      // Angriff: Grund mit der gewählten/gesamten Truppe nennen.
      const pruefung = truppenZielPruefen(state, nationId, fromCity.id, toCity.id, verfügbar);
      eintrag.reason = pruefung.reason ?? 'Nicht erreichbar.';
    } else {
      eintrag.reason = besterGrund ?? 'Nicht erreichbar.';
    }
    ziele.push(eintrag);
  }
  // Erreichbare Ziele zuerst, Angriffe vor Zügen, danach kürzeste Fahrtzeit und Name.
  ziele.sort((a, b) => {
    if (a.erreichbar !== b.erreichbar) return a.erreichbar ? -1 : 1;
    if (a.erreichbar) {
      if (a.art !== b.art) return a.art === 'attack' ? -1 : 1;
      const ta = a.ticks ?? 0;
      const tb = b.ticks ?? 0;
      if (ta !== tb) return ta - tb;
    }
    return a.toName.localeCompare(b.toName, 'de');
  });
  return ziele;
}

/** Kurztext für ein Ziel in der Oberfläche, z.B. "Berlin · Zug · 1 Tag" oder "Paris · Angriff · 2 Tage". */
export function zielBeschreibung(ziel: TruppenZiel): string {
  const art = ziel.art === 'attack' ? 'Angriff' : 'Zug';
  const tage = ziel.ticks !== null ? ` · ${ziel.ticks} ${ziel.ticks === 1 ? 'Tag' : 'Tage'}` : '';
  return `${ziel.toName} · ${art}${tage}`;
}

/** Baut den passenden Befehl für applyCommand. */
export function truppenBefehl(art: TruppenArt, fromCityId: string, toCityId: string, units: UnitCount): Command {
  return art === 'attack'
    ? {type: 'attackCity', fromCityId, toCityId, units: {...units}}
    : {type: 'moveUnits', fromCityId, toCityId, units: {...units}};
}

/** Setzt eine Menge in der Truppenauswahl auf 0..max (ganzzahlig). */
export function mengeSetzen(auswahl: UnitCount, city: CityState, unit: UnitType, wert: number): UnitCount {
  const max = city.units[unit] ?? 0;
  const neu = Math.max(0, Math.min(max, Math.floor(Number.isFinite(wert) ? wert : 0)));
  const kopie: UnitCount = {...auswahl};
  if (neu > 0) kopie[unit] = neu;
  else delete kopie[unit];
  return kopie;
}

/** Prüft, ob zwischen zwei Nationen Krieg besteht (für Anzeige). */
export function istImKrieg(state: GameState, a: string, b: string): boolean {
  if (a === b) return false;
  return getRelation(state, a, b).status === 'war';
}
