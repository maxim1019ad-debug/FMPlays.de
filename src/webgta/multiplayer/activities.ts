/**
 * Gemeinsame Multiplayer-Aktivitäten (Runde 2): spontane Stadt-Rennen und Coop-Paketsuche.
 * Reine Logik ohne DOM/Three/Netzwerk – der Host führt den Zustand, Clients melden Fortschritt.
 * Kein dauerhaftes Ranking: der Gewinner wird nur kurz angezeigt.
 */

export type ActivityKind = 'race' | 'coop';
export type ActivityPhase = 'countdown' | 'running' | 'finished';

export interface ActivityTarget {
  x: number;
  z: number;
}

export interface ActivityParticipant {
  id: string;
  name: string;
  /** Erreichte Ziele (Ringe bzw. Pakete). */
  progress: number;
  finished: boolean;
  finishedAt: number | null;
  /** Platzierung (1 = Sieger), erst beim Ziel/Ende gesetzt. */
  place: number | null;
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
  /** Anzahl Ziele (Ringe/Pakete). */
  total: number;
  /** Belohnung pro Spieler (Coop: gesamt; Rennen: Siegprämie). */
  reward: number;
  startedAt: number;
  updatedAt: number;
}

/** Ringe entlang der Straßen rund um den Startpunkt (Blockgröße 80 m). */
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

/** Coop-Pakete auf den Straßen rund um den Startpunkt. */
export const COOP_PACKAGES: readonly ActivityTarget[] = [
  { x: 0, z: -40 },
  { x: 0, z: 60 },
  { x: 40, z: 0 },
  { x: 80, z: 0 },
  { x: -40, z: 0 },
];

export const RACE_COUNTDOWN_MS = 4000;
export const RACE_TIME_LIMIT_MS = 120000;
export const COOP_TIME_LIMIT_MS = 240000;
/** Ab dieser Nähe (Meter) zählt ein Ring/Paket. */
export const RACE_RING_RADIUS_M = 14;
export const COOP_PACKAGE_RADIUS_M = 8;
/** Belohnungen in Spiel-Dollar. */
export const RACE_REWARD_PLACES: readonly number[] = [500, 300, 150];
export const RACE_REWARD_FINISH = 60;
export const COOP_REWARD_PER_PACKAGE = 50;
export const MAX_ACTIVITY_PARTICIPANTS = 8;

export function activityTargets(kind: ActivityKind): readonly ActivityTarget[] {
  return kind === 'race' ? RACE_RINGS : COOP_PACKAGES;
}

export function activityLabel(kind: ActivityKind): string {
  return kind === 'race' ? 'Stadtrennen' : 'Coop-Paketjagd';
}

export function activityTargetRadius(kind: ActivityKind): number {
  return kind === 'race' ? RACE_RING_RADIUS_M : COOP_PACKAGE_RADIUS_M;
}

export function raceRewardForPlace(place: number | null): number {
  if (place === null || place < 1) return RACE_REWARD_FINISH;
  return RACE_REWARD_PLACES[place - 1] ?? RACE_REWARD_FINISH;
}

export function coopReward(total: number): number {
  return Math.max(0, Math.floor(total)) * COOP_REWARD_PER_PACKAGE;
}

function cloneParticipant(p: ActivityParticipant): ActivityParticipant {
  return { ...p };
}

export function cloneActivity(state: ActivitySnapshot): ActivitySnapshot {
  return {
    ...state,
    participants: state.participants.map(cloneParticipant),
  };
}

