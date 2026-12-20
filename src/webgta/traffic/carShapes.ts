import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrafficCarKind, TrafficCarSpec } from './trafficTypes';

/**
 * Detaillierte prozedurale Fahrzeug-Geometrien (selbst erzeugt, CC0):
 * - Sechs Karosserieformen (Limousine/Kombi, Kleinwagen, SUV, Sportwagen, Van/Bus, LKW/Pickup)
 *   aus extrudierten Seitenprofilen mit Fase (klare Sicken, weiche Kanten).
 * - Getrennte Glasform (Windschutz-, Heck- und Seitenfenster), lackierte Dachplatte und Säulen.
 * - Anbauteile: Stoßstangen, Kühlergrill mit Chromleisten, Radlauf-Blenden, Spiegel, Türgriffe,
 *   Auspuff, Chrom-Zierleisten, Nummernschilder (Textur-Atlas).
 * - Räder mit Reifen, Felge, Nabe und fünf Speichen (eigene Farben über Vertex-Farben).
 * - Innenraum angedeutet: Armaturenbrett, Sitze, Lenkrad, Fahrer-Silhouette.
 * Alles wird in die bestehenden InstancedMesh-Plätze (Lack, Glas, Trim, Räder, Licht, Fahrer)
 * verschmolzen, damit die Draw-Call-Struktur gleich bleibt.
 */

export interface CarPartGeometries {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  wheels: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  brake: THREE.BufferGeometry;
  /** Details (Chrom, Nummernschild, Fahrer) – Material mit Atlas-Textur + Vertex-Farben. */
  driver: THREE.BufferGeometry;
  sign: THREE.BufferGeometry | null;
}

type CarStyle = 'sedan' | 'estate' | 'hatch' | 'suv' | 'sport' | 'muscle' | 'van' | 'bus' | 'truck' | 'pickup' | 'tractor';

const STYLE_BY_KIND: Readonly<Record<Exclude<TrafficCarKind, 'motorcycle' | 'quad'>, CarStyle>> = {
  sedan: 'sedan',
  taxi: 'sedan',
  estate: 'estate',
  citycar: 'hatch',
  suv: 'suv',
  sport: 'sport',
  coupe: 'sport',
  trackSport: 'sport',
  superSport: 'sport',
  muscleGT: 'muscle',
  van: 'van',
  minibus: 'van',
  delivery: 'van',
  camperVan: 'van',
  bus: 'bus',
  coach: 'bus',
  midibus: 'bus',
  truck: 'truck',
  boxtruck: 'truck',
  garbage: 'truck',
  tipper: 'truck',
  tractor: 'tractor',
  pickup: 'pickup',
  offroadPickup: 'pickup',
  pickupCargo: 'pickup',
  transporter: 'van',
  sweeper: 'truck',
  taxiSign: 'sedan',
  lightBike: 'sedan',
  tourer: 'sedan',
};

/** Gesichtsfenster der Kopf-Textur (u-Bereich) und weißer Bereich der Nummernschild-Atlas. */
const PLATE_U0 = 0.078;
const PLATE_U1 = 0.977;
const PLATE_V0 = 0.1875;
const PLATE_V1 = 0.71875;
const WHITE_U = 0.03;
const WHITE_V = 0.5;

function colorize(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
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

function constantUv(geo: THREE.BufferGeometry, u: number, v: number): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, u, v);
    uv.needsUpdate = true;
  }
  return geo;
}

function mapPlateUv(geo: THREE.BufferGeometry, mirrorU: boolean): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i += 1) {
      const s = uv.getX(i);
      const t = uv.getY(i);
      const su = mirrorU ? 1 - s : s;
      uv.setXY(i, PLATE_U0 + su * (PLATE_U1 - PLATE_U0), PLATE_V0 + t * (PLATE_V1 - PLATE_V0));
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function toFlat(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.index) return geo;
  const out = geo.toNonIndexed();
  geo.dispose();
  return out;
}

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 0) return new THREE.BufferGeometry();
  const flat = parts.map(toFlat);
  if (flat.length === 1) return flat[0]!;
  const merged = mergeGeometries(flat, false);
  for (const part of flat) part.dispose();
  if (merged) return merged;
  return new THREE.BufferGeometry();
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, y, z);
  return geo;
}

function rotBoxX(w: number, h: number, d: number, x: number, y: number, z: number, rx: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.rotateX(rx);
  geo.translate(x, y, z);
  return geo;
}

function cyl(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  axis: 'x' | 'y' | 'z' = 'y',
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
  if (axis === 'x') geo.rotateZ(Math.PI / 2);
  else if (axis === 'z') geo.rotateX(Math.PI / 2);
  geo.translate(x, y, z);
  return geo;
}

/** Seitliches Profil (z = Längsachse, y = Höhe) als Körper mit Fase entlang der Breite extrudieren. */
function extrudeProfile(points: ReadonlyArray<readonly [number, number]>, width: number, bevel = 0.035): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i]![0], points[i]![1]);
  shape.closePath();
  const safeBevel = Math.min(bevel, width * 0.2);
  const depth = Math.max(0.02, width - safeBevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: safeBevel,
    bevelSize: safeBevel * 0.8,
    bevelSegments: 1,
    curveSegments: 1,
    steps: 1,
  });
  // Extrusion (z) wird zur Fahrzeugbreite (x), Profil-X bleibt Fahrzeug-Z.
  geo.rotateY(-Math.PI / 2);
  geo.translate(depth / 2, 0, 0);
  return geo;
}

