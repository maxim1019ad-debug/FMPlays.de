import * as THREE from 'three';
import { IDLE_INPUT, VehiclePhysics, type ColliderBox, type VehicleInputState } from '../vehicle/VehiclePhysics';
import { VehicleRig, type RigVisualState } from '../vehicle/VehicleRig';
import { getVehicleSpec, type VehicleSpec } from '../vehicle/vehicleData';
import { findNearestNode, type RoadGraph } from '../world/roadGraph';
import { findNodeRoute } from './navigation';
import { steerToward, type MissionCheckpointDef } from './types';

const EMPTY_COLLIDERS: readonly ColliderBox[] = [];
const OPPONENT_SPECS: readonly string[] = ['kestrel240', 'viperaRS', 'bronto440', 'cityCab90'];
/**
 * Grundgeschwindigkeit der Gegner in m/s (bewusst unter dem Spielertempo, aber schnell genug,
 * dass Platz 1–3 Arbeit bleibt). Messung auf der 3,1-km-Strecke (Spieler im Feld, ohne
 * Rubber-Band-Bonus): Zielzeiten ~150–165 s. Ein normaler Fahrer (~160 s) kämpft damit um
 * Platz 2–4, ein sauberer Lauf mit Nitro um Platz 1; wer trödelt (~185 s), wird Fünfter.
 * (Mit 22–25 m/s waren die Gegner in ~140–146 s da – Platz 1–3 war zu hart.)
 */
const OPPONENT_BASE_SPEEDS: readonly number[] = [17.5, 18.5, 19.5, 20.5];
const THINK_INTERVAL = 0.12;
const ROUTE_INTERVAL = 1.9;
const NODE_REACH = 7;
const RUBBER_BAND_DIST = 165;
const STUCK_LIMIT = 2.2;

interface Opponent {
  index: number;
  physics: VehiclePhysics;
  rig: VehicleRig;
  input: VehicleInputState;
  visual: RigVisualState;
  baseSpeed: number;
  checkpointIndex: number;
  finished: boolean;
  route: string[];
  routeIndex: number;
  routeCheckpoint: number;
  routeTimer: number;
  thinkTimer: number;
  stuckTimer: number;
  targetX: number;
  targetZ: number;
  targetIsNode: boolean;
}

export interface RaceOpponentsOptions {
  scene: THREE.Scene;
  graph: RoadGraph;
  startX: number;
  startZ: number;
  startYaw: number;
  checkpoints: readonly MissionCheckpointDef[];
  onFinished?: (index: number) => void;
}

/**
 * Gegner-Autos für das Rennen: nutzen die vorhandene Fahrphysik (VehiclePhysics) und
 * Fahrzeug-Rigs, folgen der Checkpoint-Route über den Straßengraph (einfache KI,
 * gedeckelte Geschwindigkeit, Recover bei Festfahren). Keine Allokation im Frame.
 */
export class RaceOpponents {
  private readonly scene: THREE.Scene;
  private readonly graph: RoadGraph;
  private readonly checkpoints: readonly MissionCheckpointDef[];
  private readonly onFinished: ((index: number) => void) | null;
  private readonly startX: number;
  private readonly startZ: number;
  private readonly startYaw: number;
  private readonly opponents: Opponent[] = [];
  private disposed = false;

  constructor(options: RaceOpponentsOptions) {
    this.scene = options.scene;
    this.graph = options.graph;
    this.checkpoints = options.checkpoints;
    this.onFinished = options.onFinished ?? null;
    this.startX = options.startX;
    this.startZ = options.startZ;
    this.startYaw = options.startYaw;

    const count = OPPONENT_SPECS.length;
    for (let i = 0; i < count; i += 1) {
      const spec: VehicleSpec = getVehicleSpec(OPPONENT_SPECS[i]!);
      const rig = new VehicleRig(spec);
      rig.root.visible = false;
      this.scene.add(rig.root);
      const physics = new VehiclePhysics(spec);
      const input: VehicleInputState = { ...IDLE_INPUT };
      const visual: RigVisualState = {
        vLong: 0,
        speed: 0,
        steer: 0,
        accel: 0,
        braking: false,
        handbrake: false,
        nitroActive: false,
        indicator: 0,
        healthFrac: 1,
        lightbarOn: false,
        engineOn: true,
      };
      this.opponents.push({
        index: i,
        physics,
        rig,
        input,
        visual,
        baseSpeed: OPPONENT_BASE_SPEEDS[i] ?? 21,
        checkpointIndex: 0,
        finished: false,
        route: [],
        routeIndex: 0,
        routeCheckpoint: -1,
        routeTimer: 0,
        thinkTimer: 0,
        stuckTimer: 0,
        targetX: this.checkpoints[0]?.x ?? this.startX,
        targetZ: this.checkpoints[0]?.z ?? this.startZ,
        targetIsNode: false,
      });
    }
  }

