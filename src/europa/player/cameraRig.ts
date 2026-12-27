import {
  CAMERA_DISTANCE,
  CAMERA_MAX_PITCH,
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

/**
 * Position der Kamera schräg hinter dem Ziel. Sie hebt sich über das Gelände,
 * damit sie nicht im Boden oder Wasser verschwindet.
 */
export function cameraPose(camera: CameraState, target: Vec3, terrain: TerrainSampler): CameraPose {
  const targetY = target.y + CAMERA_TARGET_HEIGHT;
  const cosPitch = Math.cos(camera.pitch);
  const x = target.x + Math.sin(camera.yaw) * cosPitch * camera.distance;
  const z = target.z + Math.cos(camera.yaw) * cosPitch * camera.distance;
  let y = targetY + Math.sin(camera.pitch) * camera.distance;
  const minY = terrain.heightAt(x, z) + 0.9;
  if (y < minY) y = minY;
  return { x, y, z, targetX: target.x, targetY, targetZ: target.z };
}
