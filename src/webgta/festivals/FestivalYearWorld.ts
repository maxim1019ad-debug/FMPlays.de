import * as THREE from 'three';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { SeasonalFestivalId, FestivalDef } from './festivalYearData';
import { SEASONAL_FESTIVALS } from './festivalYearData';

export interface FestivalYearWorldOptions {
  parent: THREE.Object3D;
  getGroundHeight: (x: number, z: number) => number;
  preset: GraphicsPresetName;
}

interface FestivalGroupState {
  group: THREE.Group;
  spinners: Array<{ object: THREE.Object3D; speed: number }>;
  bobbers: Array<{ object: THREE.Object3D; baseY: number; phase: number; amount: number }>;
}

type Quality = 'low' | 'medium' | 'high' | 'ultra';

/**
 * Sichtbare Jahreszeit-Feste (v9.1): alle Modelle aus billiger Code-Geometrie,
 * keine neuen Assets. Auf Niedrig bleiben Besucher, Buden, Karussell, Bühne,
 * Lichter, Konfetti und Feuerwerk aktiv (nur mit weniger Partikeln/Lichtern).
 */
export class FestivalYearWorld {
  readonly root = new THREE.Group();
  private readonly options: FestivalYearWorldOptions;
  private quality: Quality;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly geometryCache = new Map<string, THREE.BufferGeometry>();
  private readonly materialCache = new Map<string, THREE.Material>();
  private readonly built = new Map<SeasonalFestivalId, FestivalGroupState>();
  private activeIds: SeasonalFestivalId[] = [];

  private fireworks: THREE.Points | null = null;
  private fireworkPositions: Float32Array | null = null;
  private fireworkColors: Float32Array | null = null;
  private fireworkBursts: Array<{ born: number; x: number; y: number; z: number; r: number; g: number; b: number; seed: number }> = [];
  private fireworkClock = 0;
  private fireworkNext = 0;
  private fireworkSeed = 0;

  private confetti: THREE.Points | null = null;
  private confettiPositions: Float32Array | null = null;
  private confettiSeeds: Float32Array | null = null;

  constructor(options: FestivalYearWorldOptions) {
    this.options = options;
    this.quality = qualityFromPreset(options.preset);
    this.root.name = 'FestivalYearWorld';
    options.parent.add(this.root);
    this.buildFireworksPool();
    this.buildConfettiPool();
  }

