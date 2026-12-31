import * as THREE from 'three';
import type { VehicleSpec } from '../sim/vehicles.ts';

export interface VehicleVisual {
  id: VehicleSpec['id'];
  /** Wurzel in der Szene: Position und Gieren kommen aus der Physik. */
  root: THREE.Group;
  /** Neigung (Wheelie, Nicken, Wanken) relativ zur Wurzel. */
  tilt: THREE.Group;
  spec: VehicleSpec;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  steerNode: THREE.Object3D | null;
  steerAxis: THREE.Vector3;
  headlights: THREE.SpotLight[];
  setHeadlights(on: boolean): void;
  /** Bremslichter heller, wenn gebremst wird. */
  setBrake(on: boolean): void;
  /** Lackfarbe aus der Werkstatt setzen (null = Serienfarbe). */
  setPaint(color: number | null): void;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

// ---------- Gemeinsame kleine Texturen (einmal erzeugt) ----------
let flakeTexture: THREE.DataTexture | null = null;
function getFlakeTexture(): THREE.DataTexture {
  if (flakeTexture) return flakeTexture;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < size * size; i += 1) {
    const tiltX = (rnd() - 0.5) * 0.5;
    const tiltY = (rnd() - 0.5) * 0.5;
    const len = Math.hypot(tiltX, tiltY, 1) || 1;
    data[i * 4] = Math.round(((tiltX / len) * 0.5 + 0.5) * 255);
    data[i * 4 + 1] = Math.round(((tiltY / len) * 0.5 + 0.5) * 255);
    data[i * 4 + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  flakeTexture = tex;
  return tex;
}

function radialTexture(dark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    if (dark) {
      grad.addColorStop(0, 'rgba(0,0,0,0.72)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.42)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,244,214,0.95)');
      grad.addColorStop(0.45, 'rgba(255,240,204,0.35)');
      grad.addColorStop(1, 'rgba(255,240,204,0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let contactTex: THREE.CanvasTexture | null = null;
let lightPoolTex: THREE.CanvasTexture | null = null;
function getContactTex(): THREE.CanvasTexture {
  if (!contactTex) contactTex = radialTexture(true);
  return contactTex;
}
function getLightPoolTex(): THREE.CanvasTexture {
  if (!lightPoolTex) lightPoolTex = radialTexture(false);
  return lightPoolTex;
}

function upgradeStandard(material: THREE.MeshStandardMaterial, kind: 'paint' | 'glass' | 'chrome', paintColor?: number): THREE.Material {
  if (kind === 'glass') {
    // Glas getrennt: dunkel, stark spiegelnd, leicht transparent.
    const glass = new THREE.MeshPhysicalMaterial();
    glass.name = material.name;
    glass.color.setRGB(0.03, 0.05, 0.08);
    glass.transparent = true;
    glass.opacity = 0.5;
    glass.depthWrite = false;
    glass.roughness = 0.04;
    glass.metalness = 0.15;
    glass.clearcoat = 1;
    glass.clearcoatRoughness = 0.03;
    glass.envMapIntensity = 2.6;
    glass.side = THREE.DoubleSide;
    glass.needsUpdate = true;
    return glass;
  }
  if (kind === 'chrome') {
    // Chrom getrennt: voll metallisch, sehr glatt.
    const chrome = material.clone();
    chrome.name = material.name;
    chrome.metalness = 1.0;
    chrome.roughness = Math.min(chrome.roughness ?? 0.25, 0.2);
    chrome.envMapIntensity = 2.0;
    chrome.color.lerp(new THREE.Color(0xdfe3e8), 0.35);
    chrome.needsUpdate = true;
    return chrome;
  }
  // Lack: Klarlack, Metallanteil, Flocken-Normalmap, Reflexionen aus der Environment-Map.
  const paint = new THREE.MeshPhysicalMaterial();
  paint.name = material.name;
  paint.color.copy(material.color);
  if (paintColor !== undefined) paint.color.set(paintColor);
  paint.map = material.map;
  paint.roughnessMap = material.roughnessMap;
  paint.metalnessMap = material.metalnessMap;
  paint.aoMap = material.aoMap;
  paint.aoMapIntensity = material.aoMapIntensity;
  paint.emissiveMap = material.emissiveMap;
  paint.emissive.copy(material.emissive);
  paint.emissiveIntensity = material.emissiveIntensity;
  paint.metalness = 0.6;
  paint.roughness = 0.35;
  paint.opacity = material.opacity;
  paint.transparent = material.transparent;
  paint.alphaTest = material.alphaTest;
  paint.side = material.side;
  paint.envMapIntensity = 1.35;
  paint.normalMap = getFlakeTexture();
  paint.normalScale = new THREE.Vector2(0.15, 0.15);
  paint.clearcoat = 1.0;
  paint.clearcoatRoughness = 0.06;
  paint.needsUpdate = true;
  return paint;
}

function classifyMaterial(name: string): 'paint' | 'glass' | 'chrome' | null {
  const lower = name.toLowerCase();
  if (lower.includes('window') || lower.includes('glass')) return 'glass';
  if (lower.includes('body_pbr') || lower.includes('paint') || lower.includes('seat_walnut')) return 'paint';
  if (lower.includes('metal') || lower.includes('chrome') || lower.includes('rim') || lower.includes('hubcap') || lower.includes('engine')) return 'chrome';
  return null;
}

function capsuleBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material, radial = 10): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = Math.max(0.02, dir.length() - radius * 1.4);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 5, radial), material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

/** Einfacher, aber stimmiger Fahrer für das Motorrad (kein echtes Vorbild). */
function buildRider(): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'rider';
  const jacket = new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.48, metalness: 0.12 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xd9902a, roughness: 0.42, metalness: 0.15 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x17191e, roughness: 0.78 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.6 });
  const helmet = new THREE.MeshPhysicalMaterial({ color: 0x2a2e36, roughness: 0.22, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05 });
  const visor = new THREE.MeshPhysicalMaterial({ color: 0x0a0d12, roughness: 0.04, metalness: 0.9, clearcoat: 1 });
  const gloves = new THREE.MeshStandardMaterial({ color: 0x121317, roughness: 0.55 });
  const materials = [jacket, stripe, pants, boots, helmet, visor, gloves];
  const geometries: THREE.BufferGeometry[] = [];
  const add = (mesh: THREE.Mesh) => {
    group.add(mesh);
    return mesh;
  };
  const cap = (a: [number, number, number], b: [number, number, number], r: number, mat: THREE.Material, radial = 10) => {
    const mesh = capsuleBetween(new THREE.Vector3(...a), new THREE.Vector3(...b), r, mat, radial);
    geometries.push(mesh.geometry);
    add(mesh);
    return mesh;
  };

