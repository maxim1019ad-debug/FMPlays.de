import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import { enableBloom } from '../gfx/Materials.ts';
import { WEAPONS } from '../player/playerConfig.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { PoliceSystem } from '../police/PoliceSystem.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import { STUNT_RAMPS, type StuntRamp } from '../world/cityPlan.ts';
import type { World } from '../world/index.ts';
import {
  CITY_EVENT_COLORS,
  CITY_EVENT_LABELS,
  EVENT_FIRST_DELAY_SEC,
  FENCE_SPOT,
  HiddenPackagesState,
  PACKAGES,
  PACKAGE_COUNT,
  PACKAGE_PICKUP_RADIUS,
  PACKAGE_VEHICLE_RADIUS,
  RACE_CHALLENGE_WINDOW_SEC,
  RACE_ENTRY_FEE,
  RACE_REWARD,
  RACE_RIVAL_SPEED,
  RAMP_LABELS,
  ROBBERY_DURATION_SEC,
  ROBBERY_LOOT_BONUS,
  ROBBERY_POLICE_DELAY_SEC,
  ROBBERY_REWARD,
  ROBBERY_ROBBER_COUNT,
  ROBBERY_ROBBER_HEALTH,
  ROBBERY_TARGETS,
  STUNT_GRAVITY,
  STUNT_MIN_LAUNCH_SPEED,
  STUNT_SLOWMO_FACTOR,
  STUNT_SLOWMO_MS,
  TRANSPORTER_DURATION_SEC,
  TRANSPORTER_DOOR_HP,
  TRANSPORTER_GUARD_DAMAGE,
  TRANSPORTER_GUARD_INTERVAL_SEC,
  TRANSPORTER_GUARD_RANGE,
  TRANSPORTER_HEAT,
  TRANSPORTER_REWARD,
  TRANSPORTER_ROUTE,
  TRANSPORTER_SPEED,
  advanceCheckpoints,
  computeStuntScore,
  nextEventDelay,
  pickEventKind,
  pickRaceRoute,
  robberyOutcome,
  transporterAvailable,
  type CityEventKind,
  type RaceRouteDef,
  type RobberyTarget,
  type StuntResult,
} from './cityLifeData.ts';
import './citylife.css';

type VehicleEntryRef = NonNullable<VehicleManager['active']>;

export interface CityLifeMarker {
  x: number;
  z: number;
  color: string;
  label: string;
}

export interface CityLifeOptions {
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
  getPlayerInside: () => { inside: boolean; interiorId: string | null };
  getInteriorScene: () => THREE.Scene | null;
  getDay: () => number;
  isPaused: () => boolean;
  isMissionActive: () => boolean;
  setTimeScale: (scale: number) => void;
  lowQuality: boolean;
  onMapMarkers: (markers: readonly CityLifeMarker[]) => void;
  onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;
}

interface Robber {
  mesh: THREE.Group;
  x: number;
  z: number;
  health: number;
  alive: boolean;
  phase: number;
}

interface Guard {
  mesh: THREE.Group;
  x: number;
  z: number;
}

interface RobberyEvent {
  kind: 'storeRobbery';
  target: RobberyTarget;
  timeLeft: number;
  policeTimer: number;
  policeArrived: boolean;
  robbers: Robber[];
  message: string;
}

interface RaceEvent {
  kind: 'streetRace';
  route: RaceRouteDef;
  nextCheckpoint: number;
  timeLeft: number;
  rival: THREE.Group;
  rivalX: number;
  rivalZ: number;
  rivalHeading: number;
  rivalIndex: number;
  rivalFinished: boolean;
  message: string;
}

interface TransporterEvent {
  kind: 'cashTransporter';
  routeIndex: number;
  timeLeft: number;
  van: THREE.Group;
  vanX: number;
  vanZ: number;
  vanHeading: number;
  guards: Guard[];
  doorHp: number;
  doorBroken: boolean;
  lootCase: THREE.Group | null;
  caseX: number;
  caseZ: number;
  hasCase: boolean;
  guardTimer: number;
  message: string;
}

type ActiveEvent = RobberyEvent | RaceEvent | TransporterEvent;

interface RaceChallenge {
  route: RaceRouteDef;
  timeLeft: number;
  rival: THREE.Group;
}

interface StuntJump {
  rampId: string;
  startX: number;
  startZ: number;
  maxHeight: number;
  airTime: number;
  spinDegrees: number;
  prevHeading: number;
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/** Strahlen-Kugel-Schnitt (Ray muss normiert sein); liefert Entfernung oder null. */
function raySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
): number | null {
  const ex = cx - ox;
  const ey = cy - oy;
  const ez = cz - oz;
  const b = ex * dx + ey * dy + ez * dz;
  const c = ex * ex + ey * ey + ez * ez - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}

/**
 * Stadtleben (v3.3):
 * - Zufallsereignisse (Ladenüberfall, Straßenrennen-Herausforderung, Geldtransporter-Überfall)
 * - Stunt-Rampen mit Sprungphysik, Zeitlupe, Punkten und Rekord
 * - 20 versteckte Pakete in Stadt und Innenräumen mit Meilensteinen
 * Nutzt bestehende Systeme (Fahrzeuge, Polizei-Fahndung, Save, Audio, Minimap) – kein Backend.
 */
export class CityLifeSystem {
  private readonly scene: THREE.Scene;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly audio: AudioEngine;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly world: World;
  private readonly getPlayerInside: () => { inside: boolean; interiorId: string | null };
  private readonly getInteriorScene: () => THREE.Scene | null;
  private readonly getDay: () => number;
  private readonly isPaused: () => boolean;
  private readonly isMissionActive: () => boolean;
  private readonly setTimeScale: (scale: number) => void;
  private readonly lowQuality: boolean;
  private readonly onMapMarkers: (markers: readonly CityLifeMarker[]) => void;
  private readonly onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;

  private readonly packagesState = new HiddenPackagesState();

  // Versteckte Pakete: einzelne Meshes (Welt) + Gruppe für Innenräume + ein sanftes Licht.
  private readonly packageGeometry: THREE.BoxGeometry;
  private readonly packageMaterial: THREE.MeshBasicMaterial;
  private readonly packageMeshes = new Map<string, THREE.Mesh>();
  private readonly worldPackages = new THREE.Group();
  private readonly interiorPackages = new THREE.Group();
  private readonly packageLight: THREE.PointLight;
  private interiorGroupParent: THREE.Object3D | null = null;

  // Events
  private active: ActiveEvent | null = null;
  private challenge: RaceChallenge | null = null;
  private eventTimer = EVENT_FIRST_DELAY_SEC;
  private lastEventNote = '';

  // Zielmarker (Ring + Lichtsäule) für Events und Renn-Checkpoints.
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly targetGroup: THREE.Group;
  private readonly targetRing: THREE.Mesh;
  private readonly targetBeam: THREE.Mesh;
  private readonly targetMaterial: THREE.MeshBasicMaterial;
  private readonly targetBeamMaterial: THREE.MeshBasicMaterial;
  private targetKey = '';
  private targetActive = false;

  // Stunt
  private jump: StuntJump | null = null;
  private lastStunt: StuntResult | null = null;
  private slowMoTimeout: number | null = null;
  private bannerTimeout: number | null = null;

  // DOM
  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelTitleEl: HTMLSpanElement;
  private readonly panelTimerEl: HTMLSpanElement;
  private readonly panelMsgEl: HTMLDivElement;
  private readonly packageEl: HTMLDivElement;
  private readonly stuntHudEl: HTMLDivElement;
  private readonly stuntHeightEl: HTMLSpanElement;
  private readonly stuntDistanceEl: HTMLSpanElement;
  private readonly stuntSpinEl: HTMLSpanElement;
  private readonly stuntBannerEl: HTMLDivElement;
  private readonly stuntBannerTitleEl: HTMLDivElement;
  private readonly stuntBannerSubEl: HTMLDivElement;

  private readonly unsubscribers: Array<() => void> = [];
  private elapsed = 0;
  private lastPanelKey = '';
  private lastHintText = '';
  private lastPackageText = '';
  private disposed = false;

