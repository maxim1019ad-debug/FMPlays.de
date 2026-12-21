// Europa-Krone – Kernregeln fuer KI-Kriege (ohne KI-Dateien anzufassen).
// Ab dem KI-Starttag (stark Tag 5, mittel Tag 6, schwach Tag 9) fuehren KI-Laender
// selbst Krieg und greifen an, wenn sie an der Grenze klar ueberlegen sind.
// Es gilt immer nur ein Krieg je Ziel, damit niemand sofort ueberrannt wird.
// Deterministisch (sortierte Ids, kein Zufall).

import type {CityState, GameState, UnitCount} from './types';
import {
  AI_ALLIED_WAR_START_DAY,
  AI_ATTACK_RATIO,
  AI_MAX_WARS_ON_TARGET,
  AI_WAR_READY_RATIO,
  UNIT_DEFS,
  UNIT_TYPES,
  totalUnits,
} from './balance';
import {attackMultsFor, defenseMultsFor, powerOf} from './combat';
import {aiKriegStartTag, atWar, declareWar, getRelation, istKiNation} from './diplomacy';
import {attackCity} from './economy';

interface GeplanterAngriff {
  from: CityState;
  to: CityState;
  units: UnitCount;
  ratio: number;
}

function sortiert<T extends {id: string}>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Truppen aus `from`, die `to` laut Kernregeln (wie economy.reachTicks) erreichen koennen. */
function erreichbareTruppen(from: CityState, to: CityState): UnitCount {
  const units: UnitCount = {};
  for (const type of UNIT_TYPES) {
    const count = from.units[type] ?? 0;
    if (count <= 0) {
      continue;
    }
    const def = UNIT_DEFS[type];
    if (def.harborToHarbor) {
      if (from.harbor && to.harbor) {
        units[type] = count;
      }
      continue;
    }
    if (def.needsAirport && !to.airport) {
      continue;
    }
    // from und to sind Nachbarn (1 Land-Hop).
    units[type] = count;
  }
  return units;
}

/**
 * Bester Angriff einer KI-Nation auf eine Stadt eines erlaubten Gegners.
 * Es zaehlt nur, wer die Stadt mit den eigenen Truppen wirklich schlagen kann.
 */
function besterAngriff(
  state: GameState,
  nationId: string,
  eigeneStaedte: readonly CityState[],
  erlaubterGegner: (nationId: string) => boolean,
  minRatio: number,
): GeplanterAngriff | null {
  const nation = state.nations[nationId];
  if (!nation) {
    return null;
  }
  const angriffsMults = attackMultsFor(nation.technologies);
  let bester: GeplanterAngriff | null = null;

  for (const from of eigeneStaedte) {
    if (totalUnits(from.units) === 0) {
      continue;
    }
    for (const neighborId of [...from.neighbors].sort()) {
      const to = state.cities[neighborId];
      if (!to || to.ownerId === nationId || !erlaubterGegner(to.ownerId)) {
        continue;
      }
      const owner = state.nations[to.ownerId];
      if (!owner || !owner.active) {
        continue;
      }
      // Laufende Schlachten nicht stoeren; die KI-Dateien verwalten Belagerungen selbst.
      if (state.battles.some((battle) => battle.cityId === to.id)) {
        continue;
      }
      const units = erreichbareTruppen(from, to);
      if (totalUnits(units) === 0) {
        continue;
      }
      const meineKraft = powerOf(units, angriffsMults);
      if (meineKraft <= 0) {
        continue;
      }
      const ihreKraft = powerOf(to.units, defenseMultsFor(owner.technologies, to));
      const ratio = ihreKraft <= 0 ? Number.POSITIVE_INFINITY : meineKraft / ihreKraft;
      if (ratio < minRatio) {
        continue;
      }
      if (
        !bester ||
        ratio > bester.ratio ||
        (ratio === bester.ratio && (from.id < bester.from.id || (from.id === bester.from.id && to.id < bester.to.id)))
      ) {
        bester = {from, to, units, ratio};
      }
    }
  }
  return bester;
}

