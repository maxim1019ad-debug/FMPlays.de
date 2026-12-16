import * as THREE from 'three';
import type { PickupKind } from './runnerRules';

export interface SkinVisualTheme {
  suitPrimary: number;
  suitSecondary: number;
  armorMetal: number;
  accentGlow: number;
  visorColor: number;
  hatStyle?: 'cap' | 'santa' | 'ninja' | 'yeti' | 'hoodie' | 'knight' | 'crown';
}

const SKIN_THEMES: Record<string, SkinVisualTheme> = {
  'old-school': {
    suitPrimary: 0x2563eb,
    suitSecondary: 0x1e293b,
    armorMetal: 0xef4444,
    accentGlow: 0xffffff,
    visorColor: 0xf8fafc,
    hatStyle: 'cap',
  },
  'street-classic': {
    suitPrimary: 0x18181b,
    suitSecondary: 0x3f3f46,
    armorMetal: 0xd4d4d8,
    accentGlow: 0xffffff,
    visorColor: 0xe4e4e7,
    hatStyle: 'cap',
  },
  'freestyle-retro': {
    suitPrimary: 0x27272a,
    suitSecondary: 0x52525b,
    armorMetal: 0xa1a1aa,
    accentGlow: 0xffffff,
    visorColor: 0xf4f4f5,
    hatStyle: 'cap',
  },
  'metro-guard': {
    suitPrimary: 0x1e3a8a,
    suitSecondary: 0x18181b,
    armorMetal: 0x94a3b8,
    accentGlow: 0xfbbf24,
    visorColor: 0xe2e8f0,
    hatStyle: 'cap',
  },
  'cyber-santa': {
    suitPrimary: 0xdc2626,
    suitSecondary: 0xf8fafc,
    armorMetal: 0x0f172a,
    accentGlow: 0x22d3ee,
    visorColor: 0x38bdf8,
    hatStyle: 'santa',
  },
  'frost-ninja': {
    suitPrimary: 0x0f172a,
    suitSecondary: 0x1e3a8a,
    armorMetal: 0x38bdf8,
    accentGlow: 0x7dd3fc,
    visorColor: 0x22d3ee,
    hatStyle: 'ninja',
  },
  'yeti-streetwear': {
    suitPrimary: 0xe0f2fe,
    suitSecondary: 0x0284c7,
    armorMetal: 0xfacc15,
    accentGlow: 0xfde047,
    visorColor: 0x38bdf8,
    hatStyle: 'yeti',
  },
  'neon-hoodie-runner': {
    suitPrimary: 0x1e1b4b,
    suitSecondary: 0x312e81,
    armorMetal: 0xec4899,
    accentGlow: 0xf43f5e,
    visorColor: 0xa855f7,
    hatStyle: 'hoodie',
  },
  'galaxy-knight': {
    suitPrimary: 0x3b0764,
    suitSecondary: 0x0f172a,
    armorMetal: 0xa855f7,
    accentGlow: 0x38bdf8,
    visorColor: 0xc084fc,
    hatStyle: 'knight',
  },
  'heiligabend-legendaer': {
    suitPrimary: 0x0284c7,
    suitSecondary: 0xfef3c7,
    armorMetal: 0xfacc15,
    accentGlow: 0x38bdf8,
    visorColor: 0xfef08a,
    hatStyle: 'crown',
  },
  'silvester-koenig': {
    suitPrimary: 0x7f1d1d,
    suitSecondary: 0x111827,
    armorMetal: 0xfacc15,
    accentGlow: 0xf43f5e,
    visorColor: 0xfde047,
    hatStyle: 'crown',
  },
};

export function getSkinVisualTheme(skinId: string): SkinVisualTheme {
  return SKIN_THEMES[skinId] ?? SKIN_THEMES['old-school'];
}

let cachedContactTexture: THREE.CanvasTexture | null = null;
let cachedHazardTexture: THREE.CanvasTexture | null = null;
let cachedCarbonRoughnessTexture: THREE.CanvasTexture | null = null;
let cachedTrainTexture: THREE.CanvasTexture | null = null;
let cachedGraffitiTexture: THREE.CanvasTexture | null = null;
let cachedPavingTexture: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactTexture) return cachedContactTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.4)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  cachedContactTexture = new THREE.CanvasTexture(canvas);
  return cachedContactTexture;
}

function getHazardStripeTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  if (cachedHazardTexture) {
    if (cachedHazardTexture.anisotropy !== maxAnisotropy) {
      cachedHazardTexture.anisotropy = maxAnisotropy;
      cachedHazardTexture.needsUpdate = true;
    }
    return cachedHazardTexture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141821';
  ctx.fillRect(0, 0, 1024, 256);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#fbbf24');
  grad.addColorStop(0.5, '#f59e0b');
  grad.addColorStop(1, '#d97706');
  ctx.fillStyle = grad;

  for (let x = -256; x < 1280; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 256);
    ctx.lineTo(x + 64, 256);
    ctx.lineTo(x + 192, 0);
    ctx.lineTo(x + 128, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let i = 0; i < 65; i++) {
    const rx = ((i * 197) % 1000);
    const ry = ((i * 73) % 240);
    ctx.fillRect(rx, ry, 18 + (i % 34), 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  cachedHazardTexture = tex;
  return tex;
}

function getCarbonRoughnessTexture(): THREE.CanvasTexture {
  if (cachedCarbonRoughnessTexture) return cachedCarbonRoughnessTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#888888';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#b0b0b0';
  for (let y = 0; y < 256; y += 8) {
    for (let x = (y / 8) % 2 === 0 ? 0 : 4; x < 256; x += 8) {
      ctx.fillRect(x, y, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 8);
  tex.anisotropy = 8;
  cachedCarbonRoughnessTexture = tex;
  return tex;
}

function getTrainSideTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  if (cachedTrainTexture) {
    if (cachedTrainTexture.anisotropy !== maxAnisotropy) {
      cachedTrainTexture.anisotropy = maxAnisotropy;
      cachedTrainTexture.needsUpdate = true;
    }
    return cachedTrainTexture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Brushed metallic hull gradient
  const hullGrad = ctx.createLinearGradient(0, 0, 0, 1024);
  hullGrad.addColorStop(0, '#2a3344');
  hullGrad.addColorStop(0.22, '#1f2634');
  hullGrad.addColorStop(0.6, '#1a202c');
  hullGrad.addColorStop(1, '#11161f');
  ctx.fillStyle = hullGrad;
  ctx.fillRect(0, 0, 2048, 1024);

  // Subtle horizontal brushed-metal streaks
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 12; y < 1024; y += 14) {
    ctx.fillRect(0, y, 2048, 2);
  }

  // Panel seams + metallic rivets
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  for (let x = 128; x < 2048; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 1024);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 3, 0);
    ctx.lineTo(x + 3, 1024);
    ctx.stroke();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;

    ctx.fillStyle = '#64748b';
    for (let ry = 28; ry < 1024; ry += 56) {
      ctx.beginPath();
      ctx.arc(x - 10, ry, 4.5, 0, Math.PI * 2);
      ctx.arc(x + 10, ry, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Recessed dark window band + crisp cyan/aluminum trim
  ctx.fillStyle = '#070b14';
  ctx.fillRect(72, 152, 1904, 376);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 7;
  ctx.strokeRect(72, 152, 1904, 376);

  // Individual beveled passenger windows with sky reflection streaks
  for (let wx = 128; wx < 1880; wx += 312) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(wx, 184, 256, 312);

    const glassGrad = ctx.createLinearGradient(wx, 184, wx + 256, 496);
    glassGrad.addColorStop(0, 'rgba(125, 211, 252, 0.34)');
    glassGrad.addColorStop(0.55, 'rgba(30, 58, 138, 0.2)');
    glassGrad.addColorStop(1, 'rgba(15, 23, 42, 0.55)');
    ctx.fillStyle = glassGrad;
    ctx.fillRect(wx + 8, 192, 240, 296);

    ctx.fillStyle = 'rgba(224, 242, 254, 0.32)';
    ctx.beginPath();
    ctx.moveTo(wx + 32, 192);
    ctx.lineTo(wx + 110, 192);
    ctx.lineTo(wx + 24, 488);
    ctx.lineTo(wx + 8, 488);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(wx, 184, 256, 312);
  }

  // Lower metallic skirt pinstripe
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 624, 2048, 14);

  // Crisp branding & dynamic stripe
  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 112px sans-serif';
  ctx.fillText('FM-SURF', 210, 792);

  ctx.fillStyle = '#e11d48';
  ctx.beginPath();
  ctx.moveTo(960, 692);
  ctx.lineTo(1430, 652);
  ctx.lineTo(1390, 756);
  ctx.lineTo(920, 796);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 66px sans-serif';
  ctx.fillText('EXPRESS', 1470, 782);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  cachedTrainTexture = tex;
  return tex;
}

function getGraffitiPanelTexture(): THREE.CanvasTexture {
  if (cachedGraffitiTexture) return cachedGraffitiTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 1024, 512);

  const splatters: Array<[number, number, number, string]> = [
    [260, 260, 156, 'rgba(34, 211, 238, 0.9)'],
    [510, 236, 172, 'rgba(244, 63, 94, 0.92)'],
    [750, 268, 144, 'rgba(250, 204, 21, 0.92)'],
    [400, 320, 110, 'rgba(168, 85, 247, 0.85)'],
  ];
  for (const [cx, cy, r, col] of splatters) {
    const g = ctx.createRadialGradient(cx, cy, 16, cx, cy, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineWidth = 20;
  ctx.strokeStyle = '#090d16';
  ctx.font = 'italic 900 144px sans-serif';
  ctx.strokeText('FM-SURF!', 116, 304);
  ctx.fillStyle = '#facc15';
  ctx.fillText('FM-SURF!', 116, 304);

  ctx.fillStyle = '#22d3ee';
  for (const dx of [184, 328, 556, 710, 840]) {
    ctx.fillRect(dx, 316, 12, 72 + (dx % 56));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  cachedGraffitiTexture = tex;
  return tex;
}

export function createTrackBallastTextures(maxAnisotropy = 16): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#22252a';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#555555';
  bCtx.fillRect(0, 0, w, h);

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 18000; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    const r = 1.2 + rand() * 4.5;
    const tone = Math.floor(25 + rand() * 60);
    const warm = Math.floor(tone + rand() * 12);
    cCtx.fillStyle = `rgb(${warm}, ${tone + 2}, ${tone})`;
    cCtx.fillRect(gx, gy, r, r * 0.8);

    const bVal = Math.floor(40 + rand() * 160);
    bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
    bCtx.fillRect(gx, gy, r, r * 0.8);
  }

  for (let s = 0; s < 18; s++) {
    const ox = rand() * w;
    const oy = rand() * h;
    const og = cCtx.createRadialGradient(ox, oy, 5, ox, oy, 60);
    og.addColorStop(0, 'rgba(10, 12, 16, 0.7)');
    og.addColorStop(1, 'rgba(10, 12, 16, 0)');
    cCtx.fillStyle = og;
    cCtx.fillRect(ox - 60, oy - 60, 120, 120);
  }

  const tieCount = 12;
  const stepY = h / tieCount;
  for (let i = 0; i < tieCount; i++) {
    const y = i * stepY + stepY * 0.22;
    const tieH = stepY * 0.54;
    const tieX = Math.round(w * 0.08);
    const tieW = w - tieX * 2;

    cCtx.fillStyle = 'rgba(4, 5, 8, 0.82)';
    cCtx.fillRect(tieX + 4, y + 8, tieW, tieH);

    const woodGrad = cCtx.createLinearGradient(tieX, y, tieX, y + tieH);
    woodGrad.addColorStop(0, '#785435');
    woodGrad.addColorStop(0.5, '#593d25');
    woodGrad.addColorStop(1, '#362213');
    cCtx.fillStyle = woodGrad;
    cCtx.fillRect(tieX, y, tieW, tieH);

    cCtx.fillStyle = 'rgba(20, 12, 6, 0.4)';
    for (let gw = y + 4; gw < y + tieH - 4; gw += 5) {
      cCtx.fillRect(tieX + 10, gw, tieW - 20, 1.5);
    }

    bCtx.fillStyle = '#d4d4d4';
    bCtx.fillRect(tieX, y, tieW, tieH);

    for (const plateX of [w * 0.28, w * 0.72]) {
      cCtx.fillStyle = '#334155';
      cCtx.fillRect(plateX - 28, y + 3, 56, tieH - 6);
      cCtx.fillStyle = '#94a3b8';
      cCtx.beginPath();
      cCtx.arc(plateX - 14, y + tieH * 0.5, 4.5, 0, Math.PI * 2);
      cCtx.arc(plateX + 14, y + tieH * 0.5, 4.5, 0, Math.PI * 2);
      cCtx.fill();

      bCtx.fillStyle = '#f8f8f8';
      bCtx.fillRect(plateX - 28, y + 3, 56, tieH - 6);
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap };
}

function getPavingStoneTexture(maxAnisotropy = 16): THREE.CanvasTexture {
  if (cachedPavingTexture) {
    if (cachedPavingTexture.anisotropy !== maxAnisotropy) {
      cachedPavingTexture.anisotropy = maxAnisotropy;
      cachedPavingTexture.needsUpdate = true;
    }
    return cachedPavingTexture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 512, 512);

  let s = 91;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const cols = 4;
  const rows = 4;
  const pw = 512 / cols;
  const ph = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? pw * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const shade = Math.floor(178 + rnd() * 28);
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
      ctx.fillRect(c * pw + offset + 3, r * ph + 3, pw - 6, ph - 6);
    }
  }
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.28)';
  ctx.lineWidth = 4;
  for (let y = 0; y <= 512; y += ph) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let i = 0; i < 2400; i++) {
    const v = Math.floor(135 + rnd() * 75);
    ctx.fillStyle = `rgba(${v}, ${v}, ${v + 4}, 0.28)`;
    ctx.fillRect(rnd() * 512, rnd() * 512, 2.5, 2.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  cachedPavingTexture = tex;
  return tex;
}

export function createSunlitSkyDome(): THREE.Mesh {
  // Radius 95 keeps the dome comfortably inside camera.far (even at 170m) while depthTest=false + renderOrder=-100 pins it cleanly behind all geometry.
  const skyGeo = new THREE.SphereGeometry(95, 36, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1d64c9) },
      midColor: { value: new THREE.Color(0x56a3ec) },
      horizonColor: { value: new THREE.Color(0xfde68a) },
      fogColor: { value: new THREE.Color(0xcbe4fa) },
      sunDir: { value: new THREE.Vector3(0.35, 0.48, -0.8).normalize() },
      uTime: { value: 0 },
      uAurora: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 fogColor;
      uniform vec3 sunDir;
      uniform float uTime;
      uniform float uAurora;
      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.56);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, topColor, smoothstep(0.24, 0.88, h));

        // Seamless lower-horizon transition into scene FogExp2 color so no edges appear
        float belowHorizon = smoothstep(0.06, -0.06, dir.y);
        sky = mix(sky, fogColor, belowHorizon);

        float sunDot = max(dot(dir, normalize(sunDir)), 0.0);
        sky += horizonColor * pow(sunDot, 14.0) * 0.42;
        sky += vec3(1.0, 0.96, 0.88) * pow(sunDot, 140.0) * 0.95;

        if (uAurora > 0.01 && dir.y > 0.02) {
          float waveA = sin(dir.x * 5.2 + uTime * 0.65 + noise(dir.xz * 2.5) * 2.4);
          float waveB = cos(dir.x * 8.0 - uTime * 0.48 + dir.z * 3.0);
          float curtain = smoothstep(0.05, 0.82, waveA * 0.55 + waveB * 0.45);
          float bandMask = smoothstep(0.02, 0.14, dir.y) * smoothstep(0.62, 0.18, dir.y);
          vec3 auroraCol = mix(vec3(0.12, 0.95, 0.72), vec3(0.38, 0.72, 1.0), 0.5 + 0.5 * sin(dir.x * 3.0 + uTime));
          sky += auroraCol * curtain * bandMask * uAurora * 0.88;
        }

        if (dir.y > 0.03) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.15;
          float c = noise(cloudUv) * 0.68 + noise(cloudUv * 2.6) * 0.32;
          float cloudMask = smoothstep(0.54, 0.78, c) * smoothstep(0.03, 0.22, dir.y);
          sky = mix(sky, mix(vec3(1.0), horizonColor, 0.18), cloudMask * 0.52);
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return mesh;
}

