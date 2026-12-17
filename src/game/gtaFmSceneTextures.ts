import * as THREE from 'three';

export function hexToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function makeCanvas(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  return canvas;
}

function canvasTexture(
  canvas: HTMLCanvasElement,
  options: { repeat?: boolean; srgb?: boolean } = {},
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  if (options.srgb !== false) texture.colorSpace = THREE.SRGBColorSpace;
  if (options.repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.anisotropy = 4;
  return texture;
}

export function createAsphaltTexture(): THREE.CanvasTexture {
  const rand = createSeededRandom(101);
  const canvas = makeCanvas(512, 512, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, '#222a3d');
    gradient.addColorStop(0.5, '#1a2133');
    gradient.addColorStop(1, '#141a2a');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    // worn patches
    for (let i = 0; i < 26; i++) {
      const px = rand() * w;
      const py = rand() * h;
      const radius = 24 + rand() * 60;
      const patch = ctx.createRadialGradient(px, py, 0, px, py, radius);
      const light = rand() > 0.5;
      patch.addColorStop(0, light ? 'rgba(120,140,175,0.09)' : 'rgba(4,8,16,0.16)');
      patch.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = patch;
      ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }

    // fine aggregate speckle
    for (let i = 0; i < 5200; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const bright = rand() > 0.55;
      ctx.fillStyle = bright
        ? `rgba(170,190,220,${0.04 + rand() * 0.09})`
        : `rgba(4,6,12,${0.06 + rand() * 0.12})`;
      ctx.fillRect(x, y, 1 + rand() * 1.6, 1 + rand() * 1.6);
    }

    // cracks
    ctx.lineWidth = 1.2;
    for (let c = 0; c < 9; c++) {
      ctx.strokeStyle = `rgba(4,7,14,${0.25 + rand() * 0.2})`;
      let x = rand() * w;
      let y = rand() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 9; s++) {
        x += (rand() - 0.5) * 42;
        y += (rand() - 0.3) * 34;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  return canvasTexture(canvas, { repeat: true });
}

export function createSidewalkTexture(): THREE.CanvasTexture {
  const rand = createSeededRandom(202);
  const canvas = makeCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#343c50';
    ctx.fillRect(0, 0, w, h);
    const tiles = 8;
    const size = w / tiles;
    for (let row = 0; row < tiles; row++) {
      for (let col = 0; col < tiles; col++) {
        const shade = 46 + Math.floor(rand() * 18);
        ctx.fillStyle = `rgb(${shade + 4}, ${shade + 10}, ${shade + 24})`;
        ctx.fillRect(col * size + 2, row * size + 2, size - 4, size - 4);
        ctx.fillStyle = `rgba(255,255,255,${0.015 + rand() * 0.03})`;
        ctx.fillRect(col * size + 4, row * size + 4, size - 8, 3);
        for (let s = 0; s < 16; s++) {
          ctx.fillStyle = `rgba(10,14,24,${0.06 + rand() * 0.08})`;
          ctx.fillRect(col * size + rand() * size, row * size + rand() * size, 1.4, 1.4);
        }
      }
    }
    ctx.strokeStyle = 'rgba(12,16,28,0.85)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= tiles; i++) {
      ctx.beginPath();
      ctx.moveTo(i * size, 0);
      ctx.lineTo(i * size, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * size);
      ctx.lineTo(w, i * size);
      ctx.stroke();
    }
  });
  return canvasTexture(canvas, { repeat: true });
}

export function createConcreteTexture(): THREE.CanvasTexture {
  const rand = createSeededRandom(303);
  const canvas = makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1c2334';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(120,140,180,0.05)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(rand() * w, rand() * h, 1.6, 1.6);
    }
    ctx.strokeStyle = 'rgba(8,12,22,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (i * h) / 4);
      ctx.lineTo(w, (i * h) / 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo((i * w) / 4, 0);
      ctx.lineTo((i * w) / 4, h);
      ctx.stroke();
    }
  });
  return canvasTexture(canvas, { repeat: true });
}

