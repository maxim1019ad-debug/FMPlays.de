import * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import { enableBloom } from '../gfx/Materials.ts';
import { FIRE_SPRAY_RANGE, FIRETRUCK_SPRAY_POWER, waterPowerAt } from '../emergency/emergencyLogic.ts';
import { FIRETRUCK_ID, registerEmergencyVehicles } from '../emergency/emergencyVehicles.ts';
import type { EmergencySystem } from '../emergency/EmergencySystem.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { PoliceSystem } from '../police/PoliceSystem.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { NavTarget } from '../nav/navTypes.ts';
import type { World } from '../world/index.ts';
import { Jobs2Engine, type Jobs2Signal, type Jobs2TickContext } from './jobs2Engine.ts';
import {
  FAHRDIENST_JOB_VEHICLE_ID,
  FISCHER_JOB_VEHICLE_ID,
  JOBS2_DEFS,
  JOBS2_ORDER,
  RETTUNG_JOB_VEHICLE_ID,
  formatJobs2Time,
  type Jobs2JobId,
  type Jobs2Stop,
} from './jobs2Data.ts';
import './jobs2.css';

type VehicleEntryRef = NonNullable<VehicleManager['active']>;

export interface Jobs2MapMarker {
  id: string;
  x: number;
  z: number;
  color: string;
  label: string;
}

export interface Jobs2SystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  emergency: EmergencySystem;
  root: HTMLElement;
  isMissionActive: () => boolean;
  isNearMissionStart: () => boolean;
  isShopBusy: () => boolean;
  isInteractionBlocked?: () => boolean;
  isOtherJobActive?: () => boolean;
  onPhoneRefresh?: () => void;
  onMapMarkers?: (markers: readonly Jobs2MapMarker[]) => void;
  onMapTarget?: (x: number, z: number, active: boolean, color?: string) => void;
  random?: () => number;
}

interface StartMarker {
  id: Jobs2JobId;
  group: THREE.Group;
  ring: THREE.Mesh;
  x: number;
  z: number;
  phase: number;
}

const JOB2_VEHICLE_IDS: Readonly<Record<Jobs2JobId, string>> = {
  fahrdienst: FAHRDIENST_JOB_VEHICLE_ID,
  rettung: RETTUNG_JOB_VEHICLE_ID,
  feuerwehr: FIRETRUCK_ID,
  fischer: FISCHER_JOB_VEHICLE_ID,
};

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Laufzeit der Nebenjobs Runde 2 (Fahrdienst, Rettungsdienst, Feuerwehr, Fischer):
 * 3D-Marker an den Startpunkten, Nähe-Hinweis (E), Zielmarker, HUD-Panel mit
 * TAKT/AKTION-Knopf, Fahrzeugbereitstellung, Brandstellen über EmergencySystem,
 * Belohnung, Save (additiv `jobs2`) und Handy-Start.
 */
export class Jobs2System {
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly world: World;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly emergency: EmergencySystem;
  private readonly isMissionActive: () => boolean;
  private readonly isNearMissionStart: () => boolean;
  private readonly isShopBusy: () => boolean;
  private readonly isInteractionBlocked: () => boolean;
  private readonly isOtherJobActive: () => boolean;
  private readonly onPhoneRefresh: () => void;
  private readonly onMapMarkers: (markers: readonly Jobs2MapMarker[]) => void;
  private readonly onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;

  private readonly engine: Jobs2Engine;
  private readonly markers: StartMarker[] = [];
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly materials: THREE.MeshBasicMaterial[] = [];
  private readonly targetGroup: THREE.Group;
  private readonly targetRing: THREE.Mesh;
  private readonly targetBeam: THREE.Mesh;
  private readonly targetMaterial: THREE.MeshBasicMaterial;
  private readonly targetBeamMaterial: THREE.MeshBasicMaterial;

  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelTitleEl: HTMLSpanElement;
  private readonly panelTimerEl: HTMLSpanElement;
  private readonly panelMsgEl: HTMLDivElement;
  private readonly panelStageEl: HTMLDivElement;
  private readonly tapBtn: HTMLButtonElement;
  private readonly unsubscribers: Array<() => void> = [];

