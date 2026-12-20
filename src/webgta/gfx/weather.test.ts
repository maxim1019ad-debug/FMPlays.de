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
  assert.deepEqual([...WEATHER_KINDS], ['clear', 'cloudy', 'rain', 'thunderstorm', 'fog', 'snow']);
  assert.equal(WEATHER_LABELS.clear, 'Klar');
  assert.equal(WEATHER_LABELS.cloudy, 'Bewölkt');
  assert.equal(WEATHER_LABELS.rain, 'Regen');
  assert.equal(WEATHER_LABELS.thunderstorm, 'Gewitter');
  assert.equal(WEATHER_LABELS.fog, 'Nebel');
  assert.equal(WEATHER_LABELS.snow, 'Schnee');
  assert.equal(isWeatherKind('snow'), true);
  assert.equal(isWeatherKind('hail'), false);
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

test('Nässe baut sich bei klarem Wetter nur langsam ab', () => {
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

test('Gewitter, Nebel und Schnee laufen weich und erreichen ihre Werte', () => {
  for (const kind of ['thunderstorm', 'fog', 'snow'] as const) {
    const weather = new WeatherSystem(11);
    weather.setWeather(kind);
    let prev = { ...weather.state };
    for (let i = 0; i < 400; i += 1) {
      weather.update(0.05);
      assert.ok(Math.abs(weather.state.gloom - prev.gloom) < 0.05, `${kind}: Dunst springt nicht`);
      assert.ok(Math.abs(weather.state.fog - prev.fog) < 0.05, `${kind}: Nebel springt nicht`);
      assert.ok(Math.abs(weather.state.snow - prev.snow) < 0.05, `${kind}: Schnee springt nicht`);
      prev = { ...weather.state };
    }
    if (kind === 'thunderstorm') {
      assert.ok(weather.state.thunder > 0.9 && weather.state.rain > 0.9);
      assert.ok(weather.state.wind > 0.8);
    } else if (kind === 'fog') {
      assert.ok(weather.state.fog > 0.9 && weather.state.rain < 0.01);
    } else {
      assert.ok(weather.state.snow > 0.9 && weather.state.rain < 0.01);
      assert.ok(weather.state.wetness > 0.15 && weather.state.wetness < 0.4);
    }
  }
});

test('Automatik wechselt zwischen Lagen und bleibt zeitlich begrenzt', () => {
  const weather = new WeatherSystem(0x5eed1);
  const seen = new Set<WeatherKind>();
  let changes = 0;
  for (let i = 0; i < 12000; i += 1) {
    weather.update(0.1);
    seen.add(weather.state.kind);
  }
  assert.ok(seen.size >= 4, `mehrere Wetterlagen in der Automatik: ${[...seen].join(',')}`);
  const sim = new WeatherSystem(0x5eed1);
  let prevKind = sim.state.kind;
  let lastSwitchStep = 0;
  let minGap = Infinity;
  let maxGap = 0;
  for (let i = 1; i <= 12000; i += 1) {
    sim.update(0.1);
    if (sim.state.kind !== prevKind) {
      const gap = i - lastSwitchStep;
      if (lastSwitchStep > 0) {
        minGap = Math.min(minGap, gap);
        maxGap = Math.max(maxGap, gap);
      }
      lastSwitchStep = i;
      prevKind = sim.state.kind;
      changes += 1;
    }
  }
  assert.ok(changes >= 4, `Automatik wechselt mehrfach: ${changes}`);
  assert.ok(minGap >= 100, `Lagen halten mindestens ~10 s: ${minGap * 0.1}s`);
  assert.ok(maxGap < 700, `Lagen wechseln spätestens nach ~70 s: ${maxGap * 0.1}s`);
});

test('Wetter wirkt weich auf den Tag-Nacht-Zustand', () => {
  const noon = evaluateDayCycle(12.5);
  const night = evaluateDayCycle(0);
  const stateFor = (kind: WeatherKind) => {
    const sys = new WeatherSystem(1);
    sys.restore(kind);
    return sys.state;
  };
  const noonClear = applyWeatherToDayState(noon, stateFor('clear'));
  const noonCloudy = applyWeatherToDayState(noon, stateFor('cloudy'));
  const noonRain = applyWeatherToDayState(noon, stateFor('rain'));
  const noonStorm = applyWeatherToDayState(noon, stateFor('thunderstorm'));
  const noonFog = applyWeatherToDayState(noon, stateFor('fog'));
  const noonSnow = applyWeatherToDayState(noon, stateFor('snow'));
  const nightRain = applyWeatherToDayState(night, stateFor('rain'));
  const nightFog = applyWeatherToDayState(night, stateFor('fog'));

  assert.ok(noonRain.cloudCoverage > noonClear.cloudCoverage);
  assert.ok(noonCloudy.cloudCoverage > noonClear.cloudCoverage);
  assert.ok(noonRain.keyIntensity < noonClear.keyIntensity * 0.6, 'Regen dunkelt das Sonnenlicht ab');
  assert.ok(noonRain.fogDensity > noonClear.fogDensity, 'Regen erhöht den Nebel');
  assert.ok(noonRain.sunDiscIntensity < noonClear.sunDiscIntensity, 'Sonne verschwindet hinter Wolken');
  assert.ok(noonRain.exposure < noonClear.exposure, 'Belichtung sinkt bei Regen');
  assert.ok(noonRain.windowGlow >= noonClear.windowGlow, 'Fenster leuchten bei Regen etwas früher');
  // Gewitter dunkler als Regen, Nebel deutlich dichter, Schnee kühler als klar.
  assert.ok(noonStorm.keyIntensity < noonRain.keyIntensity, 'Gewitter ist dunkler als Regen');
  assert.ok(noonFog.fogDensity > noonClear.fogDensity * 3, 'Nebel verdichtet den Dunst stark');
  assert.ok(noonFog.sunDiscIntensity < noonClear.sunDiscIntensity * 0.5);
  assert.ok(noonSnow.fogDensity > noonClear.fogDensity && noonSnow.keyIntensity < noonClear.keyIntensity);
  assert.ok(nightFog.fogColor.r < 0.15, 'Nachtnebel bleibt dunkel');
  assert.ok(noonFog.fogColor.r > nightFog.fogColor.r * 3, 'Tagnebel ist hell');
  // Nachts bleibt der Himmel dunkel, Sterne werden von Wolken verdeckt.
  assert.ok(nightRain.starVisibility < night.starVisibility * 0.2);
  assert.ok(nightRain.skyZenith.r < 0.12, 'Nachthimmel wird nicht grau aufgehellt');

  // Stetigkeit über leichte Wetteränderungen.
  let prev = noonClear;
  for (let i = 1; i <= 60; i += 1) {
    const kind = WEATHER_KINDS[Math.min(WEATHER_KINDS.length - 1, Math.floor((i / 61) * WEATHER_KINDS.length))]!;
    const curr = applyWeatherToDayState(noon, stateFor(kind));
    assert.ok(Math.abs(curr.fogDensity - prev.fogDensity) < 0.03, 'Nebeldichte springt nicht');
    assert.ok(Math.abs(curr.keyIntensity - prev.keyIntensity) < 1.2, 'Lichtstärke springt nicht');
    prev = curr;
  }
});

test('Wetterstand lässt sich speichern und wiederherstellen', () => {
  const weather = new WeatherSystem(99);
  weather.restore('rain', true);
  const snap = weather.serialize();
  assert.deepEqual(snap, { kind: 'rain', auto: true, season: 'spring' });

  const restored = new WeatherSystem(5);
  assert.equal(restored.restoreSnapshot(snap), true);
  assert.equal(restored.state.kind, 'rain');
  assert.ok(restored.state.rain === 1 && restored.state.wetness === 1);
  assert.equal(restored.state.auto, true);

  const snow = new WeatherSystem(5);
  assert.equal(snow.restoreSnapshot({ kind: 'snow', auto: false }), true);
  assert.equal(snow.state.kind, 'snow');
  assert.ok(snow.state.snow === 1 && snow.state.auto === false);

  assert.equal(restored.restoreSnapshot({ kind: 'hail' }), false);
  assert.equal(restored.restoreSnapshot(null), false);
});

test('Manueller Wetterwechsel hält die Automatik an, Zyklus rotiert durch alle Lagen', () => {
  const weather = new WeatherSystem(3);
  weather.setWeather('clear');
  assert.equal(weather.state.auto, false);
  assert.equal(weather.cycleWeather(), 'cloudy');
  assert.equal(weather.cycleWeather(), 'rain');
  assert.equal(weather.cycleWeather(), 'thunderstorm');
  assert.equal(weather.cycleWeather(), 'fog');
  assert.equal(weather.cycleWeather(), 'snow');
  assert.equal(weather.cycleWeather(), 'clear');
  weather.setAuto(true);
  assert.equal(weather.state.auto, true);
});
