import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { SaveManager } from '../save/SaveManager';
import type { AirWaterSystem } from './AirWaterSystem';
import { BOAT_SPECS } from './airwaterData';
import { NpcBoatRig, createRaceRingVisual, type RaceRingVisual } from './AirWaterRigs';
import {
  BOAT_FISHING_MAX_SPEED,
  BOAT_RENTAL_PRICES,
  DIVE_SITE,
  RENTAL_BOAT_IDS,
  RENTAL_STATIONS,
  SMUGGLE,
  SPEEDBOAT_RACE,
  WATER_POLICE,
  rentalStationById,
  type BoatFishId,
  type RentalStationDef,
} from './waterSportData';
import {
  BoatFishingRound,
  DiveSession,
  SmugglingRun,
  SpeedboatRace,
  buyBoat,
  recordBoatCatch,
  recordDiveItems,
  recordSmuggle,
  recordSpeedboatRace,
  rentBoat,
  shouldWaterPoliceChase,
  stepWaterPoliceBoat,
  type WaterPolicePose,
} from './waterSportLogic';
import './waterSport.css';

export interface WaterSportSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  input: InputManager;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  airwater: AirWaterSystem;
  getDay: () => number;
  getHours: () => number;
  getWeather: () => string;
  getCash: () => number;
  addCash: (delta: number, label: string) => void;
  getWantedLevel: () => number;
  /** Spielerposition zu Fuß (für den Bootsverleih). */
  playerPos: () => { x: number; z: number };
  isPaused: () => boolean;
  isBlocked: () => boolean;
  isInside: () => boolean;
  isTouch: () => boolean;
  lowQuality: boolean;
}

type PrimaryAction = 'fish' | 'pickup' | 'deliver' | 'dive' | 'race';

interface MarkerMesh {
  mesh: THREE.Mesh;
  baseY: number;
  phase: number;
}

const _dummyDef = (id: string, color: number, length: number) => ({
  id,
  color,
  centerX: 0,
  centerZ: 0,
  radiusX: 1,
  radiusZ: 1,
  speed: 0,
  phase: 0,
  length,
});

/**
 * Wasser-Spielteil (ab v9.11): Bootsverleih, Angeln vom Boot, Schmuggel-Auftrag,
 * Schnellboot-Rennen gegen drei Gegner, Tauchen mit Sauerstoff und Wasserschutzpolizei.
 * Billig gebaut (wenige Code-Meshes, DOM-Panels, keine neuen Assets); auf Niedrig
 * entfallen teure Effekte (Wellen/Gischt werden in AirWaterSystem reduziert).
 */
export class WaterSportSystem {
  private readonly o: WaterSportSystemOptions;
  private readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly markers: MarkerMesh[] = [];

  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly actionEl: HTMLDivElement;
  private readonly statusEl: HTMLDivElement;
  private readonly diveEl: HTMLDivElement;

  private panelOpen = false;
  private nearStation: RentalStationDef | null = null;
  private lastHint = '';
  private disposed = false;
  private elapsed = 0;
  private statusTimer = 0;
  private statusText = '';
  private statusTone = 'info';

  private readonly fishing = new BoatFishingRound();
  private readonly smuggle = new SmugglingRun();
  private race: SpeedboatRace | null = null;
  private raceRings: RaceRingVisual[] = [];
  private raceOpponents: NpcBoatRig[] = [];
  private dive: DiveSession | null = null;
  private diveItems: string[] = [];
  private primary: PrimaryAction | null = null;
  private fishingHint = '';

