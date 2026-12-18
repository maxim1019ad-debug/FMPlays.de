import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { Vec3Like, WebGtaEvents } from '../core/events';

export type DamageTargetKind = 'npc' | 'vehicle' | 'prop';

export interface DamageInfo {
  targetId: string;
  targetKind: DamageTargetKind;
  amount: number;
  health: number;
  sourceId: string;
  position: Vec3Like;
  /** Trefferrichtung (falls vorhanden). */
  direction?: Vec3Like;
  /** true, wenn der Treffer das Ziel gerade ausgeschaltet hat. */
  killed: boolean;
}

/**
 * Ziel, das von Waffen getroffen werden kann. NPCs, Polizei und Fahrzeuge aus anderen
 * Modulen registrieren sich über `TargetRegistry.register()` mit Mittelpunkt + Trefferradius.
 * Der Eigentümer aktualisiert `center` (und `radius`/`alive`/`health`) pro Tick.
 * Optional können zusätzlich echte Meshes für präzise Raycast-Treffer hinterlegt werden.
 */
export interface DamageTarget {
  id: string;
  kind: DamageTargetKind;
  health: number;
  maxHealth: number;
  alive: boolean;
  /** Weltkoordinaten des Trefferkörpers (Mitte). */
  center: THREE.Vector3;
  /** Kugelradius für den günstigen Strahlentest. */
  radius: number;
  /** Optionaler Kopfbereich (Kopftreffer, nur NPCs). */
  headCenter?: THREE.Vector3;
  headRadius?: number;
  /** Optional: echte Meshes für präzise Treffer statt Kugel. */
  hitboxes?: THREE.Object3D[];
  /** Wird bei jedem Treffer aufgerufen (z. B. für Ragdoll, Aufmerksamkeit, Fahndung). */
  onDamage?: (info: DamageInfo) => void;
  /** false = Treffer nur über Meshes statt Kugel (z. B. großes Fahrzeug). */
  useSphere?: boolean;
  /** Blickrichtung des Ziels in Radiant (für Stealth-Takedown von hinten). */
  facingYaw?: number;
  /** true = Ziel ist alarmiert (Stealth-Takedown dann nicht möglich). */
  aware?: boolean;
}

export interface TargetHit {
  target: DamageTarget;
  t: number;
  headshot: boolean;
}

/**
 * Zentrale Trefferliste + gemeinsame Schadensschnittstelle.
 * Jeder Schaden (durch Waffen, Explosionen, Fahrzeuge, Polizei) läuft über `applyDamage`
 * und wird als `onDamage`-Event auf dem EventBus veröffentlicht.
 */
export class TargetRegistry {
  private readonly targets: DamageTarget[] = [];
  private readonly bus: EventBus<WebGtaEvents> | null;
  private readonly raycaster: THREE.Raycaster | null = null;

  constructor(bus: EventBus<WebGtaEvents> | null = null) {
    this.bus = bus;
  }

  get count(): number {
    return this.targets.length;
  }

  register(target: DamageTarget): () => void {
    if (!this.targets.includes(target)) this.targets.push(target);
    return () => this.unregister(target.id);
  }

  unregister(id: string): void {
    const index = this.targets.findIndex((entry) => entry.id === id);
    if (index >= 0) this.targets.splice(index, 1);
  }

  get(id: string): DamageTarget | null {
    return this.targets.find((entry) => entry.id === id) ?? null;
  }

  /** Nur lesende Sicht auf alle registrierten Ziele (z. B. für die Zielhilfe). */
  getTargets(): readonly DamageTarget[] {
    return this.targets;
  }

  clear(): void {
    this.targets.length = 0;
  }

