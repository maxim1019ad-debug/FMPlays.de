/**
 * Reine Regeln für Polizisten zu Fuß (Aussteigen, Jagen, Sprinten, Schießen, Verhaften).
 * Ohne Three/DOM, damit sie testbar sind.
 */

export const OFFICER_RUN_SPEED = 5.2;
export const OFFICER_SPRINT_SPEED = 6.7;
export const OFFICER_STOP_DISTANCE = 2.4;
export const OFFICER_SHOOT_RANGE = 17;
export const OFFICER_MIN_SHOOT_DISTANCE = 3.4;
export const OFFICER_SHOOT_FROM_LEVEL = 2;
/** Sprint-Distanzfenster: nur über kurze Distanz sprinten. */
export const OFFICER_SPRINT_MAX_DIST = 16;
/** Sprint-Ausdauer: 1 = voll, hält ~3,2 s Sprint. */
export const OFFICER_SPRINT_DRAIN = 1 / 3.2;
export const OFFICER_STAMINA_REGEN = 0.32;

export interface OfficerMove {
  speed: number;
  sprinting: boolean;
  /** Ausdauer nach diesem Schritt (0..1). */
  stamina: number;
}

/** Wie schnell läuft ein Beamter bei diesem Abstand (Sprint nur kurz und mit Ausdauer)? */
export function stepOfficerMovement(
  dist: number,
  stamina: number,
  simple: boolean,
  dt: number,
): OfficerMove {
  const safeDt = Math.max(0, Math.min(dt, 0.25));
  const runSpeed = simple ? 4.8 : OFFICER_RUN_SPEED;
  const sprintSpeed = simple ? 6.0 : OFFICER_SPRINT_SPEED;
  let nextStamina = Math.max(0, Math.min(1, stamina));
  const wantsSprint = dist > OFFICER_STOP_DISTANCE + 2 && dist <= OFFICER_SPRINT_MAX_DIST && nextStamina > 0.12;
  if (wantsSprint) {
    nextStamina = Math.max(0, nextStamina - OFFICER_SPRINT_DRAIN * safeDt);
    return { speed: sprintSpeed, sprinting: true, stamina: nextStamina };
  }
  nextStamina = Math.min(1, nextStamina + OFFICER_STAMINA_REGEN * safeDt);
  return { speed: runSpeed, sprinting: false, stamina: nextStamina };
}

/** Schießt ein Beamter? Erst ab höherer Fahndung und nicht auf Tuchfühlung (sonst Verhaftung). */
export function shouldOfficerShoot(level: number, dist: number): boolean {
  return level >= OFFICER_SHOOT_FROM_LEVEL && dist <= OFFICER_SHOOT_RANGE && dist >= OFFICER_MIN_SHOOT_DISTANCE;
}

/** Anteil der Schüsse, die bei einem fahrenden Auto auf die Reifen gehen. */
export const OFFICER_TIRE_SHOT_CHANCE = 0.6;

/** Zielt der Beamte bei diesem Schuss auf die Reifen des Spielerautos? */
export function shouldOfficerShootTires(
  level: number,
  dist: number,
  playerInVehicle: boolean,
  random: () => number = Math.random,
): boolean {
  if (!playerInVehicle) return false;
  if (!shouldOfficerShoot(level, dist)) return false;
  return random() < OFFICER_TIRE_SHOT_CHANCE;
}

/** Bewaffnung der Polizei zu Fuß: ab 3 Sternen Schrotflinte, SMG und Sturmgewehr. */
export type OfficerWeaponId = 'pistol' | 'shotgun' | 'smg' | 'rifle';

export interface OfficerLoadout {
  weaponId: OfficerWeaponId;
  label: string;
  /** Faktor auf das Schussintervall (kleiner = schneller). */
  fireIntervalMul: number;
  damageMin: number;
  damageMax: number;
  pellets: number;
  /** Genauigkeits-Faktor auf die Trefferchance. */
  hitChanceMul: number;
  /** Abstand, ab dem der Beamte stehen bleibt und schießt. */
  stopDistance: number;
  /** Maximale Schussdistanz. */
  shootRange: number;
}

const OFFICER_LOADOUTS: Readonly<Record<OfficerWeaponId, OfficerLoadout>> = {
  pistol: { weaponId: 'pistol', label: 'Dienstpistole', fireIntervalMul: 1, damageMin: 5, damageMax: 9, pellets: 1, hitChanceMul: 1, stopDistance: OFFICER_STOP_DISTANCE, shootRange: OFFICER_SHOOT_RANGE },
  shotgun: { weaponId: 'shotgun', label: 'Schrotflinte', fireIntervalMul: 2.1, damageMin: 3, damageMax: 6, pellets: 4, hitChanceMul: 0.85, stopDistance: 2.6, shootRange: 12 },
  smg: { weaponId: 'smg', label: 'SMG', fireIntervalMul: 0.62, damageMin: 3, damageMax: 5, pellets: 1, hitChanceMul: 0.82, stopDistance: 3.6, shootRange: 15 },
  rifle: { weaponId: 'rifle', label: 'Sturmgewehr', fireIntervalMul: 1.15, damageMin: 5, damageMax: 9, pellets: 1, hitChanceMul: 1.05, stopDistance: 6.5, shootRange: OFFICER_SHOOT_RANGE + 7 },
};

