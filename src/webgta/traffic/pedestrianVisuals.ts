import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Pedestrian } from './pedestrianSim';
import { PED_LOOKS } from './trafficTypes';

/**
 * Darstellung aller Fußgänger über 7 InstancedMeshes (Körper, Kopf, 2 Arme, 2 Beine, Zubehör).
 * Prozedurale Gehanimation: Beine und Arme schwingen gegenphasig, Körper wippt leicht.
 * Alltag (v8.0): Zubehör (Hund, Kinderwagen, Fahrrad, Handy, Zigarette) als eine weitere
 * InstancedMesh – kein neues Modell, nur Farbe/Größe. Umgefallene Personen liegen seitlich.
 *
 * Optik-Runde (v8.2):
 * - Detaillierte Figuren (Mittel/Hoch/Ultra): geformter Torso, Arme/Beine als Glieder mit
 *   Ellbogen/Knie, Kopf als Kugel mit Gesichts-/Haar-Textur, Kleidung mit Farbmuster
 *   (Streifen, Saum, Kragen) über Vertex-Farben × Instanzfarbe, 3 Körperbau-Varianten.
 * - Niedrig: weiter die einfachen Kastenformen (gleiche Dreieckszahl wie vorher), nur
 *   aktive Instanzen werden gezeichnet (mesh.count statt MAX_PEDS).
 * - Die Zahl der InstancedMeshes (Draw Calls) bleibt gleich (7).
 */

const MAX_PEDS = 110;

const ACCESSORY_BIKE = 0x2a2d33;
const ACCESSORY_STROLLER = 0xb5452c;
const ACCESSORY_DOG = 0x8a6a42;
const ACCESSORY_PHONE = 0xdfe8f5;
const ACCESSORY_CIG = 0xff7a2a;

let faceTextureCache: THREE.CanvasTexture | null = null;

/** Gesichts- und Haar-Textur für den Kopf (selbst gezeichnet, CC0). */
function getFaceTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (faceTextureCache) return faceTextureCache;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // Hautbasis (fast weiß; die Hautfarbe kommt je Person über instanceColor).
  ctx.fillStyle = '#f4e9dd';
  ctx.fillRect(0, 0, 256, 128);
  // Hals-/Rückseitenbereich leicht abdunkeln.
  ctx.fillStyle = '#e9dccf';
  ctx.fillRect(0, 96, 256, 32);
  // Haare: oben, hinten und an den Seiten (vorn bleibt das Gesicht frei).
  const hair = '#6b5546';
  ctx.fillStyle = hair;
  ctx.fillRect(0, 0, 256, 54);
  ctx.fillRect(0, 0, 34, 90);
  ctx.fillRect(98, 0, 158, 92);
  // Fransen an der Stirn (unruhige Haarlinie).
  ctx.fillRect(36, 30, 14, 10);
  ctx.fillRect(54, 32, 16, 8);
  ctx.fillRect(74, 30, 18, 10);
  // Haarsträhnen.
  ctx.strokeStyle = 'rgba(48,34,24,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i += 1) {
    const x = (i * 37) % 256;
    const y = (i * 13) % 70;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 5, y + 16);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(168,140,110,0.35)';
  for (let i = 0; i < 16; i += 1) {
    const x = (i * 53 + 11) % 256;
    const y = (i * 17 + 4) % 58;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 4, y + 12);
    ctx.stroke();
  }
  // Ohren.
  ctx.fillStyle = '#eedfd0';
  ctx.beginPath();
  ctx.ellipse(30, 66, 6, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(99, 66, 6, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  // Gesichtsfenster vorn (Mitte u = 0.25 → x ≈ 64).
  const cx = 64;
  // Wangen-Schattierung.
  ctx.fillStyle = 'rgba(214,176,152,0.45)';
  ctx.beginPath();
  ctx.ellipse(cx - 14, 74, 7, 5, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 14, 74, 7, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Augenbrauen.
  ctx.strokeStyle = '#4b3526';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 19, 50);
  ctx.lineTo(cx - 7, 48);
  ctx.moveTo(cx + 7, 48);
  ctx.lineTo(cx + 19, 50);
  ctx.stroke();
  // Augen (Weiß, Iris, Pupille, Lid).
  for (const side of [-1, 1]) {
    const ex = cx + side * 13;
    ctx.fillStyle = '#fbf6ee';
    ctx.beginPath();
    ctx.ellipse(ex, 59, 6.4, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a3222';
    ctx.beginPath();
    ctx.arc(ex, 59.4, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#120e0b';
    ctx.beginPath();
    ctx.arc(ex, 59.4, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a2a1e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ex - 6.6, 57.4);
    ctx.lineTo(ex + 6.6, 57.4);
    ctx.stroke();
  }
  // Nase.
  ctx.strokeStyle = 'rgba(196,164,140,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 1, 62);
  ctx.lineTo(cx - 2, 73);
  ctx.lineTo(cx + 2, 74);
  ctx.stroke();
  // Mund.
  ctx.strokeStyle = '#9c5a52';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 10, 84);
  ctx.quadraticCurveTo(cx, 89, cx + 10, 84);
  ctx.stroke();
  ctx.fillStyle = 'rgba(156,90,82,0.5)';
  ctx.beginPath();
  ctx.moveTo(cx - 10, 84);
  ctx.quadraticCurveTo(cx, 92, cx + 10, 84);
  ctx.quadraticCurveTo(cx, 86.5, cx - 10, 84);
  ctx.fill();
  faceTextureCache = new THREE.CanvasTexture(canvas);
  faceTextureCache.colorSpace = THREE.SRGBColorSpace;
  faceTextureCache.anisotropy = 4;
  faceTextureCache.needsUpdate = true;
  return faceTextureCache;
}

function toFlat(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.index) return geo;
  const out = geo.toNonIndexed();
  geo.dispose();
  return out;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 1) return parts[0]!;
  const flat = parts.map(toFlat);
  const merged = mergeGeometries(flat, false);
  for (const part of flat) part.dispose();
  return merged ?? new THREE.BufferGeometry();
}

