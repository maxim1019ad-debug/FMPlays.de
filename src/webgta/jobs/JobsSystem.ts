import * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import { enableBloom } from '../gfx/Materials.ts';
import { RaceOpponents } from '../missions/RaceOpponents.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { PoliceSystem } from '../police/PoliceSystem.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import { VEHICLE_SPECS } from '../vehicle/vehicleData.ts';
import type { NavTarget } from '../nav/navTypes.ts';
import type { World } from '../world/index.ts';
import { JobEngine, type JobSignal, type JobTickContext } from './jobEngine.ts';
import {
  HEIST_SPOTS,
  JOB_DEFS,
  JOB_FAIL_TEXTS,
  JOB_ORDER,
  RACE_DEFS,
  isJobId,
  isJobNightHour,
  isRaceJob,
  pickJobVehicleId,
  type JobId,
  type JobStopDef,
  type JobVehicleKind,
} from './jobTypes.ts';
import './jobs.css';

type VehicleEntryRef = NonNullable<VehicleManager['active']>;

export interface JobMapMarker {
  id: JobId;
  x: number;
  z: number;
  color: string;
  label: string;
}

export interface JobsSystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  root: HTMLElement;
  getHours: () => number;
  isMissionActive: () => boolean;
  isNearMissionStart: () => boolean;
  isShopBusy: () => boolean;
  isInteractionBlocked?: () => boolean;
  /** Nebenjobs Runde 2 (ab v4.2): true, wenn dort gerade ein Job läuft. */
  isOtherJobActive?: () => boolean;
  onPhoneRefresh?: () => void;
  onMapMarkers?: (markers: readonly JobMapMarker[]) => void;
  onMapTarget?: (x: number, z: number, active: boolean, color?: string) => void;
}

interface StartMarker {
  id: JobId;
  group: THREE.Group;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  x: number;
  z: number;
  phase: number;
}

const JOB_VEHICLE_KINDS: Partial<Record<JobId, JobVehicleKind>> = {
  taxi: 'taxi',
  courier: 'courier',
  tow: 'tow',
  'race-city': 'race',
  'race-harbor': 'race',
  'race-kiez': 'race',
};

const HEIST_CAR_COLOR = 0x35ffcf;

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Laufzeit für Nebenjobs, Straßenrennen und den Heist "Neon-Bank":
 * 3D-Marker an Kontakten/Orten, Nähe-Hinweis (E), Zielmarker, HUD-Panel,
 * Renngegner mit Startampel, Fahndung/Alarm, Belohnung, Save und Handy-Start.
 * Nutzt die bestehenden Schnittstellen von Welt, Fahrzeugen, Spieler, Polizei,
 * SaveManager und HUD – die anderen Spiele bleiben unberührt.
 */
export class JobsSystem {
  private readonly scene: THREE.Scene;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly world: World;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly getHours: () => number;
  private readonly isMissionActive: () => boolean;
  private readonly isNearMissionStart: () => boolean;
  private readonly isShopBusy: () => boolean;
  private readonly isInteractionBlocked: () => boolean;
  private readonly isOtherJobActive: () => boolean;
  private readonly onPhoneRefresh: () => void;
  private readonly onMapMarkers: (markers: readonly JobMapMarker[]) => void;
  private readonly onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;

  private readonly engine = new JobEngine();
  private readonly markers: StartMarker[] = [];
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly materials: THREE.MeshBasicMaterial[] = [];
  private readonly targetGroup: THREE.Group;
  private readonly targetRing: THREE.Mesh;
  private readonly targetBeam: THREE.Mesh;
  private readonly targetMaterial: THREE.MeshBasicMaterial;
  private readonly targetBeamMaterial: THREE.MeshBasicMaterial;
  private readonly opponents = new Map<JobId, RaceOpponents>();

  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelTitleEl: HTMLSpanElement;
  private readonly panelTimerEl: HTMLSpanElement;
  private readonly panelMsgEl: HTMLDivElement;
  private readonly panelStageEl: HTMLDivElement;
  private readonly unsubscribers: Array<() => void> = [];

