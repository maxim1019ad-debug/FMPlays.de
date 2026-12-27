import {
  CAMERA_DISTANCE,
  CAMERA_MAX_PITCH,
  CAMERA_MIN_DISTANCE,
  CAMERA_MIN_PITCH,
  CAMERA_START_PITCH,
  CAMERA_TARGET_HEIGHT,
} from '../shared/constants.ts';
import type { CameraPose, CameraState, TerrainSampler, Vec3 } from '../shared/types.ts';

export function createCameraState(): CameraState {
  return { yaw: 0, pitch: CAMERA_START_PITCH, distance: CAMERA_DISTANCE };
}

/** Dreht die Kamera um einen Blick-Zug (Pixel) und hält den Pitch in Grenzen. */
export function turnCamera(camera: CameraState, lookDx: number, lookDy: number, sensitivity: number): CameraState {
  const pitch = Math.max(CAMERA_MIN_PITCH, Math.min(CAMERA_MAX_PITCH, camera.pitch + lookDy * sensitivity));
  return {
    yaw: camera.yaw - lookDx * sensitivity,
    pitch,
    distance: camera.distance,
  };
}

/** Prüft, ob die Kamera an dieser Stelle in einem Haus oder Baum steckt. */
export type CameraBlocked = (x: number, y: number, z: number) => boolean;

/**
 * Position der Kamera schräg hinter dem Ziel. Steht ein Berg oder ein Haus
 * zwischen Spieler und Kamera, rückt die Kamera näher heran, statt durch das
 * Hindernis zu stoßen.
 */
export function cameraPose(
  camera: CameraState,
  target: Vec3,
  terrain: TerrainSampler,
  blocked?: CameraBlocked,
): CameraPose {
  const targetY = target.y + CAMERA_TARGET_HEIGHT;
  const cosPitch = Math.cos(camera.pitch);
  const dirX = Math.sin(camera.yaw) * cosPitch;
  const dirY = Math.sin(camera.pitch);
  const dirZ = Math.cos(camera.yaw) * cosPitch;
  const maxDist = Math.max(CAMERA_MIN_DISTANCE, camera.distance);

  // Strahl vom Ziel zur Kamera abtasten und beim ersten Hindernis stoppen.
  let usedDist = maxDist;
  const steps = Math.max(8, Math.ceil(maxDist / 0.35));
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const d = maxDist * t;
    const px = target.x + dirX * d;
    const py = targetY + dirY * d;
    const pz = target.z + dirZ * d;
    const hitsTerrain = py < terrain.heightAt(px, pz) + 0.45;
    const hitsObject = blocked ? blocked(px, py, pz) : false;
    if (hitsTerrain || hitsObject) {
      usedDist = Math.max(CAMERA_MIN_DISTANCE, d - 0.45);
      break;
    }
  }

  const x = target.x + dirX * usedDist;
  const z = target.z + dirZ * usedDist;
  let y = targetY + dirY * usedDist;
  const minY = terrain.heightAt(x, z) + 0.9;
  if (y < minY) y = minY;
  return { x, y, z, targetX: target.x, targetY, targetZ: target.z };
}
