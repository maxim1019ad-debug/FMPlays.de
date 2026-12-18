import * as THREE from 'three';
import { clamp, fbm2D, hash2D, mulberry32 } from './noise';

/**
 * Prozedurale PBR-Texturen (CanvasTexture): Asphalt, Gehweg, Fassaden mit Nachtfenstern,
 * Ladenfronten, Gras, Neon-Schilder und Fahrbahnmarkierungen. Keine externen Bilddateien.
 */

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export type FacadeStyle = 'glass' | 'residential' | 'industrial' | 'hotel';
export type LaneLineKind = 'dashedWhite' | 'solidWhite' | 'doubleYellow';
export type StorefrontVariant = 'mart' | 'pizza' | 'liquor' | 'tattoo' | 'arcade' | 'cafe';

interface Canvas2D {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

function createCanvas2D(width: number, height: number): Canvas2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('2D-Canvas-Kontext ist nicht verfügbar.');
  }
  return { canvas, ctx };
}

function gray(value: number): string {
  const v = Math.round(clamp(value, 0, 1) * 255);
  return `rgb(${v},${v},${v})`;
}

function makeTexture(
  canvas: HTMLCanvasElement,
  options: { srgb: boolean; repeat: boolean; anisotropy: number },
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = options.anisotropy;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Erzeugt aus einer Graustufen-Höhenkarte (Canvas) eine Tangent-Space-Normal-Map.
 * Die Kanten werden umgebrochen, damit die Normal-Map kachelbar bleibt.
 */
export function heightCanvasToNormalCanvas(heightCanvas: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const size = heightCanvas.width;
  const source = heightCanvas.getContext('2d', { willReadFrequently: true });
  if (!source) throw new Error('Höhenkarte konnte nicht gelesen werden.');
  const data = source.getImageData(0, 0, heightCanvas.width, heightCanvas.height).data;
  const { canvas, ctx } = createCanvas2D(size, size);
  const out = ctx.createImageData(size, size);
  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return data[(wy * size + wx) * 4]! / 255;
  };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const left = sample(x - 1, y);
      const right = sample(x + 1, y);
      const up = sample(x, y - 1);
      const down = sample(x, y + 1);
      const nx = (left - right) * strength;
      const ny = (down - up) * strength;
      const nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const index = (y * size + x) * 4;
      out.data[index] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      out.data[index + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      out.data[index + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      out.data[index + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}

interface TextureLibraryOptions {
  size?: number;
  anisotropy?: number;
}

/* ------------------------------------------------------------------ Asphalt */

interface Crack {
  points: Array<{ x: number; y: number }>;
  width: number;
}

function buildCracks(size: number, seed: number, count: number): Crack[] {
  const rng = mulberry32(seed);
  const cracks: Crack[] = [];
  for (let c = 0; c < count; c += 1) {
    let x = rng() * size;
    let y = rng() * size;
    let angle = rng() * Math.PI * 2;
    const steps = 10 + Math.floor(rng() * 22);
    const points = [{ x, y }];
    for (let s = 0; s < steps; s += 1) {
      angle += (rng() - 0.5) * 0.9;
      const step = size * (0.012 + rng() * 0.02);
      x += Math.cos(angle) * step;
      y += Math.sin(angle) * step;
      points.push({ x, y });
    }
    cracks.push({ points, width: 0.8 + rng() * 1.6 });
  }
  return cracks;
}

function drawCrack(ctx: CanvasRenderingContext2D, crack: Crack, color: string, widthScale = 1): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = crack.width * widthScale;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  crack.points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.stroke();
}

function createAsphaltCanvases(size: number, seed: number): {
  color: HTMLCanvasElement;
  height: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
} {
  const color = createCanvas2D(size, size);
  const height = createCanvas2D(size, size);
  const roughness = createCanvas2D(size, size);
  const colorData = color.ctx.createImageData(size, size);
  const heightData = height.ctx.createImageData(size, size);
  const roughData = roughness.ctx.createImageData(size, size);
  const rng = mulberry32(seed + 17);
  const r = rng;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const index = (y * size + x) * 4;
      const grain = hash2D(x, y, seed);
      const fine = fbm2D(u * 26, v * 26, 3, seed + 3, 2, 0.55, 26);
      const patches = fbm2D(u * 5, v * 5, 3, seed + 11, 2, 0.5, 5);
      let value = 30 + patches * 24 + (fine - 0.5) * 16 + (grain - 0.5) * 34;
      // Helle Gesteins-Splitter.
      if (r() > 0.988) value += 46;
      if (r() > 0.9985) value += 40;
      const rChannel = clamp(value * 0.96, 0, 255);
      const gChannel = clamp(value * 0.99, 0, 255);
      const bChannel = clamp(value * 1.06, 0, 255);
      colorData.data[index] = rChannel;
      colorData.data[index + 1] = gChannel;
      colorData.data[index + 2] = bChannel;
      colorData.data[index + 3] = 255;

      const h = clamp(0.35 + fine * 0.4 + grain * 0.25, 0, 1);
      const hByte = Math.round(h * 255);
      heightData.data[index] = hByte;
      heightData.data[index + 1] = hByte;
      heightData.data[index + 2] = hByte;
      heightData.data[index + 3] = 255;

      const rough = clamp(0.84 + (grain - 0.5) * 0.14 - (patches - 0.5) * 0.12, 0, 1);
      const rByte = Math.round(rough * 255);
      roughData.data[index] = rByte;
      roughData.data[index + 1] = rByte;
      roughData.data[index + 2] = rByte;
      roughData.data[index + 3] = 255;
    }
  }
  color.ctx.putImageData(colorData, 0, 0);
  height.ctx.putImageData(heightData, 0, 0);
  roughness.ctx.putImageData(roughData, 0, 0);

  // Ölflecken: dunkel im Albedo, glänzend (dunkel) in der Roughness.
  const stainCount = 5;
  for (let i = 0; i < stainCount; i += 1) {
    const cx = r() * size;
    const cy = r() * size;
    const radius = size * (0.035 + r() * 0.07);
    const alpha = 0.28 + r() * 0.3;
    for (const [ctx, inner, outer] of [
      [color.ctx, `rgba(4,5,7,${alpha})`, 'rgba(4,5,7,0)'],
      [roughness.ctx, `rgba(22,22,22,${alpha * 0.95})`, 'rgba(22,22,22,0)'],
    ] as const) {
      const gradient = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius);
      gradient.addColorStop(0, inner);
      gradient.addColorStop(0.65, inner);
      gradient.addColorStop(1, outer);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Risse: dunkel im Albedo, tief in der Höhenkarte, rau in der Roughness.
  const cracks = buildCracks(size, seed + 31, Math.max(8, Math.round(size / 36)));
  for (const crack of cracks) {
    drawCrack(color.ctx, crack, 'rgba(7,8,11,0.82)');
    drawCrack(height.ctx, crack, 'rgba(18,18,18,0.95)');
    drawCrack(roughness.ctx, crack, 'rgba(250,250,250,0.9)');
  }

  return { color: color.canvas, height: height.canvas, roughness: roughness.canvas };
}

/* ------------------------------------------------------------------ Gehweg */

function createSidewalkCanvases(size: number, seed: number): {
  color: HTMLCanvasElement;
  height: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
} {
  const color = createCanvas2D(size, size);
  const height = createCanvas2D(size, size);
  const roughness = createCanvas2D(size, size);
  const colorData = color.ctx.createImageData(size, size);
  const heightData = height.ctx.createImageData(size, size);
  const roughData = roughness.ctx.createImageData(size, size);
  const slabs = 4;
  const slabPx = size / slabs;
  const joint = Math.max(1.5, size * 0.006);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const index = (y * size + x) * 4;
      const sx = Math.floor(x / slabPx);
      const sy = Math.floor(y / slabPx);
      const localX = x - sx * slabPx;
      const localY = y - sy * slabPx;
      const distEdge = Math.min(localX, localY, slabPx - localX, slabPx - localY);
      const slabTint = hash2D(sx, sy, seed);
      const speckle = hash2D(x, y, seed + 5);
      const mottle = fbm2D(u * 9, v * 9, 3, seed + 2, 2, 0.5, 9);
      const isJoint = distEdge < joint;
      const bevel = clamp(1 - (distEdge - joint) / (size * 0.02), 0, 1);

      let base = 150 + (slabTint - 0.5) * 22 + (mottle - 0.5) * 26 + (speckle - 0.5) * 22;
      base -= bevel * 16;
      if (isJoint) base = 64 + speckle * 16;
      if (speckle > 0.992) base += 34;

      colorData.data[index] = clamp(base * 1.0, 0, 255);
      colorData.data[index + 1] = clamp(base * 0.985, 0, 255);
      colorData.data[index + 2] = clamp(base * 0.95, 0, 255);
      colorData.data[index + 3] = 255;

      let h = 0.72 + (mottle - 0.5) * 0.1 + (speckle - 0.5) * 0.08 - bevel * 0.18;
      if (isJoint) h = 0.18 + speckle * 0.05;
      const hByte = Math.round(clamp(h, 0, 1) * 255);
      heightData.data[index] = hByte;
      heightData.data[index + 1] = hByte;
      heightData.data[index + 2] = hByte;
      heightData.data[index + 3] = 255;

      const rough = isJoint ? 0.96 : clamp(0.86 + (speckle - 0.5) * 0.12 - (mottle - 0.5) * 0.1, 0, 1);
      const rByte = Math.round(rough * 255);
      roughData.data[index] = rByte;
      roughData.data[index + 1] = rByte;
      roughData.data[index + 2] = rByte;
      roughData.data[index + 3] = 255;
    }
  }
  color.ctx.putImageData(colorData, 0, 0);
  height.ctx.putImageData(heightData, 0, 0);
  roughness.ctx.putImageData(roughData, 0, 0);

  // Feine Risse über einzelne Platten.
  const cracks = buildCracks(size, seed + 41, 5);
  for (const crack of cracks) {
    drawCrack(color.ctx, crack, 'rgba(52,50,46,0.6)', 0.8);
    drawCrack(height.ctx, crack, 'rgba(40,40,40,0.85)', 0.8);
    drawCrack(roughness.ctx, crack, 'rgba(248,248,248,0.8)', 0.8);
  }
  return { color: color.canvas, height: height.canvas, roughness: roughness.canvas };
}

