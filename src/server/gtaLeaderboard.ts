import {
  GTA_RACE_LAPS,
  GTA_RACE_TRACK_ID,
  GTA_LEADERBOARD_MAX_ENTRIES,
  isPlausibleGtaRaceResult,
  normalizeGtaVehicleId,
  type GtaLeaderboardEntry,
  type GtaVehicleId,
} from '../data/gtaFm.ts';
import { queryDatabase } from './db.ts';

export interface GtaRaceSubmission {
  trackId: string;
  vehicleId: GtaVehicleId;
  totalMs: number;
  bestLapMs: number | null;
  laps: number;
}

export type GtaRaceSubmissionParse =
  | { ok: true; value: GtaRaceSubmission }
  | { ok: false; error: string };

/** Validiert einen Bestenlisten-Eintrag aus dem Request-Body (rein, ohne DB). */
export function parseGtaRaceSubmission(body: Record<string, unknown>): GtaRaceSubmissionParse {
  const trackId = typeof body.trackId === 'string' && body.trackId.trim() ? body.trackId.trim() : GTA_RACE_TRACK_ID;
  if (trackId !== GTA_RACE_TRACK_ID) {
    return { ok: false, error: 'Unbekannte Rennstrecke.' };
  }
  const rawVehicle = typeof body.vehicleId === 'string' ? body.vehicleId.trim() : '';
  if (rawVehicle !== 'bmr336i' && rawVehicle !== 'tesla' && rawVehicle !== 'motocross') {
    return { ok: false, error: 'Unbekanntes Fahrzeug.' };
  }
  const vehicleId = normalizeGtaVehicleId(rawVehicle);
  const totalMs = Number(body.totalMs);
  const rawBestLap = body.bestLapMs;
  const bestLapMs =
    rawBestLap === null || rawBestLap === undefined || rawBestLap === ''
      ? null
      : Number(rawBestLap);
  const laps = body.laps === undefined ? GTA_RACE_LAPS : Number(body.laps);
  if (!isPlausibleGtaRaceResult({ totalMs, bestLapMs, laps })) {
    return { ok: false, error: 'Rennzeit ist nicht plausibel.' };
  }
  return { ok: true, value: { trackId, vehicleId, totalMs, bestLapMs, laps } };
}

interface GtaRaceTimeRow {
  id: number;
  username: string;
  vehicle_id: string;
  total_ms: number;
  best_lap_ms: number | null;
  created_at: string | Date;
}

function mapRow(row: GtaRaceTimeRow): GtaLeaderboardEntry {
  const createdMs = row.created_at instanceof Date ? row.created_at.getTime() : Date.parse(String(row.created_at));
  return {
    id: `db-${row.id}`,
    username: row.username,
    vehicleId: normalizeGtaVehicleId(row.vehicle_id),
    totalMs: Number(row.total_ms),
    bestLapMs: row.best_lap_ms === null || row.best_lap_ms === undefined ? null : Number(row.best_lap_ms),
    createdAt: Number.isFinite(createdMs) ? createdMs : 0,
  };
}

/** Lädt die schnellsten Rennzeiten einer Strecke aus der Datenbank. */
export async function listGtaLeaderboard(
  trackId: string = GTA_RACE_TRACK_ID,
  limit: number = GTA_LEADERBOARD_MAX_ENTRIES,
): Promise<GtaLeaderboardEntry[]> {
  const safeLimit = Math.max(1, Math.min(GTA_LEADERBOARD_MAX_ENTRIES, Math.trunc(limit)));
  const rows = await queryDatabase<GtaRaceTimeRow>(
    `SELECT id, username, vehicle_id, total_ms, best_lap_ms, created_at
       FROM gta_fm_race_times
      WHERE track_id = $1
      ORDER BY total_ms ASC, created_at ASC
      LIMIT $2`,
    [trackId, safeLimit],
  );
  return rows.map(mapRow);
}

/** Speichert eine Rennzeit und gibt den erzeugten Eintrag zurück. */
export async function insertGtaRaceTime(
  accountRef: string,
  username: string,
  submission: GtaRaceSubmission,
): Promise<GtaLeaderboardEntry> {
  const rows = await queryDatabase<GtaRaceTimeRow>(
    `INSERT INTO gta_fm_race_times (account_ref, username, track_id, vehicle_id, total_ms, best_lap_ms)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, username, vehicle_id, total_ms, best_lap_ms, created_at`,
    [
      accountRef.slice(0, 64),
      username.slice(0, 64),
      submission.trackId,
      submission.vehicleId,
      submission.totalMs,
      submission.bestLapMs,
    ],
  );
  return mapRow(rows[0]);
}
