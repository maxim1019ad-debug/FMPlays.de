import * as THREE from 'three';
import type { PbrSet } from './assets.ts';
import { pointAtDistance, type TrackPath } from '../sim/track.ts';

export type V3 = [number, number, number];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rgb(hex: number): V3 {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

export function yawQuat(yaw: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
}

/** Sammelt Dreiecke, verschmilzt sie zu einer Geometrie (ein Draw-Call pro Material). */
export class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, color: V3): void {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, v);
    this.col.push(color[0], color[1], color[2]);
  }

  /** Viereck a-b-c-d gegen den Uhrzeigersinn von der Vorderseite gesehen. */
  quad(a: V3, b: V3, c: V3, d: V3, uvs: [number, number][], color: V3 = [1, 1, 1]): void {
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-8) return;
    nx /= len;
    ny /= len;
    nz /= len;
    const tris: Array<[number, number, number]> = [
      [0, 1, 2],
      [0, 2, 3],
    ];
    const pts = [a, b, c, d];
    for (const tri of tris) {
      for (const i of tri) {
        const p = pts[i]!;
        const t = uvs[i]!;
        this.vertex(p[0], p[1], p[2], nx, ny, nz, t[0], t[1], color);
      }
    }
  }

  /** Waagerechtes Viereck (Boden/Straße), das immer nach oben zeigt. */
  groundQuad(p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number], y: number, uvs: [number, number][], color: V3 = [1, 1, 1]): void {
    const ny = (p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]);
    const P = (p: [number, number]): V3 => [p[0], y, p[1]];
    if (ny >= 0) {
      this.quad(P(p0), P(p1), P(p2), P(p3), uvs, color);
    } else {
      this.quad(P(p0), P(p3), P(p2), P(p1), [uvs[0]!, uvs[3]!, uvs[2]!, uvs[1]!], color);
    }
  }

  /** Übernimmt eine vorhandene Geometrie (Box, Zylinder, Band …) mit Matrix und Farbe. */
  addGeometry(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, color: V3 = [1, 1, 1]): void {
    const src = geo.index ? geo.toNonIndexed() : geo.clone();
    src.applyMatrix4(matrix);
    const p = src.getAttribute('position');
    const n = src.getAttribute('normal');
    const t = src.getAttribute('uv');
    for (let i = 0; i < p.count; i += 1) {
      this.vertex(
        p.getX(i), p.getY(i), p.getZ(i),
        n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0,
        t ? t.getX(i) : 0, t ? t.getY(i) : 0,
        color,
      );
    }
    src.dispose();
  }

  addBox(w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0, color: V3 = [1, 1, 1]): void {
    const geo = new THREE.BoxGeometry(w, h, d);
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), yawQuat(yaw), new THREE.Vector3(1, 1, 1));
    this.addGeometry(geo, matrix, color);
    geo.dispose();
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeBoundingSphere();
    return geo;
  }
}

export interface WallMeta {
  seed: number;
  /** 0 = Haus/Reihenhaus (kleinere Fenster), 1 = Block/Turm. */
  kind: number;
  /** 1 = Erdgeschoss hat Läden, dort keine Fenster im Shader. */
  skipGround: number;
  halfW: number;
  height: number;
  /** Lokale u-Position einer Haustür, unter der das Erdgeschoss-Fenster im Shader frei bleibt. */
  doorU?: number;
  /** 1 = keine Fenster im Shader (Altstadt hat echte Fenstergeometrie) + Verwitterung. */
  plain?: number;
}

