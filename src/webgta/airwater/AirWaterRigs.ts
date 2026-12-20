import * as THREE from 'three';
import type { AircraftSpec, BoatSpec, NpcBoatDef, RaceCheckpoint } from './airwaterData';
import { HELIPADS, NPC_PLANE, RUNWAY, DOCKS } from './airwaterData';

/**
 * Sauber aus Code gebaute 3D-Modelle für Boote, Flugzeuge, Helikopter, NPCs und Markierungen.
 * Niedrige Polygonzahl (Handy/Niedrig-Grafik), echte PBR-Materialien, keine KI-Optik,
 * keine externen Modell-Downloads. Alles wird in dispose() sauber freigegeben.
 */

interface MatSet {
  body: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  sail: THREE.MeshStandardMaterial;
  foam: THREE.MeshBasicMaterial;
  foamTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function makeFoamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.55, 'rgba(232,247,255,0.55)');
    grad.addColorStop(1, 'rgba(220,240,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    // ein paar Schaumspritzer
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const r = 10 + (i % 5) * 4;
      ctx.beginPath();
      ctx.arc(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 2 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHelipadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2b2f33';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#f2c230';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(128, 128, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f2c230';
    // "H" in der Mitte
    ctx.fillRect(78, 68, 24, 120);
    ctx.fillRect(154, 68, 24, 120);
    ctx.fillRect(102, 114, 52, 24);
    // Markierungen außen: "HELI"
    ctx.fillStyle = '#e8eef2';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HELI', 128, 42);
    ctx.fillText('BAY', 128, 238);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRunwayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2a2d31';
    ctx.fillRect(0, 0, 512, 64);
    // Randlinien
    ctx.fillStyle = '#e8edf0';
    ctx.fillRect(0, 3, 512, 3);
    ctx.fillRect(0, 58, 512, 3);
    // Mittellinie (gestrichelt)
    ctx.fillStyle = '#f4f6f7';
    for (let x = 24; x < 488; x += 36) ctx.fillRect(x, 30, 20, 4);
    // Schwellenmarkierungen links/rechts
    for (let i = 0; i < 4; i += 1) {
      ctx.fillRect(14 + i * 12, 14, 5, 36);
      ctx.fillRect(480 - i * 12, 14, 5, 36);
    }
    // Pisten-Nummer 09 / 27
    ctx.font = 'bold 26px sans-serif';
    ctx.fillStyle = '#f4f6f7';
    ctx.textAlign = 'left';
    ctx.fillText('09', 76, 42);
    ctx.textAlign = 'right';
    ctx.fillText('27', 440, 42);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMaterials(bodyColor: number, sail = false): MatSet {
  const foamTexture = makeFoamTexture();
  const mats: THREE.MeshStandardMaterial[] = [];
  const mk = (color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...opts });
    mats.push(m);
    return m;
  };
  const body = mk(bodyColor, { roughness: 0.35, metalness: 0.35 });
  const white = mk(0xf2f5f7, { roughness: 0.5, metalness: 0.05 });
  const dark = mk(0x1b2026, { roughness: 0.7, metalness: 0.2 });
  const glass = mk(0x7fd4ef, { roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.55, envMapIntensity: 1.5 });
  const metal = mk(0xb6bcc2, { roughness: 0.3, metalness: 0.85 });
  const rubber = mk(0x15171a, { roughness: 0.95, metalness: 0.0 });
  const accent = mk(0xf2c230, { roughness: 0.55, metalness: 0.15 });
  const sailMat = mk(sail ? 0xf7f7f2 : 0xf2c230, { roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const foam = new THREE.MeshBasicMaterial({
    map: foamTexture,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    color: 0xeaf8ff,
  });
  return {
    body,
    white,
    dark,
    glass,
    metal,
    rubber,
    accent,
    sail: sailMat,
    foam,
    foamTexture,
    dispose: () => {
      for (const m of mats) m.dispose();
      foam.dispose();
      foamTexture.dispose();
    },
  };
}

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  parent: THREE.Object3D,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ------------------------------------------------------------------ Boote

export interface BoatVisualState {
  speedFrac: number;
  throttle: number;
  steer: number;
  roll: number;
  pitch: number;
  wake: number;
  spray: number;
  foam: number;
  destroyed: boolean;
}

export class BoatRig {
  readonly root = new THREE.Group();
  readonly spec: BoatSpec;
  readonly bodyColor: number;
  private readonly mats: MatSet;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly wakeMesh: THREE.Mesh;
  private readonly bowLeft: THREE.Mesh;
  private readonly bowRight: THREE.Mesh;
  private readonly sternFoam: THREE.Mesh;
  private prop: THREE.Object3D | null = null;

  constructor(spec: BoatSpec) {
    this.spec = spec;
    this.bodyColor = spec.bodyColor;
    this.mats = createMaterials(spec.bodyColor, spec.sail);
    this.root.name = `Boat_${spec.id}`;
    const g = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
      this.geometries.push(geo);
      return geo;
    };
    const L = spec.length;
    const W = spec.beam;
    const H = spec.height;

    if (spec.id === 'jetski') {
      // Jetski: flacher Rumpf, Sitzbank, Lenker, Düse
      mesh(g(new THREE.BoxGeometry(W * 0.82, 0.34, L * 0.9)), this.mats.body, this.root, 0, 0.02, 0.05);
      const bow = mesh(g(new THREE.ConeGeometry(W * 0.42, L * 0.34, 4)), this.mats.body, this.root, 0, 0.04, L * 0.5);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.scale.set(1, 1, 0.55);
      mesh(g(new THREE.BoxGeometry(W * 0.46, 0.2, L * 0.5)), this.mats.dark, this.root, 0, 0.24, -0.28);
      mesh(g(new THREE.BoxGeometry(W * 0.7, 0.14, 0.16)), this.mats.accent, this.root, 0, 0.2, 0.32);
      mesh(g(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 6)), this.mats.metal, this.root, 0, 0.42, 0.42);
      const bar = mesh(g(new THREE.BoxGeometry(W * 0.72, 0.05, 0.06)), this.mats.dark, this.root, 0, 0.72, 0.42);
      bar.rotation.z = 0.02;
      mesh(g(new THREE.CylinderGeometry(0.11, 0.14, 0.34, 8)), this.mats.metal, this.root, 0, -0.02, -L * 0.52).rotation.x = Math.PI / 2;
      this.prop = null;
    } else if (spec.id === 'sailboat') {
      // Segelboot: Rumpf, Kabine, Mast, Baum, Großsegel, Fock
      const hull = mesh(g(new THREE.BoxGeometry(W * 0.85, 0.75, L * 0.86)), this.mats.body, this.root, 0, -0.05, 0);
      const bow = mesh(g(new THREE.ConeGeometry(W * 0.48, L * 0.34, 4)), this.mats.body, this.root, 0, -0.05, L * 0.55);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.scale.set(1, 1, 0.72);
      const bow2 = mesh(g(new THREE.ConeGeometry(W * 0.48, L * 0.34, 4)), this.mats.body, this.root, 0, -0.05, -L * 0.55);
      bow2.rotation.x = -Math.PI / 2;
      bow2.rotation.y = Math.PI / 4;
      bow2.scale.set(1, 1, 0.72);
      hull.castShadow = true;
      mesh(g(new THREE.BoxGeometry(W * 0.55, 0.5, L * 0.3)), this.mats.white, this.root, 0, 0.5, -0.6);
      mesh(g(new THREE.BoxGeometry(W * 0.5, 0.08, L * 0.28)), this.mats.glass, this.root, 0, 0.68, -0.6);
      mesh(g(new THREE.BoxGeometry(W * 0.8, 0.08, L * 0.84)), this.mats.accent, this.root, 0, 0.33, 0);
      // Mast + Baum
      mesh(g(new THREE.CylinderGeometry(0.07, 0.09, H, 8)), this.mats.metal, this.root, 0, H / 2 + 0.3, 0.6);
      mesh(g(new THREE.CylinderGeometry(0.05, 0.05, L * 0.42, 6)), this.mats.metal, this.root, 0, 1.45, -0.95).rotation.x = Math.PI / 2;
      // Großsegel (Dreieck)
      const mainShape = new THREE.Shape();
      mainShape.moveTo(0, 0);
      mainShape.lineTo(0, H - 1.4);
      mainShape.lineTo(-L * 0.42, 0);
      mainShape.closePath();
      const mainGeo = g(new THREE.ShapeGeometry(mainShape));
      const main = mesh(mainGeo, this.mats.sail, this.root, 0.03, 1.5, 0.6);
      main.rotation.y = Math.PI / 2;
      main.scale.x = -1;
      // Fock (vorne)
      const jibShape = new THREE.Shape();
      jibShape.moveTo(0, 0);
      jibShape.lineTo(0, H - 2.8);
      jibShape.lineTo(-L * 0.3, 0);
      jibShape.closePath();
      const jib = mesh(g(new THREE.ShapeGeometry(jibShape)), this.mats.sail, this.root, 0.02, 1.2, L * 0.5);
      jib.rotation.y = Math.PI / 2;
      jib.scale.x = -1;
    } else if (spec.id === 'rowboat') {
      // Ruderboot: offener Holzkasten, Bänke, zwei Riemen
      mesh(g(new THREE.BoxGeometry(W * 0.82, 0.42, L * 0.82)), this.mats.body, this.root, 0, -0.04, 0);
      const bow = mesh(g(new THREE.ConeGeometry(W * 0.46, L * 0.3, 4)), this.mats.body, this.root, 0, -0.04, L * 0.5);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.scale.set(1, 1, 0.6);
      mesh(g(new THREE.BoxGeometry(W * 0.68, 0.08, L * 0.7)), this.mats.accent, this.root, 0, 0.16, 0);
      for (const z of [-L * 0.22, L * 0.1, L * 0.32]) {
        mesh(g(new THREE.BoxGeometry(W * 0.74, 0.07, 0.26)), this.mats.white, this.root, 0, 0.22, z);
      }
      for (const side of [-1, 1]) {
        const oar = mesh(g(new THREE.CylinderGeometry(0.035, 0.035, L * 0.62, 6)), this.mats.metal, this.root, side * W * 0.42, 0.26, 0);
        oar.rotation.x = 1.32;
        oar.rotation.z = side * 0.22;
        mesh(g(new THREE.BoxGeometry(0.26, 0.04, 0.7)), this.mats.body, this.root, side * W * 0.58, 0.04, -L * 0.22);
      }
      this.prop = null;
    } else if (spec.id === 'sportboat') {
      // Kleines Schnellboot: flacher spitzer Rumpf, niedrige Scheibe, Streifen, Doppelaußenborder
      const hull = mesh(g(new THREE.BoxGeometry(W * 0.8, 0.62, L * 0.82)), this.mats.body, this.root, 0, -0.04, 0);
      hull.castShadow = true;
      const bow = mesh(g(new THREE.ConeGeometry(W * 0.44, L * 0.4, 4)), this.mats.body, this.root, 0, -0.04, L * 0.56);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.scale.set(1, 1, 0.55);
      mesh(g(new THREE.BoxGeometry(W * 0.68, 0.09, L * 0.78)), this.mats.white, this.root, 0, 0.29, -0.04);
      mesh(g(new THREE.BoxGeometry(W * 0.12, 0.05, L * 0.8)), this.mats.dark, this.root, 0, 0.35, -0.04);
      const shield = mesh(g(new THREE.BoxGeometry(W * 0.56, 0.34, 0.05)), this.mats.glass, this.root, 0, 0.53, 0.6);
      shield.rotation.x = -0.5;
      mesh(g(new THREE.BoxGeometry(W * 0.22, 0.3, 0.46)), this.mats.dark, this.root, -W * 0.18, 0.47, -0.4);
      mesh(g(new THREE.BoxGeometry(W * 0.22, 0.3, 0.46)), this.mats.dark, this.root, W * 0.18, 0.47, -0.4);
      mesh(g(new THREE.CylinderGeometry(0.045, 0.045, 0.44, 6)), this.mats.metal, this.root, 0, 0.56, 0.24).rotation.z = Math.PI / 2;
      // Doppelaußenborder am Heck
      for (const side of [-1, 1]) {
        mesh(g(new THREE.BoxGeometry(W * 0.22, 0.52, 0.34)), this.mats.dark, this.root, side * W * 0.22, 0.04, -L * 0.52);
        mesh(g(new THREE.BoxGeometry(W * 0.26, 0.12, 0.42)), this.mats.accent, this.root, side * W * 0.22, 0.38, -L * 0.52);
      }
      this.prop = mesh(g(new THREE.BoxGeometry(0.06, 0.3, 0.06)), this.mats.metal, this.root, 0, -0.14, -L * 0.52 - 0.18);
    } else {
      // Motorboot: Rumpf mit Spitzen Bug, Deck, Windschutz, Sitze, Außenborder
      const hull = mesh(g(new THREE.BoxGeometry(W * 0.86, 0.72, L * 0.8)), this.mats.body, this.root, 0, -0.06, 0);
      hull.castShadow = true;
      const bow = mesh(g(new THREE.ConeGeometry(W * 0.47, L * 0.36, 4)), this.mats.body, this.root, 0, -0.06, L * 0.52);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.y = Math.PI / 4;
      bow.scale.set(1, 1, 0.62);
      mesh(g(new THREE.BoxGeometry(W * 0.72, 0.1, L * 0.84)), this.mats.white, this.root, 0, 0.32, -0.05);
      mesh(g(new THREE.BoxGeometry(W * 0.1, 0.06, L * 0.84)), this.mats.accent, this.root, 0, 0.38, -0.05);
      // Windschutz schräg
      const shield = mesh(g(new THREE.BoxGeometry(W * 0.62, 0.44, 0.06)), this.mats.glass, this.root, 0, 0.62, 0.55);
      shield.rotation.x = -0.42;
      // Sitze
      mesh(g(new THREE.BoxGeometry(W * 0.24, 0.34, 0.5)), this.mats.dark, this.root, -W * 0.2, 0.52, -0.35);
      mesh(g(new THREE.BoxGeometry(W * 0.24, 0.34, 0.5)), this.mats.dark, this.root, W * 0.2, 0.52, -0.35);
      mesh(g(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6)), this.mats.metal, this.root, 0, 0.62, 0.25).rotation.z = Math.PI / 2;
      // Außenborder
      mesh(g(new THREE.BoxGeometry(W * 0.34, 0.62, 0.42)), this.mats.dark, this.root, 0, 0.05, -L * 0.5);
      mesh(g(new THREE.BoxGeometry(W * 0.38, 0.14, 0.5)), this.mats.body, this.root, 0, 0.44, -L * 0.5);
      this.prop = mesh(g(new THREE.BoxGeometry(0.06, 0.34, 0.06)), this.mats.metal, this.root, 0, -0.15, -L * 0.5 - 0.18);
    }

    // Gischt/Schaum: Kielwasser hinten, Bugspritzer links/rechts (nur Darstellung)
    const foamGeo = g(new THREE.PlaneGeometry(1, 1));
    this.wakeMesh = new THREE.Mesh(foamGeo, this.mats.foam);
    this.wakeMesh.rotation.x = -Math.PI / 2;
    this.wakeMesh.position.set(0, 0.06, -L * 0.5 - 2.2);
    this.wakeMesh.scale.set(W * 1.15, 5.6, 1);
    this.wakeMesh.renderOrder = 3;
    this.root.add(this.wakeMesh);
    this.bowLeft = new THREE.Mesh(foamGeo, this.mats.foam);
    this.bowLeft.rotation.x = -Math.PI / 2;
    this.bowLeft.position.set(W * 0.36, 0.1, L * 0.36);
    this.bowLeft.scale.set(1.1, 1.8, 1);
    this.bowLeft.renderOrder = 3;
    this.root.add(this.bowLeft);
    this.bowRight = new THREE.Mesh(foamGeo, this.mats.foam);
    this.bowRight.rotation.x = -Math.PI / 2;
    this.bowRight.position.set(-W * 0.36, 0.1, L * 0.36);
    this.bowRight.scale.set(1.1, 1.8, 1);
    this.bowRight.renderOrder = 3;
    this.root.add(this.bowRight);
    this.sternFoam = new THREE.Mesh(foamGeo, this.mats.foam);
    this.sternFoam.rotation.x = -Math.PI / 2;
    this.sternFoam.position.set(0, 0.05, -L * 0.5 - 0.4);
    this.sternFoam.scale.set(W * 1.4, 1.6, 1);
    this.sternFoam.renderOrder = 3;
    this.root.add(this.sternFoam);
  }

  updateVisual(_dt: number, state: BoatVisualState): void {
    const speed = state.speedFrac;
    const wake = state.destroyed ? 0 : state.wake;
    this.wakeMesh.visible = wake > 0.04;
    // Kielwasser länger bei Fahrt
    const wakeLen = 2.2 + wake * 7.5;
    this.wakeMesh.scale.set(this.spec.beam * (0.9 + wake * 0.9), wakeLen, 1);
    this.wakeMesh.position.z = -this.spec.length * 0.5 - wakeLen * 0.45;
    this.mats.foam.opacity = 0.25 + wake * 0.55;
    const spray = state.destroyed ? 0 : state.spray;
    this.bowLeft.visible = spray > 0.08;
    this.bowRight.visible = spray > 0.08;
    const bs = 0.5 + spray * 1.5;
    this.bowLeft.scale.set(bs, bs * 1.6, 1);
    this.bowRight.scale.set(bs, bs * 1.6, 1);
    this.bowLeft.position.y = 0.06 + spray * 0.22;
    this.bowRight.position.y = 0.06 + spray * 0.22;
    this.sternFoam.visible = wake > 0.08;
    this.sternFoam.scale.set(this.spec.beam * (1.1 + speed * 0.6), 1.2 + wake * 1.4, 1);
    // Außenborder schwenkt mit Lenkung
    if (this.prop) this.prop.rotation.y = state.steer * 0.5;
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    this.mats.dispose();
  }
}

