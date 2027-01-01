import { Check, Eye, Flag, Play, RotateCcw, Users } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MultiplayerRaceHud } from '../game/engine.ts';
import type { ConnectionStatus } from '../multiplayer/roomLogic.ts';
import {
  formatRaceGap,
  formatRaceTime,
  raceGapToWinner,
  sortRaceStandings,
  type RoomRaceSnapshot,
} from '../multiplayer/raceLogic.ts';

interface VollgasMultiplayerRaceOverlayProps {
  race: RoomRaceSnapshot;
  selfId: string;
  isHost: boolean;
  isReady: boolean;
  localRace: MultiplayerRaceHud | null;
  status: ConnectionStatus;
  notice: string | null;
  onToggleReady: () => void;
  onForceStart: () => void;
  onRematch: () => void;
  onBack: () => void;
}

const PRIMARY =
  'inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-[#2f6b4b] bg-[#2f6b4b] px-4 py-2.5 text-sm font-extrabold text-[#f3efe4] transition-colors hover:bg-[#386f52] disabled:opacity-50';
const SECONDARY =
  'inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-[#2f3b34] bg-[#101513] px-4 py-2.5 text-xs font-extrabold text-[#f3efe4] transition-colors hover:border-[#c6a15b] disabled:opacity-50';

/**
 * v1.34: Lobby, Countdown, Live-Platzierungen, Zuschauer-Ansicht und Ergebnisliste
 * für Mehrspieler-Rennen. Zeigt bei Verbindungsverlust/Abgleich ein klares Banner.
 */