export function createFacadeTextures(options: {
  baseHex: number;
  accentHex: number;
  seed: number;
  litRatio?: number;
  storefront?: boolean;
}): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const { baseHex, accentHex, seed } = options;
  const rand = createSeededRandom(seed);
  const litRatio = options.litRatio ?? 0.42;
  const width = 256;
  const height = 512;
  const baseColor = new THREE.Color(baseHex);
  const accentColor = new THREE.Color(accentHex);

  const draw = (emissiveOnly: boolean) => {
    const canvas = makeCanvas(width, height, (ctx, w, h) => {
      if (emissiveOnly) {
        ctx.fillStyle = '#000000';
      } else {
        const gradient = ctx.createLinearGradient(0, 0, 0, h);
        gradient.addColorStop(0, `#${baseColor.clone().multiplyScalar(1.18).getHexString()}`);
        gradient.addColorStop(0.55, `#${baseColor.getHexString()}`);
        gradient.addColorStop(1, `#${baseColor.clone().multiplyScalar(0.72).getHexString()}`);
        ctx.fillStyle = gradient;
      }
      ctx.fillRect(0, 0, w, h);

      if (!emissiveOnly) {
        // Concrete seams + vertical pilasters
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        for (let y = 0; y < h; y += 64) ctx.fillRect(0, y, w, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 2, h);
        // weathered stains
        for (let i = 0; i < 18; i++) {
          ctx.fillStyle = `rgba(0,0,0,${0.04 + rand() * 0.06})`;
          ctx.fillRect(rand() * w, rand() * h, 6 + rand() * 28, 30 + rand() * 90);
        }
      }

      const cols = 4;
      const rows = 7;
      const marginX = 16;
      const topPad = 24;
      const groundH = options.storefront === false ? 0 : 84;
      const gridW = w - marginX * 2;
      const gridH = h - topPad - groundH - 14;
      const cellW = gridW / cols;
      const cellH = gridH / rows;

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const x = marginX + col * cellW + 6;
          const y = topPad + row * cellH + 6;
          const ww = cellW - 12;
          const wh = cellH - 12;
          const lit = rand() < litRatio;
          const cool = rand() > 0.58;

          if (!emissiveOnly) {
            ctx.fillStyle = '#080d18';
            ctx.fillRect(x - 3, y - 3, ww + 6, wh + 6);
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.fillRect(x - 3, y + wh + 1, ww + 6, 2);
          }

          if (lit) {
            const windowColor = cool ? accentColor : new THREE.Color(0xffd28a);
            const glass = ctx.createLinearGradient(x, y, x + ww, y + wh);
            glass.addColorStop(0, `#${windowColor.clone().multiplyScalar(1.12).getHexString()}`);
            glass.addColorStop(0.6, `#${windowColor.clone().multiplyScalar(0.82).getHexString()}`);
            glass.addColorStop(1, `#${windowColor.clone().multiplyScalar(0.52).getHexString()}`);
            ctx.fillStyle = glass;
            ctx.fillRect(x, y, ww, wh);
            // window mullions + blinds
            ctx.fillStyle = 'rgba(6,10,20,0.55)';
            ctx.fillRect(x + ww / 2 - 1, y, 2, wh);
            if (rand() > 0.6) {
              ctx.fillStyle = 'rgba(6,10,20,0.35)';
              ctx.fillRect(x, y, ww, wh * (0.2 + rand() * 0.3));
            }
            if (rand() > 0.72) {
              ctx.fillStyle = 'rgba(6,10,20,0.65)';
              const silW = ww * (0.18 + rand() * 0.16);
              ctx.fillRect(x + rand() * (ww - silW), y + wh * 0.45, silW, wh * 0.55);
            }
          } else {
            ctx.fillStyle = emissiveOnly ? '#000000' : '#0b1425';
            ctx.fillRect(x, y, ww, wh);
            if (!emissiveOnly) {
              ctx.fillStyle = 'rgba(120,160,220,0.08)';
              ctx.beginPath();
              ctx.moveTo(x, y);
              ctx.lineTo(x + ww * 0.55, y);
              ctx.lineTo(x + ww * 0.2, y + wh);
              ctx.lineTo(x, y + wh);
              ctx.closePath();
              ctx.fill();
            }
          }
        }
      }

      if (groundH > 0) {
        const gy = h - groundH;
        if (!emissiveOnly) {
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, gy - 8, w, 8);
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          ctx.fillRect(0, gy - 10, w, 2);
        }
        // Glowing shopfront band
        const shopGlow = ctx.createLinearGradient(0, gy, 0, h - 10);
        shopGlow.addColorStop(0, `#${accentColor.clone().multiplyScalar(0.95).getHexString()}`);
        shopGlow.addColorStop(1, `#${accentColor.clone().multiplyScalar(0.45).getHexString()}`);
        ctx.fillStyle = shopGlow;
        ctx.fillRect(12, gy + 8, w - 24, groundH - 26);
        ctx.fillStyle = 'rgba(6,10,20,0.6)';
        for (let i = 1; i < 4; i++) {
          ctx.fillRect(12 + ((w - 24) * i) / 4 - 2, gy + 8, 4, groundH - 26);
        }
        ctx.fillStyle = 'rgba(6,10,20,0.75)';
        ctx.fillRect(w / 2 - 18, gy + 8, 36, groundH - 16);
        ctx.fillStyle = `#${accentColor.clone().multiplyScalar(1.1).getHexString()}`;
        ctx.fillRect(w / 2 - 26, gy + 4, 52, 5);
      }

      if (emissiveOnly) {
        // soft roof crown glow line
        ctx.fillStyle = `#${accentColor.clone().multiplyScalar(0.5).getHexString()}`;
        ctx.fillRect(0, 0, w, 5);
      }
    });
    return canvasTexture(canvas, { repeat: true });
  };

  return { map: draw(false), emissiveMap: draw(true) };
}

