import { Gauge, Paintbrush, Wrench, X } from 'lucide-react';
import { formatMoney } from '../sim/missions.ts';
import {
  PAINT_COST,
  PAINT_PALETTE,
  TUNING_CATEGORIES,
  TUNING_DESC,
  TUNING_LABEL,
  TUNING_MAX_LEVEL,
  paintOption,
  statsFor,
  tuningFor,
  upgradeCost,
  type TuningCategory,
  type TuningStore,
} from '../sim/tuning.ts';
import type { Garage } from '../sim/garage.ts';
import { getVehicle } from '../sim/vehicles.ts';

interface VollgasWerkstattProps {
  garage: Garage;
  tuning: TuningStore;
  money: number;
  notice: string | null;
  onClose: () => void;
  onBuyUpgrade: (category: TuningCategory) => void;
  onBuyPaint: (color: number) => void;
}

function fmtZero(value: number): string {
  return `${value.toFixed(2).replace('.', ',')} s`;
}

function Pips({ level }: { level: number }) {
  return (
    <span data-testid="vollgas-werkstatt-pips" className="inline-flex items-center gap-1">
      {Array.from({ length: TUNING_MAX_LEVEL }, (_, i) => (
        <span
          key={i}
          className={`h-2 w-4 rounded-full ${i < level ? 'bg-amber-300' : 'bg-white/15'}`}
        />
      ))}
    </span>
  );
}

