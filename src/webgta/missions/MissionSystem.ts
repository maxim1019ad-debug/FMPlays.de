import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { PlayerModule } from '../player/PlayerModule';
import type { PoliceSystem } from '../police/PoliceSystem';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { World } from '../world';
import { MissionCore, type MissionSignal, type MissionSnapshot } from './MissionCore';
import { MissionMarkers, type StartMarkerPosition } from './MissionMarkers';
import { RaceOpponents } from './RaceOpponents';
import {
  ESCAPE_HIDEOUT_COOL_RATE,
  ESCAPE_HIDEOUT_HEAT_CAP,
  ESCAPE_START_HEAT,
  MISSION_DEFS,
  MISSION_ORDER,
  isMissionId,
  type MissionId,
} from './types';

const SPAWNED_VEHICLE_FOR_RACE = 'viperaRS';
const SPAWNED_VEHICLE_FOR_JOB = 'kestrel240';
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
  /** Optionaler Zufallsgenerator (Tests/Debug). */
  random?: () => number;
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

  private readonly core = new MissionCore();
  private readonly markers: MissionMarkers;
  private readonly opponents: RaceOpponents;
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

    this.starts = {
      race: this.snapStart('race'),
      escape: this.snapStart('escape'),
      delivery: this.snapStart('delivery'),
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
        this.player.touch.reset();
        this.player.setOnFoot(false);
      }
    }

    if (!this.core.start(id)) return false;
    this.save.updateMissions({
      active: id,
      checkpointIndex: 0,
      timeLeftSec: this.core.timeLeftSec,
      packageCondition: this.core.packageCondition,
    });
    this.retryMissionId = null;
    this.retryTimer = 0;
    this.promptNearId = null;
    this.activeMessage = def.briefing;
    this.lastEmittedSecond = Math.ceil(this.core.timeLeftSec);
    this.hideAccum = 0;
    this.hideoutApplied = false;
    this.riskTimer = 0;
    this.markerTargetKey = '';
    this.uiTargetSet = false;

    if (def.kind === 'race') {
      this.opponents.reset();
      this.core.racePlace = 1;
    } else {
      this.opponents.stop();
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
    this.clearTransient();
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
    starts: Record<MissionId, { x: number; z: number; label: string }>;
  } {
    const statuses = { race: this.core.getStatus('race'), escape: this.core.getStatus('escape'), delivery: this.core.getStatus('delivery') };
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
      starts: {
        race: { x: this.starts.race.x, z: this.starts.race.z, label: this.starts.race.label },
        escape: { x: this.starts.escape.x, z: this.starts.escape.z, label: this.starts.escape.label },
        delivery: { x: this.starts.delivery.x, z: this.starts.delivery.z, label: this.starts.delivery.label },
      },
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

    const snapshot = this.snapshot;
    snapshot.x = active ? active.physics.x : this.player.controller.position.x;
    snapshot.z = active ? active.physics.z : this.player.controller.position.z;
    snapshot.wantedLevel = this.police.wantedSystem.level;
    snapshot.vehicleActive = active !== null;
    snapshot.vehicleHealthFrac = active ? active.physics.health / active.physics.spec.maxHealth : 1;
    snapshot.vehicleDestroyed = active ? active.physics.destroyed : false;
    snapshot.playerDead = this.player.controller.dead;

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
      if (this.promptNearId !== nearId) {
        this.promptNearId = nearId;
        const def = MISSION_DEFS[nearId];
        this.bus.emit('onNotification', {
          text: `E drücken: „${def.title}“ starten – ${def.tagline}`,
          tone: 'info',
          durationMs: 2800,
        });
      }
    } else {
      this.promptNearId = null;
    }

    if (this.input.wasPressed('interact')) {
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
      });
      this.emitProgress(id, def.checkpoints.length);
    }

    // Renngegner visuell aktualisieren.
    if (id === 'race') {
      this.opponents.update(dt, poseX, poseZ);
    }
  }

  private emitProgress(id: MissionId, checkpointTotal: number): void {
    const def = MISSION_DEFS[id];
    let message = this.activeMessage || def.briefing;
    if (id === 'delivery') {
      const target = this.core.getTargetCheckpoint();
      message = `Paket ${Math.round(this.core.packageCondition)} % · Ziel: ${target?.label ?? 'Ziel'}`;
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
    if (reward > 0) this.player.controller.addCash(reward);
    this.cleanupActive(id);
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
    this.cleanupActive(id);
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

  private cleanupActive(_id: MissionId): void {
    this.opponents.stop();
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
  }

  private clearTransient(): void {
    this.promptNearId = null;
    this.retryMissionId = null;
    this.retryTimer = 0;
    this.activeMessage = '';
    this.lastEmittedSecond = -1;
    this.hideAccum = 0;
    this.hideoutApplied = false;
    this.riskTimer = 0;
    this.markerTargetKey = '';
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
      this.vehicles.exitVehicle();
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
        const active = this.vehicles.active;
        if (!this.core.isActive || !active || active.id !== vehicleId) return;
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
    this.markers.dispose();
    this.signalBuffer.length = 0;
  }
}
