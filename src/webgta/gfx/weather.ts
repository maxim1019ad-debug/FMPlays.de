import { clamp, lerp, mulberry32, type Rgb } from './noise';
import type { DayCycleState } from './dayCycle';

/**
 * Wetter-Modell als reine, deterministische Logik (ohne Three/DOM, in Tests nutzbar).
 *
 * Drei Zustände: klar (`clear`), bewoelkt (`cloudy`) und Regen (`rain`).
 * Übergänge laufen weich über wenige Sekunden; Nässe baut sich schneller auf als ab
 * (Pfützen trocknen bei klarem Wetter langsam aus). Automatik erzeugt kurze Schauer.
 */

export type WeatherKind = 'clear' | 'cloudy' | 'rain';

export interface WeatherState {
  /** Aktuelles Ziel-Wetter (für Anzeige/Debug). */
  kind: WeatherKind;
  /** Regenstärke 0..1 (weich). */
  rain: number;
  /** Nässe der Straße 0..1 (langsamer als Regen). */
  wetness: number;
  /** Bewölkung 0..1. */
  cloudiness: number;
  /** Abdunklung/Dunst 0..1. */
  gloom: number;
  /** Wind 0..1 (Wolkenzug, Wasserwellen). */
  wind: number;
  /** true = Automatik mit kurzen Schauern aktiv. */
  auto: boolean;
}

export interface WeatherSnapshot {
  kind: WeatherKind;
  auto: boolean;
}

export const WEATHER_KINDS: readonly WeatherKind[] = ['clear', 'cloudy', 'rain'];
export const WEATHER_LABELS: Readonly<Record<WeatherKind, string>> = {
  clear: 'Klar',
  cloudy: 'Bewölkt',
  rain: 'Regen',
};

interface WeatherProfile {
  rain: number;
  cloudiness: number;
  gloom: number;
  wind: number;
}

const PROFILES: Readonly<Record<WeatherKind, WeatherProfile>> = {
  clear: { rain: 0, cloudiness: 0.06, gloom: 0.03, wind: 0.14 },
  cloudy: { rain: 0, cloudiness: 0.72, gloom: 0.32, wind: 0.34 },
  rain: { rain: 1, cloudiness: 0.96, gloom: 0.66, wind: 0.62 },
};

/** Übergangsraten (1/s) für weiche, aber spürbare Wetterwechsel. */
const RAIN_RATE = 0.28;
const CLOUD_RATE = 0.22;
const GLOOM_RATE = 0.2;
const WIND_RATE = 0.25;
const WET_RATE = 0.22;
const DRY_RATE = 0.055;

export function isWeatherKind(value: unknown): value is WeatherKind {
  return value === 'clear' || value === 'cloudy' || value === 'rain';
}

function approach(current: number, target: number, dt: number, rate: number): number {
  const next = current + (target - current) * (1 - Math.exp(-dt * rate));
  return Math.abs(target - next) < 0.0005 ? target : next;
}

function pickNextKind(current: WeatherKind, roll: number): WeatherKind {
  if (current === 'rain') return roll < 0.5 ? 'cloudy' : 'clear';
  if (current === 'clear') {
    if (roll < 0.42) return 'cloudy';
    if (roll < 0.62) return 'rain';
    return 'clear';
  }
  // cloudy
  if (roll < 0.42) return 'rain';
  if (roll < 0.8) return 'clear';
  return 'cloudy';
}

/**
 * Wetter-Steuerung mit weichen Übergängen und optionaler Automatik.
 * `update(dt)` ist deterministisch (Seed) und clampt dt, damit Tab-Wechsel keine Sprünge machen.
 */
export class WeatherSystem {
  readonly state: WeatherState;
  private readonly rng: () => number;
  private holdSeconds = 0;

  constructor(seed = 0x5eed1) {
    this.rng = mulberry32(seed);
    this.state = {
      kind: 'clear',
      rain: 0,
      wetness: 0,
      cloudiness: PROFILES.clear.cloudiness,
      gloom: PROFILES.clear.gloom,
      wind: PROFILES.clear.wind,
      auto: true,
    };
    this.holdSeconds = 20 + this.rng() * 18;
  }

