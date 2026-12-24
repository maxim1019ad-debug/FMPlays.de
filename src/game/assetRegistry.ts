import * as THREE from 'three';
import { GLTFLoader, type GLTF, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

/**
 * Zentrale Asset-Konfiguration für FMPlays (V 1.3).
 * Alle hochgeladenen .glb-Dateien liegen unverändert im Projekt-Root und werden
 * direkt über Root-relative Pfade geladen.
 */
export interface CharacterSkinSlotConfig {
  url: string;
  nodeName: string;
}

export interface RunnerAssetConfig {
  mapUrl: string;
  tunnelUrl: string | null;
  charactersSheetUrl: string;
  guardSlot: CharacterSkinSlotConfig;
  trains: {
    standard: string | null;
  };
  obstacles: {
    lowBarrier: string | null;
    highBarrier: string | null;
  };
  coins: {
    fmCoin: string | null;
  };
  skins: Record<string, CharacterSkinSlotConfig | null>;
}

export const RUNNER_ASSET_CONFIG: RunnerAssetConfig = {
  mapUrl: '/subway_surfers_maps.glb',
  tunnelUrl: null,
  charactersSheetUrl: '/subway_surfers_characters.glb',
  guardSlot: {
    url: '/subway_surfers_characters.glb',
    nodeName: 'Object_5',
  },
  trains: {
    standard: '/subway_surfers_train.glb',
  },
  obstacles: {
    lowBarrier: '/free_road_barrier_low-poly_pbr.glb',
    highBarrier: null,
  },
  coins: {
    fmCoin: null,
  },
  skins: {
    'old-school': {
      url: '/subway_surfers_characters.glb',
      nodeName: 'Object_4',
    },
    'street-classic': {
      url: '/subway_surfers_characters.glb',
      nodeName: 'Object_2',
    },
    'freestyle-retro': {
      url: '/subway_surfers_characters.glb',
      nodeName: 'Object_3',
    },
    'metro-guard': {
      url: '/subway_surfers_characters.glb',
      nodeName: 'Object_5',
    },
  },
};

export interface LoadedAnimatedModel {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
  size: THREE.Vector3;
}

export interface CharacterRigBones {
  hips: THREE.Bone;
  spine: THREE.Bone;
  head: THREE.Bone;
  leftArm: THREE.Bone;
  leftForearm: THREE.Bone;
  rightArm: THREE.Bone;
  rightForearm: THREE.Bone;
  leftThigh: THREE.Bone;
  leftShin: THREE.Bone;
  rightThigh: THREE.Bone;
  rightShin: THREE.Bone;
  companion: THREE.Bone;
  hipsRestZ: number;
}

interface ArmVertexMask {
  weights: Float32Array;
  dists: Float32Array;
  maxDist: number;
}

interface SpecGlossExtensionDef {
  diffuseFactor?: [number, number, number, number];
  diffuseTexture?: { index: number; texCoord?: number; extensions?: Record<string, unknown> };
  specularFactor?: [number, number, number];
  glossinessFactor?: number;
  specularGlossinessTexture?: { index: number; texCoord?: number };
}

/**
 * Konvertiert KHR_materials_pbrSpecularGlossiness sauber in MeshStandardMaterial.
 */
export class GLTFSpecGlossCompatPlugin {
  readonly name = 'KHR_materials_pbrSpecularGlossiness';
  private parser: GLTFParser;

  constructor(parser: GLTFParser) {
    this.parser = parser;
  }

  getMaterialType(materialIndex: number) {
    const materials = this.parser.json.materials as Array<{ extensions?: Record<string, unknown> }> | undefined;
    const matDef = materials?.[materialIndex];
    if (!matDef?.extensions?.[this.name]) {
      return null;
    }
    return THREE.MeshStandardMaterial;
  }

  extendMaterialParams(materialIndex: number, materialParams: Record<string, unknown>): Promise<unknown> {
    const materials = this.parser.json.materials as Array<{ extensions?: Record<string, SpecGlossExtensionDef> }> | undefined;
    const matDef = materials?.[materialIndex];
    const ext = matDef?.extensions?.[this.name];
    if (!ext) {
      return Promise.resolve();
    }

    const pending: Promise<unknown>[] = [];

    const diffuse = ext.diffuseFactor ?? [1, 1, 1, 1];
    materialParams.color = new THREE.Color(diffuse[0], diffuse[1], diffuse[2]);
    materialParams.opacity = diffuse[3];
    if (diffuse[3] < 1.0) {
      materialParams.transparent = true;
    }

    const glossiness = typeof ext.glossinessFactor === 'number' ? ext.glossinessFactor : 0.2;
    const rawRoughness = 1.0 - Math.min(1, Math.max(0, glossiness));
    materialParams.roughness = Math.min(0.9, Math.max(0.35, rawRoughness * 0.85));
    materialParams.metalness = 0.08;

    if (ext.diffuseTexture) {
      pending.push(
        this.parser.assignTexture(
          materialParams,
          'map',
          ext.diffuseTexture,
          THREE.SRGBColorSpace,
        ),
      );
    }

    return Promise.all(pending);
  }
}

/** In der Download-Fassung stecken die Modelle als Daten-URL im Skript (file:// blockiert fetch). */
function assetAdresse(url: string): string {
  const inline = (import.meta.env as Record<string, unknown> | undefined)?.VITE_SUBWAY_MODELL_DATEN as
    | Record<string, string>
    | undefined;
  const ersatz = inline && typeof inline[url] === 'string' ? inline[url] : null;
  return ersatz ?? url;
}

export class RunnerAssetLoader {
  private gltfLoader: GLTFLoader;
  private cache = new Map<string, GLTF>();
  private maxAnisotropy: number;

  constructor(maxAnisotropy = 4) {
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.register((parser) => new GLTFSpecGlossCompatPlugin(parser));
    this.maxAnisotropy = maxAnisotropy;
  }

  async loadRawGltf(url: string): Promise<GLTF> {
    const adresse = assetAdresse(url);
    const cached = this.cache.get(adresse);
    if (cached) {
      return cached;
    }
    const gltf = await new Promise<GLTF>((resolve, reject) => {
      this.gltfLoader.load(adresse, resolve, undefined, reject);
    });
    this.normalizeMaterialsAndShadows(gltf.scene);
    this.cache.set(adresse, gltf);
    return gltf;
  }

  async loadModel(url: string): Promise<THREE.Group | null> {
    try {
      const gltf = await this.loadRawGltf(url);
      return cloneSkeleton(gltf.scene) as THREE.Group;
    } catch (error) {
      console.warn(`[FMPlays AssetLoader] Konnte GLB nicht laden (${url}):`, error);
      return null;
    }
  }

  /**
   * Lädt ein optionales Custom-GLB und passt die Größe auf Zielhöhe/Zielbreite + Bodenmitte an.
   */
  async loadOptionalFittedSlot(
    url: string | null | undefined,
    opts: { targetHeight?: number; targetWidth?: number; targetDepth?: number; rotateY?: number } = {},
  ): Promise<LoadedAnimatedModel | null> {
    if (!url) return null;
    try {
      const gltf = await this.loadRawGltf(url);
      const clone = cloneSkeleton(gltf.scene) as THREE.Group;

      const wrapper = new THREE.Group();
      if (opts.rotateY) {
        clone.rotation.y = opts.rotateY;
      }
      wrapper.add(clone);
      wrapper.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(wrapper);
      const rawSize = new THREE.Vector3();
      box.getSize(rawSize);

      let scale = 1;
      if (opts.targetWidth && rawSize.x > 0.001) {
        scale = opts.targetWidth / rawSize.x;
      } else if (opts.targetDepth && rawSize.z > 0.001) {
        scale = opts.targetDepth / rawSize.z;
      } else if (opts.targetHeight && rawSize.y > 0.001) {
        scale = opts.targetHeight / rawSize.y;
      }

      wrapper.scale.multiplyScalar(scale);
      wrapper.updateMatrixWorld(true);

      const fittedBox = new THREE.Box3().setFromObject(wrapper);
      const fittedCenter = new THREE.Vector3();
      const fittedSize = new THREE.Vector3();
      fittedBox.getCenter(fittedCenter);
      fittedBox.getSize(fittedSize);

      wrapper.position.x -= fittedCenter.x;
      wrapper.position.z -= fittedCenter.z;
      wrapper.position.y -= fittedBox.min.y;

      return {
        group: wrapper,
        animations: gltf.animations ?? [],
        size: fittedSize,
      };
    } catch (error) {
      console.warn(`[FMPlays AssetLoader] Konnte Slot-GLB nicht laden (${url}):`, error);
      return null;
    }
  }

  private relaxCharacterTPose(
    root: THREE.Object3D,
    nodeName: string,
  ): Map<THREE.Mesh, ArmVertexMask> {
    const shoulderThresholdMap: Record<string, number> = {
      Object_2: 0.145, // Tricky
      Object_3: 0.23,  // Fresh (boombox is below waist)
      Object_4: 0.195, // Old School Jake
      Object_5: 0.49,  // Metro Guard (dog is below waist)
    };
    const shoulderDx = shoulderThresholdMap[nodeName] ?? 0.2;
    const armMasks = new Map<THREE.Mesh, ArmVertexMask>();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
      const geom = obj.geometry.clone();
      const pos = geom.getAttribute('position');
      if (!pos) return;

      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }

      const h = Math.max(0.1, maxZ - minZ);
      let headMinX = Infinity;
      let headMaxX = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const nz = (pos.getZ(i) - minZ) / h;
        if (nz >= 0.78) {
          const x = pos.getX(i);
          if (x < headMinX) headMinX = x;
          if (x > headMaxX) headMaxX = x;
        }
      }

      const cx = Number.isFinite(headMinX) ? (headMinX + headMaxX) * 0.5 : (minX + maxX) * 0.5;
      const pivotZ = minZ + 0.65 * h;
      const blendSpan = 0.1 * h;
      const weights = new Float32Array(pos.count);
      const dists = new Float32Array(pos.count);
      let maxDist = 0.001;

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const nz = (z - minZ) / h;
        const dx = Math.abs(x - cx);

        if (nz >= 0.55 && nz <= 0.78 && dx > shoulderDx) {
          const rawT = Math.min(1, (dx - shoulderDx) / blendSpan);
          const t = rawT * rawT * (3 - 2 * rawT);
          const sign = x >= cx ? 1 : -1;
          weights[i] = sign * t;
          const px = cx + sign * shoulderDx;
          const vx = x - px;
          const vz = z - pivotZ;
          const armSpan = Math.hypot(vx, vz);
          dists[i] = armSpan;
          if (armSpan > maxDist) maxDist = armSpan;

          const angle = -sign * t * 1.28;
          const c = Math.cos(angle);
          const s = Math.sin(angle);

          pos.setXYZ(
            i,
            px + vx * c - vz * s,
            y - t * 0.24 * (dx - shoulderDx),
            pivotZ + vx * s + vz * c,
          );
        }
      }

      pos.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      obj.geometry = geom;
      armMasks.set(obj, { weights, dists, maxDist });
    });

    return armMasks;
  }

  private articulateCharacterRig(
    root: THREE.Object3D,
    nodeName: string,
    armMasks: Map<THREE.Mesh, ArmVertexMask>,
  ): CharacterRigBones | null {
    let targetMesh: THREE.Mesh | null = null;
    root.traverse((obj) => {
      if (!targetMesh && obj instanceof THREE.Mesh && obj.visible) {
        targetMesh = obj;
      }
    });
    if (!targetMesh) return null;

    const mesh = targetMesh as THREE.Mesh;
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) return null;

    const shoulderThresholdMap: Record<string, number> = {
      Object_2: 0.145,
      Object_3: 0.23,
      Object_4: 0.195,
      Object_5: 0.49,
    };
    const shoulderDx = shoulderThresholdMap[nodeName] ?? 0.2;
    const hipDx = nodeName === 'Object_5' ? 0.16 : 0.085;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const h = Math.max(0.1, maxZ - minZ);
    let headMinX = Infinity;
    let headMaxX = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const nz = (pos.getZ(i) - minZ) / h;
      if (nz >= 0.78) {
        const x = pos.getX(i);
        if (x < headMinX) headMinX = x;
        if (x > headMaxX) headMaxX = x;
      }
    }
    const cx = Number.isFinite(headMinX) ? (headMinX + headMaxX) * 0.5 : (minX + maxX) * 0.5;
    const armMask = armMasks.get(mesh);
    const maxArmDist = armMask?.maxDist ?? 0.28 * h;
    const elbowDist = 0.44 * maxArmDist;
    const elbowDx = elbowDist * Math.cos(1.28);
    const elbowDz = elbowDist * Math.sin(1.28);

    // Build 12-bone hierarchy in mesh local space (+Z up, -Y forward, +X right)
    const hipsRestZ = minZ + 0.44 * h;
    const hips = new THREE.Bone();
    hips.position.set(cx, -0.03, hipsRestZ);

    const spine = new THREE.Bone();
    spine.position.set(0, 0, 0.11 * h);
    hips.add(spine);

    const head = new THREE.Bone();
    head.position.set(0, 0, 0.22 * h);
    spine.add(head);

    const leftArm = new THREE.Bone();
    leftArm.position.set(-shoulderDx, 0, 0.14 * h);
    spine.add(leftArm);

    const leftForearm = new THREE.Bone();
    leftForearm.position.set(-elbowDx, 0, -elbowDz);
    leftArm.add(leftForearm);

    const rightArm = new THREE.Bone();
    rightArm.position.set(shoulderDx, 0, 0.14 * h);
    spine.add(rightArm);

    const rightForearm = new THREE.Bone();
    rightForearm.position.set(elbowDx, 0, -elbowDz);
    rightArm.add(rightForearm);

    const leftThigh = new THREE.Bone();
    leftThigh.position.set(-hipDx, 0, -0.02 * h);
    hips.add(leftThigh);

    const leftShin = new THREE.Bone();
    leftShin.position.set(0, 0, -0.195 * h);
    leftThigh.add(leftShin);

    const rightThigh = new THREE.Bone();
    rightThigh.position.set(hipDx, 0, -0.02 * h);
    hips.add(rightThigh);

    const rightShin = new THREE.Bone();
    rightShin.position.set(0, 0, -0.195 * h);
    rightThigh.add(rightShin);

    const companion = new THREE.Bone();
    companion.position.set(0, 0, -0.44 * h);
    hips.add(companion);

    // Bone indices:
    // 0: hips, 1: spine, 2: head, 3: leftArm, 4: rightArm,
    // 5: leftThigh, 6: leftShin, 7: rightThigh, 8: rightShin,
    // 9: companion, 10: leftForearm, 11: rightForearm
    const bones = [
      hips,
      spine,
      head,
      leftArm,
      rightArm,
      leftThigh,
      leftShin,
      rightThigh,
      rightShin,
      companion,
      leftForearm,
      rightForearm,
    ];

    const skinIndices = new Uint16Array(pos.count * 4);
    const skinWeights = new Float32Array(pos.count * 4);

    const smooth01 = (v: number, lo: number, hi: number) => {
      const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
      return t * t * (3 - 2 * t);
    };

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nz = (z - minZ) / h;
      const relX = x - cx;
      const armVal = armMask ? armMask.weights[i] : 0;
      const armDist = armMask ? armMask.dists[i] : 0;

      let b0 = 0;
      let w0 = 1;
      let b1 = 0;
      let w1 = 0;

      const isProp =
        (nodeName === 'Object_3' && relX > 0.28 && nz < 0.46) ||
        (nodeName === 'Object_5' && relX > 0.36 && nz < 0.48);

      if (isProp) {
        b0 = 9;
        w0 = 1;
      } else if (Math.abs(armVal) > 0.01) {
        const armWeight = Math.abs(armVal);
        const upperArmBone = armVal < 0 ? 3 : 4;
        const forearmBone = armVal < 0 ? 10 : 11;
        if (armWeight >= 0.96 && armDist > elbowDist * 0.85) {
          const tForearm = smooth01(armDist, elbowDist * 0.85, elbowDist * 1.18);
          b0 = forearmBone;
          w0 = tForearm;
          b1 = upperArmBone;
          w1 = 1 - tForearm;
        } else {
          b0 = upperArmBone;
          w0 = armWeight;
          b1 = 1;
          w1 = 1 - armWeight;
        }
      } else if (nz >= 0.75) {
        const tHead = smooth01(nz, 0.75, 0.81);
        b0 = 2;
        w0 = tHead;
        b1 = 1;
        w1 = 1 - tHead;
      } else if (nz >= 0.46) {
        const tSpine = smooth01(nz, 0.44, 0.56);
        b0 = 1;
        w0 = tSpine;
        b1 = 0;
        w1 = 1 - tSpine;
      } else {
        // Lower body: split Left (relX < 0) vs Right (relX >= 0) with smooth knee & hip blends
        const thighBone = relX < 0 ? 5 : 7;
        const shinBone = relX < 0 ? 6 : 8;
        if (nz >= 0.37) {
          const tHip = smooth01(nz, 0.37, 0.46);
          b0 = 0;
          w0 = tHip;
          b1 = thighBone;
          w1 = 1 - tHip;
        } else {
          const tThigh = smooth01(nz, 0.18, 0.27);
          b0 = thighBone;
          w0 = tThigh;
          b1 = shinBone;
          w1 = 1 - tThigh;
        }
      }

      const idx4 = i * 4;
      skinIndices[idx4] = b0;
      skinIndices[idx4 + 1] = b1;
      skinWeights[idx4] = w0;
      skinWeights[idx4 + 1] = w1;
    }

    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const skinned = new THREE.SkinnedMesh(geom, mesh.material);
    skinned.name = mesh.name;
    skinned.position.copy(mesh.position);
    skinned.rotation.copy(mesh.rotation);
    skinned.scale.copy(mesh.scale);
    skinned.castShadow = mesh.castShadow;
    skinned.receiveShadow = mesh.receiveShadow;
    skinned.frustumCulled = false;
    skinned.add(hips);

    const parent = mesh.parent;
    if (parent) {
      const idx = parent.children.indexOf(mesh);
      parent.remove(mesh);
      parent.add(skinned);
      if (idx >= 0 && idx < parent.children.length - 1) {
        parent.children.splice(idx, 0, parent.children.pop()!);
      }
    }

    root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    skinned.bind(skeleton);

    return {
      hips,
      spine,
      head,
      leftArm,
      leftForearm,
      rightArm,
      rightForearm,
      leftThigh,
      leftShin,
      rightThigh,
      rightShin,
      companion,
      hipsRestZ,
    };
  }

  /**
   * Extrahiert einen einzelnen Charakter-Node aus /subway_surfers_characters.glb
   * und richtet ihn mittig auf dem Boden (y = 0) mit einheitlicher Höhe aus.
   */
  async loadCharacterNode(
    config: CharacterSkinSlotConfig | null | undefined,
    targetHeight = 1.78,
    rotateY = 0,
    articulate = false,
  ): Promise<THREE.Group | null> {
    if (!config?.url) return null;
    try {
      const gltf = await this.loadRawGltf(config.url);
      const rootClone = cloneSkeleton(gltf.scene) as THREE.Group;

      let matched = false;
      rootClone.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const isTarget = obj.name === config.nodeName;
          obj.visible = isTarget;
          if (isTarget) matched = true;
        }
      });

      if (!matched) {
        console.warn(`[FMPlays AssetLoader] Charakter-Node "${config.nodeName}" nicht in ${config.url} gefunden.`);
        return null;
      }

      const armMasks = this.relaxCharacterTPose(rootClone, config.nodeName);

      const wrapper = new THREE.Group();
      const innerPivot = new THREE.Group();
      innerPivot.add(rootClone);
      innerPivot.updateMatrixWorld(true);

      const box = new THREE.Box3();
      rootClone.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.visible) {
          box.expandByObject(obj);
        }
      });

      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const scale = size.y > 0.001 ? targetHeight / size.y : 1;
      rootClone.position.set(-center.x, -box.min.y, -center.z);
      innerPivot.scale.setScalar(scale);
      if (rotateY !== 0) {
        innerPivot.rotation.y = rotateY;
      }

      wrapper.add(innerPivot);
      wrapper.updateMatrixWorld(true);

      if (articulate) {
        const rigBones = this.articulateCharacterRig(rootClone, config.nodeName, armMasks);
        if (rigBones) {
          wrapper.userData.rigBones = rigBones;
        }
      }

      return wrapper;
    } catch (error) {
      console.warn(`[FMPlays AssetLoader] Konnte Charakter-GLB nicht laden (${config.url}):`, error);
      return null;
    }
  }

  normalizeMaterialsAndShadows(root: THREE.Object3D, receiveShadows = true, castShadows = false): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.receiveShadow = receiveShadows;
      obj.castShadow = castShadows;

      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (!mat) continue;
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.envMapIntensity = 1.05;
          if (mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.map.anisotropy = this.maxAnisotropy;
            mat.map.needsUpdate = true;
          }
          mat.needsUpdate = true;
        }
      }
    });
  }

  clear(): void {
    this.cache.clear();
  }
}
