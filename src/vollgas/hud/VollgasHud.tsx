import { Bike, Camera, Car, Menu, Sunset, Sun, Volume2, VolumeX, X } from 'lucide-react';
import type { VollgasSnapshot } from '../game/engine.ts';
import { VEHICLES, formatTopSpeed, type MoodId, type VehicleId } from '../sim/vehicles.ts';

interface VollgasHudProps {
  snapshot: VollgasSnapshot;
  garageOpen: boolean;
  muted: boolean;
  tiltOn: boolean;
  tiltPossible: boolean;
  onOpenMenu: () => void;
  onToggleGarage: () => void;
  onCloseGarage: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onToggleTilt: () => void;
  onSelectVehicle: (id: VehicleId) => void;
  onSelectMood: (mood: MoodId) => void;
}

interface HudButtonProps {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
  testId?: string;
}

function HudButton({ label, onClick, active, children, testId }: HudButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      data-testid={testId}
      className={`pointer-events-auto inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-extrabold backdrop-blur-md transition-colors sm:px-3 ${
        active
          ? 'border-amber-300/70 bg-amber-400/20 text-amber-100'
          : 'border-white/15 bg-black/45 text-white/90 hover:bg-black/65'
      }`}
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

/** Schlichtes HUD: Marke + Version, Tacho, Knöpfe und kleines Garage-Menü. */
export function VollgasHud({
  snapshot,
  garageOpen,
  muted,
  tiltOn,
  tiltPossible,
  onOpenMenu,
  onToggleGarage,
  onCloseGarage,
  onCycleCamera,
  onToggleMute,
  onToggleTilt,
  onSelectVehicle,
  onSelectMood,
}: VollgasHudProps) {
  const moodLabel = snapshot.mood === 'evening' ? 'Abend' : 'Tag';

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* Kopfzeile */}
      <div
        className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3"
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <div className="flex items-center gap-2 rounded-xl border border-white/12 bg-black/50 px-3 py-1.5 backdrop-blur-md">
            <span className="font-display text-[15px] font-extrabold italic leading-none tracking-tight text-white">
              VOLLGAS
            </span>
            <span
              data-testid="vollgas-version"
              className="rounded-md border border-amber-300/50 bg-amber-300/15 px-1.5 py-0.5 font-mono text-[10px] font-black leading-none text-amber-200"
            >
              {snapshot.version}
            </span>
          </div>
          <span className="max-w-[11rem] truncate rounded-md bg-black/35 px-2 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-white/80 backdrop-blur-sm">
            {snapshot.vehicleName} · {moodLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <HudButton label="Garage" onClick={onToggleGarage} active={garageOpen} testId="vollgas-garage-btn">
            <Car className="h-4 w-4" />
          </HudButton>
          <HudButton label={snapshot.cameraLabel} onClick={onCycleCamera} testId="vollgas-camera-btn">
            <Camera className="h-4 w-4" />
          </HudButton>
          <HudButton label={muted ? 'Ton an' : 'Ton aus'} onClick={onToggleMute} testId="vollgas-mute-btn">
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </HudButton>
          <HudButton label="Menü" onClick={onOpenMenu} testId="vollgas-menu-btn">
            <Menu className="h-4 w-4" />
          </HudButton>
        </div>
      </div>

      {/* Tacho: am Handy oben links, am PC unten rechts */}
      <div className="absolute left-3 top-[4.7rem] sm:bottom-5 sm:left-auto sm:right-4 sm:top-auto">
        <div
          data-testid="vollgas-speedo"
          className="min-w-[9.75rem] rounded-2xl border border-white/12 bg-black/50 px-3.5 py-3 shadow-2xl backdrop-blur-md sm:min-w-[14.5rem] sm:px-5 sm:py-4"
        >
          <div className="flex items-end gap-3">
            <div className="flex flex-col items-center gap-1">
              <span
                data-testid="vollgas-gear"
                className="grid h-9 w-9 place-items-center rounded-lg border border-amber-300/60 bg-amber-400/15 font-mono text-lg font-black text-amber-200 sm:h-11 sm:w-11 sm:text-2xl"
              >
                {snapshot.gearLabel}
              </span>
              <span className="text-[8px] font-extrabold uppercase tracking-[0.16em] text-white/45">Gang</span>
            </div>
            <div className="flex flex-1 items-baseline justify-end gap-1.5">
              <span
                data-testid="vollgas-speed"
                className="font-mono text-[40px] font-bold leading-none tracking-tight text-white tabular-nums sm:text-[56px]"
              >
                {String(snapshot.speedKmh).padStart(3, '0')}
              </span>
              <span className="pb-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white/55 sm:pb-1.5 sm:text-xs">
                km/h
              </span>
            </div>
          </div>

          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full transition-[width] duration-100"
              style={{
                width: `${Math.round(snapshot.rpmNorm * 100)}%`,
                background:
                  snapshot.rpmNorm > 0.86
                    ? 'linear-gradient(90deg,#fbbf24,#ef4444)'
                    : 'linear-gradient(90deg,#fbbf24,#fde68a)',
              }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-white/55">
            <span className="truncate">{snapshot.vehicleName}</span>
            <span className="flex items-center gap-1.5">
              {snapshot.surface === 'offroad' && (
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-amber-200">Gelände</span>
              )}
              {snapshot.wheelie && (
                <span className="rounded bg-rose-400/20 px-1.5 py-0.5 text-rose-200">Wheelie</span>
              )}
              <span>{snapshot.cameraLabel}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Kleines Menü zur Fahrzeugwahl */}
      {garageOpen && (
        <div
          data-testid="vollgas-garage"
          className="pointer-events-auto absolute right-3 top-[4.7rem] z-40 w-[min(19rem,calc(100vw-1.5rem))] rounded-2xl border border-white/15 bg-[#0b0d11]/95 p-3 shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-amber-200/90">Garage</p>
            <button
              type="button"
              onClick={onCloseGarage}
              aria-label="Garage schließen"
              className="grid h-8 w-8 place-items-center rounded-lg border border-white/15 text-white/80 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            {VEHICLES.map((vehicle) => {
              const selected = vehicle.id === snapshot.vehicleId;
              const Icon = vehicle.kind === 'car' ? Car : Bike;
              return (
                <button
                  key={vehicle.id}
                  type="button"
                  onClick={() => onSelectVehicle(vehicle.id)}
                  data-testid={`vollgas-garage-${vehicle.id}`}
                  aria-pressed={selected}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                    selected
                      ? 'border-amber-300/70 bg-amber-400/15 text-white'
                      : 'border-white/10 bg-white/[0.03] text-white/85 hover:bg-white/[0.07]'
                  }`}
                >
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${
                      selected ? 'bg-amber-400 text-black' : 'bg-white/10 text-white/80'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-extrabold">{vehicle.name}</span>
                    <span className="block truncate text-[11px] text-white/55">
                      {vehicle.kind === 'car' ? 'Auto' : 'Motorrad'} · {formatTopSpeed(vehicle)}
                    </span>
                  </span>
                  {selected && <span className="text-[10px] font-black uppercase tracking-wider text-amber-200">Aktiv</span>}
                </button>
              );
            })}
          </div>

          <div className="mt-3">
            <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45">Stimmung</p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSelectMood('day')}
                aria-pressed={snapshot.mood === 'day'}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'day'
                    ? 'border-amber-300/70 bg-amber-400/15 text-amber-100'
                    : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
                }`}
              >
                <Sun className="h-4 w-4" /> Tag
              </button>
              <button
                type="button"
                onClick={() => onSelectMood('evening')}
                aria-pressed={snapshot.mood === 'evening'}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'evening'
                    ? 'border-amber-300/70 bg-amber-400/15 text-amber-100'
                    : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
                }`}
              >
                <Sunset className="h-4 w-4" /> Abend
              </button>
            </div>
          </div>

          {tiltPossible && (
            <button
              type="button"
              onClick={onToggleTilt}
              aria-pressed={tiltOn}
              data-testid="vollgas-tilt-btn"
              className={`mt-2.5 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
                tiltOn ? 'border-amber-300/70 bg-amber-400/15 text-amber-100' : 'border-white/10 bg-white/[0.03] text-white/75'
              }`}
            >
              <span>Lenken per Neigung</span>
              <span className="font-mono text-[11px]">{tiltOn ? 'AN' : 'AUS'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
