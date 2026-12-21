import * as THREE from 'three';
import type { AudioEngine, SirenKind, SirenVoice } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WeaponId, WebGtaEvents } from '../core/events';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { PlayerModule } from '../player/PlayerModule';
import { segmentBlocked } from '../player/collision';
import { coverExposureMultiplier } from '../player/cover';
import { SILENCER_NOISE_FACTOR } from '../player/equipment';
import type { DamageInfo, DamageTarget } from '../player/targets';
import { VehiclePhysics, type ColliderBox, type VehicleInputState } from '../vehicle/VehiclePhysics';
import { VehicleRig } from '../vehicle/VehicleRig';
import type { VehicleManager } from '../vehicle/VehicleManager';
import { getVehicleSpec } from '../vehicle/vehicleData';
import type { VfxSystem } from '../vfx/VfxSystem';
import { POIS, findNearestNode, type Lane, type RoadGraph, type World } from '../world';
import { getPoliceConfig, findNodeRoute, pickAheadLaneSpawn, pickLaneSpawn, pickNextLane, steeringToTarget, wrapAngle, type PoliceUnitConfig, type SpawnPoint } from './policeAI';
import { PoliceHeli } from './PoliceHeli';
import { PoliceModelKit } from './policeModel';
import { WANTED_THRESHOLDS, WantedSystem, type WantedAdapter, type WantedState } from './wanted';
import {
  SEARCH_ESCALATION_CAP,
  SEARCH_ESCALATION_MAX_CAP,
  createSearchEscalationState,
  searchRadiusForLevel,
  stepSearchEscalation,
  type SearchEscalationState,
} from './gtaSearch';
import {
  CAR_SIGHT_HALF_ANGLE,
  HELI_SIGHT_RANGE,
  OFFICER_SIGHT_HALF_ANGLE,
  planEvade,
  unitSeesPlayer,
  type EvadePlan,
} from './evade';
import {
  OFFICER_STOP_DISTANCE,
  accumulateBustedTimer,
  chooseDetour,
  shouldDeployOfficer,
  shouldOfficerShoot,
  shouldOfficerShootTires,
  officerWeaponForRole,
  OFFICER_RUN_SPEED,
  type OfficerLoadout as OfficerWeaponConfig,
  stepOfficerMovement,
} from './onFoot';
import { TIRE_BIT, TIRE_IDS, findTireHit, tireWorldPosition, type TireTarget } from '../vehicle/tires';
import {
  carDriveByDamage,
  flankDirection,
  maxSimultaneousShooters,
  officerMayFire,
  shouldAdvanceOnReload,
  shouldCallPoliceBackup,
  pickSwatCoverCar,
  registerOfficerShot,
  shouldCarDriveBy,
  swatAdvancing,
  swatCoverPoint,
  tickOfficerBurst,
  type BurstState,
} from './tactics';
import {
  SPIKE_STRIP_HALF_LENGTH,
  computeStealth,
  motorcyclesForLevel,
  officerGear,
  roadblockImpact,
  roadblocksForLevel,
  spikeFlatMask,
  swatGear,
  swatShouldDeploy,
  swatTeamSize,
  vehicleHitsSpikeStrip,
  type OfficerLoadout,
  type SpikeStrip,
  type StealthResult,
} from './response';
import {
  HELI_DEPLOY_OFFICERS,
  createHeliAssaultState,
  stepHeliAssault,
  type HeliAssaultState,
} from './heliAssault';
import { bustedDurationSec, prisonFine, prisonSentenceSec } from './justice';
import {
  CUSTODY_MAX_LEVEL,
  IDLE_CUSTODY,
  custodyLine,
  stepCustody,
  warrantSightFactors,
  type CustodyPhase,
  type CustodyState,
} from './dailyPolice';
import type { ArrestInfo } from './PrisonSystem';
import { POLICE_MOTO_ID, SWAT_VAN_ID, registerEmergencyVehicles } from '../emergency/emergencyVehicles';
import { nearestEmergencyStation } from '../emergency/emergencyLogic';

/** Verbrechen, die Hitze erzeugen (öffentliche Schnittstelle für andere Module, z. B. Verkehr/Fussgänger). */
export type CrimeKind =
  | 'speeding'
  | 'accident'
  | 'pedestrian'
  | 'ramCar'
  | 'shooting'
  | 'npcHit'
  | 'policeCarHit'
  | 'officerHit'
  | 'policeCarStolen'
  | 'policeAttacked'
  | 'carTheft'
  | 'brandishing'
  | 'assault';

const CRIME_HEAT: Readonly<Record<CrimeKind, number>> = {
  // Dauerhaft >108 km/h baut jetzt nur noch langsam Fahndung auf (~0,33 Hitze/s → 1 Stern
  // nach ~30 s), statt in ~22 s auf 3 Sterne zu springen. Andere Delikte bleiben klar spürbar.
  speeding: 0.5,
  accident: 3,
  pedestrian: 8,
  ramCar: 4,
  shooting: 5,
  npcHit: 6,
  policeCarHit: 5,
  officerHit: 10,
  policeCarStolen: 12,
  policeAttacked: 12,
  carTheft: 8,
  brandishing: 4,
  assault: 7,
};

const CRIME_COOLDOWN: Readonly<Record<CrimeKind, number>> = {
  speeding: 1.5,
  accident: 2.0,
  pedestrian: 1.5,
  ramCar: 1.5,
  shooting: 3.0,
  npcHit: 0.8,
  policeCarHit: 0.8,
  officerHit: 0.6,
  policeCarStolen: 2.0,
  policeAttacked: 2.0,
  carTheft: 6.0,
  brandishing: 14.0,
  assault: 3.0,
};

const CRIME_REASON: Readonly<Record<CrimeKind, string>> = {
  speeding: 'Zu schnell gefahren',
  accident: 'Unfall gebaut',
  pedestrian: 'Fussgänger angefahren',
  ramCar: 'Andere Autos gerammt',
  shooting: 'In der Öffentlichkeit geschossen',
  npcHit: 'Mensch getroffen',
  policeCarHit: 'Polizeiauto beschädigt',
  officerHit: 'Polizist getroffen',
  policeCarStolen: 'Polizeiauto gestohlen',
  policeAttacked: 'Polizei bekämpft',
  carTheft: 'Auto gestohlen',
  brandishing: 'Waffe in der Öffentlichkeit gezogen',
  assault: 'Körperverletzung',
};

const MAX_CARS = 12;
const MAX_OFFICERS = 16;
const MAX_MOTOS = 2;
const MAX_ROADBLOCK_SITES = 2;
const BARRIERS_PER_SITE = 2;
const MAX_WEAPON_DROPS = 4;
const WEAPON_DROP_TIME = 35;
const WEAPON_DROP_RADIUS = 2.1;
/** Reichweite, in der ein Polizeiauto einen Beamten zum Aussteigen abstellen kann. */
const CREW_EXIT_DELAY = 0.55;
const OFFICER_HEALTH = 80;
const BUSTED_DURATION = 2.5;
const BUSTED_CAR_RANGE = 4.8;
const BUSTED_OFFICER_RANGE = 3.4;
const BUSTED_FOOT_SPEED = 1.4;
const BUSTED_CAR_SPEED = 15 / 3.6;
const WRECK_LINGER_SECONDS = 7;

interface RoadblockSite {
  active: boolean;
  carA: number;
  carB: number;
  barrierA: number;
  barrierB: number;
  /** Index in this.spikes (-1 = keine). */
  spike: number;
  /** Zwei Beamte hinter der Sperre (-1 = keiner). */
  officerA: number;
  officerB: number;
}

interface SpikeSlot {
  strip: SpikeStrip;
  group: THREE.Group;
}

interface MotoUnit {
  physics: VehiclePhysics;
  rig: VehicleRig;
  input: VehicleInputState;
  active: boolean;
  thinkTimer: number;
  stuckTimer: number;
  spawnTimer: number;
}

interface SwatVanUnit {
  physics: VehiclePhysics;
  rig: VehicleRig;
  input: VehicleInputState;
  active: boolean;
  crew: number;
  crewTimer: number;
  thinkTimer: number;
  stuckTimer: number;
  radioDone: boolean;
}

interface BarrierSlot {
  group: THREE.Group;
  active: boolean;
}

type CarMode = 'inactive' | 'patrol' | 'pursue' | 'roadblock' | 'wreck';

interface PoliceCar {
  index: number;
  id: string;
  physics: VehiclePhysics;
  rig: VehicleRig;
  input: VehicleInputState;
  target: DamageTarget;
  active: boolean;
  mode: CarMode;
  thinkTimer: number;
  repathTimer: number;
  stuckTimer: number;
  ramCooldown: number;
  propRamCooldown: number;
  wreckTimer: number;
  lane: Lane | null;
  laneWp: number;
  route: string[];
  routeIndex: number;
  goalNodeId: string;
  /** Noch im Auto sitzende Beamte, die aussteigen können. */
  crew: number;
  crewTimer: number;
  /** Wie lange das Auto schon (fast) steht, während der Spieler im Auto sitzt. */
  stopTimer: number;
  /** Notruf-Streife (110): startet an der Wache und steigt auch ohne Fahndung aus. */
  backup?: boolean;
  /** Effekt-Takt für Qualm/Funken bei platten Reifen. */
  flatFxTimer: number;
}

interface PoliceOfficer {
  index: number;
  id: string;
  target: DamageTarget;
  group: THREE.Group;
  active: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
  fireTimer: number;
  deadTimer: number;
  /** Auto, aus dem der Beamte ausgestiegen ist (-1 = ohne Auto). */
  fromCar: number;
  /** Sprint-Ausdauer 0..1. */
  stamina: number;
  /** Ausweichrichtung an Ecken (Weltvektor) + Restzeit. */
  detourX: number;
  detourZ: number;
  detourTimer: number;
  lastX: number;
  lastZ: number;
  stuckTimer: number;
  /** Bewaffnung/Ausrüstung je Fahndungsstufe (Pistole, schwer, SWAT). */
  loadout: OfficerLoadout;
  gear: { group: THREE.Group; helmet: THREE.Mesh; shield: THREE.Mesh; vest: THREE.Mesh; gun: THREE.Mesh };
  fromSwat: boolean;
  /** Feuerstoß/Pause-Taktik (v4.1). */
  burst: BurstState;
  /** Kurzes Zusammenzucken nach einem Treffer (0..1). */
  hitFlinch: number;
}

interface WeaponDrop {
  group: THREE.Group;
  active: boolean;
  x: number;
  y: number;
  z: number;
  timer: number;
}

/** Sichtkegel für die Minimap. */
export interface PoliceSightCone {
  x: number;
  z: number;
  heading: number;
  halfAngle: number;
  range: number;
  kind: 'car' | 'officer' | 'heli';
}

export interface PoliceSystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  audio: AudioEngine | null;
  vfx: VfxSystem;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  preset: GraphicsPresetName;
  /** Optionaler Zufallsgenerator (Tests/Debug). */
  random?: () => number;
  /** Optional: true, wenn der Spieler untergetaucht ist (Gebäude/Deckung) – Heli sieht ihn dann nicht. */
  isPlayerHidden?: () => boolean;
  /** Optional: true, wenn der Spieler in einem Tunnel / unterirdisch ist (z. B. U-Bahn). */
  isInTunnel?: () => boolean;
  /** Verhaftung: Gefängnis-Ablauf übernehmen (PrisonSystem). Fehlt der Haken, gilt der alte Busted-Ablauf. */
  onArrest?: (info: ArrestInfo) => void;
}

export interface PoliceDebugState {
  level: number;
  heat: number;
  cooldownAt: number;
  inPursuit: boolean;
  cars: number;
  patrolCars: number;
  roadblocks: number;
  officers: number;
  wrecks: number;
  bustedTimer: number;
  activeVehicleId: string | null;
  preset: string;
  /** Helikopter aktiv (ab hoher Fahndung). */
  heli: boolean;
  /** Heli sieht den Spieler. */
  heliSees: boolean;
  /** Schnelle Flucht per Auto erkannt (Hitze sinkt schneller). */
  fastEscape: boolean;
  /** Spieler gilt als untergetaucht. */
  hidden: boolean;
  /** Autos mit platten Reifen. */
  flatCars: number;
  /** Beamte auf dem Weg (aktive, lebende). */
  officersChasing: number;
  /** Aktive Motorrad-Polizei. */
  motos: number;
  /** SWAT-Van rückt an / ist vor Ort. */
  swat: boolean;
  /** Noch im SWAT-Van sitzende Beamte. */
  swatCrew: number;
  /** Aktive Reifenstachel-Leisten. */
  spikes: number;
  /** Aktueller Sichtbarkeits-Faktor (Verstecken). */
  stealth: number;
  /** Gründe für Verstecken (Gebäude, Dach, dunkle Ecke …). */
  hiddenReasons: string[];
  /** Restzeit Verkleidung/Umlackierung (Sekunden). */
  disguiseSec: number;
  /** Aktueller Fahndungsradius in Metern (Karte/Handy). */
  searchRadius: number;
  /** Suchzeit bis zur nächsten Eskalation (Sekunden). */
  searchTimer: number;
  /** Aktive Polizeieinheiten (Autos, Beamte, Motorräder, SWAT). */
  units: number;
  /** Phase des Heli-Absetzens (orbit/landing/landed/takeoff). */
  heliPhase: string;
  /** Wie oft der Heli schon Beamte abgesetzt hat. */
  heliDeployments: number;
  /** Aktive Beamte an Straßensperren. */
  roadblockOfficers: number;
  /** SWAT-Beamte am Boden. */
  swatOnGround: number;
  /** Polizei-Alltag (v8.9): Haftbefehl aktiv, Verkehrskontrolle unterwegs, Festnahme-Phase 0–1 Sterne. */
  warrantActive: boolean;
  trafficStop: boolean;
  custodyPhase: CustodyPhase;
  custodyTimer: number;
}

/**
 * Polizei, Fahndung und Verhaftung:
 * - WantedSystem (Hitze/Sterne, Abkühlen, Save-Adapter)
 * - gepoolte Polizeiautos (Precinct-9-Modell + Fahrphysik) mit Strassengraph-KI, Sirene/Blaulicht
 * - gepoolte Beamte zu Fuss, Strassensperren, Verhaftung (Busted) und Abschluss-Events
 * - alles andere (Verkehr, HUD, Missionen) dockt über Events bzw. `reportCrime` an.
 */
export class PoliceSystem {
  readonly wantedSystem: WantedSystem;

  private readonly scene: THREE.Scene;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly audio: AudioEngine | null;
  private readonly vfx: VfxSystem;
  private readonly world: World;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly graph: RoadGraph;
  private readonly random: () => number;
  private readonly kit: PoliceModelKit;
  private readonly unsubscribers: Array<() => void> = [];

  private config: PoliceUnitConfig;
  private presetName: string;

  private readonly cars: PoliceCar[] = [];
  /** Rauch-Prüfung (Rauchgranate) und Abklingzeiten für Polizei-Drive-by (v4.1). */
  private smokeCheck: ((x: number, z: number) => boolean) | null = null;
  private readonly carShotCooldowns = new Map<number, number>();
  private readonly motos: MotoUnit[] = [];
  private readonly swatVan: SwatVanUnit;
  private readonly officers: PoliceOfficer[] = [];
  private readonly roadblocks: RoadblockSite[] = [];
  private readonly barriers: BarrierSlot[] = [];
  private readonly spikes: SpikeSlot[] = [];
  private readonly weaponDrops: WeaponDrop[] = [];
  private readonly heli: PoliceHeli;
  private readonly isPlayerHidden: (() => boolean) | null;
  private readonly isInTunnel: (() => boolean) | null;
  private readonly onArrest: ((info: ArrestInfo) => void) | null;
  /** Heli-Lande-Ablauf (Absetzen von zwei Beamten) und aktuelle Landestelle. */
  private readonly heliAssault: HeliAssaultState = createHeliAssaultState();
  private heliLanding: { x: number; y: number; z: number } | null = null;
  /** Wiederverwendete Auto-Positionen für SWAT-Deckung. */
  private readonly coverCarsBuffer: Array<{ x: number; z: number }> = [];

  // Sicht/Verstecken, Verkleidung, SWAT-Funk
  private nightFactor = 0;
  private disguiseSec = 0;
  private swatRadioTimer = 0;
  private motoSpawnTimer = 0;
  private suppressEndMessage = false;
  private lastWantedLevel = 0;
  private currentStealth: StealthResult = {
    multiplier: 1,
    hiddenFromGround: false,
    heliMultiplier: 1,
    reasons: [],
  };

  // Fahndung: Sicht, Heli-Verfolgung, Flucht
  private readonly evadePlan: EvadePlan = {
    inSightForWanted: false,
    sightHeatRate: 0,
    holdCooldown: false,
    coolRateMul: 1,
    fastEscape: false,
    heliHolds: false,
    searchRadius: 0,
    outOfSearchRadius: false,
  };
  private heliSees = false;
  private hiddenNow = false;
  /** Letztes Auto, in dem der Heli den Spieler gesehen hat (Auto-Wechsel bricht die Sicht). */
  private heliLastSeenVehicleId: string | null = null;
  /** Kurze Zeit nach Autowechsel: Heli verliert den Spieler (Untertauchen). */
  private vehicleSwitchGrace = 0;
  /** Letzter bekannter Punkt für den Heli, wenn er den Spieler nicht sieht. */
  private heliLastX = 0;
  private heliLastZ = 0;
  private readonly tireTargets: TireTarget[] = [];
  private searchState: SearchEscalationState = createSearchEscalationState();

  private readonly colliders: ColliderBox[] = [];
  private colliderTimer = 0;
  /** Abklingzeit für die Verstärkungsrufe zu Fuß (Sekunden). */
  private backupCallCooldown = 0;

  private readonly avoidBuffer: Array<{ x: number; z: number }> = [];

  // Wiederverwendeter Zustand (keine Allokation im Frame)
  private time = 0;
  private storyWorld = false;

  setStoryWorld(on: boolean): void {
    this.storyWorld = on;
    if (on) {
      this.wantedSystem.load({ heat: 0, cooldownAt: 0 });
      this.trafficStopTimer = 0;
      this.custody = IDLE_CUSTODY;
      this.custodyNotified = '';
    }
  }

  /** Haftbefehl aktiv (v8.9): Polizisten erkennen den Spieler schneller. */
  setWarrantActive(on: boolean): void {
    this.warrantActive = on === true;
  }

  getWarrantActive(): boolean {
    return this.warrantActive;
  }

  isStoryWorld(): boolean {
    return this.storyWorld;
  }

  /** Zeitpunkt (Sekunden) der letzten Verhaftung – für die Haftbefehl-Prüfung. */
  getArrestTime(): number {
    return this.arrestTime;
  }

  getCustodyPhase(): CustodyPhase {
    return this.custody.phase;
  }

  /**
   * Verkehrskontrolle (v8.9): schickt einen Streifenwagen zum Spieler, der ihn anhält.
   * Der Wagen steuert den Spieler an und bremst in Sichtweite ab.
   */
  requestTrafficStop(): boolean {
    if (this.disposed || this.storyWorld) return false;
    const car = this.findFreeCar();
    if (!car) return false;
    const station = nearestEmergencyStation('police', this.poseX, this.poseZ);
    const fromStation = pickLaneSpawn(this.graph, station.x, station.z, 0, 46, this.random, this.collectAvoid());
    const spawn = fromStation ?? pickLaneSpawn(this.graph, this.poseX, this.poseZ, 26, 60, this.random, this.collectAvoid());
    if (!spawn) return false;
    this.activateCar(car, spawn.x, spawn.z, spawn.heading, 'patrol');
    car.thinkTimer = 0;
    this.trafficStopTimer = 14;
    this.trafficStopX = this.poseX;
    this.trafficStopZ = this.poseZ;
    return true;
  }

