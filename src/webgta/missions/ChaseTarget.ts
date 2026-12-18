import * as THREE from 'three';
import { IDLE_INPUT, VehiclePhysics, type ColliderBox, type VehicleInputState } from '../vehicle/VehiclePhysics';
import { VehicleRig, type RigVisualState } from '../vehicle/VehicleRig';
import { VEHICLE_SPECS, type VehicleSpec } from '../vehicle/vehicleData';
import { findNearestNode, type RoadGraph } from '../world/roadGraph';
import { findNodeRoute } from './navigation';
import { steerToward } from './types';

const EMPTY_COLLIDERS: readonly ColliderBox[] = [];
const THINK_INTERVAL = 0.12;
const NODE_REACH = 7;
const STUCK_LIMIT = 2.5;
const ARRIVE_RADIUS = 5;
/** Abstand, ab dem ein Rempler des Spielerautos als Ramme zählt (Mitte zu Mitte). */
const RAM_DISTANCE = 4.6;
const RAM_MIN_SPEED = 3;
const RAM_COOLDOWN = 0.6;
const RAM_MAX_DAMAGE = 45;

export interface ChaseTargetOptions {
  scene: THREE.Scene;
  graph: RoadGraph;
  /** Startposition des Zielwagens. */
  x: number;
  z: number;
  yaw: number;
  /** Erster Straßenknoten der Route (damit der Wagen nicht rückwärts zum Startknoten fährt). */
  routeFromX: number;
  routeFromZ: number;
  /** Zielort (Kreuzung in der Lagunenbucht). */
  destX: number;
  destZ: number;
  /** Mittleres Tempo in m/s. */
  speed: number;
  specId: string;
  color: number;
}

interface RoutePoint {
  x: number;
  z: number;
}

/**
 * Zielwagen der Schattenfahrt: ein einzelner NPC-Van, der selbstständig über den
 * Straßengraph von Neon Heights in die Lagunenbucht fährt (mittleres Tempo),
 * am Zielort anhält und vom Spieler gerammt/gestoppt werden kann.
 * Nutzt die vorhandene Fahrphysik und Fahrzeug-Rigs (keine Allokation im Frame).
 */
export class ChaseTarget {
  private readonly scene: THREE.Scene;
  private readonly graph: RoadGraph;
  private readonly startX: number;
  private readonly startZ: number;
  private readonly startYaw: number;
  private readonly destX: number;
  private readonly destZ: number;
  private readonly targetSpeed: number;
  private readonly color: number;
  private readonly physics: VehiclePhysics;
  private readonly rig: VehicleRig;
  private readonly input: VehicleInputState = { ...IDLE_INPUT };
  private readonly visual: RigVisualState;
  private readonly route: RoutePoint[] = [];

  private routeIndex = 0;
  private thinkTimer = 0;
  private stuckTimer = 0;
  private ramCooldown = 0;
  private targetX = 0;
  private targetZ = 0;
  private arrived = false;
  private active = false;
  private disposed = false;

