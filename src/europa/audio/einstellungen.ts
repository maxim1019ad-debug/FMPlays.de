// Europa-Krone – Ton-Einstellungen (alles aus, Musik, Effekte) speichern und laden.
// Reine Logik ohne DOM, damit sie in Tests mit einem Fake-Speicher laeuft.
// Alte Speicherstaende mit nur "lautstaerke" werden weiter gelesen (Effekte).
import type {StorageLike} from '../game/storage';

export const TON_SPEICHER_KEY = 'europa-krone.ton';
/** Standard fuer Effekte (wie bisher die eine Lautstaerke). */
export const STANDARD_LAUTSTAERKE = 60;
export const STANDARD_EFFEKTE = STANDARD_LAUTSTAERKE;
/** Musik startet leise mit 25 Prozent. */
export const STANDARD_MUSIK = 25;
/** Ton ist ab Werk an; gestartet wird erst nach der ersten Beruehrung der Seite. */
export const STANDARD_TON_AN = true;

export interface TonEinstellungen {
  /** false = alles aus (Musik, Effekte, Kulisse). */
  an: boolean;
  /** Musik-Lautstaerke 0 bis 100. */
  musik: number;
  /** Effekt-Lautstaerke 0 bis 100. */
  effekte: number;
}

export type TonKanal = 'musik' | 'effekte';

export function standardTonEinstellungen(): TonEinstellungen {
  return {an: STANDARD_TON_AN, musik: STANDARD_MUSIK, effekte: STANDARD_EFFEKTE};
}

/** Rundet die Lautstaerke auf 0..100; ungueltige Werte werden zum Standard (60). */
export function normalisiereLautstaerke(wert: unknown, standard: number = STANDARD_LAUTSTAERKE): number {
  if (typeof wert !== 'number' && typeof wert !== 'string') return standard;
  if (wert === '') return standard;
  const zahl = typeof wert === 'number' ? wert : Number(wert);
  if (!Number.isFinite(zahl)) return standard;
  return Math.max(0, Math.min(100, Math.round(zahl)));
}

/** Musik-Regler 0..100 -> 0..1 (0,25 = 25 Prozent). */
export function normalisiereMusik(wert: unknown): number {
  return normalisiereLautstaerke(wert, STANDARD_MUSIK);
}

/** Effekt-Regler 0..100 -> 0..1 (0,60 = 60 Prozent). */
export function normalisiereEffekte(wert: unknown): number {
  return normalisiereLautstaerke(wert, STANDARD_EFFEKTE);
}

/**
 * Wirksamer Pegel (0..1) fuer einen Kanal:
 * "alles aus" oder Regler 0 ergibt 0, sonst Regler/100.
 */
export function kanalPegel(einstellungen: TonEinstellungen, kanal: TonKanal): number {
  if (!einstellungen.an) return 0;
  const wert = kanal === 'musik' ? normalisiereMusik(einstellungen.musik) : normalisiereEffekte(einstellungen.effekte);
  return wert / 100;
}

/** Laedt die Ton-Einstellungen; fehlende oder kaputte Werte fallen auf den Standard zurueck. */
export function ladeTonEinstellungen(storage: StorageLike | null): TonEinstellungen {
  const standard = standardTonEinstellungen();
  if (!storage) return standard;
  let raw: string | null;
  try {
    raw = storage.getItem(TON_SPEICHER_KEY);
  } catch {
    return standard;
  }
  if (!raw) return standard;
  try {
    const daten = JSON.parse(raw) as unknown;
    if (!daten || typeof daten !== 'object' || Array.isArray(daten)) return standard;
    const eintrag = daten as {an?: unknown; lautstaerke?: unknown; musik?: unknown; effekte?: unknown};
    // Alter Stand: nur "lautstaerke" -> gilt fuer Effekte, Musik bleibt Standard.
    const roheEffekte = eintrag.effekte !== undefined ? eintrag.effekte : eintrag.lautstaerke;
    return {
      an: typeof eintrag.an === 'boolean' ? eintrag.an : standard.an,
      musik: eintrag.musik === undefined ? standard.musik : normalisiereMusik(eintrag.musik),
      effekte: roheEffekte === undefined ? standard.effekte : normalisiereEffekte(roheEffekte),
    };
  } catch {
    return standard;
  }
}

/** Speichert die Ton-Einstellungen; false, wenn der Speicher voll oder gesperrt ist. */
export function speichereTonEinstellungen(storage: StorageLike | null, einstellungen: TonEinstellungen): boolean {
  if (!storage) return false;
  const sauber: TonEinstellungen = {
    an: Boolean(einstellungen.an),
    musik: normalisiereMusik(einstellungen.musik),
    effekte: normalisiereEffekte(einstellungen.effekte),
  };
  try {
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify(sauber));
    return true;
  } catch {
    return false;
  }
}
