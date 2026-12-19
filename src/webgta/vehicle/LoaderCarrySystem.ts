import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { TrafficSystem } from '../traffic/TrafficSystem';
import {
  BUCKET_GRAB_MIN_LIFT,
  BUCKET_GRAB_RADIUS,
  BUCKET_MAX_CAR_MASS,
  bucketCarryPoint,
  canScoopObject,
} from './attachments';
import type { VehiclePhysics } from './VehiclePhysics';

export interface LoaderCarryOptions {
  scene: THREE.Scene;
  /** Stellen für die drei liftbaren Holzkisten (Baustelle). */
  crates: ReadonlyArray<{ x: number; z: number }>;
  groundHeight: (x: number, z: number) => number;
  bus?: EventBus<WebGtaEvents> | null;
}

interface LiftableCrate {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  held: boolean;
}

/**
 * Radlader-Schaufel: hebt Autos (NVA-Verkehr) und Holzkisten an.
 * - Aktion halten hebt die Schaufel, loslassen senkt sie (stufenlos, siehe VehiclePhysics).
 * - Ist die Schaufel gehoben und ein Objekt in Reichweite, wird es aufgenommen und
 *   folgt der Schaufel, bis sie wieder gesenkt wird.
 */
export class LoaderCarrySystem {
  readonly root = new THREE.Group();
  private readonly crates: LiftableCrate[] = [];
  private carriedCrate: LiftableCrate | null = null;
  private carriedCarId: string | null = null;
  private readonly groundHeight: (x: number, z: number) => number;
  private readonly bus: EventBus<WebGtaEvents> | null;
  private lastLift = 0;
  private disposed = false;

