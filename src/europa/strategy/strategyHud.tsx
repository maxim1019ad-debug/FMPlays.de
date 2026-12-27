import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Crown,
  Footprints,
  Minus,
  Plus,
  RotateCcw,
  Shield,
  ShieldOff,
  Swords,
  Target,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { StrategyModule, StrategySnapshot } from './strategyMode.ts';

interface StrategyHudProps {
  strategy: StrategyModule;
  onExitToWalk: () => void;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

const PILL =
  'inline-flex items-center gap-1 rounded-full border bg-[#0b1524]/92 px-2.5 py-1 text-[11px] shadow';

/** Eigenes Overlay für den Strategie-Modus: Ziel, Zeit, Führender, Truppen und Befehle. */
export function StrategyHud({ strategy, onExitToWalk }: StrategyHudProps) {
  const [snap, setSnap] = useState<StrategySnapshot>(() => strategy.getSnapshot());
  const [amount, setAmount] = useState(1);

  useEffect(() => {
    setSnap(strategy.getSnapshot());
    return strategy.subscribe(setSnap);
  }, [strategy]);

  const selected = snap.selected ? snap.countries[snap.selected] ?? null : null;
  const target = snap.target ? snap.countries[snap.target] ?? null : null;
  const info = snap.info ? snap.countries[snap.info] ?? null : null;

  const selectionKey = `${snap.selected ?? ''}|${snap.target ?? ''}`;
  useEffect(() => {
    const source = snap.selected ? snap.countries[snap.selected] : null;
    setAmount(Math.max(1, Math.floor((source?.troops ?? 2) / 2)));
    // Nur beim Wechsel von Quelle/Ziel neu setzen, nicht bei jedem Tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  const maxAmount = Math.max(1, selected?.troops ?? 1);
  const shownAmount = Math.max(1, Math.min(amount, maxAmount));
  const latestEvent = snap.events[snap.events.length - 1]?.text ?? null;
  const messageLine = snap.notice ?? latestEvent;

  const timeLeft = snap.durationSec - snap.elapsedSec;
  const win = snap.status === 'victory';
  const statusTop = 'calc(max(0.5rem, env(safe-area-inset-top)) + 6.4rem)';

  if (!snap.selected && !snap.info && Object.keys(snap.countries).length === 0) {
    return null;
  }

  return (
    <div data-testid="strategy-hud" className="pointer-events-none absolute inset-0 z-20">
      {snap.status === 'running' && (
        <>
          <div
            data-testid="strategy-status"
            className="absolute inset-x-0 flex flex-wrap items-center justify-center gap-1.5 px-2"
            style={{ top: statusTop }}
          >
            <span data-testid="strategy-goal" className={`${PILL} border-amber-300/45 font-extrabold text-amber-100`}>
              <Target className="h-3 w-3 text-amber-300" />
              Ziel {snap.playerCountries}/{snap.goalCountries}
            </span>
            <span
              data-testid="strategy-timer"
              className={`${PILL} border-sky-400/30 font-mono font-extrabold text-sky-100`}
            >
              <Clock className="h-3 w-3 text-sky-300" />
              {formatTime(timeLeft)}
            </span>
            <span
              data-testid="strategy-leader"
              className={`${PILL} max-w-full truncate border-sky-400/30 font-bold text-slate-100`}
            >
              <Crown className="h-3 w-3 shrink-0 text-amber-300" />
              Führt: {snap.leader.isPlayer ? 'Du' : snap.leader.name} ({snap.leader.count})
            </span>
          </div>

          <div
            className="pointer-events-auto absolute top-1/2 flex -translate-y-1/2 flex-col gap-1.5"
            style={{ right: 'max(0.5rem, env(safe-area-inset-right))' }}
          >
            <button
              type="button"
              onClick={() => strategy.zoomBy(0.8)}
              data-testid="strategy-zoom-in"
              aria-label="Hineinzoomen"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/30 bg-[#0b1524]/90 text-sky-100 shadow-lg backdrop-blur-sm transition-colors hover:bg-[#132238]"
            >
              <Plus className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => strategy.zoomBy(1.25)}
              data-testid="strategy-zoom-out"
              aria-label="Herauszoomen"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/30 bg-[#0b1524]/90 text-sky-100 shadow-lg backdrop-blur-sm transition-colors hover:bg-[#132238]"
            >
              <Minus className="h-5 w-5" />
            </button>
          </div>

          <div
            className="absolute inset-x-0 bottom-0 flex justify-center"
            style={{
              paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
              paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
            }}
          >
            <section
              data-testid="strategy-panel"
              className="pointer-events-auto max-h-[58dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-sky-400/25 bg-gradient-to-br from-[#0e2038]/95 via-[#0b1628]/95 to-[#08101c]/95 p-2.5 shadow-xl backdrop-blur-sm"
            >
              {!selected && (
                <div className="space-y-1.5">
                  {info && !info.isPlayer && (
                    <div className="space-y-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-100">
                        <span
                          className="inline-block h-3 w-3 shrink-0 rounded-sm border border-white/30"
                          style={{ backgroundColor: info.ownerColor }}
                        />
                        <span className="truncate">{info.name}</span>
                        <span className="truncate font-semibold text-slate-300">
                          · gehört {info.ownerName} · {info.troops} Truppen
                        </span>
                        {info.bunkerTroops > 0 && (
                          <span className="rounded-full border border-slate-300/50 bg-slate-300/15 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-100">
                            {info.bunkerTroops} im Bunker
                          </span>
                        )}
                      </p>
                      <p
                        data-testid="strategy-info-bunker"
                        className="text-[11px] font-bold text-slate-200"
                      >
                        Bunker: {info.bunkerLevel} · Schutz {info.bunkerProtection} %
                      </p>
                    </div>
                  )}
                  <p className="text-[11px] leading-snug text-slate-300">
                    Tippe ein eigenes Land <span className="font-extrabold text-amber-300">(gold)</span> an,
                    dann ein Nachbarland zum Schicken oder Angreifen.
                  </p>
                </div>
              )}

              {selected && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-sm border border-white/40"
                      style={{ backgroundColor: selected.ownerColor }}
                    />
                    <p className="min-w-0 flex-1 truncate text-sm font-extrabold text-white">
                      {selected.name}
                      <span className="ml-1.5 text-[11px] font-bold text-amber-200">
                        {selected.troops} Truppen
                      </span>
                      <span
                        data-testid="strategy-selected-bunker-troops"
                        className="ml-1.5 inline-flex items-center rounded-full border border-slate-300/50 bg-slate-300/15 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-100"
                      >
                        Bunker {selected.bunkerTroops}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => strategy.clearSelection()}
                      data-testid="strategy-clear-btn"
                      aria-label="Auswahl aufheben"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-[#08101c] text-slate-200 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {!target && (
                    <>
                      <p
                        data-testid="strategy-selected-bunker"
                        className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-slate-200"
                      >
                        <Shield className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                        Bunker: {selected.bunkerLevel} · Schutz {selected.bunkerProtection} %
                        {selected.bunkerTroops > 0 && (
                          <span className="rounded-full border border-slate-300/50 bg-slate-300/15 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-100">
                            {selected.bunkerTroops} Truppen im Bunker
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] leading-snug text-slate-300">
                        Tippe ein Nachbarland an, um Truppen zu schicken oder anzugreifen.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => strategy.storeInBunker()}
                          disabled={selected.troops < 1}
                          data-testid="strategy-bunker-in-btn"
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300/50 bg-gradient-to-r from-slate-300 to-slate-400 px-2 text-xs font-extrabold text-[#08101c] transition-colors hover:from-slate-200 hover:to-slate-300 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Shield className="h-4 w-4 shrink-0" />
                          In Bunker
                        </button>
                        <button
                          type="button"
                          onClick={() => strategy.takeFromBunker()}
                          disabled={selected.bunkerTroops < 1}
                          data-testid="strategy-bunker-out-btn"
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#08101c] px-2 text-xs font-extrabold text-sky-100 transition-colors hover:bg-[#132238] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ShieldOff className="h-4 w-4 shrink-0" />
                          Aus Bunker
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => strategy.gather()}
                        disabled={!snap.canGather}
                        data-testid="strategy-gather-btn"
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-sky-400/30 bg-[#08101c] px-3 text-xs font-extrabold text-sky-100 transition-colors hover:bg-[#132238] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Users className="h-4 w-4" />
                        Truppen hier sammeln
                      </button>
                    </>
                  )}

                  {target && (
                    <>
                      <p className="flex flex-wrap items-center gap-1 text-xs font-bold text-slate-100">
                        <span className="truncate text-sky-200">{selected.name}</span>
                        <span className="font-mono text-slate-300">({selected.troops})</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate text-amber-100">{target.name}</span>
                        <span className="font-mono text-slate-300">({target.troops})</span>
                        <span className="rounded-full border border-sky-400/25 bg-[#08101c] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-300">
                          {target.isPlayer ? 'eigenes Land' : `gehört ${target.ownerName}`}
                        </span>
                      </p>
                      <p
                        data-testid="strategy-target-bunker"
                        className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-slate-200"
                      >
                        <Shield className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                        Bunker: {target.bunkerLevel} · Schutz {target.bunkerProtection} %
                        {target.bunkerTroops > 0 && (
                          <span className="rounded-full border border-slate-300/50 bg-slate-300/15 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-100">
                            {target.bunkerTroops} Truppen im Bunker
                          </span>
                        )}
                      </p>
                      <div className="flex items-center gap-2">
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setAmount(Math.max(1, shownAmount - 1))}
                            data-testid="strategy-amount-minus"
                            aria-label="Weniger Truppen"
                            className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/25 bg-[#08101c] text-slate-100 hover:text-white"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span
                            data-testid="strategy-amount"
                            className="min-w-[2.25rem] text-center font-mono text-base font-extrabold text-white"
                          >
                            {shownAmount}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAmount(Math.min(maxAmount, shownAmount + 1))}
                            data-testid="strategy-amount-plus"
                            aria-label="Mehr Truppen"
                            className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/25 bg-[#08101c] text-slate-100 hover:text-white"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => strategy.send(shownAmount)}
                          data-testid="strategy-send-btn"
                          className={`inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-extrabold transition-colors ${
                            target.isPlayer
                              ? 'bg-gradient-to-r from-sky-400 to-cyan-300 text-[#08101c] hover:from-sky-300 hover:to-cyan-200'
                              : 'bg-gradient-to-r from-amber-300 to-yellow-400 text-[#08101c] hover:from-amber-200 hover:to-yellow-300'
                          }`}
                        >
                          {target.isPlayer ? (
                            <ArrowRight className="h-4 w-4 shrink-0" />
                          ) : (
                            <Swords className="h-4 w-4 shrink-0" />
                          )}
                          <span className="truncate">{target.isPlayer ? 'Verschieben' : 'Angreifen'}</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {messageLine && (
                <p
                  data-testid="strategy-message"
                  className={`mt-2 truncate rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    snap.notice
                      ? 'border-rose-400/30 bg-rose-400/10 text-rose-100'
                      : 'border-sky-400/20 bg-[#08101c]/70 text-sky-100'
                  }`}
                >
                  {messageLine}
                </p>
              )}
            </section>
          </div>
        </>
      )}

      {snap.status !== 'running' && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#08101c]/75 p-3 backdrop-blur-sm">
          <section
            data-testid="strategy-result"
            data-result={snap.status}
            className="w-full max-w-sm rounded-2xl border border-sky-400/30 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-4 text-center shadow-2xl sm:p-6"
          >
            <span
              className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl border shadow-lg ${
                win
                  ? 'border-amber-200/60 bg-gradient-to-br from-amber-300 to-yellow-500 text-[#08101c]'
                  : 'border-rose-300/40 bg-gradient-to-br from-rose-400 to-rose-600 text-white'
              }`}
            >
              {win ? <Trophy className="h-6 w-6" /> : <Shield className="h-6 w-6" />}
            </span>
            <h2 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {win ? 'Sieg!' : 'Niederlage'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
              {win
                ? `Du hältst ${snap.playerCountries} Länder und hast das Ziel erreicht.`
                : snap.playerCountries === 0
                  ? 'Du hast kein Land mehr. Die KI-Länder haben dich überrannt.'
                  : `Die Zeit ist um. Du hältst ${snap.playerCountries} von ${snap.goalCountries} Ländern.`}
            </p>
            <p className="mt-2 rounded-xl border border-sky-400/20 bg-[#08101c] px-3 py-2 text-[11px] font-bold text-sky-100">
              Führt: {snap.leader.isPlayer ? 'Du' : snap.leader.name} ({snap.leader.count} Länder) · Zeit{' '}
              {formatTime(timeLeft)}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => strategy.reset()}
                data-testid="strategy-reset-btn"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-yellow-400 px-4 text-sm font-extrabold text-[#08101c] hover:from-amber-200 hover:to-yellow-300"
              >
                <RotateCcw className="h-4 w-4" />
                Nochmal
              </button>
              <button
                type="button"
                onClick={onExitToWalk}
                data-testid="strategy-exit-btn"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-sky-400/25 bg-[#08101c] px-4 text-xs font-extrabold text-slate-200 hover:text-white"
              >
                <Footprints className="h-4 w-4" />
                Zum Laufen
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
