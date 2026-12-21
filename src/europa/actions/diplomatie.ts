// Europa-Krone – Aktionen für Diplomatie: Möglichkeiten prüfen, Befehle bauen.
// Reine Logik ohne DOM. Prüfungen entsprechen den Regeln in core/diplomatie.ts.
import type {Command, GameState, RelationStatus} from '../core/types';
import {
  MAX_REPARATIONS_PCT,
  MIN_TRUST_FOR_ALLIANCE,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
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
}

export interface BuendnisInfo extends AktionMoeglichkeit {
  angebotVonMir: boolean;
  angebotVomGegenueber: boolean;
  angebotLaeuftBisTick: number | null;
  annehmen: AktionMoeglichkeit;
  ablehnen: AktionMoeglichkeit;
}

export interface NationDiplomatie {
  landId: string;
  name: string;
  color: string;
  status: RelationStatus;
  trust: number;
  ausgeschieden: boolean;
  krieg: AktionMoeglichkeit;
  frieden: FriedenInfo;
  buendnis: BuendnisInfo;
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
  if (nation.politicalPower < PP_COST_DECLARE_WAR) {
    return {enabled: false, reason: `Nicht genug politische Macht (${PP_COST_DECLARE_WAR} nötig).`};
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

/** Vollständige Diplomatie-Anzeige für ein Ziel-Land. */
export function diplomatieFuerLand(state: GameState, nationId: string, targetId: string): NationDiplomatie {
  const target = state.nations[targetId];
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

  return {
    landId: targetId,
    name: target ? target.name : targetId,
    color: target ? target.color : '#33405c',
    status: relation.status,
    trust: Math.round(relation.trust),
    ausgeschieden,
    krieg,
    frieden,
    buendnis,
  };
}

/**
 * Liste aller anderen Länder mit Status und Möglichkeiten, sortiert:
 * Krieg, Bündnis, Frieden; innerhalb nach Name.
 */
export function diplomatieListe(state: GameState, nationId: string): NationDiplomatie[] {
  const rang: Record<RelationStatus, number> = {war: 0, allied: 1, peace: 2};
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

export function friedenAntwortBefehl(targetNationId: string, accept: boolean): Command {
  return {type: 'respondPeace', targetNationId, accept};
}

/** Kurzer Statusname für die Anzeige. */
export function statusName(status: RelationStatus): string {
  if (status === 'war') return 'Krieg';
  if (status === 'allied') return 'Bündnis';
  return 'Frieden';
}
