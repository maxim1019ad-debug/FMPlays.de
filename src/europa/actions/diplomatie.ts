// Europa-Krone – Aktionen für Diplomatie: Möglichkeiten prüfen, Befehle bauen.
// Reine Logik ohne DOM. Prüfungen entsprechen den Regeln in core/diplomatie.ts.
import type {Command, GameState, RelationStatus} from '../core/types';
import {
  MAX_REPARATIONS_PCT,
  MIN_TRUST_FOR_ALLIANCE,
  MIN_TRUST_FOR_PACT,
  MIN_TRUST_FOR_TRADE,
  TRADE_GOLD_PER_DAY,
  PP_COST_ASK_HELP,
  PP_COST_BREAK_ALLIANCE,
  PP_COST_BREAK_PACT,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PACT,
  PP_COST_OFFER_PEACE,
} from '../core/balance';
import {getRelation} from '../core/diplomacy';

export interface AktionMoeglichkeit {
  enabled: boolean;
  reason: string | null;
}

export interface FriedensAngebot {
  fromNationId: string;
  toNationId: string;
  reparationsPct: number;
  expiresTick: number;
  eingehend: boolean;
}

export interface FriedenInfo extends AktionMoeglichkeit {
  imKrieg: boolean;
  /** Eigene Reparatur-Obergrenze für den Regler (0..75). */
  maxProzent: number;
  /** Zuletzt von mir gemachtes Angebot (falls vorhanden). */
  eigenesAngebot: FriedensAngebot | null;
  /** Angebot des Gegenübers, auf das ich antworten kann. */
  eingehendesAngebot: FriedensAngebot | null;
  annehmen: AktionMoeglichkeit;
  ablehnen: AktionMoeglichkeit;
  /** Bis zu diesem Tick ist kein Friedensangebot erlaubt (0 = frei). */
  keinFriedenBisTick: number;
}

export interface BuendnisInfo extends AktionMoeglichkeit {
  angebotVonMir: boolean;
  angebotVomGegenueber: boolean;
  angebotLaeuftBisTick: number | null;
  annehmen: AktionMoeglichkeit;
  ablehnen: AktionMoeglichkeit;
  /** Verbündet: um Hilfe bitten (kostet Macht). */
  hilfe: AktionMoeglichkeit;
  hilftBisTick: number;
  bricht: AktionMoeglichkeit;
}

export interface PaktInfo extends AktionMoeglichkeit {
  aktiv: boolean;
  aktivBisTick: number | null;
  angebotVonMir: boolean;
  angebotVomGegenueber: boolean;
  angebotLaeuftBisTick: number | null;
  annehmen: AktionMoeglichkeit;
  ablehnen: AktionMoeglichkeit;
  brechen: AktionMoeglichkeit;
}

export interface HandelInfo extends AktionMoeglichkeit {
  angebotVonMir: boolean;
  angebotVomGegenueber: boolean;
  angebotLaeuftBisTick: number | null;
  annehmen: AktionMoeglichkeit;
  ablehnen: AktionMoeglichkeit;
  aktiv: boolean;
  goldProTag: number;
  laeuftBisTick: number | null;
}

export interface NationDiplomatie {
  landId: string;
  name: string;
  color: string;
  status: RelationStatus;
  trust: number;
  ausgeschieden: boolean;
  /** v7.8: Laufende Waffenruhe (0 = keine). */
  waffenruheBisTick: number;
  krieg: AktionMoeglichkeit;
  frieden: FriedenInfo;
  buendnis: BuendnisInfo;
  pakt: PaktInfo;
  handel: HandelInfo;
}

function zielPruefen(state: GameState, nationId: string, targetId: string): string | null {
  if (!state.nations[nationId] || !state.nations[nationId].active) {
    return 'Nation ist nicht aktiv.';
  }
  if (targetId === nationId) {
    return 'Eine Nation kann nicht mit sich selbst verhandeln.';
  }
  const target = state.nations[targetId];
  if (!target) {
    return 'Ziel-Land existiert nicht.';
  }
  if (!target.active) {
    return `${target.name} ist ausgeschieden.`;
  }
  return null;
}