function paintPart(geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  return constantUv(colorize(geo, color), WHITE_U, WHITE_V);
}

/** Detailliertes Rad: Reifen, Felge, Nabe und Speichen (Achse = X). */
function buildWheelDetailed(radius: number, width: number, spokes = 5): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tire = new THREE.CylinderGeometry(radius, radius, width, 14, 1, false);
  tire.rotateZ(Math.PI / 2);
  parts.push(colorize(tire, 0x121316));
  const rimR = radius * 0.63;
  const rim = new THREE.CylinderGeometry(rimR, rimR, width + 0.015, 10, 1, false);
  rim.rotateZ(Math.PI / 2);
  parts.push(colorize(rim, 0xc9ced5));
  const hub = new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width + 0.035, 8, 1, false);
  hub.rotateZ(Math.PI / 2);
  parts.push(colorize(hub, 0x545962));
  for (let i = 0; i < spokes; i += 1) {
    const angle = (i / spokes) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(width + 0.02, 0.065, rimR * 0.94);
    spoke.translate(0, 0, rimR * 0.5);
    spoke.rotateX(angle);
    parts.push(colorize(spoke, 0xdadfe5));
  }
  return mergeAll(parts);
}

interface CabinSpec {
  cFront: number;
  cRear: number;
  roofFront: number;
  roofRear: number;
}

function cabinFor(style: CarStyle, L: number): CabinSpec {
  const clampRoof = (c: CabinSpec): CabinSpec => {
    const minLen = Math.max(0.36, L * 0.16);
    let { roofFront, roofRear } = c;
    if (roofFront - roofRear < minLen) {
      const mid = (roofFront + roofRear) / 2;
      roofFront = mid + minLen / 2;
      roofRear = mid - minLen / 2;
    }
    return { ...c, roofFront, roofRear };
  };
  switch (style) {
    case 'hatch':
      return clampRoof({ cFront: L * 0.2, cRear: -L * 0.44, roofFront: L * 0.04, roofRear: -L * 0.37 });
    case 'suv':
      return clampRoof({ cFront: L * 0.21, cRear: -L * 0.46, roofFront: L * 0.07, roofRear: -L * 0.42 });
    case 'estate':
      return clampRoof({ cFront: L * 0.17, cRear: -L * 0.47, roofFront: L * 0.02, roofRear: -L * 0.42 });
    case 'sport':
      return clampRoof({ cFront: L * 0.16, cRear: -L * 0.38, roofFront: -L * 0.08, roofRear: -L * 0.16 });
    case 'muscle':
      return clampRoof({ cFront: L * 0.14, cRear: -L * 0.36, roofFront: -L * 0.08, roofRear: -L * 0.18 });
    case 'van':
      return clampRoof({ cFront: L * 0.42, cRear: -L * 0.47, roofFront: L * 0.31, roofRear: -L * 0.45 });
    case 'bus':
      return clampRoof({ cFront: L * 0.47, cRear: -L * 0.49, roofFront: L * 0.41, roofRear: -L * 0.48 });
    case 'pickup':
      return clampRoof({ cFront: L * 0.3, cRear: L * 0.0, roofFront: L * 0.17, roofRear: L * 0.03 });
    case 'truck':
      return clampRoof({ cFront: L * 0.44, cRear: L * 0.16, roofFront: L * 0.38, roofRear: L * 0.19 });
    default:
      return clampRoof({ cFront: L * 0.17, cRear: -L * 0.28, roofFront: L * 0.01, roofRear: -L * 0.15 });
  }
}

function addMirrors(
  body: THREE.BufferGeometry[],
  dark: THREE.BufferGeometry[],
  W: number,
  yBelt: number,
  z: number,
): void {
  for (const side of [1, -1]) {
    const x = side * (W * 0.5 + 0.07);
    body.push(box(0.15, 0.09, 0.11, x, yBelt + 0.07, z));
    dark.push(colorize(box(0.08, 0.03, 0.05, side * (W * 0.5 + 0.02), yBelt + 0.045, z - 0.01), 0x17181c));
  }
}

function addLights(
  head: THREE.BufferGeometry[],
  tail: THREE.BufferGeometry[],
  brake: THREE.BufferGeometry[],
  W: number,
  H: number,
  zFront: number,
  zRear: number,
  yHead: number,
  yTail: number,
): void {
  const halfX = W * 0.5 - Math.min(0.24, W * 0.14);
  const lensW = Math.min(0.42, W * 0.26);
  const lensH = Math.max(0.1, Math.min(0.16, H * 0.11));
  for (const side of [1, -1]) {
    head.push(box(lensW, lensH, 0.07, side * halfX, yHead, zFront));
    tail.push(box(lensW * 1.02, lensH * 0.92, 0.07, side * halfX, yTail, zRear));
    brake.push(box(lensW * 1.08, lensH * 1.02, 0.085, side * halfX, yTail, zRear + (zRear > 0 ? 0.01 : -0.01)));
  }
}

