import * as THREE from 'three';
import { mulberry32 } from '../gfx/noise';

/**
 * Prozedurale Stadt-Details (CC0, zur Laufzeit als Canvas erzeugt):
 * Graffiti, Plakate, Straßenschilder und Schaufenster-Innentexturen.
 */

function canvas2d(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas nicht verfügbar.');
  return { canvas, ctx };
}

function finish(canvas: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 4;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export const STREET_SIGN_NAMES: readonly string[] = [
  'NEON BAY BLVD',
  'LAGUNENSTRASSE',
  'HAFENWEG',
  'PALMENALLEE',
  'ELEKTROSTRASSE',
  'GRAND LAGOON RD',
  'KAI PROMENADE',
  'STATIONSPLATZ',
];

function createStreetSignTexture(name: string): THREE.CanvasTexture {
  const width = 512;
  const height = 128;
  const { canvas, ctx } = canvas2d(width, height);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0f4c9a';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#f2f5f8';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, width - 16, height - 16);
  ctx.fillStyle = '#f5f7fa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let fontSize = 58;
  ctx.font = `700 ${fontSize}px "Arial Narrow", Arial, sans-serif`;
  while (ctx.measureText(name).width > width - 64 && fontSize > 28) {
    fontSize -= 4;
    ctx.font = `700 ${fontSize}px "Arial Narrow", Arial, sans-serif`;
  }
  ctx.fillText(name, width / 2, height / 2 + 4);
  return finish(canvas);
}

