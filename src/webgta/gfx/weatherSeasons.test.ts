import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SEASONS,
  SEASON_LABELS,
  SEASON_PROFILES,
  WeatherSystem,
  applySeasonToDayState,
  applyWeatherToDayState,
  isSeason,
  seasonFoliageColor,
  seasonForDay,
  weatherVisibilityFactor,
  type Season,
  type WeatherKind,
} from './weather.ts';
import { evaluateDayCycle } from './dayCycle.ts';
import { surfaceFactors } from '../vehicle/surface.ts';
import { VehiclePhysics, type VehicleInputState } from '../vehicle/VehiclePhysics.ts';
import { getVehicleSpec } from '../vehicle/vehicleData.ts';
import { SaveManager, sanitizeSave } from '../save/SaveManager.ts';

const DT = 1 / 60;
const brakeInput: VehicleInputState = { throttle: 0, brake: 1, steer: 0, handbrake: false, nitro: false };

function brakeDistance(wetness: number, snow: number): number {
  const p = new VehiclePhysics(getVehicleSpec('kestrel240'));
  p.reset(0, 0, 0);
  p.vz = 25;
  let dist = 0;
  for (let i = 0; i < 2400; i += 1) {
    p.step(DT, brakeInput, [], { surface: 'asphalt', wetness, snow });
    dist += p.speed * DT;
    if (p.speed < 0.5) break;
  }
  return dist;
}

class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

test('Jahreszeiten wechseln im Spieltag-Rhythmus (Frühling, Sommer, Herbst, Winter)', () => {
  assert.deepEqual([...SEASONS], ['spring', 'summer', 'autumn', 'winter']);
  assert.equal(seasonForDay(1), 'spring');
  assert.equal(seasonForDay(2), 'summer');
  assert.equal(seasonForDay(3), 'autumn');
  assert.equal(seasonForDay(4), 'winter');
  assert.equal(seasonForDay(5), 'spring');
  assert.equal(seasonForDay(400), 'winter');
  assert.equal(SEASON_LABELS.autumn, 'Herbst');
  assert.equal(isSeason('winter'), true);
  assert.equal(isSeason('monsoon'), false);
});

test('Jede Jahreszeit ändert Tageslichtlänge, Beleuchtung und Baumfarbe', () => {
  // Tageslicht: Mittags gleich, morgens/abends im Sommer hell, im Winter dunkel.
  const summerMorning = evaluateDayCycle(7.2, { season: 'summer' });
  const winterMorning = evaluateDayCycle(7.2, { season: 'winter' });
  assert.ok(summerMorning.sunAltitude > winterMorning.sunAltitude, 'Sommer hat morgens mehr Tageslicht');
  assert.ok(summerMorning.nightFactor < winterMorning.nightFactor, 'Winter ist morgens noch dunkler');
  const summerEvening = evaluateDayCycle(18.4, { season: 'summer' });
  const winterEvening = evaluateDayCycle(18.4, { season: 'winter' });
  assert.ok(summerEvening.sunAltitude > winterEvening.sunAltitude, 'Sommer hat abends mehr Tageslicht');

  const noon = evaluateDayCycle(12.5);
  const lightFor = (season: Season) => applySeasonToDayState(noon, season);
  const summer = lightFor('summer');
  const autumn = lightFor('autumn');
  const winter = lightFor('winter');
  const warmth = (c: { r: number; g: number; b: number }): number => c.r / Math.max(0.001, c.b);
  assert.ok(warmth(autumn.keyColor) > warmth(summer.keyColor), 'Herbstlicht ist wärmer als Sommer');
  assert.ok(warmth(winter.keyColor) < warmth(summer.keyColor), 'Winterlicht ist kühler als Sommer');
  assert.ok(autumn.fogDensity > summer.fogDensity, 'Herbst ist nebliger als Sommer');
  assert.ok(summer.keyIntensity > winter.keyIntensity, 'Südlicht im Sommer kräftiger als im Winter');
  assert.ok(winter.windowGlow > summer.windowGlow, 'Winter: Fenster leuchten eher');
  assert.ok(SEASON_PROFILES.autumn.morningFogMul > SEASON_PROFILES.summer.morningFogMul, 'Herbst: mehr Morgennebel');

  // Baumfarben: Herbst gelb/orange/rot (r > g > b), Frühling/ Sommer grün (g > r).
  for (let variant = 0; variant < 3; variant += 1) {
    const autumnLeaf = seasonFoliageColor('autumn', variant);
    assert.ok(autumnLeaf.r > autumnLeaf.g && autumnLeaf.g > autumnLeaf.b, `Herbstbaum ${variant} ist gelb/rot`);
  }
  const springLeaf = seasonFoliageColor('spring');
  const summerLeaf = seasonFoliageColor('summer');
  assert.ok(springLeaf.g > springLeaf.r && summerLeaf.g > summerLeaf.r, 'Frühling/Sommer sind grün');
});

