import * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import { enableBloom } from '../gfx/Materials.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { World } from '../world/index.ts';
import { GeoBuilder } from '../world/geo.ts';
import {
  BUERO_CONTAINER,
  CONTAINER_CRANES,
  CONTAINER_STACKS,
  CONTAINER_STEPS,
  CONTAINER_RAID,
  FABRIK,
  FABRIK_CHIMNEYS,
  FABRIK_MACHINES,
  FACTORY_JOB,
  FOERDERBAND,
  FORKLIFT_TASK,
  GUARD_PATROLS,
  INDUSTRY_CENTER,
  INDUSTRY_JOB_IDS,
  LADEHOF,
  LAGER_A,
  LAGER_B,
  LAGER_B_CRATES,
  PARKPLATZ_VEHICLES,
  SCHROTT_PILES,
  TANKLAGER_FENCE,
  TANKLAGER_TANKS,
  ContainerRaidEngine,
  FactoryShiftEngine,
  createDefaultIndustrySave,
  ForkliftTaskEngine,
  applyIndustryResult,
  cranePose,
  guardPose,
  industryCooldownDays,
  industryRecord,
  industryVisibleAt,
  isShiftChangeAt,
  shiftChangeWorkerCount,
  shiftLabel,
  shiftWorkerPose,
  smokeIntensity,
  workShiftAt,
  yardForkliftPose,
  type IndustryBuildingDef,
  type IndustryJobId,
  type IndustrySave,
  type IndustrySignal,
  type IndustryTickContext,
} from './industryPlan.ts';
import './industry.css';

type VehicleEntryRef = NonNullable<VehicleManager['active']>;

export interface IndustrySystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  root: HTMLElement;
  getDay: () => number;
  getHours: () => number;
  getPreset: () => string;
  getNightFactor: () => number;
  isMissionActive: () => boolean;
  isStoryActive: () => boolean;
  isNearMissionStart: () => boolean;
  isShopBusy: () => boolean;
  isOtherJobActive: () => boolean;
  isInteractionBlocked: () => boolean;
  /** Meldet die Fahndungshitze eines Alarms an die Polizei (0..100). */
  onAlarmHeat?: (heat: number) => void;
  onPhoneRefresh?: () => void;
}

export interface IndustryPhoneJob {
  id: string;
  title: string;
  tagline: string;
  category: string;
  status: 'open' | 'active' | 'completed';
  rewardLabel: string;
  bestTimeSec: number | null;
  completedCount: number;
}

/** Handy-Einträge (IDs mit Präfix „ind-“) für die Job-Liste im Missionen-Bereich. */
export function industryPhoneJobList(
  save: IndustrySave | undefined | null,
  activeId: IndustryJobId | null,
  day: number,
): IndustryPhoneJob[] {
  return INDUSTRY_JOB_IDS.map((id) => {
    const rec = industryRecord(save, id);
    const cooldown = industryCooldownDays(id, save, day);
    const title = id === 'fabrik-schicht' ? FACTORY_JOB.title : id === 'container-raub' ? CONTAINER_RAID.title : FORKLIFT_TASK.title;
    const tagline =
      id === 'fabrik-schicht'
        ? FACTORY_JOB.tagline
        : id === 'container-raub'
          ? CONTAINER_RAID.tagline
          : FORKLIFT_TASK.tagline;
    const reward = id === 'fabrik-schicht' ? FACTORY_JOB.pay : id === 'container-raub' ? CONTAINER_RAID.loot : FORKLIFT_TASK.pay;
    const status: IndustryPhoneJob['status'] = activeId === id ? 'active' : rec.completed > 0 ? 'completed' : 'open';
    return {
      id: `ind-${id}`,
      title: `Industrie: ${title}`,
      tagline: cooldown > 0 ? `${tagline} · Pause noch ${cooldown} Spieltag${cooldown === 1 ? '' : 'e'} ` : tagline,
      category: 'job',
      status,
      rewardLabel: `bis $${reward}`,
      bestTimeSec: null,
      completedCount: rec.completed,
    };
  });
}

