import { useEffect, useState } from 'react';
import { Check, Copy, Crown, DoorClosed, Flag, LogIn, LogOut, Play, Plus, UserRound, Users, Wifi, WifiOff, X } from 'lucide-react';
import { MP_RACE_LAP_OPTIONS, MP_RACE_TRACKS, getMpRaceTrack, type MpRaceRouteId } from '../multiplayer/raceLogic.ts';
import {
  MAX_NAME_LENGTH,
  NAME_STORAGE_KEY,
  ROOM_CODE_LENGTH,
  connectionLabel,
  isValidPlayerName,
  isValidRoomCode,
  normalizeRoomCode,
  sanitizePlayerName,
  type RoomMember,
} from '../multiplayer/roomLogic.ts';
import type { RoomSessionSnapshot, VollgasRoomSession } from '../multiplayer/roomService.ts';

interface VollgasMultiplayerPanelProps {
  session: VollgasRoomSession;
  snapshot: RoomSessionSnapshot;
  onClose: () => void;
}

function readStoredName(): string {
  try {
    return window.localStorage.getItem(NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeStoredName(value: string): void {
  try {
    window.localStorage.setItem(NAME_STORAGE_KEY, value);
  } catch {
    // Speichern ist optional (privater Modus).
  }
}

function statusTone(status: RoomSessionSnapshot['status']): 'ok' | 'warn' | 'bad' {
  if (status === 'connected') return 'ok';
  if (status === 'connecting' || status === 'reconnecting') return 'warn';
  return 'bad';
}

const PRIMARY =
  'inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-[#2f6b4b] bg-[#2f6b4b] px-4 py-2.5 text-sm font-extrabold text-[#f3efe4] transition-colors hover:bg-[#386f52] disabled:opacity-50';
const SECONDARY =
  'inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-[#2f3b34] bg-[#101513] px-4 py-2.5 text-xs font-extrabold text-[#f3efe4] transition-colors hover:border-[#c6a15b] disabled:opacity-50';
const FIELD =
  'min-h-[46px] w-full min-w-0 rounded-lg border border-[#2f3b34] bg-[#101513] px-3 text-base font-bold text-[#f3efe4] outline-none placeholder:text-[#a8ada3]/60 focus:border-[#c6a15b]';

/** Mehrspieler-Panel (v1.33): Name, Raumcode, Teilnehmer, Rennen starten und Raum-Aktionen. */
export function VollgasMultiplayerPanel({ session, snapshot, onClose }: VollgasMultiplayerPanelProps) {
  const [name, setName] = useState(() => readStoredName());
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedRoute, setSelectedRoute] = useState<MpRaceRouteId>('altstadt');
  const [selectedLaps, setSelectedLaps] = useState(2);

  useEffect(() => {
    void session.probeTables();
  }, [session]);

  useEffect(() => {
    if (name.trim().length > 0) writeStoredName(sanitizePlayerName(name));
  }, [name]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const inRoom = Boolean(snapshot.code);
  const shownError = localError ?? snapshot.error;
  const tone = statusTone(snapshot.status);
  const connectionText = connectionLabel(snapshot.status);
  const race = snapshot.race;
  const raceReady = race ? race.readyIds.includes(snapshot.selfId) : false;
  const selectedTrack = getMpRaceTrack(selectedRoute) ?? MP_RACE_TRACKS[0]!;
  const raceLapLabel = race ? `${race.laps} ${race.laps === 1 ? 'Runde' : 'Runden'}` : '';
  const isRaceSpectator = race ? race.phase !== 'lobby' && !race.racers.some((racer) => racer.id === snapshot.selfId) : false;

  function cleanName(): string | null {
    if (!isValidPlayerName(name)) {
      setLocalError(`Bitte einen Namen mit 1 bis ${MAX_NAME_LENGTH} Zeichen eingeben.`);
      return null;
    }
    const clean = sanitizePlayerName(name);
    writeStoredName(clean);
    return clean;
  }

  async function handleCreate(): Promise<void> {
    const clean = cleanName();
    if (!clean) return;
    setLocalError(null);
    setBusy(true);
    const result = await session.createRoom(clean);
    setBusy(false);
    if (!result.ok) setLocalError(result.error ?? 'Raum konnte nicht erstellt werden.');
  }

  async function handleJoin(): Promise<void> {
    const clean = cleanName();
    if (!clean) return;
    const code = normalizeRoomCode(codeInput);
    if (!isValidRoomCode(code)) {
      setLocalError('Bitte einen 4-stelligen Raumcode eingeben (ohne I, O, 0, 1).');
      return;
    }
    setLocalError(null);
    setBusy(true);
    const result = await session.joinRoom(code, clean);
    setBusy(false);
    if (!result.ok) setLocalError(result.error ?? 'Beitritt fehlgeschlagen.');
  }

  async function handleCopy(): Promise<void> {
    if (!snapshot.code) return;
    try {
      await navigator.clipboard.writeText(snapshot.code);
      setCopied(true);
      return;
    } catch {
      // Rückfall für Browser ohne Clipboard-Erlaubnis.
    }
    try {
      const area = document.createElement('textarea');
      area.value = snapshot.code;
      area.setAttribute('readonly', 'true');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      if (!ok) throw new Error('copy failed');
      setCopied(true);
    } catch {
      setLocalError('Kopieren nicht erlaubt. Code einfach abschreiben.');
    }
  }

  return (
    <div
      data-testid="vollgas-mp-panel"
      className="absolute inset-0 z-[75] flex overflow-y-auto bg-black/75 p-3 backdrop-blur-sm"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <section
        aria-label="Mehrspieler"
        className="m-auto w-full max-w-md rounded-2xl border border-[#c6a15b]/40 bg-[#1a211d] p-3.5 shadow-2xl sm:p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#c6a15b]/45 bg-[#c6a15b]/15 text-[#c6a15b]">
              <Users className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-extrabold italic tracking-tight text-[#f3efe4]">Mehrspieler</h2>
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.14em] text-[#c6a15b]">
                {inRoom ? (race ? 'Rennen · im Raum' : 'Freie Fahrt · im Raum') : 'Raum erstellen oder beitreten'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="vollgas-mp-close-btn"
            aria-label={inRoom ? 'Panel schließen' : 'Mehrspieler schließen'}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:border-[#c6a15b]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {snapshot.tableWarning && (
          <p
            data-testid="vollgas-mp-table-warning"
            role="status"
            className="mt-3 break-words rounded-lg border border-[#c6a15b]/45 bg-[#c6a15b]/10 px-3 py-2 text-[11px] font-bold leading-relaxed text-[#f3efe4]"
          >
            {snapshot.tableWarning}
          </p>
        )}

        {shownError && (
          <p
            data-testid="vollgas-mp-error"
            role="alert"
            className="mt-3 break-words rounded-lg border border-[#b54b3c]/50 bg-[#b54b3c]/10 px-3 py-2 text-xs font-bold leading-relaxed text-[#f3efe4]"
          >
            {shownError}
          </p>
        )}

        {snapshot.notice && (
          <p
            data-testid="vollgas-mp-notice"
            className="mt-3 break-words rounded-lg border border-[#c6a15b]/40 bg-[#c6a15b]/10 px-3 py-2 text-[11px] font-bold leading-relaxed text-[#f3efe4]"
          >
            {snapshot.notice}
          </p>
        )}

        {!inRoom && (
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#c6a15b]">
                Dein Name (wird im Browser gespeichert)
              </span>
              <input
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setLocalError(null);
                }}
                maxLength={MAX_NAME_LENGTH}
                placeholder="z. B. Max"
                autoComplete="off"
                data-testid="vollgas-mp-name"
                className={FIELD}
              />
            </label>

            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={busy}
              data-testid="vollgas-mp-create-btn"
              className={PRIMARY}
            >
              <Plus className="h-4 w-4" />
              Raum erstellen
            </button>

            <div className="rounded-lg border border-[#2f3b34] bg-[#101513]/70 p-2.5">
              <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#c6a15b]">
                Raumcode (4 Zeichen)
              </span>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={codeInput}
                  onChange={(event) => {
                    setCodeInput(normalizeRoomCode(event.target.value));
                    setLocalError(null);
                  }}
                  maxLength={ROOM_CODE_LENGTH}
                  placeholder="z. B. K7MP"
                  autoCapitalize="characters"
                  autoComplete="off"
                  data-testid="vollgas-mp-code"
                  className={`${FIELD} text-center font-mono text-lg font-black tracking-[0.3em] sm:flex-1`}
                />
                <button
                  type="button"
                  onClick={() => void handleJoin()}
                  disabled={busy}
                  data-testid="vollgas-mp-join-btn"
                  className={`${PRIMARY} shrink-0 sm:w-auto`}
                >
                  <LogIn className="h-4 w-4" />
                  Beitreten
                </button>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-[#a8ada3]">
              Bis zu 4 Fahrer pro Raum. Kein Konto, kein Login: Name eingeben, Code teilen und zusammen fahren.
              Fällt die Verbindung aus, versucht das Spiel ruhig neu zu verbinden; Einzelspieler läuft immer normal weiter.
            </p>
          </div>
        )}

        {inRoom && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#c6a15b]/35 bg-[#101513] px-3 py-2.5">
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#c6a15b]">Raumcode</span>
                <span data-testid="vollgas-mp-room-code" className="block font-mono text-4xl font-black leading-tight tracking-[0.28em] text-[#f3efe4] sm:text-5xl">
                  {snapshot.code}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy()}
                data-testid="vollgas-mp-copy-btn"
                aria-label="Raumcode kopieren"
                aria-live="polite"
                className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors ${
                  copied
                    ? 'border-[#2f6b4b] bg-[#2f6b4b]/30 text-[#e5f3e6]'
                    : 'border-[#2f3b34] bg-[#1a211d] text-[#f3efe4] hover:border-[#c6a15b]'
                }`}
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Kopiert!' : 'Code kopieren'}
              </button>
            </div>

            <div
              data-testid="vollgas-mp-connection"
              data-status={snapshot.status}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-extrabold ${
                tone === 'ok'
                  ? 'border-[#2f6b4b] bg-[#2f6b4b]/25 text-[#e5f3e6]'
                  : tone === 'warn'
                    ? 'border-[#c6a15b]/50 bg-[#c6a15b]/10 text-[#f3efe4]'
                    : 'border-[#b54b3c]/50 bg-[#b54b3c]/10 text-[#f3efe4]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {tone === 'ok' ? <Wifi className="h-4 w-4 shrink-0" /> : <WifiOff className="h-4 w-4 shrink-0" />}
                <span data-testid="vollgas-mp-status-text">{connectionText}</span>
              </span>
              <span className="shrink-0 font-mono">
                {snapshot.members.length}/{4} Fahrer
              </span>
            </div>

            <ul data-testid="vollgas-mp-members" className="space-y-1.5">
              {snapshot.members.map((member: RoomMember) => (
                <li
                  key={member.id}
                  data-testid="vollgas-mp-member"
                  className="flex min-w-0 items-center gap-2 rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2"
                >
                  <span className="h-5 w-5 shrink-0 rounded border border-white/25" style={{ backgroundColor: member.color }} />
                  <span className="min-w-0 flex-1 truncate text-sm font-extrabold text-[#f3efe4]">
                    {member.name}
                    {member.id === snapshot.selfId ? ' (Du)' : ''}
                  </span>
                  {race && race.phase !== 'lobby' && !race.racers.some((racer) => racer.id === member.id) && (
                    <span
                      data-testid="vollgas-mp-spectator-badge"
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#c6a15b]/50 bg-[#c6a15b]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#c6a15b]"
                    >
                      Schaut zu
                    </span>
                  )}
                  {member.id === snapshot.hostId && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#c6a15b]/50 bg-[#c6a15b]/15 px-2 py-0.5 text-[10px] font-extrabold text-[#c6a15b]">
                      <Crown className="h-3 w-3" /> Spielleitung
                    </span>
                  )}
                  {member.id === snapshot.selfId && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#2f3b34] bg-[#1a211d] px-2 py-0.5 text-[10px] font-extrabold text-[#a8ada3]">
                      <UserRound className="h-3 w-3" /> Du
                    </span>
                  )}
                </li>
              ))}
            </ul>

            <div data-testid="vollgas-mp-race-box" className="space-y-2 rounded-xl border border-[#c6a15b]/35 bg-[#101513]/85 p-2.5">
              <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#c6a15b]">
                <Flag className="h-3.5 w-3.5" /> Rennen im Raum
              </p>
              {!race && snapshot.isHost && (
                <div className="space-y-2">
                  <div>
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[#a8ada3]">Strecke</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {MP_RACE_TRACKS.map((track) => (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => {
                            setSelectedRoute(track.id);
                            setSelectedLaps(track.defaultLaps);
                          }}
                          aria-pressed={selectedRoute === track.id}
                          data-testid={`vollgas-mp-track-${track.id}`}
                          className={`min-h-[44px] min-w-0 rounded-lg border px-1.5 py-1.5 text-[11px] font-extrabold leading-tight transition-colors ${
                            selectedRoute === track.id
                              ? 'border-[#2f6b4b] bg-[#2f6b4b] text-[#f3efe4]'
                              : 'border-[#2f3b34] bg-[#1a211d] text-[#f3efe4] hover:border-[#c6a15b]'
                          }`}
                        >
                          {track.shortName}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-[#a8ada3]">Runden</span>
                    <div className="flex gap-1.5">
                      {MP_RACE_LAP_OPTIONS.map((laps) => (
                        <button
                          key={laps}
                          type="button"
                          onClick={() => setSelectedLaps(laps)}
                          aria-pressed={selectedLaps === laps}
                          data-testid={`vollgas-mp-laps-${laps}`}
                          className={`min-h-[44px] flex-1 rounded-lg border text-sm font-extrabold transition-colors ${
                            selectedLaps === laps
                              ? 'border-[#2f6b4b] bg-[#2f6b4b] text-[#f3efe4]'
                              : 'border-[#2f3b34] bg-[#1a211d] text-[#f3efe4] hover:border-[#c6a15b]'
                          }`}
                        >
                          {laps}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => session.proposeRace(selectedRoute, selectedLaps)}
                    data-testid="vollgas-mp-propose-btn"
                    className={PRIMARY}
                  >
                    <Flag className="h-4 w-4" /> Rennen starten
                  </button>
                  <p className="px-1 text-[10px] leading-snug text-[#a8ada3]">
                    {selectedTrack.name}, {selectedLaps} {selectedLaps === 1 ? 'Runde' : 'Runden'} · alle Fahrer bekommen Strecke und Countdown.
                  </p>
                </div>
              )}
              {!race && !snapshot.isHost && (
                <p data-testid="vollgas-mp-wait-host" className="text-[11px] font-bold leading-relaxed text-[#f3efe4]">
                  Die Spielleitung kann jetzt ein Rennen starten. Strecke, Runden und Countdown kommen automatisch hier an.
                </p>
              )}
              {race && race.phase === 'lobby' && (
                <div className="space-y-2">
                  <p data-testid="vollgas-mp-lobby-info" className="text-xs font-extrabold text-[#f3efe4]">
                    {race.routeName} · {raceLapLabel}
                  </p>
                  <ul className="space-y-1">
                    {race.racers.map((racer) => {
                      const ready = race.readyIds.includes(racer.id);
                      return (
                        <li key={racer.id} className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#f3efe4]">
                          <span className="min-w-0 truncate">
                            {racer.name}
                            {racer.id === snapshot.selfId ? ' (Du)' : ''}
                          </span>
                          <span className={ready ? 'shrink-0 text-[#8fd6a4]' : 'shrink-0 text-[#a8ada3]'}>{ready ? 'Bereit ✓' : 'wartet'}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <button
                    type="button"
                    onClick={() => session.setRaceReady(!raceReady)}
                    data-testid="vollgas-mp-ready-btn"
                    className={raceReady ? `${SECONDARY} border-[#2f6b4b] bg-[#2f6b4b]/20` : PRIMARY}
                  >
                    {raceReady ? <Check className="h-4 w-4" /> : null}
                    {raceReady ? 'Bereit ✓' : 'Bereit'}
                  </button>
                  {snapshot.isHost && (
                    <button
                      type="button"
                      onClick={() => session.forceStartRace()}
                      data-testid="vollgas-mp-force-btn"
                      className={SECONDARY}
                    >
                      <Play className="h-4 w-4" /> Jetzt starten
                    </button>
                  )}
                  <p className="px-1 text-[10px] leading-snug text-[#a8ada3]">
                    Der Countdown startet automatisch, sobald alle bereit sind. Die Spielleitung kann notfalls auch vorher starten.
                  </p>
                </div>
              )}
              {race && race.phase !== 'lobby' && (
                <p data-testid="vollgas-mp-race-running" className="text-[11px] font-bold leading-relaxed text-[#f3efe4]">
                  {isRaceSpectator
                    ? `Du schaust zu: ${race.routeName} · ${raceLapLabel}. Fährt später mit – nach dem Rennen geht es in der Lobby weiter.`
                    : `Rennen läuft: ${race.routeName} · ${raceLapLabel}. Schließe das Panel, um weiterzufahren.`}
                </p>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-[#2f3b34] bg-[#101513]/70 p-2.5">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#c6a15b]">Raum-Aktionen</p>
              {snapshot.isHost && (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => void session.closeRoom()}
                    data-testid="vollgas-mp-close-room-btn"
                    className={`${SECONDARY} border-[#b54b3c]/55 text-[#f3efe4] hover:border-[#b54b3c]`}
                  >
                    <DoorClosed className="h-4 w-4" /> Raum schließen
                  </button>
                  <p className="px-1 text-[10px] leading-snug text-[#a8ada3]">
                    Beendet den Raum für alle Fahrer und löscht ihn.
                  </p>
                </div>
              )}
              <div className={`space-y-1 ${snapshot.isHost ? 'border-t border-[#2f3b34] pt-2' : ''}`}>
                <button
                  type="button"
                  onClick={() => {
                    setLocalError(null);
                    void session.leave();
                  }}
                  data-testid="vollgas-mp-leave-btn"
                  className={SECONDARY}
                >
                  <LogOut className="h-4 w-4" /> Raum verlassen
                </button>
                <p className="px-1 text-[10px] leading-snug text-[#a8ada3]">
                  Nur du gehst; die anderen Fahrer bleiben im Raum.
                </p>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-[#a8ada3]">
              Andere Fahrer erscheinen als echtes Fahrzeugmodell mit Namen über dem Auto. Die Spielleitung kann den Raum
              für alle schließen. Schließe dieses Panel, um weiterzufahren.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