/** Wie Builder, zusätzlich mit Attributen für den Fenster-Shader. */
export class WallBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  seed: number[] = [];
  kind: number[] = [];
  skip: number[] = [];
  dim: number[] = [];
  door: number[] = [];
  plain: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  addQuad(a: V3, b: V3, c: V3, d: V3, uvs: [number, number][], color: V3, meta: WallMeta): void {
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-8) return;
    nx /= len;
    ny /= len;
    nz /= len;
    const pts = [a, b, c, a, c, d];
    const tuv = [uvs[0]!, uvs[1]!, uvs[2]!, uvs[0]!, uvs[2]!, uvs[3]!];
    for (let i = 0; i < 6; i += 1) {
      const p = pts[i]!;
      const t = tuv[i]!;
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.uv.push(t[0], t[1]);
      this.col.push(color[0], color[1], color[2]);
      this.seed.push(meta.seed);
      this.kind.push(meta.kind);
      this.skip.push(meta.skipGround);
      this.dim.push(meta.halfW, meta.height);
      this.door.push(meta.doorU ?? 999);
      this.plain.push(meta.plain ?? 0);
    }
  }

  build(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(this.seed, 1));
    geo.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    geo.setAttribute('aSkip', new THREE.Float32BufferAttribute(this.skip, 1));
    geo.setAttribute('aDim', new THREE.Float32BufferAttribute(this.dim, 2));
    geo.setAttribute('aDoor', new THREE.Float32BufferAttribute(this.door, 1));
    geo.setAttribute('aPlain', new THREE.Float32BufferAttribute(this.plain, 1));
    geo.computeBoundingSphere();
    return geo;
  }
}

