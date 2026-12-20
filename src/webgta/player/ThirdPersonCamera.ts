import * as THREE from 'three';
import { rayBoxes, type WorldBox } from './collision';
import { aimFovTarget } from '../render/cameraLogic';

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
  /** Ziel-Yaw (sofort bei Eingabe, Kamera folgt gedämpft). */
  yaw = Math.PI;
  /** Ziel-Pitch. */
  pitch = -0.16;

  private readonly tuning: ThirdPersonCameraTuning;
  private distanceScale = 1;
  private _lookSensitivityScale = 1;
  private _invertY = false;
  private _aimZoom = 1;
  /** Schulter-Seite: +1 = über die rechte Schulter (Standard), −1 = links. */
  private shoulderSide = 1;
  /** Gedämpfte Blickwinkel (sanftes Nachziehen statt hartem Springen). */
  private viewYaw = Math.PI;
  private viewPitch = -0.16;
  private currentDistance: number;
  private currentFov: number;
  private readonly pivot = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private recoilPitch = 0;
  private recoilYaw = 0;
  private aimBlend = 0;
  private sprintKick = 0;
  private wasSprinting = false;
  private initialized = false;
  /** Seitlicher Deckungs-Lean (-1..1): Kamera schaut ueber die Schulter an der Deckung vorbei. */
  private coverLean = 0;
  /** Egoperspektive (erste Person) an/aus. */
  private firstPerson = false;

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
    this.viewYaw = yaw;
    this.facingForward(this.forward);
  }

  /** Basis-Sichtfeld (60..100 Grad) setzen; Sprint-/Ziel-Boost bleibt relativ erhalten. */
  setBaseFov(fov: number): void {
    if (!Number.isFinite(fov)) return;
    this.tuning.baseFov = Math.max(40, Math.min(120, fov));
  }

  /** Vertikalen Blick invertieren (Einstellung „Invertieren Y“). */
  setInvertY(enabled: boolean): void {
    this._invertY = enabled === true;
  }

  get invertY(): boolean {
    return this._invertY;
  }

  /** Ziel-Zoom beim ADS (1 = normal, 4 = Scharfschützen-Zielfernrohr). */
  setAimZoom(zoom: number): void {
    this._aimZoom = Number.isFinite(zoom) && zoom > 0.5 ? Math.min(8, Math.max(0.5, zoom)) : 1;
  }

  get aimZoom(): number {
    return this._aimZoom;
  }

  /** Schulter-Seite wechseln (1 = rechts, −1 = links). */
  setShoulderSide(side: number): void {
    this.shoulderSide = side < 0 ? -1 : 1;
  }

  toggleShoulderSide(): void {
    this.shoulderSide = this.shoulderSide > 0 ? -1 : 1;
  }

  get shoulder(): number {
    return this.shoulderSide;
  }

  /** Blickgeschwindigkeit skalieren (Kamera-Empfindlichkeit, 1 = Normal). */
  setLookSensitivityScale(scale: number): void {
    this._lookSensitivityScale = Number.isFinite(scale) && scale > 0 ? Math.max(0.1, Math.min(4, scale)) : 1;
  }

  get lookSensitivityScale(): number {
    return this._lookSensitivityScale;
  }

  /** Egoperspektive umschalten (Kamera am Auge, Waffe/Figur ausgeblendet). */
  setFirstPerson(enabled: boolean): void {
    this.firstPerson = enabled === true;
  }

  get isFirstPerson(): boolean {
    return this.firstPerson;
  }

  /** Deckungs-Lean setzen (-1..1), z. B. 0 ausserhalb der Deckung. */
  setCoverLean(lean: number): void {
    this.coverLean = Number.isFinite(lean) ? Math.max(-1, Math.min(1, lean)) : 0;
  }

  /** Maus-/Touch-Delta anwenden (Pixel). */
  addLook(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const sens = this.tuning.sensitivity * this._lookSensitivityScale;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens * (this._invertY ? -1 : 1);
    // Yaw auf [-PI, PI] halten (auch bei sehr großen Maus-Deltas).
    const twoPi = Math.PI * 2;
    this.yaw = ((((this.yaw + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
    this.pitch = Math.max(this.tuning.minPitch, Math.min(this.tuning.maxPitch, this.pitch));
  }

  /** Rückstoß in Radiant: positiv = Blick hebt sich, Yaw = seitlicher Kick. */
  addRecoil(pitchKick: number, yawKick: number): void {
    this.recoilPitch = Math.min(0.35, this.recoilPitch + pitchKick);
    this.recoilYaw = Math.max(-0.2, Math.min(0.2, this.recoilYaw + yawKick));
  }

  /**
   * Sanfte Zielhilfe für Touch: dreht die Kamera langsam in Richtung Zielpunkt.
   * Wird nur aufgerufen, wenn der Spieler in diesem Frame nicht selbst wischt.
   */
  assistToward(target: THREE.Vector3, origin: THREE.Vector3, strength: number, dt: number): void {
    if (strength <= 0) return;
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dz = target.z - origin.z;
    const horiz = Math.hypot(dx, dz);
    if (horiz < 0.001) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    const targetYaw = Math.atan2(dx, dz);
    const targetPitch = Math.atan2(dy, horiz);
    let dyaw = targetYaw - this.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const rate = 1 - Math.exp(-strength * 5.5 * step);
    this.yaw += dyaw * rate;
    this.pitch += (targetPitch - this.pitch) * rate;
    this.pitch = Math.max(this.tuning.minPitch, Math.min(this.tuning.maxPitch, this.pitch));
  }

  /** Aktuelle Blickrichtung der Kamera (gedämpft, inkl. Rückstoß), normalisiert. */
  getForward(out: THREE.Vector3): THREE.Vector3 {
    const p = Math.max(-1.4, Math.min(1.4, this.viewPitch + this.recoilPitch));
    const y = this.viewYaw + this.recoilYaw;
    const cosP = Math.cos(p);
    return out.set(Math.sin(y) * cosP, Math.sin(p), Math.cos(y) * cosP);
  }

  /** Horizontale Blickrichtung (für Bewegung/Ausrichtung). */
  facingForward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  getRight(out: THREE.Vector3): THREE.Vector3 {
    return out.set(-Math.cos(this.viewYaw), 0, Math.sin(this.viewYaw));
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
    // Minimaler Abstand nur ohne Wand; vor einer Wand bleibt der Trefferpunkt an der Wand.
    if (!Number.isFinite(wallT)) t = Math.max(1.2, t);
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

    // Sanftes Damping: Blickwinkel folgen dem Ziel mit kurzer Verzögerung (volle 360°).
    const lookSmooth = this.initialized ? 1 - Math.exp(-20 * step) : 1;
    let yawDiff = (this.yaw - this.viewYaw) % (Math.PI * 2);
    if (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.viewYaw += yawDiff * lookSmooth;
    this.viewPitch += (this.pitch - this.viewPitch) * lookSmooth;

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

    // Ziel-Blend weich führen (Schulterwechsel und Abstand ohne Sprung).
    this.aimBlend += ((aiming ? 1 : 0) - this.aimBlend) * (1 - Math.exp(-11 * step));
    const baseDist = crouching
      ? this.tuning.crouchDistance + (this.tuning.aimDistance - this.tuning.crouchDistance) * this.aimBlend
      : this.tuning.distance + (this.tuning.aimDistance - this.tuning.distance) * this.aimBlend;

    // Blickrichtung inkl. Rückstoß.
    this.getForward(this.dir);

    if (this.firstPerson) {
      const eyeY = playerY + (crouching ? 1.05 : 1.62);
      this.camera.position.set(playerX, eyeY, playerZ);
      this.camera.lookAt(playerX + this.dir.x * 8, eyeY + this.dir.y * 8, playerZ + this.dir.z * 8);
      let targetFovFp = this.tuning.baseFov + 6;
      const aimFovFp = aimFovTarget(this.tuning.baseFov, this._aimZoom);
      targetFovFp += (aimFovFp - this.tuning.baseFov) * this.aimBlend;
      const fovBlendFp = 1 - Math.exp(-9 * step);
      const nextFovFp = this.currentFov + (targetFovFp - this.currentFov) * fovBlendFp;
      if (Math.abs(nextFovFp - this.currentFov) > 0.02) {
        this.currentFov = nextFovFp;
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // Schulter-Offset (leicht nach rechts), beim Zielen weich etwas stärker.
    // In Deckung schwenkt die Kamera mit dem Anlehnen seitlich ueber die Deckung.
    this.getRight(this.right);
    const shoulder = this.shoulderSide * (
      this.tuning.shoulderOffset * (1 + 0.35 * this.aimBlend) + this.coverLean * 0.34
    );
    const sx = this.pivot.x + this.right.x * shoulder;
    const sy = this.pivot.y;
    const sz = this.pivot.z + this.right.z * shoulder;

    // Kamera liegt hinter dem Zielpunkt entlang -dir.
    const backX = -this.dir.x;
    const backY = -this.dir.y;
    const backZ = -this.dir.z;

    // Kollisionsschutz: Strahl vom Zielpunkt zur gewünschten Kameraposition.
    let allowed = baseDist * this.distanceScale;
    const wallT = rayBoxes(sx, sy, sz, backX, backY, backZ, boxes, allowed + CAMERA_SKIN);
    if (Number.isFinite(wallT)) {
      allowed = Math.max(0.05, wallT - CAMERA_SKIN);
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

    // Dynamischer FOV mit kurzem Kick beim Sprint-Start.
    if (sprinting && !this.wasSprinting) this.sprintKick = 1;
    this.wasSprinting = sprinting;
    this.sprintKick = Math.max(0, this.sprintKick - step * 3.2);
    let targetFov = this.tuning.baseFov;
    const aimFov = aimFovTarget(this.tuning.baseFov, this._aimZoom);
    targetFov += (aimFov - this.tuning.baseFov) * this.aimBlend;
    if (sprinting) targetFov += this.tuning.sprintFovBoost + this.sprintKick * 2.5;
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
