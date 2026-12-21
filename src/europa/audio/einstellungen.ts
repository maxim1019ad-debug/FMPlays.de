// Europa-Krone – Ton-Einstellungen (an/aus, Lautstaerke) speichern und laden.
// Reine Logik ohne DOM, damit sie in Tests mit einem Fake-Speicher laeuft.
import type {StorageLike} from '../game/storage';

export const TON_SPEICHER_KEY = 'europa-krone.ton';
export const STANDARD_LAUTSTAERKE = 60;
/** Ton ist ab Werk an; der erste Klick kommt erst nach der ersten Beruehrung der Seite. */
export const STANDARD_TON_AN = true;

export interface TonEinstellungen {
  an: boolean;
  /** 0 bis 100. */
  lautstaerke: number;
}

export function standardTonEinstellungen(): TonEinstellungen {
  return {an: STANDARD_TON_AN, lautstaerke: STANDARD_LAUTSTAERKE};
}

/** Rundet die Lautstaerke auf 0..100; ungueltige Werte werden zum Standard (60). */
export function normalisiereLautstaerke(wert: unknown): number {
  if (typeof wert !== 'number' && typeof wert !== 'string') return STANDARD_LAUTSTAERKE;
  if (wert === '') return STANDARD_LAUTSTAERKE;
  const zahl = typeof wert === 'number' ? wert : Number(wert);
  if (!Number.isFinite(zahl)) return STANDARD_LAUTSTAERKE;
  return Math.max(0, Math.min(100, Math.round(zahl)));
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
    const eintrag = daten as {an?: unknown; lautstaerke?: unknown};
    return {
      an: typeof eintrag.an === 'boolean' ? eintrag.an : standard.an,
      lautstaerke: eintrag.lautstaerke === undefined ? standard.lautstaerke : normalisiereLautstaerke(eintrag.lautstaerke),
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
    lautstaerke: normalisiereLautstaerke(einstellungen.lautstaerke),
  };
  try {
    storage.setItem(TON_SPEICHER_KEY, JSON.stringify(sauber));
    return true;
  } catch {
    return false;
  }
}
