import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { enableBloom } from '../gfx/Materials';
import type { PlayerController } from './PlayerController';

interface MedSlot {
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnTimer: number;
}

const PICKUP_RADIUS = 1.5;
const RESPAWN_SECONDS = 40;

/**
 * Aufsammelbare Medkits in der Stadt (Klinik, Tankstellen, Hinterhoefe):
 * weisse Kiste mit rotem Kreuz, die sich langsam dreht. Laeuft der Spieler
 * hinein und hat Platz im Inventar, wird ein Medkit eingesammelt.
 */
export class MedPacks {
  readonly group = new THREE.Group();
  private readonly slots: MedSlot[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private spin = 0;

  constructor(
    positions: ReadonlyArray<{ x: number; z: number }>,
    groundHeight: (x: number, z: number) => number,
  ) {
    this.group.name = 'MedPacks';
    const boxGeo = new THREE.BoxGeometry(0.46, 0.34, 0.34);
    const bandGeo = new THREE.BoxGeometry(0.48, 0.12, 0.36);
    const crossGeo = new THREE.BoxGeometry(0.48, 0.09, 0.36);
    const baseGeo = new THREE.BoxGeometry(0.5, 0.05, 0.38);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xf2f5f7, roughness: 0.6, metalness: 0.15 });
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xd81f3a,
      emissive: new THREE.Color(0xff2d4d),
      emissiveIntensity: 1.4,
      roughness: 0.45,
    });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.5, metalness: 0.5 });
    this.geometries.push(boxGeo, bandGeo, crossGeo, baseGeo);
    this.materials.push(boxMat, redMat, baseMat);

    for (const pos of positions) {
      const y = groundHeight(pos.x, pos.z);
      const group = new THREE.Group();
      const box = new THREE.Mesh(boxGeo, boxMat);
      box.position.y = 0.32;
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);
      const bandH = enableBloom(new THREE.Mesh(crossGeo, redMat));
      bandH.position.y = 0.32;
      bandH.position.z = 0.16;
      group.add(bandH);
      const bandV = new THREE.Mesh(bandGeo, redMat);
      bandV.rotation.z = Math.PI / 2;
      bandV.position.set(0.16, 0.32, 0.01);
      group.add(bandV);
      const crossV = new THREE.Mesh(crossGeo, redMat);
      crossV.rotation.z = Math.PI / 2;
      crossV.scale.set(1, 1, 0.34);
      crossV.position.set(0, 0.32, 0.17);
      group.add(crossV);
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.05;
      base.receiveShadow = true;
      group.add(base);
      group.position.set(pos.x, y, pos.z);
      this.group.add(group);
      this.slots.push({ group, x: pos.x, y, z: pos.z, active: true, respawnTimer: 0 });
    }
  }

  get activeCount(): number {
    let count = 0;
    for (const slot of this.slots) if (slot.active) count += 1;
    return count;
  }

  update(
    dt: number,
    player: PlayerController,
    bus: EventBus<WebGtaEvents> | null,
    audio: AudioEngine | null,
    touch: (label: string) => void,
  ): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.spin += step * 1.4;
    const px = player.position.x;
    const py = player.position.y;
    const pz = player.position.z;
    const radiusSq = PICKUP_RADIUS * PICKUP_RADIUS;

    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i]!;
      if (!slot.active) {
        slot.respawnTimer -= step;
        if (slot.respawnTimer <= 0) {
          slot.active = true;
          slot.group.visible = true;
        }
        continue;
      }
      slot.group.rotation.y = this.spin + i * 0.6;
      slot.group.position.y = slot.y + Math.sin(this.spin * 1.5 + i) * 0.05 + 0.08;

      if (player.dead) continue;
      const dx = px - slot.x;
      const dy = py - slot.y;
      const dz = pz - slot.z;
      if (dx * dx + dz * dz > radiusSq || Math.abs(dy) > 2.0) continue;
      if (!player.addMedkit(1)) continue;

      slot.active = false;
      slot.respawnTimer = RESPAWN_SECONDS;
      slot.group.visible = false;
      audio?.playPickup();
      const label = 'Medkit eingesammelt [M]';
      bus?.emit('onPickup', { kind: 'health', amount: 1, label });
      touch(label);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.slots.length = 0;
  }
}
