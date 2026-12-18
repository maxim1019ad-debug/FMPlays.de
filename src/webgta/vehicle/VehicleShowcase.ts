import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { GameRenderer } from '../gfx/GameRenderer';
import { ThirdPersonCamera } from '../render/camera';
import { VehicleAudio } from '../audio/VehicleAudio';
import { VehicleEffects } from './VehicleEffects';
import { VehicleManager } from './VehicleManager';
import { VehicleTemplateCache } from './VehicleAssets';
import type { ColliderBox } from './VehiclePhysics';
import { SHOWCASE_VEHICLE_IDS, START_VEHICLE_ID } from './vehicleData';

export interface VehicleShowcaseOptions {
  renderer: GameRenderer;
  input: InputManager;
  audioEngine: AudioEngine;
  bus: EventBus<WebGtaEvents>;
  /** Bisherige Showcase-Orbitkamera; wird abgelöst, damit sie nicht mit der Fahrkamera kämpft. */
  controls?: { dispose(): void } | null;
}

/** Gebäude- und Rand-Boxen der Vorschau-Szene (für Fahrphysik-Kollision und Kameraschutz). */
const SHOWCASE_COLLIDERS: readonly ColliderBox[] = [
  { minX: -26, maxX: -12, minZ: -28, maxZ: -14 }, // Glasturm
  { minX: -3.5, maxX: 9.5, minZ: -27, maxZ: -15 }, // Wohnhaus
  { minX: 12, maxX: 22, minZ: -28.5, maxZ: -17.5 }, // Hotel
  { minX: -48, maxX: -30, minZ: -28, maxZ: -14 }, // Industriehalle
  { minX: -56, maxX: 56, minZ: -46, maxZ: -40 }, // Nordrand
  { minX: -56, maxX: 56, minZ: 34, maxZ: 40 }, // Südrand
  { minX: -62, maxX: -56, minZ: -46, maxZ: 40 }, // Westrand
  { minX: 56, maxX: 62, minZ: -46, maxZ: 40 }, // Ostrand
];

const SPAWN_X = -24;
const SPAWN_Z = 7.5;
const PARKED_Z = 2.9;
const PARKED_X = [-15.5, -8.7, -1.9, 4.9, 11.7];

/**
 * Registriert das Fahrzeug-Modul in der Engine-Vorschau:
 * Fahrzeuge, Fahrkamera, Effekt-Pools und Motorsound.
 */
export class VehicleShowcase {
  readonly manager: VehicleManager;
  readonly effects: VehicleEffects;
  readonly camera: ThirdPersonCamera;
  readonly vehicleAudio: VehicleAudio;

  private readonly scene: THREE.Scene;
  private readonly renderer: GameRenderer;
  private readonly wallGroup = new THREE.Group();
  private readonly wallMaterial: THREE.MeshBasicMaterial;
  private readonly wallGeometry: THREE.BoxGeometry;
  private readonly onFirstGesture = (): void => {
    void this.vehicleAudio.unlock();
  };
  private disposed = false;

  constructor(options: VehicleShowcaseOptions) {
    const { renderer, input, audioEngine, bus } = options;
    this.renderer = renderer;
    this.scene = renderer.scene;

    // Alte Showcase-Orbitkamera abmelden: die Third-Person-Fahrkamera übernimmt.
    options.controls?.dispose();

    this.effects = new VehicleEffects(renderer.scene, renderer.preset.particleBudget);
    this.camera = new ThirdPersonCamera(renderer.camera);
    this.vehicleAudio = new VehicleAudio(audioEngine);

    // Unsichtbare Wand-Boxen für Raycast-Kamerakollision.
    this.wallMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.wallGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.wallGroup.name = 'VehicleColliders';
    const targets: THREE.Object3D[] = [];
    for (const box of SHOWCASE_COLLIDERS) {
      const mesh = new THREE.Mesh(this.wallGeometry, this.wallMaterial);
      mesh.position.set((box.minX + box.maxX) / 2, 15, (box.minZ + box.maxZ) / 2);
      mesh.scale.set(box.maxX - box.minX, 30, box.maxZ - box.minZ);
      mesh.updateMatrixWorld(true);
      this.wallGroup.add(mesh);
      targets.push(mesh);
    }
    renderer.scene.add(this.wallGroup);
    this.camera.setCollisionTargets(targets);

    this.manager = new VehicleManager({
      scene: renderer.scene,
      input,
      effects: this.effects,
      camera: this.camera,
      audio: this.vehicleAudio,
      templates: new VehicleTemplateCache(),
      bus,
      colliders: SHOWCASE_COLLIDERS,
    });

    // Fahrzeuge aufstellen: Startauto fährt der Spieler, die anderen stehen als Parkreihe.
    let starter: ReturnType<VehicleManager['spawnVehicle']> | null = null;
    let parkedIndex = 0;
    for (const specId of SHOWCASE_VEHICLE_IDS) {
      if (specId === START_VEHICLE_ID) {
        starter = this.manager.spawnVehicle(specId, SPAWN_X, SPAWN_Z, Math.PI / 2);
      } else {
        const x = PARKED_X[parkedIndex] ?? -16 + parkedIndex * 5.5;
        parkedIndex += 1;
        this.manager.spawnVehicle(specId, x, PARKED_Z, Math.PI / 2);
      }
    }
    if (starter) {
      this.manager.enterVehicle(starter);
    }

    // Motorsound startet erst nach der ersten Nutzer-Eingabe.
    window.addEventListener('pointerdown', this.onFirstGesture, { capture: true });
    window.addEventListener('keydown', this.onFirstGesture, { capture: true });
  }

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    this.manager.fixedUpdate(dt);
  }

  update(dt: number): void {
    if (this.disposed) return;
    this.manager.update(dt);
    this.effects.update(dt);
    // Schattenfokus folgt der Kamera bzw. dem Fahrzeug.
    this.renderer.updateShadowFollow(this.camera.getFocus());
  }

  getDebugState(): ReturnType<VehicleManager['getDebugState']> {
    return this.manager.getDebugState();
  }

  damageActive(amount: number): void {
    this.manager.damageActive(amount);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('pointerdown', this.onFirstGesture, { capture: true });
    window.removeEventListener('keydown', this.onFirstGesture, { capture: true });
    this.manager.dispose();
    this.effects.dispose();
    this.camera.dispose();
    this.vehicleAudio.dispose();
    this.scene.remove(this.wallGroup);
    this.wallGeometry.dispose();
    this.wallMaterial.dispose();
  }
}
