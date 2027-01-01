import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { KERB_HEIGHT, VOLLGAS_VERSION, WORLD_RADIUS } from '../shared/constants.ts';
import type { DriveInput } from '../controls/input.ts';
import {
  cameraModeLabel,
  cameraModesFor,
  chaseCameraPose,
  decayTrauma,
  fovForMode,
  shakeOffset,
  type CameraMode,
} from '../sim/camera.ts';
import { advanceVehicle, createVehicleState, makeInput, resetVehicleState, type SurfaceKind, type VehicleInput } from '../sim/physics.ts';
import { PedestrianSystem } from '../sim/pedestrians.ts';
import { isNpcNight, NpcSystem, type NpcDialogView, type NpcNearest, type NpcReward } from '../sim/npcs.ts';
import { DEALER, MANHOLES, PLAZA, WORKSHOP, WORKSHOP_NEAR_RADIUS, respawnPose, roadRumbleAt, startPose, surfaceAt } from '../sim/track.ts';
import { bergGradeAt, bergHeightAt } from '../sim/berg.ts';
import { applySteeringAssist, createAssistCache } from '../sim/assist.ts';
import {
  DEALER_RETURN_RADIUS,
  startTestDrive as createTestDrive,
  stepTestDrive,
  type TestDrive,
} from '../sim/garage.ts';
import { buildDealer, type DealerVisual } from './dealer.ts';
import { buildWorkshop, type WorkshopVisual } from './workshopVisual.ts';
import { emptyTuning, tuningFor, tunedSpecFor, type TuningStore } from '../sim/tuning.ts';
import {
  DAMAGE_STORAGE_KEY,
  applyDamageToSpec,
  applyImpactDamage,
  conditionFor,
  damageModifiers,
  emptyDamageStore,
  initialStallState,
  parseDamageStore,
  stepStallState,
  type DamageLevel,
  type DamageStore,
  type ImpactKind,
} from '../sim/damage.ts';
import {
  STUNT_RAMP,
  MissionRun,
  checkpointCount,
  checkpointPose,
  freeRideComboStep,
  freeRoamPayout,
  getMission,
  missionRampPose,
  missionStartPose,
  poseAtS,
  type FinishPayload,
  type MissionDef,
  type MissionHud,
  type MissionLevel,
  type MissionType,
} from '../sim/missions.ts';
import {
  MIN_TAKEOFF_SPEED,
  STUNTPARK_CONTAINER,
  STUNTPARK_RAMPS,
  classifyLanding,
  stepFlight,
  stuntSurfaceHeightAt,
  takeoffVelocity,
  type StuntRamp,
  type StuntRampId,
} from '../sim/stuntpark.ts';
import { createTrafficNetwork, signalAt, TrafficSystem, type TrafficNetwork } from '../sim/traffic.ts';
import { highwayRaceBlocked, onHighway } from '../sim/highway.ts';
import { PoliceSystem, SPIKE_SLOW_FACTOR, defaultPatrolRoutes, type PoliceHud, type WantedSnapshot } from '../sim/police.ts';
import { createPoliceVisuals, type PoliceVisuals } from './policeVisual.ts';
import { RaceSession, getRaceRoute, projectOnRoute, raceGrid, racePrize, routePoseAt, type RaceHud, type RaceResult } from '../sim/race.ts';
import { currentRaceLap, normalizeMpRaceLaps, type MpRaceRouteId } from '../multiplayer/raceLogic.ts';
import { championshipRaceMission, type LeagueId } from '../sim/championship.ts';
import {
  VEHICLES,
  formatSpeedKmh,
  getVehicle,
  vehicleModelUrl,
  type MoodId,
  type VehicleId,
  type VehicleKind,
  type VehicleSpec,
} from '../sim/vehicles.ts';
import { loadVollgasAssets, MOODS, type VollgasAssets } from './assets.ts';
import { VollgasAudio } from './audio.ts';
import { createParticles, type ParticleSystem } from './particles.ts';
import { createPedestrianVisuals, type PedestrianVisuals } from './pedestrianVisual.ts';
import { createTrafficVisuals, type TrafficVisuals } from './trafficVisual.ts';
import { createParkedVisuals, type ParkedVisuals } from './parkedVisual.ts';
import { createHighwayVisuals, type HighwayVisuals } from './highwayVisual.ts';
import { createLandscape } from './landscape.ts';
import { createFuelVisuals, type FuelVisuals } from './fuelVisual.ts';
import { createChargeVisuals, type ChargeVisuals } from './chargeVisual.ts';
import { buildVehicleVisual, type VehicleVisual } from './vehicleVisual.ts';
import { segmentBlocked, smoothPose, type RemoteRenderPlayer } from '../multiplayer/smoothing.ts';
import { createRain, type RainSystem } from './rain.ts';
import { buildWorld, type VollgasWorld } from './world.ts';
import { districtAt } from '../sim/districts.ts';
import {
  FUEL_STORAGE_KEY,
  KM_REWARD_EURO,
  KM_REWARD_METERS,
  addFuelKm,
  emptyFuelStore,
  fuelEntry,
  fuelPercent,
  fuelProfile,
  fuelUsedLiters,
  isFuelEmpty,
  isFuelLow,
  parseFuelStore,
  rangeKm,
  serializeFuelStore,
  setFuelLiters,
  stationNear,
  withFuelEntry,
  type FuelStore,
  type StationNearInfo,
} from '../sim/fuel.ts';
import {
  batteryEntry,
  batteryPercent,
  batteryRangeKm,
  chargePlan,
  chargingStationNear,
  electricConsumptionKwh100,
  electricProfile,
  electricRegenKwh,
  electricRegenKw,
  electricUsedKwh,
  emptyElectricStore,
  getChargingStation,
  isBatteryEmpty,
  isBatteryLow,
  isElectricSpec,
  parseElectricStore,
  serializeElectricStore,
  setBatteryKwh,
  ELECTRIC_STORAGE_KEY,
  type ChargingStationNearInfo,
  type ElectricStore,
} from '../sim/electric.ts';
import {
  headlightsOn,
  isWetMood,
  moodForPhaseFrom,
  nextLightningDelay,
  pedFactor,
  phaseForMood,
  rainDropCount,
  stepPhase,
} from '../sim/weather.ts';

/** v1.33: Laufendes Mehrspieler-Rennen (ohne KI; Zeit und Runden rechnet jeder Browser selbst). */
export interface MultiplayerRaceHud {
  routeId: MpRaceRouteId;
  routeName: string;
  phase: 'countdown' | 'running' | 'finished';
  countdown: number;
  go: number;
  elapsed: number;
  lap: number;
  laps: number;
  progress: number;
  finished: boolean;
  finishTime: number | null;
}

export interface VollgasSnapshot {
  version: string;
  vehicleId: VehicleId;
  vehicleName: string;
  kind: VehicleKind;
  speedKmh: number;
  gear: number;
  gearLabel: string;
  rpmNorm: number;
  throttle: number;
  brake: number;
  surface: SurfaceKind;
  cameraMode: CameraMode;
  cameraLabel: string;
  mood: MoodId;
  /** Dynamische Tageszeit aktiv? */
  dynamic: boolean;
  /** Tagesphase 0..1. */
  timeOfDay: number;
  /** Regnet es? */
  rain: boolean;
  /** Blitzhelligkeit 0..1. */
  flash: number;
  skidding: boolean;
  wheelie: boolean;
  paused: boolean;
  /** Entwicklungsdaten: Draw-Calls, Dreiecke und Bildrate des letzten Bildes. */
  drawCalls: number;
  triangles: number;
  fps: number;
  pixelRatio: number;
  renderMs: number;
  /** Laufender Auftrag (Timer, Ziel, Combo, Ladung). */
  mission: MissionHud | null;
  /** Anvisierter Startpunkt (vor dem Auftragsstart) für Pfeil und Entfernung. */
  missionTarget: MissionTargetInfo | null;
  /** Combo in freier Fahrt (0 bis 600). */
  freeRideCombo: number;
  /** Spielerposition für die Karte. */
  playerX: number;
  playerZ: number;
  playerYaw: number;
  /** Autohändler: Entfernung, Richtung, Nähe und ob er als Ziel gesetzt ist. */
  dealer: DealerInfo;
  /** v1.25: Werkstatt am Rolltor: Entfernung, Richtung und Nähe für E/Knopf. */
  workshop: WorkshopInfo;
  /** Laufende Probefahrt beim Händler. */
  testDrive: { vehicleId: VehicleId; timeLeft: number } | null;
  /** Laufendes Rennen (v1.4): Countdown, Runde, Platz, Abstand. */
  race: RaceHud | null;
  /** Auswertung nach dem Zieleinlauf (bis Neustart oder Verlassen). */
  raceResult: { place: number; timeUsed: number; stars: number; prize: number; total: number } | null;
  /** v1.33: Mehrspieler-Rennphase (Countdown, Runde, Zeit) oder null in freier Fahrt. */
  multiplayerRace: MultiplayerRaceHud | null;
  /** Tank, Reichweite und Gesamtstrecke des aktiven Fahrzeugs (v1.10). */
  fuel: FuelHud;
  /** Nächste Tankstelle in der Nähe (für das Tanken-Panel; nur Verbrenner). */
  station: StationNearInfo | null;
  /** Nächste Ladestation in der Nähe (für das Laden-Panel; nur Elektro, v1.13). */
  chargingStation: ChargingStationNearInfo | null;
  /** Polizei und Fahndungsstufe (v1.11). */
  police: PoliceHud;
  /** Nächste Person zum Reden in der Nähe (v1.12). */
  npcNear: NpcNearest | null;
  /** Offenes Gespräch mit einer Person (v1.12). */
  npcDialog: NpcDialogView | null;
  /** Zustand und Schadensfolgen des aktiven Fahrzeugs (v1.26). */
  damage: DamageHud;
}

export interface DamageHud {
  condition: number;
  level: DamageLevel;
  powerFactor: number;
  maxSpeedFactor: number;
  steerFactor: number;
  smoke: number;
  stalled: boolean;
  stuttering: boolean;
}

const EMPTY_POLICE_HUD: PoliceHud = {
  level: 0,
  maxLevel: 5,
  heat: 0,
  heatPercent: 0,
  chaseUnits: 0,
  totalUnits: 0,
  helicopter: false,
  seen: false,
  unseen: 0,
  grace: 0,
  bust: 0,
  message: null,
  messageKey: 0,
  sirenDistance: null,
};

export interface FuelHud {
  /** true = Elektroauto mit Akku statt Tank (v1.13). */
  electric: boolean;
  liters: number;
  capacity: number;
  percent: number;
  rangeKm: number;
  baseConsumption: number;
  low: boolean;
  empty: boolean;
  kmTotal: number;
  kmRewardMeters: number;
  /** Akkustand in kWh (nur Elektro). */
  kwh: number;
  capacityKwh: number;
  /** Aktueller Verbrauch in kWh/100 km (nur Elektro). */
  consumptionKwh100: number;
  /** Rekuperation läuft gerade (v1.13). */
  regen: boolean;
  /** Ladevorgang läuft (v1.13). */
  charging: boolean;
  chargingProgress: number;
}

export interface DealerInfo {
  distance: number;
  bearing: number;
  near: boolean;
  target: boolean;
}

export interface WorkshopInfo {
  distance: number;
  bearing: number;
  near: boolean;
}

export interface MissionTargetInfo {
  id: string;
  name: string;
  type: MissionType;
  level: MissionLevel;
  daily: boolean;
  distance: number;
  /** Winkeldifferenz zum Startpunkt in Radiant (positiv = links). */
  bearing: number;
}

export interface VollgasEngineOptions {
  canvas: HTMLCanvasElement;
  input: DriveInput;
  vehicleId: VehicleId;
  mood: MoodId;
  /** Dynamische Tageszeit beim Start (Tag -> Abend -> Nacht in ca. 6 min). */
  dynamic?: boolean;
  /** Milde Lenkhilfe (v1.16), Standard an; in den Einstellungen abschaltbar. */
  steeringAssist?: boolean;
  /** Tuning-Stände aller Autos (Werkstatt). */
  tuning?: TuningStore;
  /** Schadensstände aller Autos (v1.26). */
  damage?: DamageStore;
  /** Meldet geänderten Schaden (nach Aufprall) für Speicherung und HUD. */
  onDamageChange?: (store: DamageStore) => void;
  cameraMode?: CameraMode;
  onSnapshot?: (snapshot: VollgasSnapshot) => void;
  onProgress?: (fraction: number) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
  onVehicleChange?: (id: VehicleId) => void;
  onMoodChange?: (mood: MoodId) => void;
  onCameraChange?: (mode: CameraMode) => void;
  onMissionFinished?: (result: FinishPayload) => void;
  onFreeRideBank?: (amount: number) => void;
  /** Kilometer-Prämie (v1.10): Betrag in Euro und Kilometer. */
  onKmReward?: (amount: number, km: number) => void;
  /** Polizei hat erwischt (v1.11): Strafe in Euro und Fahndungsstufe. */
  onCaught?: (fine: number, level: number) => void;
  /** Gespräch mit einer Person bringt etwas (v1.12): Tipp, Trinkgeld oder Hinweis. */
  onNpcReward?: (reward: NpcReward) => void;
  onTestDriveEnd?: (info: { vehicleId: VehicleId; reason: 'time' | 'returned' | 'manual'; returnedTo: VehicleId }) => void;
  /** v1.24: Eine saubere Landung im Stuntpark (für die Tages-Challenge). */
  onCleanLanding?: () => void;
}

export interface VollgasEngine {
  setPaused(paused: boolean): void;
  isPaused(): boolean;
  setVehicle(id: VehicleId): void;
  setMood(mood: MoodId): void;
  /** Schaltet die dynamische Tageszeit an oder aus. */
  setDynamic(on: boolean): void;
  /** Schaltet die milde Lenkhilfe an oder aus (v1.16). */
  setSteeringAssist(on: boolean): void;
  /** Übernimmt neue Tuning-Stände und Lackfarben (Werkstatt). */
  setTuning(store: TuningStore): void;
  /** Übernimmt neue Schadensstände (Reparatur oder Laden, v1.26). */
  setDamage(store: DamageStore): void;
  setCameraMode(mode: CameraMode): void;
  cycleCamera(): CameraMode;
  resetVehicle(): void;
  /** Tankt die angegebene Menge Liter (auf den Tank begrenzt) und speichert den Tankstand. */
  refuel(liters: number): void;
  /** Startet das Laden an der Ladestation (v1.13); der Akku füllt sich über einige Sekunden. */
  startCharge(stationId: string, kwhToFill: number): void;
  /** Redet mit der nächsten Person in Reichweite (v1.12). */
  talk(): boolean;
  /** Wählt eine Antwort im offenen Gespräch; gibt die Belohnung zurück (falls es eine gibt). */
  answerNpc(index: number): NpcReward | null;
  /** Schließt das Gespräch. */
  closeNpcDialog(): void;
  /** Startet das letzte Rennen neu (nach dem Ziel, ohne Neuladen). */
  restartRace(): void;
  /** v1.33: Startet die lokale Rennphase für ein Mehrspieler-Rennen. */
  startMultiplayerRace(config: { routeId: MpRaceRouteId; laps: number; slot?: number; countdownSeconds?: number }): void;
  /** v1.33: Beendet die Mehrspieler-Rennphase (zurück zur freien Fahrt). */
  stopMultiplayerRace(): void;
  startAudio(): void;
  setMuted(muted: boolean): void;
  setVolume(volume: number): void;
  /** Startet einen Auftrag sofort am Startpunkt (Teleport). */
  startMission(id: string, daily?: boolean): void;
  /** v1.27: Startet ein Meisterschafts-Rennen (Liga und Rennen 0..2). */
  startChampionshipRace(leagueId: LeagueId, raceIndex: number): void;
  /** Markiert den Startpunkt eines Auftrags, damit Max hinfahren kann. */
  setMissionTarget(id: string | null, daily?: boolean): void;
  /** Bricht den laufenden Auftrag ab (ohne Belohnung). */
  abortMission(): void;
  /** Bucht die Combo der freien Fahrt in Geld und setzt sie zurück. */
  bankFreeRide(): number;
  /** Setzt den Autohändler als Ziel (Pfeil im HUD) oder hebt es auf. */
  setDealerTarget(on: boolean): void;
  /** Startet eine Probefahrt mit einem Fahrzeug (nur zur Ansicht, nichts wird abgezogen). */
  startTestDrive(id: VehicleId): void;
  /** Beendet eine laufende Probefahrt und wechselt zurück. */
  endTestDrive(): void;
  /** v1.31: Andere Fahrer im Mehrspieler-Raum als reine Sicht-Modelle setzen. */
  setRemotePlayers(players: RemoteRenderPlayer[]): void;
  dispose(): void;
}