export function createNeonSignTexture(
  text: string,
  sub: string | null,
  colorHex: number,
  width = 512,
  height = 176,
): THREE.CanvasTexture {
  const color = hexToCss(colorHex);
  const canvas = makeCanvas(width, height, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const radius = 26;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, radius);
    ctx.fillStyle = 'rgba(5,9,18,0.92)';
    ctx.fill();
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 26;
    ctx.fillStyle = '#ffffff';
    const mainSize = sub ? h * 0.38 : h * 0.46;
    ctx.font = `800 ${mainSize}px "Bricolage Grotesque", "Arial Black", sans-serif`;
    ctx.fillText(text, w / 2, sub ? h * 0.42 : h * 0.5);
    ctx.shadowBlur = 14;
    if (sub) {
      ctx.fillStyle = color;
      ctx.font = `700 ${h * 0.17}px "JetBrains Mono", monospace`;
      ctx.fillText(sub.toUpperCase(), w / 2, h * 0.76);
    }
    ctx.restore();
  });
  const texture = canvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

export function createStorefrontTexture(
  variant: 'garage' | 'diner' | 'hq' | 'radio',
  colorHex: number,
): THREE.CanvasTexture {
  const accent = hexToCss(colorHex);
  const canvas = makeCanvas(512, 256, (ctx, w, h) => {
    // recessed dark frame
    ctx.fillStyle = '#060a13';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.globalAlpha = 1;

    if (variant === 'garage') {
      const shutter = ctx.createLinearGradient(0, 0, 0, h);
      shutter.addColorStop(0, '#3a455d');
      shutter.addColorStop(1, '#1a2235');
      ctx.fillStyle = shutter;
      ctx.fillRect(26, 26, w - 52, h - 52);
      for (let y = 40; y < h - 26; y += 18) {
        ctx.fillStyle = 'rgba(5,9,18,0.55)';
        ctx.fillRect(26, y, w - 52, 4);
        ctx.fillStyle = 'rgba(160,200,255,0.06)';
        ctx.fillRect(26, y + 4, w - 52, 2);
      }
      ctx.save();
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18;
      ctx.fillStyle = accent;
      ctx.fillRect(26, 26, w - 52, 8);
      ctx.fillStyle = '#bfe8ff';
      ctx.font = '800 40px "Bricolage Grotesque", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BMR AUTOHANDEL', w / 2, h * 0.5);
      ctx.restore();
      // warning stripes
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#0b1020';
        ctx.save();
        ctx.translate(26 + i * 39, h - 54);
        ctx.rotate(-0.5);
        ctx.fillRect(0, 0, 22, 40);
        ctx.restore();
      }
    } else if (variant === 'diner') {
      // warm windows
      for (let i = 0; i < 3; i++) {
        const gx = 28 + i * 156;
        const glow = ctx.createLinearGradient(0, 30, 0, h - 76);
        glow.addColorStop(0, '#ffe4b0');
        glow.addColorStop(0.55, '#ffb36b');
        glow.addColorStop(1, '#c95a4a');
        ctx.fillStyle = glow;
        ctx.fillRect(gx, 34, 136, h - 112);
        ctx.fillStyle = 'rgba(5,9,18,0.6)';
        ctx.fillRect(gx + 64, 34, 5, h - 112);
        // silhouette table + lamp
        ctx.fillStyle = 'rgba(20,10,15,0.55)';
        ctx.fillRect(gx + 16, h - 122, 104, 8);
        ctx.fillRect(gx + 30, h - 114, 6, 36);
        ctx.fillRect(gx + 94, h - 114, 6, 36);
        ctx.beginPath();
        ctx.arc(gx + 68, h - 138, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      // red-white awning strips
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#fef3c7';
        ctx.fillRect(i * 32, h - 62, 32, 34);
      }
      ctx.fillStyle = '#0b1020';
      ctx.fillRect(0, h - 28, w, 28);
    } else if (variant === 'hq') {
      const glass = ctx.createLinearGradient(0, 0, w, h);
      glass.addColorStop(0, '#10203a');
      glass.addColorStop(0.5, '#1c3154');
      glass.addColorStop(1, '#0b1526');
      ctx.fillStyle = glass;
      ctx.fillRect(24, 24, w - 48, h - 48);
      // glowing grid lobby
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 3;
      for (let x = 24; x <= w - 24; x += 82) {
        ctx.beginPath();
        ctx.moveTo(x, 24);
        ctx.lineTo(x, h - 24);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = accent;
      ctx.fillRect(24, 24, w - 48, 8);
      ctx.fillStyle = 'rgba(250,204,21,0.85)';
      ctx.font = '800 54px "Bricolage Grotesque", sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = accent;
      ctx.shadowBlur = 20;
      ctx.fillText('KONTAKT', w / 2, h * 0.52);
      ctx.font = '700 26px "JetBrains Mono", monospace';
      ctx.fillText('MISSION READY', w / 2, h * 0.72);
      ctx.shadowBlur = 0;
    } else {
      // radio studio glass with waveform
      const glass = ctx.createLinearGradient(0, 0, 0, h);
      glass.addColorStop(0, '#0c3a4a');
      glass.addColorStop(1, '#071a2b');
      ctx.fillStyle = glass;
      ctx.fillRect(24, 24, w - 48, h - 48);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      for (let x = 40; x < w - 40; x += 8) {
        const amp = Math.sin((x - 40) * 0.055) * 0.5 + 0.5;
        const bar = 12 + amp * 92;
        ctx.moveTo(x, h / 2 - bar / 2);
        ctx.lineTo(x, h / 2 + bar / 2);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e0faff';
      ctx.font = '800 34px "Bricolage Grotesque", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ON AIR · 98.4', w / 2, 58);
    }
  });
  const texture = canvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

export function createRadialGlowTexture(colorHex: number, strength = 1): THREE.CanvasTexture {
  const color = new THREE.Color(colorHex);
  const rgb = `${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)}`;
  const canvas = makeCanvas(128, 128, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, `rgba(${rgb}, ${0.9 * strength})`);
    gradient.addColorStop(0.35, `rgba(${rgb}, ${0.45 * strength})`);
    gradient.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  });
  return canvasTexture(canvas);
}