function wrapHours(hours: number): number {
  return ((Number.isFinite(hours) ? hours : 12) % 24 + 24) % 24;
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

const WORKER_COLORS = [0x4a6a8a, 0xb85a3a, 0x5a7a4a, 0x7a6a8a, 0xa88a3a] as const;
const CRANE_STEEL = 0xd8a52a;

/**
 * Laufzeit für das Industriegebiet Ost (v8.8): eigene, billige Geometrie ohne GLB-Modelle,
 * Schichtwechsel-Arbeiter, Gabelstapler, Rauch, Container-Kräne, Nachtwachen und die
 * drei Industrie-Jobs (Schichtarbeiter, Container-Überfall, Gabelstapler-Aufgabe).
 */
export class IndustrySystem {
  private readonly options: IndustrySystemOptions;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly world: World;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly save: SaveManager;

  private readonly root: THREE.Group;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly colliderIds: string[] = [];
  private collidersActive = true;
  private visible = true;

  private readonly workerGroups: THREE.Group[] = [];
  private readonly dayWorkerGroups: THREE.Group[] = [];
  private readonly guardGroups: THREE.Group[] = [];
  private smoke: THREE.InstancedMesh | null = null;
  private readonly craneTrolleys: { group: THREE.Group; cable: THREE.Mesh; container: THREE.Mesh; index: number }[] = [];
  private readonly yardForklift: THREE.Group;
  private readonly yardForkliftCrate: THREE.Mesh;
  private readonly startMarkers: { id: IndustryJobId; group: THREE.Group; ring: THREE.Mesh; x: number; z: number; phase: number }[] = [];

  private readonly factory = new FactoryShiftEngine();
  private readonly raid = new ContainerRaidEngine();
  private readonly forklift = new ForkliftTaskEngine();
  private activeId: IndustryJobId | null = null;
  private forkliftVehicleId: string | null = null;
  private elapsed = 0;
  private promptNearId: IndustryJobId | null = null;
  private lastHintText = '';
  private lastPanelKey = '';
  private targetActive = false;
  private targetKey = '';
  private targetRing: THREE.Mesh | null = null;
  private targetBeam: THREE.Mesh | null = null;
  private targetGroup: THREE.Group;
  private readonly targetMaterial: THREE.MeshBasicMaterial;
  private readonly targetBeamMaterial: THREE.MeshBasicMaterial;
  private readonly markerMaterials: THREE.Material[] = [];
  private readonly markerGeometries: THREE.BufferGeometry[] = [];

  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelTitleEl: HTMLSpanElement;
  private readonly panelTimerEl: HTMLSpanElement;
  private readonly panelMsgEl: HTMLDivElement;
  private readonly panelStageEl: HTMLDivElement;
  private readonly settleEl: HTMLDivElement;
  private readonly settleTitleEl: HTMLDivElement;
  private readonly settleBodyEl: HTMLDivElement;

  private disposed = false;
  private lastVisibilityCheck = 0;

  constructor(options: IndustrySystemOptions) {
    this.options = options;
    this.bus = options.bus;
    this.input = options.input;
    this.world = options.world;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.save = options.save;

    this.root = new THREE.Group();
    this.root.name = 'Industriegebiet Ost';
    options.scene.add(this.root);

    this.buildStatic();
    this.buildDynamic();
    this.yardForklift = this.buildYardForklift();
    this.yardForkliftCrate = this.yardForklift.getObjectByName('yardForkliftCrate') as THREE.Mesh;
    this.root.add(this.yardForklift);

    // Zielmarker (aktiver Job) wie im Schicht-System.
    this.targetGroup = new THREE.Group();
    this.targetGroup.name = 'IndustryTarget';
    this.targetGroup.visible = false;
    this.targetMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    this.targetMaterial.color.setHex(0xffb347).multiplyScalar(2.1);
    this.targetBeamMaterial = new THREE.MeshBasicMaterial({
      toneMapped: false,
      fog: false,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.targetBeamMaterial.color.setHex(0xffb347);
    const ringGeo = new THREE.TorusGeometry(1.8, 0.14, 8, 28);
    ringGeo.rotateX(Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(0.08, 0.08, 7, 8, 1, true);
    beamGeo.translate(0, 3.5, 0);
    this.markerGeometries.push(ringGeo, beamGeo);
    this.targetRing = new THREE.Mesh(ringGeo, this.targetMaterial);
    this.targetRing.position.y = 0.14;
    enableBloom(this.targetRing);
    this.targetBeam = new THREE.Mesh(beamGeo, this.targetBeamMaterial);
    enableBloom(this.targetBeam);
    this.targetGroup.add(this.targetRing, this.targetBeam);
    options.scene.add(this.targetGroup);

    // Startmarker für die drei Jobs.
    const startDefs: { id: IndustryJobId; x: number; z: number; color: number }[] = [
      { id: 'fabrik-schicht', x: FACTORY_JOB.start.x, z: FACTORY_JOB.start.z, color: 0xffb347 },
      { id: 'container-raub', x: CONTAINER_RAID.start.x, z: CONTAINER_RAID.start.z, color: 0xe0543a },
      { id: 'kisten-gabelstapler', x: FORKLIFT_TASK.start.x, z: FORKLIFT_TASK.start.z, color: 0x5cffa8 },
    ];
    startDefs.forEach((def, index) => {
      const ringMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
      ringMat.color.setHex(def.color).multiplyScalar(1.8);
      const beamMat = new THREE.MeshBasicMaterial({
        toneMapped: false,
        fog: false,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      beamMat.color.setHex(def.color);
      this.markerMaterials.push(ringMat, beamMat);
      const group = new THREE.Group();
      group.name = `IndustryMarker_${def.id}`;
      group.position.set(def.x, this.world.getGroundHeight(def.x, def.z), def.z);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.14;
      enableBloom(ring);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 0.05;
      enableBloom(beam);
      group.add(ring, beam);
      options.scene.add(group);
      this.startMarkers.push({ id: def.id, group, ring, x: def.x, z: def.z, phase: index * 0.9 });
    });

    // HUD: Hinweis-Knopf, Panel, Abrechnung.
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-industry-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.promptNearId) this.startJob(this.promptNearId);
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-industry-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-industry-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-industry-panel__title';
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-industry-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl);
    this.panelMsgEl = document.createElement('div');
    this.panelMsgEl.className = 'wg-industry-panel__msg';
    this.panelStageEl = document.createElement('div');
    this.panelStageEl.className = 'wg-industry-panel__stage';
    this.panelEl.append(head, this.panelMsgEl, this.panelStageEl);
    options.root.appendChild(this.panelEl);

    this.settleEl = document.createElement('div');
    this.settleEl.className = 'wg-industry-settle';
    this.settleEl.hidden = true;
    const settleBox = document.createElement('div');
    settleBox.className = 'wg-industry-settle__box';
    this.settleTitleEl = document.createElement('div');
    this.settleTitleEl.className = 'wg-industry-settle__title';
    this.settleBodyEl = document.createElement('div');
    this.settleBodyEl.className = 'wg-industry-settle__body';
    const settleBtn = document.createElement('button');
    settleBtn.type = 'button';
    settleBtn.className = 'wg-industry-settle__btn';
    settleBtn.textContent = 'Fertig';
    settleBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.settleEl.hidden = true;
    });
    settleBox.append(this.settleTitleEl, this.settleBodyEl, settleBtn);
    this.settleEl.appendChild(settleBox);
    options.root.appendChild(this.settleEl);

    this.syncFromSave();
  }

  // ------------------------------------------------------------ Öffentliche API

  get isActive(): boolean {
    return this.activeId !== null;
  }

  get activeJobId(): IndustryJobId | null {
    return this.activeId;
  }

  startJob(id: IndustryJobId): boolean {
    if (this.disposed) return false;
    if (this.activeId !== null) {
      this.notify('Es läuft schon ein Industrie-Job – erst beenden.', 'warning');
      return false;
    }
    if (this.options.isOtherJobActive() || this.options.isMissionActive() || this.options.isStoryActive()) {
      this.notify('Es läuft schon eine Mission oder ein Job.', 'warning');
      return false;
    }
    if (this.player.controller.dead) return false;
    const day = this.options.getDay();
    if (industryCooldownDays(id, this.industrySave(), day) > 0) {
      const left = industryCooldownDays(id, this.industrySave(), day);
      this.notify(`Noch ${left} Spieltag${left === 1 ? '' : 'e'} Pause für diesen Job.`, 'warning');
      return false;
    }
    if (id === 'fabrik-schicht') {
      if (!this.factory.start()) return false;
      this.activeId = id;
    } else if (id === 'container-raub') {
      if (!this.raid.start()) return false;
      this.activeId = id;
    } else {
      if (!this.forklift.start()) return false;
      const vehicleId = this.prepareForklift();
      if (!vehicleId) {
        this.forklift.cancel();
        this.notify('Kein Gabelstapler verfügbar – bitte im Ladehof freiparken.', 'warning');
        return false;
      }
      this.forkliftVehicleId = vehicleId;
      this.activeId = id;
    }
    this.promptNearId = null;
    this.hideHint();
    this.targetKey = '';
    this.lastPanelKey = '';
    const def = id === 'fabrik-schicht' ? FACTORY_JOB : id === 'container-raub' ? CONTAINER_RAID : FORKLIFT_TASK;
    this.bus.emit('onNotification', {
      text: `Industrie-Job gestartet: ${def.title} – ${def.tagline}`,
      tone: 'info',
      durationMs: 4200,
    });
    this.onPhoneRefresh();
    return true;
  }

  cancelJob(): boolean {
    if (this.disposed || this.activeId === null) return false;
    const id = this.activeId;
    this.cancelEngines();
    const def = id === 'fabrik-schicht' ? FACTORY_JOB : id === 'container-raub' ? CONTAINER_RAID : FORKLIFT_TASK;
    this.notify(`Abgebrochen: ${def.title}`, 'info', 2400);
    this.cleanupActive();
    return true;
  }

  syncFromSave(): void {
    if (this.disposed) return;
    this.cancelEngines();
    this.activeId = null;
    this.forkliftVehicleId = null;
    this.promptNearId = null;
    this.hideHint();
    this.hidePanel();
    this.hideTarget();
    this.settleEl.hidden = true;
    this.onPhoneRefresh();
  }

  getActiveInfo(): {
    id: IndustryJobId;
    title: string;
    message: string;
    progressFrac: number;
    timeLeftSec: number | null;
    targetLabel: string;
  } | null {
    const id = this.activeId;
    if (!id) return null;
    if (id === 'fabrik-schicht') {
      const info = this.factory.getInfo();
      if (!info) return null;
      return {
        id,
        title: FACTORY_JOB.title,
        message: info.message,
        progressFrac: info.progressFrac,
        timeLeftSec: info.timeLeftSec,
        targetLabel: info.target?.label ?? '',
      };
    }
    if (id === 'container-raub') {
      const info = this.raid.getInfo();
      if (!info) return null;
      return {
        id,
        title: CONTAINER_RAID.title,
        message: info.message,
        progressFrac: info.progressFrac,
        timeLeftSec: info.phase === 'escape' ? info.timeLeftSec : null,
        targetLabel: info.target?.label ?? '',
      };
    }
    const info = this.forklift.getInfo();
    if (!info) return null;
    return {
      id,
      title: FORKLIFT_TASK.title,
      message: info.message,
      progressFrac: info.progressFrac,
      timeLeftSec: info.timeLeftSec,
      targetLabel: info.target?.label ?? '',
    };
  }

  getNavigationTarget(): { id: string; x: number; z: number; label: string; requiresVehicle: boolean; kind: 'free'; missionId: null } | null {
    const id = this.activeId;
    if (!id) return null;
    let target: { x: number; z: number; label: string } | null = null;
    if (id === 'fabrik-schicht') target = this.factory.getInfo()?.target ?? null;
    else if (id === 'container-raub') target = this.raid.getInfo()?.target ?? null;
    else target = this.forklift.getInfo()?.target ?? null;
    if (!target) return null;
    return {
      id: `industrie-${id}-${target.label}`,
      x: target.x,
      z: target.z,
      label: target.label,
      requiresVehicle: id === 'kisten-gabelstapler',
      kind: 'free',
      missionId: null,
    };
  }

  /** Festname der Shift-Engine-Anbindung (für Tests/Debug). */
  getMapMarkers(): { id: string; x: number; z: number; label: string }[] {
    return INDUSTRY_JOB_IDS.map((id) => {
      const start = id === 'fabrik-schicht' ? FACTORY_JOB.start : id === 'container-raub' ? CONTAINER_RAID.start : FORKLIFT_TASK.start;
      return { id: `ind-${id}`, x: start.x, z: start.z, label: start.label };
    });
  }

  getDebugState(): {
    activeId: IndustryJobId | null;
    message: string;
    target: { x: number; z: number; label: string } | null;
    visible: boolean;
    workers: number;
    guards: number;
    shiftChange: boolean;
    shift: string;
    save: IndustrySave;
    forkliftVehicleId: string | null;
  } {
    const info = this.getActiveInfo();
    const nav = this.getNavigationTarget();
    return {
      activeId: this.activeId,
      message: info?.message ?? '',
      target: nav ? { x: nav.x, z: nav.z, label: nav.label } : null,
      visible: this.root.visible,
      workers: this.visibleWorkerCount(),
      guards: this.showGuards() ? GUARD_PATROLS.length : 0,
      shiftChange: isShiftChangeAt(this.options.getHours()),
      shift: shiftLabel(workShiftAt(this.options.getHours())),
      save: JSON.parse(JSON.stringify(this.industrySave())) as IndustrySave,
      forkliftVehicleId: this.forkliftVehicleId,
    };
  }

  debugAdvance(seconds: number): boolean {
    if (!this.activeId) return false;
    let remaining = Math.max(0, Math.min(600, Number.isFinite(seconds) ? seconds : 0));
    while (remaining > 0 && this.activeId) {
      const dt = Math.min(0.05, remaining);
      this.fixedUpdate(dt);
      remaining -= dt;
    }
    return true;
  }

  debugTeleport(x: number, z: number): void {
    const y = this.world.getGroundHeight(x, z);
    const active = this.vehicles.active;
    if (active && !active.physics.destroyed) {
      active.physics.reset(x, z, 0);
      active.rig.root.position.set(x, y, z);
      active.rig.root.rotation.y = 0;
    } else {
      this.player.controller.teleport(x, y, z, 0);
    }
  }

  // ------------------------------------------------------------ Fester Simulationsschritt

  fixedUpdate(dt: number): void {
    if (this.disposed || !this.activeId) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const active = this.vehicles.active;
    const inActive = active !== null && !active.physics.destroyed;
    const inForklift = inActive && this.forkliftVehicleId !== null && active.id === this.forkliftVehicleId;
    const ctx: IndustryTickContext = {
      x: inActive ? active.physics.x : this.player.controller.position.x,
      z: inActive ? active.physics.z : this.player.controller.position.z,
      inForklift,
      speed: inActive ? active.physics.speed : 0,
      playerDead: this.player.controller.dead,
    };
    const out: IndustrySignal[] = [];
    if (this.activeId === 'fabrik-schicht') this.factory.tick(dt, ctx, out);
    else if (this.activeId === 'container-raub') this.raid.tick(dt, ctx, out);
    else this.forklift.tick(dt, ctx, out);
    if (out.length > 0) this.processSignals(out);
  }

  // ------------------------------------------------------------ Frame-Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    // Sichtbarkeit: eigene Chunk-Regel – auf Niedrig nur, wenn der Spieler in der Nähe ist.
    const active = this.vehicles.active;
    const px = active && !active.physics.destroyed ? active.physics.x : this.player.controller.position.x;
    const pz = active && !active.physics.destroyed ? active.physics.z : this.player.controller.position.z;
    this.lastVisibilityCheck += step;
    const visible = industryVisibleAt(dist2(px, pz, INDUSTRY_CENTER.x, INDUSTRY_CENTER.z), this.options.getPreset());
    if (visible !== this.visible) {
      this.visible = visible;
      this.root.visible = visible;
      this.setCollidersActive(visible);
    }
    this.targetGroup.visible = this.targetActive && visible;

    // Startmarker pulsieren.
    const hasActive = this.activeId !== null;
    for (const marker of this.startMarkers) {
      marker.group.visible = !hasActive && visible;
      const scale = 1 + Math.sin(this.elapsed * 2.4 + marker.phase) * 0.06;
      marker.ring.scale.set(scale, 1, scale);
    }
    if (!visible) {
      this.updateHint();
      if (hasActive) this.updatePanel(false);
      return;
    }
    this.animateLife(step);
    if (hasActive) {
      this.updateTargetMarker();
      this.updatePanel(false);
      this.hideHint();
      return;
    }
    this.updateHint();
  }

  private animateLife(dt: number): void {
    const hours = this.options.getHours();
    // Schichtwechsel-Arbeiter zu Fuß oder Tages-Arbeiter.
    const shiftChange = isShiftChangeAt(hours);
    const shiftCount = shiftChangeWorkerCount(hours);
    const dayShift = !shiftChange && hours >= 6 && hours < 22;
    for (let i = 0; i < this.workerGroups.length; i += 1) {
      const g = this.workerGroups[i]!;
      const on = i < shiftCount;
      g.visible = on;
      if (on) {
        const pose = shiftWorkerPose(i, this.elapsed);
        g.position.set(pose.x, this.world.getGroundHeight(pose.x, pose.z) + (pose.walking ? Math.abs(Math.sin(this.elapsed * 6 + i)) * 0.05 : 0), pose.z);
        g.rotation.y = pose.heading;
      }
    }
    for (let i = 0; i < this.dayWorkerGroups.length; i += 1) {
      const g = this.dayWorkerGroups[i]!;
      g.visible = dayShift;
      if (dayShift) {
        const t = (this.elapsed * 0.045 + i / this.dayWorkerGroups.length) % 1;
        const u = t < 0.5 ? t / 0.5 : 1 - (t - 0.5) / 0.5;
        const x0 = 348 + i * 12;
        const z0 = 386;
        const x1 = 352 + i * 10;
        const z1 = 404 + (i % 2) * 16;
        const x = x0 + (x1 - x0) * u;
        const z = z0 + (z1 - z0) * u;
        g.position.set(x, this.world.getGroundHeight(x, z), z);
        g.rotation.y = Math.atan2(x1 - x0, z1 - z0) * (t < 0.5 ? 1 : -1);
      }
    }
    // Rauch aus den Schornsteinen.
    if (this.smoke) {
      const intensity = smokeIntensity(hours);
      const dummy = new THREE.Object3D();
      const perChimney = 8;
      for (let c = 0; c < FABRIK_CHIMNEYS.length; c += 1) {
        const chimney = FABRIK_CHIMNEYS[c]!;
        for (let k = 0; k < perChimney; k += 1) {
          const idx = c * perChimney + k;
          const age = ((this.elapsed * 0.11 + k / perChimney + c * 0.4) % 1 + 1) % 1;
          const scale = (0.65 + age * 2.1) * intensity;
          dummy.position.set(
            chimney.x + Math.sin(age * 5 + k * 1.7 + c) * age * 2.4 + age * 3.2,
            chimney.height + 0.8 + age * 10.5,
            chimney.z + Math.cos(age * 4 + k) * age * 1.4,
          );
          dummy.scale.set(scale, scale * 0.82, scale);
          dummy.updateMatrix();
          this.smoke.setMatrixAt(idx, dummy.matrix);
        }
      }
      this.smoke.instanceMatrix.needsUpdate = true;
    }
    // Container-Kräne.
    for (const trolley of this.craneTrolleys) {
      const pose = cranePose(trolley.index, this.elapsed);
      const crane = CONTAINER_CRANES[trolley.index % CONTAINER_CRANES.length]!;
      trolley.group.position.set(pose.x, 0, crane.z);
      trolley.container.position.y = pose.hookY - 1.9;
      trolley.container.visible = pose.carrying;
      trolley.cable.position.y = pose.hookY + 0.8;
      trolley.cable.scale.y = Math.max(0.2, 10.2 - (pose.hookY + 0.8));
    }
    // Gabelstapler im Containerhof.
    const yf = yardForkliftPose(this.elapsed);
    this.yardForklift.position.set(yf.x, this.world.getGroundHeight(yf.x, yf.z), yf.z);
    this.yardForklift.rotation.y = yf.heading;
    this.yardForkliftCrate.visible = yf.carrying;
    // Nachtwachen in den leeren Hallen.
    const guards = this.showGuards();
    for (let i = 0; i < this.guardGroups.length; i += 1) {
      const g = this.guardGroups[i]!;
      g.visible = guards;
      if (guards) {
        const pose = guardPose(i, this.elapsed);
        g.position.set(pose.x, this.world.getGroundHeight(pose.x, pose.z), pose.z);
        g.rotation.y = pose.heading;
      }
    }
    void dt;
  }

  private visibleWorkerCount(): number {
    const hours = wrapHours(this.options.getHours());
    if (isShiftChangeAt(hours)) return shiftChangeWorkerCount(hours);
    return hours >= 6 && hours < 22 ? this.dayWorkerGroups.length : 0;
  }

  private showGuards(): boolean {
    return this.options.getNightFactor() > 0.5;
  }

  // ------------------------------------------------------------ Aktionen & Signale

  private updateHint(): void {
    const active = this.vehicles.active;
    const inActive = active !== null && !active.physics.destroyed;
    const px = inActive ? active.physics.x : this.player.controller.position.x;
    const pz = inActive ? active.physics.z : this.player.controller.position.z;
    let nearId: IndustryJobId | null = null;
    let nearDist = Infinity;
    for (const id of INDUSTRY_JOB_IDS) {
      const start = id === 'fabrik-schicht' ? FACTORY_JOB.start : id === 'container-raub' ? CONTAINER_RAID.start : FORKLIFT_TASK.start;
      const dist = dist2(px, pz, start.x, start.z);
      if (dist <= start.radius && dist < nearDist) {
        nearDist = dist;
        nearId = id;
      }
    }
    const blocked =
      this.activeId !== null ||
      this.options.isMissionActive() ||
      this.options.isStoryActive() ||
      this.options.isNearMissionStart() ||
      this.options.isShopBusy() ||
      this.options.isOtherJobActive() ||
      !this.visible;
    if (nearId !== null && !blocked) {
      this.promptNearId = nearId;
      const title = nearId === 'fabrik-schicht' ? FACTORY_JOB.title : nearId === 'container-raub' ? CONTAINER_RAID.title : FORKLIFT_TASK.title;
      const start = nearId === 'fabrik-schicht' ? FACTORY_JOB.start : nearId === 'container-raub' ? CONTAINER_RAID.start : FORKLIFT_TASK.start;
      const text = `E: ${title} starten – ${start.label}`;
      if (text !== this.lastHintText) {
        this.lastHintText = text;
        this.hintEl.textContent = text;
      }
      if (this.hintEl.hidden) this.hintEl.hidden = false;
    } else {
      this.promptNearId = null;
      this.hideHint();
    }
    if (this.input.wasPressed('interact') && this.promptNearId !== null && !this.options.isInteractionBlocked()) {
      this.startJob(this.promptNearId);
    }
  }

  private processSignals(signals: readonly IndustrySignal[]): void {
    for (const sig of signals) {
      if (sig.type === 'objective' || sig.type === 'progress') {
        this.notify(sig.message, 'info', 3000);
        this.targetKey = '';
        this.lastPanelKey = '';
        this.onPhoneRefresh();
      } else if (sig.type === 'alarm') {
        this.notify(sig.message, 'danger', 4200);
        if (typeof sig.heat === 'number') this.options.onAlarmHeat?.(sig.heat);
        this.targetKey = '';
        this.lastPanelKey = '';
        this.onPhoneRefresh();
      } else if (sig.type === 'success') {
        this.applySuccess(sig.jobId, sig.pay ?? 0, sig.message);
      } else if (sig.type === 'fail') {
        this.applyFail(sig.jobId, sig.message);
      }
    }
  }

  private applySuccess(id: IndustryJobId, pay: number, message: string): void {
    const def = id === 'fabrik-schicht' ? FACTORY_JOB : id === 'container-raub' ? CONTAINER_RAID : FORKLIFT_TASK;
    if (pay > 0) {
      this.player.controller.addCash(pay);
      this.save.updatePlayer({ cash: this.player.controller.cash });
      this.bus.emit('onCashTransaction', { label: `Industrie: ${def.title}`, amount: pay, kind: 'reward' });
    }
    const statState = this.save.state.stats;
    this.save.updateStats({
      jobsCompleted: statState.jobsCompleted + 1,
      ...(id === 'container-raub' && Math.round(this.save.state.wanted.level) === 0
        ? { containerRaidsStealth: statState.containerRaidsStealth + 1 }
        : {}),
    });
    const next = applyIndustryResult(this.industrySave(), id, { success: true, pay }, this.options.getDay());
    this.writeIndustrySave(next);
    this.save.save('mission');
    this.notify(message, 'success', 4600);
    this.cleanupActive();
    this.showSettlement(`Abrechnung · ${def.title} · Erledigt`, [
      ['Status', 'Erledigt'],
      ['Auszahlung', `${pay} $`],
    ]);
  }

  private applyFail(id: IndustryJobId, message: string): void {
    const def = id === 'fabrik-schicht' ? FACTORY_JOB : id === 'container-raub' ? CONTAINER_RAID : FORKLIFT_TASK;
    const next = applyIndustryResult(this.industrySave(), id, { success: false, pay: 0 }, this.options.getDay());
    this.writeIndustrySave(next);
    this.save.save('mission');
    this.notify(message, 'warning', 4200);
    this.cleanupActive();
    this.showSettlement(`Abrechnung · ${def.title} · Fehlgeschlagen`, [
      ['Status', 'Fehlgeschlagen'],
      ['Auszahlung', '0 $'],
    ]);
  }

  private showSettlement(title: string, rows: readonly [string, string][]): void {
    this.settleTitleEl.textContent = title;
    this.settleBodyEl.replaceChildren();
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      row.className = 'wg-industry-settle__row';
      const l = document.createElement('span');
      l.textContent = label;
      const v = document.createElement('strong');
      v.textContent = value;
      row.append(l, v);
      this.settleBodyEl.appendChild(row);
    }
    this.settleEl.hidden = false;
  }

  private cancelEngines(): void {
    this.factory.cancel();
    this.raid.cancel();
    this.forklift.cancel();
  }

  private cleanupActive(): void {
    this.activeId = null;
    this.forkliftVehicleId = null;
    this.targetActive = false;
    this.targetKey = '';
    this.targetGroup.visible = false;
    this.hidePanel();
    this.lastPanelKey = '';
    this.onPhoneRefresh();
  }

  // ------------------------------------------------------------ Gabelstapler

  private prepareForklift(): string | null {
    const start = FORKLIFT_TASK.forklift;
    let entry: VehicleEntryRef | undefined = this.vehicles.vehicles.find(
      (candidate) =>
        !candidate.physics.destroyed &&
        candidate.physics.spec.id === FORKLIFT_TASK.vehicleId &&
        dist2(candidate.physics.x, candidate.physics.z, start.x, start.z) <= 30,
    );
    if (!entry) {
      try {
        entry = this.vehicles.spawnVehicle(FORKLIFT_TASK.vehicleId, start.x, start.z, start.yaw);
      } catch {
        return null;
      }
    }
    if (!entry) return null;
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
    return entry.id;
  }

  // ------------------------------------------------------------ Panel & Ziel

  private updateTargetMarker(): void {
    const id = this.activeId;
    if (!id) {
      if (this.targetActive) this.hideTarget();
      return;
    }
    let target: { x: number; z: number; label: string } | null = null;
    if (id === 'fabrik-schicht') target = this.factory.getInfo()?.target ?? null;
    else if (id === 'container-raub') target = this.raid.getInfo()?.target ?? null;
    else target = this.forklift.getInfo()?.target ?? null;
    if (!target) {
      if (this.targetActive) this.hideTarget();
      return;
    }
    const key = `${id}|${target.x}|${target.z}|${target.label}`;
    if (key !== this.targetKey) {
      this.targetKey = key;
      const y = this.world.getGroundHeight(target.x, target.z);
      this.targetGroup.position.set(target.x, y, target.z);
      this.targetGroup.visible = true;
    }
    this.targetActive = true;
    const scale = 1 + Math.sin(this.elapsed * 3.1) * 0.05;
    this.targetRing?.scale.set(scale, 1, scale);
  }

  private hideTarget(): void {
    this.targetActive = false;
    this.targetGroup.visible = false;
  }

  private updatePanel(force: boolean): void {
    const info = this.getActiveInfo();
    if (!info) {
      this.hidePanel();
      return;
    }
    const timer = info.timeLeftSec !== null ? formatIndustryTime(info.timeLeftSec) : '';
    const holdNeed = this.holdInfo();
    const holdPart = holdNeed && holdNeed.holdNeed > 0 && holdNeed.holdSec > 0 ? ` · halten ${Math.min(holdNeed.holdNeed, holdNeed.holdSec).toFixed(1)}/${holdNeed.holdNeed.toFixed(1)} s` : '';
    const stage = `Fortschritt ${Math.round(info.progressFrac * 100)} % · Beenden im Handy → Missionen`;
    const key = `${info.id}|${info.message}|${holdPart}|${stage}|${timer}`;
    if (!force && key === this.lastPanelKey) return;
    this.lastPanelKey = key;
    this.panelTitleEl.textContent = `INDUSTRIE · ${info.title.toUpperCase()}`;
    this.panelTimerEl.textContent = timer;
    this.panelTimerEl.style.visibility = timer ? 'visible' : 'hidden';
    this.panelTimerEl.classList.toggle('is-low', info.timeLeftSec !== null && info.timeLeftSec <= 20);
    this.panelMsgEl.textContent = `${info.message}${holdPart}`;
    this.panelStageEl.textContent = stage;
    if (this.panelEl.hidden) this.panelEl.hidden = false;
  }

  private holdInfo(): { holdSec: number; holdNeed: number } | null {
    if (this.activeId === 'fabrik-schicht') {
      const i = this.factory.getInfo();
      return i ? { holdSec: i.holdSec, holdNeed: i.holdNeed } : null;
    }
    if (this.activeId === 'container-raub') {
      const i = this.raid.getInfo();
      return i ? { holdSec: i.holdSec, holdNeed: i.holdNeed } : null;
    }
    const i = this.forklift.getInfo();
    return i ? { holdSec: i.holdSec, holdNeed: i.holdNeed } : null;
  }

  private hidePanel(): void {
    if (!this.panelEl.hidden) this.panelEl.hidden = true;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
    this.lastHintText = '';
  }

  // ------------------------------------------------------------ Spielstand-Helfer

  private industrySave(): IndustrySave {
    const raw = (this.save.state as unknown as { industrie?: IndustrySave }).industrie;
    if (raw && raw.jobs) return raw;
    return createDefaultIndustrySave();
  }

  private writeIndustrySave(next: IndustrySave): void {
    const manager = this.save as unknown as {
      updateIndustrie?: (save: IndustrySave) => void;
      current?: { industrie?: IndustrySave };
    };
    if (typeof manager.updateIndustrie === 'function') {
      manager.updateIndustrie(next);
    } else if (manager.current) {
      manager.current.industrie = next;
    }
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }

  private onPhoneRefresh(): void {
    this.options.onPhoneRefresh?.();
  }

  // ------------------------------------------------------------ Bau: statische Geometrie

  private addCollider(id: string, minX: number, maxX: number, minZ: number, maxZ: number, maxY: number, kind: 'building' | 'prop' | 'wall' = 'building'): void {
    const fullId = `ind-${id}`;
    this.world.colliders.add(
      { minX, maxX, minY: -2, maxY, minZ, maxZ },
      kind,
      'industrie',
      { id: fullId, active: this.collidersActive },
    );
    this.colliderIds.push(fullId);
  }

  private setCollidersActive(active: boolean): void {
    if (active === this.collidersActive) return;
    this.collidersActive = active;
    for (const id of this.colliderIds) this.world.colliders.setActive(id, active);
  }

  private finishBuilder(builder: GeoBuilder, material: THREE.Material, name: string): THREE.Mesh | null {
    const geometry = builder.build();
    if (!geometry) return null;
    this.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.root.add(mesh);
    return mesh;
  }

  private buildStatic(): void {
    const groundY = (x: number, z: number): number => this.world.getGroundHeight(x, z);
    const concrete = new GeoBuilder();
    const painted = new GeoBuilder();
    const metal = new GeoBuilder();

    const hall = (
      def: IndustryBuildingDef,
      idPrefix: string,
      options: { doorGap: number; openSouth: boolean; pillarStep: number },
    ): void => {
      const x0 = def.x - def.w / 2;
      const x1 = def.x + def.w / 2;
      const z0 = def.z - def.d / 2;
      const z1 = def.z + def.d / 2;
      const base = groundY(def.x, def.z);
      const wallT = 0.6;
      const wallH = def.h;
      const wallColor = def.color;
      const trim = 0x4f5459;
      const doorHalf = options.doorGap / 2;
      // Nordwand
      concrete.addBox(def.x, base + wallH / 2, z0 + wallT / 2, def.w, wallH, wallT, wallColor);
      this.addCollider(`${idPrefix}-north`, x0, x1, z0, z0 + wallT, base + wallH);
      // Seitenwände
      concrete.addBox(x0 + wallT / 2, base + wallH / 2, def.z, wallT, wallH, def.d, wallColor);
      concrete.addBox(x1 - wallT / 2, base + wallH / 2, def.z, wallT, wallH, def.d, wallColor);
      this.addCollider(`${idPrefix}-west`, x0, x0 + wallT, z0, z1, base + wallH);
      this.addCollider(`${idPrefix}-east`, x1 - wallT, x1, z0, z1, base + wallH);
      // Südwand: bei offener Halle nur Stützen, sonst Wand links/rechts neben dem Tor.
      if (options.openSouth) {
        for (let x = x0 + 1.5; x <= x1 - 1.5 + 0.01; x += options.pillarStep) {
          concrete.addBox(x, base + wallH / 2, z1 - 0.35, 0.7, wallH, 0.7, trim);
          this.addCollider(`${idPrefix}-pillar-${Math.round(x)}`, x - 0.45, x + 0.45, z1 - 0.8, z1, base + wallH, 'prop');
        }
      } else {
        const leftW = def.w / 2 - doorHalf;
        concrete.addBox(x0 + leftW / 2, base + wallH / 2, z1 - wallT / 2, leftW, wallH, wallT, wallColor);
        concrete.addBox(x1 - leftW / 2, base + wallH / 2, z1 - wallT / 2, leftW, wallH, wallT, wallColor);
        this.addCollider(`${idPrefix}-south-w`, x0, def.x - doorHalf, z1 - wallT, z1, base + wallH);
        this.addCollider(`${idPrefix}-south-e`, def.x + doorHalf, x1, z1 - wallT, z1, base + wallH);
        // Torkranz (gelb/schwarz)
        painted.addBox(def.x, base + wallH - 0.3, z1 - wallT / 2, def.doorWidth + 0.8, 0.5, wallT + 0.14, 0xe8b23a);
        painted.addBox(def.x - doorHalf - 0.35, base + wallH / 2, z1 - wallT / 2, 0.5, wallH, wallT + 0.12, 0x2b3037);
        painted.addBox(def.x + doorHalf + 0.35, base + wallH / 2, z1 - wallT / 2, 0.5, wallH, wallT + 0.12, 0x2b3037);
      }
      // Dach
      concrete.addBox(def.x, base + wallH + 0.25, def.z, def.w + 0.8, 0.5, def.d + 0.8, 0x5c6168);
      // Lichtband / Oberlichter
      painted.addBox(def.x, base + wallH + 0.56, def.z, def.w * 0.6, 0.12, 2.4, 0x9fc8dc);
      // Bodenmarkierung im Torbereich
      painted.addGroundQuad(def.x, z1 + 2.2, options.doorGap + 2, 3.4, base + 0.02, 0xd9b23a);
    };

    // Fabrikhalle
    hall(FABRIK, 'fabrik', { doorGap: FABRIK.doorWidth, openSouth: false, pillarStep: 8 });
    // Maschinen
    for (const machine of FABRIK_MACHINES) {
      const base = groundY(machine.x, machine.z);
      metal.addBox(machine.x, base + machine.h / 2, machine.z, machine.w, machine.h, machine.d, machine.color);
      metal.addBox(machine.x, base + machine.h + 0.22, machine.z, machine.w * 0.7, 0.44, machine.d * 0.7, 0x5b6772);
      painted.addBox(machine.x, base + 1.1, machine.z + machine.d / 2 + 0.03, machine.w * 0.55, 0.7, 0.08, 0xe8b23a);
      this.addCollider(`${machine.id}`, machine.x - machine.w / 2, machine.x + machine.w / 2, machine.z - machine.d / 2, machine.z + machine.d / 2, base + machine.h, 'prop');
    }
    // Förderband + Stützen
    {
      const base = groundY(defMidX(FOERDERBAND.x0, FOERDERBAND.x1), FOERDERBAND.z);
      const len = FOERDERBAND.x1 - FOERDERBAND.x0;
      const cx = defMidX(FOERDERBAND.x0, FOERDERBAND.x1);
      metal.addBox(cx, base + FOERDERBAND.height, FOERDERBAND.z, len, 0.22, FOERDERBAND.width, 0x3b4248);
      painted.addBox(cx, base + FOERDERBAND.height + 0.14, FOERDERBAND.z, len - 0.4, 0.06, FOERDERBAND.width - 0.35, 0x1e2226);
      for (let x = FOERDERBAND.x0 + 1; x <= FOERDERBAND.x1 - 0.5; x += 4.5) {
        metal.addBox(x, base + FOERDERBAND.height / 2, FOERDERBAND.z, 0.22, FOERDERBAND.height, FOERDERBAND.width * 0.8, 0x4a5158);
      }
      this.addCollider('foerderband', FOERDERBAND.x0, FOERDERBAND.x1, FOERDERBAND.z - FOERDERBAND.width / 2 - 0.1, FOERDERBAND.z + FOERDERBAND.width / 2 + 0.1, base + FOERDERBAND.height + 0.2, 'prop');
    }
    // Schornsteine
    for (let i = 0; i < FABRIK_CHIMNEYS.length; i += 1) {
      const c = FABRIK_CHIMNEYS[i]!;
      const base = groundY(c.x, c.z);
      concrete.addCylinder(c.x, base, c.z, 1.05, 0.8, c.height, 10, 0x6c625a, 4, false);
      concrete.addCylinder(c.x, base + c.height, c.z, 0.95, 0.95, 0.5, 10, 0x2c3036, 4, true);
      painted.addBox(c.x, base + c.height * 0.72, c.z, 1.9, 0.8, 1.9, 0xb54a3a);
      this.addCollider(`schornstein-${i}`, c.x - 1.1, c.x + 1.1, c.z - 1.1, c.z + 1.1, base + c.height, 'building');
    }

    // Lagerhalle A: offen und leer (nur Stützen + Rück-/Seitenwände)
    hall(LAGER_A, 'lager-a', { doorGap: LAGER_A.w, openSouth: true, pillarStep: 11.5 });
    // Lagerhalle B: mit Kisten
    hall(LAGER_B, 'lager-b', { doorGap: LAGER_B.doorWidth, openSouth: false, pillarStep: 8 });
    for (let i = 0; i < LAGER_B_CRATES.length; i += 1) {
      const c = LAGER_B_CRATES[i]!;
      const base = groundY(c.x, c.z);
      for (let level = 0; level < c.stack; level += 1) {
        const w = 1.5 - level * 0.08;
        const cx = c.x + (level % 2 === 0 ? -0.12 : 0.14);
        const cz = c.z + (level % 2 === 0 ? 0.08 : -0.1);
        concrete.addBox(cx, base + 0.55 + level * 1.1, cz, w, 1.1, w, level % 2 === 0 ? 0xa47c4a : 0x8e6c40);
        painted.addBox(cx, base + 0.55 + level * 1.1, cz, w + 0.04, 0.12, w + 0.04, 0x5f4a2c);
      }
      this.addCollider(`kiste-${i}`, c.x - 0.9, c.x + 0.9, c.z - 0.9, c.z + 0.9, base + c.stack * 1.1, 'prop');
    }

    // Bürocontainer
    {
      const b = BUERO_CONTAINER;
      const base = groundY(b.x, b.z);
      metal.addBox(b.x, base + b.h / 2, b.z, b.w, b.h, b.d, 0xd9dde0);
      painted.addBox(b.x, base + b.h + 0.12, b.z, b.w + 0.3, 0.24, b.d + 0.3, 0x8d99a4);
      for (let i = 0; i < 3; i += 1) {
        painted.addBox(b.x - 3 + i * 2.6, base + 1.8, b.z + b.d / 2 + 0.04, 1.7, 1.0, 0.08, 0x6fb8e0);
      }
      painted.addBox(b.x + 3.4, base + 1.05, b.z + b.d / 2 + 0.05, 0.9, 2.0, 0.1, 0x3f4a55);
      this.addCollider('buero', b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, base + b.h, 'building');
    }

    // Werksparkplatz: Markierungen + Transporter/LKW
    for (let rowZ = 354; rowZ <= 388; rowZ += 6) {
      for (let x = 500; x <= 542; x += 3.2) {
        painted.addGroundQuad(x, rowZ + 2.5, 0.14, 5, groundY(x, rowZ) + 0.025, 0xf1f0e6);
      }
    }
    for (const v of PARKPLATZ_VEHICLES) {
      const base = groundY(v.x, v.z);
      const isTruck = v.kind === 'truck';
      const L = isTruck ? 10 : 5.2;
      const W = isTruck ? 2.6 : 2.2;
      const H = isTruck ? 3.4 : 2.4;
      const bodyColor = isTruck ? 0x3f6a8a : 0xb8bcc0;
      const cabColor = isTruck ? 0xd0d4d8 : 0x9aa2aa;
      const cos = Math.cos(v.yaw);
      const sin = Math.sin(v.yaw);
      // Aufbau + Fahrerhaus (längs in Z)
      concrete.addBox(v.x, base + H * 0.62, v.z - (isTruck ? 1.6 : 0.4), W, H * 0.76, L * (isTruck ? 0.7 : 0.62), bodyColor, v.yaw);
      concrete.addBox(v.x + sin * (L * 0.3), base + H * 0.42, v.z + cos * (L * 0.3), W * 0.92, H * 0.62, L * 0.3, cabColor, v.yaw);
      painted.addBox(v.x + sin * (L * 0.3005), base + H * 0.55, v.z + cos * (L * 0.3005), W * 0.72, H * 0.2, 0.08, 0x2b3a46, v.yaw);
      metal.addBox(v.x, base + 0.42, v.z, W * 0.95, 0.82, L * 0.94, 0x22262a, v.yaw);
      const hw = Math.abs(cos) * W * 0.5 + Math.abs(sin) * L * 0.5;
      const hd = Math.abs(sin) * W * 0.5 + Math.abs(cos) * L * 0.5;
      this.addCollider(`park-${v.id}`, v.x - hw, v.x + hw, v.z - hd, v.z + hd, base + H, 'prop');
    }

    // Containerhof: Containerstapel + Kletterstufen
    for (let i = 0; i < CONTAINER_STACKS.length; i += 1) {
      const c = CONTAINER_STACKS[i]!;
      const base = groundY(c.x, c.z);
      for (let level = 0; level < c.stack; level += 1) {
        const y = base + 1.3 + level * 2.64;
        metal.addBox(c.x, y, c.z, 6.1, 2.6, 2.5, c.color, c.yaw);
        // Riffelung / Türen andeuten
        painted.addBox(c.x, y, c.z + 1.27, 5.7, 2.2, 0.06, 0x1e2428);
        concrete.addBox(c.x, y + 1.34, c.z, 6.2, 0.12, 2.6, 0x30363c, c.yaw);
      }
      this.addCollider(`container-${i}`, c.x - 3.05, c.x + 3.05, c.z - 1.25, c.z + 1.25, base + c.stack * 2.6, 'prop');
    }
    for (let i = 0; i < CONTAINER_STEPS.length; i += 1) {
      const s = CONTAINER_STEPS[i]!;
      const base = groundY(s.x, s.z);
      concrete.addBox(s.x, base + s.top / 2, s.z, s.w, s.top, s.d, 0x8a6a44);
      painted.addBox(s.x, base + s.top + 0.03, s.z, s.w + 0.06, 0.06, s.d + 0.06, 0xb8935a);
      this.addCollider(`kletterstufe-${i}`, s.x - s.w / 2, s.x + s.w / 2, s.z - s.d / 2, s.z + s.d / 2, base + s.top, 'prop');
    }
    // Kräne: feste Portale (Trolley/Haken entstehen dynamisch).
    for (let i = 0; i < CONTAINER_CRANES.length; i += 1) {
      const crane = CONTAINER_CRANES[i]!;
      const base = groundY((crane.x0 + crane.x1) / 2, crane.z);
      const midX = (crane.x0 + crane.x1) / 2;
      const span = crane.x1 - crane.x0 + 4;
      // Laufschienen am Boden
      painted.addBox(midX, base + 0.08, crane.z, span, 0.16, 0.5, 0x6f747a);
      for (const legX of [crane.x0 - 1.2, crane.x1 + 1.2]) {
        metal.addBox(legX, base + 5.4, crane.z, 0.7, 10.8, 0.7, CRANE_STEEL);
        metal.addBox(legX, base + 10.9, crane.z, 0.9, 0.6, 4.2, CRANE_STEEL);
        this.addCollider(`kran-${i}-bein-${Math.round(legX)}`, legX - 0.5, legX + 0.5, crane.z - 2.2, crane.z + 2.2, base + 10.8, 'prop');
      }
      painted.addBox(midX, base + 10.7, crane.z, span, 0.75, 0.9, CRANE_STEEL);
      painted.addBox(midX, base + 11.25, crane.z, span * 0.5, 0.24, 2.2, 0x8d99a4);
    }

    // Tanklager: Tanks + Zaun mit Tor auf der Westseite
    for (let i = 0; i < TANKLAGER_TANKS.length; i += 1) {
      const t = TANKLAGER_TANKS[i]!;
      const base = groundY(t.x, t.z);
      metal.addCylinder(t.x, base, t.z, t.r, t.r, t.h, 14, 0xd7d2c2, 4, true);
      concrete.addCylinder(t.x, base + t.h, t.z, t.r * 0.8, 0.5, 0.9, 14, 0xb0aa98, 4, true);
      painted.addBox(t.x, base + t.h * 0.62, t.z, t.r * 2 + 0.06, 0.5, 0.5, 0xc85a3a);
      painted.addGroundQuad(t.x, t.z + t.r + 0.9, 2.2, 1.2, base + 0.03, 0xe8b23a);
      this.addCollider(`tank-${i}`, t.x - t.r, t.x + t.r, t.z - t.r, t.z + t.r, base + t.h + 0.9, 'building');
    }
    {
      const f = TANKLAGER_FENCE;
      const base = groundY((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2);
      const fenceH = 2.2;
      const segments: [number, number, number, number, string][] = [
        [f.x0, f.z0, f.x1, f.z0, 'nord'],
        [f.x0, f.z1, f.x1, f.z1, 'sued'],
        [f.x1, f.z0, f.x1, f.z1, 'ost'],
        [f.x0, f.z0, f.x0, f.gateZ0, 'west-nord'],
        [f.x0, f.gateZ1, f.x0, f.z1, 'west-sued'],
      ];
      for (const [ax, az, bx, bz, name] of segments) {
        const minX = Math.min(ax, bx) - 0.15;
        const maxX = Math.max(ax, bx) + 0.15;
        const minZ = Math.min(az, bz) - 0.15;
        const maxZ = Math.max(az, bz) + 0.15;
        const cx = (minX + maxX) / 2;
        const cz = (minZ + maxZ) / 2;
        metal.addBox(cx, base + fenceH / 2, cz, maxX - minX, fenceH, maxZ - minZ, 0x9aa3ad);
        painted.addBox(cx, base + fenceH, cz, maxX - minX + 0.1, 0.16, maxZ - minZ + 0.1, 0xe8b23a);
        this.addCollider(`tankzaun-${name}`, minX, maxX, minZ, maxZ, base + fenceH, 'wall');
      }
      // Warntafel am Tor
      painted.addBox(f.x0 - 0.2, base + 2.2, (f.gateZ0 + f.gateZ1) / 2, 0.15, 0.8, 2.6, 0xe8b23a);
      painted.addGroundQuad((f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2, f.x1 - f.x0 - 4, f.z1 - f.z0 - 4, base + 0.015, 0x6a6a62);
    }

    // Schrottplatz: Schrotthaufen + Zaun am Rand
    for (let i = 0; i < SCHROTT_PILES.length; i += 1) {
      const p = SCHROTT_PILES[i]!;
      const base = groundY(p.x, p.z);
      const layers = 4;
      for (let l = 0; l < layers; l += 1) {
        const f = 1 - l / (layers + 0.6);
        const y = base + (p.h * (l + 0.5)) / layers;
        concrete.addBox(p.x + (l % 2 === 0 ? -0.5 : 0.6), y, p.z + ((l + i) % 2 === 0 ? 0.4 : -0.5), p.w * f, p.h / layers, p.d * f, p.color, (i % 3) * 0.22);
      }
      // Schrottteile (Reifen / Rohre)
      metal.addBox(p.x + p.w * 0.2, base + p.h + 0.15, p.z, 2.4, 0.3, 1.0, 0x2c3036, 0.5 + i);
      painted.addBox(p.x - p.w * 0.2, base + p.h * 0.75, p.z + 0.6, 1.6, 0.5, 1.6, 0xb5522e, i);
      this.addCollider(`schrott-${i}`, p.x - p.w / 2, p.x + p.w / 2, p.z - p.d / 2, p.z + p.d / 2, base + p.h + 0.3, 'prop');
    }
    // Zaun am Schrottrand (Südseite Block 14,16)
    {
      const base = groundY(360, 545);
      metal.addBox(360, base + 1.1, 546, 59, 2.2, 0.18, 0x8d99a4);
      painted.addBox(360, base + 2.2, 546, 59, 0.16, 0.22, 0xe8b23a);
      this.addCollider('schrottzaun-sued', 330.4, 389.6, 545.9, 546.2, base + 2.2, 'wall');
    }

    // Ladehof: Rampe (Drop-Zone) + Kistenstapel
    {
      const d = LADEHOF.drop;
      const base = groundY(d.x, d.z);
      concrete.addBox(d.x, base + d.h / 2, d.z, d.w, d.h, d.d, 0x8d99a4);
      painted.addBox(d.x, base + d.h + 0.03, d.z, d.w + 0.1, 0.06, d.d + 0.1, 0xe8b23a);
      painted.addGroundQuad(d.x, d.z + d.d / 2 + 2.4, d.w, 3.2, base + 0.02, 0x3f8a5a);
      this.addCollider('laderampe', d.x - d.w / 2, d.x + d.w / 2, d.z - d.d / 2, d.z + d.d / 2, base + d.h, 'prop');
    }
    for (let i = 0; i < LADEHOF.crates.length; i += 1) {
      const c = LADEHOF.crates[i]!;
      const base = groundY(c.x, c.z);
      concrete.addBox(c.x, base + 0.62, c.z, 1.6, 1.24, 1.6, 0xa47c4a);
      painted.addBox(c.x, base + 0.62, c.z, 1.64, 0.14, 1.64, 0x5f4a2c);
      painted.addBox(c.x, base + 1.26, c.z, 1.7, 0.08, 0.3, 0xd9b23a);
      this.addCollider(`ladehof-kiste-${i}`, c.x - 0.9, c.x + 0.9, c.z - 0.9, c.z + 0.9, base + 1.24, 'prop');
    }
    // Gelbe Fahrspur im Ladehof
    painted.addGroundQuad(438, 520, 2.8, 34, groundY(438, 520) + 0.02, 0xd9b23a);

    // Eigene Materialien (Vertex-Farben, billig, keine Texturen).
    const concreteMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05 });
    const paintedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 });
    const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
    this.materials.push(concreteMat, paintedMat, metalMat);
    this.finishBuilder(concrete, concreteMat, 'industry-concrete');
    this.finishBuilder(painted, paintedMat, 'industry-painted');
    this.finishBuilder(metal, metalMat, 'industry-metal');

    // Beleuchtungs-Akzente (nächtliche Notlichter, nur Darstellung).
    const lamps = new GeoBuilder();
    for (const p of [[TANKLAGER_FENCE.x0 - 2, TANKLAGER_FENCE.z0 - 2], [FABRIK.x, FABRIK.z + FABRIK.d / 2 + 3], [LAGER_B.x + LAGER_B.w / 2 + 3, LAGER_B.z], [432, 440]]) {
      const [lx, lz] = p as [number, number];
      const base = groundY(lx, lz);
      lamps.addCylinder(lx, base, lz, 0.12, 0.12, 5, 6, 0x2c3036, 0, true);
      lamps.addBox(lx, base + 5.05, lz, 0.7, 0.18, 0.4, 0xffd88a);
    }
    const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.materials.push(lampMat);
    this.finishBuilder(lamps, lampMat, 'industry-lamps');
  }

  private buildDynamic(): void {
    // Rauch.
    const smokeGeo = new THREE.SphereGeometry(1, 6, 5);
    const smokeMat = new THREE.MeshBasicMaterial({ color: 0xc4c8cb, transparent: true, opacity: 0.34, depthWrite: false });
    this.geometries.push(smokeGeo);
    this.materials.push(smokeMat);
    const smoke = new THREE.InstancedMesh(smokeGeo, smokeMat, 16);
    smoke.frustumCulled = false;
    smoke.name = 'industry-smoke';
    this.smoke = smoke;
    this.root.add(smoke);

    // Kran-Trolleys.
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.geometries.push(boxGeo);
    const trolleyMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.6, metalness: 0.3 });
    const cableMat = new THREE.MeshBasicMaterial({ color: 0x22262a });
    this.materials.push(trolleyMat, cableMat);
    for (let i = 0; i < CONTAINER_CRANES.length; i += 1) {
      const group = new THREE.Group();
      group.name = `industry-crane-${i}`;
      const trolley = new THREE.Mesh(boxGeo, trolleyMat);
      trolley.scale.set(2.0, 0.9, 2.2);
      trolley.position.y = 10.1;
      const cable = new THREE.Mesh(boxGeo, cableMat);
      cable.scale.set(0.12, 4, 0.12);
      cable.position.y = 6;
      const container = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: i === 0 ? 0xb5522e : 0x2e6f8a, roughness: 0.7 }));
      this.materials.push(container.material as THREE.Material);
      container.scale.set(4.2, 2.3, 2.2);
      container.position.y = 2.4;
      group.add(trolley, cable, container);
      this.root.add(group);
      this.craneTrolleys.push({ group, cable, container, index: i });
    }

    // Shared worker/guard geometry.
    const bodyGeo = new THREE.BoxGeometry(0.56, 1.02, 0.34);
    const headGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
    const legsGeo = new THREE.BoxGeometry(0.46, 0.72, 0.3);
    this.markerGeometries.push(bodyGeo, headGeo, legsGeo);
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf0c232, roughness: 0.7 });
    this.materials.push(helmetMat);
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a77c, roughness: 0.8 });
    this.materials.push(skinMat);
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f242a, roughness: 0.8 });
    this.materials.push(darkMat);
    const workerMats = WORKER_COLORS.map((c) => {
      const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
      this.materials.push(m);
      return m;
    });
    const makeWorker = (mat: THREE.Material): THREE.Group => {
      const g = new THREE.Group();
      const legs = new THREE.Mesh(legsGeo, darkMat);
      legs.position.y = 0.36;
      const body = new THREE.Mesh(bodyGeo, mat);
      body.position.y = 1.24;
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 1.95;
      const helmet = new THREE.Mesh(headGeo, helmetMat);
      helmet.scale.set(1.08, 0.62, 1.08);
      helmet.position.y = 2.16;
      g.add(legs, body, head, helmet);
      g.visible = false;
      return g;
    };
    for (let i = 0; i < 10; i += 1) {
      const g = makeWorker(workerMats[i % workerMats.length]!);
      this.root.add(g);
      this.workerGroups.push(g);
    }
    for (let i = 0; i < 3; i += 1) {
      const g = makeWorker(workerMats[(i + 2) % workerMats.length]!);
      this.root.add(g);
      this.dayWorkerGroups.push(g);
    }
    const guardMats = GUARD_PATROLS.map((p) => {
      const m = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.9 });
      this.materials.push(m);
      return m;
    });
    for (let i = 0; i < GUARD_PATROLS.length; i += 1) {
      const g = makeWorker(guardMats[i]!);
      // Wache: dunkle Kappe statt gelbem Helm
      const parts = g.children;
      const helmet = parts[3] as THREE.Mesh | undefined;
      if (helmet) helmet.material = darkMat;
      this.root.add(g);
      this.guardGroups.push(g);
    }
  }

  private buildYardForklift(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'yardForklift';
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.geometries.push(boxGeo);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe0a52e, roughness: 0.65, metalness: 0.2 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.7 });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xa47c4a, roughness: 0.85 });
    this.materials.push(bodyMat, darkMat, crateMat);
    const body = new THREE.Mesh(boxGeo, bodyMat);
    body.scale.set(1.6, 1.0, 2.4);
    body.position.y = 0.75;
    const mast = new THREE.Mesh(boxGeo, darkMat);
    mast.scale.set(0.18, 2.2, 0.18);
    mast.position.set(-0.5, 1.4, 1.35);
    const mast2 = mast.clone();
    mast2.position.x = 0.5;
    const fork = new THREE.Mesh(boxGeo, darkMat);
    fork.scale.set(1.2, 0.1, 1.0);
    fork.position.set(0, 0.42, 1.8);
    const crate = new THREE.Mesh(boxGeo, crateMat);
    crate.name = 'yardForkliftCrate';
    crate.scale.set(1.3, 1.2, 1.3);
    crate.position.set(0, 1.1, 1.9);
    crate.visible = false;
    const roof = new THREE.Mesh(boxGeo, darkMat);
    roof.scale.set(1.4, 0.1, 1.4);
    roof.position.y = 2.05;
    const seat = new THREE.Mesh(boxGeo, darkMat);
    seat.scale.set(0.7, 0.7, 0.7);
    seat.position.set(0, 1.45, -0.35);
    group.add(body, mast, mast2, fork, crate, roof, seat);
    return group;
  }

  // ------------------------------------------------------------ Aufräumen

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelEngines();
    this.activeId = null;
    this.hintEl.remove();
    this.panelEl.remove();
    this.settleEl.remove();
    this.world.colliders.removeByOwner('industrie');
    this.root.removeFromParent();
    this.root.clear();
    this.targetGroup.removeFromParent();
    for (const marker of this.startMarkers) marker.group.removeFromParent();
    for (const g of [...this.workerGroups, ...this.dayWorkerGroups, ...this.guardGroups]) g.removeFromParent();
    for (const geo of [...this.geometries, ...this.markerGeometries]) geo.dispose();
    for (const mat of [...this.materials, ...this.markerMaterials, this.targetMaterial, this.targetBeamMaterial]) mat.dispose();
    this.workerGroups.length = 0;
    this.dayWorkerGroups.length = 0;
    this.guardGroups.length = 0;
    this.startMarkers.length = 0;
    this.craneTrolleys.length = 0;
    this.colliderIds.length = 0;
    this.smoke = null;
  }
}

function formatIndustryTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function defMidX(a: number, b: number): number {
  return (a + b) / 2;
}