  private jobVehicleId: string | null = null;
  private jobFireIds: number[] = [];
  private elapsed = 0;
  private promptNearId: Jobs2JobId | null = null;
  private lastHintText = '';
  private lastPanelKey = '';
  private lastButtonMode = '';
  private targetActive = false;
  private targetX = 0;
  private targetZ = 0;
  private targetKey = '';
  private pendingCrash = false;
  private pendingTap = false;
  private holdHeld = false;
  private disposed = false;

  constructor(options: Jobs2SystemOptions) {
    this.bus = options.bus;
    this.input = options.input;
    this.world = options.world;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.emergency = options.emergency;
    this.isMissionActive = options.isMissionActive;
    this.isNearMissionStart = options.isNearMissionStart;
    this.isShopBusy = options.isShopBusy;
    this.isInteractionBlocked = options.isInteractionBlocked ?? (() => false);
    this.isOtherJobActive = options.isOtherJobActive ?? (() => false);
    this.onPhoneRefresh = options.onPhoneRefresh ?? (() => {});
    this.onMapMarkers = options.onMapMarkers ?? (() => {});
    this.onMapTarget = options.onMapTarget ?? (() => {});
    this.engine = new Jobs2Engine(options.random);
    registerEmergencyVehicles();

    this.ringGeometry = new THREE.TorusGeometry(2.2, 0.15, 8, 32);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.09, 0.09, 8, 8, 1, true);
    this.beamGeometry.translate(0, 4, 0);

    for (const id of JOBS2_ORDER) {
      const def = JOBS2_DEFS[id];
      const color = new THREE.Color(def.color);
      const ringMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
      ringMat.color.copy(color).multiplyScalar(1.8);
      const beamMat = new THREE.MeshBasicMaterial({
        toneMapped: false,
        fog: false,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      beamMat.color.copy(color);
      this.materials.push(ringMat, beamMat);
      const group = new THREE.Group();
      group.name = `Job2Marker_${id}`;
      const groundY = this.world.getGroundHeight(def.start.x, def.start.z);
      group.position.set(def.start.x, groundY, def.start.z);
      const ring = new THREE.Mesh(this.ringGeometry, ringMat);
      ring.position.y = 0.14;
      enableBloom(ring);
      const beam = new THREE.Mesh(this.beamGeometry, beamMat);
      beam.position.y = 0.05;
      enableBloom(beam);
      group.add(ring, beam);
      options.scene.add(group);
      this.markers.push({ id, group, ring, x: def.start.x, z: def.start.z, phase: this.markers.length * 0.8 });
    }

    this.targetGroup = new THREE.Group();
    this.targetGroup.name = 'Job2Target';
    this.targetGroup.visible = false;
    this.targetMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    this.targetMaterial.color.setHex(0x5cffa8).multiplyScalar(2.1);
    this.targetBeamMaterial = new THREE.MeshBasicMaterial({
      toneMapped: false,
      fog: false,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.targetBeamMaterial.color.setHex(0x5cffa8);
    this.targetRing = new THREE.Mesh(this.ringGeometry, this.targetMaterial);
    this.targetRing.position.y = 0.14;
    this.targetRing.scale.setScalar(1.15);
    enableBloom(this.targetRing);
    this.targetBeam = new THREE.Mesh(this.beamGeometry, this.targetBeamMaterial);
    this.targetBeam.position.y = 0.05;
    enableBloom(this.targetBeam);
    this.targetGroup.add(this.targetRing, this.targetBeam);
    options.scene.add(this.targetGroup);

    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-job2-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const id = this.promptNearId;
      if (id) this.startJob(id);
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-job2-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-job2-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-job2-panel__title';
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-job2-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl);
    this.panelMsgEl = document.createElement('div');
    this.panelMsgEl.className = 'wg-job2-panel__msg';
    this.panelStageEl = document.createElement('div');
    this.panelStageEl.className = 'wg-job2-panel__stage';
    this.tapBtn = document.createElement('button');
    this.tapBtn.type = 'button';
    this.tapBtn.className = 'wg-job2-tap';
    this.tapBtn.hidden = true;
    this.tapBtn.textContent = 'TAKT';
    this.tapBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const stage = this.engine.getActiveInfo()?.stage;
      if (stage === 'cpr') this.pendingTap = true;
      this.holdHeld = true;
    });
    const releaseHold = (): void => {
      this.holdHeld = false;
    };
    this.tapBtn.addEventListener('pointerup', releaseHold);
    this.tapBtn.addEventListener('pointercancel', releaseHold);
    this.tapBtn.addEventListener('pointerleave', releaseHold);
    this.tapBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    this.panelEl.append(head, this.panelMsgEl, this.panelStageEl, this.tapBtn);
    options.root.appendChild(this.panelEl);

    this.onMapMarkers(this.getMapMarkers());
    this.wireEvents();
    this.syncFromSave();
  }

