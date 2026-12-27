import { ArrowLeft, Crown, Menu } from 'lucide-react';
import type { EuropaGameSnapshot } from '../shared/types.ts';

interface GameHudProps {
  snapshot: EuropaGameSnapshot;
  menuOpen: boolean;
  onOpenMenu: () => void;
}

export function GameHud({ snapshot, menuOpen, onOpenMenu }: GameHudProps) {
  const region = snapshot.region;
  const place = region.cityName
    ? `${region.countryName} · ${region.cityName}`
    : region.nearCityName
      ? `${region.countryName} · bei ${region.nearCityName}`
      : region.countryName;

  return (
    <>
      <header
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2.5 sm:p-4"
        style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}
      >
        <div
          data-testid="europa-topbar"
          className="pointer-events-auto flex min-w-0 items-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#0b1524]/90 px-2 py-1.5 sm:gap-2 sm:px-3"
        >
          <a
            href="/"
            aria-label="Zurück zum Portal"
            data-testid="europa-back-link"
            className="flex shrink-0 items-center gap-1 rounded-lg px-1 py-1 text-[11px] font-bold text-slate-300 transition-colors hover:bg-[#132238] hover:text-white sm:px-1.5 sm:text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Portal</span>
          </a>
          <span className="h-5 w-px shrink-0 bg-sky-400/20" aria-hidden="true" />
          <span className="flex min-w-0 shrink-0 items-center gap-1.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-amber-200/60 bg-gradient-to-br from-amber-300 to-yellow-500 text-[#08101c]">
              <Crown className="h-3.5 w-3.5" />
            </span>
            <span className="font-display truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
              Europa-Krone
            </span>
            <span
              data-testid="europa-version"
              className="shrink-0 rounded border border-sky-300/40 bg-sky-400/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-sky-200"
            >
              {snapshot.version}
            </span>
          </span>
        </div>

        {!menuOpen && (
          <button
            type="button"
            onClick={onOpenMenu}
            data-testid="europa-menu-btn"
            aria-label="Menü öffnen"
            className="pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#0b1524]/90 px-2.5 py-2 text-[11px] font-bold text-slate-200 transition-colors hover:text-white sm:px-3 sm:text-xs"
          >
            <Menu className="h-4 w-4" />
            <span className="hidden sm:inline">Menü</span>
          </button>
        )}
      </header>

      <div className="pointer-events-none absolute left-1/2 top-[3.9rem] z-10 w-max max-w-[calc(100%-1.25rem)] -translate-x-1/2 sm:top-[4.4rem]">
        <p
          data-testid="europa-ort"
          className="truncate rounded-full border border-sky-400/25 bg-[#08101c]/80 px-3 py-1 text-center text-[11px] font-bold text-sky-100 sm:text-xs"
        >
          {place}
        </p>
      </div>

      {!menuOpen && (
        <p
          data-testid="europa-hinweis"
          className="pointer-events-none absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-xl border border-sky-400/20 bg-[#08101c]/80 px-3 py-2 text-[11px] font-semibold text-slate-300 md:block"
        >
          WASD oder Pfeiltasten laufen · Maus ziehen dreht die Kamera · Esc öffnet das Menü
        </p>
      )}
    </>
  );
}