function disposeObject(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
          if (value && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture);
        }
        mat.dispose();
      }
    }
  });
  for (const tex of textures) tex.dispose();
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Radialer Unschärfe-Effekt für hohes Tempo (nur aktiv, wenn die Bildrate es hergibt). */
const SpeedBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uStrength: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      vec2 dir = vUv - vec2(0.5, 0.47);
      float edge = smoothstep(0.16, 0.7, length(dir));
      float w = uStrength * edge;
      vec3 col = vec3(0.0);
      for (int i = 0; i < 5; i++) {
        float t = float(i) / 4.0;
        col += texture2D(tDiffuse, vUv - dir * w * t * 0.055).rgb;
      }
      gl_FragColor = vec4(col / 5.0, 1.0);
    }
  `,
};

/** Erzeugt Renderer, Welt, Fahrzeuge, Sound und die Spielschleife für /vollgas. */
export function createVollgasEngine(options: VollgasEngineOptions): VollgasEngine {
  const { canvas, input } = options;
  const audio = new VollgasAudio();
  const npcs = new NpcSystem();
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  // Pixelverhältnis auf höchstens 2 begrenzen (Handy-Schonung).
  const pixelRatioCap = 2;
  let pixelRatio = Math.min(rawDpr, pixelRatioCap);
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const blurParam = params.get('blur');
  // Nur im Entwicklungsmodus: ?devfast=1 überspringt das Zeichnen (für schnelle Ablauf-Tests im Browser).
  let devSkipRender = import.meta.env.DEV && params.get('devfast') === '1';
  // Nur im Entwicklungsmodus: ?autopilot=1 fährt das Rennen automatisch (Ablauf- und Fototest).
  const devAutopilot = import.meta.env.DEV && params.get('autopilot') === '1';
  let devAutoStuck = 0;
  // Nur DEV: Sirenen-Probe mit festem Abstand (für die Browserprüfung der Sirene bei 3/30/200 m).
  let devSirenDistance: number | null = null;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    console.error('[Vollgas] WebGL-Start fehlgeschlagen:', error);
    options.onError?.('Dein Browser kann kein WebGL. Bitte öffne die Seite in einem aktuellen Browser.');
    const noop = () => undefined;
    return {
      setPaused: noop,
      isPaused: () => true,
      setVehicle: noop,
      setMood: noop,
      setDynamic: noop,
      setSteeringAssist: noop,
      setTuning: noop,
      setDamage: noop,
      setCameraMode: noop,
      cycleCamera: () => 'chase',
      resetVehicle: noop,
      refuel: noop,
      startCharge: noop,
      talk: () => false,
      answerNpc: () => null,
      closeNpcDialog: noop,
      restartRace: noop,
      startMultiplayerRace: noop,
      stopMultiplayerRace: noop,
      startAudio: noop,
      setMuted: noop,
      setVolume: noop,
      startMission: noop,
      startChampionshipRace: noop,
      setMissionTarget: noop,
      abortMission: noop,
      bankFreeRide: () => 0,
      setDealerTarget: noop,
      startTestDrive: noop,
      endTestDrive: noop,
      setRemotePlayers: noop,
      dispose: noop,
    };
  }

  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = MOODS[options.mood].exposure;
  // EIN Schattenlicht mit 1024er Karte; auf Handys das günstigere PCF.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = coarse ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.12, 2200);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.addPass(new RenderPass(scene, camera));
  const initMood = MOODS[options.mood];
  const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), initMood.bloomStrength, initMood.bloomRadius, initMood.bloomThreshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const speedBlur = new ShaderPass(SpeedBlurShader);
  speedBlur.enabled = false;
  composer.addPass(speedBlur);

  let disposed = false;
  let ready = false;
  let paused = true;
  let raf = 0;
  let lastNow = 0;
  let vehicleId: VehicleId = options.vehicleId;
  let mood: MoodId = options.mood;
  let cameraMode: CameraMode = options.cameraMode ?? 'chase';
  let tuningStore: TuningStore = options.tuning ? { ...options.tuning } : emptyTuning();
  const loadDamageStore = (): DamageStore => {
    if (typeof window === 'undefined') return emptyDamageStore();
    try {
      return parseDamageStore(window.localStorage.getItem(DAMAGE_STORAGE_KEY));
    } catch {
      return emptyDamageStore();
    }
  };
  let damageStore: DamageStore = options.damage ? { ...options.damage } : loadDamageStore();
  const specFor = (id: VehicleId): VehicleSpec => applyDamageToSpec(tunedSpecFor(tuningStore, id), conditionFor(damageStore, id));
  let spec: VehicleSpec = specFor(vehicleId);
  let stallState = initialStallState();
  let contactCooldown = 0;
  let damageSmokeAccum = 0;
  let lastImpact: { kind: ImpactKind; impactKmh: number; damage: number; condition: number } | null = null;
  let assets: VollgasAssets | null = null;
  let world: VollgasWorld | null = null;
  let particles: ParticleSystem | null = null;
  let sparks: ParticleSystem | null = null;
  let damageSmoke: ParticleSystem | null = null;
  let network: TrafficNetwork | null = null;
  let traffic: TrafficSystem | null = null;
  let trafficVisual: TrafficVisuals | null = null;
  let parkedVisual: ParkedVisuals | null = null;
  let highwayVisual: HighwayVisuals | null = null;
  let fuelVisual: FuelVisuals | null = null;
  let chargeVisual: ChargeVisuals | null = null;
  let police: PoliceSystem | null = null;
  let policeVisual: PoliceVisuals | null = null;
  let landscapeVisual: { update?(dt: number, playerX?: number, playerZ?: number): void; dispose(): void } | null = null;
  // v1.10: Tankstand und Kilometer je Fahrzeug (localStorage), Kilometer-Prämie.
  const loadFuelStore = (): FuelStore => {
    if (typeof window === 'undefined') return emptyFuelStore();
    try {
      return parseFuelStore(window.localStorage.getItem(FUEL_STORAGE_KEY));
    } catch {
      return emptyFuelStore();
    }
  };
  let fuelStore: FuelStore = loadFuelStore();
  let fuelRewardMeters = 0;
  let fuelSaveTimer = 0;
  const loadBatteryStore = (): ElectricStore => {
    if (typeof window === 'undefined') return emptyElectricStore();
    try {
      return parseElectricStore(window.localStorage.getItem(ELECTRIC_STORAGE_KEY));
    } catch {
      return emptyElectricStore();
    }
  };
  let batteryStore: ElectricStore = loadBatteryStore();
  let batterySaveTimer = 0;
  let regenActive = false;
  let charging: { stationId: string; x: number; z: number; fromKwh: number; toKwh: number; elapsed: number; duration: number } | null = null;
  let spikeTimer = 0;
  const saveFuelStore = () => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(FUEL_STORAGE_KEY, serializeFuelStore(fuelStore));
    } catch {
      // Speichern ist optional.
    }
  };
  const saveBatteryStore = () => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(ELECTRIC_STORAGE_KEY, serializeElectricStore(batteryStore));
    } catch {
      // Speichern ist optional.
    }
  };
  const fuelHud = (): FuelHud => {
    const entry = fuelEntry(fuelStore, spec);
    const prof = fuelProfile(spec);
    const kmTotal = Math.round((entry.kmMeters / 1000) * 100) / 100;
    const kmRewardMeters = Math.round(fuelRewardMeters);
    if (isElectricSpec(spec)) {
      const eprof = electricProfile(spec)!;
      const bat = batteryEntry(batteryStore, spec);
      const pct = batteryPercent(spec, bat.kwh);
      const consumption = Math.round(electricConsumptionKwh100(spec, Math.abs(state.speed), Math.max(0, lastDrive.throttle)) * 10) / 10;
      const progress = charging ? Math.min(1, charging.elapsed / Math.max(0.1, charging.duration)) : 0;
      return {
        electric: true,
        liters: 0,
        capacity: 0,
        percent: Math.round(pct * 10) / 10,
        rangeKm: Math.round(batteryRangeKm(spec, bat.kwh, eprof.baseKwhPer100) * 10) / 10,
        baseConsumption: eprof.baseKwhPer100,
        low: isBatteryLow(spec, bat.kwh),
        empty: isBatteryEmpty(bat.kwh),
        kmTotal,
        kmRewardMeters,
        kwh: Math.round(bat.kwh * 100) / 100,
        capacityKwh: eprof.capacityKwh,
        consumptionKwh100: consumption,
        regen: regenActive,
        charging: !!charging,
        chargingProgress: Math.round(progress * 1000) / 1000,
      };
    }
    const pct = fuelPercent(spec, entry.liters);
    return {
      electric: false,
      liters: Math.round(entry.liters * 10) / 10,
      capacity: prof.capacity,
      percent: Math.round(pct * 10) / 10,
      rangeKm: Math.round(rangeKm(spec, entry.liters)),
      baseConsumption: prof.base,
      low: isFuelLow(spec, entry.liters),
      empty: isFuelEmpty(entry.liters),
      kmTotal,
      kmRewardMeters,
      kwh: 0,
      capacityKwh: 0,
      consumptionKwh100: 0,
      regen: false,
      charging: false,
      chargingProgress: 0,
    };
  };
  let peds: PedestrianSystem | null = null;
  let pedVisual: PedestrianVisuals | null = null;
  let simTime = 0;
  const visuals = new Map<VehicleId, VehicleVisual>();
  // v1.7: grobe Spielerauto-Stufe, erst jenseits von 15 m Kameraabstand geladen und gezeigt.
  let sceneLoader: GLTFLoader | null = null;
  const playerLods = new Map<VehicleId, VehicleVisual>();
  const playerLodsLoading = new Set<VehicleId>();
  const gltfRoots: THREE.Object3D[] = [];
  // v1.31: Quell-Szenen für die Mehrspieler-Fahrzeuge (echte Modelle, geklont).
  const sourceScenes = new Map<VehicleId, THREE.Group>();

  // Auftrags-Zustand: laufender Auftrag, anvisierter Startpunkt, Sprung, freie Fahrt.
  const missionRun = new MissionRun();
  let previewMissionId: string | null = null;
  let previewDaily = false;
  let freeCombo = 0;
  let nearMissCooldown = 0;
  const jump = {
    active: false,
    y: 0,
    vy: 0,
    vx: 0,
    vz: 0,
    takeoffX: 0,
    takeoffZ: 0,
    yaw: 0,
    rampId: 'old' as StuntRampId,
    flightTime: 0,
    startSpeed: 0,
    clearedContainer: false,
    contact: false,
  };
  // Sichtbare Schraeglage nach einer schiefen oder harten Landung (bleibt bis zum Zuruecksetzen).
  let landingSkew = 0;
  const ringMatIdle = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.38, side: THREE.DoubleSide });
  const ringMatActive = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
  const ringMatDest = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const missionRings: THREE.Mesh[] = [];
  let missionRoot: THREE.Group | null = null;
  let missionArrow: THREE.Mesh | null = null;
  let rampMesh: THREE.Group | null = null;
  let opponentGroup: THREE.Group | null = null;
  // Rennen v1.4: Sitzung, Definition, Ergebnis und Gegner-Autos.
  let raceSession: RaceSession | null = null;
  let raceDef: MissionDef | null = null;
  let raceDaily = false;
  let raceOutcome: { place: number; timeUsed: number; stars: number; prize: number; total: number } | null = null;
  interface MpRaceInternal {
    route: ReturnType<typeof getRaceRoute>;
    routeId: MpRaceRouteId;
    laps: number;
    slot: number;
    phase: 'countdown' | 'running' | 'finished';
    countdown: number;
    go: number;
    elapsed: number;
    completedLaps: number;
    s: number;
    lastRawS: number;
    progress: number;
    finished: boolean;
    finishTime: number | null;
  }
  let mpRace: MpRaceInternal | null = null;
  /** v1.34: Fahndung aus der freien Fahrt für das Mehrspieler-Rennen merken. */
  let mpSavedPolice: WantedSnapshot | null = null;
  const restoreMpPolice = () => {
    const saved = mpSavedPolice;
    mpSavedPolice = null;
    if (police && saved) police.restoreWantedState(saved);
  };
  const mpRaceHud = (): MultiplayerRaceHud | null => {
    if (!mpRace) return null;
    return {
      routeId: mpRace.routeId,
      routeName: mpRace.route.name,
      phase: mpRace.phase,
      countdown: mpRace.countdown,
      go: mpRace.go,
      elapsed: mpRace.elapsed,
      lap: currentRaceLap(mpRace.completedLaps, mpRace.laps),
      laps: mpRace.laps,
      progress: mpRace.progress,
      finished: mpRace.finished,
      finishTime: mpRace.finishTime,
    };
  };
  const raceOpponents: Array<{ visual: VehicleVisual; detail: VehicleVisual | null; model: VehicleId }> = [];
  const racePaints = [0xd9482f, 0x2f7fd9, 0xe8c33a];
  const raceModels: VehicleId[] = ['coupe90', 'pfeil', 'rally'];
  let dealerVisual: DealerVisual | null = null;
  let workshopVisual: WorkshopVisual | null = null;
  let dealerTarget = false;
  let testDrive: TestDrive | null = null;
  let rainSys: RainSystem | null = null;
  // Stimmung, dynamische Tageszeit und Blitz.
  let dynamic = options.dynamic === true;
  let steeringAssist = options.steeringAssist !== false;
  const assistCache = createAssistCache();
  let assistChecksLast = 0;
  let phase = phaseForMood(options.mood);
  let rain = isWetMood(options.mood);
  let lightningFlash = 0;
  let lightningTimer = nextLightningDelay(0.2);
  const rampLowX = STUNT_RAMP.x - STUNT_RAMP.tx * (STUNT_RAMP.length / 2);
  const rampLowZ = STUNT_RAMP.z - STUNT_RAMP.tz * (STUNT_RAMP.length / 2);

  const state = createVehicleState(startPose());
  let ySmooth = 0;
  let emitAccum = 0;
  let snapshotAccum = 0;
  let lastDrive: VehicleInput = makeInput();
  let lastSurface: SurfaceKind = 'road';
  let prevSurface: SurfaceKind = 'road';
  let prevRumble: string | null = null;
  let rumbleCooldown = 0;
  let accelSmooth = 0;
  let snapCamera = true;
  let trauma = 0;
  let shakeTime = 0;
  let prevWheelie = 0;
  let fpsEma = 60;
  let renderMsEma = 2;
  let lastDrawCalls = 0;
  let lastTriangles = 0;

  const camMount = new THREE.Object3D();
  camMount.name = 'camera-mount';
  const camLook = new THREE.Object3D();
  camLook.name = 'camera-look';
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (w < 2 || h < 2) return;
    pixelRatio = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, pixelRatioCap);
    renderer.setPixelRatio(pixelRatio);
    composer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (particles) (particles.points.material as THREE.ShaderMaterial).uniforms.uPixelRatio!.value = renderer.getPixelRatio();
    if (sparks) (sparks.points.material as THREE.ShaderMaterial).uniforms.uPixelRatio!.value = renderer.getPixelRatio();
    if (damageSmoke) (damageSmoke.points.material as THREE.ShaderMaterial).uniforms.uPixelRatio!.value = renderer.getPixelRatio();
  };
  resize();
  window.addEventListener('resize', resize);
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas);

  const updateCameraMount = () => {
    const offset = cameraMode === 'cockpit' ? spec.cockpitCamera : spec.hoodCamera;
    camMount.position.set(offset[0], offset[1], offset[2]);
    camLook.position.set(offset[0], offset[1] - 0.05, offset[2] + 16);
    visuals.get(vehicleId)?.setCockpit(cameraMode === 'cockpit');
  };

  const npcDialogOpen = () => npcs.isOpen();

  const currentDamageHud = (): DamageHud => {
    const condition = conditionFor(damageStore, vehicleId);
    const mods = damageModifiers(condition);
    return {
      condition,
      level: mods.level,
      powerFactor: mods.powerFactor,
      maxSpeedFactor: mods.maxSpeedFactor,
      steerFactor: mods.steerFactor,
      smoke: mods.smoke,
      stalled: stallState.cutoff,
      stuttering: stallState.stutterTime > 0,
    };
  };

  const pushSnapshot = () => {
    const drive = lastDrive;
    const electric = isElectricSpec(spec);
    const rpmNorm = clamp01((state.rpm - spec.idleRpm) / Math.max(1, spec.redline - spec.idleRpm));
    options.onSnapshot?.({
      version: VOLLGAS_VERSION,
      vehicleId,
      vehicleName: spec.name,
      kind: spec.kind,
      speedKmh: formatSpeedKmh(state.speed),
      gear: state.gear,
      gearLabel: electric ? (state.gear < 0 ? 'R' : 'E') : state.gear < 0 ? 'R' : String(state.gear),
      rpmNorm,
      throttle: drive.throttle,
      brake: drive.brake,
      surface: lastSurface,
      cameraMode,
      cameraLabel: cameraModeLabel(cameraMode),
      mood,
      skidding: state.skid > 0.35,
      wheelie: state.wheelie > 0.15,
      paused,
      drawCalls: lastDrawCalls,
      triangles: lastTriangles,
      fps: Math.round(fpsEma),
      pixelRatio: Math.round(pixelRatio * 100) / 100,
      renderMs: Math.round(renderMsEma * 10) / 10,
      mission: missionRun.status === 'running' ? missionRun.hud() : null,
      missionTarget: currentMissionTarget(),
      freeRideCombo: Math.round(freeCombo),
      playerX: Math.round(state.x * 10) / 10,
      playerZ: Math.round(state.z * 10) / 10,
      playerYaw: state.yaw,
      dealer: dealerInfo(),
      workshop: workshopInfo(),
      testDrive: testDrive ? { vehicleId: testDrive.vehicleId, timeLeft: testDrive.timeLeft } : null,
      race: raceSession ? raceSession.hud() : null,
      raceResult: raceOutcome,
      multiplayerRace: mpRaceHud(),
      fuel: fuelHud(),
      station: electric ? null : stationNear(state.x, state.z, simTime),
      chargingStation: electric ? chargingStationNear(state.x, state.z) : null,
      police: police ? police.hud() : EMPTY_POLICE_HUD,
      npcNear: npcDialogOpen() ? null : npcs.nearest(state.x, state.z),
      npcDialog: npcs.view(),
      damage: currentDamageHud(),
      dynamic,
      timeOfDay: Math.round(phase * 1000) / 1000,
      rain,
      flash: Math.round(lightningFlash * 100) / 100,
    });
  };

  /** Wendet eine Stimmung auf Welt, Licht, Regen, Verkehr und Fußgänger an. */
  const applyMoodVisual = (next: MoodId) => {
    if (!assets || !world) return;
    const cfg = MOODS[next];
    world.applyMood(next, assets.hdr[next], assets.env[next]);
    renderer.toneMappingExposure = cfg.exposure;
    bloom.strength = cfg.bloomStrength;
    bloom.radius = cfg.bloomRadius;
    bloom.threshold = cfg.bloomThreshold;
    const lights = headlightsOn(next);
    for (const visual of visuals.values()) visual.setHeadlights(false);
    visuals.get(vehicleId)?.setHeadlights(lights);
    rain = isWetMood(next);
    lightningTimer = nextLightningDelay(0.25);
    lightningFlash = 0;
    world.setFlash(0);
    audio.setRain(rain);
    if (rainSys) {
      rainSys.setEnabled(rain);
      rainSys.setCount(rainDropCount(next, coarse));
    }
    trafficVisual?.setNight(cfg.nightAmount > 0.5);
    pedVisual?.setDensity(pedFactor(next));
  };

  const applyMoodInternal = (next: MoodId) => {
    mood = next;
    dynamic = false;
    applyMoodVisual(next);
  };

  const setDynamicInternal = (on: boolean) => {
    dynamic = on;
    if (on) phase = phaseForMood(mood);
    pushSnapshot();
  };

  const setVehicleInternal = (id: VehicleId) => {
    if (id === vehicleId) return;
    const nextVisual = visuals.get(id);
    if (!nextVisual) return;
    const old = visuals.get(vehicleId);
    if (old) {
      old.root.removeFromParent();
      camMount.removeFromParent();
      camLook.removeFromParent();
      old.setHeadlights(false);
      old.setBrake(false);
    }
    vehicleId = id;
    spec = specFor(id);
    stallState = initialStallState();
    contactCooldown = 0;
    damageSmokeAccum = 0;
    charging = null;
    regenActive = false;
    if (cameraMode === 'cockpit' && spec.kind !== 'motorcycle') {
      // Autos haben jetzt einen eigenen Cockpit-Innenraum.
    }
    resetVehicleState(state, { x: state.x, z: state.z, yaw: state.yaw }, spec);
    if (world && world.isBlocked(state.x, state.z)) {
      resetVehicleState(state, respawnPose(state.x, state.z), spec);
    }
    ySmooth = bergHeightAt(state.x, state.z);
    trauma = 0;
    prevWheelie = 0;
    accelSmooth = 0;
    prevRumble = null;
    nextVisual.root.position.set(state.x, bergHeightAt(state.x, state.z), state.z);
    nextVisual.root.rotation.set(0, state.yaw, 0);
    nextVisual.tilt.rotation.set(0, 0, 0);
    scene.add(nextVisual.root);
    nextVisual.tilt.add(camMount, camLook);
    nextVisual.setCockpit(cameraMode === 'cockpit');
    nextVisual.setPaint(tuningFor(tuningStore, id).paint);
    nextVisual.setHeadlights(headlightsOn(mood));
    updateCameraMount();
    snapCamera = true;
    options.onVehicleChange?.(id);
  };

  const wrapBearing = (a: number): number => {
    let x = a;
    while (x > Math.PI) x -= Math.PI * 2;
    while (x < -Math.PI) x += Math.PI * 2;
    return x;
  };

  const dealerInfo = (): DealerInfo => {
    const dx = DEALER.courtX - state.x;
    const dz = DEALER.courtZ - state.z;
    const distance = Math.hypot(dx, dz);
    return {
      distance,
      bearing: wrapBearing(Math.atan2(dx, dz) - state.yaw),
      near: distance <= DEALER_RETURN_RADIUS + 2.5,
      target: dealerTarget,
    };
  };

  const workshopInfo = (): WorkshopInfo => {
    const dx = WORKSHOP.doorX - state.x;
    const dz = WORKSHOP.doorZ - state.z;
    const distance = Math.hypot(dx, dz);
    return {
      distance,
      bearing: wrapBearing(Math.atan2(dx, dz) - state.yaw),
      near: distance <= WORKSHOP_NEAR_RADIUS,
    };
  };

  const currentMissionTarget = (): MissionTargetInfo | null => {
    if (!previewMissionId || missionRun.status === 'running') return null;
    const def = getMission(previewMissionId);
    if (!def) return null;
    const sp = missionStartPose(def);
    const dx = sp.x - state.x;
    const dz = sp.z - state.z;
    return {
      id: def.id,
      name: def.name,
      type: def.type,
      level: def.level,
      daily: previewDaily,
      distance: Math.hypot(dx, dz),
      bearing: wrapBearing(Math.atan2(dx, dz) - state.yaw),
    };
  };

  const updateRaceVisuals = () => {
    // v1.7: Gegner fahren durchgehend mit dem kompakten LOD-Modell (ca. 22k Dreiecke).
    // Das schwere Detailmodell (ca. 130k) wird im Rennen nicht mehr gezeigt.
    for (let i = 0; i < raceOpponents.length; i += 1) {
      const entry = raceOpponents[i]!;
      const racer = raceSession ? raceSession.racers[i] : null;
      const visual = entry.visual;
      if (!racer) {
        visual.root.visible = false;
        visual.setBrake(false);
        continue;
      }
      visual.root.visible = true;
      visual.root.position.set(racer.x, bergHeightAt(racer.x, racer.z), racer.z);
      visual.root.rotation.set(0, racer.yaw, 0);
      visual.tilt.rotation.set(0, 0, -racer.steer * 0.05);
      for (const wheel of visual.wheels) wheel.rotation.x += racer.speed * 0.008;
      for (const pivot of visual.frontPivots) pivot.rotation.y = -racer.steer;
      visual.setBrake(racer.brake > 0.35);
      visual.setHeadlights(false);
    }
  };

  // v1.31: Mehrspieler-Fahrzeuge – echte Modelle, Namen darüber, weiche Zwischenwerte.
  // Sie sind reine Sicht-Objekte: keine harte Kollision, keine Physik am Spielerauto.
  interface RemoteEntry {
    id: string;
    name: string;
    color: string;
    visual: VehicleVisual;
    label: THREE.Sprite | null;
    target: RemoteRenderPlayer;
    pose: { x: number; z: number; yaw: number };
  }
  const remoteEntries = new Map<string, RemoteEntry>();

  const remoteBlockedAt = (x: number, z: number): boolean => {
    if (!world) return false;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
    if (Math.hypot(x, z) > WORLD_RADIUS) return true;
    return world.isBlocked(x, z);
  };

  const disposeLabel = (label: THREE.Sprite | null) => {
    if (!label) return;
    label.removeFromParent();
    const mat = label.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
  };

  const makeRemoteLabel = (name: string, color: string): THREE.Sprite | null => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 512, 96);
    ctx.fillStyle = 'rgba(16, 21, 19, 0.86)';
    ctx.strokeStyle = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#c6a15b';
    ctx.lineWidth = 4;
    const r = 22;
    ctx.beginPath();
    ctx.moveTo(10 + r, 10);
    ctx.lineTo(502 - r, 10);
    ctx.quadraticCurveTo(502, 10, 502, 10 + r);
    ctx.lineTo(502, 86 - r);
    ctx.quadraticCurveTo(502, 86, 502 - r, 86);
    ctx.lineTo(10 + r, 86);
    ctx.quadraticCurveTo(10, 86, 10, 86 - r);
    ctx.lineTo(10, 10 + r);
    ctx.quadraticCurveTo(10, 10, 10 + r, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = '800 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f3efe4';
    ctx.fillText(name.slice(0, 16), 256, 50);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(0, 2.35, 0);
    sprite.scale.set(4.6, 0.86, 1);
    sprite.renderOrder = 30;
    return sprite;
  };

  const stripRemoteVisual = (visual: VehicleVisual) => {
    for (const light of visual.headlights) light.removeFromParent();
    visual.setHeadlights(false);
    visual.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
  };

  const removeRemoteEntry = (id: string) => {
    const entry = remoteEntries.get(id);
    if (!entry) return;
    disposeLabel(entry.label);
    entry.visual.root.removeFromParent();
    remoteEntries.delete(id);
  };

  const clearRemoteEntries = () => {
    for (const id of [...remoteEntries.keys()]) removeRemoteEntry(id);
  };

  const createRemoteEntry = (p: RemoteRenderPlayer): RemoteEntry | null => {
    const baseSpec = getVehicle(p.vehicleId);
    const source = sourceScenes.get(p.vehicleId);
    if (!source) return null;
    const visual = buildVehicleVisual({ ...baseSpec, paint: p.paint ?? baseSpec.paint }, source.clone(true));
    stripRemoteVisual(visual);
    visual.root.position.set(p.x, bergHeightAt(p.x, p.z) + stuntSurfaceHeightAt(p.x, p.z), p.z);
    visual.root.rotation.set(0, p.yaw, 0);
    const label = makeRemoteLabel(p.name, p.color);
    if (label) visual.root.add(label);
    scene.add(visual.root);
    return { id: p.id, name: p.name, color: p.color, visual, label, target: { ...p }, pose: { x: p.x, z: p.z, yaw: p.yaw } };
  };

  const setRemotePlayersInternal = (players: RemoteRenderPlayer[]) => {
    const wanted = new Set(players.map((p) => p.id));
    for (const id of [...remoteEntries.keys()]) {
      if (!wanted.has(id)) removeRemoteEntry(id);
    }
    for (const p of players) {
      if (![p.x, p.z, p.yaw].every(Number.isFinite)) continue;
      // Nicht in Wänden zeigen: Positionen innerhalb eines Hindernisses werden verworfen.
      if (remoteBlockedAt(p.x, p.z)) continue;
      let entry = remoteEntries.get(p.id);
      if (entry && entry.target.vehicleId !== p.vehicleId) {
        removeRemoteEntry(p.id);
        entry = undefined;
      }
      if (!entry) {
        const created = createRemoteEntry(p);
        if (created) remoteEntries.set(p.id, created);
        continue;
      }
      if (entry.name !== p.name || entry.color !== p.color) {
        disposeLabel(entry.label);
        entry.label = makeRemoteLabel(p.name, p.color);
        if (entry.label) entry.visual.root.add(entry.label);
        entry.name = p.name;
        entry.color = p.color;
      }
      // Kein Sprung durch eine Wand: liegt ein Hindernis zwischen alter und neuer Position, bleibt das Auto stehen.
      if (segmentBlocked(entry.pose, { x: p.x, z: p.z, yaw: p.yaw }, remoteBlockedAt, 2)) continue;
      entry.target = { ...p };
    }
  };

  const updateRemotePlayers = (dt: number) => {
    for (const entry of remoteEntries.values()) {
      const t = entry.target;
      entry.pose = smoothPose(entry.pose, { x: t.x, z: t.z, yaw: t.yaw }, dt, 10);
      const y = bergHeightAt(entry.pose.x, entry.pose.z) + stuntSurfaceHeightAt(entry.pose.x, entry.pose.z);
      entry.visual.root.position.set(entry.pose.x, y, entry.pose.z);
      entry.visual.root.rotation.set(0, entry.pose.yaw, 0);
      for (const wheel of entry.visual.wheels) wheel.rotation.x += t.speed * dt * 2.6;
      for (const pivot of entry.visual.frontPivots) pivot.rotation.y = 0;
      entry.visual.setBrake(t.brake);
      entry.visual.setHeadlights(false);
    }
  };

  /** v1.28: Rennen halten die Polizei komplett heraus (kein Kontakt, keine Strecke, keine Sperren). */
  const setRacePoliceSuspended = (on: boolean) => {
    if (!police) return;
    police.setRaceSuspended(on);
    policeVisual?.setHidden(on);
  };

  /** v1.29: Auf der Autobahn gelten zusätzlich die Leitplanken der Außenfahrbahn als Wand. */
  const raceBlockedAt = (x: number, z: number): boolean => {
    if (world!.isBlocked(x, z)) return true;
    const routeId = raceSession?.route?.id ?? mpRace?.routeId;
    return routeId === 'autobahn' && highwayRaceBlocked(x, z);
  };

  const clearRace = () => {
    raceSession = null;
    mpRace = null;
    raceDef = null;
    raceOutcome = null;
    setRacePoliceSuspended(false);
    restoreMpPolice();
    trafficVisual?.setHidden(false);
    highwayVisual?.setRaceMode(false);
    highwayVisual?.setHidden(false);
    updateRaceVisuals();
  };

  const stopMpRaceInternal = () => {
    if (!mpRace) return;
    mpRace = null;
    setRacePoliceSuspended(false);
    restoreMpPolice();
    trafficVisual?.setHidden(false);
    highwayVisual?.setRaceMode(false);
    highwayVisual?.setHidden(false);
    updateRaceVisuals();
    updateMissionMarkers();
    pushSnapshot();
  };

  const startMpRaceInternal = (config: { routeId: MpRaceRouteId; laps: number; slot?: number; countdownSeconds?: number }) => {
    const route = getRaceRoute(config.routeId);
    const laps = normalizeMpRaceLaps(config.laps, 2);
    const slot = Math.max(0, Math.min(3, Math.floor(config.slot ?? 0)));
    if (raceSession) clearRace();
    if (mpRace) stopMpRaceInternal();
    mpRace = null;
    if (missionRun.status === 'running') {
      missionRun.abort();
      missionRun.takeResult();
    }
    previewMissionId = null;
    previewDaily = false;
    const grid = raceGrid(route);
    const slotPose = grid[slot] ?? grid[3]!;
    const wrappedS = ((slotPose.s % route.length) + route.length) % route.length;
    teleportTo({ x: slotPose.x, z: slotPose.z, yaw: slotPose.yaw });
    mpRace = {
      route,
      routeId: config.routeId,
      laps,
      slot,
      phase: 'countdown',
      countdown: Math.max(0.5, config.countdownSeconds ?? 3.2),
      go: 0,
      elapsed: 0,
      completedLaps: 0,
      s: slotPose.s,
      lastRawS: wrappedS,
      progress: slotPose.s,
      finished: false,
      finishTime: null,
    };
    mpSavedPolice = police ? police.captureWantedState() : null;
    setRacePoliceSuspended(true);
    police?.hideWantedForRace();
    trafficVisual?.setHidden(true);
    highwayVisual?.setRaceMode(false);
    highwayVisual?.setHidden(true);
    freeCombo = 0;
    nearMissCooldown = 0;
    updateRaceVisuals();
    updateMissionMarkers();
    pushSnapshot();
  };

  const restartRaceInternal = () => {
    const def = raceDef;
    if (!def || !def.raceTrack) return;
    raceOutcome = null;
    raceSession = new RaceSession();
    raceSession.start({ routeId: def.raceTrack, laps: def.laps ?? 2, level: def.raceLevel ?? def.level });
    setRacePoliceSuspended(true);
    teleportTo(missionStartPose(def));
    trauma = 0;
    accelSmooth = 0;
    const autobahn = def.raceTrack === 'autobahn';
    highwayVisual?.setRaceMode(autobahn);
    highwayVisual?.setHidden(!autobahn);
    updateRaceVisuals();
    pushSnapshot();
  };

  const startRaceInternal = (def: MissionDef, daily: boolean) => {
    if (!def.raceTrack) return;
    mpRace = null;
    raceDef = def;
    raceDaily = daily;
    raceOutcome = null;
    raceSession = new RaceSession();
    raceSession.start({ routeId: def.raceTrack, laps: def.laps ?? 2, level: def.raceLevel ?? 'leicht' });
    setRacePoliceSuspended(true);
    teleportTo(missionStartPose(def));
    previewMissionId = null;
    previewDaily = false;
    freeCombo = 0;
    nearMissCooldown = 0;
    trafficVisual?.setHidden(true);
    // v1.29: Auf dem Autobahnring bleibt der Autobahn-Verkehr sichtbar, aber ruhig auf der rechten Spur.
    const autobahn = def.raceTrack === 'autobahn';
    highwayVisual?.setRaceMode(autobahn);
    highwayVisual?.setHidden(!autobahn);
    updateRaceVisuals();
    updateMissionMarkers();
  };

  const updateMissionMarkers = () => {
    if (!missionRoot || !missionArrow) return;
    for (const ring of missionRings) ring.visible = false;
    const running = missionRun.status === 'running';
    const def = running ? missionRun.def : previewMissionId ? getMission(previewMissionId) ?? null : null;
    let idx = 0;
    let arrowX: number | null = null;
    let arrowZ = 0;
    let arrowY = 4.6;
    if (def) {
      if (def.type === 'race' || def.type === 'duel' || def.type === 'courier') {
        for (let i = 0; i < checkpointCount(def); i += 1) {
          if (running && i < missionRun.cpIndex) continue;
          const ring = missionRings[idx];
          if (!ring) break;
          idx += 1;
          const p = checkpointPose(def, i);
          ring.visible = true;
          ring.position.set(p.x, 2.35, p.z);
          ring.rotation.y = def.checkpoints ? Math.PI / 2 : p.yaw;
          ring.material = running && i === missionRun.cpIndex ? ringMatActive : ringMatIdle;
          if (running && i === missionRun.cpIndex) {
            arrowX = p.x;
            arrowZ = p.z;
            arrowY = 6.4;
          }
        }
      } else if (def.type === 'delivery' && def.destination) {
        const ring = missionRings[idx];
        if (ring) {
          idx += 1;
          ring.visible = true;
          ring.position.set(def.destination.x, 2.35, def.destination.z);
          ring.rotation.y = 0;
          ring.material = ringMatDest;
          arrowX = def.destination.x;
          arrowZ = def.destination.z;
          arrowY = 6.4;
        }
      } else if (def.type === 'stunt') {
        const rp = missionRampPose(def);
        arrowX = rp.x;
        arrowZ = rp.z;
        arrowY = 4.4;
      }
      if (!running) {
        const sp = missionStartPose(def);
        arrowX = sp.x;
        arrowZ = sp.z;
        arrowY = 3.6;
        const ring = missionRings[idx];
        if (ring && def.type !== 'stunt') {
          ring.visible = true;
          ring.position.set(sp.x, 2.35, sp.z);
          ring.rotation.y = sp.yaw;
          ring.material = ringMatDest;
        }
      }
    }
    if (arrowX !== null) {
      missionArrow.visible = true;
      missionArrow.position.set(arrowX, arrowY + Math.sin(simTime * 3) * 0.25, arrowZ);
    } else {
      missionArrow.visible = false;
    }
    if (dealerVisual) {
      dealerVisual.arrow.visible = dealerTarget;
      dealerVisual.arrow.position.y = 10.5 + Math.sin(simTime * 3) * 0.35;
    }
    if (opponentGroup) {
      const opp = running && def?.type === 'duel' ? missionRun.opponentPose() : null;
      if (opp) {
        opponentGroup.visible = true;
        opponentGroup.position.set(opp.x, 0, opp.z);
        opponentGroup.rotation.y = opp.yaw;
      } else {
        opponentGroup.visible = false;
      }
    }
  };

  const teleportTo = (pose: { x: number; z: number; yaw: number }) => {
    resetVehicleState(state, pose, spec);
    if (world && world.isBlocked(state.x, state.z)) resetVehicleState(state, respawnPose(state.x, state.z), spec);
    emitAccum = 0;
    trauma = 0;
    prevWheelie = 0;
    accelSmooth = 0;
    snapCamera = true;
    ySmooth = bergHeightAt(state.x, state.z) + stuntSurfaceHeightAt(state.x, state.z);
    jump.active = false;
    jump.y = 0;
    jump.vy = 0;
    jump.vx = 0;
    jump.vz = 0;
    jump.flightTime = 0;
    jump.clearedContainer = false;
    jump.contact = false;
    landingSkew = 0;
    const visual = visuals.get(vehicleId);
    if (visual) {
      visual.root.position.set(state.x, ySmooth, state.z);
      visual.root.rotation.set(0, state.yaw, 0);
      visual.tilt.rotation.set(0, 0, 0);
    }
  };

  const beginMission = (def: MissionDef, daily: boolean) => {
    if (def.type === 'rennen') {
      if (missionRun.status === 'running') return;
      startRaceInternal(def, daily);
      return;
    }
    clearRace();
    // v1.20: Fluchtfahrt startet immer ohne Fahndung; Stufe 3 muss selbst aufgebaut werden.
    if (def.type === 'escape') police?.devSetLevel(0);
    teleportTo(missionStartPose(def));
    missionRun.start(def, daily);
    previewMissionId = null;
    previewDaily = false;
    freeCombo = 0;
    nearMissCooldown = 0;
    updateMissionMarkers();
  };

  const finishTestDrive = (reason: 'time' | 'returned' | 'manual') => {
    const info = testDrive;
    if (!info) return;
    testDrive = null;
    if (vehicleId !== info.previous) setVehicleInternal(info.previous);
    options.onTestDriveEnd?.({ vehicleId: info.vehicleId, reason, returnedTo: info.previous });
    pushSnapshot();
  };

  const bankFreeRideInternal = (): number => {
    if (missionRun.status === 'running') return 0;
    const amount = freeRoamPayout(freeCombo);
    freeCombo = 0;
    if (amount > 0) options.onFreeRideBank?.(amount);
    return amount;
  };

  const resetVehicleInternal = () => {
    resetVehicleState(state, respawnPose(state.x, state.z), spec);
    emitAccum = 0;
    stallState = initialStallState();
    contactCooldown = 0;
    damageSmokeAccum = 0;
    trauma = 0;
    prevWheelie = 0;
    accelSmooth = 0;
    snapCamera = true;
    jump.active = false;
    jump.y = 0;
    jump.vy = 0;
    jump.vx = 0;
    jump.vz = 0;
    jump.flightTime = 0;
    landingSkew = 0;
  };

  const ensurePlayerLod = (id: VehicleId) => {
    if (playerLods.has(id) || playerLodsLoading.has(id) || !sceneLoader) return;
    const loader = sceneLoader;
    playerLodsLoading.add(id);
    const base = getVehicle(id);
    loader
      .loadAsync(vehicleModelUrl(base, true))
      .then((gltf) => {
        if (disposed) return;
        gltfRoots.push(gltf.scene);
        const lod = buildVehicleVisual({ ...base, paint: tuningFor(tuningStore, id).paint ?? base.paint ?? 0xffffff }, gltf.scene);
        lod.root.visible = false;
        for (const meshObj of [lod.root]) {
          meshObj.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.castShadow = false;
              mesh.receiveShadow = false;
            }
          });
        }
        scene.add(lod.root);
        playerLods.set(id, lod);
      })
      .catch(() => undefined)
      .finally(() => playerLodsLoading.delete(id));
  };

  /** Zeigt das grobe Spielerauto-Modell, sobald die Kamera mehr als 15 m entfernt ist. */
  const updatePlayerLod = () => {
    const visual = visuals.get(vehicleId);
    if (!visual) return;
    const far = camera.position.distanceTo(visual.root.position) > 15;
    if (far) ensurePlayerLod(vehicleId);
    const lod = playerLods.get(vehicleId);
    if (far && lod) {
      visual.root.visible = false;
      lod.root.visible = true;
      lod.root.position.copy(visual.root.position);
      lod.root.rotation.copy(visual.root.rotation);
      lod.tilt.rotation.copy(visual.tilt.rotation);
      const wheels = Math.min(lod.wheels.length, visual.wheels.length);
      for (let i = 0; i < wheels; i += 1) lod.wheels[i]!.rotation.copy(visual.wheels[i]!.rotation);
      const pivots = Math.min(lod.frontPivots.length, visual.frontPivots.length);
      for (let i = 0; i < pivots; i += 1) lod.frontPivots[i]!.rotation.copy(visual.frontPivots[i]!.rotation);
    } else {
      if (!visual.root.visible) visual.root.visible = true;
      if (lod) lod.root.visible = false;
    }
  };

  const updateCamera = (dt: number) => {
    const speedRatio = Math.min(1, Math.abs(state.speed) / spec.maxSpeed);
    const shake = shakeOffset(trauma, shakeTime);
    if (cameraMode === 'chase') {
      const ideal = chaseCameraPose(state.x, state.z, state.yaw, speedRatio);
      // Beim Beschleunigen zieht die Kamera kurz etwas nach hinten (gedämpft, kein Zucken).
      const pullBack = Math.max(0, Math.min(1, accelSmooth / 8));
      ideal.x -= Math.sin(state.yaw) * pullBack * 1.0;
      ideal.z -= Math.cos(state.yaw) * pullBack * 1.0;
      ideal.y += pullBack * 0.12;
      if (spec.kind === 'motorcycle') {
        // Das Motorrad ist schmaler: Kamera etwas dichter heran und tiefer.
        const pull = 0.76;
        ideal.x = state.x + (ideal.x - state.x) * pull;
        ideal.z = state.z + (ideal.z - state.z) * pull;
        ideal.y = 2.35 + speedRatio * 0.3;
        ideal.ty = 1.05;
      }
      // v1.21: Bergstrecke – Kamera folgt dem Hoehenprofil.
      // v1.22: Stuntpark – Kamera hebt bei Schanzen und in der Flugphase mit.
      const groundY = bergHeightAt(state.x, state.z);
      const rampY = stuntSurfaceHeightAt(state.x, state.z);
      ideal.y += groundY + (jump.active ? jump.y * 0.55 : rampY * 0.8);
      ideal.ty += jump.active ? groundY + jump.y : groundY + rampY;
      if (snapCamera) {
        camPos.set(ideal.x, ideal.y, ideal.z);
        camTarget.set(ideal.tx, ideal.ty, ideal.tz);
        camera.fov = ideal.fov;
      } else {
        const kPos = 1 - Math.exp(-6.5 * dt);
        const kTarget = 1 - Math.exp(-10 * dt);
        const kFov = 1 - Math.exp(-4 * dt);
        camPos.x += (ideal.x - camPos.x) * kPos;
        camPos.y += (ideal.y - camPos.y) * kPos;
        camPos.z += (ideal.z - camPos.z) * kPos;
        camTarget.x += (ideal.tx - camTarget.x) * kTarget;
        camTarget.y += (ideal.ty - camTarget.y) * kTarget;
        camTarget.z += (ideal.tz - camTarget.z) * kTarget;
        camera.fov += (ideal.fov - camera.fov) * kFov;
      }
      camera.position.set(camPos.x + shake.x, camPos.y + shake.y, camPos.z);
      camera.lookAt(camTarget.x + shake.yaw * 14, camTarget.y + shake.pitch * 14, camTarget.z);
      camera.rotateZ(shake.roll);
    } else {
      camMount.getWorldPosition(camPos);
      camLook.getWorldPosition(camTarget);
      camera.position.set(camPos.x + shake.x * 0.4, camPos.y + shake.y * 0.4, camPos.z);
      camera.lookAt(camTarget.x, camTarget.y + shake.pitch * 14, camTarget.z);
      camera.rotateZ(shake.roll * 0.65);
      const targetFov = fovForMode(cameraMode, speedRatio);
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
    }
    camera.updateProjectionMatrix();
    snapCamera = false;
  };

  const applyVisual = (dt: number, surface: SurfaceKind) => {
    const visual = visuals.get(vehicleId);
    if (!visual) return;
    const baseGround = bergHeightAt(state.x, state.z);
    const targetY = baseGround + stuntSurfaceHeightAt(state.x, state.z) + (surface === 'kerb' ? KERB_HEIGHT : 0);
    ySmooth += (targetY - ySmooth) * (1 - Math.exp(-12 * dt));
    // Ruck von Bordstein, Zebrastreifen oder Kanaldeckel: kurzer Hüpfer und Nicker, klingt schnell ab.
    const bump = state.bump;
    const bumpPhase = (1 - bump) * 28;
    const airPitch = jump.active ? Math.max(-0.32, Math.min(0.3, jump.vy * 0.045)) : 0;
    // v1.22: In der Flugphase folgt das Auto der Wurfparabel, am Boden der Schanzenhoehe.
    const rootY = jump.active ? baseGround + jump.y : ySmooth;
    visual.root.position.set(state.x, rootY + bump * 0.045 * Math.sin(bumpPhase), state.z);
    visual.root.rotation.set(0, state.yaw, 0);
    visual.tilt.rotation.set(
      -state.pitch - airPitch + bump * 0.03 * Math.sin(bumpPhase * 1.4),
      0,
      state.roll + landingSkew + bump * 0.016 * Math.sin(bumpPhase * 1.6),
    );
    for (const wheel of visual.wheels) wheel.rotation.x = state.wheelSpin;
    for (const pivot of visual.frontPivots) pivot.rotation.y = -state.steerAngle;
    if (visual.steerNode) visual.steerNode.quaternion.setFromAxisAngle(visual.steerAxis, -state.steerAngle * 0.8);
    visual.setSteer(state.steerAngle);
    const braking =
      !paused &&
      Math.abs(state.speed) > 0.4 &&
      ((lastDrive.brake > 0.1 && state.speed > 0.3) || (lastDrive.handbrake && Math.abs(state.speed) > 1.2));
    visual.setBrake(braking);
  };

  const burstSparks = (nx: number, nz: number, count: number, strength: number) => {
    if (!sparks) return;
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = (1.5 + Math.random() * 4.5) * strength;
      sparks.emit(
        state.x + (Math.random() - 0.5) * 0.5,
        0.18 + Math.random() * 0.35,
        state.z + (Math.random() - 0.5) * 0.5,
        Math.cos(a) * s + nx * 2.2,
        1.2 + Math.random() * 3.2,
        Math.sin(a) * s + nz * 2.2,
        0.26 + Math.random() * 0.2,
        0.26 + Math.random() * 0.34,
        [1.0, 0.68 + Math.random() * 0.2, 0.28],
        0.95,
        -9.5,
      );
    }
  };

  /** v1.26: Schaden anwenden, Fahrwerte neu berechnen und an Page melden. */
  const applyDamageInternal = (impactKmh: number, kind: ImpactKind): void => {
    if (paused || testDrive) return;
    const res = applyImpactDamage(damageStore, vehicleId, impactKmh, kind);
    if (res.damage <= 0) return;
    damageStore = res.store;
    lastImpact = { kind, impactKmh: Math.round(impactKmh * 10) / 10, damage: res.damage, condition: res.condition };
    spec = specFor(vehicleId);
    options.onDamageChange?.(damageStore);
    pushSnapshot();
  };

  /** v1.26: Kontakt mit Verkehrs- und Polizeiautos kostet je nach relativem Tempo Zustand. */
  const checkVehicleContacts = (): void => {
    if (paused || jump.active || contactCooldown > 0) return;
    const reach = spec.kind === 'motorcycle' ? 1.9 : 2.7;
    const tryContact = (x: number, z: number, yaw: number, otherSpeed: number, kind: ImpactKind): boolean => {
      const dx = state.x - x;
      const dz = state.z - z;
      if (Math.hypot(dx, dz) > reach) return false;
      const ovx = Math.sin(yaw) * otherSpeed;
      const ovz = Math.cos(yaw) * otherSpeed;
      const relKmh = Math.hypot(state.vx - ovx, state.vz - ovz) * 3.6;
      if (relKmh < 15) return false;
      contactCooldown = 0.9;
      applyDamageInternal(relKmh, kind);
      const fx = Math.sin(state.yaw);
      const fz = Math.cos(state.yaw);
      // Sanft abbremsen statt durchfahren; das Auto bleibt fahrbar (kein Reset).
      state.vx = state.vx * 0.55 + ovx * 0.25;
      state.vz = state.vz * 0.55 + ovz * 0.25;
      state.speed = state.vx * fx + state.vz * fz;
      state.lateralSpeed = state.vx * -fz + state.vz * fx;
      trauma = Math.min(1, trauma + 0.22);
      audio.impact(Math.min(1, relKmh / 80));
      burstSparks(fx, fz, 8, 0.65);
      return true;
    };
    if (!raceSession && !mpRace && traffic) {
      for (const bot of traffic.bots) {
        if (tryContact(bot.x, bot.z, bot.yaw, bot.v, 'traffic')) return;
      }
    }
    if (police && !raceSession && !mpRace) {
      for (const car of police.cars) {
        if (car.mode === 'idle') continue;
        if (tryContact(car.x, car.z, car.yaw, car.speed, 'police')) return;
      }
    }
  };

  const emitDamageSmoke = (dt: number) => {
    if (!damageSmoke) return;
    const mods = damageModifiers(conditionFor(damageStore, vehicleId));
    if (paused || mods.smoke <= 0) {
      damageSmokeAccum = 0;
      return;
    }
    // v1.28: Qualm bleibt dicht am Heck, ist kürzer und dünner, damit die Straße sichtbar bleibt.
    const density = mods.smoke;
    damageSmokeAccum += dt * (9 + density * 18);
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    const rear = spec.wheelBase * 0.32 + 0.1;
    while (damageSmokeAccum >= 1) {
      damageSmokeAccum -= 1;
      const px = state.x - fx * rear + (Math.random() - 0.5) * 0.4;
      const pz = state.z - fz * rear + (Math.random() - 0.5) * 0.4;
      const g = 0.16 + Math.random() * 0.1;
      damageSmoke.emit(
        px,
        ySmooth + 0.32 + Math.random() * 0.18,
        pz,
        state.vx * 0.08 + (Math.random() - 0.5) * 0.55,
        0.55 + density * 0.25 + Math.random() * 0.45,
        state.vz * 0.08 + (Math.random() - 0.5) * 0.55,
        0.65 + density * 0.35 + Math.random() * 0.4,
        0.45 + density * 0.2 + Math.random() * 0.3,
        [g + 0.04, g + 0.04, g + 0.055],
        Math.min(0.38, 0.15 + density * 0.1),
        0.55,
      );
    }
  };

  const emitParticles = (dt: number) => {
    if (!particles) return;
    const speed = Math.abs(state.speed);
    const wantSmoke = state.skid > 0.28 && speed > 4 && lastSurface !== 'offroad';
    const wantDust = lastSurface === 'offroad' && speed > 3;
    // Nasse Straße: Gischt und Spritzer hinter den Reifen.
    const wantSpray = isWetMood(mood) && lastSurface !== 'offroad' && speed > 2.5;
    if (!wantSmoke && !wantDust && !wantSpray) {
      emitAccum = 0;
      return;
    }
    emitAccum += dt * (wantSmoke ? 26 + state.skid * 58 : wantSpray ? 12 + Math.min(30, speed * 1.0) : 14 + speed * 0.9);
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    const rx = -fz;
    const rz = fx;
    const rear = spec.wheelBase * 0.5;
    while (emitAccum >= 1) {
      emitAccum -= 1;
      const side = (Math.random() * 2 - 1) * (spec.kind === 'car' ? 0.82 : 0.18);
      const px = state.x - fx * rear + rx * side + (Math.random() - 0.5) * 0.35;
      const pz = state.z - fz * rear + rz * side + (Math.random() - 0.5) * 0.35;
      const vx = state.vx * 0.22 + (Math.random() - 0.5) * 1.8 + rx * side * 1.4;
      const vz = state.vz * 0.22 + (Math.random() - 0.5) * 1.8 + rz * side * 1.4;
      if (wantSmoke) {
        const g = 0.74 + Math.random() * 0.16;
        particles.emit(px, ySmooth + 0.22 + Math.random() * 0.25, pz, vx, 0.8 + Math.random() * 1.0, vz, 1.2 + Math.random() * 1.3, 0.85 + Math.random() * 0.7, [g, g, g * 1.04], 0.3 + state.skid * 0.24);
      } else if (wantSpray && Math.random() < 0.75) {
        // Feiner Wassernebel, leicht bläulich, fällt schnell wieder.
        const b = 0.72 + Math.random() * 0.2;
        particles.emit(px, ySmooth + 0.1 + Math.random() * 0.2, pz, vx * 0.7 - fx * speed * 0.12, 0.9 + Math.random() * 1.1, vz * 0.7 - fz * speed * 0.12, 0.7 + Math.random() * 0.8, 0.3 + Math.random() * 0.25, [b * 0.82, b * 0.9, b], 0.24, -6.5);
      } else if (!wantSpray || Math.random() < 0.25) {
        const t = 0.68 + Math.random() * 0.14;
        particles.emit(px, ySmooth + 0.12 + Math.random() * 0.2, pz, vx, 0.45 + Math.random() * 0.7, vz, 1.1 + Math.random() * 1.1, 0.75 + Math.random() * 0.6, [t, t * 0.84, t * 0.62], 0.3);
      }
    }
  };

  /** Ringe, Pfeil, Schanze und Duell-Gegner einmalig in die Szene setzen. */
  const buildMissionVisuals = () => {
    missionRoot = new THREE.Group();
    missionRoot.name = 'mission-visuals';
    const ringGeo = new THREE.TorusGeometry(3.1, 0.2, 10, 28);
    for (let i = 0; i < 12; i += 1) {
      const ring = new THREE.Mesh(ringGeo, ringMatIdle);
      ring.visible = false;
      ring.frustumCulled = false;
      missionRoot.add(ring);
      missionRings.push(ring);
    }
    missionArrow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.3, 4), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    missionArrow.rotation.x = Math.PI;
    missionArrow.visible = false;
    missionRoot.add(missionArrow);

    // Schanze am Stadtrand: sichtbare Rampe, von der Straße aus anfahrbar.
    const ramp = new THREE.Group();
    const len = STUNT_RAMP.length;
    const h = STUNT_RAMP.height;
    const w = STUNT_RAMP.width;
    const angle = Math.atan2(h, len);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.16, Math.hypot(len, h)),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55, metalness: 0.25 }),
    );
    deck.position.set(0, h / 2 + 0.02, (Math.cos(angle) * len) / 2);
    deck.rotation.x = -angle;
    deck.castShadow = true;
    deck.receiveShadow = true;
    ramp.add(deck);
    const supportMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.85 });
    for (const sx of [-w / 2 + 0.12, w / 2 - 0.12]) {
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.22), supportMat);
      back.position.set(sx, h / 2, len * 0.82);
      ramp.add(back);
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, Math.hypot(len, h)), supportMat);
      side.position.set(sx, h / 2, (Math.cos(angle) * len) / 2);
      side.rotation.x = -angle;
      ramp.add(side);
    }
    ramp.position.set(rampLowX, 0, rampLowZ);
    ramp.rotation.y = Math.atan2(STUNT_RAMP.tx, STUNT_RAMP.tz);
    missionRoot.add(ramp);
    rampMesh = ramp;

    // Einfacher Gegner-Wagen für das Duell.
    const opp = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.62, 4.3),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.3 }),
    );
    body.position.y = 0.62;
    body.castShadow = true;
    opp.add(body);
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.52, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.25, metalness: 0.6 }),
    );
    cabin.position.set(0, 1.18, -0.15);
    opp.add(cabin);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.1), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    bar.position.set(0, 1.5, -0.1);
    opp.add(bar);
    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });
    for (const wx of [-0.92, 0.92]) {
      for (const wz of [-1.35, 1.35]) {
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.34, wz);
        opp.add(wheel);
      }
    }
    opp.visible = false;
    missionRoot.add(opp);
    opponentGroup = opp;
    scene.add(missionRoot);
  };

  /** Test-Autopilot (nur DEV) für das Mehrspieler-Rennen: gleiche Strecke, eigene Eingaben. */
  const autoMpRaceInput = (speed: number, dt: number): VehicleInput => {
    if (!mpRace) return makeInput();
    const route = mpRace.route;
    const input = makeInput();
    const proj = projectOnRoute(route, state.x, state.z);
    const look = Math.min(12, 6.5 + Math.abs(speed) * 0.32);
    const targetPose = routePoseAt(route, proj.s + look, Math.max(-0.8, Math.min(0.8, -proj.lateral * 0.35)));
    const desired = Math.atan2(targetPose.x - state.x, targetPose.z - state.z);
    const err = wrapBearing(desired - state.yaw);
    input.steer = Math.max(-1, Math.min(1, -err * 1.8));
    let cap = 21;
    for (let d = 4; d <= 40; d += 4) {
      const p1 = routePoseAt(route, proj.s + d, 0);
      const p2 = routePoseAt(route, proj.s + d + 4, 0);
      const turn = Math.abs(wrapBearing(p2.yaw - p1.yaw));
      const cs = turn > 0.02 ? Math.sqrt((12 * 4) / turn) * 0.58 : 40;
      const allowed = Math.sqrt(cs * cs + 2 * 16 * Math.max(0, d - 4));
      if (allowed < cap) cap = Math.min(cap, allowed);
    }
    if (Math.abs(err) > 0.45) cap = Math.min(cap, 4.0);
    input.throttle = speed < cap - 0.15 ? 1 : 0;
    input.brake = speed > cap + 0.5 ? 1 : 0;
    if (speed < 0.25 && input.throttle > 0 && state.collision) devAutoStuck += dt;
    else devAutoStuck = Math.max(0, devAutoStuck - dt * 2);
    if (devAutoStuck > 1.2) {
      input.throttle = 0;
      input.brake = 1;
      input.steer = -input.steer;
      if (devAutoStuck > 2.6) devAutoStuck = 0;
    }
    return input;
  };

  /** Test-Autopilot (nur DEV): fährt die Rennstrecke über echte Eingaben und Physik. */
  const autoRaceInput = (session: RaceSession, speed: number, dt: number): VehicleInput => {
    const route = session.route;
    if (!route) return makeInput();
    const input = makeInput();
    const proj = projectOnRoute(route, state.x, state.z);
    const look = Math.min(13, 7 + Math.abs(speed) * 0.35);
    const targetPose = routePoseAt(route, proj.s + look, Math.max(-1.0, Math.min(1.0, -proj.lateral * 0.4)));
    const desired = Math.atan2(targetPose.x - state.x, targetPose.z - state.z);
    const err = wrapBearing(desired - state.yaw);
    // Spieler-Physik: positiver Lenkwert dreht yaw nach unten (rechts).
    input.steer = Math.max(-1, Math.min(1, -err * 1.8));
    let cap = 22;
    for (let d = 4; d <= 40; d += 4) {
      const p1 = routePoseAt(route, proj.s + d, 0);
      const p2 = routePoseAt(route, proj.s + d + 4, 0);
      const turn = Math.abs(wrapBearing(p2.yaw - p1.yaw));
      const cs = turn > 0.02 ? Math.sqrt((12 * 4) / turn) * 0.58 : 42;
      const allowed = Math.sqrt(cs * cs + 2 * 16 * Math.max(0, d - 4));
      if (allowed < cap) cap = Math.min(cap, allowed);
    }
    if (Math.abs(err) > 0.45) cap = Math.min(cap, 4.2);
    input.throttle = speed < cap - 0.15 ? 1 : 0;
    input.brake = speed > cap + 0.5 ? 1 : 0;
    if (speed < 0.25 && input.throttle > 0 && state.collision) devAutoStuck += dt;
    else devAutoStuck = Math.max(0, devAutoStuck - dt * 2);
    if (devAutoStuck > 1.2) {
      input.throttle = 0;
      input.brake = 1;
      input.steer = -input.steer;
      if (devAutoStuck > 2.6) devAutoStuck = 0;
    }
    return input;
  };

  /** v1.22: Absprung an einer Schanze starten. */
  const startJumpFromRamp = (ramp: StuntRamp): void => {
    const speed = Math.max(0, state.speed);
    const v = takeoffVelocity(speed, ramp);
    const deckY = Math.max(stuntSurfaceHeightAt(state.x, state.z), ramp.height * 0.82);
    jump.active = true;
    jump.y = deckY;
    jump.vx = v.vx;
    jump.vz = v.vz;
    jump.vy = v.vy;
    jump.takeoffX = state.x;
    jump.takeoffZ = state.z;
    jump.yaw = state.yaw;
    jump.rampId = ramp.id;
    jump.flightTime = 0;
    jump.startSpeed = speed;
    jump.clearedContainer = false;
    jump.contact = false;
    state.vx = jump.vx;
    state.vz = jump.vz;
    trauma = Math.min(1, trauma + 0.05);
    audio.bump(0.32);
  };

  /** v1.22: Landung beenden, bewerten und sichtbar machen (schief, hart oder sauber). */
  const landJump = (contactHit: boolean): void => {
    const flightTime = jump.flightTime;
    const rampId = jump.rampId;
    const hSpeed = Math.hypot(jump.vx, jump.vz);
    const travelYaw = Math.atan2(jump.vx, jump.vz);
    const yawError = wrapBearing(state.yaw - travelYaw);
    const descent = Math.atan2(Math.max(0, -jump.vy), Math.max(1.5, hSpeed));
    const landingSpeed = Math.hypot(hSpeed, jump.vy);
    const contact = contactHit || jump.contact;
    const grade = classifyLanding({ yawError, roll: state.roll, descent, speed: landingSpeed, contact });
    const clearedContainer = jump.clearedContainer;
    const distance = Math.hypot(state.x - jump.takeoffX, state.z - jump.takeoffZ);
    const reason = contact ? 'Container berührt' : grade.hard ? 'Zu hart gelandet' : grade.skew ? 'Schief gelandet' : undefined;
    jump.active = false;
    jump.y = 0;
    jump.vy = 0;
    jump.flightTime = 0;
    // v1.26: Harte Landung oder Container-Kontakt kostet Zustand nach Aufprallgeschwindigkeit.
    if (grade.hard || contact) applyDamageInternal(landingSpeed * 3.6, 'landing');
    if (contact) {
      // Nicht im Container stecken bleiben: sicher vor dem Stapel absetzen.
      state.x = STUNTPARK_CONTAINER.x - 10;
      state.z = STUNTPARK_CONTAINER.z;
      state.yaw = Math.PI / 2;
      state.vx = 0;
      state.vz = 0;
      state.speed = 0;
      jump.vx = 0;
      jump.vz = 0;
    } else {
      state.vx = jump.vx;
      state.vz = jump.vz;
      const nfx = Math.sin(state.yaw);
      const nfz = Math.cos(state.yaw);
      state.speed = state.vx * nfx + state.vz * nfz;
      state.lateralSpeed = state.vx * -nfz + state.vz * nfx;
      if (!grade.clean) state.speed *= grade.hard ? 0.48 : 0.62;
    }
    if (grade.clean) {
      // Saubere Landung: kleiner Bonus in der freien Fahrt, Wagen bleibt gerade.
      landingSkew = 0;
      freeCombo = Math.min(600, freeCombo + 35);
      trauma = Math.min(1, trauma + 0.06);
      audio.bump(0.2);
    } else {
      const dir = Math.abs(yawError) > 0.01 ? Math.sign(yawError) : state.steerAngle >= 0 ? 1 : -1;
      landingSkew = -dir * (grade.skew ? 0.3 : 0.2);
      trauma = Math.min(1, trauma + 0.34);
      audio.impact(0.85);
      burstSparks(Math.sin(state.yaw), Math.cos(state.yaw), 10, 0.8);
    }
    if (missionRun.status === 'running' && missionRun.def?.type === 'stunt') {
      missionRun.reportJump({
        distance,
        yawError,
        roll: state.roll,
        rampId,
        flightTime,
        clean: grade.clean,
        hard: grade.hard,
        contact,
        clearedContainer,
        reason,
      });
    }
    // Falls die Landestelle doch in einer Wand oder ausserhalb liegt: sicher zuruecksetzen.
    const blockedLanding = Boolean(world && world.isBlocked(state.x, state.z));
    if (blockedLanding) {
      resetVehicleState(state, respawnPose(state.x, state.z), spec);
      jump.y = 0;
      landingSkew = 0;
      snapCamera = true;
    }
    if (grade.clean && !blockedLanding) options.onCleanLanding?.();
    ySmooth = bergHeightAt(state.x, state.z) + stuntSurfaceHeightAt(state.x, state.z);
  };

  /** v1.22: Ein Bild in der Luft (Wurfparabel, Luftwiderstand, leichte Ausrichtung). */
  const stepAirborne = (dt: number, steer: number): void => {
    const body = stepFlight(
      { x: state.x, z: state.z, y: jump.y, vx: jump.vx, vz: jump.vz, vy: jump.vy, yaw: state.yaw },
      dt,
      steer,
    );
    jump.flightTime += dt;
    state.x = body.x;
    state.z = body.z;
    state.yaw = body.yaw;
    jump.y = body.y;
    jump.vx = body.vx;
    jump.vz = body.vz;
    jump.vy = body.vy;
    state.vx = body.vx;
    state.vz = body.vz;
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    state.speed = state.vx * fx + state.vz * fz;
    state.lateralSpeed = state.vx * -fz + state.vz * fx;
    state.collision = false;
    state.accelLong = 0;
    state.steerAngle += (steer * 0.22 - state.steerAngle) * Math.min(1, dt * 6);
    state.roll += (steer * 0.26 - state.roll) * Math.min(1, dt * 4);

    // Containerstapel: nur ueberfliegen, jeder Streifer ist Kontakt.
    const c = STUNTPARK_CONTAINER;
    if (!jump.clearedContainer && Math.abs(state.x - c.x) <= c.halfX + 1.3 && Math.abs(state.z - c.z) <= c.halfZ + 0.9 && jump.y < c.height + 0.15) {
      jump.contact = true;
      landJump(true);
      return;
    }
    if (!jump.clearedContainer && state.x > c.x + c.halfX + 2.1 && Math.abs(state.z - c.z) <= c.halfZ + 3.0) {
      jump.clearedContainer = true;
    }

    const groundY = bergHeightAt(state.x, state.z) + stuntSurfaceHeightAt(state.x, state.z);
    if ((jump.y <= groundY + 0.02 && jump.vy < 0) || jump.y < -8) {
      landJump(false);
    }
  };

  const frame = (now: number) => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!ready || !world || !particles || !sparks) return;

    const rawDt = Math.max(0.001, (now - lastNow) / 1000);
    // Bildrate nur aus echten Bildabständen (nicht aus der Physik-Zeit) schätzen.
    if (rawDt < 1.5) fpsEma += (1 / rawDt - fpsEma) * 0.08;
    const dt = Math.min(0.05, rawDt);
    lastNow = now;
    shakeTime += dt;
    contactCooldown = Math.max(0, contactCooldown - dt);

    input.speedKmh = Math.abs(state.speed) * 3.6;
    lastDrive = paused ? makeInput() : input.read(dt);
    // v1.17: Kamera-Wechsel per Gamepad ( Zurück/View-Taste, Standard 8).
    if (input.consumePadCamera()) {
      const camOrder = cameraModesFor(spec.kind);
      const camNext = camOrder[(camOrder.indexOf(cameraMode) + 1) % camOrder.length]!;
      cameraMode = camNext;
      updateCameraMount();
      snapCamera = true;
      options.onCameraChange?.(camNext);
      pushSnapshot();
    }
    if ((raceSession && raceSession.phase !== 'running') || (mpRace && mpRace.phase !== 'running')) {
      // Vor dem Start und nach dem Ziel: kein Gas, Handbremse hält das Auto auf dem Startplatz.
      const hold = makeInput();
      hold.handbrake = true;
      lastDrive = hold;
    } else if (devAutopilot && raceSession) {
      lastDrive = paused ? makeInput() : autoRaceInput(raceSession, state.speed, dt);
    } else if (devAutopilot && mpRace) {
      lastDrive = paused ? makeInput() : autoMpRaceInput(state.speed, dt);
    }
    // v1.10/v1.13: Leerer Tank oder leerer Akku -> Motor nimmt kein Gas mehr an (Auto rollt aus).
    if (!paused) {
      const empty = isElectricSpec(spec)
        ? isBatteryEmpty(batteryEntry(batteryStore, spec).kwh)
        : isFuelEmpty(fuelEntry(fuelStore, spec).liters);
      if (empty) lastDrive.throttle = 0;
      // v1.26: Unter 10 % Zustand stottert der Motor und geht bei zu viel Gas aus (Auto rollt aus).
      if (!jump.active) {
        const stall = stepStallState(stallState, conditionFor(damageStore, vehicleId), lastDrive.throttle, dt);
        stallState = stall.state;
        lastDrive.throttle = stall.throttle;
      }
    }
    // v1.12: Beim Reden steht das Auto – kein Gas, Handbremse hält es fest.
    if (!paused && npcs.isOpen()) {
      lastDrive.throttle = 0;
      lastDrive.handbrake = true;
    }
    const fuelPrevX = state.x;
    const fuelPrevZ = state.z;
    const speedBefore = state.speed;
    if (!paused) {
      if (spikeTimer > 0) {
        spikeTimer = Math.max(0, spikeTimer - dt);
        lastDrive.throttle *= 0.5;
      }
      if (jump.active) {
        // v1.22: In der Luft gibt es keine Bodenhaftung und keine Wandkollision;
        // die Flugphase laeuft als Wurfparabel mit Luftwiderstand.
        assistChecksLast = 0;
        stepAirborne(dt, lastDrive.steer);
      } else {
      // v1.16: Milde Lenkhilfe (abschaltbar) – gilt für Tastatur, Gamepad und Touch gleich.
      const driftRunning = missionRun.status === 'running' && missionRun.def?.type === 'drift';
      if (steeringAssist && !devAutopilot && world) {
        const blockedPoint = (cx: number, cz: number): boolean =>
          raceBlockedAt(cx, cz) || (!raceSession && !mpRace && police ? police.blocksAt(cx, cz) : false);
        let checks = 0;
        lastDrive = applySteeringAssist(
          lastDrive,
          state,
          spec,
          {
            isBlocked: (cx, cz) => {
              checks += 1;
              return blockedPoint(cx, cz);
            },
            route: raceSession?.route ?? mpRace?.route ?? null,
            arena: driftRunning ? { x: PLAZA.x, z: PLAZA.z, radius: PLAZA.radius + 0.8 } : null,
            cache: assistCache,
          },
          dt,
        );
        assistChecksLast = checks;
      } else {
        assistChecksLast = 0;
      }
      advanceVehicle(state, lastDrive, dt, spec, (px, pz) => ({
        surface: surfaceAt(px, pz),
        wet: isWetMood(mood),
        grade: bergGradeAt(px, pz, state.yaw),
        isBlocked: (bx, bz) => {
          const blockedPoint = (cx: number, cz: number): boolean =>
            raceBlockedAt(cx, cz) || (!raceSession && !mpRace && police ? police.blocksAt(cx, cz) : false);
          if (blockedPoint(bx, bz)) return true;
          // v1.15: ganze Fahrzeuglänge prüfen, nicht nur den Mittelpunkt.
          // world.isBlocked hat bereits 1,1 m Puffer (Fahrzeugbreite); vorn/hinten
          // kommen Probepunkte um die Restlänge bis zur Stoßstange dazu.
          const half = Math.max(0, spec.lengthM / 2 - 1.1);
          if (half > 0.01) {
            const fx = Math.sin(state.yaw);
            const fz = Math.cos(state.yaw);
            if (blockedPoint(bx + fx * half, bz + fz * half)) return true;
            if (blockedPoint(bx - fx * half, bz - fz * half)) return true;
          }
          return false;
        },
      }));
      // v1.16: Weicher Drift-Rand statt harter Wand – sanft zurückziehen, Tempo quer erhalten.
      if (driftRunning) {
        const limit = PLAZA.radius + 0.8;
        const dx = state.x - PLAZA.x;
        const dz = state.z - PLAZA.z;
        const r = Math.hypot(dx, dz);
        const softStart = limit - 2.2;
        if (r > softStart && r > 0.01) {
          const nx = dx / r;
          const nz = dz / r;
          const over = r - softStart;
          const outward = state.vx * nx + state.vz * nz;
          if (outward > 0) {
            const damp = Math.min(1, dt * (1.2 + over * 1.8));
            state.vx -= nx * outward * damp;
            state.vz -= nz * outward * damp;
          }
          const pull = Math.min(over, (0.8 + over * 3.0) * dt);
          state.x -= nx * pull;
          state.z -= nz * pull;
          const fx2 = Math.sin(state.yaw);
          const fz2 = Math.cos(state.yaw);
          state.speed = state.vx * fx2 + state.vz * fz2;
          state.lateralSpeed = state.vx * -fz2 + state.vz * fx2;
        }
      }
      if (spikeTimer > 0) {
        // Platter Reifen (v1.14): 4,5 s deutlich weniger Vortrieb und zusätzlicher Rollwiderstand.
        const v = Math.hypot(state.vx, state.vz);
        if (v > 0.001) {
          const scale = Math.max(0, v - 3.2 * dt) / v;
          state.vx *= scale;
          state.vz *= scale;
          state.speed *= scale;
        }
      }
      if (devAutopilot && (raceSession?.route || mpRace?.route)) {
        // Nur Test-Autopilot: weiche Leitplanke, damit der Wagen in engen Gassen nicht in der Wand hängt.
        const r = raceSession?.route ?? mpRace!.route;
        const pj = projectOnRoute(r, state.x, state.z);
        const limit = r.maxLat + 0.8;
        if (Math.abs(pj.lateral) > limit) {
          const excess = pj.lateral - Math.sign(pj.lateral) * limit;
          state.x += excess * pj.tz;
          state.z -= excess * pj.tx;
        }
      }
      }
    }
    // v1.10/v1.13: Verbrauch (Tank oder Akku), Rekuperation, Laden, Kilometer und Kilometer-Prämie.
    if (!paused) {
      const electric = isElectricSpec(spec);
      let nextStore = fuelStore;
      if (electric) {
        regenActive = false;
        const prof = electricProfile(spec)!;
        let bat = batteryEntry(batteryStore, spec).kwh;
        if (charging) {
          charging.elapsed += dt;
          const t = Math.min(1, charging.elapsed / Math.max(0.1, charging.duration));
          bat = charging.fromKwh + (charging.toKwh - charging.fromKwh) * t;
          batteryStore = setBatteryKwh(batteryStore, spec, bat);
          const away = Math.hypot(state.x - charging.x, state.z - charging.z) > 18;
          if (t >= 1 || Math.abs(state.speed) > 1.5 || away) {
            if (t >= 1) saveBatteryStore();
            charging = null;
          }
        } else {
          const regenKw = electricRegenKw(Math.abs(state.speed), lastDrive.throttle, lastDrive.brake);
          regenActive = regenKw > 0 && !isBatteryEmpty(bat);
          if (regenActive) {
            // Rekuperation: Gas weg und Bremsen laden leicht nach (kein Verbrauch in dieser Zeit).
            bat = Math.min(prof.capacityKwh, bat + electricRegenKwh(spec, Math.abs(state.speed), lastDrive.throttle, lastDrive.brake, dt));
          } else if (!isBatteryEmpty(bat)) {
            const used = electricUsedKwh(spec, Math.abs(state.speed), Math.max(0, lastDrive.throttle), dt);
            bat = Math.max(0, bat - used);
          }
          batteryStore = setBatteryKwh(batteryStore, spec, bat);
        }
        batterySaveTimer -= dt;
        if (batterySaveTimer <= 0) {
          batterySaveTimer = 1.5;
          saveBatteryStore();
        }
      } else {
        regenActive = false;
        const entry = fuelEntry(fuelStore, spec);
        if (isFuelEmpty(entry.liters)) {
          if (entry.liters !== 0) nextStore = withFuelEntry(fuelStore, spec.id, { ...entry, liters: 0 });
        } else {
          const burnThrottle = Math.max(0, lastDrive.throttle) + (state.speed < -0.5 ? 0.4 : 0);
          const used = fuelUsedLiters(spec, Math.abs(state.speed), burnThrottle, dt);
          nextStore = withFuelEntry(fuelStore, spec.id, { ...entry, liters: Math.max(0, entry.liters - used) });
        }
      }
      // Nur vorwärts selbst gefahrene Strecke zählt für Kilometer und Prämie (Verbrenner und Elektro).
      const dx = state.x - fuelPrevX;
      const dz = state.z - fuelPrevZ;
      const moved = Math.hypot(dx, dz);
      const forward = dx * Math.sin(state.yaw) + dz * Math.cos(state.yaw);
      if (moved > 0.0001 && moved < 8 && state.speed > 1.0 && forward > moved * 0.5) {
        nextStore = addFuelKm(nextStore, spec, moved);
        fuelRewardMeters += moved;
        while (fuelRewardMeters >= KM_REWARD_METERS) {
          fuelRewardMeters -= KM_REWARD_METERS;
          options.onKmReward?.(KM_REWARD_EURO, KM_REWARD_METERS / 1000);
        }
      }
      if (nextStore !== fuelStore) {
        fuelStore = nextStore;
        fuelSaveTimer -= dt;
        if (fuelSaveTimer <= 0) {
          fuelSaveTimer = 1.5;
          saveFuelStore();
        }
      }
    } else {
      regenActive = false;
    }
    lastSurface = surfaceAt(state.x, state.z);
    const speedNow = Math.abs(state.speed);
    const speedNorm = clamp01(speedNow / spec.maxSpeed);
    const speedKmhNow = speedNow * 3.6;
    accelSmooth += ((paused ? 0 : Math.max(-12, Math.min(12, state.accelLong))) - accelSmooth) * (1 - Math.exp(-3 * dt));

    // Kurzer Ruck bei Bordsteinkante, Zebrastreifen und Kanaldeckel (kein Bremsen, nur ein Hüpfer).
    rumbleCooldown = Math.max(0, rumbleCooldown - dt);
    if (!paused && network) {
      const rumble = roadRumbleAt(state.x, state.z, network.junctions);
      const kerbHit = lastSurface === 'kerb' && prevSurface !== 'kerb';
      if (speedNow > 2.5 && rumbleCooldown <= 0 && (kerbHit || (rumble !== null && rumble !== prevRumble))) {
        const strength = clamp01(speedNow / 24 + 0.15);
        state.bump = Math.max(state.bump, strength);
        trauma = Math.min(1, trauma + 0.04 + 0.05 * strength);
        audio.bump(strength);
        rumbleCooldown = 0.16;
      }
      prevRumble = rumble;
    }
    prevSurface = lastSurface;

    // Trauma: Aufprall, Gelände, Bordsteine, hohes Tempo und Wheelie-Landung.
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    if (state.collision && Math.abs(speedBefore) > 2.2) {
      trauma = Math.min(1, trauma + 0.34 + Math.min(0.4, Math.abs(speedBefore) * 0.014));
      burstSparks(fx, fz, 14, 1.0);
      // v1.17: Aufprall auch hörbar (vorher nur Funken und Kamerawackeln).
      audio.impact(Math.min(1, Math.abs(speedBefore) / 16));
      // v1.26: Wandaufprall kostet Zustand nach Aufprallgeschwindigkeit (unter 15 km/h kein Schaden).
      applyDamageInternal(Math.abs(speedBefore) * 3.6, 'wall');
    }
    if (!paused && lastSurface === 'offroad' && speedNow > 5) {
      trauma = Math.min(0.55, trauma + dt * 0.5);
    } else if (!paused && lastSurface === 'kerb' && speedNow > 9) {
      trauma = Math.min(0.3, trauma + dt * 0.18);
    } else if (!paused && speedNorm > 0.8) {
      trauma = Math.min(0.3, trauma + dt * 0.9 * (speedNorm - 0.76));
    }
    // Leichtes Wackeln ab 120 km/h (gedeckelt, damit es nicht zappelig wird).
    if (!paused && speedKmhNow > 120) {
      trauma = Math.max(trauma, Math.min(0.2, ((speedKmhNow - 120) / 160) * 0.2));
    }
    if (prevWheelie > 0.35 && state.wheelie < 0.12) {
      trauma = Math.min(1, trauma + 0.22);
      const rearX = state.x - fx * spec.wheelBase * 0.5;
      const rearZ = state.z - fz * spec.wheelBase * 0.5;
      for (let i = 0; i < 8; i += 1) {
        const a = Math.random() * Math.PI * 2;
        sparks?.emit(rearX, 0.14, rearZ, Math.cos(a) * (1 + Math.random() * 2.2) - fx * 1.5, 0.6 + Math.random() * 1.4, Math.sin(a) * (1 + Math.random() * 2.2) - fz * 1.5, 0.24, 0.28 + Math.random() * 0.2, [1.0, 0.66, 0.26], 0.85, -9);
      }
    }
    prevWheelie = state.wheelie;
    trauma = decayTrauma(trauma, dt);

    // Verkehr und Fußgänger laufen nur, solange das Spiel läuft (nicht im Pausenmenü).
    if (!paused) {
      simTime += dt;
      if (!raceSession && !mpRace) traffic?.update(dt, simTime, { x: state.x, z: state.z, vx: state.vx, vz: state.vz });
      peds?.update(dt, simTime);
      // Dynamische Tageszeit: langsam durchlaufen (Tag -> Abend -> Nacht -> Tag).
      if (dynamic) {
        phase = stepPhase(phase, dt);
        const nextMood = moodForPhaseFrom(mood, phase);
        if (nextMood !== mood) {
          mood = nextMood;
          applyMoodVisual(nextMood);
          options.onMoodChange?.(nextMood);
        }
      }
      // Regen: ab und zu ein Blitz, der die Szene kurz aufhellt, danach Donner.
      if (rain) {
        lightningTimer -= dt;
        if (lightningTimer <= 0 && lightningFlash <= 0.01) {
          lightningTimer = nextLightningDelay(Math.random());
          lightningFlash = 1;
          window.setTimeout(() => audio.thunder(), 320 + Math.round(Math.random() * 380));
        }
      }
    }
    if (lightningFlash > 0) {
      lightningFlash = Math.max(0, lightningFlash - dt * 3.4);
      world.setFlash(lightningFlash);
    }
    rainSys?.update(dt, state.x, state.z);
    trafficVisual?.update(simTime, state.x, state.z);
    highwayVisual?.update(dt);
    landscapeVisual?.update?.(dt, state.x, state.z);
    fuelVisual?.update(dt);
    chargeVisual?.update(dt);
    parkedVisual?.update(state.x, state.z);
    pedVisual?.update(dt, simTime, state.x, state.z);

    // Harter Crash in diesem Bild (für Aufträge und freie Fahrt).
    const crashedNow = !paused && state.collision && Math.abs(speedBefore) > 2.2;

    // v1.11: Polizei – Vergehen melden, Fahndung, Verfolgung, Sperren, Hubschrauber.
    let policeCaughtThisFrame = false;
    if (police && !paused) {
      const onHw = onHighway(state.x, state.z);
      const speeding = onHw ? speedKmhNow > 135 : lastSurface === 'road' ? speedKmhNow > 88 : speedKmhNow > 78;
      let redLight = false;
      if (network && speedNow > 4 && state.speed > 0) {
        for (const j of network.junctions) {
          const prevD = Math.hypot(fuelPrevX - j.x, fuelPrevZ - j.z);
          const curD = Math.hypot(state.x - j.x, state.z - j.z);
          if (prevD > 11 && curD <= 11) {
            const dx = state.x - j.x;
            const dz = state.z - j.z;
            const alongRing = Math.abs(dx * j.tx + dz * j.tz) >= Math.abs(dx * j.nx + dz * j.nz);
            const c = signalAt(network, j.index, simTime);
            const sig = alongRing ? c.ring : c.side;
            if (sig !== 'green') redLight = true;
            break;
          }
        }
      }
      let nearPolice = false;
      let nearTraffic = false;
      if (crashedNow || speedNow > 5) {
        for (const car of police.cars) {
          if (car.mode === 'idle') continue;
          if (Math.hypot(car.x - state.x, car.z - state.z) < 5.6) {
            nearPolice = true;
            break;
          }
        }
        if (traffic && !nearPolice) {
          for (const bot of traffic.bots) {
            const d = Math.hypot(bot.x - state.x, bot.z - state.z);
            if (d < (crashedNow ? 5.2 : 3.3)) {
              nearTraffic = true;
              break;
            }
          }
        }
      }
      const pvx = (state.x - fuelPrevX) / Math.max(0.001, dt);
      const pvz = (state.z - fuelPrevZ) / Math.max(0.001, dt);
      const pev = police.update({
        x: state.x,
        z: state.z,
        yaw: state.yaw,
        speed: state.speed,
        vx: pvx,
        vz: pvz,
        dt,
        time: simTime,
        infractions: {
          speeding,
          crash: crashedNow && !nearPolice && !nearTraffic,
          hitPolice: crashedNow && nearPolice,
          hitTraffic: crashedNow ? nearTraffic : nearTraffic && speedNow > 5,
          redLight,
        },
        isBlocked: (bx, bz) => world!.isBlocked(bx, bz),
      });
      for (const ev of pev) {
        if (ev.type === 'spike') {
          state.vx *= SPIKE_SLOW_FACTOR;
          state.vz *= SPIKE_SLOW_FACTOR;
          state.speed *= SPIKE_SLOW_FACTOR;
          spikeTimer = 4.5;
          trauma = Math.min(1, trauma + 0.25);
          audio.bump(0.8);
        } else if (ev.type === 'caught') {
          policeCaughtThisFrame = true;
          options.onCaught?.(ev.fine ?? 0, ev.level);
        }
      }
    }
    checkVehicleContacts();
    policeVisual?.update(dt, state.x, state.z);
    if (devSirenDistance !== null) {
      audio.setSiren(true, devSirenDistance, paused, dt);
    } else {
      audio.setSiren(!!police && police.level > 0 && police.sirenDistance !== null, police?.sirenDistance ?? null, paused, dt);
    }

    // Schanzen v1.22: Am oberen Ende einer Schanze hebt das Auto ab.
    // Die Flugphase selbst laeuft oben in stepAirborne (Wurfparabel, Luftwiderstand, Ausrichtung).
    if (!paused && !jump.active) {
      for (const ramp of STUNTPARK_RAMPS) {
        const mdx = state.x - ramp.lowX;
        const mdz = state.z - ramp.lowZ;
        const along = mdx * ramp.tx + mdz * ramp.tz;
        const lat = mdx * ramp.nx + mdz * ramp.nz;
        const movingForward = state.speed > MIN_TAKEOFF_SPEED && Math.cos(state.yaw - ramp.yaw) > 0.55;
        if (movingForward && Math.abs(lat) <= ramp.width * 0.58 && along > ramp.length - 1.0 && along < ramp.length + 1.2) {
          startJumpFromRamp(ramp);
          break;
        }
      }
    }

    // Rennen v1.4: Countdown, Gegner, Platzierung und Zielauswertung.
    if (!paused && raceSession && raceDef) {
      const ev = raceSession.update(dt, { x: state.x, z: state.z, yaw: state.yaw, speed: state.speed }, (bx, bz) => raceBlockedAt(bx, bz));
      if (ev === 'start') audio.blip();
      if (raceSession.resolveCollisions(state, (bx, bz) => raceBlockedAt(bx, bz))) {
        const visualNow = visuals.get(vehicleId);
        if (visualNow) visualNow.root.position.set(state.x, bergHeightAt(state.x, state.z), state.z);
      }
      const rr: RaceResult | null = raceSession.takeResult();
      if (rr) {
        raceOutcome = {
          place: rr.place,
          timeUsed: rr.timeUsed,
          stars: rr.stars,
          prize: racePrize(raceDef.reward, rr.place, raceDaily),
          total: rr.total,
        };
        audio.chime(true);
        const res: FinishPayload = {
          missionId: raceDef.id,
          success: true,
          stars: rr.stars,
          timeUsed: rr.timeUsed,
          place: rr.place,
          prize: raceOutcome.prize,
          daily: raceDaily,
          wallCorrections: raceSession.wallCorrections,
          order: rr.order,
          championship: raceDef.championship,
        };
        options.onMissionFinished?.(res);
      }
      updateRaceVisuals();
    }

    // v1.33: Mehrspieler-Rennen – Countdown, Runden und eigene Zeit laufen im eigenen Browser.
    if (!paused && mpRace) {
      if (mpRace.phase === 'countdown') {
        mpRace.countdown -= dt;
        if (mpRace.countdown <= 0) {
          mpRace.countdown = 0;
          mpRace.phase = 'running';
          mpRace.go = 1.1;
          mpRace.elapsed = 0;
          audio.blip();
        }
      } else if (mpRace.phase === 'running') {
        mpRace.elapsed += dt;
        if (mpRace.go > 0) mpRace.go = Math.max(0, mpRace.go - dt);
        const route = mpRace.route;
        const proj = projectOnRoute(route, state.x, state.z);
        let delta = proj.s - mpRace.lastRawS;
        const half = route.length / 2;
        if (delta < -half) delta += route.length;
        if (delta > half) delta -= route.length;
        mpRace.lastRawS = proj.s;
        mpRace.s += delta;
        if (mpRace.s >= route.length) {
          mpRace.s -= route.length;
          mpRace.completedLaps += 1;
          if (mpRace.completedLaps >= mpRace.laps) {
            mpRace.completedLaps = mpRace.laps;
            mpRace.s = 0;
            mpRace.progress = mpRace.laps * route.length;
            mpRace.finished = true;
            mpRace.finishTime = mpRace.elapsed;
            mpRace.phase = 'finished';
            audio.chime(true);
          }
        }
        if (!mpRace.finished) mpRace.progress = mpRace.completedLaps * route.length + mpRace.s;
      }
    }

    // Aufträge und freie Fahrt.
    if (!paused) {
      if (missionRun.status === 'running' && missionRun.def) {
        const passed = missionRun.update(
          { x: state.x, z: state.z, yaw: state.yaw, speed: state.speed, lateralSpeed: state.lateralSpeed, skid: state.skid, crashed: crashedNow, policeLevel: police?.level ?? 0, busted: policeCaughtThisFrame },
          dt,
        );
        if (passed) audio.blip();
      } else if (previewMissionId) {
        const def = getMission(previewMissionId);
        if (def) {
          const sp = missionStartPose(def);
          if (Math.hypot(state.x - sp.x, state.z - sp.z) < 7.5) beginMission(def, previewDaily);
        }
      }
      // v1.15: Auch Ergebnisse abholen, die außerhalb von update() entstehen
      // (z. B. Stunt-Landung setzt den Status schon im Sprung-Block auf Erfolg).
      const res = missionRun.takeResult();
      if (res) {
        res.daily = missionRun.daily;
        audio.chime(res.success);
        updateMissionMarkers();
        options.onMissionFinished?.(res);
      }
      if (missionRun.status !== 'running' && !raceSession && !mpRace) {
        nearMissCooldown = Math.max(0, nearMissCooldown - dt);
        let nearMiss = false;
        if (traffic && speedNow > 9 && nearMissCooldown <= 0) {
          for (const bot of traffic.bots) {
            const d = Math.hypot(bot.x - state.x, bot.z - state.z);
            if (d > 2.2 && d < 4.4 && bot.v > 3) {
              nearMiss = true;
              nearMissCooldown = 3;
              break;
            }
          }
        }
        freeCombo = freeRideComboStep(
          freeCombo,
          { kmh: speedKmhNow, skid: state.skid, drifting: state.skid > 0.32 && speedKmhNow > 25, nearMiss, crashed: crashedNow },
          dt,
        );
      }
      // Probefahrt: läuft nur beim Fahren (nicht im Pausenmenü) und endet bei Zeit oder Rückkehr zum Hof.
      if (testDrive) {
        const step = stepTestDrive(testDrive, dt, dealerInfo().near);
        if (step.done) finishTestDrive(step.reason ?? 'time');
        else testDrive = step.test;
      }
    }

    updateMissionMarkers();
    applyVisual(dt, lastSurface);
    updateRemotePlayers(dt);
    world.update(dt, state.x, state.z);
    emitParticles(dt);
    emitDamageSmoke(dt);
    particles.update(dt);
    sparks.update(dt);
    damageSmoke?.update(dt);
    updateCamera(dt);
    updatePlayerLod();
    audio.update(state, spec, lastDrive.throttle, paused, dt);

    // Motion Blur nur bei hohem Tempo und guter Bildrate (oder per ?blur=1 erzwungen).
    const blurAllowed = blurParam === '1' || (blurParam !== '0' && fpsEma > 48);
    const speedBlurAmount = clamp01((speedNorm - 0.68) / 0.3) * 0.9;
    // ?blur=1 erzwingt eine sichtbare Unschärfe (nur zur Kontrolle im Entwicklungsmodus).
    const blurAmount = blurParam === '1' ? Math.max(0.35, speedBlurAmount) : blurAllowed ? speedBlurAmount : 0;
    speedBlur.enabled = blurAmount > 0.02;
    speedBlur.uniforms.uStrength!.value = blurAmount;

    snapshotAccum += dt;
    if (snapshotAccum >= 0.07) {
      snapshotAccum = 0;
      pushSnapshot();
    }

    if (!devSkipRender) {
      renderer.info.reset();
      const tRender = performance.now();
      composer.render();
      const renderCost = performance.now() - tRender;
      if (renderCost < 200) renderMsEma += (renderCost - renderMsEma) * 0.1;
      lastDrawCalls = renderer.info.render.calls;
      lastTriangles = renderer.info.render.triangles;
    }
  };

  const init = async () => {
    try {
      if (!renderer.capabilities.isWebGL2) {
        options.onError?.('Dein Browser unterstützt WebGL 2 nicht. Bitte nutze einen aktuellen Browser.');
        return;
      }
      assets = await loadVollgasAssets(renderer, (f) => options.onProgress?.(f * 0.62));
      if (disposed) return;

      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      sceneLoader = loader;
      let loaded = 0;
      const gltfScenes = new Map<VehicleId, THREE.Group>();
      for (const vehicle of VEHICLES) {
        const gltf = await loader.loadAsync(vehicleModelUrl(vehicle));
        if (disposed) return;
        gltfRoots.push(gltf.scene);
        gltfScenes.set(vehicle.id, gltf.scene);
        sourceScenes.set(vehicle.id, gltf.scene);
        const visual = buildVehicleVisual(vehicle, gltf.scene);
        visuals.set(vehicle.id, visual);
        loaded += 1;
        options.onProgress?.(0.62 + (0.28 * loaded) / VEHICLES.length);
      }
      if (disposed) return;
      // Drei Gegner-Autos mit eigenem LOD-Modell und eigener Lackfarbe.
      // Detailmodell wird nur unter 30 m und bei guter Bildrate gezeigt, sonst LOD.
      const stripOpponent = (visual: VehicleVisual) => {
        for (const light of visual.headlights) light.removeFromParent();
        visual.setHeadlights(false);
        visual.root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = false;
            mesh.receiveShadow = false;
          }
        });
        visual.root.visible = false;
      };
      for (let i = 0; i < raceModels.length; i += 1) {
        const modelId = raceModels[i]!;
        const baseSpec = getVehicle(modelId);
        let lodScene: THREE.Group;
        try {
          const gltf = await loader.loadAsync(vehicleModelUrl(baseSpec, true));
          if (disposed) return;
          gltfRoots.push(gltf.scene);
          lodScene = gltf.scene;
        } catch {
          const fallback = gltfScenes.get(modelId);
          if (!fallback) continue;
          lodScene = fallback.clone(true);
        }
        const lodVisual = buildVehicleVisual({ ...baseSpec, paint: racePaints[i]! }, lodScene.clone(true));
        stripOpponent(lodVisual);
        scene.add(lodVisual.root);
        raceOpponents.push({ visual: lodVisual, detail: null, model: modelId });
      }

      world = buildWorld(scene, assets, { shadowMapSize: 1024 });
      world.setFlash(0);
      dealerVisual = buildDealer(scene);
      for (const c of dealerVisual.colliders) world.colliders.push(c);
      workshopVisual = buildWorkshop(scene);
      for (const c of workshopVisual.colliders) world.colliders.push(c);
      landscapeVisual = createLandscape(scene, assets);
      highwayVisual = createHighwayVisuals(scene, assets);
      fuelVisual = createFuelVisuals(scene, assets);
      for (const c of fuelVisual.colliders) world.colliders.push(c);
      chargeVisual = createChargeVisuals(scene, assets);
      for (const c of chargeVisual.colliders) world.colliders.push(c);
      buildMissionVisuals();
      particles = createParticles(200);
      scene.add(particles.points);
      sparks = createParticles(64, { additive: true });
      scene.add(sparks.points);
      damageSmoke = createParticles(160);
      damageSmoke.points.name = 'damage-smoke';
      (damageSmoke.points.material as THREE.ShaderMaterial).uniforms.uPixelRatio!.value = renderer.getPixelRatio();
      scene.add(damageSmoke.points);
      rainSys = createRain(scene, 1150);
      rainSys.setCount(rainDropCount(mood, coarse));

      spec = specFor(vehicleId);
      resetVehicleState(state, startPose(), spec);
      // ?spawn=x,z,yaw setzt den Startpunkt (nur zur Kontrolle im Entwicklungsmodus).
      const spawnParam = params.get('spawn');
      if (spawnParam) {
        const [sx, sz, syaw] = spawnParam.split(',').map(Number);
        if (sx !== undefined && sz !== undefined && syaw !== undefined && [sx, sz, syaw].every(Number.isFinite)) {
          resetVehicleState(state, { x: sx, z: sz, yaw: syaw }, spec);
          if (world.isBlocked(state.x, state.z)) resetVehicleState(state, respawnPose(state.x, state.z), spec);
        }
      }
      ySmooth = bergHeightAt(state.x, state.z);

      // Verkehr (Spur-Netz, Ampeln, Bots) und Fußgänger aufbauen.
      network = createTrafficNetwork();
      traffic = new TrafficSystem(network, { x: state.x, z: state.z });
      trafficVisual = await createTrafficVisuals(scene, network, traffic);
      police = new PoliceSystem({ routes: defaultPatrolRoutes(), mobile: coarse });
      policeVisual = createPoliceVisuals(scene, police);
      parkedVisual = await createParkedVisuals(scene);
      peds = new PedestrianSystem(network);
      options.onProgress?.(0.94);
      pedVisual = await createPedestrianVisuals(scene, peds, npcs);
      if (disposed) return;
      simTime = 0;
      // ?warp=Sekunden lässt Verkehr und Fußgänger vor dem ersten Bild laufen (nur zur Kontrolle).
      const warp = Number(params.get('warp') ?? '0');
      if (Number.isFinite(warp) && warp > 0) {
        const playerAt = { x: state.x, z: state.z, vx: 0, vz: 0 };
        const steps = Math.min(120, warp) * 30;
        for (let i = 0; i < steps; i += 1) {
          simTime += 1 / 30;
          traffic.update(1 / 30, simTime, playerAt);
          highwayVisual?.update(1 / 30);
          peds.update(1 / 30, simTime);
        }
      }
      if (import.meta.env.DEV) {
        const w = window as unknown as Record<string, unknown>;
        w.__vollgasSetRender = (on: boolean) => {
          devSkipRender = !on;
        };
        w.__vollgasSirenProbe = (distance: number | null) => {
          devSirenDistance = distance === null || !Number.isFinite(distance) ? null : Math.max(0, distance);
        };
        w.__vollgasSetFuel = (liters: number) => {
          const entry = fuelEntry(fuelStore, spec);
          fuelStore = setFuelLiters(fuelStore, spec, liters);
          if (entry.kmMeters > 0) fuelStore = withFuelEntry(fuelStore, spec.id, { liters: Math.min(fuelProfile(spec).capacity, Math.max(0, liters)), kmMeters: entry.kmMeters });
          saveFuelStore();
          pushSnapshot();
        };
        w.__vollgasSetBattery = (kwh: number) => {
          if (!isElectricSpec(spec)) return;
          charging = null;
          batteryStore = setBatteryKwh(batteryStore, spec, Number.isFinite(kwh) ? kwh : 0);
          saveBatteryStore();
          pushSnapshot();
        };
        w.__vollgasBlocked = (x: number, z: number) => (world ? world.isBlocked(x, z) : true);
        w.__vollgasPoliceAddHeat = (amount: number) => {
          police?.devAddHeat(Number.isFinite(amount) ? amount : 10);
          pushSnapshot();
        };
        w.__vollgasPoliceSetLevel = (level: number) => {
          police?.devSetLevel(Number.isFinite(level) ? level : 1);
          pushSnapshot();
        };
        w.__vollgasNpcSetTalks = (count: number) => {
          npcs.talks = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
          pushSnapshot();
        };
        w.__vollgasNpcTalk = () => {
          if (!npcs.isOpen() && !paused) {
            const near = npcs.nearest(state.x, state.z);
            if (near) npcs.open(near.id, isNpcNight(mood, phase));
          }
          pushSnapshot();
          return npcs.view();
        };
        w.__vollgasNpcAnswer = (index: number) => {
          if (!npcs.isOpen()) return null;
          const reward = npcs.answer(Number.isFinite(index) ? index : 0, isNpcNight(mood, phase));
          if (reward) options.onNpcReward?.(reward);
          pushSnapshot();
          return reward;
        };
        w.__vollgasDebug = () => ({
          time: Math.round(simTime * 10) / 10,
          player: { x: Math.round(state.x * 10) / 10, z: Math.round(state.z * 10) / 10, elevation: Math.round(bergHeightAt(state.x, state.z) * 10) / 10, grade: Math.round(bergGradeAt(state.x, state.z, state.yaw) * 1000) / 1000, yaw: Math.round(state.yaw * 100) / 100 },
          missionHud: missionRun.status === 'running' ? missionRun.hud() : null,
          traffic: traffic!.debug(simTime),
          signals: network!.junctions.map((j) => {
            const c = signalAt(network!, j.index, simTime);
            return { j: j.index, road: j.road.id, phase: c.phase, ring: c.ring, side: c.side, ped: c.ped };
          }),
          peds: peds!.debug(),
          npcs: npcs.debug(),
          npcNear: npcs.nearest(state.x, state.z),
          npcDialog: npcs.view(),
          npcTalks: npcs.talks,
          render: { drawCalls: lastDrawCalls, triangles: lastTriangles, fps: Math.round(fpsEma) },
          highway: highwayVisual ? highwayVisual.debug() : null,
          fuel: fuelHud(),
          station: isElectricSpec(spec) ? null : stationNear(state.x, state.z, simTime),
          chargingStation: isElectricSpec(spec) ? chargingStationNear(state.x, state.z) : null,
          police: police
            ? {
                ...police.debug(),
                spikeList: police.spikes.map((s) => ({ x: Math.round(s.x * 10) / 10, z: Math.round(s.z * 10) / 10, used: s.used })),
                heliPos: { x: Math.round(police.heli.x * 10) / 10, z: Math.round(police.heli.z * 10) / 10, y: Math.round(police.heli.y * 10) / 10 },
                light: { x: Math.round(police.heli.lightX * 10) / 10, z: Math.round(police.heli.lightZ * 10) / 10 },
                lastKnown: { x: Math.round(police.lastKnownX * 10) / 10, z: Math.round(police.lastKnownZ * 10) / 10 },
              }
            : null,
          audio: audio.debug(),
          physics: {
            speed: Math.round(state.speed * 100) / 100,
            kmh: Math.round(state.speed * 36) / 10,
            puncture: Math.round(spikeTimer * 10) / 10,
            lateralSpeed: Math.round(state.lateralSpeed * 100) / 100,
            yawRate: Math.round(state.yawRate * 1000) / 1000,
            rpm: Math.round(state.rpm),
            gear: state.gear,
            accelLong: Math.round(state.accelLong * 100) / 100,
            steerAngle: Math.round(state.steerAngle * 1000) / 1000,
            pitch: Math.round(state.pitch * 1000) / 1000,
            roll: Math.round(state.roll * 1000) / 1000,
            wheelie: Math.round(state.wheelie * 100) / 100,
            skid: Math.round(state.skid * 100) / 100,
            frontLoad: Math.round(state.frontLoad),
            rearLoad: Math.round(state.rearLoad),
            bump: Math.round(state.bump * 100) / 100,
            shiftTimer: Math.round(state.shiftTimer * 1000) / 1000,
            clamp: state.collision,
          },
          camera: { fov: Math.round(camera.fov * 10) / 10, x: camPos.x, y: camPos.y, z: camPos.z, trauma: Math.round(trauma * 100) / 100, pullBack: Math.round(Math.max(0, Math.min(1, accelSmooth / 8)) * 100) / 100 },
          manholes: MANHOLES.length,
          district: districtAt(state.x, state.z),
          remotePlayers: [...remoteEntries.values()].map((entry) => ({
            id: entry.id,
            name: entry.name,
            vehicleId: entry.target.vehicleId,
            x: Math.round(entry.pose.x * 10) / 10,
            z: Math.round(entry.pose.z * 10) / 10,
            yaw: Math.round(entry.pose.yaw * 100) / 100,
            targetX: Math.round(entry.target.x * 10) / 10,
            targetZ: Math.round(entry.target.z * 10) / 10,
            targetYaw: Math.round(entry.target.yaw * 100) / 100,
            speed: Math.round(entry.target.speed * 10) / 10,
            brake: entry.target.brake,
          })),
          assist: steeringAssist,
          assistPerf: {
            checksLast: assistChecksLast,
            queries: assistCache.queries,
            frames: assistCache.frames,
            budget: assistCache.budget,
            cursor: assistCache.cursor,
          },
          districts: {
            hafenBots: traffic ? traffic.bots.filter((b) => b.loopId === 'districtHafen').length : 0,
            altstadtBots: traffic ? traffic.bots.filter((b) => b.loopId === 'districtAltstadt').length : 0,
            hafenPeds: peds ? peds.peds.filter((p) => p.routeId === 'district-hafen-quay').length : 0,
            altstadtPeds: peds ? peds.peds.filter((p) => p.routeId === 'district-altstadt-markt').length : 0,
          },
          race: raceSession ? { hud: raceSession.hud(), wallCorrections: raceSession.wallCorrections, route: raceSession.route ? { id: raceSession.route.id, length: Math.round(raceSession.route.length * 10) / 10, points: raceSession.route.points, cornerSpeed: raceSession.route.cornerSpeed } : null, racers: raceSession.racers.map((r) => ({ x: Math.round(r.x * 10) / 10, z: Math.round(r.z * 10) / 10, yaw: Math.round(r.yaw * 100) / 100, speed: Math.round(r.speed * 10) / 10, s: Math.round(r.s * 10) / 10, lap: r.lap, lateral: Math.round(r.lateral * 100) / 100, finished: r.finished, finishTime: r.finishTime })) } : null,
          mission: {
            running: missionRun.status === 'running' ? missionRun.def?.id ?? null : null,
            status: missionRun.status,
            timeLeft: Math.round(missionRun.timeLeft * 100) / 100,
            cpIndex: missionRun.cpIndex,
            armed: missionRun.escapeArmed,
            policeLevel: missionRun.policeLevel,
            points: Math.round(missionRun.points),
            combo: Math.round(missionRun.combo * 100) / 100,
            cargo: missionRun.cargo,
            jump: { active: jump.active, y: Math.round(jump.y * 100) / 100, vy: Math.round(jump.vy * 100) / 100 },
            preview: previewMissionId,
            freeCombo: Math.round(freeCombo * 10) / 10,
            target: currentMissionTarget(),
          },
          dealer: { ...dealerInfo(), distance: Math.round(dealerInfo().distance * 10) / 10 },
          workshop: { ...workshopInfo(), distance: Math.round(workshopInfo().distance * 10) / 10 },
          damage: {
            ...currentDamageHud(),
            maxSpeedKmh: Math.round(spec.maxSpeed * 36) / 10,
            store: { ...damageStore },
            lastImpact,
          },
          testDrive: testDrive ? { vehicleId: testDrive.vehicleId, timeLeft: Math.round(testDrive.timeLeft * 100) / 100, previous: testDrive.previous } : null,
          weather: {
            mood,
            dynamic,
            phase: Math.round(phase * 1000) / 1000,
            rain,
            wetGrip: isWetMood(mood) ? 0.85 : 1,
            headlights: headlightsOn(mood),
            flash: Math.round(lightningFlash * 100) / 100,
            rainDrops: rainSys ? rainSys.activeCount() : 0,
            trafficLights: MOODS[mood].nightAmount > 0.5,
          },
        });
      }

      const activeVisual = visuals.get(vehicleId)!;
      activeVisual.setPaint(tuningFor(tuningStore, vehicleId).paint);
      scene.add(activeVisual.root);
      activeVisual.tilt.add(camMount, camLook);
      updateCameraMount();
      applyMoodVisual(mood);

      resize();
      snapCamera = true;
      updateCamera(0);
      applyVisual(0, 'road');
      trafficVisual.update(simTime, state.x, state.z);
      highwayVisual?.update(0);
      fuelVisual?.update(0);
      chargeVisual?.update(0);
      policeVisual?.update(0, state.x, state.z);
      parkedVisual?.update(state.x, state.z);
      pedVisual?.update(0, simTime, state.x, state.z);

      options.onProgress?.(1);
      ready = true;
      lastNow = performance.now();
      pushSnapshot();
      options.onReady?.();
      raf = requestAnimationFrame(frame);
    } catch (error) {
      console.error('[Vollgas] Laden fehlgeschlagen:', error);
      if (!disposed) {
        options.onError?.('Die Spielwelt konnte nicht geladen werden. Bitte lade die Seite neu.');
      }
    }
  };

  void init();

  return {
    setPaused: (next: boolean) => {
      paused = next;
      if (paused) input.reset();
      audio.setPaused(paused);
      lastNow = performance.now();
      pushSnapshot();
    },
    isPaused: () => paused,
    setVehicle: (id: VehicleId) => {
      setVehicleInternal(id);
      pushSnapshot();
    },
    setMood: (next: MoodId) => {
      applyMoodInternal(next);
      pushSnapshot();
    },
    setDynamic: (on: boolean) => {
      setDynamicInternal(on);
    },
    setSteeringAssist: (on: boolean) => {
      steeringAssist = on;
      pushSnapshot();
    },
    setTuning: (store: TuningStore) => {
      tuningStore = { ...store };
      spec = specFor(vehicleId);
      visuals.get(vehicleId)?.setPaint(tuningFor(tuningStore, vehicleId).paint);
      updateCameraMount();
      pushSnapshot();
    },
    setDamage: (store: DamageStore) => {
      damageStore = { ...store };
      stallState = initialStallState();
      contactCooldown = 0;
      damageSmokeAccum = 0;
      spec = specFor(vehicleId);
      updateCameraMount();
      pushSnapshot();
    },
    setCameraMode: (mode: CameraMode) => {
      cameraMode = mode;
      updateCameraMount();
      snapCamera = true;
      pushSnapshot();
      options.onCameraChange?.(mode);
    },
    cycleCamera: () => {
      const order = cameraModesFor(spec.kind);
      const next = order[(order.indexOf(cameraMode) + 1) % order.length]!;
      cameraMode = next;
      updateCameraMount();
      snapCamera = true;
      pushSnapshot();
      options.onCameraChange?.(next);
      return next;
    },
    resetVehicle: () => {
      if (mpRace) return;
      if (raceSession && raceSession.phase === 'finished') {
        restartRaceInternal();
        return;
      }
      resetVehicleInternal();
      pushSnapshot();
    },
    refuel: (liters: number) => {
      if (isElectricSpec(spec) || !Number.isFinite(liters) || liters <= 0) return;
      const entry = fuelEntry(fuelStore, spec);
      fuelStore = setFuelLiters(fuelStore, spec, entry.liters + liters);
      saveFuelStore();
      pushSnapshot();
    },
    startCharge: (stationId: string, kwhToFill: number) => {
      if (!isElectricSpec(spec) || charging) return;
      const st = getChargingStation(stationId);
      if (!st) return;
      const prof = electricProfile(spec);
      if (!prof) return;
      const current = batteryEntry(batteryStore, spec).kwh;
      const plan = chargePlan(spec, current, st.pricePerKwh, st.kwhPerSec);
      const fill = Number.isFinite(kwhToFill) ? Math.min(plan.kwh, Math.max(0, kwhToFill)) : plan.kwh;
      if (fill <= 0.001) return;
      const duration = Math.max(0.5, isFinite(plan.durationSec) && plan.durationSec > 0 ? plan.durationSec : fill / Math.max(1, st.kwhPerSec));
      charging = {
        stationId,
        x: st.x,
        z: st.z,
        fromKwh: current,
        toKwh: Math.min(prof.capacityKwh, current + fill),
        elapsed: 0,
        duration,
      };
      saveBatteryStore();
      pushSnapshot();
    },
    talk: () => {
      if (paused || npcs.isOpen()) return false;
      if (raceSession || mpRace || missionRun.status === 'running') return false;
      const near = npcs.nearest(state.x, state.z);
      if (!near) return false;
      npcs.open(near.id, isNpcNight(mood, phase));
      pushSnapshot();
      return true;
    },
    answerNpc: (index: number) => {
      if (!npcs.isOpen()) return null;
      const reward = npcs.answer(index, isNpcNight(mood, phase));
      if (reward) options.onNpcReward?.(reward);
      pushSnapshot();
      return reward;
    },
    closeNpcDialog: () => {
      if (!npcs.isOpen()) return;
      npcs.close();
      pushSnapshot();
    },
    restartRace: () => {
      restartRaceInternal();
    },
    startMultiplayerRace: (config) => {
      startMpRaceInternal(config);
    },
    stopMultiplayerRace: () => {
      stopMpRaceInternal();
    },
    startAudio: () => audio.start(),
    setMuted: (muted: boolean) => audio.setMuted(muted),
    setVolume: (volume: number) => audio.setVolume(volume),
    startMission: (id: string, daily = false) => {
      const def = getMission(id);
      if (!def || missionRun.status === 'running') return;
      bankFreeRideInternal();
      clearRace();
      beginMission(def, daily);
      pushSnapshot();
    },
    startChampionshipRace: (leagueId: LeagueId, raceIndex: number) => {
      const def = championshipRaceMission(leagueId, raceIndex);
      if (!def || missionRun.status === 'running') return;
      bankFreeRideInternal();
      clearRace();
      beginMission(def, false);
      pushSnapshot();
    },
    setMissionTarget: (id: string | null, daily = false) => {
      if (missionRun.status === 'running') return;
      if (id !== null && !getMission(id)) return;
      previewMissionId = id;
      previewDaily = daily;
      updateMissionMarkers();
      pushSnapshot();
    },
    abortMission: () => {
      if (mpRace) {
        stopMpRaceInternal();
        return;
      }
      if (raceSession) {
        clearRace();
        updateMissionMarkers();
        pushSnapshot();
        return;
      }
      if (missionRun.status !== 'running') return;
      missionRun.abort();
      missionRun.takeResult();
      previewMissionId = null;
      previewDaily = false;
      updateMissionMarkers();
      pushSnapshot();
    },
    bankFreeRide: () => {
      const amount = bankFreeRideInternal();
      pushSnapshot();
      return amount;
    },
    setDealerTarget: (on: boolean) => {
      dealerTarget = on;
      updateMissionMarkers();
      pushSnapshot();
    },
    startTestDrive: (id: VehicleId) => {
      if (testDrive) return;
      const specNext = getVehicle(id);
      if (specNext.id !== id || id === vehicleId) return;
      const td = createTestDrive(id, vehicleId);
      if (!td) return;
      bankFreeRideInternal();
      setVehicleInternal(id);
      testDrive = td;
      pushSnapshot();
    },
    endTestDrive: () => finishTestDrive('manual'),
    setRemotePlayers: (players: RemoteRenderPlayer[]) => setRemotePlayersInternal(players),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      resizeObserver?.disconnect();
      audio.dispose();
      particles?.dispose();
      sparks?.dispose();
      damageSmoke?.dispose();
      rainSys?.dispose();
      trafficVisual?.dispose();
      highwayVisual?.dispose();
      landscapeVisual?.dispose();
      fuelVisual?.dispose();
      chargeVisual?.dispose();
      policeVisual?.dispose();
      parkedVisual?.dispose();
      pedVisual?.dispose();
      dealerVisual?.dispose();
      workshopVisual?.dispose();
      for (const entry of raceOpponents) {
        entry.visual.root.removeFromParent();
        entry.detail?.root.removeFromParent();
      }
      raceOpponents.length = 0;
      for (const mat of [ringMatIdle, ringMatActive, ringMatDest]) mat.dispose();
      if (missionRoot) disposeObject(missionRoot);
      clearRemoteEntries();
      sourceScenes.clear();
      for (const lod of playerLods.values()) lod.dispose();
      playerLods.clear();
      for (const visual of visuals.values()) visual.dispose();
      for (const root of gltfRoots) disposeObject(root);
      visuals.clear();
      world?.dispose();
      assets?.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
