import { mulberry32 } from '../gfx/noise';
import { blockBounds, roadWidthAt } from '../world/cityPlan';
import type { NpcCar } from './trafficSim';
import {
  TRANSIT_STOPS,
  accidentReaction,
  activityForPhase,
  crimeReaction,
  dayLifeInfo,
  groupComposition,
  groupPauseCooldown,
  groupStopDuration,
  honkStartles,
  nearestTransitStop,
  pedestrianLimitFor,
  pickGroupKind,
  type DayLifeInfo,
  type PedActivity,
  type PedGroupKind,
} from './pedestrianLife';
import {
  NOOP_TRAFFIC_SINK,
  PED_LOOKS,
  type PlayerVehicleInfo,
  type TrafficEventSink,
  type TrafficPresetConfig,
} from './trafficTypes';

export type PedState = 'walk' | 'stand' | 'gawk' | 'enter' | 'inside' | 'flee' | 'return' | 'down';
export type PedPose = 'none' | 'talk' | 'selfie' | 'smoke' | 'film' | 'phone';

/** Spielerposition zu Fuß; crouching verkleinert den Wahrnehmungsradius. */
export interface PedPlayerPos {
  x: number;
  z: number;
  crouching?: boolean;
}

export interface PedLoop {
  bx: number;
  bz: number;
  /** Rechteck des Gehwegs (Mittellinie des Bürgersteigs). */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  w: number;
  d: number;
  perimeter: number;
}

export interface Pedestrian {
  active: boolean;
  slot: number;
  id: string;
  loop: PedLoop | null;
  s: number;
  dir: 1 | -1;
  x: number;
  z: number;
  heading: number;
  speed: number;
  baseSpeed: number;
  runSpeed: number;
  lateral: number;
  lateralTarget: number;
  phase: number;
  state: PedState;
  stateTimer: number;
  rx: number;
  rz: number;
  returnS: number;
  health: number;
  maxHealth: number;
  lookIndex: number;
  lookSerial: number;
  aiTimer: number;
  fleeX: number;
  fleeZ: number;
  fallSpin: number;
  // Alltag (v8.0)
  kind: PedGroupKind;
  activity: PedActivity;
  groupId: number;
  drunk: boolean;
  /** Körpergröße relativ zum Look (Kinder kleiner). */
  sizeMul: number;
  isChild: boolean;
  hasStroller: boolean;
  hasDog: boolean;
  hasBike: boolean;
  hasPhone: boolean;
  pose: PedPose;
  pauseCooldown: number;
  watchX: number;
  watchZ: number;
  /** Pendler: Index in TRANSIT_STOPS oder -1. */
  travelStop: number;
  travelS: number;
  transitKind: 'bus' | 'train' | null;
  waitingForTransit: boolean;
  doorX: number;
  doorZ: number;
  callingPolice: boolean;
}

const MAX_PEDS_CAPACITY = 110;
const WALK_SPEED_MIN = 1.05;
const WALK_SPEED_MAX = 1.65;
const FLEE_SPEED_MIN = 4.2;
const FLEE_SPEED_MAX = 5.6;
const WORLD_LIMIT = 770;

function buildLoops(): PedLoop[] {
  const loops: PedLoop[] = [];
  // Blöcke innerhalb des Rings haben rundum Gehwege (Straßen bei ±560 .. ±480 usw.).
  for (let bx = 3; bx <= 16; bx += 1) {
    for (let bz = 3; bz <= 16; bz += 1) {
      const b = blockBounds(bx, bz);
      const x0 = b.x0 + roadWidthAt(b.x0) * 0.5 + 2.0;
      const x1 = b.x1 - roadWidthAt(b.x1) * 0.5 - 2.0;
      const z0 = b.z0 + roadWidthAt(b.z0) * 0.5 + 2.0;
      const z1 = b.z1 - roadWidthAt(b.z1) * 0.5 - 2.0;
      const w = x1 - x0;
      const d = z1 - z0;
      if (w < 8 || d < 8) continue;
      loops.push({ bx, bz, x0, x1, z0, z1, w, d, perimeter: 2 * (w + d) });
    }
  }
  return loops;
}

interface LoopPoint {
  x: number;
  z: number;
  tx: number;
  tz: number;
  s: number;
}

/** Punkt auf dem Gehweg-Rechteck an Bogenlänge s (0..perimeter), gegen den Uhrzeigersinn. */
function sampleLoop(loop: PedLoop, sIn: number, out: LoopPoint): void {
  const per = loop.perimeter;
  let s = sIn % per;
  if (s < 0) s += per;
  if (s < loop.w) {
    out.x = loop.x0 + s;
    out.z = loop.z0;
    out.tx = 1;
    out.tz = 0;
  } else if (s < loop.w + loop.d) {
    const t = s - loop.w;
    out.x = loop.x1;
    out.z = loop.z0 + t;
    out.tx = 0;
    out.tz = 1;
  } else if (s < loop.w * 2 + loop.d) {
    const t = s - loop.w - loop.d;
    out.x = loop.x1 - t;
    out.z = loop.z1;
    out.tx = -1;
    out.tz = 0;
  } else {
    const t = s - loop.w * 2 - loop.d;
    out.x = loop.x0;
    out.z = loop.z1 - t;
    out.tx = 0;
    out.tz = -1;
  }
  out.s = s;
}