function createGraffitiTexture(text: string, colors: [string, string, string], seed: number): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const { canvas, ctx } = canvas2d(width, height);
  const rng = mulberry32(seed);
  ctx.clearRect(0, 0, width, height);
  // Sprühnebel-Flecken
  for (let i = 0; i < 18; i += 1) {
    const x = rng() * width;
    const y = rng() * height;
    const r = 8 + rng() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(20,20,24,${0.1 + rng() * 0.14})`);
    g.addColorStop(1, 'rgba(20,20,24,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.save();
  ctx.translate(width / 2, height / 2 + 10);
  ctx.rotate((rng() - 0.5) * 0.14);
  ctx.font = '900 128px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // Schatten, Kontur, Füllung, Glanz
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(text, 6, 8);
  ctx.lineWidth = 18;
  ctx.strokeStyle = colors[0];
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = colors[1];
  ctx.fillText(text, 0, 0);
  ctx.lineWidth = 4;
  ctx.strokeStyle = colors[2];
  ctx.strokeText(text, 0, 0);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-160, -34);
  ctx.lineTo(150, -42);
  ctx.stroke();
  ctx.restore();
  // Farbspritzer
  for (let i = 0; i < 26; i += 1) {
    ctx.fillStyle = colors[Math.floor(rng() * 3)]!;
    ctx.globalAlpha = 0.55 + rng() * 0.4;
    const x = rng() * width;
    const y = 30 + rng() * (height - 60);
    ctx.beginPath();
    ctx.arc(x, y, 1 + rng() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return finish(canvas);
}

function createPosterTexture(title: string, sub: string, bg: string, accent: string, seed: number): THREE.CanvasTexture {
  const width = 256;
  const height = 384;
  const { canvas, ctx } = canvas2d(width, height);
  const rng = mulberry32(seed);
  ctx.fillStyle = '#15161a';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = bg;
  ctx.fillRect(10, 10, width - 20, height - 20);
  // Große Grafikform
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(width / 2, 150, 84, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.arc(width / 2 + 22, 136, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 46px "Arial Black", Arial, sans-serif';
  ctx.fillText(title, width / 2, 268);
  ctx.font = '600 24px Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.fillText(sub, width / 2, 306);
  ctx.font = '500 15px Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  for (let i = 0; i < 3; i += 1) {
    const y = 330 + i * 14;
    const w = 120 + rng() * 80;
    ctx.fillRect(width / 2 - w / 2, y, w, 4);
  }
  return finish(canvas);
}

function createShopWindowTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const { canvas, ctx } = canvas2d(width, height);
  const rng = mulberry32(0x5a0f);
  // Warmer Innenraum
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#ffcf8a');
  grad.addColorStop(0.55, '#e89a52');
  grad.addColorStop(1, '#7a4a24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Deckenlampen
  for (let i = 0; i < 4; i += 1) {
    const x = 50 + i * 125;
    const g = ctx.createRadialGradient(x, 24, 2, x, 24, 48);
    g.addColorStop(0, 'rgba(255,246,220,0.95)');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 50, 0, 100, 80);
  }
  // Regale / Theke als Silhouetten
  ctx.fillStyle = 'rgba(58,32,16,0.62)';
  for (let i = 0; i < 3; i += 1) {
    const y = 92 + i * 48;
    ctx.fillRect(26, y, width - 52, 8);
    for (let k = 0; k < 14; k += 1) {
      const w = 8 + rng() * 16;
      const h = 14 + rng() * 22;
      ctx.fillStyle = `rgba(${40 + rng() * 70},${24 + rng() * 40},${12 + rng() * 24},0.72)`;
      ctx.fillRect(34 + k * 32 + rng() * 8, y - h, w, h);
    }
  }
  // Person-Silhouette mittig versetzt
  ctx.fillStyle = 'rgba(46,28,18,0.55)';
  ctx.beginPath();
  ctx.arc(width * 0.62, 150, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(width * 0.62 - 20, 166, 40, 90);
  // Schaufenster sollen kacheln (mehrere Schaufensterflächen teilen die Textur)
  const shop = finish(canvas);
  shop.wrapS = THREE.RepeatWrapping;
  shop.wrapT = THREE.RepeatWrapping;
  return shop;
}

/** Große Werbetafel (fiktiv, quer 2:1) für Dächer und Plätze. */
function createBillboardTexture(title: string, sub: string, bg: string, accent: string, seed: number): THREE.CanvasTexture {
  const width = 496;
  const height = 240;
  const { canvas, ctx } = canvas2d(width, height);
  const rng = mulberry32(seed);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  // Farbiger Lichtkreis / Sonne als Blickfang
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(width * 0.78, height * 0.46, 86, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.arc(width * 0.78 + 30, height * 0.46 - 18, 66, 0, Math.PI * 2);
  ctx.fill();
  // Skyline-Silhouette
  ctx.fillStyle = 'rgba(8,10,22,0.72)';
  for (let i = 0; i < 12; i += 1) {
    const w = 22 + rng() * 26;
    const h = 30 + rng() * 80;
    ctx.fillRect(i * 42 - 6, height - h, w, h);
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = '900 58px "Arial Black", Arial, sans-serif';
  ctx.fillText(title, 26, 92);
  ctx.font = '700 26px Arial, sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText(sub, 28, 138);
  ctx.font = '600 16px Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillText('JETZT IN NEON BAY', 28, 174);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, width - 10, height - 10);
  // Kratzer / Papierstruktur
  for (let i = 0; i < 40; i += 1) {
    ctx.fillStyle = `rgba(0,0,0,${0.04 + rng() * 0.08})`;
    ctx.fillRect(rng() * width, rng() * height, 2 + rng() * 30, 1 + rng() * 3);
  }
  return finish(canvas);
}

export interface DecalTextureSet {
  graffiti: THREE.CanvasTexture[];
  posters: THREE.CanvasTexture[];
  billboards: THREE.CanvasTexture[];
  streetSigns: Record<string, THREE.CanvasTexture>;
  shopWindow: THREE.CanvasTexture;
}

export function createDecalTextures(): DecalTextureSet {
  const graffiti = [
    createGraffitiTexture('NEON', ['#ff2fa8', '#ffd23a', '#201030'], 0x11),
    createGraffitiTexture('KAI', ['#18b8ff', '#a6ff4a', '#0c2030'], 0x22),
    createGraffitiTexture('ZEN', ['#ff7a1a', '#ffe86a', '#301408'], 0x33),
    createGraffitiTexture('RIVA', ['#9b5cff', '#ff5ca8', '#1c0c30'], 0x44),
  ];
  const posters = [
    createPosterTexture('NACHTBUS', 'LINIE 7 · JEDE NACHT', '#1b2c66', '#ffb21f', 0x51),
    createPosterTexture('HAFEN LIVE', 'SOMMER FEST', '#0f5a6a', '#ff5a3a', 0x52),
    createPosterTexture('TURBO', 'WASCHSTRASSE', '#7a1f2a', '#35d7ff', 0x53),
  ];
  const billboards = [
    createBillboardTexture('NEON NIGHTS', 'SOMMER FEST AM STRAND', '#12204a', '#ff5a3a', 0x61),
    createBillboardTexture('ORBIT DINER', 'BURGER · SHAKES · 24H', '#3a1024', '#35d7ff', 0x62),
  ];
  const streetSigns: Record<string, THREE.CanvasTexture> = {};
  for (const name of STREET_SIGN_NAMES) {
    streetSigns[name] = createStreetSignTexture(name);
  }
  return { graffiti, posters, billboards, streetSigns, shopWindow: createShopWindowTexture() };
}