  private jobVehicleId: string | null = null;
  private heistCarId: string | null = null;
  private elapsed = 0;
  private promptNearId: JobId | null = null;
  private lastHintText = '';
  private lastPanelKey = '';
  private targetActive = false;
  private targetX = 0;
  private targetZ = 0;
  private targetKey = '';
  private saveTimer = 0;
  private disposed = false;

  constructor(options: JobsSystemOptions) {
    this.scene = options.scene;
    this.bus = options.bus;
    this.input = options.input;
    this.world = options.world;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.getHours = options.getHours;
    this.isMissionActive = options.isMissionActive;
    this.isNearMissionStart = options.isNearMissionStart;
    this.isShopBusy = options.isShopBusy;
    this.isInteractionBlocked = options.isInteractionBlocked ?? (() => false);
    this.isOtherJobActive = options.isOtherJobActive ?? (() => false);
    this.onPhoneRefresh = options.onPhoneRefresh ?? (() => {});
    this.onMapMarkers = options.onMapMarkers ?? (() => {});
    this.onMapTarget = options.onMapTarget ?? (() => {});

    this.ringGeometry = new THREE.TorusGeometry(2.2, 0.15, 8, 32);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.09, 0.09, 8, 8, 1, true);
    this.beamGeometry.translate(0, 4, 0);

    // Startmarker für alle Jobs/Rennen/Heist.
    for (const id of JOB_ORDER) {
      const def = JOB_DEFS[id];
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
      group.name = `JobMarker_${id}`;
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
      this.markers.push({
        id,
        group,
        ring,
        beam,
        x: def.start.x,
        z: def.start.z,
        phase: this.markers.length * 0.8,
      });
    }

    // Zielmarker für den aktiven Job.
    this.targetGroup = new THREE.Group();
    this.targetGroup.name = 'JobTarget';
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

