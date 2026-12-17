import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

/**
 * CC0-Modelle für GTA FM:
 * - Stadt: Kenney City Kits (Commercial, Industrial, Suburban), CC0
 * - Autos: Zuujis Cars (realistische Rennwagen, CC0) mit Lack-, Glas-, Chrom-
 *   und Lampen-Materialien sowie eigenen Rad-Knoten.
 * Die Dateien liegen unter `public/assets/gta/…` und werden asynchron geladen.
 * Fehlt ein Modell oder schlägt der Download fehl, bleibt der prozedurale Fallback aktiv.
 */

export const GTA_MODEL_BASE = '/assets/gta';

/** Ordnet jede Stadt-Building-ID einem GLB-Modell zu. */
export const GTA_BUILDING_MODEL_FILES: Record<string, string> = {
  'fm-garage': 'city/building-n.glb',
  'south-west-tower': 'city/building-skyscraper-b.glb',
  'liberty-diner': 'city/building-k.glb',
  'south-east-tower': 'city/building-skyscraper-d.glb',
  'contact-hq': 'city/building-j.glb',
  'north-west-block': 'city/building-h.glb',
  'radio-tower-base': 'city/building-l.glb',
  'north-east-block': 'city/building-skyscraper-a.glb',
  // West- und Ostviertel (Innenreihe)
  'west-inner-apartments': 'city/building-a.glb',
  'west-inner-offices': 'city/building-c.glb',
  'west-inner-hotel': 'city/building-e.glb',
  'west-inner-mall': 'city/building-g.glb',
  'east-inner-apartments': 'city/building-i.glb',
  'east-inner-offices': 'city/building-m.glb',
  'east-inner-hotel': 'city/building-skyscraper-c.glb',
  'east-inner-mall': 'city/building-skyscraper-e.glb',
  // Außenviertel
  'west-outer-tower': 'city-industrial/building-a.glb',
  'west-outer-block': 'city-industrial/building-l.glb',
  'west-outer-factory': 'city-industrial/building-e.glb',
  'west-outer-houses': 'city-suburban/building-type-a.glb',
  'east-outer-tower': 'city-industrial/building-m.glb',
  'east-outer-block': 'city-suburban/building-type-e.glb',
  'east-outer-factory': 'city-industrial/building-f.glb',
  'east-outer-houses': 'city-suburban/building-type-g.glb',
  // Nordviertel
  'north-mid-west': 'city-suburban/building-type-k.glb',
  'north-mid-west-2': 'city-suburban/building-type-m.glb',
  'north-mid-east': 'city-suburban/building-type-o.glb',
  'north-mid-east-2': 'city/building-k.glb',
};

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

/** Setzt Schatten und ein nächtliches Material-Look für geladene Gebäude-Modelle. */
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
        standard.envMapIntensity = 0.85;
      }
      if (typeof standard.roughness === 'number') {
        standard.roughness = Math.max(standard.roughness, 0.55);
      }
      if (standard.map) {
        standard.map.anisotropy = Math.max(standard.map.anisotropy, 4);
      }
    }
  });
}

/**
 * Autos: Lack glänzt, Glas/Chrom spiegeln die Neon-Umgebung, Scheinwerfer,
 * Blinker und Rücklichter werden emissiv (leuchten nachts). Optional wird der
 * Lack eingefärbt (eigene Material-Kopie, damit andere Autos unberührt bleiben).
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
        material.emissiveIntensity = 2.6;
        material.toneMapped = false;
      } else if (name.includes('taillight')) {
        material.emissive.setHex(0xff2233);
        material.emissiveIntensity = 1.8;
        material.toneMapped = false;
        tailMat = material;
      } else if (name.includes('signal')) {
        material.emissive.setHex(0xffa726);
        material.emissiveIntensity = 0.7;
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

export class GtaModelLibrary {
  private loader = new GLTFLoader();
  private models = new Map<string, THREE.Object3D>();
  private loading: Promise<void> | null = null;

  /** Lädt alle Gebäude- und Auto-Modelle parallel; einzelne Fehler werden übersprungen. */
  loadAll(): Promise<void> {
    if (this.loading) return this.loading;
    const files = new Set([
      ...Object.values(GTA_BUILDING_MODEL_FILES),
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

  hasModel(key: string, kind: 'building' | 'car'): boolean {
    const file = kind === 'building' ? GTA_BUILDING_MODEL_FILES[key] : GTA_CAR_MODEL_FILES[key];
    return Boolean(file && this.models.has(file));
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
