import * as THREE from 'three';
import { enableBloom } from '../gfx/Materials';
import type { MissionId } from './types';

const RING_RADIUS = 4;
const BEAM_HEIGHT = 16;
const START_MARKER_COUNT = 3;

export interface StartMarkerPosition {
  id: MissionId;
  x: number;
  z: number;
  y: number;
}

interface MarkerSlot {
  group: THREE.Group;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  phase: number;
  active: boolean;
}

/**
 * Leuchtende 3D-Marker für Missionsstarts und Checkpoints.
 * Alle Marker teilen sich Ring-/Säulen-Geometrie und wenige Materialien
 * (Bloom-Layer über enableBloom), damit keine Allokation im Frame entsteht.
 */
export class MissionMarkers {
  private readonly scene: THREE.Scene;
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;

  private readonly startMaterial: THREE.MeshBasicMaterial;
  private readonly startBeamMaterial: THREE.MeshBasicMaterial;
  private readonly checkpointMaterial: THREE.MeshBasicMaterial;
  private readonly checkpointBeamMaterial: THREE.MeshBasicMaterial;
  private readonly finishMaterial: THREE.MeshBasicMaterial;
  private readonly finishBeamMaterial: THREE.MeshBasicMaterial;

  private readonly startSlots: MarkerSlot[] = [];
  private readonly checkpointSlot: MarkerSlot;
  private readonly pulseMaterials: Array<{ material: THREE.MeshBasicMaterial; base: number }> = [];

  private checkpointVisible = false;
  private checkpointX = Number.NaN;
  private checkpointZ = Number.NaN;
  private checkpointY = Number.NaN;
  private checkpointFinish = false;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.ringGeometry = new THREE.TorusGeometry(RING_RADIUS, 0.22, 8, 40);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.16, 0.16, BEAM_HEIGHT, 8, 1, true);
    this.beamGeometry.translate(0, BEAM_HEIGHT / 2, 0);

    this.startMaterial = this.makeGlowMaterial(2.4, 1.75, 0.45);
    this.startBeamMaterial = this.makeBeamMaterial(1.8, 1.3, 0.3, 0.32);
    this.checkpointMaterial = this.makeGlowMaterial(0.55, 2.2, 2.8);
    this.checkpointBeamMaterial = this.makeBeamMaterial(0.4, 1.7, 2.2, 0.28);
    this.finishMaterial = this.makeGlowMaterial(1.2, 2.6, 0.85);
    this.finishBeamMaterial = this.makeBeamMaterial(0.9, 2.0, 0.6, 0.3);

    for (let i = 0; i < START_MARKER_COUNT; i += 1) {
      const slot = this.createSlot(this.startMaterial, this.startBeamMaterial, i * 1.7);
      slot.group.visible = false;
      this.startSlots.push(slot);
    }
    this.checkpointSlot = this.createSlot(this.checkpointMaterial, this.checkpointBeamMaterial, 0.6);
    this.checkpointSlot.group.visible = false;
  }

  private makeGlowMaterial(r: number, g: number, b: number): THREE.MeshBasicMaterial {
    const material = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    material.color.setRGB(r, g, b);
    this.pulseMaterials.push({ material, base: 1 });
    return material;
  }

  private makeBeamMaterial(r: number, g: number, b: number, opacity: number): THREE.MeshBasicMaterial {
    const material = new THREE.MeshBasicMaterial({
      toneMapped: false,
      fog: false,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    material.color.setRGB(r, g, b);
    this.pulseMaterials.push({ material, base: opacity });
    return material;
  }

  private createSlot(ringMaterial: THREE.Material, beamMaterial: THREE.Material, phase: number): MarkerSlot {
    const group = new THREE.Group();
    group.name = 'MissionMarker';
    const ring = new THREE.Mesh(this.ringGeometry, ringMaterial);
    ring.position.y = 0.12;
    enableBloom(ring);
    const beam = new THREE.Mesh(this.beamGeometry, beamMaterial);
    beam.position.y = 0.05;
    enableBloom(beam);
    group.add(ring, beam);
    this.scene.add(group);
    return { group, ring, beam, phase, active: false };
  }

  /** Setzt die drei Missionsstart-Marker (gelb). */
  setStarts(positions: readonly StartMarkerPosition[]): void {
    for (let i = 0; i < this.startSlots.length; i += 1) {
      const slot = this.startSlots[i]!;
      const pos = positions[i];
      if (!pos) {
        slot.group.visible = false;
        slot.active = false;
        continue;
      }
      slot.group.position.set(pos.x, pos.y, pos.z);
      slot.active = true;
    }
  }

  setStartsVisible(visible: boolean): void {
    for (let i = 0; i < this.startSlots.length; i += 1) {
      const slot = this.startSlots[i]!;
      slot.group.visible = visible && slot.active;
    }
  }

  /** Zeigt den aktuellen Checkpoint-/Ziel-Marker. */
  showCheckpoint(x: number, z: number, y: number, finish: boolean): void {
    if (
      this.checkpointVisible &&
      x === this.checkpointX &&
      z === this.checkpointZ &&
      y === this.checkpointY &&
      finish === this.checkpointFinish
    ) {
      return;
    }
    this.checkpointVisible = true;
    this.checkpointX = x;
    this.checkpointZ = z;
    this.checkpointY = y;
    this.checkpointFinish = finish;
    const slot = this.checkpointSlot;
    slot.group.position.set(x, y, z);
    slot.ring.material = finish ? this.finishMaterial : this.checkpointMaterial;
    slot.beam.material = finish ? this.finishBeamMaterial : this.checkpointBeamMaterial;
    slot.group.visible = true;
  }

  hideCheckpoint(): void {
    if (!this.checkpointVisible) return;
    this.checkpointVisible = false;
    this.checkpointSlot.group.visible = false;
  }

  /** Puls-Animation (nur Skalierung/Opazität, keine Allokation). */
  update(elapsedSec: number): void {
    if (this.disposed) return;
    for (let i = 0; i < this.startSlots.length; i += 1) {
      const slot = this.startSlots[i]!;
      if (!slot.group.visible) continue;
      this.pulseSlot(slot, elapsedSec);
    }
    if (this.checkpointSlot.group.visible) this.pulseSlot(this.checkpointSlot, elapsedSec);
    for (let i = 0; i < this.pulseMaterials.length; i += 1) {
      const entry = this.pulseMaterials[i]!;
      if (entry.base > 1) continue;
      entry.material.opacity = entry.base + Math.sin(elapsedSec * 2.6) * 0.08;
    }
  }

  private pulseSlot(slot: MarkerSlot, elapsedSec: number): void {
    const wave = Math.sin(elapsedSec * 3 + slot.phase);
    const scale = 1 + wave * 0.06;
    slot.ring.scale.set(scale, 1, scale);
    slot.ring.position.y = 0.12 + wave * 0.05;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.startSlots.length; i += 1) {
      this.startSlots[i]!.group.removeFromParent();
    }
    this.startSlots.length = 0;
    this.checkpointSlot.group.removeFromParent();
    this.ringGeometry.dispose();
    this.beamGeometry.dispose();
    this.startMaterial.dispose();
    this.startBeamMaterial.dispose();
    this.checkpointMaterial.dispose();
    this.checkpointBeamMaterial.dispose();
    this.finishMaterial.dispose();
    this.finishBeamMaterial.dispose();
  }
}