  // ------------------------------------------------------------ Öffentliche API

  get isActive(): boolean {
    return this.engine.isActive;
  }

  get activeId(): Jobs2JobId | null {
    return this.engine.activeId;
  }

  getMapMarkers(): Jobs2MapMarker[] {
    return JOBS2_ORDER.map((id) => ({
      id: `j2-${id}`,
      x: JOBS2_DEFS[id].start.x,
      z: JOBS2_DEFS[id].start.z,
      color: JOBS2_DEFS[id].accent,
      label: JOBS2_DEFS[id].title,
    }));
  }

  getDebugState(): {
    activeId: Jobs2JobId | null;
    stage: string | null;
    step: number;
    timeLeftSec: number;
    earned: number;
    jobVehicleId: string | null;
    jobFireIds: number[];
    statuses: Record<string, string>;
    progress: Record<string, { completed: number; tier: number; tierProgress: number; certificates: number }>;
    cprHits: number;
    cprMisses: number;
    cprBeatIndex: number;
    firesTotal: number;
    spreadCount: number;
    special: string | null;
    smuggler: boolean;
    smugglerFound: boolean;
    target: Jobs2Stop | null;
    message: string;
  } {
    const info = this.engine.getActiveInfo();
    const statuses: Record<string, string> = {};
    const progress: Record<string, { completed: number; tier: number; tierProgress: number; certificates: number }> = {};
    for (const id of JOBS2_ORDER) {
      statuses[id] = this.engine.getStatus(id);
      progress[id] = this.engine.getProgress(id);
    }
    return {
      activeId: this.engine.activeId,
      stage: info?.stage ?? null,
      step: info?.step ?? 0,
      timeLeftSec: Math.round((info?.timeLeftSec ?? 0) * 10) / 10,
      earned: info?.earned ?? 0,
      jobVehicleId: this.jobVehicleId,
      jobFireIds: [...this.jobFireIds],
      statuses,
      progress,
      cprHits: info?.cprHits ?? 0,
      cprMisses: info?.cprMisses ?? 0,
      cprBeatIndex: info?.cprBeatIndex ?? 0,
      firesTotal: info?.firesTotal ?? 0,
      spreadCount: info?.spreadCount ?? 0,
      special: info?.special ?? null,
      smuggler: info?.smuggler ?? false,
      smugglerFound: info?.smugglerFound ?? false,
      target: info?.target ?? null,
      message: info?.message ?? '',
    };
  }

  getActiveInfo(): {
    id: Jobs2JobId;
    stage: string;
    targetLabel: string;
    message: string;
    timeLeftSec: number;
    progressFrac: number;
    rankLabel: string;
    tier: number;
  } | null {
    const info = this.engine.getActiveInfo();
    if (!info) return null;
    return {
      id: info.id,
      stage: info.stage,
      targetLabel: this.getActiveLabel(),
      message: info.message,
      timeLeftSec: info.timeLeftSec,
      progressFrac: info.progressFrac,
      rankLabel: info.rankLabel,
      tier: info.tier,
    };
  }

  getActiveLabel(): string {
    const info = this.engine.getActiveInfo();
    if (info?.id === 'fahrdienst' && info.special) {
      return `${this.engine.getTargetLabel()} · ${info.special === 'strike' ? 'Streik-Lage' : 'Sturmlage'}`;
    }
    return this.engine.getTargetLabel();
  }

  /** Navigationsziel des aktiven Jobs (für Navi/Minimap). */
  getNavigationTarget(): NavTarget | null {
    const info = this.engine.getActiveInfo();
    if (!info || !info.target) return null;
    const def = JOBS2_DEFS[info.id];
    const onFootAction = info.id === 'feuerwehr' && (info.stage === 'clear' || info.stage === 'rescue');
    return {
      id: `job2-${info.id}-${Math.round(info.target.x)}-${Math.round(info.target.z)}-${info.stage}`,
      x: info.target.x,
      z: info.target.z,
      label: this.getActiveLabel() || info.target.label,
      requiresVehicle: !onFootAction,
      kind: 'mission',
      missionId: null,
      start: {
        x: def.start.x,
        z: def.start.z,
        label: def.start.label,
        requiresVehicle: true,
        heading: def.start.yaw,
      },
    };
  }

