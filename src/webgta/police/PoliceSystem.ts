import * as THREE from 'three';
import type { AudioEngine, SirenVoice } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WeaponId, WebGtaEvents } from '../core/events';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { PlayerModule } from '../player/PlayerModule';
import type { DamageInfo, DamageTarget } from '../player/targets';
import { VehiclePhysics, type ColliderBox, type VehicleInputState } from '../vehicle/VehiclePhysics';
import { VehicleRig } from '../vehicle/VehicleRig';
import type { VehicleManager } from '../vehicle/VehicleManager';
import { getVehicleSpec } from '../vehicle/vehicleData';
import type { VfxSystem } from '../vfx/VfxSystem';
import { POIS, findNearestNode, type Lane, type RoadGraph, type World } from '../world';
import { getPoliceConfig, findNodeRoute, pickLaneSpawn, pickNextLane, steeringToTarget, wrapAngle, type PoliceUnitConfig, type SpawnPoint } from './policeAI';
import { PoliceModelKit } from './policeModel';
import { WantedSystem, type WantedAdapter, type WantedState } from './wanted';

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
  | 'policeAttacked';

const CRIME_HEAT: Readonly<Record<CrimeKind, number>> = {
  // Dauerhaft >108 km/h baut jetzt nur noch langsam Fahndung auf (~0,33 Hitze/s → 1 Stern
  // nach ~30 s), statt in ~22 s auf 3 Sterne zu springen. Andere Delikte bleiben klar spürbar.
  speeding: 0.5,
  accident: 3,
  pedestrian: 12,
  ramCar: 4,
  shooting: 5,
  npcHit: 12,
  policeCarHit: 6,
  officerHit: 16,
  policeCarStolen: 12,
  policeAttacked: 15,
};

const CRIME_COOLDOWN: Readonly<Record<CrimeKind, number>> = {
  speeding: 1.5,
  accident: 2.0,
  pedestrian: 0.6,
  ramCar: 1.5,
  shooting: 3.0,
  npcHit: 0.35,
  policeCarHit: 0.45,
  officerHit: 0.25,
  policeCarStolen: 2.0,
  policeAttacked: 2.0,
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
};

