import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { PlayerModule } from '../player/PlayerModule';
import type { PoliceSystem } from '../police/PoliceSystem';
import type { MissionsSave, SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { World } from '../world';
import type { NavTarget } from '../nav/navTypes';
import { ChaseTarget } from './ChaseTarget';
import { MissionCore, type MissionSignal, type MissionSnapshot } from './MissionCore';
import { MissionMarkers, type StartMarkerPosition } from './MissionMarkers';
import { RaceOpponents } from './RaceOpponents';
import {
  ESCAPE_HIDEOUT_COOL_RATE,
  ESCAPE_HIDEOUT_HEAT_CAP,
  ESCAPE_START_HEAT,
  HEIST_CAR_COLOR,
  HEIST_CAR_SPEC_ID,
  HEIST_CAR_X,
  HEIST_CAR_YAW,
  HEIST_CAR_Z,
  HEIST_START_HEAT,
  MISSION_DEFS,
  MISSION_ORDER,
  SHADOW_DEST_X,
  SHADOW_DEST_Z,
  SHADOW_ROUTE_FROM_X,
  SHADOW_ROUTE_FROM_Z,
  SHADOW_TARGET_COLOR,
  SHADOW_TARGET_SPEC_ID,
  SHADOW_TARGET_SPEED,
  SHADOW_TARGET_START_X,
  SHADOW_TARGET_START_YAW,
  SHADOW_TARGET_START_Z,
  isMissionId,
  type MissionId,
} from './types';
import './missions.css';

const SPAWNED_VEHICLE_FOR_RACE = 'viperaRS';
const SPAWNED_VEHICLE_FOR_JOB = 'kestrel240';
const SPAWNED_VEHICLE_FOR_HEIST = 'viperaRS';
const RETRY_WINDOW_SEC = 14;
const RISK_SPEED = 31;
const RISK_WINDOW_SEC = 2.5;
// 25 % statt 32 % pro 2,5-s-Fenster über 112 km/h: riskantes Fahren wird bestraft, aber
// nicht jeder kurze Überholvorgang ruft sofort die Polizei (plus kleines Speeding-Revier).
const RISK_CHANCE = 0.25;
const CRASH_HEAT = 9;
const HIDEOUT_COOL_CHUNK = 1;

export interface MissionUiBridge {
  setMissionTarget(x: number, z: number, active?: boolean): void;
  clearMissionTarget(): void;
}

export interface MissionSystemOptions {
  scene: import('three').Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  ui: MissionUiBridge;
  /** Optionaler Container für den antippbaren Nähe-Hinweis (z. B. #webgta-app). */
  root?: HTMLElement;
  /** Optionaler Zufallsgenerator (Tests/Debug). */
  random?: () => number;
  /** Optional: blockiert E-Start/Neustart, solange z. B. ein Laden-Panel offen ist. */
  isInteractionBlocked?: () => boolean;
}

interface SnappedStart {
  x: number;
  z: number;
  y: number;
  yaw: number;
  label: string;
  radius: number;
}

/**
 * Missionssystem für Web GTA: drei Missionen (Rennen, Flucht, Lieferung),
 * Startpunkte als gelbe Marker, Checkpoint-Marker, Timer, Belohnungen,
 * Fehlschlag mit Schnell-Neustart, Speichern über den SaveManager und
 * Wiederherstellung aus dem Spielstand. Nutzt nur die öffentlichen
 * Schnittstellen/Events von Welt, Fahrzeugen, Spieler, Polizei, HUD und Save.
 */
export class MissionSystem {
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly world: World;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly ui: MissionUiBridge;
  private readonly random: () => number;
  private readonly isInteractionBlocked: () => boolean;

  private readonly core = new MissionCore();
  private readonly markers: MissionMarkers;
  private readonly opponents: RaceOpponents;
  private readonly chaseTarget: ChaseTarget;
  private readonly starts: Record<MissionId, SnappedStart>;
  private readonly unsubscribers: Array<() => void> = [];

  private readonly snapshot: MissionSnapshot = {
    x: 0,
    z: 0,
    wantedLevel: 0,
    vehicleActive: false,
    vehicleHealthFrac: 1,
    vehicleDestroyed: false,
    playerDead: false,
  };
  private readonly signalBuffer: MissionSignal[] = [];

  private activeMessage = '';
  private lastEmittedSecond = -1;
  private promptNearId: MissionId | null = null;
  private retryMissionId: MissionId | null = null;
  private retryTimer = 0;
  private hideAccum = 0;
  private hideoutApplied = false;
  private riskTimer = 0;
  private elapsed = 0;
  private heistCarId: string | null = null;
  private heistAlarm = false;
  private heistEntered = false;

  private readonly hintEl: HTMLButtonElement | null = null;
  private uiTargetSet = false;
  private uiTargetX = Number.NaN;
  private uiTargetZ = Number.NaN;
  private markerTargetKey = '';
  private disposed = false;

  constructor(options: MissionSystemOptions) {
    this.bus = options.bus;
    this.input = options.input;
    this.world = options.world;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.ui = options.ui;
    this.random = options.random ?? Math.random;
    this.isInteractionBlocked = options.isInteractionBlocked ?? (() => false);

    if (options.root) {
      const hint = document.createElement('button');
      hint.type = 'button';
      hint.className = 'wg-mission-hint';
      hint.hidden = true;
      hint.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const id = this.promptNearId;
        if (!id || this.core.isActive || this.isInteractionBlocked()) return;
        this.startMission(id);
      });
      options.root.appendChild(hint);
      this.hintEl = hint;
    }

    this.starts = {
      race: this.snapStart('race'),
      escape: this.snapStart('escape'),
      delivery: this.snapStart('delivery'),
      shadow: this.snapStart('shadow'),
      heist: this.snapStart('heist'),
    };

    this.markers = new MissionMarkers(options.scene);
    const markerPositions: StartMarkerPosition[] = MISSION_ORDER.map((id) => ({
      id,
      x: this.starts[id].x,
      z: this.starts[id].z,
      y: this.starts[id].y,
    }));
    this.markers.setStarts(markerPositions);
    this.markers.setStartsVisible(true);

    const raceDef = MISSION_DEFS.race;
    const raceStart = this.starts.race;
    this.opponents = new RaceOpponents({
      scene: options.scene,
      graph: this.world.graph,
      startX: raceStart.x,
      startZ: raceStart.z,
      startYaw: raceStart.yaw,
      checkpoints: raceDef.checkpoints,
    });
    this.chaseTarget = new ChaseTarget({
      scene: options.scene,
      graph: this.world.graph,
      x: SHADOW_TARGET_START_X,
      z: SHADOW_TARGET_START_Z,
      yaw: SHADOW_TARGET_START_YAW,
      routeFromX: SHADOW_ROUTE_FROM_X,
      routeFromZ: SHADOW_ROUTE_FROM_Z,
      destX: SHADOW_DEST_X,
      destZ: SHADOW_DEST_Z,
      speed: SHADOW_TARGET_SPEED,
      specId: SHADOW_TARGET_SPEC_ID,
      color: SHADOW_TARGET_COLOR,
    });
    this.core.reset(this.save.state.missions.completed);
    this.registerEvents();
  }

  // ------------------------------------------------------------ Öffentliche API

  /** Stellt offene/erledigte und eine gespeicherte aktive Mission aus dem Spielstand wieder her. */
  syncFromSave(): void {
    if (this.disposed) return;
    if (this.core.isActive) {
      this.core.cancelActive();
      this.opponents.stop();
    }
    this.chaseTarget.stop();
    // heistCarId bewusst behalten: ein noch vorhandener Vipera RS wird beim Wiederherstellen
    // wiederverwendet und nicht durch ein zweites Auto am Startort doppelt.
    this.heistAlarm = false;
    this.heistEntered = false;
    const saved = this.save.state.missions;
    this.core.reset(saved.completed);
    this.clearTransient();
    this.markers.hideCheckpoint();
    this.markers.setStartsVisible(true);
    this.lastEmittedSecond = -1;
    this.uiTargetSet = false;

    // Laufende Mission nach „Weiter“ fortsetzen (Timer, Checkpoint, Paket, Tarnort).
    if (saved.active && isMissionId(saved.active)) {
      const id = saved.active;
      if (
        this.core.restoreActive(id, {
          checkpointIndex: saved.checkpointIndex,
          timeLeftSec: saved.timeLeftSec,
          packageCondition: saved.packageCondition,
        })
      ) {
        const def = MISSION_DEFS[id];
        this.activeMessage = def.briefing;
        this.lastEmittedSecond = Math.ceil(this.core.timeLeftSec);
        this.hideAccum = 0;
        this.hideoutApplied = this.core.reachedHideout;
        this.riskTimer = 0;
        this.markerTargetKey = '';
        this.uiTargetSet = false;
        if (def.kind === 'race') {
          this.opponents.reset();
          this.core.racePlace = 1;
        } else {
          this.opponents.stop();
        }
        if (def.kind === 'shadow') {
          const tx = saved.shadowTargetX;
          const tz = saved.shadowTargetZ;
          if (typeof tx === 'number' && Number.isFinite(tx) && typeof tz === 'number' && Number.isFinite(tz)) {
            const heading =
              typeof saved.shadowTargetHeading === 'number' && Number.isFinite(saved.shadowTargetHeading)
                ? saved.shadowTargetHeading
                : SHADOW_TARGET_START_YAW;
            this.chaseTarget.restore(tx, tz, heading, saved.shadowTargetArrived);
          } else {
            this.chaseTarget.reset();
          }
        } else {
          this.chaseTarget.stop();
        }
        if (def.kind === 'heist') {
          // War der Spieler beim Speichern im Vipera RS, ist dieser schon aus dem Fahrzeug-Save
          // gespawnt und aktiv – dann übernehmen statt ein zweites Auto am Start zu setzen.
          const active = this.vehicles.active;
          if (active && !active.physics.destroyed && active.physics.spec.id === HEIST_CAR_SPEC_ID) {
            this.heistCarId = active.id;
            active.rig.setBodyColor(HEIST_CAR_COLOR);
            this.heistEntered = true;
            // Fahndung wurde aus dem Save geladen; kein neuer Alarm nötig.
            this.heistAlarm = true;
          } else {
            this.prepareHeistCar();
          }
        } else {
          this.heistCarId = null;
        }
        this.markers.setStartsVisible(false);
        const status = this.core.checkpointIndex > 0 || this.core.reachedHideout ? 'checkpoint' : 'started';
        const target = this.core.getTargetCheckpoint();
        let message = def.briefing;
        if (id === 'delivery') {
          message = `Paket ${Math.round(this.core.packageCondition)} % · Ziel: ${target?.label ?? 'Ziel'}`;
        } else if (status === 'checkpoint' && target) {
          message =
            def.kind === 'escape'
              ? 'Tarnort erreicht – bleib versteckt, bis die Fahndung abklingt.'
              : `Checkpoint ${this.core.checkpointIndex}/${def.checkpoints.length} · weiter zu: ${target.label}`;
        }
        this.bus.emit('onMissionUpdate', {
          missionId: id,
          status,
          checkpointIndex: this.core.checkpointIndex,
          checkpointTotal: def.checkpoints.length,
          timeLeftSec: this.core.timeLeftSec,
          message,
        });
      }
    }
  }

  /** Startet eine Mission direkt (z. B. per Debug-Konsole). */
  startMission(id: MissionId): boolean {
    if (this.disposed || this.core.isActive) return false;
    if (this.player.controller.dead) return false;
    const def = MISSION_DEFS[id];
    const start = this.starts[id];

    // Wenn der Spieler zu Fuß kommt, steht am Startpunkt ein passendes Fahrzeug bereit.
    // Bei „Heisse Ware“ steigt der Spieler selbst in den bereitstehenden Vipera RS ein.
    if (def.kind !== 'heist') {
      const active = this.vehicles.active;
      if (active && !active.physics.destroyed) {
        // Angeschlagenes Auto für den Missionsstart wieder instand setzen (wichtig für Neustart).
        if (active.physics.health < active.physics.spec.maxHealth * 0.6) {
          active.physics.reset(active.physics.x, active.physics.z, active.physics.heading);
        }
      } else {
        const specId = def.kind === 'race' ? SPAWNED_VEHICLE_FOR_RACE : SPAWNED_VEHICLE_FOR_JOB;
        const entry = this.vehicles.spawnVehicle(specId, start.x, start.z, start.yaw);
        if (this.vehicles.enterVehicle(entry)) {
          this.player.setOnFoot(false);
        }
      }
    }

    if (!this.core.start(id)) return false;
    this.save.updateMissions({
      active: id,
      checkpointIndex: 0,
      timeLeftSec: this.core.timeLeftSec,
      packageCondition: this.core.packageCondition,
      shadowTargetX: null,
      shadowTargetZ: null,
      shadowTargetHeading: null,
      shadowTargetArrived: false,
    });
    this.retryMissionId = null;
    this.retryTimer = 0;
    this.promptNearId = null;
    this.hideMissionHint();
    this.activeMessage = def.briefing;
    this.lastEmittedSecond = Math.ceil(this.core.timeLeftSec);
    this.hideAccum = 0;
    this.hideoutApplied = false;
    this.riskTimer = 0;
    this.markerTargetKey = '';
    this.uiTargetSet = false;
    this.heistAlarm = false;
    this.heistEntered = false;

    if (def.kind === 'race') {
      this.opponents.reset();
      this.core.racePlace = 1;
    } else {
      this.opponents.stop();
    }
    if (def.kind === 'shadow') {
      this.chaseTarget.reset();
    } else {
      this.chaseTarget.stop();
    }
    if (def.kind === 'heist') {
      this.prepareHeistCar();
    } else {
      this.heistCarId = null;
    }
    if (def.kind === 'escape') {
      const wanted = this.police.wantedSystem;
      const currentHeat = wanted.heat;
      if (currentHeat < ESCAPE_START_HEAT) {
        wanted.addHeat(ESCAPE_START_HEAT - currentHeat, 'Schmutzige Fracht');
      }
      this.bus.emit('onNotification', {
        text: 'Übergabe geplatzt – die Polizei ist unterwegs!',
        tone: 'warning',
        durationMs: 2800,
      });
    }

    this.markers.setStartsVisible(false);
    this.bus.emit('onMissionUpdate', {
      missionId: id,
      status: 'started',
      checkpointIndex: 0,
      checkpointTotal: def.checkpoints.length,
      timeLeftSec: this.core.timeLeftSec,
      message: def.briefing,
    });
    this.bus.emit('onNotification', {
      text: `Mission gestartet: ${def.title}`,
      tone: 'info',
      durationMs: 2000,
    });
    return true;
  }

  /** Bricht die laufende Mission ab (zurück auf offen/geschafft). */
  cancelMission(): void {
    const id = this.core.cancelActive();
    if (!id) return;
    this.opponents.stop();
    this.chaseTarget.stop();
    this.heistCarId = null;
    this.heistAlarm = false;
    this.heistEntered = false;
    this.clearTransient();
    this.hideMissionHint();
    this.markers.hideCheckpoint();
    this.markers.setStartsVisible(true);
    this.uiTargetSet = false;
    this.bus.emit('onMissionUpdate', {
      missionId: id,
      status: 'cancelled',
      checkpointIndex: 0,
      checkpointTotal: MISSION_DEFS[id].checkpoints.length,
      timeLeftSec: null,
      message: 'Mission abgebrochen',
    });
  }

  getDebugState(): {
    activeId: MissionId | null;
    statuses: Record<MissionId, string>;
    timeLeftSec: number;
    checkpointIndex: number;
    racePlace: number;
    packageCondition: number;
    reachedHideout: boolean;
    opponentsFinished: number;
    retryMissionId: MissionId | null;
    shadowDist: number;
    heistCarId: string | null;
    heistEntered: boolean;
    starts: Record<MissionId, { x: number; z: number; label: string }>;
  } {
    const statuses = {
      race: this.core.getStatus('race'),
      escape: this.core.getStatus('escape'),
      delivery: this.core.getStatus('delivery'),
      shadow: this.core.getStatus('shadow'),
      heist: this.core.getStatus('heist'),
    };
    return {
      activeId: this.core.activeId,
      statuses,
      timeLeftSec: Math.round(this.core.timeLeftSec * 10) / 10,
      checkpointIndex: this.core.checkpointIndex,
      racePlace: this.core.racePlace,
      packageCondition: Math.round(this.core.packageCondition),
      reachedHideout: this.core.reachedHideout,
      opponentsFinished: this.opponents.finishedCount,
      retryMissionId: this.retryMissionId,
      shadowDist: Math.round(this.core.shadowDist * 10) / 10,
      heistCarId: this.heistCarId,
      heistEntered: this.heistEntered,
      starts: {
        race: { x: this.starts.race.x, z: this.starts.race.z, label: this.starts.race.label },
        escape: { x: this.starts.escape.x, z: this.starts.escape.z, label: this.starts.escape.label },
        delivery: { x: this.starts.delivery.x, z: this.starts.delivery.z, label: this.starts.delivery.label },
        shadow: { x: this.starts.shadow.x, z: this.starts.shadow.z, label: this.starts.shadow.label },
        heist: { x: this.starts.heist.x, z: this.starts.heist.z, label: this.starts.heist.label },
      },
    };
  }

  /**
   * Aktuelles Navigationsziel für Navi/Teleport (alle Missionen und freies Spiel):
   * - aktive Mission: laufendes Checkpoint-/Fahr-/Verfolgungsziel
   * - freies Spiel: nächster Missionsstart
   */
  getNavigationTarget(): NavTarget | null {
    const poseX = this.vehicles.active ? this.vehicles.active.physics.x : this.player.controller.position.x;
    const poseZ = this.vehicles.active ? this.vehicles.active.physics.z : this.player.controller.position.z;
    const activeId = this.core.activeId;
    if (!activeId) {
      let nearestId: MissionId = MISSION_ORDER[0]!;
      let nearestDist = Infinity;
      for (const id of MISSION_ORDER) {
        const start = this.starts[id];
        const dist = Math.hypot(poseX - start.x, poseZ - start.z);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestId = id;
        }
      }
      const start = this.starts[nearestId];
      return {
        id: `free-${nearestId}`,
        x: start.x,
        z: start.z,
        label: start.label,
        requiresVehicle: false,
        missionId: nearestId,
        kind: 'free',
        start: { x: start.x, z: start.z, label: start.label, requiresVehicle: false, heading: start.yaw },
      };
    }

    // Startpunkt der aktiven Mission: dorthin führt der Teleport (nie zum Ziel).
    const missionStart = this.starts[activeId];
    const startIsVehicle = true;
    const startSpec = activeId === 'race' ? SPAWNED_VEHICLE_FOR_RACE : activeId === 'heist' ? SPAWNED_VEHICLE_FOR_HEIST : SPAWNED_VEHICLE_FOR_JOB;
    const start: NonNullable<NavTarget['start']> = {
      x: missionStart.x,
      z: missionStart.z,
      label: missionStart.label,
      requiresVehicle: startIsVehicle,
      vehicleSpecId: startSpec,
      vehicleId: activeId === 'heist' ? this.heistCarId : null,
      heading: missionStart.yaw,
    };
    if (activeId === 'shadow') {
      return {
        id: 'mission-shadow',
        x: this.chaseTarget.x,
        z: this.chaseTarget.z,
        label: 'Zielwagen',
        requiresVehicle: true,
        vehicleSpecId: SPAWNED_VEHICLE_FOR_JOB,
        missionId: activeId,
        kind: 'mission',
        start,
      };
    }
    if (activeId === 'heist' && !this.heistEntered) {
      const entry = this.heistCarId
        ? this.vehicles.vehicles.find((candidate) => candidate.id === this.heistCarId)
        : undefined;
      return {
        id: 'mission-heist-car',
        x: entry?.physics.x ?? HEIST_CAR_X,
        z: entry?.physics.z ?? HEIST_CAR_Z,
        label: 'Vipera RS besteigen',
        requiresVehicle: false,
        missionId: activeId,
        kind: 'mission',
        start,
      };
    }
    const def = MISSION_DEFS[activeId];
    const target = this.core.getTargetCheckpoint() ?? def.checkpoints[def.checkpoints.length - 1]!;
    return {
      id: `mission-${activeId}`,
      x: target.x,
      z: target.z,
      label: target.label,
      requiresVehicle: true,
      vehicleSpecId: activeId === 'race' ? SPAWNED_VEHICLE_FOR_RACE : SPAWNED_VEHICLE_FOR_JOB,
      vehicleId: activeId === 'heist' ? this.heistCarId : null,
      missionId: activeId,
      kind: 'mission',
      start,
    };
  }

  // ------------------------------------------------------------ Fester Simulationsschritt

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    if (!Number.isFinite(dt) || dt <= 0) return;

    // Schnell-Neustart-Fenster läuft auch ohne aktive Mission ab.
    if (this.retryMissionId !== null && !this.core.isActive) {
      this.retryTimer -= dt;
      if (this.retryTimer <= 0) {
        this.retryMissionId = null;
        this.retryTimer = 0;
      }
    }

    const activeId = this.core.activeId;
    if (!activeId) return;

    const active = this.vehicles.active;
    const poseX = active ? active.physics.x : this.player.controller.position.x;
    const poseZ = active ? active.physics.z : this.player.controller.position.z;

    if (activeId === 'race') {
      this.opponents.fixedUpdate(dt, poseX, poseZ);
      this.core.racePlace = this.opponents.finishedCount + 1;
    }
    if (activeId === 'escape') this.updateEscapeCooling(dt, poseX, poseZ);
    if (activeId === 'delivery') this.updateDeliveryRisk(dt);
    if (activeId === 'shadow') {
      const playerActive = active !== null && !active.physics.destroyed;
      this.chaseTarget.fixedUpdate(
        dt,
        poseX,
        poseZ,
        playerActive ? active!.physics.speed : 0,
        playerActive,
      );
    }
    if (activeId === 'heist') this.updateHeistRisk(active);

    const snapshot = this.snapshot;
    snapshot.x = active ? active.physics.x : this.player.controller.position.x;
    snapshot.z = active ? active.physics.z : this.player.controller.position.z;
    snapshot.wantedLevel = this.police.wantedSystem.level;
    snapshot.vehicleActive = active !== null;
    snapshot.vehicleHealthFrac = active ? active.physics.health / active.physics.spec.maxHealth : 1;
    snapshot.vehicleDestroyed = active ? active.physics.destroyed : false;
    snapshot.playerDead = this.player.controller.dead;
    snapshot.targetX = this.chaseTarget.x;
    snapshot.targetZ = this.chaseTarget.z;
    snapshot.targetStopped = this.chaseTarget.stopped;
    snapshot.targetDestroyed = this.chaseTarget.destroyed;
    snapshot.heistCarEntered = activeId === 'heist' && this.heistEntered;
    snapshot.heistCarDestroyed = activeId === 'heist' && this.isHeistCarDestroyed();

    const out = this.signalBuffer;
    out.length = 0;
    this.core.tick(dt, snapshot, out);
    if (out.length > 0) this.processSignals();
  }

  private updateEscapeCooling(dt: number, poseX: number, poseZ: number): void {
    if (!this.core.reachedHideout) {
      this.hideAccum = 0;
      return;
    }
    const def = MISSION_DEFS.escape;
    const hideout = def.checkpoints[0]!;
    const dx = poseX - hideout.x;
    const dz = poseZ - hideout.z;
    if (dx * dx + dz * dz > (hideout.radius + 2) * (hideout.radius + 2)) {
      this.hideAccum = 0;
      return;
    }
    const wanted = this.police.wantedSystem;
    if (!this.hideoutApplied) {
      this.hideoutApplied = true;
      // Tarnort: die Polizei verliert die Spur, die Fahndung kühlt zügig ab.
      if (wanted.heat > ESCAPE_HIDEOUT_HEAT_CAP) {
        wanted.load({ heat: ESCAPE_HIDEOUT_HEAT_CAP, cooldownAt: 0 });
      }
      this.bus.emit('onNotification', {
        text: 'Tarnung aktiv – die Fahndung klingt ab.',
        tone: 'success',
        durationMs: 2400,
      });
    }
    if (wanted.level <= 0) return;
    if (wanted.cooldownAt > wanted.time) {
      wanted.load({ heat: wanted.heat, cooldownAt: 0 });
    }
    this.hideAccum += ESCAPE_HIDEOUT_COOL_RATE * dt;
    if (this.hideAccum >= HIDEOUT_COOL_CHUNK) {
      this.hideAccum -= HIDEOUT_COOL_CHUNK;
      const nextHeat = Math.max(0, wanted.heat - HIDEOUT_COOL_CHUNK);
      wanted.load({ heat: nextHeat, cooldownAt: 0 });
    }
  }

  /** Heisse Ware: Einsteigen in den Vipera RS löst Alarm (2 Sterne) aus. */
  private updateHeistRisk(active: NonNullable<typeof this.vehicles.active> | null): void {
    const inHeistCar = active !== null && active.id === this.heistCarId && !active.physics.destroyed;
    this.heistEntered = inHeistCar;
    if (!inHeistCar || this.heistAlarm) return;
    this.heistAlarm = true;
    const wanted = this.police.wantedSystem;
    if (wanted.heat < HEIST_START_HEAT) {
      wanted.addHeat(HEIST_START_HEAT - wanted.heat, 'Heisse Ware');
    }
    this.bus.emit('onNotification', {
      text: 'Alarm! Die Polizei sucht den Vipera RS – bring ihn zur Tiefgarage!',
      tone: 'warning',
      durationMs: 2800,
    });
  }

  /** Heisse Ware: Vipera RS am Startort bereitstellen (neu oder frisch zurückgesetzt). */
  private prepareHeistCar(): void {
    let entry = this.heistCarId
      ? this.vehicles.vehicles.find((candidate) => candidate.id === this.heistCarId)
      : undefined;
    if (!entry) {
      entry = this.vehicles.spawnVehicle(HEIST_CAR_SPEC_ID, HEIST_CAR_X, HEIST_CAR_Z, HEIST_CAR_YAW);
    }
    entry.physics.reset(HEIST_CAR_X, HEIST_CAR_Z, HEIST_CAR_YAW);
    entry.rig.setBodyColor(HEIST_CAR_COLOR);
    entry.rig.root.position.set(HEIST_CAR_X, 0, HEIST_CAR_Z);
    entry.rig.root.rotation.y = HEIST_CAR_YAW;
    entry.rig.root.visible = true;
    this.heistCarId = entry.id;
  }

  private isHeistCarDestroyed(): boolean {
    if (!this.heistCarId) return false;
    const entry = this.vehicles.vehicles.find((candidate) => candidate.id === this.heistCarId);
    return entry !== undefined && entry.physics.destroyed;
  }

  /** Heisse Ware fehlgeschlagen: neues Auto steht wieder am Startort. */
  private returnHeistCarToStart(): void {
    if (!this.heistCarId) return;
    const entry = this.vehicles.vehicles.find((candidate) => candidate.id === this.heistCarId);
    if (!entry) return;
    entry.physics.reset(HEIST_CAR_X, HEIST_CAR_Z, HEIST_CAR_YAW);
    entry.rig.setBodyColor(HEIST_CAR_COLOR);
    entry.rig.root.position.set(HEIST_CAR_X, 0, HEIST_CAR_Z);
    entry.rig.root.rotation.y = HEIST_CAR_YAW;
    entry.rig.root.visible = true;
  }

  private updateDeliveryRisk(dt: number): void {
    const active = this.vehicles.active;
    if (!active || active.physics.destroyed) {
      this.riskTimer = 0;
      return;
    }
    if (active.physics.speed > RISK_SPEED) {
      this.riskTimer += dt;
      if (this.riskTimer >= RISK_WINDOW_SEC) {
        this.riskTimer = 0;
        if (this.random() < RISK_CHANCE) {
          this.police.wantedSystem.addHeat(CRASH_HEAT, 'Riskante Fahrweise');
          this.bus.emit('onNotification', {
            text: 'Riskante Fahrweise! Zeugen rufen die Polizei.',
            tone: 'warning',
            durationMs: 2400,
          });
        }
      }
    } else if (this.riskTimer > 0) {
      this.riskTimer = Math.max(0, this.riskTimer - dt * 0.6);
    }
  }

  // ------------------------------------------------------------ Frame-Update (Darstellung/Eingabe)

  update(dt: number): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += safeDt;
    this.markers.update(this.elapsed);

    const activeVehicle = this.vehicles.active;
    const poseX = activeVehicle ? activeVehicle.physics.x : this.player.controller.position.x;
    const poseZ = activeVehicle ? activeVehicle.physics.z : this.player.controller.position.z;

    const activeId = this.core.activeId;
    if (activeId) {
      this.updateActiveMission(activeId, poseX, poseZ, safeDt);
      return;
    }

    // Freies Spiel: Startmarker sichtbar, Minimap zeigt den nächsten Startpunkt (gelb).
    this.markers.setStartsVisible(true);
    this.markers.hideCheckpoint();

    let nearId: MissionId | null = null;
    let nearDist = Infinity;
    let nearestId: MissionId = MISSION_ORDER[0]!;
    let nearestDist = Infinity;
    for (let i = 0; i < MISSION_ORDER.length; i += 1) {
      const id = MISSION_ORDER[i]!;
      const start = this.starts[id];
      const dx = poseX - start.x;
      const dz = poseZ - start.z;
      const dist = Math.hypot(dx, dz);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestId = id;
      }
      if (dist <= start.radius && dist < nearDist) {
        nearDist = dist;
        nearId = id;
      }
    }
    const nearestStart = this.starts[nearestId];
    this.setUiTarget(nearestStart.x, nearestStart.z, true);

    if (nearId !== null) {
      this.promptNearId = nearId;
      this.updateMissionHint(nearId);
    } else {
      this.promptNearId = null;
      this.hideMissionHint();
    }

    if (this.input.wasPressed('interact') && !this.isInteractionBlocked()) {
      if (this.retryMissionId !== null) {
        const retryId = this.retryMissionId;
        this.retryMissionId = null;
        this.retryFromStart(retryId);
      } else if (nearId !== null) {
        this.startMission(nearId);
      }
    }
  }

  private updateActiveMission(id: MissionId, poseX: number, poseZ: number, dt: number): void {
    const def = MISSION_DEFS[id];
    this.hideMissionHint();
    this.markers.setStartsVisible(false);

    const target = this.core.getTargetCheckpoint();
    if (target) {
      this.setUiTarget(target.x, target.z, true);
      const key = `${id}|${this.core.checkpointIndex}|${target.x}|${target.z}|${this.core.reachedHideout ? 1 : 0}`;
      if (key !== this.markerTargetKey) {
        this.markerTargetKey = key;
        const groundY = this.world.getGroundHeight(target.x, target.z);
        const finish = def.kind === 'escape' ? this.core.reachedHideout : target.finish === true;
        this.markers.showCheckpoint(target.x, target.z, groundY, finish);
      }
    } else {
      this.markers.hideCheckpoint();
    }

    // HUD-Timer einmal pro Sekunde aktualisieren (Status started/checkpoint bleibt sichtbar).
    const second = Math.ceil(this.core.timeLeftSec);
    if (second !== this.lastEmittedSecond) {
      this.lastEmittedSecond = second;
      this.save.updateMissions({
        active: id,
        checkpointIndex: this.core.checkpointIndex,
        timeLeftSec: this.core.timeLeftSec,
        packageCondition: this.core.packageCondition,
        ...this.shadowTargetSavePatch(id),
      });
      this.emitProgress(id, def.checkpoints.length);
    }

    // Renngegner bzw. Zielwagen visuell aktualisieren.
    if (id === 'race') {
      this.opponents.update(dt, poseX, poseZ);
    } else if (id === 'shadow') {
      this.chaseTarget.update(dt, poseX, poseZ);
    }
  }

  /** Zielwagen-Position für die Schattenfahrt im Spielstand mitschreiben. */
  private shadowTargetSavePatch(id: MissionId): Partial<MissionsSave> {
    if (id !== 'shadow') return {};
    return {
      shadowTargetX: this.chaseTarget.x,
      shadowTargetZ: this.chaseTarget.z,
      shadowTargetHeading: this.chaseTarget.heading,
      shadowTargetArrived: this.chaseTarget.stopped,
    };
  }

  private emitProgress(id: MissionId, checkpointTotal: number): void {
    const def = MISSION_DEFS[id];
    let message = this.activeMessage || def.briefing;
    if (id === 'delivery') {
      const target = this.core.getTargetCheckpoint();
      message = `Paket ${Math.round(this.core.packageCondition)} % · Ziel: ${target?.label ?? 'Ziel'}`;
    } else if (id === 'shadow') {
      const target = this.core.getTargetCheckpoint();
      const dist = Math.round(this.core.shadowDist);
      message = this.core.shadowFarSec > 0
        ? `Zu weit weg! Abstand ${dist} m – bleib dran!`
        : `Zielwagen ${dist} m entfernt · Ziel: ${target?.label ?? 'Ziel'}`;
    } else if (id === 'heist') {
      const target = this.core.getTargetCheckpoint();
      message = this.heistEntered
        ? `Vipera RS zur ${target?.label ?? 'Garage'} bringen · Fahndung abschütteln!`
        : `Vipera RS besteigen (F) · Ziel danach: ${target?.label ?? 'Garage'}`;
    }
    const status = this.core.checkpointIndex > 0 || this.core.reachedHideout ? 'checkpoint' : 'started';
    this.bus.emit('onMissionUpdate', {
      missionId: id,
      status,
      checkpointIndex: this.core.checkpointIndex,
      checkpointTotal,
      timeLeftSec: this.core.timeLeftSec,
      message,
    });
  }

  // ------------------------------------------------------------ Signale verarbeiten

  private processSignals(): void {
    const signals = this.signalBuffer;
    for (let i = 0; i < signals.length; i += 1) {
      const sig = signals[i]!;
      if (sig.type === 'checkpoint') {
        this.activeMessage = sig.message;
        this.lastEmittedSecond = Math.ceil(sig.timeLeftSec);
        this.markerTargetKey = '';
        this.save.updateMissions({
          active: sig.missionId,
          checkpointIndex: sig.checkpointIndex,
          timeLeftSec: sig.timeLeftSec,
          packageCondition: this.core.packageCondition,
          ...this.shadowTargetSavePatch(sig.missionId),
        });
        this.bus.emit('onMissionUpdate', {
          missionId: sig.missionId,
          status: 'checkpoint',
          checkpointIndex: sig.checkpointIndex,
          checkpointTotal: sig.checkpointTotal,
          timeLeftSec: sig.timeLeftSec,
          message: sig.message,
        });
        this.bus.emit('onNotification', {
          text: sig.message,
          tone: 'info',
          durationMs: 2000,
        });
      } else if (sig.type === 'completed') {
        this.handleCompleted(sig.missionId, sig.reward, sig.message);
      } else {
        this.handleFailed(sig.missionId, sig.message);
      }
    }
    signals.length = 0;
  }

  private handleCompleted(id: MissionId, reward: number, message: string): void {
    const total = MISSION_DEFS[id].checkpoints.length;
    if (reward > 0) {
      this.player.controller.addCash(reward);
      this.bus.emit('onCashTransaction', {
        label: `Mission: ${MISSION_DEFS[id].title}`,
        amount: reward,
        kind: 'reward',
      });
    }
    this.cleanupActive(id);
    // Garage = sicher: Fahndung der Heissen Ware endet mit Abschluss sofort.
    if (id === 'heist') {
      this.police.wantedSystem.reset('Heisse Ware – Garage erreicht');
      this.heistAlarm = false;
      this.heistEntered = false;
    }
    this.retryMissionId = null;
    this.bus.emit('onMissionUpdate', {
      missionId: id,
      status: 'completed',
      checkpointIndex: total,
      checkpointTotal: total,
      timeLeftSec: null,
      message,
    });
    this.save.save('mission');
  }

  private handleFailed(id: MissionId, message: string): void {
    const total = MISSION_DEFS[id].checkpoints.length;
    if (id === 'heist') {
      this.returnHeistCarToStart();
      this.heistAlarm = false;
      this.heistEntered = false;
    }
    // Bei Heisse Ware bleibt der Vipera RS bekannt, damit ein Neustart denselben Wagen
    // zurücksetzt statt einen zweiten am Startort zu spawnen.
    this.cleanupActive(id, id === 'heist');
    this.retryMissionId = id;
    this.retryTimer = RETRY_WINDOW_SEC;
    this.bus.emit('onMissionUpdate', {
      missionId: id,
      status: 'failed',
      checkpointIndex: this.core.checkpointIndex,
      checkpointTotal: total,
      timeLeftSec: null,
      message,
    });
    this.bus.emit('onNotification', {
      text: 'E drücken: Neustart direkt am Startpunkt.',
      tone: 'info',
      durationMs: 3600,
    });
  }

  private cleanupActive(_id: MissionId, keepHeistCar = false): void {
    this.opponents.stop();
    this.chaseTarget.stop();
    if (!keepHeistCar) this.heistCarId = null;
    this.markers.hideCheckpoint();
    this.markers.setStartsVisible(true);
    this.activeMessage = '';
    this.lastEmittedSecond = -1;
    this.markerTargetKey = '';
    this.hideAccum = 0;
    this.hideoutApplied = false;
    this.riskTimer = 0;
    this.uiTargetSet = false;
    this.promptNearId = null;
    this.hideMissionHint();
  }

  private clearTransient(): void {
    this.promptNearId = null;
    this.hideMissionHint();
    this.retryMissionId = null;
    this.retryTimer = 0;
    this.activeMessage = '';
    this.lastEmittedSecond = -1;
    this.hideAccum = 0;
    this.hideoutApplied = false;
    this.riskTimer = 0;
    this.markerTargetKey = '';
    this.heistCarId = null;
    this.heistAlarm = false;
    this.heistEntered = false;
  }

  // ------------------------------------------------------------ Neustart am Startpunkt

  private retryFromStart(id: MissionId): void {
    this.teleportPlayerToStart(id);
    this.startMission(id);
  }

  private teleportPlayerToStart(id: MissionId): void {
    const start = this.starts[id];
    if (this.player.controller.dead) {
      this.player.controller.respawn('mission');
    }
    if (this.vehicles.active) {
      const exited = this.vehicles.exitVehicle();
      if (!exited && this.vehicles.active) {
        // Kein freier Platz zum Aussteigen (z. B. Auto in einer Ecke festgefahren):
        // Fahrzeug trotzdem abkoppeln, sonst bleibt das alte Auto aktiv und die Mission
        // misst weiter dessen Position statt der des Spielers am Startpunkt.
        this.vehicles.active = null;
      }
    }
    this.player.setOnFoot(true);
    this.player.controller.teleport(start.x, start.y, start.z, start.yaw);
    this.player.camera.setYaw(start.yaw);
  }

  // ------------------------------------------------------------ Events

  private registerEvents(): void {
    this.unsubscribers.push(
      this.bus.on('onWantedOutcome', ({ outcome }) => {
        if (!this.core.isActive) return;
        this.failFromEvent(outcome === 'busted' ? 'busted' : 'wasted');
      }),
      this.bus.on('onPlayerRespawn', () => {
        if (!this.core.isActive) return;
        this.failFromEvent('wasted');
      }),
      this.bus.on('onVehicleExplode', ({ vehicleId }) => {
        if (!this.core.isActive) return;
        if (this.core.activeId === 'heist') {
          // Nur der Vipera RS zählt; ein anderes Auto auf der Anfahrt darf die Mission nicht beenden.
          if (vehicleId !== this.heistCarId) return;
          this.failFromEvent('vehicle_destroyed');
          return;
        }
        const active = this.vehicles.active;
        if (!active || active.id !== vehicleId) return;
        this.failFromEvent('vehicle_destroyed');
      }),
      this.bus.on('onVehicleDamage', ({ vehicleId, amount }) => {
        if (this.core.activeId !== 'delivery') return;
        const active = this.vehicles.active;
        if (!active || active.id !== vehicleId) return;
        this.core.applyCrash(amount);
        // Paketzustand sofort in den Spielstand übernehmen (nicht erst beim nächsten Timer-Tick).
        this.save.updateMissions({
          active: this.core.activeId,
          checkpointIndex: this.core.checkpointIndex,
          timeLeftSec: this.core.timeLeftSec,
          packageCondition: this.core.packageCondition,
        });
        if (amount >= 10 && this.random() < 0.2) {
          this.police.wantedSystem.addHeat(CRASH_HEAT, 'Unfall mit Paket');
          this.bus.emit('onNotification', {
            text: 'Unfall! Paketzustand gesunken.',
            tone: 'warning',
            durationMs: 2200,
          });
        }
      }),
    );
  }

  private failFromEvent(reason: 'busted' | 'wasted' | 'vehicle_destroyed'): void {
    const out = this.signalBuffer;
    out.length = 0;
    this.core.failActive(reason, out);
    if (out.length > 0) this.processSignals();
  }

  // ------------------------------------------------------------ Hilfen

  private updateMissionHint(id: MissionId): void {
    const el = this.hintEl;
    if (!el) return;
    const def = MISSION_DEFS[id];
    const text = `E: „${def.title}“ starten – ${def.tagline}`;
    if (el.textContent !== text) el.textContent = text;
    if (el.hidden) el.hidden = false;
  }

  private hideMissionHint(): void {
    const el = this.hintEl;
    if (el && !el.hidden) el.hidden = true;
  }

  private setUiTarget(x: number, z: number, active: boolean): void {
    if (!active) {
      if (this.uiTargetSet) {
        this.uiTargetSet = false;
        this.ui.clearMissionTarget();
      }
      return;
    }
    if (this.uiTargetSet && x === this.uiTargetX && z === this.uiTargetZ) return;
    this.uiTargetSet = true;
    this.uiTargetX = x;
    this.uiTargetZ = z;
    this.ui.setMissionTarget(x, z, true);
  }

  private snapStart(id: MissionId): SnappedStart {
    const def = MISSION_DEFS[id];
    const anchor = def.start;
    let bestX = anchor.x;
    let bestZ = anchor.z;
    let found = false;
    for (let radius = 0; radius <= 18 && !found; radius += 2) {
      const steps = radius === 0 ? 1 : 12;
      for (let s = 0; s < steps; s += 1) {
        const angle = (s / steps) * Math.PI * 2;
        const x = anchor.x + Math.cos(angle) * radius;
        const z = anchor.z + Math.sin(angle) * radius;
        const groundY = this.world.getGroundHeight(x, z);
        if (groundY < -0.2) continue;
        if (this.world.colliders.queryCircle(x, z, 1.6).length > 0) continue;
        bestX = x;
        bestZ = z;
        found = true;
        break;
      }
    }
    return {
      x: bestX,
      z: bestZ,
      y: this.world.getGroundHeight(bestX, bestZ),
      yaw: anchor.yaw,
      label: anchor.label,
      radius: anchor.radius,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    if (this.uiTargetSet) this.ui.clearMissionTarget();
    this.uiTargetSet = false;
    this.opponents.dispose();
    this.chaseTarget.dispose();
    this.markers.dispose();
    this.hintEl?.remove();
    this.signalBuffer.length = 0;
  }
}