/** Kriegserklärung: nur bei Frieden, nicht in der Waffenruhe und mit genug politischer Macht. */
export function kriegMoeglichkeit(state: GameState, nationId: string, targetId: string): AktionMoeglichkeit {
  const fehler = zielPruefen(state, nationId, targetId);
  if (fehler) return {enabled: false, reason: fehler};
  const nation = state.nations[nationId];
  const target = state.nations[targetId];
  const relation = getRelation(state, nationId, targetId);
  if (relation.status === 'war') {
    return {enabled: false, reason: `Es besteht bereits Krieg mit ${target.name}.`};
  }
  if (relation.status === 'allied') {
    return {enabled: false, reason: `Mit ${target.name} besteht ein Bündnis. Bündnis zuerst brechen.`};
  }
  if (relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick) {
    return {enabled: false, reason: `Waffenruhe mit ${target.name} läuft noch bis Tick ${relation.truceUntilTick}.`};
  }
  const pactAktiv = relation.status === 'pact' && (relation.pactUntilTick === 0 || state.tick <= relation.pactUntilTick);
  const cost = PP_COST_DECLARE_WAR + (pactAktiv ? PP_COST_BREAK_PACT : 0);
  if (nation.politicalPower < cost) {
    return {
      enabled: false,
      reason: pactAktiv
        ? `Nicht genug politische Macht (${cost} nötig: Kriegserklärung ${PP_COST_DECLARE_WAR} + Paktbruch ${PP_COST_BREAK_PACT}).`
        : `Nicht genug politische Macht (${PP_COST_DECLARE_WAR} nötig).`,
    };
  }
  if (pactAktiv) {
    return {enabled: true, reason: null};
  }
  return {enabled: true, reason: null};
}

/** Friedensangebot: nur im Krieg, mit genug politischer Macht und Reparationen 0..75 %. */
export function friedenMoeglichkeit(
  state: GameState,
  nationId: string,
  targetId: string,
  reparationsPct = 0,
): AktionMoeglichkeit {
  const fehler = zielPruefen(state, nationId, targetId);
  if (fehler) return {enabled: false, reason: fehler};
  const nation = state.nations[nationId];
  const target = state.nations[targetId];
  const relation = getRelation(state, nationId, targetId);
  if (relation.status !== 'war') {
    return {enabled: false, reason: `Mit ${target.name} besteht kein Krieg.`};
  }
  if (relation.noPeaceUntilTick > state.tick) {
    return {enabled: false, reason: `Kein Friedensangebot mit ${target.name} möglich (erst ab Tick ${relation.noPeaceUntilTick}).`};
  }
  if (!Number.isInteger(reparationsPct) || reparationsPct < 0 || reparationsPct > MAX_REPARATIONS_PCT) {
    return {enabled: false, reason: `Reparationen müssen zwischen 0 und ${MAX_REPARATIONS_PCT} % liegen.`};
  }
  if (nation.politicalPower < PP_COST_OFFER_PEACE) {
    return {enabled: false, reason: `Nicht genug politische Macht (${PP_COST_OFFER_PEACE} nötig).`};
  }
  return {enabled: true, reason: null};
}

/** Bündnisangebot: nur im Frieden, ohne laufendes Angebot, mit genug Vertrauen und Macht. */
export function buendnisMoeglichkeit(state: GameState, nationId: string, targetId: string): AktionMoeglichkeit {
  const fehler = zielPruefen(state, nationId, targetId);
  if (fehler) return {enabled: false, reason: fehler};
  const nation = state.nations[nationId];
  const target = state.nations[targetId];
  const relation = getRelation(state, nationId, targetId);
  if (relation.status === 'allied') {
    return {enabled: false, reason: `Mit ${target.name} besteht bereits ein Bündnis.`};
  }
  if (relation.status === 'war') {
    return {enabled: false, reason: `Mit ${target.name} besteht Krieg. Erst Frieden schließen.`};
  }
  if (relation.allianceOffer) {
    return {enabled: false, reason: 'Es liegt bereits ein Bündnisangebot vor.'};
  }
  if (relation.trust < MIN_TRUST_FOR_ALLIANCE) {
    return {
      enabled: false,
      reason: `Vertrauen zu ${target.name} ist zu gering (${Math.round(relation.trust)} von ${MIN_TRUST_FOR_ALLIANCE} nötig).`,
    };
  }
  if (nation.politicalPower < PP_COST_OFFER_ALLIANCE) {
    return {enabled: false, reason: `Nicht genug politische Macht (${PP_COST_OFFER_ALLIANCE} nötig).`};
  }
  return {enabled: true, reason: null};
}