/* ------------------------------------------------------------------ Gras */

function createGrassCanvases(size: number, seed: number): {
  color: HTMLCanvasElement;
  height: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
} {
  const color = createCanvas2D(size, size);
  const height = createCanvas2D(size, size);
  const roughness = createCanvas2D(size, size);
  const colorData = color.ctx.createImageData(size, size);
  const heightData = height.ctx.createImageData(size, size);
  const roughData = roughness.ctx.createImageData(size, size);
  const rng = mulberry32(seed + 23);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const index = (y * size + x) * 4;
      const patches = fbm2D(u * 4, v * 4, 4, seed, 2, 0.5, 4);
      const blades = fbm2D(u * 64, v * 64, 2, seed + 7, 2, 0.5, 64);
      const speck = hash2D(x, y, seed + 13);
      const dry = clamp((fbm2D(u * 7, v * 7, 2, seed + 29, 2, 0.5, 7) - 0.5) * 2.4, 0, 1);

      const greenR = 44 + patches * 40 + (blades - 0.5) * 26 + dry * 34;
      const greenG = 86 + patches * 62 + (blades - 0.5) * 34 + dry * 16;
      const greenB = 34 + patches * 24 + (blades - 0.5) * 16;
      let r = greenR;
      let g = greenG;
      let b = greenB;
      // Vereinzelte Gänseblümchen.
      const flower = rng();
      if (flower > 0.9985) {
        r = 232;
        g = 226;
        b = 190;
      } else if (flower > 0.9975) {
        r = 238;
        g = 206;
        b = 84;
      }
      colorData.data[index] = clamp(r + (speck - 0.5) * 16, 0, 255);
      colorData.data[index + 1] = clamp(g + (speck - 0.5) * 18, 0, 255);
      colorData.data[index + 2] = clamp(b + (speck - 0.5) * 12, 0, 255);
      colorData.data[index + 3] = 255;

      const h = clamp(0.3 + patches * 0.3 + blades * 0.38 + speck * 0.12, 0, 1);
      const hByte = Math.round(h * 255);
      heightData.data[index] = hByte;
      heightData.data[index + 1] = hByte;
      heightData.data[index + 2] = hByte;
      heightData.data[index + 3] = 255;

      const rough = clamp(0.9 + (blades - 0.5) * 0.1, 0, 1);
      const rByte = Math.round(rough * 255);
      roughData.data[index] = rByte;
      roughData.data[index + 1] = rByte;
      roughData.data[index + 2] = rByte;
      roughData.data[index + 3] = 255;
    }
  }
  color.ctx.putImageData(colorData, 0, 0);
  height.ctx.putImageData(heightData, 0, 0);
  roughness.ctx.putImageData(roughData, 0, 0);
  return { color: color.canvas, height: height.canvas, roughness: roughness.canvas };
}