  get finishedCount(): number {
    let count = 0;
    for (let i = 0; i < this.opponents.length; i += 1) {
      if (this.opponents[i]!.finished) count += 1;
    }
    return count;
  }

  get total(): number {
    return this.opponents.length;
  }

  /** Setzt alle Gegner auf die Startaufstellung hinter dem Startpunkt. */
  reset(): void {
    const sinH = Math.sin(this.startYaw);
    const cosH = Math.cos(this.startYaw);
    for (let i = 0; i < this.opponents.length; i += 1) {
      const opp = this.opponents[i]!;
      const row = Math.floor(i / 2);
      const lx = i % 2 === 0 ? -2.6 : 2.6;
      const lz = -7 - row * 6;
      const x = this.startX + lx * cosH + lz * sinH;
      const z = this.startZ - lx * sinH + lz * cosH;
      opp.physics.reset(x, z, this.startYaw);
      opp.checkpointIndex = 0;
      opp.finished = false;
      opp.route.length = 0;
      opp.routeIndex = 0;
      opp.routeCheckpoint = -1;
      opp.routeTimer = 0;
      opp.thinkTimer = i * 0.03;
      opp.stuckTimer = 0;
      opp.input.throttle = 0;
      opp.input.brake = 0;
      opp.input.steer = 0;
      opp.input.handbrake = false;
      opp.input.nitro = false;
      opp.visual.vLong = 0;
      opp.visual.speed = 0;
      opp.visual.steer = 0;
      opp.rig.root.position.set(x, 0, z);
      opp.rig.root.rotation.y = this.startYaw;
      opp.rig.root.visible = true;
      opp.rig.setSpotEnabled(false);
    }
  }

  /** Stoppt und blendet alle Gegner aus (Mission beendet/abgebrochen). */
  stop(): void {
    for (let i = 0; i < this.opponents.length; i += 1) {
      const opp = this.opponents[i]!;
      opp.input.throttle = 0;
      opp.input.brake = 0;
      opp.input.steer = 0;
      opp.rig.root.visible = false;
      opp.rig.setSpotEnabled(false);
    }
  }

