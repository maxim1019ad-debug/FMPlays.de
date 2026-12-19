import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GRAPHICS_PRESETS,
  GRAPHICS_PRESET_NAMES,
  detectDefaultPreset,
  detectPresetFromGpu,
  getPreset,
  isValidPresetName,
  PRESET_SWITCH_HINTS,
  presetSwitchHint,
  readRendererString,
} from './GraphicsPresets.ts';
import { fbm2D, hash2D, hexToLinearRgb, mulberry32, valueNoise2D } from './noise.ts';

test('Presets: vier Stufen Niedrig/Mittel/Hoch/Ultra mit klaren Schaltern', () => {
  assert.deepEqual([...GRAPHICS_PRESET_NAMES], ['low', 'medium', 'high', 'ultra']);
  const low = GRAPHICS_PRESETS.low;
  const medium = GRAPHICS_PRESETS.medium;
  const high = GRAPHICS_PRESETS.high;
  const ultra = GRAPHICS_PRESETS.ultra;

  assert.equal(low.label, 'Niedrig');
  assert.equal(medium.label, 'Mittel');
  assert.equal(high.label, 'Hoch');
  assert.equal(ultra.label, 'Ultra');

  // Niedrig: alles Teure aus, flüssig auf mittleren Handys.
  assert.equal(low.shadows, false);
  assert.equal(low.bloom, false);
  assert.equal(low.antialias, false);
  assert.equal(low.ssao, false);
  assert.equal(low.colorGrading, false);
  assert.equal(low.vignette, 0);
  assert.equal(low.filmGrain, 0);
  assert.equal(low.reflections, false);
  assert.equal(low.contactShadows, false);
  assert.equal(low.maxFps, 30);
  assert.equal(low.hdri, false);
  assert.equal(low.atmosphere, false);
  assert.equal(low.rainEnabled, false);
  assert.equal(low.anisotropy, 1);

  // Mittel: Kompromiss mit Schatten und Bloom, aber ohne SSAO/Reflexionen.
  assert.equal(medium.shadows, true);
  assert.equal(medium.bloom, true);
  assert.equal(medium.ssao, false);
  assert.equal(medium.colorGrading, true);
  assert.equal(medium.reflections, false);
  assert.equal(medium.contactShadows, false);
  assert.equal(medium.antialias, false);

  // Hoch/Ultra: volle Post-Pipeline, Schatten, Reflexionen, Kontaktschatten.
  for (const preset of [high, ultra]) {
    assert.equal(preset.bloom, true);
    assert.equal(preset.antialias, true);
    assert.equal(preset.shadows, true);
    assert.equal(preset.ssao, true);
    assert.equal(preset.colorGrading, true);
    assert.equal(preset.reflections, true);
    assert.equal(preset.contactShadows, true);
    assert.ok(preset.vignette > 0);
    assert.ok(preset.filmGrain > 0);
    assert.equal(preset.hdri, true);
    assert.equal(preset.rainEnabled, true);
    assert.ok(preset.fogDensityScale >= 1);
    assert.ok(preset.renderDistance >= medium.renderDistance);
    assert.ok(preset.particleBudget >= medium.particleBudget);
    assert.ok(preset.trafficDensity >= medium.trafficDensity);
    assert.ok(preset.pedestrianDensity >= medium.pedestrianDensity);
    assert.ok(preset.anisotropy > medium.anisotropy);
  }

  // Ultra ist überall mindestens so stark wie Hoch und bei den Kerntreibern klar stärker.
  assert.equal(high.bloomResolutionScale, 1);
  assert.equal(ultra.bloomResolutionScale, 1);
  assert.ok(ultra.shadowMapSize > high.shadowMapSize);
  assert.ok(high.shadowMapSize > medium.shadowMapSize);
  assert.ok(ultra.trafficDensity > high.trafficDensity && high.trafficDensity > medium.trafficDensity);
  assert.ok(medium.trafficDensity > low.trafficDensity);
  assert.ok(ultra.renderDistance > high.renderDistance && high.renderDistance > medium.renderDistance);
  assert.ok(medium.renderDistance > low.renderDistance);
  assert.ok(ultra.particleBudget > high.particleBudget && high.particleBudget > medium.particleBudget);
  assert.ok(medium.particleBudget > low.particleBudget);
  assert.ok(ultra.anisotropy > high.anisotropy && high.anisotropy > medium.anisotropy);
  assert.ok(ultra.textureSize >= high.textureSize && high.textureSize > medium.textureSize);
  assert.ok(ultra.pixelRatioCap >= high.pixelRatioCap && high.pixelRatioCap > medium.pixelRatioCap);
  assert.ok(ultra.skyDetail >= high.skyDetail && high.skyDetail > medium.skyDetail);
  assert.ok(ultra.fogDensityScale >= high.fogDensityScale);
  // Umgebungsreflexion: Niedrig ohne HDRI am schwächsten, Ultra am stärksten; God-Rays nur Hoch/Ultra.
  assert.ok(low.materialReflection < medium.materialReflection);
  assert.ok(medium.materialReflection < high.materialReflection);
  assert.ok(ultra.materialReflection > high.materialReflection);
  assert.ok(ultra.envIntensity > high.envIntensity);
  assert.ok(high.envIntensity > medium.envIntensity);
  assert.equal(low.godRays, false);
  assert.equal(medium.godRays, false);
  assert.equal(high.godRays, true);
  assert.equal(ultra.godRays, true);
  // v5.1: Post-Kantenglättung (SMAA) nur Hoch/Ultra, Bewegungsunschärfe nur Hoch/Ultra,
  // weichere Schattenkanten und weiterer Schattenbereich auf Ultra, Morgen-Bodennebel ab Mittel.
  assert.equal(low.postAntialias, false);
  assert.equal(medium.postAntialias, false);
  assert.equal(high.postAntialias, true);
  assert.equal(ultra.postAntialias, true);
  assert.equal(low.motionBlur, false);
  assert.equal(medium.motionBlur, false);
  assert.equal(high.motionBlur, true);
  assert.equal(ultra.motionBlur, true);
  assert.ok(ultra.motionBlurStrength > high.motionBlurStrength && high.motionBlurStrength > 0);
  assert.equal(low.groundFog, 0);
  assert.ok(medium.groundFog > 0 && high.groundFog > medium.groundFog && ultra.groundFog > high.groundFog);
  assert.equal(low.shadowSoftness, 0);
  assert.ok(medium.shadowSoftness > 0 && high.shadowSoftness > medium.shadowSoftness && ultra.shadowSoftness > high.shadowSoftness);
  assert.ok(ultra.shadowCameraSize > high.shadowCameraSize && high.shadowCameraSize > medium.shadowCameraSize);
  // Jede Stufe hat einen Hinweistext beim Umschalten.
  for (const name of GRAPHICS_PRESET_NAMES) {
    assert.ok(presetSwitchHint(name).length > 20, `Hinweis fehlt für ${name}`);
    assert.equal(PRESET_SWITCH_HINTS[name], presetSwitchHint(name));
  }
  assert.match(presetSwitchHint('ultra'), /starken PC/i);
  assert.equal(getPreset('medium').name, 'medium');
  assert.equal(getPreset('ultra').name, 'ultra');
  assert.equal(isValidPresetName('ultra'), true);
  assert.equal(isValidPresetName('high'), true);
  assert.equal(isValidPresetName('extrem'), false);
});

