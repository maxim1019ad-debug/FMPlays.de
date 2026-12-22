// Europa-Krone – Kennzahlen der Partie fuer Statistik-Panel und Verlauf (reine Logik, ohne DOM).
import type {GameState, UnitCount, UnitType} from '../core/types';
import {UNIT_TYPES} from '../core/balance';
import {nationIncome} from '../core/economy';
import {staedteAnzahl, truppenAnzahl} from '../game/spielende';
import {
  fuegeVerlaufspunktHinzu,
  verlaufPunkt,
  verlaufPunktFaellig,
  type VerlaufPunkt,
} from './verlauf';

export interface KriegsGegner {
  id: string;
  name: string;
}

export interface StatistikLage {
  tag: number;
  staedte: number;
  truppen: number;
  truppenJeArt: Record<UnitType, number>;
  geld: number;
  einnahmenProTag: number;
  macht: number;
  /** Durchschnittliches Vertrauen der anderen aktiven Laender (0..100), null wenn keine Beziehungen. */
  ruf: number | null;
  kriege: KriegsGegner[];
  erobert: number;
  verloren: number;
}

function addiere(count: UnitCount, ziel: Record<UnitType, number>): void {
  for (const art of UNIT_TYPES) {
    ziel[art] += Math.max(0, Math.floor(count[art] ?? 0));
  }
}

/** Truppen der Nation je Art: in eigenen Staedten, auf Maerschen und in Schlachten. */
export function truppenJeArt(state: GameState, nationId: string): Record<UnitType, number> {
  const ergebnis = Object.fromEntries(UNIT_TYPES.map((art) => [art, 0])) as Record<UnitType, number>;
  for (const stadt of Object.values(state.cities)) {
    if (stadt.ownerId === nationId) addiere(stadt.units, ergebnis);
  }
  for (const mission of state.missions) {
    if (mission.nationId === nationId) addiere(mission.units, ergebnis);
  }
  for (const battle of state.battles) {
    if (battle.attackerId === nationId) addiere(battle.attackerUnits, ergebnis);
    if (battle.defenderId === nationId) addiere(battle.defenderUnits, ergebnis);
  }
  return ergebnis;
}

/** Aktive Kriege der Nation gegen noch lebende Gegner. */
export function kriegeGegen(state: GameState, nationId: string): KriegsGegner[] {
  const gegner: KriegsGegner[] = [];
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'war') continue;
    const other = relation.a === nationId ? relation.b : relation.b === nationId ? relation.a : null;
    if (!other) continue;
    const nation = state.nations[other];
    if (!nation || !nation.active) continue;
    gegner.push({id: other, name: nation.name});
  }
  return gegner.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/**
 * Ruf: durchschnittliches Vertrauen der anderen aktiven Laender zur eigenen Nation (0..100).
 * Gibt es keine Beziehungen, ist der Wert null (das Panel laesst die Zeile dann weg).
 */
export function rufWert(state: GameState, nationId: string): number | null {
  let summe = 0;
  let anzahl = 0;
  for (const relation of Object.values(state.relations)) {
    const other = relation.a === nationId ? relation.b : relation.b === nationId ? relation.a : null;
    if (!other) continue;
    const nation = state.nations[other];
    if (!nation || !nation.active) continue;
    summe += Math.max(0, Math.min(100, relation.trust));
    anzahl += 1;
  }
  return anzahl > 0 ? Math.round(summe / anzahl) : null;
}

/** Eigene Staedte, die urspruenglich einem anderen Land gehoerten (Eroberungen, die noch gehalten werden). */
export function gehalteneEroberungen(state: GameState, nationId: string): number {
  let anzahl = 0;
  for (const stadt of Object.values(state.cities)) {
    if (stadt.ownerId === nationId && stadt.countryId !== nationId) anzahl += 1;
  }
  return anzahl;
}

/** Anzahl der Eroberungs-Ereignisse, bei denen die Nation eine fremde Stadt genommen hat. */
export function eroberteStaedte(state: GameState, nationId: string): number {
  return state.events.filter(
    (event) => event.type === 'capture' && event.actorId === nationId && event.targetId !== undefined && event.targetId !== nationId,
  ).length;
}

/** Anzahl der Eroberungs-Ereignisse, bei denen die Nation eine eigene Stadt verloren hat. */
export function verloreneStaedte(state: GameState, nationId: string): number {
  return state.events.filter(
    (event) => event.type === 'capture' && event.targetId === nationId && event.actorId !== undefined && event.actorId !== nationId,
  ).length;
}

/** Alle Kennzahlen fuer das Statistik-Panel; null ohne Nation. */
export function statistikLage(state: GameState, nationId: string): StatistikLage | null {
  const nation = state.nations[nationId];
  if (!nation) return null;
  const truppen = truppenAnzahl(state, nationId);
  const lage: StatistikLage = {
    tag: state.tick + 1,
    staedte: staedteAnzahl(state, nationId),
    truppen,
    truppenJeArt: truppenJeArt(state, nationId),
    geld: Math.floor(nation.money),
    einnahmenProTag: nationIncome(state, nationId),
    macht: Math.floor(nation.politicalPower),
    ruf: rufWert(state, nationId),
    kriege: kriegeGegen(state, nationId),
    erobert: eroberteStaedte(state, nationId),
    verloren: verloreneStaedte(state, nationId),
  };
  return lage;
}

/** Verlaufspunkt fuer den aktuellen Spieltag. */
export function verlaufPunktFuer(state: GameState, nationId: string): VerlaufPunkt {
  return verlaufPunkt(state.tick + 1, staedteAnzahl(state, nationId), state.nations[nationId]?.money ?? 0, truppenAnzahl(state, nationId));
}

/**
 * Nach einem Spieltakt: an jedem 5. Spieltag einen Punkt anhaengen, sonst den Verlauf unveraendert lassen.
 * Liefert immer eine neue Liste (oder die alte, wenn nichts faellig ist).
 */
export function verlaufNachTick(verlauf: readonly VerlaufPunkt[], state: GameState, nationId: string): VerlaufPunkt[] {
  if (!state.nations[nationId]) return verlauf.slice();
  const tag = state.tick + 1;
  if (!verlaufPunktFaellig(tag)) return verlauf.slice();
  return fuegeVerlaufspunktHinzu(verlauf, verlaufPunktFuer(state, nationId));
}
