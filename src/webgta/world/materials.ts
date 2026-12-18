import * as THREE from 'three';
import type { TextureLibrary } from '../gfx/ProceduralTextures';
import { DISTRICT_IDS, type DistrictId } from './cityPlan';

/**
 * Gemeinsame Materialien der Welt. Sie werden EINMAL erzeugt, von allen Chunks geteilt
 * und erst beim Entsorgen der Welt freigegeben (nicht beim Chunk-Entladen).
 */

export interface WorldMaterials {
  /** Grundfläche je Distrikt (Beton / Gras / Sand). */
  base: Record<DistrictId, THREE.MeshStandardMaterial>;
  road: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  sand: THREE.MeshStandardMaterial;
  concreteGround: THREE.MeshStandardMaterial;
  /** Unbemalte Quader (Bordsteine, Masten, Container, Bänke …) über Vertex-Farben. */
  concrete: THREE.MeshStandardMaterial;
  /** Fahrbahnmarkierungen über Vertex-Farben. */
  markings: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  outerLand: THREE.MeshStandardMaterial;
  fallbackBuilding: Record<DistrictId, THREE.MeshStandardMaterial>;
  fallbackUnitBox: THREE.BoxGeometry;
  signalBulb: THREE.SphereGeometry;
  signalLampMaterial: THREE.MeshBasicMaterial;
  dispose(): void;
}

function pbrMaterial(
  set: ReturnType<TextureLibrary['asphalt']>,
  options: { metalness?: number; roughness?: number; polygonOffset?: boolean } = {},
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: set.roughnessMap,
    roughness: options.roughness ?? 1,
    metalness: options.metalness ?? 0,
    vertexColors: true,
    envMapIntensity: 0.6,
  });
  if (options.polygonOffset) {
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -1;
  }
  return material;
}

export function createWorldMaterials(textures: TextureLibrary): WorldMaterials {
  const owned: THREE.Material[] = [];
  const track = <T extends THREE.Material>(material: T): T => {
    owned.push(material);
    return material;
  };

  const asphaltSet = textures.asphalt(1);
  const sidewalkSet = textures.sidewalk(1);
  const grassSet = textures.grass(1);

  const road = track(pbrMaterial(asphaltSet, { metalness: 0.05, polygonOffset: true }));
  const sidewalk = track(pbrMaterial(sidewalkSet, { metalness: 0.0, roughness: 0.95 }));
  const grass = track(pbrMaterial(grassSet, { metalness: 0.0, roughness: 1 }));
  const concreteGround = track(
    new THREE.MeshStandardMaterial({
      color: 0x9a9a96,
      roughness: 0.9,
      metalness: 0.02,
      vertexColors: true,
      envMapIntensity: 0.4,
    }),
  );
  const sand = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8c48c,
      roughness: 0.96,
      metalness: 0,
      vertexColors: true,
      envMapIntensity: 0.35,
    }),
  );

  // Grundfläche je Distrikt; die Farbtönung kommt über Vertex-Farben im Chunk-Builder.
  const base: Record<DistrictId, THREE.MeshStandardMaterial> = {
    downtown: concreteGround,
    residential: grass,
    industrial: concreteGround,
    beach: sand,
  };

  const concrete = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.03,
      vertexColors: true,
      envMapIntensity: 0.45,
    }),
  );
  const markings = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0,
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      envMapIntensity: 0.3,
    }),
  );
  const water = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c6f8a,
      roughness: 0.12,
      metalness: 0.25,
      envMapIntensity: 1.3,
    }),
  );
  const outerLand = track(
    new THREE.MeshStandardMaterial({
      color: 0x3c4d34,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.3,
    }),
  );

  const fallbackBuilding = {} as Record<DistrictId, THREE.MeshStandardMaterial>;
  for (const id of DISTRICT_IDS) {
    fallbackBuilding[id] = track(
      new THREE.MeshStandardMaterial({
        color: id === 'downtown' ? 0x33475f : id === 'residential' ? 0xc9a07a : id === 'industrial' ? 0x8a8078 : 0xe8dcc0,
        roughness: 0.85,
        metalness: id === 'downtown' ? 0.25 : 0.05,
        envMapIntensity: 0.5,
      }),
    );
  }

  const fallbackUnitBox = new THREE.BoxGeometry(1, 1, 1);
  fallbackUnitBox.translate(0, 0.5, 0);

  const signalBulb = new THREE.SphereGeometry(0.15, 8, 6);
  const signalLampMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    }),
  );

  return {
    base,
    road,
    sidewalk,
    grass,
    sand,
    concreteGround,
    concrete,
    markings,
    water,
    outerLand,
    fallbackBuilding,
    fallbackUnitBox,
    signalBulb,
    signalLampMaterial,
    dispose(): void {
      for (const material of owned) material.dispose();
      fallbackUnitBox.dispose();
      signalBulb.dispose();
      owned.length = 0;
    },
  };
}
