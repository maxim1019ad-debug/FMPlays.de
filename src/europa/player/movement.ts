import { PLAYER_SPEED, PLAYER_TURN_SPEED } from '../shared/constants.ts';
import type { PlayerInput, PlayerState, TerrainSampler } from '../shared/types.ts';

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

/**
 * Ein Bewegungsschritt des Spielers. Läuft nur auf Land; an der Küste gleitet
 * er an der Grenze entlang. Die Höhe folgt sanft dem Untergrund.
 */
export function stepPlayer(
  player: PlayerState,
  input: PlayerInput,
  cameraYaw: number,
  dt: number,
  terrain: TerrainSampler,
): PlayerState {
  const step = Math.max(0, dt);
  const dir = moveDirection(input, cameraYaw);
  const distance = PLAYER_SPEED * dir.amount * step;
  const dx = dir.x * distance;
  const dz = dir.z * distance;

  let x = player.x;
  let z = player.z;
  let moved = false;

  if (dir.amount > 0 && distance > 0) {
    if (terrain.isLandAt(player.x + dx, player.z + dz)) {
      x = player.x + dx;
      z = player.z + dz;
      moved = true;
    } else if (Math.abs(dx) > 1e-9 && terrain.isLandAt(player.x + dx, player.z)) {
      x = player.x + dx;
      moved = true;
    } else if (Math.abs(dz) > 1e-9 && terrain.isLandAt(player.x, player.z + dz)) {
      z = player.z + dz;
      moved = true;
    }
  }

  let yaw = player.yaw;
  if (moved) {
    const targetYaw = Math.atan2(x - player.x, z - player.z);
    const diff = shortestAngle(yaw, targetYaw);
    const maxTurn = PLAYER_TURN_SPEED * step;
    yaw += Math.max(-maxTurn, Math.min(maxTurn, diff));
  }

  const targetY = terrain.heightAt(x, z);
  const blend = 1 - Math.exp(-14 * step);
  const y = player.y + (targetY - player.y) * blend;

  return { x, y, z, yaw, moving: moved };
}