/** Band entlang der Strecke zwischen zwei Quer-Versätzen (nicht geschlossen). */
export function ribbonRange(
  path: TrackPath,
  sStart: number,
  sEnd: number,
  lateralA: number,
  lateralB: number,
  yA: number,
  yB: number,
  tileAlong: number,
  acrossRepeat: number,
): THREE.BufferGeometry {
  const span = sEnd - sStart;
  const steps = Math.max(1, Math.ceil(span / 2.5));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const s = sStart + (span * i) / steps;
    const p = pointAtDistance(s, path);
    positions.push(p.x + p.nx * lateralA, yA, p.z + p.nz * lateralA);
    positions.push(p.x + p.nx * lateralB, yB, p.z + p.nz * lateralB);
    const v = s / tileAlong;
    uvs.push(0, v, acrossRepeat, v);
    if (i < steps) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Satteldach als lokale Geometrie (First entlang X), UVs in Metern/1,3. */
export function roofGeometry(w: number, d: number, rh: number, overhang = 0.45): THREE.BufferGeometry {
  const W = w / 2 + overhang;
  const D = d / 2 + overhang;
  const A: V3 = [-W, 0, D];
  const B: V3 = [W, 0, D];
  const C: V3 = [W, 0, -D];
  const E: V3 = [-W, 0, -D];
  const F: V3 = [W, rh, 0];
  const G: V3 = [-W, rh, 0];
  const tris: Array<[V3, V3, V3]> = [
    [A, B, F], [A, F, G],
    [C, E, G], [C, G, F],
    [B, C, F], [E, A, G],
  ];
  const slope = Math.hypot(D, rh);
  const s = 1.3;
  const uvTris: Array<[number, number][]> = [
    [[0, 0], [2 * W / s, 0], [2 * W / s, slope / s]],
    [[0, 0], [2 * W / s, slope / s], [0, slope / s]],
    [[0, 0], [2 * W / s, 0], [2 * W / s, slope / s]],
    [[0, 0], [2 * W / s, slope / s], [0, slope / s]],
    [[0, 0], [2 * D / s, 0], [D / s, rh / s]],
    [[0, 0], [2 * D / s, 0], [D / s, rh / s]],
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let t = 0; t < tris.length; t += 1) {
    const tri = tris[t]!;
    const tuv = uvTris[t]!;
    for (let k = 0; k < 3; k += 1) {
      positions.push(tri[k]![0], tri[k]![1], tri[k]![2]);
      uvs.push(tuv[k]![0], tuv[k]![1]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export interface InstancedItem {
  matrix: THREE.Matrix4;
  color?: THREE.Color;
}

export function makeInstanced(geometry: THREE.BufferGeometry, material: THREE.Material, items: InstancedItem[], name: string): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  mesh.count = items.length;
  let hasColor = false;
  for (const item of items) if (item.color) hasColor = true;
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    mesh.setMatrixAt(i, item.matrix);
    if (hasColor) mesh.setColorAt(i, item.color ?? white);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = name;
  return mesh;
}

/** Wandmaterial mit Fenster-Shader: Raster im Shader, Hash entscheidet über Licht, Rahmen und Spiegelung. */
export function createWallMaterial(
  pbr: PbrSet,
  nightUniform: { value: number },
  damagePbr?: PbrSet,
): THREE.MeshStandardMaterial {
  const damageMapUniform = { value: (damagePbr ?? pbr).map };
  const damageRoughUniform = { value: (damagePbr ?? pbr).roughnessMap ?? (damagePbr ?? pbr).map };
  const damageAoUniform = { value: (damagePbr ?? pbr).aoMap ?? (damagePbr ?? pbr).map };
  const tile = 3.4;
  const mat = new THREE.MeshStandardMaterial({
    map: repeatOf(pbr.map, 1 / tile),
    normalMap: repeatOf(pbr.normalMap, 1 / tile),
    roughnessMap: repeatOf(pbr.roughnessMap, 1 / tile),
    aoMap: repeatOf(pbr.aoMap, 1 / tile),
    aoMapIntensity: 0.7,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
    envMapIntensity: 0.9,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = nightUniform;
    shader.uniforms.uDamageMap = damageMapUniform;
    shader.uniforms.uDamageRough = damageRoughUniform;
    shader.uniforms.uDamageAo = damageAoUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aSeed;
        attribute float aKind;
        attribute float aSkip;
        attribute vec2 aDim;
        attribute float aDoor;
        attribute float aPlain;
        varying vec2 vFac;
        varying float vSeed;
        varying float vKind;
        varying float vSkip;
        varying vec2 vDim;
        varying float vDoor;
        varying float vPlain;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFac = uv;
        vSeed = aSeed;
        vKind = aKind;
        vSkip = aSkip;
        vDim = aDim;
        vDoor = aDoor;
        vPlain = aPlain;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uNight;
        uniform sampler2D uDamageMap;
        uniform sampler2D uDamageRough;
        uniform sampler2D uDamageAo;
        varying vec2 vFac;
        varying float vSeed;
        varying float vKind;
        varying float vSkip;
        varying vec2 vDim;
        varying float vDoor;
        varying float vPlain;
        float vgHash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float vgSpacing = mix(2.55, 3.05, vKind);
        float vgFloorH = mix(2.85, 3.25, vKind);
        float vgGround = mix(1.0, 1.5, vKind);
        float vgWinW = mix(1.05, 1.55, vKind);
        float vgWinH = mix(1.25, 1.72, vKind);
        float vgU = vFac.x;
        float vgV = vFac.y;
        float vgHalfW = max(vDim.x, 0.01);
        float vgUsable = floor(max(0.0, (vgHalfW - 1.05) / vgSpacing));
        float vgCol = floor(vgU / vgSpacing + 0.5);
        float vgCx = vgCol * vgSpacing;
        float vgRow = floor((vgV - vgGround - 0.42 - vgWinH * 0.5) / vgFloorH + 0.5);
        float vgCy = vgGround + 0.42 + vgWinH * 0.5 + vgRow * vgFloorH;
        float vgDx = abs(vgU - vgCx);
        float vgDy = abs(vgV - vgCy);
        float vgIn = step(abs(vgCol), vgUsable) * step(-0.5 + vSkip, vgRow) * step(vgCy + vgWinH * 0.5 + 0.22, vDim.y - 0.22);
        vgIn *= 1.0 - step(abs(vgU - vDoor), 0.82) * (1.0 - step(0.5, vgRow));
        vgIn *= 1.0 - step(0.5, vPlain);
        float vgWinM = step(vgDx, vgWinW * 0.5) * step(vgDy, vgWinH * 0.5) * vgIn;
        float vgFrameM = step(vgDx, vgWinW * 0.5 + 0.13) * step(vgDy, vgWinH * 0.5 + 0.15) * vgIn;
        vgWinM *= 1.0 - step(vgDx, 0.05) * step(0.5, vKind);
        float vgGlass = clamp(vgWinM, 0.0, 1.0);
        vec2 vgCell = vec2(vgCol * (vgU < 0.0 ? 1.0 : 2.0) + 31.0, vgRow + (vgU < 0.0 ? 0.0 : 57.0));
        vec2 vgKey = vgCell + vec2(fract(vSeed * 0.137) * 91.7, fract(vSeed * 0.713) * 57.3);
        float vgShade = 0.65 + 0.5 * vgHash(vgKey * 1.7 + 3.1);
        float vgTemp = vgHash(vgKey * 2.3 + 7.9);
        float vgBright = 0.42 + 0.58 * vgHash(vgKey * 3.1 + 1.7);
        float vgCurtain = step(0.5, vgHash(vgKey * 4.3 + 5.3));
        float vgSlats = 1.0 - 0.5 * vgCurtain * step(0.5, fract((vgV - (vgCy - vgWinH * 0.5)) * 5.5));
        vec3 vgWarm = vec3(1.0, 0.56, 0.24);
        vec3 vgCool = vec3(0.48, 0.66, 1.0);
        vec3 vgLightCol = mix(vgWarm, vgCool, step(vgTemp, 0.16));
        float vgLitChance = mix(0.52, 0.66, vKind);
        float vgLitM = step(vgLitChance, vgHash(vgKey * 5.7 + 2.9)) * step(0.5, uNight) * vgGlass;
        vec3 vgLit = vgLightCol * (vgBright * vgSlats * 1.35) * vgLitM;
        vec3 vgFrameCol = mix(vec3(0.62, 0.58, 0.5), vec3(0.075, 0.08, 0.085), vKind);
        diffuseColor.rgb = mix(diffuseColor.rgb, vgFrameCol, vgFrameM * 0.9);
        vec3 vgGlassCol = vec3(0.035, 0.045, 0.06) * vgShade;
        diffuseColor.rgb = mix(diffuseColor.rgb, vgGlassCol, vgGlass);
        diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.0, 1.1, vgV));
        float vgWin = vgGlass;
        float vgPlainM = step(0.5, vPlain);
        float vgH = max(vDim.y, 1.0);
        // Verwitterung der Altstadt mit CC0-Maske damaged_plaster: weiche Ränder, kein Kachelmuster.
        vec2 vgDUv = vFac * 0.18 + vec2(fract(vSeed * 0.0137) * 3.7, fract(vSeed * 0.0071) * 2.9);
        vec3 vgDmg = texture2D(uDamageMap, vgDUv).rgb;
        float vgDmgAo = texture2D(uDamageAo, vgDUv).r;
        float vgDmgR = texture2D(uDamageRough, vgDUv).r;
        float vgRed = clamp((vgDmg.r - vgDmg.b) * 2.6, 0.0, 1.0);
        float vgLum = dot(vgDmg, vec3(0.3, 0.59, 0.11));
        float vgMask = smoothstep(0.10, 0.46, vgRed + (0.62 - vgLum) * 0.45);
        float vgLow = smoothstep(0.15, 1.6, vgV) * (1.0 - smoothstep(vgH * 0.68, vgH * 0.95, vgV));
        float vgPatch = vgMask * mix(0.6, 1.0, vgLow) * vgPlainM;
        vec3 vgDmgCol = vgDmg * (0.56 + diffuseColor.rgb * 0.62) * 1.12;
        diffuseColor.rgb = mix(diffuseColor.rgb, vgDmgCol, vgPatch * 0.95);
        // Risse und Schmutz aus der AO-Karte, Schmutz nach unten zunehmend.
        diffuseColor.rgb *= mix(1.0, 0.74 + 0.26 * vgDmgAo, vgPlainM * (1.0 - vgPatch) * 0.55);
        float vgDirtBand = smoothstep(2.4, 0.0, vgV) * (0.55 + 0.45 * vgDmgR);
        vec3 vgDirty = diffuseColor.rgb * vec3(0.46, 0.41, 0.34);
        diffuseColor.rgb = mix(diffuseColor.rgb, vgDirty, vgPlainM * vgDirtBand * 0.72);
        float vgWinFinal = vgWin;`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.16, vgWinFinal);
        metalnessFactor = mix(metalnessFactor, 0.5, vgWinFinal);
        roughnessFactor = mix(roughnessFactor, 0.7 + 0.24 * vgDmgR, vgPatch * 0.85);
        metalnessFactor = mix(metalnessFactor, 0.0, vgPatch);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vgLit;`,
      );
  };
  mat.customProgramCacheKey = () => 'vollgas-wall-v5';
  return mat;
}

function repeatOf(texture: THREE.Texture | null, repeat: number): THREE.Texture | null {
  if (!texture) return null;
  const copy = texture.clone();
  copy.wrapS = THREE.RepeatWrapping;
  copy.wrapT = THREE.RepeatWrapping;
  copy.repeat.set(repeat, repeat);
  copy.needsUpdate = true;
  return copy;
}

export function createPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Verlauf für die Fake-Lichtkegel der Laternen: oben hell, unten transparent. */
export function createConeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.16, 'rgba(255,255,255,0.42)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export function createPuddleAlpha(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const blobs: Array<[number, number, number]> = [
      [64, 64, 52], [40, 58, 30], [84, 66, 32], [60, 44, 26], [66, 86, 28],
    ];
    for (const [cx, cy, r] of blobs) {
      const grad = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.72, 'rgba(255,255,255,0.8)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** Laub-Textur für gekreuzte Baumflächen (Canvas, keine fremde Datei). */
export function createFoliageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rng = mulberry32(77123);
    const greens = ['#2c4420', '#385427', '#45662c', '#557a33', '#63883a', '#748a3c', '#4d6b2a'];
    ctx.clearRect(0, 0, 256, 256);
    // Ein paar dunkle Zweige in der Mitte.
    ctx.strokeStyle = 'rgba(38,29,18,0.85)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + rng() * 0.5;
      ctx.beginPath();
      ctx.moveTo(128, 165);
      ctx.lineTo(128 + Math.cos(ang) * (52 + rng() * 34), 135 + Math.sin(ang) * (46 + rng() * 28));
      ctx.stroke();
    }
    for (let i = 0; i < 190; i += 1) {
      const ang = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.62) * 104;
      const x = 128 + Math.cos(ang) * rad;
      const y = 122 + Math.sin(ang) * rad * 0.92;
      const len = 13 + rng() * 17;
      const wid = 6 + rng() * 7;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng() * Math.PI);
      ctx.fillStyle = greens[Math.floor(rng() * greens.length)]!;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, 0, len, wid, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Schild-Atlas für die neuen Viertel: oben HAFEN, unten ALTSTADT (keine Marken). */
