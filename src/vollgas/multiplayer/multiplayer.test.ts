import { describe, expect, it } from 'vitest';
import {
  MAX_ROOM_PLAYERS,
  ROOM_TTL_MS,
  connectionLabel,
  createRoom,
  generateRoomCode,
  isDuplicateRoomCodeError,
  isStoredRoomStale,
  isValidRoomCode,
  joinRoom,
  leaveRoom,
  membersFromPresence,
  normalizeRoomCode,
  pickHost,
  roomFullMessage,
  roomNotFoundMessage,
  sanitizePlayerName,
  selectRoomMembers,
} from './roomLogic.ts';
import {
  angleDelta,
  lerpAngle,
  sanitizeVehiclePosition,
  segmentBlocked,
  smoothPose,
} from './smoothing.ts';
import {
  MULTIPLAYER_MISSING_TABLES_MESSAGE,
  VOLLGAS_RACE_MIGRATION_SQL,
  VOLLGAS_SUPABASE_SETUP_SQL,
  describeSupabaseError,
  isMissingTableError,
} from './supabaseClient.ts';

describe('v1.31 Raum-Code', () => {
  it('erzeugt und prüft 4 Zeichen ohne I/O/0/1', () => {
    const values = [0.01, 0.2, 0.4, 0.6];
    let i = 0;
    const code = generateRoomCode(() => values[i++ % values.length]!);
    expect(code).toHaveLength(4);
    expect(isValidRoomCode(code)).toBe(true);
    expect(normalizeRoomCode('k7-mp!')).toBe('K7MP');
    expect(normalizeRoomCode('i0o1')).toBe('');
    expect(isValidRoomCode('K7M')).toBe(false);
  });

  it('säubert Namen und zeigt Verbindungszustände auf Deutsch', () => {
    expect(sanitizePlayerName('   ')).toBe('Fahrer');
    expect(sanitizePlayerName('  Max   der  Tolle  ')).toBe('Max der Tolle');
    expect(sanitizePlayerName('<b>Max</b>')).toBe('b Max /b');
    expect(sanitizePlayerName('ABCDEFGHIJKLMNOPQRST').length).toBe(16);
    expect(connectionLabel('connected')).toBe('Verbunden');
    expect(connectionLabel('reconnecting')).toBe('Versuche neu …');
    expect(connectionLabel('disconnected')).toBe('Getrennt');
    expect(connectionLabel('error')).toBe('Getrennt');
  });
});

