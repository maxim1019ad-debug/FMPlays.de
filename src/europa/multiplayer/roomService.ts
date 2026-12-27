import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  createRoom as createRoomState,
  generateRoomCode,
  isValidRoomCode,
  MAX_ROOM_PLAYERS,
  normalizeAvatarColor,
  normalizeRoomCode,
  pickHost,
  PLAYER_POSITION_STALE_MS,
  ROOM_TTL_MS,
  sanitizePlayerName,
  type RoomMember,
} from './roomLogic.ts';
import {
  freshPositions,
  fallbackNotice,
  sanitizeClaims,
  sanitizePositionPayload,
  type MpClaims,
  type NetPosition,
  type RemotePosition,
} from './mpSync.ts';
import {
  describeSupabaseError,
  getSupabaseClient,
  isMissingTableError,
  isSupabaseConfigured,
  PLAYERS_TABLE,
  ROOMS_TABLE,
} from './supabaseClient.ts';

export type { NetPosition, RemotePosition } from './mpSync.ts';

/**
 * Baustein F (v0.8): Raumdienst über Supabase Realtime.
 * - Presence zeigt, wer im Raum ist (max. 4 Spieler) und bestimmt den Host.
 * - Broadcast 'pos' gleicht Positionen ab, 'msg' mit 'claims' Besitz und Bunker.
 * - Tabelle europa_rooms/europa_players speichert Raumliste und Spielerstand.
 *   Fehlen sie, läuft der Raum live weiter, die Oberfläche zeigt das SQL an,
 *   und der Einzelspieler bleibt unabhängig davon spielbar.
 */

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

export interface OutgoingPosition extends NetPosition {
  id: string;
}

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
  claims: Record<string, MpClaims>;
}

export type MessageHandler = (payload: unknown, from: string) => void;

export interface RoomSession {
  readonly selfId: string;
  subscribe(listener: (snapshot: RoomSessionSnapshot) => void): () => void;
  getSnapshot(): RoomSessionSnapshot;
  createRoom(name: string, color: string): Promise<{ ok: boolean; code?: string; error?: string }>;
  joinRoom(code: string, name: string, color: string): Promise<{ ok: boolean; error?: string }>;
  leave(): Promise<void>;
  sendPosition(position: NetPosition): void;
  broadcast(event: string, payload: unknown): void;
  onMessage(event: string, handler: MessageHandler): () => void;
  getRemotePositions(now: number): RemotePosition[];
  getMember(id: string): RoomMember | null;
  reportError(message: string | null): void;
}