/** Nichtangriffspakt anbieten: nur im Frieden, mit genug Vertrauen und Macht. */
export function paktMoeglichkeit(state: GameState, nationId: string, targetId: string): AktionMoeglichkeit {
  const fehler = zielPruefen(state, nationId, targetId);
  if (fehler) return {enabled: false, reason: fehler};
  const nation = state.nations[nationId];
  const target = state.nations[targetId];
  const relation = getRelation(state, nationId, targetId);
  if (relation.status === 'pact') {
    return {enabled: false, reason: `Mit ${target.name} besteht bereits ein Nichtangriffspakt.`};
  }
  if (relation.status === 'allied') {
    return {enabled: false, reason: `Mit ${target.name} besteht bereits ein Bündnis.`};
  }
  if (relation.status === 'war') {
    return {enabled: false, reason: `Mit ${target.name} besteht Krieg. Erst Frieden schließen.`};
  }
  if (relation.pactOffer) {
    return {enabled: false, reason: 'Es liegt bereits ein Paktangebot vor.'};
  }
  if (relation.trust < MIN_TRUST_FOR_PACT) {
    return {
      enabled: false,
      reason: `Vertrauen zu ${target.name} ist zu gering (${Math.round(relation.trust)} von ${MIN_TRUST_FOR_PACT} nötig).`,
    };
  }
  if (nation.politicalPower < PP_COST_OFFER_PACT) {
    return {enabled: false, reason: `Nicht genug politische Macht (${PP_COST_OFFER_PACT} nötig).`};
  }
  return {enabled: true, reason: null};
}

/** v7.8: Handelsabkommen anbieten: im Frieden, mit etwas Vertrauen, ohne laufendes Abkommen. */
export function handelMoeglichkeit(state: GameState, nationId: string, targetId: string): AktionMoeglichkeit {
  const fehler = zielPruefen(state, nationId, targetId);
  if (fehler) return {enabled: false, reason: fehler};
  const target = state.nations[targetId];
  const relation = getRelation(state, nationId, targetId);
  if (relation.status === 'war') {
    return {enabled: false, reason: `Mit ${target.name} besteht Krieg. Erst Frieden schließen.`};
  }
  if (relation.tradeDeal) {
    return {enabled: false, reason: `Mit ${target.name} besteht bereits ein Handelsabkommen.`};
  }
  if (relation.tradeOffer) {
    return {enabled: false, reason: 'Es liegt bereits ein Handelsangebot vor.'};
  }
  if (relation.trust < MIN_TRUST_FOR_TRADE) {
    return {enabled: false, reason: `Vertrauen zu ${target.name} ist zu gering (${Math.round(relation.trust)} von ${MIN_TRUST_FOR_TRADE} nötig).`};
  }
  if (relation.tradeCooldownUntilTick > state.tick) {
    return {enabled: false, reason: `Handelsangebot erst wieder ab Tag ${relation.tradeCooldownUntilTick + 1}.`};
  }
  return {enabled: true, reason: null};
}

