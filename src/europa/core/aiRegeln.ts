// Europa-Krone – Kernregeln fuer KI-Kriege und KI-Diplomatie.
// Ab dem KI-Starttag (stark Tag 5, mittel Tag 6, schwach Tag 9) fuehren KI-Laender
// selbst Krieg und greifen an, wenn sie an der Grenze klar ueberlegen sind.
// Es gilt immer nur ein Krieg je Ziel, damit niemand sofort ueberrannt wird.
// KI nutzt Frieden, Nichtangriffspakt und Buendnis, antwortet auf Angebote und
// wechselt nicht jeden Tag (feste Abstaende, Abklingzeiten gegen Endlosschleifen).
// Deterministisch (sortierte Ids, kein Zufall).

import type {CityState, GameState, Relation, UnitCount, UnitType} from './types';
import {
  AI_ALLIED_WAR_START_DAY,
  AI_ATTACK_RATIO,
  AI_DIPLO_INTERVAL_TICKS,
  AI_HELP_REQUEST_TICKS,
  AI_MAX_WARS_ON_TARGET,
  AI_PEACE_OFFER_INTERVAL_TICKS,
  AI_PEACE_WHEN_LOSING_RATIO,
  AI_REJECT_PEACE_WHEN_AHEAD_RATIO,
  AI_WAR_LONG_TICKS,
  AI_WAR_READY_RATIO,
  MIN_TRUST_FOR_ALLIANCE,
  MIN_TRUST_FOR_PACT,
  PP_COST_DECLARE_WAR,
  MIN_TRUST_FOR_TRADE,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PACT,
  PP_COST_OFFER_PEACE,
  REPUTATION_HIGH,
  REPUTATION_LOW,
  UNIT_DEFS,
  UNIT_TYPES,
  addUnits,
  subtractUnits,
  totalUnits,
} from './balance';
import {pushEvent} from './types';
import {attackMultsFor, defenseMultsFor, powerOf} from './combat';
import {
  aiKriegStartTag,
  atWar,
  declareWar,
  getRelation,
  getReputation,
  istKiNation,
  kiStaerke,
  offerAlliance,
  offerPact,
  offerPeace,
  offerTrade,
  respondAlliance,
  respondPact,
  respondPeace,
  respondTrade,
} from './diplomacy';
import {attackCity, istSeeVerbindung} from './economy';
import {angriffsTruppenFuerSpielstufe, spielstufeAusState} from './spielstufe';
import {geheimdienstTick, kiGeheimdienst} from '../geheimdienst';

interface GeplanterAngriff {
  from: CityState;
  to: CityState;
  units: UnitCount;
  ratio: number;
}

function sortiert<T extends {id: string}>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Kleiner stabiler Hash fuer feste Tag-Abstaende je Nation. */
function hashId(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) % 1000003;
  }
  return hash;
}

/** Grobe Gesamtstaerke einer Nation (Summe der Angriffskraft aller Staedte). */
function nationPower(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  if (!nation) {
    return 0;
  }
  const mults = attackMultsFor(nation.technologies);
  let sum = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) {
      sum += powerOf(city.units, mults);
    }
  }
  return sum;
}

