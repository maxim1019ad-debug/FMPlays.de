import * as THREE from 'three';

/**
 * Kleine prozedurale Sprite-Texturen für Partikel (weicher Rauch, glühender Kern).
 * Werden einmal erzeugt und in dispose() freigegeben.
 */

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas für VFX-Textur nicht verfügbar.');
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** Weiche, leicht fleckige Rauchwolke (Alpha in der Mitte stark, Rand weich). */
export function createSmokeTexture(): THREE.CanvasTexture {
  return canvasTexture(128, (ctx, size) => {
    const rng = (() => {
      let state = 0x9e3779b9;
      return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
      };
    })();
    ctx.clearRect(0, 0, size, size);
    // Mehrere weiche Blobs für einen unregelmäßigen Rand.
    const blobs = 14;
    for (let i = 0; i < blobs; i += 1) {
      const angle = (i / blobs) * Math.PI * 2 + rng() * 0.6;
      const dist = (0.1 + rng() * 0.22) * size;
      const radius = (0.2 + rng() * 0.16) * size;
      const cx = size / 2 + Math.cos(angle) * dist;
      const cy = size / 2 + Math.sin(angle) * dist;
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      gradient.addColorStop(0, 'rgba(255,255,255,0.34)');
      gradient.addColorStop(0.55, 'rgba(255,255,255,0.16)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    // Zentrale Aufhellung, danach weiches Ausblenden zum Rand.
    const core = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.46);
    core.addColorStop(0, 'rgba(255,255,255,0.42)');
    core.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.46, 0, Math.PI * 2);
    ctx.fill();
    // Rand hart auf 0 maskieren (verhindert sichtbare Quadratkanten).
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createRadialGradient(size / 2, size / 2, size * 0.18, size / 2, size / 2, size * 0.5);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(0.75, 'rgba(0,0,0,0.55)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';
  });
}

/** Glühender Kern für Funken, Feuer und Mündungsfeuer (additiv). */
export function createGlowTexture(): THREE.CanvasTexture {
  return canvasTexture(64, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.22, 'rgba(255,255,255,0.85)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.28)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
}
