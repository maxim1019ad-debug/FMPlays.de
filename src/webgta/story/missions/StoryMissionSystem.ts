import * as THREE from 'three';
import type { EventBus } from '../../core/EventBus';
import type { WebGtaEvents } from '../../core/events';
import type { AirWaterSystem } from '../../airwater';
import { ChaseTarget } from '../../missions/ChaseTarget';
import { MissionMarkers } from '../../missions/MissionMarkers';
import type { PoliceSystem } from '../../police/PoliceSystem';
import type { PlayerModule } from '../../player/PlayerModule';
import type { SaveManager } from '../../save/SaveManager';
import type { VehicleManager } from '../../vehicle/VehicleManager';
import type { World } from '../../world';
import type { NavTarget } from '../../nav/navTypes';
import { StoryMissionCore } from './storyMissionCore';
import { STORY_MISSION_DEFS, getStoryStepPoint } from './storyMissionsData';
import type {
  StoryMissionDef,
  StoryMissionId,
  StoryMissionSignal,
  StoryMissionSnapshot,
  StoryStepDef,
} from './storyMissionTypes';
import './storyMissionSystem.css';

export interface StoryMissionSystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  airwater?: AirWaterSystem | null;
  police: PoliceSystem;
  save: SaveManager;
  getGroundHeight(x: number, z: number): number;
  /** Optional: aktuelle Story-Missions-ID (für Start-Marker). */
  getActiveStoryMissionId?: () => StoryMissionId | null;
  /** Optionaler Container für Hinweiszeile und Entscheidungsdialog. */
  root?: HTMLElement;
}

interface LiveEnemy {
  id: string;
  group: THREE.Group;
  unregister: () => void;
}

/**
 * Clientseitige Laufzeit der Story-Missionen (Kapitel 4–6):
 * - startet/abbricht Missionen über StoryMissionCore (reine Zustandsmaschine),
 * - setzt Fahrzeuge, Zielwagen (ChaseTarget), Gegnerwellen und Marker in die Welt,
 * - sendet `onStoryMissionUpdate` für StoryDirector, Handy und HUD,
 * - speichert selbst nichts (der StoryDirector speichert an Beat-Grenzen).
 */
export class StoryMissionSystem {
  private readonly opts: StoryMissionSystemOptions;
  private readonly core = new StoryMissionCore();
  private readonly markers: MissionMarkers;
  private readonly signalBuffer: StoryMissionSignal[] = [];
  private readonly enemies = new Map<string, LiveEnemy>();
  private readonly enemyBodyGeo: THREE.BoxGeometry;
  private readonly enemyHeadGeo: THREE.BoxGeometry;
  private readonly enemyBodyMat: THREE.MeshStandardMaterial;
  private readonly enemyHeadMat: THREE.MeshStandardMaterial;

  private chaseTarget: ChaseTarget | null = null;
  private chaseKey = '';
  private waveKey = '';
  private stepKey = '';
  private elapsed = 0;
  private lastHintKey = '';
  private markerKey = '';
  private disposed = false;

  private barEl: HTMLDivElement | null = null;
  private barLabelEl: HTMLSpanElement | null = null;
  private barHintEl: HTMLSpanElement | null = null;
  private barTimerEl: HTMLSpanElement | null = null;
  private decisionEl: HTMLDivElement | null = null;

  constructor(options: StoryMissionSystemOptions) {
    this.opts = options;
    this.markers = new MissionMarkers(options.scene);
    this.markers.setStartsVisible(false);
    this.enemyBodyGeo = new THREE.BoxGeometry(0.72, 1.15, 0.46);
    this.enemyHeadGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
    this.enemyBodyMat = new THREE.MeshStandardMaterial({ color: 0x2a1d24, roughness: 0.75, metalness: 0.15 });
    this.enemyHeadMat = new THREE.MeshStandardMaterial({ color: 0xc23a4a, roughness: 0.6, metalness: 0.1 });
    if (options.root) this.createDom(options.root);
    this.core.reset(options.save.state.story.completedStoryMissions);
  }