/** Truppen aus `from`, die `to` laut Kernregeln (wie economy.reachTicks) erreichen koennen. */
function erreichbareTruppen(state: GameState, from: CityState, to: CityState): UnitCount {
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
    // v6.9: Landtruppen nur ueber Landwege; eine reine Seeverbindung blockt sie.
    if (!def.needsAirport && istSeeVerbindung(state, from.id, to.id)) {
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
      const units = erreichbareTruppen(state, from, to);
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

/**
 * KI beantwortet eingehende Angebote: Buendnis, Pakt und Frieden.
 * Hoher Ruf des Anbieters hilft, niedriger Ruf fuehrt eher zur Ablehnung.
 * Liegt die KI klar vorne, lehnt sie Frieden ab.
 */
function beantworteAngebote(state: GameState, nationId: string, beziehungen: readonly Relation[]): void {
  for (const relation of beziehungen) {
    const otherId = relation.a === nationId ? relation.b : relation.a;
    if (!otherId) {
      continue;
    }
    const other = state.nations[otherId];
    if (!other || !other.active) {
      continue;
    }
    const otherRep = getReputation(state, otherId);

    // Eingehendes Buendnisangebot
    const allianceOffer = relation.allianceOffer;
    if (allianceOffer && allianceOffer.toNationId === nationId && allianceOffer.fromNationId === otherId) {
      const accept =
        state.tick <= allianceOffer.expiresTick &&
        relation.status !== 'war' &&
        !relation.betrayal &&
        relation.trust >= MIN_TRUST_FOR_ALLIANCE &&
        otherRep >= REPUTATION_LOW &&
        (otherRep >= REPUTATION_HIGH || relation.trust >= MIN_TRUST_FOR_ALLIANCE + 25);
      respondAlliance(state, nationId, otherId, accept);
    }

    // v7.8: Eingehendes Handelsangebot
    const tradeOffer = relation.tradeOffer;
    if (tradeOffer && tradeOffer.toNationId === nationId && tradeOffer.fromNationId === otherId) {
      const accept =
        state.tick <= tradeOffer.expiresTick &&
        relation.status !== 'war' &&
        relation.trust >= MIN_TRUST_FOR_TRADE;
      respondTrade(state, nationId, otherId, accept);
    }

    // Eingehendes Paktangebot
    const pactOffer = relation.pactOffer;
    if (pactOffer && pactOffer.toNationId === nationId && pactOffer.fromNationId === otherId) {
      const accept =
        state.tick <= pactOffer.expiresTick &&
        relation.status === 'peace' &&
        relation.trust >= MIN_TRUST_FOR_PACT &&
        otherRep >= REPUTATION_LOW;
      respondPact(state, nationId, otherId, accept);
    }

    // Eingehende Friedensangebote
    if (relation.status === 'war' && relation.noPeaceUntilTick <= state.tick && relation.peaceOffers.length > 0) {
      const offers = relation.peaceOffers.filter((offer) => offer.toNationId === nationId && offer.fromNationId === otherId);
      for (const offer of offers) {
        const meine = nationPower(state, nationId);
        const ihre = nationPower(state, otherId);
        const warLen = state.tick - (relation.warStartTick ?? state.tick);
        let accept = false;
        if (meine > 0 && ihre > 0 && meine > ihre * AI_REJECT_PEACE_WHEN_AHEAD_RATIO) {
          // Klar vorne: Frieden wird abgelehnt.
          accept = false;
        } else if (meine > 0 && ihre > 0 && meine < ihre * AI_PEACE_WHEN_LOSING_RATIO) {
          accept = true;
        } else if (warLen >= AI_WAR_LONG_TICKS) {
          accept = true;
        } else if (offer.reparationsPct >= 10) {
          accept = true;
        } else if (otherRep >= REPUTATION_HIGH && warLen >= 8) {
          accept = true;
        } else if (meine <= 0) {
          accept = true;
        }
        respondPeace(state, nationId, otherId, accept);
        break;
      }
    }
  }
}

/** KI bietet Frieden an, wenn sie verliert oder der Krieg zu lange dauert. */
function planeFrieden(state: GameState, nationId: string, hash: number, gegner: readonly string[]): void {
  const nation = state.nations[nationId];
  if (!nation || !nation.active || nation.politicalPower < PP_COST_OFFER_PEACE) {
    return;
  }
  for (const enemyId of gegner) {
    const relation = getRelation(state, nationId, enemyId);
    if (relation.noPeaceUntilTick > state.tick || relation.peaceCooldownUntilTick > state.tick) {
      continue;
    }
    if (relation.peaceOffers.some((offer) => offer.fromNationId === nationId || offer.toNationId === nationId)) {
      continue;
    }
    const meine = nationPower(state, nationId);
    const ihre = nationPower(state, enemyId);
    if (meine <= 0) {
      continue;
    }
    // Klar vorne: kein Friedensangebot.
    if (ihre > 0 && meine > ihre * AI_REJECT_PEACE_WHEN_AHEAD_RATIO) {
      continue;
    }
    const warLen = state.tick - (relation.warStartTick ?? state.tick);
    const losing = ihre > 0 && meine < ihre * AI_PEACE_WHEN_LOSING_RATIO;
    // Hoher Ruf des Gegners: KI bietet eher Frieden an.
    const otherRep = getReputation(state, enemyId);
    const longThreshold = otherRep >= REPUTATION_HIGH ? Math.floor(AI_WAR_LONG_TICKS * 0.6) : AI_WAR_LONG_TICKS;
    const longWar = warLen >= longThreshold;
    if (!losing && !longWar) {
      continue;
    }
    const reparationsPct = losing ? (kiStaerke(state, nationId) === 'schwach' ? 15 : 5) : 0;
    const result = offerPeace(state, nationId, enemyId, reparationsPct);
    if (result.ok) {
      return;
    }
  }
  void hash;
}

/**
 * KI nutzt Nichtangriffspakt und Buendnis: erst Pakt mit Nachbarn, dann
 * Buendnis mit zuverlaessigen Partnern (hoher Ruf, Vertrauen). Nicht jeden Tag.
 */
function planePakteUndBuendnisse(
  state: GameState,
  nationId: string,
  beziehungen: readonly Relation[],
  nachbarn: ReadonlySet<string>,
): void {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return;
  }
  const partner: {id: string; relation: Relation; rep: number}[] = [];
  for (const relation of beziehungen) {
    const otherId = relation.a === nationId ? relation.b : relation.a;
    if (otherId === nationId || !nachbarn.has(otherId)) {
      continue;
    }
    const other = state.nations[otherId];
    if (!other || !other.active) {
      continue;
    }
    partner.push({id: otherId, relation, rep: getReputation(state, otherId)});
  }

  // 1) Laufenden Pakt zu einem Buendnis ausbauen.
  if (nation.politicalPower >= PP_COST_OFFER_ALLIANCE) {
    for (const entry of partner) {
      const r = entry.relation;
      if (r.status !== 'pact' || r.pactUntilTick <= state.tick) continue;
      if (r.allianceOffer || r.allianceCooldownUntilTick > state.tick) continue;
      if (r.trust < MIN_TRUST_FOR_ALLIANCE || entry.rep < 45 || r.betrayal) continue;
      if (offerAlliance(state, nationId, entry.id).ok) {
        return;
      }
    }
  }

  // 2) Bei hohem Ruf direkt ein Buendnis anbieten.
  if (nation.politicalPower >= PP_COST_OFFER_ALLIANCE) {
    for (const entry of partner) {
      const r = entry.relation;
      if (r.status !== 'peace') continue;
      if (r.allianceOffer || r.pactOffer || r.allianceCooldownUntilTick > state.tick) continue;
      if (r.trust < MIN_TRUST_FOR_ALLIANCE + 10 || entry.rep < REPUTATION_HIGH || r.betrayal) continue;
      if (offerAlliance(state, nationId, entry.id).ok) {
        return;
      }
    }
  }

  // 3) Nichtangriffspakt mit einem Nachbarn (erst ab etwas Vertrauen und Ruf).
  if (nation.politicalPower >= PP_COST_OFFER_PACT) {
    for (const entry of partner) {
      const r = entry.relation;
      if (r.status !== 'peace') continue;
      if (r.allianceOffer || r.pactOffer || r.pactCooldownUntilTick > state.tick) continue;
      if (r.trust < MIN_TRUST_FOR_PACT || entry.rep < REPUTATION_LOW || r.betrayal) continue;
      if (offerPact(state, nationId, entry.id).ok) {
        return;
      }
    }
  }
}

/** v7.8: KI bietet dem Spieler ein Handelsabkommen an, wenn sie ihn mag. */
function planeHandel(state: GameState, nationId: string, beziehungen: readonly Relation[]): void {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return;
  }
  for (const relation of beziehungen) {
    const otherId = relation.a === nationId ? relation.b : relation.a;
    if (otherId === nationId) {
      continue;
    }
    const other = state.nations[otherId];
    if (!other || !other.active || istKiNation(state, otherId)) {
      continue;
    }
    if (relation.status === 'war' || relation.tradeOffer || relation.tradeDeal) {
      continue;
    }
    if (relation.tradeCooldownUntilTick > state.tick) {
      continue;
    }
    if (relation.trust < MIN_TRUST_FOR_TRADE + 25) {
      continue;
    }
    if (offerTrade(state, nationId, otherId).ok) {
      return;
    }
  }
}

