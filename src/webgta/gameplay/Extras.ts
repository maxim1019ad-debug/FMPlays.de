import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { enableBloom } from '../gfx/Materials';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { Minimap } from '../ui/Minimap';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { World } from '../world';
import {
  KIEZPAKETE,
  KIEZPAKET_COUNT,
  KIEZPAKET_REWARD,
  KIEZPAKET_PICKUP_RADIUS,
  KIEZPAKET_VEHICLE_RADIUS,
  KiezpaketeState,
  TAXI_FAIL_TEXTS,
  TAXI_STAND,
  TAXI_VEHICLE_SPEC_ID,
  TaxiJob,
  taxiJobReward,
  type TaxiFailReason,
} from './extrasData';
import './extras.css';

type VehicleEntryRef = NonNullable<VehicleManager['active']>;

export interface ExtrasOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  world: World;
  minimap: Minimap;
  root: HTMLElement;
  /** true, solange eine Mission läuft (blockiert den Taxi-Start). */
  isMissionActive: () => boolean;
  /** true, wenn der Spieler an einem Missionsstart steht (Priorität Mission). */
  isNearMissionStart: () => boolean;
  /** true, wenn ein Laden offen oder in Reichweite ist (Priorität Laden). */
  isShopBusy: () => boolean;
  /** Optional: Low-Preset (einfacheres Leuchtmaterial). */
  lowQuality?: boolean;
}

const PACKAGE_FLOAT_HEIGHT = 1.05;
const PACKAGE_SWING = 0.12;
const PACKAGE_SPIN = 1.1;

/**
 * Wiederholbare Nebenjobs im freien Spiel:
 * 1. Taxi-Job "Nachtfahrt" am Taxistand in Neon Heights (City Cab 90).
 * 2. 25 Kiezpakete in allen Distrikten (InstancedMesh, feste Positionen, SaveManager).
 * Nutzt den gleichen Nähe-Hinweis-/Marker-Aufbau wie die Läden, aber eigene Farben.
 * Eingabe-Priorität: Mission > Laden > Taxi-Job.
 */
export class Extras {
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly audio: AudioEngine;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly save: SaveManager;
  private readonly world: World;
  private readonly minimap: Minimap;
  private readonly isMissionActive: () => boolean;
  private readonly isNearMissionStart: () => boolean;
  private readonly isShopBusy: () => boolean;

  private readonly job = new TaxiJob();
  private readonly packages = new KiezpaketeState();

  // 3D-Marker (Taxistand + Fahrtziel) – geteilte Geometrien/Materialien.
  private readonly markerGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly standMaterial: THREE.MeshBasicMaterial;
  private readonly standBeamMaterial: THREE.MeshBasicMaterial;
  private readonly targetMaterial: THREE.MeshBasicMaterial;
  private readonly targetBeamMaterial: THREE.MeshBasicMaterial;
  private readonly standGroup: THREE.Group;
  private readonly standRing: THREE.Mesh;
  private readonly standBeam: THREE.Mesh;
  private readonly targetRing: THREE.Mesh;
  private readonly targetBeam: THREE.Mesh;
  private readonly targetGroup: THREE.Group;

  // Kiezpakete als ein InstancedMesh.
  private readonly packageGeometry: THREE.BoxGeometry;
  private readonly packageMaterial: THREE.MeshBasicMaterial;
  private readonly packageMesh: THREE.InstancedMesh;
  private readonly packageGroundY: number[] = [];
  private readonly dummy = new THREE.Object3D();

  // DOM
  private readonly hintEl: HTMLButtonElement;
  private readonly jobEl: HTMLDivElement;
  private readonly jobTitleEl: HTMLSpanElement;
  private readonly jobTimerEl: HTMLSpanElement;
  private readonly jobMsgEl: HTMLDivElement;
  private readonly packageEl: HTMLDivElement;

  private readonly unsubscribers: Array<() => void> = [];

