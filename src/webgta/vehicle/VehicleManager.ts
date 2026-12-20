import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import {
  carCameraDistanceFactor,
  lookSensitivityFactor,
  type CarCameraDistance,
  type CarCameraMode,
  type CarCameraRecenter,
  type JoystickMode,
  type LookSensitivity,
  type SteeringSensitivity,
} from '../save/SaveManager';
import type { VehicleAudio } from '../audio/VehicleAudio';
import type { ThirdPersonCamera } from '../render/camera';
import { nextCarCameraMode, recenterStrengthFactor } from '../render/cameraLogic';
import type { VehicleEffects } from './VehicleEffects';
import { VehiclePhysics, IDLE_INPUT, computeRpm, type ColliderBox, type VehicleInputState } from './VehiclePhysics';
import { TIRE_IDS, tireWorldPosition } from './tires';
import { DrivingInputProcessor, type RawDrivingInput } from './drivingInput';
import { VehicleRig, type RigVisualState } from './VehicleRig';
import { interiorEyeOffset, shouldRenderInterior } from './carView';
import type { VehicleTemplateCache } from './VehicleAssets';
import { getGroundHeight, getRampHeight } from '../world/cityPlan';
import { clamp, getVehicleSpec, lerp, type VehicleSpec } from './vehicleData';
import { computePerformance, defaultTuning, sanitizeTuning, type VehicleTuning } from './tuning';
import { applyConditionToSpec, sanitizeVehicleCondition, type VehicleCondition } from './condition';

export interface VehicleManagerOptions {
  scene: THREE.Scene;
  input: InputManager;
  effects: VehicleEffects;
  camera: ThirdPersonCamera;
  audio: VehicleAudio;
  templates: VehicleTemplateCache;
  bus?: EventBus<WebGtaEvents>;
  colliders?: readonly ColliderBox[];
}

interface VehicleEntry {
  id: string;
  physics: VehiclePhysics;
  rig: VehicleRig;
  indicator: -1 | 0 | 1;
  indicatorHold: number;
  skidAccum: number;
  smokeTimer: number;
  flameTimer: number;
  damageSmokeTimer: number;
  sparkTimer: number;
  flameSide: number;
  burnTimer: number;
  explodedHandled: boolean;
  prevNitro: boolean;
  prevBrake: boolean;
  prevShiftCount: number;
  prevGear: number;
  throttleInput: number;
  rpm: number;
  gear: number;
  /** Effekt-Takt für Qualm/Funken bei platten Reifen. */
  flatFxTimer: number;
  /** Optionaler Auflieger (Sattelzug) mit eigener Darstellung. */
  trailer?: { rig: VehicleRig };
  /** Gebrauchtwagen-Zustand (v7.5): wirkt in Spec/Leistung/Anzeige. */
  condition?: VehicleCondition;
}

const EXIT_CLEARANCE = 0.85;
const ENTER_RANGE = 4.5;

/**
 * Verwaltet alle Fahrzeuge: feste Physikschritte, Kollision mit Stadt-Boxen,
 * Ein-/Aussteigen mit Sicherheitsprüfung, visuelle Aufbereitung, Effekt-Auslösung
 * und Motorsound für das aktive Fahrzeug.
 */
export class VehicleManager {
  readonly vehicles: VehicleEntry[] = [];
  active: VehicleEntry | null = null;

  private readonly scene: THREE.Scene;
  private readonly input: InputManager;
  private readonly effects: VehicleEffects;
  private readonly camera: ThirdPersonCamera;
  private readonly audio: VehicleAudio;
  private readonly templates: VehicleTemplateCache;
  private readonly bus?: EventBus<WebGtaEvents>;
  private readonly colliders: ColliderBox[] = [];

  private readonly playerPos = new THREE.Vector3();
  private onFoot = false;
  private footHeading = 0;
  private readonly driveInput = new DrivingInputProcessor();
  private rainIntensity = 0;
  private weatherWetness = 0;
  private weatherSnow = 0;
  private disposed = false;
  /** Innenansicht (Cockpit) aktiv? */
  private interiorView = false;
  /** Aktive Fahrzeug-Kamera (Nah/Mittel/Fern/Ego/Kino). */
  private cameraMode: CarCameraMode = 'medium';
  private lookSensitivity: LookSensitivity = 'normal';
  private pointerSensitivity = 1;
  /** Letzte Außen-Kamera, zu der Ego/Kino zurückkehren. */
  private lastExteriorMode: 'near' | 'medium' | 'far' = 'medium';
  /** Fotomodus aktiv: Außenansicht zeigen, damit das Auto im Foto sichtbar bleibt. */
  private photoMode = false;
  /** Abblendlicht an (Standard true, additiv v8.9: Polizei kontrolliert Licht bei Nacht). */
  private headlightsOnValue = true;

  private readonly tempA = new THREE.Vector3();
  private readonly tempB = new THREE.Vector3();
  private readonly tempC = new THREE.Vector3();

  constructor(options: VehicleManagerOptions) {
    this.scene = options.scene;
    this.input = options.input;
    this.effects = options.effects;
    this.camera = options.camera;
    this.audio = options.audio;
    this.templates = options.templates;
    this.bus = options.bus;
    if (options.colliders) {
      for (const box of options.colliders) this.colliders.push(box);
    }
  }

  setColliders(boxes: readonly ColliderBox[]): void {
    this.colliders.length = 0;
    for (const box of boxes) this.colliders.push(box);
  }

