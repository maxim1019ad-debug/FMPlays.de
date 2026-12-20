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
let beadCache: THREE.CanvasTexture | null = null;
let lensCache: THREE.CanvasTexture | null = null;
let treadCache: THREE.CanvasTexture | null = null;
let plateAtlasCache: THREE.CanvasTexture | null = null;
const plateCache = new Map<string, THREE.CanvasTexture>();

/**
 * Kleinatlas für NPC-Auto-Details: linker Rand = reines Weiß (für Chrom/Innenraum über
 * Vertex-Farben), rechts ein Nummernschild (Bereich u 0.078–0.977, v 0.1875–0.71875).
 * Wird einmal erzeugt und von allen Fahrzeugen geteilt.
 */
export function getTrafficPlateAtlas(): THREE.CanvasTexture {
  if (plateAtlasCache) return plateAtlasCache;
  const { canvas, ctx } = canvas2d(256, 128);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 128);
  // Nummernschild im Bereich x 20..250, y 36..104.
  const x = 20;
  const y = 36;
  const w = 230;
  const h = 68;
  ctx.fillStyle = '#f2f3ee';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#1b1d20';
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  ctx.fillStyle = '#123a8a';
  ctx.fillRect(x + 2, y + 2, 26, h - 4);
  ctx.fillStyle = '#ffd24a';
  ctx.font = '700 11px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NB', x + 15, y + 22);
  ctx.fillStyle = '#101215';
  ctx.font = '900 44px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('NB K 240', x + w * 0.56, y + h * 0.55);
  plateAtlasCache = new THREE.CanvasTexture(canvas);
  plateAtlasCache.colorSpace = THREE.SRGBColorSpace;
  plateAtlasCache.anisotropy = 4;
  plateAtlasCache.needsUpdate = true;
  return plateAtlasCache;
}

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

/** Regentropfen auf dem Klarlack als Clearcoat-Normalmap (trocken deaktiviert). */
export function getRainBeadNormalMap(): THREE.CanvasTexture {
  if (beadCache) return beadCache;
  const size = 256;
  const { canvas, ctx } = canvas2d(size, size);
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  let state = 0x51f15e;
  const rand = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  // ~90 Tropfen mit weichem Kuppelprofil, kachelbar über Randabstand.
  for (let d = 0; d < 90; d += 1) {
    const cx = rand() * size;
    const cy = rand() * size;
    const radius = 2.5 + rand() * 6.5;
    const strength = 0.45 + rand() * 0.55;
    const rInt = Math.ceil(radius + 1);
    for (let oy = -rInt; oy <= rInt; oy += 1) {
      for (let ox = -rInt; ox <= rInt; ox += 1) {
        const distSq = ox * ox + oy * oy;
        if (distSq > radius * radius) continue;
        const dome = Math.cos((Math.sqrt(distSq) / radius) * Math.PI * 0.5);
        const px = ((Math.floor(cx + ox) % size) + size) % size;
        const py = ((Math.floor(cy + oy) % size) + size) % size;
        const idx = py * size + px;
        heights[idx] = Math.min(1, (heights[idx] ?? 0) + dome * strength);
      }
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const hL = heights[y * size + ((x - 1 + size) % size)] ?? 0;
      const hR = heights[y * size + ((x + 1) % size)] ?? 0;
      const hU = heights[((y - 1 + size) % size) * size + x] ?? 0;
      const hD = heights[((y + 1) % size) * size + x] ?? 0;
      const nx = (hL - hR) * 1.6;
      const ny = (hU - hD) * 1.6;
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
  beadCache = new THREE.CanvasTexture(canvas);
  beadCache.colorSpace = THREE.NoColorSpace;
  beadCache.wrapS = THREE.RepeatWrapping;
  beadCache.wrapT = THREE.RepeatWrapping;
  beadCache.repeat.set(2.4, 2.4);
  beadCache.needsUpdate = true;
  return beadCache;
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
