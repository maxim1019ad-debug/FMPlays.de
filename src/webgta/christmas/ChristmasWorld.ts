import * as THREE from 'three';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import { enableBloom } from '../gfx/Materials';
import type { ColliderWorld } from '../world/colliders';
import {
  CHRISTMAS_ITEMS,
  CHRISTMAS_MARKET,
  CHRISTMAS_NPCS,
  CHRISTMAS_STALLS,
  CHRISTMAS_VILLAGE,
  MARKET_TREE,
  SNOW_FLAKES,
  christmasLightGroups,
  christmasPointLightsEnabled,
  type ChristmasQuality,
  type ChristmasStallDef,
} from './christmasData';

export interface ChristmasWorldOptions {
  parent: THREE.Object3D;
  getGroundHeight: (x: number, z: number) => number;
  preset: GraphicsPresetName;
  colliders?: ColliderWorld;
}

interface BulbSpec {
  x: number;
  y: number;
  z: number;
  color: number;
  size: number;
  group: number;
}

interface LightString {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  y: number;
  count: number;
}

interface DecoTreeDef {
  x: number;
  z: number;
  height: number;
  radius: number;
  lights: number;
}

interface SnowmanDef {
  x: number;
  z: number;
  yaw: number;
}

/** Lichterketten über Straßen (Altstadt, Lindenpark, Downtown, Kiefernbrunn). */
const LIGHT_STRINGS: readonly LightString[] = [
  { x0: -10, z0: -680, x1: 10, z1: -680, y: 8.6, count: 12 },
  { x0: -52, z0: -648, x1: -30, z1: -631, y: 8.2, count: 12 },
  { x0: -86, z0: -690, x1: -74, z1: -670, y: 7.4, count: 9 },
  { x0: -41.5, z0: -729, x1: -41.5, z1: -711, y: 8.0, count: 10 },
  { x0: -688, z0: -30, x1: -672, z1: -30, y: 7.0, count: 8 },
  { x0: -664, z0: -120, x1: -656, z1: -104, y: 7.4, count: 8 },
  { x0: -160, z0: -120, x1: -144, z1: -104, y: 7.8, count: 9 },
  { x0: -104, z0: 0, x1: -96, z1: 16, y: 7.2, count: 9 },
  // Kiefernbrunn: Lichterkette über der Dorfstraße und am Hof.
  { x0: -1128, z0: -502, x1: -1112, z1: -486, y: 6.8, count: 10 },
  { x0: -1004, z0: -678, x1: -988, z1: -662, y: 6.2, count: 9 },
];

const DECO_TREES: readonly DecoTreeDef[] = [
  { x: -650, z: -55, height: 7.5, radius: 2.1, lights: 18 },
  { x: 288, z: -272, height: 7, radius: 2.0, lights: 16 },
  { x: -1124, z: -482, height: 6.4, radius: 1.9, lights: 16 },
  { x: -978, z: -678, height: 5.6, radius: 1.7, lights: 14 },
  { x: -30, z: -34, height: 6.2, radius: 1.8, lights: 14 },
];

const SNOWMEN: readonly SnowmanDef[] = [
  { x: -52, z: -669, yaw: 0.4 },
  { x: -1112, z: -455, yaw: 1.1 },
  { x: -650, z: -47, yaw: -0.6 },
  { x: -982, z: -672, yaw: 0.2 },
];

function qualityFromPreset(preset: GraphicsPresetName): ChristmasQuality {
  return preset === 'low' || preset === 'medium' || preset === 'high' || preset === 'ultra' ? preset : 'medium';
}

function makeFlakeTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sichtbare Weihnachtswelt (v3.6): Markt Altstadt, Weihnachtsdorf Kiefernbrunn,
 * Lichterketten, Deko-Bäume, Schneemänner, Schneefall und warme Lichter.
 * Alles aus Code-Geometrie (keine neuen Assets), Qualitätsstufen werden beachtet.
 */
export class ChristmasWorld {
  readonly root = new THREE.Group();
  private readonly options: ChristmasWorldOptions;
  private readonly colliders: ColliderWorld | undefined;
  private quality: ChristmasQuality;
  private enabled = true;
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly geometryCache = new Map<string, THREE.BufferGeometry>();
  private readonly materialCache = new Map<string, THREE.Material>();

  private readonly bulbSpecs: BulbSpec[] = [];
  private readonly bulbMeshes: THREE.InstancedMesh[] = [];
  private readonly bulbBaselines: THREE.Color[] = [];
  private bulbCounter = 0;

  private readonly itemMeshes = new Map<string, THREE.Object3D>();
  private readonly bobbers: Array<{ object: THREE.Object3D; baseY: number; phase: number; spin: number }> = [];
  private readonly pointLights: THREE.PointLight[] = [];
  private starMesh: THREE.Mesh | null = null;

  private snow: THREE.Points | null = null;
  private snowPositions: Float32Array | null = null;
  private snowActive = 0;
  private snowVelocities: Float32Array | null = null;
  private snowThermal: THREE.Texture | null = null;

  private treeCount = 0;
  private snowmanCount = 0;
  private stallCount = 0;
  private npcCount = 0;

  constructor(options: ChristmasWorldOptions) {
    this.options = options;
    this.colliders = options.colliders;
    this.quality = qualityFromPreset(options.preset);
    this.root.name = 'ChristmasWorld';
    this.buildMarket();
    this.buildVillage();
    this.buildDecoTrees();
    this.buildSnowmen();
    this.buildLightStrings();
    this.buildCollectibles();
    this.buildSnow();
    this.buildPointLights();
    this.rebuildBulbs();
    this.applyQuality();
    options.parent.add(this.root);
  }