export function createDistrictSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const rows: Array<[string, string, string, string]> = [
    ['HAFEN', '#16324a', '#f2e7cd', '#8fb7c9'],
    ['ALTSTADT', '#4a2019', '#f5e3c2', '#d6a56b'],
  ];
  if (ctx) {
    rows.forEach(([text, bg, fg, border], i) => {
      const y = i * 192;
      ctx.fillStyle = bg;
      ctx.fillRect(0, y, 768, 192);
      ctx.strokeStyle = border;
      ctx.lineWidth = 10;
      ctx.strokeRect(16, y + 16, 736, 160);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let size = 116;
      ctx.font = `900 ${size}px Georgia, 'Times New Roman', serif`;
      while (ctx.measureText(text).width > 640 && size > 40) {
        size -= 4;
        ctx.font = `900 ${size}px Georgia, 'Times New Roman', serif`;
      }
      ctx.fillText(text, 384, y + 100);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Weicher Kontaktschatten (dunkler Kern, weicher Rand) für Container und Häuser. */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.72)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** Werbeschilder-Atlas mit erfundenen Laden Namen (keine echten Marken). */
export function createSignAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const cells: Array<[string, string, string]> = [
    ['CAFÉ', '#3a1f1a', '#f6e3b4'],
    ['BÄCKEREI', '#f1e4c6', '#5a2c17'],
    ['MARKT', '#1f3a2c', '#f1e7c9'],
    ['BLUMEN', '#2c2a44', '#f3d9e8'],
    ['KIOSK', '#7a2a1e', '#ffe9c2'],
    ['PIZZA', '#1d2f22', '#f7e7bf'],
    ['BUCHLADEN', '#243a52', '#f0e4c8'],
    ['FRISEUR', '#4a1f33', '#f7e0d0'],
  ];
  if (ctx) {
    const cw = 256;
    const ch = 128;
    cells.forEach(([text, bg, fg], i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = col * cw;
      const y = row * ch;
      ctx.fillStyle = '#121316';
      ctx.fillRect(x, y, cw, ch);
      ctx.fillStyle = bg;
      ctx.fillRect(x + 5, y + 5, cw - 10, ch - 10);
      ctx.strokeStyle = fg;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 12, y + 12, cw - 24, ch - 24);
      ctx.globalAlpha = 1;
      ctx.fillStyle = fg;
      ctx.font = '900 52px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const maxW = cw - 44;
      let size = 52;
      while (ctx.measureText(text).width > maxW && size > 24) {
        size -= 2;
        ctx.font = `900 ${size}px Arial, Helvetica, sans-serif`;
      }
      ctx.fillText(text, x + cw / 2, y + ch / 2 + 3);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
