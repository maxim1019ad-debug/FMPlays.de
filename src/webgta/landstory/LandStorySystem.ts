import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { ChaseTarget } from '../missions/ChaseTarget';
import { MissionMarkers } from '../missions/MissionMarkers';
import type { NavTarget } from '../nav/navTypes';
import type { PlayerModule } from '../player/PlayerModule';
import type { PoliceSystem } from '../police/PoliceSystem';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { World } from '../world';
import { LandStoryCore } from './landStoryCore';
import {
  LAND_MISSION_DEFS,
  LAND_MISSION_ORDER,
  LAND_STORY_START,
  getLandStepPoint,
  isLandMissionId,
} from './landStoryData';
import type {
  LandDecisionOptionDef,
  LandMissionDef,
  LandMissionId,
  LandMissionSignal,
  LandMissionSnapshot,
  LandStepDef,
} from './landStoryTypes';
import './landStorySystem.css';

export interface LandStorySystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  world: World;
  input: InputManager;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  getGroundHeight(x: number, z: number): number;
  /** Blockiert den E-Start, solange z. B. ein Laden-Panel offen ist. */
  isInteractionBlocked?: () => boolean;
  /** Läuft bereits eine andere Mission (Haupt-Mission, Story-Mission, Job)? */
  isOtherMissionActive?: () => boolean;
  /** Wird gerufen, wenn eine Mission erfolgreich abgeschlossen wurde (Belohnung/Save). */
  onCompleted?: (missionId: LandMissionId, rewardCash: number, decisions: Record<string, string>, elapsedSec: number) => void;
  /** Optionaler Container für Hinweiszeile und Entscheidungsdialog. */
  root?: HTMLElement;
}

interface LiveEnemy {
  id: string;
  group: THREE.Group;
  unregister: () => void;
}

interface FireSpot {
  x: number;
  z: number;
  mesh: THREE.Mesh;
}

/**
 * Clientseitige Laufzeit der Nebenstory „Landluft“:
 * - Start am Bauernhof (Hinweis + E) und Start über Handy/Karte,
 * - setzt Fahrzeuge, Zielwagen (ChaseTarget), Gegner, Feuerstellen und Marker in die Welt,
 * - sendet `onLandStoryUpdate` für Handy/HUD und ruft `onCompleted` für die Belohnung.
 */
export class LandStorySystem {
  private readonly opts: LandStorySystemOptions;
  private readonly core = new LandStoryCore();
  private readonly markers: MissionMarkers;
  private readonly signalBuffer: LandMissionSignal[] = [];
  private readonly enemies = new Map<string, LiveEnemy>();
  private readonly fires: FireSpot[] = [];
  private readonly enemyBodyGeo: THREE.BoxGeometry;
  private readonly enemyHeadGeo: THREE.BoxGeometry;
  private readonly enemyBodyMat: THREE.MeshStandardMaterial;
  private readonly enemyHeadMat: THREE.MeshStandardMaterial;
  private readonly fireGeo: THREE.ConeGeometry;
  private readonly fireMat: THREE.MeshBasicMaterial;

  private chaseTarget: ChaseTarget | null = null;
  private chaseKey = '';
  private waveKey = '';
  private stepKey = '';
  private elapsed = 0;
  private lastHintKey = '';
  private markerKey = '';
  private disposed = false;
  private promptNear = false;

  private barEl: HTMLDivElement | null = null;
  private barLabelEl: HTMLSpanElement | null = null;
  private barHintEl: HTMLSpanElement | null = null;
  private barTimerEl: HTMLSpanElement | null = null;
  private decisionEl: HTMLDivElement | null = null;
  private promptEl: HTMLDivElement | null = null;