export function updateSkyDomeColors(
  skyMesh: THREE.Mesh,
  topHex: number,
  midHex: number,
  horizonHex: number,
  fogHex?: number,
  sunDirection?: [number, number, number],
  auroraStrength = 0,
): void {
  const mat = skyMesh.material;
  if (mat instanceof THREE.ShaderMaterial && mat.uniforms) {
    mat.uniforms.topColor.value.setHex(topHex);
    mat.uniforms.midColor.value.setHex(midHex);
    mat.uniforms.horizonColor.value.setHex(horizonHex);
    if (fogHex !== undefined && mat.uniforms.fogColor) {
      mat.uniforms.fogColor.value.setHex(fogHex);
    }
    if (sunDirection && mat.uniforms.sunDir) {
      mat.uniforms.sunDir.value.set(sunDirection[0], sunDirection[1], sunDirection[2]).normalize();
    }
    if (mat.uniforms.uAurora) {
      mat.uniforms.uAurora.value = auroraStrength;
    }
  }
}

export function createCitySkylineBackdrop(): THREE.Group {
  const group = new THREE.Group();
  const towerMatFar = new THREE.MeshStandardMaterial({
    color: 0x6482a4,
    roughness: 0.85,
    metalness: 0.1,
  });
  const towerMatNear = new THREE.MeshStandardMaterial({
    color: 0x476485,
    roughness: 0.78,
    metalness: 0.15,
  });

  const towers: Array<[number, number, number, number, number]> = [
    [-28, -210, 9, 36, 9],
    [-18, -220, 8, 50, 8],
    [-9, -230, 7, 62, 7],
    [0, -238, 8, 70, 8],
    [10, -226, 7.5, 56, 7.5],
    [20, -218, 8, 45, 8],
    [30, -210, 9, 35, 9],
    [-22, -200, 7, 28, 7],
    [14, -205, 6, 38, 6],
  ];

  towers.forEach(([x, z, w, h, d], idx) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      idx % 2 === 0 ? towerMatFar : towerMatNear,
    );
    mesh.position.set(x, h * 0.5 - 2, z);
    mesh.frustumCulled = false;
    group.add(mesh);
  });

  return group;
}

/**
 * Copenhagen Backdrop inspired directly by themes-builtin_assets_copenhagen_config_*.bundle:
 * - Tivoli Ferris Wheel (Tivoli_wheel)
 * - Floating Hot Air Balloons (tivoli_airbaloon_01..05)
 * - Copenhagen Harbor Crane (Copenhagen_crane)
 */
export function createCopenhagenBackdrop(): THREE.Group {
  const group = new THREE.Group();

  // Giant Tivoli Ferris Wheel in the background skyline
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(22, 26, -165);

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const spokeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(20, 0.55, 10, 32), rimMat);
  wheelGroup.add(rim);

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 40, 8), spokeMat);
    spoke.rotation.z = ang;
    wheelGroup.add(spoke);

    const gondolaMat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? 0xef4444 : 0x38bdf8,
      emissive: i % 2 === 0 ? 0xf59e0b : 0x22d3ee,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 1.8), gondolaMat);
    gondola.position.set(Math.cos(ang) * 20, Math.sin(ang) * 20, 0);
    wheelGroup.add(gondola);
  }
  const supportMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
  for (const sx of [-7, 7]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 32, 1.1), supportMat);
    leg.position.set(sx * 0.5, -14, 0);
    leg.rotation.z = sx > 0 ? 0.24 : -0.24;
    wheelGroup.add(leg);
  }
  wheelGroup.name = 'tivoli_wheel';
  group.add(wheelGroup);

  // Tivoli Hot Air Balloons (tivoli_airbaloon_01..05)
  const balloonColors = [0xf43f5e, 0xf59e0b, 0x38bdf8, 0xa855f7, 0x22c55e];
  const balloonCoords: Array<[number, number, number]> = [
    [-26, 28, -140],
    [-12, 34, -175],
    [6, 30, -155],
    [-34, 22, -110],
    [32, 36, -190],
  ];
  balloonCoords.forEach(([bx, by, bz], idx) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(bx, by, bz);
    const env = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 16, 14),
      new THREE.MeshStandardMaterial({
        color: balloonColors[idx % balloonColors.length],
        emissive: balloonColors[idx % balloonColors.length],
        emissiveIntensity: 0.25,
        roughness: 0.45,
      }),
    );
    env.scale.set(1, 1.25, 1);
    bGroup.add(env);
    const basket = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.9, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 }),
    );
    basket.position.y = -4.2;
    bGroup.add(basket);
    group.add(bGroup);
  });

  // Harbor Crane on the left horizon
  const crane = new THREE.Group();
  crane.position.set(-28, 0, -145);
  const craneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 });
  const mast = new THREE.Mesh(new THREE.BoxGeometry(2.0, 26, 2.0), craneMat);
  mast.position.y = 13;
  crane.add(mast);
  const boom = new THREE.Mesh(new THREE.BoxGeometry(18, 1.6, 1.6), craneMat);
  boom.position.set(5, 25, 0);
  boom.rotation.z = 0.14;
  crane.add(boom);
  group.add(crane);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

/**
 * 194m Corridor Tile for Copenhagen Theme (Nyhavn houses, Bike Bridge, Bicycles, Harbor Canal Boats, Lanterns)
 */
export function createCopenhagenCorridorTile(tileLen = 194): THREE.Group {
  const tile = new THREE.Group();
  const houseColors = [0xf59e0b, 0xef4444, 0x3b82f6, 0x10b981, 0xf97316, 0xe11d48];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde68a,
    emissiveIntensity: 0.65,
    roughness: 0.2,
  });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });

  // Side retaining quay walls
  for (const sx of [-4.95, 4.95]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.35, tileLen), wallMat);
    wall.position.set(sx, 0.55, -tileLen * 0.5);
    wall.receiveShadow = true;
    tile.add(wall);
  }

  // Colorful Nyhavn-style waterfront buildings along both sides
  let idx = 0;
  for (let z = -10; z > -tileLen + 10; z -= 14) {
    for (const side of [-1, 1] as const) {
      const col = houseColors[idx % houseColors.length];
      idx++;
      const h = 9 + ((idx * 3) % 7);
      const bx = side * 9.8;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, h, 11.5),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.68 }),
      );
      body.position.set(bx, h * 0.5, z);
      body.receiveShadow = true;
      tile.add(body);

      // Pitched gable roof
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 3.8, 4), roofMat);
      roof.position.set(bx, h + 1.9, z);
      roof.rotation.y = Math.PI / 4;
      tile.add(roof);

      // Glowing shop/apartment windows facing the tracks
      for (let wy = 2.6; wy < h - 1.2; wy += 2.8) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.3, 8.2), windowMat);
        win.position.set(bx - side * 3.62, wy, z);
        tile.add(win);
      }

      // Copenhagen Street Lanterns along the trackside quay
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 3.8, 8),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }),
      );
      post.position.set(side * 4.8, 1.9, z + 4);
      tile.add(post);

      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xfbbf24,
          emissiveIntensity: 2.2,
        }),
      );
      lamp.position.set(side * 4.8, 3.9, z + 4);
      tile.add(lamp);
    }

    // Periodic overhead Copenhagen Bicycle Bridge with colorful bicycles!
    if (z <= -50 && Math.abs(z + 10) % 56 === 0) {
      const bridge = new THREE.Group();
      bridge.position.set(0, 8.4, z);
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(14.5, 0.55, 3.2),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }),
      );
      bridge.add(deck);
      const railMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
      for (const rz of [-1.45, 1.45]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.85, 0.14), railMat);
        rail.position.set(0, 0.7, rz);
        bridge.add(rail);
      }
      // Red & Green Bicycles parked on bridge (Copenhagen_BiCycle_red / Green)
      for (const [bx, bCol] of [
        [-2.4, 0xef4444],
        [2.6, 0x22c55e],
      ] as Array<[number, number]>) {
        const bike = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 0.85, 0.35),
          new THREE.MeshStandardMaterial({ color: bCol, roughness: 0.35 }),
        );
        bike.position.set(bx, 0.72, 0.2);
        bridge.add(bike);
      }
      tile.add(bridge);
    }
  }

  // Signal posts
  for (const sz of [-48, -112, -176]) {
    const leftSig = createRailwaySignalPost();
    leftSig.position.set(-4.55, 0, sz);
    tile.add(leftSig);
  }

  tile.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return tile;
}

