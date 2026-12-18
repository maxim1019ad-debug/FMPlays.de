import * as THREE from 'three';
import { boxFromCenter, type WorldBox } from '../player/collision';
import type { SafehouseDef } from './safehouseData';

/**
 * Baut die begehbaren Innenräume der 3 Wohnungen (Bude, Meerblick-Wohnung, Penthouse).
 * Eigene kleine Szene wie die Gebäude-Innenräume: Boden, Wände, Licht, Fenster, Möbel.
 */

export interface SafehouseDeco {
  lights: THREE.PointLight[];
  materials: THREE.MeshStandardMaterial[];
  /** Ursprungsfarben der wechselbaren Materialien. */
  baseColors: number[];
  /** Index der aktiven Deko-Variante. */
  variant: number;
}

export interface BuiltSafehouse {
  scene: THREE.Scene;
  colliders: WorldBox[];
  /** Interaktionspunkt Bett (Schlafen). */
  bed: { x: number; z: number };
  /** Interaktionspunkt Waffenschrank / Deko (Waffe wechseln/Deko). */
  locker: { x: number; z: number };
  deco: SafehouseDeco;
}

/** Deko-Farben je Variante: Akzentfarbe, Lampenton, Neonstreifen. */
const DECO_VARIANTS: ReadonlyArray<{ accent: number; light: number; neon: number; label: string }> = [
  { accent: 0xffb36b, light: 0xffe2b8, neon: 0xff7a3d, label: 'Warm' },
  { accent: 0x63e6ff, light: 0xd8f4ff, neon: 0x35d7ff, label: 'Kühl' },
  { accent: 0xff6fb5, light: 0xffe0ef, neon: 0xff4fa0, label: 'Neon' },
];

export const SAFEHOUSE_DECO_LABELS: readonly string[] = DECO_VARIANTS.map((v) => v.label);

const windowTextures = new Map<string, THREE.CanvasTexture>();

