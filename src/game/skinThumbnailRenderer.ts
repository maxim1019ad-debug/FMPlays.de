import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { SKINS_CATALOG } from '../data/catalog';
import { RUNNER_ASSET_CONFIG, RunnerAssetLoader } from './assetRegistry';

let cachedThumbnails: Record<string, string> | null = null;
let inflightPromise: Promise<Record<string, string>> | null = null;

async function generateSkinThumbnails(): Promise<Record<string, string>> {
  if (cachedThumbnails) return cachedThumbnails;
  if (inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    const result: Record<string, string> = {};
    if (typeof document === 'undefined') return result;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      const width = 260;
      const height = 340;
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x16181d);

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);

      const hemi = new THREE.HemisphereLight(0xffffff, 0x24272f, 1.35);
      scene.add(hemi);

      const key = new THREE.DirectionalLight(0xffffff, 1.9);
      key.position.set(2.4, 3.6, 3.8);
      scene.add(key);

      const rim = new THREE.DirectionalLight(0xe4e4e7, 0.75);
      rim.position.set(-2.5, 2.2, -2.5);
      scene.add(rim);

      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(1.15, 28),
        new THREE.MeshStandardMaterial({ color: 0x22252c, roughness: 0.85, metalness: 0.1 }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = 0;
      scene.add(floor);

      const loader = new RunnerAssetLoader(2);

      for (const skin of SKINS_CATALOG) {
        const config = RUNNER_ASSET_CONFIG.skins[skin.id];
        if (!config) continue;

        const charGroup = await loader.loadCharacterNode(config, 1.78, 0.25);
        if (!charGroup) continue;

        scene.add(charGroup);
        camera.position.set(0.32, 1.04, 4.15);
        camera.lookAt(0, 0.88, 0);

        renderer.render(scene, camera);
        result[skin.id] = renderer.domElement.toDataURL('image/png');
        scene.remove(charGroup);
      }

      loader.clear();
      cachedThumbnails = result;
      return result;
    } catch {
      return result;
    } finally {
      renderer?.dispose();
    }
  })();

  return inflightPromise;
}

export function useSkinThumbnails(): Record<string, string> {
  const [thumbnails, setThumbnails] = useState<Record<string, string>>(() => cachedThumbnails ?? {});

  useEffect(() => {
    if (cachedThumbnails) {
      setThumbnails(cachedThumbnails);
      return;
    }
    let cancelled = false;
    void generateSkinThumbnails().then((map) => {
      if (!cancelled && Object.keys(map).length > 0) {
        setThumbnails(map);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return thumbnails;
}
