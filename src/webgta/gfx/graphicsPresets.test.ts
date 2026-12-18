import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GRAPHICS_PRESETS,
  GRAPHICS_PRESET_NAMES,
  detectDefaultPreset,
  getPreset,
  isValidPresetName,
} from './GraphicsPresets.ts';
import { fbm2D, hash2D, hexToLinearRgb, mulberry32, valueNoise2D } from './noise.ts';

test('Presets: Low ohne Schatten/Bloom, High mit vollem Bloom und dichter Stadt', () => {
  assert.deepEqual([...GRAPHICS_PRESET_NAMES], ['low', 'medium', 'high']);
  const low = GRAPHICS_PRESETS.low;
  const medium = GRAPHICS_PRESETS.medium;
  const high = GRAPHICS_PRESETS.high;

  assert.equal(low.shadows, false);
  assert.equal(low.bloom, false);
  assert.equal(low.antialias, false);
  assert.equal(medium.shadows, true);
  assert.equal(medium.bloom, true);
  assert.equal(high.bloom, true);
  assert.equal(high.bloomResolutionScale, 1);
  assert.ok(high.shadowMapSize > medium.shadowMapSize);
  assert.ok(high.trafficDensity > medium.trafficDensity && medium.trafficDensity > low.trafficDensity);
  assert.ok(high.renderDistance > medium.renderDistance && medium.renderDistance > low.renderDistance);
  assert.ok(high.particleBudget > medium.particleBudget && medium.particleBudget > low.particleBudget);
  assert.ok(high.textureSize >= medium.textureSize && medium.textureSize >= low.textureSize);
  assert.ok(high.pixelRatioCap >= medium.pixelRatioCap && medium.pixelRatioCap >= low.pixelRatioCap);
  assert.equal(getPreset('medium').name, 'medium');
  assert.equal(isValidPresetName('ultra'), false);
  assert.equal(isValidPresetName('high'), true);
});

test('Geräteerkennung wählt ein sinnvolles Start-Preset', () => {
  const base = { hardwareConcurrency: 8, deviceMemoryGb: 8, devicePixelRatio: 2, reducedMotion: false };
  assert.equal(detectDefaultPreset({ ...base, mobile: false }), 'high');
  assert.equal(detectDefaultPreset({ ...base, mobile: false, hardwareConcurrency: 4 }), 'medium');
  assert.equal(detectDefaultPreset({ ...base, mobile: false, deviceMemoryGb: 4 }), 'medium');
  assert.equal(detectDefaultPreset({ ...base, mobile: true }), 'medium');
  assert.equal(detectDefaultPreset({ ...base, mobile: true, hardwareConcurrency: 4, deviceMemoryGb: 3 }), 'low');
  // Kleine Handy-Bildschirme starten immer auf Low (auch mit vielen Kernen).
  assert.equal(detectDefaultPreset({ ...base, mobile: true, smallScreen: true }), 'low');
  assert.equal(detectDefaultPreset({ ...base, mobile: false, smallScreen: true }), 'medium');
});

test('Presets: Handy-/Desktop-Schalter (Chunk-Radius, FPS-Limit, Auflösung, Schatten)', () => {
  const low = GRAPHICS_PRESETS.low;
  const medium = GRAPHICS_PRESETS.medium;
  const high = GRAPHICS_PRESETS.high;
  assert.equal(low.maxFps, 30);
  assert.equal(medium.maxFps, 60);
  assert.equal(high.maxFps, 60);
  assert.ok(low.chunkRadius < medium.chunkRadius);
  assert.ok(low.minResolutionScale >= 0.6 && high.minResolutionScale <= 1);
  assert.equal(low.hdri, false);
  assert.equal(high.hdri, true);
  assert.equal(low.antialias, false);
  assert.ok(medium.shadowMapSize < high.shadowMapSize);
  assert.ok(low.textureSize < medium.textureSize && medium.textureSize < high.textureSize);
  assert.ok(low.skyDetail < high.skyDetail);
});

test('Rauschhelfer sind deterministisch und bleiben im gültigen Bereich', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 20; i += 1) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
  for (let i = 0; i < 100; i += 1) {
    const h = hash2D(i, i * 7, 3);
    assert.ok(h >= 0 && h < 1);
    const n = valueNoise2D(i * 0.37, i * 0.81, 5, 12);
    assert.ok(n >= 0 && n <= 1, `noise=${n}`);
    const f = fbm2D(i * 0.21, i * 0.53, 4, 9, 2, 0.5, 8);
    assert.ok(f >= 0 && f <= 1, `fbm=${f}`);
  }
  // Kachelbarkeit: Wert bei x und x + period ist identisch.
  assert.ok(Math.abs(valueNoise2D(1.3, 2.7, 4, 8) - valueNoise2D(9.3, 2.7, 4, 8)) < 1e-12);
});

test('Farbhelfer: sRGB-Hex wird linear umgewandelt', () => {
  assert.deepEqual(hexToLinearRgb('#000000'), { r: 0, g: 0, b: 0 });
  const white = hexToLinearRgb('#ffffff');
  assert.ok(Math.abs(white.r - 1) < 1e-9 && Math.abs(white.g - 1) < 1e-9 && Math.abs(white.b - 1) < 1e-9);
  const mid = hexToLinearRgb('#808080');
  assert.ok(mid.r > 0.21 && mid.r < 0.22, `linear 0.5 sRGB ≈ 0.214, got ${mid.r}`);
  const red = hexToLinearRgb('#ff0000');
  assert.equal(red.r, 1);
  assert.equal(red.g, 0);
});