/* ------------------------------------------------------------------ Fassaden */

interface FacadeStyleConfig {
  cols: number;
  rows: number;
  wall: string;
  wallDark: string;
  frame: string;
  glassTop: string;
  glassBottom: string;
  glassInsetX: number;
  glassInsetY: number;
  litRatio: number;
  litColors: readonly string[];
  pattern: 'panels' | 'bricks' | 'cladding' | 'dark-panels';
  balconies: boolean;
  neonAccent: string | null;
  mullionCols: number;
  mullionRows: number;
}

const FACADE_CONFIG: Readonly<Record<FacadeStyle, FacadeStyleConfig>> = {
  glass: {
    cols: 4,
    rows: 4,
    wall: '#1b2433',
    wallDark: '#121926',
    frame: '#3c4a61',
    glassTop: '#5d86b8',
    glassBottom: '#122033',
    glassInsetX: 0.07,
    glassInsetY: 0.09,
    litRatio: 0.42,
    litColors: ['#ffe3b5', '#d3e6ff', '#fff1d6', '#bcd4f5'],
    pattern: 'panels',
    balconies: false,
    neonAccent: '#35d7ff',
    mullionCols: 2,
    mullionRows: 2,
  },
  residential: {
    cols: 4,
    rows: 4,
    wall: '#6f4b3c',
    wallDark: '#52362b',
    frame: '#d8d0c2',
    glassTop: '#7ba0c4',
    glassBottom: '#1c2836',
    glassInsetX: 0.2,
    glassInsetY: 0.16,
    litRatio: 0.5,
    litColors: ['#ffd79a', '#ffe8c2', '#ffc978', '#fff0d8'],
    pattern: 'bricks',
    balconies: true,
    neonAccent: null,
    mullionCols: 2,
    mullionRows: 1,
  },
  industrial: {
    cols: 4,
    rows: 4,
    wall: '#454c56',
    wallDark: '#31373f',
    frame: '#23282f',
    glassTop: '#58748f',
    glassBottom: '#131b24',
    glassInsetX: 0.1,
    glassInsetY: 0.24,
    litRatio: 0.3,
    litColors: ['#ffe0a8', '#d9ecff', '#ffd28a'],
    pattern: 'cladding',
    balconies: false,
    neonAccent: '#ff8a3d',
    mullionCols: 3,
    mullionRows: 1,
  },
  hotel: {
    cols: 4,
    rows: 4,
    wall: '#28303e',
    wallDark: '#1a202b',
    frame: '#5b657a',
    glassTop: '#6f8fb5',
    glassBottom: '#16202f',
    glassInsetX: 0.1,
    glassInsetY: 0.12,
    litRatio: 0.58,
    litColors: ['#ffe0ae', '#ffd08a', '#e8d9ff', '#fff2dc'],
    pattern: 'dark-panels',
    balconies: false,
    neonAccent: '#ff3fa4',
    mullionCols: 1,
    mullionRows: 1,
  },
};

interface WindowLayout {
  col: number;
  row: number;
  lit: boolean;
  litColor: string;
  brightness: number;
  blind: number;
  silhouette: boolean;
  curtain: number;
}

function buildWindowLayout(config: FacadeStyleConfig, seed: number): WindowLayout[] {
  const rng = mulberry32(seed * 7919 + 13);
  const windows: WindowLayout[] = [];
  for (let row = 0; row < config.rows; row += 1) {
    for (let col = 0; col < config.cols; col += 1) {
      const lit = rng() < config.litRatio;
      const colorIndex = Math.floor(rng() * config.litColors.length);
      windows.push({
        col,
        row,
        lit,
        litColor: config.litColors[colorIndex] ?? '#ffe0b0',
        brightness: 0.55 + rng() * 0.45,
        blind: rng() < 0.45 ? 0.2 + rng() * 0.45 : 0,
        silhouette: lit && rng() < 0.22,
        curtain: rng() < 0.3 ? 0.18 + rng() * 0.22 : 0,
      });
    }
  }
  return windows;
}