/** Werkstatt im Autohaus: Tuning in Stufen und Lackwahl für das aktive Auto. */
export function VollgasWerkstatt({ garage, tuning, money, notice, onClose, onBuyUpgrade, onBuyPaint }: VollgasWerkstattProps) {
  const activeId = garage.active;
  const base = getVehicle(activeId);
  const car = tuningFor(tuning, activeId);
  const stats = statsFor(tuning, activeId);
  const tuned = stats.tuned;
  const tunedAny = car.engine + car.tires + car.gearbox + car.brakes > 0 || car.paint !== null;
  const currentPaint = paintOption(car.paint);

  return (
    <div
      data-testid="vollgas-werkstatt"
      className="absolute inset-0 z-[46] flex overflow-y-auto bg-[#05070a]/82 backdrop-blur-md"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <section
        aria-label="Werkstatt Kurvenwerk"
        className="m-auto w-full max-w-2xl rounded-3xl border border-white/12 bg-gradient-to-b from-[#15181e]/97 to-[#080a0d]/98 p-4 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200/85">
              <Wrench className="h-4 w-4" /> Werkstatt · Kurvenwerk
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold italic leading-none tracking-tight text-white sm:text-3xl">
              {base.name} tunen
            </h2>
            <p className="mt-1 text-[11px] font-semibold text-white/55">
              {base.vehicleClass} · {tunedAny ? 'Getunt' : 'Serie'} · Tuning gilt nur für dieses Auto
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Werkstatt schließen"
            data-testid="vollgas-werkstatt-close"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/12 bg-white/[0.04] text-white/85 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span
            data-testid="vollgas-werkstatt-money"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-1.5 font-mono text-sm font-black text-amber-200"
          >
            {formatMoney(money)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/55">
            <Gauge className="h-3.5 w-3.5" /> Werte aus der echten Fahrphysik
          </span>
        </div>

        {notice && (
          <p
            data-testid="vollgas-werkstatt-notice"
            role="alert"
            className="mt-3 rounded-xl border border-rose-300/50 bg-rose-400/12 px-3 py-2 text-xs font-extrabold text-rose-100"
          >
            {notice}
          </p>
        )}

        {/* Werte vorher / nachher */}
        <div data-testid="vollgas-werkstatt-stats" className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1.5 text-xs">
            <span className="text-[10px] font-black uppercase tracking-[0.16em] text-white/40">Wert</span>
            <span className="text-right text-[10px] font-black uppercase tracking-[0.16em] text-white/40">Serie</span>
            <span className="text-right text-[10px] font-black uppercase tracking-[0.16em] text-amber-200/80">Jetzt</span>

            <span className="font-bold text-white/70">Leistung</span>
            <span data-testid="vollgas-werkstatt-ps-base" className="text-right font-mono font-bold text-white/55">{base.ps} PS</span>
            <span data-testid="vollgas-werkstatt-ps" className="text-right font-mono font-black text-white">{tuned.ps} PS</span>

            <span className="font-bold text-white/70">0 bis 100 km/h</span>
            <span data-testid="vollgas-werkstatt-accel-base" className="text-right font-mono font-bold text-white/55">{fmtZero(stats.zeroBase)}</span>
            <span data-testid="vollgas-werkstatt-accel" className="text-right font-mono font-black text-white">{fmtZero(stats.zeroTuned)}</span>

            <span className="font-bold text-white/70">Höchstgeschwindigkeit</span>
            <span data-testid="vollgas-werkstatt-speed-base" className="text-right font-mono font-bold text-white/55">{Math.round(base.maxSpeed * 3.6)} km/h</span>
            <span data-testid="vollgas-werkstatt-speed" className="text-right font-mono font-black text-white">{Math.round(tuned.maxSpeed * 3.6)} km/h</span>

            <span className="font-bold text-white/70">Bremsweg aus 100 km/h</span>
            <span className="text-right font-mono font-bold text-white/55">{stats.brakingBase.toFixed(1).replace('.', ',')} m</span>
            <span className="text-right font-mono font-black text-white">{stats.brakingTuned.toFixed(1).replace('.', ',')} m</span>
          </div>
        </div>

        {/* Tuning-Stufen */}
        <div className="mt-3 space-y-2">
          {TUNING_CATEGORIES.map((category: TuningCategory) => {
            const level = car[category];
            const cost = upgradeCost(category, level);
            const maxed = cost === null;
            const affordable = cost !== null && money >= cost;
            return (
              <article
                key={category}
                data-testid={`vollgas-werkstatt-row-${category}`}
                data-level={level}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-extrabold text-white">{TUNING_LABEL[category]}</h3>
                  <Pips level={level} />
                  <span data-testid={`vollgas-werkstatt-level-${category}`} className="font-mono text-[11px] font-bold text-white/55">
                    Stufe {level}/{TUNING_MAX_LEVEL}
                  </span>
                  <span className="ml-auto font-mono text-xs font-black text-amber-200">
                    {maxed ? 'Maximal' : formatMoney(cost)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-white/60">{TUNING_DESC[category]}</p>
                <button
                  type="button"
                  onClick={() => onBuyUpgrade(category)}
                  disabled={maxed}
                  data-testid={`vollgas-werkstatt-${category}-btn`}
                  className={`mt-2 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold ${
                    maxed
                      ? 'cursor-not-allowed border border-white/10 bg-white/[0.04] text-white/35'
                      : affordable
                        ? 'bg-gradient-to-r from-amber-300 to-orange-400 text-[#1a1206] hover:from-amber-200 hover:to-orange-300'
                        : 'border border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/[0.1]'
                  }`}
                >
                  {maxed ? 'Stufe 3 erreicht' : `Stufe ${level + 1} kaufen · ${formatMoney(cost)}`}
                </button>
              </article>
            );
          })}
        </div>

        {/* Lackwahl */}
        <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Paintbrush className="h-4 w-4 text-amber-200" />
            <h3 className="text-sm font-extrabold text-white">Lack</h3>
            <span className="font-mono text-[11px] font-bold text-white/55">
              {currentPaint ? currentPaint.name : 'Serienfarbe'}
            </span>
            <span className="ml-auto font-mono text-xs font-black text-amber-200">{formatMoney(PAINT_COST)} pro Wahl</span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-white/60">Freie Farbwahl aus der Palette. Der Lack bleibt gespeichert und kostet einmal pro Wahl.</p>
          <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
            {PAINT_PALETTE.map((p) => {
              const selected = car.paint === p.color;
              const affordable = money >= PAINT_COST;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onBuyPaint(p.color)}
                  data-testid={`vollgas-werkstatt-paint-${p.id}`}
                  aria-pressed={selected}
                  title={`${p.name} · ${formatMoney(PAINT_COST)}`}
                  className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[9px] font-extrabold ${
                    selected ? 'border-amber-300 bg-amber-400/15 text-amber-100' : affordable ? 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/10' : 'border-white/10 bg-white/[0.02] text-white/40'
                  }`}
                >
                  <span className="h-5 w-9 rounded-md border border-white/20" style={{ backgroundColor: `#${p.color.toString(16).padStart(6, '0')}` }} />
                  <span className="truncate">{selected ? 'Aktiv' : p.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="mt-3 text-[11px] leading-snug text-white/50">
          Geld kommt aus Aufträgen. Tuning wirkt sofort auf Motor, Reifen, Getriebe und Bremsen des aktiven Autos. Bei Regen bleibt der Nässe-Abzug (Grip 0,85) erhalten.
        </p>
      </section>
    </div>
  );
}