export function VollgasMultiplayerRaceOverlay({
  race,
  selfId,
  isHost,
  isReady,
  localRace,
  status,
  notice,
  onToggleReady,
  onForceStart,
  onRematch,
  onBack,
}: VollgasMultiplayerRaceOverlayProps) {
  const [now, setNow] = useState(() => Date.now());
  const standings = useMemo(() => sortRaceStandings(race.racers), [race.racers]);
  const winnerTime = standings[0]?.finishTimeMs ?? null;
  const selfRow = standings.find((row) => row.id === selfId) ?? null;
  const isSpectator = race.phase !== 'lobby' && !race.racers.some((racer) => racer.id === selfId);
  const localFinished = localRace?.finished === true && localRace.routeId === race.routeId;
  const allFinished = standings.length > 0 && standings.every((row) => row.finished);
  const lapLabel = `${race.laps} ${race.laps === 1 ? 'Runde' : 'Runden'}`;
  const countdownPhase = race.phase === 'countdown';
  const needTicker = isSpectator || countdownPhase;

  useEffect(() => {
    if (!needTicker) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [needTicker, race.raceId, race.phase]);

  const bannerText =
    status !== 'connected'
      ? notice ?? 'Verbindung weg – versuche neu zu verbinden …'
      : notice;
  const bannerOk = status === 'connected';
  const banner = bannerText ? (
    <div
      data-testid="vollgas-mp-race-notice"
      data-status={status}
      data-tone={bannerOk ? 'ok' : 'warn'}
      role="status"
      className={`pointer-events-none absolute left-1/2 top-2 z-[55] w-[min(22rem,calc(100vw-1rem))] -translate-x-1/2 rounded-lg border px-3 py-2 text-center text-[11px] font-extrabold leading-snug shadow-xl backdrop-blur-sm ${
        bannerOk
          ? 'border-[#2f6b4b] bg-[#101513]/95 text-[#e5f3e6]'
          : 'border-[#c6a15b]/60 bg-[#1a1408]/95 text-[#f3efe4]'
      }`}
    >
      {bannerText}
    </div>
  ) : null;

  let content: ReactNode;

  if (race.phase === 'lobby') {
    content = (
      <div
        data-testid="vollgas-mp-race-lobby"
        className="pointer-events-auto absolute inset-0 z-[44] overflow-y-auto bg-[#0b0f0e]/70 p-3"
      >
        <div className="flex min-h-full items-start justify-center">
          <section
            aria-label="Rennen starten"
            className="my-auto w-full max-w-sm rounded-2xl border border-[#c6a15b]/40 bg-[#1a211d] p-4 text-left shadow-2xl"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#c6a15b]/45 bg-[#c6a15b]/15 text-[#c6a15b]">
                <Flag className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-extrabold italic leading-tight text-[#f3efe4]">Rennen im Raum</h2>
                <p data-testid="vollgas-mp-lobby-track" className="text-[11px] font-bold text-[#c6a15b]">
                  {race.routeName} · {lapLabel}
                </p>
              </div>
            </div>
            <ul data-testid="vollgas-mp-lobby-members" className="mt-3 space-y-1.5">
              {race.racers.map((racer) => {
                const ready = race.readyIds.includes(racer.id);
                return (
                  <li
                    key={racer.id}
                    data-testid="vollgas-mp-lobby-member"
                    data-ready={ready ? 'true' : 'false'}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2 text-sm font-extrabold text-[#f3efe4]"
                  >
                    <span className="min-w-0 truncate">
                      {racer.name}
                      {racer.id === selfId ? ' (Du)' : ''}
                    </span>
                    <span
                      data-testid="vollgas-mp-lobby-ready-state"
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                        ready
                          ? 'border-[#2f6b4b] bg-[#2f6b4b]/30 text-[#e5f3e6]'
                          : 'border-[#2f3b34] bg-[#1a211d] text-[#a8ada3]'
                      }`}
                    >
                      {ready ? 'Bereit ✓' : 'wartet'}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={onToggleReady}
                data-testid="vollgas-mp-lobby-ready-btn"
                className={isReady ? `${SECONDARY} border-[#2f6b4b] bg-[#2f6b4b]/20` : PRIMARY}
              >
                {isReady ? <Check className="h-4 w-4" /> : null}
                {isReady ? 'Bereit ✓' : 'Bereit'}
              </button>
              {isHost && (
                <button
                  type="button"
                  onClick={onForceStart}
                  data-testid="vollgas-mp-lobby-force-btn"
                  className={SECONDARY}
                >
                  <Play className="h-4 w-4" /> Jetzt starten
                </button>
              )}
            </div>
            <p className="mt-2 text-[10px] leading-snug text-[#a8ada3]">
              Start, sobald alle Fahrer bereit sind. Die Spielleitung kann notfalls auch vorher starten.
            </p>
          </section>
        </div>
      </div>
    );
  } else if (localFinished || (isSpectator && allFinished)) {
    content = (
      <div
        data-testid="vollgas-mp-result"
        className="pointer-events-auto absolute inset-0 z-[46] overflow-y-auto bg-[#0b0f0e]/85"
      >
        <div className="flex min-h-full w-full items-start justify-center p-3">
          <section
            aria-label="Renn-Ergebnis"
            className="my-auto w-full max-w-sm rounded-2xl border border-[#c6a15b]/40 bg-[#1a211d] p-4 text-left shadow-2xl"
          >
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#c6a15b]">
              {isSpectator ? 'Rennen beendet' : 'Ziel erreicht'}
            </p>
            <h2 className="mt-0.5 font-display text-2xl font-extrabold italic leading-tight text-[#f3efe4]">
              {race.routeName}
            </h2>
            {isSpectator ? (
              <p data-testid="vollgas-mp-result-self" className="mt-1 text-xs font-bold text-[#f3efe4]">
                Du hast zugeschaut · {standings.length} Fahrer im Ziel · {lapLabel}
              </p>
            ) : (
              <p data-testid="vollgas-mp-result-self" className="mt-1 text-xs font-bold text-[#f3efe4]">
                Platz {selfRow?.place ?? '–'} von {standings.length} · deine Zeit{' '}
                {formatRaceTime(localRace?.finishTime !== null && localRace?.finishTime !== undefined ? Math.round(localRace.finishTime * 1000) : null)}
                {' '}· {lapLabel}
              </p>
            )}
            <div className="mt-3 overflow-hidden rounded-lg border border-[#2f3b34] bg-[#101513]">
              <div className="flex items-center justify-between border-b border-[#2f3b34] px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">
                <span>Platz · Fahrer</span>
                <span>Zeit / Abstand</span>
              </div>
              <ul
                data-testid="vollgas-mp-result-list"
                aria-label="Ergebnisliste"
                className="max-h-[7rem] touch-pan-y overflow-y-auto overscroll-contain"
              >
                {standings.map((row) => {
                  const ownTime =
                    row.id === selfId && row.finishTimeMs === null && localRace?.finishTime !== null && localRace?.finishTime !== undefined
                      ? Math.round(localRace.finishTime * 1000)
                      : row.finishTimeMs;
                  const gap = formatRaceGap(raceGapToWinner(winnerTime, ownTime));
                  return (
                    <li
                      key={row.id}
                      data-testid="vollgas-mp-result-row"
                      data-player-id={row.id}
                      data-place={row.place}
                      className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                        row.id === selfId ? 'bg-[#2f6b4b]/35 font-extrabold text-[#f3efe4]' : 'text-[#d7d9d2]'
                      }`}
                    >
                      <span className="min-w-0 truncate">
                        <span className="mr-1.5 font-mono text-[10px] text-[#c6a15b]">{row.place}.</span>
                        {row.name}
                        {row.id === selfId ? ' (Du)' : ''}
                      </span>
                      <span className="shrink-0 text-right font-mono leading-tight">
                        <span data-testid="vollgas-mp-result-time" className="block font-black text-[#f3efe4]">
                          {ownTime !== null ? formatRaceTime(ownTime) : 'fährt noch …'}
                        </span>
                        <span data-testid="vollgas-mp-result-gap" className="block text-[10px] text-[#a8ada3]">
                          {ownTime !== null ? gap : 'unterwegs'}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="mt-3 space-y-2">
              <button type="button" onClick={onRematch} data-testid="vollgas-mp-rematch" className={PRIMARY}>
                <RotateCcw className="h-4 w-4" /> Nochmal
              </button>
              <button type="button" onClick={onBack} data-testid="vollgas-mp-back" className={SECONDARY}>
                <Users className="h-4 w-4" /> Zurück zur freien Fahrt
              </button>
            </div>
            <p className="mt-2 text-[10px] leading-snug text-[#a8ada3]">
              Nochmal startet eine neue Lobby mit {race.routeName} und {lapLabel}. Zurück beendet das Rennen für alle im Raum.
            </p>
          </section>
        </div>
      </div>
    );
  } else if (isSpectator) {
    const remainingCountdown = Math.max(0, Math.ceil(((race.countdownEndsAt ?? now) - now) / 1000));
    const elapsedMs = race.startedAt !== null ? Math.max(0, now - race.startedAt) : 0;
    const leaderLap = standings.reduce((max, row) => Math.max(max, row.lap), 1);
    content = (
      <div
        data-testid="vollgas-mp-spectator"
        className="pointer-events-none absolute inset-0 z-[44] grid place-items-center overflow-y-auto bg-[#0b0f0e]/45 p-3"
      >
        <section
          aria-label="Du schaust zu"
          className="w-full max-w-sm rounded-2xl border border-[#c6a15b]/45 bg-[#1a211d]/95 p-4 text-left shadow-2xl backdrop-blur-sm"
        >
          <div className="flex items-center gap-2">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#c6a15b]/45 bg-[#c6a15b]/15 text-[#c6a15b]">
              <Eye className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 data-testid="vollgas-mp-spectator-text" className="font-display text-xl font-extrabold italic leading-tight text-[#f3efe4]">
                Du schaust zu · fährt später mit
              </h2>
              <p data-testid="vollgas-mp-spectator-track" className="text-[11px] font-bold text-[#c6a15b]">
                {race.routeName} · {lapLabel}
              </p>
            </div>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px] font-bold">
            <div data-testid="vollgas-mp-spectator-lap" className="rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2 text-[#f3efe4]">
              <dt className="text-[9px] uppercase tracking-[0.14em] text-[#a8ada3]">Runde</dt>
              <dd className="mt-0.5 font-mono text-sm font-black">
                {leaderLap}/{race.laps}
              </dd>
            </div>
            <div data-testid="vollgas-mp-spectator-time" className="rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2 text-[#f3efe4]">
              <dt className="text-[9px] uppercase tracking-[0.14em] text-[#a8ada3]">
                {race.phase === 'countdown' ? 'Countdown' : 'Rennzeit'}
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-black">
                {race.phase === 'countdown' ? `${remainingCountdown} s` : formatRaceTime(elapsedMs)}
              </dd>
            </div>
          </dl>
          <ol data-testid="vollgas-mp-spectator-standings" className="mt-3 space-y-1">
            {standings.map((racer) => (
              <li key={racer.id} className="flex items-center justify-between gap-2 rounded-md bg-[#101513] px-2.5 py-1.5 text-xs text-[#d7d9d2]">
                <span className="min-w-0 truncate font-extrabold">
                  <span className="mr-1.5 font-mono text-[#c6a15b]">{racer.place}.</span>
                  {racer.name}
                </span>
                <span className="shrink-0 font-mono text-[10px] font-bold text-[#f3efe4]">
                  {racer.finished ? 'Ziel' : `Runde ${racer.lap}/${race.laps}`}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[10px] leading-snug text-[#a8ada3]">
            Du fährst nicht mit, damit das Rennen fair bleibt. Nach dem Rennen kannst du in der Lobby normal mitfahren.
          </p>
        </section>
      </div>
    );
  } else if (race.phase === 'countdown' || localRace?.phase === 'countdown') {
    const countdown = localRace
      ? Math.min(3, Math.max(1, Math.ceil(localRace.countdown)))
      : Math.min(3, Math.max(1, Math.ceil(((race.countdownEndsAt ?? now) - now) / 1000)));
    content = (
      <div data-testid="vollgas-mp-countdown" className="pointer-events-none absolute inset-0 z-[44] grid place-items-center p-4">
        <div className="rounded-2xl border border-[#c6a15b]/45 bg-[#101513]/90 px-7 py-5 text-center shadow-2xl backdrop-blur-sm">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#c6a15b]">{race.routeName} · {lapLabel}</p>
          <p
            data-testid="vollgas-mp-countdown-number"
            key={countdown}
            className="mt-1 font-display text-7xl font-black italic leading-none text-[#f3efe4] sm:text-8xl"
          >
            {countdown}
          </p>
          <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#a8ada3]">Gleich geht es los</p>
        </div>
      </div>
    );
  } else {
    const go = localRace?.phase === 'running' && localRace.go > 0;
    content = (
      <div className="pointer-events-none absolute inset-0 z-[40]">
        {go && (
          <div data-testid="vollgas-mp-go" className="absolute inset-0 grid place-items-center">
            <span className="font-display text-6xl font-black uppercase italic tracking-tight text-[#f3efe4] drop-shadow-[0_3px_18px_rgba(0,0,0,0.8)] sm:text-7xl">
              Start!
            </span>
          </div>
        )}
        <section
          data-testid="vollgas-mp-standings"
          aria-label="Live-Platzierung"
          className="absolute right-3 top-[6rem] z-[41] w-[min(14.5rem,68vw)] rounded-xl border border-[#2f3b34] bg-[#101513]/92 p-2.5 shadow-xl backdrop-blur-sm sm:top-[4.35rem]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-[10px] font-black uppercase tracking-[0.14em] text-[#c6a15b]">
              <Flag className="mr-1 inline h-3 w-3 -translate-y-px" />
              {race.routeName}
            </p>
            <span data-testid="vollgas-mp-standings-laps" className="shrink-0 font-mono text-[10px] font-bold text-[#a8ada3]">
              {race.laps} {race.laps === 1 ? 'Runde' : 'Runden'}
            </span>
          </div>
          <ol className="mt-1.5 space-y-1">
            {standings.map((racer) => {
              const isSelf = racer.id === selfId;
              const shownLap = isSelf && localRace && !localRace.finished ? localRace.lap : racer.lap;
              const shownTime = isSelf && localRace ? localRace.elapsed : null;
              return (
                <li
                  key={racer.id}
                  data-testid="vollgas-mp-standing"
                  data-player-id={racer.id}
                  data-place={racer.place}
                  className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-xs ${
                    isSelf ? 'bg-[#2f6b4b]/35 font-extrabold text-[#f3efe4]' : 'bg-[#1a211d] text-[#d7d9d2]'
                  }`}
                >
                  <span className="w-5 shrink-0 font-mono text-sm font-black text-[#c6a15b]">{racer.place}.</span>
                  <span className="min-w-0 flex-1 truncate font-extrabold">
                    {racer.name}
                    {isSelf ? ' (Du)' : ''}
                  </span>
                  <span className="shrink-0 text-right font-mono leading-tight">
                    <span data-testid="vollgas-mp-standing-lap" className="block text-[11px] font-black text-[#f3efe4]">
                      {racer.finished ? 'Ziel' : `Runde ${shownLap}/${race.laps}`}
                    </span>
                    {shownTime !== null && (
                      <span data-testid="vollgas-mp-local-time" className="block text-[9px] font-bold text-[#a8ada3]">
                        {formatRaceTime(Math.round(shownTime * 1000))}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    );
  }

  return (
    <>
      {banner}
      {content}
    </>
  );
}
