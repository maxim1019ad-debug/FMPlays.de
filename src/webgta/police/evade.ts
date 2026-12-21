import { wrapAngle } from './policeAI';
import { searchRadiusForLevel } from './gtaSearch';

/**
 * Flucht- und Sicht-Logik der Fahndung (rein rechnerisch, ohne Three/DOM):
 * - Sichtkegel: Einheiten sehen den Spieler nur im Kegel (oder ganz nah).
 * - Flucht durch schnelles Wegfahren: aus Sicht + weit weg + schnell → Hitze sinkt schneller.
 * - Helikopter (ab hoher Stufe): hält die Fahndung oben, solange er in der Luft ist und der
 *   Spieler nicht untergetaucht ist. Schnelles Wegfahren hilft dann nicht. Erst Untertauchen
 *   (Gebäude, Deckung, Tunnel) lässt die Suche wieder sinken.
 */

export interface SightUnit {
  x: number;
  z: number;
  heading: number;
  /** Halber Öffnungswinkel des Sichtkegels in Radiant. */
  halfAngle: number;
  /** Sichtweite in Metern. */
  range: number;
  /** Immer sichtbar, wenn näher als dieser Abstand (z. B. 7 m). */
  closeRange?: number;
}

/** Sieht eine Einheit (Auto, Beamter) den Spieler? Ducken/Sprinten ändert die Weite über `stealth`. */
export function unitSeesPlayer(unit: SightUnit, px: number, pz: number, stealth = 1): boolean {
  const dx = px - unit.x;
  const dz = pz - unit.z;
  const dist = Math.hypot(dx, dz);
  const range = unit.range * Math.max(0.3, stealth);
  if (dist > range) return false;
  const close = (unit.closeRange ?? 7) * Math.max(0.3, stealth);
  if (dist <= close) return true;
  if (dist < 0.001) return true;
  const angle = Math.atan2(dx, dz);
  return Math.abs(wrapAngle(angle - unit.heading)) <= unit.halfAngle;
}

/** Fahndungsstufe, ab der der Polizeihelikopter kommt. */
export const HELI_FROM_LEVEL = 4;

/** Sichtweite/FOV der einzelnen Einheiten. */
export const CAR_SIGHT_HALF_ANGLE = 0.95;
export const OFFICER_SIGHT_HALF_ANGLE = 1.1;
export const HELI_SIGHT_RANGE = 62;

/** Ab dieser Geschwindigkeit (m/s, ~58 km/h) gilt Fahren als schnelle Flucht. */
export const EVADE_FAST_SPEED = 16;
/** Ab diesem Abstand zu allen Verfolgern (m) gilt man als weit weg. */
export const EVADE_FAST_DISTANCE = 60;

/** Sichtkontakt erhöht die Hitze langsam (Hitze-Punkte pro Sekunde). */
export const SIGHT_HEAT_RATE = 0.45;
/** Nur der Heli (ohne Bodeneinheit in Sicht) erhöht noch langsamer, treibt aber 4★ Richtung 5★. */
export const HELI_SIGHT_HEAT_RATE = 0.35;
/** Beschleunigter Abbau bei schneller Flucht ohne Heli (belohnt saubere Flucht). */
export const FAST_ESCAPE_COOL_MUL = 2.6;

export interface EvadeInput {
  /** Aktuelle Sterne 0..5. */
  level: number;
  /** Sieht eine Bodeneinheit (Auto/Beamter) den Spieler? */
  inSight: boolean;
  heliActive: boolean;
  /** Sieht der Heli den Spieler (nicht untergetaucht, in Reichweite)? */
  heliSeesPlayer: boolean;
  playerOnFoot: boolean;
  /** Spielertempo in m/s. */
  playerSpeed: number;
  /** Abstand zum nächsten Verfolger in m. */
  nearestPursuerDist: number;
  /** Untergetaucht (Gebäude, Deckung, Auto gewechselt)? */
  hidden: boolean;
}

export interface EvadePlan {
  /** true = Fahndung gilt als gesehen (Hitze kühlt nicht, Sichtkontakt erhöht Hitze). */
  inSightForWanted: boolean;
  /** Hitze-Punkte pro Sekunde durch Sichtkontakt (0 = keiner). */
  sightHeatRate: number;
  /** true = Ruhezeit wird festgehalten (Heli verfolgt). */
  holdCooldown: boolean;
  /** Faktor auf die Abkühlrate (schnelle Flucht). */
  coolRateMul: number;
  /** Schnelle Flucht aus Sicht ohne Heli erkannt. */
  fastEscape: boolean;
  /** Heli hält die Fahndung gerade oben. */
  heliHolds: boolean;
  /** Aktueller Fahndungsradius in Metern. */
  searchRadius: number;
  /** Alle Einheiten sind außerhalb des Fahndungsradius. */
  outOfSearchRadius: boolean;
}

export function planEvade(input: EvadeInput): EvadePlan {
  // v10.4: Solange ein Heli in der Luft ist und der Spieler nicht untergetaucht ist, bleibt die
  // Fahndung oben – auch in dem Moment, in dem der Heli den Spieler erst wieder sucht.
  const heliHolds = input.heliActive && !input.hidden && input.level >= HELI_FROM_LEVEL;
  const inSightForWanted = input.inSight || heliHolds;
  const searchRadius = searchRadiusForLevel(input.level);
  const outOfSearchRadius = input.level <= 0 || input.nearestPursuerDist >= Math.max(EVADE_FAST_DISTANCE, searchRadius);
  // Schnelles Wegfahren hilft nur, wenn kein Heli den Spieler im Blick hält und
  // der Spieler den Fahndungsradius verlassen hat.
  const fastEscape =
    !input.inSight &&
    !heliHolds &&
    !input.playerOnFoot &&
    input.playerSpeed >= EVADE_FAST_SPEED &&
    outOfSearchRadius;
  let sightHeatRate = 0;
  if (heliHolds) sightHeatRate = input.inSight ? SIGHT_HEAT_RATE : HELI_SIGHT_HEAT_RATE;
  else if (input.inSight) sightHeatRate = SIGHT_HEAT_RATE;
  return {
    inSightForWanted,
    sightHeatRate,
    holdCooldown: heliHolds,
    coolRateMul: fastEscape ? FAST_ESCAPE_COOL_MUL : 1,
    fastEscape,
    heliHolds,
    searchRadius,
    outOfSearchRadius,
  };
}
