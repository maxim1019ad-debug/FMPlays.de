import { useEffect, useState } from 'react';
import { ArrowLeft, Crown, Footprints, Map, Maximize, Menu, Minimize } from 'lucide-react';
import type { EuropaGameSnapshot, GameMode } from '../shared/types.ts';

interface GameHudProps {
  snapshot: EuropaGameSnapshot;
  onOpenMenu: () => void;
  mode: GameMode;
  onToggleMode: () => void;
  fullscreen: boolean;
  fullscreenSupported: boolean;
  onToggleFullscreen: () => void;
}

/** Wie lange der Desktop-Hinweis zur Steuerung sichtbar bleibt. */
const HINT_VISIBLE_MS = 6000;

export function GameHud({
  snapshot,
  onOpenMenu,
  mode,
  onToggleMode,
  fullscreen,
  fullscreenSupported,
  onToggleFullscreen,
}: GameHudProps) {
  const region = snapshot.region;
  const place = region.cityName
    ? `${region.countryName} · ${region.cityName}`
    : region.nearCityName
      ? `${region.countryName} · bei ${region.nearCityName}`
      : region.countryName;

  const [hintVisible, setHintVisible] = useState(true);
  useEffect(() => {
    setHintVisible(true);
    const timer = window.setTimeout(() => setHintVisible(false), HINT_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      <header
        data-testid="europa-hud"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1.5"
        style={{
          paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
          paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div
            data-testid="europa-topbar"
            className="pointer-events-auto flex min-w-0 items-center gap-1 rounded-xl border border-sky-400/25 bg-[#0b1524]/90 px-1 shadow-lg backdrop-blur-sm sm:gap-1.5 sm:px-1.5"
          >
            <a
              href="/"
              aria-label="Zurück zum Portal"
              data-testid="europa-back-link"
              className="flex h-11 w-11 shrink-0 items-center justify-center gap-1 rounded-lg text-xs font-bold text-slate-300 transition-colors hover:bg-[#132238] hover:text-white sm:w-auto sm:px-1.5"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Portal</span>
            </a>
            <span className="h-6 w-px shrink-0 bg-sky-400/20" aria-hidden="true" />
            <span className="flex min-w-0 items-center gap-1.5 pr-1">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-amber-200/60 bg-gradient-to-br from-amber-300 to-yellow-500 text-[#08101c] sm:h-7 sm:w-7">
                <Crown className="h-3.5 w-3.5" />
              </span>
              <span className="font-display min-w-0 truncate text-[13px] font-extrabold tracking-tight text-white sm:text-base">
                Europa-Krone
              </span>
              <span
                data-testid="europa-version"
                className="shrink-0 rounded border border-amber-300/50 bg-amber-300/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-200"
              >
                {snapshot.version}
              </span>
            </span>
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
            {fullscreenSupported && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                data-testid="europa-fullscreen-btn"
                aria-label={fullscreen ? 'Vollbild beenden' : 'Vollbild starten'}
                title={fullscreen ? 'Vollbild beenden' : 'Vollbild starten'}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/25 bg-[#0b1524]/90 text-slate-200 shadow-lg backdrop-blur-sm transition-colors hover:bg-[#132238] hover:text-white"
              >
                {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenMenu}
              data-testid="europa-menu-btn"
              aria-label="Menü öffnen"
              className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#0b1524]/90 px-2 text-xs font-bold text-slate-200 shadow-lg backdrop-blur-sm transition-colors hover:bg-[#132238] hover:text-white sm:px-3"
            >
              <Menu className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Menü</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 px-1 sm:justify-center">
          {mode !== 'strategy' && (
            <p
              data-testid="europa-ort"
              className="max-w-[170px] truncate rounded-full border border-sky-400/25 bg-[#08101c]/85 px-3 py-1 text-center text-[11px] font-bold text-sky-100 shadow sm:max-w-full sm:text-xs"
            >
              {place}
            </p>
          )}
          <button
            type="button"
            onClick={onToggleMode}
            data-testid="europa-mode-btn"
            aria-label={mode === 'strategy' ? 'Zurück zum Laufen' : 'Strategie-Karte öffnen'}
            title={mode === 'strategy' ? 'Zurück zum Laufen (K)' : 'Strategie-Karte öffnen (K)'}
            className="pointer-events-auto inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-amber-300/50 bg-[#0b1524]/92 px-3 text-xs font-extrabold text-amber-100 shadow-lg backdrop-blur-sm transition-colors hover:bg-[#132238] hover:text-white"
          >
            {mode === 'strategy' ? (
              <Footprints className="h-4 w-4 shrink-0" />
            ) : (
              <Map className="h-4 w-4 shrink-0" />
            )}
            {mode === 'strategy' ? 'Laufen' : 'Karte'}
            <kbd className="hidden rounded border border-amber-200/40 px-1 font-mono text-[9px] sm:inline">K</kbd>
          </button>
        </div>
      </header>

      <p
        data-testid="europa-hinweis"
        aria-hidden={!hintVisible}
        className={`pointer-events-none absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-xl border border-sky-400/20 bg-[#08101c]/85 px-3 py-2 text-[11px] font-semibold text-slate-200 shadow transition-opacity duration-700 md:block ${
          hintVisible ? 'opacity-100' : 'opacity-0'
        }`}
      >
WASD laufen · Shift rennen · Leertaste springen · rechte Maustaste halten: Kamera · Esc: Menü
      </p>
    </>
  );
}
