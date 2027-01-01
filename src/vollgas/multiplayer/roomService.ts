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
}

export interface VollgasPositionPayload {
  x: number;
  z: number;
  yaw: number;
  vehicleId: string;
  paint: number | null;
  speed: number;
  brake: boolean;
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
    };
  }

  function notify(): void {
    const snap = snapshot();
    for (const listener of listeners) listener(snap);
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
    notify();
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
      retryAttempts = 0;
      status = 'connected';
      notice = null;
      void trackPresence();
      notify();
      return;
    }
    if (next === 'CHANNEL_ERROR' || next === 'TIMED_OUT' || next === 'CLOSED') {
      retryAttempts += 1;
      status = retryAttempts >= 4 ? 'disconnected' : 'reconnecting';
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
    try {
      void channel.send({
        type: 'broadcast',
        event: 'pos',
        payload: { id: selfId, ...pos },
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
  };
}