describe('v1.31 Teilnehmerliste', () => {
  it('Raum erstellen, beitreten, Host und Plätze vergeben', () => {
    const room = createRoom('K7MP', { id: 'a', name: 'Anna', color: '#c6a15b' }, 1000);
    expect(room.hostId).toBe('a');
    expect(room.members).toHaveLength(1);
    const b = joinRoom(room, { id: 'b', name: 'Ben', color: '#38bdf8' }, 1100);
    expect(b.ok).toBe(true);
    expect(b.member?.slot).toBe(1);
    expect(room.hostId).toBe('a');
    expect(pickHost(room.members)).toBe('a');
  });

  it('begrenzt auf 4 Fahrer und lehnt den fünften ab', () => {
    const room = createRoom('K7MP', { id: 'a', name: 'Anna', color: '#c6a15b' }, 1000);
    for (const id of ['b', 'c', 'd']) expect(joinRoom(room, { id, name: id, color: '#fff' as string }, 1000).ok).toBe(true);
    expect(room.members).toHaveLength(MAX_ROOM_PLAYERS);
    const full = joinRoom(room, { id: 'e', name: 'Eva', color: '#fff' as string }, 1000);
    expect(full.ok).toBe(false);
    expect(full.error).toMatch(/voll/);
    expect(room.members).toHaveLength(MAX_ROOM_PLAYERS);
  });

  it('wechselt den Host beim Verlassen und schließt leere Räume', () => {
    const room = createRoom('K7MP', { id: 'a', name: 'Anna', color: '#c6a15b' }, 1000);
    joinRoom(room, { id: 'b', name: 'Ben', color: '#38bdf8' }, 1100);
    joinRoom(room, { id: 'c', name: 'Cem', color: '#4ade80' }, 1200);
    const left = leaveRoom(room, 'a', 1300);
    expect(left.room?.hostId).toBe('b');
    expect(left.newHostId).toBe('b');
    const second = leaveRoom(left.room!, 'b', 1400);
    expect(second.room?.hostId).toBe('c');
    const empty = leaveRoom(second.room!, 'c', 1500);
    expect(empty.room).toBeNull();
  });

  it('baut Presence-Einträge eindeutig, sortiert und begrenzt auf', () => {
    const list = membersFromPresence(
      [
        { id: 'b', name: 'Ben', color: '#38bdf8', joinedAt: 200 },
        { id: 'a', name: 'Anna', color: '#c6a15b', joinedAt: 100 },
        { id: 'a', name: 'Anna alt', color: '#c6a15b', joinedAt: 300 },
        { id: 'c', name: 'Cem', color: 'kaputt', joinedAt: 300 },
        { id: 'd', name: 'Dana', color: '#4ade80', joinedAt: 400 },
        { id: 'e', name: 'Eva', color: '#4ade80', joinedAt: 500 },
      ],
      1000,
    );
    expect(list.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(list[0]!.name).toBe('Anna');
    expect(list[2]!.color).toBe('#c6a15b');
  });
});

describe('v1.31 Positions-Glättung', () => {
  it('prüft und begrenzt Netzpositionen', () => {
    const pos = sanitizeVehiclePosition(
      { x: 12.5, z: -34, yaw: 7, vehicleId: 'keks', paint: 255, speed: 500, brake: true },
      'player-a',
      1234,
    );
    expect(pos).not.toBeNull();
    expect(pos!.x).toBe(12.5);
    expect(pos!.z).toBe(-34);
    expect(pos!.vehicleId).toBe('keks');
    expect(pos!.paint).toBe(255);
    expect(pos!.speed).toBe(120);
    expect(pos!.brake).toBe(true);
    expect(pos!.seenAt).toBe(1234);
    expect(Math.abs(pos!.yaw)).toBeLessThanOrEqual(Math.PI);
    expect(sanitizeVehiclePosition({ x: Number.NaN, z: 0 }, 'a')).toBeNull();
    expect(sanitizeVehiclePosition({ x: 0, z: 0 }, '')).toBeNull();
    const clamped = sanitizeVehiclePosition({ x: 99999, z: -99999, yaw: 0, vehicleId: 'gibtsnicht' }, 'b');
    expect(clamped!.x).toBeLessThanOrEqual(1150);
    expect(clamped!.z).toBeGreaterThanOrEqual(-1150);
    expect(clamped!.vehicleId).toBe('rally');
  });

  it('gleicht Position weich ab, ohne zu überschießen', () => {
    const step = smoothPose({ x: 0, z: 0, yaw: 0 }, { x: 10, z: 0, yaw: 0 }, 0.08, 10);
    expect(step.x).toBeGreaterThan(0);
    expect(step.x).toBeLessThan(10);
    let pose = { x: 0, z: 0, yaw: 0 };
    for (let i = 0; i < 120; i += 1) pose = smoothPose(pose, { x: 10, z: 0, yaw: 0 }, 1 / 60, 10);
    expect(pose.x).toBeCloseTo(10, 2);
    expect(pose.x).toBeLessThanOrEqual(10);
  });

  it('nimmt die kürzeste Drehrichtung über ±π und snappt große Sprünge', () => {
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 5);
    const turn = lerpAngle(3.0, -3.0, 0.5);
    expect(Math.abs(turn)).toBeGreaterThan(3.0);
    const snapped = smoothPose({ x: 0, z: 0, yaw: 0 }, { x: 100, z: 0, yaw: 1 }, 0.016, 10);
    expect(snapped).toEqual({ x: 100, z: 0, yaw: 1 });
    expect(smoothPose(null, { x: 4, z: 5, yaw: 0.5 }, 0.016)).toEqual({ x: 4, z: 5, yaw: 0.5 });
  });

  it('erkennt Wände zwischen alter und neuer Position', () => {
    const wall = (x: number) => x > 5 && x < 7;
    expect(segmentBlocked({ x: 0, z: 0, yaw: 0 }, { x: 10, z: 0, yaw: 0 }, wall)).toBe(true);
    expect(segmentBlocked({ x: 0, z: 0, yaw: 0 }, { x: 4, z: 0, yaw: 0 }, wall)).toBe(false);
  });
});

