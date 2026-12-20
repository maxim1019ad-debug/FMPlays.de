import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { enableBloom } from '../gfx/Materials';
import type { NavTarget } from '../nav/navTypes';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { World } from '../world';
import { SideMissionCore, type SideMissionSignal, type SideMissionSnapshot } from './SideMissionCore';
import {
  SIDE_MISSION_DEFS,
  SIDE_MISSION_ORDER,
  type SideMissionDef,
  type SideMissionId,
} from './sideMissionsData';
import './sideMissions.css';

export interface SideMissionMapMarker {
  id: string;
  x: number;
  z: number;
  color: string;
  label: string;
}

export interface SideMissionSystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  root: HTMLElement;
  getGroundHeight(x: number, z: number): number;
  /** Aktuelle Mitfahrt in der U-Bahn (Position + Linie), sonst null. */
  getTrainRide?(): { x: number; z: number } | null;
  /** Aktueller Spieltag (für die Pause nach ein paar Spieltagen). */
  getDay?(): number;
  /** true = Story-Mission, andere Mission, Job oder Laden blockiert den Start. */
  isBlocked(): boolean;
  /** Wird bei Erfolg gerufen (Geld/Save bucht der Aufrufer). */
  onCompleted?(id: SideMissionId, rewardCash: number): void;
  onPhoneRefresh?(): void;
}

interface StartMarker {
  id: SideMissionId;
  group: THREE.Group;
  ring: THREE.Mesh;
  phase: number;
  x: number;
  z: number;
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/**
 * Laufzeit der wiederholbaren Nebenmissionen:
 * - 3D-Startmarker für alle 10 Aufträge, Nähe-Hinweis (E / Tippen),
 * - Zielmarker, HUD-Panel mit Timer, Schritt, Hint und Dialogzeile,
 * - blockiert sich selbst, solange Story-/andere Missionen laufen (isBlocked),
 * - bucht nichts selbst: Erfolg geht über onCompleted an main.ts.
 */
export class SideMissionSystem {
  private readonly opts: SideMissionSystemOptions;
  private readonly core: SideMissionCore;
  private readonly markers: StartMarker[] = [];
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly figureGeometries: THREE.BufferGeometry[] = [];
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
  private readonly panelStepEl: HTMLDivElement;
  private readonly panelHintEl: HTMLDivElement;
  private readonly panelDialogueEl: HTMLDivElement;
  private readonly signalBuffer: SideMissionSignal[] = [];

  private elapsed = 0;
  private promptNearId: SideMissionId | null = null;
  private targetKey = '';
  private dialogueLine = '';
  private lastPanelKey = '';
  private disposed = false;

  constructor(options: SideMissionSystemOptions) {
    this.opts = options;
    const saved = (
      options.save.state as unknown as {
        sideMissions?: {
          completed?: Partial<Record<SideMissionId, number>>;
          lastCompletedDay?: Partial<Record<SideMissionId, number>>;
        };
      }
    ).sideMissions;
    this.core = new SideMissionCore(saved?.completed, saved?.lastCompletedDay);

    this.ringGeometry = new THREE.TorusGeometry(2.1, 0.16, 8, 32);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.09, 0.09, 8, 8, 1, true);
    this.beamGeometry.translate(0, 4, 0);

    const bodyGeo = new THREE.CylinderGeometry(0.28, 0.36, 1.0, 8);
    const headGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const hatGeo = new THREE.ConeGeometry(0.4, 0.32, 10);
    this.figureGeometries.push(bodyGeo, headGeo, hatGeo);