  constructor(options: ChaseTargetOptions) {
    this.scene = options.scene;
    this.graph = options.graph;
    this.startX = options.x;
    this.startZ = options.z;
    this.startYaw = options.yaw;
    this.destX = options.destX;
    this.destZ = options.destZ;
    this.targetSpeed = options.speed;
    this.color = options.color;

    const spec: VehicleSpec = VEHICLE_SPECS[options.specId] ?? VEHICLE_SPECS.kestrel240!;
    this.physics = new VehiclePhysics(spec);
    this.rig = new VehicleRig(spec);
    this.rig.root.visible = false;
    this.rig.setBodyColor(options.color);
    this.scene.add(this.rig.root);
    this.visual = {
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

    // Route einmalig über den Straßengraph berechnen (Knotenpunkte + exakter Zielort).
    const fromNode = findNearestNode(options.routeFromX, options.routeFromZ, this.graph);
    const toNode = findNearestNode(options.destX, options.destZ, this.graph);
    const routeIds = findNodeRoute(this.graph, fromNode.id, toNode.id);
    for (const id of routeIds) {
      const node = this.graph.nodeById.get(id);
      if (node) this.route.push({ x: node.x, z: node.z });
    }
    if (this.route.length > 0) {
      this.route[this.route.length - 1] = { x: options.destX, z: options.destZ };
    } else {
      this.route.push({ x: options.destX, z: options.destZ });
    }
  }

  get x(): number {
    return this.physics.x;
  }

  get z(): number {
    return this.physics.z;
  }

  get heading(): number {
    return this.physics.heading;
  }

  get destroyed(): boolean {
    return this.physics.destroyed;
  }

  /** true, sobald der Wagen am Zielort steht (Ankunft) oder ausgeschieden ist. */
  get stopped(): boolean {
    return this.arrived || this.physics.destroyed;
  }

  get routeLength(): number {
    let total = Math.hypot(this.startX - (this.route[0]?.x ?? this.destX), this.startZ - (this.route[0]?.z ?? this.destZ));
    for (let i = 0; i < this.route.length - 1; i += 1) {
      const a = this.route[i]!;
      const b = this.route[i + 1]!;
      total += Math.hypot(b.x - a.x, b.z - a.z);
    }
    return total;
  }

  /** Setzt den Zielwagen an den Start und startet die Fahrt. */
  reset(): void {
    this.physics.reset(this.startX, this.startZ, this.startYaw);
    this.routeIndex = 0;
    this.thinkTimer = 0;
    this.stuckTimer = STUCK_LIMIT;
    this.ramCooldown = 0;
    this.arrived = false;
    this.active = true;
    this.input.throttle = 0;
    this.input.brake = 0;
    this.input.steer = 0;
    this.input.handbrake = false;
    this.input.nitro = false;
    this.visual.vLong = 0;
    this.visual.speed = 0;
    this.visual.steer = 0;
    this.rig.root.position.set(this.startX, 0, this.startZ);
    this.rig.root.rotation.y = this.startYaw;
    this.rig.root.visible = true;
    this.rig.setSpotEnabled(true);
    this.rig.setBodyColor(this.color);
    const first = this.route[0]!;
    this.targetX = first.x;
    this.targetZ = first.z;
  }

  /**
   * Stellt einen gespeicherten Zielwagen wieder her (Position, Blickrichtung, Routenfortschritt).
   * Wird beim Laden einer laufenden Schattenfahrt genutzt.
   */
  restore(x: number, z: number, heading: number, arrived = false): void {
    this.physics.reset(x, z, heading);
    let bestIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.route.length; i += 1) {
      const point = this.route[i]!;
      const dx = point.x - x;
      const dz = point.z - z;
      const dist = dx * dx + dz * dz;
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }
    this.routeIndex = bestIndex;
    this.thinkTimer = 0;
    this.stuckTimer = STUCK_LIMIT;
    this.ramCooldown = 0;
    this.arrived = arrived;
    this.active = true;
    this.input.throttle = 0;
    this.input.brake = 0;
    this.input.steer = 0;
    this.input.handbrake = false;
    this.input.nitro = false;
    this.visual.vLong = 0;
    this.visual.speed = 0;
    this.visual.steer = 0;
    this.rig.root.position.set(x, 0, z);
    this.rig.root.rotation.y = heading;
    this.rig.root.visible = true;
    this.rig.setSpotEnabled(true);
    this.rig.setBodyColor(this.color);
    const next = this.route[Math.min(this.routeIndex, this.route.length - 1)];
    this.targetX = this.routeIndex < this.route.length && next ? next.x : this.destX;
    this.targetZ = this.routeIndex < this.route.length && next ? next.z : this.destZ;
  }

  /** Stoppt und blendet den Zielwagen aus (Mission beendet/abgebrochen). */
  stop(): void {
    this.active = false;
    this.arrived = false;
    this.input.throttle = 0;
    this.input.brake = 0;
    this.input.steer = 0;
    this.rig.root.visible = false;
    this.rig.setSpotEnabled(false);
  }

  /** Fester Simulationsschritt: Fahrt, Ankunft und Rempler durch den Spieler. */
  fixedUpdate(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeed: number,
    playerActive: boolean,
  ): void {
    if (this.disposed || !this.active) return;
    const step = Math.min(Math.max(dt, 0.0001), 0.05);
    const p = this.physics;
    if (p.destroyed) return;

    if (this.ramCooldown > 0) this.ramCooldown -= step;
    if (playerActive && this.ramCooldown <= 0 && playerSpeed > RAM_MIN_SPEED) {
      const dx = playerX - p.x;
      const dz = playerZ - p.z;
      if (dx * dx + dz * dz <= RAM_DISTANCE * RAM_DISTANCE) {
        this.ramCooldown = RAM_COOLDOWN;
        const damage = Math.min(RAM_MAX_DAMAGE, Math.max(5, (playerSpeed - 2) * 3.5));
        p.applyDamage(damage);
        if (p.destroyed) {
          this.arrived = true;
          this.input.throttle = 0;
          this.input.brake = 0;
          return;
        }
      }
    }

    this.thinkTimer -= step;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = THINK_INTERVAL;
      this.think();
    }
    p.step(step, this.input, EMPTY_COLLIDERS);

