import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { VOLLGAS_STORAGE_KEY, VOLLGAS_TITLE, VOLLGAS_VERSION } from './shared/constants.ts';
import { DriveInput, attachDriveKeyboard, attachTilt, requestTiltPermission, tiltAvailable } from './controls/input.ts';
import { createVollgasEngine, type VollgasEngine, type VollgasSnapshot } from './game/engine.ts';
import { VollgasHud, type MissionOutcome } from './hud/VollgasHud.tsx';
import { VollgasMenu, type VollgasMenuMode } from './hud/VollgasMenu.tsx';
import { VollgasMissions } from './hud/VollgasMissions.tsx';
import { VollgasMultiplayerPanel } from './hud/VollgasMultiplayerPanel.tsx';
import { VollgasMultiplayerRaceOverlay } from './hud/VollgasMultiplayerRaceOverlay.tsx';
import { createVollgasRoomSession, type RoomSessionSnapshot } from './multiplayer/roomService.ts';
import { countdownSecondsLeft } from './multiplayer/raceLogic.ts';
import {
  CHALLENGE_STORAGE_KEY,
  applyCleanLanding,
  applyMissionChallenge,
  dailyChallengeFor,
  emptyChallengeStore,
  parseChallengeStore,
  sameChallenge,
  serializeChallengeStore,
  type ChallengeStore,
} from './sim/challenges.ts';
import { VollgasDealer } from './hud/VollgasDealer.tsx';
import { VollgasWerkstatt } from './hud/VollgasWerkstatt.tsx';
import {
  GARAGE_STORAGE_KEY,
  buyVehicle,
  emptyGarage,
  ownsVehicle,
  parseGarage,
  selectVehicle,
  serializeGarage,
  type Garage,
} from './sim/garage.ts';
import { formatTopSpeed } from './sim/vehicles.ts';
import { isWetMood, parseWeatherFields, weatherToStorage } from './sim/weather.ts';
import {
  TUNING_LABEL,
  TUNING_STORAGE_KEY,
  buyPaint,
  buyUpgrade,
  emptyTuning,
  paintOption,
  parseTuning,
  serializeTuning,
  tuningFor,
  type TuningCategory,
  type TuningStore,
} from './sim/tuning.ts';
import {
  DAMAGE_STORAGE_KEY,
  emptyDamageStore,
  parseDamageStore,
  repairVehicle,
  serializeDamageStore,
  type DamageStore,
} from './sim/damage.ts';
import {
  PROGRESS_STORAGE_KEY,
  applyMissionResult,
  dailyMissionFor,
  dateKey,
  formatMoney,
  getMission,
  parseProgress,
  serializeProgress,
  totalStars,
  type FinishPayload,
  type Progress,
} from './sim/missions.ts';
import {
  CHAMPIONSHIP_STORAGE_KEY,
  applyLeagueRace,
  canStartLeagueRace,
  emptyChampionshipStore,
  parseChampionshipStore,
  serializeChampionshipStore,
  type ChampionshipOutcome,
  type ChampionshipStore,
  type LeagueId,
} from './sim/championship.ts';
import { TouchControls } from './hud/TouchControls.tsx';
import type { NpcReward } from './sim/npcs.ts';
import { fuelProfile, rangeKm, refuelPlan, type StationNearInfo } from './sim/fuel.ts';
import './vollgas.css';
import { SpeedLines } from './hud/SpeedLines.tsx';
import type { CameraMode } from './sim/camera.ts';
import { loadBindings, saveBindings, type ControlBindings } from './controls/input.ts';
import {
  DEFAULT_VEHICLE_ID,
  getVehicle,
  parseMoodId,
  parseVehicleId,
  type MoodId,
  type VehicleId,
} from './sim/vehicles.ts';

interface StoredVollgasState {
  vehicleId: VehicleId;
  mood: MoodId;
  muted: boolean;
  volume: number;
  dynamic: boolean;
  reduced: boolean;
  assist: boolean;
}

function readStoredState(): StoredVollgasState {
  // Abendlicht ist die Standard-Stimmung; ein alter Speicherstand mit "day" bleibt gültig.
  const fallback: StoredVollgasState = { vehicleId: DEFAULT_VEHICLE_ID, mood: 'evening', muted: false, volume: 0.8, dynamic: false, reduced: false, assist: true };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(VOLLGAS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { vehicleId?: string; mood?: string; muted?: boolean; volume?: number; dynamic?: boolean; reduced?: boolean; assist?: boolean };
    const weather = parseWeatherFields(parsed, 'evening');
    return {
      vehicleId: parseVehicleId(parsed.vehicleId),
      mood: parseMoodId(parsed.mood, weather.mood),
      muted: parsed.muted === true,
      volume: typeof parsed.volume === 'number' && Number.isFinite(parsed.volume) ? Math.min(1, Math.max(0, parsed.volume)) : 0.8,
      dynamic: weather.dynamic,
      reduced: parsed.reduced === true,
      assist: parsed.assist !== false,
    };
  } catch {
    return fallback;
  }
}

function readProgress(): Progress {
  if (typeof window === 'undefined') return { money: 0, best: {} };
  try {
    return parseProgress(window.localStorage.getItem(PROGRESS_STORAGE_KEY));
  } catch {
    return { money: 0, best: {} };
  }
}

function readChallenge(today: string): ChallengeStore {
  if (typeof window === 'undefined') return emptyChallengeStore(today);
  try {
    return parseChallengeStore(window.localStorage.getItem(CHALLENGE_STORAGE_KEY), today);
  } catch {
    return emptyChallengeStore(today);
  }
}

interface GameToast {
  id: number;
  kind: 'success' | 'fail' | 'info';
  title: string;
  text: string;
  record?: boolean;
}

function readGarage(): Garage {
  if (typeof window === 'undefined') return emptyGarage();
  try {
    return parseGarage(window.localStorage.getItem(GARAGE_STORAGE_KEY));
  } catch {
    return emptyGarage();
  }
}

function readTuning(): TuningStore {
  if (typeof window === 'undefined') return emptyTuning();
  try {
    return parseTuning(window.localStorage.getItem(TUNING_STORAGE_KEY));
  } catch {
    return emptyTuning();
  }
}

function readDamage(): DamageStore {
  if (typeof window === 'undefined') return emptyDamageStore();
  try {
    return parseDamageStore(window.localStorage.getItem(DAMAGE_STORAGE_KEY));
  } catch {
    return emptyDamageStore();
  }
}

function readChampionship(): ChampionshipStore {
  if (typeof window === 'undefined') return emptyChampionshipStore();
  try {
    return parseChampionshipStore(window.localStorage.getItem(CHAMPIONSHIP_STORAGE_KEY));
  } catch {
    return emptyChampionshipStore();
  }
}

function makeFallbackSnapshot(vehicleId: VehicleId, mood: MoodId): VollgasSnapshot {
  const vehicle = getVehicle(vehicleId);
  return {
    version: VOLLGAS_VERSION,
    vehicleId,
    vehicleName: vehicle.name,
    kind: vehicle.kind,
    speedKmh: 0,
    gear: 1,
    gearLabel: '1',
    rpmNorm: 0,
    throttle: 0,
    brake: 0,
    surface: 'road',
    cameraMode: 'chase',
    cameraLabel: 'Verfolger',
    mood,
    dynamic: false,
    timeOfDay: 0,
    rain: isWetMood(mood),
    flash: 0,
    skidding: false,
    wheelie: false,
    paused: true,
    drawCalls: 0,
    triangles: 0,
    fps: 0,
    pixelRatio: 1,
    renderMs: 0,
    mission: null,
    missionTarget: null,
    race: null,
    raceResult: null,
    multiplayerRace: null,
    freeRideCombo: 0,
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    dealer: { distance: 0, bearing: 0, near: false, target: false },
    workshop: { distance: 0, bearing: 0, near: false },
    testDrive: null,
    fuel: { electric: false, liters: fuelProfile(vehicle).capacity, capacity: fuelProfile(vehicle).capacity, percent: 100, rangeKm: Math.round(rangeKm(vehicle, fuelProfile(vehicle).capacity)), baseConsumption: fuelProfile(vehicle).base, low: false, empty: false, kmTotal: 0, kmRewardMeters: 0, kwh: 0, capacityKwh: 0, consumptionKwh100: 0, regen: false, charging: false, chargingProgress: 0 },
    station: null,
    chargingStation: null,
    police: { level: 0, maxLevel: 5, heat: 0, heatPercent: 0, chaseUnits: 0, totalUnits: 0, helicopter: false, seen: false, unseen: 0, grace: 0, bust: 0, message: null, messageKey: 0, sirenDistance: null },
    npcNear: null,
    npcDialog: null,
    damage: { condition: 100, level: 'none', powerFactor: 1, maxSpeedFactor: 1, steerFactor: 1, smoke: 0, stalled: false, stuttering: false },
  };
}

