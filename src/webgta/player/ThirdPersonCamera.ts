import * as THREE from 'three';
import { rayBoxes, type WorldBox } from './collision';

export interface ThirdPersonCameraTuning {
  distance: number;
  aimDistance: number;
  crouchDistance: number;
  shoulderOffset: number;
  baseFov: number;
  sprintFovBoost: number;
  aimFovDelta: number;
  minPitch: number;
  maxPitch: number;
  sensitivity: number;
}

const DEFAULT_TUNING: ThirdPersonCameraTuning = {
  distance: 4.4,
  aimDistance: 2.35,
  crouchDistance: 3.7,
  shoulderOffset: 0.42,
  baseFov: 62,
  sprintFovBoost: 7,
  aimFovDelta: -14,
  minPitch: -1.05,
  maxPitch: 0.6,
  sensitivity: 0.0022,
};

const PIVOT_HEIGHT_STAND = 1.55;
const PIVOT_HEIGHT_CROUCH = 1.0;
const CAMERA_SKIN = 0.28;

/**
 * Smoothe Third-Person-Orbit-Kamera zu Fuss:
 * - Maus (Pointer-Lock über InputManager) und Touch (Look-Delta) drehen die Kamera.
 * - Kamera-Kollisionsschutz per Strahl gegen die Welt-Boxen (keine Allokation).
 * - Dynamischer FOV: Boost beim Sprinten, Zoom beim Zielen.
 * - Weicher Rückstoß (Pitch/Yaw), der wieder abklingt.
 */
export class ThirdPersonCamera {
  readonly camera: THREE.PerspectiveCamera;
  yaw = Math.PI;
  pitch = -0.16;

  private readonly tuning: ThirdPersonCameraTuning;
  private distanceScale = 1;
  private currentDistance: number;
  private currentFov: number;
  private readonly pivot = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private recoilPitch = 0;
  private recoilYaw = 0;
  private initialized = false;

  constructor(camera: THREE.PerspectiveCamera, tuning: Partial<ThirdPersonCameraTuning> = {}) {
    this.camera = camera;
    this.tuning = { ...DEFAULT_TUNING, ...tuning };
    this.currentDistance = this.tuning.distance;
    this.currentFov = this.tuning.baseFov;
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();
  }

  setYaw(yaw: number): void {
    this.yaw = yaw;
    this.facingForward(this.forward);
  }

  /** Maus-/Touch-Delta anwenden (Pixel). */
  addLook(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const sens = this.tuning.sensitivity;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    // Yaw auf [-PI, PI] halten.
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
    this.pitch = Math.max(this.tuning.minPitch, Math.min(this.tuning.maxPitch, this.pitch));
  }

  /** Rückstoß in Radiant: positiv = Blick hebt sich, Yaw = seitlicher Kick. */
  addRecoil(pitchKick: number, yawKick: number): void {
    this.recoilPitch = Math.min(0.35, this.recoilPitch + pitchKick);
    this.recoilYaw = Math.max(-0.2, Math.min(0.2, this.recoilYaw + yawKick));
  }

  /** Aktuelle Blickrichtung der Kamera (inkl. Rückstoß), normalisiert. */
  getForward(out: THREE.Vector3): THREE.Vector3 {
    const p = Math.max(-1.4, Math.min(1.4, this.pitch + this.recoilPitch));
    const y = this.yaw + this.recoilYaw;
    const cosP = Math.cos(p);
    return out.set(Math.sin(y) * cosP, Math.sin(p), Math.cos(y) * cosP);
  }

  /** Horizontale Blickrichtung (für Bewegung/Ausrichtung). */
  facingForward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  getRight(out: THREE.Vector3): THREE.Vector3 {
    return out.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
  }

  /** Zielpunkt in der Welt: erster Wandtreffer oder `range` Meter vor der Kamera. */
  getAimPoint(out: THREE.Vector3, range: number, boxes: readonly WorldBox[]): THREE.Vector3 {
    this.getForward(this.dir);
    const ox = this.camera.position.x;
    const oy = this.camera.position.y;
    const oz = this.camera.position.z;
    let t = range;
    const wallT = rayBoxes(ox, oy, oz, this.dir.x, this.dir.y, this.dir.z, boxes, range);
    if (Number.isFinite(wallT)) t = wallT;
    // Minimaler Abstand, damit man nicht in die eigene Figur schiesst.
    t = Math.max(1.2, t);
    return out.set(ox + this.dir.x * t, oy + this.dir.y * t, oz + this.dir.z * t);
  }

