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
  FENCE_CHAT_LINES,
  FENCE_GREETINGS,
  HEHLER_COUNTER,
  HEHLER_HALL,
  HEHLER_LOCATION,
  HEHLER_NPC,
  OFFER_BY_ID,
  SALE_RISK_HEAT,
  SALE_RISK_WINDOW_SEC,
  TRANSPORTER_LOOT_PRICE,
  addTransporterLoot,
  collectibleSaleOffer,
  computeCarOffer,
  inCarSaleBay,
  listSellableCollectibles,
  offerBoughtToday,
  offerOwned,
  offersForDay,
  purchaseOffer,
  recordCarSale,
  rollSaleRisk,
  sellCollectible,
  sellTransporterLoot,
  type CarOffer,
  type FenceSave,
  type OfferDef,
  type OfferId,
} from './fenceData.ts';
import './fence.css';

type VehicleEntryRef = NonNullable<VehicleManager['active']>;

type FenceTab = 'cars' | 'goods' | 'market';

type PendingAction =
  | { kind: 'car'; id: string }
  | { kind: 'collectible'; id: string }
  | { kind: 'loot' }
  | { kind: 'offer'; id: OfferId };

export interface FenceSystemOptions {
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
  getWantedLevel: () => number;
  isPaused: () => boolean;
  /** true, wenn E/AKTION anderweitig belegt ist (nicht das eigene Panel). */
  isBlocked: () => boolean;
  isInside: () => boolean;
  /** Story-Missionen: keine Hehler-Interaktion und keine Polizeimeldung. */
  isStoryActive: () => boolean;
  lowQuality: boolean;
  addCash: (delta: number, label: string) => void;
  onDialogueBlocking: (open: boolean) => void;
  /** Effekt eines Schwarzmarkt-Artikels anwenden; liefert die Meldung oder null. */
  onOfferEffect: (id: OfferId) => string | null;
  getFlatTireCount: () => number;
  /** Polizeimeldung nach einem Verkauf (kein Auto-Escape, Spieler muss selbst wegfahren). */
  reportPoliceSale: () => void;
  onPhoneRefresh?: () => void;
}

