import { useEffect, useState } from 'react';
import { Check, Copy, Crown, LogIn, LogOut, Play, Plus, UserRound, Users, Wifi, WifiOff, X } from 'lucide-react';
import {
  AVATAR_COLORS,
  isValidPlayerName,
  MAX_NAME_LENGTH,
  MAX_ROOM_PLAYERS,
  normalizeRoomCode,
  ROOM_CODE_LENGTH,
  sanitizePlayerName,
} from './roomLogic.ts';
import type { RoomSession, RoomSessionSnapshot } from './roomService.ts';
import { SUPABASE_SETUP_SQL } from './supabaseClient.ts';

const NAME_STORAGE_KEY = 'fmplays_europa_mp_name';
const COLOR_STORAGE_KEY = 'fmplays_europa_mp_color';

const PRIMARY_BUTTON =
  'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold transition-colors';
const SECONDARY_BUTTON =
  'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-sky-400/25 bg-[#08101c] px-4 py-3 text-xs font-extrabold text-slate-200 transition-colors hover:text-white';

interface MultiplayerPanelProps {
  session: RoomSession;
  onClose: () => void;
  onEnterGame: () => void;
}

function readStored(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Speichern ist optional (z. B. privater Modus).
  }
}

function statusLabel(snap: RoomSessionSnapshot): { text: string; tone: 'ok' | 'warn' | 'bad' } {
  if (snap.status === 'connected') return { text: 'Verbindung ok', tone: 'ok' };
  if (snap.status === 'reconnecting' || snap.status === 'connecting') return { text: 'Verbinde …', tone: 'warn' };
  if (snap.status === 'error') return { text: 'Verbindung fehlgeschlagen', tone: 'bad' };
  return { text: 'Nicht verbunden', tone: 'bad' };
}