    for (const id of SIDE_MISSION_ORDER) {
      const def = SIDE_MISSION_DEFS[id];
      const color = new THREE.Color(def.color);
      const ringMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
      ringMat.color.copy(color).multiplyScalar(2.1);
      const beamMat = new THREE.MeshBasicMaterial({
        toneMapped: false,
        fog: false,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      beamMat.color.copy(color);
      this.materials.push(ringMat, beamMat);
      const group = new THREE.Group();
      const ring = new THREE.Mesh(this.ringGeometry, ringMat);
      ring.position.y = 0.14;
      enableBloom(ring);
      const beam = new THREE.Mesh(this.beamGeometry, beamMat);
      beam.position.y = 0.05;
      enableBloom(beam);
      group.add(ring, beam);
      // Eigene Ansprechperson je Auftrag: einfache Figur in Auftragsfarbe.
      const bodyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(def.color) });
      const headMat = new THREE.MeshBasicMaterial({ color: 0xf0c9a0 });
      const hatMat = new THREE.MeshBasicMaterial({ color: 0x2c2f36 });
      this.materials.push(bodyMat, headMat, hatMat);
      const figure = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.5;
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 1.18;
      const hat = new THREE.Mesh(hatGeo, hatMat);
      hat.position.y = 1.48;
      figure.add(body, head, hat);
      figure.position.set(1.3, 0, 0.7);
      group.add(figure);
      const y = this.opts.getGroundHeight(def.start.x, def.start.z);
      group.position.set(def.start.x, y, def.start.z);
      options.scene.add(group);
      this.markers.push({ id, group, ring, phase: this.markers.length * 0.7, x: def.start.x, z: def.start.z });
    }

