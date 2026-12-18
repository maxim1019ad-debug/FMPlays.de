import * as THREE from 'three';
import type { PlayerController } from '../player/PlayerController';

/** Hoehe ueber dem Boden, in der der Spieler am Absprungpunkt startet. */
export const PARACHUTE_LAUNCH_HEIGHT = 48;
const PAD_RADIUS = 1.9;
const COOLDOWN_SECONDS = 5;
const LAUNCH_DELAY = 0.35;

interface Pad {
  x: number;
  z: number;
  y: number;
  group: THREE.Group;
}

/**
 * Absprungpunkte (Helikopter-Plattformen) in der Stadt: Betritt der Spieler
 * zu Fuss die leuchtende Plattform, wird er fuer einen Fallschirm-Absprung
 * in die Hoehe gehoben. Der Schirm selbst wird mit G / Touch-Knopf geoeffnet.
 */
export class ParachuteLaunch {
  readonly group = new THREE.Group();
  private readonly pads: Pad[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private cooldown = 0;
  private pending: { x: number; y: number; z: number } | null = null;
  private pulse = 0;

  constructor(
    positions: ReadonlyArray<{ x: number; z: number }>,
    groundHeight: (x: number, z: number) => number,
  ) {
    this.group.name = 'ParachuteLaunch';
    const ringGeo = new THREE.CylinderGeometry(PAD_RADIUS, PAD_RADIUS, 0.08, 24);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x38d9ff,
      emissive: new THREE.Color(0x38d9ff),
      emissiveIntensity: 1.4,
      roughness: 0.4,
      transparent: true,
      opacity: 0.82,
    });
    const markerGeo = new THREE.ConeGeometry(0.32, 0.7, 4);
    const markerMat = new THREE.MeshStandardMaterial({
      color: 0xfff2a8,
      emissive: new THREE.Color(0xffd23f),
      emissiveIntensity: 2.2,
      roughness: 0.35,
    });
    this.geometries.push(ringGeo, markerGeo);
    this.materials.push(ringMat, markerMat);

    for (const pos of positions) {
      const y = groundHeight(pos.x, pos.z);
      const group = new THREE.Group();
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.04;
      ring.receiveShadow = true;
      group.add(ring);
      const marker = new THREE.Mesh(markerGeo, markerMat);
      marker.position.y = 1.7;
      marker.rotation.x = Math.PI;
      group.add(marker);
      group.position.set(pos.x, y + 0.02, pos.z);
      this.group.add(group);
      this.pads.push({ x: pos.x, z: pos.z, y, group });
    }
  }

  /** Pro Frame aufrufen. Gibt true zurueck, wenn gerade ein Absprung startet. */
  update(
    dt: number,
    player: { controller: PlayerController },
    onFoot: boolean,
    notify: ((text: string) => void) | null,
  ): boolean {
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.pulse += step;
    this.cooldown = Math.max(0, this.cooldown - step);
    if (this.pending) {
      // Kurze Verzoegerung, dann hebt der Helikopter den Spieler in die Hoehe.
      this.pendingStartDelay -= step;
      if (this.pendingStartDelay <= 0) {
        const target = this.pending;
        this.pending = null;
        player.controller.launchAirborne(target.x, target.y, target.z, player.controller.facingYaw);
        notify?.('Absprung! Fallschirm mit G (Handy: SCHIRM) öffnen');
        return true;
      }
      return false;
    }
    if (!onFoot || player.controller.dead) return false;
    for (const pad of this.pads) {
      pad.group.rotation.y = this.pulse * 0.6;
      const dx = player.controller.position.x - pad.x;
      const dz = player.controller.position.z - pad.z;
      if (dx * dx + dz * dz > PAD_RADIUS * PAD_RADIUS) continue;
      if (this.cooldown > 0) continue;
      if (player.controller.position.y > pad.y + 2.5) continue;
      this.cooldown = COOLDOWN_SECONDS;
      this.pending = { x: pad.x, y: pad.y + PARACHUTE_LAUNCH_HEIGHT, z: pad.z };
      this.pendingStartDelay = LAUNCH_DELAY;
      notify?.('Helikopter-Absprung! Gleich geht es in die Höhe …');
      return true;
    }
    return false;
  }

  private pendingStartDelay = 0;

  dispose(): void {
    this.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.pads.length = 0;
  }
}
