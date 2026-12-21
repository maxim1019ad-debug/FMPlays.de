import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import {
  CAT_DEFS,
  DOG_DEFS,
  GULL_DEFS,
  PIGEON_DEFS,
  PIGEON_FLOCKS,
  RAT_DEFS,
  SEDATE_SECONDS,
  animalLimit,
  animalPresetFor,
  buildThreatCars,
  createBirdState,
  createDogState,
  createFlockState,
  createSmallAnimalState,
  isSedatingWeapon,
  raySedationIndex,
  stepDog,
  stepFlock,
  stepFlockMember,
  stepGroundBird,
  stepSmallAnimal,
  type AnimalPreset,
  type AnimalSpecies,
  type AnimalThreats,
  type BirdDef,
  type DogDef,
  type DogState,
  type FlockDef,
  type FlockState,
  type GroundBirdState,
  type PanicWave,
  type SedateTarget,
  type SmallAnimalDef,
  type SmallAnimalState,
} from './animalPlan';

export interface AnimalSystemOptions {
  scene: THREE.Scene;
  getGroundHeight: (x: number, z: number) => number;
  getFocus: () => { x: number; z: number };
  getPreset: () => string;
  getPlayer: () => { x: number; z: number; onFoot: boolean };
  getCars: () => readonly { x: number; z: number; speed: number; active: boolean; state: string }[];
  getPlayerCar: () => { x: number; z: number; speed: number } | null;
  bus?: EventBus<WebGtaEvents> | null;
}

export interface AnimalDebugState {
  preset: string;
  enabled: boolean;
  detail: boolean;
  totals: { pigeons: number; gulls: number; dogs: number; cats: number; rats: number; flocks: number };
  active: { pigeons: number; gulls: number; dogs: number; cats: number; rats: number };
  visibleInstances: number;
  drawCalls: number;
  flying: number;
  scared: number;
  fleeingFlocks: number;
  sedated: number;
  sedatedList: Array<{ id: string; kind: AnimalSpecies }>;
  panicWaves: number;
  near: Array<{ id: string; kind: AnimalSpecies; x: number; z: number; mode: string }>;
}

interface PigeonRuntime {
  def: BirdDef;
  flockIndex: number;
  state: GroundBirdState;
  active: boolean;
}
interface GullRuntime {
  def: BirdDef;
  state: GroundBirdState;
  active: boolean;
}
interface DogRuntime {
  def: DogDef;
  state: DogState;
  active: boolean;
}
interface CatRuntime {
  def: SmallAnimalDef;
  state: SmallAnimalState;
  active: boolean;
}
interface RatRuntime {
  def: SmallAnimalDef;
  state: SmallAnimalState;
  active: boolean;
}
interface FlockRuntime {
  def: FlockDef;
  state: FlockState;
}
interface PanicRuntime extends PanicWave {
  life: number;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _vOne = new THREE.Vector3(1, 1, 1);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _qId = new THREE.Quaternion();
const _e = new THREE.Euler();
const _e2 = new THREE.Euler();
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _m3 = new THREE.Matrix4();
const _m4 = new THREE.Matrix4();
const _color = new THREE.Color();

/**
 * Tiere in der Stadt (ab v10.7): Tauben, Möwen, Taubenschwärme, Hunde mit Besitzer,
 * Katzen und Ratten. Alle Tiere laufen über wenige InstancedMesh (ein Draw Call je
 * Körperteil und Art), feste Pools und Sichtweiten-/Anzahlgrenzen je Grafikstufe.
 * Tiere sind nicht tötbar, nur betäubbar (kein Blut, kein Entfernen).
 */
export class AnimalSystem {
  readonly root = new THREE.Group();
  private readonly options: AnimalSystemOptions;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly detailParts: THREE.InstancedMesh[] = [];
  private readonly allParts: THREE.InstancedMesh[] = [];
  private readonly unsubs: Array<() => void> = [];

  private readonly flocks: FlockRuntime[] = [];
  private readonly pigeons: PigeonRuntime[] = [];
  private readonly gulls: GullRuntime[] = [];
  private readonly dogs: DogRuntime[] = [];
  private readonly cats: CatRuntime[] = [];
  private readonly rats: RatRuntime[] = [];
  private readonly panics: PanicRuntime[] = [];

