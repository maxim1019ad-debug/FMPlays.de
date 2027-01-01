/**
 * Vollgas v1.34: Reine Logik für Mehrspieler-Rennen.
 * Streckenauswahl, Runden, Startbereitschaft, Platzierungen, Zeiten, Abstände,
 * späte Beitritte (Zuschauer) und Nachsynchronisation nach Verbindungsverlust.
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
  /** v1.34: Platz im Ziel (aus Raumzustand bzw. Datenbank), sonst null. */
  place: number | null;
}

export interface RoomRaceSnapshot {
  raceId: string;
  routeId: MpRaceRouteId;
  routeName: string;
  laps: number;
  phase: MpRacePhase;
  readyIds: string[];
  /** Nur Fahrer, die am Rennen teilnehmen (Lobby: alle Mitglieder). */
  racers: RaceTelemetry[];
  /** v1.34: Mitglieder, die während eines laufenden Rennens dazukamen und zuschauen. */
  spectatorIds: string[];
  /** v1.34: Ende des Countdowns (Epoch ms) für die Restzeit-Anzeige. */
  countdownEndsAt: number | null;
  /** v1.34: Start des Rennens (Epoch ms) für die laufende Rennzeit. */
  startedAt: number | null;
}

/** v1.34: Zustand, den die Spielleitung zur Nachsynchronisation sendet. */
export interface RaceSyncPayload {
  raceId: string;
  routeId: MpRaceRouteId;
  laps: number;
  phase: MpRacePhase;
  readyIds: string[];
  participantIds: string[];
  spectatorIds: string[];
  countdownEndsAt: number | null;
  /** v1.34: Restzeit des Countdowns beim Senden (unabhängig von Uhren-Abweichungen). */
  countdownRemainingMs: number | null;
  startedAt: number | null;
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

/**
 * Platzierung: Zuerst die Fahrer im Ziel nach gespeichertem Platz bzw. Zeit,
 * danach die noch Fahrenden nach zurückgelegter Strecke. So bleibt die
 * Reihenfolge während des Rennens live und nach dem Neuladen korrekt.
 */
export function sortRaceStandings(racers: RaceTelemetry[]): RaceTelemetry[] {
  const list = [...racers].sort((a, b) => {
    if (a.finished && b.finished) {
      const pa = a.place ?? Number.POSITIVE_INFINITY;
      const pb = b.place ?? Number.POSITIVE_INFINITY;
      if (pa !== pb) return pa - pb;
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

/** v1.34: Wer während eines laufenden Rennens dazukommt, ist Zuschauer. */
export function isSpectatorForRace(participantIds: string[], selfId: string, phase: MpRacePhase): boolean {
  return phase !== 'lobby' && !participantIds.includes(selfId);
}

/** v1.34: Zuschauer sind alle aktuellen Mitglieder, die nicht am Rennen teilnehmen. */
export function chooseSpectatorIds(participantIds: string[], memberIds: string[], phase: MpRacePhase): string[] {
  if (phase === 'lobby') return [];
  const participants = new Set(participantIds);
  return memberIds.filter((id) => !participants.has(id));
}

/** v1.34: Restzeit des Countdowns in Sekunden (mindestens 0,5 s für den Motorstart). */
export function countdownSecondsLeft(
  countdownEndsAt: number | null | undefined,
  now: number,
  fallbackMs = MP_RACE_COUNTDOWN_MS,
): number {
  if (countdownEndsAt === null || countdownEndsAt === undefined || !Number.isFinite(countdownEndsAt)) {
    return Math.max(0.5, fallbackMs / 1000);
  }
  return Math.max(0.5, (countdownEndsAt - now) / 1000);
}

/** v1.34: Platz beim eigenen Zieleinlauf aus den bereits bekannten Zielzeiten. */
export function placeForFinish(racers: RaceTelemetry[], selfId: string, timeMs: number): number {
  let ahead = 0;
  for (const racer of racers) {
    if (racer.id === selfId) continue;
    if (racer.finished && racer.finishTimeMs !== null && racer.finishTimeMs <= timeMs) ahead += 1;
  }
  return ahead + 1;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0 && !out.includes(item)) out.push(item);
  }
  return out;
}

function nullableTime(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : null;
}

/** v1.34: Eingehende Sync-Nachricht der Spielleitung prüfen und säubern. */
export function parseRaceStatePayload(raw: unknown): RaceSyncPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.raceId !== 'string' || p.raceId.length === 0) return null;
  if (!isMpRaceRouteId(p.routeId)) return null;
  const phase: MpRacePhase = p.phase === 'countdown' || p.phase === 'running' ? p.phase : 'lobby';
  const laps = normalizeMpRaceLaps(p.laps, getMpRaceTrack(p.routeId)?.defaultLaps ?? 2);
  const racers: RaceTelemetry[] = [];
  if (Array.isArray(p.racers)) {
    for (const item of p.racers) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      if (typeof r.id !== 'string' || r.id.length === 0) continue;
      if (racers.some((existing) => existing.id === r.id)) continue;
      const lapRaw = typeof r.lap === 'number' && Number.isFinite(r.lap) ? Math.floor(r.lap) : 1;
      const progressRaw = typeof r.progress === 'number' && Number.isFinite(r.progress) ? r.progress : 0;
      const placeRaw = typeof r.place === 'number' && Number.isFinite(r.place) ? Math.max(1, Math.floor(r.place)) : null;
      racers.push({
        id: r.id,
        name: typeof r.name === 'string' ? r.name : '',
        lap: Math.max(1, Math.min(laps, lapRaw)),
        laps,
        progress: Math.max(-100000, Math.min(10000000, progressRaw)),
        finished: r.finished === true,
        finishTimeMs: nullableTime(r.finishTimeMs),
        place: placeRaw,
      });
    }
  }
  return {
    raceId: p.raceId,
    routeId: p.routeId,
    laps,
    phase,
    readyIds: stringList(p.readyIds),
    participantIds: stringList(p.participantIds),
    spectatorIds: stringList(p.spectatorIds),
    countdownEndsAt: nullableTime(p.countdownEndsAt),
    countdownRemainingMs: nullableTime(p.countdownRemainingMs),
    startedAt: nullableTime(p.startedAt),
    racers,
  };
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