/** Vollständige Diplomatie-Anzeige für ein Ziel-Land. */
export function diplomatieFuerLand(state: GameState, nationId: string, targetId: string): NationDiplomatie {
  const target = state.nations[targetId];
  const nation = state.nations[nationId];
  const relation = getRelation(state, nationId, targetId);
  const ausgeschieden = !target || !target.active;

  const krieg = kriegMoeglichkeit(state, nationId, targetId);

  // Frieden
  const friedenBasis = friedenMoeglichkeit(state, nationId, targetId, 0);
  const eingehend = relation.peaceOffers.find((offer) => offer.fromNationId === targetId && offer.toNationId === nationId);
  const eigen = relation.peaceOffers.find((offer) => offer.fromNationId === nationId && offer.toNationId === targetId);
  const frieden: FriedenInfo = {
    ...friedenBasis,
    imKrieg: relation.status === 'war',
    maxProzent: MAX_REPARATIONS_PCT,
    eigenesAngebot: eigen
      ? {
          fromNationId: eigen.fromNationId,
          toNationId: eigen.toNationId,
          reparationsPct: eigen.reparationsPct,
          expiresTick: eigen.expiresTick,
          eingehend: false,
        }
      : null,
    eingehendesAngebot: eingehend
      ? {
          fromNationId: eingehend.fromNationId,
          toNationId: eingehend.toNationId,
          reparationsPct: eingehend.reparationsPct,
          expiresTick: eingehend.expiresTick,
          eingehend: true,
        }
      : null,
    annehmen: eingehend
      ? {enabled: true, reason: null}
      : {enabled: false, reason: 'Kein Friedensangebot vorhanden.'},
    ablehnen: eingehend
      ? {enabled: true, reason: null}
      : {enabled: false, reason: 'Kein Friedensangebot vorhanden.'},
    keinFriedenBisTick: relation.noPeaceUntilTick > state.tick ? relation.noPeaceUntilTick : 0,
  };

  // Bündnis
  const buendnisBasis = buendnisMoeglichkeit(state, nationId, targetId);
  const offer = relation.allianceOffer;
  const angebotVonMir = Boolean(offer && offer.fromNationId === nationId && offer.toNationId === targetId);
  const angebotVomGegenueber = Boolean(offer && offer.fromNationId === targetId && offer.toNationId === nationId);
  const abgelaufen = Boolean(offer && state.tick > offer.expiresTick);
  const antwortMoeglich = angebotVomGegenueber && !abgelaufen;
  const buendnis: BuendnisInfo = {
    ...buendnisBasis,
    angebotVonMir,
    angebotVomGegenueber,
    angebotLaeuftBisTick: offer ? offer.expiresTick : null,
    annehmen: antwortMoeglich
      ? {enabled: true, reason: null}
      : {enabled: false, reason: angebotVomGegenueber ? 'Das Bündnisangebot ist abgelaufen.' : 'Kein Bündnisangebot vorhanden.'},
    ablehnen: antwortMoeglich
      ? {enabled: true, reason: null}
      : {enabled: false, reason: angebotVomGegenueber ? 'Das Bündnisangebot ist abgelaufen.' : 'Kein Bündnisangebot vorhanden.'},
    hilfe: {enabled: false, reason: 'Nur mit Bündnis möglich.'},
    hilftBisTick: 0,
    bricht: {enabled: false, reason: 'Es besteht kein Bündnis.'},
  };
  if (angebotVonMir && offer) {
    buendnis.enabled = false;
    buendnis.reason = `Angebot läuft bereits (bis Tick ${offer.expiresTick}).`;
  }
  if (angebotVomGegenueber) {
    buendnis.enabled = false;
    buendnis.reason = abgelaufen
      ? 'Das Bündnisangebot ist abgelaufen.'
      : `${target ? target.name : targetId} hat ein Bündnisangebot geschickt. Bitte annehmen oder ablehnen.`;
  }
  const istVerbuendet = relation.status === 'allied';
  let hilfeMoeglich: AktionMoeglichkeit = {enabled: false, reason: 'Nur mit Bündnis möglich.'};
  if (istVerbuendet) {
    if (relation.helpRequestedBy === nationId && relation.helpRequestedUntilTick > state.tick) {
      hilfeMoeglich = {enabled: false, reason: `${infoOderName(target, targetId)} hilft bereits (bis Tick ${relation.helpRequestedUntilTick}).`};
    } else if (nation.politicalPower < PP_COST_ASK_HELP) {
      hilfeMoeglich = {enabled: false, reason: `Nicht genug politische Macht (${PP_COST_ASK_HELP} nötig).`};
    } else {
      hilfeMoeglich = {enabled: true, reason: null};
    }
  }
  buendnis.hilfe = hilfeMoeglich;
  buendnis.hilftBisTick = relation.helpRequestedBy === nationId && relation.helpRequestedUntilTick > state.tick ? relation.helpRequestedUntilTick : 0;
  buendnis.bricht = istVerbuendet
    ? relation.betrayal
      ? {enabled: false, reason: 'Der Bündnisbruch läuft bereits.'}
      : nation.politicalPower < PP_COST_BREAK_ALLIANCE
        ? {enabled: false, reason: `Nicht genug politische Macht (${PP_COST_BREAK_ALLIANCE} nötig).`}
        : {enabled: true, reason: null}
    : {enabled: false, reason: 'Es besteht kein Bündnis.'};

  // Nichtangriffspakt
  const paktBasis = paktMoeglichkeit(state, nationId, targetId);
  const paktOffer = relation.pactOffer;
  const paktVonMir = Boolean(paktOffer && paktOffer.fromNationId === nationId && paktOffer.toNationId === targetId);
  const paktVomGegenueber = Boolean(paktOffer && paktOffer.fromNationId === targetId && paktOffer.toNationId === nationId);
  const paktAbgelaufen = Boolean(paktOffer && state.tick > paktOffer.expiresTick);
  const paktAntwort = paktVomGegenueber && !paktAbgelaufen;
  const paktAktiv = relation.status === 'pact' && (relation.pactUntilTick === 0 || state.tick <= relation.pactUntilTick);
  const pakt: PaktInfo = {
    ...paktBasis,
    aktiv: paktAktiv,
    aktivBisTick: paktAktiv && relation.pactUntilTick > 0 ? relation.pactUntilTick : null,
    angebotVonMir: paktVonMir,
    angebotVomGegenueber: paktVomGegenueber,
    angebotLaeuftBisTick: paktOffer ? paktOffer.expiresTick : null,
    annehmen: paktAntwort
      ? {enabled: true, reason: null}
      : {enabled: false, reason: paktVomGegenueber ? 'Das Paktangebot ist abgelaufen.' : 'Kein Paktangebot vorhanden.'},
    ablehnen: paktAntwort
      ? {enabled: true, reason: null}
      : {enabled: false, reason: paktVomGegenueber ? 'Das Paktangebot ist abgelaufen.' : 'Kein Paktangebot vorhanden.'},
    brechen: paktAktiv
      ? nation.politicalPower < PP_COST_BREAK_PACT
        ? {enabled: false, reason: `Nicht genug politische Macht (${PP_COST_BREAK_PACT} nötig).`}
        : {enabled: true, reason: null}
      : {enabled: false, reason: 'Es besteht kein Nichtangriffspakt.'},
  };
  if (paktVonMir && paktOffer) {
    pakt.enabled = false;
    pakt.reason = `Angebot läuft bereits (bis Tick ${paktOffer.expiresTick}).`;
  }
  if (paktVomGegenueber) {
    pakt.enabled = false;
    pakt.reason = paktAbgelaufen
      ? 'Das Paktangebot ist abgelaufen.'
      : `${target ? target.name : targetId} hat einen Nichtangriffspakt angeboten. Bitte annehmen oder ablehnen.`;
  }

  // v7.8: Handelsabkommen
  const handelBasis = handelMoeglichkeit(state, nationId, targetId);
  const tradeOffer = relation.tradeOffer;
  const handelVonMir = Boolean(tradeOffer && tradeOffer.fromNationId === nationId && tradeOffer.toNationId === targetId);
  const handelVomGegenueber = Boolean(tradeOffer && tradeOffer.fromNationId === targetId && tradeOffer.toNationId === nationId);
  const handelAbgelaufen = Boolean(tradeOffer && state.tick > tradeOffer.expiresTick);
  const handelAntwort = handelVomGegenueber && !handelAbgelaufen;
  const handelAktiv = Boolean(relation.tradeDeal && state.tick < relation.tradeDeal.endsTick);
  const handel: HandelInfo = {
    ...handelBasis,
    angebotVonMir: handelVonMir,
    angebotVomGegenueber: handelVomGegenueber,
    angebotLaeuftBisTick: tradeOffer ? tradeOffer.expiresTick : null,
    annehmen: handelAntwort
      ? {enabled: true, reason: null}
      : {enabled: false, reason: handelVomGegenueber ? 'Das Handelsangebot ist abgelaufen.' : 'Kein Handelsangebot vorhanden.'},
    ablehnen: handelAntwort
      ? {enabled: true, reason: null}
      : {enabled: false, reason: handelVomGegenueber ? 'Das Handelsangebot ist abgelaufen.' : 'Kein Handelsangebot vorhanden.'},
    aktiv: handelAktiv,
    goldProTag: relation.tradeDeal?.goldPerDay ?? tradeOffer?.goldPerDay ?? TRADE_GOLD_PER_DAY,
    laeuftBisTick: relation.tradeDeal && handelAktiv ? relation.tradeDeal.endsTick : null,
  };
  if (handelVonMir && tradeOffer) {
    handel.enabled = false;
    handel.reason = `Handelsangebot läuft bereits (bis Tag ${tradeOffer.expiresTick + 1}).`;
  }
  if (handelVomGegenueber) {
    handel.enabled = false;
    handel.reason = handelAbgelaufen
      ? 'Das Handelsangebot ist abgelaufen.'
      : `${target ? target.name : targetId} hat ein Handelsabkommen angeboten. Bitte annehmen oder ablehnen.`;
  }
  if (handelAktiv) {
    handel.enabled = false;
    handel.reason = `Handelsabkommen läuft (bis Tag ${(relation.tradeDeal?.endsTick ?? state.tick) + 1}).`;
  }

  return {
    landId: targetId,
    name: target ? target.name : targetId,
    color: target ? target.color : '#33405c',
    status: relation.status,
    trust: Math.round(relation.trust),
    ausgeschieden,
    waffenruheBisTick: relation.truceUntilTick > state.tick ? relation.truceUntilTick : 0,
    krieg,
    frieden,
    buendnis,
    pakt,
    handel,
  };
}

