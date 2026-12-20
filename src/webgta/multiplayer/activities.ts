/**
 * Gemeinsame Multiplayer-Aktivitäten: Rennen gegeneinander (auf vorhandenen Strecken
 * oder der alten Stadtrunde) und Coop-Beutezug (gemeinsam Beute holen) mit Team-Punkten.
 * Reine Logik ohne DOM/Three/Netzwerk – der Host führt den Zustand, Clients melden Fortschritt.
 */

import { RACE_TRACK_DEFS, isRaceTrackId, type RaceTrackId } from '../races/raceData.ts';

export type ActivityKind = 'race' | 'coop' | 'heist' | 'cruise';

/** Rennen ist Einzelwertung; Coop, Heist und Spazierfahrt sind gemeinsame Team-Ziele. */
export function isGroupActivity(kind: ActivityKind): boolean {
  return kind !== 'race';
}
export type ActivityPhase = 'countdown' | 'running' | 'finished';

export interface ActivityTarget {
  x: number;
  z: number;
  /** Trefferradius (nur Strecken-Checkpoints); sonst gilt der Standardradius. */
  radius?: number;
}

export interface ActivityParticipant {
  id: string;
  name: string;
  /** Erreichte Ziele (Ringe/Checkpoints bzw. Beute). */
  progress: number;
  finished: boolean;
  finishedAt: number | null;
  /** Platzierung (1 = Sieger), erst beim Ziel/Ende gesetzt. */
  place: number | null;
  /** Persönliche Punkte (fließen in die Team-Punkte ein). */
  points?: number;
}

export interface ActivitySnapshot {
  kind: ActivityKind;
  phase: ActivityPhase;
  /** Uhrzeit (Host-Millisekunden), ab der das Rennen läuft. */
  startsAt: number;
  /** Späteste Uhrzeit für das Ende (null = noch offen). */
  endsAt: number | null;
  participants: ActivityParticipant[];
  winnerId: string | null;
  winnerName: string | null;
  /** Anzahl Ziele (Checkpoints/Beute). */
  total: number;
  /** Belohnung pro Spieler (Coop: gesamt; Rennen: Siegprämie). */
  reward: number;
  /** Gewählte vorhandene Strecke (nur Rennen); fehlt bei der alten Stadtrunde. */
  trackId?: RaceTrackId;
  trackName?: string;
  /** Gemeinsame Team-Punkte (Coop: gesammelt, Rennen: Summe aller Fahrer). */
  teamPoints?: number;
  startedAt: number;
  updatedAt: number;
}

/** Ringe entlang der Straßen rund um den Startpunkt (Blockgröße 80 m) – alte Stadtrunde. */
export const RACE_RINGS: readonly ActivityTarget[] = [
  { x: 0, z: 40 },
  { x: 0, z: 80 },
  { x: 40, z: 80 },
  { x: 80, z: 80 },
  { x: 80, z: 40 },
  { x: 80, z: 0 },
  { x: 40, z: 0 },
  { x: 0, z: 0 },
];

/** Coop-Beute (Pakete) auf den Straßen rund um den Startpunkt. */
export const COOP_PACKAGES: readonly ActivityTarget[] = [
  { x: 0, z: -40 },
  { x: 0, z: 60 },
  { x: 40, z: 0 },
  { x: 80, z: 0 },
  { x: -40, z: 0 },
];

/** Heist-Beutezug: sechs Beutesäcke über mehrere Straßenblöcke verteilt. */
export const HEIST_TARGETS: readonly ActivityTarget[] = [
  { x: -40, z: -80 },
  { x: -120, z: -80 },
  { x: -160, z: 0 },
  { x: -120, z: 80 },
  { x: -40, z: 120 },
  { x: 40, z: 80 },
];

/** Spazierfahrt: fünf entspannte Stopps durch die Stadt (keine Belohnung, nur gemeinsam fahren). */
export const CRUISE_TARGETS: readonly ActivityTarget[] = [
  { x: 40, z: -40 },
  { x: 120, z: -40 },
  { x: 160, z: 40 },
  { x: 120, z: 120 },
  { x: 40, z: 80 },
];

export const HEIST_TIME_LIMIT_MS = 240000;
export const CRUISE_TIME_LIMIT_MS = 300000;
export const HEIST_REWARD_PER_BAG = 120;
export const CRUISE_REWARD = 0;