  /**
   * Findet den nächsten getroffenen Gegner entlang des Strahls (Richtung normalisiert).
   * Nutzt Kugeltests (allokationsfrei) und, wenn `raycaster` übergeben wird, optionale Meshes.
   */
  raycast(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxT: number,
  ): TargetHit | null {
    let best: DamageTarget | null = null;
    let bestT = maxT;
    let bestHead = false;

    for (let i = 0; i < this.targets.length; i += 1) {
      const target = this.targets[i]!;
      if (!target.alive) continue;
      if (target.useSphere === false) continue;
      const c = target.center;
      const r = target.radius;
      // Grober Distanzfilter, bevor die Kugelgleichung läuft.
      const mx = ox - c.x;
      const my = oy - c.y;
      const mz = oz - c.z;
      const b = mx * dx + my * dy + mz * dz;
      const cTerm = mx * mx + my * my + mz * mz - r * r;
      if (cTerm > 0 && b > 0) continue;
      const disc = b * b - cTerm;
      if (disc < 0) continue;
      let t = -b - Math.sqrt(disc);
      if (t < 0) t = 0;
      if (t >= bestT) continue;

      let headshot = false;
      if (target.headCenter && target.headRadius && target.headRadius > 0) {
        const hc = target.headCenter;
        const hx = ox - hc.x;
        const hy = oy - hc.y;
        const hz = oz - hc.z;
        const hb = hx * dx + hy * dy + hz * dz;
        const hcTerm = hx * hx + hy * hy + hz * hz - target.headRadius * target.headRadius;
        const hDisc = hb * hb - hcTerm;
        if (hcTerm <= 0 || hb <= 0) {
          if (hDisc >= 0) {
            let ht = -hb - Math.sqrt(hDisc);
            if (ht < 0) ht = 0;
            if (ht < bestT + 0.05) {
              headshot = true;
              t = Math.min(t, ht);
            }
          }
        }
      }

      best = target;
      bestT = t;
      bestHead = headshot;
    }

    // Optionale Mesh-Treffer (präzise, aber teurer) – nur wenn Meshes registriert sind.
    if (this.raycaster && this.hasHitboxMeshes()) {
      this.raycaster.set(this.tmpOrigin.set(ox, oy, oz), this.tmpDir.set(dx, dy, dz));
      this.raycaster.near = 0;
      this.raycaster.far = bestT;
      const meshes: THREE.Object3D[] = [];
      for (const target of this.targets) {
        if (!target.alive || !target.hitboxes) continue;
        for (const mesh of target.hitboxes) meshes.push(mesh);
      }
      if (meshes.length > 0) {
        const hits = this.raycaster.intersectObjects(meshes, false);
        const first = hits[0];
        if (first) {
          for (const target of this.targets) {
            if (!target.alive || !target.hitboxes) continue;
            if (target.hitboxes.includes(first.object)) {
              best = target;
              bestT = first.distance;
              bestHead = false;
              break;
            }
          }
        }
      }
    }

    if (!best) return null;
    return { target: best, t: bestT, headshot: bestHead };
  }

  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  private hasHitboxMeshes(): boolean {
    for (let i = 0; i < this.targets.length; i += 1) {
      const target = this.targets[i]!;
      if (target.alive && target.hitboxes && target.hitboxes.length > 0) return true;
    }
    return false;
  }

  /**
   * Gemeinsame Schadensschnittstelle. Zieht Gesundheit ab, markiert das Ziel als
   * ausgeschaltet und sendet `onDamage` auf dem EventBus.
   */
  applyDamage(
    targetId: string,
    amount: number,
    sourceId: string,
    position: Vec3Like,
    direction?: Vec3Like,
  ): DamageInfo | null {
    const target = this.get(targetId);
    if (!target || !target.alive || !Number.isFinite(amount) || amount <= 0) return null;
    const dealt = Math.min(target.health, amount);
    target.health = Math.max(0, target.health - amount);
    const killed = target.health <= 0;
    if (killed) target.alive = false;

    const info: DamageInfo = {
      targetId: target.id,
      targetKind: target.kind,
      amount: dealt,
      health: target.health,
      sourceId,
      position: { x: position.x, y: position.y, z: position.z },
      direction: direction ? { x: direction.x, y: direction.y, z: direction.z } : undefined,
      killed,
    };

    if (this.bus) {
      this.bus.emit('onDamage', {
        targetId: target.id,
        targetKind: target.kind,
        amount: dealt,
        health: target.health,
        sourceId,
        position: info.position,
      });
      if (target.kind === 'vehicle') {
        this.bus.emit('onVehicleDamage', {
          vehicleId: target.id,
          health: target.health,
          maxHealth: target.maxHealth,
          amount: dealt,
        });
      }
    }
    target.onDamage?.(info);
    return info;
  }
}