// ------------------------------------------------------------------ Flugzeuge & Helikopter

export interface AircraftVisualState {
  speedFrac: number;
  rotor: number;
  rotorSpin: number;
  throttle: number;
  destroyed: boolean;
  gearDown: boolean;
}

export class AircraftRig {
  readonly root = new THREE.Group();
  readonly spec: AircraftSpec;
  readonly bodyColor: number;
  /** Rotor-Schatten (nur Helikopter), liegt in der Szene unter dem Heli. */
  readonly rotorShadow: THREE.Mesh | null = null;
  private readonly mats: MatSet;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private propGroup: THREE.Group | null = null;
  private rotorMain: THREE.Group | null = null;
  private rotorTail: THREE.Group | null = null;
  private readonly blinkLight: THREE.MeshStandardMaterial;
  private readonly gears: THREE.Object3D[] = [];

  constructor(spec: AircraftSpec) {
    this.spec = spec;
    this.bodyColor = spec.bodyColor;
    this.mats = createMaterials(spec.bodyColor);
    this.root.name = `Aircraft_${spec.id}`;
    const g = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
      this.geometries.push(geo);
      return geo;
    };
    this.blinkLight = new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2a2a, emissiveIntensity: 1.4, roughness: 0.4 });
    if (spec.kind === 'heli') {
      // Rumpf (Kapsel), Cockpit, Heckausleger, Rotor, Kufen
      mesh(g(new THREE.SphereGeometry(1.15, 12, 9)), this.mats.body, this.root, 0, 0.05, 0.2).scale.set(0.95, 0.95, 2.1);
      mesh(g(new THREE.SphereGeometry(1.02, 12, 8)), this.mats.glass, this.root, 0, 0.15, 1.55).scale.set(0.9, 0.82, 1.05);
      const boom = mesh(g(new THREE.CylinderGeometry(0.22, 0.42, 5.6, 8)), this.mats.body, this.root, 0, 0.18, -3.1);
      boom.rotation.x = Math.PI / 2;
      mesh(g(new THREE.BoxGeometry(0.12, 1.35, 1.0)), this.mats.body, this.root, 0, 0.95, -5.75);
      mesh(g(new THREE.BoxGeometry(1.7, 0.1, 0.65)), this.mats.body, this.root, 0, 0.55, -5.55);
      // Kufen
      for (const side of [-1, 1]) {
        mesh(g(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6)), this.mats.metal, this.root, side * 1.05, -1.05, 0.2).rotation.x = Math.PI / 2;
        mesh(g(new THREE.CylinderGeometry(0.055, 0.055, 0.78, 6)), this.mats.metal, this.root, side * 0.78, -0.65, 0.95).rotation.z = side * 0.5;
        mesh(g(new THREE.CylinderGeometry(0.055, 0.055, 0.78, 6)), this.mats.metal, this.root, side * 0.78, -0.65, -0.55).rotation.z = side * 0.5;
      }
      // Rotormast + Hauptrotor (4 Blätter)
      mesh(g(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 8)), this.mats.metal, this.root, 0, 1.25, 0.1);
      const rotor = new THREE.Group();
      rotor.position.set(0, 1.55, 0.1);
      for (let i = 0; i < 4; i += 1) {
        const blade = mesh(g(new THREE.BoxGeometry(0.34, 0.05, 5.0)), this.mats.dark, rotor, 0, 0, 2.5);
        blade.rotation.y = (i / 4) * Math.PI * 2;
        blade.position.set(Math.sin((i / 4) * Math.PI * 2) * 2.5, 0, Math.cos((i / 4) * Math.PI * 2) * 2.5);
        blade.rotation.y = (i / 4) * Math.PI * 2;
      }
      mesh(g(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 10)), this.mats.metal, rotor, 0, 0.02, 0);
      this.root.add(rotor);
      this.rotorMain = rotor;
      // Heckrotor
      const tail = new THREE.Group();
      tail.position.set(0.24, 1.05, -5.95);
      mesh(g(new THREE.BoxGeometry(0.06, 1.2, 0.14)), this.mats.dark, tail, 0.0, 0, 0);
      mesh(g(new THREE.BoxGeometry(0.06, 0.14, 1.2)), this.mats.dark, tail, 0.0, 0, 0);
      this.root.add(tail);
      this.rotorTail = tail;
      // Positionslicht
      mesh(g(new THREE.SphereGeometry(0.09, 6, 4)), this.blinkLight, this.root, 0, 0.6, -5.6);
      // Rotor-Schatten (eigene Szene-Mesh, beim Update unter den Heli gesetzt)
      const shadowGeo = g(new THREE.CircleGeometry(4.6, 20));
      const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = 2;
      this.rotorShadow = shadow;
    } else if (spec.waterCapable) {
      // Wasserflugzeug: Rumpf, zwei Schwimmer, hochliegende Tragfläche, Propeller
      mesh(g(new THREE.BoxGeometry(1.25, 1.15, 6.2)), this.mats.body, this.root, 0, 0.15, 0.3);
      mesh(g(new THREE.SphereGeometry(0.62, 10, 8)), this.mats.glass, this.root, 0, 0.55, 1.1).scale.set(0.95, 0.9, 1.9);
      const nose = mesh(g(new THREE.CylinderGeometry(0.55, 0.66, 1.4, 10)), this.mats.body, this.root, 0, 0.15, 3.7);
      nose.rotation.x = Math.PI / 2;
      // Schwimmer
      for (const side of [-1, 1]) {
        const float = mesh(g(new THREE.CapsuleGeometry(0.34, 5.4, 4, 8)), this.mats.accent, this.root, side * 1.55, -1.05, 0.4);
        float.rotation.x = Math.PI / 2;
        mesh(g(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 6)), this.mats.metal, this.root, side * 1.0, -0.45, 1.3).rotation.z = side * 0.55;
        mesh(g(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 6)), this.mats.metal, this.root, side * 1.0, -0.45, -0.4).rotation.z = side * 0.55;
      }
      // Hochliegende Tragfläche
      mesh(g(new THREE.BoxGeometry(spec.span, 0.16, 1.65)), this.mats.body, this.root, 0, 1.35, 0.55);
      mesh(g(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6)), this.mats.metal, this.root, -0.45, 0.85, 0.7);
      mesh(g(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6)), this.mats.metal, this.root, 0.45, 0.85, 0.7);
      // Leitwerk
      mesh(g(new THREE.BoxGeometry(3.1, 0.12, 0.85)), this.mats.body, this.root, 0, 0.45, -3.0);
      mesh(g(new THREE.BoxGeometry(0.12, 1.5, 1.0)), this.mats.body, this.root, 0, 1.05, -3.1);
      this.propGroup = this.buildPropeller(g, 0.55);
      this.propGroup.position.set(0, 0.15, 4.48);
      this.root.add(this.propGroup);
    } else {
      // Propellerflugzeug: Rumpf, Cockpitkanzel, Tragfläche, Fahrwerk, Propeller
      mesh(g(new THREE.BoxGeometry(1.15, 1.05, 5.4)), this.mats.body, this.root, 0, 0.1, 0.2);
      const nose = mesh(g(new THREE.CylinderGeometry(0.5, 0.6, 1.2, 10)), this.mats.body, this.root, 0, 0.1, 3.3);
      nose.rotation.x = Math.PI / 2;
      mesh(g(new THREE.SphereGeometry(0.55, 10, 8)), this.mats.glass, this.root, 0, 0.5, 1.0).scale.set(0.92, 0.9, 2.0);
      mesh(g(new THREE.BoxGeometry(spec.span, 0.16, 1.5)), this.mats.body, this.root, 0, 0.28, 0.55);
      // Flügelstreben + Farbe
      mesh(g(new THREE.BoxGeometry(spec.span * 0.96, 0.05, 0.2)), this.mats.accent, this.root, 0, 0.36, 0.55);
      mesh(g(new THREE.BoxGeometry(2.9, 0.12, 0.8)), this.mats.body, this.root, 0, 0.35, -2.75);
      mesh(g(new THREE.BoxGeometry(0.12, 1.4, 0.95)), this.mats.body, this.root, 0, 0.95, -2.85);
      // Fahrwerk (3 Räder)
      const mkGear = (x: number, z: number, len: number): void => {
        const strut = mesh(g(new THREE.CylinderGeometry(0.05, 0.05, len, 6)), this.mats.metal, this.root, x, 0.1 - len / 2, z);
        strut.rotation.z = x * 0.2;
        const wheel = mesh(g(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 10)), this.mats.rubber, this.root, x, 0.1 - len, z);
        wheel.rotation.z = Math.PI / 2;
        this.gears.push(wheel);
      };
      mkGear(-1.35, 0.8, 0.95);
      mkGear(1.35, 0.8, 0.95);
      mkGear(0, 2.35, 0.72);
      this.propGroup = this.buildPropeller(g, 0.5);
      this.propGroup.position.set(0, 0.1, 3.96);
      this.root.add(this.propGroup);
      mesh(g(new THREE.SphereGeometry(0.08, 6, 4)), this.blinkLight, this.root, 0, 0.95, -3.25);
    }
  }

  private buildPropeller(g: (geo: THREE.BufferGeometry) => THREE.BufferGeometry, radius: number): THREE.Group {
    const group = new THREE.Group();
    mesh(g(new THREE.ConeGeometry(0.26, 0.5, 8)), this.mats.accent, group, 0, 0, 0.1).rotation.x = Math.PI / 2;
    mesh(g(new THREE.BoxGeometry(0.16, radius * 2, 0.05)), this.mats.dark, group, 0, 0, 0);
    mesh(g(new THREE.BoxGeometry(radius * 2, 0.16, 0.05)), this.mats.dark, group, 0, 0, 0);
    return group;
  }

  updateVisual(dt: number, state: AircraftVisualState): void {
    if (this.rotorMain) this.rotorMain.rotation.y = state.rotorSpin;
    if (this.rotorTail) this.rotorTail.rotation.x += dt * (6 + state.rotor * 34);
    if (this.propGroup) this.propGroup.rotation.z += dt * (state.throttle > 0.02 ? 14 + state.throttle * 50 : 0);
    for (const gear of this.gears) gear.visible = state.gearDown;
    this.blinkLight.emissiveIntensity = 0.4 + 0.9 * (0.5 + 0.5 * Math.sin(performance.now() * 0.005));
    // Heli-Rotor wird bei stehendem Rotor langsamer sichtbar
    if (this.rotorMain) this.rotorMain.visible = state.rotor > 0.05;
  }

  /** Rotor-Schatten am Boden positionieren (nur Helikopter). */
  updateRotorShadow(x: number, groundY: number, z: number, altitude: number, rotor: number, spin: number): void {
    const shadow = this.rotorShadow;
    if (!shadow) return;
    const visible = rotor > 0.15 && altitude < 22;
    shadow.visible = visible;
    if (!visible) return;
    shadow.position.set(x, groundY + 0.09, z);
    shadow.rotation.z = spin * 0.6;
    const fade = Math.max(0.1, 1 - altitude / 22);
    const scale = 0.8 + altitude * 0.012;
    shadow.scale.setScalar(scale);
    (shadow.material as THREE.MeshBasicMaterial).opacity = 0.3 * fade * rotor;
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    this.mats.dispose();
    this.blinkLight.dispose();
  }
}

