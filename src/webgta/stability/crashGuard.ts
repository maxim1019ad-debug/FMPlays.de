/**
 * Fehlerfang (v9.10): Abstürze werden abgefangen, in einfachem Deutsch gemeldet und
 * in einem Protokoll im Handy gespeichert. Keine Fachbegriffe in Spielermeldungen.
 */

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type CrashKind = 'webgl' | 'memory' | 'network' | 'storage' | 'unknown';

export interface CrashEntry {
  at: number;
  kind: CrashKind;
  /** Meldung für Spieler in einfachem Deutsch. */
  message: string;
  /** Technischer Text (für Max zum Lesen im Handy-Protokoll). */
  detail: string;
  where: string;
}

export const CRASH_LOG_KEY = 'webgta.crashlog.v1';
export const CRASH_LOG_MAX = 20;

const TECH_HINTS = /[A-Za-z0-9_$.<>/\\:;=()+*[\]{}'"`|~#@!?%^&-]{24,}/g;

/** Roher Fehlertext (Fehler, Versprechen-Ablehnung, Text, Ereignis). */
export function crashText(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input instanceof Error) {
    const name = input.name || 'Error';
    const message = input.message || '';
    const stack = input.stack ? `\n${input.stack}` : '';
    return `${name}: ${message}${stack}`;
  }
  if (input && typeof input === 'object') {
    const record = input as { message?: unknown; reason?: unknown; error?: unknown; name?: unknown };
    if (record.message) return crashText(record.message);
    if (record.reason) return crashText(record.reason);
    if (record.error) return crashText(record.error);
    if (record.name) return String(record.name);
    try {
      return JSON.stringify(input);
    } catch {
      return String(input);
    }
  }
  return String(input ?? '');
}

/** Ordnet einen Fehler einer einfachen Kategorie zu. */
export function classifyCrash(input: unknown): CrashKind {
  const text = crashText(input).toLowerCase();
  if (
    /out of memory|allocation failed|array buffer allocation|allocation size|heap|not enough memory|outofmemory|speicher voll|speicher reicht nicht/.test(
      text,
    )
  ) {
    return 'memory';
  }
  if (/quota|quotaexceeded|storage|localstorage|indexeddb|dom exception 22/.test(text)) return 'storage';
  if (/webgl|web gl|context ?lost|gpu|shader|renderer|graphics device/.test(text)) return 'webgl';
  if (/network|fetch|load failed|failed to fetch|offline|zeitüberschreitung|timeout|err_internet|net::err|socket/.test(text)) {
    return 'network';
  }
  if (/speicher/.test(text)) return 'storage';
  return 'unknown';
}

/** Spielermeldung in einfachem Deutsch, ohne Fachbegriffe. */
export function friendlyErrorMessage(kind: CrashKind): string {
  switch (kind) {
    case 'memory':
      return 'Deinem Gerät geht der Speicher aus. Schließe andere Tabs oder Apps und versuche es noch einmal.';
    case 'webgl':
      return 'Die Grafik im Browser ist hängen geblieben. Lade die Seite neu – dein Spielstand bleibt erhalten.';
    case 'storage':
      return 'Der Speicher auf deinem Gerät ist voll. Das Spiel kann gerade nicht speichern. Lösche ein paar Fotos im Handy oder einen alten Spielstand.';
    case 'network':
      return 'Die Internetverbindung ist gerade weg. Prüfe dein Netz und versuche es noch einmal.';
    default:
      return 'Im Spiel ist ein Fehler aufgetreten. Du kannst an deinem letzten Speicherpunkt weiterspielen. Dein Spielstand bleibt erhalten.';
  }
}

export function describeFailureForPlayer(input: unknown): string {
  return friendlyErrorMessage(classifyCrash(input));
}

export function webglUnavailableMessage(): string {
  return 'Dein Browser kann die 3D-Grafik (WebGL 2) gerade nicht starten. Nimm einen aktuellen Browser oder schalte die Hardwarebeschleunigung ein.';
}

export function memoryFullMessage(): string {
  return 'Deinem Gerät geht der Speicher aus. Schließe andere Tabs oder Apps und lade die Seite neu.';
}

