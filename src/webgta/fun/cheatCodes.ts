/**
 * Geheimcodes: reine Erkennungslogik (ohne DOM/Three, in Tests nutzbar).
 *
 * Tasten werden im laufenden Spiel getippt (kein Eingabefeld). Zwischen zwei Buchstaben
 * dürfen höchstens 3 Sekunden liegen, Groß/Klein ist egal, Umlaute zählen als AE/OE/UE.
 * Die Wirkung der Codes steckt in main.ts; hier stehen nur Liste und Erkennung.
 */

export type CheatId = 'GELD' | 'STERNE' | 'REGEN' | 'SONNE' | 'ZEIT' | 'REPARATUR' | 'NITRO';

export interface CheatDef {
  readonly id: CheatId;
  readonly code: string;
  /** Kurzer Toast-Text nach der Bestätigung (ohne „Geheimcode aktiv:“-Vorspann). */
  readonly label: string;
}

/** Alle verfügbaren Geheimcodes (Schreibweise = Code, Eingabe ignoriert Groß/Klein). */
export const CHEAT_DEFS: readonly CheatDef[] = [
  { id: 'GELD', code: 'GELD', label: '+1000 $' },
  { id: 'STERNE', code: 'STERNE', label: 'Fahndung gelöscht' },
  { id: 'REGEN', code: 'REGEN', label: 'Regen' },
  { id: 'SONNE', code: 'SONNE', label: 'Sonne' },
  { id: 'ZEIT', code: 'ZEIT', label: '+6 Stunden' },
  { id: 'REPARATUR', code: 'REPARATUR', label: 'Fahrzeug repariert' },
  { id: 'NITRO', code: 'NITRO', label: 'Nitro voll' },
];

/** Maximaler Abstand zwischen zwei getippten Buchstaben (Millisekunden). */
export const CHEAT_WINDOW_MS = 3000;
/** So viele Zeichen werden höchstens behalten (verhindert unbegrenztes Wachstum). */
export const CHEAT_MAX_BUFFER = 24;

const UMLAUT_MAP: Readonly<Record<string, string>> = {
  Ä: 'AE',
  Ö: 'OE',
  Ü: 'UE',
  ß: 'SS',
};

/** Wandelt eine getippte Taste in Großbuchstaben um (Umlaute → AE/OE/UE, sonst leer). */
export function normalizeCheatKey(key: string): string {
  if (!key) return '';
  const upper = key.toUpperCase();
  if (/^[A-Z]$/.test(upper)) return upper;
  return UMLAUT_MAP[upper] ?? '';
}

/**
 * Erkennt Geheimcodes aus einer Tastenfolge.
 * `isBlocked` liefert true, wenn die Eingabe nicht zählen darf (Pause, Menü, Fotomodus,
 * Eingabefeld). Dann wird der Puffer geleert und nichts ausgelöst.
 */
export class CheatDetector {
  private buffer = '';
  private lastInputAt = Number.NEGATIVE_INFINITY;
  private readonly isBlocked: () => boolean;

  constructor(isBlocked: () => boolean = () => false) {
    this.isBlocked = isBlocked;
  }

  /** Aktueller Buchstabenpuffer (nur für Anzeige/Tests). */
  get current(): string {
    return this.buffer;
  }

  reset(): void {
    this.buffer = '';
    this.lastInputAt = Number.NEGATIVE_INFINITY;
  }

  /**
   * True, wenn `rawKey` den aktuellen Puffer zu einem Anfang (oder vollständigen Code)
   * eines Geheimcodes ergänzt. So wird z. B. das P in REPARATUR nicht als Pause gewertet.
   */
  isLeadingToCheat(rawKey: string, nowMs: number): boolean {
    if (this.isBlocked()) return false;
    const letters = normalizeCheatKey(rawKey);
    if (!letters) return false;
    const time = Number.isFinite(nowMs) ? nowMs : 0;
    const fresh = Number.isFinite(this.lastInputAt) && time - this.lastInputAt <= CHEAT_WINDOW_MS;
    const candidate = ((fresh ? this.buffer : '') + letters).slice(-CHEAT_MAX_BUFFER);
    for (let len = 1; len <= candidate.length; len++) {
      const suffix = candidate.slice(-len);
      if (CHEAT_DEFS.some((def) => def.code.startsWith(suffix))) return true;
    }
    return false;
  }

  /**
   * Ein Tastenzeichen einspeisen. Liefert den passenden Code oder null.
   * Bei einem Treffer wird der Puffer geleert, damit Folgetippen neu beginnen.
   */
  feed(rawKey: string, nowMs: number): CheatDef | null {
    if (this.isBlocked()) {
      this.reset();
      return null;
    }
    const letters = normalizeCheatKey(rawKey);
    if (!letters) return null;
    let matched: CheatDef | null = null;
    for (const letter of letters) {
      const hit = this.feedLetter(letter, nowMs);
      if (hit) matched = hit;
    }
    return matched;
  }

  private feedLetter(letter: string, nowMs: number): CheatDef | null {
    const time = Number.isFinite(nowMs) ? nowMs : 0;
    if (!Number.isFinite(this.lastInputAt) || time - this.lastInputAt > CHEAT_WINDOW_MS) {
      this.buffer = '';
    }
    this.lastInputAt = time;
    this.buffer = (this.buffer + letter).slice(-CHEAT_MAX_BUFFER);
    for (const def of CHEAT_DEFS) {
      if (this.buffer.endsWith(def.code)) {
        this.buffer = '';
        return def;
      }
    }
    return null;
  }
}
