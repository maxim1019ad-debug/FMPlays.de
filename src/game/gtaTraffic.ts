/**
 * GTA FM – NPC-Verkehr.
 *
 * Reine, deterministische Verkehrslogik auf dem Straßenraster von Neon Bay:
 * Südring (z = 80 und z = 132, x = -80 und x = 80) sowie die Innenringe auf
 * den Straßen x = 0 und z = 0. Die Fahrzeuge fahren rechts (Rechtsverkehr) in
 * je einer Richtung um den Block, bremsen vor Kurven, vor anderen Autos und vor
 * dem Spieler (zu Fuß oder im Fahrzeug). Kein Three.js, kein DOM – in Spiel und
 * Tests identisch nutzbar.
 */

import { clamp, shortestAngleDelta } from './gtaFmPhysics.ts';

export interface GtaTrafficPoint {
  x: number;
  z: number;
}

export interface GtaTrafficRoute {
  id: string;
  name: string;
  waypoints: readonly GtaTrafficPoint[];
}

/**
 * Sechs Ringe auf dem Straßenraster, je Block eine Fahrtrichtung:
 * - Südring (z = 80/132, x = -80/80): Osten (z = 82) → Süden (x = 78) → Westen (z = 130) → Norden (x = -78) bzw. umgekehrt.
 * - Innenring Ost (x = 0..80, z = 0..80): Osten (z = 2) → Süden (x = 78) → Westen (z = 78) → Norden (x = 2) bzw. umgekehrt.
 * - Innenring West (x = -80..0, z = 0..80): Osten (z = 2) → Süden (x = -2) → Westen (z = 78) → Norden (x = -78) bzw. umgekehrt.
 * Alle Spuren liegen 2 m neben der Straßenmitte (rechte Fahrspur). Die parkenden
 * Autos stehen in Parkbuchten hinter dem Fahrbahnrand und blockieren keine Spur.
 */
export const GTA_TRAFFIC_ROUTES: readonly GtaTrafficRoute[] = [
  {
    id: 'south-ring-cw',
    name: 'Südring · im Uhrzeigersinn',
    waypoints: [
      { x: -78, z: 82 },
      { x: 78, z: 82 },
      { x: 78, z: 130 },
      { x: -78, z: 130 },
    ],
  },
  {
    id: 'south-ring-ccw',
    name: 'Südring · gegen den Uhrzeigersinn',
    waypoints: [
      { x: 82, z: 78 },
      { x: -82, z: 78 },
      { x: -82, z: 134 },
      { x: 82, z: 134 },
    ],
  },
  {
    id: 'inner-east-cw',
    name: 'Innenring Ost · im Uhrzeigersinn',
    waypoints: [
      { x: 2, z: 2 },
      { x: 78, z: 2 },
      { x: 78, z: 78 },
      { x: 2, z: 78 },
    ],
  },
  {
    id: 'inner-east-ccw',
    name: 'Innenring Ost · gegen den Uhrzeigersinn',
    waypoints: [
      { x: 82, z: -2 },
      { x: -2, z: -2 },
      { x: -2, z: 82 },
      { x: 82, z: 82 },
    ],
  },
  {
    id: 'inner-west-cw',
    name: 'Innenring West · im Uhrzeigersinn',
    waypoints: [
      { x: -78, z: 2 },
      { x: -2, z: 2 },
      { x: -2, z: 78 },
      { x: -78, z: 78 },
    ],
  },
  {
    id: 'inner-west-ccw',
    name: 'Innenring West · gegen den Uhrzeigersinn',
    waypoints: [
      { x: -82, z: -2 },
      { x: -82, z: 82 },
      { x: 2, z: 82 },
      { x: 2, z: -2 },
    ],
  },
];

export interface GtaTrafficCar {
  id: string;
  routeIndex: number;
  waypointIndex: number;
  x: number;
  z: number;
  yaw: number;
  /** Aktuelle Geschwindigkeit in m/s. */
  speed: number;
  /** Wunschgeschwindigkeit auf freier Strecke in m/s. */
  cruiseSpeed: number;
  colorHex: number;
  /** Schlüssel in GTA_CAR_MODEL_FILES (z. B. 'car-2'). */
  modelKey: string;
  /** true, wenn das Auto im letzten Step gebremst hat (Auto/Spieler im Weg). */
  blocked: boolean;
}

export interface GtaTrafficObstacle {
  x: number;
  z: number;
  /** Zusätzlicher Sicherheitsabstand (Spielerauto ~1.3, Fußgänger ~0.5). */
  radius?: number;
}

export interface GtaTrafficCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

interface GtaTrafficSeed {
  routeIndex: number;
  segmentIndex: number;
  progress: number;
  colorHex: number;
  modelKey: string;
  cruiseSpeed: number;
}

/**
 * Feste Startaufstellung: erst ein Auto je Ring (Low-Spec), dann das zweite je Ring.
 * So ist auf jeder Grafikstufe jeder Ring (inkl. x = 0 und z = 0) befahren.
 */
