/**
 * Militärsystem (Web GTA v3.4):
 * - Militaria-Bunker am Stadtrand: Kauf/Miete von Rhino KPz, Falke AH, Wolf 4x4, Mule LKW
 *   mit Kaufbestätigung und Fahndungshinweis.
 * - Panzer: Ketten, drehbarer Turm, Kanone mit Nachladen/Explosion/Flächenschaden, Panzerung,
 *   Zerlegen von Polizeiautos durch Rammen.
 * - Militär-Jeep: schnelles Dach-MG mit Gurt und Nachladen.
 * - Kampfhubschrauber: vorhandene Helikopter-Fluglogik (HeliPhysics), lenkbare Raketen mit
 *   Zielerfassung, Bord-MG, Täuschkörper, eigene Kamera/HUD/Touch-Bedienung.
 * - Fahndung bis 5 Sterne, Munition begrenzt, Effekte skalieren mit der Qualitätsstufe.
 */
import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { AudioEngine } from '../core/AudioEngine';
import type { SaveManager } from '../save/SaveManager';
import type { PlayerModule } from '../player/PlayerModule';
import type { ThirdPersonCamera } from '../render/camera';
import type { VfxSystem } from '../vfx/VfxSystem';
import type { World } from '../world';
import type { PoliceSystem } from '../police/PoliceSystem';
import type { TrafficSystem } from '../traffic/TrafficSystem';
import type { VehicleManager } from '../vehicle/VehicleManager';
import { defaultTuning } from '../vehicle/tuning';
import { HeliPhysics, type FlightEnv, type FlightInput } from '../airwater/flightPhysics';
import { AirWaterAudio } from '../airwater/AirWaterAudio';
import type { ColliderWorld } from '../world/colliders';

/** Höchste feste Gebäude-/Wandkante an (x, z) für die Helikopter-Kollision. */
function militaryBuildingTopAt(colliders: ColliderWorld, x: number, z: number): number {
  let top = 0;
  for (const box of colliders.queryAABB(x, z, x, z)) {
    if (box.kind !== 'building' && box.kind !== 'wall' && box.kind !== 'prop') continue;
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
    if (box.maxY > top) top = box.maxY;
  }
  return top;
}
import {
  FLARE_CHARGES_MAX,
  FLARE_COOLDOWN_SEC,
  FLARE_HEAT_RELIEF,
  MILITARY_HELI_SPEC,
  MILITARY_OFFERS,
  MILITARY_OUTPOST,
  MILITARY_RENT_SECONDS,
  MILITARY_WEAPONS,
  WeaponAmmoState,
  blastDamageAt,
  getMilitaryOffer,
  normalizeAngle,
  rotateTurretToward,
  turretLocalYaw,
  type MilitaryOffer,
  type MilitaryVehicleId,
  type MilitaryWeaponId,
} from './militaryData';
import { AttackHeliRig, JeepGunRig, OutpostRig, TankTurretRig } from './MilitaryRigs';
import { MilitaryAudio } from './MilitaryAudio';
import './military.css';

type VehicleEntry = (typeof VehicleManager.prototype.vehicles)[number];

export interface MilitarySystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  input: InputManager;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  audio: AudioEngine;
  vfx: VfxSystem;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  camera: ThirdPersonCamera;
  police: PoliceSystem;
  traffic: TrafficSystem;
  groundHeight: (x: number, z: number) => number;
  isInside: () => boolean;
  isTouch: () => boolean;
  isPaused: () => boolean;
  onCameraBlend: () => void;
  /** Effekt-Stärke je Qualitätsstufe (Niedrig 0.55 .. Ultra 1.25). */
  qualityScale: () => number;
  lowQuality: boolean;
  onShopStateChange?: (open: boolean) => void;
}

interface GroundMilitary {
  entry: VehicleEntry;
  kind: 'tank' | 'jeep' | 'truck';
  turret: TankTurretRig | null;
  gun: JeepGunRig | null;
  weapon: WeaponAmmoState | null;
  turretYawWorld: number;
  targetYawWorld: number;
  lockTargetId: string | null;
  crushCooldown: number;
  resupplyTimer: number;
}

interface Rocket {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  targetId: string | null;
  life: number;
  trailTimer: number;
}

const TANK_TURRET_Y = 1.9;
const TANK_TURRET_Z = 0.12;
const JEEP_GUN_Y = 2.12;
const JEEP_GUN_Z = 0.35;
const TURRET_TURN_RATE_TANK = 1.35;
const TURRET_TURN_RATE_JEEP = 3.6;
const HELI_SOUND_SILENT = { kind: 'none' as const, power: 0, speed: 0, rotor: 0, wind: 0, muted: true };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatCash(value: number): string {
  return `$${Math.round(Math.max(0, value)).toLocaleString('de-DE')}`;
}

export class MilitarySystem {
  private readonly o: MilitarySystemOptions;
  private readonly outpost: OutpostRig;
  private readonly outpostX: number;
  private readonly outpostZ: number;
  private readonly heliPadX: number;
  private readonly heliPadZ: number;
  private readonly outpostGround: number;
  private readonly militaryAudio: MilitaryAudio;
  private readonly heliAudio = new AirWaterAudio();
  private readonly audioDisposer: () => void;

  // Stützpunkt-Marker & Panel
  private readonly hintEl: HTMLDivElement;
  private readonly hudEl: HTMLDivElement;
  private readonly hudTitle: HTMLElement;
  private readonly hudWeapons: HTMLElement;
  private readonly hudReloadFill: HTMLElement;
  private readonly hudReloadLabel: HTMLElement;
  private readonly hudHint: HTMLElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelList: HTMLElement;
  private readonly panelCash: HTMLElement;
  private readonly panelMsg: HTMLElement;
  private shopOpen = false;
  private pendingConfirm: { offerId: MilitaryVehicleId; mode: 'buy' | 'rent' } | null = null;
  private panelRenderedKey = '';

  // Bodenfahrzeuge
  private readonly ground: GroundMilitary[] = [];
  private padCursor = 0;
  private readonly rentals = new Map<string, number>();
  private readonly despawnedRentals: Array<{ id: string; kind: 'ground' | 'heli' }> = [];

  // Hubschrauber
  private readonly heliRig: AttackHeliRig;
  private readonly heliPhysics: HeliPhysics;
  private heliActive = false;
  private heliJustEntered = false;
  private heliUnlocked = false;
  private heliRentUntil = 0;
  private heliRespawnTimer = 0;
  private heliExplodedHandled = false;
  private readonly heliRocketAmmo = new WeaponAmmoState(MILITARY_WEAPONS.heliRockets);
  private readonly heliMgAmmo = new WeaponAmmoState(MILITARY_WEAPONS.heliMg);
  private heliFlares = FLARE_CHARGES_MAX;
  private heliFlareCooldown = 0;
  private heliLockId: string | null = null;
  private readonly rockets: Rocket[] = [];
  private readonly rocketGeo: THREE.CylinderGeometry;
  private readonly rocketMat: THREE.MeshStandardMaterial;
  private readonly flareGeo: THREE.SphereGeometry;
  private readonly flareMat: THREE.MeshBasicMaterial;

  // Kamera / Heli
  private readonly camPos = new THREE.Vector3();
  private camInit = false;
  private camYawOffset = 0;
  private camPitch = 0.3;
  private readonly camTarget = new THREE.Vector3();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  private timeSec = 0;
  private elapsed = 0;
  private disposed = false;
  private hudKey = '';
  private heliResupplyTimer = 0;
  private saveCounter = 0;