  constructor(options: LoaderCarryOptions) {
    this.groundHeight = options.groundHeight;
    this.bus = options.bus ?? null;
    this.root.name = 'LoaderCarry';
    const wood = new THREE.MeshStandardMaterial({ color: 0xa67c4e, roughness: 0.85, metalness: 0.02 });
    const slat = new THREE.MeshStandardMaterial({ color: 0x7a5a36, roughness: 0.9, metalness: 0.02 });
    for (const def of options.crates) {
      const group = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.85, 1.25), wood);
      group.castShadow = true;
      group.receiveShadow = true;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.14), slat);
      strip.position.set(0, 0.48, 0.5);
      const strip2 = strip.clone();
      strip2.position.z = -0.5;
      group.add(strip, strip2);
      const y = this.groundHeight(def.x, def.z) + 0.43;
      group.position.set(def.x, y, def.z);
      this.root.add(group);
      this.crates.push({ mesh: group, x: def.x, z: def.z, held: false });
    }
    options.scene.add(this.root);
  }

  private releaseCar(traffic: TrafficSystem | null, physics: VehiclePhysics): void {
    if (!this.carriedCarId) return;
    const car = traffic?.cars.findCar(this.carriedCarId) ?? null;
    this.carriedCarId = null;
    if (!car) return;
    car.carried = false;
    car.liftY = 0;
    car.state = 'breakout';
    car.fleeTimer = 0.9;
    car.breakoutSpin = 0;
    car.breakoutVx = physics.vx + Math.sin(physics.heading) * 1.2;
    car.breakoutVz = physics.vz + Math.cos(physics.heading) * 1.2;
  }

  private releaseCrate(): void {
    const crate = this.carriedCrate;
    if (!crate) return;
    crate.held = false;
    crate.x = crate.mesh.position.x;
    crate.z = crate.mesh.position.z;
    crate.mesh.position.y = this.groundHeight(crate.x, crate.z) + 0.43;
    this.carriedCrate = null;
  }

  fixedUpdate(dt: number, active: { physics: VehiclePhysics } | null, traffic: TrafficSystem | null): void {
    if (this.disposed) return;
    const physics = active && !active.physics.destroyed ? active.physics : null;
    if (!physics || !physics.spec.hasBucket) {
      if (physics) this.releaseCar(traffic, physics);
      else if (this.carriedCarId) this.carriedCarId = null;
      if (this.carriedCrate) this.releaseCrate();
      this.lastLift = 0;
      return;
    }
    const lift = physics.lift;
    const point = bucketCarryPoint(physics.x, physics.z, physics.heading, physics.spec.halfLength, lift);
    const ground = this.groundHeight(point.x, point.z);
    const release = lift < 0.06;

    // Aufgenommenes Auto folgt der Schaufel.
    if (this.carriedCarId) {
      const car = traffic?.cars.findCar(this.carriedCarId) ?? null;
      if (!car || release) {
        this.releaseCar(traffic, physics);
      } else {
        car.x = point.x;
        car.z = point.z;
        car.heading = point.heading;
        car.vx = 0;
        car.vz = 0;
        car.speed = 0;
        car.breakoutVx = 0;
        car.breakoutVz = 0;
        car.carried = true;
        car.liftY = Math.max(0, point.y - 0.35);
      }
    }

    // Aufgenommene Kiste folgt der Schaufel.
    if (this.carriedCrate) {
      if (release) {
        this.releaseCrate();
      } else {
        this.carriedCrate.mesh.position.set(point.x, ground + point.y, point.z);
        this.carriedCrate.mesh.rotation.y = physics.heading;
      }
    }

    const busy = this.carriedCarId !== null || this.carriedCrate !== null;
    if (!busy && !release) {
      // 1) Nächste freie Kiste in Schaufel-Reichweite.
      let bestCrate: LiftableCrate | null = null;
      let bestDist = BUCKET_GRAB_RADIUS;
      for (const crate of this.crates) {
        if (crate.held) continue;
        const dist = Math.hypot(crate.mesh.position.x - point.x, crate.mesh.position.z - point.z);
        if (dist <= bestDist) {
          bestDist = dist;
          bestCrate = crate;
        }
      }
      if (bestCrate) {
        bestCrate.held = true;
        this.carriedCrate = bestCrate;
        this.lastLift = lift;
        this.bus?.emit('onNotification', { text: 'Kiste in der Schaufel – loslassen zum Absetzen', tone: 'info', durationMs: 1800 });
        return;
      }
      // 2) Nächstes leichtes Auto in Schaufel-Reichweite.
      if (traffic && physics.speed < 6) {
        let bestCar: (typeof traffic.cars.cars)[number] | null = null;
        let bestCarDist = BUCKET_GRAB_RADIUS + 0.8;
        for (const car of traffic.cars.cars) {
          if (!car.active || car.carried === true || car.state === 'wreck') continue;
          if (car.spec.mass > BUCKET_MAX_CAR_MASS) continue;
          const dist = Math.hypot(car.x - point.x, car.z - point.z);
          if (dist <= bestCarDist && canScoopObject(lift, dist, car.spec.mass)) {
            bestCarDist = dist;
            bestCar = car;
          }
        }
        if (bestCar) {
          bestCar.carried = true;
          bestCar.state = 'breakout';
          bestCar.fleeTimer = 999;
          bestCar.collisionCooldown = 0;
          this.carriedCarId = bestCar.id;
          this.lastLift = lift;
          this.bus?.emit('onNotification', { text: `${bestCar.spec.label} in der Schaufel – loslassen zum Absetzen`, tone: 'info', durationMs: 2000 });
          return;
        }
      }
    }

    // Ungenutzte Kisten liegen bei Bedarf wieder auf dem Boden.
    for (const crate of this.crates) {
      if (crate.held) continue;
      const dist = Math.hypot(crate.mesh.position.x - point.x, crate.mesh.position.z - point.z);
      if (dist < 60) {
        crate.x = crate.mesh.position.x;
        crate.z = crate.mesh.position.z;
        const restY = this.groundHeight(crate.x, crate.z) + 0.43;
        if (crate.mesh.position.y !== restY) crate.mesh.position.y = restY;
      }
    }
    void dt;
    void this.lastLift;
    void BUCKET_GRAB_MIN_LIFT;
  }

  getDebugState(): { crates: number; carriedCrate: boolean; carriedCarId: string | null } {
    return {
      crates: this.crates.length,
      carriedCrate: this.carriedCrate !== null,
      carriedCarId: this.carriedCarId,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });
    this.root.clear();
    this.crates.length = 0;
    this.carriedCrate = null;
    this.carriedCarId = null;
  }
}