// ------------------------------------------------------------------ NPCs

export class NpcBoatRig {
  readonly root = new THREE.Group();
  private readonly mats: MatSet;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly foam: THREE.Mesh;

  constructor(def: NpcBoatDef) {
    this.mats = createMaterials(def.color);
    const g = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
      this.geometries.push(geo);
      return geo;
    };
    const L = def.length;
    mesh(g(new THREE.BoxGeometry(1.5, 0.6, L * 0.8)), this.mats.body, this.root, 0, 0.0, 0);
    const bow = mesh(g(new THREE.ConeGeometry(0.85, L * 0.35, 4)), this.mats.body, this.root, 0, 0.0, L * 0.5);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.scale.set(1, 1, 0.6);
    mesh(g(new THREE.BoxGeometry(1.1, 0.7, 1.2)), this.mats.white, this.root, 0, 0.6, -0.3);
    mesh(g(new THREE.BoxGeometry(1.0, 0.32, 0.05)), this.mats.glass, this.root, 0, 0.8, 0.32);
    mesh(g(new THREE.BoxGeometry(0.5, 0.5, 0.4)), this.mats.dark, this.root, 0, 0.1, -L * 0.5);
    this.foam = new THREE.Mesh(g(new THREE.PlaneGeometry(1, 1)), this.mats.foam);
    this.foam.rotation.x = -Math.PI / 2;
    this.foam.position.set(0, 0.06, -L * 0.5 - 2.4);
    this.foam.scale.set(2.4, 6, 1);
    this.root.add(this.foam);
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    this.mats.dispose();
  }
}

