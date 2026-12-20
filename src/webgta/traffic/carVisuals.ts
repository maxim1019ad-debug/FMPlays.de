import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getTrafficPlateAtlas } from '../vehicle/carTextures';
import type { RealCarGeometry } from './carModelLoader';
import { buildDetailedCarParts, type CarPartGeometries } from './carShapes';
import type { NpcCar } from './trafficSim';
import { TRAFFIC_CAR_KINDS, TRAFFIC_CAR_SPECS, type TrafficCarKind } from './trafficTypes';

/**
 * Darstellung der NPC-Autos mit zwei LOD-Stufen, Instancing in beiden Stufen und
 * zwei Detailstufen (Niedrig = einfache Kastenform, Mittel/Hoch/Ultra = detaillierte Formen):
 * - Nah (< carFarLod): je Fahrzeugart gebündelte InstancedMeshes (Lack, Glas, dunkle Anbauteile,
 *   Räder, Scheinwerfer, Rücklichter, Bremslicht, Details/Fahrer, Taxischild). Jedes Teil ist
 *   eine verschmolzene Geometrie; die Lackfarbe kommt je Instanz (instanceColor), die Räder
 *   drehen sich über die Instanzmatrix.
 * - Fern: ein einziges zusammengeführtes Low-Mesh je Fahrzeugart (Karosserie + Kabine),
 *   Farbe je Instanz, ohne eigenen Schatten-Draw-Call.
 * - Auf Niedrig bleiben Draw Calls und Dreiecke wie vorher (Kasten-Geometrien); die
 *   detaillierten Formen (carShapes.ts) laufen erst ab Mittel.
 * - Materialien: Lack mit Klarlack/Reflexion (Hoch/Ultra mit HDRI, Niedrig matt ohne
 *   Reflexion), Glas transparent (Niedrig opak), Gummi matt, Chrom über Vertex-Farben.
 * Es wird pro Frame nichts neu erzeugt.
 */

const MAX_CARS = 84;

interface KindParts {
  body: THREE.InstancedMesh;
  glass: THREE.InstancedMesh;
  dark: THREE.InstancedMesh;
  wheels: THREE.InstancedMesh;
  head: THREE.InstancedMesh;
  tail: THREE.InstancedMesh;
  /** Zusätzliche helle Bremslicht-Overlays (nur für Autos, die gerade bremsen). */
  brake: THREE.InstancedMesh;
  /** Details/Fahrer (Chrom, Nummernschild, Innenraum-Silhouette) hinter der Scheibe. */
  driver: THREE.InstancedMesh;
  sign: THREE.InstancedMesh | null;
}

interface KindCounts {
  body: number;
  glass: number;
  dark: number;
  wheels: number;
  head: number;
  tail: number;
  brake: number;
  driver: number;
  sign: number;
}

interface WheelOffset {
  x: number;
  y: number;
  z: number;
}

interface KindVisual {
  kind: TrafficCarKind;
  wheelRadius: number;
  parts: KindParts;
  counts: KindCounts;
  wheelOffsets: WheelOffset[];
  farMesh: THREE.InstancedMesh;
  farGeometry: THREE.BufferGeometry;
  lowGeos: CarPartGeometries;
  highGeos: CarPartGeometries;
  modelParts: Pick<CarPartGeometries, 'body' | 'glass' | 'dark' | 'wheels'> | null;
  geometries: THREE.BufferGeometry[];
  farCount: number;
}

/** Box mit Verschiebung als eigenständige Geometrie (für Verschmelzen). */
function translatedBox(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, y, z);
  return geo;
}

function mergeOrFirst(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BufferGeometry();
  if (parts.length === 1) return parts[0]!;
  const merged = mergeGeometries(parts, false);
  if (merged) {
    for (const part of parts) part.dispose();
    return merged;
  }
  for (let i = 1; i < parts.length; i += 1) parts[i]!.dispose();
  return parts[0]!;
}

/** Fügt eine einheitliche Vertex-Farbe hinzu (für Materialien mit vertexColors). */
function withColor(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const count = geo.getAttribute('position').count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Setzt alle UVs auf einen festen Punkt (weißer Bereich des Detail-Atlasses). */
function withWhiteUv(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, 0.03, 0.5);
    uv.needsUpdate = true;
  }
  return geo;
}

function makeInstanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  capacity: number,
  name: string,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // instanceColor von Anfang an anlegen (sonst kein Farb-Update vor dem ersten Render).
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}

