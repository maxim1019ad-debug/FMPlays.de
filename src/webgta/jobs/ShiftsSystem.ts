import * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import { enableBloom } from '../gfx/Materials.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { PoliceSystem } from '../police/PoliceSystem.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { NavTarget } from '../nav/navTypes.ts';
import type { World } from '../world/index.ts';
import { ShiftsEngine, type ShiftSignal, type ShiftTickContext } from './shiftsEngine.ts';
import {
  SHIFT_DEFS,
  SHIFT_ORDER,
  SHIFT_TIME_LIMIT_SEC,
  formatShiftTime,
  shiftMapOverview,
  type ShiftJobId,
  type ShiftMapOverviewItem,
  type ShiftSettlement,
  type ShiftStop,
} from './shiftsData.ts';
import './shifts.css';

type VehicleEntryRef = NonNullable<VehicleManager['active']>;

export interface ShiftSystemMapMarker {
  id: string;
  x: number;
  z: number;
  color: string;
  label: string;
}

export interface ShiftsSystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  root: HTMLElement;
  /** Blockiert Schichtstarts (Mission, Nebenmission, Story, Landluft). */
  isMissionActive: () => boolean;
  /** Läuft eine Story-/Missionsaufgabe? Dann läuft keine Schicht. */
  isStoryActive: () => boolean;
  isNearMissionStart: () => boolean;
  isShopBusy: () => boolean;
  isInteractionBlocked?: () => boolean;
  isOtherJobActive?: () => boolean;
  onPhoneRefresh?: () => void;
  onMapMarkers?: (markers: readonly ShiftSystemMapMarker[]) => void;
  onMapTarget?: (x: number, z: number, active: boolean, color?: string) => void;
  random?: () => number;
}

interface StartMarker {
  id: ShiftJobId;
  group: THREE.Group;
  ring: THREE.Mesh;
  x: number;
  z: number;
  phase: number;
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Laufzeit für Schicht-Jobs (ab v6.2): Taxi, Busfahrer, Kurier, Müllabfuhr und
 * Abschleppdienst. Feste Standorte mit Ansprechpartner, eigenes Fahrzeug an der
 * Zentrale, Zeitlimit, mehrere Aufträge, Trinkgeld, Abrechnung und Rang im Save.
 */
export class ShiftsSystem {
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly world: World;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly isMissionActive: () => boolean;
  private readonly isStoryActive: () => boolean;
  private readonly isNearMissionStart: () => boolean;
  private readonly isShopBusy: () => boolean;
  private readonly isInteractionBlocked: () => boolean;
  private readonly isOtherJobActive: () => boolean;
  private readonly onPhoneRefresh: () => void;
  private readonly onMapMarkers: (markers: readonly ShiftSystemMapMarker[]) => void;
  private readonly onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;

  private readonly engine: ShiftsEngine;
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
  private readonly settleEl: HTMLDivElement;
  private readonly settleBodyEl: HTMLDivElement;
  private readonly settleTitleEl: HTMLDivElement;
  private readonly unsubscribers: Array<() => void> = [];

  private jobVehicleId: string | null = null;
  private elapsed = 0;
  private promptNearId: ShiftJobId | null = null;
  private lastHintText = '';
  private lastPanelKey = '';
  private targetActive = false;
  private targetX = 0;
  private targetZ = 0;
  private targetKey = '';
  private disposed = false;

  constructor(options: ShiftsSystemOptions) {
    this.bus = options.bus;
    this.input = options.input;
    this.world = options.world;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.isMissionActive = options.isMissionActive;
    this.isStoryActive = options.isStoryActive;
    this.isNearMissionStart = options.isNearMissionStart;
    this.isShopBusy = options.isShopBusy;
    this.isInteractionBlocked = options.isInteractionBlocked ?? (() => false);
    this.isOtherJobActive = options.isOtherJobActive ?? (() => false);
    this.onPhoneRefresh = options.onPhoneRefresh ?? (() => {});
    this.onMapMarkers = options.onMapMarkers ?? (() => {});
    this.onMapTarget = options.onMapTarget ?? (() => {});
    this.engine = new ShiftsEngine(options.random);

    this.ringGeometry = new THREE.TorusGeometry(2.2, 0.15, 8, 32);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.09, 0.09, 8, 8, 1, true);
    this.beamGeometry.translate(0, 4, 0);