export class NpcPlaneRig {
  readonly root = new THREE.Group();
  private readonly mats: MatSet;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly prop: THREE.Group;

  constructor() {
    this.mats = createMaterials(NPC_PLANE.color);
    const g = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
      this.geometries.push(geo);
      return geo;
    };
    mesh(g(new THREE.BoxGeometry(1.4, 1.2, 8)), this.mats.white, this.root, 0, 0, 0);
    mesh(g(new THREE.ConeGeometry(0.7, 2.2, 8)), this.mats.white, this.root, 0, 0, 5).rotation.x = Math.PI / 2;
    mesh(g(new THREE.BoxGeometry(11, 0.22, 1.9)), this.mats.white, this.root, 0, 0.2, 0.4);
    mesh(g(new THREE.BoxGeometry(3.8, 0.18, 1.0)), this.mats.white, this.root, 0, 0.3, -3.8);
    mesh(g(new THREE.BoxGeometry(0.18, 1.7, 1.1)), this.mats.accent, this.root, 0, 1.0, -3.9);
    const prop = new THREE.Group();
    mesh(g(new THREE.BoxGeometry(0.2, 3.0, 0.08)), this.mats.dark, prop, 0, 0, 0);
    mesh(g(new THREE.BoxGeometry(3.0, 0.2, 0.08)), this.mats.dark, prop, 0, 0, 0);
    prop.position.set(0, 0, 6.15);
    this.root.add(prop);
    this.prop = prop;
    mesh(g(new THREE.SphereGeometry(0.16, 6, 4)), new THREE.MeshBasicMaterial({ color: 0xff3333 }), this.root, 0.8, 0.1, 2.0);
  }

  update(dt: number): void {
    this.prop.rotation.z += dt * 38;
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    this.mats.dispose();
  }
}

