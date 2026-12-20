import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { World } from '../world/index.ts';
import {
  AUCTION_BOARD,
  AUCTION_COUNTER,
  AUCTION_GREETINGS,
  AUCTION_HALL,
  AUCTION_LOCATION,
  AUCTION_MIN_INCREMENT,
  AUCTION_NPC,
  AUCTION_YARD,
  TITLE_PAPERS_PRICE,
  applyTitlePapers,
  auctionCycleForDay,
  auctionLotsForDay,
  createAuctionSession,
  daysUntilNextAuction,
  nextPlayerBid,
  placePlayerBid,
  recordAuctionWin,
  tickAuction,
  type AuctionLot,
  type AuctionOwnedCar,
  type AuctionSession,
} from './auctionData.ts';
import './auction.css';

export interface AuctionSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  world: World;
  getDay: () => number;
  getCash: () => number;
  addCash: (delta: number, label: string) => void;
  isPaused: () => boolean;
  isBlocked: () => boolean;
  isInside: () => boolean;
  isStoryActive: () => boolean;
  lowQuality: boolean;
  onDialogueBlocking: (open: boolean) => void;
  onPhoneRefresh?: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Auktionshaus am Hafenkai (v7.5): begehbare Halle mit Auktionator und Tafel,
 * 6 Gebrauchtwagen-Angebote je 3 Spieltage, Mitbieten gegen 3 KI-Bieter.
 */
