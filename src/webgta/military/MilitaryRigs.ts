/**
 * Drei-Modelle der Militärfahrzeuge und des Militaria-Bunkers (v3.4).
 * Alles aus solider Code-Geometrie gebaut (kein KI-Look, keine fremden Assets).
 */
import * as THREE from 'three';
import { enableBloom } from '../gfx/Materials';

const OLIVE = 0x4d5a3c;
const OLIVE_DARK = 0x38422c;
const STEEL = 0x2b2f2c;
const DARK = 0x131518;
const CONCRETE = 0x8a8c84;
const SAND = 0xb7a273;

function standard(color: number, roughness = 0.7, metalness = 0.3): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  disposables: THREE.BufferGeometry[],
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  disposables.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCyl(
  parent: THREE.Object3D,
  rTop: number,
  rBottom: number,
  height: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  disposables: THREE.BufferGeometry[],
  rotX = 0,
  rotZ = 0,
  segments = 14,
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, height, segments);
  disposables.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.rotation.x = rotX;
  mesh.rotation.z = rotZ;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

// ------------------------------------------------------------ Panzerturm

/** Turm des Rhino KPz mit schwenkbarem Rohr; wird an den Rumpf gehängt. */
export class TankTurretRig {
  readonly group = new THREE.Group();
  private readonly barrelGroup = new THREE.Group();
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private recoil = 0;
  readonly muzzleLocal = new THREE.Vector3(0, 0.42, 4.55);

  constructor() {
    this.group.name = 'TankTurret';
    const body = standard(OLIVE, 0.72, 0.25);
    const dark = standard(OLIVE_DARK, 0.68, 0.35);
    const steel = standard(STEEL, 0.5, 0.75);
    const rubber = standard(DARK, 0.8, 0.2);
    this.materials.push(body, dark, steel, rubber);

    // Turmkorb (abgeschrägt) + Heckkorb.
    addBox(this.group, 2.35, 0.56, 2.1, 0, 0.28, 0, body, this.geometries);
    addBox(this.group, 2.05, 0.2, 1.7, 0, 0.62, -0.05, body, this.geometries);
    addBox(this.group, 1.7, 0.42, 0.9, 0, 0.26, -1.25, dark, this.geometries);
    // Kommandantenkuppel + Luke + MG.
    addCyl(this.group, 0.42, 0.46, 0.24, 0.42, 0.82, -0.25, body, this.geometries, 0, 0, 16);
    addCyl(this.group, 0.3, 0.3, 0.06, 0.42, 0.97, -0.25, dark, this.geometries, 0, 0, 16);
    addCyl(this.group, 0.035, 0.035, 0.9, 0.42, 1.12, 0.02, steel, this.geometries, Math.PI / 2);
    // Rauchwurfbecher an den Seiten.
    for (const side of [1, -1]) {
      for (let i = 0; i < 3; i += 1) {
        addCyl(
          this.group,
          0.07,
          0.07,
          0.3,
          side * (1.05 + i * 0.05),
          0.42,
          0.55 - i * 0.24,
          dark,
          this.geometries,
          0,
          side * 0.5,
          8,
        );
      }
      // Antenne am Turmheck.
      addCyl(this.group, 0.015, 0.015, 1.6, side * 0.8, 1.2, -1.5, rubber, this.geometries, 0, 0, 6);
    }
    // Lukendeckel.
    addBox(this.group, 0.6, 0.06, 0.6, -0.45, 0.76, 0.1, dark, this.geometries);
    // Blendschutz-Ring vor dem Rohr.
    addBox(this.group, 1.2, 0.44, 0.28, 0, 0.3, 1.05, dark, this.geometries);

    // Rohr (Blende + langer Lauf + Mündungsbremse) in einer eigenen Gruppe für Rückstoß.
    this.barrelGroup.position.set(0, 0.34, 0.95);
    addBox(this.barrelGroup, 0.72, 0.5, 0.5, 0, 0, 0.2, dark, this.geometries);
    addCyl(this.barrelGroup, 0.115, 0.135, 3.4, 0, 0, 2.05, body, this.geometries, Math.PI / 2, 0, 14);
    addCyl(this.barrelGroup, 0.14, 0.14, 0.32, 0, 0, 3.82, dark, this.geometries, Math.PI / 2, 0, 12);
    addBox(this.barrelGroup, 0.34, 0.24, 0.34, 0, 0, 3.98, steel, this.geometries);
    this.group.add(this.barrelGroup);
    enableBloom(addBox(this.barrelGroup, 0.16, 0.16, 0.08, 0, 0, 4.0, new THREE.MeshStandardMaterial({
      color: 0xffd9a0,
      emissive: new THREE.Color(0xffb040),
      emissiveIntensity: 0,
    }), this.geometries));
  }