/** Nächster Punkt auf dem Gehweg-Rechteck zu (x, z). */
function nearestOnLoop(loop: PedLoop, x: number, z: number, out: LoopPoint): void {
  const cx = Math.max(loop.x0, Math.min(loop.x1, x));
  const cz = Math.max(loop.z0, Math.min(loop.z1, z));
  const d0 = (cx - x) ** 2 + (loop.z0 - z) ** 2;
  const d1 = (loop.x1 - x) ** 2 + (cz - z) ** 2;
  const d2 = (cx - x) ** 2 + (loop.z1 - z) ** 2;
  const d3 = (loop.x0 - x) ** 2 + (cz - z) ** 2;
  const min = Math.min(d0, d1, d2, d3);
  if (min === d0) {
    out.x = cx;
    out.z = loop.z0;
    out.tx = 1;
    out.tz = 0;
    out.s = cx - loop.x0;
  } else if (min === d1) {
    out.x = loop.x1;
    out.z = cz;
    out.tx = 0;
    out.tz = 1;
    out.s = loop.w + (cz - loop.z0);
  } else if (min === d2) {
    out.x = cx;
    out.z = loop.z1;
    out.tx = -1;
    out.tz = 0;
    out.s = loop.w + loop.d + (loop.x1 - cx);
  } else {
    out.x = loop.x0;
    out.z = cz;
    out.tx = 0;
    out.tz = -1;
    out.s = loop.w * 2 + loop.d + (loop.z1 - cz);
  }
}

function lerpAngle(from: number, to: number, t: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}

/**
 * Reine Fußgänger-Simulation (ohne Three/DOM):
 * - Tagesablauf: morgens Arbeit, mittags Imbiss/Café, abends Kneipe/Park, nachts wenig Leute und mehr Betrunkene.
 * - Gruppen von 1–3 Personen (Paare, Freunde, Familien mit Kinderwagen, Hund, Jogger, Radfahrer) auf den Gehweg-Ringen.
 * - Sie bleiben stehen und reden, einer macht ein Selfie, jemand raucht, Leute gehen in Häuser/Läden und kommen wieder.
 * - Pendler laufen in der Stoßzeit zu Bus-/Bahn-Haltestellen und warten dort.
 * - Reaktionen: erschrecken bei Hupe/Schuss, flüchten bei Unfall, Schaulustige filmen mit dem Handy, Zeugen rufen die Polizei.
 * - Treffer: Blut-/Sturzreaktion, eine Weile liegen bleiben, danach aufstehen und weiterlaufen.
 * - Gestaffelte KI-Ticks, feste Slots (keine Allokation im Frame).
 */
export class PedestrianSim {
  readonly peds: Pedestrian[] = [];
  private readonly sink: TrafficEventSink;
  private readonly rng: () => number;
  private readonly loops: PedLoop[] = buildLoops();
  private readonly loopPoint: LoopPoint = { x: 0, z: 0, tx: 0, tz: 0, s: 0 };
  private activeCount = 0;
  private limit = MAX_PEDS_CAPACITY;
  private spawnTimer = 0;
  private nextId = 1;
  private nextGroupId = 1;
  private hours = 12;
  private policeCallCooldown = 0;
  private policeCallHandler: ((x: number, z: number) => void) | null = null;

  constructor(seed = 4242, sink: TrafficEventSink = NOOP_TRAFFIC_SINK) {
    this.sink = sink;
    this.rng = mulberry32(seed);
    for (let i = 0; i < MAX_PEDS_CAPACITY; i += 1) {
      this.peds.push(this.createEmptyPed(i));
    }
  }

  private createEmptyPed(slot: number): Pedestrian {
    return {
      active: false,
      slot,
      id: `ped-${slot}`,
      loop: null,
      s: 0,
      dir: 1,
      x: 0,
      z: 0,
      heading: 0,
      speed: 0,
      baseSpeed: 1.3,
      runSpeed: 4.6,
      lateral: 0,
      lateralTarget: 0,
      phase: slot * 0.7,
      state: 'walk',
      stateTimer: 0,
      rx: 0,
      rz: 0,
      returnS: 0,
      health: 100,
      maxHealth: 100,
      lookIndex: 0,
      lookSerial: 0,
      aiTimer: 0,
      fleeX: 0,
      fleeZ: 0,
      fallSpin: 0,
      kind: 'single',
      activity: 'stroll',
      groupId: 0,
      drunk: false,
      sizeMul: 1,
      isChild: false,
      hasStroller: false,
      hasDog: false,
      hasBike: false,
      hasPhone: false,
      pose: 'none',
      pauseCooldown: 6,
      watchX: 0,
      watchZ: 0,
      travelStop: -1,
      travelS: 0,
      transitKind: null,
      waitingForTransit: false,
      doorX: 0,
      doorZ: 0,
      callingPolice: false,
    };
  }

  get activePeds(): number {
    return this.activeCount;
  }

  /** Aktuelle Uhrzeit (Stunden 0..24) für den Tagesablauf. */
  setTimeOfDay(hours: number): void {
    this.hours = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : 12;
  }

  get lifeInfo(): DayLifeInfo {
    return dayLifeInfo(this.hours);
  }

  /** Wie viele Fußgänger zu dieser Uhrzeit erlaubt sind (nachts weniger). */
  get effectiveLimit(): number {
    return pedestrianLimitFor(this.limit, this.hours);
  }

  /** Zeuge ruft die Polizei (Rückruf für HUD/Polizei). */
  setPoliceCallHandler(handler: ((x: number, z: number) => void) | null): void {
    this.policeCallHandler = handler;
  }

  setLimit(limit: number, focusX: number, focusZ: number): void {
    this.limit = Math.max(0, Math.min(MAX_PEDS_CAPACITY, limit));
    while (this.activeCount > this.limit) {
      let worst = -1;
      let worstD = -1;
      for (const ped of this.peds) {
        if (!ped.active) continue;
        const d = (ped.x - focusX) ** 2 + (ped.z - focusZ) ** 2;
        if (d > worstD) {
          worstD = d;
          worst = ped.slot;
        }
      }
      if (worst < 0) break;
      this.peds[worst]!.active = false;
      this.activeCount -= 1;
    }
  }

