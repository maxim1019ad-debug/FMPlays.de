import { useMemo } from 'react';
import { Bike, Camera, Car, ClipboardList, CloudRain, Flag, Menu, Moon, RotateCcw, Star, Store, Volume2, VolumeX, Wrench, X } from 'lucide-react';
import type { VollgasSnapshot } from '../game/engine.ts';
import type { RaceHud } from '../sim/race.ts';
import { statsFor, tuningFor, type TuningStore } from '../sim/tuning.ts';
import { FREE_RIDE_MIN_COMBO, formatMoney, freeRoamPayout, type MissionHud } from '../sim/missions.ts';
import { MISSION_TYPE_LABEL } from './VollgasMissions.tsx';
import { VollgasMinimap } from './VollgasMinimap.tsx';
import { getVehicle, formatTopSpeed, type MoodId, type VehicleId } from '../sim/vehicles.ts';
import { moodLabel as weatherMoodLabel } from '../sim/weather.ts';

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
  dynamic: boolean;
  onToggleDynamic: () => void;
  money: number;
  stars: number;
  onOpenMissions: () => void;
  onAbortMission: () => void;
  /** Fahrzeuge im Besitz (Garage-Panel zeigt nur diese). */
  owned: VehicleId[];
  /** Tuning-Stände aller Autos für die Anzeige in der Garage. */
  tuning: TuningStore;
  onOpenDealer: () => void;
  onOpenWorkshop: () => void;
  onToggleDealerTarget: () => void;
  onEndTestDrive: () => void;
  /** Rennen: nach dem Ziel neu starten oder verlassen. */
  onRestartRace: () => void;
  onLeaveRace: () => void;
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
      className={`pointer-events-auto inline-flex h-9 items-center justify-center gap-1 rounded-xl border px-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] backdrop-blur-md transition-colors sm:gap-1.5 sm:px-2.5 ${
        active
          ? 'border-amber-300/60 bg-amber-400/20 text-amber-100'
          : 'border-white/10 bg-black/35 text-white/80 hover:border-white/20 hover:bg-black/55 hover:text-white'
      }`}
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function formatHudTime(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s >= 10) return s.toFixed(1).replace('.', ',');
  return s.toFixed(2).replace('.', ',');
}

/** Kompasspfeil zum Ziel: 0 Grad = geradeaus, positiv = links. */
function BearingArrow({ bearing }: { bearing: number }) {
  const deg = (-bearing * 180) / Math.PI;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-8 w-8 shrink-0 text-emerald-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.6)]" style={{ transform: `rotate(${deg.toFixed(1)}deg)` }}>
      <path d="M12 2 L20.5 21 L12 16.8 L3.5 21 Z" fill="currentColor" />
    </svg>
  );
}