export function storageFullMessage(): string {
  return 'Der Speicher auf deinem Gerät ist voll. Das Spiel kann gerade nicht speichern. Lösche ein paar Fotos im Handy oder einen alten Spielstand.';
}

export function isQuotaError(error: unknown): boolean {
  const text = crashText(error).toLowerCase();
  return /quota|quotaexceeded|dom exception 22|storage full|speicher voll/.test(text);
}

export interface CrashOverlayCopy {
  title: string;
  message: string;
  note: string;
  continueLabel: string;
  reloadLabel: string;
}

/** Texte für die Fehler-Meldung im Spiel (mit zwei Knöpfen). */
export function crashOverlayCopy(kind: CrashKind): CrashOverlayCopy {
  return {
    title: 'Das Spiel hatte einen Fehler',
    message: friendlyErrorMessage(kind),
    note: 'Dein Spielstand bleibt erhalten. Der Fehler steht im Handy unter „Fehlerprotokoll“.',
    continueLabel: 'Weiterspielen (letzter Speicherpunkt)',
    reloadLabel: 'Neu laden',
  };
}

function cleanDetail(text: string): string {
  const withoutMarkup = text.replace(TECH_HINTS, (match) => match.slice(0, 16) + '…');
  return withoutMarkup.replace(/\s+/g, ' ').trim().slice(0, 500);
}

function sanitizeEntry(raw: unknown): CrashEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const at = typeof record.at === 'number' && Number.isFinite(record.at) ? record.at : 0;
  const kindRaw = record.kind;
  const kind: CrashKind =
    kindRaw === 'webgl' || kindRaw === 'memory' || kindRaw === 'network' || kindRaw === 'storage'
      ? kindRaw
      : 'unknown';
  const message = typeof record.message === 'string' && record.message ? record.message.slice(0, 300) : friendlyErrorMessage(kind);
  const detail = typeof record.detail === 'string' ? record.detail.slice(0, 600) : '';
  const where = typeof record.where === 'string' ? record.where.slice(0, 120) : '';
  return { at: Math.max(0, at), kind, message, detail, where };
}

/**
 * Protokoll der abgefangenen Fehler. Liegt im Gerätespeicher und ist im Handy lesbar.
 * Fehler beim Lesen/Schreiben werden verschluckt – das Protokoll darf nie das Spiel stören.
 */
export class CrashLog {
  private readonly storage: KeyValueStorage | null;
  private readonly now: () => number;

  constructor(storage: KeyValueStorage | null, now: () => number = () => Date.now()) {
    this.storage = storage;
    this.now = now;
  }

  read(): CrashEntry[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(CRASH_LOG_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const out: CrashEntry[] = [];
      for (const item of parsed) {
        const entry = sanitizeEntry(item);
        if (entry) out.push(entry);
        if (out.length >= CRASH_LOG_MAX) break;
      }
      return out;
    } catch {
      return [];
    }
  }

  record(input: { error?: unknown; message?: string; where?: string; kind?: CrashKind }): CrashEntry {
    const kind = input.kind ?? classifyCrash(input.error ?? input.message ?? '');
    const detail = cleanDetail(crashText(input.error ?? input.message ?? ''));
    const entry: CrashEntry = {
      at: this.now(),
      kind,
      message: input.message && input.kind ? input.message.slice(0, 300) : friendlyErrorMessage(kind),
      detail,
      where: (input.where ?? '').slice(0, 120),
    };
    const next = [entry, ...this.read()].slice(0, CRASH_LOG_MAX);
    if (this.storage) {
      try {
        this.storage.setItem(CRASH_LOG_KEY, JSON.stringify(next));
      } catch {
        // Speicher voll oder blockiert – Protokoll ist optional.
      }
    }
    return entry;
  }

  clear(): void {
    if (!this.storage) return;
    try {
      this.storage.removeItem(CRASH_LOG_KEY);
    } catch {
      // ignorieren
    }
  }
}

/** Liest das Protokoll direkt aus dem Gerätespeicher (für das Handy). */
export function readCrashLogFromBrowser(): CrashEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    return new CrashLog(window.localStorage).read();
  } catch {
    return [];
  }
}
