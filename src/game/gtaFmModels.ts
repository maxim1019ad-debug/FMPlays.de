import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {
  GTA_BUILDING_MODEL_FILES,
  GTA_ENV_PROP_MODEL_FILES,
  GTA_MODEL_BASE,
  GTA_SCENERY_BUILDING_FILES,
} from '../data/gtaFmAssets';
import type { GtaEnvBuilding } from '../data/gtaFmEnvironment';

/**
 * CC0-Modelle für GTA FM:
 * - Stadt: Kenney City Kits (Commercial, Industrial, Suburban), CC0
 * - Umgebung: Kenney City Kit Roads (Laternen, Kegel, Barrieren, Schilder, Ampeln …)
 *   und Kenney Nature Kit (Palmen, Bäume, Büsche, Gras, Zäune, Steine), CC0
 * - Autos: Zuujis Cars (realistische Rennwagen, CC0) mit Lack-, Glas-, Chrom-
 *   und Lampen-Materialien sowie eigenen Rad-Knoten.
 * Die Dateien liegen unter `public/assets/gta/…` und werden asynchron geladen.
 * Fehlt ein Modell oder schlägt der Download fehl, bleibt der prozedurale Fallback aktiv.
 */

export { GTA_BUILDING_MODEL_FILES };

/** Ordnet parkende Autos (Prop-IDs) und das Spielerfahrzeug GLB-Modellen zu. */
export const GTA_CAR_MODEL_FILES: Record<string, string> = {
  // Ausstellungsauto beim BMR-Autohändler:
  'car-1': 'cars/bluehour.glb',
  'car-2': 'cars/windshift.glb',
  'car-3': 'cars/longnote.glb',
  'car-4': 'cars/skipjack.glb',
  'car-5': 'cars/broadside.glb',
  'car-6': 'cars/broadside.glb',
  'car-7': 'cars/quickstep.glb',
  'car-8': 'cars/windshift.glb',
  'car-9': 'cars/longnote.glb',
  // Gratis-Starterauto: BMR 336i (90er-Limousine, PBR-Texturen, ~19.900 Dreiecke)
  player: 'cars/bmr-336i.glb',
  // Wählbares Elektroauto: Volt E (Tesla-Stil, PBR-Texturen, ~18.800 Dreiecke)
  'player-tesla': 'cars/white-electric-car.glb',
  // Wählbares Motorrad: MX 450 (Motocross / Dirt Bike, PBR-Texturen, ~19.600 Dreiecke)
  'player-motocross': 'cars/green-motocross-bike.glb',
};

export interface GtaCarWheelRef {
  pivot: THREE.Object3D;
  spin: THREE.Object3D;
  front: boolean;
}

export interface GtaCarModel {
  group: THREE.Group;
  wheels: GtaCarWheelRef[];
  tailMat?: THREE.MeshStandardMaterial;
}

export interface GtaBuildingPlacement {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}

/** Standard-Zielmaße der Umgebungs-Props (Meter). Fehlen width/depth, wird gleichmäßig auf height skaliert. */
const ENV_MODEL_DIMS: Record<string, { height?: number; width?: number; depth?: number }> = {
  lampCurvedDouble: { height: 8.2 },
  lampCurved: { height: 6.8 },
  cone: { height: 0.78 },
  barrier: { width: 2.0, height: 1.05, depth: 0.55 },
  constructionFence: { width: 3.2, height: 1.2, depth: 0.2 },
  signStreet: { height: 2.7 },
  signWarning: { height: 2.8 },
  signStop: { height: 2.8 },
  signHighway: { height: 5.4 },
  trafficLight: { height: 5.0 },
  dumpster: { width: 2.2, height: 1.5, depth: 1.5 },
  powerPole: { height: 9.5 },
  palmTall: { height: 7.6 },
  palmBend: { height: 7.2 },
  treeDefault: { height: 6.4 },
  treeOak: { height: 5.8 },
  treePine: { height: 7.4 },
  treeDetailed: { height: 7.6 },
  treeSmall: { height: 4.2 },
  bush: { height: 1.0 },
  bushDetailed: { height: 1.4 },
  bushLarge: { height: 0.9 },
  grassTuft: { height: 0.55 },
  grassLarge: { height: 0.7 },
  flowerPurple: { height: 0.5 },
  flowerYellow: { height: 0.5 },
  fencePlanks: { width: 3.0, height: 1.15, depth: 0.16 },
  fenceGate: { width: 2.0, height: 1.2, depth: 0.2 },
  woodSign: { height: 1.5 },
  rockSmall: { height: 0.55 },
  rockLarge: { height: 1.5 },
};