  private despawn(ped: Pedestrian): void {
    if (!ped.active) return;
    ped.active = false;
    ped.loop = null;
    ped.waitingForTransit = false;
    ped.callingPolice = false;
    ped.pose = 'none';
    this.activeCount -= 1;
  }

  private findFreeSlot(): number {
    for (const ped of this.peds) {
      if (!ped.active) return ped.slot;
    }
    return -1;
  }

  // ------------------------------------------------------------------ Spawn

  private trySpawnGroup(focusX: number, focusZ: number, cfg: TrafficPresetConfig): boolean {
    if (this.loops.length === 0) return false;
    const info = this.lifeInfo;
    const minRSq = cfg.pedSpawnMin * cfg.pedSpawnMin;
    const maxRSq = cfg.pedSpawnMax * cfg.pedSpawnMax;
    for (let attempt = 0; attempt < 18; attempt += 1) {
      const loop = this.loops[Math.floor(this.rng() * this.loops.length)]!;
      const baseS = this.rng() * loop.perimeter;
      sampleLoop(loop, baseS, this.loopPoint);
      const dx = this.loopPoint.x - focusX;
      const dz = this.loopPoint.z - focusZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < minRSq || dSq > maxRSq) continue;
      // Nicht in bestehende Gruppen hinein spawnen.
      let near = false;
      for (const other of this.peds) {
        if (!other.active) continue;
        if ((other.x - this.loopPoint.x) ** 2 + (other.z - this.loopPoint.z) ** 2 < 9) {
          near = true;
          break;
        }
      }
      if (near) continue;

      const kind = pickGroupKind(this.rng(), info.phase);
      const comp = groupComposition(kind);
      const dir: 1 | -1 = this.rng() < 0.5 ? 1 : -1;
      const baseSpeed = (WALK_SPEED_MIN + this.rng() * (WALK_SPEED_MAX - WALK_SPEED_MIN)) * comp.speedMul;
      const look = Math.floor(this.rng() * PED_LOOKS.length);
      const total = comp.adults + (comp.child ? 1 : 0);
      const offsets = [
        { s: 0, lateral: 0 },
        { s: -0.55 * dir, lateral: 0.58 },
        { s: -0.7 * dir, lateral: -0.55 },
        { s: 0.45 * dir, lateral: 0.5 },
      ];
      const groupId = this.nextGroupId++;
      for (let m = 0; m < total; m += 1) {
        const slot = this.findFreeSlot();
        if (slot < 0) break;
        const ped = this.peds[slot]!;
        const isChild = comp.child && m === comp.adults;
        ped.active = true;
        ped.id = `ped-${this.nextId++}`;
        ped.loop = loop;
        ped.s = ((baseS + offsets[m]!.s) % loop.perimeter + loop.perimeter) % loop.perimeter;
        ped.dir = dir;
        ped.baseSpeed = baseSpeed * (0.96 + this.rng() * 0.08);
        ped.runSpeed = FLEE_SPEED_MIN + this.rng() * (FLEE_SPEED_MAX - FLEE_SPEED_MIN);
        ped.lateral = offsets[m]!.lateral;
        ped.lateralTarget = 0;
        ped.speed = ped.baseSpeed;
        ped.state = 'walk';
        ped.stateTimer = 0;
        ped.health = 100;
        ped.maxHealth = 100;
        ped.lookIndex = (look + m) % PED_LOOKS.length;
        ped.lookSerial += 1;
        ped.phase = this.rng() * Math.PI * 2;
        ped.aiTimer = this.rng() * 0.12;
        ped.returnS = ped.s;
        ped.fallSpin = 0;
        ped.kind = kind;
        ped.activity = activityForPhase(info.phase, kind);
        ped.groupId = groupId;
        ped.isChild = isChild;
        ped.sizeMul = isChild ? 0.62 : 1;
        ped.hasStroller = comp.stroller && m === 0;
        ped.hasDog = comp.dog && m === 0;
        ped.hasBike = comp.bike && m === 0;
        ped.drunk = !isChild && !comp.bike && this.rng() < info.drunkChance;
        ped.hasPhone = this.rng() < (comp.bike ? 0.35 : 0.65);
        ped.pose = 'none';
        ped.pauseCooldown = groupPauseCooldown(this.rng());
        ped.watchX = 0;
        ped.watchZ = 0;
        ped.travelStop = -1;
        ped.travelS = 0;
        ped.transitKind = null;
        ped.waitingForTransit = false;
        ped.doorX = 0;
        ped.doorZ = 0;
        ped.callingPolice = false;
        sampleLoop(loop, ped.s, this.loopPoint);
        const rx = -this.loopPoint.tz;
        const rz = this.loopPoint.tx;
        ped.x = this.loopPoint.x + rx * ped.lateral;
        ped.z = this.loopPoint.z + rz * ped.lateral;
        ped.heading = Math.atan2(this.loopPoint.tx * dir, this.loopPoint.tz * dir);
        // Pendler (keine Kinder, Jogger oder Radfahrer) gehen in der Stoßzeit zur nächsten Haltestelle.
        if (!isChild && kind !== 'jogger' && kind !== 'cyclist' && this.rng() < info.commuterChance) {
          const stop = nearestTransitStop(ped.x, ped.z, 85);
          if (stop) {
            nearestOnLoop(loop, stop.x, stop.z, this.loopPoint);
            const stopDist = Math.hypot(stop.x - this.loopPoint.x, stop.z - this.loopPoint.z);
            const idx = TRANSIT_STOPS.indexOf(stop);
            if (stopDist < 30 && idx >= 0) {
              ped.travelStop = idx;
              ped.travelS = this.loopPoint.s;
              ped.transitKind = stop.kind;
            }
          }
        }
        this.activeCount += 1;
      }
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ Öffentliche APIs

  /** Panikwelle: Fußgänger im Radius rennen vom Auslöser weg. */
  panicWave(x: number, z: number, radius: number, strength = 1): void {
    const rSq = radius * radius;
    for (const ped of this.peds) {
      if (!ped.active || ped.state === 'down' || ped.state === 'inside') continue;
      const dx = ped.x - x;
      const dz = ped.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const duration = (3.2 + this.rng() * 3.2) * Math.min(1.4, strength);
      this.startFlee(ped, x, z, duration);
    }
  }

  /** Hupe: Fußgänger in Reichweite erschrecken sich (kurze Flucht, dann zurück). */
  onHonk(x: number, z: number, radius = 18): void {
    for (const ped of this.peds) {
      if (!ped.active) continue;
      if (ped.state === 'down' || ped.state === 'inside' || ped.state === 'enter' || ped.state === 'flee') continue;
      const dist = Math.hypot(ped.x - x, ped.z - z);
      if (!honkStartles(dist, radius)) continue;
      // Nicht jeder erschrickt: Rollwert aus Slot/RNG, die meisten aber schon.
      if (this.rng() < 0.25) continue;
      this.startFlee(ped, x, z, 0.7 + this.rng() * 0.9);
    }
  }

  /** Schuss/Straftat: Zeugen in Sichtweite rufen die Polizei, andere flüchten. */
  crimeAt(x: number, z: number): void {
    if (this.policeCallCooldown > 0) {
      // Flucht läuft weiter, aber nicht mehrfach pro Schuss melden.
    }
    let called = false;
    for (const ped of this.peds) {
      if (!ped.active || ped.state === 'down' || ped.state === 'inside' || ped.state === 'enter') continue;
      const dist = Math.hypot(ped.x - x, ped.z - z);
      const reaction = crimeReaction(dist, this.rng());
      if (reaction === 'call' && !ped.callingPolice) {
        ped.state = 'stand';
        ped.pose = 'phone';
        ped.callingPolice = true;
        ped.stateTimer = 4 + this.rng() * 3;
        ped.speed = 0;
        ped.waitingForTransit = false;
        ped.lateralTarget = 0;
        if (!called && this.policeCallCooldown <= 0) {
          called = true;
          this.policeCallCooldown = 5;
          this.policeCallHandler?.(ped.x, ped.z);
        }
      } else if (reaction === 'flee' && ped.state !== 'flee' && !ped.callingPolice) {
        this.startFlee(ped, x, z, 3 + this.rng() * 2.5);
      }
    }
  }

  /** Unfall in der Nähe: nahe flüchten, mittlere Distanz bleibt als Schaulustige stehen (teils mit Handy). */
  sceneAccident(x: number, z: number): void {
    for (const ped of this.peds) {
      if (!ped.active) continue;
      if (ped.state === 'down' || ped.state === 'inside' || ped.state === 'enter' || ped.state === 'gawk') continue;
      const dist = Math.hypot(ped.x - x, ped.z - z);
      const reaction = accidentReaction(dist, this.rng());
      if (reaction === 'none') continue;
      if (reaction === 'flee') {
        if (!ped.callingPolice) this.startFlee(ped, x, z, 3.5 + this.rng() * 3);
        continue;
      }
      ped.state = 'gawk';
      ped.stateTimer = 7 + this.rng() * 7;
      ped.pose = reaction === 'film' && ped.hasPhone ? 'film' : 'none';
      ped.watchX = x;
      ped.watchZ = z;
      ped.speed = 0;
      ped.lateralTarget = 0;
      ped.waitingForTransit = false;
      ped.callingPolice = false;
    }
  }

  /** Ped zum Haus-/Ladenbesuch schicken (auch für Tests/Debug). */
  sendToBuilding(ped: Pedestrian): boolean {
    if (!ped.active || !ped.loop || ped.state === 'down' || ped.state === 'inside' || ped.state === 'enter') return false;
    const loop = ped.loop;
    const b = blockBounds(loop.bx, loop.bz);
    const cx = (b.x0 + b.x1) * 0.5;
    const cz = (b.z0 + b.z1) * 0.5;
    ped.doorX = cx + (this.rng() - 0.5) * (loop.w * 0.35);
    ped.doorZ = cz + (this.rng() - 0.5) * (loop.d * 0.35);
    nearestOnLoop(loop, ped.x, ped.z, this.loopPoint);
    ped.rx = this.loopPoint.x;
    ped.rz = this.loopPoint.z;
    ped.returnS = this.loopPoint.s;
    ped.state = 'enter';
    ped.pose = 'none';
    ped.speed = 0;
    ped.waitingForTransit = false;
    ped.callingPolice = false;
    ped.travelStop = -1;
    return true;
  }

  /** Ped zur nächsten Bus-/Bahn-Haltestelle schicken (auch für Tests/Debug). */
  sendToTransit(ped: Pedestrian, stopIndex?: number): boolean {
    if (!ped.active || !ped.loop || ped.state === 'down' || ped.state === 'inside' || ped.state === 'enter') return false;
    let idx = stopIndex ?? -1;
    if (idx < 0) {
      const stop = nearestTransitStop(ped.x, ped.z, 90);
      if (!stop) return false;
      idx = TRANSIT_STOPS.indexOf(stop);
    }
    const stop = TRANSIT_STOPS[idx];
    if (!stop) return false;
    ped.doorX = stop.x;
    ped.doorZ = stop.z;
    ped.transitKind = stop.kind;
    ped.travelStop = idx;
    nearestOnLoop(ped.loop, ped.x, ped.z, this.loopPoint);
    ped.rx = this.loopPoint.x;
    ped.rz = this.loopPoint.z;
    ped.returnS = this.loopPoint.s;
    ped.state = 'enter';
    ped.pose = 'none';
    ped.speed = 0;
    ped.waitingForTransit = false;
    ped.callingPolice = false;
    return true;
  }

  /** Person bleibt für ein Gespräch stehen. */
  pauseForTalk(pedId: string, seconds = 8): boolean {
    const ped = this.findPed(pedId);
    if (!ped || ped.state === 'down' || ped.state === 'inside' || ped.state === 'enter') return false;
    ped.state = 'stand';
    ped.pose = 'talk';
    ped.stateTimer = seconds;
    ped.speed = 0;
    ped.callingPolice = false;
    ped.waitingForTransit = false;
    ped.lateralTarget = 0;
    return true;
  }

  /** Treffer durch Waffen/Explosionen: Blut + Sturz, danach liegen bleiben. */
  damagePedestrian(ped: Pedestrian, amount: number, dirX: number, dirZ: number, sourceId: string): void {
    void sourceId;
    if (!ped.active || ped.state === 'down' || ped.state === 'inside') return;
    ped.health = Math.max(0, ped.health - amount);
    const len = Math.hypot(dirX, dirZ) || 1;
    const severe = amount >= 18 || ped.health <= 0;
    this.sink.pedHit(ped.id, ped.x, ped.z, dirX / len, dirZ / len, severe, amount);
    if (severe) {
      this.knockdown(ped, dirX / len, dirZ / len);
    } else {
      this.startFlee(ped, ped.x - dirX / len, ped.z - dirZ / len, 3.5);
    }
  }

  private knockdown(ped: Pedestrian, dirX: number, dirZ: number): void {
    ped.state = 'down';
    ped.stateTimer = 8 + this.rng() * 6;
    ped.speed = 0;
    ped.lateralTarget = 0;
    ped.pose = 'none';
    ped.callingPolice = false;
    ped.waitingForTransit = false;
    // Leichte Rutschbewegung in Stoßrichtung, dann liegen bleiben.
    ped.rx = ped.x;
    ped.rz = ped.z;
    // Fallrichtung: Person fällt in Stoßrichtung (Seite per Vorzeichen).
    ped.fallSpin = Math.atan2(dirX, dirZ);
  }

  private startFlee(ped: Pedestrian, threatX: number, threatZ: number, duration: number): void {
    if (ped.state === 'down' || ped.state === 'inside') return;
    let dx = ped.x - threatX;
    let dz = ped.z - threatZ;
    let len = Math.hypot(dx, dz);
    if (len < 0.05) {
      const a = this.rng() * Math.PI * 2;
      dx = Math.cos(a);
      dz = Math.sin(a);
      len = 1;
    }
    dx /= len;
    dz /= len;
    ped.fleeX = dx;
    ped.fleeZ = dz;
    ped.state = 'flee';
    ped.stateTimer = duration;
    ped.speed = ped.runSpeed;
    ped.lateralTarget = 0;
    ped.pose = 'none';
    ped.callingPolice = false;
    ped.waitingForTransit = false;
  }

  findPed(id: string): Pedestrian | null {
    for (const ped of this.peds) {
      if (ped.active && ped.id === id) return ped;
    }
    return null;
  }

  /** Bus nimmt einen Fußgänger auf: Person verschwindet aus der Simulation. */
  boardAt(x: number, z: number, radius: number): string | null {
    let best: Pedestrian | null = null;
    let bestSq = radius * radius;
    // Wartende Fahrgäste an der Haltestelle haben Vorrang.
    for (const ped of this.peds) {
      if (!ped.active || !ped.waitingForTransit) continue;
      const dSq = (ped.x - x) ** 2 + (ped.z - z) ** 2;
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = ped;
      }
    }
    if (!best) {
      bestSq = radius * radius;
      for (const ped of this.peds) {
        if (!ped.active || ped.state === 'down' || ped.state === 'inside') continue;
        const dSq = (ped.x - x) ** 2 + (ped.z - z) ** 2;
        if (dSq <= bestSq) {
          bestSq = dSq;
          best = ped;
        }
      }
    }
    if (!best) return null;
    const id = best.id;
    this.despawn(best);
    return id;
  }

