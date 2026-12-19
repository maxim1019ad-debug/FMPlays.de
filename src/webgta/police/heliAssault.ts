/**
 * Heli-Absetzen (rein rechnerisch, ohne Three/DOM, testbar):
 * Der Polizeihelikopter landet neben dem Auto, wenn das Spielerauto steht, und setzt
 * zwei Beamte ab. Danach startet er wieder und braucht eine Abklingzeit.
 *
 * Phasen: orbit → landing → landed (Absetzen) → takeoff → orbit.
 * Fährt der Spieler während der Landung wieder los, bricht der Heli ab (takeoff).
 */

export type HeliPhase = 'orbit' | 'landing' | 'landed' | 'takeoff';

/** So viele Beamte setzt der Heli ab. */
export const HELI_DEPLOY_OFFICERS = 2;
/** Bis zu diesem Tempo (m/s) gilt das Spielerauto als „steht“. */
export const HELI_LAND_MAX_SPEED = 1.2;
/** Ab dieser Sternstufe setzt der Heli Beamte ab (gleiche Stufe wie Heli-Einsatz). */
export const HELI_LAND_MIN_LEVEL = 4;
export const HELI_LANDING_SECONDS = 3.2;
export const HELI_LANDED_SECONDS = 0.7;
export const HELI_TAKEOFF_SECONDS = 2.4;
export const HELI_DEPLOY_COOLDOWN_SECONDS = 20;

export interface HeliAssaultState {
  phase: HeliPhase;
  /** Restzeit der aktuellen Phase in Sekunden. */
  timer: number;
  /** Restzeit bis zur nächsten Landung. */
  cooldown: number;
  /** Wie oft der Heli schon Beamte abgesetzt hat. */
  deployments: number;
}

export function createHeliAssaultState(): HeliAssaultState {
  return { phase: 'orbit', timer: 0, cooldown: 0, deployments: 0 };
}

export interface HeliAssaultInput {
  level: number;
  playerInVehicle: boolean;
  /** Tempo des Spielerautos in m/s. */
  playerSpeed: number;
  vehicleAlive: boolean;
  /** Spieler ist untergetaucht (Gebäude/Tunnel) – dann kein Absetzen. */
  hidden: boolean;
  /** Freie Beamte im Pool. */
  crewAvailable: number;
  /** Heli ist nah genug am Spieler, um zu landen. */
  nearPlayer: boolean;
}

export interface HeliAssaultStep {
  state: HeliAssaultState;
  /** true nur in dem Schritt, in dem die Beamten abgesetzt werden. */
  deploy: boolean;
  /** true, solange der Heli landet oder gelandet ist. */
  landing: boolean;
}

export function stepHeliAssault(state: HeliAssaultState, input: HeliAssaultInput, dt: number): HeliAssaultStep {
  const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
  let phase = state.phase;
  let timer = state.timer;
  let cooldown = Math.max(0, state.cooldown - step);
  let deployments = state.deployments;
  let deploy = false;

  const canDrop =
    input.level >= HELI_LAND_MIN_LEVEL &&
    input.playerInVehicle &&
    input.vehicleAlive &&
    !input.hidden &&
    input.nearPlayer &&
    input.crewAvailable > 0 &&
    Number.isFinite(input.playerSpeed) &&
    Math.abs(input.playerSpeed) <= HELI_LAND_MAX_SPEED;

  if (phase === 'orbit') {
    timer = 0;
    if (cooldown <= 0 && canDrop) {
      phase = 'landing';
      timer = HELI_LANDING_SECONDS;
    }
  } else if (phase === 'landing') {
    if (!canDrop && !input.playerInVehicle) {
      // Spieler zu Fuß oder untergetaucht: Abbruch.
      phase = 'takeoff';
      timer = HELI_TAKEOFF_SECONDS;
    } else if (!canDrop && input.playerSpeed > HELI_LAND_MAX_SPEED) {
      // Spieler fährt wieder los: Landung abgebrochen.
      phase = 'takeoff';
      timer = HELI_TAKEOFF_SECONDS;
    } else {
      timer -= step;
      if (timer <= 0) {
        phase = 'landed';
        timer = HELI_LANDED_SECONDS;
        deploy = true;
        deployments += 1;
        cooldown = HELI_DEPLOY_COOLDOWN_SECONDS;
      }
    }
  } else if (phase === 'landed') {
    timer -= step;
    if (timer <= 0) {
      phase = 'takeoff';
      timer = HELI_TAKEOFF_SECONDS;
    }
  } else if (phase === 'takeoff') {
    timer -= step;
    if (timer <= 0) {
      phase = 'orbit';
      timer = 0;
    }
  }

  return {
    state: { phase, timer, cooldown, deployments },
    deploy,
    landing: phase === 'landing' || phase === 'landed',
  };
}