/** Setzt Schatten und einen natürlichen Material-Look für geladene Gebäude-Modelle. */
function applyBuildingLook(root: THREE.Object3D, shadows: boolean): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      const standard = material as THREE.MeshStandardMaterial;
      if (typeof standard.envMapIntensity === 'number') {
        standard.envMapIntensity = 0.7;
      }
      if (typeof standard.roughness === 'number') {
        standard.roughness = Math.max(standard.roughness, 0.62);
      }
      if (standard.map) {
        standard.map.colorSpace = THREE.SRGBColorSpace;
        standard.map.anisotropy = Math.max(standard.map.anisotropy, 4);
      }
    }
  });
}

/** Natürlicher Look für Umgebungs-Props (Bäume, Laternen, Schilder, Kegel …). */
function applyEnvLook(root: THREE.Object3D, shadows: boolean): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      const standard = material as THREE.MeshStandardMaterial;
      if (standard.map) {
        standard.map.colorSpace = THREE.SRGBColorSpace;
        standard.map.anisotropy = Math.max(standard.map.anisotropy, 4);
      }
      if (typeof standard.envMapIntensity === 'number') {
        standard.envMapIntensity = 0.45;
      }
      const name = (standard.name || '').toLowerCase();
      // Kenney Nature Kit nutzt türkise Fantasie-Farben; für den natürlichen Sonnenuntergang
      // werden Laub, Gras, Holz und Erde auf gedeckte Naturtöne umgestellt.
      if (!standard.map && typeof standard.color !== 'undefined') {
        let natural: number | null = null;
        if (name.includes('leaf')) natural = name.includes('dark') ? 0x445c33 : 0x56703f;
        else if (name.includes('grass')) natural = 0x5f7545;
        else if (name.includes('woodbark')) natural = 0x6f5440;
        else if (name.includes('wood')) natural = 0x8a6b4c;
        else if (name.includes('dirt')) natural = 0x7d6a55;
        if (natural !== null) standard.color.setHex(natural);
      }
      if (typeof standard.roughness === 'number' && typeof standard.metalness === 'number') {
        if (name.includes('leaf') || name.includes('grass') || name.includes('wood') || name.includes('dirt')) {
          standard.roughness = Math.max(standard.roughness, 0.82);
          standard.metalness = 0;
        } else {
          standard.roughness = Math.max(standard.roughness, 0.5);
          standard.metalness = Math.min(standard.metalness, 0.35);
        }
      }
    }
  });
}

/**
 * Autos: Lack glänzt, Glas/Chrom spiegeln die Umgebung, Scheinwerfer,
 * Blinker und Rücklichter werden emissiv. Optional wird der Lack eingefärbt
 * (eigene Material-Kopie, damit andere Autos unberührt bleiben).
 */