    for (const id of SHIFT_ORDER) {
      const def = SHIFT_DEFS[id];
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
      group.name = `ShiftMarker_${id}`;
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
    this.targetGroup.name = 'ShiftTarget';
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
    this.hintEl.className = 'wg-shift-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const id = this.promptNearId;
      if (id) this.startShift(id);
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-shift-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-shift-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-shift-panel__title';
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-shift-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl);
    this.panelMsgEl = document.createElement('div');
    this.panelMsgEl.className = 'wg-shift-panel__msg';
    this.panelStageEl = document.createElement('div');
    this.panelStageEl.className = 'wg-shift-panel__stage';
    this.panelEl.append(head, this.panelMsgEl, this.panelStageEl);
    options.root.appendChild(this.panelEl);

    this.settleEl = document.createElement('div');
    this.settleEl.className = 'wg-shift-settle';
    this.settleEl.hidden = true;
    const settleBox = document.createElement('div');
    settleBox.className = 'wg-shift-settle__box';
    this.settleTitleEl = document.createElement('div');
    this.settleTitleEl.className = 'wg-shift-settle__title';
    this.settleBodyEl = document.createElement('div');
    this.settleBodyEl.className = 'wg-shift-settle__body';
    const settleBtn = document.createElement('button');
    settleBtn.type = 'button';
    settleBtn.className = 'wg-shift-settle__btn';
    settleBtn.textContent = 'Fertig';
    settleBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.hideSettlement();
    });
    settleBox.append(this.settleTitleEl, this.settleBodyEl, settleBtn);
    this.settleEl.appendChild(settleBox);
    options.root.appendChild(this.settleEl);

    this.onMapMarkers(this.getMapMarkers());
    this.wireEvents();
    this.syncFromSave();
  }

  // ------------------------------------------------------------ Öffentliche API

  get isActive(): boolean {
    return this.engine.isActive;
  }

  get activeId(): ShiftJobId | null {
    return this.engine.activeId;
  }

  getMapMarkers(): ShiftSystemMapMarker[] {
    return SHIFT_ORDER.map((id) => ({
      id: `sh-${id}`,
      x: SHIFT_DEFS[id].start.x,
      z: SHIFT_DEFS[id].start.z,
      color: SHIFT_DEFS[id].accent,
      label: `Schicht: ${SHIFT_DEFS[id].title}`,
    }));
  }

  /** Karten-Übersicht: 5 Standorte mit Ansprechpartner und laufender Schicht. */
  getMapOverview(): ShiftMapOverviewItem[] {
    return shiftMapOverview(this.save.state.shifts, this.engine.activeId);
  }

  getDebugState(): {
    activeId: ShiftJobId | null;
    timeLeftSec: number;
    ordersDone: number;
    maxOrders: number;
    km: number;
    basePay: number;
    tipTotal: number;
    jobVehicleId: string | null;
    target: ShiftStop | null;
    message: string;
    progress: Record<string, { shifts: number; rank: number; orders: number; tips: number; bestPay: number }>;
    lastSettlement: ShiftSettlement | null;
  } {
    const info = this.engine.getActiveInfo();
    const progress = this.engine.getAllProgress().jobs;
    return {
      activeId: this.engine.activeId,
      timeLeftSec: Math.round((info?.timeLeftSec ?? 0) * 10) / 10,
      ordersDone: info?.ordersDone ?? 0,
      maxOrders: info?.maxOrders ?? 0,
      km: info?.km ?? 0,
      basePay: info?.basePay ?? 0,
      tipTotal: info?.tipTotal ?? 0,
      jobVehicleId: this.jobVehicleId,
      target: info?.target ?? null,
      message: info?.message ?? '',
      progress: JSON.parse(JSON.stringify(progress)) as Record<string, { shifts: number; rank: number; orders: number; tips: number; bestPay: number }>,
      lastSettlement: this.engine.lastSettlement,
    };
  }

  getActiveInfo(): {
    id: ShiftJobId;
    orderLabel: string;
    targetLabel: string;
    message: string;
    timeLeftSec: number;
    progressFrac: number;
    rankLabel: string;
    ordersDone: number;
    maxOrders: number;
    km: number;
    basePay: number;
    rankBonus: number;
    tipTotal: number;
  } | null {
    const info = this.engine.getActiveInfo();
    if (!info) return null;
    const target = this.engine.getTarget();
    return {
      id: info.id,
      orderLabel: info.orderLabel,
      targetLabel: target?.label ?? '',
      message: info.message,
      timeLeftSec: info.timeLeftSec,
      progressFrac: info.progressFrac,
      rankLabel: info.rankLabel,
      ordersDone: info.ordersDone,
      maxOrders: info.maxOrders,
      km: info.km,
      basePay: info.basePay,
      rankBonus: info.rankBonus,
      tipTotal: info.tipTotal,
    };
  }

  getActiveLabel(): string {
    return this.engine.getTarget()?.label ?? '';
  }

  /** Navigationsziel der aktiven Schicht (für Navi/Minimap). */
  getNavigationTarget(): NavTarget | null {
    const info = this.engine.getActiveInfo();
    const target = this.engine.getTarget();
    if (!info || !target) return null;
    const def = SHIFT_DEFS[info.id];
    return {
      id: `shift-${info.id}-${Math.round(target.x)}-${Math.round(target.z)}-${info.stepIndex}`,
      x: target.x,
      z: target.z,
      label: target.label || info.orderLabel,
      requiresVehicle: true,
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

  /** Sync aus dem Spielstand („Weiter“ / neues Spiel): Rang/Fortschritt laden, Schicht verwerfen. */
  syncFromSave(): void {
    if (this.disposed) return;
    this.engine.restore(this.save.state.shifts);
    this.jobVehicleId = null;
    this.hidePanel();
    this.hideHint();
    this.hideTarget();
    this.hideSettlement();
    this.onPhoneRefresh();
  }

  /** Startet eine Schicht an der Zentrale (Marker/E, Handy oder Debug). */
  startShift(id: ShiftJobId): boolean {
    if (this.disposed) return false;
    if (this.engine.isActive) {
      this.notify('Es läuft schon eine Schicht – erst im Handy unter Missionen beenden.', 'warning');
      return false;
    }
    if (this.isOtherJobActive()) {
      this.notify('Es läuft schon ein anderer Job – erst abbrechen.', 'warning');
      return false;
    }
    if (this.isMissionActive() || this.isStoryActive()) {
      this.notify('Mission läuft – Schichten gibt es nur im freien Spiel.', 'warning');
      return false;
    }
    if (this.player.controller.dead) return false;
    const def = SHIFT_DEFS[id];
    const vehicleId = this.prepareJobVehicle(id);
    if (!vehicleId) {
      this.notify('Kein passendes Fahrzeug verfügbar – bitte frei parken und erneut versuchen.', 'warning');
      return false;
    }
    if (!this.engine.start(id)) {
      this.jobVehicleId = null;
      return false;
    }
    this.promptNearId = null;
    this.hideHint();
    this.targetKey = '';
    this.updatePanel(true);
    this.bus.emit('onNotification', {
      text: `Schicht gestartet: ${def.title} bei ${def.contactName} – ${def.rules}`,
      tone: 'info',
      durationMs: 4600,
    });
    this.onPhoneRefresh();
    return true;
  }

  /** Beendet die laufende Schicht regulär mit Abrechnung (Handy/Debug). */
  endShift(): boolean {
    if (this.disposed || !this.engine.isActive) return false;
    const settlement = this.engine.endShift();
    if (!settlement) return false;
    this.applySettlement(settlement);
    return true;
  }

  /** Bricht die Schicht ohne Abrechnung ab. */
  cancelShift(): boolean {
    if (this.disposed) return false;
    const id = this.engine.cancel();
    if (!id) return false;
    this.cleanupActive();
    this.onPhoneRefresh();
    this.notify(`Schicht abgebrochen: ${SHIFT_DEFS[id].title}`, 'info', 2400);
    return true;
  }

  // ------------------------------------------------------------ Fester Simulationsschritt

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (!this.engine.isActive) return;
    const activeVehicle = this.vehicles.active;
    const jobEntry = this.jobVehicleId
      ? this.vehicles.vehicles.find((entry) => entry.id === this.jobVehicleId)
      : undefined;
    const inActive = activeVehicle !== null && !activeVehicle.physics.destroyed;
    const poseX = inActive ? activeVehicle!.physics.x : this.player.controller.position.x;
    const poseZ = inActive ? activeVehicle!.physics.z : this.player.controller.position.z;
    const speed = inActive ? activeVehicle!.physics.speed : 0;
    const inJobVehicle = inActive && activeVehicle!.id === this.jobVehicleId;
    const vehicleDestroyed = jobEntry
      ? jobEntry.physics.destroyed
      : activeVehicle
        ? activeVehicle.physics.destroyed
        : false;
    const ctx: ShiftTickContext = {
      x: poseX,
      z: poseZ,
      speed,
      inVehicle: inActive,
      inJobVehicle,
      vehicleDestroyed,
      playerDead: this.player.controller.dead,
      wantedLevel: this.police.wantedSystem.level,
    };
    const out: ShiftSignal[] = [];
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
      // In Story- oder Missionen laufen keine Schichten (keine Job-Störungen).
      if (this.isStoryActive() || this.isMissionActive()) {
        this.engine.cancel();
        this.cleanupActive();
        this.notify('Mission läuft – die Schicht wurde beendet.', 'info', 2800);
        this.onPhoneRefresh();
        return;
      }
      this.updateTargetMarker();
      this.updatePanel(false);
      this.hideHint();
      return;
    }

    const activeVehicle = this.vehicles.active;
    const inActive = activeVehicle !== null && !activeVehicle.physics.destroyed;
    const poseX = inActive ? activeVehicle!.physics.x : this.player.controller.position.x;
    const poseZ = inActive ? activeVehicle!.physics.z : this.player.controller.position.z;
    let nearId: ShiftJobId | null = null;
    let nearDist = Infinity;
    for (const id of SHIFT_ORDER) {
      const start = SHIFT_DEFS[id].start;
      const dist = dist2(poseX, poseZ, start.x, start.z);
      if (dist <= start.radius && dist < nearDist) {
        nearDist = dist;
        nearId = id;
      }
    }
    if (
      nearId !== null &&
      !this.isMissionActive() &&
      !this.isStoryActive() &&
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
      this.startShift(this.promptNearId);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    for (const marker of this.markers) marker.group.removeFromParent();
    this.targetGroup.removeFromParent();
    this.ringGeometry.dispose();
    this.beamGeometry.dispose();
    for (const mat of this.materials) mat.dispose();
    this.targetMaterial.dispose();
    this.targetBeamMaterial.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
    this.settleEl.remove();
    this.onMapTarget(0, 0, false);
    this.onMapMarkers([]);
  }

  // ------------------------------------------------------------ Debug-Hilfen

  debugTeleportTo(x: number, z: number, heading = 0): boolean {
    if (!this.engine.isActive) return false;
    const active = this.vehicles.active;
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

  debugAdvance(seconds: number): boolean {
    if (!this.engine.isActive) return false;
    let remaining = Math.max(0, Math.min(420, Number.isFinite(seconds) ? seconds : 0));
    while (remaining > 0 && this.engine.isActive) {
      const dt = Math.min(0.05, remaining);
      this.fixedUpdate(dt);
      remaining -= dt;
    }
    return true;
  }

  // ------------------------------------------------------------ Signale

  private processSignals(signals: readonly ShiftSignal[]): void {
    for (const sig of signals) {
      if (sig.type === 'objective' || sig.type === 'progress') {
        this.notify(sig.message, sig.type === 'objective' ? 'info' : 'success', 3000);
        this.targetKey = '';
        this.onPhoneRefresh();
      } else if (sig.type === 'orderComplete') {
        this.notify(sig.message, 'success', 3400);
        this.targetKey = '';
        this.onPhoneRefresh();
      } else if (sig.type === 'shiftComplete') {
        this.applySettlement(sig.settlement);
        this.notify(sig.message, sig.settlement.reason === 'aborted' ? 'warning' : 'success', 4600);
      }
    }
  }

  private applySettlement(settlement: ShiftSettlement): void {
    const def = SHIFT_DEFS[settlement.jobId];
    if (settlement.total > 0) {
      this.player.controller.addCash(settlement.total);
      this.save.updatePlayer({ cash: this.player.controller.cash });
      this.bus.emit('onCashTransaction', {
        label: `Schicht: ${def.title}`,
        amount: settlement.total,
        kind: 'reward',
      });
    }
    if (settlement.orders > 0) {
      const st = this.save.state.stats;
      this.save.updateStats({ jobsCompleted: st.jobsCompleted + 1 });
    }
    this.save.updateShifts(this.engine.serialize());
    this.cleanupActive();
    this.save.save('mission');
    this.showSettlement(settlement);
    this.onPhoneRefresh();
  }

  private cleanupActive(): void {
    this.jobVehicleId = null;
    this.targetActive = false;
    this.targetKey = '';
    this.targetGroup.visible = false;
    this.onMapTarget(0, 0, false);
    this.hidePanel();
  }

  // ------------------------------------------------------------ Fahrzeuge

  private prepareJobVehicle(id: ShiftJobId): string | null {
    const specId = SHIFT_DEFS[id].vehicleId;
    const start = SHIFT_DEFS[id].start;
    let active = this.vehicles.active;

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
    const def = SHIFT_DEFS[info.id];
    const key = `${info.id}|${info.stepIndex}|${target.x}|${target.z}|${target.label}`;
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
    const def = SHIFT_DEFS[info.id];
    const timer = formatShiftTime(info.timeLeftSec);
    const holdPart =
      info.holdNeed > 0 && info.target && info.holdSec > 0
        ? ` · warten ${Math.min(info.holdNeed, info.holdSec).toFixed(1)}/${info.holdNeed.toFixed(1)} s`
        : '';
    const stageLine = `Auftrag ${Math.min(info.maxOrders, info.ordersDone + 1)}/${info.maxOrders} · ${info.rankLabel} · ${info.km.toFixed(1)} km · Lohn ${info.basePay + info.rankBonus + info.tipTotal} $ · Beenden im Handy → Missionen`;
    const key = `${info.id}|${info.orderLabel}|${info.stepIndex}|${info.ordersDone}|${info.message}|${holdPart}|${stageLine}|${Math.ceil(info.timeLeftSec)}`;
    if (!force && key === this.lastPanelKey) return;
    this.lastPanelKey = key;
    this.panelTitleEl.textContent = `${def.title.toUpperCase()} · ${info.rankLabel}`;
    this.panelTimerEl.textContent = timer;
    this.panelTimerEl.classList.toggle('is-low', info.timeLeftSec <= 20);
    this.panelMsgEl.textContent = `${info.message}${holdPart}`;
    this.panelStageEl.textContent = stageLine;
    this.panelEl.style.setProperty('--shift-accent', def.accent);
    if (this.panelEl.hidden) this.panelEl.hidden = false;
  }

  private hidePanel(): void {
    if (!this.panelEl.hidden) this.panelEl.hidden = true;
    this.lastPanelKey = '';
  }

  private showSettlement(settlement: ShiftSettlement): void {
    const def = SHIFT_DEFS[settlement.jobId];
    const reasonText =
      settlement.reason === 'complete'
        ? 'Schicht geschafft'
        : settlement.reason === 'timeout'
          ? 'Feierabend – Zeit abgelaufen'
          : settlement.reason === 'manual'
            ? 'Schicht beendet'
            : 'Schicht abgebrochen';
    this.settleTitleEl.textContent = `Abrechnung · ${def.title} · ${reasonText}`;
    this.settleBodyEl.textContent = '';
    const rows: Array<[string, string]> = [
      ['Fahrten / Aufträge', String(settlement.orders)],
      ['Kilometer', `${settlement.km.toFixed(1)} km`],
      ['Trinkgeld', `${settlement.tip} $`],
      ['Lohn', `${settlement.basePay} $`],
    ];
    if (settlement.rankBonus > 0) rows.push([`Rangbonus (Rang ${settlement.rankAfter})`, `${settlement.rankBonus} $`]);
    rows.push(['Gesamt', `${settlement.total} $`]);
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      row.className = 'wg-shift-settle__row';
      const l = document.createElement('span');
      l.textContent = label;
      const v = document.createElement('strong');
      v.textContent = value;
      row.append(l, v);
      this.settleBodyEl.appendChild(row);
    }
    const rankLine = document.createElement('p');
    rankLine.className = 'wg-shift-settle__rank';
    rankLine.textContent = settlement.rankUp
      ? `Rang gestiegen: ${settlement.rankAfter} – höhere Löhne und bessere Aufträge!`
      : settlement.shiftsToNextRank > 0
        ? `Rang ${settlement.rankAfter} · noch ${settlement.shiftsToNextRank} Schicht${settlement.shiftsToNextRank === 1 ? '' : 'en'} bis zum nächsten Rang`
        : `Rang ${settlement.rankAfter} · höchster Rang erreicht`;
    this.settleBodyEl.appendChild(rankLine);
    this.settleEl.hidden = false;
  }

  private hideSettlement(): void {
    if (!this.settleEl.hidden) this.settleEl.hidden = true;
  }

  private showHint(id: ShiftJobId): void {
    const def = SHIFT_DEFS[id];
    const text = `E: Schicht „${def.title}“ starten – ${def.contactName} · ${def.vehicleName}`;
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
        const settlement = this.engine.endShift();
        if (!settlement) return;
        void outcome;
        this.applySettlement(settlement);
      }),
      this.bus.on('onVehicleExplode', ({ vehicleId }) => {
        if (!this.engine.isActive) return;
        if (vehicleId !== this.jobVehicleId) return;
        const settlement = this.engine.endShift();
        if (!settlement) return;
        this.applySettlement(settlement);
      }),
      this.bus.on('onMissionUpdate', ({ missionId, status }) => {
        if (status === 'started' && !missionId.startsWith('job') && !missionId.startsWith('shift') && this.engine.isActive) {
          this.cancelShift();
        }
      }),
    );
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }
}

// Zeitlimit als Konstante exportiert, damit Tests/Anzeige denselben Wert nutzen.
export { SHIFT_TIME_LIMIT_SEC };
