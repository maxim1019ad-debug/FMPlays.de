import * as THREE from 'three';

/**
 * Atlas-Bündelung: viele kleine Quads (Leuchtschilder, Graffiti, Plakate) mit
 * unterschiedlichen Texturen werden über UV-Ausschnitte eines Texturatlas in EINE
 * BufferGeometry geschrieben. So braucht ein Chunk nur ein Mesh je Atlas statt ein
 * Mesh je Schild/Plakat.
 */

/** UV-Rechteck im Atlas: u0/v0 = unten links, u1/v1 = oben rechts. */
export type AtlasUV = readonly [u0: number, v0: number, u1: number, v1: number];

export interface AtlasQuad {
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  uv: AtlasUV;
  /** Optionale Vertex-Farbe (linear, Standard weiß). */
  color?: readonly [number, number, number];
}

/**
 * Rechnet ein Canvas-Rechteck (Pixel, Ursprung oben links) in Atlas-UVs um.
 * Three-Texturen haben flipY=true, deshalb liegt v=0 unten.
 */
export function pixelRectToUv(
  x: number,
  y: number,
  w: number,
  h: number,
  atlasW: number,
  atlasH: number,
): AtlasUV {
  return [x / atlasW, 1 - (y + h) / atlasH, (x + w) / atlasW, 1 - y / atlasH];
}

/**
 * Baut senkrechte Quads (lokal in der XY-Ebene, +Z = Vorderseite) als eine nicht-indizierte
 * Geometrie mit Position, Normale, UV und Farbe – kompatibel mit mergeGeometries().
 */
export function buildAtlasQuads(quads: readonly AtlasQuad[]): THREE.BufferGeometry | null {
  if (quads.length === 0) return null;
  const count = quads.length * 6;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);
  let p = 0;
  let u = 0;
  let c = 0;
  for (const quad of quads) {
    const cos = Math.cos(quad.yaw);
    const sin = Math.sin(quad.yaw);
    const hw = quad.w / 2;
    const hh = quad.h / 2;
    const cr = quad.color ? quad.color[0] : 1;
    const cg = quad.color ? quad.color[1] : 1;
    const cb = quad.color ? quad.color[2] : 1;
    // Eckpunkte: unten links, unten rechts, oben rechts, oben links (CCW von +Z).
    const corners: Array<[number, number, number, number]> = [
      [-hw, -hh, quad.uv[0], quad.uv[1]],
      [hw, -hh, quad.uv[2], quad.uv[1]],
      [hw, hh, quad.uv[2], quad.uv[3]],
      [-hw, hh, quad.uv[0], quad.uv[3]],
    ];
    const order = [0, 1, 2, 0, 2, 3];
    const nx = sin;
    const nz = cos;
    for (const index of order) {
      const [lx, ly, tu, tv] = corners[index]!;
      positions[p] = quad.x + lx * cos;
      positions[p + 1] = quad.y + ly;
      positions[p + 2] = quad.z - lx * sin;
      normals[p] = nx;
      normals[p + 1] = 0;
      normals[p + 2] = nz;
      p += 3;
      uvs[u] = tu;
      uvs[u + 1] = tv;
      u += 2;
      colors[c] = cr;
      colors[c + 1] = cg;
      colors[c + 2] = cb;
      c += 3;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}
