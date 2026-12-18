import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VehicleSpec } from './vehicleData';

export type WheelKey = 'fl' | 'fr' | 'rl' | 'rr';

export interface WheelMeta {
  key: WheelKey;
  nodeName: string;
  /** Drehzentrum in unskalierten Modell-Koordinaten. */
  pivot: THREE.Vector3;
  /** Lokale Position des Rad-Knotens relativ zum Drehzentrum. */
  nodeOffset: THREE.Vector3;
  /** Radradius in skalierten Metern. */
  radius: number;
}

export interface VehicleTemplate {
  key: string;
  /** Skalierungsfaktor, damit das Modell die Ziel-Länge des Fahrzeugs erreicht. */
  scale: number;
  /** Verschiebung, damit die Reifen unten (y = 0) und die Mitte bei x/z = 0 liegen. */
  offset: THREE.Vector3;
  source: THREE.Group;
  wheels: WheelMeta[];
  bodyNodeNames: string[];
  windowNodeNames: string[];
  /** Knoten, die ausgeblendet werden (eigene Lichtbalken/Dachschilder ersetzen sie). */
  hideNodeNames: string[];
  /** Maße in skalierten Metern. */
  width: number;
  height: number;
  length: number;
}

function materialName(mesh: THREE.Mesh): string {
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  return material?.name ?? '';
}

function isHiddenNode(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.includes('lightbar') || lower.includes('roof_sign') || lower.includes('roofsign');
}

/**
 * Lädt CC0-GLB-Fahrzeuge einmalig, normalisiert sie (Länge, Standhöhe, Mitte)
 * und ermittelt Radzentren, Radradius und Karosserie-/Scheiben-Knoten.
 * Schlägt das Laden fehl, bleibt das Template null und die Fahrzeuge werden prozedural gebaut.
 */
/** 1×1 weiße PNG als Data-URL: fängt die fehlende Kenney-Car-Kit-Textur ohne Netz-Fehler ab. */
const BLANK_TEXTURE_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nXcAAAAASUVORK5CYII=';

export class VehicleTemplateCache {
  private readonly loader: GLTFLoader;
  private readonly templates = new Map<string, VehicleTemplate>();
  private readonly pending = new Map<string, Promise<VehicleTemplate | null>>();

  /** Cache-Schlüssel: gleiche GLB-Datei kann mit anderer Ziellänge genutzt werden (z. B. Motorrad). */
  private keyFor(url: string, spec: VehicleSpec): string {
    const hidden = spec.hideNodes && spec.hideNodes.length > 0 ? `|${spec.hideNodes.join(',')}` : '';
    return `${url}|${spec.length}${hidden}`;
  }

