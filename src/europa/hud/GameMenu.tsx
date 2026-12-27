import { ArrowLeft, Crown, Gamepad2, Maximize, Minimize, Play, Users } from 'lucide-react';
import { EUROPA_TITLE, EUROPA_VERSION } from '../shared/constants.ts';
import { PORTAL_VERSION } from '../../utils/portalLogic.ts';

export type GameMenuMode = 'start' | 'pause';

interface GameMenuProps {
  mode: GameMenuMode;
  touch: boolean;
  fullscreen: boolean;
  fullscreenSupported: boolean;
  onToggleFullscreen: () => void;
  onStart: () => void;
  onOpenMultiplayer: () => void;
}

const ACTION_BUTTON =
  'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold transition-colors';

export function GameMenu({
  mode,
  touch,
  fullscreen,
  fullscreenSupported,
  onToggleFullscreen,
  onStart,
  onOpenMultiplayer,
}: GameMenuProps) {
  const isPause = mode === 'pause';

  return (
    <div
      data-testid="europa-menu"
      data-menu-mode={mode}
      className="absolute inset-0 z-30 flex overflow-y-auto bg-[#08101c]/80 backdrop-blur-sm"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <section
        aria-label={`${EUROPA_TITLE} Menü`}
        className="m-auto w-full max-w-md rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-3.5 shadow-xl sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-400 px-2.5 py-1 text-[11px] font-black uppercase text-[#08101c]">
            <Gamepad2 className="h-3.5 w-3.5" />
            FM Plays {PORTAL_VERSION}
          </span>
          <span
            data-testid="europa-menu-version"
            className="rounded-md border border-amber-300/50 bg-amber-300/15 px-2 py-1 font-mono text-[10px] font-black text-amber-200"
          >
            {EUROPA_VERSION}
          </span>
        </div>

        <div className="mt-3 flex items-center gap-3 sm:mt-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-200/60 bg-gradient-to-br from-amber-300 to-yellow-500 text-[#08101c] shadow-lg">
            <Crown className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {isPause ? 'Pause' : EUROPA_TITLE}
            </h1>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300/90">
              {isPause ? 'Dein Spiel wartet' : 'Blockige Karte von Europa'}
            </p>
          </div>
        </div>

        {!isPause && (
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Lauf als dein Avatar über die Karte. Entdecke Länder und Städte wie Hamburg, Kiel und
            Magdeburg.
          </p>
        )}

        <ul className="mt-4 space-y-1.5 text-xs leading-relaxed text-slate-300">
          {touch ? (
            <>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Laufen:</span> Joystick unten links
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Rennen:</span> Knopf Rennen unten rechts
                (an/aus), <span className="font-extrabold text-sky-200">Springen:</span> Knopf Springen
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Kamera:</span> rechte Bildschirmhälfte
                wischen
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Karte:</span> Knopf Karte oben rechts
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
                <span className="font-extrabold text-sky-200">Rennen:</span> Shift halten,{' '}
                <span className="font-extrabold text-sky-200">Springen:</span> Leertaste
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Kamera:</span> rechte Maustaste
                halten und Maus bewegen
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Karte:</span> K oder Knopf Karte oben rechts
              </li>
              <li className="rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2">
                <span className="font-extrabold text-sky-200">Pause:</span> Esc oder Menü-Knopf oben
                rechts
              </li>
            </>
          )}
        </ul>

        <div className="mt-4 flex flex-col gap-2 sm:mt-5">
          <button
            type="button"
            onClick={onStart}
            data-testid="europa-start-btn"
            autoFocus
            className={`${ACTION_BUTTON} bg-gradient-to-r from-amber-300 to-yellow-400 text-[#08101c] hover:from-amber-200 hover:to-yellow-300`}
          >
            <Play className="h-4 w-4" />
            {isPause ? 'Weiter' : 'Loslaufen'}
          </button>
          <button
            type="button"
            onClick={onOpenMultiplayer}
            data-testid="europa-multiplayer-btn"
            className={`${ACTION_BUTTON} border border-sky-400/30 bg-[#08101c] text-xs text-sky-100 hover:text-white`}
          >
            <Users className="h-4 w-4" />
            Mehrspieler (Raum)
          </button>
          {fullscreenSupported && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              data-testid="europa-menu-fullscreen"
              className={`${ACTION_BUTTON} border border-sky-400/25 bg-[#08101c] text-xs text-slate-200 hover:text-white`}
            >
              {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              {fullscreen ? 'Vollbild aus' : 'Vollbild an'}
            </button>
          )}
          <a
            href="/"
            data-testid="europa-portal-btn"
            className={`${ACTION_BUTTON} border border-sky-400/25 bg-[#08101c] text-xs text-slate-200 hover:text-white`}
          >
            <ArrowLeft className="h-4 w-4" />
            Zurück zum Portal
          </a>
        </div>

        {!isPause && (
          <div className="mt-3 space-y-1 rounded-xl border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-center text-[11px] leading-relaxed text-amber-50/90 sm:mt-4 sm:py-2.5">
            <p>
              <span className="font-extrabold text-amber-200">Schon da:</span> Karte von Europa mit
              35 Ländern und Städten, dein Avatar mit Rennen, Springen und Kollision, KI-Figuren, der
              Strategie-Modus mit Truppen, Bunkern und Ziel und Mehrspieler-Räume für bis zu 4 Spieler.
            </p>
            <p>
              <span className="font-extrabold text-amber-200">Mehrspieler:</span> Raum erstellen oder mit
              4-stelligem Code beitreten, mit Name und Avatar-Farbe.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
