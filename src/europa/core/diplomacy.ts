// Europa-Krone – Diplomatie: Krieg, Nichtangriffspakt, Bündnis, Frieden, Ruf, Bündnisbruch, Annexion.

import type {CommandResult, GameState, NationState, Relation} from './types';
import {nextId, pushEvent} from './types';
import {angriffAbTickFuerSpielstufe, spielstufeAusState} from './spielstufe';
import {
  AI_ALLIED_WAR_START_DAY,
  AI_HELP_REQUEST_TICKS,
  AI_MAX_WARS_ON_TARGET,
  AI_OFFER_COOLDOWN_TICKS,
  AI_WAR_START_DAY,
  KI_ANGEBOT_FRIST_TICKS,
  KI_ANGEBOT_PAUSE_TICKS,
  MIN_TRUST_FOR_TRADE,
  TRADE_COOLDOWN_TICKS,
  TRADE_DURATION_TICKS,
  TRADE_GOLD_PER_DAY,
  TRADE_SIGNING_GOLD,
  TRADE_OFFER_EXPIRE_TICKS,
  type AiStaerke,
  ALLIANCE_BETRAYAL_WAR_TICKS,
  ALLIANCE_BREAK_PREP_TICKS,
  MAX_REPARATIONS_PCT,
  MAX_REPUTATION,
  MIN_REPUTATION,
  MIN_TRUST_FOR_ALLIANCE,
  MIN_TRUST_FOR_PACT,
  OFFER_EXPIRE_TICKS,
  PACT_DURATION_TICKS,
  PEACE_REJECT_COOLDOWN_TICKS,
  PP_COST_ASK_HELP,
  PP_COST_BREAK_ALLIANCE,
  PP_COST_BREAK_PACT,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PACT,
  PP_COST_OFFER_PEACE,
  REPUTATION_ON_BREAK_ALLIANCE,
  REPUTATION_ON_BREAK_PACT,
  REPUTATION_ON_DECLARE_WAR,
  REPUTATION_ON_PACT,
  REPUTATION_ON_PEACE,
  REPUTATION_PEACE_GAIN,
  REPUTATION_STEP_TICKS,
  REPUTATION_WAR_LOSS,
  START_REPUTATION,
  START_TRUST,
  TRUCE_TICKS,
  TRUST_ON_ALLIANCE,
  TRUST_ON_BREAK_ALLIANCE,
  TRUST_ON_BREAK_PACT,
  TRUST_ON_DECLARE_WAR,
  TRUST_ON_PACT,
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

/** Frühester Spieltag, an dem diese KI Krieg führen darf (mit Spielstufe Leicht/Schwer). */
export function aiKriegStartTag(state: GameState, nationId: string): number {
  const basis = AI_WAR_START_DAY[kiStaerke(state, nationId)];
  return angriffAbTickFuerSpielstufe(spielstufeAusState(state), basis);
}

/** Ruf einer Nation (0..100, alte Spielstände ohne Feld starten bei 50). */
export function getReputation(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  const value = nation?.reputation;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return START_REPUTATION;
  }
  return Math.min(MAX_REPUTATION, Math.max(MIN_REPUTATION, Math.round(value)));
}

/** Ändert den Ruf einer Nation und hält ihn in 0..100. */
export function changeReputation(state: GameState, nationId: string, delta: number): number {
  const nation = state.nations[nationId];
  if (!nation || !Number.isFinite(delta)) {
    return getReputation(state, nationId);
  }
  const next = Math.min(MAX_REPUTATION, Math.max(MIN_REPUTATION, Math.round(getReputation(state, nationId) + delta)));
  nation.reputation = next;
  return next;
}

/** Kurzes Wort zum Ruf. */
export function rufWort(ruf: number): string {
  if (ruf >= 80) return 'hoch angesehen';
  if (ruf >= 60) return 'geachtet';
  if (ruf >= 40) return 'neutral';
  if (ruf >= 20) return 'misstrauisch';
  return 'verachtet';
}