function addInterior(
  dark: THREE.BufferGeometry[],
  detail: THREE.BufferGeometry[],
  W: number,
  yBelt: number,
  cFront: number,
  cRear: number,
  cabinMidZ: number,
  driverSeatColor: number,
): void {
  const seatY = yBelt + 0.06;
  // Armaturenbrett
  dark.push(colorize(box(W * 0.74, 0.13, 0.24, 0, yBelt + 0.1, cFront - 0.16), 0x17181c));
  // Sitze vorn (Fahrer + Beifahrer) mit Rückenlehne und Kopfstütze
  const driverX = W * 0.2;
  for (const side of [1, -1]) {
    const sx = side * driverX;
    dark.push(colorize(box(0.42, 0.14, 0.44, sx, seatY + 0.05, cabinMidZ), driverSeatColor));
    dark.push(colorize(rotBoxX(0.42, 0.52, 0.12, sx, seatY + 0.3, cabinMidZ - 0.24, -0.16), driverSeatColor));
    dark.push(colorize(box(0.2, 0.14, 0.1, sx, seatY + 0.6, cabinMidZ - 0.29), driverSeatColor));
  }
  // Rückbank
  const rearZ = cRear + (cabinMidZ - cRear) * 0.36;
  if (cabinMidZ - cRear > 0.55) {
    dark.push(colorize(box(W * 0.66, 0.14, 0.4, 0, seatY + 0.05, rearZ), driverSeatColor));
    dark.push(colorize(rotBoxX(W * 0.66, 0.46, 0.11, 0, seatY + 0.28, rearZ - 0.22, -0.14), driverSeatColor));
  }
  // Lenkrad
  const wheel = new THREE.TorusGeometry(0.15, 0.024, 5, 12);
  wheel.rotateX(Math.PI / 2 - 0.38);
  wheel.translate(driverX, yBelt + 0.3, cabinMidZ + 0.14);
  detail.push(paintPart(wheel, 0x1c1e22));
  // Fahrer-Silhouette (hinter der Scheibe sichtbar)
  detail.push(paintPart(box(0.4, 0.36, 0.22, driverX, yBelt + 0.28, cabinMidZ - 0.08), 0x39424f));
  const head = new THREE.SphereGeometry(0.11, 8, 6);
  head.translate(driverX, yBelt + 0.56, cabinMidZ - 0.06);
  detail.push(paintPart(head, 0xc49470));
}

function addPlate(
  detail: THREE.BufferGeometry[],
  dark: THREE.BufferGeometry[],
  zFront: number,
  zRear: number,
  y: number,
): void {
  const w = 0.5;
  const h = 0.125;
  // Vorn
  const front = new THREE.PlaneGeometry(w, h);
  front.translate(0, y, zFront);
  detail.push(mapPlateUv(colorize(constantUv(front, WHITE_U, WHITE_V), 0xffffff), false));
  dark.push(colorize(box(w + 0.05, h + 0.035, 0.025, 0, y, zFront - 0.018), 0x15171a));
  // Hinten
  const rear = new THREE.PlaneGeometry(w, h);
  rear.rotateY(Math.PI);
  rear.translate(0, y, zRear);
  detail.push(mapPlateUv(colorize(constantUv(rear, WHITE_U, WHITE_V), 0xffffff), true));
  dark.push(colorize(box(w + 0.05, h + 0.035, 0.025, 0, y, zRear + 0.018), 0x15171a));
}

