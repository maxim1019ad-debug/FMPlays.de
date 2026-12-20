import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import type { DamageInfo, DamageTarget } from '../player/targets.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { PoliceSystem } from '../police/PoliceSystem.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { World } from '../world/index.ts';
import {
  HEIST_CREW_DEFS,
  HEIST_CREW_IDS,
  HEIST_DEFS,
  HEIST_ENTRY_KINDS,
  HEIST_ENTRY_MODS,
  HEIST_GUARD_ATTACK_INTERVAL_SEC,
  HEIST_GUARD_ATTACK_RANGE,
  HEIST_GUARD_DAMAGE,
  HEIST_GUARD_HEALTH,
  HEIST_GUARD_HIT_CHANCE,
  HEIST_GUARD_RUN_SPEED,
  HEIST_IDS,
  HEIST_INTERACT_RADIUS,
  HEIST_PREP_DEFS,
  HEIST_PREP_IDS,
  applyHeistResult,
  guardLayoutFor,
  heistById,
  heistCooldownDaysLeft,
  heistEntryLabel,
  heistStarsForHeat,
  isHeistAvailable,
  isHeistCrewId,
  isHeistEntryKind,
  isHeistId,
  isHeistPrepId,
  type HeistCrewId,
  type HeistDef,
  type HeistEntryKind,
  type HeistId,
  type HeistPrepId,
} from './heistData.ts';
import {
  beginPrep,
  buyPrep,
  createHeistSession,
  failHeist,
  heistObjective,
  heistStatusLine,
  planSetEntry,
  planToggleCrew,
  tickHeist,
  triggerAlarm,
  guardDefeated,
  type HeistEvent,
  type HeistResult,
  type HeistSession,
} from './heistEngine.ts';
import './heists.css';

export interface HeistMapMarker {
  x: number;
  z: number;
  color: string;
  label: string;
}

export interface HeistsSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  world: World;
  getPlayTimeSec: () => number;
  getDay: () => number;
  isPaused: () => boolean;
  isInside: () => boolean;
  isBusy: () => boolean;
  /** Story-/Missionsaufgaben aktiv? Heists laufen nur im freien Spiel (keine Polizei in Story-Missionen). */
  isMissionActive: () => boolean;
  lowQuality: boolean;
  onMapMarkers: (markers: readonly HeistMapMarker[]) => void;
  onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;
  onPhoneRefresh: () => void;
  /** Erfolgreich abgeschlossener Heist (additiv, v9.0: Tagesaufgaben). */
  onCompleted?: (id: HeistId, result: HeistResult) => void;
}

interface GuardRuntime {
  id: string;
  mesh: THREE.Group;
  x: number;
  z: number;
  heading: number;
  health: number;
  alive: boolean;
  target: DamageTarget;
  unregister: () => void;
  attackTimer: number;
  phase: number;
}

interface HintAction {
  type: 'table' | 'prep';
  heistId: HeistId;
  prepId?: HeistPrepId;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatStars(stars: number): string {
  return stars <= 0 ? 'keine Sterne' : `${stars}★`;
}

/**
 * Raubüberfälle mit Planung (v7.4): Planungstische in der Welt, Planungs-Overlay
 * (Zugang, Crew, Vorbereitung), Durchführung mit Wachen und Alarm-Zeitfenster,
 * Beute, Flucht mit Fahndung und Versteck. Nutzt vorhandene Systeme (TargetRegistry,
 * Polizei-Fahndung, Save, Audio, Fahrzeuge) – kein Backend.
 */
export class HeistsSystem {
  private readonly scene: THREE.Scene;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly audio: AudioEngine;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly world: World;
  private readonly getPlayTimeSec: () => number;
  private readonly getDay: () => number;
  private readonly isPaused: () => boolean;
  private readonly isInside: () => boolean;
  private readonly isBusy: () => boolean;
  private readonly isMissionActive: () => boolean;
  private readonly lowQuality: boolean;
  private readonly onMapMarkers: (markers: readonly HeistMapMarker[]) => void;
  private readonly onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;
  private readonly onPhoneRefresh: () => void;
  private readonly onCompleted?: (id: HeistId, result: HeistResult) => void;

  private session: HeistSession | null = null;
  private sessionDef: HeistDef | null = null;
  private appliedHeat = 0;
  private readonly guards = new Map<string, GuardRuntime>();
  private readonly crewFigures: Array<{ mesh: THREE.Group; kind: HeistCrewId; homeX: number; homeZ: number }> = [];

  private readonly propGroup = new THREE.Group();
  private readonly lootMesh = new THREE.Group();
  private readonly lootMat: THREE.MeshStandardMaterial;
  private readonly lootLidMat: THREE.MeshStandardMaterial;

  private readonly bodyGeo: THREE.CapsuleGeometry;
  private readonly headGeo: THREE.SphereGeometry;
  private readonly capGeo: THREE.CylinderGeometry;
  private readonly bandGeo: THREE.BoxGeometry;
  private readonly gunGeo: THREE.BoxGeometry;
  private readonly guardMats: { jacket: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial; pants: THREE.MeshStandardMaterial; cap: THREE.MeshStandardMaterial };
  private readonly crewMats: { jacket: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial; pants: THREE.MeshStandardMaterial; cap: THREE.MeshStandardMaterial };
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly gunMat: THREE.MeshStandardMaterial;

  // DOM
  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelTitleEl: HTMLSpanElement;
  private readonly panelTimerEl: HTMLSpanElement;
  private readonly panelMsgEl: HTMLDivElement;
  private readonly planEl: HTMLDivElement;
  private readonly planTitleEl: HTMLDivElement;
  private readonly planSubEl: HTMLDivElement;
  private readonly planEntryBtns = new Map<HeistEntryKind, HTMLButtonElement>();
  private readonly planCrewBtns = new Map<HeistCrewId, HTMLButtonElement>();
  private readonly planInfoEl: HTMLDivElement;
  private readonly planErrorEl: HTMLDivElement;
  private readonly planGoBtn: HTMLButtonElement;

  private hintAction: HintAction | null = null;
  private hintSignature = '';
  private panelSignature = '';
  private lastMapTargetKey = 'force';
  private syncTimer = 0;
  private elapsed = 0;
  private nextSeq = 1;
  private planError = '';
  private resultNote = '';
  private resultNoteUntil = 0;
  private disposed = false;