/** Ein KI-Verbuendeter greift eine Grenzstadt des Feindes an. */
function hilfsAngriff(state: GameState, nationId: string, enemyId: string, eigeneStaedte: readonly CityState[]): boolean {
  for (const from of eigeneStaedte) {
    if (totalUnits(from.units) === 0) {
      continue;
    }
    for (const neighborId of [...from.neighbors].sort()) {
      const to = state.cities[neighborId];
      if (!to || to.ownerId !== enemyId) {
        continue;
      }
      if (state.battles.some((battle) => battle.cityId === to.id)) {
        continue;
      }
      const erreichbar = erreichbareTruppen(state, from, to);
      const units: UnitCount = {};
      for (const type of UNIT_TYPES as readonly UnitType[]) {
        const count = erreichbar[type] ?? 0;
        if (count <= 0) {
          continue;
        }
        const send = Math.max(1, Math.floor(count / 2));
        if (send > 0) {
          units[type] = send;
        }
      }
      if (totalUnits(units) === 0) {
        continue;
      }
      const result = attackCity(state, nationId, from.id, to.id, units);
      if (result.ok) {
        return true;
      }
    }
  }
  return false;
}

/** Ein KI-Verbuendeter schickt ab und zu Truppen in eine Stadt des Verbuendeten. */
function sendeHilfstruppen(state: GameState, nationId: string, allyId: string, eigeneStaedte: readonly CityState[]): boolean {
  const nation = state.nations[nationId];
  const ally = state.nations[allyId];
  if (!nation || !ally) {
    return false;
  }
  for (const from of eigeneStaedte) {
    if (totalUnits(from.units) <= 1) {
      continue;
    }
    for (const neighborId of [...from.neighbors].sort()) {
      const target = state.cities[neighborId];
      if (!target || target.ownerId !== allyId) {
        continue;
      }
      // v6.9: Nur Einheiten, die das Ziel erreichen (Landtruppen nicht ueber See).
      const type = UNIT_TYPES.find((candidate) => {
        if ((from.units[candidate] ?? 0) <= 0) {
          return false;
        }
        const def = UNIT_DEFS[candidate];
        if (def.harborToHarbor) {
          return from.harbor && target.harbor;
        }
        if (def.needsAirport) {
          return target.airport;
        }
        return !istSeeVerbindung(state, from.id, target.id);
      });
      if (!type) {
        continue;
      }
      if (!subtractUnits(from.units, {[type]: 1})) {
        continue;
      }
      addUnits(target.units, {[type]: 1});
      pushEvent(
        state,
        'movement',
        `${nation.name} schickt ${ally.name} 1 ${UNIT_DEFS[type].name} zur Hilfe nach ${target.name}.`,
        {actorId: nationId, targetId: allyId, cityId: target.id},
      );
      return true;
    }
  }
  return false;
}