export const RACE_COUNTDOWN_MS = 4000;
export const RACE_TIME_LIMIT_MS = 120000;
export const COOP_TIME_LIMIT_MS = 240000;
/** Ab dieser Nähe (Meter) zählt ein Ring/Checkpoint/Beute-Paket. */
export const RACE_RING_RADIUS_M = 14;
export const COOP_PACKAGE_RADIUS_M = 8;
/** Belohnungen in Spiel-Dollar. */
export const RACE_REWARD_PLACES: readonly number[] = [500, 300, 150];
export const RACE_REWARD_FINISH = 60;
export const COOP_REWARD_PER_PACKAGE = 50;
/** Team-Punkte: Coop pro Beute-Paket, Rennen je Platzierung. */
export const COOP_TEAM_POINTS_PER_PACKAGE = 100;
export const RACE_TEAM_POINTS_BY_PLACE: readonly number[] = [100, 60, 30];
export const RACE_TEAM_POINTS_FINISH = 20;
export const MAX_ACTIVITY_PARTICIPANTS = 8;

/** Startet der Host ein Rennen ohne Streckenwahl, bleibt die alte Stadtrunde (Kompatibilität). */
export function activityTargets(kind: ActivityKind, trackId?: RaceTrackId): readonly ActivityTarget[] {
  if (kind === 'coop') return COOP_PACKAGES;
  if (kind === 'heist') return HEIST_TARGETS;
  if (kind === 'cruise') return CRUISE_TARGETS;
  if (trackId && isRaceTrackId(trackId)) {
    const track = RACE_TRACK_DEFS[trackId];
    return track.checkpoints.map((checkpoint) => ({
      x: checkpoint.x,
      z: checkpoint.z,
      radius: checkpoint.radius,
    }));
  }
  return RACE_RINGS;
}

export function raceTrackLabel(trackId: RaceTrackId): string {
  return RACE_TRACK_DEFS[trackId].name;
}

export function activityLabel(kind: ActivityKind, trackName?: string): string {
  if (kind === 'race') return trackName ? `Rennen: ${trackName}` : 'Stadtrennen';
  if (kind === 'heist') return 'Heist: Beutezug';
  if (kind === 'cruise') return 'Spazierfahrt';
  return 'Coop-Paketjagd';
}

export function activityTargetRadius(kind: ActivityKind, trackId?: RaceTrackId, index?: number): number {
  if (isGroupActivity(kind)) return COOP_PACKAGE_RADIUS_M;
  if (trackId && isRaceTrackId(trackId) && index !== undefined) {
    const target = RACE_TRACK_DEFS[trackId].checkpoints[index];
    if (target) return target.radius;
  }
  return RACE_RING_RADIUS_M;
}

export function raceRewardForPlace(place: number | null): number {
  if (place === null || place < 1) return RACE_REWARD_FINISH;
  return RACE_REWARD_PLACES[place - 1] ?? RACE_REWARD_FINISH;
}

export function raceTeamPointsForPlace(place: number | null): number {
  if (place === null || place < 1) return RACE_TEAM_POINTS_FINISH;
  return RACE_TEAM_POINTS_BY_PLACE[place - 1] ?? RACE_TEAM_POINTS_FINISH;
}

export function coopReward(total: number): number {
  return Math.max(0, Math.floor(total)) * COOP_REWARD_PER_PACKAGE;
}

/** Belohnung je Ziel für gemeinsame Aktivitäten (Coop, Heist, Spazierfahrt). */
export function groupRewardPerTarget(kind: ActivityKind): number {
  if (kind === 'heist') return HEIST_REWARD_PER_BAG;
  if (kind === 'cruise') return CRUISE_REWARD;
  return COOP_REWARD_PER_PACKAGE;
}

export function groupReward(kind: ActivityKind, total: number): number {
  return Math.max(0, Math.floor(total)) * groupRewardPerTarget(kind);
}

export function totalTeamPoints(state: ActivitySnapshot): number {
  return state.participants.reduce((sum, participant) => sum + Math.max(0, Math.round(participant.points ?? 0)), 0);
}

function cloneParticipant(p: ActivityParticipant): ActivityParticipant {
  return { ...p, points: Math.max(0, Math.round(p.points ?? 0)) };
}

