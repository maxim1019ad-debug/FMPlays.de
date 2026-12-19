import * as THREE from 'three';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { ColliderWorld } from '../world/colliders';
import {
  GRAVEL_TRACK,
  GRAVEL_TRACK_WIDTH,
  HUT,
  MOUNTAIN_ROAD,
  MOUNTAIN_ROAD_WIDTH,
  OUTSKIRTS_MAX_X,
  OUTSKIRTS_MIN_X,
  OUTSKIRTS_MIN_Z,
  OUTSKIRTS_MAX_Z,
  OUTSKIRTS_RAMPS,
  TUNNEL,
  VIEWPOINTS,
  isInOutskirtsTunnel,
  mountainRidgeHeight,
  nearestGravelTrack,
  nearestMountainRoad,
  outskirtsGroundHeight,
  type OutskirtsRoadPoint,
} from './mountainPlan';

export interface OutskirtsWorldOptions {
  colliders: ColliderWorld;
  parent: THREE.Object3D;
  preset: GraphicsPresetName;
}

interface Bucket {
  positions: number[];
  normals: number[];
}

function addQuad(
  bucket: Bucket,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  dx: number, dy: number, dz: number,
): void {
  bucket.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
  for (let i = 0; i < 6; i += 1) bucket.normals.push(0, 1, 0);
}

function bucketGeometry(bucket: Bucket): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normals, 3));
  geo.computeBoundingSphere();
  return geo;
}

function sampleRoad(points: readonly OutskirtsRoadPoint[], spacing: number): Array<{ x: number; z: number; y: number; tx: number; tz: number }> {
  const out: Array<{ x: number; z: number; y: number; tx: number; tz: number }> = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const tx = dx / len;
    const tz = dz / len;
    const steps = Math.max(1, Math.ceil(len / spacing));
    const start = i === 0 ? 0 : 1;
    for (let s = start; s <= steps; s += 1) {
      const t = s / steps;
      out.push({ x: a.x + dx * t, z: a.z + dz * t, y: a.y + (b.y - a.y) * t, tx, tz });
    }
  }
  return out;
}

function makeLabelTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2ead8';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#4a3a24';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 496, 176);
    ctx.fillStyle = '#2f2a20';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title, 256, 68, 460);
    ctx.font = '600 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#5a4a30';
    ctx.fillText(subtitle, 256, 128, 460);
    ctx.fillStyle = '#8a6a2f';
    ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Fernglas: E / AKTION · Foto-Motiv', 256, 162, 460);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Baut das Berggebiet östlich der Stadt: Bergrücken, Bergtunnel mit Portalen,
 * Beleuchtung, Bordstein und Kollision, Serpentinen-Bergstraße mit Geländern,
 * zwei Aussichtspunkte, Schotterpiste mit Sprüngen und Blockhütte.
 * Alles Code-Geometrie, wenige Materialien, keine externen Assets.
 */
export class OutskirtsWorld {
  readonly root = new THREE.Group();
  private readonly colliders: ColliderWorld;
  private preset: GraphicsPresetName;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly tunnelLights: THREE.PointLight[] = [];
  private time = 0;

  constructor(options: OutskirtsWorldOptions) {
    this.colliders = options.colliders;
    this.preset = options.preset;
    this.root.name = 'OutskirtsKiefernberg';

    this.buildTerrain();
    this.buildTunnel();
    this.buildMountainRoad();
    this.buildGravelTrack();
    this.buildViewpoints();
    this.buildRamps();
    this.buildHut();
    this.buildNature();
    this.registerColliders();
    this.applyPreset(options.preset);

    options.parent.add(this.root);
  }

  private track<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private mat<T extends THREE.Material>(material: T): T {
    this.materials.push(material);
    return material;
  }

