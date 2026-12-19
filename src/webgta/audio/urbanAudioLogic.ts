import { AIRPORT, isOnKiefernsee } from '../airport/airportPlan';
import { WATERLINE_Z } from '../world/cityPlan';
import type { SampleName } from './SampleLibrary';

/**
 * Reine Logik für die Stadt- und Fahrgeräusche (ohne DOM/Web Audio):
 * Fahrzeugklassen, Motorzustände, Grafikstufen-Stimmenbudget, Raumdämpfung
 * und Wasser-/See-Entfernung. So bleibt das Verhalten testbar und die
 * Audio-Module bleiben schlank.
 */

export type EngineSoundClass = 'compact' | 'sport' | 'muscle' | 'bus' | 'motorcycle' | 'quad';
export type EngineLoadState = 'idle' | 'accel' | 'cruise' | 'decel';
export type RoomKind = 'outside' | 'interior' | 'garage' | 'tunnel';

export const ENGINE_SOUND_CLASSES: readonly EngineSoundClass[] = [
  'compact',
  'sport',
  'muscle',
  'bus',
  'motorcycle',
  'quad',
];

export const ENGINE_LOAD_STATES: readonly EngineLoadState[] = ['idle', 'accel', 'cruise', 'decel'];

export interface EngineClassSpec {
  classId?: string;
  profileId?: string;
  category?: string;
  id?: string;
  name?: string;
  engineTone?: number;
}

/** Ordnet ein Fahrzeug einer der sechs Motor-Soundklassen zu. */
export function engineSoundClassForSpec(spec: EngineClassSpec | null | undefined): EngineSoundClass {
  const classId = (spec?.classId ?? '').toLowerCase();
  const profileId = (spec?.profileId ?? '').toLowerCase();
  const category = (spec?.category ?? '').toLowerCase();
  if (classId === 'quad' || category === 'quad' || category === 'atv' || /quad|atv/.test(profileId)) return 'quad';
  if (category === 'bike' || classId === 'bike' || classId === 'motorcycle' || /bike|chopper|scooter|enduro|superbike/.test(profileId)) {
    return 'motorcycle';
  }
  if (classId === 'bus' || classId === 'coach' || category === 'bus' || category === 'coach' || /bus|coach/.test(profileId)) {
    return 'bus';
  }
  if (classId === 'sport' || /sport|super|hyper/.test(profileId)) return 'sport';
  if (classId === 'muscle' || /muscle/.test(profileId)) return 'muscle';
  return 'compact';
}

/** Dateiname eines Motor-Layers, z. B. engine_sport_accel. */
export function engineLayerSample(cls: EngineSoundClass, state: EngineLoadState): SampleName {
  return `engine_${cls}_${state}` as SampleName;
}

