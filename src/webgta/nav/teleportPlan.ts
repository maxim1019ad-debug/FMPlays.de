import type { NavTarget, NavTargetStart } from './navTypes';

/**
 * Reine Teleport-Planung für den Story-Modus (ohne Three/DOM, testbar).
 * Teleportiert immer an den START der aktuellen Mission bzw. des Story-Beats
 * (`target.start`), nie an das Ziel oder einen Checkpoint.
 */

export type TeleportMode = 'foot' | 'vehicle';

export interface TeleportPlan {
  mode: TeleportMode;
  x: number;
  z: number;
  /** Blick-/Fahrtrichtung am Start (Bogenmaß, 0 = +z). */
  heading: number;
  /** Fahrzeug-Spec, falls mode = 'vehicle'. */
  vehicleSpecId: string | null;
  /** Bestehendes Fahrzeug, das benutzt werden soll (z. B. Vipera RS). */
  vehicleId: string | null;
  /** Anzeigename des Startpunkts für Hinweise. */
  label: string;
}

export const DEFAULT_TELEPORT_VEHICLE = 'kestrel240';

export interface TeleportOrigin {
  x: number;
  z: number;
  heading: number;
}

interface ResolvedStart {
  x: number;
  z: number;
  requiresVehicle: boolean;
  vehicleSpecId: string | null;
  vehicleId: string | null;
  heading: number | null;
  label: string;
}

function resolveStart(target: NavTarget): ResolvedStart {
  const start: NavTargetStart | undefined = target.start;
  if (start) {
    return {
      x: start.x,
      z: start.z,
      requiresVehicle: start.requiresVehicle,
      vehicleSpecId: start.vehicleSpecId ?? null,
      vehicleId: start.vehicleId ?? null,
      heading: typeof start.heading === 'number' && Number.isFinite(start.heading) ? start.heading : null,
      label: start.label ?? target.label,
    };
  }
  // Ohne separaten Startpunkt ist das Ziel selbst der Start (z. B. Kapitelanker).
  return {
    x: target.x,
    z: target.z,
    requiresVehicle: target.requiresVehicle,
    vehicleSpecId: target.vehicleSpecId ?? null,
    vehicleId: target.vehicleId ?? null,
    heading: null,
    label: target.label,
  };
}

function approachHeading(start: ResolvedStart, from: TeleportOrigin): number {
  const dx = start.x - from.x;
  const dz = start.z - from.z;
  if (Math.hypot(dx, dz) < 0.5) return Number.isFinite(from.heading) ? from.heading : 0;
  return Math.atan2(dx, dz);
}

/**
 * Teleport-Plan zum Start:
 * - Fahr-Missionen (Start mit requiresVehicle): passendes Fahrzeug am Missionsstart, Spieler sitzt drin.
 * - Fuß-Missionen / Kapitelstart: Spieler steht am Startpunkt und schaut in Start-/Ankunftsrichtung.
 */
export function planTeleport(target: NavTarget, from: TeleportOrigin): TeleportPlan {
  const start = resolveStart(target);
  const heading = start.heading ?? approachHeading(start, from);
  if (start.requiresVehicle) {
    return {
      mode: 'vehicle',
      x: start.x,
      z: start.z,
      heading,
      vehicleSpecId: start.vehicleSpecId ?? DEFAULT_TELEPORT_VEHICLE,
      vehicleId: start.vehicleId,
      label: start.label,
    };
  }
  return {
    mode: 'foot',
    x: start.x,
    z: start.z,
    heading,
    vehicleSpecId: null,
    vehicleId: null,
    label: start.label,
  };
}
