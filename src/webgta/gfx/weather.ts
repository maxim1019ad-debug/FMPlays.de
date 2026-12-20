import { clamp, lerp, mulberry32, type Rgb } from './noise';
import type { DayCycleState } from './dayCycle';

/**
 * Wetter-Modell als reine, deterministische Logik (ohne Three/DOM, in Tests nutzbar).
 *
 * Sechs Zustände: klar (`clear`), bewoelkt (`cloudy`), Regen (`rain`), Gewitter
 * (`thunderstorm`), Nebel (`fog`) und Schnee (`snow`). Übergänge laufen weich über
 * wenige Sekunden; Nässe baut sich schneller auf als ab (Pfützen trocknen langsam aus).
 * Die Automatik erzeugt wechselnde Wetterlagen, im Pausenmenü ist jede Lage manuell wählbar.
 */

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'thunderstorm' | 'fog' | 'snow';

/** Vier Jahreszeiten im Spieltag-Rhythmus (ein Spieltag = eine Jahreszeit). */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const SEASON_LABELS: Readonly<Record<Season, string>> = {
  spring: 'Frühling',
  summer: 'Sommer',
  autumn: 'Herbst',
  winter: 'Winter',
};
/** Reale Sekunden pro Spieltag (24-h-Zyklus); alle 4 Spieltage laufen die Jahreszeiten einmal durch. */
export const SEASON_DAY_SECONDS = 1200;

export interface SeasonProfile {
  label: string;
  /** Tageslicht-Streckung um 12 Uhr (1 = wie Normal, >1 = kürzerer Tag). */
  daylightScale: number;
  /** Morgen-Nebel-Faktor für den Bodennebel. */
  morningFogMul: number;
  /** Wetter-Häufigkeit 0..1 je Wetterlage (Summe > 0). */
  weights: Readonly<Record<WeatherKind, number>>;
  /** Farbtönung des Hauptlichts (Multiplikator-nah, 0..1). */
  keyTint: Rgb;
  /** Stärke der Licht-Tönung 0..1. */
  keyTintAmount: number;
  /** Multiplikatoren auf Lichtstärke, Nebeldichte, Belichtung und Fensterlicht. */
  keyIntensityMul: number;
  fogDensityMul: number;
  exposureMul: number;
  windowGlowAdd: number;
  /** Schnee auf Dächern/Gehwegen/Autos und Straßen (0..1). */
  snowCover: number;
  /** Fallende Blätter über der Straße (0..1). */
  leaves: number;
  /** Baumfarbe (linear) für Herbst/ Frühling: Grün-Anteil und Herbst-Anteil. */
  foliage: 'spring' | 'summer' | 'autumn' | 'winter';
}

export const SEASON_PROFILES: Readonly<Record<Season, SeasonProfile>> = {
  spring: {
    label: 'Frühling',
    daylightScale: 0.93,
    morningFogMul: 1.25,
    weights: { clear: 0.3, cloudy: 0.28, rain: 0.24, thunderstorm: 0.05, fog: 0.13, snow: 0 },
    keyTint: { r: 1, g: 1, b: 0.94 },
    keyTintAmount: 0.06,
    keyIntensityMul: 1.02,
    fogDensityMul: 1.06,
    exposureMul: 1.02,
    windowGlowAdd: 0,
    snowCover: 0,
    leaves: 0,
    foliage: 'spring',
  },
  summer: {
    label: 'Sommer',
    daylightScale: 0.84,
    morningFogMul: 0.75,
    weights: { clear: 0.46, cloudy: 0.2, rain: 0.12, thunderstorm: 0.14, fog: 0.08, snow: 0 },
    keyTint: { r: 1, g: 0.98, b: 0.88 },
    keyTintAmount: 0.1,
    keyIntensityMul: 1.08,
    fogDensityMul: 0.9,
    exposureMul: 1.05,
    windowGlowAdd: 0,
    snowCover: 0,
    leaves: 0,
    foliage: 'summer',
  },
  autumn: {
    label: 'Herbst',
    daylightScale: 1.07,
    morningFogMul: 1.75,
    weights: { clear: 0.18, cloudy: 0.3, rain: 0.2, thunderstorm: 0.05, fog: 0.23, snow: 0.04 },
    keyTint: { r: 1, g: 0.88, b: 0.7 },
    keyTintAmount: 0.16,
    keyIntensityMul: 0.97,
    fogDensityMul: 1.18,
    exposureMul: 0.98,
    windowGlowAdd: 0.05,
    snowCover: 0,
    leaves: 1,
    foliage: 'autumn',
  },
  winter: {
    label: 'Winter',
    daylightScale: 1.16,
    morningFogMul: 0.9,
    weights: { clear: 0.16, cloudy: 0.28, rain: 0.05, thunderstorm: 0, fog: 0.07, snow: 0.44 },
    keyTint: { r: 0.84, g: 0.92, b: 1 },
    keyTintAmount: 0.15,
    keyIntensityMul: 0.96,
    fogDensityMul: 1.1,
    exposureMul: 0.97,
    windowGlowAdd: 0.09,
    snowCover: 1,
    leaves: 0,
    foliage: 'winter',
  },
};