  constructor(options: LandStorySystemOptions) {
    this.opts = options;
    this.markers = new MissionMarkers(options.scene);
    this.markers.setStartsVisible(false);
    this.enemyBodyGeo = new THREE.BoxGeometry(0.72, 1.15, 0.46);
    this.enemyHeadGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
    this.enemyBodyMat = new THREE.MeshStandardMaterial({ color: 0x2f3a28, roughness: 0.8, metalness: 0.1 });
    this.enemyHeadMat = new THREE.MeshStandardMaterial({ color: 0x8a3a2a, roughness: 0.65, metalness: 0.1 });
    this.fireGeo = new THREE.ConeGeometry(0.9, 2.4, 8);
    this.fireGeo.translate(0, 1.2, 0);
    this.fireMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, toneMapped: false });
    if (options.root) this.createDom(options.root);
    this.core.reset(options.save.state.landStory);
  }

  // ------------------------------------------------------------ DOM (Hinweiszeile, Start-Hinweis, Entscheidung)

  private createDom(root: HTMLElement): void {
    const prompt = document.createElement('div');
    prompt.className = 'wg-ls-prompt';
    prompt.hidden = true;
    root.appendChild(prompt);
    this.promptEl = prompt;

    const bar = document.createElement('div');
    bar.className = 'wg-ls-bar';
    bar.hidden = true;
    const text = document.createElement('div');
    text.className = 'wg-ls-bar__text';
    const label = document.createElement('span');
    label.className = 'wg-ls-bar__label';
    const hint = document.createElement('span');
    hint.className = 'wg-ls-bar__hint';
    const timer = document.createElement('span');
    timer.className = 'wg-ls-bar__timer';
    text.append(label, hint, timer);
    const abort = document.createElement('button');
    abort.type = 'button';
    abort.className = 'wg-ls-bar__abort';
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
    decision.className = 'wg-ls-decision';
    decision.hidden = true;
    root.appendChild(decision);
    this.decisionEl = decision;
  }

  private showDecisionDom(prompt: string, options: readonly LandDecisionOptionDef[]): void {
    const el = this.decisionEl;
    if (!el) return;
    el.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'wg-ls-decision__box';
    const head = document.createElement('p');
    head.className = 'wg-ls-decision__kicker';
    head.textContent = 'Landluft · Entscheidung';
    const text = document.createElement('p');
    text.className = 'wg-ls-decision__prompt';
    text.textContent = prompt;
    box.append(head, text);
    for (const option of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-ls-decision__option';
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

  private updatePromptDom(): void {
    const el = this.promptEl;
    if (!el) return;
    const next = this.core.isActive ? null : this.getNextMissionId();
    if (!next) {
      if (!el.hidden) el.hidden = true;
      this.promptNear = false;
      return;
    }
    const def = LAND_MISSION_DEFS[next];
    const active = this.opts.vehicles.active;
    const px = active && !active.physics.destroyed ? active.physics.x : this.opts.player.controller.position.x;
    const pz = active && !active.physics.destroyed ? active.physics.z : this.opts.player.controller.position.z;
    const near = Math.hypot(px - LAND_STORY_START.x, pz - LAND_STORY_START.z) <= LAND_STORY_START.radius + 2;
    this.promptNear = near;
    const text = near
      ? `E / AKTION – Landluft starten: ${def.title}`
      : `Landluft: ${def.title} · Hannes Brandl am Bauernhof Kiefernbrunn`;
    if (el.textContent !== text) el.textContent = text;
    if (el.hidden) el.hidden = false;
  }

  // ------------------------------------------------------------ Öffentliche API

  syncFromSave(): void {
    if (this.disposed) return;
    this.cleanupActors();
    this.hideDecisionDom();
    if (this.barEl) this.barEl.hidden = true;
    this.core.reset(this.opts.save.state.landStory);
    this.waveKey = '';
    this.stepKey = '';
    this.lastHintKey = '';
    this.markerKey = '';
  }

  isActive(): boolean {
    return this.core.isActive;
  }

  getActiveId(): LandMissionId | null {
    return this.core.activeId;
  }

  getDecisions(): Record<string, string> {
    return this.core.getDecisions();
  }

  /** Nächste offene, freigeschaltete Mission (oder null, wenn alles erledigt ist). */
  getNextMissionId(): LandMissionId | null {
    for (const id of LAND_MISSION_ORDER) {
      if (!this.core.isCompleted(id) && this.core.isUnlocked(id)) return id;
    }
    return null;
  }

  private prepareMissionStart(id: LandMissionId): boolean {
    if (this.disposed || this.core.isActive) return false;
    if (this.opts.player.controller.dead) return false;
    if (!this.core.isUnlocked(id)) return false;
    if (this.opts.isOtherMissionActive?.() === true) return false;
    return true;
  }

  startMission(id: LandMissionId): boolean {
    if (!this.prepareMissionStart(id)) return false;
    const def = LAND_MISSION_DEFS[id];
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
    const def = LAND_MISSION_DEFS[id];
    this.opts.bus.emit('onLandStoryUpdate', {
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

  /** Navigationsziel: laufende Mission (Schritt/Zielwagen) oder nächster Start. */
  getNavTarget(): NavTarget | null {
    const activeId = this.core.activeId;
    if (!activeId) {
      const next = this.getNextMissionId();
      if (!next) return null;
      const def = LAND_MISSION_DEFS[next];
      return {
        id: `land-story-${next}-start`,
        x: def.start.x,
        z: def.start.z,
        label: `Landluft: ${def.title}`,
        requiresVehicle: false,
        vehicleSpecId: def.spawnVehicleSpecId,
        kind: 'free',
        start: {
          x: def.start.x,
          z: def.start.z,
          label: def.start.label,
          requiresVehicle: false,
          heading: def.start.yaw,
        },
      };
    }
    const def = LAND_MISSION_DEFS[activeId];
    const step = this.core.getCurrentStep();
    if (!step) return null;
    if (step.kind === 'decision') return null;
    if (step.kind === 'chase' && this.chaseTarget) {
      return {
        id: `land-story-${activeId}-chase`,
        x: this.chaseTarget.x,
        z: this.chaseTarget.z,
        label: step.label,
        requiresVehicle: step.mode === 'car',
        vehicleSpecId: def.spawnVehicleSpecId,
        kind: 'free',
      };
    }
    const point = this.stepTargetPoint(step);
    if (!point) return null;
    return {
      id: `land-story-${activeId}-step-${this.core.stepIndex}`,
      x: point.x,
      z: point.z,
      label: point.label,
      requiresVehicle: false,
      vehicleSpecId: def.spawnVehicleSpecId,
      kind: 'free',
    };
  }

  private stepTargetPoint(step: LandStepDef): { x: number; z: number; label: string } | null {
    if (step.kind === 'chase' && this.chaseTarget) {
      return { x: this.chaseTarget.x, z: this.chaseTarget.z, label: step.label };
    }
    if (step.kind === 'collect') {
      const point = step.points?.[this.core.collectIndex];
      return point ? { x: point.x, z: point.z, label: point.label } : null;
    }
    if (step.kind === 'race' && step.checkpoints && step.checkpoints.length > 0) {
      const cp = step.checkpoints[this.core.checkpointIndex] ?? step.checkpoints[step.checkpoints.length - 1]!;
      return { x: cp.x, z: cp.z, label: cp.label };
    }
    return getLandStepPoint(step);
  }

  // ------------------------------------------------------------ Simulation

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    if (!this.core.isActive || !Number.isFinite(dt) || dt <= 0) return;

    const car = this.opts.vehicles.active;
    let x = this.opts.player.controller.position.x;
    let z = this.opts.player.controller.position.z;
    let mode: LandMissionSnapshot['mode'] = 'foot';
    let speed = 0;
    let vehicleDestroyed = false;
    if (car) {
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

    const snapshot: LandMissionSnapshot = {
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

  /** Jeden Frame (Darstellung, Marker, Gegner, Feuer, Hinweiszeile). */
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
      if (this.promptEl) this.promptEl.hidden = true;
      return;
    }

    this.clearEnemies();
    this.clearFires();
    if (this.chaseTarget) {
      this.chaseTarget.stop();
      this.chaseKey = '';
    }
    if (this.barEl) this.barEl.hidden = true;
    this.updateMarker(false);
    this.updatePromptDom();
    if (
      this.promptNear &&
      this.opts.input.wasPressed('interact') &&
      this.opts.isInteractionBlocked?.() !== true
    ) {
      const next = this.getNextMissionId();
      if (next) this.startMission(next);
    }
  }

  private syncStepActors(): void {
    const id = this.core.activeId;
    const def = id ? LAND_MISSION_DEFS[id] : null;
    const step = this.core.getCurrentStep();
    if (!def || !step) return;
    const key = id ? `${id}|${this.core.stepIndex}` : '';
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
      // Fahndungshitze für Flucht-/Verfolgungs-Schritte.
      if (typeof step.heat === 'number' && step.heat > 0) {
        const wanted = this.opts.police.wantedSystem;
        if (wanted.heat < step.heat) wanted.addHeat(step.heat - wanted.heat, def.title);
      }
      this.markerKey = '';
      this.waveKey = '';
    }
    this.syncFires(step);
  }

  /** Feuerstellen (collect mit Haltezeit) als einfache Leuchtkegel darstellen. */
  private syncFires(step: LandStepDef): void {
    if (step.kind !== 'collect' || !step.points || step.points.every((point) => point.holdSec <= 0)) {
      this.clearFires();
      return;
    }
    const points = step.points;
    if (this.fires.length !== points.length) {
      this.clearFires();
      for (const point of points) {
        if (point.holdSec <= 0) continue;
        const mesh = new THREE.Mesh(this.fireGeo, this.fireMat);
        mesh.position.set(point.x, this.opts.getGroundHeight(point.x, point.z), point.z);
        this.opts.scene.add(mesh);
        this.fires.push({ x: point.x, z: point.z, mesh });
      }
    }
    for (let i = 0; i < this.fires.length; i += 1) {
      const spot = this.fires[i]!;
      const done = i < this.core.collectIndex;
      spot.mesh.visible = !done;
      if (!done) {
        const s = 1 + Math.sin(this.elapsed * 9 + i) * 0.12;
        spot.mesh.scale.set(s, 1 + Math.sin(this.elapsed * 7 + i) * 0.18, s);
      }
    }
  }

  private clearFires(): void {
    for (const spot of this.fires) {
      this.opts.scene.remove(spot.mesh);
    }
    this.fires.length = 0;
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
    this.clearFires();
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
      const next = this.getNextMissionId();
      if (next) {
        const def = LAND_MISSION_DEFS[next];
        target = { x: def.start.x, z: def.start.z, label: def.start.label, finish: false };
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
      this.barLabelEl.textContent = `Landluft · ${def?.title ?? 'Mission'} · Schritt ${runtime.stepIndex + 1}/${runtime.stepTotal}: ${runtime.label}`;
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
      } else if (runtime.stepKind === 'collect') {
        hint = `${runtime.hint} · ${Math.min(runtime.collectTotal, runtime.collectIndex + 1)}/${runtime.collectTotal}`;
        if (runtime.collectHoldTargetSec > 0) {
          hint += ` · ${Math.min(runtime.collectHoldTargetSec, Math.round(runtime.collectHoldSec * 10) / 10)}/${runtime.collectHoldTargetSec} s`;
        }
      }
      this.barHintEl.textContent = hint;
    }
    if (this.barTimerEl) {
      const sec =
        (runtime.stepKind === 'race' || runtime.stepKind === 'collect') && runtime.stepTimeLeftSec > 0
          ? runtime.stepTimeLeftSec
          : this.core.timeLeftSec;
      const total = Math.max(0, Math.ceil(sec));
      this.barTimerEl.textContent = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    }
  }

  // ------------------------------------------------------------ Gegnerwellen

  private syncEnemies(): void {
    const id = this.core.activeId;
    const runtime = this.core.getRuntime();
    const def = id ? LAND_MISSION_DEFS[id] : null;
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
      const radius = 6 + (i % 3) * 2;
      this.spawnEnemy(cx + Math.cos(angle) * radius, cz + Math.sin(angle) * radius);
    }
  }

  private spawnEnemy(x: number, z: number): void {
    const y = this.opts.getGroundHeight(x, z);
    const id = `land-enemy-${this.core.activeId ?? 'x'}-${this.core.stepIndex}-${this.enemies.size + 1}-${Math.round(this.elapsed * 1000)}`;
    const group = new THREE.Group();
    group.name = 'LandEnemy';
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
      health: 40,
      maxHealth: 40,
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

  private processSignals(signals: readonly LandMissionSignal[]): void {
    for (const signal of signals) {
      switch (signal.type) {
        case 'started': {
          const def = LAND_MISSION_DEFS[signal.missionId];
          this.opts.bus.emit('onLandStoryUpdate', {
            missionId: signal.missionId,
            status: 'started',
            stepIndex: 0,
            stepTotal: signal.stepTotal,
            timeLeftSec: signal.timeLeftSec,
            message: def.briefing,
          });
          for (const line of def.dialog) {
            this.opts.bus.emit('onNotification', { text: `Hannes: ${line}`, tone: 'info', durationMs: 3400 });
          }
          break;
        }
        case 'step': {
          this.opts.bus.emit('onLandStoryUpdate', {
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
            this.opts.bus.emit('onNotification', { text: signal.message, tone: 'info', durationMs: 3200 });
          }
          break;
        }
        case 'progress': {
          this.opts.bus.emit('onLandStoryUpdate', {
            missionId: signal.missionId,
            status: 'step',
            stepIndex: this.core.stepIndex,
            stepTotal: LAND_MISSION_DEFS[signal.missionId].steps.length,
            timeLeftSec: null,
            message: signal.message,
          });
          const progressKey = `${signal.missionId}|${this.core.stepIndex}|${signal.message}`;
          if (progressKey !== this.lastHintKey) {
            this.lastHintKey = progressKey;
            this.opts.bus.emit('onNotification', { text: signal.message, tone: 'info', durationMs: 2200 });
          }
          break;
        }
        case 'decision': {
          this.opts.bus.emit('onLandStoryUpdate', {
            missionId: signal.missionId,
            status: 'decision',
            stepIndex: signal.stepIndex,
            stepTotal: LAND_MISSION_DEFS[signal.missionId].steps.length,
            timeLeftSec: null,
            message: signal.prompt,
          });
          this.showDecisionDom(signal.prompt, signal.options);
          break;
        }
        case 'decisionMade': {
          this.hideDecisionDom();
          this.opts.bus.emit('onLandStoryUpdate', {
            missionId: signal.missionId,
            status: 'decisionMade',
            stepIndex: this.core.stepIndex,
            stepTotal: LAND_MISSION_DEFS[signal.missionId].steps.length,
            timeLeftSec: null,
            message: signal.consequence,
          });
          this.opts.bus.emit('onNotification', { text: signal.consequence, tone: 'info', durationMs: 3400 });
          break;
        }
        case 'completed': {
          const elapsedSec = this.core.elapsedSec;
          this.cleanupActors();
          this.hideDecisionDom();
          if (this.barEl) this.barEl.hidden = true;
          this.opts.bus.emit('onLandStoryUpdate', {
            missionId: signal.missionId,
            status: 'completed',
            stepIndex: 0,
            stepTotal: 0,
            timeLeftSec: null,
            message: signal.message,
            rewardCash: signal.rewardCash,
          });
          this.opts.bus.emit('onNotification', { text: signal.message, tone: 'success', durationMs: 3600 });
          this.opts.onCompleted?.(signal.missionId, signal.rewardCash, this.core.getDecisions(), elapsedSec);
          break;
        }
        case 'failed': {
          this.cleanupActors();
          this.hideDecisionDom();
          if (this.barEl) this.barEl.hidden = true;
          this.opts.bus.emit('onLandStoryUpdate', {
            missionId: signal.missionId,
            status: 'failed',
            stepIndex: 0,
            stepTotal: LAND_MISSION_DEFS[signal.missionId].steps.length,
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
    activeId: LandMissionId | null;
    statuses: Record<LandMissionId, string>;
    stepIndex: number;
    timeLeftSec: number;
    completed: string[];
    decisions: Record<string, string>;
    nextId: LandMissionId | null;
    enemies: number;
    fires: number;
    chaseActive: boolean;
    runtime: ReturnType<LandStoryCore['getRuntime']>;
  } {
    const statuses = {} as Record<LandMissionId, string>;
    for (const id of LAND_MISSION_ORDER) statuses[id] = this.core.getStatus(id);
    return {
      activeId: this.core.activeId,
      statuses,
      stepIndex: this.core.stepIndex,
      timeLeftSec: Math.round(this.core.timeLeftSec * 10) / 10,
      completed: this.core.getCompletedIds(),
      decisions: this.core.getDecisions(),
      nextId: this.getNextMissionId(),
      enemies: this.enemies.size,
      fires: this.fires.length,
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
    this.fireGeo.dispose();
    this.fireMat.dispose();
    this.barEl?.remove();
    this.decisionEl?.remove();
    this.promptEl?.remove();
    this.barEl = null;
    this.decisionEl = null;
    this.promptEl = null;
  }
}

/** Hilfsfunktion für Tests/Debug: Missionsdefinition oder null. */
export function getLandMissionDef(id: string): LandMissionDef | null {
  return isLandMissionId(id) ? LAND_MISSION_DEFS[id] : null;
}
