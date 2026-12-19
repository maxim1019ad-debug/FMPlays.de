import type { PlayerInfo } from './protocol.ts';

/**
 * Spielerliste & lokale Moderation (Stummschalten, Melden) – ohne DOM/Netzwerk,
 * damit Oberfläche und Tests dieselbe Logik nutzen. Meldungen werden nur lokal
 * gespeichert (kein Server nötig).
 */

export interface ModerationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const MODERATION_STORAGE_KEY = 'webgta.mp.moderation.v1';

export interface ReportEntry {
  id: string;
  name: string;
  at: number;
}

interface ModerationData {
  muted: string[];
  reports: ReportEntry[];
}

function loadData(storage: ModerationStorage | null): ModerationData {
  if (!storage) return { muted: [], reports: [] };
  try {
    const raw = storage.getItem(MODERATION_STORAGE_KEY);
    if (!raw) return { muted: [], reports: [] };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { muted: [], reports: [] };
    const record = parsed as { muted?: unknown; reports?: unknown };
    const muted = Array.isArray(record.muted)
      ? record.muted.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 64)
      : [];
    const reports: ReportEntry[] = [];
    if (Array.isArray(record.reports)) {
      for (const item of record.reports.slice(0, 64)) {
        if (!item || typeof item !== 'object') continue;
        const entry = item as { id?: unknown; name?: unknown; at?: unknown };
        if (typeof entry.id !== 'string' || !entry.id) continue;
        reports.push({
          id: entry.id.slice(0, 64),
          name: typeof entry.name === 'string' ? entry.name.slice(0, 24) : 'Spieler',
          at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : 0,
        });
      }
    }
    return { muted, reports };
  } catch {
    return { muted: [], reports: [] };
  }
}

function defaultStorage(): ModerationStorage | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // gesperrt
  }
  return null;
}

/** Lokale Liste: stummgeschaltete und gemeldete Spieler-IDs. */
export class PlayerModeration {
  private readonly storage: ModerationStorage | null;
  private readonly now: () => number;
  private muted: Set<string>;
  private reports: ReportEntry[];

  constructor(storage: ModerationStorage | null = defaultStorage(), now: () => number = () => Date.now()) {
    this.storage = storage;
    this.now = now;
    const data = loadData(storage);
    this.muted = new Set(data.muted);
    this.reports = data.reports;
  }

  isMuted(id: string): boolean {
    return this.muted.has(id);
  }

  toggleMute(id: string): boolean {
    if (!id) return false;
    if (this.muted.has(id)) {
      this.muted.delete(id);
      this.persist();
      return false;
    }
    this.muted.add(id);
    this.persist();
    return true;
  }

  mutedIds(): string[] {
    return Array.from(this.muted);
  }

  isReported(id: string): boolean {
    return this.reports.some((entry) => entry.id === id);
  }

  /** Merkt eine Meldung lokal (einmal pro Spieler-ID). */
  report(player: Pick<PlayerInfo, 'id' | 'name'>): boolean {
    if (!player.id) return false;
    if (this.isReported(player.id)) return true;
    this.reports = [...this.reports.slice(-63), { id: player.id, name: player.name, at: this.now() }];
    this.persist();
    return true;
  }

  reportedIds(): string[] {
    return this.reports.map((entry) => entry.id);
  }

  reportEntries(): ReportEntry[] {
    return this.reports.map((entry) => ({ ...entry }));
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(
        MODERATION_STORAGE_KEY,
        JSON.stringify({ muted: Array.from(this.muted), reports: this.reports } satisfies ModerationData),
      );
    } catch {
      // optional
    }
  }
}

/** Kurzer Ping-Text für einen Spieler in der Liste. */
export function playerPingText(
  player: Pick<PlayerInfo, 'id' | 'ping'>,
  selfId: string,
  role: 'host' | 'client' | null,
  selfLatencyMs: number | null,
): string {
  if (player.id === selfId) {
    if (role === 'host') return 'Host';
    return selfLatencyMs !== null ? `${Math.max(0, Math.round(selfLatencyMs))} ms` : 'wird gemessen';
  }
  const ping = player.ping;
  if (typeof ping !== 'number' || !Number.isFinite(ping)) return 'Ping …';
  if (ping <= 0) return 'Host';
  return `${Math.max(0, Math.round(ping))} ms`;
}