  private get low(): boolean {
    return this.quality === 'low';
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

  private glowMat(key: string, color: number, intensity = 1.7): THREE.Material {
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

  private addBox(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material, yaw = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(this.boxGeo(), material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    parent.add(mesh);
    return mesh;
  }

  private addSphere(parent: THREE.Object3D, radius: number, x: number, y: number, z: number, material: THREE.Material, sx = 1, sy = 1, sz = 1): THREE.Mesh {
    const mesh = new THREE.Mesh(this.sphereGeo(), material);
    mesh.scale.set(radius * 2 * sx, radius * 2 * sy, radius * 2 * sz);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  private addCylinder(parent: THREE.Object3D, radiusTop: number, radiusBottom: number, height: number, x: number, y: number, z: number, material: THREE.Material, rotX = 0, rotZ = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(this.cylinderGeo(), material);
    mesh.scale.set(radiusTop + radiusBottom, height, radiusTop + radiusBottom);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rotX;
    mesh.rotation.z = rotZ;
    parent.add(mesh);
    return mesh;
  }

  private addCone(parent: THREE.Object3D, radius: number, height: number, x: number, y: number, z: number, material: THREE.Material, rotX = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(this.coneGeo(), material);
    mesh.scale.set(radius * 2, height, radius * 2);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rotX;
    parent.add(mesh);
    return mesh;
  }

  private ground(x: number, z: number): number {
    return this.options.getGroundHeight(x, z);
  }

  // ------------------------------------------------------------ Gruppen

  private ensureBuilt(festival: FestivalDef): FestivalGroupState {
    const existing = this.built.get(festival.id);
    if (existing) return existing;
    const group = new THREE.Group();
    group.name = `SeasonalFestival_${festival.id}`;
    const state: FestivalGroupState = { group, spinners: [], bobbers: [] };
    this.built.set(festival.id, state);

    for (const stall of festival.stalls) this.buildStall(group, stall);
    this.buildVisitors(state, festival);

    switch (festival.id) {
      case 'fruehlingsfest':
        this.buildCarousel(state, -680, -60);
        this.buildFlowerBeds(group, festival);
        break;
      case 'sommerfest':
        this.buildStage(state, -1188, -342);
        this.buildBoatRental(group, festival);
        break;
      case 'erntedank':
        this.buildPumpkins(group, festival);
        this.buildHarvestCrown(group, -1086, -498);
        break;
      case 'lichterfest':
        this.buildLightStrings(group);
        this.buildLanterns(group, festival);
        break;
      case 'karneval':
        this.buildFloat(state, 108, -678, 0.1, 0x7a3ac8, 0xffd23f);
        this.buildFloat(state, 132, -678, -0.1, 0xe83a8a, 0x3ad8c8);
        this.buildBunting(group, festival);
        break;
      default:
        break;
    }
    return state;
  }

  private buildStall(parent: THREE.Group, stall: FestivalDef['stalls'][number]): void {
    const y = this.ground(stall.x, stall.z);
    const group = new THREE.Group();
    group.name = `FestStall_${stall.id}`;
    group.position.set(stall.x, y, stall.z);
    group.rotation.y = stall.yaw;
    parent.add(group);

    const wood = this.standardMat(`stall-wood-${stall.wood}`, stall.wood, 0.9);
    const woodLight = this.standardMat('stall-wood-light', 0xb08050, 0.85);
    const roof = this.standardMat(`stall-roof-${stall.roof}`, stall.roof, 0.7);
    const warm = this.glowMat('stall-window', 0xffd08a, 1.55);

    this.addBox(group, 3.0, 1.0, 1.4, 0, 0.5, 0.2, wood);
    this.addBox(group, 3.2, 0.12, 1.6, 0, 1.06, 0.2, woodLight);
    this.addBox(group, 3.0, 2.0, 0.12, 0, 1.15, -0.55, wood);
    this.addBox(group, 0.12, 2.0, 1.4, -1.46, 1.15, 0.15, wood);
    this.addBox(group, 0.12, 2.0, 1.4, 1.46, 1.15, 0.15, wood);
    for (const px of [-1.36, 1.36]) this.addBox(group, 0.12, 2.25, 0.12, px, 1.12, 0.85, woodLight);
    const roofMesh = this.addBox(group, 3.7, 0.16, 2.5, 0, 2.42, 0.05, roof);
    roofMesh.rotation.x = -0.14;
    this.addBox(group, 2.2, 0.95, 0.08, 0, 1.42, -0.48, warm);
    this.addBox(group, 2.5, 0.42, 0.08, 0, 2.2, 0.95, roof);

    // Auslage nach Stand-Typ (billig, bunt, ohne Markennamen).
    const colors: number[] = [];
    if (stall.kind === 'flowers') colors.push(0xff7ab8, 0xffd23f, 0x8ad8ff, 0xff8a4a, 0xb88aff);
    else if (stall.kind === 'bar') colors.push(0x35d7ff, 0xffd23f, 0xff6a6a, 0xf4f4f0);
    else if (stall.kind === 'farm') colors.push(0xe87a2a, 0xd8a03a, 0x8a9a3a, 0xb85a2a);
    else if (stall.kind === 'gluehwein') colors.push(0xa83a2a, 0xd8a03a, 0x8a3a2a);
    else if (stall.kind === 'lanterns') colors.push(0xffd27a, 0xff9a3c, 0xfff0c0);
    else if (stall.kind === 'drinks') colors.push(0x3ad8c8, 0xffd23f, 0x7ad84a);
    else colors.push(0xff6a9a, 0x7ad8ff, 0xffd23f, 0xb88aff);
    for (let i = 0; i < 4; i += 1) {
      const material = this.standardMat(`stall-item-${colors[i % colors.length]}`, colors[i % colors.length]!, 0.65);
      const bx = -1.05 + i * 0.7;
      if (stall.kind === 'flowers') {
        this.addSphere(group, 0.17, bx, 1.34, 0.3, material);
        this.addCylinder(group, 0.03, 0.03, 0.2, bx, 1.16, 0.3, this.standardMat('stall-stem', 0x3a8a4a, 0.9));
      } else if (stall.kind === 'farm') {
        this.addSphere(group, 0.2, bx, 1.3, 0.3, material, 1.15, 0.85, 1.15);
        this.addCylinder(group, 0.025, 0.025, 0.1, bx, 1.48, 0.3, this.standardMat('pumpkin-stem', 0x4a6a2a, 0.9));
      } else if (stall.kind === 'gluehwein' || stall.kind === 'drinks' || stall.kind === 'bar') {
        this.addCylinder(group, 0.1, 0.08, 0.28, bx, 1.24, 0.3, material);
      } else {
        this.addBox(group, 0.26, 0.26, 0.26, bx, 1.25, 0.3, material, i * 0.3);
      }
    }
  }

  private buildVisitors(state: FestivalGroupState, festival: FestivalDef): void {
    const skin = this.standardMat('visitor-skin', 0xe2b48c, 0.8);
    const dark = this.standardMat('visitor-dark', 0x23252c, 0.85);
    const skipped = this.low ? 2 : 1; // Niedrig: jeder zweite Besucher, aber Gruppe bleibt sichtbar.
    festival.visitors.forEach((visitor, index) => {
      if (index % skipped === 1) return;
      const y = this.ground(visitor.x, visitor.z);
      const figure = new THREE.Group();
      figure.name = `FestVisitor_${festival.id}_${index}`;
      figure.position.set(visitor.x, y, visitor.z);
      figure.rotation.y = visitor.yaw;
      state.group.add(figure);
      const coat = this.standardMat(`visitor-coat-${visitor.coat}`, visitor.coat, 0.8);
      const hat = this.standardMat(`visitor-hat-${visitor.hat}`, visitor.hat, 0.8);
      this.addBox(figure, 0.2, 0.75, 0.22, -0.14, 0.42, 0, dark);
      this.addBox(figure, 0.2, 0.75, 0.22, 0.14, 0.42, 0, dark);
      this.addBox(figure, 0.62, 0.78, 0.36, 0, 1.15, 0, coat);
      this.addBox(figure, 0.16, 0.66, 0.2, -0.4, 1.12, 0.02, coat);
      this.addBox(figure, 0.16, 0.66, 0.2, 0.4, 1.12, 0.02, coat);
      this.addSphere(figure, 0.22, 0, 1.72, 0.02, skin);
      if (visitor.costume) {
        // Karneval: bunte Zipfelmütze + Maske.
        this.addCone(figure, 0.2, 0.46, 0, 2.02, 0, hat);
        this.addBox(figure, 0.34, 0.1, 0.06, 0, 1.74, 0.22, this.standardMat('visitor-mask', 0x1b1d22, 0.6));
      } else {
        this.addCylinder(figure, 0.22, 0.24, 0.14, 0, 1.92, 0, hat);
      }
      state.bobbers.push({ object: figure, baseY: y, phase: index * 0.9 + festival.startDay, amount: 0.045 });
    });
    // Zwei Bühnen-/Bandfiguren fürs Sommerfest werden in buildStage ergänzt.
  }

  private buildCarousel(state: FestivalGroupState, x: number, z: number): void {
    const y = this.ground(x, z);
    const group = new THREE.Group();
    group.name = 'FestCarousel';
    group.position.set(x, y, z);
    state.group.add(group);
    const base = this.standardMat('carousel-base', 0x5a3a2a, 0.85);
    const red = this.standardMat('carousel-red', 0xd84a4a, 0.7);
    const cream = this.standardMat('carousel-cream', 0xfff0d0, 0.8);
    const gold = this.glowMat('carousel-gold', 0xffd27a, 1.4);
    this.addCylinder(group, 2.8, 2.8, 0.28, 0, 0.14, 0, base);
    this.addCylinder(group, 0.16, 0.2, 3.6, 0, 1.95, 0, gold);
    const spin = new THREE.Group();
    spin.name = 'CarouselSpin';
    spin.position.y = 1.0;
    group.add(spin);
    // Gestreiftes Zeltdach.
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      const stripe = this.addCone(spin, 0.38, 2.2, Math.cos(angle) * 1.15, 2.2, Math.sin(angle) * 1.15, i % 2 === 0 ? red : cream);
      stripe.scale.x *= 1.1;
    }
    this.addCone(spin, 2.9, 1.1, 0, 3.35, 0, red);
    this.addSphere(spin, 0.22, 0, 3.95, 0, gold);
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * Math.PI * 2;
      const px = Math.cos(angle) * 2.0;
      const pz = Math.sin(angle) * 2.0;
      this.addCylinder(spin, 0.045, 0.045, 2.4, px, 1.0, pz, gold);
      this.addBox(spin, 0.8, 0.34, 0.34, px, 0.55, pz, i % 2 === 0 ? cream : red, angle + Math.PI / 2);
      this.addBox(spin, 0.26, 0.42, 0.26, px, 0.95, pz, i % 2 === 0 ? red : cream);
    }
    state.spinners.push({ object: spin, speed: 0.45 });
    state.bobbers.push({ object: spin, baseY: 1.0, phase: 0.4, amount: 0.04 });
  }

  private buildFlowerBeds(group: THREE.Group, festival: FestivalDef): void {
    const petals = [0xff7ab8, 0xffd23f, 0x8ad8ff, 0xff8a4a, 0xb88aff];
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * Math.PI * 2;
      const radius = 18 + (i % 3) * 2.2;
      const x = festival.centerX + Math.cos(angle) * radius;
      const z = festival.centerZ + Math.sin(angle) * radius;
      const y = this.ground(x, z);
      const material = this.glowMat(`flower-${petals[i % petals.length]}`, petals[i % petals.length]!, 1.15);
      this.addSphere(group, 0.2, x, y + 0.35, z, material);
      this.addCylinder(group, 0.03, 0.03, 0.35, x, y + 0.17, z, this.standardMat('flower-stem', 0x3a8a4a, 0.9));
    }
  }

  private buildStage(state: FestivalGroupState, x: number, z: number): void {
    const y = this.ground(x, z);
    const group = new THREE.Group();
    group.name = 'FestStage';
    group.position.set(x, y, z);
    state.group.add(group);
    const wood = this.standardMat('stage-wood', 0x6a4a2e, 0.85);
    const deck = this.standardMat('stage-deck', 0x8a6a4a, 0.8);
    const dark = this.standardMat('stage-dark', 0x23252c, 0.7);
    const lightA = this.glowMat('stage-light-a', 0x35d7ff, 1.6);
    const lightB = this.glowMat('stage-light-b', 0xff6a9a, 1.6);
    this.addBox(group, 7.2, 0.5, 4.0, 0, 0.25, 0, wood);
    this.addBox(group, 7.0, 0.12, 3.8, 0, 0.56, 0, deck);
    this.addBox(group, 7.2, 4.2, 0.25, 0, 2.5, -1.9, wood);
    this.addBox(group, 7.6, 0.2, 4.2, 0, 4.7, 0, dark);
    this.addBox(group, 0.5, 1.6, 0.5, -3.1, 0.9, 1.5, dark);
    this.addBox(group, 0.5, 1.6, 0.5, 3.1, 0.9, -1.5, dark);
    this.addBox(group, 2.0, 0.35, 0.2, 0, 4.3, 1.9, lightA);
    this.addBox(group, 2.0, 0.35, 0.2, 0, 4.3, -1.95, lightB);
    // Drei Musiker mit Gitarre/Mikro auf der Bühne.
    const coats = [0xe85a8a, 0x3ad8c8, 0xffd23f];
    const skin = this.standardMat('visitor-skin', 0xe2b48c, 0.8);
    for (let i = 0; i < 3; i += 1) {
      const fx = -2.0 + i * 2.0;
      const coat = this.standardMat(`band-coat-${coats[i]}`, coats[i]!, 0.8);
      this.addBox(group, 0.2, 0.7, 0.22, fx - 0.14, 0.95, 0.2, dark);
      this.addBox(group, 0.2, 0.7, 0.22, fx + 0.14, 0.95, 0.2, dark);
      this.addBox(group, 0.62, 0.78, 0.36, fx, 1.68, 0.2, coat);
      this.addSphere(group, 0.22, fx, 2.25, 0.22, skin);
      if (i !== 1) {
        this.addBox(group, 0.16, 0.7, 0.16, fx - 0.42, 1.95, 0.35, coat, 0.3);
        this.addBox(group, 0.6, 0.5, 0.14, fx + 0.15, 1.55, 0.52, this.standardMat('band-guitar', 0xc26a1a, 0.6), 0.4);
      }
      state.bobbers.push({ object: group, baseY: y, phase: i * 1.3, amount: 0 });
    }
    // Das Bühnen-Group regt sich nicht: Bobber ohne Betrag werden in update übersprungen.
  }

  private buildBoatRental(group: THREE.Group, festival: FestivalDef): void {
    const boatColors = [0xe85a5a, 0x35b8d8, 0xffd23f];
    const positions: Array<[number, number]> = [
      [festival.centerX - 42, festival.centerZ + 30],
      [festival.centerX - 58, festival.centerZ + 38],
      [festival.centerX - 28, festival.centerZ + 36],
    ];
    positions.forEach(([x, z], index) => {
      const local = new THREE.Group();
      local.position.set(x, 0.02, z);
      local.rotation.y = 0.4 + index * 0.7;
      group.add(local);
      const hull = this.standardMat(`boat-${boatColors[index]}`, boatColors[index]!, 0.6);
      const wood = this.standardMat('boat-wood', 0x8a6a4a, 0.85);
      this.addBox(local, 1.4, 0.28, 3.2, 0, 0.18, 0, hull);
      this.addBox(local, 1.1, 0.14, 1.6, 0, 0.36, -0.3, wood);
      this.addBox(local, 0.5, 0.22, 0.8, 0, 0.45, 1.0, wood);
    });
  }

  private buildPumpkins(group: THREE.Group, festival: FestivalDef): void {
    const orange = this.standardMat('pumpkin-orange', 0xe87a1a, 0.8);
    const orangeDark = this.standardMat('pumpkin-dark', 0xc25a12, 0.85);
    const stem = this.standardMat('pumpkin-stem', 0x4a6a2a, 0.9);
    const hay = this.standardMat('hay-bale', 0xd8b85a, 0.95);
    const spots: Array<[number, number, number]> = [
      [festival.centerX + 18, festival.centerZ - 6, 0.42],
      [festival.centerX + 19.2, festival.centerZ - 5.6, 0.3],
      [festival.centerX + 18.5, festival.centerZ - 4.6, 0.34],
      [festival.centerX + 20.2, festival.centerZ - 7.0, 0.26],
      [festival.centerX - 18, festival.centerZ + 9, 0.36],
      [festival.centerX - 16.8, festival.centerZ + 9.6, 0.28],
      [festival.centerX + 6, festival.centerZ + 20, 0.4],
    ];
    for (const [x, z, radius] of spots) {
      const y = this.ground(x, z);
      this.addSphere(group, radius, x, y + radius * 0.8, z, radius > 0.33 ? orange : orangeDark, 1.15, 0.85, 1.15);
      this.addCylinder(group, 0.04, 0.05, radius * 0.7, x, y + radius * 1.55, z, stem);
    }
    for (const [x, z] of [[festival.centerX - 4, festival.centerZ + 14], [festival.centerX + 12, festival.centerZ + 12]] as Array<[number, number]>) {
      const y = this.ground(x, z);
      this.addBox(group, 2.2, 0.9, 1.2, x, y + 0.45, z, hay, 0.2);
      this.addBox(group, 2.0, 0.45, 0.9, x, y + 1.1, z, hay, -0.25);
    }
  }

  private buildHarvestCrown(group: THREE.Group, x: number, z: number): void {
    const y = this.ground(x, z);
    const wood = this.standardMat('crown-wood', 0x6b4a2e, 0.9);
    const gold = this.glowMat('crown-gold', 0xffd27a, 1.5);
    const wheat = this.standardMat('crown-wheat', 0xd8b05a, 0.9);
    this.addCylinder(group, 0.1, 0.14, 3.4, x, y + 1.7, z, wood);
    const ring = new THREE.Mesh(this.torusGeo(), gold);
    ring.scale.set(2.4, 2.4, 2.4);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y + 3.4, z);
    group.add(ring);
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      const px = x + Math.cos(angle) * 1.15;
      const pz = z + Math.sin(angle) * 1.15;
      this.addCone(group, 0.12, 0.7, px, y + 3.75, pz, wheat);
    }
    this.addBox(group, 1.5, 0.5, 0.1, x, y + 2.0, z + 0.08, this.standardMat('crown-sign', 0xc26a1a, 0.7));
  }

  private buildLightStrings(group: THREE.Group): void {
    const warm = this.glowMat('light-string-warm', 0xffd27a, 1.8);
    const white = this.glowMat('light-string-white', 0xfff2d0, 1.6);
    const strings: Array<[number, number, number, number, number, number]> = [
      [-58, -692, -26, -692, 6.2, 14],
      [-58, -668, -26, -668, 6.2, 14],
      [-66, -680, -18, -680, 6.6, 14],
      [-52, -702, -30, -660, 5.6, 10],
    ];
    for (const [x0, z0, x1, z1, y, count] of strings) {
      for (let i = 0; i < count; i += 1) {
        if (this.low && i % 2 === 1) continue;
        const t = (i + 0.5) / count;
        const sag = Math.sin(t * Math.PI) * 0.7;
        const x = x0 + (x1 - x0) * t;
        const z = z0 + (z1 - z0) * t;
        this.addSphere(group, 0.11, x, y - sag, z, i % 3 === 0 ? white : warm);
      }
    }
  }

  private buildLanterns(group: THREE.Group, festival: FestivalDef): void {
    const glow = this.glowMat('lantern-glow', 0xffb84d, 1.9);
    const post = this.standardMat('lantern-post', 0x2c3238, 0.7);
    const coords: Array<[number, number]> = [];
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2 + 0.3;
      coords.push([festival.centerX + Math.cos(angle) * 17, festival.centerZ + Math.sin(angle) * 12]);
    }
    for (const [x, z] of coords) {
      const y = this.ground(x, z);
      this.addCylinder(group, 0.06, 0.08, 2.6, x, y + 1.3, z, post);
      this.addBox(group, 0.4, 0.48, 0.4, x, y + 2.75, z, glow);
      this.addBox(group, 0.52, 0.08, 0.52, x, y + 3.02, z, post);
    }
    // Sechs tragbare Laternen auf dem Boden für den Umzug.
    for (let i = 0; i < 6; i += 1) {
      const x = festival.centerX - 14 + i * 5.5;
      const z = festival.centerZ + 12 + (i % 2) * 2;
      const y = this.ground(x, z);
      this.addBox(group, 0.34, 0.44, 0.34, x, y + 0.28, z, glow);
      this.addBox(group, 0.42, 0.06, 0.42, x, y + 0.53, z, post);
    }
  }

  private buildFloat(state: FestivalGroupState, x: number, z: number, yaw: number, body: number, accent: number): void {
    const y = this.ground(x, z);
    const group = new THREE.Group();
    group.name = 'CarnivalFloat';
    group.position.set(x, y, z);
    group.rotation.y = yaw;
    state.group.add(group);
    const bodyMat = this.standardMat(`float-body-${body}`, body, 0.65);
    const accentMat = this.glowMat(`float-accent-${accent}`, accent, 1.45);
    const dark = this.standardMat('float-dark', 0x2a2c34, 0.8);
    this.addBox(group, 2.4, 0.55, 5.2, 0, 0.6, 0, bodyMat);
    for (const wz of [-1.7, 1.7]) {
      for (const wx of [-1.15, 1.15]) this.addCylinder(group, 0.44, 0.44, 0.3, wx, 0.42, wz, dark, 0, Math.PI / 2);
    }
    this.addBox(group, 2.0, 1.9, 0.5, 0, 1.75, -1.9, bodyMat);
    this.addBox(group, 2.1, 0.2, 0.56, 0, 2.76, -1.9, accentMat);
    this.addBox(group, 1.5, 1.2, 0.14, 0, 1.8, -1.6, this.glowMat('float-window', 0xffe0a0, 1.4));
    // Figuren auf dem Wagen.
    const skin = this.standardMat('visitor-skin', 0xe2b48c, 0.8);
    for (const fx of [-0.65, 0.65]) {
      this.addBox(group, 0.5, 0.78, 0.34, fx, 1.42, -0.1, accentMat);
      this.addSphere(group, 0.2, fx, 1.95, -0.1, skin);
      this.addCone(group, 0.18, 0.42, fx, 2.24, -0.1, bodyMat);
    }
    for (let i = 0; i < 4; i += 1) {
      this.addSphere(group, 0.12, -0.9 + i * 0.6, 1.35 + (i % 2) * 0.25, 1.5, accentMat);
    }
    state.bobbers.push({ object: group, baseY: y, phase: x * 0.2, amount: 0.015 });
  }

  private buildBunting(group: THREE.Group, festival: FestivalDef): void {
    const colors = [0xe83a8a, 0xffd23f, 0x3ad8c8, 0x7a3ac8, 0x3a8ad8];
    for (let i = 0; i < 18; i += 1) {
      const t = i / 17;
      const x = festival.centerX - 28 + t * 56;
      const z = festival.centerZ + (i % 2 === 0 ? 20 : -20);
      const y = this.ground(x, z) + 5.2 + Math.sin(t * Math.PI) * 1.1;
      const mat = this.glowMat(`bunting-${colors[i % colors.length]}`, colors[i % colors.length]!, 1.25);
      this.addBox(group, 0.45, 0.55, 0.05, x, y, z, mat, i * 0.5);
    }
  }

  // ------------------------------------------------------------ Partikel (Feuerwerk, Konfetti)

  private buildFireworksPool(): void {
    const maxBursts = 6;
    const perBurst = 24;
    const positions = new Float32Array(maxBursts * perBurst * 3);
    const colors = new Float32Array(maxBursts * perBurst * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: 1.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    });
    this.disposables.push(geo, mat);
    const points = new THREE.Points(geo, mat);
    points.name = 'FestivalFireworks';
    points.frustumCulled = false;
    points.renderOrder = 8;
    points.visible = false;
    this.root.add(points);
    this.fireworks = points;
    this.fireworkPositions = positions;
    this.fireworkColors = colors;
  }

  private buildConfettiPool(): void {
    const max = 150;
    const positions = new Float32Array(max * 3);
    const colors = new Float32Array(max * 3);
    const seeds = new Float32Array(max);
    const palette: Array<[number, number, number]> = [
      [1, 0.3, 0.55],
      [1, 0.82, 0.25],
      [0.25, 0.85, 0.8],
      [0.65, 0.45, 1],
      [0.35, 0.6, 1],
      [1, 1, 1],
    ];
    for (let i = 0; i < max; i += 1) {
      const angle = (i / max) * Math.PI * 2 * 7.3;
      const radius = 3 + ((i * 37) % 22);
      positions[i * 3] = 120 + Math.cos(angle) * radius;
      positions[i * 3 + 1] = 1 + ((i * 17) % 90) / 10;
      positions[i * 3 + 2] = -680 + Math.sin(angle) * radius;
      const color = palette[i % palette.length]!;
      colors[i * 3] = color[0];
      colors[i * 3 + 1] = color[1];
      colors[i * 3 + 2] = color[2];
      seeds[i] = (i % 13) / 13;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
      fog: false,
    });
    this.disposables.push(geo, mat);
    const points = new THREE.Points(geo, mat);
    points.name = 'FestivalConfetti';
    points.frustumCulled = false;
    points.renderOrder = 7;
    points.visible = false;
    this.root.add(points);
    this.confetti = points;
    this.confettiPositions = positions;
    this.confettiSeeds = seeds;
  }

  private updateFireworks(dt: number, elapsed: number, evening: boolean): void {
    if (!this.fireworks || !this.fireworkPositions || !this.fireworkColors) return;
    if (!evening) {
      this.fireworks.visible = false;
      this.fireworkBursts = [];
      this.fireworkClock = 0;
      this.fireworkNext = 0;
      this.fireworks.geometry.setDrawRange(0, 0);
      return;
    }
    this.fireworks.visible = true;
    const step = Math.min(0.1, Math.max(0, dt));
    this.fireworkClock += step;
    this.fireworkNext -= step;
    const maxBursts = 6;
    const palette: Array<[number, number, number]> = [
      [1, 0.55, 0.25],
      [1, 0.85, 0.3],
      [0.35, 0.75, 1],
      [1, 0.35, 0.65],
      [0.45, 1, 0.65],
      [0.8, 0.55, 1],
    ];
    if (this.fireworkNext <= 0 && this.fireworkBursts.length < maxBursts) {
      this.fireworkNext = this.low ? 1.3 : 0.65;
      this.fireworkSeed += 1;
      const seed = this.fireworkSeed;
      const angle = seed * 2.1;
      const dist = 5 + ((seed * 7) % 24);
      const bx = -1245 + Math.cos(angle) * dist;
      const bz = -270 + Math.sin(angle) * dist;
      const by = 24 + ((seed * 5) % 12);
      const color = palette[seed % palette.length]!;
      this.fireworkBursts.push({ born: this.fireworkClock, x: bx, y: by, z: bz, r: color[0], g: color[1], b: color[2], seed });
    }
    this.fireworkBursts = this.fireworkBursts.filter((burst) => this.fireworkClock - burst.born < 1.8);
    const perBurst = 24;
    let index = 0;
    for (const burst of this.fireworkBursts) {
      const age = this.fireworkClock - burst.born;
      const t = Math.min(1, age / 1.8);
      const radius = (1 - Math.pow(1 - t, 2)) * 16;
      const fade = 1 - Math.max(0, (t - 0.65) / 0.35);
      for (let p = 0; p < perBurst; p += 1) {
        const theta = (p / perBurst) * Math.PI * 2 + burst.seed * 0.13;
        const phi = ((p * 31 + burst.seed) % 23) / 23 * Math.PI - Math.PI / 2;
        const horizontal = Math.cos(phi) * radius;
        const o = index * 3;
        this.fireworkPositions[o] = burst.x + Math.cos(theta) * horizontal;
        this.fireworkPositions[o + 1] = burst.y + Math.sin(phi) * radius - 3.2 * age * age;
        this.fireworkPositions[o + 2] = burst.z + Math.sin(theta) * horizontal;
        this.fireworkColors[o] = burst.r * fade;
        this.fireworkColors[o + 1] = burst.g * fade;
        this.fireworkColors[o + 2] = burst.b * fade;
        index += 1;
      }
    }
    const geo = this.fireworks.geometry;
    const maxLen = this.low ? 3 * perBurst : 6 * perBurst;
    const visible = Math.min(index, maxLen);
    geo.setDrawRange(0, visible);
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    void elapsed;
  }

  private updateConfetti(dt: number, elapsed: number, active: boolean): void {
    if (!this.confetti || !this.confettiPositions || !this.confettiSeeds) return;
    if (!active) {
      this.confetti.visible = false;
      this.confetti.geometry.setDrawRange(0, 0);
      return;
    }
    const max = 150;
    const count = this.low ? 70 : max;
    const step = Math.min(0.1, Math.max(0, dt));
    const pos = this.confettiPositions;
    for (let i = 0; i < max; i += 1) {
      const o = i * 3;
      if (pos[o + 1] > 0.3) {
        pos[o + 1] -= step * (0.9 + ((i % 5) * 0.15));
        pos[o] += Math.sin(elapsed * 1.7 + i) * step * 0.35;
        pos[o + 2] += Math.cos(elapsed * 1.3 + i * 0.7) * step * 0.35;
      } else if (i < count) {
        // Wieder nach oben setzen, solange das Fest läuft.
        pos[o + 1] = 9 + ((i * 17) % 40) / 10;
      }
    }
    this.confetti.visible = true;
    this.confetti.geometry.setDrawRange(0, count);
    (this.confetti.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  // ------------------------------------------------------------ Öffentliche API

  setPreset(preset: GraphicsPresetName): void {
    this.quality = qualityFromPreset(preset);
  }

  /** Zeigt genau die aktiven Feste; alle anderen werden abgebaut (aus dem Szenengraph entfernt). */
  setActive(ids: readonly SeasonalFestivalId[]): void {
    const next = [...new Set(ids)];
    for (const id of this.activeIds) {
      if (next.includes(id)) continue;
      const state = this.built.get(id);
      if (state) this.root.remove(state.group);
    }
    for (const id of next) {
      if (this.activeIds.includes(id)) continue;
      const festival = SEASONAL_FESTIVALS.find((entry) => entry.id === id);
      if (!festival) continue;
      const state = this.ensureBuilt(festival);
      if (!state.group.parent) this.root.add(state.group);
    }
    this.activeIds = next;
  }

  getActiveIds(): readonly SeasonalFestivalId[] {
    return this.activeIds;
  }

  update(dt: number, elapsed: number, nightFactor: number, hours: number): void {
    for (const id of this.activeIds) {
      const state = this.built.get(id);
      if (!state) continue;
      for (const spinner of state.spinners) spinner.object.rotation.y += dt * spinner.speed;
      for (const bobber of state.bobbers) {
        if (bobber.amount <= 0) continue;
        bobber.object.position.y = bobber.baseY + Math.sin(elapsed * 1.6 + bobber.phase) * bobber.amount;
      }
    }
    const summer = this.activeIds.includes('sommerfest');
    const evening = nightFactor > 0.25 || hours >= 19 || hours < 5;
    this.updateFireworks(dt, elapsed, summer && evening);
    this.updateConfetti(dt, elapsed, this.activeIds.includes('karneval'));
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const state of this.built.values()) state.group.removeFromParent();
    this.built.clear();
    this.activeIds = [];
    for (const entry of this.disposables) entry.dispose();
    this.disposables.length = 0;
    this.geometryCache.clear();
    this.materialCache.clear();
  }
}

function qualityFromPreset(preset: GraphicsPresetName): Quality {
  return preset === 'low' || preset === 'medium' || preset === 'high' || preset === 'ultra' ? preset : 'medium';
}