describe('v1.32 Fehlerfälle', () => {
  it('erkennt doppelten Raumcode (23505) und andere Fehler nicht', () => {
    expect(isDuplicateRoomCodeError({ code: '23505', message: 'duplicate key value violates unique constraint' })).toBe(true);
    expect(isDuplicateRoomCodeError({ message: 'Key (code) already exists.' })).toBe(true);
    expect(isDuplicateRoomCodeError({ code: '42501', message: 'permission denied' })).toBe(false);
    expect(isDuplicateRoomCodeError(null)).toBe(false);
  });

  it('lehnt den fünften Fahrer ab und lässt die ersten vier im Raum', () => {
    const raw = [
      { id: 'a', name: 'Anna', joinedAt: 100 },
      { id: 'b', name: 'Ben', joinedAt: 200 },
      { id: 'c', name: 'Cem', joinedAt: 300 },
      { id: 'd', name: 'Dana', joinedAt: 400 },
      { id: 'e', name: 'Eva', joinedAt: 500 },
    ];
    const fifth = selectRoomMembers(raw, 1000, 'e');
    expect(fifth.overCapacity).toBe(true);
    expect(fifth.rejectedSelf).toBe(true);
    expect(fifth.members.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd']);
    const first = selectRoomMembers(raw, 1000, 'a');
    expect(first.overCapacity).toBe(true);
    expect(first.rejectedSelf).toBe(false);
    expect(first.members).toHaveLength(MAX_ROOM_PLAYERS);
    expect(roomFullMessage()).toBe('Der Raum ist voll (maximal 4 Spieler).');
  });

  it('meldet unbekannte und sehr alte Räume klar', () => {
    expect(roomNotFoundMessage('ZZZZ')).toBe('Raum ZZZZ gibt es nicht (mehr).');
    const now = 1_800_000_000_000;
    expect(ROOM_TTL_MS).toBe(2 * 60 * 60 * 1000);
    expect(isStoredRoomStale(new Date(now - 3 * 60 * 60 * 1000).toISOString(), now)).toBe(true);
    expect(isStoredRoomStale(new Date(now - 60 * 60 * 1000).toISOString(), now)).toBe(false);
    expect(isStoredRoomStale(new Date(now - ROOM_TTL_MS - 1).toISOString(), now)).toBe(true);
    expect(isStoredRoomStale(new Date(now - ROOM_TTL_MS + 1).toISOString(), now)).toBe(false);
    expect(isStoredRoomStale(null, now)).toBe(false);
    expect(isStoredRoomStale('kein datum', now)).toBe(false);
  });
});

describe('v1.31 Tabellen-Hinweis und SQL', () => {
  it('meldet fehlende Tabellen klar mit dem SQL-Pfad', () => {
    expect(MULTIPLAYER_MISSING_TABLES_MESSAGE).toBe(
      'Mehrspieler braucht noch die Tabellen, SQL liegt in docs/vollgas-multiplayer-sql.md.',
    );
    expect(isMissingTableError({ code: 'PGRST205', message: 'Could not find the table' })).toBe(true);
    expect(isMissingTableError({ code: '23505', message: 'duplicate key' })).toBe(false);
    expect(describeSupabaseError({ code: 'PGRST205', message: 'Could not find the table' })).toBe(
      MULTIPLAYER_MISSING_TABLES_MESSAGE,
    );
  });

  it('enthält Tabellen, Spalten, RLS und Realtime', () => {
    for (const needle of [
      'create table if not exists public.vollgas_rooms',
      'create table if not exists public.vollgas_players',
      'enable row level security',
      'create policy "vollgas_rooms read"',
      'create policy "vollgas_players read"',
      'alter publication supabase_realtime add table public.vollgas_rooms',
      'alter publication supabase_realtime add table public.vollgas_players',
    ]) {
      expect(VOLLGAS_SUPABASE_SETUP_SQL).toContain(needle);
    }
  });

  it('enthält v1.34 die Renn-Spalten inkl. Platz und die Nachrüstung für bestehende Tabellen', () => {
    for (const column of ['race_id text', 'race_route text', 'race_laps int', 'race_time_ms int', 'race_place int', 'race_finished_at timestamptz']) {
      expect(VOLLGAS_SUPABASE_SETUP_SQL).toContain(`add column if not exists ${column}`);
      expect(VOLLGAS_RACE_MIGRATION_SQL).toContain(`add column if not exists ${column}`);
    }
  });
});