export function isSeason(value: unknown): value is Season {
  return value === 'spring' || value === 'summer' || value === 'autumn' || value === 'winter';
}

/** Jahreszeit eines Spieltags (Tag 1 = Frühling, Tag 2 = Sommer, Tag 3 = Herbst, Tag 4 = Winter, danach von vorn). */
export function seasonForDay(day: number): Season {
  const d = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  return SEASONS[(d - 1) % SEASONS.length]!;
}

export interface WeatherState {
  /** Aktuelles Ziel-Wetter (für Anzeige/Debug). */
  kind: WeatherKind;
  /** Aktuelle Jahreszeit. */
  season: Season;
  /** Regenstärke 0..1 (weich). */
  rain: number;
  /** Schneestärke 0..1 (weich). */
  snow: number;
  /** Gewitterstärke 0..1 (weich, steuert Blitze). */
  thunder: number;
  /** Nebelstärke 0..1 (weich). */
  fog: number;
  /** Nässe der Straße 0..1 (langsamer als Regen). */
  wetness: number;
  /** Bewölkung 0..1. */
  cloudiness: number;
  /** Abdunklung/Dunst 0..1. */
  gloom: number;
  /** Wind 0..1 (Wolkenzug, Wasserwellen). */
  wind: number;
  /** true = Automatik mit wechselnden Wetterlagen aktiv. */
  auto: boolean;
  /** Schnee auf Dächern/Gehwegen/Autos 0..1 (weich). */
  groundSnow: number;
  /** Fallende Blätter über der Straße 0..1 (weich). */
  leaves: number;
}

export interface WeatherSnapshot {
  kind: WeatherKind;
  auto: boolean;
  season: Season;
}

export const WEATHER_KINDS: readonly WeatherKind[] = ['clear', 'cloudy', 'rain', 'thunderstorm', 'fog', 'snow'];
export const WEATHER_LABELS: Readonly<Record<WeatherKind, string>> = {
  clear: 'Klar',
  cloudy: 'Bewölkt',
  rain: 'Regen',
  thunderstorm: 'Gewitter',
  fog: 'Nebel',
  snow: 'Schnee',
};

interface WeatherProfile {
  rain: number;
  snow: number;
  thunder: number;
  fog: number;
  cloudiness: number;
  gloom: number;
  wind: number;
}

const PROFILES: Readonly<Record<WeatherKind, WeatherProfile>> = {
  clear: { rain: 0, snow: 0, thunder: 0, fog: 0, cloudiness: 0.06, gloom: 0.03, wind: 0.14 },
  cloudy: { rain: 0, snow: 0, thunder: 0, fog: 0, cloudiness: 0.72, gloom: 0.32, wind: 0.34 },
  rain: { rain: 1, snow: 0, thunder: 0, fog: 0, cloudiness: 0.96, gloom: 0.66, wind: 0.62 },
  thunderstorm: { rain: 1, snow: 0, thunder: 1, fog: 0, cloudiness: 1, gloom: 0.84, wind: 0.92 },
  fog: { rain: 0, snow: 0, thunder: 0, fog: 1, cloudiness: 0.5, gloom: 0.42, wind: 0.05 },
  snow: { rain: 0, snow: 1, thunder: 0, fog: 0.1, cloudiness: 0.88, gloom: 0.2, wind: 0.3 },
};