function infoOderName(target: {name?: string} | undefined, fallback: string): string {
  return target && target.name ? target.name : fallback;
}

/**
 * Liste aller anderen Länder mit Status und Möglichkeiten, sortiert:
 * Krieg, Bündnis, Frieden; innerhalb nach Name.
 */
export function diplomatieListe(state: GameState, nationId: string): NationDiplomatie[] {
  const rang: Record<RelationStatus, number> = {war: 0, allied: 1, pact: 2, peace: 3};
  return Object.keys(state.nations)
    .filter((id) => id !== nationId)
    .map((id) => diplomatieFuerLand(state, nationId, id))
    .sort((a, b) => {
      if (a.ausgeschieden !== b.ausgeschieden) return a.ausgeschieden ? 1 : -1;
      const ra = rang[a.status];
      const rb = rang[b.status];
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name, 'de');
    });
}

/** Wie viel Geld bei diesem Reparations-Prozentsatz fließt. */
export function reparationsBetrag(state: GameState, nationId: string, prozent: number): number {
  const nation = state.nations[nationId];
  if (!nation) return 0;
  const pct = Math.max(0, Math.min(MAX_REPARATIONS_PCT, Math.floor(Number.isFinite(prozent) ? prozent : 0)));
  return Math.floor((nation.money * pct) / 100);
}

