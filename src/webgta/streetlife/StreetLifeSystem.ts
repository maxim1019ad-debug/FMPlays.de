import * as THREE from 'three';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import { enableBloom } from '../gfx/Materials';
import {
  STREET_ACTORS,
  STREET_CLUSTERS,
  STREET_LIFE_PRESETS,
  actorActiveAt,
  routineParam,
  sampleRoute,
  type StreetActorDef,
  type StreetClusterDef,
  type StreetLifePreset,
} from './streetLifeData';

export interface StreetLifeOptions {
  scene: THREE.Scene;
  getGroundHeight: (x: number, z: number) => number;
  getFocus: () => { x: number; z: number };
  getHours: () => number;
  getPreset: () => GraphicsPresetName;
  /** Standard true; false blendet das komplette Straßenleben aus (z. B. für Tests). */
  enabled?: boolean;
}

interface BuiltCluster {
  def: StreetClusterDef;
  group: THREE.Group;
  details: THREE.Object3D[];
}

interface BuiltActor {
  def: StreetActorDef;
  root: THREE.Group;
  pivot: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  dog: THREE.Group | null;
  dogLegs: THREE.Group[];
  dogTail: THREE.Object3D | null;
  guitar: THREE.Object3D | null;
  paper: THREE.Object3D | null;
  x: number;
  z: number;
  heading: number;
  active: boolean;
  phase: number;
}

export interface StreetLifeDebugState {
  preset: GraphicsPresetName;
  enabled: boolean;
  hours: number;
  clustersVisible: string[];
  actors: Array<{ id: string; kind: string; label: string; active: boolean; x: number; z: number }>;
  totals: { clusters: number; actors: number; definitions: number };
}

const SKIN_COLORS = [0xf0c3a0, 0xd9a982, 0xb97a55, 0x8a5a3c];

/**
 * Erweitertes Straßenleben (v4.6), komplett client-seitig und leichtgewichtig:
 * - Marktstände, Café-Tische und Zeitungsstände (feste Cluster, nur in Spielernähe sichtbar)
 * - Straßenmusiker, Zeitungsverkäufer, Hundehalter mit Hund an der Leine, Pendler mit Alltagsrouten
 * - Qualitätsstufen begrenzen Anzahl und Sichtweite; Geometrien/Materialien werden geteilt.
 */
