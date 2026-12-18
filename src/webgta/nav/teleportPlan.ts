import type { NavTarget } from './navTypes';

/**
 * Reine Teleport-Planung für den Story-Modus (ohne Three/DOM, testbar).
 * Entscheidet, ob der Spieler zu Fuß oder im passenden Fahrzeug ankommt,
 * an welchem Punkt er landet und in welche Richtung er schaut.
 */

export type TeleportMode = 'foot' | 'vehicle';

export interface TeleportPlan {
  mode: TeleportMode;
  x: number;
  z: number;
  /** Blick-/Fahrtrichtung am Ziel (Bogenmaß, 0 = +z). */
  heading: number;
  /** Fahrzeug-Spec, falls mode = 'vehicle'. */
  vehicleSpecId: string | null;
  /** Bestehendes Fahrzeug, das benutzt werden soll (z. B. Vipera RS). */
  vehicleId: string | null;
}

export const DEFAULT_TELEPORT_VEHICLE = 'kestrel240';

export interface TeleportOrigin {
  x: number;
  z: number;
  heading: number;
}

function approachHeading(target: NavTarget, from: TeleportOrigin): number {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  if (Math.hypot(dx, dz) < 0.5) return Number.isFinite(from.heading) ? from.heading : 0;
  return Math.atan2(dx, dz);
}

/**
 * Teleport-Plan:
 * - Fahrziel (requiresVehicle): passendes Fahrzeug direkt am Ziel, Spieler sitzt drin.
 * - Fußziel: Spieler steht direkt am Ziel und schaut in Ankunftsrichtung (zum Ziel hin).
 */
export function planTeleport(target: NavTarget, from: TeleportOrigin): TeleportPlan {
  const heading = approachHeading(target, from);
  if (target.requiresVehicle) {
    return {
      mode: 'vehicle',
      x: target.x,
      z: target.z,
      heading,
      vehicleSpecId: target.vehicleSpecId ?? DEFAULT_TELEPORT_VEHICLE,
      vehicleId: target.vehicleId ?? null,
    };
  }
  return {
    mode: 'foot',
    x: target.x,
    z: target.z,
    heading,
    vehicleSpecId: null,
    vehicleId: null,
  };
}
