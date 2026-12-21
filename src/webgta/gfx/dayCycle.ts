import { clamp, hexToLinearRgb, lerp, mixRgb, smoothstep, type Rgb } from './noise';
import { SEASON_PROFILES, type Season } from './weather';

/**
 * Tag-/Nacht-Zyklus als reine Funktion. Alle Farben sind linear-light RGB (0..1),
 * passend für Three.js `Color.setRGB(r, g, b, LinearSRGBColorSpace)` und Shader-Uniforms.
 */

export type DayPhase = 'night' | 'blueHour' | 'dawn' | 'morning' | 'noon' | 'goldenHour' | 'dusk';

export interface DayCycleState {
  /** Uhrzeit 0..24. */
  timeHours: number;
  phase: DayPhase;
  phaseLabel: string;
  /** Sonnenhöhe: -1 (Tiefnacht) .. +1 (Zenit). */
  sunAltitude: number;
  sunDirection: Rgb;
  moonDirection: Rgb;
  /** Farbe/Intensität der Hauptlichtquelle (Sonne am Tag, Mond in der Nacht). */
  keyDirection: Rgb;
  keyColor: Rgb;
  keyIntensity: number;
  isMoonKey: boolean;
  sunColor: Rgb;
  moonColor: Rgb;
  sunDiscIntensity: number;
  hemisphereSky: Rgb;
  hemisphereGround: Rgb;
  hemisphereIntensity: number;
  skyZenith: Rgb;
  skyHorizon: Rgb;
  fogColor: Rgb;
  /** Grunddichte für FogExp2 (wird mit Preset-Faktor multipliziert). */
  fogDensity: number;
  cloudTop: Rgb;
  cloudBottom: Rgb;
  cloudCoverage: number;
  /** 0 = Tag, 1 = volle Nacht (Straßenlaternen, Fenster, Sterne). */
  nightFactor: number;
  /** Emissionsstärke der Fenster (0..1). */
  windowGlow: number;
  starVisibility: number;
  /** Belichtung für ACESFilmicToneMapping. */
  exposure: number;
}

export const DAY_PHASES: readonly DayPhase[] = ['night', 'blueHour', 'dawn', 'morning', 'noon', 'goldenHour', 'dusk'];
export const DAY_PHASE_LABELS: Readonly<Record<DayPhase, string>> = {
  night: 'Neon-Nacht',
  blueHour: 'Blaue Stunde',
  dawn: 'Morgengrauen',
  morning: 'Morgen',
  noon: 'Mittagssonne',
  goldenHour: 'Golden Hour',
  dusk: 'Dämmerung',
};

/** Reale Sekunden für einen vollen 24-h-Tag. */
export const DAY_LENGTH_SECONDS = 1200;

interface Palette {
  skyZenith: Rgb;
  skyHorizon: Rgb;
  fog: Rgb;
  hemiSky: Rgb;
  hemiGround: Rgb;
  sun: Rgb;
  cloudTop: Rgb;
  cloudBottom: Rgb;
}

interface CycleKeyframe {
  hour: number;
  palette: Palette;
  hemiIntensity: number;
  fogDensity: number;
  sunIntensity: number;
  windowGlow: number;
  starVisibility: number;
  exposure: number;
  cloudCoverage: number;
}

function rgb(hex: string): Rgb {
  return hexToLinearRgb(hex);
}

function palette(
  skyZenith: string,
  skyHorizon: string,
  fog: string,
  hemiSky: string,
  hemiGround: string,
  sun: string,
  cloudTop: string,
  cloudBottom: string,
): Palette {
  return {
    skyZenith: rgb(skyZenith),
    skyHorizon: rgb(skyHorizon),
    fog: rgb(fog),
    hemiSky: rgb(hemiSky),
    hemiGround: rgb(hemiGround),
    sun: rgb(sun),
    cloudTop: rgb(cloudTop),
    cloudBottom: rgb(cloudBottom),
  };
}

const NIGHT_PALETTE = palette(
  '#040714',
  '#1d2558',
  '#0a0e26',
  '#2c3f82',
  '#080914',
  '#ffb066',
  '#101838',
  '#1e2850',
);

