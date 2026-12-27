import { ArrowLeft, Crown, Gamepad2, Play } from 'lucide-react';
import { EUROPA_TITLE, EUROPA_VERSION } from '../shared/constants.ts';

interface GameMenuProps {
  touch: boolean;
  onStart: () => void;
}

export function GameMenu({ touch, onStart }: GameMenuProps) {
  return (
    <div
      data-testid="europa-menu"
      className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#08101c]/75 p-3 py-6 backdrop-blur-sm"
    >
      <section
        aria-label="Europa-Krone Menü"
        className="my-auto w-full max-w-md rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 shadow-xl sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-400 px-2.5 py-0.5 text-[11px] font-black uppercase text-[#08101c]">
            <Gamepad2 className="h-3.5 w-3.5" />
            FM Plays
          </span>
          <span
            data-testid="europa-menu-version"
            className="rounded-md border border-cyan-400/40 bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-black text-cyan-200"
          >
            {EUROPA_VERSION}
          </span>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-200/60 bg-gradient-to-br from-amber-300 to-yellow-500 text-[#08101c] shadow-lg">
            <Crown className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {EUROPA_TITLE}
            </h1>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300/90">
              Blockige Karte von Europa
            </p>
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          Lauf als dein Avatar über die Karte. Entdecke Länder und Städte wie Hamburg, Kiel und
          Magdeburg.
        </p>

        <ul className="mt-4 space-y-1.5 text-xs leading-relaxed text-slate-300">
          {touch ? (
            <>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Laufen:</span> Joystick unten links
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Kamera:</span> rechts über die Karte
                ziehen
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Pause:</span> Menü-Knopf oben rechts
              </li>
            </>
          ) : (
            <>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Laufen:</span> WASD oder Pfeiltasten
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Kamera:</span> Maus ziehen (linke
                Taste halten)
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Pause:</span> Esc oder Menü-Knopf oben
                rechts
              </li>
            </>
          )}
        </ul>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onStart}
            data-testid="europa-start-btn"
            autoFocus
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-sm font-extrabold text-[#08101c] transition-colors hover:bg-sky-300"
          >
            <Play className="h-4 w-4" />
            Loslaufen
          </button>
          <a
            href="/"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/25 bg-[#08101c] px-4 py-2.5 text-xs font-bold text-slate-200 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Zurück zum Portal
          </a>
        </div>

        <p className="mt-4 text-center text-[11px] text-slate-400">
          Fast fertig: KI-Länder, Strategie-Modus und Multiplayer kommen in den nächsten Versionen.
        </p>
      </section>
    </div>
  );
}