function createFacadeCanvases(style: FacadeStyle, size: number, seed: number): {
  color: HTMLCanvasElement;
  emissive: HTMLCanvasElement;
  height: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
} {
  const config = FACADE_CONFIG[style];
  const color = createCanvas2D(size, size);
  const emissive = createCanvas2D(size, size);
  const height = createCanvas2D(size, size);
  const roughness = createCanvas2D(size, size);
  const cellW = size / config.cols;
  const cellH = size / config.rows;
  const rng = mulberry32(seed * 104729 + 5);

  // --- Wand & Muster
  const wallGradient = color.ctx.createLinearGradient(0, 0, 0, size);
  wallGradient.addColorStop(0, config.wall);
  wallGradient.addColorStop(1, config.wallDark);
  color.ctx.fillStyle = wallGradient;
  color.ctx.fillRect(0, 0, size, size);

  height.ctx.fillStyle = gray(0.56);
  height.ctx.fillRect(0, 0, size, size);
  roughness.ctx.fillStyle = gray(0.82);
  roughness.ctx.fillRect(0, 0, size, size);

  emissive.ctx.fillStyle = '#000000';
  emissive.ctx.fillRect(0, 0, size, size);

  if (config.pattern === 'bricks') {
    const brickH = cellH / 10;
    const brickW = cellW / 2.6;
    color.ctx.lineWidth = Math.max(1, size / 512);
    for (let row = 0; row * brickH < size; row += 1) {
      const y = row * brickH;
      const offset = row % 2 === 0 ? 0 : brickW / 2;
      for (let x = -brickW + offset; x < size; x += brickW) {
        const tint = hash2D(Math.round(x), row, seed);
        color.ctx.fillStyle = `rgba(${tint > 0.5 ? 255 : 0},${tint > 0.5 ? 170 : 0},120,${Math.abs(tint - 0.5) * 0.12})`;
        color.ctx.fillRect(x + 1, y + 1, brickW - 2, brickH - 2);
      }
      color.ctx.fillStyle = 'rgba(24,16,12,0.42)';
      color.ctx.fillRect(0, y, size, Math.max(1, size / 420));
      height.ctx.fillStyle = gray(0.4);
      height.ctx.fillRect(0, y, size, Math.max(1, size / 420));
      for (let x = offset; x < size; x += brickW) {
        color.ctx.fillRect(x, y, Math.max(1, size / 420), brickH);
        height.ctx.fillRect(x, y, Math.max(1, size / 420), brickH);
      }
    }
  } else if (config.pattern === 'cladding') {
    const panelH = cellH / 2;
    for (let y = 0; y < size; y += panelH) {
      color.ctx.fillStyle = 'rgba(0,0,0,0.22)';
      color.ctx.fillRect(0, y, size, Math.max(1, size / 300));
      height.ctx.fillStyle = gray(0.38);
      height.ctx.fillRect(0, y, size, Math.max(1, size / 260));
      for (let x = 0; x < size; x += panelH * 1.4) {
        color.ctx.fillRect(x, y, Math.max(1, size / 400), panelH);
      }
      const ribGradient = color.ctx.createLinearGradient(0, y, 0, y + panelH);
      ribGradient.addColorStop(0, 'rgba(255,255,255,0.05)');
      ribGradient.addColorStop(0.5, 'rgba(0,0,0,0.06)');
      ribGradient.addColorStop(1, 'rgba(255,255,255,0.03)');
      color.ctx.fillStyle = ribGradient;
      color.ctx.fillRect(0, y, size, panelH);
    }
  } else {
    // Paneele mit vertikalen Fugen und Etagenlinien.
    color.ctx.fillStyle = 'rgba(0,0,0,0.24)';
    height.ctx.fillStyle = gray(0.36);
    for (let col = 0; col <= config.cols; col += 1) {
      const x = col * cellW;
      const w = Math.max(1.5, size * 0.005);
      color.ctx.fillRect(x - w / 2, 0, w, size);
      height.ctx.fillRect(x - w / 2, 0, w, size);
    }
    for (let row = 0; row <= config.rows; row += 1) {
      const y = row * cellH;
      const h = Math.max(2, size * 0.008);
      color.ctx.fillRect(0, y - h / 2, size, h);
      height.ctx.fillRect(0, y - h / 2, size, h);
    }
  }

  // --- Fenster
  const windows = buildWindowLayout(config, seed);
  for (const win of windows) {
    const x0 = win.col * cellW + cellW * config.glassInsetX;
    const y0 = win.row * cellH + cellH * config.glassInsetY;
    const w = cellW * (1 - config.glassInsetX * 2);
    const h = cellH * (1 - config.glassInsetY * 2);

    // Rahmen
    color.ctx.fillStyle = config.frame;
    color.ctx.fillRect(x0 - w * 0.05, y0 - h * 0.05, w * 1.1, h * 1.1);
    height.ctx.fillStyle = gray(0.5);
    height.ctx.fillRect(x0 - w * 0.05, y0 - h * 0.05, w * 1.1, h * 1.1);
    roughness.ctx.fillStyle = gray(0.55);
    roughness.ctx.fillRect(x0 - w * 0.05, y0 - h * 0.05, w * 1.1, h * 1.1);

    // Glas mit Himmelreflexion
    const glass = color.ctx.createLinearGradient(x0, y0, x0 + w * 0.35, y0 + h);
    glass.addColorStop(0, config.glassTop);
    glass.addColorStop(0.55, config.glassBottom);
    glass.addColorStop(1, '#0a111b');
    color.ctx.fillStyle = glass;
    color.ctx.fillRect(x0, y0, w, h);
    const reflection = color.ctx.createLinearGradient(x0, y0 + h, x0 + w, y0);
    reflection.addColorStop(0, 'rgba(255,255,255,0)');
    reflection.addColorStop(0.45, 'rgba(255,255,255,0.09)');
    reflection.addColorStop(0.55, 'rgba(255,255,255,0.02)');
    reflection.addColorStop(1, 'rgba(255,255,255,0)');
    color.ctx.fillStyle = reflection;
    color.ctx.fillRect(x0, y0, w, h);

    // Glas vertieft, glatt
    height.ctx.fillStyle = gray(0.26);
    height.ctx.fillRect(x0, y0, w, h);
    roughness.ctx.fillStyle = gray(0.12);
    roughness.ctx.fillRect(x0, y0, w, h);

    // Sprossen
    color.ctx.fillStyle = config.frame;
    height.ctx.fillStyle = gray(0.45);
    roughness.ctx.fillStyle = gray(0.55);
    const mullionW = Math.max(1.5, w * 0.035);
    for (let m = 1; m < config.mullionCols; m += 1) {
      const mx = x0 + (w * m) / config.mullionCols - mullionW / 2;
      color.ctx.fillRect(mx, y0, mullionW, h);
      height.ctx.fillRect(mx, y0, mullionW, h);
      roughness.ctx.fillRect(mx, y0, mullionW, h);
    }
    for (let m = 1; m < config.mullionRows; m += 1) {
      const my = y0 + (h * m) / config.mullionRows - mullionW / 2;
      color.ctx.fillRect(x0, my, w, mullionW);
      height.ctx.fillRect(x0, my, w, mullionW);
      roughness.ctx.fillRect(x0, my, w, mullionW);
    }

    // Nachtfenster: Emissive-Map
    if (win.lit) {
      const glow = emissive.ctx.createLinearGradient(x0, y0, x0, y0 + h);
      glow.addColorStop(0, win.litColor);
      glow.addColorStop(1, '#8a6a3e');
      emissive.ctx.globalAlpha = clamp(win.brightness, 0.2, 1);
      emissive.ctx.fillStyle = glow;
      emissive.ctx.fillRect(x0, y0, w, h);
      emissive.ctx.globalAlpha = 1;

      // Jalousien
      if (win.blind > 0) {
        const blindH = h * win.blind;
        emissive.ctx.fillStyle = 'rgba(0,0,0,0.72)';
        emissive.ctx.fillRect(x0, y0, w, blindH);
        emissive.ctx.fillStyle = 'rgba(255,220,170,0.2)';
        for (let sy = y0 + 2; sy < y0 + blindH; sy += Math.max(3, h * 0.07)) {
          emissive.ctx.fillRect(x0, sy, w, Math.max(1, h * 0.018));
        }
      }
      // Vorhang an der Seite
      if (win.curtain > 0) {
        emissive.ctx.fillStyle = 'rgba(30,14,8,0.55)';
        emissive.ctx.fillRect(x0, y0, w * win.curtain, h);
      }
      // Silhouette (Person/Möbel)
      if (win.silhouette) {
        emissive.ctx.fillStyle = 'rgba(8,6,10,0.82)';
        const cx = x0 + w * (0.3 + rng() * 0.4);
        emissive.ctx.beginPath();
        emissive.ctx.ellipse(cx, y0 + h * 0.86, w * 0.13, h * 0.3, 0, 0, Math.PI * 2);
        emissive.ctx.fill();
        emissive.ctx.beginPath();
        emissive.ctx.arc(cx, y0 + h * 0.45, w * 0.09, 0, Math.PI * 2);
        emissive.ctx.fill();
      }
      // Dunkle Sprossen auch in der Emissive-Map
      emissive.ctx.fillStyle = '#000000';
      for (let m = 1; m < config.mullionCols; m += 1) {
        const mx = x0 + (w * m) / config.mullionCols - mullionW / 2;
        emissive.ctx.fillRect(mx, y0, mullionW, h);
      }
      for (let m = 1; m < config.mullionRows; m += 1) {
        const my = y0 + (h * m) / config.mullionRows - mullionW / 2;
        emissive.ctx.fillRect(x0, my, w, mullionW);
      }

      // Warmes Licht auf dem Rahmen im Albedo, damit auch tags die Farbe stimmt.
      color.ctx.fillStyle = 'rgba(255,205,140,0.12)';
      color.ctx.fillRect(x0, y0, w, h);
    }

    // Balkon (Wohnviertel)
    if (config.balconies) {
      const balconyTop = y0 + h * 0.82;
      const balconyH = cellH * 0.3;
      const bx = x0 - w * 0.12;
      const bw = w * 1.24;
      color.ctx.fillStyle = 'rgba(0,0,0,0.35)';
      color.ctx.fillRect(bx, balconyTop + balconyH * 0.72, bw, balconyH * 0.22);
      color.ctx.fillStyle = '#9a948a';
      color.ctx.fillRect(bx, balconyTop + balconyH * 0.62, bw, balconyH * 0.14);
      color.ctx.strokeStyle = '#2b2f36';
      color.ctx.lineWidth = Math.max(1, size / 420);
      for (let rx = bx + 4; rx < bx + bw - 2; rx += Math.max(5, size * 0.018)) {
        color.ctx.beginPath();
        color.ctx.moveTo(rx, balconyTop + balconyH * 0.1);
        color.ctx.lineTo(rx, balconyTop + balconyH * 0.64);
        color.ctx.stroke();
      }
      color.ctx.beginPath();
      color.ctx.moveTo(bx, balconyTop + balconyH * 0.1);
      color.ctx.lineTo(bx + bw, balconyTop + balconyH * 0.1);
      color.ctx.stroke();
      height.ctx.fillStyle = gray(0.85);
      height.ctx.fillRect(bx, balconyTop + balconyH * 0.6, bw, balconyH * 0.18);
      roughness.ctx.fillStyle = gray(0.9);
      roughness.ctx.fillRect(bx, balconyTop + balconyH * 0.6, bw, balconyH * 0.18);
    }
  }

  // --- Neon-Akzent (moderne Türme / Hotels / Industrie)
  if (config.neonAccent) {
    const accent = config.neonAccent;
    const stripW = Math.max(2, size * 0.008);
    if (style === 'hotel') {
      color.ctx.fillStyle = accent;
      color.ctx.fillRect(stripW, 0, stripW, size);
      color.ctx.fillRect(size - stripW * 2, 0, stripW, size);
      emissive.ctx.fillStyle = accent;
      emissive.ctx.fillRect(stripW, 0, stripW, size);
      emissive.ctx.fillRect(size - stripW * 2, 0, stripW, size);
      color.ctx.fillStyle = 'rgba(255,255,255,0.35)';
      color.ctx.fillRect(stripW, 0, stripW * 0.35, size);
    } else if (style === 'glass') {
      // Dezenter Lichtstreifen an der Etagenkante.
      color.ctx.fillStyle = 'rgba(53,215,255,0.5)';
      color.ctx.fillRect(0, size * 0.5 - stripW / 2, size, stripW);
      emissive.ctx.fillStyle = 'rgba(53,215,255,0.55)';
      emissive.ctx.fillRect(0, size * 0.5 - stripW / 2, size, stripW);
    } else {
      color.ctx.fillStyle = 'rgba(255,138,61,0.35)';
      color.ctx.fillRect(0, size - stripW * 2, size, stripW);
      emissive.ctx.fillStyle = 'rgba(255,138,61,0.45)';
      emissive.ctx.fillRect(0, size - stripW * 2, size, stripW);
    }
  }

  // --- Schmutz-/Verwitterungsschleier über alles
  const rng2 = mulberry32(seed + 99);
  for (let i = 0; i < 26; i += 1) {
    const x = rng2() * size;
    const w = size * (0.01 + rng2() * 0.03);
    const alpha = 0.03 + rng2() * 0.05;
    const streak = color.ctx.createLinearGradient(0, 0, 0, size);
    streak.addColorStop(0, `rgba(10,10,14,${alpha})`);
    streak.addColorStop(1, 'rgba(10,10,14,0)');
    color.ctx.fillStyle = streak;
    color.ctx.fillRect(x, 0, w, size * (0.4 + rng2() * 0.6));
  }

  return { color: color.canvas, emissive: emissive.canvas, height: height.canvas, roughness: roughness.canvas };
}

