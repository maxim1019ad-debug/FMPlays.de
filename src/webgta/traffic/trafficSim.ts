import { mulberry32 } from '../gfx/noise';
import { profileForTrafficKind } from '../vehicle/vehicleClasses';
import { getSignalGroupColor, type Lane, type RoadGraph } from '../world/roadGraph';
import { bezierPos, bezierTangent, type LaneConnection, type LaneNavigator } from './laneNav';
import type { Pedestrian } from './pedestrianSim';
import {
  MAX_BROKEN_CARS,
  TOW_BROKEN_RANGE,
  activeConstructionSite,
  breakdownDuration,
  breakdownReward,
  BUS_STOP_DWELL_SEC,
  busStopPassengers,
  collisionCausesBreakdown,
  constructionAheadGap,
  constructionBlocksPoint,
  evadeDecision,
  findBusStopAhead,
  followingGap,
  isBusKind,
  rushHourInfo,
  rushSpawnLimit,
  shouldBreakdown,
  shouldPoliceRespond,
  type ConstructionSite,
  type RushHourInfo,
} from './trafficLife';
import {
  NOOP_TRAFFIC_SINK,
  TRAFFIC_CAR_KINDS,
  TRAFFIC_CAR_SPECS,
  TRAFFIC_CAR_WEIGHTS,
  type PlayerVehicleInfo,
  type TrafficCarKind,
  type TrafficCarSpec,
  type TrafficEventSink,
  type TrafficPlayerBridge,
  type TrafficPresetConfig,
} from './trafficTypes';

export type CarState = 'drive' | 'flee' | 'breakout' | 'wreck' | 'broken';

export interface NpcCar {
  active: boolean;
  slot: number;
  id: string;
  kind: TrafficCarKind;
  spec: TrafficCarSpec;
  colorIndex: number;
  health: number;
  maxHealth: number;
  // Pose & Bewegung
  x: number;
  z: number;
  heading: number;
  speed: number;
  vx: number;
  vz: number;
  // Spurnavigation
  lane: Lane | null;
  laneS: number;
  laneLen: number;
  nextConn: LaneConnection | null;
  conn: LaneConnection | null;
  connU: number;
  changeLane: Lane | null;
  changeT: number;
  // KI
  state: CarState;
  targetSpeed: number;
  speedFactor: number;
  aiTimer: number;
  fleeTimer: number;
  stuckTimer: number;
  honkTimer: number;
  honkCooldown: number;
  braking: boolean;
  indicator: -1 | 0 | 1;
  steer: number;
  wheelSpin: number;
  // Schaden / Ausbruch
  collisionCooldown: number;
  breakoutVx: number;
  breakoutVz: number;
  breakoutSpin: number;
  burnTimer: number;
  soot: number;
  explodeSerial: number;
  /** Radlader trägt das Auto (Schaufel): keine Spur/KI, Position kommt vom Träger. */
  carried?: boolean;
  /** Hebehöhe durch den Radlader (m) für die Darstellung. */
  liftY?: number;
  // Stadtleben (v7.6): Ausweichen, Panne, Bus-Stopp.
  /** Aktueller Seitenversatz zum Ausweichen (– = links, + = rechts, Meter). */
  dodge: number;
  /** Ziel-Seitenversatz aus der Ausweich-Entscheidung. */
  evadeTarget: number;
  /** Restzeit liegengeblieben (s). */
  brokenTimer: number;
  /** Fahrer steht neben dem Auto und schaut nach. */
  driverOut: boolean;
  /** Restzeit an der Bushaltestelle (s). */
  busDwell: number;
  /** Pause bis zur nächsten Haltestelle (s). */
  busCooldown: number;
  /** Zähler für Fahrgastwechsel. */
  busTrip: number;
}

const MAX_CARS_CAPACITY = 52;
const PLAYER_MASS = 1500;
const ACCEL = 4.2;
const BRAKE = 11;
const COMFORT_DECEL = 5.2;

/** Deterministischer Hash für gleichmäßige Entscheidungen (Spurwahl, Fahrstil). */
function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function pickKind(r: number): TrafficCarKind {
  let acc = 0;
  for (let i = 0; i < TRAFFIC_CAR_KINDS.length; i += 1) {
    acc += TRAFFIC_CAR_WEIGHTS[i]!;
    if (r <= acc) return TRAFFIC_CAR_KINDS[i]!;
  }
  return 'sedan';
}

/**
 * Reine Verkehrssimulation (ohne Three/DOM):
 * - NPC-Autos folgen den Spuren des Straßengraphs im Rechtsverkehr.
 * - Ampeln/Haltelinien, Abstand halten, Bremsen vor Spielerauto, Autos, Fußgängern und Spieler zu Fuß.
 * - Blockierte Kreuzungen werden nicht angefahren, Überholen/Spurwechsel nur einfach und stabil.
 * - Schaden, Ausbrechen, Brand/Explosion, Hupen, Flucht; Kollision mit dem Spielerauto (OBB).
 * - Spawn/Despawn außerhalb der Sichtweite, Budget pro Frame über gestaffelte KI-Ticks.
 */
export class CarSim {
  readonly cars: NpcCar[] = [];
  private readonly graph: RoadGraph;
  private readonly nav: LaneNavigator;
  private readonly sink: TrafficEventSink;
  private readonly rng: () => number;
  private readonly lanes: Lane[] = [];
  private readonly laneLens: number[] = [];
  private spawnTimer = 0;
  private nextId = 1;
  private activeCount = 0;
  private limit = MAX_CARS_CAPACITY;
  /** Straßennässe 0..1 (Regen): vorsichtigeres Fahren, längere Bremswege. */
  private wetness = 0;
  /** Uhrzeit-abhängige Stoßzeit (Stau). */
  private rush: RushHourInfo = rushHourInfo(12);
  /** Aktive Baustelle (wechselt alle paar Minuten). */
  private construction: ConstructionSite | null = null;
  private breakdownTimer = 8;
  private accidentCooldown = 0;
  /** Meldung an die Polizei bei Unfällen des Spielers. */
  onPlayerAccident: ((x: number, z: number, severe: boolean) => void) | null = null;

  // Scratch-Objekte (keine Allokation im Frame).
  private readonly ptA = { x: 0, z: 0 };
  private readonly ptB = { x: 0, z: 0 };
  private ovNx = 0;
  private ovNz = 0;
  private ovDepth = 0;

  constructor(graph: RoadGraph, nav: LaneNavigator, seed = 1337, sink: TrafficEventSink = NOOP_TRAFFIC_SINK) {
    this.graph = graph;
    this.nav = nav;
    this.sink = sink;
    this.rng = mulberry32(seed);
    for (const lane of nav.lanes) {
      this.lanes.push(lane);
      this.laneLens.push(nav.getLaneLength(lane));
    }
    for (let i = 0; i < MAX_CARS_CAPACITY; i += 1) {
      this.cars.push(this.createEmptyCar(i));
      this.cars[i]!.colorIndex = 0;
    }
  }