  constructor() {
    // Die Kenney-Fahrzeug-GLBs verweisen auf eine externe Textures/colormap.png, die nicht
    // im Repo liegt. Statt einer fehlgeschlagenen Anfrage (Konsole/Warnung) eine leere Textur
    // liefern; loadInternal entfernt die Map danach, damit die Lackfarbe der Spec erhalten bleibt.
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => (url.endsWith('Textures/colormap.png') ? BLANK_TEXTURE_URL : url));
    this.loader = new GLTFLoader(manager);
  }

  get(url: string): VehicleTemplate | null {
    return this.templates.get(url) ?? null;
  }

  load(url: string, spec: VehicleSpec): Promise<VehicleTemplate | null> {
    const key = this.keyFor(url, spec);
    const existing = this.templates.get(key);
    if (existing) return Promise.resolve(existing);
    const running = this.pending.get(key);
    if (running) return running;
    const task = this.loadInternal(url, spec)
      .then((template) => {
        if (template) this.templates.set(key, template);
        this.pending.delete(key);
        return template;
      })
      .catch((error: unknown) => {
        console.warn(`[WebGTA] Fahrzeugmodell ${url} konnte nicht geladen werden, nutze prozeduralen Bau.`, error);
        this.pending.delete(key);
        return null;
      });
    this.pending.set(key, task);
    return task;
  }

  private async loadInternal(url: string, spec: VehicleSpec): Promise<VehicleTemplate | null> {
    const gltf = await this.loader.loadAsync(url);
    const source = gltf.scene;
    // Eigene, nicht benötigte Modellteile ausblenden (z. B. eingebauter Auflieger des Sattelzugs).
    if (spec.hideNodes && spec.hideNodes.length > 0) {
      const hidden = spec.hideNodes.map((name) => name.toLowerCase());
      const toRemove: THREE.Object3D[] = [];
      source.traverse((object) => {
        const lower = object.name.toLowerCase();
        if (hidden.some((name) => lower === name || lower.startsWith(name))) toRemove.push(object);
      });
      for (const object of toRemove) object.parent?.remove(object);
    }
    source.updateMatrixWorld(true);
    // Ersatz-Textur der Kenney-Modelle wieder entfernen (Aussehen bleibt die einfarbige Lackierung).
    source.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (
          material instanceof THREE.MeshStandardMaterial &&
          material.map &&
          (material.map.name === 'colormap' || material.map.source.data === null || material.map.source.data === undefined || material.map.image === undefined)
        ) {
          material.map = null;
          material.needsUpdate = true;
        }
      }
    });

    const bounds = new THREE.Box3().setFromObject(source);
    const size = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.z) || size.z <= 0.01) return null;

    const scale = spec.length / size.z;
    const center = bounds.getCenter(new THREE.Vector3());
    const offset = new THREE.Vector3(-center.x * scale, -bounds.min.y * scale, -center.z * scale);

    // Radknoten finden und Drehzentren (unskaliert) bestimmen.
    const wheelNodes: { name: string; object: THREE.Object3D; box: THREE.Box3 }[] = [];
    source.traverse((object) => {
      const lower = object.name.toLowerCase();
      if (object instanceof THREE.Mesh && (lower.includes('wheel') || lower.includes('tire') || lower.includes('tyre'))) {
        if (lower.includes('spare')) return;
        // Nur den obersten Radknoten nehmen (nicht zusätzlich Reifen-Meshes darunter).
        let parent = object.parent;
        let nested = false;
        while (parent && parent !== source) {
          const pn = parent.name.toLowerCase();
          if (pn.includes('wheel') || pn.includes('tire') || pn.includes('tyre')) {
            nested = true;
            break;
          }
          parent = parent.parent;
        }
        if (nested) return;
        const box = new THREE.Box3().setFromObject(object);
        wheelNodes.push({ name: object.name, object, box });
      }
    });

    const wheels: WheelMeta[] = [];
    const centerX = center.x;
    const centerZ = center.z;
    for (const entry of wheelNodes) {
      const wc = entry.box.getCenter(new THREE.Vector3());
      const dx = wc.x - centerX;
      const dz = wc.z - centerZ;
      const key: WheelKey = dz > 0 ? (dx >= 0 ? 'fl' : 'fr') : dx >= 0 ? 'rl' : 'rr';
      if (wheels.some((w) => w.key === key)) continue;
      const boxSize = entry.box.getSize(new THREE.Vector3());
      const nodeOffset = entry.object.position.clone().sub(wc);
      wheels.push({
        key,
        nodeName: entry.name,
        pivot: wc,
        nodeOffset,
        radius: Math.max(0.2, (boxSize.y / 2) * scale),
      });
    }

    // Karosserie- und Scheiben-Knoten anhand von Name/Material erkennen.
    const bodyNodeNames: string[] = [];
    const windowNodeNames: string[] = [];
    const hideNodeNames: string[] = [];
    source.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const name = object.name;
      const lower = name.toLowerCase();
      const mat = materialName(object).toLowerCase();
      if (isHiddenNode(lower) || isHiddenNode(mat)) {
        hideNodeNames.push(name);
        return;
      }
      if (lower.includes('window') || lower.includes('glass') || mat.includes('window') || mat.includes('glass')) {
        windowNodeNames.push(name);
      } else if (lower.includes('_body') || lower === 'body' || mat.includes('body')) {
        bodyNodeNames.push(name);
      }
    });

    return {
      key: url,
      scale,
      offset,
      source,
      wheels,
      bodyNodeNames,
      windowNodeNames,
      hideNodeNames,
      width: size.x * scale,
      height: size.y * scale,
      length: size.z * scale,
    };
  }
}
