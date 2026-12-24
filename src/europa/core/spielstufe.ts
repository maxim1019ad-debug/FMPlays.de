// Europa-Krone – Spielstufe (Leicht / Normal / Schwer) fuer den Spielstart.
// Regelt Angriffsbeginn und Truppenanteil der KI sowie das Startgeld des Spielers.
// Reine Logik ohne DOM; Standard ist Normal (alte Spielstaende ohne Feld laufen als Normal).
import type {GameState, UnitCount, UnitType} from './types';
import {START_MONEY, UNIT_TYPES} from './balance';

export type Spielstufe = 'leicht' | 'normal' | 'schwer';

export const SPIELSTUFE_STANDARD: Spielstufe = 'normal';
export const SPIELSTUFE_KEY = 'europa-krone.spielstufe';

export interface SpielstufeRegeln {
  label: string;
  beschreibung: string;
  /**
   * Frühester Tick, ab dem die KI Krieg führen und angreifen darf (Anzeige-Tag = Tick + 1).
   * null = bestehende Regel nach KI-Stärke (stark 5, mittel 6, schwach 9).
   */
  angriffAbTick: number | null;
  /** Anteil der verfügbaren Truppen, die eine KI bei einem Angriff losschickt (1 = alle). */
  angriffsAnteil: number;
  /** Faktor auf das Startgeld des Spielers. */
  startgeldFaktor: number;
}

export const SPIELSTUFE_REGELN: Record<Spielstufe, SpielstufeRegeln> = {
  leicht: {
    label: 'Leicht',
    beschreibung: 'Die KI greift später an und schickt nur einen Teil ihrer Truppen. Du startest mit mehr Geld.',
    angriffAbTick: 9,
    angriffsAnteil: 0.6,
    startgeldFaktor: 1.5,
  },
  normal: {
    label: 'Normal',
    beschreibung: 'Die KI spielt wie gewohnt: ab der normalen Schonzeit und mit allen verfügbaren Truppen.',
    angriffAbTick: null,
    angriffsAnteil: 1,
    startgeldFaktor: 1,
  },
  schwer: {
    label: 'Schwer',
    beschreibung: 'Die KI greift deutlich früher an und schickt alles, was sie hat. Du startest mit weniger Geld.',
    angriffAbTick: 2,
    angriffsAnteil: 1,
    startgeldFaktor: 0.75,
  },
};

/** Stufen in der Reihenfolge für das Startmenü. */
export const SPIELSTUFEN: readonly Spielstufe[] = ['leicht', 'normal', 'schwer'];

export function istSpielstufe(wert: unknown): wert is Spielstufe {
  return wert === 'leicht' || wert === 'normal' || wert === 'schwer';
}

/** Liest einen gespeicherten Wert; unbekannt oder leer ergibt Normal. */
export function spielstufeAusText(wert: string | null | undefined): Spielstufe {
  return istSpielstufe(wert) ? wert : SPIELSTUFE_STANDARD;
}

/** Spielstufe aus dem Spielstand (alte Stände ohne Feld gelten als Normal). */
export function spielstufeAusState(state: Pick<GameState, 'spielstufe'> | null | undefined): Spielstufe {
  const wert = state?.spielstufe;
  return istSpielstufe(wert) ? wert : SPIELSTUFE_STANDARD;
}

export function spielstufeRegeln(stufe: Spielstufe): SpielstufeRegeln {
  return SPIELSTUFE_REGELN[istSpielstufe(stufe) ? stufe : SPIELSTUFE_STANDARD];
}

/**
 * Frühester Tick für KI-Kriege/Angriffe nach Spielstufe:
 * Leicht verschiebt auf mindestens Tick 9 (Tag 10), Schwer auf höchstens Tick 2 (Tag 3),
 * Normal behält die bestehende Regel nach KI-Stärke.
 */
export function angriffAbTickFuerSpielstufe(stufe: Spielstufe, basisTick: number): number {
  const regeln = spielstufeRegeln(stufe);
  if (regeln.angriffAbTick === null) return basisTick;
  return stufe === 'leicht' ? Math.max(basisTick, regeln.angriffAbTick) : Math.min(basisTick, regeln.angriffAbTick);
}

/** Startgeld des Spielers für die Stufe (Normal = START_MONEY). */
export function startgeldFuerSpielstufe(stufe: Spielstufe, basis: number = START_MONEY): number {
  return Math.round(basis * spielstufeRegeln(stufe).startgeldFaktor);
}

/** Setzt das Startgeld einer Nation auf den Wert der Spielstufe und gibt ihn zurück. */
export function wendeStartgeldAn(state: GameState, nationId: string, stufe: Spielstufe): number {
  const nation = state.nations[nationId];
  if (!nation) return 0;
  nation.money = startgeldFuerSpielstufe(stufe);
  return nation.money;
}

/**
 * Truppen für einen KI-Angriff nach Stufe: Leicht schickt je Art rund 60 % (mindestens 1),
 * Normal und Schwer alle verfügbaren Truppen (unverändert).
 */
export function angriffsTruppenFuerSpielstufe(stufe: Spielstufe, units: UnitCount): UnitCount {
  const anteil = spielstufeRegeln(stufe).angriffsAnteil;
  const ergebnis: UnitCount = {};
  for (const type of UNIT_TYPES as readonly UnitType[]) {
    const count = units[type] ?? 0;
    if (count <= 0) continue;
    const menge = anteil >= 1 ? count : Math.max(1, Math.round(count * anteil));
    if (menge > 0) ergebnis[type] = menge;
  }
  return ergebnis;
}

/** Lädt die Spielstufe aus dem Speicher (Standard Normal). */
export function ladeSpielstufe(speicher: {getItem(key: string): string | null} | null): Spielstufe {
  if (!speicher) return SPIELSTUFE_STANDARD;
  try {
    return spielstufeAusText(speicher.getItem(SPIELSTUFE_KEY));
  } catch {
    return SPIELSTUFE_STANDARD;
  }
}

/** Speichert die Spielstufe im Speicher. */
export function speichereSpielstufe(speicher: {setItem(key: string, value: string): void} | null, stufe: Spielstufe): boolean {
  if (!speicher) return false;
  try {
    speicher.setItem(SPIELSTUFE_KEY, istSpielstufe(stufe) ? stufe : SPIELSTUFE_STANDARD);
    return true;
  } catch {
    return false;
  }
}