  constructor(options: CityLifeOptions) {
    this.scene = options.scene;
    this.bus = options.bus;
    this.input = options.input;
    this.audio = options.audio;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.world = options.world;
    this.getPlayerInside = options.getPlayerInside;
    this.getInteriorScene = options.getInteriorScene;
    this.getDay = options.getDay;
    this.isPaused = options.isPaused;
    this.isMissionActive = options.isMissionActive;
    this.setTimeScale = options.setTimeScale;
    this.lowQuality = options.lowQuality;
    this.onMapMarkers = options.onMapMarkers;
    this.onMapTarget = options.onMapTarget;

    // ------------------------------------------------------------ Pakete
    this.packageGeometry = new THREE.BoxGeometry(0.5, 0.4, 0.5);
    this.packageMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    if (this.lowQuality) {
      this.packageMaterial.color.setRGB(0.45, 0.95, 0.62);
    } else {
      this.packageMaterial.color.setRGB(0.5, 1.9, 1.15);
    }
    this.worldPackages.name = 'HiddenPackagesWorld';
    this.interiorPackages.name = 'HiddenPackagesInterior';
    this.interiorPackages.visible = false;
    for (const def of PACKAGES) {
      const mesh = new THREE.Mesh(this.packageGeometry, this.packageMaterial);
      mesh.name = `HiddenPackage_${def.id}`;
      enableBloom(mesh);
      if (def.interiorId) {
        mesh.position.set(def.x, 1.05, def.z);
        this.interiorPackages.add(mesh);
      } else {
        const ground = this.world.getGroundHeight(def.x, def.z);
        mesh.position.set(def.x, ground + 1.05, def.z);
        mesh.rotation.z = 0.16;
        this.worldPackages.add(mesh);
      }
      this.packageMeshes.set(def.id, mesh);
    }
    this.scene.add(this.worldPackages);
    this.packageLight = new THREE.PointLight(0x7dffb2, this.lowQuality ? 0 : 2.2, 9, 2);
    this.packageLight.name = 'HiddenPackageLight';
    this.scene.add(this.packageLight);

    // ------------------------------------------------------------ Zielmarker
    this.ringGeometry = new THREE.TorusGeometry(2.2, 0.15, 8, 32);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.09, 0.09, 9, 8, 1, true);
    this.beamGeometry.translate(0, 4.5, 0);
    this.targetMaterial = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    this.targetMaterial.color.setHex(0xff5a5a).multiplyScalar(2.1);
    this.targetBeamMaterial = new THREE.MeshBasicMaterial({
      toneMapped: false,
      fog: false,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.targetBeamMaterial.color.setHex(0xff5a5a);
    this.targetGroup = new THREE.Group();
    this.targetGroup.name = 'CityLifeTarget';
    this.targetGroup.visible = false;
    this.targetRing = new THREE.Mesh(this.ringGeometry, this.targetMaterial);
    this.targetRing.position.y = 0.14;
    this.targetRing.scale.setScalar(1.15);
    enableBloom(this.targetRing);
    this.targetBeam = new THREE.Mesh(this.beamGeometry, this.targetBeamMaterial);
    this.targetBeam.position.y = 0.05;
    enableBloom(this.targetBeam);
    this.targetGroup.add(this.targetRing, this.targetBeam);
    this.scene.add(this.targetGroup);

    // ------------------------------------------------------------ DOM
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-citylife-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.acceptChallenge();
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-citylife-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-citylife-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-citylife-panel__title';
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-citylife-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl);
    this.panelMsgEl = document.createElement('div');
    this.panelMsgEl.className = 'wg-citylife-panel__msg';
    this.panelEl.append(head, this.panelMsgEl);
    options.root.appendChild(this.panelEl);

    this.packageEl = document.createElement('div');
    this.packageEl.className = 'wg-citylife-packages';
    options.root.appendChild(this.packageEl);

    this.stuntHudEl = document.createElement('div');
    this.stuntHudEl.className = 'wg-stunt-hud';
    this.stuntHudEl.hidden = true;
    const hLabel = document.createElement('span');
    hLabel.innerHTML = 'Höhe <strong></strong>';
    this.stuntHeightEl = hLabel.querySelector('strong') as HTMLSpanElement;
    const dLabel = document.createElement('span');
    dLabel.innerHTML = 'Weite <strong></strong>';
    this.stuntDistanceEl = dLabel.querySelector('strong') as HTMLSpanElement;
    const sLabel = document.createElement('span');
    sLabel.innerHTML = 'Drehung <strong></strong>';
    this.stuntSpinEl = sLabel.querySelector('strong') as HTMLSpanElement;
    this.stuntHudEl.append(hLabel, dLabel, sLabel);
    options.root.appendChild(this.stuntHudEl);

    this.stuntBannerEl = document.createElement('div');
    this.stuntBannerEl.className = 'wg-stunt-banner';
    this.stuntBannerEl.hidden = true;
    this.stuntBannerTitleEl = document.createElement('div');
    this.stuntBannerTitleEl.className = 'wg-stunt-banner__title';
    this.stuntBannerSubEl = document.createElement('div');
    this.stuntBannerSubEl.className = 'wg-stunt-banner__sub';
    this.stuntBannerEl.append(this.stuntBannerTitleEl, this.stuntBannerSubEl);
    options.root.appendChild(this.stuntBannerEl);

    this.emitMarkers();
    this.wireEvents();
    this.syncFromSave();
    this.updatePackageCounter(true);
  }

  // ------------------------------------------------------------ Öffentliche API

  syncFromSave(): void {
    if (this.disposed) return;
    this.packagesState.syncFromSave(this.save.state.citylife.packages);
    this.clearEvent();
    this.dismissChallenge();
    this.cancelJump();
    this.eventTimer = EVENT_FIRST_DELAY_SEC;
    this.lastStunt = null;
    this.updateAllPackageVisuals();
    this.updatePackageCounter(true);
    this.hidePanel();
    this.hideStuntBanner();
  }

  /** Startet ein Event (Scheduler, Debug, Tests). */
  startEvent(kind: CityEventKind): boolean {
    if (this.disposed || this.active || this.challenge) return false;
    if (this.getPlayerInside().inside) return false;
    if (kind === 'storeRobbery') return this.startRobbery();
    if (kind === 'cashTransporter') return this.startTransporter();
    return this.startRace();
  }

  /** Nächste automatische Event-Prüfung sofort auslösen (Debug/Tests). */
  forceNextEvent(): boolean {
    if (this.active || this.challenge) return false;
    this.eventTimer = 0;
    this.advanceScheduler(0);
    return this.active !== null || this.challenge !== null;
  }

  acceptChallenge(): boolean {
    const ch = this.challenge;
    if (!ch || this.active || this.disposed) return false;
    const activeVehicle = this.vehicles.active;
    if (!activeVehicle || activeVehicle.physics.destroyed) {
      this.notify('Für das Rennen brauchst du ein Auto.', 'warning');
      return false;
    }
    if (this.player.controller.cash >= RACE_ENTRY_FEE) {
      this.pay(-RACE_ENTRY_FEE, 'Rennen: Einsatz');
    }
    const rival = ch.rival;
    this.challenge = null;
    this.hideHint();
    this.active = {
      kind: 'streetRace',
      route: ch.route,
      nextCheckpoint: 0,
      timeLeft: ch.route.timeLimitSec,
      rival,
      rivalX: rival.position.x,
      rivalZ: rival.position.z,
      rivalHeading: rival.rotation.y,
      rivalIndex: 0,
      rivalFinished: false,
      message: `Rennen: ${ch.route.name} – Checkpoint 1/${ch.route.checkpoints.length}`,
    };
    this.targetKey = '';
    this.bus.emit('onNotification', {
      text: `Rennen gestartet: ${ch.route.name} – ${ch.route.checkpoints.length} Checkpoints, ${ch.route.timeLimitSec} s!`,
      tone: 'info',
      durationMs: 3200,
    });
    this.audio.playUiClick(880);
    return true;
  }

