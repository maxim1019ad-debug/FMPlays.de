// Reine Daten fuer die Raum-Panels (Stadt/Truppen, Diplomatie, Forschung) ohne DOM.
// Alle Regeln kommen aus src/europa/actions/ und src/europa/core/.
import type { Command, GameState, UnitCount, UnitType } from '../../core/types.ts';
import { MAX_REPARATIONS_PCT, UNIT_DEFS, UNIT_TYPES } from '../../core/balance.ts';
import {
  alleTruppen,
  mengeSetzen,
  truppenBefehl,
  truppenZielPruefen,
  truppenZiele,
  type TruppenArt,
} from '../../actions/truppen.ts';
import {
  buendnisAntwortBefehl,
  buendnisBefehl,
  diplomatieListe,
  friedensBefehl,
  friedenAntwortBefehl,
  friedenMoeglichkeit,
  kriegBefehl,
  reparationsBetrag,
  type NationDiplomatie,
} from '../../actions/diplomatie.ts';
import { forschungsBefehl, forschungsLage, type ForschungsLage } from '../../actions/forschung.ts';

export interface RaumTruppenEinheit {
  unit: UnitType;
  name: string;
  anzahl: number;
}

export interface RaumTruppenZiel {
  toCityId: string;
  toName: string;
  ownerId: string;
  ownerName: string;
  art: TruppenArt;
  erreichbar: boolean;
  ticks: number | null;
  reason: string | null;
}

export interface RaumTruppenWahl {
  fromCityId: string;
  fromName: string;
  einheiten: RaumTruppenEinheit[];
  auswahl: UnitCount;
  gesamt: number;
  ziele: RaumTruppenZiel[];
}

function einheitenAuswahl(city: GameState['cities'][string]): RaumTruppenEinheit[] {
  const result: RaumTruppenEinheit[] = [];
  for (const type of UNIT_TYPES) {
    const anzahl = city.units[type] ?? 0;
    if (anzahl > 0) result.push({ unit: type, name: UNIT_DEFS[type].name, anzahl });
  }
  return result;
}

/** Einheiten, Auswahl und Ziele einer eigenen Ausgangsstadt mit Begruendung je Ziel. */
export function truppenWahlLage(
  state: GameState,
  nationId: string,
  fromCityId: string,
  auswahl: UnitCount,
): RaumTruppenWahl | null {
  const fromCity = state.cities[fromCityId];
  if (!fromCity || fromCity.ownerId !== nationId) return null;
  const gesamt = Object.values(auswahl).reduce((sum, wert) => sum + (wert ?? 0), 0);
  const ziele: RaumTruppenZiel[] = truppenZiele(state, nationId, fromCityId).map((ziel) => {
    const pruefung = truppenZielPruefen(state, nationId, fromCityId, ziel.toCityId, auswahl);
    return {
      toCityId: ziel.toCityId,
      toName: ziel.toName,
      ownerId: ziel.ownerId,
      ownerName: ziel.ownerName,
      art: ziel.art,
      erreichbar: pruefung.ok,
      ticks: pruefung.ticks,
      reason: pruefung.ok ? null : pruefung.reason,
    };
  });
  return {
    fromCityId,
    fromName: fromCity.name,
    einheiten: einheitenAuswahl(fromCity),
    auswahl: { ...auswahl },
    gesamt,
    ziele,
  };
}

export interface RaumAngriffQuelle {
  fromCityId: string;
  fromName: string;
  einheiten: RaumTruppenEinheit[];
  gesamt: number;
}

/** Eigene Staedte mit Truppen, die als Ausgangspunkt fuer einen Angriff auf die Zielstadt dienen. */
export function angriffQuellen(state: GameState, nationId: string, toCityId: string): RaumAngriffQuelle[] {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return [];
  const toCity = state.cities[toCityId];
  if (!toCity || toCity.ownerId === nationId) return [];
  return Object.values(state.cities)
    .filter((city) => city.ownerId === nationId && Object.values(city.units).some((wert) => (wert ?? 0) > 0))
    .map((city) => {
      const units = alleTruppen(city);
      return {
        fromCityId: city.id,
        fromName: city.name,
        einheiten: einheitenAuswahl(city),
        gesamt: Object.values(units).reduce((sum, wert) => sum + (wert ?? 0), 0),
      };
    })
    .sort((a, b) => a.fromName.localeCompare(b.fromName, 'de'));
}

