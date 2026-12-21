import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getGroundHeight } from '../world/cityPlan';

/**
 * Windbewegte Fahnen an der Strandpromenade: EIN gemeinsames Fahnen-Mesh (1 Draw Call)
 * plus EIN Mast-Mesh. Die Fahnen schwingen im Vertex-Shader mit der Windstärke aus dem
 * Wetter (0 = Windstille, 1 = Sturm). Kein Render-Target, keine Textur, kein Physik-Update.
 */

const POLE_HEIGHT = 6.4;
const FLAG_WIDTH = 2.4;
const FLAG_HEIGHT = 1.3;
const FLAG_TOP = 5.15;

const FLAG_SPOTS: ReadonlyArray<{ x: number; z: number; color: number }> = [
  { x: -418, z: 653, color: 0x35d7ff },
  { x: -300, z: 653, color: 0xff5fd2 },
  { x: -182, z: 653, color: 0xffc76b },
  { x: -64, z: 653, color: 0x5cffa8 },
  { x: 54, z: 653, color: 0xff5fd2 },
  { x: 172, z: 653, color: 0x35d7ff },
  { x: 290, z: 653, color: 0xffc76b },
  { x: 408, z: 653, color: 0x5cffa8 },
];

export class WindFlags {
  readonly root = new THREE.Group();

  private readonly flagsMesh: THREE.Mesh | null = null;
  private readonly polesMesh: THREE.Mesh | null = null;
  private readonly flagMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly poleGeometry: THREE.BufferGeometry | null = null;
  private readonly flagGeometry: THREE.BufferGeometry | null = null;
  private readonly poleMaterial: THREE.MeshStandardMaterial | null = null;
  private readonly uniforms = {
    time: { value: 0 },
    strength: { value: 0.2 },
  };
  private disposed = false;

  constructor() {
    this.root.name = 'WindFlags';
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const tips: number[] = [];
    const indices: number[] = [];
    const color = new THREE.Color();
    let vertexBase = 0;

    for (const spot of FLAG_SPOTS) {
      const ground = getGroundHeight(spot.x, spot.z);
      const yTop = ground + FLAG_TOP;
      const yBottom = yTop - FLAG_HEIGHT;
      const x0 = spot.x + 0.06;
      const x1 = x0 + FLAG_WIDTH;
      color.setHex(spot.color, THREE.SRGBColorSpace);
      // 4 Ecken: links unten, rechts unten, rechts oben, links oben (CCW von +Z gesehen).
      const corners: Array<[number, number, number]> = [
        [x0, yBottom, 0],
        [x1, yBottom, 1],
        [x1, yTop, 1],
        [x0, yTop, 0],
      ];
      for (const [cx, cy, tip] of corners) {
        positions.push(cx, cy, spot.z);
        normals.push(0, 0, 1);
        colors.push(color.r, color.g, color.b);
        tips.push(tip);
      }
      indices.push(vertexBase, vertexBase + 1, vertexBase + 2, vertexBase, vertexBase + 2, vertexBase + 3);
      vertexBase += 4;
    }

    const flagGeometry = new THREE.BufferGeometry();
    flagGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    flagGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    flagGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    flagGeometry.setAttribute('aTip', new THREE.Float32BufferAttribute(tips, 1));
    flagGeometry.setIndex(indices);
    flagGeometry.computeBoundingSphere();
    this.flagGeometry = flagGeometry;

    const flagMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
    });
    flagMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.uniforms.time;
      shader.uniforms.uWindStrength = this.uniforms.strength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute float aTip;\nuniform float uWindTime;\nuniform float uWindStrength;',
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
{
  float wave = sin(aTip * 5.6 - uWindTime * (3.0 + uWindStrength * 1.6) + position.x * 0.11);
  float flap = sin(aTip * 2.4 - uWindTime * 2.1 + position.z * 0.07) * 0.35;
  float tip = aTip * aTip;
  transformed.z += (wave + flap) * tip * (0.32 + uWindStrength * 0.72);
  transformed.y += cos(aTip * 4.2 - uWindTime * 2.6) * tip * 0.16 * (0.4 + uWindStrength);
  transformed.x -= tip * (0.08 + 0.06 * abs(wave)) * uWindStrength;
}`,
        );
    };
    flagMaterial.customProgramCacheKey = () => 'webgta-flag-v1';
    this.flagMaterial = flagMaterial;
    this.flagsMesh = new THREE.Mesh(flagGeometry, flagMaterial);
    this.flagsMesh.name = 'WindFahnen';
    this.flagsMesh.frustumCulled = false;
    this.flagsMesh.castShadow = false;
    this.flagsMesh.receiveShadow = true;
    this.root.add(this.flagsMesh);

    const poleParts: THREE.BufferGeometry[] = [];
    for (const spot of FLAG_SPOTS) {
      const ground = getGroundHeight(spot.x, spot.z);
      const pole = new THREE.CylinderGeometry(0.05, 0.08, POLE_HEIGHT, 6, 1, false);
      pole.translate(spot.x, ground + POLE_HEIGHT * 0.5, spot.z);
      const knob = new THREE.SphereGeometry(0.12, 6, 4);
      knob.translate(spot.x, ground + POLE_HEIGHT, spot.z);
      poleParts.push(pole, knob);
    }
    const poleGeometry = mergeGeometries(poleParts, false);
    for (const part of poleParts) part.dispose();
    if (poleGeometry) {
      poleGeometry.computeBoundingSphere();
      this.poleGeometry = poleGeometry;
      this.poleMaterial = new THREE.MeshStandardMaterial({ color: 0xc8d0d8, roughness: 0.38, metalness: 0.65 });
      this.polesMesh = new THREE.Mesh(poleGeometry, this.poleMaterial);
      this.polesMesh.name = 'WindFahnenMasten';
      this.polesMesh.castShadow = false;
      this.polesMesh.receiveShadow = false;
      this.root.add(this.polesMesh);
    }
  }

  /** Windstärke 0..1 und Spielzeit setzen (Fahnen schwingen nur, wenn das Spiel läuft). */
  update(elapsedSeconds: number, wind: number): void {
    if (this.disposed) return;
    this.uniforms.time.value = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0;
    const w = Number.isFinite(wind) ? Math.max(0, Math.min(1, wind)) : 0.2;
    this.uniforms.strength.value = w;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.flagGeometry?.dispose();
    this.poleGeometry?.dispose();
    this.flagMaterial?.dispose();
    this.poleMaterial?.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
