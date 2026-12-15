import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFSpecGlossCompatPlugin } from './assetRegistry';
import { RAMP_DEPTH, TRAIN_DEPTH, TRAIN_TOP_Y } from './runnerRules';

export interface CopenhagenKit {
  root: THREE.Group;
  prefabs: Map<string, THREE.Object3D>;
  trains: {
    standard: THREE.Group | null;
    subway: THREE.Group | null;
    cargo: THREE.Group | null;
  };
  ramp: THREE.Group | null;
  blockers: {
    jump: THREE.Group | null;
    roll: THREE.Group | null;
    standard: THREE.Group | null;
  };
  trainDepth: number;
}

const UNITY_TO_METERS = 0.1;
const SIDE_OUTWARD_SHIFT = 1.75; // Shifts Unity +-2.9m trackside to +-4.65m outside our 2.8m lanes
const CORRIDOR_HALF_CLEARANCE = 4.62;

let cachedPromise: Promise<CopenhagenKit | null> | null = null;

function cleanUnityPrefabSubtree(root: THREE.Object3D, maxAnisotropy: number): void {
  const highSiblings = new Set<string>();
  root.traverse((obj) => {
    if (obj.name && /_high\b/i.test(obj.name)) {
      highSiblings.add(obj.name.replace(/_high\b/i, ''));
    }
  });

  root.traverse((obj) => {
    if (obj.name && /_low\b/i.test(obj.name)) {
      const base = obj.name.replace(/_low\b/i, '');
      if (highSiblings.has(base)) {
        obj.visible = false;
      }
    }
    if (obj.name && /shadow|skybox|collider/i.test(obj.name)) {
      obj.visible = false;
    }

    if (obj instanceof THREE.Mesh) {
      obj.frustumCulled = false;
      obj.receiveShadow = true;
      obj.castShadow = false;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          if (/shadow|skybox/i.test(m.name)) {
            obj.visible = false;
            continue;
          }
          m.envMapIntensity = 0.9;
          m.roughness = Math.min(0.84, Math.max(0.28, m.roughness));
          m.metalness = Math.min(0.22, m.metalness);
          if (m.map) {
            m.map.colorSpace = THREE.SRGBColorSpace;
            m.map.anisotropy = maxAnisotropy;
            m.map.needsUpdate = true;
          }
          if (m.emissiveMap) {
            m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
            m.emissiveMap.anisotropy = maxAnisotropy;
            m.emissiveMap.needsUpdate = true;
          }
          m.needsUpdate = true;
        }
      }
    }
  });
}

function fitPrefabCentered(
  source: THREE.Object3D,
  opts: {
    targetHeight?: number;
    targetWidth?: number;
    targetDepth?: number;
    rotateY?: number;
  },
): { group: THREE.Group; size: THREE.Vector3 } {
  const clone = source.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, opts.rotateY ?? Math.PI, 0);
  clone.scale.setScalar(1);

  const wrapper = new THREE.Group();
  wrapper.add(clone);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3();
  clone.traverse((o) => {
    if (o instanceof THREE.Mesh && o.visible) {
      box.expandByObject(o);
    }
  });

  const rawSize = new THREE.Vector3();
  box.getSize(rawSize);

  let scale = UNITY_TO_METERS;
  if (opts.targetHeight && rawSize.y > 0.001) {
    scale = opts.targetHeight / rawSize.y;
  } else if (opts.targetWidth && rawSize.x > 0.001) {
    scale = opts.targetWidth / rawSize.x;
  } else if (opts.targetDepth && rawSize.z > 0.001) {
    scale = opts.targetDepth / rawSize.z;
  }

  wrapper.scale.setScalar(scale);
  wrapper.updateMatrixWorld(true);

  const fitted = new THREE.Box3();
  wrapper.traverse((o) => {
    if (o instanceof THREE.Mesh && o.visible) {
      fitted.expandByObject(o);
    }
  });

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  fitted.getCenter(center);
  fitted.getSize(size);

  clone.position.x -= center.x / scale;
  clone.position.z -= center.z / scale;
  clone.position.y -= fitted.min.y / scale;
  wrapper.updateMatrixWorld(true);

  return { group: wrapper, size };
}

/**
 * Removes triangles inside the central 3-lane track corridor so NO building,
 * platform, or arch ever blocks the camera, player, or tracks.
 */
export function stripCorridorBlockers(
  alignedRoot: THREE.Object3D,
  halfClearanceX = CORRIDOR_HALF_CLEARANCE,
  maxClearY = 8.4,
  minClearY = -0.8,
): void {
  alignedRoot.updateMatrixWorld(true);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  alignedRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    obj.frustumCulled = false;
    const geom = obj.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) return;

    const matWorld = obj.matrixWorld;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    if (triCount === 0) return;

    const keptIndices: number[] = [];
    let removedAny = false;

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(matWorld);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(matWorld);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(matWorld);

      const cx = (vA.x + vB.x + vC.x) / 3;
      const minY = Math.min(vA.y, vB.y, vC.y);
      const maxY = Math.max(vA.y, vB.y, vC.y);

      if (Math.abs(cx) < halfClearanceX && maxY > minClearY && minY < maxClearY) {
        removedAny = true;
        continue;
      }
      keptIndices.push(i0, i1, i2);
    }

    if (removedAny) {
      const clonedGeom = geom.clone();
      clonedGeom.setIndex(keptIndices);
      obj.geometry = clonedGeom;
    }
  });
}

/**
 * Places a Unity Copenhagen prefab onto our track coordinate system:
 * - Unity +Z becomes -Z (forward down the track) via rotation.y = Math.PI
 * - Left/right side pieces shift outward so inner edge clears X = +-4.65m
 * - Wide cross-track pieces widen X by 1.48x and strip any central blockers < 8.4m
 */
