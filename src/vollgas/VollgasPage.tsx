import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { VOLLGAS_STORAGE_KEY, VOLLGAS_TITLE, VOLLGAS_VERSION } from './shared/constants.ts';
import { DriveInput, attachDriveKeyboard, attachTilt, requestTiltPermission, tiltAvailable } from './controls/input.ts';
import { createVollgasEngine, type VollgasEngine, type VollgasSnapshot } from './game/engine.ts';
import { VollgasHud } from './hud/VollgasHud.tsx';
import { VollgasMenu, type VollgasMenuMode } from './hud/VollgasMenu.tsx';
import { VollgasMissions } from './hud/VollgasMissions.tsx';
import {
  PROGRESS_STORAGE_KEY,
  applyMissionResult,
  dailyMissionFor,
  dateKey,
  getMission,
  parseProgress,
  serializeProgress,
  totalStars,
  type FinishPayload,
  type Progress,
} from './sim/missions.ts';
import { TouchControls } from './hud/TouchControls.tsx';
import { SpeedLines } from './hud/SpeedLines.tsx';
import type { CameraMode } from './sim/camera.ts';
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
}

function readStoredState(): StoredVollgasState {
  // Abendlicht ist die Standard-Stimmung; ein alter Speicherstand mit "day" bleibt gültig.
  const fallback: StoredVollgasState = { vehicleId: DEFAULT_VEHICLE_ID, mood: 'evening', muted: false };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(VOLLGAS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { vehicleId?: string; mood?: string; muted?: boolean };
    return { vehicleId: parseVehicleId(parsed.vehicleId), mood: parseMoodId(parsed.mood), muted: parsed.muted === true };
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

interface GameToast {
  id: number;
  kind: 'success' | 'fail' | 'info';
  title: string;
  text: string;
  record?: boolean;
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
    freeRideCombo: 0,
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

  const pageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<VollgasEngine | null>(null);
  const input = useMemo(() => new DriveInput(), []);

  const [vehicleId, setVehicleId] = useState<VehicleId>(initial.vehicleId);
  const [mood, setMood] = useState<MoodId>(initial.mood);
  const [snapshot, setSnapshot] = useState<VollgasSnapshot>(() => makeFallbackSnapshot(initial.vehicleId, initial.mood));
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const progressRef = useRef<Progress | null>(null);
  if (!progressRef.current) progressRef.current = readProgress();
  const [save, setSave] = useState<Progress>(progressRef.current);
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [toast, setToast] = useState<GameToast | null>(null);
  const dailyId = useMemo(() => dailyMissionFor(dateKey(new Date())).id, []);
  const [error, setError] = useState<string | null>(null);
  const [menuMode, setMenuMode] = useState<VollgasMenuMode | null>('start');
  const [garageOpen, setGarageOpen] = useState(false);
  const [muted, setMuted] = useState(initial.muted);
  const [touch, setTouch] = useState<boolean>(() => detectTouch());
  const [tiltOn, setTiltOn] = useState(false);
  const [tiltPossible, setTiltPossible] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);

  const menuModeRef = useRef<VollgasMenuMode | null>(menuMode);
  menuModeRef.current = menuMode;
  const missionsOpenRef = useRef(missionsOpen);
  missionsOpenRef.current = missionsOpen;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const saveRef = useRef(save);
  saveRef.current = save;
  const garageOpenRef = useRef(garageOpen);
  garageOpenRef.current = garageOpen;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const touchRef = useRef(touch);
  touchRef.current = touch;

  useEffect(() => {
    document.title = `${VOLLGAS_TITLE} ${VOLLGAS_VERSION} – FMPlays`;
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(VOLLGAS_STORAGE_KEY, JSON.stringify({ vehicleId, mood, muted }));
    } catch {
      // Speichern ist optional.
    }
  }, [vehicleId, mood, muted]);

  // Geld und Bestzeiten in localStorage sichern.
  useEffect(() => {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save));
    } catch {
      // Speichern ist optional.
    }
  }, [save]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const commitSave = useCallback((next: Progress) => {
    progressRef.current = next;
    setSave(next);
  }, []);

  const showToast = useCallback((next: Omit<GameToast, 'id'>) => {
    setToast({ ...next, id: Date.now() });
  }, []);

  const handleMissionFinished = useCallback(
    (res: FinishPayload) => {
      if (res.reason === 'Abgebrochen') return;
      const def = getMission(res.missionId);
      if (!def) return;
      const daily = res.daily === true;
      const applied = applyMissionResult(progressRef.current ?? { money: 0, best: {} }, def, res, daily);
      if (res.success) {
        commitSave(applied.progress);
        const value =
          def.type === 'drift'
            ? `${res.points ?? 0} Punkte`
            : def.type === 'stunt'
              ? `${(res.distance ?? 0).toFixed(1).replace('.', ',')} m`
              : `${(res.timeUsed ?? 0).toFixed(2).replace('.', ',')} s`;
        showToast({
          kind: 'success',
          title: `Geschafft: ${def.name}`,
          text: `+${applied.reward} € · ${res.stars} ★ · ${value}${applied.record ? ' · Neuer Rekord!' : ''}`,
          record: applied.record,
        });
      } else {
        showToast({ kind: 'fail', title: 'Nicht geschafft', text: `${def.name}: ${res.reason ?? 'Fehlschlag'} · kein Geld` });
      }
    },
    [commitSave, showToast],
  );

  const handleFreeRideBank = useCallback(
    (amount: number) => {
      const current = progressRef.current ?? { money: 0, best: {} };
      commitSave({ ...current, money: current.money + amount });
      showToast({ kind: 'info', title: 'Freie Fahrt eingelöst', text: `Combo in Geld umgewandelt: +${amount} €` });
    },
    [commitSave, showToast],
  );

  const engineCbRef = useRef({ finished: handleMissionFinished, freeBank: handleFreeRideBank });
  engineCbRef.current = { finished: handleMissionFinished, freeBank: handleFreeRideBank };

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

  const handleMissionNavigate = useCallback(
    (id: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.setMissionTarget(id, id === dailyId);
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
      engine.startMission(id, id === dailyId);
      setMissionsOpen(false);
      engine.startAudio();
      engine.setPaused(false);
      setMenuMode(null);
    },
    [dailyId],
  );

  const handleAbortMission = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const active = snapshotRef.current.mission;
    if (active) {
      engine.abortMission();
      showToast({ kind: 'info', title: 'Auftrag abgebrochen', text: `${active.name}: kein Geld, kein Eintrag` });
    } else {
      engine.setMissionTarget(null);
    }
  }, [showToast]);

  const handleSelectVehicle = useCallback((id: VehicleId) => {
    setVehicleId(id);
    engineRef.current?.setVehicle(id);
  }, []);

  const handleSelectMood = useCallback((next: MoodId) => {
    setMood(next);
    engineRef.current?.setMood(next);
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
    pauseOnHidden: () => undefined as void,
  });

  actionsRef.current = {
    toggleMenu: () => {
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
      if (menuModeRef.current === null) engineRef.current?.resetVehicle();
    },
    garage: () => handleToggleGarage(),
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
        vehicleId: initial.vehicleId,
        mood: initial.mood,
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
        onFreeRideBank: (amount) => engineCbRef.current.freeBank(amount),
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

    const detachKeys = attachDriveKeyboard(input, {
      onToggleMenu: () => actionsRef.current.toggleMenu(),
      onCamera: () => actionsRef.current.camera(),
      onReset: () => actionsRef.current.reset(),
      onGarage: () => actionsRef.current.garage(),
    });
    const detachTilt = attachTilt(input);
    const handleVisibility = () => {
      if (document.hidden) actionsRef.current.pauseOnHidden();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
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
          <SpeedLines speedKmh={snapshot.speedKmh} />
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
            money={save.money}
            stars={totalStars(save)}
            onOpenMissions={handleOpenMissions}
            onAbortMission={handleAbortMission}
          />
          {touch && <TouchControls input={input} />}
        </>
      )}

      {!loading && !error && menuMode !== null && (
        <VollgasMenu
          mode={menuMode}
          vehicleId={vehicleId}
          mood={mood}
          touch={touch}
          tiltOn={tiltOn}
          tiltPossible={tiltPossible}
          fullscreen={fullscreen}
          fullscreenSupported={fullscreenSupported}
          onSelectVehicle={handleSelectVehicle}
          onSelectMood={handleSelectMood}
          onToggleTilt={() => void handleToggleTilt()}
          onToggleFullscreen={toggleFullscreen}
          onStart={handleStart}
          onReset={handleResetFromMenu}
          money={save.money}
          stars={totalStars(save)}
          onOpenMissions={handleOpenMissions}
        />
      )}

      {!loading && !error && missionsOpen && (
        <VollgasMissions
          progress={save}
          dailyId={dailyId}
          activeMissionId={snapshot.mission?.id ?? null}
          previewMissionId={snapshot.missionTarget?.id ?? null}
          onClose={closeMissions}
          onNavigate={handleMissionNavigate}
          onStartNow={handleMissionStartNow}
          onAbort={handleAbortMission}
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
            {toast.kind === 'success' ? 'Auftrag geschafft' : toast.kind === 'fail' ? 'Fehlschlag' : 'Info'}
          </p>
          <p className="mt-0.5 text-base font-extrabold leading-tight">{toast.title}</p>
          <p className="mt-1 font-mono text-xs font-bold">{toast.text}</p>
        </div>
      )}

      {(loading || error) && <LoadingOverlay progress={loadProgress} error={error} />}
    </div>
  );
}
