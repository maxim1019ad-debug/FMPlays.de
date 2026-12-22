// Spielstand teilen: Textcode (EK1-...) und JSON-Datei – reine Funktionen ohne DOM und ohne Netz.
// Der Code ist LZW-komprimiertes UTF-8-JSON mit Pruefsumme, als base64url kodiert.
import type {GameState} from '../core/types';
import type {VerlaufPunkt} from '../statistik/verlauf';
import type {TutorialStand} from '../tutorial/stand';
import {baueSpielstandText, ladeSpielstandAusText, type LadeErgebnis} from './speicher';

/** Anfang jedes Teil-Codes. */
export const TEIL_CODE_PRAEFIX = 'EK1-';

const CODE_ZEICHEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CODE_WERT = new Map<string, number>();
for (let i = 0; i < CODE_ZEICHEN.length; i++) CODE_WERT.set(CODE_ZEICHEN[i], i);

const LOESCH_CODE = 256;
const MAX_CODE = 65536;
/** Schutz gegen Rieseneingaben (ein normaler Spielstand bleibt weit darunter). */
const MAX_JSON_ZEICHEN = 4_000_000;
const MAX_BYTES = 6_000_000;

// --- LZW (Bytes -> Bytes, Codes 9 bis 16 Bit, LSB zuerst) ---------------------

function lzwKodieren(daten: Uint8Array): Uint8Array {
  const aus: number[] = [];
  let bitPuffer = 0;
  let bitAnzahl = 0;
  let codeGroesse = 9;
  let naechster = 257;
  let woerterbuch = new Map<number, number>();
  const schreibe = (code: number): void => {
    bitPuffer |= code << bitAnzahl;
    bitAnzahl += codeGroesse;
    while (bitAnzahl >= 8) {
      aus.push(bitPuffer & 0xff);
      bitPuffer >>>= 8;
      bitAnzahl -= 8;
    }
  };
  if (daten.length === 0) return new Uint8Array(0);
  let praefix = daten[0];
  for (let i = 1; i < daten.length; i++) {
    const byte = daten[i];
    const schluessel = praefix * 256 + byte;
    const treffer = woerterbuch.get(schluessel);
    if (treffer !== undefined) {
      praefix = treffer;
      continue;
    }
    schreibe(praefix);
    if (naechster < MAX_CODE) {
      woerterbuch.set(schluessel, naechster);
      naechster += 1;
      // Eine Stufe spaeter als der Decoder-Hoehepunkt, weil der Decoder ein Wort hinterher ist.
      if (naechster === (1 << codeGroesse) + 1 && codeGroesse < 16) codeGroesse += 1;
    } else {
      schreibe(LOESCH_CODE);
      woerterbuch = new Map();
      codeGroesse = 9;
      naechster = 257;
    }
    praefix = byte;
  }
  schreibe(praefix);
  if (bitAnzahl > 0) aus.push(bitPuffer & 0xff);
  return Uint8Array.from(aus);
}

function lzwDekodieren(daten: Uint8Array): Uint8Array {
  const aus: number[] = [];
  const gesamtBits = daten.length * 8;
  let bitPos = 0;
  const lese = (groesse: number): number => {
    if (bitPos + groesse > gesamtBits) throw new Error('Code zu kurz.');
    let wert = 0;
    for (let i = 0; i < groesse; i++) {
      const bit = (daten[(bitPos + i) >> 3] >> ((bitPos + i) & 7)) & 1;
      wert |= bit << i;
    }
    bitPos += groesse;
    return wert;
  };
  let woerterbuch: Uint8Array[] = [];
  const zuruecksetzen = (): void => {
    woerterbuch = [];
    for (let i = 0; i < 256; i++) woerterbuch[i] = Uint8Array.of(i);
  };
  zuruecksetzen();
  let codeGroesse = 9;
  let naechster = 257;
  let vorher: Uint8Array | null = null;
  while (bitPos + codeGroesse <= gesamtBits) {
    const code = lese(codeGroesse);
    if (code === LOESCH_CODE) {
      zuruecksetzen();
      codeGroesse = 9;
      naechster = 257;
      vorher = null;
      continue;
    }
    let eintrag: Uint8Array;
    if (code < 256) {
      eintrag = woerterbuch[code];
    } else if (code < naechster && woerterbuch[code]) {
      eintrag = woerterbuch[code];
    } else if (code === naechster && vorher) {
      eintrag = new Uint8Array(vorher.length + 1);
      eintrag.set(vorher);
      eintrag[vorher.length] = vorher[0];
    } else {
      throw new Error('Unbekannter Code.');
    }
    if (aus.length + eintrag.length > MAX_BYTES) throw new Error('Code ist zu groß.');
    for (let i = 0; i < eintrag.length; i++) aus.push(eintrag[i]);
    if (vorher && naechster < MAX_CODE) {
      const neu = new Uint8Array(vorher.length + 1);
      neu.set(vorher);
      neu[vorher.length] = eintrag[0];
      woerterbuch[naechster] = neu;
      naechster += 1;
      if (naechster === (1 << codeGroesse) && codeGroesse < 16) codeGroesse += 1;
    }
    vorher = eintrag;
  }
  return Uint8Array.from(aus);
}

