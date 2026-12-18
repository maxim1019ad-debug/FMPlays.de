import type { DriverState } from './protocol.ts';

/**
 * Interpoliert Zustände fremder Spieler mit einem festen Puffer (~100 ms).
 * Glättet unregelmäßige WebRTC-Pakete und verhindert ruckelnde Autos.
 */

export interface TimedSample {
  t: number;
  state: DriverState;
}

/** Ab dieser Distanz zwischen zwei Paketen gilt es als Sprung (Respawn, Teleport) → sofort übernehmen. */
export const TELEPORT_SNAP_DISTANCE_M = 30;
/** Nach dieser Lücke ohne Paket nicht mehr starr am alten Stand kleben → neuer Stand snappt. */
export const STALE_GAP_MS = 1200;

/** Kürzeste Winkel-Differenz auf [-π, π]. */
export function angleDelta(from: number, to: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function lerpAngle(from: number, to: number, t: number): number {
  return from + angleDelta(from, to) * t;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function distanceBetween(a: DriverState, b: DriverState): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export class InterpolationBuffer {
  private samples: TimedSample[] = [];
  private readonly maxSamples: number;
  private lastSnapTime: number | null = null;

  constructor(maxSamples = 24) {
    this.maxSamples = Math.max(4, maxSamples);
  }

  get size(): number {
    return this.samples.length;
  }

  get latestTime(): number | null {
    return this.samples.length > 0 ? this.samples[this.samples.length - 1]!.t : null;
  }

  push(state: DriverState, receivedAt: number): void {
    const copy: DriverState = { ...state };
    const last = this.samples[this.samples.length - 1];
    const time = Number.isFinite(receivedAt) ? receivedAt : (last?.t ?? 0);
    if (last) {
      const jumped = distanceBetween(last.state, copy) > TELEPORT_SNAP_DISTANCE_M;
      const stale = time - last.t > STALE_GAP_MS;
      if (jumped || stale) {
        // Kein Durchinterpolieren über die halbe Karte: alten Puffer verwerfen und snappen.
        this.samples = [];
        this.lastSnapTime = time;
      }
    }
    const prev = this.samples[this.samples.length - 1];
    // Gleiche/ältere Zeit (z. B. zwei Pakete im selben Frame): letzten Stand ersetzen.
    if (prev && time <= prev.t) {
      prev.t = Math.max(prev.t, time);
      prev.state = copy;
    } else {
      this.samples.push({ t: time, state: copy });
    }
    while (this.samples.length > this.maxSamples) this.samples.shift();
    this.prune(time - 2000);
  }

  /** Wurde zuletzt ein Sprung erkannt (für Tests/Diagnose)? */
  get snapped(): boolean {
    if (this.lastSnapTime === null) return false;
    return this.samples.length > 0 && this.samples[0]!.t === this.lastSnapTime;
  }

  /**
   * Liefert den interpolierten Zustand zum Zeitpunkt (now - delayMs).
   * Zu alte Pakete werden verworfen; zu neue werden auf den letzten Stand geklemmt.
   */
  sample(now: number, delayMs: number): DriverState | null {
    if (this.samples.length === 0) return null;
    const target = now - delayMs;
    const first = this.samples[0]!;
    const last = this.samples[this.samples.length - 1]!;
    if (target <= first.t) return { ...first.state };
    if (target >= last.t) return { ...last.state };
    for (let i = 0; i < this.samples.length - 1; i += 1) {
      const a = this.samples[i]!;
      const b = this.samples[i + 1]!;
      if (target >= a.t && target <= b.t) {
        const span = b.t - a.t;
        const t = span <= 0 ? 1 : (target - a.t) / span;
        return {
          x: lerp(a.state.x, b.state.x, t),
          z: lerp(a.state.z, b.state.z, t),
          h: lerpAngle(a.state.h, b.state.h, t),
          s: lerp(a.state.s, b.state.s, t),
          inCar: b.state.inCar,
          model: b.state.model,
          color: b.state.color,
        };
      }
    }
    return { ...last.state };
  }

  clear(): void {
    this.samples = [];
    this.lastSnapTime = null;
  }

  private prune(before: number): void {
    while (this.samples.length > 2 && this.samples[1]!.t < before) {
      this.samples.shift();
    }
  }
}