function imKriegMit(allyId: string, relation: Relation): boolean {
  return (relation.a === allyId || relation.b === allyId) && relation.status === 'war';
}

/**
 * Verbündeten helfen: gegen gemeinsame Feinde (ab und zu Truppen oder Angriff auf
 * eine Grenzstadt) und auf Bitte ("Um Hilfe bitten").
 */
function hilfVerbuendeten(
  state: GameState,
  nationId: string,
  staedte: CityState[],
  allyMap: Map<string, string[]>,
  kriege: Map<string, string[]>,
): void {
  const allies = allyMap.get(nationId) ?? [];
  if (allies.length === 0) {
    return;
  }
  const nation = state.nations[nationId];
  if (!nation) {
    return;
  }
  const hash = hashId(nationId);
  for (const allyId of allies) {
    const ally = state.nations[allyId];
    if (!ally || !ally.active) {
      continue;
    }
    const relation = getRelation(state, nationId, allyId);
    if (relation.status !== 'allied') {
      continue;
    }
    const requested = relation.helpRequestedBy === allyId && relation.helpRequestedUntilTick > state.tick;
    const humanAlly = !istKiNation(state, allyId);
    const humanInKrieg = humanAlly && (kriege.get(allyId)?.length ?? 0) > 0;
    // Nur am Anfang der Bitte sofort handeln, danach im festen Takt.
    const justAsked = requested && relation.helpRequestedUntilTick - state.tick >= AI_HELP_REQUEST_TICKS - 1;
    if (!requested && !humanInKrieg) {
      if ((state.tick + hash) % 3 !== 0) {
        continue;
      }
    } else if (requested && !justAsked && !humanInKrieg && (state.tick + hash) % 2 !== 0) {
      continue;
    }

    // Feinde des Verbuendeten (gemeinsame Feinde oder per Hilferuf).
    for (const enemyId of kriege.get(allyId) ?? []) {
      if (enemyId === nationId) {
        continue;
      }
      const enemyNation = state.nations[enemyId];
      const enemyRel = getRelation(state, allyId, enemyId);
      const warLen = state.tick - (enemyRel.warStartTick ?? state.tick);
      const enemyPressure =
        humanAlly &&
        state.missions.some(
          (mission) => mission.nationId === enemyId && state.cities[mission.toCityId]?.ownerId === allyId,
        );
      // v9.0: Ein Verbündeter greift den Feind des Spielers immer mit an – nicht erst,
      // wenn der Spieler schwächer ist oder der Krieg lange läuft.
      const autoBereit = !requested && humanAlly;
      if (!atWar(state, nationId, enemyId)) {
        if (!requested && !autoBereit) {
          continue;
        }
        // Bündnis-Verpflichtung: Fehlende politische Macht für die Kriegserklärung wird ergänzt.
        if (state.nations[nationId].politicalPower < PP_COST_DECLARE_WAR) {
          state.nations[nationId].politicalPower = PP_COST_DECLARE_WAR;
        }
        const krieg = declareWar(state, nationId, enemyId, {ignoreAiRules: true});
        if (!krieg.ok) {
          continue;
        }
        if (humanAlly) {
          pushEvent(state, 'war', `${nation.name} greift ${enemyNation ? enemyNation.name : enemyId} an.`, {
            actorId: nationId,
            targetId: enemyId,
            fuerNationId: allyId,
          });
        }
      } else if (autoBereit && humanAlly && imKriegMit(allyId, enemyRel)) {
        // Gemeinsamer Feind: ein Verbuendeter des Spielers meldet sichtbar, dass er angreift.
        if (warLen > 0 && state.tick % 3 === 0 && hilfsAngriff(state, nationId, enemyId, staedte)) {
          pushEvent(state, 'war', `${nation.name} greift ${enemyNation ? enemyNation.name : enemyId} an.`, {
            actorId: nationId,
            targetId: enemyId,
            fuerNationId: allyId,
          });
          break;
        }
      }
      if (hilfsAngriff(state, nationId, enemyId, staedte)) {
        if (humanAlly && requested) {
          pushEvent(state, 'war', `${nation.name} greift ${enemyNation ? enemyNation.name : enemyId} an.`, {
            actorId: nationId,
            targetId: enemyId,
            fuerNationId: allyId,
          });
        }
        break;
      }
      sendeHilfstruppen(state, nationId, allyId, staedte);
      break;
    }
  }
}

