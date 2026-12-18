/** Deterministische Rausch- und Farbhelfer (ohne DOM, dadurch in Tests nutzbar). */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Kleiner, schneller, deterministischer PRNG (Mulberry32). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2D(ix: number, iy: number, seed = 0): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Wertrauschen mit optionaler Periodizität (kachelbare Texturen). */
export function valueNoise2D(x: number, y: number, seed = 0, period = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const wrap = (v: number): number => (period > 0 ? ((v % period) + period) % period : v);
  const a = hash2D(wrap(x0), wrap(y0), seed);
  const b = hash2D(wrap(x0 + 1), wrap(y0), seed);
  const c = hash2D(wrap(x0), wrap(y0 + 1), seed);
  const d = hash2D(wrap(x0 + 1), wrap(y0 + 1), seed);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

/** Fraktales Wertrauschen; `period` ist die Kachelgröße der niedrigsten Oktave. */
export function fbm2D(x: number, y: number, octaves = 4, seed = 0, lacunarity = 2, gain = 0.5, period = 0): number {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    const p = period > 0 ? period * frequency : 0;
    sum += valueNoise2D(x * frequency, y * frequency, seed + i * 101, p) * amplitude;
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return sum / norm;
}

/** sRGB-Hex (#rrggbb) → linearer RGB-Farbraum (Three.js-Konvention). */
export function hexToLinearRgb(hex: string): Rgb {
  const cleaned = hex.replace('#', '');
  const value = Number.parseInt(cleaned, 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return { r: toLinear(r), g: toLinear(g), b: toLinear(b) };
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp(t, 0, 1);
  return { r: lerp(a.r, b.r, k), g: lerp(a.g, b.g, k), b: lerp(a.b, b.b, k) };
}