const MAX_CARS = 12;
const MAX_OFFICERS = 6;
const MAX_ROADBLOCK_SITES = 2;
const BARRIERS_PER_SITE = 2;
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
  private readonly officers: PoliceOfficer[] = [];
  private readonly roadblocks: RoadblockSite[] = [];
  private readonly barriers: BarrierSlot[] = [];

  private readonly colliders: ColliderBox[] = [];
  private colliderTimer = 0;

  private readonly avoidBuffer: Array<{ x: number; z: number }> = [];

  // Wiederverwendeter Zustand (keine Allokation im Frame)
  private time = 0;
  /** Straßennässe 0..1 (Regen): Polizei fährt vorsichtiger. */
  private wetness = 0;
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
  private bustedTimer = 0;
  private sirenVoice: SirenVoice | null = null;
  private sirenRetry = 0;
  private lastSirenDist = -1;
  private activeVehicleId: string | null = null;
  private playerDeadHandled = false;
  private hadThreats = false;
  private neutralizedHandled = false;
  private disposed = false;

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
    this.kit = new PoliceModelKit();
    this.wantedSystem = new WantedSystem(options.bus);

    this.buildCarPool();
    this.buildOfficerPool();
    this.buildRoadblocks();
    this.registerEvents();
    this.refreshPose();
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

  /** Meldet ein Verbrechen (z. B. aus Verkehr/Fussgänger). Respektiert interne Cooldowns. */
  reportCrime(kind: CrimeKind, amount?: number): void {
    if (this.disposed) return;
    const heat = amount ?? CRIME_HEAT[kind];
    const cooldown = CRIME_COOLDOWN[kind];
    if (this.time - this.crimeTimes[kind] < cooldown) return;
    this.crimeTimes[kind] = this.time;
    this.wantedSystem.addHeat(heat, CRIME_REASON[kind]);
    if (kind === 'officerHit' || kind === 'policeAttacked' || kind === 'policeCarStolen') {
      this.audio?.playUiClick(260);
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
    for (const officer of this.officers) {
      if (officer.active && officer.deadTimer <= 0) officers += 1;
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
      };
      this.cars.push(car);
    }
  }

  private buildOfficerPool(): void {
    for (let i = 0; i < MAX_OFFICERS; i += 1) {
      const group = this.kit.createOfficer();
      this.scene.add(group);
      const target: DamageTarget = {
        id: `police_officer_${i}`,
        kind: 'npc',
        health: OFFICER_HEALTH,
        maxHealth: OFFICER_HEALTH,
        alive: false,
        center: new THREE.Vector3(0, 1.2, 0),
        radius: 0.55,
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
      };
      this.officers.push(officer);
    }
  }

  private buildRoadblocks(): void {
    for (let i = 0; i < MAX_ROADBLOCK_SITES; i += 1) {
      this.roadblocks.push({ active: false, carA: -1, carB: -1, barrierA: -1, barrierB: -1 });
      for (let b = 0; b < BARRIERS_PER_SITE; b += 1) {
        const group = this.kit.createBarrier();
        this.scene.add(group);
        this.barriers.push({ group, active: false });
      }
    }
  }

  private registerEvents(): void {
    this.unsubscribers.push(
      this.bus.on('onWeaponFire', (event) => {
        if (event.weaponId === 'fists') return;
        this.reportCrime('shooting');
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
          if (event.targetId.startsWith('police_officer_')) this.reportCrime('officerHit');
          else this.reportCrime('npcHit');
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
        this.activeVehicleId = event.vehicleId;
      }),
      this.bus.on('onVehicleExit', (event) => {
        if (this.activeVehicleId === event.vehicleId) this.activeVehicleId = null;
      }),
    );
  }

  // ------------------------------------------------------------ Fester Simulationsschritt

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0.0001), 0.05);
    this.refreshPose();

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

    this.separateCars();
  }

  /** Straßennässe 0..1 aus dem Wetter (Regen = weniger Tempo, längere Bremswege). */
  setWeatherWetness(wetness: number): void {
    this.wetness = Number.isFinite(wetness) ? Math.min(1, Math.max(0, wetness)) : 0;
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
    const p = car.physics;
    const input = car.input;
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
    this.refreshPose();

    this.colliderTimer -= step;
    if (this.colliderTimer <= 0) {
      this.colliderTimer = 0.4;
      this.refreshColliders();
    }

    if (!this.player.controller.dead && this.player.controller.health > 0) {
      this.playerDeadHandled = false;
    }

    const inSight = this.isPlayerInSight();
    this.wantedSystem.update(step, inSight);

    this.updatePlayerCrimes(step);
    this.updateEscalation();
    this.manageUnits(step);
    this.updateOfficers(step);
    this.updateBusted(step);
    this.updateCarVisuals(step);
    this.updateSiren(step);
  }

  private isPlayerInSight(): boolean {
    if (this.wantedSystem.level < 1) return false;
    // Ducken verkleinert den Sichtradius, Sprinten vergrößert ihn leicht.
    const carSight = this.config.sightRange * this.poseStealth;
    const sightSq = carSight * carSight;
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i]!;
      if (!car.active) continue;
      if (car.mode !== 'pursue' && car.mode !== 'roadblock') continue;
      const dx = car.physics.x - this.poseX;
      const dz = car.physics.z - this.poseZ;
      if (dx * dx + dz * dz <= sightSq) return true;
    }
    const officerSight = 30 * this.poseStealth;
    const officerSightSq = officerSight * officerSight;
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (!officer.active || officer.deadTimer > 0) continue;
      const dx = officer.x - this.poseX;
      const dz = officer.z - this.poseZ;
      if (dx * dx + dz * dz <= officerSightSq) return true;
    }
    return false;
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
      cfg.roadblocksByLevel[level] ?? 0,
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

    // Beamte zu Fuss (nur wenn der Spieler zu Fuss ist)
    const officerTarget = this.poseOnFoot ? Math.min(cfg.officersByLevel[level] ?? 0, cfg.maxOfficers) : 0;
    let officerCount = 0;
    let farthestOfficer: PoliceOfficer | null = null;
    let farthestOfficerDist = -1;
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (!officer.active || officer.deadTimer > 0) continue;
      officerCount += 1;
      const dx = officer.x - this.poseX;
      const dz = officer.z - this.poseZ;
      const distSq = dx * dx + dz * dz;
      if (distSq > farthestOfficerDist) {
        farthestOfficerDist = distSq;
        farthestOfficer = officer;
      }
    }
    if (officerCount > officerTarget) {
      if (farthestOfficer) this.deactivateOfficer(farthestOfficer);
    } else if (officerCount < officerTarget && this.officerSpawnTimer <= 0) {
      this.officerSpawnTimer = cfg.simple ? 1.2 : 0.7;
      this.spawnOfficer();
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
    car.rig.root.visible = true;
    car.rig.root.position.set(x, 0, z);
    car.rig.root.rotation.y = heading;
  }

  private deactivateCar(car: PoliceCar): void {
    car.active = false;
    car.mode = 'inactive';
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
    const spawn = pickLaneSpawn(this.graph, this.poseX, this.poseZ, 58, 105, this.random, this.collectAvoid());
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
    site.active = false;
    site.carA = -1;
    site.carB = -1;
    site.barrierA = -1;
    site.barrierB = -1;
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

  private activateOfficer(officer: PoliceOfficer, x: number, z: number): void {
    const y = this.world.getGroundHeight(x, z);
    officer.active = true;
    officer.health = OFFICER_HEALTH;
    officer.x = x;
    officer.y = y;
    officer.z = z;
    officer.yaw = this.random() * Math.PI * 2;
    officer.fireTimer = 0.9 + this.random() * 0.9;
    officer.deadTimer = 0;
    officer.target.health = OFFICER_HEALTH;
    officer.target.maxHealth = OFFICER_HEALTH;
    officer.target.alive = true;
    officer.target.center.set(x, y + 1.15, z);
    officer.group.visible = true;
    officer.group.position.set(x, y, z);
    officer.group.rotation.y = officer.yaw;
  }

  private deactivateOfficer(officer: PoliceOfficer): void {
    officer.active = false;
    officer.deadTimer = 0;
    officer.health = 0;
    officer.target.alive = false;
    officer.target.health = 0;
    officer.group.visible = false;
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
    if (info.killed) {
      officer.deadTimer = 1.2;
      officer.target.alive = false;
      officer.health = 0;
      const groundY = this.world.getGroundHeight(officer.x, officer.z);
      this.vfx.spawnSmoke({ x: officer.x, y: groundY + 0.6, z: officer.z }, { count: 3, size: 0.8, life: 1.2, brightness: 0.3 });
    }
  }

  // ------------------------------------------------------------ Beamte zu Fuss

  private updateOfficers(step: number): void {
    for (let i = 0; i < this.officers.length; i += 1) {
      const officer = this.officers[i]!;
      if (!officer.active) continue;
      if (officer.deadTimer > 0) {
        officer.deadTimer -= step;
        if (officer.deadTimer <= 0) this.deactivateOfficer(officer);
        continue;
      }
      const dx = this.poseX - officer.x;
      const dz = this.poseZ - officer.z;
      const dist = Math.hypot(dx, dz);

      if (this.poseOnFoot) {
        if (dist > 60) {
          this.deactivateOfficer(officer);
          continue;
        }
        if (dist > 0.001) {
          const targetYaw = Math.atan2(dx, dz);
          officer.yaw = wrapAngle(officer.yaw + wrapAngle(targetYaw - officer.yaw) * Math.min(1, step * 8));
        }
        if (dist > 5.2) {
          const speed = dist > 10 ? 5.4 : 4.5;
          const nx = officer.x + (dx / dist) * speed * step;
          const nz = officer.z + (dz / dist) * speed * step;
          const resolved = this.world.colliders.resolveCircle(nx, nz, 0.36, officer.y, 1.8);
          officer.x = resolved.x;
          officer.z = resolved.z;
        }
        const groundY = this.world.getGroundHeight(officer.x, officer.z);
        officer.y = groundY;
        officer.group.position.set(officer.x, officer.y, officer.z);
        officer.group.rotation.y = officer.yaw;
        officer.target.center.set(officer.x, officer.y + 1.15, officer.z);

        if (dist < 17) {
          officer.fireTimer -= step;
          if (officer.fireTimer <= 0) {
            officer.fireTimer = this.config.officerFireInterval * (0.8 + this.random() * 0.5);
            this.officerShoot(officer, dist);
          }
        }
      } else {
        // Spieler im Fahrzeug: Beamte bleiben kurz stehen und werden dann eingesammelt.
        officer.fireTimer = 0.6;
        const groundY = this.world.getGroundHeight(officer.x, officer.z);
        officer.y = groundY;
        officer.group.position.set(officer.x, officer.y, officer.z);
        officer.target.center.set(officer.x, officer.y + 1.15, officer.z);
      }
    }
  }

  private officerShoot(officer: PoliceOfficer, dist: number): void {
    const yaw = officer.yaw;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const mx = officer.x + sin * 0.45;
    const mz = officer.z + cos * 0.45;
    const my = officer.y + 1.35;
    const ty = this.poseY + 1.15;

    let hitChance = Math.max(0.2, Math.min(0.75, 1 - dist / 20));
    if (this.poseSpeed > 5) hitChance *= 0.6;
    if (this.config.simple) hitChance *= 0.75;
    const hit = this.random() < hitChance;
    const spread = hit ? 0 : 1.4;
    const tx = this.poseX + (this.random() - 0.5) * spread;
    const tz = this.poseZ + (this.random() - 0.5) * spread;

    this.officerOffset.set(tx - mx, ty - my, tz - mz);
    this.vfx.spawnMuzzleFlash({ x: mx, y: my, z: mz }, this.officerOffset, { size: 0.38 });
    this.vfx.spawnTracer({ x: mx, y: my, z: mz }, { x: tx, y: ty, z: tz });
    this.audio?.playGunshot('pistol');
    if (hit) {
      this.player.applyPlayerDamage(5 + this.random() * 4, 'police', { x: tx, y: ty, z: tz });
    }
  }

  // ------------------------------------------------------------ Verhaftung

  private updateBusted(step: number): void {
    if (this.wantedSystem.level < 1 || this.player.controller.dead) {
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
    if (near && slow) {
      this.bustedTimer += step;
      if (this.bustedTimer >= BUSTED_DURATION) this.triggerBusted();
    } else {
      this.bustedTimer = Math.max(0, this.bustedTimer - step * 1.5);
    }
  }

  private triggerBusted(): void {
    const level = this.wantedSystem.level;
    const fine = Math.max(100, level * 100);
    this.bustedTimer = 0;

    // Fahrzeug wiederherstellen, dann aussteigen.
    const active = this.vehicles.active;
    if (active) {
      const p = active.physics;
      if (p.destroyed) p.reset(p.x, p.z, p.heading);
      else p.health = p.spec.maxHealth;
      this.vehicles.exitVehicle();
    }

    // Geldstrafe und halbe Waffen-Reserve weg.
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
    this.bustedTimer = 0;
    this.hadThreats = false;
    this.neutralizedHandled = false;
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
      this.sirenVoice.setKind(proximity > 0.75 || this.wantedSystem.level >= 4 ? 'yelp' : 'wail');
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
    for (let i = 0; i < this.officers.length; i += 1) {
      this.officers[i]!.group.removeFromParent();
    }
    this.officers.length = 0;
    for (let i = 0; i < this.barriers.length; i += 1) {
      this.barriers[i]!.group.removeFromParent();
    }
    this.barriers.length = 0;
    this.roadblocks.length = 0;
    this.colliders.length = 0;
    this.avoidBuffer.length = 0;
    this.kit.dispose();
  }
}

