import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultQuality, parseQuality, QUALITY_ORDER, QUALITY_SETTINGS } from './quality.ts';

test('Alle vier Qualitätsstufen sind vorhanden und heißen niedrig, mittel, hoch, ultra', () => {
  assert.deepEqual(QUALITY_ORDER, ['niedrig', 'mittel', 'hoch', 'ultra']);
  for (const level of QUALITY_ORDER) {
    assert.equal(QUALITY_SETTINGS[level].level, level);
    assert.ok(QUALITY_SETTINGS[level].label.length > 0);
  }
});

test('Stufen werden nach oben feiner: Auflösung, Deko und Schatten', () => {
  const low = QUALITY_SETTINGS.niedrig;
  const mid = QUALITY_SETTINGS.mittel;
  const high = QUALITY_SETTINGS.hoch;
  const ultra = QUALITY_SETTINGS.ultra;
  assert.ok(low.resolution < mid.resolution && mid.resolution < high.resolution && high.resolution < ultra.resolution);
  assert.ok(low.trees < mid.trees && mid.trees < high.trees && high.trees < ultra.trees);
  assert.ok(low.clouds < ultra.clouds);
  assert.equal(low.shadows, false);
  assert.equal(mid.shadows, false);
  assert.equal(high.shadows, true);
  assert.equal(ultra.shadows, true);
  assert.ok(ultra.shadowMapSize >= high.shadowMapSize);
  assert.equal(low.waterWaves, false);
  assert.equal(ultra.waterWaves, true);
});

test('Alte Handys bekommen niedrig, Computer hoch', () => {
  assert.equal(defaultQuality({ coarsePointer: true, viewportWidth: 360 }), 'niedrig');
  assert.equal(defaultQuality({ coarsePointer: true, viewportWidth: 360, deviceMemory: 1 }), 'niedrig');
  assert.equal(defaultQuality({ coarsePointer: true, viewportWidth: 600, deviceMemory: 4 }), 'mittel');
  assert.equal(defaultQuality({ coarsePointer: false, viewportWidth: 1440 }), 'hoch');
  assert.equal(defaultQuality({ coarsePointer: false, viewportWidth: 1440, deviceMemory: 4 }), 'mittel');
});

test('Text wird sicher in eine Stufe umgewandelt', () => {
  assert.equal(parseQuality('Ultra'), 'ultra');
  assert.equal(parseQuality(' mittel '), 'mittel');
  assert.equal(parseQuality('gibtsnicht'), null);
  assert.equal(parseQuality(null), null);
});