function applyCarLook(root: THREE.Object3D, shadows: boolean, paintHex?: number): THREE.MeshStandardMaterial | undefined {
  let tailMat: THREE.MeshStandardMaterial | undefined;
  const upgradedPaint = new Map<THREE.Material, THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const nextMaterials = sourceMaterials.map((source) => {
      if (!source) return source;
      const material = source as THREE.MeshStandardMaterial;
      const name = (material.name || '').toLowerCase();
      if (material.map) {
        material.map.anisotropy = Math.max(material.map.anisotropy, 8);
      }
      if (name.includes('paint')) {
        let physical = upgradedPaint.get(material) as THREE.MeshPhysicalMaterial | undefined;
        if (!physical) {
          physical = new THREE.MeshPhysicalMaterial();
          // Nur die Standard-PBR-Felder übernehmen: MeshPhysicalMaterial.copy() erwartet
          // eine Physical-Quelle und wirft sonst bei den Physical-only-Feldern (three 0.187).
          THREE.MeshStandardMaterial.prototype.copy.call(physical, material);
          if (paintHex !== undefined) physical.color.setHex(paintHex);
          physical.clearcoat = 1;
          physical.clearcoatRoughness = 0.06;
          physical.roughness = Math.min(physical.roughness, 0.3);
          physical.metalness = Math.max(physical.metalness, 0.4);
          physical.envMapIntensity = 1.5;
          upgradedPaint.set(material, physical);
        }
        return physical;
      }
      if (!material.emissive) return material;
      if (name.includes('headlight')) {
        material.emissive.setHex(0xfff1cc);
        material.emissiveIntensity = 1.4;
        material.toneMapped = true;
      } else if (name.includes('taillight')) {
        material.emissive.setHex(0xff2233);
        material.emissiveIntensity = 1.1;
        material.toneMapped = true;
        tailMat = material;
      } else if (name.includes('signal')) {
        material.emissive.setHex(0xffa726);
        material.emissiveIntensity = 0.45;
      }
      if (name.includes('glass')) {
        material.roughness = Math.min(material.roughness, 0.08);
        material.envMapIntensity = 1.8;
      } else if (name.includes('chrome')) {
        material.metalness = 1;
        material.roughness = Math.min(material.roughness, 0.18);
        material.envMapIntensity = 1.8;
      } else if (name.includes('rim')) {
        material.metalness = Math.max(material.metalness, 0.7);
        material.envMapIntensity = 1.2;
      } else if (name.includes('tyre')) {
        material.roughness = Math.max(material.roughness, 0.9);
      } else if (!name) {
        // Einzel-Mesh-PBR-Modelle wie der BMR 336i: Texturen bleiben, Reflexionen steigen.
        material.envMapIntensity = 1.35;
      }
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? nextMaterials : nextMaterials[0];
  });
  return tailMat;
}

/** Skaliert ein Modell so, dass es exakt in Breite × Höhe × Tiefe passt (Boden bei y = 0). */
export function fitModelToBox(
  source: THREE.Object3D,
  width: number,
  height: number,
  depth: number,
  shadows: boolean,
): THREE.Group {
  const clone = source.clone(true);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  clone.position.set(-center.x, -box.min.y, -center.z);
  const inner = new THREE.Group();
  inner.add(clone);
  inner.scale.set(
    width / Math.max(size.x, 1e-4),
    height / Math.max(size.y, 1e-4),
    depth / Math.max(size.z, 1e-4),
  );
  applyBuildingLook(inner, shadows);

  const root = new THREE.Group();
  root.add(inner);
  return root;
}

/**
 * Skaliert ein Auto gleichmäßig auf die Zielbreite; Front zeigt in +Z, Boden bei y = 0.
 * Rad-Knoten heißen `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr` (Pivot in Radmitte).
 */
export function createCarFromModel(
  source: THREE.Object3D,
  shadows: boolean,
  targetWidth = 2.0,
  paintHex?: number,
): GtaCarModel {
  const clone = source.clone(true);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = targetWidth / Math.max(size.x, 1e-4);

  clone.position.set(-center.x, -box.min.y, -center.z);
  clone.scale.setScalar(scale);
  const tailMat = applyCarLook(clone, shadows, paintHex);

  const wheels: GtaCarWheelRef[] = [];
  clone.traverse((obj) => {
    if (obj === clone) return;
    const name = obj.name.toLowerCase();
    if (name.startsWith('wheel')) {
      if (wheels.some((wheel) => wheel.pivot === obj)) return;
      const front = name.includes('front') || /(^|[_-])f[lr]($|[_-])/.test(name);
      wheels.push({ pivot: obj, spin: obj, front });
    }
  });

  const group = new THREE.Group();
  group.add(clone);
  return { group, wheels, tailMat };
}

/** Ausrichtung der Kulissen-Gebäude: Front zeigt immer zur Stadt. */
function sceneryFacingRotation(x: number, z: number): number {
  if (z > 196) return Math.PI;
  if (z < -100) return 0;
  if (x > 124) return -Math.PI / 2;
  if (x < -124) return Math.PI / 2;
  return z > 0 ? Math.PI : 0;
}

export class GtaModelLibrary {
  private loader = new GLTFLoader();
  private models = new Map<string, THREE.Object3D>();
  private loading: Promise<void> | null = null;