  findPedAt(x: number, z: number, radius: number): Pedestrian | null {
    let best: Pedestrian | null = null;
    let bestSq = radius * radius;
    for (const ped of this.peds) {
      if (!ped.active || ped.state === 'inside') continue;
      const dSq = (ped.x - x) ** 2 + (ped.z - z) ** 2;
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = ped;
      }
    }
    return best;
  }

  /** Zeugen/Schnittstelle für Polizei: aktive Fußgänger im Umkreis. */
  forEachPedNear(x: number, z: number, radius: number, visit: (ped: Pedestrian, dist: number) => void): void {
    const rSq = radius * radius;
    for (const ped of this.peds) {
      if (!ped.active || ped.state === 'inside') continue;
      const dSq = (ped.x - x) ** 2 + (ped.z - z) ** 2;
      if (dSq <= rSq) visit(ped, Math.sqrt(dSq));
    }
  }

  // ------------------------------------------------------------------ Stand/Plausch

  private startPause(ped: Pedestrian): void {
    if (!ped.loop || ped.state !== 'walk') return;
    const duration = groupStopDuration(this.rng());
    const roll = this.rng();
    let pose: PedPose = 'talk';
    if (roll < 0.18 && ped.hasPhone) pose = 'selfie';
    else if (roll < 0.42) pose = 'smoke';
    ped.state = 'stand';
    ped.stateTimer = duration;
    ped.pose = pose;
    ped.speed = 0;
    ped.lateralTarget = 0;
    ped.waitingForTransit = false;
    // Gruppenmitglieder in der Nähe bleiben mitstehen und reden.
    for (const other of this.peds) {
      if (other === ped || !other.active) continue;
      if (other.groupId !== ped.groupId) continue;
      if (other.state !== 'walk') continue;
      if ((other.x - ped.x) ** 2 + (other.z - ped.z) ** 2 > 49) continue;
      other.state = 'stand';
      other.stateTimer = duration * (0.85 + this.rng() * 0.3);
      other.pose = 'talk';
      other.speed = 0;
      other.lateralTarget = 0;
      other.waitingForTransit = false;
    }
  }

  // ------------------------------------------------------------------ Update

  update(
    dt: number,
    focusX: number,
    focusZ: number,
    cfg: TrafficPresetConfig,
    cars: readonly NpcCar[],
    playerVehicle: PlayerVehicleInfo | null,
    playerPos: PedPlayerPos | null,
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.0001, dt));
    const despawnSq = cfg.pedDespawn * cfg.pedDespawn;
    if (this.policeCallCooldown > 0) this.policeCallCooldown = Math.max(0, this.policeCallCooldown - safeDt);
    const effectiveLimit = this.effectiveLimit;

    for (const ped of this.peds) {
      if (!ped.active) continue;
      ped.aiTimer -= safeDt;
      if (ped.aiTimer <= 0) {
        ped.aiTimer = 0.09 + (ped.slot % 5) * 0.016;
        this.think(ped, cars, playerVehicle, playerPos);
        if (!ped.active) continue;
      }
      this.move(ped, safeDt, cars, playerVehicle, playerPos);
      if (!ped.active) continue;

      const dx = ped.x - focusX;
      const dz = ped.z - focusZ;
      if (dx * dx + dz * dz > despawnSq) {
        this.despawn(ped);
      }
    }

    // Nachts weniger Leute: überzählige (am weitesten entfernte) nach Hause schicken.
    if (this.activeCount > effectiveLimit) {
      let worst = -1;
      let worstD = -1;
      for (const ped of this.peds) {
        if (!ped.active) continue;
        const d = (ped.x - focusX) ** 2 + (ped.z - focusZ) ** 2;
        if (d > worstD) {
          worstD = d;
          worst = ped.slot;
        }
      }
      if (worst >= 0) this.despawn(this.peds[worst]!);
    }

    this.spawnTimer -= safeDt;
    if (this.activeCount < effectiveLimit && this.spawnTimer <= 0) {
      this.spawnTimer = 0.2;
      this.trySpawnGroup(focusX, focusZ, cfg);
    }
  }

  private think(
    ped: Pedestrian,
    cars: readonly NpcCar[],
    playerVehicle: PlayerVehicleInfo | null,
    playerPos: PedPlayerPos | null,
  ): void {
    if (ped.state === 'down' || ped.state === 'inside') return;
    // Bedrohung durch Spielerauto / Autos suchen.
    let threatX = 0;
    let threatZ = 0;
    let threatSq = Infinity;
    if (playerVehicle && playerVehicle.speed > 3.5) {
      const dx = ped.x - playerVehicle.x;
      const dz = ped.z - playerVehicle.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < 81) {
        threatSq = dSq;
        threatX = playerVehicle.x;
        threatZ = playerVehicle.z;
      }
    }
    for (let i = 0; i < cars.length; i += 1) {
      const car = cars[i]!;
      if (!car.active) continue;
      const dx = ped.x - car.x;
      const dz = ped.z - car.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 121) continue;
      const wreck = car.state === 'wreck';
      const fast = car.speed > 4.2 && !wreck;
      const near = dSq < 30.25; // < 5.5 m
      if ((fast && dSq < 81) || (car.speed > 1.6 && near) || (wreck && dSq < 64)) {
        if (dSq < threatSq) {
          threatSq = dSq;
          threatX = car.x;
          threatZ = car.z;
        }
      }
    }
    if (threatSq < Infinity) {
      if (!ped.callingPolice) this.startFlee(ped, threatX, threatZ, 3.2 + this.rng() * 2.6);
      return;
    }

    // Spieler zu Fuß: zur Seite ausweichen. Beim Ducken (Schleichen) ist der Radius kleiner.
    if (!playerVehicle && playerPos && (ped.state === 'walk' || ped.state === 'stand')) {
      const dx = ped.x - playerPos.x;
      const dz = ped.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      const notice = playerPos.crouching ? 0.55 * 0.55 : 1;
      if (dSq < 7.3 * notice) {
        if (dSq < 1.3 * notice && ped.state === 'walk') {
          this.startFlee(ped, playerPos.x, playerPos.z, 2.2 + this.rng());
          return;
        }
        if (ped.state === 'walk' && ped.loop) {
          sampleLoop(ped.loop, ped.s, this.loopPoint);
          const rx = -this.loopPoint.tz;
          const rz = this.loopPoint.tx;
          // Spieler steht rechts → nach links ausweichen (negativer Lateralwert).
          const side = (playerPos.x - ped.x) * rx + (playerPos.z - ped.z) * rz;
          const sign = side >= 0 ? -1 : 1;
          ped.lateralTarget = Math.max(-1.25, Math.min(1.25, ped.lateral + sign * 1.15));
        }
      } else if (ped.state === 'walk') {
        // Langsam zur Gehwegmitte zurückkehren.
        ped.lateralTarget *= 0.92;
      }
    }

    if (ped.state !== 'walk' || !ped.loop) return;
    const info = this.lifeInfo;

    // Pendler: an der Haltestelle angekommen → zur Haltestelle gehen und warten.
    if (ped.travelStop >= 0 && !ped.waitingForTransit) {
      const per = ped.loop.perimeter;
      let d = Math.abs(ped.s - ped.travelS);
      if (d > per / 2) d = per - d;
      if (d < 2.2) {
        this.sendToTransit(ped, ped.travelStop);
        return;
      }
    }

    // Haus-/Ladenbesuch: mit kleiner Wahrscheinlichkeit abbiegen und hineingehen.
    if (this.rng() < info.visitChance * 0.004) {
      this.sendToBuilding(ped);
      return;
    }

    // Plausch/Selfie/Rauchen: Gruppen bleiben stehen und reden.
    ped.pauseCooldown = Math.max(0, ped.pauseCooldown - 0.1);
    if (ped.pauseCooldown <= 0) {
      ped.pauseCooldown = groupPauseCooldown(this.rng());
      if (ped.kind !== 'jogger' && ped.kind !== 'cyclist') {
        const chance = ped.kind === 'single' ? 0.22 : 0.65;
        if (this.rng() < chance) this.startPause(ped);
      }
    }
  }

  private move(
    ped: Pedestrian,
    dt: number,
    cars: readonly NpcCar[],
    playerVehicle: PlayerVehicleInfo | null,
    playerPos: PedPlayerPos | null,
  ): void {
    if (ped.state === 'down') {
      ped.stateTimer -= dt;
      if (ped.stateTimer <= 0) {
        // Tödlich getroffene Personen bleiben liegen und verschwinden, statt mit 0 HP
        // wieder aufzustehen und erneut als lebendes Ziel zu gelten.
        if (ped.health <= 0) {
          this.despawn(ped);
          return;
        }
        // Aufstehen und zurück zum Gehweg gehen.
        if (ped.loop) {
          nearestOnLoop(ped.loop, ped.x, ped.z, this.loopPoint);
          ped.returnS = this.loopPoint.s;
          ped.rx = this.loopPoint.x;
          ped.rz = this.loopPoint.z;
          ped.state = 'return';
          ped.speed = 3.2;
          ped.lateral = 0;
          ped.lateralTarget = 0;
        } else {
          this.despawn(ped);
          return;
        }
      }
      return;
    }

    if (ped.state === 'inside') {
      ped.stateTimer -= dt;
      ped.speed = 0;
      if (ped.stateTimer <= 0) {
        if (ped.health <= 0) {
          this.despawn(ped);
          return;
        }
        // Wieder aus dem Haus/Laden heraus und zurück zum Gehweg.
        ped.state = 'return';
        ped.speed = 1.5;
        ped.lateral = 0;
        ped.lateralTarget = 0;
        ped.pose = 'none';
      }
      return;
    }

    if (ped.state === 'walk' && ped.loop) {
      const loop = ped.loop;
      ped.s += ped.dir * ped.baseSpeed * dt;
      if (ped.s >= loop.perimeter) ped.s -= loop.perimeter;
      else if (ped.s < 0) ped.s += loop.perimeter;
      // Seitliche Ausweichbewegung.
      const dl = ped.lateralTarget - ped.lateral;
      const step = 1.6 * dt;
      ped.lateral += Math.abs(dl) <= step ? dl : Math.sign(dl) * step;
      ped.lateral = Math.max(-1.35, Math.min(1.35, ped.lateral));
      sampleLoop(loop, ped.s, this.loopPoint);
      const rx = -this.loopPoint.tz;
      const rz = this.loopPoint.tx;
      // Betrunkene torkeln seitlich.
      const sway = ped.drunk ? Math.sin(ped.phase * 0.45 + ped.slot) * 0.22 : 0;
      ped.x = this.loopPoint.x + rx * (ped.lateral + sway);
      ped.z = this.loopPoint.z + rz * (ped.lateral + sway);
      ped.heading = lerpAngle(
        ped.heading,
        Math.atan2(this.loopPoint.tx * ped.dir, this.loopPoint.tz * ped.dir),
        1 - Math.exp(-dt * 9),
      );
      ped.speed = ped.drunk ? ped.baseSpeed * 0.85 : ped.baseSpeed;
      ped.phase += ped.speed * dt * 2.6;
    } else if (ped.state === 'stand' || ped.state === 'gawk') {
      ped.speed = 0;
      ped.stateTimer -= dt;
      // Blickrichtung: Schauplatz bei gawk, sonst zur Gruppe drehen.
      let lookX = 0;
      let lookZ = 0;
      let hasLook = false;
      if (ped.state === 'gawk') {
        lookX = ped.watchX;
        lookZ = ped.watchZ;
        hasLook = true;
      } else if (ped.pose === 'talk') {
        for (const other of this.peds) {
          if (other === ped || !other.active) continue;
          if (other.groupId !== ped.groupId) continue;
          const dx = other.x - ped.x;
          const dz = other.z - ped.z;
          const dSq = dx * dx + dz * dz;
          if (dSq > 0.04 && dSq < 36) {
            lookX = other.x;
            lookZ = other.z;
            hasLook = true;
            break;
          }
        }
      }
      if (hasLook) {
        const dx = lookX - ped.x;
        const dz = lookZ - ped.z;
        ped.heading = lerpAngle(ped.heading, Math.atan2(dx, dz), 1 - Math.exp(-dt * 6));
      }
      if (ped.stateTimer <= 0) {
        ped.pose = 'none';
        ped.callingPolice = false;
        if (ped.waitingForTransit) {
          // Kein Bus/Bahn gekommen: zurück zum Gehweg.
          ped.waitingForTransit = false;
          if (ped.loop) {
            nearestOnLoop(ped.loop, ped.x, ped.z, this.loopPoint);
            ped.returnS = this.loopPoint.s;
            ped.rx = this.loopPoint.x;
            ped.rz = this.loopPoint.z;
            ped.state = 'return';
            ped.speed = 1.6;
            ped.lateral = 0;
            ped.lateralTarget = 0;
          } else {
            this.despawn(ped);
            return;
          }
        } else if (ped.loop) {
          if (ped.state === 'gawk') {
            nearestOnLoop(ped.loop, ped.x, ped.z, this.loopPoint);
            ped.returnS = this.loopPoint.s;
            ped.rx = this.loopPoint.x;
            ped.rz = this.loopPoint.z;
            ped.state = 'return';
            ped.speed = 1.6;
            ped.lateral = 0;
            ped.lateralTarget = 0;
          } else {
            ped.state = 'walk';
            ped.speed = ped.baseSpeed;
          }
        } else {
          this.despawn(ped);
          return;
        }
      }
    } else if (ped.state === 'enter') {
      const dx = ped.doorX - ped.x;
      const dz = ped.doorZ - ped.z;
      const dist = Math.hypot(dx, dz);
      const enterSpeed = Math.min(4.2, ped.baseSpeed * 1.2);
      if (dist < 0.7) {
        if (ped.travelStop >= 0) {
          const stop = TRANSIT_STOPS[ped.travelStop];
          if (stop && stop.kind === 'bus') {
            // An der Bushaltestelle warten, bis der Bus kommt.
            ped.x = stop.x;
            ped.z = stop.z;
            ped.waitingForTransit = true;
            ped.state = 'stand';
            ped.stateTimer = 55;
            ped.pose = 'none';
            ped.speed = 0;
            ped.lateral = 0;
            ped.lateralTarget = 0;
            ped.heading = Math.atan2(stop.x - ped.x || 1, 0);
          } else {
            ped.state = 'inside';
            ped.stateTimer = 8 + this.rng() * 14;
            ped.pose = 'none';
            ped.speed = 0;
          }
        } else {
          ped.state = 'inside';
          ped.stateTimer = 8 + this.rng() * 20;
          ped.pose = 'none';
          ped.speed = 0;
        }
      } else {
        const step = Math.min(dist, enterSpeed * dt);
        ped.x += (dx / dist) * step;
        ped.z += (dz / dist) * step;
        ped.heading = lerpAngle(ped.heading, Math.atan2(dx, dz), 1 - Math.exp(-dt * 10));
        ped.speed = enterSpeed;
        ped.phase += enterSpeed * dt * 2.6;
      }
    } else if (ped.state === 'flee') {
      ped.x += ped.fleeX * ped.runSpeed * dt;
      ped.z += ped.fleeZ * ped.runSpeed * dt;
      ped.x = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, ped.x));
      ped.z = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, ped.z));
      ped.heading = lerpAngle(ped.heading, Math.atan2(ped.fleeX, ped.fleeZ), 1 - Math.exp(-dt * 12));
      ped.speed = ped.runSpeed;
      ped.phase += ped.runSpeed * dt * 2.2;
      ped.stateTimer -= dt;
      if (ped.stateTimer <= 0) {
        if (ped.loop) {
          nearestOnLoop(ped.loop, ped.x, ped.z, this.loopPoint);
          ped.returnS = this.loopPoint.s;
          ped.rx = this.loopPoint.x;
          ped.rz = this.loopPoint.z;
          ped.state = 'return';
          ped.speed = 3.4;
          ped.lateral = 0;
          ped.lateralTarget = 0;
        } else {
          this.despawn(ped);
          return;
        }
      }
    } else if (ped.state === 'return') {
      const dx = ped.rx - ped.x;
      const dz = ped.rz - ped.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.6) {
        if (ped.loop) {
          ped.s = ped.returnS;
          ped.lateral = 0;
          ped.state = 'walk';
          ped.speed = ped.baseSpeed;
        } else {
          this.despawn(ped);
          return;
        }
      } else {
        const step = Math.min(dist, 3.4 * dt);
        ped.x += (dx / dist) * step;
        ped.z += (dz / dist) * step;
        ped.heading = lerpAngle(ped.heading, Math.atan2(dx, dz), 1 - Math.exp(-dt * 10));
        ped.speed = 3.4;
        ped.phase += 3.4 * dt * 2.4;
      }
    }

    // Kollision mit Autos / Spielerauto: umgefahren werden.
    if (ped.state !== 'inside') {
      for (let i = 0; i < cars.length; i += 1) {
        const car = cars[i]!;
        if (!car.active || car.state === 'wreck' || car.speed < 1.3) continue;
        const dx = ped.x - car.x;
        const dz = ped.z - car.z;
        if (dx * dx + dz * dz > 64) continue;
        const fx = Math.sin(car.heading);
        const fz = Math.cos(car.heading);
        const rx = -fz;
        const rz = fx;
        const lf = dx * fx + dz * fz;
        const lr = dx * rx + dz * rz;
        if (Math.abs(lf) < car.spec.length * 0.5 + 0.35 && Math.abs(lr) < car.spec.width * 0.5 + 0.4) {
          this.damagePedestrian(ped, 25 + car.speed * 4, dx, dz, car.id);
          return;
        }
      }
      if (playerVehicle && playerVehicle.speed > 1.2) {
        const dx = ped.x - playerVehicle.x;
        const dz = ped.z - playerVehicle.z;
        if (dx * dx + dz * dz < 49) {
          const fx = Math.sin(playerVehicle.heading);
          const fz = Math.cos(playerVehicle.heading);
          const rx = -fz;
          const rz = fx;
          const lf = dx * fx + dz * fz;
          const lr = dx * rx + dz * rz;
          if (
            Math.abs(lf) < playerVehicle.halfLength + 0.35 &&
            Math.abs(lr) < playerVehicle.halfWidth + 0.4
          ) {
            this.damagePedestrian(ped, 22 + playerVehicle.speed * 4, dx, dz, playerVehicle.id);
            return;
          }
        }
      }
      // Spieler zu Fuß anrempeln: leicht zur Seite schieben.
      if (!playerVehicle && playerPos) {
        const dx = ped.x - playerPos.x;
        const dz = ped.z - playerPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < 0.5) {
          const d = Math.sqrt(dSq);
          const push = (0.72 - d) * 0.5;
          ped.x += (dx / d) * push;
          ped.z += (dz / d) * push;
        }
      }
    }
  }
}