const KEYFRAMES: readonly CycleKeyframe[] = [
  {
    hour: 0,
    palette: NIGHT_PALETTE,
    hemiIntensity: 0.42,
    fogDensity: 0.003,
    sunIntensity: 0,
    windowGlow: 1,
    starVisibility: 1,
    exposure: 1.18,
    cloudCoverage: 0.56,
  },
  {
    hour: 4.6,
    palette: palette('#070b1e', '#24254e', '#121433', '#34417a', '#0c0d18', '#ffb066', '#161d3d', '#252c55'),
    hemiIntensity: 0.44,
    fogDensity: 0.0036,
    sunIntensity: 0,
    windowGlow: 0.95,
    starVisibility: 0.9,
    exposure: 1.15,
    cloudCoverage: 0.6,
  },
  {
    // Blaue Stunde vor Sonnenaufgang: tiefes Blau, kühler Saum am Horizont, erste Sterne.
    hour: 4.9,
    palette: palette('#0a153e', '#46569e', '#1a2550', '#44569c', '#101222', '#ffb066', '#1a2548', '#3a4a78'),
    hemiIntensity: 0.46,
    fogDensity: 0.0035,
    sunIntensity: 0,
    windowGlow: 0.88,
    starVisibility: 0.62,
    exposure: 1.15,
    cloudCoverage: 0.58,
  },
  {
    hour: 6.2,
    palette: palette('#1d2c66', '#f2925c', '#735a76', '#7872b4', '#2e2634', '#ff9a5a', '#4a4270', '#ff9c72'),
    hemiIntensity: 0.52,
    fogDensity: 0.0058,
    sunIntensity: 1.55,
    windowGlow: 0.62,
    starVisibility: 0.25,
    exposure: 1.08,
    cloudCoverage: 0.6,
  },
  {
    hour: 8.6,
    palette: palette('#2f6fd0', '#b9d8f5', '#9db8d6', '#a9c8ff', '#4a4238', '#fff0d0', '#c4d6ee', '#e8eef8'),
    hemiIntensity: 0.8,
    fogDensity: 0.0034,
    sunIntensity: 2.5,
    windowGlow: 0.05,
    starVisibility: 0,
    exposure: 1.0,
    cloudCoverage: 0.5,
  },
  {
    hour: 12.5,
    palette: palette('#2a76e6', '#bfe0ff', '#a8c6e8', '#bcd8ff', '#554b3e', '#fff6e6', '#d6e4f6', '#f3f7fd'),
    hemiIntensity: 0.98,
    fogDensity: 0.0017,
    sunIntensity: 3.05,
    windowGlow: 0,
    starVisibility: 0,
    exposure: 0.95,
    cloudCoverage: 0.44,
  },
  {
    hour: 16.4,
    palette: palette('#3562b2', '#f9bf80', '#dcae84', '#ffd0a0', '#4c3a2c', '#ffc686', '#c9b4b2', '#ffc48c'),
    hemiIntensity: 0.68,
    fogDensity: 0.0026,
    sunIntensity: 2.4,
    windowGlow: 0.18,
    starVisibility: 0,
    exposure: 1.0,
    cloudCoverage: 0.54,
  },
  {
    hour: 17.6,
    palette: palette('#344e98', '#ff9a48', '#e88a56', '#ffbe86', '#4a3226', '#ff9c44', '#a86e7a', '#ff8f54'),
    hemiIntensity: 0.64,
    fogDensity: 0.003,
    sunIntensity: 2.35,
    windowGlow: 0.44,
    starVisibility: 0,
    exposure: 1.04,
    cloudCoverage: 0.6,
  },
  {
    hour: 18.7,
    palette: palette('#2a2860', '#ff6438', '#a2545c', '#c6708c', '#2e2230', '#ff6e36', '#5c3458', '#ff6a40'),
    hemiIntensity: 0.52,
    fogDensity: 0.0035,
    sunIntensity: 1.0,
    windowGlow: 0.82,
    starVisibility: 0.2,
    exposure: 1.08,
    cloudCoverage: 0.62,
  },
  {
    // Blaue Stunde nach Sonnenuntergang: letztes warmes Rot ist weg, Himmel leuchtet tiefblau.
    hour: 19.3,
    palette: palette('#0b1540', '#4b5fa8', '#1b2650', '#46589c', '#0f1120', '#ffb066', '#1a2548', '#3a4a78'),
    hemiIntensity: 0.45,
    fogDensity: 0.0033,
    sunIntensity: 0,
    windowGlow: 0.9,
    starVisibility: 0.5,
    exposure: 1.15,
    cloudCoverage: 0.58,
  },
  {
    hour: 20.2,
    palette: palette('#080c20', '#1e244e', '#0e1230', '#2e3e7c', '#0a0b16', '#ffb066', '#141b3a', '#222b52'),
    hemiIntensity: 0.42,
    fogDensity: 0.0032,
    sunIntensity: 0,
    windowGlow: 1,
    starVisibility: 0.78,
    exposure: 1.16,
    cloudCoverage: 0.58,
  },
  {
    hour: 22.5,
    palette: NIGHT_PALETTE,
    hemiIntensity: 0.42,
    fogDensity: 0.003,
    sunIntensity: 0,
    windowGlow: 1,
    starVisibility: 1,
    exposure: 1.18,
    cloudCoverage: 0.56,
  },
  {
    hour: 24,
    palette: NIGHT_PALETTE,
    hemiIntensity: 0.42,
    fogDensity: 0.003,
    sunIntensity: 0,
    windowGlow: 1,
    starVisibility: 1,
    exposure: 1.18,
    cloudCoverage: 0.56,
  },
];