export function createLabelTexture(
  title: string,
  subtitle: string,
  colorHex: number,
): THREE.CanvasTexture {
  const color = hexToCss(colorHex);
  const width = 512;
  const height = 144;
  const canvas = makeCanvas(width, height, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.roundRect(8, 12, w - 16, h - 24, 26);
    ctx.fillStyle = 'rgba(4,8,16,0.82)';
    ctx.fill();
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(48, h / 2, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.font = '800 42px "Bricolage Grotesque", "Arial Black", sans-serif';
    ctx.fillText(title, 76, h * 0.42);
    ctx.fillStyle = color;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(subtitle.toUpperCase(), 76, h * 0.7);
  });
  const texture = canvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

export function createBillboardTexture(): THREE.CanvasTexture {
  const canvas = makeCanvas(640, 320, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#1c0d3f');
    bg.addColorStop(0.55, '#231253');
    bg.addColorStop(1, '#0b1430');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // sun stripes
    ctx.save();
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#f43f5e';
      ctx.fillRect(0, 170 + i * 16, w, 8);
    }
    ctx.restore();

    const sun = ctx.createRadialGradient(w * 0.78, 150, 10, w * 0.78, 150, 120);
    sun.addColorStop(0, 'rgba(253,224,71,0.95)');
    sun.addColorStop(0.5, 'rgba(244,63,94,0.55)');
    sun.addColorStop(1, 'rgba(244,63,94,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#f472b6';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 104px "Bricolage Grotesque", "Arial Black", sans-serif';
    ctx.fillText('GTA FM', 40, 112);
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#fde047';
    ctx.font = '800 36px "JetBrains Mono", monospace';
    ctx.fillText('NEON BAY · ETAPPE 1', 44, 198);
    ctx.restore();

    ctx.strokeStyle = 'rgba(56,189,248,0.8)';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  });
  const texture = canvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

export function createStreetSignTexture(line1: string, line2: string): THREE.CanvasTexture {
  const canvas = makeCanvas(384, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0b2a4a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 40px "Bricolage Grotesque", sans-serif';
    ctx.fillText(line1, w / 2, h * 0.34);
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.fillText(line2, w / 2, h * 0.72);
  });
  return canvasTexture(canvas);
}

