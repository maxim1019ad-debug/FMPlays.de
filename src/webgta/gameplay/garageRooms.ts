import * as THREE from 'three';
import { boxFromCenter, type WorldBox } from '../player/collision';
import type { GarageDef } from './garageData';

/**
 * Baut die begehbare Garage (v3.2): Boden, Wände, Tor, Neon, Werkbank und vier Stellplätze.
 * Die gespeicherten Fahrzeuge werden von Interiors als VehicleRig in die Stellplätze gesetzt.
 */

export interface GarageBay {
  x: number;
  z: number;
  heading: number;
}

export interface BuiltGarage {
  scene: THREE.Scene;
  colliders: WorldBox[];
  bays: GarageBay[];
  exitPoint: { x: number; z: number };
}

function addBox(
  parent: THREE.Object3D,
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  name?: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function makeSignTexture(title: string, sub: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(6, 10, 18, 0.95)';
    ctx.fillRect(0, 0, 720, 180);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, 708, 168);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '800 50px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title.toUpperCase(), 360, 66, 680);
    ctx.fillStyle = accent;
    ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(sub, 360, 128, 680);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function buildGarageRoom(def: GarageDef): BuiltGarage {
  const w = def.width;
  const d = def.depth;
  const h = def.height;
  const halfW = w / 2;
  const halfD = d / 2;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070c);
  scene.fog = new THREE.Fog(0x05070c, 26, 54);
  const colliders: WorldBox[] = [];

  const standard = (color: number, roughness = 0.85, metalness = 0.1): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const floorMat = standard(0x3d424b, 0.78, 0.12);
  const wallMat = standard(0x59606b, 0.9, 0.05);
  const ceilingMat = standard(0x2a2e35, 0.95, 0.05);
  const dark = standard(0x14171d, 0.7, 0.25);
  const metal = standard(0x9aa3ad, 0.38, 0.75);
  const accentMat = new THREE.MeshStandardMaterial({
    color: def.color,
    emissive: def.color,
    emissiveIntensity: 0.85,
    roughness: 0.4,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: def.color, toneMapped: false });

  addBox(scene, w, 0.1, d, 0, -0.05, 0, floorMat, 'Floor');
  addBox(scene, w, 0.1, d, 0, h + 0.05, 0, ceilingMat, 'Ceiling');
  addBox(scene, w + 0.4, h, 0.2, 0, h / 2, -halfD - 0.1, wallMat, 'WallBack');
  addBox(scene, w + 0.4, h, 0.2, 0, h / 2, halfD + 0.1, wallMat, 'WallFront');
  addBox(scene, 0.2, h, d + 0.4, -halfW - 0.1, h / 2, 0, wallMat, 'WallLeft');
  addBox(scene, 0.2, h, d + 0.4, halfW + 0.1, h / 2, 0, wallMat, 'WallRight');
  colliders.push({ minX: -halfW - 0.5, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: -halfD + 0.05 });
  colliders.push({ minX: -halfW - 0.5, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: halfD - 0.05, maxZ: halfD + 0.5 });
  colliders.push({ minX: -halfW - 0.5, maxX: -halfW + 0.05, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: halfD + 0.5 });
  colliders.push({ minX: halfW - 0.05, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: halfD + 0.5 });

  // Garagentor an der Rückwand (Rolltor mit Lamellen)
  addBox(scene, 5.6, 0.18, 0.3, 0, 3.5, -halfD + 0.16, dark);
  for (let i = 0; i < 9; i += 1) {
    addBox(scene, 5.2, 0.32, 0.08, 0, 0.25 + i * 0.36, -halfD + 0.1, i % 2 === 0 ? metal : dark);
  }
  addBox(scene, 6.0, 0.12, 0.36, 0, 3.66, -halfD + 0.16, lineMat);
  const signTex = makeSignTexture(def.name, `${def.district} · 4 Stellplätze`, def.accent);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 1.35),
    new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }),
  );
  sign.position.set(0, h - 0.7, -halfD + 0.12);
  scene.add(sign);

  // Stellplätze (Markierungen + Nummern)
  const bays: GarageBay[] = [];
  const bayZ = -halfD + 3.5;
  const bayXs = [-5.6, -1.9, 1.9, 5.6];
  for (let i = 0; i < bayXs.length; i += 1) {
    const bx = Math.min(halfW - 1.4, Math.max(-halfW + 1.4, bayXs[i]!));
    bays.push({ x: bx, z: bayZ, heading: 0 });
    addBox(scene, 0.07, 0.02, 5.4, bx - 1.55, 0.02, bayZ, i % 2 === 0 ? lineMat : metal);
    addBox(scene, 0.07, 0.02, 5.4, bx + 1.55, 0.02, bayZ, i % 2 === 0 ? lineMat : metal);
    addBox(scene, 3.1, 0.02, 0.07, bx, 0.02, bayZ + 2.7, lineMat);
  }

  // Werkbank + Reifenstapel + Kisten an der rechten Wand
  const benchX = halfW - 0.65;
  addBox(scene, 0.8, 0.9, 4.2, benchX, 0.45, 1.6, dark);
  addBox(scene, 0.9, 0.08, 4.4, benchX, 0.94, 1.6, metal);
  addBox(scene, 0.5, 0.55, 0.8, benchX - 0.05, 1.24, 0.4, standard(0xc0392b, 0.5, 0.35));
  for (let i = 0; i < 3; i += 1) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.14, 10, 20), standard(0x15171b, 0.9, 0.05));
    tire.rotation.x = Math.PI / 2;
    tire.position.set(-halfW + 0.9, 0.3 + i * 0.3, 1.2);
    scene.add(tire);
  }
  colliders.push(boxFromCenter(benchX, 0.5, 1.6, 0.9, 1.0, 4.4));
  colliders.push(boxFromCenter(-halfW + 0.9, 0.5, 1.2, 0.8, 1.0, 1.0));

  // Deckenlampen + Licht
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  for (const lx of [-w * 0.25, 0, w * 0.25]) {
    const lamp = new THREE.PointLight(0xfff0dc, 22, 22, 2);
    lamp.position.set(lx, h - 0.7, 0);
    scene.add(lamp);
    addBox(scene, 1.6, 0.08, 0.3, lx, h - 0.08, 0, new THREE.MeshBasicMaterial({ color: 0xfff2dc, toneMapped: false }));
  }
  addBox(scene, w * 0.8, 0.05, 0.05, 0, h * 0.28, -halfD + 0.06, accentMat);

  return {
    scene,
    colliders,
    bays,
    exitPoint: { x: 0, z: halfD - 0.4 },
  };
}

export function disposeGarageRoom(built: BuiltGarage): void {
  built.scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        const map = (material as THREE.MeshStandardMaterial).map as THREE.Texture | undefined;
        if (map) map.dispose();
        material.dispose();
      }
    }
  });
}
