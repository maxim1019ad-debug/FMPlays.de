import { mulberry32 } from '../gfx/noise';
import { blockBounds, roadWidthAt } from '../world/cityPlan';
import type { NpcCar } from './trafficSim';
import {
  NOOP_TRAFFIC_SINK,
  PED_LOOKS,
  type PlayerVehicleInfo,
  type TrafficEventSink,
  type TrafficPresetConfig,
} from './trafficTypes';

export type PedState = 'walk' | 'flee' | 'return' | 'down';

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
 * - Gruppen von 1–3 Personen laufen auf den Gehweg-Ringen entlang der Straßen.
 * - Weichen Spieler und Autos aus, rennen bei nahen/rasenden Autos, Schüssen, Explosionen und Sirenen weg.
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
    };
  }

  get activePeds(): number {
    return this.activeCount;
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

      const groupSize = this.rng() < 0.62 ? 1 : this.rng() < 0.7 ? 2 : 3;
      const dir: 1 | -1 = this.rng() < 0.5 ? 1 : -1;
      const baseSpeed = WALK_SPEED_MIN + this.rng() * (WALK_SPEED_MAX - WALK_SPEED_MIN);
      const look = Math.floor(this.rng() * PED_LOOKS.length);
      const offsets = [
        { s: 0, lateral: 0 },
        { s: -0.55 * dir, lateral: 0.58 },
        { s: -0.7 * dir, lateral: -0.55 },
      ];
      for (let m = 0; m < groupSize; m += 1) {
        const slot = this.findFreeSlot();
        if (slot < 0) break;
        const ped = this.peds[slot]!;
        ped.active = true;
        ped.id = `ped-${this.nextId++}`;
        ped.loop = loop;
        ped.s = ((baseS + offsets[m]!.s) % loop.perimeter + loop.perimeter) % loop.perimeter;
        ped.dir = dir;
        ped.baseSpeed = baseSpeed * (0.94 + this.rng() * 0.12);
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
        sampleLoop(loop, ped.s, this.loopPoint);
        const rx = -this.loopPoint.tz;
        const rz = this.loopPoint.tx;
        ped.x = this.loopPoint.x + rx * ped.lateral;
        ped.z = this.loopPoint.z + rz * ped.lateral;
        ped.heading = Math.atan2(this.loopPoint.tx * dir, this.loopPoint.tz * dir);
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
      if (!ped.active || ped.state === 'down') continue;
      const dx = ped.x - x;
      const dz = ped.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;
      const duration = (3.2 + this.rng() * 3.2) * Math.min(1.4, strength);
      this.startFlee(ped, x, z, duration);
    }
  }

  /** Treffer durch Waffen/Explosionen: Blut + Sturz, danach liegen bleiben. */
  damagePedestrian(ped: Pedestrian, amount: number, dirX: number, dirZ: number, sourceId: string): void {
    void sourceId;
    if (!ped.active || ped.state === 'down') return;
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
    // Leichte Rutschbewegung in Stoßrichtung, dann liegen bleiben.
    ped.rx = ped.x;
    ped.rz = ped.z;
    // Fallrichtung: Person fällt in Stoßrichtung (Seite per Vorzeichen).
    ped.fallSpin = Math.atan2(dirX, dirZ);
  }

  private startFlee(ped: Pedestrian, threatX: number, threatZ: number, duration: number): void {
    if (ped.state === 'down') return;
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
    for (const ped of this.peds) {
      if (!ped.active || ped.state === 'down') continue;
      const dSq = (ped.x - x) ** 2 + (ped.z - z) ** 2;
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = ped;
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
      if (!ped.active) continue;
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
      if (!ped.active) continue;
      const dSq = (ped.x - x) ** 2 + (ped.z - z) ** 2;
      if (dSq <= rSq) visit(ped, Math.sqrt(dSq));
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

    for (const ped of this.peds) {
      if (!ped.active) continue;
      ped.aiTimer -= safeDt;
      if (ped.aiTimer <= 0) {
        ped.aiTimer = 0.09 + (ped.slot % 5) * 0.016;
        this.think(ped, cars, playerVehicle, playerPos);
      }
      this.move(ped, safeDt, cars, playerVehicle, playerPos);

      const dx = ped.x - focusX;
      const dz = ped.z - focusZ;
      if (dx * dx + dz * dz > despawnSq) {
        this.despawn(ped);
      }
    }

    this.spawnTimer -= safeDt;
    if (this.activeCount < this.limit && this.spawnTimer <= 0) {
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
    if (ped.state === 'down') return;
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
      this.startFlee(ped, threatX, threatZ, 3.2 + this.rng() * 2.6);
      return;
    }

    // Spieler zu Fuß: zur Seite ausweichen. Beim Ducken (Schleichen) ist der Radius kleiner.
    if (!playerVehicle && playerPos) {
      const dx = ped.x - playerPos.x;
      const dz = ped.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      const notice = playerPos.crouching ? 0.55 * 0.55 : 1;
      if (dSq < 7.3 * notice) {
        if (dSq < 1.3 * notice) {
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
      } else {
        // Langsam zur Gehwegmitte zurückkehren.
        ped.lateralTarget *= 0.92;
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
      ped.x = this.loopPoint.x + rx * ped.lateral;
      ped.z = this.loopPoint.z + rz * ped.lateral;
      ped.heading = lerpAngle(
        ped.heading,
        Math.atan2(this.loopPoint.tx * ped.dir, this.loopPoint.tz * ped.dir),
        1 - Math.exp(-dt * 9),
      );
      ped.speed = ped.baseSpeed;
      ped.phase += ped.baseSpeed * dt * 2.6;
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
    {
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


