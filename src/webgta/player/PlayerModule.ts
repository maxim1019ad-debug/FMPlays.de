import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { combinePlayerMove } from '../core/analogInput';
import type { VfxSystem } from '../vfx/VfxSystem';
import { computeAimAssist, type AimAssistResult } from './aimAssist';
import { AmmoPickups } from './AmmoPickups';
import { CombatSystem, type CombatInput } from './CombatSystem';
import type { WorldBox } from './collision';
import { PlayerController, type PlayerInputState } from './PlayerController';
import { PlayerHud } from './PlayerHud';
import { PlayerRig } from './PlayerRig';
import { PLAYER_START, PLAYER_TUNING, isGun } from './playerConfig';
import { TargetRegistry } from './targets';
import { ThirdPersonCamera } from './ThirdPersonCamera';
import { TouchControls } from './TouchControls';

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
  parentElement?: HTMLElement;
  spawn?: { x: number; y: number; z: number; yaw: number };
  onInteract?: () => void;
  onEnterVehicle?: () => void;
}

const DEFAULT_SPAWN = { x: PLAYER_START.x, y: 0.16, z: PLAYER_START.z, yaw: PLAYER_START.yaw };

const PICKUP_POSITIONS = [
  { x: -6.2, y: 0.16, z: -3.4 },
  { x: 7.8, y: 0.16, z: -4.4 },
  { x: 22, y: 0.16, z: -3.2 },
  { x: -24, y: 0.16, z: -3.6 },
  { x: 40, y: 0.03, z: 14 },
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
  readonly hud: PlayerHud;
  readonly touch: TouchControls;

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
  private readonly onPointerDownTouch = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') this.touchActive = true;
  };

  private readonly eye = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly muzzle = new THREE.Vector3();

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
      },
    });
    this.scene.add(this.combat.projectiles.mesh);

    this.pickups = new AmmoPickups(PICKUP_POSITIONS);
    this.scene.add(this.pickups.group);

    const parent = options.parentElement ?? document.body;
    this.hud = new PlayerHud(parent);
    this.touch = new TouchControls(parent);

    this.unsubscribeDamage = this.bus
      ? this.bus.on('onDamage', (event) => {
          if (event.targetKind === 'player') {
            this.rig.flinch(Math.min(1.4, event.amount / 25));
            this.options.audio?.playHurt();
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

  /** Trefferpunkt für die Schattenkamera (Spielerposition). */
  get focusPoint(): THREE.Vector3 {
    return this.controller.position;
  }

  /** Zeigt/versteckt die Figur und sperrt die Steuerung (z. B. im Fahrzeug). */
  setOnFoot(enabled: boolean): void {
    this.onFoot = enabled;
    this.rig.root.visible = enabled;
    this.combat.projectiles.mesh.visible = enabled;
    if (!enabled) {
      this.touch.reset();
    }
  }

  /** Externe Schadensquelle (Polizei, Fahrzeuge, Explosionen). */
  applyPlayerDamage(amount: number, sourceId: string, position?: { x: number; y: number; z: number }): void {
    this.controller.applyDamage(amount, sourceId, position);
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    const input = this.input;
    const touch = this.touch;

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

    // Blick: Maus (Pointer-Lock/Rechtsklick) + Touch-Drag.
    let lookX = touch.lookDx;
    let lookY = touch.lookDy;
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
    let aimHeld = input.isDown('aim');
    let fireHeld = input.isDown('fire');
    let firePressed = input.wasPressed('fire');
    let reloadPressed = input.wasPressed('reload');
    let nextWeaponPressed = input.wasPressed('nextWeapon');
    let weaponSlot = 0;
    if (input.wasPressed('weapon1')) weaponSlot = 1;
    else if (input.wasPressed('weapon2')) weaponSlot = 2;
    else if (input.wasPressed('weapon3')) weaponSlot = 3;
    else if (input.wasPressed('weapon4')) weaponSlot = 4;
    const wheel = this.onFoot ? input.consumeWheel() : 0;

    if (this.onFoot) {
      moveX += touch.moveX;
      moveZ += touch.moveY;
      // Volles Auslenken des Joysticks nach vorn sprintet.
      if (touch.moveY > 0.92) sprint = true;
      jumpPressed = jumpPressed || touch.jumpPressed;
      crouchHeld = crouchHeld || touch.crouchHeld;
      aimHeld = aimHeld || touch.aimHeld;
      fireHeld = fireHeld || touch.fireHeld;
      firePressed = firePressed || touch.firePressed;
      reloadPressed = reloadPressed || touch.reloadPressed;
      nextWeaponPressed = nextWeaponPressed || touch.swapPressed;
      if (!this.controller.dead) {
        if (input.wasPressed('interact')) this.options.onInteract?.();
        if (input.wasPressed('enterVehicle')) this.options.onEnterVehicle?.();
      }
    } else {
      moveX = 0;
      moveZ = 0;
      sprint = false;
      jumpPressed = false;
      crouchHeld = false;
      aimHeld = false;
      fireHeld = false;
      firePressed = false;
      reloadPressed = false;
      nextWeaponPressed = false;
      weaponSlot = 0;
    }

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
    };

    this.controller.update(step, moveInput, this.camera.yaw);
    if (this.controller.aiming && this.onFoot) {
      this.controller.faceCamera(this.camera.yaw, step);
    }

    // Rig-Transform + prozedurale Animation.
    const hudState = this.combat.getHudState();
    this.rig.root.position.copy(this.controller.position);
    this.rig.root.rotation.y = this.controller.facingYaw;
    const speed = Math.hypot(this.controller.velocity.x, this.controller.velocity.z);
    this.rig.update(step, {
      speed,
      grounded: this.controller.grounded,
      crouching: this.controller.crouching,
      sprinting: this.controller.sprinting,
      aiming: this.controller.aiming,
      heldWeapon: this.combat.weaponId,
      vy: this.controller.velocity.y,
      lookPitch: this.camera.pitch,
      dead: this.controller.dead,
      reloading: hudState.reloading,
      reloadProgress: hudState.reloadProgress,
      firing: fireHeld || firePressed,
    });
    this.rig.root.updateMatrixWorld(true);

    // Blickbasis für Kampfsystem.
    this.controller.getEyePosition(this.eye);
    this.camera.getForward(this.forward);
    this.camera.getRight(this.right);
    // up = right × forward (senkrecht zur Blickrichtung).
    this.up.crossVectors(this.right, this.forward).normalize();
    this.rig.getMuzzleWorldPosition(this.muzzle);

    // Sanfte Zielhilfe: Touch stärker, Maus dezent; nur für Schusswaffen.
    const aimAssist: AimAssistResult | null =
      this.aimAssistEnabled && this.onFoot && !this.controller.dead && isGun(this.combat.weaponId)
        ? computeAimAssist(this.eye, this.forward, this.targets.getTargets(), this.colliders, {
            enabled: true,
            touch: this.touchActive,
            aiming: this.controller.aiming,
            firing: fireHeld || firePressed,
          })
        : null;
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

    const combatInput: CombatInput = {
      fireHeld,
      firePressed,
      aimHeld: aimHeld && this.onFoot,
      reloadPressed,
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
    });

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

    this.pickups.update(step, this.controller, this.combat, this.bus, this.options.audio, (_kind, label) => {
      this.hud.showToast(label);
    });

    this.hud.update(step, this.controller.getStats(), this.combat.getHudState(), this.controller.dead);
    touch.endFrame();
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
    this.scene.remove(this.pickups.group);
    this.combat.clear();
    this.combat.projectiles.dispose();
    this.rig.dispose();
    this.pickups.dispose();
    this.hud.dispose();
    this.touch.dispose();
    this.targets.clear();
  }
}