  /** Fester Simulationsschritt: KI + Fahrphysik der Gegner. */
  fixedUpdate(dt: number, playerX: number, playerZ: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0.0001), 0.05);
    for (let i = 0; i < this.opponents.length; i += 1) {
      const opp = this.opponents[i]!;
      if (opp.finished) continue;
      const p = opp.physics;

      opp.thinkTimer -= step;
      if (opp.thinkTimer <= 0) {
        opp.thinkTimer = THINK_INTERVAL;
        this.think(opp, step, playerX, playerZ);
      }

      p.step(step, opp.input, EMPTY_COLLIDERS);

      // Checkpoint erreicht?
      const target = this.checkpoints[opp.checkpointIndex];
      if (target) {
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        if (dx * dx + dz * dz <= target.radius * target.radius) {
          opp.checkpointIndex += 1;
          opp.routeCheckpoint = -1;
          opp.routeTimer = 0;
          if (opp.checkpointIndex >= this.checkpoints.length) {
            opp.finished = true;
            opp.rig.root.visible = false;
            this.onFinished?.(opp.index);
            continue;
          }
        }
      }

      // Festgefahren? Dann in der Nähe des Ziels neu aufsetzen.
      if (opp.input.throttle > 0.25 && p.speed < 0.8) {
        opp.stuckTimer += step;
      } else {
        opp.stuckTimer = Math.max(0, opp.stuckTimer - step * 2);
      }
      if (opp.stuckTimer >= STUCK_LIMIT) {
        opp.stuckTimer = 0;
        const dx = opp.targetX - p.x;
        const dz = opp.targetZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1) {
          const nx = opp.targetX - (dx / dist) * 9;
          const nz = opp.targetZ - (dz / dist) * 9;
          p.reset(nx, nz, Math.atan2(dx, dz));
          opp.routeTimer = 0;
        }
      }
    }
  }

  private think(opp: Opponent, _step: number, playerX: number, playerZ: number): void {
    const p = opp.physics;
    const input = opp.input;
    const target = this.checkpoints[opp.checkpointIndex];
    if (!target) return;

    opp.routeTimer -= THINK_INTERVAL;
    if (opp.routeTimer <= 0 || opp.route.length === 0 || opp.routeCheckpoint !== opp.checkpointIndex) {
      opp.routeTimer = ROUTE_INTERVAL;
      opp.routeCheckpoint = opp.checkpointIndex;
      const fromNode = findNearestNode(p.x, p.z, this.graph);
      const toNode = findNearestNode(target.x, target.z, this.graph);
      const routeIds = findNodeRoute(this.graph, fromNode.id, toNode.id);
      opp.route.length = 0;
      for (let i = 0; i < routeIds.length; i += 1) opp.route.push(routeIds[i]!);
      opp.routeIndex = routeIds.length >= 2 ? 1 : 0;
    }

    let tx = target.x;
    let tz = target.z;
    let isNode = false;
    if (opp.route.length >= 2 && opp.routeIndex < opp.route.length) {
      const node = this.graph.nodeById.get(opp.route[opp.routeIndex]!);
      if (node) {
        const ndx = node.x - p.x;
        const ndz = node.z - p.z;
        const ndist = Math.hypot(ndx, ndz);
        if (ndist < NODE_REACH) {
          opp.routeIndex += 1;
          if (opp.routeIndex >= opp.route.length) {
            tx = target.x;
            tz = target.z;
            isNode = false;
          } else {
            const nextNode = this.graph.nodeById.get(opp.route[opp.routeIndex]!);
            if (nextNode) {
              tx = nextNode.x;
              tz = nextNode.z;
              isNode = true;
            }
          }
        } else {
          // Rechtsverkehr: Zielpunkt leicht rechts der Fahrbahnmitte.
          tx = node.x + (-ndz / ndist) * 2.6;
          tz = node.z + (ndx / ndist) * 2.6;
          isNode = true;
        }
      }
    }
    opp.targetX = tx;
    opp.targetZ = tz;
    opp.targetIsNode = isNode;

    const res = steerToward(p.heading, p.x, p.z, tx, tz);
    input.steer = res.steer;
    input.handbrake = false;
    input.nitro = false;

    // Rubber-Band: weit vor dem Spieler wird das Tempo etwas gedrosselt (bleibt schaffbar).
    const dxP = p.x - playerX;
    const dzP = p.z - playerZ;
    const farAhead = dxP * dxP + dzP * dzP > RUBBER_BAND_DIST * RUBBER_BAND_DIST;
    const targetSpeed = opp.baseSpeed * (farAhead ? 0.82 : 1);
    const absErr = Math.abs(res.error);

    if (p.vLong < -0.5) {
      input.throttle = 1;
      input.brake = 0;
    } else if (absErr > 1.25 && p.speed > 8) {
      input.throttle = 0;
      input.brake = 0.75;
    } else if (p.speed < targetSpeed) {
      input.throttle = absErr > 0.6 ? 0.55 : 1;
      input.brake = 0;
    } else if (p.speed > targetSpeed + 3) {
      input.throttle = 0;
      input.brake = 0.4;
    } else {
      input.throttle = 0;
      input.brake = 0;
    }
    if (p.vLong < 0.4) input.brake = 0;
  }

  /** Darstellung: Rig-Position, Animation und LOD. */
  update(dt: number, cameraX: number, cameraZ: number): void {
    if (this.disposed) return;
    for (let i = 0; i < this.opponents.length; i += 1) {
      const opp = this.opponents[i]!;
      if (opp.finished || !opp.rig.root.visible) continue;
      const p = opp.physics;
      opp.rig.root.position.set(p.x, 0, p.z);
      opp.rig.root.rotation.y = p.heading;
      const visual = opp.visual;
      visual.vLong = p.vLong;
      visual.speed = p.speed;
      visual.steer = p.steer;
      visual.accel = p.longitudinalAccel;
      visual.braking = p.braking;
      visual.handbrake = false;
      visual.nitroActive = false;
      visual.indicator = 0;
      visual.healthFrac = 1;
      visual.lightbarOn = false;
      visual.engineOn = true;
      opp.rig.updateVisual(dt, visual);
      const dx = p.x - cameraX;
      const dz = p.z - cameraZ;
      opp.rig.setLod(dx * dx + dz * dz > 62 * 62);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.opponents.length; i += 1) {
      this.opponents[i]!.rig.dispose();
    }
    this.opponents.length = 0;
  }
}
