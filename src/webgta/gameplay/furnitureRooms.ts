import * as THREE from 'three';
import {
  FURNITURE_BY_TYPE,
  getFurnitureColor,
  type FurnitureItem,
  type FurnitureType,
} from './furnitureData';

/**
 * 3D-Möbel für Wohnungen und den Möbelladen (ab v6.3).
 * Baut je Möbelstück eine kleine Gruppe aus einfachen Grundkörpern.
 */

function mat(color: number | string, roughness = 0.8, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  name?: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function cyl(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  segments = 14,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function createFurnitureObject(type: FurnitureType, colorHex: string): THREE.Group {
  const group = new THREE.Group();
  group.name = `Furniture:${type}`;
  const def = FURNITURE_BY_TYPE[type];
  const w = def.width;
  const d = def.depth;
  const h = def.height;
  const main = mat(colorHex, type === 'tv' ? 0.45 : 0.82, type === 'tv' ? 0.3 : 0.06);
  const dark = mat(0x1b1e24, 0.7, 0.2);
  const light = mat(0xece7dc, 0.85, 0.02);
  const wood = mat(0x6f4626, 0.72, 0.08);
  const metal = mat(0xb0b8c2, 0.35, 0.75);

  switch (type) {
    case 'sofa': {
      box(group, w, 0.32, d, 0, 0.16, 0, dark);
      box(group, w - 0.04, 0.22, d - 0.08, 0, 0.42, 0.02, main);
      // Rückenlehne an der Rückseite (-z) und Armlehnen
      box(group, w, 0.52, 0.2, 0, 0.62, -d / 2 + 0.1, main);
      box(group, 0.18, 0.5, d, -w / 2 + 0.09, 0.5, 0, main);
      box(group, 0.18, 0.5, d, w / 2 - 0.09, 0.5, 0, main);
      // Sitzkissen-Fuge
      box(group, 0.03, 0.2, d - 0.2, 0, 0.54, 0.02, dark);
      break;
    }
    case 'table': {
      box(group, w, 0.06, d, 0, h - 0.03, 0, main);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          box(group, 0.07, h - 0.06, 0.07, sx * (w / 2 - 0.1), (h - 0.06) / 2, sz * (d / 2 - 0.08), dark);
        }
      }
      break;
    }
    case 'chair': {
      box(group, w - 0.06, 0.06, d - 0.06, 0, 0.45, 0, main);
      box(group, w - 0.06, 0.5, 0.06, 0, 0.72, -d / 2 + 0.06, main);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          box(group, 0.05, 0.45, 0.05, sx * (w / 2 - 0.08), 0.225, sz * (d / 2 - 0.08), dark);
        }
      }
      break;
    }
    case 'bed': {
      box(group, w, 0.26, d, 0, 0.13, 0, wood);
      box(group, w - 0.08, 0.2, d - 0.1, 0, 0.36, 0, light);
      // Decke in Möbelfarbe + Kopfkissen
      box(group, w - 0.1, 0.08, d * 0.62, 0, 0.48, d * 0.17, main);
      box(group, w - 0.4, 0.12, 0.42, 0, 0.5, -d / 2 + 0.36, mat(0xf7f4ee, 0.92, 0));
      box(group, w, 0.62, 0.08, 0, 0.42, -d / 2 + 0.02, wood);
      break;
    }
    case 'shelf': {
      box(group, w, 0.05, d, 0, h, 0, main);
      box(group, w, 0.05, d, 0, 0.05, 0, main);
      box(group, 0.05, h, d, -w / 2 + 0.025, h / 2, 0, main);
      box(group, 0.05, h, d, w / 2 - 0.025, h / 2, 0, main);
      box(group, w, h, 0.03, 0, h / 2, -d / 2 + 0.015, main);
      const bookColors = [0xc0392b, 0x2e86c1, 0x27ae60, 0xd9a441, 0x8e44ad, 0xf2f2f2];
      for (let row = 0; row < 3; row += 1) {
        const y = 0.5 + row * 0.52;
        box(group, w - 0.1, 0.04, d - 0.04, 0, y - 0.22, 0, dark);
        for (let i = 0; i < 5; i += 1) {
          const bh = 0.24 + ((i + row) % 2) * 0.08;
          box(group, 0.14, bh, d - 0.14, -w / 2 + 0.16 + i * 0.2, y - 0.2 + bh / 2, 0.02, mat(bookColors[(i + row * 2) % bookColors.length]!, 0.7, 0.02));
        }
      }
      break;
    }
    case 'lamp': {
      cyl(group, 0.16, 0.18, 0.04, 0, 0.02, 0, dark);
      cyl(group, 0.022, 0.022, h - 0.32, 0, (h - 0.32) / 2 + 0.04, 0, metal, 10);
      const shadeMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.55,
        roughness: 0.6,
      });
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.3, 16, 1, true), shadeMat);
      shade.position.set(0, h - 0.15, 0);
      shade.name = 'FurnitureLampShade';
      group.add(shade);
      break;
    }
    case 'rug': {
      box(group, w, 0.02, d, 0, 0.012, 0, main);
      box(group, w - 0.3, 0.024, d - 0.3, 0, 0.014, 0, mat(new THREE.Color(colorHex).multiplyScalar(1.35).getHex(), 0.95, 0));
      break;
    }
    case 'tv': {
      box(group, w * 0.72, 0.42, 0.34, 0, 0.21, 0, dark);
      box(group, w * 0.72, 0.03, 0.34, 0, 0.44, 0, main);
      // Fuß + Rahmen + Bildschirm
      box(group, 0.4, 0.06, 0.2, 0, 0.47, 0, dark);
      box(group, 0.08, 0.22, 0.08, 0, 0.58, 0, dark);
      box(group, w, 0.72, 0.07, 0, 1.0, 0, main);
      const screenMat = new THREE.MeshStandardMaterial({
        color: 0x0f1a24,
        emissive: 0x1d3d55,
        emissiveIntensity: 0.35,
        roughness: 0.25,
      });
      box(group, w - 0.1, 0.62, 0.02, 0, 1.0, 0.045, screenMat, 'FurnitureTvScreen');
      break;
    }
    case 'plant': {
      cyl(group, 0.2, 0.15, 0.38, 0, 0.19, 0, mat(0x8a8078, 0.85, 0.04));
      box(group, 0.06, 0.6, 0.06, 0, 0.65, 0, wood);
      const leaf = mat(colorHex, 0.88, 0);
      for (const [ox, oy, oz, r] of [[0, 1.05, 0, 0.3], [0.14, 0.85, 0.06, 0.22], [-0.14, 0.9, -0.05, 0.22]] as const) {
        const blob = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), leaf);
        blob.position.set(ox, oy, oz);
        group.add(blob);
      }
      break;
    }
    case 'poster': {
      const yCenter = 1.55;
      box(group, w, h, 0.04, 0, yCenter, 0, dark);
      box(group, w - 0.1, h - 0.1, 0.05, 0, yCenter, 0.005, main);
      box(group, w - 0.34, 0.12, 0.06, 0, yCenter + 0.2, 0.008, light);
      box(group, w - 0.42, 0.08, 0.06, 0, yCenter - 0.02, 0.008, dark);
      break;
    }
    case 'shower': {
      // Duschwanne, Fliesenwand, Duschkopf
      box(group, w, 0.12, d, 0, 0.06, 0, light);
      box(group, w, h - 0.1, 0.06, 0, h / 2, -d / 2 + 0.03, main);
      box(group, 0.06, h - 0.1, d, -w / 2 + 0.03, h / 2, 0, mat(0xb8c4cc, 0.3, 0.3));
      box(group, 0.06, h - 0.1, d, w / 2 - 0.03, h / 2, 0, mat(0xb8c4cc, 0.3, 0.3));
      cyl(group, 0.03, 0.03, 0.9, 0, h - 0.55, -d / 2 + 0.1, metal, 8);
      cyl(group, 0.14, 0.18, 0.08, 0, h - 0.15, -d / 2 + 0.22, metal, 12);
      box(group, 0.5, 1.0, 0.02, w / 2 - 0.08, 1.25, d / 2 - 0.06, mat(0xa8d8ea, 0.1, 0.1));
      break;
    }
    case 'sink': {
      // Waschbecken mit Spiegel
      box(group, w, h - 0.1, d * 0.8, 0, (h - 0.1) / 2, 0, main);
      box(group, w + 0.03, 0.06, d + 0.03, 0, h, 0, light);
      cyl(group, 0.03, 0.03, 0.18, 0, h + 0.12, -d * 0.3, metal, 8);
      box(group, w - 0.12, 0.02, d - 0.16, 0, h + 0.035, 0.02, mat(0x8a98a4, 0.25, 0.6));
      box(group, w * 0.7, 0.7, 0.03, 0, h + 0.55, -d / 2 + 0.02, mat(0xcfe6f2, 0.15, 0.5));
      break;
    }
    case 'fridge': {
      box(group, w, h, d, 0, h / 2, 0, main);
      box(group, w * 0.86, 0.03, d * 0.86, 0, h * 0.68, d * 0.08, dark);
      box(group, 0.04, 0.5, 0.05, w * 0.36, h * 0.78, d / 2 + 0.02, metal);
      box(group, 0.04, 0.25, 0.05, w * 0.36, h * 0.5, d / 2 + 0.02, metal);
      box(group, w * 0.82, 0.06, 0.02, 0, h - 0.1, d / 2 + 0.01, mat(0x9ad8ff, 0.3, 0.2));
      break;
    }
    case 'wardrobe': {
      box(group, w, h, d, 0, h / 2, 0, main);
      box(group, 0.02, h - 0.16, 0.03, 0, h / 2, d / 2 + 0.015, dark);
      for (const sx of [-1, 1]) {
        box(group, 0.04, 0.34, 0.05, sx * 0.1, h * 0.55, d / 2 + 0.03, metal);
      }
      box(group, w * 0.9, 0.04, 0.03, 0, h - 0.04, d / 2 + 0.01, dark);
      break;
    }
    case 'dresser': {
      box(group, w, h - 0.25, d, 0, (h - 0.25) / 2, 0, main);
      box(group, w + 0.04, 0.05, d + 0.04, 0, h - 0.225, 0, dark);
      box(group, w * 0.5, 0.5, 0.03, 0, h + 0.25, -d / 2 + 0.02, mat(0xcfe6f2, 0.15, 0.5));
      for (const sx of [-1, 1]) {
        box(group, 0.03, 0.22, 0.04, sx * 0.2, h * 0.42, d / 2 + 0.02, metal);
      }
      for (let i = 0; i < 3; i += 1) {
        box(group, w - 0.12, 0.02, 0.03, 0, 0.2 + i * 0.26, d / 2 + 0.01, dark);
      }
      break;
    }
    case 'kettle': {
      cyl(group, 0.12, 0.14, 0.24, 0, 0.14, 0, metal, 12);
      cyl(group, 0.06, 0.08, 0.06, 0, 0.29, 0, dark, 10);
      box(group, 0.08, 0.04, 0.12, 0.15, 0.16, 0, main);
      box(group, 0.2, 0.02, 0.2, 0, 0.01, 0, dark);
      break;
    }
    case 'coffeeMachine': {
      box(group, w, h * 0.42, d, 0, h * 0.21, 0, main);
      box(group, w * 0.9, h * 0.5, d * 0.5, 0, h * 0.68, -d * 0.2, dark);
      cyl(group, 0.07, 0.06, 0.16, 0, h * 0.42, d * 0.18, mat(0xf2f4f6, 0.3, 0.1), 12);
      box(group, 0.05, 0.05, 0.05, w * 0.3, h * 0.62, d * 0.2, metal);
      break;
    }
    case 'desk': {
      box(group, w, 0.06, d, 0, h - 0.03, 0, main);
      box(group, w * 0.42, h - 0.1, d - 0.12, -w * 0.24, (h - 0.1) / 2, 0, dark);
      for (const sz of [-1, 1]) {
        box(group, 0.07, h - 0.06, 0.07, w / 2 - 0.09, (h - 0.06) / 2, sz * (d / 2 - 0.08), dark);
      }
      // Laptop-Andeutung
      box(group, 0.42, 0.26, 0.03, w * 0.22, h + 0.16, -d * 0.16, mat(0x222831, 0.4, 0.2));
      box(group, 0.42, 0.02, 0.28, w * 0.22, h + 0.02, 0.0, mat(0x30363f, 0.5, 0.2));
      break;
    }
    case 'kitchen':
    default: {
      box(group, w, h - 0.08, d, 0, (h - 0.08) / 2, 0, main);
      box(group, w + 0.04, 0.06, d + 0.04, 0, h - 0.03, 0, dark);
      // Spüle + Kochfeld
      box(group, 0.56, 0.03, d - 0.18, -w * 0.24, h + 0.005, 0, metal);
      box(group, 0.56, 0.03, d - 0.2, w * 0.22, h + 0.005, 0, mat(0x14161a, 0.3, 0.4));
      for (const [px, pz] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]] as const) {
        cyl(group, 0.06, 0.06, 0.02, w * 0.22 + px, h + 0.02, pz, dark, 12);
      }
      // Griffe
      box(group, 0.28, 0.03, 0.03, -w * 0.28, h * 0.62, d / 2 + 0.015, metal);
      box(group, 0.28, 0.03, 0.03, w * 0.28, h * 0.62, d / 2 + 0.015, metal);
      // Oberschrank-Andeutung
      box(group, w, 0.06, d * 0.55, 0, h + 0.62, -d * 0.22, main);
      break;
    }
  }
  return group;
}

/** Baut die 3D-Gruppe für ein platziertes Möbelstück inklusive Farbe und Drehung. */
export function buildFurnitureFromItem(item: FurnitureItem): THREE.Group {
  const def = FURNITURE_BY_TYPE[item.type];
  const color = getFurnitureColor(def, item.color);
  const group = createFurnitureObject(item.type, color.hex);
  group.position.set(item.x, 0, item.z);
  group.rotation.y = item.rot;
  group.userData.furnitureId = item.id;
  group.userData.furnitureType = item.type;
  for (const child of group.children) child.userData.furnitureId = item.id;
  return group;
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) material.dispose();
    }
  });
}