// ------------------------------------------------------------------ Markierungen

export interface RaceRingVisual {
  group: THREE.Group;
  torus: THREE.Mesh;
  disc: THREE.Mesh;
  setState(active: boolean, next: boolean): void;
  dispose(): void;
}

/**
 * Markierungen in der Welt: kurze Piste, Helipads, Anleger-Bojen.
 * Sparsam (wenige Meshes, keine Schatten), auf Niedrig-Grafik unverändert sichtbar.
 */
export class AirWaterMarkers {
  readonly root = new THREE.Group();
  private readonly textures: THREE.Texture[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor() {
    this.root.name = 'AirWaterMarkers';
    // Piste
    const runwayTex = makeRunwayTexture();
    this.textures.push(runwayTex);
    const runwayMat = new THREE.MeshStandardMaterial({ map: runwayTex, roughness: 0.9, metalness: 0.05 });
    this.materials.push(runwayMat);
    const runwayGeo = new THREE.PlaneGeometry(RUNWAY.x1 - RUNWAY.x0, RUNWAY.z1 - RUNWAY.z0);
    this.geometries.push(runwayGeo);
    const runway = new THREE.Mesh(runwayGeo, runwayMat);
    runway.rotation.x = -Math.PI / 2;
    runway.rotation.z = -Math.PI / 2;
    runway.position.set((RUNWAY.x0 + RUNWAY.x1) / 2, RUNWAY.y + 0.02, (RUNWAY.z0 + RUNWAY.z1) / 2);
    runway.receiveShadow = true;
    this.root.add(runway);
    // Pistenrand (leicht erhöht, damit die Piste auch auf Niedrig sichtbar ist)
    const sideGeo = new THREE.BoxGeometry(RUNWAY.x1 - RUNWAY.x0, 0.08, 0.5);
    this.geometries.push(sideGeo);
    for (const z of [RUNWAY.z0 - 0.3, RUNWAY.z1 + 0.3]) {
      const strip = new THREE.Mesh(sideGeo, runwayMat);
      strip.position.set((RUNWAY.x0 + RUNWAY.x1) / 2, RUNWAY.y + 0.03, z);
      this.root.add(strip);
    }
    // Windsack + kleine Hangar-Markierung am Flughafen
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.5, metalness: 0.5 });
    this.materials.push(poleMat);
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 6, 6);
    this.geometries.push(poleGeo);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(RUNWAY.x1 + 8, 3, RUNWAY.z0 - 4);
    this.root.add(pole);
    const sockGeo = new THREE.ConeGeometry(0.5, 1.8, 6);
    this.geometries.push(sockGeo);
    const sockMat = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.8, side: THREE.DoubleSide });
    this.materials.push(sockMat);
    const sock = new THREE.Mesh(sockGeo, sockMat);
    sock.position.set(RUNWAY.x1 + 7.1, 5.5, RUNWAY.z0 - 4);
    sock.rotation.z = Math.PI / 2;
    this.root.add(sock);

    // Helipads
    const padTex = makeHelipadTexture();
    this.textures.push(padTex);
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.85, metalness: 0.05 });
    this.materials.push(padMat);
    for (const pad of HELIPADS) {
      const geo = new THREE.CircleGeometry(pad.radius, 24);
      this.geometries.push(geo);
      const disc = new THREE.Mesh(geo, padMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(pad.x, 0.24, pad.z);
      disc.receiveShadow = true;
      this.root.add(disc);
      // Gelbe Randbojen als 3D-Hinweis (auch aus der Ferne sichtbar)
      const ringGeo = new THREE.TorusGeometry(pad.radius, 0.16, 6, 24);
      this.geometries.push(ringGeo);
      const ringMat = new THREE.MeshStandardMaterial({ color: 0xf2c230, emissive: 0x8a6a00, emissiveIntensity: 0.5, roughness: 0.5 });
      this.materials.push(ringMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pad.x, 0.28, pad.z);
      this.root.add(ring);
    }

    // Anleger-Bojen (schwimmende Markierung an Bootsplätzen)
    const buoyGeo = new THREE.SphereGeometry(0.55, 10, 8);
    this.geometries.push(buoyGeo);
    const buoyMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x6a5200, emissiveIntensity: 0.4, roughness: 0.4 });
    const buoyMatDark = new THREE.MeshStandardMaterial({ color: 0xe8572b, emissive: 0x5a1a00, emissiveIntensity: 0.4, roughness: 0.4 });
    this.materials.push(buoyMat, buoyMatDark);
    const buoys: THREE.Mesh[] = [];
    for (const dock of DOCKS) {
      const offsets: ReadonlyArray<readonly [number, number]> =
        dock.kind === 'pier' ? [[0, 8.5], [-12, 6], [12, 6]] : [[-10, 0], [10, 0], [0, 10]];
      offsets.forEach(([ox, oz], i) => {
        const buoy = new THREE.Mesh(buoyGeo, i % 2 === 0 ? buoyMat : buoyMatDark);
        buoy.position.set(dock.x + ox, -0.18, dock.z + oz);
        buoy.scale.set(1, 0.85, 1);
        buoy.userData.baseY = -0.18;
        buoy.userData.phase = i * 1.7 + dock.x * 0.05;
        this.root.add(buoy);
        buoys.push(buoy);
      });
    }
    // Bojenliste für dezentes Wippen
    (this as unknown as { buoys: THREE.Mesh[] }).buoys = buoys;
  }

  update(timeSec: number): void {
    const buoys = (this as unknown as { buoys?: THREE.Mesh[] }).buoys;
    if (!buoys) return;
    for (const buoy of buoys) {
      const baseY = buoy.userData.baseY as number;
      const phase = buoy.userData.phase as number;
      buoy.position.y = baseY + Math.sin(timeSec * 1.4 + phase) * 0.09;
    }
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) tex.dispose();
  }
}

