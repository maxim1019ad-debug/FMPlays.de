// Spielende (Sieg / Niederlage) als reine Logik ohne DOM.
// Sieg: nur noch das eigene Land (oder ein anderes Land) hat Staedte.
// Niederlage: das eigene Land hat keine Staedte mehr.
import {totalUnits} from '../core/balance';
import type {GameState} from '../core/types';

export type SpielendeArt = 'sieg' | 'niederlage';

export interface Spielende {
  art: SpielendeArt;
  titel: string;
  text: string;
  landId: string;
  landName: string;
  gewinnerId: string;
  gewinnerName: string;
  tage: number;
  staedte: number;
  truppen: number;
}

/** Anzahl der Staedte eines Landes. */
export function staedteAnzahl(state: GameState, nationId: string): number {
  let count = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) count += 1;
  }
  return count;
}

/** Truppen eines Landes: in eigenen Staedten, auf Maerschen und in Schlachten. */
export function truppenAnzahl(state: GameState, nationId: string): number {
  let count = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) count += totalUnits(city.units);
  }
  for (const mission of state.missions) {
    if (mission.nationId === nationId) count += totalUnits(mission.units);
  }
  for (const battle of state.battles) {
    if (battle.attackerId === nationId) count += totalUnits(battle.attackerUnits);
    if (battle.defenderId === nationId) count += totalUnits(battle.defenderUnits);
  }
  return count;
}

/** Laender, die noch mindestens eine Stadt besitzen. */
export function laenderMitStaedten(state: GameState): string[] {
  const ids = new Set<string>();
  for (const city of Object.values(state.cities)) {
    if (state.nations[city.ownerId]) ids.add(city.ownerId);
  }
  return [...ids].sort();
}

/**
 * Prueft, ob das Spiel fuer den Menschen beendet ist.
 * Liefert null, solange weitergespielt wird.
 */
export function spielendePruefen(state: GameState, humanNationId: string | null): Spielende | null {
  if (!humanNationId) return null;
  const human = state.nations[humanNationId];
  if (!human) return null;

  const tage = state.tick + 1;
  const staedte = staedteAnzahl(state, humanNationId);
  const truppen = truppenAnzahl(state, humanNationId);
  const uebrig = laenderMitStaedten(state);

  // Niederlage: eigenes Land hat keine Staedte mehr (auch ohne winnerId).
  if (staedte === 0) {
    const gewinnerId = state.winnerId ?? (uebrig.length === 1 ? uebrig[0] : '');
    const gewinner = gewinnerId ? state.nations[gewinnerId] : undefined;
    const gewinnerName = gewinner ? gewinner.name : 'Ein Nachbarland';
    const text = state.winnerId
      ? `${gewinnerName} beherrscht Europa an Tag ${tage}. Dein Land ${human.name} ist ausgeschieden.`
      : `${human.name} hat keine Städte mehr und ist ausgeschieden.${gewinner ? ` ${gewinnerName} führt jetzt.` : ''}`;
    return {
      art: 'niederlage',
      titel: 'Niederlage',
      text,
      landId: human.id,
      landName: human.name,
      gewinnerId,
      gewinnerName,
      tage,
      staedte,
      truppen,
    };
  }

  // Sieg oder Niederlage, wenn nur noch ein Land uebrig ist.
  const siegerId = state.winnerId ?? (uebrig.length === 1 ? uebrig[0] : null);
  if (!siegerId) return null;
  const sieger = state.nations[siegerId];
  const siegerName = sieger ? sieger.name : siegerId;
  if (siegerId === humanNationId) {
    return {
      art: 'sieg',
      titel: 'Sieg!',
      text: `Dein Land ${human.name} beherrscht Europa an Tag ${tage}.`,
      landId: human.id,
      landName: human.name,
      gewinnerId: siegerId,
      gewinnerName: siegerName,
      tage,
      staedte,
      truppen,
    };
  }
  return {
    art: 'niederlage',
    titel: 'Niederlage',
    text: `${siegerName} beherrscht Europa an Tag ${tage}. Dein Land ${human.name} hat verloren.`,
    landId: human.id,
    landName: human.name,
    gewinnerId: siegerId,
    gewinnerName: siegerName,
    tage,
    staedte,
    truppen,
  };
}

/** Kurze Kennzahlen fuer den Endbildschirm. */
export function spielendeZeilen(ende: Spielende): {label: string; wert: string}[] {
  return [
    {label: 'Land', wert: ende.landName},
    {label: 'Tage', wert: String(ende.tage)},
    {label: 'Städte', wert: String(ende.staedte)},
    {label: 'Truppen', wert: ende.truppen.toLocaleString('de-DE')},
  ];
}
