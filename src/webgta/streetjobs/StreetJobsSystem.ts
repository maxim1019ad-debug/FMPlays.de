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
import { StreetJobsCore, type StreetJobSignal, type StreetJobSnapshot } from './StreetJobsCore';
import {
  STREET_JOB_DEFS,
  STREET_JOB_HAIL_RANGE,
  STREET_JOB_ORDER,
  type StreetJobId,
  type StreetJobOutcome,
} from './streetJobsData';
import './streetJobs.css';

export interface StreetJobsSystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  root: HTMLElement;
  getGroundHeight(x: number, z: number): number;
  /** true = Story-Mission, andere Mission, Job oder Laden blockiert den Start. */
  isBlocked(): boolean;
  isPaused?(): boolean;
  /** Wird bei Erfolg gerufen (Geld/Save/Fahndung bucht der Aufrufer). */
  onCompleted?(signal: Extract<StreetJobSignal, { type: 'completed' }>): void;
  onPhoneRefresh?(): void;
}

interface ContactMarker {
  id: StreetJobId;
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
 * Straßenaufträge (ab v9.9): acht kurze Aufträge von Leuten auf der Straße.
 * - 3D-Figuren mit Ring an jedem Kontakt, Nähe-Hinweis (E / Tippen),
 * - Leute sprechen dich in der Nähe von sich aus an (Angebotskarte),
 * - Zielmarker, HUD-Panel mit Timer und Schritt, Entscheidung beim Portemonnaie,
 * - bucht nichts selbst: Erfolg geht über onCompleted an main.ts.
 */
export class StreetJobsSystem {
  private readonly opts: StreetJobsSystemOptions;
  private readonly core: StreetJobsCore;
  private readonly markers: ContactMarker[] = [];
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly figureGeometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.MeshBasicMaterial[] = [];
  private readonly targetGroup: THREE.Group;
  private readonly targetRing: THREE.Mesh;
  private readonly targetMaterial: THREE.MeshBasicMaterial;
  private readonly targetBeamMaterial: THREE.MeshBasicMaterial;

  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelTitleEl: HTMLSpanElement;
  private readonly panelTimerEl: HTMLSpanElement;
  private readonly panelStepEl: HTMLDivElement;
  private readonly panelHintEl: HTMLDivElement;
  private readonly panelDialogueEl: HTMLDivElement;
  private readonly offerEl: HTMLDivElement;
  private readonly decisionEl: HTMLDivElement;
  private readonly signalBuffer: StreetJobSignal[] = [];

  private elapsed = 0;
  private promptNearId: StreetJobId | null = null;
  private offeredId: StreetJobId | null = null;
  private decisionOpen = false;
  private hailedId: StreetJobId | null = null;
  private declinedId: StreetJobId | null = null;
  private targetKey = '';
  private dialogueLine = '';
  private lastPanelKey = '';
  private disposed = false;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape' || event.repeat) return;
    if (!this.offerEl.hidden) {
      event.preventDefault();
      this.closeOffer();
    }
  };

  constructor(options: StreetJobsSystemOptions) {
    this.opts = options;
    const saved = (
      options.save.state as unknown as {
        streetJobs?: {
          completed?: Partial<Record<StreetJobId, number>>;
          neighborFavor?: number;
          touristRecommend?: number;
        };
      }
    ).streetJobs;
    this.core = new StreetJobsCore(saved?.completed, saved?.neighborFavor ?? 0, saved?.touristRecommend ?? 0);

    this.ringGeometry = new THREE.TorusGeometry(1.7, 0.14, 8, 28);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.08, 0.08, 6, 8, 1, true);
    this.beamGeometry.translate(0, 3, 0);

    const bodyGeo = new THREE.CylinderGeometry(0.26, 0.34, 1.0, 8);
    const headGeo = new THREE.SphereGeometry(0.23, 10, 8);
    const hatGeo = new THREE.ConeGeometry(0.34, 0.26, 10);
    this.figureGeometries.push(bodyGeo, headGeo, hatGeo);