test('Wetterhäufigkeit folgt der Jahreszeit: Winter schneit, Sommer gewittert, Herbst nebelt', () => {
  const simulate = (season: Season, seed: number, steps: number): Record<WeatherKind, number> => {
    const weather = new WeatherSystem(seed, season);
    const counts: Record<WeatherKind, number> = { clear: 0, cloudy: 0, rain: 0, thunderstorm: 0, fog: 0, snow: 0 };
    for (let i = 0; i < steps; i += 1) {
      weather.update(0.1);
      counts[weather.state.kind] += 1;
    }
    return counts;
  };
  const seasons: Season[] = ['spring', 'spring', 'summer', 'autumn', 'winter'];
  const winter = seasons.map((_, i) => simulate('winter', 1000 + i, 12000)).reduce((a, b) => ({
    clear: a.clear + b.clear,
    cloudy: a.cloudy + b.cloudy,
    rain: a.rain + b.rain,
    thunderstorm: a.thunderstorm + b.thunderstorm,
    fog: a.fog + b.fog,
    snow: a.snow + b.snow,
  }));
  const summer = simulate('summer', 2000, 12000);
  const autumn = simulate('autumn', 3000, 12000);
  assert.ok(winter.snow > 0, 'im Winter schneit es');
  assert.equal(winter.thunderstorm, 0, 'im Winter keine Gewitter');
  assert.ok(summer.thunderstorm > 0, 'im Sommer gibt es Gewitter');
  assert.ok(autumn.fog > summer.fog, 'im Herbst mehr Nebel als im Sommer');
  assert.equal(SEASON_PROFILES.summer.weights.snow, 0);
  assert.ok(SEASON_PROFILES.autumn.leaves > 0 && SEASON_PROFILES.summer.leaves === 0);
  assert.ok(SEASON_PROFILES.winter.snowCover > 0 && SEASON_PROFILES.summer.snowCover === 0);

  // Jahreszeit im Wettersystem: wechselt weich, Schneedecke und Blätter folgen.
  const sys = new WeatherSystem(7, 'spring');
  sys.restore('clear', true, 'autumn');
  for (let i = 0; i < 100; i += 1) sys.update(0.1);
  assert.ok(sys.state.leaves > 0.9, 'Herbst: Blätter wehen');
  sys.setSeason('winter');
  assert.equal(sys.state.season, 'winter');
  for (let i = 0; i < 300; i += 1) sys.update(0.1);
  assert.ok(sys.state.groundSnow > 0.5, 'Winter: Schneedecke auf Dächern/Gehwegen');
});

