import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPalmTemplates } from './palm';
import { applyTemplateLods } from './assetLods';
import { realBuildingModelFiles } from './buildingModels';

/**
 * Lädt die CC0-GLB-Assets (Kenney) aus /assets/webgta/ und normalisiert sie zu Vorlagen:
 * Ursprung = Bodenmitte, Höhe = 1, X/Z zentriert. Fehlt eine Datei oder lädt sie nicht,
 * bleibt die Vorlage einfach leer – der Chunk-Builder nutzt dann seinen prozeduralen Fallback.
 */

export interface TemplatePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
}

export interface ModelTemplate {
  key: string;
  category: 'building' | 'nature' | 'prop';
  parts: TemplatePart[];
  /** Breite/Tiefe im Verhältnis zur Höhe (normiert auf Höhe 1). */
  aspectX: number;
  aspectZ: number;
  triangles: number;
  /** Durchschnittsfarbe der Diffuse-Textur (für die leichte Fern-LOD der echten Gebäude). */
  avgColor?: number;
}

export const MODEL_BASE = '/assets/webgta';

/** Vorhandene Kenney-Colormaps (gleiche CC0-Kits, schon im Repo) als Ersatz für fehlende Texturen. */
const COLORMAP_FALLBACKS: Readonly<Record<string, string>> = {
  'city/commercial/': '/assets/gta/city/Textures/colormap.png',
  'city/suburban/': '/assets/gta/city-suburban/Textures/colormap.png',
  'city/industrial/': '/assets/gta/city-industrial/Textures/colormap.png',
  'city/roads/': '/assets/gta/roads/Textures/colormap.png',
};

