import * as THREE from 'three';
import { rayBoxes, type WorldBox } from '../player/collision';

/**
 * Fotomodus: reine Orbit-/Kamera-Logik ohne DOM (in Tests nutzbar).
 *
 * - Speichert beim Start Position, Ausrichtung und FOV der Spielkamera.
 * - Orbit um Spieler oder aktives Fahrzeug (Blickpunkt kommt von `getFocus`).
 * - Kollisionsschutz per AABB-Strahl wie bei der Spielkamera, dazu Mindesthöhe über Grund.
 * - Beim Beenden werden Kamera-Position, Ausrichtung und FOV exakt wiederhergestellt.
 * HUD/Audio/Eingaben schaltet die Integration in main.ts über `onStateChange`.
 */

export interface PhotoModeOptions {
  camera: THREE.PerspectiveCamera;
  /** Aktueller Blickpunkt (Spieler oder Fahrzeug). */
  getFocus: () => THREE.Vector3;
  /** Kollisionsboxen der Stadt rund um den Blickpunkt. */
  getBoxes: () => readonly WorldBox[];
  /** Bodenhöhe der Welt an einer Stelle. */
  getGroundHeight: (x: number, z: number) => number;
  /** Wird bei Aktivieren/Deaktivieren aufgerufen (HUD/Audio/Eingabe). */
  onStateChange?: (active: boolean) => void;
}

export const PHOTO_MIN_DISTANCE = 2.2;
export const PHOTO_MAX_DISTANCE = 16;
export const PHOTO_MIN_PITCH = -0.25;
export const PHOTO_MAX_PITCH = 1.2;
export const PHOTO_MIN_ABOVE_GROUND = 0.4;
export const PHOTO_BASE_FOV = 55;

const WALL_MARGIN = 0.35;
const MIN_COLLISION_DISTANCE = 0.8;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class PhotoMode {
  private activeState = false;
  /** Horizontale Umlaufrichtung (Radiant). */
  yaw = Math.PI;
  /** Neigung: positiv = Kamera über dem Blickpunkt. */
  pitch = 0.35;
  /** Abstand zum Blickpunkt. */
  distance = 7;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly getFocus: () => THREE.Vector3;
  private readonly getBoxes: () => readonly WorldBox[];
  private readonly getGroundHeight: (x: number, z: number) => number;
  private readonly onStateChange?: (active: boolean) => void;

  private readonly savedPos = new THREE.Vector3();
  private readonly savedQuat = new THREE.Quaternion();
  private savedFov = PHOTO_BASE_FOV;

  private readonly focus = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();

  constructor(options: PhotoModeOptions) {
    this.camera = options.camera;
    this.getFocus = options.getFocus;
    this.getBoxes = options.getBoxes;
    this.getGroundHeight = options.getGroundHeight;
    this.onStateChange = options.onStateChange;
  }

  get active(): boolean {
    return this.activeState;
  }

  /** Aktiviert den Fotomodus und merkt sich die aktuelle Kamera. */
  enter(): boolean {
    if (this.activeState) return false;
    this.savedPos.copy(this.camera.position);
    this.savedQuat.copy(this.camera.quaternion);
    this.savedFov = this.camera.fov;
    this.activeState = true;
    this.initOrbitFromCamera();
    this.update();
    this.onStateChange?.(true);
    return true;
  }

  /** Beendet den Fotomodus und stellt die gemerkte Kamera wieder her. */
  exit(): boolean {
    if (!this.activeState) return false;
    this.activeState = false;
    this.camera.position.copy(this.savedPos);
    this.camera.quaternion.copy(this.savedQuat);
    this.camera.fov = this.savedFov;
    this.camera.updateProjectionMatrix();
    this.onStateChange?.(false);
    return true;
  }

  /** Mausziehen / Touch-Wischen in Pixeln. */
  rotate(dx: number, dy: number, sensitivity = 0.0052): void {
    if (!this.activeState) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.yaw -= dx * sensitivity;
    this.pitch = clamp(this.pitch + dy * sensitivity, PHOTO_MIN_PITCH, PHOTO_MAX_PITCH);
  }

  /** Mausrad / +/- Tasten: positives Delta = weiter weg, negatives = näher. */
  zoom(delta: number): void {
    if (!this.activeState || !Number.isFinite(delta) || delta === 0) return;
    this.distance = clamp(this.distance * Math.pow(1.12, delta), PHOTO_MIN_DISTANCE, PHOTO_MAX_DISTANCE);
  }

  /** Pinch: Faktor > 1 (Finger weiter auseinander) zoomt hinein. */
  zoomByFactor(factor: number): void {
    if (!this.activeState || !Number.isFinite(factor) || factor <= 0) return;
    this.distance = clamp(this.distance / factor, PHOTO_MIN_DISTANCE, PHOTO_MAX_DISTANCE);
  }

  /** Setzt die Fotokamera neu (Blickpunkt, Kollisionsschutz, Mindesthöhe). */
  update(): void {
    if (!this.activeState) return;
    this.focus.copy(this.getFocus());
    const cosP = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cosP, Math.sin(this.pitch), Math.cos(this.yaw) * cosP).normalize();

    let allowed = this.distance;
    const boxes = this.getBoxes();
    if (boxes.length > 0) {
      const wallT = rayBoxes(
        this.focus.x,
        this.focus.y,
        this.focus.z,
        this.dir.x,
        this.dir.y,
        this.dir.z,
        boxes,
        this.distance + WALL_MARGIN,
      );
      if (Number.isFinite(wallT)) {
        allowed = clamp(wallT - WALL_MARGIN, MIN_COLLISION_DISTANCE, this.distance);
      }
    }

    this.desired.copy(this.focus).addScaledVector(this.dir, allowed);
    const minY = this.getGroundHeight(this.desired.x, this.desired.z) + PHOTO_MIN_ABOVE_GROUND;
    if (this.desired.y < minY) this.desired.y = minY;

    this.camera.position.copy(this.desired);
    this.camera.lookAt(this.focus.x, this.focus.y, this.focus.z);
    if (Math.abs(this.camera.fov - PHOTO_BASE_FOV) > 0.01) {
      this.camera.fov = PHOTO_BASE_FOV;
      this.camera.updateProjectionMatrix();
    }
  }

  private initOrbitFromCamera(): void {
    this.focus.copy(this.getFocus());
    const dx = this.camera.position.x - this.focus.x;
    const dy = this.camera.position.y - this.focus.y;
    const dz = this.camera.position.z - this.focus.z;
    const horiz = Math.hypot(dx, dz);
    this.distance = clamp(Math.hypot(dx, dy, dz) || 7, PHOTO_MIN_DISTANCE, PHOTO_MAX_DISTANCE);
    this.yaw = horiz > 0.001 ? Math.atan2(dx, dz) : Math.PI;
    const pitch = horiz > 0.001 ? Math.atan2(dy, horiz) : 0.35;
    this.pitch = clamp(pitch, PHOTO_MIN_PITCH, PHOTO_MAX_PITCH);
  }
}