export function cloneActivity(state: ActivitySnapshot): ActivitySnapshot {
  const participantPoints = state.participants.reduce((sum, p) => sum + Math.max(0, Math.round(p.points ?? 0)), 0);
  const teamPoints =
    typeof state.teamPoints === 'number' && Number.isFinite(state.teamPoints)
      ? Math.max(isGroupActivity(state.kind) ? state.teamPoints : 0, participantPoints)
      : participantPoints;
  return {
    ...state,
    participants: state.participants.map(cloneParticipant),
    teamPoints,
  };
}

/** Startet eine neue Aktivität (Countdown). Der Starter ist automatisch dabei. */
export function createActivity(
  kind: ActivityKind,
  starterId: string,
  starterName: string,
  now: number,
  options: { trackId?: RaceTrackId } = {},
): ActivitySnapshot {
  const trackId = kind === 'race' && options.trackId && isRaceTrackId(options.trackId) ? options.trackId : undefined;
  const targets = activityTargets(kind, trackId);
  const total = targets.length;
  const countdown = kind === 'race' ? RACE_COUNTDOWN_MS : kind === 'cruise' ? 3000 : kind === 'heist' ? 2500 : 1500;
  const state: ActivitySnapshot = {
    kind,
    phase: 'countdown',
    startsAt: now + countdown,
    endsAt: null,
    participants: [
      {
        id: starterId,
        name: starterName,
        progress: 0,
        finished: false,
        finishedAt: null,
        place: null,
        points: 0,
      },
    ],
    winnerId: null,
    winnerName: null,
    total,
    reward: kind === 'race' ? RACE_REWARD_PLACES[0]! : groupReward(kind, total),
    teamPoints: 0,
    startedAt: now,
    updatedAt: now,
  };
  if (trackId) {
    state.trackId = trackId;
    state.trackName = raceTrackLabel(trackId);
  }
  return state;
}

/** Fügt einen Spieler hinzu (nur solange die Aktivität noch nicht beendet ist). */
export function joinActivity(
  state: ActivitySnapshot,
  id: string,
  name: string,
  now: number,
): ActivitySnapshot | null {
  if (state.phase === 'finished') return null;
  if (state.participants.some((p) => p.id === id)) return state;
  if (state.participants.length >= MAX_ACTIVITY_PARTICIPANTS) return null;
  const next = cloneActivity(state);
  next.participants.push({ id, name, progress: 0, finished: false, finishedAt: null, place: null, points: 0 });
  next.updatedAt = now;
  return next;
}

/** Entfernt einen Spieler (z. B. beim Verlassen des Raums). Letzter Spieler beendet die Aktivität. */
export function removeActivityParticipant(
  state: ActivitySnapshot,
  id: string,
  now: number,
): ActivitySnapshot | null {
  if (!state.participants.some((p) => p.id === id)) return state;
  const next = cloneActivity(state);
  next.participants = next.participants.filter((p) => p.id !== id);
  next.updatedAt = now;
  if (next.participants.length === 0) return null;
  next.teamPoints = isGroupActivity(state.kind) ? (next.teamPoints ?? 0) : totalTeamPoints(next);
  if (next.phase !== 'finished') finalizeIfDone(next, now);
  return next;
}

/** Positionsprüfung für ein gemeldetes Ziel (Schutz vor Cheat-/Fehlermeldungen). */
export function isValidProgressReport(
  state: ActivitySnapshot,
  id: string,
  index: number,
  x: number,
  z: number,
): boolean {
  if (state.phase !== 'running') return false;
  const participant = state.participants.find((p) => p.id === id);
  if (!participant) return false;
  if (isGroupActivity(state.kind)) {
    // Coop/Heist/Spazierfahrt: ein gemeinsamer Ziel-Strom – jeder kann das nächste Ziel liefern.
    if (participant.finished) return false;
    const delivered = totalProgress(state);
    if (index !== delivered) return false;
    const target = activityTargets(state.kind)[delivered];
    if (!target) return false;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    return Math.hypot(x - target.x, z - target.z) <= activityTargetRadius(state.kind) + 4;
  }
  if (participant.finished) return false;
  if (index !== participant.progress) return false;
  const targets = activityTargets(state.kind, state.trackId);
  const target = targets[index];
  if (!target) return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  return Math.hypot(x - target.x, z - target.z) <= activityTargetRadius(state.kind, state.trackId, index) + 4;
}

/**
 * Meldet das Erreichen des nächsten Ziels. Nur der exakt nächste Index in Reichweite zählt.
 * Liefert den neuen Zustand oder null, wenn die Meldung ungültig ist.
 */