export function createNeonNightBackdrop(): THREE.Group {
  const group = new THREE.Group();
  const colors = [0x06b6d4, 0xa855f7, 0xf43f5e, 0x3b82f6];
  for (let i = 0; i < 12; i++) {
    const x = (i - 5.5) * 6.5;
    const h = 28 + ((i * 11) % 38);
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, h, 5.5),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }),
    );
    tower.position.set(x, h * 0.5 - 2, -215 - (i % 3) * 10);
    group.add(tower);

    const neon = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.55, 5.6),
      new THREE.MeshStandardMaterial({
        color: colors[i % colors.length],
        emissive: colors[i % colors.length],
        emissiveIntensity: 2.2,
      }),
    );
    neon.position.set(x, h - 4, tower.position.z);
    group.add(neon);
  }
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createNeonNightCorridorTile(tileLen = 194): THREE.Group {
  const tile = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75 });
  const neonCols = [0x22d3ee, 0xc084fc, 0xf43f5e];

  for (let z = -12; z > -tileLen + 8; z -= 16) {
    const col = neonCols[Math.abs(z / 16) % neonCols.length];
    const glowMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    for (const side of [-1, 1] as const) {
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(6.5, 16, 12), darkMat);
      bldg.position.set(side * 9.5, 8, z);
      tile.add(bldg);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 13, 0.4), glowMat);
      strip.position.set(side * 6.2, 7.5, z);
      tile.add(strip);
    }

    if (Math.abs(z) % 48 === 12) {
      const gantry = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.6, 0.8), glowMat);
      gantry.position.set(0, 6.2, z);
      tile.add(gantry);
    }
  }
  tile.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return tile;
}

export function createRailwaySignalPost(): THREE.Group {
  const group = new THREE.Group();
  const poleCanvas = document.createElement('canvas');
  poleCanvas.width = 32;
  poleCanvas.height = 128;
  const ctx = poleCanvas.getContext('2d')!;
  for (let y = 0; y < 128; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? '#e11d48' : '#f8fafc';
    ctx.fillRect(0, y, 32, 32);
  }
  const poleTex = new THREE.CanvasTexture(poleCanvas);
  poleTex.colorSpace = THREE.SRGBColorSpace;
  poleTex.wrapS = THREE.RepeatWrapping;
  poleTex.wrapT = THREE.RepeatWrapping;
  poleTex.repeat.set(1, 2);
  poleTex.anisotropy = 16;

  const poleMat = new THREE.MeshStandardMaterial({
    map: poleTex,
    roughness: 0.4,
    metalness: 0.25,
  });
  const darkHousingMat = new THREE.MeshStandardMaterial({
    color: 0x181c24,
    roughness: 0.55,
    metalness: 0.5,
  });
  const redLampMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xff2d20,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });
  const greenLampMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.28, 12), darkHousingMat);
  base.position.y = 0.14;
  group.add(base);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 3.6, 12), poleMat);
  mast.position.y = 1.94;
  mast.castShadow = true;
  group.add(mast);

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.82, 0.26), darkHousingMat);
  box.position.y = 3.62;
  box.castShadow = true;
  group.add(box);

  const redLens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12), redLampMat);
  redLens.rotation.x = Math.PI / 2;
  redLens.position.set(0, 3.8, 0.13);
  group.add(redLens);

  const greenLens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12), greenLampMat);
  greenLens.rotation.x = Math.PI / 2;
  greenLens.position.set(0, 3.44, 0.13);
  group.add(greenLens);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function attachTrainHeadlights(trainGroup: THREE.Object3D, frontZ: number): void {
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde047,
    emissiveIntensity: 2.5,
    roughness: 0.1,
  });
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const positions: Array<[number, number]> = [
    [-0.56, 0.88],
    [0.56, 0.88],
  ];

  for (const [lx, ly] of positions) {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 14), lampMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(lx, ly, frontZ);
    trainGroup.add(lens);

    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.58, 4.5, 14, 1, true), coneMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(lx, ly - 0.14, frontZ + 2.25);
    trainGroup.add(beam);
  }
}

export function attachGraffitiDecal(trainGroup: THREE.Object3D): void {
  const mat = new THREE.MeshBasicMaterial({
    map: getGraffitiPanelTexture(),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const decalRight = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.55), mat);
  decalRight.rotation.y = Math.PI / 2;
  decalRight.position.set(1.04, 1.35, 0);
  trainGroup.add(decalRight);

  const decalLeft = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.55), mat);
  decalLeft.rotation.y = -Math.PI / 2;
  decalLeft.position.set(-1.04, 1.35, 0);
  trainGroup.add(decalLeft);
}

export function createContactShadowDisc(radiusX: number, radiusZ: number): THREE.Mesh {
  const geo = new THREE.CircleGeometry(1, 24);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(geo, mat);
  disc.scale.set(radiusX, 1, radiusZ);
  disc.position.y = 0.015;
  disc.frustumCulled = false;
  return disc;
}

export interface RunnerRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  auraGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  applyTheme: (skinId: string) => void;
}

export function createRunnerRig(skinId: string): RunnerRig {
  const theme = getSkinVisualTheme(skinId);
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const suitMat = new THREE.MeshStandardMaterial({
    color: theme.suitPrimary,
    roughness: 0.56,
    metalness: 0.18,
    roughnessMap: getCarbonRoughnessTexture(),
    envMapIntensity: 1.05,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: theme.suitSecondary,
    roughness: 0.44,
    metalness: 0.32,
    envMapIntensity: 1.1,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: theme.armorMetal,
    roughness: 0.22,
    metalness: 0.85,
    envMapIntensity: 1.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: theme.accentGlow,
    emissive: theme.accentGlow,
    emissiveIntensity: 1.9,
    roughness: 0.18,
    metalness: 0.35,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: theme.visorColor,
    emissive: theme.visorColor,
    emissiveIntensity: 1.65,
    roughness: 0.06,
    metalness: 0.8,
    envMapIntensity: 1.4,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.34,
    metalness: 0.36,
  });
  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: theme.accentGlow,
    emissiveIntensity: 0.72,
    roughness: 0.18,
  });

  // Glowing aura ring + rising energy fins for premium & event skins
  const auraGroup = new THREE.Group();
  const auraRingMat = new THREE.MeshBasicMaterial({
    color: theme.accentGlow,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const auraRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.032, 8, 28), auraRingMat);
  auraRing.rotation.x = Math.PI / 2;
  auraRing.position.y = 0.06;
  auraGroup.add(auraRing);
  const auraInnerRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.64, 24), auraRingMat);
  auraInnerRing.rotation.x = -Math.PI / 2;
  auraInnerRing.position.y = 0.04;
  auraGroup.add(auraInnerRing);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const wisp = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), auraRingMat);
    wisp.position.set(Math.cos(a) * 0.56, 0.55 + (i % 2) * 0.35, Math.sin(a) * 0.56);
    auraGroup.add(wisp);
  }
  auraGroup.visible = (theme.hatStyle ?? 'cap') !== 'cap';
  root.add(auraGroup);

  const torso = new THREE.Group();
  torso.position.y = 0.92;
  bodyPivot.add(torso);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.14, 12), secondaryMat);
  waist.position.y = 0.04;
  waist.castShadow = true;
  torso.add(waist);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.54, 0.3), suitMat);
  chest.position.y = 0.31;
  chest.castShadow = true;
  torso.add(chest);

  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.54, 0.315), accentMat);
  zipper.position.set(0, 0.31, 0.01);
  torso.add(zipper);

  const chestArmor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.26, 0.34), armorMat);
  chestArmor.position.y = 0.4;
  chestArmor.castShadow = true;
  torso.add(chestArmor);

  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), accentMat);
  chestCore.position.set(0, 0.41, -0.175);
  chestCore.scale.set(1, 1, 0.45);
  torso.add(chestCore);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.16), secondaryMat);
  pack.position.set(0, 0.34, 0.21);
  pack.castShadow = true;
  torso.add(pack);

  const packGlow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.04), accentMat);
  packGlow.position.set(0, 0.44, 0.295);
  torso.add(packGlow);

  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.04), secondaryMat);
  strapL.position.set(-0.16, 0.33, 0.12);
  strapL.rotation.x = -0.2;
  torso.add(strapL);

  const strapR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.04), secondaryMat);
  strapR.position.set(0.16, 0.33, 0.12);
  strapR.rotation.x = -0.2;
  torso.add(strapR);

  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  torso.add(head);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 12), secondaryMat);
  collar.position.y = 0.01;
  head.add(collar);

  const hoodBack = new THREE.Mesh(new THREE.SphereGeometry(0.205, 16, 12), suitMat);
  hoodBack.position.set(0, 0.13, 0.05);
  head.add(hoodBack);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 16), armorMat);
  helmet.position.y = 0.15;
  helmet.scale.set(0.96, 1.04, 1.04);
  helmet.castShadow = true;
  head.add(helmet);

  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.2), secondaryMat);
  capBrim.position.set(0, 0.23, -0.14);
  head.add(capBrim);

  const visorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.16), secondaryMat);
  visorFrame.position.set(0, 0.15, -0.1);
  head.add(visorFrame);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.085, 0.175), visorMat);
  visor.position.set(0, 0.15, -0.11);
  head.add(visor);

  // Roblox/Fortnite style procedural premium accessories container
  const hatAccessory = new THREE.Group();
  head.add(hatAccessory);

  const torsoAccessory = new THREE.Group();
  torso.add(torsoAccessory);

  const rebuildSkinAccessories = (nextSkinId: string) => {
    hatAccessory.clear();
    torsoAccessory.clear();
    const t = getSkinVisualTheme(nextSkinId);
    const style = t.hatStyle ?? 'cap';
    capBrim.visible = style === 'cap';

    if (style === 'santa') {
      const hatCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.36, 14),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 }),
      );
      hatCone.position.set(0, 0.39, 0.04);
      hatCone.rotation.x = 0.28;
      hatAccessory.add(hatCone);
      const pom = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }),
      );
      pom.position.set(0, 0.54, 0.14);
      hatAccessory.add(pom);
      const furTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.2, 0.045, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 }),
      );
      furTrim.rotation.x = Math.PI / 2;
      furTrim.position.set(0, 0.26, 0);
      hatAccessory.add(furTrim);
      const holoBand = new THREE.Mesh(
        new THREE.BoxGeometry(0.64, 0.11, 0.38),
        new THREE.MeshStandardMaterial({
          color: 0x22d3ee,
          emissive: 0x22d3ee,
          emissiveIntensity: 1.6,
        }),
      );
      holoBand.position.set(0, 0.48, 0);
      torsoAccessory.add(holoBand);
    } else if (style === 'ninja') {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.07, 0.38),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 1.4,
        }),
      );
      band.position.set(0, 0.23, 0);
      hatAccessory.add(band);
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.76, 0.05),
        new THREE.MeshStandardMaterial({
          color: 0x7dd3fc,
          emissive: 0x38bdf8,
          emissiveIntensity: 1.5,
          metalness: 0.85,
          roughness: 0.12,
        }),
      );
      blade.position.set(0.14, 0.36, 0.3);
      blade.rotation.z = -0.45;
      torsoAccessory.add(blade);
    } else if (style === 'yeti') {
      for (const sx of [-0.15, 0.15]) {
        const horn = new THREE.Mesh(
          new THREE.ConeGeometry(0.055, 0.24, 10),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.65, roughness: 0.22 }),
        );
        horn.position.set(sx, 0.35, 0);
        horn.rotation.z = sx > 0 ? -0.35 : 0.35;
        hatAccessory.add(horn);
      }
      const chain = new THREE.Mesh(
        new THREE.TorusGeometry(0.19, 0.032, 8, 18),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.85,
          metalness: 0.88,
          roughness: 0.14,
        }),
      );
      chain.rotation.x = Math.PI / 2 + 0.35;
      chain.position.set(0, 0.48, -0.06);
      torsoAccessory.add(chain);
    } else if (style === 'hoodie') {
      const ears = new THREE.Mesh(
        new THREE.TorusGeometry(0.22, 0.034, 8, 20, Math.PI),
        new THREE.MeshStandardMaterial({
          color: 0xf43f5e,
          emissive: 0xec4899,
          emissiveIntensity: 1.7,
        }),
      );
      ears.position.set(0, 0.21, 0);
      hatAccessory.add(ears);
    } else if (style === 'knight' || style === 'crown') {
      const crestColor = style === 'crown' ? 0xfacc15 : 0xa855f7;
      const crest = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.12, 0),
        new THREE.MeshStandardMaterial({
          color: crestColor,
          emissive: crestColor,
          emissiveIntensity: 1.65,
          metalness: 0.78,
          roughness: 0.14,
        }),
      );
      crest.position.set(0, 0.38, 0);
      hatAccessory.add(crest);
      for (const sx of [-0.36, 0.36]) {
        const pauldron = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 0.16, 0.28),
          new THREE.MeshStandardMaterial({
            color: crestColor,
            emissive: style === 'crown' ? 0x38bdf8 : 0x7e22ce,
            emissiveIntensity: 0.95,
            metalness: 0.8,
            roughness: 0.18,
          }),
        );
        pauldron.position.set(sx, 0.54, 0);
        pauldron.rotation.z = sx > 0 ? -0.25 : 0.25;
        torsoAccessory.add(pauldron);
      }
      if (style === 'crown') {
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.54, 0.03, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 }),
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.set(0, -0.82, 0);
        torsoAccessory.add(halo);
      }
    }
  };
  rebuildSkinAccessories(skinId);

  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.34, 0.5, 0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), armorMat);
    shoulder.castShadow = true;
    armPivot.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.074, 0.26, 6, 10), suitMat);
    upper.position.y = -0.17;
    upper.castShadow = true;
    armPivot.add(upper);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.076, 10, 8), armorMat);
    elbow.position.y = -0.3;
    armPivot.add(elbow);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.078, 0.08, 12), accentMat);
    cuff.position.y = -0.35;
    armPivot.add(cuff);

    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.13, 0.13), secondaryMat);
    glove.position.y = -0.43;
    glove.castShadow = true;
    armPivot.add(glove);

    return armPivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  torso.add(leftArm, rightArm);

  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.145, 0.9, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.34, 6, 10), suitMat);
    thigh.position.y = -0.23;
    thigh.castShadow = true;
    legPivot.add(thigh);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 8), armorMat);
    kneePad.position.set(0, -0.42, -0.02);
    legPivot.add(kneePad);

    const shinPad = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.3, 0.19), armorMat);
    shinPad.position.set(0, -0.58, -0.02);
    shinPad.castShadow = true;
    legPivot.add(shinPad);

    const ankleTrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.21), accentMat);
    ankleTrim.position.set(0, -0.74, -0.02);
    legPivot.add(ankleTrim);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.14, 0.31), shoeMat);
    boot.position.set(0, -0.82, -0.045);
    boot.castShadow = true;
    legPivot.add(boot);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.045, 0.325), shoeSoleMat);
    sole.position.set(0, -0.895, -0.045);
    legPivot.add(sole);

    return legPivot;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  const contactShadow = createContactShadowDisc(0.58, 0.58);
  root.add(contactShadow);

  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    auraGroup,
    contactShadow,
    applyTheme(nextSkinId: string) {
      const next = getSkinVisualTheme(nextSkinId);
      suitMat.color.setHex(next.suitPrimary);
      secondaryMat.color.setHex(next.suitSecondary);
      armorMat.color.setHex(next.armorMetal);
      accentMat.color.setHex(next.accentGlow);
      accentMat.emissive.setHex(next.accentGlow);
      shoeSoleMat.emissive.setHex(next.accentGlow);
      visorMat.color.setHex(next.visorColor);
      visorMat.emissive.setHex(next.visorColor);
      auraRingMat.color.setHex(next.accentGlow);
      auraGroup.visible = (next.hatStyle ?? 'cap') !== 'cap';
      rebuildSkinAccessories(nextSkinId);
    },
  };
}