  addCollider(box: ColliderBox): void {
    this.colliders.push(box);
  }

  // ------------------------------------------------------------ Fahrzeuge anlegen

  spawnVehicle(
    specId: string,
    x: number,
    z: number,
    heading: number,
    tuning?: VehicleTuning,
    condition?: Partial<VehicleCondition>,
  ): VehicleEntry {
    const baseSpec = getVehicleSpec(specId);
    const cleanCondition = condition ? sanitizeVehicleCondition(condition) : undefined;
    // Gebrauchtwagen-Zustand kommt in der Fahrzeug-Spec an (Leistung, Bremsen, Grip, Anzeige).
    const spec = cleanCondition ? applyConditionToSpec(baseSpec, cleanCondition) : baseSpec;
    const physics = new VehiclePhysics(spec);
    physics.reset(x, z, heading);
    const rig = new VehicleRig(baseSpec);
    rig.root.position.set(x, 0, z);
    rig.root.rotation.y = heading;
    this.scene.add(rig.root);
    let trailerRig: VehicleRig | undefined;
    if (spec.trailerSpecId) {
      const trailerSpec = getVehicleSpec(spec.trailerSpecId);
      trailerRig = new VehicleRig(trailerSpec);
      trailerRig.root.position.set(physics.trailerPose.x, 0, physics.trailerPose.z);
      trailerRig.root.rotation.y = physics.trailerPose.heading;
      this.scene.add(trailerRig.root);
      if (trailerSpec.glb) {
        void this.templates.load(trailerSpec.glb, trailerSpec).then((template) => {
          if (!template || this.disposed) return;
          if (!trailerRig!.usesTemplate) {
            trailerRig!.applyTemplate(template);
            trailerRig!.applyTuning(defaultTuning());
          }
        });
      }
    }
    const entry: VehicleEntry = {
      id: `${specId}_${this.vehicles.length}`,
      physics,
      rig,
      indicator: 0,
      indicatorHold: 0,
      skidAccum: 0,
      smokeTimer: 0,
      flameTimer: 0,
      damageSmokeTimer: 0,
      sparkTimer: 0,
      flameSide: 0,
      burnTimer: 0,
      explodedHandled: false,
      prevNitro: false,
      prevBrake: false,
      prevShiftCount: 0,
      prevGear: 1,
      throttleInput: 0,
      rpm: 850,
      gear: 1,
      flatFxTimer: 0,
      trailer: trailerRig ? { rig: trailerRig } : undefined,
      condition: cleanCondition,
    };
    this.vehicles.push(entry);
    this.setTuning(entry, tuning ?? defaultTuning());

    // CC0-GLB im Hintergrund laden und die prozedurale Karosserie ersetzen, sobald verfügbar.
    if (spec.glb) {
      void this.templates.load(spec.glb, spec).then((template) => {
        if (!template || this.disposed) return;
        if (this.vehicles.includes(entry) && !entry.rig.usesTemplate) {
          entry.rig.applyTemplate(template);
          // Nach dem Modellwechsel Optik/Tuning erneut anwenden (Räder/Felgen sind neu).
          entry.rig.applyTuning(entry.physics.tuning);
        }
      });
    }
    return entry;
  }

  /** Setzt Tuning (Leistung + Optik) für ein Fahrzeug; NPC-Autos bleiben bei Serie. */
  setTuning(entry: VehicleEntry, tuning: VehicleTuning): void {
    const clean = sanitizeTuning(tuning);
    entry.physics.tuning = clean;
    entry.physics.performance = computePerformance(clean, entry.physics.spec.maxSpeed);
    entry.rig.applyTuning(clean);
  }

  // ------------------------------------------------------------ Ein-/Aussteigen

  /** Startet im angegebenen Fahrzeug (Spieler sitzt am Steuer). */
  enterVehicle(entry: VehicleEntry): boolean {
    if (entry.physics.destroyed) return false;
    if (entry.physics.isTrailer || entry.physics.spec.category === 'train') return false;
    this.active = entry;
    this.onFoot = false;
    this.driveInput.reset();
    this.camera.snapBehind(entry.physics.heading);
    this.bus?.emit('onVehicleEnter', {
      vehicleId: entry.id,
      playerId: 'player',
      vehicleClass: entry.physics.spec.classId,
    });
    return true;
  }

  private isPositionFree(x: number, z: number, margin = 0.4): boolean {
    for (let i = 0; i < this.colliders.length; i += 1) {
      const box = this.colliders[i]!;
      if (x > box.minX - margin && x < box.maxX + margin && z > box.minZ - margin && z < box.maxZ + margin) {
        return false;
      }
    }
    for (const entry of this.vehicles) {
      if (entry.physics.destroyed) continue;
      const spec = entry.physics.spec;
      const dx = x - entry.physics.x;
      const dz = z - entry.physics.z;
      const sinH = Math.sin(entry.physics.heading);
      const cosH = Math.cos(entry.physics.heading);
      const localX = dx * cosH - dz * sinH;
      const localZ = dx * sinH + dz * cosH;
      if (Math.abs(localX) < spec.halfWidth + margin && Math.abs(localZ) < spec.halfLength + margin) {
        return false;
      }
    }
    return true;
  }