  private jobVehicleId: string | null = null;
  private targetX = Number.NaN;
  private targetZ = Number.NaN;
  private nearStand = false;
  private elapsed = 0;
  private lastHintText = '';
  private lastJobKey = '';
  private lastPackageText = '';
  private lastTargetSet = false;
  private nearMissionStart = false;
  private missionActive = false;
  private nearMissionTimer = 0;
  private disposed = false;

  constructor(options: ExtrasOptions) {
    this.bus = options.bus;
    this.input = options.input;
    this.audio = options.audio;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.save = options.save;
    this.world = options.world;
    this.minimap = options.minimap;
    this.isMissionActive = options.isMissionActive;
    this.isNearMissionStart = options.isNearMissionStart;
    this.isShopBusy = options.isShopBusy;

    // ------------------------------------------------------------ Marker
    this.markerGeometry = new THREE.TorusGeometry(2.4, 0.16, 8, 36);
    this.markerGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.1, 0.1, 9, 8, 1, true);
    this.beamGeometry.translate(0, 4.5, 0);

    this.standMaterial = this.makeGlowMaterial(TAXI_STAND.color, 1.9);
    this.standBeamMaterial = this.makeBeamMaterial(TAXI_STAND.color, 0.3);
    this.targetMaterial = this.makeGlowMaterial(0xff9f43, 2.2);
    this.targetBeamMaterial = this.makeBeamMaterial(0xff9f43, 0.28);

    const standGroup = new THREE.Group();
    this.standGroup = standGroup;
    standGroup.name = 'TaxiStand';
    const standGroundY = this.world.getGroundHeight(TAXI_STAND.x, TAXI_STAND.z);
    standGroup.position.set(TAXI_STAND.x, standGroundY, TAXI_STAND.z);
    this.standRing = new THREE.Mesh(this.markerGeometry, this.standMaterial);
    this.standRing.position.y = 0.14;
    enableBloom(this.standRing);
    this.standBeam = new THREE.Mesh(this.beamGeometry, this.standBeamMaterial);
    this.standBeam.position.y = 0.05;
    enableBloom(this.standBeam);
    standGroup.add(this.standRing, this.standBeam);
    options.scene.add(standGroup);

    this.targetGroup = new THREE.Group();
    this.targetGroup.name = 'TaxiTarget';
    this.targetGroup.visible = false;
    this.targetRing = new THREE.Mesh(this.markerGeometry, this.targetMaterial);
    this.targetRing.position.y = 0.14;
    this.targetRing.scale.setScalar(1.15);
    enableBloom(this.targetRing);
    this.targetBeam = new THREE.Mesh(this.beamGeometry, this.targetBeamMaterial);
    this.targetBeam.position.y = 0.05;
    enableBloom(this.targetBeam);
    this.targetGroup.add(this.targetRing, this.targetBeam);
    options.scene.add(this.targetGroup);

    // ------------------------------------------------------------ Kiezpakete
    this.packageGeometry = new THREE.BoxGeometry(0.46, 0.36, 0.46);
    this.packageMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    if (options.lowQuality) {
      this.packageMaterial.color.setRGB(0.5, 0.95, 0.65);
    } else {
      this.packageMaterial.color.setRGB(0.55, 1.9, 1.15);
    }
    this.packageMesh = new THREE.InstancedMesh(this.packageGeometry, this.packageMaterial, KIEZPAKETE.length);
    this.packageMesh.name = 'Kiezpakete';
    this.packageMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.packageMesh.frustumCulled = false;
    enableBloom(this.packageMesh);
    options.scene.add(this.packageMesh);
    for (let i = 0; i < KIEZPAKETE.length; i += 1) {
      const def = KIEZPAKETE[i]!;
      this.packageGroundY.push(this.world.getGroundHeight(def.x, def.z));
    }

    options.minimap.setTaxiStand({ x: TAXI_STAND.x, z: TAXI_STAND.z, color: TAXI_STAND.accent });
    options.minimap.setPackages(KIEZPAKETE.map((p) => ({ x: p.x, z: p.z })));