export function recordProgress(
  state: ActivitySnapshot,
  id: string,
  index: number,
  x: number,
  z: number,
  now: number,
): ActivitySnapshot | null {
  if (!isValidProgressReport(state, id, index, x, z)) return null;
  const next = cloneActivity(state);
  const participant = next.participants.find((p) => p.id === id)!;
  participant.progress += 1;
  if (isGroupActivity(next.kind)) {
    // Gemeinsames Ziel: Team-Punkte wachsen mit jedem abgelieferten Ziel (Spazierfahrt: 0).
    const perTarget = next.kind === 'coop' ? COOP_TEAM_POINTS_PER_PACKAGE : next.kind === 'heist' ? 150 : 0;
    next.teamPoints = Math.max(next.teamPoints ?? 0, 0) + perTarget;
    if (totalProgress(next) >= next.total) {
      for (const p of next.participants) {
        p.finished = true;
        p.finishedAt = p.finishedAt ?? now;
      }
    }
  } else if (participant.progress >= next.total) {
    participant.finished = true;
    participant.finishedAt = now;
    const finishedBefore = next.participants.filter((p) => p.finished && p.id !== id).length;
    participant.place = finishedBefore + 1;
    participant.points = Math.max(participant.points ?? 0, raceTeamPointsForPlace(participant.place));
    if (next.winnerId === null) {
      next.winnerId = id;
      next.winnerName = participant.name;
    }
    next.teamPoints = totalTeamPoints(next);
  }
  next.updatedAt = now;
  finalizeIfDone(next, now);
  if (next.kind === 'race') next.teamPoints = totalTeamPoints(next);
  return next;
}

/** Beendet die Aktivität, wenn alle fertig sind oder die Zeit abgelaufen ist. */
export function tickActivity(state: ActivitySnapshot | null, now: number): ActivitySnapshot | null {
  if (!state) return null;
  if (state.phase === 'countdown') {
    if (now < state.startsAt) return state;
    const next = cloneActivity(state);
    next.phase = 'running';
    next.endsAt =
      state.startsAt +
      (state.kind === 'race'
        ? RACE_TIME_LIMIT_MS
        : state.kind === 'heist'
          ? HEIST_TIME_LIMIT_MS
          : state.kind === 'cruise'
            ? CRUISE_TIME_LIMIT_MS
            : COOP_TIME_LIMIT_MS);
    next.updatedAt = now;
    return next;
  }
  if (state.phase === 'running') {
    const next = cloneActivity(state);
    const changed = finalizeIfDone(next, now);
    return changed ? next : state;
  }
  return state;
}

function finalizeIfDone(next: ActivitySnapshot, now: number): boolean {
  const done = isGroupActivity(next.kind)
    ? totalProgress(next) >= next.total
    : next.participants.length > 0 && next.participants.every((p) => p.finished);
  const expired = next.endsAt !== null && now >= next.endsAt;
  if (!done && !expired) return false;
  next.phase = 'finished';
  if (next.endsAt === null || next.endsAt > now) next.endsAt = now;
  if (isGroupActivity(next.kind)) {
    const perTarget = next.kind === 'coop' ? COOP_TEAM_POINTS_PER_PACKAGE : 0;
    next.teamPoints = Math.max(next.teamPoints ?? 0, totalProgress(next) * perTarget);
    next.updatedAt = now;
    return true;
  }
  // Noch offene Spieler werden nach Fortschritt platziert (Rennen).
  const open = next.participants
    .filter((p) => !p.finished)
    .sort((a, b) => b.progress - a.progress || a.name.localeCompare(b.name));
  let nextPlace = next.participants.filter((p) => p.finished).length + 1;
  for (const participant of open) {
    participant.place = nextPlace;
    participant.points = Math.max(participant.points ?? 0, raceTeamPointsForPlace(participant.place));
    nextPlace += 1;
  }
  if (next.winnerId === null) {
    const best = next.participants.find((p) => p.place === 1);
    if (best) {
      next.winnerId = best.id;
      next.winnerName = best.name;
    }
  }
  next.teamPoints = totalTeamPoints(next);
  next.updatedAt = now;
  return true;
}

/** Belohnung für einen Spieler nach Ende der Aktivität (0 = nichts). */
export function activityRewardFor(state: ActivitySnapshot | null, id: string): number {
  if (!state || state.phase !== 'finished') return 0;
  const participant = state.participants.find((p) => p.id === id);
  if (!participant) return 0;
  if (state.kind === 'race') {
    if (!participant.finished) return 0;
    return raceRewardForPlace(participant.place);
  }
  if (totalProgress(state) < state.total) return 0;
  if (state.kind === 'cruise') return 0;
  return groupReward(state.kind, state.total);
}