export function createSprayCanMesh(): THREE.Group {
  const group = new THREE.Group();
  const canMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    roughness: 0.25,
    metalness: 0.72,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
  });
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf43f5e,
    emissiveIntensity: 0.8,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 12), canMat);
  group.add(body);
  const shoulder = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.06, 12), capMat);
  shoulder.position.y = 0.15;
  group.add(shoulder);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 8), nozzleMat);
  nozzle.position.y = 0.19;
  group.add(nozzle);

  return group;
}

export function createJetpackAttachment(): THREE.Group {
  const group = new THREE.Group();
  const tankMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.25,
    metalness: 0.75,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.65,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.9,
  });

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.16), frameMat);
  bridge.position.set(0, 1.05, 0.24);
  group.add(bridge);

  for (const sx of [-0.14, 0.14]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.52, 12), tankMat);
    tank.position.set(sx, 1.06, 0.31);
    group.add(tank);

    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.14, 10), frameMat);
    nozzle.position.set(sx, 0.75, 0.31);
    group.add(nozzle);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.45, 10), flameMat);
    flame.rotation.x = Math.PI;
    flame.position.set(sx, 0.48, 0.31);
    group.add(flame);
  }
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createPowerUpMesh(kind: PickupKind): THREE.Group {
  const group = new THREE.Group();
  const isShortJetpack = kind === 'jetpack-short';
  const isLongJetpack = kind === 'jetpack-long';
  const isMystery = kind === 'mystery-box';
  const haloColor = isMystery
    ? 0x22d3ee
    : isLongJetpack
      ? 0xfacc15
      : isShortJetpack
        ? 0xf97316
        : kind === 'magnet'
          ? 0xef4444
          : kind === 'sneakers'
            ? 0x22c55e
            : 0x38bdf8;

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(isLongJetpack || isMystery ? 0.64 : 0.56, 0.045, 10, 24),
    new THREE.MeshBasicMaterial({ color: haloColor, transparent: true, opacity: 0.85 }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.45;
  group.add(halo);

  if (isMystery) {
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.45,
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
      roughness: 0.15,
      metalness: 0.6,
    });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.66, 0.66), boxMat);
    group.add(crate);
    const ribA = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.7), ribbonMat);
    const ribB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.7, 0.7), ribbonMat);
    const ribC = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.14), ribbonMat);
    group.add(ribA, ribB, ribC);
    const bow = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), ribbonMat);
    bow.position.y = 0.44;
    group.add(bow);
  } else if (isShortJetpack || isLongJetpack) {
    const tankMat = new THREE.MeshStandardMaterial({
      color: isLongJetpack ? 0xfacc15 : 0xf97316,
      emissive: isLongJetpack ? 0xeab308 : 0xea580c,
      emissiveIntensity: isLongJetpack ? 0.65 : 0.5,
      roughness: 0.22,
      metalness: 0.65,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: isLongJetpack ? 0x22d3ee : 0xf8fafc,
      emissive: isLongJetpack ? 0x06b6d4 : 0x000000,
      emissiveIntensity: isLongJetpack ? 0.5 : 0,
      roughness: 0.3,
      metalness: 0.5,
    });
    const tankHeight = isLongJetpack ? 0.72 : 0.5;
    const tankRadius = isLongJetpack ? 0.125 : 0.1;
    for (const sx of [-0.15, 0.15]) {
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(tankRadius, tankRadius, tankHeight, 12),
        tankMat,
      );
      tank.position.set(sx, 0.08, 0);
      group.add(tank);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(tankRadius, 10, 8), trimMat);
      cap.position.set(sx, 0.08 + tankHeight * 0.5, 0);
      group.add(cap);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.18), trimMat);
    bar.position.y = 0.08;
    group.add(bar);
    if (isLongJetpack) {
      const xlRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.46, 0.035, 8, 22),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9 }),
      );
      xlRing.rotation.x = Math.PI / 2;
      xlRing.position.y = -0.25;
      group.add(xlRing);
    }
  } else if (kind === 'magnet') {
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.4,
    });
    const tipMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.2,
      metalness: 0.8,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.095, 12, 20, Math.PI), redMat);
    arch.rotation.z = Math.PI;
    arch.position.y = 0.05;
    group.add(arch);
    for (const sx of [-0.28, 0.28]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.26, 10), tipMat);
      arm.position.set(sx, 0.18, 0);
      group.add(arm);
    }
  } else if (kind === 'sneakers') {
    const shoeMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x86efac,
      emissiveIntensity: 0.6,
    });
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.62), soleMat);
    sole.position.y = -0.05;
    group.add(sole);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.44), shoeMat);
    upper.position.set(0, 0.12, 0.06);
    group.add(upper);
    for (const sx of [-0.22, 0.22]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.28), soleMat);
      wing.position.set(sx, 0.2, 0.12);
      wing.rotation.z = sx > 0 ? 0.35 : -0.35;
      group.add(wing);
    }
  } else if (kind === 'key') {
    const keyMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.15,
      roughness: 0.14,
      metalness: 0.78,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.2,
      roughness: 0.1,
    });
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 10, 20), keyMat);
    bow.position.y = 0.26;
    group.add(bow);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.48, 10), keyMat);
    shaft.position.y = -0.06;
    group.add(shaft);
    for (const ty of [-0.14, -0.26]) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.06), gemMat);
      tooth.position.set(0.1, ty, 0);
      group.add(tooth);
    }
  } else {
    const starMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      roughness: 0.15,
      metalness: 0.65,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), starMat);
    core.scale.set(1.15, 1.15, 0.55);
    group.add(core);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.04, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.8 }),
    );
    group.add(ring);
  }

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createHoverboardMesh(boardId = 'standard-board'): THREE.Group {
  const group = new THREE.Group();
  const isSled = boardId === 'sled-board';
  const isCandy = boardId === 'candy-cane-board';
  const isIce = boardId === 'ice-crystal-board';
  const isFirework = boardId === 'feuerwerk-board';

  const deckColor = isFirework
    ? 0x1e1b4b
    : isSled
      ? 0xdc2626
      : isCandy
        ? 0xf8fafc
        : isIce
          ? 0x7dd3fc
          : 0x0f172a;
  const railColor = isFirework
    ? 0xfacc15
    : isSled
      ? 0xfacc15
      : isCandy
        ? 0xef4444
        : isIce
          ? 0xe0f2fe
          : 0x38bdf8;
  const glowColor = isFirework
    ? 0xf43f5e
    : isSled
      ? 0xfbbf24
      : isCandy
        ? 0xf43f5e
        : isIce
          ? 0x22d3ee
          : 0x0ea5e9;

  const boardMat = new THREE.MeshStandardMaterial({
    color: deckColor,
    roughness: isIce ? 0.1 : 0.2,
    metalness: isIce ? 0.58 : 0.78,
    envMapIntensity: 1.35,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: railColor,
    emissive: glowColor,
    emissiveIntensity: 2.8,
    roughness: 0.1,
  });

  // Positioned cleanly below the runner's feet (runner lifts +0.16 on bodyPivot while hovering)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 1.95), boardMat);
  deck.position.y = 0.08;
  deck.castShadow = true;
  group.add(deck);

  for (const sx of [-0.36, 0.36]) {
    const sideRail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.88, 8), glowMat);
    sideRail.rotation.x = Math.PI / 2;
    sideRail.position.set(sx, 0.08, 0);
    group.add(sideRail);
  }

  const noseTip = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.36), glowMat);
  noseTip.position.set(0, 0.15, -1.04);
  noseTip.rotation.x = 0.35;
  group.add(noseTip);

  const tailTip = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.32), glowMat);
  tailTip.position.set(0, 0.13, 1.02);
  tailTip.rotation.x = -0.28;
  group.add(tailTip);

  const neonStripe = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.045, 1.72), glowMat);
  neonStripe.position.set(0, 0.05, 0);
  group.add(neonStripe);

  // Dual rear thruster pods
  for (const tx of [-0.2, 0.2]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.22, 10), boardMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(tx, 0.07, 1.08);
    group.add(pod);
  }

  // Glowing 3D energy trail behind the hoverboard
  const trailGroup = new THREE.Group();
  trailGroup.name = 'board_trail';
  trailGroup.position.set(0, 0.08, 1.15);
  const trailMat = new THREE.MeshBasicMaterial({
    color: glowColor,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreRibbon = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.2, 10, 1, true), trailMat);
  coreRibbon.rotation.x = -Math.PI / 2;
  coreRibbon.position.z = 1.1;
  coreRibbon.scale.set(1.3, 1, 0.35);
  trailGroup.add(coreRibbon);
  for (const rx of [-0.22, 0.22]) {
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.01, 1.85, 8), trailMat);
    jet.rotation.x = Math.PI / 2;
    jet.position.set(rx, 0, 0.92);
    trailGroup.add(jet);
  }
  group.add(trailGroup);

  if (isSled) {
    for (const rx of [-0.32, 0.32]) {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 2.05), glowMat);
      runner.position.set(rx, -0.02, 0);
      group.add(runner);
    }
  } else if (isCandy) {
    for (let z = -0.7; z <= 0.7; z += 0.35) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.11, 0.12), glowMat);
      stripe.position.set(0, 0.085, z);
      group.add(stripe);
    }
  } else if (isFirework) {
    for (const [sx, sz] of [
      [-0.26, -0.72],
      [0.26, -0.72],
      [-0.26, 0.72],
      [0.26, 0.72],
    ]) {
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), glowMat);
      spark.position.set(sx, 0.16, sz);
      group.add(spark);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 1.5), glowMat);
    stripe.position.set(0, 0.085, 0);
    group.add(stripe);
  } else if (isIce) {
    for (const [cx, cz] of [
      [-0.3, -0.55],
      [0.3, -0.55],
      [0, 0.72],
    ]) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), glowMat);
      shard.position.set(cx, 0.16, cz);
      group.add(shard);
    }
  }

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createIceRailMesh(): THREE.Group {
  const group = new THREE.Group();
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.25,
    roughness: 0.06,
    metalness: 0.42,
    transparent: true,
    opacity: 0.9,
    envMapIntensity: 1.4,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.0,
    roughness: 0.08,
    metalness: 0.5,
  });

  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 7.4), iceMat);
  slab.position.y = 0.08;
  slab.receiveShadow = true;
  group.add(slab);

  for (const sx of [-0.74, 0.74]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.19, 7.4), rimMat);
    rail.position.set(sx, 0.11, 0);
    rail.castShadow = true;
    group.add(rail);
    for (let z = -3.0; z <= 3.0; z += 1.5) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), rimMat);
      crystal.position.set(sx * 1.06, 0.22, z);
      crystal.scale.set(0.8, 1.5, 0.8);
      crystal.rotation.z = sx > 0 ? -0.3 : 0.3;
      group.add(crystal);
    }
  }
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createShockwaveRingMesh(): THREE.Group {
  const group = new THREE.Group();
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.085, 10, 32), outerMat);
  torus.rotation.x = Math.PI / 2;
  group.add(torus);

  const discMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.94, 32), discMat);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);

  const domeHalo = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.045, 8, 28), outerMat);
  domeHalo.rotation.x = Math.PI / 2;
  domeHalo.position.y = 0.26;
  group.add(domeHalo);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createIceCrownMesh(): THREE.Group {
  const group = new THREE.Group();
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.35,
    roughness: 0.08,
    metalness: 0.78,
    envMapIntensity: 1.5,
  });
  const base = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 8, 18), crownMat);
  base.rotation.x = Math.PI / 2;
  group.add(base);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.24, 5), crownMat);
    spike.position.set(Math.cos(a) * 0.2, 0.14, Math.sin(a) * 0.2);
    spike.rotation.z = -Math.cos(a) * 0.18;
    spike.rotation.x = Math.sin(a) * 0.18;
    group.add(spike);
  }
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x7dd3fc,
      emissiveIntensity: 2.8,
      roughness: 0.05,
    }),
  );
  gem.position.y = 0.28;
  group.add(gem);
  group.position.set(0, 2.08, 0);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createEmoteSprite(emote: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(8, 16, 28, 0.88)';
  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.font = '64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emote, 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.95, 0.95, 1);
  sprite.position.set(0, 2.95, 0);
  return sprite;
}