  // Tauben
  private readonly pigeonBody: THREE.InstancedMesh;
  private readonly pigeonHead: THREE.InstancedMesh;
  private readonly pigeonWingL: THREE.InstancedMesh;
  private readonly pigeonWingR: THREE.InstancedMesh;
  private readonly pigeonLegs: THREE.InstancedMesh;
  // Möwen
  private readonly gullBody: THREE.InstancedMesh;
  private readonly gullHead: THREE.InstancedMesh;
  private readonly gullWingL: THREE.InstancedMesh;
  private readonly gullWingR: THREE.InstancedMesh;
  private readonly gullLegs: THREE.InstancedMesh;
  // Hunde
  private readonly dogBody: THREE.InstancedMesh;
  private readonly dogHead: THREE.InstancedMesh;
  private readonly dogTail: THREE.InstancedMesh;
  private readonly dogLegFL: THREE.InstancedMesh;
  private readonly dogLegFR: THREE.InstancedMesh;
  private readonly dogLegBL: THREE.InstancedMesh;
  private readonly dogLegBR: THREE.InstancedMesh;
  // Besitzer
  private readonly ownerTorso: THREE.InstancedMesh;
  private readonly ownerHead: THREE.InstancedMesh;
  private readonly ownerLegL: THREE.InstancedMesh;
  private readonly ownerLegR: THREE.InstancedMesh;
  // Leinen (eine LineSegments für alle Hunde)
  private readonly leash: THREE.LineSegments;
  private readonly leashPositions: Float32Array;
  // Katzen
  private readonly catBody: THREE.InstancedMesh;
  private readonly catHead: THREE.InstancedMesh;
  private readonly catTail: THREE.InstancedMesh;
  // Ratten
  private readonly ratBody: THREE.InstancedMesh;
  private readonly ratHead: THREE.InstancedMesh;

  private presetName = 'medium';
  private preset: AnimalPreset = animalPresetFor('medium');
  private enabled = true;
  private disposed = false;
  private elapsed = 0;
  private cullTimer = 0;
  private presetDirty = true;

  constructor(options: AnimalSystemOptions) {
    this.options = options;
    this.root.name = 'AnimalSystem';
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.geometries.push(box);

    const mat = (color: number, roughness = 0.88): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
      this.materials.push(m);
      return m;
    };

    this.pigeonBody = this.makePart('pigeonBody', box, mat(0x8a94a0), PIGEON_DEFS.length, false, false, true);
    this.pigeonHead = this.makePart('pigeonHead', box, mat(0x5c6672), PIGEON_DEFS.length, false, false, false);
    this.pigeonWingL = this.makePart('pigeonWingL', box, mat(0x76808c), PIGEON_DEFS.length, false, false, false);
    this.pigeonWingR = this.makePart('pigeonWingR', box, mat(0x76808c), PIGEON_DEFS.length, false, false, false);
    this.pigeonLegs = this.makePart('pigeonLegs', box, mat(0xc8643c), PIGEON_DEFS.length, true, false, false);

    this.gullBody = this.makePart('gullBody', box, mat(0xf2f3f0), GULL_DEFS.length, false, false, false);
    this.gullHead = this.makePart('gullHead', box, mat(0xe6eaea), GULL_DEFS.length, false, false, false);
    this.gullWingL = this.makePart('gullWingL', box, mat(0xb4bec8), GULL_DEFS.length, false, false, false);
    this.gullWingR = this.makePart('gullWingR', box, mat(0xb4bec8), GULL_DEFS.length, false, false, false);
    this.gullLegs = this.makePart('gullLegs', box, mat(0xe0a23c), GULL_DEFS.length, true, false, false);

    this.dogBody = this.makePart('dogBody', box, mat(0x9c6b3f), DOG_DEFS.length, false, true, false);
    this.dogHead = this.makePart('dogHead', box, mat(0x8a5c34), DOG_DEFS.length, false, false, false);
    this.dogTail = this.makePart('dogTail', box, mat(0x8a5c34), DOG_DEFS.length, false, false, false);
    this.dogLegFL = this.makePart('dogLegFL', box, mat(0x855732), DOG_DEFS.length, true, false, false);
    this.dogLegFR = this.makePart('dogLegFR', box, mat(0x855732), DOG_DEFS.length, true, false, false);
    this.dogLegBL = this.makePart('dogLegBL', box, mat(0x855732), DOG_DEFS.length, true, false, false);
    this.dogLegBR = this.makePart('dogLegBR', box, mat(0x855732), DOG_DEFS.length, true, false, false);

    this.ownerTorso = this.makePart('ownerTorso', box, mat(0x4b8c5a, 0.8), DOG_DEFS.length, false, true, false);
    this.ownerHead = this.makePart('ownerHead', box, mat(0xe0b48f, 0.75), DOG_DEFS.length, false, false, false);
    this.ownerLegL = this.makePart('ownerLegL', box, mat(0x2a2f3a, 0.9), DOG_DEFS.length, false, false, false);
    this.ownerLegR = this.makePart('ownerLegR', box, mat(0x2a2f3a, 0.9), DOG_DEFS.length, false, false, false);