/** Übergangsraten (1/s) für weiche, aber spürbare Wetterwechsel. */
const RAIN_RATE = 0.28;
const SNOW_RATE = 0.3;
const THUNDER_RATE = 0.24;
const FOG_RATE = 0.2;
const CLOUD_RATE = 0.22;
const GLOOM_RATE = 0.2;
const WIND_RATE = 0.25;
const WET_RATE = 0.22;
const DRY_RATE = 0.055;

export function isWeatherKind(value: unknown): value is WeatherKind {
  return (
    value === 'clear' ||
    value === 'cloudy' ||
    value === 'rain' ||
    value === 'thunderstorm' ||
    value === 'fog' ||
    value === 'snow'
  );
}

function approach(current: number, target: number, dt: number, rate: number): number {
  const next = current + (target - current) * (1 - Math.exp(-dt * rate));
  return Math.abs(target - next) < 0.0005 ? target : next;
}

interface TransitionRow {
  kind: WeatherKind;
  weight: number;
}

/** Plausible Wetterfolgen für die Automatik (Gewichte > 0, Referenz/Modding). */
export const TRANSITIONS: Readonly<Record<WeatherKind, readonly TransitionRow[]>> = {
  clear: [
    { kind: 'clear', weight: 0.2 },
    { kind: 'cloudy', weight: 0.38 },
    { kind: 'rain', weight: 0.14 },
    { kind: 'thunderstorm', weight: 0.04 },
    { kind: 'fog', weight: 0.12 },
    { kind: 'snow', weight: 0.12 },
  ],
  cloudy: [
    { kind: 'clear', weight: 0.22 },
    { kind: 'cloudy', weight: 0.1 },
    { kind: 'rain', weight: 0.28 },
    { kind: 'thunderstorm', weight: 0.08 },
    { kind: 'fog', weight: 0.12 },
    { kind: 'snow', weight: 0.2 },
  ],
  rain: [
    { kind: 'clear', weight: 0.22 },
    { kind: 'cloudy', weight: 0.42 },
    { kind: 'rain', weight: 0.06 },
    { kind: 'thunderstorm', weight: 0.18 },
    { kind: 'fog', weight: 0.04 },
    { kind: 'snow', weight: 0.08 },
  ],
  thunderstorm: [
    { kind: 'rain', weight: 0.5 },
    { kind: 'cloudy', weight: 0.32 },
    { kind: 'clear', weight: 0.18 },
  ],
  fog: [
    { kind: 'clear', weight: 0.34 },
    { kind: 'cloudy', weight: 0.4 },
    { kind: 'rain', weight: 0.14 },
    { kind: 'snow', weight: 0.12 },
  ],
  snow: [
    { kind: 'clear', weight: 0.24 },
    { kind: 'cloudy', weight: 0.44 },
    { kind: 'fog', weight: 0.1 },
    { kind: 'snow', weight: 0.22 },
  ],
};

function pickNextKind(current: WeatherKind, roll: number, season: Season = 'spring'): WeatherKind {
  // Jahreszeit bestimmt die Häufigkeit der Wetterlagen; gleiche Lage bleibt leicht bevorzugt.
  const seasonWeights = SEASON_PROFILES[season].weights;
  const rows = (Object.keys(seasonWeights) as WeatherKind[])
    .map((kind) => ({ kind, weight: seasonWeights[kind] ?? 0 }))
    .filter((row) => row.weight > 0 && row.kind !== current);
  let total = 0;
  for (const row of rows) total += row.weight;
  if (total <= 0.0001) return 'cloudy';
  let cursor = clamp(roll, 0, 0.9999) * total;
  for (const row of rows) {
    cursor -= row.weight;
    if (cursor < 0) return row.kind;
  }
  return rows[rows.length - 1]!.kind;
}

/** Sichtweiten-Faktor 0..1 für Polizei, Hubschrauber und Fernsicht (Nebel/Regen/Schnee senken ihn). */
export function weatherVisibilityFactor(state: Pick<WeatherState, 'rain' | 'snow' | 'fog' | 'thunder'>): number {
  const fog = clamp(state.fog, 0, 1);
  const rain = clamp(state.rain, 0, 1);
  const snow = clamp(state.snow, 0, 1);
  const thunder = clamp(state.thunder, 0, 1);
  return clamp(1 - fog * 0.62 - rain * 0.22 - snow * 0.34 - thunder * 0.08, 0.3, 1);
}

