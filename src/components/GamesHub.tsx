import { useEffect, useState } from 'react';
import {
  CalendarHeart,
  Gift,
  Play,
  Settings,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { getChristmasCountdown, getUnlockedAdventMaxDay } from '../data/adventCalendar';
import { CHANGELOG_V12, MAIN_GAME, getRankTier } from '../data/catalog';
import type { RoomSnapshot } from '../utils/multiplayerProtocol';
import { PORTAL_VERSION, formatDurationMs, matchesGameSearch } from '../utils/portalLogic';

interface GamesHubProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  bestScore: number;
  bestNoCoinTimeSec: number;
  rankPoints: number;
  adventClaimedCount: number;
  room: RoomSnapshot | null;
  playerName: string;
  streamerMode: boolean;
  onOpenLobby: () => void;
  onOpenAdvent: () => void;
  onOpenShop: () => void;
  onOpenMultiplayer: () => void;
  onOpenSettings: () => void;
}

export function GamesHub({
  searchQuery,
  onSearchChange,
  bestScore,
  bestNoCoinTimeSec,
  rankPoints,
  adventClaimedCount,
  room,
  playerName,
  streamerMode,
  onOpenLobby,
  onOpenAdvent,
  onOpenShop,
  onOpenMultiplayer,
  onOpenSettings,
}: GamesHubProps) {
  const [imgError, setImgError] = useState(false);
  const [countdown, setCountdown] = useState(() => getChristmasCountdown());

  useEffect(() => {
    const t = window.setInterval(() => setCountdown(getChristmasCountdown()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const mainMatches = matchesGameSearch(MAIN_GAME, searchQuery);
  const rankTier = getRankTier(rankPoints);
  const maxAdventDay = getUnlockedAdventMaxDay();

  return (
    <main className="relative z-20 mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-7">
      {/* Winter Header + Heiligabend Live Countdown */}
      <section className="rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 sm:p-7 shadow-xl">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-400 px-2.5 py-0.5 text-xs font-black text-[#08101c] uppercase">
                <Snowflake className="h-3.5 w-3.5" />
                FM Plays {PORTAL_VERSION}
              </span>
              <span
                className="rounded-md px-2 py-0.5 text-[11px] font-extrabold"
                style={{
                  backgroundColor: `${rankTier.colorHex}22`,
                  color: rankTier.colorHex,
                }}
              >
                Rang: {rankTier.name} ({rankPoints} RP)
              </span>
              <span className="text-xs font-medium text-sky-200/75">
                60 FPS WebGL · Tägliche Updates
              </span>
            </div>

            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-4xl text-balance">
              Winter-Update {PORTAL_VERSION} · Willkommen, {streamerMode ? 'Streamer' : playerName || 'Runner'}
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Erlebe <strong className="text-white">Subway Surfers: FM Winter V1.2</strong> mit Nordpol-Express, 24-Kapitel-Story-Adventskalender und skalierbarem Mega-Multiplayer für 100+ Spieler.{' '}
              <span className="text-sky-300">Tägliche Updates &amp; bald neue Games wie FM Motocross.</span>
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenLobby}
                data-testid="hero-play-subway-btn"
                className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-5 py-2.5 text-sm font-extrabold text-[#08101c] transition-colors hover:bg-sky-300 shadow"
              >
                <Play className="h-4 w-4 fill-current" />
                Subway Surfers spielen
              </button>
              <button
                type="button"
                onClick={onOpenAdvent}
                data-testid="portal-advent-btn"
                className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-950/40 px-4 py-2.5 text-xs font-extrabold text-amber-200 hover:bg-amber-900/50"
              >
                <CalendarHeart className="h-4 w-4 text-amber-300" />
                Adventskalender ({adventClaimedCount}/{maxAdventDay})
              </button>
              <button
                type="button"
                onClick={onOpenShop}
                data-testid="portal-shop-btn"
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-[#122033] px-4 py-2.5 text-xs font-bold text-cyan-100 hover:bg-[#192d47]"
              >
                <ShoppingBag className="h-4 w-4 text-cyan-300" />
                FM-Shop
              </button>
              <button
                type="button"
                onClick={onOpenMultiplayer}
                data-testid="portal-friends-btn"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-400/25 bg-[#122033] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#192d47]"
              >
                <Users className="h-4 w-4 text-sky-300" />
                {room ? `Lobby ${room.code} (${room.players.length})` : 'Mega-Lobby'}
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                data-testid="portal-settings-btn"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-400/20 bg-[#08101c] px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:text-white"
              >
                <Settings className="h-4 w-4" />
                Einstellungen
              </button>
            </div>
          </div>

          {/* Live Heiligabend Countdown Card */}
          <div className="rounded-2xl border border-amber-400/35 bg-[#08101c]/90 p-4 sm:min-w-[320px] space-y-3">
            <div className="flex items-center justify-between text-xs font-extrabold text-amber-300">
              <span className="flex items-center gap-1.5">
                <Gift className="h-4 w-4" />
                Heiligabend-Countdown
              </span>
              <span className="font-mono text-[11px] text-slate-400">24.12.2026 · 18:00</span>
            </div>

            {countdown.expired ? (
              <button
                type="button"
                onClick={onOpenAdvent}
                className="w-full rounded-xl bg-amber-400 px-4 py-3 text-xs font-black text-[#08101c] hover:bg-amber-300"
              >
                Heiligabend-Mega-Geschenk jetzt öffnen!
              </button>
            ) : (
              <div className="grid grid-cols-4 gap-2 text-center" data-testid="hub-countdown-grid">
                {[
                  { label: 'Tage', value: countdown.days },
                  { label: 'Std', value: countdown.hours },
                  { label: 'Min', value: countdown.minutes },
                  { label: 'Sek', value: countdown.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="rounded-xl border border-sky-400/20 bg-[#0d1726] py-2"
                  >
                    <span className="block font-mono text-xl font-black text-white tabular-nums">
                      {String(unit.value).padStart(2, '0')}
                    </span>
                    <span className="text-[10px] font-bold text-sky-300/80 uppercase">
                      {unit.label}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[11px] leading-snug text-slate-400">
              Mega-Geschenk: <strong className="text-amber-200">Heiligabend-Legendär</strong> Skin, Eiskristall-Board &amp; +300 FM Münzen.
            </p>
          </div>
        </div>
      </section>

      {/* Main Content Grid: ONLY Subway Surfers Tile + Compact Changelog V1.2 */}
      <section className="grid gap-6 lg:grid-cols-12" aria-label="Aktive Spiele & Update Heute">
        {/* Left: Active Game Catalog (ONLY Subway Surfers V1.2) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-extrabold text-white">
              Aktives Spiel in FM Plays {PORTAL_VERSION}
            </h2>
            <span className="text-xs font-medium text-sky-300/80">
              Tägliche Updates &amp; bald neue Games wie FM Motocross
            </span>
          </div>

          {!mainMatches ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center rounded-2xl border border-sky-400/20 bg-[#0d1726] p-8 text-center">
              <p className="text-base font-bold text-white">
                Kein Spiel für „{searchQuery}“ gefunden
              </p>
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="mt-4 rounded-xl bg-sky-400 px-4 py-2 text-xs font-extrabold text-[#08101c] hover:bg-sky-300"
              >
                Suche zurücksetzen
              </button>
            </div>
          ) : (
            <article
              data-testid="game-tile-subway"
              className="group overflow-hidden rounded-2xl border border-sky-400/30 bg-[#0d1726] shadow-xl sm:grid sm:grid-cols-12"
            >
              <div className="relative aspect-square sm:aspect-auto sm:col-span-5 overflow-hidden bg-[#08101c]">
                {!imgError ? (
                  <img
                    src={MAIN_GAME.thumbnail}
                    alt={MAIN_GAME.title}
                    onError={() => setImgError(true)}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-4 text-center">
                    <span className="text-lg font-extrabold text-white">{MAIN_GAME.title}</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0d1726] via-transparent to-black/30" />
                <div className="absolute left-3 top-3 flex items-center gap-1.5">
                  <span className="rounded-md bg-sky-400 px-2 py-0.5 text-[11px] font-black text-[#08101c]">
                    {MAIN_GAME.statusLabel}
                  </span>
                  {room && (
                    <span className="rounded-md border border-emerald-400/50 bg-[#08101c]/90 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                      Lobby {room.code}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-between p-5 sm:col-span-7 space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-sky-300 uppercase">
                      {MAIN_GAME.genre}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {MAIN_GAME.roadmapTarget}
                    </span>
                  </div>
                  <h3 className="font-display text-2xl font-extrabold text-white">
                    {MAIN_GAME.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-300">
                    {MAIN_GAME.description}
                  </p>
                  <ul className="space-y-1 text-xs text-slate-300 pt-1">
                    {MAIN_GAME.highlights.map((hl) => (
                      <li key={hl} className="flex items-start gap-2">
                        <Snowflake className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3 border-t border-sky-400/15 pt-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-amber-300 tabular-nums">
                      <Trophy className="h-3.5 w-3.5" />
                      Highscore: {bestScore.toLocaleString('de-DE')}
                    </span>
                    <span className="font-mono font-bold text-emerald-300 tabular-nums">
                      No-Coin Best: {bestNoCoinTimeSec > 0 ? formatDurationMs(bestNoCoinTimeSec) : '00:00.00'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenLobby}
                    data-testid="play-main-game-btn"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-5 py-3 text-sm font-extrabold text-[#08101c] transition-colors hover:bg-sky-300"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Jetzt spielen (Lobby öffnen)
                  </button>
                </div>
              </div>
            </article>
          )}
        </div>

        {/* Right: Compact UPDATE HEUTE / Changelog V1.2 */}
        <aside className="lg:col-span-5 space-y-4">
          <div
            data-testid="changelog-v12-card"
            className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-sky-400/15 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-cyan-300" />
                <h2 className="font-display text-base font-extrabold text-white">
                  {CHANGELOG_V12.dateLabel} · Changelog {CHANGELOG_V12.version}
                </h2>
              </div>
              <span className="rounded-md border border-cyan-400/40 bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-black text-cyan-200">
                {CHANGELOG_V12.version}
              </span>
            </div>

            <p className="text-xs font-extrabold text-sky-300 uppercase">
              {CHANGELOG_V12.title}
            </p>

            <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
              {CHANGELOG_V12.items.map((item) => (
                <li
                  key={item}
                  className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2"
                >
                  {item}
                </li>
              ))}
            </ul>

            <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3 text-xs text-slate-300">
              <strong className="text-white">Ausblick:</strong> Tägliche Updates &amp; bald neue Games wie{' '}
              <span className="font-bold text-sky-300">FM Motocross</span>.
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
