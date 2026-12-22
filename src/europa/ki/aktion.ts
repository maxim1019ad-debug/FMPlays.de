// Europa-Krone – strenges Parsen der KI-Antwort und Umwandlung in Spielbefehle.
import type {CityState, Command, GameState, Relation, UnitType} from '../core/types';
import {MAX_BUILD_COUNT, PP_COST_DECLARE_WAR, UNIT_DEFS, UNIT_TYPES} from '../core/balance';
import {relationKey} from '../core/diplomacy';
import {relationZwischen} from '../ai';
import {BEGRUENDUNG_MAX_ZEICHEN, type Aktion, type AktionName} from './typen';

const ERLAUBTE_KEYS: Record<AktionName, readonly string[]> = {
  rekrutieren: ['aktion', 'stadt', 'typ', 'anzahl', 'begruendung'],
  angreifen: ['aktion', 'von', 'ziel', 'typ', 'anzahl', 'begruendung'],
  verteidigen: ['aktion', 'stadt', 'begruendung'],
  frieden: ['aktion', 'ziel', 'begruendung'],
  buendnis: ['aktion', 'ziel', 'begruendung'],
  nichts: ['aktion', 'begruendung'],
};

const PFLICHT_KEYS: Record<AktionName, readonly string[]> = {
  rekrutieren: ['aktion', 'stadt', 'typ', 'anzahl'],
  angreifen: ['aktion', 'von', 'ziel', 'typ', 'anzahl'],
  verteidigen: ['aktion', 'stadt'],
  frieden: ['aktion', 'ziel'],
  buendnis: ['aktion', 'ziel'],
  nichts: ['aktion'],
};

/** Obergrenze fuer anzahl im rohen JSON; die echte Verfuegbarkeit prueft aktionZuBefehlen. */
export const ANGRIFF_ANZAHL_MAX = 10_000;

function istEinheit(wert: unknown): wert is UnitType {
  return typeof wert === 'string' && (UNIT_TYPES as readonly string[]).includes(wert);
}

function istId(wert: unknown): wert is string {
  return typeof wert === 'string' && wert.trim().length > 0 && wert.length <= 80;
}

function istAnzahl(wert: unknown, max: number): wert is number {
  return typeof wert === 'number' && Number.isInteger(wert) && wert >= 1 && wert <= max;
}

/** Begruendung ist optional, muss ein Text sein und wird auf 200 Zeichen gekuerzt. */
function leseBegruendung(wert: unknown): string | null | undefined {
  if (wert === undefined) return undefined;
  if (typeof wert !== 'string') return null;
  const text = wert.trim().slice(0, BEGRUENDUNG_MAX_ZEICHEN);
  return text.length > 0 ? text : undefined;
}

/**
 * Parst die Antwort streng: nur ein einzelnes JSON-Objekt mit genau den erlaubten Feldern.
 * Alles andere (Text, Codebloecke, fehlende/fremde Felder, falsche Typen, ungueltige Anzahl)
 * ergibt null und damit den Fallback auf den Regel-Bot.
 */
export function parseAktion(text: string): Aktion | null {
  if (typeof text !== 'string') return null;
  const roh = text.trim();
  if (roh.length === 0 || roh.length > 2000) return null;
  let daten: unknown;
  try {
    daten = JSON.parse(roh);
  } catch {
    return null;
  }
  if (typeof daten !== 'object' || daten === null || Array.isArray(daten)) return null;
  const obj = daten as Record<string, unknown>;
  const aktion = obj.aktion;
  if (typeof aktion !== 'string' || !Object.prototype.hasOwnProperty.call(ERLAUBTE_KEYS, aktion)) {
    return null;
  }
  const name = aktion as AktionName;
  const erlaubt = ERLAUBTE_KEYS[name];
  const keys = Object.keys(obj);
  if (keys.some((key) => !erlaubt.includes(key))) return null;
  if (PFLICHT_KEYS[name].some((key) => !Object.prototype.hasOwnProperty.call(obj, key))) return null;

  const begruendung = leseBegruendung(obj.begruendung);
  if (begruendung === null) return null;
  const mitBegruendung = begruendung === undefined ? {} : {begruendung};

  switch (name) {
    case 'rekrutieren':
      if (!istId(obj.stadt) || !istEinheit(obj.typ) || !istAnzahl(obj.anzahl, MAX_BUILD_COUNT)) return null;
      return {aktion: 'rekrutieren', stadt: obj.stadt.trim(), typ: obj.typ, anzahl: obj.anzahl, ...mitBegruendung};
    case 'angreifen':
      if (
        !istId(obj.von) ||
        !istId(obj.ziel) ||
        !istEinheit(obj.typ) ||
        !istAnzahl(obj.anzahl, ANGRIFF_ANZAHL_MAX)
      ) {
        return null;
      }
      return {
        aktion: 'angreifen',
        von: obj.von.trim(),
        ziel: obj.ziel.trim(),
        typ: obj.typ,
        anzahl: obj.anzahl,
        ...mitBegruendung,
      };
    case 'verteidigen':
      return istId(obj.stadt) ? {aktion: 'verteidigen', stadt: obj.stadt.trim(), ...mitBegruendung} : null;
    case 'frieden':
      return istId(obj.ziel) ? {aktion: 'frieden', ziel: obj.ziel.trim(), ...mitBegruendung} : null;
    case 'buendnis':
      return istId(obj.ziel) ? {aktion: 'buendnis', ziel: obj.ziel.trim(), ...mitBegruendung} : null;
    case 'nichts':
      return {aktion: 'nichts', ...mitBegruendung};
  }
}