export interface EngineLayerWeights {
  idle: number;
  accel: number;
  cruise: number;
  decel: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Gewichte der vier Motor-Layer (Summe 1) aus Drehzahl, Gaspedal (load),
 * Tempo und vorherigem Pedalstand. Gaswegnehmen (prevLoad hoch, load niedrig)
 * blendet den Schub-Layer ein, Standgas nur bei niedriger Drehzahl.
 */
export function engineLayerWeights(
  rpm: number,
  load: number,
  speed: number,
  prevLoad = load,
): EngineLayerWeights {
  const safeRpm = clamp(Number.isFinite(rpm) ? rpm : 850, 650, 9000);
  const l = clamp(Number.isFinite(load) ? load : 0, 0, 1);
  const p = clamp(Number.isFinite(prevLoad) ? prevLoad : l, 0, 1);
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  const rpmNorm = clamp((safeRpm - 650) / 7350, 0, 1);
  const speedF = clamp(v / 8, 0, 1);
  const release = clamp((p - l) * 2.5, 0, 1);

  const idle = clamp(1 - Math.max(0, safeRpm - 900) / 1100, 0, 1) * (1 - 0.8 * l) * (1 - 0.55 * speedF);
  const accel = l * (0.55 + 0.45 * rpmNorm);
  const decel = clamp(
    release + (l < 0.08 && speedF > 0.25 ? 0.35 : 0) + (safeRpm > 2800 && l < 0.1 ? 0.1 : 0),
    0,
    1,
  );
  const cruise = (1 - l) * speedF * (1 - release * 0.8) * 0.85 + (l > 0 ? 0.12 : 0);

  const total = idle + accel + decel + cruise;
  if (total <= 0.0001) return { idle: 1, accel: 0, cruise: 0, decel: 0 };
  return {
    idle: idle / total,
    accel: accel / total,
    cruise: cruise / total,
    decel: decel / total,
  };
}

const ENGINE_STATE_REF_RPM: Record<EngineLoadState, number> = {
  idle: 1000,
  accel: 2300,
  cruise: 2000,
  decel: 1700,
};

/** Tonhöhe (playbackRate) für einen Motor-Layer; Drehzahl steuert den Pitch. */
export function engineLayerPlaybackRate(
  state: EngineLoadState,
  rpm: number,
  tone = 1,
): number {
  const safeRpm = clamp(Number.isFinite(rpm) ? rpm : 850, 650, 9000);
  const safeTone = clamp(Number.isFinite(tone) ? tone : 1, 0.45, 2.4);
  const ref = ENGINE_STATE_REF_RPM[state];
  return clamp((safeRpm / ref) * (0.6 + 0.4 * safeTone), 0.55, 4.0);
}

/** Grundlautstärke je Motor-Soundklasse (vor Gewichtung). */
export const ENGINE_CLASS_GAIN: Readonly<Record<EngineSoundClass, number>> = {
  compact: 0.34,
  sport: 0.4,
  muscle: 0.44,
  bus: 0.38,
  motorcycle: 0.36,
  quad: 0.36,
};

export type GraphicsPresetName = 'low' | 'medium' | 'high' | 'ultra';

export interface VoiceBudget {
  preset: GraphicsPresetName;
  /** Maximale Ambient-Layer gleichzeitig. */
  ambientLayers: number;
  /** Maximale zusätzliche Einmal-Stimmen (Autos, Stimmen, Lachen …) gleichzeitig. */
  oneShots: number;
  /** Low-End: weniger Schichten, seltenere Ereignisse. */
  lowQuality: boolean;
}

/** Stimmenbudget aus der vorhandenen Grafikstufe. */
export function voiceBudgetForPreset(preset: string | null | undefined): VoiceBudget {
  switch ((preset ?? '').toLowerCase()) {
    case 'low':
      return { preset: 'low', ambientLayers: 4, oneShots: 3, lowQuality: true };
    case 'medium':
      return { preset: 'medium', ambientLayers: 7, oneShots: 7, lowQuality: false };
    case 'ultra':
      return { preset: 'ultra', ambientLayers: 12, oneShots: 14, lowQuality: false };
    case 'high':
    default:
      return { preset: 'high', ambientLayers: 10, oneShots: 10, lowQuality: false };
  }
}

/** Raumdämpfung 0 (draußen) .. 0.9 (Tunnel). */
export function roomDampingFor(kind: RoomKind): number {
  switch (kind) {
    case 'tunnel':
      return 0.85;
    case 'garage':
      return 0.72;
    case 'interior':
      return 0.58;
    case 'outside':
    default:
      return 0;
  }
}

/** Lowpass-Grenzfrequenz für Raumdämpfung; 0 = offen (20 kHz), höher = dumpfer. */
export function roomCutoffHz(damping: number): number {
  const d = clamp(Number.isFinite(damping) ? damping : 0, 0, 1);
  return 20000 * Math.pow(0.075, d);
}

/** Abstand zum Kiefernsee in Metern (0 = im See). */
export function lakeDistanceAt(x: number, z: number): number {
  if (x > -800) return 999;
  if (isOnKiefernsee(x, z)) return 0;
  const lake = AIRPORT.lake;
  const nx = (x - lake.x) / lake.rx;
  const nz = (z - lake.z) / lake.rz;
  const norm = Math.hypot(nx, nz);
  return Math.min(999, Math.max(0, (norm - 1) * Math.min(lake.rx, lake.rz)));
}

/**
 * Abstand zur nächsten Wasserfläche in Metern: See im Westen, sonst
 * Meer/Lagune südlich der Wasserlinie in der Stadt.
 */
export function waterDistanceAt(x: number, z: number): number {
  if (x < -800) return lakeDistanceAt(x, z);
  return Math.min(999, Math.max(0, WATERLINE_Z - z));
}