    if (!this.arrived) {
      const dx = this.targetX - p.x;
      const dz = this.targetZ - p.z;
      const dist = Math.hypot(dx, dz);
      if (this.routeIndex < this.route.length) {
        if (dist <= NODE_REACH) {
          this.routeIndex += 1;
          this.thinkTimer = 0;
          if (this.routeIndex >= this.route.length) {
            this.targetX = this.destX;
            this.targetZ = this.destZ;
          }
        }
      } else if (dist <= ARRIVE_RADIUS || (dist <= 12 && p.speed < 1.2)) {
        // Am Zielort: Wagen hält an, Mission kann durch Nähe abgeschlossen werden.
        this.arrived = true;
        this.input.throttle = 0;
        this.input.brake = 1;
      }
    }
  }

  private think(): void {
    const p = this.physics;
    const input = this.input;
    if (this.arrived) {
      input.throttle = 0;
      input.steer = 0;
      input.brake = p.speed > 0.6 ? 1 : 0;
      input.handbrake = p.speed <= 0.6;
      return;
    }

    const point = this.route[Math.min(this.routeIndex, this.route.length - 1)]!;
    this.targetX = this.routeIndex < this.route.length ? point.x : this.destX;
    this.targetZ = this.routeIndex < this.route.length ? point.z : this.destZ;
    const res = steerToward(p.heading, p.x, p.z, this.targetX, this.targetZ);
    input.steer = res.steer;
    input.handbrake = false;
    input.nitro = false;

    const absErr = Math.abs(res.error);
    const targetSpeed = this.targetSpeed;
    if (p.vLong < -0.5) {
      input.throttle = 1;
      input.brake = 0;
    } else if (absErr > 1.25 && p.speed > 7) {
      input.throttle = 0;
      input.brake = 0.75;
    } else if (p.speed < targetSpeed) {
      input.throttle = absErr > 0.6 ? 0.55 : 1;
      input.brake = 0;
    } else if (p.speed > targetSpeed + 2.5) {
      input.throttle = 0;
      input.brake = 0.4;
    } else {
      input.throttle = 0;
      input.brake = 0;
    }
    if (p.vLong < 0.4) input.brake = 0;

    // Festgefahren (Ecke/Gehweg): erst nach 2,5 s in der Nähe des nächsten Routenpunkts neu aufsetzen.
    if (input.throttle > 0.25 && p.speed < 0.8) {
      this.stuckTimer -= THINK_INTERVAL;
      if (this.stuckTimer <= 0) {
        const dx = this.targetX - p.x;
        const dz = this.targetZ - p.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1) {
          const nx = this.targetX - (dx / dist) * 9;
          const nz = this.targetZ - (dz / dist) * 9;
          // Ramm-Schaden darf durch das Freifahren nicht geheilt werden (reset setzt HP voll).
          const keepHealth = p.health;
          p.reset(nx, nz, Math.atan2(dx, dz));
          p.health = Math.min(keepHealth, p.spec.maxHealth);
        }
        this.stuckTimer = STUCK_LIMIT;
      }
    } else {
      this.stuckTimer = STUCK_LIMIT;
    }
  }

  /** Darstellung: Rig-Position, Animation und LOD. */
  update(dt: number, cameraX: number, cameraZ: number): void {
    if (this.disposed || !this.active) return;
    const p = this.physics;
    this.rig.root.position.set(p.x, 0, p.z);
    this.rig.root.rotation.y = p.heading;
    const visual = this.visual;
    visual.vLong = p.vLong;
    visual.speed = p.speed;
    visual.steer = p.steer;
    visual.accel = p.longitudinalAccel;
    visual.braking = p.braking;
    visual.handbrake = false;
    visual.nitroActive = false;
    visual.indicator = 0;
    visual.healthFrac = Math.max(0, p.health / p.spec.maxHealth);
    visual.lightbarOn = false;
    visual.engineOn = !p.destroyed;
    this.rig.updateVisual(dt, visual);
    const dx = p.x - cameraX;
    const dz = p.z - cameraZ;
    this.rig.setLod(dx * dx + dz * dz > 62 * 62);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rig.dispose();
  }
}