const BASE_MODEL_FILES: Record<string, { path: string; category: ModelTemplate['category']; real?: boolean }> = {
  // Commercial (Downtown)
  'skyscraper-a': { path: 'city/commercial/building-skyscraper-a.glb', category: 'building' },
  'skyscraper-b': { path: 'city/commercial/building-skyscraper-b.glb', category: 'building' },
  'skyscraper-c': { path: 'city/commercial/building-skyscraper-c.glb', category: 'building' },
  'commercial-a': { path: 'city/commercial/building-a.glb', category: 'building' },
  'commercial-b': { path: 'city/commercial/building-b.glb', category: 'building' },
  'commercial-c': { path: 'city/commercial/building-c.glb', category: 'building' },
  'commercial-d': { path: 'city/commercial/building-d.glb', category: 'building' },
  'commercial-e': { path: 'city/commercial/building-e.glb', category: 'building' },
  'commercial-f': { path: 'city/commercial/building-f.glb', category: 'building' },
  'commercial-g': { path: 'city/commercial/building-g.glb', category: 'building' },
  'commercial-h': { path: 'city/commercial/building-h.glb', category: 'building' },
  // Suburban (Wohnviertel / Strand)
  'house-a': { path: 'city/suburban/building-type-a.glb', category: 'building' },
  'house-b': { path: 'city/suburban/building-type-b.glb', category: 'building' },
  'house-c': { path: 'city/suburban/building-type-c.glb', category: 'building' },
  'house-d': { path: 'city/suburban/building-type-d.glb', category: 'building' },
  'house-e': { path: 'city/suburban/building-type-e.glb', category: 'building' },
  'house-f': { path: 'city/suburban/building-type-f.glb', category: 'building' },
  'house-g': { path: 'city/suburban/building-type-g.glb', category: 'building' },
  'house-h': { path: 'city/suburban/building-type-h.glb', category: 'building' },
  'house-i': { path: 'city/suburban/building-type-i.glb', category: 'building' },
  'house-j': { path: 'city/suburban/building-type-j.glb', category: 'building' },
  // Industrial / Hafen
  'industrial-a': { path: 'city/industrial/building-a.glb', category: 'building' },
  'industrial-b': { path: 'city/industrial/building-b.glb', category: 'building' },
  'industrial-c': { path: 'city/industrial/building-c.glb', category: 'building' },
  'industrial-d': { path: 'city/industrial/building-d.glb', category: 'building' },
  'industrial-e': { path: 'city/industrial/building-e.glb', category: 'building' },
  'industrial-f': { path: 'city/industrial/building-f.glb', category: 'building' },
  chimney: { path: 'city/industrial/chimney-large.glb', category: 'building' },
  tank: { path: 'city/industrial/detail-tank-large.glb', category: 'building' },
  container: { path: 'city/industrial/shipping-container-a.glb', category: 'building' },
  'water-tower': { path: 'city/industrial/water-tower.glb', category: 'building' },
  // Nature
  tree_palm: { path: 'nature/tree_palm.glb', category: 'nature' },
  tree_palmTall: { path: 'nature/tree_palmTall.glb', category: 'nature' },
  tree_default: { path: 'nature/tree_default.glb', category: 'nature' },
  tree_oak: { path: 'nature/tree_oak.glb', category: 'nature' },
  tree_detailed: { path: 'nature/tree_detailed.glb', category: 'nature' },
  tree_pineA: { path: 'nature/tree_pineDefaultA.glb', category: 'nature' },
  tree_pineB: { path: 'nature/tree_pineDefaultB.glb', category: 'nature' },
  tree_pineTall: { path: 'nature/tree_pineTallA.glb', category: 'nature' },
  tree_small: { path: 'nature/tree_small.glb', category: 'nature' },
  tree_cone: { path: 'nature/tree_cone.glb', category: 'nature' },
  bush: { path: 'nature/plant_bush.glb', category: 'nature' },
  rock: { path: 'nature/rock_largeA.glb', category: 'nature' },
  grass: { path: 'nature/grass.glb', category: 'nature' },
  // Straßenmöbel / Props
  lamp: { path: 'city/roads/light-curved.glb', category: 'prop' },
  dumpster: { path: 'city/roads/dumpster.glb', category: 'prop' },
  'traffic-light': { path: 'city/roads/traffic-light.glb', category: 'prop' },
  cone: { path: 'city/roads/construction-cone.glb', category: 'prop' },
  'sign-stop': { path: 'city/roads/road-sign-stop.glb', category: 'prop' },
  // Echte Modelle (Poly Haven, CC0) unter real/models/
  'real-lamp': { path: 'real/models/street_lamp_01/street_lamp_01_1k.gltf', category: 'prop' },
  'real-bench': { path: 'real/models/painted_wooden_bench/painted_wooden_bench_1k.gltf', category: 'prop' },
  'real-trashcan': { path: 'real/models/metal_trash_can/metal_trash_can_1k.gltf', category: 'prop' },
  'real-hydrant': { path: 'real/models/fire_hydrant/fire_hydrant_1k.gltf', category: 'prop' },
  'real-planter': { path: 'real/models/planter_box_01/planter_box_01_1k.gltf', category: 'prop' },
  'real-tree': { path: 'real/models/quiver_tree_02/quiver_tree_02_1k.gltf', category: 'nature' },
  'real-bush-a': { path: 'real/models/shrub_02/shrub_02_1k.gltf', category: 'nature' },
  'real-bush-b': { path: 'real/models/shrub_03/shrub_03_1k.gltf', category: 'nature' },
  'real-bush-c': { path: 'real/models/shrub_04/shrub_04_1k.gltf', category: 'nature' },
  'real-bush-d': { path: 'real/models/fern_02/fern_02_1k.gltf', category: 'nature' },
  'real-rock': { path: 'real/models/rock_07/rock_07_1k.gltf', category: 'nature' },
  'real-boulder': { path: 'real/models/boulder_01/boulder_01_1k.gltf', category: 'nature' },
  // Runde 2: echte Modelle (Poly Haven, CC0) unter real2/models/, dazu prozedurale Palmen
  'real2-grass': { path: 'real2/models/grass_medium_01/grass_medium_01_1k.gltf', category: 'nature' },
  'real2-flower': { path: 'real2/models/flower_gazania/flower_gazania_1k.gltf', category: 'nature' },
  'real2-barrier': { path: 'real2/models/concrete_road_barrier/concrete_road_barrier_1k.gltf', category: 'prop' },
  'real2-trashbag': { path: 'real2/models/trashbag/trashbag_1k.gltf', category: 'prop' },
  // Runde 3: echte Grab3D-Palme (CC0) unter real3/, ersetzt die prozeduralen Palmen.
  'real-palm': { path: 'real3/models/palm_tree.glb', category: 'nature' },
};

