// Europa-Krone – Diplomatie: Krieg, Bündnis, Frieden, Bündnisbruch, Annexion.

import type {CommandResult, GameState, NationState, Relation} from './types';
import {nextId, pushEvent} from './types';
import {
  AI_ALLIED_WAR_START_DAY,
  AI_MAX_WARS_ON_TARGET,
  AI_WAR_START_DAY,
  type AiStaerke,
  ALLIANCE_BREAK_PREP_TICKS,
  MAX_REPARATIONS_PCT,
  MIN_TRUST_FOR_ALLIANCE,
  OFFER_EXPIRE_TICKS,
  PP_COST_BREAK_ALLIANCE,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PEACE,
  START_TRUST,
  TRUCE_TICKS,
  TRUST_ON_ALLIANCE,
  TRUST_ON_BREAK_ALLIANCE,
  TRUST_ON_DECLARE_WAR,
  TRUST_ON_PEACE,
  TRUST_PENALTY_BETRAYAL_OTHERS,
} from './balance';

/** Ist diese Nation eine KI (kein menschlicher Spieler)? */
export function istKiNation(state: GameState, nationId: string): boolean {
  const nation = state.nations[nationId];
  if (!nation) {
    return false;
  }
  const player = state.players[nation.playerId];
  return Boolean(player && player.kind !== 'human');
}

/** KI-Stärke aus den gespeicherten Profilen; Standard ist mittel. */
export function kiStaerke(state: GameState, nationId: string): AiStaerke {
  const ki = (state as {ki?: {profile?: Record<string, {staerke?: unknown}>}}).ki;
  const value = ki?.profile?.[nationId]?.staerke;
  return value === 'schwach' || value === 'stark' ? value : 'mittel';
}

/** Frühester Spieltag, an dem diese KI Krieg führen darf. */
export function aiKriegStartTag(state: GameState, nationId: string): number {
  return AI_WAR_START_DAY[kiStaerke(state, nationId)];
}

/** Anzahl aktiver Kriege einer Nation gegen noch lebende Gegner. */
function aktiveKriegsAnzahl(state: GameState, nationId: string): number {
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

/** Hat diese KI einen verbündeten KI-Staat? Dann greift sie den Spieler nicht gemeinsam an. */
function hatKiVerbuendeten(state: GameState, nationId: string): boolean {
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'allied') {
      continue;
    }
    const other = relation.a === nationId ? relation.b : relation.b === nationId ? relation.a : null;
    if (other && other !== nationId && state.nations[other]?.active && istKiNation(state, other)) {
      return true;
    }
  }
  return false;
}

/** Eindeutiger, richtungsunabhängiger Schlüssel für ein Nationenpaar. */
export function relationKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Leere Beziehung (nur für den Start; danach stehen alle Paare im Spielstand). */
export function createRelation(a: string, b: string, tick = 0): Relation {
  const [first, second] = a < b ? [a, b] : [b, a];
  return {
    a: first,
    b: second,
    status: 'peace',
    trust: START_TRUST,
    sinceTick: tick,
    warStartTick: null,
    truceUntilTick: 0,
    betrayal: null,
    allianceOffer: null,
    peaceOffers: [],
  };
}

/** Liefert die Beziehung zweier Nationen (legt sie bei Bedarf an). */
export function getRelation(state: GameState, a: string, b: string): Relation {
  const key = relationKey(a, b);
  let relation = state.relations[key];
  if (!relation) {
    relation = createRelation(a, b, state.tick);
    state.relations[key] = relation;
  }
  return relation;
}

function otherNation(relation: Relation, nationId: string): string {
  return relation.a === nationId ? relation.b : relation.a;
}