function holdFor(kind: WeatherKind, rng: () => number): number {
  if (kind === 'thunderstorm') return 18 + rng() * 12;
  if (kind === 'rain') return 16 + rng() * 12;
  if (kind === 'snow') return 26 + rng() * 18;
  if (kind === 'fog') return 24 + rng() * 16;
  if (kind === 'clear') return 22 + rng() * 18;
  return 18 + rng() * 14;
}

/**
 * Wetter-Steuerung mit weichen Übergängen und optionaler Automatik.
 * `update(dt)` ist deterministisch (Seed) und clampt dt, damit Tab-Wechsel keine Sprünge machen.
 */
export class WeatherSystem {
  readonly state: WeatherState;
  private readonly rng: () => number;
  private holdSeconds = 0;

  constructor(seed = 0x5eed1, season: Season = 'spring') {
    this.rng = mulberry32(seed);
    this.state = {
      kind: 'clear',
      season: isSeason(season) ? season : 'spring',
      rain: 0,
      snow: 0,
      thunder: 0,
      fog: 0,
      wetness: 0,
      cloudiness: PROFILES.clear.cloudiness,
      gloom: PROFILES.clear.gloom,
      wind: PROFILES.clear.wind,
      auto: true,
      groundSnow: 0,
      leaves: 0,
    };
    this.state.groundSnow = SEASON_PROFILES[this.state.season].snowCover * 0.45;
    this.holdSeconds = 20 + this.rng() * 18;
  }

  /** Wechselt die Jahreszeit (Spieltag-Rhythmus). Das Wetter bleibt, die Häufigkeiten ändern sich. */
  setSeason(season: Season): void {
    if (!isSeason(season)) return;
    this.state.season = season;
  }

  /** Setzt das Wetter sofort (z. B. aus dem Speicherstand oder für Tests). */
  restore(kind: WeatherKind, auto = true, season?: Season): void {
    if (isSeason(season)) this.state.season = season;
    const p = PROFILES[kind];
    this.state.kind = kind;
    this.state.auto = auto;
    this.state.groundSnow = SEASON_PROFILES[this.state.season].snowCover * (kind === 'snow' ? 1 : 0.7);
    this.state.leaves = SEASON_PROFILES[this.state.season].leaves;
    this.state.rain = p.rain;
    this.state.snow = p.snow;
    this.state.thunder = p.thunder;
    this.state.fog = p.fog;
    this.state.wetness = kind === 'rain' || kind === 'thunderstorm' ? 1 : kind === 'snow' ? 0.25 : 0;
    this.state.cloudiness = p.cloudiness;
    this.state.gloom = p.gloom;
    this.state.wind = p.wind;
    this.holdSeconds = holdFor(kind, this.rng);
  }

  /**
   * Stellt das Wetter manuell um. Standardmäßig wird die Automatik angehalten,
   * damit der gewählte Zustand (z. B. beim Debug-Test) stehen bleibt.
   */
  setWeather(kind: WeatherKind, options: { immediate?: boolean; keepAuto?: boolean } = {}): void {
    this.state.kind = kind;
    if (!options.keepAuto) this.state.auto = false;
    if (options.immediate) {
      const p = PROFILES[kind];
      this.state.rain = p.rain;
      this.state.snow = p.snow;
      this.state.thunder = p.thunder;
      this.state.fog = p.fog;
      this.state.cloudiness = p.cloudiness;
      this.state.gloom = p.gloom;
      this.state.wind = p.wind;
      if (kind === 'rain' || kind === 'thunderstorm') this.state.wetness = 1;
      else if (kind === 'snow') this.state.wetness = Math.max(this.state.wetness, 0.25);
    }
    this.holdSeconds = holdFor(kind, this.rng);
  }

  setAuto(enabled: boolean): void {
    this.state.auto = enabled;
    if (enabled) this.holdSeconds = Math.max(5, this.holdSeconds);
  }

