import type { VehicleKind } from './vehicles.ts';

export type CameraMode = 'chase' | 'hood' | 'cockpit';

export const CAMERA_MODES: readonly CameraMode[] = ['chase', 'hood', 'cockpit'];

/** Autos haben kein Innenraum-Modell, deshalb dort nur Verfolger und Motorhaube. */
export function cameraModesFor(kind: VehicleKind): CameraMode[] {
  return kind === 'motorcycle' ? ['chase', 'hood', 'cockpit'] : ['chase', 'hood'];
}

export function nextCameraMode(mode: CameraMode): CameraMode {
  const index = CAMERA_MODES.indexOf(mode);
  return CAMERA_MODES[(index + 1) % CAMERA_MODES.length]!;
}

export function cameraModeLabel(mode: CameraMode): string {
  if (mode === 'hood') return 'Motorhaube';
  if (mode === 'cockpit') return 'Cockpit';
  return 'Verfolger';
}

export interface ChasePose {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
}

/** Idealposition der Verfolgerkamera hinter dem Fahrzeug. */
export function chaseCameraPose(x: number, z: number, yaw: number, speedRatio: number): ChasePose {
  const r = Math.min(1, Math.max(0, speedRatio));
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const dist = 7.2 + r * 2.2;
  const height = 3.0 + r * 0.35;
  return {
    x: x - fx * dist,
    y: height,
    z: z - fz * dist,
    tx: x + fx * (5 + r * 5),
    ty: 1.2,
    tz: z + fz * (5 + r * 5),
    fov: 56 + r * 10,
  };
}
