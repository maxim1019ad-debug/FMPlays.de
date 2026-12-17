import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Gift,
  LogOut,
  Play,
  Radio,
  RefreshCw,
  Snowflake,
  Users,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { HOVERBOARDS_CATALOG } from '../data/catalog';
import {
  GAME_MODES,
  MAPS_CATALOG,
  getMapById,
  getModeById,
  type GameModeId,
  type MapId,
} from '../data/maps';
import type { ServerAccountProfile } from '../portal/apiClient';
import {
  normalizeRoomCode,
  sanitizePlayerName,
  selectBestOpenRoom,
  type OpenRoomSummary,
  type RoomSnapshot,
  type StreamerPrizeConfig,
  type StreamerPrizeType,
} from '../utils/multiplayerProtocol';

interface MultiplayerModalProps {
  open: boolean;
  onClose: () => void;
  connected: boolean;
  selfId: string | null;
  room: RoomSnapshot | null;
  errorMessage: string | null;
  playerName: string;
  selectedMapId: MapId;
  selectedModeId: GameModeId;
  streamerMode: boolean;
  authUser: ServerAccountProfile | null;
  initialRoomCode?: string;
  onChangePlayerName: (name: string) => void;
  onListOpenRooms: () => Promise<OpenRoomSummary[]>;
  onCreateRoom: (isStreamerLobby: boolean, prize: StreamerPrizeConfig | null) => void;
  onJoinRoom: (code: string) => void;
  onUpdateRoomConfig: (
    mapId: MapId,
    modeId: GameModeId,
    prize?: StreamerPrizeConfig | null,
  ) => void;
  onStartRoomMatch: () => void;
  onLeaveRoom: () => void;
}

function buildPrizeConfig(
  type: StreamerPrizeType,
  amount: number,
  boardId: string,
): StreamerPrizeConfig {
  if (type === 'fm_coins') {
    const safeAmt = Math.max(10, Math.min(250, amount));
    return { type, amount: safeAmt, label: `${safeAmt} seltene FM Münzen` };
  }
  if (type === 'coins') {
    const safeAmt = Math.max(50, Math.min(2000, amount));
    return { type, amount: safeAmt, label: `${safeAmt} Spiel-Münzen` };
  }
  if (type === 'board') {
    const board = HOVERBOARDS_CATALOG.find((b) => b.id === boardId) ?? HOVERBOARDS_CATALOG[1];
    return { type, amount: 1, itemId: board.id, label: `Event-Board: ${board.name}` };
  }
  if (type === 'badge') {
    return { type, amount: 1, label: 'Champion-Abzeichen (Silvester V1.3)' };
  }
  const rp = Math.max(25, Math.min(300, amount));
  return { type: 'rank_points', amount: rp, label: `+${rp} Bonus Rang-Punkte` };
}