export function MultiplayerPanel({ session, onClose, onEnterGame }: MultiplayerPanelProps) {
  const [snap, setSnap] = useState<RoomSessionSnapshot>(() => session.getSnapshot());
  const [name, setName] = useState(() => readStored(NAME_STORAGE_KEY, ''));
  const [color, setColor] = useState(() => readStored(COLOR_STORAGE_KEY, AVATAR_COLORS[1]!.hex));
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSnap(session.getSnapshot());
    return session.subscribe(setSnap);
  }, [session]);

  // Der Grafik-Knopf der Welt liegt fest oben links (z-index 30) und würde am Handy
  // den Panel-Titel überdecken. Solange der Mehrspieler-Dialog offen ist, bleibt er aus.
  useEffect(() => {
    const quality = document.querySelector('[data-testid="europa-quality"]') as HTMLElement | null;
    if (!quality) return;
    const previous = quality.style.visibility;
    quality.style.visibility = 'hidden';
    return () => {
      quality.style.visibility = previous;
    };
  }, []);

  const inRoom = Boolean(snap.code);
  const connection = statusLabel(snap);
  const shownError = localError ?? snap.error;

  function precheckName(): string | null {
    if (!isValidPlayerName(name)) {
      setLocalError(`Bitte einen Namen mit 1 bis ${MAX_NAME_LENGTH} Zeichen eingeben.`);
      return null;
    }
    const clean = sanitizePlayerName(name);
    writeStored(NAME_STORAGE_KEY, clean);
    writeStored(COLOR_STORAGE_KEY, color);
    return clean;
  }

  async function handleCreate() {
    const clean = precheckName();
    if (!clean) return;
    setLocalError(null);
    setBusy(true);
    const result = await session.createRoom(clean, color);
    setBusy(false);
    if (!result.ok) setLocalError(result.error ?? 'Raum konnte nicht erstellt werden.');
  }

  async function handleJoin() {
    const clean = precheckName();
    if (!clean) return;
    const code = normalizeRoomCode(codeInput);
    if (code.length !== ROOM_CODE_LENGTH) {
      setLocalError('Bitte einen 4-stelligen Raumcode eingeben.');
      return;
    }
    setLocalError(null);
    setBusy(true);
    const result = await session.joinRoom(code, clean, color);
    setBusy(false);
    if (!result.ok) setLocalError(result.error ?? 'Beitritt fehlgeschlagen.');
  }

  async function handleCopy() {
    if (!snap.code) return;
    try {
      await navigator.clipboard.writeText(snap.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setLocalError('Kopieren nicht erlaubt. Code einfach abschreiben.');
    }
  }

  return (
    <div
      data-testid="mp-panel"
      className="absolute inset-0 z-40 flex overflow-y-auto bg-[#08101c]/85 backdrop-blur-sm"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <section
        aria-label="Mehrspieler"
        className="m-auto w-full max-w-md rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-3.5 shadow-xl sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-300/50 bg-sky-400/15 text-sky-200">
              <Users className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Mehrspieler
              </h2>
              <p className="truncate text-[11px] font-bold uppercase tracking-[0.12em] text-sky-300/90">
                {inRoom ? 'Im Raum' : 'Raum erstellen oder beitreten'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="mp-close-btn"
            aria-label={inRoom ? 'Zurück zum Menü' : 'Mehrspieler schließen'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-[#08101c] text-slate-200 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {snap.tableWarning && (
          <div
            data-testid="mp-table-warning"
            className="mt-3 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-[11px] leading-relaxed text-amber-50"
          >
            <p className="font-extrabold text-amber-200">Hinweis für den Betreiber (Supabase)</p>
            <p className="mt-0.5 break-words">{snap.tableWarning}</p>
            <details className="mt-1.5">
              <summary className="cursor-pointer font-bold text-amber-200">SQL anzeigen</summary>
              <pre className="mt-1 max-h-48 overflow-auto whitespace-pre rounded-lg bg-[#08101c] p-2 font-mono text-[10px] leading-snug text-sky-100">
                {SUPABASE_SETUP_SQL}
              </pre>
            </details>
          </div>
        )}

        {shownError && (
          <p
            data-testid="mp-error"
            role="alert"
            className="mt-3 rounded-xl border border-rose-400/40 bg-rose-400/10 px-3 py-2 text-xs font-bold leading-relaxed text-rose-100"
          >
            {shownError}
          </p>
        )}

        {!inRoom && (
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-sky-200">
                Dein Name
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
                data-testid="mp-name-input"
                className="min-h-[48px] w-full rounded-xl border border-sky-400/30 bg-[#08101c] px-3 text-base font-bold text-white outline-none placeholder:text-slate-500 focus:border-sky-300"
              />
            </label>

            <div>
              <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-sky-200">
                Avatar-Farbe
              </span>
              <div className="flex flex-wrap gap-2">
                {AVATAR_COLORS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setColor(option.hex)}
                    aria-label={`Farbe ${option.label}`}
                    aria-pressed={color === option.hex}
                    data-testid={`mp-color-${option.id}`}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl border-2 transition-transform ${
                      color === option.hex ? 'scale-105 border-white' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: option.hex }}
                  >
                    {color === option.hex && <Check className="h-5 w-5 text-[#08101c]" />}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={busy}
              data-testid="mp-create-btn"
              className={`${PRIMARY_BUTTON} bg-gradient-to-r from-amber-300 to-yellow-400 text-[#08101c] hover:from-amber-200 hover:to-yellow-300 disabled:opacity-50`}
            >
              <Plus className="h-4 w-4" />
              Raum erstellen
            </button>

            <div className="rounded-xl border border-sky-400/20 bg-[#08101c]/70 p-2.5">
              <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-sky-200">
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
                  inputMode="text"
                  data-testid="mp-code-input"
                  className="min-h-[48px] min-w-0 flex-1 rounded-xl border border-sky-400/30 bg-[#08101c] px-3 text-center font-mono text-lg font-extrabold tracking-[0.3em] text-white outline-none placeholder:text-slate-500 focus:border-sky-300"
                />
                <button
                  type="button"
                  onClick={() => void handleJoin()}
                  disabled={busy}
                  data-testid="mp-join-btn"
                  className={`${PRIMARY_BUTTON} shrink-0 bg-gradient-to-r from-sky-400 to-cyan-300 text-[#08101c] hover:from-sky-300 hover:to-cyan-200 disabled:opacity-50 sm:w-auto`}
                >
                  <LogIn className="h-4 w-4" />
                  Beitreten
                </button>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-300">
              Bis zu {MAX_ROOM_PLAYERS} Spieler pro Raum. Kein Passwort, kein Konto: Name eingeben und los.
              Ohne Internet oder ohne Supabase-Tabellen läuft der Einzelspieler normal weiter.
            </p>
          </div>
        )}

        {inRoom && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-400/25 bg-[#08101c] px-3 py-2.5">
              <div className="min-w-0">
                <span className="block text-[10px] font-extrabold uppercase tracking-wide text-sky-300">
                  Raumcode
                </span>
                <span
                  data-testid="mp-room-code"
                  className="block font-mono text-3xl font-black tracking-[0.3em] text-amber-200"
                >
                  {snap.code}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy()}
                data-testid="mp-copy-btn"
                aria-label="Raumcode kopieren"
                className="flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#0b1524] px-3 text-xs font-bold text-sky-100 hover:text-white"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Kopiert' : 'Kopieren'}
              </button>
            </div>

            <div
              data-testid="mp-connection"
              data-status={snap.status}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-extrabold ${
                connection.tone === 'ok'
                  ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-100'
                  : connection.tone === 'warn'
                    ? 'border-amber-300/40 bg-amber-300/10 text-amber-100'
                    : 'border-rose-400/40 bg-rose-400/10 text-rose-100'
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {connection.tone === 'ok' ? (
                  <Wifi className="h-4 w-4 shrink-0" />
                ) : (
                  <WifiOff className="h-4 w-4 shrink-0" />
                )}
                <span className="truncate">{connection.text}</span>
              </span>
              <span className="shrink-0 font-mono">
                {snap.members.length}/{MAX_ROOM_PLAYERS} Spieler
              </span>
            </div>

            {snap.notice && (
              <p
                data-testid="mp-notice"
                className="rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-[11px] font-bold text-amber-100"
              >
                {snap.notice}
              </p>
            )}

            <ul data-testid="mp-members" className="space-y-1.5">
              {snap.members.map((member) => {
                const mine = snap.claims[member.id];
                const owned = mine?.countries ?? [];
                return (
                  <li
                    key={member.id}
                    data-testid="mp-member"
                    className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-5 w-5 shrink-0 rounded-md border border-white/30"
                        style={{ backgroundColor: member.color }}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-extrabold text-white">
                        {member.name}
                        {member.id === snap.selfId ? ' (Du)' : ''}
                      </span>
                      {member.id === snap.hostId && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/50 bg-amber-300/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-100">
                          <Crown className="h-3 w-3" />
                          Host
                        </span>
                      )}
                      {member.id === snap.selfId && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] font-extrabold text-sky-100">
                          <UserRound className="h-3 w-3" />
                          Platz {member.slot + 1}
                        </span>
                      )}
                    </div>
                    <p
                      data-testid="mp-claims"
                      className="mt-1 break-words pl-7 text-[11px] leading-snug text-slate-300"
                    >
                      {owned.length === 0
                        ? 'Noch keine Länder in der Hand'
                        : owned
                            .map((country) =>
                              country.bunkerTroops > 0
                                ? `${country.name} (Bunker ${country.bunkerTroops})`
                                : country.name,
                            )
                            .join(', ')}
                    </p>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onEnterGame}
                data-testid="mp-enter-btn"
                className={`${PRIMARY_BUTTON} bg-gradient-to-r from-amber-300 to-yellow-400 text-[#08101c] hover:from-amber-200 hover:to-yellow-300`}
              >
                <Play className="h-4 w-4" />
                Losspielen
              </button>
              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  void session.leave();
                }}
                data-testid="mp-leave-btn"
                className={`${SECONDARY_BUTTON} text-rose-200`}
              >
                <LogOut className="h-4 w-4" />
                Raum verlassen
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-300">
              Teile den Code mit deinen Freunden. Jeder sieht die anderen als Figur mit Namen und
              behält seine eroberten Länder und Bunker. Verliert jemand die Verbindung, verschwindet
              die Figur, der Raum bleibt offen.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