function seaWindowTexture(key: string): THREE.CanvasTexture {
  const cached = windowTextures.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, 150);
    sky.addColorStop(0, '#0c1c3d');
    sky.addColorStop(0.55, '#2a5b8f');
    sky.addColorStop(1, '#ffb36b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 150);
    // Sonne / Mond am Horizont
    const sun = ctx.createRadialGradient(360, 138, 4, 360, 138, 70);
    sun.addColorStop(0, 'rgba(255, 226, 166, 0.98)');
    sun.addColorStop(1, 'rgba(255, 160, 80, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(280, 70, 160, 140);
    ctx.beginPath();
    ctx.arc(360, 138, 20, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe7b0';
    ctx.fill();
    // Silhouette am Horizont
    ctx.fillStyle = '#131c2c';
    for (const [x, w, h] of [[0, 70, 28], [76, 46, 42], [130, 60, 22], [420, 54, 34], [478, 40, 20]] as const) {
      ctx.fillRect(x, 146 - h, w, h);
    }
    // Meer
    const sea = ctx.createLinearGradient(0, 150, 0, 256);
    sea.addColorStop(0, '#1a6f8f');
    sea.addColorStop(1, '#08263d');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 150, 512, 106);
    // Wellen + Lichtreflexe
    for (let i = 0; i < 26; i += 1) {
      const y = 158 + i * 3.8;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 218, 160, 0.55)' : 'rgba(170, 230, 255, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const off = (i * 37) % 60;
      for (let x = -60 + off; x < 512; x += 60) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + 22, y - 1.5);
        ctx.lineTo(x + 42, y);
      }
      ctx.stroke();
    }
    // Palme rechts
    ctx.strokeStyle = '#1c2a20';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(470, 250);
    ctx.quadraticCurveTo(462, 190, 480, 140);
    ctx.stroke();
    ctx.fillStyle = '#1f3a2a';
    for (const a of [-2.6, -2.1, -1.5, -0.9, -0.4]) {
      ctx.beginPath();
      ctx.ellipse(480 + Math.cos(a) * 26, 140 + Math.sin(a) * 18, 28, 7, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  windowTextures.set(key, texture);
  return texture;
}

function streetWindowTexture(): THREE.CanvasTexture {
  const cached = windowTextures.get('street');
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#0d1830');
    grad.addColorStop(0.6, '#27406b');
    grad.addColorStop(0.85, '#ff9f6b');
    grad.addColorStop(1, '#15181f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    // Gegenüberliegende Häuser mit Fenstern
    for (const [x, y, w, h] of [[20, 100, 110, 120], [140, 70, 100, 150], [252, 110, 120, 110], [384, 84, 110, 136]] as const) {
      ctx.fillStyle = '#101827';
      ctx.fillRect(x, y, w, h);
      for (let wy = y + 12; wy < 220; wy += 16) {
        for (let wx = x + 8; wx < x + w - 8; wx += 14) {
          if ((wx + wy) % 4 === 0) continue;
          ctx.fillStyle = (wx + wy) % 3 === 0 ? '#ffd88a' : '#7fd8ff';
          ctx.fillRect(wx, wy, 6, 8);
        }
      }
    }
    ctx.fillStyle = '#15181f';
    ctx.fillRect(0, 220, 512, 36);
    for (let x = 14; x < 512; x += 52) {
      ctx.fillStyle = 'rgba(255, 210, 120, 0.55)';
      ctx.fillRect(x, 238, 26, 3);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  windowTextures.set('street', texture);
  return texture;
}

function makeTextTexture(
  lines: readonly { text: string; size: number; color: string; weight?: number }[],
  options: { width?: number; height?: number; bg?: string; border?: string } = {},
): THREE.CanvasTexture {
  const width = options.width ?? 512;
  const height = options.height ?? 160;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = options.bg ?? 'rgba(7, 11, 22, 0.94)';
    ctx.fillRect(0, 0, width, height);
    if (options.border) {
      ctx.strokeStyle = options.border;
      ctx.lineWidth = Math.max(4, width * 0.018);
      ctx.strokeRect(5, 5, width - 10, height - 10);
    }
    const total = lines.reduce((sum, line) => sum + line.size * 1.35, 0);
    let y = (height - total) / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const line of lines) {
      ctx.fillStyle = line.color;
      ctx.font = `${line.weight ?? 800} ${line.size}px "Segoe UI", system-ui, sans-serif`;
      y += line.size * 0.2;
      ctx.fillText(line.text, width / 2, y, width - 24);
      y += line.size * 1.15;
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addBox(
  parent: THREE.Object3D,
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  name?: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function solid(colliders: WorldBox[], x: number, z: number, width: number, depth: number, height = 1.2): void {
  colliders.push(boxFromCenter(x, height / 2, z, width, height, depth));
}

export function buildSafehouseRoom(def: SafehouseDef): BuiltSafehouse {
  const w = def.width;
  const d = def.depth;
  const h = def.height;
  const halfW = w / 2;
  const halfD = d / 2;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070c);
  scene.fog = new THREE.Fog(0x05070c, 24, 50);
  const colliders: WorldBox[] = [];

  const standard = (color: number, roughness = 0.8, metalness = 0.05): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });

  // Farbwelt je Preisklasse
  const floorColor = def.priceClass === 'budget' ? 0x6b5a48 : def.priceClass === 'seaview' ? 0xb9a98f : 0x2a2c36;
  const wallColor = def.priceClass === 'budget' ? 0xb7a58c : def.priceClass === 'seaview' ? 0xe9e2d4 : 0x25283a;
  const ceilingColor = def.priceClass === 'budget' ? 0x8f8270 : def.priceClass === 'seaview' ? 0xf4efe6 : 0x1c1f2c;
  const wood = standard(0x7a5234, 0.7, 0.08);
  const darkWood = standard(0x3a2a20, 0.75, 0.08);
  const fabric = standard(def.priceClass === 'penthouse' ? 0x3b3f5c : 0x6a7f8f, 0.92, 0.02);
  const sheet = standard(0xf1ece2, 0.9, 0.0);
  const dark = standard(0x14161c, 0.7, 0.2);
  const metal = standard(0x9aa3ad, 0.35, 0.75);

  // Wechselbare Deko-Materialien
  const decoAccent = standard(def.color, 0.5, 0.18);
  const decoNeon = new THREE.MeshStandardMaterial({
    color: DECO_VARIANTS[0]!.neon,
    emissive: DECO_VARIANTS[0]!.neon,
    emissiveIntensity: 0.9,
    roughness: 0.4,
  });
  const decoLampMat = standard(0xffffff, 0.5, 0.0);
  const decoLights: THREE.PointLight[] = [];

  const floorMat = standard(floorColor, def.priceClass === 'penthouse' ? 0.4 : 0.82, 0.08);
  if (def.priceClass !== 'budget') {
    // Dezente Dielen/Fliesen als Textur
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = `#${floorColor.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 128; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 128);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(128, i);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(w / 3, d / 3);
    floorMat.map = tex;
  }
  const wallMat = standard(wallColor, 0.92);
  const ceilingMat = standard(ceilingColor, 0.95);

  // Boden, Decke, Wände, Sockelleisten
  addBox(scene, w, 0.1, d, 0, -0.05, 0, floorMat, 'Floor');
  addBox(scene, w, 0.1, d, 0, h + 0.05, 0, ceilingMat, 'Ceiling');
  addBox(scene, w + 0.4, h, 0.2, 0, h / 2, -halfD - 0.1, wallMat, 'WallBack');
  addBox(scene, w + 0.4, h, 0.2, 0, h / 2, halfD + 0.1, wallMat, 'WallFront');
  addBox(scene, 0.2, h, d + 0.4, -halfW - 0.1, h / 2, 0, wallMat, 'WallLeft');
  addBox(scene, 0.2, h, d + 0.4, halfW + 0.1, h / 2, 0, wallMat, 'WallRight');
  // Sockelleisten + Akzentstreifen
  addBox(scene, w, 0.14, 0.05, 0, 0.07, -halfD + 0.03, decoAccent);
  addBox(scene, 0.05, 0.14, d, -halfW + 0.03, 0.07, 0, decoAccent);
  addBox(scene, 0.05, 0.14, d, halfW - 0.03, 0.07, 0, decoAccent);
  addBox(scene, w, 0.06, 0.04, 0, h * 0.3, -halfD + 0.04, decoNeon);

  // Wände als Kollision
  colliders.push({ minX: -halfW - 0.5, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: -halfD + 0.05 });
  colliders.push({ minX: -halfW - 0.5, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: halfD - 0.05, maxZ: halfD + 0.5 });
  colliders.push({ minX: -halfW - 0.5, maxX: -halfW + 0.05, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: halfD + 0.5 });
  colliders.push({ minX: halfW - 0.05, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: halfD + 0.5 });

  // Fenster an der linken Wand (Bude: Straßenblick, Mittel/Penthouse: Meerblick)
  const isSea = def.priceClass !== 'budget';
  const windowTex = isSea ? seaWindowTexture(def.priceClass) : streetWindowTexture();
  const frameMat = dark;
  const addWindow = (centerZ: number, windowW: number, windowH: number): void => {
    const mat = new THREE.MeshBasicMaterial({ map: windowTex, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(windowW, windowH), mat);
    mesh.name = 'SafehouseWindow';
    mesh.position.set(-halfW + 0.04, h * 0.55, centerZ);
    mesh.rotation.y = Math.PI / 2;
    scene.add(mesh);
    addBox(scene, 0.1, 0.12, windowW + 0.24, -halfW + 0.1, h * 0.55 + windowH / 2 + 0.06, centerZ, frameMat);
    addBox(scene, 0.1, 0.12, windowW + 0.24, -halfW + 0.1, h * 0.55 - windowH / 2 - 0.06, centerZ, frameMat);
    addBox(scene, 0.1, windowH + 0.24, 0.12, -halfW + 0.1, h * 0.55, centerZ - windowW / 2 - 0.06, frameMat);
    addBox(scene, 0.1, windowH + 0.24, 0.12, -halfW + 0.1, h * 0.55, centerZ + windowW / 2 + 0.06, frameMat);
    // Fensterbank
    addBox(scene, 0.28, 0.07, windowW + 0.3, -halfW + 0.16, h * 0.55 - windowH / 2 - 0.1, centerZ, wood);
  };
  const windowH = Math.min(h * 0.56, 2.5);
  if (def.priceClass === 'penthouse') {
    addWindow(-d * 0.2, Math.min(d * 0.42, 5.2), windowH);
    addWindow(d * 0.24, Math.min(d * 0.34, 4.2), windowH);
  } else if (def.priceClass === 'seaview') {
    addWindow(-d * 0.05, Math.min(d * 0.55, 6.2), windowH);
  } else {
    addWindow(-d * 0.08, Math.min(d * 0.45, 3.4), Math.min(h * 0.46, 1.7));
  }

  // Innentür (Ausgang) an der Vorderwand
  addBox(scene, 1.25, 2.2, 0.08, 0, 1.1, halfD - 0.04, standard(0x2a2f38, 0.6, 0.2), 'ExitDoor');
  addBox(scene, 0.1, 2.36, 0.1, -0.68, 1.18, halfD - 0.08, decoAccent);
  addBox(scene, 0.1, 2.36, 0.1, 0.68, 1.18, halfD - 0.08, decoAccent);
  addBox(scene, 1.46, 0.1, 0.1, 0, 2.36, halfD - 0.08, decoAccent);
  const exitTex = makeTextTexture([{ text: 'AUSGANG', size: 54, color: '#ffffff' }], {
    width: 256,
    height: 72,
    bg: 'rgba(10, 14, 22, 0.95)',
    border: def.accent,
  });
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.32),
    new THREE.MeshBasicMaterial({ map: exitTex, toneMapped: false }),
  );
  exitSign.position.set(0, 2.58, halfD - 0.06);
  exitSign.rotation.y = Math.PI;
  scene.add(exitSign);

  // Licht: Ambient + Hauptlicht + Deko-Licht
  scene.add(new THREE.AmbientLight(0xffffff, def.priceClass === 'budget' ? 0.42 : 0.55));
  const mainLight = new THREE.PointLight(0xffe8cc, def.priceClass === 'penthouse' ? 26 : 20, 0, 2);
  mainLight.position.set(0, h - 0.8, 0.4);
  scene.add(mainLight);
  const decoLight = new THREE.PointLight(def.color, 10, 14, 2);
  decoLight.position.set(0, h - 1.0, -halfD + 2.2);
  scene.add(decoLight);
  decoLights.push(decoLight);

  // Deckenlampen
  const placeCeilingLamp = (x: number, z: number, size = 0.4): void => {
    addBox(scene, size, 0.07, 0.26, x, h - 0.04, z, decoLampMat);
  };
  for (let i = 0; i < (def.priceClass === 'penthouse' ? 4 : def.priceClass === 'seaview' ? 3 : 2); i += 1) {
    const span = w - 2;
    const x = -span / 2 + (span * (i + 0.5)) / (def.priceClass === 'penthouse' ? 4 : def.priceClass === 'seaview' ? 3 : 2);
    placeCeilingLamp(x, i % 2 === 0 ? -d * 0.15 : d * 0.2, def.priceClass === 'penthouse' ? 1.6 : 1.0);
  }

  // Namensschild an der Rückwand
  const nameTex = makeTextTexture(
    [
      { text: def.name.toUpperCase(), size: 42, color: '#f2f7ff' },
      { text: `${def.district} · ${def.priceLabel}`, size: 24, color: def.accent, weight: 700 },
    ],
    { width: 680, height: 160, bg: 'rgba(8, 12, 20, 0.92)', border: def.accent },
  );
  const nameMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.min(w * 0.5, 5.6), Math.min(w * 0.5, 5.6) * 0.235),
    new THREE.MeshBasicMaterial({ map: nameTex, toneMapped: false }),
  );
  nameMesh.position.set(0, h - 0.95, -halfD + 0.12);
  scene.add(nameMesh);

  const addProp = (
    width: number,
    height: number,
    depth: number,
    x: number,
    z: number,
    material: THREE.Material,
    y = height / 2,
    collide = true,
  ): THREE.Mesh => {
    const mesh = addBox(scene, width, height, depth, x, y, z, material);
    if (collide) solid(colliders, x, z, width, depth, height);
    return mesh;
  };

  // Gemeinsames Bett (hinten links) + Nachttisch
  const bedX = -halfW + 1.3;
  const bedZ = -halfD + 1.55;
  const bedWidth = def.priceClass === 'budget' ? 1.0 : 1.9;
  const bedDepth = 2.1;
  addProp(bedWidth, 0.42, bedDepth, bedX, bedZ, darkWood, 0.21);
  addBox(scene, bedWidth - 0.08, 0.18, bedDepth - 0.1, bedX, 0.5, bedZ, sheet);
  addBox(scene, bedWidth - 0.1, 0.12, 0.55, bedX, 0.62, bedZ - bedDepth / 2 + 0.4, standard(0xdfe8f2, 0.9, 0));
  // Kissen
  addBox(scene, bedWidth - 0.36, 0.12, 0.42, bedX, 0.68, bedZ - bedDepth / 2 + 0.62, standard(0xffffff, 0.9, 0));
  addBox(scene, 0.5, 0.5, 0.42, bedX + bedWidth / 2 + 0.42, 0.25, bedZ - bedDepth / 2 + 0.35, wood);
  solid(colliders, bedX + bedWidth / 2 + 0.42, bedZ - bedDepth / 2 + 0.35, 0.55, 0.48, 0.55);
  const bed = { x: bedX, z: bedZ };

  // Waffenschrank / Deko-Schrank (vorne rechts, neben der Tür)
  const lockerX = halfW - 1.15;
  const lockerZ = halfD - 2.2;
  addProp(0.95, 2.0, 0.62, lockerX, lockerZ, standard(0x1b2028, 0.55, 0.35), 1.0);
  addBox(scene, 0.05, 1.5, 0.04, lockerX, 1.05, lockerZ - 0.33, decoAccent);
  addBox(scene, 0.14, 0.36, 0.05, lockerX + 0.28, 1.08, lockerZ - 0.34, metal);
  // Neon-Schild über dem Schrank
  const lockerTex = makeTextTexture(
    [{ text: 'WAFFENSCHRANK', size: 42, color: '#f2f7ff' }, { text: 'Waffe & Deko', size: 24, color: def.accent, weight: 700 }],
    { width: 420, height: 130, bg: 'rgba(8, 12, 20, 0.92)', border: def.accent },
  );
  const lockerSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.46),
    new THREE.MeshBasicMaterial({ map: lockerTex, toneMapped: false }),
  );
  lockerSign.position.set(lockerX, 2.35, -halfD + 0.13);
  scene.add(lockerSign);
  const locker = { x: lockerX, z: lockerZ };

  if (def.priceClass === 'budget') {
    // Kleiner Teppich, TV-Kommode, Kochnische an der rechten Wand, Regal
    addBox(scene, 2.4, 0.03, 1.6, 0.4, 0.015, 0.6, standard(0x4a5a6b, 0.95, 0));
    addProp(1.8, 0.5, 0.48, 0.2, -halfD + 0.38, wood, 0.25);
    solid(colliders, 0.2, -halfD + 0.38, 1.85, 0.53, 0.55);
    addBox(scene, 1.05, 0.62, 0.06, 0.2, 0.92, -halfD + 0.2, dark);
    addBox(scene, 0.95, 0.52, 0.02, 0.2, 0.92, -halfD + 0.24, new THREE.MeshBasicMaterial({ color: 0x244a63, toneMapped: false }));
    // Kochnische rechts vorn
    addProp(0.65, 0.9, 2.6, halfW - 0.42, -0.4, standard(0xd9d2c4, 0.7, 0.05), 0.45);
    addBox(scene, 0.72, 0.07, 2.7, halfW - 0.42, 0.93, -0.4, standard(0x3b3f45, 0.4, 0.2));
    addBox(scene, 0.45, 0.5, 0.55, halfW - 0.42, 1.25, -1.2, metal);
    // Regal an der Rückwand rechts
    addProp(1.6, 0.08, 0.35, 1.4, -halfD + 0.3, wood, 1.6, false);
    for (let i = 0; i < 5; i += 1) {
      addBox(scene, 0.16, 0.28 + (i % 2) * 0.08, 0.22, 0.78 + i * 0.3, 1.8, -halfD + 0.3, standard([0xc0392b, 0x2e86c1, 0x27ae60, 0xd9a441, 0x8e44ad][i]!, 0.6, 0));
    }
    // Hocker
    addProp(0.45, 0.45, 0.45, -0.9, 1.6, decoAccent, 0.225);
  } else if (def.priceClass === 'seaview') {
    // Wohnzimmer: Sofa + Couchtisch + Teppich (rechts), Esstisch am Fenster, Kochnische hinten rechts
    addBox(scene, 5.2, 0.03, 3.2, 1.0, 0.015, 1.0, standard(0xcfd8dc, 0.95, 0));
    addProp(2.6, 0.8, 0.95, 1.2, 2.5, fabric, 0.4);
    addBox(scene, 2.6, 0.5, 0.18, 1.2, 0.75, 2.92, fabric);
    addProp(1.2, 0.4, 0.65, 1.2, 1.2, wood, 0.2);
    solid(colliders, 1.2, 1.2, 1.25, 0.7, 0.45);
    // Fernseher an der rechten Wand
    addProp(0.3, 0.5, 1.7, halfW - 0.3, 1.0, wood, 0.25);
    addBox(scene, 0.05, 0.95, 1.6, halfW - 0.27, 1.5, 1.0, dark);
    addBox(scene, 0.02, 0.82, 1.46, halfW - 0.31, 1.5, 1.0, new THREE.MeshBasicMaterial({ color: 0x284f6b, toneMapped: false }));
    // Esstisch mit 2 Stühlen vorne links
    addProp(1.7, 0.08, 0.95, -1.2, 1.0, wood, 0.78);
    addBox(scene, 0.12, 0.75, 0.12, -1.85, 0.4, 1.0, metal);
    addBox(scene, 0.12, 0.75, 0.12, -0.55, 0.4, 1.0, metal);
    solid(colliders, -1.2, 1.0, 1.8, 1.05, 0.82);
    addProp(0.5, 0.5, 0.5, -1.2, 0.1, decoAccent, 0.25);
    addProp(0.5, 0.5, 0.5, -1.2, 1.9, decoAccent, 0.25);
    // Kochnische hinten rechts
    addProp(3.0, 0.9, 0.65, 1.3, -halfD + 0.42, standard(0xe9e2d4, 0.7, 0.05), 0.45);
    addBox(scene, 3.1, 0.07, 0.72, 1.3, 0.93, -halfD + 0.42, standard(0x3b3f45, 0.4, 0.2));
    addBox(scene, 0.65, 0.55, 0.5, 0.4, 1.25, -halfD + 0.42, metal);
    addBox(scene, 0.7, 1.9, 0.68, 2.5, 0.95, -halfD + 0.42, standard(0xcfd8dc, 0.4, 0.3));
    // Pflanze
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.5, 14), standard(0x8a8078, 0.8, 0.05));
    pot.position.set(-halfW + 0.7, 0.25, 2.6);
    scene.add(pot);
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 10), standard(0x2e8b4a, 0.85, 0));
    leaves.position.set(-halfW + 0.7, 1.25, 2.6);
    scene.add(leaves);
    solid(colliders, -halfW + 0.7, 2.6, 0.6, 0.6, 1.2);
  } else {
    // Penthouse: Lounge rechts, große Couch + Sessel + Couchtisch, Bar hinten rechts, Pflanzen, Kronleuchter
    addBox(scene, 7.0, 0.03, 4.4, 1.8, 0.015, 0.6, standard(0x3a3550, 0.95, 0.02));
    addProp(3.2, 0.85, 1.05, 1.6, 2.6, standard(0x4b4f78, 0.9, 0.02), 0.42);
    addBox(scene, 3.2, 0.52, 0.2, 1.6, 0.8, 3.08, standard(0x4b4f78, 0.9, 0.02));
    addProp(1.0, 0.8, 0.95, -0.6, 2.5, standard(0x5b3f6b, 0.9, 0.02), 0.4);
    addProp(1.6, 0.42, 0.85, 1.4, 1.2, darkWood, 0.21);
    solid(colliders, 1.4, 1.2, 1.65, 0.9, 0.46);
    addBox(scene, 0.7, 0.06, 0.5, 1.4, 0.46, 1.2, decoNeon);
    // Bar hinten rechts
    addProp(4.0, 1.05, 0.8, halfW - 2.6, -halfD + 1.0, standard(0x241c2e, 0.5, 0.2), 0.52);
    addBox(scene, 4.15, 0.09, 0.95, halfW - 2.6, 1.09, -halfD + 1.0, decoAccent);
    for (let i = 0; i < 4; i += 1) {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 14), standard(0x4b4f78, 0.7, 0.1));
      stool.position.set(halfW - 4.1 + i * 1.0, 0.72, -halfD + 1.75);
      scene.add(stool);
      addBox(scene, 0.07, 0.68, 0.07, halfW - 4.1 + i * 1.0, 0.34, -halfD + 1.75, metal);
      solid(colliders, halfW - 4.1 + i * 1.0, -halfD + 1.75, 0.4, 0.4, 0.8);
    }
    // Flaschenregal an der Rückwand hinter der Bar
    addBox(scene, 4.0, 1.7, 0.14, halfW - 2.6, 2.0, -halfD + 0.16, standard(0x1c1424, 0.8, 0.1));
    const bottleColors = [0x3fa34d, 0xd9a441, 0xc0392b, 0x2e86c1, 0xe8e8ea, 0x8e44ad];
    for (let row = 0; row < 2; row += 1) {
      for (let i = 0; i < 11; i += 1) {
        if ((i * 3 + row) % 4 === 0) continue;
        const bottle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.06, 0.32, 8),
          standard(bottleColors[(i + row) % bottleColors.length]!, 0.3, 0.2),
        );
        bottle.position.set(halfW - 4.3 + i * 0.34, 1.45 + row * 0.5, -halfD + 0.3);
        scene.add(bottle);
      }
    }
    // Pflanzen
    for (const [px, pz] of [[-halfW + 0.7, 2.9], [halfW - 0.8, 2.8]] as const) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.62, 14), standard(0x3a3f47, 0.75, 0.1));
      pot.position.set(px, 0.31, pz);
      scene.add(pot);
      const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.7, 10), standard(0x2e8b4a, 0.85, 0));
      leaves.position.set(px, 1.45, pz);
      scene.add(leaves);
      solid(colliders, px, pz, 0.75, 0.75, 1.3);
    }
    // Kronleuchter
    const chandelier = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 18, 12),
      new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false }),
    );
    chandelier.position.set(0.2, h - 1.05, 0.6);
    scene.add(chandelier);
    const chLight = new THREE.PointLight(0xffd27a, 14, 18, 2);
    chLight.position.set(0.2, h - 1.15, 0.6);
    scene.add(chLight);
    // Neonlinie an der Rückwand
    addBox(scene, w * 0.55, 0.06, 0.05, -halfW * 0.1, h - 0.22, -halfD + 0.07, decoNeon);
  }

  const built: BuiltSafehouse = {
    scene,
    colliders,
    bed,
    locker,
    deco: {
      lights: decoLights,
      materials: [decoAccent, decoNeon],
      baseColors: [def.color, DECO_VARIANTS[0]!.neon],
      variant: 0,
    },
  };
  applySafehouseDeco(built, 0);
  return built;
}

/** Wechselt die Deko (Akzentfarbe, Lampenton, Neon) einer Wohnung. */
export function applySafehouseDeco(built: BuiltSafehouse, variant: number): void {
  const count = DECO_VARIANTS.length;
  const index = ((Math.round(variant) % count) + count) % count;
  const v = DECO_VARIANTS[index]!;
  built.deco.variant = index;
  const [accent, neon] = built.deco.materials;
  if (accent) accent.color.setHex(v.accent);
  if (neon) {
    neon.color.setHex(v.neon);
    neon.emissive.setHex(v.neon);
  }
  for (const light of built.deco.lights) {
    light.color.setHex(v.light);
  }
}

export function currentSafehouseDecoLabel(built: BuiltSafehouse): string {
  return SAFEHOUSE_DECO_LABELS[built.deco.variant] ?? SAFEHOUSE_DECO_LABELS[0]!;
}

export function disposeSafehouseRoom(built: BuiltSafehouse): void {
  const shared = new Set<THREE.Texture>();
  for (const tex of windowTextures.values()) shared.add(tex);
  built.scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        const map = (material as THREE.MeshStandardMaterial).map as THREE.Texture | undefined;
        if (map && !shared.has(map)) map.dispose();
        material.dispose();
      }
    }
  });
}
