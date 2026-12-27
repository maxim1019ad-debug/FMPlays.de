import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarHeart,
  Check,
  Gamepad2,
  Gift,
  Lock,
  Play,
  Settings,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { InstallBanner } from './InstallBanner';
import { getChristmasCountdown, getUnlockedAdventMaxDay } from '../data/adventCalendar';
import { CHANGELOG_V16, MAIN_GAME, getRankTier } from '../data/catalog';
import { EUROPA_VERSION } from '../europa/version';
import { getSilvesterStatus } from '../data/silvester';
import type { RoomSnapshot } from '../utils/multiplayerProtocol';
import { PORTAL_VERSION, formatDurationMs, matchesGameSearch } from '../utils/portalLogic';

interface GamesHubProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  bestScore: number;
  bestNoCoinTimeSec: number;
  rankPoints: number;
  adventClaimedCount: number;
  silvesterGiftClaimed: boolean;
  room: RoomSnapshot | null;
  playerName: string;
  streamerMode: boolean;
  showBuilder: boolean;
  onOpenAuth: () => void;
  onOpenLobby: () => void;
  onOpenAdvent: () => void;
  onOpenSilvester: () => void;
  onOpenBuilder: () => void;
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
  silvesterGiftClaimed,
  room,
  playerName,
  streamerMode,
  showBuilder,
  onOpenAuth,
  onOpenLobby,
  onOpenAdvent,
  onOpenSilvester,
  onOpenBuilder,
  onOpenShop,
  onOpenMultiplayer,
  onOpenSettings,
}: GamesHubProps) {
  const [imgError, setImgError] = useState(false);
  const [countdown, setCountdown] = useState(() => getChristmasCountdown());
  const [silvesterStatus, setSilvesterStatus] = useState(() => getSilvesterStatus());
  const [maxAdventDay, setMaxAdventDay] = useState(() => getUnlockedAdventMaxDay());

  useEffect(() => {
    const t = window.setInterval(() => {
      setCountdown(getChristmasCountdown());
      setSilvesterStatus(getSilvesterStatus());
      setMaxAdventDay(getUnlockedAdventMaxDay());
    }, 1000);
    return () => window.clearInterval(t);
  }, []);
  const newYear = silvesterStatus.newYearCountdown;

  const mainMatches = matchesGameSearch(MAIN_GAME, searchQuery);
  const anyGameMatches = mainMatches;
  const rankTier = getRankTier(rankPoints);

  return (
    <main className="relative z-20 mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-7">
      <InstallBanner />
      <p
        data-testid="app-alle-spiele"
        className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-sky-300/90"
      >
        Alle Spiele
      </p>
      {/* Web GTA – prominenter Banner ganz oben */}
      <section
        aria-label="Web GTA"
        data-testid="webgta-banner"
        className="relative overflow-hidden rounded-2xl border border-cyan-400/35 bg-gradient-to-br from-[#0b1a33] via-[#0a1226] to-[#08101c] shadow-xl"
      >
        <div className="pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="relative grid lg:grid-cols-12">
          <div className="order-2 flex flex-col justify-center gap-3 p-5 sm:p-7 lg:order-1 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-gradient-to-r from-cyan-400 to-fuchsia-400 px-2.5 py-0.5 text-[11px] font-black uppercase text-[#08101c]">
                <Sparkles className="h-3.5 w-3.5" />
                Neu
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/35 bg-[#08101c]/80 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                <Gamepad2 className="h-3.5 w-3.5" />
                Open World · Browser
              </span>
            </div>

            <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              Web GTA
            </h2>
            <p className="text-base font-bold leading-snug text-cyan-100 sm:text-xl">
              Offene Welt. Echte Grafik. Direkt im Browser.
            </p>
            <p className="max-w-xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Fahre durch Neon Bay, erledige Missionen, entdecke Nebenjobs und Shops – mit Tag- und
              Nachtwechsel, Verkehr und Radio. Läuft auf PC und Handy.
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs font-semibold text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-emerald-400" />
                Kostenlos spielen, ohne Download
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                Kein Login nötig
              </span>
            </div>

            <div className="pt-2">
              <a
                href="/webgta"
                data-testid="webgta-play-btn"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-fuchsia-400 px-6 py-3 text-base font-extrabold text-[#08101c] shadow-lg shadow-cyan-500/20 transition-transform hover:scale-[1.02] active:scale-[0.99] sm:w-auto"
              >
                <Play className="h-5 w-5 fill-current" />
                Jetzt spielen
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          </div>

          <div className="relative order-1 min-h-[190px] overflow-hidden sm:min-h-[260px] lg:order-2 lg:col-span-5 lg:min-h-[320px]">
            <img
              src="/images/webgta-card.jpg"
              alt="Web GTA: Auto auf einer Straße in Neon Bay mit Verkehr und Stadtkulisse"
              className="absolute inset-0 h-full w-full object-cover"
              loading="lazy"
              decoding="async"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#08101c] via-[#08101c]/20 to-transparent lg:bg-gradient-to-r lg:from-[#08101c] lg:via-[#08101c]/10 lg:to-transparent" />
            <span className="absolute bottom-3 right-3 rounded-md border border-cyan-300/40 bg-[#08101c]/85 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
              Neon Bay · Open World
            </span>
          </div>
        </div>
      </section>

      {/* Europa-Krone – Strategiespiel */}
      <section
        aria-label="Europa-Krone"
        data-testid="europa-banner"
        className="relative overflow-hidden rounded-2xl border border-amber-300/35 bg-gradient-to-br from-[#1a2440] via-[#101a33] to-[#08101c] p-5 shadow-xl sm:p-6"
      >
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-amber-300/20 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-gradient-to-r from-amber-200 to-amber-400 px-2.5 py-0.5 text-[11px] font-black uppercase text-[#1b1300]">
                <Sparkles className="h-3.5 w-3.5" />
                Neu
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300/35 bg-[#08101c]/80 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                <Gamepad2 className="h-3.5 w-3.5" />
                Strategie · {EUROPA_VERSION}
              </span>
            </div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Europa-Krone
            </h2>
            <p className="max-w-xl text-xs leading-relaxed text-amber-50/85 sm:text-sm">
              Kostenloses Strategiespiel im Browser: Große Europa-Karte mit Ländern und Städten,
              Truppen, Forschung, Handel, Bündnissen und Runden-Modus für PC und Handy.
            </p>
          </div>
          <a
            href="/europa"
            data-testid="europa-play-btn"
            className="inline-flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-200 to-amber-400 px-6 py-3 text-base font-extrabold text-[#1b1300] shadow-lg shadow-amber-500/20 transition-transform hover:scale-[1.02] active:scale-[0.99] sm:w-auto"
          >
            <Play className="h-5 w-5 fill-current" />
            Karte ansehen
            <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </section>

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
                60 FPS WebGL · Grafik-Upgrade · Low-Spec-Schalter
              </span>
            </div>

            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-4xl text-balance">
              Update {PORTAL_VERSION} · Willkommen, {streamerMode ? 'Streamer' : playerName || 'Runner'}
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              <strong className="text-white">Subway Surfers: FM Winter {PORTAL_VERSION}</strong> bringt Silvester-Event, Grafik-Upgrade, Training-Sandbox und Silvester-Geschenk.{' '}
              <span className="text-sky-300">Mega-Multiplayer läuft jetzt stabil über HTTP + Neon-DB, ganz ohne WebSockets.</span>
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
                onClick={onOpenSilvester}
                data-testid="portal-silvester-btn"
                className="inline-flex items-center gap-2 rounded-xl border border-rose-400/45 bg-gradient-to-r from-rose-950/60 to-amber-950/50 px-4 py-2.5 text-xs font-extrabold text-amber-100 hover:from-rose-900/60 hover:to-amber-900/50"
              >
                <Gift className="h-4 w-4 text-amber-300" />
                {silvesterGiftClaimed ? 'Silvester-Event · Abgeholt' : 'Silvester-Geschenk'}
              </button>
              {showBuilder && (
                <button
                  type="button"
                  onClick={onOpenBuilder}
                  data-testid="portal-builder-btn"
                  className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-[#122033] px-4 py-2.5 text-xs font-bold text-cyan-100 hover:bg-[#192d47]"
                >
                  <Sparkles className="h-4 w-4 text-cyan-300" />
                  Map-Builder
                </button>
              )}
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

          {/* Live Silvester- & Heiligabend-Countdown Cards */}
          <div className="flex flex-col gap-3 sm:min-w-[320px]">
            <div className="rounded-2xl border border-rose-400/40 bg-gradient-to-br from-[#2a0b1e]/80 via-[#1b1330]/80 to-[#08101c]/95 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-extrabold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4" />
                  Silvester-Countdown
                </span>
                <span className="font-mono text-[11px] text-slate-400">31.12.2026</span>
              </div>
              {newYear.expired ? (
                <p className="rounded-xl border border-emerald-400/40 bg-emerald-950/40 px-3 py-2.5 text-center text-sm font-extrabold text-emerald-200">
                  Frohes neues Jahr 2027!
                </p>
              ) : (
                <div className="grid grid-cols-4 gap-2 text-center" data-testid="hub-silvester-countdown-grid">
                  {[
                    { label: 'Tage', value: newYear.days },
                    { label: 'Std', value: newYear.hours },
                    { label: 'Min', value: newYear.minutes },
                    { label: 'Sek', value: newYear.seconds },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className="rounded-xl border border-amber-400/25 bg-[#08101c] py-2"
                    >
                      <span className="block font-mono text-xl font-black text-white tabular-nums">
                        {String(unit.value).padStart(2, '0')}
                      </span>
                      <span className="text-[10px] font-bold text-amber-300/80 uppercase">
                        {unit.label}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[11px] leading-snug text-slate-400">
                Silvester-Geschenk: <strong className="text-amber-200">Silvester-König</strong> Skin,
                Feuerwerk-Board, 1.500 Münzen, 350 FM &amp; <strong className="text-rose-200">Map-Builder-Freischaltung</strong>.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onOpenSilvester}
                  data-testid="hub-silvester-btn"
                  className="flex-1 rounded-xl bg-gradient-to-r from-amber-400 to-rose-400 px-3 py-2.5 text-[11px] font-black text-[#08101c] hover:opacity-90"
                >
                  {silvesterGiftClaimed ? 'Silvester-Event ansehen' : 'Zum Silvester-Geschenk'}
                </button>
                {showBuilder && (
                  <button
                    type="button"
                    onClick={onOpenBuilder}
                    data-testid="hub-builder-btn"
                    className="rounded-xl border border-sky-400/30 bg-[#122033] px-3 py-2.5 text-[11px] font-extrabold text-sky-100 hover:bg-[#192d47]"
                  >
                    Map-Builder
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-400/35 bg-[#08101c]/90 p-4 space-y-3">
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
        </div>
      </section>

      {/* Main Content Grid: Active Games (Subway Surfers) + Compact Changelog V1.6 */}
      <section className="grid gap-6 lg:grid-cols-12" aria-label="Aktive Spiele & Update Heute">
        {/* Left: Active Game Catalog */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-extrabold text-white">
              Aktive Spiele in FM Plays {PORTAL_VERSION}
            </h2>
            <span className="text-xs font-medium text-sky-300/80">
              Subway Surfers · Web GTA · tägliche Updates
            </span>
          </div>

          {!anyGameMatches ? (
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
          ) : null}

          {mainMatches && (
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

        {/* Right: Compact UPDATE HEUTE / Changelog V1.6 */}
        <aside className="lg:col-span-5 space-y-4">
          <div
            data-testid="changelog-v16-card"
            className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-sky-400/15 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-cyan-300" />
                <h2 className="font-display text-base font-extrabold text-white">
                  {CHANGELOG_V16.dateLabel} · Changelog {CHANGELOG_V16.version}
                </h2>
              </div>
              <span className="rounded-md border border-cyan-400/40 bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-black text-cyan-200">
                {CHANGELOG_V16.version}
              </span>
            </div>

            <p className="text-xs font-extrabold text-sky-300 uppercase">
              {CHANGELOG_V16.title}
            </p>

            <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
              {CHANGELOG_V16.items.map((item) => (
                <li
                  key={item}
                  className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2"
                >
                  {item}
                </li>
              ))}
            </ul>

            <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3 text-xs text-slate-300">
              <strong className="text-white">Ausblick:</strong> In den nächsten V1.6-Etappen folgen{' '}
              <span className="font-bold text-fuchsia-300">weitere Subway-Inhalte &amp; Web-GTA-Updates</span>.
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
