import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { PedestrianSystem } from '../sim/pedestrians.ts';
import type { NpcSystem } from '../sim/npcs.ts';
import { VOLLGAS_ASSET_BASE } from '../shared/constants.ts';

/**
 * Fußgänger-Darstellung: Kenney "Mini Characters" (CC0) als GLB mit Animation.
 * Jede Figur ist ein geclontes Skelett-Mesh mit einer Geh- und einer Steh-Animation.
 * Jedes GLB hat zwei Mesh-Teile mit demselben Material; die werden beim Laden zu
 * einem Mesh verschmolzen, damit jede Figur nur einen Draw-Call kostet.
 */

const PED_FILES = [
  'character-female-a.glb',
  'character-male-a.glb',
  'character-female-b.glb',
  'character-male-b.glb',
  'character-female-c.glb',
  'character-male-d.glb',
];

/** Modell schaut in +Z; die Figur wird über ped.yaw gedreht (0 = nach +Z). */
const MODEL_YAW_OFFSET = 0;
const ACTIVE_DISTANCE = 130;

export interface PedestrianVisuals {
  update(dt: number, time: number, playerX: number, playerZ: number): void;
  /** Anteil sichtbarer Fußgänger (0..1): nachts und bei Regen weniger. */
  setDensity(factor: number): void;
  dispose(): void;
}

interface Proto {
  scene: THREE.Group;
  walk: THREE.AnimationClip;
  idle: THREE.AnimationClip;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
  textures: THREE.Texture[];
}

interface PedFigure {
  wrapper: THREE.Group;
  mixer: THREE.AnimationMixer;
  walk: THREE.AnimationAction;
  idle: THREE.AnimationAction;
  weight: number;
}

/** Verschmilzt alle skinned Meshes eines Modells (gleiches Skelett, gleiches Material) zu einem. */
function mergeSkinnedMeshes(root: THREE.Object3D): void {
  const meshes: THREE.SkinnedMesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(obj as THREE.SkinnedMesh);
  });
  if (meshes.length < 2) return;
  const first = meshes[0]!;
  let totalVerts = 0;
  let totalIndex = 0;
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');
    totalVerts += pos.count;
    totalIndex += mesh.geometry.index ? mesh.geometry.index.count : pos.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const skinIndices = new Uint16Array(totalVerts * 4);
  const skinWeights = new Float32Array(totalVerts * 4);
  const indices = new Uint32Array(totalIndex);
  let vOff = 0;
  let iOff = 0;
  for (const mesh of meshes) {
    const p = mesh.geometry.getAttribute('position');
    const n = mesh.geometry.getAttribute('normal');
    const t = mesh.geometry.getAttribute('uv');
    const si = mesh.geometry.getAttribute('skinIndex');
    const sw = mesh.geometry.getAttribute('skinWeight');
    for (let i = 0; i < p.count; i += 1) {
      const v = vOff + i;
      positions[v * 3] = p.getX(i);
      positions[v * 3 + 1] = p.getY(i);
      positions[v * 3 + 2] = p.getZ(i);
      normals[v * 3] = n ? n.getX(i) : 0;
      normals[v * 3 + 1] = n ? n.getY(i) : 1;
      normals[v * 3 + 2] = n ? n.getZ(i) : 0;
      uvs[v * 2] = t ? t.getX(i) : 0;
      uvs[v * 2 + 1] = t ? t.getY(i) : 0;
      for (let k = 0; k < 4; k += 1) {
        skinIndices[v * 4 + k] = si ? si.getComponent(i, k) : 0;
        skinWeights[v * 4 + k] = sw ? sw.getComponent(i, k) : k === 0 ? 1 : 0;
      }
    }
    const idx = mesh.geometry.index;
    if (idx) {
      for (let i = 0; i < idx.count; i += 1) indices[iOff + i] = idx.getX(i) + vOff;
      iOff += idx.count;
    } else {
      for (let i = 0; i < p.count; i += 1) indices[iOff + i] = i + vOff;
      iOff += p.count;
    }
    vOff += p.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(skinIndices), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  const merged = new THREE.SkinnedMesh(geo, first.material);
  merged.name = 'ped-merged';
  merged.frustumCulled = false;
  merged.bind(first.skeleton, first.bindMatrix);
  first.parent?.add(merged);
  for (const mesh of meshes) mesh.removeFromParent();
}

