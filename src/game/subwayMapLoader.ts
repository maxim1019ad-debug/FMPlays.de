import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFSpecGlossCompatPlugin } from './assetRegistry';

export interface CategorizedSubwayMapItem {
  name: string;
  mesh: THREE.Object3D;
  box: THREE.Box3;
  position: THREE.Vector3;
}

export interface CategorizedSubwayMap {
  sceneGroup: THREE.Group;
  tracksAndGround: THREE.Object3D[];
  trains: CategorizedSubwayMapItem[];
  obstacles: CategorizedSubwayMapItem[];
}

const TRAIN_NODE_NAMES = new Set(['object_18', 'object_32', 'object_6', 'object_13']);
const OBSTACLE_NODE_NAMES = new Set(['object_10', 'object_12', 'object_14', 'object_2', 'object_3', 'object_4']);

export async function loadAndCategorizeSubwayMap(
  url: string = '/subway_surfers_maps.glb',
  maxAnisotropy: number = 16,
): Promise<CategorizedSubwayMap> {
  const loader = new GLTFLoader();
  loader.register((parser) => new GLTFSpecGlossCompatPlugin(parser));

  const gltf = await loader.loadAsync(url);
  const sceneGroup = gltf.scene;

  const tracksAndGround: THREE.Object3D[] = [];
  const trains: CategorizedSubwayMapItem[] = [];
  const obstacles: CategorizedSubwayMapItem[] = [];

  sceneGroup.updateMatrixWorld(true);

  sceneGroup.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;

    obj.frustumCulled = false;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.envMapIntensity = 0.9;
        mat.roughness = Math.min(0.86, Math.max(0.32, mat.roughness));
        mat.metalness = Math.min(0.22, mat.metalness);
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = maxAnisotropy;
          mat.map.needsUpdate = true;
          // Preserve full texture saturation and brightness without darkening
          mat.color.setHex(0xffffff);
        }
        mat.needsUpdate = true;
      }
    }

    const nodeName = obj.name.toLowerCase();
    const geomName = (obj.geometry?.name ?? '').toLowerCase();
    const box = new THREE.Box3().setFromObject(obj);
    const position = new THREE.Vector3();
    obj.getWorldPosition(position);

    const sizeY = box.max.y - box.min.y;
    const sizeZ = box.max.z - box.min.z;

    if (
      TRAIN_NODE_NAMES.has(nodeName) ||
      TRAIN_NODE_NAMES.has(geomName) ||
      nodeName.includes('train') ||
      nodeName.includes('wagon') ||
      nodeName.includes('loco') ||
      (sizeY > 2.0 && sizeZ > 4.0 && box.max.x - box.min.x < 6.0)
    ) {
      trains.push({ name: obj.name, mesh: obj, box, position });
    } else if (
      OBSTACLE_NODE_NAMES.has(nodeName) ||
      OBSTACLE_NODE_NAMES.has(geomName) ||
      nodeName.includes('barrier') ||
      nodeName.includes('obstacle') ||
      nodeName.includes('ramp') ||
      nodeName.includes('sign') ||
      nodeName.includes('prop')
    ) {
      obstacles.push({ name: obj.name, mesh: obj, box, position });
    } else {
      tracksAndGround.push(obj);
    }
  });

  return {
    sceneGroup,
    tracksAndGround,
    trains,
    obstacles,
  };
}