export function createWinnerPodiumGroup(
  entries: Array<{ rank: 1 | 2 | 3; name: string; skinId: string }>,
): THREE.Group {
  const group = new THREE.Group();
  const specs: Record<1 | 2 | 3, { x: number; h: number; color: number }> = {
    1: { x: 0, h: 1.55, color: 0xfacc15 },
    2: { x: -2.1, h: 1.1, color: 0xcbd5e1 },
    3: { x: 2.1, h: 0.8, color: 0xd97706 },
  };
  for (const entry of entries) {
    const sp = specs[entry.rank];
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(1.65, sp.h, 1.65),
      new THREE.MeshStandardMaterial({
        color: sp.color,
        emissive: sp.color,
        emissiveIntensity: 0.25,
        roughness: 0.25,
        metalness: 0.65,
      }),
    );
    block.position.set(sp.x, sp.h * 0.5, 0);
    group.add(block);

    const rig = createRunnerRig(entry.skinId);
    rig.root.scale.setScalar(0.95);
    rig.root.position.set(sp.x, sp.h, 0);
    rig.root.rotation.y = Math.PI;
    const label = createFriendNameSprite(`#${entry.rank} ${entry.name}`);
    rig.root.add(label);
    if (entry.rank === 1) {
      rig.root.add(createIceCrownMesh());
    }
    group.add(rig.root);
  }
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createSubwayTrainGroup(
  variantSeed = 0,
  maxAnisotropy = 8,
  isWinter = false,
): THREE.Group {
  const group = new THREE.Group();
  const isAccentGold = variantSeed % 2 === 1;
  const stripeHex = isWinter ? 0xdc2626 : isAccentGold ? 0xf59e0b : 0xf8fafc;

  const trainSideTex = getTrainSideTexture(maxAnisotropy);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: isWinter ? 0xe0f2fe : 0xffffff,
    map: trainSideTex,
    roughness: 0.24,
    metalness: 0.62,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.35,
  });
  const noseMat = new THREE.MeshPhysicalMaterial({
    color: isWinter ? 0x0284c7 : isAccentGold ? 0x1e293b : 0x0f172a,
    roughness: 0.2,
    metalness: 0.68,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.4,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: isWinter ? 0xf8fafc : 0x334155,
    roughness: isWinter ? 0.68 : 0.42,
    metalness: isWinter ? 0.1 : 0.58,
    envMapIntensity: 1.15,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1322,
    roughness: 0.06,
    metalness: 0.88,
    emissive: isWinter ? 0xfbbf24 : 0x38bdf8,
    emissiveIntensity: isWinter ? 0.78 : 0.42,
    envMapIntensity: 1.5,
  });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: isWinter ? 0xf59e0b : 0x38bdf8,
    emissiveIntensity: isWinter ? 0.85 : 0.5,
    roughness: 0.12,
    metalness: 0.35,
  });
  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: stripeHex,
    roughness: 0.22,
    metalness: 0.48,
    clearcoat: 0.6,
  });
  const ledStripMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: isWinter ? 0xfef08a : 0xe0f2fe,
    emissiveIntensity: 3.2,
    roughness: 0.08,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xef4444,
    emissiveIntensity: 2.2,
    roughness: 0.12,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.48,
    metalness: 0.78,
  });

  // Total height calibrated cleanly to TRAIN_TOP_Y = 2.90m, depth = 6.2m
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.02, 2.34, 5.55), bodyMat);
  body.position.set(0, 1.52, -0.15);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Rounded aerodynamic curved roof dome along the entire car
  const roofDome = new THREE.Mesh(
    new THREE.CylinderGeometry(0.98, 0.98, 5.55, 16, 1, false, -Math.PI * 0.5, Math.PI),
    roofMat,
  );
  roofDome.rotation.set(-Math.PI / 2, 0, 0);
  roofDome.scale.set(1.02, 1, 0.24);
  roofDome.position.set(0, 2.66, -0.15);
  roofDome.castShadow = true;
  roofDome.receiveShadow = true;
  group.add(roofDome);

  // Rounded aerodynamic nose fairing (front z = +2.62..+3.12)
  const noseCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.96, 1.02, 2.15, 18, 1, false, -Math.PI * 0.5, Math.PI),
    noseMat,
  );
  noseCap.position.set(0, 1.48, 2.6);
  noseCap.scale.set(1.0, 1.0, 0.52);
  noseCap.castShadow = true;
  noseCap.receiveShadow = true;
  group.add(noseCap);

  // Curved aerodynamic brow cap above windshield
  const noseDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.98, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    roofMat,
  );
  noseDome.position.set(0, 2.52, 2.6);
  noseDome.scale.set(0.98, 0.38, 0.5);
  noseDome.castShadow = true;
  group.add(noseDome);

  // Front cowling / aerodynamic bumper
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.34, 0.54), darkMetalMat);
  bumper.position.set(0, 0.3, 2.84);
  bumper.castShadow = true;
  group.add(bumper);

  // Illuminated passenger side windows along left & right walls
  for (const wz of [-2.05, -0.75, 0.55, 1.85]) {
    for (const sx of [-1.02, 1.02]) {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.68, 0.96), warmWinMat);
      pane.position.set(sx, 1.82, wz);
      group.add(pane);
    }
  }

  // Curved panoramic windshield & metallic frame
  const windshield = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.82, 16, 1, true, -0.72, 1.44), glassMat);
  windshield.position.set(0, 1.98, 2.62);
  windshield.scale.set(0.98, 1, 0.52);
  group.add(windshield);

  // Glowing twin LED headlights + halo bezels on front nose + red tail beacons on rear
  for (const lx of [-0.56, 0.56]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 14), darkMetalMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(lx, 0.92, 3.04);
    group.add(bezel);

    const headlight = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.08, 14), ledStripMat);
    headlight.rotation.x = Math.PI / 2;
    headlight.position.set(lx, 0.92, 3.06);
    group.add(headlight);

    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.06), tailMat);
    tailLight.position.set(lx, 0.92, -2.93);
    group.add(tailLight);
  }

  // Destination LED header sign on top front brow
  const destSign = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.08), ledStripMat);
  destSign.position.set(0, 2.48, 2.94);
  group.add(destSign);

  if (isWinter) {
    // Festive glowing fairy lights with soft additive halos along train roof eaves
    const bulbCols = [0xfacc15, 0x22d3ee, 0xef4444, 0x4ade80];
    for (let z = -2.4; z <= 2.4; z += 1.2) {
      const col = bulbCols[Math.abs(Math.round(z)) % bulbCols.length];
      const bulbMat = new THREE.MeshBasicMaterial({ color: col });
      const haloMat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      for (const bx of [-0.98, 0.98]) {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), bulbMat);
        bulb.position.set(bx, 2.66, z);
        group.add(bulb);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), haloMat);
        halo.position.set(bx, 2.66, z);
        group.add(halo);
      }
    }
  } else {
    // Detailed roof HVAC units & pantograph insulator frame (stays within TRAIN_TOP_Y = 2.90)
    for (const rz of [-1.45, 1.15]) {
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.1, 1.15), roofMat);
      hvac.position.set(0, 2.85, rz);
      hvac.castShadow = true;
      group.add(hvac);
      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.02, 0.92), darkMetalMat);
      grille.position.set(0, 2.9, rz);
      group.add(grille);
    }
    const pantoBar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.14), darkMetalMat);
    pantoBar.position.set(0, 2.88, -0.15);
    group.add(pantoBar);
  }

  // Underbody skirt & metallic wheel bogies
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.38, 5.75), darkMetalMat);
  skirt.position.set(0, 0.21, -0.05);
  group.add(skirt);
  for (const wz of [-2.0, -1.2, 1.1, 1.9]) {
    for (const wx of [-0.88, 0.88]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12), darkMetalMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.22, wz);
      group.add(wheel);
    }
  }

  const livery = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.22, 5.6), stripeMat);
  livery.position.set(0, 1.02, -0.15);
  group.add(livery);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createRampMesh(maxAnisotropy = 8): THREE.Group {
  const group = new THREE.Group();
  const rampMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.58,
    envMapIntensity: 1.2,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.2,
    metalness: 0.85,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getHazardStripeTexture(maxAnisotropy),
    roughness: 0.35,
  });
  const guideGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  // Flush sloped wedge rising from y=0 at z=+2.1 to y=2.90 at z=-2.1 (length ~4.2m)
  const shape = new THREE.Shape();
  shape.moveTo(-2.1, 0);
  shape.lineTo(2.1, 2.9);
  shape.lineTo(2.1, 0);
  shape.closePath();

  const wedgeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.96,
    bevelEnabled: false,
  });
  wedgeGeo.center();
  // Rotate so X-axis of shape becomes -Z (rising from +Z to -Z)
  const wedge = new THREE.Mesh(wedgeGeo, rampMat);
  wedge.rotation.y = Math.PI / 2;
  wedge.position.set(0, 1.45, 0);
  wedge.castShadow = true;
  wedge.receiveShadow = true;
  group.add(wedge);

  // Hazard deck strip along the diagonal slope
  const slopeLen = Math.hypot(4.2, 2.9);
  const slopeAngle = Math.atan2(2.9, 4.2);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.12, slopeLen), hazardMat);
  deck.rotation.x = slopeAngle;
  deck.position.set(0, 1.46, 0);
  deck.receiveShadow = true;
  group.add(deck);

  for (const sx of [-1.01, 1.01]) {
    const sideEdge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, slopeLen), railMat);
    sideEdge.rotation.x = slopeAngle;
    sideEdge.position.set(sx, 1.48, 0);
    sideEdge.castShadow = true;
    group.add(sideEdge);

    const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, slopeLen * 0.92), guideGlowMat);
    glowStrip.rotation.x = slopeAngle;
    glowStrip.position.set(sx * 0.92, 1.54, 0);
    group.add(glowStrip);
  }

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createLaunchBarrierGroup(maxAnisotropy = 8): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.44,
    metalness: 0.62,
  });
  const springGlowMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.9,
    roughness: 0.18,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getHazardStripeTexture(maxAnisotropy),
    roughness: 0.35,
  });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.24, 1.35), baseMat);
  pad.position.set(0, 0.12, 0);
  pad.castShadow = true;
  pad.receiveShadow = true;
  group.add(pad);

  const springBoard = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.14, 1.25), hazardMat);
  springBoard.position.set(0, 0.54, 0);
  springBoard.rotation.x = 0.42;
  springBoard.castShadow = true;
  group.add(springBoard);

  for (const sx of [-0.65, 0, 0.65]) {
    const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.32, 4), springGlowMat);
    chevron.position.set(sx, 0.92, -0.1);
    chevron.rotation.x = -0.35;
    group.add(chevron);
  }

  group.add(createContactShadowDisc(1.15, 0.72));
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createLowBarrierGroup(maxAnisotropy = 8, isWinter = false): THREE.Group {
  const group = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: isWinter ? 0x991b1b : 0x1f2735,
    roughness: 0.42,
    metalness: 0.65,
    envMapIntensity: 1.15,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: isWinter ? 0xf8fafc : 0xffffff,
    ...(isWinter ? {} : { map: getHazardStripeTexture(maxAnisotropy) }),
    roughness: 0.34,
    metalness: 0.26,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: isWinter ? 0x22d3ee : 0xfbbf24,
    emissive: isWinter ? 0x0ea5e9 : 0xf59e0b,
    emissiveIntensity: 2.2,
    roughness: 0.14,
  });

  for (const sx of [-0.94, 0.94]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.82), frameMat);
    foot.position.set(sx, 0.06, 0);
    foot.castShadow = true;
    foot.receiveShadow = true;
    group.add(foot);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.96, 0.16), frameMat);
    post.position.set(sx, 0.52, 0);
    post.castShadow = true;
    group.add(post);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.2), frameMat);
    cap.position.set(sx, 0.98, 0);
    group.add(cap);

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.12, 12), beaconMat);
    beacon.position.set(sx, 1.07, 0);
    group.add(beacon);
  }

  const topBoard = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.42, 0.18), hazardMat);
  topBoard.position.set(0, 0.82, 0);
  topBoard.castShadow = true;
  topBoard.receiveShadow = true;
  group.add(topBoard);

  if (isWinter) {
    const candyRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
    for (let sx = -0.8; sx <= 0.8; sx += 0.4) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.43, 0.2), candyRedMat);
      stripe.position.set(sx, 0.82, 0);
      group.add(stripe);
    }
  }

  const lowerBrace = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.12, 0.12), frameMat);
  lowerBrace.position.set(0, 0.34, 0);
  lowerBrace.castShadow = true;
  group.add(lowerBrace);

  group.add(createContactShadowDisc(1.1, 0.45));
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createHighBarrierGroup(maxAnisotropy = 8, isWinter = false): THREE.Group {
  const group = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    color: isWinter ? 0xb91c1c : 0x334155,
    roughness: 0.38,
    metalness: 0.68,
    envMapIntensity: 1.2,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: isWinter ? 0xf8fafc : 0xffffff,
    ...(isWinter ? {} : { map: getHazardStripeTexture(maxAnisotropy) }),
    roughness: 0.34,
    metalness: 0.25,
  });
  const whiteTrimMat = new THREE.MeshStandardMaterial({
    color: isWinter ? 0xbae6fd : 0xfef3c7,
    emissive: isWinter ? 0x22d3ee : 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.18,
  });

  for (const sx of [-1.02, 1.02]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.68), steelMat);
    base.position.set(sx, 0.08, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.7, 0.22), steelMat);
    pillar.position.set(sx, 1.35, 0);
    pillar.castShadow = true;
    group.add(pillar);

    const topBeacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.12, 10), whiteTrimMat);
    topBeacon.position.set(sx, 2.74, 0);
    group.add(topBeacon);
  }

  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.88, 0.28), hazardMat);
  beam.position.set(0, 1.62, 0);
  beam.castShadow = true;
  beam.receiveShadow = true;
  group.add(beam);

  if (isWinter) {
    const candyRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
    for (let sx = -0.84; sx <= 0.84; sx += 0.42) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 0.3), candyRedMat);
      stripe.position.set(sx, 1.62, 0);
      group.add(stripe);
    }
  }

  const topCrown = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.32, 0.34), steelMat);
  topCrown.position.set(0, 2.52, 0);
  topCrown.castShadow = true;
  group.add(topCrown);

  const clearanceStrip = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.08, 0.3), whiteTrimMat);
  clearanceStrip.position.set(0, 1.14, 0);
  group.add(clearanceStrip);

  group.add(createContactShadowDisc(1.15, 0.45));
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createFmCoinGroup(isDangerTrap = false): THREE.Group {
  const group = new THREE.Group();

  const goldMat = new THREE.MeshStandardMaterial({
    color: isDangerTrap ? 0xf59e0b : 0xfacc15,
    emissive: isDangerTrap ? 0xef4444 : 0xd97706,
    emissiveIntensity: isDangerTrap ? 0.85 : 0.7,
    roughness: 0.18,
    metalness: 0.75,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: isDangerTrap ? 0xfca5a5 : 0xfef08a,
    emissive: isDangerTrap ? 0xdc2626 : 0xf59e0b,
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0.8,
  });
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: isDangerTrap ? 0xf87171 : 0xfde047,
    emissiveIntensity: 1.0,
    roughness: 0.15,
    metalness: 0.45,
  });

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.09, 24), goldMat);
  disc.rotation.x = Math.PI / 2;
  disc.castShadow = true;
  group.add(disc);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.055, 10, 24), rimMat);
  group.add(rim);

  const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), starMat);
  emblem.scale.set(0.95, 1.15, 0.55);
  group.add(emblem);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return group;
}

