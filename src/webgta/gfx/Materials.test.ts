import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  BLOOM_EMISSIVE_THRESHOLD,
  BLOOM_LAYER,
  createCarPaintMaterial,
  createEmissiveMaterial,
  createGlassMaterial,
  enableBloom,
} from './Materials.ts';
import { GRAPHICS_PRESETS } from './GraphicsPresets.ts';

test('Autolack: Klarlack, Reflexion und HDRI-Stärke passen zu den Grafikstufen', () => {
  const paint = createCarPaintMaterial({ color: 0x2255aa });
  // Klarlack hart begrenzt (0.03..0.1), volle Umgebungsreflexion.
  assert.ok(paint.clearcoat >= 0.99);
  assert.ok(paint.clearcoatRoughness >= 0.03 && paint.clearcoatRoughness <= 0.1);
  assert.ok(paint.envMapIntensity >= 1.1, 'Lack soll die Umgebung deutlich spiegeln');
  assert.ok(paint.metalness > 0.2 && paint.roughness < 0.5);

  // Je Grafikstufe wird die Reflexion schwächer/stärker skaliert.
  const scales = ['low', 'medium', 'high', 'ultra'].map((name) => GRAPHICS_PRESETS[name as keyof typeof GRAPHICS_PRESETS].materialReflection);
  for (let i = 1; i < scales.length; i += 1) assert.ok(scales[i]! > scales[i - 1]!, 'Reflexionsstärke steigt mit der Stufe');
  const lowPaint = paint.clone();
  lowPaint.envMapIntensity = paint.envMapIntensity * scales[0]!;
  const ultraPaint = paint.clone();
  ultraPaint.envMapIntensity = paint.envMapIntensity * scales[3]!;
  assert.ok(ultraPaint.envMapIntensity > lowPaint.envMapIntensity * 2);
  // Klarlack-Rauheit wird auf 0.03..0.1 geklemmt, auch bei unsinnigen Eingaben.
  assert.equal(createCarPaintMaterial({ color: 0xffffff, clearcoatRoughness: 0.9 }).clearcoatRoughness, 0.1);
  assert.equal(createCarPaintMaterial({ color: 0xffffff, clearcoatRoughness: 0 }).clearcoatRoughness, 0.03);
  paint.dispose();
  lowPaint.dispose();
  ultraPaint.dispose();
});

test('Glas spiegelt die Umgebung und bleibt durchscheinend', () => {
  const glass = createGlassMaterial();
  assert.ok(glass.envMapIntensity >= 1.3);
  assert.ok(glass.roughness <= 0.1);
  assert.equal(glass.transparent, true);
  assert.ok(glass.opacity > 0 && glass.opacity < 1);
  assert.ok(glass.clearcoat >= 0.99);
  assert.equal(glass.depthWrite, false);
  glass.dispose();
});

test('Leuchtmaterial blüht erst über der Bloom-Schwelle und Bloom-Layer setzt Layer 1', () => {
  const dim = createEmissiveMaterial({ color: 0x33ccff, intensity: 0.2 });
  assert.ok(dim.emissiveIntensity >= BLOOM_EMISSIVE_THRESHOLD);
  const bright = createEmissiveMaterial({ color: 0xff3366 });
  assert.ok(bright.emissiveIntensity > BLOOM_EMISSIVE_THRESHOLD);
  const object = enableBloom(new THREE.Object3D());
  assert.equal(BLOOM_LAYER, 1);
  assert.equal(object.layers.isEnabled(BLOOM_LAYER), true);
  assert.equal(object.layers.isEnabled(0), true);
  dim.dispose();
  bright.dispose();
});