    for (const id of STREET_JOB_ORDER) {
      const def = STREET_JOB_DEFS[id];
      const color = new THREE.Color(def.color);
      const ringMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
      ringMat.color.copy(color).multiplyScalar(2.0);
      const beamMat = new THREE.MeshBasicMaterial({
        toneMapped: false,
        fog: false,
        transparent: true,
        opacity: 0.24,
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
      // Eigene Figur je Auftraggeber in Auftragsfarbe.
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
      hat.position.y = 1.44;
      figure.add(body, head, hat);
      figure.position.set(0.9, 0, 0.5);
      group.add(figure);
      const y = this.opts.getGroundHeight(def.contact.x, def.contact.z);
      group.position.set(def.contact.x, y, def.contact.z);
      options.scene.add(group);
      this.markers.push({ id, group, ring, phase: this.markers.length * 0.6, x: def.contact.x, z: def.contact.z });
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
    const targetBeam = new THREE.Mesh(this.beamGeometry, this.targetBeamMaterial);
    targetBeam.position.y = 0.05;
    enableBloom(targetBeam);
    this.targetGroup = new THREE.Group();
    this.targetGroup.add(this.targetRing, targetBeam);
    this.targetGroup.visible = false;
    options.scene.add(this.targetGroup);

    // Nähe-Hinweis (E / Tippen).
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-street-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.promptNearId) this.openOffer(this.promptNearId);
    });
    options.root.appendChild(this.hintEl);