function clampTrust(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function addTrust(relation: Relation, delta: number): void {
  relation.trust = clampTrust(relation.trust + delta);
}

export function atWar(state: GameState, a: string, b: string): boolean {
  if (a === b) {
    return false;
  }
  return getRelation(state, a, b).status === 'war';
}

export function areAllied(state: GameState, a: string, b: string): boolean {
  if (a === b) {
    return false;
  }
  return getRelation(state, a, b).status === 'allied';
}

function requireActiveTarget(state: GameState, nationId: string, targetNationId: string): NationState | string {
  if (targetNationId === nationId) {
    return 'Eine Nation kann nicht mit sich selbst verhandeln.';
  }
  const target = state.nations[targetNationId];
  if (!target || !target.active) {
    return 'Ziel-Nation existiert nicht oder ist ausgeschieden.';
  }
  return target;
}

/** Kriegserklärung: kostet politische Macht, nur bei Frieden und nicht in der Waffenruhe. */
export function declareWar(state: GameState, nationId: string, targetNationId: string): CommandResult {
  const nation = state.nations[nationId];
  const target = requireActiveTarget(state, nationId, targetNationId);
  if (typeof target === 'string') {
    return {ok: false, reason: target};
  }
  const relation = getRelation(state, nationId, targetNationId);
  if (relation.status === 'war') {
    return {ok: false, reason: `Es besteht bereits Krieg mit ${target.name}.`};
  }
  if (relation.status === 'allied') {
    return {ok: false, reason: `Mit ${target.name} besteht ein Bündnis. Bündnis zuerst brechen.`};
  }
  if (relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick) {
    return {ok: false, reason: `Waffenruhe mit ${target.name} läuft noch bis Tick ${relation.truceUntilTick}.`};
  }
  if (istKiNation(state, nationId)) {
    // KI-Kriegsregeln: Schonzeit nach Staerke, kein Dogpiling, kein gemeinsamer Angriff mit KI-Verbuendeten.
    const startTag = aiKriegStartTag(state, nationId);
    if (state.tick < startTag) {
      return {ok: false, reason: `${nation.name} ist noch nicht bereit fuer einen Krieg (ab Tag ${startTag}).`};
    }
    if (aktiveKriegsAnzahl(state, targetNationId) >= AI_MAX_WARS_ON_TARGET) {
      return {ok: false, reason: `${target.name} fuehrt bereits Krieg.`};
    }
    if (
      !istKiNation(state, targetNationId) &&
      state.tick < AI_ALLIED_WAR_START_DAY &&
      hatKiVerbuendeten(state, nationId)
    ) {
      return {ok: false, reason: `${nation.name} greift den Spieler mit Verbuendeten erst ab Tag ${AI_ALLIED_WAR_START_DAY} an.`};
    }
  }
  if (nation.politicalPower < PP_COST_DECLARE_WAR) {
    return {ok: false, reason: `Nicht genug politische Macht (${PP_COST_DECLARE_WAR} nötig).`};
  }
  nation.politicalPower -= PP_COST_DECLARE_WAR;
  relation.status = 'war';
  relation.warStartTick = state.tick;
  relation.sinceTick = state.tick;
  relation.allianceOffer = null;
  relation.peaceOffers = [];
  addTrust(relation, TRUST_ON_DECLARE_WAR);
  pushEvent(state, 'war', `${nation.name} erklärt ${target.name} den Krieg.`, {
    actorId: nationId,
    targetId: targetNationId,
  });
  return {ok: true};
}

/** Bündnis anbieten (kostet politische Macht, Angebot verfällt nach OFFER_EXPIRE_TICKS). */
export function offerAlliance(state: GameState, nationId: string, targetNationId: string): CommandResult {
  const nation = state.nations[nationId];
  const target = requireActiveTarget(state, nationId, targetNationId);
  if (typeof target === 'string') {
    return {ok: false, reason: target};
  }
  const relation = getRelation(state, nationId, targetNationId);
  if (relation.status === 'allied') {
    return {ok: false, reason: `Mit ${target.name} besteht bereits ein Bündnis.`};
  }
  if (relation.status === 'war') {
    return {ok: false, reason: `Mit ${target.name} besteht Krieg. Erst Frieden schließen.`};
  }
  if (relation.allianceOffer) {
    return {ok: false, reason: 'Es liegt bereits ein Bündnisangebot vor.'};
  }
  if (relation.trust < MIN_TRUST_FOR_ALLIANCE) {
    return {ok: false, reason: `Vertrauen zu ${target.name} ist zu gering (${Math.round(relation.trust)} von ${MIN_TRUST_FOR_ALLIANCE} nötig).`};
  }
  if (nation.politicalPower < PP_COST_OFFER_ALLIANCE) {
    return {ok: false, reason: `Nicht genug politische Macht (${PP_COST_OFFER_ALLIANCE} nötig).`};
  }
  nation.politicalPower -= PP_COST_OFFER_ALLIANCE;
  relation.allianceOffer = {
    fromNationId: nationId,
    toNationId: targetNationId,
    createdTick: state.tick,
    expiresTick: state.tick + OFFER_EXPIRE_TICKS,
  };
  pushEvent(state, 'alliance', `${nation.name} bietet ${target.name} ein Bündnis an.`, {
    actorId: nationId,
    targetId: targetNationId,
  });
  return {ok: true};
}

/** Auf ein Bündnisangebot antworten. */
export function respondAlliance(state: GameState, nationId: string, fromNationId: string, accept: boolean): CommandResult {
  const nation = state.nations[nationId];
  const from = state.nations[fromNationId];
  if (!from || !from.active) {
    return {ok: false, reason: 'Angebot ist nicht mehr gültig.'};
  }
  const relation = getRelation(state, nationId, fromNationId);
  const offer = relation.allianceOffer;
  if (!offer || offer.fromNationId !== fromNationId || offer.toNationId !== nationId) {
    return {ok: false, reason: `Kein Bündnisangebot von ${from.name} vorhanden.`};
  }
  relation.allianceOffer = null;
  if (state.tick > offer.expiresTick) {
    return {ok: false, reason: 'Das Bündnisangebot ist abgelaufen.'};
  }
  if (!accept) {
    pushEvent(state, 'alliance', `${nation.name} lehnt das Bündnisangebot von ${from.name} ab.`, {
      actorId: nationId,
      targetId: fromNationId,
    });
    return {ok: true};
  }
  relation.status = 'allied';
  relation.sinceTick = state.tick;
  relation.warStartTick = null;
  relation.betrayal = null;
  relation.peaceOffers = [];
  addTrust(relation, TRUST_ON_ALLIANCE);
  pushEvent(state, 'alliance', `${nation.name} und ${from.name} schließen ein Bündnis.`, {
    actorId: nationId,
    targetId: fromNationId,
  });
  return {ok: true};
}

/**
 * Bündnisbruch starten: kostet politische Macht, senkt das Vertrauen und braucht
 * ALLIANCE_BREAK_PREP_TICKS Vorbereitung. Danach ist das Bündnis aufgelöst (Frieden).
 */
export function breakAlliance(state: GameState, nationId: string, targetNationId: string): CommandResult {
  const nation = state.nations[nationId];
  const target = requireActiveTarget(state, nationId, targetNationId);
  if (typeof target === 'string') {
    return {ok: false, reason: target};
  }
  const relation = getRelation(state, nationId, targetNationId);
  if (relation.status !== 'allied') {
    return {ok: false, reason: `Es besteht kein Bündnis mit ${target.name}.`};
  }
  if (relation.betrayal) {
    return {ok: false, reason: 'Der Bündnisbruch läuft bereits.'};
  }
  if (nation.politicalPower < PP_COST_BREAK_ALLIANCE) {
    return {ok: false, reason: `Nicht genug politische Macht (${PP_COST_BREAK_ALLIANCE} nötig).`};
  }
  nation.politicalPower -= PP_COST_BREAK_ALLIANCE;
  relation.betrayal = {
    byNationId: nationId,
    startedTick: state.tick,
    endsTick: state.tick + ALLIANCE_BREAK_PREP_TICKS,
  };
  addTrust(relation, TRUST_ON_BREAK_ALLIANCE);
  // Strafe: alle anderen Nationen misstrauen dem Bündnisbrecher.
  for (const key of Object.keys(state.relations)) {
    const other = state.relations[key];
    if (other === relation) {
      continue;
    }
    if (other.a === nationId || other.b === nationId) {
      addTrust(other, TRUST_PENALTY_BETRAYAL_OTHERS);
    }
  }
  pushEvent(
    state,
    'betrayal',
    `${nation.name} bereitet den Bruch des Bündnisses mit ${target.name} vor (${ALLIANCE_BREAK_PREP_TICKS} Ticks).`,
    {actorId: nationId, targetId: targetNationId},
  );
  return {ok: true};
}

/** Frieden anbieten. Wer Frieden anbietet, zahlt die Reparationen an den Annehmenden. */
export function offerPeace(state: GameState, nationId: string, targetNationId: string, reparationsPct: number): CommandResult {
  const nation = state.nations[nationId];
  const target = requireActiveTarget(state, nationId, targetNationId);
  if (typeof target === 'string') {
    return {ok: false, reason: target};
  }
  const relation = getRelation(state, nationId, targetNationId);
  if (relation.status !== 'war') {
    return {ok: false, reason: `Mit ${target.name} besteht kein Krieg.`};
  }
  if (!Number.isInteger(reparationsPct) || reparationsPct < 0 || reparationsPct > MAX_REPARATIONS_PCT) {
    return {ok: false, reason: `Reparationen müssen zwischen 0 und ${MAX_REPARATIONS_PCT} % liegen.`};
  }
  if (nation.politicalPower < PP_COST_OFFER_PEACE) {
    return {ok: false, reason: `Nicht genug politische Macht (${PP_COST_OFFER_PEACE} nötig).`};
  }
  nation.politicalPower -= PP_COST_OFFER_PEACE;
  relation.peaceOffers = relation.peaceOffers.filter((offer) => offer.fromNationId !== nationId);
  relation.peaceOffers.push({
    id: nextId(state, 'peace'),
    fromNationId: nationId,
    toNationId: targetNationId,
    reparationsPct,
    createdTick: state.tick,
    expiresTick: state.tick + OFFER_EXPIRE_TICKS,
  });
  const payment = Math.floor((nation.money * reparationsPct) / 100);
  pushEvent(
    state,
    'peace',
    `${nation.name} bietet ${target.name} Frieden an (Reparationen: ${reparationsPct} % = ${payment} Geld).`,
    {actorId: nationId, targetId: targetNationId},
  );
  return {ok: true};
}

/** Auf ein Friedensangebot antworten. Bei Annahme werden die Reparationen sofort gezahlt. */
export function respondPeace(state: GameState, nationId: string, fromNationId: string, accept: boolean): CommandResult {
  const nation = state.nations[nationId];
  const from = state.nations[fromNationId];
  if (!from || !from.active) {
    return {ok: false, reason: 'Angebot ist nicht mehr gültig.'};
  }
  const relation = getRelation(state, nationId, fromNationId);
  const offer = relation.peaceOffers.find((entry) => entry.fromNationId === fromNationId && entry.toNationId === nationId);
  if (!offer) {
    return {ok: false, reason: `Kein Friedensangebot von ${from.name} vorhanden.`};
  }
  relation.peaceOffers = relation.peaceOffers.filter((entry) => entry !== offer);
  if (state.tick > offer.expiresTick) {
    return {ok: false, reason: 'Das Friedensangebot ist abgelaufen.'};
  }
  if (!accept) {
    pushEvent(state, 'peace', `${nation.name} lehnt das Friedensangebot von ${from.name} ab.`, {
      actorId: nationId,
      targetId: fromNationId,
    });
    return {ok: true};
  }
  const amount = Math.floor((from.money * offer.reparationsPct) / 100);
  from.money -= amount;
  nation.money += amount;
  relation.status = 'peace';
  relation.sinceTick = state.tick;
  relation.warStartTick = null;
  relation.truceUntilTick = state.tick + TRUCE_TICKS;
  relation.betrayal = null;
  relation.allianceOffer = null;
  addTrust(relation, TRUST_ON_PEACE);
  const reparationText = amount > 0 ? ` ${from.name} zahlt ${amount} Geld Reparationen an ${nation.name}.` : '';
  pushEvent(state, 'peace', `${from.name} und ${nation.name} schließen Frieden.${reparationText}`, {
    actorId: fromNationId,
    targetId: nationId,
  });
  return {ok: true};
}

/**
 * Annexion: Eine Nation ohne Städte scheidet aus. Der Eroberer bekommt ihr
 * restliches Geld und ihre Mannstärke.
 */
export function annexNation(state: GameState, nationId: string, byNationId: string): void {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return;
  }
  nation.active = false;
  nation.research = null;
  const conqueror = state.nations[byNationId];
  const money = nation.money;
  const manpower = nation.manpower;
  nation.money = 0;
  nation.manpower = 0;
  if (conqueror && conqueror.active) {
    conqueror.money += money;
    conqueror.manpower += manpower;
  }
  for (const key of Object.keys(state.relations)) {
    const relation = state.relations[key];
    if (relation.a !== nationId && relation.b !== nationId) {
      continue;
    }
    relation.status = 'peace';
    relation.allianceOffer = null;
    relation.peaceOffers = [];
    relation.betrayal = null;
    relation.truceUntilTick = 0;
    relation.warStartTick = null;
  }
  pushEvent(state, 'annex', `${conqueror ? conqueror.name : byNationId} annektiert ${nation.name}.`, {
    actorId: byNationId,
    targetId: nationId,
  });
}