  /** Rückstoß nach einem Schuss. */
  kick(): void {
    this.recoil = 1;
  }

  update(dt: number): void {
    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dt * 2.6);
      this.barrelGroup.position.z = 0.95 - Math.sin(this.recoil * Math.PI) * 0.35;
    }
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
  }
}

/** Dach-MG des Wolf 4x4. */
export class JeepGunRig {
  readonly group = new THREE.Group();
  readonly yawPivot = new THREE.Group();
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private recoil = 0;
  readonly muzzleLocal = new THREE.Vector3(0, 0.42, 1.28);

  constructor() {
    this.group.name = 'JeepMG';
    const steel = standard(0x1d201d, 0.5, 0.75);
    const dark = standard(DARK, 0.75, 0.3);
    this.materials.push(steel, dark);
    // Lafette auf dem Dach.
    addCyl(this.group, 0.08, 0.11, 0.4, 0, 0.2, 0, steel, this.geometries, 0, 0, 10);
    addBox(this.group, 0.7, 0.06, 0.7, 0, 0.02, 0, dark, this.geometries);
    this.yawPivot.position.set(0, 0.42, 0);
    this.group.add(this.yawPivot);
    addBox(this.yawPivot, 0.26, 0.24, 0.6, 0, 0, 0.1, dark, this.geometries);
    addCyl(this.yawPivot, 0.045, 0.05, 1.05, 0, 0.02, 0.75, steel, this.geometries, Math.PI / 2, 0, 10);
    // Munitionskasten.
    addBox(this.yawPivot, 0.28, 0.24, 0.34, 0.24, -0.06, 0.02, standard(OLIVE_DARK, 0.7, 0.3), this.geometries);
    // Schutzschild.
    addBox(this.yawPivot, 0.9, 0.55, 0.05, 0, 0.2, 0.36, dark, this.geometries);
  }

  kick(): void {
    this.recoil = 1;
  }

  update(dt: number): void {
    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dt * 9);
      this.yawPivot.position.z = -this.recoil * 0.08;
    }
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
  }
}

// ------------------------------------------------------------ Kampfhubschrauber

/** "Falke AH": Kampfhubschrauber mit Rotor, Stummelflügeln, Raketenwerfern und Bordkanone. */
export class AttackHeliRig {
  readonly root = new THREE.Group();
  readonly mainRotor = new THREE.Group();
  readonly tailRotor = new THREE.Group();
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  /** Raketen-Abschusspunkte (lokal): links/rechts innen/außen. */
  readonly rocketMuzzles: readonly THREE.Vector3[] = [
    new THREE.Vector3(-1.65, -0.12, 0.5),
    new THREE.Vector3(1.65, -0.12, 0.5),
    new THREE.Vector3(-2.25, -0.12, 0.5),
    new THREE.Vector3(2.25, -0.12, 0.5),
  ];
  readonly gunMuzzle = new THREE.Vector3(0, -0.82, 2.35);