  /** Nächster Wettertyp in der Reihenfolge klar → bewoelkt → Regen → Gewitter → Nebel → Schnee → klar. */
  cycleWeather(options: { immediate?: boolean; keepAuto?: boolean } = {}): WeatherKind {
    const index = WEATHER_KINDS.indexOf(this.state.kind);
    const next = WEATHER_KINDS[(index + 1) % WEATHER_KINDS.length]!;
    this.setWeather(next, options);
    return next;
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const step = Math.min(dt, 0.1);

    if (this.state.auto) {
      this.holdSeconds -= step;
      if (this.holdSeconds <= 0) {
        const next = pickNextKind(this.state.kind, this.rng(), this.state.season);
        this.state.kind = next;
        this.holdSeconds = holdFor(next, this.rng);
      }
    }

    const target = PROFILES[this.state.kind];
    this.state.rain = approach(this.state.rain, target.rain, step, RAIN_RATE);
    this.state.snow = approach(this.state.snow, target.snow, step, SNOW_RATE);
    this.state.thunder = approach(this.state.thunder, target.thunder, step, THUNDER_RATE);
    this.state.fog = approach(this.state.fog, target.fog, step, FOG_RATE);
    this.state.cloudiness = approach(this.state.cloudiness, target.cloudiness, step, CLOUD_RATE);
    this.state.gloom = approach(this.state.gloom, target.gloom, step, GLOOM_RATE);
    this.state.wind = approach(this.state.wind, target.wind, step, WIND_RATE);

    // Straße wird im Regen schnell nass, im Schnee leicht feucht und trocknet danach langsam aus.
    const wetTarget = Math.max(this.state.rain, this.state.snow * 0.25);
    const wetRate = wetTarget > this.state.wetness ? WET_RATE : DRY_RATE;
    this.state.wetness = approach(this.state.wetness, wetTarget, step, wetRate);

    // Schneedecke (Dächer/Gehwege/Autos) und fallende Blätter weich nachführen.
    const seasonProfile = SEASON_PROFILES[this.state.season];
    const snowTarget = seasonProfile.snowCover > 0 ? Math.max(seasonProfile.snowCover * 0.7, this.state.snow) : this.state.snow * 0.5;
    this.state.groundSnow = approach(this.state.groundSnow, snowTarget, step, SNOW_RATE);
    this.state.leaves = approach(this.state.leaves, seasonProfile.leaves, step, 0.3);
  }

  serialize(): WeatherSnapshot {
    return { kind: this.state.kind, auto: this.state.auto, season: this.state.season };
  }

  restoreSnapshot(snapshot: unknown): boolean {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const raw = snapshot as { kind?: unknown; auto?: unknown; season?: unknown };
    if (!isWeatherKind(raw.kind)) return false;
    this.restore(raw.kind, raw.auto !== false, isSeason(raw.season) ? raw.season : undefined);
    return true;
  }
}

function mixToward(base: Rgb, target: Rgb, t: number): Rgb {
  return {
    r: lerp(base.r, target.r, t),
    g: lerp(base.g, target.g, t),
    b: lerp(base.b, target.b, t),
  };
}

function clamp01(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 1);
}

/**
 * Wendet die Jahreszeit weich auf den Tag-/Nacht-Zustand an (Lichtfarbe, Nebel, Belichtung, Fenster).
 * Wird vor `applyWeatherToDayState` aufgerufen.
 */
export function applySeasonToDayState(state: DayCycleState, season: Season): DayCycleState {
  const profile = SEASON_PROFILES[season] ?? SEASON_PROFILES.spring;
  const keyColor = mixToward(state.keyColor, profile.keyTint, profile.keyTintAmount);
  return {
    ...state,
    keyColor: { r: clamp01(keyColor.r), g: clamp01(keyColor.g), b: clamp01(keyColor.b) },
    keyIntensity: state.keyIntensity * profile.keyIntensityMul,
    fogDensity: state.fogDensity * profile.fogDensityMul,
    exposure: state.exposure * profile.exposureMul,
    windowGlow: clamp(state.windowGlow + profile.windowGlowAdd, 0, 1.05),
  };
}

/** Baumfarbe einer Jahreszeit für die Welt (linear RGB): Frühling frisch, Herbst gelb/rot, Winter kahl. */
export function seasonFoliageColor(season: Season, variant = 0): Rgb {
  switch (season) {
    case 'autumn': {
      // Gelb, Orange und Rot im Wechsel.
      const pick = Math.abs(Math.floor(variant)) % 3;
      if (pick === 0) return { r: 0.78, g: 0.58, b: 0.08 };
      if (pick === 1) return { r: 0.8, g: 0.32, b: 0.06 };
      return { r: 0.62, g: 0.1, b: 0.06 };
    }
    case 'winter':
      return { r: 0.5, g: 0.55, b: 0.58 };
    case 'spring':
      return { r: 0.34, g: 0.66, b: 0.24 };
    case 'summer':
    default:
      return { r: 0.2, g: 0.5, b: 0.16 };
  }
}

