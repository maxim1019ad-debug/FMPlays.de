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

/** Idealposition der Verfolgerkamera hinter dem Fahrzeug. FOV wächst von 60 auf 75 Grad. */
export function chaseCameraPose(x: number, z: number, yaw: number, speedRatio: number): ChasePose {
  const r = Math.min(1, Math.max(0, speedRatio));
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const dist = 7.0 + r * 2.4;
  const height = 2.9 + r * 0.4;
  return {
    x: x - fx * dist,
    y: height,
    z: z - fz * dist,
    tx: x + fx * (5 + r * 5.5),
    ty: 1.15,
    tz: z + fz * (5 + r * 5.5),
    fov: 60 + r * 15,
  };
}

/** Sichtfeld je Kameramodus in Abhängigkeit vom Tempo (0..1). */
export function fovForMode(mode: CameraMode, speedRatio: number): number {
  const r = Math.min(1, Math.max(0, speedRatio));
  if (mode === 'hood') return 62 + r * 12;
  if (mode === 'cockpit') return 65 + r * 10;
  return 60 + r * 15;
}

/** Kamerawackeln: Trauma sinkt um 1,5 pro Sekunde, die Stärke ist Trauma². */
export const TRAUMA_DECAY = 1.5;

export function decayTrauma(trauma: number, dt: number): number {
  return Math.max(0, trauma - TRAUMA_DECAY * Math.max(0, dt));
}

export function shakeAmplitude(trauma: number): number {
  const t = Math.min(1, Math.max(0, trauma));
  return t * t;
}

export interface ShakeOffset {
  x: number;
  y: number;
  roll: number;
  yaw: number;
  pitch: number;
}

/** Deterministisches 15-Hz-Wackeln (Summe aus Sinuswellen, kein Zufall pro Bild). */
export function shakeOffset(trauma: number, time: number): ShakeOffset {
  const amp = shakeAmplitude(trauma);
  if (amp <= 0) return { x: 0, y: 0, roll: 0, yaw: 0, pitch: 0 };
  const t = time * 15;
  const n1 = Math.sin(t + 0.7) * 0.6 + Math.sin(t * 2.31 + 2.1) * 0.4;
  const n2 = Math.sin(t * 1.37 + 1.9) * 0.6 + Math.sin(t * 2.73 + 0.3) * 0.4;
  const n3 = Math.sin(t * 0.91 + 4.2) * 0.6 + Math.sin(t * 1.93 + 1.1) * 0.4;
  return {
    x: amp * 0.035 * n1,
    y: amp * 0.025 * n2,
    roll: amp * 0.05 * n3,
    yaw: amp * 0.032 * n1,
    pitch: amp * 0.028 * n2,
  };
}