function eigeneStadt(state: GameState, landId: string, stadtId: string): CityState | null {
  const city = state.cities[stadtId];
  if (!city || city.ownerId !== landId) return null;
  return city;
}

function statusZwischen(state: GameState, a: string, b: string): Relation['status'] {
  return relationZwischen(state, a, b)?.status ?? 'peace';
}

/**
 * Macht aus einer Aktion die passenden Spielbefehle. Gibt null zurueck, wenn die Aktion
 * zum aktuellen Spielstand nicht passt (unbekannte Stadt, unmoegliches Ziel, zu viele
 * Einheiten); dann uebernimmt der Regel-Bot.
 */
export function aktionZuBefehlen(state: GameState, landId: string, aktion: Aktion): Command[] | null {
  const nation = state.nations[landId];
  if (!nation || !nation.active) return null;

  switch (aktion.aktion) {
    case 'rekrutieren': {
      if (!eigeneStadt(state, landId, aktion.stadt)) return null;
      if (!istEinheit(aktion.typ)) return null;
      if (!istAnzahl(aktion.anzahl, MAX_BUILD_COUNT)) return null;
      return [{type: 'buildUnit', cityId: aktion.stadt, unit: aktion.typ, count: aktion.anzahl}];
    }
    case 'verteidigen': {
      if (!eigeneStadt(state, landId, aktion.stadt)) return null;
      return [{type: 'upgradeDefense', cityId: aktion.stadt}];
    }
    case 'angreifen': {
      const von = eigeneStadt(state, landId, aktion.von);
      if (!von) return null;
      const ziel = state.cities[aktion.ziel];
      if (!ziel || ziel.ownerId === landId) return null;
      const zielNation = state.nations[ziel.ownerId];
      if (!zielNation || !zielNation.active) return null;
      if (!istEinheit(aktion.typ)) return null;
      if (!istAnzahl(aktion.anzahl, ANGRIFF_ANZAHL_MAX)) return null;
      const vorhanden = von.units[aktion.typ] ?? 0;
      // Zu viele Einheiten (oder keine) sind unmoeglich: Regel-Bot uebernimmt.
      if (aktion.anzahl > vorhanden) return null;

      const status = statusZwischen(state, landId, ziel.ownerId);
      if (status === 'allied' || status === 'pact') return null;
      const befehle: Command[] = [];
      if (status !== 'war') {
        const relation = state.relations[relationKey(landId, ziel.ownerId)];
        if (relation && relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick) return null;
        if (nation.politicalPower < PP_COST_DECLARE_WAR) return null;
        befehle.push({type: 'declareWar', targetNationId: ziel.ownerId});
      }
      befehle.push({
        type: 'attackCity',
        fromCityId: von.id,
        toCityId: ziel.id,
        units: {[aktion.typ]: aktion.anzahl},
      });
      return befehle;
    }
    case 'frieden': {
      const ziel = state.nations[aktion.ziel];
      if (!ziel || !ziel.active || ziel.id === landId) return null;
      if (statusZwischen(state, landId, ziel.id) !== 'war') return null;
      return [{type: 'offerPeace', targetNationId: ziel.id, reparationsPct: 0}];
    }
    case 'buendnis': {
      const ziel = state.nations[aktion.ziel];
      if (!ziel || !ziel.active || ziel.id === landId) return null;
      if (statusZwischen(state, landId, ziel.id) !== 'peace') return null;
      return [{type: 'offerAlliance', targetNationId: ziel.id}];
    }
    case 'nichts':
      return [];
  }
}

/** Kurze Ereigniszeile fuer eine ausgefuehrte echte KI-Entscheidung (null = keine Zeile). */
export function beschreibeAktion(state: GameState, landId: string, aktion: Aktion): string | null {
  const nation = state.nations[landId];
  if (!nation) return null;
  switch (aktion.aktion) {
    case 'rekrutieren': {
      const stadt = state.cities[aktion.stadt];
      if (!stadt) return null;
      return `${nation.name} (KI) rekrutiert ${aktion.anzahl} ${UNIT_DEFS[aktion.typ].name} in ${stadt.name}.`;
    }
    case 'angreifen': {
      const ziel = state.cities[aktion.ziel];
      if (!ziel) return null;
      return `${nation.name} (KI) greift ${ziel.name} an.`;
    }
    case 'verteidigen': {
      const stadt = state.cities[aktion.stadt];
      if (!stadt) return null;
      return `${nation.name} (KI) verstärkt die Verteidigung von ${stadt.name}.`;
    }
    case 'frieden': {
      const ziel = state.nations[aktion.ziel];
      if (!ziel) return null;
      return `${nation.name} (KI) bietet ${ziel.name} Frieden an.`;
    }
    case 'buendnis': {
      const ziel = state.nations[aktion.ziel];
      if (!ziel) return null;
      return `${nation.name} (KI) bietet ${ziel.name} ein Bündnis an.`;
    }
    case 'nichts':
      return null;
  }
}
