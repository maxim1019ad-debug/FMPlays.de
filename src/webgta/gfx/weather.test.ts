import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateDayCycle } from './dayCycle.ts';
import {
  WEATHER_KINDS,
  WEATHER_LABELS,
  WeatherSystem,
  applyWeatherToDayState,
  isWeatherKind,
  type WeatherKind,
} from './weather.ts';

test('Wettertypen und Labels sind vollständig', () => {
  assert.deepEqual([...WEATHER_KINDS], ['clear', 'cloudy', 'rain']);
  assert.equal(WEATHER_LABELS.clear, 'Klar');
  assert.equal(WEATHER_LABELS.cloudy, 'Bewölkt');
  assert.equal(WEATHER_LABELS.rain, 'Regen');
  assert.equal(isWeatherKind('snow'), false);
  assert.equal(isWeatherKind('rain'), true);
});

test('Wetterwechsel laufen weich und deterministisch', () => {
  const a = new WeatherSystem(123);
  const b = new WeatherSystem(123);
  a.setWeather('rain');
  b.setWeather('rain');
  let prev = { ...a.state };
  for (let i = 0; i < 600; i += 1) {
    a.update(0.05);
    b.update(0.05);
    assert.ok(Math.abs(a.state.rain - prev.rain) < 0.05, 'Regen springt nicht');
    assert.ok(Math.abs(a.state.gloom - prev.gloom) < 0.05, 'Dunst springt nicht');
    assert.ok(Math.abs(a.state.cloudiness - prev.cloudiness) < 0.05, 'Wolken springen nicht');
    assert.ok(a.state.wetness >= prev.wetness - 1e-9, 'Nässe steigt im Regen monoton');
    prev = { ...a.state };
  }
  assert.deepEqual(a.state, b.state);
  assert.ok(a.state.rain > 0.95, `Regen erreicht voll: ${a.state.rain}`);
  assert.ok(a.state.wetness > 0.9, `Nässe erreicht hoch: ${a.state.wetness}`);
});

test('Bei klarem Wetter trocknet die Straße langsam aus', () => {
  const weather = new WeatherSystem(7);
  weather.restore('rain');
  weather.setWeather('clear', { immediate: true });
  assert.ok(weather.state.rain < 0.01, 'Regen sofort aus');
  assert.ok(weather.state.cloudiness < 0.1, 'Wolken sofort weg');
  // Nässe bleibt zunächst als Rest erhalten.
  assert.ok(weather.state.wetness > 0.9, 'Nässe bleibt direkt nach dem Regen');
  for (let i = 0; i < 200; i += 1) weather.update(0.1);
  assert.ok(weather.state.wetness < 0.5, `nach 20 s abgetrocknet: ${weather.state.wetness}`);
  for (let i = 0; i < 1200; i += 1) weather.update(0.1);
  assert.ok(weather.state.wetness < 0.02, `nach 140 s fast trocken: ${weather.state.wetness}`);
});

test('Automatik erzeugt kurze Regenschauer und wechselt zurück', () => {
  const weather = new WeatherSystem(0x5eed1);
  let sawRain = false;
  let rainStart = -1;
  let maxRainDuration = 0;
  let steps = 0;
  for (let i = 0; i < 4000; i += 1) {
    weather.update(0.1);
    steps += 1;
    if (weather.state.rain > 0.6) {
      if (!sawRain) {
        sawRain = true;
        rainStart = steps;
      }
    } else if (sawRain && weather.state.kind !== 'rain' && weather.state.rain < 0.05) {
      maxRainDuration = Math.max(maxRainDuration, steps - rainStart);
      sawRain = false;
    }
  }
  assert.ok(maxRainDuration > 0, 'Mindestens ein Schauer begann und endete');
  assert.ok(!sawRain || weather.state.kind === 'rain', 'Schauer sind zeitlich begrenzt');
});

test('Wetter wirkt weich auf den Tag-Nacht-Zustand', () => {
  const noon = evaluateDayCycle(12.5);
  const night = evaluateDayCycle(0);
  const clear = new WeatherSystem(1);
  clear.restore('clear');
  const rain = new WeatherSystem(1);
  rain.restore('rain');
  const cloudy = new WeatherSystem(1);
  cloudy.restore('cloudy');

  const noonClear = applyWeatherToDayState(noon, clear.state);
  const noonCloudy = applyWeatherToDayState(noon, cloudy.state);
  const noonRain = applyWeatherToDayState(noon, rain.state);
  const nightRain = applyWeatherToDayState(night, rain.state);

  assert.ok(noonRain.cloudCoverage > noonClear.cloudCoverage);
  assert.ok(noonCloudy.cloudCoverage > noonClear.cloudCoverage);
  assert.ok(noonRain.keyIntensity < noonClear.keyIntensity * 0.6, 'Regen dunkelt das Sonnenlicht ab');
  assert.ok(noonRain.fogDensity > noonClear.fogDensity, 'Regen erhöht den Nebel');
  assert.ok(noonRain.sunDiscIntensity < noonClear.sunDiscIntensity, 'Sonne verschwindet hinter Wolken');
  assert.ok(noonRain.exposure < noonClear.exposure, 'Belichtung sinkt bei Regen');
  assert.ok(noonRain.windowGlow >= noonClear.windowGlow, 'Fenster leuchten bei Regen etwas früher');
  // Nachts bleibt der Himmel dunkel, Sterne werden von Wolken verdeckt.
  assert.ok(nightRain.starVisibility < night.starVisibility * 0.2);
  assert.ok(nightRain.skyZenith.r < 0.12, 'Nachthimmel wird nicht grau aufgehellt');

  // Stetigkeit über leichte Wetteränderungen.
  let prev = noonClear;
  for (let i = 1; i <= 50; i += 1) {
    const t = i / 50;
    const kind: WeatherKind = t < 0.34 ? 'clear' : t < 0.67 ? 'cloudy' : 'rain';
    const sys = new WeatherSystem(1);
    sys.restore(kind);
    const curr = applyWeatherToDayState(noon, sys.state);
    assert.ok(Math.abs(curr.fogDensity - prev.fogDensity) < 0.005, 'Nebeldichte springt nicht');
    assert.ok(Math.abs(curr.keyIntensity - prev.keyIntensity) < 0.8, 'Lichtstärke springt nicht');
    prev = curr;
  }
});

test('Wetterstand lässt sich speichern und wiederherstellen', () => {
  const weather = new WeatherSystem(99);
  weather.restore('rain', true);
  const snap = weather.serialize();
  assert.deepEqual(snap, { kind: 'rain', auto: true });

  const restored = new WeatherSystem(5);
  assert.equal(restored.restoreSnapshot(snap), true);
  assert.equal(restored.state.kind, 'rain');
  assert.ok(restored.state.rain === 1 && restored.state.wetness === 1);
  assert.equal(restored.state.auto, true);
  assert.equal(restored.restoreSnapshot({ kind: 'hail' }), false);
  assert.equal(restored.restoreSnapshot(null), false);
});

test('Manueller Wetterwechsel hält die Automatik an, Zyklus rotiert', () => {
  const weather = new WeatherSystem(3);
  weather.setWeather('clear');
  assert.equal(weather.state.auto, false);
  assert.equal(weather.cycleWeather(), 'cloudy');
  assert.equal(weather.cycleWeather(), 'rain');
  assert.equal(weather.cycleWeather(), 'clear');
  weather.setAuto(true);
  assert.equal(weather.state.auto, true);
});