function buildStandardCar(kind: TrafficCarKind, spec: TrafficCarSpec, wheelRadius: number): CarPartGeometries {
  const style = STYLE_BY_KIND[kind as Exclude<TrafficCarKind, 'motorcycle' | 'quad'>];
  const L = spec.length;
  const W = spec.width;
  const H = spec.height;
  const zf = L * 0.5;
  const zr = -L * 0.5;
  const yBase = 0.26;
  const floor = 0.3;
  const bodyLowerH = H * (style === 'truck' || style === 'tractor' ? 0.34 : style === 'bus' ? 0.44 : 0.42);
  const yBelt = floor + bodyLowerH;
  const roofY = H - 0.035;

  const body: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const head: THREE.BufferGeometry[] = [];
  const tail: THREE.BufferGeometry[] = [];
  const brake: THREE.BufferGeometry[] = [];
  const detail: THREE.BufferGeometry[] = [];

  const mirrorZ = Math.min(zf - 0.3, cabinFor(style, L).cFront + 0.02);
  const axleZ = spec.wheelBase * 0.5;

  if (style === 'truck' || style === 'tractor') {
    // Fahrerhaus vorn + Aufbau hinten.
    const cabFront = zf;
    const cabRear = L * 0.16;
    const cabBelt = yBelt;
    const cabTop = Math.min(H - 0.05, cabBelt + H * 0.34);
    const cabProfile: Array<[number, number]> = [
      [cabRear, yBase],
      [cabFront - 0.02, yBase + 0.06],
      [cabFront, cabBelt - 0.16],
      [cabFront - 0.02, cabBelt],
      [cabRear, cabBelt],
    ];
    body.push(extrudeProfile(cabProfile, W * 0.94, 0.045));
    // Kabine (Glas) + Dach
    const cF = cabFront - 0.16;
    const cR = cabRear + 0.05;
    const rF = cF - L * 0.06;
    const rR = cR + L * 0.03;
    const glassProfile: Array<[number, number]> = [
      [cR, cabBelt - 0.02],
      [cF, cabBelt - 0.02],
      [rF, cabTop],
      [rR, cabTop],
    ];
    glass.push(extrudeProfile(glassProfile, W * 0.84, 0.02));
    body.push(box(W * 0.86, 0.06, rF - rR + 0.12, 0, cabTop + 0.03, (rF + rR) / 2));
    // Aufbau
    if (kind === 'tractor') {
      // Traktor: Motorhaube vorn, offener Sitz, große hintere Räder.
      body.push(box(W * 0.5, H * 0.2, L * 0.34, 0, yBelt * 0.72, zf - L * 0.2));
      dark.push(colorize(box(W * 0.46, H * 0.16, L * 0.3, 0, yBelt * 0.55, zf - L * 0.2), 0x1c1e22));
      polishFenders(dark, W, axleZ, wheelRadius);
    } else {
      const boxH = H * 0.72;
      const boxTop = floor + 0.1 + boxH;
      body.push(extrudeProfile(
        [
          [zr + 0.05, floor + 0.1],
          [zr, floor + 0.14],
          [zr, boxTop - 0.06],
          [zr + 0.06, boxTop],
          [cabRear - 0.08, boxTop],
          [cabRear - 0.08, floor + 0.1],
        ],
        W,
        0.04,
      ));
      // Heckklappe / Seitentüren angedeutet
      dark.push(colorize(box(W * 0.96, 0.05, 0.05, 0, floor + 0.1 + boxH * 0.5, zr - 0.005), 0x1a1c20));
      for (const side of [1, -1]) {
        dark.push(colorize(box(0.02, boxH * 0.86, 0.03, side * (W * 0.5 + 0.002), floor + 0.1 + boxH * 0.5, -L * 0.05), 0x1a1c20));
      }
      dark.push(colorize(box(W * 0.9, 0.18, 0.14, 0, yBase + 0.1, zr - 0.02), 0x17181c));
    }
    dark.push(colorize(box(W * 0.98, 0.16, 0.16, 0, 0.4, zf - 0.02), 0x17181c));
    // Kühlergrill + Chrom
    dark.push(colorize(box(W * 0.5, cabBelt * 0.22, 0.05, 0, yBase + cabBelt * 0.42, zf + 0.012), 0x121417));
    for (let i = 0; i < 3; i += 1) {
      detail.push(paintPart(box(W * 0.46, 0.022, 0.05, 0, yBase + cabBelt * 0.32 + i * 0.06, zf + 0.03), 0xd7dbe1));
    }
    addLights(head, tail, brake, W, H, zf + 0.02, zr - 0.03, Math.min(cabBelt - 0.16, H * 0.62), Math.min(cabBelt - 0.2, H * 0.56));
    addMirrors(body, dark, W, Math.min(cabBelt + 0.04, H * 0.62), zf - 0.22);
    // Innenraum knapp (Fahrerhaus)
    addInterior(dark, detail, W, cabBelt - 0.04, cabFront - 0.02, cabRear, (cabFront + cabRear) / 2 + 0.08, 0x24262c);
    addPlate(detail, dark, zf + 0.09, zr - 0.07, 0.62);
    if (kind === 'tractor') {
      for (const side of [1, -1]) {
        detail.push(paintPart(cyl(0.05, 0.05, 0.5, 6, side * W * 0.33, yBelt * 0.9, zf - L * 0.16, 'x'), 0xd7dbe1));
        dark.push(colorize(box(0.04, 0.3, 0.04, side * W * 0.3, yBelt * 0.9 + 0.2, zf - L * 0.16), 0x1c1e22));
      }
    }
    polishCreases(body, W, L, yBelt, style);
  } else if (style === 'van' || style === 'bus') {
    const isBus = style === 'bus';
    const c = cabinFor(style, L);
    const yCowl = yBelt;
    body.push(extrudeProfile(
      [
        [zr, yBase + 0.05],
        [zr - 0.005, yCowl - 0.06],
        [zr, yCowl],
        [c.cFront, yCowl],
        [zf, yCowl - (isBus ? 0.08 : 0.16)],
        [zf, yBase + 0.1],
        [zf - 0.05, yBase],
        [zr + 0.05, yBase],
      ],
      W,
      0.045,
    ));
    glass.push(extrudeProfile(
      [
        [c.cRear, yCowl - 0.02],
        [c.cFront, yCowl - 0.02],
        [c.roofFront, roofY],
        [c.roofRear, roofY],
      ],
      W * 0.9,
      0.02,
    ));
    body.push(box(W * 0.92, 0.065, c.roofFront - c.roofRear + 0.14, 0, roofY + 0.03, (c.roofFront + c.roofRear) / 2));
    // Fenstersäulen
    const pillars = isBus ? Math.max(3, Math.round((c.cFront - c.cRear) / (L * 0.13))) : 1;
    for (let i = 1; i < pillars; i += 1) {
      const pz = c.cFront - ((c.cFront - c.cRear) * i) / pillars;
      for (const side of [1, -1]) {
        body.push(box(0.07, roofY - yCowl, 0.11, side * W * 0.44, (roofY + yCowl) / 2, pz));
      }
    }
    for (const side of [1, -1]) {
      body.push(rotBoxX(0.07, Math.hypot(c.cFront - c.roofFront, roofY - yCowl), 0.09,
        side * W * 0.44, (yCowl + roofY) / 2, (c.cFront + c.roofFront) / 2,
        -Math.atan2(c.cFront - c.roofFront, roofY - yCowl)));
      body.push(rotBoxX(0.07, Math.hypot(c.cRear - c.roofRear, roofY - yCowl), 0.09,
        side * W * 0.44, (yCowl + roofY) / 2, (c.cRear + c.roofRear) / 2,
        -Math.atan2(c.cRear - c.roofRear, roofY - yCowl)));
    }
    // Schiebetür-Fuge + Schweller
    for (const side of [1, -1]) {
      dark.push(colorize(box(0.02, H * 0.42, 0.035, side * (W * 0.5 + 0.001), yBase + H * 0.2, L * 0.04), 0x1a1c20));
      dark.push(colorize(box(0.035, 0.09, L * 0.8, side * (W * 0.5 - 0.01), yBase + 0.06, 0), 0x17181c));
    }
    dark.push(colorize(box(W * 0.98, 0.17, 0.17, 0, 0.4, zf - 0.02), 0x17181c));
    dark.push(colorize(box(W * 0.98, 0.17, 0.17, 0, 0.4, zr + 0.02), 0x17181c));
    dark.push(colorize(box(W * 0.44, yCowl * 0.2, 0.05, 0, yBase + yCowl * 0.42, zf + 0.012), 0x121417));
    for (let i = 0; i < 2; i += 1) {
      detail.push(paintPart(box(W * 0.4, 0.024, 0.05, 0, yBase + yCowl * 0.34 + i * 0.07, zf + 0.03), 0xd7dbe1));
    }
    addLights(head, tail, brake, W, H, zf + 0.02, zr - 0.03, yCowl * 0.72, yCowl * 0.7);
    addMirrors(body, dark, W, yCowl + 0.04, c.cFront + 0.03);
    // Zierleiste + Türgriffe
    for (const side of [1, -1]) {
      detail.push(paintPart(box(0.02, 0.03, L * 0.36, side * (W * 0.5 + 0.004), yCowl - 0.12, L * 0.12), 0xd7dbe1));
      detail.push(paintPart(box(0.025, 0.035, 0.14, side * (W * 0.5 + 0.008), yCowl - 0.22, L * 0.16), 0xcfd4da));
    }
    addInterior(dark, detail, W, yCowl, c.cFront, c.cRear, (c.cFront + c.cRear) / 2 + L * 0.06, isBus ? 0x252b33 : 0x2b2a2a);
    addPlate(detail, dark, zf + 0.09, zr - 0.09, 0.58);
    if (kind === 'camperVan') {
      body.push(box(W * 0.68, 0.22, L * 0.4, 0, roofY + 0.16, -L * 0.02));
      dark.push(colorize(box(0.06, 0.06, L * 0.5, W * 0.5, roofY + 0.09, -L * 0.02), 0x1c1e22));
    }
    polishCreases(body, W, L, yBelt, style);
  } else {
    // Pkw-Formen: Lower Body + Greenhouse + Dach + Säulen.
    const c = cabinFor(style, L);
    const noseDrop = style === 'sport' || style === 'muscle' ? 0.14 : style === 'hatch' ? 0.05 : 0.03;
    const rearRake = style === 'sport' || style === 'muscle' ? 0.06 : 0.03;
    if (style === 'pickup') {
      // Pritsche: Karosse durchgehend, Kabine vorn, Ladefläche hinten offen.
      body.push(extrudeProfile(
        [
          [zr, yBase + 0.06],
          [zr - 0.005, yBelt - 0.04],
          [zr, yBelt],
          [c.cRear, yBelt],
          [c.cFront, yBelt],
          [zf, yBelt - noseDrop - 0.03],
          [zf, yBase + 0.12],
          [zf - 0.06, yBase],
          [zr + 0.06, yBase],
        ],
        W,
        0.045,
      ));
      // Ladefläche: Wände + dunkler Boden + Heckklappe
      const bedRear = zr + 0.02;
      const bedFront = c.cRear - 0.04;
      const bedTop = yBelt + 0.16;
      dark.push(colorize(box(W * 0.84, 0.04, bedFront - bedRear - 0.06, 0, yBelt + 0.02, (bedRear + bedFront) / 2), 0x1a1c20));
      for (const side of [1, -1]) {
        body.push(box(0.07, bedTop - yBelt + 0.04, bedFront - bedRear, side * (W * 0.47), yBelt + (bedTop - yBelt) / 2 + 0.02, (bedRear + bedFront) / 2));
      }
      body.push(box(W * 0.96, bedTop - yBelt + 0.04, 0.07, 0, yBelt + (bedTop - yBelt) / 2 + 0.02, bedRear));
      if (kind === 'offroadPickup') {
        // Überrollbügel + Reserverad
        for (const side of [1, -1]) {
          detail.push(paintPart(box(0.05, 0.42, 0.05, side * W * 0.34, yBelt + 0.36, bedFront - 0.05), 0x22252a));
        }
        detail.push(paintPart(box(W * 0.74, 0.05, 0.05, 0, yBelt + 0.57, bedFront - 0.05), 0x22252a));
        const spare = new THREE.CylinderGeometry(0.36, 0.36, 0.2, 12);
        spare.rotateX(Math.PI / 2);
        spare.translate(0, yBelt + 0.34, bedRear + 0.16);
        dark.push(colorize(spare, 0x121316));
      }
    } else {
      const rearTopY = yBelt - rearRake;
      body.push(extrudeProfile(
        [
          [zr, yBase + 0.08],
          [zr - 0.01, rearTopY - 0.1],
          [zr - 0.005, rearTopY],
          [c.cRear - 0.04, yBelt],
          [c.cFront + 0.04, yBelt],
          [zf - 0.03, yBelt - noseDrop],
          [zf, yBelt - noseDrop - 0.14],
          [zf, yBase + 0.12],
          [zf - 0.07, yBase],
          [zr + 0.07, yBase],
        ],
        W,
        0.045,
      ));
    }

    // Greenhouse (Glas) + lackiertes Dach + Säulen.
    const glassW = W * (style === 'suv' ? 0.86 : style === 'sport' || style === 'muscle' ? 0.8 : 0.84);
    glass.push(extrudeProfile(
      [
        [c.cRear, yBelt - 0.02],
        [c.cFront, yBelt - 0.02],
        [c.roofFront, roofY],
        [c.roofRear, roofY],
      ],
      glassW,
      0.02,
    ));
    body.push(box(glassW + 0.06, 0.06, c.roofFront - c.roofRear + 0.12, 0, roofY + 0.025, (c.roofFront + c.roofRear) / 2));
    const pillarX = glassW * 0.5 - 0.02;
    for (const side of [1, -1]) {
      body.push(rotBoxX(0.075, Math.hypot(c.cFront - c.roofFront, roofY - yBelt) + 0.06, 0.085,
        side * pillarX, (yBelt + roofY) / 2, (c.cFront + c.roofFront) / 2,
        -Math.atan2(c.cFront - c.roofFront, roofY - yBelt)));
      body.push(rotBoxX(0.075, Math.hypot(c.cRear - c.roofRear, roofY - yBelt) + 0.06, 0.095,
        side * pillarX, (yBelt + roofY) / 2, (c.cRear + c.roofRear) / 2,
        -Math.atan2(c.cRear - c.roofRear, roofY - yBelt)));
      // B-Säule in der Mitte
      const bz = (c.roofFront + c.roofRear) / 2;
      body.push(box(0.07, roofY - yBelt, 0.1, side * pillarX, (yBelt + roofY) / 2, bz));
      // Fenster-Zierleiste (Chrom)
      detail.push(paintPart(box(0.02, 0.028, c.roofFront - c.roofRear + 0.3, side * (glassW * 0.5 + 0.012), yBelt + 0.01, (c.roofFront + c.roofRear) / 2), 0xd7dbe1));
      // Türgriffe (Chrom)
      const handleZ = (c.roofFront + c.roofRear) / 2 - (style === 'sport' ? 0.02 : 0.22);
      detail.push(paintPart(box(0.025, 0.035, 0.15, side * (W * 0.5 + 0.006), yBelt - 0.14, handleZ), 0xd2d7dd));
      detail.push(paintPart(box(0.025, 0.035, 0.15, side * (W * 0.5 + 0.006), yBelt - 0.14, handleZ + 0.95 * (L / 4.6)), 0xd2d7dd));
    }

    // Stoßstangen + Schweller
    dark.push(colorize(box(W * 0.98, 0.17, 0.16, 0, 0.4, zf - 0.03), 0x17181c));
    dark.push(colorize(box(W * 0.98, 0.17, 0.16, 0, 0.4, zr + 0.03), 0x17181c));
    for (const side of [1, -1]) {
      dark.push(colorize(box(0.04, 0.1, L * 0.6, side * (W * 0.5 - 0.015), yBase + 0.05, 0), 0x17181c));
    }
    // Kühlergrill + Chromleisten
    if (style !== 'sport' && style !== 'muscle') {
      dark.push(colorize(box(W * 0.4, Math.max(0.12, yBelt * 0.16), 0.05, 0, Math.max(0.5, yBelt - 0.3), zf + 0.012), 0x121417));
      for (let i = 0; i < 2; i += 1) {
        detail.push(paintPart(box(W * 0.36, 0.022, 0.05, 0, Math.max(0.45, yBelt - 0.33) + i * 0.07, zf + 0.03), 0xd7dbe1));
      }
    } else {
      dark.push(colorize(box(W * 0.56, 0.08, 0.05, 0, yBase + 0.14, zf + 0.02), 0x121417));
    }
    addLights(head, tail, brake, W, H, zf + 0.02, zr - 0.03, yBelt - 0.14, yBelt - 0.08);
    addMirrors(body, dark, W, yBelt, mirrorZ);

    // Radlauf-Blenden
    polishFenders(dark, W, axleZ, wheelRadius);

    // Varianten-Extras
    if (kind === 'estate') {
      for (const side of [1, -1]) dark.push(colorize(box(0.05, 0.05, L * 0.56, side * W * 0.36, roofY + 0.09, -L * 0.08), 0x1c1e22));
    }
    if (kind === 'coupe' || kind === 'muscleGT' || kind === 'superSport') {
      const spoilerH = kind === 'superSport' ? 0.32 : 0.16;
      body.push(box(W * 0.84, 0.055, 0.28, 0, roofY - 0.12 + spoilerH * 0.1, zr + 0.12));
      for (const side of [1, -1]) {
        dark.push(colorize(box(0.06, spoilerH, 0.1, side * W * 0.3, roofY - 0.12 - spoilerH * 0.3, zr + 0.12), 0x17181c));
      }
    }
    if (kind === 'trackSport') {
      body.push(box(W * 0.9, 0.045, 0.26, 0, yBase + 0.03, zf - 0.06));
      for (const side of [1, -1]) dark.push(colorize(box(0.05, 0.12, L * 0.2, side * W * 0.5, yBase + bodyLowerH * 0.5, -L * 0.18), 0x17181c));
    }
    if (kind === 'muscleGT') {
      dark.push(colorize(box(0.64, 0.1, L * 0.2, 0, yBelt + 0.05, zf - L * 0.24), 0x17181c));
      // Zwei dunkle Streifen über Haube und Dach
      for (const side of [1, -1]) {
        body.push(box(0.16, 0.02, L * 0.34, side * 0.2, yBelt - 0.035, zf - L * 0.2));
      }
    }
    if (kind === 'superSport') {
      body.push(box(W * 0.92, 0.05, 0.34, 0, roofY + 0.2, zr + 0.2));
      for (const side of [1, -1]) dark.push(colorize(box(0.06, 0.32, 0.12, side * W * 0.34, roofY + 0.06, zr + 0.2), 0x17181c));
      dark.push(colorize(box(W * 0.86, 0.07, 0.3, 0, yBase + 0.08, zf - 0.06), 0x17181c));
    }
    // Auspuff (Chrom)
    detail.push(paintPart(cyl(0.045, 0.045, 0.18, 6, -W * 0.28, 0.34, zr - 0.02, 'z'), 0xd7dbe1));

    addInterior(dark, detail, W, yBelt, c.cFront, c.cRear, (c.roofFront + c.roofRear) / 2, 0x2a2b30);
    addPlate(detail, dark, zf + 0.075, zr - 0.075, 0.52);
    polishCreases(body, W, L, yBelt, style);
  }

  const sign = kind === 'taxi' ? box(0.5, 0.14, 0.2, 0, H + 0.02, -L * 0.04) : null;

  return {
    body: mergeAll(body),
    glass: mergeAll(glass),
    dark: mergeAll(dark),
    wheels: buildWheelDetailed(wheelRadius, kind === 'truck' || kind === 'boxtruck' || kind === 'bus' || kind === 'coach' || kind === 'garbage' || kind === 'tipper' ? 0.3 : 0.24),
    head: mergeAll(head),
    tail: mergeAll(tail),
    brake: mergeAll(brake),
    driver: mergeAll(detail),
    sign: sign ? constantUv(colorize(sign, 0xffffff), WHITE_U, WHITE_V) : null,
  };
}