export function createFriendNameSprite(name: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(17, 18, 22, 0.82)';
  ctx.beginPath();
  ctx.roundRect(12, 10, 232, 44, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.0, 0.5, 1);
  sprite.position.set(0, 2.35, 0);
  return sprite;
}

export interface CurvedTrackBedBundle {
  group: THREE.Group;
  ballastColorTex: THREE.CanvasTexture;
  ballastBumpTex: THREE.CanvasTexture;
  ballastMat: THREE.MeshStandardMaterial;
  updateSleepers: (scrollOffsetZ: number) => void;
}

export interface CurvedSideProp {
  mesh: THREE.Object3D;
  baseX: number;
  baseY: number;
  z: number;
  yawOffset: number;
}

function getCurveX(z: number, strength: number): number {
  if (z >= 0 || strength <= 0) return 0;
  const dist = Math.min(240, -z);
  return -strength * dist * dist;
}

function getCurveAngle(z: number, strength: number): number {
  if (z >= 0 || strength <= 0) return 0;
  const dist = Math.min(240, -z);
  return Math.atan(2 * strength * dist);
}

/**
 * Builds a continuous, curved 3-lane railway bed from z = +18 to z = -240
 * with true 3D sleepers, gleaming 3D I-profile steel rails, closed side embankments,
 * retaining walls, railings, and wide horizon terrain.
 */
export function createCurvedTrackBedGroup(
  curveStrength: number,
  trackTintHex: number,
  wallColorHex: number,
  groundHex: number,
  maxAnisotropy: number,
): CurvedTrackBedBundle {
  const group = new THREE.Group();
  const { colorMap, bumpMap } = createTrackBallastTextures(maxAnisotropy);
  colorMap.repeat.set(1, 1);
  bumpMap.repeat.set(1, 1);

  const ballastMat = new THREE.MeshStandardMaterial({
    color: trackTintHex,
    map: colorMap,
    bumpMap,
    bumpScale: 0.14,
    roughness: 0.84,
    metalness: 0.08,
  });

  const zStart = 18;
  const zEnd = -234;
  const segLen = 6;
  const numSegs = Math.round((zStart - zEnd) / segLen); // 42 segments

  const buildRibbonGeo = (xLeft: number, xRight: number, yLeft: number, yRight: number, uvScaleU = 1, uvScaleV = 0.25) => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= numSegs; i++) {
      const z = zStart - i * segLen;
      const cx = getCurveX(z, curveStrength);
      const ang = getCurveAngle(z, curveStrength);
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      // Rotate local X offsets by curve angle so width stays constant perpendicular to track
      const lx = cx + xLeft * cosA;
      const lz = z - xLeft * sinA;
      const rx = cx + xRight * cosA;
      const rz = z - xRight * sinA;

      positions.push(lx, yLeft, lz, rx, yRight, rz);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, i * segLen * uvScaleV, uvScaleU, i * segLen * uvScaleV);

      if (i < numSegs) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  // 1. Main Ballast Track Bed (-4.4 to +4.4) — 3 lanes wide (u=0..3), ~2 sleepers/m (uvScaleV=0.16)
  const bedMesh = new THREE.Mesh(buildRibbonGeo(-4.4, 4.4, -0.015, -0.015, 3, 0.16), ballastMat);
  bedMesh.receiveShadow = true;
  bedMesh.frustumCulled = false;
  group.add(bedMesh);

  // 2. Closed Outer City Ground Skirt with crisp stone paving texture (zero white gaps!)
  const pavingTex = getPavingStoneTexture(maxAnisotropy);
  const outerGroundMat = new THREE.MeshStandardMaterial({
    color: groundHex,
    map: pavingTex,
    roughness: 0.9,
    metalness: 0.04,
  });
  const leftGround = new THREE.Mesh(
    buildRibbonGeo(-140, -4.4, -0.04, -0.02, 22, 0.2),
    outerGroundMat,
  );
  const rightGround = new THREE.Mesh(
    buildRibbonGeo(4.4, 140, -0.02, -0.04, 22, 0.2),
    outerGroundMat,
  );
  leftGround.receiveShadow = true;
  rightGround.receiveShadow = true;
  leftGround.frustumCulled = false;
  rightGround.frustumCulled = false;
  group.add(leftGround, rightGround);

  // 3. Raised Sloped Embankments (Böschungen) outside retaining walls so sides never feel flat or open
  const embMat = new THREE.MeshStandardMaterial({
    color: wallColorHex,
    map: pavingTex,
    roughness: 0.84,
    metalness: 0.08,
  });
  const leftEmbankment = new THREE.Mesh(buildRibbonGeo(-10.2, -4.75, 1.55, 0.0, 1.8, 0.25), embMat);
  const rightEmbankment = new THREE.Mesh(buildRibbonGeo(4.75, 10.2, 0.0, 1.55, 1.8, 0.25), embMat);
  leftEmbankment.receiveShadow = true;
  rightEmbankment.receiveShadow = true;
  leftEmbankment.frustumCulled = false;
  rightEmbankment.frustumCulled = false;
  group.add(leftEmbankment, rightEmbankment);

  // 4. Continuous Retaining Curb Walls + Metal Safety Railings (Geländer) on both track borders
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallColorHex,
    roughness: 0.68,
    metalness: 0.22,
  });
  const railBarMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.2,
    metalness: 0.85,
    envMapIntensity: 1.35,
  });

  for (const side of [-1, 1] as const) {
    const innerX = side * 4.45;
    const outerX = side * 4.85;
    const curbTop = new THREE.Mesh(
      buildRibbonGeo(Math.min(innerX, outerX), Math.max(innerX, outerX), 0.78, 0.78),
      wallMat,
    );
    const curbFace = new THREE.Mesh(
      buildRibbonGeo(innerX, innerX + side * 0.04, side < 0 ? 0 : 0.78, side < 0 ? 0.78 : 0),
      wallMat,
    );
    const topRail = new THREE.Mesh(
      buildRibbonGeo(side * 4.55, side * 4.65, 1.32, 1.32),
      railBarMat,
    );
    curbTop.receiveShadow = true;
    curbFace.receiveShadow = true;
    topRail.castShadow = true;
    curbTop.frustumCulled = false;
    curbFace.frustumCulled = false;
    topRail.frustumCulled = false;
    group.add(curbTop, curbFace, topRail);
  }

  // 5. True 3D Wooden/Concrete Railway Sleepers (3D-Schwellen) batched into a single InstancedMesh
  const sleeperSpacing = 1.5625;
  const sleeperRows = 112;
  const lanes = [-2.8, 0, 2.8];
  const totalSleepers = sleeperRows * lanes.length;
  const sleeperGeo = new THREE.BoxGeometry(1.74, 0.06, 0.24);
  const sleeperMat = new THREE.MeshStandardMaterial({
    color: 0x5c4330,
    roughness: 0.88,
    metalness: 0.06,
  });
  const sleeperMesh = new THREE.InstancedMesh(sleeperGeo, sleeperMat, totalSleepers);
  sleeperMesh.receiveShadow = true;
  sleeperMesh.castShadow = true;
  sleeperMesh.frustumCulled = false;
  group.add(sleeperMesh);

  const sleeperMatrix = new THREE.Matrix4();
  const sleeperPos = new THREE.Vector3();
  const sleeperQuat = new THREE.Quaternion();
  const sleeperScale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  const updateSleepers = (scrollOffsetZ: number) => {
    const phaseZ = ((scrollOffsetZ % sleeperSpacing) + sleeperSpacing) % sleeperSpacing;
    let instanceIdx = 0;
    for (let row = 0; row < sleeperRows; row++) {
      const z = 16 - row * sleeperSpacing + phaseZ;
      const cx = getCurveX(z, curveStrength);
      const ang = getCurveAngle(z, curveStrength);
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      sleeperQuat.setFromAxisAngle(yAxis, ang);

      for (let li = 0; li < lanes.length; li++) {
        const lx = lanes[li];
        sleeperPos.set(cx + lx * cosA, 0.015, z - lx * sinA);
        sleeperMatrix.compose(sleeperPos, sleeperQuat, sleeperScale);
        sleeperMesh.setMatrixAt(instanceIdx++, sleeperMatrix);
      }
    }
    sleeperMesh.instanceMatrix.needsUpdate = true;
  };
  updateSleepers(0);

  // 6. Raised 3D Gleaming I-Profile Steel Rails following all 3 lanes around the curve
  const railWebMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.42,
    metalness: 0.72,
  });
  const railCrownMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.1,
    metalness: 0.94,
    envMapIntensity: 1.65,
  });
  for (const laneCenter of lanes) {
    for (const rOff of [-0.56, 0.56]) {
      const rx = laneCenter + rOff;
      // Rail foot/web resting on sleepers
      const webLeft = new THREE.Mesh(
        buildRibbonGeo(rx - 0.065, rx - 0.065, 0.045, 0.095),
        railWebMat,
      );
      const webRight = new THREE.Mesh(
        buildRibbonGeo(rx + 0.065, rx + 0.065, 0.095, 0.045),
        railWebMat,
      );
      const railCrown = new THREE.Mesh(
        buildRibbonGeo(rx - 0.058, rx + 0.058, 0.095, 0.095),
        railCrownMat,
      );
      webLeft.frustumCulled = false;
      webRight.frustumCulled = false;
      railCrown.receiveShadow = true;
      railCrown.frustumCulled = false;
      group.add(webLeft, webRight, railCrown);
    }
  }

  // 7. Railing Posts every 6m along the curve
  const postGeo = new THREE.BoxGeometry(0.09, 0.65, 0.09);
  for (let z = zStart; z >= zEnd; z -= 6) {
    const cx = getCurveX(z, curveStrength);
    const ang = getCurveAngle(z, curveStrength);
    for (const side of [-1, 1] as const) {
      const post = new THREE.Mesh(postGeo, railBarMat);
      post.position.set(cx + side * 4.6 * Math.cos(ang), 1.0, z - side * 4.6 * Math.sin(ang));
      post.rotation.y = ang;
      post.castShadow = true;
      post.frustumCulled = false;
      group.add(post);
    }
  }

  return {
    group,
    ballastColorTex: colorMap,
    ballastBumpTex: bumpMap,
    ballastMat,
    updateSleepers,
  };
}