test('Grip und Bremsweg je Wetter: trocken < nass < Schnee, Eis am rutschigsten', () => {
  const dry = surfaceFactors('asphalt', 0, 0);
  const wet = surfaceFactors('asphalt', 1, 0);
  const snow = surfaceFactors('asphalt', 0, 1);
  assert.ok(wet.gripMul < dry.gripMul && wet.tractionMul < dry.tractionMul, 'Regen senkt den Grip');
  assert.ok(snow.gripMul < wet.gripMul, 'Schnee hat weniger Grip als Regen');
  assert.ok(snow.tractionMul < wet.tractionMul, 'Schnee hat weniger Traktion als Regen');
  assert.ok(surfaceFactors('asphalt', 0, 0.5).gripMul < dry.gripMul, 'halbe Schneedecke rutscht schon');

  const dDry = brakeDistance(0, 0);
  const dWet = brakeDistance(1, 0);
  const dSnow = brakeDistance(0, 1);
  assert.ok(dWet > dDry * 1.15, `nass bremst länger: ${dWet.toFixed(1)} m vs ${dDry.toFixed(1)} m`);
  assert.ok(dSnow > dWet * 1.1, `Schnee bremst deutlich länger: ${dSnow.toFixed(1)} m vs ${dWet.toFixed(1)} m`);

  // Wetter wirkt auf den Tag-/Nacht-Zustand (Nebel dichter, Sicht kürzer).
  const noon = evaluateDayCycle(12.5);
  const clearState = new WeatherSystem(1, 'summer');
  clearState.restore('clear');
  const fogState = new WeatherSystem(1, 'autumn');
  fogState.restore('fog');
  const clearDay = applyWeatherToDayState(applySeasonToDayState(noon, 'summer'), clearState.state);
  const fogDay = applyWeatherToDayState(applySeasonToDayState(noon, 'autumn'), fogState.state);
  assert.ok(fogDay.fogDensity > clearDay.fogDensity * 2, 'Nebel verdichtet die Sicht');
});

test('Wetter senkt die Sichtweite von Polizei und Hubschrauber', () => {
  const make = (kind: WeatherKind) => {
    const sys = new WeatherSystem(3);
    sys.restore(kind);
    return sys.state;
  };
  const clear = weatherVisibilityFactor(make('clear'));
  const rain = weatherVisibilityFactor(make('rain'));
  const storm = weatherVisibilityFactor(make('thunderstorm'));
  const snow = weatherVisibilityFactor(make('snow'));
  const fog = weatherVisibilityFactor(make('fog'));
  assert.equal(clear, 1);
  assert.ok(rain < clear, 'Regen senkt die Sicht');
  assert.ok(storm < rain, 'Gewitter senkt die Sicht stärker');
  assert.ok(snow < clear, 'Schnee senkt die Sicht');
  assert.ok(fog < 0.5, 'Nebel halbiert die Sicht mindestens');
  assert.ok(fog < snow && fog < rain);
  assert.ok(clear >= 0.3 && fog >= 0.3, 'Sicht bleibt spielbar (nie unter 30 %)');
});

test('Save: Jahreszeit und Wettereffekte-Schalter bleiben erhalten, alte Stände bekommen eine Jahreszeit', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.state.weather.season, 'spring');
  assert.equal(manager.state.settings.weatherEffects, true);

  manager.updateWeather({ kind: 'snow', auto: true, season: 'winter' });
  manager.updateSettings({ weatherEffects: false });
  manager.save('manual');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.weather.kind, 'snow');
  assert.equal(reloaded.state.weather.season, 'winter');
  assert.equal(reloaded.state.settings.weatherEffects, false);

  // Alte Stände ohne season/weatherEffects: Winter aus Tag 4, Schalter an.
  const old = sanitizeSave({ version: 3, time: { hours: 12, day: 4 }, weather: { kind: 'fog', auto: true } });
  assert.equal(old.weather.season, 'winter');
  assert.equal(old.settings.weatherEffects, true);
  const bad = sanitizeSave({ weather: { kind: 'clear', auto: true, season: 'monsun' } });
  assert.equal(bad.weather.season, 'spring');
  // Ungültige Jahreszeit per updateWeather wird ignoriert.
  const m = new SaveManager({ storage: new MemoryStorage(), browserTimer: false });
  m.updateWeather({ season: 'winter' });
  m.updateWeather({ season: 'asdf' as never });
  assert.equal(m.state.weather.season, 'winter');
});
