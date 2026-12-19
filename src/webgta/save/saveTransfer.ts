import { SAVE_VERSION, migrateSave, sanitizeSave, type GameSave } from './SaveManager';

/**
 * Export/Import von Spielständen (ab v7.1): Datei oder Code, rein im Browser.
 * Export enthält die volle Spielstand-Struktur; Import prüft, migriert alte Versionen
 * und bereinigt die Daten über sanitizeSave.
 */
export const SAVE_EXPORT_FORMAT = 'webgta-save';
export const SAVE_EXPORT_FORMAT_VERSION = 1;
export const SAVE_IMPORT_PREFIX = 'WEBGTA-SAVE:';

export interface SaveImportSuccess {
  ok: true;
  save: GameSave;
  /** Version in der importierten Datei (vor der Migration). */
  sourceVersion: number;
  /** true, wenn eine ältere Version migriert wurde. */
  migrated: boolean;
}

export interface SaveImportFailure {
  ok: false;
  error: string;
}

export type SaveImportResult = SaveImportSuccess | SaveImportFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Datei-Export (lesbares JSON mit kleiner Hülle). */
export function exportSaveToJson(save: GameSave, nowMs = 0): string {
  return JSON.stringify(
    {
      format: SAVE_EXPORT_FORMAT,
      formatVersion: SAVE_EXPORT_FORMAT_VERSION,
      exportedAt: nowMs,
      gameVersion: save.version,
      save,
    },
    null,
    2,
  );
}

/** Code-Export (kompaktes JSON zum Kopieren/Einfügen, z. B. zwischen Handy und PC). */
export function exportSaveToCode(save: GameSave): string {
  return JSON.stringify({
    format: SAVE_EXPORT_FORMAT,
    formatVersion: SAVE_EXPORT_FORMAT_VERSION,
    save,
  });
}

function stripWrapping(text: string): string {
  let out = text.trim();
  if (out.startsWith(SAVE_IMPORT_PREFIX)) {
    out = out.slice(SAVE_IMPORT_PREFIX.length).trim();
  }
  // Code-Blöcke (```json ... ```) erlauben.
  if (out.startsWith('```')) {
    const firstNewline = out.indexOf('\n');
    if (firstNewline >= 0) out = out.slice(firstNewline + 1);
    else out = out.slice(3);
    const fenceEnd = out.lastIndexOf('```');
    if (fenceEnd >= 0) out = out.slice(0, fenceEnd);
    out = out.trim();
  }
  return out;
}

/** Prüft und migriert einen importierten Spielstand (Datei oder Code). Wirft nie. */
export function parseSaveImport(input: string): SaveImportResult {
  if (typeof input !== 'string' || input.trim() === '') {
    return { ok: false, error: 'Der Import ist leer. Bitte eine Spielstand-Datei wählen oder den Code einfügen.' };
  }
  const text = stripWrapping(input);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Ungültige Datei: Das ist kein gültiger Spielstand (JSON nicht lesbar).' };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Ungültige Datei: Es wurde kein Web-GTA-Spielstand gefunden.' };
  }
  let candidate: unknown = parsed;
  if (isRecord(parsed.save)) {
    // Export-Hülle (format/formatVersion/save) auspacken.
    candidate = parsed.save;
  }
  if (!isRecord(candidate)) {
    return { ok: false, error: 'Ungültige Datei: Es wurde kein Web-GTA-Spielstand gefunden.' };
  }
  if (typeof candidate.version !== 'number' || !Number.isInteger(candidate.version)) {
    return { ok: false, error: 'Ungültige Datei: Kein Web-GTA-Spielstand (Versionsfeld fehlt).' };
  }
  const sourceVersion = candidate.version;
  if (sourceVersion < 1 || sourceVersion > SAVE_VERSION) {
    return {
      ok: false,
      error: `Nicht unterstützte Spielstand-Version ${sourceVersion}. Dieses Spiel kann Versionen 1 bis ${SAVE_VERSION} importieren.`,
    };
  }
  // Plausibilität: Ein echter Stand hat Spielerdaten. Reine Zufalls-Objekte werden abgelehnt.
  const player = candidate.player;
  if (!isRecord(player) || typeof player.cash !== 'number' || !Number.isFinite(player.cash)) {
    return { ok: false, error: 'Ungültige Datei: Spielerdaten fehlen – das ist kein Web-GTA-Spielstand.' };
  }
  const migratedRaw = migrateSave(candidate);
  if (!migratedRaw) {
    return { ok: false, error: 'Ungültige Datei: Der Spielstand konnte nicht übernommen werden.' };
  }
  const save = sanitizeSave(migratedRaw);
  return {
    ok: true,
    save,
    sourceVersion,
    migrated: sourceVersion < SAVE_VERSION,
  };
}
