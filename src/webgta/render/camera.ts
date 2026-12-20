import * as THREE from 'three';
import { type WorldBox } from '../player/collision';
import { clamp } from '../vehicle/vehicleData';
import { interiorLookYaw } from '../vehicle/carView';
import {
  CAMERA_BASE_FOV,
  driveFovTarget,
  recenterAzimuth,
  shakeIntensity,
  shakeOffset,
  springArmDistance,
} from './cameraLogic';

interface Spring1D {
  v: number;
}

/** Kritisch gedämpfte Feder (Game Programming Gems 4) – kein Überschwingen. */
export function smoothDamp(current: number, target: number, velocity: Spring1D, smoothTime: number, dt: number): number {
  const st = Math.max(0.0001, smoothTime);
  const omega = 2 / st;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity.v + omega * change) * dt;
  velocity.v = (velocity.v - omega * temp) * exp;
  return target + (change + temp) * exp;
}

/** Kollisionsbox der Stadt für die Fahrkamera (Y optional, Standard = hohe Wand). */
export interface CameraCollisionBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

/** Parameter der Innenansicht (Cockpit): Augpunkt lokal im Auto + dezente Neigung. */
export interface InteriorCameraOptions {
  /** Augpunkt seitlich (Fahrerseite, +x = links). */
  eyeX: number;
  /** Augenhöhe über Grund. */
  eyeY: number;
  /** Augpunkt längs (+z = vorn). */
  eyeZ: number;
  /** Lenkung normiert −1..1 (Blick folgt dezent). */
  steerNorm: number;
  /** Karosserie-Neigung (Roll) in Radiant. */
  roll: number;
  speed: number;
  maxSpeed: number;
  nitro: boolean;
}

export interface CameraUpdateOptions {
  /** Blickrichtung des Fahrzeugs/Spielers (Rotation um Y). */
  heading: number;
  /** Aktuelles Tempo in m/s. */
  speed: number;
  /** Höchstgeschwindigkeit für die Vorausschau. */
  maxSpeed: number;
  /** Im Fahrzeug: Vorausschau, Auto-Ausrichtung, FOV. */
  driving: boolean;
  /** Sprint (zu Fuß) oder Nitro (im Auto). */
  sprint: boolean;
  nitro: boolean;
  /** Kino-Kamera: langsame, weite Schwenkfahrt um das Auto. */
  cinematic?: boolean;
}

const BASE_FOV = CAMERA_BASE_FOV;
const MIN_DISTANCE = 3.2;
const MAX_DISTANCE = 11;
const WALL_MARGIN = 0.35;
/** Standard-Abstand der Fahrkamera (Mittel). */
const DRIVE_DISTANCE = 6.4;
/** Standard-Abstand zu Fuß (unverändert). */
const ON_FOOT_DISTANCE = 5.6;