  constructor(options: MilitarySystemOptions) {
    this.o = options;
    this.militaryAudio = new MilitaryAudio(options.audio);
    const { x, z } = this.findOutpostAnchor();
    this.outpostX = x;
    this.outpostZ = z;
    this.outpostGround = options.groundHeight(x, z);
    this.heliPadX = x + MILITARY_OUTPOST.heliPadOffsetX;
    this.heliPadZ = z + MILITARY_OUTPOST.heliPadOffsetZ;

    // Stützpunkt aufbauen.
    this.outpost = new OutpostRig();
    this.outpost.root.position.set(x, this.outpostGround, z);
    this.outpost.root.rotation.y = MILITARY_OUTPOST.heading;
    // Bunker-Blickrichtung: Eingang (+Z lokal) zeigt nach Süden zur Stadt.
    options.scene.add(this.outpost.root);
    this.outpost.heliPad.position.set(this.heliPadX, options.groundHeight(this.heliPadX, this.heliPadZ), this.heliPadZ);
    options.scene.add(this.outpost.heliPad);

    // HUD, Hinweis und Bunker-Panel (DOM).
    this.hintEl = document.createElement('div');
    this.hintEl.className = 'wg-mil-hint';
    this.hintEl.hidden = true;
    options.root.appendChild(this.hintEl);

    this.hudEl = document.createElement('div');
    this.hudEl.className = 'wg-mil';
    this.hudEl.hidden = true;
    this.hudEl.innerHTML =
      '<div class="wg-mil__title"></div>' +
      '<div class="wg-mil__weapons"></div>' +
      '<div class="wg-mil__reload" hidden><div class="wg-mil__bar"><span></span></div><span class="wg-mil__reload-label">Nachladen</span></div>' +
      '<div class="wg-mil__hint"></div>';
    this.hudTitle = this.hudEl.querySelector('.wg-mil__title') as HTMLElement;
    this.hudWeapons = this.hudEl.querySelector('.wg-mil__weapons') as HTMLElement;
    this.hudReloadFill = this.hudEl.querySelector('.wg-mil__bar span') as HTMLElement;
    this.hudReloadLabel = this.hudEl.querySelector('.wg-mil__reload-label') as HTMLElement;
    this.hudHint = this.hudEl.querySelector('.wg-mil__hint') as HTMLElement;
    options.root.appendChild(this.hudEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-mil-panel';
    this.panelEl.hidden = true;
    this.panelEl.innerHTML =
      '<div class="wg-mil-panel__card">' +
      '<div class="wg-mil-panel__head"><b>Militaria-Bunker</b><span class="wg-mil-panel__cash"></span></div>' +
      '<p class="wg-mil-panel__warn">Achtung: Waffen von Panzer und Kampfhubschrauber erzeugen Fahndung bis 5 Sterne. Kauf und Miete nur mit Bestätigung.</p>' +
      '<div class="wg-mil-panel__msg"></div>' +
      '<div class="wg-mil-panel__list"></div>' +
      '<button type="button" class="wg-mil-panel__close">Schließen</button>' +
      '</div>';
    this.panelCash = this.panelEl.querySelector('.wg-mil-panel__cash') as HTMLElement;
    this.panelMsg = this.panelEl.querySelector('.wg-mil-panel__msg') as HTMLElement;
    this.panelList = this.panelEl.querySelector('.wg-mil-panel__list') as HTMLElement;
    (this.panelEl.querySelector('.wg-mil-panel__close') as HTMLButtonElement).addEventListener('click', (event) => {
      event.preventDefault();
      this.closeShop();
    });
    this.panelEl.addEventListener('pointerdown', (event) => event.stopPropagation());
    options.root.appendChild(this.panelEl);

    this.heliRig = new AttackHeliRig();
    options.scene.add(this.heliRig.root);
    this.heliPhysics = new HeliPhysics(MILITARY_HELI_SPEC);
    this.resetHeliAtPad();
    this.heliUnlocked = options.save.state.military.heliOwned;

    this.rocketGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.9, 8);
    this.rocketGeo.rotateX(Math.PI / 2);
    this.rocketMat = new THREE.MeshStandardMaterial({ color: 0x9a9f9a, emissive: new THREE.Color(0xffb060), emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.4 });
    this.flareGeo = new THREE.SphereGeometry(0.12, 8, 6);
    this.flareMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0 });

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.code === 'Escape' && this.shopOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.closeShop();
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    this.audioDisposer = () => window.removeEventListener('keydown', onKeyDown, { capture: true });

    // Bereits vorhandene Militärfahrzeuge (z. B. aus dem Spielstand) übernehmen.
    this.syncFromSave();
  }

  // ------------------------------------------------------------ Stützpunkt

  private findOutpostAnchor(): { x: number; z: number } {
    const colliders = this.o.world.colliders;
    let best = { x: MILITARY_OUTPOST.x, z: MILITARY_OUTPOST.z };
    let bestFree = false;
    const tryPoint = (x: number, z: number): boolean => {
      if (this.o.groundHeight(x, z) < -0.2) return false;
      if (colliders.queryCircle(x, z, 5.6).length > 0) return false;
      return true;
    };
    if (tryPoint(best.x, best.z)) return best;
    for (let radius = 6; radius <= 46 && !bestFree; radius += 4) {
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        const x = MILITARY_OUTPOST.x + Math.cos(a) * radius;
        const z = MILITARY_OUTPOST.z + Math.sin(a) * radius;
        if (z > -620) continue;
        if (tryPoint(x, z)) {
          best = { x, z };
          bestFree = true;
          break;
        }
      }
    }
    return best;
  }

  private padPosition(index: number): { x: number; z: number; heading: number } {
    const pad = MILITARY_OUTPOST.pads[index % MILITARY_OUTPOST.pads.length]!;
    // Pads liegen lokal vor dem Bunker; Bunker ist um heading gedreht (PI → Eingang +Z lokal zeigt nach -Z?).
    const cosH = Math.cos(MILITARY_OUTPOST.heading);
    const sinH = Math.sin(MILITARY_OUTPOST.heading);
    const x = this.outpostX + pad.x * cosH + pad.z * sinH;
    const z = this.outpostZ - pad.x * sinH + pad.z * cosH;
    return { x, z, heading: pad.heading };
  }

  get isPanelOpen(): boolean {
    return this.shopOpen;
  }

  get isHeliActive(): boolean {
    return this.heliActive;
  }

  get outpostInfo(): { name: string; x: number; z: number; heliPadX: number; heliPadZ: number } {
    return {
      name: MILITARY_OUTPOST.name,
      x: this.outpostX,
      z: this.outpostZ,
      heliPadX: this.heliPadX,
      heliPadZ: this.heliPadZ,
    };
  }

  // ------------------------------------------------------------ Katalog / Kauf / Miete

  openShop(): void {
    if (this.shopOpen) return;
    this.shopOpen = true;
    this.pendingConfirm = null;
    this.panelEl.hidden = false;
    this.panelMsg.textContent = '';
    this.panelRenderedKey = '';
    this.o.input.setEnabled(false);
    this.o.input.resetState();
    this.renderPanel();
    this.o.onShopStateChange?.(true);
  }

  closeShop(): void {
    if (!this.shopOpen) return;
    this.shopOpen = false;
    this.pendingConfirm = null;
    this.panelEl.hidden = true;
    this.o.input.setEnabled(true);
    this.o.input.resetState();
    this.o.onShopStateChange?.(false);
  }

  private isOfferOwned(offer: MilitaryOffer): boolean {
    if (offer.kind === 'air') return this.o.save.state.military.heliOwned;
    return this.o.save.state.garage.owned.includes(offer.id);
  }

  private isRented(offer: MilitaryOffer): boolean {
    if (offer.kind === 'air') return this.heliRentUntil > this.timeSec;
    for (const [id, until] of this.rentals) {
      if (until <= this.timeSec) continue;
      const entry = this.o.vehicles.vehicles.find((candidate) => candidate.id === id);
      if (entry && entry.physics.spec.id === offer.id) return true;
    }
    return false;
  }

  /** Kauft oder mietet ein Fahrzeug (mit Geldprüfung). Gibt eine Meldung zurück. */
  private purchase(offerId: MilitaryVehicleId, mode: 'buy' | 'rent'): string {
    const offer = getMilitaryOffer(offerId);
    if (!offer) return 'Unbekanntes Angebot.';
    const controller = this.o.player.controller;
    const price = mode === 'buy' ? offer.price : offer.rentPrice;
    if (controller.cash < price) return `Zu wenig Geld – ${offer.name} kostet ${formatCash(price)}.`;
    controller.addCash(-price);
    this.o.save.updatePlayer({ cash: controller.cash });
    this.o.bus.emit('onCashTransaction', {
      label: `Militaria-Bunker: ${offer.name} ${mode === 'buy' ? 'gekauft' : 'gemietet'}`,
      amount: -price,
      kind: 'purchase',
    });

    if (mode === 'buy') {
      if (offer.kind === 'air') {
        this.o.save.updateMilitary({ heliOwned: true, purchases: this.o.save.state.military.purchases + 1 });
        this.heliUnlocked = true;
        this.heliRentUntil = 0;
        if (this.heliPhysics.destroyed) this.respawnHeli();
        this.o.bus.emit('onNotification', {
          text: `Falke AH gekauft! Er steht am Helipad des Militaria-Bunkers. Waffen erzeugen Fahndung.`,
          tone: 'success',
          durationMs: 3800,
        });
      } else {
        this.o.save.addOwnedVehicle(offer.id);
        this.o.save.updateMilitary({ purchases: this.o.save.state.military.purchases + 1 });
        this.ensureGroundVehicle(offer.id, true);
        this.o.bus.emit('onNotification', {
          text: `${offer.name} gekauft! Er steht am Militaria-Bunker. Waffen erzeugen Fahndung.`,
          tone: 'success',
          durationMs: 3800,
        });
      }
    } else {
      this.o.save.updateMilitary({ rentals: this.o.save.state.military.rentals + 1 });
      if (offer.kind === 'air') {
        this.heliUnlocked = true;
        this.heliRentUntil = this.timeSec + MILITARY_RENT_SECONDS;
        if (this.heliPhysics.destroyed) this.respawnHeli();
        this.o.bus.emit('onNotification', {
          text: `Falke AH für 10 Minuten gemietet. Waffen erzeugen Fahndung.`,
          tone: 'info',
          durationMs: 3600,
        });
      } else {
        const entry = this.ensureGroundVehicle(offer.id, false);
        if (entry) this.rentals.set(entry.id, this.timeSec + MILITARY_RENT_SECONDS);
        this.o.bus.emit('onNotification', {
          text: `${offer.name} für 10 Minuten gemietet. Waffen erzeugen Fahndung.`,
          tone: 'info',
          durationMs: 3600,
        });
      }
    }
    this.o.audio.playPickup();
    this.o.save.updatePlayer({ cash: controller.cash });
    this.o.save.save('auto');
    return `${offer.name} ${mode === 'buy' ? 'gekauft' : 'gemietet'} (${formatCash(price)}).`;
  }

  private ensureGroundVehicle(specId: string, moveToPad: boolean): VehicleEntry | null {
    const existing = this.ground.find((g) => g.entry.physics.spec.id === specId && !g.entry.physics.destroyed);
    if (existing) {
      if (moveToPad) {
        const pad = this.padPosition(this.padCursor++);
        const p = existing.entry.physics;
        p.reset(pad.x, pad.z, pad.heading);
        p.health = p.spec.maxHealth;
        existing.entry.explodedHandled = false;
        existing.entry.rig.root.position.set(pad.x, 0, pad.z);
        existing.entry.rig.root.rotation.y = pad.heading;
      }
      return existing.entry;
    }
    const pad = this.padPosition(this.padCursor++);
    const groundY = this.o.groundHeight(pad.x, pad.z);
    if (Math.abs(groundY) > 1.5) return null;
    let entry: VehicleEntry;
    try {
      entry = this.o.vehicles.spawnVehicle(specId, pad.x, pad.z, pad.heading, defaultTuning());
    } catch {
      return null;
    }
    entry.rig.root.position.set(pad.x, groundY, pad.z);
    entry.rig.root.rotation.y = pad.heading;
    this.attachGroundEntry(entry);
    return entry;
  }

  private attachGroundEntry(entry: VehicleEntry): GroundMilitary | null {
    const existing = this.ground.find((g) => g.entry === entry);
    if (existing) return existing;
    const kind = entry.physics.spec.militaryKind;
    if (!kind) return null;
    let turret: TankTurretRig | null = null;
    let gun: JeepGunRig | null = null;
    let weapon: WeaponAmmoState | null = null;
    if (kind === 'tank') {
      turret = new TankTurretRig();
      turret.group.position.set(0, TANK_TURRET_Y, TANK_TURRET_Z);
      const rootHolder = new THREE.Group();
      rootHolder.position.set(0, TANK_TURRET_Y, TANK_TURRET_Z);
      turret.group.position.set(0, 0, 0);
      rootHolder.add(turret.group);
      entry.rig.attachToRoot(rootHolder);
      (turret as unknown as { holder?: THREE.Group }).holder = rootHolder;
      weapon = new WeaponAmmoState(MILITARY_WEAPONS.tankCannon);
    } else if (kind === 'jeep') {
      gun = new JeepGunRig();
      gun.group.position.set(0, JEEP_GUN_Y, JEEP_GUN_Z);
      entry.rig.attachToRoot(gun.group);
      weapon = new WeaponAmmoState(MILITARY_WEAPONS.jeepMg);
    }
    const record: GroundMilitary = {
      entry,
      kind,
      turret,
      gun,
      weapon,
      turretYawWorld: entry.physics.heading,
      targetYawWorld: entry.physics.heading,
      lockTargetId: null,
      crushCooldown: 0,
      resupplyTimer: 0,
    };
    this.ground.push(record);
    return record;
  }

  private removeGroundRecord(entry: VehicleEntry): void {
    const index = this.ground.findIndex((g) => g.entry === entry);
    if (index < 0) return;
    const rec = this.ground[index]!;
    const holder = (rec.turret as unknown as { holder?: THREE.Group } | null)?.holder;
    if (holder) holder.removeFromParent();
    rec.gun?.group.removeFromParent();
    rec.turret?.dispose();
    rec.gun?.dispose();
    this.ground.splice(index, 1);
    this.rentals.delete(entry.id);
  }

  // ------------------------------------------------------------ Hubschrauber

  private resetHeliAtPad(): void {
    const ground = this.o.groundHeight(this.heliPadX, this.heliPadZ);
    this.heliPhysics.reset(this.heliPadX, ground + 0.42, this.heliPadZ, MILITARY_OUTPOST.heading);
    this.heliRig.root.position.set(this.heliPadX, ground + 0.42, this.heliPadZ);
    this.heliRig.root.rotation.set(0, MILITARY_OUTPOST.heading, 0);
    this.heliRig.root.visible = true;
    this.heliExplodedHandled = false;
    this.heliLockId = null;
    this.heliRocketAmmo.refill();
    this.heliMgAmmo.refill();
    this.heliFlares = FLARE_CHARGES_MAX;
  }

  private respawnHeli(): void {
    this.resetHeliAtPad();
  }

  /** Einsteigen in den Falke AH (von main über onEnterVehicle aufgerufen). */
  tryEnterHeliNear(x: number, z: number): boolean {
    if (this.heliActive || this.o.isInside()) return false;
    if (!this.heliUnlocked || this.heliPhysics.destroyed || this.heliRespawnTimer > 0) return false;
    const p = this.heliPhysics;
    const ground = this.o.groundHeight(p.x, p.z);
    if (p.y - ground > 6) return false;
    if (Math.hypot(p.x - x, p.z - z) > MILITARY_OUTPOST.heliEnterRadius + 3) return false;
    return this.enterHeli();
  }

  enterHeli(): boolean {
    if (this.heliActive) return true;
    if (!this.heliUnlocked) {
      this.notify('Der Falke AH ist gesperrt – erst am Militaria-Bunker kaufen oder mieten.', 'warning');
      return false;
    }
    if (this.heliPhysics.destroyed || this.heliRespawnTimer > 0) {
      this.notify('Der Falke AH wird noch repariert.', 'info');
      return false;
    }
    // Bodenfahrzeug verlassen.
    if (this.o.vehicles.active) {
      this.o.vehicles.exitVehicle();
      if (this.o.vehicles.active) this.o.vehicles.active = null;
    }
    this.heliActive = true;
    this.heliJustEntered = true;
    this.camInit = false;
    this.camYawOffset = 0;
    this.camPitch = 0.3;
    this.o.player.setOnFoot(false);
    this.o.input.setVirtualAxes(0, 0);
    this.o.camera.snapBehind(this.heliPhysics.heading);
    this.o.bus.emit('onVehicleEnter', { vehicleId: 'falkeAH', playerId: 'player', vehicleClass: 'heli' });
    this.o.bus.emit('onNotification', {
      text: 'Falke AH: Leertaste = Kollektiv hoch, C = runter, W/S = vor/zurück, A/D = schwenken, FEUER = Rakete, ZIELEN = Bord-MG, X = Täuschkörper, F = aussteigen',
      tone: 'info',
      durationMs: 4200,
    });
    return true;
  }

  exitHeli(): boolean {
    if (!this.heliActive) return false;
    const p = this.heliPhysics;
    const ground = this.o.groundHeight(p.x, p.z);
    const altitude = p.y - ground;
    if (altitude > 5.5) {
      this.o.player.controller.launchAirborne(p.x, Math.max(ground + 3, p.y - 1), p.z, p.heading);
      this.o.player.camera.setYaw(p.heading);
      this.o.bus.emit('onNotification', {
        text: 'Absprung! Fallschirm mit K (Handy: SCHIRM) öffnen.',
        tone: 'success',
        durationMs: 3000,
      });
    } else {
      this.o.player.controller.teleport(p.x + 2.6, ground, p.z, p.heading);
      this.o.player.camera.setYaw(p.heading);
    }
    this.o.player.setOnFoot(true);
    this.heliActive = false;
    this.o.save.updateVehicle(null);
    const pos = this.o.player.controller.position;
    this.o.save.updatePlayer({ x: pos.x, y: pos.y, z: pos.z, heading: this.o.player.controller.facingYaw });
    this.heliAudio.update(HELI_SOUND_SILENT);
    const cam = this.o.camera.getCamera();
    cam.fov = 62;
    cam.updateProjectionMatrix();
    this.o.bus.emit('onVehicleExit', { vehicleId: 'falkeAH', playerId: 'player' });
    this.o.onCameraBlend();
    return true;
  }

  /** Verlässt den Hubschrauber sofort (Neustart/Laden/Pause). */
  forceExitHeli(): void {
    if (!this.heliActive) return;
    this.heliActive = false;
    this.o.player.setOnFoot(true);
    this.heliAudio.update(HELI_SOUND_SILENT);
    const cam = this.o.camera.getCamera();
    cam.fov = 62;
    cam.updateProjectionMatrix();
  }

  /** Gleicht Militärfahrzeuge mit dem Spielstand ab (Neustart/Laden). */
  syncFromSave(): void {
    this.forceExitHeli();
    this.rentals.clear();
    this.heliRentUntil = 0;
    const owned = this.o.save.state.garage.owned;
    const militaryIds = ['rhino', 'wolf', 'mule'];
    // Nicht mehr besessene Militärfahrzeuge entfernen.
    for (const rec of [...this.ground]) {
      if (!owned.includes(rec.entry.physics.spec.id)) {
        if (this.o.vehicles.active === rec.entry) {
          this.o.vehicles.exitVehicle();
          if (this.o.vehicles.active === rec.entry) this.o.vehicles.active = null;
        }
        this.removeGroundRecord(rec.entry);
        this.o.vehicles.despawnVehicle(rec.entry);
      }
    }
    // Besessene Militärfahrzeuge am Stützpunkt bereitstellen (wenn nicht schon vorhanden).
    let pad = 0;
    for (const id of militaryIds) {
      if (!owned.includes(id)) continue;
      let rec = this.ground.find((g) => g.entry.physics.spec.id === id);
      if (!rec) {
        const pos = this.padPosition(pad);
        pad += 1;
        try {
          const entry = this.o.vehicles.spawnVehicle(id, pos.x, pos.z, pos.heading, defaultTuning());
          entry.rig.root.position.set(pos.x, this.o.groundHeight(pos.x, pos.z), pos.z);
          entry.rig.root.rotation.y = pos.heading;
          rec = this.attachGroundEntry(entry) ?? undefined;
        } catch {
          // Platz belegt – Fahrzeug bleibt in der Garage (über Handy-Auto-Rufen nutzbar).
        }
      }
    }
    this.heliUnlocked = this.o.save.state.military.heliOwned;
    if (!this.heliActive && (this.heliPhysics.destroyed || this.heliRespawnTimer > 0)) {
      this.respawnHeli();
    }
    this.hudKey = '';
  }

  // ------------------------------------------------------------ Fixed Step

  fixedUpdate(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    if (this.o.isInside()) return;
    const step = clamp(dt, 0.0001, 0.05);
    this.timeSec += step;

    // Hubschrauber-Physik.
    if (this.heliActive) {
      const input = this.readFlightInput();
      const env: FlightEnv = {
        groundAt: (x, z) => this.o.groundHeight(x, z),
        waterAt: () => false,
        buildingTopAt: (x, z) => militaryBuildingTopAt(this.o.world.colliders, x, z),
        timeSec: this.timeSec,
      };
      this.heliPhysics.step(step, input, env);
      this.stepRockets(step);
      if (this.heliPhysics.destroyed && !this.heliExplodedHandled) {
        this.onHeliDestroyed();
      }
    } else if (this.heliRespawnTimer > 0) {
      this.heliRespawnTimer = Math.max(0, this.heliRespawnTimer - step);
      if (this.heliRespawnTimer <= 0 && this.heliUnlocked) this.respawnHeli();
    }

    // Bodenfahrzeuge: Nachladen, MG-Gurte, Turmziel.
    for (const rec of this.ground) {
      const p = rec.entry.physics;
      if (rec.weapon) rec.weapon.step(step);
      if (rec.crushCooldown > 0) rec.crushCooldown = Math.max(0, rec.crushCooldown - step);
      if (rec.resupplyTimer > 0) rec.resupplyTimer = Math.max(0, rec.resupplyTimer - step);
      if (p.destroyed) continue;
      // MG-Gurt weiterschießen.
      if (rec.weapon && rec.kind === 'jeep' && rec.entry === this.o.vehicles.active) {
        if (rec.weapon.stepBurst(step)) this.fireJeepBullet(rec);
      }
    }

    // Miet-Limits prüfen.
    for (const [id, until] of [...this.rentals]) {
      if (until > this.timeSec) continue;
      this.rentals.delete(id);
      if (this.o.vehicles.active?.id === id) {
        this.o.vehicles.exitVehicle();
        if (this.o.vehicles.active?.id === id) this.o.vehicles.active = null;
      }
      this.despawnedRentals.push({ id, kind: 'ground' });
    }
    if (this.heliRentUntil > 0 && this.heliRentUntil <= this.timeSec) {
      this.heliRentUntil = 0;
      if (!this.o.save.state.military.heliOwned) {
        this.heliUnlocked = false;
        if (this.heliActive) {
          this.exitHeli();
          this.notify('Miete für den Falke AH abgelaufen – am Bunker neu mieten.', 'warning');
          this.resetHeliAtPad();
        }
      }
    }
  }

  private readFlightInput(): FlightInput {
    const input = this.o.input;
    const axes = input.getVirtualAxes();
    const keySteer = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);
    return {
      forward: input.isDown('forward') ? 1 : 0,
      backward: input.isDown('backward') ? 1 : 0,
      leftRight: clamp(keySteer + axes.x, -1, 1),
      up: input.isDown('jump') ? 1 : 0,
      down: input.isDown('crouch') ? 1 : 0,
      stickY: clamp(axes.y, -1, 1),
      handbrake: input.isDown('handbrake'),
      altitudeHold: input.isDown('sprint'),
      trimUp: input.isCodeDown('KeyE'),
      trimDown: input.isCodeDown('KeyQ'),
    };
  }

  // ------------------------------------------------------------ Frame-Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = clamp(dt, 0.0001, 0.08);
    this.elapsed += step;
    this.outpost.update(step, this.elapsed);

    this.adoptMilitaryVehicles();
    this.processDespawnedRentals();

    const paused = this.o.isPaused() || this.shopOpen;
    if (this.heliActive) {
      this.updateHeliFrame(step, paused);
    } else {
      this.updateGroundFrame(step, paused);
      this.updateHeliIdle(step);
      this.updateOutpostPrompt();
    }
    if (this.heliFlareCooldown > 0) this.heliFlareCooldown = Math.max(0, this.heliFlareCooldown - step);
    if (this.shopOpen) this.renderPanel();
    this.updateHud();
  }

  private adoptMilitaryVehicles(): void {
    for (const entry of this.o.vehicles.vehicles) {
      if (!entry.physics.spec.militaryKind) continue;
      if (this.ground.some((g) => g.entry === entry)) continue;
      this.attachGroundEntry(entry);
    }
  }

  private processDespawnedRentals(): void {
    while (this.despawnedRentals.length > 0) {
      const item = this.despawnedRentals.shift()!;
      const entry = this.o.vehicles.vehicles.find((candidate) => candidate.id === item.id);
      if (!entry) continue;
      this.removeGroundRecord(entry);
      this.o.vehicles.despawnVehicle(entry);
      this.notify('Miete abgelaufen – Fahrzeug zurückgegeben.', 'info');
    }
  }

  // ------------------------------------------------------------ Stützpunkt-Hinweis

  private updateOutpostPrompt(): void {
    const activeVehicle = this.o.vehicles.active;
    const pos = activeVehicle ? activeVehicle.physics : this.o.player.controller.position;
    const near = Math.hypot(pos.x - this.outpostX, pos.z - this.outpostZ) <= MILITARY_OUTPOST.interactRadius;
    const canOpen = near && !activeVehicle && !this.shopOpen && !this.o.isInside();
    this.hintEl.hidden = !canOpen;
    if (!canOpen) return;
    this.hintEl.textContent = this.o.isTouch()
      ? 'MILITARIA-BUNKER – Knopf EIN/AUS zum Öffnen'
      : 'Militaria-Bunker – [E] öffnen';
    if (this.o.input.wasPressed('interact') && !this.o.isPaused()) {
      this.openShop();
    }
  }

  // ------------------------------------------------------------ Bodenfahrzeuge

  private updateGroundFrame(dt: number, paused: boolean): void {
    const active = this.o.vehicles.active;
    for (const rec of this.ground) {
      const p = rec.entry.physics;
      if (rec.turret) rec.turret.update(dt);
      if (rec.gun) rec.gun.update(dt);
      if (p.destroyed) continue;

      // Turm/MG auf Ziel richten (nur eigenes aktives Fahrzeug).
      if (rec.entry !== active) continue;
      const target = this.findGroundTarget(rec);
      const cam = this.o.camera.getCamera();
      cam.getWorldDirection(this.tmpDir);
      const fallbackYaw = Math.atan2(this.tmpDir.x, this.tmpDir.z);
      let desiredYaw = fallbackYaw;
      if (target) {
        desiredYaw = Math.atan2(target.center.x - p.x, target.center.z - p.z);
        rec.lockTargetId = target.id;
      } else {
        rec.lockTargetId = null;
      }
      rec.targetYawWorld = desiredYaw;
      const rate = rec.kind === 'tank' ? TURRET_TURN_RATE_TANK : TURRET_TURN_RATE_JEEP;
      rec.turretYawWorld = rotateTurretToward(rec.turretYawWorld, desiredYaw, rate, dt);
      const local = turretLocalYaw(p.heading, rec.turretYawWorld);
      if (rec.turret) rec.turret.group.rotation.y = local;
      if (rec.gun) rec.gun.yawPivot.rotation.y = local;

      // Nachschub am Stützpunkt.
      if (paused || !rec.weapon) continue;
      if (Math.hypot(p.x - this.outpostX, p.z - this.outpostZ) <= MILITARY_OUTPOST.resupplyRadius) {
        rec.resupplyTimer -= dt;
        if (rec.resupplyTimer <= 0 && rec.weapon.ammo < rec.weapon.spec.ammoMax) {
          rec.resupplyTimer = 1.2;
          rec.weapon.resupply();
        }
      }

      // Panzer zerlegt Polizeiautos durch Rammen.
      if (rec.kind === 'tank' && rec.crushCooldown <= 0 && Math.abs(p.speed) > 4) {
        const targets = this.o.player.targets.getTargets();
        for (const t of targets) {
          if (!t.alive || !t.id.startsWith('police_car')) continue;
          const dx = t.center.x - p.x;
          const dz = t.center.z - p.z;
          if (dx * dx + dz * dz > (p.spec.halfLength + 1.6) ** 2) continue;
          rec.crushCooldown = 0.4;
          this.o.player.targets.applyDamage(t.id, 75, 'tank_ram', { x: t.center.x, y: t.center.y, z: t.center.z });
          this.o.traffic.panicWave(p.x, p.z, 26);
          this.addHeat('policeCarHit');
          break;
        }
      }

      // Schießen (Taste FEUER / Linksklick / Touch FEUER).
      if (rec.weapon && (this.o.input.isDown('fire') || this.o.input.wasPressed('fire'))) {
        if (rec.weapon.trigger()) {
          if (rec.kind === 'tank') {
            this.fireTankCannon(rec);
          } else {
            this.militaryAudio.playMg();
            this.fireJeepBullet(rec);
          }
        }
      }
      if (this.o.input.wasPressed('reload') && rec.weapon.reloading) {
        // Manueller Hinweis: Nachladen läuft automatisch.
      }
    }
  }

  private findGroundTarget(rec: GroundMilitary): { id: string; center: THREE.Vector3 } | null {
    const p = rec.entry.physics;
    const range = rec.weapon?.spec.lockRange ?? 80;
    const targets = this.o.player.targets.getTargets();
    let best: { id: string; center: THREE.Vector3 } | null = null;
    let bestDist = range;
    for (const t of targets) {
      if (!t.alive) continue;
      if (t.id.startsWith('falkeAH') || t.id === rec.entry.id) continue;
      if (t.kind === 'prop') continue;
      const dx = t.center.x - p.x;
      const dz = t.center.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range || dist >= bestDist) continue;
      // Eigene Fahrzeuge nicht anvisieren (nur Polizei, Verkehr, Personen).
      if (t.id.startsWith('police_')) {
        // Polizei bevorzugen.
        bestDist = dist * 0.6;
        best = { id: t.id, center: t.center };
      } else {
        bestDist = dist;
        best = { id: t.id, center: t.center };
      }
    }
    return best;
  }

  private fireTankCannon(rec: GroundMilitary): void {
    const p = rec.entry.physics;
    const weapon = MILITARY_WEAPONS.tankCannon;
    this.militaryAudio.playCannon();
    rec.turret?.kick();
    this.o.camera.addImpactShake(0.85);
    const cosY = Math.cos(rec.turretYawWorld);
    const sinY = Math.sin(rec.turretYawWorld);
    const muzzle = {
      x: p.x + sinY * 4.4,
      y: 2.35,
      z: p.z + cosY * 4.4,
    };
    const target = rec.lockTargetId ? this.o.player.targets.get(rec.lockTargetId) : null;
    let impactX: number;
    let impactZ: number;
    if (target && target.alive) {
      impactX = target.center.x;
      impactZ = target.center.z;
    } else {
      impactX = p.x + sinY * 85;
      impactZ = p.z + cosY * 85;
    }
    this.o.vfx.spawnMuzzleFlash(muzzle, { x: sinY, y: 0.05, z: cosY }, { size: 1.6 });
    this.o.vfx.spawnTracer(muzzle, { x: impactX, y: 1.2, z: impactZ });
    this.detonate(impactX, impactZ, weapon.damage, weapon.blastRadius, 'tank_cannon', 1.1);
    this.registerShot('tankCannon');
  }

  private fireJeepBullet(rec: GroundMilitary): void {
    const p = rec.entry.physics;
    const weapon = MILITARY_WEAPONS.jeepMg;
    rec.gun?.kick();
    const sinY = Math.sin(rec.turretYawWorld);
    const cosY = Math.cos(rec.turretYawWorld);
    const muzzle = { x: p.x + sinY * 1.3, y: 2.55, z: p.z + cosY * 1.3 };
    const dir = { x: sinY, y: 0, z: cosY };
    this.o.vfx.spawnMuzzleFlash(muzzle, dir, { size: 0.5 });
    const target = rec.lockTargetId ? this.o.player.targets.get(rec.lockTargetId) : null;
    const range = weapon.range;
    let endX = p.x + sinY * range;
    let endZ = p.z + cosY * range;
    let hitY = 1.1;
    if (target && target.alive) {
      endX = target.center.x;
      endZ = target.center.z;
      hitY = target.center.y;
      this.o.player.targets.applyDamage(target.id, weapon.damage, 'jeep_mg', { x: endX, y: hitY, z: endZ }, dir);
    } else {
      // Auch ohne Ziel: Verkehr/Fußgänger in der Schusslinie treffen.
      const trafficHit = this.o.traffic.damageVehicleAt(endX, endZ, 4.5, weapon.damage);
      if (trafficHit) {
        endX = p.x + sinY * Math.min(range, Math.hypot(endX - p.x, endZ - p.z));
      }
    }
    this.o.vfx.spawnTracer(muzzle, { x: endX, y: hitY, z: endZ });
    this.o.vfx.spawnSpark({ x: endX, y: hitY, z: endZ }, { count: 4, speed: 5 });
    this.o.audio.playGunshot('rifle');
    // Hitze einmal pro Gurt (nicht pro Kugel).
    if (rec.weapon && rec.weapon.ammo === rec.weapon.spec.ammoMax - 1) {
      this.registerShot('jeepMg');
    }
    if (rec.entry === this.o.vehicles.active) {
      this.saveCounter += 1;
      if (this.saveCounter % 12 === 0) this.o.save.updateMilitary({ shotsFired: this.o.save.state.military.shotsFired + 6 });
    }
  }

  // ------------------------------------------------------------ Hubschrauber-Frame

  private updateHeliIdle(dt: number): void {
    const p = this.heliPhysics;
    if (p.destroyed) return;
    // Rotor ausdrehen lassen, wenn niemand fliegt.
    if (p.rotor > 0) p.rotor = Math.max(0, p.rotor - dt * 0.8);
    if (!this.heliRig.root.visible) return;
    this.heliRig.root.position.set(p.x, p.y, p.z);
    this.heliRig.root.rotation.y = p.heading;
    this.heliRig.update(p.rotorSpin, p.rotor, 0, 0, false);
    if (p.grounded && p.y < this.o.groundHeight(p.x, p.z) + 0.9) {
      p.y += (this.o.groundHeight(p.x, p.z) + 0.42 - p.y) * Math.min(1, dt * 6);
    }
    if (!this.heliActive) this.heliAudio.update(HELI_SOUND_SILENT);
  }

  private updateHeliFrame(dt: number, paused: boolean): void {
    const p = this.heliPhysics;
    if (this.heliJustEntered) {
      this.heliJustEntered = false;
    } else if (this.o.input.wasPressed('enterVehicle') && !paused) {
      this.exitHeli();
      return;
    }
    this.heliRig.root.position.set(p.x, p.y, p.z);
    this.heliRig.root.rotation.y = p.heading;
    this.heliRig.update(p.rotorSpin, p.rotor, p.pitch, p.roll, p.destroyed);

    // Zielerfassung.
    this.heliLockId = this.findHeliLock();

    if (!paused) {
      if (this.o.input.wasPressed('fire') || this.o.input.isDown('fire')) {
        if (this.heliRocketAmmo.trigger()) this.fireHeliRocket();
      }
      if (this.o.input.wasPressed('aim') || this.o.input.isDown('aim')) {
        if (this.heliMgAmmo.trigger()) this.militaryAudio.playMg();
      }
      if (this.o.input.wasPressed('vehicleAction') && this.heliFlares > 0 && this.heliFlareCooldown <= 0) {
        this.deployFlares();
      }
    }
    // Bord-MG-Gurt.
    if (this.heliMgAmmo.stepBurst(dt)) this.fireHeliMgBullet();
    this.stepRockets(dt);

    // Nachschub am Helipad (wenn gelandet und in der Nähe).
    if (p.grounded && Math.hypot(p.x - this.heliPadX, p.z - this.heliPadZ) < 9) {
      this.heliResupplyTimer -= dt;
      if (this.heliResupplyTimer <= 0) {
        this.heliResupplyTimer = 1.1;
        this.heliRocketAmmo.resupply();
        this.heliMgAmmo.resupply();
        this.heliFlares = FLARE_CHARGES_MAX;
      }
    }

    this.updateHeliCamera(dt);
    this.heliAudio.update(paused || !this.heliActive
      ? HELI_SOUND_SILENT
      : {
          kind: 'heli',
          power: clamp(p.collective, 0, 1),
          speed: clamp(Math.hypot(p.vx, p.vz) / MILITARY_HELI_SPEC.maxSpeed, 0, 1),
          rotor: p.rotor,
          wind: clamp(Math.hypot(p.vx, p.vz) / 30, 0, 1),
          muted: false,
        });

    if (p.destroyed && !this.heliExplodedHandled) this.onHeliDestroyed();
  }

  private updateHeliCamera(dt: number): void {
    const p = this.heliPhysics;
    const cam = this.o.camera.getCamera();
    const look = this.o.input.consumeMouseDelta();
    this.camYawOffset = clamp(this.camYawOffset - look.x * 0.0024, -2.6, 2.6);
    this.camPitch = clamp(this.camPitch + look.y * 0.002, -0.05, 1.0);
    const speedFwd = Math.hypot(p.vx, p.vz);
    if (Math.abs(look.x) < 0.01 && speedFwd > 4) {
      this.camYawOffset += (0 - this.camYawOffset) * Math.min(1, dt * 0.9);
    }
    const dist = 14;
    const yaw = p.heading + Math.PI + this.camYawOffset;
    const pitch = this.camPitch;
    const pivotY = p.y + 1.8;
    const sinH = Math.sin(p.heading);
    const cosH = Math.cos(p.heading);
    const lookAhead = clamp(speedFwd * 0.22, 0, 9);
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
    const camGround = this.o.groundHeight(this.camPos.x, this.camPos.z);
    cam.position.set(this.camPos.x, Math.max(this.camPos.y, camGround + 0.7), this.camPos.z);
    cam.up.set(0, 1, 0);
    this.camTarget.set(p.x + sinH * lookAhead, pivotY, p.z + cosH * lookAhead);
    cam.lookAt(this.camTarget);
    cam.rotateZ(-p.roll * 0.25);
    const targetFov = 64 + clamp(speedFwd / Math.max(1, MILITARY_HELI_SPEC.maxSpeed), 0, 1) * 8;
    cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-dt * 4));
    cam.updateProjectionMatrix();
  }

  private findHeliLock(): string | null {
    const p = this.heliPhysics;
    const weapon = MILITARY_WEAPONS.heliRockets;
    const forwardX = Math.sin(p.heading);
    const forwardZ = Math.cos(p.heading);
    const targets = this.o.player.targets.getTargets();
    let bestId: string | null = null;
    let bestScore = Infinity;
    for (const t of targets) {
      if (!t.alive || t.kind === 'prop') continue;
      const dx = t.center.x - p.x;
      const dz = t.center.z - p.z;
      const dy = t.center.y - p.y;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > weapon.lockRange || dist < 3) continue;
      const flat = Math.hypot(dx, dz);
      if (flat < 0.01) continue;
      const dot = (dx * forwardX + dz * forwardZ) / flat;
      const angle = Math.acos(clamp(dot, -1, 1));
      if (angle > weapon.lockAngle) continue;
      const score = dist * (t.id.startsWith('police_') ? 0.6 : 1);
      if (score < bestScore) {
        bestScore = score;
        bestId = t.id;
      }
    }
    return bestId;
  }

  private fireHeliRocket(): void {
    const p = this.heliPhysics;
    const weapon = MILITARY_WEAPONS.heliRockets;
    const modIndex = (weapon.ammoMax - this.heliRocketAmmo.ammo) % this.heliRig.rocketMuzzles.length;
    const local = this.heliRig.rocketMuzzles[modIndex]!;
    const muzzle = this.heliRig.localToWorld(local, this.tmpA).clone();
    const target = this.heliLockId ? this.o.player.targets.get(this.heliLockId) : null;
    let dx: number;
    let dy: number;
    let dz: number;
    if (target && target.alive) {
      dx = target.center.x - muzzle.x;
      dy = target.center.y - muzzle.y;
      dz = target.center.z - muzzle.z;
    } else {
      const sinH = Math.sin(p.heading);
      const cosH = Math.cos(p.heading);
      dx = sinH;
      dy = -0.02;
      dz = cosH;
    }
    const len = Math.hypot(dx, dy, dz) || 1;
    const speed = weapon.projectileSpeed * 0.45;
    const mesh = new THREE.Mesh(this.rocketGeo, this.rocketMat);
    mesh.position.copy(muzzle);
    this.o.scene.add(mesh);
    this.rockets.push({
      mesh,
      x: muzzle.x,
      y: muzzle.y,
      z: muzzle.z,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      vz: (dz / len) * speed,
      targetId: target && target.alive ? target.id : null,
      life: 6,
      trailTimer: 0,
    });
    this.militaryAudio.playRocket();
    this.o.vfx.spawnMuzzleFlash(muzzle, { x: dx / len, y: dy / len, z: dz / len }, { size: 1.0 });
    this.registerShot('heliRockets');
  }

  private fireHeliMgBullet(): void {
    const p = this.heliPhysics;
    const weapon = MILITARY_WEAPONS.heliMg;
    const muzzle = this.heliRig.localToWorld(this.heliRig.gunMuzzle, this.tmpA).clone();
    const target = this.heliLockId ? this.o.player.targets.get(this.heliLockId) : null;
    const sinH = Math.sin(p.heading);
    const cosH = Math.cos(p.heading);
    const dir = { x: sinH, y: -0.02, z: cosH };
    let endX = p.x + sinH * weapon.range;
    let endY = p.y + 1;
    let endZ = p.z + cosH * weapon.range;
    if (target && target.alive) {
      endX = target.center.x;
      endY = target.center.y;
      endZ = target.center.z;
      this.o.player.targets.applyDamage(target.id, weapon.damage, 'heli_mg', { x: endX, y: endY, z: endZ }, dir);
    }
    this.o.vfx.spawnMuzzleFlash(muzzle, dir, { size: 0.55 });
    this.o.vfx.spawnTracer(muzzle, { x: endX, y: endY, z: endZ });
    this.o.vfx.spawnSpark({ x: endX, y: endY, z: endZ }, { count: 3, speed: 6 });
    this.militaryAudio.playMg();
    if (this.heliMgAmmo.ammo === weapon.ammoMax - 1) this.registerShot('heliMg');
  }

  private deployFlares(): void {
    this.heliFlares -= 1;
    this.heliFlareCooldown = FLARE_COOLDOWN_SEC;
    const p = this.heliPhysics;
    this.militaryAudio.playFlare();
    for (let i = 0; i < 6; i += 1) {
      const mesh = new THREE.Mesh(this.flareGeo, this.flareMat);
      const a = (i / 6) * Math.PI * 2;
      mesh.position.set(p.x + Math.cos(a) * 1.2, p.y - 0.4, p.z + Math.sin(a) * 1.2);
      this.o.scene.add(mesh);
      const vx = Math.cos(a) * (4 + Math.random() * 2);
      const vz = Math.sin(a) * (4 + Math.random() * 2);
      this.rockets.push({
        mesh,
        x: mesh.position.x,
        y: mesh.position.y,
        z: mesh.position.z,
        vx,
        vy: -3 - Math.random() * 2,
        vz,
        targetId: null,
        life: 1.1,
        trailTimer: 0,
      });
      this.o.vfx.spawnSpark({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }, { count: 6, speed: 8, color: [4, 3, 1.4] });
    }
    // Täuschkörper senken kurz die Fahndungswärme (Polizei-Heli verliert die Spur).
    const wanted = this.o.police.wantedSystem;
    const heat = Math.max(0, wanted.heat - FLARE_HEAT_RELIEF);
    wanted.adapter.load({ heat, cooldownAt: wanted.time + 4 });
    this.notify(`Täuschkörper abgefeuert (${this.heliFlares} übrig).`, 'info');
  }

  private stepRockets(dt: number): void {
    for (let i = this.rockets.length - 1; i >= 0; i -= 1) {
      const rocket = this.rockets[i]!;
      const isFlare = rocket.targetId === null && rocket.life < 1.2 && Math.hypot(rocket.vx, rocket.vz) < 8 && rocket.vy < -1;
      rocket.life -= dt;
      let exploded = false;
      if (!isFlare && rocket.targetId) {
        const target = this.o.player.targets.get(rocket.targetId);
        if (target && target.alive) {
          const dx = target.center.x - rocket.x;
          const dy = target.center.y - rocket.y;
          const dz = target.center.z - rocket.z;
          const dist = Math.hypot(dx, dy, dz) || 1;
          const speed = Math.hypot(rocket.vx, rocket.vy, rocket.vz);
          const desiredVx = (dx / dist) * speed;
          const desiredVy = (dy / dist) * speed;
          const desiredVz = (dz / dist) * speed;
          const k = Math.min(1, MILITARY_WEAPONS.heliRockets.homingRate * dt);
          rocket.vx += (desiredVx - rocket.vx) * k;
          rocket.vy += (desiredVy - rocket.vy) * k;
          rocket.vz += (desiredVz - rocket.vz) * k;
          if (dist < 3.2) exploded = true;
        } else {
          rocket.targetId = null;
        }
      }
      if (exploded) {
        this.detonate(rocket.x, rocket.z, MILITARY_WEAPONS.heliRockets.damage, MILITARY_WEAPONS.heliRockets.blastRadius, 'heli_rocket', 1.05);
        this.removeRocket(i);
        continue;
      }
      const newX = rocket.x + rocket.vx * dt;
      const newY = rocket.y + rocket.vy * dt;
      const newZ = rocket.z + rocket.vz * dt;
      const ground = this.o.groundHeight(newX, newZ);
      if (rocket.life <= 0 || (newY <= ground + 0.3 && rocket.vy <= 0)) {
        if (!isFlare) {
          this.detonate(newX, newZ, MILITARY_WEAPONS.heliRockets.damage, MILITARY_WEAPONS.heliRockets.blastRadius, 'heli_rocket', 1.05);
        }
        this.removeRocket(i);
        continue;
      }
      rocket.trailTimer -= dt;
      if (rocket.trailTimer <= 0) {
        rocket.trailTimer = isFlare ? 0.05 : 0.06;
        this.o.vfx.spawnSmoke(
          { x: newX, y: newY, z: newZ },
          { count: isFlare ? 2 : 3, size: isFlare ? 0.5 : 0.9, life: 0.7, rise: 0.6, speed: 1.4, brightness: 0.2, color: isFlare ? [1.4, 1.1, 0.6] : [0.7, 0.7, 0.72] },
        );
      }
      rocket.x = newX;
      rocket.y = newY;
      rocket.z = newZ;
      rocket.mesh.position.set(newX, newY, newZ);
      if (!isFlare) {
        const speed = Math.hypot(rocket.vx, rocket.vz);
        rocket.mesh.rotation.y = Math.atan2(rocket.vx, rocket.vz);
        rocket.mesh.rotation.x = -Math.atan2(rocket.vy, Math.max(0.01, speed));
      } else {
        rocket.mesh.scale.setScalar(Math.max(0.2, rocket.life / 1.1));
      }
    }
  }

  private removeRocket(index: number): void {
    const rocket = this.rockets[index];
    if (!rocket) return;
    this.o.scene.remove(rocket.mesh);
    this.rockets.splice(index, 1);
  }

  private onHeliDestroyed(): void {
    const p = this.heliPhysics;
    this.heliExplodedHandled = true;
    this.detonate(p.x, p.z, 100, 12, 'heli_explosion', 1.4);
    this.o.bus.emit('onNotification', { text: 'Falke AH abgeschossen!', tone: 'danger', durationMs: 2800 });
    this.o.save.updateMilitary({ explosions: this.o.save.state.military.explosions + 1 });
    if (this.heliActive) {
      this.exitHeli();
    }
    this.heliRig.root.visible = false;
    this.heliRespawnTimer = 22;
  }

  // ------------------------------------------------------------ Explosion & Fahndung

  /** Explosion mit Flächenschaden an Fahrzeugen, Polizei, NPCs, Objekten; skaliert mit der Grafikstufe. */
  private detonate(x: number, z: number, maxDamage: number, radius: number, sourceId: string, power: number): void {
    const ground = this.o.groundHeight(x, z);
    const quality = clamp(this.o.qualityScale(), 0.4, 1.4);
    const pos = { x, y: ground + 0.5, z };
    this.o.vfx.spawnExplosion(pos, { power: power * quality, radius: radius * (0.9 + 0.1 * quality) });
    this.o.vfx.spawnSmoke(
      { x, y: ground + 1.2, z },
      { count: Math.round(8 * quality), size: 2.6, life: 3.2, rise: 2.4, speed: 2.6, brightness: 0.14, color: [0.2, 0.2, 0.22] },
    );
    this.o.audio.playExplosion(clamp(1.1 * power, 0.5, 1.6));
    this.o.camera.addImpactShake(clamp(1.2 * power * (0.7 + 0.3 * quality), 0.3, 1.6));
    this.o.traffic.blast(x, z, radius, maxDamage * 0.9);
    this.o.traffic.panicWave(x, z, radius * 2.4);

    // Ziele (Polizei, Verkehr, Fußgänger, Missionsgegner) im Radius.
    const targets = [...this.o.player.targets.getTargets()];
    const active = this.o.vehicles.active;
    const dirX = 0;
    const dirZ = 0;
    for (const t of targets) {
      if (!t.alive) continue;
      if (t.id.startsWith('falkeAH')) continue;
      if (active && t.id === active.id) continue;
      const dx = t.center.x - x;
      const dz = t.center.z - z;
      const dist = Math.hypot(dx, dz) - t.radius * 0.5;
      const dmg = blastDamageAt(dist, radius + t.radius * 0.5, maxDamage);
      if (dmg <= 0) continue;
      this.o.player.targets.applyDamage(
        t.id,
        Math.round(dmg),
        sourceId,
        { x: t.center.x, y: t.center.y, z: t.center.z },
        { x: dirX, y: 0, z: dirZ },
      );
    }

    // Andere Spielerfahrzeuge im Radius (nicht das eigene aktive).
    for (const entry of this.o.vehicles.vehicles) {
      const p = entry.physics;
      if (p.destroyed || entry === active) continue;
      const dist = Math.hypot(p.x - x, p.z - z) - p.spec.halfLength * 0.4;
      const dmg = blastDamageAt(dist, radius + p.spec.halfLength * 0.5, maxDamage * 0.85);
      if (dmg <= 0) continue;
      p.applyDamage(dmg);
      this.o.bus.emit('onVehicleDamage', {
        vehicleId: entry.id,
        health: p.health,
        maxHealth: p.spec.maxHealth,
        amount: dmg,
      });
    }

    // Spieler zu Fuß im Radius.
    if (!active && !this.heliActive && !this.o.player.controller.dead) {
      const pp = this.o.player.controller.position;
      const dmg = blastDamageAt(Math.hypot(pp.x - x, pp.z - z), radius * 0.85, maxDamage * 0.25);
      if (dmg > 0) this.o.player.applyPlayerDamage(dmg, 'explosion', pos);
    }

    this.o.save.updateMilitary({ explosions: this.o.save.state.military.explosions + 1 });
  }

  private registerShot(weaponId: MilitaryWeaponId): void {
    const weapon = MILITARY_WEAPONS[weaponId];
    const wanted = this.o.police.wantedSystem;
    const nextHeat = Math.min(100, wanted.heat + weapon.heat);
    wanted.adapter.load({ heat: nextHeat, cooldownAt: wanted.time + 6 });
    void weapon.crimeReason;
    this.o.save.updateMilitary({ shotsFired: this.o.save.state.military.shotsFired + 1 });
  }

  private addHeat(crime: 'policeCarHit' | 'shooting'): void {
    try {
      this.o.police.reportCrime(crime);
    } catch {
      // Ignorieren, falls Polizei gerade nicht bereit ist.
    }
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger' = 'info'): void {
    this.o.bus.emit('onNotification', { text, tone, durationMs: 2600 });
  }

  // ------------------------------------------------------------ HUD & Panel

  private updateHud(): void {
    const active = this.o.vehicles.active;
    const activeRec = active ? this.ground.find((g) => g.entry === active && !g.entry.physics.destroyed) : undefined;
    if (this.heliActive) {
      this.hudEl.hidden = false;
      const p = this.heliPhysics;
      const lockTarget = this.heliLockId ? ' · ZIEL ERFASST' : '';
      const rocketReload = this.heliRocketAmmo.reloading;
      const mgReload = this.heliMgAmmo.reloading;
      const key = `heli|${this.heliRocketAmmo.ammo}|${this.heliMgAmmo.ammo}|${this.heliFlares}|${Math.round(this.heliRocketAmmo.reloadProgress * 20)}|${Math.round(this.heliMgAmmo.reloadProgress * 20)}|${lockTarget}|${p.destroyed}`;
      if (key !== this.hudKey) {
        this.hudKey = key;
        this.hudTitle.textContent = `Falke AH · ${Math.round(Math.hypot(p.vx, p.vz) * 3.6)} km/h · Höhe ${Math.max(0, Math.round(p.y - this.o.groundHeight(p.x, p.z)))} m${lockTarget}`;
        this.hudWeapons.innerHTML =
          `<span class="wg-mil__w"><b>FEUER</b> Raketen ${this.heliRocketAmmo.ammo}/${this.heliRocketAmmo.spec.ammoMax}${rocketReload ? ' (lädt)' : ''}</span>` +
          `<span class="wg-mil__w"><b>ZIELEN</b> Bord-MG ${this.heliMgAmmo.ammo}/${this.heliMgAmmo.spec.ammoMax}${mgReload ? ' (lädt)' : ''}</span>` +
          `<span class="wg-mil__w"><b>X</b> Täuschkörper ${this.heliFlares}/${FLARE_CHARGES_MAX}</span>`;
      }
      const reloading = rocketReload || mgReload;
      this.hudReloadFill.parentElement!.parentElement!.hidden = !reloading;
      if (reloading) {
        const prog = rocketReload ? this.heliRocketAmmo.reloadProgress : this.heliMgAmmo.reloadProgress;
        this.hudReloadFill.style.width = `${Math.round(clamp(prog, 0, 1) * 100)}%`;
        this.hudReloadLabel.textContent = rocketReload ? 'Raketen werden nachgeladen' : 'Bord-MG wird nachgeladen';
      }
      this.hudHint.textContent = this.o.isTouch()
        ? 'FEUER = Rakete · ZIELEN = MG · EIN/AUS = aussteigen · X = Täuschkörper'
        : 'Linksklick = Rakete · Rechtsklick = Bord-MG · X = Täuschkörper · F = aussteigen';
      return;
    }
    if (active && activeRec && activeRec.weapon) {
      this.hudEl.hidden = false;
      const w = activeRec.weapon;
      const reloadKey = Math.round(w.reloadProgress * 20);
      const key = `${activeRec.kind}|${w.ammo}|${reloadKey}|${activeRec.lockTargetId ? 1 : 0}|${activeRec.entry.physics.health}`;
      if (key !== this.hudKey) {
        this.hudKey = key;
        this.hudTitle.textContent = `${activeRec.entry.physics.spec.name} · ${activeRec.weapon.spec.label}${activeRec.lockTargetId ? ' · ZIEL ERFASST' : ''}`;
        this.hudWeapons.innerHTML =
          `<span class="wg-mil__w"><b>FEUER</b> Munition ${w.ammo}/${w.spec.ammoMax}${w.reloading ? ' (lädt nach)' : ''}</span>` +
          `<span class="wg-mil__w">Panzerung ${Math.round(activeRec.entry.physics.health)}/${activeRec.entry.physics.spec.maxHealth}</span>`;
      }
      this.hudReloadFill.parentElement!.parentElement!.hidden = !w.reloading;
      if (w.reloading) {
        this.hudReloadFill.style.width = `${Math.round(clamp(w.reloadProgress, 0, 1) * 100)}%`;
        this.hudReloadLabel.textContent = 'Nachladen';
      }
      this.hudHint.textContent = this.o.isTouch()
        ? 'FEUER = schiessen · am Bunker Munition auffüllen'
        : 'Linksklick = schiessen · am Bunker wird Munition aufgefüllt';
      return;
    }
    this.hudEl.hidden = true;
    this.hudKey = '';
  }

  private renderPanel(): void {
    if (!this.shopOpen) return;
    const cash = this.o.player.controller.cash;
    const key = `${Math.round(cash)}|${this.o.save.state.garage.owned.join(',')}|${this.o.save.state.military.heliOwned}|${this.pendingConfirm ? `${this.pendingConfirm.offerId}:${this.pendingConfirm.mode}` : ''}|${this.panelMsg.textContent ?? ''}`;
    if (key === this.panelRenderedKey) return;
    this.panelRenderedKey = key;
    this.panelCash.textContent = `Guthaben: ${formatCash(cash)}`;
    this.panelList.replaceChildren();
    for (const offer of MILITARY_OFFERS) {
      const owned = this.isOfferOwned(offer);
      const rented = this.isRented(offer);
      const row = document.createElement('div');
      row.className = 'wg-mil-offer';
      const info = document.createElement('div');
      info.className = 'wg-mil-offer__info';
      info.innerHTML =
        `<b>${offer.name}</b> <span>${offer.classLabel}</span>` +
        `<small>${offer.description}</small>` +
        `<small class="wg-mil-offer__price">Kauf ${formatCash(offer.price)} · Miete 10 Min. ${formatCash(offer.rentPrice)}${owned ? ' · im Besitz' : rented ? ' · gemietet' : ''}</small>`;
      row.appendChild(info);
      const buttons = document.createElement('div');
      buttons.className = 'wg-mil-offer__buttons';
      const confirmingBuy = this.pendingConfirm && this.pendingConfirm.offerId === offer.id && this.pendingConfirm.mode === 'buy';
      const confirmingRent = this.pendingConfirm && this.pendingConfirm.offerId === offer.id && this.pendingConfirm.mode === 'rent';
      if (confirmingBuy || confirmingRent) {
        const label = confirmingBuy ? 'Ja, wirklich kaufen' : 'Ja, wirklich mieten';
        const yes = document.createElement('button');
        yes.type = 'button';
        yes.className = 'wg-mil-btn wg-mil-btn--confirm';
        yes.dataset.milAction = `${confirmingBuy ? 'buy' : 'rent'}:${offer.id}:confirm`;
        yes.textContent = `${label} (${formatCash(confirmingBuy ? offer.price : offer.rentPrice)})`;
        yes.disabled = cash < (confirmingBuy ? offer.price : offer.rentPrice);
        yes.addEventListener('click', (event) => {
          event.preventDefault();
          const mode = confirmingBuy ? 'buy' : 'rent';
          this.pendingConfirm = null;
          this.panelMsg.textContent = this.purchase(offer.id, mode);
          this.panelRenderedKey = '';
          this.renderPanel();
        });
        const no = document.createElement('button');
        no.type = 'button';
        no.className = 'wg-mil-btn';
        no.dataset.milAction = `cancel:${offer.id}`;
        no.textContent = 'Abbrechen';
        no.addEventListener('click', (event) => {
          event.preventDefault();
          this.pendingConfirm = null;
          this.panelRenderedKey = '';
          this.renderPanel();
        });
        buttons.append(yes, no);
      } else {
        const buy = document.createElement('button');
        buy.type = 'button';
        buy.className = 'wg-mil-btn wg-mil-btn--buy';
        buy.dataset.milAction = `buy:${offer.id}`;
        buy.textContent = owned ? 'Gekauft' : `Kaufen ${formatCash(offer.price)}`;
        buy.disabled = owned || cash < offer.price;
        buy.addEventListener('click', (event) => {
          event.preventDefault();
          this.pendingConfirm = { offerId: offer.id, mode: 'buy' };
          this.panelMsg.textContent = `${offer.name} kaufen? Hinweis: Waffen erzeugen Fahndung bis 5 Sterne.`;
          this.panelRenderedKey = '';
          this.renderPanel();
        });
        const rent = document.createElement('button');
        rent.type = 'button';
        rent.className = 'wg-mil-btn';
        rent.dataset.milAction = `rent:${offer.id}`;
        rent.textContent = rented ? 'Gemietet' : `Mieten ${formatCash(offer.rentPrice)}`;
        rent.disabled = rented || cash < offer.rentPrice;
        rent.addEventListener('click', (event) => {
          event.preventDefault();
          this.pendingConfirm = { offerId: offer.id, mode: 'rent' };
          this.panelMsg.textContent = `${offer.name} für 10 Minuten mieten? Hinweis: Waffen erzeugen Fahndung bis 5 Sterne.`;
          this.panelRenderedKey = '';
          this.renderPanel();
        });
        buttons.append(buy, rent);
      }
      row.appendChild(buttons);
      this.panelList.appendChild(row);
    }
  }

  // ------------------------------------------------------------ Debug / Test

  getDebugState(): {
    outpost: { x: number; z: number; heliPadX: number; heliPadZ: number };
    shopOpen: boolean;
    heliActive: boolean;
    heliUnlocked: boolean;
    heliOwned: boolean;
    heliRentSec: number;
    heli: {
      x: number;
      y: number;
      z: number;
      heading: number;
      speed: number;
      altitude: number;
      health: number;
      destroyed: boolean;
      rotor: number;
      collective: number;
      grounded: boolean;
      rockets: number;
      rocketMax: number;
      rocketsReloading: boolean;
      mg: number;
      mgMax: number;
      flares: number;
      lockId: string | null;
    };
    ground: Array<{
      id: string;
      specId: string;
      kind: string;
      x: number;
      z: number;
      heading: number;
      speed: number;
      health: number;
      ammo: number;
      ammoMax: number;
      reloading: boolean;
      turretYawWorld: number;
      lockTargetId: string | null;
      destroyed: boolean;
      active: boolean;
    }>;
    rocketsInFlight: number;
    wantedLevel: number;
    wantedHeat: number;
    saved: { heliOwned: boolean; shotsFired: number; explosions: number; purchases: number; rentals: number };
  } {
    const hp = this.heliPhysics;
    return {
      outpost: { x: this.outpostX, z: this.outpostZ, heliPadX: this.heliPadX, heliPadZ: this.heliPadZ },
      shopOpen: this.shopOpen,
      heliActive: this.heliActive,
      heliUnlocked: this.heliUnlocked,
      heliOwned: this.o.save.state.military.heliOwned,
      heliRentSec: Math.max(0, Math.round(this.heliRentUntil - this.timeSec)),
      heli: {
        x: hp.x,
        y: hp.y,
        z: hp.z,
        heading: hp.heading,
        speed: Math.hypot(hp.vx, hp.vz),
        altitude: hp.y - this.o.groundHeight(hp.x, hp.z),
        health: hp.health,
        destroyed: hp.destroyed,
        rotor: hp.rotor,
        collective: hp.collective,
        grounded: hp.grounded,
        rockets: this.heliRocketAmmo.ammo,
        rocketMax: this.heliRocketAmmo.spec.ammoMax,
        rocketsReloading: this.heliRocketAmmo.reloading,
        mg: this.heliMgAmmo.ammo,
        mgMax: this.heliMgAmmo.spec.ammoMax,
        flares: this.heliFlares,
        lockId: this.heliLockId,
      },
      ground: this.ground.map((g) => ({
        id: g.entry.id,
        specId: g.entry.physics.spec.id,
        kind: g.kind,
        x: g.entry.physics.x,
        z: g.entry.physics.z,
        heading: g.entry.physics.heading,
        speed: g.entry.physics.speed,
        health: g.entry.physics.health,
        ammo: g.weapon?.ammo ?? 0,
        ammoMax: g.weapon?.spec.ammoMax ?? 0,
        reloading: g.weapon?.reloading ?? false,
        turretYawWorld: g.turretYawWorld,
        lockTargetId: g.lockTargetId,
        destroyed: g.entry.physics.destroyed,
        active: this.o.vehicles.active === g.entry,
      })),
      rocketsInFlight: this.rockets.length,
      wantedLevel: this.o.police.wantedSystem.level,
      wantedHeat: Math.round(this.o.police.wantedSystem.heat * 10) / 10,
      saved: { ...this.o.save.state.military },
    };
  }

  /** Debug/Test: kauft oder mietet über die echte Kauf-Logik. */
  debugPurchase(offerId: string, mode: 'buy' | 'rent' = 'buy'): string {
    const offer = getMilitaryOffer(offerId);
    if (!offer) return 'Unbekanntes Angebot.';
    return this.purchase(offer.id, mode);
  }

  /** Debug/Test: erzeugt ein Fahrzeug direkt am Stützpunkt (ohne Geld). */
  debugSpawn(offerId: string): boolean {
    const offer = getMilitaryOffer(offerId);
    if (!offer) return false;
    if (offer.kind === 'air') {
      this.heliUnlocked = true;
      this.respawnHeli();
      return true;
    }
    const entry = this.ensureGroundVehicle(offer.id, true);
    if (!entry) return false;
    this.attachGroundEntry(entry);
    return true;
  }

  /** Debug/Test: setzt den Falke AH an eine Position (aktiv oder geparkt). */
  debugTeleportHeli(x: number, y: number | null, z: number, heading = 0): boolean {
    const yPos = y ?? this.o.groundHeight(x, z) + 0.42;
    this.heliPhysics.reset(x, yPos, z, heading);
    this.heliRig.root.position.set(x, yPos, z);
    this.heliRig.root.rotation.set(0, heading, 0);
    this.heliRig.root.visible = true;
    this.heliRespawnTimer = 0;
    return true;
  }

  /** Debug/Test: lässt den aktiven Panzer/JEEP sofort feuern (ohne Eingabe). */
  debugFire(): boolean {
    if (this.heliActive) {
      if (!this.heliRocketAmmo.trigger()) return false;
      this.fireHeliRocket();
      return true;
    }
    const active = this.o.vehicles.active;
    const rec = active ? this.ground.find((g) => g.entry === active) : undefined;
    if (!rec || !rec.weapon || !rec.weapon.trigger()) return false;
    if (rec.kind === 'tank') this.fireTankCannon(rec);
    else {
      this.militaryAudio.playMg();
      this.fireJeepBullet(rec);
    }
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.forceExitHeli();
    this.audioDisposer();
    this.militaryAudio.dispose();
    this.heliAudio.dispose();
    for (const rec of this.ground) {
      const holder = (rec.turret as unknown as { holder?: THREE.Group } | null)?.holder;
      holder?.removeFromParent();
      rec.gun?.group.removeFromParent();
      rec.turret?.dispose();
      rec.gun?.dispose();
    }
    this.ground.length = 0;
    for (let i = this.rockets.length - 1; i >= 0; i -= 1) this.removeRocket(i);
    this.rocketGeo.dispose();
    this.rocketMat.dispose();
    this.flareGeo.dispose();
    this.flareMat.dispose();
    this.heliRig.dispose();
    this.o.scene.remove(this.heliRig.root);
    this.outpost.dispose();
    this.o.scene.remove(this.outpost.root);
    this.o.scene.remove(this.outpost.heliPad);
    this.hintEl.remove();
    this.hudEl.remove();
    this.panelEl.remove();
  }
}

/** Normalisiert einen Winkel (Export für Tests/Debug). */
export { normalizeAngle };