/** Startet eine neue Aktivität (Countdown). Der Starter ist automatisch dabei. */
export function createActivity(
  kind: ActivityKind,
  starterId: string,
  starterName: string,
  now: number,
): ActivitySnapshot {
  const total = activityTargets(kind).length;
  const countdown = kind === 'race' ? RACE_COUNTDOWN_MS : 1500;
  return {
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
      },
    ],
    winnerId: null,
    winnerName: null,
    total,
    reward: kind === 'race' ? RACE_REWARD_PLACES[0]! : coopReward(total),
    startedAt: now,
    updatedAt: now,
  };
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
  next.participants.push({ id, name, progress: 0, finished: false, finishedAt: null, place: null });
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
  if (state.kind === 'coop') {
    // Coop: ein gemeinsamer Paketstrom – jeder kann das nächste Paket liefern.
    if (participant.finished) return false;
    const delivered = totalProgress(state);
    if (index !== delivered) return false;
    const target = activityTargets('coop')[delivered];
    if (!target) return false;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    return Math.hypot(x - target.x, z - target.z) <= activityTargetRadius('coop') + 4;
  }
  if (participant.finished) return false;
  if (index !== participant.progress) return false;
  const target = activityTargets(state.kind)[index];
  if (!target) return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  return Math.hypot(x - target.x, z - target.z) <= activityTargetRadius(state.kind) + 4;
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
  if (next.kind === 'coop') {
    // Gemeinsames Ziel: alle Beteiligten sind fertig, sobald alle Pakete da sind.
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
    if (next.winnerId === null) {
      next.winnerId = id;
      next.winnerName = participant.name;
    }
  }
  next.updatedAt = now;
  finalizeIfDone(next, now);
  return next;
}

/** Beendet die Aktivität, wenn alle fertig sind oder die Zeit abgelaufen ist. */
export function tickActivity(state: ActivitySnapshot | null, now: number): ActivitySnapshot | null {
  if (!state) return null;
  if (state.phase === 'countdown') {
    if (now < state.startsAt) return state;
    const next = cloneActivity(state);
    next.phase = 'running';
    next.endsAt = state.startsAt + (state.kind === 'race' ? RACE_TIME_LIMIT_MS : COOP_TIME_LIMIT_MS);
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
  const done =
    next.kind === 'coop'
      ? totalProgress(next) >= next.total
      : next.participants.length > 0 && next.participants.every((p) => p.finished);
  const expired = next.endsAt !== null && now >= next.endsAt;
  if (!done && !expired) return false;
  next.phase = 'finished';
  if (next.endsAt === null || next.endsAt > now) next.endsAt = now;
  if (next.kind === 'coop') {
    next.updatedAt = now;
    return true;
  }
  // Noch offene Spieler werden nach Fortschritt platziert (Rennen) bzw. bleiben ohne Preis.
  const open = next.participants
    .filter((p) => !p.finished)
    .sort((a, b) => b.progress - a.progress || a.name.localeCompare(b.name));
  let nextPlace = next.participants.filter((p) => p.finished).length + 1;
  for (const participant of open) {
    participant.place = nextPlace;
    nextPlace += 1;
  }
  if (next.winnerId === null) {
    const best = next.participants.find((p) => p.place === 1);
    if (best) {
      next.winnerId = best.id;
      next.winnerName = best.name;
    }
  }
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
  return coopReward(state.total);
}

/** Nächstes Ziel eines Spielers (oder null, wenn fertig/beendet). */
export function nextActivityTarget(state: ActivitySnapshot | null, id: string): ActivityTarget | null {
  if (!state || state.phase === 'finished') return null;
  const participant = state.participants.find((p) => p.id === id);
  if (!participant || participant.finished) return null;
  if (state.kind === 'coop') {
    const delivered = totalProgress(state);
    return delivered < state.total ? activityTargets('coop')[delivered] ?? null : null;
  }
  return activityTargets(state.kind)[participant.progress] ?? null;
}

/** Platzierungsliste für die Anzeige (Sieger zuerst). */
export function activityPlaces(state: ActivitySnapshot): Array<{ name: string; place: number | null; progress: number }> {
  return state.participants
    .map((p) => ({ name: p.name, place: p.place, progress: p.progress }))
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
  const label = activityLabel(state.kind);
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
    return state.kind === 'race'
      ? `${label}: Ring ${self.progress + 1}/${state.total}`
      : `${label}: Paket ${Math.min(state.total, totalProgress(state) + 1)}/${state.total} · Team ${totalProgress(state)}/${state.total}`;
  }
  const reward = activityRewardFor(state, selfId);
  const winner = state.winnerName ? ` · Sieger: ${state.winnerName}` : '';
  if (state.kind === 'race') {
    const place = self?.place ? ` · Dein Platz: ${self.place}` : '';
    return `${label} beendet${winner}${place}${reward > 0 ? ` · +${reward} $` : ''}`;
  }
  const delivered = totalProgress(state);
  return `${label} beendet · ${delivered}/${state.total} Pakete${reward > 0 ? ` · +${reward} $ für alle` : ''}`;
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