const OVERCAST_TOP: Rgb = { r: 0.3, g: 0.33, b: 0.38 };
const OVERCAST_BOTTOM: Rgb = { r: 0.16, g: 0.18, b: 0.22 };
const OVERCAST_ZENITH: Rgb = { r: 0.2, g: 0.24, b: 0.31 };
const OVERCAST_HORIZON: Rgb = { r: 0.34, g: 0.37, b: 0.42 };
const OVERCAST_FOG: Rgb = { r: 0.3, g: 0.33, b: 0.38 };
const RAIN_KEY: Rgb = { r: 0.78, g: 0.84, b: 0.95 };
const FOG_COLOR_DAY: Rgb = { r: 0.6, g: 0.63, b: 0.66 };
const FOG_COLOR_NIGHT: Rgb = { r: 0.06, g: 0.07, b: 0.1 };
const SNOW_TOP: Rgb = { r: 0.62, g: 0.68, b: 0.8 };
const SNOW_BOTTOM: Rgb = { r: 0.42, g: 0.48, b: 0.6 };
const SNOW_ZENITH: Rgb = { r: 0.34, g: 0.44, b: 0.62 };
const SNOW_HORIZON: Rgb = { r: 0.6, g: 0.66, b: 0.74 };
const SNOW_FOG: Rgb = { r: 0.56, g: 0.62, b: 0.7 };
const STORM_KEY: Rgb = { r: 0.62, g: 0.68, b: 0.84 };

/**
 * Wendet den Wetterzustand weich auf den Tag-/Nacht-Zustand an.
 * Alle Werte bleiben stetig (keine Sprünge) und gültig für Shader/Lichter.
 */