/** Echte Gebäude-Modelle (Mint, CC0) unter buildings/ – Schlüssel `bld-<typ>`. */
export const MODEL_FILES: Readonly<Record<string, { path: string; category: ModelTemplate['category']; real?: boolean }>> = {
  ...BASE_MODEL_FILES,
  ...realBuildingModelFiles(),
};

/** Mittlere Farbe einer Textur (8×8-Canvas) – im Browser, sonst null (Node-Tests). */
function sampleAverageColor(map: THREE.Texture | null | undefined): number | null {
  const image = map?.image as (HTMLImageElement | ImageBitmap | undefined);
  if (!image || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image as CanvasImageSource, 0, 0, 8, 8);
    const data = ctx.getImageData(0, 0, 8, 8).data;
    let r = 0;
    let g = 0;
    let b = 0;
    const n = Math.max(1, data.length / 4);
    for (let i = 0; i < data.length; i += 4) {
      r += data[i]!;
      g += data[i + 1]!;
      b += data[i + 2]!;
    }
    return new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace).getHex();
  } catch {
    return null;
  }
}

/** Mathematisch identische, aber robuste Normalisierung eines GLB zu einer Vorlage. */
function buildTemplate(key: string, category: ModelTemplate['category'], gltf: { scene: THREE.Object3D }, markedReal = false): ModelTemplate | null {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  let triangles = 0;

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    if (!geometry.getAttribute('uv')) {
      const count = geometry.getAttribute('position').count;
      geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Nicht benötigte Attribute entfernen, damit mergeGeometries zuverlässig klappt.
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') geometry.deleteAttribute(name);
    }
    const material = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
    const list = byMaterial.get(material) ?? [];
    list.push(geometry);
    byMaterial.set(material, list);
    const indexCount = geometry.getIndex() ? geometry.getIndex()!.count : geometry.getAttribute('position').count;
    triangles += Math.floor(indexCount / 3);
  });

  if (byMaterial.size === 0) return null;

  // Erst alle Teile zu einer Geometrie je Material zusammenfassen, dann Gesamt-Bounding-Box bestimmen.
  const merged: { material: THREE.Material; geometry: THREE.BufferGeometry }[] = [];
  for (const [material, geometries] of byMaterial) {
    const single = geometries.length === 1 ? geometries[0]! : mergeGeometries(geometries, false);
    if (!single) {
      for (const g of geometries) g.dispose();
      continue;
    }
    if (geometries.length > 1) for (const g of geometries) g.dispose();
    single.computeBoundingBox();
    merged.push({ material, geometry: single });
  }
  if (merged.length === 0) return null;

  const box = new THREE.Box3();
  for (const part of merged) box.union(part.geometry.boundingBox!);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const height = Math.max(size.y, 1e-4);

  const normalize = new THREE.Matrix4()
    .makeScale(1 / height, 1 / height, 1 / height)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));

  const parts: TemplatePart[] = [];
  for (const part of merged) {
    part.geometry.applyMatrix4(normalize);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
    const material = part.material as THREE.MeshStandardMaterial;
    const adjust = material.clone();
    const isReal = markedReal || key.startsWith('real-') || key.startsWith('real2-') || key.startsWith('real3-') || key.startsWith('palm-');
    if (adjust.map) {
      adjust.map.colorSpace = THREE.SRGBColorSpace;
      adjust.map.anisotropy = Math.max(adjust.map.anisotropy, 4);
    }
    for (const tex of [adjust.normalMap, adjust.roughnessMap, adjust.emissiveMap]) {
      if (tex) tex.anisotropy = Math.max(tex.anisotropy, 4);
    }
    adjust.envMapIntensity = isReal ? 1.0 : 0.7;
    if (isReal) {
      // Poly Haven bringt echte PBR-Materialien mit – Werte weitgehend erhalten.
      if (category === 'nature') adjust.side = THREE.DoubleSide;
      if (adjust.transparent) {
        adjust.depthWrite = false;
      }
      if (adjust.alphaTest > 0) adjust.alphaTest = Math.max(0.35, adjust.alphaTest);
    } else {
      if (typeof adjust.roughness === 'number' && category !== 'building') {
        adjust.roughness = Math.max(adjust.roughness, 0.55);
      }
      if (category === 'nature') {
        // Kenney-Natur ist sehr knallig → etwas gedecktere Farben für die Stadt.
        adjust.color.multiply(new THREE.Color(0.82, 0.88, 0.76));
      }
    }
    adjust.needsUpdate = true;
    parts.push({ geometry: part.geometry, material: adjust });
  }

  let avgColor: number | undefined;
  if (markedReal && category === 'building') {
    const firstMaterial = parts[0]?.material as THREE.MeshStandardMaterial | undefined;
    avgColor = sampleAverageColor(firstMaterial?.map) ?? undefined;
  }

  return {
    key,
    category,
    parts,
    aspectX: Math.max(0.02, size.x / height),
    aspectZ: Math.max(0.02, size.z / height),
    triangles,
    avgColor,
  };
}