// --- base64url -----------------------------------------------------------------

function base64Kodieren(bytes: Uint8Array): string {
  let ergebnis = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hat1 = i + 1 < bytes.length;
    const hat2 = i + 2 < bytes.length;
    const b1 = hat1 ? bytes[i + 1] : 0;
    const b2 = hat2 ? bytes[i + 2] : 0;
    ergebnis += CODE_ZEICHEN[b0 >> 2] + CODE_ZEICHEN[((b0 & 3) << 4) | (b1 >> 4)];
    if (hat1) ergebnis += CODE_ZEICHEN[((b1 & 15) << 2) | (b2 >> 6)];
    if (hat2) ergebnis += CODE_ZEICHEN[b2 & 63];
  }
  return ergebnis;
}

function base64Dekodieren(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const aus = new Uint8Array(Math.floor((text.length * 3) / 4));
  let puffer = 0;
  let bits = 0;
  let pos = 0;
  for (let i = 0; i < text.length; i++) {
    const wert = CODE_WERT.get(text[i]);
    if (wert === undefined) return null;
    puffer = (puffer << 6) | wert;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      aus[pos++] = (puffer >> bits) & 0xff;
      puffer &= (1 << bits) - 1;
    }
  }
  return aus.subarray(0, pos);
}

// --- Pruefsumme (FNV-1a, 32 Bit) -----------------------------------------------