  // ------------------------------------------------------------ Bau-Helfer

  private geometry(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let geo = this.geometryCache.get(key);
    if (!geo) {
      geo = make();
      this.geometryCache.set(key, geo);
      this.disposables.push(geo);
    }
    return geo;
  }

  private boxGeo(): THREE.BufferGeometry {
    return this.geometry('box', () => new THREE.BoxGeometry(1, 1, 1));
  }

  private sphereGeo(): THREE.BufferGeometry {
    return this.geometry('sphere', () => new THREE.SphereGeometry(0.5, 10, 8));
  }

  private coneGeo(): THREE.BufferGeometry {
    return this.geometry('cone', () => new THREE.ConeGeometry(1, 1, 10));
  }

  private cylinderGeo(): THREE.BufferGeometry {
    return this.geometry('cylinder', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8));
  }

  private torusGeo(): THREE.BufferGeometry {
    return this.geometry('torus', () => new THREE.TorusGeometry(0.5, 0.12, 6, 12));
  }

  private mat(key: string, make: () => THREE.Material): THREE.Material {
    let mat = this.materialCache.get(key);
    if (!mat) {
      mat = make();
      this.materialCache.set(key, mat);
      this.disposables.push(mat);
    }
    return mat;
  }

  private standardMat(key: string, color: number, roughness = 0.85, metalness = 0.05): THREE.Material {
    return this.mat(key, () => new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }

  private glowMat(key: string, color: number, intensity = 1.8): THREE.Material {
    return this.mat(
      key,
      () =>
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).multiplyScalar(intensity),
          toneMapped: false,
          fog: false,
        }),
    );
  }

  private addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    yaw = 0,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.boxGeo(), material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    parent.add(mesh);
    return mesh;
  }

  private addSphere(
    parent: THREE.Object3D,
    radius: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    sx = 1,
    sy = 1,
    sz = 1,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.sphereGeo(), material);
    mesh.scale.set(radius * 2 * sx, radius * 2 * sy, radius * 2 * sz);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  private addCylinder(
    parent: THREE.Object3D,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    rotX = 0,
    rotZ = 0,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.cylinderGeo(), material);
    mesh.scale.set(radiusTop + radiusBottom, height, radiusTop + radiusBottom);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rotX;
    mesh.rotation.z = rotZ;
    parent.add(mesh);
    return mesh;
  }

  /** Registriert eine Glühbirne; auf Niedrig wird jede zweite ausgelassen. */
  private addBulb(x: number, y: number, z: number, color: number, size: number): void {
    const index = this.bulbCounter;
    this.bulbCounter += 1;
    if (this.quality === 'low' && index % 2 === 1) return;
    const group = index % 3;
    this.bulbSpecs.push({ x, y, z, color, size, group });
  }

  // ------------------------------------------------------------ Markt Altstadt

  private buildMarket(): void {
    const baseY = this.options.getGroundHeight(CHRISTMAS_MARKET.x, CHRISTMAS_MARKET.z);
    // Leichte Schneedecke auf dem Marktplatz (Overlay, kein Terrain-Umbau).
    this.addSnowPatch(CHRISTMAS_MARKET.x, CHRISTMAS_MARKET.z, 27, 26, baseY + 0.03);

    // Großer geschmückter Baum.
    this.addTree(MARKET_TREE.x, MARKET_TREE.z, MARKET_TREE.height, MARKET_TREE.radius, 42, true);
    this.addCollider(MARKET_TREE.x, MARKET_TREE.z, 1.0, baseY, baseY + 3, 'christmas-tree');

    // Holzbuden + Figuren.
    for (const def of CHRISTMAS_STALLS) {
      this.addStall(def);
      this.stallCount += 1;
    }
    for (const npc of CHRISTMAS_NPCS) {
      this.addNpcFigure(npc.x, npc.z, npc.yaw, npc.coat, npc.hat, npc.id === 'santa');
      this.npcCount += 1;
    }

    // Zaun / Deko rund um den Marktplatz (offene Ecken als Eingänge).
    this.addFenceLine(-66, -707, -50, -707, baseY);
    this.addFenceLine(-33, -707, -17, -707, baseY);
    this.addFenceLine(-69, -651.5, -53, -651.5, baseY);
    this.addFenceLine(-30, -651.5, -14, -651.5, baseY);

    // Laternen mit Tannengirlande und Weihnachtsschmuck.
    this.addFestiveLamp(-69, -688, baseY, 5.6);
    this.addFestiveLamp(-14, -688, baseY, 5.6);
    this.addFestiveLamp(-60, -651, baseY, 5.2);
    this.addFestiveLamp(-22, -651, baseY, 5.2);
    this.addFestiveLamp(-41.5, -704.5, baseY, 5.8);
  }

  private addStall(def: ChristmasStallDef): void {
    const y = this.options.getGroundHeight(def.x, def.z);
    const group = new THREE.Group();
    group.name = `ChristmasStall_${def.id}`;
    group.position.set(def.x, y, def.z);
    group.rotation.y = def.yaw;
    this.root.add(group);

    const wood = this.standardMat(`wood-${def.id}`, def.wood, 0.9);
    const woodLight = this.standardMat('wood-light', 0xb08050, 0.85);
    const roof = this.standardMat(`roof-${def.id}`, def.roof, 0.7);
    const snow = this.standardMat('snow', 0xf2f6fb, 0.95);
    const warm = this.glowMat('warm-window', 0xffc36b, 1.7);
    const gold = this.glowMat('gold-trim', 0xffd27a, 1.4);

    // Theke, Rückwand, Pfosten, Dach.
    this.addBox(group, 3.2, 1.0, 1.5, 0, 0.5, 0.25, wood);
    this.addBox(group, 3.4, 0.12, 1.7, 0, 1.06, 0.25, woodLight);
    this.addBox(group, 3.2, 2.2, 0.12, 0, 1.2, -0.6, wood);
    this.addBox(group, 0.12, 2.2, 1.5, -1.56, 1.2, 0.2, wood);
    this.addBox(group, 0.12, 2.2, 1.5, 1.56, 1.2, 0.2, wood);
    for (const px of [-1.45, 1.45]) {
      this.addBox(group, 0.12, 2.35, 0.12, px, 1.18, 0.9, woodLight);
    }
    // Schrägdach + Schnee obendrauf.
    const roofMesh = this.addBox(group, 3.9, 0.16, 2.7, 0, 2.52, 0.1, roof);
    roofMesh.rotation.x = -0.14;
    const snowCap = this.addBox(group, 3.86, 0.1, 2.55, 0, 2.66, 0.08, snow);
    snowCap.rotation.x = -0.14;
    // Warm beleuchtetes Verkaufsfenster + Schild.
    this.addBox(group, 2.4, 1.05, 0.08, 0, 1.45, -0.52, warm);
    this.addBox(group, 2.4, 0.5, 0.08, 0, 2.28, 1.0, roof);
    this.addBox(group, 2.2, 0.08, 0.1, 0, 2.03, 1.02, gold);
    // Lichterkette an der Front (Blickrichtung +Z).
    const cos = Math.cos(def.yaw);
    const sin = Math.sin(def.yaw);
    for (let i = 0; i < 7; i += 1) {
      const lx = -1.5 + (i / 6) * 3.0;
      const ly = 2.12 + (i % 2 === 0 ? 0.06 : -0.04);
      const lz = 0.95;
      const wx = def.x + lx * cos + lz * sin;
      const wz = def.z - lx * sin + lz * cos;
      this.addBulb(wx, y + ly, wz, i % 2 === 0 ? 0xffd27a : 0xff5a4a, 0.17);
    }
    // Auslage: Geschenke / Gebäck auf der Theke.
    const giftA = this.standardMat('gift-red', 0xc62828, 0.7);
    const giftB = this.standardMat('gift-green', 0x2e7d32, 0.7);
    const giftC = this.standardMat('gift-blue', 0x1e5fa8, 0.7);
    const bake = this.standardMat('bake', 0xc98a4a, 0.9);
    for (let i = 0; i < 3; i += 1) {
      const bx = -0.95 + i * 0.95;
      const kindMat = def.kind === 'lebkuchen' ? bake : i % 2 === 0 ? giftA : i === 1 ? giftB : giftC;
      const size = def.kind === 'lebkuchen' ? 0.28 : 0.36 + (i % 2) * 0.08;
      this.addBox(group, size, size, size, bx, 1.12 + size / 2, 0.35, kindMat, 0.3 * i);
      this.addBox(group, size + 0.04, 0.06, size + 0.04, bx, 1.12 + size + 0.01, 0.35, gold, 0.3 * i);
    }
    // Kollision für die Bude (grob, achsenparallel).
    this.addCollider(def.x, def.z, 1.95, y, y + 2.7, `christmas-${def.id}`);
  }

  /** Einfache Figur aus Code-Geometrie (Mantel, Hose, Kopf, Mütze, ggf. Bart). */
  private addNpcFigure(x: number, z: number, yaw: number, coat: number, hat: number, santa: boolean): void {
    const y = this.options.getGroundHeight(x, z);
    const group = new THREE.Group();
    group.name = `ChristmasNpc_${santa ? 'santa' : 'figur'}`;
    group.position.set(x, y, z);
    group.rotation.y = yaw;
    this.root.add(group);
    const coatMat = this.standardMat(`npc-coat-${coat}`, coat, 0.8);
    const pants = this.standardMat('npc-pants', 0x23252c, 0.85);
    const skin = this.standardMat('npc-skin', 0xe2b48c, 0.8);
    const hatMat = this.standardMat(`npc-hat-${hat}`, hat, 0.8);
    const white = this.standardMat('npc-white', 0xf4f4f0, 0.9);
    const black = this.standardMat('npc-black', 0x1b1d22, 0.8);
    // Beine, Stiefel, Mantel, Arme.
    this.addBox(group, 0.2, 0.75, 0.22, -0.14, 0.42, 0, pants);
    this.addBox(group, 0.2, 0.75, 0.22, 0.14, 0.42, 0, pants);
    this.addBox(group, 0.24, 0.16, 0.32, -0.14, 0.08, 0.05, black);
    this.addBox(group, 0.24, 0.16, 0.32, 0.14, 0.08, 0.05, black);
    this.addBox(group, 0.62, 0.78, 0.36, 0, 1.15, 0, coatMat);
    this.addBox(group, 0.18, 0.68, 0.22, -0.4, 1.12, 0.02, coatMat);
    this.addBox(group, 0.18, 0.68, 0.22, 0.4, 1.12, 0.02, coatMat);
    this.addBox(group, 0.64, 0.1, 0.38, 0, 0.78, 0, black);
    // Kopf, Augen, Mütze.
    this.addSphere(group, 0.22, 0, 1.72, 0.02, skin);
    this.addSphere(group, 0.03, -0.08, 1.76, 0.2, black);
    this.addSphere(group, 0.03, 0.08, 1.76, 0.2, black);
    this.addCylinder(group, 0.22, 0.24, 0.14, 0, 1.92, 0, hatMat);
    this.addBox(group, 0.36, 0.1, 0.34, 0, 1.84, 0, white);
    if (santa) {
      // Weißer Bart + Bommel + Goldgürtel.
      this.addSphere(group, 0.2, 0, 1.5, 0.16, white, 1.15, 0.95, 0.7);
      this.addSphere(group, 0.07, 0, 2.04, 0, white);
      this.addBox(group, 0.66, 0.1, 0.4, 0, 1.06, 0, this.standardMat('santa-belt', 0x1b1d22, 0.7));
      this.addBox(group, 0.14, 0.14, 0.06, 0, 1.06, 0.2, this.glowMat('gold-trim', 0xffd27a, 1.4));
    } else {
      // Schal in Kontrastfarbe.
      this.addBox(group, 0.48, 0.12, 0.34, 0, 1.48, 0.02, white);
      this.addBox(group, 0.14, 0.42, 0.1, 0.16, 1.26, 0.2, white, 0.15);
    }
  }

  private addFestiveLamp(x: number, z: number, baseY: number, height: number): void {
    const y = Math.max(baseY, this.options.getGroundHeight(x, z));
    const group = new THREE.Group();
    group.position.set(x, y, z);
    this.root.add(group);
    const metal = this.standardMat('lamp-metal', 0x2c3238, 0.6, 0.4);
    const green = this.standardMat('garland', 0x1f4a2c, 0.95);
    const red = this.standardMat('bow', 0xb01f24, 0.8);
    const warm = this.glowMat('lamp-warm', 0xffcf8a, 2.2);
    const gold = this.glowMat('ornament-gold', 0xffd27a, 1.7);
    this.addCylinder(group, 0.09, 0.12, height, 0, height / 2, 0, metal);
    this.addBox(group, 0.42, 0.42, 0.42, 0, height + 0.2, 0, warm);
    this.addBox(group, 0.56, 0.1, 0.56, 0, height + 0.46, 0, metal);
    // Tannengirlande (Torus) + rote Schleife + Kugeln.
    const garland = new THREE.Mesh(this.torusGeo(), green);
    garland.scale.set(0.62, 0.62, 0.62);
    garland.rotation.x = Math.PI / 2;
    garland.position.set(0, height - 1.35, 0);
    group.add(garland);
    this.addBox(group, 0.2, 0.26, 0.12, 0, height - 1.75, 0.3, red);
    this.addBox(group, 0.3, 0.1, 0.1, -0.2, height - 1.75, 0.3, red, 0.5);
    this.addBox(group, 0.3, 0.1, 0.1, 0.2, height - 1.75, 0.3, red, -0.5);
    this.addSphere(group, 0.1, 0.38, height - 1.3, 0.2, gold);
    this.addSphere(group, 0.09, -0.36, height - 1.45, -0.18, gold);
    this.addBulb(x + 0.22, y + height + 0.2, z + 0.22, 0xffd27a, 0.2);
  }

  private addFenceLine(x0: number, z0: number, x1: number, z1: number, baseY: number): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const length = Math.hypot(dx, dz);
    if (length < 0.5) return;
    const yaw = Math.atan2(dx, dz);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const wood = this.standardMat('fence-wood', 0x6a4a30, 0.9);
    const snow = this.standardMat('snow', 0xf2f6fb, 0.95);
    const group = new THREE.Group();
    group.position.set(cx, baseY, cz);
    group.rotation.y = yaw;
    this.root.add(group);
    this.addBox(group, 0.14, 1.0, 0.14, 0, 0.5, -length / 2, wood);
    this.addBox(group, 0.14, 1.0, 0.14, 0, 0.5, length / 2, wood);
    this.addBox(group, 0.09, 0.12, length, 0, 0.78, 0, wood);
    this.addBox(group, 0.09, 0.12, length, 0, 0.42, 0, wood);
    this.addBox(group, 0.13, 0.07, length, 0, 1.03, 0, snow);
    const posts = Math.max(1, Math.round(length / 4));
    for (let i = 1; i < posts; i += 1) {
      const lz = -length / 2 + (i / posts) * length;
      this.addBox(group, 0.12, 1.0, 0.12, 0, 0.5, lz, wood);
    }
  }

  // ------------------------------------------------------------ Dorf Kiefernbrunn

  private buildVillage(): void {
    const baseY = this.options.getGroundHeight(CHRISTMAS_VILLAGE.x, CHRISTMAS_VILLAGE.z);
    this.addSnowPatch(CHRISTMAS_VILLAGE.x, CHRISTMAS_VILLAGE.z, 15, 14, baseY + 0.03);
    const hofY = this.options.getGroundHeight(-990, -676);
    this.addSnowPatch(-990, -676, 13, 11, hofY + 0.03);

    // Zwei kleine Holzbuden am Dorfplatz (Geschenke & Glühwein).
    this.addStall({ id: 'dorf-geschenke', kind: 'geschenke', label: 'Dorf-Geschenkestand', x: -1124, z: -474, yaw: 0.9, roof: 0x1f6b3a, wood: 0x6b4426 });
    this.addStall({ id: 'dorf-gluehwein', kind: 'gluehwein', label: 'Dorf-Glühweinbude', x: -1094, z: -480, yaw: -0.9, roof: 0x8a1f2c, wood: 0x5e3a20 });
    this.stallCount += 2;
    // Laternen mit Girlande am Dorfplatz.
    this.addFestiveLamp(-1100, -467, baseY, 5.0);
    this.addFestiveLamp(-1122, -458, baseY, 5.0);
    // Beleuchtete Fenster am Hofladen und an der Kiefernbrunner Stube.
    const warm = this.glowMat('village-window', 0xffc36b, 1.6);
    const frame = this.standardMat('window-frame', 0x5a3a22, 0.85);
    this.addLitWindow(-986.4, 2.2, -691, 0.1, 1.6, 1.2, 0, warm, frame);
    this.addLitWindow(-986.4, 2.2, -695.5, 0.1, 1.4, 1.1, 0, warm, frame);
    this.addLitWindow(-1133.4, 2.0, -456, 1.4, 1.1, 0.1, 0, warm, frame);
    this.addLitWindow(-1133.4, 2.0, -448.5, 1.4, 1.1, 0.1, 0, warm, frame);
  }

  private addLitWindow(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw: number,
    glow: THREE.Material,
    frame: THREE.Material,
  ): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = yaw;
    this.root.add(group);
    this.addBox(group, w, h, d, 0, 0, 0, glow);
    this.addBox(group, w + 0.24, 0.14, d + 0.06, 0, h / 2 + 0.08, 0, frame);
    this.addBox(group, w + 0.24, 0.14, d + 0.06, 0, -h / 2 - 0.08, 0, frame);
    this.addBox(group, 0.12, 0.14, d + 0.1, 0, 0.05, 0, frame);
  }

  // ------------------------------------------------------------ Bäume & Schneemänner

  private buildDecoTrees(): void {
    for (const def of DECO_TREES) {
      this.addTree(def.x, def.z, def.height, def.radius, def.lights, false);
    }
  }

  private addTree(x: number, z: number, height: number, radius: number, lights: number, big: boolean): void {
    const y = this.options.getGroundHeight(x, z);
    const group = new THREE.Group();
    group.name = big ? 'ChristmasTreeBig' : 'ChristmasTreeDeco';
    group.position.set(x, y, z);
    this.root.add(group);
    const trunk = this.standardMat('trunk', 0x5a3a22, 0.95);
    const green = this.standardMat('fir', 0x1d4a2a, 0.9);
    const greenDark = this.standardMat('fir-dark', 0x163a22, 0.9);
    const snow = this.standardMat('snow', 0xf2f6fb, 0.95);
    const goldGlow = this.glowMat('star', 0xffd76a, 2.6);
    this.addCylinder(group, 0.32, 0.45, height * 0.22, 0, height * 0.11, 0, trunk);

    const layers = big ? 5 : 4;
    const bottom = height * 0.2;
    const top = height * 0.93;
    for (let i = 0; i < layers; i += 1) {
      const t = i / layers;
      const layerBottom = bottom + (top - bottom) * t;
      const layerTop = bottom + (top - bottom) * ((i + 1.35) / layers);
      const layerHeight = layerTop - layerBottom;
      const layerRadius = radius * (1 - t * 0.78);
      const cone = new THREE.Mesh(this.coneGeo(), i % 2 === 0 ? green : greenDark);
      cone.scale.set(layerRadius * 2, layerHeight, layerRadius * 2);
      cone.position.set(0, layerBottom + layerHeight / 2, 0);
      group.add(cone);
      // Schneehaube auf jeder Etage (leicht nach oben versetzt).
      const cap = new THREE.Mesh(this.coneGeo(), snow);
      cap.scale.set(layerRadius * 2 * 0.86, layerHeight * 0.42, layerRadius * 2 * 0.86);
      cap.position.set(0, layerBottom + layerHeight * 0.74, 0);
      group.add(cap);
    }
    // Stern / Spitze.
    const star = new THREE.Mesh(this.geometry('star', () => new THREE.OctahedronGeometry(0.5, 0)), goldGlow);
    star.scale.set(big ? 1.1 : 0.7, big ? 1.5 : 1.0, big ? 1.1 : 0.7);
    star.position.set(0, height + 0.2, 0);
    star.name = 'ChristmasStar';
    group.add(star);
    if (big) {
      enableBloom(star);
      this.starMesh = star;
    }
    // Kugeln / Lichter in der Baumkrone.
    const colors = [0xffd27a, 0xff5a4a, 0x6ad1ff, 0xfff2d0];
    for (let i = 0; i < lights; i += 1) {
      const t = (i + 0.5) / lights;
      const ly = bottom + (top - bottom) * t * 0.92;
      const lr = radius * (1 - t * 0.72) * 0.95;
      const angle = i * 2.39996;
      const lx = Math.cos(angle) * lr;
      const lz = Math.sin(angle) * lr;
      this.addBulb(x + lx, y + ly, z + lz, colors[i % colors.length]!, big ? 0.24 : 0.17);
      if (i % 2 === 0) {
        const ball = this.addSphere(group, 0.14, lx, ly, lz, this.glowMat(`ornament-${colors[i % colors.length]}`, colors[i % colors.length]!, 1.8));
        ball.name = 'ChristmasOrnament';
      }
    }
    this.treeCount += 1;
    if (big) {
      this.addCollider(x, z, 1.1, y, y + 3.2, 'christmas-big-tree');
    }
  }

  private buildSnowmen(): void {
    for (const def of SNOWMEN) {
      const y = this.options.getGroundHeight(def.x, def.z);
      const group = new THREE.Group();
      group.name = 'Snowman';
      group.position.set(def.x, y, def.z);
      group.rotation.y = def.yaw;
      this.root.add(group);
      const snow = this.standardMat('snow', 0xf2f6fb, 0.95);
      const coal = this.standardMat('coal', 0x1b1d22, 0.8);
      const carrot = this.standardMat('carrot', 0xe87a2a, 0.8);
      const scarf = this.standardMat('scarf', 0xc62828, 0.85);
      const hat = this.standardMat('hat', 0x20242c, 0.8);
      this.addSphere(group, 0.56, 0, 0.54, 0, snow);
      this.addSphere(group, 0.42, 0, 1.28, 0, snow);
      this.addSphere(group, 0.3, 0, 1.82, 0, snow);
      // Augen, Knöpfe, Nase.
      this.addSphere(group, 0.045, -0.1, 1.9, 0.27, coal);
      this.addSphere(group, 0.045, 0.1, 1.9, 0.27, coal);
      for (const by of [1.18, 1.04]) this.addSphere(group, 0.045, 0, by, 0.41, coal);
      const nose = new THREE.Mesh(this.coneGeo(), carrot);
      nose.scale.set(0.12, 0.36, 0.12);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 1.78, 0.46);
      group.add(nose);
      // Schal + Zylinderhut.
      const ring = new THREE.Mesh(this.torusGeo(), scarf);
      ring.scale.set(0.62, 0.62, 0.62);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 1.58, 0);
      group.add(ring);
      this.addBox(group, 0.16, 0.5, 0.08, 0.2, 1.38, 0.36, scarf, 0.2);
      this.addCylinder(group, 0.34, 0.34, 0.06, 0, 2.08, 0, hat);
      this.addCylinder(group, 0.22, 0.22, 0.34, 0, 2.27, 0, hat);
      this.snowmanCount += 1;
    }
  }

  // ------------------------------------------------------------ Lichterketten & Schnee

  private buildLightStrings(): void {
    for (const s of LIGHT_STRINGS) {
      const roadY = 0;
      for (let i = 0; i < s.count; i += 1) {
        const t = (i + 0.5) / s.count;
        const x = s.x0 + (s.x1 - s.x0) * t;
        const z = s.z0 + (s.z1 - s.z0) * t;
        const sag = Math.sin(t * Math.PI) * 0.9;
        const color = i % 3 === 0 ? 0xffd27a : i % 3 === 1 ? 0xfff2d0 : 0xff6a4a;
        this.addBulb(x, roadY + s.y - sag, z, color, 0.24);
      }
    }
  }

  private addSnowPatch(x: number, z: number, rx: number, rz: number, y: number): void {
    const geo = this.geometry('snow-patch', () => {
      const g = new THREE.CircleGeometry(1, 28);
      g.rotateX(-Math.PI / 2);
      return g;
    });
    const mat = this.mat(
      'snow-patch-mat',
      () =>
        new THREE.MeshStandardMaterial({
          color: 0xeef4fb,
          roughness: 1,
          metalness: 0,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'SnowPatch';
    mesh.scale.set(rx, 1, rz);
    mesh.position.set(x, y, z);
    this.root.add(mesh);
  }

  private buildCollectibles(): void {
    for (const item of CHRISTMAS_ITEMS) {
      const y = this.options.getGroundHeight(item.x, item.z);
      const group = new THREE.Group();
      group.name = `ChristmasItem_${item.id}`;
      group.position.set(item.x, y + 0.75, item.z);
      this.root.add(group);
      if (item.kind === 'gift') {
        const body = this.standardMat('item-gift', 0xc62828, 0.6);
        const ribbon = this.glowMat('item-ribbon', 0xffd76a, 1.5);
        this.addBox(group, 0.62, 0.52, 0.62, 0, 0, 0, body);
        this.addBox(group, 0.66, 0.14, 0.66, 0, 0.02, 0, ribbon);
        this.addBox(group, 0.14, 0.56, 0.66, 0, 0.02, 0, ribbon);
        this.addSphere(group, 0.11, -0.12, 0.34, 0, ribbon);
        this.addSphere(group, 0.11, 0.12, 0.34, 0, ribbon);
      } else {
        const gold = this.glowMat('item-bell', 0xffcf5a, 2.3);
        const dark = this.standardMat('item-bell-dark', 0xb8862b, 0.55, 0.4);
        const bell = new THREE.Mesh(this.geometry('bell', () => new THREE.SphereGeometry(0.5, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)), gold);
        bell.scale.set(0.56, 0.62, 0.56);
        bell.position.y = 0.05;
        enableBloom(bell);
        group.add(bell);
        this.addSphere(group, 0.09, 0, -0.22, 0, dark);
        const ring = new THREE.Mesh(this.torusGeo(), dark);
        ring.scale.set(0.3, 0.3, 0.3);
        ring.position.y = 0.38;
        group.add(ring);
      }
      this.itemMeshes.set(item.id, group);
      this.bobbers.push({ object: group, baseY: y + 0.75, phase: item.x * 0.13 + item.z * 0.07, spin: item.kind === 'gift' ? 0.7 : 1.1 });
    }
  }

  private buildSnow(): void {
    const max = SNOW_FLAKES.ultra;
    const positions = new Float32Array(max * 3);
    const velocities = new Float32Array(max * 3);
    let seed = 0x51f15e;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < max; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 110;
      positions[i * 3 + 1] = rand() * 34 + 1;
      positions[i * 3 + 2] = (rand() - 0.5) * 110;
      velocities[i * 3] = (rand() - 0.5) * 1.4;
      velocities[i * 3 + 1] = 2.2 + rand() * 2.8;
      velocities[i * 3 + 2] = (rand() - 0.5) * 1.4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.snowThermal = makeFlakeTexture();
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.34,
      map: this.snowThermal ?? undefined,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
    });
    this.disposables.push(geo, mat);
    const points = new THREE.Points(geo, mat);
    points.name = 'ChristmasSnow';
    points.frustumCulled = false;
    points.renderOrder = 5;
    this.snow = points;
    this.snowPositions = positions;
    this.snowVelocities = velocities;
    this.root.add(points);
  }

  private buildPointLights(): void {
    const add = (x: number, y: number, z: number, color: number, intensity: number, distance: number): void => {
      const light = new THREE.PointLight(color, intensity, distance, 2);
      light.position.set(x, y, z);
      light.userData.baseIntensity = intensity;
      this.root.add(light);
      this.pointLights.push(light);
    };
    add(-41.5, 5.5, -692, 0xffc27a, 14, 36);
    add(-41.5, 4.0, -666, 0xffb066, 10, 28);
    add(-1108, 4.2, -468, 0xffc27a, 10, 26);
    const lindenY = this.options.getGroundHeight(-650, -55);
    add(-650, lindenY + 4.0, -55, 0xffc27a, 8, 22);
  }

  private rebuildBulbs(): void {
    for (const mesh of this.bulbMeshes) {
      mesh.removeFromParent();
      const mat = mesh.material as THREE.Material;
      if (!this.disposables.includes(mat)) {
        mat.dispose();
        this.disposables.push(mat);
      }
      mesh.dispose();
    }
    this.bulbMeshes.length = 0;
    this.bulbBaselines.length = 0;
    if (this.bulbSpecs.length === 0) return;
    const geo = this.sphereGeo();
    const dummy = new THREE.Object3D();
    for (let g = 0; g < 3; g += 1) {
      const base = new THREE.Color(0xffe2a8);
      const mat = new THREE.MeshBasicMaterial({ color: base.clone(), toneMapped: false, fog: false });
      const mesh = new THREE.InstancedMesh(geo, mat, this.bulbSpecs.length);
      mesh.name = `ChristmasBulbs_${g}`;
      mesh.frustumCulled = false;
      for (let i = 0; i < this.bulbSpecs.length; i += 1) {
        const spec = this.bulbSpecs[i]!;
        dummy.position.set(spec.x, spec.y, spec.z);
        dummy.scale.setScalar(spec.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (spec.color === 0xffd27a) mesh.setColorAt(i, new THREE.Color(0xffd27a));
        else if (spec.color === 0xff6a4a || spec.color === 0xff5a4a) mesh.setColorAt(i, new THREE.Color(0xff5f45));
        else if (spec.color === 0x6ad1ff) mesh.setColorAt(i, new THREE.Color(0x6ad1ff));
        else mesh.setColorAt(i, new THREE.Color(0xfff2d0));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.bulbMeshes.push(mesh);
      this.bulbBaselines.push(base);
      this.root.add(mesh);
    }
    this.disposables.push(geo);
  }

  /** Wendet Qualitätsstufe an: weniger Glühbirnen, Schnee und Punktlichter auf Niedrig. */
  private applyQuality(): void {
    const quality = this.quality;
    const groups = christmasLightGroups(quality);
    const dummy = new THREE.Object3D();
    for (let g = 0; g < this.bulbMeshes.length; g += 1) {
      const mesh = this.bulbMeshes[g]!;
      const active = g < groups;
      mesh.visible = this.enabled && active;
      if (!active) continue;
      for (let i = 0; i < this.bulbSpecs.length; i += 1) {
        const spec = this.bulbSpecs[i]!;
        const show = groups === 1 ? spec.group % 3 === 0 || i % 2 === 0 : spec.group % groups === g;
        if (show) {
          dummy.position.set(spec.x, spec.y, spec.z);
          dummy.scale.setScalar(spec.size);
        } else {
          dummy.position.set(spec.x, -1000, spec.z);
          dummy.scale.setScalar(0);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    const flakes = Math.min(SNOW_FLAKES[quality], SNOW_FLAKES.ultra);
    this.snowActive = flakes;
    if (this.snow) {
      this.snow.geometry.setDrawRange(0, flakes);
      this.snow.visible = this.enabled;
      const mat = this.snow.material as THREE.PointsMaterial;
      mat.size = quality === 'low' ? 0.26 : quality === 'medium' ? 0.3 : 0.34;
    }
    const lightsOn = christmasPointLightsEnabled(quality);
    for (const light of this.pointLights) light.visible = this.enabled && lightsOn;
  }

  private addCollider(x: number, z: number, half: number, minY: number, maxY: number, id: string): void {
    if (!this.colliders) return;
    this.colliders.add(
      { minX: x - half, maxX: x + half, minY, maxY, minZ: z - half, maxZ: z + half },
      'wall',
      'christmas',
      { id },
    );
  }

  // ------------------------------------------------------------ Öffentliche API

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.root.visible = enabled;
    this.applyQuality();
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setPreset(preset: GraphicsPresetName): void {
    const next = qualityFromPreset(preset);
    if (next === this.quality) return;
    this.quality = next;
    this.applyQuality();
  }

  /** Blendet eingesammelte Geschenke/Glöckchen aus. */
  setCollected(ids: readonly string[]): void {
    for (const [id, object] of this.itemMeshes) {
      object.visible = !ids.includes(id);
    }
  }

  /** Pro Frame: Blinken, Schneefall um den Fokus, Stern-Rotation, Lichter. */
  update(dt: number, elapsed: number, focusX: number, focusZ: number, nightFactor: number): void {
    if (!this.enabled) return;
    const groups = christmasLightGroups(this.quality);
    for (let g = 0; g < this.bulbMeshes.length; g += 1) {
      if (g >= groups) continue;
      const mesh = this.bulbMeshes[g]!;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      const base = this.bulbBaselines[g] ?? new THREE.Color(1, 0.9, 0.7);
      let k: number;
      if (groups === 1) {
        k = 1.35 + 0.15 * Math.sin(elapsed * 1.3);
      } else {
        const wave = 0.5 + 0.5 * Math.sin(elapsed * 2.1 + g * 2.094);
        k = 0.55 + 0.95 * wave + nightFactor * 0.35;
      }
      mat.color.copy(base).multiplyScalar(k);
    }
    if (this.starMesh) this.starMesh.rotation.y = elapsed * 0.6;
    // Geschenke/Glöckchen schweben leicht und drehen sich.
    for (const bob of this.bobbers) {
      if (!bob.object.visible) continue;
      bob.object.position.y = bob.baseY + Math.sin(elapsed * 1.8 + bob.phase) * 0.14;
      bob.object.rotation.y = elapsed * bob.spin + bob.phase;
    }
    // Punktlichter nur nachts richtig kräftig (tagsüber dezent).
    const lightFactor = 0.2 + nightFactor * 0.8;
    for (const light of this.pointLights) {
      const base = typeof light.userData.baseIntensity === 'number' ? light.userData.baseIntensity : 10;
      light.intensity = base * lightFactor;
    }
    // Schneefall: Flocken fallen um den Kamerafokus und werden oben wieder eingesetzt.
    if (this.snow && this.snowPositions && this.snowVelocities) {
      const pos = this.snowPositions;
      const vel = this.snowVelocities;
      const active = this.snowActive;
      const dtClamped = Math.min(0.1, Math.max(0, dt));
      const wind = 0.6 + 0.4 * Math.sin(elapsed * 0.35);
      for (let i = 0; i < active; i += 1) {
        const o = i * 3;
        pos[o] = pos[o]! + (vel[o]! + wind) * dtClamped;
        pos[o + 1] = pos[o + 1]! - vel[o + 1]! * dtClamped;
        pos[o + 2] = pos[o + 2]! + vel[o + 2]! * dtClamped;
        if (pos[o + 1]! < -1) {
          pos[o + 1] = 30 + ((i * 7) % 6);
        }
      }
      // Wolke um den Fokus zentrieren: Flocken liegen relativ in [-55, 55] um (0,0).
      this.snow.position.set(focusX, 0, focusZ);
      // Flocken, die weiter als 55 m vom Fokus weg sind, auf die andere Seite setzen.
      for (let i = 0; i < active; i += 1) {
        const o = i * 3;
        const rx = pos[o]!;
        const rz = pos[o + 2]!;
        if (rx > 55) pos[o] = rx - 110;
        else if (rx < -55) pos[o] = rx + 110;
        if (rz > 55) pos[o + 2] = rz - 110;
        else if (rz < -55) pos[o + 2] = rz + 110;
      }
      const attr = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }
  }

  getDebugState(): {
    enabled: boolean;
    quality: ChristmasQuality;
    stalls: number;
    npcs: number;
    trees: number;
    snowmen: number;
    bulbs: number;
    snowFlakes: number;
    pointLights: number;
    items: number;
    itemsVisible: number;
  } {
    let itemsVisible = 0;
    for (const object of this.itemMeshes.values()) if (object.visible) itemsVisible += 1;
    return {
      enabled: this.enabled,
      quality: this.quality,
      stalls: this.stallCount,
      npcs: this.npcCount,
      trees: this.treeCount,
      snowmen: this.snowmanCount,
      bulbs: this.bulbSpecs.length,
      snowFlakes: this.snowActive,
      pointLights: this.pointLights.filter((light) => light.visible).length,
      items: this.itemMeshes.size,
      itemsVisible,
    };
  }

  dispose(): void {
    if (this.colliders) this.colliders.removeByOwner('christmas');
    for (const mesh of this.bulbMeshes) {
      const mat = mesh.material as THREE.Material;
      mat.dispose();
      mesh.dispose();
    }
    this.bulbMeshes.length = 0;
    for (const entry of this.disposables) entry.dispose();
    this.disposables.length = 0;
    this.geometryCache.clear();
    this.materialCache.clear();
    this.snowThermal?.dispose();
    this.snowThermal = null;
    this.root.removeFromParent();
    this.root.clear();
  }
}