export function createEnvironmentTexture(): THREE.CanvasTexture {
  const canvas = makeCanvas(512, 256, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#04070f');
    sky.addColorStop(0.42, '#0d1733');
    sky.addColorStop(0.55, '#3b2458');
    sky.addColorStop(0.64, '#b4446b');
    sky.addColorStop(0.72, '#1a2440');
    sky.addColorStop(1, '#060a14');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const blobs: Array<[number, number, number, string]> = [
      [w * 0.2, h * 0.56, 70, 'rgba(56,189,248,0.85)'],
      [w * 0.62, h * 0.58, 90, 'rgba(244,63,94,0.8)'],
      [w * 0.82, h * 0.54, 80, 'rgba(250,204,21,0.75)'],
      [w * 0.42, h * 0.6, 60, 'rgba(168,85,247,0.7)'],
      [w * 0.1, h * 0.6, 50, 'rgba(255,255,255,0.65)'],
    ];
    for (const [x, y, r, color] of blobs) {
      const blob = ctx.createRadialGradient(x, y, 0, x, y, r);
      blob.addColorStop(0, color);
      blob.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = blob;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  const texture = canvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

export function createBlobShadowTexture(): THREE.CanvasTexture {
  const canvas = makeCanvas(128, 128, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, 'rgba(0,0,0,0.72)');
    gradient.addColorStop(0.6, 'rgba(0,0,0,0.35)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  });
  const texture = canvasTexture(canvas);
  return texture;
}

export function createAwningTexture(colorAHex: number, colorBHex: number): THREE.CanvasTexture {
  const a = hexToCss(colorAHex);
  const b = hexToCss(colorBHex);
  const canvas = makeCanvas(256, 64, (ctx, w, h) => {
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? a : b;
      ctx.fillRect(i * 16, 0, 16, h);
    }
    const shadow = ctx.createLinearGradient(0, 0, 0, h);
    shadow.addColorStop(0, 'rgba(255,255,255,0.15)');
    shadow.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, w, h);
  });
  const texture = canvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

export function createPierTexture(): THREE.CanvasTexture {
  const rand = createSeededRandom(404);
  const canvas = makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#3b2a1e';
    ctx.fillRect(0, 0, w, h);
    const planks = 10;
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const shade = 42 + Math.floor(rand() * 26);
      ctx.fillStyle = `rgb(${shade + 26}, ${shade + 4}, ${shade - 10})`;
      ctx.fillRect(0, i * ph + 2, w, ph - 4);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, i * ph, w, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(rand() * w, i * ph + 4, 2, ph - 8);
    }
  });
  return canvasTexture(canvas, { repeat: true });
}