  constructor() {
    this.root.name = 'FalkeAH';
    this.root.rotation.order = 'YXZ';
    const body = standard(OLIVE, 0.62, 0.4);
    const dark = standard(OLIVE_DARK, 0.6, 0.45);
    const steel = standard(STEEL, 0.48, 0.75);
    const black = standard(DARK, 0.7, 0.3);
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x18262e,
      metalness: 0.3,
      roughness: 0.06,
      clearcoat: 1,
      transparent: true,
      opacity: 0.55,
      envMapIntensity: 1.9,
    });
    this.materials.push(body, dark, steel, black, glass);

    // Rumpf: zwei ineinander übergehende Kapseln + Heckausleger.
    addCyl(this.root, 0.62, 0.74, 2.6, 0, 0.1, 0.35, body, this.geometries, Math.PI / 2, 0, 12);
    addCyl(this.root, 0.46, 0.6, 1.5, 0, 0.05, 1.6, body, this.geometries, Math.PI / 2, 0, 12);
    // Bugkanzel (Glas) + Nase.
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), glass);
    canopy.scale.set(0.9, 0.82, 1.75);
    canopy.position.set(0, 0.32, 1.05);
    this.root.add(canopy);
    this.geometries.push(canopy.geometry);
    // Heckausleger + Leitwerk.
    addCyl(this.root, 0.16, 0.4, 4.6, 0, 0.32, -2.85, body, this.geometries, Math.PI / 2, 0, 10);
    addBox(this.root, 0.1, 1.25, 0.9, 0, 0.95, -5.0, dark, this.geometries);
    addBox(this.root, 2.1, 0.08, 0.6, 0, 0.42, -4.85, dark, this.geometries);
    // Triebwerke.
    for (const side of [1, -1]) {
      addCyl(this.root, 0.3, 0.34, 1.3, side * 0.62, 0.62, 0.2, dark, this.geometries, Math.PI / 2, 0, 10);
      addCyl(this.root, 0.22, 0.26, 0.3, side * 0.62, 0.68, -0.6, steel, this.geometries, Math.PI / 2, 0, 10);
      // Stummelflügel + Raketenwerfer.
      addBox(this.root, 1.5, 0.1, 0.72, side * 1.35, 0.05, 0.25, dark, this.geometries);
      addCyl(this.root, 0.24, 0.24, 1.0, side * 1.65, -0.12, 0.3, steel, this.geometries, Math.PI / 2, 0, 10);
      addCyl(this.root, 0.22, 0.22, 0.9, side * 2.2, -0.12, 0.28, steel, this.geometries, Math.PI / 2, 0, 10);
      // Raketenspitzen (sichtbare Rohre).
      for (let i = 0; i < 3; i += 1) {
        addCyl(this.root, 0.05, 0.05, 0.12, side * (1.65 + (i - 1) * 0.13), -0.05 + i * 0.08, 0.82, black, this.geometries, Math.PI / 2, 0, 8);
        addCyl(this.root, 0.05, 0.05, 0.12, side * (2.2 + (i - 1) * 0.12), -0.05 + i * 0.08, 0.75, black, this.geometries, Math.PI / 2, 0, 8);
      }
    }
    // Bordkanone unter der Nase (drehbar gelagert).
    addBox(this.root, 0.36, 0.26, 0.5, 0, -0.5, 1.35, dark, this.geometries);
    addCyl(this.root, 0.06, 0.07, 1.5, 0, -0.72, 1.75, steel, this.geometries, Math.PI / 2, 0, 10);
    // Kufen.
    for (const side of [1, -1]) {
      addCyl(this.root, 0.055, 0.055, 2.7, side * 0.95, -0.92, 0.3, steel, this.geometries, Math.PI / 2, 0, 8);
      addCyl(this.root, 0.045, 0.045, 0.95, side * 0.82, -0.48, 1.05, steel, this.geometries, 0, side * -0.35, 8);
      addCyl(this.root, 0.045, 0.045, 0.95, side * 0.82, -0.48, -0.45, steel, this.geometries, 0, side * -0.35, 8);
    }
    // Rotormast + Rotor (4 Blätter).
    addCyl(this.root, 0.16, 0.2, 0.5, 0, 0.78, 0.25, steel, this.geometries, 0, 0, 8);
    this.mainRotor.position.set(0, 1.06, 0.25);
    for (let i = 0; i < 4; i += 1) {
      const blade = addBox(this.mainRotor, 0.34, 0.045, 5.6, 0, 0, 0, dark, this.geometries);
      const holder = new THREE.Group();
      holder.rotation.y = (i / 4) * Math.PI * 2;
      holder.add(blade);
      blade.position.set(0, 0, 2.9);
      this.mainRotor.add(holder);
    }
    addCyl(this.mainRotor, 0.22, 0.22, 0.16, 0, 0.02, 0, steel, this.geometries, 0, 0, 10);
    this.root.add(this.mainRotor);
    // Heckrotor.
    this.tailRotor.position.set(0.14, 0.95, -5.05);
    for (let i = 0; i < 2; i += 1) {
      const blade = addBox(this.tailRotor, 0.04, 0.26, 1.3, 0, 0, 0, dark, this.geometries);
      const holder = new THREE.Group();
      holder.rotation.x = (i / 2) * Math.PI;
      holder.add(blade);
      blade.position.set(0, 0, 0.68);
      this.tailRotor.add(holder);
    }
    this.root.add(this.tailRotor);
    // Positionslampen (Bloom).
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x3a0505, emissive: new THREE.Color(0xff2030), emissiveIntensity: 2.4 });
    this.materials.push(lampMat);
    const lampL = addBox(this.root, 0.12, 0.12, 0.12, -2.4, 0.05, 0.0, lampMat, this.geometries);
    const lampR = addBox(this.root, 0.12, 0.12, 0.12, 2.4, 0.05, 0.0, lampMat, this.geometries);
    enableBloom(lampL);
    enableBloom(lampR);
  }

  update(rotorSpin: number, rotorPower: number, pitch: number, roll: number, destroyed: boolean): void {
    this.mainRotor.rotation.y = rotorSpin;
    this.tailRotor.rotation.x = rotorSpin * 1.7;
    this.root.rotation.x = destroyed ? 0.4 : pitch * 0.7;
    this.root.rotation.z = destroyed ? 0.5 : roll * 0.9;
    void rotorPower;
  }

  localToWorld(local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return out.copy(local).applyMatrix4(this.root.matrixWorld);
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
  }
}

