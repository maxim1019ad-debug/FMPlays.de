import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  DEFAULT_COLOR,
  generateRoomCode,
  isDuplicateRoomCodeError,
  isStoredRoomStale,
  isValidRoomCode,
  normalizeColor,
  normalizeRoomCode,
  pickHost,
  roomFullMessage,
  roomNotFoundMessage,
  sanitizePlayerName,
  selectRoomMembers,
  type ConnectionStatus,
  type RoomMember,
} from './roomLogic.ts';
import {
  MP_RACE_COUNTDOWN_MS,
  allMembersReady,
  getMpRaceTrack,
  isMpRaceRouteId,
  mpRaceRouteName,
  normalizeMpRaceLaps,
  parseRaceStatePayload,
  type MpRacePhase,
  type MpRaceRouteId,
  type RaceTelemetry,
  type RoomRaceSnapshot,
} from './raceLogic.ts';
import {
  sanitizeVehiclePosition,
  type NetVehiclePosition,
  type RemoteRenderPlayer,
} from './smoothing.ts';
import {
  MULTIPLAYER_MISSING_TABLES_MESSAGE,
  VOLLGAS_PLAYERS_TABLE,
  VOLLGAS_ROOMS_TABLE,
  describeSupabaseError,
  getSupabaseClient,
  isMissingTableError,
  isSupabaseConfigured,
} from './supabaseClient.ts';

export type { ConnectionStatus } from './roomLogic.ts';
export type { RemoteRenderPlayer } from './smoothing.ts';

export interface RoomSessionSnapshot {
  status: ConnectionStatus;
  code: string | null;
  selfId: string;
  name: string;
  color: string;
  members: RoomMember[];
  hostId: string;
  isHost: boolean;
  error: string | null;
  notice: string | null;
  tableWarning: string | null;
  slot: number;
  /** v1.33: Laufendes oder vorgeschlagenes Mehrspieler-Rennen. */
  race: RoomRaceSnapshot | null;
}

