// Europa-Krone – strenges Parsen der KI-Antwort und Umwandlung in Spielbefehle.
import type {CityState, Command, GameState, Relation, UnitType} from '../core/types';
import {PP_COST_DECLARE_WAR, UNIT_TYPES} from '../core/balance';
import {relationKey} from '../core/diplomacy';
import {relationZwischen} from '../ai';
import type {Aktion, AktionName} from './typen';

const ERLAUBTE_KEYS: Record<AktionName, readonly string[]> = {
  ausbauen: ['aktion', 'stadt'],
  verteidigung: ['aktion', 'stadt'],
  einheit: ['aktion', 'stadt', 'typ'],
  angriff: ['aktion', 'von', 'ziel', 'typ'],
  frieden: ['aktion', 'ziel'],
  buendnis: ['aktion', 'ziel'],
  abwarten: ['aktion'],
};

function istEinheit(wert: unknown): wert is UnitType {
  return typeof wert === 'string' && (UNIT_TYPES as readonly string[]).includes(wert);
}

function istId(wert: unknown): wert is string {
  return typeof wert === 'string' && wert.trim().length > 0 && wert.length <= 80;
}

/**
 * Parst die Antwort streng: nur ein einzelnes JSON-Objekt mit genau den erlaubten Feldern.
 * Alles andere (Text, Codebloecke, fehlende/fremde Felder, falsche Typen) ergibt null.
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
  if (keys.length !== erlaubt.length || keys.some((key) => !erlaubt.includes(key))) return null;

  switch (name) {
    case 'ausbauen':
      return istId(obj.stadt) ? {aktion: 'ausbauen', stadt: obj.stadt.trim()} : null;
    case 'verteidigung':
      return istId(obj.stadt) ? {aktion: 'verteidigung', stadt: obj.stadt.trim()} : null;
    case 'einheit':
      return istId(obj.stadt) && istEinheit(obj.typ)
        ? {aktion: 'einheit', stadt: obj.stadt.trim(), typ: obj.typ}
        : null;
    case 'angriff':
      return istId(obj.von) && istId(obj.ziel) && istEinheit(obj.typ)
        ? {aktion: 'angriff', von: obj.von.trim(), ziel: obj.ziel.trim(), typ: obj.typ}
        : null;
    case 'frieden':
      return istId(obj.ziel) ? {aktion: 'frieden', ziel: obj.ziel.trim()} : null;
    case 'buendnis':
      return istId(obj.ziel) ? {aktion: 'buendnis', ziel: obj.ziel.trim()} : null;
    case 'abwarten':
      return {aktion: 'abwarten'};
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

/** Wie viele Einheiten eines Typs ein Angriff schickt: etwa zwei Drittel, mindestens eine bleibt zurueck. */
export function angriffsmenge(verfuegbar: number): number {
  if (verfuegbar <= 0) return 0;
  if (verfuegbar === 1) return 1;
  const senden = Math.ceil((verfuegbar * 2) / 3);
  return senden >= verfuegbar ? verfuegbar - 1 : senden;
}

/**
 * Macht aus einer Aktion die passenden Spielbefehle. Gibt null zurueck, wenn die Aktion
 * zum aktuellen Spielstand nicht passt (dann uebernimmt der Regel-Bot).
 */
export function aktionZuBefehlen(state: GameState, landId: string, aktion: Aktion): Command[] | null {
  const nation = state.nations[landId];
  if (!nation || !nation.active) return null;

  switch (aktion.aktion) {
    case 'ausbauen': {
      if (!eigeneStadt(state, landId, aktion.stadt)) return null;
      return [{type: 'upgradeCity', cityId: aktion.stadt}];
    }
    case 'verteidigung': {
      if (!eigeneStadt(state, landId, aktion.stadt)) return null;
      return [{type: 'upgradeDefense', cityId: aktion.stadt}];
    }
    case 'einheit': {
      if (!eigeneStadt(state, landId, aktion.stadt)) return null;
      if (!istEinheit(aktion.typ)) return null;
      return [{type: 'buildUnit', cityId: aktion.stadt, unit: aktion.typ, count: 1}];
    }
    case 'angriff': {
      const von = eigeneStadt(state, landId, aktion.von);
      if (!von) return null;
      const ziel = state.cities[aktion.ziel];
      if (!ziel || ziel.ownerId === landId) return null;
      const zielNation = state.nations[ziel.ownerId];
      if (!zielNation || !zielNation.active) return null;
      if (!istEinheit(aktion.typ)) return null;
      const vorhanden = von.units[aktion.typ] ?? 0;
      const anzahl = angriffsmenge(vorhanden);
      if (anzahl <= 0) return null;

      const status = statusZwischen(state, landId, ziel.ownerId);
      if (status === 'allied') return null;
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
        units: {[aktion.typ]: anzahl},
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
    case 'abwarten':
      return [];
  }
}