  /** Sync aus dem Spielstand („Weiter“ / neues Spiel): Fortschritt laden, aktiven Job verwerfen. */
  syncFromSave(): void {
    if (this.disposed) return;
    this.clearJobFires();
    this.engine.restore(this.save.state.jobs2);
    this.jobVehicleId = null;
    this.pendingCrash = false;
    this.pendingTap = false;
    this.holdHeld = false;
    this.hidePanel();
    this.hideHint();
    this.hideTarget();
    this.onPhoneRefresh();
  }

  /** Startet einen Job (Marker/E, Handy-Missionen-App oder Debug). */
  startJob(id: Jobs2JobId): boolean {
    if (this.disposed) return false;
    if (this.engine.isActive) {
      this.notify('Es läuft schon ein Job – erst im Handy unter Missionen abbrechen.', 'warning');
      return false;
    }
    if (this.isOtherJobActive()) {
      this.notify('Es läuft schon ein anderer Job – erst abbrechen.', 'warning');
      return false;
    }
    if (this.isMissionActive()) {
      this.notify('Mission läuft – Nebenjob erst danach.', 'warning');
      return false;
    }
    if (this.player.controller.dead) return false;
    const def = JOBS2_DEFS[id];
    const ownCarUsed = id === 'fahrdienst' && this.hasOwnVehicleActive();
    const vehicleId = this.prepareJobVehicle(id);
    if (!vehicleId) {
      this.notify('Kein passendes Fahrzeug verfügbar – bitte frei parken und erneut versuchen.', 'warning');
      return false;
    }
    if (!this.engine.start(id)) {
      this.jobVehicleId = null;
      return false;
    }
    let firesSpawned = 0;
    if (id === 'feuerwehr') {
      for (const fire of this.engine.getInitialFires()) {
        this.jobFireIds.push(this.emergency.spawnJobFire(fire.kind, fire.x, fire.z));
        firesSpawned += 1;
      }
      void firesSpawned;
    }
    this.promptNearId = null;
    this.hideHint();
    this.targetKey = '';
    this.pendingCrash = false;
    this.pendingTap = false;
    this.holdHeld = false;
    this.persistJobs2();
    this.updatePanel(true);
    const extra =
      id === 'fahrdienst'
        ? ownCarUsed
          ? ' Eigenes Auto im Einsatz – sanft fahren für Trinkgeld.'
          : ' Miet-Taxi wird gestellt – dein eigenes Auto geht auch.'
        : id === 'rettung'
          ? ' EKG-Minispiel: im Rhythmus E / TAKT tippen (4 Takte).'
          : id === 'feuerwehr'
            ? ' Wasserwerfer läuft automatisch, solange du nah genug am Feuer stehst.'
            : ' Alternativ über den Hofweg/Feldweg fahren.';
    this.bus.emit('onNotification', {
      text: `Job gestartet: ${def.title} – ${def.briefing}${extra}`,
      tone: 'info',
      durationMs: 4200,
    });
    this.onPhoneRefresh();
    return true;
  }

  /** Bricht den aktiven Job ab (Handy-Missionen-App / Debug). */
  cancelJob(): boolean {
    if (this.disposed) return false;
    const id = this.engine.cancel();
    if (!id) return false;
    this.clearJobFires();
    this.cleanupActive();
    this.save.save('mission');
    this.bus.emit('onNotification', {
      text: `Job abgebrochen: ${JOBS2_DEFS[id].title}`,
      tone: 'info',
      durationMs: 2400,
    });
    this.onPhoneRefresh();
    return true;
  }

  // ------------------------------------------------------------ Fester Simulationsschritt

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const activeId = this.engine.activeId;
    if (!activeId) return;
    const activeVehicle = this.vehicles.active;
    const jobEntry = this.jobVehicleId
      ? this.vehicles.vehicles.find((entry) => entry.id === this.jobVehicleId)
      : undefined;
    const inActive = activeVehicle !== null && !activeVehicle.physics.destroyed;