export interface VollgasRaceTelemetryPayload {
  raceId: string;
  lap: number;
  laps: number;
  progress: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface VollgasPositionPayload {
  x: number;
  z: number;
  yaw: number;
  vehicleId: string;
  paint: number | null;
  speed: number;
  brake: boolean;
  race?: VollgasRaceTelemetryPayload;
}

export interface VollgasRoomSession {
  readonly selfId: string;
  subscribe(listener: (snapshot: RoomSessionSnapshot) => void): () => void;
  getSnapshot(): RoomSessionSnapshot;
  probeTables(): Promise<boolean>;
  createRoom(name: string, color?: string): Promise<{ ok: boolean; code?: string; error?: string }>;
  joinRoom(code: string, name: string, color?: string): Promise<{ ok: boolean; error?: string }>;
  leave(): Promise<void>;
  closeRoom(): Promise<void>;
  sendPosition(position: VollgasPositionPayload): void;
  getRemotePlayers(now: number): RemoteRenderPlayer[];
  /** v1.33: Spielleitung schlägt Strecke und Runden vor (Lobby). */
  proposeRace(routeId: MpRaceRouteId, laps: number): boolean;
  /** v1.33: Eigenen Bereit-Status in der Lobby setzen. */
  setRaceReady(ready: boolean): void;
  /** v1.33: Spielleitung startet notfalls auch, wenn nicht alle bereit sind. */
  forceStartRace(): void;
  /** v1.33: Neues Rennen mit gleicher Strecke und gleichen Runden. */
  rematchRace(): void;
  /** v1.33: Rennen für alle beenden und zurück zur freien Fahrt. */
  leaveRace(): void;
  /** v1.33: Eigene Zielzeit melden und in die Tabelle schreiben. */
  finishRace(result: { timeMs: number; laps: number; routeId: MpRaceRouteId }): Promise<void>;
}

const POSITION_STALE_MS = 4500;

function createId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // Rückfall unten
  }
  return `v-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function channelName(code: string): string {
  return `vollgas-room-${code}`;
}

interface PresenceMeta {
  id: string;
  name: string;
  color: string;
  joinedAt: number;
}

function readPresence(state: Record<string, PresenceMeta[] | undefined>): PresenceMeta[] {
  const list: PresenceMeta[] = [];
  for (const entries of Object.values(state ?? {})) {
    if (!Array.isArray(entries)) continue;
    for (const meta of entries) {
      if (meta && typeof meta.id === 'string' && typeof meta.name === 'string') {
        list.push(meta);
      }
    }
  }
  return list;
}

export function createVollgasRoomSession(options: { selfId?: string } = {}): VollgasRoomSession {
  const selfId = options.selfId ?? createId();
  const listeners = new Set<(snapshot: RoomSessionSnapshot) => void>();
  const remotePositions = new Map<string, NetVehiclePosition>();

  let status: ConnectionStatus = 'idle';
  let code: string | null = null;
  let name = 'Fahrer';
  let color = DEFAULT_COLOR;
  let hostId = '';
  let members: RoomMember[] = [];
  let slot = 0;
  let error: string | null = null;
  let notice: string | null = null;
  let tableWarning: string | null = null;

  let channel: RealtimeChannel | null = null;
  let leaving = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempts = 0;
  let tableChecked = false;
  let tableAvailable = false;
  let persistTimer: ReturnType<typeof setInterval> | null = null;
  let persistSoonTimer: ReturnType<typeof setTimeout> | null = null;
  let introducing = false;
  let introduceTimeout: ReturnType<typeof setTimeout> | null = null;
  let joinResolve: ((result: { ok: boolean; error?: string }) => void) | null = null;
  let connectedOnce = false;
  let hadDisconnected = false;
  let reconnectSyncPending = false;
  let syncRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let noticeClearTimer: ReturnType<typeof setTimeout> | null = null;

  interface InternalRace {
    raceId: string;
    routeId: MpRaceRouteId;
    laps: number;
    phase: MpRacePhase;
    ready: Set<string>;
    /** v1.34: Wer beim Start dabei war, fährt mit; später Dazugekommene schauen zu. */
    participants: Set<string>;
    spectators: Set<string>;
    countdownTimer: ReturnType<typeof setTimeout> | null;
    countdownEndsAt: number | null;
    startedAt: number | null;
  }
  interface InternalTelemetry {
    raceId: string;
    lap: number;
    laps: number;
    progress: number;
    finished: boolean;
    finishTimeMs: number | null;
    place: number | null;
  }
  let race: InternalRace | null = null;
  const raceTelemetry = new Map<string, InternalTelemetry>();
  let lastRaceNotify = 0;

  function buildRaceSnapshot(): RoomRaceSnapshot | null {
    if (!race) return null;
    const active = race;
    const lobby = active.phase === 'lobby';
    const racers: RaceTelemetry[] = members
      .filter((member) => lobby || active.participants.has(member.id))
      .map((member) => {
        const t = raceTelemetry.get(member.id);
        const same = t && t.raceId === active.raceId;
        return {
          id: member.id,
          name: member.name,
          lap: same ? Math.max(1, Math.min(active.laps, t.lap)) : 1,
          laps: active.laps,
          progress: same ? t.progress : 0,
          finished: same ? t.finished : false,
          finishTimeMs: same ? t.finishTimeMs : null,
          place: same ? t.place : null,
        };
      });
    const spectatorIds = lobby
      ? []
      : members.filter((member) => !active.participants.has(member.id)).map((member) => member.id);
    return {
      raceId: active.raceId,
      routeId: active.routeId,
      routeName: mpRaceRouteName(active.routeId),
      laps: active.laps,
      phase: active.phase,
      readyIds: [...active.ready].filter((id) => members.some((member) => member.id === id)),
      racers,
      spectatorIds,
      countdownEndsAt: active.countdownEndsAt,
      startedAt: active.startedAt,
    };
  }

  function snapshot(): RoomSessionSnapshot {
    return {
      status,
      code,
      selfId,
      name,
      color,
      members: members.map((member) => ({ ...member })),
      hostId,
      isHost: hostId === selfId && selfId !== '',
      error,
      notice,
      tableWarning,
      slot,
      race: buildRaceSnapshot(),
    };
  }

  function notify(): void {
    const snap = snapshot();
    for (const listener of listeners) listener(snap);
  }

  function notifyRace(): void {
    const now = Date.now();
    if (now - lastRaceNotify < 180) return;
    lastRaceNotify = now;
    notify();
  }

  function clearRaceCountdown(): void {
    if (race?.countdownTimer) {
      clearTimeout(race.countdownTimer);
      race.countdownTimer = null;
    }
  }

  function resetRaceLocal(): void {
    clearRaceCountdown();
    race = null;
    raceTelemetry.clear();
  }

  function clearNoticeTimer(): void {
    if (noticeClearTimer) {
      clearTimeout(noticeClearTimer);
      noticeClearTimer = null;
    }
  }

  function clearSyncRetry(): void {
    if (syncRetryTimer) {
      clearTimeout(syncRetryTimer);
      syncRetryTimer = null;
    }
  }

  function setTimedNotice(message: string): void {
    clearNoticeTimer();
    notice = message;
    noticeClearTimer = setTimeout(() => {
      noticeClearTimer = null;
      if (notice === message) {
        notice = null;
        notify();
      }
    }, 6000);
  }

  function finishReconnectSync(message: string): void {
    if (!reconnectSyncPending) return;
    reconnectSyncPending = false;
    clearSyncRetry();
    setTimedNotice(message);
  }

  function raceStatePayload(active: InternalRace, to?: string): Record<string, unknown> {
    const remaining =
      active.phase === 'countdown' && active.countdownEndsAt !== null
        ? Math.max(0, active.countdownEndsAt - Date.now())
        : null;
    const racers = [...raceTelemetry.entries()]
      .filter(([id, t]) => t.raceId === active.raceId && active.participants.has(id))
      .map(([id, t]) => ({
        id,
        name: members.find((member) => member.id === id)?.name ?? '',
        lap: t.lap,
        laps: t.laps,
        progress: t.progress,
        finished: t.finished,
        finishTimeMs: t.finishTimeMs,
        place: t.place,
      }));
    return {
      kind: 'state',
      from: selfId,
      ...(to ? { to } : {}),
      raceId: active.raceId,
      routeId: active.routeId,
      laps: active.laps,
      phase: active.phase,
      readyIds: [...active.ready],
      participantIds: [...active.participants],
      spectatorIds: [...active.spectators],
      countdownEndsAt: active.countdownEndsAt,
      countdownRemainingMs: remaining,
      startedAt: active.startedAt,
      racers,
    };
  }

  function broadcastRaceState(to?: string): void {
    if (!race) return;
    broadcastRace(raceStatePayload(race, to));
  }

  /**
   * v1.34: Zielplätze immer aus allen bekannten Zielzeiten neu berechnen.
   * So bleibt der Platz auch dann richtig, wenn jemand offline ins Ziel kam
   * oder ein späteres Ziel den eigenen Platz noch verschiebt.
   */
  function refreshFinishedPlaces(active: InternalRace): boolean {
    const finished = [...raceTelemetry.entries()]
      .filter(([, t]) => t.raceId === active.raceId && t.finished && t.finishTimeMs !== null)
      .sort((a, b) => (a[1].finishTimeMs! - b[1].finishTimeMs!) || a[0].localeCompare(b[0]));
    let selfChanged = false;
    finished.forEach(([id, t], index) => {
      const place = index + 1;
      if (t.place !== place) {
        t.place = place;
        if (id === selfId) selfChanged = true;
      }
    });
    return selfChanged;
  }

  function persistOwnPlaceIfChanged(active: InternalRace, changed: boolean): void {
    if (!changed) return;
    const own = raceTelemetry.get(selfId);
    if (own && own.raceId === active.raceId && own.finished && own.finishTimeMs !== null && own.place !== null) {
      void saveOwnRaceResult(active, own.finishTimeMs, own.place);
    }
  }

  function requestRaceSync(): void {
    if (!code || status !== 'connected' || leaving) return;
    if (hostId === selfId && selfId !== '') {
      if (race) broadcastRaceState();
      return;
    }
    broadcastRace({ kind: 'sync-request', from: selfId });
  }

  function broadcastRace(payload: Record<string, unknown>): void {
    if (!channel || !code || status !== 'connected') return;
    try {
      void channel.send({ type: 'broadcast', event: 'race', payload });
    } catch {
      // Nächster Startversuch oder Zuruf über Realtime.
    }
  }

  function armRaceCountdown(raceId: string, delayMs = MP_RACE_COUNTDOWN_MS): void {
    if (!race || race.raceId !== raceId) return;
    if (race.countdownTimer) clearTimeout(race.countdownTimer);
    const wait = Math.max(0, Math.round(delayMs));
    if (race.countdownEndsAt === null) race.countdownEndsAt = Date.now() + wait;
    race.countdownTimer = setTimeout(() => {
      if (!race || race.raceId !== raceId) return;
      race.countdownTimer = null;
      if (race.phase === 'countdown') {
        race.phase = 'running';
        race.startedAt = race.startedAt ?? Date.now();
        notify();
      }
    }, wait);
  }

  async function clearOwnRaceResult(): Promise<void> {
    if (!tableAvailable || !code) return;
    const roomCode = code;
    try {
      await getSupabaseClient()
        .from(VOLLGAS_PLAYERS_TABLE)
        .update({ race_id: null, race_route: null, race_laps: null, race_time_ms: null, race_place: null, race_finished_at: null })
        .eq('room_code', roomCode)
        .eq('player_id', selfId);
    } catch {
      // Tabellen sind optional; das Rennen läuft auch ohne Eintrag.
    }
  }

  async function saveOwnRaceResult(active: InternalRace, timeMs: number, place: number): Promise<void> {
    if (!tableAvailable || !code) return;
    const roomCode = code;
    const mine = members.find((member) => member.id === selfId);
    const nowIso = new Date().toISOString();
    try {
      await getSupabaseClient()
        .from(VOLLGAS_PLAYERS_TABLE)
        .upsert(
          {
            room_code: roomCode,
            player_id: selfId,
            name: mine?.name ?? name,
            color: mine?.color ?? color,
            slot: mine?.slot ?? slot,
            vehicle_id: 'rally',
            last_seen_at: nowIso,
            race_id: active.raceId,
            race_route: active.routeId,
            race_laps: active.laps,
            race_time_ms: timeMs,
            race_place: place,
            race_finished_at: nowIso,
          },
          { onConflict: 'room_code,player_id' },
        );
    } catch {
      // Tabellen sind optional; die Ergebnisliste im Raum bleibt.
    }
  }

  function enterCountdown(raceId: string, participantIds?: string[]): void {
    if (!race || race.raceId !== raceId) return;
    clearRaceCountdown();
    race.phase = 'countdown';
    race.ready.clear();
    const ids = participantIds && participantIds.length > 0 ? participantIds : members.map((member) => member.id);
    race.participants = new Set(ids);
    race.spectators = new Set(members.map((member) => member.id).filter((id) => !race!.participants.has(id)));
    raceTelemetry.clear();
    race.countdownEndsAt = Date.now() + MP_RACE_COUNTDOWN_MS;
    race.startedAt = null;
    armRaceCountdown(raceId, MP_RACE_COUNTDOWN_MS);
    void clearOwnRaceResult();
    notify();
  }

  function beginRaceCountdown(): void {
    if (!race || race.phase !== 'lobby') return;
    const { raceId, routeId, laps } = race;
    enterCountdown(raceId);
    broadcastRace({
      kind: 'start',
      from: selfId,
      raceId,
      routeId,
      laps,
      countdownMs: MP_RACE_COUNTDOWN_MS,
      participantIds: [...(race?.participants ?? [])],
    });
  }

  function maybeAutoStart(): void {
    if (!race || race.phase !== 'lobby' || hostId !== selfId || selfId === '') return;
    if (allMembersReady(members.map((member) => member.id), [...race.ready])) beginRaceCountdown();
  }

  function applyRaceState(raw: Record<string, unknown>, from: string): void {
    if (from === selfId) return;
    if (hostId && from !== hostId) return;
    const state = parseRaceStatePayload(raw);
    if (!state) return;
    const same = race !== null && race.raceId === state.raceId;
    const prevRace = race;
    if (!same) {
      clearRaceCountdown();
      raceTelemetry.clear();
    }
    const participantIds = new Set(state.participantIds);
    const next: InternalRace = {
      raceId: state.raceId,
      routeId: state.routeId,
      laps: state.laps,
      phase: state.phase,
      ready: new Set(state.readyIds),
      participants: participantIds,
      spectators: new Set(state.spectatorIds),
      countdownTimer: null,
      countdownEndsAt: null,
      startedAt: state.startedAt,
    };
    race = next;
    if (prevRace?.countdownTimer) clearTimeout(prevRace.countdownTimer);
    if (state.phase === 'countdown') {
      const remaining =
        state.countdownRemainingMs !== null
          ? state.countdownRemainingMs
          : state.countdownEndsAt !== null
            ? Math.max(0, state.countdownEndsAt - Date.now())
            : MP_RACE_COUNTDOWN_MS;
      next.countdownEndsAt = Date.now() + remaining;
      armRaceCountdown(state.raceId, remaining);
    } else if (state.phase === 'running') {
      next.startedAt = state.startedAt ?? Date.now();
    }
    for (const incoming of state.racers) {
      if (!participantIds.has(incoming.id)) continue;
      const prev = raceTelemetry.get(incoming.id);
      const prevValid = prev && prev.raceId === state.raceId && same ? prev : null;
      const keepFinished = prevValid?.finished === true;
      const finished = keepFinished || incoming.finished;
      let finishTimeMs = keepFinished ? prevValid.finishTimeMs ?? incoming.finishTimeMs : incoming.finishTimeMs;
      if (
        incoming.finished &&
        (finishTimeMs === null || (incoming.finishTimeMs !== null && incoming.finishTimeMs < finishTimeMs))
      ) {
        finishTimeMs = incoming.finishTimeMs;
      }
      const place = keepFinished ? prevValid.place ?? incoming.place : incoming.place;
      raceTelemetry.set(incoming.id, {
        raceId: state.raceId,
        lap: Math.max(1, Math.min(state.laps, incoming.lap)),
        laps: state.laps,
        progress: prevValid ? Math.max(prevValid.progress, incoming.progress) : incoming.progress,
        finished,
        finishTimeMs,
        place,
      });
    }
    const selfPlaceChanged = refreshFinishedPlaces(next);
    persistOwnPlaceIfChanged(next, selfPlaceChanged);
    finishReconnectSync('Wieder verbunden – Rennstand abgeglichen.');
    notify();
  }

  function handleRaceBroadcast(p: Record<string, unknown>): void {
    const kind = typeof p.kind === 'string' ? p.kind : '';
    const from = typeof p.from === 'string' ? p.from : '';
    if (!kind || !from) return;
    if (kind === 'sync-request') {
      if (from === selfId) return;
      if (hostId !== selfId || selfId === '') return;
      if (race) broadcastRaceState(from);
      else broadcastRace({ kind: 'sync-none', from: selfId, to: from });
      return;
    }
    if (kind === 'sync-none') {
      if (p.to !== selfId) return;
      if (hostId && from !== hostId) return;
      if (race) resetRaceLocal();
      finishReconnectSync('Wieder verbunden – kein laufendes Rennen.');
      notify();
      return;
    }
    if (kind === 'state') {
      if (p.to !== undefined && p.to !== selfId) return;
      applyRaceState(p, from);
      return;
    }
    if (kind === 'propose') {
      if (from !== hostId || !isMpRaceRouteId(p.routeId)) return;
      const track = getMpRaceTrack(p.routeId);
      if (!track) return;
      clearRaceCountdown();
      const raceId = typeof p.raceId === 'string' && p.raceId ? p.raceId : `${from}-${Date.now()}`;
      race = {
        raceId,
        routeId: track.id,
        laps: normalizeMpRaceLaps(p.laps, track.defaultLaps),
        phase: 'lobby',
        ready: new Set(),
        participants: new Set(),
        spectators: new Set(),
        countdownTimer: null,
        countdownEndsAt: null,
        startedAt: null,
      };
      raceTelemetry.clear();
      notify();
      return;
    }
    if (kind === 'start') {
      if (from !== hostId || !isMpRaceRouteId(p.routeId)) return;
      const nextLaps = normalizeMpRaceLaps(p.laps, 2);
      const raceId = typeof p.raceId === 'string' && p.raceId ? p.raceId : '';
      if (!raceId) return;
      const sentIds = Array.isArray(p.participantIds)
        ? p.participantIds.filter((v): v is string => typeof v === 'string' && v.length > 0)
        : null;
      if (race && race.raceId === raceId) {
        race.routeId = p.routeId;
        race.laps = nextLaps;
        enterCountdown(raceId, sentIds && sentIds.length > 0 ? sentIds : undefined);
      } else {
        clearRaceCountdown();
        raceTelemetry.clear();
        const ids = sentIds && sentIds.length > 0 ? sentIds : members.map((member) => member.id);
        race = {
          raceId,
          routeId: p.routeId,
          laps: nextLaps,
          phase: 'countdown',
          ready: new Set(),
          participants: new Set(ids),
          spectators: new Set(members.map((member) => member.id).filter((id) => !ids.includes(id))),
          countdownTimer: null,
          countdownEndsAt: Date.now() + MP_RACE_COUNTDOWN_MS,
          startedAt: null,
        };
        armRaceCountdown(raceId, MP_RACE_COUNTDOWN_MS);
        void clearOwnRaceResult();
        notify();
      }
      return;
    }
    if (!race) return;
    if (kind === 'ready') {
      if (p.raceId !== race.raceId || race.phase !== 'lobby') return;
      if (!members.some((member) => member.id === from)) return;
      if (p.ready === true) race.ready.add(from);
      else race.ready.delete(from);
      notify();
      maybeAutoStart();
      return;
    }
    if (kind === 'finish') {
      if (p.raceId !== race.raceId) return;
      if (!members.some((member) => member.id === from)) return;
      if (race.phase === 'lobby' || !race.participants.has(from)) return;
      const timeMs = typeof p.timeMs === 'number' && Number.isFinite(p.timeMs) ? Math.max(0, Math.round(p.timeMs)) : null;
      if (timeMs === null) return;
      const prev = raceTelemetry.get(from);
      raceTelemetry.set(from, {
        raceId: race.raceId,
        lap: race.laps,
        laps: race.laps,
        progress: prev?.progress ?? 0,
        finished: true,
        finishTimeMs: prev?.finished && prev.finishTimeMs !== null ? Math.min(prev.finishTimeMs, timeMs) : timeMs,
        place: prev?.place ?? null,
      });
      const selfPlaceChanged = refreshFinishedPlaces(race);
      persistOwnPlaceIfChanged(race, selfPlaceChanged);
      notify();
      return;
    }
    if (kind === 'rematch') {
      if (!members.some((member) => member.id === from)) return;
      if (p.oldRaceId !== race.raceId || !isMpRaceRouteId(p.routeId)) return;
      clearRaceCountdown();
      const nextId = typeof p.raceId === 'string' && p.raceId ? p.raceId : `${from}-${Date.now()}`;
      race = {
        raceId: nextId,
        routeId: p.routeId,
        laps: normalizeMpRaceLaps(p.laps, race.laps),
        phase: 'lobby',
        ready: new Set(),
        participants: new Set(),
        spectators: new Set(),
        countdownTimer: null,
        countdownEndsAt: null,
        startedAt: null,
      };
      raceTelemetry.clear();
      notify();
      return;
    }
    if (kind === 'back') {
      if (!members.some((member) => member.id === from)) return;
      resetRaceLocal();
      notify();
    }
  }

  function telemetryFromPos(id: string, raw: unknown): void {
    if (!race || !raw || typeof raw !== 'object') return;
    const r = raw as Record<string, unknown>;
    if (r.raceId !== race.raceId) return;
    if (!members.some((member) => member.id === id)) return;
    if (race.phase !== 'lobby' && !race.participants.has(id)) return;
    const prev = raceTelemetry.get(id);
    const finished = prev?.finished === true || r.finished === true;
    const finishRaw = r.finishTimeMs;
    const finishTimeMs = prev?.finished
      ? prev.finishTimeMs
      : typeof finishRaw === 'number' && Number.isFinite(finishRaw)
        ? Math.max(0, Math.round(finishRaw))
        : prev?.finishTimeMs ?? null;
    const lapRaw = typeof r.lap === 'number' && Number.isFinite(r.lap) ? Math.floor(r.lap) : prev?.lap ?? 1;
    const progressRaw = typeof r.progress === 'number' && Number.isFinite(r.progress) ? r.progress : prev?.progress ?? 0;
    const placeRaw = typeof r.place === 'number' && Number.isFinite(r.place) ? Math.max(1, Math.floor(r.place)) : null;
    raceTelemetry.set(id, {
      raceId: race.raceId,
      lap: Math.max(1, Math.min(race.laps, lapRaw)),
      laps: race.laps,
      progress: Math.max(-100000, Math.min(10000000, progressRaw)),
      finished,
      finishTimeMs,
      place: prev?.place ?? placeRaw,
    });
    if (finished) {
      const selfPlaceChanged = refreshFinishedPlaces(race);
      persistOwnPlaceIfChanged(race, selfPlaceChanged);
    }
    notifyRace();
  }

  async function checkTable(): Promise<boolean> {
    if (tableChecked) return tableAvailable;
    tableChecked = true;
    if (!isSupabaseConfigured()) {
      tableAvailable = false;
      tableWarning = MULTIPLAYER_MISSING_TABLES_MESSAGE;
      return false;
    }
    try {
      const { error: dbError } = await getSupabaseClient().from(VOLLGAS_ROOMS_TABLE).select('code').limit(1);
      if (dbError) {
        tableAvailable = false;
        tableWarning = isMissingTableError(dbError)
          ? MULTIPLAYER_MISSING_TABLES_MESSAGE
          : `Mehrspieler nicht erreichbar: ${describeSupabaseError(dbError)}`;
        return false;
      }
      tableAvailable = true;
      tableWarning = null;
      return true;
    } catch (err) {
      tableAvailable = false;
      tableWarning = `Mehrspieler nicht erreichbar: ${describeSupabaseError(err)}`;
      return false;
    }
  }

  async function persistRoom(): Promise<void> {
    if (!code || !tableAvailable || leaving || members.length === 0) return;
    const roomCode = code;
    const list = members.map((member) => ({ ...member }));
    const currentHostId = hostId;
    const client = getSupabaseClient();
    const nowIso = new Date().toISOString();
    const hostMember = list.find((member) => member.id === currentHostId);
    try {
      const { error: roomError } = await client.from(VOLLGAS_ROOMS_TABLE).upsert(
        {
          code: roomCode,
          host_id: currentHostId,
          host_name: hostMember?.name ?? list[0]?.name ?? '',
          player_count: list.length,
          updated_at: nowIso,
        },
        { onConflict: 'code' },
      );
      if (roomError) {
        if (isMissingTableError(roomError)) {
          tableAvailable = false;
          tableWarning = MULTIPLAYER_MISSING_TABLES_MESSAGE;
          notify();
        }
        return;
      }
      const rows = list.map((member) => ({
        room_code: roomCode,
        player_id: member.id,
        name: member.name,
        color: member.color,
        slot: member.slot,
        vehicle_id: 'rally',
        last_seen_at: nowIso,
      }));
      await client.from(VOLLGAS_PLAYERS_TABLE).upsert(rows, { onConflict: 'room_code,player_id' });
    } catch {
      // Tabellen sind optional; der Live-Raum läuft über Realtime weiter.
    }
  }

  async function deletePlayerRow(roomCode: string, playerId: string): Promise<void> {
    if (!tableAvailable) return;
    try {
      await getSupabaseClient()
        .from(VOLLGAS_PLAYERS_TABLE)
        .delete()
        .eq('room_code', roomCode)
        .eq('player_id', playerId);
    } catch {
      // Aufräumen ist optional.
    }
  }

  function schedulePersist(delay = 250): void {
    if (!tableAvailable || !code || leaving) return;
    if (persistSoonTimer) clearTimeout(persistSoonTimer);
    persistSoonTimer = setTimeout(() => {
      persistSoonTimer = null;
      if (!tableAvailable || !code || leaving || members.length === 0) return;
      void persistRoom();
    }, delay);
  }

  async function deleteRoomRows(roomCode: string): Promise<void> {
    if (!tableAvailable) return;
    try {
      await getSupabaseClient().from(VOLLGAS_ROOMS_TABLE).delete().eq('code', roomCode);
      await getSupabaseClient().from(VOLLGAS_PLAYERS_TABLE).delete().eq('room_code', roomCode);
    } catch {
      // Aufräumen ist optional.
    }
  }

  async function cleanupOldRooms(): Promise<void> {
    if (!tableAvailable) return;
    const client = getSupabaseClient();
    const roomCutoff = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const playerCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    try {
      await client.from(VOLLGAS_ROOMS_TABLE).delete().lt('updated_at', roomCutoff);
      await client.from(VOLLGAS_PLAYERS_TABLE).delete().lt('last_seen_at', playerCutoff);
    } catch {
      // Aufräumen ist optional.
    }
  }

  function applyPresence(): void {
    if (!channel || !code) return;
    const raw = readPresence(channel.presenceState() as unknown as Record<string, PresenceMeta[] | undefined>);
    const memberKey = members.map((m) => `${m.id}:${m.name}:${m.color}:${m.slot}`).join('|');
    const { members: nextMembers, rejectedSelf } = selectRoomMembers(raw, Date.now(), selfId);
    if (rejectedSelf) {
      const fullMessage = roomFullMessage();
      if (introducing) {
        finishIntroduce(false, fullMessage);
        return;
      }
      void leaveInternal(fullMessage);
      return;
    }
    if (nextMembers.length === 0) return;
    members = nextMembers;
    hostId = pickHost(members);
    const mine = members.find((member) => member.id === selfId);
    if (mine) {
      slot = mine.slot;
      name = mine.name;
      color = mine.color;
    }
    const present = new Set(members.map((member) => member.id));
    for (const id of [...remotePositions.keys()]) {
      if (!present.has(id)) remotePositions.delete(id);
    }
    // v1.34: Bereitschaft und Telemetrie bleiben bei kurzer Abwesenheit erhalten (Wiederverbinden).
    // Wer während eines laufenden Rennens dazukommt, wird Zuschauer und fährt erst danach mit.
    if (race && race.phase !== 'lobby') {
      for (const member of members) {
        if (!race.participants.has(member.id)) race.spectators.add(member.id);
      }
    }
    notify();
    maybeAutoStart();
    if (race && hostId === selfId && selfId !== '') broadcastRaceState();
    const nextKey = members.map((m) => `${m.id}:${m.name}:${m.color}:${m.slot}`).join('|');
    if (nextKey !== memberKey) schedulePersist();
    if (introducing && members.some((member) => member.id === selfId) && members.some((member) => member.id !== selfId)) {
      finishIntroduce(true);
    }
  }

  function finishIntroduce(ok: boolean, failureMessage = 'Raum nicht gefunden oder geschlossen.'): void {
    if (!introducing) return;
    introducing = false;
    if (introduceTimeout) {
      clearTimeout(introduceTimeout);
      introduceTimeout = null;
    }
    const resolve = joinResolve;
    joinResolve = null;
    if (resolve) resolve(ok ? { ok: true } : { ok: false, error: failureMessage });
    if (!ok) void leaveInternal(null);
  }

  function scheduleReconnect(): void {
    if (leaving || !code || retryTimer) return;
    const delay = Math.min(5000, 900 + retryAttempts * 700);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!leaving && code) attachChannel(code);
    }, delay);
  }

  function handleRealtimeStatus(next: string): void {
    if (leaving || !code) return;
    if (next === 'SUBSCRIBED') {
      const wasReconnect = connectedOnce || retryAttempts > 0 || hadDisconnected;
      retryAttempts = 0;
      status = 'connected';
      connectedOnce = true;
      hadDisconnected = false;
      clearSyncRetry();
      clearNoticeTimer();
      if (wasReconnect) {
        reconnectSyncPending = true;
        notice = 'Wieder verbunden – Stand wird abgeglichen …';
      } else {
        notice = null;
      }
      notify();
      void trackPresence().finally(() => {
        if (!code || status !== 'connected' || leaving) return;
        if (hostId === selfId && selfId !== '' && race) {
          broadcastRaceState();
          finishReconnectSync('Wieder verbunden – Rennstand abgeglichen.');
          notify();
          return;
        }
        requestRaceSync();
        if (reconnectSyncPending && !syncRetryTimer) {
          syncRetryTimer = setTimeout(() => {
            syncRetryTimer = null;
            if (!code || status !== 'connected' || leaving || !reconnectSyncPending) return;
            requestRaceSync();
            if (hostId === selfId && selfId !== '' && !race) {
              finishReconnectSync('Wieder verbunden – kein laufendes Rennen.');
              notify();
            }
          }, 1600);
        }
      });
      return;
    }
    if (next === 'CHANNEL_ERROR' || next === 'TIMED_OUT' || next === 'CLOSED') {
      retryAttempts += 1;
      hadDisconnected = true;
      status = retryAttempts >= 4 ? 'disconnected' : 'reconnecting';
      clearNoticeTimer();
      notice =
        status === 'disconnected'
          ? 'Verbindung weg – versuche weiter, neu zu verbinden. Einzelspieler läuft normal weiter.'
          : 'Verbindung weg – versuche neu zu verbinden …';
      notify();
      scheduleReconnect();
    }
  }

  async function trackPresence(): Promise<void> {
    if (!channel || !code) return;
    try {
      await channel.track({ id: selfId, name, color, joinedAt: Date.now() } satisfies PresenceMeta);
    } catch {
      // Beim nächsten Verbindungsversuch erneut.
    }
  }

  function attachChannel(roomCode: string): void {
    const client = getSupabaseClient();
    const old = channel;
    channel = null;
    if (old) {
      leaveChannel(old);
    }
    const ch = client.channel(channelName(roomCode), {
      config: {
        presence: { key: selfId },
        broadcast: { self: false, ack: false },
      },
    });
    channel = ch;
    ch.on('presence', { event: 'sync' }, () => applyPresence());
    ch.on('presence', { event: 'join' }, () => applyPresence());
    ch.on('presence', { event: 'leave' }, () => applyPresence());
    ch.on('broadcast', { event: 'pos' }, (message) => {
      const payload = message?.payload as Record<string, unknown> | undefined;
      if (!payload || typeof payload.id !== 'string' || payload.id === selfId) return;
      const pos = sanitizeVehiclePosition(payload, payload.id);
      if (!pos) return;
      remotePositions.set(payload.id, pos);
      telemetryFromPos(payload.id, payload.race);
    });
    ch.on('broadcast', { event: 'race' }, (message) => {
      const payload = message?.payload as Record<string, unknown> | undefined;
      if (!payload || typeof payload.kind !== 'string') return;
      handleRaceBroadcast(payload);
    });
    ch.on('broadcast', { event: 'msg' }, (message) => {
      const payload = message?.payload as { from?: unknown; event?: unknown } | undefined;
      if (!payload || payload.event !== 'closed') return;
      const from = typeof payload.from === 'string' ? payload.from : '';
      if (!code || from !== hostId) return;
      const closedNotice = 'Die Spielleitung hat den Raum geschlossen.';
      void leaveInternal(closedNotice);
    });
    void ch.subscribe((next) => handleRealtimeStatus(next));
  }

  function leaveChannel(ch: RealtimeChannel): void {
    try {
      void ch.untrack().catch(() => undefined);
      Promise.resolve(ch.unsubscribe()).catch(() => undefined);
    } catch {
      // Kanal war schon zu.
    }
  }

  function clearTimers(): void {
    clearNoticeTimer();
    clearSyncRetry();
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (persistTimer) {
      clearInterval(persistTimer);
      persistTimer = null;
    }
    if (persistSoonTimer) {
      clearTimeout(persistSoonTimer);
      persistSoonTimer = null;
    }
    if (introduceTimeout) {
      clearTimeout(introduceTimeout);
      introduceTimeout = null;
    }
  }

  async function leaveInternal(
    nextNotice: string | null = null,
    options: { deleteRoom?: boolean } = {},
  ): Promise<void> {
    if (!code && !channel) {
      status = 'idle';
      if (nextNotice) notice = nextNotice;
      notify();
      return;
    }
    const roomCode = code;
    const wasHost = hostId === selfId;
    const lastOne = members.length <= 1;
    const deleteWholeRoom = options.deleteRoom === true || (wasHost && lastOne);
    leaving = true;
    clearTimers();
    introducing = false;
    joinResolve = null;
    const ch = channel;
    channel = null;
    if (ch) {
      try {
        void ch.untrack().catch(() => undefined);
        await ch.unsubscribe();
      } catch {
        // Kanal war schon zu.
      }
    }
    if (roomCode) {
      if (deleteWholeRoom) await deleteRoomRows(roomCode);
      else await deletePlayerRow(roomCode, selfId);
    }
    remotePositions.clear();
    resetRaceLocal();
    connectedOnce = false;
    hadDisconnected = false;
    reconnectSyncPending = false;
    retryAttempts = 0;
    code = null;
    members = [];
    hostId = '';
    slot = 0;
    status = 'idle';
    error = null;
    leaving = false;
    notice = nextNotice;
    notify();
  }

  function startPersistence(): void {
    if (persistTimer) clearInterval(persistTimer);
    if (!tableAvailable) return;
    void persistRoom();
    persistTimer = setInterval(() => {
      if (status === 'connected' && members.length > 0 && !leaving) void persistRoom();
    }, 5000);
  }

  async function probeTables(): Promise<boolean> {
    const available = await checkTable();
    notify();
    return available;
  }

  async function createRoom(rawName: string, rawColor: string = DEFAULT_COLOR): Promise<{ ok: boolean; code?: string; error?: string }> {
    if (!isSupabaseConfigured()) {
      error = MULTIPLAYER_MISSING_TABLES_MESSAGE;
      status = 'error';
      notify();
      return { ok: false, error };
    }
    if (code) await leaveInternal(null);
    error = null;
    notice = null;
    connectedOnce = false;
    hadDisconnected = false;
    reconnectSyncPending = false;
    clearSyncRetry();
    clearNoticeTimer();
    name = sanitizePlayerName(rawName);
    color = normalizeColor(rawColor);
    status = 'connecting';
    notify();

    tableAvailable = await checkTable();
    let roomCode = '';
    if (tableAvailable) {
      let inserted = false;
      for (let tries = 0; tries < 5 && !inserted; tries += 1) {
        roomCode = generateRoomCode();
        const { error: insertError } = await getSupabaseClient().from(VOLLGAS_ROOMS_TABLE).insert({
          code: roomCode,
          host_id: selfId,
          host_name: name,
          player_count: 1,
        });
        if (!insertError) {
          inserted = true;
          break;
        }
        if (isDuplicateRoomCodeError(insertError)) continue;
        if (isMissingTableError(insertError)) {
          tableAvailable = false;
          tableWarning = MULTIPLAYER_MISSING_TABLES_MESSAGE;
          break;
        }
        error = `Raum konnte nicht erstellt werden: ${describeSupabaseError(insertError)}`;
        status = 'error';
        notify();
        return { ok: false, error };
      }
      if (tableAvailable && !inserted) {
        error = 'Raumcode konnte nicht erzeugt werden. Bitte noch einmal versuchen.';
        status = 'error';
        notify();
        return { ok: false, error };
      }
      if (tableAvailable) void cleanupOldRooms();
    } else {
      roomCode = generateRoomCode();
    }

    code = roomCode;
    slot = 0;
    hostId = selfId;
    members = [{ id: selfId, name, color, slot: 0, joinedAt: Date.now(), lastSeenAt: Date.now() }];
    leaving = false;
    status = 'connecting';
    attachChannel(roomCode);
    startPersistence();
    notify();
    return { ok: true, code: roomCode };
  }

  async function joinRoom(rawCode: string, rawName: string, rawColor: string = DEFAULT_COLOR): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured()) {
      error = MULTIPLAYER_MISSING_TABLES_MESSAGE;
      status = 'error';
      notify();
      return { ok: false, error };
    }
    const roomCode = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(roomCode)) {
      error = 'Bitte einen 4-stelligen Raumcode eingeben (Buchstaben und Zahlen, ohne I, O, 0, 1).';
      notify();
      return { ok: false, error };
    }
    if (code) await leaveInternal(null);
    error = null;
    notice = null;
    connectedOnce = false;
    hadDisconnected = false;
    reconnectSyncPending = false;
    clearSyncRetry();
    clearNoticeTimer();
    name = sanitizePlayerName(rawName);
    color = normalizeColor(rawColor);
    status = 'connecting';
    notify();

    tableAvailable = await checkTable();
    if (tableAvailable) {
      const { data, error: lookupError } = await getSupabaseClient()
        .from(VOLLGAS_ROOMS_TABLE)
        .select('code, updated_at')
        .eq('code', roomCode)
        .maybeSingle();
      if (lookupError) {
        if (isMissingTableError(lookupError)) {
          tableAvailable = false;
          tableWarning = MULTIPLAYER_MISSING_TABLES_MESSAGE;
        } else {
          error = `Raum konnte nicht geprüft werden: ${describeSupabaseError(lookupError)}`;
          status = 'error';
          notify();
          return { ok: false, error };
        }
      } else if (!data) {
        error = roomNotFoundMessage(roomCode);
        status = 'idle';
        notify();
        return { ok: false, error };
      } else if (isStoredRoomStale((data as { updated_at?: string | null }).updated_at)) {
        await deleteRoomRows(roomCode);
        error = roomNotFoundMessage(roomCode);
        status = 'idle';
        notify();
        return { ok: false, error };
      }
    }

    code = roomCode;
    slot = 0;
    hostId = '';
    members = [];
    leaving = false;
    introducing = true;
    status = 'connecting';
    attachChannel(roomCode);
    startPersistence();
    notify();
    return new Promise((resolve) => {
      joinResolve = resolve;
      introduceTimeout = setTimeout(() => {
        if (introducing) finishIntroduce(false);
      }, 4000);
    });
  }

  async function closeRoom(): Promise<void> {
    if (!code || hostId !== selfId) return;
    const roomCode = code;
    try {
      void channel?.send({
        type: 'broadcast',
        event: 'msg',
        payload: { from: selfId, event: 'closed' },
      });
    } catch {
      // Broadcast ist optional; die Raumzeile wird trotzdem entfernt.
    }
    if (tableAvailable) {
      await deleteRoomRows(roomCode);
      // Zweite Aufräumrunde: fängt einen späten Schreibvorgang eines Gasts ab.
      setTimeout(() => {
        void deleteRoomRows(roomCode);
      }, 700);
    }
    await leaveInternal('Du hast den Raum geschlossen.', { deleteRoom: false });
  }

  function sendPosition(position: VollgasPositionPayload): void {
    if (!channel || !code || status !== 'connected') return;
    const pos = sanitizeVehiclePosition(position, selfId);
    if (!pos) return;
    let raceInfo: VollgasRaceTelemetryPayload | null = null;
    const r = position.race;
    if (r && race && r.raceId === race.raceId) {
      raceInfo = {
        raceId: race.raceId,
        lap: Math.max(1, Math.min(race.laps, Number.isFinite(r.lap) ? Math.floor(r.lap) : 1)),
        laps: race.laps,
        progress: Number.isFinite(r.progress) ? Math.max(-100000, Math.min(10000000, r.progress)) : 0,
        finished: r.finished === true,
        finishTimeMs: typeof r.finishTimeMs === 'number' && Number.isFinite(r.finishTimeMs) ? Math.max(0, Math.round(r.finishTimeMs)) : null,
      };
      telemetryFromPos(selfId, raceInfo);
    }
    try {
      void channel.send({
        type: 'broadcast',
        event: 'pos',
        payload: { id: selfId, ...pos, ...(raceInfo ? { race: raceInfo } : {}) },
      });
    } catch {
      // Nächster Takt versucht es erneut.
    }
  }

  function getRemotePlayers(now: number): RemoteRenderPlayer[] {
    if (!code || status !== 'connected') return [];
    const out: RemoteRenderPlayer[] = [];
    for (const member of members) {
      if (member.id === selfId) continue;
      const pos = remotePositions.get(member.id);
      if (!pos || now - pos.seenAt > POSITION_STALE_MS) continue;
      out.push({
        id: member.id,
        name: member.name,
        color: member.color,
        x: pos.x,
        z: pos.z,
        yaw: pos.yaw,
        vehicleId: pos.vehicleId,
        paint: pos.paint,
        speed: pos.speed,
        brake: pos.brake,
      });
    }
    return out;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => {
      if (!code) return;
      hadDisconnected = true;
      status = 'reconnecting';
      notice = 'Verbindung weg – versuche neu zu verbinden …';
      notify();
    });
    window.addEventListener('online', () => {
      if (!code || status === 'connected') return;
      notice = 'Wieder online – verbinde …';
      retryAttempts = 0;
      status = 'reconnecting';
      notify();
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      attachChannel(code);
    });
  }

  return {
    selfId,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: snapshot,
    probeTables,
    createRoom,
    joinRoom,
    leave: () => leaveInternal(null),
    closeRoom,
    sendPosition,
    getRemotePlayers,
    proposeRace: (routeId: MpRaceRouteId, laps: number) => {
      if (!code || status !== 'connected' || hostId !== selfId) return false;
      const track = getMpRaceTrack(routeId);
      if (!track) return false;
      clearRaceCountdown();
      const raceId = `${selfId.slice(0, 8)}-${Date.now().toString(36)}`;
      const cleanLaps = normalizeMpRaceLaps(laps, track.defaultLaps);
      race = {
        raceId,
        routeId: track.id,
        laps: cleanLaps,
        phase: 'lobby',
        ready: new Set(),
        participants: new Set(),
        spectators: new Set(),
        countdownTimer: null,
        countdownEndsAt: null,
        startedAt: null,
      };
      raceTelemetry.clear();
      broadcastRace({ kind: 'propose', from: selfId, raceId, routeId: track.id, laps: cleanLaps });
      notify();
      return true;
    },
    setRaceReady: (ready: boolean) => {
      if (!race || race.phase !== 'lobby' || !code) return;
      if (ready) race.ready.add(selfId);
      else race.ready.delete(selfId);
      broadcastRace({ kind: 'ready', from: selfId, raceId: race.raceId, ready });
      notify();
      maybeAutoStart();
    },
    forceStartRace: () => {
      if (hostId !== selfId || !race || race.phase !== 'lobby') return;
      beginRaceCountdown();
    },
    rematchRace: () => {
      if (!race || !code) return;
      const oldRaceId = race.raceId;
      const { routeId, laps } = race;
      clearRaceCountdown();
      const raceId = `${selfId.slice(0, 8)}-${Date.now().toString(36)}`;
      race = {
        raceId,
        routeId,
        laps,
        phase: 'lobby',
        ready: new Set(),
        participants: new Set(),
        spectators: new Set(),
        countdownTimer: null,
        countdownEndsAt: null,
        startedAt: null,
      };
      raceTelemetry.clear();
      broadcastRace({ kind: 'rematch', from: selfId, oldRaceId, raceId, routeId, laps });
      notify();
    },
    leaveRace: () => {
      if (!race) return;
      resetRaceLocal();
      broadcastRace({ kind: 'back', from: selfId });
      notify();
    },
    finishRace: async (result) => {
      if (!race || !code) return;
      const active = race;
      if (active.phase === 'lobby' || !active.participants.has(selfId)) return;
      const timeMs = Math.max(0, Math.round(Number.isFinite(result.timeMs) ? result.timeMs : 0));
      const prev = raceTelemetry.get(selfId);
      raceTelemetry.set(selfId, {
        raceId: active.raceId,
        lap: active.laps,
        laps: active.laps,
        progress: prev?.progress ?? 0,
        finished: true,
        finishTimeMs: timeMs,
        place: prev?.place ?? null,
      });
      refreshFinishedPlaces(active);
      const place = raceTelemetry.get(selfId)?.place ?? 1;
      broadcastRace({ kind: 'finish', from: selfId, raceId: active.raceId, timeMs, laps: active.laps, place });
      notify();
      await saveOwnRaceResult(active, timeMs, place);
    },
  };
}
