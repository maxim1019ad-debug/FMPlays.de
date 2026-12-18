import * as THREE from 'three';
import type { VehicleTemplate, WheelKey } from './VehicleAssets';
import { clamp, lerp, type VehicleSpec } from './vehicleData';

const upgradedMaterials = new WeakSet<THREE.Material>();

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
}

interface WheelRig {
  key: WheelKey;
  steerPivot: THREE.Group;
  spinGroup: THREE.Object3D;
  radius: number;
  front: boolean;
}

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

  private readonly bodyMaterial: THREE.MeshPhysicalMaterial;
  private readonly glassMaterial: THREE.MeshPhysicalMaterial;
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

  private readonly wheels: WheelRig[] = [];
  private readonly lightbarGroup = new THREE.Group();
  private readonly roofSignGroup = new THREE.Group();
  private readonly headSpot: THREE.SpotLight;
  private readonly allBodyMeshes: THREE.Mesh[] = [];

  private hasTemplate = false;
  /** Lackfarbe zur Laufzeit (z. B. gekapertes NPC-Auto); null = Spec-Farbe. */
  private paintColor: number | null = null;
  private roll = 0;
  private pitch = 0;
  private spinAngle = 0;
  private time = 0;
  private indicatorPhase = 0;
  private lightbarPhase = 0;
  private brakeGlow = 1.2;
  private lodFar = false;
  private destroyedVisual = false;
  private disposed = false;

  constructor(spec: VehicleSpec) {
    this.spec = spec;
    this.root.name = `Vehicle_${spec.id}`;
    this.bodyRoll.name = 'BodyRoll';
    this.root.add(this.bodyRoll);
    this.bodyRoll.add(this.modelContainer);
    this.bodyRoll.add(this.overlayGroup);
    this.overlayGroup.name = 'Lights';

    const halfW = spec.halfWidth;
    const halfL = spec.halfLength;
    const H = spec.height;

    this.bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: spec.bodyColor,
      metalness: 0.62,
      roughness: 0.27,
      clearcoat: 1.0,
      clearcoatRoughness: 0.045,
      envMapIntensity: 1.45,
      sheen: 0.25,
      sheenColor: new THREE.Color(0xffffff),
      sheenRoughness: 0.35,
    });
    this.ownedMaterials.push(this.bodyMaterial);

    this.glassMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x060b10,
      metalness: 0.5,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.025,
      transparent: true,
      opacity: 0.82,
      envMapIntensity: 2.1,
    });
    this.ownedMaterials.push(this.glassMaterial);

    this.headMaterial = new THREE.MeshStandardMaterial({
      color: 0x2a2a24,
      emissive: new THREE.Color(0xfff1cf),
      emissiveIntensity: 2.6,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.ownedMaterials.push(this.headMaterial);

    this.tailMaterial = new THREE.MeshStandardMaterial({
      color: 0x330404,
      emissive: new THREE.Color(0xff1a10),
      emissiveIntensity: 1.2,
      roughness: 0.3,
      metalness: 0.2,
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
    const headX = halfW - 0.3;
    for (const side of [1, -1]) {
      const head = new THREE.Mesh(headGeo, this.headMaterial);
      head.position.set(side * headX, headY, halfL - 0.015);
      head.name = 'HeadlightOverlay';
      this.overlayGroup.add(head);
      const tail = new THREE.Mesh(tailGeo, this.tailMaterial);
      tail.position.set(side * headX, headY + 0.04, -halfL + 0.015);
      tail.name = 'TaillightOverlay';
      this.overlayGroup.add(tail);
      const frontIndicator = new THREE.Mesh(indicatorGeo, side > 0 ? this.indicatorLeftMaterial : this.indicatorRightMaterial);
      frontIndicator.position.set(side * (halfW - 0.06), headY - 0.01, halfL - 0.02);
      this.overlayGroup.add(frontIndicator);
      const rearIndicator = new THREE.Mesh(indicatorGeo, side > 0 ? this.indicatorLeftMaterial : this.indicatorRightMaterial);
      rearIndicator.position.set(side * (halfW - 0.08), headY + 0.06, -halfL + 0.02);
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
    this.lightbarGroup.add(barBase, redHalf, blueHalf);
    this.lightbarGroup.visible = spec.hasLightbar;
    this.bodyRoll.add(this.lightbarGroup);

    const roofGeo = this.trackGeometry(new THREE.BoxGeometry(0.52, 0.15, 0.2));
    const roofSign = new THREE.Mesh(roofGeo, this.roofSignMaterial);
    this.roofSignGroup.position.set(0, H - 0.01, -0.15);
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

    // Start: prozeduraler Bau, bis ein GLB-Template geladen ist.
    this.buildProcedural();
    void headY;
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

  /** Setzt die Lackfarbe (z. B. beim Kavern die Farbe des NPC-Autos übernehmen). */
  setBodyColor(color: number): void {
    if (!Number.isFinite(color)) return;
    this.paintColor = color;
    this.bodyMaterial.color.setHex(color);
    this.bodyMaterial.needsUpdate = true;
  }

  // ------------------------------------------------------------ Prozeduraler Fallback

  private buildProcedural(): void {
    this.clearVisual();
    this.hasTemplate = false;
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
    this.allBodyMeshes.push(bodyLower);

    const shoulderGeo = this.trackGeometry(new THREE.BoxGeometry(W * 0.9, H * 0.14, L * 0.9));
    const shoulder = new THREE.Mesh(shoulderGeo, this.bodyMaterial);
    shoulder.position.y = 0.3 + bodyLowerH + H * 0.05;
    shoulder.castShadow = true;
    group.add(shoulder);
    this.allBodyMeshes.push(shoulder);

    // Kabine (getöntes Glas) + Dach
    const cabinLength = spec.classId === 'suv' ? L * 0.56 : spec.classId === 'sport' || spec.classId === 'muscle' ? L * 0.38 : L * 0.46;
    const cabinHeight = spec.classId === 'suv' ? H * 0.34 : H * 0.3;
    const cabinZ = spec.classId === 'sport' || spec.classId === 'muscle' ? -L * 0.06 : -L * 0.04;
    const cabinGeo = this.trackGeometry(new THREE.BoxGeometry(W * 0.82, cabinHeight, cabinLength));
    const cabin = new THREE.Mesh(cabinGeo, this.glassMaterial);
    cabin.position.set(0, 0.3 + bodyLowerH + cabinHeight * 0.5 - 0.04, cabinZ);
    group.add(cabin);
    const roofGeo = this.trackGeometry(new THREE.BoxGeometry(W * 0.74, H * 0.06, cabinLength * 0.82));
    const roof = new THREE.Mesh(roofGeo, this.bodyMaterial);
    roof.position.set(0, 0.3 + bodyLowerH + cabinHeight - 0.03, cabinZ);
    roof.castShadow = true;
    group.add(roof);
    this.allBodyMeshes.push(roof);

    // Räder prozedural: Reifen + Felge + Nabe als eigene Knoten
    const tireGeo = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 18));
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius * 0.58, wheelRadius * 0.58, wheelWidth + 0.02, 12));
    rimGeo.rotateZ(Math.PI / 2);
    const hubGeo = this.trackGeometry(new THREE.CylinderGeometry(wheelRadius * 0.2, wheelRadius * 0.2, wheelWidth + 0.06, 8));
    hubGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.92, metalness: 0.02, envMapIntensity: 0.4 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d8de, roughness: 0.16, metalness: 1.0, envMapIntensity: 1.7 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.4 });
    const spokeGeo = this.trackGeometry(new THREE.BoxGeometry(wheelWidth * 0.62, wheelRadius * 1.72, wheelRadius * 0.1));
    this.ownedMaterials.push(tireMat, rimMat, hubMat);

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
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      const hub = new THREE.Mesh(hubGeo, hubMat);
      spinGroup.add(tire, rim, hub);
      for (let s = 0; s < 3; s += 1) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.rotation.x = (s / 3) * Math.PI;
        spinGroup.add(spoke);
      }
      group.add(steerPivot);
      this.wheels.push({ key: w.key, steerPivot, spinGroup, radius: wheelRadius, front: w.front });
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
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) upgradeCarPartMaterial(mat, `${name} ${matName}`);
        }
        object.castShadow = object.castShadow || /wheel|tire|tyre/.test(name) || /wheel|tire|tyre/.test(matName);
        this.shadowMeshes.push(object);
      }
      object.receiveShadow = false;
    });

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
      this.wheels.push({ key: meta.key, steerPivot, spinGroup, radius: meta.radius, front: meta.key === 'fl' || meta.key === 'fr' });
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
      this.wheels.push({ key: w.key, steerPivot, spinGroup, radius, front: w.front });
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
    this.frontWheelOffsets.length = 0;
    this.rearWheelOffsets.length = 0;
    this.allBodyMeshes.length = 0;
    this.shadowMeshes.length = 0;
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

    // Räder: drehen und vorn lenken.
    for (const wheel of this.wheels) {
      this.spinAngle = (wheel.spinGroup.rotation.x += (state.vLong / Math.max(0.2, wheel.radius)) * safeDt);
      if (wheel.front) {
        wheel.steerPivot.rotation.y = -state.steer;
      }
    }
    void this.spinAngle;

    // Body-Roll (Neigen in Kurven, Nicken beim Beschleunigen/Bremsen).
    const steerNorm = clamp(state.steer / 0.58, -1, 1);
    const targetRoll = -steerNorm * Math.min(1, speedFrac * 1.3) * 0.085;
    const targetPitch = -clamp(state.accel / 16, -1, 1) * 0.04;
    const smooth = 1 - Math.exp(-safeDt * 7);
    this.roll += (targetRoll - this.roll) * smooth;
    this.pitch += (targetPitch - this.pitch) * smooth;
    this.bodyRoll.rotation.z = this.roll;
    this.bodyRoll.rotation.x = this.pitch;
    // Leichtes Wanken bei starkem Drift.
    this.bodyRoll.position.y = Math.sin(this.time * 9) * 0.008 * Math.min(1, speedFrac * 3);

    // Bremslichter.
    const tailTarget = !state.engineOn ? 0.15 : state.braking || state.handbrake ? 4.4 : 1.2;
    this.brakeGlow += (tailTarget - this.brakeGlow) * (1 - Math.exp(-safeDt * 18));
    this.tailMaterial.emissiveIntensity = this.brakeGlow;

    // Scheinwerfer (Emissive über 1).
    this.headMaterial.emissiveIntensity = state.engineOn ? 2.6 : 0.05;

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

    // Schadens-/Zerstörungs-Look.
    this.destroyedVisual = state.healthFrac <= 0;
    const soot = clamp(1 - state.healthFrac * 1.5, 0, 1);
    if (this.destroyedVisual) {
      this.bodyMaterial.color.setHex(0x1b1b1d);
      this.bodyMaterial.roughness = 0.92;
      this.bodyMaterial.clearcoat = 0.1;
    } else {
      this.bodyMaterial.roughness = lerp(0.3, 0.72, soot);
      this.bodyMaterial.clearcoat = 1.0;
    }

    // LOD: Details und Schattenwurf bei weiter Entfernung sparen.
    this.overlayGroup.visible = !this.lodFar;
    this.lightbarGroup.visible = spec.hasLightbar && !this.lodFar;
    this.roofSignGroup.visible = spec.hasRoofSign && !this.lodFar;
  }

  /** Aktiviert/deaktiviert das echte SpotLight (nur für das Spielerauto). */
  setSpotEnabled(enabled: boolean): void {
    this.headSpot.visible = enabled;
    this.headSpot.intensity = enabled ? 42 : 0;
  }

  /** Einfaches LOD: weit weg keine Detail-Overlays und keine Schatten. */
  setLod(far: boolean): void {
    if (this.lodFar === far) return;
    this.lodFar = far;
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