  /** Steigt aus dem aktiven Fahrzeug aus, wenn ein freier Platz neben dem Auto existiert. */
  exitVehicle(): boolean {
    const entry = this.active;
    if (!entry) return false;
    const spec = entry.physics.spec;
    const candidates: Array<{ x: number; z: number }> = [];
    const offsets: Array<[number, number]> = [
      [spec.halfWidth + EXIT_CLEARANCE, 0],
      [-(spec.halfWidth + EXIT_CLEARANCE), 0],
      [0, -(spec.halfLength + EXIT_CLEARANCE)],
      [0, spec.halfLength + EXIT_CLEARANCE],
    ];
    for (const [lx, lz] of offsets) {
      const world = this.localToWorld(entry.physics.x, entry.physics.z, entry.physics.heading, lx, lz, this.tempA);
      candidates.push({ x: world.x, z: world.z });
    }
    for (const candidate of candidates) {
      if (this.isPositionFree(candidate.x, candidate.z)) {
        this.playerPos.set(candidate.x, 0, candidate.z);
        this.footHeading = entry.physics.heading;
        this.onFoot = true;
        this.active = null;
        this.driveInput.reset();
        this.audio.silenceEngine();
        this.bus?.emit('onVehicleExit', { vehicleId: entry.id, playerId: 'player' });
        return true;
      }
    }
    this.bus?.emit('onNotification', {
      text: 'Kein freier Platz zum Aussteigen.',
      tone: 'warning',
      durationMs: 1500,
    });
    return false;
  }

  toggleVehicle(): void {
    if (this.active) {
      this.exitVehicle();
      return;
    }
    // Nächstes erreichbares, fahrbereites Fahrzeug in der Nähe suchen.
    let best: VehicleEntry | null = null;
    let bestDist = ENTER_RANGE;
    for (const entry of this.vehicles) {
      if (entry.physics.destroyed || entry.physics.isTrailer || entry.physics.spec.category === 'train') continue;
      const dist = Math.max(
        0,
        Math.hypot(entry.physics.x - this.playerPos.x, entry.physics.z - this.playerPos.z) -
          Math.max(0, entry.physics.spec.halfLength - 2.4),
      );
      if (dist <= bestDist) {
        best = entry;
        bestDist = dist;
      }
    }
    if (best) {
      this.enterVehicle(best);
    } else {
      this.bus?.emit('onNotification', {
        text: 'Kein Fahrzeug in der Nähe.',
        tone: 'info',
        durationMs: 1500,
      });
    }
  }

  private localToWorld(x: number, z: number, heading: number, lx: number, lz: number, out: THREE.Vector3): THREE.Vector3 {
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    out.set(x + lx * cosH + lz * sinH, 0, z - lx * sinH + lz * cosH);
    return out;
  }

  // ------------------------------------------------------------ Eingabe

  private readDrivingInput(dt: number, entry: VehicleEntry): VehicleInputState {
    const axes = this.input.getVirtualAxes();
    const raw: RawDrivingInput = {
      forward: this.input.isDown('forward'),
      backward: this.input.isDown('backward'),
      left: this.input.isDown('left'),
      right: this.input.isDown('right'),
      stickX: axes.x,
      stickY: axes.y,
      handbrake: this.input.isDown('handbrake'),
      nitro: this.input.isDown('sprint'),
    };
    const state = this.driveInput.update(dt, raw, entry.physics.speed, entry.physics.spec.maxSpeed);
    state.bucketHold = this.input.isDown('vehicleAction');
    return state;
  }

  /** Aktuelle geglättete Fahr-Eingabe (für Debug/Anzeige). */
  getDrivingInputState(): { steer: number; throttle: number; brake: number } {
    return { steer: this.driveInput.steer, throttle: this.driveInput.throttle, brake: this.driveInput.brake };
  }

  /** Lenk-Empfindlichkeit aus den Einstellungen anwenden. */
  setSteeringSensitivity(sensitivity: SteeringSensitivity): void {
    this.driveInput.setSensitivity(sensitivity);
  }

  /** Joystick-Modus (analog/digital) aus den Einstellungen anwenden. */
  setJoystickMode(mode: JoystickMode): void {
    this.driveInput.setJoystickMode(mode);
  }

  /** Kamera-Empfindlichkeit (Maus-/Touch-Blick) für die Fahrkamera anwenden. */
  setLookSensitivity(sensitivity: LookSensitivity): void {
    this.lookSensitivity = sensitivity;
    this.applyLookScale();
  }

  /** Zusätzlicher Maus-Empfindlichkeitsfaktor 0,5..2 (additiv ab v8.5). */
  setPointerSensitivity(scale: number): void {
    this.pointerSensitivity = Number.isFinite(scale) ? Math.max(0.1, Math.min(4, scale)) : 1;
    this.applyLookScale();
  }

  private applyLookScale(): void {
    this.camera.setLookSensitivityScale(lookSensitivityFactor(this.lookSensitivity) * this.pointerSensitivity);
  }

  /** Sichtfeld (60..100 Grad) für die Fahrkamera setzen (additiv ab v8.5). */
  setFieldOfView(fov: number): void {
    this.camera.setBaseFov(fov);
  }

  /** Abstand der Fahrkamera (Weit/Mittel/Nah) anwenden. */
  setCarCameraDistance(distance: CarCameraDistance): void {
    this.camera.setDriveDistanceScale(carCameraDistanceFactor(distance));
    this.lastExteriorMode = distance;
    if (this.cameraMode === 'near' || this.cameraMode === 'medium' || this.cameraMode === 'far') {
      this.cameraMode = distance;
      this.interiorView = false;
    }
  }

