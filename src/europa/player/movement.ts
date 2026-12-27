import {
  PLAYER_GRAVITY,
  PLAYER_JUMP_VELOCITY,
  PLAYER_RUN_SPEED,
  PLAYER_SPEED,
  PLAYER_STEP_HEIGHT,
  PLAYER_TURN_SPEED,
} from '../shared/constants.ts';
import type { PlayerInput, PlayerState, TerrainSampler } from '../shared/types.ts';

/** Zusatz-Kollision (Häuser, Bäume), unabhängig von Three.js. */
export interface MoveCollision {
  blocked(x: number, z: number): boolean;
}

/** Bewegungsrichtung relativ zur Kamera (Kamera-Yaw) in der XZ-Ebene. */
export function moveDirection(input: PlayerInput, cameraYaw: number): { x: number; z: number; amount: number } {
  const forwardX = -Math.sin(cameraYaw);
  const forwardZ = -Math.cos(cameraYaw);
  const rightX = -forwardZ;
  const rightZ = forwardX;
  let x = forwardX * input.forward + rightX * input.right;
  let z = forwardZ * input.forward + rightZ * input.right;
  const length = Math.hypot(x, z);
  if (length < 0.001) return { x: 0, z: 0, amount: 0 };
  const amount = Math.min(1, length);
  x /= length;
  z /= length;
  return { x, z, amount };
}

/** Kürzester Winkelunterschied von a nach b im Bereich -PI..PI. */
export function shortestAngle(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

interface StepPosition {
  x: number;
  y: number;
  z: number;
}

function canStandAt(
  x: number,
  z: number,
  player: PlayerState,
  grounded: boolean,
  groundY: number,
  terrain: TerrainSampler,
  collision?: MoveCollision,
  ignoreObstacles = false,
): boolean {
  if (!terrain.isLandAt(x, z)) return false;
  if (!ignoreObstacles && collision?.blocked(x, z)) return false;
  const targetY = terrain.heightAt(x, z);
  // Steile Hänge: am Boden nur kleine Stufen, in der Luft nicht in den Berg springen.
  const limit = grounded ? groundY + PLAYER_STEP_HEIGHT : player.y + 0.25;
  return targetY <= limit;
}

function tryMove(
  player: PlayerState,
  from: StepPosition,
  dx: number,
  dz: number,
  grounded: boolean,
  groundY: number,
  terrain: TerrainSampler,
  collision?: MoveCollision,
  ignoreObstacles = false,
): StepPosition | null {
  const candidates: Array<[number, number]> = [
    [from.x + dx, from.z + dz],
    [from.x + dx, from.z],
    [from.x, from.z + dz],
  ];
  // Vor einem Baum oder Haus schräg seitlich ausweichen, statt hart zu stoppen.
  for (const angle of [0.65, -0.65, 1.2, -1.2]) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    candidates.push([from.x + dx * cos - dz * sin, from.z + dx * sin + dz * cos]);
  }
  for (const [x, z] of candidates) {
    if (Math.abs(x - from.x) < 1e-9 && Math.abs(z - from.z) < 1e-9) continue;
    if (canStandAt(x, z, player, grounded, groundY, terrain, collision, ignoreObstacles)) {
      return { x, y: terrain.heightAt(x, z), z };
    }
  }
  return null;
}

/**
 * Ein Bewegungsschritt des Spielers. Läuft, rennt und springt; bleibt auf der
 * Karte, prallt an Häusern, Bäumen und steilen Hängen ab und sinkt nicht in den
 * Boden ein. Wasser bleibt begehbar.
 */
export function stepPlayer(
  player: PlayerState,
  input: PlayerInput,
  cameraYaw: number,
  dt: number,
  terrain: TerrainSampler,
  collision?: MoveCollision,
): PlayerState {
  const step = Math.max(0, dt);
  const dir = moveDirection(input, cameraYaw);
  const baseGroundY = terrain.heightAt(player.x, player.z);
  let grounded = player.grounded ?? true;
  let vy = player.vy ?? 0;

  // Laufen oder rennen.
  const speed = input.sprint ? PLAYER_RUN_SPEED : PLAYER_SPEED;
  const distance = speed * dir.amount * step;
  let next: StepPosition = { x: player.x, y: player.y, z: player.z };
  let moved = false;

  if (grounded && input.jump) {
    vy = PLAYER_JUMP_VELOCITY;
    grounded = false;
  }

  if (dir.amount > 0 && distance > 0) {
    // Steckt der Spieler ausnahmsweise in einem Hindernis, darf er herauslaufen.
    const ignoreObstacles = Boolean(collision?.blocked(player.x, player.z));
    const attempt = tryMove(
      player,
      next,
      dir.x * distance,
      dir.z * distance,
      grounded,
      baseGroundY,
      terrain,
      collision,
      ignoreObstacles,
    );
    if (attempt) {
      next = attempt;
      moved = true;
    }
  }

  let yaw = player.yaw;
  if (moved) {
    const targetYaw = Math.atan2(next.x - player.x, next.z - player.z);
    const diff = shortestAngle(yaw, targetYaw);
    const maxTurn = PLAYER_TURN_SPEED * step;
    yaw += Math.max(-maxTurn, Math.min(maxTurn, diff));
  }

  const groundY = terrain.heightAt(next.x, next.z);
  if (grounded) {
    // Vom Rand einer hohen Stufe gelaufen? Dann fällt der Spieler.
    if (next.y - groundY > 0.8) {
      grounded = false;
      vy = 0;
    } else if (groundY >= next.y) {
      // Nie einsinken: steigt der Boden, geht der Spieler sofort mit.
      next.y = groundY;
    } else {
      const blend = 1 - Math.exp(-14 * step);
      next.y = Math.max(groundY, next.y + (groundY - next.y) * blend);
    }
  } else {
    vy -= PLAYER_GRAVITY * step;
    next.y += vy * step;
    if (next.y <= groundY) {
      next.y = groundY;
      vy = 0;
      grounded = true;
    }
  }

  return { x: next.x, y: next.y, z: next.z, yaw, moving: moved, vy, grounded };
}