  /** Setzt das Wetter sofort (z. B. aus dem Speicherstand oder für Tests). */
  restore(kind: WeatherKind, auto = true): void {
    const p = PROFILES[kind];
    this.state.kind = kind;
    this.state.auto = auto;
    this.state.rain = p.rain;
    this.state.wetness = kind === 'rain' ? 1 : 0;
    this.state.cloudiness = p.cloudiness;
    this.state.gloom = p.gloom;
    this.state.wind = p.wind;
    this.holdSeconds = kind === 'rain' ? 16 + this.rng() * 10 : 22 + this.rng() * 16;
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
      this.state.cloudiness = p.cloudiness;
      this.state.gloom = p.gloom;
      this.state.wind = p.wind;
      if (kind === 'rain') this.state.wetness = 1;
    }
    this.holdSeconds = kind === 'rain' ? 16 + this.rng() * 10 : 22 + this.rng() * 16;
  }

  setAuto(enabled: boolean): void {
    this.state.auto = enabled;
    if (enabled) this.holdSeconds = Math.max(5, this.holdSeconds);
  }

  /** Nächster Wettertyp in der Reihenfolge klar → bewoelkt → Regen → klar. */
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
        const next = pickNextKind(this.state.kind, this.rng());
        this.state.kind = next;
        // Regen-Schauer sind kürzer als trockene Phasen.
        this.holdSeconds =
          next === 'rain' ? 14 + this.rng() * 10 : next === 'clear' ? 20 + this.rng() * 16 : 18 + this.rng() * 14;
      }
    }

    const target = PROFILES[this.state.kind];
    this.state.rain = approach(this.state.rain, target.rain, step, RAIN_RATE);
    this.state.cloudiness = approach(this.state.cloudiness, target.cloudiness, step, CLOUD_RATE);
    this.state.gloom = approach(this.state.gloom, target.gloom, step, GLOOM_RATE);
    this.state.wind = approach(this.state.wind, target.wind, step, WIND_RATE);

    // Straße wird im Regen schnell nass und trocknet danach langsam aus.
    const wetRate = this.state.rain > this.state.wetness ? WET_RATE : DRY_RATE;
    this.state.wetness = approach(this.state.wetness, this.state.rain, step, wetRate);
  }

  serialize(): WeatherSnapshot {
    return { kind: this.state.kind, auto: this.state.auto };
  }

  restoreSnapshot(snapshot: unknown): boolean {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const raw = snapshot as { kind?: unknown; auto?: unknown };
    if (!isWeatherKind(raw.kind)) return false;
    this.restore(raw.kind, raw.auto !== false);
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

const OVERCAST_TOP: Rgb = { r: 0.3, g: 0.33, b: 0.38 };
const OVERCAST_BOTTOM: Rgb = { r: 0.16, g: 0.18, b: 0.22 };
const OVERCAST_ZENITH: Rgb = { r: 0.2, g: 0.24, b: 0.31 };
const OVERCAST_HORIZON: Rgb = { r: 0.34, g: 0.37, b: 0.42 };
const OVERCAST_FOG: Rgb = { r: 0.3, g: 0.33, b: 0.38 };
const RAIN_KEY: Rgb = { r: 0.78, g: 0.84, b: 0.95 };

/**
 * Wendet den Wetterzustand weich auf den Tag-/Nacht-Zustand an.
 * Alle Werte bleiben stetig (keine Sprünge) und gültig für Shader/Lichter.
 */
export function applyWeatherToDayState(state: DayCycleState, weather: WeatherState): DayCycleState {
  const cloud = clamp(weather.cloudiness, 0, 1);
  const gloom = clamp(weather.gloom, 0, 1);
  const rain = clamp(weather.rain, 0, 1);
  const day = 1 - clamp(state.nightFactor, 0, 1);
  // Bewölkung hellt den Himmel tagsüber grau auf, nachts bleibt er dunkel.
  const skyWeight = cloud * (0.15 + 0.85 * day);
  const shade = 0.18 + 0.82 * day;

  const cloudTop = mixToward(
    state.cloudTop,
    { r: OVERCAST_TOP.r * shade, g: OVERCAST_TOP.g * shade, b: OVERCAST_TOP.b * shade },
    cloud * 0.9,
  );
  const cloudBottom = mixToward(
    state.cloudBottom,
    { r: OVERCAST_BOTTOM.r * shade, g: OVERCAST_BOTTOM.g * shade, b: OVERCAST_BOTTOM.b * shade },
    cloud * 0.9,
  );
  const skyZenith = mixToward(
    state.skyZenith,
    { r: OVERCAST_ZENITH.r * shade, g: OVERCAST_ZENITH.g * shade, b: OVERCAST_ZENITH.b * shade },
    skyWeight * 0.72,
  );
  const skyHorizon = mixToward(
    state.skyHorizon,
    { r: OVERCAST_HORIZON.r * shade, g: OVERCAST_HORIZON.g * shade, b: OVERCAST_HORIZON.b * shade },
    skyWeight * 0.6,
  );
  const fogColor = mixToward(
    state.fogColor,
    { r: OVERCAST_FOG.r * shade, g: OVERCAST_FOG.g * shade, b: OVERCAST_FOG.b * shade },
    skyWeight * 0.65,
  );
  const keyColor = mixToward(state.keyColor, RAIN_KEY, cloud * 0.35);

  const visibilityLoss = clamp(cloud * 0.55 + rain * 0.35, 0, 1);

  return {
    ...state,
    keyColor,
    keyIntensity: state.keyIntensity * (1 - 0.52 * gloom) * (1 - 0.12 * rain),
    sunDiscIntensity: state.sunDiscIntensity * (1 - 0.9 * clamp(cloud * 0.8 + rain * 0.4, 0, 1)),
    hemisphereIntensity: state.hemisphereIntensity * (1 - 0.18 * gloom),
    skyZenith,
    skyHorizon,
    fogColor,
    fogDensity: state.fogDensity * (1 + 0.55 * cloud + 0.35 * rain),
    cloudTop,
    cloudBottom,
    cloudCoverage: clamp(state.cloudCoverage + cloud * 0.5 - (1 - cloud) * 0.04, 0.12, 1),
    windowGlow: clamp(state.windowGlow + gloom * 0.22, 0, 1.05),
    starVisibility: state.starVisibility * (1 - 0.92 * visibilityLoss),
    exposure: state.exposure * (1 - 0.1 * gloom),
  };
}
