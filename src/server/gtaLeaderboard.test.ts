import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGtaRaceSubmission } from './gtaLeaderboard.ts';

test('race submission parser accepts valid speedway results and rejects cheats', () => {
  const ok = parseGtaRaceSubmission({
    trackId: 'speedway',
    vehicleId: 'motocross',
    totalMs: 48_500,
    bestLapMs: 23_100,
    laps: 2,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.trackId, 'speedway');
    assert.equal(ok.value.vehicleId, 'motocross');
    assert.equal(ok.value.totalMs, 48_500);
    assert.equal(ok.value.bestLapMs, 23_100);
    assert.equal(ok.value.laps, 2);
  }

  const noBestLap = parseGtaRaceSubmission({
    vehicleId: 'tesla',
    totalMs: 52_000,
    bestLapMs: null,
    laps: 2,
  });
  assert.equal(noBestLap.ok, true);
  if (noBestLap.ok) {
    assert.equal(noBestLap.value.trackId, 'speedway');
    assert.equal(noBestLap.value.bestLapMs, null);
  }

  // Zu schnell, falsche Rundenzahl, unbekanntes Fahrzeug, falsche Strecke, Bestrunde > Gesamtzeit.
  assert.equal(
    parseGtaRaceSubmission({ vehicleId: 'tesla', totalMs: 5_000, bestLapMs: 2_000, laps: 2 }).ok,
    false,
  );
  assert.equal(
    parseGtaRaceSubmission({ vehicleId: 'tesla', totalMs: 50_000, bestLapMs: 20_000, laps: 1 }).ok,
    false,
  );
  assert.equal(
    parseGtaRaceSubmission({ vehicleId: 'ufo', totalMs: 50_000, bestLapMs: 20_000, laps: 2 }).ok,
    false,
  );
  assert.equal(
    parseGtaRaceSubmission({
      trackId: 'mond',
      vehicleId: 'tesla',
      totalMs: 50_000,
      bestLapMs: 20_000,
      laps: 2,
    }).ok,
    false,
  );
  assert.equal(
    parseGtaRaceSubmission({ vehicleId: 'tesla', totalMs: 50_000, bestLapMs: 60_000, laps: 2 }).ok,
    false,
  );
  assert.equal(
    parseGtaRaceSubmission({ vehicleId: 'tesla', totalMs: 'viel', bestLapMs: 20_000, laps: 2 }).ok,
    false,
  );
});