export function placeCopenhagenPrefab(
  kit: CopenhagenKit,
  prefabName: string,
  zStart: number,
  options: {
    side?: 'left' | 'right' | 'center';
    scaleX?: number;
    scaleY?: number;
    scaleZ?: number;
    offsetX?: number;
    offsetY?: number;
    stripCorridor?: boolean;
    maxClearY?: number;
    tintHex?: number;
    emissiveHex?: number;
    emissiveIntensity?: number;
  } = {},
): THREE.Group | null {
  const src = kit.prefabs.get(prefabName);
  if (!src) return null;

  const holder = new THREE.Group();
  const clone = src.clone(true);
  clone.rotation.set(0, Math.PI, 0);

  const sx = UNITY_TO_METERS * (options.scaleX ?? 1);
  const sy = UNITY_TO_METERS * (options.scaleY ?? 1);
  const sz = UNITY_TO_METERS * (options.scaleZ ?? 1);
  clone.scale.set(sx, sy, sz);

  let xPos = options.offsetX ?? 0;
  if (options.side === 'left') {
    xPos -= SIDE_OUTWARD_SHIFT;
  } else if (options.side === 'right') {
    xPos += SIDE_OUTWARD_SHIFT;
  }

  clone.position.set(xPos, options.offsetY ?? 0, zStart);
  holder.add(clone);

  if (options.tintHex !== undefined || options.emissiveHex !== undefined) {
    clone.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const nextMats = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const clonedMat = m.clone();
        if (options.tintHex !== undefined) {
          clonedMat.color.multiply(new THREE.Color(options.tintHex));
        }
        if (options.emissiveHex !== undefined && /glow|glass|lights/i.test(clonedMat.name)) {
          clonedMat.emissive.setHex(options.emissiveHex);
          clonedMat.emissiveIntensity = options.emissiveIntensity ?? 1.4;
        }
        return clonedMat;
      });
      o.material = Array.isArray(o.material) ? nextMats : nextMats[0];
    });
  }

  if (options.stripCorridor !== false) {
    stripCorridorBlockers(holder, CORRIDOR_HALF_CLEARANCE, options.maxClearY ?? 8.4, -0.8);
  }

  return holder;
}

export async function loadCopenhagenKit(maxAnisotropy = 4): Promise<CopenhagenKit | null> {
  if (cachedPromise) {
    return cachedPromise;
  }

  cachedPromise = (async () => {
    try {
      const loader = new GLTFLoader();
      loader.register((parser) => new GLTFSpecGlossCompatPlugin(parser));
      const gltf: GLTF = await loader.loadAsync('/models/copenhagen_kit.glb');
      const root = gltf.scene;
      cleanUnityPrefabSubtree(root, maxAnisotropy);

      const prefabs = new Map<string, THREE.Object3D>();
      for (const child of root.children) {
        if (child.name) {
          prefabs.set(child.name, child);
        }
      }

      const fitTrain = (name: string): THREE.Group | null => {
        const src = prefabs.get(name);
        if (!src) return null;
        const { group } = fitPrefabCentered(src, {
          targetHeight: TRAIN_TOP_Y,
          rotateY: Math.PI,
        });
        // Calibrate width slightly so side-clearance matches LANE_WIDTH = 2.8m
        const b = new THREE.Box3().setFromObject(group);
        const sz = new THREE.Vector3();
        b.getSize(sz);
        if (sz.x > 0.1) {
          const widthFix = Math.min(1.0, 2.25 / sz.x);
          group.scale.x *= widthFix;
        }
        if (sz.z > 0.1) {
          group.scale.z *= TRAIN_DEPTH / sz.z;
        }
        return group;
      };

      const fitRamp = (name: string): THREE.Group | null => {
        const src = prefabs.get(name);
        if (!src) return null;
        const { group } = fitPrefabCentered(src, {
          targetHeight: TRAIN_TOP_Y,
          rotateY: 0,
        });
        const b = new THREE.Box3().setFromObject(group);
        const sz = new THREE.Vector3();
        b.getSize(sz);
        if (sz.x > 0.1) group.scale.x *= 2.08 / sz.x;
        if (sz.z > 0.1) group.scale.z *= RAMP_DEPTH / sz.z;
        return group;
      };

      const fitBlocker = (name: string, targetH: number): THREE.Group | null => {
        const src = prefabs.get(name);
        if (!src) return null;
        const { group } = fitPrefabCentered(src, {
          targetHeight: targetH,
          rotateY: Math.PI,
        });
        const b = new THREE.Box3().setFromObject(group);
        const sz = new THREE.Vector3();
        b.getSize(sz);
        if (sz.x > 0.1) group.scale.x *= 2.15 / sz.x;
        return group;
      };

      const trains = {
        standard: fitTrain('Copenhagen_Train_Static_1_Standard'),
        subway: fitTrain('Copenhagen_Train_Static_1_Subway'),
        cargo: fitTrain('Copenhagen_Train_Static_1_Cargo'),
      };

      const ramp = fitRamp('Copenhagen_Train_Ramp');
      const blockers = {
        jump: fitBlocker('Copenhagen_blocker_jump', 1.08),
        roll: fitBlocker('Copenhagen_blocker_roll', 2.75),
        standard: fitBlocker('Copenhagen_blocker_standard', 1.12),
      };

      return {
        root,
        prefabs,
        trains,
        ramp,
        blockers,
        trainDepth: TRAIN_DEPTH,
      };
    } catch (err) {
      console.warn('[FMPlays CopenhagenKit] Konnte /models/copenhagen_kit.glb nicht laden:', err);
      return null;
    }
  })();

  return cachedPromise;
}