    this.leashPositions = new Float32Array(DOG_DEFS.length * 6);
    const leashGeometry = new THREE.BufferGeometry();
    leashGeometry.setAttribute('position', new THREE.BufferAttribute(this.leashPositions, 3));
    leashGeometry.setDrawRange(0, 0);
    this.geometries.push(leashGeometry);
    const leashMaterial = new THREE.LineBasicMaterial({ color: 0x2a2420 });
    this.materials.push(leashMaterial);
    this.leash = new THREE.LineSegments(leashGeometry, leashMaterial);
    this.leash.name = 'DogLeashes';
    this.leash.frustumCulled = false;
    this.root.add(this.leash);

    this.catBody = this.makePart('catBody', box, mat(0x6a6258), CAT_DEFS.length, false, false, false);
    this.catHead = this.makePart('catHead', box, mat(0x5e564e), CAT_DEFS.length, false, false, false);
    this.catTail = this.makePart('catTail', box, mat(0x5e564e), CAT_DEFS.length, false, false, false);

    this.ratBody = this.makePart('ratBody', box, mat(0x4a4642), RAT_DEFS.length, false, false, false);
    this.ratHead = this.makePart('ratHead', box, mat(0x3e3a36), RAT_DEFS.length, false, false, false);

    // Schwarz: Laufzeitdaten aufbauen.
    for (const flock of PIGEON_FLOCKS) this.flocks.push({ def: flock, state: createFlockState(flock) });
    for (const def of PIGEON_DEFS) {
      const flockIndex = def.flockId ? PIGEON_FLOCKS.findIndex((f) => f.id === def.flockId) : -1;
      this.pigeons.push({ def, flockIndex, state: createBirdState(def), active: false });
    }
    for (const def of GULL_DEFS) this.gulls.push({ def, state: createBirdState(def), active: false });
    for (const def of DOG_DEFS) this.dogs.push({ def, state: createDogState(def), active: false });
    for (const def of CAT_DEFS) this.cats.push({ def, state: createSmallAnimalState(def), active: false });
    for (const def of RAT_DEFS) this.rats.push({ def, state: createSmallAnimalState(def), active: false });

    if (options.bus) {
      this.unsubs.push(
        options.bus.on('onWeaponFire', (event) => {
          const silenced = event.silenced === true;
          this.addPanic(event.origin.x, event.origin.z, silenced ? 14 : 40, silenced ? 0.4 : 1);
          if (isSedatingWeapon(event.weaponId)) this.trySedate(event.origin, event.direction);
        }),
      );
      this.unsubs.push(
        options.bus.on('onVehicleExplode', ({ position }) => {
          this.addPanic(position.x, position.z, 34, 1);
        }),
      );
    }

    options.scene.add(this.root);
    this.setPreset(options.getPreset());
  }