  endTrafficStop(): void {
    this.trafficStopTimer = 0;
  }

  /** Abstand zum nächsten aktiven Streifenwagen (für die Verkehrskontrolle). */
  distanceToNearestPatrol(): number {
    let best = Infinity;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || car.mode === 'wreck') continue;
      const d = Math.hypot(car.physics.x - this.poseX, car.physics.z - this.poseZ);
      if (d < best) best = d;
    }
    return best;
  }
  /** Straßennässe 0..1 (Regen): Polizei fährt vorsichtiger. */
  private wetness = 0;
  /** Sichtweiten-Faktor 0..1 aus dem Wetter (Nebel/Regen/Schnee senken die Sicht). */
  private weatherVisibility = 1;
  private poseX = 0;
  private poseY = 0;
  private poseZ = 0;
  private poseVx = 0;
  private poseVz = 0;
  private poseSpeed = 0;
  private poseOnFoot = true;
  /** Wahrnehmungsfaktor des Spielers zu Fuß (Ducken < 1, Sprinten > 1). */
  private poseStealth = 1;

  private spawnTimer = 0;
  private officerSpawnTimer = 0;
  private accidentPointX = 0;
  private accidentPointZ = 0;
  private accidentResponseTimer = 0;
  /** Polizei-Alltag (v8.9): Verkehrskontrolle, Haftbefehl, Festnahme bei 0–1 Sternen. */
  private trafficStopTimer = 0;
  private trafficStopX = 0;
  private trafficStopZ = 0;
  private warrantActive = false;
  private arrestTime = -999;
  private custody: CustodyState = IDLE_CUSTODY;
  private custodyNotified = '';
  private bustedTimer = 0;
  private bustedDuration = BUSTED_DURATION;
  private bustedArmed = false;
  private bustedResisted = false;
  private sirenVoice: SirenVoice | null = null;
  private sirenRetry = 0;
  private lastSirenDist = -1;
  private activeVehicleId: string | null = null;
  private playerDeadHandled = false;
  private hadThreats = false;
  private neutralizedHandled = false;
  private disposed = false;
  private wantedHeatScale = 1;

  private readonly crimeTimes: Record<CrimeKind, number> = {
    speeding: -999,
    accident: -999,
    pedestrian: -999,
    ramCar: -999,
    shooting: -999,
    npcHit: -999,
    policeCarHit: -999,
    officerHit: -999,
    policeCarStolen: -999,
    policeAttacked: -999,
    carTheft: -999,
    brandishing: -999,
    assault: -999,
  };

  private readonly officerOffset = new THREE.Vector3();

  constructor(options: PoliceSystemOptions) {
    this.scene = options.scene;
    this.bus = options.bus;
    this.audio = options.audio;
    this.vfx = options.vfx;
    this.world = options.world;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.graph = options.world.graph;
    this.random = options.random ?? Math.random;
    this.presetName = options.preset;
    this.config = getPoliceConfig(options.preset);
    this.isPlayerHidden = options.isPlayerHidden ?? null;
    this.isInTunnel = options.isInTunnel ?? null;
    this.onArrest = options.onArrest ?? null;
    registerEmergencyVehicles();
    this.kit = new PoliceModelKit();
    this.wantedSystem = new WantedSystem(options.bus);
    this.heli = new PoliceHeli(options.scene);
    this.swatVan = this.buildSwatVan();

    this.buildCarPool();
    this.buildMotoPool();
    this.buildOfficerPool();
    this.buildRoadblocks();
    this.registerEvents();
    this.refreshPose();
  }

  /** Sichtkegel aller Einheiten für die Minimap (leer ohne Fahndung). */
  getSightCones(): PoliceSightCone[] {
    const cones: PoliceSightCone[] = [];
    if (this.disposed || this.wantedSystem.level < 1) return cones;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || (car.mode !== 'pursue' && car.mode !== 'roadblock')) continue;
      cones.push({
        x: car.physics.x,
        z: car.physics.z,
        heading: car.physics.heading,
        halfAngle: CAR_SIGHT_HALF_ANGLE,
        range: this.config.sightRange * this.weatherVisibility,
        kind: 'car',
      });
    }
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (!officer.active || officer.deadTimer > 0) continue;
      cones.push({
        x: officer.x,
        z: officer.z,
        heading: officer.yaw,
        halfAngle: OFFICER_SIGHT_HALF_ANGLE,
        range: 30 * this.weatherVisibility,
        kind: 'officer',
      });
    }
    if (this.heli.active) {
      cones.push({
        x: this.heli.x,
        z: this.heli.z,
        heading: this.heli.yaw,
        halfAngle: 1.15,
        range: Math.min(HELI_SIGHT_RANGE, 55) * this.weatherVisibility,
        kind: 'heli',
      });
    }
    return cones;
  }

  // ------------------------------------------------------------ Öffentliche Schnittstelle

  /** Aktuelles wanted-Objekt { heat, cooldownAt }. */
  get wanted(): WantedState {
    return this.wantedSystem.getState();
  }

  /** Kleine Adapter-Schnittstelle für Save/HUD: getState/save/load. */
  get wantedAdapter(): WantedAdapter {
    return this.wantedSystem.adapter;
  }

  getSaveData(): WantedState {
    return this.wantedSystem.getSaveData();
  }

  loadWanted(state: Partial<WantedState> | null | undefined): void {
    this.wantedSystem.load(state);
  }

  /** Multiplikator auf neue Fahndungshitze (Story-Ende im freien Spiel, 1 = normal). */
  setWantedHeatScale(scale: number): void {
    this.wantedHeatScale = Number.isFinite(scale) ? Math.max(0.25, Math.min(2, scale)) : 1;
  }

  getWantedHeatScale(): number {
    return this.wantedHeatScale;
  }

  /** Meldet ein Verbrechen (z. B. aus Verkehr/Fussgänger). Respektiert interne Cooldowns. */
  reportCrime(kind: CrimeKind, amount?: number): void {
    if (this.disposed || this.storyWorld) return;
    const heat = (amount ?? CRIME_HEAT[kind]) * this.wantedHeatScale;
    const cooldown = CRIME_COOLDOWN[kind];
    if (this.time - this.crimeTimes[kind] < cooldown) return;
    this.crimeTimes[kind] = this.time;
    this.wantedSystem.addHeat(heat, CRIME_REASON[kind]);
    if (kind === 'officerHit' || kind === 'policeAttacked' || kind === 'policeCarStolen') {
      this.audio?.playUiClick(260);
    }
  }

  /**
   * Verkehrsunfall des Spielers (zu schnell oder gerammt): ein Streifenwagen fährt zur Unfallstelle.
   * Leichte Fahndungshitze, damit die Streife auch ohne Stern startet.
   */
  reportAccident(x: number, z: number, severe = false): void {
    if (this.disposed || this.storyWorld) return;
    this.accidentPointX = x;
    this.accidentPointZ = z;
    this.accidentResponseTimer = 16;
    if (this.time - this.crimeTimes.accident >= CRIME_COOLDOWN.accident) {
      this.crimeTimes.accident = this.time;
      this.wantedSystem.addHeat((severe ? 4 : 2.5) * this.wantedHeatScale, 'Verkehrsunfall');
    }
    let nearby = false;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || (car.mode !== 'patrol' && car.mode !== 'pursue')) continue;
      const dx = car.physics.x - x;
      const dz = car.physics.z - z;
      if (dx * dx + dz * dz < 90 * 90) {
        nearby = true;
        break;
      }
    }
    if (!nearby && this.wantedSystem.level === 0) {
      this.spawnPatrolOrPursuit('patrol');
    }
  }

  /**
   * Wird beim Drücken von F aufgerufen, bevor das normale Fahrzeug gewählt wird.
   * Steht der Spieler neben einem Polizeiauto, wird es übernommen (Das Auto aus dem Pool
   * verschwindet, ein Precinct 9 im Fahrzeug-Manager startet an derselben Stelle).
   */
  tryHijackVehicle(manager: VehicleManager): boolean {
    if (this.disposed) return false;
    const pos = this.player.controller.position;
    let best: PoliceCar | null = null;
    let bestDist = 5.4;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || (car.mode !== 'patrol' && car.mode !== 'pursue')) continue;
      const d = Math.hypot(car.physics.x - pos.x, car.physics.z - pos.z);
      if (d < bestDist) {
        best = car;
        bestDist = d;
      }
    }
    if (!best) return false;
    const x = best.physics.x;
    const z = best.physics.z;
    const heading = best.physics.heading;
    const entry = manager.spawnVehicle('precinct9', x, z, heading);
    if (!manager.enterVehicle(entry)) return false;
    const groundY = this.world.getGroundHeight(x, z);
    this.vfx.spawnSpark({ x, y: groundY + 0.8, z }, { count: 8, speed: 5, direction: { x: 0, y: 1, z: 0 }, spread: 0.8 });
    this.audio?.playImpact(0.9, true);
    this.deactivateCar(best);
    this.wantedSystem.addHeat(CRIME_HEAT.policeCarStolen, CRIME_REASON.policeCarStolen);
    this.bus.emit('onNotification', {
      text: 'Polizeiauto gestohlen! Die Fahndung steigt.',
      tone: 'warning',
      durationMs: 2400,
    });
    return true;
  }

  setPreset(preset: GraphicsPresetName | string): void {
    this.presetName = preset;
    this.config = getPoliceConfig(preset);
    this.bus.emit('onWantedChange', {
      level: this.wantedSystem.level,
      previousLevel: this.wantedSystem.level,
      heat: Math.round(this.wantedSystem.heat * 10) / 10,
      inPursuit: this.wantedSystem.inPursuit,
      reason: 'Preset gewechselt',
    });
  }

  /** Debug/Test: Verhaftung sofort auslösen (z. B. für den Gefängnis-Ablauf im Browser-Test). */
  debugArrest(level = 2): void {
    if (this.disposed) return;
    const lvl = Math.max(1, Math.min(5, Math.round(level)));
    const thresholds = [0, 10, 25, 45, 65, 85];
    this.wantedSystem.addHeat(thresholds[lvl] ?? 25, 'Debug-Verhaftung');
    this.bustedArmed = this.player.combat.weaponId !== 'fists';
    this.bustedResisted = false;
    this.triggerBusted();
  }

  getDebugState(): PoliceDebugState {
    let cars = 0;
    let patrolCars = 0;
    let wrecks = 0;
    for (const car of this.cars) {
      if (!car.active) continue;
      if (car.mode === 'wreck') wrecks += 1;
      else if (car.mode === 'patrol' || car.mode === 'pursue') {
        cars += 1;
        if (car.mode === 'patrol') patrolCars += 1;
      }
    }
    let roadblocks = 0;
    for (const site of this.roadblocks) if (site.active) roadblocks += 1;
    let officers = 0;
    let chasing = 0;
    for (const officer of this.officers) {
      if (officer.active && officer.deadTimer <= 0) {
        officers += 1;
        chasing += 1;
      }
    }
    let flatCars = 0;
    for (const car of this.cars) {
      if (car.active && car.mode !== 'wreck' && car.physics.tireMask !== 0) flatCars += 1;
    }
    return {
      level: this.wantedSystem.level,
      heat: Math.round(this.wantedSystem.heat * 10) / 10,
      cooldownAt: this.wantedSystem.cooldownAt,
      inPursuit: this.wantedSystem.inPursuit,
      cars,
      patrolCars,
      roadblocks,
      officers,
      wrecks,
      bustedTimer: Math.round(this.bustedTimer * 100) / 100,
      activeVehicleId: this.activeVehicleId,
      preset: this.presetName,
      heli: this.heli.active,
      heliSees: this.heliSees,
      fastEscape: this.evadePlan.fastEscape,
      hidden: this.hiddenNow,
      flatCars,
      officersChasing: chasing,
      motos: this.motos.filter((m) => m.active).length,
      swat: this.swatVan.active,
      swatCrew: this.swatVan.active ? this.swatVan.crew : 0,
      spikes: this.spikes.filter((s) => s.strip.active).length,
      stealth: Math.round(this.currentStealth.multiplier * 100) / 100,
      hiddenReasons: [...this.currentStealth.reasons],
      disguiseSec: Math.round(this.disguiseSec * 10) / 10,
      searchRadius: searchRadiusForLevel(this.wantedSystem.level),
      searchTimer: Math.round(this.searchState.searchTimer * 10) / 10,
      units: this.countPursuitUnits(),
      heliPhase: this.heliAssault.phase,
      heliDeployments: this.heliAssault.deployments,
      roadblockOfficers: this.countRoadblockOfficers(),
      swatOnGround: this.officers.filter((o) => o.active && o.deadTimer <= 0 && o.loadout === 'swat').length,
      warrantActive: this.warrantActive,
      trafficStop: this.trafficStopTimer > 0,
      custodyPhase: this.custody.phase,
      custodyTimer: Math.round(this.custody.timer * 100) / 100,
    };
  }

  /** Beamte, die gerade an einer aktiven Straßensperre stehen. */
  private countRoadblockOfficers(): number {
    let count = 0;
    for (const site of this.roadblocks) {
      if (!site.active) continue;
      const a = site.officerA >= 0 ? this.officers[site.officerA] : undefined;
      const b = site.officerB >= 0 ? this.officers[site.officerB] : undefined;
      if (a?.active && a.deadTimer <= 0) count += 1;
      if (b?.active && b.deadTimer <= 0) count += 1;
    }
    return count;
  }

  /**
   * Audio-Hilfe: Abstand zum nächsten aktiven Einsatzfahrzeug (für die Sirene:
   * näher = lauter) und Helikopter-Position. Additiv, rein lesend.
   */
  getAudioState(listenerX: number, listenerZ: number): {
    inPursuit: boolean;
    level: number;
    sirenDistance: number;
    heliActive: boolean;
    heliX: number;
    heliZ: number;
  } {
    let sirenDistance = Infinity;
    for (const car of this.cars) {
      if (!car.active || car.mode === 'wreck' || car.mode === 'inactive') continue;
      const d = Math.hypot(car.physics.x - listenerX, car.physics.z - listenerZ);
      if (d < sirenDistance) sirenDistance = d;
    }
    if (this.swatVan.active) {
      const d = Math.hypot(this.swatVan.physics.x - listenerX, this.swatVan.physics.z - listenerZ);
      if (d < sirenDistance) sirenDistance = d;
    }
    for (const moto of this.motos) {
      if (!moto.active) continue;
      const d = Math.hypot(moto.physics.x - listenerX, moto.physics.z - listenerZ);
      if (d < sirenDistance) sirenDistance = d;
    }
    return {
      inPursuit: this.wantedSystem.inPursuit,
      level: this.wantedSystem.level,
      sirenDistance,
      heliActive: this.heli.active,
      heliX: this.heli.x,
      heliZ: this.heli.z,
    };
  }

  // ------------------------------------------------------------ Aufbau der Pools

  private buildCarPool(): void {
    const spec = getVehicleSpec('precinct9');
    for (let i = 0; i < MAX_CARS; i += 1) {
      const physics = new VehiclePhysics(spec);
      physics.reset(0, 0, 0);
      const rig = new VehicleRig(spec);
      rig.root.visible = false;
      this.scene.add(rig.root);
      const input: VehicleInputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
      const target: DamageTarget = {
        id: `police_car_${i}`,
        kind: 'vehicle',
        health: spec.maxHealth,
        maxHealth: spec.maxHealth,
        alive: false,
        center: new THREE.Vector3(0, 0.9, 0),
        radius: 1.8,
        useSphere: true,
        onDamage: (info: DamageInfo) => this.onPoliceCarHit(i, info),
      };
      this.unsubscribers.push(this.player.targets.register(target));
      const car: PoliceCar = {
        index: i,
        id: `police_car_${i}`,
        physics,
        rig,
        input,
        target,
        active: false,
        mode: 'inactive',
        thinkTimer: 0,
        repathTimer: 0,
        stuckTimer: 0,
        ramCooldown: 0,
        propRamCooldown: 0,
        wreckTimer: 0,
        lane: null,
        laneWp: 0,
        route: [],
        routeIndex: 0,
        goalNodeId: '',
        crew: 0,
        crewTimer: 0,
        stopTimer: 0,
        flatFxTimer: 0,
      };
      this.cars.push(car);
    }
  }

  private buildMotoPool(): void {
    const spec = getVehicleSpec(POLICE_MOTO_ID);
    for (let i = 0; i < MAX_MOTOS; i += 1) {
      const physics = new VehiclePhysics(spec);
      physics.reset(0, 0, 0);
      const rig = new VehicleRig(spec);
      rig.root.visible = false;
      this.scene.add(rig.root);
      const input: VehicleInputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
      this.motos.push({ physics, rig, input, active: false, thinkTimer: 0, stuckTimer: 0, spawnTimer: 0 });
    }
  }

  private buildSwatVan(): SwatVanUnit {
    const spec = getVehicleSpec(SWAT_VAN_ID);
    const physics = new VehiclePhysics(spec);
    physics.reset(0, 0, 0);
    const rig = new VehicleRig(spec);
    rig.root.visible = false;
    this.scene.add(rig.root);
    const input: VehicleInputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    return { physics, rig, input, active: false, crew: 0, crewTimer: 0, thinkTimer: 0, stuckTimer: 0, radioDone: false };
  }

  private buildOfficerPool(): void {
    for (let i = 0; i < MAX_OFFICERS; i += 1) {
      const group = this.kit.createOfficer();
      const gear = this.kit.createOfficerGear();
      group.add(gear.group);
      this.scene.add(group);
      const target: DamageTarget = {
        id: `police_officer_${i}`,
        kind: 'npc',
        health: OFFICER_HEALTH,
        maxHealth: OFFICER_HEALTH,
        alive: false,
        center: new THREE.Vector3(0, 1.2, 0),
        radius: 0.55,
        headCenter: new THREE.Vector3(0, 1.6, 0),
        headRadius: 0.24,
        onDamage: (info: DamageInfo) => this.onOfficerHit(i, info),
      };
      this.unsubscribers.push(this.player.targets.register(target));
      const officer: PoliceOfficer = {
        index: i,
        id: `police_officer_${i}`,
        target,
        group,
        active: false,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        health: OFFICER_HEALTH,
        fireTimer: 0,
        deadTimer: 0,
        fromCar: -1,
        stamina: 1,
        detourX: 0,
        detourZ: 0,
        detourTimer: 0,
        lastX: 0,
        lastZ: 0,
        stuckTimer: 0,
        loadout: 'pistol',
        burst: { shots: 0, pauseTimer: 0 },
        hitFlinch: 0,
        gear,
        fromSwat: false,
      };
      this.officers.push(officer);
    }
    for (let i = 0; i < MAX_WEAPON_DROPS; i += 1) {
      const group = this.kit.createWeaponDrop();
      this.scene.add(group);
      this.weaponDrops.push({ group, active: false, x: 0, y: 0, z: 0, timer: 0 });
    }
  }

  private buildRoadblocks(): void {
    for (let i = 0; i < MAX_ROADBLOCK_SITES; i += 1) {
      this.roadblocks.push({ active: false, carA: -1, carB: -1, barrierA: -1, barrierB: -1, spike: -1, officerA: -1, officerB: -1 });
      for (let b = 0; b < BARRIERS_PER_SITE; b += 1) {
        const group = this.kit.createBarrier();
        this.scene.add(group);
        this.barriers.push({ group, active: false });
      }
      const group = this.kit.createSpikeStrip();
      this.scene.add(group);
      this.spikes.push({
        strip: { x: 0, z: 0, dirX: 1, dirZ: 0, halfLength: SPIKE_STRIP_HALF_LENGTH, active: false },
        group,
      });
    }
  }

  private registerEvents(): void {
    this.unsubscribers.push(
      this.bus.on('onWeaponFire', (event) => {
        if (event.weaponId === 'fists') return;
        // Schalldämpfer (ab v9.12): deutlich weniger Polizei-Aufmerksamkeit (35 % Hitze).
        this.reportCrime('shooting', event.silenced ? CRIME_HEAT.shooting * SILENCER_NOISE_FACTOR : undefined);
        this.tryShootPoliceTires(event.origin, event.direction);
      }),
      this.bus.on('onDamage', (event) => {
        if (event.targetKind === 'player') {
          if (event.health <= 0) {
            this.onPlayerDied();
          } else {
            this.playerDeadHandled = false;
          }
          return;
        }
        if (event.targetKind === 'npc' && event.sourceId === 'player') {
          if (event.targetId.startsWith('police_officer_')) {
            this.reportCrime('officerHit');
          } else {
            this.reportCrime('npcHit');
            this.reportCrime('assault');
          }
          return;
        }
        if (event.targetKind === 'vehicle') {
          if (event.sourceId === 'player' && event.targetId.startsWith('police_car_')) {
            this.reportCrime('policeCarHit');
          } else if (event.sourceId === 'collision' && event.targetId === this.activeVehicleId) {
            this.reportCrime('accident');
          }
        }
      }),
      this.bus.on('onVehicleEnter', (event) => {
        // Auto-Wechsel während Heli-Verfolgung: der Heli verliert kurz die Sicht (Untertauchen).
        if (this.heliLastSeenVehicleId !== null && this.heliLastSeenVehicleId !== event.vehicleId) {
          this.vehicleSwitchGrace = 9;
        }
        this.activeVehicleId = event.vehicleId;
      }),
      this.bus.on('onVehicleExit', (event) => {
        if (this.activeVehicleId === event.vehicleId) this.activeVehicleId = null;
      }),
      this.bus.on('onWeaponChange', (event) => {
        // Waffe in der Öffentlichkeit ziehen (nicht im Gebäude/Flucht-Panik): kleine Fahndung.
        if (event.weaponId === 'fists') return;
        if (this.isPlayerHidden?.() === true) return;
        if (this.player.controller.dead) return;
        this.reportCrime('brandishing');
      }),
    );
  }

  /** Nachtfaktor 0..1 für dunkle Ecken (Verstecken). */
  setNightFactor(night: number): void {
    this.nightFactor = Number.isFinite(night) ? Math.max(0, Math.min(1, night)) : 0;
  }

  /**
   * Verkleidung/Umlackieren in der Werkstatt: senkt die Sichtbarkeit für einige Sekunden,
   * der Heli verliert den Spieler kurz aus den Augen.
   */
  notifyDisguise(seconds = 25): void {
    this.disguiseSec = Math.max(this.disguiseSec, Math.max(1, Math.min(90, seconds)));
    this.vehicleSwitchGrace = Math.max(this.vehicleSwitchGrace, 4);
    this.heliLastSeenVehicleId = null;
  }

  /**
   * Notruf 110: schickt eine zusätzliche Streife von der nächstgelegenen Polizeiwache
   * zum Einsatzort (ohne die Fahndung zu erhöhen). Die Streife fährt mit Blaulicht/Sirene
   * selbstständig hin; erst am Spieler steigen die Beamten aus.
   */
  requestBackup(): boolean {
    if (this.disposed) return false;
    const car = this.findFreeCar();
    if (!car) return false;
    const station = nearestEmergencyStation('police', this.poseX, this.poseZ);
    const fromStation = pickLaneSpawn(this.graph, station.x, station.z, 0, 46, this.random, this.collectAvoid());
    const spawn = fromStation ?? pickLaneSpawn(this.graph, this.poseX, this.poseZ, 46, 100, this.random, this.collectAvoid());
    if (!spawn) return false;
    this.activateCar(car, spawn.x, spawn.z, spawn.heading, 'pursue');
    car.backup = true;
    if (this.wantedSystem.level < 1) {
      // Auch ohne Fahndung steigt ein Beamter am Einsatzort aus.
      car.crew = 1;
      car.crewTimer = 0.8;
    }
    return true;
  }

  // ------------------------------------------------------------ Fester Simulationsschritt

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0.0001), 0.05);
    this.refreshPose();
    if (this.accidentResponseTimer > 0) this.accidentResponseTimer -= step;
    if (this.trafficStopTimer > 0) {
      this.trafficStopTimer -= step;
      // Streifenwagen folgt dem Spieler, bis er anhält.
      this.trafficStopX = this.poseX;
      this.trafficStopZ = this.poseZ;
    }

    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active) continue;
      if (car.ramCooldown > 0) car.ramCooldown -= step;
      if (car.propRamCooldown > 0) car.propRamCooldown -= step;

      if (car.mode === 'wreck') {
        car.physics.step(step, car.input, this.colliders, { wetness: this.wetness });
        car.wreckTimer -= step;
        if (car.wreckTimer <= 0) this.deactivateCar(car);
        continue;
      }

      if (car.mode === 'roadblock') {
        car.input.throttle = 0;
        // Bei Stillstand kein Rueckwaertsgang: nur rollende Autos abbremsen.
        car.input.brake = car.physics.vLong > 0.8 ? 1 : 0;
        car.input.steer = 0;
        car.input.handbrake = true;
        car.input.nitro = false;
        car.physics.step(step, car.input, this.colliders, { wetness: this.wetness });
        continue;
      }

      car.thinkTimer -= step;
      if (car.thinkTimer <= 0) {
        car.thinkTimer = this.config.thinkInterval * (0.85 + this.random() * 0.3) + (car.index % 5) * 0.012;
        this.thinkCar(car);
      }

      car.physics.step(step, car.input, this.colliders, { wetness: this.wetness });
      this.handleStuck(car, step);
      this.ramProps(car);
      this.checkRamPlayerVehicle(car);
    }

    this.stepMotos(step);
    this.stepSwatVan(step);
    this.separateCars();
  }

  /** Motorrad-Polizei: fährt schnell heran und steigt bei Fuß in Spielernähe ab. */
  private stepMotos(step: number): void {
    for (const moto of this.motos) {
      if (!moto.active) continue;
      const p = moto.physics;
      const input = moto.input;
      moto.thinkTimer -= step;
      if (moto.thinkTimer <= 0) {
        moto.thinkTimer = this.config.thinkInterval * 0.8;
        input.throttle = 0;
        input.brake = 0;
        input.steer = 0;
        input.handbrake = false;
        const dx = this.poseX - p.x;
        const dz = this.poseZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (this.wantedSystem.level < 1 || dist > 130 || p.destroyed) {
          this.deactivateMoto(moto);
          continue;
        }
        if (this.poseOnFoot && dist < 5 && p.speed < 3.5) {
          // Absteigen und zu Fuß weiterjagen.
          const officer = this.findFreeOfficer();
          if (officer) {
            const h = p.heading;
            this.activateOfficer(officer, p.x - Math.cos(h) * 1.3, p.z + Math.sin(h) * 1.3, h, 'pistol');
            this.audio?.playDoorSlam();
          }
          this.deactivateMoto(moto);
          continue;
        }
        if (this.poseOnFoot && dist < 9) {
          const res = steeringToTarget(p.heading, p.x, p.z, this.poseX, this.poseZ);
          input.steer = res.steer;
          input.brake = p.vLong > 2 ? 1 : 0;
          input.handbrake = p.vLong <= 2;
        } else {
          const lead = 0.4;
          this.driveTowardPhysics(p, input, this.poseX + this.poseVx * lead, this.poseZ + this.poseVz * lead, 29);
        }
      }
      p.step(step, input, this.colliders, { wetness: this.wetness });
      if (p.destroyed) {
        const gy = this.world.getGroundHeight(p.x, p.z);
        this.vfx.spawnExplosion({ x: p.x, y: gy + 0.5, z: p.z });
        this.audio?.playExplosion(0.7);
        this.deactivateMoto(moto);
      }
    }
  }

  private deactivateMoto(moto: MotoUnit): void {
    moto.active = false;
    moto.rig.root.visible = false;
    moto.input.throttle = 0;
    moto.input.brake = 0;
    moto.input.steer = 0;
    moto.input.handbrake = false;
    moto.spawnTimer = 0;
  }

  /** SWAT-Van: fährt bei 5 Sternen an, stoppt in Spielernähe und setzt das Team ab. */
  private stepSwatVan(step: number): void {
    const van = this.swatVan;
    if (!van.active) return;
    const p = van.physics;
    const input = van.input;
    input.throttle = 0;
    input.brake = 0;
    input.steer = 0;
    input.handbrake = false;
    const dx = this.poseX - p.x;
    const dz = this.poseZ - p.z;
    const dist = Math.hypot(dx, dz);
    if (this.wantedSystem.level < 4 || p.destroyed) {
      this.deactivateSwatVan();
      return;
    }
    van.thinkTimer -= step;
    if (van.thinkTimer <= 0) {
      van.thinkTimer = this.config.thinkInterval;
      if (dist > 22) {
        const lead = 0.4;
        this.driveTowardPhysics(p, input, this.poseX + this.poseVx * lead, this.poseZ + this.poseVz * lead, 27);
      } else {
        const res = steeringToTarget(p.heading, p.x, p.z, this.poseX, this.poseZ);
        input.steer = p.speed > 4 ? res.steer * 0.5 : res.steer;
        input.brake = p.vLong > 1 ? 1 : 0;
        input.handbrake = p.vLong <= 1;
      }
    }
    p.step(step, input, this.colliders, { wetness: this.wetness });
    const wantMove = input.throttle > 0.2;
    if (wantMove && p.speed < 0.6) {
      van.stuckTimer += step;
      if (van.stuckTimer > 3) {
        van.stuckTimer = 0;
        this.activateSwatVanNearPlayer(true);
      }
    } else {
      van.stuckTimer = 0;
    }
    // Team aussteigen lassen, wenn der Van steht und nah genug ist.
    if (van.crew > 0 && p.speed < 2.5 && dist < 32) {
      if (!van.radioDone) {
        van.radioDone = true;
        this.audio?.playRadioChatter(1.25);
        this.bus.emit('onNotification', {
          text: 'SWAT-Team vor Ort! Helm, Schild und Weste – halte Abstand.',
          tone: 'danger',
          durationMs: 3000,
        });
      }
      van.crewTimer -= step;
      if (van.crewTimer <= 0) {
        const officer = this.findFreeOfficer();
        if (officer) {
          const spot = this.pickExitNear(p.x, p.z, p.heading, van.crew);
          this.activateOfficer(officer, spot.x, spot.z, p.heading, 'swat');
          officer.fromSwat = true;
          van.crew -= 1;
          van.crewTimer = 0.6;
          this.audio?.playDoorSlam();
        }
      }
    }
  }

  private deactivateSwatVan(): void {
    const van = this.swatVan;
    van.active = false;
    van.crew = 0;
    van.rig.root.visible = false;
    van.input.throttle = 0;
    van.input.brake = 0;
    van.input.steer = 0;
    van.input.handbrake = false;
  }

  private activateSwatVanNearPlayer(relocate = false): void {
    const van = this.swatVan;
    const spawn = pickLaneSpawn(this.graph, this.poseX, this.poseZ, 48, 95, this.random, this.collectAvoid());
    const x = spawn ? spawn.x : this.poseX + 30;
    const z = spawn ? spawn.z : this.poseZ + 30;
    const heading = spawn ? spawn.heading : 0;
    van.physics.reset(x, z, heading);
    van.active = true;
    van.crew = swatTeamSize(this.presetName);
    van.crewTimer = 0.5;
    van.thinkTimer = 0;
    van.stuckTimer = 0;
    van.radioDone = false;
    van.rig.root.visible = true;
    van.rig.root.position.set(x, 0, z);
    van.rig.root.rotation.y = heading;
    if (!relocate) {
      this.audio?.playRadioChatter(1.2);
      this.audio?.playWantedAlert(5);
      this.bus.emit('onNotification', {
        text: 'SWAT-Team rückt mit Van an!',
        tone: 'danger',
        durationMs: 3000,
      });
    }
  }

  /** Rauch-Prüfung von außen setzen (Rauchgranate blockiert Sicht/Feuer der Polizei). */
  setSmokeCheck(check: ((x: number, z: number) => boolean) | null): void {
    this.smokeCheck = check;
  }

  private lineSmokeBlocked(ax: number, az: number, bx: number, bz: number): boolean {
    if (!this.smokeCheck) return false;
    for (const t of [0.3, 0.5, 0.7]) {
      if (this.smokeCheck(ax + (bx - ax) * t, az + (bz - az) * t)) return true;
    }
    return false;
  }

  /** Straßennässe 0..1 aus dem Wetter (Regen = weniger Tempo, längere Bremswege). */
  setWeatherWetness(wetness: number): void {
    this.wetness = Number.isFinite(wetness) ? Math.min(1, Math.max(0, wetness)) : 0;
  }

  /** Sichtweiten-Faktor 0..1 aus dem Wetter (Nebel/Regen/Schnee): Polizei und Heli sehen kürzer. */
  setWeatherVisibility(factor: number): void {
    this.weatherVisibility = Number.isFinite(factor) ? Math.min(1, Math.max(0.25, factor)) : 1;
  }

  get weatherSightFactor(): number {
    return this.weatherVisibility;
  }

  private refreshPose(): void {
    const active = this.vehicles.active;
    if (active) {
      const physics = active.physics;
      this.poseX = physics.x;
      this.poseZ = physics.z;
      this.poseY = this.world.getGroundHeight(physics.x, physics.z);
      this.poseVx = physics.vx;
      this.poseVz = physics.vz;
      this.poseSpeed = physics.speed;
      this.poseOnFoot = false;
      this.poseStealth = 1;
    } else {
      const controller = this.player.controller;
      const pos = controller.position;
      this.poseX = pos.x;
      this.poseY = pos.y;
      this.poseZ = pos.z;
      this.poseVx = controller.velocity.x;
      this.poseVz = controller.velocity.z;
      this.poseSpeed = Math.hypot(controller.velocity.x, controller.velocity.z);
      this.poseOnFoot = true;
      this.poseStealth = controller.stealthFactor;
    }
  }

  private refreshColliders(): void {
    const px = this.poseX;
    const pz = this.poseZ;
    const boxes = this.world.colliders.queryAABB(px - 150, pz - 150, px + 150, pz + 150);
    this.colliders.length = 0;
    for (let i = 0; i < boxes.length; i += 1) {
      const box = boxes[i]!;
      if (box.kind === 'curb' || box.kind === 'ramp') continue;
      this.colliders.push(box);
    }
  }

  // ------------------------------------------------------------ KI

  private thinkCar(car: PoliceCar): void {
    const input = car.input;
    input.throttle = 0;
    input.brake = 0;
    input.steer = 0;
    input.handbrake = false;
    input.nitro = false;

    const p = car.physics;
    const dxP = this.poseX - p.x;
    const dzP = this.poseZ - p.z;
    const distP = Math.hypot(dxP, dzP);
    const level = this.wantedSystem.level;

    if (car.mode === 'patrol') {
      if (level > 0) {
        car.mode = 'pursue';
        car.lane = null;
        car.laneWp = 0;
        car.repathTimer = 0;
        car.route.length = 0;
        // Neuer Einsatz: Beamte sitzen wieder im Auto und können aussteigen.
        if (car.crew <= 0) car.crew = Math.min(this.config.crewPerCar[level] ?? 0, 3);
        car.crewTimer = CREW_EXIT_DELAY;
      } else {
        this.thinkPatrol(car);
        return;
      }
    }
    if (car.mode !== 'pursue') return;

    if (distP < this.config.directRange) {
      this.thinkDirectPursuit(car, distP);
      this.applySeparation(car);
      return;
    }

    car.repathTimer -= this.config.thinkInterval;
    const goalNode = findNearestNode(this.poseX, this.poseZ, this.graph);
    if (car.repathTimer <= 0 || car.goalNodeId !== goalNode.id || car.route.length === 0) {
      car.repathTimer = this.config.simple ? 2.2 : 1.4;
      car.goalNodeId = goalNode.id;
      const startNode = findNearestNode(p.x, p.z, this.graph);
      const routeIds = findNodeRoute(this.graph, startNode.id, goalNode.id);
      car.route.length = 0;
      for (let i = 0; i < routeIds.length; i += 1) car.route.push(routeIds[i]!);
      car.routeIndex = routeIds.length >= 2 ? 1 : 0;
    }

    if (car.route.length >= 2 && car.routeIndex < car.route.length) {
      const node = this.graph.nodeById.get(car.route[car.routeIndex]!);
      if (!node) {
        car.repathTimer = 0;
        return;
      }
      const ndx = node.x - p.x;
      const ndz = node.z - p.z;
      const ndist = Math.hypot(ndx, ndz);
      if (ndist < 6.5) {
        car.routeIndex += 1;
        if (car.routeIndex >= car.route.length) {
          car.repathTimer = 0;
          car.routeIndex = car.route.length - 1;
          this.thinkDirectPursuit(car, distP);
        }
      } else {
        // Rechtsverkehr: Zielpunkt leicht rechts der Fahrbahnmitte in Fahrtrichtung.
        const rx = -ndz / ndist;
        const rz = ndx / ndist;
        this.driveToward(car, node.x + rx * 2.6, node.z + rz * 2.6, 27);
      }
    } else {
      this.thinkDirectPursuit(car, distP);
    }
    this.applySeparation(car);
  }

  private thinkPatrol(car: PoliceCar): void {
    const p = car.physics;
    // Verkehrskontrolle (v8.9): Streifenwagen fährt zum Spieler und bremst in Sichtweite ab.
    if (this.trafficStopTimer > 0) {
      const dx = this.trafficStopX - p.x;
      const dz = this.trafficStopZ - p.z;
      const dist = Math.hypot(dx, dz);
      const input = car.input;
      const res = steeringToTarget(p.heading, p.x, p.z, this.trafficStopX, this.trafficStopZ);
      if (dist < 12) {
        input.steer = p.speed > 4 ? res.steer * 0.5 : res.steer;
        input.throttle = 0;
        input.brake = p.vLong > 2.5 ? 1 : 0;
        input.handbrake = p.vLong <= 2.5;
      } else {
        input.steer = res.steer;
        input.throttle = 1;
        input.brake = 0;
        input.handbrake = false;
      }
      this.applySeparation(car);
      return;
    }
    // Unfallstelle anfahren (Streifenwagen kommt zum Unfall).
    if (this.accidentResponseTimer > 0) {
      const dx = this.accidentPointX - p.x;
      const dz = this.accidentPointZ - p.z;
      const dist = Math.hypot(dx, dz);
      const input = car.input;
      const res = steeringToTarget(p.heading, p.x, p.z, this.accidentPointX, this.accidentPointZ);
      if (dist < 11) {
        input.steer = p.speed > 4 ? res.steer * 0.5 : res.steer;
        input.throttle = 0;
        input.brake = p.vLong > 2.5 ? 1 : 0;
        input.handbrake = p.vLong <= 2.5;
      } else {
        input.steer = res.steer;
        input.throttle = dist > 30 ? 1 : 0.65;
        input.brake = 0;
        input.handbrake = false;
      }
      this.applySeparation(car);
      return;
    }
    if (!car.lane || car.laneWp >= car.lane.waypoints.length) {
      let next: Lane | null = null;
      if (car.lane) {
        next = pickNextLane(this.graph, car.lane.stopNodeId, car.lane.dir.x, car.lane.dir.z, this.random);
      }
      if (!next) {
        const node = findNearestNode(p.x, p.z, this.graph);
        next = pickNextLane(this.graph, node.id, 0, 0, this.random);
      }
      if (!next) return;
      car.lane = next;
      car.laneWp = 0;
    }
    const lane = car.lane;
    const wp = lane.waypoints[car.laneWp]!;
    const dx = wp.x - p.x;
    const dz = wp.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 4.2) {
      if (car.laneWp < lane.waypoints.length - 1) car.laneWp += 1;
      else {
        car.laneWp = lane.waypoints.length;
        car.lane = null;
      }
      return;
    }
    const targetSpeed = Math.max(9, Math.min(18, lane.speedLimit * 0.7));
    this.driveToward(car, wp.x, wp.z, targetSpeed);
    this.applySeparation(car);
  }

  private thinkDirectPursuit(car: PoliceCar, distP: number): void {
    const p = car.physics;
    const input = car.input;
    if (this.poseOnFoot) {
      // Spieler zu Fuss: Abstand halten und aussteigen lassen.
      if (distP < 9) {
        const res = steeringToTarget(p.heading, p.x, p.z, this.poseX, this.poseZ);
        input.steer = p.speed > 5 ? res.steer * 0.5 : res.steer;
        input.throttle = 0;
        input.brake = p.vLong > 3 ? 1 : 0;
        input.handbrake = p.vLong <= 3;
        return;
      }
      const targetSpeed = distP > 25 ? 24 : 14;
      this.driveToward(car, this.poseX, this.poseZ, targetSpeed);
      return;
    }
    // Spieler im Auto: abfangen und rammen.
    const lead = 0.55;
    const ix = this.poseX + this.poseVx * lead;
    const iz = this.poseZ + this.poseVz * lead;
    const res = steeringToTarget(p.heading, p.x, p.z, ix, iz);
    input.steer = res.steer;
    const absErr = Math.abs(res.error);
    if (p.vLong < -0.5) {
      // Rueckwaerts rollen: Gas statt Bremse, damit nicht weiter zurueckgefahren wird.
      input.throttle = 1;
      input.brake = 0;
    } else if (absErr > 1.3 && p.vLong > 4) {
      input.throttle = 0;
      input.brake = 0.8;
    } else {
      input.throttle = absErr > 0.75 ? 0.6 : 1;
      input.brake = 0;
    }
  }

  private driveToward(car: PoliceCar, targetX: number, targetZ: number, targetSpeed: number): void {
    this.driveTowardPhysics(car.physics, car.input, targetX, targetZ, targetSpeed);
  }

  private driveTowardPhysics(p: VehiclePhysics, input: VehicleInputState, targetX: number, targetZ: number, targetSpeed: number): void {
    // Bei Regen und auf losem Untergrund langsamer fahren (gleiche Physik wie Spieler).
    targetSpeed *= (1 - 0.16 * this.wetness) * (p.offRoad ? 0.85 : 1);
    const res = steeringToTarget(p.heading, p.x, p.z, targetX, targetZ);
    if (res.dist < 0.05) return;
    input.steer = res.steer;
    const absErr = Math.abs(res.error);
    if (p.vLong < -0.5) {
      input.throttle = 1;
      input.brake = 0;
      return;
    }
    if (absErr > 1.45 && p.vLong > 3) {
      input.throttle = 0;
      input.brake = 0.7;
      return;
    }
    input.throttle = absErr > 0.8 ? 0.5 : 1;
    if (p.vLong > targetSpeed) {
      input.throttle = 0;
      input.brake = p.vLong > targetSpeed + 3 ? 0.6 : 0;
    } else {
      input.brake = 0;
    }
    if (p.vLong < 0.4) input.brake = 0;
  }

  private applySeparation(car: PoliceCar): void {
    const p = car.physics;
    const input = car.input;
    const forwardX = Math.sin(p.heading);
    const forwardZ = Math.cos(p.heading);
    const cosH = Math.cos(p.heading);
    const sinH = Math.sin(p.heading);
    for (let i = 0; i < this.cars.length; i += 1) {
      const other = this.cars[i]!;
      if (other === car || !other.active || other.mode === 'wreck') continue;
      const ox = other.physics.x - p.x;
      const oz = other.physics.z - p.z;
      const distSq = ox * ox + oz * oz;
      if (distSq > 81 || distSq < 0.0001) continue;
      const dist = Math.sqrt(distSq);
      const ahead = ox * forwardX + oz * forwardZ;
      if (ahead <= 0.3) continue;
      if (dist < 6.5) {
        input.throttle *= 0.25;
        if (dist < 4.8 && input.brake < 0.5 && p.speed > 1) input.brake = 0.5;
        const lateral = -ox * cosH + oz * sinH;
        const avoid = (lateral / dist) * 0.7 * (1 - dist / 6.5);
        input.steer = Math.max(-1, Math.min(1, input.steer - avoid));
      }
    }
  }

  private handleStuck(car: PoliceCar, dt: number): void {
    const wantsMove = car.mode === 'pursue' || car.mode === 'patrol';
    if (wantsMove && car.input.throttle > 0.22 && car.physics.speed < 0.6) {
      car.stuckTimer += dt;
    } else {
      car.stuckTimer = Math.max(0, car.stuckTimer - dt * 2);
    }
    if (car.stuckTimer >= 3) {
      car.stuckTimer = 0;
      this.recoverCar(car);
    }
  }

  private recoverCar(car: PoliceCar): void {
    this.avoidBuffer.length = 0;
    for (let i = 0; i < this.cars.length; i += 1) {
      const other = this.cars[i]!;
      if (other === car || !other.active) continue;
      this.avoidBuffer.push({ x: other.physics.x, z: other.physics.z });
    }
    const spawn = pickLaneSpawn(
      this.graph,
      this.poseX,
      this.poseZ,
      Math.min(20, this.config.directRange * 0.8),
      46,
      this.random,
      this.avoidBuffer,
    );
    if (!spawn) return;
    const p = car.physics;
    const wasAlive = car.target.alive;
    p.reset(spawn.x, spawn.z, spawn.heading);
    car.target.health = p.health;
    car.target.alive = wasAlive && car.mode !== 'wreck';
    car.target.center.set(spawn.x, 0.9, spawn.z);
    car.lane = null;
    car.laneWp = 0;
    car.route.length = 0;
    car.routeIndex = 0;
    car.repathTimer = 0;
    car.thinkTimer = 0;
    car.mode = this.wantedSystem.level > 0 ? 'pursue' : 'patrol';
  }

  private separateCars(): void {
    const minDist = 4.2;
    for (let i = 0; i < this.cars.length; i += 1) {
      const a = this.cars[i]!;
      if (!a.active || a.mode === 'wreck' || a.mode === 'inactive') continue;
      for (let j = i + 1; j < this.cars.length; j += 1) {
        const b = this.cars[j]!;
        if (!b.active || b.mode === 'wreck' || b.mode === 'inactive') continue;
        const dx = b.physics.x - a.physics.x;
        const dz = b.physics.z - a.physics.z;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minDist * minDist) continue;
        let dist = Math.sqrt(distSq);
        let nx: number;
        let nz: number;
        if (dist < 0.001) {
          const angle = (i + j) * 1.7;
          nx = Math.cos(angle);
          nz = Math.sin(angle);
          dist = 0.001;
        } else {
          nx = dx / dist;
          nz = dz / dist;
        }
        const overlap = minDist - dist;
        const aFixed = a.mode === 'roadblock';
        const bFixed = b.mode === 'roadblock';
        if (aFixed && bFixed) continue;
        if (aFixed) {
          b.physics.x += nx * overlap;
          b.physics.z += nz * overlap;
        } else if (bFixed) {
          a.physics.x -= nx * overlap;
          a.physics.z -= nz * overlap;
        } else {
          a.physics.x -= nx * overlap * 0.5;
          a.physics.z -= nz * overlap * 0.5;
          b.physics.x += nx * overlap * 0.5;
          b.physics.z += nz * overlap * 0.5;
        }
      }
    }
  }

  private ramProps(car: PoliceCar): void {
    if (car.propRamCooldown > 0 || car.physics.speed < 5) return;
    car.propRamCooldown = 0.35;
    const p = car.physics;
    this.world.ram(p.x, p.z, Math.sin(p.heading), Math.cos(p.heading), Math.min(2, p.speed * 0.08), 2.2);
  }

  private checkRamPlayerVehicle(car: PoliceCar): void {
    if (car.mode !== 'pursue' && car.mode !== 'patrol') return;
    const active = this.vehicles.active;
    if (!active || active.physics.destroyed) return;
    if (car.ramCooldown > 0) return;
    const dx = active.physics.x - car.physics.x;
    const dz = active.physics.z - car.physics.z;
    if (dx * dx + dz * dz > 3.9 * 3.9) return;
    car.ramCooldown = 0.85;
    const amount = 5 + Math.min(10, car.physics.speed * 0.3);
    active.physics.applyDamage(amount);
    this.bus.emit('onVehicleDamage', {
      vehicleId: active.id,
      health: active.physics.health,
      maxHealth: active.physics.spec.maxHealth,
      amount,
    });
    if (active.physics.destroyed) {
      this.bus.emit('onDamage', {
        targetId: active.id,
        targetKind: 'vehicle',
        amount,
        health: active.physics.health,
        sourceId: 'police',
        position: { x: active.physics.x, y: 0.6, z: active.physics.z },
      });
    }
    const mx = (car.physics.x + active.physics.x) * 0.5;
    const mz = (car.physics.z + active.physics.z) * 0.5;
    const my = this.world.getGroundHeight(mx, mz) + 0.7;
    this.vfx.spawnSpark({ x: mx, y: my, z: mz }, { count: 5, speed: 5, direction: { x: 0, y: 1, z: 0 }, spread: 0.9 });
    this.audio?.playImpact(0.85, true);
    this.damageCar(car, 5, 'ram');
  }

  // ------------------------------------------------------------ Frame-Update (Logik)

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.12);
    if (step <= 0) return;
    this.time += step;
    if (this.storyWorld) {
      this.wantedSystem.load({ heat: 0, cooldownAt: 0 });
    }
    this.refreshPose();

    this.colliderTimer -= step;
    if (this.colliderTimer <= 0) {
      this.colliderTimer = 0.4;
      this.refreshColliders();
    }

    if (!this.player.controller.dead && this.player.controller.health > 0) {
      this.playerDeadHandled = false;
    }

    if (this.disguiseSec > 0) this.disguiseSec = Math.max(0, this.disguiseSec - step);
    this.hiddenNow = this.computeHidden();
    this.currentStealth = this.computeStealthNow();
    this.updateHeli(step);
    const sight = this.updateSight();
    // Aktiver Haftbefehl: Streifen erkennen den Spieler auch ohne Sterne.
    if (this.warrantActive && !this.storyWorld && !this.player.controller.dead && this.wantedSystem.level === 0 && sight.warrantSpotted) {
      this.wantedSystem.addHeat(11 * this.wantedHeatScale, 'Haftbefehl – erkannt');
      this.bus.emit('onNotification', {
        text: 'Haftbefehl! Die Polizei hat dich erkannt.',
        tone: 'danger',
        durationMs: 2800,
      });
    }
    this.wantedSystem.update(step, sight.inSight, sight.heliHolds ? 'Helikopter verfolgt' : '', {
      sightHeatRate: sight.sightHeatRate,
      holdCooldown: sight.holdCooldown,
      coolRateMul: sight.coolRateMul,
    });
    this.updateSearchEscalation(step, sight);

    this.updatePlayerCrimes(step);
    this.updateSpikes();
    this.checkRoadblockImpact();
    this.updateEscalation();
    this.manageUnits(step);
    this.updateCrewDeploy(step);
    this.updateOfficers(step);
    // Verstärkung rufen, statt einzeln reinzulaufen (nur ab 2 Sternen, mit Abklingzeit).
    this.backupCallCooldown = Math.max(0, this.backupCallCooldown - step);
    let activeOfficerCount = 0;
    for (let i = 0; i < this.officers.length; i += 1) {
      const o = this.officers[i]!;
      if (o.active && o.deadTimer <= 0) activeOfficerCount += 1;
    }
    const backupCarActive = this.cars.some((car) => car.active && car.backup === true);
    if (shouldCallPoliceBackup(this.wantedSystem.level, activeOfficerCount, backupCarActive, this.backupCallCooldown)) {
      if (this.requestBackup()) this.backupCallCooldown = 22;
    }
    this.updateCarDriveBy(step);
    this.updateWeaponDrops(step);
    this.updateBusted(step);
    this.updateCarVisuals(step);
    this.updateSiren(step);

    // SWAT-Funk regelmäßig, solange das Team im Einsatz ist.
    if (this.swatVan.active || this.wantedSystem.level >= 4) {
      this.swatRadioTimer -= step;
      if (this.swatRadioTimer <= 0) {
        this.swatRadioTimer = 6.5 + this.random() * 4;
        this.audio?.playRadioChatter(0.75);
      }
    }

    // Meldung "Fahndung beendet", sobald die Sterne auf 0 fallen (nicht bei Verhaftung/Tod).
    const levelNow = this.wantedSystem.level;
    if (this.lastWantedLevel > 0 && levelNow === 0 && !this.suppressEndMessage && !this.player.controller.dead) {
      this.bus.emit('onNotification', {
        text: 'Fahndung beendet – du bist wieder frei.',
        tone: 'success',
        durationMs: 3200,
      });
    }
    this.suppressEndMessage = false;
    this.lastWantedLevel = levelNow;
  }

  /** Untergetaucht: im Gebäude, im Tunnel, in Deckung oder (während des Autowechsels) nicht im verfolgten Auto. */
  private computeHidden(): boolean {
    if (this.isPlayerHidden?.() === true) return true;
    if (this.isInTunnel?.() === true) return true;
    if (this.poseOnFoot) return this.player.controller.inCover;
    return false;
  }

  /** Realistische Sicht: Gebäude, Dach, dunkle Ecken, Verkleidung und Fahrzeugwechsel. */
  private computeStealthNow(): StealthResult {
    const controller = this.player.controller;
    const onRoof = this.poseOnFoot && this.poseY > this.world.getGroundHeight(this.poseX, this.poseZ) + 3;
    const nearBuilding = this.world.colliders.queryCircle(this.poseX, this.poseZ, 4).some((box) => box.kind === 'building');
    const darkSpot = nearBuilding && this.nightFactor >= 0.35;
    return computeStealth({
      crouching: controller.crouching,
      inCover: controller.inCover,
      inBuilding: this.isPlayerHidden?.() === true,
      inTunnel: this.isInTunnel?.() === true,
      onRoof,
      night: this.nightFactor,
      darkSpot,
      disguiseSec: this.disguiseSec,
      vehicleSwitchSec: this.vehicleSwitchGrace,
      inVehicle: !this.poseOnFoot,
    });
  }

  /**
   * Sicht der Bodeneinheiten (Sichtkegel) + Heli und daraus den Flucht-Plan ableiten.
   * Sichtkontakt hält die Fahndung hoch und erhöht sie langsam; schnelle Flucht beschleunigt
   * das Abkühlen – außer ein Heli hält den Spieler im Blick.
   */
  private updateSight(): {
    inSight: boolean;
    heliHolds: boolean;
    sightHeatRate: number;
    holdCooldown: boolean;
    coolRateMul: number;
    fastEscape: boolean;
    nearestPursuerDist: number;
    warrantSpotted: boolean;
  } {
    const level = this.wantedSystem.level;
    let ground = false;
    let warrantSpotted = false;
    let nearest = Infinity;
    const stealthResult = this.currentStealth;
    const warrantFactors = warrantSightFactors(this.warrantActive);
    const stealth = this.poseStealth * stealthResult.multiplier * warrantFactors.stealthMul;
    if ((level >= 1 || this.warrantActive) && !stealthResult.hiddenFromGround) {
      for (let i = 0; i < this.cars.length; i += 1) {
        const car = this.cars[i]!;
        if (!car.active || (car.mode !== 'pursue' && car.mode !== 'roadblock' && car.mode !== 'patrol')) continue;
        const dx = car.physics.x - this.poseX;
        const dz = car.physics.z - this.poseZ;
        const dist = Math.hypot(dx, dz);
        if (dist < nearest) nearest = dist;
        if (
          !ground &&
          unitSeesPlayer(
            {
              x: car.physics.x,
              z: car.physics.z,
              heading: car.physics.heading,
              halfAngle: CAR_SIGHT_HALF_ANGLE,
              range: this.config.sightRange * this.weatherVisibility * warrantFactors.rangeMul,
            },
            this.poseX,
            this.poseZ,
            stealth,
          )
        ) {
          ground = true;
          if (car.mode === 'patrol') warrantSpotted = true;
        }
      }
      for (let i = 0; i < this.officers.length; i += 1) {
        const officer = this.officers[i]!;
        if (!officer.active || officer.deadTimer > 0) continue;
        const dx = officer.x - this.poseX;
        const dz = officer.z - this.poseZ;
        const dist = Math.hypot(dx, dz);
        if (dist < nearest) nearest = dist;
        if (
          !ground &&
          unitSeesPlayer(
            {
              x: officer.x,
              z: officer.z,
              heading: officer.yaw,
              halfAngle: OFFICER_SIGHT_HALF_ANGLE,
              range: 30 * this.weatherVisibility * warrantFactors.rangeMul,
            },
            this.poseX,
            this.poseZ,
            stealth,
          )
        ) {
          ground = true;
          if (level === 0) warrantSpotted = true;
        }
      }
      if (this.heli.active) {
        const hd = Math.hypot(this.heli.x - this.poseX, this.heli.z - this.poseZ);
        if (hd < nearest) nearest = hd;
      }
    }
    const plan = planEvade({
      level,
      inSight: ground,
      heliActive: this.heli.active,
      heliSeesPlayer: this.heliSees,
      playerOnFoot: this.poseOnFoot,
      playerSpeed: this.poseSpeed,
      nearestPursuerDist: nearest,
      hidden: this.hiddenNow,
    });
    this.evadePlan.inSightForWanted = plan.inSightForWanted;
    this.evadePlan.sightHeatRate = plan.sightHeatRate;
    this.evadePlan.holdCooldown = plan.holdCooldown;
    this.evadePlan.coolRateMul = plan.coolRateMul;
    this.evadePlan.fastEscape = plan.fastEscape;
    this.evadePlan.heliHolds = plan.heliHolds;
    return {
      inSight: plan.inSightForWanted,
      heliHolds: plan.heliHolds,
      sightHeatRate: plan.sightHeatRate,
      holdCooldown: plan.holdCooldown,
      coolRateMul: plan.coolRateMul,
      fastEscape: plan.fastEscape,
      nearestPursuerDist: nearest,
      warrantSpotted: this.warrantActive && level === 0 && warrantSpotted,
    };
  }

  /** Aktive Bodeneinheiten zählen (für die Such-Eskalation bei vielen Einheiten). */
  private countPursuitUnits(): number {
    let units = 0;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (car.active && (car.mode === 'pursue' || car.mode === 'roadblock')) units += 1;
    }
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (officer.active && officer.deadTimer <= 0) units += 1;
    }
    for (const moto of this.motos) if (moto.active) units += 1;
    if (this.swatVan.active) units += 1 + Math.max(0, this.swatVan.crew);
    return units;
  }

  /**
   * Bei längerer Suche oder vielen Einheiten steigen die Sterne weiter (bis 3 Sterne,
   * mit Sichtkontakt bis 5 Sterne). Auf schneller Flucht außerhalb des Radius pausiert sie.
   */
  private updateSearchEscalation(
    step: number,
    sight: { inSight: boolean; heliHolds: boolean; fastEscape: boolean; nearestPursuerDist: number },
  ): void {
    const level = this.wantedSystem.level;
    const radius = searchRadiusForLevel(level);
    const outOfSearchRadius = level > 0 && sight.nearestPursuerDist >= radius;
    const result = stepSearchEscalation(this.searchState, {
      level,
      units: this.countPursuitUnits(),
      inSight: sight.inSight,
      heliHolds: sight.heliHolds,
      fastEscape: sight.fastEscape,
      outOfSearchRadius,
      dt: step,
    });
    this.searchState = result.state;
    if (!result.escalate || result.reason === null) return;
    const maxLevel = sight.inSight ? SEARCH_ESCALATION_MAX_CAP : SEARCH_ESCALATION_CAP;
    if (this.wantedSystem.level <= 0 || this.wantedSystem.level >= maxLevel) return;
    const nextThreshold = WANTED_THRESHOLDS[this.wantedSystem.level + 1] ?? 0;
    const add = Math.max(0.5, nextThreshold - this.wantedSystem.heat + 0.05);
    this.wantedSystem.addHeat(
      add,
      result.reason === 'units' ? 'Immer mehr Einheiten' : 'Polizei sucht weiter',
    );
    this.bus.emit('onNotification', {
      text:
        result.reason === 'units'
          ? 'Immer mehr Polizei – die Fahndung steigt!'
          : 'Polizei sucht weiter – die Fahndung steigt!',
      tone: 'warning',
      durationMs: 2400,
    });
  }

  /** Polizeihelikopter ab hoher Fahndungsstufe: kreist, leuchtet, hält die Fahndung oben. */
  private updateHeli(step: number): void {
    if (this.vehicleSwitchGrace > 0) this.vehicleSwitchGrace = Math.max(0, this.vehicleSwitchGrace - step);
    const level = this.wantedSystem.level;
    const want = level >= this.config.heliFromLevel && !this.player.controller.dead;
    if (want && !this.heli.active) {
      const ang = this.random() * Math.PI * 2;
      this.heli.setActive(true, this.poseX + Math.cos(ang) * 60, this.poseY + 36, this.poseZ + Math.sin(ang) * 60);
      this.heliLastX = this.poseX;
      this.heliLastZ = this.poseZ;
      this.heliSees = false;
      this.bus.emit('onNotification', {
        text: 'Polizeihelikopter im Anflug! Schnelles Fahren hilft jetzt nicht mehr – tauch unter!',
        tone: 'warning',
        durationMs: 3200,
      });
      this.audio?.playWantedAlert(level);
    } else if (!want && this.heli.active) {
      this.heli.setActive(false);
      this.heliSees = false;
    }
    if (!this.heli.active) {
      this.heliSees = false;
      this.resetHeliAssault();
      return;
    }
    // Heli-Absetzen: landet neben dem stehenden Spielerauto und setzt zwei Beamte ab.
    const activeVehicle = this.vehicles.active;
    let freeOfficers = 0;
    for (let i = 0; i < this.officers.length; i += 1) {
      const candidate = this.officers[i]!;
      if (!candidate.active) freeOfficers += 1;
    }
    const heliDist = Math.hypot(this.heli.x - this.poseX, this.heli.z - this.poseZ);
    const assault = stepHeliAssault(
      this.heliAssault,
      {
        level,
        playerInVehicle: !this.poseOnFoot && activeVehicle !== null,
        playerSpeed: this.poseSpeed,
        vehicleAlive: activeVehicle !== null && !activeVehicle.physics.destroyed,
        hidden: this.hiddenNow,
        crewAvailable: freeOfficers,
        nearPlayer: heliDist <= 70,
      },
      step,
    );
    this.heliAssault.phase = assault.state.phase;
    this.heliAssault.timer = assault.state.timer;
    this.heliAssault.cooldown = assault.state.cooldown;
    this.heliAssault.deployments = assault.state.deployments;
    if (assault.landing) {
      // Landestelle etwas neben dem Spieler, auf der Heli-Seite.
      const hdx = this.heli.x - this.poseX;
      const hdz = this.heli.z - this.poseZ;
      const hl = Math.hypot(hdx, hdz) || 1;
      const lx = this.poseX + (hdx / hl) * 8;
      const lz = this.poseZ + (hdz / hl) * 8;
      this.heliLanding = { x: lx, y: this.world.getGroundHeight(lx, lz), z: lz };
    } else {
      this.heliLanding = null;
    }
    if (assault.deploy) this.deployHeliOfficers();
    // Ziel: Spieler, solange der Heli ihn sieht – sonst letzter bekannter Punkt (Suche).
    const tx = this.heliSees ? this.poseX : this.heliLastX;
    const tz = this.heliSees ? this.poseZ : this.heliLastZ;
    const pos = this.heli.update(step, tx, this.poseY, tz, this.heliLanding);
    const switchHidden = !this.poseOnFoot && this.vehicleSwitchGrace > 0;
    const hidden = this.hiddenNow || switchHidden;
    const d3 = Math.hypot(pos.x - this.poseX, pos.y - (this.poseY + 1), pos.z - this.poseZ);
    this.heliSees = !hidden && d3 <= HELI_SIGHT_RANGE * this.weatherVisibility * this.currentStealth.heliMultiplier;
    if (this.heliSees) {
      this.heliLastX = this.poseX;
      this.heliLastZ = this.poseZ;
      this.heliLastSeenVehicleId = this.poseOnFoot ? this.heliLastSeenVehicleId : this.activeVehicleId;
    }
  }

  /** Setzt den Lande-Ablauf zurück (Heli abwesend oder Auftrag beendet). */
  private resetHeliAssault(): void {
    this.heliAssault.phase = 'orbit';
    this.heliAssault.timer = 0;
    this.heliAssault.cooldown = 0;
    this.heliLanding = null;
  }

  /** Setzt zwei Beamte an der Heli-Landestelle ab. */
  private deployHeliOfficers(): boolean {
    const spot = this.heliLanding ?? { x: this.poseX, y: 0, z: this.poseZ };
    let deployed = 0;
    for (let k = 0; k < HELI_DEPLOY_OFFICERS; k += 1) {
      const officer = this.findFreeOfficer();
      if (!officer) break;
      const ang = this.random() * Math.PI * 2;
      const ox = spot.x + Math.cos(ang) * (1.5 + k * 0.9);
      const oz = spot.z + Math.sin(ang) * (1.5 + k * 0.9);
      const free = this.isFreeFootSpot(ox, oz);
      const x = free ? ox : spot.x;
      const z = free ? oz : spot.z;
      this.activateOfficer(officer, x, z, Math.atan2(this.poseX - x, this.poseZ - z));
      this.audio?.playDoorSlam();
      deployed += 1;
    }
    if (deployed > 0) {
      this.audio?.playRadioChatter(1.0);
      this.bus.emit('onNotification', {
        text: deployed >= 2 ? 'Helikopter setzt zwei Beamte ab!' : 'Helikopter setzt einen Beamten ab!',
        tone: 'danger',
        durationMs: 2600,
      });
    }
    return deployed > 0;
  }

  /**
   * Während der Spieler in einem Gebäude ist (Innenraum-Szene): Autos und Beamte pausieren,
   * aber die Fahndung läuft weiter. Der Heli sieht den Spieler nicht mehr (untergetaucht) und
   * die Suche kühlt nach der Ruhezeit ab. Danach fliegt der Heli ab, wenn die Stufe unter 4 fällt.
   */
  updateHidden(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.12);
    if (step <= 0) return;
    this.time += step;
    this.hiddenNow = true;
    this.heliSees = false;
    if (this.heli.active) this.heli.update(step, this.heliLastX, 0, this.heliLastZ);
    const level = this.wantedSystem.level;
    const plan = planEvade({
      level,
      inSight: false,
      heliActive: this.heli.active,
      heliSeesPlayer: false,
      playerOnFoot: true,
      playerSpeed: 0,
      nearestPursuerDist: Infinity,
      hidden: true,
    });
    this.evadePlan.inSightForWanted = plan.inSightForWanted;
    this.evadePlan.sightHeatRate = plan.sightHeatRate;
    this.evadePlan.holdCooldown = plan.holdCooldown;
    this.evadePlan.coolRateMul = plan.coolRateMul;
    this.evadePlan.fastEscape = plan.fastEscape;
    this.evadePlan.heliHolds = plan.heliHolds;
    this.wantedSystem.update(step, plan.inSightForWanted, 'Untergetaucht', {
      sightHeatRate: plan.sightHeatRate,
      holdCooldown: plan.holdCooldown,
      coolRateMul: plan.coolRateMul,
    });
    if (this.heli.active && this.wantedSystem.level < this.config.heliFromLevel) {
      this.heli.setActive(false);
      this.heliSees = false;
    }
  }

  /** Polizei zielt auf die Reifen des Spielerautos und macht einen Reifen platt. */
  private shootPlayerTire(
    sx: number,
    sy: number,
    sz: number,
    weapon?: OfficerWeaponConfig,
  ): { x: number; y: number; z: number } | null {
    const active = this.vehicles.active;
    if (!active || active.physics.destroyed) return null;
    const p = active.physics;
    const pose = { x: p.x, z: p.z, heading: p.heading, spec: p.spec };
    const openTires = TIRE_IDS.filter((tire) => (p.tireMask & TIRE_BIT[tire]) === 0);
    if (openTires.length === 0) return null;
    const aimTire = openTires[Math.floor(this.random() * openTires.length)] ?? openTires[0]!;
    const aim = tireWorldPosition(pose, aimTire);
    const spread = weapon?.weaponId === 'shotgun' ? 0.9 : 0.55;
    const dx = aim.x - sx + (this.random() - 0.5) * spread;
    const dy = aim.y - sy + (this.random() - 0.5) * spread * 0.4;
    const dz = aim.z - sz + (this.random() - 0.5) * spread;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01 || len > 70) return null;
    const target: TireTarget = { index: 0, pose, flatMask: p.tireMask };
    const hit = findTireHit(sx, sy, sz, dx / len, dy / len, dz / len, [target], 70, 0.6);
    if (!hit || !p.punctureTire(hit.tire)) return null;
    active.rig.setFlatTires(p.tireMask);
    this.vfx.spawnSpark(
      { x: hit.x, y: hit.y, z: hit.z },
      { count: 9, speed: 5.5, direction: { x: -dx / len, y: -dy / len, z: -dz / len }, spread: 0.8 },
    );
    this.vfx.spawnTireSmoke({ x: hit.x, y: hit.y, z: hit.z }, 0.9);
    this.audio?.playImpact(0.7, false);
    const flat = p.flatTireCount;
    this.bus.emit('onNotification', {
      text: flat >= 4 ? 'Alle Reifen platt – das Auto ist kaum noch fahrbar!' : `Polizei schießt auf die Reifen – Reifen platt (${flat}/4)!`,
      tone: 'danger',
      durationMs: 2400,
    });
    return { x: hit.x, y: hit.y, z: hit.z };
  }

  /** "Reifen platt schießen": Kugeln auf Polizeiautos machen Reifen platt. */
  private tryShootPoliceTires(origin: { x: number; y: number; z: number }, direction: { x: number; y: number; z: number }): void {
    this.tireTargets.length = 0;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || car.mode === 'wreck' || car.physics.destroyed) continue;
      this.tireTargets.push({
        index: car.index,
        pose: { x: car.physics.x, z: car.physics.z, heading: car.physics.heading, spec: car.physics.spec },
        flatMask: car.physics.tireMask,
      });
    }
    if (this.tireTargets.length === 0) return;
    const hit = findTireHit(origin.x, origin.y, origin.z, direction.x, direction.y, direction.z, this.tireTargets, 70);
    if (!hit) return;
    const car = this.cars[hit.index];
    if (!car || !car.physics.punctureTire(hit.tire)) return;
    this.vfx.spawnSpark(
      { x: hit.x, y: hit.y, z: hit.z },
      { count: 9, speed: 5.5, direction: { x: -direction.x, y: -direction.y, z: -direction.z }, spread: 0.8 },
    );
    this.vfx.spawnTireSmoke({ x: hit.x, y: hit.y, z: hit.z }, 0.9);
    this.audio?.playImpact(0.7, false);
    // Kleiner Extra-Schaden; zerstört der Schuss das Auto, wird es normal zum Wrack.
    this.damageCar(car, 3, 'player');
  }

  /** Reifenstachel-Leisten der Strassensperren: platt fahren bei Tempo. */
  private updateSpikes(): void {
    const active = this.vehicles.active;
    if (!active || active.physics.destroyed) return;
    const p = active.physics;
    if (p.speed < 3) return;
    for (let i = 0; i < this.spikes.length; i += 1) {
      const slot = this.spikes[i]!;
      if (!slot.strip.active) continue;
      if (!vehicleHitsSpikeStrip(slot.strip, p.x, p.z, p.heading, p.spec.halfWidth, p.spec.halfLength, p.speed)) continue;
      const newMask = spikeFlatMask(p.tireMask, 2, this.random);
      let punctured = 0;
      for (const tire of TIRE_IDS) {
        const bit = { fl: 1, fr: 2, rl: 4, rr: 8 }[tire];
        if ((newMask & bit) !== 0 && p.punctureTire(tire)) punctured += 1;
      }
      // Stacheln sind verbraucht (einmaliger Treffer).
      slot.strip.active = false;
      slot.group.visible = false;
      if (punctured > 0) {
        const gy = this.world.getGroundHeight(p.x, p.z);
        this.vfx.spawnSpark({ x: p.x, y: gy + 0.25, z: p.z }, { count: 8, speed: 5, direction: { x: 0, y: 1, z: 0 }, spread: 1 });
        this.vfx.spawnTireSmoke({ x: p.x, y: gy + 0.2, z: p.z }, 1);
        this.audio?.playSpikeSfx();
        this.bus.emit('onNotification', {
          text: punctured >= 2 ? 'Reifenstachel! Zwei Reifen platt – langsam fahren!' : 'Reifenstachel! Ein Reifen platt!',
          tone: 'danger',
          durationMs: 2800,
        });
      }
    }
  }

  private updatePlayerCrimes(_step: number): void {
    if (this.poseOnFoot) return;
    const active = this.vehicles.active;
    if (!active || active.physics.destroyed) return;
    if (this.poseSpeed > 30) this.reportCrime('speeding');

    // Andere Fahrzeuge rammen.
    if (this.poseSpeed > 4 && this.time - this.crimeTimes.ramCar >= CRIME_COOLDOWN.ramCar) {
      const vehicles = this.vehicles.vehicles;
      for (let i = 0; i < vehicles.length; i += 1) {
        const entry = vehicles[i]!;
        if (entry === active || entry.physics.destroyed) continue;
        const range = active.physics.spec.halfLength + entry.physics.spec.halfLength * 0.7;
        const dx = entry.physics.x - active.physics.x;
        const dz = entry.physics.z - active.physics.z;
        if (dx * dx + dz * dz <= range * range) {
          this.reportCrime('ramCar');
          break;
        }
      }
    }
    // Straßenmöbel umfahren (Props umstoßen).
    if (active.physics.speed > 5 && !this.poseOnFoot) {
      this.world.ram(
        active.physics.x,
        active.physics.z,
        Math.sin(active.physics.heading),
        Math.cos(active.physics.heading),
        Math.min(2, active.physics.speed * 0.08),
        2.3,
      );
    }
  }

  private updateEscalation(): void {
    const level = this.wantedSystem.level;
    if (level < 1) {
      this.hadThreats = false;
      this.neutralizedHandled = false;
      return;
    }
    let threats = 0;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (car.active && (car.mode === 'pursue' || car.mode === 'roadblock')) threats += 1;
    }
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (officer.active && officer.deadTimer <= 0 && officer.target.alive) threats += 1;
    }
    if (threats > 0) {
      this.hadThreats = true;
      this.neutralizedHandled = false;
      return;
    }
    if (this.hadThreats && !this.neutralizedHandled) {
      this.neutralizedHandled = true;
      this.hadThreats = false;
      this.spawnTimer = 1.2;
      this.wantedSystem.addHeat(CRIME_HEAT.policeAttacked, CRIME_REASON.policeAttacked);
      this.bus.emit('onNotification', {
        text: 'Alle Einheiten ausgeschaltet – Verstärkung rückt an!',
        tone: 'warning',
        durationMs: 2600,
      });
    }
  }

  // ------------------------------------------------------------ Einheiten verwalten

  private manageUnits(dt: number): void {
    const cfg = this.config;
    const level = this.wantedSystem.level;
    this.spawnTimer -= dt;
    this.officerSpawnTimer -= dt;

    const movingTarget = level === 0 ? 1 : Math.min(cfg.carsByLevel[level] ?? 0, cfg.maxCars);
    const siteTarget = Math.min(
      Math.max(roadblocksForLevel(level, this.presetName), cfg.roadblocksByLevel[level] ?? 0),
      this.roadblocks.length,
      Math.floor(Math.max(0, cfg.maxCars - movingTarget) / 2),
    );

    // STRASSENSPERREN: Sitz freigeben, wenn beide Autos zerstört/entfernt sind.
    for (let i = 0; i < this.roadblocks.length; i += 1) {
      const site = this.roadblocks[i]!;
      if (!site.active) continue;
      const a = this.cars[site.carA]!;
      const b = this.cars[site.carB]!;
      if (a.mode !== 'roadblock' && b.mode !== 'roadblock') this.deactivateSite(site);
    }

    // Bewegliche Autos
    let movingCount = 0;
    let farthestCar: PoliceCar | null = null;
    let farthestDist = -1;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active) continue;
      if (car.mode !== 'patrol' && car.mode !== 'pursue') continue;
      movingCount += 1;
      const dx = car.physics.x - this.poseX;
      const dz = car.physics.z - this.poseZ;
      const distSq = dx * dx + dz * dz;
      if (distSq > farthestDist) {
        farthestDist = distSq;
        farthestCar = car;
      }
    }
    if (movingCount > movingTarget) {
      if (farthestCar) this.deactivateCar(farthestCar);
    } else if (movingCount < movingTarget && this.spawnTimer <= 0) {
      this.spawnTimer = cfg.simple ? 1.1 : 0.65;
      this.spawnPatrolOrPursuit(level === 0 ? 'patrol' : 'pursue');
    }

    // Strassensperren
    let activeSites = 0;
    let farthestSite: RoadblockSite | null = null;
    let farthestSiteDist = -1;
    for (let i = 0; i < this.roadblocks.length; i += 1) {
      const site = this.roadblocks[i]!;
      if (!site.active) continue;
      activeSites += 1;
      const car = this.cars[site.carA]!;
      const dx = car.physics.x - this.poseX;
      const dz = car.physics.z - this.poseZ;
      const distSq = dx * dx + dz * dz;
      if (distSq > farthestSiteDist) {
        farthestSiteDist = distSq;
        farthestSite = site;
      }
    }
    if (activeSites > siteTarget) {
      if (farthestSite) this.deactivateSite(farthestSite);
    } else if (activeSites < siteTarget && this.spawnTimer <= 0) {
      if (this.spawnRoadblockSite()) this.spawnTimer = cfg.simple ? 1.4 : 0.9;
      else this.spawnTimer = 1.0;
    }

    // Motorrad-Polizei (ab 2 Sternen) und SWAT-Van (ab 5 Sternen).
    this.motoSpawnTimer -= dt;
    const motoTarget = Math.min(motorcyclesForLevel(level, this.presetName), this.motos.length);
    let motoCount = 0;
    for (const moto of this.motos) if (moto.active) motoCount += 1;
    if (motoCount > motoTarget) {
      for (const moto of this.motos) {
        if (moto.active && motoCount > motoTarget) {
          this.deactivateMoto(moto);
          motoCount -= 1;
        }
      }
    } else if (motoCount < motoTarget && this.motoSpawnTimer <= 0) {
      this.motoSpawnTimer = cfg.simple ? 1.6 : 0.9;
      for (const moto of this.motos) {
        if (moto.active) continue;
        const spawn = pickLaneSpawn(this.graph, this.poseX, this.poseZ, 48, 95, this.random, this.collectAvoid());
        if (!spawn) break;
        moto.physics.reset(spawn.x, spawn.z, spawn.heading);
        moto.active = true;
        moto.thinkTimer = 0;
        moto.stuckTimer = 0;
        moto.rig.root.visible = true;
        moto.rig.root.position.set(spawn.x, 0, spawn.z);
        moto.rig.root.rotation.y = spawn.heading;
        break;
      }
    }
    if (swatShouldDeploy(level, this.presetName)) {
      if (!this.swatVan.active) this.activateSwatVanNearPlayer(false);
    } else if (this.swatVan.active) {
      this.deactivateSwatVan();
    }

    // Beamte zu Fuss: steigen aus Streifenwagen aus (updateCrewDeploy); zusätzlich rücken welche
    // nach, wenn der Spieler zu Fuss ist. Ohne Fahndung räumen die Beamten das Feld.
    if (level === 0) {
      for (let i = 0; i < this.officers.length; i += 1) {
        const officer = this.officers[i]!;
        if (officer.active && officer.deadTimer <= 0) this.deactivateOfficer(officer);
      }
      return;
    }
    const officerTarget = this.poseOnFoot ? Math.min(cfg.officersByLevel[level] ?? 0, cfg.maxOfficers) : 0;
    let officerCount = 0;
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (officer.active && officer.deadTimer <= 0) officerCount += 1;
    }
    if (officerCount < officerTarget && officerCount < cfg.maxOfficers && this.officerSpawnTimer <= 0) {
      this.officerSpawnTimer = cfg.simple ? 1.2 : 0.7;
      this.spawnOfficer();
    }
  }

  private findFreeOfficer(): PoliceOfficer | null {
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (!officer.active) return officer;
    }
    return null;
  }

  /** Freie Stelle an der Seite (oder hinten) eines Polizeiautos zum Aussteigen. */
  private pickCarExitSpot(car: PoliceCar): { x: number; z: number } | null {
    return this.pickExitNear(car.physics.x, car.physics.z, car.physics.heading, 0);
  }

  private pickExitNear(x0: number, z0: number, h: number, slot = 0): { x: number; z: number } {
    const sinH = Math.sin(h);
    const cosH = Math.cos(h);
    // rechts = -X bei heading 0, links = +X
    const spots: ReadonlyArray<readonly [number, number]> = [
      [-cosH * 2.2, sinH * 2.2],
      [cosH * 2.2, -sinH * 2.2],
      [-sinH * 3.4, -cosH * 3.4],
      [-sinH * 6.0 + cosH * 1.6, -cosH * 6.0 - sinH * 1.6],
    ];
    for (let i = 0; i < spots.length; i += 1) {
      const [ox, oz] = spots[(i + slot) % spots.length]!;
      const x = x0 + ox;
      const z = z0 + oz;
      if (this.isFreeFootSpot(x, z)) return { x, z };
    }
    return { x: x0 - sinH * 4, z: z0 - cosH * 4 };
  }

  /**
   * Beamte steigen aus Streifenwagen aus, wenn der Spieler zu Fuss unterwegs ist, das Auto steht
   * oder der Spieler flieht. So jagen mehrere Beamte aus mehreren Autos gleichzeitig zu Fuss.
   */
  private updateCrewDeploy(step: number): void {
    const level = this.wantedSystem.level;
    const hasBackupCrew = this.cars.some((car) => car.active && car.backup === true && car.crew > 0);
    if (level < 1 && !hasBackupCrew) return;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || car.mode === 'wreck' || car.mode === 'inactive') continue;
      if (level < 1 && car.backup !== true) continue;
      if (car.crew <= 0) continue;
      const dist = Math.hypot(car.physics.x - this.poseX, car.physics.z - this.poseZ);
      const playerInVehicle = !this.poseOnFoot;
      if (playerInVehicle && Math.abs(car.physics.speed) < 1.5) car.stopTimer += step;
      else car.stopTimer = 0;
      const activeVehicle = this.vehicles.active;
      const canDeploy = shouldDeployOfficer({
        crew: car.crew,
        carSpeed: car.physics.speed,
        dist,
        playerOnFoot: this.poseOnFoot,
        playerFleeing: this.poseSpeed > 7,
        playerVehicleDisabled: playerInVehicle && (!activeVehicle || activeVehicle.physics.destroyed),
        carStuck: playerInVehicle && car.stopTimer > 2.2,
        playerInBuilding: this.isPlayerHidden?.() === true,
      });
      if (!canDeploy) {
        car.crewTimer = Math.max(car.crewTimer, CREW_EXIT_DELAY * 0.6);
        continue;
      }
      car.crewTimer -= step;
      if (car.crewTimer > 0) continue;
      const officer = this.findFreeOfficer();
      if (!officer) return;
      const spot = this.pickCarExitSpot(car);
      if (!spot) {
        car.crewTimer = 0.4;
        continue;
      }
      this.activateOfficer(officer, spot.x, spot.z, car.physics.heading);
      officer.fromCar = car.index;
      this.audio?.playDoorSlam();
      car.crew -= 1;
      car.crewTimer = CREW_EXIT_DELAY + this.random() * 0.35;
      // Auto anhalten, damit die Beamten sicher aussteigen.
      car.input.brake = 1;
    }
  }

  private findFreeCar(exclude = -1): PoliceCar | null {
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (i === exclude) continue;
      if (!car.active) return car;
    }
    return null;
  }

  private collectAvoid(): Array<{ x: number; z: number }> {
    this.avoidBuffer.length = 0;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (car.active && car.mode !== 'wreck') this.avoidBuffer.push({ x: car.physics.x, z: car.physics.z });
    }
    return this.avoidBuffer;
  }

  private spawnPatrolOrPursuit(mode: 'patrol' | 'pursue'): boolean {
    const car = this.findFreeCar();
    if (!car) return false;
    const spawn = pickLaneSpawn(
      this.graph,
      this.poseX,
      this.poseZ,
      mode === 'patrol' ? 46 : 62,
      mode === 'patrol' ? 100 : 110,
      this.random,
      this.collectAvoid(),
    );
    if (!spawn) return false;
    this.activateCar(car, spawn.x, spawn.z, spawn.heading, mode);
    return true;
  }

  private activateCar(car: PoliceCar, x: number, z: number, heading: number, mode: CarMode): void {
    const p = car.physics;
    p.reset(x, z, heading);
    car.target.health = p.health;
    car.target.maxHealth = p.spec.maxHealth;
    car.target.alive = true;
    car.target.center.set(x, 0.9, z);
    car.active = true;
    car.mode = mode;
    car.backup = false;
    car.thinkTimer = this.random() * 0.12;
    car.repathTimer = 0;
    car.stuckTimer = 0;
    car.ramCooldown = 0;
    car.propRamCooldown = 0;
    car.wreckTimer = 0;
    car.lane = null;
    car.laneWp = 0;
    car.route.length = 0;
    car.routeIndex = 0;
    car.goalNodeId = '';
    car.input.throttle = 0;
    car.input.brake = 0;
    car.input.steer = 0;
    car.input.handbrake = false;
    car.input.nitro = false;
    car.flatFxTimer = 0;
    const level = this.wantedSystem.level;
    const crewTable = this.config.crewPerCar;
    if (mode === 'pursue') car.crew = level > 0 ? Math.min(crewTable[level] ?? 0, 3) : 0;
    // Straßensperren: Beamte stehen hinter der Sperre (placeRoadblock), nicht im Auto.
    else if (mode === 'roadblock') car.crew = 0;
    else car.crew = 0;
    car.crewTimer = CREW_EXIT_DELAY;
    car.stopTimer = 0;
    car.rig.root.visible = true;
    car.rig.root.position.set(x, 0, z);
    car.rig.root.rotation.y = heading;
    car.rig.setFlatTires(0);
  }

  private deactivateCar(car: PoliceCar): void {
    car.active = false;
    car.mode = 'inactive';
    car.backup = false;
    car.crew = 0;
    car.crewTimer = 0;
    car.stopTimer = 0;
    car.target.alive = false;
    car.target.health = 0;
    car.rig.root.visible = false;
    car.rig.setSpotEnabled(false);
    car.input.throttle = 0;
    car.input.brake = 0;
    car.input.steer = 0;
    car.input.handbrake = false;
    car.input.nitro = false;
    car.lane = null;
    car.route.length = 0;
    car.stuckTimer = 0;
  }

  private spawnRoadblockSite(): boolean {
    let site: RoadblockSite | null = null;
    for (let i = 0; i < this.roadblocks.length; i += 1) {
      if (!this.roadblocks[i]!.active) {
        site = this.roadblocks[i]!;
        break;
      }
    }
    if (!site) return false;
    const carA = this.findFreeCar();
    if (!carA) return false;
    const carB = this.findFreeCar(carA.index);
    if (!carB) return false;
    let barrierA = -1;
    let barrierB = -1;
    for (let i = 0; i < this.barriers.length; i += 1) {
      if (this.barriers[i]!.active) continue;
      if (barrierA < 0) barrierA = i;
      else if (barrierB < 0) {
        barrierB = i;
        break;
      }
    }
    if (barrierA < 0 || barrierB < 0) return false;
    // Bevorzugt auf der Fluchtroute VOR dem Spieler (Fahrt-/Blickrichtung), nicht zufällig überall.
    const heading = this.vehicles.active ? this.vehicles.active.physics.heading : this.player.camera.yaw;
    const spawn = pickAheadLaneSpawn(
      this.graph,
      this.poseX,
      this.poseZ,
      Math.sin(heading),
      Math.cos(heading),
      55,
      115,
      this.random,
      this.collectAvoid(),
    );
    if (!spawn) return false;
    this.placeRoadblock(site, carA, carB, barrierA, barrierB, spawn);
    return true;
  }

  private placeRoadblock(
    site: RoadblockSite,
    carA: PoliceCar,
    carB: PoliceCar,
    barrierA: number,
    barrierB: number,
    spawn: SpawnPoint,
  ): void {
    const dirX = Math.sin(spawn.heading);
    const dirZ = Math.cos(spawn.heading);
    const acrossHeading = spawn.heading + Math.PI / 2;
    const x1 = spawn.x + dirX * 2.4;
    const z1 = spawn.z + dirZ * 2.4;
    const x2 = spawn.x - dirX * 2.4;
    const z2 = spawn.z - dirZ * 2.4;
    this.activateCar(carA, x1, z1, acrossHeading, 'roadblock');
    this.activateCar(carB, x2, z2, acrossHeading, 'roadblock');
    // Reifenstachel-Leiste quer über die Fahrbahn, etwas vor den Autos.
    const spikeSlotIndex = this.spikes.findIndex((slot) => !slot.strip.active);
    if (spikeSlotIndex >= 0) {
      const slot = this.spikes[spikeSlotIndex]!;
      const sx = spawn.x + dirX * 7.5;
      const sz = spawn.z + dirZ * 7.5;
      const groundY = this.world.getGroundHeight(sx, sz);
      slot.strip.x = sx;
      slot.strip.z = sz;
      slot.strip.dirX = Math.sin(acrossHeading);
      slot.strip.dirZ = Math.cos(acrossHeading);
      slot.strip.halfLength = SPIKE_STRIP_HALF_LENGTH;
      slot.strip.active = true;
      slot.group.visible = true;
      slot.group.position.set(sx, groundY + 0.03, sz);
      slot.group.rotation.y = acrossHeading;
    }
    const barrierOffsets: ReadonlyArray<readonly [number, number]> = [
      [4.9, barrierA],
      [-4.9, barrierB],
    ];
    for (const [offset, index] of barrierOffsets) {
      const slot = this.barriers[index]!;
      const bx = spawn.x + dirX * offset;
      const bz = spawn.z + dirZ * offset;
      const groundY = this.world.getGroundHeight(bx, bz);
      slot.active = true;
      slot.group.visible = true;
      slot.group.position.set(bx, groundY, bz);
      slot.group.rotation.y = acrossHeading;
    }
    site.active = true;
    site.carA = carA.index;
    site.carB = carB.index;
    site.barrierA = barrierA;
    site.barrierB = barrierB;
    site.spike = spikeSlotIndex;
    site.officerA = -1;
    site.officerB = -1;
    // Zwei Beamte hinter der Sperre (auf der vom Spieler abgewandten Seite).
    const towardX = this.poseX - spawn.x;
    const towardZ = this.poseZ - spawn.z;
    const towardLen = Math.hypot(towardX, towardZ) || 1;
    const backX = -towardX / towardLen;
    const backZ = -towardZ / towardLen;
    const latX = Math.sin(acrossHeading);
    const latZ = Math.cos(acrossHeading);
    for (let k = 0; k < 2; k += 1) {
      const officer = this.findFreeOfficer();
      if (!officer) break;
      const side = k === 0 ? 1 : -1;
      const ox = spawn.x + latX * 1.9 * side + backX * 4.0;
      const oz = spawn.z + latZ * 1.9 * side + backZ * 4.0;
      const x = this.isFreeFootSpot(ox, oz) ? ox : spawn.x + backX * 4.0;
      const z = this.isFreeFootSpot(ox, oz) ? oz : spawn.z + backZ * 4.0;
      this.activateOfficer(officer, x, z, Math.atan2(this.poseX - x, this.poseZ - z));
      if (k === 0) site.officerA = officer.index;
      else site.officerB = officer.index;
    }
  }

  private deactivateSite(site: RoadblockSite): void {
    if (!site.active) return;
    const a = this.cars[site.carA];
    const b = this.cars[site.carB];
    if (a && a.mode === 'roadblock') this.deactivateCar(a);
    if (b && b.mode === 'roadblock') this.deactivateCar(b);
    const barrierA = this.barriers[site.barrierA];
    const barrierB = this.barriers[site.barrierB];
    if (barrierA) {
      barrierA.active = false;
      barrierA.group.visible = false;
    }
    if (barrierB) {
      barrierB.active = false;
      barrierB.group.visible = false;
    }
    const spikeSlot = site.spike >= 0 ? this.spikes[site.spike] : undefined;
    if (spikeSlot) {
      spikeSlot.strip.active = false;
      spikeSlot.group.visible = false;
    }
    for (const index of [site.officerA, site.officerB]) {
      const officer = index >= 0 ? this.officers[index] : undefined;
      if (officer && officer.active) this.deactivateOfficer(officer);
    }
    site.active = false;
    site.carA = -1;
    site.carB = -1;
    site.barrierA = -1;
    site.barrierB = -1;
    site.spike = -1;
    site.officerA = -1;
    site.officerB = -1;
  }

  /**
   * Treffer des Spielerautos auf ein Sperrfahrzeug: schnell = Sperre durchbrechen (Auto nimmt
   * Schaden, Polizeiauto wird zur Seite geschleudert), langsam = abprallen mit kleinem Schaden.
   */
  private checkRoadblockImpact(): void {
    const active = this.vehicles.active;
    if (!active || active.physics.destroyed) return;
    const p = active.physics;
    if (p.speed < 1.2) return;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || car.mode !== 'roadblock' || car.ramCooldown > 0) continue;
      const dx = p.x - car.physics.x;
      const dz = p.z - car.physics.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 3.6) continue;
      car.ramCooldown = 0.6;
      const res = roadblockImpact(p.speed);
      // Schaden am Spielerauto.
      p.applyDamage(res.playerDamage);
      this.bus.emit('onVehicleDamage', {
        vehicleId: active.id,
        health: p.health,
        maxHealth: p.spec.maxHealth,
        amount: res.playerDamage,
      });
      if (p.destroyed) {
        this.bus.emit('onDamage', {
          targetId: active.id,
          targetKind: 'vehicle',
          amount: res.playerDamage,
          health: p.health,
          sourceId: 'police',
          position: { x: p.x, y: 0.6, z: p.z },
        });
      }
      const mx = (car.physics.x + p.x) * 0.5;
      const mz = (car.physics.z + p.z) * 0.5;
      const my = this.world.getGroundHeight(mx, mz) + 0.7;
      this.vfx.spawnSpark({ x: mx, y: my, z: mz }, { count: res.breaks ? 12 : 5, speed: 6, direction: { x: 0, y: 1, z: 0 }, spread: 1 });
      this.audio?.playImpact(res.breaks ? 1 : 0.85, true);
      if (res.breaks) {
        this.damageCar(car, res.carDamage, 'player');
        if (car.active && car.mode === 'roadblock') {
          const nx = dist > 0.001 ? -dx / dist : 1;
          const nz = dist > 0.001 ? -dz / dist : 0;
          this.knockRoadblockCar(car, nx, nz);
        }
        this.bus.emit('onNotification', {
          text: 'Straßensperre durchbrochen! Dein Auto hat Schaden genommen.',
          tone: 'warning',
          durationMs: 2400,
        });
      } else {
        this.damageCar(car, res.carDamage, 'player');
        // Zu langsam: das Spielerauto prallt zurück.
        p.vx *= -0.25;
        p.vz *= -0.25;
        this.bus.emit('onNotification', {
          text: 'Straßensperre! Zum Durchbrechen brauchst du mehr Tempo.',
          tone: 'info',
          durationMs: 2000,
        });
      }
      break;
    }
  }

  /** Schleudert ein durchbrochenes Sperrfahrzeug zur Seite (Wrack, Spur frei). */
  private knockRoadblockCar(car: PoliceCar, nx: number, nz: number): void {
    const p = car.physics;
    car.mode = 'wreck';
    car.wreckTimer = WRECK_LINGER_SECONDS;
    car.target.alive = false;
    car.target.health = p.health;
    car.crew = 0;
    car.input.throttle = 0;
    car.input.brake = 0;
    car.input.steer = 0;
    car.input.handbrake = false;
    car.input.nitro = false;
    p.x += nx * 3.6;
    p.z += nz * 3.6;
    p.heading += 0.85;
    car.rig.root.position.set(p.x, 0, p.z);
    car.rig.root.rotation.y = p.heading;
  }

  private spawnOfficer(): boolean {
    let officer: PoliceOfficer | null = null;
    for (let i = 0; i < this.officers.length; i += 1) {
      if (!this.officers[i]!.active) {
        officer = this.officers[i]!;
        break;
      }
    }
    if (!officer) return false;

    // Bevorzugt neben einem langsamen Polizeiauto in Spielernähe aussteigen.
    let sx = Number.NaN;
    let sz = Number.NaN;
    let bestDist = 45;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || (car.mode !== 'pursue' && car.mode !== 'patrol')) continue;
      if (car.physics.speed > 3.5) continue;
      const dPlayer = Math.hypot(car.physics.x - this.poseX, car.physics.z - this.poseZ);
      if (dPlayer > bestDist) continue;
      const h = car.physics.heading;
      const rx = -Math.cos(h);
      const rz = Math.sin(h);
      const cx = car.physics.x + rx * 2.1;
      const cz = car.physics.z + rz * 2.1;
      if (!this.isFreeFootSpot(cx, cz)) continue;
      bestDist = dPlayer;
      sx = cx;
      sz = cz;
    }
    if (!Number.isFinite(sx) || !Number.isFinite(sz)) {
      for (let attempt = 0; attempt < 16; attempt += 1) {
        const angle = this.random() * Math.PI * 2;
        const radius = 13 + this.random() * 11;
        const cx = this.poseX + Math.cos(angle) * radius;
        const cz = this.poseZ + Math.sin(angle) * radius;
        if (!this.isFreeFootSpot(cx, cz)) continue;
        sx = cx;
        sz = cz;
        break;
      }
    }
    if (!Number.isFinite(sx) || !Number.isFinite(sz)) return false;
    this.activateOfficer(officer, sx, sz);
    return true;
  }

  private isFreeFootSpot(x: number, z: number): boolean {
    const y = this.world.getGroundHeight(x, z);
    if (y < -0.2) return false;
    return this.world.colliders.queryCircle(x, z, 0.55).length === 0;
  }

  private activateOfficer(officer: PoliceOfficer, x: number, z: number, yaw?: number, loadout?: OfficerLoadout): void {
    const y = this.world.getGroundHeight(x, z);
    const level = this.wantedSystem.level > 0 ? this.wantedSystem.level : 1;
    const gear =
      loadout === 'swat'
        ? swatGear()
        : loadout === 'shotgun' || loadout === 'smg'
          ? officerGear(3, officer.index)
          : loadout === 'pistol'
            ? officerGear(1, officer.index)
            : officerGear(level, officer.index);
    const load = loadout ?? gear.loadout;
    officer.loadout = load;
    officer.fromSwat = load === 'swat';
    officer.gear.helmet.visible = gear.helmet;
    officer.gear.shield.visible = gear.shield;
    officer.gear.vest.visible = gear.vest;
    officer.gear.gun.visible = load !== 'pistol';
    const hp = gear.health;
    officer.active = true;
    officer.health = hp;
    officer.x = x;
    officer.y = y;
    officer.z = z;
    officer.yaw = yaw ?? this.random() * Math.PI * 2;
    officer.fireTimer = 0.9 + this.random() * 0.9;
    officer.burst.shots = 0;
    officer.burst.pauseTimer = 0;
    officer.deadTimer = 0;
    officer.fromCar = -1;
    officer.stamina = 1;
    officer.detourX = 0;
    officer.detourZ = 0;
    officer.detourTimer = 0;
    officer.lastX = x;
    officer.lastZ = z;
    officer.stuckTimer = 0;
    officer.target.health = hp;
    officer.target.maxHealth = hp;
    officer.target.alive = true;
    officer.target.center.set(x, y + 1.15, z);
    officer.target.headCenter?.set(x, y + 1.62, z);
    officer.hitFlinch = 0;
    officer.group.visible = true;
    officer.group.position.set(x, y, z);
    officer.group.rotation.set(0, officer.yaw, 0);
  }

  private deactivateOfficer(officer: PoliceOfficer): void {
    officer.active = false;
    officer.deadTimer = 0;
    officer.health = 0;
    officer.fromCar = -1;
    officer.detourTimer = 0;
    officer.stuckTimer = 0;
    officer.target.alive = false;
    officer.target.health = 0;
    officer.group.visible = false;
    officer.group.rotation.set(0, officer.yaw, 0);
    officer.fromSwat = false;
  }

  // ------------------------------------------------------------ Schaden an Polizei

  private onPoliceCarHit(index: number, info: DamageInfo): void {
    const car = this.cars[index];
    if (!car || !car.active || car.mode === 'wreck' || car.mode === 'inactive') return;
    this.damageCar(car, info.amount, info.sourceId);
  }

  private damageCar(car: PoliceCar, amount: number, sourceId: string): void {
    if (!car.active || car.mode === 'wreck' || amount <= 0) return;
    car.physics.applyDamage(amount);
    car.target.health = car.physics.health;
    if (car.physics.destroyed) {
      this.destroyCar(car);
    }
    void sourceId;
  }

  private destroyCar(car: PoliceCar): void {
    if (car.mode === 'wreck') return;
    car.mode = 'wreck';
    car.wreckTimer = WRECK_LINGER_SECONDS;
    car.target.alive = false;
    car.target.health = 0;
    car.input.throttle = 0;
    car.input.brake = 0;
    car.input.steer = 0;
    car.input.handbrake = false;
    car.input.nitro = false;
    const x = car.physics.x;
    const z = car.physics.z;
    const y = this.world.getGroundHeight(x, z);
    this.vfx.spawnExplosion({ x, y: y + 0.5, z });
    this.audio?.playExplosion(0.8);
    this.bus.emit('onVehicleExplode', {
      vehicleId: car.id,
      position: { x, y: y + 0.4, z },
    });
    const dx = this.poseX - x;
    const dz = this.poseZ - z;
    const distSq = dx * dx + dz * dz;
    if (distSq < 6.5 * 6.5) {
      const dist = Math.sqrt(distSq);
      const dmg = Math.round(24 * (1 - dist / 6.5));
      const active = this.vehicles.active;
      if (active && !active.physics.destroyed) {
        active.physics.applyDamage(dmg);
        this.bus.emit('onVehicleDamage', {
          vehicleId: active.id,
          health: active.physics.health,
          maxHealth: active.physics.spec.maxHealth,
          amount: dmg,
        });
      } else if (!this.player.controller.dead) {
        this.player.applyPlayerDamage(dmg, 'explosion', { x, y: y + 1, z });
      }
    }
  }

  private onOfficerHit(index: number, info: DamageInfo): void {
    const officer = this.officers[index];
    if (!officer || !officer.active) return;
    officer.health = info.health;
    if (!info.killed) officer.hitFlinch = 1;
    if (info.killed) {
      officer.deadTimer = 1.2;
      officer.target.alive = false;
      officer.health = 0;
      officer.fireTimer = 999;
      const groundY = this.world.getGroundHeight(officer.x, officer.z);
      this.vfx.spawnSmoke({ x: officer.x, y: groundY + 0.6, z: officer.z }, { count: 3, size: 0.8, life: 1.2, brightness: 0.3 });
      // Waffe fällt herunter und kann aufgehoben werden.
      this.triggerWeaponDrop(
        officer.x + (this.random() - 0.5) * 0.7,
        officer.z + (this.random() - 0.5) * 0.7,
      );
      this.audio?.playImpact(0.6, false);
    }
  }

  /** Lässt einen ausgeschalteten Beamten seine Waffe verlieren. */
  private triggerWeaponDrop(x: number, z: number): void {
    const groundY = this.world.getGroundHeight(x, z);
    let drop: WeaponDrop | null = null;
    for (let i = 0; i < this.weaponDrops.length; i += 1) {
      if (!this.weaponDrops[i]!.active) {
        drop = this.weaponDrops[i]!;
        break;
      }
    }
    if (!drop) drop = this.weaponDrops[0] ?? null;
    if (!drop) return;
    drop.active = true;
    drop.x = x;
    drop.y = groundY;
    drop.z = z;
    drop.timer = WEAPON_DROP_TIME;
    drop.group.visible = true;
    drop.group.position.set(x, groundY + 0.06, z);
    drop.group.rotation.set(0, this.random() * Math.PI * 2, 0);
  }

  private updateWeaponDrops(step: number): void {
    for (let i = 0; i < this.weaponDrops.length; i += 1) {
      const drop = this.weaponDrops[i]!;
      if (!drop.active) continue;
      drop.timer -= step;
      drop.group.rotation.y += step * 1.8;
      if (drop.timer <= 0) {
        drop.active = false;
        drop.group.visible = false;
        continue;
      }
      drop.group.visible = drop.timer > 3 || Math.floor(drop.timer * 6) % 2 === 0;
      if (!this.poseOnFoot || this.player.controller.dead) continue;
      const dx = this.poseX - drop.x;
      const dz = this.poseZ - drop.z;
      if (dx * dx + dz * dz > WEAPON_DROP_RADIUS * WEAPON_DROP_RADIUS) continue;
      // Aufheben: Munition für alle Schusswaffen + ein Pistolenmagazin.
      this.player.combat.addAllAmmo();
      const pistol = this.player.combat.getAmmo('pistol');
      this.player.combat.setAmmo('pistol', Math.max(pistol.magazine, 12), pistol.reserve + 6);
      drop.active = false;
      drop.group.visible = false;
      this.bus.emit('onPickup', { kind: 'ammo', amount: 1, label: 'Polizei-Waffe' });
      this.bus.emit('onNotification', {
        text: 'Polizei-Waffe aufgehoben: Munition aufgefüllt',
        tone: 'success',
        durationMs: 2200,
      });
      this.audio?.playPickup();
    }
  }

  // ------------------------------------------------------------ Beamte zu Fuss

  private updateOfficers(step: number): void {
    const level = this.wantedSystem.level;
    const cfg = this.config;
    // Autos als mögliche Deckung für das SWAT-Team sammeln.
    this.coverCarsBuffer.length = 0;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (car.active && car.mode !== 'wreck' && car.mode !== 'inactive') {
        this.coverCarsBuffer.push({ x: car.physics.x, z: car.physics.z });
      }
    }
    if (this.swatVan.active) {
      this.coverCarsBuffer.push({ x: this.swatVan.physics.x, z: this.swatVan.physics.z });
    }
    // Fair auf Touch: nur wenige Beamte schießen gleichzeitig (laufende Feuerstöße zählen mit).
    const shooterCap = maxSimultaneousShooters(this.config.simple ? 'low' : 'high');
    let activeBursts = 0;
    for (let i = 0; i < this.officers.length; i += 1) {
      const o = this.officers[i]!;
      if (o.active && o.deadTimer <= 0 && o.burst.shots > 0) activeBursts += 1;
    }
    const playerReloading = this.player.combat.isReloading;
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (!officer.active) continue;
      if (officer.deadTimer > 0) {
        // Ragdoll: Beamter kippt zur Seite und bleibt kurz liegen.
        officer.deadTimer -= step;
        const fall = Math.min(1, (1.2 - Math.max(0, officer.deadTimer)) / 0.28);
        const groundY = this.world.getGroundHeight(officer.x, officer.z);
        officer.group.position.set(officer.x, groundY + 0.15 * fall, officer.z);
        officer.group.rotation.z = fall * (Math.PI / 2);
        if (officer.deadTimer <= 0) this.deactivateOfficer(officer);
        continue;
      }
      if (level < 1) {
        this.deactivateOfficer(officer);
        continue;
      }
      const dx = this.poseX - officer.x;
      const dz = this.poseZ - officer.z;
      const dist = Math.hypot(dx, dz);
      const groundY = this.world.getGroundHeight(officer.x, officer.z);
      officer.y = groundY;
      if (dist > 75) {
        this.deactivateOfficer(officer);
        continue;
      }
      if (dist > 0.001) {
        const targetYaw = Math.atan2(dx, dz);
        officer.yaw = wrapAngle(officer.yaw + wrapAngle(targetYaw - officer.yaw) * Math.min(1, step * 9));
      }
      // Bewaffnung passend zur Rolle (Pistole, Schrotflinte, SMG, SWAT).
      const weapon = officerWeaponForRole(officer.loadout);
      // Am Spielerauto bleiben Beamte auf Schussdistanz, statt ans Blech zu laufen.
      let stopDistance = this.poseOnFoot ? weapon.stopDistance : Math.max(weapon.stopDistance, 8);
      // Lädt der Spieler nach, rücken die Beamten vor und lassen die Feuerpause aus.
      const reloadAdvance = shouldAdvanceOnReload(dist, playerReloading);
      if (reloadAdvance) {
        stopDistance = Math.max(OFFICER_STOP_DISTANCE, stopDistance * 0.45);
        officer.burst.pauseTimer = Math.min(officer.burst.pauseTimer, 0.1);
      }
      officer.target.facingYaw = officer.yaw;
      officer.target.aware = level > 0;
      // Rueckzug: stark angeschlagene Beamte gehen auf Abstand.
      const retreating = officer.health < OFFICER_HEALTH * 0.3 && dist < 11 && level < 4;
      let moving = false;
      if (retreating) {
        moving = true;
        const ux = dx / Math.max(0.001, dist);
        const uz = dz / Math.max(0.001, dist);
        const back = OFFICER_STOP_DISTANCE + 8;
        const nx = officer.x - ux * OFFICER_RUN_SPEED * step;
        const nz = officer.z - uz * OFFICER_RUN_SPEED * step;
        const resolved = this.world.colliders.resolveCircle(nx, nz, 0.36, groundY, 1.8);
        if (Math.hypot(resolved.x - officer.x, resolved.z - officer.z) > 0.002 || dist > back) {
          officer.x = resolved.x;
          officer.z = resolved.z;
        }
      } else if (dist > stopDistance) {
        // Kurz sprinten, wenn der Spieler in der Nähe ist, sonst laufen.
        const move = stepOfficerMovement(dist, officer.stamina, cfg.simple, step);
        officer.stamina = move.stamina;
        let ux = dx / dist;
        let uz = dz / dist;
        let swatHold = false;
        if (officer.loadout === 'swat' && dist > 6) {
          // SWAT rückt in Gruppen vor: ein Teil gibt Deckung hinter Autos, der andere rückt vor.
          if (swatAdvancing(officer.index, this.time)) {
            const flank = flankDirection(dx, dz, officer.index, dist, 6);
            ux = flank.x;
            uz = flank.z;
          } else {
            const carIdx = pickSwatCoverCar(officer.x, officer.z, this.poseX, this.poseZ, this.coverCarsBuffer, 18);
            if (carIdx >= 0) {
              const coverCar = this.coverCarsBuffer[carIdx]!;
              const spot = swatCoverPoint(officer.x, officer.z, this.poseX, this.poseZ, coverCar.x, coverCar.z);
              const sdx = spot.x - officer.x;
              const sdz = spot.z - officer.z;
              const sd = Math.hypot(sdx, sdz);
              if (sd > 0.55) {
                ux = sdx / sd;
                uz = sdz / sd;
              } else {
                swatHold = true;
              }
            }
          }
        } else if (dist > 5 && !this.poseOnFoot && level >= 2 && officer.index % 2 === 1) {
          // Ab 2 Sternen flankiert jeder zweite Beamte (Schusswechsel nur mit Feuerpause, v4.1).
          const flank = flankDirection(dx, dz, officer.index, dist, 5);
          ux = flank.x;
          uz = flank.z;
        }
        if (swatHold) {
          moving = false;
        } else {
        moving = true;
        let dirX = ux;
        let dirZ = uz;
        // Um Ecken: an Hindernissen seitlich ausweichen.
        if (officer.detourTimer > 0) {
          officer.detourTimer -= step;
          dirX = officer.detourX + ux * 0.35;
          dirZ = officer.detourZ + uz * 0.35;
          const l = Math.hypot(dirX, dirZ) || 1;
          dirX /= l;
          dirZ /= l;
        }
        const nx = officer.x + dirX * move.speed * step;
        const nz = officer.z + dirZ * move.speed * step;
        const resolved = this.world.colliders.resolveCircle(nx, nz, 0.36, groundY, 1.8);
        const moved = Math.hypot(resolved.x - officer.x, resolved.z - officer.z);
        officer.x = resolved.x;
        officer.z = resolved.z;
        if (moved < move.speed * step * 0.35) {
          officer.stuckTimer += step;
          if (officer.stuckTimer > 0.25) {
            officer.stuckTimer = 0;
            const probe = 1.8;
            const canLeft = this.isFreeFootSpot(officer.x + uz * probe, officer.z - ux * probe);
            const canRight = this.isFreeFootSpot(officer.x - uz * probe, officer.z + ux * probe);
            const detour = chooseDetour(dx, dz, canLeft, canRight);
            officer.detourX = detour.x;
            officer.detourZ = detour.z;
            officer.detourTimer = 0.8;
          }
        } else {
          officer.stuckTimer = Math.max(0, officer.stuckTimer - step * 2);
        }
        }
      } else {
        officer.stamina = Math.min(1, officer.stamina + step * 0.32);
        officer.detourTimer = 0;
      }
      officer.hitFlinch = Math.max(0, officer.hitFlinch - step * 6);
      const bob = moving ? Math.abs(Math.sin(this.time * 11 + officer.index)) * 0.05 : 0;
      officer.group.position.set(officer.x, officer.y + bob, officer.z);
      officer.group.rotation.y = officer.yaw;
      officer.group.rotation.z = -officer.hitFlinch * 0.16;
      officer.target.center.set(officer.x, officer.y + 1.15, officer.z);
      officer.target.headCenter?.set(officer.x, officer.y + 1.62, officer.z);

      // Schießen nur bei höherer Fahndung (ab 2 Sternen), nicht auf Tuchfühlung,
      // mit Feuerpause, echter Sichtlinie, nicht durch Rauch und nur für wenige gleichzeitig.
      tickOfficerBurst(officer.burst, step);
      const smokeBlocked = this.lineSmokeBlocked(officer.x, officer.z, this.poseX, this.poseZ);
      const hasLos = !smokeBlocked && this.hasShotLine(officer.x, officer.y + 1.35, officer.z, this.poseX, this.poseY + 1.15, this.poseZ);
      const mayStart = officer.burst.shots > 0 || activeBursts < shooterCap;
      if (shouldOfficerShoot(level, dist) && dist <= weapon.shootRange && officerMayFire(officer.burst, smokeBlocked) && hasLos && mayStart) {
        officer.fireTimer -= step;
        if (officer.fireTimer <= 0) {
          officer.fireTimer = cfg.officerFireInterval * weapon.fireIntervalMul * (0.8 + this.random() * 0.5);
          this.officerShoot(officer, dist, weapon);
          const wasIdle = officer.burst.shots === 0;
          registerOfficerShot(officer.burst, this.random);
          if (wasIdle && officer.burst.shots > 0) activeBursts += 1;
          if (officer.burst.shots === 0) activeBursts = Math.max(0, activeBursts - 1);
        }
      } else if (smokeBlocked || !hasLos || !mayStart) {
        officer.fireTimer = Math.max(officer.fireTimer, 0.4);
      } else {
        officer.fireTimer = Math.max(officer.fireTimer, 0.55);
      }
    }
  }

  /**
   * Polizei-Fahrzeuge im Vorbeifahren (Drive-by): ab 2 Sternen schießt ein verfolgendes
   * Polizeiauto gelegentlich auf das Spielerfahrzeug, mit sichtbarem Mündungsfeuer und Leuchtspur.
   */
  private updateCarDriveBy(step: number): void {
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      const cooldown = Math.max(0, (this.carShotCooldowns.get(i) ?? 0) - step);
      this.carShotCooldowns.set(i, cooldown);
      if (!car.active || car.physics.destroyed || car.mode !== 'pursue') continue;
      const dx = this.poseX - car.physics.x;
      const dz = this.poseZ - car.physics.z;
      const dist = Math.hypot(dx, dz);
      const blocked = this.lineSmokeBlocked(car.physics.x, car.physics.z, this.poseX, this.poseZ);
      if (
        !shouldCarDriveBy({
          level: this.wantedSystem.level,
          onFoot: this.poseOnFoot,
          dist,
          carSpeed: Math.abs(car.physics.speed),
          blockedBySmoke: blocked,
          cooldown,
        })
      ) {
        continue;
      }
      this.carShotCooldowns.set(i, 1.3 + this.random() * 1.1);
      const sin = Math.sin(car.physics.heading);
      const cos = Math.cos(car.physics.heading);
      const sx = car.physics.x + sin * 1.3 + cos * 0.8;
      const sz = car.physics.z + cos * 1.3 - sin * 0.8;
      const sy = this.world.getGroundHeight(car.physics.x, car.physics.z) + 1.0;
      const ty = this.poseY + 1.0;
      this.vfx.spawnMuzzleFlash({ x: sx, y: sy, z: sz }, { x: dx, y: ty - sy, z: dz }, { size: 0.36 });
      this.vfx.spawnTracer({ x: sx, y: sy, z: sz }, { x: this.poseX, y: ty, z: this.poseZ });
      const hitTire = this.random() < 0.4 && this.shootPlayerTire(sx, sy, sz) !== null;
      if (!hitTire && this.random() < 0.45) {
        this.player.applyPlayerDamage(carDriveByDamage(this.random), 'police:driveby', {
          x: this.poseX,
          y: ty,
          z: this.poseZ,
        });
      }
      this.audio?.playGunshot('pistol');
    }
  }

  /** Echte Sichtlinie: keine Wand, Mauer oder Auto zwischen Lauf und Spieler. */
  private hasShotLine(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const boxes = this.world.colliders.queryAABB(
      Math.min(ax, bx),
      Math.min(az, bz),
      Math.max(ax, bx),
      Math.max(az, bz),
    );
    return !segmentBlocked(ax, ay, az, bx, by, bz, boxes, 0.3);
  }

  private officerShoot(officer: PoliceOfficer, dist: number, weapon: OfficerWeaponConfig = officerWeaponForRole(officer.loadout)): void {
    const yaw = officer.yaw;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const mx = officer.x + sin * 0.45;
    const mz = officer.z + cos * 0.45;
    const my = officer.y + 1.35;
    const ty = this.poseY + 1.15;
    const muzzleSize = weapon.weaponId === 'shotgun' ? 0.62 : weapon.weaponId === 'pistol' ? 0.38 : 0.5;

    // Spieler im Auto: Ein Teil der Schüsse geht auf die Reifen.
    const activeVehicle = this.vehicles.active;
    const playerInVehicle = !this.poseOnFoot && activeVehicle !== null && !activeVehicle.physics.destroyed;
    if (playerInVehicle && shouldOfficerShootTires(this.wantedSystem.level, dist, true, this.random)) {
      const tireHit = this.shootPlayerTire(mx, my, mz, weapon);
      const tx = tireHit ? tireHit.x : this.poseX;
      const hitY = tireHit ? tireHit.y : ty;
      const tz = tireHit ? tireHit.z : this.poseZ;
      this.officerOffset.set(tx - mx, hitY - my, tz - mz);
      this.vfx.spawnMuzzleFlash({ x: mx, y: my, z: mz }, this.officerOffset, { size: muzzleSize });
      this.vfx.spawnTracer({ x: mx, y: my, z: mz }, { x: tx, y: hitY, z: tz });
      this.audio?.playGunshot(weapon.weaponId);
      return;
    }

    let hitChance = Math.max(0.2, Math.min(0.75, 1 - dist / 20));
    if (this.poseSpeed > 5) hitChance *= 0.6;
    if (this.config.simple) hitChance *= 0.75;
    hitChance *= weapon.hitChanceMul;
    // Deckung schützt wirklich: blind geduckt fast voll, gezielt über die Deckung halb gedeckt.
    const playerController = this.player.controller;
    if (this.poseOnFoot && playerController.inCover) {
      hitChance *= coverExposureMultiplier(playerController.aiming ? 'aim' : 'blind');
    }
    let hit = false;
    for (let pellet = 0; pellet < weapon.pellets; pellet += 1) {
      // Schrotflinte: nur ein Teil der Kugeln trifft auf größere Distanz.
      const pelletHitChance = weapon.weaponId === 'shotgun' ? hitChance * Math.max(0.25, 1 - dist / 16) : hitChance;
      const pelletHit = this.random() < pelletHitChance;
      if (pelletHit) hit = true;
      const spread = pelletHit ? 0.35 : 1.4;
      const tx = this.poseX + (this.random() - 0.5) * spread;
      const tz = this.poseZ + (this.random() - 0.5) * spread;
      this.officerOffset.set(tx - mx, ty - my, tz - mz);
      if (pellet === 0 || weapon.weaponId === 'shotgun') {
        this.vfx.spawnMuzzleFlash({ x: mx, y: my, z: mz }, this.officerOffset, { size: muzzleSize });
        this.vfx.spawnTracer({ x: mx, y: my, z: mz }, { x: tx, y: ty, z: tz });
      }
      if (pelletHit) {
        const dmg = weapon.damageMin + this.random() * (weapon.damageMax - weapon.damageMin);
        this.player.applyPlayerDamage(dmg, 'police', { x: tx, y: ty, z: tz });
      }
    }
    this.audio?.playGunshot(weapon.weaponId);
    void hit;
  }

  /** Blendgranate: blendet Beamte im Radius und stoppt ihr Feuer kurz. */
  flashAt(x: number, z: number, radius: number, seconds: number): void {
    const r2 = radius * radius;
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (!officer.active || officer.deadTimer > 0) continue;
      const dx = officer.x - x;
      const dz = officer.z - z;
      if (dx * dx + dz * dz > r2) continue;
      officer.fireTimer = Math.max(officer.fireTimer, seconds);
      officer.stamina = 0;
      officer.target.aware = true;
    }
  }

  // ------------------------------------------------------------ Verhaftung

  private updateBusted(step: number): void {
    const eligible = this.wantedSystem.level >= 1 && !this.player.controller.dead;
    if (!eligible) {
      this.bustedTimer = Math.max(0, this.bustedTimer - step * 2);
      return;
    }
    let near = false;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active) continue;
      if (car.mode !== 'patrol' && car.mode !== 'pursue' && car.mode !== 'roadblock') continue;
      const dx = car.physics.x - this.poseX;
      const dz = car.physics.z - this.poseZ;
      if (dx * dx + dz * dz <= BUSTED_CAR_RANGE * BUSTED_CAR_RANGE) {
        near = true;
        break;
      }
    }
    if (!near) {
      for (let i = 0; i < this.officers.length; i += 1) {
        const officer = this.officers[i]!;
        if (!officer.active || officer.deadTimer > 0) continue;
        const dx = officer.x - this.poseX;
        const dz = officer.z - this.poseZ;
        if (dx * dx + dz * dz <= BUSTED_OFFICER_RANGE * BUSTED_OFFICER_RANGE) {
          near = true;
          break;
        }
      }
    }
    const slow = this.poseOnFoot ? this.poseSpeed < BUSTED_FOOT_SPEED : this.poseSpeed < BUSTED_CAR_SPEED;
    // 0–1 Sterne (v8.9): Polizei stellt den Spieler, statt zu schießen – Ansprache, dann Handschellen.
    if (this.wantedSystem.level <= CUSTODY_MAX_LEVEL) {
      let custodyNear = false;
      for (let i = 0; i < this.cars.length; i += 1) {
        const car = this.cars[i]!;
        if (!car.active) continue;
        if (car.mode !== 'patrol' && car.mode !== 'pursue' && car.mode !== 'roadblock') continue;
        const dx = car.physics.x - this.poseX;
        const dz = car.physics.z - this.poseZ;
        if (dx * dx + dz * dz <= 6 * 6) {
          custodyNear = true;
          break;
        }
      }
      if (!custodyNear) {
        for (let i = 0; i < this.officers.length; i += 1) {
          const officer = this.officers[i]!;
          if (!officer.active || officer.deadTimer > 0) continue;
          const dx = officer.x - this.poseX;
          const dz = officer.z - this.poseZ;
          if (dx * dx + dz * dz <= 4.2 * 4.2) {
            custodyNear = true;
            break;
          }
        }
      }
      const result = stepCustody(this.custody, {
        dt: step,
        level: this.wantedSystem.level,
        near: custodyNear,
        slow,
      });
      this.custody = result.state;
      if (result.event === 'talk' && this.custodyNotified !== 'talk') {
        this.custodyNotified = 'talk';
        this.bus.emit('onNotification', { text: custodyLine('talk'), tone: 'warning', durationMs: 2400 });
      } else if (result.event === 'cuff') {
        this.custodyNotified = 'cuff';
        this.audio?.playUiClick(320);
        this.bus.emit('onNotification', { text: custodyLine('cuff'), tone: 'warning', durationMs: 2200 });
      } else if (result.event === 'arrest') {
        this.custody = IDLE_CUSTODY;
        this.custodyNotified = '';
        this.triggerBusted();
      }
      if (this.custody.phase === 'none') this.custodyNotified = '';
      return;
    }
    this.custody = IDLE_CUSTODY;
    this.custodyNotified = '';
    // Verhaftung hängt von Sternen und Situation ab: Waffe in der Hand, Widerstand, im Fahrzeug.
    const armed = this.poseOnFoot && this.player.combat.weaponId !== 'fists';
    const resisted =
      this.time - this.crimeTimes.officerHit < 12 ||
      this.time - this.crimeTimes.policeAttacked < 12 ||
      this.time - this.crimeTimes.policeCarHit < 12 ||
      (near && !slow);
    this.bustedArmed = armed;
    this.bustedResisted = resisted;
    this.bustedDuration = bustedDurationSec({
      level: this.wantedSystem.level,
      armed,
      resisted,
      inVehicle: !this.poseOnFoot,
    });
    // Zu Fuß stellt ein herangelaufener Beamter den Spieler.
    this.bustedTimer = accumulateBustedTimer(this.bustedTimer, step, eligible, near, slow);
    if (this.bustedTimer >= this.bustedDuration) this.triggerBusted();
  }

  private triggerBusted(): void {
    this.arrestTime = this.time;
    this.trafficStopTimer = 0;
    this.custody = IDLE_CUSTODY;
    this.custodyNotified = '';
    const level = this.wantedSystem.level;
    const fine = Math.max(prisonFine(level), level * 100);
    const armed = this.bustedArmed;
    const resisted = this.bustedResisted;
    this.bustedTimer = 0;
    this.suppressEndMessage = true;

    // Fahrzeug wiederherstellen, dann aussteigen.
    const active = this.vehicles.active;
    if (active) {
      const p = active.physics;
      if (p.destroyed) p.reset(p.x, p.z, p.heading);
      else p.health = p.spec.maxHealth;
      this.vehicles.exitVehicle();
    }

    // Verhaftung mit Gefängnis-Ablauf (PrisonSystem): Ausweis abgeben, Ausrüstung weg, Timer/Ausbruch.
    if (this.onArrest) {
      this.wantedSystem.reset('Verhaftet');
      this.deactivateAllUnits();
      this.spawnTimer = 2.5;
      this.lastWantedLevel = 0;
      this.onArrest({ level, fine, sentenceSec: prisonSentenceSec(level), armed, resisted });
      return;
    }

    // Fallback ohne Gefängnis-Modul: Geldstrafe und halbe Waffen-Reserve weg.
    this.player.controller.addCash(-fine);
    const guns: readonly WeaponId[] = ['pistol', 'smg', 'shotgun'];
    for (let i = 0; i < guns.length; i += 1) {
      const id = guns[i]!;
      const state = this.player.combat.getAmmo(id);
      this.player.combat.setAmmo(id, state.magazine, Math.floor(state.reserve * 0.5));
    }

    // Zur Polizeiwache (oder Startpunkt) setzen.
    const spot = this.findPoliceStationSpot();
    this.player.controller.dead = false;
    this.player.controller.deadTimer = 0;
    this.player.controller.heal(100);
    this.player.controller.teleport(spot.x, spot.y, spot.z, Math.PI);
    this.player.camera.setYaw(Math.PI);
    this.player.setOnFoot(true);

    this.wantedSystem.reset('Verhaftet');
    this.deactivateAllUnits();
    this.spawnTimer = 2.5;

    const position = { x: spot.x, y: spot.y, z: spot.z };
    this.bus.emit('onWantedOutcome', { outcome: 'busted', position, fine });
    this.bus.emit('onPlayerRespawn', { position, reason: 'police' });
    this.bus.emit('onNotification', {
      text: `Verhaftet! Geldstrafe: $${fine}`,
      tone: 'danger',
      durationMs: 3500,
    });
  }

  private findPoliceStationSpot(): { x: number; y: number; z: number } {
    for (let i = 0; i < POIS.length; i += 1) {
      const poi = POIS[i]!;
      if (poi.kind !== 'police') continue;
      for (let radius = 2; radius <= 46; radius += 2.5) {
        for (let a = 0; a < 12; a += 1) {
          const angle = (a / 12) * Math.PI * 2;
          const x = poi.x + Math.cos(angle) * radius;
          const z = poi.z + Math.sin(angle) * radius;
          if (this.world.colliders.queryCircle(x, z, 0.8).length === 0) {
            const y = this.world.getGroundHeight(x, z);
            if (y > -0.2) return { x, y, z };
          }
        }
      }
    }
    const spawn = this.world.spawnPoint;
    return { x: spawn.x, y: this.world.getGroundHeight(spawn.x, spawn.z), z: spawn.z };
  }

  private onPlayerDied(): void {
    if (this.playerDeadHandled) return;
    this.playerDeadHandled = true;
    const position = { x: this.poseX, y: this.poseY, z: this.poseZ };
    this.wantedSystem.reset('Tot');
    this.deactivateAllUnits();
    // "Wasted" (inkl. Geldverlust) meldet der PlayerController selbst.
    void position;
  }

  private deactivateAllUnits(): void {
    for (let i = 0; i < this.roadblocks.length; i += 1) {
      if (this.roadblocks[i]!.active) this.deactivateSite(this.roadblocks[i]!);
    }
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (car.active) this.deactivateCar(car);
    }
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (officer.active) this.deactivateOfficer(officer);
    }
    for (const moto of this.motos) if (moto.active) this.deactivateMoto(moto);
    if (this.swatVan.active) this.deactivateSwatVan();
    for (const spikeSlot of this.spikes) {
      spikeSlot.strip.active = false;
      spikeSlot.group.visible = false;
    }
    this.bustedTimer = 0;
    this.trafficStopTimer = 0;
    this.custody = IDLE_CUSTODY;
    this.custodyNotified = '';
    this.hadThreats = false;
    this.neutralizedHandled = false;
    this.heli.setActive(false);
    this.heliSees = false;
    this.heliLastSeenVehicleId = null;
    this.resetHeliAssault();
    this.vehicleSwitchGrace = 0;
    this.hiddenNow = false;
    this.evadePlan.fastEscape = false;
    this.evadePlan.heliHolds = false;
    this.evadePlan.holdCooldown = false;
    for (let i = 0; i < this.weaponDrops.length; i += 1) {
      const drop = this.weaponDrops[i]!;
      drop.active = false;
      drop.group.visible = false;
    }
    if (this.sirenVoice) {
      this.sirenVoice.stop();
      this.sirenVoice = null;
    }
    this.lastSirenDist = -1;
  }

  // ------------------------------------------------------------ Darstellung & Sirene

  private updateCarVisuals(step: number): void {
    const camera = this.player.camera.camera;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active) continue;
      const p = car.physics;
      const rig = car.rig;
      rig.root.position.set(p.x, 0, p.z);
      rig.root.rotation.y = p.heading;
      rig.setSpotEnabled(false);
      rig.setFlatTires(p.tireMask);
      // Plattfuß: Qualm und Funken am platten Reifen.
      if (p.tireMask !== 0 && !p.destroyed && p.speed > 1.2) {
        car.flatFxTimer -= step;
        if (car.flatFxTimer <= 0) {
          car.flatFxTimer = 0.09;
          for (const tire of TIRE_IDS) {
            if (!p.isTireFlat(tire)) continue;
            const pos = tireWorldPosition({ x: p.x, z: p.z, heading: p.heading, spec: p.spec }, tire);
            const gy = this.world.getGroundHeight(pos.x, pos.z);
            this.vfx.spawnTireSmoke({ x: pos.x, y: gy + 0.14, z: pos.z }, Math.min(1, 0.35 + p.speed / 30));
            if (this.random() < 0.22) {
              this.vfx.spawnSpark(
                { x: pos.x, y: gy + 0.08, z: pos.z },
                { count: 2, speed: 3.2, direction: { x: 0, y: 1, z: 0 }, spread: 0.9 },
              );
            }
          }
        }
      }
      const healthFrac = Math.max(0, p.health / p.spec.maxHealth);
      const lightsOn = (car.mode === 'pursue' || car.mode === 'roadblock') && !p.destroyed;
      rig.updateVisual(step, {
        vLong: p.vLong,
        speed: p.speed,
        steer: p.steer,
        accel: p.longitudinalAccel,
        braking: p.braking,
        handbrake: car.mode === 'roadblock',
        nitroActive: false,
        indicator: 0,
        healthFrac,
        lightbarOn: lightsOn,
        engineOn: !p.destroyed,
      });
      const dx = p.x - camera.position.x;
      const dz = p.z - camera.position.z;
      rig.setLod(dx * dx + dz * dz > 62 * 62);
    }
    // Motorrad-Polizei und SWAT-Van darstellen.
    const extra: Array<{ physics: VehiclePhysics; rig: VehicleRig }> = [];
    for (const moto of this.motos) if (moto.active) extra.push({ physics: moto.physics, rig: moto.rig });
    if (this.swatVan.active) extra.push({ physics: this.swatVan.physics, rig: this.swatVan.rig });
    for (const unit of extra) {
      const p = unit.physics;
      unit.rig.root.position.set(p.x, 0, p.z);
      unit.rig.root.rotation.y = p.heading;
      unit.rig.setSpotEnabled(false);
      unit.rig.setFlatTires(p.tireMask);
      unit.rig.updateVisual(step, {
        vLong: p.vLong,
        speed: p.speed,
        steer: p.steer,
        accel: p.longitudinalAccel,
        braking: p.braking,
        handbrake: false,
        nitroActive: false,
        indicator: 0,
        healthFrac: Math.max(0, p.health / p.spec.maxHealth),
        lightbarOn: !p.destroyed,
        engineOn: !p.destroyed,
      });
      const dx = p.x - camera.position.x;
      const dz = p.z - camera.position.z;
      unit.rig.setLod(dx * dx + dz * dz > 62 * 62);
    }
  }

  private updateSiren(step: number): void {
    let nearest = -1;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active || car.mode !== 'pursue') continue;
      const dist = Math.hypot(car.physics.x - this.poseX, car.physics.z - this.poseZ);
      if (nearest < 0 || dist < nearest) nearest = dist;
    }
    if (nearest < 0) {
      this.lastSirenDist = -1;
      if (this.sirenVoice) {
        this.sirenVoice.stop();
        this.sirenVoice = null;
      }
      return;
    }
    const proximity = Math.max(0, Math.min(1, 1 - nearest / 75));
    let closing = 0;
    if (this.lastSirenDist >= 0) {
      closing = Math.max(-20, Math.min(20, (this.lastSirenDist - nearest) / step));
    }
    this.lastSirenDist = nearest;
    if (!this.sirenVoice) {
      this.sirenRetry -= step;
      if (this.sirenRetry <= 0) {
        this.sirenRetry = 0.5;
        if (this.audio?.ready) this.sirenVoice = this.audio.createSirenVoice('wail');
      }
    }
    if (this.sirenVoice) {
      const level = this.wantedSystem.level;
      let kind: SirenKind = 'wail';
      if (level >= 5) kind = proximity > 0.6 ? 'pulse' : 'hilo';
      else if (level >= 4) kind = proximity > 0.55 ? 'yelp' : 'hilo';
      else if (proximity > 0.82) kind = 'yelp';
      this.sirenVoice.setKind(kind);
      this.sirenVoice.setState(proximity, closing);
    }
  }

  // ------------------------------------------------------------ Aufräumen

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.unsubscribers.length; i += 1) this.unsubscribers[i]!();
    this.unsubscribers.length = 0;
    if (this.sirenVoice) {
      this.sirenVoice.stop();
      this.sirenVoice = null;
    }
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      car.active = false;
      car.rig.root.removeFromParent();
      car.rig.dispose();
    }
    this.cars.length = 0;
    for (const moto of this.motos) {
      moto.rig.root.removeFromParent();
      moto.rig.dispose();
    }
    this.motos.length = 0;
    this.swatVan.rig.root.removeFromParent();
    this.swatVan.rig.dispose();
    for (const spikeSlot of this.spikes) spikeSlot.group.removeFromParent();
    this.spikes.length = 0;
    for (let i = 0; i < this.officers.length; i += 1) {
      this.officers[i]!.group.removeFromParent();
    }
    this.officers.length = 0;
    for (let i = 0; i < this.barriers.length; i += 1) {
      this.barriers[i]!.group.removeFromParent();
    }
    this.barriers.length = 0;
    for (let i = 0; i < this.weaponDrops.length; i += 1) {
      this.weaponDrops[i]!.group.removeFromParent();
    }
    this.weaponDrops.length = 0;
    this.roadblocks.length = 0;
    this.colliders.length = 0;
    this.avoidBuffer.length = 0;
    this.tireTargets.length = 0;
    this.heli.dispose();
    this.kit.dispose();
  }
}

