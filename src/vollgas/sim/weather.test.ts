import { describe, expect, it } from 'vitest';
import { advanceVehicle, createVehicleState, makeInput, stepVehicle } from './physics.ts';
import { getVehicle } from './vehicles.ts';
import { parseMoodId } from './vehicles.ts';
import {
  DYNAMIC_DAY_TO_NIGHT_SECONDS,
  DYNAMIC_CYCLE_SECONDS,
  WET_GRIP,
  gripFactor,
  headlightsOn,
  isWetMood,
  lightningChance,
  moodForPhase,
  moodForPhaseFrom,
  moodLabel,
  nextLightningDelay,
  parseWeather,
  parseWeatherFields,
  pedFactor,
  phaseForMood,
  rainDropCount,
  secondsDayToNight,
  serializeWeather,
  stepPhase,
  weatherToStorage,
} from './weather.ts';

const road = (wet: boolean) => ({
  surface: 'road' as const,
  wet,
  isBlocked: () => false,
});

describe('Tageszeit-Zustand', () => {
  it('läuft langsam durch und ist nach 6 bis 8 Minuten bei Nacht', () => {
    expect(DYNAMIC_CYCLE_SECONDS).toBeGreaterThanOrEqual(360);
    expect(DYNAMIC_CYCLE_SECONDS).toBeLessThanOrEqual(480 * 1.6);
    expect(secondsDayToNight() / 60).toBeGreaterThanOrEqual(6);
    expect(secondsDayToNight() / 60).toBeLessThanOrEqual(8);
    expect(DYNAMIC_DAY_TO_NIGHT_SECONDS).toBeCloseTo(360, 5);

    // Start mittags (Phase 0): nach 3,5 min noch Tag, nach 6 min Nacht.
    let phase = 0;
    expect(moodForPhase(phase)).toBe('day');
    for (let t = 0; t < 210; t += 1) phase = stepPhase(phase, 1);
    expect(moodForPhase(phase)).toBe('day');
    for (let t = 0; t < 156; t += 1) phase = stepPhase(phase, 1);
    expect(moodForPhase(phase)).toBe('night');
    expect(phaseForMood('day')).toBeLessThan(0.35);
  });

  it('geht Tag -> Abend -> Nacht -> Tag mit Umlauf', () => {
    expect(moodForPhase(0.0)).toBe('day');
    expect(moodForPhase(0.34)).toBe('day');
    expect(moodForPhase(0.35)).toBe('evening');
    expect(moodForPhase(0.49)).toBe('evening');
    expect(moodForPhase(0.5)).toBe('night');
    expect(moodForPhase(0.99)).toBe('night');
    // Ein voller Umlauf bringt wieder Tag.
    let phase = 0;
    for (let i = 0; i < 10; i += 1) phase = stepPhase(phase, DYNAMIC_CYCLE_SECONDS / 10);
    expect(phase).toBeCloseTo(0, 3);
    expect(moodForPhase(phase)).toBe('day');
  });

  it('Regen bleibt Regen, auch bei dynamischer Tageszeit', () => {
    expect(moodForPhaseFrom('rain', 0.05)).toBe('rain');
    expect(moodForPhaseFrom('day', 0.6)).toBe('night');
    expect(moodForPhaseFrom('day', 0.42)).toBe('evening');
  });

  it('Kennt alle vier Stimmungen', () => {
    expect(moodLabel('day')).toBe('Tag');
    expect(moodLabel('evening')).toBe('Abend');
    expect(moodLabel('night')).toBe('Nacht');
    expect(moodLabel('rain')).toBe('Regen');
    expect(parseMoodId('night')).toBe('night');
    expect(parseMoodId('rain')).toBe('rain');
    expect(parseMoodId('schnee', 'evening')).toBe('evening');
  });
});