  /** Rückzentrierung hinter dem Auto (Aus/Niedrig/Normal/Stark). */
  setCarCameraRecenter(strength: CarCameraRecenter): void {
    this.camera.setRecenterStrength(recenterStrengthFactor(strength));
  }

  /** Kamerawackeln bei Tempo/Unfall an/aus. */
  setCameraShake(enabled: boolean): void {
    this.camera.setShakeEnabled(enabled === true);
  }

  /** Fahrzeug-Kamera setzen (Nah/Mittel/Fern/Ego/Kino). `notify` sendet Events. */
  setCameraMode(mode: CarCameraMode, notify = false): void {
    if (mode === 'ego') {
      this.setInteriorView(true, notify);
      return;
    }
    if (mode === 'cinematic') {
      this.cameraMode = 'cinematic';
      this.interiorView = false;
      if (notify) this.emitCameraMode();
      return;
    }
    this.lastExteriorMode = mode;
    this.camera.setDriveDistanceScale(carCameraDistanceFactor(mode));
    this.cameraMode = mode;
    this.interiorView = false;
    if (notify) this.emitCameraMode();
  }

  /** Kamera-Zyklus Nah → Mittel → Fern → Ego → Kino → Nah (Taste V / Touch-Knopf). */
  cycleCameraMode(): void {
    this.setCameraMode(nextCarCameraMode(this.cameraMode), true);
  }

  private emitCameraMode(): void {
    this.bus?.emit('onCarViewChange', { view: this.cameraMode === 'ego' ? 'interior' : 'exterior' });
    this.bus?.emit('onCarCameraModeChange', { mode: this.cameraMode });
  }

  /** Fahrzeug-Ansicht setzen (außen/innen). `notify` sendet onCarViewChange. */
  setInteriorView(active: boolean, notify = false): void {
    const next = active === true;
    const nextMode: CarCameraMode = next ? 'ego' : this.lastExteriorMode;
    const changed = this.interiorView !== next || this.cameraMode !== nextMode;
    this.interiorView = next;
    this.cameraMode = nextMode;
    if (!next) this.camera.setDriveDistanceScale(carCameraDistanceFactor(this.lastExteriorMode));
    if (notify && changed) this.emitCameraMode();
  }

  /** Ansicht umschalten (Taste V / Touch-Knopf / Menü). */
  toggleInteriorView(): void {
    this.setInteriorView(!this.interiorView, true);
  }

  get isInteriorView(): boolean {
    return this.interiorView;
  }

  /** Abblendlicht an/aus (Standard an). */
  get headlightsOn(): boolean {
    return this.headlightsOnValue;
  }

  setHeadlights(on: boolean): void {
    this.headlightsOnValue = on === true;
  }

  /** Abblendlicht umschalten; Rückgabe = neuer Zustand. */
  toggleHeadlights(): boolean {
    this.headlightsOnValue = !this.headlightsOnValue;
    return this.headlightsOnValue;
  }

  get activeCameraMode(): CarCameraMode {
    return this.cameraMode;
  }

  /** Fotomodus: Innenansicht pausieren, damit das Auto von außen fotografiert werden kann. */
  setPhotoMode(active: boolean): void {
    this.photoMode = active === true;
    const activeEntry = this.active;
    if (activeEntry) {
      activeEntry.rig.setInteriorView(this.interiorView && !this.photoMode);
    }
  }

  /** Regenstärke 0..1 (für Scheibenwischer am Spielerauto); Nässe der Straße 0..1; Schneedecke 0..1. */
  setWeatherRain(rain: number, wetness?: number, snow?: number): void {
    this.rainIntensity = Number.isFinite(rain) ? clamp(rain, 0, 1) : 0;
    const wet = Number.isFinite(wetness) ? (wetness as number) : this.rainIntensity;
    this.weatherWetness = clamp(wet, 0, 1);
    this.weatherSnow = Number.isFinite(snow) ? clamp(snow as number, 0, 1) : 0;
  }

  // ------------------------------------------------------------ Fester Physikschritt