export function applyWeatherToDayState(state: DayCycleState, weather: WeatherState): DayCycleState {
  const cloud = clamp(weather.cloudiness, 0, 1);
  const gloom = clamp(weather.gloom, 0, 1);
  const rain = clamp(weather.rain, 0, 1);
  const snow = clamp(weather.snow, 0, 1);
  const fog = clamp(weather.fog, 0, 1);
  const thunder = clamp(weather.thunder, 0, 1);
  const day = 1 - clamp(state.nightFactor, 0, 1);
  // Bewölkung hellt den Himmel tagsüber grau auf, nachts bleibt er dunkel.
  const skyWeight = cloud * (0.15 + 0.85 * day);
  const shade = 0.18 + 0.82 * day;

  let cloudTop = mixToward(
    state.cloudTop,
    { r: OVERCAST_TOP.r * shade, g: OVERCAST_TOP.g * shade, b: OVERCAST_TOP.b * shade },
    cloud * 0.9,
  );
  let cloudBottom = mixToward(
    state.cloudBottom,
    { r: OVERCAST_BOTTOM.r * shade, g: OVERCAST_BOTTOM.g * shade, b: OVERCAST_BOTTOM.b * shade },
    cloud * 0.9,
  );
  let skyZenith = mixToward(
    state.skyZenith,
    { r: OVERCAST_ZENITH.r * shade, g: OVERCAST_ZENITH.g * shade, b: OVERCAST_ZENITH.b * shade },
    skyWeight * 0.72,
  );
  let skyHorizon = mixToward(
    state.skyHorizon,
    { r: OVERCAST_HORIZON.r * shade, g: OVERCAST_HORIZON.g * shade, b: OVERCAST_HORIZON.b * shade },
    skyWeight * 0.6,
  );
  let fogColor = mixToward(
    state.fogColor,
    { r: OVERCAST_FOG.r * shade, g: OVERCAST_FOG.g * shade, b: OVERCAST_FOG.b * shade },
    skyWeight * 0.65,
  );
  let keyColor = mixToward(state.keyColor, RAIN_KEY, cloud * 0.35);
  let keyIntensity = state.keyIntensity * (1 - 0.52 * gloom) * (1 - 0.12 * rain);
  let sunDiscIntensity = state.sunDiscIntensity * (1 - 0.9 * clamp(cloud * 0.8 + rain * 0.4, 0, 1));
  let hemisphereIntensity = state.hemisphereIntensity * (1 - 0.18 * gloom);
  let fogDensity = state.fogDensity * (1 + 0.55 * cloud + 0.35 * rain);
  let cloudCoverage = clamp(state.cloudCoverage + cloud * 0.5 - (1 - cloud) * 0.04, 0.12, 1);
  let windowGlow = clamp(state.windowGlow + gloom * 0.22, 0, 1.05);
  const visibilityLoss = clamp(cloud * 0.55 + rain * 0.35, 0, 1);
  let starVisibility = state.starVisibility * (1 - 0.92 * visibilityLoss);
  let exposure = state.exposure * (1 - 0.1 * gloom);

  // Gewitter: dunkler, kühler, kräftiger Wind.
  if (thunder > 0.001) {
    keyIntensity *= 1 - 0.16 * thunder;
    hemisphereIntensity *= 1 - 0.12 * thunder;
    exposure *= 1 - 0.06 * thunder;
    keyColor = mixToward(keyColor, STORM_KEY, thunder * 0.3);
    fogDensity *= 1 + 0.12 * thunder;
  }

  // Schnee: kalte, helle Wolken und weicher Dunst; Fenster leuchten warm dagegen.
  if (snow > 0.001) {
    cloudTop = mixToward(cloudTop, { r: SNOW_TOP.r * shade, g: SNOW_TOP.g * shade, b: SNOW_TOP.b * shade }, snow * 0.7);
    cloudBottom = mixToward(
      cloudBottom,
      { r: SNOW_BOTTOM.r * shade, g: SNOW_BOTTOM.g * shade, b: SNOW_BOTTOM.b * shade },
      snow * 0.7,
    );
    skyZenith = mixToward(
      skyZenith,
      { r: SNOW_ZENITH.r * shade, g: SNOW_ZENITH.g * shade, b: SNOW_ZENITH.b * shade },
      snow * skyWeight * 0.7,
    );
    skyHorizon = mixToward(
      skyHorizon,
      { r: SNOW_HORIZON.r * shade, g: SNOW_HORIZON.g * shade, b: SNOW_HORIZON.b * shade },
      snow * skyWeight * 0.65,
    );
    fogColor = mixToward(fogColor, { r: SNOW_FOG.r * shade, g: SNOW_FOG.g * shade, b: SNOW_FOG.b * shade }, snow * skyWeight * 0.55);
    keyIntensity *= 1 - 0.22 * snow;
    hemisphereIntensity *= 1 - 0.06 * snow;
    fogDensity *= 1 + 0.5 * snow;
    windowGlow = clamp(windowGlow + snow * 0.14, 0, 1.05);
  }

  // Nebel: dichte, helle Suppe am Tag, dunkle Schwaden nachts; Sonne nur als Scheibe.
  if (fog > 0.001) {
    const fogTarget = mixToward(FOG_COLOR_NIGHT, FOG_COLOR_DAY, 0.08 + 0.92 * day);
    fogColor = mixToward(fogColor, fogTarget, fog * 0.85);
    skyZenith = mixToward(skyZenith, fogColor, fog * 0.8);
    skyHorizon = mixToward(skyHorizon, fogColor, fog * 0.9);
    cloudTop = mixToward(cloudTop, fogColor, fog * 0.55);
    cloudBottom = mixToward(cloudBottom, fogColor, fog * 0.55);
    fogDensity = state.fogDensity * (1 + 0.55 * cloud + 0.35 * rain) + fog * 0.022;
    keyIntensity *= 1 - 0.45 * fog;
    hemisphereIntensity *= 1 - 0.1 * fog;
    sunDiscIntensity *= 1 - 0.7 * fog;
    starVisibility *= 1 - 0.85 * fog;
    windowGlow = clamp(windowGlow + fog * 0.2, 0, 1.05);
    cloudCoverage = clamp(cloudCoverage + fog * 0.2, 0.12, 1);
  }

  return {
    ...state,
    keyColor,
    keyIntensity,
    sunDiscIntensity,
    hemisphereIntensity,
    skyZenith,
    skyHorizon,
    fogColor,
    fogDensity,
    cloudTop,
    cloudBottom,
    cloudCoverage,
    windowGlow,
    starVisibility,
    exposure,
  };
}