export const GTA_TRAFFIC_SEEDS: readonly GtaTrafficSeed[] = [
  // Südring
  { routeIndex: 0, segmentIndex: 0, progress: 0.35, colorHex: 0xf43f5e, modelKey: 'car-2', cruiseSpeed: 8.5 },
  { routeIndex: 1, segmentIndex: 0, progress: 0.45, colorHex: 0x8b5cf6, modelKey: 'car-3', cruiseSpeed: 8.6 },
  // Innenringe (Straßen x = 0 und z = 0)
  { routeIndex: 2, segmentIndex: 0, progress: 0.55, colorHex: 0xfacc15, modelKey: 'car-4', cruiseSpeed: 8.0 },
  { routeIndex: 3, segmentIndex: 0, progress: 0.35, colorHex: 0x38bdf8, modelKey: 'car-7', cruiseSpeed: 8.4 },
  { routeIndex: 4, segmentIndex: 0, progress: 0.5, colorHex: 0xec4899, modelKey: 'car-1', cruiseSpeed: 8.3 },
  { routeIndex: 5, segmentIndex: 3, progress: 0.35, colorHex: 0x14b8a6, modelKey: 'car-6', cruiseSpeed: 8.7 },
  // Zweite Welle (Normal/High)
  { routeIndex: 0, segmentIndex: 2, progress: 0.25, colorHex: 0x22c55e, modelKey: 'car-5', cruiseSpeed: 9.0 },
  { routeIndex: 1, segmentIndex: 2, progress: 0.22, colorHex: 0xf59e0b, modelKey: 'car-2', cruiseSpeed: 9.2 },
  { routeIndex: 2, segmentIndex: 2, progress: 0.69, colorHex: 0x0ea5e9, modelKey: 'car-9', cruiseSpeed: 8.2 },
  { routeIndex: 3, segmentIndex: 2, progress: 0.57, colorHex: 0xdc2626, modelKey: 'car-5', cruiseSpeed: 8.8 },
  { routeIndex: 4, segmentIndex: 2, progress: 0.5, colorHex: 0xa855f7, modelKey: 'car-8', cruiseSpeed: 8.1 },
  { routeIndex: 5, segmentIndex: 1, progress: 0.39, colorHex: 0xf97316, modelKey: 'car-3', cruiseSpeed: 8.9 },
];

export const GTA_TRAFFIC_ACCELERATION = 4.2;
export const GTA_TRAFFIC_BRAKE = 8.5;
export const GTA_TRAFFIC_TURN_RATE = 2.1;
export const GTA_TRAFFIC_CORNER_SPEED = 5.2;
export const GTA_TRAFFIC_STOP_DISTANCE = 4.2;
export const GTA_TRAFFIC_CAR_HALF_LENGTH = 2.25;
export const GTA_TRAFFIC_CAR_HALF_WIDTH = 1.0;

/** Erzeugt die Verkehrsautos (deterministisch) entlang der Ringe. */
export function createGtaTrafficCars(count: number = GTA_TRAFFIC_SEEDS.length): GtaTrafficCar[] {
  const total = Math.max(0, Math.min(GTA_TRAFFIC_SEEDS.length, Math.floor(count)));
  const cars: GtaTrafficCar[] = [];
  for (let i = 0; i < total; i++) {
    const seed = GTA_TRAFFIC_SEEDS[i];
    const route = GTA_TRAFFIC_ROUTES[seed.routeIndex] ?? GTA_TRAFFIC_ROUTES[0];
    const n = route.waypoints.length;
    const from = route.waypoints[seed.segmentIndex % n];
    const to = route.waypoints[(seed.segmentIndex + 1) % n];
    const progress = clamp(seed.progress, 0, 1);
    const x = from.x + (to.x - from.x) * progress;
    const z = from.z + (to.z - from.z) * progress;
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    cars.push({
      id: `traffic-${i + 1}`,
      routeIndex: seed.routeIndex,
      waypointIndex: (seed.segmentIndex + 1) % n,
      x,
      z,
      yaw,
      speed: seed.cruiseSpeed * 0.6,
      cruiseSpeed: seed.cruiseSpeed,
      colorHex: seed.colorHex,
      modelKey: seed.modelKey,
      blocked: false,
    });
  }
  return cars;
}

/** Abstand eines Ziels vor dem Auto im Sichtkegel (null, wenn nicht im Weg). */
function aheadDistance(
  car: Pick<GtaTrafficCar, 'x' | 'z' | 'yaw'>,
  target: { x: number; z: number },
  lateralLimit: number,
  lookDistance: number,
): number | null {
  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  const rx = target.x - car.x;
  const rz = target.z - car.z;
  const forward = rx * fx + rz * fz;
  const lateral = rx * fz - rz * fx;
  if (forward <= 0 || forward >= lookDistance || Math.abs(lateral) >= lateralLimit) return null;
  return forward;
}

/**
 * Reiner Verkehrs-Step: bewegt alle Autos, bremst vor Kurven, anderen Autos
 * und Hindernissen (Spieler). `dt` ist die Frame-Zeit in Sekunden.
 */
