// Legende für die 2D-Karte von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM): Wer ist wer? Bei Krieg die Kriegsparteien,
// sonst die eigenen Nachbarn (höchstens 5) mit ihrer Farbe auf der Karte.
import {getAllNeighbors} from '../data/adjacency';
import type {GameState} from '../core/types';

export type LegendenStatus = 'eigen' | 'krieg' | 'buendnis' | 'nachbar';

export interface LegendenEintrag {
  id: string;
  name: string;
  farbe: string;
  status: LegendenStatus;
  statusText: string;
}

export interface LegendenLage {
  modus: 'krieg' | 'nachbarn' | 'leer';
  titel: string;
  eintraege: LegendenEintrag[];
}

export const LEGENDE_NACHBARN_MAX = 5;

const STATUS_TEXT: Record<LegendenStatus, string> = {
  eigen: 'Dein Land',
  krieg: 'Krieg',
  buendnis: 'Verbündet',
  nachbar: 'Nachbar',
};

function beziehung(state: GameState, a: string, b: string): 'peace' | 'pact' | 'war' | 'allied' {
  for (const relation of Object.values(state.relations ?? {})) {
    if ((relation.a === a && relation.b === b) || (relation.a === b && relation.b === a)) {
      return relation.status;
    }
  }
  return 'peace';
}

/**
 * Wählt die Einträge der Legende:
 * 1. Gibt es Krieg gegen das eigene Land: eigenes Land + alle Kriegsgegner.
 * 2. Sonst: eigenes Land + bis zu 5 Nachbarn (Land- und Seeweg-Nachbarn, nur aktive Länder im Spiel).
 * Ohne Spielstand oder ohne eigenes Land: leere Lage.
 */
export function legendeEintraege(
  state: GameState | null | undefined,
  humanNationId: string | null | undefined,
  farben: Readonly<Record<string, string>> = {},
): LegendenLage {
  if (!state || !humanNationId) return {modus: 'leer', titel: 'Legende', eintraege: []};
  const eigene = state.nations[humanNationId];
  if (!eigene) return {modus: 'leer', titel: 'Legende', eintraege: []};
  const farbeVon = (id: string): string => farben[id] ?? state.nations[id]?.color ?? '#94a3b8';
  const eintrag = (id: string, status: LegendenStatus): LegendenEintrag => ({
    id,
    name: state.nations[id]?.name ?? id,
    farbe: farbeVon(id),
    status,
    statusText: STATUS_TEXT[status],
  });

  const kriegsGegner = Object.values(state.nations)
    .filter((nation) => nation.id !== humanNationId && nation.active !== false)
    .filter((nation) => beziehung(state, humanNationId, nation.id) === 'war')
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  if (kriegsGegner.length > 0) {
    return {
      modus: 'krieg',
      titel: 'Kriegsparteien',
      eintraege: [eintrag(humanNationId, 'eigen'), ...kriegsGegner.map((nation) => eintrag(nation.id, 'krieg'))],
    };
  }

  const gesehen = new Set<string>([humanNationId]);
  const nachbarn: LegendenEintrag[] = [];
  for (const nachbarId of getAllNeighbors(eigene.countryId || eigene.id)) {
    const id = nachbarId.toUpperCase();
    if (gesehen.has(id)) continue;
    const nation = state.nations[id];
    if (!nation || nation.active === false) continue;
    gesehen.add(id);
    const status: LegendenStatus = beziehung(state, humanNationId, id) === 'allied' ? 'buendnis' : 'nachbar';
    nachbarn.push(eintrag(id, status));
    if (nachbarn.length >= LEGENDE_NACHBARN_MAX) break;
  }
  return {
    modus: 'nachbarn',
    titel: 'Deine Nachbarn',
    eintraege: [eintrag(humanNationId, 'eigen'), ...nachbarn],
  };
}