function normalizeHours(hours: number): number {
  if (!Number.isFinite(hours)) return 0;
  return ((hours % 24) + 24) % 24;
}

/** Morgen-Bodennebel 0..1 (Maximum ca. 6,2 Uhr, spürbar von 4,3 bis 8,3 Uhr). */
export function morningFogAmount(hours: number): number {
  const h = normalizeHours(hours);
  const d = (h - 6.2) / 1.25;
  return Math.exp(-0.5 * d * d);
}

/** Uhrzeit + reale Sekunden → neue Uhrzeit (0..24). */
export function advanceTime(hours: number, dtSeconds: number, dayLengthSeconds = DAY_LENGTH_SECONDS): number {
  const length = Math.max(1, dayLengthSeconds);
  return normalizeHours(hours + (dtSeconds / length) * 24);
}

export function formatClock(hours: number): string {
  const normalized = normalizeHours(hours);
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Wintermodus: kürzere Tage, längere Abende (12 Uhr bleibt Mittag). */
export function winterHours(timeHours: number): number {
  const h = normalizeHours(timeHours);
  return (((12 + (h - 12) * 1.16) % 24) + 24) % 24;
}

/** Tageslänge je Jahreszeit: Winter kurz, Sommer lang (12 Uhr bleibt Mittag). */
export function seasonHours(timeHours: number, season: Season): number {
  const h = normalizeHours(timeHours);
  const scale = SEASON_PROFILES[season]?.daylightScale ?? 1;
  return (((12 + (h - 12) * scale) % 24) + 24) % 24;
}

export function getDayPhase(timeHours: number, options: { winter?: boolean; season?: Season } = {}): DayPhase {
  const h = options.season
    ? seasonHours(timeHours, options.season)
    : options.winter
      ? winterHours(timeHours)
      : normalizeHours(timeHours);
  // Blaue Stunde: kurze tiefblaue Phase nach Sonnenuntergang und vor Morgengrauen.
  if (h >= 19.6 && h < 20.5) return 'blueHour';
  if (h >= 20.5 || h < 4.5) return 'night';
  if (h < 5.6) return 'blueHour';
  if (h < 7.2) return 'dawn';
  if (h < 11) return 'morning';
  if (h < 15.5) return 'noon';
  if (h < 18.1) return 'goldenHour';
  return 'dusk';
}

export function evaluateDayCycle(timeHours: number, options: { winter?: boolean; season?: Season } = {}): DayCycleState {
  const rawHours = normalizeHours(timeHours);
  const winter = options.winter === true;
  const hours = options.season ? seasonHours(rawHours, options.season) : winter ? winterHours(rawHours) : rawHours;

  // Sonnenbahn: Aufgang 6 Uhr im Osten (+X), Zenit 12 Uhr, Untergang 18 Uhr im Westen (−X).
  const sunAngle = ((hours - 6) / 12) * Math.PI;
  const sx = Math.cos(sunAngle);
  const sy = Math.sin(sunAngle);
  const sz = -0.32;
  const sunLength = Math.hypot(sx, sy, sz);
  const sunDirection: Rgb = { r: sx / sunLength, g: sy / sunLength, b: sz / sunLength };
  const moonDirection: Rgb = { r: -sunDirection.r * 0.85, g: -sunDirection.g, b: -sunDirection.b * 0.5 };

  // Schlüssel-Frame-Suche (lineare Interpolation mit Smoothstep innerhalb des Segments).
  let a = KEYFRAMES[0]!;
  let b = KEYFRAMES[KEYFRAMES.length - 1]!;
  for (let i = 0; i < KEYFRAMES.length - 1; i += 1) {
    const current = KEYFRAMES[i]!;
    const next = KEYFRAMES[i + 1]!;
    if (hours >= current.hour && hours <= next.hour) {
      a = current;
      b = next;
      break;
    }
  }
  const rawT = b.hour === a.hour ? 0 : (hours - a.hour) / (b.hour - a.hour);
  // Weiche Überblendung, aber linear genug, damit die Uhrzeit exakt abgebildet bleibt.
  const t = rawT * rawT * (3 - 2 * rawT);
  const blendT = lerp(rawT, t, 0.6);

  const sunAltitude = Math.sin(((hours - 6) / 12) * Math.PI);
  const nightFactor = smoothstep(0.16, -0.2, sunAltitude);
  const isMoonKey = sunAltitude < 0.02;
  // Sanfte Überblendung zwischen Mond- und Sonnenlicht am Horizont (kein Helligkeitssprung).
  const sunBlend = smoothstep(-0.04, 0.1, sunAltitude);
  const moonBlend = 1 - sunBlend;

  const paletteMix: Palette = {
    skyZenith: mixRgb(a.palette.skyZenith, b.palette.skyZenith, blendT),
    skyHorizon: mixRgb(a.palette.skyHorizon, b.palette.skyHorizon, blendT),
    fog: mixRgb(a.palette.fog, b.palette.fog, blendT),
    hemiSky: mixRgb(a.palette.hemiSky, b.palette.hemiSky, blendT),
    hemiGround: mixRgb(a.palette.hemiGround, b.palette.hemiGround, blendT),
    sun: mixRgb(a.palette.sun, b.palette.sun, blendT),
    cloudTop: mixRgb(a.palette.cloudTop, b.palette.cloudTop, blendT),
    cloudBottom: mixRgb(a.palette.cloudBottom, b.palette.cloudBottom, blendT),
  };

  const sunDiscIntensity = clamp(sunAltitude * 6 + 0.35, 0, 1);
  const moonColor = rgb('#9fb4ff');
  const moonIntensity = isMoonKey ? 0.48 * (0.55 + nightFactor * 0.45) : 0;
  const sunIntensity = lerp(a.sunIntensity, b.sunIntensity, blendT);
  const keyIntensity = moonBlend * moonIntensity + sunBlend * sunIntensity;
  // Richtung von der Szene zur Lichtquelle (Sonne am Tag, Mond in der Nacht).
  const keyDirection = isMoonKey ? moonDirection : sunDirection;

  // Wintermodus: warmes Licht und etwas früheres, kräftigeres Fenster-Glühen.
  const warm = { r: 1, g: 0.84, b: 0.62 };
  const baseKeyColor = isMoonKey ? moonColor : paletteMix.sun;
  const baseWindowGlow = lerp(a.windowGlow, b.windowGlow, blendT);

  return {
    timeHours: rawHours,
    phase: getDayPhase(rawHours, options),
    phaseLabel: DAY_PHASE_LABELS[getDayPhase(rawHours, options)],
    sunAltitude,
    sunDirection,
    moonDirection,
    keyDirection,
    keyColor: winter ? mixRgb(baseKeyColor, warm, isMoonKey ? 0.08 : 0.18) : baseKeyColor,
    keyIntensity,
    isMoonKey,
    sunColor: winter ? mixRgb(paletteMix.sun, warm, 0.15) : paletteMix.sun,
    moonColor,
    sunDiscIntensity,
    hemisphereSky: winter ? mixRgb(paletteMix.hemiSky, warm, 0.08) : paletteMix.hemiSky,
    hemisphereGround: paletteMix.hemiGround,
    hemisphereIntensity: lerp(a.hemiIntensity, b.hemiIntensity, blendT),
    skyZenith: paletteMix.skyZenith,
    skyHorizon: paletteMix.skyHorizon,
    fogColor: paletteMix.fog,
    fogDensity: lerp(a.fogDensity, b.fogDensity, blendT),
    cloudTop: paletteMix.cloudTop,
    cloudBottom: paletteMix.cloudBottom,
    cloudCoverage: lerp(a.cloudCoverage, b.cloudCoverage, blendT),
    nightFactor,
    windowGlow: clamp(winter ? baseWindowGlow * 1.12 + 0.05 : baseWindowGlow, 0, 1),
    starVisibility: lerp(a.starVisibility, b.starVisibility, blendT),
    exposure: lerp(a.exposure, b.exposure, blendT),
  };
}