/** Wählt die Bewaffnung eines Beamten nach Fahndungsstufe aus (ab 3 Sternen schwerere Waffen). */
export function officerWeaponForLevel(level: number, index: number): OfficerLoadout {
  if (level < 3) return OFFICER_LOADOUTS.pistol;
  const kind = ((index % 4) + 4) % 4;
  if (kind === 1) return OFFICER_LOADOUTS.shotgun;
  if (kind === 2) return OFFICER_LOADOUTS.smg;
  if (kind === 3) return OFFICER_LOADOUTS.rifle;
  return OFFICER_LOADOUTS.pistol;
}


/** Waffe passend zur Rolle des Beamten (response.ts: pistol/shotgun/smg/swat). SWAT führt das Sturmgewehr. */
export function officerWeaponForRole(role: 'pistol' | 'shotgun' | 'smg' | 'swat'): OfficerLoadout {
  if (role === 'shotgun') return OFFICER_LOADOUTS.shotgun;
  if (role === 'smg') return OFFICER_LOADOUTS.smg;
  if (role === 'swat') return OFFICER_LOADOUTS.rifle;
  return OFFICER_LOADOUTS.pistol;
}

export interface DeployInput {
  /** Verbleibende Beamte im Auto. */
  crew: number;
  carSpeed: number;
  /** Abstand Auto ↔ Spieler. */
  dist: number;
  playerOnFoot: boolean;
  /** Spieler bewegt sich zu Fuß schnell weg (Flucht). */
  playerFleeing: boolean;
  /** Spielerfahrzeug ist zerstört/blockiert und nicht mehr erreichbar. */
  playerVehicleDisabled?: boolean;
  /** Streifenwagen kommt seit einer Weile nicht näher (Stau, Sackgasse, Fußweg). */
  carStuck?: boolean;
  /** Spieler ist in ein Gebäude gerannt. */
  playerInBuilding?: boolean;
}

/** Steigt ein Beamter aus dem Streifenwagen aus? */
export function shouldDeployOfficer(input: DeployInput): boolean {
  if (input.crew <= 0) return false;
  // Das Auto muss (fast) stehen, sonst springt niemand bei Tempo 40 heraus.
  if (input.carSpeed > 3.5) return false;
  const maxDist = input.playerOnFoot || input.playerInBuilding
    ? 34
    : input.carStuck
      ? 44
      : input.playerVehicleDisabled
        ? 30
        : 18;
  if (input.dist > maxDist) return false;
  if (input.playerOnFoot || input.playerInBuilding || input.playerVehicleDisabled || input.carStuck) {
    return true;
  }
  return input.playerFleeing || input.dist < 12;
}

/**
 * Wählt eine Ausweichrichtung (links/rechts), wenn ein Beamter an einer Ecke hängen bleibt.
 * `canLeft`/`canRight` = freie Stelle links/rechts versetzt. Rückgabe: Richtungsvektor (normiert).
 */
export function chooseDetour(
  dx: number,
  dz: number,
  canLeft: boolean,
  canRight: boolean,
): { x: number; z: number } {
  const len = Math.hypot(dx, dz);
  const ux = len > 0.001 ? dx / len : 0;
  const uz = len > 0.001 ? dz / len : 1;
  // Rechtwinklig nach links (x' = uz, z' = -ux) bzw. rechts.
  const lx = uz;
  const lz = -ux;
  let side: number;
  if (canLeft && !canRight) side = 1;
  else if (canRight && !canLeft) side = -1;
  else if (canLeft && canRight) side = 1;
  else {
    // Beide blockiert: trotzdem eine Seite wählen (der Kollisions-Resolver schiebt weiter).
    side = 1;
  }
  return { x: lx * side, z: lz * side };
}

/**
 * Verhaftungs-Fortschritt (Busted): läuft hoch, wenn Polizei nah ist und der Spieler langsam ist.
 * Sonst läuft er wieder ab. `eligible` = Fahndung aktiv und Spieler lebt.
 */
export function accumulateBustedTimer(
  timer: number,
  dt: number,
  eligible: boolean,
  near: boolean,
  slow: boolean,
): number {
  const step = Math.max(0, dt);
  if (!eligible) return Math.max(0, timer - step * 2);
  if (near && slow) return timer + step;
  return Math.max(0, timer - step * 1.5);
}