describe('Grip bei Nässe', () => {
  it('trocken 1,0 und nass 0,85', () => {
    expect(WET_GRIP).toBeCloseTo(0.85, 5);
    expect(gripFactor(false)).toBe(1);
    expect(gripFactor(true)).toBeCloseTo(0.85, 5);
    expect(isWetMood('rain')).toBe(true);
    expect(isWetMood('night')).toBe(false);
  });

  it('Bremsweg ist nass länger als trocken', () => {
    const spec = getVehicle('rally');
    const brakeDistance = (wet: boolean) => {
      const s = createVehicleState();
      s.speed = 30;
      s.vz = 30;
      const input = makeInput({ brake: 1 });
      let t = 0;
      while (s.speed > 0.5 && t < 10) {
        stepVehicle(s, input, 1 / 60, spec, road(wet));
        t += 1 / 60;
      }
      return Math.hypot(s.x, s.z);
    };
    const dry = brakeDistance(false);
    const wet = brakeDistance(true);
    expect(dry).toBeGreaterThan(10);
    expect(wet).toBeGreaterThan(dry * 1.15);
  });

  it('Wet bleibt trocken wie bisher: gleiche Beschleunigung und gleiche Haftung, wenn wet nicht gesetzt ist', () => {
    const spec = getVehicle('pfeil');
    const run = (opts: { surface?: 'road'; wet?: boolean }) => {
      const s = createVehicleState();
      advanceVehicle(s, makeInput({ throttle: 1 }), 2.5, spec, { surface: 'road', ...opts });
      return { speed: s.speed, yaw: s.yaw };
    };
    const plain = run({});
    const dry = run({ wet: false });
    expect(dry.speed).toBeCloseTo(plain.speed, 6);
    expect(dry.yaw).toBeCloseTo(plain.yaw, 6);
    const wetRun = run({ wet: true });
    expect(wetRun.speed).toBeLessThan(dry.speed);
  });

  it('Drift kommt bei Nässe leichter: mehr Quergeschwindigkeit in der Kurve', () => {
    const spec = getVehicle('bison');
    const corner = (wet: boolean) => {
      const s = createVehicleState();
      s.speed = 26;
      s.vz = 26;
      s.gear = 3;
      const input = makeInput({ throttle: 0.65, steer: 1 });
      for (let i = 0; i < 90; i += 1) stepVehicle(s, input, 1 / 60, spec, road(wet));
      return { lateral: Math.abs(s.lateralSpeed), skid: s.skid };
    };
    const dry = corner(false);
    const wet = corner(true);
    expect(wet.lateral).toBeGreaterThan(dry.lateral);
    expect(wet.skid).toBeGreaterThanOrEqual(dry.skid);
  });
});

describe('Licht an/aus', () => {
  it('Scheinwerfer Tag aus, Abend/Nacht/Regen an', () => {
    expect(headlightsOn('day')).toBe(false);
    expect(headlightsOn('evening')).toBe(true);
    expect(headlightsOn('night')).toBe(true);
    expect(headlightsOn('rain')).toBe(true);
  });

  it('Fußgänger nachts und bei Regen weniger, Regenpartikel am Handy weniger', () => {
    expect(pedFactor('day')).toBe(1);
    expect(pedFactor('night')).toBeLessThan(pedFactor('evening'));
    expect(pedFactor('rain')).toBeLessThan(pedFactor('day'));
    expect(rainDropCount('night', false)).toBe(0);
    expect(rainDropCount('rain', false)).toBeGreaterThan(rainDropCount('rain', true));
    expect(rainDropCount('rain', true)).toBeGreaterThan(100);
  });

  it('Blitze gibt es nur bei Regen, mit Abstand', () => {
    expect(lightningChance('night')).toBe(0);
    expect(lightningChance('rain')).toBeGreaterThan(0);
    expect(nextLightningDelay(0)).toBe(6);
    expect(nextLightningDelay(1)).toBe(14);
    expect(nextLightningDelay(0.5)).toBeCloseTo(10, 5);
  });
});

describe('Wetter bleibt nach Neuladen', () => {
  it('Stimmung und Dynamisch-Schalter überstehen Speichern und Laden', () => {
    for (const mood of ['day', 'evening', 'night', 'rain'] as const) {
      for (const dynamic of [false, true]) {
        const parsed = parseWeather(serializeWeather({ mood, dynamic }));
        expect(parsed).toEqual({ mood, dynamic });
      }
    }
  });

  it('Alte oder kaputte Speicherstände fallen auf Abend zurück', () => {
    expect(parseWeather(null)).toEqual({ mood: 'evening', dynamic: false });
    expect(parseWeather('kaputt')).toEqual({ mood: 'evening', dynamic: false });
    expect(parseWeatherFields({ mood: 'schnee', dynamic: 'ja' })).toEqual({ mood: 'evening', dynamic: false });
    expect(parseWeatherFields({ mood: 'rain' })).toEqual({ mood: 'rain', dynamic: false });
    expect(weatherToStorage({ mood: 'rain', dynamic: true })).toEqual({ mood: 'rain', dynamic: true });
  });
});
