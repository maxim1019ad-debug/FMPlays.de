import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BLOOM_LAYER, enableBloom } from '../gfx/Materials';
import { getFlakeNormalMap, getLensNormalMap, getPlateTexture, getRainBeadNormalMap, getTreadNormalMap } from './carTextures';
import type { VehicleTemplate, WheelKey } from './VehicleAssets';
import { clamp, lerp, type VehicleSpec } from './vehicleData';
import {
  DEFAULT_TUNING,
  PAINT_FINISH_VALUES,
  RIM_HEX,
  RIM_SIZES,
  TIRE_VISUAL,
  UNDERGLOW_HEX,
  WINDOW_TINT_VALUES,
  type InteriorStyleId,
  type PaintFinish,
  type RimDesignId,
  type VehicleTuning,
} from './tuning';
import { steeringWheelAngle } from './carView';
import { cargoCapacity } from './cargo';

const upgradedMaterials = new WeakSet<THREE.Material>();
const MODERN_PROCEDURAL_IDS = new Set([
  'piratGT',
  'ranger250',
  'kurier300',
  'cityliner',
  'flitzer130',
  'fernweh240',
  'kompass280',
  'nomade300',
  'kolibri45',
  'kometRS',
  'phantomX',
  'vulkan460',
  'sandfloh400',
  'radlader',
  'kleintransporter',
  'pritsche250',
  'kehrmaschine',
  'funkTaxi',
]);

/** Matrix eines Knotens relativ zu einer Wurzel (nur lokale TRS-Matrizen). */
function matrixRelativeTo(obj: THREE.Object3D, root: THREE.Object3D, out: THREE.Matrix4): THREE.Matrix4 {
  obj.updateMatrix();
  out.copy(obj.matrix);
  let parent = obj.parent;
  while (parent && parent !== root) {
    parent.updateMatrix();
    out.premultiply(parent.matrix);
    parent = parent.parent;
  }
  if (parent === root) {
    root.updateMatrix();
    out.premultiply(root.matrix);
  }
  return out;
}

/** Kopiert und gleicht Attribute an, damit mehrere GLB-Teilgeometrien verschmolzen werden können. */
function normalizedCloneForMerge(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const base = geometry.clone();
  let geo = base.index ? base.toNonIndexed() : base;
  if (geo !== base) {
    base.dispose();
    if (geo === geometry) geo = geometry.clone();
  }
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') geo.deleteAttribute(key);
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) {
    const count = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return geo;
}

/**
 * Verschmilzt direkte Mesh-Kinder einer Gruppe je Material zu einem Mesh.
 * Spart viele Draw Calls (z. B. Grill, Spiegel, Auspuff, Linsen), ohne die Optik zu ändern.
 */
function mergeMeshesByMaterial(
  group: THREE.Group,
  track: (geometry: THREE.BufferGeometry) => THREE.BufferGeometry,
): void {
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (let i = 0; i < group.children.length; i += 1) {
    const child = group.children[i]!;
    if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) continue;
    let list = buckets.get(child.material);
    if (!list) {
      list = [];
      buckets.set(child.material, list);
    }
    list.push(child);
  }
  buckets.forEach((meshes, material) => {
    if (meshes.length < 2) return;
    const geos: THREE.BufferGeometry[] = [];
    let castShadow = false;
    let receiveShadow = false;
    let renderOrder = 0;
    let bloom = false;
    for (const mesh of meshes) {
      mesh.updateMatrix();
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrix);
      geos.push(geo);
      castShadow = castShadow || mesh.castShadow;
      receiveShadow = receiveShadow || mesh.receiveShadow;
      renderOrder = Math.max(renderOrder, mesh.renderOrder);
      if ((mesh.layers.mask & (1 << BLOOM_LAYER)) !== 0) bloom = true;
    }
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    if (!merged) return;
    track(merged);
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.renderOrder = renderOrder;
    if (bloom) enableBloom(mesh);
    for (const old of meshes) group.remove(old);
    group.add(mesh);
  });
}

/** Verbessert Reifen-, Chrom- und Metallmaterialien der Fahrzeugmodelle einmalig (geteilt). */
function upgradeCarPartMaterial(material: THREE.MeshStandardMaterial, label: string): void {
  if (upgradedMaterials.has(material)) return;
  upgradedMaterials.add(material);
  const l = label.toLowerCase();
  if (/tire|tyre|rubber/.test(l)) {
    material.roughness = 0.92;
    material.metalness = 0.02;
    material.envMapIntensity = 0.4;
    material.color.multiplyScalar(0.82);
  } else if (/chrome|metal|rim|alloy|hub|steel|bumper|trim/.test(l)) {
    material.metalness = Math.max(material.metalness, 0.9);
    material.roughness = Math.min(material.roughness, 0.18);
    material.envMapIntensity = Math.max(material.envMapIntensity, 1.65);
  } else if (/glass|window/.test(l)) {
    material.roughness = Math.min(material.roughness, 0.05);
    material.envMapIntensity = Math.max(material.envMapIntensity, 1.8);
  } else if (/leather|interior|seat/.test(l)) {
    material.roughness = Math.max(material.roughness, 0.72);
    material.metalness = 0;
  }
  material.needsUpdate = true;
}

export interface RigVisualState {
  vLong: number;
  speed: number;
  steer: number;
  accel: number;
  braking: boolean;
  handbrake: boolean;
  nitroActive: boolean;
  indicator: -1 | 0 | 1;
  healthFrac: number;
  lightbarOn: boolean;
  engineOn: boolean;
  /** Abblendlicht an (Standard true; aus bei Nacht = Verkehrskontrolle, additiv v8.9). */
  headlightsOn?: boolean;
  /** Zweirad-Schräglage in Radiant (negativ = rechts). */
  lean?: number;
  /** Gabelstapler-Hub 0..1. */
  lift?: number;
  /** Kipplaster-Mulde 0..1. */
  bedTilt?: number;
  /** Bustüren geöffnet. */
  doorsOpen?: boolean;
  /** Fahrrad: gerade am Treten. */
  pedaling?: boolean;
  /** Wank-Faktor der Karosserie (Fahrwerk-Tuning, 1 = Serie). */
  rollScale?: number;
}

interface WheelRig {
  key: WheelKey;
  steerPivot: THREE.Group;
  spinGroup: THREE.Object3D;
  radius: number;
  front: boolean;
  /** Ruhehöhe des Rads (für Plattfuß-Absenkung). */
  baseY: number;
}

/** Bit je Radname für die Plattfuß-Maske (fl=1, fr=2, rl=4, rr=8). */
const WHEEL_FLAT_BIT: Readonly<Record<WheelKey, number>> = { fl: 1, fr: 2, rl: 4, rr: 8 };

/**
 * Darstellung eines Fahrzeugs:
 * - Karosserie (MeshPhysicalMaterial, clearcoat 1.0, einfarbbar) aus CC0-GLB oder prozedural
 * - getönte, glänzende Scheiben
 * - eigene Räder als Knoten (drehen + lenken)
 * - Scheinwerfer (Emissive > 1 + begrenztes SpotLight), Bremslichter, Blinker, Blaulicht/Dachschild
 * - visuelle Karosserie-Neigung (Body-Roll) getrennt vom Physik-Chassis
 */
export class VehicleRig {
  readonly root = new THREE.Group();
  readonly spec: VehicleSpec;

  /** Lokale Radpositionen (x, 0, z) für Skidmarks/Effekte. */
  readonly frontWheelOffsets: THREE.Vector3[] = [];
  readonly rearWheelOffsets: THREE.Vector3[] = [];
  readonly exhaustOffsets: THREE.Vector3[] = [];

  private readonly bodyRoll = new THREE.Group();
  private readonly modelContainer = new THREE.Group();
  private readonly overlayGroup = new THREE.Group();
  /** Zusätzliche Detail-Optik (Grill, Linsen, Schilder, Auspuff, Spiegel, Spoiler, Innenraum). */
  private readonly detailGroup = new THREE.Group();
  /** Nummernschilder (fiktiv) – auch bei echten GLB-Modellen ergänzt. */
  private readonly plateGroup = new THREE.Group();
  /** Sichtbare Kratzer bei Blechschaden (v8.7). */
  private readonly damageGroup = new THREE.Group();
  private readonly scratchMeshes: THREE.Mesh[] = [];
  /** Ladung als einfache Holzkisten auf der Pritsche / dem Dach (v8.7). */
  private readonly cargoGroup = new THREE.Group();
  private readonly cargoMeshes: THREE.Object3D[] = [];

  private readonly bodyMaterial: THREE.MeshPhysicalMaterial;
  private readonly glassMaterial: THREE.MeshPhysicalMaterial;
  private readonly lensMaterial: THREE.MeshPhysicalMaterial;
  private readonly headMaterial: THREE.MeshStandardMaterial;
  private readonly tailMaterial: THREE.MeshStandardMaterial;
  private readonly indicatorLeftMaterial: THREE.MeshStandardMaterial;
  private readonly indicatorRightMaterial: THREE.MeshStandardMaterial;
  private readonly lightbarRedMaterial: THREE.MeshStandardMaterial;
  private readonly lightbarBlueMaterial: THREE.MeshStandardMaterial;
  private readonly roofSignMaterial: THREE.MeshStandardMaterial;
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly shadowMeshes: THREE.Mesh[] = [];
  /** Felgen-Materialien (prozedural oder geklonte GLB-Felgen) für die Felgenfarbe. */
  private readonly rimMaterials: THREE.MeshStandardMaterial[] = [];
  /** Tuning-Anbauteile (Heckflügel, Frontspoiler, Dachgepäck) getrennt vom Detail-Overlay. */
  private readonly kitGroup = new THREE.Group();
  private readonly kitWing = new THREE.Group();
  private readonly kitFrontLip = new THREE.Group();
  private readonly kitRoofRack = new THREE.Group();
  // Erweiterte Optik (v3.9): Spoiler, Schweller, Hutze, Endrohre, Aufkleber, Zweifarbe, Unterbodenlicht.
  private readonly kitSpoilerLip = new THREE.Group();
  private readonly kitSpoilerGt = new THREE.Group();
  private readonly kitSkirts = new THREE.Group();
  private readonly kitScoopRoof = new THREE.Group();
  private readonly kitScoopHood = new THREE.Group();
  private readonly kitExhaustDual = new THREE.Group();
  private readonly kitExhaustQuad = new THREE.Group();
  private readonly kitDecalStripes = new THREE.Group();
  private readonly kitDecalSide = new THREE.Group();
  private readonly kitDecalNumber = new THREE.Group();
  private readonly kitDecalCarbon = new THREE.Group();
  private readonly kitTwoTone = new THREE.Group();
  private readonly kitUnderglow = new THREE.Group();
  private underglowMat: THREE.MeshStandardMaterial | null = null;
  private accentMat: THREE.MeshStandardMaterial | null = null;
  private decalMat: THREE.MeshStandardMaterial | null = null;
  private carbonMat: THREE.MeshStandardMaterial | null = null;
  private rimAccentStyle: RimDesignId | 'none' = 'none';
  private rimAccentWheelCount = 0;
  private rimAccentMat: THREE.MeshStandardMaterial | null = null;
  private rimAccentObjects: THREE.Object3D[] = [];
  private interiorStyle: InteriorStyleId = 'stock';
  private steeringWheelMat: THREE.MeshStandardMaterial | null = null;
  private seatMat: THREE.MeshStandardMaterial | null = null;
  private seatAccentMat: THREE.MeshStandardMaterial | null = null;
  private dashTrimMat: THREE.MeshStandardMaterial | null = null;
  private finish: PaintFinish = DEFAULT_TUNING.finish;

  private readonly wheels: WheelRig[] = [];
  /** Platte Reifen als Bit-Maske (fl=1, fr=2, rl=4, rr=8). */
  private flatMask = 0;
  private readonly lightbarGroup = new THREE.Group();
  private readonly roofSignGroup = new THREE.Group();
  /** Zweirad-Fahrerfigur mit Helm (statt Auto-Fahrer). */
  private readonly riderGroup = new THREE.Group();
  /** Sonderanbauteile (Gabel, Bustüren, Kupplung) unabhängig vom GLB. */
  private readonly specialGroup = new THREE.Group();
  private readonly liftGroup = new THREE.Group();
  private readonly doorPanels: Array<{ mesh: THREE.Mesh; closedZ: number; openZ: number }> = [];
  private readonly riderLegs: THREE.Object3D[] = [];
  private tipperNode: THREE.Object3D | null = null;
  private tipperBaseRotX = 0;
  private readonly isTwoWheeler: boolean;
  private isBikeBicycle = false;
  /** Innenraum (Armaturenbrett, Sitze, Türverkleidung, Rückspiegel) – nur bei Innenansicht sichtbar. */
  private readonly interiorGroup = new THREE.Group();
  /** Fahrerfigur (Rumpf, Kopf, Beine, Arme) – von außen durch die Scheiben sichtbar. */
  private readonly driverBodyGroup = new THREE.Group();
  /** Lenkrad + Hände am Kranz (drehen sich beim Lenken mit). */
  private readonly steeringGroup = new THREE.Group();
  private readonly steeringWheel = new THREE.Group();
  private readonly glassMeshes: THREE.Mesh[] = [];
  private readonly interiorLight: THREE.PointLight;
  private interiorBuilt = false;
  private interiorViewActive = false;
  /** Scheibenwischer (nur Spielerauto bei Regen, einfache angedeutete Arme). */
  private readonly wiperGroup = new THREE.Group();
  private readonly wiperArms: THREE.Group[] = [];
  private wiperActive = false;
  private wiperPhase = 0;
  private readonly headSpot: THREE.SpotLight;
  private readonly allBodyMeshes: THREE.Mesh[] = [];
  /** Ketten-Laufrollen beim Panzer (drehen mit der Geschwindigkeit). */
  private readonly tankWheels: Array<{ mesh: THREE.Object3D; radius: number }> = [];
  /** Anbauteile (Turm, Dach-MG) am Fahrzeug-Rumpf. */
  attachToRoot(object: THREE.Object3D): void {
    this.root.add(object);
  }

  private hasTemplate = false;
  /** Lackfarbe zur Laufzeit (z. B. gekapertes NPC-Auto); null = Spec-Farbe. */
  private paintColor: number | null = null;
  private roll = 0;
  private pitch = 0;
  /** Fahrwerk-Tuning: tieferer Karosserie-Schwerpunkt (m). */
  private suspensionDrop = 0;
  private spinAngle = 0;
  private time = 0;
  private indicatorPhase = 0;
  private lightbarPhase = 0;
  private brakeGlow = 1.2;
  private wetness = 0;
  private snowCover = 0;
  private readonly snowTint = new THREE.Color(0.9, 0.93, 0.97);
  private lodFar = false;
  private destroyedVisual = false;
  private disposed = false;