  private createEmptyCar(slot: number): NpcCar {
    return {
      active: false,
      slot,
      id: `npc-${slot}`,
      kind: 'sedan',
      spec: TRAFFIC_CAR_SPECS.sedan,
      colorIndex: 0,
      health: 100,
      maxHealth: 100,
      x: 0,
      z: 0,
      heading: 0,
      speed: 0,
      vx: 0,
      vz: 0,
      lane: null,
      laneS: 0,
      laneLen: 0,
      nextConn: null,
      conn: null,
      connU: 0,
      changeLane: null,
      changeT: 0,
      state: 'drive',
      targetSpeed: 0,
      speedFactor: 1,
      aiTimer: 0,
      fleeTimer: 0,
      stuckTimer: 0,
      honkTimer: 0,
      honkCooldown: 0,
      braking: false,
      indicator: 0,
      steer: 0,
      wheelSpin: 0,
      collisionCooldown: 0,
      breakoutVx: 0,
      breakoutVz: 0,
      breakoutSpin: 0,
      burnTimer: 0,
      soot: 0,
      explodeSerial: 0,
      carried: false,
      liftY: 0,
      dodge: 0,
      evadeTarget: 0,
      brokenTimer: 0,
      driverOut: false,
      busDwell: 0,
      busCooldown: 0,
      busTrip: 0,
    };
  }

  get activeCars(): number {
    return this.activeCount;
  }

  /** Nässe 0..1 aus dem Wetter (Regen lässt NPCs langsamer und sanfter fahren). */
  setWeatherWetness(wetness: number): void {
    this.wetness = Number.isFinite(wetness) ? Math.min(1, Math.max(0, wetness)) : 0;
  }

  /** Uhrzeit für Stoßzeiten (Stau) setzen. */
  setTimeOfDay(hours: number): void {
    const next = rushHourInfo(hours);
    this.rush = next;
  }

  get rushInfo(): RushHourInfo {
    return this.rush;
  }

  get activeConstruction(): ConstructionSite | null {
    return this.construction;
  }

  // ------------------------------------------------------------------ Pannen / Abschleppen

  /** Macht ein Auto liegengeblieben (Panne): ausrollen, Fahrer steigt aus. */
  private startBroken(car: NpcCar, durationSec: number): void {
    if (!car.active || car.state === 'wreck' || car.state === 'broken') return;
    car.state = 'broken';
    car.brokenTimer = Math.max(4, durationSec);
    car.driverOut = true;
    car.conn = null;
    car.nextConn = null;
    car.changeLane = null;
    car.dodge = 0;
    car.evadeTarget = 0;
    car.busDwell = 0;
    car.braking = true;
  }

  /** Selten bleibt ein Auto in Sichtnähe liegen; andere fahren vorbei. */
  private maybeBreakdown(timeSeconds: number, focusX: number, focusZ: number): void {
    if (!shouldBreakdown(this.rng(), this.rush.rush)) return;
    let brokenCount = 0;
    for (const car of this.cars) {
      if (car.active && car.state === 'broken') brokenCount += 1;
    }
    if (brokenCount >= MAX_BROKEN_CARS) return;
    // Kandidat in der Nähe des Fokus (sichtbar), kein Bus, kein Wrack.
    let candidate: NpcCar | null = null;
    let seen = 0;
    for (const car of this.cars) {
      if (!car.active || car.state !== 'drive' || car.carried === true) continue;
      if (isBusKind(car.kind) || car.kind === 'truck' || car.kind === 'coach') continue;
      if (car.conn !== null) continue;
      const dx = car.x - focusX;
      const dz = car.z - focusZ;
      if (dx * dx + dz * dz > 110 * 110) continue;
      if (car.speed < 2) continue;
      if (this.construction && constructionBlocksPoint(this.construction, car.x, car.z, 4)) continue;
      seen += 1;
      if (this.rng() * seen < 1) candidate = car;
    }
    if (candidate) {
      const r = this.rng();
      this.startBroken(candidate, breakdownDuration(r));
      if (candidate.honkCooldown <= 0) {
        candidate.honkCooldown = 2;
        candidate.honkTimer = 0.45;
        this.sink.carHonk(candidate.x, candidate.z);
      }
    }
    void timeSeconds;
  }

  /** Gibt es in der Nähe ein liegengebliebenes Auto zum Abschleppen? */
  hasBrokenCarNear(x: number, z: number, range = TOW_BROKEN_RANGE): boolean {
    return this.findBrokenNear(x, z, range) !== null;
  }

