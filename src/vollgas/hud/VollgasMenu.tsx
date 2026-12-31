import { ArrowLeft, Bike, Car, ClipboardList, CloudRain, Maximize, Minimize, Moon, Play, RotateCcw, Star, Sunset, Sun } from 'lucide-react';
import { VOLLGAS_TITLE, VOLLGAS_VERSION } from '../shared/constants.ts';
import { formatMoney } from '../sim/missions.ts';
import { VEHICLES, formatTopSpeed, getVehicle, type MoodId, type VehicleId } from '../sim/vehicles.ts';
import { statsFor, tuningFor, type TuningStore } from '../sim/tuning.ts';

export type VollgasMenuMode = 'start' | 'pause';

interface VollgasMenuProps {
  mode: VollgasMenuMode;
  vehicleId: VehicleId;
  mood: MoodId;
  dynamic: boolean;
  touch: boolean;
  tiltOn: boolean;
  tiltPossible: boolean;
  fullscreen: boolean;
  fullscreenSupported: boolean;
  onSelectVehicle: (id: VehicleId) => void;
  onSelectMood: (mood: MoodId) => void;
  onToggleDynamic: () => void;
  onToggleTilt: () => void;
  onToggleFullscreen: () => void;
  onStart: () => void;
  onReset: () => void;
  money: number;
  stars: number;
  onOpenMissions: () => void;
  /** Fahrzeuge im Besitz (Startfahrzeug plus gekaufte). */
  owned: VehicleId[];
  /** Tuning-Stände aller Autos. */
  tuning: TuningStore;
}

const ACTION_BUTTON =
  'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-extrabold transition-colors';

