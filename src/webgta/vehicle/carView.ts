import type { VehicleSpec } from './vehicleData';

/**
 * Reine Rechen-Helfer für die Fahrzeug-Ansicht (außen/innen).
 * Ohne Three/DOM-Abhängigkeit und damit direkt testbar.
 */

export interface InteriorEye {
  x: number;
  y: number;
  z: number;
}

/** Augpunkt der Innenansicht lokal im Auto (Fahrerseite, leicht hinter dem Lenkrad). */
export function interiorEyeOffset(spec: Pick<VehicleSpec, 'halfWidth' | 'halfLength' | 'height'>): InteriorEye {
  return {
    x: spec.halfWidth * 0.42,
    y: spec.height * 0.76,
    z: -spec.halfLength * 0.02,
  };
}

/** Augpunkt der Innenansicht in Weltkoordinaten. */
export function interiorEyePoint(
  spec: Pick<VehicleSpec, 'halfWidth' | 'halfLength' | 'height'>,
  x: number,
  z: number,
  heading: number,
): InteriorEye {
  const off = interiorEyeOffset(spec);
  const sinH = Math.sin(heading);
  const cosH = Math.cos(heading);
  return { x: x + off.x * cosH + off.z * sinH, y: off.y, z: z - off.x * sinH + off.z * cosH };
}

/** Lenkrad-Drehwinkel (Radiant) aus dem Lenkeinschlag. */
export function steeringWheelAngle(steer: number): number {
  const clamped = Math.max(-0.8, Math.min(0.8, Number.isFinite(steer) ? steer : 0));
  return clamped === 0 ? 0 : -clamped * 2.4;
}

/** Dezente Blickdrehung in der Innenansicht (folgt der Lenkung). */
export function interiorLookYaw(steer: number): number {
  const norm = Math.max(-1, Math.min(1, (Number.isFinite(steer) ? steer : 0) / 0.58));
  return norm * 0.11;
}

/** Innenansicht nur am aktiven Spielerauto und nicht im Fotomodus rendern. */
export function shouldRenderInterior(isPlayerVehicle: boolean, interiorView: boolean, photoMode: boolean): boolean {
  return isPlayerVehicle && interiorView && !photoMode;
}