/** Aktive Kriege je Nation (ein Durchlauf ueber alle Beziehungen). */
function kriegeJeNation(state: GameState): Map<string, string[]> {
  const karte = new Map<string, string[]>();
  const eintrag = (a: string, b: string): void => {
    if (!state.nations[a]?.active || !state.nations[b]?.active) {
      return;
    }
    const liste = karte.get(a);
    if (liste) {
      liste.push(b);
    } else {
      karte.set(a, [b]);
    }
  };
  for (const key of Object.keys(state.relations).sort()) {
    const relation = state.relations[key];
    if (relation.status !== 'war') {
      continue;
    }
    eintrag(relation.a, relation.b);
    eintrag(relation.b, relation.a);
  }
  return karte;
}

/**
 * Ein Tag KI-Kriegsregeln: KI-Laender ohne Krieg beginnen ab ihrem Starttag einen Krieg
 * gegen einen schlagbaren Nachbarn; KI-Laender im Krieg befehlen Angriffe auf schlagbare Ziele.
 */
export function stepAiRegeln(state: GameState): void {
  if (state.winnerId) {
    return;
  }
  // Einmal je Aufruf vorbereiten, damit 47 Nationen nicht 47-mal alle Staedte/Beziehungen scannen.
  const staedteJeNation = new Map<string, CityState[]>();
  for (const city of Object.values(state.cities)) {
    const liste = staedteJeNation.get(city.ownerId);
    if (liste) {
      liste.push(city);
    } else {
      staedteJeNation.set(city.ownerId, [city]);
    }
  }
  for (const liste of staedteJeNation.values()) {
    liste.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  const kriege = kriegeJeNation(state);
  // KI-Verbuendete einmal bestimmen (spart wiederholte Beziehungs-Scans in declareWar).
  const allyKi = new Map<string, boolean>();
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'allied' || !state.nations[relation.a]?.active || !state.nations[relation.b]?.active) {
      continue;
    }
    if (istKiNation(state, relation.b)) {
      allyKi.set(relation.a, true);
    }
    if (istKiNation(state, relation.a)) {
      allyKi.set(relation.b, true);
    }
  }
  for (const nationId of Object.keys(state.nations).sort()) {
    const nation = state.nations[nationId];
    if (!nation || !nation.active || !istKiNation(state, nationId)) {
      continue;
    }
    if (state.tick < aiKriegStartTag(state, nationId)) {
      continue;
    }
    const eigeneStaedte = staedteJeNation.get(nationId) ?? [];
    if (eigeneStaedte.length === 0) {
      continue;
    }
    const gegner = kriege.get(nationId) ?? [];
    if (gegner.length === 0) {
      const ziel = besterAngriff(
        state,
        nationId,
        eigeneStaedte,
        (ownerId) => {
          const owner = state.nations[ownerId];
          if (!owner || !owner.active) {
            return false;
          }
          const relation = getRelation(state, nationId, ownerId);
          if (relation.status !== 'peace') {
            return false;
          }
          return !(relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick);
        },
        AI_WAR_READY_RATIO,
      );
      if (!ziel) {
        continue;
      }
      const zielId = ziel.to.ownerId;
      if ((kriege.get(zielId)?.length ?? 0) >= AI_MAX_WARS_ON_TARGET) {
        continue;
      }
      if (!istKiNation(state, zielId) && state.tick < AI_ALLIED_WAR_START_DAY && allyKi.get(nationId) === true) {
        continue;
      }
      const krieg = declareWar(state, nationId, zielId);
      if (!krieg.ok) {
        continue;
      }
      const angriff = besterAngriff(state, nationId, eigeneStaedte, (ownerId) => ownerId === ziel.to.ownerId, AI_ATTACK_RATIO);
      if (angriff && atWar(state, nationId, angriff.to.ownerId)) {
        attackCity(state, nationId, angriff.from.id, angriff.to.id, angriff.units);
      }
      continue;
    }
    const angriff = besterAngriff(state, nationId, eigeneStaedte, (ownerId) => gegner.includes(ownerId), AI_ATTACK_RATIO);
    if (angriff && atWar(state, nationId, angriff.to.ownerId)) {
      attackCity(state, nationId, angriff.from.id, angriff.to.id, angriff.units);
    }
  }
}