    // DOM: Nähe-Hinweis + Job-Panel.
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-job-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const id = this.promptNearId;
      if (!id) return;
      this.startJob(id);
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-job-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-job-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-job-panel__title';
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-job-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl);
    this.panelMsgEl = document.createElement('div');
    this.panelMsgEl.className = 'wg-job-panel__msg';
    this.panelStageEl = document.createElement('div');
    this.panelStageEl.className = 'wg-job-panel__stage';
    this.panelEl.append(head, this.panelMsgEl, this.panelStageEl);
    options.root.appendChild(this.panelEl);

    this.onMapMarkers(this.getMapMarkers());
    this.wireEvents();
    this.syncFromSave();
  }

  // ------------------------------------------------------------ Öffentliche API

  getMapMarkers(): JobMapMarker[] {
    return JOB_ORDER.map((id) => ({
      id,
      x: JOB_DEFS[id].start.x,
      z: JOB_DEFS[id].start.z,
      color: JOB_DEFS[id].accent,
      label: JOB_DEFS[id].title,
    }));
  }

  getDebugState(): {
    activeId: JobId | null;
    stage: string | null;
    step: number;
    timeLeftSec: number;
    raceCountdown: number;
    raceElapsedSec: number;
    jobVehicleId: string | null;
    heistCarId: string | null;
    statuses: Record<string, string>;
    bestTimes: Record<string, number | null>;
    completedCounts: Record<string, number>;
  } {
    const info = this.engine.getActiveInfo();
    const statuses: Record<string, string> = {};
    const bestTimes: Record<string, number | null> = {};
    const completedCounts: Record<string, number> = {};
    for (const id of JOB_ORDER) {
      statuses[id] = this.engine.getStatus(id);
      bestTimes[id] = this.engine.getBestTime(id);
      completedCounts[id] = this.engine.getCompletedCount(id);
    }
    return {
      activeId: this.engine.activeId,
      stage: info?.stage ?? null,
      step: info?.step ?? 0,
      timeLeftSec: Math.round((info?.timeLeftSec ?? 0) * 10) / 10,
      raceCountdown: info ? Math.round(info.raceCountdown * 10) / 10 : 0,
      raceElapsedSec: info ? Math.round(info.raceElapsedSec * 100) / 100 : 0,
      jobVehicleId: this.jobVehicleId,
      heistCarId: this.heistCarId,
      statuses,
      bestTimes,
      completedCounts,
    };
  }

  /** Aktive Job-Infos für HUD/Handy/Debug. */
  getActiveInfo(): {
    id: JobId;
    stage: string;
    targetLabel: string;
    message: string;
    timeLeftSec: number;
    progressFrac: number;
    alarmTriggered: boolean;
    raceCountdown: number;
    raceElapsedSec: number;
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
      alarmTriggered: info.alarmTriggered,
      raceCountdown: info.raceCountdown,
      raceElapsedSec: info.raceElapsedSec,
    };
  }

  /** Navigationsziel des aktiven Jobs (für Navi/Minimap). */
  getNavigationTarget(): NavTarget | null {
    const info = this.engine.getActiveInfo();
    const target = this.getActiveTarget();
    if (!info || !target) return null;
    const def = JOB_DEFS[info.id];
    const vehicleJob = JOB_VEHICLE_KINDS[info.id] !== undefined;
    return {
      id: `job-${info.id}-${Math.round(target.x)}-${Math.round(target.z)}`,
      x: target.x,
      z: target.z,
      label: this.getActiveLabel() || target.label,
      requiresVehicle: vehicleJob || info.id === 'heist-neon',
      kind: 'mission',
      missionId: null,
      start: {
        x: def.start.x,
        z: def.start.z,
        label: def.start.label,
        requiresVehicle: vehicleJob,
        heading: def.start.yaw,
      },
    };
  }

  getActiveTarget(): JobStopDef | null {
    const info = this.engine.getActiveInfo();
    if (!info) return null;
    // Heist: Sobald der Spieler im Fluchtauto sitzt, geht es zur Bank.
    if (info.id === 'heist-neon' && info.stage === 'getaway') {
      const active = this.vehicles.active;
      const entered =
        active !== null && active.id === this.heistCarId && !active.physics.destroyed;
      return entered ? HEIST_SPOTS.bank : HEIST_SPOTS.getawayCar;
    }
    return info.target;
  }

  getActiveLabel(): string {
    const target = this.getActiveTarget();
    if (this.engine.activeId === 'heist-neon' && this.engine.getActiveInfo()?.stage === 'getaway') {
      const active = this.vehicles.active;
      const entered = active !== null && active.id === this.heistCarId && !active.physics.destroyed;
      return entered ? 'Fluchtauto zur Neon-Bank bringen' : 'Fluchtauto am Parkplatz holen';
    }
    return target?.label ?? '';
  }

  /** Sync aus dem Spielstand („Weiter“ / neues Spiel): Fortschritt und ggf. aktiver Job. */
  syncFromSave(): void {
    if (this.disposed) return;
    this.stopAllOpponents();
    this.engine.restore(this.save.state.jobs);
    this.jobVehicleId = null;
    this.hidePanel();
    this.hideHint();
    const active = this.engine.activeId;
    if (!active) {
      this.heistCarId = null;
      this.hideTarget();
      return;
    }
    const vehicle = this.vehicles.active;
    const kind = JOB_VEHICLE_KINDS[active];
    if (kind) {
      if (vehicle && !vehicle.physics.destroyed) {
        this.jobVehicleId = vehicle.id;
      } else {
        this.prepareJobVehicle(active, kind);
      }
    }
    if (active === 'heist-neon') {
      this.ensureHeistCar(vehicle ?? null);
    } else {
      this.heistCarId = null;
    }
    if (isRaceJob(active)) {
      const opp = this.getOpponents(active);
      opp?.reset();
    }
    this.bus.emit('onNotification', {
      text: `Job fortgesetzt: ${JOB_DEFS[active].title}`,
      tone: 'info',
      durationMs: 2400,
    });
    this.updatePanel(true);
    this.onPhoneRefresh();
  }

  /** Startet einen Job (per Marker/E, Handy-Missionen-App oder Debug). */
  startJob(id: JobId): boolean {
    if (this.disposed) return false;
    if (this.engine.isActive) {
      this.notify('Es läuft schon ein Job – erst in der Missionen-App abbrechen.', 'warning');
      return false;
    }
    if (this.isOtherJobActive()) {
      this.notify('Es läuft schon ein anderer Job – erst in der Missionen-App abbrechen.', 'warning');
      return false;
    }
    if (this.isMissionActive()) {
      this.notify('Mission läuft – Nebenjob erst danach.', 'warning');
      return false;
    }
    if (this.player.controller.dead) return false;
    const def = JOB_DEFS[id];
    const night = isJobNightHour(this.getHours());
    if (id === 'burglary' && !night) {
      this.notify(`Einbruch nur bei Nacht (21–5 Uhr). ${JOB_FAIL_TEXTS.not_at_night}`, 'warning', 3200);
      return false;
    }

    // Fahrzeug für Fahr-Jobs bereitstellen (Taxi, Kurier-Zweirad, Abschlepper, Rennwagen).
    const kind = JOB_VEHICLE_KINDS[id];
    if (kind) {
      const vehicleId = this.prepareJobVehicle(id, kind);
      if (!vehicleId) return false;
    } else {
      this.jobVehicleId = null;
    }
    if (id === 'heist-neon') {
      this.ensureHeistCar(this.vehicles.active);
    } else {
      this.heistCarId = null;
    }

    if (!this.engine.start(id, { isNight: night })) return false;
    if (isRaceJob(id)) {
      const opp = this.getOpponents(id);
      opp?.reset();
    }
    this.promptNearId = null;
    this.hideHint();
    this.targetKey = '';
    this.saveTimer = 0;
    this.persistJobs();
    this.updatePanel(true);
    this.bus.emit('onNotification', {
      text: `Job gestartet: ${def.title} – ${def.briefing}`,
      tone: 'info',
      durationMs: 3000,
    });
    this.onPhoneRefresh();
    return true;
  }

  /** Bricht den aktiven Job ab (Handy-Missionen-App / Debug). */
  cancelJob(): boolean {
    if (this.disposed) return false;
    const id = this.engine.cancel();
    if (!id) return false;
    this.cleanupActive(id);
    this.persistJobs();
    this.bus.emit('onNotification', {
      text: `Job abgebrochen: ${JOB_DEFS[id].title}`,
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
    const poseX = activeVehicle ? activeVehicle.physics.x : this.player.controller.position.x;
    const poseZ = activeVehicle ? activeVehicle.physics.z : this.player.controller.position.z;
    const info = this.engine.getActiveInfo();

    let racePlace = 1;
    if (isRaceJob(activeId)) {
      const opp = this.getOpponents(activeId);
      if (info?.stage === 'running' && opp) {
        opp.fixedUpdate(dt, poseX, poseZ);
        racePlace = opp.finishedCount + 1;
      } else {
        racePlace = 1;
      }
    }

    const heistEntry = this.heistCarId
      ? this.vehicles.vehicles.find((entry) => entry.id === this.heistCarId)
      : undefined;
    const ctx: JobTickContext = {
      x: poseX,
      z: poseZ,
      speed: activeVehicle ? activeVehicle.physics.speed : 0,
      vehicleActive: activeVehicle !== null && !activeVehicle.physics.destroyed,
      inJobVehicle: activeVehicle !== null && activeVehicle.id === this.jobVehicleId,
      vehicleDestroyed: activeVehicle !== null && activeVehicle.physics.destroyed,
      playerDead: this.player.controller.dead,
      wantedLevel: this.police.wantedSystem.level,
      isNight: isJobNightHour(this.getHours()),
      crouching: this.player.controller.crouching,
      racePlace,
      heistCarEntered:
        activeVehicle !== null &&
        activeVehicle.id === this.heistCarId &&
        !activeVehicle.physics.destroyed,
      heistCarDestroyed: heistEntry !== undefined && heistEntry.physics.destroyed,
    };

    const out: JobSignal[] = [];
    this.engine.tick(dt, ctx, out);
    if (out.length > 0) this.processSignals(out);

    this.saveTimer += dt;
    if (this.saveTimer >= 0.5) {
      this.saveTimer = 0;
      if (this.engine.isActive) this.persistJobs(false);
    }
  }

  // ------------------------------------------------------------ Frame-Update (Eingabe/Darstellung)

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    // Marker pulsieren.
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
      this.updateTargetMarker();
      this.updateOpponentVisuals(activeId, step);
      this.updatePanel(false);
      this.hideHint();
      return;
    }

    // Freies Spiel: nächsten Job-Start in Reichweite suchen.
    const activeVehicle = this.vehicles.active;
    const poseX = activeVehicle ? activeVehicle.physics.x : this.player.controller.position.x;
    const poseZ = activeVehicle ? activeVehicle.physics.z : this.player.controller.position.z;
    let nearId: JobId | null = null;
    let nearDist = Infinity;
    for (const id of JOB_ORDER) {
      const start = JOB_DEFS[id].start;
      const dist = dist2(poseX, poseZ, start.x, start.z);
      if (dist <= start.radius && dist < nearDist) {
        nearDist = dist;
        nearId = id;
      }
    }
    if (nearId !== null && !this.isMissionActive() && !this.isNearMissionStart() && !this.isShopBusy() && !this.isOtherJobActive()) {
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
    this.stopAllOpponents();
    for (const opp of this.opponents.values()) opp.dispose();
    this.opponents.clear();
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

  // ------------------------------------------------------------ Signale

  private processSignals(signals: readonly JobSignal[]): void {
    for (const sig of signals) {
      if (sig.type === 'objective' || sig.type === 'progress') {
        this.notify(sig.message, sig.type === 'objective' ? 'info' : 'success', 2800);
        this.targetKey = '';
        this.persistJobs();
        this.onPhoneRefresh();
      } else if (sig.type === 'alarm') {
        this.police.wantedSystem.addHeat(sig.heat, JOB_DEFS[sig.jobId].title);
        this.notify(sig.message, 'danger', 3200);
        this.persistJobs();
        this.onPhoneRefresh();
      } else if (sig.type === 'completed') {
        this.handleCompleted(sig);
      } else {
        this.handleFailed(sig.jobId, sig.message);
      }
    }
  }

  private handleCompleted(sig: Extract<JobSignal, { type: 'completed' }>): void {
    const id = sig.jobId;
    const def = JOB_DEFS[id];
    if (sig.reward > 0) {
      this.player.controller.addCash(sig.reward);
      this.save.updatePlayer({ cash: this.player.controller.cash });
      this.bus.emit('onCashTransaction', {
        label: `Job: ${def.title}`,
        amount: sig.reward,
        kind: 'reward',
      });
    }
    if (sig.unlockedVehicle) {
      const before = this.save.state.garage.owned.includes(sig.unlockedVehicle);
      this.save.addOwnedVehicle(sig.unlockedVehicle);
      if (!before) {
        this.notify(`${VEHICLE_SPECS[sig.unlockedVehicle]?.name ?? sig.unlockedVehicle} für die Garage freigeschaltet!`, 'success', 3600);
      }
    }
    if (id === 'heist-neon') {
      this.police.wantedSystem.reset('Neon-Bank – Beute übergeben');
    }
    this.cleanupActive(id);
    this.bus.emit('onMissionUpdate', {
      missionId: `job-${id}`,
      status: 'completed',
      checkpointIndex: 1,
      checkpointTotal: 1,
      timeLeftSec: null,
      message: sig.message,
    });
    this.persistJobs();
    this.save.save('mission');
    this.notify(sig.message, 'success', 4200);
    this.onPhoneRefresh();
  }

  private handleFailed(id: JobId, message: string): void {
    if (id === 'heist-neon') {
      this.police.wantedSystem.reset('Neon-Bank – abgebrochen');
    }
    this.cleanupActive(id);
    this.persistJobs();
    this.save.save('mission');
    this.bus.emit('onNotification', {
      text: `Job fehlgeschlagen: ${JOB_DEFS[id].title} – ${message}`,
      tone: 'danger',
      durationMs: 3600,
    });
    this.onPhoneRefresh();
  }

  private cleanupActive(id: JobId): void {
    if (isRaceJob(id)) this.opponents.get(id)?.stop();
    this.jobVehicleId = null;
    this.heistCarId = null;
    this.targetActive = false;
    this.targetKey = '';
    this.targetGroup.visible = false;
    this.onMapTarget(0, 0, false);
    this.hidePanel();
  }

  private failFromEvent(reason: 'busted' | 'wasted' | 'vehicle_destroyed'): void {
    // Der Zustandsautomat prüft Tod/Fahrzeug im nächsten Tick selbst; hier nur
    // Ereignisse, die nicht aus dem Snapshot kommen (Verhaftung).
    if (reason !== 'busted') return;
    const id = this.engine.activeId;
    if (!id) return;
    this.engine.cancel();
    this.handleFailed(id, JOB_FAIL_TEXTS.busted);
  }

  // ------------------------------------------------------------ Fahrzeuge & Gegner

  private prepareJobVehicle(id: JobId, kind: JobVehicleKind): string | null {
    const specs = Object.values(VEHICLE_SPECS).map((spec) => ({ id: spec.id, name: spec.name }));
    const specId = pickJobVehicleId(kind, specs);
    const start = JOB_DEFS[id].start;
    let active = this.vehicles.active;
    if (active && !active.physics.destroyed && active.physics.spec.id === specId) {
      if (active.physics.health < active.physics.spec.maxHealth * 0.6) {
        active.physics.reset(active.physics.x, active.physics.z, active.physics.heading);
      }
      this.jobVehicleId = active.id;
      return active.id;
    }
    // Passendes Fahrzeug am Start wiederverwenden oder neu stellen.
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
    entry.rig.root.position.set(start.x, 0, start.z);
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

  private ensureHeistCar(active: VehicleEntryRef | null): void {
    const specs = Object.values(VEHICLE_SPECS).map((spec) => ({ id: spec.id, name: spec.name }));
    const specId = pickJobVehicleId('getaway', specs);
    let entry = this.heistCarId
      ? this.vehicles.vehicles.find((candidate) => candidate.id === this.heistCarId)
      : undefined;
    if (active && active.physics.spec.id === specId && !active.physics.destroyed && !entry) {
      entry = active;
    }
    if (!entry) {
      entry = this.vehicles.spawnVehicle(
        specId,
        HEIST_SPOTS.getawayCar.x,
        HEIST_SPOTS.getawayCar.z,
        Math.PI,
      );
      entry.physics.reset(HEIST_SPOTS.getawayCar.x, HEIST_SPOTS.getawayCar.z, Math.PI);
      entry.rig.root.position.set(HEIST_SPOTS.getawayCar.x, 0, HEIST_SPOTS.getawayCar.z);
      entry.rig.root.rotation.y = Math.PI;
      entry.rig.root.visible = true;
    }
    entry.rig.setBodyColor(HEIST_CAR_COLOR);
    this.heistCarId = entry.id;
  }

  private getOpponents(id: JobId): RaceOpponents | null {
    if (!isRaceJob(id)) return null;
    const existing = this.opponents.get(id);
    if (existing) return existing;
    const start = JOB_DEFS[id].start;
    const race = RACE_DEFS[id];
    if (!race) return null;
    const opp = new RaceOpponents({
      scene: this.scene,
      graph: this.world.graph,
      startX: start.x,
      startZ: start.z,
      startYaw: start.yaw,
      checkpoints: race.checkpoints,
    });
    this.opponents.set(id, opp);
    return opp;
  }

  private stopAllOpponents(): void {
    for (const opp of this.opponents.values()) opp.stop();
  }

  private updateOpponentVisuals(id: JobId, dt: number): void {
    if (!isRaceJob(id)) return;
    const opp = this.opponents.get(id);
    if (!opp) return;
    const active = this.vehicles.active;
    const px = active ? active.physics.x : this.player.controller.position.x;
    const pz = active ? active.physics.z : this.player.controller.position.z;
    opp.update(dt, px, pz);
  }

  // ------------------------------------------------------------ Zielmarker & Panel

  private updateTargetMarker(): void {
    const target = this.getActiveTarget();
    if (!target) {
      if (this.targetActive) this.hideTarget();
      return;
    }
    const def = JOB_DEFS[this.engine.activeId!];
    const key = `${this.engine.activeId}|${target.x}|${target.z}|${target.label}`;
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
    const def = JOB_DEFS[info.id];
    const target = this.getActiveTarget();
    const msg = this.engine.getMessage();
    const timerVisible = !(info.id === 'taxi' && info.stage === 'pickup');
    const timer = timerVisible ? this.formatTime(info.timeLeftSec) : '—';
    const stageLine =
      target !== null
        ? `Ziel: ${this.getActiveLabel()} · Abbruch im Handy → Missionen`
        : 'Abbruch im Handy → Missionen';
    const key = `${info.id}|${info.stage}|${info.step}|${msg}|${target?.label ?? ''}|${Math.ceil(info.timeLeftSec)}`;
    if (!force && key === this.lastPanelKey) return;
    this.lastPanelKey = key;
    this.panelTitleEl.textContent = def.title.toUpperCase();
    this.panelTimerEl.textContent = timer;
    this.panelTimerEl.classList.toggle('is-low', timerVisible && info.timeLeftSec <= 10);
    this.panelMsgEl.textContent = msg;
    this.panelStageEl.textContent = stageLine;
    const color = def.accent;
    this.panelEl.style.setProperty('--job-accent', color);
    if (this.panelEl.hidden) this.panelEl.hidden = false;
  }

  private hidePanel(): void {
    if (!this.panelEl.hidden) this.panelEl.hidden = true;
    this.lastPanelKey = '';
  }

  private showHint(id: JobId): void {
    const def = JOB_DEFS[id];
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
        this.failFromEvent(outcome === 'busted' ? 'busted' : 'wasted');
      }),
      this.bus.on('onVehicleExplode', ({ vehicleId }) => {
        if (!this.engine.isActive) return;
        if (this.engine.activeId === 'heist-neon') {
          if (vehicleId !== this.heistCarId) return;
        } else if (vehicleId !== this.jobVehicleId) {
          return;
        }
        const id = this.engine.activeId;
        if (!id) return;
        this.engine.cancel();
        this.handleFailed(id, JOB_FAIL_TEXTS.vehicle_destroyed);
      }),
      this.bus.on('onMissionUpdate', ({ missionId, status }) => {
        if (status === 'started' && !missionId.startsWith('job-') && this.engine.isActive) {
          this.cancelJob();
        }
      }),
    );
  }

  private persistJobs(saveNow = true): void {
    this.save.updateJobs(this.engine.serialize());
    if (saveNow) this.save.save('mission');
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }

  private formatTime(seconds: number): string {
    const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
  }

  /** Für Tests/Debug: ist die ID ein bekannter Job? */
  static isValidJob(id: unknown): id is JobId {
    return isJobId(id);
  }
}