/** Vertex-Farbe aus einer Funktion (x, y, z) → RGB-Multiplikator. */
function colorBy(geo: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => [number, number, number]): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    const [r, g, b] = fn(pos.getX(i), pos.getY(i), pos.getZ(i));
    arr[i * 3] = r;
    arr[i * 3 + 1] = g;
    arr[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function constantColor(geo: THREE.BufferGeometry, r: number, g: number, b: number): THREE.BufferGeometry {
  return colorBy(geo, () => [r, g, b]);
}

function constantUv(geo: THREE.BufferGeometry, u: number, v: number): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, u, v);
    uv.needsUpdate = true;
  }
  return geo;
}

/** Detaillierter Torso: elliptischer Körper mit Streifenmuster, Saum und Kragen. */
function buildTorsoDetailed(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.215, 0.16, 0.58, 12, 1, false);
  geo.scale(1, 1, 0.62);
  geo.translate(0, 1.15, 0);
  return colorBy(geo, (x, y, z) => {
    const ang = Math.atan2(x / 0.215, z / (0.215 * 0.62));
    const stripe = Math.sin(ang * 6) > 0.25 ? 0.68 : 1;
    let v = stripe;
    if (y < 0.94) v *= 0.55; // Saum / Gürtel
    else if (y > 1.39) v *= 0.5; // Kragen
    return [v, v, v];
  });
}

/** Detaillierter Kopf: Kugel mit Gesichts-Textur, Hals mit Haut-UV. */
function buildHeadDetailed(): THREE.BufferGeometry {
  const skull = new THREE.SphereGeometry(0.115, 10, 8);
  skull.scale(0.95, 1.1, 1.0);
  skull.translate(0, 1.63, 0);
  const neck = new THREE.CylinderGeometry(0.052, 0.06, 0.14, 6, 1, false);
  neck.translate(0, 1.47, 0);
  constantUv(neck, 0.5, 0.14);
  // Kinn leicht nach vorn/unten (Kieferform).
  const jaw = new THREE.SphereGeometry(0.085, 8, 5);
  jaw.scale(1.0, 0.72, 0.95);
  jaw.translate(0, 1.555, 0.022);
  constantUv(jaw, 0.5, 0.14);
  return mergeParts([skull, neck, jaw]);
}