  /** Lädt Gebäude-, Umgebungs- und Auto-Modelle parallel; einzelne Fehler werden übersprungen. */
  loadAll(): Promise<void> {
    if (this.loading) return this.loading;
    const files = new Set([
      ...Object.values(GTA_BUILDING_MODEL_FILES),
      ...GTA_SCENERY_BUILDING_FILES,
      ...Object.values(GTA_ENV_PROP_MODEL_FILES),
      ...Object.values(GTA_CAR_MODEL_FILES),
    ]);
    this.loading = Promise.all(
      [...files].map(async (file) => {
        try {
          const gltf: GLTF = await this.loader.loadAsync(`${GTA_MODEL_BASE}/${file}`);
          this.models.set(file, gltf.scene);
        } catch (error) {
          console.warn(`[GTA FM] Modell konnte nicht geladen werden: ${file}`, error);
        }
      }),
    ).then(() => undefined);
    return this.loading;
  }

  hasModel(key: string, kind: 'building' | 'car' | 'env'): boolean {
    const file =
      kind === 'building'
        ? GTA_BUILDING_MODEL_FILES[key]
        : kind === 'env'
          ? GTA_ENV_PROP_MODEL_FILES[key]
          : GTA_CAR_MODEL_FILES[key];
    return Boolean(file && this.models.has(file));
  }

  hasSceneryBuilding(file: string): boolean {
    return this.models.has(file);
  }

  /** Erstellt ein passend skaliertes und ausgerichtetes Gebäude (Front zeigt zur Straße). */
  createBuildingFor(b: GtaBuildingPlacement, shadows: boolean): THREE.Group | null {
    const file = GTA_BUILDING_MODEL_FILES[b.id];
    const source = file ? this.models.get(file) : undefined;
    if (!source) return null;
    const group = fitModelToBox(source, b.width, b.height, b.depth, shadows);
    group.position.set(b.x, 0.15, b.z);
    // Kenney-Front zeigt in +Z; Gebäude auf der Südseite (z > 0) müssen zur Mitte schauen.
    group.rotation.y = b.z > 0 ? Math.PI : 0;
    return group;
  }

  /** Erstellt ein Kulissen-Gebäude außerhalb der Stadtgrenzen. */
  createSceneryBuilding(gb: GtaEnvBuilding, shadows: boolean): THREE.Group | null {
    const source = this.models.get(gb.model);
    if (!source) return null;
    const group = fitModelToBox(source, gb.width, gb.height, gb.depth, shadows);
    group.position.set(gb.x, 0.02, gb.z);
    group.rotation.y = gb.rotation ?? sceneryFacingRotation(gb.x, gb.z);
    return group;
  }

  /** Erstellt ein Umgebungs-Prop (GLB) mit natürlicher Skalierung; Null, wenn das Modell fehlt. */
  createEnvProp(
    key: string,
    shadows: boolean,
    overrides: { height?: number; width?: number; depth?: number } = {},
  ): THREE.Group | null {
    const file = GTA_ENV_PROP_MODEL_FILES[key];
    const source = file ? this.models.get(file) : undefined;
    if (!source) return null;
    const clone = source.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    clone.position.set(-center.x, -box.min.y, -center.z);

    const dims = { ...ENV_MODEL_DIMS[key], ...overrides };
    const inner = new THREE.Group();
    inner.add(clone);
    if (dims.width !== undefined && dims.depth !== undefined && dims.height !== undefined) {
      inner.scale.set(
        dims.width / Math.max(size.x, 1e-4),
        dims.height / Math.max(size.y, 1e-4),
        dims.depth / Math.max(size.z, 1e-4),
      );
    } else {
      const targetHeight = dims.height ?? size.y;
      inner.scale.setScalar(targetHeight / Math.max(size.y, 1e-4));
    }
    applyEnvLook(inner, shadows);

    const root = new THREE.Group();
    root.add(inner);
    return root;
  }

  /** Erstellt ein Auto für Prop-ID oder Spielerfahrzeug. BMR 336i, Volt E und MX 450 bekommen echte Straßen-Maße. */
  createCarFor(key: string, shadows: boolean, paintHex?: number): GtaCarModel | null {
    const file = GTA_CAR_MODEL_FILES[key];
    const source = file ? this.models.get(file) : undefined;
    if (!source) return null;
    const targetWidth =
      key === 'player'
        ? 1.82
        : key === 'player-tesla'
          ? 1.86
          : key === 'player-motocross'
            ? 0.92
            : 2.0;
    return createCarFromModel(source, shadows, targetWidth, paintHex);
  }
}