function createId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // Rückfall unten
  }
  return `p-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function channelName(code: string): string {
  return `europa-room-${code}`;
}

interface PresenceMeta {
  id: string;
  name: string;
  color: string;
  slot: number;
  joinedAt: number;
}

function readPresence(state: Record<string, PresenceMeta[] | undefined>): PresenceMeta[] {
  const byId = new Map<string, PresenceMeta>();
  for (const list of Object.values(state ?? {})) {
    if (!Array.isArray(list)) continue;
    for (const meta of list) {
      if (!meta || typeof meta.id !== 'string') continue;
      const previous = byId.get(meta.id);
      if (!previous || (meta.joinedAt ?? 0) < (previous.joinedAt ?? 0)) byId.set(meta.id, meta);
    }
  }
  return [...byId.values()].sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || a.id.localeCompare(b.id));
}

export function createRoomSession(options: { selfId?: string } = {}): RoomSession {
  const selfId = options.selfId ?? createId();
  const listeners = new Set<(snapshot: RoomSessionSnapshot) => void>();
  const handlers = new Map<string, Set<MessageHandler>>();
  const remotePositions = new Map<string, RemotePosition>();

  let status: ConnectionStatus = 'idle';
  let code: string | null = null;
  let name = 'Spieler';
  let color = normalizeAvatarColor('sky');
  let hostId = '';
  let members: RoomMember[] = [];
  let slot = 0;
  let error: string | null = null;
  let notice: string | null = null;
  let tableWarning: string | null = null;
  let claims: Record<string, MpClaims> = {};

  let channel: RealtimeChannel | null = null;
  let leaving = false;
  let subscribed = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempts = 0;
  let tableChecked = false;
  let tableAvailable = false;
  let persistTimer: ReturnType<typeof setInterval> | null = null;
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
      members,
      hostId,
      isHost: hostId === selfId && selfId !== '',
      error,
      notice,
      tableWarning,
      slot,
      claims,
    };
  }

  function notify(): void {
    const snap = snapshot();
    for (const listener of listeners) listener(snap);
  }

  function emit(event: string, payload: unknown, from: string): void {
    const set = handlers.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload, from);
      } catch (err) {
        console.warn('[Europa-Krone] Multiplayer-Handler-Fehler:', err);
      }
    }
  }

  function log(...args: unknown[]): void {
    void args;
  }

  // ---------- Optionale Tabellen europa_rooms / europa_players ----------

  async function checkTable(): Promise<boolean> {
    if (tableChecked) return tableAvailable;
    tableChecked = true;
    if (!isSupabaseConfigured()) {
      tableAvailable = false;
      tableWarning = 'Supabase ist nicht eingerichtet (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY fehlen).';
      return false;
    }
    try {
      const { error: dbError } = await getSupabaseClient().from(ROOMS_TABLE).select('code').limit(1);
      if (dbError) {
        if (isMissingTableError(dbError)) {
          tableAvailable = false;
          tableWarning = `${fallbackNotice('table')} Fehlt: europa_rooms.`;
        } else {
          tableAvailable = false;
          tableWarning = `Supabase-Tabellenprüfung: ${describeSupabaseError(dbError)}`;
        }
        return false;
      }
      tableAvailable = true;
      tableWarning = null;
      return true;
    } catch (err) {
      tableAvailable = false;
      tableWarning = `Supabase nicht erreichbar: ${describeSupabaseError(err)}`;
      return false;
    }
  }

  async function persistRoom(): Promise<void> {
    if (!code || !tableAvailable) return;
    const client = getSupabaseClient();
    const nowIso = new Date().toISOString();
    const hostMember = members.find((m) => m.id === hostId);
    try {
      const { error: roomError } = await client.from(ROOMS_TABLE).upsert(
        {
          code,
          host_id: hostId,
          host_name: hostMember?.name ?? '',
          player_count: members.length,
          updated_at: nowIso,
        },
        { onConflict: 'code' },
      );
      if (roomError) {
        if (isMissingTableError(roomError)) {
          tableAvailable = false;
          tableWarning = `${fallbackNotice('table')} Fehlt: europa_rooms.`;
          notify();
        }
        return;
      }
      if (members.length > 0) {
        const rows = members.map((member) => {
          const mine = claims[member.id];
          const bunkerTroops: Record<string, number> = {};
          for (const country of mine?.countries ?? []) bunkerTroops[country.code] = country.bunkerTroops;
          return {
            room_code: code,
            player_id: member.id,
            name: member.name,
            color: member.color,
            slot: member.slot,
            owned_countries: mine?.countries.map((country) => country.code) ?? [],
            bunker_troops: bunkerTroops,
            last_seen_at: nowIso,
          };
        });
        const { error: playerError } = await client.from(PLAYERS_TABLE).upsert(rows, {
          onConflict: 'room_code,player_id',
        });
        if (playerError && isMissingTableError(playerError) && !tableWarning) {
          tableWarning = `${fallbackNotice('table')} Fehlt: europa_players.`;
          notify();
        }
      }
    } catch (err) {
      log('persistRoom', err);
    }
  }

  async function deleteRoomRow(roomCode: string): Promise<void> {
    if (!tableAvailable) return;
    const client = getSupabaseClient();
    try {
      await client.from(ROOMS_TABLE).delete().eq('code', roomCode);
      await client.from(PLAYERS_TABLE).delete().eq('room_code', roomCode);
    } catch (err) {
      log('deleteRoomRow', err);
    }
  }

  async function cleanupOldRooms(): Promise<void> {
    if (!tableAvailable) return;
    const client = getSupabaseClient();
    const roomCutoff = new Date(Date.now() - ROOM_TTL_MS).toISOString();
    const playerCutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    try {
      await client.from(ROOMS_TABLE).delete().lt('updated_at', roomCutoff);
      await client.from(PLAYERS_TABLE).delete().lt('last_seen_at', playerCutoff);
    } catch (err) {
      log('cleanupOldRooms', err);
    }
  }

  // ---------- Realtime-Kanal ----------

  function applyPresence(): void {
    if (!channel || !code) return;
    const raw = readPresence(channel.presenceState() as unknown as Record<string, PresenceMeta[] | undefined>);
    let list = raw;
    if (list.length > MAX_ROOM_PLAYERS) {
      const allowed = new Set(list.slice(0, MAX_ROOM_PLAYERS).map((meta) => meta.id));
      if (!allowed.has(selfId)) {
        error = `Der Raum ist voll (maximal ${MAX_ROOM_PLAYERS} Spieler).`;
        void leaveInternal('Der Raum ist voll.');
        return;
      }
      list = list.filter((meta) => allowed.has(meta.id));
    }
    const nextMembers: RoomMember[] = list.map((meta, index) => ({
      id: meta.id,
      name: sanitizePlayerName(meta.name ?? 'Spieler'),
      color: normalizeAvatarColor(meta.color),
      slot: index,
      joinedAt: meta.joinedAt ?? 0,
      lastSeenAt: Date.now(),
    }));
    if (nextMembers.length === 0) return;
    members = nextMembers;
    hostId = pickHost(members);
    const mine = members.find((member) => member.id === selfId);
    if (mine) {
      slot = mine.slot;
      name = mine.name;
      color = mine.color;
    }
    // Positionen und Besitzstände von Spielern entfernen, die nicht mehr im Raum sind.
    const present = new Set(members.map((member) => member.id));
    for (const id of [...remotePositions.keys()]) {
      if (!present.has(id)) remotePositions.delete(id);
    }
    for (const id of Object.keys(claims)) {
      if (!present.has(id)) delete claims[id];
    }
    emit('presence', { members, hostId }, 'local');
    notify();

    if (introducing) {
      const others = members.filter((member) => member.id !== selfId);
      if (others.length > 0) finishIntroduce(true);
    }
  }

  function finishIntroduce(ok: boolean): void {
    if (!introducing) return;
    introducing = false;
    if (introduceTimeout) {
      clearTimeout(introduceTimeout);
      introduceTimeout = null;
    }
    const resolve = joinResolve;
    joinResolve = null;
    if (resolve) resolve(ok ? { ok: true } : { ok: false, error: 'Raum nicht gefunden oder geschlossen.' });
    if (!ok) void leaveInternal('Raum nicht gefunden oder geschlossen.');
  }

  function handleRealtimeStatus(next: string): void {
    if (leaving || !code) return;
    if (next === 'SUBSCRIBED') {
      subscribed = true;
      retryAttempts = 0;
      status = 'connected';
      notice = null;
      void trackPresence();
      notify();
      return;
    }
    if (next === 'CHANNEL_ERROR' || next === 'TIMED_OUT' || next === 'CLOSED') {
      subscribed = false;
      if (leaving) return;
      retryAttempts += 1;
      status = retryAttempts >= 5 ? 'error' : 'reconnecting';
      notice =
        retryAttempts >= 5
          ? `${fallbackNotice('network')} Prüfe Internet und Schlüssel.`
          : `Verbindung weg – versuche neu zu verbinden (${retryAttempts}) …`;
      notify();
      scheduleResubscribe();
    }
  }

  function scheduleResubscribe(): void {
    if (leaving || !code || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (leaving || !channel) return;
      void channel.subscribe((next) => handleRealtimeStatus(next));
    }, 1500);
  }

  async function trackPresence(): Promise<void> {
    if (!channel || !code) return;
    const joinedAt = Date.now();
    try {
      await channel.track({ id: selfId, name, color, slot, joinedAt } satisfies PresenceMeta);
    } catch (err) {
      console.warn('[Europa-Krone] Presence fehlgeschlagen:', err);
    }
  }

  function attachChannel(roomCode: string): void {
    const client = getSupabaseClient();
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
      const payload = message?.payload as { id?: unknown } | undefined;
      if (!payload || typeof payload.id !== 'string' || payload.id === selfId) return;
      const pos = sanitizePositionPayload(payload, payload.id);
      if (!pos) return;
      remotePositions.set(pos.id, pos);
      emit('pos', payload, payload.id);
    });
    ch.on('broadcast', { event: 'msg' }, (message) => {
      const payload = message?.payload as { from?: string; event?: string; data?: unknown } | undefined;
      if (!payload || typeof payload.event !== 'string') return;
      const from = typeof payload.from === 'string' ? payload.from : '';
      if (from === selfId) return;
      if (payload.event === 'claims') {
        const next = sanitizeClaims(payload.data);
        if (next) {
          claims = { ...claims, [from]: next };
          notify();
        }
      }
      emit(payload.event, payload.data, from);
    });
    void ch.subscribe((next) => handleRealtimeStatus(next));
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
    if (introduceTimeout) {
      clearTimeout(introduceTimeout);
      introduceTimeout = null;
    }
  }

  async function leaveInternal(nextNotice: string | null = null): Promise<void> {
    if (!code && !channel) {
      status = 'idle';
      notify();
      return;
    }
    const roomCode = code;
    const wasHost = hostId === selfId;
    const lastOne = members.length <= 1;
    leaving = true;
    clearTimers();
    introducing = false;
    joinResolve = null;
    const ch = channel;
    channel = null;
    try {
      if (ch) {
        void ch.untrack().catch((err) => log('untrack', err));
        await ch.unsubscribe();
      }
    } catch (err) {
      log('unsubscribe', err);
    }
    if (wasHost && lastOne && roomCode) await deleteRoomRow(roomCode);
    remotePositions.clear();
    claims = {};
    code = null;
    members = [];
    hostId = '';
    slot = 0;
    subscribed = false;
    retryAttempts = 0;
    status = 'idle';
    leaving = false;
    notice = nextNotice;
    emit('presence', { members: [], hostId: '' }, 'local');
    notify();
  }

  function startPersistence(): void {
    if (persistTimer) clearInterval(persistTimer);
    void persistRoom();
    persistTimer = setInterval(() => {
      if (status === 'connected' && (hostId === selfId || members.length > 0)) void persistRoom();
    }, 5000);
  }

  async function createRoom(rawName: string, rawColor: string): Promise<{ ok: boolean; code?: string; error?: string }> {
    if (!isSupabaseConfigured()) {
      error = 'Supabase ist nicht eingerichtet. VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY setzen.';
      status = 'error';
      notify();
      return { ok: false, error };
    }
    if (code) await leaveInternal();
    error = null;
    notice = null;
    name = sanitizePlayerName(rawName);
    color = normalizeAvatarColor(rawColor);
    status = 'connecting';
    notify();

    await checkTable();
    let roomCode = '';
    let tries = 0;
    while (tries < 5) {
      tries += 1;
      roomCode = generateRoomCode();
      const local = createRoomState(roomCode, { id: selfId, name, color }, Date.now());
      void local;
      if (!tableAvailable) break;
      const { error: insertError } = await getSupabaseClient().from(ROOMS_TABLE).insert({
        code: roomCode,
        host_id: selfId,
        host_name: name,
        player_count: 1,
      });
      if (!insertError) break;
      if (insertError.code === '23505') continue; // Code belegt, neuer Versuch
      if (isMissingTableError(insertError)) {
        tableAvailable = false;
        tableWarning = `${fallbackNotice('table')} Fehlt: europa_rooms.`;
        break;
      }
      error = `Raum konnte nicht erstellt werden: ${describeSupabaseError(insertError)}`;
      status = 'error';
      notify();
      return { ok: false, error };
    }
    if (tableAvailable) void cleanupOldRooms();

    code = roomCode;
    slot = 0;
    hostId = selfId;
    leaving = false;
    status = 'connecting';
    attachChannel(roomCode);
    startPersistence();
    return { ok: true, code: roomCode };
  }

  async function joinRoom(rawCode: string, rawName: string, rawColor: string): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured()) {
      error = 'Supabase ist nicht eingerichtet. VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY setzen.';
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
    if (code) await leaveInternal();
    error = null;
    notice = null;
    name = sanitizePlayerName(rawName);
    color = normalizeAvatarColor(rawColor);
    status = 'connecting';
    notify();

    const hasTable = await checkTable();
    if (hasTable) {
      const { data, error: lookupError } = await getSupabaseClient()
        .from(ROOMS_TABLE)
        .select('code')
        .eq('code', roomCode)
        .maybeSingle();
      if (lookupError && !isMissingTableError(lookupError)) {
        error = `Raum konnte nicht geprüft werden: ${describeSupabaseError(lookupError)}`;
        status = 'error';
        notify();
        return { ok: false, error };
      }
      if (!lookupError && !data) {
        error = `Raum ${roomCode} gibt es nicht (mehr).`;
        status = 'idle';
        notify();
        return { ok: false, error };
      }
    }

    code = roomCode;
    slot = 0;
    hostId = '';
    leaving = false;
    introducing = true;
    attachChannel(roomCode);
    return new Promise((resolve) => {
      joinResolve = resolve;
      introduceTimeout = setTimeout(() => {
        if (introducing) finishIntroduce(false);
      }, 2500);
    });
  }

  function sendPosition(position: NetPosition): void {
    if (!channel || !code || status !== 'connected') return;
    void channel.send({
      type: 'broadcast',
      event: 'pos',
      payload: { id: selfId, ...position } satisfies OutgoingPosition,
    });
  }

  function broadcast(event: string, payload: unknown): void {
    if (!channel || !code) return;
    void channel.send({
      type: 'broadcast',
      event: 'msg',
      payload: { from: selfId, event, data: payload },
    });
  }

  // Offline/Online des Browsers klar anzeigen.
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => {
      if (!code) return;
      status = 'reconnecting';
      notice = fallbackNotice('offline');
      notify();
    });
    window.addEventListener('online', () => {
      if (!code) return;
      notice = 'Wieder online – verbinde …';
      notify();
      const roomCode = code;
      const old = channel;
      channel = null;
      if (old) {
        void Promise.resolve(old.unsubscribe()).finally(() => {
          if (!leaving && code === roomCode && !channel) attachChannel(roomCode);
        });
      } else {
        attachChannel(roomCode);
      }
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
    createRoom,
    joinRoom,
    leave: () => leaveInternal(null),
    sendPosition,
    broadcast,
    onMessage: (event, handler) => {
      let set = handlers.get(event);
      if (!set) {
        set = new Set();
        handlers.set(event, set);
      }
      set.add(handler);
      return () => {
        set?.delete(handler);
      };
    },
    getRemotePositions: (now) => freshPositions(remotePositions.values(), now, PLAYER_POSITION_STALE_MS),
    getMember: (id) => members.find((member) => member.id === id) ?? null,
    reportError: (message) => {
      error = message;
      notify();
    },
  };
}
