import type { CountryCode } from '../shared/types.ts';

/** Baustein D (v0.5): Bunker und Schutz je Land, an einer Stelle leicht änderbar. */

export interface BunkerSpec {
  /** Bunker-Stufe 1 bis 5 (sichtbare Zahl am Land). */
  level: number;
  /** Schutz 0 bis 1: so viel mehr Verteidigungskraft haben Bunker-Truppen. */
  protection: number;
}

/**
 * Bunkertabelle je Ländercode.
 * Schweiz: jeder Einwohner hat einen Bunker (höchster Schutz).
 * Nordische und Bergländer: viel Schutz. Große flache Länder: wenig Schutz.
 */
export const BUNKER_TABLE: Record<CountryCode, BunkerSpec> = {
  W: { level: 5, protection: 0.6 }, // Schweiz
  S: { level: 4, protection: 0.48 }, // Schweden
  f: { level: 4, protection: 0.46 }, // Finnland
  N: { level: 3, protection: 0.4 }, // Norwegen
  A: { level: 3, protection: 0.38 }, // Österreich
  n: { level: 3, protection: 0.35 }, // Albanien
  s: { level: 2, protection: 0.3 }, // Slowenien
  z: { level: 2, protection: 0.26 }, // Bosnien-Herzegowina
  c: { level: 2, protection: 0.26 }, // Kroatien
  I: { level: 2, protection: 0.24 }, // Italien
  C: { level: 2, protection: 0.24 }, // Tschechien
  Z: { level: 2, protection: 0.24 }, // Serbien
  V: { level: 2, protection: 0.22 }, // Slowakei
  g: { level: 2, protection: 0.22 }, // Griechenland
  d: { level: 2, protection: 0.22 }, // Nordmazedonien
  K: { level: 2, protection: 0.2 }, // Großbritannien
  i: { level: 2, protection: 0.22 }, // Island
  G: { level: 2, protection: 0.2 }, // Deutschland
  F: { level: 2, protection: 0.18 }, // Frankreich
  Y: { level: 1, protection: 0.14 }, // Spanien
  J: { level: 1, protection: 0.14 }, // Belgien
  E: { level: 1, protection: 0.14 }, // Estland
  O: { level: 1, protection: 0.14 }, // Portugal
  M: { level: 1, protection: 0.12 }, // Ungarn
  r: { level: 1, protection: 0.12 }, // Rumänien
  H: { level: 1, protection: 0.12 }, // Niederlande
  D: { level: 1, protection: 0.12 }, // Dänemark
  L: { level: 1, protection: 0.12 }, // Lettland
  T: { level: 1, protection: 0.12 }, // Litauen
  e: { level: 1, protection: 0.12 }, // Irland
  P: { level: 1, protection: 0.1 }, // Polen
  B: { level: 1, protection: 0.1 }, // Belarus
  b: { level: 1, protection: 0.1 }, // Bulgarien
  t: { level: 1, protection: 0.1 }, // Türkei
  U: { level: 1, protection: 0.08 }, // Ukraine
  R: { level: 1, protection: 0.08 }, // Russland
};

const FALLBACK_BUNKER: BunkerSpec = { level: 1, protection: 0.1 };

/** Bunkerwerte eines Landes (mit sicherem Rückfall für unbekannte Codes). */
export function bunkerFor(code: CountryCode): BunkerSpec {
  return BUNKER_TABLE[code] ?? FALLBACK_BUNKER;
}

/** Schutz in ganzen Prozent (z. B. 60 für die Schweiz). */
export function bunkerProtectionPercent(code: CountryCode): number {
  return Math.round(bunkerFor(code).protection * 100);
}