    // ------------------------------------------------------------ DOM
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-extra-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.tryStartJob();
    });
    options.root.appendChild(this.hintEl);

    this.jobEl = document.createElement('div');
    this.jobEl.className = 'wg-extra-job';
    this.jobEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-extra-job__head';
    this.jobTitleEl = document.createElement('span');
    this.jobTitleEl.className = 'wg-extra-job__title';
    this.jobTitleEl.textContent = 'NACHTFAHRT';
    this.jobTimerEl = document.createElement('span');
    this.jobTimerEl.className = 'wg-extra-job__timer';
    head.append(this.jobTitleEl, this.jobTimerEl);
    this.jobMsgEl = document.createElement('div');
    this.jobMsgEl.className = 'wg-extra-job__msg';
    this.jobEl.append(head, this.jobMsgEl);
    options.root.appendChild(this.jobEl);

    this.packageEl = document.createElement('div');
    this.packageEl.className = 'wg-extra-packages';
    options.root.appendChild(this.packageEl);

    this.wireEvents();
    this.syncFromSave();
    this.updatePackageInstances(0);
  }

  // ------------------------------------------------------------ Öffentliche API

  /** Übernimmt gesammelte Pakete und beendet eine laufende Fahrt (Neustart/Weiter). */
  syncFromSave(): void {
    if (this.disposed) return;
    this.packages.syncFromSave(this.save.state.pickups.collected);
    this.resetJob();
    this.updatePackageCounter(true);
    this.lastPackageText = this.packageEl.textContent ?? '';
  }

  /** Beendet eine laufende Nachtfahrt ohne Meldung (Neustart/Weiter). */
  resetJob(): void {
    this.job.reset();
    this.jobVehicleId = null;
    this.hideJobUi();
    if (this.hintEl && !this.hintEl.hidden) this.hintEl.hidden = true;
    this.lastHintText = '';
    this.lastJobKey = '';
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    // Marker-Puls (nur Skalierung, keine Allokation).
    const wave = Math.sin(this.elapsed * 2.6);
    const scale = 1 + wave * 0.05;
    this.standRing.scale.set(scale, 1, scale);
    const targetScale = 1.15 * (1 + wave * 0.05);
    this.targetRing.scale.set(targetScale, targetScale, targetScale);

    this.updatePackageInstances(this.elapsed);

    const activeVehicle = this.vehicles.active;
    const onFoot = !activeVehicle || activeVehicle.physics.destroyed;
    const px = onFoot ? this.player.controller.position.x : activeVehicle.physics.x;
    const pz = onFoot ? this.player.controller.position.z : activeVehicle.physics.z;

    const standDx = px - TAXI_STAND.x;
    const standDz = pz - TAXI_STAND.z;
    this.nearStand = standDx * standDx + standDz * standDz <= TAXI_STAND.radius * TAXI_STAND.radius;
    // Missionsstatus/-nähe nur 4×/s abfragen (getDebugState alloziert) – Priorität bleibt erhalten.
    this.nearMissionTimer -= step;
    if (this.nearMissionTimer <= 0) {
      this.nearMissionTimer = 0.25;
      this.nearMissionStart = this.isNearMissionStart();
      this.missionActive = this.isMissionActive();
    }

    this.collectNearbyPackages(px, pz, onFoot, activeVehicle);

    if (this.job.active) {
      this.updateActiveJob(step, activeVehicle);
    } else {
      this.updateHint(onFoot, activeVehicle);
      if (this.input.wasPressed('interact')) {
        // Priorität: Mission > Laden > Taxi-Job. Mission/Laden bekommen E zuerst.
        if (!this.isMissionActive() && !this.nearMissionStart && !this.isShopBusy() && this.nearStand) {
          this.tryStartJob();
        }
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.standGroup.removeFromParent();
    this.targetGroup.removeFromParent();
    this.packageMesh.removeFromParent();
    this.markerGeometry.dispose();
    this.beamGeometry.dispose();
    this.packageGeometry.dispose();
    this.packageMaterial.dispose();
    this.standMaterial.dispose();
    this.standBeamMaterial.dispose();
    this.targetMaterial.dispose();
    this.targetBeamMaterial.dispose();
    this.packageMesh.dispose();
    this.minimap.setTaxiTarget(0, 0, false);
    this.minimap.setTaxiStand(null);
    this.hintEl.remove();
    this.jobEl.remove();
    this.packageEl.remove();
  }

  // ------------------------------------------------------------ Taxi-Job

  private updateActiveJob(step: number, activeVehicle: VehicleEntryRef | null): void {
    const dest = this.job.destination;
    if (!dest) {
      this.job.cancel();
      this.hideJobUi();
      return;
    }
    if (!activeVehicle || activeVehicle.id !== this.jobVehicleId) {
      this.failJob('vehicle_exited');
      return;
    }
    if (activeVehicle.physics.destroyed) {
      this.failJob('vehicle_destroyed');
      return;
    }

    const result = this.job.tick(step, activeVehicle.physics.x, activeVehicle.physics.z);
    if (result === 'arrived') {
      this.completeJob();
      return;
    }
    if (result === 'timeout') {
      this.failJob('timeout', true);
      return;
    }
    this.updateJobPanel(dest.label, activeVehicle.physics);
    this.updateHint(true, activeVehicle);
  }

  private tryStartJob(): void {
    if (this.disposed || this.job.active) return;
    if (this.player.controller.dead) return;
    if (this.isMissionActive()) {
      this.notify('Mission läuft – Nebenjob erst danach.', 'warning');
      return;
    }
    if (this.isNearMissionStart()) return;
    if (this.isShopBusy()) return;
    if (!this.nearStand) return;

    let active = this.vehicles.active;
    if (!active || active.physics.destroyed) {
      // Zu Fuß am Taxistand: in das City Cab 90 einsteigen (oder neues stellen).
      let taxi: VehicleEntryRef | null = null;
      let bestDist = 18;
      for (const entry of this.vehicles.vehicles) {
        if (entry.physics.destroyed) continue;
        if (entry.physics.spec.id !== TAXI_VEHICLE_SPEC_ID) continue;
        const dist = Math.hypot(entry.physics.x - TAXI_STAND.vehicleX, entry.physics.z - TAXI_STAND.vehicleZ);
        if (dist <= bestDist) {
          taxi = entry;
          bestDist = dist;
        }
      }
      if (!taxi) {
        taxi = this.vehicles.spawnVehicle(
          TAXI_VEHICLE_SPEC_ID,
          TAXI_STAND.vehicleX,
          TAXI_STAND.vehicleZ,
          TAXI_STAND.vehicleHeading,
        );
      }
      taxi.physics.reset(TAXI_STAND.vehicleX, TAXI_STAND.vehicleZ, TAXI_STAND.vehicleHeading);
      taxi.rig.root.position.set(TAXI_STAND.vehicleX, 0, TAXI_STAND.vehicleZ);
      taxi.rig.root.rotation.y = TAXI_STAND.vehicleHeading;
      if (!this.vehicles.enterVehicle(taxi)) return;
      this.player.setOnFoot(false);
      active = this.vehicles.active;
    }

    if (!active || active.physics.destroyed) return;
    if (active.physics.spec.id !== TAXI_VEHICLE_SPEC_ID) {
      this.notify('Nachtfahrt nur mit City Cab 90 – am Taxistand einsteigen.', 'warning');
      return;
    }

    const dest = this.job.start(TAXI_STAND.x, TAXI_STAND.z);
    if (!dest) return;
    this.jobVehicleId = active.id;
    this.targetX = dest.x;
    this.targetZ = dest.z;
    const groundY = this.world.getGroundHeight(dest.x, dest.z);
    this.targetGroup.position.set(dest.x, groundY, dest.z);
    this.targetGroup.visible = true;
    this.minimap.setTaxiTarget(dest.x, dest.z, true);
    this.lastTargetSet = true;
    this.lastJobKey = '';
    this.jobEl.hidden = false;
    this.hintEl.hidden = true;
    this.notify(`Nachtfahrt gestartet: Fahrgast möchte zum ${dest.label}.`, 'info', 3000);
    this.audio.playUiClick(640);
    this.updateJobPanel(dest.label, active.physics);
  }

  private completeJob(): void {
    const dest = this.job.destination;
    const reward = taxiJobReward(this.job.distanceM, this.job.timeLeftSec, this.job.timeLimitSec, this.job.crashes);
    const controller = this.player.controller;
    controller.addCash(reward.total);
    this.bus.emit('onCashTransaction', { label: 'Taxi: Nachtfahrt', amount: reward.total, kind: 'reward' });
    this.save.updatePlayer({ cash: controller.cash });
    this.save.updateStats({ taxiJobs: this.save.state.stats.taxiJobs + 1 });
    this.save.save('mission');
    this.jobVehicleId = null;
    this.hideJobUi();
    const parts = [`+$${reward.total}`];
    if (reward.tip > 0) parts.push(`Trinkgeld $${reward.tip}`);
    if (reward.calmBonus > 0) parts.push('ruhige Fahrt');
    const where = dest ? ` am ${dest.label}` : '';
    this.notify(`Nachtfahrt beendet${where}: ${parts.join(' · ')}`, 'success', 3800);
    this.audio.playPickup();
  }

  private failJob(reason: TaxiFailReason, alreadyEnded = false): void {
    if (!alreadyEnded) this.job.cancel();
    this.jobVehicleId = null;
    this.hideJobUi();
    this.notify(`Nachtfahrt fehlgeschlagen: ${TAXI_FAIL_TEXTS[reason]}`, 'danger', 3200);
    this.audio.playUiClick(200);
  }

  private hideJobUi(): void {
    if (!this.jobEl.hidden) this.jobEl.hidden = true;
    if (this.targetGroup.visible) this.targetGroup.visible = false;
    if (this.lastTargetSet) {
      this.lastTargetSet = false;
      this.minimap.setTaxiTarget(0, 0, false);
    }
  }

  private updateJobPanel(label: string, physics: { x: number; z: number }): void {
    const timeLeft = Math.ceil(this.job.timeLeftSec);
    const dist = Math.round(Math.hypot(physics.x - this.targetX, physics.z - this.targetZ));
    const key = `${label}|${timeLeft}|${dist}`;
    if (key === this.lastJobKey) return;
    this.lastJobKey = key;
    this.jobMsgEl.textContent = `Fahrgast: ${label} · ${dist} m`;
    const timer = `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`;
    this.jobTimerEl.textContent = timer;
    this.jobTimerEl.classList.toggle('is-low', timeLeft <= 10);
  }

  private updateHint(onFoot: boolean, activeVehicle: VehicleEntryRef | null): void {
    let text = '';
    if (this.nearStand && !this.job.active) {
      if (this.missionActive) {
        text = 'Taxi-Job pausiert – Mission läuft';
      } else if (this.isShopBusy() || this.nearMissionStart) {
        text = '';
      } else if (onFoot) {
        text = 'E: Nachtfahrt starten – City Cab 90 besteigen';
      } else if (activeVehicle && activeVehicle.physics.spec.id === TAXI_VEHICLE_SPEC_ID) {
        text = 'E: Nachtfahrt starten – Fahrgast einsteigen lassen';
      } else {
        text = 'E: Nachtfahrt – nur mit City Cab 90';
      }
    }
    if (text === '') {
      if (!this.hintEl.hidden) this.hintEl.hidden = true;
      this.lastHintText = '';
      return;
    }
    if (text !== this.lastHintText) {
      this.lastHintText = text;
      this.hintEl.textContent = text;
    }
    if (this.hintEl.hidden) this.hintEl.hidden = false;
  }

  // ------------------------------------------------------------ Kiezpakete

  private collectNearbyPackages(
    px: number,
    pz: number,
    onFoot: boolean,
    _activeVehicle: VehicleEntryRef | null,
  ): void {
    const radius = onFoot ? KIEZPAKET_PICKUP_RADIUS : KIEZPAKET_VEHICLE_RADIUS;
    const radiusSq = radius * radius;
    for (let i = 0; i < KIEZPAKETE.length; i += 1) {
      const def = KIEZPAKETE[i]!;
      if (this.packages.has(def.id)) continue;
      const dx = def.x - px;
      const dz = def.z - pz;
      if (dx * dx + dz * dz > radiusSq) continue;
      const result = this.packages.collect(def.id);
      if (!result.ok) continue;
      this.onPackageCollected(result.id, result.count, result.allDone, result.cash);
    }
  }

  private onPackageCollected(id: string, count: number, allDone: boolean, cash: number): void {
    const controller = this.player.controller;
    controller.addCash(cash);
    this.bus.emit('onCashTransaction', { label: 'Kiezpaket', amount: cash, kind: 'reward' });
    this.save.updatePlayer({ cash: controller.cash });
    this.save.addCollectedPickup(id);
    this.save.save('auto');
    this.updatePackageCounter(true);
    this.audio.playPickup();
    if (allDone) {
      this.bus.emit('onNotification', {
        text: `Alle ${KIEZPAKET_COUNT} Kiezpakete gesammelt! Belohnung +$${cash} (inkl. ${KIEZPAKET_REWARD} $)`,
        tone: 'success',
        durationMs: 4500,
      });
    } else {
      this.bus.emit('onPickup', {
        kind: 'cash',
        amount: cash,
        label: `Kiezpaket ${count}/${KIEZPAKET_COUNT}`,
      });
    }
  }

  private updatePackageCounter(force = false): void {
    const text = `Pakete: ${this.packages.count}/${KIEZPAKET_COUNT}`;
    if (!force && text === this.lastPackageText) return;
    this.lastPackageText = text;
    if (this.packageEl.textContent !== text) this.packageEl.textContent = text;
    this.packageEl.hidden = false;
  }

  /** Schreibt alle 25 Paket-Matrizen (schweben, drehen, gesammelte unsichtbar). */
  private updatePackageInstances(elapsed: number): void {
    const dummy = this.dummy;
    for (let i = 0; i < KIEZPAKETE.length; i += 1) {
      const def = KIEZPAKETE[i]!;
      if (this.packages.has(def.id)) {
        dummy.position.set(def.x, -50, def.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0, 0, 0);
      } else {
        const phase = i * 0.7;
        const y = this.packageGroundY[i]! + PACKAGE_FLOAT_HEIGHT + Math.sin(elapsed * 2.1 + phase) * PACKAGE_SWING;
        dummy.position.set(def.x, y, def.z);
        dummy.rotation.set(0, elapsed * PACKAGE_SPIN + phase, 0.18);
        dummy.scale.set(1, 1, 1);
      }
      dummy.updateMatrix();
      this.packageMesh.setMatrixAt(i, dummy.matrix);
    }
    this.packageMesh.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ Events & Hilfen

  private wireEvents(): void {
    this.unsubscribers.push(
      this.bus.on('onVehicleDamage', ({ vehicleId, amount }) => {
        if (!this.job.active || vehicleId !== this.jobVehicleId) return;
        if (amount >= 1) this.job.noteCrash(amount);
      }),
      this.bus.on('onVehicleExplode', ({ vehicleId }) => {
        if (this.job.active && vehicleId === this.jobVehicleId) this.failJob('vehicle_destroyed');
      }),
      this.bus.on('onWantedOutcome', ({ outcome }) => {
        if (!this.job.active) return;
        this.failJob(outcome === 'busted' ? 'busted' : 'wasted');
      }),
      this.bus.on('onPlayerRespawn', () => {
        if (this.job.active) this.failJob('wasted');
      }),
      this.bus.on('onMissionUpdate', ({ status }) => {
        if (status === 'started' && this.job.active) this.failJob('cancelled');
      }),
    );
  }

  private makeGlowMaterial(color: number, intensity: number): THREE.MeshBasicMaterial {
    const material = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    material.color.setHex(color);
    material.color.multiplyScalar(intensity);
    return material;
  }

  private makeBeamMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
    const material = new THREE.MeshBasicMaterial({
      toneMapped: false,
      fog: false,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    material.color.setHex(color);
    return material;
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }
}