  cap([0, 0.98, -0.26], [0, 1.38, 0.03], 0.18, jacket, 12);
  cap([0, 1.24, -0.085], [0, 1.31, -0.04], 0.183, stripe, 12);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.158, 20, 14), helmet);
  head.position.set(0, 1.62, 0.1);
  head.scale.set(1, 1.04, 1.08);
  head.castShadow = true;
  geometries.push(head.geometry);
  add(head);
  const visorMesh = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 10, Math.PI * 0.72, Math.PI * 0.56, Math.PI * 0.34, Math.PI * 0.3), visor);
  visorMesh.position.copy(head.position);
  visorMesh.scale.copy(head.scale);
  visorMesh.rotation.y = -Math.PI / 2;
  add(visorMesh);
  geometries.push(visorMesh.geometry);

  for (const side of [-1, 1]) {
    cap([side * 0.21, 1.36, 0.03], [side * 0.3, 1.16, 0.22], 0.062, jacket);
    cap([side * 0.3, 1.16, 0.22], [side * 0.3, 1.04, 0.44], 0.055, jacket);
    cap([side * 0.3, 1.04, 0.44], [side * 0.3, 1.03, 0.5], 0.06, gloves, 8);
    cap([side * 0.13, 0.96, -0.22], [side * 0.23, 0.74, 0.1], 0.088, pants);
    cap([side * 0.23, 0.74, 0.1], [side * 0.25, 0.44, -0.04], 0.075, pants);
    cap([side * 0.25, 0.42, -0.06], [side * 0.25, 0.4, 0.08], 0.07, boots, 8);
  }

  return {
    group,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/** Bereitet ein geladenes GLB fürs Spiel auf: Lack, Glas, Chrom, Räder, Licht, Kontaktschatten. */
export function buildVehicleVisual(spec: VehicleSpec, scene: THREE.Group): VehicleVisual {
  const root = new THREE.Group();
  root.name = `vehicle-${spec.id}`;
  const tilt = new THREE.Group();
  root.add(tilt);

  const model = scene;
  if (spec.visualScale) model.scale.set(spec.visualScale[0], spec.visualScale[1], spec.visualScale[2]);
  tilt.add(model);

  const upgraded = new Map<THREE.Material, THREE.Material>();
  const ownMaterials: THREE.Material[] = [];
  const ownGeometries: THREE.BufferGeometry[] = [];
  // Lack-Materialien für die Werkstatt-Farbwahl (Grundfarbe bleibt erhalten).
  const paintMats: Array<{ mat: THREE.MeshPhysicalMaterial; base: THREE.Color }> = [];
  const windowsNode = model.getObjectByName(`${spec.nodePrefix}_windows`);

  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const inWindows = windowsNode ? isDescendant(mesh, windowsNode) : false;
    mesh.castShadow = !inWindows;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = mats.map((mat) => {
      if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return mat;
      const kind = inWindows ? 'glass' : classifyMaterial(mat.name ?? '');
      if (!kind) return mat;
      let replacement = upgraded.get(mat);
      if (!replacement) {
        replacement = upgradeStandard(mat as THREE.MeshStandardMaterial, kind, spec.paint);
        upgraded.set(mat, replacement);
        ownMaterials.push(replacement);
        if (kind === 'paint' && (replacement as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
          const pm = replacement as THREE.MeshPhysicalMaterial;
          paintMats.push({ mat: pm, base: pm.color.clone() });
        }
      }
      return replacement;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
  });

  // Modell auf den Boden setzen (tiefster Punkt auf y = 0).
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.005) {
    model.position.y -= box.min.y;
  }
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  const boxW = Math.max(0.5, box.max.x - box.min.x);
  const boxH = Math.max(0.5, box.max.y - box.min.y);
  const isCar = spec.kind === 'car';

  // Kontaktschatten unter dem Fahrzeug (macht das Modell am Boden fest).
  {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: getContactTex(),
      color: 0x000000,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      toneMapped: false,
    });
    const shadow = new THREE.Mesh(geo, mat);
    shadow.scale.set(isCar ? 2.5 : 1.05, 1, isCar ? 5.0 : 2.45);
    shadow.position.y = 0.035;
    shadow.renderOrder = 1;
    shadow.name = 'contact-shadow';
    root.add(shadow);
    ownGeometries.push(geo);
    ownMaterials.push(mat);
  }

  // ---------- Karosserie-Baukasten: zusätzliche Aufbauten je Fahrzeug ----------
  if (spec.bodyKit) {
    const kitColor = spec.paint ?? 0x8a8f96;
    const kitMat = new THREE.MeshPhysicalMaterial({
      color: kitColor,
      roughness: 0.34,
      metalness: 0.58,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35,
    });
    ownMaterials.push(kitMat);
    paintMats.push({ mat: kitMat, base: kitMat.color.clone() });
    const trim = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.45, metalness: 0.35 });
    ownMaterials.push(trim);
    const glassKit = new THREE.MeshStandardMaterial({ color: 0x0e151d, roughness: 0.12, metalness: 0.6 });
    ownMaterials.push(glassKit);
    const len = box.max.z - box.min.z;
    const cx = (box.min.x + box.max.x) / 2;
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      ownGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      tilt.add(mesh);
    };
    if (spec.bodyKit === 'pickup' && isCar) {
      // Pritsche hinten: Boden, Seitenwände, Heckklappe und Überrollbügel.
      const rear = box.min.z + len * 0.2;
      add(boxW * 0.94, 0.1, len * 0.4, cx, boxH * 0.6, rear, trim);
      add(0.1, 0.36, len * 0.4, cx - boxW * 0.44, boxH * 0.74, rear, kitMat);
      add(0.1, 0.36, len * 0.4, cx + boxW * 0.44, boxH * 0.74, rear, kitMat);
      add(boxW * 0.94, 0.36, 0.09, cx, boxH * 0.74, box.min.z + 0.06, kitMat);
      add(0.08, boxH * 0.42, 0.08, cx - boxW * 0.38, boxH * 0.98, box.min.z + len * 0.42, trim);
      add(0.08, boxH * 0.42, 0.08, cx + boxW * 0.38, boxH * 0.98, box.min.z + len * 0.42, trim);
      add(boxW * 0.84, 0.08, 0.08, cx, boxH + boxH * 0.16, box.min.z + len * 0.42, trim);
    } else if (spec.bodyKit === 'suv' && isCar) {
      // Dachreling, Dachkorb mit Gepäckbox und Frontschutzbügel.
      const roofY = boxH + 0.06;
      add(0.07, 0.08, len * 0.52, cx - boxW * 0.36, roofY, cx * 0 + (box.min.z + box.max.z) / 2, trim);
      add(0.07, 0.08, len * 0.52, cx + boxW * 0.36, roofY, (box.min.z + box.max.z) / 2, trim);
      add(boxW * 0.78, 0.07, 0.07, cx, roofY, box.min.z + len * 0.3, trim);
      add(boxW * 0.78, 0.07, 0.07, cx, roofY, box.max.z - len * 0.3, trim);
      add(boxW * 0.62, 0.28, len * 0.36, cx, boxH + 0.26, (box.min.z + box.max.z) / 2, kitMat);
      add(boxW * 0.7, 0.28, 0.1, cx, boxH * 0.34, box.max.z + 0.09, trim);
    } else if (spec.bodyKit === 'muscle' && isCar) {
      // Lufthutze auf der Haube und breiter Ducktail-Heckflügel.
      add(boxW * 0.3, 0.16, len * 0.24, cx, boxH * 0.92, box.max.z - len * 0.3, kitMat);
      add(boxW * 0.22, 0.06, 0.1, cx, boxH * 0.99, box.max.z - len * 0.19, trim);
      add(0.08, 0.24, 0.12, cx - boxW * 0.32, boxH + 0.12, box.min.z + len * 0.06, trim);
      add(0.08, 0.24, 0.12, cx + boxW * 0.32, boxH + 0.12, box.min.z + len * 0.06, trim);
      add(boxW * 0.98, 0.07, len * 0.18, cx, boxH + 0.27, box.min.z + len * 0.03, kitMat);
    } else if (spec.bodyKit === 'hyper' && isCar) {
      // Riesiger Heckflügel, Dachhutze, Frontsplitter und Seitenschweller.
      add(0.08, 0.4, 0.16, cx - boxW * 0.34, boxH + 0.16, box.min.z + len * 0.05, trim);
      add(0.08, 0.4, 0.16, cx + boxW * 0.34, boxH + 0.16, box.min.z + len * 0.05, trim);
      add(boxW * 1.12, 0.07, len * 0.24, cx, boxH + 0.42, box.min.z + len * 0.03, kitMat);
      add(boxW * 0.24, 0.14, len * 0.22, cx, boxH + 0.05, (box.min.z + box.max.z) / 2, glassKit);
      add(boxW * 1.06, 0.06, len * 0.16, cx, 0.14, box.max.z - len * 0.03, trim);
      add(0.08, 0.14, len * 0.4, cx - boxW * 0.5, 0.2, (box.min.z + box.max.z) / 2, kitMat);
      add(0.08, 0.14, len * 0.4, cx + boxW * 0.5, 0.2, (box.min.z + box.max.z) / 2, kitMat);
    } else if (spec.bodyKit === 'bike2' && !isCar) {
      // Große Frontverkleidung, Scheibe und zwei Seitenkoffer.
      add(0.5, 0.44, 0.36, 0, boxH * 0.56, box.max.z - len * 0.16, kitMat);
      add(0.34, 0.24, 0.06, 0, boxH * 0.8, box.max.z - len * 0.07, glassKit);
      add(0.2, 0.3, len * 0.32, -boxW * 0.72, boxH * 0.44, box.min.z + len * 0.32, kitMat);
      add(0.2, 0.3, len * 0.32, boxW * 0.72, boxH * 0.44, box.min.z + len * 0.32, kitMat);
    }
  }

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  let steerNode: THREE.Object3D | null = null;
  const steerAxis = new THREE.Vector3(0, 0.899, -0.438).normalize();
  const byName = (name: string) => model.getObjectByName(name) ?? null;

  if (isCar) {
    const front = ['fl', 'fr'].map((suffix) => byName(`${spec.nodePrefix}_wheel_${suffix}`));
    const rear = ['rl', 'rr'].map((suffix) => byName(`${spec.nodePrefix}_wheel_${suffix}`));
    for (const wheel of front) {
      if (!wheel || !wheel.parent) continue;
      const parent = wheel.parent;
      const pivot = new THREE.Group();
      pivot.name = `${wheel.name}-pivot`;
      pivot.position.copy(wheel.position);
      parent.add(pivot);
      pivot.add(wheel);
      wheel.position.set(0, 0, 0);
      frontPivots.push(pivot);
      wheels.push(wheel);
    }
    for (const wheel of rear) {
      if (wheel) wheels.push(wheel);
    }
  } else {
    const frontWheel = byName(`${spec.nodePrefix}_wheel_front`);
    const rearWheel = byName(`${spec.nodePrefix}_wheel_rear`);
    steerNode = byName(`${spec.nodePrefix}_steering`);
    if (steerNode && frontWheel) steerNode.attach(frontWheel);
    if (frontWheel) wheels.push(frontWheel);
    if (rearWheel) wheels.push(rearWheel);
    const rider = buildRider();
    tilt.add(rider.group);
    ownMaterials.push({ dispose: rider.dispose } as unknown as THREE.Material);
  }

  // Bremslichter (leuchten rot, beim Bremsen stärker).
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x2a0404,
    emissive: 0xff1d0d,
    emissiveIntensity: 0.4,
    roughness: 0.35,
    metalness: 0.1,
  });
  ownMaterials.push(brakeMat);
  {
    const lightGeo = new THREE.BoxGeometry(isCar ? 0.3 : 0.16, 0.11, 0.05);
    ownGeometries.push(lightGeo);
    const rearZ = box.min.z - 0.02;
    const y = isCar ? boxH * 0.58 : Math.min(boxH * 0.78, 0.78);
    const xs = isCar ? [-boxW * 0.31, boxW * 0.31] : [0];
    for (const x of xs) {
      const light = new THREE.Mesh(lightGeo, brakeMat);
      light.position.set(x, y, rearZ);
      light.renderOrder = 2;
      tilt.add(light);
    }
  }

  // Scheinwerfer: EIN SpotLight pro Fahrzeug plus Fake-Kegel auf der Straße.
  const beamColor = 0xfff0d2;
  const headlight = new THREE.SpotLight(beamColor, 0, 85, 0.62, 0.75, 1.4);
  headlight.position.set(0, isCar ? 0.85 : 0.95, isCar ? 1.9 : 0.8);
  headlight.target.position.set(0, 0.15, 28);
  headlight.visible = false;
  headlight.castShadow = false;
  tilt.add(headlight);
  tilt.add(headlight.target);
  // Weiches, realistisches Scheinwerferlicht: der Fake-Kegel am Boden trägt den Großteil,
  // der SpotLight soll helle Steine und Wasser im Abendlicht nicht ausblenden.
  const beamIntensity = isCar ? 430 : 300;

  const lightPoolMat = new THREE.MeshBasicMaterial({
    map: getLightPoolTex(),
    color: 0xfff0d0,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: true,
  });
  ownMaterials.push(lightPoolMat);
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  ownGeometries.push(poolGeo);
  const lightPool = new THREE.Mesh(poolGeo, lightPoolMat);
  lightPool.scale.set(isCar ? 6.2 : 3.4, 1, isCar ? 12.5 : 9.5);
  lightPool.position.set(0, 0.06, isCar ? 8.2 : 6.2);
  lightPool.renderOrder = 3;
  lightPool.visible = false;
  tilt.add(lightPool);

  // Kleine helle Leuchtflächen an den Scheinwerfern vorne.
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6, toneMapped: true });
  ownMaterials.push(glowMat);
  const glowGeo = new THREE.BoxGeometry(isCar ? 0.3 : 0.18, 0.12, 0.04);
  ownGeometries.push(glowGeo);
  const glowMeshes: THREE.Mesh[] = [];
  for (const x of isCar ? [-boxW * 0.31, boxW * 0.31] : [0]) {
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.position.set(x, isCar ? boxH * 0.4 : 0.86, box.max.z + 0.005);
    glow.visible = false;
    tilt.add(glow);
    glowMeshes.push(glow);
  }

  const headlights: THREE.SpotLight[] = [headlight];
  const setHeadlights = (on: boolean) => {
    headlight.visible = on;
    headlight.intensity = on ? beamIntensity : 0;
    lightPool.visible = on;
    for (const glow of glowMeshes) glow.visible = on;
  };
  const setBrake = (on: boolean) => {
    brakeMat.emissiveIntensity = on ? 3.4 : 0.4;
  };
  const setPaint = (color: number | null) => {
    for (const entry of paintMats) {
      if (color === null) entry.mat.color.copy(entry.base);
      else entry.mat.color.set(color);
    }
  };

  return {
    id: spec.id,
    root,
    tilt,
    spec,
    wheels,
    frontPivots,
    steerNode,
    steerAxis,
    headlights,
    setHeadlights,
    setBrake,
    setPaint,
    dispose: () => {
      for (const geo of ownGeometries) geo.dispose();
      for (const mat of ownMaterials) mat.dispose();
      root.removeFromParent();
    },
  };
}

function isDescendant(obj: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}