/** Kann ich diese fremde Stadt ueberhaupt angreifen? Grund fuer ausgegrauten Knopf. */
export function angriffZielLage(
  state: GameState,
  nationId: string,
  toCityId: string,
): { enabled: boolean; reason: string | null } {
  const toCity = state.cities[toCityId];
  if (!toCity) return { enabled: false, reason: 'Zielstadt existiert nicht.' };
  if (toCity.ownerId === nationId) return { enabled: false, reason: 'Das ist deine eigene Stadt.' };
  const quellen = angriffQuellen(state, nationId, toCityId);
  if (quellen.length === 0) return { enabled: false, reason: 'Keine Truppen in deinen Städten.' };
  let reason: string | null = null;
  for (const quelle of quellen) {
    const city = state.cities[quelle.fromCityId];
    const pruefung = truppenZielPruefen(state, nationId, quelle.fromCityId, toCityId, alleTruppen(city));
    if (pruefung.ok) return { enabled: true, reason: null };
    if (reason === null) reason = pruefung.reason;
  }
  return { enabled: false, reason: reason ?? 'Nicht erreichbar.' };
}

export interface RaumTruppenPruefung {
  ok: boolean;
  command: Command | null;
  ticks: number | null;
  reason: string | null;
}

/** Prueft eine Truppenauswahl fuer ein Ziel und liefert den passenden Befehl. */
export function truppenAuftragPruefen(
  state: GameState,
  nationId: string,
  fromCityId: string,
  toCityId: string,
  auswahl: UnitCount,
): RaumTruppenPruefung {
  const pruefung = truppenZielPruefen(state, nationId, fromCityId, toCityId, auswahl);
  if (!pruefung.ok || !pruefung.art) {
    return { ok: false, command: null, ticks: null, reason: pruefung.reason };
  }
  return {
    ok: true,
    command: truppenBefehl(pruefung.art, fromCityId, toCityId, auswahl),
    ticks: pruefung.ticks,
    reason: null,
  };
}

/** Alle Truppen einer Stadt auswaehlen. */
export function alleEinheitenWaehlen(state: GameState, fromCityId: string): UnitCount {
  const city = state.cities[fromCityId];
  return city ? alleTruppen(city) : {};
}

/** Einheitenmenge in der Auswahl begrenzen (0..Bestand). */
export function auswahlAendern(
  state: GameState,
  fromCityId: string,
  auswahl: UnitCount,
  unit: UnitType,
  delta: number,
): UnitCount {
  const city = state.cities[fromCityId];
  if (!city) return { ...auswahl };
  return mengeSetzen(auswahl, city, unit, (auswahl[unit] ?? 0) + delta);
}

// --- Diplomatie -------------------------------------------------------------

export interface RaumDiplomatieLand extends NationDiplomatie {
  reparationsPct: number;
  reparationsSumme: number;
}

/** Liste der Laender mit Machbarkeit; der Regler-Wert wird je Land mitgeliefert. */
export function diplomatieRaumListe(
  state: GameState,
  nationId: string,
  regler: Record<string, number>,
): RaumDiplomatieLand[] {
  return diplomatieListe(state, nationId).map((eintrag) => {
    const roh = regler[eintrag.landId] ?? 0;
    const pct = Math.max(0, Math.min(MAX_REPARATIONS_PCT, Math.round(Number.isFinite(roh) ? roh : 0)));
    return {
      ...eintrag,
      reparationsPct: pct,
      reparationsSumme: reparationsBetrag(state, nationId, pct),
    };
  });
}

export interface RaumFriedensAngebot {
  pct: number;
  betrag: number;
  enabled: boolean;
  reason: string | null;
  command: Command | null;
}

/** Prueft das Friedensangebot mit dem aktuellen Regler-Wert. */
export function friedensAngebotPruefen(
  state: GameState,
  nationId: string,
  zielId: string,
  pctRoh: number,
): RaumFriedensAngebot {
  const pct = Math.max(0, Math.min(MAX_REPARATIONS_PCT, Math.round(Number.isFinite(pctRoh) ? pctRoh : 0)));
  const moeglich = friedenMoeglichkeit(state, nationId, zielId, pct);
  return {
    pct,
    betrag: reparationsBetrag(state, nationId, pct),
    enabled: moeglich.enabled,
    reason: moeglich.reason,
    command: moeglich.enabled ? friedensBefehl(zielId, pct) : null,
  };
}

export const raumBefehle = {
  krieg: kriegBefehl,
  frieden: friedensBefehl,
  friedenAntwort: friedenAntwortBefehl,
  buendnis: buendnisBefehl,
  buendnisAntwort: buendnisAntwortBefehl,
};

// --- Forschung --------------------------------------------------------------

export interface RaumForschungsLage extends ForschungsLage {}

/** Forschungsuebersicht fuer das Raum-Panel. */
export function forschungRaumLage(state: GameState, nationId: string): RaumForschungsLage {
  return forschungsLage(state, nationId);
}

export function forschungsStartBefehl(techId: string): Command {
  return forschungsBefehl(techId);
}
