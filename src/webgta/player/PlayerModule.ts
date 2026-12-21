import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents, WeaponId } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { combinePlayerMove } from '../core/analogInput';
import { lookSensitivityFactor, type CrouchMode, type LookSensitivity } from '../save/SaveManager';
import type { VfxSystem } from '../vfx/VfxSystem';
import { computeAimAssist, type AimAssistResult } from './aimAssist';
import { AmmoPickups } from './AmmoPickups';
import { CombatSystem, type CombatInput, type DriveByFrameContext } from './CombatSystem';
import { canDriveByVehicle, pickDriveByTarget } from './driveBy';
import type { WorldBox } from './collision';
import { coverContactAt, type CoverFireMode } from './cover';
import { WATER_TUNING, isWaterAt } from './water';
import { isLeisureWaterAt } from '../leisure/leisureData';
import { MedPacks } from './MedPacks';
import { ParachuteVisual } from './ParachuteVisual';
import { PlayerController, type PlayerInputState, type RespawnSpot } from './PlayerController';
import { RagdollMotion } from './Survival';
import { PlayerHud } from './PlayerHud';
import { PlayerRig } from './PlayerRig';
import { PLAYER_START, PLAYER_TUNING, WEAPONS, isGun, isThrowable } from './playerConfig';
import {
  armorCapacity,
  effectiveAimAssistMultiplier,
  emptyLoadout,
  hasCamo,
  hasEquipment,
  mitigateIncomingDamage,
  type EquipmentId,
  type Loadout,
} from './equipment';
import { TargetRegistry } from './targets';
import { ThirdPersonCamera } from './ThirdPersonCamera';
import { Throwables } from './Throwables';
import { WeaponWheel } from '../ui/WeaponWheel';

export interface VehicleHazard {
  x: number;
  z: number;
  radius: number;
  speed: number;
}

export interface DriveByVehicleInfo {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  halfWidth: number;
  /** Fahrzeugkategorie (car, pickup, truck, bus, bike, boat, aircraft, …). */
  category: string | null;
}

export interface PlayerModuleOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: InputManager;
  bus: EventBus<WebGtaEvents> | null;
  audio: AudioEngine | null;
  vfx: VfxSystem;
  colliders: readonly WorldBox[];
  /** Optional: liefert die aktuellen Kollisionsboxen der Welt (z. B. Welt-Chunks um den Spieler). */
  dynamicColliders?: () => readonly WorldBox[];
  /** Optionale Bodenhöhe der Welt (Straßen, Gehwege, Strand, Stege, Rampen). */
  groundHeight?: (x: number, z: number, feetY: number) => number;
  /** Optionale zusaetzliche Deckungsflaechen (z. B. Autos) zusaetzlich zu den Welt-Boxen. */
  coverBoxes?: () => readonly WorldBox[];
  /** Optionale Respawn-Punkte (Krankenhaus/Revier/letzte gekaufte Wohnung). */
  respawnSpot?: (reason: 'hospital' | 'police' | 'mission') => RespawnSpot | null;
  /** Optionale Fahrzeuge in der Nähe (fuer Schaden beim Ueberfahrenwerden). */
  vehicleHazards?: () => readonly VehicleHazard[];
  /** Optionale (freie) Medkit-Standorte in der Stadt. */
  medkitPositions?: ReadonlyArray<{ x: number; z: number }>;
  parentElement?: HTMLElement;
  spawn?: { x: number; y: number; z: number; yaw: number };
  onInteract?: () => void;
  onEnterVehicle?: () => void;
  /** Optional: Wasserflächen (Standard: Bucht/Hafen plus Freibad/See aus der Freizeit). */
  isWater?: (x: number, z: number) => boolean;
  /** Optional: true, wenn der Spieler in einem Gebäude ist (Nachtsicht automatisch). */
  isIndoors?: () => boolean;
  /** Optional: Blendgranate explodiert (Polizei blenden). */
  onFlash?: (x: number, y: number, z: number, radius: number, seconds: number) => void;
}

const DEFAULT_SPAWN = { x: PLAYER_START.x, y: 0.16, z: PLAYER_START.z, yaw: PLAYER_START.yaw };

/** Status fuer HUD/Audio (Deckung, Sauerstoff, Unterwasser, Wasserlinie). */
export interface PlayerStatus {
  inCover: boolean;
  coverLean: number;
  blindFire: boolean;
  swimming: boolean;
  underwater: boolean;
  nightVision: boolean;
  flashlight: boolean;
  oxygen: number;
  maxOxygen: number;
  /** Bildschirm-Y (0..1) der Wasserlinie oder -1, wenn nicht sichtbar. */
  waterLineY: number;
}

const PICKUP_POSITIONS = [
  { x: -6.2, y: 0.16, z: -3.4 },
  { x: 7.8, y: 0.16, z: -4.4 },
  { x: 22, y: 0.16, z: -3.2 },
  { x: -24, y: 0.16, z: -3.6 },
  { x: 40, y: 0.03, z: 14 },
];

