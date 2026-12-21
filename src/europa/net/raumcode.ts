// Raumcode fuer "Europa-Krone": 6 Zeichen, Gross-/Kleinschreibung egal,
// ohne verwechselbare Zeichen (0/O, 1/I/L). Link-Form: #/raum/CODE

/** Zeichenvorrat ohne 0, O, 1, I, L (23 Buchstaben + 8 Ziffern = 31 Zeichen). */
export const RAUMCODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const RAUMCODE_LAENGE = 6;
export const RAUMCODE_PRAEFIX = '#/raum/';

const RAUMCODE_REGEX = new RegExp(`^[${RAUMCODE_ALPHABET}]{${RAUMCODE_LAENGE}}$`);

/** Zufallszahl 0 <= x < 1 (injizierbar fuer Tests). */
export type Zufall = () => number;

/** Erzeugt einen 6-stelligen Raumcode. */
export function raumcodeErzeugen(zufall: Zufall = Math.random): string {
  let code = '';
  for (let i = 0; i < RAUMCODE_LAENGE; i += 1) {
    const roh = Math.floor(zufall() * RAUMCODE_ALPHABET.length);
    const index = Math.min(RAUMCODE_ALPHABET.length - 1, Math.max(0, roh));
    code += RAUMCODE_ALPHABET[index];
  }
  return code;
}

/**
 * Bringt eine Eingabe in Normalform: Grossbuchstaben, ohne Leerzeichen,
 * Bindestriche und Unterstrich. Verwechselbare Zeichen werden NICHT ersetzt,
 * sondern spaeter bei der Pruefung abgelehnt.
 */
export function raumcodeNormalisieren(eingabe: string): string {
  return String(eingabe ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_]/g, '');
}

/** Prueft einen Raumcode (Gross-/Kleinschreibung und Trenner egal). */
export function raumcodePruefen(eingabe: string): boolean {
  return RAUMCODE_REGEX.test(raumcodeNormalisieren(eingabe));
}

/**
 * Baut einen Link auf den Raum.
 * - ohne basisUrl: nur der Hash "#/raum/CODE"
 * - mit basisUrl: volle Adresse, z. B. "https://fmplays.de/europa.html#/raum/CODE"
 *   (ein vorhandener Hash der basisUrl wird ersetzt).
 */
export function raumLinkBauen(code: string, basisUrl?: string): string {
  const sauber = raumcodeNormalisieren(code);
  if (!raumcodePruefen(sauber)) {
    throw new Error(`Ungueltiger Raumcode: ${code}`);
  }
  const hash = `${RAUMCODE_PRAEFIX}${sauber}`;
  if (!basisUrl) return hash;
  const ohneHash = basisUrl.split('#')[0] ?? '';
  return `${ohneHash}${hash}`;
}

/**
 * Liest den Raumcode aus einem Link, einem Hash oder einer direkten Eingabe.
 * Erkennt "#/raum/CODE" (auch in voller URL, mit / am Ende oder ?query).
 * Liefert den Code in Normalform oder null, wenn nichts Gueltiges gefunden wird.
 */
export function raumcodeAusLink(link: string): string | null {
  const text = String(link ?? '').trim();
  if (!text) return null;

  const treffer = /#\/raum\/([^/?#\s]+)/i.exec(text);
  if (treffer && treffer[1]) {
    const code = raumcodeNormalisieren(decodeURIComponent(treffer[1]));
    return raumcodePruefen(code) ? code : null;
  }

  // Direkte Eingabe eines Codes (z. B. "k7m-2qx").
  const direkt = raumcodeNormalisieren(text);
  return raumcodePruefen(direkt) ? direkt : null;
}
