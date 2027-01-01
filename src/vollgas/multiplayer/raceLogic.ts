/**
 * Vollgas v1.33: Reine Logik für Mehrspieler-Rennen.
 * Streckenauswahl, Runden, Startbereitschaft, Platzierungen, Zeiten und Abstände.
 * Ohne DOM, Supabase oder Three.js, damit alles direkt testbar bleibt.
 */

export type MpRaceRouteId = 'altstadt' | 'hafen' | 'stadt';

export interface MpRaceTrack {
  id: MpRaceRouteId;
  name: string;
  shortName: string;
  defaultLaps: number;
}

/** Die drei vorhandenen Rennen aus der Auftragsliste. */
export const MP_RACE_TRACKS: readonly MpRaceTrack[] = [
  { id: 'altstadt', name: 'Altstadt-Gassen', shortName: 'Altstadt', defaultLaps: 2 },
  { id: 'hafen', name: 'Hafenrunde', shortName: 'Hafen', defaultLaps: 3 },
  { id: 'stadt', name: 'Stadtstrecke', shortName: 'Stadtstrecke', defaultLaps: 1 },
];

export const MP_RACE_LAP_OPTIONS = [1, 2, 3] as const;
export const MP_RACE_COUNTDOWN_MS = 3200;

export type MpRacePhase = 'lobby' | 'countdown' | 'running';

export interface RaceTelemetry {
  id: string;
  name: string;
  /** Aktuelle Runde, 1-basiert. */
  lap: number;
  laps: number;
  /** Zurückgelegte Strecke in Metern (für die Live-Platzierung). */
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface RoomRaceSnapshot {
  raceId: string;
  routeId: MpRaceRouteId;
  routeName: string;
  laps: number;
  phase: MpRacePhase;
  readyIds: string[];
  racers: RaceTelemetry[];
}

export function getMpRaceTrack(id: string | null | undefined): MpRaceTrack | null {
  if (!id) return null;
  return MP_RACE_TRACKS.find((track) => track.id === id) ?? null;
}

export function isMpRaceRouteId(value: unknown): value is MpRaceRouteId {
  return value === 'altstadt' || value === 'hafen' || value === 'stadt';
}

export function normalizeMpRaceLaps(value: unknown, fallback = 2): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return Math.max(1, Math.min(3, Math.floor(fallback)));
  return Math.max(1, Math.min(3, Math.floor(n)));
}

export function mpRaceRouteName(id: MpRaceRouteId): string {
  return getMpRaceTrack(id)?.name ?? '';
}

/** Alle aktuellen Mitglieder müssen bereit sein, bevor der Host automatisch startet. */
export function allMembersReady(memberIds: string[], readyIds: string[]): boolean {
  if (memberIds.length === 0) return false;
  const ready = new Set(readyIds);
  return memberIds.every((id) => ready.has(id));
}

export function isRacerReady(readyIds: string[], playerId: string): boolean {
  return readyIds.includes(playerId);
}

interface RankedRacer extends RaceTelemetry {
  place: number;
}

/**
 * Platzierung: Zuerst die Fahrer im Ziel nach Zeit, danach die noch Fahrenden
 * nach zurückgelegter Strecke. So bleibt die Reihenfolge während des Rennens live.
 */
export function sortRaceStandings(racers: RaceTelemetry[]): RankedRacer[] {
  const list = [...racers].sort((a, b) => {
    if (a.finished && b.finished) {
      const ta = a.finishTimeMs ?? Number.POSITIVE_INFINITY;
      const tb = b.finishTimeMs ?? Number.POSITIVE_INFINITY;
      if (ta !== tb) return ta - tb;
    } else if (a.finished !== b.finished) {
      return a.finished ? -1 : 1;
    }
    if (b.progress !== a.progress) return b.progress - a.progress;
    return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  });
  return list.map((racer, index) => ({ ...racer, place: index + 1 }));
}

/** Aktuelle Runde aus abgeschlossenen Runden und Gesamtrunden (1-basiert, gedeckelt). */
export function currentRaceLap(completedLaps: number, laps: number): number {
  const total = Math.max(1, Math.floor(laps));
  return Math.min(total, Math.max(1, Math.floor(completedLaps) + 1));
}

/** Zeit in Millisekunden lesbar machen, z. B. „12,34 s“ oder „1:02,35“. */
export function formatRaceTime(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '–';
  const centis = Math.max(0, Math.round(ms / 10));
  const minutes = Math.floor(centis / 6000);
  const seconds = ((centis % 6000) / 100).toFixed(2).replace('.', ',');
  if (minutes > 0) return `${minutes}:${seconds.padStart(5, '0')}`;
  return `${seconds} s`;
}

/** Abstand zum Sieger, z. B. „+1,23 s“; für den Sieger selbst „—“. */
export function formatRaceGap(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '–';
  if (ms <= 0) return '—';
  return `+${formatRaceTime(ms)}`;
}

export function raceGapToWinner(winnerTimeMs: number | null | undefined, timeMs: number | null | undefined): number | null {
  if (winnerTimeMs === null || winnerTimeMs === undefined || timeMs === null || timeMs === undefined) return null;
  if (!Number.isFinite(winnerTimeMs) || !Number.isFinite(timeMs)) return null;
  return Math.max(0, timeMs - winnerTimeMs);
}