    // Feuerwehr: Wasserwerfer des Feuerwehrautos auf Job-Brände (nutzt vorhandene Feuer-Logik).
    if (activeId === 'feuerwehr') this.sprayJobFires(dt, activeVehicle);

    const poseX = inActive ? activeVehicle!.physics.x : this.player.controller.position.x;
    const poseZ = inActive ? activeVehicle!.physics.z : this.player.controller.position.z;
    const speed = inActive ? activeVehicle!.physics.speed : 0;
    const crashed = this.pendingCrash;
    this.pendingCrash = false;
    const tap = this.pendingTap;
    this.pendingTap = false;

    let firesRemaining: number | undefined;
    if (activeId === 'feuerwehr') {
      firesRemaining = 0;
      for (const fireId of this.jobFireIds) {
        const state = this.emergency.getFireStateById(fireId);
        if (state && state.active) firesRemaining += 1;
      }
    }
    const inJobVehicle = inActive && activeVehicle!.id === this.jobVehicleId;
    const vehicleDestroyed = jobEntry
      ? jobEntry.physics.destroyed
      : activeVehicle
        ? activeVehicle.physics.destroyed
        : false;

    const ctx: Jobs2TickContext = {
      x: poseX,
      z: poseZ,
      speed,
      inVehicle: inActive,
      inJobVehicle,
      vehicleDestroyed,
      playerDead: this.player.controller.dead,
      wantedLevel: this.police.wantedSystem.level,
      crashed,
      tap,
      interacting: this.input.isDown('interact') || this.holdHeld,
      firesRemaining,
    };