  private findBrokenNear(x: number, z: number, range: number): NpcCar | null {
    let best: NpcCar | null = null;
    let bestSq = range * range;
    for (const car of this.cars) {
      if (!car.active || car.state !== 'broken') continue;
      const dSq = (car.x - x) ** 2 + (car.z - z) ** 2;
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = car;
      }
    }
    return best;
  }

  /** Liegengebliebenes Auto in Reichweite abschleppen (für Geld). */
  towBrokenVehicleNear(
    x: number,
    z: number,
    range = TOW_BROKEN_RANGE,
  ): { id: string; kind: TrafficCarKind; label: string; x: number; z: number; reward: number } | null {
    const car = this.findBrokenNear(x, z, range);
    if (!car) return null;
    const info = {
      id: car.id,
      kind: car.kind,
      label: car.spec.label,
      x: car.x,
      z: car.z,
      reward: breakdownReward(car.spec.mass),
    };
    this.despawn(car);
    return info;
  }

  /** Debug/Test: ein bestimmtes Auto sofort liegenbleiben lassen. */
  forceBreakdown(car: NpcCar, durationSec = 30): void {
    this.startBroken(car, durationSec);
  }

  /** Setzt die maximale Anzahl aktiver Autos (Preset). Zuviele werden von hinten entladen. */
  setLimit(limit: number, focusX: number, focusZ: number): void {
    this.limit = Math.max(0, Math.min(MAX_CARS_CAPACITY, limit));
    if (this.activeCount <= this.limit) return;
    // Entfernteste zuerst deaktivieren.
    while (this.activeCount > this.limit) {
      let worst = -1;
      let worstD = -1;
      for (const car of this.cars) {
        if (!car.active) continue;
        const d = (car.x - focusX) ** 2 + (car.z - focusZ) ** 2;
        if (d > worstD) {
          worstD = d;
          worst = car.slot;
        }
      }
      if (worst < 0) break;
      this.despawn(this.cars[worst]!);
    }
  }

  private despawn(car: NpcCar): void {
    if (!car.active) return;
    car.active = false;
    car.carried = false;
    car.liftY = 0;
    car.driverOut = false;
    car.dodge = 0;
    car.evadeTarget = 0;
    car.busDwell = 0;
    car.lane = null;
    car.conn = null;
    car.nextConn = null;
    car.changeLane = null;
    this.activeCount -= 1;
  }

  // ------------------------------------------------------------------ Spawn

  private trySpawn(focusX: number, focusZ: number, cfg: TrafficPresetConfig): boolean {
    const maxR = cfg.carSpawnMax;
    const minR = cfg.carSpawnMin;
    const maxRSq = maxR * maxR;
    const minRSq = minR * minR;
    for (let attempt = 0; attempt < 26; attempt += 1) {
      const laneIdx = Math.floor(this.rng() * this.lanes.length);
      const lane = this.lanes[laneIdx]!;
      const len = this.laneLens[laneIdx]!;
      if (len < 14) continue;
      const s = 4 + this.rng() * (len - 10);
      const x = lane.waypoints[0]!.x + lane.dir.x * s;
      const z = lane.waypoints[0]!.z + lane.dir.z * s;
      if (this.construction && constructionBlocksPoint(this.construction, x, z, 3)) continue;
      const dx = x - focusX;
      const dz = z - focusZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < minRSq || dSq > maxRSq) continue;
      // Nicht auf einem bereits belegten Spurabschnitt spawnen.
      let occupied = false;
      for (const other of this.cars) {
        if (!other.active) continue;
        const ddx = other.x - x;
        const ddz = other.z - z;
        if (ddx * ddx + ddz * ddz < 100) {
          occupied = true;
          break;
        }
      }
      if (occupied) continue;
      const slot = this.findFreeSlot();
      if (slot < 0) return false;
      this.spawnCar(slot, lane, laneIdx, s);
      return true;
    }
    return false;
  }

  private findFreeSlot(): number {
    for (const car of this.cars) {
      if (!car.active) return car.slot;
    }
    return -1;
  }

  private spawnCar(slot: number, lane: Lane, laneIdx: number, s: number): void {
    const car = this.cars[slot]!;
    const kind = pickKind(this.rng());
    const spec = TRAFFIC_CAR_SPECS[kind];
    const colorIndex = Math.floor(this.rng() * spec.colors.length);
    car.active = true;
    car.id = `npc-${this.nextId++}`;
    car.kind = kind;
    car.spec = spec;
    car.colorIndex = colorIndex;
    car.health = spec.maxHealth;
    car.maxHealth = spec.maxHealth;
    car.lane = lane;
    car.laneS = s;
    car.laneLen = this.laneLens[laneIdx]!;
    car.nextConn = null;
    car.conn = null;
    car.connU = 0;
    car.changeLane = null;
    car.changeT = 0;
    car.state = 'drive';
    car.speedFactor = 0.84 + this.rng() * 0.2;
    car.heading = Math.atan2(lane.dir.x, lane.dir.z);
    this.nav.lanePoint(lane, s, 0, this.ptA);
    car.x = this.ptA.x;
    car.z = this.ptA.z;
    car.speed = Math.min(lane.speedLimit * 0.7, 9);
    car.vx = lane.dir.x * car.speed;
    car.vz = lane.dir.z * car.speed;
    car.targetSpeed = car.speed;
    car.aiTimer = this.rng() * 0.12;
    car.fleeTimer = 0;
    car.stuckTimer = 0;
    car.honkTimer = 0;
    car.honkCooldown = 0;
    car.braking = false;
    car.indicator = 0;
    car.steer = 0;
    car.wheelSpin = 0;
    car.collisionCooldown = 0;
    car.breakoutVx = 0;
    car.breakoutVz = 0;
    car.breakoutSpin = 0;
    car.burnTimer = 0;
    car.soot = 0;
    car.carried = false;
    car.liftY = 0;
    car.dodge = 0;
    car.evadeTarget = 0;
    car.brokenTimer = 0;
    car.driverOut = false;
    car.busDwell = 0;
    car.busCooldown = this.rng() * 6;
    car.busTrip += 1;
    this.activeCount += 1;
  }

  // ------------------------------------------------------------------ Frame-Update

  update(
    dt: number,
    timeSeconds: number,
    focusX: number,
    focusZ: number,
    cfg: TrafficPresetConfig,
    player: PlayerVehicleInfo | null,
    playerPos: { x: number; z: number } | null,
    peds: readonly Pedestrian[],
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.0001, dt));
    const despawnSq = cfg.carDespawn * cfg.carDespawn;
    // Wechselnde Baustelle (rein zeitgesteuert) und seltene Pannen.
    this.construction = activeConstructionSite(timeSeconds);
    if (this.accidentCooldown > 0) this.accidentCooldown -= safeDt;
    this.breakdownTimer -= safeDt;
    if (this.breakdownTimer <= 0) {
      this.breakdownTimer = 13;
      this.maybeBreakdown(timeSeconds, focusX, focusZ);
    }

    for (const car of this.cars) {
      if (!car.active) continue;
      if (car.carried === true) continue;
      if (car.collisionCooldown > 0) car.collisionCooldown -= safeDt;
      if (car.honkCooldown > 0) car.honkCooldown -= safeDt;
      if (car.honkTimer > 0) car.honkTimer -= safeDt;
      if (car.busDwell > 0) {
        car.busDwell -= safeDt;
        car.targetSpeed = 0;
        car.braking = Math.sin(timeSeconds * 9 + car.slot) > 0;
        if (car.busDwell <= 0) {
          car.busDwell = 0;
          car.busCooldown = 20;
          car.braking = false;
        }
      } else if (car.busCooldown > 0) {
        car.busCooldown -= safeDt;
      }

      if (car.state === 'wreck') {
        car.speed = 0;
        car.braking = false;
        car.burnTimer -= safeDt;
        if (car.burnTimer <= 0) {
          this.despawn(car);
          continue;
        }
      } else if (car.state === 'broken') {
        // Liegengeblieben: ausrollen, Warnblinker, Fahrer steigt aus und wartet.
        car.brokenTimer -= safeDt;
        car.targetSpeed = 0;
        car.speed = Math.max(0, car.speed - 12 * safeDt);
        car.braking = Math.sin(timeSeconds * 8 + car.slot) > 0;
        car.vx = 0;
        car.vz = 0;
        if (car.brokenTimer <= 0) {
          car.state = 'drive';
          car.driverOut = false;
          car.braking = false;
          car.stuckTimer = 0;
        }
      } else {
        car.aiTimer -= safeDt;
        if (car.aiTimer <= 0) {
          // Gestaffelte KI: verschiedene Autos denken in verschiedenen Frames.
          car.aiTimer = 0.085 + (car.slot % 7) * 0.011;
          this.think(car, timeSeconds, player, playerPos, peds);
          // think() kann das Auto bei fehlender Folgespur entladen haben.
          if (!car.active) continue;
        }
        if (car.state === 'breakout') {
          this.moveBreakout(car, safeDt);
        } else {
          this.moveDrive(car, safeDt);
        }
      }

      const dx = car.x - focusX;
      const dz = car.z - focusZ;
      if (dx * dx + dz * dz > despawnSq) {
        this.despawn(car);
      }
    }

    // Kollision NPC ↔ Spielerauto (vor dem Spawn, damit neue Autos frei sind).
    if (player && !player.destroyed) {
      this.updatePlayerCollisions(player);
    }

    // Nachschub: langsam und außerhalb der Sichtweite. In der Stoßzeit etwas mehr Autos.
    this.spawnTimer -= safeDt;
    const effectiveLimit = rushSpawnLimit(this.limit, this.rush);
    if (this.activeCount < effectiveLimit && this.spawnTimer <= 0) {
      this.spawnTimer = this.rush.rush ? 0.12 : 0.16;
      this.trySpawn(focusX, focusZ, cfg);
    }
  }

  // ------------------------------------------------------------------ KI

  private think(
    car: NpcCar,
    timeSeconds: number,
    player: PlayerVehicleInfo | null,
    playerPos: { x: number; z: number } | null,
    peds: readonly Pedestrian[],
  ): void {
    if (car.state === 'breakout') return;
    if (car.changeLane === null && car.conn === null && car.nextConn === null) {
      const remaining = car.laneLen - car.laneS;
      if (remaining < 32 && car.lane) {
        car.nextConn = this.pickConnection(car, car.lane);
        if (car.nextConn === null && remaining < 1) {
          // Keine Folgespur (sollte nicht vorkommen): Auto sauber entladen.
          this.despawn(car);
          return;
        }
      }
    }

    let target = car.lane ? car.lane.speedLimit * car.speedFactor : 12;
    // Regen: langsamer und mit mehr Abstand (angepasstes Klassenprofil).
    if (this.wetness > 0) target *= 1 - 0.18 * this.wetness;
    // Stoßzeit: zäher fließender Verkehr.
    target *= this.rush.speedMul;
    if (car.state === 'flee') {
      car.fleeTimer -= 0.1;
      target *= 1.25;
      if (car.fleeTimer <= 0) car.state = 'drive';
    }

    const lane = car.lane;

    // 0) Bushaltestelle: halten, Fahrgäste aus-/einsteigen, dann weiter.
    if (car.busDwell > 0) {
      target = 0;
    } else if (isBusKind(car.kind) && car.conn === null && car.state === 'drive' && car.busCooldown <= 0 && lane) {
      const bfx = Math.sin(car.heading);
      const bfz = Math.cos(car.heading);
      const found = findBusStopAhead(car.x, car.z, bfx, bfz, -bfz, bfx, 20);
      if (found) {
        const stopGap = found.forward - car.spec.length * 0.5 - 0.6;
        target = Math.min(target, this.speedFromGap(stopGap));
        if (found.forward <= car.spec.length * 0.5 + 1.8 && car.speed < 2.2) {
          car.busDwell = BUS_STOP_DWELL_SEC;
          car.busCooldown = 20;
          car.busTrip += 1;
          car.braking = true;
          const swap = busStopPassengers(found.index, car.busTrip);
          this.sink.busStop?.(car.id, found.stop.id, found.stop.x, found.stop.z, swap.alighted, swap.boarded);
          target = 0;
        }
      }
    }

    // 1) Kurven-Tempo und aktive Verbindung.
    if (car.conn) {
      const curveSpeed = car.conn.turnCos > 0.9 ? target : Math.min(target, 7.5 + car.conn.turnCos * 1.5);
      target = Math.min(target, curveSpeed);
    } else if (car.nextConn && car.nextConn.turnCos <= 0.9) {
      const curveSpeed = Math.min(target, 7.5 + car.nextConn.turnCos * 1.5);
      const distToEnd = car.laneLen - car.laneS;
      if (distToEnd < 28) {
        const allowed = Math.sqrt(curveSpeed * curveSpeed + 2 * COMFORT_DECEL * Math.max(0, distToEnd - 2));
        target = Math.min(target, allowed);
      }
    }

    // 1b) Baustelle: gesperrte Spur umfahren (Spurwechsel), sonst davor warten.
    if (this.construction && lane && car.conn === null && car.state !== 'flee' && car.busDwell <= 0) {
      const cfx = Math.sin(car.heading);
      const cfz = Math.cos(car.heading);
      const cGap = constructionAheadGap(this.construction, car.x, car.z, cfx, cfz, car.spec.length * 0.5, 38);
      if (cGap < Infinity) {
        target = Math.min(target, this.speedFromGap(cGap));
        if (car.changeLane === null && cGap < 30) this.tryStartLaneChange(car, lane);
      }
    }

    // 2) Ampel & Haltelinie.
    if (lane && car.conn === null && lane.signalized && car.laneLen - car.laneS > 0.1) {
      const node = this.graph.nodeById.get(lane.stopNodeId);
      if (node) {
        const color = getSignalGroupColor(node, lane.signalGroup, timeSeconds);
        const stopS = car.laneLen - car.spec.length * 0.5 - 0.55;
        const stopGap = stopS - car.laneS;
        if (stopGap > -0.6 && car.state !== 'flee') {
          const canStopWithoutBraking = stopGap > (car.speed * car.speed) / (2 * 6) + 2;
          if (color === 'red' || (color === 'yellow' && canStopWithoutBraking)) {
            target = Math.min(target, this.speedFromGap(stopGap));
          }
        }
      }
    }

    // 3) Blockierte Kreuzung nicht anfahren.
    if (lane && car.conn === null && car.nextConn && car.laneLen - car.laneS < 24) {
      const stopS = car.laneLen - car.spec.length * 0.5 - 0.55;
      const stopGap = stopS - car.laneS;
      if (stopGap > -0.6 && this.isIntersectionExitBlocked(car, car.nextConn)) {
        target = Math.min(target, this.speedFromGap(stopGap));
      }
    }

    // 4) Hindernisse voraus: andere Autos, Spielerauto, Spieler zu Fuß, Fußgänger.
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const rx = -fz;
    const rz = fx;
    let bestGap = Infinity;
    let bestOtherSpeed = 0;
    let blockedByPlayer = false;

    for (const other of this.cars) {
      if (!other.active || other === car) continue;
      const dx = other.x - car.x;
      const dz = other.z - car.z;
      if (dx * dx + dz * dz > 900) continue;
      const forward = dx * fx + dz * fz;
      if (forward < 0.5 || forward > 30) continue;
      const lateral = Math.abs(dx * rx + dz * rz);
      const oSin = Math.sin(other.heading);
      const oCos = Math.cos(other.heading);
      const dotFwd = oCos * fz + oSin * fx;
      const align = Math.abs(dotFwd); // |cos(Winkelunterschied)|
      const cross = Math.abs(oSin * fz - oCos * fx);
      // Zielspur beider Autos: Fahrzeuge, die in dieselbe Spur einfädeln, bilden
      // einen Folge-Strom (Abstand halten) und keinen Querkonflikt.
      const carTarget = car.conn ? car.conn.next : car.nextConn ? car.nextConn.next : car.lane;
      const otherTarget = other.conn ? other.conn.next : other.nextConn ? other.nextConn.next : other.lane;
      const sameStream = carTarget !== null && carTarget === otherTarget;
      let otherHalfFwd: number;
      let otherHalfLat: number;
      // Konflikt in der Kreuzung: Querverkehr oder ein Fahrzeug in der Verbindungskurve
      // mit abweichender Richtung (und anderer Zielspur). Dort gilt feste Vorfahrt nach
      // Slot (höherer Slot zuerst) und ein schmales Hindernis – kein Deadlock.
      const inIntersection = other.conn !== null || car.conn !== null;
      // Gleicher Zielstrom, aber noch auf verschiedenen Spuren = Einfädeln (Slot-Regel);
      // auf derselben Spur = normaler Folgeverkehr mit Abstand.
      const crossingConflict = sameStream
        ? inIntersection && other.lane !== car.lane
        : inIntersection
          ? align < 0.999
          : align < 0.8;
      if (crossingConflict) {
        if (other.slot < car.slot) continue;
        if (forward < 0.8) continue;
        // Autos, die noch an ihrer eigenen Haltelinie warten, stehen nicht im Weg.
        const waitingAtLine =
          other.conn === null &&
          other.lane !== null &&
          other.speed < 2 &&
          other.laneS + other.spec.length * 0.5 < other.laneLen + 0.2;
        if (waitingAtLine) continue;
        otherHalfFwd = other.spec.length * 0.3;
        otherHalfLat = other.spec.width * 0.5 + 0.35;
      } else {
        otherHalfFwd = other.spec.length * 0.5 * align + other.spec.width * 0.5 * cross;
        otherHalfLat = other.spec.width * 0.5 * align + other.spec.length * 0.5 * cross;
      }
      if (lateral > car.spec.width * 0.5 + otherHalfLat + 0.5) continue;
      const gap = forward - car.spec.length * 0.5 - otherHalfFwd;
      if (gap < bestGap) {
        bestGap = gap;
        bestOtherSpeed = other.state === 'wreck' ? 0 : other.speed * Math.max(0, dotFwd);
      }
    }

    if (player) {
      const dx = player.x - car.x;
      const dz = player.z - car.z;
      if (dx * dx + dz * dz < 900) {
        const forward = dx * fx + dz * fz;
        if (forward > -1 && forward < 30) {
          const lateral = Math.abs(dx * rx + dz * rz);
          const pSin = Math.sin(player.heading);
          const pCos = Math.cos(player.heading);
          const align = Math.abs(pCos * fz + pSin * fx);
          const cross = Math.abs(pSin * fz - pCos * fx);
          const otherHalfFwd = player.halfLength * align + player.halfWidth * cross;
          const otherHalfLat = player.halfWidth * align + player.halfLength * cross;
          if (lateral <= car.spec.width * 0.5 + otherHalfLat + 0.5) {
            const gap = forward - car.spec.length * 0.5 - otherHalfFwd;
            if (gap < bestGap) {
              bestGap = gap;
              bestOtherSpeed = Math.max(0, player.vx * fx + player.vz * fz);
              blockedByPlayer = true;
            }
          }
        }
      }
    } else if (playerPos) {
      const dx = playerPos.x - car.x;
      const dz = playerPos.z - car.z;
      if (dx * dx + dz * dz < 400) {
        const forward = dx * fx + dz * fz;
        const lateral = Math.abs(dx * rx + dz * rz);
        if (forward > -0.5 && forward < 20 && lateral < car.spec.width * 0.5 + 0.5) {
          const gap = forward - car.spec.length * 0.5 - 0.4;
          if (gap < bestGap) {
            bestGap = gap;
            bestOtherSpeed = 0;
            blockedByPlayer = true;
          }
        }
      }
    }

    for (let i = 0; i < peds.length; i += 1) {
      const ped = peds[i]!;
      if (!ped.active) continue;
      const dx = ped.x - car.x;
      const dz = ped.z - car.z;
      if (dx * dx + dz * dz > 484) continue;
      const forward = dx * fx + dz * fz;
      if (forward < -0.5 || forward > 22) continue;
      const lateral = Math.abs(dx * rx + dz * rz);
      if (lateral > car.spec.width * 0.5 + 0.55) continue;
      const gap = forward - car.spec.length * 0.5 - 0.45;
      if (gap < bestGap) {
        bestGap = gap;
        bestOtherSpeed = 0;
      }
    }

    if (bestGap < Infinity) {
      const limit = this.speedFromGap(bestGap) + bestOtherSpeed * 0.85;
      if (limit < target) target = limit;
    }

    // 4b) Ausweichen vor schnellen Fahrzeugen (Spieler oder schnelle NPCs).
    const evade = this.planEvade(car, player, fx, fz, rx, rz);
    car.evadeTarget = evade.dodge;
    if (evade.brake) target = Math.min(target, Math.max(1.5, target * 0.45));
    else if (evade.dodge !== 0) target = Math.min(target, Math.max(3, target * 0.78));
    target = Math.max(0, target);

    // 5) Hupen, wenn der Spieler im Weg steht; Flucht bei Blockade durch Spieler.
    if (blockedByPlayer && bestGap < 9 && car.speed < 3 && car.honkCooldown <= 0) {
      car.honkCooldown = 2.4 + this.rng() * 1.6;
      car.honkTimer = 0.5;
      this.sink.carHonk(car.x, car.z);
      if (car.state === 'drive' && bestGap < 5 && this.rng() < 0.55) {
        car.state = 'flee';
        car.fleeTimer = 3 + this.rng() * 2;
      }
    }

    // 6) Stau-Erkennung: nicht ewig stehen bleiben.
    if (car.speed < 0.4) {
      car.stuckTimer += 0.1;
      if (car.stuckTimer > 12 && car.honkCooldown <= 0) {
        car.honkCooldown = 5;
        this.sink.carHonk(car.x, car.z);
      }
    } else {
      car.stuckTimer = 0;
    }

    // 7) Einfacher, stabiler Spurwechsel / Überholen (nur geradeaus, nicht in der Kreuzung).
    if (
      car.state === 'drive' &&
      car.changeLane === null &&
      car.conn === null &&
      lane &&
      car.laneLen - car.laneS > 34 &&
      (bestGap < 15 || (bestOtherSpeed < 0.6 && bestGap < 28)) &&
      bestGap > 0 &&
      (bestOtherSpeed < 4 || car.speed < 3)
    ) {
      this.tryStartLaneChange(car, lane);
    }

    car.targetSpeed = target;
    car.braking = target < car.speed - 0.4;
  }

  private speedFromGap(gap: number): number {
    const minGap = followingGap(this.rush.rush);
    if (gap <= minGap * 0.5) return 0;
    return Math.sqrt(2 * COMFORT_DECEL * Math.max(0, gap - minGap));
  }

  /** Ausweich-Plan gegen Spielerauto und schnelle NPC-Autos in der Nähe. */
  private planEvade(
    car: NpcCar,
    player: PlayerVehicleInfo | null,
    fx: number,
    fz: number,
    rx: number,
    rz: number,
  ): { dodge: number; brake: boolean } {
    let dodge = 0;
    let urgency = 0;
    let brake = false;
    const consider = (ox: number, oz: number, ovx: number, ovz: number): void => {
      const dx = ox - car.x;
      const dz = oz - car.z;
      const forward = dx * fx + dz * fz;
      if (forward <= 0 || forward > 28) return;
      const lateral = dx * rx + dz * rz;
      if (Math.abs(lateral) > 3.6) return;
      const otherSpeed = Math.hypot(ovx, ovz);
      // Annäherungstempo entlang meiner Fahrtrichtung (positiv = kommt auf mich zu).
      const closing = car.speed - (ovx * fx + ovz * fz);
      const plan = evadeDecision({ forward, lateral, closingSpeed: closing, otherSpeed });
      if (plan.urgency > urgency) {
        urgency = plan.urgency;
        dodge = plan.dodge;
      }
      if (plan.brake) brake = true;
    };
    if (player && !player.destroyed) {
      consider(player.x, player.z, player.vx, player.vz);
    }
    for (const other of this.cars) {
      if (!other.active || other === car || other.state === 'wreck' || other.carried === true) continue;
      if (other.speed < 9) continue;
      const dx = other.x - car.x;
      const dz = other.z - car.z;
      if (dx * dx + dz * dz > 800) continue;
      consider(other.x, other.z, other.vx, other.vz);
    }
    return { dodge, brake };
  }

  private isIntersectionExitBlocked(car: NpcCar, conn: LaneConnection): boolean {
    const targetLane = conn.next;
    const minGap = car.spec.length + 3.2;
    for (const other of this.cars) {
      if (!other.active || other === car) continue;
      if (other.lane === targetLane && other.laneS < minGap) return true;
      if (other.conn && other.conn.next === targetLane && other.connU > 0.55) return true;
    }
    return false;
  }

  private pickConnection(car: NpcCar, lane: Lane): LaneConnection | null {
    const conns = this.nav.getConnections(lane);
    if (conns.length === 0) return null;
    if (conns.length === 1) return conns[0]!;
    // Geradeaus bevorzugen (Rang 0 von getOutgoingLanes), gelegentlich abbiegen.
    const r = hash01(car.slot + 1, this.nextId + car.laneS);
    const roll = (r + this.rng() * 0.25) % 1;
    if (roll < 0.66) return conns[0]!;
    if (roll < 0.87 && conns.length > 1) return conns[1]!;
    if (roll < 0.95 && conns.length > 2) return conns[2]!;
    return conns[Math.min(conns.length - 1, 3)]!;
  }

  private tryStartLaneChange(car: NpcCar, lane: Lane): void {
    const edge = this.graph.edgeById.get(lane.edgeId);
    if (!edge || edge.lanesPerDirection < 2) return;
    const group = edge.lanesForward.includes(lane) ? edge.lanesForward : edge.lanesBackward;
    const index = group.indexOf(lane);
    if (index < 0) return;
    // Links überholen (im Rechtsverkehr), sonst nach rechts zurück.
    const preferLeft = index > 0;
    const order = preferLeft ? [-1, 1] : [1, -1];
    for (const delta of order) {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= group.length) continue;
      const target = group[targetIndex]!;
      let free = true;
      for (const other of this.cars) {
        if (!other.active || other === car) continue;
        if (other.lane !== target) continue;
        if (Math.abs(other.laneS - car.laneS) < 15) {
          free = false;
          break;
        }
      }
      if (!free) continue;
      car.changeLane = target;
      car.changeT = 0;
      car.indicator = delta < 0 ? -1 : 1;
      return;
    }
  }

  // ------------------------------------------------------------------ Bewegung

  private moveDrive(car: NpcCar, dt: number): void {
    // Fahrwerte aus dem Klassenprofil (gleiche Profile wie Spielerfahrzeuge) + Nässe.
    const profile = profileForTrafficKind(car.kind);
    const wetMul = 1 - 0.22 * this.wetness;
    const massFactor = Math.min(1.15, Math.max(0.6, 1400 / Math.max(700, profile.mass)));
    const accel = ACCEL * profile.powerMul * massFactor * wetMul;
    const brake = BRAKE * (0.8 + 0.2 * profile.brakeMul) * wetMul;
    // Geschwindigkeit an Zielgeschwindigkeit annähern.
    if (car.speed < car.targetSpeed) {
      car.speed = Math.min(car.targetSpeed, car.speed + accel * dt);
    } else {
      car.speed = Math.max(car.targetSpeed, car.speed - brake * dt);
    }
    if (car.speed < 0.01) car.speed = 0;

    // Spurwechsel-Animation (nur seitlich, gleiche Spur-Geometrie).
    if (car.changeLane && car.lane) {
      car.changeT += dt / 1.6;
      if (car.changeT >= 1) {
        car.lane = car.changeLane;
        car.changeLane = null;
        car.changeT = 0;
        car.laneLen = this.nav.getLaneLength(car.lane);
        car.indicator = 0;
      }
    }

    if (car.conn) {
      // Verbindungskurve durch die Kreuzung.
      car.connU += (car.speed * dt) / car.conn.length;
      if (car.connU >= 1) {
        const next = car.conn.next;
        car.lane = next;
        car.laneS = Math.max(0, (car.connU - 1) * car.conn.length);
        car.laneLen = this.nav.getLaneLength(next);
        car.conn = null;
        car.connU = 0;
        car.nextConn = null;
        car.changeLane = null;
        car.changeT = 0;
        car.indicator = 0;
      } else {
        const c = car.conn;
        bezierPos(c, car.connU, this.ptA);
        bezierTangent(c, car.connU, this.ptB);
        car.x = this.ptA.x;
        car.z = this.ptA.z;
        const targetHeading = Math.atan2(this.ptB.x, this.ptB.z);
        car.heading = lerpAngle(car.heading, targetHeading, 1 - Math.exp(-dt * 9));
      }
    } else if (car.lane) {
      car.laneS += car.speed * dt;
      if (car.laneS >= car.laneLen) {
        if (car.nextConn) {
          car.conn = car.nextConn;
          car.connU = 0;
          car.laneS = car.laneLen;
          car.indicator = car.conn.turnSign;
          // Startpunkt der Kurve direkt setzen.
          car.x = car.conn.p0x;
          car.z = car.conn.p0z;
        } else {
          car.nextConn = this.pickConnection(car, car.lane);
          if (car.nextConn) {
            car.conn = car.nextConn;
            car.connU = 0;
            car.laneS = car.laneLen;
            car.indicator = car.conn.turnSign;
            car.x = car.conn.p0x;
            car.z = car.conn.p0z;
          } else {
            this.despawn(car);
            return;
          }
        }
      } else {
        let extraLat = 0;
        if (car.changeLane) {
          const t = car.changeT;
          const smooth = t * t * (3 - 2 * t);
          extraLat = (car.changeLane.lateralOffset - car.lane.lateralOffset) * smooth;
        }
        // Ausweichen: seitlicher Versatz gleitet weich zum Ziel und wieder zurück.
        car.dodge += (car.evadeTarget - car.dodge) * Math.min(1, dt * 4.5);
        if (Math.abs(car.dodge) < 0.01 && car.evadeTarget === 0) car.dodge = 0;
        extraLat += car.dodge * 1.35;
        this.nav.lanePoint(car.lane, car.laneS, extraLat, this.ptA);
        car.x = this.ptA.x;
        car.z = this.ptA.z;
        const targetHeading = Math.atan2(car.lane.dir.x, car.lane.dir.z);
        car.heading = lerpAngle(car.heading, targetHeading, 1 - Math.exp(-dt * 8));
        const lateralChange = car.changeLane ? (car.changeLane.lateralOffset - car.lane.lateralOffset) : 0;
        car.steer = (lateralChange !== 0 ? Math.sign(lateralChange) * 0.12 : 0) + car.indicator * 0.05;
      }
    }

    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    car.vx = fx * car.speed;
    car.vz = fz * car.speed;
    car.wheelSpin += (car.speed / 0.34) * dt;
  }

  private moveBreakout(car: NpcCar, dt: number): void {
    car.x += car.breakoutVx * dt;
    car.z += car.breakoutVz * dt;
    car.heading += car.breakoutSpin * dt;
    const damp = Math.exp(-2.1 * dt);
    car.breakoutVx *= damp;
    car.breakoutVz *= damp;
    car.breakoutSpin *= Math.exp(-1.1 * dt);
    car.speed = Math.hypot(car.breakoutVx, car.breakoutVz);
    car.vx = car.breakoutVx;
    car.vz = car.breakoutVz;
    car.wheelSpin += (car.speed / 0.34) * dt;
    car.fleeTimer -= dt;
    if (car.fleeTimer <= 0 || car.speed < 0.9) {
      this.rejoinLane(car);
    }
  }

  /** Nach einem Ausbruch wieder auf die nächste passende Spur setzen. */
  private rejoinLane(car: NpcCar): void {
    let bestLane: Lane | null = null;
    let bestS = 0;
    let bestScore = Infinity;
    for (let i = 0; i < this.lanes.length; i += 1) {
      const lane = this.lanes[i]!;
      const len = this.laneLens[i]!;
      const start = lane.waypoints[0]!;
      const dx = car.x - start.x;
      const dz = car.z - start.z;
      let s = dx * lane.dir.x + dz * lane.dir.z;
      if (s < 1 || s > len - 1) continue;
      const px = start.x + lane.dir.x * s;
      const pz = start.z + lane.dir.z * s;
      const lateral = Math.hypot(car.x - px, car.z - pz);
      if (lateral > 14) continue;
      const align = lane.dir.x * Math.sin(car.heading) + lane.dir.z * Math.cos(car.heading);
      const score = lateral - align * 1.5;
      if (score < bestScore) {
        bestScore = score;
        bestLane = lane;
        bestS = s;
      }
    }
    car.conn = null;
    car.nextConn = null;
    car.changeLane = null;
    car.changeT = 0;
    car.indicator = 0;
    car.breakoutVx = 0;
    car.breakoutVz = 0;
    car.breakoutSpin = 0;
    car.state = 'drive';
    car.stuckTimer = 0;
    if (bestLane) {
      car.lane = bestLane;
      car.laneS = bestS;
      car.laneLen = this.nav.getLaneLength(bestLane);
      car.heading = Math.atan2(bestLane.dir.x, bestLane.dir.z);
      car.speed = Math.min(car.speed, 2.5);
    } else {
      this.despawn(car);
    }
  }

  // ------------------------------------------------------------------ Kollision mit Spielerauto

  private updatePlayerCollisions(player: PlayerVehicleInfo): void {
    const pSin = Math.sin(player.heading);
    const pCos = Math.cos(player.heading);
    for (const car of this.cars) {
      if (!car.active || car.state === 'wreck' || car.carried === true) continue;
      const dx = player.x - car.x;
      const dz = player.z - car.z;
      if (dx * dx + dz * dz > 100) continue;
      if (!this.obbOverlap(car, player, pSin, pCos)) continue;
      if (car.collisionCooldown > 0) continue;
      car.collisionCooldown = 0.32;

      const nx = this.ovNx;
      const nz = this.ovNz;
      const depth = this.ovDepth;
      // NPC aus dem Spielerauto herausschieben.
      if (car.state === 'breakout') {
        car.x += nx * depth;
        car.z += nz * depth;
      } else {
        // Bei Spurführung: Verschiebung über Ausbruch oder seitliches Ausweichen.
        car.x += nx * depth;
        car.z += nz * depth;
      }

      const relVx = car.vx - player.vx;
      const relVz = car.vz - player.vz;
      const impact = Math.max(0, -(relVx * nx + relVz * nz));
      if (impact < 0.6) continue;

      this.sink.carCollision((car.x + player.x) * 0.5, (car.z + player.z) * 0.5, impact);

      const carMassRatio = PLAYER_MASS / car.spec.mass;
      const carDamage = Math.min(60, impact * 1.5 * Math.min(1.4, carMassRatio));
      // Spielerauto nimmt bei Verkehrskollisionen etwas weniger Schaden (vorher Faktor 0,75,
      // max. 40): ein Rempler im Stadtverkehr soll ärgern, nicht das Auto in 2 Treffern zerlegen.
      const playerDamage = Math.min(28, impact * 0.5 * Math.min(1.6, 1 / carMassRatio));
      if (playerDamage > 0.5) {
        this.sinkPlayerDamage(playerDamage, player.x, player.z);
      }
      this.applyDamage(car, carDamage, false);

      if ((car.state as CarState) === 'wreck') continue;

      // Polizei: bei Unfall kommt ein Streifenwagen, wenn du zu schnell warst oder gerammt hast.
      if (
        this.accidentCooldown <= 0 &&
        this.onPlayerAccident &&
        shouldPoliceRespond({ playerSpeed: Math.abs(player.speed), impact })
      ) {
        this.accidentCooldown = 6;
        this.onPlayerAccident((car.x + player.x) * 0.5, (car.z + player.z) * 0.5, impact > 5);
      }
      // Harter Rempler: das NPC-Auto bleibt liegen (Unfall/Panne), Fahrer steigt aus.
      if (car.spec.mass < 3000 && collisionCausesBreakdown(impact, this.rng())) {
        this.startBroken(car, breakdownDuration(this.rng()));
        car.speed *= 0.2;
        car.vx *= 0.2;
        car.vz *= 0.2;
        continue;
      }

      const strong = impact > 3.4 && car.spec.mass < 3000;
      if (strong) {
        // Ausbrechen: Auto verliert die Spur, dreht sich weg und findet danach zurück.
        car.state = 'breakout';
        car.breakoutVx = car.vx * 0.55 + nx * impact * 0.45 + player.vx * 0.25;
        car.breakoutVz = car.vz * 0.55 + nz * impact * 0.45 + player.vz * 0.25;
        car.breakoutSpin = (this.rng() < 0.5 ? -1 : 1) * (0.9 + this.rng() * 1.2);
        car.fleeTimer = 1.1 + this.rng() * 0.9;
        car.vx = car.breakoutVx;
        car.vz = car.breakoutVz;
        car.conn = null;
        car.changeLane = null;
      } else {
        // Leichter Rempler: abbremsen, hupen, evtl. Flucht ergreifen.
        car.speed *= 0.35;
        car.stuckTimer = 0;
        if (car.honkCooldown <= 0) {
          car.honkCooldown = 1.6;
          car.honkTimer = 0.4;
          this.sink.carHonk(car.x, car.z);
        }
        if (car.state === 'drive' && impact > 1.6 && this.rng() < 0.5) {
          car.state = 'flee';
          car.fleeTimer = 4 + this.rng() * 2;
        }
        // Spurposition an die neue Lage angleichen, damit das Auto nicht zurückspringt.
        if (car.state === 'drive' && car.conn === null && car.lane) {
          const start = car.lane.waypoints[0]!;
          const dxs = car.x - start.x;
          const dzs = car.z - start.z;
          car.laneS = Math.min(car.laneLen - 0.5, Math.max(0, dxs * car.lane.dir.x + dzs * car.lane.dir.z));
        }
      }
    }
  }

  private sinkPlayerDamage = (_amount: number, _x: number, _z: number): void => {};

  /** Wird von TrafficSystem gesetzt, um Schaden ans Spielerauto zu geben. */
  setPlayerDamageHandler(handler: (amount: number, x: number, z: number) => void): void {
    this.sinkPlayerDamage = handler;
  }

  private obbOverlap(car: NpcCar, player: PlayerVehicleInfo, pSin: number, pCos: number): boolean {
    const cSin = Math.sin(car.heading);
    const cCos = Math.cos(car.heading);
    const chl = car.spec.length * 0.5;
    const chw = car.spec.width * 0.5;
    const dx = player.x - car.x;
    const dz = player.z - car.z;
    let minOverlap = Infinity;
    let nx = 0;
    let nz = 0;

    // Achsen: vorwärts/rechts des NPCs und des Spielerautos.
    for (let i = 0; i < 4; i += 1) {
      let ax: number;
      let az: number;
      if (i === 0) {
        ax = cSin;
        az = cCos;
      } else if (i === 1) {
        ax = -cCos;
        az = cSin;
      } else if (i === 2) {
        ax = pSin;
        az = pCos;
      } else {
        ax = -pCos;
        az = pSin;
      }
      const ra = chl * Math.abs(ax * cSin + az * cCos) + chw * Math.abs(ax * -cCos + az * cSin);
      const rb = player.halfLength * Math.abs(ax * pSin + az * pCos) + player.halfWidth * Math.abs(ax * -pCos + az * pSin);
      const dist = dx * ax + dz * az;
      const overlap = ra + rb - Math.abs(dist);
      if (overlap <= 0) return false;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        // Normale zeigt vom Spielerauto zum NPC (push-Richtung für den NPC).
        const sign = dist >= 0 ? -1 : 1;
        nx = ax * sign;
        nz = az * sign;
      }
    }
    this.ovNx = nx;
    this.ovNz = nz;
    this.ovDepth = minOverlap;
    return true;
  }

  // ------------------------------------------------------------------ Schaden / Öffentliche API

  /** Schaden an einem NPC-Auto (Waffen, Rammen, Explosionen). */
  applyDamage(car: NpcCar, amount: number, allowBreakout: boolean): void {
    if (!car.active || car.state === 'wreck' || amount <= 0) return;
    car.health = Math.max(0, car.health - amount);
    car.soot = 1 - car.health / car.maxHealth;
    this.sink.carDamage(car.id, car.health, car.maxHealth, amount, car.x, car.z);
    if (car.health <= 0) {
      car.state = 'wreck';
      car.burnTimer = 11;
      car.speed = 0;
      car.vx = 0;
      car.vz = 0;
      car.braking = false;
      car.explodeSerial += 1;
      car.conn = null;
      car.nextConn = null;
      car.changeLane = null;
      this.sink.carExplode(car.id, car.x, car.z);
      return;
    }
    if (allowBreakout && car.state === 'drive' && amount > 12 && car.spec.mass < 3000) {
      car.state = 'breakout';
      car.breakoutVx = car.vx * 0.7;
      car.breakoutVz = car.vz * 0.7;
      car.breakoutSpin = (this.rng() < 0.5 ? -1 : 1) * (0.7 + this.rng() * 0.8);
      car.fleeTimer = 1.2 + this.rng() * 0.8;
      car.conn = null;
      car.changeLane = null;
    } else if (car.state === 'drive' && amount > 8 && this.rng() < 0.5) {
      car.state = 'flee';
      car.fleeTimer = 4 + this.rng() * 2;
    }
  }

  /** Auto anhand der ID finden. */
  findCar(id: string): NpcCar | null {
    for (const car of this.cars) {
      if (car.active && car.id === id) return car;
    }
    return null;
  }

  /** Nächstes aktives NPC-Auto im Umkreis (für Interaktion/Kapertaste). */
  findNearestCar(x: number, z: number, range: number): NpcCar | null {
    let best: NpcCar | null = null;
    let bestSq = range * range;
    for (const car of this.cars) {
      if (!car.active || car.state === 'wreck') continue;
      const dSq = (car.x - x) ** 2 + (car.z - z) ** 2;
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = car;
      }
    }
    return best;
  }

  /** Entfernt ein Auto aus dem Verkehr (z. B. wenn der Spieler es kapert). */
  releaseCar(car: NpcCar): void {
    this.despawn(car);
  }

  /** Brücke für externe Schadensquellen am Spielerauto. */
  attachPlayerBridge(bridge: TrafficPlayerBridge | null): void {
    if (!bridge) return;
    this.setPlayerDamageHandler((amount, x, z) => {
      bridge.damagePlayerVehicle(amount, x, z);
    });
  }

  /** Alle Autos im Umkreis eines Punktes (z. B. für Explosionsdruckwellen). */
  forEachCarNear(x: number, z: number, radius: number, visit: (car: NpcCar, dist: number) => void): void {
    const rSq = radius * radius;
    for (const car of this.cars) {
      if (!car.active) continue;
      const dSq = (car.x - x) ** 2 + (car.z - z) ** 2;
      if (dSq <= rSq) visit(car, Math.sqrt(dSq));
    }
  }
}

function lerpAngle(from: number, to: number, t: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}