export class AuctionSystem {
  private readonly o: AuctionSystemOptions;
  private readonly vehicles: VehicleManager;
  private readonly save: SaveManager;
  private readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private npc: THREE.Group | null = null;
  private npcBaseY = 0;
  private boardCanvas: HTMLCanvasElement | null = null;
  private boardTexture: THREE.CanvasTexture | null = null;
  private boardKey = '';
  private elapsed = 0;

  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private panelOpen = false;
  private near = false;
  private message = AUCTION_GREETINGS[0]!;
  private session: AuctionSession | null = null;
  private resultText = '';
  private renderAccum = 0;
  private disposed = false;
  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(options: AuctionSystemOptions) {
    this.o = options;
    this.vehicles = options.vehicles;
    this.save = options.save;

    this.buildHall();
    options.scene.add(this.group);

    this.hintEl = el('button', 'wg-auction-hint', 'E / AKTION: Auktionator an der Tafel');
    this.hintEl.type = 'button';
    this.hintEl.dataset.wgAuctionHint = 'true';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      this.openPanel();
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = el('div', 'wg-auction-panel');
    this.panelEl.dataset.wgAuctionPanel = 'true';
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.setAttribute('aria-label', AUCTION_LOCATION.label);
    this.panelEl.hidden = true;
    this.panelEl.addEventListener('click', (event) => this.handlePanelClick(event));
    options.root.appendChild(this.panelEl);

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && this.panelOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.closePanel();
      }
    };
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  get isPanelOpen(): boolean {
    return this.panelOpen;
  }

  syncFromSave(): void {
    if (this.disposed) return;
    this.closePanel();
    this.session = null;
    this.resultText = '';
    this.message = AUCTION_GREETINGS[0]!;
  }

  openPanel(): void {
    if (this.disposed || this.panelOpen) return;
    if (this.o.isInside() || this.o.isPaused() || this.o.isStoryActive()) return;
    if (this.vehicles.active) return;
    const pos = this.o.player.controller.position;
    if (Math.hypot(pos.x - AUCTION_LOCATION.interactX, pos.z - AUCTION_LOCATION.interactZ) > AUCTION_LOCATION.interactRadius + 2) {
      return;
    }
    this.panelOpen = true;
    this.session = null;
    this.resultText = '';
    this.message = AUCTION_GREETINGS[this.o.getDay() % AUCTION_GREETINGS.length]!;
    this.hintEl.hidden = true;
    this.panelEl.hidden = false;
    this.o.onDialogueBlocking(true);
    this.o.audio.playUiClick(760);
    this.render();
  }

  closePanel(): void {
    if (!this.panelOpen) return;
    this.panelOpen = false;
    this.session = null;
    this.panelEl.hidden = true;
    this.panelEl.replaceChildren();
    this.o.onDialogueBlocking(false);
  }

  getDebugState(): Record<string, unknown> {
    const day = this.o.getDay();
    const save = this.save.state.auction;
    return {
      panelOpen: this.panelOpen,
      near: this.near,
      day,
      cycle: auctionCycleForDay(day),
      nextInDays: daysUntilNextAuction(day),
      cash: this.o.getCash(),
      message: this.message,
      resultText: this.resultText,
      session: this.session
        ? {
            lotId: this.session.lot.id,
            name: this.session.lot.name,
            status: this.session.status,
            currentBid: this.session.currentBid,
            highest: this.session.highest,
            timeLeft: Math.round(this.session.timeLeft * 10) / 10,
            playerCommitted: this.session.playerCommitted,
            rivals: this.session.rivals.map((rival) => ({
              name: rival.name,
              budget: rival.budget,
              active: rival.active,
              bids: rival.bids,
            })),
          }
        : null,
      lots: auctionLotsForDay(day).map((lot) => ({
        id: lot.id,
        name: lot.name,
        specId: lot.specId,
        condition: lot.condition,
        mileage: lot.mileage,
        papers: lot.papers,
        estimate: lot.estimate,
        startPrice: lot.startPrice,
        tuning: lot.tuning,
      })),
      cars: save.cars.map((car) => ({ ...car })),
      location: AUCTION_LOCATION,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.o.world.colliders.removeByOwner('auktion');
    this.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.boardTexture?.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
  }

  // ------------------------------------------------------------ 3D-Halle

  private buildHall(): void {
    const baseY = this.o.world.getGroundHeight(AUCTION_LOCATION.x, AUCTION_LOCATION.z);
    this.npcBaseY = baseY;
    this.group.name = 'Auktionshaus Hafenkai';
    const wallMat = this.mat(0x3f4c59, 0.9, 0.08);
    const wallDark = this.mat(0x2a333d, 0.92, 0.08);
    const roofMat = this.mat(0x263038, 0.5, 0.35);
    const floorMat = this.mat(0x464a52, 0.95, 0.03);
    const woodMat = this.mat(0x5b3d26, 0.85, 0.04);
    const woodLight = this.mat(0x8a6542, 0.8, 0.04);
    const goldMat = this.emissiveMat(0xffd23f, 1.3);

    const cx = (AUCTION_HALL.x0 + AUCTION_HALL.x1) / 2;
    const cz = (AUCTION_HALL.z0 + AUCTION_HALL.z1) / 2;
    const w = AUCTION_HALL.x1 - AUCTION_HALL.x0;
    const d = AUCTION_HALL.z1 - AUCTION_HALL.z0;
    const h = AUCTION_HALL.height;
    const t = 0.3;

    this.addBox(w, 0.08, d, cx, baseY + 0.06, cz, floorMat);
    this.addBox(t, h, d, AUCTION_HALL.x0 + t / 2, baseY + h / 2, cz, wallMat);
    this.addBox(t, h, d, AUCTION_HALL.x1 - t / 2, baseY + h / 2, cz, wallMat);
    this.addBox(w, h, t, cx, baseY + h / 2, AUCTION_HALL.z1 - t / 2, wallMat);
    const southZ = AUCTION_HALL.z0 + t / 2;
    const leftW = AUCTION_HALL.doorX0 - AUCTION_HALL.x0;
    const rightW = AUCTION_HALL.x1 - AUCTION_HALL.doorX1;
    this.addBox(leftW, h, t, AUCTION_HALL.x0 + leftW / 2, baseY + h / 2, southZ, wallMat);
    this.addBox(rightW, h, t, AUCTION_HALL.doorX1 + rightW / 2, baseY + h / 2, southZ, wallMat);
    this.addBox(AUCTION_HALL.doorX1 - AUCTION_HALL.doorX0, 0.8, t, cx, baseY + h - 0.4, southZ, wallDark);
    this.addBox(w + 0.6, 0.24, d + 0.6, cx, baseY + h + 0.12, cz, roofMat);
    this.addBox(t + 0.06, 0.35, d, AUCTION_HALL.x0 + t / 2, baseY + 0.175, cz, wallDark);

    this.collider(AUCTION_HALL.x0, AUCTION_HALL.x0 + t, AUCTION_HALL.z0, AUCTION_HALL.z1, baseY, h);
    this.collider(AUCTION_HALL.x1 - t, AUCTION_HALL.x1, AUCTION_HALL.z0, AUCTION_HALL.z1, baseY, h);
    this.collider(AUCTION_HALL.x0, AUCTION_HALL.x1, AUCTION_HALL.z1 - t, AUCTION_HALL.z1, baseY, h);
    this.collider(AUCTION_HALL.x0, AUCTION_HALL.doorX0, AUCTION_HALL.z0, AUCTION_HALL.z0 + t, baseY, h);
    this.collider(AUCTION_HALL.doorX1, AUCTION_HALL.x1, AUCTION_HALL.z0, AUCTION_HALL.z0 + t, baseY, h);

    // Tresen
    const cw = AUCTION_COUNTER.x1 - AUCTION_COUNTER.x0;
    const cd = AUCTION_COUNTER.z1 - AUCTION_COUNTER.z0;
    const ccx = (AUCTION_COUNTER.x0 + AUCTION_COUNTER.x1) / 2;
    const ccz = (AUCTION_COUNTER.z0 + AUCTION_COUNTER.z1) / 2;
    this.addBox(cw, AUCTION_COUNTER.height, cd, ccx, baseY + AUCTION_COUNTER.height / 2, ccz, woodMat);
    this.addBox(cw + 0.25, 0.09, cd + 0.25, ccx, baseY + AUCTION_COUNTER.height + 0.045, ccz, woodLight);
    this.addCollider(AUCTION_COUNTER.x0, AUCTION_COUNTER.x1, AUCTION_COUNTER.z0, AUCTION_COUNTER.z1, baseY, AUCTION_COUNTER.height);

    // Bankreihen (Optik, keine Kollision)
    for (let row = 0; row < 2; row += 1) {
      for (let seat = -1; seat <= 1; seat += 1) {
        const bx = -280 + seat * 2.2;
        const bz = 602.3 + row * 1.1;
        this.addBox(1.6, 0.42, 0.45, bx, baseY + 0.21, bz, woodDarkMat(this));
      }
    }

    // Große Auktionstafel an der Nordwand (Canvas-Textur)
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    this.boardCanvas = canvas;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#101827';
      ctx.fillRect(0, 0, 512, 192);
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, 500, 180);
    }
    const texture = new THREE.CanvasTexture(canvas);
    this.boardTexture = texture;
    const boardMat = new THREE.MeshStandardMaterial({
      map: texture,
      emissive: new THREE.Color(0xffd23f),
      emissiveIntensity: 0.35,
      roughness: 0.6,
      metalness: 0.1,
    });
    this.materials.push(boardMat);
    const boardGeom = new THREE.BoxGeometry(AUCTION_BOARD.width, AUCTION_BOARD.height, 0.12);
    this.geometries.push(boardGeom);
    const board = new THREE.Mesh(boardGeom, boardMat);
    board.position.set(AUCTION_BOARD.x, baseY + 2.45, AUCTION_BOARD.z);
    this.group.add(board);
    this.addBox(AUCTION_BOARD.width + 0.3, 0.1, 0.2, AUCTION_BOARD.x, baseY + 2.45 + AUCTION_BOARD.height / 2 + 0.05, AUCTION_BOARD.z, goldMat);
    this.addBox(AUCTION_BOARD.width + 0.3, 0.1, 0.2, AUCTION_BOARD.x, baseY + 2.45 - AUCTION_BOARD.height / 2 - 0.05, AUCTION_BOARD.z, goldMat);

    // Schild über dem Tor + Licht
    this.addBox(3.2, 0.5, 0.12, cx, baseY + h - 0.95, AUCTION_HALL.z0 - 0.1, goldMat);
    const signLight = new THREE.PointLight(0xffd23f, 6, 14, 2);
    signLight.position.set(cx, baseY + h - 0.9, AUCTION_HALL.z0 - 0.8);
    this.group.add(signLight);
    const lamp = new THREE.PointLight(0xfff0c2, 14, 22, 2);
    lamp.position.set(cx, baseY + h - 0.8, cz);
    this.group.add(lamp);

    // Auktionator hinter dem Tresen
    this.npc = this.makeAuctioneer();
    this.npc.position.set(AUCTION_NPC.x, baseY, AUCTION_NPC.z);
    this.npc.rotation.y = Math.PI;
    this.group.add(this.npc);

    // Hof-Markierung
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.0, 2.4, 28),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.geometries.push(ring.geometry);
    this.materials.push(ring.material as THREE.Material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(AUCTION_YARD.x, baseY + 0.04, AUCTION_YARD.z);
    this.group.add(ring);

    this.updateBoardTexture();
  }

  private makeAuctioneer(): THREE.Group {
    const npc = new THREE.Group();
    npc.name = 'AuktionatorKessler';
    const suit = this.mat(0x1f2a3a, 0.85, 0.05);
    const shirt = this.mat(0xe8e8e2, 0.8, 0.02);
    const skin = this.mat(0xc79b72, 0.85, 0.02);
    const hair = this.mat(0x4b3a2a, 0.9, 0.03);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      this.geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      npc.add(mesh);
      return mesh;
    };
    add(new THREE.BoxGeometry(0.22, 0.82, 0.24), suit, -0.14, 0.41, 0);
    add(new THREE.BoxGeometry(0.22, 0.82, 0.24), suit, 0.14, 0.41, 0);
    add(new THREE.BoxGeometry(0.58, 0.78, 0.34), suit, 0, 1.16, 0);
    add(new THREE.BoxGeometry(0.2, 0.5, 0.16), shirt, 0, 1.28, 0.18);
    add(new THREE.BoxGeometry(0.18, 0.66, 0.2), suit, -0.38, 1.18, 0);
    add(new THREE.BoxGeometry(0.18, 0.66, 0.2), suit, 0.38, 1.18, 0);
    // Hammer in der rechten Hand
    const handle = add(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), this.mat(0x6b4423, 0.8, 0.05), 0.44, 1.48, 0.22);
    handle.rotation.z = 0.5;
    add(new THREE.BoxGeometry(0.22, 0.12, 0.12), this.mat(0x8a6542, 0.7, 0.1), 0.55, 1.72, 0.22);
    add(new THREE.SphereGeometry(0.21, 14, 12), skin, 0, 1.75, 0);
    add(new THREE.CylinderGeometry(0.22, 0.2, 0.12, 14), hair, 0, 1.94, 0);
    return npc;
  }

  private mat(color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.materials.push(material);
    return material;
  }

  private emissiveMat(color: number, strength: number): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(color),
      emissiveIntensity: strength,
      roughness: 0.4,
      metalness: 0.1,
    });
    this.materials.push(material);
    return material;
  }

  private addBox(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(w, h, d);
    this.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private collider(x0: number, x1: number, z0: number, z1: number, baseY: number, height: number): void {
    this.addCollider(x0, x1, z0, z1, baseY, height);
  }

  private addCollider(x0: number, x1: number, z0: number, z1: number, baseY: number, height: number): void {
    this.o.world.colliders.add(
      { minX: x0, maxX: x1, minY: baseY, maxY: baseY + height, minZ: z0, maxZ: z1 },
      'building',
      'auktion',
    );
  }

  private updateBoardTexture(): void {
    if (!this.boardCanvas || !this.boardTexture) return;
    const day = this.o.getDay();
    const session = this.session;
    const key = `${day}|${session?.lot.id ?? ''}|${session?.currentBid ?? ''}|${session?.status ?? ''}|${this.save.state.auction.wonCount}`;
    if (key === this.boardKey) return;
    this.boardKey = key;
    const ctx = this.boardCanvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#101827';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 180);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AUKTION HAFENKAI', 256, 54);
    ctx.fillStyle = '#f4f6fb';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`Spieltag ${day} · ${auctionLotsForDay(day).length} Angebote`, 256, 98);
    ctx.font = '20px sans-serif';
    if (session && session.status === 'running') {
      ctx.fillStyle = '#ffd23f';
      ctx.fillText(`${session.lot.name} · Höchstgebot $${session.currentBid}`, 256, 136);
      ctx.fillStyle = '#f4f6fb';
      ctx.fillText(`Restzeit ${Math.ceil(session.timeLeft)} s`, 256, 166);
    } else {
      ctx.fillStyle = '#9fb3c8';
      ctx.fillText(`Gewonnen: ${this.save.state.auction.wonCount} Autos`, 256, 138);
    }
    this.boardTexture.needsUpdate = true;
  }

  // ------------------------------------------------------------ Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;
    if (this.npc) this.npc.position.y = this.npcBaseY + Math.sin(this.elapsed * 1.3) * 0.018;
    this.updateBoardTexture();

    const story = this.o.isStoryActive();
    if (story && this.panelOpen) this.closePanel();

    if (this.panelOpen) {
      this.near = false;
      this.hintEl.hidden = true;
      const active = this.vehicles.active;
      const pos = this.o.player.controller.position;
      const far = Math.hypot(pos.x - AUCTION_LOCATION.interactX, pos.z - AUCTION_LOCATION.interactZ) > 9;
      if (story || this.o.isInside() || active || far) {
        this.closePanel();
        return;
      }
      if (!this.o.isPaused() && !this.o.isBlocked()) {
        if (this.session && this.session.status === 'running') {
          const ticked = tickAuction(this.session, step, Math.random);
          this.session = ticked.session;
          if (ticked.rivalBid) this.o.audio.playUiClick(880);
          if (this.session.status === 'won') this.settleWin(this.session);
          else if (this.session.status === 'lost') {
            this.resultText = `Auktion verloren – ${this.session.lot.name} ging für $${this.session.currentBid} an einen anderen Bieter.`;
            this.o.audio.playUiClick(420);
          }
          this.renderAccum += step;
          if (this.renderAccum >= 0.12) {
            this.renderAccum = 0;
            this.render();
          }
        } else if (this.renderAccum > 0) {
          this.renderAccum = 0;
          this.render();
        }
      }
      return;
    }

    const inactive = this.o.isPaused() || this.o.isBlocked() || story || this.o.isInside() || this.vehicles.active !== null;
    let near = false;
    if (!inactive) {
      const pos = this.o.player.controller.position;
      near = Math.hypot(pos.x - AUCTION_LOCATION.interactX, pos.z - AUCTION_LOCATION.interactZ) <= AUCTION_LOCATION.interactRadius;
    }
    this.near = near;
    if (near) {
      this.hintEl.textContent = 'E / AKTION: Auktionator an der Tafel';
      this.hintEl.hidden = false;
      if (this.o.input.wasPressed('interact')) this.openPanel();
    } else {
      this.hintEl.hidden = true;
    }
  }

  private settleWin(session: AuctionSession): void {
    const price = session.playerCommitted;
    const lot = session.lot;
    if (this.o.getCash() < price) {
      this.resultText = `Zu wenig Bargeld (${price} $) – ${lot.name} kann nicht abgebucht werden.`;
      this.session = { ...session, status: 'lost' };
      return;
    }
    const result = recordAuctionWin(this.save.state.auction, lot, price);
    if (!result.ok || !result.car) {
      this.resultText = result.reason || 'Gewinn konnte nicht verbucht werden.';
      return;
    }
    this.o.addCash(-price, `Auktion: ${lot.name} gewonnen`);
    this.save.updateAuction(result.save);
    this.save.addOwnedVehicle(lot.specId);
    this.save.setVehicleTuning(lot.specId, lot.tuning);
    this.spawnCarAtYard(result.car, true);
    this.save.save('auto');
    this.o.audio.playPickup();
    this.o.onPhoneRefresh?.();
    this.resultText = `${lot.name} gewonnen für $${price} – steht am Hof, Betrag abgebucht.`;
    this.o.bus.emit('onNotification', {
      text: `Auktion gewonnen: ${lot.name} für $${price} – Auto steht am Hof.`,
      tone: 'success',
      durationMs: 3800,
    });
  }

  private spawnCarAtYard(car: AuctionOwnedCar, announce: boolean): boolean {
    const index = this.save.state.auction.cars.length - 1;
    const angle = (Math.max(0, index) % 6) * 1.05;
    const x = AUCTION_YARD.x + Math.cos(angle) * 4.5;
    const z = AUCTION_YARD.z + Math.sin(angle) * 2.2;
    const entry = this.vehicles.spawnVehicle(car.specId, x, z, angle + Math.PI / 2, car.tuning, {
      percent: car.condition,
      mileage: car.mileage,
      papers: car.papers,
    });
    entry.physics.health = Math.max(1, Math.round(entry.physics.spec.maxHealth * (car.condition / 100)));
    if (announce) this.o.audio.playPickup();
    return true;
  }

  // ------------------------------------------------------------ Panel

  private handlePanelClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const button = target?.closest<HTMLButtonElement>('button[data-action]');
    if (!button) return;
    event.preventDefault();
    if (button.disabled) return;
    const action = button.dataset.action ?? '';
    const id = button.dataset.id ?? '';
    this.o.audio.playUiClick(960);
    switch (action) {
      case 'close':
        this.closePanel();
        return;
      case 'talk':
        this.message = AUCTION_GREETINGS[(AUCTION_GREETINGS.indexOf(this.message as typeof AUCTION_GREETINGS[number]) + 1) % AUCTION_GREETINGS.length]!;
        this.render();
        return;
      case 'start': {
        const lot = auctionLotsForDay(this.o.getDay()).find((entry) => entry.id === id);
        if (!lot) return;
        this.session = createAuctionSession(lot);
        this.resultText = '';
        this.message = `${lot.name}: Startgebot $${lot.startPrice}. Drei Bieter sind dabei.`;
        this.render();
        return;
      }
      case 'bid': {
        if (!this.session) return;
        const increment = Number.parseInt(id, 10) || AUCTION_MIN_INCREMENT;
        const amount = id === 'min' ? nextPlayerBid(this.session, increment) : nextPlayerBid(this.session, increment);
        const result = placePlayerBid(this.session, amount, this.o.getCash());
        if (!result.ok) {
          this.message = result.reason;
        } else {
          this.session = result.session;
          this.message = `Gebot $${result.session.currentBid} abgegeben.`;
          this.o.audio.playUiClick(1080);
        }
        this.render();
        return;
      }
      case 'papers': {
        const result = applyTitlePapers(this.save.state.auction, id, this.o.getCash());
        if (!result.ok) {
          this.message = result.reason;
        } else {
          this.o.addCash(-result.cost, 'Auktion: Kfz-Brief + Papiere');
          this.save.updateAuction(result.save);
          this.save.save('auto');
          this.o.audio.playPickup();
          this.message = `Kfz-Brief + Papiere geholt (−$${result.cost}) – Verkaufswert +25 %.`;
        }
        this.render();
        return;
      }
      case 'spawn': {
        const car = this.save.state.auction.cars.find((entry) => entry.uid === id);
        if (!car) return;
        if (this.spawnCarAtYard(car, false)) {
          this.message = `${car.name} steht wieder am Hof.`;
          this.o.bus.emit('onNotification', { text: `${car.name} steht am Auktionshof.`, tone: 'info', durationMs: 2400 });
        }
        this.render();
        return;
      }
      default:
        return;
    }
  }

  private render(): void {
    if (!this.panelOpen) return;
    const day = this.o.getDay();
    const cash = this.o.getCash();
    const lots = auctionLotsForDay(day);
    const session = this.session;

    const head = el('div', 'wg-auction-panel__head');
    const titles = el('div', 'wg-auction-panel__titles');
    titles.append(el('span', 'wg-auction-panel__title', AUCTION_LOCATION.label));
    titles.append(el('span', 'wg-auction-panel__sub', `Auktionator ${AUCTION_LOCATION.name} · Spieltag ${day} · nächste Angebote in ${daysUntilNextAuction(day)} Tag(en)`));
    const closeBtn = el('button', 'wg-auction-close', '✕');
    closeBtn.type = 'button';
    closeBtn.dataset.action = 'close';
    closeBtn.setAttribute('aria-label', 'Schließen');
    head.append(titles, closeBtn);

    const dialogue = el('div', 'wg-auction-dialogue');
    dialogue.append(el('span', 'wg-auction-dialogue__speaker', 'Kessler:'));
    dialogue.append(el('span', 'wg-auction-dialogue__text', `„${this.message}“`));
    const talkBtn = el('button', 'wg-auction-talk', 'Reden');
    talkBtn.type = 'button';
    talkBtn.dataset.action = 'talk';
    dialogue.append(talkBtn);

    const body = el('div', 'wg-auction-body');

    if (this.resultText) {
      body.append(el('div', 'wg-auction-result', this.resultText));
    }

    if (session) {
      body.append(this.renderSession(session, cash));
    }

    body.append(el('h3', 'wg-auction-section', `Angebote · Zyklus ${auctionCycleForDay(day) + 1} (alle 3 Spieltage 6 Autos)`));
    const list = el('div', 'wg-auction-list');
    for (const lot of lots) {
      list.append(this.renderLot(lot, session, cash));
    }
    body.append(list);

    const owned = this.save.state.auction.cars;
    body.append(el('h3', 'wg-auction-section', `Mein Hof · gewonnene Autos (${owned.length})`));
    if (owned.length === 0) {
      body.append(el('p', 'wg-auction-empty', 'Noch kein Auto ersteigert.'));
    } else {
      const ownedList = el('div', 'wg-auction-list');
      for (const car of [...owned].reverse().slice(0, 12)) {
        const row = el('div', 'wg-auction-row');
        const info = el('div', 'wg-auction-row__info');
        info.append(el('span', 'wg-auction-row__name', `${car.name} · ${car.condition} % (${car.condition > 69 ? 'gut' : car.condition > 44 ? 'gebraucht' : 'stark beschädigt'}) · ${car.mileage.toLocaleString('de-DE')} km${car.papers ? ' · Kfz-Brief' : ''}`));
        info.append(el('span', 'wg-auction-row__meta', `Gewonnen für $${car.price} · Zustand wirkt auf Leistung und Verkaufswert`));
        const btns = el('div', 'wg-auction-row__btns');
        if (!car.papers) {
          const paperBtn = el('button', 'wg-auction-btn', `Kfz-Brief ($${TITLE_PAPERS_PRICE})`);
          paperBtn.type = 'button';
          paperBtn.dataset.action = 'papers';
          paperBtn.dataset.id = car.uid;
          btns.append(paperBtn);
        }
        const spawnBtn = el('button', 'wg-auction-btn', 'An den Hof stellen');
        spawnBtn.type = 'button';
        spawnBtn.dataset.action = 'spawn';
        spawnBtn.dataset.id = car.uid;
        btns.append(spawnBtn);
        row.append(info, btns);
        ownedList.append(row);
      }
      body.append(ownedList);
    }

    const foot = el('div', 'wg-auction-foot');
    foot.append(el('span', 'wg-auction-cash', `Bargeld: $${Math.round(cash)}`));
    foot.append(el('span', 'wg-auction-foot__hint', 'Zustand, Kilometer und Tuning wirken im Fahrzeug: Leistung, Preis und Anzeige.'));
    this.panelEl.replaceChildren(head, dialogue, body, foot);
  }

  private renderLot(lot: AuctionLot, session: AuctionSession | null, cash: number): HTMLElement {
    const row = el('div', `wg-auction-row${session?.lot.id === lot.id ? ' is-active' : ''}`);
    const info = el('div', 'wg-auction-row__info');
    info.append(el('span', 'wg-auction-row__name', `${lot.name} · ${lot.classLabel}`));
    info.append(el('span', 'wg-auction-row__meta', `${lot.condition} % Zustand · ${lot.mileage.toLocaleString('de-DE')} km · ${lot.papers ? 'Kfz-Brief + Papiere' : 'ohne Brief'} · Schätzwert $${lot.estimate}`));
    const tuningBits: string[] = [];
    if (lot.tuning.engine > 0) tuningBits.push(`Motor ${lot.tuning.engine}`);
    if (lot.tuning.turbo > 0) tuningBits.push(`Turbo ${lot.tuning.turbo}`);
    if (lot.tuning.brakes > 0) tuningBits.push(`Bremsen ${lot.tuning.brakes}`);
    if (lot.tuning.tires !== 'standard') tuningBits.push('Sportreifen');
    if (lot.tuning.finish !== 'gloss') tuningBits.push(lot.tuning.finish === 'matte' ? 'Mattlack' : 'Metallic');
    info.append(el('span', 'wg-auction-row__tuning', `Tuning: ${tuningBits.length > 0 ? tuningBits.join(' · ') : 'Serie'}`));
    const btn = el('button', 'wg-auction-btn wg-auction-btn--primary', `Mitbieten ab $${lot.startPrice}`);
    btn.type = 'button';
    btn.dataset.action = 'start';
    btn.dataset.id = lot.id;
    if (session) btn.disabled = true;
    else if (cash < lot.startPrice + AUCTION_MIN_INCREMENT) {
      btn.textContent = 'Zu wenig Bargeld';
      btn.disabled = true;
    }
    row.append(info, btn);
    return row;
  }

  private renderSession(session: AuctionSession, cash: number): HTMLElement {
    const box = el('div', 'wg-auction-session');
    const lot = session.lot;
    const title = el('div', 'wg-auction-session__title', session.status === 'running' ? `Läuft: ${lot.name} · Höchstgebot $${session.currentBid} · ${Math.ceil(session.timeLeft)} s` : `Beendet: ${lot.name} · $${session.currentBid}`);
    const highestLabel = session.highest === 'player' ? 'Du' : session.highest === 'start' ? 'Startgebot' : session.rivals[Number(session.highest.replace('rival', ''))]?.name ?? 'Bieter';
    const sub = el('div', 'wg-auction-session__sub', `Höchstbieter: ${highestLabel} · Startgebot $${lot.startPrice} · dein reserviertes Gebot: $${session.playerCommitted}`);
    box.append(title, sub);

    const rivals = el('div', 'wg-auction-rivals');
    for (const rival of session.rivals) {
      const state = !rival.active ? 'ausgestiegen' : session.highest === `rival${session.rivals.indexOf(rival)}` ? 'Höchstbieter' : 'bietet mit';
      rivals.append(el('span', `wg-auction-rival${rival.active ? '' : ' is-out'}`, `${rival.name}: ${state} (Budget $${rival.budget})`));
    }
    box.append(rivals);

    if (session.status === 'running') {
      const btns = el('div', 'wg-auction-bidbtns');
      const steps: Array<[number, string]> = [
        [50, '+50'],
        [100, '+100'],
        [250, '+250'],
      ];
      for (const [increment, label] of steps) {
        const amount = nextPlayerBid(session, increment);
        const btn = el('button', 'wg-auction-btn wg-auction-btn--primary', `${label} → $${amount}`);
        btn.type = 'button';
        btn.dataset.action = 'bid';
        btn.dataset.id = String(increment);
        if (session.highest === 'player' || cash < amount) btn.disabled = true;
        btns.append(btn);
      }
      box.append(btns);
    }
    const log = el('div', 'wg-auction-log', session.log.slice(-3).join(' '));
    box.append(log);
    return box;
  }
}

/** Kleine Hilfe für die Bank-Optik (gleiche Materialfarbe, eigener Aufruf). */
function woodDarkMat(owner: AuctionSystem): THREE.MeshStandardMaterial {
  return (owner as unknown as { mat(c: number, r: number, m: number): THREE.MeshStandardMaterial }).mat(0x3a2a1c, 0.9, 0.03);
}
