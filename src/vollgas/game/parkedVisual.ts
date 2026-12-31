import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { getVehicle, vehicleModelUrl, type VehicleId } from '../sim/vehicles.ts';

/** Geparkte Autos: echte LOD-Fahrzeugmodelle (wie Verkehr) statt einfacher Klötze. */
export interface ParkedVisuals {
  update(playerX: number, playerZ: number): void;
  dispose(): void;
}

interface Spot {
  x: number;
  z: number;
  yaw: number;
  id: VehicleId;
}

const SPOTS: Spot[] = [
  // Parkplatz Nord (100, 130)
  { x: 88.6, z: 126.6, yaw: 0, id: 'rally' },
  { x: 94.2, z: 133.4, yaw: Math.PI, id: 'keks' },
  { x: 103.8, z: 126.6, yaw: 0, id: 'suv' },
  { x: 109.4, z: 133.4, yaw: Math.PI, id: 'coupe90' },
  { x: 111.0, z: 126.6, yaw: 0, id: 'sedan' },
  // Parkplatz Süd (-17, -14)
  { x: -25.2, z: -17.6, yaw: 0, id: 'blitz' },
  { x: -19.6, z: -10.4, yaw: Math.PI, id: 'van' },
  { x: -10.8, z: -17.6, yaw: 0, id: 'pfeil' },
  { x: -14.0, z: -10.4, yaw: Math.PI, id: 'floh' },
];

export async function createParkedVisuals(scene: THREE.Scene): Promise<ParkedVisuals> {
  const group = new THREE.Group();
  group.name = 'parked-cars';
  scene.add(group);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const uniqueIds = [...new Set(SPOTS.map((s) => s.id))];
  const loaded = new Map<VehicleId, THREE.Group>();
  await Promise.all(
    uniqueIds.map(async (id) => {
      try {
        const spec = getVehicle(id);
        const gltf = await loader.loadAsync(vehicleModelUrl(spec, true));
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = false;
            mesh.receiveShadow = true;
          }
        });
        loaded.set(id, gltf.scene);
      } catch (err) {
        console.warn('[Vollgas] Geparktes Modell fehlt:', id, err);
      }
    }),
  );
  const entries: Array<{ root: THREE.Group; x: number; z: number; d: number }> = [];
  for (const spot of SPOTS) {
    const source = loaded.get(spot.id);
    if (!source) continue;
    const spec = getVehicle(spot.id);
    const root = new THREE.Group();
    root.name = `parked-${spot.id}`;
    const model = source.clone(true);
    if (spec.modelRotY) model.rotation.y = spec.modelRotY;
    root.add(model);
    root.position.set(spot.x, 0.015, spot.z);
    root.rotation.y = spot.yaw;
    root.visible = false;
    group.add(root);
    entries.push({ root, x: spot.x, z: spot.z, d: 0 });
  }
  const MAX_VISIBLE = 5;
  return {
    update(playerX: number, playerZ: number) {
      for (const e of entries) e.d = Math.hypot(e.x - playerX, e.z - playerZ);
      entries.sort((a, b) => a.d - b.d);
      entries.forEach((e, index) => {
        // LOD wie beim Verkehr: nur die nächsten Modelle werden gezeichnet.
        e.root.visible = index < MAX_VISIBLE && e.d < 90;
      });
    },
    dispose() {
      group.removeFromParent();
    },
  };
}