function createLandmarkModel(mapId: string): THREE.Group {
  const g = new THREE.Group();

  if (mapId === 'berlin') {
    // Berliner Fernsehturm + Brandenburger Tor silhouette
    const shaftMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.38,
      metalness: 0.25,
    });
    const sphereMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.16,
      metalness: 0.82,
      envMapIntensity: 1.4,
    });
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.5,
      roughness: 0.28,
      metalness: 0.45,
    });

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.4, 34, 12), shaftMat);
    tower.position.set(0, 17, 0);
    g.add(tower);

    const sphere = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 14), sphereMat);
    sphere.position.set(0, 26, 0);
    g.add(sphere);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.55, 0.65, 16), redMat);
    ring.position.set(0, 26, 0);
    g.add(ring);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.3, 14, 8), redMat);
    spire.position.set(0, 36, 0);
    g.add(spire);

    // Brandenburger Tor gate beside tower
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xe7d8b9,
      roughness: 0.72,
      metalness: 0.05,
    });
    for (let px = -5.5; px <= 5.5; px += 2.2) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 8.5, 10), stoneMat);
      col.position.set(px + 9, 4.25, 2);
      g.add(col);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(13.5, 2.1, 3.2), stoneMat);
    roof.position.set(9, 9.5, 2);
    g.add(roof);
    const quadriga = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 1.8, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.35, metalness: 0.65 }),
    );
    quadriga.position.set(9, 11.4, 2);
    g.add(quadriga);
  } else if (mapId === 'paris') {
    // Eiffelturm
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x785d47,
      roughness: 0.42,
      metalness: 0.65,
    });
    const goldGlow = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.9,
      roughness: 0.16,
      metalness: 0.7,
    });

    for (const [lx, lz] of [
      [-4.2, -4.2],
      [4.2, -4.2],
      [-4.2, 4.2],
      [4.2, 4.2],
    ]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 18, 1.4), ironMat);
      leg.position.set(lx * 0.55, 8.5, lz * 0.55);
      leg.rotation.z = lx > 0 ? 0.24 : -0.24;
      leg.rotation.x = lz > 0 ? -0.24 : 0.24;
      g.add(leg);
    }
    const deck1 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.9, 7.2), goldGlow);
    deck1.position.y = 12;
    g.add(deck1);

    const mid = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 3.2, 16, 4), ironMat);
    mid.position.y = 22;
    mid.rotation.y = Math.PI / 4;
    g.add(mid);

    const deck2 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.8, 3.4), goldGlow);
    deck2.position.y = 29;
    g.add(deck2);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 1.1, 14, 4), ironMat);
    spire.position.y = 36;
    spire.rotation.y = Math.PI / 4;
    g.add(spire);
  } else if (mapId === 'new-york') {
    // Freiheitsstatue + Empire State Wolkenkratzer
    const pedMat = new THREE.MeshStandardMaterial({ color: 0xa8a29e, roughness: 0.78 });
    const copperMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      roughness: 0.42,
      metalness: 0.35,
    });
    const torchMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
    });

    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(6.8, 12, 6.8), pedMat);
    pedestal.position.y = 6;
    g.add(pedestal);
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.3, 12, 10), copperMat);
    robe.position.y = 18;
    g.add(robe);
    const head = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), copperMat);
    head.position.y = 25;
    g.add(head);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 6.5, 8), copperMat);
    arm.position.set(1.6, 26.8, 0);
    arm.rotation.z = -0.25;
    g.add(arm);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.9, 10), torchMat);
    flame.position.set(2.4, 30.6, 0);
    g.add(flame);

    const skyscraper = new THREE.Mesh(
      new THREE.BoxGeometry(8, 38, 8),
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.22,
        metalness: 0.78,
        envMapIntensity: 1.3,
      }),
    );
    skyscraper.position.set(11, 19, -4);
    g.add(skyscraper);
  } else if (mapId === 'london') {
    // Big Ben + London Eye
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.45,
    });
    const clockMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfacc15,
      emissiveIntensity: 1.25,
    });

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(5.2, 26, 5.2), stoneMat);
    shaft.position.y = 13;
    g.add(shaft);
    const clockFace = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.2, 5.5), clockMat);
    clockFace.position.y = 24;
    g.add(clockFace);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.8, 9.5, 4), roofMat);
    spire.position.y = 31.2;
    spire.rotation.y = Math.PI / 4;
    g.add(spire);

    // London Eye Wheel beside Big Ben
    const wheel = new THREE.Group();
    wheel.name = 'london_eye';
    wheel.position.set(14, 17, 2);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(12, 0.42, 10, 28),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xef4444,
        emissiveIntensity: 0.5,
        roughness: 0.25,
        metalness: 0.75,
      }),
    );
    wheel.add(rim);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 24, 6),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.25 }),
      );
      spoke.rotation.z = ang;
      wheel.add(spoke);
    }
    g.add(wheel);
  } else if (mapId === 'muenchen') {
    // Frauenkirche (2 Ziegel-Türme + patinierte Kupfer-Zwiebelhauben) + Olympiaturm
    const brickMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      roughness: 0.72,
      metalness: 0.08,
    });
    const domeMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      roughness: 0.28,
      metalness: 0.55,
      envMapIntensity: 1.25,
    });
    const nave = new THREE.Mesh(new THREE.BoxGeometry(9.5, 13, 12), brickMat);
    nave.position.set(0, 6.5, 0);
    g.add(nave);

    for (const tx of [-3.2, 3.2]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(3.1, 24, 3.1), brickMat);
      tower.position.set(tx, 12, 4.5);
      g.add(tower);
      const onion = new THREE.Mesh(new THREE.SphereGeometry(2.05, 14, 12), domeMat);
      onion.scale.set(1, 1.35, 1);
      onion.position.set(tx, 25.5, 4.5);
      g.add(onion);
    }

    const olyShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 1.25, 32, 10),
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        roughness: 0.32,
        metalness: 0.35,
      }),
    );
    olyShaft.position.set(12, 16, -2);
    g.add(olyShaft);
    const olyBasket = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.2, 2.4, 12),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.16,
        metalness: 0.72,
        emissive: 0x0284c7,
        emissiveIntensity: 0.25,
      }),
    );
    olyBasket.position.set(12, 25, -2);
    g.add(olyBasket);
  } else if (mapId === 'winter-wonderland') {
    // Nordpol-Express Santa Workshop & Glowing Candy Gate
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.4,
    });
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.4,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });
    const spire = new THREE.Mesh(new THREE.ConeGeometry(5.5, 30, 6), iceMat);
    spire.position.set(0, 15, 0);
    g.add(spire);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.2, 18, 8), redMat);
    tower.position.set(10, 9, 2);
    g.add(tower);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(4.6, 8, 8), iceMat);
    cap.position.set(10, 22, 2);
    g.add(cap);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), goldMat);
    star.position.set(0, 31, 0);
    g.add(star);
  } else {
    // Barcelona: Sagrada Família (sandstone towers + central lantern spire)
    const sandMat = new THREE.MeshStandardMaterial({
      color: 0xe7c399,
      roughness: 0.68,
      metalness: 0.08,
    });
    const goldTop = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.85,
      roughness: 0.18,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      envMapIntensity: 1.4,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(12, 12, 10), sandMat);
    base.position.y = 6;
    g.add(base);

    for (const [sx, sz, h] of [
      [-4.2, 3.2, 24],
      [-1.5, 3.2, 28],
      [1.5, 3.2, 28],
      [4.2, 3.2, 24],
      [0, -1.5, 35],
    ]) {
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.25, h, 10), sandMat);
      spire.position.set(sx, h * 0.5 + 3, sz);
      g.add(spire);
      const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), goldTop);
      crown.position.set(sx, h + 3.5, sz);
      g.add(crown);
    }
  }

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.frustumCulled = false;
  });
  return g;
}

function createTreeGroup(variant: 'deciduous' | 'palm' | 'snow-pine'): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: variant === 'palm' ? 0x16a34a : variant === 'snow-pine' ? 0x0f5132 : 0x15803d,
    roughness: 0.72,
  });

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.34, variant === 'palm' ? 5.2 : 3.4, 7),
    trunkMat,
  );
  trunk.position.y = variant === 'palm' ? 2.6 : 1.7;
  g.add(trunk);

  if (variant === 'palm') {
    for (let i = 0; i < 5; i++) {
      const frond = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.6), leafMat);
      frond.position.set(0, 5.2, 0);
      frond.rotation.y = (i / 5) * Math.PI * 2;
      frond.rotation.z = -0.35;
      g.add(frond);
    }
  } else if (variant === 'snow-pine') {
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });
    for (let tier = 0; tier < 3; tier++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.75 - tier * 0.38, 2.2 - tier * 0.25, 7),
        leafMat,
      );
      cone.position.y = 2.6 + tier * 1.25;
      g.add(cone);
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(1.2 - tier * 0.28, 0.75, 7),
        snowMat,
      );
      cap.position.y = 3.25 + tier * 1.25;
      g.add(cap);
    }
  } else {
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 0), leafMat);
    crown.position.y = 4.2;
    g.add(crown);
  }
  return g;
}

/**
 * Generates closed roadside architecture, trees, streetlamps, signals, and city landmarks
 * that automatically hug the curved railway track without leaving ANY empty side gaps.
 */