function pruefsumme(bytes: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// --- Code erzeugen und lesen ---------------------------------------------------

/** Macht aus dem Spielstand-Text (wie in localStorage) einen Teil-Code, der mit EK1- beginnt. */
export function erstelleTeilCode(json: string): string {
  const bytes = new TextEncoder().encode(json);
  const summe = pruefsumme(bytes);
  const komprimiert = lzwKodieren(bytes);
  const paket = new Uint8Array(4 + komprimiert.length);
  paket[0] = (summe >>> 24) & 0xff;
  paket[1] = (summe >>> 16) & 0xff;
  paket[2] = (summe >>> 8) & 0xff;
  paket[3] = summe & 0xff;
  paket.set(komprimiert, 4);
  return TEIL_CODE_PRAEFIX + base64Kodieren(paket);
}

export type TeilCodeErgebnis =
  | {status: 'ok'; json: string}
  | {status: 'invalid'; grund: 'fremd' | 'version' | 'kaputt'; reason: string; hinweis: string};

const CODE_HINWEIS_UNVERAENDERT = 'Der laufende Spielstand bleibt unverändert. Prüfe den Code und versuche es noch einmal.';

/** Liest einen Teil-Code und gibt den enthaltenen Spielstand-Text zurueck (ohne den laufenden Stand zu aendern). */
export function leseTeilCode(code: string): TeilCodeErgebnis {
  const sauber = code.replace(/\s+/g, '');
  if (sauber.length === 0) {
    return {
      status: 'invalid',
      grund: 'kaputt',
      reason: 'Es wurde kein Code eingegeben.',
      hinweis: 'Füge zuerst einen Spielstand-Code ein. Der laufende Spielstand bleibt unverändert.',
    };
  }
  if (sauber.length > MAX_JSON_ZEICHEN) {
    return {
      status: 'invalid',
      grund: 'kaputt',
      reason: 'Der Code ist zu lang für einen Spielstand.',
      hinweis: CODE_HINWEIS_UNVERAENDERT,
    };
  }
  if (!sauber.startsWith(TEIL_CODE_PRAEFIX)) {
    if (/^EK\d+-/i.test(sauber)) {
      const praefix = sauber.slice(0, sauber.indexOf('-') + 1).toUpperCase();
      return {
        status: 'invalid',
        grund: 'version',
        reason: `Nicht unterstützter Code: ${praefix} stammt aus einer anderen Version.`,
        hinweis: 'Dieser Code gehört zu einer anderen Version. Der laufende Spielstand bleibt unverändert.',
      };
    }
    return {
      status: 'invalid',
      grund: 'fremd',
      reason: 'Das ist kein Europa-Krone-Code.',
      hinweis: 'Ein Spielstand-Code beginnt mit EK1-. Der laufende Spielstand bleibt unverändert.',
    };
  }
  const nutzlast = base64Dekodieren(sauber.slice(TEIL_CODE_PRAEFIX.length));
  if (!nutzlast || nutzlast.length < 4) {
    return {
      status: 'invalid',
      grund: 'kaputt',
      reason: 'Der Code ist beschädigt und lässt sich nicht lesen.',
      hinweis: CODE_HINWEIS_UNVERAENDERT,
    };
  }
  let entpackt: Uint8Array;
  try {
    entpackt = lzwDekodieren(nutzlast.subarray(4));
  } catch {
    return {
      status: 'invalid',
      grund: 'kaputt',
      reason: 'Der Code ist beschädigt und lässt sich nicht entpacken.',
      hinweis: CODE_HINWEIS_UNVERAENDERT,
    };
  }
  const summe = ((nutzlast[0] << 24) | (nutzlast[1] << 16) | (nutzlast[2] << 8) | nutzlast[3]) >>> 0;
  if (pruefsumme(entpackt) !== summe) {
    return {
      status: 'invalid',
      grund: 'kaputt',
      reason: 'Der Code ist beschädigt (Prüfsumme stimmt nicht).',
      hinweis: CODE_HINWEIS_UNVERAENDERT,
    };
  }
  let json: string;
  try {
    json = new TextDecoder('utf-8', {fatal: true}).decode(entpackt);
  } catch {
    return {
      status: 'invalid',
      grund: 'kaputt',
      reason: 'Der Code ist beschädigt (kein gültiger Text).',
      hinweis: CODE_HINWEIS_UNVERAENDERT,
    };
  }
  if (json.length === 0 || json.length > MAX_JSON_ZEICHEN) {
    return {
      status: 'invalid',
      grund: 'kaputt',
      reason: 'Der Code enthält keinen gültigen Spielstand.',
      hinweis: CODE_HINWEIS_UNVERAENDERT,
    };
  }
  return {status: 'ok', json};
}

/**
 * Liest einen Teil-Code und prueft den enthaltenen Spielstand wie beim Laden aus dem Speicher
 * (alte Staende werden dabei bereinigt). Der laufende Stand und der Speicher bleiben unberuehrt.
 */
export function leseSpielstandAusCode(code: string, humanPlayerId: string): LadeErgebnis {
  const entpackt = leseTeilCode(code);
  if (entpackt.status !== 'ok') {
    return {
      status: 'invalid',
      grund: entpackt.grund === 'version' ? 'version' : 'kaputt',
      reason: entpackt.reason,
      hinweis: entpackt.hinweis,
    };
  }
  return ladeSpielstandAusText(entpackt.json, humanPlayerId);
}

// --- Datei (JSON) ---------------------------------------------------------------

/** Dateiname fuer den Download, z. B. europa-krone-spielstand-2026-12-22.json. */
export function dateiName(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `europa-krone-spielstand-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

/** Inhalt der Spielstand-Datei: derselbe Text wie im lokalen Speicher (reine Funktion). */
export function spielstandAlsDatei(
  state: GameState,
  humanPlayerId: string,
  now: Date = new Date(),
  verlauf: readonly VerlaufPunkt[] = [],
  tutorial: TutorialStand | null = null,
): string {
  return baueSpielstandText(state, humanPlayerId, now, verlauf, tutorial);
}

/** Liest den Text einer Spielstand-Datei und prueft ihn wie beim Laden (reine Funktion, kein Speicher). */
export function leseSpielstandDatei(text: string, humanPlayerId: string): LadeErgebnis {
  return ladeSpielstandAusText(text, humanPlayerId);
}