test('Geräteerkennung: Handy Standard Mittel, PC Standard Hoch, schwache Geräte Niedrig', () => {
  const base = { hardwareConcurrency: 8, deviceMemoryGb: 8, devicePixelRatio: 2, reducedMotion: false };
  // PC: Standard Hoch, schwacher PC Mittel, nie automatisch Ultra.
  assert.equal(detectDefaultPreset({ ...base, mobile: false }), 'high');
  assert.equal(detectDefaultPreset({ ...base, mobile: false, hardwareConcurrency: 4 }), 'medium');
  assert.equal(detectDefaultPreset({ ...base, mobile: false, deviceMemoryGb: 4 }), 'medium');
  // Handy: Standard Mittel, auch bei kleinem Bildschirm; schwache Geräte Niedrig.
  assert.equal(detectDefaultPreset({ ...base, mobile: true }), 'medium');
  assert.equal(detectDefaultPreset({ ...base, mobile: true, smallScreen: true }), 'medium');
  assert.equal(detectDefaultPreset({ ...base, mobile: true, hardwareConcurrency: 4 }), 'low');
  assert.equal(detectDefaultPreset({ ...base, mobile: true, deviceMemoryGb: 3 }), 'low');
  assert.equal(detectDefaultPreset({ ...base, mobile: true, hardwareConcurrency: 4, deviceMemoryGb: 3 }), 'low');
});