  constructor(spec: VehicleSpec) {
    this.spec = spec;
    this.isTwoWheeler = spec.category === 'bike' || spec.category === 'bicycle';
    this.isBikeBicycle = spec.category === 'bicycle';
    this.root.name = `Vehicle_${spec.id}`;
    this.bodyRoll.name = 'BodyRoll';
    this.root.add(this.bodyRoll);
    this.bodyRoll.add(this.modelContainer);
    this.bodyRoll.add(this.detailGroup);
    this.bodyRoll.add(this.overlayGroup);
    this.overlayGroup.name = 'Lights';
    this.detailGroup.name = 'Details';
    this.plateGroup.name = 'Plates';
    this.bodyRoll.add(this.plateGroup);

    // Innenraum (erst bei Bedarf gebaut), Fahrerfigur und Lenkrad.
    this.interiorGroup.name = 'Interior';
    this.interiorGroup.visible = false;
    this.bodyRoll.add(this.interiorGroup);
    this.driverBodyGroup.name = 'DriverBody';
    this.bodyRoll.add(this.driverBodyGroup);
    this.steeringGroup.name = 'Steering';
    this.bodyRoll.add(this.steeringGroup);
    this.riderGroup.name = 'Rider';
    this.riderGroup.visible = false;
    this.bodyRoll.add(this.riderGroup);
    this.specialGroup.name = 'Special';
    this.bodyRoll.add(this.specialGroup);
    this.interiorLight = new THREE.PointLight(0xffe2b8, 0, 4.5, 2);
    this.interiorLight.name = 'InteriorLight';
    this.interiorLight.visible = false;
    this.bodyRoll.add(this.interiorLight);

    const halfW = spec.halfWidth;
    const halfL = spec.halfLength;
    const H = spec.height;

    this.bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: spec.bodyColor,
      metalness: 0.58,
      roughness: 0.3,
      clearcoat: 1.0,
      clearcoatRoughness: 0.035,
      envMapIntensity: 1.7,
      // Metallic-Flake: feine Normalmap unter dem Klarlack
      normalMap: getFlakeNormalMap(),
      normalScale: new THREE.Vector2(0.05, 0.05),
      // Regentropfen auf dem Klarlack (nur bei Regen aktiv, siehe setWetness).
      clearcoatNormalMap: getRainBeadNormalMap(),
      clearcoatNormalScale: new THREE.Vector2(0, 0),
      sheen: 0.18,
      sheenColor: new THREE.Color(0xffffff),
      sheenRoughness: 0.3,
    });
    this.ownedMaterials.push(this.bodyMaterial);

    this.glassMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x14222c,
      metalness: 0.32,
      roughness: 0.035,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      // Leicht getönt, aber durchsichtig genug, um den Fahrer von außen zu sehen.
      opacity: 0.46,
      envMapIntensity: 2.25,
      reflectivity: 0.75,
    });
    this.ownedMaterials.push(this.glassMaterial);

    this.lensMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xd8e4ee,
      metalness: 0.0,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.36,
      envMapIntensity: 2.4,
      normalMap: getLensNormalMap(),
      normalScale: new THREE.Vector2(0.35, 0.35),
      depthWrite: false,
    });
    this.ownedMaterials.push(this.lensMaterial);

    this.headMaterial = new THREE.MeshStandardMaterial({
      color: 0x33322a,
      emissive: new THREE.Color(0xfff4d6),
      emissiveIntensity: 2.4,
      roughness: 0.16,
      metalness: 0.15,
    });
    this.ownedMaterials.push(this.headMaterial);

    this.tailMaterial = new THREE.MeshStandardMaterial({
      color: 0x4a0606,
      emissive: new THREE.Color(0xff1a10),
      emissiveIntensity: 1.2,
      roughness: 0.14,
      metalness: 0.25,
    });
    this.ownedMaterials.push(this.tailMaterial);

    this.indicatorLeftMaterial = new THREE.MeshStandardMaterial({
      color: 0x3a2500,
      emissive: new THREE.Color(0xff9a1a),
      emissiveIntensity: 0.1,
      roughness: 0.35,
    });
    this.indicatorRightMaterial = this.indicatorLeftMaterial.clone();
    this.ownedMaterials.push(this.indicatorLeftMaterial, this.indicatorRightMaterial);

    this.lightbarRedMaterial = new THREE.MeshStandardMaterial({
      color: 0x3a0505,
      emissive: new THREE.Color(0xff1630),
      emissiveIntensity: 0.1,
      roughness: 0.25,
    });
    this.lightbarBlueMaterial = new THREE.MeshStandardMaterial({
      color: 0x05103a,
      emissive: new THREE.Color(0x1e5bff),
      emissiveIntensity: 0.1,
      roughness: 0.25,
    });
    this.roofSignMaterial = new THREE.MeshStandardMaterial({
      color: 0x3a2c05,
      emissive: new THREE.Color(0xffcf5a),
      emissiveIntensity: 1.4,
      roughness: 0.4,
    });
    this.ownedMaterials.push(this.lightbarRedMaterial, this.lightbarBlueMaterial, this.roofSignMaterial);

    // ------------------------------------------------------------ Leuchten-Overlays
    const headY = this.estimateHeadlightY();
    const headGeo = this.trackGeometry(new THREE.BoxGeometry(0.34, 0.12, 0.06));
    const tailGeo = this.trackGeometry(new THREE.BoxGeometry(0.38, 0.11, 0.06));
    const indicatorGeo = this.trackGeometry(new THREE.BoxGeometry(0.1, 0.09, 0.06));
    const lensGeo = this.trackGeometry(new THREE.BoxGeometry(0.4, 0.17, 0.05));
    const tailLensGeo = this.trackGeometry(new THREE.BoxGeometry(0.44, 0.15, 0.035));
    const projectorGeo = this.trackGeometry(new THREE.SphereGeometry(0.065, 12, 8));
    const chromeLampMat = new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.12, metalness: 1.0, envMapIntensity: 1.9 });
    const tailLensMat = new THREE.MeshPhysicalMaterial({
      color: 0x7a0a0a,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      transparent: true,
      opacity: 0.55,
      envMapIntensity: 2.0,
    });
    this.ownedMaterials.push(chromeLampMat, tailLensMat);
    const headX = halfW - 0.3;
    for (const side of [1, -1]) {
      const head = new THREE.Mesh(headGeo, this.headMaterial);
      head.position.set(side * headX, headY, halfL - 0.015);
      head.name = 'HeadlightOverlay';
      enableBloom(head);
      this.overlayGroup.add(head);
      // Klarglas-Linse + Chromreflektor + Projektorlinse
      const lens = new THREE.Mesh(lensGeo, this.lensMaterial);
      lens.position.set(side * headX, headY, halfL + 0.02);
      lens.renderOrder = 3;
      this.overlayGroup.add(lens);
      const reflector = new THREE.Mesh(this.trackGeometry(new THREE.CylinderGeometry(0.12, 0.14, 0.04, 14)), chromeLampMat);
      reflector.rotation.x = Math.PI / 2;
      reflector.position.set(side * headX, headY, halfL + 0.005);
      this.overlayGroup.add(reflector);
      const projector = new THREE.Mesh(projectorGeo, this.headMaterial);
      projector.position.set(side * (headX - 0.03), headY, halfL + 0.03);
      this.overlayGroup.add(projector);
      const tail = new THREE.Mesh(tailGeo, this.tailMaterial);
      tail.position.set(side * headX, headY + 0.04, -halfL + 0.015);
      tail.name = 'TaillightOverlay';
      enableBloom(tail);
      this.overlayGroup.add(tail);
      const tailLens = new THREE.Mesh(tailLensGeo, tailLensMat);
      tailLens.position.set(side * headX, headY + 0.04, -halfL - 0.02);
      tailLens.renderOrder = 3;
      this.overlayGroup.add(tailLens);
      const frontIndicator = new THREE.Mesh(indicatorGeo, side > 0 ? this.indicatorLeftMaterial : this.indicatorRightMaterial);
      frontIndicator.position.set(side * (halfW - 0.06), headY - 0.01, halfL - 0.02);
      enableBloom(frontIndicator);
      this.overlayGroup.add(frontIndicator);
      const rearIndicator = new THREE.Mesh(indicatorGeo, side > 0 ? this.indicatorLeftMaterial : this.indicatorRightMaterial);
      rearIndicator.position.set(side * (halfW - 0.08), headY + 0.06, -halfL + 0.02);
      enableBloom(rearIndicator);
      this.overlayGroup.add(rearIndicator);
    }

    // ------------------------------------------------------------ Blaulicht / Dachschild
    const barBaseGeo = this.trackGeometry(new THREE.BoxGeometry(1.02, 0.06, 0.28));
    const barMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.5, metalness: 0.5 });
    this.ownedMaterials.push(barMat);
    const barBase = new THREE.Mesh(barBaseGeo, barMat);
    const barHalfGeo = this.trackGeometry(new THREE.BoxGeometry(0.42, 0.12, 0.24));
    const redHalf = new THREE.Mesh(barHalfGeo, this.lightbarRedMaterial);
    redHalf.position.set(0.24, 0.07, 0);
    const blueHalf = new THREE.Mesh(barHalfGeo, this.lightbarBlueMaterial);
    blueHalf.position.set(-0.24, 0.07, 0);
    const barY = H - (spec.classId === 'police' ? 0.02 : 0.0);
    this.lightbarGroup.position.set(0, barY, -0.25);
    enableBloom(redHalf);
    enableBloom(blueHalf);
    this.lightbarGroup.add(barBase, redHalf, blueHalf);
    this.lightbarGroup.visible = spec.hasLightbar;
    this.bodyRoll.add(this.lightbarGroup);

    const roofGeo = this.trackGeometry(new THREE.BoxGeometry(0.52, 0.15, 0.2));
    const roofSign = new THREE.Mesh(roofGeo, this.roofSignMaterial);
    this.roofSignGroup.position.set(0, H - 0.01, -0.15);
    enableBloom(roofSign);
    this.roofSignGroup.add(roofSign);
    this.roofSignGroup.visible = spec.hasRoofSign;
    this.bodyRoll.add(this.roofSignGroup);

    // ------------------------------------------------------------ Begrenztes SpotLight (nur Spielerauto)
    this.headSpot = new THREE.SpotLight(0xfff2d2, 0, 26, 0.52, 0.65, 1.6);
    this.headSpot.position.set(0, headY, halfL + 0.05);
    this.headSpot.target.position.set(0, 0.05, halfL + 12);
    this.headSpot.castShadow = false;
    this.headSpot.visible = false;
    this.bodyRoll.add(this.headSpot);
    this.bodyRoll.add(this.headSpot.target);

    for (const side of [1, -1]) {
      this.exhaustOffsets.push(new THREE.Vector3(side * 0.36, 0.26, -halfL - 0.02));
    }

    // Scheibenwischer: zwei schmale Arme an der Frontscheibe, die bei Regen wischen.
    this.wiperGroup.name = 'Wipers';
    const wiperMat = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.75, metalness: 0.2 });
    this.ownedMaterials.push(wiperMat);
    const wiperGeo = this.trackGeometry(new THREE.BoxGeometry(0.035, 0.52, 0.018));
    wiperGeo.translate(0, 0.26, 0);
    for (const side of [1, -1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * halfW * 0.38, H * 0.56, halfL * 0.26);
      pivot.rotation.x = -0.3;
      pivot.add(new THREE.Mesh(wiperGeo, wiperMat));
      this.wiperGroup.add(pivot);
      this.wiperArms.push(pivot);
    }
    this.wiperGroup.visible = false;
    this.bodyRoll.add(this.wiperGroup);

    // Tuning-Anbauteile (Heckflügel, Frontspoiler, Dachgepäck): sichtbar per Tuning, für GLB und prozedural.
    this.kitGroup.name = 'TuningKits';
    this.kitGroup.add(
      this.kitWing,
      this.kitFrontLip,
      this.kitRoofRack,
      this.kitSpoilerLip,
      this.kitSpoilerGt,
      this.kitSkirts,
      this.kitScoopRoof,
      this.kitScoopHood,
      this.kitExhaustDual,
      this.kitExhaustQuad,
      this.kitDecalStripes,
      this.kitDecalSide,
      this.kitDecalNumber,
      this.kitDecalCarbon,
      this.kitTwoTone,
      this.kitUnderglow,
    );
    this.bodyRoll.add(this.kitGroup);
    const carLike =
      !spec.category ||
      spec.category === 'car' ||
      spec.category === 'pickup' ||
      spec.category === 'truck' ||
      spec.category === 'bus' ||
      spec.category === 'construction';
    if (carLike) {
      this.buildTuningKits();
      // Detail-Optik (unabhängig vom Template): Grill, Schilder, Auspuff, Spiegel, Spoiler, Innenraum.
      this.buildDetailOverlay(headY);
      // Fahrerfigur + Lenkrad (immer sichtbar, auch von außen durch die Scheiben).
      this.buildCabin();
    } else {
      this.kitGroup.visible = false;
    }
    if (this.isTwoWheeler) {
      this.buildTwoWheelerParts();
    }
    this.buildSpecialParts();
    // Detail- und Leuchten-Meshes je Material bündeln (aus ~46 werden ~12 Draw Calls).
    mergeMeshesByMaterial(this.detailGroup, (geo) => this.trackGeometry(geo));
    mergeMeshesByMaterial(this.plateGroup, (geo) => this.trackGeometry(geo));
    mergeMeshesByMaterial(this.overlayGroup, (geo) => this.trackGeometry(geo));

    // Start: prozeduraler Bau, bis ein GLB-Template geladen ist.
    this.buildProcedural();
    // Schadens-Kratzer und Ladungs-Kisten liegen über dem Modell (unabhängig vom Template).
    this.damageGroup.name = 'DamageScratches';
    this.cargoGroup.name = 'CargoBoxes';
    this.bodyRoll.add(this.damageGroup, this.cargoGroup);
    this.buildDamageScratches();
    this.buildCargoBoxes();
  }

  private trackGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.ownedGeometries.push(geometry);
    return geometry;
  }

  private estimateHeadlightY(): number {
    const H = this.spec.height;
    switch (this.spec.classId) {
      case 'suv':
        return H * 0.5;
      case 'sport':
      case 'muscle':
        return H * 0.42;
      default:
        return H * 0.44;
    }
  }

  get usesTemplate(): boolean {
    return this.hasTemplate;
  }

  /** Aktuelle Lackfarbe (Hex) – für Speichern und Umlackieren. */
  get bodyColor(): number {
    return this.paintColor ?? this.spec.bodyColor;
  }

  /** Setzt die Lackfarbe (z. B. beim Kavern die Farbe des NPC-Autos übernehmen). */
  setBodyColor(color: number): void {
    if (!Number.isFinite(color)) return;
    this.paintColor = color;
    this.bodyMaterial.color.setHex(color);
    this.bodyMaterial.needsUpdate = true;
  }

  /** Führt die gespeicherte Lackfarbe zurück auf die Werksfarbe. */
  resetBodyColor(): void {
    this.paintColor = null;
    if (!this.bodyMaterial.map) this.bodyMaterial.color.setHex(this.spec.bodyColor);
    this.bodyMaterial.needsUpdate = true;
  }

  /** Wendet das Werkstatt-Tuning optisch an (Lack, Scheiben, Felgen, Reifen, Anbauteile). */
  applyTuning(rawTuning: VehicleTuning): void {
    const tuning: VehicleTuning = { ...DEFAULT_TUNING, ...rawTuning };
    this.finish = tuning.finish;
    if (tuning.color !== null) this.setBodyColor(tuning.color);
    else this.resetBodyColor();
    this.applyPaintFinish();

    const tint = WINDOW_TINT_VALUES[tuning.tint] ?? WINDOW_TINT_VALUES.medium;
    this.glassMaterial.opacity = tint.opacity;
    this.glassMaterial.color.setHex(tint.color);
    this.glassMaterial.needsUpdate = true;

    const rimHex = RIM_HEX[tuning.rims] ?? RIM_HEX.silver;
    for (const material of this.rimMaterials) {
      material.color.setHex(rimHex);
      material.metalness = tuning.rims === 'white' || tuning.rims === 'red' ? 0.55 : 1.0;
      material.roughness = tuning.rims === 'white' || tuning.rims === 'red' ? 0.3 : 0.14;
      material.needsUpdate = true;
    }

    // Fahrwerk: Stufe 1/2 legt die Karosserie sichtbar tiefer und härter.
    const suspLevel = tuning.suspension ?? 0;
    this.suspensionDrop = this.isTwoWheeler ? 0 : suspLevel >= 2 ? 0.075 : suspLevel === 1 ? 0.04 : 0;

    const tire = TIRE_VISUAL[tuning.tires] ?? TIRE_VISUAL.standard;
    const rimSize = RIM_SIZES.find((s) => s.level === (tuning.rimSize ?? 0)) ?? RIM_SIZES[0]!;
    for (const wheel of this.wheels) {
      wheel.steerPivot.scale.set(tire.width * rimSize.scale, tire.size * rimSize.scale, tire.size * rimSize.scale);
    }

    const allowKits = !this.isTwoWheeler && this.spec.category !== 'trailer' && this.spec.category !== 'train';
    this.kitWing.visible = allowKits && tuning.bodyKit === 'wing';
    this.kitFrontLip.visible = allowKits && tuning.bodyKit === 'frontLip';
    this.kitRoofRack.visible = allowKits && tuning.bodyKit === 'roofRack';

    // Erweiterte Optik (v3.9).
    const spoiler = tuning.spoiler ?? 'none';
    this.kitSpoilerLip.visible = allowKits && spoiler === 'lip';
    this.kitSpoilerGt.visible = allowKits && spoiler === 'gt';
    this.kitSkirts.visible = allowKits && (tuning.skirts ?? 'none') === 'sport';
    this.kitScoopRoof.visible = allowKits && (tuning.scoop ?? 'none') === 'roof';
    this.kitScoopHood.visible = allowKits && (tuning.scoop ?? 'none') === 'hood';
    this.kitExhaustDual.visible = allowKits && (tuning.exhaustTip ?? 'stock') === 'dual';
    this.kitExhaustQuad.visible = allowKits && (tuning.exhaustTip ?? 'stock') === 'quad';
    const decal = tuning.decal ?? 'none';
    this.kitDecalStripes.visible = allowKits && decal === 'stripes';
    this.kitDecalSide.visible = allowKits && decal === 'sideStripes';
    this.kitDecalNumber.visible = allowKits && decal === 'number';
    this.kitDecalCarbon.visible = allowKits && decal === 'carbon';
    const accent = tuning.accentColor ?? null;
    this.kitTwoTone.visible = allowKits && accent !== null;
    if (this.accentMat) {
      this.accentMat.color.setHex(accent ?? 0xf2f2f0);
      this.accentMat.needsUpdate = true;
    }
    if (this.decalMat) {
      this.decalMat.color.setHex(accent ?? 0xf2f2f0);
      this.decalMat.needsUpdate = true;
    }
    const glowHex = UNDERGLOW_HEX[tuning.underglow ?? 'off'] ?? null;
    this.kitUnderglow.visible = allowKits && glowHex !== null;
    if (this.underglowMat && glowHex !== null) {
      this.underglowMat.color.setHex(glowHex);
      this.underglowMat.emissive.setHex(glowHex);
      this.underglowMat.needsUpdate = true;
    }
    this.applyRimAccents(tuning.rimStyle ?? 'stock', rimHex);
    this.applyInteriorStyle(tuning.interior ?? 'stock');
  }

  /** Setzt Felgen-Design-Akzente an allen Rädern (sichtbar in Vorschau und Fahrt). */
  private applyRimAccents(style: RimDesignId, rimHex: number): void {
    if (this.rimAccentMat) {
      this.rimAccentMat.color.setHex(rimHex);
      this.rimAccentMat.needsUpdate = true;
    }
    const needsRebuild =
      this.rimAccentStyle !== style ||
      this.rimAccentWheelCount !== this.wheels.length ||
      (style !== 'stock' && this.rimAccentObjects.length > 0 && !this.rimAccentObjects[0]!.parent);
    if (!needsRebuild) return;
    for (const obj of this.rimAccentObjects) obj.removeFromParent();
    this.rimAccentObjects.length = 0;
    this.rimAccentStyle = style;
    this.rimAccentWheelCount = this.wheels.length;
    if (style === 'stock' || this.wheels.length === 0) return;
    if (!this.rimAccentMat) {
      this.rimAccentMat = new THREE.MeshStandardMaterial({ color: rimHex, roughness: 0.16, metalness: 1.0, envMapIntensity: 1.9 });
      this.ownedMaterials.push(this.rimAccentMat);
    }
    for (const wheel of this.wheels) {
      const r = wheel.radius;
      const side = wheel.steerPivot.position.x >= 0 ? 1 : -1;
      const group = new THREE.Group();
      group.name = 'RimAccent';
      const addMesh = (geo: THREE.BufferGeometry, x: number, y = 0, z = 0): void => {
        const mesh = new THREE.Mesh(this.trackGeometry(geo), this.rimAccentMat!);
        mesh.position.set(x, y, z);
        group.add(mesh);
      };
      if (style === 'spoke') {
        const ring = new THREE.TorusGeometry(r * 0.62, r * 0.06, 6, 20);
        ring.rotateY(Math.PI / 2);
        addMesh(ring, side * 0.14);
        for (let i = 0; i < 5; i += 1) {
          const a = (i / 5) * Math.PI * 2;
          const spoke = new THREE.BoxGeometry(0.04, r * 0.56, r * 0.12);
          spoke.translate(0, r * 0.3, 0);
          spoke.rotateX(a);
          addMesh(spoke, side * 0.14);
        }
      } else if (style === 'mesh') {
        const ring = new THREE.TorusGeometry(r * 0.64, r * 0.045, 6, 24);
        ring.rotateY(Math.PI / 2);
        addMesh(ring, side * 0.14);
        for (let i = 0; i < 10; i += 1) {
          const a = (i / 10) * Math.PI * 2;
          const spoke = new THREE.BoxGeometry(0.025, r * 0.6, r * 0.05);
          spoke.translate(0, r * 0.3, 0);
          spoke.rotateX(a);
          addMesh(spoke, side * 0.145);
        }
      } else if (style === 'dish') {
        const lip = new THREE.TorusGeometry(r * 0.68, r * 0.09, 8, 24);
        lip.rotateY(Math.PI / 2);
        addMesh(lip, side * 0.155);
        const dish = new THREE.CylinderGeometry(r * 0.5, r * 0.58, 0.09, 20);
        dish.rotateZ(Math.PI / 2);
        addMesh(dish, side * 0.11);
      }
      wheel.spinGroup.add(group);
      this.rimAccentObjects.push(group);
    }
  }

  /** Färbt Lenkrad und Sitze je Innenraum-Stil. */
  private applyInteriorStyle(style: InteriorStyleId): void {
    this.interiorStyle = style;
    const palette: Record<InteriorStyleId, { wheel: number; seat: number; accent: number; trim: number }> = {
      stock: { wheel: 0x15171b, seat: 0x2a2d33, accent: 0x3a3f48, trim: 0x23262c },
      sport: { wheel: 0xb3202c, seat: 0x1c1e22, accent: 0xd7263d, trim: 0x2a2d33 },
      luxury: { wheel: 0x5a3a1e, seat: 0xc9b08a, accent: 0x8a6a3e, trim: 0x6b4a2a },
      race: { wheel: 0x22252a, seat: 0x14161a, accent: 0xff7f11, trim: 0x2c2f36 },
    };
    const p = palette[style] ?? palette.stock;
    const paint = (mat: THREE.MeshStandardMaterial | null, color: number, rough?: number): void => {
      if (!mat) return;
      mat.color.setHex(color);
      if (rough !== undefined) mat.roughness = rough;
      mat.needsUpdate = true;
    };
    paint(this.steeringWheelMat, p.wheel, style === 'race' ? 0.95 : style === 'luxury' ? 0.45 : 0.7);
    if (this.steeringWheelMat) this.steeringWheelMat.metalness = style === 'race' ? 0.05 : 0.15;
    paint(this.seatMat, p.seat, style === 'luxury' ? 0.62 : 0.9);
    paint(this.seatAccentMat, p.accent, 0.85);
    paint(this.dashTrimMat, p.trim, 0.7);
  }

  private applyPaintFinish(): void {
    const f = PAINT_FINISH_VALUES[this.finish] ?? PAINT_FINISH_VALUES.gloss;
    this.bodyMaterial.metalness = f.metalness;
    this.bodyMaterial.roughness = f.roughness;
    this.bodyMaterial.clearcoat = f.clearcoat;
    this.bodyMaterial.clearcoatRoughness = f.clearcoatRoughness;
    this.bodyMaterial.envMapIntensity = f.envMapIntensity;
    this.bodyMaterial.needsUpdate = true;
  }

  /** Baut die 3 wählbaren Anbauteile als echte Meshes am Karosserie-Knoten. */
  private buildTuningKits(): void {
    const spec = this.spec;
    const W = spec.halfWidth * 2;
    const L = spec.halfLength * 2;
    const H = spec.height;
    const dark = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.62, metalness: 0.45, envMapIntensity: 0.7 });
    this.ownedMaterials.push(dark);
    const add = (group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): void => {
      const mesh = new THREE.Mesh(this.trackGeometry(geo), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      group.add(mesh);
    };

    // Heckflügel: Flügelblatt in Wagenfarbe, Endplatten und Stützen dunkel.
    const wingZ = -spec.halfLength * 0.86;
    const wingY = H * 0.86;
    add(this.kitWing, new THREE.BoxGeometry(W * 0.86, 0.06, 0.36), this.bodyMaterial, 0, wingY, wingZ);
    for (const side of [1, -1]) {
      add(this.kitWing, new THREE.BoxGeometry(0.05, 0.2, 0.4), dark, side * W * 0.44, wingY + 0.02, wingZ);
      add(this.kitWing, new THREE.BoxGeometry(0.07, 0.24, 0.12), dark, side * W * 0.28, wingY - 0.15, wingZ);
    }

    // Frontspoiler: Splitter + zwei kleine Leitbleche.
    const lipZ = spec.halfLength + 0.1;
    add(this.kitFrontLip, new THREE.BoxGeometry(W * 0.98, 0.05, 0.34), dark, 0, 0.24, lipZ);
    for (const side of [1, -1]) {
      add(this.kitFrontLip, new THREE.BoxGeometry(0.05, 0.16, 0.28), this.bodyMaterial, side * W * 0.42, 0.34, lipZ - 0.02);
    }

    // Dachgepäckträger: zwei Längsreling + drei Querträger.
    const rackY = H + 0.05;
    for (const side of [1, -1]) {
      add(this.kitRoofRack, new THREE.BoxGeometry(0.06, 0.06, L * 0.42), dark, side * W * 0.34, rackY, -L * 0.04);
    }
    for (const z of [-L * 0.13, -L * 0.04, L * 0.05]) {
      add(this.kitRoofRack, new THREE.BoxGeometry(W * 0.74, 0.05, 0.06), dark, 0, rackY + 0.015, z);
    }

    // ---- Erweiterte Optik (v3.9): eigene Materialien für Akzent, Aufkleber, Carbon, Unterbodenlicht.
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.12, metalness: 1.0, envMapIntensity: 2.0 });
    this.accentMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.28, metalness: 0.6, envMapIntensity: 1.7 });
    this.decalMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.35, metalness: 0.3 });
    this.carbonMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.42, metalness: 0.55, envMapIntensity: 1.1 });
    this.underglowMat = new THREE.MeshStandardMaterial({
      color: 0x0a0b0d,
      emissive: new THREE.Color(0x18e0ff),
      emissiveIntensity: 2.6,
      roughness: 0.6,
      metalness: 0.1,
    });
    this.ownedMaterials.push(chrome, this.accentMat, this.decalMat, this.carbonMat, this.underglowMat);
    const glowMat = this.underglowMat;

    // Spoiler: Lippe (dezent) und GT-Flügel (groß, in Wagenfarbe).
    add(this.kitSpoilerLip, new THREE.BoxGeometry(W * 0.82, 0.055, 0.3), this.bodyMaterial, 0, H * 0.64, -spec.halfLength * 0.965);
    add(this.kitSpoilerGt, new THREE.BoxGeometry(W * 0.94, 0.07, 0.44), this.bodyMaterial, 0, H * 0.9, -spec.halfLength * 0.9);
    for (const side of [1, -1]) {
      add(this.kitSpoilerGt, new THREE.BoxGeometry(0.055, 0.26, 0.48), this.accentMat, side * W * 0.48, H * 0.93, -spec.halfLength * 0.9);
      add(this.kitSpoilerGt, new THREE.BoxGeometry(0.07, 0.3, 0.14), dark, side * W * 0.3, H * 0.76, -spec.halfLength * 0.9);
    }

    // Seitenschweller: dunkle Leisten + Akzentkante.
    for (const side of [1, -1]) {
      add(this.kitSkirts, new THREE.BoxGeometry(0.1, 0.16, L * 0.64), dark, side * (spec.halfWidth + 0.02), 0.3, 0);
      add(this.kitSkirts, new THREE.BoxGeometry(0.035, 0.05, L * 0.6), this.accentMat, side * (spec.halfWidth + 0.075), 0.36, 0);
    }

    // Lufthutzen: Dachaufsatz und Motorhauben-Hutze.
    add(this.kitScoopRoof, new THREE.BoxGeometry(0.52, 0.13, 0.72), this.accentMat, 0, H + 0.1, -L * 0.08);
    add(this.kitScoopRoof, new THREE.BoxGeometry(0.36, 0.07, 0.18), dark, 0, H + 0.15, L * 0.22);
    add(this.kitScoopHood, new THREE.BoxGeometry(0.5, 0.11, 0.74), this.accentMat, 0, H * 0.66, L * 0.24);
    add(this.kitScoopHood, new THREE.BoxGeometry(0.34, 0.06, 0.16), dark, 0, H * 0.71, L * 0.34);

    // Auspuffblenden: doppelt oder vierfach.
    const tipGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.3, 14);
    tipGeo.rotateX(Math.PI / 2);
    for (const side of [1, -1]) {
      add(this.kitExhaustDual, tipGeo.clone(), chrome, side * 0.38, 0.27, -spec.halfLength - 0.06);
      add(this.kitExhaustQuad, tipGeo.clone(), chrome, side * 0.5, 0.27, -spec.halfLength - 0.06);
      add(this.kitExhaustQuad, tipGeo.clone(), chrome, side * 0.34, 0.27, -spec.halfLength - 0.06);
    }

    // Aufkleber: Rennstreifen, Seitenstreifen, Startnummer, Carbon-Akzente.
    for (const sx of [-0.15, 0.15]) {
      add(this.kitDecalStripes, new THREE.BoxGeometry(0.16, 0.014, L * 0.3), this.decalMat, sx, H * 0.655, L * 0.27);
      add(this.kitDecalStripes, new THREE.BoxGeometry(0.16, 0.014, L * 0.3), this.decalMat, sx, H * 0.925, -L * 0.05);
      add(this.kitDecalStripes, new THREE.BoxGeometry(0.16, 0.014, L * 0.2), this.decalMat, sx, H * 0.655, -L * 0.36);
    }
    for (const side of [1, -1]) {
      add(this.kitDecalSide, new THREE.BoxGeometry(0.02, 0.13, L * 0.78), this.decalMat, side * (spec.halfWidth + 0.012), H * 0.45, 0);
    }
    const numGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.02, 20);
    numGeo.rotateZ(Math.PI / 2);
    const numInner = new THREE.CylinderGeometry(0.23, 0.23, 0.025, 20);
    numInner.rotateZ(Math.PI / 2);
    for (const side of [1, -1]) {
      add(this.kitDecalNumber, numGeo.clone(), this.decalMat, side * (spec.halfWidth + 0.014), H * 0.45, L * 0.08);
      add(this.kitDecalNumber, new THREE.CylinderGeometry(0.15, 0.15, 0.03, 18).rotateZ(Math.PI / 2), dark, side * (spec.halfWidth + 0.018), H * 0.45, L * 0.08);
    }
    void numInner;
    add(this.kitDecalCarbon, new THREE.BoxGeometry(W * 0.62, 0.02, L * 0.28), this.carbonMat, 0, H * 0.66, L * 0.26);
    add(this.kitDecalCarbon, new THREE.BoxGeometry(W * 0.76, 0.02, L * 0.32), this.carbonMat, 0, H * 0.905, -L * 0.05);
    // Zweifarben-Dach.
    add(this.kitTwoTone, new THREE.BoxGeometry(W * 0.8, 0.03, L * 0.34), this.accentMat, 0, H * 0.945, -L * 0.05);
    add(this.kitTwoTone, new THREE.BoxGeometry(W * 0.86, 0.035, 0.1), this.accentMat, 0, H * 0.65, L * 0.47);

    // Unterbodenlicht: vier schmale Leuchtleisten (emissiv, blühen nachts).
    for (const side of [1, -1]) {
      const strip = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.1, 0.04, L * 0.72)), glowMat);
      strip.position.set(side * spec.halfWidth * 0.62, 0.11, 0);
      enableBloom(strip);
      this.kitUnderglow.add(strip);
    }
    for (const z of [spec.halfLength * 0.72, -spec.halfLength * 0.72]) {
      const strip = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(W * 0.66, 0.04, 0.1)), glowMat);
      strip.position.set(0, 0.11, z);
      enableBloom(strip);
      this.kitUnderglow.add(strip);
    }

    this.kitGroup.visible = true;
    for (const hidden of [
      this.kitWing, this.kitFrontLip, this.kitRoofRack,
      this.kitSpoilerLip, this.kitSpoilerGt, this.kitSkirts, this.kitScoopRoof, this.kitScoopHood,
      this.kitExhaustDual, this.kitExhaustQuad, this.kitDecalStripes, this.kitDecalSide, this.kitDecalNumber,
      this.kitDecalCarbon, this.kitTwoTone, this.kitUnderglow,
    ]) {
      hidden.visible = false;
    }
  }

  // ------------------------------------------------------------ Zweirad & Sonderteile

  /** Fahrerfigur für Motorrad/Roller/Fahrrad (Helm, Haltung je Stil). */
  private buildTwoWheelerParts(): void {
    const spec = this.spec;
    const H = spec.height;
    const hl = spec.halfLength;
    const style = spec.bikeStyle ?? 'superbike';
    this.driverBodyGroup.visible = false;
    this.steeringGroup.visible = false;
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.7, metalness: 0.35 });
    const cloth = new THREE.MeshStandardMaterial({ color: 0x1f6f78, roughness: 0.86 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x232a36, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc98f66, roughness: 0.75 });
    const helmet = new THREE.MeshStandardMaterial({ color: this.paintColor ?? spec.bodyColor, roughness: 0.22, metalness: 0.55, envMapIntensity: 1.6 });
    const visor = new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.08, metalness: 0.6, envMapIntensity: 2.0 });
    const rearLight = new THREE.MeshStandardMaterial({ color: 0x4a0606, emissive: new THREE.Color(0xff1a10), emissiveIntensity: 1.4, roughness: 0.2 });
    this.ownedMaterials.push(dark, cloth, pants, skin, helmet, visor, rearLight);

    const box = (w: number, h: number, d: number): THREE.BoxGeometry => this.trackGeometry(new THREE.BoxGeometry(w, h, d));
    const add = (
      parent: THREE.Object3D,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      rz = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.rotation.z = rz;
      mesh.castShadow = false;
      parent.add(mesh);
      return mesh;
    };

    const g = this.riderGroup;
    g.visible = true;
    const seatY = H * (this.isBikeBicycle ? 0.58 : 0.52);
    const seatZ = -hl * 0.16;
    // 'upright' (Motorrad ab v5.2): Fahrer sitzt aufrecht, Lenker hoch und nah.
    const lean = style === 'chopper' ? -0.24 : style === 'enduro' ? 0.06 : style === 'scooter' ? -0.02 : style === 'upright' ? 0.02 : 0.3;
    const barY = style === 'chopper' ? H * 1.0 : style === 'upright' ? H * 0.92 : H * 0.84;
    const barZ = hl * (style === 'chopper' ? 0.46 : style === 'upright' ? 0.32 : 0.4);
    const torsoY = seatY + 0.36;
    const torsoZ = seatZ + 0.06 + lean * 0.25;

    // Becken, Rumpf, Nacken, Kopf
    add(g, box(0.34, 0.16, 0.28), pants, 0, seatY + 0.04, seatZ);
    add(g, box(0.36, 0.52, 0.25), cloth, 0, torsoY, torsoZ, lean);
    add(g, box(0.1, 0.1, 0.1), skin, 0, torsoY + 0.34, torsoZ + lean * 0.18 + 0.04);
    const headY = torsoY + 0.48;
    const headZ = torsoZ + lean * 0.3 + 0.06;
    add(g, box(0.22, 0.22, 0.22), this.isBikeBicycle ? skin : helmet, 0, headY, headZ);
    const helmetMesh = add(g, this.trackGeometry(new THREE.SphereGeometry(0.155, 14, 10)), this.isBikeBicycle ? helmet : helmet, 0, headY + 0.03, headZ - 0.01);
    helmetMesh.scale.set(1, 0.95, 1.08);
    add(g, box(0.2, 0.09, 0.05), visor, 0, headY + 0.02, headZ + 0.14);

    // Arme reichen zur Stange (Chopper: hoch und weit, Sportler: flach)
    for (const side of [1, -1]) {
      const sx = side * 0.22;
      add(g, box(0.11, 0.11, 0.62), cloth, sx, (torsoY + 0.2 + barY) / 2 - 0.05, (torsoZ + barZ) / 2, style === 'chopper' ? -0.85 : style === 'upright' ? -0.2 : -0.42, side * 0.06);
      add(g, box(0.09, 0.09, 0.09), skin, side * 0.26, barY - 0.02, barZ, 0, 0);
    }

    // Beine: Hüfte → Knie → Fußraste (Fahrrad: Pedalstellung, wippt beim Treten)
    for (const side of [1, -1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.12, seatY - 0.02, seatZ + 0.06);
      const thigh = add(leg, box(0.13, 0.13, 0.46), pants, 0, 0.02, 0.22, 0.7);
      const shin = add(leg, box(0.11, 0.42, 0.12), pants, 0, -0.16, 0.4, 0.05);
      add(leg, box(0.12, 0.09, 0.24), dark, 0, -0.37, 0.44);
      void thigh;
      void shin;
      g.add(leg);
      if (this.isBikeBicycle) this.riderLegs.push(leg);
    }

    // Rücklicht am Heck
    const tail = new THREE.Mesh(box(0.14, 0.07, 0.05), rearLight);
    tail.position.set(0, H * 0.62, -hl - 0.01);
    enableBloom(tail);
    this.specialGroup.add(tail);
    void dark;
  }

  /** Sonderanbauteile: Gabelstapler-Gabel, Bustüren, Sattelkupplung. */
  private buildSpecialParts(): void {
    const spec = this.spec;
    const hl = spec.halfLength;
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.5, metalness: 0.6, envMapIntensity: 1.0 });
    const warn = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.55, metalness: 0.2 });
    const doorGlass = new THREE.MeshStandardMaterial({ color: 0x16222c, roughness: 0.12, metalness: 0.4, transparent: true, opacity: 0.72, envMapIntensity: 1.4 });
    this.ownedMaterials.push(dark, warn, doorGlass);

    if (spec.hasBucket) {
      // Radlader: Hubarme + breite Schaufel, die stufenlos mit dem Hub steigt.
      for (const side of [1, -1]) {
        const arm = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.16, 1.3, 0.22)), dark);
        arm.position.set(side * 0.72, 1.75, hl - 0.2);
        arm.rotation.x = 0.32;
        this.specialGroup.add(arm);
      }
      const bucketBack = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(2.05, 1.15, 0.18)), warn);
      bucketBack.position.set(0, 0.98, hl + 1.05);
      const bucketFloor = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(2.05, 0.16, 1.3)), dark);
      bucketFloor.position.set(0, 0.42, hl + 1.62);
      for (const side of [1, -1]) {
        const cheek = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.16, 1.1, 1.3)), warn);
        cheek.position.set(side * 0.95, 0.82, hl + 1.62);
        this.liftGroup.add(cheek);
      }
      this.liftGroup.add(bucketBack, bucketFloor);
      this.liftGroup.name = 'LoaderBucket';
      this.specialGroup.add(this.liftGroup);
    }

    if (spec.hasLift) {
      const mast = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.7, 1.9, 0.1)), dark);
      mast.position.set(0, 1.15, hl + 0.12);
      this.specialGroup.add(mast);
      const backrest = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.78, 1.0, 0.07)), warn);
      backrest.position.set(0, 1.0, hl + 0.2);
      this.liftGroup.add(backrest);
      for (const side of [1, -1]) {
        const tine = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.11, 0.05, 1.05)), dark);
        tine.position.set(side * 0.24, 0.16, hl + 0.7);
        this.liftGroup.add(tine);
      }
      this.liftGroup.name = 'ForkLift';
      this.specialGroup.add(this.liftGroup);
    }

    if (spec.doorCount && spec.doorCount > 0) {
      const count = spec.doorCount;
      for (let i = 0; i < count; i += 1) {
        const t = count === 1 ? 0 : (i / (count - 1) - 0.5) * 1.1;
        const closedZ = -hl * 0.42 + (-t + 0.5) * hl * 1.1;
        const panel = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.05, 1.95, 1.1)), doorGlass);
        panel.position.set(-spec.halfWidth - 0.01, 1.45, closedZ);
        this.specialGroup.add(panel);
        this.doorPanels.push({ mesh: panel, closedZ, openZ: closedZ - 1.2 });
      }
    }

    if (spec.trailerSpecId) {
      const plate = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.9, 0.1, 0.7)), dark);
      plate.position.set(0, 0.98, -hl * 0.72);
      this.specialGroup.add(plate);
      const kingpin = new THREE.Mesh(this.trackGeometry(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10)), warn);
      kingpin.position.set(0, 1.06, -hl * 0.82);
      this.specialGroup.add(kingpin);
    }
  }

  // ------------------------------------------------------------ Detail-Optik (für alle Modelle)

  private buildDetailOverlay(headY: number): void {
    const spec = this.spec;
    const W = spec.halfWidth * 2;
    const L = spec.halfLength * 2;
    const H = spec.height;
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.86, metalness: 0.12, envMapIntensity: 0.3 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd6dbe1, roughness: 0.12, metalness: 1.0, envMapIntensity: 1.9 });
    const interior = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.88, metalness: 0.05, envMapIntensity: 0.35 });
    const plateMat = new THREE.MeshStandardMaterial({
      map: getPlateTexture(this.makePlateText()),
      roughness: 0.5,
      metalness: 0.1,
      envMapIntensity: 0.8,
    });
    this.ownedMaterials.push(darkTrim, chrome, interior, plateMat);

    const boxGeo = (w: number, h: number, d: number): THREE.BoxGeometry => this.trackGeometry(new THREE.BoxGeometry(w, h, d));
    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.detailGroup.add(mesh);
      return mesh;
    };

    // Schattenmulde / Unterboden (Ambient-Occlusion-Anmutung)
    add(boxGeo(W * 0.96, 0.16, L * 0.9), darkTrim, 0, 0.2, 0);
    // Vorderer Lufteinlass
    add(boxGeo(W * 0.8, 0.12, 0.06), darkTrim, 0, 0.33, spec.halfLength + 0.015);
    // Kühlergrill je Klasse (breit/tief beim Sportwagen, hoch beim SUV)
    const grilleH = spec.classId === 'suv' ? 0.3 : spec.classId === 'sport' || spec.classId === 'muscle' ? 0.14 : 0.2;
    const grilleW = W * (spec.classId === 'sport' ? 0.74 : 0.64);
    const grilleY = headY - 0.22;
    const grilleZ = spec.halfLength + 0.02;
    add(boxGeo(grilleW, grilleH, 0.05), darkTrim, 0, grilleY, grilleZ);
    // Chromrahmen + Lamellen
    add(boxGeo(grilleW + 0.06, 0.035, 0.06), chrome, 0, grilleY + grilleH / 2, grilleZ + 0.005);
    add(boxGeo(grilleW + 0.06, 0.035, 0.06), chrome, 0, grilleY - grilleH / 2, grilleZ + 0.005);
    add(boxGeo(0.035, grilleH, 0.06), chrome, -grilleW / 2, grilleY, grilleZ + 0.005);
    add(boxGeo(0.035, grilleH, 0.06), chrome, grilleW / 2, grilleY, grilleZ + 0.005);
    for (let i = 1; i <= 3; i += 1) {
      const gy = grilleY - grilleH / 2 + (i / 4) * grilleH;
      add(boxGeo(grilleW - 0.06, 0.022, 0.045), chrome, 0, gy, grilleZ + 0.012);
    }
    // Stoßstangen-Lippe
    add(boxGeo(W * 0.9, 0.04, 0.1), darkTrim, 0, 0.22, spec.halfLength - 0.02);
    // Heckdiffusor
    add(boxGeo(W * 0.94, 0.14, 0.06), darkTrim, 0, 0.26, -spec.halfLength - 0.015);
    // Auspuffrohre (Sport: 4, sonst 2)
    const pipeGeo = this.trackGeometry(new THREE.CylinderGeometry(0.052, 0.058, 0.24, 12));
    const pipeHoleGeo = this.trackGeometry(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 10));
    const pipeXs = spec.classId === 'sport' || spec.classId === 'muscle' ? [-0.52, -0.32, 0.32, 0.52] : [-0.38, 0.38];
    for (const px of pipeXs) {
      add(pipeGeo, chrome, px * spec.halfWidth, 0.25, -spec.halfLength - 0.04, Math.PI / 2);
      add(pipeHoleGeo, darkTrim, px * spec.halfWidth, 0.25, -spec.halfLength - 0.165, Math.PI / 2);
    }
    // Nummernschilder vorn und hinten (fiktiv) – eigene Gruppe, bleibt auch bei echten Modellen.
    const plateGeo = this.trackGeometry(new THREE.PlaneGeometry(0.54, 0.13));
    for (const plate of [
      add(plateGeo, plateMat, 0, 0.42, spec.halfLength + 0.065),
      add(plateGeo, plateMat, 0, 0.45, -spec.halfLength - 0.06, 0, Math.PI),
    ]) {
      this.detailGroup.remove(plate);
      this.plateGroup.add(plate);
    }
    // Seitenspiegel (Wagenfarbe) + Arme
    const mirrorGeo = boxGeo(0.17, 0.1, 0.21);
    const armGeo = boxGeo(0.1, 0.04, 0.06);
    for (const side of [1, -1]) {
      add(mirrorGeo, this.bodyMaterial, side * (spec.halfWidth + 0.1), H * 0.64, spec.halfLength * 0.34);
      add(armGeo, darkTrim, side * (spec.halfWidth + 0.03), H * 0.64 - 0.02, spec.halfLength * 0.34);
    }
    // Türgriffe
    const handleGeo = boxGeo(0.025, 0.04, 0.2);
    for (const side of [1, -1]) {
      add(handleGeo, chrome, side * (spec.halfWidth + 0.01), H * 0.47, spec.halfLength * 0.06);
      add(handleGeo, chrome, side * (spec.halfWidth + 0.01), H * 0.47, -spec.halfLength * 0.3);
    }
    // Spoiler / Radvarianten je Klasse
    if (spec.classId === 'sport') {
      const wingY = H * 0.74;
      add(boxGeo(W * 0.84, 0.05, 0.3), this.bodyMaterial, 0, wingY, -spec.halfLength * 0.86);
      add(boxGeo(0.05, 0.14, 0.3), darkTrim, -W * 0.43, wingY, -spec.halfLength * 0.86);
      add(boxGeo(0.05, 0.14, 0.3), darkTrim, W * 0.43, wingY, -spec.halfLength * 0.86);
      for (const side of [-1, 1]) {
        add(boxGeo(0.05, 0.2, 0.1), darkTrim, side * W * 0.27, wingY - 0.11, -spec.halfLength * 0.87);
      }
    } else if (spec.classId === 'muscle') {
      add(boxGeo(W * 0.78, 0.08, 0.24), this.bodyMaterial, 0, H * 0.68, -spec.halfLength * 0.92);
    } else if (spec.classId === 'suv') {
      for (const side of [-1, 1]) {
        add(boxGeo(0.06, 0.06, L * 0.46), darkTrim, side * W * 0.34, H * 0.975, -L * 0.05);
      }
    }
    // Innenraum angedeutet (Sitze, Armaturenbrett, Lenkrad) — sichtbar durch die Scheiben
    add(boxGeo(W * 0.6, H * 0.22, L * 0.27), interior, 0, H * 0.56, -L * 0.04);
    add(boxGeo(W * 0.72, 0.1, 0.3), interior, 0, H * 0.62, spec.halfLength * 0.22);
    const steeringGeo = this.trackGeometry(new THREE.TorusGeometry(0.13, 0.024, 6, 16));
    add(steeringGeo, interior, spec.halfWidth * 0.34, H * 0.64, spec.halfLength * 0.12, -0.35);
    // Heck-Emblem
    add(boxGeo(0.12, 0.05, 0.02), chrome, 0, H * 0.52, -spec.halfLength - 0.03);
  }

  // ------------------------------------------------------------ Fahrerfigur + Lenkrad

  /**
   * Sitzende Fahrerfigur aus wenigen Teilen (Kopf, Rumpf, Arme, Beine) plus Lenkrad.
   * Die Hände sitzen am Lenkradkranz und drehen sich beim Lenken mit.
   */
  private buildCabin(): void {
    const spec = this.spec;
    const H = spec.height;
    const driverX = spec.halfWidth * 0.42;
    const seatY = H * 0.42;
    const seatZ = -spec.halfLength * 0.02;
    // Figur in Einheitsgröße (Sitzhöhe bis Kopf ~1,05) und passend zum Auto skalieren.
    const s = clamp(H * 0.42, 0.5, 0.9);

    const skin = new THREE.MeshStandardMaterial({ color: 0xc98f66, roughness: 0.72 });
    const hoodie = new THREE.MeshStandardMaterial({ color: 0x1f6f78, roughness: 0.82 });
    const hoodieDark = new THREE.MeshStandardMaterial({ color: 0x164f57, roughness: 0.85 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x232a36, roughness: 0.88 });
    const cap = new THREE.MeshStandardMaterial({ color: 0xc4553f, roughness: 0.8 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x1b1a1c, roughness: 0.85 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.7, metalness: 0.15 });
    this.steeringWheelMat = wheelMat;
    this.ownedMaterials.push(skin, hoodie, hoodieDark, pants, cap, hair, wheelMat);

    const box = (w: number, h: number, d: number): THREE.BoxGeometry => this.trackGeometry(new THREE.BoxGeometry(w, h, d));
    const add = (
      parent: THREE.Object3D,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      parent.add(mesh);
      return mesh;
    };

    const body = this.driverBodyGroup;
    body.position.set(driverX, seatY, seatZ);
    body.scale.setScalar(s);

    // Becken, Oberschenkel, Unterschenkel, Schuhe
    add(body, box(0.38, 0.18, 0.3), pants, 0, 0.05, 0);
    add(body, box(0.16, 0.16, 0.46), pants, -0.1, 0.06, 0.26);
    add(body, box(0.16, 0.16, 0.46), pants, 0.1, 0.06, 0.26);
    add(body, box(0.14, 0.42, 0.14), pants, -0.1, -0.14, 0.48);
    add(body, box(0.14, 0.42, 0.14), pants, 0.1, -0.14, 0.48);
    add(body, box(0.15, 0.09, 0.26), hoodieDark, -0.1, -0.36, 0.56);
    add(body, box(0.15, 0.09, 0.26), hoodieDark, 0.1, -0.36, 0.56);
    // Rumpf (Hoodie)
    add(body, box(0.44, 0.52, 0.26), hoodie, 0, 0.4, -0.02);
    add(body, box(0.34, 0.18, 0.03), hoodieDark, 0, 0.46, 0.115);
    // Hals, Kopf, Kappe, Haare
    add(body, box(0.12, 0.1, 0.12), skin, 0, 0.69, 0);
    add(body, box(0.24, 0.25, 0.24), skin, 0, 0.86, 0.01);
    add(body, box(0.27, 0.09, 0.27), cap, 0, 1.0, 0);
    add(body, box(0.25, 0.03, 0.16), cap, 0, 0.965, 0.19);
    add(body, box(0.25, 0.16, 0.08), hair, 0, 0.85, -0.11);
    // Ober- und Unterarme reichen nach vorn zum Lenkrad
    add(body, box(0.13, 0.34, 0.14), hoodie, -0.28, 0.46, 0.08, -0.55, 0, 0.12);
    add(body, box(0.13, 0.34, 0.14), hoodie, 0.28, 0.46, 0.08, -0.55, 0, -0.12);
    add(body, box(0.11, 0.11, 0.52), hoodie, -0.24, 0.4, 0.42, 0.35, 0, 0.1);
    add(body, box(0.11, 0.11, 0.52), hoodie, 0.24, 0.4, 0.42, 0.35, 0, -0.1);

    // Lenkrad + Hände am Kranz (drehen sich zusammen)
    this.steeringGroup.position.set(driverX, seatY + 0.56 * s, seatZ + 0.68 * s);
    this.steeringGroup.rotation.x = -0.42;
    this.steeringGroup.scale.setScalar(s);
    this.steeringWheel.name = 'SteeringWheel';
    this.steeringGroup.add(this.steeringWheel);
    add(this.steeringWheel, this.trackGeometry(new THREE.TorusGeometry(0.17, 0.025, 8, 20)), wheelMat, 0, 0, 0);
    add(this.steeringWheel, box(0.3, 0.035, 0.03), wheelMat, 0, 0, 0);
    add(this.steeringWheel, box(0.035, 0.3, 0.03), wheelMat, 0, 0, 0);
    add(this.steeringWheel, box(0.08, 0.08, 0.05), wheelMat, 0, 0, -0.02);
    add(this.steeringWheel, box(0.085, 0.1, 0.085), skin, -0.17, 0.02, 0.02);
    add(this.steeringWheel, box(0.085, 0.1, 0.085), skin, 0.17, -0.02, 0.02);
  }

  // ------------------------------------------------------------ Innenraum (nur Innenansicht)

  /** Baut den Innenraum einmalig bei der ersten Innenansicht (spart Speicher bei geparkten Autos). */
  private buildInterior(): void {
    if (this.interiorBuilt) return;
    this.interiorBuilt = true;
    const spec = this.spec;
    const W = spec.halfWidth * 2;
    const H = spec.height;
    const hw = spec.halfWidth;
    const hl = spec.halfLength;

    const dashMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.82, metalness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.7, metalness: 0.15 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.9, metalness: 0.02 });
    const seatAccent = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.85 });
    const gaugeMat = new THREE.MeshStandardMaterial({
      color: 0x0a1218,
      emissive: new THREE.Color(0x2a7f9a),
      emissiveIntensity: 0.3,
      roughness: 0.4,
    });
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.3, metalness: 0.6 });
    const domeMat = new THREE.MeshStandardMaterial({
      color: 0xfff1d6,
      emissive: new THREE.Color(0xffe2b8),
      emissiveIntensity: 1.2,
      roughness: 0.5,
    });
    this.ownedMaterials.push(dashMat, trimMat, seatMat, seatAccent, gaugeMat, mirrorMat, domeMat);
    this.seatMat = seatMat;
    this.seatAccentMat = seatAccent;
    this.dashTrimMat = trimMat;
    this.applyInteriorStyle(this.interiorStyle);

    const box = (w: number, h: number, d: number): THREE.BoxGeometry => this.trackGeometry(new THREE.BoxGeometry(w, h, d));
    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.interiorGroup.add(mesh);
      return mesh;
    };

    const dashY = H * 0.56;
    const dashZ = hl * 0.3;
    // Armaturenbrett + Oberkante + Mittelkonsole
    add(box(W * 0.86, 0.14, 0.46), dashMat, 0, dashY, dashZ);
    add(box(W * 0.86, 0.05, 0.12), trimMat, 0, dashY + 0.09, dashZ + 0.16);
    add(box(0.26, 0.3, 0.5), trimMat, 0, dashY - 0.16, dashZ - 0.1);
    // Tacho hinter dem Lenkrad + Mitteldisplay
    add(box(0.34, 0.14, 0.04), gaugeMat, hw * 0.42, dashY + 0.06, dashZ - 0.2);
    add(box(0.24, 0.12, 0.03), gaugeMat, 0, dashY + 0.02, dashZ - 0.24);
    // Vordersitze (Fahrer + Beifahrer) mit Lehne und Kopfstütze
    for (const side of [1, -1]) {
      const sx = side * hw * 0.42;
      add(box(0.5, 0.14, 0.5), seatMat, sx, H * 0.4, -hl * 0.02);
      add(box(0.5, 0.62, 0.14), seatMat, sx, H * 0.4 + 0.34, -hl * 0.02 - 0.22, -0.12);
      add(box(0.26, 0.16, 0.1), seatAccent, sx, H * 0.4 + 0.72, -hl * 0.02 - 0.26);
    }
    // Rückbank
    add(box(W * 0.72, 0.14, 0.46), seatMat, 0, H * 0.4, -hl * 0.52);
    add(box(W * 0.72, 0.5, 0.14), seatMat, 0, H * 0.4 + 0.28, -hl * 0.66, -0.1);
    // Türverkleidungen + Armlehnen
    for (const side of [1, -1]) {
      add(box(0.06, H * 0.3, hl * 0.9), trimMat, side * hw * 0.86, H * 0.44, -hl * 0.05);
      add(box(0.05, 0.05, 0.3), seatAccent, side * hw * 0.82, H * 0.5, hl * 0.1);
    }
    // Rückspiegel + Innenlicht an der Decke
    add(box(0.26, 0.08, 0.03), mirrorMat, 0, H * 0.84, hl * 0.2, -0.15);
    add(box(0.03, 0.08, 0.03), trimMat, 0, H * 0.88, hl * 0.22);
    add(box(0.2, 0.03, 0.12), domeMat, 0, H * 0.9, -hl * 0.05);
    this.interiorLight.position.set(0, H * 0.86, -hl * 0.05);
    this.interiorLight.distance = Math.max(3.5, H * 2.4);
  }

  /** Innenansicht an/aus: blendet Außenkarosserie und Scheiben aus und zeigt den Innenraum. */
  setInteriorView(active: boolean): void {
    if (this.disposed) return;
    if (active && !this.interiorBuilt) this.buildInterior();
    if (this.interiorViewActive === active) return;
    this.interiorViewActive = active;
    this.applyInteriorVisibility();
  }

  get interiorView(): boolean {
    return this.interiorViewActive;
  }

  /** Aktueller Karosserie-Neigungswinkel (für die Innenkamera). */
  get bodyRollAngle(): number {
    return this.roll;
  }

  private applyInteriorVisibility(): void {
    const interior = this.interiorViewActive;
    this.interiorGroup.visible = interior;
    this.interiorLight.visible = interior;
    this.interiorLight.intensity = interior ? 0.35 : 0;
    this.driverBodyGroup.visible = !interior;
    // Gesamtes Außenmodell (GLB oder prozedural: Karosserie, Scheiben, Anbauteile, Räder) ausblenden.
    this.modelContainer.visible = !interior;
    this.riderGroup.visible = !interior && this.isTwoWheeler;
    this.specialGroup.visible = !interior;
    for (const mesh of this.allBodyMeshes) mesh.visible = !interior;
    for (const mesh of this.glassMeshes) mesh.visible = !interior;
    this.overlayGroup.visible = !interior && !this.lodFar;
    this.plateGroup.visible = !interior;
    this.detailGroup.visible = !interior && !this.lodFar && !this.hasTemplate;
    this.kitGroup.visible = !interior && !this.lodFar;
    this.wiperGroup.visible = !interior && this.wiperActive && !this.lodFar;
    this.lightbarGroup.visible = !interior && this.spec.hasLightbar && !this.lodFar;
    this.roofSignGroup.visible = !interior && this.spec.hasRoofSign && !this.lodFar;
    if (interior) this.headSpot.visible = false;
  }

  private makePlateText(): string {
    const digits = (this.spec.id.match(/\d+/g) ?? ['1']).join('').slice(0, 3).padStart(3, '0');
    const letters = this.spec.name.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'NB';
    return `NB ${letters} ${digits}`;
  }

  // ------------------------------------------------------------ Prozeduraler Fallback

  /** Einfacher prozeduraler Zweirad-Fallback, falls das GLB nicht lädt. */
  private buildBikeProcedural(): void {
    const spec = this.spec;
    const W = spec.halfWidth * 2;
    const L = spec.halfLength * 2;
    const H = spec.height;
    const group = new THREE.Group();
    group.name = 'ProceduralBike';
    this.modelContainer.add(group);
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.55, metalness: 0.5 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.9, metalness: 0.02 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.16, metalness: 1.0, envMapIntensity: 1.8 });
    this.ownedMaterials.push(dark, tireMat, rimMat);
    this.rimMaterials.push(rimMat);

    const tank = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(W * 0.72, H * 0.22, L * 0.36)), this.bodyMaterial);
    tank.position.set(0, H * 0.52, 0);
    tank.castShadow = true;
    this.allBodyMeshes.push(tank);
    group.add(tank);
    const seat = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(W * 0.5, 0.08, L * 0.32)), dark);
    seat.position.set(0, H * 0.62, -L * 0.14);
    group.add(seat);
    const frame = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.08, 0.08, L * 0.62)), dark);
    frame.position.set(0, H * 0.42, -L * 0.02);
    group.add(frame);
    const fork = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(0.07, H * 0.62, 0.07)), dark);
    fork.position.set(0, H * 0.56, spec.halfLength * 0.34);
    fork.rotation.x = 0.26;
    group.add(fork);
    const bar = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(W + 0.3, 0.04, 0.04)), dark);
    bar.position.set(0, H * 0.88, spec.halfLength * 0.34);
    group.add(bar);

    const radius = this.isBikeBicycle ? 0.34 : clamp(H * 0.2, 0.24, 0.32);
    const width = this.isBikeBicycle ? 0.07 : 0.15;
    const axleZ = spec.wheelBase * 0.5;
    const tireGeo = this.trackGeometry(new THREE.CylinderGeometry(radius, radius, width, 18));
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = this.trackGeometry(new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width * 0.7, 12));
    rimGeo.rotateZ(Math.PI / 2);
    const layout: Array<{ key: WheelKey; z: number; front: boolean }> = [
      { key: 'fl', z: axleZ, front: true },
      { key: 'rl', z: -axleZ, front: false },
    ];
    for (const w of layout) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(0, radius, w.z);
      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);
      spinGroup.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
      group.add(steerPivot);
      this.wheels.push({ key: w.key, steerPivot, spinGroup, radius, front: w.front, baseY: radius });
      const offset = new THREE.Vector3(0, 0, w.z);
      if (w.front) this.frontWheelOffsets.push(offset);
      else this.rearWheelOffsets.push(offset);
    }
    for (const offset of this.exhaustOffsets) offset.set(0.2, 0.3, -spec.halfLength);
  }

  /** Prozedurale Militärfahrzeuge (Panzer, Jeep, LKW) – solide Geometrie, kein KI-Look. */
  private buildMilitaryProcedural(kind: 'tank' | 'jeep' | 'truck'): void {
    const spec = this.spec;
    const W = spec.halfWidth * 2;
    const L = spec.halfLength * 2;
    this.detailGroup.visible = false;
    this.kitGroup.visible = false;
    this.wiperGroup.visible = false;
    const group = new THREE.Group();
    group.name = `Military_${kind}`;
    this.modelContainer.add(group);
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.82, metalness: 0.25 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2b2f2c, roughness: 0.55, metalness: 0.65 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.94, metalness: 0.02 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x3a4034, roughness: 0.5, metalness: 0.6 });
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0x3d4634, roughness: 0.92, metalness: 0.05 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1c1f1a, roughness: 0.85, metalness: 0.05 });
    this.ownedMaterials.push(darkMat, steelMat, rubberMat, rimMat, canvasMat, seatMat);

    const addBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      material: THREE.Material,
      rotX = 0,
      body = false,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(w, h, d)), material);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rotX;
      mesh.castShadow = true;
      group.add(mesh);
      if (body && material === this.bodyMaterial) this.allBodyMeshes.push(mesh);
      return mesh;
    };
    const addCyl = (
      radius: number,
      height: number,
      x: number,
      y: number,
      z: number,
      material: THREE.Material,
      alongX = false,
    ): THREE.Mesh => {
      const geo = this.trackGeometry(new THREE.CylinderGeometry(radius, radius, height, 16));
      if (alongX) geo.rotateZ(Math.PI / 2);
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
    const addWheel = (key: WheelKey, x: number, z: number, radius: number, width: number): void => {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(x, radius, z);
      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);
      const tireGeo = this.trackGeometry(new THREE.CylinderGeometry(radius, radius, width, 20));
      tireGeo.rotateZ(Math.PI / 2);
      const tire = new THREE.Mesh(tireGeo, rubberMat);
      tire.castShadow = true;
      const rimGeo = this.trackGeometry(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.03, 12));
      rimGeo.rotateZ(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      // Profilblöcke auf dem Reifen (Offroad-Optik).
      const blockGeo = this.trackGeometry(new THREE.BoxGeometry(width + 0.05, radius * 0.26, radius * 0.34));
      for (let i = 0; i < 6; i += 1) {
        const block = new THREE.Mesh(blockGeo, rubberMat);
        const a = (i / 6) * Math.PI * 2;
        block.position.set(0, Math.cos(a) * radius * 0.86, Math.sin(a) * radius * 0.86);
        block.rotation.x = -a;
        spinGroup.add(block);
      }
      spinGroup.add(tire, rim);
      group.add(steerPivot);
      this.wheels.push({ key, steerPivot, spinGroup, radius, front: key === 'fl' || key === 'fr', baseY: radius });
      const offset = new THREE.Vector3(x, 0, z);
      if (key === 'fl' || key === 'fr') this.frontWheelOffsets.push(offset);
      else this.rearWheelOffsets.push(offset);
    };

    if (kind === 'tank') {
      // Kettenlaufwerke links/rechts.
      for (const side of [1, -1]) {
        const tx = side * (W * 0.5 - 0.3);
        addBox(0.56, 0.92, L * 0.99, tx, 0.66, 0, darkMat);
        addBox(0.6, 0.1, L * 0.99, tx, 1.16, 0, steelMat);
        addBox(0.6, 0.1, L * 0.99, tx, 0.16, 0, steelMat);
        // Laufrollen (sichtbar außen, drehen mit der Fahrt).
        const wheelGeo = this.trackGeometry(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 16));
        wheelGeo.rotateZ(Math.PI / 2);
        const hubGeo = this.trackGeometry(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 10));
        hubGeo.rotateZ(Math.PI / 2);
        for (let i = 0; i < 6; i += 1) {
          const z = -L * 0.39 + (i / 5) * L * 0.78;
          const spin = new THREE.Group();
          spin.position.set(side * (W * 0.5 - 0.02), 0.44, z);
          spin.add(new THREE.Mesh(wheelGeo, steelMat), new THREE.Mesh(hubGeo, rimMat));
          group.add(spin);
          this.tankWheels.push({ mesh: spin, radius: 0.34 });
        }
        // Kotflügel über den Ketten.
        addBox(0.68, 0.12, L * 0.98, side * (W * 0.5 - 0.26), 1.4, 0, this.bodyMaterial, 0, true);
        // Staukästen auf den Kotflügeln.
        addBox(0.5, 0.32, 1.1, side * (W * 0.5 - 0.26), 1.62, -L * 0.2, this.bodyMaterial, 0, true);
      }
      // Wanne und Oberwanne.
      addBox(W * 0.76, 0.86, L * 0.94, 0, 1.02, 0, this.bodyMaterial, 0, true);
      addBox(W * 0.68, 0.42, L * 0.78, 0, 1.62, -0.1, this.bodyMaterial, 0, true);
      // Schräge Frontpanzerung (Glacis).
      addBox(W * 0.66, 0.16, 1.55, 0, 1.44, L * 0.31, this.bodyMaterial, -0.62, true);
      addBox(W * 0.6, 0.12, 0.9, 0, 1.05, L * 0.42, this.bodyMaterial, -0.95, true);
      // Motorabdeckung hinten mit Lüftungsgittern.
      addBox(W * 0.6, 0.08, L * 0.2, 0, 1.86, -L * 0.3, steelMat);
      for (let i = 0; i < 5; i += 1) {
        addBox(W * 0.5, 0.04, 0.08, 0, 1.91, -L * 0.36 + i * 0.22, darkMat);
      }
      // Auspuffe und Abschlepphaken.
      for (const side of [1, -1]) {
        addCyl(0.09, 0.6, side * W * 0.3, 1.34, -L * 0.47, steelMat, true);
        addBox(0.12, 0.16, 0.3, side * W * 0.32, 0.85, L * 0.49, steelMat);
      }
      // Antenne.
      addCyl(0.02, 2.6, -W * 0.28, 2.7, -L * 0.36, darkMat);
    } else if (kind === 'jeep') {
      // Offener Aufbau: Wanne, Haube, Seitenteile, Windschutzscheibe, Überrollbügel.
      addBox(W, 0.56, L * 0.96, 0, 0.7, 0, this.bodyMaterial, 0, true);
      addBox(W * 0.94, 0.36, L * 0.34, 0, 1.14, L * 0.3, this.bodyMaterial, 0, true);
      addBox(W * 0.98, 0.1, 0.22, 0, 0.44, L * 0.5, darkMat);
      addBox(W * 0.98, 0.1, 0.2, 0, 0.44, -L * 0.5, darkMat);
      for (const side of [1, -1]) {
        addBox(0.1, 0.46, L * 0.48, side * (W * 0.5 - 0.05), 1.18, -L * 0.2, this.bodyMaterial, 0, true);
        addBox(0.12, 0.12, L * 0.48, side * (W * 0.5 - 0.05), 1.42, -L * 0.2, steelMat);
      }
      addBox(W * 0.96, 0.46, 0.1, 0, 1.18, -L * 0.44, this.bodyMaterial, 0, true);
      addBox(W * 0.9, 0.46, 0.08, 0, 1.08, L * 0.12, this.bodyMaterial, 0, true);
      // Windschutzscheibe (Rahmen + Glas).
      addBox(W * 0.86, 0.56, 0.05, 0, 1.66, L * 0.09, steelMat, -0.22);
      addBox(W * 0.78, 0.46, 0.04, 0, 1.66, L * 0.1, this.glassMaterial, -0.22);
      // Sitze.
      addBox(0.52, 0.14, 0.52, 0.44, 0.96, 0.02, seatMat);
      addBox(0.52, 0.14, 0.52, -0.44, 0.96, 0.02, seatMat);
      addBox(0.52, 0.52, 0.12, 0.44, 1.24, -0.26, seatMat);
      addBox(0.52, 0.52, 0.12, -0.44, 1.24, -0.26, seatMat);
      addBox(1.36, 0.14, 0.5, 0, 0.96, -L * 0.34, seatMat);
      // Überrollbügel.
      for (const side of [1, -1]) {
        addCyl(0.045, 1.0, side * (W * 0.44), 1.62, -L * 0.1, steelMat);
      }
      addCyl(0.045, W * 0.9, 0, 2.1, -L * 0.1, steelMat, true);
      // Reserverad hinten.
      addBox(0.24, 0.86, 0.86, 0, 1.18, -L * 0.5, rubberMat);
      addBox(0.28, 0.3, 0.3, 0, 1.18, -L * 0.5, rimMat);
      const axleZ = spec.wheelBase * 0.5;
      const xOff = W * 0.5 - 0.1;
      addWheel('fl', xOff, axleZ, 0.46, 0.32);
      addWheel('fr', -xOff, axleZ, 0.46, 0.32);
      addWheel('rl', xOff, -axleZ, 0.46, 0.32);
      addWheel('rr', -xOff, -axleZ, 0.46, 0.32);
    } else {
      // Militär-LKW: Fahrerhaus, Motorhaube, Pritsche mit Planverdeck.
      addBox(W * 0.94, 1.7, L * 0.26, 0, 1.95, L * 0.34, this.bodyMaterial, 0, true);
      addBox(W * 0.86, 0.85, L * 0.2, 0, 1.32, L * 0.42, this.bodyMaterial, 0, true);
      addBox(W * 0.84, 0.62, 0.05, 0, 2.32, L * 0.475, this.glassMaterial, 0.12);
      addBox(W * 0.98, 0.26, 0.24, 0, 0.6, L * 0.5, darkMat);
      addBox(W * 0.98, 0.24, 0.22, 0, 0.72, -L * 0.5, darkMat);
      addBox(W, 0.22, L * 0.62, 0, 1.32, -L * 0.16, this.bodyMaterial, 0, true);
      addBox(W * 0.96, 1.62, L * 0.6, 0, 2.22, -L * 0.16, canvasMat);
      for (let i = 0; i < 4; i += 1) {
        addBox(W * 0.98, 0.06, 0.07, 0, 2.2, -L * 0.44 + i * L * 0.185, steelMat);
      }
      addBox(0.34, 0.1, 0.7, 0, 1.5, L * 0.2, steelMat);
      const axleZ = spec.wheelBase * 0.5;
      const xOff = W * 0.5 - 0.12;
      addWheel('fl', xOff, axleZ, 0.56, 0.36);
      addWheel('fr', -xOff, axleZ, 0.56, 0.36);
      addWheel('rl', xOff, -axleZ, 0.56, 0.36);
      addWheel('rr', -xOff, -axleZ, 0.56, 0.36);
    }
  }

  private buildProcedural(): void {
    this.clearVisual();
    this.hasTemplate = false;
    this.detailGroup.visible = true;
    this.rimMaterials.length = 0;
    if (this.isTwoWheeler) {
      this.buildBikeProcedural();
      return;
    }
    if (this.spec.militaryKind) {
      this.buildMilitaryProcedural(this.spec.militaryKind);
      return;
    }
    if (MODERN_PROCEDURAL_IDS.has(this.spec.id)) {
      this.buildModernProcedural();
      return;
    }
    const spec = this.spec;
    const W = spec.halfWidth * 2;
    const L = spec.halfLength * 2;
    const H = spec.height;
    const wheelRadius = clamp(H * 0.2, 0.3, 0.4);
    const wheelWidth = 0.24;
    const trackHalf = spec.halfWidth - 0.14;
    const axleZ = spec.wheelBase * 0.5;

    const group = new THREE.Group();
    group.name = 'ProceduralBody';
    this.modelContainer.add(group);

    // Unterbau (Schweller, Stoßstangen)
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.55, metalness: 0.5 });
    this.ownedMaterials.push(darkMat);
    const lowerGeo = this.trackGeometry(new THREE.BoxGeometry(W * 0.94, 0.16, L * 0.98));
    const lower = new THREE.Mesh(lowerGeo, darkMat);
    lower.position.y = 0.26;
    group.add(lower);
    const bumperGeo = this.trackGeometry(new THREE.BoxGeometry(W * 0.98, 0.22, 0.22));
    for (const z of [L * 0.5 - 0.08, -L * 0.5 + 0.08]) {
      const bumper = new THREE.Mesh(bumperGeo, darkMat);
      bumper.position.set(0, 0.42, z);
      group.add(bumper);
    }

    // Karosserie (unterer Teil + Motorhaube/Kofferraum)
    const bodyLowerH = H * 0.42;
    const bodyGeo = this.trackGeometry(new THREE.BoxGeometry(W, bodyLowerH, L * 0.96));
    const bodyLower = new THREE.Mesh(bodyGeo, this.bodyMaterial);
    bodyLower.position.y = 0.3 + bodyLowerH * 0.5;
    bodyLower.castShadow = true;
    group.add(bodyLower);

    const bodyShoulderGeo = this.trackGeometry(new THREE.BoxGeometry(W * 0.9, H * 0.14, L * 0.9));
    const shoulder = new THREE.Mesh(bodyShoulderGeo, this.bodyMaterial);
    shoulder.position.y = 0.3 + bodyLowerH + H * 0.05;
    shoulder.castShadow = true;
    group.add(shoulder);

    // Kabine (getöntes Glas) + Dach
    const cabinLength = spec.classId === 'suv' ? L * 0.56 : spec.classId === 'sport' || spec.classId === 'muscle' ? L * 0.38 : L * 0.46;
    const cabinHeight = spec.classId === 'suv' ? H * 0.34 : H * 0.3;
    const cabinZ = spec.classId === 'sport' || spec.classId === 'muscle' ? -L * 0.06 : -L * 0.04;
    const cabinGeo = this.trackGeometry(new THREE.BoxGeometry(W * 0.82, cabinHeight, cabinLength));
    const cabin = new THREE.Mesh(cabinGeo, this.glassMaterial);
    cabin.position.set(0, 0.3 + bodyLowerH + cabinHeight * 0.5 - 0.04, cabinZ);
    group.add(cabin);
    this.glassMeshes.push(cabin);
    const roofGeo = this.trackGeometry(new THREE.BoxGeometry(W * 0.74, H * 0.06, cabinLength * 0.82));
    const roof = new THREE.Mesh(roofGeo, this.bodyMaterial);
    roof.position.set(0, 0.3 + bodyLowerH + cabinHeight - 0.03, cabinZ);
    roof.castShadow = true;
    group.add(roof);

    // Stoßstangen/Unterbau (dunkel) und Karosserie/Dach (Lack) je zu einem Mesh bündeln.
    mergeMeshesByMaterial(group, (geo) => this.trackGeometry(geo));
    for (const child of group.children) {
      if (child instanceof THREE.Mesh && child.material === this.bodyMaterial) this.allBodyMeshes.push(child);
    }

    // Räder prozedural je Klasse: Reifen mit Profil, Felge mit Speichen, Nabe
    const tireGeo = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24));
    tireGeo.rotateZ(Math.PI / 2);
    const shoulderGeo = this.trackGeometry(new THREE.TorusGeometry(wheelRadius * 0.82, wheelRadius * 0.18, 8, 24));
    shoulderGeo.rotateY(Math.PI / 2);
    const rimGeo = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius * 0.6, wheelRadius * 0.6, wheelWidth * 0.9, 18));
    rimGeo.rotateZ(Math.PI / 2);
    const lipGeo = this.trackGeometry(new THREE.TorusGeometry(wheelRadius * 0.6, wheelRadius * 0.05, 6, 24));
    lipGeo.rotateY(Math.PI / 2);
    const hubGeo = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius * 0.2, wheelRadius * 0.2, wheelWidth + 0.06, 12));
    hubGeo.rotateZ(Math.PI / 2);
    const capGeo = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius * 0.1, wheelRadius * 0.1, wheelWidth + 0.09, 10));
    capGeo.rotateZ(Math.PI / 2);
    // Speichen als eine gemergte Geometrie (5 Speichen, SUV/Polizei 6, Taxi 6)
    const spokeCount = spec.classId === 'suv' || spec.classId === 'police' || spec.classId === 'taxi' ? 6 : 5;
    const spokeParts: THREE.BufferGeometry[] = [];
    for (let s = 0; s < spokeCount; s += 1) {
      const spoke = new THREE.BoxGeometry(wheelWidth * 0.36, wheelRadius * 0.68, wheelRadius * 0.11);
      spoke.translate(0, wheelRadius * 0.36, 0);
      spoke.rotateX((s / spokeCount) * Math.PI * 2);
      spokeParts.push(spoke);
    }
    const mergedSpokes = mergeGeometries(spokeParts, false);
    for (const part of spokeParts) part.dispose();
    const spokeGeo = this.trackGeometry(mergedSpokes ?? new THREE.BoxGeometry(wheelWidth * 0.3, wheelRadius, wheelRadius * 0.1));
    // Lauffläche + Schultern bzw. Felge + Lippe + Speichen + Kappe je zu einer Geometrie verschmelzen
    // (3 Meshes pro Rad statt 8).
    const tireParts: THREE.BufferGeometry[] = [tireGeo.clone()];
    const tireShA = shoulderGeo.clone();
    tireShA.translate(wheelWidth * 0.32, 0, 0);
    const tireShB = shoulderGeo.clone();
    tireShB.translate(-wheelWidth * 0.32, 0, 0);
    tireParts.push(tireShA, tireShB);
    const mergedTire = mergeGeometries(tireParts, false);
    for (const part of tireParts) part.dispose();
    const tireMeshGeo = this.trackGeometry(mergedTire ?? tireGeo);
    const rimParts: THREE.BufferGeometry[] = [rimGeo.clone()];
    const rimLip = lipGeo.clone();
    rimLip.translate(wheelWidth * 0.46, 0, 0);
    const rimSpokes = spokeGeo.clone();
    rimSpokes.translate(wheelWidth * 0.32, 0, 0);
    rimParts.push(rimLip, rimSpokes, capGeo.clone());
    const mergedRim = mergeGeometries(rimParts, false);
    for (const part of rimParts) part.dispose();
    const rimMeshGeo = this.trackGeometry(mergedRim ?? rimGeo);
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x0c0d10,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.35,
      normalMap: getTreadNormalMap(),
      normalScale: new THREE.Vector2(0.7, 0.7),
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: spec.classId === 'police' || spec.classId === 'taxi' ? 0x9a9fa6 : 0xd8dde3,
      roughness: 0.14,
      metalness: 1.0,
      envMapIntensity: 1.85,
    });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 0.28, metalness: 0.9, envMapIntensity: 1.4 });
    this.ownedMaterials.push(tireMat, rimMat, hubMat);
    this.rimMaterials.push(rimMat);

    const layout: { key: WheelKey; x: number; z: number; front: boolean }[] = [
      { key: 'fl', x: trackHalf, z: axleZ, front: true },
      { key: 'fr', x: -trackHalf, z: axleZ, front: true },
      { key: 'rl', x: trackHalf, z: -axleZ, front: false },
      { key: 'rr', x: -trackHalf, z: -axleZ, front: false },
    ];
    for (const w of layout) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(w.x, wheelRadius, w.z);
      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);
      const tire = new THREE.Mesh(tireMeshGeo, tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimMeshGeo, rimMat);
      const hub = new THREE.Mesh(hubGeo, hubMat);
      spinGroup.add(tire, rim, hub);
      group.add(steerPivot);
      this.wheels.push({ key: w.key, steerPivot, spinGroup, radius: wheelRadius, front: w.front, baseY: steerPivot.position.y });
      const offset = new THREE.Vector3(w.x, 0, w.z);
      if (w.front) this.frontWheelOffsets.push(offset);
      else this.rearWheelOffsets.push(offset);
    }
  }

  /** Prozedurale Modelle der neuen Fahrzeuge (v3.9): Coupé, Pickup, Lieferwagen, Kleinbus. */
  private buildModernProcedural(): void {
    const spec = this.spec;
    const W = spec.halfWidth * 2;
    const L = spec.halfLength * 2;
    const H = spec.height;
    const hl = spec.halfLength;
    const group = new THREE.Group();
    group.name = `Modern_${spec.id}`;
    this.modelContainer.add(group);

    const darkMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.58, metalness: 0.5 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.92, metalness: 0.02 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.14, metalness: 1.0, envMapIntensity: 1.85 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0x4a0606, emissive: new THREE.Color(0xff1a10), emissiveIntensity: 1.2, roughness: 0.3 });
    this.ownedMaterials.push(darkMat, tireMat, rimMat, tailMat);
    this.rimMaterials.push(rimMat);

    const add = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      rx = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(this.trackGeometry(new THREE.BoxGeometry(w, h, d)), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = mat === this.bodyMaterial;
      group.add(mesh);
      if (mat === this.bodyMaterial) this.allBodyMeshes.push(mesh);
      if (mat === this.glassMaterial) this.glassMeshes.push(mesh);
      return mesh;
    };

    const wheelRadius =
      spec.id === 'piratGT' || spec.id === 'kometRS' || spec.id === 'phantomX' || spec.id === 'sandfloh400' || spec.id === 'funkTaxi'
        ? 0.34
        : spec.id === 'radlader'
          ? 0.58
          : spec.id === 'kehrmaschine'
            ? 0.48
            : spec.id === 'ranger250' || spec.id === 'kompass280' || spec.id === 'kolibri45' || spec.id === 'pritsche250'
              ? 0.42
              : spec.id === 'nomade300'
                ? 0.4
                : spec.id === 'kleintransporter'
                  ? 0.36
                  : 0.38;
    const axleZ = spec.wheelBase * 0.5;
    const trackHalf = spec.halfWidth - 0.12;

    if (spec.id === 'piratGT') {
      // Flaches Sport-Coupé: Keilfront, lange Haube, kurzes Heck, Heckspoiler.
      add(W, H * 0.34, L * 0.96, 0, 0.3 + H * 0.17, 0, this.bodyMaterial);
      add(W * 0.94, H * 0.16, L * 0.3, 0, 0.32 + H * 0.3, L * 0.34, this.bodyMaterial, 0.1);
      add(W * 0.86, H * 0.06, L * 0.92, 0, 0.3 + H * 0.36 + 0.02, 0, this.bodyMaterial);
      add(W * 0.8, H * 0.3, L * 0.38, 0, 0.3 + H * 0.36 + H * 0.14, -L * 0.05, this.glassMaterial);
      add(W * 0.74, H * 0.055, L * 0.32, 0, 0.3 + H * 0.36 + H * 0.29, -L * 0.06, this.bodyMaterial);
      add(W * 0.84, 0.055, 0.3, 0, H * 0.86, -hl * 0.9, this.bodyMaterial);
      for (const side of [1, -1]) {
        add(0.06, 0.2, 0.34, side * W * 0.44, H * 0.9, -hl * 0.9, darkMat);
        add(0.1, 0.14, L * 0.62, side * (spec.halfWidth + 0.01), 0.3, 0, darkMat);
      }
      add(W * 0.96, 0.17, 0.2, 0, 0.38, L * 0.5, darkMat);
      add(W * 0.96, 0.17, 0.2, 0, 0.38, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.36, 0.1, 0.06, side * (W * 0.5 - 0.28), 0.58, -hl + 0.02, tailMat);
    } else if (spec.id === 'ranger250') {
      // Pickup: Fahrerhaus vorn, offene Pritsche mit Plane und Ladeboden.
      add(W, H * 0.4, L * 0.96, 0, 0.34 + H * 0.2, 0, this.bodyMaterial);
      add(W * 0.94, H * 0.34, L * 0.36, 0, 0.34 + H * 0.4 + H * 0.16, L * 0.12, this.bodyMaterial);
      add(W * 0.86, H * 0.26, L * 0.3, 0, 0.34 + H * 0.4 + H * 0.16, L * 0.12, this.glassMaterial);
      add(W * 0.84, H * 0.3, 0.06, 0, 0.34 + H * 0.4 + H * 0.16, L * 0.295, this.glassMaterial, -0.18);
      add(W * 0.94, 0.08, L * 0.46, 0, 0.34 + H * 0.4 + 0.03, -L * 0.25, darkMat);
      for (const side of [1, -1]) {
        add(0.1, H * 0.26, L * 0.46, side * (W * 0.5 - 0.05), 0.34 + H * 0.4 + H * 0.13, -L * 0.25, this.bodyMaterial);
      }
      add(W * 0.94, H * 0.26, 0.1, 0, 0.34 + H * 0.4 + H * 0.13, -L * 0.48, this.bodyMaterial);
      for (const side of [1, -1]) add(0.07, 0.07, L * 0.44, side * W * 0.3, H * 0.86, -L * 0.24, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.46, L * 0.5, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.46, -L * 0.5, darkMat);
    } else if (spec.id === 'kurier300') {
      // Lieferwagen: kurze Schnauze, hoher Kasten, Schiebetür-Fuge.
      add(W, H * 0.34, L * 0.96, 0, 0.34 + H * 0.17, 0, this.bodyMaterial);
      add(W * 0.98, H * 0.72, L * 0.68, 0, 0.34 + H * 0.34 + H * 0.34, -L * 0.14, this.bodyMaterial);
      add(W * 0.94, H * 0.4, L * 0.24, 0, 0.34 + H * 0.34 + H * 0.22, L * 0.25, this.bodyMaterial, 0.1);
      add(W * 0.86, H * 0.3, 0.06, 0, 0.34 + H * 0.34 + H * 0.3, L * 0.355, this.glassMaterial, -0.2);
      add(W * 0.84, H * 0.26, 0.08, 0, 0.34 + H * 0.34 + H * 0.36, -L * 0.48, darkMat);
      for (const side of [1, -1]) {
        add(0.04, H * 0.5, L * 0.12, side * (W * 0.5 + 0.005), 0.34 + H * 0.34 + H * 0.26, L * 0.1, darkMat);
        add(W * 0.3, H * 0.26, 0.05, side * W * 0.22, 0.34 + H * 0.34 + H * 0.36, L * 0.27, this.glassMaterial);
      }
      add(W * 0.98, 0.2, 0.22, 0, 0.4, L * 0.5, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.4, -L * 0.5, darkMat);
      add(W * 0.9, 0.07, L * 0.54, 0, 0.34 + H * 0.34 + H * 0.72, -L * 0.14, darkMat);
    } else if (spec.id === 'flitzer130') {
      // Kleinwagen: kurze Schnauze, hohe kompakte Kabine, steiles Heck.
      add(W, H * 0.42, L * 0.94, 0, 0.32 + H * 0.21, 0, this.bodyMaterial);
      add(W * 0.9, H * 0.36, L * 0.56, 0, 0.32 + H * 0.42 + H * 0.16, -L * 0.04, this.bodyMaterial);
      add(W * 0.84, H * 0.26, L * 0.54, 0, 0.32 + H * 0.42 + H * 0.15, -L * 0.04, this.glassMaterial);
      add(W * 0.86, H * 0.28, 0.06, 0, 0.32 + H * 0.42 + H * 0.16, L * 0.27, this.glassMaterial, -0.22);
      add(W * 0.86, H * 0.24, 0.05, 0, 0.32 + H * 0.42 + H * 0.15, -L * 0.34, this.glassMaterial, 0.2);
      for (const side of [1, -1]) add(0.09, H * 0.1, L * 0.84, side * (spec.halfWidth + 0.005), 0.36, 0, darkMat);
      add(W * 0.96, 0.18, 0.2, 0, 0.4, L * 0.5, darkMat);
      add(W * 0.96, 0.18, 0.2, 0, 0.4, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.34, 0.12, 0.06, side * (W * 0.5 - 0.26), 0.64, -hl + 0.02, tailMat);
    } else if (spec.id === 'fernweh240') {
      // Kombi: langes Dach, große Heckklappe, Dachreling.
      add(W, H * 0.38, L * 0.96, 0, 0.32 + H * 0.19, 0, this.bodyMaterial);
      add(W * 0.86, H * 0.36, L * 0.68, 0, 0.32 + H * 0.38 + H * 0.17, -L * 0.08, this.bodyMaterial);
      add(W * 0.8, H * 0.27, L * 0.64, 0, 0.32 + H * 0.38 + H * 0.16, -L * 0.08, this.glassMaterial);
      add(W * 0.78, H * 0.26, 0.06, 0, 0.32 + H * 0.38 + H * 0.16, L * 0.26, this.glassMaterial, -0.25);
      add(W * 0.76, H * 0.25, 0.05, 0, 0.32 + H * 0.38 + H * 0.16, -L * 0.42, this.glassMaterial, 0.14);
      for (const side of [1, -1]) add(0.05, 0.06, L * 0.6, side * W * 0.34, 0.32 + H * 0.38 + H * 0.36, -L * 0.08, darkMat);
      add(W * 0.98, 0.2, 0.2, 0, 0.42, L * 0.5, darkMat);
      add(W * 0.98, 0.2, 0.2, 0, 0.42, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.32, 0.12, 0.06, side * (W * 0.5 - 0.26), 0.66, -hl + 0.02, tailMat);
    } else if (spec.id === 'kompass280') {
      // Pickup: Fahrerhaus, Pritsche mit Reling, Reserverad und Überrollbügel.
      add(W, H * 0.4, L * 0.96, 0, 0.34 + H * 0.2, 0, this.bodyMaterial);
      add(W * 0.94, H * 0.34, L * 0.38, 0, 0.34 + H * 0.4 + H * 0.15, L * 0.1, this.bodyMaterial);
      add(W * 0.86, H * 0.25, L * 0.32, 0, 0.34 + H * 0.4 + H * 0.15, L * 0.1, this.glassMaterial);
      add(W * 0.84, H * 0.3, 0.06, 0, 0.34 + H * 0.4 + H * 0.15, L * 0.285, this.glassMaterial, -0.18);
      add(W * 0.94, 0.08, L * 0.44, 0, 0.34 + H * 0.4 + 0.03, -L * 0.26, darkMat);
      for (const side of [1, -1]) {
        add(0.1, H * 0.26, L * 0.44, side * (W * 0.5 - 0.05), 0.34 + H * 0.4 + H * 0.13, -L * 0.26, this.bodyMaterial);
        add(0.06, 0.07, L * 0.42, side * W * 0.32, H * 0.88, -L * 0.25, darkMat);
      }
      add(W * 0.94, H * 0.28, 0.1, 0, 0.34 + H * 0.4 + H * 0.14, -L * 0.49, this.bodyMaterial);
      add(W * 0.82, 0.07, 0.07, 0, H * 0.94, -L * 0.4, darkMat);
      for (const side of [1, -1]) add(0.07, 0.5, 0.07, side * W * 0.34, 0.34 + H * 0.4 + 0.25, -L * 0.4, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.46, L * 0.5, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.46, -L * 0.5, darkMat);
    } else if (spec.id === 'nomade300') {
      // Van: hoher Wohnkasten, Fensterband, Dachbox und Markise.
      add(W, H * 0.3, L * 0.96, 0, 0.36 + H * 0.15, 0, this.bodyMaterial);
      add(W * 0.99, H * 0.7, L * 0.9, 0, 0.36 + H * 0.3 + H * 0.35, -L * 0.04, this.bodyMaterial);
      add(W * 0.94, H * 0.36, L * 0.2, 0, 0.36 + H * 0.3 + H * 0.2, L * 0.28, this.bodyMaterial, 0.1);
      add(W * 0.88, H * 0.28, 0.06, 0, 0.36 + H * 0.3 + H * 0.28, L * 0.385, this.glassMaterial, -0.2);
      add(W * 0.96, H * 0.2, L * 0.58, 0, 0.36 + H * 0.3 + H * 0.48, -L * 0.1, this.glassMaterial);
      add(W * 0.78, H * 0.14, L * 0.42, 0, 0.36 + H * 0.3 + H * 0.72, -L * 0.06, darkMat);
      for (const side of [1, -1]) {
        add(0.04, H * 0.5, L * 0.1, side * (W * 0.5 + 0.005), 0.36 + H * 0.3 + H * 0.28, L * 0.1, darkMat);
        add(0.05, 0.05, L * 0.52, side * W * 0.5, 0.36 + H * 0.3 + H * 0.66, -L * 0.04, darkMat);
      }
      add(W * 0.98, 0.2, 0.22, 0, 0.42, L * 0.5, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.42, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.3, 0.1, 0.06, side * (W * 0.5 - 0.26), 0.7, -hl + 0.02, tailMat);
    } else if (spec.id === 'kolibri45') {
      // Bus: hoher Kasten mit Fensterband, zwei Türen, Dachgerät.
      add(W, H * 0.3, L * 0.97, 0, 0.4 + H * 0.15, 0, this.bodyMaterial);
      add(W * 0.99, H * 0.66, L * 0.96, 0, 0.4 + H * 0.3 + H * 0.33, -L * 0.01, this.bodyMaterial);
      add(W * 0.99, H * 0.22, L * 0.86, 0, 0.4 + H * 0.3 + H * 0.46, -L * 0.03, this.glassMaterial);
      add(W * 0.9, H * 0.26, 0.07, 0, 0.4 + H * 0.3 + H * 0.42, L * 0.48, this.glassMaterial, -0.12);
      for (const side of [1, -1]) {
        add(0.05, H * 0.66, 0.09, side * (W * 0.5 + 0.01), 0.4 + H * 0.3 + H * 0.33, L * 0.18, darkMat);
        add(0.3, H * 0.2, 0.06, side * (W * 0.5 - 0.28), 0.4 + H * 0.3 + H * 0.46, -L * 0.34, this.glassMaterial);
      }
      add(W * 0.86, H * 0.1, L * 0.34, 0, 0.4 + H * 0.3 + H * 0.68, -L * 0.02, darkMat);
      add(W * 0.98, 0.22, 0.24, 0, 0.46, L * 0.5, darkMat);
      add(W * 0.98, 0.22, 0.24, 0, 0.46, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.32, 0.14, 0.06, side * (W * 0.5 - 0.28), 0.72, -hl + 0.02, tailMat);
    } else if (spec.id === 'kometRS') {
      // Sportwagen: Keilform, flache Glaskuppel, Seiteneinlässe, Hecklippe.
      add(W, H * 0.32, L * 0.96, 0, 0.3 + H * 0.16, 0, this.bodyMaterial);
      add(W * 0.92, H * 0.14, L * 0.34, 0, 0.3 + H * 0.27, L * 0.32, this.bodyMaterial, 0.12);
      add(W * 0.84, H * 0.05, L * 0.9, 0, 0.3 + H * 0.34, 0, this.bodyMaterial);
      add(W * 0.76, H * 0.3, L * 0.36, 0, 0.3 + H * 0.34 + H * 0.14, -L * 0.06, this.glassMaterial);
      add(W * 0.7, H * 0.05, L * 0.28, 0, 0.3 + H * 0.34 + H * 0.29, -L * 0.08, this.bodyMaterial);
      add(W * 0.86, 0.05, 0.26, 0, H * 0.82, -hl * 0.86, this.bodyMaterial);
      for (const side of [1, -1]) {
        add(0.06, 0.16, L * 0.24, side * W * 0.5, 0.3 + H * 0.24, -L * 0.16, darkMat);
        add(W * 0.24, H * 0.1, 0.05, side * W * 0.22, 0.56, L * 0.475, darkMat);
        add(0.34, 0.08, 0.06, side * (W * 0.5 - 0.28), 0.54, -hl + 0.02, tailMat);
      }
      add(W * 0.96, 0.16, 0.2, 0, 0.36, L * 0.5, darkMat);
      add(W * 0.96, 0.16, 0.2, 0, 0.36, -L * 0.5, darkMat);
    } else if (spec.id === 'phantomX') {
      // Supersportwagen: extrem flach, GT-Flügel, Splitter, Diffusor, Karbon-Dach.
      add(W, H * 0.28, L * 0.96, 0, 0.28 + H * 0.14, 0, this.bodyMaterial);
      add(W * 0.9, H * 0.1, L * 0.36, 0, 0.28 + H * 0.22, L * 0.3, this.bodyMaterial, 0.16);
      add(W * 0.82, H * 0.04, L * 0.9, 0, 0.28 + H * 0.28, 0, this.bodyMaterial);
      add(W * 0.72, H * 0.27, L * 0.32, 0, 0.28 + H * 0.28 + H * 0.13, -L * 0.06, this.glassMaterial);
      add(W * 0.62, 0.05, L * 0.22, 0, 0.28 + H * 0.28 + H * 0.26, -L * 0.08, darkMat);
      add(W * 0.94, 0.05, 0.4, 0, H * 0.84, -hl * 0.84, this.bodyMaterial);
      for (const side of [1, -1]) {
        add(0.06, H * 0.3, 0.14, side * W * 0.36, H * 0.68, -hl * 0.84, darkMat);
        add(0.06, 0.15, L * 0.26, side * W * 0.5, 0.3 + H * 0.2, -L * 0.14, darkMat);
      }
      add(W * 0.96, 0.07, 0.3, 0, 0.31, L * 0.48, darkMat);
      add(W * 0.8, 0.1, 0.16, 0, 0.32, -L * 0.5, darkMat);
      add(W * 0.96, 0.14, 0.2, 0, 0.34, L * 0.5, darkMat);
      add(W * 0.96, 0.16, 0.2, 0, 0.34, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.36, 0.07, 0.06, side * (W * 0.5 - 0.28), 0.5, -hl + 0.02, tailMat);
    } else if (spec.id === 'vulkan460') {
      // Muscle Car: lange Haube mit Hutze, kurze Kabine, breites Heck, Doppelstreifen.
      add(W, H * 0.38, L * 0.96, 0, 0.3 + H * 0.19, 0, this.bodyMaterial);
      add(W * 0.94, H * 0.14, L * 0.42, 0, 0.3 + H * 0.33, L * 0.25, this.bodyMaterial, 0.04);
      add(W * 0.86, H * 0.06, L * 0.94, 0, 0.3 + H * 0.4, 0, this.bodyMaterial);
      add(W * 0.8, H * 0.3, L * 0.34, 0, 0.3 + H * 0.4 + H * 0.14, -L * 0.1, this.glassMaterial);
      add(W * 0.74, H * 0.05, L * 0.3, 0, 0.3 + H * 0.4 + H * 0.29, -L * 0.11, this.bodyMaterial);
      add(0.62, 0.1, L * 0.2, 0, 0.3 + H * 0.4 + 0.06, L * 0.22, darkMat);
      add(W * 0.7, 0.08, 0.05, 0, 0.3 + H * 0.4 + 0.045, L * 0.42, darkMat);
      for (const side of [1, -1]) add(0.08, 0.12, L * 0.7, side * (spec.halfWidth + 0.005), 0.3 + H * 0.16, 0, darkMat);
      add(W * 0.98, 0.17, 0.2, 0, 0.38, L * 0.5, darkMat);
      add(W * 0.98, 0.17, 0.2, 0, 0.38, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.44, 0.1, 0.06, side * (W * 0.5 - 0.3), 0.6, -hl + 0.02, tailMat);
    } else if (spec.id === 'sandfloh400') {
      // Quad: schmale Karosserie, Kotflügel, Lenker, kein Dach, Überrollbügel.
      add(W * 0.56, H * 0.34, L * 0.84, 0, 0.32 + H * 0.17, 0, this.bodyMaterial);
      add(W * 0.44, H * 0.14, L * 0.32, 0, 0.32 + H * 0.34 + H * 0.05, L * 0.14, this.bodyMaterial);
      add(W * 0.4, H * 0.2, 0.05, 0, 0.32 + H * 0.34 + H * 0.12, L * 0.28, this.glassMaterial, -0.2);
      for (const side of [1, -1]) {
        for (const z of [L * 0.32, -L * 0.32]) add(W * 0.22, 0.12, L * 0.28, side * W * 0.64, 0.34, z, this.bodyMaterial);
        add(0.07, 0.6, 0.07, side * W * 0.28, 0.32 + H * 0.34 + 0.25, -L * 0.14, darkMat);
      }
      add(W * 0.66, 0.07, 0.07, 0, 0.32 + H * 0.34 + 0.55, -L * 0.14, darkMat);
      add(W * 0.7, 0.05, 0.05, 0, 0.32 + H * 0.34 + H * 0.2, L * 0.16, darkMat);
      add(0.6, 0.3, 0.08, 0, 0.32 + H * 0.16 + H * 0.1, L * 0.18, darkMat);
      for (const side of [1, -1]) add(0.16, 0.08, 0.05, side * W * 0.26, 0.32 + H * 0.34 + H * 0.12, L * 0.3, tailMat);
    } else if (spec.id === 'radlader') {
      // Radlader: gedrungene Maschine, Fahrerhaus hinten, Motorhaube, Hubarme vorn.
      add(W * 0.92, H * 0.22, L * 0.86, 0, 0.62, 0, darkMat);
      add(W * 0.96, H * 0.3, L * 0.46, 0, 0.62 + H * 0.3, -L * 0.08, this.bodyMaterial);
      add(W * 0.78, H * 0.34, L * 0.32, 0, 0.62 + H * 0.3 + H * 0.36, -L * 0.12, this.bodyMaterial);
      add(W * 0.7, H * 0.26, L * 0.28, 0, 0.62 + H * 0.3 + H * 0.36, -L * 0.12, this.glassMaterial);
      add(W * 0.7, H * 0.28, 0.06, 0, 0.62 + H * 0.3 + H * 0.34, -L * 0.12 + L * 0.16, this.glassMaterial, -0.12);
      add(W * 0.88, H * 0.26, L * 0.3, 0, 0.62 + H * 0.3 + H * 0.1, L * 0.28, this.bodyMaterial, 0.16);
      add(W * 0.8, 0.16, 0.2, 0, 0.62, L * 0.48, darkMat);
      add(W * 0.8, 0.16, 0.2, 0, 0.62, -L * 0.48, darkMat);
      for (const side of [1, -1]) {
        add(0.14, 0.18, L * 0.5, side * W * 0.42, H * 0.44, L * 0.24, darkMat);
        add(0.1, 0.12, 0.08, side * (W * 0.5 + 0.02), 0.62 + H * 0.44, L * 0.34, tailMat);
      }
    } else if (spec.id === 'kleintransporter') {
      // Kleintransporter: kurze Schnauze, hoher Kasten, Schiebetür-Fuge, Dachreling.
      add(W, H * 0.3, L * 0.95, 0, 0.36 + H * 0.15, 0, this.bodyMaterial);
      add(W * 0.99, H * 0.66, L * 0.66, 0, 0.36 + H * 0.3 + H * 0.33, -L * 0.14, this.bodyMaterial);
      add(W * 0.94, H * 0.5, L * 0.26, 0, 0.36 + H * 0.3 + H * 0.25, L * 0.31, this.bodyMaterial, 0.08);
      add(W * 0.86, H * 0.26, 0.06, 0, 0.36 + H * 0.3 + H * 0.3, L * 0.4, this.glassMaterial, -0.22);
      for (const side of [1, -1]) {
        add(0.04, H * 0.24, L * 0.18, side * (W * 0.5 + 0.005), 0.36 + H * 0.3 + H * 0.32, L * 0.28, this.glassMaterial);
        add(0.04, H * 0.48, L * 0.08, side * (W * 0.5 + 0.005), 0.36 + H * 0.3 + H * 0.28, L * 0.12, darkMat);
      }
      add(W * 0.03, H * 0.5, 0.05, 0, 0.36 + H * 0.3 + H * 0.3, -L * 0.475, darkMat);
      add(W * 0.86, 0.07, L * 0.44, 0, 0.36 + H * 0.3 + H * 0.68, -L * 0.1, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.44, L * 0.5, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.44, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.24, 0.2, 0.06, side * (W * 0.5 - 0.22), 0.72, -hl + 0.02, tailMat);
    } else if (spec.id === 'pritsche250') {
      // Pick-up mit offener Ladefläche: Pritsche mit niedrigen Bordwänden und Heckklappe.
      add(W, H * 0.28, L * 0.96, 0, 0.34 + H * 0.14, 0, this.bodyMaterial);
      add(W * 0.94, H * 0.38, L * 0.36, 0, 0.34 + H * 0.28 + H * 0.16, L * 0.15, this.bodyMaterial);
      add(W * 0.86, H * 0.26, L * 0.3, 0, 0.34 + H * 0.28 + H * 0.16, L * 0.15, this.glassMaterial);
      add(W * 0.84, H * 0.3, 0.06, 0, 0.34 + H * 0.28 + H * 0.17, L * 0.33, this.glassMaterial, -0.2);
      add(W * 0.92, 0.08, L * 0.48, 0, 0.34 + H * 0.28 + 0.03, -L * 0.25, darkMat);
      for (const side of [1, -1]) {
        add(0.1, H * 0.22, L * 0.48, side * (W * 0.5 - 0.05), 0.34 + H * 0.28 + H * 0.11, -L * 0.25, this.bodyMaterial);
        add(0.06, 0.07, L * 0.44, side * W * 0.32, H * 0.9, -L * 0.24, darkMat);
      }
      add(W * 0.94, H * 0.22, 0.1, 0, 0.34 + H * 0.28 + H * 0.11, -L * 0.49, this.bodyMaterial);
      add(W * 0.98, 0.2, 0.22, 0, 0.46, L * 0.5, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.46, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.3, 0.12, 0.06, side * (W * 0.5 - 0.26), 0.72, -hl + 0.02, tailMat);
    } else if (spec.id === 'kehrmaschine') {
      // Kehrmaschine: Fahrerhaus vorn, Kehrgutbehälter hinten, Besen vorn und an den Seiten, Warnleuchte.
      add(W * 0.94, H * 0.16, L * 0.94, 0, 0.54 + H * 0.08, 0, darkMat);
      add(W * 0.96, H * 0.46, L * 0.3, 0, 0.54 + H * 0.16 + H * 0.23, L * 0.32, this.bodyMaterial);
      add(W * 0.88, H * 0.24, L * 0.26, 0, 0.54 + H * 0.16 + H * 0.3, L * 0.32, this.glassMaterial);
      add(W * 0.86, H * 0.28, 0.06, 0, 0.54 + H * 0.16 + H * 0.3, L * 0.465, this.glassMaterial, -0.14);
      add(W * 0.98, H * 0.58, L * 0.56, 0, 0.54 + H * 0.16 + H * 0.29, -L * 0.16, this.bodyMaterial);
      add(W * 0.9, 0.08, L * 0.5, 0, 0.54 + H * 0.16 + H * 0.58, -L * 0.16, darkMat);
      add(W * 0.72, H * 0.12, 0.5, 0, 0.5, L * 0.47, darkMat);
      for (const side of [1, -1]) {
        add(0.16, 0.78, 0.16, side * (W * 0.5 + 0.05), 0.7, L * 0.28, darkMat, 0.18);
        add(0.62, 0.12, 0.62, side * (W * 0.5 + 0.28), 0.32, L * 0.32, darkMat);
        add(0.1, 0.1, 0.06, side * (W * 0.5 - 0.24), 0.78, -hl + 0.02, tailMat);
      }
      add(0.24, 0.18, 0.24, 0, 0.54 + H * 0.16 + H * 0.46 + H * 0.1, L * 0.26, tailMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.5, L * 0.5, darkMat);
      add(W * 0.98, 0.2, 0.22, 0, 0.5, -L * 0.5, darkMat);
    } else if (spec.id === 'funkTaxi') {
      // Taxi mit Dachschild: Limousine in Taxigelb, Karo-Streifen an der Seite.
      add(W, H * 0.36, L * 0.96, 0, 0.32 + H * 0.18, 0, this.bodyMaterial);
      add(W * 0.86, H * 0.36, L * 0.52, 0, 0.32 + H * 0.36 + H * 0.16, -L * 0.04, this.bodyMaterial);
      add(W * 0.8, H * 0.26, L * 0.5, 0, 0.32 + H * 0.36 + H * 0.15, -L * 0.04, this.glassMaterial);
      add(W * 0.8, H * 0.28, 0.06, 0, 0.32 + H * 0.36 + H * 0.16, L * 0.24, this.glassMaterial, -0.24);
      add(W * 0.78, H * 0.24, 0.05, 0, 0.32 + H * 0.36 + H * 0.15, -L * 0.32, this.glassMaterial, 0.2);
      for (const side of [1, -1]) {
        add(0.02, 0.12, L * 0.78, side * (W * 0.5 + 0.008), 0.32 + H * 0.2, 0, darkMat);
        add(0.3, 0.12, 0.06, side * (W * 0.5 - 0.26), 0.62, -hl + 0.02, tailMat);
      }
      add(W * 0.96, 0.18, 0.2, 0, 0.38, L * 0.5, darkMat);
      add(W * 0.96, 0.18, 0.2, 0, 0.38, -L * 0.5, darkMat);
    } else {
      // Kleinbus: hoher durchgehender Kasten mit Fensterband und Türen.
      add(W, H * 0.34, L * 0.96, 0, 0.36 + H * 0.17, 0, this.bodyMaterial);
      add(W * 0.98, H * 0.74, L * 0.94, 0, 0.36 + H * 0.34 + H * 0.37, -L * 0.02, this.bodyMaterial);
      add(W * 0.99, H * 0.24, L * 0.8, 0, 0.36 + H * 0.34 + H * 0.5, -L * 0.06, this.glassMaterial);
      add(W * 0.86, H * 0.28, 0.07, 0, 0.36 + H * 0.34 + H * 0.44, L * 0.475, this.glassMaterial, -0.14);
      for (const side of [1, -1]) {
        add(0.05, H * 0.78, 0.08, side * (W * 0.5 + 0.005), 0.36 + H * 0.38, L * 0.16, darkMat);
      }
      add(W * 0.9, 0.12, L * 0.9, 0, 0.36 + H * 0.34 + H * 0.74 + 0.02, -L * 0.02, darkMat);
      add(W * 0.98, 0.22, 0.24, 0, 0.44, L * 0.5, darkMat);
      add(W * 0.98, 0.22, 0.24, 0, 0.44, -L * 0.5, darkMat);
      for (const side of [1, -1]) add(0.3, 0.36, 0.06, side * (W * 0.5 - 0.26), 0.64, L * 0.48, this.glassMaterial);
    }

    // Räder mit Reifen und Felge (drehen/lenken wie bei allen Fahrzeugen).
    const tireGeoBase = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.25, 20));
    tireGeoBase.rotateZ(Math.PI / 2);
    const rimGeoBase = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius * 0.62, wheelRadius * 0.62, 0.27, 16));
    rimGeoBase.rotateZ(Math.PI / 2);
    const layout: { key: WheelKey; x: number; z: number; front: boolean }[] = [
      { key: 'fl', x: trackHalf, z: axleZ, front: true },
      { key: 'fr', x: -trackHalf, z: axleZ, front: true },
      { key: 'rl', x: trackHalf, z: -axleZ, front: false },
      { key: 'rr', x: -trackHalf, z: -axleZ, front: false },
    ];
    for (const w of layout) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(w.x, wheelRadius, w.z);
      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);
      const tire = new THREE.Mesh(tireGeoBase, tireMat);
      tire.castShadow = true;
      spinGroup.add(tire, new THREE.Mesh(rimGeoBase, rimMat));
      group.add(steerPivot);
      this.wheels.push({ key: w.key, steerPivot, spinGroup, radius: wheelRadius, front: w.front, baseY: steerPivot.position.y });
      const offset = new THREE.Vector3(w.x, 0, w.z);
      if (w.front) this.frontWheelOffsets.push(offset);
      else this.rearWheelOffsets.push(offset);
    }
  }

  // ------------------------------------------------------------ GLB-Template anwenden

  applyTemplate(template: VehicleTemplate): void {
    if (this.disposed || this.hasTemplate) return;
    const spec = this.spec;
    this.clearVisual();
    this.hasTemplate = true;
    // Echte GLB-Modelle bringen Grill, Spoiler, Spiegel, Griffe, Auspuff und Innenraum mit:
    // die im Code gebauten Zusatzteile ausblenden, nur die Nummernschilder bleiben.
    this.detailGroup.visible = false;
    this.rimMaterials.length = 0;

    const model = template.source.clone(true);
    model.name = `GLB_${spec.id}`;
    const modelGroup = new THREE.Group();
    modelGroup.name = 'ModelGroup';
    modelGroup.scale.setScalar(template.scale);
    modelGroup.position.copy(template.offset);
    modelGroup.add(model);
    this.modelContainer.add(modelGroup);

    let appliedMap = false;
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const name = object.name.toLowerCase();
      const original = Array.isArray(object.material) ? object.material[0] : object.material;
      const matName = (original?.name ?? '').toLowerCase();
      if (name.includes('lightbar') || name.includes('roof_sign') || name.includes('roofsign') || matName.includes('lightbar') || matName.includes('roof_sign')) {
        object.visible = false;
        return;
      }
      const isWindow =
        name.includes('window') || name.includes('glass') || matName.includes('window') || matName.includes('glass');
      const isBody = !isWindow && (name.includes('_body') || name === 'body' || matName.includes('body'));
      if (isWindow) {
        object.material = this.glassMaterial;
        object.castShadow = false;
      } else if (isBody) {
        const standard = original as THREE.MeshStandardMaterial | undefined;
        if (standard && 'map' in standard && standard.map && !appliedMap && spec.glb.includes('/kenney/')) {
          // Texturierte Low-Poly-Modelle (Kenney) behalten ihr Farbatlas,
          // realistischere GLBs werden mit der einfärbbaren Lackfarbe lackiert.
          this.bodyMaterial.map = standard.map;
          this.bodyMaterial.color.setHex(this.paintColor ?? 0xffffff);
          this.bodyMaterial.needsUpdate = true;
          appliedMap = true;
        } else if (this.paintColor !== null) {
          this.bodyMaterial.color.setHex(this.paintColor);
        }
        object.material = this.bodyMaterial;
        object.castShadow = true;
        this.allBodyMeshes.push(object);
      } else {
        const mats = Array.isArray(object.material) ? object.material : [object.material];
        const label = `${name} ${matName}`;
        const isRim = /rim|alloy|hub|spoke|felge/.test(label) && !/tire|tyre|rubber/.test(label);
        for (let mi = 0; mi < mats.length; mi += 1) {
          const mat = mats[mi]!;
          if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
          upgradeCarPartMaterial(mat, label);
          if (isRim) {
            // Eigene Kopie je Fahrzeug: Felgenfarbe darf andere Autos (NPC/andere Modelle) nicht ändern.
            const clone = mat.clone();
            clone.name = `${mat.name}_rimTuning`;
            this.ownedMaterials.push(clone);
            this.rimMaterials.push(clone);
            if (Array.isArray(object.material)) object.material[mi] = clone;
            else object.material = clone;
          }
        }
        object.castShadow = object.castShadow || /wheel|tire|tyre/.test(name) || /wheel|tire|tyre/.test(matName);
        this.shadowMeshes.push(object);
      }
      object.receiveShadow = false;
    });

    // Bewegliche Sonder-Knoten (Kippmulde, Gabel) merken und vom Verschmelzen ausnehmen.
    this.tipperNode = null;
    const specialRoots = new Set<THREE.Object3D>();
    model.traverse((obj) => {
      const lower = obj.name.toLowerCase();
      if (lower.includes('tipper') && !this.tipperNode) {
        this.tipperNode = obj;
        this.tipperBaseRotX = obj.rotation.x;
        specialRoots.add(obj);
      }
    });
    const inSpecialSubtree = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur && cur !== model) {
        if (specialRoots.has(cur)) return true;
        cur = cur.parent;
      }
      return false;
    };

    // GLB-Teile bündeln: Karosserie, Scheiben und einfarbige Details je zu einem Mesh
    // (aus ~34 Einzelmeshes werden ~10 Draw Calls pro Fahrzeug).
    const wheelRoots = new Set<THREE.Object3D>();
    for (const meta of template.wheels) {
      const wheelNode = model.getObjectByName(meta.nodeName);
      if (wheelNode) wheelRoots.add(wheelNode);
    }
    const inWheelSubtree = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur && cur !== model) {
        if (wheelRoots.has(cur)) return true;
        cur = cur.parent;
      }
      return false;
    };
    const glbMeshes: THREE.Mesh[] = [];
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) glbMeshes.push(obj);
    });
    const bodyParts: THREE.BufferGeometry[] = [];
    const glassParts: THREE.BufferGeometry[] = [];
    const detailParts: THREE.BufferGeometry[] = [];
    const relMatrix = new THREE.Matrix4();
    this.allBodyMeshes.length = 0;
    for (const mesh of glbMeshes) {
      if (!mesh.visible || inWheelSubtree(mesh) || inSpecialSubtree(mesh) || Array.isArray(mesh.material)) continue;
      const mat = mesh.material;
      const isBody = mat === this.bodyMaterial;
      const isGlass = mat === this.glassMaterial;
      let mergeable = isBody || isGlass;
      if (!mergeable && mat.type === 'MeshStandardMaterial') {
        const std = mat as THREE.MeshStandardMaterial;
        mergeable = !std.map && !std.transparent && std.emissive.r + std.emissive.g + std.emissive.b <= 0.01;
      }
      if (!mergeable) continue;
      const geo = normalizedCloneForMerge(mesh.geometry);
      matrixRelativeTo(mesh, model, relMatrix);
      geo.applyMatrix4(relMatrix);
      if (isBody) {
        bodyParts.push(geo);
      } else if (isGlass) {
        glassParts.push(geo);
      } else {
        const color = (mat as THREE.MeshStandardMaterial).color;
        const count = geo.attributes.position.count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i += 1) {
          colors[i * 3] = color.r;
          colors[i * 3 + 1] = color.g;
          colors[i * 3 + 2] = color.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        detailParts.push(geo);
      }
      mesh.removeFromParent();
    }
    const addMergedParts = (
      parts: THREE.BufferGeometry[],
      material: THREE.Material,
      castShadow: boolean,
      withColor = false,
    ): THREE.Mesh | null => {
      if (parts.length === 0) return null;
      let merged: THREE.BufferGeometry | null = parts.length === 1 ? parts[0]! : null;
      if (!merged) {
        let total = 0;
        for (const part of parts) total += part.attributes.position.count;
        const positions = new Float32Array(total * 3);
        const normals = new Float32Array(total * 3);
        const uvs = new Float32Array(total * 2);
        const colors = withColor ? new Float32Array(total * 3) : null;
        let offset = 0;
        for (const part of parts) {
          const pos = part.attributes.position!;
          const nor = part.attributes.normal;
          const uv = part.attributes.uv;
          const col = part.attributes.color;
          for (let i = 0; i < pos.count; i += 1) {
            const o = offset + i;
            positions[o * 3] = pos.getX(i);
            positions[o * 3 + 1] = pos.getY(i);
            positions[o * 3 + 2] = pos.getZ(i);
            if (nor) {
              normals[o * 3] = nor.getX(i);
              normals[o * 3 + 1] = nor.getY(i);
              normals[o * 3 + 2] = nor.getZ(i);
            }
            if (uv) {
              uvs[o * 2] = uv.getX(i);
              uvs[o * 2 + 1] = uv.getY(i);
            }
            if (colors && col) {
              colors[o * 3] = col.getX(i);
              colors[o * 3 + 1] = col.getY(i);
              colors[o * 3 + 2] = col.getZ(i);
            }
          }
          offset += pos.count;
        }
        merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        if (colors) merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        for (const part of parts) part.dispose();
      }
      const tracked = this.trackGeometry(merged);
      const mesh = new THREE.Mesh(tracked, material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      model.add(mesh);
      return mesh;
    };
    const mergedBody = addMergedParts(bodyParts, this.bodyMaterial, true);
    if (mergedBody) this.allBodyMeshes.push(mergedBody);
    const mergedGlass = addMergedParts(glassParts, this.glassMaterial, false);
    if (mergedGlass) this.glassMeshes.push(mergedGlass);
    const detailMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.35,
      envMapIntensity: 1.0,
    });
    this.ownedMaterials.push(detailMat);
    const mergedDetail = addMergedParts(detailParts, detailMat, true, true);
    if (mergedDetail) this.shadowMeshes.push(mergedDetail);

    // Räder als eigene Knoten mit Dreh- und Lenkachse aufbauen.
    for (const meta of template.wheels) {
      const node = model.getObjectByName(meta.nodeName);
      if (!node) continue;
      const parent = node.parent ?? model;
      const steerPivot = new THREE.Group();
      steerPivot.position.copy(meta.pivot);
      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);
      parent.add(steerPivot);
      node.position.copy(meta.nodeOffset);
      spinGroup.add(node);
      this.wheels.push({ key: meta.key, steerPivot, spinGroup, radius: meta.radius, front: meta.key === 'fl' || meta.key === 'fr', baseY: steerPivot.position.y });
      const offset = new THREE.Vector3(
        meta.pivot.x * template.scale + template.offset.x,
        0,
        meta.pivot.z * template.scale + template.offset.z,
      );
      if (meta.key === 'fl' || meta.key === 'fr') this.frontWheelOffsets.push(offset);
      else this.rearWheelOffsets.push(offset);
    }
    // Falls im Modell keine Räder gefunden wurden, prozedurale Räder ergänzen.
    if (this.wheels.length === 0) {
      this.buildFallbackWheels();
    }
  }

  private buildFallbackWheels(): void {
    const spec = this.spec;
    const radius = clamp(spec.height * 0.2, 0.3, 0.4);
    const wheelWidth = 0.24;
    const trackHalf = spec.halfWidth - 0.12;
    const axleZ = spec.wheelBase * 0.5;
    const tireGeo = this.trackGeometry(new THREE.CylinderGeometry(radius, radius, wheelWidth, 18));
    tireGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.85, metalness: 0.05 });
    this.ownedMaterials.push(tireMat);
    const layout: { key: WheelKey; x: number; z: number; front: boolean }[] = [
      { key: 'fl', x: trackHalf, z: axleZ, front: true },
      { key: 'fr', x: -trackHalf, z: axleZ, front: true },
      { key: 'rl', x: trackHalf, z: -axleZ, front: false },
      { key: 'rr', x: -trackHalf, z: -axleZ, front: false },
    ];
    for (const w of layout) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(w.x, radius, w.z);
      const spinGroup = new THREE.Group();
      steerPivot.add(spinGroup);
      spinGroup.add(new THREE.Mesh(tireGeo, tireMat));
      this.modelContainer.add(steerPivot);
      this.wheels.push({ key: w.key, steerPivot, spinGroup, radius, front: w.front, baseY: steerPivot.position.y });
      const offset = new THREE.Vector3(w.x, 0, w.z);
      if (w.front) this.frontWheelOffsets.push(offset);
      else this.rearWheelOffsets.push(offset);
    }
  }

  private clearVisual(): void {
    // Vorherige Modellknoten entfernen (Geometrien des Templates gehören dem Cache).
    while (this.modelContainer.children.length > 0) {
      this.modelContainer.remove(this.modelContainer.children[0]!);
    }
    this.wheels.length = 0;
    this.tankWheels.length = 0;
    this.frontWheelOffsets.length = 0;
    this.rearWheelOffsets.length = 0;
    this.allBodyMeshes.length = 0;
    this.shadowMeshes.length = 0;
    this.glassMeshes.length = 0;
    this.tipperNode = null;
    this.tipperBaseRotX = 0;
    for (const offset of this.exhaustOffsets) {
      // Exhaust-Positionen werden aus den Maßen neu berechnet (unten).
      offset.set(offset.x, 0.26, -this.spec.halfLength - 0.02);
    }
  }

  // ------------------------------------------------------------ Update (visuell)

  updateVisual(dt: number, state: RigVisualState): void {
    if (this.disposed) return;
    const safeDt = clamp(dt, 0.0001, 0.08);
    this.time += safeDt;
    const spec = this.spec;
    const speedFrac = clamp(Math.abs(state.vLong) / spec.maxSpeed, 0, 1.2);

    // Panzer-Ketten: Laufrollen drehen mit der Geschwindigkeit (auch rückwärts).
    for (const wheel of this.tankWheels) {
      wheel.mesh.rotation.x += (state.vLong / Math.max(0.2, wheel.radius)) * safeDt;
    }

    // Räder: drehen und vorn lenken; platte Reifen hängen sichtbar tief.
    for (const wheel of this.wheels) {
      this.spinAngle = (wheel.spinGroup.rotation.x += (state.vLong / Math.max(0.2, wheel.radius)) * safeDt);
      if (wheel.front) {
        wheel.steerPivot.rotation.y = -state.steer;
      }
      const flat = (this.flatMask & WHEEL_FLAT_BIT[wheel.key]) !== 0;
      wheel.steerPivot.position.y = flat ? wheel.baseY - Math.min(0.14, wheel.radius * 0.3) : wheel.baseY;
      wheel.spinGroup.scale.y = flat ? 0.64 : 1;
    }
    void this.spinAngle;

    // Body-Roll (Neigen in Kurven, Nicken beim Beschleunigen/Bremsen).
    const steerNorm = clamp(state.steer / 0.58, -1, 1);
    let targetRoll = -steerNorm * Math.min(1, speedFrac * 1.3) * 0.085 * (state.rollScale ?? 1);
    let targetPitch = -clamp(state.accel / 16, -1, 1) * 0.04;
    if (this.isTwoWheeler) {
      // Zweirad legt sich in Kurven (Schräglage kommt aus der Physik).
      targetRoll = state.lean ?? -steerNorm * Math.min(1, speedFrac * 1.3) * 0.36;
      targetPitch = 0;
    }
    const smooth = 1 - Math.exp(-safeDt * (this.isTwoWheeler ? 13 : 7));
    this.roll += (targetRoll - this.roll) * smooth;
    this.pitch += (targetPitch - this.pitch) * smooth;
    this.bodyRoll.rotation.z = this.roll;
    this.bodyRoll.rotation.x = this.pitch;
    // Leichtes Wanken bei starkem Drift.
    this.bodyRoll.position.y = this.isTwoWheeler ? 0 : -this.suspensionDrop + Math.sin(this.time * 9) * 0.008 * Math.min(1, speedFrac * 3);

    // Sonderteile: Gabelhub, Schaufelhub, Bustüren, Kippmulde, Fahrrad-Pedalieren.
    if (this.spec.hasLift) {
      this.liftGroup.position.y = clamp(state.lift ?? 0, 0, 1) * 1.55;
    }
    if (this.spec.hasBucket) {
      const lift = clamp(state.lift ?? 0, 0, 1);
      this.liftGroup.position.y = lift * 1.75;
      this.liftGroup.rotation.x = -lift * 0.18;
    }
    if (this.doorPanels.length > 0) {
      const open = state.doorsOpen === true;
      for (const door of this.doorPanels) {
        const shift = open ? door.openZ - door.closedZ : 0;
        door.mesh.position.z += (door.closedZ + shift - door.mesh.position.z) * (1 - Math.exp(-safeDt * 10));
      }
    }
    if (this.tipperNode) {
      this.tipperNode.rotation.x = this.tipperBaseRotX - clamp(state.bedTilt ?? 0, 0, 1) * 0.62;
    }
    if (this.isBikeBicycle && this.riderLegs.length > 0) {
      const phase = this.time * (state.pedaling ? 9 : 0);
      for (let i = 0; i < this.riderLegs.length; i += 1) {
        this.riderLegs[i]!.rotation.x = state.pedaling ? Math.sin(phase + i * Math.PI) * 0.34 : 0;
      }
    }

    // Bremslichter.
    const tailTarget = !state.engineOn ? 0.15 : state.braking || state.handbrake ? 4.4 : 1.2;
    this.brakeGlow += (tailTarget - this.brakeGlow) * (1 - Math.exp(-safeDt * 18));
    this.tailMaterial.emissiveIntensity = this.brakeGlow;

    // Scheinwerfer (Emissive über 1).
    this.headMaterial.emissiveIntensity = state.engineOn && state.headlightsOn !== false ? 2.4 : 0.05;

    // Blinker (2,4 Hz).
    this.indicatorPhase += safeDt;
    const blinkOn = this.indicatorPhase % 0.42 < 0.21;
    const leftOn = state.indicator < 0 && blinkOn && state.engineOn;
    const rightOn = state.indicator > 0 && blinkOn && state.engineOn;
    this.indicatorLeftMaterial.emissiveIntensity = leftOn ? 3.2 : 0.08;
    this.indicatorRightMaterial.emissiveIntensity = rightOn ? 3.2 : 0.08;

    // Blaulicht: abwechselnd rot/blau.
    if (spec.hasLightbar) {
      this.lightbarPhase += safeDt * 7.5;
      const on = state.lightbarOn && state.engineOn;
      const red = on && Math.sin(this.lightbarPhase) > 0;
      const blue = on && Math.sin(this.lightbarPhase) <= 0;
      this.lightbarRedMaterial.emissiveIntensity += ((red ? 4.0 : 0.12) - this.lightbarRedMaterial.emissiveIntensity) * (1 - Math.exp(-safeDt * 30));
      this.lightbarBlueMaterial.emissiveIntensity += ((blue ? 4.0 : 0.12) - this.lightbarBlueMaterial.emissiveIntensity) * (1 - Math.exp(-safeDt * 30));
    }
    if (spec.hasRoofSign) {
      this.roofSignMaterial.emissiveIntensity = state.engineOn ? 1.5 + Math.sin(this.time * 3) * 0.15 : 0.1;
    }
    // Unterbodenlicht: sanftes Pulsieren (kein zusätzliches Licht = handyfreundlich).
    if (this.underglowMat && this.kitUnderglow.visible) {
      this.underglowMat.emissiveIntensity = 2.3 + Math.sin(this.time * 5) * 0.5;
    }

    // Schadens-/Zerstörungs-Look + Regenglanz (Tropfen auf dem Klarlack).
    // Sichtbare Kratzer je Schadensstufe (Blechschaden: Kratzer statt teurer Dellen).
    const scratchCount =
      state.healthFrac <= 0 || state.healthFrac < 0.25
        ? this.scratchMeshes.length
        : state.healthFrac < 0.5
          ? 8
          : state.healthFrac < 0.75
            ? 4
            : 0;
    for (let i = 0; i < this.scratchMeshes.length; i += 1) {
      this.scratchMeshes[i]!.visible = i < scratchCount && !this.lodFar && !this.interiorViewActive;
    }
    this.destroyedVisual = state.healthFrac <= 0;
    const soot = clamp(1 - state.healthFrac * 1.5, 0, 1);
    const wet = clamp(this.wetness, 0, 1);
    if (this.destroyedVisual) {
      this.bodyMaterial.color.setHex(0x1b1b1d);
      this.bodyMaterial.roughness = 0.92;
      this.bodyMaterial.clearcoat = 0.1;
      this.bodyMaterial.clearcoatNormalScale.set(0, 0);
    } else {
      // Nach Reparatur/Reset die ursprüngliche Lackfarbe und Lackart wiederherstellen.
      const finish = PAINT_FINISH_VALUES[this.finish] ?? PAINT_FINISH_VALUES.gloss;
      if (!this.bodyMaterial.map) {
        this.bodyMaterial.color.setHex(this.paintColor ?? this.spec.bodyColor);
      }
      this.bodyMaterial.metalness = finish.metalness;
      this.bodyMaterial.roughness = lerp(finish.roughness, 0.72, soot) * (1 - 0.18 * wet);
      this.bodyMaterial.clearcoat = finish.clearcoat;
      this.bodyMaterial.clearcoatRoughness = lerp(finish.clearcoatRoughness, finish.clearcoatRoughness * 0.4, wet);
      this.bodyMaterial.envMapIntensity = finish.envMapIntensity + wet * 0.5;
      this.bodyMaterial.clearcoatNormalScale.set(finish.beadScale * wet, finish.beadScale * wet);
      // Schnee auf dem Auto: Dach/Haube/Lack bekommen eine weiße Schneeschicht.
      if (this.snowCover > 0.02) {
        this.bodyMaterial.color.lerp(this.snowTint, clamp(this.snowCover * 0.55, 0, 0.7));
      }
    }

    // Lenkrad + Hände drehen sich beim Lenken mit.
    this.steeringWheel.rotation.z = steeringWheelAngle(state.steer);

    // Scheibenwischer: wischen nur, wenn aktiv (Regen) und nicht im Fern-LOD.
    if (this.wiperActive) {
      this.wiperPhase += safeDt * 8.5;
      const sweep = Math.sin(this.wiperPhase) * 0.55;
      for (let i = 0; i < this.wiperArms.length; i += 1) {
        const base = i === 0 ? -0.55 : 0.55;
        this.wiperArms[i]!.rotation.z = base + sweep;
      }
    }

    // Sichtbarkeit: LOD und Innenansicht (blendet Außenkarosserie/Scheiben aus).
    this.applyInteriorVisibility();
  }

  /** Zeigt platte Reifen an (Bit-Maske fl=1, fr=2, rl=4, rr=8; 0 = alle heil). */
  setFlatTires(mask: number): void {
    this.flatMask = mask & 15;
  }

  /** Sichtbare Ladung: 0..n Kisten auf Pritsche bzw. Dach. */
  setCargoCount(count: number): void {
    const safe = Number.isFinite(count) ? Math.max(0, Math.min(this.cargoMeshes.length, Math.round(count))) : 0;
    for (let i = 0; i < this.cargoMeshes.length; i += 1) {
      this.cargoMeshes[i]!.visible = i < safe;
    }
  }

  /** Baut einfache Holzkisten für die Ladefläche (nur Pick-ups/Transporter). */
  private buildCargoBoxes(): void {
    const spec = this.spec;
    if (cargoCapacity(spec) <= 0) return;
    const W = spec.halfWidth * 2;
    const L = spec.halfLength * 2;
    const isPickup = spec.category === 'pickup';
    const count = Math.min(6, cargoCapacity(spec));
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb58a4a, roughness: 0.82, metalness: 0.05 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x6e4f25, roughness: 0.85, metalness: 0.05 });
    this.ownedMaterials.push(woodMat, edgeMat);
    const boxGeo = this.trackGeometry(new THREE.BoxGeometry(0.46, 0.4, 0.46));
    const edgeGeo = this.trackGeometry(new THREE.BoxGeometry(0.5, 0.06, 0.5));
    for (let i = 0; i < count; i += 1) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(boxGeo, woodMat);
      box.castShadow = true;
      const lid = new THREE.Mesh(edgeGeo, edgeMat);
      lid.position.y = 0.2;
      g.add(box, lid);
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = (col === 0 ? 1 : -1) * W * 0.22;
      if (isPickup) {
        g.position.set(x, 0.96 + (row === 2 ? 0.42 : 0), -L * 0.14 - row * L * 0.13);
      } else {
        // Transporter: Kisten liegen auf dem Dachgepäck (von außen sichtbar).
        g.position.set(x, spec.height + 0.22, -L * 0.28 + row * 0.5);
      }
      g.visible = false;
      this.cargoGroup.add(g);
      this.cargoMeshes.push(g);
      void lid;
    }
  }

  /** Sichtbare Kratzer an den Flanken, Front und Heck (Blechschaden ohne teure Dellen). */
  private buildDamageScratches(): void {
    const spec = this.spec;
    const W = spec.halfWidth * 2;
    const L = spec.halfLength * 2;
    const H = spec.height;
    const scratchMat = new THREE.MeshStandardMaterial({
      color: 0x9aa2ac,
      roughness: 0.32,
      metalness: 0.85,
      envMapIntensity: 1.4,
    });
    this.ownedMaterials.push(scratchMat);
    // Deterministische Muster statt Zufall (gleiches Auto = gleiche Kratzer).
    const seeds = [
      0.18, 0.42, 0.63, 0.27, 0.55, 0.78, 0.34, 0.49, 0.71, 0.22, 0.6, 0.4,
    ];
    for (let i = 0; i < seeds.length; i += 1) {
      const t = seeds[i]!;
      const side = i % 2 === 0 ? 1 : -1;
      const long = 0.5 + (i % 3) * 0.28;
      const geo = this.trackGeometry(new THREE.BoxGeometry(0.012, 0.035, long));
      const mesh = new THREE.Mesh(geo, scratchMat);
      if (i < 8) {
        mesh.position.set(side * (W * 0.5 + 0.012), 0.42 + (H - 0.42) * t, (i % 4 - 1.5) * L * 0.16);
        mesh.rotation.x = (i % 3 - 1) * 0.16;
      } else if (i < 10) {
        // Heckklappe/Stoßstange hinten.
        mesh.position.set((i % 3 - 1) * W * 0.22, 0.46 + H * 0.16 * t, -spec.halfLength - 0.012);
        mesh.rotation.y = Math.PI / 2;
        mesh.rotation.z = t * 0.3;
      } else {
        // Vorderfront.
        mesh.position.set((i % 3 - 1) * W * 0.2, 0.48 + H * 0.14 * t, spec.halfLength + 0.012);
        mesh.rotation.y = Math.PI / 2;
        mesh.rotation.z = -t * 0.25;
      }
      mesh.visible = false;
      mesh.castShadow = false;
      this.damageGroup.add(mesh);
      this.scratchMeshes.push(mesh);
    }
  }

  /** Schaltet die Scheibenwischer an/aus (sichtbar nur bei Regen am Spielerauto). */
  setWipers(active: boolean): void {
    this.wiperActive = active;
  }

  /** Regenstärke 0..1: nasser, glänzender Lack mit feinen Tropfen. */
  setWetness(value: number): void {
    this.wetness = clamp(Number.isFinite(value) ? value : 0, 0, 1);
  }

  /** Schneedecke 0..1: weißer Schnee auf dem Auto. */
  setSnow(value: number): void {
    this.snowCover = clamp(Number.isFinite(value) ? value : 0, 0, 1);
  }

  /** Aktiviert/deaktiviert das echte SpotLight (nur für das Spielerauto). */
  setSpotEnabled(enabled: boolean): void {
    this.headSpot.visible = enabled && !this.interiorViewActive;
    this.headSpot.intensity = enabled ? 42 : 0;
  }

  /** Einfaches LOD: weit weg keine Detail-Overlays und keine Schatten. */
  setLod(far: boolean): void {
    if (this.lodFar === far) return;
    this.lodFar = far;
    // Ferne Fahrzeuge: Innenraum-/Anbau-Details komplett ausblenden (viele kleine Meshes,
    // die sonst Draw Calls und Schattenwurf kosten).
    this.applyInteriorVisibility();
    if (far) this.headSpot.visible = false;
    for (const mesh of this.allBodyMeshes) mesh.castShadow = !far;
    for (const mesh of this.shadowMeshes) mesh.castShadow = !far;
  }

  /** Weltkoordinaten eines lokalen Rad-Offsets unter Berücksichtigung von Position/Drehung. */
  localToWorld(offset: THREE.Vector3, x: number, z: number, heading: number, out: THREE.Vector3): THREE.Vector3 {
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    out.set(x + offset.x * cosH + offset.z * sinH, offset.y, z - offset.x * sinH + offset.z * cosH);
    return out;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeFromParent();
    this.bodyRoll.removeFromParent();
    for (const geometry of this.ownedGeometries) geometry.dispose();
    for (const material of this.ownedMaterials) material.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.wheels.length = 0;
  }
}
