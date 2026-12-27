import { Gamepad2, Settings, Sparkles, Snowflake } from 'lucide-react';
import { InstallBanner } from './InstallBanner';
import { CHANGELOG_V17, getRankTier } from '../data/catalog';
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

  return (
    <main className="relative z-20 mx-auto w-full min-w-0 max-w-[1440px] space-y-7 px-4 py-6 sm:px-6 sm:py-8">
      <InstallBanner />
      <p
        data-testid="app-alle-spiele"
        className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-sky-300/90"
      >
        Alle Spiele
      </p>

      {/* Leere Spieleliste – Neustart */}
      <section
        aria-label="Spieleliste"
        data-testid="spiele-leer"
        className="rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-8 text-center shadow-xl sm:p-12"
      >
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-sky-300/50 bg-gradient-to-br from-sky-400 to-cyan-200 text-[#08101c]">
          <Gamepad2 className="h-7 w-7" />
        </span>
        {query ? (
          <>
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
          </>
        ) : (
          <>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Neue Spiele kommen bald
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-slate-300">
              FMPlays startet neu. Die alten Spiele sind entfernt. Sobald das erste neue Spiel
              fertig ist, findest du es hier.
            </p>
          </>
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
            Die Startseite bleibt. Alle alten Spiele und Downloads sind weg. Konto, Einstellungen
            und Admin-Bereich funktionieren weiter.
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
          data-testid="changelog-v17-card"
          className="max-w-3xl space-y-3.5 rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-sky-400/15 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-300" />
              <h2 className="font-display text-base font-extrabold text-white">
                {CHANGELOG_V17.dateLabel} · Changelog {CHANGELOG_V17.version}
              </h2>
            </div>
            <span className="rounded-md border border-cyan-400/40 bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-black text-cyan-200">
              {CHANGELOG_V17.version}
            </span>
          </div>
          <p className="text-xs font-extrabold uppercase text-sky-300">{CHANGELOG_V17.title}</p>
          <ul className="space-y-2 text-xs leading-relaxed text-slate-300">
            {CHANGELOG_V17.items.map((item) => (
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