export function VollgasMenu({
  mode,
  vehicleId,
  mood,
  dynamic,
  touch,
  tiltOn,
  tiltPossible,
  fullscreen,
  fullscreenSupported,
  onSelectVehicle,
  onSelectMood,
  onToggleDynamic,
  onToggleTilt,
  onToggleFullscreen,
  onStart,
  onReset,
  money,
  stars,
  onOpenMissions,
  owned,
  tuning,
}: VollgasMenuProps) {
  const isPause = mode === 'pause';
  const activeVehicle = getVehicle(vehicleId);

  return (
    <div
      data-testid="vollgas-menu"
      data-menu-mode={mode}
      className="absolute inset-0 z-40 flex overflow-y-auto bg-[#05070a]/72 backdrop-blur-md"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <section
        aria-label={`${VOLLGAS_TITLE} Menü`}
        className="m-auto w-full max-w-md rounded-3xl border border-white/12 bg-gradient-to-b from-[#15181e]/96 to-[#080a0d]/97 p-4 shadow-2xl sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-amber-400 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#1a1206]">
            FMPlays · Fahrspiel
          </span>
          <span
            data-testid="vollgas-menu-version"
            className="rounded-md border border-amber-300/50 bg-amber-300/15 px-2 py-1 font-mono text-[10px] font-black text-amber-200"
          >
            {VOLLGAS_VERSION}
          </span>
          <span
            data-testid="vollgas-menu-money"
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-emerald-300/40 bg-emerald-300/10 px-2 py-1 font-mono text-[10px] font-black text-emerald-200"
          >
            {formatMoney(money)} <span className="text-amber-200">·</span>
            <Star className="h-3 w-3 fill-amber-300 text-amber-300" /> {stars}
          </span>
        </div>

        <div className="mt-3 flex items-center gap-3 sm:mt-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-200/60 bg-gradient-to-br from-amber-300 to-orange-500 font-display text-xl font-black italic text-[#1a1206] shadow-lg">
            V
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-extrabold italic leading-none tracking-tight text-white sm:text-4xl">
              {isPause ? 'Pause' : 'VOLLGAS'}
            </h1>
            <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200/85">
              {isPause ? 'Deine Runde wartet' : 'Stadt. Stadtrand. Freie Fahrt.'}
            </p>
          </div>
        </div>

        {/* Garage: nur Fahrzeuge im Besitz */}
        <p className="mt-4 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45">
          <span>Garage</span>
          <span data-testid="vollgas-menu-owned-count" className="font-mono text-white/55">{owned.length}/{VEHICLES.length}</span>
        </p>
        <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
          {owned.map((id) => getVehicle(id)).map((vehicle) => {
            const selected = vehicle.id === vehicleId;
            const Icon = vehicle.kind === 'car' ? Car : Bike;
            const carTuning = tuningFor(tuning, vehicle.id);
            const tuned = statsFor(tuning, vehicle.id).tuned;
            const changed = carTuning.engine + carTuning.tires + carTuning.gearbox + carTuning.brakes > 0;
            return (
              <button
                key={vehicle.id}
                type="button"
                onClick={() => onSelectVehicle(vehicle.id)}
                data-testid={`vollgas-menu-vehicle-${vehicle.id}`}
                aria-pressed={selected}
                className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors sm:flex-col sm:items-start sm:gap-1.5 sm:px-3 sm:py-2.5 ${
                  selected
                    ? 'border-amber-300/70 bg-amber-400/15 text-white'
                    : 'border-white/10 bg-white/[0.03] text-white/80 hover:bg-white/[0.07]'
                }`}
              >
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                    selected ? 'bg-amber-400 text-[#1a1206]' : 'bg-white/10 text-white/75'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-extrabold leading-tight">{vehicle.name}</span>
                  <span className="block truncate text-[10px] font-semibold text-white/55">
                    {vehicle.vehicleClass} · {tuned.ps} PS · {formatTopSpeed(tuned)}
                  </span>
                  <span className="block truncate text-[10px] font-semibold text-white/40">
                    0-100: {statsFor(tuning, vehicle.id).zeroTuned.toFixed(1).replace('.', ',')} s{changed ? ' · Getunt' : ''}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-white/55">{activeVehicle.tagline}</p>
        {owned.length < VEHICLES.length && (
          <p className="mt-1 text-[10px] font-semibold leading-snug text-amber-200/70">
            Weitere Autos kaufst du beim Autohändler Kurvenwerk an der Nordgeraden (Symbol auf der Karte).
          </p>
        )}

        {/* Stimmung und Wetter: Tag, Abend, Nacht, Regen; dazu dynamische Tageszeit */}
        <p className="mt-3 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45">
          <span>Stimmung &amp; Wetter</span>
          {dynamic && <span data-testid="vollgas-menu-dynamic-state" className="font-mono text-amber-200/80">DYNAMISCH</span>}
        </p>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => onSelectMood('day')}
            data-testid="vollgas-menu-mood-day"
            aria-pressed={mood === 'day'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
              mood === 'day'
                ? 'border-amber-300/70 bg-amber-400/15 text-amber-100'
                : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
            }`}
          >
            <Sun className="h-4 w-4" /> Tag
          </button>
          <button
            type="button"
            onClick={() => onSelectMood('evening')}
            data-testid="vollgas-menu-mood-evening"
            aria-pressed={mood === 'evening'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
              mood === 'evening'
                ? 'border-amber-300/70 bg-amber-400/15 text-amber-100'
                : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
            }`}
          >
            <Sunset className="h-4 w-4" /> Abend
          </button>
          <button
            type="button"
            onClick={() => onSelectMood('night')}
            data-testid="vollgas-menu-mood-night"
            aria-pressed={mood === 'night'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
              mood === 'night'
                ? 'border-sky-300/70 bg-sky-400/15 text-sky-100'
                : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
            }`}
          >
            <Moon className="h-4 w-4" /> Nacht
          </button>
          <button
            type="button"
            onClick={() => onSelectMood('rain')}
            data-testid="vollgas-menu-mood-rain"
            aria-pressed={mood === 'rain'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
              mood === 'rain'
                ? 'border-sky-300/70 bg-sky-400/15 text-sky-100'
                : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
            }`}
          >
            <CloudRain className="h-4 w-4" /> Regen
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleDynamic}
          aria-pressed={dynamic}
          data-testid="vollgas-menu-dynamic"
          className={`mt-1.5 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
            dynamic ? 'border-amber-300/70 bg-amber-400/15 text-amber-100' : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
          }`}
        >
          <span>Dynamisch: Tageszeit läuft langsam durch (Tag bis Nacht ca. 6 min)</span>
          <span className="ml-2 shrink-0 font-mono text-[11px]">{dynamic ? 'AN' : 'AUS'}</span>
        </button>

        {touch && tiltPossible && (
          <button
            type="button"
            onClick={onToggleTilt}
            aria-pressed={tiltOn}
            data-testid="vollgas-menu-tilt"
            className={`mt-1.5 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
              tiltOn ? 'border-amber-300/70 bg-amber-400/15 text-amber-100' : 'border-white/10 bg-white/[0.03] text-white/75'
            }`}
          >
            <span>Lenken per Neigung (Handy)</span>
            <span className="font-mono text-[11px]">{tiltOn ? 'AN' : 'AUS'}</span>
          </button>
        )}

        {/* Steuerung */}
        <ul className="mt-3 space-y-1.5 text-[11px] leading-snug text-white/70">
          {touch ? (
            <li className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
              <span className="font-extrabold text-amber-200">Knöpfe:</span> links lenken, rechts Gas,
              Bremse und Handbremse. <span className="font-extrabold text-amber-200">Kamera:</span> Knopf
              oben rechts. <span className="font-extrabold text-amber-200">Neigung:</span> optional im Menü.
            </li>
          ) : (
            <li className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
              <span className="font-extrabold text-amber-200">W</span> Gas ·{' '}
              <span className="font-extrabold text-amber-200">S</span> Bremse / Rückwärts ·{' '}
              <span className="font-extrabold text-amber-200">A / D</span> Lenken ·{' '}
              <span className="font-extrabold text-amber-200">Leertaste</span> Handbremse ·{' '}
              <span className="font-extrabold text-amber-200">C</span> Kamera ·{' '}
              <span className="font-extrabold text-amber-200">R</span> Zurücksetzen ·{' '}
              <span className="font-extrabold text-amber-200">G</span> Garage ·{' '}
              <span className="font-extrabold text-amber-200">Esc</span> Pause
            </li>
          )}
        </ul>

        <p data-testid="vollgas-menu-credits" className="mt-2 text-[10px] leading-snug text-white/45">
          Motorsound und Fahrgeräusche aus kostenlosen CC0-Aufnahmen.{' '}
          <a
            href="/vollgas/audio/credits.md"
            target="_blank"
            rel="noreferrer"
            className="underline decoration-white/30 underline-offset-2 hover:text-white/80"
          >
            Audio-Credits und Lizenzen
          </a>
        </p>

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={onOpenMissions}
            data-testid="vollgas-menu-missions-btn"
            className={`${ACTION_BUTTON} border border-amber-300/50 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25`}
          >
            <ClipboardList className="h-4 w-4" />
            Aufträge · Geld, Bestzeiten, Tages-Auftrag
          </button>
          <button
            type="button"
            onClick={onStart}
            data-testid="vollgas-start-btn"
            autoFocus
            className={`${ACTION_BUTTON} bg-gradient-to-r from-amber-300 to-orange-400 text-[#1a1206] hover:from-amber-200 hover:to-orange-300`}
          >
            <Play className="h-4 w-4" />
            {isPause ? 'Weiterfahren' : 'Losfahren'}
          </button>
          {isPause && (
            <button
              type="button"
              onClick={onReset}
              className={`${ACTION_BUTTON} border border-white/15 bg-white/[0.04] text-xs text-white/85 hover:text-white`}
            >
              <RotateCcw className="h-4 w-4" />
              Auf die Strecke zurücksetzen
            </button>
          )}
          {fullscreenSupported && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className={`${ACTION_BUTTON} border border-white/15 bg-white/[0.04] text-xs text-white/85 hover:text-white`}
            >
              {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              {fullscreen ? 'Vollbild aus' : 'Vollbild an'}
            </button>
          )}
          <a
            href="/"
            className={`${ACTION_BUTTON} border border-white/15 bg-white/[0.04] text-xs text-white/85 hover:text-white`}
          >
            <ArrowLeft className="h-4 w-4" />
            Zurück zum Portal
          </a>
        </div>
      </section>
    </div>
  );
}