export class AssetLibrary {
  readonly templates = new Map<string, ModelTemplate>();
  /** Schlüssel, deren GLB nicht geladen werden konnte (Fallback aktiv). */
  readonly failed: string[] = [];
  loading = false;
  loadedCount = 0;
  totalCount = Object.keys(MODEL_FILES).length;

  get(key: string): ModelTemplate | undefined {
    return this.templates.get(key);
  }

  /**
   * Lädt alle Modelle mit begrenzter Parallelität. Wirft nie – fehlgeschlagene Modelle landen in `failed`.
   * Die Kenney-GLBs verweisen auf eine relative `Textures/colormap.png`, die im webgta-Ordner fehlt.
   * Sie liegt aber (gleiches CC0-Kit) unter /assets/gta/… – der URL-Modifier biegt den Pfad dorthin um.
   */
  async loadAll(base = MODEL_BASE, concurrency = 8): Promise<void> {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      if (!url.endsWith('Textures/colormap.png')) return url;
      for (const [kit, fallbackUrl] of Object.entries(COLORMAP_FALLBACKS)) {
        if (url.includes(`/${kit}`)) return fallbackUrl;
      }
      return url;
    });
    const loader = new GLTFLoader(manager);
    const entries = Object.entries(MODEL_FILES);
    this.loading = true;
    let cursor = 0;

    const worker = async (): Promise<void> => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        if (index >= entries.length) return;
        const [key, info] = entries[index]!;
        try {
          const gltf = await loader.loadAsync(`${base}/${info.path}`);
          const template = buildTemplate(key, info.category, gltf, info.real === true);
          if (template) this.templates.set(key, template);
          else this.failed.push(key);
        } catch (error) {
          this.failed.push(key);
          console.warn(`[WebGTA] Modell "${key}" fehlt oder lädt nicht – prozeduraler Fallback aktiv.`, error);
        }
        this.loadedCount += 1;
      }
    };

    const workers = Array.from({ length: Math.max(1, Math.min(concurrency, entries.length)) }, () => worker());
    await Promise.all(workers);
    // Prozedurale Palmen (CC0, zur Laufzeit gebaut) nur als Fallback, falls das echte Palmen-GLB fehlt.
    try {
      for (const palm of createPalmTemplates()) {
        if (!this.templates.has(palm.key)) this.templates.set(palm.key, palm);
      }
    } catch (error) {
      console.warn('[WebGTA] Prozedurale Palmen konnten nicht erzeugt werden – Kenney-Fallback aktiv.', error);
    }
    // Schwere Modelle durch leichte Varianten ersetzen und Fern-LODs ergänzen.
    try {
      applyTemplateLods(this.templates);
    } catch (error) {
      console.warn('[WebGTA] Asset-LODs konnten nicht erzeugt werden:', error);
    }
    this.loading = false;
  }

  dispose(): void {
    for (const template of this.templates.values()) {
      for (const part of template.parts) {
        part.geometry.dispose();
        const materials = Array.isArray(part.material) ? part.material : [part.material];
        for (const material of materials) {
          const std = material as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          std.metalnessMap?.dispose();
          std.emissiveMap?.dispose();
          std.aoMap?.dispose();
          material.dispose();
        }
      }
    }
    this.templates.clear();
  }
}