    const out: Jobs2Signal[] = [];
    this.engine.tick(dt, ctx, out);
    if (out.length > 0) this.processSignals(out);
  }

  // ------------------------------------------------------------ Frame-Update (Eingabe/Darstellung)

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    for (const marker of this.markers) {
      const scale = 1 + Math.sin(this.elapsed * 2.4 + marker.phase) * 0.06;
      marker.ring.scale.set(scale, 1, scale);
    }
    const activeId = this.engine.activeId;
    const showStarts = activeId === null;
    for (const marker of this.markers) {
      if (marker.group.visible !== showStarts) marker.group.visible = showStarts;
    }
    if (activeId) {
      const stage = this.engine.getActiveInfo()?.stage;
      if (stage === 'cpr' && this.input.wasPressed('interact')) this.pendingTap = true;
      this.updateTargetMarker();
      this.updatePanel(false);
      this.hideHint();
      return;
    }

    const activeVehicle = this.vehicles.active;
    const inActive = activeVehicle !== null && !activeVehicle.physics.destroyed;
    const poseX = inActive ? activeVehicle!.physics.x : this.player.controller.position.x;
    const poseZ = inActive ? activeVehicle!.physics.z : this.player.controller.position.z;
    let nearId: Jobs2JobId | null = null;
    let nearDist = Infinity;
    for (const id of JOBS2_ORDER) {
      const start = JOBS2_DEFS[id].start;
      const dist = dist2(poseX, poseZ, start.x, start.z);
      if (dist <= start.radius && dist < nearDist) {
        nearDist = dist;
        nearId = id;
      }
    }
    if (
      nearId !== null &&
      !this.isMissionActive() &&
      !this.isNearMissionStart() &&
      !this.isShopBusy() &&
      !this.isOtherJobActive()
    ) {
      this.promptNearId = nearId;
      this.showHint(nearId);
    } else {
      this.promptNearId = null;
      this.hideHint();
    }
    if (this.input.wasPressed('interact') && this.promptNearId !== null && !this.isInteractionBlocked()) {
      this.startJob(this.promptNearId);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.clearJobFires();
    for (const marker of this.markers) marker.group.removeFromParent();
    this.targetGroup.removeFromParent();
    this.ringGeometry.dispose();
    this.beamGeometry.dispose();
    for (const mat of this.materials) mat.dispose();
    this.targetMaterial.dispose();
    this.targetBeamMaterial.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
    this.onMapTarget(0, 0, false);
    this.onMapMarkers([]);
  }

  // ------------------------------------------------------------ Debug-Hilfen (Browser-Tests)

  debugTeleportTo(x: number, z: number, heading = 0): boolean {
    if (!this.engine.isActive) return false;
    const active = this.vehicles.active;
    if (active && !active.physics.destroyed && active.id === this.jobVehicleId) {
      active.physics.reset(x, z, heading);
      active.rig.root.position.set(x, this.world.getGroundHeight(x, z), z);
      active.rig.root.rotation.y = heading;
      return true;
    }
    if (active && !active.physics.destroyed) {
      active.physics.reset(x, z, heading);
      active.rig.root.position.set(x, this.world.getGroundHeight(x, z), z);
      active.rig.root.rotation.y = heading;
      return true;
    }
    const y = this.world.getGroundHeight(x, z);
    this.player.controller.teleport(x, y, z, heading);
    this.player.camera.setYaw(heading);
    return true;
  }

  debugSetHold(active: boolean): void {
    this.holdHeld = active === true;
  }

  debugTap(): boolean {
    if (!this.engine.isActive) return false;
    this.pendingTap = true;
    return true;
  }

  debugAdvance(seconds: number): boolean {
    if (!this.engine.isActive) return false;
    let remaining = Math.max(0, Math.min(30, Number.isFinite(seconds) ? seconds : 0));
    while (remaining > 0 && this.engine.isActive) {
      const dt = Math.min(0.05, remaining);
      this.fixedUpdate(dt);
      remaining -= dt;
    }
    return true;
  }

  // ------------------------------------------------------------ Signale

  private processSignals(signals: readonly Jobs2Signal[]): void {
    for (const sig of signals) {
      if (sig.type === 'objective' || sig.type === 'progress') {
        this.notify(sig.message, sig.type === 'objective' ? 'info' : 'success', 3000);
        this.targetKey = '';
        this.onPhoneRefresh();
      } else if (sig.type === 'spread') {
        this.jobFireIds.push(this.emergency.spawnJobFire(sig.fire.kind, sig.fire.x, sig.fire.z));
        this.notify(sig.message, 'danger', 3200);
        this.targetKey = '';
        this.onPhoneRefresh();
      } else if (sig.type === 'completed') {
        this.handleCompleted(sig);
      } else {
        this.handleFailed(sig.jobId, sig.message);
      }
    }
  }

  private handleCompleted(sig: Extract<Jobs2Signal, { type: 'completed' }>): void {
    const id = sig.jobId;
    const def = JOBS2_DEFS[id];
    if (sig.reward > 0) {
      this.player.controller.addCash(sig.reward);
      this.save.updatePlayer({ cash: this.player.controller.cash });
      this.bus.emit('onCashTransaction', {
        label: `Job: ${def.title}`,
        amount: sig.reward,
        kind: 'reward',
      });
    }
    // Pausen-Statistik „Jobs erledigt“ erweitern (additiv).
    const st = this.save.state.stats;
    this.save.updateStats({ jobsCompleted: st.jobsCompleted + 1 });
    // Fortschritt (Stufe/Zertifikat) speichern.
    this.save.updateJobs2(this.engine.serialize());
    this.clearJobFires();
    this.cleanupActive();
    this.save.save('mission');
    this.notify(sig.message, 'success', 4600);
    this.onPhoneRefresh();
  }

  private handleFailed(id: Jobs2JobId, message: string): void {
    this.clearJobFires();
    this.cleanupActive();
    this.save.save('mission');
    this.bus.emit('onNotification', {
      text: `Job fehlgeschlagen: ${JOBS2_DEFS[id].title} – ${message}`,
      tone: 'danger',
      durationMs: 3800,
    });
    this.onPhoneRefresh();
  }

  private cleanupActive(): void {
    this.jobVehicleId = null;
    this.targetActive = false;
    this.targetKey = '';
    this.targetGroup.visible = false;
    this.onMapTarget(0, 0, false);
    this.hidePanel();
    this.pendingTap = false;
    this.pendingCrash = false;
    this.holdHeld = false;
  }

  private clearJobFires(): void {
    for (const fireId of this.jobFireIds) this.emergency.clearJobFire(fireId);
    this.jobFireIds = [];
  }

  private sprayJobFires(dt: number, activeVehicle: VehicleEntryRef | null): void {
    if (this.jobFireIds.length === 0) return;
    const info = this.engine.getActiveInfo();
    if (!info || (info.stage !== 'extinguish' && info.stage !== 'drive')) return;
    if (!activeVehicle || activeVehicle.physics.destroyed) return;
    if (activeVehicle.physics.spec.id !== FIRETRUCK_ID) return;
    const p = activeVehicle.physics;
    const from = { x: p.x + Math.sin(p.heading) * 1.8, y: 1.4, z: p.z + Math.cos(p.heading) * 1.8 };
    let sprayed = false;
    for (const fireId of this.jobFireIds) {
      const state = this.emergency.getFireStateById(fireId);
      if (!state || !state.active) continue;
      const dist = Math.hypot(p.x - state.x, p.z - state.z);
      if (dist > FIRE_SPRAY_RANGE) continue;
      const power = waterPowerAt(dist, FIRETRUCK_SPRAY_POWER);
      this.emergency.sprayJobFire(fireId, dt, power, from);
      sprayed = true;
    }
    if (sprayed) this.emergency.markExternalSpraying();
  }

  // ------------------------------------------------------------ Fahrzeuge

  private hasOwnVehicleActive(): boolean {
    const active = this.vehicles.active;
    return active !== null && !active.physics.destroyed;
  }

  private prepareJobVehicle(id: Jobs2JobId): string | null {
    const specId = JOB2_VEHICLE_IDS[id];
    const start = JOBS2_DEFS[id].start;
    let active = this.vehicles.active;

    // Fahrdienst: eigenes Auto bleibt (Bonus), sonst Miet-Taxi stellen.
    if (id === 'fahrdienst' && active && !active.physics.destroyed) {
      this.jobVehicleId = active.id;
      return active.id;
    }

    if (active && !active.physics.destroyed && active.physics.spec.id === specId) {
      if (active.physics.health < active.physics.spec.maxHealth * 0.6) {
        active.physics.reset(active.physics.x, active.physics.z, active.physics.heading);
      }
      this.jobVehicleId = active.id;
      return active.id;
    }

    let entry: VehicleEntryRef | null = null;
    for (const candidate of this.vehicles.vehicles) {
      if (candidate.physics.destroyed) continue;
      if (candidate.physics.spec.id !== specId) continue;
      if (dist2(candidate.physics.x, candidate.physics.z, start.x, start.z) > 24) continue;
      entry = candidate;
      break;
    }
    if (!entry) entry = this.vehicles.spawnVehicle(specId, start.x, start.z, start.yaw);
    entry.physics.reset(start.x, start.z, start.yaw);
    entry.rig.root.position.set(start.x, this.world.getGroundHeight(start.x, start.z), start.z);
    entry.rig.root.rotation.y = start.yaw;
    entry.rig.root.visible = true;
    if (this.vehicles.active && this.vehicles.active !== entry) {
      this.vehicles.exitVehicle();
      if (this.vehicles.active && this.vehicles.active !== entry) this.vehicles.active = null;
    }
    if (!this.vehicles.enterVehicle(entry)) return null;
    this.player.setOnFoot(false);
    active = this.vehicles.active;
    this.jobVehicleId = active ? active.id : entry.id;
    return this.jobVehicleId;
  }

  // ------------------------------------------------------------ Zielmarker & Panel

  private updateTargetMarker(): void {
    const info = this.engine.getActiveInfo();
    const target = info?.target ?? null;
    if (!info || !target) {
      if (this.targetActive) this.hideTarget();
      return;
    }
    const def = JOBS2_DEFS[info.id];
    const key = `${info.id}|${info.stage}|${target.x}|${target.z}|${target.label}`;
    if (key !== this.targetKey) {
      this.targetKey = key;
      const y = this.world.getGroundHeight(target.x, target.z);
      this.targetGroup.position.set(target.x, y, target.z);
      this.targetGroup.visible = true;
      this.targetMaterial.color.setHex(def.color).multiplyScalar(2.1);
      this.targetBeamMaterial.color.setHex(def.color);
    }
    const scale = 1.15 * (1 + Math.sin(this.elapsed * 3.1) * 0.05);
    this.targetRing.scale.set(scale, scale, scale);
    if (!this.targetActive || this.targetX !== target.x || this.targetZ !== target.z) {
      this.targetActive = true;
      this.targetX = target.x;
      this.targetZ = target.z;
      this.onMapTarget(target.x, target.z, true, def.accent);
    }
  }

  private hideTarget(): void {
    this.targetGroup.visible = false;
    if (this.targetActive) {
      this.targetActive = false;
      this.onMapTarget(0, 0, false);
    }
  }

  private updatePanel(force: boolean): void {
    const info = this.engine.getActiveInfo();
    if (!info) {
      this.hidePanel();
      return;
    }
    const def = JOBS2_DEFS[info.id];
    const timerVisible = !(info.id === 'fahrdienst' && info.stage === 'pickup');
    const timer = timerVisible ? formatJobs2Time(info.timeLeftSec) : '—';
    let msg = info.message;
    if (info.id === 'rettung' && info.stage === 'cpr') {
      msg = `${msg} · Treffer ${info.cprHits}, Fehler ${info.cprMisses}`;
    }
    const holdSuffix =
      info.id === 'feuerwehr' && (info.stage === 'clear' || info.stage === 'rescue')
        ? ` · Halten ${Math.min(1.5, info.holdSec).toFixed(1)}/1.5 s`
        : '';
    const stageLine = `Ziel: ${this.getActiveLabel()}${holdSuffix} · ${info.rankLabel} · Abbruch im Handy → Missionen`;
    let buttonMode = '';
    if (info.stage === 'cpr' && info.id === 'rettung') buttonMode = 'cpr';
    else if (info.id === 'feuerwehr' && (info.stage === 'clear' || info.stage === 'rescue')) buttonMode = 'hold';
    const key = `${info.id}|${info.stage}|${info.step}|${msg}|${stageLine}|${Math.ceil(info.timeLeftSec)}|${buttonMode}`;
    if (!force && key === this.lastPanelKey) return;
    this.lastPanelKey = key;
    this.panelTitleEl.textContent = `${def.title.toUpperCase()} · ${info.rankLabel}`;
    this.panelTimerEl.textContent = timer;
    this.panelTimerEl.classList.toggle('is-low', timerVisible && info.timeLeftSec <= 10);
    this.panelMsgEl.textContent = msg;
    this.panelStageEl.textContent = stageLine;
    this.panelEl.style.setProperty('--job2-accent', def.accent);
    if (this.panelEl.hidden) this.panelEl.hidden = false;
    if (buttonMode !== this.lastButtonMode) {
      this.lastButtonMode = buttonMode;
      if (buttonMode === '') {
        this.tapBtn.hidden = true;
        this.holdHeld = false;
      } else {
        this.tapBtn.hidden = false;
        this.tapBtn.textContent = buttonMode === 'cpr' ? 'TAKT (E)' : 'AKTION halten';
        this.tapBtn.classList.toggle('is-hold', buttonMode === 'hold');
      }
    }
  }

  private hidePanel(): void {
    if (!this.panelEl.hidden) this.panelEl.hidden = true;
    this.lastPanelKey = '';
    this.lastButtonMode = '';
    if (!this.tapBtn.hidden) this.tapBtn.hidden = true;
  }

  private showHint(id: Jobs2JobId): void {
    const def = JOBS2_DEFS[id];
    const text = `E: „${def.title}“ starten – ${def.tagline}`;
    if (text !== this.lastHintText) {
      this.lastHintText = text;
      this.hintEl.textContent = text;
    }
    if (this.hintEl.hidden) this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
    this.lastHintText = '';
  }

  // ------------------------------------------------------------ Events & Hilfen

  private wireEvents(): void {
    this.unsubscribers.push(
      this.bus.on('onWantedOutcome', ({ outcome }) => {
        if (!this.engine.isActive) return;
        const id = this.engine.cancel();
        if (!id) return;
        this.clearJobFires();
        this.cleanupActive();
        this.handleFailed(id, outcome === 'busted' ? 'Verhaftet' : 'Ausgeschieden');
      }),
      this.bus.on('onVehicleExplode', ({ vehicleId }) => {
        if (!this.engine.isActive) return;
        if (vehicleId !== this.jobVehicleId) return;
        const id = this.engine.cancel();
        if (!id) return;
        this.handleFailed(id, 'Fahrzeug zerstört');
      }),
      this.bus.on('onVehicleDamage', ({ vehicleId, amount }) => {
        if (!this.engine.isActive) return;
        if (vehicleId !== this.jobVehicleId) return;
        if (amount >= 2) this.pendingCrash = true;
      }),
      this.bus.on('onMissionUpdate', ({ missionId, status }) => {
        if (status === 'started' && !missionId.startsWith('job') && this.engine.isActive) {
          this.cancelJob();
        }
      }),
    );
  }

  private persistJobs2(): void {
    this.save.updateJobs2(this.engine.serialize());
    this.save.save('mission');
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }
}
