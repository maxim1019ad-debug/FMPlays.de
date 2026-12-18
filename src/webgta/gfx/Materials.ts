import * as THREE from 'three';
import { clamp } from './noise';

/**
 * Material-Baukasten für Web GTA: Autolack (Clearcoat), leuchtende Materialien (> 1 für Bloom)
 * und der Bloom-Layer-Helfer. Andere Module (Fahrzeuge, Waffen, Stadt) können diese Helfer
 * direkt importieren.
 */

/**
 * Szene-Layer für selektiven Bloom. Nur Objekte auf diesem Layer landen im Bloom-Pass
 * (Laternen, Scheinwerfer, Bremslichter, Sirenen, Neon, Mündungsfeuer, Funken).
 * Die Objekte bleiben zusätzlich auf Layer 0, damit man sie normal sieht.
 */
export const BLOOM_LAYER = 1;

/** Ab dieser Emissive-Intensität leuchtet ein Material sichtbar im Bloom. */
export const BLOOM_EMISSIVE_THRESHOLD = 1.25;

/** Setzt ein Objekt zusätzlich auf den Bloom-Layer (Layer 0 bleibt erhalten). */
export function enableBloom<T extends THREE.Object3D>(object: T): T {
  object.layers.enable(BLOOM_LAYER);
  return object;
}

export interface CarPaintOptions {
  /** Basislackfarbe. */
  color: THREE.ColorRepresentation;
  /** Metallic-Anteil des Basislacks (0 = Uni-Lack, 0.3–0.6 = Metallic). */
  metalness?: number;
  /** Rauheit des Basislacks. */
  roughness?: number;
  /** Klarlack-Stärke, Standard 1.0. */
  clearcoat?: number;
  /** Klarlack-Rauheit, wird auf 0.03–0.1 begrenzt (Standard 0.05). */
  clearcoatRoughness?: number;
  /** Reflexionsstärke der Umgebung (HDRI). */
  envMapIntensity?: number;
  /** Optionaler Flakes-/Metallic-Look über Sheen. */
  sheen?: number;
  sheenColor?: THREE.ColorRepresentation;
  side?: THREE.Side;
}

/**
 * Autolack: MeshPhysicalMaterial mit klarem Klarlack (clearcoat 1.0, clearcoatRoughness 0.03–0.1).
 * Braucht eine Umgebungskarte (`scene.environment`), damit der Lack echte HDRI-Reflexionen zeigt.
 */
export function createCarPaintMaterial(options: CarPaintOptions): THREE.MeshPhysicalMaterial {
  const clearcoatRoughness = clamp(options.clearcoatRoughness ?? 0.05, 0.03, 0.1);
  return new THREE.MeshPhysicalMaterial({
    color: options.color,
    metalness: options.metalness ?? 0.35,
    roughness: options.roughness ?? 0.34,
    clearcoat: clamp(options.clearcoat ?? 1, 0, 1),
    clearcoatRoughness,
    envMapIntensity: options.envMapIntensity ?? 1.15,
    sheen: options.sheen ?? 0,
    sheenColor: options.sheenColor ?? 0xffffff,
    sheenRoughness: 0.4,
    side: options.side ?? THREE.FrontSide,
  });
}

export interface EmissiveMaterialOptions {
  color?: THREE.ColorRepresentation;
  /** Emissionsintensität; Werte über 1 leuchten im Bloom. Standard 2.4. */
  intensity?: number;
  roughness?: number;
  metalness?: number;
  map?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  depthWrite?: boolean;
}

/**
 * Leuchtendes Standard-Material: emissiveIntensity > 1, damit nur dieses Objekt bloomt.
 * Das Mesh zusätzlich mit `enableBloom(mesh)` auf den Bloom-Layer legen.
 */
export function createEmissiveMaterial(options: EmissiveMaterialOptions = {}): THREE.MeshStandardMaterial {
  const intensity = Math.max(BLOOM_EMISSIVE_THRESHOLD, options.intensity ?? 2.4);
  const color = new THREE.Color(options.color ?? 0xffffff);
  return new THREE.MeshStandardMaterial({
    color: color.clone().multiplyScalar(0.08),
    roughness: options.roughness ?? 0.35,
    metalness: options.metalness ?? 0,
    map: options.map ?? null,
    emissive: color,
    emissiveIntensity: intensity,
    emissiveMap: options.emissiveMap ?? null,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    depthWrite: options.depthWrite ?? true,
  });
}

/** Glas für Fenster, Scheiben, Visiere: reflektiert die HDRI-Umgebung. */
export function createGlassMaterial(
  color: THREE.ColorRepresentation = 0x9fc4e8,
  opacity = 0.35,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: 0.05,
    transmission: 0.65,
    transparent: true,
    opacity,
    envMapIntensity: 1.4,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    depthWrite: false,
  });
}
