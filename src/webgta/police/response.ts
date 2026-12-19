/**
 * Fahndungs-Ausbau (rein rechnerisch, testbar):
 * - Reifenstachel (Strassensperre)
 * - Motorrad-Polizei, schwer bewaffnete Beamte ab 3 Sternen, SWAT ab 4 Sternen
 * - Straßensperren: Durchbrechen per Auto oder vorbei zu Fuß
 * - realistische Sicht: dunkle Ecken, Dächer, Gebäude, Tunnel, Fahrzeugwechsel, Verkleidung
 */

export type OfficerLoadout = 'pistol' | 'shotgun' | 'smg' | 'swat';

export interface OfficerGear {
  loadout: OfficerLoadout;
  /** Schutzweste reduziert Schaden (mehr Leben). */
  vest: boolean;
  helmet: boolean;
  shield: boolean;
  /** Maximale Gesundheit des Beamten. */
  health: number;
}

/** Schwer bewaffnete Beamte (Schrotflinte/SMG + Weste) kommen ab dieser Stufe. */
export const HEAVY_OFFICER_FROM_LEVEL = 3;
/** SWAT-Team mit Van kommt ab dieser Stufe (ab 4 Sternen). */
export const SWAT_FROM_LEVEL = 4;

/** Reguläre Beamte: ab 3 Sternen schwer bewaffnet (Schrotflinte/SMG), sonst Pistole. */
export function officerLoadout(level: number, index = 0): OfficerLoadout {
  if (level >= HEAVY_OFFICER_FROM_LEVEL) return index % 2 === 0 ? 'shotgun' : 'smg';
  return 'pistol';
}

/** Ausrüstung des SWAT-Teams: Weste, Helm, Schild und Sturmgewehr (mehr Treffer nötig). */
export function swatGear(): OfficerGear {
  return { loadout: 'swat', vest: true, helmet: true, shield: true, health: 150 };
}

export function officerGear(level: number, index = 0): OfficerGear {
  const loadout = officerLoadout(level, index);
  if (loadout === 'shotgun' || loadout === 'smg') {
    return { loadout, vest: true, helmet: false, shield: false, health: 120 };
  }
  return { loadout, vest: false, helmet: false, shield: false, health: 80 };
}

/** Ab welcher Sternstufe SWAT ausrückt (Low-Preset: gleiche Stufe, kleineres Team). */
export function swatShouldDeploy(level: number, _preset = 'high'): boolean {
  return Number.isFinite(level) && level >= SWAT_FROM_LEVEL;
}

/** Teamgröße des SWAT-Teams im Van (Low: 2, sonst 4). */
export function swatTeamSize(preset = 'high'): number {
  return preset === 'low' ? 2 : 4;
}

/** Motorrad-Polizei je Sternstufe (Index 0..5). */
export function motorcyclesForLevel(level: number, preset = 'high'): number {
  const safe = Math.max(0, Math.min(5, Math.round(Number.isFinite(level) ? level : 0)));
  const table = preset === 'low' ? [0, 0, 0, 1, 1, 1] : [0, 0, 1, 1, 2, 2];
  return table[safe] ?? 0;
}

/** Strassen-Sperren je Sternstufe (Index 0..5) – ergänzt die bestehende Tabelle. */
export function roadblocksForLevel(level: number, preset = 'high'): number {
  const safe = Math.max(0, Math.min(5, Math.round(Number.isFinite(level) ? level : 0)));
  const table = preset === 'low' ? [0, 0, 0, 1, 1, 1] : [0, 0, 0, 1, 1, 2];
  return table[safe] ?? 0;
}

// ------------------------------------------------------------ Straßensperre durchbrechen

/** Ab diesem Tempo (m/s, ~22 km/h) durchbricht das Spielerauto eine Straßensperre. */
export const ROADBLOCK_BREAK_SPEED = 6;

export interface RoadblockImpact {
  /** true = Sperre durchbrochen, das blockierende Auto wird zur Seite geschleudert. */
  breaks: boolean;
  /** Schaden am Spielerauto. */
  playerDamage: number;
  /** Schaden am blockierenden Polizeiauto. */
  carDamage: number;
}

/** Schaden und Wirkung, wenn das Spielerauto auf ein Sperrfahrzeug trifft. */
export function roadblockImpact(playerSpeed: number): RoadblockImpact {
  const speed = Math.max(0, Number.isFinite(playerSpeed) ? playerSpeed : 0);
  if (speed < ROADBLOCK_BREAK_SPEED) {
    return { breaks: false, playerDamage: 4, carDamage: 8 };
  }
  return {
    breaks: true,
    playerDamage: Math.round(10 + speed * 1.1),
    carDamage: Math.round(35 + speed * 1.5),
  };
}

// ------------------------------------------------------------ Reifenstachel

export interface SpikeStrip {
  x: number;
  z: number;
  /** Richtung quer über die Fahrbahn (Einheitsvektor). */
  dirX: number;
  dirZ: number;
  /** Halbe Breite der Stachelleiste in Metern. */
  halfLength: number;
  active: boolean;
}