  /** Geländehöhe ohne Stunt-Rampen (Rampen setzt CityLifeSystem als physics.y). */
  private terrainHeightAt = (x: number, z: number): number => {
    if (getRampHeight(x, z) !== null) return 0;
    return getGroundHeight(x, z);
  };

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    for (const entry of this.vehicles) {
      const isPlayer = entry === this.active;
      const input = isPlayer ? this.readDrivingInput(dt, entry) : IDLE_INPUT;
      entry.throttleInput = isPlayer ? input.throttle : 0;
      entry.physics.step(dt, input, this.colliders, {
        wetness: this.weatherWetness,
        snow: this.weatherSnow,
        groundHeight: this.terrainHeightAt,
      });

      // Motorrad-Sturz bei Vollbremsung: Hinweis + Schaden-Event + Kamera-Ruck.
      if (entry.physics.justCrashed) {
        this.audio.playImpact(0.9);
        this.effects.spawnCollisionSparks(entry.physics.x, 0.4, entry.physics.z, 3);
        if (isPlayer) this.camera.addImpactShake(0.9);
        this.bus?.emit('onNotification', {
          text: 'Sturz! Bei Vollbremsung mit dem Motorrad nicht zu stark zupacken.',
          tone: 'warning',
          durationMs: 2400,
        });
        this.bus?.emit('onVehicleDamage', {
          vehicleId: entry.id,
          health: entry.physics.health,
          maxHealth: entry.physics.spec.maxHealth,
          amount: 12,
        });
      }

      // Aufpralle: Funken, Schaden-Event, Aufprallsound.
      for (const impact of entry.physics.impacts) {
        this.effects.spawnCollisionSparks(impact.x, 0.55, impact.z, impact.strength);
        this.audio.playImpact(clamp(impact.strength / 9, 0.3, 1.6));
        if (isPlayer) this.camera.addImpactShake(clamp(impact.strength / 9, 0.25, 1.4));
        this.bus?.emit('onVehicleDamage', {
          vehicleId: entry.id,
          health: entry.physics.health,
          maxHealth: entry.physics.spec.maxHealth,
          amount: impact.damage,
        });
        if (isPlayer) {
          this.bus?.emit('onDamage', {
            targetId: entry.id,
            targetKind: 'vehicle',
            amount: impact.damage,
            health: entry.physics.health,
            sourceId: 'collision',
            position: { x: entry.physics.x, y: 0.6, z: entry.physics.z },
          });
        }
      }

      // Explosion bei 0 HP.
      if (entry.physics.destroyed && !entry.explodedHandled) {
        entry.explodedHandled = true;
        entry.burnTimer = 14;
        this.effects.spawnExplosion(entry.physics.x, 0.4, entry.physics.z);
        this.audio.playExplosion();
        this.bus?.emit('onVehicleExplode', {
          vehicleId: entry.id,
          position: { x: entry.physics.x, y: 0.4, z: entry.physics.z },
        });
      }

      // Nitro-Event nur bei Zustandswechsel.
      if (entry.physics.nitroActive !== entry.prevNitro) {
        entry.prevNitro = entry.physics.nitroActive;
        this.bus?.emit('onVehicleNitro', { vehicleId: entry.id, active: entry.physics.nitroActive });
      }
    }
  }

  // ------------------------------------------------------------ Render-/Frame-Update

  /** Nur LOD/Schatten der geparkten Fahrzeuge aktualisieren (wenn der Spieler zu Fuß unterwegs ist). */
  updateLodOnly(camPos: THREE.Vector3): void {
    if (this.disposed) return;
    for (const entry of this.vehicles) {
      const p = entry.physics;
      const distSq = (p.x - camPos.x) ** 2 + (p.z - camPos.z) ** 2;
      const far = distSq > 62 * 62;
      entry.rig.setLod(far);
      if (far) entry.rig.setSpotEnabled(false);
    }
  }

  update(dt: number): void {
    if (this.disposed) return;
    const safeDt = clamp(dt, 0.0001, 0.08);

    // Ein-/Aussteigen einmal pro Frame (unabhängig vom festen Schritt).
    if (this.input.wasPressed('enterVehicle')) {
      this.toggleVehicle();
    }
    // Kamera umschalten (Taste V / Touch-Knopf): Nah → Mittel → Fern → Ego → Kino.
    if (this.input.wasPressed('cameraView') && this.active) {
      this.cycleCameraMode();
    }
    // Fahrrad: Bunny-Hop mit Sprungtaste (Leertaste / Touch).
    if (this.active && this.active.physics.isBicycle && this.input.wasPressed('jump')) {
      this.active.physics.hop();
    }
    // Sonderfunktion (Taste X bzw. E / Touch-Knopf AKTION): Gabel, Schaufel, Mulde, Türen, Auflieger, Ladung.
    // Bei Totalschaden holt AKTION das Wrack per Abschleppen notdürftig zurück (Motor wieder an).
    if ((this.input.wasPressed('vehicleAction') || this.input.wasPressed('interact')) && this.active) {
      const entry = this.active;
      if (entry.physics.destroyed && this.towActiveVehicle()) {
        // bereits benachrichtigt
      } else if (entry.physics.triggerAction()) {
        this.bus?.emit('onNotification', {
          text: entry.physics.lastActionMessage,
          tone: 'info',
          durationMs: 1800,
        });
        if (entry.physics.isBicycle && entry.physics.lastActionMessage === 'Außer Puste – kurz rollen lassen') {
          this.audio.playShift();
        }
      }
    }

    for (const entry of this.vehicles) {
      const isPlayer = entry === this.active;
      this.updateVehicleVisual(entry, safeDt, isPlayer);
    }

    // Kamera: Maus-Deltas (Pointer-Lock oder rechte Maustaste) + Rad.
    const look = this.input.consumeMouseDelta();
    this.camera.addLookDelta(look.x, look.y);
    const wheel = this.input.consumeWheel();
    if (wheel !== 0) this.camera.addZoom(wheel * 0.8);

    const active = this.active;
    if (active) {
      const p = active.physics;
      // Motorsound aus echtem Gang/Drehzahl der Physik (Automatikgetriebe).
      const fallback = computeRpm(p.speed, p.spec.maxSpeed, p.spec.gearCount, active.throttleInput);
      const rpm = p.rpm > 0 ? p.rpm : fallback.rpm;
      active.gear = p.gear;
      active.rpm = lerp(active.rpm, rpm, 1 - Math.exp(-safeDt * 12));
      if (p.shiftCount !== active.prevShiftCount) {
        active.prevShiftCount = p.shiftCount;
        this.audio.playShift();
      }
      active.prevGear = p.gear;
      const interiorAllowed = this.canUseInterior(p.spec);
      if (shouldRenderInterior(true, this.interiorView && interiorAllowed, this.photoMode)) {
        const spec = p.spec;
        const eye = interiorEyeOffset(spec);
        this.camera.updateInterior(safeDt, p.x, p.z, p.heading, {
          eyeX: eye.x,
          eyeY: eye.y,
          eyeZ: eye.z,
          steerNorm: p.steer / 0.58,
          roll: active.rig.bodyRollAngle,
          speed: p.speed,
          maxSpeed: spec.maxSpeed,
          nitro: p.nitroActive,
        });
      } else {
        this.camera.update(safeDt, this.tempA.set(p.x, p.groundOffset + p.y, p.z), {
          heading: p.heading,
          speed: p.speed,
          maxSpeed: p.spec.maxSpeed,
          driving: true,
          sprint: false,
          nitro: p.nitroActive,
          cinematic: this.cameraMode === 'cinematic',
        });
      }
      this.audio.update(safeDt, {
        rpm: active.rpm,
        load: active.throttleInput,
        speed: p.speed,
        // Nasser Asphalt: mehr Reifenquietschen (Slip-Anteil steigt mit Nässe).
        slip: Math.min(1, p.slip * (1 + 0.75 * this.weatherWetness)),
        nitro: p.nitroActive,
        siren: p.spec.hasLightbar && !p.destroyed,
        engineKind: this.engineKindFor(p.profile.family, p.spec.id, p.spec.name),
        tone: p.profile.engineTone,
      });
    } else {
      this.audio.update(safeDt, {
        rpm: 850,
        load: 0,
        speed: 0,
        slip: 0,
        nitro: false,
        siren: false,
      });
      this.camera.update(safeDt, this.tempA.copy(this.playerPos), {
        heading: this.footHeading,
        speed: 0,
        maxSpeed: 8,
        driving: false,
        sprint: this.input.isDown('sprint'),
        nitro: false,
      });
    }
  }

  private canUseInterior(spec: VehicleSpec): boolean {
    const cat = spec.category;
    return cat !== 'bike' && cat !== 'bicycle' && cat !== 'train' && cat !== 'trailer';
  }

  private engineKindFor(family: string | undefined, specId: string, name: string): 'car' | 'truck' | 'bike' | 'none' {
    if (family === 'bicycle') return 'none';
    if (family === 'bike') return 'bike';
    if (family === 'truck' || family === 'bus' || family === 'construction' || family === 'train') return 'truck';
    if (specId === 'terraHauler' || /truck|lkw|hauler/i.test(name)) return 'truck';
    return 'car';
  }

  private updateVehicleVisual(entry: VehicleEntry, dt: number, isPlayer: boolean): void {
    const spec = entry.physics.spec;
    const p = entry.physics;
    const rig = entry.rig;

    rig.root.position.set(p.x, p.groundOffset + p.y, p.z);
    rig.root.rotation.y = p.heading;
    rig.setSpotEnabled(isPlayer && !p.destroyed);
    rig.setWipers(isPlayer && !p.destroyed && this.rainIntensity > 0.25);
    rig.setWetness(this.rainIntensity);
    rig.setSnow(this.weatherSnow);

    // Blinker: blinkt beim Lenken und läuft kurz nach.
    if (isPlayer && !p.destroyed) {
      const steerInput = this.driveInput.steer;
      if (Math.abs(steerInput) > 0.15) {
        entry.indicator = steerInput > 0 ? 1 : -1;
        entry.indicatorHold = 0.55;
      } else if (entry.indicatorHold > 0) {
        entry.indicatorHold -= dt;
        if (entry.indicatorHold <= 0) entry.indicator = 0;
      } else {
        entry.indicator = 0;
      }
    } else {
      entry.indicator = 0;
    }

    const healthFrac = p.health / spec.maxHealth;
    const state: RigVisualState = {
      vLong: p.vLong,
      speed: p.speed,
      steer: p.steer,
      accel: p.longitudinalAccel,
      braking: p.braking,
      handbrake: isPlayer && this.input.isDown('handbrake'),
      nitroActive: p.nitroActive,
      indicator: entry.indicator,
      healthFrac,
      lightbarOn: spec.hasLightbar && !p.destroyed,
      engineOn: !p.destroyed,
      headlightsOn: this.headlightsOnValue,
      lean: p.lean,
      lift: p.lift,
      bedTilt: p.bedTilt,
      doorsOpen: p.doorsOpen,
      pedaling: p.pedaling,
      rollScale: p.performance.bodyRollMul,
    };
    rig.updateVisual(dt, state);
    rig.setFlatTires(p.tireMask);
    rig.setCargoCount(p.cargo.count);

    // Auflieger (Sattelzug) mitbewegen und mitzeichnen.
    const trailer = entry.trailer;
    if (trailer) {
      const pose = p.trailerPose;
      trailer.rig.root.position.set(pose.x, 0, pose.z);
      trailer.rig.root.rotation.y = pose.heading;
      trailer.rig.setSpotEnabled(false);
      trailer.rig.updateVisual(dt, {
        vLong: p.vLong,
        speed: p.speed,
        steer: 0,
        accel: 0,
        braking: p.braking,
        handbrake: false,
        nitroActive: false,
        indicator: 0,
        healthFrac,
        lightbarOn: false,
        engineOn: !p.destroyed,
        headlightsOn: this.headlightsOnValue,
      });
      const tdx = pose.x - this.camera.getCamera().position.x;
      const tdz = pose.z - this.camera.getCamera().position.z;
      trailer.rig.setLod(tdx * tdx + tdz * tdz > 100 * 100);
    }

    // Plattfuß: Qualm an platten Reifen (alle Spielerfahrzeuge).
    if (p.tireMask !== 0 && !p.destroyed && p.speed > 1.2) {
      entry.flatFxTimer -= dt;
      if (entry.flatFxTimer <= 0) {
        entry.flatFxTimer = 0.09;
        for (const tire of TIRE_IDS) {
          if (!p.isTireFlat(tire)) continue;
          const pos = tireWorldPosition({ x: p.x, z: p.z, heading: p.heading, spec: p.spec }, tire);
          this.effects.spawnTireSmoke(pos.x, pos.y, pos.z, clamp(0.35 + p.speed / 30, 0, 1));
        }
      }
    } else {
      entry.flatFxTimer = 0;
    }

    // Innenansicht nur am aktiven Spielerauto und nicht im Fotomodus.
    const interiorActive = shouldRenderInterior(isPlayer, this.interiorView && this.canUseInterior(spec), this.photoMode);
    rig.setInteriorView(interiorActive);

    // LOD anhand der Kameradistanz (Innenansicht nie ausblenden).
    const camPos = this.camera.getCamera().position;
    const distSq = (p.x - camPos.x) ** 2 + (p.z - camPos.z) ** 2;
    rig.setLod(!interiorActive && distSq > 62 * 62);

    // ------------------------------------------------------------ Effekte
    // Drift oder kräftiges Bremsen: Skidmarks und Reifenrauch.
    if ((p.drifting || (p.braking && p.speed > 8)) && p.speed > 4.5) {
      entry.skidAccum += p.speed * dt;
      if (entry.skidAccum >= 0.3) {
        const length = entry.skidAccum * 1.35;
        for (const offset of rig.rearWheelOffsets) {
          rig.localToWorld(offset, p.x, p.z, p.heading, this.tempB);
          this.effects.dropSkid(this.tempB.x, this.tempB.z, p.heading, 0.3, length);
        }
        entry.skidAccum = 0;
      }
      entry.smokeTimer -= dt;
      if (entry.smokeTimer <= 0 && rig.rearWheelOffsets.length > 0) {
        entry.smokeTimer = 0.05 + (1 - p.slip) * 0.05;
        for (const offset of rig.rearWheelOffsets) {
          rig.localToWorld(offset, p.x, p.z, p.heading, this.tempB);
          this.effects.spawnTireSmoke(this.tempB.x, 0.25, this.tempB.z, clamp(p.slip + 0.2, 0, 1));
        }
      }
    } else {
      entry.skidAccum = 0;
      // Gischt: auf nasser Fahrbahn wirbelt Wasser hinter den Rädern hoch (günstig, vorhandener VFX-Pool).
      if (this.weatherWetness > 0.35 && p.speed > 6 && rig.rearWheelOffsets.length > 0) {
        entry.smokeTimer -= dt;
        if (entry.smokeTimer <= 0) {
          entry.smokeTimer = 0.14;
          const offset = rig.rearWheelOffsets[entry.flameSide % rig.rearWheelOffsets.length]!;
          rig.localToWorld(offset, p.x, p.z, p.heading, this.tempB);
          this.effects.spawnTireSmoke(
            this.tempB.x,
            0.22,
            this.tempB.z,
            0.18 * this.weatherWetness * clamp(p.speed / 20, 0.35, 1),
          );
        }
      }
    }

    // Auspuffflammen bei Nitro.
    if (p.nitroActive) {
      entry.flameTimer -= dt;
      if (entry.flameTimer <= 0) {
        entry.flameTimer = 0.035;
        const exhaust = rig.exhaustOffsets[entry.flameSide % rig.exhaustOffsets.length];
        entry.flameSide += 1;
        if (exhaust) {
          rig.localToWorld(exhaust, p.x, p.z, p.heading, this.tempB);
          this.effects.spawnExhaustFlame(
            this.tempB.x,
            exhaust.y,
            this.tempB.z,
            -Math.sin(p.heading),
            -Math.cos(p.heading),
            true,
          );
        }
      }
    }

    // Motorrauch & Funken bei Schaden, Rauch nach der Explosion.
    if (p.destroyed) {
      if (entry.burnTimer > 0) {
        entry.burnTimer -= dt;
        entry.damageSmokeTimer -= dt;
        if (entry.damageSmokeTimer <= 0) {
          entry.damageSmokeTimer = 0.07;
          rig.localToWorld(this.tempC.set(0, 0.9, spec.halfLength * 0.45), p.x, p.z, p.heading, this.tempB);
          this.effects.spawnDamageSmoke(this.tempB.x, 0.9, this.tempB.z, true);
        }
      }
    } else if (healthFrac < 0.55) {
      const heavy = healthFrac < 0.3;
      entry.damageSmokeTimer -= dt;
      if (entry.damageSmokeTimer <= 0) {
        entry.damageSmokeTimer = heavy ? 0.07 : 0.14;
        rig.localToWorld(this.tempC.set(0, spec.height * 0.72, spec.halfLength * 0.55), p.x, p.z, p.heading, this.tempB);
        this.effects.spawnDamageSmoke(this.tempB.x, spec.height * 0.72, this.tempB.z, heavy);
      }
      if (heavy) {
        entry.sparkTimer -= dt;
        if (entry.sparkTimer <= 0) {
          entry.sparkTimer = 0.3 + Math.random() * 0.35;
          rig.localToWorld(this.tempC.set(0, spec.height * 0.6, spec.halfLength * 0.6), p.x, p.z, p.heading, this.tempB);
          this.effects.spawnCollisionSparks(this.tempB.x, spec.height * 0.6, this.tempB.z, 2);
        }
      }
    }
  }

  get onFootActive(): boolean {
    return this.onFoot;
  }

  /** Schaden auf das aktive Fahrzeug (für Debug-Konsole/andere Module). */
  damageActive(amount: number): void {
    this.active?.physics.applyDamage(amount);
  }

  /**
   * Abschleppen: ein Wrack (Totalschaden, Motor aus) wird gegen eine Gebühr
   * notdürftig repariert. true = wurde abgeschleppt.
   */
  towActiveVehicle(): boolean {
    const entry = this.active;
    if (!entry || !entry.physics.destroyed) return false;
    const p = entry.physics;
    p.recoverFromWreck(0.35);
    p.repairTires();
    entry.rig.setFlatTires(0);
    entry.explodedHandled = false;
    entry.burnTimer = 0;
    entry.damageSmokeTimer = 0;
    this.bus?.emit('onNotification', {
      text: 'Abgeschleppt und notdürftig repariert. Motor läuft wieder – die Werkstatt gibt volle Reparatur.',
      tone: 'info',
      durationMs: 3200,
    });
    return true;
  }

  getDebugState(): {
    activeId: string | null;
    activeName: string | null;
    speedKmh: number;
    health: number;
    nitro: number;
    drifting: boolean;
    gear: number;
    rpm: number;
    surface: string;
    profile: string;
    absActive: boolean;
    tcActive: boolean;
    shifting: boolean;
    vehicles: number;
    onFoot: boolean;
    carView: 'exterior' | 'interior';
    cameraMode: CarCameraMode;
    category: string;
    lean: number;
    pedalStamina: number;
    pedalExhausted: boolean;
    pedaling: boolean;
    lift: number;
    bedTilt: number;
    doorsOpen: boolean;
    trailerCoupled: boolean;
    trailerX: number;
    trailerZ: number;
    trailerHeading: number;
          actionHint: string;
      passengers: number;
    list: Array<{ id: string; name: string; x: number; z: number; template: boolean; health: number }>;
  } {
    const active = this.active;
    const ap = active?.physics;
    return {
      activeId: active?.id ?? null,
      activeName: active?.physics.spec.name ?? null,
      speedKmh: active ? active.physics.speed * 3.6 : 0,
      health: active?.physics.health ?? 0,
      nitro: active?.physics.nitro ?? 0,
      drifting: active?.physics.drifting ?? false,
      gear: active?.gear ?? 0,
      rpm: active?.rpm ?? 0,
      surface: active?.physics.surface ?? 'asphalt',
      profile: active?.physics.profile.id ?? '',
      absActive: active?.physics.absActive ?? false,
      tcActive: active?.physics.tcActive ?? false,
      shifting: active?.physics.shifting ?? false,
      vehicles: this.vehicles.length,
      onFoot: this.onFoot,
      carView: this.interiorView ? 'interior' : 'exterior',
      cameraMode: this.cameraMode,
      category: ap?.spec.category ?? 'car',
      lean: ap?.lean ?? 0,
      pedalStamina: ap?.pedalStamina ?? 1,
      pedalExhausted: ap?.pedalExhausted ?? false,
      pedaling: ap?.pedaling ?? false,
      lift: ap?.lift ?? 0,
      bedTilt: ap?.bedTilt ?? 0,
      doorsOpen: ap?.doorsOpen ?? false,
      trailerCoupled: ap?.trailerCoupled ?? false,
      trailerX: ap?.trailerPose.x ?? 0,
      trailerZ: ap?.trailerPose.z ?? 0,
      trailerHeading: ap?.trailerPose.heading ?? 0,
      actionHint: ap?.actionHint ?? '',
      passengers: ap?.passengers ?? 0,
      list: this.vehicles.map((v) => ({
        id: v.id,
        name: v.physics.spec.name,
        x: Math.round(v.physics.x * 10) / 10,
        z: Math.round(v.physics.z * 10) / 10,
        template: v.rig.usesTemplate,
        health: Math.round(v.physics.health),
      })),
    };
  }

  /** Entfernt ein Fahrzeug (z. B. abgerückter Einsatzwagen) aus der Szene und der Liste. */
  despawnVehicle(entry: VehicleEntry): void {
    const index = this.vehicles.indexOf(entry);
    if (index < 0) return;
    if (this.active === entry) {
      this.active = null;
      this.onFoot = true;
    }
    this.vehicles.splice(index, 1);
    entry.rig.root.removeFromParent();
    entry.rig.dispose();
    entry.trailer?.rig.root.removeFromParent();
    entry.trailer?.rig.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.vehicles) {
      entry.rig.dispose();
      entry.trailer?.rig.dispose();
    }
    this.vehicles.length = 0;
    this.active = null;
  }
}