/** Nächstes Ziel eines Spielers (oder null, wenn fertig/beendet). */
export function nextActivityTarget(state: ActivitySnapshot | null, id: string): ActivityTarget | null {
  if (!state || state.phase === 'finished') return null;
  const participant = state.participants.find((p) => p.id === id);
  if (!participant || participant.finished) return null;
  if (isGroupActivity(state.kind)) {
    const delivered = totalProgress(state);
    return delivered < state.total ? activityTargets(state.kind)[delivered] ?? null : null;
  }
  return activityTargets(state.kind, state.trackId)[participant.progress] ?? null;
}

/** Platzierungsliste für die Anzeige (Sieger zuerst). */
export function activityPlaces(
  state: ActivitySnapshot,
): Array<{ name: string; place: number | null; progress: number; points: number }> {
  return state.participants
    .map((p) => ({ name: p.name, place: p.place, progress: p.progress, points: Math.max(0, Math.round(p.points ?? 0)) }))
    .sort((a, b) => {
      const pa = a.place ?? 99;
      const pb = b.place ?? 99;
      return pa - pb || b.progress - a.progress;
    });
}

/** Kurzer Statustext für HUD/Panel. */
export function activityStatusText(state: ActivitySnapshot | null, selfId: string, now = Date.now()): string {
  if (!state) return '';
  const self = state.participants.find((p) => p.id === selfId);
  const label = activityLabel(state.kind, state.trackName);
  if (state.phase === 'countdown') {
    const seconds = Math.max(1, Math.ceil((state.startsAt - now) / 1000));
    return `${label}: Countdown ${seconds} …`;
  }
  if (state.phase === 'running') {
    if (!self) return `${label} läuft – „Mitmachen“ tritt bei.`;
    if (self.finished) {
      const place = self.place ?? 1;
      return `${label}: Platz ${place} – warte auf die anderen …`;
    }
    const unit = state.kind === 'coop' ? 'Paket' : state.kind === 'heist' ? 'Beute' : 'Stopp';
    return state.kind === 'race'
      ? `${label}: Checkpoint ${self.progress + 1}/${state.total}`
      : `${label}: ${unit} ${Math.min(state.total, totalProgress(state) + 1)}/${state.total} · Team ${totalProgress(state)}/${state.total} · ${state.teamPoints ?? 0} Punkte`;
  }
  const reward = activityRewardFor(state, selfId);
  const winner = state.winnerName ? ` · Sieger: ${state.winnerName}` : '';
  if (state.kind === 'race') {
    const place = self?.place ? ` · Dein Platz: ${self.place}` : '';
    return `${label} beendet${winner}${place} · Team ${state.teamPoints ?? 0} Punkte${reward > 0 ? ` · +${reward} $` : ''}`;
  }
  const delivered = totalProgress(state);
  const units = state.kind === 'coop' ? 'Pakete' : state.kind === 'heist' ? 'Beute' : 'Stopps';
  return `${label} beendet · ${delivered}/${state.total} ${units} · Team ${state.teamPoints ?? 0} Punkte${reward > 0 ? ` · +${reward} $ für alle` : ''}`;
}

export function totalProgress(state: ActivitySnapshot): number {
  return state.participants.reduce((n, p) => n + p.progress, 0);
}

/**
 * Sichtbarkeits-/Datenraten-Helfer: Sollen Zustände an einen bestimmten Client gesendet werden,
 * und liegt ein fremder Spieler in Sichtweite? Hält die Datenrate niedrig.
 */
export const STATE_SEND_INTERVAL_MS = 80;
export const VISIBLE_DISTANCE_M = 260;

export function shouldSendState(lastSentAt: number, now: number, minIntervalMs = STATE_SEND_INTERVAL_MS): boolean {
  if (!Number.isFinite(lastSentAt)) return true;
  return now - lastSentAt >= minIntervalMs;
}

export function isWithinVisibleDistance(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  maxDistanceM = VISIBLE_DISTANCE_M,
): boolean {
  if (!Number.isFinite(ax) || !Number.isFinite(az) || !Number.isFinite(bx) || !Number.isFinite(bz)) return true;
  return Math.hypot(ax - bx, az - bz) <= maxDistanceM;
}
