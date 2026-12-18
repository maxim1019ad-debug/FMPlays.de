import { clamp, type Rgb } from './noise';

/**
 * Reine Auswahl-Logik für die HDRI-Umgebungskarten (ohne Three/DOM, testbar).
 *
 * Vier CC0-HDRIs von Poly Haven (1k, gesamt unter 8 MB) liegen unter
 * public/assets/webgta/hdri/. Welche Karte gilt, hängt von Tageszeit und Wetter ab:
 *   day      – klarer Tag (Sonne hoch)
 *   sunset   – Sonnenuntergang / Golden Hour (Sonne tief)
 *   night    – Nacht mit Stadtlicht (Neon, Fenster, Laternen)
 *   overcast – Regen / starke Bewölkung (weiches, graues Licht)
 * Auf Stufe Niedrig (`hdri: false`) wird keine HDRI geladen; dort gilt eine
 * einfache Environment-Farbe (`lowEnvironmentColor`).
 */

export type EnvironmentKind = 'day' | 'sunset' | 'night' | 'overcast';

export const ENVIRONMENT_KINDS: readonly EnvironmentKind[] = ['day', 'sunset', 'night', 'overcast'];

/** Dateiname je Umgebungskarte (relativ zu assets/webgta/hdri/). */
export const ENVIRONMENT_HDRI_FILES: Readonly<Record<EnvironmentKind, string>> = {
  day: 'sky_day_1k.hdr',
  sunset: 'sky_sunset_1k.hdr',
  night: 'sky_night_1k.hdr',
  overcast: 'sky_overcast_1k.hdr',
};

/** Schwellen, ab denen Wetter bzw. Nacht die Karte bestimmen. */
export const OVERCAST_GLOOM_THRESHOLD = 0.45;
export const NIGHT_FACTOR_THRESHOLD = 0.5;
export const SUNSET_SUN_ALTITUDE = 0.36;
export const SUNSET_NIGHT_FACTOR = 0.1;

export interface EnvironmentSelectionInput {
  /** 0 = Tag, 1 = volle Nacht (aus dem Tag-/Nacht-Zyklus). */
  nightFactor: number;
  /** Sonnenhöhe -1..1 (optional; ohne sie entscheidet nightFactor über Sonnenuntergang). */
  sunAltitude?: number;
  /** Bewölkung/Dunst 0..1 aus dem Wetter (Regen ≈ 0.66, bewölkt ≈ 0.32). */
  gloom?: number;
  /** Grafikstufe: false = Niedrig, keine HDRI laden. Standard true. */
  hdri?: boolean;
}

/**
 * Wählt die Umgebungskarte passend zu Tageszeit und Wetter.
 * Reihenfolge: Niedrig (kein HDRI) → Nacht → Regen/Bewölkt → Sonnenuntergang → Tag.
 * Gibt `null` zurück, wenn keine HDRI genutzt werden soll (Niedrig).
 */
export function selectEnvironment(input: EnvironmentSelectionInput): EnvironmentKind | null {
  if (input.hdri === false) return null;
  const nightFactor = clamp(Number.isFinite(input.nightFactor) ? input.nightFactor : 0, 0, 1);
  const gloom = clamp(Number.isFinite(input.gloom ?? 0) ? (input.gloom ?? 0) : 0, 0, 1);
  if (nightFactor > NIGHT_FACTOR_THRESHOLD) return 'night';
  if (gloom >= OVERCAST_GLOOM_THRESHOLD) return 'overcast';
  const lowSun =
    input.sunAltitude !== undefined && Number.isFinite(input.sunAltitude)
      ? input.sunAltitude < SUNSET_SUN_ALTITUDE
      : nightFactor >= SUNSET_NIGHT_FACTOR;
  return lowSun ? 'sunset' : 'day';
}