  update(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    crouching: boolean,
    aiming: boolean,
    sprinting: boolean,
    boxes: readonly WorldBox[],
  ): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    // Rückstoß klingt schnell ab.
    const recoilDecay = Math.exp(-9 * step);
    this.recoilPitch *= recoilDecay;
    this.recoilYaw *= recoilDecay;

    const pivotY = playerY + (crouching ? PIVOT_HEIGHT_CROUCH : PIVOT_HEIGHT_STAND);
    const follow = this.initialized ? 1 - Math.exp(-20 * step) : 1;
    if (!this.initialized) {
      this.pivot.set(playerX, pivotY, playerZ);
      this.initialized = true;
    } else {
      this.pivot.x += (playerX - this.pivot.x) * follow;
      this.pivot.y += (pivotY - this.pivot.y) * follow;
      this.pivot.z += (playerZ - this.pivot.z) * follow;
    }

    const baseDist = aiming
      ? this.tuning.aimDistance
      : crouching
        ? this.tuning.crouchDistance
        : this.tuning.distance;

    // Schulter-Offset (leicht nach rechts), beim Zielen etwas stärker.
    this.getRight(this.right);
    const shoulder = this.tuning.shoulderOffset * (aiming ? 1.15 : 1);
    const sx = this.pivot.x + this.right.x * shoulder;
    const sy = this.pivot.y;
    const sz = this.pivot.z + this.right.z * shoulder;

    // Blickrichtung inkl. Rückstoß.
    this.getForward(this.dir);
    // Kamera liegt hinter dem Zielpunkt entlang -dir.
    const backX = -this.dir.x;
    const backY = -this.dir.y;
    const backZ = -this.dir.z;

    // Kollisionsschutz: Strahl vom Zielpunkt zur gewünschten Kameraposition.
    let allowed = baseDist * this.distanceScale;
    const wallT = rayBoxes(sx, sy, sz, backX, backY, backZ, boxes, allowed + CAMERA_SKIN);
    if (Number.isFinite(wallT)) {
      allowed = Math.max(0.3, wallT - CAMERA_SKIN);
    }
    // Hineinzoomen sofort, herauszoomen weich (verhindert Zucken an Kanten).
    if (allowed < this.currentDistance) {
      // Sofort näher rücken, damit die Kamera nie in eine Wand ragt.
      this.currentDistance = allowed;
    } else {
      this.currentDistance += (allowed - this.currentDistance) * (1 - Math.exp(-7 * step));
    }

    this.desired.set(
      sx + backX * this.currentDistance,
      Math.max(playerY + 0.35, sy + backY * this.currentDistance),
      sz + backZ * this.currentDistance,
    );
    // Nicht unter den Boden (bzw. Gehwegsockel) geraten.
    if (this.desired.y < playerY + 0.35) this.desired.y = playerY + 0.35;
    this.camera.position.copy(this.desired);

    // Schauen auf einen Punkt leicht vor dem Pivot.
    const lookX = sx + this.dir.x * 8;
    const lookY = sy + this.dir.y * 8;
    const lookZ = sz + this.dir.z * 8;
    this.camera.lookAt(lookX, lookY, lookZ);

    // Dynamischer FOV.
    let targetFov = this.tuning.baseFov;
    if (aiming) targetFov += this.tuning.aimFovDelta;
    else if (sprinting) targetFov += this.tuning.sprintFovBoost;
    const fovBlend = 1 - Math.exp(-9 * step);
    const nextFov = this.currentFov + (targetFov - this.currentFov) * fovBlend;
    if (Math.abs(nextFov - this.currentFov) > 0.02) {
      this.currentFov = nextFov;
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Kamera-Distanz dauerhaft anpassen (z. B. im Fahrzeug oder Menü). */
  setDistanceScale(scale: number): void {
    this.distanceScale = Math.max(0.5, Math.min(2, scale));
  }
}