function angleDifference(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Third-Person-Orbit-Kamera:
 * - Maus-Deltas (Pointer-Lock oder rechte Maustaste) drehen die Kamera.
 * - Kritisch gedämpfte Federn für Zielpunkt, Abstand und FOV.
 * - Raycast-Kollisionsschutz: sofort reinziehen, langsam herausfahren.
 * - Dynamischer FOV-Boost bei Sprint/Nitro, Blick etwas voraus beim Fahren.
 */
export class ThirdPersonCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly collisionTargets: THREE.Object3D[] = [];
  private readonly collisionBoxes: WorldBox[] = [];

  private azimuth = Math.PI;
  private polar = 1.16;
  private targetAzimuth = Math.PI;
  private targetPolar = 1.16;
  private userDistance = DRIVE_DISTANCE;
  private targetDistance = DRIVE_DISTANCE;
  private currentDistance = DRIVE_DISTANCE;
  private _lookSensitivityScale = 1;
  private _driveDistanceScale = 1;
  private _recenterFactor = 1;
  private _shakeEnabled = true;
  private impactShake = 0;
  private shakeTime = 0;
  private cinematicTime = 0;

  private readonly pivot = new THREE.Vector3();
  private readonly dampedPivot = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly tempForward = new THREE.Vector3();
  private readonly tempDir = new THREE.Vector3();

  private readonly pivotVel = { x: { v: 0 }, y: { v: 0 }, z: { v: 0 } };
  private readonly distVel: Spring1D = { v: 0 };
  private readonly fovVel: Spring1D = { v: 0 };
  private fov = BASE_FOV;
  private _baseFov = BASE_FOV;
  private sinceUserLook = 10;
  private sinceUserZoom = 10;
  private hasPivot = false;
  private interiorYaw = 0;
  private interiorRoll = 0;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.camera.fov = BASE_FOV;
    this.camera.updateProjectionMatrix();
  }

  getCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  /** Aktueller geglätteter Fokuspunkt (für Schattenkamera). */
  getFocus(): THREE.Vector3 {
    return this.dampedPivot;
  }

  /** Wand-/Gebäude-Meshes für den Kollisionsschutz. */
  setCollisionTargets(objects: THREE.Object3D[]): void {
    this.collisionTargets.length = 0;
    for (const object of objects) this.collisionTargets.push(object);
  }

  /**
   * Stadt-Kollisionsboxen für den Kamerashutz (schneller AABB-Strahl, keine Meshes nötig).
   * Ersetzt die optionalen Mesh-Ziele, sobald mindestens eine Box gesetzt ist.
   */
  setCollisionBoxes(boxes: readonly CameraCollisionBox[]): void {
    this.collisionBoxes.length = 0;
    for (let i = 0; i < boxes.length; i += 1) {
      const box = boxes[i]!;
      this.collisionBoxes.push({
        minX: box.minX,
        maxX: box.maxX,
        minZ: box.minZ,
        maxZ: box.maxZ,
        minY: box.minY ?? -5,
        maxY: box.maxY ?? 200,
      });
    }
  }

  /** Basis-Sichtfeld (60..100 Grad) für Fahr- und Innenansicht setzen (additiv ab v8.5). */
  setBaseFov(fov: number): void {
    if (!Number.isFinite(fov)) return;
    this._baseFov = Math.max(40, Math.min(120, fov));
  }

  get baseFov(): number {
    return this._baseFov;
  }

  /** Blickgeschwindigkeit skalieren (Kamera-Empfindlichkeit, 1 = Normal). */
  setLookSensitivityScale(scale: number): void {
    this._lookSensitivityScale = Number.isFinite(scale) && scale > 0 ? clamp(scale, 0.1, 4) : 1;
  }

  get lookSensitivityScale(): number {
    return this._lookSensitivityScale;
  }

  /** Abstand der Fahrkamera skalieren (Nah 0,8 / Mittel 1 / Weit 1,3); Kollision bleibt aktiv. */
  setDriveDistanceScale(scale: number): void {
    this._driveDistanceScale = Number.isFinite(scale) && scale > 0 ? clamp(scale, 0.5, 2) : 1;
  }

  get driveDistanceScale(): number {
    return this._driveDistanceScale;
  }

  /** Wie stark die Kamera hinter dem Auto zurückzentriert (0 = aus, 1 = normal). */
  setRecenterStrength(factor: number): void {
    this._recenterFactor = Number.isFinite(factor) ? clamp(factor, 0, 2.5) : 1;
  }

  get recenterStrength(): number {
    return this._recenterFactor;
  }

  /** Kamerawackeln bei Tempo/Unfall an/aus. */
  setShakeEnabled(enabled: boolean): void {
    this._shakeEnabled = enabled === true;
    if (!this._shakeEnabled) this.impactShake = 0;
  }

  get shakeEnabled(): boolean {
    return this._shakeEnabled;
  }

  /** Kurzer Unfall-Impuls (0..1,5) für das Kamerawackeln. */
  addImpactShake(intensity: number): void {
    if (!Number.isFinite(intensity) || intensity <= 0) return;
    this.impactShake = Math.min(1.5, Math.max(this.impactShake, intensity));
  }

  addLookDelta(dx: number, dy: number, sensitivity = 0.0024): void {
    if (dx === 0 && dy === 0) return;
    const scaled = sensitivity * this._lookSensitivityScale;
    this.targetAzimuth -= dx * scaled;
    this.targetPolar = clamp(this.targetPolar - dy * scaled * 0.85, 0.2, 1.36);
    this.sinceUserLook = 0;
  }

  addZoom(delta: number): void {
    if (delta === 0) return;
    this.userDistance = clamp(this.userDistance + delta * 0.7, MIN_DISTANCE, MAX_DISTANCE);
    this.sinceUserZoom = 0;
  }

  /** Setzt die Ausrichtung direkt hinter das Fahrzeug (z. B. beim Einsteigen). */
  snapBehind(heading: number): void {
    this.targetAzimuth = heading + Math.PI;
    this.azimuth = this.targetAzimuth;
    this.sinceUserLook = 10;
    this.interiorYaw = 0;
    this.interiorRoll = 0;
  }

  /**
   * Innenansicht (Cockpit): Kamera sitzt leicht hinter dem Lenkrad im Auto.
   * Der Blick folgt der Lenkung und der Karosserie-Neigung nur dezent.
   */
  updateInterior(dt: number, x: number, z: number, heading: number, options: InteriorCameraOptions): void {
    const safeDt = clamp(dt, 0.0001, 0.08);
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const px = x + options.eyeX * cosH + options.eyeZ * sinH;
    const pz = z - options.eyeX * sinH + options.eyeZ * cosH;
    const smooth = 1 - Math.exp(-safeDt * 6);
    this.interiorYaw += (interiorLookYaw(options.steerNorm * 0.58) - this.interiorYaw) * smooth;
    this.interiorRoll += (clamp(options.roll, -0.2, 0.2) * 0.7 - this.interiorRoll) * smooth;
    this.tickShake(safeDt);
    const shake = this._shakeEnabled
      ? shakeOffset(shakeIntensity(options.speed, options.maxSpeed, this.impactShake), this.shakeTime, 2)
      : { x: 0, y: 0, z: 0 };
    this.camera.position.set(px + shake.x * 0.4, options.eyeY + shake.y * 0.4, pz + shake.z * 0.4);
    const yaw = heading + this.interiorYaw;
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(px + Math.sin(yaw) * 10, options.eyeY - 0.35, pz + Math.cos(yaw) * 10);
    this.camera.rotateZ(this.interiorRoll);
    const speedFrac = clamp(options.speed / Math.max(1, options.maxSpeed), 0, 1.2);
    let fovTarget = this._baseFov + 6 + speedFrac * 5;
    if (options.nitro) fovTarget += 5;
    this.fov = smoothDamp(this.fov, fovTarget, this.fovVel, 0.28, safeDt);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
    this.dampedPivot.set(x, 1.0, z);
    this.hasPivot = true;
  }

  private tickShake(safeDt: number): void {
    this.shakeTime += safeDt;
    this.impactShake *= Math.exp(-6 * safeDt);
    if (this.impactShake < 0.005) this.impactShake = 0;
  }

  update(dt: number, focus: THREE.Vector3, options: CameraUpdateOptions): void {
    const safeDt = clamp(dt, 0.0001, 0.08);
    this.sinceUserLook += safeDt;
    this.sinceUserZoom += safeDt;
    this.cinematicTime += safeDt;
    this.tickShake(safeDt);
    const speedFrac = options.driving ? clamp(options.speed / Math.max(1, options.maxSpeed), 0, 1.2) : clamp(options.speed / 8, 0, 1);

    // Blick etwas voraus beim Fahren.
    const sinH = Math.sin(options.heading);
    const cosH = Math.cos(options.heading);
    const lookAhead = options.driving ? clamp(options.speed * 0.16, 0, 6.5) : clamp(options.speed * 0.12, 0, 1.2);
    this.pivot.set(focus.x + sinH * lookAhead, focus.y + (options.driving ? 1.25 : 1.55), focus.z + cosH * lookAhead);

    if (!this.hasPivot) {
      this.hasPivot = true;
      this.dampedPivot.copy(this.pivot);
      this.azimuth = this.targetAzimuth;
      this.polar = this.targetPolar;
    }

    // Zielpunkt kritisch gedämpft nachführen.
    this.dampedPivot.x = smoothDamp(this.dampedPivot.x, this.pivot.x, this.pivotVel.x, 0.09, safeDt);
    this.dampedPivot.y = smoothDamp(this.dampedPivot.y, this.pivot.y, this.pivotVel.y, 0.12, safeDt);
    this.dampedPivot.z = smoothDamp(this.dampedPivot.z, this.pivot.z, this.pivotVel.z, 0.09, safeDt);

    // Kino-Kamera: langsamer Schwenk seitlich/über dem Auto, kein Zurückzentrieren.
    if (options.driving && options.cinematic) {
      const behind = options.heading + Math.PI;
      this.targetAzimuth = behind + Math.sin(this.cinematicTime * 0.32) * 1.05;
      this.targetPolar = 0.95 + Math.sin(this.cinematicTime * 0.21) * 0.08;
      this.userDistance = 10.5;
      this.sinceUserZoom = -10;
    }

    // Orbit-Winkel weich nachführen.
    const orbitSmooth = 1 - Math.exp(-safeDt * 16);
    this.azimuth += angleDifference(this.targetAzimuth, this.azimuth) * orbitSmooth;
    this.polar += (this.targetPolar - this.polar) * orbitSmooth;

    // Beim Fahren richtet sich die Kamera nach kurzer Zeit sanft wieder hinter dem Auto aus.
    if (options.driving && !options.cinematic && this.sinceUserLook > 1.0 && options.speed > 2) {
      const behind = options.heading + Math.PI;
      const prev = this.targetAzimuth;
      this.targetAzimuth = recenterAzimuth(prev, behind, safeDt, options.speed, this._recenterFactor);
      const rate = 1 - Math.exp(-safeDt * clamp(options.speed / 10, 0.25, 1.4) * this._recenterFactor);
      // Auch die Neigung langsam in die Standard-Fahrperspektive zurückführen.
      this.targetPolar += (1.16 - this.targetPolar) * rate * 0.35;
    }

    // Abstand: etwas weiter bei Tempo, Zoom per Rad wird langsam zurückgesetzt.
    if (options.driving && options.cinematic) {
      this.targetDistance = this.userDistance + speedFrac * 0.9;
    } else {
      if (this.sinceUserZoom > 3) {
        const baseDistance = options.driving
          ? DRIVE_DISTANCE * this._driveDistanceScale
          : ON_FOOT_DISTANCE;
        this.userDistance = smoothDamp(this.userDistance, baseDistance, this.distVel, 1.6, safeDt);
      }
      this.targetDistance = this.userDistance + speedFrac * (options.driving ? 0.9 : 0);
    }

    const sinPolar = Math.sin(this.polar);
    const dirX = sinPolar * Math.sin(this.azimuth);
    const dirY = Math.cos(this.polar);
    const dirZ = sinPolar * Math.cos(this.azimuth);
    this.tempDir.set(dirX, dirY, dirZ).normalize();

    // Kollisionsschutz gegen Wände: AABB-Strahl (Stadt) oder Mesh-Raycast (Showcase).
    let allowedDistance = this.targetDistance;
    if (this.collisionBoxes.length > 0) {
      allowedDistance = springArmDistance(
        this.dampedPivot,
        this.tempDir,
        this.targetDistance,
        this.collisionBoxes,
        WALL_MARGIN,
        0.8,
      );
    } else if (this.collisionTargets.length > 0) {
      this.raycaster.set(this.dampedPivot, this.tempDir);
      this.raycaster.near = 0.05;
      this.raycaster.far = this.targetDistance + WALL_MARGIN;
      const hits = this.raycaster.intersectObjects(this.collisionTargets, true);
      if (hits.length > 0) {
        const hit = hits[0]!;
        allowedDistance = clamp(hit.distance - WALL_MARGIN, 0.8, this.targetDistance);
      }
    }
    if (allowedDistance < this.currentDistance) {
      // Sofort reinziehen, damit die Kamera nicht in der Wand steckt.
      this.currentDistance = allowedDistance;
    } else {
      // Langsam herausfahren.
      this.currentDistance = smoothDamp(this.currentDistance, allowedDistance, this.distVel, 0.75, safeDt);
    }
    if (this.currentDistance > this.targetDistance) this.currentDistance = this.targetDistance;

    this.desiredPos.copy(this.dampedPivot).addScaledVector(this.tempDir, this.currentDistance);
    if (this.desiredPos.y < 0.45) this.desiredPos.y = 0.45;
    this.camera.position.copy(this.desiredPos);

    // Blickziel leicht vor dem Zielpunkt (Fahrzeug bleibt unten im Bild).
    this.tempForward.set(sinH, 0, cosH);
    this.lookTarget.copy(this.dampedPivot).addScaledVector(this.tempForward, options.driving ? 1.6 : 0.4);
    this.camera.lookAt(this.lookTarget);

    // Leichter Shake bei Tempo und kurzer Unfall-Impuls.
    if (this._shakeEnabled) {
      const intensity = shakeIntensity(options.speed, options.maxSpeed, this.impactShake);
      if (intensity > 0.0001) {
        const off = shakeOffset(intensity, this.shakeTime, 0);
        this.camera.position.x += off.x;
        this.camera.position.y += off.y;
        this.camera.position.z += off.z;
      }
    }

    // Dynamischer FOV-Boost (steigt mit Tempo, Nitro zusaetzlich).
    let fovTarget = this._baseFov;
    if (options.driving) {
      fovTarget = driveFovTarget(this._baseFov, options.speed, options.maxSpeed, options.nitro);
    } else if (options.sprint) {
      fovTarget += 4;
    }
    this.fov = smoothDamp(this.fov, fovTarget, this.fovVel, 0.28, safeDt);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  dispose(): void {
    this.collisionTargets.length = 0;
    this.collisionBoxes.length = 0;
    this.hasPivot = false;
    this.interiorYaw = 0;
    this.interiorRoll = 0;
  }
}