function collectTextures(material: THREE.Material): THREE.Texture[] {
  const out: THREE.Texture[] = [];
  for (const value of Object.values(material as unknown as Record<string, unknown>)) {
    if (value && (value as THREE.Texture).isTexture) out.push(value as THREE.Texture);
  }
  return out;
}

function makeBlobTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function createPedestrianVisuals(scene: THREE.Scene, peds: PedestrianSystem, npcs: NpcSystem | null = null): Promise<PedestrianVisuals | null> {
  const group = new THREE.Group();
  group.name = 'pedestrians';
  scene.add(group);
  const loader = new GLTFLoader();
  const protos: Proto[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  try {
    for (const file of PED_FILES) {
      const gltf = await loader.loadAsync(`${VOLLGAS_ASSET_BASE}/models/peds/${file}`);
      const root = gltf.scene;
      mergeSkinnedMeshes(root);
      const walk = gltf.animations.find((a) => a.name.toLowerCase() === 'walk');
      const idle = gltf.animations.find((a) => a.name.toLowerCase() === 'idle') ?? walk;
      if (!walk || !idle) throw new Error(`Animation fehlt in ${file}`);
      const materials = new Set<THREE.Material>();
      const geometries = new Set<THREE.BufferGeometry>();
      const textures = new Set<THREE.Texture>();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          materials.add(mat);
          for (const tex of collectTextures(mat)) textures.add(tex);
        }
        geometries.add(mesh.geometry);
      });
      protos.push({ scene: root, walk, idle, materials: [...materials], geometries: [...geometries], textures: [...textures] });
    }
  } catch (error) {
    console.warn('[Vollgas] Fußgänger-Modelle konnten nicht geladen werden:', error);
    group.removeFromParent();
    return null;
  }

  // Materialien: weniger Umgebungslicht, damit die Farben der Textur kräftig bleiben.
  // Alles nur einmal zum Aufräumen sammeln (die Textur ist bei allen Modellen dieselbe).
  const matSet = new Set<THREE.Material>();
  const geoSet = new Set<THREE.BufferGeometry>();
  const texSet = new Set<THREE.Texture>();
  for (const proto of protos) {
    for (const mat of proto.materials) {
      const std = mat as THREE.MeshStandardMaterial;
      if ('envMapIntensity' in std) std.envMapIntensity = 0.3;
      if (std.color) std.color.setHex(0x9a9a9a);
      // Abendlicht: im Scheinwerferkegel würden helle Figuren über die Bloom-Schwelle (0,9) schießen.
      // Deshalb die Ausgabe der Figur linear auf 0,6 deckeln; im Tag liegt sie ohnehin darunter.
      std.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <tonemapping_fragment>',
          'gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(0.6));\n#include <tonemapping_fragment>',
        );
      };
      matSet.add(mat);
    }
    for (const geo of proto.geometries) geoSet.add(geo);
    for (const tex of proto.textures) texSet.add(tex);
  }
  for (const mat of matSet) disposables.push(mat);
  for (const geo of geoSet) disposables.push(geo);
  for (const tex of texSet) disposables.push(tex);

  const figures: PedFigure[] = peds.peds.map((ped) => {
    const proto = protos[ped.charIndex % protos.length]!;
    const inst = cloneSkeleton(proto.scene);
    inst.scale.setScalar(ped.scale);
    const wrapper = new THREE.Group();
    wrapper.name = `ped-${ped.id}`;
    wrapper.add(inst);
    group.add(wrapper);
    const mixer = new THREE.AnimationMixer(inst);
    const walk = mixer.clipAction(proto.walk);
    const idle = mixer.clipAction(proto.idle);
    walk.play();
    idle.play();
    walk.setEffectiveWeight(1);
    idle.setEffectiveWeight(0);
    walk.time = ped.id * 0.37;
    return { wrapper, mixer, walk, idle, weight: 1 };
  });

  // Stehende Leute zum Reden (v1.12): gleiche Modelle, aber nur Idle-Animation und fester Platz.
  const npcFigures: Array<{ npc: NpcSystem['npcs'][number]; wrapper: THREE.Group; mixer: THREE.AnimationMixer; idle: THREE.AnimationAction }> = [];
  if (npcs) {
    for (const npc of npcs.npcs) {
      const proto = protos[npc.charIndex % protos.length]!;
      const inst = cloneSkeleton(proto.scene);
      inst.scale.setScalar(npc.scale);
      const wrapper = new THREE.Group();
      wrapper.name = `npc-${npc.id}`;
      wrapper.position.set(npc.x, 0, npc.z);
      wrapper.rotation.y = npc.yaw + MODEL_YAW_OFFSET;
      wrapper.add(inst);
      group.add(wrapper);
      const mixer = new THREE.AnimationMixer(inst);
      const idle = mixer.clipAction(proto.idle);
      idle.play();
      idle.time = (npc.x * 0.13 + npc.z * 0.07) % 2;
      npcFigures.push({ npc, wrapper, mixer, idle });
    }
  }
  const totalFigures = peds.peds.length + npcFigures.length;

  // Weicher Schattenfleck unter jeder Figur (ein InstancedMesh).
  const blobTex = makeBlobTexture();
  disposables.push(blobTex);
  const blobGeo = new THREE.PlaneGeometry(1, 1);
  blobGeo.rotateX(-Math.PI / 2);
  disposables.push(blobGeo);
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
  disposables.push(blobMat);
  const blobs = new THREE.InstancedMesh(blobGeo, blobMat, Math.max(1, totalFigures));
  blobs.name = 'ped-shadows';
  blobs.frustumCulled = false;
  blobs.renderOrder = 2;
  group.add(blobs);

  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const zero = new THREE.Vector3(0.0001, 0.0001, 0.0001);

  let density = 1;
  const update = (dt: number, _time: number, playerX: number, playerZ: number): void => {
    const allowed = Math.max(1, Math.ceil(peds.peds.length * density));
    for (let i = 0; i < peds.peds.length; i += 1) {
      const ped = peds.peds[i]!;
      const fig = figures[i]!;
      const far = Math.hypot(ped.x - playerX, ped.z - playerZ) > ACTIVE_DISTANCE || i >= allowed;
      fig.wrapper.visible = !far;
      if (far) {
        tmpM.compose(tmpP.set(0, -10, 0), tmpQ.identity(), zero);
        blobs.setMatrixAt(i, tmpM);
        continue;
      }
      fig.wrapper.position.set(ped.x, ped.y, ped.z);
      fig.wrapper.rotation.y = ped.yaw + MODEL_YAW_OFFSET;
      // Beim Warten steht die Figur (idle), beim Laufen und Queren geht sie (walk).
      const target = ped.state === 'waiting' ? 0 : 1;
      fig.weight += (target - fig.weight) * Math.min(1, dt * 9);
      fig.walk.setEffectiveWeight(fig.weight);
      fig.idle.setEffectiveWeight(1 - fig.weight);
      fig.walk.setEffectiveTimeScale(ped.state === 'crossing' ? 1.55 : 1.25);
      fig.mixer.update(dt);
      tmpM.compose(tmpP.set(ped.x, ped.y + 0.035, ped.z), tmpQ.identity(), tmpS.set(1.05 * ped.scale, 1, 1.05 * ped.scale));
      blobs.setMatrixAt(i, tmpM);
    }
    // Stehende NPCs: immer Idle, nur in der Nähe sichtbar.
    for (let j = 0; j < npcFigures.length; j += 1) {
      const { npc, wrapper, mixer } = npcFigures[j]!;
      const far = Math.hypot(npc.x - playerX, npc.z - playerZ) > ACTIVE_DISTANCE;
      wrapper.visible = !far;
      const blobIndex = peds.peds.length + j;
      if (far) {
        tmpM.compose(tmpP.set(0, -10, 0), tmpQ.identity(), zero);
      } else {
        mixer.update(dt);
        tmpM.compose(tmpP.set(npc.x, 0.035, npc.z), tmpQ.identity(), tmpS.set(1.05 * npc.scale, 1, 1.05 * npc.scale));
      }
      blobs.setMatrixAt(blobIndex, tmpM);
    }
    blobs.instanceMatrix.needsUpdate = true;
  };

  return {
    update,
    setDensity: (factor: number) => {
      density = Math.min(1, Math.max(0.1, factor));
    },
    dispose: () => {
      group.removeFromParent();
      for (const fig of figures) fig.mixer.stopAllAction();
      for (const fig of npcFigures) fig.mixer.stopAllAction();
      for (const d of disposables) d.dispose();
      blobs.dispose();
    },
  };
}