    // HUD-Panel während eines Auftrags.
    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-street-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-street-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-street-panel__title';
    const abort = document.createElement('button');
    abort.type = 'button';
    abort.className = 'wg-street-panel__abort';
    abort.textContent = 'Abbrechen';
    abort.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cancelJob();
    });
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-street-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl, abort);
    this.panelStepEl = document.createElement('div');
    this.panelStepEl.className = 'wg-street-panel__step';
    this.panelHintEl = document.createElement('div');
    this.panelHintEl.className = 'wg-street-panel__hint';
    this.panelDialogueEl = document.createElement('div');
    this.panelDialogueEl.className = 'wg-street-panel__dialogue';
    this.panelEl.append(head, this.panelStepEl, this.panelHintEl, this.panelDialogueEl);
    options.root.appendChild(this.panelEl);

    // Angebotskarte (Ansprechen / angesprochen werden).
    this.offerEl = document.createElement('div');
    this.offerEl.className = 'wg-street-card';
    this.offerEl.hidden = true;
    options.root.appendChild(this.offerEl);

    // Entscheidungskarte (Portemonnaie).
    this.decisionEl = document.createElement('div');
    this.decisionEl.className = 'wg-street-card wg-street-card--decision';
    this.decisionEl.hidden = true;
    options.root.appendChild(this.decisionEl);

    window.addEventListener('keydown', this.handleKeyDown);
  }

  isActive(): boolean {
    return this.core.isActive;
  }

  getActiveId(): StreetJobId | null {
    return this.core.activeId;
  }

  /** Übernimmt die Zähler aus dem Spielstand (Neustart / Laden). */
  syncFromSave(): void {
    if (this.disposed) return;
    if (this.core.isActive) this.cancelJobSilent();
    const saved = (
      this.opts.save.state as unknown as {
        streetJobs?: {
          completed?: Partial<Record<StreetJobId, number>>;
          neighborFavor?: number;
          touristRecommend?: number;
        };
      }
    ).streetJobs;
    this.core.reset(saved?.completed, saved?.neighborFavor ?? 0, saved?.touristRecommend ?? 0);
    this.hideHint();
    this.hidePanel();
    this.hideTarget();
    this.closeOffer();
    this.closeDecision();
    this.hailedId = null;
    this.declinedId = null;
    this.targetKey = '';
    this.onPhoneRefresh();
  }

  /** Startet einen Straßenauftrag (Angebot annehmen oder Debug). */
  startJob(id: StreetJobId): boolean {
    if (this.disposed) return false;
    if (!STREET_JOB_DEFS[id]) return false;
    if (this.core.isActive) {
      this.notify('Es läuft schon ein Straßenauftrag – erst abbrechen.', 'warning');
      return false;
    }
    if (this.opts.player.controller.dead) return false;
    if (this.opts.isBlocked()) {
      this.notify('Erst die laufende Mission oder den Job beenden.', 'warning');
      return false;
    }
    this.signalBuffer.length = 0;
    if (!this.core.start(id, this.signalBuffer)) return false;
    this.closeOffer();
    this.closeDecision();
    this.hideHint();
    this.promptNearId = null;
    this.hailedId = null;
    this.declinedId = null;
    this.targetKey = '';
    const def = STREET_JOB_DEFS[id];
    this.dialogueLine = `${def.giverName}: ${def.acceptLine}`;
    this.processSignals(this.signalBuffer);
    this.notify(`${def.giverName}: ${def.acceptLine}`, 'info');
    this.onPhoneRefresh();
    return true;
  }

  cancelJob(): void {
    if (this.disposed || !this.core.isActive) return;
    this.signalBuffer.length = 0;
    this.core.cancelActive(this.signalBuffer);
    this.processSignals(this.signalBuffer);
  }

  private cancelJobSilent(): void {
    this.signalBuffer.length = 0;
    this.core.cancelActive(this.signalBuffer);
    this.signalBuffer.length = 0;
  }

  /** Simulationsschritt (Position, Timer, Ziele). */
  fixedUpdate(dt: number): void {
    if (this.disposed || !this.core.isActive || !Number.isFinite(dt) || dt <= 0) return;
    const car = this.opts.vehicles.active;
    let x = this.opts.player.controller.position.x;
    let z = this.opts.player.controller.position.z;
    const snapshot: StreetJobSnapshot = {
      x,
      z,
      mode: 'foot',
      playerDead: this.opts.player.controller.dead,
    };
    if (car) {
      x = car.physics.x;
      z = car.physics.z;
      snapshot.x = x;
      snapshot.z = z;
      snapshot.mode = 'car';
      snapshot.vehicleDestroyed = car.physics.destroyed;
    }
    this.signalBuffer.length = 0;
    this.core.tick(dt, snapshot, this.signalBuffer);
    if (this.signalBuffer.length > 0) this.processSignals(this.signalBuffer);
  }

  /** Frame-Update (Figuren, Hinweis, Ansprechen, Panel, Karte). */
  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    const activeId = this.core.activeId;
    for (const marker of this.markers) {
      const scale = 1 + Math.sin(this.elapsed * 2.2 + marker.phase) * 0.06;
      marker.ring.scale.set(scale, 1, scale);
      const visible = activeId === null;
      if (marker.group.visible !== visible) marker.group.visible = visible;
    }

    const paused = this.opts.isPaused?.() === true;
    if (paused) {
      if (!this.offerEl.hidden) this.closeOffer();
    }

    if (activeId) {
      this.hideHint();
      this.promptNearId = null;
      if (!this.offerEl.hidden) this.closeOffer();
      if (this.core.decisionOpen) {
        this.hideTarget();
        this.updateDecision();
      } else {
        this.closeDecision();
        this.updateTargetMarker();
      }
      this.updatePanel();
      return;
    }

    this.closeDecision();
    this.hideTarget();
    this.hidePanel();

    const car = this.opts.vehicles.active;
    const onFoot = !car || car.physics.destroyed;
    const px = onFoot ? this.opts.player.controller.position.x : car.physics.x;
    const pz = onFoot ? this.opts.player.controller.position.z : car.physics.z;

    // Kontakt in der Nähe?
    let nearId: StreetJobId | null = null;
    let nearDist = Infinity;
    for (const id of STREET_JOB_ORDER) {
      const contact = STREET_JOB_DEFS[id].contact;
      const dist = dist2(px, pz, contact.x, contact.z);
      if (dist <= STREET_JOB_HAIL_RANGE + 1 && dist < nearDist) {
        nearDist = dist;
        nearId = id;
      }
    }
    if (this.hailedId && (!nearId || nearId !== this.hailedId || nearDist > STREET_JOB_HAIL_RANGE + 5)) {
      this.hailedId = null;
      if (this.declinedId && (!nearId || nearId !== this.declinedId)) this.declinedId = null;
    }

    if (nearId && !this.opts.isBlocked() && !paused && onFoot) {
      const def = STREET_JOB_DEFS[nearId];
      // Sie sprechen dich von sich aus an, sobald du in ihre Nähe kommst.
      if (nearDist <= STREET_JOB_HAIL_RANGE && this.hailedId !== nearId && this.declinedId !== nearId && this.offerEl.hidden) {
        this.hailedId = nearId;
        this.notify(`${def.giverName}: ${def.hailLine}`, 'info', 3200);
        this.openOffer(nearId);
      }
      const dist = nearDist;
      if (dist <= def.contact.radius && this.offerEl.hidden) {
        this.promptNearId = nearId;
        this.showHint(nearId);
      } else {
        this.promptNearId = null;
        this.hideHint();
      }
      if (this.promptNearId !== null && this.opts.input.wasPressed('interact')) {
        this.openOffer(this.promptNearId);
      }
    } else {
      this.promptNearId = null;
      this.hideHint();
    }
  }

  /** Öffnet die Angebotskarte für einen Kontakt. */
  openOffer(id: StreetJobId): boolean {
    if (this.disposed || this.core.isActive || this.offerEl.hidden === false) return false;
    if (this.opts.isBlocked()) return false;
    const def = STREET_JOB_DEFS[id];
    if (!def) return false;
    this.offeredId = id;
    this.hideHint();
    this.promptNearId = null;
    this.offerEl.replaceChildren();
    this.offerEl.style.setProperty('--street-accent', def.accent);
    const kicker = document.createElement('div');
    kicker.className = 'wg-street-card__kicker';
    kicker.textContent = `Straßenauftrag · ${def.category}`;
    const title = document.createElement('div');
    title.className = 'wg-street-card__title';
    title.textContent = `${def.title}`;
    const speaker = document.createElement('div');
    speaker.className = 'wg-street-card__speaker';
    speaker.textContent = `${def.giverName} · ${def.giverRole}`;
    const text = document.createElement('p');
    text.className = 'wg-street-card__text';
    text.textContent = def.offerLine;
    const meta = document.createElement('div');
    meta.className = 'wg-street-card__meta';
    meta.textContent = def.wallet
      ? `Lohn: ${def.wallet.returnReward} $ (zurückgeben) oder ${def.wallet.keepReward} $ (behalten)`
      : `Lohn: ${def.reward} $`;
    const actions = document.createElement('div');
    actions.className = 'wg-street-card__actions';
    const accept = document.createElement('button');
    accept.type = 'button';
    accept.className = 'wg-street-card__btn wg-street-card__btn--primary';
    accept.textContent = 'Annehmen';
    accept.dataset.action = 'street-accept';
    accept.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.startJob(id);
    });
    const decline = document.createElement('button');
    decline.type = 'button';
    decline.className = 'wg-street-card__btn';
    decline.textContent = 'Nicht jetzt';
    decline.dataset.action = 'street-decline';
    decline.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.declinedId = id;
      this.closeOffer();
    });
    actions.append(accept, decline);
    this.offerEl.append(kicker, title, speaker, text, meta, actions);
    this.offerEl.hidden = false;
    return true;
  }

  private closeOffer(): void {
    if (!this.offerEl.hidden) this.offerEl.hidden = true;
    this.offeredId = null;
  }

  private updateDecision(): void {
    if (!this.core.decisionOpen) {
      this.closeDecision();
      return;
    }
    if (this.decisionOpen) return;
    const id = this.core.activeId;
    if (!id) return;
    const def = STREET_JOB_DEFS[id];
    if (!def?.wallet) return;
    this.decisionOpen = true;
    this.hideHint();
    this.decisionEl.replaceChildren();
    this.decisionEl.style.setProperty('--street-accent', def.accent);
    const kicker = document.createElement('div');
    kicker.className = 'wg-street-card__kicker';
    kicker.textContent = 'Entscheidung';
    const title = document.createElement('div');
    title.className = 'wg-street-card__title';
    title.textContent = def.title;
    const text = document.createElement('p');
    text.className = 'wg-street-card__text';
    text.textContent = def.wallet.prompt;
    const actions = document.createElement('div');
    actions.className = 'wg-street-card__actions wg-street-card__actions--stack';
    for (const option of [
      { id: 'returned' as const, label: `Zurückgeben (+${def.wallet.returnReward} $)`, note: 'Der Tourist empfiehlt dich weiter.' },
      { id: 'kept' as const, label: `Behalten (+${def.wallet.keepReward} $)`, note: 'Mehr Geld, aber die Polizei bekommt Wind davon.' },
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wg-street-card__btn ${option.id === 'returned' ? 'wg-street-card__btn--primary' : 'wg-street-card__btn--warn'}`;
      btn.dataset.action = `street-${option.id}`;
      const strong = document.createElement('span');
      strong.className = 'wg-street-card__btn-label';
      strong.textContent = option.label;
      const small = document.createElement('span');
      small.className = 'wg-street-card__btn-note';
      small.textContent = option.note;
      btn.append(strong, small);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.choose(option.id);
      });
      actions.appendChild(btn);
    }
    this.decisionEl.append(kicker, title, text, actions);
    this.decisionEl.hidden = false;
  }

  private closeDecision(): void {
    if (!this.decisionEl.hidden) this.decisionEl.hidden = true;
    this.decisionOpen = false;
    this.decisionEl.replaceChildren();
  }

  /** Entscheidung beim Portemonnaie (zurückgeben oder behalten). */
  choose(option: StreetJobOutcome): boolean {
    if (this.disposed || !this.core.decisionOpen) return false;
    this.signalBuffer.length = 0;
    if (!this.core.choose(option, this.signalBuffer)) return false;
    this.closeDecision();
    this.processSignals(this.signalBuffer);
    return true;
  }

  getNavTarget(): NavTarget | null {
    const id = this.core.activeId;
    if (!id) return null;
    const def = STREET_JOB_DEFS[id];
    const target = this.core.getTarget();
    if (!def || !target) return null;
    return {
      id: `street-${id}-step-${this.core.getCurrentStepIndex()}`,
      x: target.x,
      z: target.z,
      label: target.label,
      requiresVehicle: target.mode === 'car',
      vehicleSpecId: null,
      missionId: id,
      kind: 'mission',
      start: {
        x: def.contact.x,
        z: def.contact.z,
        label: def.contact.label,
        requiresVehicle: false,
        heading: def.contact.yaw,
      },
    };
  }

  /** Aktive Auftragsdaten für das Handy (Aktiver Job-Karte). */
  getPhoneActiveJob(): {
    id: string;
    title: string;
    objective: string | null;
    progressText: string;
    progressFrac: number;
    timeLeftSec: number | null;
    alarm: boolean;
  } | null {
    const runtime = this.core.getRuntime();
    if (!runtime) return null;
    const holdFrac = runtime.holdTargetSec > 0 ? Math.min(1, runtime.holdSec / runtime.holdTargetSec) : 0;
    return {
      id: `sj-${runtime.id}`,
      title: runtime.title,
      objective: runtime.label,
      progressText: runtime.hint,
      progressFrac: (runtime.stepIndex + holdFrac) / Math.max(1, runtime.stepTotal),
      timeLeftSec: runtime.timeLeftSec > 0 ? runtime.timeLeftSec : null,
      alarm: false,
    };
  }

  getDebugState(): {
    activeId: StreetJobId | null;
    stepIndex: number;
    stepTotal: number;
    timeLeftSec: number;
    decisionOpen: boolean;
    completed: Record<StreetJobId, number>;
    neighborFavor: number;
    touristRecommend: number;
    lastReward: number;
    lastOutcome: StreetJobOutcome | null;
    runtime: ReturnType<StreetJobsCore['getRuntime']>;
    offerOpen: boolean;
    offerId: StreetJobId | null;
  } {
    const def = this.core.getActiveDef();
    return {
      activeId: this.core.activeId,
      stepIndex: this.core.stepIndex,
      stepTotal: def?.steps.length ?? 0,
      timeLeftSec: Math.round(this.core.timeLeftSec * 10) / 10,
      decisionOpen: this.core.decisionOpen,
      completed: this.core.getCompletedCounts(),
      neighborFavor: this.core.neighborFavor,
      touristRecommend: this.core.touristRecommend,
      lastReward: this.core.lastReward,
      lastOutcome: this.core.lastOutcome,
      runtime: this.core.getRuntime(),
      offerOpen: !this.offerEl.hidden,
      offerId: this.offeredId,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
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
    this.offerEl.remove();
    this.decisionEl.remove();
  }

  // ------------------------------------------------------------ Signale

  private processSignals(signals: readonly StreetJobSignal[]): void {
    for (const signal of signals) {
      switch (signal.type) {
        case 'started':
        case 'progress':
          break;
        case 'step': {
          const def = STREET_JOB_DEFS[signal.jobId];
          this.dialogueLine = `${def.giverName}: ${signal.message}`;
          this.lastPanelKey = '';
          break;
        }
        case 'decision':
          this.updateDecision();
          this.onPhoneRefresh();
          break;
        case 'completed': {
          const def = STREET_JOB_DEFS[signal.jobId];
          this.dialogueLine = '';
          this.targetKey = '';
          this.targetGroup.visible = false;
          this.panelEl.hidden = true;
          this.closeDecision();
          this.closeOffer();
          this.opts.onCompleted?.(signal);
          const bonus = signal.reward - signal.baseReward;
          const bonusText = bonus > 0 ? ` (inkl. +$${bonus} Bonus)` : '';
          this.notify(`${def.giverName}: ${signal.dialogue} +$${signal.reward}${bonusText}`, 'success', 4000);
          if (signal.outcome === 'kept') {
            this.notify('Das Portemonnaie behalten? Die Polizei hat davon Wind bekommen.', 'warning', 3400);
          }
          this.onPhoneRefresh();
          break;
        }
        case 'failed': {
          const def = STREET_JOB_DEFS[signal.jobId];
          this.targetKey = '';
          this.targetGroup.visible = false;
          this.panelEl.hidden = true;
          this.closeDecision();
          this.dialogueLine = '';
          this.notify(`Straßenauftrag fehlgeschlagen: ${def.title} – ${signal.message}`, 'danger', 3400);
          this.onPhoneRefresh();
          break;
        }
        case 'cancelled': {
          const def = STREET_JOB_DEFS[signal.jobId];
          this.targetKey = '';
          this.targetGroup.visible = false;
          this.panelEl.hidden = true;
          this.closeDecision();
          this.dialogueLine = '';
          this.notify(`Straßenauftrag abgebrochen: ${def.title}`, 'info', 2200);
          this.onPhoneRefresh();
          break;
        }
      }
    }
  }

  private onPhoneRefresh(): void {
    this.opts.onPhoneRefresh?.();
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.opts.bus.emit('onNotification', { text, tone, durationMs });
  }

  // ------------------------------------------------------------ Marker / Panel

  private showHint(id: StreetJobId): void {
    const def = STREET_JOB_DEFS[id];
    const text = `E: ${def.giverName} ansprechen · ${def.title} · ${def.wallet ? `$${def.wallet.returnReward}/$${def.wallet.keepReward}` : `$${def.reward}`}`;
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
    const def = STREET_JOB_DEFS[id];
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
    const def = STREET_JOB_DEFS[runtime.id];
    const hold =
      runtime.stepKind === 'interact'
        ? ` · ${Math.min(runtime.holdTargetSec, Math.round(runtime.holdSec))}/${runtime.holdTargetSec} s`
        : '';
    const key = `${runtime.id}|${runtime.stepIndex}|${Math.ceil(runtime.timeLeftSec)}|${Math.round(runtime.holdSec)}|${this.dialogueLine}`;
    this.panelEl.hidden = false;
    if (key === this.lastPanelKey) return;
    this.lastPanelKey = key;
    this.panelEl.style.setProperty('--street-accent', def.accent);
    this.panelTitleEl.textContent = `Straßenauftrag · ${def.title}`;
    this.panelTimerEl.textContent = formatTime(runtime.timeLeftSec);
    this.panelStepEl.textContent = `Schritt ${runtime.stepIndex + 1}/${runtime.stepTotal}: ${runtime.label}`;
    this.panelHintEl.textContent = `${runtime.hint}${hold}`;
    this.panelDialogueEl.textContent = this.dialogueLine;
  }
}
