import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { SaveManager } from '../save/SaveManager';
import type { PlayerModule } from '../player/PlayerModule';
import type { ThirdPersonCamera } from '../render/camera';
import { WATER_LEVEL, cityObstacleTopAt } from '../world/cityPlan';
import { airportWaterLevelAt, isOnKiefernsee } from '../airport/airportPlan';
import { isWaterAt } from '../player/water';
import {
  AIRCRAFT_SPECS,
  AIRWATER_SPAWNS,
  BOAT_RACE,
  BOAT_SPECS,
  DOCKS,
  HELIPADS,
  NPC_BOATS,
  NPC_PLANE,
  RACES,
  airwaterGroundHeight,
  boatWaterLevelAt,
  isBoatId,
  isBoatWater,
  type AircraftId,
  type AircraftSpec,
  type BoatId,
  type BoatSpec,
  type RaceDef,
  type SpawnDef,
} from './airwaterData';
import { BoatPhysics, IDLE_BOAT_INPUT, waterSurfaceAt, type BoatInput } from './boatPhysics';
import { dockingAt } from './waterSportLogic';
import {
  HeliPhysics,
  IDLE_FLIGHT_INPUT,
  PlanePhysics,
  type FlightEnv,
  type FlightInput,
} from './flightPhysics';
import {
  createRaceState,
  raceHudText,
  recordRaceCompletion,
  startRace,
  stopRace,
  updateRace,
  type RaceState,
} from './raceLogic';
import { AirWaterAudio, type AirWaterSoundState } from './AirWaterAudio';
import {
  AirWaterMarkers,
  AircraftRig,
  BoatRig,
  NpcBoatRig,
  NpcPlaneRig,
  createRaceRingVisual,
  type RaceRingVisual,
} from './AirWaterRigs';
import './airwater.css';

export interface AirWaterSystemOptions {
  scene: THREE.Scene;
  /** Container für HUD-Panel und Touch-Knöpfe (#webgta-app). */
  root: HTMLElement;
  input: InputManager;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  player: PlayerModule;
  /** Fahrzeugkamera (ThirdPersonCamera aus VehicleShowcase), für Boote wiederverwendet. */
  camera: ThirdPersonCamera;
  /** Welt-Bodenhöhe (ohne Piste/Helipads). */
  groundHeight: (x: number, z: number) => number;
  /** Im Gebäude: keine Luft-/Wasserfahrzeuge bedienbar. */
  isInside: () => boolean;
  /** Touch-Gerät: zeigt die zusätzlichen Flug-/Boot-Knöpfe. */
  isTouch: () => boolean;
  /** Kamerablick-Empfindlichkeit (0,6/1/1,5). */
  lookScale?: () => number;
  lowQuality: boolean;
  /** Nur gekaufte Flugzeuge (Skylark, Möwe) sind nutzbar; alte Saves ohne Kauf = gesperrt. */
  isAircraftOwned?: (specId: string) => boolean;
  /** true, wenn Menü/Pause offen ist (HUD ausblenden, Sound dämpfen). */
  isPaused: () => boolean;
  /** Darf dieses Mietboot benutzt werden? (kostenlose Boote sind immer frei) */
  isBoatAvailable?: (specId: BoatId) => boolean;
  /** true, wenn das Boot gerade nicht steuerbar ist (z. B. beim Tauchen). */
  isBoatControlLocked?: () => boolean;
  onCameraBlend?: () => void;
}

interface BoatEntry {
  type: 'boat';
  id: string;
  spec: BoatSpec;
  spawn: SpawnDef;
  physics: BoatPhysics;
  rig: BoatRig;
  respawnTimer: number;
  explodedHandled: boolean;
  /** true = Mietboot, noch nicht gemietet/gekauft. */
  locked: boolean;
  capsizeHandled: boolean;
  dockNoticeAt: number;
}

interface AircraftEntry {
  type: 'aircraft';
  id: string;
  spec: AircraftSpec;
  spawn: SpawnDef;
  physics: PlanePhysics | HeliPhysics;
  rig: AircraftRig;
  respawnTimer: number;
  explodedHandled: boolean;
  /** true = noch nicht gekauft (nur bei Flugzeugen mit requiresOwnership). */
  locked: boolean;
}

export type AirWaterEntry = BoatEntry | AircraftEntry;

interface NpcBoat {
  rig: NpcBoatRig;
  def: (typeof NPC_BOATS)[number];
}

interface TouchState {
  throttle: boolean;
  brake: boolean;
  up: boolean;
  down: boolean;
  trimUp: boolean;
  trimDown: boolean;
  altHold: boolean;
}

const ENTER_RANGE_BOAT = 9.5;
const ENTER_RANGE_AIRCRAFT = 7;
const RESUMED_RESPAWN_SEC = 18;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function moveToward(value: number, target: number, maxDelta: number): number {
  if (Math.abs(target - value) <= maxDelta) return target;
  return value + Math.sign(target - value) * maxDelta;
}

/**
 * Luft- und Wasserfahrzeuge (Boote, Flugzeuge, Helikopter):
 * - eigene Physik (Auftrieb, Wellen, Abheben, Landung, Kollektiv),
 * - Ein-/Aussteigen (Steg, schwimmend, Helipad/Piste, Absprung mit Fallschirm),
 * - Kamera (Fahrkamera für Boote, Verfolger-/Cockpitkamera für Fluggeräte),
 * - eigener Sound, HUD mit Höhenanzeige, Touch-Knöpfe,
 * - NPC-Boote/-Flugzeug, Markierungen, Bootsrennen & Luftrennen mit Geldbelohnung.
 */
export class AirWaterSystem {
  readonly entries: AirWaterEntry[] = [];
  active: AirWaterEntry | null = null;

  private readonly scene: THREE.Scene;
  private readonly root: HTMLElement;
  private readonly input: InputManager;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly save: SaveManager;
  private readonly player: PlayerModule;
  private readonly camera: ThirdPersonCamera;
  private readonly groundHeightWorld: (x: number, z: number) => number;
  private readonly isInside: () => boolean;
  private readonly isTouch: () => boolean;
  private readonly lookScale: () => number;
  private readonly lowQuality: boolean;
  private readonly isAircraftOwned: (specId: string) => boolean;
  private readonly isBoatAvailable: (specId: BoatId) => boolean;
  private readonly isBoatControlLocked: () => boolean;
  private readonly isPaused: () => boolean;
  private readonly onCameraBlend: (() => void) | null;

  private readonly markers: AirWaterMarkers;
  private readonly npcBoats: NpcBoat[] = [];
  private readonly npcPlane: NpcPlaneRig;
  private readonly audio = new AirWaterAudio();
  private readonly rings: Record<'boat' | 'air', RaceRingVisual[]> = { boat: [], air: [] };

  private readonly hudEl: HTMLDivElement;
  private readonly titleEl: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly altEl: HTMLElement;
  private readonly powerLabelEl: HTMLElement;
  private readonly powerFillEl: HTMLElement;
  private readonly trimEl: HTMLElement;
  private readonly raceEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly touchEl: HTMLDivElement;
  private readonly touch: TouchState = { throttle: false, brake: false, up: false, down: false, trimUp: false, trimDown: false, altHold: false };

  private activeRace: RaceState | null = null;
  private raceMessage = '';
  private raceMessageTimer = 0;

  private timeSec = 0;
  private disposed = false;
  private uiAccum = 0;
  private lastHudKey = '';
  private cockpit = false;
  private justEntered = false;
  private camYawOffset = 0;
  private camPitch = 0.26;
  private readonly camPos = new THREE.Vector3();
  private camInit = false;
  private readonly tempV = new THREE.Vector3();
  private readonly tempLook = new THREE.Vector3();

