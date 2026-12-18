import * as THREE from 'three';
import { mulberry32 } from '../gfx/noise';
import type { ModelTemplate, TemplatePart } from './assets';

/**
 * Prozedurale Palme (CC0, zur Laufzeit erzeugt): gebogener Stamm mit Ringeln und
 * gefiederte Wedel mit Alpha-Textur. Die Geometrie ist auf Höhe 1 normalisiert
 * (Ursprung = Bodenmitte), passend zu den ModelTemplate-Vorlagen der AssetLibrary.
 */

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D-Canvas nicht verfügbar.');
  return { canvas, ctx };
}

function makeFrondTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 128;
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.clearRect(0, 0, width, height);
  const rng = mulberry32(0xfa11);
  // Ährchen (Rachis) von links (Stamm) nach rechts (Spitze)
  ctx.strokeStyle = '#4e6b2c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.quadraticCurveTo(width * 0.55, height / 2 - 6, width - 4, height / 2 + 2);
  ctx.stroke();
  const leaflets = 34;
  for (let i = 2; i < leaflets; i += 1) {
    const t = i / leaflets;
    const x = t * (width - 10);
    const curve = -6 * Math.sin(t * Math.PI);
    const y0 = height / 2 + curve;
    const len = (0.32 + 0.68 * Math.sin(Math.min(1, t * 1.08) * Math.PI)) * (height * 0.46);
    for (const side of [-1, 1]) {
      const lw = 2.2 + rng() * 1.8;
      const shade = 62 + Math.floor(rng() * 48);
      const g = 104 + Math.floor(rng() * 52);
      const b = 34 + Math.floor(rng() * 26);
      ctx.strokeStyle = `rgba(${shade},${g},${b},0.96)`;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.quadraticCurveTo(x + len * 0.42, y0 + side * len * 0.62, x + len * 0.72, y0 + side * len);
      ctx.stroke();
      // feine Spitzen
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x + len * 0.35, y0 + side * len * 0.45);
      ctx.lineTo(x + len * 0.62, y0 + side * len * 1.02);
      ctx.stroke();
    }
  }
  // Spitze
  ctx.fillStyle = '#6f9a3a';
  ctx.beginPath();
  ctx.moveTo(width - 18, height / 2 - 5);
  ctx.lineTo(width, height / 2 + 1);
  ctx.lineTo(width - 18, height / 2 + 7);
  ctx.closePath();
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function makeBarkTexture(): THREE.CanvasTexture {
  const width = 64;
  const height = 256;
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.fillStyle = '#7d6a52';
  ctx.fillRect(0, 0, width, height);
  const rng = mulberry32(0xba2b);
  // Ringel quer zum Stamm
  for (let y = 0; y < height; y += 9) {
    const shade = 70 + Math.floor(rng() * 40);
    ctx.fillStyle = `rgb(${shade + 24},${shade + 4},${shade - 20})`;
    ctx.fillRect(0, y, width, 4);
    ctx.fillStyle = `rgba(40,30,20,${0.25 + rng() * 0.3})`;
    ctx.fillRect(0, y + 4, width, 2);
  }
  // Längsrisse
  for (let i = 0; i < 26; i += 1) {
    ctx.fillStyle = `rgba(40,30,20,${0.12 + rng() * 0.18})`;
    ctx.fillRect(rng() * width, rng() * height, 1, 8 + rng() * 26);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

interface MeshBuilder {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

function pushQuad(
  b: MeshBuilder,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  uv0: [number, number],
  uv1: [number, number],
  uv2: [number, number],
  uv3: [number, number],
): void {
  const base = b.positions.length / 3;
  const pts = [p0, p1, p2, p3];
  const uvs = [uv0, uv1, uv2, uv3];
  const ux = p1[0] - p0[0];
  const uy = p1[1] - p0[1];
  const uz = p1[2] - p0[2];
  const vx = p3[0] - p0[0];
  const vy = p3[1] - p0[1];
  const vz = p3[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  for (let i = 0; i < 4; i += 1) {
    b.positions.push(pts[i]![0], pts[i]![1], pts[i]![2]);
    b.normals.push(nx, ny, nz);
    b.uvs.push(uvs[i]![0], uvs[i]![1]);
  }
  b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function buildGeometry(b: MeshBuilder): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(b.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
  geometry.setIndex(b.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildPalmTemplate(key: string, seed: number, tall: boolean): ModelTemplate {
  const rng = mulberry32(seed);
  const trunk: MeshBuilder = { positions: [], normals: [], uvs: [], indices: [] };
  const fronds: MeshBuilder = { positions: [], normals: [], uvs: [], indices: [] };
  const H = 1;
  const lean = (tall ? 0.2 : 0.28) * (rng() < 0.5 ? 1 : -1);
  const leanZ = (rng() - 0.5) * 0.18;
  const trunkTop = 0.84;
  const curve = (t: number): [number, number, number] => [
    lean * Math.pow(t, 1.7),
    t * trunkTop,
    leanZ * Math.pow(t, 1.7),
  ];
  const segments = 22;
  const sides = 8;
  const ringEvery = 2;
  for (let i = 0; i < segments; i += 1) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const c0 = curve(t0);
    const c1 = curve(t1);
    const bulge0 = i % ringEvery === 0 ? 0.0055 : 0;
    const bulge1 = (i + 1) % ringEvery === 0 ? 0.0055 : 0;
    const r0 = (tall ? 0.032 : 0.04) * (1 - 0.42 * t0) + bulge0;
    const r1 = (tall ? 0.032 : 0.04) * (1 - 0.42 * t1) + bulge1;
    for (let s = 0; s < sides; s += 1) {
      const a0 = (s / sides) * Math.PI * 2;
      const a1 = ((s + 1) / sides) * Math.PI * 2;
      const p00: [number, number, number] = [c0[0] + Math.cos(a0) * r0, c0[1], c0[2] + Math.sin(a0) * r0];
      const p01: [number, number, number] = [c0[0] + Math.cos(a1) * r0, c0[1], c0[2] + Math.sin(a1) * r0];
      const p10: [number, number, number] = [c1[0] + Math.cos(a0) * r1, c1[1], c1[2] + Math.sin(a0) * r1];
      const p11: [number, number, number] = [c1[0] + Math.cos(a1) * r1, c1[1], c1[2] + Math.sin(a1) * r1];
      pushQuad(
        trunk,
        p10,
        p00,
        p01,
        p11,
        [s / sides + 0.25, t1 * 5],
        [s / sides, t0 * 5],
        [(s + 1) / sides, t0 * 5],
        [(s + 1) / sides + 0.25, t1 * 5],
      );
    }
  }
  const crown = curve(1);
  // Krone (dunkler Stammkopf)
  const crownR = tall ? 0.026 : 0.03;
  for (let s = 0; s < sides; s += 1) {
    const a0 = (s / sides) * Math.PI * 2;
    const a1 = ((s + 1) / sides) * Math.PI * 2;
    const p0: [number, number, number] = [crown[0] + Math.cos(a0) * crownR, crown[1], crown[2] + Math.sin(a0) * crownR];
    const p1: [number, number, number] = [crown[0] + Math.cos(a1) * crownR, crown[1], crown[2] + Math.sin(a1) * crownR];
    const tip: [number, number, number] = [crown[0], crown[1] + 0.04, crown[2]];
    const base = trunk.positions.length / 3;
    trunk.positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], tip[0], tip[1], tip[2]);
    trunk.normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    trunk.uvs.push(0, 0, 1, 0, 0.5, 1);
    trunk.indices.push(base, base + 1, base + 2);
  }

  const frondCount = tall ? 13 : 11;
  const spread = tall ? 0.36 : 0.4;
  for (let f = 0; f < frondCount; f += 1) {
    const yaw = (f / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.32;
    const droop = 0.1 + rng() * 0.12;
    const len = spread * (0.82 + rng() * 0.34);
    const rise = 0.05 + rng() * 0.05;
    const width = 0.085 + rng() * 0.025;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const steps = 5;
    let prevL: [number, number, number] | null = null;
    let prevR: [number, number, number] | null = null;
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      const dist = len * t;
      const y = crown[1] + rise * Math.sin(t * Math.PI * 0.9) - droop * t * t * 1.5;
      const x = crown[0] + cosY * dist;
      const z = crown[2] + sinY * dist;
      const w = width * Math.sin(Math.min(1, t * 1.12) * Math.PI * 0.92) * (1 - t * 0.25);
      // Querrichtung (senkrecht zur Wedelrichtung in der Ebene)
      const sx = -sinY * w;
      const sz = cosY * w;
      const l: [number, number, number] = [x + sx, y, z + sz];
      const r: [number, number, number] = [x - sx, y, z - sz];
      if (prevL && prevR) {
        const t0 = (k - 1) / steps;
        pushQuad(
          fronds,
          prevL,
          prevR,
          r,
          l,
          [t0, 0],
          [t0, 1],
          [t, 1],
          [t, 0],
        );
      }
      prevL = l;
      prevR = r;
    }
  }
  // Kokosnüsse
  const nutR = 0.024;
  for (let n = 0; n < 3; n += 1) {
    const a = (n / 3) * Math.PI * 2 + 0.4;
    const cx = crown[0] + Math.cos(a) * nutR * 1.1;
    const cz = crown[2] + Math.sin(a) * nutR * 1.1;
    const cy = crown[1] - nutR * 1.3;
    for (let s = 0; s < 6; s += 1) {
      const a0 = (s / 6) * Math.PI * 2;
      const a1 = ((s + 1) / 6) * Math.PI * 2;
      const p0: [number, number, number] = [cx + Math.cos(a0) * nutR, cy + nutR * 0.7, cz + Math.sin(a0) * nutR];
      const p1: [number, number, number] = [cx + Math.cos(a1) * nutR, cy + nutR * 0.7, cz + Math.sin(a1) * nutR];
      const p2: [number, number, number] = [cx + Math.cos(a1) * nutR * 0.5, cy - nutR, cz + Math.sin(a1) * nutR * 0.5];
      const p3: [number, number, number] = [cx + Math.cos(a0) * nutR * 0.5, cy - nutR, cz + Math.sin(a0) * nutR * 0.5];
      pushQuad(trunk, p0, p1, p2, p3, [0, 0], [1, 0], [1, 1], [0, 1]);
    }
  }

  const trunkGeo = buildGeometry(trunk);
  const frondGeo = buildGeometry(fronds);

  const trunkMat = new THREE.MeshStandardMaterial({
    map: makeBarkTexture(),
    color: 0xb8a488,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });
  const frondMat = new THREE.MeshStandardMaterial({
    map: makeFrondTexture(),
    color: 0xdfe8cc,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
    alphaTest: 0.35,
    envMapIntensity: 0.4,
  });
  frondMat.alphaToCoverage = true;

  const parts: TemplatePart[] = [
    { geometry: trunkGeo, material: trunkMat },
    { geometry: frondGeo, material: frondMat },
  ];

  const box = new THREE.Box3();
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    box.union(part.geometry.boundingBox!);
    part.geometry.computeBoundingSphere();
  }
  const size = box.getSize(new THREE.Vector3());
  const triangles = parts.reduce((sum, part) => {
    const index = part.geometry.getIndex();
    return sum + Math.floor((index ? index.count : part.geometry.getAttribute('position').count) / 3);
  }, 0);

  return {
    key,
    category: 'nature',
    parts,
    aspectX: Math.max(0.2, size.x / H),
    aspectZ: Math.max(0.2, size.z / H),
    triangles,
  };
}

export function createPalmTemplates(): ModelTemplate[] {
  return [buildPalmTemplate('palm-a', 0x9a1a, true), buildPalmTemplate('palm-b', 0x4c8b, false)];
}