/** Medkit-Standorte in der Stadt (Klinik, Tankstellen-Ecken, Hinterhoefe). */
const MEDKIT_POSITIONS = [
  { x: -280, z: -280 },
  { x: -288, z: -266 },
  { x: -24, z: 24 },
  { x: 0, z: -80 },
  { x: 80, z: 80 },
  { x: -240, z: 240 },
  { x: 240, z: -240 },
  { x: 200, z: 200 },
];

/**
 * Fassade des Spieler-Moduls zu Fuss: Controller, Rig, Third-Person-Kamera, Kampfsystem,
 * Munitions-Pickups, HUD und Touch-Steuerung. Andere Module (Fahrzeuge, NPCs, Polizei)
 * docken über `targets.register(...)`, `controller.teleport(...)`, `setOnFoot(false)` und
 * den `onDamage`-Event an.
 */
export class PlayerModule {
  readonly controller: PlayerController;
  readonly rig: PlayerRig;
  readonly camera: ThirdPersonCamera;
  readonly combat: CombatSystem;
  readonly targets: TargetRegistry;
  readonly pickups: AmmoPickups;
  readonly medPacks: MedPacks;
  readonly parachuteVisual: ParachuteVisual;
  readonly ragdoll = new RagdollMotion();
  readonly hud: PlayerHud;
  readonly throwables: Throwables;
  readonly weaponWheel: WeaponWheel;

  /** Wird jeden Frame mit Deckungs-/Wasserstatus aufgerufen (HUD, Unterwasser-Sound). */
  onStatus: ((status: PlayerStatus) => void) | null = null;