    const targetColor = new THREE.Color(0x5cffa8);
    this.targetMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    this.targetMaterial.color.copy(targetColor).multiplyScalar(2.1);
    this.targetBeamMaterial = new THREE.MeshBasicMaterial({
      toneMapped: false,
      fog: false,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.targetBeamMaterial.color.copy(targetColor);
    this.targetRing = new THREE.Mesh(this.ringGeometry, this.targetMaterial);
    this.targetRing.position.y = 0.14;
    this.targetRing.scale.setScalar(1.15);
    enableBloom(this.targetRing);
    this.targetBeam = new THREE.Mesh(this.beamGeometry, this.targetBeamMaterial);
    this.targetBeam.position.y = 0.05;
    enableBloom(this.targetBeam);
    this.targetGroup = new THREE.Group();
    this.targetGroup.add(this.targetRing, this.targetBeam);
    this.targetGroup.visible = false;
    options.scene.add(this.targetGroup);

    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-side-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const id = this.promptNearId;
      if (id) this.startMission(id);
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-side-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-side-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-side-panel__title';
    const abort = document.createElement('button');
    abort.type = 'button';
    abort.className = 'wg-side-panel__abort';
    abort.textContent = 'Abbrechen';
    abort.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cancelMission();
    });
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-side-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl, abort);
    this.panelStepEl = document.createElement('div');
    this.panelStepEl.className = 'wg-side-panel__step';
    this.panelHintEl = document.createElement('div');
    this.panelHintEl.className = 'wg-side-panel__hint';
    this.panelDialogueEl = document.createElement('div');
    this.panelDialogueEl.className = 'wg-side-panel__dialogue';
    this.panelEl.append(head, this.panelStepEl, this.panelHintEl, this.panelDialogueEl);
    options.root.appendChild(this.panelEl);
  }

  isActive(): boolean {
    return this.core.isActive;
  }

  getActiveId(): SideMissionId | null {
    return this.core.activeId;
  }

  /** Übernimmt die Zähler aus dem Spielstand (z. B. nach Neustart / Laden). */
  syncFromSave(): void {
    if (this.disposed) return;
    if (this.core.isActive) this.cancelMission();
    const saved = (
      this.opts.save.state as unknown as {
        sideMissions?: {
          completed?: Partial<Record<SideMissionId, number>>;
          lastCompletedDay?: Partial<Record<SideMissionId, number>>;
        };
      }
    ).sideMissions;
    this.core.reset(saved?.completed, saved?.lastCompletedDay);
    this.syncDay();
    this.targetKey = '';
    this.promptNearId = null;
    this.hideHint();
    this.hidePanel();
    this.hideTarget();
    this.onPhoneRefresh();
  }

  /** Startet eine Nebenmission (Marker/E, Handy oder Debug). */
  startMission(id: SideMissionId): boolean {
    if (this.disposed) return false;
    if (this.core.isActive) {
      this.notify('Es läuft schon eine Nebenmission – erst abbrechen.', 'warning');
      return false;
    }
    if (this.opts.player.controller.dead) return false;
    if (this.opts.isBlocked()) {
      this.notify('Story/Mission läuft – Nebenmission erst danach.', 'warning');
      return false;
    }
    const def = SIDE_MISSION_DEFS[id];
    if (!def) return false;
    this.syncDay();
    const cooldownLeft = this.core.getCooldownLeft(id);
    if (cooldownLeft > 0) {
      this.notify(
        `${def.title}: noch ${cooldownLeft} Spieltag${cooldownLeft === 1 ? '' : 'e'} Pause – bald wieder verfügbar.`,
        'warning',
        3000,
      );
      return false;
    }
    this.signalBuffer.length = 0;
    if (!this.core.start(id, this.signalBuffer)) return false;
    this.hideHint();
    this.promptNearId = null;
    this.targetKey = '';
    this.dialogueLine = `${def.contactName}: ${def.startLine}`;
    this.processSignals(this.signalBuffer);
    this.notify(`${def.contactName}: ${def.startLine}`, 'info');
    this.onPhoneRefresh();
    return true;
  }

  cancelMission(): void {
    if (this.disposed || !this.core.isActive) return;
    this.signalBuffer.length = 0;
    this.core.cancelActive(this.signalBuffer);
    this.processSignals(this.signalBuffer);
  }

  /** Simulationsschritt (Position, Timer, Ziele). */
  fixedUpdate(dt: number): void {
    if (this.disposed || !this.core.isActive || !Number.isFinite(dt) || dt <= 0) return;
    this.syncDay();
    const car = this.opts.vehicles.active;
    let x = this.opts.player.controller.position.x;
    let z = this.opts.player.controller.position.z;
    let mode: SideMissionSnapshot['mode'] = 'foot';
    let vehicleDestroyed = false;
    const trainRide = this.opts.getTrainRide?.() ?? null;
    if (trainRide) {
      x = trainRide.x;
      z = trainRide.z;
      mode = 'train';
    } else if (car) {
      x = car.physics.x;
      z = car.physics.z;
      mode = 'car';
      vehicleDestroyed = car.physics.destroyed;
    }
    const snapshot: SideMissionSnapshot = {
      x,
      z,
      mode,
      playerDead: this.opts.player.controller.dead,
      vehicleDestroyed,
    };
    this.signalBuffer.length = 0;
    this.core.tick(dt, snapshot, this.signalBuffer);
    if (this.signalBuffer.length > 0) this.processSignals(this.signalBuffer);
  }

  /** Frame-Update (Marker, Hinweis, Eingabe, Panel). */
  update(dt: number): void {
    if (this.disposed) return;
    this.syncDay();
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    const activeId = this.core.activeId;
    for (const marker of this.markers) {
      const scale = 1 + Math.sin(this.elapsed * 2.4 + marker.phase) * 0.06;
      marker.ring.scale.set(scale, 1, scale);
      const visible = activeId === null;
      if (marker.group.visible !== visible) marker.group.visible = visible;
    }

    if (activeId) {
      this.updateTargetMarker();
      this.updatePanel();
      this.hideHint();
      this.promptNearId = null;
      return;
    }

    this.hideTarget();
    this.hidePanel();
    const car = this.opts.vehicles.active;
    const inCar = car !== null && !car.physics.destroyed;
    const px = inCar ? car.physics.x : this.opts.player.controller.position.x;
    const pz = inCar ? car.physics.z : this.opts.player.controller.position.z;
    let nearId: SideMissionId | null = null;
    let nearDist = Infinity;
    for (const id of SIDE_MISSION_ORDER) {
      const start = SIDE_MISSION_DEFS[id].start;
      const dist = dist2(px, pz, start.x, start.z);
      if (dist <= start.radius && dist < nearDist) {
        nearDist = dist;
        nearId = id;
      }
    }
    if (nearId !== null && !this.opts.isBlocked()) {
      this.promptNearId = nearId;
      this.showHint(nearId);
    } else {
      this.promptNearId = null;
      this.hideHint();
    }
    if (this.promptNearId !== null && this.opts.input.wasPressed('interact') && !this.opts.isBlocked()) {
      this.startMission(this.promptNearId);
    }
  }

  /** Navigationsziel: aktiver Schritt, sonst null. */
  getNavTarget(): NavTarget | null {
    const id = this.core.activeId;
    if (!id) return null;
    const def = SIDE_MISSION_DEFS[id];
    const step = this.core.getCurrentStep();
    if (!def || !step) return null;
    return {
      id: `side-${id}-step-${this.core.getCurrentStepIndex()}`,
      x: step.x,
      z: step.z,
      label: step.label,
      requiresVehicle: step.mode === 'car',
      vehicleSpecId: null,
      missionId: id,
      kind: 'mission',
      start: {
        x: def.start.x,
        z: def.start.z,
        label: def.start.label,
        requiresVehicle: false,
        heading: def.start.yaw,
      },
    };
  }

  getMapMarkers(): SideMissionMapMarker[] {
    return SIDE_MISSION_ORDER.map((id) => {
      const def = SIDE_MISSION_DEFS[id];
      return {
        id: `side-${id}`,
        x: def.start.x,
        z: def.start.z,
        color: def.accent,
        label: `Nebenmission: ${def.title}`,
      };
    });
  }

  getDebugState(): {
    activeId: SideMissionId | null;
    activeTitle: string | null;
    stepIndex: number;
    stepTotal: number;
    timeLeftSec: number;
    completed: Record<SideMissionId, number>;
    lastCompletedDay: Partial<Record<SideMissionId, number>>;
    currentDay: number;
    lastReward: number;
    runtime: ReturnType<SideMissionCore['getRuntime']>;
  } {
    const def = this.core.getActiveDef();
    return {
      activeId: this.core.activeId,
      activeTitle: def?.title ?? null,
      stepIndex: this.core.stepIndex,
      stepTotal: def?.steps.length ?? 0,
      timeLeftSec: Math.round(this.core.timeLeftSec * 10) / 10,
      completed: this.core.getCompletedCounts(),
      lastCompletedDay: this.core.getLastCompletedDays(),
      currentDay: this.core.currentDay,
      lastReward: this.core.lastReward,
      runtime: this.core.getRuntime(),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const marker of this.markers) marker.group.removeFromParent();
    this.markers.length = 0;
    this.targetGroup.removeFromParent();
    this.ringGeometry.dispose();
    this.beamGeometry.dispose();
    for (const geo of this.figureGeometries) geo.dispose();
    this.figureGeometries.length = 0;
    for (const mat of this.materials) mat.dispose();
    this.materials.length = 0;
    this.targetMaterial.dispose();
    this.targetBeamMaterial.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
  }

  // ------------------------------------------------------------ Signale

  private processSignals(signals: readonly SideMissionSignal[]): void {
    for (const signal of signals) {
      switch (signal.type) {
        case 'started':
        case 'progress':
          break;
        case 'step': {
          const def = SIDE_MISSION_DEFS[signal.missionId];
          this.dialogueLine = `${def.contactName}: ${signal.message}`;
          this.lastPanelKey = '';
          break;
        }
        case 'completed': {
          const def = SIDE_MISSION_DEFS[signal.missionId];
          this.dialogueLine = '';
          this.targetKey = '';
          this.targetGroup.visible = false;
                this.panelEl.hidden = true;
          this.opts.onCompleted?.(signal.missionId, signal.reward);
          this.notify(`${def.contactName}: ${signal.dialogue} +$${signal.reward}`, 'success', 3800);
          this.onPhoneRefresh();
          break;
        }
        case 'failed': {
          const def = SIDE_MISSION_DEFS[signal.missionId];
          this.targetKey = '';
          this.targetGroup.visible = false;
                this.panelEl.hidden = true;
          this.dialogueLine = '';
          this.notify(`Nebenmission fehlgeschlagen: ${def.title} – ${signal.message}`, 'danger', 3400);
          this.onPhoneRefresh();
          break;
        }
        case 'cancelled': {
          const def = SIDE_MISSION_DEFS[signal.missionId];
          this.targetKey = '';
          this.targetGroup.visible = false;
                this.panelEl.hidden = true;
          this.dialogueLine = '';
          this.notify(`Nebenmission abgebrochen: ${def.title}`, 'info', 2200);
          this.onPhoneRefresh();
          break;
        }
      }
    }
  }

  private onPhoneRefresh(): void {
    this.opts.onPhoneRefresh?.();
  }

  private syncDay(): void {
    const day = this.opts.getDay?.() ?? 1;
    this.core.setDay(day);
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.opts.bus.emit('onNotification', { text, tone, durationMs });
  }

  // ------------------------------------------------------------ Marker / Panel

  private showHint(id: SideMissionId): void {
    const def = SIDE_MISSION_DEFS[id];
    const cooldownLeft = this.core.getCooldownLeft(id);
    const text =
      cooldownLeft > 0
        ? `${def.title} · Pause noch ${cooldownLeft} Spieltag${cooldownLeft === 1 ? '' : 'e'} · $${def.reward}`
        : `E: ${def.title} starten · ${def.category} · $${def.reward}`;
    if (this.hintEl.textContent !== text) this.hintEl.textContent = text;
    if (this.hintEl.hidden) this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
  }

  private hidePanel(): void {
    if (!this.panelEl.hidden) this.panelEl.hidden = true;
  }

  private updateTargetMarker(): void {
    const target = this.core.getTarget();
    const id = this.core.activeId;
    if (!target || !id) {
      this.hideTarget();
      return;
    }
    const def = SIDE_MISSION_DEFS[id];
    const key = `${id}|${this.core.stepIndex}|${target.x}|${target.z}`;
    if (key !== this.targetKey) {
      this.targetKey = key;
      const y = this.opts.getGroundHeight(target.x, target.z);
      this.targetGroup.position.set(target.x, y, target.z);
      this.targetMaterial.color.setHex(def.color).multiplyScalar(2.1);
      this.targetBeamMaterial.color.setHex(def.color);
      this.targetGroup.visible = true;
    }
    const scale = 1.15 * (1 + Math.sin(this.elapsed * 3.1) * 0.05);
    this.targetRing.scale.set(scale, scale, scale);
  }

  private hideTarget(): void {
    if (this.targetGroup.visible) this.targetGroup.visible = false;
  }

  private updatePanel(): void {
    const runtime = this.core.getRuntime();
    if (!runtime) {
      this.hidePanel();
      return;
    }
    const def = SIDE_MISSION_DEFS[runtime.id];
    const hold =
      runtime.stepKind === 'interact'
        ? ` · ${Math.min(runtime.holdTargetSec, Math.round(runtime.holdSec))}/${runtime.holdTargetSec} s`
        : '';
    const key = `${runtime.id}|${runtime.stepIndex}|${Math.ceil(runtime.timeLeftSec)}|${Math.round(runtime.holdSec)}|${this.dialogueLine}`;
    this.panelEl.hidden = false;
    if (key === this.lastPanelKey) return;
    this.lastPanelKey = key;
    this.panelEl.style.setProperty('--side-accent', def.accent);
    this.panelTitleEl.textContent = `Nebenmission · ${def.title}`;
    this.panelTimerEl.textContent = formatTime(runtime.timeLeftSec);
    this.panelStepEl.textContent = `Schritt ${runtime.stepIndex + 1}/${runtime.stepTotal}: ${runtime.label}`;
    this.panelHintEl.textContent = `${runtime.hint}${hold}`;
    this.panelDialogueEl.textContent = this.dialogueLine;
  }
}

/** Hilfsfunktion für Tests/Debug: Missionsdefinition oder null. */
export function getSideMissionDef(id: string): SideMissionDef | null {
  return (SIDE_MISSION_DEFS as Record<string, SideMissionDef | undefined>)[id] ?? null;
}