function detectTouch(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse || (navigator.maxTouchPoints ?? 0) > 0;
}

function LoadingOverlay({ progress, error }: { progress: number; error: string | null }) {
  return (
    <div
      data-testid="vollgas-loading"
      className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-[radial-gradient(circle_at_50%_35%,#1c1408_0%,#080a0d_62%)] px-6 text-center"
    >
      <div className="flex items-center gap-2.5">
        <span className="font-display text-4xl font-extrabold italic tracking-tight text-white sm:text-5xl">
          VOLLGAS
        </span>
        <span className="rounded-md border border-amber-300/50 bg-amber-300/15 px-2 py-1 font-mono text-xs font-black text-amber-200">
          {VOLLGAS_VERSION}
        </span>
      </div>

      {error ? (
        <>
          <p className="max-w-sm text-sm leading-relaxed text-rose-100">{error}</p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-4 py-2.5 text-sm font-extrabold text-[#1a1206]"
            >
              <RefreshCw className="h-4 w-4" /> Neu laden
            </button>
            <a
              href="/"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-extrabold text-white/85"
            >
              <ArrowLeft className="h-4 w-4" /> Zurück zum Portal
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-amber-200/85">
            Strecke, Himmel und Fahrzeuge werden geladen
          </p>
          <div className="h-1.5 w-56 max-w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400 transition-[width] duration-200"
              style={{ width: `${Math.max(5, Math.round(progress * 100))}%` }}
            />
          </div>
          <p className="font-mono text-xs text-white/55">{Math.round(progress * 100)} %</p>
        </>
      )}
    </div>
  );
}

/** Spielseite /vollgas: Canvas, Engine, HUD, Menü, Touch-Steuerung. */
export default function VollgasPage() {
  const initialRef = useRef<StoredVollgasState | null>(null);
  if (!initialRef.current) initialRef.current = readStoredState();
  const initial = initialRef.current;
  const initialGarageRef = useRef<Garage | null>(null);
  if (!initialGarageRef.current) initialGarageRef.current = readGarage();
  const initialTuningRef = useRef<TuningStore | null>(null);
  if (!initialTuningRef.current) initialTuningRef.current = readTuning();
  const initialDamageRef = useRef<DamageStore | null>(null);
  if (!initialDamageRef.current) initialDamageRef.current = readDamage();

  const pageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<VollgasEngine | null>(null);
  const input = useMemo(() => new DriveInput(), []);
  const mpSessionRef = useRef<ReturnType<typeof createVollgasRoomSession> | null>(null);
  if (!mpSessionRef.current) mpSessionRef.current = createVollgasRoomSession();
  const mpSession = mpSessionRef.current;

  const [vehicleId, setVehicleId] = useState<VehicleId>(initialGarageRef.current.active);
  const [mood, setMood] = useState<MoodId>(initial.mood);
  const [dynamic, setDynamic] = useState(initial.dynamic);
  const [reduced, setReduced] = useState(initial.reduced);
  const [assist, setAssist] = useState(initial.assist);
  const [snapshot, setSnapshot] = useState<VollgasSnapshot>(() => makeFallbackSnapshot(initialGarageRef.current!.active, initial.mood));
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const progressRef = useRef<Progress | null>(null);
  if (!progressRef.current) progressRef.current = readProgress();
  const [save, setSave] = useState<Progress>(progressRef.current);
  const championshipRef = useRef<ChampionshipStore | null>(null);
  if (!championshipRef.current) championshipRef.current = readChampionship();
  const [championship, setChampionship] = useState<ChampionshipStore>(championshipRef.current);
  const [championshipOutcome, setChampionshipOutcome] = useState<ChampionshipOutcome | null>(null);
  const challengeRef = useRef<ChallengeStore | null>(null);
  if (!challengeRef.current) challengeRef.current = readChallenge(dateKey(new Date()));
  const [challenge, setChallenge] = useState<ChallengeStore>(challengeRef.current);
  const garageRef = useRef<Garage>(initialGarageRef.current);
  const [garage, setGarage] = useState<Garage>(initialGarageRef.current);
  const [dealerOpen, setDealerOpen] = useState(false);
  const [dealerNotice, setDealerNotice] = useState<string | null>(null);
  const tuningRef = useRef<TuningStore>(initialTuningRef.current);
  const [tuning, setTuning] = useState<TuningStore>(initialTuningRef.current);
  const damageRef = useRef<DamageStore>(initialDamageRef.current);
  const [damage, setDamage] = useState<DamageStore>(initialDamageRef.current);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [workshopNotice, setWorkshopNotice] = useState<string | null>(null);
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [missionOutcome, setMissionOutcome] = useState<MissionOutcome | null>(null);
  const [toast, setToast] = useState<GameToast | null>(null);
  const [kmReward, setKmReward] = useState<{ id: number; amount: number; km: number } | null>(null);
  const [caughtFine, setCaughtFine] = useState<{ id: number; fine: number; level: number } | null>(null);
  const dailyId = useMemo(() => dailyMissionFor(dateKey(new Date())).id, []);
  const [error, setError] = useState<string | null>(null);
  // Kein Startbildschirm: nach dem Laden sitzt Max direkt im Auto und kann fahren.
  const [menuMode, setMenuMode] = useState<VollgasMenuMode | null>(null);
  const [garageOpen, setGarageOpen] = useState(false);
  const [muted, setMuted] = useState(initial.muted);
  const [volume, setVolume] = useState(initial.volume);
  const [bindings, setBindings] = useState<ControlBindings>(() => loadBindings());
  const [touch, setTouch] = useState<boolean>(() => detectTouch());
  const [tiltOn, setTiltOn] = useState(false);
  const [tiltPossible, setTiltPossible] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [mpOpen, setMpOpen] = useState(false);
  const [mpSnap, setMpSnap] = useState<RoomSessionSnapshot>(() => mpSession.getSnapshot());
  const mpOpenRef = useRef(mpOpen);
  mpOpenRef.current = mpOpen;
  const mpSnapRef = useRef(mpSnap);
  mpSnapRef.current = mpSnap;
  const mpRaceStartedRef = useRef<string | null>(null);
  const mpFinishSentRef = useRef<string | null>(null);
  useEffect(() => mpSession.subscribe(setMpSnap), [mpSession]);

  const menuModeRef = useRef<VollgasMenuMode | null>(menuMode);
  menuModeRef.current = menuMode;
  const missionsOpenRef = useRef(missionsOpen);
  missionsOpenRef.current = missionsOpen;
  const dealerOpenRef = useRef(dealerOpen);
  dealerOpenRef.current = dealerOpen;
  const workshopOpenRef = useRef(workshopOpen);
  workshopOpenRef.current = workshopOpen;
  const saveGarage = useCallback((next: Garage) => {
    garageRef.current = next;
    setGarage(next);
  }, []);
  const saveTuning = useCallback((next: TuningStore) => {
    tuningRef.current = next;
    setTuning(next);
  }, []);
  const saveDamage = useCallback((next: DamageStore) => {
    damageRef.current = next;
    setDamage(next);
  }, []);
  const saveChampionship = useCallback((next: ChampionshipStore) => {
    championshipRef.current = next;
    setChampionship(next);
  }, []);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const saveRef = useRef(save);
  saveRef.current = save;
  const garageOpenRef = useRef(garageOpen);
  garageOpenRef.current = garageOpen;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;
  const touchRef = useRef(touch);
  touchRef.current = touch;

  useEffect(() => {
    document.title = `${VOLLGAS_TITLE} ${VOLLGAS_VERSION} – FMPlays`;
  }, []);

  useEffect(() => {
    try {
      // Stimmung, Wetter (Regen) und Dynamisch-Schalter bleiben nach Neuladen erhalten.
      window.localStorage.setItem(VOLLGAS_STORAGE_KEY, JSON.stringify({ vehicleId, muted, volume, reduced, assist, ...weatherToStorage({ mood, dynamic }) }));
    } catch {
      // Speichern ist optional.
    }
  }, [vehicleId, mood, muted, volume, dynamic, reduced, assist]);

  // Geld und Bestzeiten in localStorage sichern.
  useEffect(() => {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save));
    } catch {
      // Speichern ist optional.
    }
  }, [save]);

  // v1.24: Tages-Challenge und Serie in localStorage sichern.
  useEffect(() => {
    try {
      window.localStorage.setItem(CHALLENGE_STORAGE_KEY, serializeChallengeStore(challenge));
    } catch {
      // Speichern ist optional.
    }
  }, [challenge]);

  // Garage (gekaufte Fahrzeuge und aktives Fahrzeug) in localStorage sichern.
  useEffect(() => {
    try {
      window.localStorage.setItem(GARAGE_STORAGE_KEY, serializeGarage(garage));
    } catch {
      // Speichern ist optional.
    }
  }, [garage]);

  // Tuning-Stände (pro Auto) in eigenem Schlüssel sichern.
  useEffect(() => {
    try {
      window.localStorage.setItem(TUNING_STORAGE_KEY, serializeTuning(tuning));
    } catch {
      // Speichern ist optional.
    }
  }, [tuning]);

  // v1.26: Schadensstände (pro Auto) in eigenem Schlüssel sichern.
  useEffect(() => {
    try {
      window.localStorage.setItem(DAMAGE_STORAGE_KEY, serializeDamageStore(damage));
    } catch {
      // Speichern ist optional.
    }
  }, [damage]);

  // v1.27: Meisterschaften (gefahrene Rennen, Punkte, Titel) in eigenem Schlüssel sichern.
  useEffect(() => {
    try {
      window.localStorage.setItem(CHAMPIONSHIP_STORAGE_KEY, serializeChampionshipStore(championship));
    } catch {
      // Speichern ist optional.
    }
  }, [championship]);

  // v1.31: Mehrspieler – eigene Position ~12-mal pro Sekunde senden und fremde Fahrer weich ins Bild setzen.
  useEffect(() => {
    if (!mpSnap.code || mpSnap.status !== 'connected') return;
    const send = () => {
      const s = snapshotRef.current;
      const paint = tuningFor(tuningRef.current, s.vehicleId).paint ?? null;
      const activeRace = mpSnapRef.current.race;
      const mpr = s.multiplayerRace;
      const racePayload = mpr && activeRace && activeRace.phase !== 'lobby' && mpr.routeId === activeRace.routeId && activeRace.racers.some((racer) => racer.id === mpSession.selfId)
        ? {
            raceId: activeRace.raceId,
            lap: mpr.lap,
            laps: mpr.laps,
            progress: mpr.progress,
            finished: mpr.finished,
            finishTimeMs: mpr.finishTime !== null ? Math.max(0, Math.round(mpr.finishTime * 1000)) : null,
          }
        : undefined;
      mpSession.sendPosition({
        x: s.playerX,
        z: s.playerZ,
        yaw: s.playerYaw,
        vehicleId: s.vehicleId,
        paint,
        speed: s.speedKmh / 3.6,
        brake: s.brake > 0.1,
        ...(racePayload ? { race: racePayload } : {}),
      });
    };
    send();
    const timer = window.setInterval(send, 83);
    return () => window.clearInterval(timer);
  }, [mpSnap.code, mpSnap.status, mpSession]);

  useEffect(() => {
    if (!mpSnap.code) {
      engineRef.current?.setRemotePlayers([]);
      return;
    }
    const timer = window.setInterval(() => {
      engineRef.current?.setRemotePlayers(mpSession.getRemotePlayers(Date.now()));
    }, 50);
    return () => {
      window.clearInterval(timer);
      engineRef.current?.setRemotePlayers([]);
    };
  }, [mpSnap.code, mpSession]);

  // v1.33: Mehrspieler-Rennen – Engine bei Countdown-Start starten, bei Lobby/Ende wieder stoppen.
  const mpRaceId = mpSnap.race?.raceId ?? null;
  const mpRacePhase = mpSnap.race?.phase ?? null;
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const active = mpSnapRef.current.race;
    if (!active || active.phase === 'lobby') {
      if (mpRaceStartedRef.current) {
        mpRaceStartedRef.current = null;
        engine.stopMultiplayerRace();
      }
      return;
    }
    // v1.34: Wer während eines laufenden Rennens dazukam, ist Zuschauer und startet keine Engine.
    const spectator = !active.racers.some((racer) => racer.id === mpSession.selfId);
    if (spectator) {
      if (mpRaceStartedRef.current) {
        mpRaceStartedRef.current = null;
        engine.stopMultiplayerRace();
      }
      return;
    }
    if (active.phase !== 'countdown' && active.phase !== 'running') return;
    if (mpRaceStartedRef.current === active.raceId) return;
    mpRaceStartedRef.current = active.raceId;
    const mine = mpSnapRef.current.members.find((member) => member.id === mpSession.selfId);
    const countdownSeconds = active.phase === 'countdown' ? countdownSecondsLeft(active.countdownEndsAt, Date.now()) : 0.5;
    engine.startMultiplayerRace({ routeId: active.routeId, laps: active.laps, slot: mine?.slot ?? 0, countdownSeconds });
    setMpOpen(false);
    setGarageOpen(false);
    setMissionsOpen(false);
    setDealerOpen(false);
    setWorkshopOpen(false);
    setMenuMode(null);
    engine.startAudio();
    engine.setPaused(false);
  }, [mpRaceId, mpRacePhase, mpSession]);

  // v1.33: Eigene Zielzeit einmal je Rennen in den Raum und in die Tabelle schreiben.
  useEffect(() => {
    const mpr = snapshot.multiplayerRace;
    const active = mpSnap.race;
    if (!mpr || !active || active.phase === 'lobby' || mpRaceStartedRef.current !== active.raceId) return;
    if (!active.racers.some((racer) => racer.id === mpSnap.selfId)) return;
    if (!mpr.finished || mpr.finishTime === null) return;
    if (mpFinishSentRef.current === active.raceId) return;
    mpFinishSentRef.current = active.raceId;
    void mpSession.finishRace({
      timeMs: Math.max(0, Math.round(mpr.finishTime * 1000)),
      laps: mpr.laps,
      routeId: mpr.routeId,
    });
  }, [snapshot.multiplayerRace, mpSnap.race, mpSession]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!kmReward) return;
    const timer = window.setTimeout(() => setKmReward(null), 4500);
    return () => window.clearTimeout(timer);
  }, [kmReward]);

  useEffect(() => {
    if (!caughtFine) return;
    const timer = window.setTimeout(() => setCaughtFine(null), 3000);
    return () => window.clearTimeout(timer);
  }, [caughtFine]);

  const commitSave = useCallback((next: Progress) => {
    progressRef.current = next;
    setSave(next);
  }, []);

  const showToast = useCallback((next: Omit<GameToast, 'id'>) => {
    setToast({ ...next, id: Date.now() });
  }, []);

  const commitChallenge = useCallback((next: ChallengeStore) => {
    challengeRef.current = next;
    setChallenge(next);
  }, []);

  const handleCleanLanding = useCallback(() => {
    const today = dateKey(new Date());
    const current = challengeRef.current ?? emptyChallengeStore(today);
    const step = applyCleanLanding(current, today);
    if (!sameChallenge(current, step.store)) commitChallenge(step.store);
    if (step.completed) {
      const progress = progressRef.current ?? { money: 0, best: {} };
      commitSave({ ...progress, money: progress.money + step.reward });
      const def = dailyChallengeFor(today);
      showToast({
        kind: 'success',
        title: 'Tages-Challenge geschafft',
        text: `${def.title} · +${step.reward} € · Serie ${step.store.streak} ${step.store.streak === 1 ? 'Tag' : 'Tage'}`,
      });
    }
  }, [commitChallenge, commitSave, showToast]);

  const handleMissionFinished = useCallback(
    (res: FinishPayload) => {
      if (res.reason === 'Abgebrochen') return;
      // v1.27: Meisterschafts-Rennen zählen für die Liga, nicht für die Auftragsliste.
      if (res.championship && res.place) {
        const { leagueId, raceIndex } = res.championship;
        const leagueResult = applyLeagueRace(championshipRef.current ?? emptyChampionshipStore(), leagueId, raceIndex, {
          place: res.place,
          timeUsed: res.timeUsed ?? 0,
          order: res.order,
        });
        if (!leagueResult.ok) return;
        saveChampionship(leagueResult.store);
        if (leagueResult.bonus > 0) {
          const current = progressRef.current ?? { money: 0, best: {} };
          commitSave({ ...current, money: current.money + leagueResult.bonus });
        }
        const league = leagueResult.league;
        setMissionOutcome(null);
        setChampionshipOutcome({
          leagueId,
          leagueName: league.name,
          raceIndex,
          raceName: league.races[raceIndex]?.name ?? `Rennen ${raceIndex + 1}`,
          place: leagueResult.record?.place ?? res.place,
          timeUsed: res.timeUsed ?? 0,
          points: leagueResult.points,
          totalPoints: leagueResult.totalPoints,
          standings: leagueResult.standings,
          completed: leagueResult.completed,
          champion: leagueResult.champion,
          title: league.title,
          titleAwarded: leagueResult.titleAwarded,
          bonus: leagueResult.bonus,
          nextRaceIndex: leagueResult.nextRaceIndex,
        });
        if (leagueResult.titleAwarded) {
          showToast({
            kind: 'success',
            title: `Meistertitel: ${league.title}`,
            text: `+${formatMoney(leagueResult.bonus)} € · ${leagueResult.totalPoints} Punkte · Eintrag in der Bestenliste`,
          });
        }
        return;
      }
      const def = getMission(res.missionId);
      if (!def) return;
      const daily = res.daily === true;
      const today = dateKey(new Date());
      const applied = applyMissionResult(progressRef.current ?? { money: 0, best: {} }, def, res, daily);
      const currentChallenge = challengeRef.current ?? emptyChallengeStore(today);
      const challengeStep = applyMissionChallenge(currentChallenge, today, def, res);
      if (!sameChallenge(currentChallenge, challengeStep.store)) commitChallenge(challengeStep.store);
      const finalProgress = challengeStep.completed
        ? { ...applied.progress, money: applied.progress.money + challengeStep.reward }
        : applied.progress;
      if (def.type === 'escape' || def.type === 'courier' || (def.type === 'stunt' && def.stuntMode !== undefined)) {
        setMissionOutcome({
          missionId: def.id,
          name: def.name,
          type: def.type,
          success: res.success,
          stars: res.stars,
          reward: applied.reward,
          record: applied.record,
          timeUsed: res.timeUsed ?? 0,
          remaining: res.remaining,
          reason: res.reason,
          stuntMode: def.stuntMode,
          distance: res.distance,
          points: res.points,
          jumps: def.requiredJumps,
          minFlightTime: def.minFlightTime,
        });
      }
      if (res.success) {
        commitSave(finalProgress);
        const value =
          def.type === 'drift'
            ? `${res.points ?? 0} Punkte`
            : def.type === 'stunt'
              ? def.stuntMode === 'airshow'
                ? `${res.points ?? 0} Punkte`
                : `${(res.distance ?? 0).toFixed(1).replace('.', ',')} m`
              : def.type === 'rennen'
                ? `${res.place ?? 4}. Platz · ${(res.timeUsed ?? 0).toFixed(2).replace('.', ',')} s`
                : `${(res.timeUsed ?? 0).toFixed(2).replace('.', ',')} s`;
        showToast({
          kind: 'success',
          title: def.type === 'rennen' ? `Rennen beendet: ${def.name}` : `Geschafft: ${def.name}`,
          text: `+${applied.reward} € · ${res.stars} ★ · ${value}${applied.record ? ' · Neuer Rekord!' : ''}${challengeStep.completed ? ` · Challenge +${challengeStep.reward} €` : ''}`,
          record: applied.record,
        });
      } else {
        showToast({ kind: 'fail', title: 'Nicht geschafft', text: `${def.name}: ${res.reason ?? 'Fehlschlag'} · kein Geld` });
      }
    },
    [commitChallenge, commitSave, saveChampionship, showToast],
  );

  const handleFreeRideBank = useCallback(
    (amount: number) => {
      const current = progressRef.current ?? { money: 0, best: {} };
      commitSave({ ...current, money: current.money + amount });
      showToast({ kind: 'info', title: 'Freie Fahrt eingelöst', text: `Combo in Geld umgewandelt: +${amount} €` });
    },
    [commitSave, showToast],
  );

  const handleKmReward = useCallback(
    (amount: number, km: number) => {
      const current = progressRef.current ?? { money: 0, best: {} };
      commitSave({ ...current, money: current.money + amount });
      setKmReward({ id: Date.now() + Math.random(), amount, km });
    },
    [commitSave],
  );

  const handleCaught = useCallback(
    (fine: number, level: number) => {
      const current = progressRef.current ?? { money: 0, best: {} };
      commitSave({ ...current, money: Math.max(0, current.money - Math.max(0, fine)) });
      setCaughtFine({ id: Date.now() + Math.random(), fine, level });
    },
    [commitSave],
  );

  const handleRefuel = useCallback(
    (liters: number, price: number) => {
      const current = progressRef.current ?? { money: 0, best: {} };
      const cost = Math.ceil(liters * price - 1e-9);
      if (liters <= 0.04) {
        showToast({ kind: 'info', title: 'Tank ist voll', text: 'Es passt nichts mehr hinein.' });
        return;
      }
      if (current.money < cost) {
        showToast({ kind: 'fail', title: 'Nicht genug Geld', text: `Tanken kostet ${cost} €, du hast ${current.money} €.` });
        return;
      }
      commitSave({ ...current, money: current.money - cost });
      engineRef.current?.refuel(liters);
      showToast({ kind: 'info', title: 'Getankt', text: `${liters.toFixed(1).replace('.', ',')} L für ${cost} €` });
    },
    [commitSave, showToast],
  );

  const handleCharge = useCallback(
    (stationId: string, kwhToFill: number, cost: number) => {
      const current = progressRef.current ?? { money: 0, best: {} };
      if (kwhToFill <= 0.1) {
        showToast({ kind: 'info', title: 'Akku ist voll', text: 'Es passt nichts mehr hinein.' });
        return;
      }
      if (current.money < cost) {
        showToast({ kind: 'fail', title: 'Nicht genug Geld', text: `Laden kostet ${cost} €, du hast ${current.money} €.` });
        return;
      }
      commitSave({ ...current, money: current.money - cost });
      engineRef.current?.startCharge(stationId, kwhToFill);
      showToast({ kind: 'info', title: 'Laden gestartet', text: `${kwhToFill.toFixed(1).replace('.', ',')} kWh für ${cost} €` });
    },
    [commitSave, showToast],
  );

  const handleNpcReward = useCallback(
    (reward: NpcReward) => {
      if (reward.kind === 'money' && reward.amount) {
        const current = progressRef.current ?? { money: 0, best: {} };
        commitSave({ ...current, money: current.money + reward.amount });
        showToast({ kind: 'success', title: 'Trinkgeld', text: `+${reward.amount} € von einem netten Gespräch.` });
      } else {
        showToast({ kind: 'info', title: 'Tipp', text: reward.text });
      }
    },
    [commitSave, showToast],
  );

  const handleTestDriveEnd = useCallback(
    (info: { vehicleId: VehicleId; reason: 'time' | 'returned' | 'manual'; returnedTo: VehicleId }) => {
      const tested = getVehicle(info.vehicleId).name;
      const back = getVehicle(info.returnedTo).name;
      const why = info.reason === 'time' ? 'Zeit vorbei' : info.reason === 'returned' ? 'Zurück am Hof' : 'Beendet';
      showToast({ kind: 'info', title: 'Probefahrt beendet', text: `${why}: ${tested} zurück, du fährst wieder ${back}` });
    },
    [showToast],
  );

  const handleDamageChange = useCallback((next: DamageStore) => saveDamage(next), [saveDamage]);
  const engineCbRef = useRef({ finished: handleMissionFinished, clean: handleCleanLanding, freeBank: handleFreeRideBank, testEnd: handleTestDriveEnd, kmReward: handleKmReward, caught: handleCaught, npcReward: handleNpcReward, damage: handleDamageChange });
  engineCbRef.current = { finished: handleMissionFinished, clean: handleCleanLanding, freeBank: handleFreeRideBank, testEnd: handleTestDriveEnd, kmReward: handleKmReward, caught: handleCaught, npcReward: handleNpcReward, damage: handleDamageChange };

  useEffect(() => {
    const detect = () => setTouch(detectTouch());
    const query = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    query?.addEventListener?.('change', detect);
    window.addEventListener('touchstart', detect, { once: true, passive: true });
    setTiltPossible(tiltAvailable());
    return () => {
      query?.removeEventListener?.('change', detect);
      window.removeEventListener('touchstart', detect);
    };
  }, []);

  useEffect(() => {
    const supported =
      typeof document !== 'undefined' &&
      document.fullscreenEnabled === true &&
      typeof pageRef.current?.requestFullscreen === 'function';
    setFullscreenSupported(supported);
    const handleChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleChange);
    handleChange();
    return () => document.removeEventListener('fullscreenchange', handleChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch((err) => console.warn('[Vollgas] Vollbild beenden fehlgeschlagen:', err));
      return;
    }
    const target = pageRef.current ?? document.documentElement;
    if (typeof target.requestFullscreen !== 'function') return;
    void target.requestFullscreen().catch((err) => console.warn('[Vollgas] Vollbild starten fehlgeschlagen:', err));
  }, []);

  const handleStart = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.startAudio();
    engine.setPaused(false);
    setMenuMode(null);
    setGarageOpen(false);
  }, []);

  const handleOpenPause = useCallback(() => {
    const engine = engineRef.current;
    engine?.bankFreeRide();
    engine?.setPaused(true);
    input.reset();
    setGarageOpen(false);
    setMenuMode('pause');
  }, [input]);

  const handleOpenMissions = useCallback(() => {
    const engine = engineRef.current;
    engine?.bankFreeRide();
    engine?.setPaused(true);
    input.reset();
    setGarageOpen(false);
    setMissionsOpen(true);
  }, [input]);

  const closeMissions = useCallback(() => {
    setMissionsOpen(false);
    if (menuModeRef.current === null) {
      engineRef.current?.startAudio();
      engineRef.current?.setPaused(false);
    }
  }, []);

  const handleOpenMultiplayer = useCallback(() => {
    const engine = engineRef.current;
    engine?.bankFreeRide();
    engine?.setPaused(true);
    input.reset();
    setGarageOpen(false);
    setMpOpen(true);
  }, [input]);

  const closeMultiplayer = useCallback(() => {
    setMpOpen(false);
    if (menuModeRef.current === null) {
      engineRef.current?.startAudio();
      engineRef.current?.setPaused(false);
    }
  }, []);

  const handleMissionNavigate = useCallback(
    (id: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const def = getMission(id);
      if (!def || totalStars(saveRef.current) < def.requiredStars) return;
      engine.setMissionTarget(id, id === dailyId);
      engine.setDealerTarget(false);
      setMissionsOpen(false);
      engine.startAudio();
      engine.setPaused(false);
      setMenuMode(null);
    },
    [dailyId],
  );

  const handleMissionStartNow = useCallback(
    (id: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const def = getMission(id);
      if (!def || totalStars(saveRef.current) < def.requiredStars) return;
      setMissionOutcome(null);
      engine.startMission(id, id === dailyId);
      setMissionsOpen(false);
      engine.startAudio();
      engine.setPaused(false);
      setMenuMode(null);
    },
    [dailyId],
  );

  const handleStartLeagueRace = useCallback((leagueId: LeagueId, raceIndex: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    const stars = totalStars(saveRef.current);
    if (!canStartLeagueRace(championshipRef.current ?? emptyChampionshipStore(), leagueId, raceIndex, stars)) return;
    setChampionshipOutcome(null);
    setMissionOutcome(null);
    engine.startChampionshipRace(leagueId, raceIndex);
    setMissionsOpen(false);
    engine.startAudio();
    engine.setPaused(false);
    setMenuMode(null);
  }, []);

  const handleNextChampionshipRace = useCallback(() => {
    const outcome = championshipOutcome;
    const engine = engineRef.current;
    if (!outcome || outcome.completed || !engine) return;
    const next = outcome.raceIndex + 1;
    const stars = totalStars(saveRef.current);
    if (!canStartLeagueRace(championshipRef.current ?? emptyChampionshipStore(), outcome.leagueId, next, stars)) return;
    setChampionshipOutcome(null);
    engine.startChampionshipRace(outcome.leagueId, next);
    engine.startAudio();
    engine.setPaused(false);
    setMenuMode(null);
  }, [championshipOutcome]);

  const handleLeaveChampionship = useCallback(() => {
    setChampionshipOutcome(null);
    engineRef.current?.abortMission();
  }, []);

  const handleAbortMission = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setMissionOutcome(null);
    setChampionshipOutcome(null);
    const active = snapshotRef.current.mission;
    const race = snapshotRef.current.race;
    if (active) {
      engine.abortMission();
      showToast({ kind: 'info', title: 'Auftrag abgebrochen', text: `${active.name}: kein Geld, kein Eintrag` });
    } else if (race) {
      engine.abortMission();
      showToast({ kind: 'info', title: 'Rennen abgebrochen', text: `${race.routeName}: kein Geld, kein Eintrag` });
    } else {
      engine.setMissionTarget(null);
    }
  }, [showToast]);

  const handleRestartMissionOutcome = useCallback(() => {
    const outcome = missionOutcome;
    if (!outcome) return;
    setMissionOutcome(null);
    engineRef.current?.startMission(outcome.missionId, outcome.missionId === dailyId);
    engineRef.current?.startAudio();
    setMenuMode(null);
  }, [missionOutcome, dailyId]);

  const handleLeaveMissionOutcome = useCallback(() => setMissionOutcome(null), []);

  const handleSelectVehicle = useCallback(
    (id: VehicleId) => {
      if (!ownsVehicle(garageRef.current!, id)) return;
      const next = selectVehicle(garageRef.current!, id);
      if (next !== garageRef.current) saveGarage(next);
      setVehicleId(id);
      engineRef.current?.setVehicle(id);
    },
    [saveGarage],
  );

  const closeDealer = useCallback(() => {
    setDealerOpen(false);
    setDealerNotice(null);
    engineRef.current?.setDealerTarget(false);
    if (menuModeRef.current === null) {
      engineRef.current?.startAudio();
      engineRef.current?.setPaused(false);
    }
  }, []);

  const handleOpenDealer = useCallback(() => {
    if (!snapshotRef.current.dealer.near) return;
    const engine = engineRef.current;
    engine?.bankFreeRide();
    engine?.setPaused(true);
    engine?.setDealerTarget(false);
    input.reset();
    setGarageOpen(false);
    setDealerNotice(null);
    setDealerOpen(true);
  }, [input]);

  const handleToggleDealerTarget = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !snapshotRef.current.dealer.target;
    if (next) engine.setMissionTarget(null);
    engine.setDealerTarget(next);
  }, []);

  const handleBuyVehicle = useCallback(
    (id: VehicleId) => {
      const currentGarage = garageRef.current ?? emptyGarage();
      const current = progressRef.current ?? { money: 0, best: {} };
      const currentMoney = current.money;
      const currentStars = totalStars(current);
      const result = buyVehicle(currentGarage, currentMoney, id, currentStars);
      if (!result.ok) {
        if (result.reason === 'not-enough-money') {
          setDealerNotice(`Nicht genug Geld. Es fehlen ${formatMoney(result.shortfall)} für den ${getVehicle(id).name}.`);
        } else if (result.reason === 'not-enough-stars') {
          const required = getVehicle(id).requiredStars ?? 0;
          setDealerNotice(`Nicht genug Sterne. Ab ${required} Sternen – du hast ${currentStars}.`);
        } else if (result.reason === 'owned') {
          setDealerNotice('Dieses Auto gehört dir schon.');
        }
        return;
      }
      commitSave({ ...current, money: result.money });
      saveGarage(result.garage);
      engineRef.current?.setVehicle(id);
      setVehicleId(id);
      setDealerNotice(null);
      showToast({
        kind: 'success',
        title: `Gekauft: ${getVehicle(id).name}`,
        text: `-${formatMoney(result.price)} · ${formatTopSpeed(getVehicle(id))} · ${getVehicle(id).ps} PS · jetzt dein Auto`,
      });
    },
    [commitSave, saveGarage, showToast],
  );

  const handleDealerTestDrive = useCallback(
    (id: VehicleId) => {
      const engine = engineRef.current;
      if (!engine || snapshotRef.current.testDrive) return;
      engine.startTestDrive(id);
      setDealerNotice(null);
      setDealerOpen(false);
      engine.startAudio();
      engine.setPaused(false);
      setMenuMode(null);
      const v = getVehicle(id);
      showToast({ kind: 'info', title: `Probefahrt: ${v.name}`, text: '45 s kostenlos. Endet auch, wenn du zum Hof zurückfährst.' });
    },
    [showToast],
  );

  const handleEndTestDrive = useCallback(() => {
    engineRef.current?.endTestDrive();
  }, []);

  const handleDealerDrive = useCallback(
    (id: VehicleId) => {
      handleSelectVehicle(id);
      closeDealer();
      if (menuModeRef.current !== null) {
        const engine = engineRef.current;
        engine?.startAudio();
        engine?.setPaused(false);
      }
      setMenuMode(null);
    },
    [closeDealer, handleSelectVehicle],
  );

  const handleToggleReduced = useCallback(() => {
    setReduced((prev) => !prev);
  }, []);

  const handleToggleAssist = useCallback(() => {
    setAssist((prev) => {
      const next = !prev;
      engineRef.current?.setSteeringAssist(next);
      return next;
    });
  }, []);

  const handleResetSettings = useCallback(() => {
    setMuted(false);
    engineRef.current?.setMuted(false);
    setDynamic(false);
    engineRef.current?.setDynamic(false);
    setReduced(false);
    setAssist(true);
    engineRef.current?.setSteeringAssist(true);
    if (input.tiltEnabled) {
      input.tiltEnabled = false;
      input.tiltRaw = 0;
      setTiltOn(false);
    }
  }, [input]);

  const handleOpenWorkshop = useCallback(() => {
    const engine = engineRef.current;
    engine?.bankFreeRide();
    engine?.setPaused(true);
    engine?.setDealerTarget(false);
    input.reset();
    setGarageOpen(false);
    setDealerOpen(false);
    setDealerNotice(null);
    setWorkshopNotice(null);
    setWorkshopOpen(true);
  }, [input]);

  const closeWorkshop = useCallback(() => {
    setWorkshopOpen(false);
    setWorkshopNotice(null);
    if (menuModeRef.current === null) {
      engineRef.current?.startAudio();
      engineRef.current?.setPaused(false);
    }
  }, []);

  const handleBuyUpgrade = useCallback(
    (category: TuningCategory) => {
      const currentGarage = garageRef.current ?? emptyGarage();
      const currentStore = tuningRef.current;
      const currentMoney = (progressRef.current ?? { money: 0, best: {} }).money;
      const result = buyUpgrade(currentStore, currentGarage.active, category, currentMoney);
      if (!result.ok) {
        if (result.reason === 'not-enough-money') {
          setWorkshopNotice(`Nicht genug Geld. Es fehlen ${formatMoney(result.shortfall)} für ${TUNING_LABEL[category]} Stufe ${tuningFor(currentStore, currentGarage.active)[category] + 1}.`);
        } else if (result.reason === 'max') {
          setWorkshopNotice(`${TUNING_LABEL[category]} ist schon auf der höchsten Stufe.`);
        }
        return;
      }
      const current = progressRef.current ?? { money: 0, best: {} };
      commitSave({ ...current, money: result.money });
      saveTuning(result.store);
      engineRef.current?.setTuning(result.store);
      setWorkshopNotice(null);
      showToast({
        kind: 'info',
        title: `${TUNING_LABEL[category]} Stufe ${result.level}`,
        text: `-${formatMoney(result.cost)} · wirkt sofort auf dein Auto`,
      });
    },
    [commitSave, saveTuning, showToast],
  );

  const handleBuyPaint = useCallback(
    (color: number) => {
      const currentGarage = garageRef.current ?? emptyGarage();
      const currentStore = tuningRef.current;
      const currentMoney = (progressRef.current ?? { money: 0, best: {} }).money;
      const result = buyPaint(currentStore, currentGarage.active, color, currentMoney);
      if (!result.ok) {
        if (result.reason === 'not-enough-money') {
          setWorkshopNotice(`Nicht genug Geld. Es fehlen ${formatMoney(result.shortfall)} für den neuen Lack.`);
        } else if (result.reason === 'same') {
          setWorkshopNotice('Diese Farbe ist schon drauf.');
        }
        return;
      }
      const current = progressRef.current ?? { money: 0, best: {} };
      commitSave({ ...current, money: result.money });
      saveTuning(result.store);
      engineRef.current?.setTuning(result.store);
      setWorkshopNotice(null);
      showToast({
        kind: 'info',
        title: `Lack: ${paintOption(result.paint)?.name ?? 'Neue Farbe'}`,
        text: `-${formatMoney(result.cost)} · lackiert und gespeichert`,
      });
    },
    [commitSave, saveTuning, showToast],
  );

  const handleRepair = useCallback(() => {
    const currentGarage = garageRef.current ?? emptyGarage();
    const currentMoney = (progressRef.current ?? { money: 0, best: {} }).money;
    const result = repairVehicle(damageRef.current, currentGarage.active, currentMoney);
    if (!result.ok) {
      if (result.reason === 'not-enough-money') {
        setWorkshopNotice(`Nicht genug Geld. Es fehlen ${formatMoney(result.shortfall)} für die Reparatur.`);
      } else if (result.reason === 'not-needed') {
        setWorkshopNotice('Dein Auto ist schon in Bestzustand (100 %).');
      }
      return;
    }
    const current = progressRef.current ?? { money: 0, best: {} };
    commitSave({ ...current, money: result.money });
    saveDamage(result.store);
    engineRef.current?.setDamage(result.store);
    setWorkshopNotice(null);
    const vehicleName = getVehicle(currentGarage.active).name;
    showToast({
      kind: 'success',
      title: 'Reparatur abgeschlossen',
      text: `-${formatMoney(result.cost)} · ${vehicleName} wieder 100 % · kein Qualm mehr`,
    });
  }, [commitSave, saveDamage, showToast]);

  const handleSelectMood = useCallback((next: MoodId) => {
    // Eine feste Stimmung schaltet die dynamische Tageszeit aus.
    setDynamic(false);
    setMood(next);
    engineRef.current?.setMood(next);
  }, []);

  const handleToggleDynamic = useCallback(() => {
    setDynamic((prev) => {
      const next = !prev;
      engineRef.current?.setDynamic(next);
      return next;
    });
  }, []);

  const handleCycleCamera = useCallback(() => {
    if (menuModeRef.current !== null) return;
    engineRef.current?.cycleCamera();
  }, []);

  const handleToggleGarage = useCallback(() => {
    if (menuModeRef.current !== null) return;
    setGarageOpen((open) => !open);
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !mutedRef.current;
    setMuted(next);
    engineRef.current?.setMuted(next);
    // Diese Berührung gleich zum Fortsetzen des AudioContext nutzen, falls er noch schläft.
    engineRef.current?.startAudio();
  }, []);

  const handleVolume = useCallback((next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    setVolume(clamped);
    engineRef.current?.setVolume(clamped);
    engineRef.current?.startAudio();
  }, []);

  const handleBindings = useCallback((next: ControlBindings) => {
    setBindings(next);
    input.setBindings(next);
    saveBindings(next);
  }, [input]);

  const handleToggleTilt = useCallback(async () => {
    if (input.tiltEnabled) {
      input.tiltEnabled = false;
      input.tiltRaw = 0;
      setTiltOn(false);
      return;
    }
    const granted = await requestTiltPermission();
    input.tiltEnabled = granted;
    input.tiltRaw = 0;
    setTiltOn(granted);
  }, [input]);

  const handleResetFromMenu = useCallback(() => {
    engineRef.current?.resetVehicle();
    handleStart();
  }, [handleStart]);

  const actionsRef = useRef({
    toggleMenu: () => undefined as void,
    camera: () => undefined as void,
    reset: () => undefined as void,
    garage: () => undefined as void,
    interact: () => undefined as void,
    pauseOnHidden: () => undefined as void,
  });

  actionsRef.current = {
    toggleMenu: () => {
      if (mpOpenRef.current) {
        closeMultiplayer();
        return;
      }
      if (snapshotRef.current.npcDialog) {
        engineRef.current?.closeNpcDialog();
        return;
      }
      if (workshopOpenRef.current) {
        closeWorkshop();
        return;
      }
      if (dealerOpenRef.current) {
        closeDealer();
        return;
      }
      if (missionsOpenRef.current) {
        closeMissions();
        return;
      }
      if (garageOpenRef.current) {
        setGarageOpen(false);
        return;
      }
      if (menuModeRef.current === null) {
        handleOpenPause();
      } else if (menuModeRef.current === 'pause') {
        handleStart();
      }
    },
    camera: () => handleCycleCamera(),
    reset: () => {
      if (menuModeRef.current === null && !championshipOutcome) engineRef.current?.resetVehicle();
    },
    garage: () => handleToggleGarage(),
    interact: () => {
      if (workshopOpenRef.current) {
        closeWorkshop();
        return;
      }
      if (dealerOpenRef.current) {
        closeDealer();
        return;
      }
      if (missionsOpenRef.current || menuModeRef.current !== null) return;
      // v1.12: Reden geht vor – offenes Gespräch schließen, sonst mit der Person in der Nähe reden.
      if (snapshotRef.current.npcDialog) {
        engineRef.current?.closeNpcDialog();
        return;
      }
      if (snapshotRef.current.npcNear) {
        engineRef.current?.talk();
        return;
      }
      // v1.25: An der Werkstatt öffnet E das Tuning-Panel.
      if (snapshotRef.current.workshop.near) {
        handleOpenWorkshop();
        return;
      }
      if (snapshotRef.current.dealer.near) handleOpenDealer();
    },
    pauseOnHidden: () => {
      input.reset();
      if (menuModeRef.current === null) {
        engineRef.current?.setPaused(true);
        setGarageOpen(false);
        setMenuMode('pause');
      }
    },
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: VollgasEngine | null = null;
    try {
      engine = createVollgasEngine({
        canvas,
        input,
        vehicleId: initialGarageRef.current!.active,
        mood: initial.mood,
        dynamic: initial.dynamic,
        steeringAssist: initial.assist,
        tuning: initialTuningRef.current!,
        damage: initialDamageRef.current!,
        onProgress: (fraction) => setLoadProgress(fraction),
        onReady: () => setLoading(false),
        onError: (message) => {
          setError(message);
          setLoading(false);
        },
        onSnapshot: (next) => setSnapshot(next),
        onVehicleChange: (id) => setVehicleId(id),
        onMoodChange: (nextMood) => setMood(nextMood),
        onMissionFinished: (result) => engineCbRef.current.finished(result),
        onCleanLanding: () => engineCbRef.current.clean(),
        onFreeRideBank: (amount) => engineCbRef.current.freeBank(amount),
        onKmReward: (amount, km) => engineCbRef.current.kmReward(amount, km),
        onCaught: (fine, level) => engineCbRef.current.caught(fine, level),
        onNpcReward: (reward) => engineCbRef.current.npcReward(reward),
        onTestDriveEnd: (info) => engineCbRef.current.testEnd(info),
        onDamageChange: (store) => engineCbRef.current.damage(store),
      });
    } catch (err) {
      console.error('[Vollgas] Start fehlgeschlagen:', err);
      setError('Das Spiel konnte nicht gestartet werden. Bitte lade die Seite neu.');
      setLoading(false);
      return;
    }
    engineRef.current = engine;
    // Gemerkte Ton-Einstellung gleich beim Start anwenden.
    engine.setMuted(mutedRef.current);
    engine.setVolume(volumeRef.current);
    input.setBindings(bindingsRef.current);
    // Ohne Startseite: direkt fahrbereit. Ton startet bei der ersten Eingabe (Browser erlaubt Audio erst nach Bedienung).
    engine.setPaused(false);
    const wakeAudio = () => engineRef.current?.startAudio();
    window.addEventListener('pointerdown', wakeAudio, { passive: true });
    window.addEventListener('keydown', wakeAudio);
    window.addEventListener('touchstart', wakeAudio, { passive: true });

    const detachKeys = attachDriveKeyboard(input, {
      onToggleMenu: () => actionsRef.current.toggleMenu(),
      onCamera: () => actionsRef.current.camera(),
      onReset: () => actionsRef.current.reset(),
      onGarage: () => actionsRef.current.garage(),
      onInteract: () => actionsRef.current.interact(),
    });
    const detachTilt = attachTilt(input);
    const handleVisibility = () => {
      if (document.hidden) actionsRef.current.pauseOnHidden();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('pointerdown', wakeAudio);
      window.removeEventListener('keydown', wakeAudio);
      window.removeEventListener('touchstart', wakeAudio);
      document.removeEventListener('visibilitychange', handleVisibility);
      detachTilt();
      detachKeys();
      engine?.dispose();
      engineRef.current = null;
    };
  }, [input, initial]);

  const showGameUi = !loading && !error && menuMode === null;

  return (
    <div
      ref={pageRef}
      data-testid="vollgas-page"
      data-fullscreen={fullscreen ? 'true' : 'false'}
      className="fixed inset-0 flex h-[100dvh] w-full flex-col overflow-hidden bg-[#07090c] text-white select-none"
    >
      <canvas
        ref={canvasRef}
        data-testid="vollgas-canvas"
        aria-label="Vollgas 3D-Fahrspiel"
        className="absolute inset-0 block h-full w-full touch-none"
      />

      {showGameUi && (
        <>
          {!reduced && <SpeedLines speedKmh={snapshot.speedKmh} />}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[15]"
            style={{ background: 'radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 50%, rgba(0,0,0,0.42) 100%)' }}
          />
          <VollgasHud
            snapshot={snapshot}
            garageOpen={garageOpen}
            muted={muted}
            tiltOn={tiltOn}
            tiltPossible={tiltPossible && touch}
            onOpenMenu={handleOpenPause}
            onToggleGarage={handleToggleGarage}
            onCloseGarage={() => setGarageOpen(false)}
            onCycleCamera={handleCycleCamera}
            onToggleMute={handleToggleMute}
            onToggleTilt={() => void handleToggleTilt()}
            onSelectVehicle={handleSelectVehicle}
            onSelectMood={handleSelectMood}
            dynamic={dynamic}
            onToggleDynamic={handleToggleDynamic}
            money={save.money}
            stars={totalStars(save)}
            onOpenMissions={handleOpenMissions}
            onOpenMultiplayer={handleOpenMultiplayer}
            multiplayerActive={Boolean(mpSnap.code)}
            onAbortMission={handleAbortMission}
            owned={garage.owned}
            tuning={tuning}
            damage={damage}
            onOpenDealer={handleOpenDealer}
            onOpenWorkshop={handleOpenWorkshop}
            onToggleDealerTarget={handleToggleDealerTarget}
            onEndTestDrive={handleEndTestDrive}
            onRestartRace={() => engineRef.current?.restartRace()}
            onLeaveRace={() => engineRef.current?.abortMission()}
            championshipOutcome={championshipOutcome}
            onNextChampionshipRace={handleNextChampionshipRace}
            onLeaveChampionship={handleLeaveChampionship}
            missionOutcome={missionOutcome}
            onRestartMission={handleRestartMissionOutcome}
            onLeaveMission={handleLeaveMissionOutcome}
            onRefuel={handleRefuel}
            onCharge={handleCharge}
            kmReward={kmReward}
            caughtFine={caughtFine}
            touch={touch}
            onNpcAnswer={(index) => engineRef.current?.answerNpc(index)}
            onNpcClose={() => engineRef.current?.closeNpcDialog()}
          />
          {touch && (
            <TouchControls
              input={input}
              onTalk={() => actionsRef.current.interact()}
              talkReady={(!!snapshot.npcNear && !snapshot.npcDialog) || snapshot.workshop.near}
            />
          )}
        </>
      )}

      {!loading && !error && menuMode !== null && (
        <VollgasMenu
          mode={menuMode}
          vehicleId={vehicleId}
          mood={mood}
          dynamic={dynamic}
          touch={touch}
          tiltOn={tiltOn}
          tiltPossible={tiltPossible}
          fullscreen={fullscreen}
          fullscreenSupported={fullscreenSupported}
          reduced={reduced}
          assist={assist}
          muted={muted}
          volume={volume}
          bindings={bindings}
          onVolumeChange={handleVolume}
          onBindingsChange={handleBindings}
          onSelectVehicle={handleSelectVehicle}
          onSelectMood={handleSelectMood}
          onToggleDynamic={handleToggleDynamic}
          onToggleAssist={handleToggleAssist}
          onToggleReduced={handleToggleReduced}
          onToggleMute={handleToggleMute}
          onToggleTilt={() => void handleToggleTilt()}
          onToggleFullscreen={toggleFullscreen}
          onStart={handleStart}
          onReset={handleResetFromMenu}
          onResetSettings={handleResetSettings}
          money={save.money}
          stars={totalStars(save)}
          onOpenMissions={handleOpenMissions}
          owned={garage.owned}
          garage={garage}
          tuning={tuning}
          damage={damage}
          testDrive={snapshot.testDrive}
          dealerNotice={dealerNotice}
          onBuy={handleBuyVehicle}
          onTestDrive={handleDealerTestDrive}
          onEndTestDrive={handleEndTestDrive}
          onDriveVehicle={handleDealerDrive}
          onOpenWorkshop={handleOpenWorkshop}
        />
      )}

      {!loading && !error && dealerOpen && (
        <VollgasDealer
          money={save.money}
          stars={totalStars(save)}
          garage={garage}
          tuning={tuning}
          testDrive={snapshot.testDrive}
          notice={dealerNotice}
          onClose={closeDealer}
          onBuy={handleBuyVehicle}
          onTestDrive={handleDealerTestDrive}
          onEndTestDrive={handleEndTestDrive}
          onDrive={handleDealerDrive}
          onOpenWorkshop={handleOpenWorkshop}
        />
      )}

      {!loading && !error && workshopOpen && (
        <VollgasWerkstatt
          garage={garage}
          tuning={tuning}
          damage={damage}
          money={save.money}
          notice={workshopNotice}
          onClose={closeWorkshop}
          onBuyUpgrade={handleBuyUpgrade}
          onBuyPaint={handleBuyPaint}
          onRepair={handleRepair}
        />
      )}

      {!loading && !error && missionsOpen && (
        <VollgasMissions
          progress={save}
          championship={championship}
          onStartLeagueRace={handleStartLeagueRace}
          challenge={challenge}
          dailyId={dailyId}
          activeMissionId={snapshot.mission?.id ?? null}
          previewMissionId={snapshot.missionTarget?.id ?? null}
          onClose={closeMissions}
          onNavigate={handleMissionNavigate}
          onStartNow={handleMissionStartNow}
          onAbort={handleAbortMission}
        />
      )}

      {!loading && !error && mpOpen && (
        <VollgasMultiplayerPanel session={mpSession} snapshot={mpSnap} onClose={closeMultiplayer} />
      )}

      {!loading && !error && mpSnap.race && (
        <VollgasMultiplayerRaceOverlay
          race={mpSnap.race}
          selfId={mpSnap.selfId}
          isHost={mpSnap.isHost}
          isReady={mpSnap.race.readyIds.includes(mpSnap.selfId)}
          localRace={snapshot.multiplayerRace}
          status={mpSnap.status}
          notice={mpSnap.notice}
          onToggleReady={() => mpSession.setRaceReady(!mpSnap.race?.readyIds.includes(mpSnap.selfId))}
          onForceStart={() => mpSession.forceStartRace()}
          onRematch={() => mpSession.rematchRace()}
          onBack={() => mpSession.leaveRace()}
        />
      )}

      {!loading && !error && toast && (
        <div
          key={toast.id}
          data-testid="vollgas-toast"
          data-toast-kind={toast.kind}
          role="status"
          className={`pointer-events-none absolute left-1/2 top-[13.5rem] z-[60] w-[min(23rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl border px-4 py-3 text-center shadow-2xl backdrop-blur-md sm:top-[11.5rem] ${
            toast.kind === 'success'
              ? 'border-amber-300/60 bg-[#1a1408]/90 text-amber-100'
              : toast.kind === 'fail'
                ? 'border-rose-300/50 bg-[#1c0b0e]/90 text-rose-100'
                : 'border-sky-300/50 bg-[#08151c]/90 text-sky-100'
          }`}
        >
          <p className="text-[10px] font-black uppercase tracking-[0.2em] opacity-75">
            {toast.kind === 'success' ? (toast.title.startsWith('Gekauft') ? 'Garage' : toast.title.startsWith('Reparatur') ? 'Werkstatt' : 'Auftrag geschafft') : toast.kind === 'fail' ? 'Fehlschlag' : 'Info'}
          </p>
          <p className="mt-0.5 text-base font-extrabold leading-tight">{toast.title}</p>
          <p className="mt-1 font-mono text-xs font-bold">{toast.text}</p>
        </div>
      )}

      {(loading || error) && <LoadingOverlay progress={loadProgress} error={error} />}
    </div>
  );
}
