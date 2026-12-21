import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY_PHASES, advanceTime, evaluateDayCycle, formatClock, getDayPhase } from './dayCycle.ts';

function luminance(color: { r: number; g: number; b: number }): number {
  return color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722;
}

test('Tagesphasen decken Morgengrauen, Mittag, Golden Hour, blaue Stunde und Neon-Nacht ab', () => {
  assert.deepEqual([...DAY_PHASES], ['night', 'blueHour', 'dawn', 'morning', 'noon', 'goldenHour', 'dusk']);
  assert.equal(getDayPhase(0), 'night');
  assert.equal(getDayPhase(2), 'night');
  assert.equal(getDayPhase(5.1), 'blueHour');
  assert.equal(getDayPhase(6.3), 'dawn');
  assert.equal(getDayPhase(9), 'morning');
  assert.equal(getDayPhase(12.5), 'noon');
  assert.equal(getDayPhase(17.5), 'goldenHour');
  assert.equal(getDayPhase(18.6), 'dusk');
  assert.equal(getDayPhase(19.9), 'blueHour');
  assert.equal(getDayPhase(22), 'night');

  assert.equal(evaluateDayCycle(6.3).phaseLabel, 'Morgengrauen');
  assert.equal(evaluateDayCycle(12.5).phaseLabel, 'Mittagssonne');
  assert.equal(evaluateDayCycle(17.5).phaseLabel, 'Golden Hour');
  assert.equal(evaluateDayCycle(19.9).phaseLabel, 'Blaue Stunde');
  assert.equal(evaluateDayCycle(0).phaseLabel, 'Neon-Nacht');
});

test('Blaue Stunde: tiefer blauer Himmel, warme Fenster, erste Sterne', () => {
  for (const hours of [5.1, 19.9]) {
    const state = evaluateDayCycle(hours);
    assert.equal(state.phase, 'blueHour');
    assert.ok(state.nightFactor > 0.9, `nightFactor=${state.nightFactor}`);
    assert.ok(state.skyZenith.b > state.skyZenith.r * 2, 'Himmel ist blau');
    assert.ok(state.skyHorizon.b > state.skyHorizon.r, 'Horizont bleibt kühl blau');
    assert.ok(state.skyHorizon.b > state.skyZenith.b, 'Horizont heller als Zenit');
    assert.ok(state.windowGlow > 0.7, 'Fenster und Laternen leuchten');
    assert.ok(state.starVisibility > 0.3 && state.starVisibility < 0.8, 'Sterne kommen langsam');
  }
});

test('Mittag: Sonne hoch, kein Nachtlicht, Fenster dunkel', () => {
  const noon = evaluateDayCycle(12.5);
  assert.ok(noon.sunAltitude > 0.98, `sunAltitude=${noon.sunAltitude}`);
  assert.equal(noon.isMoonKey, false);
  assert.equal(noon.nightFactor, 0);
  assert.equal(noon.windowGlow, 0);
  assert.equal(noon.starVisibility, 0);
  assert.ok(noon.keyIntensity > 2.4, `keyIntensity=${noon.keyIntensity}`);
  assert.ok(noon.sunDirection.g > 0.9);
  assert.ok(luminance(noon.skyHorizon) > luminance(noon.skyZenith) * 0.8);
  assert.ok(luminance(noon.fogColor) > luminance(evaluateDayCycle(0).fogColor) * 1.8);
});

test('Mitternacht: Mondlicht, Neon-Nacht, Fenster an, Sterne sichtbar', () => {
  const midnight = evaluateDayCycle(0);
  assert.equal(midnight.nightFactor, 1);
  assert.equal(midnight.windowGlow, 1);
  assert.equal(midnight.starVisibility, 1);
  assert.equal(midnight.isMoonKey, true);
  assert.ok(midnight.keyIntensity > 0.2 && midnight.keyIntensity < 0.6);
  assert.ok(midnight.keyDirection.g > 0.5, 'Mond steht über dem Horizont');
  assert.ok(midnight.sunDirection.g < -0.9);
  assert.ok(luminance(midnight.fogColor) < 0.02, 'Nachtnebel ist tiefdunkel');
  assert.ok(midnight.fogDensity > evaluateDayCycle(12.5).fogDensity, 'nachts dunstiger');
});

test('Golden Hour und Morgengrauen sind warm und weich', () => {
  const golden = evaluateDayCycle(17.5);
  assert.equal(golden.phase, 'goldenHour');
  assert.ok(golden.sunDirection.r < 0, 'Sonne steht im Westen');
  assert.ok(golden.sunDirection.g > 0 && golden.sunDirection.g < 0.35);
  // Warm: Rot deutlich stärker als Blau am Horizont.
  assert.ok(golden.skyHorizon.r > golden.skyHorizon.b * 1.8);
  assert.ok(golden.windowGlow > 0.3 && golden.windowGlow < 0.7);

  const dawn = evaluateDayCycle(6.2);
  assert.equal(dawn.phase, 'dawn');
  assert.ok(dawn.sunDirection.r > 0, 'Sonne geht im Osten auf');
  assert.ok(dawn.skyHorizon.r > dawn.skyHorizon.b);
  assert.ok(dawn.isMoonKey === false || dawn.keyIntensity > 0);
});

test('Übergänge zwischen allen Stunden sind stetig (keine Sprünge)', () => {
  let previous = evaluateDayCycle(0);
  for (let step = 1; step <= 24 * 12; step += 1) {
    const hours = step / 12;
    const current = evaluateDayCycle(hours);
    assert.ok(Math.abs(current.nightFactor - previous.nightFactor) < 0.12, `nightFactor-Sprung bei ${hours}`);
    assert.ok(Math.abs(current.keyIntensity - previous.keyIntensity) < 0.6, `Intensitäts-Sprung bei ${hours}`);
    assert.ok(Math.abs(current.fogColor.r - previous.fogColor.r) < 0.12, `Nebelfarben-Sprung bei ${hours}`);
    assert.ok(Math.abs(current.skyZenith.b - previous.skyZenith.b) < 0.12, `Himmels-Sprung bei ${hours}`);
    assert.ok(current.exposure > 0.8 && current.exposure < 1.3);
    assert.ok(current.fogDensity > 0.001 && current.fogDensity < 0.006);
    previous = current;
  }
});

test('Uhrzeit-Helfer: Fortschritt, Wrap-around und Formatierung', () => {
  const next = advanceTime(23.5, 60, 1200);
  assert.ok(next > 0 && next < 1, `next=${next}`);
  assert.ok(Math.abs(next - 0.7) < 1e-9, '60 s von 1200 s sind 1,2 h');
  assert.equal(advanceTime(-1, 0), 23);
  assert.equal(advanceTime(25, 0), 1);
  assert.equal(advanceTime(12, 600, 1200), 0);
  assert.equal(formatClock(17.5), '17:30');
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(9.75), '09:45');
  assert.equal(formatClock(24.1), '00:06');
  assert.equal(evaluateDayCycle(25).timeHours, 1);
  assert.equal(evaluateDayCycle(-2).timeHours, 22);
});