  private readonly scene: THREE.Scene;
  private readonly input: InputManager;
  private readonly bus: EventBus<WebGtaEvents> | null;
  private readonly options: PlayerModuleOptions;
  private readonly unsubscribeDamage: () => void;
  private readonly colliders: WorldBox[];
  private readonly dynamicColliders: (() => readonly WorldBox[]) | null;
  private colliderRefresh = 0;
  private onFoot = true;
  private disposed = false;
  private touchActive = false;
  private aimAssistEnabled = true;
  private lookSensitivity: LookSensitivity = 'normal';
  private pointerSensitivity = 1;
  private equipment: EquipmentId[] = [];
  private flashlightOn = false;
  private nvOverride: boolean | null = null;
  private firstPerson = false;
  private readonly flashlight: THREE.SpotLight;
  private readonly flashlightTarget = new THREE.Object3D();
  private readonly nvOverlay: HTMLDivElement;
  private hazardCooldown = 0;
  private wasDead = false;
  private crouchMode: CrouchMode = 'hold';
  private crouchToggled = false;
  private readonly onPointerDownTouch = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') this.touchActive = true;
  };

  private readonly eye = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly muzzle = new THREE.Vector3();
  private readonly waterPoint = new THREE.Vector3();

  constructor(options: PlayerModuleOptions) {
    this.options = options;
    this.scene = options.scene;
    this.input = options.input;
    this.bus = options.bus;
    this.targets = new TargetRegistry(options.bus);
    this.bus = options.bus;
    this.colliders = [];
    for (const box of options.colliders) this.colliders.push(box);
    this.dynamicColliders = options.dynamicColliders ?? null;

    const spawn = options.spawn ?? DEFAULT_SPAWN;
    this.controller = new PlayerController({
      bus: options.bus,
      colliders: this.colliders,
      spawn,
      groundHeight: options.groundHeight,
      coverBoxes: options.coverBoxes,
      respawnSpot: options.respawnSpot,
      isWater: options.isWater ?? ((x, z) => isWaterAt(x, z) || isLeisureWaterAt(x, z)),
    });
    this.rig = new PlayerRig();
    this.scene.add(this.rig.root);

    this.camera = new ThirdPersonCamera(options.camera);
    this.camera.setYaw(spawn.yaw);
    // Kamera sofort hinter den Spieler setzen (erster Frame ohne Sprung).
    this.camera.update(0, spawn.x, spawn.y, spawn.z, false, false, false, this.colliders);

    this.combat = new CombatSystem({
      bus: options.bus,
      targets: this.targets,
      vfx: options.vfx,
      audio: options.audio,
      boxes: this.colliders,
      callbacks: {
        onRecoil: (pitchRad, yawRad) => {
          this.camera.addRecoil(pitchRad, yawRad);
        },
        onWeaponKick: (amount) => {
          this.rig.kickFire(amount);
        },
        onHitMarker: (killed) => {
          this.hud.showHitMarker(killed);
        },
        onThrow: (weaponId, origin, direction) =>
          this.throwables.throwWeapon(weaponId, origin, direction),
        onStealthTakedown: () => {
          this.hud.showToast('Lautlos ausgeschaltet');
        },
      },
    });
    this.scene.add(this.combat.projectiles.mesh);

    // Wurfwaffen (Molotow, Granate, Blendgranate) + Bogenanzeige.
    this.throwables = new Throwables({
      audio: options.audio,
      vfx: options.vfx,
      boxes: this.colliders,
      targets: this.targets,
    });
    this.scene.add(this.throwables.group);

    // Taschenlampe (Lichtkegel am Auge entlang des Blicks).
    this.flashlight = new THREE.SpotLight(0xfff1d0, 0, 26, 0.5, 0.55, 1.4);
    this.flashlight.visible = false;
    this.flashlightTarget.position.set(0, 1.6, -5);
    this.scene.add(this.flashlight);
    this.scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.pickups = new AmmoPickups(PICKUP_POSITIONS);
    this.scene.add(this.pickups.group);

    this.medPacks = new MedPacks(options.medkitPositions ?? MEDKIT_POSITIONS, (x, z) => {
      if (options.groundHeight) return options.groundHeight(x, z, 5);
      return 0;
    });
    this.scene.add(this.medPacks.group);

    this.parachuteVisual = new ParachuteVisual();
    this.scene.add(this.parachuteVisual.group);

    const parent = options.parentElement ?? document.body;
    this.hud = new PlayerHud(parent);

    // Nachtsicht-Overlay (grüner Blick in dunklen Gebäuden).
    this.nvOverlay = document.createElement('div');
    this.nvOverlay.className = 'wg-ph-nv';
    this.nvOverlay.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.nvOverlay);

    // Waffenrad (PC Tab halten, Touch RAD-Knopf).
    this.weaponWheel = new WeaponWheel({ parent, input: this.input, combat: this.combat });

    this.unsubscribeDamage = this.bus
      ? this.bus.on('onDamage', (event) => {
          if (event.targetKind === 'player') {
            this.rig.flinch(Math.min(1.4, event.amount / 25));
            this.options.audio?.playHurt();
            // Starker Treffer: kurz ragdoll-artig taumeln.
            if (event.amount >= PLAYER_TUNING.ragdollHitThreshold && !this.controller.dead) {
              this.ragdoll.trigger(Math.min(1.1, event.amount / 45));
            }
          }
        })
      : () => undefined;

    // Touch-Erkennung: grober Zeiger oder erste echte Touch-Geste.
    if (typeof window !== 'undefined') {
      this.touchActive =
        window.matchMedia?.('(pointer: coarse)').matches === true ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
      window.addEventListener('pointerdown', this.onPointerDownTouch, { capture: true, passive: true });
    }
  }

  /** Zielhilfe an/aus (Standard an; Touch stärker, Maus dezent). */
  setAimAssistEnabled(enabled: boolean): void {
    this.aimAssistEnabled = enabled;
  }

  get isAimAssistEnabled(): boolean {
    return this.aimAssistEnabled;
  }

  /** Kamera-Empfindlichkeit (Maus-/Touch-Blick) anwenden. */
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

  /** Sichtfeld (60..100 Grad) für die Fußkamera setzen (additiv ab v8.5). */
  setFieldOfView(fov: number): void {
    this.camera.setBaseFov(fov);
  }

  /** Maus-/Touch-Blick vertikal invertieren. */
  setInvertY(enabled: boolean): void {
    this.camera.setInvertY(enabled);
  }

  /** Ducken: Halten (Standard) oder Umschalten (Toggle). */
  setCrouchMode(mode: CrouchMode): void {
    this.crouchMode = mode === 'toggle' ? 'toggle' : 'hold';
    if (this.crouchMode === 'hold') this.crouchToggled = false;
  }

  /**
   * Drive-by aus dem Fahrzeug: Auto-Ziel, Mündung an der Fahrzeugseite, eigene Munition,
   * Streuung nach Tempo. Wird jeden Frame aufgerufen, solange der Spieler in einem Auto sitzt.
   * Gibt true zurück, wenn in diesem Frame geschossen wurde.
   */
  updateVehicleCombat(dt: number, vehicle: DriveByVehicleInfo): boolean {
    if (this.disposed) return false;
    const step = Math.min(Math.max(dt, 0), 0.05);
    const input = this.input;
    const heading = vehicle.heading;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    // Rechts der Fahrtrichtung (passt zur lokalen +X-Achse der Fahrzeuge).
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);
    this.eye.set(vehicle.x, vehicle.y + 1.15, vehicle.z);
    this.forward.set(fx, 0, fz);
    this.right.set(rx, 0, rz);
    this.up.set(0, 1, 0);
    this.muzzle.set(vehicle.x + rx * (vehicle.halfWidth + 0.15) + fx * 0.5, vehicle.y + 1.0, vehicle.z + rz * (vehicle.halfWidth + 0.15) + fz * 0.5);

    const vehicleAllowed = canDriveByVehicle(vehicle.category);
    // Auto-Ziel: nächstes lebendes Ziel im weiten Kegel um die Fahrtrichtung (Touch & Desktop).
    const target = vehicleAllowed ? pickDriveByTarget(this.eye, this.forward, this.targets.getTargets(), this.colliders) : null;

    const ctx: DriveByFrameContext = {
      eye: this.eye,
      forward: this.forward,
      right: this.right,
      up: this.up,
      muzzle: this.muzzle,
      speed: vehicle.speed,
      vehicleAllowed,
      aimPoint: target ? target.point : null,
    };
    const fired = this.combat.updateDriveBy(
      step,
      {
        fireHeld: input.isDown('fire'),
        firePressed: input.wasPressed('fire'),
        aimHeld: input.isDown('aim'),
        reloadPressed: input.wasPressed('reload'),
        nextWeaponPressed: input.wasPressed('nextWeapon'),
        wheel: input.consumeWheel(),
      },
      ctx,
    );
    // Laufende Wurfwaffen/Rauchwolken (ausgestiegen geworfen) fertig laufen lassen.
    this.throwables.update(step, {
      onHitTarget: (killed) => {
        if (killed) this.hud.showHitMarker(true);
      },
    });
    return fired;
  }

  /** Trefferpunkt für die Schattenkamera (Spielerposition). */
  get focusPoint(): THREE.Vector3 {
    return this.controller.position;
  }

  /** Ausrüstung setzen (nach Ladenkauf/Spielstand): Helm, Taschenlampe, Nachtsicht usw. */
  setEquipment(ids: readonly EquipmentId[]): void {
    this.equipment = [...ids];
    const cap = armorCapacity(ids);
    this.controller.setArmorCap(cap > 0 ? cap : 100);
    if (!hasEquipment(this.getLoadout(), 'flashlight')) this.flashlightOn = false;
    if (!hasEquipment(this.getLoadout(), 'nightVision')) this.nvOverride = null;
  }

  /** Zwei Waffenplätze aus der Waffenkammer an das Kampfsystem geben. */
  setWeaponSlots(slots: readonly (WeaponId | null)[]): void {
    this.combat.setWeaponSlots(slots);
  }

  private camoKey = '';
  private camoIds: WeaponId[] = [];

  /** Waffen mit Tarnfarbe (nur Optik) für das Spieler-Rig; zwischengespeichert. */
  private camoWeaponsForRig(): readonly WeaponId[] {
    const upgrades = this.combat.getLoadout().upgrades;
    let key = '';
    const ids: WeaponId[] = [];
    for (const id of Object.keys(upgrades) as WeaponId[]) {
      if (hasCamo({ equipment: [], upgrades }, id)) {
        key += `${id},`;
        ids.push(id);
      }
    }
    if (key !== this.camoKey) {
      this.camoKey = key;
      this.camoIds = ids;
    }
    return this.camoIds;
  }

  getLoadout(): Loadout {
    return { ...emptyLoadout(), equipment: this.equipment };
  }

  get hasNightVision(): boolean {
    return this.equipment.includes('nightVision');
  }

  private refreshNightVision(): boolean {
    if (!this.equipment.includes('nightVision')) return false;
    const indoors = this.options.isIndoors?.() === true;
    return this.nvOverride === null ? indoors : this.nvOverride;
  }

  private updateRigVisibility(): void {
    this.rig.root.visible = this.onFoot && !this.firstPerson && !this.controller.dead;
  }

  /** Zeigt/versteckt die Figur und sperrt die Steuerung (z. B. im Fahrzeug). */
  setOnFoot(enabled: boolean): void {
    this.onFoot = enabled;
    this.updateRigVisibility();
    this.combat.projectiles.mesh.visible = enabled;
    this.throwables.group.visible = enabled;
    if (!enabled) {
      this.controller.exitCover();
      this.parachuteVisual.update(0, false, 0, 0, 0, 0);
      this.emitStatus(false, 100, -1);
    }
  }

  get isUnderwater(): boolean {
    return this.controller.underwater || this.camera.camera.position.y < WATER_TUNING.surfaceY - 0.05;
  }

  private emitStatus(blindFire: boolean, oxygen: number, waterLineY: number): void {
    if (!this.onStatus) return;
    const swimming = this.onFoot && this.controller.inWater;
    const underwater = this.onFoot && this.isUnderwater;
    this.onStatus({
      inCover: this.onFoot && this.controller.inCover,
      coverLean: this.controller.coverLean,
      blindFire: blindFire && this.onFoot && this.controller.inCover,
      swimming,
      underwater,
      nightVision: this.onFoot && this.refreshNightVision(),
      flashlight: this.onFoot && this.flashlightOn && this.equipment.includes('flashlight'),
      oxygen,
      maxOxygen: WATER_TUNING.oxygenMax,
      waterLineY: swimming && !underwater ? waterLineY : -1,
    });
  }

  /** Externe Schadensquelle (Polizei, Fahrzeuge, Explosionen). Helm nimmt 20 % weg. */
  applyPlayerDamage(amount: number, sourceId: string, position?: { x: number; y: number; z: number }): void {
    const mit = mitigateIncomingDamage(amount, this.equipment, this.controller.armor > 0);
    this.controller.applyDamage(mit.amount, sourceId, position);
  }

  private groundBelow(x: number, z: number): number {
    if (this.options.groundHeight) return this.options.groundHeight(x, z, this.controller.position.y);
    return 0;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    const input = this.input;

    // Kollisionsboxen der Welt regelmaessig aktualisieren (nur Array-Inhalt, keine neue Referenz).
    if (this.dynamicColliders) {
      this.colliderRefresh -= step;
      if (this.colliderRefresh <= 0) {
        this.colliderRefresh = 0.2;
        const fresh = this.dynamicColliders();
        this.colliders.length = 0;
        for (let i = 0; i < fresh.length; i += 1) this.colliders.push(fresh[i]!);
      }
    }

    // Blick: Maus (Pointer-Lock/Rechtsklick); Touch-Wischen läuft über den InputManager.
    let lookX = 0;
    let lookY = 0;
    if (this.onFoot && !this.controller.dead) {
      const mouse = input.consumeMouseDelta();
      lookX += mouse.x;
      lookY += mouse.y;
    } else {
      input.consumeMouseDelta();
    }
    this.camera.addLook(lookX, lookY);

    // Bewegungs-Eingabe zusammenführen: Tastatur digital, Touch-Joystick analog (360°).
    const axes = input.getVirtualAxes();
    const combined = combinePlayerMove(
      (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0),
      (input.isDown('forward') ? 1 : 0) - (input.isDown('backward') ? 1 : 0),
      axes.x,
      axes.y,
    );
    let moveX = combined.x;
    let moveZ = combined.z;
    let sprint = input.isDown('sprint') || combined.sprint;
    let jumpPressed = input.wasPressed('jump');
    let crouchHeld = input.isDown('crouch');
    if (this.crouchMode === 'toggle') {
      if (input.wasPressed('crouch')) this.crouchToggled = !this.crouchToggled;
      crouchHeld = this.crouchToggled;
    } else {
      this.crouchToggled = crouchHeld;
    }
    let aimHeld = input.isDown('aim');
    let fireHeld = input.isDown('fire');
    let firePressed = input.wasPressed('fire');
    const coverPressed = input.wasPressed('cover');
    let reloadPressed = input.wasPressed('reload');
    let nextWeaponPressed = input.wasPressed('nextWeapon');
    let weaponSlot = 0;
    if (input.wasPressed('weapon1')) weaponSlot = 1;
    else if (input.wasPressed('weapon2')) weaponSlot = 2;
    else if (input.wasPressed('weapon3')) weaponSlot = 3;
    else if (input.wasPressed('weapon4')) weaponSlot = 4;
    const wheel = this.onFoot ? input.consumeWheel() : 0;
    const healPressed = input.wasPressed('heal');
    const parachutePressed = input.wasPressed('parachute');
    let dodgePressed = input.wasPressed('dodge');
    const flashlightPressed = input.wasPressed('flashlight');
    const nvPressed = input.wasPressed('nightVision');
    const cameraTogglePressed = input.wasPressed('cameraView');

    if (this.onFoot && !this.controller.dead) {
      if (cameraTogglePressed) {
        this.firstPerson = !this.firstPerson;
        this.updateRigVisibility();
        this.hud.showToast(this.firstPerson ? 'Egoperspektive' : 'Schulterkamera');
      }
      if (flashlightPressed && this.equipment.includes('flashlight')) {
        this.flashlightOn = !this.flashlightOn;
      } else if (flashlightPressed) {
        this.hud.showToast('Keine Taschenlampe – im Waffenladen kaufen');
      }
      if (nvPressed && this.equipment.includes('nightVision')) {
        const current = this.refreshNightVision();
        this.nvOverride = !current;
        this.hud.showToast(this.nvOverride ? 'Nachtsicht an' : 'Nachtsicht aus');
      }
    }

    if (this.onFoot) {
      if (!this.controller.dead) {
        if (input.wasPressed('interact')) this.options.onInteract?.();
        if (input.wasPressed('enterVehicle')) this.options.onEnterVehicle?.();
        if (healPressed) {
          if (this.controller.useMedkit()) {
            this.options.audio?.playPickup();
            this.hud.showToast(`Medkit benutzt · Leben ${Math.round(this.controller.health)}`);
          } else if (this.controller.medkits <= 0) {
            this.hud.showToast('Kein Medkit im Inventar');
          } else if (this.controller.health >= PLAYER_TUNING.maxHealth) {
            this.hud.showToast('Leben ist schon voll');
          }
        }
        if (parachutePressed) {
          if (this.controller.tryDeployParachute(this.groundBelow(this.controller.position.x, this.controller.position.z))) {
            // Absprung mit Fallschirm: kurzer ragdoll-artiger Taumel, dann oeffnet der Schirm.
            this.ragdoll.trigger(0.55);
            this.options.audio?.playPickup();
            this.hud.showToast('Fallschirm offen – lenken mit WASD / Joystick');
          } else if (!this.controller.parachuteDeployed) {
            if (this.controller.grounded) this.hud.showToast('Fallschirm nur in der Luft (ab 6 m Höhe)');
            else this.hud.showToast('Zu niedrig für den Fallschirm');
          }
        }
      }
    } else {
      moveX = 0;
      moveZ = 0;
      sprint = false;
      jumpPressed = false;
      crouchHeld = false;
      this.crouchToggled = false;
      aimHeld = false;
      fireHeld = false;
      firePressed = false;
      reloadPressed = false;
      nextWeaponPressed = false;
      weaponSlot = 0;
      dodgePressed = false;
    }
    // Waehrend eines Ragdoll-Taumels keine eigene Bewegung (am Fallschirm darf gelenkt werden).
    if (this.ragdoll.tumbling && !this.controller.parachuteDeployed) {
      moveX = 0;
      moveZ = 0;
      sprint = false;
      jumpPressed = false;
      aimHeld = false;
      fireHeld = false;
      firePressed = false;
      reloadPressed = false;
      nextWeaponPressed = false;
      weaponSlot = 0;
    }
    const coverInput = this.onFoot && !this.controller.dead ? coverPressed : false;
    if (!this.onFoot || this.controller.dead) dodgePressed = false;

    const length = Math.hypot(moveX, moveZ);
    if (length > 1) {
      moveX /= length;
      moveZ /= length;
    }
    if (this.controller.dead) {
      moveX = 0;
      moveZ = 0;
      sprint = false;
      jumpPressed = false;
      crouchHeld = false;
      this.crouchToggled = false;
      aimHeld = false;
      fireHeld = false;
      firePressed = false;
      reloadPressed = false;
      nextWeaponPressed = false;
      weaponSlot = 0;
    }

    const moveInput: PlayerInputState = {
      moveX,
      moveZ,
      sprint,
      jumpPressed,
      crouchHeld,
      aimHeld,
      coverPressed: coverInput,
      dodgePressed,
    };

    this.controller.update(step, moveInput, this.camera.yaw);
    if (this.controller.aiming && this.onFoot && !this.controller.inCover) {
      this.controller.faceCamera(this.camera.yaw, step);
    }

    const inCover = this.onFoot && this.controller.inCover && this.controller.cover !== null && !this.controller.inWater;
    const hasGun = isGun(this.combat.weaponId);
    const coverFireMode: CoverFireMode =
      inCover && hasGun ? (this.controller.aiming ? 'aim' : 'blind') : 'none';
    const blindFire = coverFireMode === 'blind' && (fireHeld || firePressed);
    const swimming = this.controller.inWater;

    // Tod: Ragdoll-Taumel ausloesen; nach dem Respawn alles zuruecksetzen.
    if (this.controller.dead && !this.wasDead) {
      this.wasDead = true;
      this.ragdoll.trigger(1.25);
    } else if (!this.controller.dead) {
      if (this.wasDead) {
        this.wasDead = false;
        this.ragdoll.cancel();
      }
      // Sanfte Landung mit Fallschirm: kurzer Auslauf-Ragdoll mit Aufstehen.
      if (this.controller.parachuteLanded) {
        this.ragdoll.trigger(0.5);
        this.options.audio?.playPickup();
        this.hud.showToast('Sanft gelandet');
      }
    }

    // Autos in der Naehe: Ueberfahrenwerden verursacht Schaden + Ragdoll.
    this.hazardCooldown = Math.max(0, this.hazardCooldown - step);
    if (this.onFoot && !this.controller.dead && this.hazardCooldown <= 0 && this.options.vehicleHazards) {
      const hazards = this.options.vehicleHazards();
      const pos = this.controller.position;
      for (let i = 0; i < hazards.length; i += 1) {
        const h = hazards[i]!;
        if (h.speed <= PLAYER_TUNING.vehicleHitMinSpeed) continue;
        const dx = pos.x - h.x;
        const dz = pos.z - h.z;
        const reach = h.radius + 0.55;
        if (dx * dx + dz * dz > reach * reach) continue;
        const dmg = Math.min(
          PLAYER_TUNING.vehicleHitMax,
          PLAYER_TUNING.vehicleHitBase + h.speed * PLAYER_TUNING.vehicleHitPerSpeed,
        );
        this.controller.applyDamage(dmg, 'vehicle', { x: h.x, y: pos.y + 1.0, z: h.z });
        this.controller.knockback(dx, dz, 4.5 + h.speed * 0.35);
        this.ragdoll.trigger(1.15, dx, dz);
        this.hazardCooldown = PLAYER_TUNING.vehicleHitCooldown;
        this.options.audio?.playHurt();
        break;
      }
    }

    // Rig-Transform + Ragdoll-Offset + prozedurale Animation.
    this.ragdoll.update(step);
    const rag = this.ragdoll.snapshot;
    const hudState = this.combat.getHudState();
    this.rig.root.position.set(
      this.controller.position.x + rag.offsetX,
      this.controller.position.y + rag.offsetY,
      this.controller.position.z + rag.offsetZ,
    );
    this.rig.root.rotation.set(rag.rotX, this.controller.facingYaw + rag.rotY, rag.rotZ, 'YXZ');
    const speed = Math.hypot(this.controller.velocity.x, this.controller.velocity.z);
    this.rig.update(step, {
      speed,
      grounded: this.controller.grounded,
      crouching: this.controller.crouching,
      sprinting: this.controller.sprinting,
      aiming: this.controller.aiming,
      heldWeapon: this.combat.weaponId,
      camoWeapons: this.camoWeaponsForRig(),
      vy: this.controller.velocity.y,
      lookPitch: this.camera.pitch,
      dead: this.controller.dead,
      reloading: hudState.reloading,
      reloadProgress: hudState.reloadProgress,
      firing: fireHeld || firePressed,
      inCover,
      coverLean: this.controller.coverLean,
      blindFire,
      swimming,
      underwater: this.controller.underwater,
      ragdoll: rag.weight,
      ragdollTime: rag.time,
      getUp: rag.getUp,
      parachute: this.controller.parachuteDeployed && !this.controller.dead,
      vaulting: this.controller.vaulting,
      vaultProgress: this.controller.vaultProgress,
    });
    this.rig.root.updateMatrixWorld(true);

    // Sichtbarer Fallschirm ueber dem Spieler.
    this.parachuteVisual.update(
      step,
      this.onFoot && this.controller.parachuteDeployed && !this.controller.dead,
      this.controller.position.x,
      this.controller.position.y,
      this.controller.position.z,
      this.controller.facingYaw,
    );

    // Blickbasis für Kampfsystem.
    this.controller.getEyePosition(this.eye);
    this.camera.getForward(this.forward);
    this.camera.getRight(this.right);
    // up = right × forward (senkrecht zur Blickrichtung).
    this.up.crossVectors(this.right, this.forward).normalize();
    this.rig.getMuzzleWorldPosition(this.muzzle);

    // Deckung: gezielt seitlich ausfahren oder blind ueber die Deckung schiessen.
    if (inCover && this.controller.cover && hasGun) {
      const cover = this.controller.cover;
      if (this.controller.aiming) {
        const side = this.controller.coverLean;
        this.eye.x += cover.tangentX * side * 0.55 + cover.normalX * 0.35;
        this.eye.z += cover.tangentZ * side * 0.55 + cover.normalZ * 0.35;
      } else {
        const c = coverContactAt(cover, this.controller.position.x, this.controller.position.z);
        this.eye.set(
          c.contactX + c.normalX * 0.18,
          Math.max(this.controller.position.y + this.controller.eyeHeight, cover.maxY + 0.22),
          c.contactZ + c.normalZ * 0.18,
        );
      }
    }

    // Sanfte Zielhilfe: Touch stärker, Maus dezent; nur für Schusswaffen, nicht blind/beim Schwimmen.
    let aimAssist: AimAssistResult | null =
      this.aimAssistEnabled &&
      this.onFoot &&
      !this.controller.dead &&
      !swimming &&
      !this.ragdoll.tumbling &&
      !this.controller.parachuteDeployed &&
      coverFireMode !== 'blind' &&
      isGun(this.combat.weaponId)
        ? computeAimAssist(this.eye, this.forward, this.targets.getTargets(), this.colliders, {
            enabled: true,
            touch: this.touchActive,
            aiming: this.controller.aiming,
            firing: fireHeld || firePressed,
          })
        : null;
    // Rauch blockiert die Zielhilfe (Sichtlinie verdeckt).
    if (
      aimAssist &&
      this.throwables.smokeBlocksLine(this.eye.x, this.eye.z, aimAssist.point.x, aimAssist.point.z)
    ) {
      aimAssist = null;
    }
    // Visier-Anbauteil: beim Zielen 25 % stärkere Zielhilfe (klar sichtbares Zielbild im HUD).
    if (aimAssist && this.controller.aiming) {
      const scopeMul = effectiveAimAssistMultiplier(this.combat.weaponId, this.combat.getLoadout());
      if (scopeMul !== 1) {
        aimAssist = { ...aimAssist, strength: Math.min(1, aimAssist.strength * scopeMul) };
      }
    }
    // Auf Touch zieht die Kamera leicht mit, solange der Spieler nicht selbst wischt.
    if (
      aimAssist &&
      this.touchActive &&
      (this.controller.aiming || fireHeld || firePressed) &&
      lookX === 0 &&
      lookY === 0
    ) {
      this.camera.assistToward(
        aimAssist.point,
        this.eye,
        aimAssist.strength * (this.controller.aiming ? 1 : 0.65),
        step,
      );
    }

    const combatEnabled =
      this.onFoot &&
      !this.controller.dead &&
      !swimming &&
      !this.ragdoll.tumbling &&
      !this.controller.parachuteDeployed;
    const combatInput: CombatInput = {
      fireHeld: combatEnabled && fireHeld,
      firePressed: combatEnabled && firePressed,
      aimHeld: combatEnabled && aimHeld,
      reloadPressed: combatEnabled && reloadPressed,
      weaponSlot,
      nextWeaponPressed,
      wheel,
    };
    this.combat.update(step, combatInput, {
      eye: this.eye,
      forward: this.forward,
      right: this.right,
      up: this.up,
      muzzle: this.muzzle,
      moveFactor: Math.min(1, speed / PLAYER_TUNING.walkSpeed),
      aimAssist: aimAssist ? { point: aimAssist.point, strength: aimAssist.strength } : null,
      coverMode: coverFireMode,
      yaw: this.controller.facingYaw,
    });

    // Wurfwaffen: Bogenanzeige + Flug/Explosion/Brand aktualisieren.
    const throwing = this.onFoot && !this.controller.dead && isThrowable(this.combat.weaponId) && !this.ragdoll.tumbling;
    this.throwables.updatePreview(
      this.eye,
      this.forward,
      throwing && !this.controller.parachuteDeployed,
    );
    this.throwables.update(step, {
      onExplosion: (x, y, z, radius) => {
        const dx = this.controller.position.x - x;
        const dz = this.controller.position.z - z;
        const dist = Math.hypot(dx, dz);
        const def = WEAPONS[this.combat.weaponId];
        if (this.onFoot && dist < radius * 0.65) {
          const base = Math.max(18, def.id === 'grenade' ? 80 : 26);
          this.applyPlayerDamage(base * (1 - dist / (radius * 0.65)) * 0.6, 'explosion', { x, y, z });
          this.ragdoll.trigger(0.9, dx, dz);
        }
      },
      onFlash: (x, y, z, radius, seconds) => {
        const dist = Math.hypot(this.controller.position.x - x, this.controller.position.z - z);
        if (this.onFoot && dist < radius) {
          this.hud.showToast('Blendgranate – Augen zu!');
        }
        this.options.onFlash?.(x, y, z, radius, seconds);
      },
      onSmoke: (x, _y, z, radius) => {
        const dist = Math.hypot(this.controller.position.x - x, this.controller.position.z - z);
        if (this.onFoot && dist < radius) this.hud.showToast('Rauchwolke – Sicht verdeckt');
      },
      onHitTarget: (killed) => {
        if (killed) this.hud.showHitMarker(true);
      },
    });

    // Waffenrad (PC Tab halten, Touch RAD).
    this.weaponWheel.update();

    this.camera.setFirstPerson(this.onFoot && this.firstPerson);
    this.camera.setCoverLean(this.controller.inCover ? this.controller.coverLean : 0);
    // Ziel-Zoom je Waffe (inkl. Visier-Upgrade; Scharfschütze 4×/8×).
    this.camera.setAimZoom(this.combat.getAimZoom());
    this.camera.update(
      step,
      this.controller.position.x,
      this.controller.position.y,
      this.controller.position.z,
      this.controller.crouching,
      this.controller.aiming && !this.controller.dead,
      this.controller.sprinting,
      this.colliders,
    );

    // Wasserlinie auf dem Bildschirm projizieren (nur beim Schwimmen an der Oberflaeche).
    let waterLineY = -1;
    if (this.onFoot && this.controller.inWater && !this.isUnderwater) {
      const cam = this.camera.camera;
      this.camera.getForward(this.forward);
      this.waterPoint.set(
        cam.position.x + this.forward.x * 4,
        WATER_TUNING.surfaceY,
        cam.position.z + this.forward.z * 4,
      );
      this.waterPoint.project(cam);
      if (this.waterPoint.z < 1) {
        const y = (1 - this.waterPoint.y) / 2;
        if (y > -0.25 && y < 1.25) waterLineY = Math.max(0, Math.min(1, y));
      }
    }
    // Nachtsicht-Overlay + Taschenlampe.
    const nvActive = this.onFoot && !this.controller.dead && this.refreshNightVision();
    this.nvOverlay.classList.toggle('is-active', nvActive);
    const torchOn = this.onFoot && this.controller.oxygen > 0 && this.flashlightOn && this.equipment.includes('flashlight');
    this.flashlight.visible = torchOn;
    if (torchOn) {
      this.flashlight.position.copy(this.eye);
      this.flashlightTarget.position.set(
        this.eye.x + this.forward.x * 6,
        this.eye.y + this.forward.y * 6,
        this.eye.z + this.forward.z * 6,
      );
    }
    this.emitStatus(blindFire, this.controller.oxygen, waterLineY);
    this.updateRigVisibility();

    this.pickups.update(step, this.controller, this.combat, this.bus, this.options.audio, (_kind, label) => {
      this.hud.showToast(label);
    });
    this.medPacks.update(step, this.controller, this.bus, this.options.audio, (label) => {
      this.hud.showToast(label);
    });

    this.hud.update(step, this.controller.getStats(), this.combat.getHudState(), this.controller.dead);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.onPointerDownTouch, { capture: true });
    }
    this.unsubscribeDamage();
    this.scene.remove(this.rig.root);
    this.scene.remove(this.combat.projectiles.mesh);
    this.scene.remove(this.throwables.group);
    this.scene.remove(this.flashlight);
    this.scene.remove(this.flashlightTarget);
    this.throwables.dispose();
    this.weaponWheel.dispose();
    this.nvOverlay.remove();
    this.scene.remove(this.pickups.group);
    this.scene.remove(this.medPacks.group);
    this.scene.remove(this.parachuteVisual.group);
    this.combat.clear();
    this.combat.projectiles.dispose();
    this.rig.dispose();
    this.pickups.dispose();
    this.medPacks.dispose();
    this.parachuteVisual.dispose();
    this.hud.dispose();
    this.targets.clear();
  }
}