// --- Befehle für applyCommand ---

export function kriegBefehl(targetNationId: string): Command {
  return {type: 'declareWar', targetNationId};
}

export function friedensBefehl(targetNationId: string, reparationsPct: number): Command {
  return {type: 'offerPeace', targetNationId, reparationsPct};
}

export function buendnisBefehl(targetNationId: string): Command {
  return {type: 'offerAlliance', targetNationId};
}

export function buendnisAntwortBefehl(targetNationId: string, accept: boolean): Command {
  return {type: 'respondAlliance', targetNationId, accept};
}

export function buendnisBruchBefehl(targetNationId: string): Command {
  return {type: 'breakAlliance', targetNationId};
}

export function friedenAntwortBefehl(targetNationId: string, accept: boolean): Command {
  return {type: 'respondPeace', targetNationId, accept};
}

export function paktBefehl(targetNationId: string): Command {
  return {type: 'offerPact', targetNationId};
}

export function paktAntwortBefehl(targetNationId: string, accept: boolean): Command {
  return {type: 'respondPact', targetNationId, accept};
}

export function paktBruchBefehl(targetNationId: string): Command {
  return {type: 'breakPact', targetNationId};
}

export function handelsBefehl(targetNationId: string): Command {
  return {type: 'offerTrade', targetNationId};
}

export function handelAntwortBefehl(targetNationId: string, accept: boolean): Command {
  return {type: 'respondTrade', targetNationId, accept};
}

export function hilfeBefehl(targetNationId: string): Command {
  return {type: 'requestAllianceHelp', targetNationId};
}

/** Kurzer Statusname für die Anzeige. */
export function statusName(status: RelationStatus): string {
  if (status === 'war') return 'Krieg';
  if (status === 'allied') return 'Bündnis';
  if (status === 'pact') return 'Nichtangriffspakt';
  return 'Frieden';
}
