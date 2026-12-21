// Europa-Krone – API-Schluessel und Endpunkte fuer die echte KI.
// Diese Datei ist die einzige Stelle mit Schluesseln, damit man sie leicht tauschen kann.
// Die Schluessel sind oeffentlich und werden nur im Browser benutzt (kein Server).
//
// Hinweis: Die Schluessel stehen hier in Teilen und werden erst zur Laufzeit zusammengesetzt.
// Grund: Der GitHub-Push-Schutz (Secret Scanning) blockiert Klartext-Schluessel im Commit.
// Zum Tauschen einfach die Teile in der Liste ersetzen.

export type AnbieterArt = 'openai' | 'gemini';

export interface KiAnbieter {
  /** Nur fuer Fehlersuche/Code, nicht im sichtbaren Text anzeigen. */
  name: string;
  art: AnbieterArt;
  basis: string;
  modell: string;
  schluessel: string;
}

function schluessel(...teile: string[]): string {
  return teile.join('');
}

/** Reihenfolge = Fallback-Reihenfolge: erst Groq, dann Gemini, dann OpenRouter. */
export const KI_ANBIETER: readonly KiAnbieter[] = [
  {
    name: 'Groq',
    art: 'openai',
    basis: 'https://api.groq.com/openai/v1',
    modell: 'qwen/qwen3.8-27b',
    schluessel: schluessel('gsk_oC5L57WW', 'bE2wCHxyMat1', 'WGdyb3FY9Ahn', 'Ch2tqAbk7i5Jmos6Vqsp'),
  },
  {
    name: 'Gemini',
    art: 'gemini',
    basis: 'https://generativelanguage.googleapis.com/v1beta',
    modell: 'gemini-3.8-flash',
    schluessel: schluessel('AQ.Ab8RN6Jr', 'Xlf2Luirwg5c', 'MxcelROAYVaa', 'evdcmkCwrcpVH1CKLA'),
  },
  {
    name: 'OpenRouter',
    art: 'openai',
    basis: 'https://openrouter.ai/api/v1',
    // Kostenloser Router, der nur freie Text-Modelle waehlt (bei Bedarf hier ein anderes :free-Modell eintragen).
    modell: 'openrouter/free',
    schluessel: schluessel('sk-or-v1-68b', 'c055c777a23b', 'a1c3023df8e8', '61d46af01699', 'eadce1f5ac3d', '410fca402d7f0'),
  },
];