/** Kurze Anzeigezeile, z. B. "Ruf: 62 (geachtet)". */
export function rufText(ruf: number): string {
  const wert = Math.min(MAX_REPUTATION, Math.max(MIN_REPUTATION, Math.round(Number.isFinite(ruf) ? ruf : START_REPUTATION)));
  return `Ruf: ${wert} (${rufWort(wert)})`;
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
    pactOffer: null,
    pactUntilTick: 0,
    noPeaceUntilTick: 0,
    peaceCooldownUntilTick: 0,
    allianceCooldownUntilTick: 0,
    pactCooldownUntilTick: 0,
    helpRequestedBy: null,
    helpRequestedUntilTick: 0,
    tradeOffer: null,
    tradeDeal: null,
    tradeCooldownUntilTick: 0,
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
  // Alte Spielstände: fehlende neue Felder mit Standardwerten ergänzen.
  if (!relation.pactOffer) relation.pactOffer = null;
  if (typeof relation.pactUntilTick !== 'number') relation.pactUntilTick = 0;
  if (typeof relation.noPeaceUntilTick !== 'number') relation.noPeaceUntilTick = 0;
  if (typeof relation.peaceCooldownUntilTick !== 'number') relation.peaceCooldownUntilTick = 0;
  if (typeof relation.allianceCooldownUntilTick !== 'number') relation.allianceCooldownUntilTick = 0;
  if (typeof relation.pactCooldownUntilTick !== 'number') relation.pactCooldownUntilTick = 0;
  if (typeof relation.helpRequestedBy !== 'string') relation.helpRequestedBy = null;
  if (typeof relation.helpRequestedUntilTick !== 'number') relation.helpRequestedUntilTick = 0;
  if (relation.tradeOffer === undefined) relation.tradeOffer = null;
  if (relation.tradeDeal === undefined) relation.tradeDeal = null;
  if (typeof relation.tradeCooldownUntilTick !== 'number') relation.tradeCooldownUntilTick = 0;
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

/** Besteht ein gültiger Nichtangriffspakt? */
export function hasPact(state: GameState, a: string, b: string): boolean {
  if (a === b) {
    return false;
  }
  const relation = getRelation(state, a, b);
  return relation.status === 'pact' && (relation.pactUntilTick === 0 || state.tick <= relation.pactUntilTick);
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

/** v7.8: KI-Angebote an den Menschen kommen hoechstens alle KI_ANGEBOT_PAUSE_TICKS Tage. */
export function kiAngebotGesperrt(state: GameState, nationId: string, targetNationId: string): boolean {
  if (!istKiNation(state, nationId) || istKiNation(state, targetNationId)) {
    return false;
  }
  const letzter = state.kiAngebotLetzterTick;
  if (typeof letzter !== 'number' || !Number.isFinite(letzter)) {
    return false;
  }
  return state.tick > letzter && state.tick - letzter < KI_ANGEBOT_PAUSE_TICKS;
}

function merkeKiAngebot(state: GameState, nationId: string, targetNationId: string): void {
  if (istKiNation(state, nationId) && !istKiNation(state, targetNationId)) {
    state.kiAngebotLetzterTick = state.tick;
    state.kiAngebotVonNation = nationId;
  }
}

function angebotFrist(state: GameState, nationId: string, targetNationId: string): number {
  return state.tick + (istKiNation(state, nationId) && !istKiNation(state, targetNationId) ? KI_ANGEBOT_FRIST_TICKS : OFFER_EXPIRE_TICKS);
}

/** Kriegserklärung: kostet politische Macht, nur bei Frieden und nicht in der Waffenruhe. */
export function declareWar(
  state: GameState,
  nationId: string,
  targetNationId: string,
  options: {ignoreAiRules?: boolean} = {},
): CommandResult {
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
  // Abgelaufener Pakt gilt als Frieden; laufender Pakt wird mit Kriegserklärung gebrochen.
  const pactAktiv = relation.status === 'pact' && (relation.pactUntilTick === 0 || state.tick <= relation.pactUntilTick);
  if (relation.status === 'pact' && !pactAktiv) {
    relation.status = 'peace';
    relation.pactUntilTick = 0;
  }
  if (relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick) {
    return {ok: false, reason: `Waffenruhe mit ${target.name} läuft noch bis Tick ${relation.truceUntilTick}.`};
  }
  if (istKiNation(state, nationId) && !options.ignoreAiRules) {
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
  const cost = PP_COST_DECLARE_WAR + (pactAktiv ? PP_COST_BREAK_PACT : 0);
  if (nation.politicalPower < cost) {
    return {
      ok: false,
      reason: pactAktiv
        ? `Nicht genug politische Macht (${cost} nötig: Kriegserklärung ${PP_COST_DECLARE_WAR} + Paktbruch ${PP_COST_BREAK_PACT}).`
        : `Nicht genug politische Macht (${PP_COST_DECLARE_WAR} nötig).`,
    };
  }
  nation.politicalPower -= cost;
  if (pactAktiv) {
    changeReputation(state, nationId, REPUTATION_ON_BREAK_PACT);
    addTrust(relation, TRUST_ON_BREAK_PACT);
    pushEvent(state, 'betrayal', `${nation.name} bricht den Nichtangriffspakt mit ${target.name}.`, {
      actorId: nationId,
      targetId: targetNationId,
    });
  }
  relation.pactOffer = null;
  relation.pactUntilTick = 0;
  relation.status = 'war';
  relation.warStartTick = state.tick;
  relation.sinceTick = state.tick;
  relation.allianceOffer = null;
  relation.peaceOffers = [];
  relation.noPeaceUntilTick = 0;
  relation.helpRequestedBy = null;
  relation.helpRequestedUntilTick = 0;
  relation.tradeOffer = null;
  relation.tradeDeal = null;
  addTrust(relation, TRUST_ON_DECLARE_WAR);
  changeReputation(state, nationId, REPUTATION_ON_DECLARE_WAR);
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
  if (kiAngebotGesperrt(state, nationId, targetNationId)) {
    return {ok: false, reason: 'Angebote kommen hoechstens alle paar Tage.'};
  }
  nation.politicalPower -= PP_COST_OFFER_ALLIANCE;
  relation.allianceOffer = {
    fromNationId: nationId,
    toNationId: targetNationId,
    createdTick: state.tick,
    expiresTick: angebotFrist(state, nationId, targetNationId),
  };
  merkeKiAngebot(state, nationId, targetNationId);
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
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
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
    relation.allianceCooldownUntilTick = state.tick + AI_OFFER_COOLDOWN_TICKS;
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
  relation.pactOffer = null;
  relation.pactUntilTick = 0;
  relation.noPeaceUntilTick = 0;
  relation.truceUntilTick = 0;
  addTrust(relation, TRUST_ON_ALLIANCE);
  pushEvent(state, 'alliance', `${nation.name} und ${from.name} schließen ein Bündnis.`, {
    actorId: nationId,
    targetId: fromNationId,
  });
  return {ok: true};
}

/** Nichtangriffspakt anbieten: 30 Tage kein Krieg, kostet politische Macht. */
export function offerPact(state: GameState, nationId: string, targetNationId: string): CommandResult {
  const nation = state.nations[nationId];
  const target = requireActiveTarget(state, nationId, targetNationId);
  if (typeof target === 'string') {
    return {ok: false, reason: target};
  }
  const relation = getRelation(state, nationId, targetNationId);
  if (relation.status === 'pact') {
    return {ok: false, reason: `Mit ${target.name} besteht bereits ein Nichtangriffspakt.`};
  }
  if (relation.status === 'allied') {
    return {ok: false, reason: `Mit ${target.name} besteht bereits ein Bündnis.`};
  }
  if (relation.status === 'war') {
    return {ok: false, reason: `Mit ${target.name} besteht Krieg. Erst Frieden schließen.`};
  }
  if (relation.pactOffer) {
    return {ok: false, reason: 'Es liegt bereits ein Paktangebot vor.'};
  }
  if (relation.trust < MIN_TRUST_FOR_PACT) {
    return {ok: false, reason: `Vertrauen zu ${target.name} ist zu gering (${Math.round(relation.trust)} von ${MIN_TRUST_FOR_PACT} nötig).`};
  }
  if (nation.politicalPower < PP_COST_OFFER_PACT) {
    return {ok: false, reason: `Nicht genug politische Macht (${PP_COST_OFFER_PACT} nötig).`};
  }
  nation.politicalPower -= PP_COST_OFFER_PACT;
  relation.pactOffer = {
    fromNationId: nationId,
    toNationId: targetNationId,
    createdTick: state.tick,
    expiresTick: angebotFrist(state, nationId, targetNationId),
  };
  pushEvent(state, 'alliance', `${nation.name} bietet ${target.name} einen Nichtangriffspakt an.`, {
    actorId: nationId,
    targetId: targetNationId,
  });
  return {ok: true};
}

/** Auf ein Paktangebot antworten. Bei Annahme gilt der Pakt PACT_DURATION_TICKS Tage. */
export function respondPact(state: GameState, nationId: string, fromNationId: string, accept: boolean): CommandResult {
  const nation = state.nations[nationId];
  const from = state.nations[fromNationId];
  if (!from || !from.active) {
    return {ok: false, reason: 'Angebot ist nicht mehr gültig.'};
  }
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  const relation = getRelation(state, nationId, fromNationId);
  const offer = relation.pactOffer;
  if (!offer || offer.fromNationId !== fromNationId || offer.toNationId !== nationId) {
    return {ok: false, reason: `Kein Paktangebot von ${from.name} vorhanden.`};
  }
  relation.pactOffer = null;
  if (state.tick > offer.expiresTick) {
    return {ok: false, reason: 'Das Paktangebot ist abgelaufen.'};
  }
  if (relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick) {
    return {ok: false, reason: `Waffenruhe mit ${from.name} läuft noch.`};
  }
  if (!accept) {
    relation.pactCooldownUntilTick = state.tick + AI_OFFER_COOLDOWN_TICKS;
    pushEvent(state, 'alliance', `${nation.name} lehnt den Nichtangriffspakt mit ${from.name} ab.`, {
      actorId: nationId,
      targetId: fromNationId,
    });
    return {ok: true};
  }
  relation.status = 'pact';
  relation.sinceTick = state.tick;
  relation.warStartTick = null;
  relation.pactUntilTick = state.tick + PACT_DURATION_TICKS;
  relation.betrayal = null;
  relation.allianceOffer = null;
  relation.peaceOffers = [];
  addTrust(relation, TRUST_ON_PACT);
  changeReputation(state, nationId, REPUTATION_ON_PACT);
  changeReputation(state, fromNationId, REPUTATION_ON_PACT);
  pushEvent(state, 'alliance', `${nation.name} und ${from.name} schließen einen Nichtangriffspakt (${PACT_DURATION_TICKS} Tage).`, {
    actorId: nationId,
    targetId: fromNationId,
  });
  return {ok: true};
}

/** Nichtangriffspakt vorzeitig brechen: kostet Macht und Ruf. */
export function breakPact(state: GameState, nationId: string, targetNationId: string): CommandResult {
  const nation = state.nations[nationId];
  const target = requireActiveTarget(state, nationId, targetNationId);
  if (typeof target === 'string') {
    return {ok: false, reason: target};
  }
  const relation = getRelation(state, nationId, targetNationId);
  if (relation.status !== 'pact') {
    return {ok: false, reason: `Es besteht kein Nichtangriffspakt mit ${target.name}.`};
  }
  if (nation.politicalPower < PP_COST_BREAK_PACT) {
    return {ok: false, reason: `Nicht genug politische Macht (${PP_COST_BREAK_PACT} nötig).`};
  }
  nation.politicalPower -= PP_COST_BREAK_PACT;
  relation.status = 'peace';
  relation.sinceTick = state.tick;
  relation.pactUntilTick = 0;
  relation.pactOffer = null;
  addTrust(relation, TRUST_ON_BREAK_PACT);
  changeReputation(state, nationId, REPUTATION_ON_BREAK_PACT);
  pushEvent(state, 'betrayal', `${nation.name} bricht den Nichtangriffspakt mit ${target.name}.`, {
    actorId: nationId,
    targetId: targetNationId,
  });
  return {ok: true};
}

/** v7.8: Handelsabkommen anbieten: beide Seiten bekommen Gold pro Tag, befristet. */
export function offerTrade(state: GameState, nationId: string, targetNationId: string): CommandResult {
  const nation = state.nations[nationId];
  const target = requireActiveTarget(state, nationId, targetNationId);
  if (typeof target === 'string') {
    return {ok: false, reason: target};
  }
  const relation = getRelation(state, nationId, targetNationId);
  if (relation.status === 'war') {
    return {ok: false, reason: `Mit ${target.name} besteht Krieg. Erst Frieden schließen.`};
  }
  if (relation.tradeDeal) {
    return {ok: false, reason: `Mit ${target.name} besteht bereits ein Handelsabkommen.`};
  }
  if (relation.tradeOffer) {
    return {ok: false, reason: 'Es liegt bereits ein Handelsangebot vor.'};
  }
  if (relation.trust < MIN_TRUST_FOR_TRADE) {
    return {ok: false, reason: `Vertrauen zu ${target.name} ist zu gering (${Math.round(relation.trust)} von ${MIN_TRUST_FOR_TRADE} nötig).`};
  }
  if (relation.tradeCooldownUntilTick > state.tick) {
    return {ok: false, reason: `Handelsangebote mit ${target.name} erst wieder ab Tag ${relation.tradeCooldownUntilTick + 1}.`};
  }
  if (kiAngebotGesperrt(state, nationId, targetNationId)) {
    return {ok: false, reason: 'Angebote kommen hoechstens alle paar Tage.'};
  }
  relation.tradeOffer = {
    id: nextId(state, 'trade'),
    fromNationId: nationId,
    toNationId: targetNationId,
    goldPerDay: TRADE_GOLD_PER_DAY,
    createdTick: state.tick,
    expiresTick: state.tick + (istKiNation(state, nationId) && !istKiNation(state, targetNationId) ? KI_ANGEBOT_FRIST_TICKS : TRADE_OFFER_EXPIRE_TICKS),
  };
  pushEvent(
    state,
    'economy',
    `${nation.name} bietet ${target.name} ein Handelsabkommen an: +${TRADE_SIGNING_GOLD} Gold sofort und +${TRADE_GOLD_PER_DAY} Gold pro Tag für ${TRADE_DURATION_TICKS} Tage.`,
    {actorId: nationId, targetId: targetNationId, wichtigkeit: 'mittel'},
  );
  return {ok: true};
}

/** v7.8: Auf ein Handelsangebot antworten. Bei Annahme startet das Abkommen. */
export function respondTrade(state: GameState, nationId: string, fromNationId: string, accept: boolean): CommandResult {
  const nation = state.nations[nationId];
  const from = state.nations[fromNationId];
  if (!from || !from.active) {
    return {ok: false, reason: 'Angebot ist nicht mehr gültig.'};
  }
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  const relation = getRelation(state, nationId, fromNationId);
  const offer = relation.tradeOffer;
  if (!offer || offer.fromNationId !== fromNationId || offer.toNationId !== nationId) {
    return {ok: false, reason: `Kein Handelsangebot von ${from.name} vorhanden.`};
  }
  relation.tradeOffer = null;
  if (state.tick > offer.expiresTick) {
    return {ok: false, reason: 'Das Handelsangebot ist abgelaufen.'};
  }
  if (!accept) {
    relation.tradeCooldownUntilTick = state.tick + TRADE_COOLDOWN_TICKS;
    pushEvent(state, 'economy', `${nation.name} lehnt das Handelsabkommen von ${from.name} ab.`, {
      actorId: nationId,
      targetId: fromNationId,
      wichtigkeit: 'mittel',
    });
    return {ok: true};
  }
  if (relation.status === 'war') {
    return {ok: false, reason: `Mit ${from.name} besteht Krieg.`};
  }
  relation.tradeDeal = {
    id: nextId(state, 'deal'),
    fromNationId: fromNationId,
    toNationId: nationId,
    goldPerDay: offer.goldPerDay,
    createdTick: state.tick,
    endsTick: state.tick + TRADE_DURATION_TICKS,
  };
  // v9.0: Der Handel wirkt sofort – beide Seiten bekommen das Handelsgold für den ersten Tag gutgeschrieben.
  from.money += TRADE_SIGNING_GOLD;
  nation.money += TRADE_SIGNING_GOLD;
  relation.tradeCooldownUntilTick = state.tick + TRADE_COOLDOWN_TICKS;
  pushEvent(
    state,
    'economy',
    `${from.name} und ${nation.name} schließen ein Handelsabkommen: +${TRADE_SIGNING_GOLD} Gold sofort und +${offer.goldPerDay} Gold pro Tag für ${TRADE_DURATION_TICKS} Tage.`,
    {actorId: fromNationId, targetId: nationId, wichtigkeit: 'hoch'},
  );
  return {ok: true};
}

/** v7.8: Laufendes Handelsabkommen einer Nation (fuer Einkommen und Anzeige). */
export function aktiveHandelsabkommen(state: GameState, nationId: string): {name: string; partnerId: string; goldPerDay: number; restTage: number}[] {
  const liste: {name: string; partnerId: string; goldPerDay: number; restTage: number}[] = [];
  for (const key of Object.keys(state.relations).sort()) {
    const relation = state.relations[key];
    if (relation.a !== nationId && relation.b !== nationId) continue;
    if (!relation.tradeDeal) continue;
    const deal = relation.tradeDeal;
    if (state.tick >= deal.endsTick) continue;
    const partnerId = relation.a === nationId ? relation.b : relation.a;
    const partner = state.nations[partnerId];
    if (!partner || !partner.active) continue;
    liste.push({
      name: partner.name,
      partnerId,
      goldPerDay: deal.goldPerDay,
      restTage: Math.max(0, deal.endsTick - state.tick),
    });
  }
  return liste;
}

/** Um Bündnis-Hilfe bitten: kostet Macht, der Verbündete hilft danach im Krieg. */
export function askAllianceHelp(state: GameState, nationId: string, targetNationId: string): CommandResult {
  const nation = state.nations[nationId];
  const target = requireActiveTarget(state, nationId, targetNationId);
  if (typeof target === 'string') {
    return {ok: false, reason: target};
  }
  const relation = getRelation(state, nationId, targetNationId);
  if (relation.status !== 'allied') {
    return {ok: false, reason: `Mit ${target.name} besteht kein Bündnis.`};
  }
  if (relation.helpRequestedBy === nationId && relation.helpRequestedUntilTick > state.tick) {
    return {ok: false, reason: `${target.name} hilft bereits (bis Tick ${relation.helpRequestedUntilTick}).`};
  }
  if (nation.politicalPower < PP_COST_ASK_HELP) {
    return {ok: false, reason: `Nicht genug politische Macht (${PP_COST_ASK_HELP} nötig).`};
  }
  nation.politicalPower -= PP_COST_ASK_HELP;
  relation.helpRequestedBy = nationId;
  relation.helpRequestedUntilTick = state.tick + AI_HELP_REQUEST_TICKS;
  pushEvent(state, 'alliance', `${nation.name} bittet ${target.name} um Hilfe.`, {
    actorId: nationId,
    targetId: targetNationId,
  });
  return {ok: true};
}

/**
 * Bündnisbruch starten: kostet politische Macht, senkt das Vertrauen und den Ruf und braucht
 * ALLIANCE_BREAK_PREP_TICKS Vorbereitung. Danach ist Krieg: der Verratene kämpft
 * ALLIANCE_BETRAYAL_WAR_TICKS Tage ohne Friedensangebot.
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
  // v9.0: Bündnis kündigen wirkt sofort und sichtbar: Bündnis endet, Verbündeter hilft nicht mehr,
  // Handel mit ihm endet, Vertrauen und Ruf sinken. Kein 60-Tage-Wartezustand mehr.
  relation.status = 'peace';
  relation.sinceTick = state.tick;
  relation.warStartTick = null;
  relation.betrayal = null;
  relation.allianceOffer = null;
  relation.truceUntilTick = 0;
  relation.helpRequestedBy = null;
  relation.helpRequestedUntilTick = 0;
  relation.tradeOffer = null;
  relation.tradeDeal = null;
  addTrust(relation, TRUST_ON_BREAK_ALLIANCE);
  changeReputation(state, nationId, REPUTATION_ON_BREAK_ALLIANCE);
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
    `${nation.name} kündigt das Bündnis mit ${target.name} mit sofortiger Wirkung.`,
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
  if (relation.noPeaceUntilTick > state.tick) {
    return {
      ok: false,
      reason: `Kein Friedensangebot mit ${target.name} möglich (erst ab Tick ${relation.noPeaceUntilTick}).`,
    };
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
    expiresTick: angebotFrist(state, nationId, targetNationId),
  });
  merkeKiAngebot(state, nationId, targetNationId);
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
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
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
  if (relation.noPeaceUntilTick > state.tick) {
    return {
      ok: false,
      reason: `Kein Friedensangebot mit ${from.name} möglich (erst ab Tick ${relation.noPeaceUntilTick}).`,
    };
  }
  if (!accept) {
    relation.peaceCooldownUntilTick = Math.max(relation.peaceCooldownUntilTick, state.tick + PEACE_REJECT_COOLDOWN_TICKS);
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
  relation.pactOffer = null;
  relation.pactUntilTick = 0;
  relation.noPeaceUntilTick = 0;
  relation.helpRequestedBy = null;
  relation.helpRequestedUntilTick = 0;
  addTrust(relation, TRUST_ON_PEACE);
  changeReputation(state, nationId, REPUTATION_ON_PEACE);
  changeReputation(state, fromNationId, REPUTATION_ON_PEACE);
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
    relation.pactOffer = null;
    relation.pactUntilTick = 0;
    relation.peaceOffers = [];
    relation.betrayal = null;
    relation.truceUntilTick = 0;
    relation.warStartTick = null;
    relation.noPeaceUntilTick = 0;
    relation.helpRequestedBy = null;
    relation.helpRequestedUntilTick = 0;
    relation.tradeOffer = null;
    relation.tradeDeal = null;
  }
  pushEvent(state, 'annex', `${conqueror ? conqueror.name : byNationId} annektiert ${nation.name}.`, {
    actorId: byNationId,
    targetId: nationId,
  });
}

/** Laufende Timer: Angebote verfallen, Pakte laufen aus, Bündnisbrüche werden wirksam, Ruf ändert sich. */
export function stepDiplomacy(state: GameState): void {
  for (const key of Object.keys(state.relations)) {
    const relation = state.relations[key];
    if (relation.allianceOffer) {
      const offer = relation.allianceOffer;
      if (state.tick > offer.expiresTick || !state.nations[offer.fromNationId]?.active || !state.nations[offer.toNationId]?.active) {
        relation.allianceOffer = null;
        relation.allianceCooldownUntilTick = Math.max(relation.allianceCooldownUntilTick, state.tick + AI_OFFER_COOLDOWN_TICKS);
      }
    }
    if (relation.pactOffer) {
      const offer = relation.pactOffer;
      if (state.tick > offer.expiresTick || !state.nations[offer.fromNationId]?.active || !state.nations[offer.toNationId]?.active) {
        relation.pactOffer = null;
        relation.pactCooldownUntilTick = Math.max(relation.pactCooldownUntilTick, state.tick + AI_OFFER_COOLDOWN_TICKS);
      }
    }
    if (relation.peaceOffers.length > 0) {
      const vorher = relation.peaceOffers.length;
      relation.peaceOffers = relation.peaceOffers.filter((offer) => state.tick <= offer.expiresTick);
      if (relation.peaceOffers.length < vorher) {
        relation.peaceCooldownUntilTick = Math.max(relation.peaceCooldownUntilTick, state.tick + AI_OFFER_COOLDOWN_TICKS);
      }
    }
    if (relation.tradeOffer) {
      const offer = relation.tradeOffer;
      if (state.tick > offer.expiresTick || !state.nations[offer.fromNationId]?.active || !state.nations[offer.toNationId]?.active) {
        relation.tradeOffer = null;
        relation.tradeCooldownUntilTick = Math.max(relation.tradeCooldownUntilTick, state.tick + TRADE_COOLDOWN_TICKS);
      }
    }
    if (relation.tradeDeal && state.tick >= relation.tradeDeal.endsTick) {
      const a = state.nations[relation.a];
      const b = state.nations[relation.b];
      relation.tradeDeal = null;
      relation.tradeCooldownUntilTick = Math.max(relation.tradeCooldownUntilTick, state.tick + TRADE_COOLDOWN_TICKS);
      pushEvent(
        state,
        'economy',
        `Das Handelsabkommen zwischen ${a ? a.name : relation.a} und ${b ? b.name : relation.b} ist ausgelaufen.`,
        {actorId: relation.a, targetId: relation.b, wichtigkeit: 'mittel'},
      );
    }
    if (relation.helpRequestedUntilTick > 0 && state.tick > relation.helpRequestedUntilTick) {
      relation.helpRequestedBy = null;
      relation.helpRequestedUntilTick = 0;
    }
    if (relation.status === 'pact' && relation.pactUntilTick > 0 && state.tick >= relation.pactUntilTick) {
      const a = state.nations[relation.a];
      const b = state.nations[relation.b];
      relation.status = 'peace';
      relation.sinceTick = state.tick;
      relation.pactUntilTick = 0;
      pushEvent(
        state,
        'info',
        `Der Nichtangriffspakt zwischen ${a ? a.name : relation.a} und ${b ? b.name : relation.b} läuft aus.`,
      );
    }
    if (relation.betrayal && state.tick >= relation.betrayal.endsTick) {
      const betrayer = relation.betrayal.byNationId;
      relation.betrayal = null;
      if (relation.status === 'allied') {
        // Nur noch für alte Spielstände mit laufendem Bündnisbruch: Der Bruch wird jetzt sofort vollzogen.
        const target = otherNation(relation, betrayer);
        const betrayerNation = state.nations[betrayer];
        const targetNation = state.nations[target];
        relation.status = 'war';
        relation.sinceTick = state.tick;
        relation.warStartTick = state.tick;
        relation.truceUntilTick = 0;
        relation.pactUntilTick = 0;
        relation.pactOffer = null;
        relation.allianceOffer = null;
        relation.peaceOffers = [];
        relation.noPeaceUntilTick = state.tick + ALLIANCE_BETRAYAL_WAR_TICKS;
        relation.helpRequestedBy = null;
        relation.helpRequestedUntilTick = 0;
        relation.tradeOffer = null;
        relation.tradeDeal = null;
        pushEvent(
          state,
          'betrayal',
          `${betrayerNation ? betrayerNation.name : betrayer} bricht das Bündnis mit ${targetNation ? targetNation.name : target}.`,
          {actorId: betrayer, targetId: target},
        );
        pushEvent(
          state,
          'war',
          `${targetNation ? targetNation.name : target} führt ${ALLIANCE_BETRAYAL_WAR_TICKS} Tage Krieg gegen ${betrayerNation ? betrayerNation.name : betrayer} ohne Friedensangebot.`,
          {actorId: target, targetId: betrayer},
        );
      }
    }
  }

  // Ruf: friedlich bleiben hebt ihn, Kriege und laufende Verrätereien senken ihn.
  if (state.tick % REPUTATION_STEP_TICKS === 0) {
    for (const nation of Object.values(state.nations)) {
      if (!nation.active) {
        continue;
      }
      let imKrieg = false;
      let verraet = false;
      for (const relation of Object.values(state.relations)) {
        if (relation.a !== nation.id && relation.b !== nation.id) {
          continue;
        }
        if (relation.status === 'war' && state.nations[otherNation(relation, nation.id)]?.active) {
          imKrieg = true;
        }
        if (relation.betrayal && relation.betrayal.byNationId === nation.id) {
          verraet = true;
        }
      }
      if (imKrieg) {
        changeReputation(state, nation.id, -REPUTATION_WAR_LOSS);
      } else if (!verraet) {
        changeReputation(state, nation.id, REPUTATION_PEACE_GAIN);
      }
    }
  }
}