export interface FenceDebugState {
  panelOpen: boolean;
  tab: FenceTab;
  near: boolean;
  message: string;
  day: number;
  cash: number;
  wantedLevel: number;
  offers: Array<{
    id: OfferId;
    name: string;
    price: number;
    boughtToday: boolean;
    owned: boolean;
    available: boolean;
  }>;
  vehicles: Array<{
    id: string;
    name: string;
    conditionPct: number;
    conditionLabel: string;
    wantedLabel: string;
    price: number;
  }>;
  sellableCollectibles: number;
  transporterLoot: number;
  riskWindowLeft: number;
  save: FenceSave;
  location: typeof HEHLER_LOCATION;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Hehlerwerkstatt im Hinterhof Eisenkai (v6.7):
 * - begehbare Halle mit Theke und Hehler (Dialogzeilen)
 * - Ankauf gestohlener Autos aus der Halle/Abstellfläche mit Angebot und Bestätigung
 * - Verkauf von Sammelobjekten und Transporter-Beute (Verkaufskosten klar angezeigt)
 * - Schwarzmarkt mit 2–3 wechselnden Angeboten pro Spieltag
 * - kleines Risiko einer Polizeimeldung direkt nach einem Verkauf
 */
export class FenceSystem {
  private readonly o: FenceSystemOptions;
  private readonly vehicles: VehicleManager;
  private readonly save: SaveManager;
  private readonly player: PlayerModule;
  private readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private npc: THREE.Group | null = null;
  private npcBaseY = 0;
  private elapsed = 0;

  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private panelOpen = false;
  private tab: FenceTab = 'cars';
  private pending: PendingAction | null = null;
  private message = FENCE_GREETINGS[0]!;
  private chatIndex = 0;
  private near = false;
  private lastHintText = '';
  private riskWindowLeft = 0;
  private disposed = false;
  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(options: FenceSystemOptions) {
    this.o = options;
    this.vehicles = options.vehicles;
    this.save = options.save;
    this.player = options.player;

    this.buildWorkshop();
    options.scene.add(this.group);

    this.hintEl = el('button', 'wg-fence-hint', 'E / AKTION: Hehler an der Theke');
    this.hintEl.type = 'button';
    this.hintEl.dataset.wgFenceHint = 'true';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      this.openPanel();
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = el('div', 'wg-fence-panel');
    this.panelEl.dataset.wgFencePanel = 'true';
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.setAttribute('aria-label', HEHLER_LOCATION.label);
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

  // ------------------------------------------------------------ Öffentliche Steuerung

  syncFromSave(): void {
    if (this.disposed) return;
    this.closePanel();
    this.pending = null;
    this.message = FENCE_GREETINGS[0]!;
    this.riskWindowLeft = 0;
  }

  openPanel(): void {
    if (this.disposed || this.panelOpen) return;
    if (this.o.isInside() || this.o.isPaused() || this.o.isStoryActive()) return;
    if (this.vehicles.active) return;
    const pos = this.player.controller.position;
    if (Math.hypot(pos.x - HEHLER_LOCATION.interactX, pos.z - HEHLER_LOCATION.interactZ) > HEHLER_LOCATION.interactRadius + 1.5) {
      return;
    }
    this.panelOpen = true;
    this.pending = null;
    this.tab = 'cars';
    const day = this.o.getDay();
    this.message = FENCE_GREETINGS[day % FENCE_GREETINGS.length]!;
    this.hintEl.hidden = true;
    this.panelEl.hidden = false;
    this.o.onDialogueBlocking(true);
    this.o.audio.playUiClick(760);
    this.render();
  }

  closePanel(): void {
    if (!this.panelOpen) return;
    this.panelOpen = false;
    this.pending = null;
    this.panelEl.hidden = true;
    this.panelEl.replaceChildren();
    this.o.onDialogueBlocking(false);
  }

  setTab(tab: FenceTab): void {
    if (this.tab === tab) return;
    this.tab = tab;
    this.pending = null;
    if (this.panelOpen) this.render();
  }

  /** Wird gerufen, wenn der Transporter-Überfall einen Geldkoffer abliefert (Hook in CityLife). */
  addTransporterLoot(): void {
    this.save.updateFence(addTransporterLoot(this.save.state.fence));
  }

  getDebugState(): FenceDebugState {
    const day = this.o.getDay();
    const fence = this.save.state.fence;
    const offers = offersForDay(day).map((offer) => {
      const boughtToday = offerBoughtToday(fence, offer.id, day);
      const owned = offer.oneTime && offerOwned(fence, offer.id);
      const flatTires = this.o.getFlatTireCount();
      const available =
        !boughtToday && !owned && !(offer.id === 'spareTires' && flatTires <= 0) && this.player.controller.cash >= offer.price;
      return { id: offer.id, name: offer.name, price: offer.price, boughtToday, owned, available };
    });
    const vehicles = this.vehicles.vehicles
      .filter((entry) => entry !== this.vehicles.active && !entry.physics.destroyed && inCarSaleBay(entry.physics.x, entry.physics.z))
      .map((entry) => ({
        id: entry.id,
        name: entry.physics.spec.name,
        ...this.offerFor(entry),
      }));
    const sellable = listSellableCollectibles(fence, this.save.state.collections).length;
    return {
      panelOpen: this.panelOpen,
      tab: this.tab,
      near: this.near,
      message: this.message,
      day,
      cash: this.player.controller.cash,
      wantedLevel: this.o.getWantedLevel(),
      offers,
      vehicles,
      sellableCollectibles: sellable,
      transporterLoot: fence.transporterLoot,
      riskWindowLeft: this.riskWindowLeft,
      save: { ...fence },
      location: HEHLER_LOCATION,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.o.world.colliders.removeByOwner('hehler');
    this.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
  }

  // ------------------------------------------------------------ 3D-Werkstatt

  private buildWorkshop(): void {
    const baseY = this.o.world.getGroundHeight(HEHLER_LOCATION.x, HEHLER_LOCATION.z);
    this.npcBaseY = baseY;
    this.group.name = 'Hehlerwerkstatt';
    const wallMat = this.mat(0x5f5a52, 0.92, 0.05);
    const wallDark = this.mat(0x403c37, 0.95, 0.05);
    const roofMat = this.mat(0x343a40, 0.55, 0.35);
    const floorMat = this.mat(0x3d3f42, 0.95, 0.02);
    const woodMat = this.mat(0x5b3d26, 0.85, 0.04);
    const woodLight = this.mat(0x8a6542, 0.8, 0.04);
    const metalMat = this.mat(0x6d757d, 0.5, 0.55);
    const accentMat = this.emissiveMat(0x5cffa8, 1.4);

    const cx = (HEHLER_HALL.x0 + HEHLER_HALL.x1) / 2;
    const cz = (HEHLER_HALL.z0 + HEHLER_HALL.z1) / 2;
    const w = HEHLER_HALL.x1 - HEHLER_HALL.x0;
    const d = HEHLER_HALL.z1 - HEHLER_HALL.z0;
    const h = HEHLER_HALL.height;
    const t = 0.3;

    // Bodenplatte
    this.addBox(w, 0.08, d, cx, baseY + 0.06, cz, floorMat);

    // Wände: West, Ost, Nord; Südwand mit 6 m Toröffnung.
    this.addBox(t, h, d, HEHLER_HALL.x0 + t / 2, baseY + h / 2, cz, wallMat);
    this.addBox(t, h, d, HEHLER_HALL.x1 - t / 2, baseY + h / 2, cz, wallMat);
    this.addBox(w, h, t, cx, baseY + h / 2, HEHLER_HALL.z1 - t / 2, wallMat);
    const southZ = HEHLER_HALL.z0 + t / 2;
    const leftW = HEHLER_HALL.doorX0 - HEHLER_HALL.x0;
    const rightW = HEHLER_HALL.x1 - HEHLER_HALL.doorX1;
    this.addBox(leftW, h, t, HEHLER_HALL.x0 + leftW / 2, baseY + h / 2, southZ, wallMat);
    this.addBox(rightW, h, t, HEHLER_HALL.doorX1 + rightW / 2, baseY + h / 2, southZ, wallMat);
    // Torsturz (nur Optik, keine Kollision – Autos fahren durch).
    this.addBox(HEHLER_HALL.doorX1 - HEHLER_HALL.doorX0, 0.8, t, cx, baseY + h - 0.4, southZ, wallDark);
    // Dach
    this.addBox(w + 0.6, 0.24, d + 0.6, cx, baseY + h + 0.12, cz, roofMat);
    // Sockelstreifen
    this.addBox(t + 0.06, 0.35, d, HEHLER_HALL.x0 + t / 2, baseY + 0.175, cz, wallDark);

    // Kollision: Wände + Theke (Fahrzeuge und Spieler).
    this.collider(HEHLER_HALL.x0, HEHLER_HALL.x0 + t, HEHLER_HALL.z0, HEHLER_HALL.z1, baseY, h);
    this.collider(HEHLER_HALL.x1 - t, HEHLER_HALL.x1, HEHLER_HALL.z0, HEHLER_HALL.z1, baseY, h);
    this.collider(HEHLER_HALL.x0, HEHLER_HALL.x1, HEHLER_HALL.z1 - t, HEHLER_HALL.z1, baseY, h);
    this.collider(HEHLER_HALL.x0, HEHLER_HALL.doorX0, HEHLER_HALL.z0, HEHLER_HALL.z0 + t, baseY, h);
    this.collider(HEHLER_HALL.doorX1, HEHLER_HALL.x1, HEHLER_HALL.z0, HEHLER_HALL.z0 + t, baseY, h);

    // Theke
    const cw = HEHLER_COUNTER.x1 - HEHLER_COUNTER.x0;
    const cd = HEHLER_COUNTER.z1 - HEHLER_COUNTER.z0;
    const ccx = (HEHLER_COUNTER.x0 + HEHLER_COUNTER.x1) / 2;
    const ccz = (HEHLER_COUNTER.z0 + HEHLER_COUNTER.z1) / 2;
    this.addBox(cw, HEHLER_COUNTER.height, cd, ccx, baseY + HEHLER_COUNTER.height / 2, ccz, woodMat);
    this.addBox(cw + 0.25, 0.09, cd + 0.25, ccx, baseY + HEHLER_COUNTER.height + 0.045, ccz, woodLight);
    this.collider(HEHLER_COUNTER.x0, HEHLER_COUNTER.x1, HEHLER_COUNTER.z0, HEHLER_COUNTER.z1, baseY, HEHLER_COUNTER.height);

    // Kisten und Fässer als Deko (nicht im Weg)
    this.addBox(1.1, 0.9, 1.1, HEHLER_HALL.x0 + 1.4, baseY + 0.45, HEHLER_HALL.z1 - 1.4, woodMat);
    this.addBox(0.9, 0.7, 0.9, HEHLER_HALL.x0 + 1.3, baseY + 1.25, HEHLER_HALL.z1 - 1.3, woodLight);
    this.addBox(1.0, 0.8, 1.0, HEHLER_HALL.x1 - 1.4, baseY + 0.4, HEHLER_HALL.z1 - 1.4, woodMat);
    this.addCylinder(0.42, 0.95, HEHLER_HALL.x1 - 1.4, baseY + 0.475, HEHLER_HALL.z0 + 1.2, metalMat);
    this.addCylinder(0.42, 0.95, HEHLER_HALL.x1 - 2.4, baseY + 0.475, HEHLER_HALL.z0 + 1.2, metalMat);
    // Reifenstapel neben der Einfahrt (nur Optik)
    for (let i = 0; i < 3; i += 1) {
      const tire = this.addCylinder(0.36, 0.24, -195.4, baseY + 0.16 + i * 0.26, 190.6, this.mat(0x1b1d20, 0.9, 0.05));
      tire.rotation.x = Math.PI / 2;
    }

    // Schild über dem Tor (leuchtet grün)
    this.addBox(2.8, 0.5, 0.12, cx, baseY + h - 0.95, HEHLER_HALL.z0 - 0.1, accentMat);
    const signLight = new THREE.PointLight(0x5cffa8, 6, 12, 2);
    signLight.position.set(cx, baseY + h - 0.9, HEHLER_HALL.z0 - 0.8);
    this.group.add(signLight);

    // Warmes Hallenlicht
    const lamp = new THREE.PointLight(0xffc27a, 12, 20, 2);
    lamp.position.set(cx, baseY + h - 0.8, cz);
    this.group.add(lamp);
    this.addBox(0.5, 0.08, 0.5, cx, baseY + h - 0.5, cz, accentMat);

    // Hehler hinter der Theke
    this.npc = this.makeFenceNpc();
    this.npc.position.set(HEHLER_NPC.x, baseY, HEHLER_NPC.z);
    this.npc.rotation.y = Math.PI;
    this.group.add(this.npc);

    // Bodenmarkierung vor dem Hof (Orientierung)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 1.75, 28),
      new THREE.MeshBasicMaterial({ color: 0x5cffa8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.geometries.push(ring.geometry);
    this.materials.push(ring.material as THREE.Material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(HEHLER_LOCATION.x, baseY + 0.04, 189.5);
    this.group.add(ring);
  }

  private makeFenceNpc(): THREE.Group {
    const npc = new THREE.Group();
    npc.name = 'HehlerSchraube';
    const coat = this.mat(0x2f3b2f, 0.9, 0.05);
    const shirt = this.mat(0x1f2327, 0.9, 0.05);
    const skin = this.mat(0xc79b72, 0.85, 0.02);
    const cap = this.mat(0x22262b, 0.9, 0.05);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      this.geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      npc.add(mesh);
      return mesh;
    };
    add(new THREE.BoxGeometry(0.22, 0.82, 0.24), shirt, -0.14, 0.41, 0);
    add(new THREE.BoxGeometry(0.22, 0.82, 0.24), shirt, 0.14, 0.41, 0);
    add(new THREE.BoxGeometry(0.58, 0.78, 0.34), coat, 0, 1.16, 0);
    add(new THREE.BoxGeometry(0.18, 0.66, 0.2), coat, -0.38, 1.18, 0);
    add(new THREE.BoxGeometry(0.18, 0.66, 0.2), coat, 0.38, 1.18, 0);
    add(new THREE.SphereGeometry(0.21, 14, 12), skin, 0, 1.75, 0);
    add(new THREE.CylinderGeometry(0.23, 0.23, 0.12, 14), cap, 0, 1.95, 0);
    add(new THREE.BoxGeometry(0.3, 0.05, 0.22), cap, 0, 1.9, 0.2);
    // Goldene Kette als Erkennungszeichen
    const chain = add(new THREE.TorusGeometry(0.13, 0.025, 6, 14), this.emissiveMat(0xffc857, 0.9), 0, 1.46, 0.18);
    chain.rotation.x = Math.PI / 2.4;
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

  private addBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
  ): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(w, h, d);
    this.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private addCylinder(
    radius: number,
    height: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
  ): THREE.Mesh {
    const geometry = new THREE.CylinderGeometry(radius, radius, height, 14);
    this.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private collider(x0: number, x1: number, z0: number, z1: number, baseY: number, height: number): void {
    this.o.world.colliders.add(
      { minX: x0, maxX: x1, minY: baseY, maxY: baseY + height, minZ: z0, maxZ: z1 },
      'building',
      'hehler',
    );
  }

  // ------------------------------------------------------------ Frame-Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;
    if (this.riskWindowLeft > 0) this.riskWindowLeft = Math.max(0, this.riskWindowLeft - step);
    if (this.npc) {
      this.npc.position.y = this.npcBaseY + Math.sin(this.elapsed * 1.35) * 0.018;
    }

    const story = this.o.isStoryActive();
    if (story && this.panelOpen) this.closePanel();

    if (this.panelOpen) {
      this.near = false;
      this.hintEl.hidden = true;
      const active = this.vehicles.active;
      const pos = this.player.controller.position;
      const far = Math.hypot(pos.x - HEHLER_LOCATION.interactX, pos.z - HEHLER_LOCATION.interactZ) > 8;
      if (story || this.o.isInside() || active || far) this.closePanel();
      return;
    }

    const inactive = this.o.isPaused() || this.o.isBlocked() || story || this.o.isInside() || this.vehicles.active !== null;
    let near = false;
    if (!inactive) {
      const pos = this.player.controller.position;
      near =
        Math.hypot(pos.x - HEHLER_LOCATION.interactX, pos.z - HEHLER_LOCATION.interactZ) <= HEHLER_LOCATION.interactRadius;
    }
    this.near = near;
    if (near) {
      this.showHint();
      if (this.o.input.wasPressed('interact')) this.openPanel();
    } else {
      this.hintEl.hidden = true;
    }
  }

  private showHint(): void {
    const text = 'E / AKTION: Hehler an der Theke';
    if (text !== this.lastHintText) {
      this.lastHintText = text;
      this.hintEl.textContent = text;
    }
    this.hintEl.hidden = false;
  }

  // ------------------------------------------------------------ Panel

  private handlePanelClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const button = target?.closest<HTMLButtonElement>('button[data-action]');
    if (!button) return;
    event.preventDefault();
    const action = button.dataset.action ?? '';
    const id = button.dataset.id ?? '';
    this.o.audio.playUiClick(960);
    switch (action) {
      case 'close':
        this.closePanel();
        return;
      case 'tab':
        if (id === 'cars' || id === 'goods' || id === 'market') this.setTab(id);
        return;
      case 'talk': {
        const lines = FENCE_CHAT_LINES;
        this.message = lines[this.chatIndex % lines.length]!;
        this.chatIndex += 1;
        this.render();
        return;
      }
      case 'check-car':
        this.pending = { kind: 'car', id };
        this.render();
        return;
      case 'check-collectible':
        this.pending = { kind: 'collectible', id };
        this.render();
        return;
      case 'check-loot':
        this.pending = { kind: 'loot' };
        this.render();
        return;
      case 'check-offer': {
        const offerId = id as OfferId;
        if (offerId in OFFER_BY_ID) this.pending = { kind: 'offer', id: offerId };
        this.render();
        return;
      }
      case 'cancel':
        this.pending = null;
        this.render();
        return;
      case 'confirm':
        this.confirmPending();
        return;
      default:
        return;
    }
  }

  private confirmPending(): void {
    const pending = this.pending;
    if (!pending) return;
    if (pending.kind === 'car') this.sellCar(pending.id);
    else if (pending.kind === 'collectible') this.sellCollectibleItem(pending.id);
    else if (pending.kind === 'loot') this.sellLoot();
    else this.buyOfferItem(pending.id);
    if (this.panelOpen) this.render();
  }

  private offerFor(entry: VehicleEntryRef): CarOffer {
    const spec = entry.physics.spec;
    const statsSum = spec.stats.speed + spec.stats.acceleration + spec.stats.handling;
    return computeCarOffer({
      maxHealth: spec.maxHealth,
      health: entry.physics.health,
      wantedLevel: this.o.getWantedLevel(),
      statsSum,
      cleanTitle: this.save.state.fence.cleanTitle,
      papers: entry.condition?.papers === true,
    });
  }

  private sellCar(vehicleId: string): void {
    this.pending = null;
    const entry = this.vehicles.vehicles.find((candidate) => candidate.id === vehicleId);
    if (!entry || entry.physics.destroyed || entry === this.vehicles.active) {
      this.message = 'Das Auto steht nicht mehr in der Halle.';
      return;
    }
    if (!inCarSaleBay(entry.physics.x, entry.physics.z)) {
      this.message = 'Stell das Auto zuerst in die Halle oder auf den Vorplatz.';
      return;
    }
    const offer = this.offerFor(entry);
    const spec = entry.physics.spec;
    const usedTitle = offer.titleFactor > 1 && entry.condition?.papers !== true;
    this.vehicles.despawnVehicle(entry);
    this.save.updateFence(recordCarSale(this.save.state.fence, offer.price, usedTitle));
    this.o.addCash(offer.price, `Hehler: ${spec.name} verkauft`);
    this.save.save('auto');
    this.o.audio.playPickup();
    this.o.onPhoneRefresh?.();
    this.message = `${spec.name} verkauft: +$${offer.price} (Zustand ${offer.conditionPct} %, ${offer.wantedLabel}).`;
    this.afterSale(`Auto verkauft: +$${offer.price}`);
  }

  private sellCollectibleItem(itemId: string): void {
    this.pending = null;
    const offer = collectibleSaleOffer(this.save.state.fence, this.save.state.collections, itemId);
    const result = sellCollectible(this.save.state.fence, this.save.state.collections, itemId);
    if (!result.ok || !offer) {
      this.message = result.reason || 'Verkauf nicht möglich.';
      return;
    }
    this.save.updateFence(result.save);
    this.save.setCollections(result.collections);
    this.o.addCash(result.price, `Hehler: ${offer.name} verkauft`);
    this.save.save('auto');
    this.o.audio.playPickup();
    this.o.onPhoneRefresh?.();
    this.message = `${offer.name} verkauft: +$${result.price}. Verkaufskosten: ${offer.costLabel}`;
    this.afterSale(`${offer.name} verkauft: +$${result.price}`);
  }

  private sellLoot(): void {
    this.pending = null;
    const result = sellTransporterLoot(this.save.state.fence);
    if (!result.ok) {
      this.message = result.reason;
      return;
    }
    this.save.updateFence(result.save);
    this.o.addCash(result.price, 'Hehler: Geldkoffer verkauft');
    this.save.save('auto');
    this.o.audio.playPickup();
    this.o.onPhoneRefresh?.();
    this.message = `Geldkoffer verkauft: +$${result.price}. Noch ${result.save.transporterLoot} im Bestand.`;
    this.afterSale(`Geldkoffer verkauft: +$${result.price}`);
  }

  private buyOfferItem(id: OfferId): void {
    this.pending = null;
    const day = this.o.getDay();
    const def = OFFER_BY_ID[id];
    if (!def) return;
    const result = purchaseOffer(this.save.state.fence, id, day, this.player.controller.cash, {
      flatTires: this.o.getFlatTireCount(),
    });
    if (!result.ok) {
      this.message = result.reason;
      return;
    }
    this.o.addCash(-result.cost, `Hehler: ${def.name} gekauft`);
    this.save.updateFence(result.save);
    const effectMessage = this.o.onOfferEffect(id) ?? def.effectLabel;
    this.save.save('auto');
    this.o.audio.playPickup();
    this.o.onPhoneRefresh?.();
    this.message = `${def.name} gekauft (−$${result.cost}): ${effectMessage}.`;
    this.o.bus.emit('onNotification', {
      text: `${def.name} gekauft: ${effectMessage}`,
      tone: 'success',
      durationMs: 3200,
    });
  }

  /** Kleine Chance auf eine Polizeimeldung direkt nach dem Verkauf (nie in Story-Missionen). */
  private afterSale(summary: string): void {
    if (this.o.isStoryActive()) {
      this.o.bus.emit('onNotification', { text: summary, tone: 'success', durationMs: 2600 });
      return;
    }
    this.riskWindowLeft = SALE_RISK_WINDOW_SEC;
    const triggered = rollSaleRisk(Math.random, this.save.state.fence.hasLockpick);
    if (!triggered) {
      this.o.bus.emit('onNotification', { text: summary, tone: 'success', durationMs: 2600 });
      return;
    }
    this.o.reportPoliceSale();
    this.o.audio.playWantedAlert(Math.max(1, this.o.getWantedLevel()));
    this.message += ` Polizeimeldung (${SALE_RISK_HEAT} Hitze)! Verschwinde, bevor sie dich finden.`;
    this.o.bus.emit('onNotification', {
      text: 'Polizeimeldung nach dem Verkauf! Fahr weg, bevor sie dich finden.',
      tone: 'danger',
      durationMs: 4600,
    });
  }

  // ------------------------------------------------------------ Panel-Aufbau

  private render(): void {
    if (!this.panelOpen) return;
    const cash = this.player.controller.cash;
    const day = this.o.getDay();

    const head = el('div', 'wg-fence-panel__head');
    const titles = el('div', 'wg-fence-panel__titles');
    titles.append(el('span', 'wg-fence-panel__title', HEHLER_LOCATION.label));
    titles.append(el('span', 'wg-fence-panel__sub', `Hehler „${HEHLER_LOCATION.name}“ · Theke in der Werkstatt`));
    const closeBtn = el('button', 'wg-fence-close', '✕');
    closeBtn.type = 'button';
    closeBtn.dataset.action = 'close';
    closeBtn.setAttribute('aria-label', 'Schließen');
    head.append(titles, closeBtn);

    const dialogue = el('div', 'wg-fence-dialogue');
    dialogue.append(el('span', 'wg-fence-dialogue__speaker', `${HEHLER_LOCATION.name}:`));
    dialogue.append(el('span', 'wg-fence-dialogue__text', `„${this.message}“`));
    const talkBtn = el('button', 'wg-fence-talk', 'Reden');
    talkBtn.type = 'button';
    talkBtn.dataset.action = 'talk';
    dialogue.append(talkBtn);

    const tabs = el('div', 'wg-fence-tabs');
    const tabDefs: Array<[FenceTab, string]> = [
      ['cars', 'Autos'],
      ['goods', 'Waren'],
      ['market', 'Schwarzmarkt'],
    ];
    for (const [id, label] of tabDefs) {
      const btn = el('button', `wg-fence-tab${this.tab === id ? ' is-active' : ''}`, label);
      btn.type = 'button';
      btn.dataset.action = 'tab';
      btn.dataset.id = id;
      tabs.append(btn);
    }

    const body = el('div', 'wg-fence-body');
    if (this.pending) body.append(this.renderConfirm(day));
    if (this.tab === 'cars') this.fillCars(body);
    else if (this.tab === 'goods') this.fillGoods(body);
    else this.fillMarket(body, day);

    const foot = el('div', 'wg-fence-foot');
    foot.append(el('span', 'wg-fence-cash', `Bargeld: $${Math.round(cash)}`));
    foot.append(el('span', 'wg-fence-foot__hint', 'Nach jedem Verkauf kann die Polizei gerufen werden – fahr danach weg.'));

    this.panelEl.replaceChildren(head, dialogue, tabs, body, foot);
  }

  private renderConfirm(_day: number): HTMLElement {
    const pending = this.pending;
    const box = el('div', 'wg-fence-confirm');
    const text = el('div', 'wg-fence-confirm__text');
    let title = 'Bestätigen?';
    let detail = '';
    let cost = '';
    if (pending?.kind === 'car') {
      const entry = this.vehicles.vehicles.find((candidate) => candidate.id === pending.id);
      if (!entry || entry.physics.destroyed || entry === this.vehicles.active) {
        this.pending = null;
        return box;
      }
      const offer = this.offerFor(entry);
      title = `${entry.physics.spec.name} verkaufen: +$${offer.price}`;
      detail = offer.breakdown.join(' · ');
      cost = `Zustand ${offer.conditionPct} % (${offer.conditionLabel}) · ${offer.wantedLabel}`;
    } else if (pending?.kind === 'collectible') {
      const offer = collectibleSaleOffer(this.save.state.fence, this.save.state.collections, pending.id);
      if (!offer) {
        this.pending = null;
        return box;
      }
      title = `${offer.name} verkaufen: +$${offer.price}`;
      detail = `Verkauf kostet: ${offer.costLabel}`;
      cost = `Gruppe „${offer.groupName}“: ${offer.groupFound}/${offer.groupTotal} gefunden`;
    } else if (pending?.kind === 'loot') {
      title = `Geldkoffer verkaufen: +$${TRANSPORTER_LOOT_PRICE}`;
      detail = `Transporter-Beute im Bestand: ${this.save.state.fence.transporterLoot}`;
      cost = 'Keine Sammlung betroffen.';
    } else if (pending?.kind === 'offer') {
      const def = OFFER_BY_ID[pending.id];
      title = `${def.name} kaufen: −$${def.price}`;
      detail = def.description;
      cost = 'Kauf ist bestätigt sofort wirksam.';
    }
    const titleEl = el('div', 'wg-fence-confirm__title', title);
    const detailEl = el('div', 'wg-fence-confirm__detail', detail);
    const costEl = el('div', 'wg-fence-confirm__cost', cost);
    text.append(titleEl, detailEl, costEl);
    const buttons = el('div', 'wg-fence-confirm__buttons');
    const yes = el('button', 'wg-fence-btn wg-fence-btn--primary', 'Bestätigen');
    yes.type = 'button';
    yes.dataset.action = 'confirm';
    const no = el('button', 'wg-fence-btn', 'Abbrechen');
    no.type = 'button';
    no.dataset.action = 'cancel';
    buttons.append(yes, no);
    box.append(text, buttons);
    return box;
  }

  private fillCars(body: HTMLElement): void {
    const entries = this.vehicles.vehicles.filter(
      (entry) => entry !== this.vehicles.active && !entry.physics.destroyed && inCarSaleBay(entry.physics.x, entry.physics.z),
    );
    body.append(
      el(
        'p',
        'wg-fence-note',
        'Fahre ein Auto in die Halle oder stell es auf den Vorplatz, steig aus und sprich mit Schraube. Bessere Preise bei wenig Schaden und ohne Fahndung.',
      ),
    );
    if (entries.length === 0) {
      body.append(el('p', 'wg-fence-empty', 'Kein Fahrzeug in der Halle oder auf dem Vorplatz.'));
      return;
    }
    const list = el('div', 'wg-fence-list');
    for (const entry of entries) {
      const offer = this.offerFor(entry);
      const row = el('div', 'wg-fence-row');
      const info = el('div', 'wg-fence-row__info');
      info.append(el('span', 'wg-fence-row__name', entry.physics.spec.name));
      info.append(
        el(
          'span',
          'wg-fence-row__meta',
          `Zustand ${offer.conditionPct} % (${offer.conditionLabel}) · ${offer.wantedLabel} · Angebot: $${offer.price}`,
        ),
      );
      const btn = el('button', 'wg-fence-btn wg-fence-btn--primary', 'Angebot prüfen');
      btn.type = 'button';
      btn.dataset.action = 'check-car';
      btn.dataset.id = entry.id;
      row.append(info, btn);
      list.append(row);
    }
    body.append(list);
  }

  private fillGoods(body: HTMLElement): void {
    const fence = this.save.state.fence;
    body.append(el('h3', 'wg-fence-section', 'Transporter-Beute'));
    if (fence.transporterLoot > 0) {
      const row = el('div', 'wg-fence-row');
      const info = el('div', 'wg-fence-row__info');
      info.append(el('span', 'wg-fence-row__name', `Geldkoffer (Transporter-Beute) × ${fence.transporterLoot}`));
      info.append(el('span', 'wg-fence-row__meta', `Preis: $${TRANSPORTER_LOOT_PRICE} pro Koffer · keine Sammlung betroffen`));
      const btn = el('button', 'wg-fence-btn wg-fence-btn--primary', 'Verkaufen');
      btn.type = 'button';
      btn.dataset.action = 'check-loot';
      row.append(info, btn);
      body.append(row);
    } else {
      body.append(el('p', 'wg-fence-empty', 'Keine Transporter-Beute im Bestand. Überfalle den Geldtransporter und liefere den Koffer ab.'));
    }

    body.append(el('h3', 'wg-fence-section', 'Sammelobjekte'));
    const offers = listSellableCollectibles(fence, this.save.state.collections);
    if (offers.length === 0) {
      body.append(el('p', 'wg-fence-empty', 'Keine Sammelobjekte zum Verkaufen (oder noch keine gefunden).'));
      return;
    }
    body.append(
      el(
        'p',
        'wg-fence-note',
        'Der Verkauf entfernt das Objekt dauerhaft aus deiner Sammlung. Was der Verkauf kostet, steht bei jedem Eintrag.',
      ),
    );
    const list = el('div', 'wg-fence-list');
    for (const offer of offers) {
      const row = el('div', 'wg-fence-row');
      const info = el('div', 'wg-fence-row__info');
      info.append(el('span', 'wg-fence-row__name', `${offer.name} · +$${offer.price}`));
      info.append(el('span', 'wg-fence-row__meta', `${offer.place}`));
      info.append(el('span', 'wg-fence-row__cost', `Verkauf kostet: ${offer.costLabel}`));
      const btn = el('button', 'wg-fence-btn wg-fence-btn--primary', 'Verkaufen');
      btn.type = 'button';
      btn.dataset.action = 'check-collectible';
      btn.dataset.id = offer.itemId;
      row.append(info, btn);
      list.append(row);
    }
    body.append(list);
  }

  private fillMarket(body: HTMLElement, day: number): void {
    const fence = this.save.state.fence;
    const flatTires = this.o.getFlatTireCount();
    body.append(
      el('p', 'wg-fence-note', `Angebote an Spieltag ${day} – jeden Tag wechseln 2 bis 3 Artikel. Jeder Artikel höchstens einmal pro Tag.`),
    );
    const list = el('div', 'wg-fence-list');
    for (const offer of offersForDay(day)) {
      list.append(this.marketRow(offer, fence, day, flatTires));
    }
    body.append(list);
  }

  private marketRow(offer: OfferDef, fence: FenceSave, day: number, flatTires: number): HTMLElement {
    const row = el('div', 'wg-fence-row');
    const info = el('div', 'wg-fence-row__info');
    info.append(el('span', 'wg-fence-row__name', `${offer.name} · $${offer.price}`));
    info.append(el('span', 'wg-fence-row__meta', offer.description));
    const bought = offerBoughtToday(fence, offer.id, day);
    const owned = offer.oneTime && offerOwned(fence, offer.id);
    let label = 'Kaufen';
    let disabled = false;
    if (owned) {
      label = 'Im Besitz';
      disabled = true;
    } else if (bought) {
      label = 'Heute gekauft';
      disabled = true;
    } else if (offer.id === 'spareTires' && flatTires <= 0) {
      label = 'Keine platten Reifen';
      disabled = true;
    } else if (this.player.controller.cash < offer.price) {
      label = 'Zu wenig Bargeld';
      disabled = true;
    }
    const btn = el('button', `wg-fence-btn${disabled ? '' : ' wg-fence-btn--primary'}`, label);
    btn.type = 'button';
    if (disabled) {
      btn.disabled = true;
    } else {
      btn.dataset.action = 'check-offer';
      btn.dataset.id = offer.id;
    }
    row.append(info, btn);
    return row;
  }
}