function polishFenders(dark: THREE.BufferGeometry[], W: number, axleZ: number, wheelRadius: number): void {
  // Radlauf-Blenden als dunkle Bögen über den Rädern.
  const r = wheelRadius + 0.075;
  for (const side of [1, -1]) {
    for (const z of [axleZ, -axleZ]) {
      const arch = new THREE.TorusGeometry(r, 0.035, 4, 8, Math.PI);
      arch.rotateY(Math.PI / 2);
      arch.translate(side * (W * 0.5 - 0.03), wheelRadius, z);
      dark.push(colorize(arch, 0x14161a));
    }
  }
}

function polishCreases(body: THREE.BufferGeometry[], W: number, L: number, yBelt: number, style: CarStyle): void {
  // Klare Sicken entlang der Flanken und auf der Haube (Lackfarbe).
  const creaseY = Math.max(0.5, yBelt - 0.16);
  for (const side of [1, -1]) {
    body.push(box(0.022, 0.032, L * 0.68, side * (W * 0.5 + 0.004), creaseY, 0));
    body.push(box(0.022, 0.028, L * 0.52, side * (W * 0.5 + 0.004), creaseY - 0.2, 0));
  }
  if (style !== 'van' && style !== 'bus') {
    for (const side of [1, -1]) {
      body.push(box(0.035, 0.02, L * 0.26, side * W * 0.2, yBelt - 0.045, L * 0.3));
    }
  }
}

