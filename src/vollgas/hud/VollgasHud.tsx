import { useEffect, useMemo, useRef, useState } from 'react';
import { Bike, Camera, Car, ClipboardList, CloudRain, Flag, Fuel, Menu, MessageCircle, Moon, RotateCcw, Star, Store, Trophy, Users, Volume2, VolumeX, Wrench, X, Zap } from 'lucide-react';
import type { VollgasSnapshot } from '../game/engine.ts';
import type { RaceHud } from '../sim/race.ts';
import { hasAnyTuning, statsFor, tuningFor, tuningSummary, type TuningStore } from '../sim/tuning.ts';
import { conditionFor, type DamageStore } from '../sim/damage.ts';
import { FREE_RIDE_MIN_COMBO, formatMoney, freeRoamPayout, type MissionHud, type MissionType } from '../sim/missions.ts';
import type { StuntMode } from '../sim/stuntpark.ts';
import type { ChampionshipOutcome } from '../sim/championship.ts';
import { MISSION_TYPE_LABEL } from './VollgasMissions.tsx';
import { VollgasMinimap } from './VollgasMinimap.tsx';
import { getVehicle, formatTopSpeed, type MoodId, type VehicleId } from '../sim/vehicles.ts';
import { formatPrice, refuelPlan } from '../sim/fuel.ts';
import { chargePlan } from '../sim/electric.ts';
import { moodLabel as weatherMoodLabel } from '../sim/weather.ts';