/** Detaillierter Arm (Ursprung Schulter): Oberarm, Ellbogen, Unterarm, Hand. */
function buildArmDetailed(): THREE.BufferGeometry {
  const upper = new THREE.CylinderGeometry(0.055, 0.05, 0.28, 6, 1, false);
  upper.translate(0, -0.14, 0);
  colorBy(upper, (_x, y) => {
    const band = y < -0.2 && y > -0.12 ? 0.7 : 1;
    return [band, band, band];
  });
  const elbow = new THREE.SphereGeometry(0.052, 5, 3);
  elbow.translate(0, -0.28, 0);
  constantColor(elbow, 0.85, 0.85, 0.85);
  const fore = new THREE.CylinderGeometry(0.048, 0.04, 0.26, 6, 1, false);
  fore.rotateX(-0.32);
  fore.translate(0, -0.41, 0.035);
  colorBy(fore, (_x, y) => {
    const cuff = y < -0.5 ? 0.55 : 0.95;
    return [cuff, cuff, cuff];
  });
  const hand = new THREE.SphereGeometry(0.046, 5, 3);
  hand.scale(0.85, 1.15, 0.8);
  hand.translate(0, -0.56, 0.085);
  constantColor(hand, 0.9, 0.9, 0.9);
  return mergeParts([upper, elbow, fore, hand]);
}

/** Detailliertes Bein (Ursprung Hüfte): Oberschenkel, Knie, Unterschenkel, Schuh. */
function buildLegDetailed(): THREE.BufferGeometry {
  const thigh = new THREE.CylinderGeometry(0.082, 0.07, 0.42, 7, 1, false);
  thigh.translate(0, -0.21, 0);
  constantColor(thigh, 1, 1, 1);
  const knee = new THREE.SphereGeometry(0.067, 5, 3);
  knee.translate(0, -0.42, 0.008);
  constantColor(knee, 0.85, 0.85, 0.85);
  const shin = new THREE.CylinderGeometry(0.06, 0.048, 0.42, 6, 1, false);
  shin.rotateX(0.08);
  shin.translate(0, -0.63, 0.018);
  constantColor(shin, 0.9, 0.9, 0.9);
  const shoe = new THREE.BoxGeometry(0.11, 0.085, 0.26);
  shoe.translate(0, -0.845, 0.06);
  constantColor(shoe, 0.16, 0.16, 0.16);
  return mergeParts([thigh, knee, shin, shoe]);
}

// Niedrig-Geometrien: gleiche Kastenformen und Dreieckszahlen wie vor v8.2.
function buildTorsoLow(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.36, 0.56, 0.24);
  geo.translate(0, 1.14, 0);
  return constantColor(geo, 1, 1, 1);
}

function buildHeadLow(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.24, 0.26, 0.24);
  geo.translate(0, 1.6, 0);
  return constantUv(geo, 0.5, 0.14);
}

function buildLimbLow(w: number, h: number, d: number, offsetY: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(0, offsetY, 0);
  return constantColor(geo, 1, 1, 1);
}

export class PedestrianVisuals {
  readonly root = new THREE.Group();
  private readonly torso: THREE.InstancedMesh;
  private readonly head: THREE.InstancedMesh;
  private readonly armL: THREE.InstancedMesh;
  private readonly armR: THREE.InstancedMesh;
  private readonly legL: THREE.InstancedMesh;
  private readonly legR: THREE.InstancedMesh;
  private readonly accessory: THREE.InstancedMesh;
  private readonly clothMat: THREE.MeshStandardMaterial;
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly accessoryMat: THREE.MeshStandardMaterial;
  private readonly lowGeos: THREE.BufferGeometry[];
  private readonly highGeos: THREE.BufferGeometry[];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly lastLookSerial = new Int32Array(MAX_PEDS);
  private readonly prevCounts = new Int32Array(7);
  private readonly rootM = new THREE.Matrix4();
  private readonly partM = new THREE.Matrix4();
  private readonly localM = new THREE.Matrix4();
  private readonly limbM = new THREE.Matrix4();
  private readonly rotM = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();
  private detailed = true;
  private shadows = false;
  private disposed = false;

