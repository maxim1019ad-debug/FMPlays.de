import * as THREE from 'three';

/**
 * Leichter Geometrie-Sammler: sammelt Quads, Kästen, Dreiecke und Rampen mit Vertex-Farben
 * und optional Weltkarten-UVs (für gekachelte Boden-/Gehwegtexturen) und baut daraus EINE
 * BufferGeometry. So wird pro Chunk und Materialart nur ein Draw Call erzeugt.
 */
export class GeoBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly tmpColor = new THREE.Color();
  private vertexCount = 0;

  get isEmpty(): boolean {
    return this.vertexCount === 0;
  }

  get vertexTotal(): number {
    return this.vertexCount;
  }

  private setColor(color: number | THREE.Color): void {
    if (typeof color === 'number') this.tmpColor.setHex(color, THREE.SRGBColorSpace);
    else this.tmpColor.copy(color);
    // Vertex-Farben sind linear (Three erwartet lineare Werte in Farbe-Attributen).
    this.tmpColor.convertSRGBToLinear();
  }

  private pushVertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
  ): void {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.colors.push(this.tmpColor.r, this.tmpColor.g, this.tmpColor.b);
    this.vertexCount += 1;
  }

  /** Fügt ein Viereck als 2 Dreiecke hinzu. Die Punkte müssen gegen den Uhrzeigersinn (von außen) laufen. */
  addQuadPoints(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    color: number | THREE.Color,
    uvScale = 0,
  ): void {
    this.setColor(color);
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
    const uvOf = (p: [number, number, number]): [number, number] => {
      if (uvScale <= 0) return [0, 0];
      if (Math.abs(ny) >= 0.7) return [p[0] / uvScale, p[2] / uvScale];
      if (Math.abs(nx) > Math.abs(nz)) return [p[2] / uvScale, p[1] / uvScale];
      return [p[0] / uvScale, p[1] / uvScale];
    };
    const uvs = [uvOf(p0), uvOf(p1), uvOf(p2), uvOf(p3)];
    const order = [0, 1, 2, 0, 2, 3];
    const pts = [p0, p1, p2, p3];
    for (const index of order) {
      const p = pts[index]!;
      const uv = uvs[index]!;
      this.pushVertex(p[0], p[1], p[2], nx, ny, nz, uv[0], uv[1]);
    }
  }

  /** Viereck mit frei wählbaren UV-Koordinaten (für gekachelte Fassaden mit Versatz). */
  addQuadUV(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    color: number | THREE.Color,
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    uv3: [number, number],
  ): void {
    this.setColor(color);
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
    const pts = [p0, p1, p2, p3];
    const uvs = [uv0, uv1, uv2, uv3];
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const p = pts[index]!;
      const uv = uvs[index]!;
      this.pushVertex(p[0], p[1], p[2], nx, ny, nz, uv[0], uv[1]);
    }
  }

  /** Senkrechter Zylinder (oder Kegelstumpf) mit Deckel, UVs in Weltmetern. */
  addCylinder(
    cx: number,
    baseY: number,
    cz: number,
    rBottom: number,
    rTop: number,
    height: number,
    sides: number,
    color: number,
    uvScale = 4,
    capTop = true,
  ): void {
    this.setColor(color);
    const n = Math.max(3, Math.round(sides));
    const circum = Math.max(rBottom, rTop) * Math.PI * 2;
    for (let i = 0; i < n; i += 1) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * rBottom;
      const z0 = cz + Math.sin(a0) * rBottom;
      const x1 = cx + Math.cos(a1) * rBottom;
      const z1 = cz + Math.sin(a1) * rBottom;
      const x2 = cx + Math.cos(a1) * rTop;
      const z2 = cz + Math.sin(a1) * rTop;
      const x3 = cx + Math.cos(a0) * rTop;
      const z3 = cz + Math.sin(a0) * rTop;
      const u0 = (i / n) * (uvScale > 0 ? circum / uvScale : 1);
      const u1 = ((i + 1) / n) * (uvScale > 0 ? circum / uvScale : 1);
      const v0 = uvScale > 0 ? baseY / uvScale : 0;
      const v1 = uvScale > 0 ? (baseY + height) / uvScale : 1;
      // Außenseite: von außen gesehen gegen den Uhrzeigersinn.
      this.addQuadUV(
        [x1, baseY, z1],
        [x0, baseY, z0],
        [x3, baseY + height, z3],
        [x2, baseY + height, z2],
        color,
        [u1, v0],
        [u0, v0],
        [u0, v1],
        [u1, v1],
      );
    }
    if (capTop) {
      const center: [number, number, number] = [cx, baseY + height, cz];
      for (let i = 0; i < n; i += 1) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        const p0: [number, number, number] = [cx + Math.cos(a0) * rTop, baseY + height, cz + Math.sin(a0) * rTop];
        const p1: [number, number, number] = [cx + Math.cos(a1) * rTop, baseY + height, cz + Math.sin(a1) * rTop];
        const uv = (p: [number, number, number]): [number, number] => [
          uvScale > 0 ? (p[0] - cx) / uvScale + 0.5 : 0.5,
          uvScale > 0 ? (p[2] - cz) / uvScale + 0.5 : 0.5,
        ];
        this.addQuadUV(p0, p1, center, center, color, uv(p0), uv(p1), uv(center), uv(center));
      }
    }
  }

  addTriangle(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    color: number | THREE.Color,
    uvScale = 0,
  ): void {
    this.setColor(color);
    const ux = p1[0] - p0[0];
    const uy = p1[1] - p0[1];
    const uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0];
    const vy = p2[1] - p0[1];
    const vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const p of [p0, p1, p2]) {
      const u = uvScale > 0 ? (Math.abs(ny) >= 0.7 ? p[0] / uvScale : p[2] / uvScale) : 0;
      const v = uvScale > 0 ? (Math.abs(ny) >= 0.7 ? p[2] / uvScale : p[1] / uvScale) : 0;
      this.pushVertex(p[0], p[1], p[2], nx, ny, nz, u, v);
    }
  }

  /** Waagerechtes Quad (Boden) bei Höhe y, optional um yaw gedreht. */
  addGroundQuad(cx: number, cz: number, sx: number, sz: number, y: number, color: number, uvScale = 0, yaw = 0): void {
    const hx = sx / 2;
    const hz = sz / 2;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const rot = (lx: number, lz: number): [number, number] => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos];
    const a = rot(-hx, hz);
    const b = rot(hx, hz);
    const c = rot(hx, -hz);
    const d = rot(-hx, -hz);
    this.addQuadPoints([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]], color, uvScale);
  }

  /** Quad in XZ mit Höhenänderung in Z: y0 bei z0 (Nordkante), y1 bei z1 (Südkante). */
  addSlopedQuadZ(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, color: number, uvScale = 0): void {
    const a: [number, number, number] = [x0, y1, z1];
    const b: [number, number, number] = [x1, y1, z1];
    const c: [number, number, number] = [x1, y0, z0];
    const d: [number, number, number] = [x0, y0, z0];
    this.addQuadPoints(a, b, c, d, color, uvScale);
  }

  /** Achsenparalleler Quader (ohne Unterseite), optional um yaw gedreht. */
  addBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: number, yaw = 0, uvScale = 0): void {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const w = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cos + lz * sin,
      cy + ly,
      cz - lx * sin + lz * cos,
    ];
    // +Y (oben)
    this.addQuadPoints(w(-hx, hy, hz), w(hx, hy, hz), w(hx, hy, -hz), w(-hx, hy, -hz), color, uvScale);
    // -Z (Norden) und +Z (Süden)
    this.addQuadPoints(w(-hx, -hy, -hz), w(hx, -hy, -hz), w(hx, hy, -hz), w(-hx, hy, -hz), color, uvScale);
    this.addQuadPoints(w(hx, -hy, hz), w(-hx, -hy, hz), w(-hx, hy, hz), w(hx, hy, hz), color, uvScale);
    // +X (Osten) und -X (Westen)
    this.addQuadPoints(w(hx, -hy, hz), w(hx, -hy, -hz), w(hx, hy, -hz), w(hx, hy, hz), color, uvScale);
    this.addQuadPoints(w(-hx, -hy, -hz), w(-hx, -hy, hz), w(-hx, hy, hz), w(-hx, hy, -hz), color, uvScale);
  }

  /** Schräge Rampe: lokal +X ist die Auffahrtrichtung (0 → height ansteigend), Basis bei baseY. */
  addRamp(cx: number, cz: number, baseY: number, yaw: number, length: number, width: number, height: number, color: number, sideColor: number): void {
    const hl = length / 2;
    const hw = width / 2;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const w = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cos + lz * sin,
      baseY + ly,
      cz - lx * sin + lz * cos,
    ];
    // Schräge Oberseite
    this.addQuadPoints(w(-hl, 0.01, hw), w(hl, height, hw), w(hl, height, -hw), w(-hl, 0.01, -hw), color);
    // Rückwand
    this.addQuadPoints(w(hl, 0, hw), w(hl, 0, -hw), w(hl, height, -hw), w(hl, height, hw), sideColor);
    // Seitenwangen (Dreiecke)
    this.addTriangle(w(-hl, 0, hw), w(hl, 0, hw), w(hl, height, hw), sideColor);
    this.addTriangle(w(hl, 0, -hw), w(-hl, 0, -hw), w(hl, height, -hw), sideColor);
    // Gelbe Markierung an der Sprungkante
    this.addBox(
      cx + hl * cos,
      baseY + height + 0.03,
      cz - hl * sin,
      Math.abs(cos) * 0.5 + Math.abs(sin) * width * 0.9,
      0.06,
      Math.abs(sin) * 0.5 + Math.abs(cos) * width * 0.9,
      0xf0c232,
      yaw,
    );
  }

  /** Waagerechte Scheibe (Kanaldeckel, Pfütze, Ölfleck) aus Dreiecken. */
  addDisc(
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    y: number,
    color: number | THREE.Color,
    segments = 10,
    uvScale = 0,
    yaw = 0,
    wobble = 0,
  ): void {
    this.setColor(color);
    const n = Math.max(5, Math.round(segments));
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const r: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const wob = 1 + wobble * Math.sin(a * 3 + yaw * 5 + i * 0.3);
      const lx = Math.cos(a) * rx * wob;
      const lz = Math.sin(a) * rz * wob;
      r.push(cx + lx * cos + lz * sin, y, cz - lx * sin + lz * cos);
    }
    const uvOf = (x: number, z: number): [number, number] =>
      uvScale > 0 ? [(x - cx) / uvScale + 0.5, (z - cz) / uvScale + 0.5] : [0.5, 0.5];
    const centerUv = uvOf(cx, cz);
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const x0 = r[i * 3]!;
      const z0 = r[i * 3 + 2]!;
      const x1 = r[j * 3]!;
      const z1 = r[j * 3 + 2]!;
      const uv0 = uvOf(x0, z0);
      const uv1 = uvOf(x1, z1);
      this.pushVertex(cx, y, cz, 0, 1, 0, centerUv[0], centerUv[1]);
      this.pushVertex(x0, y, z0, 0, 1, 0, uv0[0], uv0[1]);
      this.pushVertex(x1, y, z1, 0, 1, 0, uv1[0], uv1[1]);
    }
  }

  build(): THREE.BufferGeometry | null {
    if (this.vertexCount === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return geometry;
  }
}