  // ------------------------------------------------------------ DOM (Hinweiszeile + Entscheidung)

  private createDom(root: HTMLElement): void {
    const bar = document.createElement('div');
    bar.className = 'wg-sm-bar';
    bar.hidden = true;
    const text = document.createElement('div');
    text.className = 'wg-sm-bar__text';
    const label = document.createElement('span');
    label.className = 'wg-sm-bar__label';
    const hint = document.createElement('span');
    hint.className = 'wg-sm-bar__hint';
    const timer = document.createElement('span');
    timer.className = 'wg-sm-bar__timer';
    text.append(label, hint, timer);
    const abort = document.createElement('button');
    abort.type = 'button';
    abort.className = 'wg-sm-bar__abort';
    abort.textContent = 'Abbrechen';
    abort.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cancelMission();
    });
    bar.append(text, abort);
    root.appendChild(bar);
    this.barEl = bar;
    this.barLabelEl = label;
    this.barHintEl = hint;
    this.barTimerEl = timer;

    const decision = document.createElement('div');
    decision.className = 'wg-sm-decision';
    decision.hidden = true;
    root.appendChild(decision);
    this.decisionEl = decision;
  }

  private showDecisionDom(prompt: string, options: readonly { id: string; label: string; hint: string }[]): void {
    const el = this.decisionEl;
    if (!el) return;
    el.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'wg-sm-decision__box';
    const head = document.createElement('p');
    head.className = 'wg-sm-decision__kicker';
    head.textContent = 'Entscheidung';
    const text = document.createElement('p');
    text.className = 'wg-sm-decision__prompt';
    text.textContent = prompt;
    box.append(head, text);
    for (const option of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-sm-decision__option';
      btn.dataset.option = option.id;
      const title = document.createElement('strong');
      title.textContent = option.label;
      const sub = document.createElement('span');
      sub.textContent = option.hint;
      btn.append(title, sub);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.choose(option.id);
      });
      box.appendChild(btn);
    }
    el.appendChild(box);
    el.hidden = false;
    if (this.barEl) this.barEl.hidden = true;
  }

  private hideDecisionDom(): void {
    if (!this.decisionEl) return;
    this.decisionEl.hidden = true;
    this.decisionEl.innerHTML = '';
  }

  // ------------------------------------------------------------ Öffentliche API

  syncFromSave(): void {
    if (this.disposed) return;
    this.cleanupActors();
    this.hideDecisionDom();
    if (this.barEl) this.barEl.hidden = true;
    this.core.reset(this.opts.save.state.story.completedStoryMissions);
    this.waveKey = '';
    this.stepKey = '';
    this.lastHintKey = '';
    this.markerKey = '';
  }

  isActive(): boolean {
    return this.core.isActive;
  }

  getActiveId(): StoryMissionId | null {
    return this.core.activeId;
  }

  getDecisions(): Record<string, string> {
    return this.core.getDecisions();
  }

  startMission(id: StoryMissionId): boolean {
    if (this.disposed || this.core.isActive) return false;
    if (this.opts.player.controller.dead) return false;
    const def = STORY_MISSION_DEFS[id];
    this.cleanupActors();
    this.waveKey = '';
    this.stepKey = '';
    this.lastHintKey = '';
    this.markerKey = '';
    this.hideDecisionDom();

    // Fahrzeug am Start bereitstellen (wie im bestehenden Missionssystem).
    if (def.spawnVehicleSpecId) {
      const start = def.start;
      const active = this.opts.vehicles.active;
      if (active && !active.physics.destroyed) {
        if (active.physics.health < active.physics.spec.maxHealth * 0.6) {
          active.physics.reset(active.physics.x, active.physics.z, active.physics.heading);
        }
      } else {
        const entry = this.opts.vehicles.spawnVehicle(def.spawnVehicleSpecId, start.x, start.z, start.yaw);
        if (this.opts.vehicles.enterVehicle(entry)) this.opts.player.setOnFoot(false);
      }
    }

    const out = this.signalBuffer;
    out.length = 0;
    if (!this.core.start(id, out)) return false;
    this.processSignals(out);
    return true;
  }

  cancelMission(): void {
    const id = this.core.cancelActive();
    if (!id) return;
    this.cleanupActors();
    this.hideDecisionDom();
    if (this.barEl) this.barEl.hidden = true;
    const def = STORY_MISSION_DEFS[id];
    this.opts.bus.emit('onStoryMissionUpdate', {
      missionId: id,
      status: 'cancelled',
      stepIndex: 0,
      stepTotal: def.steps.length,
      timeLeftSec: null,
      message: 'Mission abgebrochen',
    });
    this.opts.bus.emit('onNotification', {
      text: `Mission abgebrochen: ${def.title}`,
      tone: 'info',
      durationMs: 2200,
    });
  }

  /** Entscheidung wählen (nur bei einem decision-Schritt). */
  choose(optionId: string): boolean {
    const out = this.signalBuffer;
    out.length = 0;
    if (!this.core.choose(optionId, out)) return false;
    this.hideDecisionDom();
    this.processSignals(out);
    return true;
  }

  /** Aktuelles Navigationsziel (Start der Mission oder laufender Schritt). */
  getTarget(missionId: StoryMissionId): NavTarget | null {
    const def = STORY_MISSION_DEFS[missionId];
    if (!def) return null;
    const start: NavTarget['start'] = {
      x: def.start.x,
      z: def.start.z,
      label: def.start.label,
      requiresVehicle: def.spawnVehicleSpecId !== null,
      vehicleSpecId: def.spawnVehicleSpecId,
      heading: def.start.yaw,
    };
    if (this.core.activeId !== missionId) {
      return {
        id: `story-mission-${missionId}-start`,
        x: def.start.x,
        z: def.start.z,
        label: def.start.label,
        requiresVehicle: false,
        vehicleSpecId: def.spawnVehicleSpecId,
        missionId,
        kind: 'story',
        start,
      };
    }
    const step = this.core.getCurrentStep();
    if (!step) return null;
    if (step.kind === 'decision') {
      return {
        id: `story-mission-${missionId}-decision`,
        x: def.start.x,
        z: def.start.z,
        label: 'Entscheidung',
        requiresVehicle: false,
        missionId,
        kind: 'story',
        start,
      };
    }
    if (step.kind === 'chase' && this.chaseTarget) {
      return {
        id: `story-mission-${missionId}-chase`,
        x: this.chaseTarget.x,
        z: this.chaseTarget.z,
        label: step.label,
        requiresVehicle: step.mode === 'car',
        vehicleSpecId: def.spawnVehicleSpecId,
        missionId,
        kind: 'story',
        start,
      };
    }
    const point = this.stepTargetPoint(step);
    if (!point) return null;
    return {
      id: `story-mission-${missionId}-step-${this.core.stepIndex}`,
      x: point.x,
      z: point.z,
      label: point.label,
      requiresVehicle: false,
      vehicleSpecId: def.spawnVehicleSpecId,
      missionId,
      kind: 'story',
      start,
    };
  }

  private stepTargetPoint(step: StoryStepDef): { x: number; z: number; label: string } | null {
    if (step.kind === 'chase' && this.chaseTarget) {
      return { x: this.chaseTarget.x, z: this.chaseTarget.z, label: step.label };
    }
    if (step.kind === 'race' && step.checkpoints && step.checkpoints.length > 0) {
      const cp = step.checkpoints[this.core.checkpointIndex] ?? step.checkpoints[step.checkpoints.length - 1]!;
      return { x: cp.x, z: cp.z, label: cp.label };
    }
    return getStoryStepPoint(step);
  }

  // ------------------------------------------------------------ Simulation

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    if (!this.core.isActive || !Number.isFinite(dt) || dt <= 0) return;

    const aw = this.opts.airwater?.active ?? null;
    const car = this.opts.vehicles.active;
    let x = this.opts.player.controller.position.x;
    let z = this.opts.player.controller.position.z;
    let mode: StoryMissionSnapshot['mode'] = 'foot';
    let speed = 0;
    let vehicleDestroyed = false;
    if (aw) {
      x = aw.physics.x;
      z = aw.physics.z;
      mode = aw.type === 'boat' ? 'boat' : 'air';
      const awPhysics = aw.physics as { speed?: number; vx?: number; vz?: number };
      speed = typeof awPhysics.speed === 'number' ? Math.abs(awPhysics.speed) : Math.hypot(awPhysics.vx ?? 0, awPhysics.vz ?? 0);
      vehicleDestroyed = aw.physics.destroyed;
    } else if (car) {
      x = car.physics.x;
      z = car.physics.z;
      mode = 'car';
      speed = Math.abs(car.physics.speed);
      vehicleDestroyed = car.physics.destroyed;
    }

    const step = this.core.getCurrentStep();
    if (step && step.kind === 'chase' && this.chaseTarget) {
      this.chaseTarget.fixedUpdate(dt, x, z, speed, mode !== 'foot');
    }

    const snapshot: StoryMissionSnapshot = {
      x,
      z,
      mode,
      wantedLevel: this.opts.police.wantedSystem.level,
      playerDead: this.opts.player.controller.dead,
      vehicleDestroyed,
      targetX: this.chaseTarget?.x,
      targetZ: this.chaseTarget?.z,
      targetStopped: this.chaseTarget?.stopped ?? false,
      targetDestroyed: this.chaseTarget?.destroyed ?? false,
    };
    const out = this.signalBuffer;
    out.length = 0;
    this.core.tick(dt, snapshot, out);
    if (out.length > 0) this.processSignals(out);
  }

  /** Jeden Frame (Darstellung, Marker, Gegner, Hinweiszeile). */
  update(dt: number): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += safeDt;
    this.markers.update(this.elapsed);

    if (this.core.isActive) {
      this.syncStepActors();
      const runtime = this.core.getRuntime();
      if (runtime && runtime.stepKind === 'shoot') this.syncEnemies();
      else this.clearEnemies();
      if (this.chaseTarget) {
        const pose = this.opts.player.controller.position;
        this.chaseTarget.update(safeDt, pose.x, pose.z);
      }
      this.updateMarker(true);
      this.updateBar();
      return;
    }

    this.clearEnemies();
    if (this.chaseTarget) {
      this.chaseTarget.stop();
      this.chaseKey = '';
    }
    if (this.barEl) this.barEl.hidden = true;
    this.updateMarker(false);
  }

  private isStepKeyNew(): string {
    const id = this.core.activeId;
    return id ? `${id}|${this.core.stepIndex}` : '';
  }

  private syncStepActors(): void {
    const id = this.core.activeId;
    const def = id ? STORY_MISSION_DEFS[id] : null;
    const step = this.core.getCurrentStep();
    if (!def || !step) return;
    const key = this.isStepKeyNew();
    if (key !== this.stepKey) {
      this.stepKey = key;
      // Zielwagen für Verfolgungen aufsetzen bzw. entfernen.
      if (step.kind === 'chase' && step.chase) {
        const chaseKey = `${key}|chase`;
        if (chaseKey !== this.chaseKey) {
          this.disposeChase();
          this.chaseTarget = new ChaseTarget({
            scene: this.opts.scene,
            graph: this.opts.world.graph,
            x: step.chase.x,
            z: step.chase.z,
            yaw: step.chase.yaw,
            routeFromX: step.chase.routeFromX,
            routeFromZ: step.chase.routeFromZ,
            destX: step.chase.destX,
            destZ: step.chase.destZ,
            speed: step.chase.speed,
            specId: step.chase.specId,
            color: step.chase.color,
          });
          this.chaseTarget.reset();
          this.chaseKey = chaseKey;
        }
      } else if (this.chaseTarget) {
        this.disposeChase();
        this.chaseKey = '';
      }
      // Fahndungshitze für Flucht-Schritte.
      if (typeof step.heat === 'number' && step.heat > 0) {
        const wanted = this.opts.police.wantedSystem;
        if (wanted.heat < step.heat) wanted.addHeat(step.heat - wanted.heat, def.title);
      }
      this.markerKey = '';
      this.waveKey = '';
    }
  }

  private disposeChase(): void {
    if (!this.chaseTarget) return;
    this.chaseTarget.stop();
    this.chaseTarget.dispose();
    this.chaseTarget = null;
    this.chaseKey = '';
  }

  private cleanupActors(): void {
    this.clearEnemies();
    this.disposeChase();
    this.chaseTarget = null;
    this.chaseKey = '';
    this.markers.hideCheckpoint();
    this.markerKey = '';
  }

  private updateMarker(running: boolean): void {
    let target: { x: number; z: number; label: string; finish: boolean } | null = null;
    if (running) {
      const step = this.core.getCurrentStep();
      if (step && step.kind !== 'decision') {
        const point = this.stepTargetPoint(step);
        const def = this.core.getActiveDef();
        if (point && def) {
          const finish = step.kind === 'escape' || this.core.stepIndex === def.steps.length - 1;
          target = { ...point, finish };
        }
      }
    } else {
      const focusId = this.opts.getActiveStoryMissionId?.() ?? null;
      if (focusId) {
        const def = STORY_MISSION_DEFS[focusId];
        if (def) target = { x: def.start.x, z: def.start.z, label: def.start.label, finish: false };
      }
    }
    if (!target) {
      if (this.markerKey !== '') {
        this.markerKey = '';
        this.markers.hideCheckpoint();
      }
      return;
    }
    const key = `${Math.round(target.x)}|${Math.round(target.z)}|${target.finish ? 1 : 0}`;
    if (key === this.markerKey) return;
    this.markerKey = key;
    const groundY = this.opts.getGroundHeight(target.x, target.z);
    this.markers.showCheckpoint(target.x, target.z, groundY, target.finish);
  }

  private updateBar(): void {
    const el = this.barEl;
    if (!el) return;
    const runtime = this.core.getRuntime();
    if (!runtime || runtime.decisionKey !== null) {
      el.hidden = true;
      return;
    }
    const def = this.core.getActiveDef();
    el.hidden = false;
    if (this.barLabelEl) {
      this.barLabelEl.textContent = `${def?.title ?? 'Story-Mission'} · Schritt ${runtime.stepIndex + 1}/${runtime.stepTotal}: ${runtime.label}`;
    }
    if (this.barHintEl) {
      let hint = runtime.hint;
      if (runtime.stepKind === 'shoot') {
        hint = `${runtime.hint} · Gegner ${runtime.defeated}/${runtime.enemies} · Welle ${runtime.wave}/${runtime.waves}${
          runtime.inCombatZone ? '' : ' · Geh in den Kampfbereich!'
        }`;
      } else if (runtime.stepKind === 'interact') {
        hint = `${runtime.hint} · ${Math.min(runtime.holdTargetSec, Math.round(runtime.holdSec))}/${runtime.holdTargetSec} s`;
      } else if (runtime.stepKind === 'race') {
        hint = `${runtime.hint} · Checkpoint ${Math.min(runtime.checkpointTotal, runtime.checkpointIndex + 1)}/${runtime.checkpointTotal}`;
      }
      this.barHintEl.textContent = hint;
    }
    if (this.barTimerEl) {
      const sec = runtime.stepKind === 'race' && runtime.stepTimeLeftSec > 0 ? runtime.stepTimeLeftSec : this.core.timeLeftSec;
      const total = Math.max(0, Math.ceil(sec));
      this.barTimerEl.textContent = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    }
  }

  // ------------------------------------------------------------ Gegnerwellen

  private syncEnemies(): void {
    const id = this.core.activeId;
    const runtime = this.core.getRuntime();
    const def = id ? STORY_MISSION_DEFS[id] : null;
    const step = this.core.getCurrentStep();
    if (!id || !runtime || !def || !step || step.kind !== 'shoot') return;
    const key = `${id}|${this.core.stepIndex}|${runtime.wave}`;
    if (key === this.waveKey) return;
    this.waveKey = key;
    this.clearEnemies();
    const remaining = Math.max(1, Math.min(runtime.waveSize, runtime.enemies - runtime.defeated));
    const cx = step.x ?? def.start.x;
    const cz = step.z ?? def.start.z;
    for (let i = 0; i < remaining; i += 1) {
      const angle = (i / Math.max(1, remaining)) * Math.PI * 2 + 0.4;
      const radius = 7 + (i % 3) * 2.2;
      const ex = cx + Math.cos(angle) * radius;
      const ez = cz + Math.sin(angle) * radius;
      this.spawnEnemy(ex, ez);
    }
  }

  private spawnEnemy(x: number, z: number): void {
    const y = this.opts.getGroundHeight(x, z);
    const id = `story-enemy-${this.core.activeId ?? 'x'}-${this.core.stepIndex}-${this.enemies.size + 1}-${Math.round(this.elapsed * 1000)}`;
    const group = new THREE.Group();
    group.name = 'StoryEnemy';
    const body = new THREE.Mesh(this.enemyBodyGeo, this.enemyBodyMat);
    body.position.y = 0.95;
    const head = new THREE.Mesh(this.enemyHeadGeo, this.enemyHeadMat);
    head.position.y = 1.78;
    group.add(body, head);
    group.position.set(x, y, z);
    this.opts.scene.add(group);
    const center = new THREE.Vector3(x, y + 1.2, z);
    const unregister = this.opts.player.targets.register({
      id,
      kind: 'npc',
      health: 45,
      maxHealth: 45,
      alive: true,
      center,
      radius: 0.9,
      onDamage: (info) => {
        if (info.killed) this.handleEnemyKilled(id);
      },
    });
    this.enemies.set(id, { id, group, unregister });
  }

  private handleEnemyKilled(id: string): void {
    const live = this.enemies.get(id);
    if (live) {
      this.opts.scene.remove(live.group);
      live.unregister();
      this.enemies.delete(id);
    }
    if (!this.core.isActive) return;
    const out = this.signalBuffer;
    out.length = 0;
    if (this.core.reportKill(out)) {
      if (out.length > 0) this.processSignals(out);
      else this.waveKey = `${this.core.activeId ?? 'x'}|${this.core.stepIndex}|${this.core.getRuntime()?.wave ?? 0}`;
    }
  }

  private clearEnemies(): void {
    for (const live of this.enemies.values()) {
      this.opts.scene.remove(live.group);
      live.unregister();
    }
    this.enemies.clear();
    this.waveKey = '';
  }

  // ------------------------------------------------------------ Signale → Events

  private processSignals(signals: readonly StoryMissionSignal[]): void {
    for (const signal of signals) {
      switch (signal.type) {
        case 'started': {
          const def = STORY_MISSION_DEFS[signal.missionId];
          this.opts.bus.emit('onStoryMissionUpdate', {
            missionId: signal.missionId,
            status: 'started',
            stepIndex: 0,
            stepTotal: signal.stepTotal,
            timeLeftSec: signal.timeLeftSec,
            message: def.briefing,
          });
          this.opts.bus.emit('onNotification', {
            text: `Story-Mission gestartet: ${def.title}`,
            tone: 'info',
            durationMs: 2400,
          });
          break;
        }
        case 'step': {
          this.opts.bus.emit('onStoryMissionUpdate', {
            missionId: signal.missionId,
            status: 'step',
            stepIndex: signal.stepIndex,
            stepTotal: signal.stepTotal,
            timeLeftSec: signal.timeLeftSec,
            message: signal.message,
          });
          const hintKey = `${signal.missionId}|${signal.stepIndex}|${signal.message}`;
          if (hintKey !== this.lastHintKey) {
            this.lastHintKey = hintKey;
            this.opts.bus.emit('onNotification', {
              text: signal.message,
              tone: 'info',
              durationMs: 3200,
            });
          }
          break;
        }
        case 'decision': {
          this.opts.bus.emit('onStoryMissionUpdate', {
            missionId: signal.missionId,
            status: 'decision',
            stepIndex: signal.stepIndex,
            stepTotal: STORY_MISSION_DEFS[signal.missionId].steps.length,
            timeLeftSec: null,
            message: signal.prompt,
          });
          this.showDecisionDom(signal.prompt, signal.options);
          break;
        }
        case 'decisionMade': {
          this.hideDecisionDom();
          this.opts.bus.emit('onStoryMissionUpdate', {
            missionId: signal.missionId,
            status: 'decisionMade',
            stepIndex: this.core.stepIndex,
            stepTotal: STORY_MISSION_DEFS[signal.missionId].steps.length,
            timeLeftSec: null,
            message: signal.consequence,
          });
          this.opts.bus.emit('onNotification', {
            text: signal.consequence,
            tone: 'info',
            durationMs: 3400,
          });
          break;
        }
        case 'completed': {
          this.cleanupActors();
          this.hideDecisionDom();
          if (this.barEl) this.barEl.hidden = true;
          this.opts.bus.emit('onStoryMissionUpdate', {
            missionId: signal.missionId,
            status: 'completed',
            stepIndex: 0,
            stepTotal: 0,
            timeLeftSec: null,
            message: signal.message,
            rewardCash: signal.rewardCash,
          });
          this.opts.bus.emit('onNotification', {
            text: signal.message,
            tone: 'success',
            durationMs: 3200,
          });
          break;
        }
        case 'failed': {
          this.cleanupActors();
          this.hideDecisionDom();
          if (this.barEl) this.barEl.hidden = true;
          this.opts.bus.emit('onStoryMissionUpdate', {
            missionId: signal.missionId,
            status: 'failed',
            stepIndex: 0,
            stepTotal: STORY_MISSION_DEFS[signal.missionId].steps.length,
            timeLeftSec: null,
            message: signal.message,
          });
          this.opts.bus.emit('onNotification', {
            text: `Mission fehlgeschlagen: ${signal.message}`,
            tone: 'danger',
            durationMs: 3000,
          });
          break;
        }
      }
    }
  }

  // ------------------------------------------------------------ Debug / Tests

  getDebugState(): {
    activeId: StoryMissionId | null;
    statuses: Record<StoryMissionId, string>;
    stepIndex: number;
    timeLeftSec: number;
    completed: string[];
    decisions: Record<string, string>;
    enemies: number;
    chaseActive: boolean;
    runtime: ReturnType<StoryMissionCore['getRuntime']>;
  } {
    const statuses = {} as Record<StoryMissionId, string>;
    for (const id of Object.keys(STORY_MISSION_DEFS) as StoryMissionId[]) {
      statuses[id] = this.core.getStatus(id);
    }
    return {
      activeId: this.core.activeId,
      statuses,
      stepIndex: this.core.stepIndex,
      timeLeftSec: Math.round(this.core.timeLeftSec * 10) / 10,
      completed: this.core.getCompletedIds(),
      decisions: this.core.getDecisions(),
      enemies: this.enemies.size,
      chaseActive: this.chaseTarget !== null,
      runtime: this.core.getRuntime(),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cleanupActors();
    this.markers.dispose();
    this.enemyBodyGeo.dispose();
    this.enemyHeadGeo.dispose();
    this.enemyBodyMat.dispose();
    this.enemyHeadMat.dispose();
    this.barEl?.remove();
    this.decisionEl?.remove();
    this.barEl = null;
    this.decisionEl = null;
  }
}

/** Hilfsfunktion für Tests/Debug: Missionsdefinition oder null. */
export function getStoryMissionDef(id: string): StoryMissionDef | null {
  return (STORY_MISSION_DEFS as Record<string, StoryMissionDef | undefined>)[id] ?? null;
}