/** Grundstärke der Umgebungsreflexion je Karte (vor Nacht-/Wetter-Dämpfung). */
export const ENVIRONMENT_BASE_INTENSITY: Readonly<Record<EnvironmentKind, number>> = {
  day: 1.0,
  sunset: 1.05,
  night: 0.5,
  overcast: 0.72,
};

/** Stärke der Umgebungsreflexion (scene.environmentIntensity) für eine Karte. */
export function environmentIntensity(kind: EnvironmentKind | null, nightFactor: number, gloom = 0): number {
  const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);
  const g = clamp(Number.isFinite(gloom) ? gloom : 0, 0, 1);
  const base = kind ? ENVIRONMENT_BASE_INTENSITY[kind] : 0.85;
  // Nachts etwas schwächer, damit Neon und Scheinwerfer dominieren; Regen dämpft zusätzlich.
  const weatherDim = 1 - g * 0.26;
  return base * weatherDim * (1 - 0.18 * nf);
}

/** Weicher Intensitäts-Dip genau am Kartenwechsel (verhindert harte Reflexionssprünge). */
export function environmentSwitchDip(
  nightFactor: number,
  sunAltitude: number | undefined,
  gloom: number,
): number {
  const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);
  const g = clamp(Number.isFinite(gloom) ? gloom : 0, 0, 1);
  const nightDip = Math.exp(-(((nf - NIGHT_FACTOR_THRESHOLD) / 0.1) ** 2));
  const sunDip =
    sunAltitude !== undefined && Number.isFinite(sunAltitude)
      ? Math.exp(-(((sunAltitude - SUNSET_SUN_ALTITUDE) / 0.05) ** 2))
      : 0;
  const weatherDip = Math.exp(-(((g - OVERCAST_GLOOM_THRESHOLD) / 0.06) ** 2));
  return 1 - 0.42 * Math.max(nightDip, sunDip * 0.8, weatherDip * 0.8);
}

const LOW_DAY: Rgb = { r: 0.58, g: 0.72, b: 0.95 };
const LOW_SUNSET: Rgb = { r: 0.96, g: 0.62, b: 0.42 };
const LOW_NIGHT: Rgb = { r: 0.07, g: 0.09, b: 0.2 };
const LOW_OVERCAST: Rgb = { r: 0.55, g: 0.61, b: 0.68 };

/**
 * Einfache Environment-Farbe für Niedrig (kein HDRI): eine 1×1-Farbe, die zur
 * Tageszeit und zum Wetter passt. Linear-light RGB.
 */
export function lowEnvironmentColor(nightFactor: number, sunAltitude?: number, gloom = 0): Rgb {
  const nf = clamp(Number.isFinite(nightFactor) ? nightFactor : 0, 0, 1);
  const g = clamp(Number.isFinite(gloom) ? gloom : 0, 0, 1);
  if (g >= OVERCAST_GLOOM_THRESHOLD) {
    const shade = 1 - nf * 0.72;
    return { r: LOW_OVERCAST.r * shade, g: LOW_OVERCAST.g * shade, b: LOW_OVERCAST.b * shade };
  }
  const lowSun =
    sunAltitude !== undefined && Number.isFinite(sunAltitude)
      ? sunAltitude < SUNSET_SUN_ALTITUDE
      : nf >= SUNSET_NIGHT_FACTOR;
  if (nf > NIGHT_FACTOR_THRESHOLD) return { ...LOW_NIGHT };
  const warm = lowSun ? LOW_SUNSET : LOW_DAY;
  const night = LOW_NIGHT;
  return {
    r: warm.r + (night.r - warm.r) * nf,
    g: warm.g + (night.g - warm.g) * nf,
    b: warm.b + (night.b - warm.b) * nf,
  };
}

/** Vollständige URL einer HDRI-Datei (BASE_URL berücksichtigt Unterpfade). */
export function environmentHdriUrl(kind: EnvironmentKind, baseUrl = '/'): string {
  const prefix = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${prefix}assets/webgta/hdri/${ENVIRONMENT_HDRI_FILES[kind]}`;
}
