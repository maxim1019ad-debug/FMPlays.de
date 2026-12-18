import { WATERLINE_Z, WATER_LEVEL, WORLD_HALF, isOnPier } from '../world/cityPlan';

/**
 * Reine Wasser-, Schwimm- und Tauchlogik (ohne Three/DOM, testbar).
 * Wasserflaeche in Neon Bay: Lagunenbucht (Suedost) und Hafen (Eisenkai, Suedwest)
 * liegen beide suedlich der Wasserlinie z > 720 (ausser den Stegen).
 */
export const WATER_TUNING = {
  surfaceY: WATER_LEVEL,
  waterlineZ: WATERLINE_Z,
  worldHalf: WORLD_HALF,
  /** Wassertiefe bis zum Grund (Meter). */
  seabedDepth: 2.8,
  /** Fusstiefe unter der Oberflaeche beim Schwimmen an der Oberflaeche. */
  floatFeetBelow: 1.15,
  /** Fusstiefe beim Tauchen. */
  diveFeetBelow: 2.45,
  /** Wie schnell der Koerper beim Ab-/Auftauchen nachzieht. */
  verticalResponse: 5.5,
  swimSpeed: 2.5,
  swimSprintSpeed: 3.7,
  /** Ausdauerverbrauch pro Sekunde beim Schwimmen (Basis / Sprint). */
  swimStaminaDrain: 3.5,
  swimSprintDrain: 11,
  minStaminaToSprint: 6,
  /** Sauerstoff 0..100. */
  oxygenMax: 100,
  oxygenDrain: 9,
  oxygenRefill: 30,
  /** Schaden pro Sekunde, wenn der Sauerstoff leer ist und der Kopf unter Wasser ist. */
  drownDamagePerSec: 8,
  /** So oft wird der Erstickungsschaden angewendet (Sekunden). */
  drownTickInterval: 0.5,
  /** Wie hoch ueber der Wasseroberflaeche man an Land klettern kann (Meter). */
  climbReach: 1.15,
};

/** Ist (x, z) in der Wasserflaeche (Bucht/Hafen, nicht auf einem Steg)? */
export function isWaterAt(x: number, z: number): boolean {
  if (Math.abs(x) > WATER_TUNING.worldHalf) return false;
  if (z <= WATER_TUNING.waterlineZ + 0.25) return false;
  if (isOnPier(x, z)) return false;
  return true;
}

/** Wasseroberflaeche (Welt-Y). */
export function waterSurfaceY(): number {
  return WATER_TUNING.surfaceY;
}

/** Ziel-Fusshoehe im Wasser: an der Oberflaeche treiben oder abgetaucht. */
export function swimTargetFeetY(underwater: boolean, surfaceY = WATER_TUNING.surfaceY): number {
  return surfaceY - (underwater ? WATER_TUNING.diveFeetBelow : WATER_TUNING.floatFeetBelow);
}

/** Ist der Kopf (Augenhoehe) unter der Wasseroberflaeche? */
export function isHeadUnderwater(feetY: number, eyeHeight: number, surfaceY = WATER_TUNING.surfaceY): boolean {
  return feetY + eyeHeight < surfaceY - 0.03;
}

export interface OxygenStep {
  oxygen: number;
  /** Schaden in diesem Schritt (nur wenn Sauerstoff auf 0 und Kopf unter Wasser). */
  damage: number;
}

/** Sauerstoff pro Schritt: unter Wasser verbrauchen, an der Oberflaeche auffuellen. */
export function stepOxygen(
  oxygen: number,
  underwater: boolean,
  dt: number,
  surfaceY = WATER_TUNING.surfaceY,
): OxygenStep {
  void surfaceY;
  const step = Math.max(0, Math.min(dt, 0.1));
  if (underwater) {
    const next = Math.max(0, oxygen - WATER_TUNING.oxygenDrain * step);
    const damage = next <= 0 ? WATER_TUNING.drownDamagePerSec * step : 0;
    return { oxygen: next, damage };
  }
  return {
    oxygen: Math.min(WATER_TUNING.oxygenMax, oxygen + WATER_TUNING.oxygenRefill * step),
    damage: 0,
  };
}