  constructor(options: HeistsSystemOptions) {
    this.scene = options.scene;
    this.bus = options.bus;
    this.input = options.input;
    this.audio = options.audio;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.world = options.world;
    this.getPlayTimeSec = options.getPlayTimeSec;
    this.getDay = options.getDay;
    this.isPaused = options.isPaused;
    this.isInside = options.isInside;
    this.isBusy = options.isBusy;
    this.isMissionActive = options.isMissionActive;
    this.lowQuality = options.lowQuality;
    this.onMapMarkers = options.onMapMarkers;
    this.onMapTarget = options.onMapTarget;
    this.onPhoneRefresh = options.onPhoneRefresh;
    this.onCompleted = options.onCompleted;

    // Geteilte Geometrien/Materialien (sparsam für Handy-FPS).
    this.bodyGeo = new THREE.CapsuleGeometry(0.34, 0.62, 4, 8);
    this.headGeo = new THREE.SphereGeometry(0.22, 10, 8);
    this.capGeo = new THREE.CylinderGeometry(0.2, 0.24, 0.16, 10);
    this.bandGeo = new THREE.BoxGeometry(0.5, 0.12, 0.14);
    this.gunGeo = new THREE.BoxGeometry(0.1, 0.12, 0.5);
    this.skinMat = new THREE.MeshStandardMaterial({ color: 0xc99772, roughness: 0.8 });
    this.gunMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.5, metalness: 0.5 });
    const mat = (color: number, emissive = 0, emissiveIntensity = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.75, emissive, emissiveIntensity });
    this.guardMats = {
      jacket: mat(0x2b3f63, 0x163058, this.lowQuality ? 0.1 : 0.25),
      accent: mat(0xffd23f, 0xffd23f, 0.35),
      pants: mat(0x1a1d26),
      cap: mat(0x162338),
    };
    this.crewMats = {
      jacket: mat(0x1e6f68, 0x1e6f68, this.lowQuality ? 0.1 : 0.22),
      accent: mat(0x7ff7e0, 0x7ff7e0, 0.35),
      pants: mat(0x17323a),
      cap: mat(0x102a2c),
    };
    this.lootMat = new THREE.MeshStandardMaterial({
      color: 0x3a2d16,
      roughness: 0.5,
      metalness: 0.4,
      emissive: 0xffd27a,
      emissiveIntensity: this.lowQuality ? 0.25 : 0.45,
    });
    this.lootLidMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, roughness: 0.35, metalness: 0.6 });

    this.buildStaticProps();
    this.buildLootMesh();

    // DOM: Hinweis-Button
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-heists-hint';
    this.hintEl.hidden = true;
    this.hintEl.dataset.heistsHint = '1';
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.runHintAction();
    });
    options.root.appendChild(this.hintEl);

    // DOM: Status-Panel
    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-heists-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-heists-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-heists-panel__title';
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-heists-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl);
    this.panelMsgEl = document.createElement('div');
    this.panelMsgEl.className = 'wg-heists-panel__msg';
    this.panelEl.append(head, this.panelMsgEl);
    options.root.appendChild(this.panelEl);

    // DOM: Planungs-Overlay
    this.planEl = document.createElement('div');
    this.planEl.className = 'wg-heists-plan';
    this.planEl.hidden = true;
    const card = document.createElement('div');
    card.className = 'wg-heists-plan__card';
    this.planTitleEl = document.createElement('div');
    this.planTitleEl.className = 'wg-heists-plan__title';
    this.planSubEl = document.createElement('div');
    this.planSubEl.className = 'wg-heists-plan__sub';
    card.append(this.planTitleEl, this.planSubEl);

    const entryLabel = document.createElement('div');
    entryLabel.className = 'wg-heists-plan__section';
    entryLabel.textContent = 'Zugang wählen';
    card.append(entryLabel);
    const entryRow = document.createElement('div');
    entryRow.className = 'wg-heists-plan__row';
    for (const kind of HEIST_ENTRY_KINDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-heists-plan__btn';
      btn.dataset.heistEntry = kind;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!this.session) return;
        planSetEntry(this.session, kind);
        this.planError = '';
        this.renderPlanPanel();
        this.audio.playUiClick(640);
      });
      this.planEntryBtns.set(kind, btn);
      entryRow.append(btn);
    }
    card.append(entryRow);

    const crewLabel = document.createElement('div');
    crewLabel.className = 'wg-heists-plan__section';
    crewLabel.textContent = 'Crew anrufen (vorher)';
    card.append(crewLabel);
    const crewRow = document.createElement('div');
    crewRow.className = 'wg-heists-plan__row';
    for (const id of HEIST_CREW_IDS) {
      const def = HEIST_CREW_DEFS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-heists-plan__btn';
      btn.dataset.heistCrew = id;
      btn.innerHTML = `${def.roleLabel}<br>${def.name}<small>${def.fee} $ · anrufen</small>`;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!this.session) return;
        planToggleCrew(this.session, id);
        this.planError = '';
        this.renderPlanPanel();
        this.audio.playUiClick(720);
      });
      this.planCrewBtns.set(id, btn);
      crewRow.append(btn);
    }
    card.append(crewRow);

    this.planInfoEl = document.createElement('div');
    this.planInfoEl.className = 'wg-heists-plan__info';
    card.append(this.planInfoEl);

    this.planErrorEl = document.createElement('div');
    this.planErrorEl.className = 'wg-heists-plan__error';
    card.append(this.planErrorEl);

    const footer = document.createElement('div');
    footer.className = 'wg-heists-plan__footer';
    this.planGoBtn = document.createElement('button');
    this.planGoBtn.type = 'button';
    this.planGoBtn.className = 'wg-heists-plan__go';
    this.planGoBtn.dataset.heistGo = '1';
    this.planGoBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.confirmPlan();
    });
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'wg-heists-plan__cancel';
    cancelBtn.textContent = 'Abbrechen';
    cancelBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closePlan();
    });
    footer.append(this.planGoBtn, cancelBtn);
    card.append(footer);
    this.planEl.append(card);
    options.root.appendChild(this.planEl);

    this.syncFromSave();
  }

  // ------------------------------------------------------------ Öffentliche API

  get isPanelOpen(): boolean {
    return !this.planEl.hidden;
  }

  /** Nach Laden/Neustart: Laufzeit-Objekte entfernen, nichts aus dem Save fortsetzen (nur Zähler). */
  syncFromSave(): void {
    if (this.disposed) return;
    this.closePlan();
    this.cleanupRuntime();
    this.session = null;
    this.sessionDef = null;
    this.appliedHeat = 0;
    this.resultNote = '';
    this.resultNoteUntil = 0;
    this.hintAction = null;
    this.hintSignature = '';
    this.panelSignature = '';
    this.lastMapTargetKey = 'force';
    this.hideHint();
    this.panelEl.hidden = true;
    this.emitMarkers();
    this.updateMapTarget();
    this.onPhoneRefresh();
  }

  /** Öffnet die Planung am Tisch (auch aus Debug/Tests). */
  startPlanning(heistId: string): boolean {
    if (this.disposed) return false;
    if (!isHeistId(heistId)) return false;
    const def = heistById(heistId);
    if (!def) return false;
    if (this.session) {
      this.notify('Es läuft schon ein Heist – erst abschließen oder abbrechen.', 'info', 2600);
      return false;
    }
    if (this.isMissionActive()) {
      this.notify('Heists laufen nur im freien Spiel – beende erst die Story-Mission.', 'warning', 3200);
      return false;
    }
    const day = this.getDay();
    if (!isHeistAvailable(this.save.state.heists, def.id, day)) {
      const left = heistCooldownDaysLeft(this.save.state.heists, def.id, day);
      this.notify(`${def.name} ist noch gesperrt – wieder in ${left} Spieltag(en) möglich.`, 'info', 3200);
      return false;
    }
    this.session = createHeistSession(def, this.save.state.heists, { nowSec: this.getPlayTimeSec() });
    this.sessionDef = def;
    this.planError = '';
    this.resultNote = '';
    this.openPlan();
    this.audio.playUiClick(780);
    return true;
  }

  /** Heist abbrechen (Debug/Notfall). */
  cancelHeist(): boolean {
    if (this.disposed || !this.session || !this.sessionDef) return false;
    const def = this.sessionDef;
    if (this.session.phase === 'prep' || this.session.phase === 'execution' || this.session.phase === 'escape') {
      failHeist(this.session, def, 'Heist abgebrochen');
      this.save.updateHeists(
        applyHeistResult(this.save.state.heists, def.id, { success: false, loot: 0, heat: 0, stars: 0, clean: false }, this.getDay()),
      );
      this.save.save('auto');
      this.notify(`${def.name} abgebrochen.`, 'info', 2600);
    }
    this.closePlan();
    this.cleanupRuntime();
    this.session = null;
    this.sessionDef = null;
    this.appliedHeat = 0;
    this.hideHint();
    this.panelEl.hidden = true;
    this.lastMapTargetKey = 'force';
    this.updateMapTarget();
    this.onPhoneRefresh();
    return true;
  }

  getNavigationTarget(): { x: number; z: number; label: string } | null {
    if (this.disposed || !this.session || !this.sessionDef) return null;
    const target = heistObjective(this.session, this.sessionDef);
    if (!target) return null;
    return { ...target, label: `Heist: ${target.label}` };
  }

  getDebugState(): {
    save: { totalCompleted: number; totalFailed: number };
    active: {
      id: HeistId;
      name: string;
      phase: string;
      entry: string;
      crew: string[];
      prep: string[];
      difficulty: number;
      alarm: boolean;
      alarmReason: string | null;
      alarmWindow: number;
      windowLeft: number;
      lootTaken: boolean;
      lootProgressSec: number;
      guardsRequired: number;
      guardsDown: number;
      guardsAlive: number;
      lethalDowns: number;
      heat: number;
      objective: { x: number; z: number; label: string } | null;
      result: HeistResult | null;
    } | null;
    planOpen: boolean;
    heists: Record<HeistId, { completed: number; failed: number; lastCompletedDay: number; bestLoot: number; lastStars: number; totalEarned: number; available: boolean }>;
  } {
    const hs = this.save.state.heists;
    const day = this.getDay();
    const heists = {} as Record<
      HeistId,
      { completed: number; failed: number; lastCompletedDay: number; bestLoot: number; lastStars: number; totalEarned: number; available: boolean }
    >;
    for (const id of HEIST_IDS) {
      const rec = hs.heists[id];
      heists[id] = { ...rec, available: isHeistAvailable(hs, id, day) };
    }
    const s = this.session;
    const def = this.sessionDef;
    return {
      save: { totalCompleted: hs.totalCompleted, totalFailed: hs.totalFailed },
      active:
        s && def
          ? {
              id: s.heistId,
              name: def.name,
              phase: s.phase,
              entry: s.plan.entry,
              crew: [...s.plan.crew],
              prep: [...s.plan.prep],
              difficulty: s.difficulty,
              alarm: s.alarm,
              alarmReason: s.alarmReason,
              alarmWindow: s.alarmWindow,
              windowLeft: s.windowLeft,
              lootTaken: s.lootTaken,
              lootProgressSec: s.lootProgressSec,
              guardsRequired: s.guardsRequired,
              guardsDown: s.guardsDown,
              guardsAlive: this.guards.size,
              lethalDowns: s.lethalDowns,
              heat: s.heat,
              objective: heistObjective(s, def),
              result: s.result,
            }
          : null,
      planOpen: this.isPanelOpen,
      heists,
    };
  }

  /* ------------------------------------------------------------ Debug-Helfer */

  debugChooseEntry(entry: string): boolean {
    if (!this.session || !isHeistEntryKind(entry)) return false;
    const ok = planSetEntry(this.session, entry);
    this.renderPlanPanel();
    return ok;
  }

  debugToggleCrew(crewId: string): boolean {
    if (!this.session || !isHeistCrewId(crewId)) return false;
    const ok = planToggleCrew(this.session, crewId);
    this.renderPlanPanel();
    return ok;
  }

  debugConfirmPlan(): boolean {
    return this.confirmPlan();
  }

  debugBuyPrep(prepId: string): boolean {
    if (!this.sessionDef || !isHeistPrepId(prepId)) return false;
    return this.collectPrep(this.sessionDef, prepId);
  }

  debugTriggerAlarm(): boolean {
    if (!this.session || !this.sessionDef) return false;
    const ok = triggerAlarm(this.session, this.sessionDef, 'Debug');
    if (ok) this.handleEvents([{ type: 'alarm', reason: 'Debug' }]);
    return ok;
  }

  debugKillGuard(): boolean {
    const guard = this.guards.values().next().value as GuardRuntime | undefined;
    if (!guard || !this.session || !this.sessionDef) return false;
    this.player.targets.applyDamage(guard.target.id, HEIST_GUARD_HEALTH * 2, 'player', {
      x: guard.x,
      y: guard.target.center.y,
      z: guard.z,
    });
    return true;
  }

  debugTeleportTo(x: number, z: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (this.vehicles.active) this.vehicles.exitVehicle();
    const y = this.world.getGroundHeight(x, z);
    this.player.controller.teleport(x, y, z, 0);
    this.player.camera.setYaw(0);
    this.save.updatePlayer({ x, y, z, heading: 0 });
    return true;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    if (this.isInside()) {
      this.hideHint();
      this.panelEl.hidden = true;
      return;
    }
    if (this.isPaused()) {
      this.hideHint();
      return;
    }

    if (this.resultNoteUntil > 0 && this.elapsed >= this.resultNoteUntil) {
      this.resultNote = '';
      this.resultNoteUntil = 0;
    }

    const pose = this.playerPose();

    if (this.session && this.sessionDef) {
      const session = this.session;
      const def = this.sessionDef;
      if (this.isMissionActive()) {
        this.abortSession('Story-Mission läuft – Heist abgebrochen.');
      } else if (this.player.controller.dead) {
        this.abortSession('Du bist beim Heist ausgeschieden.');
      } else {
        const events = tickHeist(session, def, step, pose);
        this.handleEvents(events);
      }
    }

    this.updateGuards(step, pose.x, pose.z);
    this.updateCrewFigures(step);
    this.animateProps(step);

    this.syncTimer -= step;
    if (this.syncTimer <= 0) {
      this.syncTimer = 0.25;
      this.updateHint(pose.x, pose.z);
      this.updatePanel();
      this.updateMapTarget();
    }
    if (this.hintAction && !this.hintEl.hidden && this.input.wasPressed('interact')) {
      this.runHintAction();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.closePlan();
    this.cleanupRuntime();
    this.session = null;
    this.sessionDef = null;
    this.scene.remove(this.propGroup);
    this.scene.remove(this.lootMesh);
    this.propGroup.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
    this.lootMesh.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    this.bodyGeo.dispose();
    this.headGeo.dispose();
    this.capGeo.dispose();
    this.bandGeo.dispose();
    this.gunGeo.dispose();
    this.skinMat.dispose();
    this.gunMat.dispose();
    for (const mats of [this.guardMats, this.crewMats]) {
      mats.jacket.dispose();
      mats.accent.dispose();
      mats.pants.dispose();
      mats.cap.dispose();
    }
    this.lootMat.dispose();
    this.lootLidMat.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
    this.planEl.remove();
    this.onMapTarget(0, 0, false);
    this.onMapMarkers([]);
  }

  // ------------------------------------------------------------ Planung / Vorbereitung

  private openPlan(): void {
    this.planEl.hidden = false;
    this.renderPlanPanel();
  }

  private closePlan(): void {
    this.planEl.hidden = true;
    this.planError = '';
  }

  private renderPlanPanel(): void {
    const session = this.session;
    const def = this.sessionDef;
    if (!session || !def) {
      this.planEl.hidden = true;
      return;
    }
    if (session.phase !== 'planning') {
      this.planEl.hidden = true;
      return;
    }
    this.planTitleEl.textContent = `Heist planen: ${def.name}`;
    this.planSubEl.textContent = `${def.place} · Schwierigkeit ${session.difficulty + 1} · Tisch: ${def.table.label}`;
    for (const kind of HEIST_ENTRY_KINDS) {
      const btn = this.planEntryBtns.get(kind);
      if (!btn) continue;
      const mod = HEIST_ENTRY_MODS[kind];
      const label = heistEntryLabel(def, kind);
      const noise = mod.noise >= 24 ? 'laut' : mod.noise >= 12 ? 'mittel' : 'leise';
      btn.innerHTML = `${label}<small>Beute ×${mod.lootMult.toFixed(2).replace('.', ',')} · ${noise}</small>`;
      btn.classList.toggle('wg-heists-plan__btn--active', session.plan.entry === kind);
    }
    for (const id of HEIST_CREW_IDS) {
      const btn = this.planCrewBtns.get(id);
      if (!btn) continue;
      const crew = HEIST_CREW_DEFS[id];
      const active = session.plan.crew.includes(id);
      btn.innerHTML = `${crew.roleLabel} · ${crew.name}<small>${crew.fee} $ · ${active ? 'angerufen ✓' : 'anrufen'}</small>`;
      btn.classList.toggle('wg-heists-plan__btn--crew-active', active);
    }
    const prepLines = HEIST_PREP_IDS.map(
      (id) => `${HEIST_PREP_DEFS[id].name} ${HEIST_PREP_DEFS[id].cost} $ – ${HEIST_PREP_DEFS[id].description}`,
    ).join('<br>');
    const mod = HEIST_ENTRY_MODS[session.plan.entry];
    this.planInfoEl.innerHTML =
      `<b>Vorbereitung danach an den Werkzeug-Markern:</b><br>${prepLines}<br>` +
      `<b>Zugang ${heistEntryLabel(def, session.plan.entry)}:</b> Beute ×${mod.lootMult.toFixed(2).replace('.', ',')}, ` +
      `${mod.guardsDelta >= 0 ? '+' : ''}${mod.guardsDelta} Wache(n), Zeitfenster ${mod.alarmDelayDeltaSec >= 0 ? '+' : ''}${mod.alarmDelayDeltaSec} s.`;
    this.planErrorEl.textContent = this.planError;
    const crewCost = session.plan.crew.reduce((sum, id) => sum + HEIST_CREW_DEFS[id].fee, 0);
    this.planGoBtn.textContent = crewCost > 0 ? `Vorbereitung starten (Crew ${crewCost} $)` : 'Vorbereitung starten';
    this.planGoBtn.disabled = this.player.controller.cash < crewCost;
  }

  private confirmPlan(): boolean {
    const session = this.session;
    const def = this.sessionDef;
    if (!session || !def || session.phase !== 'planning') return false;
    const res = beginPrep(session, this.player.controller.cash);
    if (!res.ok) {
      if (res.reason === 'cash') {
        this.planError = `Zu wenig Geld für die Crew – es fehlen ${Math.ceil(res.cost - this.player.controller.cash)} $.`;
        this.renderPlanPanel();
      }
      return false;
    }
    if (res.cost > 0) this.spend(res.cost, `Heist-Crew: ${def.name}`);
    this.closePlan();
    this.audio.playUiClick(820);
    for (const id of session.plan.crew) {
      const crew = HEIST_CREW_DEFS[id];
      if (crew) this.notify(crew.callLine, 'info', 3600);
    }
    this.notify(
      `Vorbereitung läuft: Werkzeuge an den Markern besorgen (Dietrich, Sprengsatz, Fluchtauto) oder direkt zum Zugang: ${heistEntryLabel(def, session.plan.entry)}.`,
      'info',
      4200,
    );
    this.lastMapTargetKey = 'force';
    this.updateMapTarget();
    this.onPhoneRefresh();
    return true;
  }

  private collectPrep(def: HeistDef, prepId: HeistPrepId): boolean {
    const session = this.session;
    if (!session || session.heistId !== def.id || session.phase !== 'prep') return false;
    const prep = HEIST_PREP_DEFS[prepId];
    if (!prep) return false;
    if (session.plan.prep.includes(prepId)) return false;
    const res = buyPrep(session, prepId, this.player.controller.cash);
    if (!res.ok) {
      if (res.reason === 'cash') {
        this.notify(`Zu wenig Geld – ${prep.name} kostet ${prep.cost} $ (es fehlen ${Math.ceil(prep.cost - this.player.controller.cash)} $).`, 'warning', 3000);
      }
      return false;
    }
    this.spend(res.cost, `Vorbereitung: ${prep.name}`);
    this.audio.playPickup();
    this.notify(`${prep.name} besorgt – ${prep.description}`, 'success', 3400);
    this.hintSignature = '';
    this.lastMapTargetKey = 'force';
    this.onPhoneRefresh();
    return true;
  }

  // ------------------------------------------------------------ Durchführung / Ereignisse

  private handleEvents(events: readonly HeistEvent[]): void {
    const session = this.session;
    const def = this.sessionDef;
    if (!session || !def) return;
    for (const ev of events) {
      if (ev.type === 'execution') {
        this.onExecutionStart(session, def);
      } else if (ev.type === 'alarm') {
        this.applyAlarmHeat(session);
        const stars = heistStarsForHeat(session.heat);
        this.notify(`ALARM! ${ev.reason} – Fahndung steigt (${stars > 0 ? `${stars}★` : 'keine Sterne'}).`, 'danger', 3800);
        this.audio.playWantedAlert(Math.max(1, Math.min(5, stars || 1)));
        this.lastMapTargetKey = 'force';
      } else if (ev.type === 'shooterGuard') {
        const guard = this.nearestGuard(def.x, def.z);
        if (guard) this.removeGuard(guard);
        this.notify('Schütze Tarek Holm schaltet eine Wache lautlos aus.', 'info', 3000);
        this.audio.playUiClick(560);
      } else if (ev.type === 'loot') {
        this.onLootTaken(session, def, ev.loot);
      } else if (ev.type === 'escape') {
        this.finishSuccess(def, ev.result);
        return;
      } else if (ev.type === 'failed') {
        this.abortSession(ev.reason);
        return;
      }
    }
  }

  private onExecutionStart(session: HeistSession, def: HeistDef): void {
    this.spawnGuards(def, session);
    this.spawnCrewFigures(def, session);
    this.lootMesh.visible = true;
    this.lootMesh.position.set(def.loot.x, this.world.getGroundHeight(def.loot.x, def.loot.z) + 0.65, def.loot.z);
    this.notify(
      `${def.name}: Durchführung über ${heistEntryLabel(def, session.plan.entry)} – Zeitfenster ${session.alarmWindow} s, ${session.guardsRequired} Wachen.`,
      'info',
      3800,
    );
    if (session.plan.crew.includes('hacker')) {
      this.notify(HEIST_CREW_DEFS.hacker.callLine, 'info', 3000);
    }
    if (session.plan.prep.includes('explosive')) {
      this.notify('Sprengsatz bereit – beim Zugriff auf die Beute wird es laut.', 'warning', 3000);
    }
    this.audio.playUiClick(680);
    this.lastMapTargetKey = 'force';
  }

  private onLootTaken(session: HeistSession, def: HeistDef, loot: number): void {
    this.lootMesh.visible = false;
    this.audio.playPickup();
    this.notify(`Beute gesichert: ${loot} $! Jetzt ins Versteck: ${def.hideout.label}.`, 'success', 4200);
    const wantsCar = session.plan.crew.includes('driver') || session.plan.prep.includes('getaway');
    if (wantsCar) this.spawnGetawayCar(def, session);
    this.lastMapTargetKey = 'force';
  }

  private spawnGetawayCar(def: HeistDef, session: HeistSession): void {
    const pose = this.playerPose();
    const heading = Math.atan2(def.hideout.x - pose.x, def.hideout.z - pose.z);
    const cx = pose.x - Math.sin(heading) * 5.5 + 2.4;
    const cz = pose.z - Math.cos(heading) * 5.5 + 2.4;
    try {
      this.vehicles.spawnVehicle('kestrel240', cx, cz, heading);
      const driverText = session.plan.crew.includes('driver')
        ? `Fahrer ${HEIST_CREW_DEFS.driver.name} bringt das Fluchtauto.`
        : 'Fluchtauto wartet am Ausgang.';
      this.notify(`${driverText} Fahndung sinkt auf der Flucht.`, 'info', 3400);
      if (session.plan.crew.includes('driver')) {
        this.spawnCrewFigure('driver', def, cx + 1.5, cz + 0.6);
      }
    } catch {
      this.notify('Fluchtwagen konnte nicht bereitgestellt werden – Flucht zu Fuß.', 'warning', 3000);
    }
  }

  // ------------------------------------------------------------ Wachen / Crew / Fahrzeuge

  private spawnGuards(def: HeistDef, session: HeistSession): void {
    this.clearGuards();
    const layout = guardLayoutFor(def, session.plan.entry, session.difficulty, session.difficulty);
    for (const spot of layout) {
      this.spawnGuard(spot.x, spot.z, spot.heading);
    }
  }

  private spawnGuard(x: number, z: number, heading: number): GuardRuntime | null {
    if (this.guards.size >= 8) return null;
    const ground = this.world.getGroundHeight(x, z);
    const resolved = this.world.colliders.resolveCircle(x, z, 0.5, ground, 1.8);
    const gx = resolved.x;
    const gz = resolved.z;
    const gy = this.world.getGroundHeight(gx, gz);
    const mesh = this.makeFigure(this.guardMats, 'HeistGuard');
    mesh.position.set(gx, gy, gz);
    mesh.rotation.y = heading;
    this.scene.add(mesh);
    const id = `heist_guard_${this.nextSeq++}`;
    const center = new THREE.Vector3(gx, gy + 1.1, gz);
    const guard: GuardRuntime = {
      id,
      mesh,
      x: gx,
      z: gz,
      heading,
      health: HEIST_GUARD_HEALTH,
      alive: true,
      target: undefined as unknown as DamageTarget,
      unregister: () => {},
      attackTimer: 0.8 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    };
    const target: DamageTarget = {
      id,
      kind: 'npc',
      health: HEIST_GUARD_HEALTH,
      maxHealth: HEIST_GUARD_HEALTH,
      alive: true,
      center,
      radius: 0.85,
      facingYaw: heading,
      onDamage: (info: DamageInfo) => this.onGuardDamage(guard, info),
    };
    guard.target = target;
    guard.unregister = this.player.targets.register(target);
    this.guards.set(id, guard);
    return guard;
  }

  private onGuardDamage(guard: GuardRuntime, info: DamageInfo): void {
    if (this.disposed || !guard.alive) return;
    const byPlayer = info.sourceId === 'player' || info.sourceId === 'vehicle' || info.sourceId === 'ram';
    if (byPlayer) {
      // Polizei reagiert im freien Spiel auf Schüsse/Treffer; in Story-Missionen ignoriert reportCrime das.
      this.police.reportCrime('npcHit');
      this.police.reportCrime('assault');
      if (this.session && this.sessionDef) {
        guardDefeated(this.session, this.sessionDef, true);
        this.applyAlarmHeat(this.session);
      }
    }
    guard.health = Math.max(0, info.health);
    if (info.killed) {
      this.removeGuard(guard);
      if (this.session && this.sessionDef && this.session.alarm && this.session.heat > this.appliedHeat) {
        this.applyAlarmHeat(this.session);
      }
    }
  }

  private removeGuard(guard: GuardRuntime): void {
    if (!guard.alive) return;
    guard.alive = false;
    guard.target.alive = false;
    guard.unregister();
    this.guards.delete(guard.id);
    guard.mesh.removeFromParent();
  }

  private clearGuards(): void {
    for (const guard of [...this.guards.values()]) this.removeGuard(guard);
    this.guards.clear();
  }

  private nearestGuard(x: number, z: number): GuardRuntime | null {
    let best: GuardRuntime | null = null;
    let bestDist = Infinity;
    for (const guard of this.guards.values()) {
      if (!guard.alive) continue;
      const d = Math.hypot(guard.x - x, guard.z - z);
      if (d < bestDist) {
        best = guard;
        bestDist = d;
      }
    }
    return best;
  }

  private updateGuards(dt: number, px: number, pz: number): void {
    const session = this.session;
    const alarmActive = session?.alarm === true && (session.phase === 'execution' || session.phase === 'escape');
    const def = this.sessionDef;
    for (const guard of this.guards.values()) {
      if (!guard.alive) continue;
      guard.phase += dt * (alarmActive ? 9 : 3.5);
      guard.attackTimer = Math.max(0, guard.attackTimer - dt);
      let bob = 0;
      if (alarmActive && def && !this.player.controller.dead) {
        const dx = px - guard.x;
        const dz = pz - guard.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01) guard.heading = Math.atan2(dx, dz);
        if (dist > 7 && dist < 46) {
          const nx = guard.x + (dx / Math.max(dist, 0.01)) * HEIST_GUARD_RUN_SPEED * dt;
          const nz = guard.z + (dz / Math.max(dist, 0.01)) * HEIST_GUARD_RUN_SPEED * dt;
          const feet = this.world.getGroundHeight(guard.x, guard.z);
          const resolved = this.world.colliders.resolveCircle(nx, nz, 0.5, feet, 1.8);
          // Nicht weiter als 48 m vom Tatort weglaufen lassen.
          const cdx = resolved.x - def.x;
          const cdz = resolved.z - def.z;
          const cd = Math.hypot(cdx, cdz);
          const leash = 48;
          guard.x = cd > leash ? def.x + (cdx / cd) * leash : resolved.x;
          guard.z = cd > leash ? def.z + (cdz / cd) * leash : resolved.z;
          bob = Math.abs(Math.sin(guard.phase)) * 0.08;
        }
        if (dist <= HEIST_GUARD_ATTACK_RANGE && guard.attackTimer <= 0) {
          guard.attackTimer = HEIST_GUARD_ATTACK_INTERVAL_SEC * (0.9 + Math.random() * 0.4);
          if (Math.random() < HEIST_GUARD_HIT_CHANCE) this.hitPlayer(HEIST_GUARD_DAMAGE);
        }
      } else {
        bob = Math.sin(guard.phase) * 0.02;
      }
      const ground = this.world.getGroundHeight(guard.x, guard.z);
      guard.mesh.position.set(guard.x, ground + bob, guard.z);
      guard.mesh.rotation.y = guard.heading;
      guard.target.center.set(guard.x, ground + 1.1 + bob, guard.z);
    }
  }

  private hitPlayer(amount: number): void {
    if (this.player.controller.dead) return;
    const active = this.vehicles.active;
    if (active && !active.physics.destroyed) {
      this.vehicles.damageActive(amount * 0.8);
      return;
    }
    this.player.controller.applyDamage(amount, 'Heist-Wache');
  }

  private spawnCrewFigures(def: HeistDef, session: HeistSession): void {
    this.clearCrewFigures();
    const entry = def.entryPoints[session.plan.entry];
    if (session.plan.crew.includes('shooter')) {
      this.spawnCrewFigure('shooter', def, entry.x + 2.2, entry.z + 1.4);
    }
    if (session.plan.crew.includes('hacker')) {
      this.spawnCrewFigure('hacker', def, entry.x - 2.2, entry.z + 1.4);
    }
  }

  private spawnCrewFigure(kind: HeistCrewId, def: HeistDef, x: number, z: number): void {
    let fx = x;
    let fz = z;
    try {
      const feet = this.world.getGroundHeight(x, z);
      const resolved = this.world.colliders.resolveCircle(x, z, 0.5, feet, 1.8);
      fx = resolved.x;
      fz = resolved.z;
    } catch {
      fx = def.x + 2;
      fz = def.z + 2;
    }
    const gy = this.world.getGroundHeight(fx, fz);
    const mesh = this.makeFigure(this.crewMats, `HeistCrew_${kind}`);
    mesh.position.set(fx, gy, fz);
    mesh.rotation.y = Math.atan2(def.x - fx, def.z - fz);
    this.scene.add(mesh);
    this.crewFigures.push({ mesh, kind, homeX: fx, homeZ: fz });
  }

  private clearCrewFigures(): void {
    for (const fig of this.crewFigures) fig.mesh.removeFromParent();
    this.crewFigures.length = 0;
  }

  private updateCrewFigures(_dt: number): void {
    for (const fig of this.crewFigures) {
      const ground = this.world.getGroundHeight(fig.homeX, fig.homeZ);
      fig.mesh.position.y = ground + Math.sin(this.elapsed * 2.2 + fig.homeX) * 0.015;
    }
  }

  private cleanupRuntime(): void {
    this.clearGuards();
    this.clearCrewFigures();
    this.lootMesh.visible = false;
  }

  private abortSession(reason: string): void {
    const session = this.session;
    const def = this.sessionDef;
    if (!session || !def) return;
    if (session.phase === 'prep' || session.phase === 'execution' || session.phase === 'escape') {
      failHeist(session, def, reason);
      this.save.updateHeists(
        applyHeistResult(this.save.state.heists, def.id, { success: false, loot: 0, heat: 0, stars: 0, clean: false }, this.getDay()),
      );
      this.save.save('auto');
    }
    this.cleanupRuntime();
    this.session = null;
    this.sessionDef = null;
    this.appliedHeat = 0;
    this.resultNote = `${def.name}: ${reason}`;
    this.resultNoteUntil = this.elapsed + 4.5;
    this.lastMapTargetKey = 'force';
    this.notify(`${def.name}: ${reason}`, 'warning', 3600);
    this.hideHint();
    this.updatePanel();
    this.updateMapTarget();
    this.onPhoneRefresh();
  }

  private finishSuccess(def: HeistDef, result: HeistResult): void {
    const day = this.getDay();
    this.save.updateHeists(applyHeistResult(this.save.state.heists, def.id, result, day));
    if (result.loot > 0) this.reward(result.loot, `Heist: ${def.name}`);
    // Fahndung exakt auf das Heist-Ergebnis setzen (sauberer Weg = keine neuen Sterne).
    const wanted = this.police.wantedSystem;
    const current = wanted.heat;
    const base = Math.max(0, current - this.appliedHeat);
    const target = clamp(base + result.heat, 0, 100);
    if (Math.abs(target - current) > 0.5) {
      wanted.load({ heat: target, cooldownAt: target > 0 ? wanted.time + 8 : 0 });
    }
    this.appliedHeat = 0;
    this.save.save('auto');
    try {
      this.onCompleted?.(def.id, result);
    } catch {
      // Tagesaufgaben dürfen den Heist-Abschluss nicht abbrechen.
    }
    const wantedText = result.clean
      ? 'Sauberer Weg – keine Sterne.'
      : `Fahndung ${result.heat}/100 (${formatStars(result.stars)}).`;
    const nextDay = day + 3;
    this.cleanupRuntime();
    this.session = null;
    this.sessionDef = null;
    this.resultNote = `${def.name} abgeschlossen: +${result.loot} $ · ${wantedText} · Wiederholung ab Spieltag ${nextDay} (andere Wachen).`;
    this.resultNoteUntil = this.elapsed + 7;
    this.notify(
      `${def.name} abgeschlossen! +${result.loot} $ · ${wantedText} Wiederholung ab Spieltag ${nextDay}.`,
      'success',
      5400,
    );
    this.audio.playPickup();
    this.hideHint();
    this.updatePanel();
    this.lastMapTargetKey = 'force';
    this.updateMapTarget();
    this.onPhoneRefresh();
  }

  private applyAlarmHeat(session: HeistSession): void {
    const desired = clamp(Math.round(session.heat), 0, 100);
    if (desired <= this.appliedHeat) return;
    const delta = desired - this.appliedHeat;
    this.police.wantedSystem.addHeat(delta, `Raubüberfall: ${this.sessionDef?.name ?? 'Heist'}`);
    this.appliedHeat = desired;
  }

  // ------------------------------------------------------------ Hinweis / Panel / Karte

  private playerPose(): { x: number; z: number } {
    const active = this.vehicles.active;
    if (active && !active.physics.destroyed) return { x: active.physics.x, z: active.physics.z };
    const pos = this.player.controller.position;
    return { x: pos.x, z: pos.z };
  }

  private updateHint(px: number, pz: number): void {
    if (this.isBusy() || this.isPaused() || this.isInside()) {
      this.hideHint();
      return;
    }
    let action: HintAction | null = null;
    let text = '';
    if (this.session && this.sessionDef && this.session.phase === 'prep') {
      const def = this.sessionDef;
      let bestDist = HEIST_INTERACT_RADIUS;
      for (const id of HEIST_PREP_IDS) {
        if (this.session.plan.prep.includes(id)) continue;
        const spot = def.prepSpots[id];
        const d = Math.hypot(px - spot.x, pz - spot.z);
        if (d <= bestDist) {
          bestDist = d;
          const prep = HEIST_PREP_DEFS[id];
          action = { type: 'prep', heistId: def.id, prepId: id };
          text = `${prep.name} besorgen – ${prep.cost} $ (E)`;
        }
      }
    } else if (!this.session) {
      let bestDist = HEIST_INTERACT_RADIUS + 1;
      let bestDef: HeistDef | null = null;
      for (const id of HEIST_IDS) {
        const def = HEIST_DEFS[id];
        const d = Math.hypot(px - def.table.x, pz - def.table.z);
        if (d <= bestDist) {
          bestDist = d;
          bestDef = def;
        }
      }
      if (bestDef) {
        const day = this.getDay();
        const left = heistCooldownDaysLeft(this.save.state.heists, bestDef.id, day);
        action = { type: 'table', heistId: bestDef.id };
        text =
          left > 0
            ? `${bestDef.name}: gesperrt (noch ${left} Spieltag${left === 1 ? '' : 'e'})`
            : `Heist planen: ${bestDef.name} (E)`;
      }
    }
    const signature = action ? `${action.type}|${action.heistId}|${action.prepId ?? ''}|${text}` : '';
    if (signature === this.hintSignature) return;
    this.hintSignature = signature;
    this.hintAction = action;
    if (!action) {
      this.hintEl.hidden = true;
      return;
    }
    this.hintEl.textContent = text;
    this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (this.hintAction || !this.hintEl.hidden) {
      this.hintAction = null;
      this.hintEl.hidden = true;
      this.hintSignature = '';
    }
  }

  private runHintAction(): void {
    const action = this.hintAction;
    if (!action || this.isBusy() || this.isPaused()) return;
    if (action.type === 'table') {
      this.startPlanning(action.heistId);
    } else if (action.type === 'prep' && action.prepId) {
      const def = heistById(action.heistId);
      if (def) this.collectPrep(def, action.prepId);
    }
  }

  private updatePanel(): void {
    const session = this.session;
    const def = this.sessionDef;
    let title = '';
    let timer = '';
    let msg = '';
    let alarmClass = false;
    if (session && def) {
      const entryLabel = heistEntryLabel(def, session.plan.entry);
      if (session.phase === 'planning') {
        title = `HEIST · ${def.name.toUpperCase()}`;
        msg = `Planung am Tisch: Zugang ${entryLabel} wählen.`;
      } else if (session.phase === 'prep') {
        title = `HEIST · ${def.name.toUpperCase()} · VORBEREITUNG`;
        timer = `Tag ${this.getDay()}`;
        msg = heistStatusLine(session, def);
      } else if (session.phase === 'execution') {
        alarmClass = session.alarm;
        title = `HEIST · ${def.name.toUpperCase()} · DURCHFÜHRUNG`;
        timer = session.alarm ? 'ALARM' : `${Math.ceil(session.windowLeft)} s`;
        msg = `${heistStatusLine(session, def)} · Wachen ${Math.min(session.guardsDown, session.guardsRequired)}/${session.guardsRequired}`;
      } else if (session.phase === 'escape') {
        alarmClass = session.alarm;
        title = `HEIST · ${def.name.toUpperCase()} · FLUCHT`;
        timer = session.alarm ? 'FAHNDUNG' : 'FLUCHT';
        msg = heistStatusLine(session, def);
      }
    } else if (this.resultNote) {
      title = 'HEIST · ERGEBNIS';
      msg = this.resultNote;
    }
    const signature = `${title}|${timer}|${msg}|${alarmClass ? '1' : '0'}`;
    if (signature === this.panelSignature) return;
    this.panelSignature = signature;
    if (!signature.trim() || (!session && !this.resultNote)) {
      this.panelEl.hidden = true;
      return;
    }
    this.panelEl.hidden = false;
    this.panelEl.classList.toggle('wg-heists-panel--alarm', alarmClass);
    this.panelEl.style.setProperty('--heist-accent', alarmClass ? '#ff6a5a' : def?.color ?? '#8fd3ff');
    this.panelTitleEl.textContent = title;
    this.panelTimerEl.textContent = timer;
    this.panelMsgEl.textContent = msg;
  }

  private updateMapTarget(): void {
    let target: { x: number; z: number; color: string; key: string } | null = null;
    if (this.session && this.sessionDef) {
      const obj = heistObjective(this.session, this.sessionDef);
      if (obj) {
        target = {
          x: obj.x,
          z: obj.z,
          color: this.session.alarm ? '#ff6a5a' : this.sessionDef.color,
          key: `heist-${this.sessionDef.id}-${this.session.phase}-${this.session.plan.entry}`,
        };
      }
    }
    const key = target?.key ?? '';
    if (key === this.lastMapTargetKey) return;
    this.lastMapTargetKey = key;
    if (target) this.onMapTarget(target.x, target.z, true, target.color);
    else this.onMapTarget(0, 0, false);
  }

  private emitMarkers(): void {
    const markers: HeistMapMarker[] = [];
    for (const id of HEIST_IDS) {
      const def = HEIST_DEFS[id];
      markers.push({ x: def.table.x, z: def.table.z, color: def.color, label: `Heist: ${def.name}` });
      markers.push({ x: def.hideout.x, z: def.hideout.z, color: '#7ff7e0', label: `Versteck: ${def.hideout.label}` });
    }
    this.onMapMarkers(markers);
  }

  // ------------------------------------------------------------ Meshes & Hilfen

  private buildStaticProps(): void {
    this.propGroup.name = 'HeistTables';
    const tableTopMat = new THREE.MeshStandardMaterial({ color: 0x5a4630, roughness: 0.7 });
    const tableLegMat = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.8 });
    const mapMat = new THREE.MeshStandardMaterial({
      color: 0x1b3a5a,
      emissive: 0x2f7fb8,
      emissiveIntensity: this.lowQuality ? 0.25 : 0.45,
      roughness: 0.6,
    });
    const topGeo = new THREE.BoxGeometry(1.9, 0.1, 1.05);
    const legGeo = new THREE.BoxGeometry(0.14, 0.78, 0.14);
    const mapGeo = new THREE.BoxGeometry(0.9, 0.04, 0.6);
    for (const id of HEIST_IDS) {
      const def = HEIST_DEFS[id];
      const gy = this.world.getGroundHeight(def.table.x, def.table.z);
      const table = new THREE.Group();
      table.name = `HeistTable_${id}`;
      const top = new THREE.Mesh(topGeo, tableTopMat);
      top.position.y = 0.82;
      table.add(top);
      for (const sx of [-0.78, 0.78]) {
        for (const sz of [-0.38, 0.38]) {
          const leg = new THREE.Mesh(legGeo, tableLegMat);
          leg.position.set(sx, 0.39, sz);
          table.add(leg);
        }
      }
      const map = new THREE.Mesh(mapGeo, mapMat);
      map.position.set(0, 0.9, 0);
      map.rotation.y = 0.2;
      table.add(map);
      table.position.set(def.table.x, gy, def.table.z);
      table.rotation.y = id === 'bank' ? 0.4 : id === 'transporter' ? -0.3 : 0.1;
      this.propGroup.add(table);
    }
    this.scene.add(this.propGroup);
  }

  private buildLootMesh(): void {
    this.lootMesh.name = 'HeistLoot';
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.7), this.lootMat);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.1, 0.74), this.lootLidMat);
    lid.position.y = 0.34;
    this.lootMesh.add(box, lid);
    this.lootMesh.visible = false;
    this.scene.add(this.lootMesh);
  }

  private animateProps(_dt: number): void {
    this.lootMat.emissiveIntensity = (this.lowQuality ? 0.25 : 0.45) + Math.sin(this.elapsed * 3.2) * 0.12;
  }

  private makeFigure(
    mats: { jacket: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial; pants: THREE.MeshStandardMaterial; cap: THREE.MeshStandardMaterial },
    name: string,
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    const body = new THREE.Mesh(this.bodyGeo, mats.jacket);
    body.position.y = 0.94;
    const legs = new THREE.Mesh(this.capGeo, mats.pants);
    legs.scale.set(0.95, 3.2, 0.95);
    legs.position.y = 0.36;
    const head = new THREE.Mesh(this.headGeo, this.skinMat);
    head.position.y = 1.7;
    const cap = new THREE.Mesh(this.capGeo, mats.cap);
    cap.scale.set(0.96, 0.9, 0.96);
    cap.position.y = 1.9;
    const band = new THREE.Mesh(this.bandGeo, mats.accent);
    band.position.set(0, 1.17, 0.28);
    const gun = new THREE.Mesh(this.gunGeo, this.gunMat);
    gun.position.set(0.36, 1.0, 0.34);
    gun.rotation.x = 0.25;
    group.add(legs, body, head, cap, band, gun);
    return group;
  }

  // ------------------------------------------------------------ Geld / Meldungen

  private spend(amount: number, label: string): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.player.controller.addCash(-amount);
    this.save.updatePlayer({ cash: this.player.controller.cash });
    this.bus.emit('onCashTransaction', { label, amount: -amount, kind: 'other' });
  }

  private reward(amount: number, label: string): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.player.controller.addCash(amount);
    this.save.updatePlayer({ cash: this.player.controller.cash });
    this.bus.emit('onCashTransaction', { label, amount, kind: 'reward' });
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }
}
