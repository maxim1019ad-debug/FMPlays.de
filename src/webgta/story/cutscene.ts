import type { PerspectiveCamera } from 'three';
import type { StoryCameraMove, StoryCameraPose } from './storyTypes';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Einfache Cutscene-Kamera: fährt weich von Pose A nach Pose B und hält die
 * Endpose, bis der Beat endet (stop()). Ohne aktive Bewegung bleibt die
 * normale Spielerkamera unangetastet.
 */
export class CutsceneCamera {
  private move: StoryCameraMove | null = null;
  private elapsed = 0;

  get active(): boolean {
    return this.move !== null;
  }

  get currentMoveId(): string | null {
    return this.move?.id ?? null;
  }

  play(move: StoryCameraMove): void {
    this.move = move;
    this.elapsed = 0;
  }

  stop(): void {
    this.move = null;
    this.elapsed = 0;
  }

  /** Aktualisiert die Bewegung. true = Kamera wurde in diesem Frame gesetzt. */
  update(dt: number, camera: PerspectiveCamera): boolean {
    const move = this.move;
    if (!move) return false;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.elapsed += step;
    const duration = Math.max(0.01, move.durationSec);
    const t = smoothstep(this.elapsed / duration);
    const from = move.from;
    const to = move.to;
    camera.position.set(
      lerp(from.x, to.x, t),
      lerp(from.y, to.y, t),
      lerp(from.z, to.z, t),
    );
    camera.lookAt(
      lerp(from.tx, to.tx, t),
      lerp(from.ty, to.ty, t),
      lerp(from.tz, to.tz, t),
    );
    return true;
  }
}

/** Interpoliert eine Pose (für Tests/Debug). */
export function sampleCameraPose(move: StoryCameraMove, t: number): StoryCameraPose {
  const e = smoothstep(t);
  return {
    x: lerp(move.from.x, move.to.x, e),
    y: lerp(move.from.y, move.to.y, e),
    z: lerp(move.from.z, move.to.z, e),
    tx: lerp(move.from.tx, move.to.tx, e),
    ty: lerp(move.from.ty, move.to.ty, e),
    tz: lerp(move.from.tz, move.to.tz, e),
  };
}