export function createCitySidePropsAndLandmarks(
  mapId: string,
  buildingPalette: number[],
  curveStrength: number,
  lowPerfMode: boolean,
  nightMode: boolean,
  maxAnisotropy = 16,
): { props: CurvedSideProp[]; backdrop: THREE.Group; loopLength: number } {
  const props: CurvedSideProp[] = [];
  const loopLength = 240;
  const stepZ = lowPerfMode ? 16 : 12;

  const roofMat = new THREE.MeshStandardMaterial({
    color: nightMode ? 0x0f172a : 0x1e293b,
    roughness: 0.62,
    metalness: 0.25,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: nightMode ? 0xfef08a : 0xbae6fd,
    emissive: nightMode ? 0xfbbf24 : 0x7dd3fc,
    emissiveIntensity: nightMode ? 1.25 : 0.28,
    roughness: 0.12,
    metalness: 0.65,
  });
  const lampPostMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.65,
  });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: nightMode ? 2.8 : 1.25,
  });

  // 512x512 crisp facade albedo + matching 512x512 roughness map (glossy panes vs matte concrete)
  const facadeCanvas = document.createElement('canvas');
  facadeCanvas.width = 512;
  facadeCanvas.height = 512;
  const fCtx = facadeCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d')!;

  fCtx.fillStyle = '#f8fafc';
  fCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = '#d8d8d8'; // matte masonry/stucco
  rCtx.fillRect(0, 0, 512, 512);

  // Concrete floor ledges & subtle mortar joints
  fCtx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  for (let y = 0; y < 512; y += 128) {
    fCtx.fillRect(0, y, 512, 10);
    fCtx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    fCtx.fillRect(0, y + 10, 512, 4);
    fCtx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  }
  fCtx.fillStyle = 'rgba(15, 23, 42, 0.08)';
  for (let x = 0; x < 512; x += 128) {
    fCtx.fillRect(x, 0, 4, 512);
  }

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 22 + col * 128;
      const wy = 26 + row * 128;
      // Outer window frame shadow
      fCtx.fillStyle = '#1e293b';
      fCtx.fillRect(wx - 4, wy - 4, 92, 86);

      // Pane fill (warm lit at night, crisp sky-blue reflection by day)
      const isLit = nightMode && (row + col) % 3 !== 0;
      const isHighlight = !nightMode && (row + col) % 5 === 0;
      fCtx.fillStyle = isLit ? '#fde047' : nightMode ? '#0b1120' : isHighlight ? '#93c5fd' : '#334155';
      fCtx.fillRect(wx, wy, 84, 78);

      // Window reflection diagonal & center mullion
      fCtx.fillStyle = isLit ? 'rgba(255,255,255,0.35)' : 'rgba(224,242,254,0.22)';
      fCtx.beginPath();
      fCtx.moveTo(wx + 6, wy);
      fCtx.lineTo(wx + 34, wy);
      fCtx.lineTo(wx + 8, wy + 78);
      fCtx.lineTo(wx, wy + 78);
      fCtx.closePath();
      fCtx.fill();

      fCtx.fillStyle = '#0f172a';
      fCtx.fillRect(wx + 40, wy, 4, 78);

      // Glossy glass roughness on window panes
      rCtx.fillStyle = '#242424';
      rCtx.fillRect(wx, wy, 84, 78);
    }
  }

  const facadeTex = new THREE.CanvasTexture(facadeCanvas);
  facadeTex.colorSpace = THREE.SRGBColorSpace;
  facadeTex.wrapS = THREE.RepeatWrapping;
  facadeTex.wrapT = THREE.RepeatWrapping;
  facadeTex.repeat.set(2, 3);
  facadeTex.anisotropy = maxAnisotropy;

  const facadeRoughTex = new THREE.CanvasTexture(roughCanvas);
  facadeRoughTex.wrapS = THREE.RepeatWrapping;
  facadeRoughTex.wrapT = THREE.RepeatWrapping;
  facadeRoughTex.repeat.set(2, 3);
  facadeRoughTex.anisotropy = maxAnisotropy;

  const buildingMats = buildingPalette.map(
    (col) =>
      new THREE.MeshStandardMaterial({
        color: nightMode ? new THREE.Color(col).multiplyScalar(0.55) : col,
        map: facadeTex,
        roughnessMap: facadeRoughTex,
        roughness: 0.78,
        metalness: 0.14,
      }),
  );

  let idx = 0;
  for (let z = 12; z > 12 - loopLength; z -= stepZ) {
    for (const side of [-1, 1] as const) {
      idx++;
      const mat = buildingMats[idx % buildingMats.length];
      const h =
        mapId === 'new-york'
          ? 20 + ((idx * 7) % 18)
          : mapId === 'paris'
            ? 12 + ((idx * 3) % 6)
            : 11 + ((idx * 5) % 11);
      const w = 8.4;
      const d = stepZ * 0.96;

      // Primary row closing the side horizon completely (x = ±11.6m)
      // On Barcelona's right side (side === 1), open the corridor to a golden sandy beach & sparkling sea!
      const isWinter = mapId === 'winter-wonderland';
      const isBarcelona = mapId === 'barcelona';
      const isBarcelonaCoast = isBarcelona && side === 1;
      const bGroup = new THREE.Group();

      if (!isBarcelonaCoast) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        body.position.y = h * 0.5;
        body.receiveShadow = true;
        bGroup.add(body);

        if (!lowPerfMode) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.7, d + 0.2), roofMat);
          cap.position.y = h + 0.35;
          bGroup.add(cap);

          for (let wy = 3.2; wy < h - 1.8; wy += 3.4) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, d * 0.72), winMat);
            win.position.set(-side * (w * 0.5 + 0.05), wy, 0);
            bGroup.add(win);
          }
        }
      }

      // Add a tree, snowman/ice block (Winter), or streetlamp on the inner embankment shoulder
      if (idx % 2 === 0) {
        const tree = createTreeGroup(
          isBarcelona ? 'palm' : isWinter ? 'snow-pine' : 'deciduous',
        );
        tree.position.set(-side * 4.5, isBarcelonaCoast ? 1.45 : 0.35, 0);
        bGroup.add(tree);
      } else if (isWinter && !lowPerfMode) {
        // Snowman or glowing ice crystal beside the tracks
        const snowProp = new THREE.Group();
        const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });
        const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), snowMat);
        s1.position.y = 0.5;
        const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), snowMat);
        s2.position.y = 1.25;
        const hat = new THREE.Mesh(
          new THREE.CylinderGeometry(0.26, 0.26, 0.35, 8),
          new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }),
        );
        hat.position.y = 1.72;
        snowProp.add(s1, s2, hat);
        snowProp.position.set(-side * 5.6, 0.45, 0);
        bGroup.add(snowProp);
      } else if (!lowPerfMode) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.1, 6), lampPostMat);
        pole.position.set(-side * 6.4, 2.05, 0);
        pole.castShadow = true;
        bGroup.add(pole);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), lampBulbMat);
        bulb.position.set(-side * 6.4, 4.15, 0);
        bGroup.add(bulb);
      }

      // Barcelona signature: golden sandy beach, parasols, surf foam & sparkling Mediterranean ocean
      if (isBarcelonaCoast) {
        const sand = new THREE.Mesh(
          new THREE.BoxGeometry(15, 0.28, d + 0.6),
          new THREE.MeshStandardMaterial({ color: 0xfcd34d, roughness: 0.88 }),
        );
        sand.position.set(2.4, 1.42, 0);
        bGroup.add(sand);

        const foam = new THREE.Mesh(
          new THREE.BoxGeometry(1.4, 0.16, d + 0.6),
          new THREE.MeshStandardMaterial({
            color: 0xf8fafc,
            emissive: 0xe0f2fe,
            emissiveIntensity: 0.35,
            roughness: 0.3,
          }),
        );
        foam.position.set(10.1, 1.28, 0);
        bGroup.add(foam);

        const ocean = new THREE.Mesh(
          new THREE.BoxGeometry(58, 0.18, d + 0.6),
          new THREE.MeshStandardMaterial({
            color: 0x0284c7,
            emissive: 0x0ea5e9,
            emissiveIntensity: 0.38,
            roughness: 0.12,
            metalness: 0.52,
          }),
        );
        ocean.position.set(39, 1.15, 0);
        bGroup.add(ocean);

        if (!lowPerfMode) {
          const sunGlint = new THREE.Mesh(
            new THREE.BoxGeometry(18, 0.06, d * 0.45),
            new THREE.MeshBasicMaterial({
              color: 0xbae6fd,
              transparent: true,
              opacity: 0.55,
            }),
          );
          sunGlint.name = 'water_glint';
          sunGlint.position.set(25 + (idx % 3) * 4, 1.27, 0);
          bGroup.add(sunGlint);

          if (idx % 2 === 1) {
            const parasolPole = new THREE.Mesh(
              new THREE.CylinderGeometry(0.08, 0.08, 2.6, 6),
              new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
            );
            parasolPole.position.set(1.2, 2.75, 0);
            bGroup.add(parasolPole);
            const parasolTop = new THREE.Mesh(
              new THREE.ConeGeometry(1.75, 0.85, 6),
              new THREE.MeshStandardMaterial({
                color: idx % 4 === 1 ? 0xef4444 : 0x06b6d4,
                roughness: 0.55,
              }),
            );
            parasolTop.position.set(1.2, 4.1, 0);
            bGroup.add(parasolTop);
          }
        }
      }

      bGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) o.frustumCulled = false;
      });
      props.push({
        mesh: bGroup,
        baseX: side * 12.6,
        baseY: 0,
        z,
        yawOffset: 0,
      });

      // Secondary deeper skyline row at x = ±22.5m (skip on Barcelona right ocean side)
      if (!lowPerfMode && !isBarcelonaCoast) {
        const backH = h + 8 + ((idx * 3) % 10);
        const backBox = new THREE.Mesh(
          new THREE.BoxGeometry(10, backH, d * 1.1),
          buildingMats[(idx + 2) % buildingMats.length],
        );
        backBox.position.y = backH * 0.5;
        backBox.frustumCulled = false;
        props.push({
          mesh: backBox,
          baseX: side * 22.8,
          baseY: 0,
          z,
          yawOffset: 0,
        });
      }
    }

    // Berlin signature: steel overhead city bridges every 72m
    if (mapId === 'berlin' && Math.abs(z) % 72 === 0) {
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(16, 1.1, 2.8),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 }),
      );
      props.push({
        mesh: bridge,
        baseX: 0,
        baseY: 8.6,
        z,
        yawOffset: 0,
      });
    }

    // Periodic railway signal post
    if (Math.abs(z) % 48 === 0) {
      const sig = createRailwaySignalPost();
      props.push({
        mesh: sig,
        baseX: -4.4,
        baseY: 0.72,
        z,
        yawOffset: 0,
      });
    }
  }

  // Place iconic city landmark along the side of the track so players run right past it
  const sideLandmark = createLandmarkModel(mapId);
  sideLandmark.scale.setScalar(0.85);
  props.push({
    mesh: sideLandmark,
    baseX: mapId === 'barcelona' ? -18 : 20,
    baseY: 0,
    z: -110,
    yawOffset: mapId === 'barcelona' ? 0.25 : -0.25,
  });

  // Distant Hero Horizon Landmark + Skyline centered on the far curve (-210m)
  const backdrop = new THREE.Group();
  const farCurveX = getCurveX(-205, curveStrength);
  const farAngle = getCurveAngle(-205, curveStrength);
  const heroGroup = new THREE.Group();
  heroGroup.position.set(farCurveX, -1, -205);
  heroGroup.rotation.y = farAngle;

  const heroLandmark = createLandmarkModel(mapId);
  heroLandmark.scale.setScalar(1.45);
  heroLandmark.position.set(-10, 0, 0);
  heroGroup.add(heroLandmark);

  if (mapId === 'winter-wonderland' && !lowPerfMode) {
    // Northern Lights Aurora Borealis ribbons across the winter sky
    const auroraCols = [0x22d3ee, 0x4ade80, 0xa855f7];
    for (let a = 0; a < 3; a++) {
      const ribbon = new THREE.Mesh(
        new THREE.BoxGeometry(85, 6.5, 1.2),
        new THREE.MeshBasicMaterial({
          color: auroraCols[a],
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      ribbon.name = 'aurora_ribbon';
      ribbon.position.set((a - 1) * 18, 34 + a * 6, -15 - a * 8);
      ribbon.rotation.z = (a - 1) * 0.14;
      heroGroup.add(ribbon);
    }
  }

  for (let i = -4; i <= 4; i++) {
    if (i === -1 || i === 0) continue;
    const th = 22 + Math.abs(i * 7) % 34;
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(10, th, 10),
      buildingMats[Math.abs(i) % buildingMats.length],
    );
    tower.position.set(i * 14, th * 0.5, -10 - Math.abs(i) * 4);
    tower.frustumCulled = false;
    heroGroup.add(tower);
  }
  backdrop.add(heroGroup);

  return { props, backdrop, loopLength };
}