/** Ein Tag KI-Regeln: Krieg, Angriffe und Diplomatie (Frieden, Pakt, Buendnis, Hilfe). */
export function stepAiRegeln(state: GameState): void {
  // Leicht: KI greift mit rund 60 % der Truppen an; Normal/Schwer schicken alle verfügbaren Truppen.
  const spielstufe = spielstufeAusState(state);
  if (state.winnerId) {
    return;
  }
  // Geheimdienst: Auftraege auswerten (auch die des Spielers) und seltene KI-Aktionen starten.
  geheimdienstTick(state);
  kiGeheimdienst(state);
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
  // Nachbar-Nationen einmal aus den Staedten ableiten (statt je Nation neu scannen).
  const nachbarnJeNation = new Map<string, Set<string>>();
  for (const city of Object.values(state.cities)) {
    for (const neighborId of city.neighbors) {
      const neighbor = state.cities[neighborId];
      if (!neighbor || neighbor.ownerId === city.ownerId) {
        continue;
      }
      if (!state.nations[city.ownerId]?.active || !state.nations[neighbor.ownerId]?.active) {
        continue;
      }
      let set = nachbarnJeNation.get(city.ownerId);
      if (!set) {
        set = new Set<string>();
        nachbarnJeNation.set(city.ownerId, set);
      }
      set.add(neighbor.ownerId);
    }
  }
  // Beziehungen, Kriege, Buendnisse und offene Angebote in einem Durchlauf sammeln.
  const beziehungenJeNation = new Map<string, Relation[]>();
  const kriege = new Map<string, string[]>();
  const allyMap = new Map<string, string[]>();
  const allyKi = new Map<string, boolean>();
  const kiMitAngeboten = new Set<string>();
  const add = <T>(map: Map<string, T[]>, key: string, value: T): void => {
    const liste = map.get(key);
    if (liste) {
      liste.push(value);
    } else {
      map.set(key, [value]);
    }
  };
  for (const key of Object.keys(state.relations).sort()) {
    const relation = state.relations[key];
    const aAktiv = state.nations[relation.a]?.active === true;
    const bAktiv = state.nations[relation.b]?.active === true;
    if (aAktiv) add(beziehungenJeNation, relation.a, relation);
    if (bAktiv) add(beziehungenJeNation, relation.b, relation);
    if (aAktiv && bAktiv) {
      if (relation.status === 'war') {
        add(kriege, relation.a, relation.b);
        add(kriege, relation.b, relation.a);
      } else if (relation.status === 'allied') {
        add(allyMap, relation.a, relation.b);
        add(allyMap, relation.b, relation.a);
        if (istKiNation(state, relation.b)) allyKi.set(relation.a, true);
        if (istKiNation(state, relation.a)) allyKi.set(relation.b, true);
      }
    }
    const angebote: string[] = [];
    if (relation.allianceOffer) angebote.push(relation.allianceOffer.toNationId);
    if (relation.pactOffer) angebote.push(relation.pactOffer.toNationId);
    for (const offer of relation.peaceOffers) angebote.push(offer.toNationId);
    if (relation.tradeOffer) angebote.push(relation.tradeOffer.toNationId);
    for (const empfaenger of angebote) {
      if (state.nations[empfaenger]?.active && istKiNation(state, empfaenger)) {
        kiMitAngeboten.add(empfaenger);
      }
    }
  }
  for (const nationId of Object.keys(state.nations).sort()) {
    const nation = state.nations[nationId];
    if (!nation || !nation.active || !istKiNation(state, nationId)) {
      continue;
    }
    const eigeneStaedte = staedteJeNation.get(nationId) ?? [];
    const beziehungen = beziehungenJeNation.get(nationId) ?? [];
    // Schneller Zugriff auf die Beziehungen dieser Nation (ohne getRelation-Feldpruefung je Nachbar).
    const relationMap = new Map<string, Relation>();
    for (const relation of beziehungen) {
      relationMap.set(relation.a === nationId ? relation.b : relation.a, relation);
    }
    const istKrieg = (otherId: string): boolean => {
      const relation = relationMap.get(otherId);
      return relation ? relation.status === 'war' : atWar(state, nationId, otherId);
    };

    // 1) Eingehende Angebote beantworten (jeden Tick, damit nichts liegen bleibt).
    if (kiMitAngeboten.has(nationId)) {
      beantworteAngebote(state, nationId, beziehungen);
    }

    // 2) Eigene Diplomatie in festen Abstaenden (nicht jeden Tag).
    if (state.tick >= 2) {
      const hash = hashId(nationId);
      if ((state.tick + hash) % AI_PEACE_OFFER_INTERVAL_TICKS === 0) {
        planeFrieden(state, nationId, hash, kriege.get(nationId) ?? []);
      }
      if ((state.tick + hash) % AI_DIPLO_INTERVAL_TICKS === 0) {
        planePakteUndBuendnisse(state, nationId, beziehungen, nachbarnJeNation.get(nationId) ?? new Set());
        planeHandel(state, nationId, beziehungen);
      }
    }

    // 3) Verbündeten helfen (gemeinsame Feinde / Hilferuf).
    hilfVerbuendeten(state, nationId, eigeneStaedte, allyMap, kriege);

    if (state.tick < aiKriegStartTag(state, nationId)) {
      continue;
    }
    if (eigeneStaedte.length === 0) {
      continue;
    }
    const gegner = (kriege.get(nationId) ?? []).filter((enemyId) => istKrieg(enemyId));
    if (gegner.length === 0) {
      // Nur bei Frieden (nicht bei Pakt/Buendnis) und nicht gegen ein Ziel, das ein
      // eigener Verbuendeter bereits angreift (ausser das Ziel hat niedrigen Ruf).
      const ziel = besterAngriff(
        state,
        nationId,
        eigeneStaedte,
        (ownerId) => {
          const owner = state.nations[ownerId];
          if (!owner || !owner.active) {
            return false;
          }
          const relation = relationMap.get(ownerId);
          if (!relation || relation.status !== 'peace') {
            return false;
          }
          if (relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick) {
            return false;
          }
          const lowRep = getReputation(state, ownerId) < REPUTATION_LOW;
          const allyAttacks = (allyMap.get(nationId) ?? []).some((allyId) => atWar(state, allyId, ownerId));
          if (allyAttacks && !lowRep) {
            return false;
          }
          return true;
        },
        AI_WAR_READY_RATIO,
      );
      if (!ziel) {
        continue;
      }
      const zielId = ziel.to.ownerId;
      const lowRep = getReputation(state, zielId) < REPUTATION_LOW;
      if (!lowRep && (kriege.get(zielId)?.length ?? 0) >= AI_MAX_WARS_ON_TARGET) {
        continue;
      }
      if (!istKiNation(state, zielId) && state.tick < AI_ALLIED_WAR_START_DAY && allyKi.get(nationId) === true) {
        continue;
      }
      // Niedriger Ruf: Nachbarn schliessen sich eher zusammen (leichtere Schwelle).
      const krieg = declareWar(state, nationId, zielId, {ignoreAiRules: true});
      if (!krieg.ok) {
        continue;
      }
      const angriff = besterAngriff(
        state,
        nationId,
        eigeneStaedte,
        (ownerId) => ownerId === ziel.to.ownerId,
        lowRep ? AI_ATTACK_RATIO * 0.8 : AI_ATTACK_RATIO,
      );
      if (angriff && istKrieg(angriff.to.ownerId)) {
        attackCity(state, nationId, angriff.from.id, angriff.to.id, angriffsTruppenFuerSpielstufe(spielstufe, angriff.units));
      }
      continue;
    }
    const angriff = besterAngriff(state, nationId, eigeneStaedte, (ownerId) => gegner.includes(ownerId), AI_ATTACK_RATIO);
    if (angriff && istKrieg(angriff.to.ownerId)) {
      attackCity(state, nationId, angriff.from.id, angriff.to.id, angriffsTruppenFuerSpielstufe(spielstufe, angriff.units));
    }
  }
}