test('Grafik-Vorschlag mit GPU-Kennung: Software/schwache Handy-GPUs → Niedrig, starker Desktop → Ultra, Handys nie Ultra', () => {
  const pc = { hardwareConcurrency: 8, deviceMemoryGb: 8, devicePixelRatio: 1, reducedMotion: false, mobile: false };
  const phone = { ...pc, mobile: true, hardwareConcurrency: 8, deviceMemoryGb: 6 };
  assert.equal(detectPresetFromGpu(pc, null), 'high');
  // Starke Desktop-GPU mit genug Kernen/RAM bekommt Ultra vorgeschlagen.
  assert.equal(detectPresetFromGpu(pc, 'ANGLE (NVIDIA GeForce RTX 3060)'), 'ultra');
  assert.equal(detectPresetFromGpu(pc, 'ANGLE (NVIDIA GeForce RTX 4090)'), 'ultra');
  assert.equal(detectPresetFromGpu(pc, 'ANGLE (AMD, Radeon RX 6700 XT)'), 'ultra');
  assert.equal(detectPresetFromGpu(pc, 'ANGLE (Apple, Apple M2 Pro)'), 'ultra');
  // Schwache/kleine Desktops oder unbekannte GPUs bleiben bei Hoch/Mittel.
  assert.equal(detectPresetFromGpu({ ...pc, hardwareConcurrency: 4 }, 'ANGLE (NVIDIA GeForce RTX 3060)'), 'medium');
  assert.equal(detectPresetFromGpu({ ...pc, deviceMemoryGb: 4 }, 'ANGLE (NVIDIA GeForce RTX 3060)'), 'medium');
  assert.equal(detectPresetFromGpu(pc, 'ANGLE (Intel, Intel UHD Graphics 630)'), 'high');
  assert.equal(detectPresetFromGpu(pc, 'Google SwiftShader'), 'low');
  assert.equal(detectPresetFromGpu(pc, 'llvmpipe (LLVM 15.0, 256 bits)'), 'low');
  assert.equal(detectPresetFromGpu(phone, 'ANGLE (ARM, Mali-G720)'), 'medium');
  assert.equal(detectPresetFromGpu(phone, 'ANGLE (Qualcomm, Adreno (TM) 610)'), 'medium');
  assert.equal(detectPresetFromGpu(phone, 'Mali-T720'), 'low');
  assert.equal(detectPresetFromGpu(phone, 'PowerVR Rogue GE8320'), 'low');
  // Handys bekommen nie Ultra vorgeschlagen, auch nicht mit starker GPU-Kennung.
  assert.equal(detectPresetFromGpu({ ...phone, hardwareConcurrency: 12, deviceMemoryGb: 12 }, 'ANGLE (NVIDIA GeForce RTX 4090)') !== 'ultra', true);
  assert.notEqual(detectPresetFromGpu(phone, 'ANGLE (ARM, Mali-G720)'), 'ultra');
  // readRendererString ist ohne Kontext sicher und liest den RENDERER-Fallback.
  assert.equal(readRendererString(null), null);
  assert.equal(
    readRendererString({ getExtension: () => null, getParameter: () => 'FakeGL', RENDERER: 0x1f01 } as unknown as WebGLRenderingContext),
    'FakeGL',
  );
});

test('Presets: Handy-/Desktop-Schalter (Chunk-Radius, FPS-Limit, Auflösung, Schatten)', () => {
  const low = GRAPHICS_PRESETS.low;
  const medium = GRAPHICS_PRESETS.medium;
  const high = GRAPHICS_PRESETS.high;
  const ultra = GRAPHICS_PRESETS.ultra;
  assert.equal(low.maxFps, 30);
  assert.equal(medium.maxFps, 60);
  assert.equal(high.maxFps, 60);
  assert.equal(ultra.maxFps, 60);
  assert.ok(low.chunkRadius < medium.chunkRadius);
  assert.ok(ultra.chunkRadius >= high.chunkRadius);
  assert.ok(low.minResolutionScale >= 0.6 && ultra.minResolutionScale <= 1);
  assert.equal(low.hdri, false);
  assert.equal(high.hdri, true);
  assert.equal(low.antialias, false);
  assert.ok(medium.shadowMapSize < high.shadowMapSize);
  assert.ok(low.textureSize < medium.textureSize && medium.textureSize < high.textureSize);
  assert.ok(low.skyDetail < high.skyDetail);
  assert.ok(low.detailLevel < medium.detailLevel && medium.detailLevel < high.detailLevel);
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