  dismissChallenge(): void {
    if (!this.challenge) return;
    this.removeObject(this.challenge.rival);
    this.challenge = null;
    this.hideHint();
  }

  getDebugState(): {
    event: { kind: CityEventKind; timeLeft: number; message: string } | null;
    challenge: { routeId: string; timeLeft: number } | null;
    packages: number;
    total: number;
    collected: string[];
    stunt: { height: number; distance: number; spinDegrees: number } | null;
    lastStunt: StuntResult | null;
    eventTimer: number;
    transporterDay: number;
    ramps: number;
    lastEvent: string;
    robbers: Array<{ x: number; z: number; alive: boolean }>;
  } {
    const jump = this.jump;
    const vehicle = this.vehicles.active;
    const distance = jump && vehicle ? Math.hypot(vehicle.physics.x - jump.startX, vehicle.physics.z - jump.startZ) : 0;
    return {
      event: this.active
        ? { kind: this.active.kind, timeLeft: Math.round(this.active.timeLeft * 10) / 10, message: this.active.message }
        : null,
      challenge: this.challenge ? { routeId: this.challenge.route.id, timeLeft: Math.round(this.challenge.timeLeft * 10) / 10 } : null,
      packages: this.packagesState.count,
      total: PACKAGE_COUNT,
      collected: [...this.save.state.citylife.packages],
      stunt: jump && vehicle ? { height: Math.round(vehicle.physics.y * 100) / 100, distance: Math.round(distance * 10) / 10, spinDegrees: Math.round(jump.spinDegrees) } : null,
      lastStunt: this.lastStunt ? { ...this.lastStunt } : null,
      eventTimer: Math.round(this.eventTimer * 10) / 10,
      transporterDay: this.save.state.citylife.transporterDay,
      ramps: STUNT_RAMPS.length,
      lastEvent: this.lastEventNote,
      robbers:
        this.active?.kind === 'storeRobbery'
          ? this.active.robbers.map((r) => ({ x: r.x, z: r.z, alive: r.alive }))
          : [],
    };
  }

  // ------------------------------------------------------------ Frame-Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    // Marker-Puls.
    const pulse = 1.15 * (1 + Math.sin(this.elapsed * 3.1) * 0.05);
    this.targetRing.scale.set(pulse, pulse, pulse);

    const insideInfo = this.getPlayerInside();
    this.updateInteriorPackages(insideInfo, step);
    if (insideInfo.inside) {
      // Drinnen ruhen Events und Stunts; Pakete im Raum werden weiter gesammelt.
      this.updateTargetVisuals();
      this.updatePackageLight();
      return;
    }

    const activeVehicle = this.vehicles.active;
    const onFoot = !activeVehicle || activeVehicle.physics.destroyed;
    const px = onFoot ? this.player.controller.position.x : activeVehicle.physics.x;
    const pz = onFoot ? this.player.controller.position.z : activeVehicle.physics.z;

    this.collectWorldPackages(px, pz, onFoot);
    this.updatePackageVisuals(this.elapsed);
    this.updatePackageLight();

    // Stunt-Sprung Physik/Erkennung.
    this.updateStunt(step, activeVehicle);

    // Laufende Events.
    if (this.active && !this.isPaused()) {
      const ev = this.active;
      if (ev.kind === 'storeRobbery') this.tickRobbery(ev, step);
      else if (ev.kind === 'streetRace') this.tickRace(ev, step);
      else this.tickTransporter(ev, step);
    }

    // Renn-Herausforderung (Annahme per E oder Tipp).
    if (this.challenge) {
      if (this.isPaused()) {
        // Im Pausenmenü läuft die Challenge nicht ab.
      } else if (!activeVehicle || activeVehicle.physics.destroyed) {
        this.dismissChallenge();
      } else {
        this.challenge.timeLeft -= step;
        if (this.challenge.timeLeft <= 0) {
          this.dismissChallenge();
          this.notify('Der Herausforderer ist weg – kein Rennen.', 'info', 2200);
        } else {
          this.showChallengeHint();
          if (this.input.wasPressed('interact')) this.acceptChallenge();
        }
      }
    }

    // Automatischer Event-Takt (nur im freien Spiel, nicht während Mission/Event/Challenge).
    if (!this.isPaused()) this.advanceScheduler(step);