/** Quad: kompakte Karosserie, Kotflügel, Lenker, Sitz. */
function buildQuadDetailed(spec: TrafficCarSpec, wheelRadius: number): CarPartGeometries {
  const L = spec.length;
  const W = spec.width;
  const H = spec.height;
  const floor = 0.3;
  const bodyLowerH = H * 0.36;
  const body: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const head: THREE.BufferGeometry[] = [];
  const tail: THREE.BufferGeometry[] = [];
  const brake: THREE.BufferGeometry[] = [];
  const detail: THREE.BufferGeometry[] = [];

  body.push(extrudeProfile(
    [
      [-L * 0.42, floor + 0.12],
      [-L * 0.43, floor + bodyLowerH * 0.8],
      [-L * 0.1, floor + bodyLowerH],
      [L * 0.18, floor + bodyLowerH],
      [L * 0.4, floor + bodyLowerH * 0.72],
      [L * 0.43, floor + 0.16],
      [L * 0.32, floor + 0.04],
      [-L * 0.34, floor + 0.04],
    ],
    W * 0.62,
    0.035,
  ));
  glass.push(rotBoxX(W * 0.44, 0.26, 0.035, 0, floor + bodyLowerH + 0.15, L * 0.26, -0.5));
  for (const side of [1, -1]) {
    for (const z of [L * 0.32, -L * 0.32]) {
      body.push(box(0.22, 0.09, L * 0.3, side * W * 0.42, floor + 0.12, z));
      dark.push(colorize(box(0.05, 0.22, L * 0.3, side * W * 0.36, floor + 0.2, z), 0x14161a));
    }
  }
  detail.push(paintPart(cyl(0.03, 0.03, W * 0.64, 6, 0, floor + H * 0.72, L * 0.2, 'x'), 0x2a2d33));
  for (const side of [1, -1]) {
    detail.push(paintPart(box(0.04, 0.34, 0.04, side * W * 0.24, floor + H * 0.6, L * 0.2), 0x2a2d33));
  }
  dark.push(colorize(box(0.42, 0.14, 0.5, 0, floor + bodyLowerH + 0.06, -L * 0.12), 0x1c1e22));
  dark.push(colorize(rotBoxX(0.42, 0.38, 0.1, 0, floor + bodyLowerH + 0.26, -L * 0.34, -0.2), 0x1c1e22));
  addLights(head, tail, brake, W * 0.95, H, L * 0.42, -L * 0.43, floor + bodyLowerH * 0.82, floor + bodyLowerH * 0.66);
  addPlate(detail, dark, L * 0.44, -L * 0.445, floor + 0.26);
  return {
    body: mergeAll(body),
    glass: mergeAll(glass),
    dark: mergeAll(dark),
    wheels: buildWheelDetailed(wheelRadius, 0.22, 5),
    head: mergeAll(head),
    tail: mergeAll(tail),
    brake: mergeAll(brake),
    driver: mergeAll(detail),
    sign: null,
  };
}