/** Laufende Timer: Angebote verfallen, Bündnisbrüche werden nach Ablauf wirksam. */
export function stepDiplomacy(state: GameState): void {
  for (const key of Object.keys(state.relations)) {
    const relation = state.relations[key];
    if (relation.allianceOffer) {
      const offer = relation.allianceOffer;
      if (state.tick > offer.expiresTick || !state.nations[offer.fromNationId]?.active || !state.nations[offer.toNationId]?.active) {
        relation.allianceOffer = null;
      }
    }
    if (relation.peaceOffers.length > 0) {
      relation.peaceOffers = relation.peaceOffers.filter((offer) => state.tick <= offer.expiresTick);
    }
    if (relation.betrayal && state.tick >= relation.betrayal.endsTick) {
      const betrayer = relation.betrayal.byNationId;
      relation.betrayal = null;
      if (relation.status === 'allied') {
        relation.status = 'peace';
        relation.sinceTick = state.tick;
        relation.warStartTick = null;
        relation.truceUntilTick = 0;
        const target = otherNation(relation, betrayer);
        const betrayerNation = state.nations[betrayer];
        const targetNation = state.nations[target];
        pushEvent(
          state,
          'betrayal',
          `${betrayerNation ? betrayerNation.name : betrayer} bricht das Bündnis mit ${targetNation ? targetNation.name : target}.`,
          {actorId: betrayer, targetId: target},
        );
      }
    }
  }
}
