import * as THREE from 'three';

export interface WorldTextures {
  ground: THREE.Texture;
  rock: THREE.Texture;
  sand: THREE.Texture;
  dispose(): void;
}

/** Lädt die CC0-Texturen (Quellen in public/europa/textures/SOURCES.md). */
export function loadWorldTextures(): WorldTextures {
  const loader = new THREE.TextureLoader();
  const load = (name: string): THREE.Texture => {
    const texture = loader.load(`/europa/textures/${name}.jpg`);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 1;
    return texture;
  };
  const ground = load('aerial_grass_rock');
  const rock = load('rock_face');
  const sand = load('sand_01');
  return {
    ground,
    rock,
    sand,
    dispose: () => {
      ground.dispose();
      rock.dispose();
      sand.dispose();
    },
  };
}
