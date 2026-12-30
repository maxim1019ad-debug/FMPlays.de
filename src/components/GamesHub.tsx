import { Crown, Gauge, Gamepad2, Play, Settings, Sparkles, Snowflake } from 'lucide-react';
import { InstallBanner } from './InstallBanner';
import { CHANGELOG_V25, getRankTier } from '../data/catalog';
import { PORTAL_GAMES } from '../data/games';
import { PORTAL_VERSION } from '../utils/portalLogic';

interface GamesHubProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  rankPoints: number;
  playerName: string;
  streamerMode: boolean;
  onOpenSettings: () => void;
}

export function GamesHub({
  searchQuery,
  onSearchChange,
  rankPoints,
  playerName,
  streamerMode,
  onOpenSettings,
}: GamesHubProps) {
  const rankTier = getRankTier(rankPoints);
  const query = searchQuery.trim();
  const normalizedQuery = query.toLocaleLowerCase('de-DE');
  const visibleGames = PORTAL_GAMES.filter((game) => game.art === 'game').filter(
    (game) =>
      !normalizedQuery ||
      game.name.toLocaleLowerCase('de-DE').includes(normalizedQuery) ||
      game.tagline.toLocaleLowerCase('de-DE').includes(normalizedQuery),
  );

  return (
    <main className="relative z-20 mx-auto w-full min-w-0 max-w-[1440px] space-y-7 px-4 py-6 sm:px-6 sm:py-8">
      <InstallBanner />
      <p
        data-testid="app-alle-spiele"
        className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-sky-300/90"
      >
        Alle Spiele
      </p>

      {/* Spieleliste */}
      <section aria-label="Spieleliste" data-testid="spiele-liste">
        {visibleGames.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {visibleGames.map((game) => (
              <article
                key={game.id}
                data-testid={`spiel-karte-${game.id}`}
                className="flex min-w-0 flex-col gap-4 rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 shadow-xl sm:p-6"
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border text-[#08101c] shadow-lg ${
                      game.id === 'europa-krone'
                        ? 'border-amber-200/60 bg-gradient-to-br from-amber-300 to-yellow-500'
                        : 'border-orange-200/60 bg-gradient-to-br from-amber-300 to-orange-500'
                    }`}
                  >
                    {game.id === 'europa-krone' ? <Crown className="h-6 w-6" /> : <Gauge className="h-6 w-6" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                        {game.name}
                      </h2>
                      <span
                        data-testid={`spiel-version-${game.id}`}
                        className="rounded-md border border-sky-300/40 bg-sky-400/15 px-2 py-0.5 font-mono text-[10px] font-extrabold text-sky-200"
                      >
                        Version {game.version}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-sky-300/90">
                      Browserspiel · {game.genre ?? '3D-Weltkarte'}
                    </p>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-slate-300">{game.tagline}</p>

                <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2">
                  <a
                    href={game.playPath}
                    data-testid={`spiel-spielen-${game.id}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-extrabold text-[#08101c] transition-colors hover:bg-sky-300"
                  >
                    <Play className="h-4 w-4" />
                    Spielen
                  </a>
                  <span className="text-[11px] text-slate-400">Gratis im Browser, auch am Handy</span>
                </div>
              </article>
            ))}

            <div className="flex min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-sky-400/25 bg-[#0b1628]/60 p-6 text-center">
              <Sparkles className="h-5 w-5 text-cyan-300" />
              <p className="font-display text-sm font-extrabold text-white">Neue Spiele kommen bald</p>
              <p className="max-w-xs text-xs leading-relaxed text-slate-400">
                              Europa-Krone wächst Stück für Stück: Länder, KI-Figuren und der Strategie-Modus sind da,
              der Multiplayer ist als Nächstes geplant.
              </p>
            </div>
          </div>
        ) : query ? (
          <div className="rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-8 text-center shadow-xl sm:p-12">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-300/50 bg-gradient-to-br from-sky-400 to-cyan-200 text-[#08101c]">
              <Gamepad2 className="h-7 w-7" />
            </span>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
              Kein Spiel für „{query}“ gefunden
            </h2>
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="mt-4 rounded-xl bg-sky-400 px-4 py-2 text-xs font-extrabold text-[#08101c] hover:bg-sky-300"
            >
              Suche zurücksetzen
            </button>
          </div>
        ) : (
          <div
            data-testid="spiele-leer"
            className="rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-8 text-center shadow-xl sm:p-12"
          >
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-300/50 bg-gradient-to-br from-sky-400 to-cyan-200 text-[#08101c]">
              <Gamepad2 className="h-7 w-7" />
            </span>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Neue Spiele kommen bald
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-300">
              FMPlays startet neu. Die alten Spiele sind entfernt. Sobald das erste neue Spiel
              fertig ist, findest du es hier.
            </p>
          </div>
        )}
      </section>

      {/* Portal-Kopf */}
      <section className="rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 shadow-xl sm:p-7">
        <div className="min-w-0 max-w-2xl space-y-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-400 px-2.5 py-0.5 text-xs font-black uppercase text-[#08101c]">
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
          </div>

          <h1 className="font-display text-2xl font-extrabold tracking-tight text-white text-balance sm:text-4xl">
            Update {PORTAL_VERSION} · Willkommen,{' '}
            {streamerMode ? 'Streamer' : playerName || 'Spieler'}
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Europa-Krone ist da: Das erste neue Spiel läuft im Browser. Konto, Einstellungen und
            Admin-Bereich funktionieren weiter.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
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
      </section>

      {/* Changelog */}
      <section aria-label="Changelog">
        <div
          data-testid="changelog-v19-card"
          className="max-w-3xl space-y-3.5 rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-sky-400/15 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-300" />
              <h2 className="font-display text-base font-extrabold text-white">
                {CHANGELOG_V25.dateLabel} · Changelog {CHANGELOG_V25.version}
              </h2>
            </div>
            <span className="rounded-md border border-cyan-400/40 bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-black text-cyan-200">
              {CHANGELOG_V25.version}
            </span>
          </div>
          <p className="text-xs font-extrabold uppercase text-sky-300">{CHANGELOG_V25.title}</p>
          <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
            {CHANGELOG_V25.items.map((item) => (
              <li key={item} className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