export class StreetLifeSystem {
  readonly root = new THREE.Group();
  private readonly options: StreetLifeOptions;
  private readonly clusters: BuiltCluster[] = [];
  private readonly actors: BuiltActor[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly box: THREE.BoxGeometry;
  private readonly cylinder: THREE.CylinderGeometry;
  private readonly cone: THREE.ConeGeometry;
  private readonly sphere: THREE.SphereGeometry;
  private readonly routeSample = { x: 0, z: 0, heading: 0 };
  private presetName: GraphicsPresetName = 'medium';
  private preset: StreetLifePreset = STREET_LIFE_PRESETS.medium;
  private enabled: boolean;
  private elapsed = 0;
  private cullTimer = 0;
  private readonly activeActors: boolean[] = [];
  private disposed = false;

  constructor(options: StreetLifeOptions) {
    this.options = options;
    this.enabled = options.enabled !== false;
    this.root.name = 'StreetLifeSystem';
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    this.cone = new THREE.ConeGeometry(0.5, 1, 10);
    this.sphere = new THREE.SphereGeometry(0.5, 8, 6);
    this.geometries.push(this.box, this.cylinder, this.cone, this.sphere);

    for (const def of STREET_CLUSTERS) {
      this.clusters.push(this.buildCluster(def));
    }
    for (const def of STREET_ACTORS) {
      this.actors.push(this.buildActor(def));
      this.activeActors.push(false);
    }
    this.root.visible = this.enabled;
    options.scene.add(this.root);
    this.setPreset(options.getPreset());
    this.cull(0);
  }

  // ------------------------------------------------------------ Hilfsfunktionen

  private mat(color: number, roughness = 0.78, metalness = 0.04, emissive = 0): THREE.MeshStandardMaterial {
    const key = `${color}:${roughness}:${metalness}:${emissive}`;
    const cached = this.materialCache.get(key);
    if (cached) return cached;
    const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    if (emissive > 0) {
      mat.emissive = new THREE.Color(color);
      mat.emissiveIntensity = emissive;
    }
    this.materials.push(mat);
    this.materialCache.set(key, mat);
    return mat;
  }

  private addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: number,
    options: { roughness?: number; metalness?: number; emissive?: number; rotY?: number; rotX?: number; rotZ?: number } = {},
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.box, this.mat(color, options.roughness, options.metalness, options.emissive));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    if (options.rotY) mesh.rotation.y = options.rotY;
    if (options.rotX) mesh.rotation.x = options.rotX;
    if (options.rotZ) mesh.rotation.z = options.rotZ;
    parent.add(mesh);
    return mesh;
  }

  private addCylinder(
    parent: THREE.Object3D,
    radius: number,
    height: number,
    x: number,
    y: number,
    z: number,
    color: number,
    options: { roughness?: number; emissive?: number } = {},
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.cylinder, this.mat(color, options.roughness, 0.05, options.emissive));
    mesh.position.set(x, y, z);
    mesh.scale.set(radius * 2, height, radius * 2);
    parent.add(mesh);
    return mesh;
  }

  // ------------------------------------------------------------ Cluster (Markt, Café, Zeitung)

  private buildCluster(def: StreetClusterDef): BuiltCluster {
    const group = new THREE.Group();
    group.name = `StreetCluster:${def.id}`;
    const y = this.options.getGroundHeight(def.x, def.z);
    group.position.set(def.x, y, def.z);
    group.rotation.y = def.rot;
    const details: THREE.Object3D[] = [];
    const variantColors = [0xd94f3d, 0x2f7fa8, 0x3f8f5a, 0xe0a23c];
    const awning = variantColors[def.variant % variantColors.length]!;

    if (def.kind === 'market') {
      // Verkaufstresen + Gestell
      this.addBox(group, 2.8, 0.95, 1.3, 0, 0.48, 0, 0x6b4a32, { roughness: 0.85 });
      this.addBox(group, 3.0, 0.08, 1.5, 0, 1.0, 0, 0x9c7a56, { roughness: 0.7 });
      for (const px of [-1.35, 1.35]) {
        for (const pz of [-0.55, 0.55]) {
          this.addBox(group, 0.09, 2.5, 0.09, px, 1.25, pz, 0x4a3626);
        }
      }
      // Gestreiftes Markisen-Dach (abwechselnd Farbstreifen)
      for (let i = 0; i < 5; i += 1) {
        const color = i % 2 === 0 ? awning : 0xf2efe6;
        const stripe = this.addBox(group, 0.62, 0.1, 2.1, -1.3 + i * 0.65, 2.55, 0.05, color, { rotX: 0.12 });
        details.push(stripe);
      }
      // Warenkisten und Auslage
      this.addBox(group, 0.7, 0.4, 0.55, -0.8, 1.24, 0.1, 0x8a623e);
      this.addBox(group, 0.6, 0.34, 0.5, 0.1, 1.21, -0.1, 0x4f7d3a);
      this.addBox(group, 0.5, 0.3, 0.45, 0.95, 1.19, 0.15, 0xc9562f);
      // Kisten vor dem Stand
      this.addBox(group, 0.75, 0.45, 0.6, 1.7, 0.23, 0.75, 0x7a5a3a, { rotY: 0.3 });
      this.addBox(group, 0.65, 0.4, 0.55, -1.65, 0.2, 0.8, 0x6b4a32, { rotY: -0.2 });
      // Warme Lichterkette (Emissive, ohne echtes Licht)
      for (let i = 0; i < 4; i += 1) {
        const bulb = this.addBox(group, 0.09, 0.09, 0.09, -1.05 + i * 0.7, 2.36, 0.72, 0xffd27a, { emissive: 1.6 });
        details.push(bulb);
      }
    } else if (def.kind === 'cafe') {
      // Zwei Tische mit Stühlen + Sonnenschirm
      for (const tx of [-1.25, 1.25]) {
        this.addCylinder(group, 0.52, 0.06, tx, 0.78, 0, 0xe8e2d6, { roughness: 0.5 });
        this.addCylinder(group, 0.06, 0.76, tx, 0.39, 0, 0x30343c, { roughness: 0.45 });
        this.addCylinder(group, 0.28, 0.05, tx, 0.025, 0, 0x30343c);
        for (const sx of [-0.82, 0.82]) {
          const cx = tx + sx;
          this.addBox(group, 0.44, 0.07, 0.44, cx, 0.46, 0.05, awning);
          this.addBox(group, 0.44, 0.5, 0.07, cx, 0.72, sx > 0 ? 0.27 : -0.2, awning);
          this.addBox(group, 0.06, 0.45, 0.06, cx, 0.23, 0.05, 0x2a2e35);
        }
        // Tassen auf dem Tisch
        this.addCylinder(group, 0.07, 0.12, tx - 0.18, 0.87, 0.08, 0xf5f1e8);
        this.addCylinder(group, 0.07, 0.12, tx + 0.2, 0.87, -0.1, 0xf5f1e8);
      }
      const pole = this.addCylinder(group, 0.05, 2.5, 0, 1.25, 0, 0x3a3e46);
      details.push(pole);
      const umbrella = new THREE.Mesh(this.cone, this.mat(awning, 0.7));
      umbrella.position.set(0, 2.55, 0);
      umbrella.scale.set(3.4, 0.55, 3.4);
      group.add(umbrella);
      details.push(umbrella);
      const lamp = this.addBox(group, 0.7, 0.08, 0.7, 0, 2.86, 0, 0xffd27a, { emissive: 1.4 });
      details.push(lamp);
    } else {
      // Zeitungsstand: Tisch, Stapel, Schild, Ständer
      this.addBox(group, 1.5, 0.9, 0.9, 0, 0.45, 0, 0x334a5c, { roughness: 0.7 });
      this.addBox(group, 1.7, 0.07, 1.05, 0, 0.94, 0, 0x8d99a6, { roughness: 0.5, metalness: 0.3 });
      for (let i = 0; i < 4; i += 1) {
        this.addBox(group, 0.42, 0.07, 0.32, -0.45 + (i % 2) * 0.55, 1.0 + Math.floor(i / 2) * 0.07, -0.12 + (i % 2) * 0.18, i === 3 ? 0xd9d2c2 : 0xf3efe4);
      }
      this.addBox(group, 0.9, 1.3, 0.08, 0.2, 1.75, -0.35, 0x1f2a36);
      this.addBox(group, 0.76, 0.34, 0.04, 0.2, 2.12, -0.3, 0xf2efe6, { rotX: -0.02 });
      this.addBox(group, 0.06, 1.9, 0.06, 0.2, 0.95, -0.35, 0x2a3038);
      const lamp = this.addBox(group, 0.16, 0.16, 0.16, 0.2, 2.48, -0.35, 0xffe1a0, { emissive: 1.8 });
      details.push(lamp);
      enableBloom(lamp);
    }
    this.root.add(group);
    return { def, group, details };
  }

  // ------------------------------------------------------------ Figuren

  private buildActor(def: StreetActorDef): BuiltActor {
    const root = new THREE.Group();
    root.name = `StreetActor:${def.id}`;
    const pivot = new THREE.Group();
    root.add(pivot);

    const cloth = def.color;
    const pants = 0x242a36;
    const skin = SKIN_COLORS[def.id.length % SKIN_COLORS.length]!;
    // Beine (Drehpunkt an der Hüfte)
    const makeLeg = (side: number): THREE.Group => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.11, 0.88, 0);
      this.addBox(leg, 0.15, 0.86, 0.17, 0, -0.43, 0, pants, { roughness: 0.9 });
      this.addBox(leg, 0.16, 0.1, 0.26, 0, -0.83, 0.04, 0x14161a);
      pivot.add(leg);
      return leg;
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);
    // Torso + Kopf
    this.addBox(pivot, 0.38, 0.58, 0.25, 0, 1.15, 0, cloth, { roughness: 0.82 });
    const head = new THREE.Mesh(this.sphere, this.mat(skin, 0.75));
    head.position.set(0, 1.61, 0);
    head.scale.set(0.27, 0.29, 0.27);
    pivot.add(head);
    this.addBox(pivot, 0.29, 0.1, 0.29, 0, 1.75, -0.01, 0x2a1c14, { roughness: 0.95 });
    // Arme (Drehpunkt an der Schulter)
    const makeArm = (side: number): THREE.Group => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.25, 1.4, 0);
      this.addBox(arm, 0.11, 0.56, 0.13, 0, -0.28, 0, cloth, { roughness: 0.82 });
      this.addBox(arm, 0.1, 0.11, 0.11, 0, -0.58, 0, skin);
      pivot.add(arm);
      return arm;
    };
    const armL = makeArm(-1);
    const armR = makeArm(1);

    let guitar: THREE.Object3D | null = null;
    let paper: THREE.Object3D | null = null;
    let dog: THREE.Group | null = null;
    let dogTail: THREE.Object3D | null = null;
    const dogLegs: THREE.Group[] = [];

    if (def.kind === 'musician') {
      guitar = new THREE.Group();
      this.addBox(guitar, 0.4, 0.46, 0.14, 0, 0, 0, 0xb8843c, { roughness: 0.45 });
      this.addBox(guitar, 0.12, 0.12, 0.15, 0, 0, 0, 0x2a1c14);
      this.addBox(guitar, 0.09, 0.62, 0.08, 0, 0.48, 0, 0x5a3c22);
      this.addBox(guitar, 0.1, 0.14, 0.1, 0, 0.8, 0, 0xd9c9a8);
      guitar.position.set(0.06, 1.12, 0.2);
      guitar.rotation.set(0.12, 0.15, -0.85);
      pivot.add(guitar);
      armR.rotation.x = -0.75;
      armL.rotation.x = -0.55;
      armL.rotation.z = 0.35;
      // Hut als Accessoire
      this.addBox(pivot, 0.38, 0.05, 0.38, 0, 1.78, 0, 0x20242c);
      this.addBox(pivot, 0.24, 0.16, 0.24, 0, 1.86, 0, 0x20242c);
    } else if (def.kind === 'newsSeller') {
      paper = this.addBox(armR, 0.3, 0.42, 0.04, 0.02, -0.72, 0.08, 0xf3efe4);
      armR.rotation.x = -1.15;
      this.addBox(pivot, 0.3, 0.1, 0.3, 0, 1.78, 0, def.color);
      this.addBox(pivot, 0.26, 0.04, 0.18, 0, 1.74, 0.17, def.color);
      // Umhängetasche
      this.addBox(pivot, 0.3, 0.34, 0.14, -0.32, 1.02, 0.02, 0x5a4330, { rotZ: 0.08 });
    } else if (def.kind === 'dogWalker') {
      dog = this.buildDog();
      dog.position.set(0.62, 0, 0.62);
      root.add(dog);
      dogTail = dog.getObjectByName('DogTail') ?? null;
      for (const name of ['DogLegFL', 'DogLegFR', 'DogLegBL', 'DogLegBR']) {
        const leg = dog.getObjectByName(name);
        if (leg) dogLegs.push(leg as THREE.Group);
      }
      // Leine (2 Punkte, lokal zur Figur): Hand → Halsband
      const leashGeo = new THREE.BufferGeometry();
      leashGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0.32, 1.02, 0.16, 0.62, 0.5, 0.78]), 3));
      this.geometries.push(leashGeo);
      const leashMat = new THREE.LineBasicMaterial({ color: 0x8a2f2f });
      const leash = new THREE.Line(leashGeo, leashMat);
      leash.name = 'DogLeash';
      root.add(leash);
      this.materials.push(leashMat);
    } else {
      // Pendler: Rucksack
      this.addBox(pivot, 0.32, 0.4, 0.16, 0, 1.18, -0.22, 0x3b4250, { roughness: 0.85 });
    }

    this.root.add(root);
    return {
      def,
      root,
      pivot,
      armL,
      armR,
      legL,
      legR,
      dog,
      dogLegs,
      dogTail,
      guitar,
      paper,
      x: def.anchor.x,
      z: def.anchor.z,
      heading: def.facing,
      active: false,
      phase: (def.id.length * 0.37 + def.phase * 3) % 6.28,
    };
  }

  private buildDog(): THREE.Group {
    const dog = new THREE.Group();
    dog.name = 'Dog';
    const fur = 0x9c6b3f;
    this.addBox(dog, 0.28, 0.3, 0.62, 0, 0.46, 0, fur, { roughness: 0.9 });
    this.addBox(dog, 0.24, 0.24, 0.26, 0, 0.62, 0.36, fur, { roughness: 0.9 });
    this.addBox(dog, 0.12, 0.14, 0.14, 0, 0.56, 0.52, 0x2a2420); // Schnauze
    this.addBox(dog, 0.07, 0.13, 0.07, -0.1, 0.76, 0.32, 0x6b4526);
    this.addBox(dog, 0.07, 0.13, 0.07, 0.1, 0.76, 0.32, 0x6b4526);
    // Halsband
    this.addBox(dog, 0.29, 0.06, 0.28, 0, 0.52, 0.36, 0x8a2f2f);
    const makeLeg = (name: string, x: number, z: number): void => {
      const leg = new THREE.Group();
      leg.name = name;
      leg.position.set(x, 0.34, z);
      this.addBox(leg, 0.09, 0.34, 0.1, 0, -0.17, 0, fur, { roughness: 0.9 });
      dog.add(leg);
    };
    makeLeg('DogLegFL', -0.09, 0.22);
    makeLeg('DogLegFR', 0.09, 0.22);
    makeLeg('DogLegBL', -0.09, -0.22);
    makeLeg('DogLegBR', 0.09, -0.22);
    const tail = new THREE.Group();
    tail.name = 'DogTail';
    tail.position.set(0, 0.58, -0.3);
    this.addBox(tail, 0.07, 0.07, 0.3, 0, 0.06, -0.14, fur, { rotX: -0.5 });
    dog.add(tail);
    return dog;
  }

  // ------------------------------------------------------------ Qualität / Update

  setPreset(name: GraphicsPresetName): void {
    this.presetName = name;
    this.preset = STREET_LIFE_PRESETS[name] ?? STREET_LIFE_PRESETS.medium;
    const detail = this.preset.detail;
    for (const cluster of this.clusters) {
      for (const obj of cluster.details) obj.visible = detail;
    }
    this.cull(0);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.root.visible = enabled;
  }

  /** Wählt in Spielernähe die sichtbaren Cluster und aktiven Figuren (alle 0,25 s). */
  private cull(_dt: number): void {
    const focus = this.options.getFocus();
    const hours = this.options.getHours();
    const preset = this.preset;

    // Cluster: nächste zuerst, maximal maxClusters im Radius.
    const clusterOrder = this.clusters
      .map((cluster, index) => ({ index, d: Math.hypot(cluster.def.x - focus.x, cluster.def.z - focus.z) }))
      .filter((entry) => entry.d <= preset.clusterDistance)
      .sort((a, b) => a.d - b.d);
    const visibleClusters = new Set(clusterOrder.slice(0, preset.maxClusters).map((entry) => entry.index));
    for (let i = 0; i < this.clusters.length; i += 1) {
      const cluster = this.clusters[i]!;
      const show = this.enabled && visibleClusters.has(i);
      cluster.group.visible = show;
      if (show) cluster.group.position.y = this.options.getGroundHeight(cluster.def.x, cluster.def.z);
    }

    // Figuren: aktive zur Uhrzeit, nächste zuerst, maximal maxActors im Radius.
    const actorOrder = this.actors
      .map((actor, index) => ({
        index,
        d: Math.hypot(actor.def.anchor.x - focus.x, actor.def.anchor.z - focus.z),
      }))
      .filter((entry) => entry.d <= preset.actorDistance && actorActiveAt(this.actors[entry.index]!.def, hours))
      .sort((a, b) => a.d - b.d);
    const activeSet = new Set(actorOrder.slice(0, preset.maxActors).map((entry) => entry.index));
    for (let i = 0; i < this.actors.length; i += 1) {
      this.activeActors[i] = this.enabled && activeSet.has(i);
    }
  }

  update(dt: number, forceCull = false): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1);
    this.elapsed += step;
    this.cullTimer -= step;
    if (this.cullTimer <= 0 || forceCull) {
      this.cullTimer = 0.25;
      this.cull(step);
    }
    if (!this.enabled) return;
    const hours = this.options.getHours();
    const ground = this.options.getGroundHeight;

    for (let i = 0; i < this.actors.length; i += 1) {
      const actor = this.actors[i]!;
      const active = this.activeActors[i] === true;
      if (actor.active !== active) {
        actor.active = active;
        actor.root.visible = active;
      }
      if (!active) continue;

      const def = actor.def;
      const t = this.elapsed + actor.phase;
      if (def.route.length >= 2) {
        const param = routineParam(def, hours);
        const sample = sampleRoute(def.route, param, this.routeSample)!;
        actor.x = sample.x;
        actor.z = sample.z;
        actor.heading = sample.heading;
        actor.root.position.set(actor.x, ground(actor.x, actor.z), actor.z);
        actor.root.rotation.y = actor.heading;
        const walking = Math.abs(Math.sin(param * Math.PI * 2)) > 0.05;
        const swingAmp = walking ? (def.kind === 'commuter' ? 0.62 : 0.5) : 0.05;
        const cycle = t * (def.kind === 'commuter' ? 7.4 : 6.2);
        const swing = Math.sin(cycle) * swingAmp;
        actor.legL.rotation.x = swing;
        actor.legR.rotation.x = -swing;
        actor.armL.rotation.x = -swing * 0.8;
        actor.armR.rotation.x = swing * 0.8;
        actor.pivot.position.y = walking ? Math.abs(Math.sin(cycle)) * 0.035 : 0;
        actor.pivot.rotation.z = walking ? Math.sin(cycle) * 0.03 : Math.sin(t * 1.3) * 0.015;
        if (actor.dog) {
          const dogCycle = cycle * 1.25;
          actor.dog.position.y = Math.abs(Math.sin(dogCycle)) * 0.03;
          for (let d = 0; d < actor.dogLegs.length; d += 1) {
            const leg = actor.dogLegs[d]!;
            leg.rotation.x = Math.sin(dogCycle + (d % 2 === 0 ? 0 : Math.PI)) * (walking ? 0.55 : 0.05);
          }
          if (actor.dogTail) actor.dogTail.rotation.y = Math.sin(t * 9) * 0.6;
        }
      } else {
        // Stehende Figur (Musiker / Zeitungsverkäufer) am festen Platz.
        actor.x = def.anchor.x;
        actor.z = def.anchor.z;
        actor.root.position.set(actor.x, ground(actor.x, actor.z), actor.z);
        actor.root.rotation.y = def.facing;
        actor.legL.rotation.x = 0;
        actor.legR.rotation.x = 0;
        if (def.kind === 'musician') {
          const strum = Math.sin(t * 5.2);
          actor.armR.rotation.x = -0.75 + strum * 0.32;
          actor.armL.rotation.x = -0.55 + Math.sin(t * 2.6) * 0.12;
          actor.pivot.position.y = Math.abs(Math.sin(t * 2.6)) * 0.045;
          actor.pivot.rotation.z = Math.sin(t * 1.3) * 0.06;
          actor.pivot.rotation.y = Math.sin(t * 2.6) * 0.12;
          if (actor.guitar) actor.guitar.rotation.z = -0.85 + strum * 0.06;
        } else {
          // Zeitungsverkäufer ruft/winkt mit der Zeitung.
          actor.armR.rotation.x = -1.15 + Math.sin(t * 2.2) * 0.22;
          actor.armL.rotation.x = Math.sin(t * 1.7) * 0.12;
          actor.pivot.position.y = Math.abs(Math.sin(t * 1.5)) * 0.02;
          actor.pivot.rotation.y = Math.sin(t * 0.9) * 0.16;
          if (actor.paper) actor.paper.rotation.z = Math.sin(t * 3.1) * 0.12;
        }
      }
    }
  }

  getDebugState(): StreetLifeDebugState {
    const hours = this.options.getHours();
    const activeActors = this.actors.filter((_a, index) => this.activeActors[index] === true);
    return {
      preset: this.presetName,
      enabled: this.enabled,
      hours,
      clustersVisible: this.clusters.filter((c) => c.group.visible).map((c) => c.def.id),
      actors: this.actors.map((actor, index) => ({
        id: actor.def.id,
        kind: actor.def.kind,
        label: actor.def.label,
        active: this.activeActors[index] === true,
        x: Math.round(actor.x * 10) / 10,
        z: Math.round(actor.z * 10) / 10,
      })),
      totals: { clusters: this.clusters.filter((c) => c.group.visible).length, actors: activeActors.length, definitions: this.actors.length },
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.root.clear();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.materialCache.clear();
  }
}