/** Motorrad: Tank, Sitz, Gabel, Lenker, Auspuff, zwei Räder mit Felgen. */
function buildMotorcycleDetailed(spec: TrafficCarSpec, wheelRadius: number): CarPartGeometries {
  const L = spec.length;
  const W = spec.width;
  const H = spec.height;
  const body: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const head: THREE.BufferGeometry[] = [];
  const tail: THREE.BufferGeometry[] = [];
  const brake: THREE.BufferGeometry[] = [];
  const detail: THREE.BufferGeometry[] = [];

  const tank = new THREE.CylinderGeometry(W * 0.2, W * 0.26, L * 0.36, 8);
  tank.rotateX(Math.PI / 2);
  tank.scale(1, 0.85, 1);
  tank.translate(0, H * 0.58, L * 0.08);
  body.push(tank);
  body.push(box(W * 0.34, 0.07, L * 0.26, 0, H * 0.64, -L * 0.2));
  body.push(box(W * 0.5, 0.035, L * 0.2, 0, H * 0.5, L * 0.4));
  // Schutzbleche
  body.push(rotBoxX(W * 0.28, 0.035, L * 0.26, 0, wheelRadius * 1.7, L * 0.44, 0.25));
  body.push(rotBoxX(W * 0.3, 0.035, L * 0.26, 0, wheelRadius * 1.75, -L * 0.42, -0.3));
  // Sitz
  dark.push(colorize(box(W * 0.34, 0.1, L * 0.32, 0, H * 0.68, -L * 0.14), 0x1a1c20));
  // Motor + Rahmen
  dark.push(colorize(box(W * 0.32, H * 0.26, L * 0.34, 0, H * 0.38, 0), 0x24272c));
  // Gabel + Lenker
  for (const side of [1, -1]) {
    detail.push(paintPart(rotBoxX(0.045, 0.62, 0.045, side * W * 0.2, H * 0.56, L * 0.36, 0.32), 0xc8ccd2));
  }
  detail.push(paintPart(cyl(0.025, 0.025, W * 1.05, 6, 0, H * 0.86, L * 0.3, 'x'), 0x2a2d33));
  glass.push(box(W * 0.4, H * 0.16, 0.03, 0, H * 0.88, L * 0.33));
  // Auspuff (Chrom)
  detail.push(paintPart(cyl(0.05, 0.06, L * 0.42, 8, W * 0.3, 0.3, -L * 0.16, 'z'), 0xd7dbe1));
  // Fahrer
  detail.push(paintPart(box(0.34, 0.46, 0.22, 0, H * 0.92, -L * 0.06), 0x39424f));
  const helmet = new THREE.SphereGeometry(0.14, 10, 8);
  helmet.translate(0, H * 0.92 + 0.34, -L * 0.02);
  detail.push(paintPart(helmet, 0x1f2329));
  addLights(head, tail, brake, W * 0.9, H, L * 0.47, -L * 0.49, H * 0.72, H * 0.64);
  addPlate(detail, dark, L * 0.49, -L * 0.5, H * 0.5);
  return {
    body: mergeAll(body),
    glass: mergeAll(glass),
    dark: mergeAll(dark),
    wheels: buildWheelDetailed(wheelRadius, 0.16, 5),
    head: mergeAll(head),
    tail: mergeAll(tail),
    brake: mergeAll(brake),
    driver: mergeAll(detail),
    sign: null,
  };
}

/** Baut die detaillierten Teile (High/Ultra/Medium) für eine Fahrzeugart. */
export function buildDetailedCarParts(kind: TrafficCarKind, spec: TrafficCarSpec, wheelRadius: number): CarPartGeometries {
  if (kind === 'motorcycle') return buildMotorcycleDetailed(spec, wheelRadius);
  if (kind === 'quad') return buildQuadDetailed(spec, wheelRadius);
  return buildStandardCar(kind, spec, wheelRadius);
}
