import { Gauge, Paintbrush, Wrench, X } from 'lucide-react';
import { formatMoney } from '../sim/missions.ts';
import {
  ENGINE_BONUS,
  PAINT_COST,
  PAINT_PALETTE,
  TUNING_CATEGORIES,
  TUNING_DESC,
  TUNING_EFFECT,
  TUNING_LABEL,
  TUNING_MAX_LEVEL,
  hasAnyTuning,
  paintOption,
  statsFor,
  tuningFor,
  upgradeCost,
  type TuningCategory,
  type TuningStore,
} from '../sim/tuning.ts';
import type { Garage } from '../sim/garage.ts';
import { conditionFor, repairQuote, type DamageStore } from '../sim/damage.ts';
import { getVehicle } from '../sim/vehicles.ts';

interface VollgasWerkstattProps {
  garage: Garage;
  tuning: TuningStore;
  damage: DamageStore;
  money: number;
  notice: string | null;
  onClose: () => void;
  onBuyUpgrade: (category: TuningCategory) => void;
  onBuyPaint: (color: number) => void;
  onRepair: () => void;
}

function fmtZero(value: number): string {
  return `${value.toFixed(2).replace('.', ',')} s`;
}

function fmtOne(value: number): string {
  return value.toFixed(1).replace('.', ',');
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

function effectText(category: TuningCategory, level: number): string {
  if (category === 'engine') {
    const pct = Math.round((ENGINE_BONUS[level] ?? 0) * 100);
    return level > 0 ? `Aktuell +${pct} % Höchsttempo und Beschleunigung` : 'Serie: +0 % – Stufe 1 bringt +8 %';
  }
  if (category === 'tires') {
    return `Aktuell Grip +${Math.round(level * TUNING_EFFECT.tiresMu * 100)} % · Bremskraft +${Math.round(level * TUNING_EFFECT.tiresBrake * 100)} %`;
  }
  return `Aktuell Dämpfung +${Math.round(level * TUNING_EFFECT.suspensionDamping * 100)} % · Anti-Roll +${Math.round(level * TUNING_EFFECT.suspensionAntiRoll * 100)} % · Hochtempo-Stabilität +${Math.round(level * TUNING_EFFECT.suspensionHighSpeed * 100)} %`;
}

/** v1.25/v1.26: Werkstatt am Rolltor – Reparatur, Motor, Reifen, Fahrwerk in Stufen und Lackwahl für das aktive Auto. */
export function VollgasWerkstatt({ garage, tuning, damage, money, notice, onClose, onBuyUpgrade, onBuyPaint, onRepair }: VollgasWerkstattProps) {
  const activeId = garage.active;
  const base = getVehicle(activeId);
  const car = tuningFor(tuning, activeId);
  const stats = statsFor(tuning, activeId);
  const tuned = stats.tuned;
  const tunedAny = hasAnyTuning(car);
  const currentPaint = paintOption(car.paint);
  const paintAffordable = money >= PAINT_COST;
  const condition = conditionFor(damage, activeId);
  const quote = repairQuote(condition);
  const repairAffordable = money >= quote.cost;
  const repairRest = money - quote.cost;
  const conditionColor = condition >= 80 ? '#8fa66c' : condition >= 50 ? '#c6a15b' : '#d46a5a';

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
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/12 bg-white/[0.04] text-white/85 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span
            data-testid="vollgas-werkstatt-money"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-1.5 font-mono text-sm font-black text-amber-200"
          >
            Guthaben: {formatMoney(money)}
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
            <span data-testid="vollgas-werkstatt-braking-base" className="text-right font-mono font-bold text-white/55">{fmtOne(stats.brakingBase)} m</span>
            <span data-testid="vollgas-werkstatt-braking" className="text-right font-mono font-black text-white">{fmtOne(stats.brakingTuned)} m</span>

            <span className="font-bold text-white/70">Seitenneigung bei 80 km/h</span>
            <span data-testid="vollgas-werkstatt-roll-base" className="text-right font-mono font-bold text-white/55">{fmtOne(stats.rollBase)}°</span>
            <span data-testid="vollgas-werkstatt-roll" className="text-right font-mono font-black text-white">{fmtOne(stats.rollTuned)}°</span>

            <span className="font-bold text-white/70">Heckruhe bei 130 km/h</span>
            <span data-testid="vollgas-werkstatt-yaw-base" className="text-right font-mono font-bold text-white/55">{stats.yawBase}°/s</span>
            <span data-testid="vollgas-werkstatt-yaw" className="text-right font-mono font-black text-white">{stats.yawTuned}°/s</span>
          </div>
        </div>

        {/* v1.26: Reparatur nach Schaden */}
        <div data-testid="vollgas-werkstatt-repair" data-condition={condition} className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Gauge className="h-4 w-4 text-amber-200" />
            <h3 className="text-sm font-extrabold text-white">Reparatur</h3>
            <span data-testid="vollgas-werkstatt-condition" className="font-mono text-xs font-black" style={{ color: conditionColor }}>
              Zustand {condition} %
            </span>
            <span className="ml-auto font-mono text-xs font-black text-amber-200">
              {condition >= 100 ? 'Keine Reparatur nötig' : formatMoney(quote.cost)}
            </span>
          </div>
          <div
            data-testid="vollgas-werkstatt-condition-bar"
            data-percent={condition}
            className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"
          >
            <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${Math.max(2, condition)}%`, background: conditionColor }} />
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-white/60">
            {condition >= 100
              ? 'Dein Auto ist in Bestzustand. Nach Unfällen repariert die Werkstatt für 40 € pro fehlendem Prozentpunkt.'
              : `40 € pro fehlendem Prozentpunkt · es fehlen ${quote.missingPercent} %. Danach: 100 %, kein Qualm und wieder volle Leistung.`}
          </p>
          <button
            type="button"
            onClick={onRepair}
            disabled={condition >= 100}
            data-testid="vollgas-werkstatt-repair-btn"
            className={`mt-2 inline-flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
              condition >= 100
                ? 'cursor-not-allowed border border-white/10 bg-white/[0.04] text-white/35'
                : repairAffordable
                  ? 'bg-gradient-to-r from-amber-300 to-orange-400 text-[#1a1206] hover:from-amber-200 hover:to-orange-300'
                  : 'border border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/[0.1]'
            }`}
          >
            <span>{condition >= 100 ? 'Auto ist in Bestzustand' : `Für ${formatMoney(quote.cost)} reparieren`}</span>
            {condition < 100 && (
              <span
                data-testid="vollgas-werkstatt-repair-rest"
                className={`text-[10px] font-bold ${repairAffordable ? 'opacity-80' : 'text-amber-100'}`}
              >
                {repairAffordable
                  ? `Restgeld danach: ${formatMoney(repairRest)}`
                  : `Nicht genug Geld · es fehlen ${formatMoney(-repairRest)}`}
              </span>
            )}
          </button>
        </div>

        {/* Tuning-Stufen */}
        <div className="mt-3 space-y-2">
          {TUNING_CATEGORIES.map((category: TuningCategory) => {
            const level = car[category];
            const cost = upgradeCost(category, level);
            const maxed = cost === null;
            const affordable = cost !== null && money >= cost;
            const rest = cost !== null ? money - cost : 0;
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
                <p data-testid={`vollgas-werkstatt-effect-${category}`} className="mt-0.5 text-[11px] font-semibold leading-snug text-amber-200/85">
                  {effectText(category, level)}
                </p>
                <button
                  type="button"
                  onClick={() => onBuyUpgrade(category)}
                  disabled={maxed}
                  data-testid={`vollgas-werkstatt-${category}-btn`}
                  className={`mt-2 inline-flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1.5 text-xs font-extrabold ${
                    maxed
                      ? 'cursor-not-allowed border border-white/10 bg-white/[0.04] text-white/35'
                      : affordable
                        ? 'bg-gradient-to-r from-amber-300 to-orange-400 text-[#1a1206] hover:from-amber-200 hover:to-orange-300'
                        : 'border border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/[0.1]'
                  }`}
                >
                  <span>{maxed ? 'Stufe 3 erreicht' : `Stufe ${level + 1} kaufen · ${formatMoney(cost)}`}</span>
                  {!maxed && (
                    <span
                      data-testid={`vollgas-werkstatt-rest-${category}`}
                      className={`text-[10px] font-bold ${affordable ? 'opacity-80' : 'text-amber-100'}`}
                    >
                      {affordable ? `Restgeld danach: ${formatMoney(rest)}` : `Nicht genug Geld · es fehlen ${formatMoney(-rest)}`}
                    </span>
                  )}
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
          <p className="mt-1 text-[11px] leading-snug text-white/60">Freie Farbwahl aus 8 Farben. Der Lack ist sofort am Auto sichtbar, bleibt gespeichert und kostet einmal pro Wahl.</p>
          <p data-testid="vollgas-werkstatt-paint-rest" className={`mt-0.5 text-[11px] font-semibold ${paintAffordable ? 'text-amber-200/80' : 'text-amber-100'}`}>
            {paintAffordable ? `Restgeld danach: ${formatMoney(money - PAINT_COST)}` : `Nicht genug Geld · es fehlen ${formatMoney(PAINT_COST - money)}`}
          </p>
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
                  className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[9px] font-extrabold ${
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
          Geld kommt aus Aufträgen. Reparatur (40 € pro fehlendem Prozentpunkt) und Tuning wirken sofort auf das aktive Auto. Bei Regen bleibt der Nässe-Abzug (Grip 0,85) erhalten.
        </p>
      </section>
    </div>
  );
}