  constructor(options: AirWaterSystemOptions) {
    this.scene = options.scene;
    this.root = options.root;
    this.input = options.input;
    this.bus = options.bus;
    this.save = options.save;
    this.player = options.player;
    this.camera = options.camera;
    this.groundHeightWorld = options.groundHeight;
    this.isInside = options.isInside;
    this.isTouch = options.isTouch;
    this.lookScale = options.lookScale ?? (() => 1);
    this.lowQuality = options.lowQuality;
    this.isAircraftOwned = options.isAircraftOwned ?? (() => true);
    this.isBoatAvailable = options.isBoatAvailable ?? (() => true);
    this.isBoatControlLocked = options.isBoatControlLocked ?? (() => false);
    this.isPaused = options.isPaused;
    this.onCameraBlend = options.onCameraBlend ?? null;

    // Markierungen: Piste, Helipads, Anleger-Bojen
    this.markers = new AirWaterMarkers();
    this.scene.add(this.markers.root);

    // Renn-Ringe
    for (const raceId of ['boat', 'air'] as const) {
      const def = RACES[raceId];
      for (const cp of def.checkpoints) {
        const visual = createRaceRingVisual(cp, raceId === 'boat');
        visual.setState(false, false);
        this.scene.add(visual.group);
        this.rings[raceId].push(visual);
      }
    }

    // Fahrzeuge anlegen
    for (const spawn of AIRWATER_SPAWNS) {
      this.spawnEntry(spawn);
    }

    // NPC-Boote (auf Niedrig-Grafik weniger)
    const npcDefs = this.lowQuality ? NPC_BOATS.slice(0, 2) : NPC_BOATS;
    for (const def of npcDefs) {
      const rig = new NpcBoatRig(def);
      rig.root.position.set(def.centerX, WATER_LEVEL, def.centerZ);
      this.scene.add(rig.root);
      this.npcBoats.push({ rig, def });
    }
    // NPC-Flugzeug (ab und zu am Himmel)
    this.npcPlane = new NpcPlaneRig();
    this.npcPlane.root.visible = false;
    this.scene.add(this.npcPlane.root);

    // HUD + Touch-Knöpfe
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'wg-aw';
    this.hudEl.hidden = true;
    this.hudEl.innerHTML =
      '<div class="wg-aw__title"></div>' +
      '<div class="wg-aw__row wg-aw__row--speed"><b class="wg-aw__speed">0</b><span>km/h</span></div>' +
      '<div class="wg-aw__row wg-aw__alt" hidden><span class="wg-aw__alt-label">Höhe</span><b class="wg-aw__alt-value">0 m</b><span class="wg-aw__vs">±0,0 m/s</span></div>' +
      '<div class="wg-aw__power"><span class="wg-aw__power-label">Gas</span><div class="wg-aw__bar"><span class="wg-aw__fill"></span></div></div>' +
      '<div class="wg-aw__row wg-aw__meta"><span class="wg-aw__trim"></span><span class="wg-aw__hold"></span></div>' +
      '<div class="wg-aw__race" hidden></div>' +
      '<div class="wg-aw__hint"></div>';
    this.titleEl = this.hudEl.querySelector('.wg-aw__title') as HTMLElement;
    this.speedEl = this.hudEl.querySelector('.wg-aw__speed') as HTMLElement;
    this.altEl = this.hudEl.querySelector('.wg-aw__alt') as HTMLElement;
    this.powerLabelEl = this.hudEl.querySelector('.wg-aw__power-label') as HTMLElement;
    this.powerFillEl = this.hudEl.querySelector('.wg-aw__fill') as HTMLElement;
    this.trimEl = this.hudEl.querySelector('.wg-aw__trim') as HTMLElement;
    this.raceEl = this.hudEl.querySelector('.wg-aw__race') as HTMLElement;
    this.hintEl = this.hudEl.querySelector('.wg-aw__hint') as HTMLElement;
    this.root.appendChild(this.hudEl);

    this.touchEl = document.createElement('div');
    this.touchEl.className = 'wg-aw-touch';
    this.touchEl.hidden = true;
    const buttons: Array<[keyof TouchState | 'camera', string, string]> = [
      ['throttle', '▲', 'Schub / Kollektiv hoch (W)'],
      ['brake', '▼', 'Schub runter / Bremse (S)'],
      ['up', 'AUF', 'Nase hoch / Kollektiv hoch (Leertaste)'],
      ['down', 'AB', 'Nase runter / Kollektiv runter (C)'],
      ['trimDown', 'TRIM−', 'Trimmung runter (Q)'],
      ['trimUp', 'TRIM+', 'Trimmung hoch (E)'],
      ['altHold', 'HÖHE', 'Höhe halten (Shift), nur Helikopter'],
      ['camera', 'KAM', 'Kamera Cockpit/Außen (V)'],
    ];
    for (const [key, label, aria] of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-aw-btn';
      btn.textContent = label;
      btn.setAttribute('aria-label', aria);
      btn.dataset.aw = key;
      const press = (active: boolean): void => {
        if (key === 'camera') {
          if (active) this.toggleCockpit();
          return;
        }
        this.touch[key] = active;
        btn.classList.toggle('is-active', active);
      };
      btn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        press(true);
      });
      const release = (event: Event): void => {
        event.preventDefault();
        press(false);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', (event) => {
        if (event.buttons === 0) press(false);
      });
      btn.addEventListener('contextmenu', (event) => event.preventDefault());
      this.touchEl.appendChild(btn);
    }
    this.root.appendChild(this.touchEl);
  }

  // ------------------------------------------------------------ Fahrzeuge anlegen

  private spawnEntry(spawn: SpawnDef): AirWaterEntry {
    if (spawn.kind === 'boat' && isBoatId(spawn.specId)) {
      const spec = BOAT_SPECS[spawn.specId];
      const physics = new BoatPhysics(spec);
      physics.reset(spawn.homeX, spawn.homeZ, spawn.homeHeading);
      physics.y = waterSurfaceAt(spawn.homeX, spawn.homeZ, 0) - spec.draft * 0.18;
      const rig = new BoatRig(spec);
      rig.root.position.set(spawn.homeX, physics.y, spawn.homeZ);
      rig.root.rotation.order = 'YXZ';
      rig.root.rotation.y = spawn.homeHeading;
      this.scene.add(rig.root);
      const locked = spawn.rental === true && !this.isBoatAvailable(spec.id);
      const entry: BoatEntry = {
        type: 'boat',
        id: spawn.id,
        spec,
        spawn,
        physics,
        rig,
        respawnTimer: 0,
        explodedHandled: false,
        locked,
        capsizeHandled: false,
        dockNoticeAt: -99,
      };
      this.entries.push(entry);
      return entry;
    }
    const spec = AIRCRAFT_SPECS[spawn.specId as AircraftId];
    const physics: PlanePhysics | HeliPhysics =
      spec.kind === 'heli' ? new HeliPhysics(spec) : new PlanePhysics(spec);
    const startY = spec.kind === 'heli' ? spawn.y : spawn.y + 0.52;
    physics.reset(spawn.homeX, startY, spawn.homeZ, spawn.homeHeading);
    const rig = new AircraftRig(spec);
    rig.root.position.set(spawn.homeX, startY, spawn.homeZ);
    rig.root.rotation.order = 'YXZ';
    rig.root.rotation.y = spawn.homeHeading;
    this.scene.add(rig.root);
    if (rig.rotorShadow) this.scene.add(rig.rotorShadow);
    const locked = spawn.requiresOwnership !== undefined && !this.isAircraftOwned(spawn.requiresOwnership);
    if (locked) rig.root.visible = false;
    const entry: AircraftEntry = {
      type: 'aircraft',
      id: spawn.id,
      spec,
      spawn,
      physics,
      rig,
      respawnTimer: 0,
      explodedHandled: false,
      locked,
    };
    this.entries.push(entry);
    return entry;
  }

  private terrainAt = (x: number, z: number): number => airwaterGroundHeight(x, z, this.groundHeightWorld);

  // ------------------------------------------------------------ Ein-/Aussteigen

  get hasActive(): boolean {
    return this.active !== null;
  }

  /** Sucht das nächste erreichbare Boot/Fluggerät am Spieler (Steg, Wasser, Piste, Helipad). */
  findEntryNear(x: number, z: number): AirWaterEntry | null {
    if (this.isInside()) return null;
    let best: AirWaterEntry | null = null;
    let bestScore = Infinity;
    for (const entry of this.entries) {
      if (entry.physics.destroyed || entry.respawnTimer > 0) continue;
      if (entry.type === 'aircraft' && entry.locked) continue;
      if (entry.type === 'boat' && entry.locked) continue;
      const range = entry.type === 'boat' ? ENTER_RANGE_BOAT : ENTER_RANGE_AIRCRAFT;
      const p = entry.physics;
      const dist = Math.hypot(p.x - x, p.z - z);
      if (dist > range) continue;
      // Fluggeräte nur am Boden/Wasser besteigen (nicht in der Luft).
      if (entry.type === 'aircraft') {
        const ground = this.terrainAt(p.x, p.z);
        const alt = p.y - ground;
        if (alt > 6) continue;
      }
      const score = dist / range;
      if (score < bestScore) {
        best = entry;
        bestScore = score;
      }
    }
    return best;
  }

  /** Versucht, in der Nähe des Spielers ein Boot/Fluggerät zu betreten. */
  tryEnterNear(x: number, z: number): boolean {
    if (this.active) return false;
    const entry = this.findEntryNear(x, z);
    if (!entry) {
      // Gesperrtes Mietboot in der Nähe? Hinweis auf den Bootsverleih.
      const locked = this.findLockedBoatNear(x, z);
      if (locked) {
        this.bus.emit('onNotification', {
          text: `${locked.spec.classLabel} ist gesperrt – am Bootsverleih mieten oder kaufen (E).`,
          tone: 'info',
          durationMs: 2400,
        });
        return true;
      }
      return false;
    }
    return this.enterEntry(entry);
  }

  /** Nächstes gesperrtes Mietboot am Spieler (nur für den Hinweis). */
  findLockedBoatNear(x: number, z: number): BoatEntry | null {
    let best: BoatEntry | null = null;
    let bestDist = ENTER_RANGE_BOAT;
    for (const entry of this.entries) {
      if (entry.type !== 'boat' || !entry.locked || entry.physics.destroyed) continue;
      const dist = Math.hypot(entry.physics.x - x, entry.physics.z - z);
      if (dist <= bestDist) {
        best = entry;
        bestDist = dist;
      }
    }
    return best;
  }

  /** Bestimmtes Fahrzeug per ID betreten (Debug/Test). */
  enterById(id: string): boolean {
    const entry = this.entries.find((candidate) => candidate.id === id);
    if (!entry || entry.physics.destroyed) return false;
    if (entry.type === 'aircraft' && entry.locked) return false;
    if (entry.type === 'boat' && entry.locked) return false;
    return this.enterEntry(entry);
  }

  enterEntry(entry: AirWaterEntry): boolean {
    if (this.active === entry) return true;
    if (entry.physics.destroyed) return false;
    if (entry.type === 'aircraft' && entry.locked) return false;
    if (entry.type === 'boat' && entry.locked) return false;
    if (this.active) this.exitActive();
    this.active = entry;
    this.justEntered = true;
    this.player.setOnFoot(false);
    this.input.setVirtualAxes(0, 0);
    this.touch.throttle = false;
    this.touch.brake = false;
    this.touch.up = false;
    this.touch.down = false;
    this.cockpit = false;
    this.camInit = false;
    this.camYawOffset = 0;
    this.camPitch = 0.26;
    this.camera.snapBehind(entry.physics.heading);
    this.bus.emit('onVehicleEnter', {
      vehicleId: entry.id,
      playerId: 'player',
      vehicleClass: entry.type === 'boat' ? 'boat' : entry.spec.kind,
    });
    saveClearVehicleAfterEnter(this.save);
    const hint =
      entry.type === 'boat'
        ? `${entry.spec.classLabel}: W/S Gas & Bremse, A/D lenken, F aussteigen`
        : entry.spec.kind === 'heli'
          ? `Heli: Leertaste = Kollektiv hoch, C = runter, W/S = vor/zurück, A/D = schwenken, Shift = Höhe halten, Q/E = Trimmung, F = aussteigen`
          : `Flugzeug: W = Schub, S = Schub weg/Bremse, A/D = rollen, Leertaste = ziehen (Start ab ${Math.round(entry.spec.liftOffSpeed * 3.6)} km/h), C = drücken, Q/E = Trimmung, F = aussteigen`;
    this.bus.emit('onNotification', { text: hint, tone: 'info', durationMs: 3600 });
    return true;
  }

  /** Steigt aus dem aktiven Fahrzeug aus (Boot → Steg/Wasser, Fluggerät in der Luft → Fallschirm-Absprung). */
  exitActive(forceWater = false): boolean {
    const entry = this.active;
    if (!entry) return false;
    const p = entry.physics;
    const ground = this.terrainAt(p.x, p.z);
    const wasRace = this.activeRace?.status === 'running';
    if (wasRace && this.activeRace) {
      stopRace(this.activeRace);
      this.activeRace = null;
      this.raceMessage = '';
    }

    if (entry.type === 'aircraft') {
      const altitude = p.y - ground;
      if (altitude > 5.5) {
        // Absprung in der Luft: bestehender Fallschirm (K / SCHIRM) übernimmt.
        const jumpX = p.x;
        const jumpZ = p.z;
        const jumpY = Math.max(ground + 3, p.y - 1.0);
        const heading = p.heading;
        this.player.controller.launchAirborne(jumpX, jumpY, jumpZ, heading);
        this.player.camera.setYaw(heading);
        // Verlassenes Fluggerät verschwindet und kommt nach einiger Zeit am Heimatplatz zurück.
        entry.rig.root.visible = false;
        if (entry.rig.rotorShadow) entry.rig.rotorShadow.visible = false;
        entry.respawnTimer = RESUMED_RESPAWN_SEC;
        this.bus.emit('onNotification', {
          text: 'Absprung! Fallschirm mit K (Handy: SCHIRM) öffnen.',
          tone: 'success',
          durationMs: 3200,
        });
      } else {
        // Am Boden aussteigen: seitlich neben das Fluggerät stellen.
        const side = this.findGroundExit(p.x, p.z, p.heading, entry.spec.span * 0.35 + 1.4);
        if (side) {
          this.player.controller.teleport(side.x, side.y, side.z, p.heading);
        } else {
          this.player.controller.teleport(p.x, ground + 0.05, p.z + 2.5, p.heading);
        }
        this.player.camera.setYaw(p.heading);
      }
    } else {
      // Boot: zuerst freien Platz am Steg/Ufer suchen, sonst ins Wasser springen.
      const exit = this.findBoatExit(p.x, p.z, p.heading, entry.spec);
      if (exit.onLand && !forceWater) {
        this.player.controller.teleport(exit.x, exit.y, exit.z, p.heading);
      } else {
        const surface = boatWaterLevelAt(p.x, p.z);
        const sideX = p.x + Math.cos(p.heading) * (entry.spec.beam * 0.5 + 1.3);
        const sideZ = p.z - Math.sin(p.heading) * (entry.spec.beam * 0.5 + 1.3);
        this.player.controller.teleport(sideX, surface - 1.0, sideZ, p.heading);
        this.bus.emit('onNotification', {
          text: forceWater
            ? 'Gekentert! Du schwimmst zurück – das Boot wird an den Steg geschleppt.'
            : 'Ins Wasser gesprungen – schwimmen mit WASD/Joystick, an Land klettern.',
          tone: forceWater ? 'warning' : 'info',
          durationMs: 2800,
        });
      }
      this.player.camera.setYaw(p.heading);
    }

    this.player.setOnFoot(true);
    this.save.updateVehicle(null);
    const pos = this.player.controller.position;
    this.save.updatePlayer({ x: pos.x, y: pos.y, z: pos.z, heading: this.player.controller.facingYaw });
    this.active = null;
    this.resetHud();
    this.touch.throttle = false;
    this.touch.brake = false;
    this.touch.up = false;
    this.touch.down = false;
    this.touch.altHold = false;
    this.audio.update({ kind: 'none', power: 0, speed: 0, rotor: 0, wind: 0, muted: true });
    this.bus.emit('onVehicleExit', { vehicleId: entry.id, playerId: 'player' });
    this.onCameraBlend?.();
    return true;
  }

  private findGroundExit(
    x: number,
    z: number,
    heading: number,
    lateral: number,
  ): { x: number; y: number; z: number } | null {
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    for (const side of [1, -1]) {
      const lx = lateral * side;
      const cx = x + lx * cosH;
      const cz = z - lx * sinH;
      const ground = this.terrainAt(cx, cz);
      if (ground > WATER_LEVEL + 0.1 || ground > -0.2) {
        if (isWaterAt(cx, cz)) continue;
        return { x: cx, y: ground, z: cz };
      }
    }
    return null;
  }

  private findBoatExit(
    x: number,
    z: number,
    heading: number,
    spec: BoatSpec,
  ): { x: number; y: number; z: number; onLand: boolean } {
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    const candidates: Array<readonly [number, number]> = [
      [spec.beam * 0.5 + 1.4, 0],
      [-(spec.beam * 0.5 + 1.4), 0],
      [spec.beam * 0.5 + 3.2, 0],
      [-(spec.beam * 0.5 + 3.2), 0],
      [spec.beam * 0.5 + 5.2, 0],
      [-(spec.beam * 0.5 + 5.2), 0],
      [0, -(spec.length * 0.5 + 2.2)],
      [0, spec.length * 0.5 + 2.2],
    ];
    for (const [lx, lz] of candidates) {
      const cx = x + lx * cosH + lz * sinH;
      const cz = z - lx * sinH + lz * cosH;
      const ground = this.terrainAt(cx, cz);
      // Steg, Kai oder Ufer: fester Boden über dem Wasser.
      if (ground > WATER_LEVEL + 0.12 && ground > -0.25) {
        return { x: cx, y: ground, z: cz, onLand: true };
      }
    }
    // Kein Steg in der Nähe: neben das Boot ins Wasser springen.
    const side = spec.beam * 0.5 + 1.2;
    const cx = x + side * cosH;
    const cz = z - side * sinH;
    return { x: cx, y: WATER_LEVEL - 1.0, z: cz, onLand: false };
  }

  // ------------------------------------------------------------ Eingaben

  private readBoatInput(): BoatInput {
    if (this.isBoatControlLocked()) return IDLE_BOAT_INPUT;
    const axes = this.input.getVirtualAxes();
    const keySteer = (this.input.isDown('right') ? 1 : 0) - (this.input.isDown('left') ? 1 : 0);
    const throttle = this.input.isDown('forward') || this.touch.throttle ? 1 : Math.max(0, axes.y);
    const brake = this.input.isDown('backward') || this.touch.brake ? 1 : Math.max(0, -axes.y);
    return {
      throttle: clamp(throttle, 0, 1),
      brake: clamp(brake, 0, 1),
      steer: clamp(keySteer + axes.x, -1, 1),
      handbrake: this.input.isDown('handbrake'),
    };
  }

  private readFlightInput(): FlightInput {
    const axes = this.input.getVirtualAxes();
    const keySteer = (this.input.isDown('right') ? 1 : 0) - (this.input.isDown('left') ? 1 : 0);
    return {
      forward: this.input.isDown('forward') || this.touch.throttle ? 1 : 0,
      backward: this.input.isDown('backward') || this.touch.brake ? 1 : 0,
      leftRight: clamp(keySteer + axes.x, -1, 1),
      up: this.input.isDown('jump') || this.touch.up ? 1 : 0,
      down: this.input.isDown('crouch') || this.touch.down ? 1 : 0,
      stickY: clamp(axes.y, -1, 1),
      handbrake: this.input.isDown('handbrake'),
      altitudeHold: this.input.isDown('sprint') || this.touch.altHold,
      trimUp: this.input.isCodeDown('KeyE') || this.touch.trimUp,
      trimDown: this.input.isCodeDown('KeyQ') || this.touch.trimDown,
    };
  }

  private toggleCockpit(): void {
    if (!this.active || this.active.type !== 'aircraft') return;
    this.cockpit = !this.cockpit;
    this.camYawOffset = 0;
    this.camInit = false;
  }

  // ------------------------------------------------------------ Fixed Step

  fixedUpdate(dt: number): void {
    if (this.disposed || this.isInside()) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const safeDt = clamp(dt, 0.0001, 0.05);
    this.timeSec += safeDt;

    for (const entry of this.entries) {
      if (entry.respawnTimer > 0 && entry !== this.active) {
        entry.respawnTimer -= safeDt;
        if (entry.respawnTimer <= 0) this.respawnEntry(entry);
      }
      if (entry.respawnTimer > 0 && entry !== this.active) continue;
      const isPlayer = entry === this.active;
      if (entry.type === 'boat') {
        const input = isPlayer ? this.readBoatInput() : IDLE_BOAT_INPUT;
        entry.physics.step(safeDt, input, {
          waterAt: isBoatWater,
          groundAt: this.terrainAt,
          timeSec: this.timeSec,
          waveScale: this.lowQuality ? 0.3 : 1,
          waterLevelAt: boatWaterLevelAt,
        });
        if (entry.physics.impacts.length > 0) this.handleBoatImpacts(entry, isPlayer);
        // Kentern: nicht tödlich – Spieler landet im Wasser, Boot wird zurückgeschleppt.
        if (entry.physics.capsized && !entry.capsizeHandled) {
          entry.capsizeHandled = true;
          this.bus.emit('onVehicleDamage', {
            vehicleId: entry.id,
            health: entry.physics.health,
            maxHealth: entry.spec.maxHealth,
            amount: 0,
          });
          if (this.active === entry) this.exitActive(true);
          entry.respawnTimer = 12;
        }
        // Anlegen am Steg: langsam in der Nähe eines Anlegers.
        const dock = dockingAt(entry.physics.x, entry.physics.z, entry.physics.speed, DOCKS);
        entry.physics.docked = dock.docked && !entry.physics.destroyed && !entry.physics.capsized;
        if (isPlayer && entry.physics.docked && dock.dock && this.timeSec - entry.dockNoticeAt > 15) {
          entry.dockNoticeAt = this.timeSec;
          this.bus.emit('onNotification', {
            text: `Am ${dock.dock.name} angelegt – F zum Aussteigen.`,
            tone: 'success',
            durationMs: 2000,
          });
        }
      } else {
        const input = isPlayer ? this.readFlightInput() : IDLE_FLIGHT_INPUT;
        const env: FlightEnv = {
          groundAt: this.terrainAt,
          waterAt: (x, z) => isWaterAt(x, z) || isOnKiefernsee(x, z),
          waterLevelAt: (x, z) => airportWaterLevelAt(x, z) ?? WATER_LEVEL,
          buildingTopAt: cityObstacleTopAt,
          timeSec: this.timeSec,
        };
        entry.physics.step(safeDt, input, env);
        if (entry.physics.impacts.length > 0) this.handleFlightImpacts(entry, isPlayer);
      }
      if (entry.type === 'aircraft' && entry.locked) continue;
      if (entry.physics.destroyed && !entry.explodedHandled) {
        entry.explodedHandled = true;
        this.bus.emit('onVehicleExplode', {
          vehicleId: entry.id,
          position: { x: entry.physics.x, y: entry.physics.y, z: entry.physics.z },
        });
        this.bus.emit('onNotification', {
          text: `${entry.spec.name} ist zerstört.`,
          tone: 'danger',
          durationMs: 2400,
        });
        if (this.active === entry) {
          this.exitActive();
        }
        entry.respawnTimer = RESUMED_RESPAWN_SEC;
      }
    }
  }

  private handleBoatImpacts(entry: BoatEntry, isPlayer: boolean): void {
    for (const impact of entry.physics.impacts) {
      if (impact.damage <= 0) continue;
      this.audio.playThud(clamp(impact.strength / 12, 0.25, 1));
      if (isPlayer) this.camera.addImpactShake(clamp(impact.strength / 10, 0.25, 1.3));
      this.bus.emit('onVehicleDamage', {
        vehicleId: entry.id,
        health: entry.physics.health,
        maxHealth: entry.spec.maxHealth,
        amount: impact.damage,
      });
    }
  }

  private handleFlightImpacts(entry: AircraftEntry, isPlayer: boolean): void {
    for (const impact of entry.physics.impacts) {
      if (impact.damage <= 0) continue;
      this.audio.playThud(clamp(impact.strength / 10, 0.3, 1));
      if (isPlayer) this.camera.addImpactShake(clamp(impact.strength / 8, 0.3, 1.4));
      this.bus.emit('onVehicleDamage', {
        vehicleId: entry.id,
        health: entry.physics.health,
        maxHealth: entry.spec.maxHealth,
        amount: impact.damage,
      });
      this.bus.emit('onNotification', {
        text:
          impact.kind === 'water'
            ? 'Wasserung!'
            : impact.kind === 'building'
              ? `Gebäude getroffen (${Math.round(impact.strength * 3.6)} km/h)`
              : `Aufgesetzt (${Math.round(impact.strength * 3.6)} km/h Sinkgeschwindigkeit)`,
        tone: impact.damage > 12 ? 'warning' : 'info',
        durationMs: 1800,
      });
    }
  }

  private respawnEntry(entry: AirWaterEntry): void {
    const spawn = entry.spawn;
    if (entry.type === 'boat') {
      entry.physics.reset(spawn.homeX, spawn.homeZ, spawn.homeHeading);
      const level = boatWaterLevelAt(spawn.homeX, spawn.homeZ);
      entry.physics.y = waterSurfaceAt(spawn.homeX, spawn.homeZ, this.timeSec, this.lowQuality ? 0.3 : 1, level) - entry.spec.draft * 0.18;
      entry.capsizeHandled = false;
      entry.dockNoticeAt = -99;
    } else {
      const y = entry.spec.kind === 'heli' ? 0.3 : spawn.y + 0.52;
      entry.physics.reset(spawn.homeX, y, spawn.homeZ, spawn.homeHeading);
    }
    entry.explodedHandled = false;
    entry.rig.root.visible = true;
  }

  // ------------------------------------------------------------ Update (Kamera, Rennen, HUD, NPCs)

  update(dt: number): void {
    if (this.disposed) return;
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0.0001, 0.08);
    const paused = this.isPaused();
    const active = this.active;

    // Ein-/Aussteigen (F / EIN-AUS) und Kamera (V / KAMERA) in eigenen Fahrzeugen
    if (active) {
      if (this.justEntered) {
        // Im selben Frame wie das Einsteigen (F) nicht sofort wieder aussteigen.
        this.justEntered = false;
      } else if (this.input.wasPressed('enterVehicle')) {
        this.exitActive();
      } else if (this.input.wasPressed('cameraView') && active.type === 'aircraft') {
        this.toggleCockpit();
      }
    }

    const activeNow = this.active;
    if (activeNow) {
      const look = this.input.consumeMouseDelta();
      if (activeNow.type === 'boat') {
        this.camera.addLookDelta(look.x, look.y);
        const p = activeNow.physics;
        this.tempV.set(p.x, p.y, p.z);
        this.camera.update(safeDt, this.tempV, {
          heading: p.heading,
          speed: Math.abs(p.vLong),
          maxSpeed: activeNow.spec.maxSpeed,
          driving: true,
          sprint: false,
          nitro: false,
        });
      } else {
        this.updateAircraftCamera(safeDt, activeNow, look.x, look.y);
     }

      if (!paused) {
        this.updateRaceAndRings(safeDt, activeNow);
      }
      this.updateAudio(activeNow, paused);
    } else {
      // Zu Fuß: Maus-/Rad-Eingaben gehören dem Spieler (nichts verbrauchen).
      this.updateRingsForIdle();
    }

    // Darstellung aller Boote/Fluggeräte
    for (const entry of this.entries) {
      this.updateEntryVisual(entry, safeDt);
    }
    this.updateNpcs(safeDt);
    this.markers.update(this.timeSec);

    // HUD + Touch-Knöpfe
    this.uiAccum += safeDt;
    const showHud = activeNow !== null && !paused;
    if (this.hudEl.hidden === showHud) this.hudEl.hidden = !showHud;
    const showTouch = showHud && this.isTouch();
    if (this.touchEl.hidden === showTouch) this.touchEl.hidden = !showTouch;
    if (activeNow && (this.uiAccum >= 0.08 || this.lastHudKey === '')) {
      this.uiAccum = 0;
      this.updateHud(activeNow);
    }
    if (this.raceMessageTimer > 0) {
      this.raceMessageTimer -= safeDt;
      if (this.raceMessageTimer <= 0) this.raceMessage = '';
    }
  }

  private updateEntryVisual(entry: AirWaterEntry, dt: number): void {
    if (entry.type === 'boat') {
      const p = entry.physics;
      const rig = entry.rig;
      rig.root.position.set(p.x, p.y, p.z);
      rig.root.rotation.y = p.heading;
      rig.root.rotation.x = -p.pitch;
      rig.root.rotation.z = p.roll;
      rig.updateVisual(dt, {
        speedFrac: p.speedFrac,
        throttle: entry === this.active ? 1 : 0,
        steer: p.steer,
        roll: p.roll,
        pitch: p.pitch,
        // Auf Niedrig nur angedeutete Gischt/Kielwasser (billig).
        wake: this.lowQuality ? p.wake * 0.5 : p.wake,
        spray: this.lowQuality ? p.spray * 0.35 : p.spray,
        foam: this.lowQuality ? p.foam * 0.45 : p.foam,
        destroyed: p.destroyed,
      });
      return;
    }
    const p = entry.physics;
    const rig = entry.rig;
    rig.root.position.set(p.x, p.y, p.z);
    rig.root.rotation.y = p.heading;
    rig.root.rotation.x = -p.pitch;
    rig.root.rotation.z = p.roll;
    if (entry.locked) rig.root.visible = false;
    else if (entry.respawnTimer > 0 && entry !== this.active) rig.root.visible = false;
    if (p instanceof PlanePhysics) {
      const speedFrac = clamp(p.speed / entry.spec.maxSpeed, 0, 1);
      rig.updateVisual(dt, {
        speedFrac,
        rotor: 0,
        rotorSpin: 0,
        throttle: p.throttle,
        destroyed: p.destroyed,
        gearDown: true,
      });
    } else {
      rig.updateVisual(dt, {
        speedFrac: clamp(Math.hypot(p.vx, p.vz) / entry.spec.maxSpeed, 0, 1),
        rotor: p.rotor,
        rotorSpin: p.rotorSpin,
        throttle: p.collective,
        destroyed: p.destroyed,
        gearDown: true,
      });
      if (rig.rotorShadow) {
        const ground = this.terrainAt(p.x, p.z);
        const alt = Math.max(0, p.y - ground);
        rig.rotorShadow.visible = rig.root.visible && p.rotor > 0.15 && alt < 22;
        if (rig.rotorShadow.visible) {
          rig.updateRotorShadow(p.x, Math.max(ground, WATER_LEVEL), p.z, alt, p.rotor, p.rotorSpin);
        }
      }
    }
  }

  private updateNpcs(dt: number): void {
    const t = this.timeSec;
    for (const npc of this.npcBoats) {
      const d = npc.def;
      const angle = t * d.speed + d.phase;
      const x = d.centerX + Math.cos(angle) * d.radiusX;
      const z = d.centerZ + Math.sin(angle) * d.radiusZ;
      const dx = -Math.sin(angle) * d.radiusX * d.speed;
      const dz = Math.cos(angle) * d.radiusZ * d.speed;
      const heading = Math.atan2(dx, dz);
      const y = waterSurfaceAt(x, z, t) - 0.06;
      npc.rig.root.position.set(x, y, z);
      npc.rig.root.rotation.y = heading;
      npc.rig.root.rotation.z = Math.sin(t * 1.3 + d.phase) * 0.05;
    }
    // NPC-Flugzeug: erscheint periodisch und kreist über der Stadt
    const cycle = t % NPC_PLANE.periodSec;
    const visible = cycle < NPC_PLANE.visibleSec;
    this.npcPlane.root.visible = visible;
    if (visible) {
      const angle = (cycle / NPC_PLANE.visibleSec) * Math.PI * 2 + 0.6;
      const x = NPC_PLANE.centerX + Math.cos(angle) * NPC_PLANE.radius;
      const z = NPC_PLANE.centerZ + Math.sin(angle) * NPC_PLANE.radius;
      const dx = -Math.sin(angle);
      const dz = Math.cos(angle);
      this.npcPlane.root.position.set(x, NPC_PLANE.altitude + Math.sin(cycle * 0.2) * 6, z);
      this.npcPlane.root.rotation.order = 'YXZ';
      this.npcPlane.root.rotation.y = Math.atan2(dx, dz);
      this.npcPlane.root.rotation.z = 0.22;
      this.npcPlane.update(dt);
    }
  }

  // ------------------------------------------------------------ Kamera Fluggeräte

  private updateAircraftCamera(dt: number, entry: AircraftEntry, lookX: number, lookY: number): void {
    const cam = this.camera.getCamera();
    const p = entry.physics;
    const spec = entry.spec;
    const scale = this.lookScale();
    const sinH = Math.sin(p.heading);
    const cosH = Math.cos(p.heading);

    if (this.cockpit) {
      // Cockpit: Blick nach vorn, leicht mit Nick/Roll.
      const eyeUp = spec.kind === 'heli' ? 1.05 : 0.85;
      const eyeFwd = spec.kind === 'heli' ? 1.55 : 1.0;
      const lateral = 0;
      cam.position.set(
        p.x + sinH * eyeFwd + lateral * cosH,
        p.y + eyeUp,
        p.z + cosH * eyeFwd - lateral * sinH,
      );
      const pitch = spec.kind === 'heli' ? p.pitch * 0.6 : p.pitch;
      const dirY = Math.sin(pitch);
      this.tempLook.set(p.x + sinH * 30, p.y + eyeUp + dirY * 30, p.z + cosH * 30);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.tempLook);
      cam.rotateZ(-p.roll * 0.85);
      cam.fov = 72;
      cam.updateProjectionMatrix();
      this.camInit = false;
      return;
    }

    // Außen-Verfolgerkamera mit schwenkbarer Sicht (Maus/Wischen) und sanftem Zurückziehen
    this.camYawOffset = clamp(this.camYawOffset - lookX * 0.0024 * scale, -2.6, 2.6);
    this.camPitch = clamp(this.camPitch + lookY * 0.002 * scale, -0.1, 1.05);
    const speedFwd = p instanceof PlanePhysics ? p.speed : Math.hypot(p.vx, p.vz);
    if (Math.abs(lookX) < 0.01 && speedFwd > 4) {
      this.camYawOffset = moveToward(this.camYawOffset, 0, dt * 0.9);
    }
    const dist = (spec.kind === 'heli' ? 13.5 : 15.5) * (spec.kind === 'plane' && p instanceof PlanePhysics && p.onGround ? 0.82 : 1);
    const yaw = p.heading + Math.PI + this.camYawOffset;
    const pitch = this.camPitch;
    const pivotY = p.y + (spec.kind === 'heli' ? 1.7 : 1.15);
    const lookAhead = clamp(speedFwd * 0.22, 0, 10);
    const tx = p.x + sinH * lookAhead;
    const tz = p.z + cosH * lookAhead;
    const desiredX = p.x - Math.sin(yaw) * Math.cos(pitch) * dist;
    const desiredY = pivotY + Math.sin(pitch) * dist;
    const desiredZ = p.z - Math.cos(yaw) * Math.cos(pitch) * dist;
    if (!this.camInit) {
      this.camInit = true;
      this.camPos.set(desiredX, desiredY, desiredZ);
    } else {
      const k = 1 - Math.exp(-dt * 7);
      this.camPos.x += (desiredX - this.camPos.x) * k;
      this.camPos.y += (desiredY - this.camPos.y) * k;
      this.camPos.z += (desiredZ - this.camPos.z) * k;
    }
    // Kamera nicht unter den Boden/die Wasseroberfläche tauchen lassen.
    const camGround = Math.max(this.terrainAt(this.camPos.x, this.camPos.z), WATER_LEVEL);
    const camY = Math.max(this.camPos.y, camGround + 0.7);
    cam.position.set(this.camPos.x, camY, this.camPos.z);
    cam.up.set(0, 1, 0);
    this.tempLook.set(tx, pivotY, tz);
    cam.lookAt(this.tempLook);
    cam.rotateZ(-p.roll * 0.28);
    const targetFov = 62 + clamp(speedFwd / Math.max(1, spec.maxSpeed), 0, 1) * 8;
    cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-dt * 4));
    cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ Rennen

  /** Startet ein Rennen für das aktive Fahrzeug (Debug/Test oder automatisch am Start-Ring). */
  startRace(raceId: 'boat' | 'air'): boolean {
    const entry = this.active;
    const def: RaceDef = RACES[raceId];
    if (!entry || !def.craftFilter(entry.spec.id)) {
      this.bus.emit('onNotification', {
        text: raceId === 'boat' ? 'Für das Bootsrennen wird ein Boot benötigt.' : 'Für das Luftrennen wird ein Fluggerät benötigt.',
        tone: 'warning',
        durationMs: 2000,
      });
      return false;
    }
    this.activeRace = createRaceState(def);
    startRace(this.activeRace);
    this.raceMessage = `${def.name} gestartet!`;
    this.raceMessageTimer = 3;
    this.bus.emit('onNotification', {
      text: `${def.name} gestartet – folge den Ringen! Belohnung $${def.reward}`,
      tone: 'success',
      durationMs: 2800,
    });
    return true;
  }

  private updateRaceAndRings(dt: number, entry: AirWaterEntry): void {
    const raceId: 'boat' | 'air' = entry.type === 'boat' ? 'boat' : 'air';
    const def = RACES[raceId];
    const p = entry.physics;
    const pos = { x: p.x, y: p.y, z: p.z };

    // Automatischer Start: mit passendem Fahrzeug in den ersten Ring fahren/fliegen.
    if (!this.activeRace && !entry.physics.destroyed) {
      const first = def.checkpoints[0]!;
      const dist = Math.hypot(pos.x - first.x, pos.y - first.y, pos.z - first.z);
      if (dist <= first.radius * 0.75) {
        this.startRace(raceId);
      }
    }

    if (this.activeRace && this.activeRace.raceId === raceId && this.activeRace.status === 'running') {
      const result = updateRace(this.activeRace, pos, dt);
      if (result.passedCheckpoint && !result.completed) {
        this.bus.emit('onNotification', {
          text: `Ring ${this.activeRace.nextIndex + 1}/${this.activeRace.total}`,
          tone: 'info',
          durationMs: 1100,
        });
      }
      if (result.completed) {
        const elapsed = this.activeRace.elapsedSec;
        const reward = result.reward;
        this.player.controller.addCash(reward);
        this.save.updatePlayer({ cash: this.player.controller.cash });
        this.bus.emit('onCashTransaction', { label: def.name, amount: reward, kind: 'reward' });
        const nextSave = recordRaceCompletion(this.save.state.airwater, raceId, elapsed);
        this.save.updateAirwater(nextSave);
        this.save.save('airwater');
        this.raceMessage = `${def.name} gewonnen! +$${reward}`;
        this.raceMessageTimer = 5;
        this.bus.emit('onNotification', {
          text: `${def.name} gewonnen! Belohnung: $${reward}`,
          tone: 'success',
          durationMs: 3600,
        });
        this.activeRace = null;
      } else if (result.failed) {
        this.raceMessage = `${def.name}: Zeit abgelaufen.`;
        this.raceMessageTimer = 4;
        this.bus.emit('onNotification', { text: 'Zeit abgelaufen – Rennen nicht geschafft.', tone: 'warning', durationMs: 2600 });
        this.activeRace = null;
      }
    }

    // Ringe: nur die zum Fahrzeug passende Strecke zeigen, nächsten Ring hervorheben.
    this.updateRings(raceId);
  }

  private updateRingsForIdle(): void {
    this.updateRings(null);
  }

  private updateRings(activeRaceId: 'boat' | 'air' | null): void {
    for (const raceId of ['boat', 'air'] as const) {
      const def = RACES[raceId];
      const show = activeRaceId === raceId;
      const state = this.activeRace && this.activeRace.raceId === raceId ? this.activeRace : null;
      const nextIdx = state ? state.nextIndex : 0;
      for (let i = 0; i < this.rings[raceId].length; i += 1) {
        this.rings[raceId][i]!.setState(show, show && i === nextIdx && i < def.checkpoints.length);
      }
    }
  }

  // ------------------------------------------------------------ Sound & HUD

  private updateAudio(entry: AirWaterEntry, paused: boolean): void {
    let state: AirWaterSoundState;
    if (entry.type === 'boat') {
      const p = entry.physics;
      const kind = entry.spec.sail ? 'sail' : entry.spec.id === 'jetski' ? 'jetski' : 'boat';
      const throttle = this.input.isDown('forward') || this.touch.throttle ? 1 : 0;
      state = {
        kind,
        power: p.destroyed ? 0 : clamp(throttle * 0.8 + (Math.abs(p.speed) / entry.spec.maxSpeed) * 0.3, 0, 1),
        speed: p.speedFrac,
        rotor: 0,
        wind: p.speedFrac,
        muted: paused,
      };
    } else {
      const p = entry.physics;
      if (p instanceof PlanePhysics) {
        state = {
          kind: 'plane',
          power: p.throttle,
          speed: clamp(p.speed / entry.spec.maxSpeed, 0, 1),
          rotor: 0,
          wind: clamp(p.speed / entry.spec.maxSpeed, 0, 1),
          muted: paused,
        };
      } else {
        const sp = clamp(Math.hypot(p.vx, p.vz) / entry.spec.maxSpeed, 0, 1);
        state = {
          kind: 'heli',
          power: sp,
          speed: sp,
          rotor: p.rotor,
          wind: clamp((p.y - this.terrainAt(p.x, p.z)) / 60, 0, 1),
          muted: paused,
        };
      }
    }
    this.audio.update(state);
  }

  private updateHud(entry: AirWaterEntry): void {
    const ground = this.terrainAt(entry.physics.x, entry.physics.z);
    if (entry.type === 'boat') {
      const p = entry.physics;
      const speedKmh = Math.abs(p.vLong) * 3.6;
      const power = clamp(this.input.isDown('forward') || this.touch.throttle ? 1 : Math.abs(p.speed) / entry.spec.maxSpeed, 0, 1);
      const race = raceHudTextOrMessage(this.activeRace, this.raceMessage);
      const hint = entry.spec.sail
        ? 'W/S segeln · A/D lenken · F aussteigen'
        : 'W/S Gas & Bremse · A/D lenken · F aussteigen';
      this.applyHud(entry.spec.name, entry.spec.classLabel, speedKmh, null, 'Gas', power, '', '', race, hint);
      return;
    }
    const p = entry.physics;
    const hud = p.hud;
    const speedKmh = hud.speedKmh;
    const altAgl = Math.max(0, p.y - ground);
    const altText = `${Math.round(altAgl)} m`;
    const vsSign = hud.verticalSpeed >= 0 ? '+' : '−';
    const vsText = `${vsSign}${Math.abs(hud.verticalSpeed).toFixed(1).replace('.', ',')} m/s`;
    let powerLabel = 'Schub';
    let power = 0;
    let trimText = '';
    let holdText = '';
    let hint = '';
    if (p instanceof PlanePhysics) {
      powerLabel = 'Schub';
      power = p.throttle;
      trimText = `Trimmung ${formatTrim(p.trim)}${p.stalled ? ' · Strömungsabriss!' : ''}`;
      holdText = p.onGround ? 'am Boden' : p.onWater ? 'auf Wasser' : '';
      hint = 'W Schub · A/D rollen · Leertaste ziehen · C drücken · Q/E Trimmung · F aussteigen';
    } else {
      powerLabel = 'Kollektiv';
      power = p.collective;
      trimText = `Trimmung ${formatTrim(p.trim)}`;
      holdText = p.altHoldActive ? 'Höhe halten' : p.grounded ? 'am Boden' : p.rotor < 0.75 ? 'Rotor läuft hoch' : '';
      hint = 'Leertaste/C Kollektiv · W/S vor/zurück · A/D schwenken · Shift Höhe halten · Q/E Trimmung · F aussteigen';
    }
    const race = raceHudTextOrMessage(this.activeRace, this.raceMessage);
    this.applyHud(entry.spec.name, entry.spec.classLabel, speedKmh, { altText, vsText }, powerLabel, power, trimText, holdText, race, hint);
  }

  private applyHud(
    name: string,
    classLabel: string,
    speedKmh: number,
    altitude: { altText: string; vsText: string } | null,
    powerLabel: string,
    power: number,
    trimText: string,
    holdText: string,
    race: string,
    hint: string,
  ): void {
    const speed = Math.round(speedKmh);
    const powerPct = Math.round(clamp(power, 0, 1) * 100);
    const key = `${name}|${classLabel}|${speed}|${altitude?.altText ?? ''}|${altitude?.vsText ?? ''}|${powerLabel}|${powerPct}|${trimText}|${holdText}|${race}|${hint}`;
    if (key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.titleEl.textContent = `${name} · ${classLabel}`;
    this.speedEl.textContent = String(speed);
    const altRow = this.altEl;
    altRow.hidden = altitude === null;
    if (altitude) {
      const altValue = altRow.querySelector('.wg-aw__alt-value');
      const vs = altRow.querySelector('.wg-aw__vs');
      if (altValue) altValue.textContent = altitude.altText;
      if (vs) vs.textContent = altitude.vsText;
    }
    this.powerLabelEl.textContent = powerLabel;
    this.powerFillEl.style.width = `${powerPct}%`;
    this.trimEl.textContent = trimText;
    const hold = this.hudEl.querySelector('.wg-aw__hold');
    if (hold) hold.textContent = holdText;
    this.raceEl.hidden = race === '';
    this.raceEl.textContent = race;
    this.hintEl.textContent = hint;
  }

  /** Setzt HUD sofort zurück (z. B. beim Verlassen). */
  private resetHud(): void {
    this.lastHudKey = '';
    this.hudEl.hidden = true;
    this.touchEl.hidden = true;
  }

  // ------------------------------------------------------------ Debug / Test

  getDebugState(): {
    activeId: string | null;
    activeName: string | null;
    activeType: AirWaterKind | null;
    x: number;
    y: number;
    z: number;
    heading: number;
    speedKmh: number;
    altitudeAgl: number;
    health: number;
    raceId: string | null;
    raceStatus: string | null;
    raceNextIndex: number;
    raceElapsedSec: number;
    collision: { x: number; z: number; heading: number; vx: number; vz: number; spent: number } | null;
    entries: Array<{
      id: string;
      specId: string;
      type: AirWaterKind;
      x: number;
      y: number;
      z: number;
      heading: number;
      destroyed: boolean;
      respawnTimer: number;
      locked: boolean;
      capsized: boolean;
    }>;
    npcBoats: number;
    races: { boatWins: number; airWins: number };
    saved: { boatRaceWins: number; airRaceWins: number; completed: string[] };
  } {
    const active = this.active;
    let collision: { x: number; z: number; heading: number; vx: number; vz: number; spent: number } | null = null;
    if (active) {
      const p = active.physics;
      collision = { x: p.x, z: p.z, heading: p.heading, vx: 0, vz: 0, spent: 0 };
    }
    return {
      activeId: active?.id ?? null,
      activeName: active?.spec.name ?? null,
      activeType: active ? (active.type === 'boat' ? 'boat' : 'aircraft') : null,
      x: active?.physics.x ?? 0,
      y: active?.physics.y ?? 0,
      z: active?.physics.z ?? 0,
      heading: active?.physics.heading ?? 0,
      speedKmh: active
        ? active.type === 'boat'
          ? Math.abs(active.physics.vLong) * 3.6
          : active.physics.hud.speedKmh
        : 0,
      altitudeAgl: active ? Math.max(0, active.physics.y - this.terrainAt(active.physics.x, active.physics.z)) : 0,
      health: active?.physics.health ?? 0,
      raceId: this.activeRace?.raceId ?? null,
      raceStatus: this.activeRace?.status ?? null,
      raceNextIndex: this.activeRace?.nextIndex ?? 0,
      raceElapsedSec: this.activeRace?.elapsedSec ?? 0,
      collision,
      entries: this.entries.map((e) => ({
        id: e.id,
        specId: e.spec.id,
        type: e.type,
        x: Math.round(e.physics.x * 10) / 10,
        y: Math.round(e.physics.y * 10) / 10,
        z: Math.round(e.physics.z * 10) / 10,
        heading: e.physics.heading,
        destroyed: e.physics.destroyed,
        respawnTimer: e.respawnTimer,
        locked: e.type === 'boat' ? e.locked : false,
        capsized: e.type === 'boat' ? e.physics.capsized : false,
      })),
      npcBoats: this.npcBoats.length,
      races: { boatWins: this.save.state.airwater.boatRaceWins, airWins: this.save.state.airwater.airRaceWins },
      saved: {
        boatRaceWins: this.save.state.airwater.boatRaceWins,
        airRaceWins: this.save.state.airwater.airRaceWins,
        completed: [...this.save.state.airwater.completed],
      },
    };
  }

  /** Debug/Test: aktives Fahrzeug an eine Position setzen. */
  teleportActive(x: number, y: number | null, z: number, heading = 0): boolean {
    const entry = this.active;
    if (!entry) return false;
    const yPos = y ?? (entry.type === 'boat' ? waterSurfaceAt(x, z, this.timeSec) - 0.1 : this.terrainAt(x, z) + (entry.spec.kind === 'heli' ? 0.42 : 0.52));
    entry.physics.reset(x, yPos, z, heading);
    if (entry.type === 'aircraft' && entry.spec.kind === 'plane' && y !== null && y > this.terrainAt(x, z) + 3) {
      const plane = entry.physics as PlanePhysics;
      plane.onGround = false;
      plane.speed = entry.spec.liftOffSpeed * 1.1;
      plane.throttle = 0.8;
    }
    return true;
  }

  /** Kompakte Momentaufnahme des aktiven Boots (für Wasser-Aktivitäten). */
  getActiveBoatInfo(): {
    id: string;
    specId: BoatId;
    classLabel: string;
    x: number;
    z: number;
    y: number;
    heading: number;
    speed: number;
    speedFrac: number;
    health: number;
    maxHealth: number;
    capsized: boolean;
    destroyed: boolean;
    docked: boolean;
  } | null {
    const entry = this.active;
    if (!entry || entry.type !== 'boat') return null;
    const p = entry.physics;
    return {
      id: entry.id,
      specId: entry.spec.id,
      classLabel: entry.spec.classLabel,
      x: p.x,
      z: p.z,
      y: p.y,
      heading: p.heading,
      speed: p.speed,
      speedFrac: p.speedFrac,
      health: p.health,
      maxHealth: entry.spec.maxHealth,
      capsized: p.capsized,
      destroyed: p.destroyed,
      docked: p.docked,
    };
  }

  /** Nach Miete/Kauf: gesperrte Mietboote freischalten. */
  refreshBoatOwnership(): void {
    for (const entry of this.entries) {
      if (entry.type !== 'boat' || !entry.locked) continue;
      if (!this.isBoatAvailable(entry.spec.id)) continue;
      entry.locked = false;
      entry.explodedHandled = false;
      entry.respawnTimer = 0;
      this.respawnEntry(entry);
    }
  }

  /** Nach einem Flugzeugkauf: gesperrte Maschinen freischalten und am Heimatplatz bereitstellen. */
  refreshOwnership(): void {
    for (const entry of this.entries) {
      if (entry.type !== 'aircraft' || !entry.locked) continue;
      const owner = entry.spawn.requiresOwnership;
      if (!owner || !this.isAircraftOwned(owner)) continue;
      entry.locked = false;
      entry.explodedHandled = false;
      entry.respawnTimer = 0;
      const y = entry.spec.kind === 'heli' ? 0.3 : entry.spawn.y + 0.52;
      entry.physics.reset(entry.spawn.homeX, y, entry.spawn.homeZ, entry.spawn.homeHeading);
      entry.rig.root.visible = true;
      entry.rig.root.position.set(entry.spawn.homeX, y, entry.spawn.homeZ);
      entry.rig.root.rotation.y = entry.spawn.homeHeading;
    }
  }

  /** Kompakte Momentaufnahme des aktiven Fluggeräts (für Flugschule/Ring-Herausforderungen/Funk). */
  getActiveAircraftSnapshot(): {
    specId: string;
    specName: string;
    x: number;
    y: number;
    z: number;
    heading: number;
    onGround: boolean;
    onWater: boolean;
    speedKmh: number;
    health: number;
    waterCapable: boolean;
    destroyed: boolean;
  } | null {
    const entry = this.active;
    if (!entry || entry.type !== 'aircraft') return null;
    const p = entry.physics;
    const onGround = p instanceof PlanePhysics ? p.onGround : p.grounded;
    const onWater = p instanceof PlanePhysics ? p.onWater : false;
    return {
      specId: entry.spec.id,
      specName: entry.spec.name,
      x: p.x,
      y: p.y,
      z: p.z,
      heading: p.heading,
      onGround,
      onWater,
      speedKmh: p.hud.speedKmh,
      health: p.health,
      waterCapable: entry.spec.waterCapable,
      destroyed: p.destroyed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.audio.dispose();
    for (const entry of this.entries) {
      entry.rig.dispose();
      this.scene.remove(entry.rig.root);
      if (entry.type === 'aircraft' && entry.rig.rotorShadow) this.scene.remove(entry.rig.rotorShadow);
    }
    this.entries.length = 0;
    for (const npc of this.npcBoats) {
      npc.rig.dispose();
      this.scene.remove(npc.rig.root);
    }
    this.npcBoats.length = 0;
    this.npcPlane.dispose();
    this.scene.remove(this.npcPlane.root);
    for (const raceId of ['boat', 'air'] as const) {
      for (const ring of this.rings[raceId]) {
        ring.dispose();
        this.scene.remove(ring.group);
      }
      this.rings[raceId].length = 0;
    }
    this.markers.dispose();
    this.scene.remove(this.markers.root);
    this.hudEl.remove();
    this.touchEl.remove();
  }
}

type AirWaterKind = 'boat' | 'aircraft';

function formatTrim(trim: number): string {
  const pct = Math.round(trim * 100);
  if (pct === 0) return '0 %';
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)} %`;
}

function raceHudTextOrMessage(race: RaceState | null, message: string): string {
  if (message) return message;
  if (!race) return '';
  return raceHudText(race);
}

/** Beim Einsteigen den Auto-Save-Zustand leeren (eigene Fahrzeuge haben kein Auto-Tuning). */
function saveClearVehicleAfterEnter(save: SaveManager): void {
  save.updateVehicle(null);
}

/** Re-Export für Tests/andere Module. */
export { BOAT_RACE, isBoatWater, isWaterAt, HELIPADS };