/** Baut einen Renn-Ring (Torus + transparenter Disk) für Boote (flach) oder Luft (senkrecht). */
export function createRaceRingVisual(cp: RaceCheckpoint, flat: boolean): RaceRingVisual {
  const group = new THREE.Group();
  const torusGeo = new THREE.TorusGeometry(cp.radius, flat ? 0.55 : 0.95, 8, 28);
  const discGeo = new THREE.CircleGeometry(cp.radius - 0.3, 24);
  const torusMat = new THREE.MeshStandardMaterial({
    color: 0x35d7ff,
    emissive: 0x1b8fb8,
    emissiveIntensity: 0.9,
    roughness: 0.35,
    metalness: 0.2,
  });
  const discMat = new THREE.MeshBasicMaterial({
    color: 0x7fe9ff,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const torus = new THREE.Mesh(torusGeo, torusMat);
  const disc = new THREE.Mesh(discGeo, discMat);
  if (flat) {
    group.rotation.x = -Math.PI / 2;
  }
  group.position.set(cp.x, flat ? 0.05 : cp.y, cp.z);
  group.add(torus, disc);
  return {
    group,
    torus,
    disc,
    setState(active: boolean, next: boolean) {
      group.visible = active;
      const color = next ? 0xffd23f : 0x35d7ff;
      torusMat.color.setHex(color);
      torusMat.emissive.setHex(next ? 0xb88a10 : 0x1b8fb8);
      torusMat.emissiveIntensity = next ? 1.3 : 0.65;
      discMat.opacity = next ? 0.2 : 0.1;
    },
    dispose() {
      torusGeo.dispose();
      discGeo.dispose();
      torusMat.dispose();
      discMat.dispose();
    },
  };
}
