// Reine Helfer fuer die Mehrspieler-Oberflaeche (ohne DOM, leicht testbar).
import { getCountry, flagEmoji, EUROPA_MAP } from '../../lib/mapData.ts';
import { raumLinkBauen, raumcodeAusLink } from '../../net/raumcode.ts';
import { NetzFehler, type RaumStatus, type VerbindungsStatus } from '../../net/types.ts';

export const MP_NAME_MAX = 24;
export const MP_SPEICHER_NAME = 'europa.mp.name';
export const MP_SPEICHER_LAND = 'europa.mp.land';

export interface MpSpeicher {
  getItem(schluessel: string): string | null;
  setItem(schluessel: string, wert: string): void;
}

export interface MpPruefErgebnis {
  ok: boolean;
  wert: string;
  meldung: string | null;
}

/** Name fuer den Raum: 1 bis 24 Zeichen nach dem Trimmen. */
export function mpNamePruefen(name: string): MpPruefErgebnis {
  const wert = String(name ?? '').trim();
  if (wert.length < 1 || wert.length > MP_NAME_MAX) {
    return { ok: false, wert, meldung: `Der Name muss 1 bis ${MP_NAME_MAX} Zeichen haben.` };
  }
  return { ok: true, wert, meldung: null };
}

/** Land in Kleinbuchstaben (z. B. "de"), muss auf der Europakarte existieren. */
export function mpLandPruefen(land: string): MpPruefErgebnis {
  const wert = String(land ?? '').trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(wert) || !getCountry(EUROPA_MAP, wert.toUpperCase())) {
    return { ok: false, wert, meldung: 'Bitte waehle ein Land aus.' };
  }
  return { ok: true, wert, meldung: null };
}

/** Raumcode aus direkter Eingabe oder Link; null, wenn nichts Gueltiges drinsteht. */
export function mpRaumcodePruefen(eingabe: string): string | null {
  return raumcodeAusLink(eingabe);
}

/** Voller Raum-Link (mit Basis-URL) oder nur "#/raum/CODE", wenn keine Basis da ist. */
export function mpLinkVoll(code: string, basisUrl?: string): string {
  if (!basisUrl) return raumLinkBauen(code);
  return raumLinkBauen(code, basisUrl);
}

export function mpStatusText(status: RaumStatus | null): string {
  if (status === 'laeuft') return 'Spiel läuft';
  if (status === 'beendet') return 'Beendet';
  return 'Wartend';
}

export function mpVerbindungText(status: VerbindungsStatus): string {
  if (status === 'online') return 'Verbunden';
  if (status === 'verbinde') return 'Verbinde …';
  return 'Offline';
}

export function mpFehlerText(fehler: unknown): string {
  if (fehler instanceof NetzFehler) return fehler.message;
  if (fehler instanceof Error && fehler.message) return fehler.message;
  return 'Etwas ist schiefgelaufen. Bitte erneut versuchen.';
}

export function mpLandName(landId: string | null | undefined): string {
  const code = String(landId ?? '').toUpperCase();
  return getCountry(EUROPA_MAP, code)?.name ?? (code || 'Kein Land');
}

export function mpLandFlag(landId: string | null | undefined): string {
  const code = String(landId ?? '').toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? flagEmoji(code) : '🏳️';
}

/** Liest gespeicherten Namen und Land sicher (kaputter Speicher fuehrt nicht zum Absturz). */
export function mpGespeichertLesen(speicher: MpSpeicher | null | undefined): { name: string; land: string } {
  let name = '';
  let land = '';
  try {
    name = speicher?.getItem(MP_SPEICHER_NAME) ?? '';
    land = speicher?.getItem(MP_SPEICHER_LAND) ?? '';
  } catch {
    // Speicher nicht lesbar: leer starten.
  }
  return { name: name.slice(0, MP_NAME_MAX), land: land.toLowerCase() };
}

/** Speichert Namen und Land; Fehler (z. B. privater Modus) werden geschluckt. */
export function mpGespeichertSchreiben(speicher: MpSpeicher | null | undefined, name: string, land: string): void {
  try {
    speicher?.setItem(MP_SPEICHER_NAME, name);
    speicher?.setItem(MP_SPEICHER_LAND, land);
  } catch {
    // Speicher nicht beschreibbar: egal, nur Komfort.
  }
}