    this.updateTargetVisuals();
    this.updatePanel();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.clearEvent();
    this.dismissChallenge();
    this.cancelJump();
    if (this.slowMoTimeout !== null) window.clearTimeout(this.slowMoTimeout);
    if (this.bannerTimeout !== null) window.clearTimeout(this.bannerTimeout);
    this.worldPackages.removeFromParent();
    this.interiorPackages.removeFromParent();
    this.packageLight.removeFromParent();
    this.packageGeometry.dispose();
    this.packageMaterial.dispose();
    this.targetGroup.removeFromParent();
    this.ringGeometry.dispose();
    this.beamGeometry.dispose();
    this.targetMaterial.dispose();
    this.targetBeamMaterial.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
    this.packageEl.remove();
    this.stuntHudEl.remove();
    this.stuntBannerEl.remove();
    this.onMapTarget(0, 0, false);
    this.onMapMarkers([]);
    this.setTimeScale(1);
  }

  // ------------------------------------------------------------ Scheduler

  private advanceScheduler(dt: number): void {
    if (this.active || this.challenge) return;
    if (this.isMissionActive()) return;
    this.eventTimer -= dt;
    if (this.eventTimer > 0) return;
    this.eventTimer = nextEventDelay();
    const activeVehicle = this.vehicles.active;
    const inVehicle = activeVehicle !== null && !activeVehicle.physics.destroyed;
    const kind = pickEventKind({
      wantedLevel: this.police.wantedSystem.level,
      inVehicle,
      transporterUsedToday: !transporterAvailable(this.save.state.citylife.transporterDay, this.getDay()),
    });
    if (!kind) return;
    if (kind === 'streetRace') this.startChallenge();
    else if (kind === 'storeRobbery') this.startRobbery();
    else this.startTransporter();
  }

  // ------------------------------------------------------------ Event: Ladenüberfall

  private startRobbery(): boolean {
    if (this.active || this.getPlayerInside().inside) return false;
    const pose = this.playerPose();
    let target = ROBBERY_TARGETS[0]!;
    let best = Infinity;
    for (const candidate of ROBBERY_TARGETS) {
      const d = Math.hypot(candidate.x - pose.x, candidate.z - pose.z);
      if (d < best) {
        best = d;
        target = candidate;
      }
    }
    const robbers: Robber[] = [];
    for (let i = 0; i < ROBBERY_ROBBER_COUNT; i += 1) {
      const angle = (i / ROBBERY_ROBBER_COUNT) * Math.PI * 2 + 0.6;
      const x = target.x + Math.cos(angle) * 4.2;
      const z = target.z + Math.sin(angle) * 4.2;
      const mesh = this.makeFigure(0x1b1d24, 0xff3b4e);
      mesh.position.set(x, this.world.getGroundHeight(x, z), z);
      mesh.rotation.y = angle + Math.PI;
      this.scene.add(mesh);
      robbers.push({ mesh, x, z, health: ROBBERY_ROBBER_HEALTH, alive: true, phase: i * 1.7 });
    }
    this.active = {
      kind: 'storeRobbery',
      target,
      timeLeft: ROBBERY_DURATION_SEC,
      policeTimer: ROBBERY_POLICE_DELAY_SEC,
      policeArrived: false,
      robbers,
      message: `Räuber überfallen ${target.name}! Besiege sie für fette Beute.`,
    };
    this.targetKey = '';
    this.audio.playWantedAlert(1);
    this.bus.emit('onNotification', {
      text: `Ladenüberfall: ${target.name} – greif ein, bevor die Räuber fliehen!`,
      tone: 'danger',
      durationMs: 4200,
    });
    this.emitMarkers();
    return true;
  }

  private tickRobbery(ev: RobberyEvent, dt: number): void {
    ev.timeLeft -= dt;
    // Räuber wippen leicht (Lebendigkeit).
    for (const robber of ev.robbers) {
      if (!robber.alive) continue;
      robber.mesh.position.y = this.world.getGroundHeight(robber.x, robber.z) + Math.abs(Math.sin(this.elapsed * 6 + robber.phase)) * 0.08;
    }
    if (!ev.policeArrived) {
      ev.policeTimer -= dt;
      if (ev.policeTimer <= 0) {
        ev.policeArrived = true;
        this.audio.playWantedAlert(2);
        this.notify(`Polizei trifft am Tatort ein: ${ev.target.name}`, 'warning', 3200);
        const pose = this.playerPose();
        if (Math.hypot(pose.x - ev.target.x, pose.z - ev.target.z) <= 45 && this.police.wantedSystem.level < 1) {
          this.police.wantedSystem.addHeat(14, 'Ladenüberfall – Zeuge');
        }
      }
    }
    const alive = ev.robbers.filter((r) => r.alive).length;
    const outcome = robberyOutcome(alive, ev.timeLeft, this.player.controller.dead);
    if (outcome === 'success') {
      this.finishEvent(ev, true, `Ladenüberfall vereitelt! Beute gesichert: +$${ROBBERY_REWARD + ROBBERY_LOOT_BONUS}`, 'success');
      this.reward(ROBBERY_REWARD + ROBBERY_LOOT_BONUS, `Ladenüberfall: ${ev.target.name}`);
    } else if (outcome === 'escaped') {
      this.finishEvent(ev, false, `Die Räuber sind mit der Beute aus ${ev.target.name} entkommen.`, 'danger');
    } else if (outcome === 'player_down') {
      this.finishEvent(ev, false, 'Ladenüberfall abgebrochen – du bist ausgeschieden.', 'danger');
    }
  }

  // ------------------------------------------------------------ Event: Straßenrennen

  private startChallenge(): boolean {
    if (this.active || this.challenge || this.getPlayerInside().inside) return false;
    const activeVehicle = this.vehicles.active;
    if (!activeVehicle || activeVehicle.physics.destroyed) return false;
    const p = activeVehicle.physics;
    const route = pickRaceRoute(p.x, p.z);
    const rival = this.makeCarMesh(0x38f0ff, 1.9, 1.05, 4.3);
    const rx = p.x - Math.cos(p.heading) * 3.4;
    const rz = p.z + Math.sin(p.heading) * 3.4;
    rival.position.set(rx, 0, rz);
    rival.rotation.y = p.heading;
    this.scene.add(rival);
    this.challenge = { route, timeLeft: RACE_CHALLENGE_WINDOW_SEC, rival };
    this.audio.playUiClick(720);
    this.bus.emit('onNotification', {
      text: `Ein Raser fordert dich heraus: ${route.name} – E zum Annehmen!`,
      tone: 'info',
      durationMs: 3600,
    });
    this.showChallengeHint();
    return true;
  }

  private startRace(): boolean {
    if (this.active || this.getPlayerInside().inside) return false;
    const activeVehicle = this.vehicles.active;
    if (!activeVehicle || activeVehicle.physics.destroyed) return false;
    if (!this.startChallenge()) return false;
    return this.acceptChallenge();
  }

  private tickRace(ev: RaceEvent, dt: number): void {
    ev.timeLeft -= dt;
    const activeVehicle = this.vehicles.active;
    if (!activeVehicle || activeVehicle.physics.destroyed) {
      this.finishEvent(ev, false, 'Rennen verloren: Fahrzeug verlassen oder zerstört.', 'danger');
      return;
    }
    const p = activeVehicle.physics;

    // Herausforderer fährt die Checkpoints ab.
    if (!ev.rivalFinished) {
      const target = ev.route.checkpoints[ev.rivalIndex];
      if (target) {
        const dx = target.x - ev.rivalX;
        const dz = target.z - ev.rivalZ;
        const dist = Math.hypot(dx, dz);
        if (dist <= 7) {
          ev.rivalIndex += 1;
          if (ev.rivalIndex >= ev.route.checkpoints.length) {
            ev.rivalFinished = true;
            this.notify('Der Herausforderer ist im Ziel – jetzt zählt jede Sekunde!', 'warning', 3000);
          }
        } else {
          const step = Math.min(dist, RACE_RIVAL_SPEED * dt);
          ev.rivalX += (dx / dist) * step;
          ev.rivalZ += (dz / dist) * step;
          ev.rivalHeading = Math.atan2(dx, dz);
        }
      }
    }
    ev.rival.position.set(ev.rivalX, 0, ev.rivalZ);
    ev.rival.rotation.y = ev.rivalHeading;

    // Spieler-Checkpoints.
    if (ev.nextCheckpoint < ev.route.checkpoints.length) {
      const progress = advanceCheckpoints(ev.route.checkpoints, ev.nextCheckpoint, p.x, p.z);
      if (progress.hit) {
        ev.nextCheckpoint = progress.index;
        this.audio.playPickup();
        if (progress.finished) {
          const won = !ev.rivalFinished;
          if (won) {
            this.finishEvent(ev, true, `Rennen gewonnen: ${ev.route.name}! Preisgeld +$${RACE_REWARD}`, 'success');
            this.reward(RACE_REWARD, `Straßenrennen: ${ev.route.name}`);
          } else {
            this.finishEvent(ev, false, 'Rennen verloren: Der Herausforderer war zuerst im Ziel.', 'danger');
          }
          return;
        }
        ev.message = `Rennen: ${ev.route.name} – Checkpoint ${ev.nextCheckpoint + 1}/${ev.route.checkpoints.length}`;
        this.notify(`Checkpoint ${ev.nextCheckpoint}/${ev.route.checkpoints.length}!`, 'info', 1600);
        this.targetKey = '';
      }
    }

    if (ev.timeLeft <= 0) {
      this.finishEvent(ev, false, 'Rennen verloren: Zeit abgelaufen.', 'danger');
    }
  }

  // ------------------------------------------------------------ Event: Geldtransporter

  private startTransporter(): boolean {
    if (this.active || this.getPlayerInside().inside) return false;
    const day = this.getDay();
    if (!transporterAvailable(this.save.state.citylife.transporterDay, day)) {
      this.notify('Der Geldtransporter ist heute schon gefahren – morgen wieder.', 'info', 3000);
      return false;
    }
    const start = TRANSPORTER_ROUTE[0]!;
    const next = TRANSPORTER_ROUTE[1] ?? start;
    const heading = Math.atan2(next.x - start.x, next.z - start.z);
    const van = this.makeVanMesh();
    van.position.set(start.x, 0, start.z);
    van.rotation.y = heading;
    this.scene.add(van);
    const guards: Guard[] = [];
    for (let i = 0; i < 2; i += 1) {
      const mesh = this.makeFigure(0x2a3140, 0xffd23f);
      const gx = start.x - Math.sin(heading) * (2.5 + i * 2.2) - Math.cos(heading) * (i === 0 ? 2.2 : -2.2);
      const gz = start.z - Math.cos(heading) * (2.5 + i * 2.2) + Math.sin(heading) * (i === 0 ? 2.2 : -2.2);
      mesh.position.set(gx, this.world.getGroundHeight(gx, gz), gz);
      this.scene.add(mesh);
      guards.push({ mesh, x: gx, z: gz });
    }
    // Einmal pro Spieltag: sofort im Save vermerken (kein Geld-Drucken).
    this.save.updateCitylife({ transporterDay: day });
    this.active = {
      kind: 'cashTransporter',
      routeIndex: 1 % TRANSPORTER_ROUTE.length,
      timeLeft: TRANSPORTER_DURATION_SEC,
      van,
      vanX: start.x,
      vanZ: start.z,
      vanHeading: heading,
      guards,
      doorHp: TRANSPORTER_DOOR_HP,
      doorBroken: false,
      lootCase: null,
      caseX: 0,
      caseZ: 0,
      hasCase: false,
      guardTimer: 0,
      message: 'Geldtransporter unterwegs – Tür mit Waffe oder Nahkampf aufbrechen!',
    };
    this.targetKey = '';
    this.audio.playWantedAlert(1);
    this.bus.emit('onNotification', {
      text: 'Geldtransporter gesichtet! Überfalle ihn – aber nur einmal pro Tag.',
      tone: 'warning',
      durationMs: 4200,
    });
    this.emitMarkers();
    return true;
  }

  private tickTransporter(ev: TransporterEvent, dt: number): void {
    ev.timeLeft -= dt;
    const routeLen = TRANSPORTER_ROUTE.length;
    const next = TRANSPORTER_ROUTE[ev.routeIndex % routeLen]!;
    const dx = next.x - ev.vanX;
    const dz = next.z - ev.vanZ;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.6) {
      ev.routeIndex = (ev.routeIndex + 1) % routeLen;
      if (ev.routeIndex === 0) ev.routeIndex = 1 % routeLen;
    } else {
      const step = Math.min(dist, TRANSPORTER_SPEED * dt);
      ev.vanX += (dx / dist) * step;
      ev.vanZ += (dz / dist) * step;
      ev.vanHeading = Math.atan2(dx, dz);
    }
    ev.van.position.set(ev.vanX, 0, ev.vanZ);
    ev.van.rotation.y = ev.vanHeading;

    const fwdX = Math.sin(ev.vanHeading);
    const fwdZ = Math.cos(ev.vanHeading);
    const rightX = -Math.cos(ev.vanHeading);
    const rightZ = Math.sin(ev.vanHeading);
    for (let i = 0; i < ev.guards.length; i += 1) {
      const guard = ev.guards[i]!;
      const side = i === 0 ? 2.3 : -2.3;
      guard.x = ev.vanX - fwdX * 2.4 + rightX * side;
      guard.z = ev.vanZ - fwdZ * 2.4 + rightZ * side;
      guard.mesh.position.set(guard.x, this.world.getGroundHeight(guard.x, guard.z), guard.z);
      guard.mesh.rotation.y = ev.vanHeading;
    }

    const pose = this.playerPose();

    // Geldkoffer liegt nach dem Aufbrechen neben dem Transporter.
    if (ev.doorBroken && !ev.hasCase && ev.lootCase) {
      if (Math.hypot(pose.x - ev.caseX, pose.z - ev.caseZ) <= 3.4) {
        ev.hasCase = true;
        this.removeObject(ev.lootCase);
        ev.lootCase = null;
        this.police.wantedSystem.addHeat(TRANSPORTER_HEAT, 'Geldtransporter-Überfall');
        this.audio.playWantedAlert(Math.max(2, this.police.wantedSystem.level));
        ev.message = `Geldkoffer gesichert! Bringe ihn zum Hehler: ${FENCE_SPOT.label}`;
        this.bus.emit('onNotification', {
          text: `Geldkoffer gesichert! Fahndung läuft – bring ihn zum Hehler (${FENCE_SPOT.label}).`,
          tone: 'danger',
          durationMs: 4200,
        });
        this.targetKey = '';
      }
    }

    // Sicherheitspersonal schießt, solange die Tür offen ist und der Koffer noch nicht abgeliefert wurde.
    if (ev.doorBroken) {
      ev.guardTimer -= dt;
      if (ev.guardTimer <= 0) {
        ev.guardTimer = TRANSPORTER_GUARD_INTERVAL_SEC;
        let inRange = false;
        for (const guard of ev.guards) {
          if (Math.hypot(guard.x - pose.x, guard.z - pose.z) <= TRANSPORTER_GUARD_RANGE) inRange = true;
        }
        if (inRange && !this.player.controller.dead) {
          this.player.controller.applyDamage(TRANSPORTER_GUARD_DAMAGE, 'Geldtransporter-Sicherheit');
          this.audio.playHurt();
        }
      }
    }

    // Abliefern beim Hehler.
    if (ev.hasCase && Math.hypot(pose.x - FENCE_SPOT.x, pose.z - FENCE_SPOT.z) <= 8.5) {
      this.finishEvent(ev, true, `Geldkoffer beim Hehler abgeliefert: +$${TRANSPORTER_REWARD}`, 'success');
      this.reward(TRANSPORTER_REWARD, 'Geldtransporter: Beute');
      return;
    }

    if (ev.timeLeft <= 0) {
      this.finishEvent(ev, false, 'Der Geldtransporter ist entkommen – Event verfallen.', 'warning');
    }
  }

  private breakTransporterDoor(ev: TransporterEvent): void {
    if (ev.doorBroken) return;
    ev.doorBroken = true;
    ev.doorHp = 0;
    const rightX = -Math.cos(ev.vanHeading);
    const rightZ = Math.sin(ev.vanHeading);
    ev.caseX = ev.vanX + rightX * 2.6;
    ev.caseZ = ev.vanZ + rightZ * 2.6;
    const loot = this.makeCaseMesh();
    loot.position.set(ev.caseX, this.world.getGroundHeight(ev.caseX, ev.caseZ) + 0.45, ev.caseZ);
    this.scene.add(loot);
    ev.lootCase = loot;
    ev.guardTimer = 0.8;
    ev.message = 'Tür aufgebrochen! Schnapp dir den Geldkoffer!';
    this.audio.playImpact(1.2, true);
    this.audio.playExplosion(0.5);
    this.bus.emit('onNotification', {
      text: 'Geldtransporter-Tür aufgebrochen! Sicherheitspersonal eröffnet das Feuer!',
      tone: 'danger',
      durationMs: 3600,
    });
    this.targetKey = '';
  }

  // ------------------------------------------------------------ Events: gemeinsam

  private finishEvent(ev: ActiveEvent, success: boolean, message: string, tone: 'info' | 'success' | 'warning' | 'danger'): void {
    if (this.active === ev) this.active = null;
    if (ev.kind === 'storeRobbery') {
      for (const robber of ev.robbers) this.removeObject(robber.mesh);
    } else if (ev.kind === 'streetRace') {
      this.removeObject(ev.rival);
    } else {
      this.removeObject(ev.van);
      for (const guard of ev.guards) this.removeObject(guard.mesh);
      if (ev.lootCase) this.removeObject(ev.lootCase);
    }
    const data = this.save.state.citylife;
    this.save.updateCitylife({
      eventsCompleted: data.eventsCompleted + (success ? 1 : 0),
      eventsFailed: data.eventsFailed + (success ? 0 : 1),
    });
    this.save.save('auto');
    this.lastEventNote = `${CITY_EVENT_LABELS[ev.kind]}: ${message}`;
    this.hidePanel();
    this.targetGroup.visible = false;
    this.targetKey = '';
    if (this.targetActive) {
      this.targetActive = false;
      this.onMapTarget(0, 0, false);
    }
    this.emitMarkers();
    this.bus.emit('onNotification', { text: message, tone, durationMs: 4600 });
    this.bus.emit('onMissionUpdate', {
      missionId: `event-${ev.kind}`,
      status: success ? 'completed' : 'failed',
      checkpointIndex: success ? 1 : 0,
      checkpointTotal: 1,
      timeLeftSec: null,
      message,
    });
    this.audio.playPickup();
  }

  private clearEvent(): void {
    const ev = this.active;
    if (!ev) {
      this.hidePanel();
      this.targetGroup.visible = false;
      if (this.targetActive) {
        this.targetActive = false;
        this.onMapTarget(0, 0, false);
      }
      return;
    }
    if (ev.kind === 'storeRobbery') {
      for (const robber of ev.robbers) this.removeObject(robber.mesh);
    } else if (ev.kind === 'streetRace') {
      this.removeObject(ev.rival);
    } else {
      this.removeObject(ev.van);
      for (const guard of ev.guards) this.removeObject(guard.mesh);
      if (ev.lootCase) this.removeObject(ev.lootCase);
    }
    this.active = null;
    this.hidePanel();
    this.targetGroup.visible = false;
    this.targetKey = '';
    if (this.targetActive) {
      this.targetActive = false;
      this.onMapTarget(0, 0, false);
    }
    this.emitMarkers();
  }

  private handleWeaponFire(event: WebGtaEvents['onWeaponFire']): void {
    const ev = this.active;
    if (!ev) return;
    const def = WEAPONS[event.weaponId];
    if (!def) return;
    let dx = event.direction.x;
    let dy = event.direction.y;
    let dz = event.direction.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    dx /= len;
    dy /= len;
    dz /= len;
    const range = Math.max(2.6, def.range);
    const damage = Math.max(10, def.damage);

    if (ev.kind === 'storeRobbery') {
      let hitAny = false;
      for (const robber of ev.robbers) {
        if (!robber.alive) continue;
        const t = raySphere(event.origin.x, event.origin.y, event.origin.z, dx, dy, dz, robber.x, 1.0, robber.z, 1.0);
        if (t === null || t > range) continue;
        hitAny = true;
        robber.health -= damage;
        if (robber.health <= 0) {
          robber.alive = false;
          this.removeObject(robber.mesh);
          const left = ev.robbers.filter((r) => r.alive).length;
          this.notify(left > 0 ? `Räuber ausgeschaltet – noch ${left}!` : 'Alle Räuber ausgeschaltet!', 'success', 2000);
        }
      }
      if (hitAny) {
        this.audio.playImpact(0.6, false);
        this.targetKey = '';
      }
    } else if (ev.kind === 'cashTransporter' && !ev.doorBroken) {
      const t = raySphere(event.origin.x, event.origin.y, event.origin.z, dx, dy, dz, ev.vanX, 1.2, ev.vanZ, 2.9);
      if (t === null || t > range) return;
      ev.doorHp -= damage;
      this.audio.playImpact(0.8, true);
      if (ev.doorHp <= 0) this.breakTransporterDoor(ev);
      else ev.message = `Transporter-Tür: ${Math.max(0, Math.round((ev.doorHp / TRANSPORTER_DOOR_HP) * 100))} % – weiter draufhalten!`;
    }
  }

  // ------------------------------------------------------------ Zielmarker / Panel / Karte

  private activeTarget(): { x: number; z: number; color: string } | null {
    const ev = this.active;
    if (!ev) return null;
    if (ev.kind === 'storeRobbery') return { x: ev.target.x, z: ev.target.z, color: CITY_EVENT_COLORS.storeRobbery };
    if (ev.kind === 'streetRace') {
      const cp = ev.route.checkpoints[Math.min(ev.nextCheckpoint, ev.route.checkpoints.length - 1)];
      if (!cp) return null;
      return { x: cp.x, z: cp.z, color: CITY_EVENT_COLORS.streetRace };
    }
    if (ev.hasCase) return { x: FENCE_SPOT.x, z: FENCE_SPOT.z, color: '#5cffa8' };
    if (ev.doorBroken && ev.lootCase) return { x: ev.caseX, z: ev.caseZ, color: '#ffd23f' };
    return { x: ev.vanX, z: ev.vanZ, color: CITY_EVENT_COLORS.cashTransporter };
  }

  private updateTargetVisuals(): void {
    const target = this.activeTarget();
    if (!target) {
      this.targetGroup.visible = false;
      if (this.targetActive) {
        this.targetActive = false;
        this.onMapTarget(0, 0, false);
      }
      this.targetKey = '';
      return;
    }
    const key = `${this.active?.kind ?? ''}|${Math.round(target.x)}|${Math.round(target.z)}|${target.color}`;
    if (key !== this.targetKey) {
      this.targetKey = key;
      const ground = this.world.getGroundHeight(target.x, target.z);
      this.targetGroup.position.set(target.x, Number.isFinite(ground) ? Math.max(0, ground) : 0, target.z);
      const color = new THREE.Color(target.color);
      this.targetMaterial.color.copy(color).multiplyScalar(2.1);
      this.targetBeamMaterial.color.copy(color);
      this.onMapTarget(target.x, target.z, true, target.color);
      this.targetActive = true;
    }
    this.targetGroup.visible = true;
  }

  private updatePanel(): void {
    const ev = this.active;
    if (!ev) {
      this.hidePanel();
      return;
    }
    const accent = CITY_EVENT_COLORS[ev.kind];
    const timer = formatTime(ev.timeLeft);
    const key = `${ev.kind}|${ev.message}|${Math.ceil(ev.timeLeft)}`;
    if (key === this.lastPanelKey) return;
    this.lastPanelKey = key;
    this.panelEl.style.setProperty('--cl-accent', accent);
    this.panelTitleEl.textContent = CITY_EVENT_LABELS[ev.kind].toUpperCase();
    this.panelTimerEl.textContent = timer;
    this.panelTimerEl.classList.toggle('is-low', ev.timeLeft <= 10);
    this.panelMsgEl.textContent = ev.message;
    if (this.panelEl.hidden) this.panelEl.hidden = false;
  }

  private hidePanel(): void {
    if (!this.panelEl.hidden) this.panelEl.hidden = true;
    this.lastPanelKey = '';
  }

  private showChallengeHint(): void {
    const ch = this.challenge;
    if (!ch) return;
    const text = `E: Rennen „${ch.route.name}“ annehmen · Einsatz $${RACE_ENTRY_FEE} · noch ${Math.ceil(ch.timeLeft)} s`;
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

  private emitMarkers(): void {
    const markers: CityLifeMarker[] = STUNT_RAMPS.map((ramp) => ({
      x: ramp.x,
      z: ramp.z,
      color: '#ff5fd2',
      label: RAMP_LABELS[ramp.id] ?? ramp.id,
    }));
    const ev = this.active;
    if (ev) {
      if (ev.kind === 'storeRobbery') {
        markers.push({ x: ev.target.x, z: ev.target.z, color: CITY_EVENT_COLORS.storeRobbery, label: `Ladenüberfall: ${ev.target.name}` });
      } else if (ev.kind === 'streetRace') {
        const cp = ev.route.checkpoints[Math.min(ev.nextCheckpoint, ev.route.checkpoints.length - 1)];
        if (cp) markers.push({ x: cp.x, z: cp.z, color: CITY_EVENT_COLORS.streetRace, label: `Rennen: ${ev.route.name}` });
      } else {
        markers.push({ x: FENCE_SPOT.x, z: FENCE_SPOT.z, color: '#5cffa8', label: FENCE_SPOT.label });
      }
    }
    this.onMapMarkers(markers);
  }

  // ------------------------------------------------------------ Stunt-Rampen

  private updateStunt(dt: number, activeVehicle: VehicleEntryRef | null): void {
    const physics = activeVehicle && !activeVehicle.physics.destroyed ? activeVehicle.physics : null;
    if (this.jump) {
      if (!physics) {
        this.cancelJump();
        return;
      }
      // Senkrechte Bewegung (Schwerkraft) und Drehung in der Luft.
      physics.airborne = true;
      physics.y += physics.vy * dt;
      physics.vy -= STUNT_GRAVITY * dt;
      const delta = normalizeAngle(physics.heading - this.jump.prevHeading);
      this.jump.prevHeading = physics.heading;
      this.jump.spinDegrees += delta;
      this.jump.airTime += dt;
      if (physics.y > this.jump.maxHeight) this.jump.maxHeight = physics.y;
      const distance = Math.hypot(physics.x - this.jump.startX, physics.z - this.jump.startZ);
      this.updateStuntHud(physics.y, distance, this.jump.spinDegrees);
      if (physics.y <= 0) {
        const impactSpeed = Math.max(0, -physics.vy);
        const spinDegrees = Math.abs(this.jump.spinDegrees);
        const distanceM = Math.hypot(physics.x - this.jump.startX, physics.z - this.jump.startZ);
        const result = computeStuntScore({
          distanceM,
          maxHeightM: this.jump.maxHeight,
          spinDegrees,
          airTimeSec: this.jump.airTime,
          cleanLanding: impactSpeed <= 13,
        });
        physics.y = 0;
        physics.vy = 0;
        physics.airborne = false;
        this.jump = null;
        this.hideStuntHud();
        this.landStunt(result, distanceM, spinDegrees);
      }
      return;
    }
    if (!physics) return;

    // Auf einer Rampe? (Auffahrtrichtung = lokale +X der Rampe.)
    let onRamp = false;
    for (const ramp of STUNT_RAMPS) {
      const local = this.rampLocal(ramp, physics.x, physics.z);
      if (local === null) continue;
      const forwardX = Math.cos(ramp.yaw);
      const forwardZ = -Math.sin(ramp.yaw);
      const along = physics.vx * forwardX + physics.vz * forwardZ;
      if (along < STUNT_MIN_LAUNCH_SPEED) continue;
      onRamp = true;
      physics.y = local.height;
      if (local.t >= 0.88) {
        physics.airborne = true;
        physics.vy = along * (ramp.height / ramp.length) * 1.55 + 1.0;
        this.jump = {
          rampId: ramp.id,
          startX: physics.x,
          startZ: physics.z,
          maxHeight: physics.y,
          airTime: 0,
          spinDegrees: 0,
          prevHeading: physics.heading,
        };
        this.triggerSlowMo();
        this.audio.playUiClick(520);
        this.updateStuntHud(physics.y, 0, 0);
      }
      break;
    }
    if (!onRamp) physics.y = 0;
  }

  private rampLocal(ramp: StuntRamp, x: number, z: number): { t: number; height: number } | null {
    const dx = x - ramp.x;
    const dz = z - ramp.z;
    const cos = Math.cos(-ramp.yaw);
    const sin = Math.sin(-ramp.yaw);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) > ramp.length / 2 || Math.abs(lz) > ramp.width / 2) return null;
    const t = (lx + ramp.length / 2) / ramp.length;
    return { t, height: Math.max(0, t) * ramp.height };
  }

  private triggerSlowMo(): void {
    if (this.lowQuality) return;
    this.setTimeScale(STUNT_SLOWMO_FACTOR);
    if (this.slowMoTimeout !== null) window.clearTimeout(this.slowMoTimeout);
    this.slowMoTimeout = window.setTimeout(() => {
      this.slowMoTimeout = null;
      if (!this.disposed) this.setTimeScale(1);
    }, STUNT_SLOWMO_MS);
  }

  private landStunt(result: StuntResult, distanceM: number, spinDegrees: number): void {
    this.lastStunt = result;
    const data = this.save.state.citylife;
    const isRecord = result.points > data.stuntBestScore;
    this.save.updateCitylife({
      stuntBestScore: Math.max(data.stuntBestScore, result.points),
      stuntBestDistance: Math.max(data.stuntBestDistance, Math.round(distanceM * 10) / 10),
      stuntBestSpin: Math.max(data.stuntBestSpin, Math.round(spinDegrees)),
      stuntsLanded: data.stuntsLanded + 1,
    });
    if (result.money > 0) this.reward(result.money, 'Stunt-Aktion');
    this.save.save('auto');
    const spinText = result.spins > 0 ? ` · ${result.spins * 360}° Drehung` : '';
    this.showStuntBanner(
      'STUNT-AKTION ERFOLGREICH',
      `${result.points} P · Note ${result.rating} · +$${result.money}${spinText}${isRecord ? ' · NEUER REKORD!' : ''}`,
    );
    this.audio.playPickup();
    this.audio.playUiClick(1040);
    this.bus.emit('onNotification', {
      text: `Stunt geglückt: ${Math.round(distanceM)} m weit${spinText} – +$${result.money}`,
      tone: 'success',
      durationMs: 3600,
    });
  }

  private cancelJump(): void {
    this.jump = null;
    this.hideStuntHud();
    if (this.slowMoTimeout !== null) {
      window.clearTimeout(this.slowMoTimeout);
      this.slowMoTimeout = null;
      if (!this.disposed) this.setTimeScale(1);
    }
  }

  private updateStuntHud(height: number, distance: number, spinDegrees: number): void {
    this.stuntHeightEl.textContent = `${height.toFixed(1)} m`;
    this.stuntDistanceEl.textContent = `${distance.toFixed(0)} m`;
    this.stuntSpinEl.textContent = `${Math.round(Math.abs(spinDegrees))}°`;
    if (this.stuntHudEl.hidden) this.stuntHudEl.hidden = false;
  }

  private hideStuntHud(): void {
    if (!this.stuntHudEl.hidden) this.stuntHudEl.hidden = true;
  }

  private showStuntBanner(title: string, sub: string): void {
    this.stuntBannerTitleEl.textContent = title;
    this.stuntBannerSubEl.textContent = sub;
    this.stuntBannerEl.hidden = false;
    // Animation neu starten.
    this.stuntBannerEl.style.animation = 'none';
    void this.stuntBannerEl.offsetWidth;
    this.stuntBannerEl.style.animation = '';
    if (this.bannerTimeout !== null) window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.bannerTimeout = null;
      if (!this.disposed) this.hideStuntBanner();
    }, 3400);
  }

  private hideStuntBanner(): void {
    if (!this.stuntBannerEl.hidden) this.stuntBannerEl.hidden = true;
  }

  // ------------------------------------------------------------ Versteckte Pakete

  private collectWorldPackages(px: number, pz: number, onFoot: boolean): void {
    const radius = onFoot ? PACKAGE_PICKUP_RADIUS : PACKAGE_VEHICLE_RADIUS;
    const radiusSq = radius * radius;
    for (const def of PACKAGES) {
      if (def.interiorId) continue;
      if (this.packagesState.has(def.id)) continue;
      const dx = def.x - px;
      const dz = def.z - pz;
      if (dx * dx + dz * dz > radiusSq) continue;
      this.collectPackage(def.id);
    }
  }

  private updateInteriorPackages(info: { inside: boolean; interiorId: string | null }, dt: number): void {
    void dt;
    const scene = info.inside ? this.getInteriorScene() : null;
    if (scene) {
      if (this.interiorGroupParent !== scene) {
        this.interiorPackages.removeFromParent();
        scene.add(this.interiorPackages);
        this.interiorGroupParent = scene;
      }
      this.interiorPackages.visible = true;
    } else {
      if (this.interiorGroupParent !== null) {
        this.interiorPackages.removeFromParent();
        this.interiorGroupParent = null;
      }
      this.interiorPackages.visible = false;
    }
    for (const def of PACKAGES) {
      if (!def.interiorId) continue;
      const mesh = this.packageMeshes.get(def.id);
      if (mesh) mesh.visible = !this.packagesState.has(def.id) && info.inside && info.interiorId === def.interiorId;
    }
    if (!info.inside || !info.interiorId) return;
    const pos = this.player.controller.position;
    for (const def of PACKAGES) {
      if (def.interiorId !== info.interiorId) continue;
      if (this.packagesState.has(def.id)) continue;
      if (Math.hypot(def.x - pos.x, def.z - pos.z) <= PACKAGE_PICKUP_RADIUS) this.collectPackage(def.id);
    }
  }

  private collectPackage(id: string): void {
    const def = PACKAGES.find((p) => p.id === id);
    if (!def) return;
    const result = this.packagesState.collect(id);
    if (!result.ok || !result.id || !result.count) return;
    const data = this.save.state.citylife;
    const packages = data.packages.includes(id) ? data.packages : [...data.packages, id];
    const claimed = new Set(data.milestones);
    let milestoneText = '';
    const milestone = result.milestone;
    if (milestone && !claimed.has(milestone.count)) {
      claimed.add(milestone.count);
      this.reward(milestone.cash, `Paket-Meilenstein ${milestone.count}`);
      if (milestone.armor > 0) {
        this.player.controller.armor = Math.min(100, this.player.controller.armor + milestone.armor);
      }
      if (milestone.ammo) {
        this.player.combat.addAllAmmo();
      }
      if (milestone.vehicle) {
        const before = this.save.state.garage.owned.includes(milestone.vehicle);
        this.save.addOwnedVehicle(milestone.vehicle);
        if (!before && milestone.count === PACKAGE_COUNT) {
          this.bus.emit('onNotification', {
            text: 'Besonderes Fahrzeug „Falke GP“ für deine Garage freigeschaltet!',
            tone: 'success',
            durationMs: 4600,
          });
        }
      }
      milestoneText = ` · Meilenstein: ${milestone.label}`;
    }
    this.save.updateCitylife({ packages, milestones: [...claimed].sort((a, b) => a - b) });
    this.save.save('auto');
    this.audio.playPickup();
    this.audio.playUiClick(1320);
    this.updateAllPackageVisuals();
    this.updatePackageCounter(true);
    this.bus.emit('onPickup', {
      kind: 'cash',
      amount: milestone ? milestone.cash : 0,
      label: `Verstecktes Paket ${result.count}/${result.total}`,
    });
    this.bus.emit('onNotification', {
      text: `Verstecktes Paket ${result.count}/${result.total}: ${def.label}${milestoneText}`,
      tone: 'success',
      durationMs: milestone ? 4600 : 2600,
    });
  }

  private updateAllPackageVisuals(): void {
    for (const def of PACKAGES) {
      const mesh = this.packageMeshes.get(def.id);
      if (!mesh) continue;
      if (def.interiorId) mesh.visible = false;
      else mesh.visible = !this.packagesState.has(def.id);
    }
  }

  private updatePackageVisuals(elapsed: number): void {
    for (let i = 0; i < PACKAGES.length; i += 1) {
      const def = PACKAGES[i]!;
      if (def.interiorId) continue;
      const mesh = this.packageMeshes.get(def.id);
      if (!mesh || !mesh.visible) continue;
      const ground = this.world.getGroundHeight(def.x, def.z);
      mesh.position.y = ground + 1.05 + Math.sin(elapsed * 2.1 + i * 0.7) * 0.12;
      mesh.rotation.y = elapsed * 1.1 + i * 0.7;
    }
  }

  private updatePackageLight(): void {
    if (this.lowQuality) {
      this.packageLight.intensity = 0;
      return;
    }
    const info = this.getPlayerInside();
    const pos = this.player.controller.position;
    let bestDist = Infinity;
    let bx = 0;
    let by = 0;
    let bz = 0;
    if (info.inside && info.interiorId) {
      for (const def of PACKAGES) {
        if (def.interiorId !== info.interiorId || this.packagesState.has(def.id)) continue;
        const d = Math.hypot(def.x - pos.x, def.z - pos.z);
        if (d < bestDist) {
          bestDist = d;
          bx = def.x;
          by = 1.2;
          bz = def.z;
        }
      }
      if (!Number.isFinite(bestDist)) {
        this.packageLight.position.set(pos.x, 2, pos.z);
        this.packageLight.intensity = 0;
        return;
      }
      this.packageLight.parent?.remove(this.packageLight);
      const scene = this.getInteriorScene();
      if (scene) scene.add(this.packageLight);
      this.packageLight.position.set(bx, by, bz);
      this.packageLight.intensity = bestDist <= 22 ? 2.6 : 0;
      return;
    }
    if (this.packageLight.parent !== this.scene) {
      this.packageLight.parent?.remove(this.packageLight);
      this.scene.add(this.packageLight);
    }
    for (const def of PACKAGES) {
      if (def.interiorId || this.packagesState.has(def.id)) continue;
      const d = Math.hypot(def.x - pos.x, def.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        bx = def.x;
        by = this.world.getGroundHeight(def.x, def.z) + 1.3;
        bz = def.z;
      }
    }
    if (!Number.isFinite(bestDist) || bestDist > 65) {
      this.packageLight.intensity = 0;
      return;
    }
    this.packageLight.position.set(bx, by, bz);
    this.packageLight.intensity = 2.4;
  }

  private updatePackageCounter(force = false): void {
    const text = `Versteckte Pakete: ${this.packagesState.count}/${PACKAGE_COUNT}`;
    if (!force && text === this.lastPackageText) return;
    this.lastPackageText = text;
    if (this.packageEl.textContent !== text) this.packageEl.textContent = text;
    this.packageEl.hidden = false;
  }

  // ------------------------------------------------------------ Geometrie-Hilfen

  private makeFigure(bodyColor: number, accentColor: number): THREE.Group {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.75, metalness: 0.1 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.5, metalness: 0.1 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.75, 4, 10), bodyMat);
    body.position.y = 0.95;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), accentMat);
    head.position.y = 1.72;
    group.add(body, head);
    return group;
  }

  private makeCarMesh(color: number, width: number, height: number, length: number): THREE.Group {
    const group = new THREE.Group();
    const paintMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0e1622, roughness: 0.2, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.6, length), paintMat);
    body.position.y = 0.62;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, height * 0.5, length * 0.46), glassMat);
    cabin.position.set(0, 1.08, -0.15);
    group.add(body, cabin);
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.9 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.position.set(sx * (width / 2 - 0.02), 0.36, sz * (length * 0.31));
        group.add(wheel);
      }
    }
    return group;
  }

  private makeVanMesh(): THREE.Group {
    const group = new THREE.Group();
    const paintMat = new THREE.MeshStandardMaterial({ color: 0x3c4654, roughness: 0.5, metalness: 0.4 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffc23a, roughness: 0.4, metalness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.3, 5.4), paintMat);
    body.position.y = 1.5;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.32, 5.44), stripeMat);
    stripe.position.y = 1.15;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 1.4), new THREE.MeshStandardMaterial({ color: 0x0e1622, roughness: 0.2 }));
    cabin.position.set(0, 2.1, 1.85);
    group.add(body, stripe, cabin);
    const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.9 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1.7, 1.7]) {
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.position.set(sx * 1.18, 0.48, sz);
        group.add(wheel);
      }
    }
    return group;
  }

  private makeCaseMesh(): THREE.Group {
    const group = new THREE.Group();
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x1c2430, roughness: 0.5, metalness: 0.3 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.3, metalness: 0.7, emissive: 0x664400, emissiveIntensity: 0.6 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.38), caseMat);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.57, 0.4), goldMat);
    group.add(box, band);
    return group;
  }

  private removeObject(object: THREE.Object3D): void {
    object.removeFromParent();
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((m) => m.dispose());
      else material?.dispose();
    });
  }

  // ------------------------------------------------------------ Hilfen

  private playerPose(): { x: number; z: number } {
    const active = this.vehicles.active;
    if (active && !active.physics.destroyed) return { x: active.physics.x, z: active.physics.z };
    const pos = this.player.controller.position;
    return { x: pos.x, z: pos.z };
  }

  private reward(amount: number, label: string): void {
    if (amount === 0) return;
    this.player.controller.addCash(amount);
    this.save.updatePlayer({ cash: this.player.controller.cash });
    this.bus.emit('onCashTransaction', { label, amount, kind: amount >= 0 ? 'reward' : 'other' });
  }

  private pay(amount: number, label: string): void {
    if (amount === 0) return;
    this.player.controller.addCash(amount);
    this.save.updatePlayer({ cash: this.player.controller.cash });
    this.bus.emit('onCashTransaction', { label, amount, kind: 'purchase' });
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }

  private wireEvents(): void {
    this.unsubscribers.push(
      this.bus.on('onWeaponFire', (event) => this.handleWeaponFire(event)),
      this.bus.on('onWantedOutcome', ({ outcome }) => {
        const ev = this.active;
        if (!ev) return;
        if (ev.kind === 'streetRace') {
          this.finishEvent(ev, false, outcome === 'busted' ? 'Rennen verloren: verhaftet.' : 'Rennen verloren: ausgeschieden.', 'danger');
        } else if (outcome === 'busted') {
          this.finishEvent(ev, false, `${CITY_EVENT_LABELS[ev.kind]} abgebrochen: verhaftet.`, 'danger');
        }
      }),
      this.bus.on('onVehicleExit', () => {
        // Beim Aussteigen mitten im Sprung sauber aufsetzen.
        if (!this.jump) return;
        const active = this.vehicles.active;
        if (active) {
          active.physics.y = 0;
          active.physics.vy = 0;
          active.physics.airborne = false;
        }
        this.cancelJump();
      }),
    );
  }
}
