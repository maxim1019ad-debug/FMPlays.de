import * as THREE from 'three';

/**
 * Kleine, geteilte Canvas-Texturen für realistischere Autos (CC0, zur Laufzeit erzeugt):
 * Metallic-Flake-Normalmap, Scheinwerfer-Linsen-Normalmap, Reifenprofil und Nummernschilder.
 * Die Texturen werden einmal pro Seite erzeugt und von allen Fahrzeugen geteilt (kein Leck,
 * weil nur wenige kleine Texturen).
 */

function canvas2d(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas nicht verfügbar.');
  return { canvas, ctx };
}

let flakeCache: THREE.CanvasTexture | null = null;
let lensCache: THREE.CanvasTexture | null = null;
let treadCache: THREE.CanvasTexture | null = null;
const plateCache = new Map<string, THREE.CanvasTexture>();

/** Feine Metallic-Flakes als Normalmap (sehr subtil, normalScale ≈ 0.05). */
export function getFlakeNormalMap(): THREE.CanvasTexture {
  if (flakeCache) return flakeCache;
  const size = 128;
  const { canvas, ctx } = canvas2d(size, size);
  const img = ctx.createImageData(size, size);
  let state = 0x9e3779b9;
  const rand = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = 0; i < size * size; i += 1) {
    const dx = (rand() - 0.5) * 0.9;
    const dy = (rand() - 0.5) * 0.9;
    const dz = 1;
    const len = Math.hypot(dx, dy, dz);
    img.data[i * 4] = Math.round((dx / len * 0.5 + 0.5) * 255);
    img.data[i * 4 + 1] = Math.round((dy / len * 0.5 + 0.5) * 255);
    img.data[i * 4 + 2] = Math.round((dz / len * 0.5 + 0.5) * 255);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  flakeCache = new THREE.CanvasTexture(canvas);
  flakeCache.colorSpace = THREE.NoColorSpace;
  flakeCache.wrapS = THREE.RepeatWrapping;
  flakeCache.wrapT = THREE.RepeatWrapping;
  flakeCache.repeat.set(2, 2);
  flakeCache.needsUpdate = true;
  return flakeCache;
}

/** Prismen-/Riffelstruktur für Klarglas-Scheinwerfer. */
export function getLensNormalMap(): THREE.CanvasTexture {
  if (lensCache) return lensCache;
  const size = 128;
  const { canvas, ctx } = canvas2d(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size - 0.5;
      const v = y / size - 0.5;
      const r = Math.hypot(u, v) * 2;
      const nx = Math.sin(r * 26) * u * 0.55;
      const ny = Math.sin(r * 26) * v * 0.55;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      img.data[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  lensCache = new THREE.CanvasTexture(canvas);
  lensCache.colorSpace = THREE.NoColorSpace;
  lensCache.needsUpdate = true;
  return lensCache;
}

/** Reifenprofil als Normalmap (Längsrillen + Querblöcke). */
export function getTreadNormalMap(): THREE.CanvasTexture {
  if (treadCache) return treadCache;
  const width = 64;
  const height = 64;
  const { canvas, ctx } = canvas2d(width, height);
  const img = ctx.createImageData(width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      const v = y / height;
      // Längsrillen (entlang v) + schräg versetzte Profilblöcke
      const groove = Math.abs(Math.sin(u * Math.PI * 4)) > 0.78 ? 1 : 0;
      const block = Math.sin(v * Math.PI * 6 + (Math.sin(u * Math.PI * 4) > 0 ? 0 : 2.2));
      const heightVal = groove ? -1 : block * 0.6;
      const i = (y * width + x) * 4;
      const ny = Math.max(-1, Math.min(1, heightVal));
      img.data[i] = 128;
      img.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[i + 2] = groove ? 90 : 220;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  treadCache = new THREE.CanvasTexture(canvas);
  treadCache.colorSpace = THREE.NoColorSpace;
  treadCache.wrapS = THREE.RepeatWrapping;
  treadCache.wrapT = THREE.RepeatWrapping;
  treadCache.repeat.set(1, 1);
  treadCache.needsUpdate = true;
  return treadCache;
}

/** Fiktives Nummernschild (z. B. "NB K 240"). */
export function getPlateTexture(text: string): THREE.CanvasTexture {
  const cached = plateCache.get(text);
  if (cached) return cached;
  const { canvas, ctx } = canvas2d(256, 64);
  ctx.fillStyle = '#f2f3ee';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#1b1d20';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  // Blauer EURO-Balken (fiktiv)
  ctx.fillStyle = '#123a8a';
  ctx.fillRect(4, 4, 30, 56);
  ctx.fillStyle = '#ffd24a';
  ctx.font = '700 10px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NB', 19, 26);
  ctx.fillStyle = '#f2f3ee';
  ctx.font = '700 10px Arial, sans-serif';
  ctx.fillText('★', 19, 48);
  ctx.fillStyle = '#101215';
  ctx.font = '900 42px "Arial Narrow", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 148, 35);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  plateCache.set(text, texture);
  return texture;
}