  private addMesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, name: string, parent: THREE.Object3D = this.root): THREE.Mesh {
    const mesh = new THREE.Mesh(this.track(geometry), material);
    mesh.position.set(x, y, z);
    mesh.name = name;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /* ------------------------------------------------------------------ Terrain */

  private terrainMeshHeight(x: number, z: number): number {
    // Tunnel-Einschnitt offen halten; Portalwände und Felsdach schließen ihn.
    if (x >= TUNNEL.x0 - 3 && x <= TUNNEL.x1 + 3 && Math.abs(z - TUNNEL.z) <= TUNNEL.halfWidth + 2.4) {
      return -0.45;
    }
    return outskirtsGroundHeight(x, z) - 0.03;
  }

  private buildTerrain(): void {
    const width = OUTSKIRTS_MAX_X - OUTSKIRTS_MIN_X;
    const depth = OUTSKIRTS_MAX_Z - OUTSKIRTS_MIN_Z;
    const segX = Math.round(width / 5);
    const segZ = Math.round(depth / 5);
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate((OUTSKIRTS_MIN_X + OUTSKIRTS_MAX_X) / 2, 0, (OUTSKIRTS_MIN_Z + OUTSKIRTS_MAX_Z) / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const grassA = new THREE.Color(0x4f7a3c);
    const grassB = new THREE.Color(0x6b8f48);
    const rockA = new THREE.Color(0x6f6a5c);
    const rockB = new THREE.Color(0x8a8172);
    const dirt = new THREE.Color(0x7a6a52);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = outskirtsGroundHeight(x, z);
      pos.setY(i, this.terrainMeshHeight(x, z));
      const hash = Math.sin(x * 0.13 + z * 0.09) * 0.5 + 0.5;
      tmp.copy(grassA).lerp(grassB, hash);
      if (h > 7) {
        const rockMix = Math.min(1, (h - 7) / 14);
        tmp.lerp(rockA, rockMix * 0.75).lerp(rockB, hash * 0.15);
      }
      if (nearestGravelTrack(x, z).dist < GRAVEL_TRACK_WIDTH * 0.7) tmp.lerp(dirt, 0.45);
      if (nearestMountainRoad(x, z).dist < MOUNTAIN_ROAD_WIDTH * 0.55) tmp.lerp(dirt, 0.25);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = this.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0, side: THREE.FrontSide }));
    const mesh = new THREE.Mesh(this.track(geo), mat);
    mesh.name = 'OutskirtsTerrain';
    mesh.receiveShadow = true;
    this.root.add(mesh);

    // Felsdach über dem Tunnel: schließt den Einschnitt nach oben wie ein Bergrücken.
    const cap: Bucket = { positions: [], normals: [] };
    const z0 = TUNNEL.z - TUNNEL.halfWidth - 2.6;
    const z1 = TUNNEL.z + TUNNEL.halfWidth + 2.6;
    const stepsX = Math.max(1, Math.round((TUNNEL.x1 - TUNNEL.x0 + 6) / 4));
    const stepsZ = 4;
    const capY = (x: number, z: number): number => Math.max(TUNNEL.wallHeight + 0.7, mountainRidgeHeight(x, z) + 0.02);
    for (let ix = 0; ix < stepsX; ix += 1) {
      for (let iz = 0; iz < stepsZ; iz += 1) {
        const xa = TUNNEL.x0 - 3 + ((TUNNEL.x1 - TUNNEL.x0 + 6) * ix) / stepsX;
        const xb = TUNNEL.x0 - 3 + ((TUNNEL.x1 - TUNNEL.x0 + 6) * (ix + 1)) / stepsX;
        const za = z0 + ((z1 - z0) * iz) / stepsZ;
        const zb = z0 + ((z1 - z0) * (iz + 1)) / stepsZ;
        addQuad(
          cap,
          xa, capY(xa, za), za,
          xa, capY(xa, zb), zb,
          xb, capY(xb, zb), zb,
          xb, capY(xb, za), za,
        );
      }
    }
    const capMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x5f5b50, roughness: 1, metalness: 0 }));
    const capMesh = new THREE.Mesh(this.track(bucketGeometry(cap)), capMat);
    capMesh.name = 'TunnelRockCap';
    capMesh.receiveShadow = true;
    this.root.add(capMesh);
  }

  /* ------------------------------------------------------------------ Tunnel */

  private buildTunnel(): void {
    const concrete = this.mat(new THREE.MeshStandardMaterial({ color: 0x8f8c82, roughness: 0.92, metalness: 0 }));
    const concreteDark = this.mat(new THREE.MeshStandardMaterial({ color: 0x5e5c56, roughness: 0.96, metalness: 0 }));
    const asphalt = this.mat(new THREE.MeshStandardMaterial({ color: 0x2f3237, roughness: 0.88, metalness: 0 }));
    const curbMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xb9b6aa, roughness: 0.85, metalness: 0 }));
    const white = this.mat(new THREE.MeshBasicMaterial({ color: 0xf2ead0 }));
    const lightMat = this.mat(new THREE.MeshBasicMaterial({ color: 0xfff0c8 }));

    const length = TUNNEL.approachEastX - TUNNEL.approachWestX;
    const centerX = (TUNNEL.approachEastX + TUNNEL.approachWestX) / 2;
    const floorWidth = TUNNEL.halfWidth * 2;

    // Fahrbahn (Zufahrt + Tunnel bis Ausgang), leicht über Gelände.
    const floor = this.addMesh(new THREE.BoxGeometry(length, 0.12, floorWidth), asphalt, centerX, -0.05, TUNNEL.z, 'TunnelRoad');
    void floor;

    // Bordsteine innen an beiden Tunnelwänden + an der Zufahrt.
    const curbLen = TUNNEL.x1 - TUNNEL.x0 + 2;
    const curbCx = (TUNNEL.x0 + TUNNEL.x1) / 2;
    for (const side of [-1, 1] as const) {
      const z = TUNNEL.z + side * (TUNNEL.halfWidth - TUNNEL.curbWidth / 2);
      this.addMesh(new THREE.BoxGeometry(curbLen, 0.2, TUNNEL.curbWidth), curbMat, curbCx, 0.08, z, `TunnelCurb${side < 0 ? 'N' : 'S'}`);
    }
    // Zufahrtsbordsteine außerhalb der Portale.
    this.addMesh(new THREE.BoxGeometry(TUNNEL.x0 - TUNNEL.approachWestX - 0.5, 0.16, 0.5), curbMat, (TUNNEL.approachWestX + TUNNEL.x0) / 2 - 0.25, 0.06, TUNNEL.z - TUNNEL.halfWidth + 0.25, 'TunnelCurbApproachW-N');
    this.addMesh(new THREE.BoxGeometry(TUNNEL.x0 - TUNNEL.approachWestX - 0.5, 0.16, 0.5), curbMat, (TUNNEL.approachWestX + TUNNEL.x0) / 2 - 0.25, 0.06, TUNNEL.z + TUNNEL.halfWidth - 0.25, 'TunnelCurbApproachW-S');
    const eastLen = TUNNEL.approachEastX - TUNNEL.x1 - 2.5;
    this.addMesh(new THREE.BoxGeometry(eastLen, 0.16, 0.5), curbMat, TUNNEL.x1 + 1.5 + eastLen / 2, 0.06, TUNNEL.z - TUNNEL.halfWidth + 0.25, 'TunnelCurbApproachE-N');
    this.addMesh(new THREE.BoxGeometry(eastLen, 0.16, 0.5), curbMat, TUNNEL.x1 + 1.5 + eastLen / 2, 0.06, TUNNEL.z + TUNNEL.halfWidth - 0.25, 'TunnelCurbApproachE-S');

    // Wände und Decke.
    const wallLen = TUNNEL.x1 - TUNNEL.x0 + 3;
    const wallCx = (TUNNEL.x0 + TUNNEL.x1) / 2 + 0.5;
    for (const side of [-1, 1] as const) {
      const z = TUNNEL.z + side * (TUNNEL.halfWidth + 0.25);
      this.addMesh(new THREE.BoxGeometry(wallLen, TUNNEL.wallHeight, 0.5), concreteDark, wallCx, TUNNEL.wallHeight / 2, z, `TunnelWall${side < 0 ? 'N' : 'S'}`);
      // Helle Sockelleiste als optische Führung.
      this.addMesh(new THREE.BoxGeometry(wallLen, 0.5, 0.08), concrete, wallCx, 0.45, TUNNEL.z + side * (TUNNEL.halfWidth - 0.04), `TunnelWallBand${side < 0 ? 'N' : 'S'}`);
    }
    this.addMesh(new THREE.BoxGeometry(wallLen, 0.4, floorWidth + 1.2), concreteDark, wallCx, TUNNEL.wallHeight + 0.2, TUNNEL.z, 'TunnelCeiling');

    // Mittellinie gestrichelt.
    const dashGeo = this.track(new THREE.BoxGeometry(2.8, 0.02, 0.16));
    const dashCount = Math.floor((TUNNEL.x1 - TUNNEL.x0 - 10) / 8);
    const dashes = new THREE.InstancedMesh(dashGeo, white, dashCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dashCount; i += 1) {
      dummy.position.set(TUNNEL.x0 + 6 + i * 8, 0.02, TUNNEL.z);
      dummy.updateMatrix();
      dashes.setMatrixAt(i, dummy.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;
    dashes.name = 'TunnelCenterLine';
    this.root.add(dashes);

    // Deckenbeleuchtung: Leuchtstreifen + Punktlichter.
    const stripGeo = this.track(new THREE.BoxGeometry(2.6, 0.08, 0.6));
    for (let x = TUNNEL.x0 + 8; x < TUNNEL.x1 - 4; x += 10) {
      this.addMesh(stripGeo.clone(), lightMat, x, TUNNEL.wallHeight - 0.24, TUNNEL.z, 'TunnelLightStrip');
    }
    const lightCount = this.preset === 'low' ? 2 : 4;
    for (let i = 0; i < lightCount; i += 1) {
      const t = i / Math.max(1, lightCount - 1);
      const x = TUNNEL.x0 + 14 + t * (TUNNEL.x1 - TUNNEL.x0 - 28);
      const light = new THREE.PointLight(0xffd9a0, 1.5, 30, 2);
      light.position.set(x, TUNNEL.wallHeight - 0.8, TUNNEL.z);
      light.name = `TunnelLight${i + 1}`;
      this.root.add(light);
      this.tunnelLights.push(light);
    }

    // Portalwände mit Öffnung (links/rechts/oben) an beiden Enden.
    const openingHalf = TUNNEL.halfWidth;
    const facadeHalf = TUNNEL.portalWidth / 2;
    const pillarWidth = facadeHalf - openingHalf;
    for (const portalX of [TUNNEL.x0 - 1.2, TUNNEL.x1 + 1.2] as const) {
      const height = Math.max(8, mountainRidgeHeight(portalX, TUNNEL.z) + 1.4);
      for (const side of [-1, 1] as const) {
        const z = TUNNEL.z + side * (openingHalf + pillarWidth / 2);
        this.addMesh(new THREE.BoxGeometry(1.5, height, pillarWidth), concrete, portalX, height / 2, z, 'TunnelPortalPillar');
      }
      const lintelH = height - TUNNEL.wallHeight;
      this.addMesh(new THREE.BoxGeometry(1.5, lintelH, openingHalf * 2), concreteDark, portalX, TUNNEL.wallHeight + lintelH / 2, TUNNEL.z, 'TunnelPortalLintel');
      // Heller Rahmen um die Öffnung.
      this.addMesh(new THREE.BoxGeometry(1.8, 0.35, openingHalf * 2 + 0.5), white, portalX, TUNNEL.wallHeight + 0.1, TUNNEL.z, 'TunnelPortalFrameTop');
      for (const side of [-1, 1] as const) {
        this.addMesh(new THREE.BoxGeometry(1.8, TUNNEL.wallHeight, 0.3), white, portalX, TUNNEL.wallHeight / 2, TUNNEL.z + side * (openingHalf + 0.1), 'TunnelPortalFrameSide');
      }
    }
  }

  private registerTunnelColliders(): void {
    // Seitenwände des Tunnels (Bordstein/Kollision) – durchgehend von Portal zu Portal.
    const x0 = TUNNEL.x0 - 1.5;
    const x1 = TUNNEL.x1 + 1.5;
    const zN0 = TUNNEL.z - TUNNEL.halfWidth - 1.2;
    const zN1 = TUNNEL.z - TUNNEL.halfWidth;
    const zS0 = TUNNEL.z + TUNNEL.halfWidth;
    const zS1 = TUNNEL.z + TUNNEL.halfWidth + 1.2;
    this.colliders.add({ minX: x0, maxX: x1, minY: 0, maxY: 6.4, minZ: zN0, maxZ: zN1 }, 'wall', 'outskirts', { id: 'outskirts-tunnel-wall-n' });
    this.colliders.add({ minX: x0, maxX: x1, minY: 0, maxY: 6.4, minZ: zS0, maxZ: zS1 }, 'wall', 'outskirts', { id: 'outskirts-tunnel-wall-s' });
  }

  /* ------------------------------------------------------------------ Bergstraße */

  private buildMountainRoad(): void {
    const asphalt = this.mat(new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.9, metalness: 0 }));
    const edgeMat = this.mat(new THREE.MeshBasicMaterial({ color: 0xe8e2cc }));
    const railMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.45, metalness: 0.55 }));

    const samples = sampleRoad(MOUNTAIN_ROAD, 3);
    const half = MOUNTAIN_ROAD_WIDTH / 2;
    const roadBucket: Bucket = { positions: [], normals: [] };
    const edgeBucket: Bucket = { positions: [], normals: [] };
    let prev: { lx: number; ly: number; lz: number; rx: number; ry: number; rz: number } | null = null;
    for (const s of samples) {
      const nx = -s.tz;
      const nz = s.tx;
      const y = s.y + 0.07;
      const L = { x: s.x - nx * half, y, z: s.z - nz * half };
      const R = { x: s.x + nx * half, y, z: s.z + nz * half };
      if (prev) {
        addQuad(roadBucket, prev.lx, prev.ly, prev.lz, prev.rx, prev.ry, prev.rz, R.x, R.y, R.z, L.x, L.y, L.z);
        // Randlinien.
        const w = 0.12;
        const eOff = half - 0.3;
        const prevEL = { x: (prev.lx + prev.rx) / 2 - nx * eOff, z: (prev.lz + prev.rz) / 2 - nz * eOff };
        const curEL = { x: s.x - nx * eOff, z: s.z - nz * eOff };
        const prevER = { x: (prev.lx + prev.rx) / 2 + nx * eOff, z: (prev.lz + prev.rz) / 2 + nz * eOff };
        const curER = { x: s.x + nx * eOff, z: s.z + nz * eOff };
        for (const [a, b] of [[prevEL, curEL], [prevER, curER]] as const) {
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dl = Math.hypot(dx, dz) || 1;
          const px = -dz / dl * w;
          const pz = dx / dl * w;
          addQuad(edgeBucket, a.x - px, y + 0.02, a.z - pz, a.x + px, y + 0.02, a.z + pz, b.x + px, y + 0.02, b.z + pz, b.x - px, y + 0.02, b.z - pz);
        }
      }
      prev = { lx: L.x, ly: L.y, lz: L.z, rx: R.x, ry: R.y, rz: R.z };
    }
    const roadMesh = new THREE.Mesh(this.track(bucketGeometry(roadBucket)), asphalt);
    roadMesh.name = 'MountainRoad';
    roadMesh.receiveShadow = true;
    this.root.add(roadMesh);
    const edgeMesh = new THREE.Mesh(this.track(bucketGeometry(edgeBucket)), edgeMat);
    edgeMesh.name = 'MountainRoadEdges';
    this.root.add(edgeMesh);

    // Geländer (Pfosten + Holm) an beiden Seiten, außer an den Aussichtsplattformen.
    const postMatrices: THREE.Matrix4[] = [];
    const railMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const nearViewpoint = (x: number, z: number): boolean => VIEWPOINTS.some((vp) => Math.hypot(x - vp.x, z - vp.z) < 18);
    for (const side of [-1, 1] as const) {
      let prevX: number | null = null;
      let prevZ = 0;
      let prevY = 0;
      for (const s of samples) {
        const nx = -s.tz;
        const nz = s.tx;
        const x = s.x + nx * side * (half + 0.7);
        const z = s.z + nz * side * (half + 0.7);
        const y = outskirtsGroundHeight(x, z);
        if (prevX !== null && !nearViewpoint(x, z)) {
          const dx = x - prevX;
          const dz = z - prevZ;
          const len = Math.hypot(dx, dz);
          if (len > 0.4) {
            // Pfosten alle ~3 m.
            dummy.position.set(x, y + 0.5, z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(0.09, 1.0, 0.09);
            dummy.updateMatrix();
            postMatrices.push(dummy.matrix.clone());
            // Holm zwischen vorherigem und aktuellem Punkt.
            dummy.position.set((prevX + x) / 2, (prevY + y) / 2 + 0.78, (prevZ + z) / 2);
            dummy.rotation.set(0, Math.atan2(dx, dz), 0);
            dummy.scale.set(0.07, 0.22, len + 0.08);
            dummy.updateMatrix();
            railMatrices.push(dummy.matrix.clone());
          }
        }
        prevX = x;
        prevZ = z;
        prevY = y;
      }
    }
    if (postMatrices.length > 0) {
      const postGeo = this.track(new THREE.BoxGeometry(1, 1, 1));
      const posts = new THREE.InstancedMesh(postGeo, railMat, postMatrices.length);
      for (let i = 0; i < postMatrices.length; i += 1) posts.setMatrixAt(i, postMatrices[i]!);
      posts.instanceMatrix.needsUpdate = true;
      posts.name = 'MountainGuardrailPosts';
      this.root.add(posts);
      const rails = new THREE.InstancedMesh(postGeo, railMat, railMatrices.length);
      for (let i = 0; i < railMatrices.length; i += 1) rails.setMatrixAt(i, railMatrices[i]!);
      rails.instanceMatrix.needsUpdate = true;
      rails.name = 'MountainGuardrails';
      this.root.add(rails);
    }
  }

  /* ------------------------------------------------------------------ Schotterpiste */

  private buildTrackRibbon(points: readonly OutskirtsRoadPoint[], width: number, yOffset: number, material: THREE.Material, name: string, xzY?: (x: number, z: number) => number): void {
    const samples = sampleRoad(points, 3);
    const half = width / 2;
    const bucket: Bucket = { positions: [], normals: [] };
    let prev: { lx: number; ly: number; lz: number; rx: number; ry: number; rz: number } | null = null;
    for (const s of samples) {
      const nx = -s.tz;
      const nz = s.tx;
      const lx = s.x - nx * half;
      const lz = s.z - nz * half;
      const rx = s.x + nx * half;
      const rz = s.z + nz * half;
      const ly = (xzY ? xzY(lx, lz) : s.y) + yOffset;
      const ry = (xzY ? xzY(rx, rz) : s.y) + yOffset;
      if (prev) addQuad(bucket, prev.lx, prev.ly, prev.lz, prev.rx, prev.ry, prev.rz, rx, ry, rz, lx, ly, lz);
      prev = { lx, ly, lz, rx, ry, rz };
    }
    const mesh = new THREE.Mesh(this.track(bucketGeometry(bucket)), material);
    mesh.name = name;
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  private buildGravelTrack(): void {
    const gravel = this.mat(new THREE.MeshStandardMaterial({ color: 0x8f7f66, roughness: 1, metalness: 0 }));
    const rut = this.mat(new THREE.MeshStandardMaterial({ color: 0x6f6252, roughness: 1, metalness: 0 }));
    this.buildTrackRibbon(GRAVEL_TRACK, GRAVEL_TRACK_WIDTH, 0.07, gravel, 'GravelTrack', () => 0.04);
    this.buildTrackRibbon(
      GRAVEL_TRACK.map((p) => ({ ...p, z: p.z - 1.25 })),
      0.7,
      0.085,
      rut,
      'GravelTrackRutL',
      () => 0.04,
    );
    this.buildTrackRibbon(
      GRAVEL_TRACK.map((p) => ({ ...p, z: p.z + 1.25 })),
      0.7,
      0.085,
      rut,
      'GravelTrackRutR',
      () => 0.04,
    );
  }

  /* ------------------------------------------------------------------ Aussichtspunkte */

  private buildViewpoints(): void {
    const concrete = this.mat(new THREE.MeshStandardMaterial({ color: 0xa9a597, roughness: 0.9, metalness: 0 }));
    const wood = this.mat(new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.88, metalness: 0 }));
    const woodDark = this.mat(new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.9, metalness: 0 }));
    const metal = this.mat(new THREE.MeshStandardMaterial({ color: 0x3d4650, roughness: 0.42, metalness: 0.65 }));
    const lens = this.mat(new THREE.MeshStandardMaterial({ color: 0x8fd8ff, roughness: 0.12, metalness: 0.25, emissive: 0x1a4a66, emissiveIntensity: 0.35 }));

    for (const vp of VIEWPOINTS) {
      const group = new THREE.Group();
      group.name = `Viewpoint:${vp.id}`;
      this.root.add(group);

      // Plattform.
      const pad = new THREE.Mesh(new THREE.BoxGeometry(10, 0.14, 10), concrete);
      pad.position.set(vp.x, vp.y - 0.04, vp.z);
      pad.receiveShadow = true;
      group.add(pad);

      // Bank.
      const bench = new THREE.Group();
      bench.position.set(vp.benchX, vp.y + 0.04, vp.benchZ);
      bench.rotation.y = vp.yaw;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.58), wood);
      seat.position.y = 0.5;
      bench.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.62, 0.1), wood);
      back.position.set(0, 0.86, -0.27);
      back.rotation.x = -0.14;
      bench.add(back);
      for (const sx of [-0.82, 0.82]) {
        for (const sz of [-0.22, 0.22]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), woodDark);
          leg.position.set(sx, 0.25, sz);
          bench.add(leg);
        }
      }
      group.add(bench);

      // Fernglas auf Stativ.
      const binocular = new THREE.Group();
      binocular.position.set(vp.binocularX, vp.y + 0.04, vp.binocularZ);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 10), metal);
      base.position.y = 0.06;
      binocular.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.0, 8), metal);
      pole.position.y = 0.6;
      binocular.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.6), metal);
      head.position.set(-0.06, 1.24, 0);
      head.rotation.z = 0.12;
      binocular.add(head);
      for (const side of [-0.16, 0.16] as const) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.42, 10), metal);
        tube.rotation.z = Math.PI / 2;
        tube.position.set(-0.3, 1.27, side);
        binocular.add(tube);
        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 10), lens);
        glass.rotation.z = Math.PI / 2;
        glass.position.set(-0.52, 1.27, side);
        binocular.add(glass);
      }
      group.add(binocular);

      // Hinweistafel (Name, Fernglas, Foto-Motiv).
      const signTex = makeLabelTexture(vp.name.replace('Aussichtspunkt ', ''), vp.photoMotif);
      this.textures.push(signTex);
      const signMat = this.mat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.85, metalness: 0 }));
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.0), signMat);
      board.position.set(vp.x + 2.6, vp.y + 1.65, vp.z + 2.8);
      board.rotation.y = Math.PI / 2;
      group.add(board);
      const signBack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 2.6), woodDark);
      signBack.position.set(vp.x + 2.68, vp.y + 1.65, vp.z + 2.8);
      group.add(signBack);
      for (const off of [-0.9, 0.9]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.7, 0.12), woodDark);
        post.position.set(vp.x + 2.68, vp.y + 0.85, vp.z + 2.8 + off);
        group.add(post);
      }
    }
  }

  /* ------------------------------------------------------------------ Sprungrampen */

  private buildRamps(): void {
    const rampMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xa78655, roughness: 0.92, metalness: 0 }));
    const edgeMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xe0b13c, roughness: 0.7, metalness: 0 }));
    for (const ramp of OUTSKIRTS_RAMPS) {
      const L = ramp.length;
      const W = ramp.width;
      const H = ramp.height;
      // Keil: lokal +X ist die Auffahrtrichtung.
      const positions = [
        // Oberseite (schräg)
        -L / 2, 0, -W / 2, -L / 2, 0, W / 2, L / 2, H, W / 2,
        -L / 2, 0, -W / 2, L / 2, H, W / 2, L / 2, H, -W / 2,
        // Rückwand (hoch)
        L / 2, 0, -W / 2, L / 2, H, W / 2, L / 2, 0, W / 2,
        L / 2, 0, -W / 2, L / 2, H, -W / 2, L / 2, H, W / 2,
        // Seiten
        -L / 2, 0, -W / 2, L / 2, H, -W / 2, L / 2, 0, -W / 2,
        -L / 2, 0, W / 2, L / 2, H, W / 2, L / 2, 0, W / 2,
      ];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(this.track(geo), rampMat);
      mesh.position.set(ramp.x, 0.04, ramp.z);
      mesh.rotation.y = ramp.yaw;
      mesh.name = `OutskirtsRamp:${ramp.id}`;
      this.root.add(mesh);
      // Gelbe Sprungkante am hohen Ende.
      const lip = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.22, 0.1, W)), edgeMat);
      const cos = Math.cos(ramp.yaw);
      const sin = Math.sin(ramp.yaw);
      lip.position.set(ramp.x + (L / 2) * cos, 0.04 + H + 0.02, ramp.z - (L / 2) * sin);
      lip.rotation.y = ramp.yaw;
      lip.name = `OutskirtsRampLip:${ramp.id}`;
      this.root.add(lip);
    }
  }

  /* ------------------------------------------------------------------ Blockhütte */

  private buildHut(): void {
    const groundY = 0.04;
    const group = new THREE.Group();
    group.name = 'Blockhuette';
    group.position.set(HUT.x, groundY, HUT.z);
    this.root.add(group);

    const wallMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.92, metalness: 0 }));
    const roofMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x3f2a1e, roughness: 0.88, metalness: 0, flatShading: true }));
    const trimMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.9, metalness: 0 }));
    const glassMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffb85a, emissiveIntensity: 0.45, roughness: 0.3, metalness: 0 }));

    const wallH = 3.2;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(HUT.w, wallH, HUT.d), wallMat);
    walls.position.y = wallH / 2;
    walls.receiveShadow = true;
    group.add(walls);

    const roofH = 2.0;
    const roofGeo = new THREE.ConeGeometry(Math.max(HUT.w, HUT.d) * 0.76, roofH, 4, 1);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(this.track(roofGeo), roofMat);
    roof.scale.set(HUT.w / Math.max(HUT.w, HUT.d), 1, HUT.d / Math.max(HUT.w, HUT.d));
    roof.position.y = wallH + roofH / 2 - 0.08;
    group.add(roof);

    // Tür auf der Nordseite (Anfahrt von der Piste).
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.25, 0.14), trimMat);
    door.position.set(0, 1.12, -HUT.d / 2 - 0.06);
    group.add(door);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.05), glassMat);
    doorGlass.position.set(0, 1.55, -HUT.d / 2 - 0.14);
    group.add(doorGlass);
    // Fenster an den Seiten.
    for (const side of [-1, 1] as const) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 1.25), glassMat);
      win.position.set(side * (HUT.w / 2 + 0.04), 1.7, -0.2);
      group.add(win);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.15, 1.45), trimMat);
      frame.position.set(side * (HUT.w / 2 + 0.01), 1.7, -0.2);
      group.add(frame);
    }
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.7, 0.65), trimMat);
    chimney.position.set(HUT.w * 0.22, wallH + roofH * 0.65, HUT.d * 0.12);
    group.add(chimney);
  }

  /* ------------------------------------------------------------------ Natur */

  private buildNature(): void {
    const pineMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x355a32, roughness: 0.95, metalness: 0, flatShading: true }));
    const rockMat = this.mat(new THREE.MeshStandardMaterial({ color: 0x7b766a, roughness: 0.95, metalness: 0, flatShading: true }));
    const pineGeo = this.track(new THREE.ConeGeometry(1.5, 5.4, 6, 1));
    const rockGeo = this.track(new THREE.DodecahedronGeometry(1.1, 0));

    const pineSpots: Array<{ x: number; z: number; s: number }> = [];
    const rockSpots: Array<{ x: number; z: number; s: number }> = [];
    for (let gx = OUTSKIRTS_MIN_X + 14; gx < OUTSKIRTS_MAX_X - 10; gx += 17) {
      for (let gz = OUTSKIRTS_MIN_Z + 14; gz < OUTSKIRTS_MAX_Z - 10; gz += 17) {
        const hsh = Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453;
        const r = hsh - Math.floor(hsh);
        const x = gx + (r - 0.5) * 12;
        const z = gz + (r * 7 % 1 - 0.5) * 12;
        if (isInOutskirtsTunnel(x, z)) continue;
        if (x < TUNNEL.x0 + 4 || Math.abs(z - TUNNEL.z) < 12) continue;
        if (nearestMountainRoad(x, z).dist < MOUNTAIN_ROAD_WIDTH / 2 + 5) continue;
        if (nearestGravelTrack(x, z).dist < GRAVEL_TRACK_WIDTH / 2 + 5) continue;
        if (Math.hypot(x - HUT.x, z - HUT.z) < 16) continue;
        if (VIEWPOINTS.some((vp) => Math.hypot(x - vp.x, z - vp.z) < 15)) continue;
        if (OUTSKIRTS_RAMPS.some((ramp) => Math.hypot(x - ramp.x, z - ramp.z) < 9)) continue;
        const h = outskirtsGroundHeight(x, z);
        if (h < 0.1 || h > 36) continue;
        if (r < 0.62) pineSpots.push({ x, z, s: 0.8 + (r * 13 % 1) * 0.55 });
        else if (r > 0.86) rockSpots.push({ x, z, s: 0.6 + (r * 17 % 1) * 0.8 });
      }
    }
    const dummy = new THREE.Object3D();
    const maxPines = this.preset === 'low' ? 40 : 110;
    const pines = pineSpots.slice(0, maxPines);
    if (pines.length > 0) {
      const inst = new THREE.InstancedMesh(pineGeo, pineMat, pines.length);
      pines.forEach((p, i) => {
        dummy.position.set(p.x, outskirtsGroundHeight(p.x, p.z) + 2.7 * p.s, p.z);
        dummy.rotation.set(0, p.s * 5.1, 0);
        dummy.scale.set(p.s, p.s, p.s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.name = 'OutskirtsPines';
      this.root.add(inst);
    }
    const rocks = rockSpots.slice(0, this.preset === 'low' ? 12 : 36);
    if (rocks.length > 0) {
      const inst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
      rocks.forEach((p, i) => {
        dummy.position.set(p.x, outskirtsGroundHeight(p.x, p.z) + 0.5 * p.s, p.z);
        dummy.rotation.set(p.s, p.s * 3.3, p.s * 1.7);
        dummy.scale.set(p.s, p.s * 0.75, p.s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.name = 'OutskirtsRocks';
      this.root.add(inst);
    }
  }

  private registerColliders(): void {
    this.registerTunnelColliders();
    // Hütte.
    this.colliders.add(
      {
        minX: HUT.x - HUT.w / 2,
        maxX: HUT.x + HUT.w / 2,
        minY: 0,
        maxY: HUT.h + 1.5,
        minZ: HUT.z - HUT.d / 2,
        maxZ: HUT.z + HUT.d / 2,
      },
      'building',
      'outskirts',
      { id: 'outskirts-blockhuette' },
    );
  }

  setPreset(preset: GraphicsPresetName): void {
    this.preset = preset;
    this.applyPreset(preset);
  }

  private applyPreset(preset: GraphicsPresetName): void {
    const intensity = preset === 'low' ? 0.75 : 1.5;
    for (const light of this.tunnelLights) light.intensity = intensity;
  }

  setNightGlow(glow: number): void {
    const boost = 1 + Math.max(0, Math.min(1, glow)) * 0.7;
    for (const light of this.tunnelLights) light.intensity = (this.preset === 'low' ? 0.75 : 1.5) * boost;
  }

  update(dt: number): void {
    this.time += dt;
    // Dezentes Flackern der Tunnelbeleuchtung (sehr schwach, kein teurer Effekt).
    const flicker = 1 + Math.sin(this.time * 9.3) * 0.03;
    const base = this.preset === 'low' ? 0.75 : 1.5;
    for (let i = 0; i < this.tunnelLights.length; i += 1) {
      this.tunnelLights[i]!.intensity = base * flicker;
    }
  }

  getDebugState(): {
    tunnel: { x0: number; x1: number; z: number; halfWidth: number; wallHeight: number };
    mountainRoadNodes: number;
    gravelTrackNodes: number;
    viewpoints: string[];
    ramps: number;
    hut: { x: number; z: number };
  } {
    return {
      tunnel: { x0: TUNNEL.x0, x1: TUNNEL.x1, z: TUNNEL.z, halfWidth: TUNNEL.halfWidth, wallHeight: TUNNEL.wallHeight },
      mountainRoadNodes: MOUNTAIN_ROAD.length,
      gravelTrackNodes: GRAVEL_TRACK.length,
      viewpoints: VIEWPOINTS.map((vp) => vp.id),
      ramps: OUTSKIRTS_RAMPS.length,
      hut: { x: HUT.x, z: HUT.z },
    };
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) tex.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
    this.tunnelLights.length = 0;
    this.root.clear();
  }
}
