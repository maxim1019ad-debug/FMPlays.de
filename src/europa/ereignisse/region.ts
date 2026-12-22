// Europa-Krone – einfache Ortsregeln der Ereignisse (Norden/Sueden, Winter, Vertrauen).
// Nutzt nur vorhandene Daten: Hauptstadt-Breitengrad aus data/countries und die Beziehungen im Spielstand.
import type {CityState, GameState} from '../core/types';
import {getCountry} from '../data/countries';
import {AUFSTAND_MAX_VERTRAUEN} from './definitionen';

/** Suedlaender: Hauptstadt liegt auf oder unter diesem Breitengrad. */
export const DUERRE_MAX_BREITE = 46;
/** Nordlaender: Hauptstadt liegt auf oder ueber diesem Breitengrad. */
export const WINTERSTURM_MIN_BREITE = 50;
/** Ein Spieljahr hat 40 Tage; Tage 1 bis 10 sind Winter. */
export const JAHR_TAGE = 40;
export const WINTER_TAGE = 10;

export function landBreite(countryId: string): number | null {
  const country = getCountry(countryId);
  return country ? country.lat : null;
}

export function istSuedland(countryId: string): boolean {
  const breite = landBreite(countryId);
  return breite !== null && breite <= DUERRE_MAX_BREITE;
}

export function istNordland(countryId: string): boolean {
  const breite = landBreite(countryId);
  return breite !== null && breite >= WINTERSTURM_MIN_BREITE;
}

/** Einfacher Spielkalender: Tage 1 bis 10 im 40-Tage-Zyklus sind Winter. */
export function istWinter(tick: number): boolean {
  const tagImJahr = ((Math.max(0, tick - 1)) % JAHR_TAGE) + 1;
  return tagImJahr <= WINTER_TAGE;
}

/** Vertrauen zwischen zwei Nationen (0..100); unbekannte Paare gelten als 0. */
export function vertrauenZwischen(state: GameState, a: string, b: string): number {
  if (a === b) return 100;
  const schluessel = a < b ? `${a}|${b}` : `${b}|${a}`;
  return state.relations[schluessel]?.trust ?? 0;
}

/**
 * Eroberte Staedte einer Nation, in denen ein Aufstand moeglich ist:
 * Stadt gehoert nicht ihrem Ursprungsland, das Ursprungsland ist noch aktiv
 * und das Vertrauen zwischen Besitzer und Ursprungsland ist niedrig.
 */
export function aufstandKandidaten(state: GameState, nationId: string): CityState[] {
  return Object.values(state.cities)
    .filter((city) => {
      if (city.ownerId !== nationId) return false;
      if (city.countryId === city.ownerId) return false;
      const ursprung = state.nations[city.countryId];
      if (!ursprung || !ursprung.active) return false;
      return vertrauenZwischen(state, city.ownerId, city.countryId) < AUFSTAND_MAX_VERTRAUEN;
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