// ------------------------------------------------------------ Militaria-Bunker

/** Stützpunkt am Stadtrand: Bunker, Sandsäcke, Flagge, Helipad, Kiste, Leuchtfeuer. */
export class OutpostRig {
  readonly root = new THREE.Group();
  readonly heliPad = new THREE.Group();
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private readonly flag: THREE.Mesh;
  private readonly flagBase: Float32Array;
  private time = 0;
  private signTexture: THREE.CanvasTexture | null = null;

  constructor() {
    this.root.name = 'MilitariaBunker';
    const concrete = standard(CONCRETE, 0.92, 0.05);
    const concreteDark = standard(0x5d6059, 0.95, 0.05);
    const sand = standard(SAND, 0.95, 0.02);
    const olive = standard(OLIVE, 0.75, 0.2);
    const steel = standard(STEEL, 0.55, 0.7);
    const dark = standard(DARK, 0.85, 0.2);
    const pad = standard(0x3a3d3a, 0.9, 0.05);
    this.materials.push(concrete, concreteDark, sand, olive, steel, dark, pad);

    // Bunker (betonierter Flachbau mit schräger Front).
    addBox(this.root, 7.5, 3.2, 5.2, 0, 1.6, 0, concrete, this.geometries);
    const roof = addBox(this.root, 8.1, 0.4, 5.8, 0, 3.4, 0, concreteDark, this.geometries);
    roof.rotation.x = 0.04;
    addBox(this.root, 2.1, 2.3, 0.25, 0, 1.15, 2.68, dark, this.geometries);
    addBox(this.root, 2.8, 0.32, 0.35, 0, 2.48, 2.72, olive, this.geometries);
    // Schießscharten.
    for (const side of [1, -1]) {
      addBox(this.root, 1.2, 0.32, 0.18, side * 2.3, 1.9, 2.66, dark, this.geometries);
    }
    // Schild über dem Eingang.
    this.signTexture = makeSignTexture('MILITARIA-BUNKER', 'PANZER · HELI · JEEP');
    const signMat = new THREE.MeshStandardMaterial({ map: this.signTexture, roughness: 0.6, metalness: 0.2 });
    this.materials.push(signMat);
    const signGeo = new THREE.BoxGeometry(4.2, 0.9, 0.08);
    this.geometries.push(signGeo);
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.position.set(0, 3.95, 2.72);
    this.root.add(sign);
    // Sandsäcke vor dem Bunker.
    for (let row = 0; row < 2; row += 1) {
      for (let i = 0; i < 6; i += 1) {
        const bag = addCyl(
          this.root,
          0.28,
          0.28,
          0.86,
          -3.4 + i * 1.05,
          0.26 + row * 0.44,
          3.6 + (row % 2) * 0.2,
          sand,
          this.geometries,
          Math.PI / 2,
          Math.PI / 2,
          8,
        );
        bag.scale.y = 0.72;
      }
    }
    for (const side of [1, -1]) {
      addBox(this.root, 0.5, 1.0, 2.6, side * 4.9, 0.5, 3.0, concrete, this.geometries);
    }
    // Fahnenmast + Fahne.
    addCyl(this.root, 0.06, 0.08, 7.2, -4.4, 3.6, 2.4, steel, this.geometries, 0, 0, 8);
    const flagGeo = new THREE.PlaneGeometry(2.6, 1.6, 6, 2);
    this.geometries.push(flagGeo);
    this.flagBase = new Float32Array(flagGeo.attributes.position!.array as Float32Array);
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x3f5a3a, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    this.materials.push(flagMat);
    this.flag = new THREE.Mesh(flagGeo, flagMat);
    this.flag.position.set(-3.05, 6.2, 2.4);
    this.root.add(this.flag);
    // Munitionskisten.
    for (let i = 0; i < 3; i += 1) {
      addBox(this.root, 0.9, 0.5, 0.6, 4.2 + (i % 2) * 0.2, 0.26 + Math.floor(i / 2) * 0.5, 2.4 - i * 0.7, olive, this.geometries);
    }
    // Leuchtfeuer auf dem Dach.
    this.beaconMat = new THREE.MeshStandardMaterial({
      color: 0x3a0505,
      emissive: new THREE.Color(0xff3a2a),
      emissiveIntensity: 2.2,
      roughness: 0.3,
    });
    this.materials.push(this.beaconMat);
    const beaconGeo = new THREE.SphereGeometry(0.18, 12, 8);
    this.geometries.push(beaconGeo);
    const beacon = new THREE.Mesh(beaconGeo, this.beaconMat);
    beacon.position.set(2.8, 3.75, -1.6);
    enableBloom(beacon);
    this.root.add(beacon);
    addCyl(this.root, 0.05, 0.06, 0.4, 2.8, 3.5, -1.6, steel, this.geometries, 0, 0, 8);

    // Helipad (eigene Gruppe, damit der Aufrufer es platzieren kann).
    const padGeo = new THREE.CylinderGeometry(5.2, 5.4, 0.12, 28);
    this.geometries.push(padGeo);
    const padMesh = new THREE.Mesh(padGeo, pad);
    padMesh.position.y = 0.06;
    padMesh.receiveShadow = true;
    this.heliPad.add(padMesh);
    const white = standard(0xe6e3d8, 0.8, 0.05);
    this.materials.push(white);
    addBox(this.heliPad, 0.42, 0.03, 3.0, -0.95, 0.135, 0, white, this.geometries);
    addBox(this.heliPad, 0.42, 0.03, 3.0, 0.95, 0.135, 0, white, this.geometries);
    addBox(this.heliPad, 2.3, 0.03, 0.42, 0, 0.135, 0, white, this.geometries);
    const ringGeo = new THREE.TorusGeometry(4.6, 0.08, 6, 32);
    ringGeo.rotateX(Math.PI / 2);
    this.geometries.push(ringGeo);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x2a2d2a, emissive: new THREE.Color(0x35d7ff), emissiveIntensity: 1.4 });
    this.materials.push(ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.14;
    this.heliPad.add(ring);
  }

  update(dt: number, elapsed: number): void {
    this.time += dt;
    const pulse = 1.2 + Math.sin(this.time * 3.2) * 1.1;
    this.beaconMat.emissiveIntensity = pulse;
    // Fahne weht leicht.
    const pos = this.flag.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const x = this.flagBase[i * 3]!;
      const y = this.flagBase[i * 3 + 1]!;
      const wave = Math.sin(x * 2.1 + this.time * 3.4 + y * 0.8) * 0.18 * Math.max(0, 1.3 - x);
      pos.setZ(i, wave);
    }
    pos.needsUpdate = true;
    void elapsed;
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.signTexture?.dispose();
  }
}

function makeSignTexture(title: string, sub: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#232a1e';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#c9b458';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 504, 120);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f1ead2';
    ctx.font = '800 44px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title, 256, 50, 480);
    ctx.fillStyle = '#c9b458';
    ctx.font = '700 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(sub, 256, 98, 480);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