  private makePart(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    detail: boolean,
    colored: boolean,
    dynamicColor: boolean,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, capacity));
    mesh.name = `Animals:${name}`;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colored) {
      mesh.setColorAt(0, _color.setRGB(1, 1, 1));
      if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      if (!dynamicColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (detail) this.detailParts.push(mesh);
    this.allParts.push(mesh);
    this.root.add(mesh);
    return mesh;
  }

  /* ------------------------------------------------------------------ Steuerung */

  setPreset(name: string): void {
    this.presetName = name;
    this.preset = animalPresetFor(name);
    for (const part of this.detailParts) part.visible = this.preset.detail;
    this.presetDirty = true;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.root.visible = enabled;
    if (!enabled) {
      for (const part of this.allParts) part.count = 0;
      this.leash.geometry.setDrawRange(0, 0);
    }
  }

  /** Panikwelle (Schuss, Explosion): Tiere im Umkreis fliehen. */
  addPanic(x: number, z: number, radius: number, strength = 1): void {
    if (this.disposed) return;
    this.panics.push({ x, z, radius, strength, life: 0.6 });
    if (this.panics.length > 12) this.panics.shift();
  }

  private trySedate(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
  ): void {
    const targets: SedateTarget[] = [];
    const map: Array<{ kind: AnimalSpecies; index: number }> = [];
    const ground = this.options.getGroundHeight;
    const push = (kind: AnimalSpecies, index: number, x: number, z: number, yOff: number, radius: number, active: boolean, sedated: boolean): void => {
      targets.push({ x, y: ground(x, z) + yOff, z, radius, active, sedated });
      map.push({ kind, index });
    };
    for (let i = 0; i < this.pigeons.length; i += 1) {
      const p = this.pigeons[i]!;
      const s = p.state;
      const radius = p.flockIndex >= 0 ? 0.3 : 0.38;
      push('pigeon', i, s.x, s.z, 0.22 + s.y, radius, p.active, s.sedatedTimer > 0);
    }
    for (let i = 0; i < this.gulls.length; i += 1) {
      const g = this.gulls[i]!;
      const s = g.state;
      push('gull', i, s.x, s.z, 0.35 + s.y, 0.45, g.active, s.sedatedTimer > 0);
    }
    for (let i = 0; i < this.dogs.length; i += 1) {
      const d = this.dogs[i]!;
      push('dog', i, d.state.dogX, d.state.dogZ, 0.5, 0.55, d.active, d.state.sedatedTimer > 0);
    }
    for (let i = 0; i < this.cats.length; i += 1) {
      const c = this.cats[i]!;
      push('cat', i, c.state.x, c.state.z, 0.32, 0.38, c.active, c.state.sedatedTimer > 0);
    }
    for (let i = 0; i < this.rats.length; i += 1) {
      const r = this.rats[i]!;
      push('rat', i, r.state.x, r.state.z, 0.1, 0.25, r.active, r.state.sedatedTimer > 0);
    }
    const hit = raySedationIndex(origin, direction, targets);
    if (hit < 0) return;
    const entry = map[hit]!;
    // Tiere werden nur betäubt (Zustand mit Timer), nie entfernt oder verletzt.
    switch (entry.kind) {
      case 'pigeon':
        this.pigeons[entry.index]!.state = { ...this.pigeons[entry.index]!.state, sedatedTimer: SEDATE_SECONDS };
        break;
      case 'gull':
        this.gulls[entry.index]!.state = { ...this.gulls[entry.index]!.state, sedatedTimer: SEDATE_SECONDS };
        break;
      case 'dog':
        this.dogs[entry.index]!.state = { ...this.dogs[entry.index]!.state, sedatedTimer: SEDATE_SECONDS };
        break;
      case 'cat':
        this.cats[entry.index]!.state = { ...this.cats[entry.index]!.state, sedatedTimer: SEDATE_SECONDS };
        break;
      default:
        this.rats[entry.index]!.state = { ...this.rats[entry.index]!.state, sedatedTimer: SEDATE_SECONDS };
        break;
    }
  }

  /* ------------------------------------------------------------------ Sichtbarkeit / Anzahl je Stufe */

  private recomputeActive(focus: { x: number; z: number }): void {
    const limit = this.preset;
    const maxD = limit.viewDistance * limit.viewDistance;
    const pick = <T extends { active: boolean }>(
      items: readonly T[],
      pos: (item: T) => { x: number; z: number },
      max: number,
    ): void => {
      const order: Array<{ i: number; d: number }> = [];
      for (let i = 0; i < items.length; i += 1) {
        const p = pos(items[i]!);
        const d = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2;
        items[i]!.active = false;
        if (d <= maxD) order.push({ i, d });
      }
      order.sort((a, b) => a.d - b.d);
      const n = Math.min(max, order.length);
      for (let k = 0; k < n; k += 1) items[order[k]!.i]!.active = true;
      void maxD;
    };
    pick(this.pigeons, (p) => p.state, animalLimit(limit, 'pigeon'));
    pick(this.gulls, (g) => g.state, animalLimit(limit, 'gull'));
    pick(this.dogs, (d) => ({ x: d.state.ownerX, z: d.state.ownerZ }), animalLimit(limit, 'dog'));
    pick(this.cats, (c) => c.state, animalLimit(limit, 'cat'));
    pick(this.rats, (r) => r.state, animalLimit(limit, 'rat'));
  }

  /* ------------------------------------------------------------------ Update */

  update(dt: number): void {
    if (this.disposed) return;
    if (!this.enabled) return;
    const step = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    this.elapsed += step;
    const focus = this.options.getFocus();

    this.cullTimer -= step;
    if (this.cullTimer <= 0 || this.presetDirty) {
      this.cullTimer = 0.4;
      this.presetDirty = false;
      this.recomputeActive(focus);
    }

    // Panikwellen abbauen.
    for (let i = this.panics.length - 1; i >= 0; i -= 1) {
      const p = this.panics[i]!;
      p.life -= step;
      if (p.life <= 0) this.panics.splice(i, 1);
    }

    const player = this.options.getPlayer();
    const cars = buildThreatCars(this.options.getCars(), this.options.getPlayerCar());
    const threats: AnimalThreats = {
      playerX: player.x,
      playerZ: player.z,
      playerOnFoot: player.onFoot,
      cars,
      panic: this.panics,
    };

    // Schwärme zuerst (Mitglieder folgen dem Schwarmzentrum).
    for (const flock of this.flocks) {
      flock.state = stepFlock(flock.state, flock.def, step, threats);
    }
    for (const p of this.pigeons) {
      if (p.flockIndex >= 0) {
        const flock = this.flocks[p.flockIndex]!;
        p.state = stepFlockMember(p.state, p.def, flock.state, step);
      } else {
        p.state = stepGroundBird(p.state, p.def, step, threats);
      }
    }
    for (const g of this.gulls) g.state = stepGroundBird(g.state, g.def, step, threats);
    for (const d of this.dogs) d.state = stepDog(d.state, d.def, step, threats);
    for (const c of this.cats) c.state = stepSmallAnimal(c.state, c.def, step, threats);
    for (const r of this.rats) r.state = stepSmallAnimal(r.state, r.def, step, threats);

    this.writePigeons();
    this.writeGulls();
    this.writeDogs();
    this.writeOwnersAndLeashes();
    this.writeCats();
    this.writeRats();
  }

  /** Ein Körperteil relativ zum Tier schreiben: Wurzel * (T(pivot) * R) * (T(child) * S). */
  private writePart(
    part: THREE.InstancedMesh,
    slot: number,
    rx0: number,
    ry0: number,
    rz0: number,
    yaw: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
  ): void {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _m1.compose(_v.set(cx, cy, cz), _qId, _v2.set(sx, sy, sz));
    _m2.compose(_v.set(px, py, pz), _q, _vOne);
    _m3.multiplyMatrices(_m2, _m1);
    _e2.set(0, yaw, 0);
    _q2.setFromEuler(_e2);
    _m4.compose(_v.set(rx0, ry0, rz0), _q2, _vOne);
    _m3.premultiply(_m4);
    part.setMatrixAt(slot, _m3);
  }

  private finishParts(counts: Array<[THREE.InstancedMesh, number]>): void {
    for (let i = 0; i < counts.length; i += 1) {
      const [part, n] = counts[i]!;
      part.count = n;
      part.instanceMatrix.needsUpdate = true;
    }
  }

  private writePigeons(): void {
    let n = 0;
    const detail = this.preset.detail;
    for (let i = 0; i < this.pigeons.length; i += 1) {
      const p = this.pigeons[i]!;
      if (!p.active) continue;
      const s = p.state;
      const ground = this.options.getGroundHeight(s.x, s.z);
      const yaw = s.heading;
      const flying = s.mode === 'fly';
      const peck = s.mode === 'ground' && s.sedatedTimer <= 0 ? Math.max(0, Math.sin(this.elapsed * 7 + p.def.phase * 3)) : 0;
      const pitch = peck * 0.32;
      const sedated = s.sedatedTimer > 0;
      const rootY = ground + s.y - (sedated ? 0.07 : 0) - peck * 0.02;
      const flapBase = flying ? 0.15 : 1.25;
      const flap = flying ? Math.sin(this.elapsed * 21 + p.def.phase) * 0.95 : Math.sin(this.elapsed * 3 + p.def.phase) * 0.04;
      this.writePart(this.pigeonBody, n, s.x, rootY, s.z, yaw, 0, 0, 0, pitch, 0, 0, 0, 0.17, 0, 0.22, 0.17, 0.38);
      this.writePart(this.pigeonHead, n, s.x, rootY, s.z, yaw, 0, 0, 0, pitch, 0, 0, 0, 0.27, 0.2, 0.13, 0.13, 0.14);
      this.writePart(this.pigeonWingL, n, s.x, rootY, s.z, yaw, -0.07, 0.22, 0.02, pitch, 0, flapBase + flap, -0.17, 0, 0, 0.34, 0.035, 0.24);
      this.writePart(this.pigeonWingR, n, s.x, rootY, s.z, yaw, 0.07, 0.22, 0.02, pitch, 0, -(flapBase + flap), 0.17, 0, 0, 0.34, 0.035, 0.24);
      if (detail) {
        const legLift = flying ? 0.1 : 0;
        this.writePart(this.pigeonLegs, n, s.x, rootY, s.z, yaw, 0, 0, 0, 0, 0, 0, 0, 0.06 + legLift, 0.01, 0.11, 0.1, 0.1);
      }
      n += 1;
    }
    this.finishParts([
      [this.pigeonBody, n],
      [this.pigeonHead, n],
      [this.pigeonWingL, n],
      [this.pigeonWingR, n],
      [this.pigeonLegs, n],
    ]);
  }

  private writeGulls(): void {
    let n = 0;
    const detail = this.preset.detail;
    for (let i = 0; i < this.gulls.length; i += 1) {
      const g = this.gulls[i]!;
      if (!g.active) continue;
      const s = g.state;
      const ground = this.options.getGroundHeight(s.x, s.z);
      const yaw = s.heading;
      const flying = s.mode === 'fly';
      const sedated = s.sedatedTimer > 0;
      const peck = s.mode === 'ground' && !sedated ? Math.max(0, Math.sin(this.elapsed * 5.5 + g.def.phase * 2)) : 0;
      const pitch = peck * 0.3;
      const rootY = ground + s.y - (sedated ? 0.12 : 0) - peck * 0.03;
      const flapBase = flying ? 0.12 : 1.2;
      const flap = flying ? Math.sin(this.elapsed * 15 + g.def.phase) * 1.0 : Math.sin(this.elapsed * 2.2 + g.def.phase) * 0.04;
      this.writePart(this.gullBody, n, s.x, rootY, s.z, yaw, 0, 0, 0, pitch, 0, 0, 0, 0.28, 0, 0.27, 0.2, 0.56);
      this.writePart(this.gullHead, n, s.x, rootY, s.z, yaw, 0, 0, 0, pitch, 0, 0, 0, 0.42, 0.3, 0.15, 0.15, 0.17);
      this.writePart(this.gullWingL, n, s.x, rootY, s.z, yaw, -0.09, 0.35, 0.02, pitch, 0, flapBase + flap, -0.26, 0, 0, 0.52, 0.04, 0.32);
      this.writePart(this.gullWingR, n, s.x, rootY, s.z, yaw, 0.09, 0.35, 0.02, pitch, 0, -(flapBase + flap), 0.26, 0, 0, 0.52, 0.04, 0.32);
      if (detail) {
        const legLift = flying ? 0.14 : 0;
        this.writePart(this.gullLegs, n, s.x, rootY, s.z, yaw, 0, 0, 0, 0, 0, 0, 0, 0.1 + legLift, 0.02, 0.13, 0.14, 0.12);
      }
      n += 1;
    }
    this.finishParts([
      [this.gullBody, n],
      [this.gullHead, n],
      [this.gullWingL, n],
      [this.gullWingR, n],
      [this.gullLegs, n],
    ]);
  }

  private writeDogs(): void {
    let n = 0;
    for (let i = 0; i < this.dogs.length; i += 1) {
      const d = this.dogs[i]!;
      if (!d.active) continue;
      const s = d.state;
      const ground = this.options.getGroundHeight(s.dogX, s.dogZ);
      const sedated = s.sedatedTimer > 0;
      const yaw = s.dogHeading;
      const cycle = s.phase * 9 + i;
      const swing = sedated ? 0 : Math.sin(cycle) * 0.55;
      const rootY = ground - (sedated ? 0.27 : 0) + (s.scaredTimer > 0 && !sedated ? Math.abs(Math.sin(s.phase * 11)) * 0.04 : 0);
      const wag = sedated ? 0 : Math.sin(this.elapsed * 8 + i) * 0.55;
      this.dogBody.setColorAt(n, _color.setHex(d.def.dogColor));
      this.writePart(this.dogBody, n, s.dogX, rootY, s.dogZ, yaw, 0, 0, 0, 0, 0, 0, 0, 0.46, 0, 0.28, 0.3, 0.66);
      this.writePart(this.dogHead, n, s.dogX, rootY, s.dogZ, yaw, 0, 0.5, 0.22, s.scaredTimer > 0 ? -0.12 : 0.05, 0, 0, 0, 0.13, 0.14, 0.24, 0.24, 0.26);
      this.writePart(this.dogTail, n, s.dogX, rootY, s.dogZ, yaw, 0, 0.6, -0.3, -0.55, wag, 0, 0, 0.02, -0.15, 0.07, 0.07, 0.3);
      if (this.preset.detail) {
        const legY = sedated ? -0.02 : -0.17;
        const legH = sedated ? 0.04 : 0.34;
        this.writePart(this.dogLegFL, n, s.dogX, rootY, s.dogZ, yaw, -0.1, 0.34, 0.22, swing, 0, 0, 0, legY, 0, 0.09, legH, 0.1);
        this.writePart(this.dogLegFR, n, s.dogX, rootY, s.dogZ, yaw, 0.1, 0.34, 0.22, -swing, 0, 0, 0, legY, 0, 0.09, legH, 0.1);
        this.writePart(this.dogLegBL, n, s.dogX, rootY, s.dogZ, yaw, -0.1, 0.34, -0.22, -swing, 0, 0, 0, legY, 0, 0.09, legH, 0.1);
        this.writePart(this.dogLegBR, n, s.dogX, rootY, s.dogZ, yaw, 0.1, 0.34, -0.22, swing, 0, 0, 0, legY, 0, 0.09, legH, 0.1);
      }
      n += 1;
    }
    if (this.dogBody.instanceColor) this.dogBody.instanceColor.needsUpdate = true;
    this.finishParts([
      [this.dogBody, n],
      [this.dogHead, n],
      [this.dogTail, n],
      [this.dogLegFL, n],
      [this.dogLegFR, n],
      [this.dogLegBL, n],
      [this.dogLegBR, n],
    ]);
  }

  private writeOwnersAndLeashes(): void {
    let n = 0;
    const pos = this.leashPositions;
    for (let i = 0; i < this.dogs.length; i += 1) {
      const d = this.dogs[i]!;
      if (!d.active) continue;
      const s = d.state;
      const ground = this.options.getGroundHeight(s.ownerX, s.ownerZ);
      const waiting = s.sedatedTimer > 0;
      const yaw = s.ownerHeading;
      const swing = waiting ? 0 : Math.sin(s.phase * 7.5 + i * 1.7) * 0.5;
      this.ownerTorso.setColorAt(n, _color.setHex(d.def.ownerColor));
      this.writePart(this.ownerTorso, n, s.ownerX, ground, s.ownerZ, yaw, 0, 0, 0, 0, 0, 0, 0, 1.15, 0, 0.38, 0.58, 0.25);
      this.writePart(this.ownerHead, n, s.ownerX, ground, s.ownerZ, yaw, 0, 0, 0, 0, 0, 0, 0, 1.61, 0, 0.27, 0.29, 0.27);
      this.writePart(this.ownerLegL, n, s.ownerX, ground, s.ownerZ, yaw, -0.11, 0.88, 0, swing, 0, 0, 0, -0.43, 0, 0.15, 0.86, 0.17);
      this.writePart(this.ownerLegR, n, s.ownerX, ground, s.ownerZ, yaw, 0.11, 0.88, 0, -swing, 0, 0, 0, -0.43, 0, 0.15, 0.86, 0.17);

      // Leine: Hand des Besitzers → Halsband des Hundes.
      const sinO = Math.sin(yaw);
      const cosO = Math.cos(yaw);
      const handX = s.ownerX + sinO * 0.12 + cosO * 0.28;
      const handZ = s.ownerZ + cosO * 0.12 - sinO * 0.28;
      const handY = ground + 1.0;
      const sinD = Math.sin(s.dogHeading);
      const cosD = Math.cos(s.dogHeading);
      const collarX = s.dogX + sinD * 0.3;
      const collarZ = s.dogZ + cosD * 0.3;
      const dogGround = this.options.getGroundHeight(s.dogX, s.dogZ);
      const collarY = dogGround + (waiting ? 0.28 : 0.55);
      const base = n * 6;
      pos[base] = handX;
      pos[base + 1] = handY;
      pos[base + 2] = handZ;
      pos[base + 3] = collarX;
      pos[base + 4] = collarY;
      pos[base + 5] = collarZ;
      n += 1;
    }
    if (this.ownerTorso.instanceColor) this.ownerTorso.instanceColor.needsUpdate = true;
    this.finishParts([
      [this.ownerTorso, n],
      [this.ownerHead, n],
      [this.ownerLegL, n],
      [this.ownerLegR, n],
    ]);
    this.leash.geometry.setDrawRange(0, n * 2);
    const attr = this.leash.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private writeCats(): void {
    let n = 0;
    for (let i = 0; i < this.cats.length; i += 1) {
      const c = this.cats[i]!;
      if (!c.active) continue;
      const s = c.state;
      const ground = this.options.getGroundHeight(s.x, s.z);
      const sedated = s.sedatedTimer > 0;
      const bob = sedated ? 0 : Math.abs(Math.sin(s.phase * 9 + i)) * 0.025;
      const rootY = ground - (sedated ? 0.19 : 0) + bob;
      const yaw = s.heading;
      const tailWag = sedated ? 0 : Math.sin(this.elapsed * 4 + i) * 0.5;
      this.writePart(this.catBody, n, s.x, rootY, s.z, yaw, 0, 0, 0, 0, 0, 0, 0, 0.34, 0, 0.24, 0.24, 0.58);
      this.writePart(this.catHead, n, s.x, rootY, s.z, yaw, 0, 0.42, 0.26, sedated ? 0.2 : 0, 0, 0, 0, 0.05, 0.08, 0.2, 0.2, 0.2);
      this.writePart(this.catTail, n, s.x, rootY, s.z, yaw, 0, 0.46, -0.28, sedated ? 0.2 : -0.7, tailWag, 0, 0, 0, -0.17, 0.06, 0.06, 0.34);
      n += 1;
    }
    this.finishParts([
      [this.catBody, n],
      [this.catHead, n],
      [this.catTail, n],
    ]);
  }

  private writeRats(): void {
    let n = 0;
    for (let i = 0; i < this.rats.length; i += 1) {
      const r = this.rats[i]!;
      if (!r.active) continue;
      const s = r.state;
      const ground = this.options.getGroundHeight(s.x, s.z);
      const sedated = s.sedatedTimer > 0;
      const scurrying = s.mode === 'flee' && !sedated;
      const rootY = ground - (sedated ? 0.05 : 0) + (scurrying ? Math.abs(Math.sin(s.phase * 22)) * 0.03 : 0);
      const yaw = s.heading;
      this.writePart(this.ratBody, n, s.x, rootY, s.z, yaw, 0, 0, 0, 0, 0, 0, 0, 0.09, 0, 0.1, 0.09, 0.27);
      this.writePart(this.ratHead, n, s.x, rootY, s.z, yaw, 0, 0, 0, 0, 0, 0, 0, 0.11, 0.15, 0.08, 0.08, 0.1);
      n += 1;
    }
    this.finishParts([
      [this.ratBody, n],
      [this.ratHead, n],
    ]);
  }

  /* ------------------------------------------------------------------ Debug / Dispose */

  getDebugState(): AnimalDebugState {
    let flying = 0;
    let scared = 0;
    let visibleInstances = 0;
    const sedatedList: Array<{ id: string; kind: AnimalSpecies }> = [];
    const near: Array<{ id: string; kind: AnimalSpecies; x: number; z: number; mode: string }> = [];
    const focus = this.options.getFocus();
    let pActive = 0;
    let gActive = 0;
    let dActive = 0;
    let cActive = 0;
    let rActive = 0;
    for (const p of this.pigeons) {
      if (p.active) pActive += 1;
      if (p.state.mode === 'fly') flying += 1;
      if (p.state.scared) scared += 1;
      if (p.state.sedatedTimer > 0) sedatedList.push({ id: p.def.id, kind: 'pigeon' });
      const dist = Math.hypot(p.state.x - focus.x, p.state.z - focus.z);
      if (dist < 30) near.push({ id: p.def.id, kind: 'pigeon', x: Math.round(p.state.x * 10) / 10, z: Math.round(p.state.z * 10) / 10, mode: p.state.mode });
    }
    for (const g of this.gulls) {
      if (g.active) gActive += 1;
      if (g.state.mode === 'fly') flying += 1;
      if (g.state.scared) scared += 1;
      if (g.state.sedatedTimer > 0) sedatedList.push({ id: g.def.id, kind: 'gull' });
      const dist = Math.hypot(g.state.x - focus.x, g.state.z - focus.z);
      if (dist < 30) near.push({ id: g.def.id, kind: 'gull', x: Math.round(g.state.x * 10) / 10, z: Math.round(g.state.z * 10) / 10, mode: g.state.mode });
    }
    for (const d of this.dogs) {
      if (d.active) dActive += 1;
      if (d.state.scaredTimer > 0) scared += 1;
      if (d.state.sedatedTimer > 0) sedatedList.push({ id: d.def.id, kind: 'dog' });
      const dist = Math.hypot(d.state.ownerX - focus.x, d.state.ownerZ - focus.z);
      if (dist < 30) near.push({ id: d.def.id, kind: 'dog', x: Math.round(d.state.ownerX * 10) / 10, z: Math.round(d.state.ownerZ * 10) / 10, mode: d.state.sedatedTimer > 0 ? 'sedated' : 'walk' });
    }
    for (const c of this.cats) {
      if (c.active) cActive += 1;
      if (c.state.scared) scared += 1;
      if (c.state.sedatedTimer > 0) sedatedList.push({ id: c.def.id, kind: 'cat' });
      const dist = Math.hypot(c.state.x - focus.x, c.state.z - focus.z);
      if (dist < 30) near.push({ id: c.def.id, kind: 'cat', x: Math.round(c.state.x * 10) / 10, z: Math.round(c.state.z * 10) / 10, mode: c.state.mode });
    }
    for (const r of this.rats) {
      if (r.active) rActive += 1;
      if (r.state.scared) scared += 1;
      if (r.state.sedatedTimer > 0) sedatedList.push({ id: r.def.id, kind: 'rat' });
      const dist = Math.hypot(r.state.x - focus.x, r.state.z - focus.z);
      if (dist < 30) near.push({ id: r.def.id, kind: 'rat', x: Math.round(r.state.x * 10) / 10, z: Math.round(r.state.z * 10) / 10, mode: r.state.mode });
    }
    let drawCalls = 0;
    for (const part of this.allParts) {
      if (part.visible && part.count > 0) drawCalls += 1;
      visibleInstances += part.count;
    }
    if (this.leash.geometry.drawRange.count > 0) drawCalls += 1;
    return {
      preset: this.presetName,
      enabled: this.enabled,
      detail: this.preset.detail,
      totals: {
        pigeons: this.pigeons.length,
        gulls: this.gulls.length,
        dogs: this.dogs.length,
        cats: this.cats.length,
        rats: this.rats.length,
        flocks: this.flocks.length,
      },
      active: { pigeons: pActive, gulls: gActive, dogs: dActive, cats: cActive, rats: rActive },
      visibleInstances,
      drawCalls,
      flying,
      scared,
      fleeingFlocks: this.flocks.filter((f) => f.state.fleeing).length,
      sedated: sedatedList.length,
      sedatedList,
      panicWaves: this.panics.length,
      near: near.slice(0, 12),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const unsub of this.unsubs) unsub();
    this.unsubs.length = 0;
    this.root.removeFromParent();
    this.root.clear();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
  }
}