  private policeRig: NpcBoatRig | null = null;
  private policePose: WaterPolicePose = { x: -320, z: 790, heading: 0, speed: 0 };
  private policeVisible = false;
  private policeLeave = 0;
  private lastPoliceChaseAt = -999;

  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(options: WaterSportSystemOptions) {
    this.o = options;
    this.buildWorldMeshes();
    options.scene.add(this.group);

    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-ws-hint';
    this.hintEl.dataset.wsHint = 'true';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      if (this.nearStation) this.openRental(this.nearStation.id);
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-ws-panel';
    this.panelEl.dataset.wsPanel = 'true';
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.hidden = true;
    this.panelEl.addEventListener('click', (event) => this.handlePanelClick(event));
    options.root.appendChild(this.panelEl);

    this.actionEl = document.createElement('div');
    this.actionEl.className = 'wg-ws-actions';
    this.actionEl.dataset.wsActions = 'true';
    this.actionEl.hidden = true;
    this.actionEl.addEventListener('click', (event) => this.handleActionClick(event));
    options.root.appendChild(this.actionEl);

    this.statusEl = document.createElement('div');
    this.statusEl.className = 'wg-ws-status';
    this.statusEl.hidden = true;
    options.root.appendChild(this.statusEl);

    this.diveEl = document.createElement('div');
    this.diveEl.className = 'wg-ws-dive';
    this.diveEl.dataset.wsDive = 'true';
    this.diveEl.hidden = true;
    this.diveEl.addEventListener('click', (event) => this.handleDiveClick(event));
    options.root.appendChild(this.diveEl);

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && this.panelOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.closeRental();
      }
    };
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  get isPanelOpen(): boolean {
    return this.panelOpen;
  }

  get isBusyDiving(): boolean {
    return this.dive !== null && this.dive.active;
  }

  // ------------------------------------------------------------ Öffentliche Steuerung

  syncFromSave(): void {
    if (this.disposed) return;
    this.closeRental();
    this.fishing.reset();
    this.smuggle.reset();
    this.cancelRace(true);
    this.dive = null;
    this.diveItems = [];
    this.hideStatus();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.cancelRace(true);
    this.clearPoliceBoat();
    this.group.removeFromParent();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
    this.actionEl.remove();
    this.statusEl.remove();
    this.diveEl.remove();
  }

  getDebugState(): {
    panelOpen: boolean;
    nearStation: string | null;
    primary: string | null;
    fishing: { phase: string; waitLeft: number; biteLeft: number };
    smuggle: { status: string; timeLeft: number };
    race: {
      status: string;
      nextIndex: number;
      elapsedSec: number;
      rank: number;
      opponents: Array<{ id: string; distance: number; finishedAt: number | null }>;
    } | null;
    dive: { active: boolean; oxygen: number; collected: string[]; remaining: number } | null;
    policeBoat: { visible: boolean; x: number; z: number; chasing: boolean };
    save: SaveManager['state']['waterSport'];
  } {
    return {
      panelOpen: this.panelOpen,
      nearStation: this.nearStation?.id ?? null,
      primary: this.primary,
      fishing: {
        phase: this.fishing.phase,
        waitLeft: Math.round(this.fishing.waitLeft * 100) / 100,
        biteLeft: Math.round(this.fishing.biteLeft * 100) / 100,
      },
      smuggle: { status: this.smuggle.status, timeLeft: Math.round(this.smuggle.timeLeft * 10) / 10 },
      race: this.race
        ? {
            status: this.race.status,
            nextIndex: this.race.nextIndex,
            elapsedSec: Math.round(this.race.elapsedSec * 10) / 10,
            rank: this.race.rank || this.race.liveRank(0, 0),
            opponents: this.race.opponents.map((o) => ({
              id: o.id,
              distance: Math.round(o.distance * 10) / 10,
              finishedAt: o.finishedAt,
            })),
          }
        : null,
      dive: this.dive
        ? {
            active: this.dive.active,
            oxygen: Math.round(this.dive.oxygen * 10) / 10,
            collected: [...this.dive.collected],
            remaining: this.dive.remainingItems().length,
          }
        : null,
      policeBoat: {
        visible: this.policeVisible,
        x: Math.round(this.policePose.x),
        z: Math.round(this.policePose.z),
        chasing: this.policeVisible && this.policeLeave <= 0,
      },
      save: this.o.save.state.waterSport,
    };
  }

  // ------------------------------------------------------------ Welt-Markierungen

  private addMarkerMesh(mesh: THREE.Mesh, baseY: number, phase: number): void {
    this.group.add(mesh);
    this.markers.push({ mesh, baseY, phase });
  }

  private buildWorldMeshes(): void {
    this.group.name = 'WaterSportProps';
    const buoyGeo = new THREE.SphereGeometry(0.55, 10, 8);
    this.geometries.push(buoyGeo);
    const mkMat = (color: number, emissive: number): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.4, roughness: 0.45 });
      this.materials.push(mat);
      return mat;
    };
    const diveMat = mkMat(0xb388ff, 0x4a2a88);
    const smuggleMat = mkMat(0xff8a3d, 0x6a2a00);
    const dropMat = mkMat(0x5cffa8, 0x156a3a);
    const raceMat = mkMat(0xffd23f, 0x6a5200);
    const addBuoy = (x: number, z: number, mat: THREE.Material, phase: number, y = -0.12): void => {
      const mesh = new THREE.Mesh(buoyGeo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(1, 0.85, 1);
      this.addMarkerMesh(mesh, y, phase);
    };
    addBuoy(DIVE_SITE.x, DIVE_SITE.z, diveMat, 0);
    addBuoy(SMUGGLE.pickup.x, SMUGGLE.pickup.z, smuggleMat, 1.4);
    addBuoy(SMUGGLE.drop.x, SMUGGLE.drop.z, dropMat, 2.6);
    addBuoy(SPEEDBOAT_RACE.startX, SPEEDBOAT_RACE.startZ, raceMat, 3.4, -0.1);

    // Wrack-Schau: dunkler Kasten der Schmugglerkiste am Tauchplatz (nur Darstellung).
    const crateGeo = new THREE.BoxGeometry(1.4, 0.9, 1.1);
    this.geometries.push(crateGeo);
    const crateMat = mkMat(0x7a5a32, 0x000000);
    const crate = new THREE.Mesh(crateGeo, crateMat);
    const kiste = DIVE_SITE.items.find((item) => item.id === 'kiste');
    crate.position.set((kiste?.x ?? DIVE_SITE.x), -0.22, kiste?.z ?? DIVE_SITE.z);
    crate.rotation.y = 0.4;
    this.group.add(crate);
  }

  // ------------------------------------------------------------ Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
    this.elapsed += step;
    const paused = this.o.isPaused();
    const blocked = this.o.isBlocked();
    const boat = this.o.airwater.getActiveBoatInfo();

    // Markierungen wippen (auf Niedrig weiter, sehr billig).
    for (const marker of this.markers) {
      marker.mesh.position.y = marker.baseY + Math.sin(this.elapsed * 1.3 + marker.phase) * 0.08;
    }
    if (this.statusTimer > 0) {
      this.statusTimer -= step;
      if (this.statusTimer <= 0 && !this.smuggle.status.startsWith('carry') && !this.race && !this.dive) {
        this.hideStatus();
      }
    }

    // Bootsverleih zu Fuß
    if (!boat && !this.o.isInside()) {
      this.updateRentalStation(step, paused, blocked);
    } else {
      this.nearStation = null;
      this.hintEl.hidden = true;
      if (this.panelOpen) this.closeRental();
    }

    // Aktivitäten im Boot
    if (boat && !paused && !boat.destroyed) {
      this.updateBoatActivities(step, boat, blocked);
    } else {
      this.primary = null;
      this.actionEl.hidden = true;
      if (this.fishing.phase !== 'idle') this.fishing.reset();
      if (this.smuggle.status === 'carrying' && !boat) {
        this.smuggle.reset();
      }
      if (this.race && !boat) this.cancelRace(false);
    }

    // Tauchen (läuft auch bei leichtem Input, blockiert das Boot)
    if (this.dive) this.updateDive(step);

    // Wasserschutzpolizei: nur bei Fahndung, im Boot und im Hafenbereich
    this.updateWaterPolice(step, boat, paused);

    this.renderHud(boat);
  }

  // ------------------------------------------------------------ Bootsverleih

  private updateRentalStation(_step: number, paused: boolean, blocked: boolean): void {
    const px = this.playerX();
    const pz = this.playerZ();
    let near: RentalStationDef | null = null;
    for (const station of RENTAL_STATIONS) {
      if (Math.hypot(px - station.x, pz - station.z) <= station.interactRadius) {
        near = station;
        break;
      }
    }
    this.nearStation = near;
    if (this.panelOpen) {
      const anchor = this.openStation;
      if (paused || !anchor || Math.hypot(px - anchor.x, pz - anchor.z) > 9.5) {
        this.closeRental();
      }
    }
    if (!paused && !blocked && near && !this.panelOpen) {
      const text = `E / AKTION: ${near.name}`;
      if (text !== this.lastHint) {
        this.lastHint = text;
        this.hintEl.textContent = text;
      }
      this.hintEl.hidden = false;
      if (this.o.input.wasPressed('interact')) this.openRental(near.id);
    } else {
      this.hintEl.hidden = true;
    }
  }

  private openStation: RentalStationDef | null = null;

  private playerX(): number {
    return this.o.playerPos().x;
  }

  private playerZ(): number {
    return this.o.playerPos().z;
  }

  openRental(stationId: string): boolean {
    const station = rentalStationById(stationId);
    if (!station) return false;
    this.panelOpen = true;
    this.openStation = station;
    this.renderPanel();
    this.panelEl.hidden = false;
    return true;
  }

  closeRental(): void {
    this.panelOpen = false;
    this.openStation = null;
    this.panelEl.hidden = true;
  }

  private renderPanel(): void {
    if (!this.panelOpen || !this.openStation) return;
    const station = this.openStation;
    const day = this.o.getDay();
    const cash = Math.round(this.o.getCash());
    const ws = this.o.save.state.waterSport;
    const rows = RENTAL_BOAT_IDS.map((id) => {
      const spec = BOAT_SPECS[id];
      const price = BOAT_RENTAL_PRICES[id];
      const owned = ws.ownedBoats.includes(id);
      const rentedUntil = ws.rentedUntil[id];
      const rented = !owned && typeof rentedUntil === 'number' && day <= rentedUntil;
      const status = owned
        ? '<span class="wg-ws-panel__owned">Im Besitz</span>'
        : rented
          ? `<span class="wg-ws-panel__rented">Gemietet bis Tag ${rentedUntil}</span>`
          : '<span class="wg-ws-panel__free">Verfügbar</span>';
      const rentBtn = owned
        ? ''
        : `<button type="button" class="wg-ws-btn" data-ws-action="rent" data-ws-boat="${id}" ${rented ? 'disabled' : ''}>Mieten · $${price.rent}</button>`;
      const buyBtn = owned
        ? ''
        : `<button type="button" class="wg-ws-btn wg-ws-btn--buy" data-ws-action="buy" data-ws-boat="${id}">Kaufen · $${price.buy}</button>`;
      return (
        `<div class="wg-ws-boat">` +
        `<div class="wg-ws-boat__info"><b>${spec.classLabel}</b><span>${spec.name} · bis ${Math.round(spec.maxSpeed * 3.6)} km/h</span>${status}</div>` +
        `<div class="wg-ws-boat__btns">${rentBtn}${buyBtn}</div>` +
        `</div>`
      );
    }).join('');
    this.panelEl.innerHTML =
      `<div class="wg-ws-panel__head"><b>${station.name}</b><span>Kasse: $${cash} · Tag ${day}</span>` +
      `<button type="button" class="wg-ws-close" data-ws-action="close" aria-label="Schließen">✕</button></div>` +
      `<p class="wg-ws-panel__note">Miete gilt für einen Spieltag. Kaufen lohnt sich dauerhaft.</p>` +
      `<div class="wg-ws-panel__list">${rows}</div>`;
  }

  private handlePanelClick(event: Event): void {
    const btn = (event.target as HTMLElement | null)?.closest('button');
    if (!btn) return;
    event.preventDefault();
    const action = btn.dataset.wsAction;
    if (action === 'close') {
      this.closeRental();
      return;
    }
    const boatId = btn.dataset.wsBoat;
    if (action === 'rent' && boatId) this.rentBoatAction(boatId);
    else if (action === 'buy' && boatId) this.buyBoatAction(boatId);
  }

  rentBoatAction(boatId: string): boolean {
    if (!this.isRentalId(boatId)) return false;
    const res = rentBoat(this.o.save.state.waterSport, boatId, this.o.getDay(), this.o.getCash());
    if (!res.ok) {
      this.notify(res.message, 'warning');
      this.renderPanel();
      return false;
    }
    this.o.addCash(-res.cost, `Bootsmiete: ${BOAT_SPECS[boatId].classLabel}`);
    this.o.save.updateWaterSport(res.save);
    this.o.save.save('waterSport');
    this.o.airwater.refreshBoatOwnership();
    this.notify(res.message, 'success');
    this.renderPanel();
    return true;
  }

  buyBoatAction(boatId: string): boolean {
    if (!this.isRentalId(boatId)) return false;
    const res = buyBoat(this.o.save.state.waterSport, boatId, this.o.getCash());
    if (!res.ok) {
      this.notify(res.message, 'warning');
      this.renderPanel();
      return false;
    }
    this.o.addCash(-res.cost, `Bootskauf: ${BOAT_SPECS[boatId].classLabel}`);
    this.o.save.updateWaterSport(res.save);
    this.o.save.save('waterSport');
    this.o.airwater.refreshBoatOwnership();
    this.notify(res.message, 'success');
    this.renderPanel();
    return true;
  }

  private isRentalId(boatId: string): boatId is (typeof RENTAL_BOAT_IDS)[number] {
    return (RENTAL_BOAT_IDS as readonly string[]).includes(boatId);
  }

  // ------------------------------------------------------------ Aktivitäten im Boot

  private updateBoatActivities(
    step: number,
    boat: NonNullable<ReturnType<AirWaterSystem['getActiveBoatInfo']>>,
    blocked: boolean,
  ): void {
    // Schmuggel-Zeit läuft, solange Fracht an Bord ist.
    if (this.smuggle.status === 'carrying') {
      const expired = this.smuggle.tick(step);
      if (expired === 'expired') {
        this.notify('Schmuggel-Fracht verloren – Zeit abgelaufen.', 'warning');
        this.smuggle.reset();
      }
    }

    // Angeln: Warten/Biss laufen weiter.
    if (this.fishing.phase === 'waiting' || this.fishing.phase === 'bite') {
      const res = this.fishing.tick(step);
      if (res === 'bite') this.fishingHint = 'Biss! Jetzt ziehen (E / Knopf).';
      else if (res === 'escaped') {
        this.fishingHint = 'Der Fisch ist entwischt.';
        this.notify('Der Fisch ist entwischt.', 'info');
      }
    } else if (this.fishing.phase === 'caught' || this.fishing.phase === 'missed') {
      this.fishing.reset();
      this.fishingHint = '';
    }

    // Rennen weiterführen.
    if (this.race) {
      const before = this.race.nextIndex;
      const result = this.race.step(step, boat.x, boat.z);
      if (result.passedCheckpoint && !result.finished && this.race.nextIndex !== before) {
        this.updateRaceRings();
      }
      this.updateRaceVisuals();
      if (result.finished) {
        this.finishRace();
      } else if (result.failed) {
        this.notify(`${SPEEDBOAT_RACE.name}: Zeit abgelaufen.`, 'warning');
        this.cancelRace(false);
      }
    }

    const nearPickup = Math.hypot(boat.x - SMUGGLE.pickup.x, boat.z - SMUGGLE.pickup.z) <= SMUGGLE.pickup.radius;
    const nearDrop = Math.hypot(boat.x - SMUGGLE.drop.x, boat.z - SMUGGLE.drop.z) <= SMUGGLE.drop.radius;
    const nearDive = Math.hypot(boat.x - DIVE_SITE.x, boat.z - DIVE_SITE.z) <= DIVE_SITE.radius;
    const nearRaceStart =
      Math.hypot(boat.x - SPEEDBOAT_RACE.startX, boat.z - SPEEDBOAT_RACE.startZ) <= SPEEDBOAT_RACE.checkpoints[0]!.radius;

    let primary: PrimaryAction | null = null;
    let label = '';
    let secondary = '';
    if (this.dive) {
      primary = null;
    } else if (this.race) {
      secondary = 'Rennen abbrechen';
    } else if (this.smuggle.status === 'carrying') {
      if (nearDrop) {
        primary = 'deliver';
        label = `Container abliefern (+$${SMUGGLE.reward})`;
      }
    } else if (nearPickup) {
      primary = 'pickup';
      label = 'Container aufnehmen (Schmuggel)';
    } else if (nearDive) {
      primary = 'dive';
      label = 'Tauchen zum Wrack (Sauerstoff)';
    } else if (nearRaceStart && boat.specId === SPEEDBOAT_RACE.requiredBoat) {
      primary = 'race';
      label = 'Schnellboot-Rennen starten (3 Gegner)';
    }
    // Angeln geht, wenn das Boot langsam genug ist und nichts anderes läuft.
    const canFish =
      !this.dive &&
      !this.race &&
      this.smuggle.status !== 'carrying' &&
      Math.abs(boat.speed) <= BOAT_FISHING_MAX_SPEED;
    if (canFish) {
      if (this.fishing.phase === 'waiting') {
        primary = 'fish';
        label = 'Angeln: einholen';
      } else if (this.fishing.phase === 'bite') {
        primary = 'fish';
        label = 'Biss! Jetzt ziehen';
      } else if (!primary) {
        primary = 'fish';
        label = 'Angeln vom Boot';
      }
    }
    this.primary = primary;
    this.currentActionLabel = label;
    void secondary;

    const canPress = !pausedOrBlocked(this.o.isPaused(), blocked) && !this.dive && !this.race;
    if (canPress && primary && this.o.input.wasPressed('interact')) {
      this.triggerPrimary();
    }
  }

  private currentActionLabel = '';

  private handleActionClick(event: Event): void {
    const btn = (event.target as HTMLElement | null)?.closest('button');
    if (!btn) return;
    event.preventDefault();
    const action = btn.dataset.wsAction;
    if (action === 'cancel-race') {
      this.cancelRace(false);
      return;
    }
    this.triggerPrimary();
  }

  private triggerPrimary(): void {
    const boat = this.o.airwater.getActiveBoatInfo();
    if (!boat) return;
    switch (this.primary) {
      case 'fish':
        this.fishAction();
        break;
      case 'pickup':
        this.pickupAction();
        break;
      case 'deliver':
        this.deliverAction();
        break;
      case 'dive':
        this.startDiveAction();
        break;
      case 'race':
        this.startRaceAction();
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------ Angeln

  fishAction(): 'cast' | 'caught' | 'missed' | 'tooEarly' | 'idle' {
    if (this.fishing.phase === 'waiting' || this.fishing.phase === 'bite') {
      const res = this.fishing.reel();
      if (res.result === 'caught' && res.fish) {
        const fish = res.fish;
        const next = recordBoatCatch(this.o.save.state.waterSport, fish);
        this.o.save.updateWaterSport(next);
        this.o.addCash(fish.price, `Fisch vom Boot: ${fish.name}`);
        this.o.save.save('waterSport');
        this.fishingHint = `${fish.name} gefangen: ${fish.kg.toFixed(2)} kg, ${fish.cm.toFixed(1)} cm (+$${fish.price})`;
        this.notify(this.fishingHint, 'success');
      } else if (res.result === 'tooEarly') {
        this.fishingHint = 'Zu früh – der Fisch schwimmt weiter.';
        this.notify(this.fishingHint, 'info');
      } else if (res.result === 'missed') {
        this.fishingHint = 'Zu spät – der Fisch ist weg.';
        this.notify(this.fishingHint, 'info');
      }
      return res.result;
    }
    if (this.fishing.phase === 'caught' || this.fishing.phase === 'missed') {
      this.fishing.reset();
      this.fishingHint = '';
    }
    this.fishing.cast(this.o.getHours(), this.o.getWeather());
    this.fishingHint = 'Rute ausgeworfen – warte auf den Biss.';
    this.notify(this.fishingHint, 'info');
    return 'cast';
  }

  // ------------------------------------------------------------ Schmuggel

  pickupAction(): boolean {
    if (this.smuggle.status === 'carrying') return false;
    if (!this.smuggle.start()) return false;
    this.fishing.reset();
    this.notify(`Container geladen! Bringe ihn in ${SMUGGLE.timeLimitSec} s zur Übergabestelle Lagune.`, 'info');
    return true;
  }

  deliverAction(): number {
    const reward = this.smuggle.deliver();
    if (reward <= 0) return 0;
    const next = recordSmuggle(this.o.save.state.waterSport);
    this.o.save.updateWaterSport(next);
    this.o.addCash(reward, 'Schmuggel-Auftrag Hafenkai');
    this.o.save.save('waterSport');
    this.smuggle.reset();
    this.notify(`Container abgeliefert! +$${reward}`, 'success');
    return reward;
  }

  // ------------------------------------------------------------ Schnellboot-Rennen

  startRaceAction(): boolean {
    const boat = this.o.airwater.getActiveBoatInfo();
    if (!boat || boat.specId !== SPEEDBOAT_RACE.requiredBoat) {
      this.notify('Für das Rennen wird das kleine Schnellboot gebraucht.', 'warning');
      return false;
    }
    if (this.race) return false;
    const race = new SpeedboatRace();
    race.start();
    this.race = race;
    this.fishing.reset();
    this.o.airwater.teleportActive(SPEEDBOAT_RACE.startX, null, SPEEDBOAT_RACE.startZ, SPEEDBOAT_RACE.startHeading);
    this.spawnRaceVisuals();
    this.notify(`${SPEEDBOAT_RACE.name}: 3 Gegner, ${SPEEDBOAT_RACE.checkpoints.length} Ringe – los!`, 'success');
    return true;
  }

  private spawnRaceVisuals(): void {
    this.clearRaceVisuals();
    for (const cp of SPEEDBOAT_RACE.checkpoints) {
      const ring = createRaceRingVisual({ x: cp.x, y: 0, z: cp.z, radius: cp.radius }, true);
      this.o.scene.add(ring.group);
      this.raceRings.push(ring);
    }
    for (const def of SPEEDBOAT_RACE.opponents) {
      const rig = new NpcBoatRig(_dummyDef(def.id, def.color, 5.4));
      this.o.scene.add(rig.root);
      this.raceOpponents.push(rig);
    }
    this.updateRaceRings();
    this.updateRaceVisuals();
  }

  private updateRaceRings(): void {
    if (!this.race) return;
    for (let i = 0; i < this.raceRings.length; i += 1) {
      this.raceRings[i]!.setState(true, i === this.race.nextIndex);
    }
  }

  private updateRaceVisuals(): void {
    if (!this.race) return;
    for (let i = 0; i < this.raceOpponents.length; i += 1) {
      const pose = this.race.opponentPose(i);
      const rig = this.raceOpponents[i]!;
      if (!pose) {
        rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;
      rig.root.position.set(pose.x, -0.2, pose.z);
      rig.root.rotation.y = pose.heading;
    }
  }

  private clearRaceVisuals(): void {
    for (const ring of this.raceRings) {
      ring.dispose();
      this.o.scene.remove(ring.group);
    }
    this.raceRings = [];
    for (const rig of this.raceOpponents) {
      rig.dispose();
      this.o.scene.remove(rig.root);
    }
    this.raceOpponents = [];
  }

  private finishRace(): void {
    const race = this.race;
    if (!race) return;
    const rank = race.rank;
    const reward = race.reward;
    const finishTime = race.finishTime;
    if (reward > 0) {
      this.o.addCash(reward, `${SPEEDBOAT_RACE.name} (Platz ${rank})`);
    }
    const next = recordSpeedboatRace(this.o.save.state.waterSport, rank === 1, finishTime);
    this.o.save.updateWaterSport(next);
    this.o.save.save('waterSport');
    const placeText = rank === 1 ? 'Sieg!' : `Platz ${rank} von 4`;
    this.notify(
      `${SPEEDBOAT_RACE.name}: ${placeText}${reward > 0 ? ` +$${reward}` : ''}`,
      rank === 1 ? 'success' : 'info',
    );
    this.race = null;
    this.clearRaceVisuals();
  }

  private cancelRace(silent: boolean): void {
    if (this.race) {
      this.race.cancel();
      this.race = null;
      if (!silent) this.notify('Rennen abgebrochen.', 'info');
    }
    this.clearRaceVisuals();
  }

  // ------------------------------------------------------------ Tauchen

  startDiveAction(): boolean {
    if (this.dive) return false;
    const boat = this.o.airwater.getActiveBoatInfo();
    if (!boat || Math.hypot(boat.x - DIVE_SITE.x, boat.z - DIVE_SITE.z) > DIVE_SITE.radius) return false;
    const session = new DiveSession(this.o.save.state.waterSport.wreckParts);
    session.start();
    this.dive = session;
    this.diveItems = [];
    this.fishing.reset();
    this.smuggle.reset();
    this.notify(`Abgetaucht an der ${DIVE_SITE.name} – Sauerstoff im Blick behalten!`, 'info');
    return true;
  }

  collectDiveItem(itemId: string): boolean {
    if (!this.dive) return false;
    const ok = this.dive.collect(itemId);
    if (ok) {
      const item = DIVE_SITE.items.find((entry) => entry.id === itemId);
      this.diveItems.push(itemId);
      this.notify(`${item?.name ?? 'Fund'} geborgen.`, 'success');
      if (!this.dive.active) this.finishDive();
    }
    return ok;
  }

  surfaceDive(): void {
    if (!this.dive) return;
    this.dive.surface();
    this.finishDive();
  }

  private updateDive(step: number): void {
    const dive = this.dive;
    if (!dive) return;
    if (dive.active) {
      const res = dive.step(step);
      if (res === 'oxygen') {
        this.notify('Sauerstoff leer – automatisch aufgetaucht.', 'warning');
        this.finishDive();
      }
    } else {
      this.finishDive();
    }
  }

  private finishDive(): void {
    const dive = this.dive;
    if (!dive) return;
    const items = [...this.diveItems];
    dive.surface();
    this.dive = null;
    this.diveItems = [];
    if (items.length === 0) return;
    const res = recordDiveItems(this.o.save.state.waterSport, items);
    this.o.save.updateWaterSport(res.save);
    this.o.save.save('waterSport');
    if (res.reward > 0) {
      this.o.addCash(res.reward, 'Wrackfund Kiefernsee');
      this.notify(`Alle Wrackteile gefunden! +$${res.reward}`, 'success');
    } else if (res.allFound) {
      this.notify('Alle Wrackteile und die Kiste sind geborgen.', 'success');
    }
  }

  private handleDiveClick(event: Event): void {
    const btn = (event.target as HTMLElement | null)?.closest('button');
    if (!btn) return;
    event.preventDefault();
    const action = btn.dataset.wsDiveAction;
    if (action === 'surface') this.surfaceDive();
    else if (action === 'collect') {
      const itemId = btn.dataset.wsItem;
      if (itemId) this.collectDiveItem(itemId);
    }
  }

  // ------------------------------------------------------------ Wasserschutzpolizei

  private updateWaterPolice(
    step: number,
    boat: ReturnType<AirWaterSystem['getActiveBoatInfo']>,
    paused: boolean,
  ): void {
    const chase = !paused && shouldWaterPoliceChase(this.o.getWantedLevel(), !!boat, boat?.x ?? 0, boat?.z ?? 0);
    if (chase && boat) {
      if (!this.policeRig) {
        this.policeRig = new NpcBoatRig(_dummyDef('water-police', WATER_POLICE.color, 6.2));
        this.o.scene.add(this.policeRig.root);
        this.policePose = {
          x: boat.x + Math.sign(boat.x + 240 || 1) * 60,
          z: Math.min(820, boat.z + 35),
          heading: 0,
          speed: 0,
        };
      }
      if (this.policeLeave > 0 || !this.policeVisible) {
        this.policePose = {
          x: boat.x + Math.sign(boat.x + 240 || 1) * 60,
          z: Math.min(825, boat.z + 35),
          heading: 0,
          speed: 8,
        };
      }
      this.policeLeave = 0;
      this.policePose = stepWaterPoliceBoat(
        this.policePose,
        boat.x,
        boat.z,
        step,
        WATER_POLICE.maxSpeed,
        WATER_POLICE.turnRate,
      );
      this.policeVisible = true;
      if (this.elapsed - this.lastPoliceChaseAt > 25) {
        this.lastPoliceChaseAt = this.elapsed;
        const ws = this.o.save.state.waterSport;
        this.o.save.updateWaterSport({ policeBoatChases: ws.policeBoatChases + 1 });
        this.notify('Wasserschutzpolizei verfolgt dich! Fahndung senken oder Hafen verlassen.', 'danger');
      }
    } else if (this.policeRig && this.policeVisible) {
      // Nicht mehr verfolgt: Boot dreht ab und verschwindet nach kurzer Fahrt.
      if (this.policeLeave <= 0) this.policeLeave = 3.5;
      this.policeLeave -= step;
      const tx = boat?.x ?? -240;
      const tz = boat?.z ?? 760;
      const away = Math.atan2(this.policePose.x - tx, this.policePose.z - tz);
      this.policePose = {
        x: this.policePose.x + Math.sin(away) * 12 * step,
        z: this.policePose.z + Math.cos(away) * 12 * step,
        heading: away,
        speed: 12,
      };
      if (this.policeLeave <= 0) {
        this.clearPoliceBoat();
        return;
      }
    }
    if (this.policeRig) {
      this.policeRig.root.visible = this.policeVisible;
      this.policeRig.root.position.set(this.policePose.x, -0.2, this.policePose.z);
      this.policeRig.root.rotation.y = this.policePose.heading;
    }
  }

  private clearPoliceBoat(): void {
    if (this.policeRig) {
      this.policeRig.dispose();
      this.o.scene.remove(this.policeRig.root);
      this.policeRig = null;
    }
    this.policeVisible = false;
    this.policeLeave = 0;
  }

  // ------------------------------------------------------------ DOM (Aktionen, Status, Tauchen)

  private renderHud(boat: ReturnType<AirWaterSystem['getActiveBoatInfo']>): void {
    const showActions = !!boat && !this.o.isPaused() && !this.dive && (this.primary !== null || this.race !== null);
    this.actionEl.hidden = !showActions;
    if (showActions) {
      let html = '';
      if (this.primary && this.currentActionLabel) {
        html += `<button type="button" class="wg-ws-btn wg-ws-btn--primary" data-ws-action="primary">${this.currentActionLabel}</button>`;
      }
      if (this.race) {
        html += `<button type="button" class="wg-ws-btn wg-ws-btn--ghost" data-ws-action="cancel-race">Rennen abbrechen</button>`;
      }
      if (this.actionEl.dataset.html !== html) {
        this.actionEl.dataset.html = html;
        this.actionEl.innerHTML = html;
      }
    }

    // Statuszeile: Schmuggel, Rennen, Angeln, Polizei, Meldung
    let status = this.statusText;
    if (this.smuggle.status === 'carrying') {
      status = `Schmuggel-Fracht an Bord · ${Math.ceil(this.smuggle.timeLeft)} s · Ziel: Übergabestelle Lagune`;
      this.statusTone = 'warning';
    } else if (this.race && (this.race.status === 'countdown' || this.race.status === 'running')) {
      if (this.race.status === 'countdown') {
        status = `${SPEEDBOAT_RACE.name}: Start in ${Math.ceil(this.race.countdown)} …`;
      } else {
        const rank = this.race.liveRank(boat?.x ?? 0, boat?.z ?? 0);
        status = `${SPEEDBOAT_RACE.name} · Platz ${rank}/4 · Ring ${Math.min(this.race.nextIndex + 1, this.race.totalCheckpoints)}/${this.race.totalCheckpoints} · ${Math.max(0, Math.ceil(this.race.timeLeft))} s`;
      }
      this.statusTone = 'info';
    } else if (this.fishingHint && (this.fishing.phase === 'waiting' || this.fishing.phase === 'bite')) {
      status = this.fishingHint;
      this.statusTone = 'info';
    }
    this.statusEl.hidden = status === '';
    if (status !== '') {
      this.statusEl.textContent = status;
      this.statusEl.dataset.tone = this.statusTone;
    }

    // Tauch-Panel
    const showDive = !!this.dive && this.dive.active;
    this.diveEl.hidden = !showDive;
    if (showDive && this.dive) {
      const dive = this.dive;
      const oxy = Math.max(0, Math.min(100, dive.oxygen));
      const already = this.o.save.state.waterSport.wreckParts;
      const itemBtns = DIVE_SITE.items
        .map((item) => {
          const done = already.includes(item.id) || dive.collected.includes(item.id);
          return `<button type="button" class="wg-ws-btn wg-ws-btn--item" data-ws-dive-action="collect" data-ws-item="${item.id}" ${done ? 'disabled' : ''}>${done ? '✓ ' : ''}${item.name}</button>`;
        })
        .join('');
      const html =
        `<div class="wg-ws-dive__head"><b>${DIVE_SITE.name}</b><span>Sauerstoff ${Math.round(oxy)} %</span></div>` +
        `<div class="wg-ws-dive__bar"><span style="width:${oxy}%"></span></div>` +
        `<div class="wg-ws-dive__items">${itemBtns}</div>` +
        `<div class="wg-ws-dive__foot"><span>Teile bergen kostet Sauerstoff. Bei 0 % tauchst du automatisch auf.</span>` +
        `<button type="button" class="wg-ws-btn wg-ws-btn--ghost" data-ws-dive-action="surface">Auftauchen</button></div>`;
      if (this.diveEl.dataset.html !== html) {
        this.diveEl.dataset.html = html;
        this.diveEl.innerHTML = html;
      }
    }
  }

  private notify(text: string, tone: string): void {
    this.o.bus.emit('onNotification', {
      text,
      tone: tone as 'info' | 'success' | 'warning' | 'danger',
      durationMs: 2600,
    });
    this.statusText = text;
    this.statusTone = tone;
    this.statusTimer = 3.5;
  }

  private hideStatus(): void {
    this.statusText = '';
    this.statusTimer = 0;
  }
}

function pausedOrBlocked(paused: boolean, blocked: boolean): boolean {
  return paused || blocked;
}

/** Fischer-IDs für Tests/Debug (eigene Arten, nicht die Steg-Fische). */
export type { BoatFishId };