/* ------------------------------------------------------------------ Ladenfront */

interface StorefrontConfig {
  name: string;
  band: string;
  awning: [string, string];
  light: string;
}

const STOREFRONTS: Readonly<Record<StorefrontVariant, StorefrontConfig>> = {
  mart: { name: 'NEON MART', band: '#0f2f3a', awning: ['#18b6c9', '#f1f5f9'], light: '#d9f4ff' },
  pizza: { name: 'PIZZA 24', band: '#3a0f0a', awning: ['#d43a2a', '#f5e9d8'], light: '#ffd79a' },
  liquor: { name: 'LIQUOR', band: '#2a0f3a', awning: ['#8b3fd6', '#f3e8ff'], light: '#ffcf8a' },
  tattoo: { name: 'TATTOO', band: '#111316', awning: ['#1c1f24', '#e2e8f0'], light: '#ff4f8b' },
  arcade: { name: 'ARCADE', band: '#1a0b3a', awning: ['#ff3fa4', '#35d7ff'], light: '#c9b6ff' },
  cafe: { name: 'CAFE CENTRAL', band: '#2b1a0d', awning: ['#7a4a24', '#ffe9c7'], light: '#ffd9a0' },
};

function createStorefrontCanvases(variant: StorefrontVariant, size: number): {
  color: HTMLCanvasElement;
  emissive: HTMLCanvasElement;
  height: HTMLCanvasElement;
  roughness: HTMLCanvasElement;
} {
  const width = size;
  const height = Math.max(64, Math.round(size / 2));
  const config = STOREFRONTS[variant];
  const color = createCanvas2D(width, height);
  const emissive = createCanvas2D(width, height);
  const hCanvas = createCanvas2D(width, height);
  const rough = createCanvas2D(width, height);
  const signH = height * 0.26;
  const awningH = height * 0.14;
  const glassTop = signH + awningH;

  // Wand
  color.ctx.fillStyle = '#3a3530';
  color.ctx.fillRect(0, 0, width, height);
  hCanvas.ctx.fillStyle = gray(0.55);
  hCanvas.ctx.fillRect(0, 0, width, height);
  rough.ctx.fillStyle = gray(0.85);
  rough.ctx.fillRect(0, 0, width, height);
  emissive.ctx.fillStyle = '#000000';
  emissive.ctx.fillRect(0, 0, width, height);

  // Schildband
  color.ctx.fillStyle = config.band;
  color.ctx.fillRect(0, 0, width, signH);
  emissive.ctx.fillStyle = config.band;
  emissive.ctx.globalAlpha = 0.28;
  emissive.ctx.fillRect(0, 0, width, signH);
  emissive.ctx.globalAlpha = 1;

  // Schildtext (leuchtend)
  const fontSize = Math.round(signH * 0.62);
  const drawSignText = (ctx: CanvasRenderingContext2D, fill: string, glow: boolean): void => {
    ctx.font = `800 ${fontSize}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (glow) {
      ctx.shadowColor = config.light;
      ctx.shadowBlur = signH * 0.35;
    }
    ctx.fillStyle = fill;
    ctx.fillText(config.name, width / 2, signH * 0.54);
    ctx.shadowBlur = 0;
  };
  drawSignText(color.ctx, '#fff7e8', false);
  drawSignText(emissive.ctx, config.light, true);
  drawSignText(emissive.ctx, '#ffffff', false);

  // Markise mit Streifen
  const stripeW = width / 14;
  for (let i = 0; i < 14; i += 1) {
    const colorStripe = config.awning[i % 2] ?? '#ffffff';
    color.ctx.fillStyle = colorStripe;
    color.ctx.fillRect(i * stripeW, signH, stripeW, awningH);
    emissive.ctx.fillStyle = colorStripe;
    emissive.ctx.globalAlpha = 0.1;
    emissive.ctx.fillRect(i * stripeW, signH, stripeW, awningH);
    emissive.ctx.globalAlpha = 1;
  }
  const awningShade = color.ctx.createLinearGradient(0, signH, 0, signH + awningH);
  awningShade.addColorStop(0, 'rgba(0,0,0,0.05)');
  awningShade.addColorStop(1, 'rgba(0,0,0,0.35)');
  color.ctx.fillStyle = awningShade;
  color.ctx.fillRect(0, signH, width, awningH);
  hCanvas.ctx.fillStyle = gray(0.85);
  hCanvas.ctx.fillRect(0, signH, width, awningH);

  // Schaufenster + Tür
  const paneCount = 3;
  const margin = width * 0.04;
  const gap = width * 0.025;
  const paneW = (width - margin * 2 - gap * (paneCount - 1)) / paneCount;
  for (let i = 0; i < paneCount; i += 1) {
    const x = margin + i * (paneW + gap);
    const y = glassTop + height * 0.04;
    const w = paneW;
    const h = height - y - height * 0.035;
    const isDoor = i === 1;

    color.ctx.fillStyle = '#1c2128';
    color.ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
    const glass = color.ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
    glass.addColorStop(0, '#47617d');
    glass.addColorStop(0.5, '#152130');
    glass.addColorStop(1, '#0b1119');
    color.ctx.fillStyle = glass;
    color.ctx.fillRect(x, y, w, h);

    const warm = color.ctx.createLinearGradient(0, y, 0, y + h);
    warm.addColorStop(0, 'rgba(255,220,160,0.16)');
    warm.addColorStop(1, 'rgba(255,220,160,0.32)');
    color.ctx.fillStyle = warm;
    color.ctx.fillRect(x, y, w, h);

    emissive.ctx.fillStyle = config.light;
    emissive.ctx.globalAlpha = 0.62;
    emissive.ctx.fillRect(x, y, w, h);
    emissive.ctx.globalAlpha = 1;
    // Regale / Theke als dunkle Silhouetten im Licht
    emissive.ctx.fillStyle = 'rgba(10,8,12,0.55)';
    for (let shelf = 0; shelf < 3; shelf += 1) {
      const sy = y + h * (0.3 + shelf * 0.2);
      emissive.ctx.fillRect(x + w * 0.08, sy, w * 0.84, h * 0.045);
    }
    if (isDoor) {
      emissive.ctx.fillStyle = 'rgba(0,0,0,0.55)';
      emissive.ctx.fillRect(x + w * 0.46, y, w * 0.08, h);
    }

    hCanvas.ctx.fillStyle = gray(0.24);
    hCanvas.ctx.fillRect(x, y, w, h);
    rough.ctx.fillStyle = gray(0.12);
    rough.ctx.fillRect(x, y, w, h);
  }

  // Sockel
  color.ctx.fillStyle = '#22252a';
  color.ctx.fillRect(0, height - height * 0.035, width, height * 0.035);
  hCanvas.ctx.fillStyle = gray(0.6);
  hCanvas.ctx.fillRect(0, height - height * 0.035, width, height * 0.035);

  // Normal-Map aus Höhenkarte (nicht quadratisch → eigener Pfad)
  return {
    color: color.canvas,
    emissive: emissive.canvas,
    height: hCanvas.canvas,
    roughness: rough.canvas,
  };
}

/* ------------------------------------------------------------------ Neon & Markierungen */

function createNeonSignCanvas(text: string, color: string): HTMLCanvasElement {
  const width = 512;
  const height = 160;
  const { canvas, ctx } = createCanvas2D(width, height);
  ctx.clearRect(0, 0, width, height);
  // Dunkles Schildbrett
  ctx.fillStyle = 'rgba(8,10,18,0.92)';
  ctx.beginPath();
  ctx.roundRect(6, 6, width - 12, height - 12, 18);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 26;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.stroke();

  // Schriftgröße an der gemessenen Textbreite ausrichten, damit auch lange Namen
  // (z. B. "NEON BAY") mit Rand vollständig sichtbar bleiben.
  const maxTextWidth = width - 96;
  ctx.font = '900 96px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  const measured = ctx.measureText(text).width || 1;
  const fontSize = Math.max(26, Math.min(96, Math.floor((96 * maxTextWidth) / measured)));
  ctx.font = `900 ${fontSize}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Dezenter Glow: außen farbig, innen hell – die Buchstaben bleiben klar lesbar.
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.fillStyle = color;
  ctx.fillText(text, width / 2, height / 2 + 3, maxTextWidth);
  ctx.shadowBlur = 8;
  ctx.fillText(text, width / 2, height / 2 + 3, maxTextWidth);
  ctx.shadowBlur = 0;
  const core = ctx.createLinearGradient(0, height / 2 - fontSize / 2, 0, height / 2 + fontSize / 2);
  core.addColorStop(0, '#ffffff');
  core.addColorStop(1, '#ffe6f6');
  ctx.fillStyle = core;
  ctx.fillText(text, width / 2, height / 2 + 3, maxTextWidth);
  return canvas;
}

function createCrosswalkCanvas(): HTMLCanvasElement {
  const size = 256;
  const { canvas, ctx } = createCanvas2D(size, size);
  ctx.clearRect(0, 0, size, size);
  const stripes = 5;
  const stripeH = size / (stripes * 2 - 1);
  const rng = mulberry32(4711);
  for (let i = 0; i < stripes; i += 1) {
    const y = i * stripeH * 2;
    ctx.fillStyle = 'rgba(232,232,224,0.92)';
    ctx.fillRect(0, y, size, stripeH);
    // Abgefahrene Stellen
    for (let k = 0; k < 40; k += 1) {
      const wx = rng() * size;
      const wy = y + rng() * stripeH;
      ctx.fillStyle = `rgba(40,42,46,${0.1 + rng() * 0.35})`;
      ctx.fillRect(wx, wy, 2 + rng() * 8, 1 + rng() * 2.5);
    }
  }
  return canvas;
}

function createLaneLineCanvas(kind: LaneLineKind): HTMLCanvasElement {
  const width = 64;
  const height = 256;
  const { canvas, ctx } = createCanvas2D(width, height);
  ctx.clearRect(0, 0, width, height);
  const paint = 'rgba(236,234,222,0.92)';
  const yellow = 'rgba(240,196,60,0.92)';
  const rng = mulberry32(kind.length * 97);
  const drawWorn = (x: number, y: number, w: number, h: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    for (let k = 0; k < Math.max(6, Math.floor(h / 6)); k += 1) {
      ctx.fillStyle = `rgba(38,40,44,${0.12 + rng() * 0.35})`;
      ctx.fillRect(x + rng() * w, y + rng() * h, 1 + rng() * 4, 1 + rng() * 3);
    }
  };
  if (kind === 'dashedWhite') {
    drawWorn(width * 0.36, height * 0.1, width * 0.28, height * 0.45, paint);
  } else if (kind === 'solidWhite') {
    drawWorn(width * 0.36, 0, width * 0.28, height, paint);
  } else {
    drawWorn(width * 0.16, 0, width * 0.2, height, yellow);
    drawWorn(width * 0.64, 0, width * 0.2, height, yellow);
  }
  return canvas;
}

/* ------------------------------------------------------------------ Bibliothek */

/**
 * Erzeugt, cacht und entsorgt alle prozeduralen Texturen.
 * Gleiche Anfrage (Art + Variante + Seed) liefert dieselbe Textur-Instanz.
 */
export class TextureLibrary {
  readonly size: number;
  readonly anisotropy: number;
  private readonly cache = new Map<string, THREE.Texture>();
  private readonly sets = new Map<string, PbrTextureSet>();
  private disposed = false;

  constructor(options: TextureLibraryOptions = {}) {
    this.size = Math.max(128, Math.round(options.size ?? 512));
    this.anisotropy = Math.max(1, Math.round(options.anisotropy ?? 4));
  }

  get textureCount(): number {
    return this.cache.size;
  }

  /** Setzt die Anisotropie aller bereits erzeugten Texturen (Grafikstufe zur Laufzeit). */
  setAnisotropy(value: number): void {
    const aniso = Math.max(1, Math.round(Number.isFinite(value) ? value : 1));
    for (const texture of this.cache.values()) {
      if (texture.anisotropy === aniso) continue;
      texture.anisotropy = aniso;
      texture.needsUpdate = true;
    }
  }

  private track<T extends THREE.Texture>(key: string, texture: T): T {
    this.cache.set(key, texture);
    return texture;
  }

  private buildSet(
    key: string,
    canvases: {
      color: HTMLCanvasElement;
      height: HTMLCanvasElement;
      roughness: HTMLCanvasElement;
      emissive?: HTMLCanvasElement;
    },
    normalStrength: number,
    repeat: boolean,
  ): PbrTextureSet {
    const existing = this.sets.get(key);
    if (existing) return existing;
    const normalCanvas =
      canvases.color.height === canvases.color.width
        ? heightCanvasToNormalCanvas(canvases.height, normalStrength)
        : this.nonSquareNormalCanvas(canvases.height, normalStrength);
    const set: PbrTextureSet = {
      map: this.track(`${key}:map`, makeTexture(canvases.color, { srgb: true, repeat, anisotropy: this.anisotropy })),
      normalMap: this.track(
        `${key}:normal`,
        makeTexture(normalCanvas, { srgb: false, repeat, anisotropy: this.anisotropy }),
      ),
      roughnessMap: this.track(
        `${key}:rough`,
        makeTexture(canvases.roughness, { srgb: false, repeat, anisotropy: this.anisotropy }),
      ),
    };
    if (canvases.emissive) {
      set.emissiveMap = this.track(
        `${key}:emissive`,
        makeTexture(canvases.emissive, { srgb: true, repeat, anisotropy: this.anisotropy }),
      );
    }
    this.sets.set(key, set);
    return set;
  }

  /** Normal-Map für nicht-quadratische Canvas (Ladenfront). */
  private nonSquareNormalCanvas(heightCanvas: HTMLCanvasElement, strength: number): HTMLCanvasElement {
    const width = heightCanvas.width;
    const height = heightCanvas.height;
    const source = heightCanvas.getContext('2d', { willReadFrequently: true });
    if (!source) throw new Error('Höhenkarte konnte nicht gelesen werden.');
    const data = source.getImageData(0, 0, width, height).data;
    const { canvas, ctx } = createCanvas2D(width, height);
    const out = ctx.createImageData(width, height);
    const sample = (x: number, y: number): number => {
      const wx = clamp(x, 0, width - 1);
      const wy = clamp(y, 0, height - 1);
      return data[(wy * width + wx) * 4]! / 255;
    };
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const nx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
        const ny = (sample(x, y + 1) - sample(x, y - 1)) * strength;
        const inv = 1 / Math.hypot(nx, ny, 1);
        const i = (y * width + x) * 4;
        out.data[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        out.data[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        out.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        out.data[i + 3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
    return canvas;
  }

  asphalt(seed = 1): PbrTextureSet {
    this.assertAlive();
    const key = `asphalt:${seed}`;
    const existing = this.sets.get(key);
    if (existing) return existing;
    const canvases = createAsphaltCanvases(this.size, seed);
    return this.buildSet(key, canvases, 2.4, true);
  }

  sidewalk(seed = 1): PbrTextureSet {
    this.assertAlive();
    const key = `sidewalk:${seed}`;
    const existing = this.sets.get(key);
    if (existing) return existing;
    const canvases = createSidewalkCanvases(this.size, seed);
    return this.buildSet(key, canvases, 2.8, true);
  }

  grass(seed = 1): PbrTextureSet {
    this.assertAlive();
    const key = `grass:${seed}`;
    const existing = this.sets.get(key);
    if (existing) return existing;
    const canvases = createGrassCanvases(this.size, seed);
    return this.buildSet(key, canvases, 2.0, true);
  }

  facade(style: FacadeStyle, seed = 1): PbrTextureSet {
    this.assertAlive();
    const key = `facade:${style}:${seed}`;
    const existing = this.sets.get(key);
    if (existing) return existing;
    const canvases = createFacadeCanvases(style, this.size, seed);
    return this.buildSet(key, canvases, 3.0, true);
  }

  storefront(variant: StorefrontVariant): PbrTextureSet {
    this.assertAlive();
    const key = `storefront:${variant}`;
    const existing = this.sets.get(key);
    if (existing) return existing;
    const canvases = createStorefrontCanvases(variant, this.size);
    return this.buildSet(key, canvases, 2.2, false);
  }

  neonSign(text: string, color: string): THREE.CanvasTexture {
    this.assertAlive();
    const key = `neon:${text}:${color}`;
    const existing = this.cache.get(key);
    if (existing instanceof THREE.CanvasTexture) return existing;
    const canvas = createNeonSignCanvas(text, color);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    texture.needsUpdate = true;
    return this.track(key, texture);
  }

  crosswalk(): THREE.CanvasTexture {
    this.assertAlive();
    const key = 'marking:crosswalk';
    const existing = this.cache.get(key);
    if (existing instanceof THREE.CanvasTexture) return existing;
    const texture = new THREE.CanvasTexture(createCrosswalkCanvas());
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    texture.needsUpdate = true;
    return this.track(key, texture);
  }

  laneLine(kind: LaneLineKind): THREE.CanvasTexture {
    this.assertAlive();
    const key = `marking:${kind}`;
    const existing = this.cache.get(key);
    if (existing instanceof THREE.CanvasTexture) return existing;
    const texture = new THREE.CanvasTexture(createLaneLineCanvas(kind));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    texture.needsUpdate = true;
    return this.track(key, texture);
  }

  /** Entsorgt alle Texturen (GPU-Speicher). */
  dispose(): void {
    for (const texture of this.cache.values()) {
      texture.dispose();
    }
    this.cache.clear();
    this.sets.clear();
    this.disposed = true;
  }

  private assertAlive(): void {
    if (this.disposed) {
      throw new Error('TextureLibrary wurde bereits entsorgt.');
    }
  }
}

export { STOREFRONTS, FACADE_CONFIG };
export type { FacadeStyleConfig, StorefrontConfig };