  constructor() {
    this.root.name = 'PedestrianVisuals';
    const faceTex = getFaceTexture();
    this.clothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.25 });
    this.skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: faceTex, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.3 });
    this.accessoryMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.3 });
    this.materials.push(this.clothMat, this.skinMat, this.accessoryMat);

    const torsoHigh = buildTorsoDetailed();
    const headHigh = buildHeadDetailed();
    const armHigh = buildArmDetailed();
    const legHigh = buildLegDetailed();
    const torsoLow = buildTorsoLow();
    const headLow = buildHeadLow();
    const armLow = buildLimbLow(0.1, 0.56, 0.12, -0.28);
    const legLow = buildLimbLow(0.14, 0.86, 0.16, -0.43);
    this.highGeos = [torsoHigh, headHigh, armHigh, armHigh, legHigh, legHigh];
    this.lowGeos = [torsoLow, headLow, armLow, armLow, legLow, legLow];
    this.geometries.push(...this.highGeos, ...this.lowGeos);

    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geo, mat, MAX_PEDS);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // instanceColor von Anfang an anlegen (sonst kein Farb-Update vor dem ersten Render).
      mesh.setColorAt(0, this.tmpColor.setRGB(1, 1, 1));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.root.add(mesh);
      return mesh;
    };

    this.torso = mk(torsoHigh, this.clothMat, 'PedTorso');
    this.head = mk(headHigh, this.skinMat, 'PedHead');
    this.armL = mk(armHigh, this.clothMat, 'PedArmL');
    this.armR = mk(armHigh, this.clothMat, 'PedArmR');
    this.legL = mk(legHigh, this.clothMat, 'PedLegL');
    this.legR = mk(legHigh, this.clothMat, 'PedLegR');
    // Zubehör: Einheitswürfel, pro Instanz skaliert/positioniert (Hund, Kinderwagen, Rad, Handy, Kippe).
    const accGeo = new THREE.BoxGeometry(1, 1, 1);
    this.geometries.push(accGeo);
    this.accessory = new THREE.InstancedMesh(accGeo, this.accessoryMat, MAX_PEDS);
    this.accessory.name = 'PedAccessory';
    this.accessory.frustumCulled = false;
    this.accessory.count = 0;
    this.accessory.visible = false;
    this.accessory.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.accessory.setColorAt(0, this.tmpColor.setRGB(1, 1, 1));
    if (this.accessory.instanceColor) this.accessory.instanceColor.needsUpdate = true;
    this.root.add(this.accessory);
  }

  private get bodyMeshes(): THREE.InstancedMesh[] {
    return [this.torso, this.head, this.armL, this.armR, this.legL, this.legR];
  }

  /** Detailstufe umschalten: false = Niedrig (Kastenformen, kein Umgebungslicht). */
  setDetail(detailed: boolean): void {
    if (this.disposed || this.detailed === detailed) return;
    this.detailed = detailed;
    const geos = detailed ? this.highGeos : this.lowGeos;
    const meshes = this.bodyMeshes;
    for (let i = 0; i < meshes.length; i += 1) meshes[i]!.geometry = geos[i]!;
    this.applyLook();
  }

  private applyLook(): void {
    const low = !this.detailed;
    this.clothMat.envMapIntensity = low ? 0 : 0.25;
    this.skinMat.envMapIntensity = low ? 0 : 0.3;
    this.accessoryMat.envMapIntensity = low ? 0 : 0.3;
    this.clothMat.roughness = low ? 0.9 : 0.86;
    this.skinMat.roughness = low ? 0.8 : 0.62;
  }

  setShadows(shadows: boolean): void {
    if (this.shadows === shadows) return;
    this.shadows = shadows;
    for (const mesh of [...this.bodyMeshes, this.accessory]) {
      mesh.castShadow = shadows;
    }
  }

  private setColor(mesh: THREE.InstancedMesh, index: number, color: number): void {
    this.tmpColor.setHex(color);
    mesh.setColorAt(index, this.tmpColor);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private composeLimb(root: THREE.Matrix4, ox: number, oy: number, oz: number, rotX: number, out: THREE.Matrix4): void {
    this.localM.makeTranslation(ox, oy, oz);
    if (rotX !== 0) {
      this.rotM.makeRotationX(rotX);
      this.localM.multiply(this.rotM);
    }
    out.multiplyMatrices(root, this.localM);
  }

  private composeBox(
    root: THREE.Matrix4,
    ox: number,
    oy: number,
    oz: number,
    sx: number,
    sy: number,
    sz: number,
    out: THREE.Matrix4,
  ): void {
    this.localM.makeTranslation(ox, oy, oz);
    this.rotM.makeScale(sx, sy, sz);
    this.localM.multiply(this.rotM);
    out.multiplyMatrices(root, this.localM);
  }

  update(peds: readonly Pedestrian[], focusX: number, focusZ: number, drawDistance: number): void {
    if (this.disposed) return;
    const maxSq = drawDistance * drawDistance;
    const counts = [0, 0, 0, 0, 0, 0, 0];
    const meshes = [this.torso, this.head, this.armL, this.armR, this.legL, this.legR, this.accessory];

    for (let i = 0; i < peds.length; i += 1) {
      const ped = peds[i]!;
      const idx = ped.slot;
      if (!ped.active || ped.state === 'inside') {
        // Look-Zustand zurücksetzen, damit ein neuer Ped auf dem Slot neu eingefärbt wird.
        if (!ped.active) this.lastLookSerial[idx] = 0;
        continue;
      }
      const dx = ped.x - focusX;
      const dz = ped.z - focusZ;
      if (dx * dx + dz * dz > maxSq) continue;

      // Farben bei neuem Look setzen.
      if (this.lastLookSerial[idx] !== ped.lookSerial) {
        this.lastLookSerial[idx] = ped.lookSerial;
        const look = PED_LOOKS[ped.lookIndex % PED_LOOKS.length]!;
        this.setColor(this.torso, idx, look.top);
        this.setColor(this.head, idx, look.skin);
        this.setColor(this.armL, idx, look.top);
        this.setColor(this.armR, idx, look.top);
        this.setColor(this.legL, idx, look.bottom);
        this.setColor(this.legR, idx, look.bottom);
      }
      const look = PED_LOOKS[ped.lookIndex % PED_LOOKS.length]!;
      const sizeMul = Number.isFinite(ped.sizeMul) && ped.sizeMul > 0 ? ped.sizeMul : 1;
      const scale = look.height * sizeMul;
      // Drei Körperbau-Varianten (schmal, normal, kräftig) je nach Look.
      const buildIdx = sizeMul < 0.9 ? 1 : ped.lookIndex % 3;
      const build = buildIdx === 0 ? 0.93 : buildIdx === 2 ? 1.07 : 1.0;

      // Wurzelmatrix: Position + Blickrichtung; umgefallen → liegt auf dem Boden.
      const bob = ped.state === 'down' ? 0 : Math.abs(Math.sin(ped.phase)) * 0.03;
      this.partM.makeRotationY(ped.heading);
      if (ped.state === 'down') {
        this.rotM.makeRotationX(-Math.PI * 0.5);
        this.partM.multiply(this.rotM);
        this.rootM.makeTranslation(ped.x, 0.22, ped.z);
        this.rootM.multiply(this.partM);
        this.localM.makeScale(scale * build, scale, scale * build);
        this.rootM.multiply(this.localM);
      } else {
        this.rootM.makeTranslation(ped.x, bob, ped.z);
        this.rootM.multiply(this.partM);
        this.localM.makeScale(scale * build, scale, scale * build);
        this.rootM.multiply(this.localM);
      }

      const moving =
        ped.speed > 0.1 && (ped.state === 'walk' || ped.state === 'flee' || ped.state === 'return' || ped.state === 'enter');
      const amp = ped.state === 'flee' ? 0.95 : ped.state === 'return' || ped.state === 'enter' ? 0.7 : 0.55;
      const swing = moving ? Math.sin(ped.phase) * amp : 0;
      const armAmp = ped.state === 'flee' ? 1.0 : 0.7;
      const pose = ped.pose;
      const raising =
        pose === 'selfie' || pose === 'film' || pose === 'phone' ? -2.15 : pose === 'smoke' ? -1.8 : 0;
      const raisedRight = raising !== 0;
      const leftArmRot = raisedRight ? -swing * armAmp * 0.2 : -swing * armAmp;
      const rightArmRot = raisedRight ? raising + Math.sin(ped.phase * 0.8 + idx) * 0.06 : swing * armAmp;

      // Torso
      this.torso.setMatrixAt(counts[0]!, this.rootM);
      counts[0] = counts[0]! + 1;
      // Kopf (leichtes Nicken beim Laufen)
      const nod = moving ? Math.sin(ped.phase * 2) * 0.035 : 0;
      this.composeLimb(this.rootM, 0, 0, 0, nod, this.limbM);
      this.head.setMatrixAt(counts[1]!, this.limbM);
      counts[1] = counts[1]! + 1;
      // Arme (gegenphasig zu den Beinen; bei Selfie/Handy/Kippe rechts hoch)
      this.composeLimb(this.rootM, -0.24, 1.4, 0, leftArmRot, this.limbM);
      this.armL.setMatrixAt(counts[2]!, this.limbM);
      counts[2] = counts[2]! + 1;
      this.composeLimb(this.rootM, 0.24, 1.4, 0, rightArmRot, this.limbM);
      this.armR.setMatrixAt(counts[3]!, this.limbM);
      counts[3] = counts[3]! + 1;
      // Beine
      this.composeLimb(this.rootM, -0.1, 0.88, 0, swing, this.limbM);
      this.legL.setMatrixAt(counts[4]!, this.limbM);
      counts[4] = counts[4]! + 1;
      this.composeLimb(this.rootM, 0.1, 0.88, 0, -swing, this.limbM);
      this.legR.setMatrixAt(counts[5]!, this.limbM);
      counts[5] = counts[5]! + 1;

      // Zubehör: immer nur ein Teil pro Person (Handy/Kippe in der Hand haben Vorrang).
      let drawAcc = false;
      let accColor = ACCESSORY_PHONE;
      let ax = 0;
      let ay = 0;
      let az = 0;
      let asx = 0;
      let asy = 0;
      let asz = 0;
      if (pose === 'selfie') {
        drawAcc = true;
        accColor = ACCESSORY_PHONE;
        ax = 0.22;
        ay = 1.72;
        az = 0.28;
        asx = 0.09;
        asy = 0.15;
        asz = 0.03;
      } else if (pose === 'film' || pose === 'phone') {
        drawAcc = true;
        accColor = ACCESSORY_PHONE;
        ax = 0.26;
        ay = 1.55;
        az = 0.32;
        asx = 0.09;
        asy = 0.15;
        asz = 0.03;
      } else if (pose === 'smoke') {
        drawAcc = true;
        accColor = ACCESSORY_CIG;
        ax = 0.08;
        ay = 1.56;
        az = 0.16;
        asx = 0.025;
        asy = 0.025;
        asz = 0.09;
      } else if (ped.hasBike) {
        drawAcc = true;
        accColor = ACCESSORY_BIKE;
        ax = 0;
        ay = 0.5;
        az = 0.05;
        asx = 0.12;
        asy = 0.62;
        asz = 1.55;
      } else if (ped.hasStroller) {
        drawAcc = true;
        accColor = ACCESSORY_STROLLER;
        ax = 0.36;
        ay = 0.52;
        az = 0.52;
        asx = 0.42;
        asy = 0.72;
        asz = 0.55;
      } else if (ped.hasDog) {
        drawAcc = true;
        accColor = ACCESSORY_DOG;
        ax = 0.5;
        ay = 0.26;
        az = 0.62;
        asx = 0.24;
        asy = 0.34;
        asz = 0.58;
      }
      if (drawAcc) {
        const accIndex = counts[6]!;
        this.composeBox(this.rootM, ax, ay, az, asx, asy, asz, this.limbM);
        this.accessory.setMatrixAt(accIndex, this.limbM);
        this.setColor(this.accessory, accIndex, accColor);
        counts[6] = accIndex + 1;
      }
    }

    // Nur aktive Instanzen zeichnen (spart Dreiecke auf allen Stufen).
    for (let m = 0; m < 7; m += 1) {
      const mesh = meshes[m]!;
      const count = counts[m]!;
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0 || this.prevCounts[m]! > 0) {
        mesh.instanceMatrix.needsUpdate = true;
      }
      this.prevCounts[m] = count;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    for (const mesh of [this.torso, this.head, this.armL, this.armR, this.legL, this.legR, this.accessory]) {
      mesh.dispose();
    }
    for (const geo of this.geometries) geo.dispose();
    this.geometries.length = 0;
    for (const mat of this.materials) mat.dispose();
    this.materials.length = 0;
    this.root.clear();
  }
}
