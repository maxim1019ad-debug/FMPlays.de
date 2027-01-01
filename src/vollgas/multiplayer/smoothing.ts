/**
 * Vollgas v1.31: Positionsdaten aus dem Netz prüfen und weich zwischenwerten.
 * Reine Mathematik ohne DOM/Three.js, damit Tests und Engine dieselbe Logik nutzen.
 */
import { WORLD_RADIUS } from '../shared/constants.ts';
import { parseVehicleId, type VehicleId } from '../sim/vehicles.ts';

export interface NetVehiclePosition {
  x: number;
  z: number;
  yaw: number;
  vehicleId: VehicleId;
  paint: number | null;
  speed: number;
  brake: boolean;
  seenAt: number;
}

export interface RemoteRenderPlayer {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
  yaw: number;
  vehicleId: VehicleId;
  paint: number | null;
  speed: number;
  brake: boolean;
}

export interface Pose {
  x: number;
  z: number;
  yaw: number;
}

/** Winkel auf -π..π bringen. */
export function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Kürzester Winkelunterschied von a nach b (-π..π). */
export function angleDelta(a: number, b: number): number {
  return normalizeAngle(b - a);
}

export function lerpAngle(a: number, b: number, t: number): number {
  return normalizeAngle(a + angleDelta(a, b) * t);
}

/** Positionsdaten aus dem Netz prüfen und begrenzen; ungültige Werte werden verworfen. */
export function sanitizeVehiclePosition(raw: unknown, id: string, now: number = Date.now()): NetVehiclePosition | null {
  if (!raw || typeof raw !== 'object' || id.length === 0 || id.length > 80) return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.x !== 'number' || typeof p.z !== 'number' || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return null;
  const x = Math.max(-WORLD_RADIUS, Math.min(WORLD_RADIUS, p.x));
  const z = Math.max(-WORLD_RADIUS, Math.min(WORLD_RADIUS, p.z));
  const yaw = typeof p.yaw === 'number' && Number.isFinite(p.yaw) ? normalizeAngle(p.yaw) : 0;
  const vehicleId = parseVehicleId(typeof p.vehicleId === 'string' ? p.vehicleId : null, 'rally');
  const paint =
    typeof p.paint === 'number' && Number.isFinite(p.paint)
      ? Math.max(0, Math.min(0xffffff, Math.floor(p.paint)))
      : null;
  const speed = typeof p.speed === 'number' && Number.isFinite(p.speed) ? Math.max(0, Math.min(120, p.speed)) : 0;
  return {
    x,
    z,
    yaw,
    vehicleId,
    paint,
    speed,
    brake: p.brake === true,
    seenAt: now,
  };
}

/**
 * Weiche Zwischenwerte: exponentiell zum Ziel, abhängig von der Bildzeit.
 * Sehr große Sprünge (Respawn, erster Kontakt) werden direkt übernommen,
 * damit ein Fahrzeug nicht quer über die Karte gleitet.
 */
export function smoothPose(current: Pose | null, target: Pose, dt: number, rate = 10, snapDistance = 35): Pose {
  const tx = Number.isFinite(target.x) ? target.x : 0;
  const tz = Number.isFinite(target.z) ? target.z : 0;
  const tyaw = normalizeAngle(target.yaw);
  if (!current) return { x: tx, z: tz, yaw: tyaw };
  const dx = tx - current.x;
  const dz = tz - current.z;
  if (Math.hypot(dx, dz) > snapDistance) return { x: tx, z: tz, yaw: tyaw };
  const step = Math.max(0, Math.min(0.25, dt));
  const alpha = 1 - Math.exp(-Math.max(0.1, rate) * step);
  return {
    x: current.x + dx * alpha,
    z: current.z + dz * alpha,
    yaw: lerpAngle(current.yaw, tyaw, alpha),
  };
}

/** Prüft, ob die gerade Strecke zwischen zwei Punkten eine Wand kreuzt. */
export function segmentBlocked(
  from: Pose,
  to: Pose,
  isBlocked: (x: number, z: number) => boolean,
  step = 2,
): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.01) return isBlocked(to.x, to.z);
  const safeStep = Math.max(0.5, step);
  const samples = Math.min(80, Math.max(1, Math.ceil(distance / safeStep)));
  for (let i = 1; i <= samples; i += 1) {
    const t = i / samples;
    if (isBlocked(from.x + dx * t, from.z + dz * t)) return true;
  }
  return false;
}