export function MultiplayerModal({
  open,
  onClose,
  connected,
  selfId,
  room,
  errorMessage,
  playerName,
  selectedMapId,
  selectedModeId,
  streamerMode,
  authUser,
  initialRoomCode = '',
  onChangePlayerName,
  onListOpenRooms,
  onCreateRoom,
  onJoinRoom,
  onUpdateRoomConfig,
  onStartRoomMatch,
  onLeaveRoom,
}: MultiplayerModalProps) {
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [copied, setCopied] = useState(false);
  const [createStreamerLobby, setCreateStreamerLobby] = useState(streamerMode);
  const [prizeType, setPrizeType] = useState<StreamerPrizeType>('coins');
  const [prizeAmount, setPrizeAmount] = useState<number>(300);
  const [prizeBoardId, setPrizeBoardId] = useState<string>('sled-board');
  const [openRooms, setOpenRooms] = useState<OpenRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [roomsUpdatedAt, setRoomsUpdatedAt] = useState(0);

  const canAwardFmCoins = authUser?.role === 'streamer' || authUser?.role === 'admin';

  const loadOpenRooms = useCallback(async () => {
    setRoomsLoading(true);
    try {
      const list = await onListOpenRooms();
      setOpenRooms(list);
      setRoomsError(null);
      setRoomsUpdatedAt(Date.now());
    } catch (err) {
      setRoomsError(
        err instanceof Error ? err.message : 'Offene Lobbys konnten nicht geladen werden.',
      );
    } finally {
      setRoomsLoading(false);
    }
  }, [onListOpenRooms]);

  useEffect(() => {
    if (!open || room) return;
    void loadOpenRooms();
    const timer = window.setInterval(() => void loadOpenRooms(), 5000);
    return () => window.clearInterval(timer);
  }, [open, room, loadOpenRooms]);

  const bestOpenRoom = useMemo(() => selectBestOpenRoom(openRooms), [openRooms]);

  useEffect(() => {
    setCreateStreamerLobby(streamerMode);
  }, [streamerMode]);

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(normalizeRoomCode(initialRoomCode));
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isHost = Boolean(room && selfId && room.hostId === selfId);
  const currentMap = getMapById(room ? room.mapId : selectedMapId);
  const currentMode = getModeById(room ? room.modeId : selectedModeId);

  const handleCopyInvite = async () => {
    if (!room) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', room.code);
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const configuredPrize = createStreamerLobby
    ? buildPrizeConfig(prizeType, prizeAmount, prizeBoardId)
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mega-Multiplayer & Streamer-Lobby"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-4"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-sky-400/30 bg-[#0d1726] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-sky-400/15 bg-[#08101c] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/35 bg-[#0d1726]">
              <Users className="h-5 w-5 text-sky-300" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                Mega-Multiplayer (100+ Runner)
              </h2>
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                {connected ? (
                  <>
                    <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Live-Server verbunden · Ghost-Culling aktiv</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                    <span>Verbinde mit Raum-Server...</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Multiplayer schließen"
            className="rounded-lg border border-sky-400/20 bg-[#122033] p-2 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMessage && (
            <div className="rounded-xl border border-red-400/40 bg-red-950/60 px-3.5 py-2.5 text-xs font-semibold text-red-200">
              {errorMessage}
            </div>
          )}

          {!room ? (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="mp-player-name"
                  className="block text-xs font-bold tracking-wide text-sky-200 uppercase"
                >
                  Dein Runner-Name
                </label>
                <input
                  id="mp-player-name"
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => onChangePlayerName(e.target.value)}
                  onBlur={() => onChangePlayerName(sanitizePlayerName(playerName))}
                  placeholder="z.B. FrostRunner"
                  className="mt-1.5 h-10 w-full rounded-xl border border-sky-400/25 bg-[#08101c] px-3 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-sky-300 focus:outline-none"
                />
              </div>

              {/* Offene Lobbys + Schnellbeitritt */}
              <div
                data-testid="open-rooms-panel"
                className="rounded-xl border border-sky-400/20 bg-[#08101c] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-sky-200">
                      <Users className="h-4 w-4" /> Offene Lobbys
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {roomsLoading && openRooms.length === 0
                        ? 'Suche offene Lobbys...'
                        : openRooms.length > 0
                          ? `${openRooms.length} Lobby${openRooms.length === 1 ? '' : 's'} online${
                              roomsUpdatedAt
                                ? ` · Stand ${new Date(roomsUpdatedAt).toLocaleTimeString('de-DE', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}`
                                : ''
                            }`
                          : 'Noch keine offene Lobby – erstelle unten eine neue.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadOpenRooms()}
                      disabled={roomsLoading}
                      aria-label="Offene Lobbys aktualisieren"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-400/25 bg-[#0d1726] px-2.5 text-[11px] font-bold text-slate-200 hover:bg-[#122033] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${roomsLoading ? 'animate-spin' : ''}`} />
                      Aktualisieren
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (bestOpenRoom) onJoinRoom(bestOpenRoom.code);
                      }}
                      disabled={!bestOpenRoom}
                      data-testid="quick-join-btn"
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-400 px-3 text-[11px] font-extrabold text-[#08101c] hover:bg-sky-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Schnell beitreten
                    </button>
                  </div>
                </div>

                {roomsError && (
                  <p className="rounded-lg border border-amber-400/25 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
                    {roomsError}
                  </p>
                )}

                {openRooms.length > 0 && (
                  <ul
                    data-testid="open-rooms-list"
                    className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5"
                  >
                    {openRooms.map((openRoom) => {
                      const map = getMapById(openRoom.mapId);
                      const mode = getModeById(openRoom.modeId);
                      const joinable =
                        openRoom.status === 'waiting' && openRoom.totalCount < 200;
                      return (
                        <li
                          key={openRoom.code}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-400/15 bg-[#0d1726] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-sm font-black tracking-widest text-white">
                                {openRoom.code}
                              </span>
                              {openRoom.isStreamerLobby && (
                                <span className="rounded bg-fuchsia-500/25 px-1.5 py-0.5 text-[9px] font-bold text-fuchsia-200">
                                  STREAMER
                                </span>
                              )}
                              {openRoom.status === 'running' && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                                  LÄUFT
                                </span>
                              )}
                              {openRoom.status === 'finished' && (
                                <span className="rounded bg-slate-500/25 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
                                  BEENDET
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-400">
                              {map.name} · {mode.name} · {openRoom.totalCount} Runner
                              {openRoom.prizeLabel ? ` · Preis: ${openRoom.prizeLabel}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onJoinRoom(openRoom.code)}
                            disabled={!joinable}
                            data-testid={`open-room-join-${openRoom.code}`}
                            className="rounded-lg border border-sky-400/35 bg-[#122033] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#192d47] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {joinable
                              ? 'Beitreten'
                              : openRoom.status === 'running'
                                ? 'Läuft'
                                : openRoom.status === 'finished'
                                  ? 'Beendet'
                                  : 'Voll'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Streamer & Event Host Options */}
              <div className="rounded-xl border border-sky-400/25 bg-[#08101c] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">Aktuelle Map &amp; Modus</span>
                  <span className="font-bold text-white">
                    {currentMap.name} · {currentMode.shortLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-fuchsia-400/25 bg-[#0d1726] px-3 py-2.5">
                  <span className="flex items-center gap-2 text-xs font-bold text-fuchsia-200">
                    <Radio className="h-4 w-4 text-fuchsia-300" />
                    Streamer- / Event-Lobby (mit Sieger-Preis)
                  </span>
                  <button
                    type="button"
                    onClick={() => setCreateStreamerLobby((prev) => !prev)}
                    data-testid="toggle-streamer-lobby-create"
                    className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                      createStreamerLobby
                        ? 'bg-fuchsia-400 text-[#08101c]'
                        : 'border border-slate-700 bg-[#08101c] text-slate-400'
                    }`}
                  >
                    {createStreamerLobby ? 'Aktiv' : 'Standard'}
                  </button>
                </div>

                {createStreamerLobby && (
                  <div className="space-y-2.5 rounded-xl border border-amber-400/25 bg-[#0d1726] p-3">
                    <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-300 uppercase">
                      <Gift className="h-3.5 w-3.5" />
                      Platz-1-Preis vor dem Start wählen
                    </span>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      <select
                        aria-label="Preis-Art"
                        value={prizeType}
                        onChange={(e) => {
                          const next = e.target.value as StreamerPrizeType;
                          setPrizeType(next);
                          if (next === 'fm_coins') setPrizeAmount(50);
                          if (next === 'coins') setPrizeAmount(300);
                          if (next === 'rank_points') setPrizeAmount(100);
                        }}
                        className="h-9 rounded-lg border border-sky-400/25 bg-[#08101c] px-2 text-xs font-bold text-white"
                      >
                        <option value="coins">Spiel-Münzen</option>
                        {canAwardFmCoins && (
                          <option value="fm_coins">FM Münzen (Streamer/Admin)</option>
                        )}
                        <option value="board">Event-Hoverboard</option>
                        <option value="badge">Champion-Abzeichen</option>
                        <option value="rank_points">Rang-Punkte</option>
                      </select>

                      {(prizeType === 'coins' ||
                        prizeType === 'fm_coins' ||
                        prizeType === 'rank_points') && (
                        <input
                          type="number"
                          min={prizeType === 'fm_coins' ? 10 : 50}
                          max={prizeType === 'fm_coins' ? 250 : 2000}
                          step={prizeType === 'fm_coins' ? 10 : 50}
                          value={prizeAmount}
                          onChange={(e) => setPrizeAmount(Number(e.target.value) || 50)}
                          aria-label="Preis-Menge"
                          className="h-9 rounded-lg border border-sky-400/25 bg-[#08101c] px-2.5 font-mono text-xs font-bold text-white"
                        />
                      )}

                      {prizeType === 'board' && (
                        <select
                          aria-label="Event-Hoverboard wählen"
                          value={prizeBoardId}
                          onChange={(e) => setPrizeBoardId(e.target.value)}
                          className="h-9 rounded-lg border border-sky-400/25 bg-[#08101c] px-2 text-xs font-bold text-white"
                        >
                          {HOVERBOARDS_CATALOG.filter((b) => b.id !== 'standard-board').map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {!canAwardFmCoins && (
                      <p className="text-[11px] text-slate-400">
                        Hinweis: Seltene FM Münzen als Preis sind nur für angemeldete Streamer- &amp; Admin-Konten wählbar.
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onCreateRoom(createStreamerLobby, configuredPrize)}
                  data-testid="create-room-btn"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-extrabold text-[#08101c] transition-colors hover:bg-sky-300"
                >
                  <Users className="h-4 w-4" />
                  {createStreamerLobby ? 'Streamer-Mega-Lobby erstellen' : 'Neue Lobby erstellen'}
                </button>
              </div>

              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-4">
                <label
                  htmlFor="mp-join-code"
                  className="block text-xs font-bold tracking-wide text-sky-200 uppercase"
                >
                  Mit Lobby- / Streamer-Code beitreten
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="mp-join-code"
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                    placeholder="CODE (z.B. AB4K92)"
                    className="h-10 flex-1 rounded-xl border border-sky-400/25 bg-[#0d1726] px-3 font-mono text-sm font-bold tracking-widest text-white uppercase placeholder:font-sans placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 focus:border-sky-300 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={joinCode.length < 4}
                    onClick={() => onJoinRoom(joinCode)}
                    data-testid="join-room-btn"
                    className="rounded-xl border border-sky-400/35 bg-[#122033] px-4 py-2 text-sm font-bold text-white hover:bg-[#192d47] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Beitreten
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/30 bg-[#08101c] p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold tracking-wider text-sky-300 uppercase">
                      {room.isStreamerLobby ? 'Streamer Mega-Lobby Code' : 'Lobby-Code'}
                    </span>
                    {room.isStreamerLobby && (
                      <span className="rounded bg-fuchsia-500/25 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-200">
                        LIVE EVENT
                      </span>
                    )}
                  </div>
                  <span
                    data-testid="active-room-code"
                    className="font-mono text-2xl font-black tracking-widest text-white"
                  >
                    {room.code}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#122033] px-3 py-2 text-xs font-bold text-white hover:bg-[#192d47]"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Link kopiert' : 'Lobby-Link kopieren'}
                </button>
              </div>

              {room.prize && (
                <div className="flex items-center justify-between rounded-xl border border-amber-400/35 bg-amber-950/30 px-4 py-2.5 text-xs">
                  <span className="flex items-center gap-2 font-bold text-amber-200">
                    <Gift className="h-4 w-4 text-amber-300" />
                    Platz-1-Preis: {room.prize.label}
                  </span>
                  {room.previousWinnerName && (
                    <span className="inline-flex items-center gap-1 font-bold text-cyan-200">
                      <Snowflake className="h-3.5 w-3.5" />
                      Eis-Krone: {room.previousWinnerName}
                    </span>
                  )}
                </div>
              )}

              {/* Map & Mode */}
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase">
                  <span>Strecke &amp; Modus</span>
                  {!isHost && <span className="text-[11px] font-medium normal-case">Vom Host gewählt</span>}
                </div>

                {isHost ? (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    <select
                      aria-label="Map für Raum auswählen"
                      value={room.mapId}
                      onChange={(e) => onUpdateRoomConfig(e.target.value as MapId, room.modeId, room.prize)}
                      className="h-9 rounded-lg border border-sky-400/25 bg-[#0d1726] px-2.5 text-xs font-semibold text-white"
                    >
                      {MAPS_CATALOG.map((m) => (
                        <option key={m.id} value={m.id}>
                          Map: {m.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Modus für Raum auswählen"
                      value={room.modeId}
                      onChange={(e) => onUpdateRoomConfig(room.mapId, e.target.value as GameModeId, room.prize)}
                      className="h-9 rounded-lg border border-sky-400/25 bg-[#0d1726] px-2.5 text-xs font-semibold text-white"
                    >
                      {GAME_MODES.map((m) => (
                        <option key={m.id} value={m.id}>
                          Modus: {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <p className="mt-1.5 text-sm font-bold text-white">
                    {currentMap.name} · {currentMode.name}
                  </p>
                )}
              </div>

              {/* Players List */}
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-xs font-bold tracking-wide text-slate-300 uppercase">
                    Runner ({room.players.length} · Am Leben: {room.aliveCount})
                  </span>
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    Kein Start-Zurückbuggen · Ghost-Culling (max. 8)
                  </span>
                </div>
                <ul className="mt-2 space-y-1.5 max-h-44 overflow-y-auto">
                  {room.players.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between rounded-lg border border-sky-400/15 bg-[#0d1726] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {p.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                        {p.hasIceCrown && <Snowflake className="h-3.5 w-3.5 shrink-0 text-cyan-300" />}
                        <span className="font-bold text-white truncate">
                          {p.name}
                          {p.id === selfId ? ' (Du)' : ''}
                        </span>
                        {p.rankTier && (
                          <span className="text-[10px] text-slate-400">{p.rankTier}</span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-300 shrink-0">
                        {room.status === 'running'
                          ? p.alive
                            ? `${Math.round(p.distance)} m`
                            : `Aus (${Math.round(p.distance)} m)`
                          : 'Bereit'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartRoomMatch}
                    data-testid="start-room-match-btn"
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-extrabold text-[#08101c] hover:bg-sky-300"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Rennen für alle starten
                  </button>
                ) : (
                  <div className="flex-1 rounded-xl border border-sky-400/20 bg-[#08101c] px-4 py-2.5 text-center text-xs font-semibold text-slate-300">
                    Warte auf Start durch den Host...
                  </div>
                )}
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#122033] px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Verlassen
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