export class CarVisuals {
  readonly root = new THREE.Group();
  private readonly kinds = new Map<TrafficCarKind, KindVisual>();
  private readonly kindList: KindVisual[] = [];
  private readonly glassMat: THREE.MeshStandardMaterial;
  private readonly wheelMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly headMat: THREE.MeshStandardMaterial;
  private readonly tailMat: THREE.MeshStandardMaterial;
  private readonly brakeMat: THREE.MeshStandardMaterial;
  private readonly signMat: THREE.MeshStandardMaterial;
  private readonly driverMat: THREE.MeshStandardMaterial;
  private readonly paintMat: THREE.MeshPhysicalMaterial;
  private readonly farMat: THREE.MeshStandardMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly wheelLocal = new THREE.Matrix4();
  private readonly wheelWorld = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();
  private readonly lastNear = new Uint8Array(MAX_CARS);
  private reflectionScale = 1;
  private detailed = true;
  private shadows = false;
  private disposed = false;

  constructor() {
    this.root.name = 'TrafficCarVisuals';
    const hasCanvas = typeof document !== 'undefined';
    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0x16222c,
      metalness: 0.25,
      roughness: 0.07,
      envMapIntensity: 2.0,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.25,
    });
    this.wheelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.35,
      envMapIntensity: 0.9,
    });
    this.headMat = new THREE.MeshStandardMaterial({
      color: 0xfff2d0,
      emissive: new THREE.Color(0xfff0c8),
      emissiveIntensity: 1.7,
      roughness: 0.25,
      metalness: 0.1,
    });
    this.tailMat = new THREE.MeshStandardMaterial({
      color: 0x520808,
      emissive: new THREE.Color(0xff2014),
      emissiveIntensity: 1.3,
      roughness: 0.3,
    });
    this.brakeMat = new THREE.MeshStandardMaterial({
      color: 0xff3a24,
      emissive: new THREE.Color(0xff2412),
      emissiveIntensity: 4.2,
      roughness: 0.25,
    });
    this.signMat = new THREE.MeshStandardMaterial({
      color: 0xe8c24a,
      emissive: new THREE.Color(0xffc94a),
      emissiveIntensity: 0.9,
      roughness: 0.4,
    });
    // Lack: Klarlack + Reflexion (HDRI auf Mittel/Hoch/Ultra, auf Niedrig matt ohne Reflexion).
    this.paintMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.5,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.5,
    });
    // Details: Chrom, Nummernschild (Atlas), Innenraum-Silhouette.
    this.driverMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: hasCanvas ? getTrafficPlateAtlas() : null,
      roughness: 0.32,
      metalness: 0.5,
      envMapIntensity: 1.3,
    });
    this.farMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.32, envMapIntensity: 1.1 });

    for (const kind of TRAFFIC_CAR_KINDS) {
      const kv = this.buildKind(kind);
      this.kinds.set(kind, kv);
      this.kindList.push(kv);
    }
    this.applyGeometrySet();
    this.applyLook();
  }

  /** Motorrad-Verkehr: schmaler Rahmen, zwei Räder, aufrechter Fahrer (Niedrig-Geometrie). */
  private buildMotorcycleKind(kind: TrafficCarKind): KindVisual {
    const spec = TRAFFIC_CAR_SPECS[kind];
    const L = spec.length;
    const W = spec.width;
    const H = spec.height;
    const radius = 0.3;
    const bodyParts = [
      translatedBox(W * 0.62, H * 0.2, L * 0.32, 0, H * 0.56, L * 0.08),
      translatedBox(W * 0.4, H * 0.1, L * 0.3, 0, H * 0.64, -L * 0.2),
      translatedBox(W * 0.36, 0.07, L * 0.2, 0, 0.52, L * 0.36),
    ];
    const glassParts = [translatedBox(W * 0.52, H * 0.16, 0.04, 0, H * 0.84, L * 0.3)];
    const darkParts = [
      translatedBox(W * 0.3, H * 0.3, L * 0.55, 0, H * 0.42, 0),
      translatedBox(0.07, H * 0.56, 0.07, 0, H * 0.54, L * 0.36),
      translatedBox(W + 0.26, 0.04, 0.05, 0, H * 0.88, L * 0.3),
      translatedBox(0.09, 0.09, L * 0.42, W * 0.32, 0.3, -L * 0.16),
    ];
    const headParts = [translatedBox(0.15, 0.13, 0.07, 0, H * 0.72, L * 0.47)];
    const tailParts = [translatedBox(0.11, 0.06, 0.05, 0, H * 0.64, -L * 0.49)];
    const brakeParts = [translatedBox(0.13, 0.08, 0.06, 0, H * 0.64, -L * 0.5)];
    const driverParts = [
      translatedBox(0.34, 0.46, 0.22, 0, H * 0.8, -L * 0.06),
      translatedBox(0.22, 0.22, 0.22, 0, H * 0.8 + 0.34, -L * 0.04),
      translatedBox(0.62, 0.08, 0.08, 0, H * 0.86, L * 0.16),
    ];
    const bodyGeo = mergeOrFirst(bodyParts);
    const glassGeo = mergeOrFirst(glassParts);
    const darkGeo = withColor(mergeOrFirst(darkParts), 0x14161a);
    const headGeo = mergeOrFirst(headParts);
    const tailGeo = mergeOrFirst(tailParts);
    const brakeGeo = mergeOrFirst(brakeParts);
    const driverGeo = withWhiteUv(withColor(mergeOrFirst(driverParts), 0x1c2028));
    const wheelGeo = new THREE.CylinderGeometry(radius, radius, 0.16, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    withColor(wheelGeo, 0x101114);
    const farParts = [
      translatedBox(W * 0.7, H * 0.42, L * 0.96, 0, 0.34 + H * 0.21, 0),
      translatedBox(0.26, 0.55, 0.22, 0, H * 0.82, -L * 0.06),
    ];
    const farGeometry = mergeOrFirst(farParts);
    const lowGeos: CarPartGeometries = { body: bodyGeo, glass: glassGeo, dark: darkGeo, wheels: wheelGeo, head: headGeo, tail: tailGeo, brake: brakeGeo, driver: driverGeo, sign: null };
    const highGeos = buildDetailedCarParts(kind, spec, radius);
    const geometries: THREE.BufferGeometry[] = [
      bodyGeo, glassGeo, darkGeo, headGeo, tailGeo, brakeGeo, wheelGeo, driverGeo, farGeometry,
      highGeos.body, highGeos.glass, highGeos.dark, highGeos.wheels, highGeos.head, highGeos.tail, highGeos.brake, highGeos.driver,
    ];
    const parts: KindParts = {
      body: makeInstanced(bodyGeo, this.paintMat, MAX_CARS, `NpcBody_${kind}`),
      glass: makeInstanced(glassGeo, this.glassMat, MAX_CARS, `NpcGlass_${kind}`),
      dark: makeInstanced(darkGeo, this.trimMat, MAX_CARS, `NpcDark_${kind}`),
      wheels: makeInstanced(wheelGeo, this.wheelMat, MAX_CARS * 2, `NpcWheels_${kind}`),
      head: makeInstanced(headGeo, this.headMat, MAX_CARS, `NpcHead_${kind}`),
      tail: makeInstanced(tailGeo, this.tailMat, MAX_CARS, `NpcTail_${kind}`),
      brake: makeInstanced(brakeGeo, this.brakeMat, MAX_CARS, `NpcBrake_${kind}`),
      driver: makeInstanced(driverGeo, this.driverMat, MAX_CARS, `NpcDriver_${kind}`),
      sign: null,
    };
    this.root.add(parts.body, parts.glass, parts.dark, parts.wheels, parts.head, parts.tail, parts.brake, parts.driver);
    const farMesh = makeInstanced(farGeometry, this.farMat, MAX_CARS, `FarCars_${kind}`);
    farMesh.castShadow = false;
    this.root.add(farMesh);
    return {
      kind,
      wheelRadius: radius,
      parts,
      counts: { body: 0, glass: 0, dark: 0, wheels: 0, head: 0, tail: 0, brake: 0, driver: 0, sign: 0 },
      wheelOffsets: [
        { x: 0, y: radius, z: spec.wheelBase * 0.5 },
        { x: 0, y: radius, z: -spec.wheelBase * 0.5 },
      ],
      farMesh,
      farGeometry,
      lowGeos,
      highGeos,
      modelParts: null,
      geometries,
      farCount: 0,
    };
  }

  private buildKind(kind: TrafficCarKind): KindVisual {
    if (kind === 'motorcycle' || kind === 'lightBike' || kind === 'tourer') return this.buildMotorcycleKind(kind);
    const spec = TRAFFIC_CAR_SPECS[kind];
    const L = spec.length;
    const W = spec.width;
    const H = spec.height;

    const heavyKind = kind === 'truck' || kind === 'boxtruck' || kind === 'bus' || kind === 'coach' || kind === 'garbage' || kind === 'tipper' || kind === 'sweeper';
    let wheelRadius = Math.max(0.3, Math.min(0.48, H * 0.21));
    if (heavyKind) wheelRadius = 0.5;
    if (kind === 'tractor') wheelRadius = 0.42;
    if (kind === 'quad') wheelRadius = 0.34;

    const isTruck = heavyKind;
    const isBusBox = kind === 'minibus' || kind === 'delivery' || kind === 'camperVan' || kind === 'midibus' || kind === 'transporter';
    const isVan = kind === 'van' || kind === 'pickup' || kind === 'delivery' || kind === 'minibus' || kind === 'offroadPickup' || kind === 'pickupCargo' || isBusBox || kind === 'estate';
    const isCoupe = kind === 'coupe' || kind === 'trackSport' || kind === 'superSport' || kind === 'muscleGT';
    const isQuad = kind === 'quad';
    const cabinFactor = kind === 'superSport' || kind === 'trackSport' ? 0.36 : kind === 'coupe' || kind === 'muscleGT' ? 0.4 : kind === 'suv' ? 0.56 : kind === 'citycar' ? 0.4 : kind === 'estate' ? 0.56 : isBusBox ? 0.76 : isTruck ? 0.2 : isVan ? 0.66 : kind === 'sport' ? 0.4 : 0.48;
    const cabinHeight = H * (isBusBox ? 0.42 : isTruck ? 0.36 : isVan ? 0.38 : kind === 'superSport' || kind === 'trackSport' ? 0.3 : 0.33);
    const bodyLowerH = H * (isTruck ? 0.34 : isQuad ? 0.36 : 0.42);
    const floor = 0.3;
    const cabinZ = isCoupe ? -L * 0.06 : kind === 'sport' ? -L * 0.07 : isBusBox ? -L * 0.02 : -L * 0.04;

    const bodyParts: THREE.BufferGeometry[] = [];
    const glassParts: THREE.BufferGeometry[] = [];
    const darkParts: THREE.BufferGeometry[] = [];
    const headParts: THREE.BufferGeometry[] = [];
    const tailParts: THREE.BufferGeometry[] = [];
    const brakeParts: THREE.BufferGeometry[] = [];

    // Unterbau / Karosserie (Niedrig-Geometrie, gleiche Kastenform wie zuvor)
    if (isTruck) {
      bodyParts.push(
        translatedBox(W * 0.94, bodyLowerH + cabinHeight * 0.5, L * 0.24, 0, floor + (bodyLowerH + cabinHeight * 0.5) * 0.5, L * 0.3),
      );
      bodyParts.push(translatedBox(W, H * 0.72, L * 0.62, 0, floor + 0.1 + H * 0.36, -L * 0.17));
      glassParts.push(
        translatedBox(W * 0.8, cabinHeight * 0.62, 0.06, 0, floor + bodyLowerH + cabinHeight * 0.45, L * 0.42),
      );
    } else if (isQuad) {
      bodyParts.push(translatedBox(W * 0.6, bodyLowerH, L * 0.86, 0, floor + bodyLowerH * 0.5, 0));
      bodyParts.push(translatedBox(W * 0.48, H * 0.16, L * 0.34, 0, floor + bodyLowerH + H * 0.05, L * 0.14));
      glassParts.push(translatedBox(W * 0.44, H * 0.2, 0.05, 0, floor + bodyLowerH + H * 0.14, L * 0.28));
      for (const side of [1, -1]) {
        for (const z of [L * 0.32, -L * 0.32]) {
          bodyParts.push(translatedBox(0.2, 0.12, L * 0.28, side * W * 0.42, floor + 0.08, z));
        }
      }
      darkParts.push(translatedBox(W * 0.7, 0.05, 0.05, 0, floor + H * 0.72, L * 0.18));
      darkParts.push(translatedBox(0.6, 0.34, 0.08, 0, floor + H * 0.52, L * 0.16));
    } else {
      bodyParts.push(translatedBox(W, bodyLowerH, L * 0.96, 0, floor + bodyLowerH * 0.5, 0));
      const cabinLen = L * cabinFactor;
      const cabinY = floor + bodyLowerH + cabinHeight * 0.5 - 0.02;
      glassParts.push(translatedBox(W * 0.82, cabinHeight, cabinLen, 0, cabinY, cabinZ));
      bodyParts.push(translatedBox(W * 0.76, H * 0.07, cabinLen * 0.84, 0, cabinY + cabinHeight * 0.5, cabinZ));
      if (isBusBox) {
        bodyParts.push(translatedBox(W * 0.98, H * 0.2, L * 0.95, 0, cabinY + cabinHeight * 0.5 + H * 0.03, -L * 0.01));
        darkParts.push(translatedBox(0.03, H * 0.42, L * 0.1, W * 0.5 + 0.005, floor + H * 0.46, L * 0.04));
        darkParts.push(translatedBox(0.03, H * 0.42, L * 0.1, -(W * 0.5 + 0.005), floor + H * 0.46, L * 0.04));
      }
      if (kind === 'midibus') {
        glassParts.push(translatedBox(W * 0.97, H * 0.22, L * 0.78, 0, cabinY + cabinHeight * 0.1, -L * 0.06));
      }
      if (kind === 'camperVan') {
        bodyParts.push(translatedBox(W * 0.7, 0.22, L * 0.4, 0, cabinY + cabinHeight * 0.5 + H * 0.14, -L * 0.02));
        darkParts.push(translatedBox(0.06, 0.06, L * 0.5, W * 0.5, cabinY + cabinHeight * 0.5 + H * 0.06, -L * 0.02));
      }
      if (kind === 'estate') {
        for (const side of [1, -1]) darkParts.push(translatedBox(0.06, 0.05, L * 0.58, side * W * 0.34, cabinY + cabinHeight * 0.5 + H * 0.09, -L * 0.06));
        glassParts.push(translatedBox(W * 0.74, H * 0.18, 0.05, 0, cabinY, -L * 0.44));
      }
      if (isCoupe) {
        bodyParts.push(translatedBox(W * 0.82, 0.06, 0.26, 0, floor + H * 0.62, -L * 0.47));
        darkParts.push(translatedBox(0.06, H * 0.16, 0.1, W * 0.3, floor + H * 0.54, -L * 0.47));
        darkParts.push(translatedBox(0.06, H * 0.16, 0.1, -W * 0.3, floor + H * 0.54, -L * 0.47));
      }
      if (kind === 'superSport') {
        bodyParts.push(translatedBox(W * 0.9, 0.05, 0.34, 0, floor + H * 0.72, -L * 0.46));
        darkParts.push(translatedBox(0.06, H * 0.28, 0.12, W * 0.34, floor + H * 0.58, -L * 0.46));
        darkParts.push(translatedBox(0.06, H * 0.28, 0.12, -W * 0.34, floor + H * 0.58, -L * 0.46));
        darkParts.push(translatedBox(W * 0.86, 0.08, 0.3, 0, 0.34, L * 0.46));
      }
      if (kind === 'trackSport') {
        bodyParts.push(translatedBox(W * 0.9, 0.05, 0.24, 0, 0.36, L * 0.45));
        for (const side of [1, -1]) darkParts.push(translatedBox(0.05, 0.14, L * 0.2, side * (W * 0.5), floor + bodyLowerH * 0.6, -L * 0.18));
      }
      if (kind === 'muscleGT') {
        darkParts.push(translatedBox(0.62, 0.12, L * 0.2, 0, floor + bodyLowerH + 0.08, L * 0.24));
        glassParts.push(translatedBox(W * 0.84, H * 0.2, 0.05, 0, cabinY, -L * 0.42));
      }
      if (kind === 'offroadPickup') {
        darkParts.push(translatedBox(W * 0.84, 0.06, L * 0.4, 0, floor + bodyLowerH + 0.02, -L * 0.26));
        for (const side of [1, -1]) darkParts.push(translatedBox(0.06, 0.08, L * 0.4, side * W * 0.36, floor + bodyLowerH + 0.12, -L * 0.26));
        darkParts.push(translatedBox(0.16, 0.5, 0.5, 0, floor + bodyLowerH * 0.6, -L * 0.5));
      }
    }

    // Stoßstangen (dunkel)
    darkParts.push(translatedBox(W * 0.96, 0.16, 0.16, 0, 0.38, L * 0.49));
    darkParts.push(translatedBox(W * 0.96, 0.16, 0.16, 0, 0.38, -L * 0.49));

    // Scheinwerfer / Rücklichter
    const lightY = floor + bodyLowerH * 0.72;
    for (const x of [W * 0.5 - 0.3, -(W * 0.5 - 0.3)]) {
      headParts.push(translatedBox(0.32, 0.12, 0.07, x, lightY, L * 0.48));
      tailParts.push(translatedBox(0.34, 0.11, 0.07, x, lightY + 0.04, -L * 0.48));
      brakeParts.push(translatedBox(0.37, 0.13, 0.085, x, lightY + 0.04, -L * 0.485));
    }

    // Fahrer-Silhouette (Kopf + Schultern) auf der Fahrerseite hinter der Scheibe.
    const driverX = W * 0.2;
    const driverY = floor + bodyLowerH + cabinHeight * 0.42;
    const driverZ = isTruck ? L * 0.3 : isQuad ? L * 0.1 : cabinZ + L * cabinFactor * 0.1;
    const driverParts: THREE.BufferGeometry[] = [
      translatedBox(0.42, 0.3, 0.22, driverX, driverY - 0.14, driverZ),
      translatedBox(0.22, 0.22, 0.22, driverX, driverY + 0.12, driverZ),
    ];
    const driverGeo = withWhiteUv(withColor(mergeOrFirst(driverParts), 0x1c2028));

    const bodyGeo = mergeOrFirst(bodyParts);
    const glassGeo = mergeOrFirst(glassParts);
    const darkGeo = withColor(mergeOrFirst(darkParts), 0x14161a);
    const headGeo = mergeOrFirst(headParts);
    const tailGeo = mergeOrFirst(tailParts);
    const brakeGeo = mergeOrFirst(brakeParts);

    // Radgeometrie (ein Rad, wird 4× je Auto instanziert und über die Matrix gedreht).
    const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.24, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    withColor(wheelGeo, 0x101114);

    const lowGeos: CarPartGeometries = { body: bodyGeo, glass: glassGeo, dark: darkGeo, wheels: wheelGeo, head: headGeo, tail: tailGeo, brake: brakeGeo, driver: driverGeo, sign: null };
    const highGeos = buildDetailedCarParts(kind, spec, wheelRadius);
    const geometries: THREE.BufferGeometry[] = [
      bodyGeo, glassGeo, darkGeo, headGeo, tailGeo, brakeGeo, wheelGeo, driverGeo,
      highGeos.body, highGeos.glass, highGeos.dark, highGeos.wheels, highGeos.head, highGeos.tail, highGeos.brake, highGeos.driver,
    ];
    const parts: KindParts = {
      body: makeInstanced(bodyGeo, this.paintMat, MAX_CARS, `NpcBody_${kind}`),
      glass: makeInstanced(glassGeo, this.glassMat, MAX_CARS, `NpcGlass_${kind}`),
      dark: makeInstanced(darkGeo, this.trimMat, MAX_CARS, `NpcDark_${kind}`),
      wheels: makeInstanced(wheelGeo, this.wheelMat, MAX_CARS * 4, `NpcWheels_${kind}`),
      head: makeInstanced(headGeo, this.headMat, MAX_CARS, `NpcHead_${kind}`),
      tail: makeInstanced(tailGeo, this.tailMat, MAX_CARS, `NpcTail_${kind}`),
      brake: makeInstanced(brakeGeo, this.brakeMat, MAX_CARS, `NpcBrake_${kind}`),
      driver: makeInstanced(driverGeo, this.driverMat, MAX_CARS, `NpcDriver_${kind}`),
      sign: null,
    };
    this.root.add(parts.body, parts.glass, parts.dark, parts.wheels, parts.head, parts.tail, parts.brake, parts.driver);

    if (kind === 'taxi' || kind === 'taxiSign') {
      const signGeo = translatedBox(0.5, 0.14, 0.2, 0, H + 0.02, -L * 0.04);
      geometries.push(signGeo);
      lowGeos.sign = signGeo;
      highGeos.sign = highGeos.sign ?? signGeo;
      parts.sign = makeInstanced(signGeo, this.signMat, MAX_CARS, `NpcSign_${kind}`);
      this.root.add(parts.sign);
    }

    // Radpositionen relativ zum Auto.
    const axleZ = spec.wheelBase * 0.5;
    const trackX = W * 0.5 - 0.1;
    const wheelOffsets: WheelOffset[] = [
      { x: trackX, y: wheelRadius, z: axleZ },
      { x: -trackX, y: wheelRadius, z: axleZ },
      { x: trackX, y: wheelRadius, z: -axleZ },
      { x: -trackX, y: wheelRadius, z: -axleZ },
    ];

    // Einfaches Fern-LOD: Karosserie + Kabine zu einer Geometrie verschmolzen.
    const farParts: THREE.BufferGeometry[] = [];
    farParts.push(translatedBox(W, H * 0.46, L * 0.96, 0, floor + H * 0.23, 0));
    if (isTruck) {
      farParts.push(translatedBox(W, H * 0.7, L * 0.62, 0, floor + 0.1 + H * 0.35, -L * 0.17));
    } else {
      farParts.push(
        translatedBox(W * 0.82, H * 0.36, L * (cabinFactor + 0.02), 0, floor + H * 0.46 + H * 0.16, -L * 0.04),
      );
    }
    const farGeometry = mergeOrFirst(farParts);
    geometries.push(farGeometry);
    const farMesh = makeInstanced(farGeometry, this.farMat, MAX_CARS, `FarCars_${kind}`);
    // Ferne Autos werfen keinen eigenen Schatten (spart Shadow-Draw-Calls).
    farMesh.castShadow = false;
    this.root.add(farMesh);

    return {
      kind,
      wheelRadius,
      parts,
      counts: { body: 0, glass: 0, dark: 0, wheels: 0, head: 0, tail: 0, brake: 0, driver: 0, sign: 0 },
      wheelOffsets,
      farMesh,
      farGeometry,
      lowGeos,
      highGeos,
      modelParts: null,
      geometries,
      farCount: 0,
    };
  }

  /**
   * Ersetzt die im Code gebauten Platzhalter-Geometrien durch echte CC0-GLBs.
   * Die InstancedMesh-Struktur (Namen, Anzahl) bleibt unverändert.
   */
  applyRealModels(models: Partial<Record<TrafficCarKind, RealCarGeometry>>): void {
    if (this.disposed) return;
    for (const kind of TRAFFIC_CAR_KINDS) {
      const model = models[kind];
      const kv = this.kinds.get(kind);
      if (!model || !kv) continue;
      kv.modelParts = { body: model.body, glass: model.glass, dark: model.dark, wheels: model.wheels };
      kv.geometries.push(model.body, model.glass, model.dark, model.wheels, model.far);
      kv.farMesh.geometry = model.far;
      kv.farGeometry = model.far;
      if (model.wheelOffsets.length === 4) {
        kv.wheelOffsets.length = 0;
        for (const off of model.wheelOffsets) kv.wheelOffsets.push({ x: off.x, y: off.y, z: off.z });
      }
    }
    this.applyGeometrySet();
  }

  private applyGeometrySet(): void {
    for (const kv of this.kindList) {
      const set = this.detailed ? kv.highGeos : kv.lowGeos;
      const p = kv.parts;
      const body = kv.modelParts?.body ?? set.body;
      const glass = kv.modelParts?.glass ?? set.glass;
      const dark = kv.modelParts?.dark ?? set.dark;
      const wheels = kv.modelParts?.wheels ?? set.wheels;
      p.body.geometry = body;
      p.glass.geometry = glass;
      p.dark.geometry = dark;
      p.wheels.geometry = wheels;
      p.head.geometry = set.head;
      p.tail.geometry = set.tail;
      p.brake.geometry = set.brake;
      p.driver.geometry = set.driver;
      if (p.sign && set.sign) p.sign.geometry = set.sign;
    }
  }

  /** Detailstufe: false = Niedrig (einfache Kastenform, Lack matt ohne Reflexion). */
  setDetail(detailed: boolean): void {
    if (this.disposed || this.detailed === detailed) return;
    this.detailed = detailed;
    this.applyGeometrySet();
    this.applyLook();
  }

  /** Materialwerte je Detailstufe und Reflexionsstärke (HDRI auf Mittel/Hoch/Ultra). */
  private applyLook(): void {
    const low = !this.detailed;
    const scale = this.reflectionScale;
    this.paintMat.metalness = low ? 0 : 0.5;
    this.paintMat.roughness = low ? 0.62 : 0.3;
    this.paintMat.clearcoat = low ? 0 : 1;
    this.paintMat.clearcoatRoughness = low ? 0.6 : 0.05;
    this.paintMat.envMapIntensity = low ? 0 : 1.5 * scale;
    this.paintMat.needsUpdate = true;

    this.glassMat.transparent = !low;
    this.glassMat.opacity = low ? 1 : 0.42;
    this.glassMat.depthWrite = low;
    this.glassMat.roughness = low ? 0.45 : 0.07;
    this.glassMat.metalness = low ? 0.05 : 0.25;
    this.glassMat.envMapIntensity = low ? 0 : 2.0 * scale;
    this.glassMat.needsUpdate = true;

    this.trimMat.roughness = low ? 0.95 : 0.92;
    this.trimMat.metalness = 0.03;
    this.trimMat.envMapIntensity = low ? 0 : 0.25 * scale;

    this.wheelMat.roughness = low ? 0.9 : 0.62;
    this.wheelMat.metalness = low ? 0 : 0.35;
    this.wheelMat.envMapIntensity = low ? 0 : 0.9 * scale;

    this.driverMat.roughness = low ? 0.85 : 0.32;
    this.driverMat.metalness = low ? 0 : 0.5;
    this.driverMat.envMapIntensity = low ? 0 : 1.3 * scale;

    this.farMat.roughness = low ? 0.6 : 0.42;
    this.farMat.metalness = low ? 0 : 0.32;
    this.farMat.envMapIntensity = low ? 0 : 1.1 * scale;
  }

  /** Skaliert die Umgebungsreflexion (Lack, Glas, Fern-LOD) je Grafikstufe. */
  setReflectionScale(scale: number): void {
    const next = Math.max(0.2, Math.min(2, Number.isFinite(scale) ? scale : 1));
    if (Math.abs(next - this.reflectionScale) < 0.001) return;
    this.reflectionScale = next;
    if (!this.disposed) this.applyLook();
  }

  setShadows(shadows: boolean): void {
    if (this.shadows === shadows) return;
    this.shadows = shadows;
    for (const kv of this.kinds.values()) {
      const meshes: THREE.InstancedMesh[] = [
        kv.parts.body,
        kv.parts.glass,
        kv.parts.dark,
        kv.parts.wheels,
        kv.parts.head,
        kv.parts.tail,
      ];
      if (kv.parts.sign) meshes.push(kv.parts.sign);
      for (const mesh of meshes) mesh.castShadow = shadows;
    }
  }

  /** Aktualisiert alle sichtbaren Autos. `camX/camZ` bestimmen das LOD. */
  update(cars: readonly NpcCar[], camX: number, camZ: number, farLod: number): void {
    if (this.disposed) return;
    const farSq = farLod * farLod;
    this.lastNear.fill(0);
    for (let k = 0; k < this.kindList.length; k += 1) {
      const kv = this.kindList[k]!;
      const c = kv.counts;
      c.body = 0;
      c.glass = 0;
      c.dark = 0;
      c.wheels = 0;
      c.head = 0;
      c.tail = 0;
      c.brake = 0;
      c.driver = 0;
      c.sign = 0;
      kv.farCount = 0;
    }

    for (let i = 0; i < cars.length; i += 1) {
      const car = cars[i]!;
      if (!car.active) continue;
      const kv = this.kinds.get(car.kind)!;
      const dx = car.x - camX;
      const dz = car.z - camZ;
      const near = dx * dx + dz * dz < farSq;
      const color = car.spec.colors[car.colorIndex % car.spec.colors.length] ?? 0x888888;
      const soot = Math.max(0, Math.min(1, car.soot));

      if (near) {
        this.lastNear[car.slot] = 1;
        this.dummy.position.set(car.x, car.liftY ?? 0, car.z);
        this.dummy.rotation.set(0, car.heading, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        const m = this.dummy.matrix;
        const c = kv.counts;
        const p = kv.parts;

        p.body.setMatrixAt(c.body, m);
        this.tmpColor.setHex(color).multiplyScalar(1 - soot * 0.75);
        p.body.setColorAt(c.body, this.tmpColor);
        c.body += 1;

        p.glass.setMatrixAt(c.glass, m);
        c.glass += 1;
        p.dark.setMatrixAt(c.dark, m);
        c.dark += 1;
        p.head.setMatrixAt(c.head, m);
        c.head += 1;
        p.tail.setMatrixAt(c.tail, m);
        c.tail += 1;
        p.driver.setMatrixAt(c.driver, m);
        c.driver += 1;
        if (car.braking) {
          p.brake.setMatrixAt(c.brake, m);
          c.brake += 1;
        }
        if (p.sign) {
          p.sign.setMatrixAt(c.sign, m);
          c.sign += 1;
        }

        for (let w = 0; w < kv.wheelOffsets.length; w += 1) {
          const off = kv.wheelOffsets[w]!;
          this.wheelLocal.makeRotationX(car.wheelSpin);
          this.wheelLocal.setPosition(off.x, off.y, off.z);
          this.wheelWorld.multiplyMatrices(m, this.wheelLocal);
          p.wheels.setMatrixAt(c.wheels, this.wheelWorld);
          c.wheels += 1;
        }
      } else {
        const idx = kv.farCount;
        if (idx >= MAX_CARS) continue;
        kv.farCount = idx + 1;
        this.dummy.position.set(car.x, car.liftY ?? 0, car.z);
        this.dummy.rotation.set(0, car.heading, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        kv.farMesh.setMatrixAt(idx, this.dummy.matrix);
        this.tmpColor.setHex(color).multiplyScalar(1 - soot * 0.75);
        kv.farMesh.setColorAt(idx, this.tmpColor);
      }
    }

    // Instanzanzahlen setzen und Puffer aktualisieren.
    for (let k = 0; k < this.kindList.length; k += 1) {
      const kv = this.kindList[k]!;
      const c = kv.counts;
      const p = kv.parts;
      p.body.count = c.body;
      p.body.visible = c.body > 0;
      p.glass.count = c.glass;
      p.glass.visible = c.glass > 0;
      p.dark.count = c.dark;
      p.dark.visible = c.dark > 0;
      p.wheels.count = c.wheels;
      p.wheels.visible = c.wheels > 0;
      p.head.count = c.head;
      p.head.visible = c.head > 0;
      p.tail.count = c.tail;
      p.tail.visible = c.tail > 0;
      p.brake.count = c.brake;
      p.brake.visible = c.brake > 0;
      p.driver.count = c.driver;
      p.driver.visible = c.driver > 0;
      if (p.sign) {
        p.sign.count = c.sign;
        p.sign.visible = c.sign > 0;
      }
      this.markDynamic(p.body);
      this.markDynamic(p.glass);
      this.markDynamic(p.dark);
      this.markDynamic(p.wheels);
      this.markDynamic(p.head);
      this.markDynamic(p.tail);
      this.markDynamic(p.brake);
      this.markDynamic(p.driver);
      if (p.sign) this.markDynamic(p.sign);
      kv.farMesh.count = kv.farCount;
      kv.farMesh.visible = kv.farCount > 0;
      if (kv.farCount > 0) this.markDynamic(kv.farMesh);
    }
  }

  private markDynamic(mesh: THREE.InstancedMesh): void {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  hasNearVisual(slot: number): boolean {
    return slot >= 0 && slot < MAX_CARS && this.lastNear[slot] === 1;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    for (const kv of this.kinds.values()) {
      const p = kv.parts;
      p.body.dispose();
      p.glass.dispose();
      p.dark.dispose();
      p.wheels.dispose();
      p.head.dispose();
      p.tail.dispose();
      p.brake.dispose();
      p.driver.dispose();
      p.sign?.dispose();
      kv.farMesh.dispose();
      for (const geo of kv.geometries) geo.dispose();
      kv.geometries.length = 0;
    }
    this.kinds.clear();
    this.glassMat.dispose();
    this.wheelMat.dispose();
    this.trimMat.dispose();
    this.headMat.dispose();
    this.tailMat.dispose();
    this.brakeMat.dispose();
    this.signMat.dispose();
    this.driverMat.dispose();
    this.paintMat.dispose();
    this.farMat.dispose();
    this.root.clear();
  }
}