export const SPIKE_STRIP_HALF_LENGTH = 4.2;
export const SPIKE_HIT_RADIUS = 1.9;
/** Ab diesem Tempo (m/s) greifen die Stacheln. */
export const SPIKE_MIN_SPEED = 3;

/** Abstand eines Punktes zu einer Strecke (2D). */
export function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-9) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

/** Fährt ein Fahrzeug über die aktive Stachelleiste? */
export function vehicleHitsSpikeStrip(
  strip: SpikeStrip,
  x: number,
  z: number,
  heading: number,
  halfWidth: number,
  halfLength: number,
  speed: number,
): boolean {
  if (!strip.active) return false;
  if (!Number.isFinite(speed) || speed < SPIKE_MIN_SPEED) return false;
  const ax = strip.x - strip.dirX * strip.halfLength;
  const az = strip.z - strip.dirZ * strip.halfLength;
  const bx = strip.x + strip.dirX * strip.halfLength;
  const bz = strip.z + strip.dirZ * strip.halfLength;
  const dist = distanceToSegment(x, z, ax, az, bx, bz);
  // Fahrzeuglänge zählt entlang der Fahrtrichtung: großzügiger Radius aus Breite + halber Länge.
  const reach = Math.max(halfWidth + 0.5, Math.min(halfLength * 0.9, SPIKE_HIT_RADIUS));
  void heading;
  return dist <= reach;
}

/** Welche Reifen werden platt (Index-Bits 1=fl, 2=fr, 4=rl, 8=rr)? */
export function spikeFlatMask(currentMask: number, count = 2, random: () => number = Math.random): number {
  let mask = currentMask & 15;
  let added = 0;
  // Bevorzugt Vorderreifen (1, 2), danach Hinterreifen (4, 8).
  const order = random() < 0.5 ? [1, 2, 4, 8] : [2, 1, 4, 8];
  for (const bit of order) {
    if (added >= count) break;
    if ((mask & bit) !== 0) continue;
    mask |= bit;
    added += 1;
  }
  return mask;
}

// ------------------------------------------------------------ Sicht / Verstecken

export interface StealthInput {
  crouching: boolean;
  inCover: boolean;
  /** Spieler ist in einem Gebäude (Innenraum). */
  inBuilding: boolean;
  /** Spieler ist in einem Tunnel / unterirdisch (z. B. U-Bahn). */
  inTunnel?: boolean;
  /** Spieler steht auf einem Dach (deutlich über dem Boden). */
  onRoof: boolean;
  /** Nachtfaktor 0..1. */
  night: number;
  /** Dunkle Ecke (nachts, abseits von Laternen/Straßenmitte, nah an Gebäuden). */
  darkSpot: boolean;
  /** Restzeit Verkleidung/Umlackierung in Sekunden. */
  disguiseSec: number;
  /** Restzeit nach Fahrzeugwechsel in Sekunden (neues Auto = kurz unerkannt). */
  vehicleSwitchSec: number;
  inVehicle: boolean;
}

export interface StealthResult {
  /** Sichtweiten-Faktor für Sichtkegel (kleiner = schwerer zu sehen). */
  multiplier: number;
  /** Für Bodeneinheiten komplett unsichtbar. */
  hiddenFromGround: boolean;
  /** Sichtweiten-Faktor des Helikopters (Dach hilft weniger als Gebäude). */
  heliMultiplier: number;
  reasons: string[];
}

/** Berechnet, wie gut der Spieler gerade versteckt ist. */
export function computeStealth(input: StealthInput): StealthResult {
  const reasons: string[] = [];
  if (input.inBuilding) {
    return { multiplier: 0, hiddenFromGround: true, heliMultiplier: 0, reasons: ['Gebäude'] };
  }
  if (input.inTunnel) {
    return { multiplier: 0, hiddenFromGround: true, heliMultiplier: 0, reasons: ['Tunnel'] };
  }
  let mult = 1;
  let heli = 1;
  if (input.onRoof && !input.inVehicle) {
    reasons.push('Dach');
    return { multiplier: 0, hiddenFromGround: true, heliMultiplier: 0.55, reasons };
  }
  if (input.darkSpot && input.night >= 0.35) {
    mult *= input.crouching ? 0.42 : 0.58;
    heli *= 0.85;
    reasons.push('Dunkle Ecke');
  }
  if (input.inCover && !input.inVehicle) {
    mult *= 0.72;
    reasons.push('Deckung');
  }
  if (input.crouching && !input.inVehicle) {
    mult *= 0.78;
    reasons.push('Geduckt');
  }
  if (input.disguiseSec > 0) {
    mult *= input.inVehicle ? 0.5 : 0.65;
    heli *= 0.6;
    reasons.push('Verkleidet');
  }
  if (input.vehicleSwitchSec > 0 && input.inVehicle) {
    mult *= 0.5;
    heli *= 0.6;
    reasons.push('Fahrzeugwechsel');
  }
  return {
    multiplier: Math.max(0.15, Math.min(1.25, mult)),
    hiddenFromGround: false,
    heliMultiplier: Math.max(0.2, Math.min(1.1, heli)),
    reasons,
  };
}
