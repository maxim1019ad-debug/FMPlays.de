import * as THREE from 'three';
import type { InputManager } from '../core/InputManager';
import {
  VIEWPOINTS,
  photoMotifAt,
  type OutskirtsViewpointDef,
} from './mountainPlan';

export interface ViewpointSystemOptions {
  input: InputManager;
  camera: THREE.PerspectiveCamera;
  parentElement: HTMLElement;
  /** Spielerposition zu Fuß oder null, wenn gerade nicht zu Fuß unterwegs/gesperrt. */
  getPlayerPosition: () => { x: number; z: number } | null;
  isBlocked: () => boolean;
}

const NEAR_RADIUS = 5.5;
const VIEW_DURATION = 4.6;

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Aussichtspunkte: Bank, Fernglas-Interaktion mit E/AKTION, kurzer Blick über die Stadt
 * (Kamera-Fahrt) und Foto-Motiv für die Handy-Kamera.
 */
export class ViewpointSystem {
  private readonly input: InputManager;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hintEl: HTMLDivElement;
  private readonly getPlayerPosition: () => { x: number; z: number } | null;
  private readonly isBlocked: () => boolean;
  private nearId: string | null = null;
  private viewing: OutskirtsViewpointDef | null = null;
  private viewElapsed = 0;
  private readonly viewStartPos = new THREE.Vector3();
  private readonly viewStartQuat = new THREE.Quaternion();
  private readonly goalPos = new THREE.Vector3();
  private readonly goalQuat = new THREE.Quaternion();
  private readonly lookDummy = new THREE.Object3D();
  private readonly lookTarget = new THREE.Vector3();
  private viewCount = 0;

  constructor(options: ViewpointSystemOptions) {
    this.input = options.input;
    this.camera = options.camera;
    this.getPlayerPosition = options.getPlayerPosition;
    this.isBlocked = options.isBlocked;
    this.hintEl = document.createElement('div');
    this.hintEl.className = 'wg-outskirts-hint';
    this.hintEl.setAttribute('role', 'status');
    this.hintEl.style.cssText = [
      'position:fixed',
      'left:50%',
      'top:17%',
      'transform:translateX(-50%)',
      'display:none',
      'z-index:60',
      'padding:8px 14px',
      'border-radius:10px',
      'background:rgba(8,14,24,0.84)',
      'border:1px solid rgba(120,200,255,0.4)',
      'color:#f2f7ff',
      'font:600 13px/1.35 system-ui,Segoe UI,sans-serif',
      'text-align:center',
      'max-width:88vw',
      'pointer-events:none',
      'box-shadow:0 6px 18px rgba(0,0,0,0.35)',
    ].join(';');
    options.parentElement.appendChild(this.hintEl);
  }

  update(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    if (this.viewing) {
      this.viewElapsed += safeDt;
      if (this.viewElapsed >= VIEW_DURATION || this.input.wasPressed('interact')) {
        this.endView();
        return;
      }
      this.showHint('Blick über die Stadt · E / AKTION beendet die Ansicht');
      return;
    }

    const pos = this.isBlocked() ? null : this.getPlayerPosition();
    let nearest: OutskirtsViewpointDef | null = null;
    if (pos) {
      let best = NEAR_RADIUS;
      for (const vp of VIEWPOINTS) {
        const d = Math.hypot(pos.x - vp.x, pos.z - vp.z);
        if (d <= best) {
          best = d;
          nearest = vp;
        }
      }
    }
    this.nearId = nearest?.id ?? null;
    if (nearest) {
      this.showHint(`E / AKTION: Fernglas – ${nearest.name} · Foto-Motiv: ${nearest.photoMotif}`);
      if (this.input.wasPressed('interact')) this.startView(nearest.id);
    } else {
      this.hideHint();
    }
  }

  /** Überschreibt die Kamera während des kurzen Rundblicks. */
  applyCamera(): boolean {
    if (!this.viewing) return false;
    const vp = this.viewing;
    const t = Math.max(0, Math.min(1, this.viewElapsed / VIEW_DURATION));
    const blendIn = smoothstep(t / 0.14);
    const blendOut = smoothstep((1 - t) / 0.14);
    const alpha = Math.min(blendIn, blendOut);

    this.goalPos.set(vp.x - 0.6, vp.y + 2.5, vp.z);
    // Leichte Schwenkfahrt über die Stadt.
    const pan = (t - 0.5) * 0.65;
    const dx = vp.lookAtX - vp.x;
    const dz = vp.lookAtZ - vp.z;
    const cos = Math.cos(pan);
    const sin = Math.sin(pan);
    this.lookTarget.set(
      vp.x + dx * cos - dz * sin,
      10 + (1 - t) * 4,
      vp.z + dx * sin + dz * cos,
    );
    this.lookDummy.position.copy(this.goalPos);
    this.lookDummy.lookAt(this.lookTarget);
    this.lookDummy.updateMatrixWorld();
    this.goalQuat.copy(this.lookDummy.quaternion);

    this.camera.position.lerpVectors(this.viewStartPos, this.goalPos, alpha);
    this.camera.quaternion.slerpQuaternions(this.viewStartQuat, this.goalQuat, alpha);
    return true;
  }

  private startView(id: string): void {
    const vp = VIEWPOINTS.find((v) => v.id === id);
    if (!vp) return;
    this.viewing = vp;
    this.viewElapsed = 0;
    this.viewCount += 1;
    this.viewStartPos.copy(this.camera.position);
    this.viewStartQuat.copy(this.camera.quaternion);
  }

  private endView(): void {
    this.viewing = null;
    this.viewElapsed = 0;
    this.hideHint();
  }

  private showHint(text: string): void {
    if (this.hintEl.textContent !== text) this.hintEl.textContent = text;
    this.hintEl.style.display = 'block';
  }

  private hideHint(): void {
    this.hintEl.style.display = 'none';
  }

  /** Foto-Motiv an einer Position (für Handy-Kamera/Debug). */
  photoMotifAt(x: number, z: number): string | null {
    return photoMotifAt(x, z);
  }

  debugStart(id: string): boolean {
    if (!VIEWPOINTS.some((v) => v.id === id)) return false;
    this.startView(id);
    return true;
  }

  debugStop(): void {
    this.endView();
  }

  getDebugState(): {
    viewpoints: string[];
    nearId: string | null;
    viewing: string | null;
    viewCount: number;
    photoMotif: string | null;
  } {
    const pos = this.getPlayerPosition();
    return {
      viewpoints: VIEWPOINTS.map((vp) => vp.id),
      nearId: this.nearId,
      viewing: this.viewing?.id ?? null,
      viewCount: this.viewCount,
      photoMotif: pos ? photoMotifAt(pos.x, pos.z) : null,
    };
  }

  dispose(): void {
    this.endView();
    this.hintEl.remove();
  }
}