export interface MissionOutcome {
  missionId: string;
  name: string;
  type: MissionType;
  success: boolean;
  stars: number;
  reward: number;
  record: boolean;
  timeUsed: number;
  remaining?: number;
  reason?: string;
  /** Stuntpark (v1.22): Art, Weite, Punkte und Spruenge. */
  stuntMode?: StuntMode;
  distance?: number;
  points?: number;
  jumps?: number;
  minFlightTime?: number;
}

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
  onOpenMultiplayer: () => void;
  multiplayerActive?: boolean;
  onAbortMission: () => void;
  /** Fahrzeuge im Besitz (Garage-Panel zeigt nur diese). */
  owned: VehicleId[];
  /** Tuning-Stände aller Autos für die Anzeige in der Garage. */
  tuning: TuningStore;
  /** Schadensstände aller Autos für die Garagenliste (v1.26). */
  damage: DamageStore;
  onOpenDealer: () => void;
  onOpenWorkshop: () => void;
  onToggleDealerTarget: () => void;
  onEndTestDrive: () => void;
  /** Rennen: nach dem Ziel neu starten oder verlassen. */
  onRestartRace: () => void;
  onLeaveRace: () => void;
  /** Meisterschaften (v1.27): Ergebnis-Overlay mit Punkten, Tabelle und Meistertitel. */
  championshipOutcome: ChampionshipOutcome | null;
  onNextChampionshipRace: () => void;
  onLeaveChampionship: () => void;
  /** Auftrags-Auswertung (v1.20): Fluchtfahrt und Kurierhatz mit Neustart ohne Reload. */
  missionOutcome: MissionOutcome | null;
  onRestartMission: () => void;
  onLeaveMission: () => void;
  /** Tanken: Liter und Preis pro Liter (Seite zieht Geld ab und füllt den Tank). */
  onRefuel: (liters: number, price: number) => void;
  /** Laden (v1.13): Station, kWh und Kosten (Seite zieht Geld ab und startet das Laden). */
  onCharge: (stationId: string, kwh: number, cost: number) => void;
  /** Kurz aufgeblendete Kilometer-Prämie. */
  kmReward: { id: number; amount: number; km: number } | null;
  /** Erwischt worden (v1.11): kurze Schwarzblende mit Strafe. */
  caughtFine: { id: number; fine: number; level: number } | null;
  /** Handy-Bedienung: Sprech-Knopf statt E-Hinweis (v1.12). */
  touch: boolean;
  /** Antwort im NPC-Gespräch wählen (v1.12). */
  onNpcAnswer: (index: number) => void;
  /** NPC-Gespräch schließen (v1.12). */
  onNpcClose: () => void;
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
      className={`pointer-events-auto inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-md border px-2 text-[10px] font-semibold uppercase tracking-[0.12em] transition-colors sm:h-10 sm:px-2.5 ${
        active
          ? 'border-[#2f6b4b] bg-[#2f6b4b] text-[#f3efe4]'
          : 'border-[#2f3b34] bg-[#101513]/90 text-[#f3efe4] hover:border-[#2f6b4b] hover:bg-[#1a211d]'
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
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-8 w-8 shrink-0 text-[#c6a15b]" style={{ transform: `rotate(${deg.toFixed(1)}deg)` }}>
      <path d="M12 2 L20.5 21 L12 16.8 L3.5 21 Z" fill="currentColor" />
    </svg>
  );
}

function MissionPanel({ hud, onAbort }: { hud: MissionHud; onAbort: () => void }) {
  const isDrift = hud.type === 'drift';
  const isDelivery = hud.type === 'delivery';
  const isEscape = hud.type === 'escape';
  const isCourier = hud.type === 'courier';
  const isStunt = hud.type === 'stunt' && hud.stuntMode !== undefined;
  const urgent = hud.timeLeft <= 5 && !isDrift;
  return (
    <div
      data-testid="vollgas-mission-hud"
      className="pointer-events-auto absolute right-3 top-[18.8rem] z-30 w-[min(13.5rem,52vw)] rounded-lg border border-[#2f3b34] bg-[#101513]/90 p-2.5   sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-[9px] font-black uppercase leading-tight tracking-[0.14em] text-[#c6a15b] sm:text-[10px] sm:tracking-[0.16em]">
            {MISSION_TYPE_LABEL[hud.type]} · {hud.daily ? 'Tages-Auftrag ×2' : 'Auftrag'}
          </p>
          <p className="break-words text-[13px] font-extrabold leading-tight text-[#f3efe4] sm:text-sm">{hud.name}</p>
        </div>
        <button
          type="button"
          onClick={onAbort}
          aria-label="Auftrag abbrechen"
          data-testid="vollgas-mission-abort"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#2f3b34]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span data-testid="vollgas-mission-timer" className={`font-mono text-2xl font-black leading-none tabular-nums ${urgent ? 'text-[#b54b3c]' : 'text-[#f3efe4]'}`}>
          {formatHudTime(hud.timeLeft)}
          <span className="ml-1 text-[10px] font-bold text-[#f3efe4]">s</span>
        </span>
        {isDrift ? (
          <span className="text-right font-mono text-xs leading-tight text-[#c6a15b]">
            <span data-testid="vollgas-mission-points" className="block text-lg font-black text-[#c6a15b]">{hud.points.toLocaleString('de-DE')}</span>
            Punkte · Combo ×{hud.combo.toFixed(1).replace('.', ',')}
          </span>
        ) : isDelivery ? (
          <span className="text-right font-mono text-xs leading-tight text-[#f3efe4]">
            <span data-testid="vollgas-mission-cargo" className={`block text-lg font-black ${hud.cargo < 70 ? 'text-[#b54b3c]' : 'text-[#f3efe4]'}`}>{Math.round(hud.cargo)} %</span>
            Ladung
          </span>
        ) : isEscape ? (
          <span className="text-right font-mono text-xs leading-tight text-[#f3efe4]">
            <span data-testid="vollgas-mission-police" className={`block text-lg font-black ${hud.policeLevel >= 3 ? 'text-[#c6a15b]' : 'text-[#f3efe4]'}`}>{hud.policeLevel}/3</span>
            Fahndung
          </span>
        ) : isStunt ? (
          hud.stuntMode === 'airshow' ? (
            <span className="text-right font-mono text-xs leading-tight text-[#f3efe4]">
              <span data-testid="vollgas-mission-jumps" className="block text-lg font-black text-[#c6a15b]">{hud.jumps}/{hud.jumpsNeeded}</span>
              Sprünge · Combo ×{hud.combo.toFixed(1).replace('.', ',')}
            </span>
          ) : (
            <span className="text-right font-mono text-xs leading-tight text-[#f3efe4]">
              <span data-testid="vollgas-mission-distance" className="block text-lg font-black text-[#c6a15b]">{hud.bestDistance > 0 ? `${hud.bestDistance.toFixed(1).replace('.', ',')} m` : '–'}</span>
              Weite
            </span>
          )
        ) : (
          <span className="text-right font-mono text-xs leading-tight text-[#f3efe4]">
            <span data-testid="vollgas-mission-cps" className="block text-lg font-black text-[#c6a15b]">
              {Math.min(hud.checkpointIndex + 1, hud.checkpointCount)}/{hud.checkpointCount}
            </span>
            {hud.type === 'duel' ? 'Ringe · Gegner' : isCourier ? 'Lieferpunkte' : 'Ringe'}
          </span>
        )}
      </div>

      {isEscape && (
        <p data-testid="vollgas-mission-goal" className="mt-1.5 text-[10px] font-bold leading-snug text-[#f3efe4]">
          {hud.armed ? 'Entkommen: Polizei auf Stufe 0 bringen – ohne Bust.' : 'Ziel: Polizei auf Stufe 3 bringen, dann entkommen.'}
        </p>
      )}
      {isStunt && (
        <p data-testid="vollgas-mission-goal" className="mt-1.5 text-[10px] font-bold leading-snug text-[#f3efe4]">
          {hud.stuntMode === 'airshow'
            ? `Ziel: ${hud.jumpsNeeded} saubere Sprünge, je ab ${hud.minFlightTime.toFixed(1).replace('.', ',')} s Flugzeit · ${hud.points} Punkte`
            : hud.stuntMode === 'container'
              ? 'Ziel: ohne Berührung über den Containerstapel, sauber landen und weit springen.'
              : 'Ziel: sauber landen und weit springen – schief oder zu kurz zählt nicht.'}
        </p>
      )}
      {isStunt && hud.stuntMode === 'airshow' && (
        <div className="mt-2 flex gap-1">
          {Array.from({ length: hud.jumpsNeeded }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < hud.jumps ? 'bg-[#c6a15b]' : 'bg-white/10'}`} />
          ))}
        </div>
      )}
      {isCourier && (
        <div className="mt-2 flex gap-1">
          {Array.from({ length: hud.checkpointCount }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < hud.checkpointIndex ? 'bg-[#2f6b4b]' : i === hud.checkpointIndex ? 'bg-[#c6a15b]' : 'bg-white/10'}`} />
          ))}
        </div>
      )}

      {isDrift && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-[#2f6b4b] transition-[width] duration-150" style={{ width: `${Math.min(100, (hud.points / 4200) * 100)}%` }} />
        </div>
      )}
      {isDelivery && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full transition-[width] duration-150 ${hud.cargo < 70 ? 'bg-[#b54b3c]' : hud.cargo < 100 ? 'bg-[#2f6b4b]' : 'bg-[#2f6b4b]'}`} style={{ width: `${Math.min(100, hud.cargo)}%` }} />
        </div>
      )}
      {hud.type === 'duel' && (
        <div className="mt-2 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#f3efe4]">
          <span className="text-[#f3efe4]">Du</span>
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-[#2f6b4b]" style={{ width: `${Math.min(100, Math.max(0, (hud.checkpointIndex / Math.max(1, hud.checkpointCount)) * 100))}%` }} />
          </div>
          <span className="text-[#b54b3c]">Gegner {Math.round(hud.opponentProgress * 100)} %</span>
        </div>
      )}

      {hud.targetKind !== 'none' && (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#2f3b34] bg-[#101513] px-2 py-1.5">
          <BearingArrow bearing={hud.bearing} />
          <div className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#f3efe4]">
            <span data-testid="vollgas-mission-distance" className="block font-mono text-base font-black leading-none text-[#f3efe4]">
              {Math.round(hud.distance)} m
            </span>
            {hud.targetKind === 'checkpoint' ? (isCourier ? 'nächster Lieferpunkt' : 'nächster Ring') : hud.targetKind === 'destination' ? 'Ziel' : 'Schanze'}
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
      className="pointer-events-auto absolute right-3 top-[18.8rem] z-30 w-[min(13.5rem,52vw)] rounded-lg border border-[#2f3b34] bg-[#1a211d]/95 p-3 sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-[9px] font-bold uppercase leading-tight tracking-[0.14em] text-[#c6a15b] sm:text-[10px] sm:tracking-[0.16em]">
            <Flag className="mr-1 inline h-3 w-3 -translate-y-px" />
            Rennen · Runde {race.lap}/{race.laps}
          </p>
          <p className="break-words text-[13px] font-extrabold leading-tight text-[#f3efe4] sm:text-sm">{race.routeName}</p>
        </div>
        <button
          type="button"
          onClick={onAbort}
          aria-label="Rennen abbrechen"
          data-testid="vollgas-race-abort"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[#2f3b34] bg-[#101513] text-[#a8ada3] hover:border-[#b54b3c] hover:text-[#f3efe4]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 flex items-end justify-between gap-2 border-b border-[#2f3b34] pb-2">
        <span data-testid="vollgas-race-place" className="font-mono text-2xl font-black leading-none text-[#f3efe4] sm:text-3xl">
          {race.place}.<span className="ml-1 text-[10px] font-bold text-[#a8ada3]">von {race.total}</span>
        </span>
        <span className="text-right font-mono text-xs leading-tight text-[#a8ada3]">
          <span data-testid="vollgas-race-gap" className="block text-base font-black text-[#f3efe4]">
            {leading ? 'Führung' : `${Math.round(race.gapAhead ?? 0)} m`}
          </span>
          <span data-testid="vollgas-race-lap" className="block text-[9px] font-bold uppercase tracking-[0.12em] text-[#a8ada3]">
            {leading ? `Runde ${race.lap}/${race.laps}` : 'zum Gegner vor dir'}
          </span>
        </span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[11px] text-[#a8ada3]">
        <span data-testid="vollgas-race-time" className="text-[#f3efe4]">{formatHudTime(race.elapsed)} s</span>
        <span className="uppercase tracking-[0.12em]">{race.finished ? 'Im Ziel' : 'Zeit'}</span>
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
  onOpenMultiplayer,
  multiplayerActive,
  onAbortMission,
  owned,
  tuning,
  damage,
  onOpenDealer,
  onOpenWorkshop,
  onToggleDealerTarget,
  onEndTestDrive,
  onRestartRace,
  onLeaveRace,
  championshipOutcome,
  onNextChampionshipRace,
  onLeaveChampionship,
  missionOutcome,
  onRestartMission,
  onLeaveMission,
  onRefuel,
  onCharge,
  kmReward,
  caughtFine,
  touch,
  onNpcAnswer,
  onNpcClose,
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
          tunedAny: hasAnyTuning(car),
          summary: tuningSummary(car),
          condition: conditionFor(damage, id),
        };
      }),
    [owned, tuning, damage],
  );
  const moodLabel = `${weatherMoodLabel(snapshot.mood)}${snapshot.dynamic ? ' · Dynamisch' : ''}`;
  const showStats = statsVisible();
  const rpm = Math.round(snapshot.rpmNorm * 100);
  const combo = snapshot.freeRideCombo;
  const comboPay = freeRoamPayout(combo);
  const fuel = snapshot.fuel;
  const isEV = fuel.electric;
  const fuelPct = Math.round(fuel.percent);
  const damageCondition = snapshot.damage.condition;
  const damageColor = damageCondition >= 80 ? '#3f9c63' : damageCondition >= 50 ? '#c6a15b' : '#b54b3c';
  const station = snapshot.station;
  const chargeStation = snapshot.chargingStation;
  const fuelVehicle = getVehicle(snapshot.vehicleId);
  const fillPlan = station ? refuelPlan(fuelVehicle, fuel.liters, station.price) : null;
  const chargeFill = chargeStation ? chargePlan(fuelVehicle, fuel.kwh, chargeStation.pricePerKwh, chargeStation.kwhPerSec) : null;
  const rangeLabel = isEV ? `${fuel.rangeKm.toFixed(1).replace('.', ',')} km` : `${fuel.rangeKm} km`;
  const [dismissedStation, setDismissedStation] = useState<string | null>(null);
  const [dismissedCharge, setDismissedCharge] = useState<string | null>(null);
  const [fuelNote, setFuelNote] = useState(false);
  const wasLow = useRef(false);
  useEffect(() => {
    if (!station?.near) setDismissedStation(null);
  }, [station?.near, station?.id]);
  useEffect(() => {
    if (!chargeStation?.near) setDismissedCharge(null);
  }, [chargeStation?.near, chargeStation?.id]);
  useEffect(() => {
    if (fuel.low && !fuel.empty && !wasLow.current) {
      setFuelNote(true);
      wasLow.current = true;
      const t = window.setTimeout(() => setFuelNote(false), 5000);
      return () => window.clearTimeout(t);
    }
    if (!fuel.low) wasLow.current = false;
    return undefined;
  }, [fuel.low, fuel.empty]);
  const showFuelPanel = !!station?.near && dismissedStation !== station.id && !snapshot.mission && !snapshot.testDrive && !snapshot.race && !snapshot.multiplayerRace;
  const showChargePanel = !!chargeStation?.near && (dismissedCharge !== chargeStation.id || fuel.charging) && !snapshot.mission && !snapshot.testDrive && !snapshot.race && !snapshot.multiplayerRace;
  const mapTarget = snapshot.dealer.target
    ? { x: 36, z: 188.5 }
    : snapshot.mission
      ? { x: snapshot.mission.targetX, z: snapshot.mission.targetZ }
      : snapshot.missionTarget
        ? { x: 36, z: 188.5 }
        : null;

  const police = snapshot.police;
  const wantedStars = [1, 2, 3, 4, 5];

  return (
    <div className="vg-ui vg-hud pointer-events-none absolute inset-0 z-20 select-none">
      {/* Erwischt (v1.11): kurze Schwarzblende mit Strafe, kein Spielstand-Reset */}
      {caughtFine && (
        <div
          key={caughtFine.id}
          data-testid="vollgas-busted"
          className="pointer-events-none absolute inset-0 z-[70] grid place-items-center bg-black/95 px-6 text-center"
        >
          <div>
            <p
              data-testid="vollgas-busted-text"
              className="font-display text-3xl font-extrabold italic leading-tight text-[#f3efe4] sm:text-5xl"
            >
              Erwischt – Strafe {caughtFine.fine} €
            </p>
            <p className="mt-3 text-xs font-bold uppercase tracking-[0.16em] text-[#a8ada3]">
              Fahndung beendet · du bist wieder frei
            </p>
          </div>
        </div>
      )}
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
          <span className="absolute left-[14%] top-[22%] h-6 w-4 rounded-[50%] bg-[#2f3b34] blur-[1px]" />
          <span className="absolute left-[72%] top-[16%] h-8 w-5 rounded-[50%] bg-[#2f3b34] blur-[1px]" />
          <span className="absolute left-[84%] top-[58%] h-5 w-3 rounded-[50%] bg-[#2f3b34] blur-[1px]" />
          <span className="absolute left-[28%] top-[68%] h-7 w-4 rounded-[50%] bg-[#2f3b34] blur-[2px]" />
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
      {/* Kopfzeile: Marke + Version, Geld, Sterne und die oberen Knoepfe (am Handy eigene Reihe) */}
      <div
        className="absolute inset-x-0 top-0 flex flex-col gap-1.5 p-3 sm:flex-row sm:items-start sm:justify-between sm:gap-2"
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-[#2f3b34] bg-[#101513]/90 px-2.5 py-1.5">
            <span className="font-display text-[13px] font-extrabold italic leading-none tracking-[0.06em] text-[#f3efe4]">
              VOLLGAS
            </span>
            <span
              data-testid="vollgas-version"
              className="font-mono text-[10px] font-black leading-none text-[#c6a15b]"
            >
              {snapshot.version}
            </span>
          </div>
          <span className="hidden max-w-[9.25rem] truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-[#a8ada3] sm:inline sm:max-w-none">
            {snapshot.vehicleName} · {moodLabel}
          </span>
          <span
            data-testid="vollgas-money"
            className="rounded-md border border-[#2f3b34] bg-[#101513]/90 px-2 py-1.5 font-mono text-[11px] font-bold leading-none text-[#f3efe4]"
          >
            {formatMoney(money)}
          </span>
          <span
            data-testid="vollgas-stars"
            className="inline-flex items-center gap-1 rounded-md border border-[#2f3b34] bg-[#101513]/90 px-2 py-1.5 font-mono text-[11px] font-bold leading-none text-[#c6a15b]"
          >
            <Star className="h-3 w-3" /> {stars}
          </span>
        </div>

        <div className="flex w-full shrink-0 items-center justify-end gap-1 sm:w-auto sm:gap-1.5">
          <HudButton label="Aufträge" onClick={onOpenMissions} testId="vollgas-missions-btn">
            <ClipboardList className="h-4 w-4" />
          </HudButton>
          <HudButton
            label="Mehrspieler"
            onClick={onOpenMultiplayer}
            active={multiplayerActive}
            testId="vollgas-multiplayer-btn"
          >
            <Users className="h-4 w-4" />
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

      {/* Polizei-Fahndung (v1.11): Stufe 1–5 als Balken, Status und kurze Meldung */}
      {police.level > 0 && !snapshot.multiplayerRace && (
        <div
          data-testid="vollgas-wanted"
          data-level={police.level}
          className="pointer-events-none absolute right-3 top-[18.75rem] z-30 w-[min(11.25rem,43vw)] rounded-lg border border-[#2f3b34] bg-[#101513]/92 p-2.5 sm:left-3 sm:right-auto sm:top-[4.35rem] sm:w-[13.75rem] sm:p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[9px] font-black uppercase tracking-[0.16em] ${police.level >= 4 ? 'text-[#c6594a]' : 'text-[#c6a15b]'}`}>
              Fahndung
            </span>
            <span data-testid="vollgas-wanted-level" className="font-mono text-[11px] font-black leading-none text-[#f3efe4]">
              Stufe {police.level}/{police.maxLevel}
            </span>
          </div>
          <div className="mt-2 flex gap-1" data-testid="vollgas-wanted-stars" aria-hidden="true">
            {wantedStars.map((n) => (
              <span
                key={n}
                data-testid={`vollgas-wanted-star-${n}`}
                data-on={n <= police.level ? '1' : '0'}
                className="h-1.5 flex-1 rounded-full"
                style={{
                  background: n <= police.level ? (police.level >= 4 ? '#c6594a' : police.level >= 2 ? '#c6a15b' : '#8fa66c') : '#2f3b34',
                  boxShadow: n <= police.level ? '0 0 6px rgba(198,161,91,0.35)' : 'none',
                }}
              />
            ))}
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[8px] font-bold leading-tight text-[#a8ada3]">
            <span data-testid="vollgas-wanted-status" className={police.seen ? 'text-[#f3efe4]' : 'text-[#8fa66c]'}>
              {police.helicopter
                ? police.seen
                  ? 'Hubschrauber im Licht'
                  : 'Aus dem Licht – weiter weg!'
                : police.seen
                  ? 'In Sicht – weg fahren!'
                  : `Außer Sicht – noch ${Math.max(0, Math.ceil(police.grace - police.unseen))} s`}
            </span>
            <span data-testid="vollgas-wanted-units" className="whitespace-nowrap font-mono">
              {police.chaseUnits} Verfolger{police.helicopter ? ' + Heli' : ''}
            </span>
          </div>
          <div
            data-testid="vollgas-wanted-progress"
            data-seen={police.seen ? '1' : '0'}
            className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#2f3b34]"
          >
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={{
                width: `${police.seen ? 100 : Math.min(100, Math.max(0, (police.unseen / Math.max(0.1, police.grace)) * 100))}%`,
                background: police.seen ? '#c6594a' : '#8fa66c',
              }}
            />
          </div>
          {police.message && (
            <p data-testid="vollgas-wanted-message" className="mt-1.5 text-[9px] font-extrabold leading-tight text-[#c6a15b]">
              {police.message}
            </p>
          )}
        </div>
      )}

      {/* Laufender Auftrag */}
      {snapshot.mission && <MissionPanel hud={snapshot.mission} onAbort={onAbortMission} />}

      {/* Rennen v1.4: Runde, Platzierung, Abstand */}
      {snapshot.race && <RacePanel race={snapshot.race} onAbort={onAbortMission} />}

      {/* Countdown 3-2-1-Start */}
      {snapshot.race && snapshot.race.phase === 'countdown' && (
        <div data-testid="vollgas-race-countdown" className="pointer-events-none absolute inset-0 z-30 flex items-start justify-center pt-[9rem] sm:items-center sm:pt-0">
          <div className="flex flex-col items-center gap-2 rounded-lg border border-[#2f3b34] bg-[#1a211d]/95 px-10 py-6 text-center">
            <span className="font-mono text-7xl font-black leading-none text-[#f3efe4] sm:text-8xl">
              {Math.max(1, Math.ceil(snapshot.race.countdown))}
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#c6a15b]">Bereit machen</span>
          </div>
        </div>
      )}
      {snapshot.race && snapshot.race.phase === 'running' && snapshot.race.go > 0 && (
        <div data-testid="vollgas-race-go" className="pointer-events-none absolute inset-0 z-30 flex items-start justify-center pt-[9rem] sm:items-center sm:pt-0">
          <span className="rounded-lg border border-[#2f6b4b] bg-[#101513]/95 px-8 py-4 font-display text-5xl font-extrabold italic text-[#f3efe4] sm:text-6xl">
            Start!
          </span>
        </div>
      )}

      {/* Zielauswertung mit Platz, Preisgeld und Neustart */}
      {!championshipOutcome && snapshot.race && snapshot.race.phase === 'finished' && snapshot.raceResult && (
        <div data-testid="vollgas-race-result" className="pointer-events-auto absolute inset-0 z-[44] grid place-items-center bg-[#101513]/70 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#2f3b34] bg-[#1a211d] p-5 text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#c6a15b]">Ziel · {snapshot.race.routeName}</p>
            <h2 data-testid="vollgas-race-result-place" className="mt-1 font-display text-5xl font-extrabold italic leading-none text-[#f3efe4]">
              {snapshot.raceResult.place}. <span className="text-2xl not-italic text-[#a8ada3]">Platz</span>
            </h2>
            <p className="mt-1 text-xs font-semibold text-[#a8ada3]">von {snapshot.raceResult.total} Fahrern</p>
            <div className="mt-3 flex items-center justify-center gap-2">
              {[1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={`grid h-8 w-8 place-items-center rounded-md font-mono text-xs font-black ${
                    i === snapshot.raceResult!.place ? 'bg-[#2f6b4b] text-[#f3efe4]' : 'border border-[#2f3b34] bg-[#101513] text-[#a8ada3]'
                  }`}
                >
                  {i}
                </span>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-left">
              <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Zeit</p>
                <p data-testid="vollgas-race-result-time" className="font-mono text-lg font-black text-[#f3efe4]">
                  {formatHudTime(snapshot.raceResult.timeUsed)} s
                </p>
              </div>
              <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Preisgeld</p>
                <p data-testid="vollgas-race-result-prize" className="font-mono text-lg font-black text-[#c6a15b]">
                  +{formatMoney(snapshot.raceResult.prize)}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={onRestartRace}
                data-testid="vollgas-race-restart"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#2f6b4b] bg-[#2f6b4b] px-4 text-sm font-extrabold text-[#f3efe4] hover:bg-[#386f52]"
              >
                <RotateCcw className="h-4 w-4" /> Nochmal fahren <span className="rounded-md border border-[#f3efe4]/25 px-1.5 py-0.5 font-mono text-[10px]">R</span>
              </button>
              <button
                type="button"
                onClick={onLeaveRace}
                data-testid="vollgas-race-leave"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#2f3b34] bg-[#101513] px-4 text-xs font-extrabold text-[#f3efe4] hover:border-[#a8ada3]"
              >
                Fertig · zurück zur freien Fahrt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* v1.27: Meisterschafts-Auswertung – Punkte, Tabelle, Meistertitel mit Pokal und Preisgeld */}
      {championshipOutcome && (
        <div data-testid="vollgas-championship-result" className="pointer-events-auto absolute inset-0 z-[44] grid place-items-center overflow-y-auto bg-[#101513]/75 p-3 sm:p-4">
          <div className="my-auto w-full max-w-sm rounded-lg border border-[#2f3b34] bg-[#1a211d] p-4 text-center sm:p-5">
            <p className="flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#c6a15b]">
              <Trophy className="h-4 w-4" /> Meisterschaft · {championshipOutcome.leagueName}
            </p>
            {championshipOutcome.completed && championshipOutcome.champion ? (
              <>
                <h2 data-testid="vollgas-championship-title" className="mt-1 font-display text-4xl font-extrabold italic leading-none text-[#f3efe4]">
                  Meistertitel
                </h2>
                <p data-testid="vollgas-championship-title-name" className="mt-1 text-base font-extrabold text-[#c6a15b]">
                  {championshipOutcome.title}
                </p>
              </>
            ) : (
              <>
                <h2 data-testid="vollgas-championship-race-name" className="mt-1 font-display text-3xl font-extrabold italic leading-tight text-[#f3efe4]">
                  {championshipOutcome.raceName}
                </h2>
                <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#a8ada3]">
                  Rennen {championshipOutcome.raceIndex + 1} von 3 · {championshipOutcome.completed ? 'Liga beendet' : 'geschafft'}
                </p>
              </>
            )}
            <div className="mt-3 grid grid-cols-3 gap-2 text-left">
              <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-2.5 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#a8ada3]">Platz</p>
                <p data-testid="vollgas-championship-place" className="font-mono text-lg font-black text-[#f3efe4]">{championshipOutcome.place}.</p>
              </div>
              <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-2.5 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#a8ada3]">Punkte</p>
                <p data-testid="vollgas-championship-points" className="font-mono text-lg font-black text-[#c6a15b]">+{championshipOutcome.points}</p>
              </div>
              <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-2.5 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#a8ada3]">Zeit</p>
                <p data-testid="vollgas-championship-time" className="font-mono text-sm font-black leading-7 text-[#f3efe4]">{formatHudTime(championshipOutcome.timeUsed)} s</p>
              </div>
            </div>
            {championshipOutcome.completed && championshipOutcome.champion && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#c6a15b]/50 bg-[#c6a15b]/10 px-3 py-2 text-left">
                <span className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.14em] text-[#c6a15b]">
                  <Trophy className="h-5 w-5 shrink-0" /> Meisterprämie
                </span>
                <span data-testid="vollgas-championship-bonus" className="font-mono text-lg font-black text-[#c6a15b]">+{formatMoney(championshipOutcome.bonus)}</span>
              </div>
            )}
            <div data-testid="vollgas-championship-table" className="mt-3 overflow-hidden rounded-lg border border-[#2f3b34] bg-[#101513]">
              <div className="flex items-center justify-between border-b border-[#2f3b34] px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">
                <span>Gesamtwertung</span>
                <span>Punkte</span>
              </div>
              {championshipOutcome.standings.map((row) => (
                <div
                  key={row.key}
                  data-testid={`vollgas-championship-row-${row.key}`}
                  className={`flex items-center justify-between gap-2 px-3 py-1.5 text-xs ${row.isPlayer ? 'bg-[#2f6b4b]/35 font-extrabold text-[#f3efe4]' : 'text-[#d7d9d2]'}`}
                >
                  <span className="min-w-0 truncate">
                    <span className="mr-1.5 font-mono text-[10px] text-[#c6a15b]">{row.place}.</span>
                    {row.name}
                  </span>
                  <span className="shrink-0 font-mono font-black">{row.points} P</span>
                </div>
              ))}
            </div>
            <p data-testid="vollgas-championship-status" className="mt-2 text-[11px] font-semibold leading-snug text-[#a8ada3]">
              {championshipOutcome.completed
                ? championshipOutcome.champion
                  ? `Meistertitel ${championshipOutcome.title} · ${championshipOutcome.totalPoints} Punkte · in der Bestenliste eingetragen`
                  : `Liga beendet · Platz ${championshipOutcome.standings.find((s) => s.isPlayer)?.place ?? 4} · kein Meistertitel`
                : `Gesamt ${championshipOutcome.totalPoints} Punkte · Rennen ${championshipOutcome.nextRaceIndex + 1} von 3 als Nächstes`}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {!championshipOutcome.completed && (
                <button
                  type="button"
                  onClick={onNextChampionshipRace}
                  data-testid="vollgas-championship-next"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#2f6b4b] bg-[#2f6b4b] px-4 text-sm font-extrabold text-[#f3efe4] hover:bg-[#386f52]"
                >
                  <Flag className="h-4 w-4" /> Weiter zu Rennen {championshipOutcome.nextRaceIndex + 1}
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveChampionship}
                data-testid="vollgas-championship-leave"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#2f3b34] bg-[#101513] px-4 text-xs font-extrabold text-[#f3efe4] hover:border-[#a8ada3]"
              >
                {championshipOutcome.completed ? 'Fertig · zurück zur freien Fahrt' : 'Verlassen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auftrags-Auswertung v1.20: Fluchtfahrt und Kurierhatz, Erfolg und Fehlschlag */}
      {missionOutcome && !snapshot.mission && !snapshot.race && (
        <div data-testid="vollgas-mission-result" className="pointer-events-auto absolute inset-0 z-[44] grid place-items-center bg-[#101513]/70 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#2f3b34] bg-[#1a211d] p-5 text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#c6a15b]">
              {missionOutcome.type === 'escape' ? 'Fluchtfahrt' : missionOutcome.type === 'courier' ? 'Kurier' : 'Stuntpark'} · {missionOutcome.success ? 'Geschafft' : 'Nicht geschafft'}
            </p>
            <h2 className="mt-1 font-display text-3xl font-extrabold italic leading-tight text-[#f3efe4]">{missionOutcome.name}</h2>
            <p data-testid="vollgas-mission-result-status" className="mt-1 text-sm font-bold text-[#f3efe4]">
              {missionOutcome.success
                ? missionOutcome.type === 'escape'
                  ? `Entkommen in ${formatHudTime(missionOutcome.timeUsed)} s`
                  : missionOutcome.type === 'courier'
                    ? `Alle Lieferpunkte erreicht in ${formatHudTime(missionOutcome.timeUsed)} s`
                    : missionOutcome.stuntMode === 'airshow'
                      ? `${missionOutcome.jumps ?? 0} saubere Sprünge · ${missionOutcome.points ?? 0} Punkte`
                      : missionOutcome.stuntMode === 'container'
                        ? `Container überquert · ${(missionOutcome.distance ?? 0).toFixed(1).replace('.', ',')} m`
                        : `${(missionOutcome.distance ?? 0).toFixed(1).replace('.', ',')} m sauber gelandet`
                : missionOutcome.reason ?? 'Fehlschlag'}
            </p>
            {missionOutcome.success && (
              <p className="mt-1 text-xs font-semibold text-[#a8ada3]">
                {missionOutcome.stars} ★{missionOutcome.record ? ' · Neuer Rekord!' : ''}
              </p>
            )}
            <div className={`mt-4 grid gap-2 text-left ${missionOutcome.type === 'courier' || missionOutcome.type === 'stunt' ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">{missionOutcome.type === 'escape' ? 'Fluchtzeit' : missionOutcome.type === 'stunt' ? (missionOutcome.stuntMode === 'airshow' ? 'Punkte' : 'Weite') : 'Zeit'}</p>
                {missionOutcome.type === 'stunt' ? (
                  <p data-testid={missionOutcome.stuntMode === 'airshow' ? 'vollgas-mission-result-points' : 'vollgas-mission-result-distance'} className="font-mono text-base font-black text-[#f3efe4]">
                    {missionOutcome.stuntMode === 'airshow' ? `${missionOutcome.points ?? 0}` : `${(missionOutcome.distance ?? 0).toFixed(1).replace('.', ',')} m`}
                  </p>
                ) : (
                  <p data-testid="vollgas-mission-result-time" className="font-mono text-base font-black text-[#f3efe4]">
                    {formatHudTime(missionOutcome.timeUsed)} s
                  </p>
                )}
              </div>
              {missionOutcome.type === 'stunt' && (
                <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Zeit</p>
                  <p data-testid="vollgas-mission-result-time" className="font-mono text-base font-black text-[#f3efe4]">
                    {formatHudTime(missionOutcome.timeUsed)} s
                  </p>
                </div>
              )}
              {missionOutcome.type === 'courier' && (
                <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Restzeit</p>
                  <p data-testid="vollgas-mission-result-remaining" className="font-mono text-base font-black text-[#f3efe4]">
                    {formatHudTime(missionOutcome.remaining ?? 0)} s
                  </p>
                </div>
              )}
              <div className="rounded-lg border border-[#2f3b34] bg-[#101513] px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Belohnung</p>
                <p data-testid="vollgas-mission-result-reward" className="font-mono text-base font-black text-[#c6a15b]">
                  {missionOutcome.success ? `+${formatMoney(missionOutcome.reward)}` : '0 €'}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={onRestartMission}
                data-testid="vollgas-mission-result-restart"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#2f6b4b] bg-[#2f6b4b] px-4 text-sm font-extrabold text-[#f3efe4] hover:bg-[#386f52]"
              >
                <RotateCcw className="h-4 w-4" /> Nochmal versuchen
              </button>
              <button
                type="button"
                onClick={onLeaveMission}
                data-testid="vollgas-mission-result-leave"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#2f3b34] bg-[#101513] px-4 text-xs font-extrabold text-[#f3efe4] hover:border-[#a8ada3]"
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
          className="pointer-events-auto absolute right-3 top-[18.8rem] z-30 w-[min(13.5rem,52vw)] rounded-lg border border-[#2f3b34] bg-[#101513]/90 p-2.5   sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-black uppercase tracking-[0.16em] text-[#a8ada3]">Probefahrt · kostenlos</p>
              <p className="truncate text-sm font-extrabold leading-tight text-[#f3efe4]">{snapshot.vehicleName}</p>
            </div>
            <button
              type="button"
              onClick={onEndTestDrive}
              data-testid="vollgas-testdrive-end"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-md border border-[#2f3b34] bg-[#101513] px-3 text-[10px] font-extrabold uppercase tracking-wider text-[#f3efe4] hover:border-[#2f6b4b]"
            >
              Beenden
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span data-testid="vollgas-testdrive-time" className="font-mono text-2xl font-black leading-none text-[#f3efe4]">
              {Math.max(0, snapshot.testDrive.timeLeft).toFixed(1).replace('.', ',')}
              <span className="ml-1 text-[10px] font-bold text-[#f3efe4]">s</span>
            </span>
            <span className="text-right text-[10px] font-semibold leading-tight text-[#f3efe4]">
              Läuft ab oder endet,<br />wenn du zum Hof fährst
            </span>
          </div>
        </div>
      )}

      {/* Händler als Ziel: Pfeil und Entfernung */}
      {!snapshot.mission && !snapshot.testDrive && snapshot.dealer.target && (
        <div
          data-testid="vollgas-dealer-panel"
          className="pointer-events-auto absolute right-3 top-[18.8rem] z-30 w-[min(13.5rem,52vw)] rounded-lg border border-[#2f3b34] bg-[#101513]/90 p-2.5   sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate text-[10px] font-black uppercase tracking-[0.16em] text-[#c6a15b]">
                <Store className="h-3.5 w-3.5" /> Ziel · Autohaus
              </p>
              <p className="truncate text-sm font-extrabold leading-tight text-[#f3efe4]">Kurvenwerk</p>
            </div>
            <button
              type="button"
              onClick={onToggleDealerTarget}
              aria-label="Ziel Autohaus aufheben"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#2f3b34]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#2f3b34] bg-[#101513] px-2 py-1.5">
            <BearingArrow bearing={snapshot.dealer.bearing} />
            <div className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#f3efe4]">
              <span data-testid="vollgas-dealer-distance" className="block font-mono text-base font-black leading-none text-[#f3efe4]">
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
          className="pointer-events-auto absolute bottom-[7.2rem] left-1/2 z-30 inline-flex min-h-[44px] -translate-x-1/2 items-center gap-2 rounded-lg border border-[#2f3b34] bg-[#101513]/90 px-4 text-xs font-extrabold text-[#f3efe4]   hover:bg-[#101513]/90 sm:bottom-8"
        >
          <Store className="h-4 w-4 text-[#c6a15b]" /> Autohaus öffnen
          <span className="rounded-md border border-[#2f3b34] bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">E</span>
        </button>
      )}

      {/* v1.25: In Werkstattnähe: Knopf für Maus und Touch */}
      {!snapshot.mission && snapshot.workshop.near && !snapshot.testDrive && !snapshot.race && (
        <button
          type="button"
          onClick={onOpenWorkshop}
          data-testid="vollgas-workshop-open-btn"
          aria-label="Werkstatt öffnen"
          className="pointer-events-auto absolute bottom-[12.5rem] right-3 z-30 inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg border border-[#c6a15b] bg-[#101513]/92 px-4 text-xs font-extrabold text-[#f3efe4] hover:bg-[#101513] sm:bottom-8 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
        >
          <Wrench className="h-4 w-4 text-[#c6a15b]" /> Werkstatt öffnen
          <span className="rounded-md border border-[#2f3b34] bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">E</span>
        </button>
      )}

      {/* v1.12: Gespräch mit Leuten – Hinweis in der Nähe und kleines Dialogfeld unten */}
      {!snapshot.npcDialog && snapshot.npcNear && !snapshot.mission && !snapshot.testDrive && !snapshot.race && (
        <div
          data-testid="vollgas-npc-prompt"
          className="absolute bottom-[17rem] left-3 z-40 inline-flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-lg border border-[#2f6b4b] bg-[#101513]/95 px-3 py-2 shadow-xl sm:bottom-5 sm:left-4"
        >
          <MessageCircle className="h-4 w-4 shrink-0 text-[#c6a15b]" />
          <span className="truncate text-[11px] font-extrabold text-[#f3efe4]">
            {touch ? 'Reden mit' : 'E – reden mit'} {snapshot.npcNear.name}
          </span>
          <span className="shrink-0 rounded-md border border-[#2f3b34] bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#a8ada3]">
            {snapshot.npcNear.role}
          </span>
        </div>
      )}
      {snapshot.npcDialog && (
        <div
          data-testid="vollgas-npc-dialog"
          className="pointer-events-auto absolute bottom-[13.5rem] left-3 right-3 z-40 rounded-lg border border-[#2f3b34] bg-[#101513]/95 p-3 shadow-xl sm:bottom-5 sm:left-4 sm:right-auto sm:w-[min(30rem,calc(100vw-20rem))]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold leading-tight text-[#f3efe4]" data-testid="vollgas-npc-name">
                {snapshot.npcDialog.name}
              </p>
              <p className="truncate text-[9px] font-bold uppercase tracking-[0.14em] text-[#c6a15b]">
                {snapshot.npcDialog.role} · {snapshot.npcDialog.place}
              </p>
            </div>
            <button
              type="button"
              onClick={onNpcClose}
              data-testid="vollgas-npc-close"
              aria-label="Gespräch beenden"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#2f3b34]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p data-testid="vollgas-npc-text" className="mt-2 text-xs font-semibold leading-snug text-[#f3efe4]">
            „{snapshot.npcDialog.text}“
          </p>
          {snapshot.npcDialog.answers ? (
            <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
              {snapshot.npcDialog.answers.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onNpcAnswer(index)}
                  data-testid={`vollgas-npc-answer-${index}`}
                  className="inline-flex min-h-[44px] items-center rounded-md border border-[#2f3b34] bg-[#1a211d] px-3 text-left text-[11px] font-extrabold text-[#f3efe4] hover:border-[#2f6b4b] hover:bg-[#2f3b34]"
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-2.5 rounded-md border border-[#2f3b34] bg-[#1a211d] px-3 py-2">
              <p data-testid="vollgas-npc-reaction" className="text-[11px] font-semibold leading-snug text-[#f3efe4]">
                {snapshot.npcDialog.reaction}
              </p>
              {snapshot.npcDialog.reward && (
                <p data-testid="vollgas-npc-reward" data-kind={snapshot.npcDialog.reward.kind} className="mt-1.5 text-[11px] font-extrabold leading-snug text-[#c6a15b]">
                  {snapshot.npcDialog.reward.kind === 'money'
                    ? `Trinkgeld: +${snapshot.npcDialog.reward.amount} €`
                    : snapshot.npcDialog.reward.kind === 'tip'
                      ? `Tipp: ${snapshot.npcDialog.reward.text}`
                      : snapshot.npcDialog.reward.text}
                </p>
              )}
              <button
                type="button"
                onClick={onNpcClose}
                data-testid="vollgas-npc-done"
                className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center rounded-md border border-[#2f6b4b] bg-[#2f6b4b] px-3 text-[11px] font-extrabold text-[#f3efe4] hover:bg-[#386f52]"
              >
                Weiterfahren
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tanken-Panel: öffnet sich beim Anfahren an eine Tankstelle */}
      {showFuelPanel && station && fillPlan && (
        <div
          data-testid="vollgas-fuel-panel"
          className="pointer-events-auto absolute right-3 top-[18.8rem] z-40 w-[min(16.5rem,calc(100vw-1.5rem))] rounded-lg border border-[#2f3b34] bg-[#101513]/95 p-3 shadow-xl sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-[#c6a15b]">
                <Fuel className="h-3.5 w-3.5" /> Tankstelle
              </p>
              <p className="truncate text-sm font-extrabold leading-tight text-[#f3efe4]">{station.name}</p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedStation(station.id)}
              data-testid="vollgas-fuel-close"
              aria-label="Tanken abbrechen"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#2f3b34]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg border border-[#2f3b34] bg-[#101513] px-2 py-2 text-center">
            <div>
              <p className="text-[7px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Liter</p>
              <p data-testid="vollgas-fuel-liters" className="font-mono text-sm font-black text-[#f3efe4]">{fillPlan.liters.toFixed(1).replace('.', ',')} L</p>
            </div>
            <div>
              <p className="text-[7px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Preis / Liter</p>
              <p data-testid="vollgas-fuel-price" className="font-mono text-sm font-black text-[#f3efe4]">{formatPrice(station.price)} €</p>
            </div>
            <div>
              <p className="text-[7px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Kosten</p>
              <p data-testid="vollgas-fuel-cost" className="font-mono text-sm font-black text-[#c6a15b]">{fillPlan.cost} €</p>
            </div>
          </div>
          <p className="mt-1.5 text-[9px] font-semibold text-[#a8ada3]">
            Tank: {fuel.liters.toFixed(1).replace('.', ',')} von {fuel.capacity} L · Reichweite {fuel.rangeKm} km · Geld {formatMoney(money)}
          </p>
          {station.near && fillPlan.liters <= 0.04 && (
            <p className="mt-1 text-[10px] font-bold text-[#2f8f64]">Tank ist voll.</p>
          )}
          {fillPlan.liters > 0.04 && money < fillPlan.cost && (
            <p data-testid="vollgas-fuel-nomoney" className="mt-1 text-[10px] font-bold text-[#b54b3c]">Nicht genug Geld für eine volle Tankfüllung.</p>
          )}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              data-testid="vollgas-fuel-confirm"
              disabled={fillPlan.liters <= 0.04 || money < fillPlan.cost}
              onClick={() => onRefuel(fillPlan.liters, station.price)}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md border border-[#2f6b4b] bg-[#2f6b4b] px-3 text-xs font-extrabold text-[#f3efe4] hover:bg-[#386f52] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Fuel className="h-4 w-4" /> Tanken
            </button>
            <button
              type="button"
              data-testid="vollgas-fuel-cancel"
              onClick={() => setDismissedStation(station.id)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#2f3b34] bg-[#101513] px-3 text-[10px] font-extrabold uppercase tracking-wider text-[#f3efe4] hover:border-[#a8ada3]"
            >
              Abbrechen
            </button>
          </div>
        </div>
      )}

      {/* v1.13: Laden an der Ladestation – Akku füllt sich über einige Sekunden */}
      {showChargePanel && chargeStation && chargeFill && (
        <div
          data-testid="vollgas-charge-panel"
          className="pointer-events-auto absolute right-3 top-[20.2rem] z-40 w-[min(16.5rem,calc(100vw-1.5rem))] rounded-lg border border-[#2f3b34] bg-[#101513]/95 p-3 shadow-xl sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-[#c6a15b]">
                <Zap className="h-3.5 w-3.5" /> Laden
              </p>
              <p data-testid="vollgas-charge-name" className="truncate text-sm font-extrabold leading-tight text-[#f3efe4]">{chargeStation.name}</p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedCharge(chargeStation.id)}
              data-testid="vollgas-charge-close"
              aria-label="Laden abbrechen"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#2f3b34]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg border border-[#2f3b34] bg-[#101513] px-2 py-2 text-center">
            <div>
              <p className="text-[7px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Ladung</p>
              <p data-testid="vollgas-charge-kwh" className="font-mono text-sm font-black text-[#f3efe4]">{chargeFill.kwh.toFixed(1).replace('.', ',')} kWh</p>
            </div>
            <div>
              <p className="text-[7px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Preis / kWh</p>
              <p data-testid="vollgas-charge-price" className="font-mono text-sm font-black text-[#f3efe4]">{chargeStation.pricePerKwh.toFixed(2).replace('.', ',')} €</p>
            </div>
            <div>
              <p className="text-[7px] font-bold uppercase tracking-[0.14em] text-[#a8ada3]">Kosten</p>
              <p data-testid="vollgas-charge-cost" className="font-mono text-sm font-black text-[#c6a15b]">{chargeFill.cost} €</p>
            </div>
          </div>
          <p className="mt-1.5 text-[9px] font-semibold text-[#a8ada3]">
            Akku: {fuelPct} % · {fuel.kwh.toFixed(1).replace('.', ',')} von {fuel.capacityKwh} kWh · Reichweite {rangeLabel} · Geld {formatMoney(money)}
          </p>
          {fuel.charging && (
            <div data-testid="vollgas-charge-progress" data-progress={Math.round(fuel.chargingProgress * 100)} className="mt-2">
              <div className="h-1.5 overflow-hidden rounded-full bg-[#2f3b34]">
                <div className="h-full rounded-full bg-[#2f6b4b] transition-[width] duration-150" style={{ width: `${Math.max(2, Math.min(100, fuel.chargingProgress * 100))}%` }} />
              </div>
              <p className="mt-1 text-[10px] font-bold text-[#8fa66c]">Lädt … {Math.round(fuel.percent)} %</p>
            </div>
          )}
          {!fuel.charging && chargeStation.near && chargeFill.kwh <= 0.1 && (
            <p data-testid="vollgas-charge-full" className="mt-1 text-[10px] font-bold text-[#2f8f64]">Akku ist voll.</p>
          )}
          {!fuel.charging && chargeFill.kwh > 0.1 && money < chargeFill.cost && (
            <p data-testid="vollgas-charge-nomoney" className="mt-1 text-[10px] font-bold text-[#b54b3c]">Nicht genug Geld für eine Ladung.</p>
          )}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              data-testid="vollgas-charge-confirm"
              disabled={chargeFill.kwh <= 0.1 || fuel.charging || money < chargeFill.cost}
              onClick={() => onCharge(chargeStation.id, chargeFill.kwh, chargeFill.cost)}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md border border-[#2f6b4b] bg-[#2f6b4b] px-3 text-xs font-extrabold text-[#f3efe4] hover:bg-[#386f52] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Zap className="h-4 w-4" /> {fuel.charging ? 'Lädt …' : 'Laden'}
            </button>
            <button
              type="button"
              data-testid="vollgas-charge-cancel"
              onClick={() => setDismissedCharge(chargeStation.id)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#2f3b34] bg-[#101513] px-3 text-[10px] font-extrabold uppercase tracking-wider text-[#f3efe4] hover:border-[#a8ada3]"
            >
              Abbrechen
            </button>
          </div>
        </div>
      )}

      {/* Kurz aufgeblendete Kilometer-Prämie (+100 € / 1,0 km) */}
      {kmReward && (
        <div
          key={kmReward.id}
          data-testid="vollgas-km-reward"
          className="pointer-events-none absolute bottom-[10.5rem] right-3 z-40 flex items-center gap-2 rounded-lg border border-[#c6a15b]/70 bg-[#101513]/95 px-3 py-2 text-xs font-black text-[#c6a15b] shadow-xl sm:bottom-8 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
        >
          <span className="font-mono text-sm">+{kmReward.amount} €</span>
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#f3efe4]">/ {kmReward.km.toFixed(1).replace('.', ',')} km</span>
        </div>
      )}

      {/* Kurze Tank- bzw. Akkuwarnung bei 15 % */}
      {fuelNote && !fuel.empty && (
        <div
          data-testid="vollgas-fuel-note"
          className="pointer-events-none absolute bottom-[10.5rem] right-3 z-40 rounded-lg border border-[#c6a15b]/70 bg-[#101513]/95 px-3 py-2 text-[11px] font-extrabold text-[#c6a15b] shadow-xl sm:bottom-8 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
        >
          {isEV ? `Akku fast leer – noch ${rangeLabel}` : `Tank fast leer – noch ${fuel.rangeKm} km`}
        </div>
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
          className="pointer-events-auto absolute right-3 top-[18.8rem] z-30 w-[min(13.5rem,52vw)] rounded-lg border border-[#2f3b34] bg-[#101513]/90 p-2.5   sm:left-1/2 sm:right-auto sm:top-[4.35rem] sm:w-[min(23rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-black uppercase tracking-[0.16em] text-[#f3efe4]">
                Start anvisiert · {MISSION_TYPE_LABEL[snapshot.missionTarget.type]}
                {snapshot.missionTarget.daily ? ' · Tages-Auftrag ×2' : ''}
              </p>
              <p className="truncate text-sm font-extrabold leading-tight text-[#f3efe4]">{snapshot.missionTarget.name}</p>
            </div>
            <button
              type="button"
              onClick={onOpenMissions}
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-md border border-[#2f3b34] bg-[#101513] px-3 text-[10px] font-extrabold uppercase tracking-wider text-[#f3efe4] hover:border-[#2f6b4b]"
            >
              Liste
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#2f3b34] bg-[#101513] px-2 py-1.5">
            <BearingArrow bearing={snapshot.missionTarget.bearing} />
            <div className="min-w-0 flex-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#f3efe4]">
              <span data-testid="vollgas-mission-target-distance" className="block font-mono text-base font-black leading-none text-[#f3efe4]">
                {Math.round(snapshot.missionTarget.distance)} m
              </span>
              Fahr zum Pfeil, dann startet der Auftrag
            </div>
            <button
              type="button"
              onClick={onAbortMission}
              aria-label="Startpunkt aufheben"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#2f3b34]"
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
          className="absolute bottom-[13.5rem] right-4 z-20 flex w-[10.5rem] flex-col gap-1 rounded-lg border border-[#2f3b34] bg-[#101513]/90 px-3 py-2  sm:w-[15.5rem]"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[9px] font-black uppercase tracking-[0.18em] text-[#f3efe4]">Freie Fahrt · Combo</span>
            <span data-testid="vollgas-combo-value" className="font-mono text-lg font-black leading-none text-[#f3efe4]">{Math.round(combo)}</span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-[#2f6b4b]" style={{ width: `${Math.min(100, (combo / 600) * 100)}%` }} />
          </div>
          <span className="text-[10px] font-semibold text-[#f3efe4]">
            {comboPay > 0 ? `Jetzt einzulösen: +${comboPay} €` : `Ab ${FREE_RIDE_MIN_COMBO} Combo gibt es Geld`}
          </span>
        </div>
      )}

      {/* Tacho: am Handy oben links unter der Knopfreihe, am PC unten rechts */}
      <div className={`absolute left-3 top-[7.25rem] sm:bottom-5 sm:left-auto sm:right-4 sm:top-auto ${snapshot.race?.phase === 'countdown' ? 'hidden sm:block' : ''}`}>
        <div
          data-testid="vollgas-speedo"
          className="relative min-w-[10.5rem] overflow-hidden rounded-lg border border-[#2f3b34] bg-[#1a211d]/95 px-4 pb-3 pt-3 sm:min-w-[15.5rem] sm:px-5 sm:pb-4 sm:pt-4"
        >
          <div className="flex items-end gap-3.5">
            <div className="flex flex-col items-center gap-1">
              <span
                data-testid="vollgas-gear"
                className="grid h-10 w-10 place-items-center rounded-md border border-[#2f3b34] bg-[#101513] font-mono text-lg font-bold text-[#c6a15b] sm:text-xl"
              >
                {snapshot.gearLabel}
              </span>
              <span className="text-[7px] font-bold uppercase tracking-[0.22em] text-[#a8ada3]">{isEV ? 'Antrieb' : 'Gang'}</span>
            </div>
            <div className="flex flex-1 items-baseline justify-end gap-1.5">
              <span
                data-testid="vollgas-speed"
                className="font-mono text-[38px] font-semibold leading-none tracking-tight text-[#f3efe4] tabular-nums sm:text-[54px]"
              >
                {String(snapshot.speedKmh).padStart(3, '0')}
              </span>
              <span className="pb-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#a8ada3] sm:pb-1.5 sm:text-[11px]">
                km/h
              </span>
            </div>
          </div>

          <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#2f3b34]">
            <div
              className="h-full rounded-full transition-[width] duration-150"
              style={{
                width: `${rpm}%`,
                background: snapshot.rpmNorm > 0.86 ? '#b54b3c' : '#2f6b4b',
              }}
            />
          </div>

          {/* Tankbalken mit Reichweite und Warnleuchte (v1.10) bzw. Akku (v1.13) */}
          <div className="mt-2.5 border-t border-[#2f3b34] pt-2">
            <div className="flex items-center gap-2">
              <span className={`text-[8px] font-black uppercase tracking-[0.14em] ${fuel.empty ? 'text-[#b54b3c]' : fuel.low ? 'text-[#c6a15b]' : 'text-[#a8ada3]'}`}>{isEV ? 'Akku' : 'Tank'}</span>
              <div
                data-testid="vollgas-fuel-bar"
                data-percent={fuelPct}
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#2f3b34]"
              >
                <div
                  className="h-full rounded-full transition-[width] duration-200"
                  style={{
                    width: `${Math.max(2, Math.min(100, fuel.percent))}%`,
                    background: fuel.empty ? '#b54b3c' : fuel.low ? '#c6a15b' : fuel.regen ? '#8fa66c' : '#2f6b4b',
                  }}
                />
              </div>
              <span data-testid="vollgas-fuel-range" className="font-mono text-[9px] font-bold leading-none text-[#f3efe4] tabular-nums">
                {rangeLabel}
              </span>
              {(fuel.low || fuel.empty) && (
                <span
                  data-testid="vollgas-fuel-low"
                  className={`animate-pulse rounded px-1 py-0.5 text-[7px] font-black uppercase tracking-wider ${
                    fuel.empty ? 'bg-[#b54b3c] text-white' : 'bg-[#c6a15b] text-[#101513]'
                  }`}
                >
                  {fuel.empty ? 'Leer' : isEV ? 'Schwach' : 'Reserve'}
                </span>
              )}
            </div>
            {isEV ? (
              <>
                <div className="mt-1 flex items-center justify-between gap-1 text-[8px] font-semibold text-[#a8ada3]">
                  <span data-testid="vollgas-fuel-liters-hud" className="font-mono whitespace-nowrap">
                    <span data-testid="vollgas-battery-percent" className="text-[#f3efe4]">{fuel.percent.toFixed(1).replace('.', ',')} %</span> · {fuel.kwh.toFixed(1).replace('.', ',')} kWh
                  </span>
                  <span data-testid="vollgas-battery-consumption" className="font-mono whitespace-nowrap">
                    {fuel.consumptionKwh100.toFixed(1).replace('.', ',')} kWh/100 km
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2 text-[8px] font-semibold text-[#a8ada3]">
                  <span
                    data-testid={fuel.empty ? 'vollgas-battery-empty' : fuel.charging ? 'vollgas-charging-status' : fuel.regen ? 'vollgas-regen' : 'vollgas-fuel-km-total'}
                    className={`truncate ${fuel.empty ? 'font-bold text-[#b54b3c]' : fuel.regen || fuel.charging ? 'font-bold text-[#8fa66c]' : ''}`}
                  >
                    {fuel.empty
                      ? 'Akku leer – laden'
                      : fuel.charging
                        ? `Lädt … ${Math.round(fuel.chargingProgress * 100)} %`
                        : fuel.regen
                          ? 'Rekuperation'
                          : `Gesamt ${fuel.kmTotal.toFixed(1).replace('.', ',')} km`}
                  </span>
                  {fuel.regen && !fuel.empty && (
                    <span className="rounded bg-[#2f6b4b] px-1 py-0.5 text-[7px] font-black uppercase tracking-wider text-[#f3efe4]">Reko</span>
                  )}
                </div>
              </>
            ) : (
              <div className="mt-1 flex items-center justify-between gap-2 text-[8px] font-semibold text-[#a8ada3]">
                <span data-testid="vollgas-fuel-liters-hud" className="font-mono whitespace-nowrap">
                  {fuel.liters.toFixed(1).replace('.', ',')}/{fuel.capacity} L
                </span>
                <span
                  data-testid={fuel.empty ? 'vollgas-fuel-empty' : 'vollgas-fuel-km-total'}
                  className={`truncate ${fuel.empty ? 'font-bold text-[#b54b3c]' : fuel.low ? 'font-bold text-[#c6a15b]' : ''}`}
                >
                  {fuel.empty ? 'Motor aus – tanken' : fuel.low ? 'Fast leer' : `Gesamt ${fuel.kmTotal.toFixed(1).replace('.', ',')} km`}
                </span>
              </div>
            )}
            {/* v1.26: Zustandsbalken neben dem Tank, grün/gelb/rot */}
            <div data-testid="vollgas-damage-row" data-condition={damageCondition} className="mt-2 border-t border-[#2f3b34]/70 pt-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[8px] font-black uppercase tracking-[0.14em]" style={{ color: damageColor }}>Zustand</span>
                <div
                  data-testid="vollgas-damage-bar"
                  data-percent={damageCondition}
                  data-level={snapshot.damage.level}
                  className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#2f3b34]"
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-200"
                    style={{ width: `${Math.max(2, Math.min(100, damageCondition))}%`, background: damageColor }}
                  />
                </div>
                <span data-testid="vollgas-damage-percent" className="font-mono text-[9px] font-bold leading-none tabular-nums" style={{ color: damageColor }}>
                  {damageCondition} %
                </span>
                {(snapshot.damage.stalled || snapshot.damage.stuttering) && (
                  <span data-testid="vollgas-damage-stall" className="animate-pulse rounded bg-[#b54b3c] px-1 py-0.5 text-[7px] font-black uppercase tracking-wider text-white">
                    {snapshot.damage.stalled ? 'Motor aus' : 'Stottert'}
                  </span>
                )}
                {damageCondition < 25 && !snapshot.damage.stalled && !snapshot.damage.stuttering && (
                  <span data-testid="vollgas-damage-smoke" className="rounded bg-white/10 px-1 py-0.5 text-[7px] font-black uppercase tracking-wider text-[#c6a15b]">
                    Qualm
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#2f3b34] pt-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-[#a8ada3]">
            <span className="truncate text-[#f3efe4]">{snapshot.vehicleName}</span>
            <span className="flex items-center gap-1.5">
              {snapshot.surface === 'offroad' && <span className="rounded-md border border-[#2f3b34] px-1.5 py-0.5 text-[#c6a15b]">Gelände</span>}
              {snapshot.wheelie && <span className="rounded-md border border-[#b54b3c] px-1.5 py-0.5 text-[#b54b3c]">Wheelie</span>}
              <span>{snapshot.cameraLabel}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Entwicklungsdaten: Draw-Calls, Dreiecke, Bildrate */}
      {showStats && (
        <div
          data-testid="vollgas-devstats"
          className="absolute left-3 top-[13.7rem] hidden rounded-lg border border-[#2f3b34] bg-[#101513]/90 px-2.5 py-1.5 font-mono text-[10px] leading-tight text-[#f3efe4] sm:bottom-2 sm:top-auto sm:block"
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
          className="pointer-events-auto absolute right-3 top-[5.75rem] z-40 w-[min(19rem,calc(100vw-1.5rem))] rounded-lg border border-[#2f3b34] bg-[#1a211d] p-3   sm:top-[4.2rem]"
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#c6a15b]">Garage</p>
            <button
              type="button"
              onClick={onCloseGarage}
              aria-label="Garage schließen"
              className="grid h-11 w-11 place-items-center rounded-md border border-[#2f3b34] text-[#f3efe4] hover:bg-[#2f3b34]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            {ownedStats.map(({ vehicle, tuned, zero, zeroBase, tunedAny, car, summary, condition }) => {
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
                  className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                    selected ? 'border-[#2f3b34] bg-[#2f3b34] text-[#f3efe4]' : 'border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#101513]'
                  }`}
                >
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${selected ? 'bg-[#2f6b4b] text-black' : 'bg-white/10 text-[#f3efe4]'}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-extrabold">
                      {vehicle.name}
                      {paint !== null && (
                        <span
                          aria-hidden="true"
                          className="ml-1.5 inline-block h-2.5 w-2.5 rounded-full border border-[#2f3b34] align-middle"
                          style={{ backgroundColor: `#${paint.toString(16).padStart(6, '0')}` }}
                        />
                      )}
                    </span>
                    <span data-testid={`vollgas-garage-stats-${vehicle.id}`} className="block truncate text-[11px] text-[#f3efe4]">
                      {tuned.ps} PS · {zero.toFixed(1).replace('.', ',')} s · {formatTopSpeed(tuned)}
                    </span>
                    {tunedAny && (
                      <span className="block truncate text-[10px] text-[#c6a15b]">
                        Serie: {vehicle.ps} PS · {zeroBase.toFixed(1).replace('.', ',')} s · {formatTopSpeed(vehicle)}
                      </span>
                    )}
                    <span
                      data-testid={`vollgas-garage-tuning-${vehicle.id}`}
                      className="block text-[10px] font-semibold leading-snug"
                      style={{ color: tunedAny ? '#c6a15b' : '#a8ada3' }}
                    >
                      Werkstatt: {summary}
                    </span>
                    <span
                      data-testid={`vollgas-garage-damage-${vehicle.id}`}
                      data-condition={condition}
                      className="block text-[10px] font-bold leading-snug"
                      style={{ color: condition >= 80 ? '#8fa66c' : condition >= 50 ? '#c6a15b' : '#d46a5a' }}
                    >
                      Zustand: {condition} %{condition < 25 ? ' · stark beschädigt' : condition < 50 ? ' · beschädigt' : ''}
                    </span>
                  </span>
                  {selected && <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#c6a15b]">Aktiv</span>}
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
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2f3b34] bg-[#2f6b4b] px-3 py-2 text-[11px] font-extrabold text-[#f3efe4] hover:bg-[#2f6b4b]"
          >
            <Wrench className="h-3.5 w-3.5" /> Werkstatt: {ownedStats.find((o) => o.id === snapshot.vehicleId)?.vehicle.name ?? ''} tunen & reparieren
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseGarage();
              onToggleDealerTarget();
            }}
            data-testid="vollgas-garage-dealer-link"
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2f3b34] bg-[#2f3b34] px-3 py-2 text-[11px] font-extrabold text-[#f3efe4] hover:bg-[#2f3b34]"
          >
            <Store className="h-3.5 w-3.5" /> Mehr Autos beim Autohaus Kurvenwerk
          </button>

          <div className="mt-3">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#f3efe4]">Stimmung</p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onSelectMood('evening')}
                aria-pressed={snapshot.mood === 'evening'}
                data-testid="vollgas-garage-mood-evening"
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'evening' ? 'border-[#2f3b34] bg-[#2f3b34] text-[#f3efe4]' : 'border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#101513]'
                }`}
              >
                Abend
              </button>
              <button
                type="button"
                onClick={() => onSelectMood('day')}
                aria-pressed={snapshot.mood === 'day'}
                data-testid="vollgas-garage-mood-day"
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'day' ? 'border-[#2f3b34] bg-[#2f3b34] text-[#f3efe4]' : 'border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#101513]'
                }`}
              >
                Tag
              </button>
              <button
                type="button"
                onClick={() => onSelectMood('night')}
                aria-pressed={snapshot.mood === 'night'}
                data-testid="vollgas-garage-mood-night"
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'night' ? 'border-[#2f3b34] bg-[#2f3b34] text-[#a8ada3]' : 'border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#101513]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" /> Nacht
              </button>
              <button
                type="button"
                onClick={() => onSelectMood('rain')}
                aria-pressed={snapshot.mood === 'rain'}
                data-testid="vollgas-garage-mood-rain"
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-extrabold transition-colors ${
                  snapshot.mood === 'rain' ? 'border-[#2f3b34] bg-[#2f3b34] text-[#a8ada3]' : 'border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#101513]'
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
              className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-[11px] font-extrabold transition-colors ${
                dynamic ? 'border-[#2f3b34] bg-[#2f3b34] text-[#f3efe4]' : 'border-[#2f3b34] bg-[#101513] text-[#f3efe4] hover:bg-[#101513]'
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
              className={`mt-2.5 flex min-h-[44px] w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-extrabold transition-colors ${
                tiltOn ? 'border-[#2f3b34] bg-[#2f3b34] text-[#f3efe4]' : 'border-[#2f3b34] bg-[#101513] text-[#f3efe4]'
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
