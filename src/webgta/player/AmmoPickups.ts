import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { enableBloom } from '../gfx/Materials';
import type { PlayerController } from './PlayerController';
import { WEAPON_ORDER, isGun } from './playerConfig';
import type { CombatSystem } from './CombatSystem';

interface PickupSlot {
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnTimer: number;
}

const PICKUP_RADIUS = 1.45;
const RESPAWN_SECONDS = 24;

/**
 * Munitions-Pickups in der Welt: leuchtende Kisten, die sich langsam drehen.
 * Läuft der Spieler hinein, füllt sich die Reserve aller Schusswaffen auf.
 * Nach dem Einsammeln erscheint die Kiste nach einiger Zeit wieder.
 */
export class AmmoPickups {
  readonly group = new THREE.Group();
  private readonly slots: PickupSlot[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private spin = 0;

  constructor(positions: ReadonlyArray<{ x: number; y: number; z: number }>) {
    this.group.name = 'AmmoPickups';
    const boxGeo = new THREE.BoxGeometry(0.55, 0.36, 0.38);
    const stripeGeo = new THREE.BoxGeometry(0.57, 0.09, 0.4);
    const baseGeo = new THREE.BoxGeometry(0.6, 0.05, 0.43);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x2f3a28, roughness: 0.65, metalness: 0.35 });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0x2b3a22,
      emissive: new THREE.Color(0x8dff5a),
      emissiveIntensity: 2.2,
      roughness: 0.4,
    });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.5, metalness: 0.5 });
    this.geometries.push(boxGeo, stripeGeo, baseGeo);
    this.materials.push(boxMat, stripeMat, baseMat);

    for (const pos of positions) {
      const group = new THREE.Group();
      const box = new THREE.Mesh(boxGeo, boxMat);
      box.position.y = 0.26;
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);
      const stripe = enableBloom(new THREE.Mesh(stripeGeo, stripeMat));
      stripe.position.y = 0.27;
      group.add(stripe);
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.05;
      base.receiveShadow = true;
      group.add(base);
      group.position.set(pos.x, pos.y, pos.z);
      this.group.add(group);
      this.slots.push({ group, x: pos.x, y: pos.y, z: pos.z, active: true, respawnTimer: 0 });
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
    combat: CombatSystem,
    bus: EventBus<WebGtaEvents> | null,
    audio: AudioEngine | null,
    touch: (kind: 'ammo', label: string) => void,
  ): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.spin += step * 1.6;
    const px = player.position.x;
    const py = player.position.y;
    const pz = player.position.z;
    const pickupRadiusSq = PICKUP_RADIUS * PICKUP_RADIUS;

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
      slot.group.rotation.y = this.spin + i * 0.7;
      slot.group.position.y = slot.y + Math.sin(this.spin * 1.3 + i) * 0.04 + 0.06;

      if (player.dead) continue;
      const dx = px - slot.x;
      const dy = py - slot.y;
      const dz = pz - slot.z;
      if (dx * dx + dz * dz > pickupRadiusSq || Math.abs(dy) > 1.8) continue;
      if (!combat.addAllAmmo()) continue;

      slot.active = false;
      slot.respawnTimer = RESPAWN_SECONDS;
      slot.group.visible = false;
      audio?.playPickup();
      const label = WEAPON_ORDER.filter(isGun).length > 0 ? 'Munition eingesammelt' : 'Munition';
      bus?.emit('onPickup', { kind: 'ammo', amount: 1, label });
      touch('ammo', label);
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