export function stepGtaTraffic(
  cars: readonly GtaTrafficCar[],
  dt: number,
  obstacles: readonly GtaTrafficObstacle[] = [],
): GtaTrafficCar[] {
  const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;
  if (safeDt === 0) return cars.map((car) => ({ ...car, blocked: false }));

  return cars.map((car) => {
    const route = GTA_TRAFFIC_ROUTES[car.routeIndex] ?? GTA_TRAFFIC_ROUTES[0];
    const n = route.waypoints.length;
    let waypointIndex = ((car.waypointIndex % n) + n) % n;
    let waypoint = route.waypoints[waypointIndex];
    let dx = waypoint.x - car.x;
    let dz = waypoint.z - car.z;
    let distance = Math.hypot(dx, dz);
    if (distance < 2.2) {
      waypointIndex = (waypointIndex + 1) % n;
      waypoint = route.waypoints[waypointIndex];
      dx = waypoint.x - car.x;
      dz = waypoint.z - car.z;
      distance = Math.hypot(dx, dz);
    }

    const desiredYaw = Math.atan2(dx, dz);
    const yawDiff = shortestAngleDelta(car.yaw, desiredYaw);
    const yaw = car.yaw + clamp(yawDiff, -GTA_TRAFFIC_TURN_RATE * safeDt, GTA_TRAFFIC_TURN_RATE * safeDt);

    let targetSpeed = car.cruiseSpeed;

    // In engen Kurven und beim Einlenken vom Gas gehen.
    const headingFactor = Math.max(0, 1 - Math.abs(yawDiff) / 1.1);
    targetSpeed = Math.min(
      targetSpeed,
      3.4 + (car.cruiseSpeed - 3.4) * Math.max(0.2, headingFactor),
    );
    const nextWaypoint = route.waypoints[(waypointIndex + 1) % n];
    const segmentYaw = Math.atan2(dx, dz);
    const nextSegmentYaw = Math.atan2(nextWaypoint.x - waypoint.x, nextWaypoint.z - waypoint.z);
    const cornerTurn = Math.abs(shortestAngleDelta(segmentYaw, nextSegmentYaw));
    if (cornerTurn > 0.5) {
      const cornerDistance = Math.max(0, distance - 2.2);
      targetSpeed = Math.min(
        targetSpeed,
        GTA_TRAFFIC_CORNER_SPEED + cornerDistance * (car.cruiseSpeed - GTA_TRAFFIC_CORNER_SPEED) * 0.12,
      );
    }

    // Hindernisse (Spieler) und andere Autos im Sichtkegel.
    let blocked = false;
    for (const obstacle of obstacles) {
      const radius = Math.max(0, obstacle.radius ?? 0.5);
      const forward = aheadDistance(car, obstacle, 1.7 + radius, 12 + radius);
      if (forward === null) continue;
      const gap = forward - (GTA_TRAFFIC_STOP_DISTANCE + radius);
      targetSpeed = Math.min(targetSpeed, Math.max(0, gap * 1.6));
      if (forward < GTA_TRAFFIC_STOP_DISTANCE + radius + 6) blocked = true;
    }
    for (const other of cars) {
      if (other.id === car.id) continue;
      const forward = aheadDistance(car, other, 1.9, 10);
      if (forward === null) continue;
      const gap = forward - 5.2;
      targetSpeed = Math.min(targetSpeed, Math.max(0, gap * 1.6));
      if (forward < 8) blocked = true;
    }
    targetSpeed = Math.max(0, targetSpeed);

    const speed =
      car.speed < targetSpeed
        ? Math.min(targetSpeed, car.speed + GTA_TRAFFIC_ACCELERATION * safeDt)
        : Math.max(targetSpeed, car.speed - GTA_TRAFFIC_BRAKE * safeDt);

    const x = car.x + Math.sin(yaw) * speed * safeDt;
    const z = car.z + Math.cos(yaw) * speed * safeDt;
    return { ...car, waypointIndex, x, z, yaw, speed, blocked };
  });
}

/** Achsenparallele Kollider der Verkehrsautos für die Spielerfahrzeug-Physik. */
export function getGtaTrafficColliders(cars: readonly GtaTrafficCar[]): GtaTrafficCollider[] {
  return cars.map((car) => {
    const sin = Math.abs(Math.sin(car.yaw));
    const cos = Math.abs(Math.cos(car.yaw));
    const extentX = sin * GTA_TRAFFIC_CAR_HALF_LENGTH + cos * GTA_TRAFFIC_CAR_HALF_WIDTH;
    const extentZ = cos * GTA_TRAFFIC_CAR_HALF_LENGTH + sin * GTA_TRAFFIC_CAR_HALF_WIDTH;
    return {
      id: car.id,
      minX: car.x - extentX,
      maxX: car.x + extentX,
      minZ: car.z - extentZ,
      maxZ: car.z + extentZ,
      height: 1.5,
    };
  });
}