/** Schachbrettmuster für Start/Ziel-Linien. */
export function createCheckeredTexture(): THREE.CanvasTexture {
  const canvas = makeCanvas(256, 64, (ctx, w, h) => {
    const cols = 16;
    const rows = 4;
    const cw = w / cols;
    const ch = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#f8fafc' : '#0b101b';
        ctx.fillRect(x * cw, y * ch, cw, ch);
      }
    }
  });
  const texture = canvasTexture(canvas, { repeat: true });
  texture.anisotropy = 8;
  return texture;
}

/** Streifen für Curbs und Leitplanken (z. B. Rot/Weiß). */
export function createStripeTexture(colorAHex: number, colorBHex: number): THREE.CanvasTexture {
  const a = hexToCss(colorAHex);
  const b = hexToCss(colorBHex);
  const canvas = makeCanvas(256, 64, (ctx, w, h) => {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? a : b;
      ctx.fillRect(i * sw, 0, sw, h);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(255,255,255,0.16)');
    shade.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  });
  const texture = canvasTexture(canvas, { repeat: true });
  texture.anisotropy = 8;
  return texture;
}

/** Reifenwall-Textur: dunkle Gummiringe für Barrieren am Drift-Gelände. */
export function createTireWallTexture(): THREE.CanvasTexture {
  const rand = createSeededRandom(909);
  const canvas = makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, w, h);
    const cols = 8;
    const rows = 3;
    const cw = w / cols;
    const ch = h / rows;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const cx = col * cw + cw / 2 + (row % 2 === 0 ? 0 : cw / 2);
        const cy = row * ch + ch / 2;
        const r = Math.min(cw, ch) * 0.42;
        ctx.fillStyle = '#171b24';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(148,163,184,0.32)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#07090d';
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,255,255,${0.04 + rand() * 0.05})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.72, 0.4, 2.4);
        ctx.stroke();
      }
    }
  });
  const texture = canvasTexture(canvas, { repeat: true });
  texture.anisotropy = 8;
  return texture;
}

/** Wellblech-Textur für Schiffscontainer. */
export function createContainerTexture(colorHex: number): THREE.CanvasTexture {
  const base = new THREE.Color(colorHex);
  const r = Math.round(base.r * 255);
  const g = Math.round(base.g * 255);
  const b = Math.round(base.b * 255);
  const canvas = makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 12) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x, 0, 3, h);
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.fillRect(x + 6, 0, 4, h);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(10, 20, w - 20, 4);
  });
  const texture = canvasTexture(canvas, { repeat: true });
  texture.anisotropy = 8;
  return texture;
}

/** Transparentes Boden-Dekal für das Drift-Gelände (Ringe, Achsen, Schrift). */
export function createDriftPadTexture(): THREE.CanvasTexture {
  const canvas = makeCanvas(1024, 1024, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = 'rgba(251,191,36,0.72)';
    ctx.lineWidth = 10;
    for (const radius of [200, 330, 445]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([28, 22]);
    ctx.strokeStyle = 'rgba(248,250,252,0.5)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 138, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(248,250,252,0.38)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx - 480, cy);
    ctx.lineTo(cx + 480, cy);
    ctx.moveTo(cx, cy - 480);
    ctx.lineTo(cx, cy + 480);
    ctx.stroke();
    ctx.save();
    ctx.translate(cx, cy - 345);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(251,191,36,0.86)';
    ctx.font = '900 88px "Bricolage Grotesque", "Arial Black", sans-serif';
    ctx.fillText('DRIFT YARD', 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(cx, cy + 345);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(248,250,252,0.55)';
    ctx.font = '800 46px "JetBrains Mono", monospace';
    ctx.fillText('NEON BAY INDUSTRIAL', 0, 0);
    ctx.restore();
  });
  const texture = canvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}