function MissionPanel({ hud, onAbort }: { hud: MissionHud; onAbort: () => void }) {
  const isDrift = hud.type === 'drift';
  const isDelivery = hud.type === 'delivery';
  const urgent = hud.timeLeft <= 5 && !isDrift;
  return (
    <div
      data-testid="vollgas-mission-hud"
      className="pointer-events-auto absolute right-3 top-[15.9rem] z-30 w-[min(13.5rem,52vw)] rounded-2xl border border-amber-300/35 bg-black/55 p-2.5 shadow-lg backdrop-blur-md sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-[9px] font-black uppercase leading-tight tracking-[0.14em] text-amber-200/85 sm:text-[10px] sm:tracking-[0.16em]">
            {MISSION_TYPE_LABEL[hud.type]} · {hud.daily ? 'Tages-Auftrag ×2' : 'Auftrag'}
          </p>
          <p className="break-words text-[13px] font-extrabold leading-tight text-white sm:text-sm">{hud.name}</p>
        </div>
        <button
          type="button"
          onClick={onAbort}
          aria-label="Auftrag abbrechen"
          data-testid="vollgas-mission-abort"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/15"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span data-testid="vollgas-mission-timer" className={`font-mono text-2xl font-black leading-none tabular-nums ${urgent ? 'text-rose-300' : 'text-white'}`}>
          {formatHudTime(hud.timeLeft)}
          <span className="ml-1 text-[10px] font-bold text-white/45">s</span>
        </span>
        {isDrift ? (
          <span className="text-right font-mono text-xs leading-tight text-amber-200">
            <span data-testid="vollgas-mission-points" className="block text-lg font-black text-amber-200">{hud.points.toLocaleString('de-DE')}</span>
            Punkte · Combo ×{hud.combo.toFixed(1).replace('.', ',')}
          </span>
        ) : isDelivery ? (
          <span className="text-right font-mono text-xs leading-tight text-white/80">
            <span data-testid="vollgas-mission-cargo" className={`block text-lg font-black ${hud.cargo < 70 ? 'text-rose-300' : 'text-emerald-300'}`}>{Math.round(hud.cargo)} %</span>
            Ladung
          </span>
        ) : (
          <span className="text-right font-mono text-xs leading-tight text-white/80">
            <span data-testid="vollgas-mission-cps" className="block text-lg font-black text-amber-200">
              {Math.min(hud.checkpointIndex + 1, hud.checkpointCount)}/{hud.checkpointCount}
            </span>
            {hud.type === 'duel' ? 'Ringe · Gegner' : 'Ringe'}
          </span>
        )}
      </div>

      {isDrift && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400 transition-[width] duration-150" style={{ width: `${Math.min(100, (hud.points / 4200) * 100)}%` }} />
        </div>
      )}
      {isDelivery && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full transition-[width] duration-150 ${hud.cargo < 70 ? 'bg-rose-400' : hud.cargo < 100 ? 'bg-amber-300' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, hud.cargo)}%` }} />
        </div>
      )}
      {hud.type === 'duel' && (
        <div className="mt-2 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-white/50">
          <span className="text-emerald-300">Du</span>
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-amber-300" style={{ width: `${Math.min(100, Math.max(0, (hud.checkpointIndex / Math.max(1, hud.checkpointCount)) * 100))}%` }} />
          </div>
          <span className="text-rose-300">Gegner {Math.round(hud.opponentProgress * 100)} %</span>
        </div>
      )}

      {hud.targetKind !== 'none' && (
        <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-2 py-1.5">
          <BearingArrow bearing={hud.bearing} />
          <div className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white/50">
            <span data-testid="vollgas-mission-distance" className="block font-mono text-base font-black leading-none text-white">
              {Math.round(hud.distance)} m
            </span>
            {hud.targetKind === 'checkpoint' ? 'nächster Ring' : hud.targetKind === 'destination' ? 'Ziel' : 'Schanze'}
          </div>
        </div>
      )}
    </div>
  );
}

function RacePanel({ race, onAbort }: { race: RaceHud; onAbort: () => void }) {
  const leading = race.gapAhead === null;
  return (
    <div
      data-testid="vollgas-race-hud"
      className="pointer-events-auto absolute right-3 top-[15.9rem] z-30 w-[min(13.5rem,52vw)] rounded-2xl border border-amber-300/45 bg-black/60 p-2.5 shadow-lg backdrop-blur-md sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-[9px] font-black uppercase leading-tight tracking-[0.14em] text-amber-200/90 sm:text-[10px] sm:tracking-[0.16em]">
            <Flag className="mr-1 inline h-3 w-3 -translate-y-px" />
            Rennen · Runde {race.lap}/{race.laps}
          </p>
          <p className="break-words text-[13px] font-extrabold leading-tight text-white sm:text-sm">{race.routeName}</p>
        </div>
        <button
          type="button"
          onClick={onAbort}
          aria-label="Rennen abbrechen"
          data-testid="vollgas-race-abort"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/15"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-2">
        <span data-testid="vollgas-race-place" className="font-mono text-2xl font-black leading-none text-amber-200 sm:text-3xl">
          {race.place}.<span className="ml-1 text-[10px] font-bold text-white/50">von {race.total}</span>
        </span>
        <span className="text-right font-mono text-xs leading-tight text-white/80">
          <span data-testid="vollgas-race-gap" className="block text-base font-black text-white">
            {leading ? 'Führung' : `${Math.round(race.gapAhead ?? 0)} m`}
          </span>
          <span data-testid="vollgas-race-lap" className="block text-[9px] font-bold uppercase tracking-[0.12em] text-white/45">
            {leading ? `Runde ${race.lap}/${race.laps}` : 'zum Gegner vor dir'}
          </span>
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 font-mono text-[11px] text-white/60">
        <span data-testid="vollgas-race-time">{formatHudTime(race.elapsed)} s</span>
        <span className="uppercase tracking-[0.12em] text-white/40">{race.finished ? 'Im Ziel' : 'Zeit'}</span>
      </div>
    </div>
  );
}

function statsVisible(): boolean {
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('stats') === '1';
}

/** Ruhiges, edles HUD: Marke + Version, Tacho, Knöpfe und kleines Garage-Menü. */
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
  dynamic,
  onToggleDynamic,
  money,
  stars,
  onOpenMissions,
  onAbortMission,
  owned,
  tuning,
  onOpenDealer,
  onOpenWorkshop,
  onToggleDealerTarget,
  onEndTestDrive,
  onRestartRace,
  onLeaveRace,
}: VollgasHudProps) {
  const ownedStats = useMemo(
    () =>
      owned.map((id) => {
        const stats = statsFor(tuning, id);
        const car = tuningFor(tuning, id);
        return {
          id,
          vehicle: stats.base,
          car,
          tuned: stats.tuned,
          zero: stats.zeroTuned,
          zeroBase: stats.zeroBase,
          tunedAny: car.engine + car.tires + car.gearbox + car.brakes > 0,
        };
      }),
    [owned, tuning],
  );
  const moodLabel = `${weatherMoodLabel(snapshot.mood)}${snapshot.dynamic ? ' · Dynamisch' : ''}`;
  const showStats = statsVisible();
  const rpm = Math.round(snapshot.rpmNorm * 100);
  const combo = snapshot.freeRideCombo;
  const comboPay = freeRoamPayout(combo);
  const mapTarget = snapshot.dealer.target
    ? { x: 36, z: 188.5 }
    : snapshot.mission
      ? { x: snapshot.mission.targetX, z: snapshot.mission.targetZ }
      : snapshot.missionTarget
        ? { x: 36, z: 188.5 }
        : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* Regen: leichter Schleier und ein paar Tropfen auf der Linse */}
      {snapshot.rain && (
        <div
          data-testid="vollgas-rain-overlay"
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden"
          style={{
            background:
              'radial-gradient(ellipse at 50% 42%, rgba(18,32,48,0) 38%, rgba(10,18,28,0.42) 100%), repeating-linear-gradient(104deg, rgba(190,214,238,0.05) 0px, rgba(190,214,238,0.05) 1px, transparent 2px, transparent 11px)',
          }}
        >
          <span className="absolute left-[14%] top-[22%] h-6 w-4 rounded-[50%] bg-sky-100/20 blur-[1px]" />
          <span className="absolute left-[72%] top-[16%] h-8 w-5 rounded-[50%] bg-sky-100/15 blur-[1px]" />
          <span className="absolute left-[84%] top-[58%] h-5 w-3 rounded-[50%] bg-sky-100/20 blur-[1px]" />
          <span className="absolute left-[28%] top-[68%] h-7 w-4 rounded-[50%] bg-sky-100/10 blur-[2px]" />
        </div>
      )}
      {/* Blitz: kurzes Aufhellen der ganzen Szene */}
      {snapshot.flash > 0.01 && (
        <div
          data-testid="vollgas-lightning"
          aria-hidden="true"
          className="absolute inset-0 bg-white"
          style={{ opacity: Math.min(0.55, snapshot.flash * 0.55) }}
        />
      )}
      {/* Kopfzeile */}
      <div
        className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3"
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex min-w-0 flex-col items-start gap-1">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/35 py-1 pl-3 pr-1.5 backdrop-blur-md">
            <span className="font-display text-[13px] font-extrabold italic leading-none tracking-[0.06em] text-white">
              VOLLGAS
            </span>
            <span
              data-testid="vollgas-version"
              className="rounded-full bg-amber-300/90 px-2 py-0.5 font-mono text-[10px] font-black leading-none text-[#1a1206]"
            >
              {snapshot.version}
            </span>
          </div>
          <span className="max-w-[9.25rem] truncate pl-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55 sm:max-w-none">
            {snapshot.vehicleName} · {moodLabel}
          </span>
          <div className="flex items-center gap-1.5 pl-1">
            <span
              data-testid="vollgas-money"
              className="rounded-full border border-amber-300/35 bg-black/40 px-2.5 py-1 font-mono text-[11px] font-black leading-none text-amber-200 backdrop-blur-md"
            >
              {formatMoney(money)}
            </span>
            <span
              data-testid="vollgas-stars"
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/40 px-2 py-1 font-mono text-[11px] font-black leading-none text-white backdrop-blur-md"
            >
              <Star className="h-3 w-3 fill-amber-300 text-amber-300" /> {stars}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <HudButton label="Aufträge" onClick={onOpenMissions} testId="vollgas-missions-btn">
            <ClipboardList className="h-4 w-4" />
          </HudButton>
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

      {/* Laufender Auftrag */}
      {snapshot.mission && <MissionPanel hud={snapshot.mission} onAbort={onAbortMission} />}

      {/* Rennen v1.4: Runde, Platzierung, Abstand */}
      {snapshot.race && <RacePanel race={snapshot.race} onAbort={onAbortMission} />}

      {/* Countdown 3-2-1-Start */}
      {snapshot.race && snapshot.race.phase === 'countdown' && (
        <div data-testid="vollgas-race-countdown" className="pointer-events-none absolute inset-0 z-30 grid place-items-center">
          <div className="flex flex-col items-center gap-2 rounded-3xl border border-amber-300/40 bg-black/50 px-10 py-6 text-center shadow-2xl backdrop-blur-md">
            <span className="font-mono text-7xl font-black leading-none text-amber-200 drop-shadow-[0_0_24px_rgba(251,191,36,0.55)] sm:text-8xl">
              {Math.max(1, Math.ceil(snapshot.race.countdown))}
            </span>
            <span className="text-[11px] font-black uppercase tracking-[0.28em] text-white/70">Bereit machen</span>
          </div>
        </div>
      )}
      {snapshot.race && snapshot.race.phase === 'running' && snapshot.race.go > 0 && (
        <div data-testid="vollgas-race-go" className="pointer-events-none absolute inset-0 z-30 grid place-items-center">
          <span className="rounded-2xl border border-emerald-300/50 bg-black/45 px-8 py-4 font-display text-5xl font-extrabold italic text-emerald-300 shadow-2xl backdrop-blur-md sm:text-6xl">
            Start!
          </span>
        </div>
      )}

      {/* Zielauswertung mit Platz, Preisgeld und Neustart */}
      {snapshot.race && snapshot.race.phase === 'finished' && snapshot.raceResult && (
        <div data-testid="vollgas-race-result" className="pointer-events-auto absolute inset-0 z-[44] grid place-items-center bg-black/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-3xl border border-amber-300/45 bg-gradient-to-b from-[#171a21]/97 to-[#080a0d]/98 p-5 text-center shadow-2xl">
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-200/85">Ziel · {snapshot.race.routeName}</p>
            <h2 data-testid="vollgas-race-result-place" className="mt-1 font-display text-5xl font-extrabold italic leading-none text-white">
              {snapshot.raceResult.place}. <span className="text-2xl not-italic text-white/55">Platz</span>
            </h2>
            <p className="mt-1 text-xs font-semibold text-white/55">von {snapshot.raceResult.total} Fahrern</p>
            <div className="mt-3 flex items-center justify-center gap-2">
              {[1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={`grid h-8 w-8 place-items-center rounded-lg font-mono text-xs font-black ${
                    i === snapshot.raceResult!.place ? 'bg-amber-300 text-[#1a1206]' : 'border border-white/10 bg-white/[0.04] text-white/45'
                  }`}
                >
                  {i}
                </span>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-left">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/45">Zeit</p>
                <p data-testid="vollgas-race-result-time" className="font-mono text-lg font-black text-white">
                  {formatHudTime(snapshot.raceResult.timeUsed)} s
                </p>
              </div>
              <div className="rounded-xl border border-amber-300/35 bg-amber-300/10 px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-amber-200/70">Preisgeld</p>
                <p data-testid="vollgas-race-result-prize" className="font-mono text-lg font-black text-amber-200">
                  +{formatMoney(snapshot.raceResult.prize)}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={onRestartRace}
                data-testid="vollgas-race-restart"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 text-sm font-extrabold text-[#1a1206] hover:from-amber-200 hover:to-orange-300"
              >
                <RotateCcw className="h-4 w-4" /> Nochmal fahren <span className="rounded-md border border-black/15 bg-black/10 px-1.5 py-0.5 font-mono text-[10px]">R</span>
              </button>
              <button
                type="button"
                onClick={onLeaveRace}
                data-testid="vollgas-race-leave"
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] px-4 text-xs font-extrabold text-white/85 hover:bg-white/10"
              >
                Fertig · zurück zur freien Fahrt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Probefahrt beim Händler */}
      {!snapshot.mission && snapshot.testDrive && (
        <div
          data-testid="vollgas-testdrive"
          className="pointer-events-auto absolute right-3 top-[15.9rem] z-30 w-[min(13.5rem,52vw)] rounded-2xl border border-sky-300/50 bg-black/55 p-2.5 shadow-lg backdrop-blur-md sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-black uppercase tracking-[0.16em] text-sky-200/90">Probefahrt · kostenlos</p>
              <p className="truncate text-sm font-extrabold leading-tight text-white">{snapshot.vehicleName}</p>
            </div>
            <button
              type="button"
              onClick={onEndTestDrive}
              data-testid="vollgas-testdrive-end"
              className="shrink-0 rounded-lg border border-sky-300/50 bg-sky-400/15 px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-sky-100 hover:bg-sky-400/30"
            >
              Beenden
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span data-testid="vollgas-testdrive-time" className="font-mono text-2xl font-black leading-none text-white">
              {Math.max(0, snapshot.testDrive.timeLeft).toFixed(1).replace('.', ',')}
              <span className="ml-1 text-[10px] font-bold text-white/45">s</span>
            </span>
            <span className="text-right text-[10px] font-semibold leading-tight text-white/55">
              Läuft ab oder endet,<br />wenn du zum Hof fährst
            </span>
          </div>
        </div>
      )}

      {/* Händler als Ziel: Pfeil und Entfernung */}
      {!snapshot.mission && !snapshot.testDrive && snapshot.dealer.target && (
        <div
          data-testid="vollgas-dealer-panel"
          className="pointer-events-auto absolute right-3 top-[15.9rem] z-30 w-[min(13.5rem,52vw)] rounded-2xl border border-amber-300/45 bg-black/55 p-2.5 shadow-lg backdrop-blur-md sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate text-[10px] font-black uppercase tracking-[0.16em] text-amber-200/90">
                <Store className="h-3.5 w-3.5" /> Ziel · Autohaus
              </p>
              <p className="truncate text-sm font-extrabold leading-tight text-white">Kurvenwerk</p>
            </div>
            <button
              type="button"
              onClick={onToggleDealerTarget}
              aria-label="Ziel Autohaus aufheben"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/15"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-2 py-1.5">
            <BearingArrow bearing={snapshot.dealer.bearing} />
            <div className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white/50">
              <span data-testid="vollgas-dealer-distance" className="block font-mono text-base font-black leading-none text-white">
                {Math.round(snapshot.dealer.distance)} m
              </span>
              {snapshot.dealer.near ? 'Auf dem Hof: E drückt die Tür auf' : 'Fahr zum Pfeil auf dem Hof'}
            </div>
          </div>
        </div>
      )}

      {/* In Händlernähe: Knopf für Maus und Touch */}
      {!snapshot.mission && snapshot.dealer.near && !snapshot.testDrive && (
        <button
          type="button"
          onClick={onOpenDealer}
          data-testid="vollgas-dealer-open-btn"
          className="pointer-events-auto absolute bottom-[7.2rem] left-1/2 z-30 inline-flex min-h-[44px] -translate-x-1/2 items-center gap-2 rounded-2xl border border-amber-300/60 bg-black/70 px-4 text-xs font-extrabold text-amber-100 shadow-xl backdrop-blur-md hover:bg-black/85 sm:bottom-8"
        >
          <Store className="h-4 w-4 text-amber-300" /> Autohaus öffnen
          <span className="rounded-md border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">E</span>
        </button>
      )}

      {/* Karte mit Händler-Symbol */}
      <div className="absolute bottom-[9.5rem] left-3 z-20 sm:bottom-12">
        <VollgasMinimap
          x={snapshot.playerX}
          z={snapshot.playerZ}
          yaw={snapshot.playerYaw}
          dealerTarget={snapshot.dealer.target}
          target={mapTarget}
          onToggleDealerTarget={onToggleDealerTarget}
        />
      </div>

      {/* Anvisierter Startpunkt: Pfeil und Entfernung zum Hinfahren */}
      {!snapshot.mission && !snapshot.testDrive && !snapshot.dealer.target && snapshot.missionTarget && (
        <div
          data-testid="vollgas-mission-target"
          className="pointer-events-auto absolute right-3 top-[15.9rem] z-30 w-[min(13.5rem,52vw)] rounded-2xl border border-emerald-300/40 bg-black/55 p-2.5 shadow-lg backdrop-blur-md sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-black uppercase tracking-[0.16em] text-emerald-200/90">
                Start anvisiert · {MISSION_TYPE_LABEL[snapshot.missionTarget.type]}
                {snapshot.missionTarget.daily ? ' · Tages-Auftrag ×2' : ''}
              </p>
              <p className="truncate text-sm font-extrabold leading-tight text-white">{snapshot.missionTarget.name}</p>
            </div>
            <button
              type="button"
              onClick={onOpenMissions}
              className="shrink-0 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white/80 hover:bg-white/15"
            >
              Liste
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-2 py-1.5">
            <BearingArrow bearing={snapshot.missionTarget.bearing} />
            <div className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white/50">
              <span data-testid="vollgas-mission-target-distance" className="block font-mono text-base font-black leading-none text-white">
                {Math.round(snapshot.missionTarget.distance)} m
              </span>
              Fahr zum Pfeil, dann startet der Auftrag
            </div>
            <button
              type="button"
              onClick={onAbortMission}
              aria-label="Startpunkt aufheben"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/15"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Freie Fahrt: Combo-Zähler */}
      {!snapshot.mission && combo >= 5 && (
        <div
          data-testid="vollgas-combo"
          className="absolute bottom-[13.5rem] right-4 z-20 flex w-[10.5rem] flex-col gap-1 rounded-2xl border border-white/10 bg-black/45 px-3 py-2 backdrop-blur-md sm:w-[15.5rem]"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[9px] font-black uppercase tracking-[0.18em] text-white/50">Freie Fahrt · Combo</span>
            <span data-testid="vollgas-combo-value" className="font-mono text-lg font-black leading-none text-white">{Math.round(combo)}</span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-300" style={{ width: `${Math.min(100, (combo / 600) * 100)}%` }} />
          </div>
          <span className="text-[10px] font-semibold text-white/55">
            {comboPay > 0 ? `Jetzt einzulösen: +${comboPay} €` : `Ab ${FREE_RIDE_MIN_COMBO} Combo gibt es Geld`}
          </span>
        </div>
      )}

      {/* Tacho: am Handy oben links, am PC unten rechts */}
      <div className="absolute left-3 top-[5.75rem] sm:bottom-5 sm:left-auto sm:right-4 sm:top-auto">
        <div
          data-testid="vollgas-speedo"
          className="relative min-w-[10.5rem] overflow-hidden rounded-[24px] border border-white/10 bg-gradient-to-br from-white/[0.09] via-black/45 to-black/65 px-4 pb-3 pt-4 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:min-w-[15.5rem] sm:px-5 sm:pb-4 sm:pt-5"
        >
          <span className="absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/70 to-transparent" />
          <div className="flex items-end gap-3.5">
            <div className="flex flex-col items-center gap-1">
              <span
                data-testid="vollgas-gear"
                className="grid h-8 w-8 place-items-center rounded-lg border border-white/15 bg-white/[0.06] font-mono text-base font-bold text-amber-200 sm:h-10 sm:w-10 sm:text-xl"
              >
                {snapshot.gearLabel}
              </span>
              <span className="text-[7px] font-bold uppercase tracking-[0.22em] text-white/40">Gang</span>
            </div>
            <div className="flex flex-1 items-baseline justify-end gap-1.5">
              <span
                data-testid="vollgas-speed"
                className="font-mono text-[38px] font-semibold leading-none tracking-tight text-white tabular-nums sm:text-[54px]"
              >
                {String(snapshot.speedKmh).padStart(3, '0')}
              </span>
              <span className="pb-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45 sm:pb-1.5 sm:text-[11px]">
                km/h
              </span>
            </div>
          </div>

          <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full transition-[width] duration-150"
              style={{
                width: `${rpm}%`,
                background: snapshot.rpmNorm > 0.86 ? 'linear-gradient(90deg,#fbbf24,#f87171)' : 'linear-gradient(90deg,#b45309,#fcd34d)',
              }}
            />
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/45">
            <span className="truncate text-white/60">{snapshot.vehicleName}</span>
            <span className="flex items-center gap-1.5">
              {snapshot.surface === 'offroad' && <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-amber-200">Gelände</span>}
              {snapshot.wheelie && <span className="rounded bg-rose-400/20 px-1.5 py-0.5 text-rose-200">Wheelie</span>}
              <span>{snapshot.cameraLabel}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Entwicklungsdaten: Draw-Calls, Dreiecke, Bildrate */}
      {showStats && (
        <div
          data-testid="vollgas-devstats"
          className="absolute left-3 top-[13.7rem] rounded-lg border border-white/10 bg-black/55 px-2.5 py-1.5 font-mono text-[10px] leading-tight text-white/70 backdrop-blur-sm sm:bottom-2 sm:top-auto"
        >
          <span data-testid="vollgas-devstats-calls">{snapshot.drawCalls}</span> calls ·{' '}
          <span data-testid="vollgas-devstats-tris">{Math.round(snapshot.triangles / 1000)}k</span> tris ·{' '}
          <span data-testid="vollgas-devstats-fps">{snapshot.fps}</span> fps · DPR {snapshot.pixelRatio}
        </div>
      )}

      {/* Kleines Menü zur Fahrzeugwahl */}
      {garageOpen && (
        <div
          data-testid="vollgas-garage"
          className="pointer-events-auto absolute right-3 top-[5.75rem] z-40 w-[min(19rem,calc(100vw-1.5rem))] rounded-2xl border border-white/10 bg-[#0a0c10]/95 p-3 shadow-2xl backdrop-blur-xl sm:top-[4.2rem]"
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200/85">Garage</p>
            <button
              type="button"
              onClick={onCloseGarage}
              aria-label="Garage schließen"
              className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/75 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            {ownedStats.map(({ vehicle, tuned, zero, zeroBase, tunedAny, car }) => {
              const selected = vehicle.id === snapshot.vehicleId;
              const Icon = vehicle.kind === 'car' ? Car : Bike;
              const paint = car.paint;
              return (
                <button
                  key={vehicle.id}
                  type="button"
                  onClick={() => onSelectVehicle(vehicle.id)}
                  data-testid={`vollgas-garage-${vehicle.id}`}
                  aria-pressed={selected}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                    selected ? 'border-amber-300/60 bg-amber-400/15 text-white' : 'border-white/10 bg-white/[0.03] text-white/85 hover:bg-white/[0.07]'
                  }`}
                >
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${selected ? 'bg-amber-300 text-black' : 'bg-white/10 text-white/80'}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-extrabold">
                      {vehicle.name}
                      {paint !== null && (
                        <span
                          aria-hidden="true"
                          className="ml-1.5 inline-block h-2.5 w-2.5 rounded-full border border-white/30 align-middle"
                          style={{ backgroundColor: `#${paint.toString(16).padStart(6, '0')}` }}
                        />
                      )}
                    </span>
                    <span data-testid={`vollgas-garage-stats-${vehicle.id}`} className="block truncate text-[11px] text-white/60">
                      {tuned.ps} PS · {zero.toFixed(1).replace('.', ',')} s · {formatTopSpeed(tuned)}
                    </span>
                    {tunedAny && (
                      <span className="block truncate text-[10px] text-amber-200/70">
                        Serie: {vehicle.ps} PS · {zeroBase.toFixed(1).replace('.', ',')} s · {formatTopSpeed(vehicle)}
                      </span>
                    )}
                  </span>
                  {selected && <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-amber-200">Aktiv</span>}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              onCloseGarage();
              onOpenWorkshop();
            }}
            data-testid="vollgas-garage-workshop-btn"
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300/45 bg-amber-300/10 px-3 py-2 text-[11px] font-extrabold text-amber-100 hover:bg-amber-300/20"
          >
            <Wrench className="h-3.5 w-3.5" /> Werkstatt: {ownedStats.find((o) => o.id === snapshot.vehicleId)?.vehicle.name ?? ''} tunen
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseGarage();
              onToggleDealerTarget();
            }}
            data-testid="vollgas-garage-dealer-link"
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/10 px-3 py-2 text-[11px] font-extrabold text-amber-100 hover:bg-amber-400/20"
          >
            <Store className="h-3.5 w-3.5" /> Mehr Autos beim Autohaus Kurvenwerk
          </button>

          <div className="mt-3">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Stimmung</p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSelectMood('evening')}
                aria-pressed={snapshot.mood === 'evening'}
                data-testid="vollgas-garage-mood-evening"
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'evening' ? 'border-amber-300/60 bg-amber-400/15 text-amber-100' : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
                }`}
              >
                Abend
              </button>
              <button
                type="button"
                onClick={() => onSelectMood('day')}
                aria-pressed={snapshot.mood === 'day'}
                data-testid="vollgas-garage-mood-day"
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'day' ? 'border-amber-300/60 bg-amber-400/15 text-amber-100' : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
                }`}
              >
                Tag
              </button>
              <button
                type="button"
                onClick={() => onSelectMood('night')}
                aria-pressed={snapshot.mood === 'night'}
                data-testid="vollgas-garage-mood-night"
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'night' ? 'border-sky-300/60 bg-sky-400/15 text-sky-100' : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" /> Nacht
              </button>
              <button
                type="button"
                onClick={() => onSelectMood('rain')}
                aria-pressed={snapshot.mood === 'rain'}
                data-testid="vollgas-garage-mood-rain"
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'rain' ? 'border-sky-300/60 bg-sky-400/15 text-sky-100' : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
                }`}
              >
                <CloudRain className="h-3.5 w-3.5" /> Regen
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleDynamic}
              aria-pressed={dynamic}
              data-testid="vollgas-garage-dynamic"
              className={`mt-1.5 flex w-full items-center justify-between rounded-xl border px-2.5 py-2 text-[11px] font-extrabold transition-colors ${
                dynamic ? 'border-amber-300/60 bg-amber-400/15 text-amber-100' : 'border-white/10 bg-white/[0.03] text-white/75 hover:bg-white/[0.07]'
              }`}
            >
              <span>Dynamisch (Tag bis Nacht ca. 6 min)</span>
              <span className="font-mono text-[10px]">{dynamic ? 'AN' : 'AUS'}</span>
            </button>
          </div>

          {tiltPossible && (
            <button
              type="button"
              onClick={onToggleTilt}
              aria-pressed={tiltOn}
              data-testid="vollgas-tilt-btn"
              className={`mt-2.5 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
                tiltOn ? 'border-amber-300/60 bg-amber-400/15 text-amber-100' : 'border-white/10 bg-white/[0.03] text-white/75'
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
