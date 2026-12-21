import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WeaponId, WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { enableBloom } from '../gfx/Materials';
import type { PlayerModule } from '../player/PlayerModule';
import { WEAPONS } from '../player/playerConfig';
import type { EquipmentId, WeaponUpgradeId } from '../player/equipment';
import type { PoliceSystem } from '../police';
import { starsForHeat } from '../police/wanted';
import type { SaveManager } from '../save/SaveManager';
import type { Minimap } from '../ui/Minimap';
import type { VehicleManager } from '../vehicle/VehicleManager';
import { describeTuning, sanitizeTuning, type VehicleTuning } from '../vehicle/tuning';
import type { VfxSystem } from '../vfx/VfxSystem';
import type { World } from '../world';
import {
  WORKSHOP_CATEGORIES,
  WORKSHOP_TIPS,
  evaluateWorkshopAction,
  getWorkshopActions,
  workshopEffectText,
  type WorkshopAction,
  type WorkshopCategoryId,
  type WorkshopContext,
  type WorkshopEffect,
} from './workshopData';
import { WorkshopPreview } from './WorkshopPreview';
import { getVehicleSpec } from '../vehicle/vehicleData';
import {
  SHOPS,
  SHOP_BY_ID,
  evaluatePurchase,
  getShopOptions,
  type PurchaseEffect,
  type ShopContext,
  type ShopDef,
  type ShopId,
  type ShopOption,
  type ShopOptionId,
} from './shopData';
import './shops.css';

type VehicleEntryRef = NonNullable<VehicleManager['active']>;

export interface ShopsOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  vfx: VfxSystem;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  world: World;
  minimap: Minimap;
  root: HTMLElement;
  /**
   * true = die Läden sind jetzt begehbare Gebäude (Türen + Theke in Interiors.ts).
   * Dann entfallen die alten Außen-Marker; die Panels öffnen über openShop() an der Theke.
   */
  doorMode?: boolean;
  /** Aktiver Rabatt in Prozent aus Tagesaufgaben (v9.0, 0 = keiner). */
  getDiscountPct?: () => number;
  /** Öffnet die Waffenkammer aus dem Waffenladen-Panel (ab v9.12). */
  openArmory?: (shopId: ShopId) => void;
  /** true, solange die Waffenkammer offen ist (Tasten gehen an sie). */
  isArmoryOpen?: () => boolean;
}

interface ShopMarker {
  def: ShopDef;
  group: THREE.Group;
  ring: THREE.Mesh;
  phase: number;
}

/** Maximaler Abstand, in dem ein Auto zu Fuß für die Werkstatt zählt. */
const NEAR_VEHICLE_RANGE = 8;
/** Panel schließt automatisch, wenn man sich so weit vom Ort entfernt. */
const PANEL_CLOSE_MARGIN = 5;

function shopTxLabel(optionId: ShopOptionId): string {
  switch (optionId) {
    case 'repair':
      return 'Werkstatt: Reparatur';
    case 'repaint':
      return 'Werkstatt: Umlackieren';
    case 'ammo':
      return 'Waffenladen: Munition';
    case 'buySmg':
      return 'Waffenladen: Vesper MK-2';
    case 'buyShotgun':
      return 'Waffenladen: Bellwether 12';
    case 'eat':
      return 'Imbiss: Hotdog';
    default:
      if (optionId.startsWith('equip:')) return 'Waffenladen: Ausrüstung';
      if (optionId.startsWith('repair:') || optionId.startsWith('renew:')) return 'Waffenladen: Schutzweste';
      if (optionId.startsWith('upgrade:')) return 'Waffenladen: Upgrade';
      if (optionId.startsWith('ammo:')) return 'Waffenladen: Munition';
      return 'Waffenladen: Kauf';
  }
}

function formatCash(value: number): string {
  return `$${Math.round(Math.max(0, value))}`;
}

function makeSignTexture(def: ShopDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(7, 11, 22, 0.92)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = '#eaf2ff';
    ctx.font = '800 46px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.name, canvas.width / 2, 62, canvas.width - 40);
    ctx.fillStyle = def.accent;
    ctx.font = '700 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('E · LADEN', canvas.width / 2, 118);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Kleine Läden in Neon Bay: Werkstatt, Waffenladen und Hotdog-Stand.
 * Zeigt 3D-Marker + Minimap-Punkte, einen Nähe-Hinweis und ein touch-taugliches
 * Auswahlpanel. Käufe laufen über die reine Logik in shopData.ts und werden
 * über SaveManager gespeichert.
 */
export class Shops {
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly audio: AudioEngine;
  private readonly vfx: VfxSystem;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly world: World;
  private readonly getDiscountPct: () => number;
  private readonly openArmory?: (shopId: ShopId) => void;
  private readonly isArmoryOpen: () => boolean;

  private readonly markers: ShopMarker[] = [];
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly signGeometry: THREE.PlaneGeometry;
  private readonly signTextures: THREE.CanvasTexture[] = [];
  private readonly signMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly ringMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly beamMaterials: THREE.MeshBasicMaterial[] = [];

  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly subEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly closeBtn: HTMLButtonElement;
  // Waffenladen-Bestätigung: Preis + Kauf erst nach Tipp auf "Kaufen".
  private readonly confirmEl: HTMLDivElement;
  private readonly confirmTextEl: HTMLSpanElement;
  private readonly confirmBuyBtn: HTMLButtonElement;
  private readonly confirmCancelBtn: HTMLButtonElement;
  private readonly armoryBtn: HTMLButtonElement;
  private pendingOption: ShopOption | null = null;

  // Großes Werkstatt-Panel (nur für 'workshop').
  private readonly wsEl: HTMLDivElement;
  private readonly wsSubEl: HTMLDivElement;
  private readonly wsTabsEl: HTMLDivElement;
  private readonly wsBodyEl: HTMLDivElement;
  private readonly wsMsgEl: HTMLDivElement;
  private readonly wsCloseBtn: HTMLButtonElement;
  private readonly wsPreviewEl: HTMLDivElement;
  private readonly wsPreviewStage: HTMLDivElement;
  private readonly wsTipEl: HTMLDivElement;
  private readonly wsProgressEl: HTMLDivElement;
  private readonly wsProgressFill: HTMLSpanElement;
  /** Teile-Shop: Bestätigungsleiste (Kauf erst nach Bestätigung). */
  private readonly wsConfirmEl: HTMLDivElement;
  private readonly wsConfirmText: HTMLSpanElement;
  private readonly wsConfirmBuy: HTMLButtonElement;
  private readonly wsConfirmCancel: HTMLButtonElement;
  private wsPending: { actionId: string; label: string; price: number; effect: string; tuning: VehicleTuning | null } | null = null;
  private readonly wsTabButtons = new Map<WorkshopCategoryId, HTMLButtonElement>();
  private wsCategory: WorkshopCategoryId = 'paint';
  private wsKey = '';
  private wsPreview: WorkshopPreview | null = null;
  private wsTipIndex = 0;
  private wsInstalling = false;
  private wsInstallTimer = 0;

  private readonly doorMode: boolean;
  private interiorMode = false;
  private nearShopId: ShopId | null = null;
  private openShopId: ShopId | null = null;
  /** Angezeigter Ladenname (z. B. Ammu-Neon statt Eisen & Oel am selben Theken-Typ). */
  private shopTitleOverride: string | null = null;
  private options: ShopOption[] = [];
  private selectedIndex = 0;
  private refreshTimer = 0;
  private hintTimer = 0;
  private renderedKey = '';
  private elapsed = 0;
  private disposed = false;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.openShopId) return;
    if (this.isArmoryOpen()) {
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    if (this.openShopId === 'workshop') {
      // Großes Panel bedient man per Tipp/Klick; nur Escape schließt.
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closePanel();
      }
      return;
    }
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      if (this.options.length === 0) return;
      const dir = event.code === 'ArrowDown' ? 1 : -1;
      this.selectedIndex = (this.selectedIndex + dir + this.options.length) % this.options.length;
      this.pendingOption = null;
      this.updateConfirm();
      this.renderPanel();
    } else if (event.code === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      // Gedrückt gehaltene Enter-Taste darf nicht mehrfach kaufen.
      if (event.repeat) return;
      if (this.pendingOption) this.confirmPurchase();
      else this.activateSelected();
    } else if (event.code === 'Escape') {
      // Panel schließen; die Pause öffnet erst, wenn kein Panel offen ist (GameUi prüft isPanelOpen).
      event.preventDefault();
      event.stopPropagation();
      if (this.pendingOption) {
        this.cancelPurchase();
      } else {
        this.closePanel();
      }
    }
  };

  constructor(options: ShopsOptions) {
    this.bus = options.bus;
    this.input = options.input;
    this.audio = options.audio;
    this.vfx = options.vfx;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.world = options.world;
    this.getDiscountPct = options.getDiscountPct ?? (() => 0);
    this.openArmory = options.openArmory;
    this.isArmoryOpen = options.isArmoryOpen ?? (() => false);
    this.doorMode = options.doorMode === true;

    this.ringGeometry = new THREE.TorusGeometry(2.4, 0.16, 8, 36);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.1, 0.1, 9, 8, 1, true);
    this.beamGeometry.translate(0, 4.5, 0);
    this.signGeometry = new THREE.PlaneGeometry(4.4, 1.4);

    for (const def of this.doorMode ? [] : SHOPS) {
      const color = new THREE.Color(def.color);
      const ringMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
      ringMat.color.copy(color);
      const beamMat = new THREE.MeshBasicMaterial({
        toneMapped: false,
        fog: false,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      beamMat.color.copy(color);
      const signTexture = makeSignTexture(def);
      const signMat = new THREE.MeshBasicMaterial({
        map: signTexture,
        toneMapped: false,
        transparent: true,
        side: THREE.DoubleSide,
      });
      this.ringMaterials.push(ringMat);
      this.beamMaterials.push(beamMat);
      this.signTextures.push(signTexture);
      this.signMaterials.push(signMat);

      const group = new THREE.Group();
      group.name = `Shop_${def.id}`;
      const groundY = this.world.getGroundHeight(def.x, def.z);
      group.position.set(def.x, groundY, def.z);
      group.rotation.y = def.yaw;

      const ring = new THREE.Mesh(this.ringGeometry, ringMat);
      ring.position.y = 0.14;
      enableBloom(ring);
      const beam = new THREE.Mesh(this.beamGeometry, beamMat);
      beam.position.y = 0.05;
      enableBloom(beam);
      const sign = new THREE.Mesh(this.signGeometry, signMat);
      sign.position.set(0, 3.4, 0);
      group.add(ring, beam, sign);
      options.scene.add(group);
      this.markers.push({ def, group, ring, phase: this.markers.length * 1.3 });
    }

    if (!this.doorMode) {
      options.minimap.setShops(SHOPS.map((def) => ({ x: def.x, z: def.z, color: def.accent })));
    }

    // DOM: Nähe-Hinweis (auch antippbar) + Auswahlpanel.
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-shop-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.nearShopId) this.openPanel(this.nearShopId);
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-shop-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-shop-panel__head';
    this.titleEl = document.createElement('div');
    this.titleEl.className = 'wg-shop-panel__title';
    this.subEl = document.createElement('div');
    this.subEl.className = 'wg-shop-panel__sub';
    head.append(this.titleEl, this.subEl);
    this.listEl = document.createElement('div');
    this.listEl.className = 'wg-shop-panel__list';
    const foot = document.createElement('div');
    foot.className = 'wg-shop-panel__foot';
    const tip = document.createElement('span');
    tip.className = 'wg-shop-panel__tip';
    tip.textContent = 'E / Enter = auswählen · Pfeile = wechseln';
    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.className = 'wg-shop-close';
    this.closeBtn.textContent = 'Schließen';
    this.closeBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
    });
    this.armoryBtn = document.createElement('button');
    this.armoryBtn.type = 'button';
    this.armoryBtn.className = 'wg-shop-armory';
    this.armoryBtn.textContent = 'Waffenkammer';
    this.armoryBtn.hidden = true;
    this.armoryBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.openShopId) this.openArmory?.(this.openShopId);
    });
    foot.append(tip, this.armoryBtn, this.closeBtn);

    // Bestätigungsleiste: Preis wird erst nach "Kaufen" abgebucht.
    this.confirmEl = document.createElement('div');
    this.confirmEl.className = 'wg-shop-confirm';
    this.confirmEl.hidden = true;
    this.confirmTextEl = document.createElement('span');
    this.confirmTextEl.className = 'wg-shop-confirm__text';
    this.confirmBuyBtn = document.createElement('button');
    this.confirmBuyBtn.type = 'button';
    this.confirmBuyBtn.className = 'wg-shop-confirm__buy';
    this.confirmBuyBtn.textContent = 'Kaufen';
    this.confirmBuyBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.confirmPurchase();
    });
    this.confirmCancelBtn = document.createElement('button');
    this.confirmCancelBtn.type = 'button';
    this.confirmCancelBtn.className = 'wg-shop-confirm__cancel';
    this.confirmCancelBtn.textContent = 'Abbrechen';
    this.confirmCancelBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cancelPurchase();
    });
    this.confirmEl.append(this.confirmTextEl, this.confirmBuyBtn, this.confirmCancelBtn);
    this.panelEl.append(head, this.listEl, this.confirmEl, foot);
    options.root.appendChild(this.panelEl);

    // Großes Werkstatt-Panel: Kopf mit Schließen-Knopf, Kategorie-Reiter, scrollbare Aktionsliste.
    this.wsEl = document.createElement('div');
    this.wsEl.className = 'wg-shop-panel wg-workshop';
    this.wsEl.hidden = true;
    this.wsEl.setAttribute('role', 'dialog');
    this.wsEl.setAttribute('aria-label', 'Werkstatt Schrauberei Kalle');

    const wsHead = document.createElement('div');
    wsHead.className = 'wg-workshop__head';
    const wsTitleWrap = document.createElement('div');
    wsTitleWrap.className = 'wg-workshop__titlewrap';
    const wsTitle = document.createElement('div');
    wsTitle.className = 'wg-shop-panel__title';
    wsTitle.textContent = 'Schrauberei Kalle';
    this.wsSubEl = document.createElement('div');
    this.wsSubEl.className = 'wg-shop-panel__sub wg-workshop__sub';
    wsTitleWrap.append(wsTitle, this.wsSubEl);
    this.wsCloseBtn = document.createElement('button');
    this.wsCloseBtn.type = 'button';
    this.wsCloseBtn.className = 'wg-shop-close wg-workshop__close';
    this.wsCloseBtn.textContent = 'Schließen';
    this.wsCloseBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
    });
    wsHead.append(wsTitleWrap, this.wsCloseBtn);

    this.wsTabsEl = document.createElement('div');
    this.wsTabsEl.className = 'wg-workshop__tabs';
    this.wsTabsEl.setAttribute('role', 'tablist');
    for (const category of WORKSHOP_CATEGORIES) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'wg-workshop__tab';
      tab.textContent = category.label;
      tab.setAttribute('role', 'tab');
      tab.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.wsCategory = category.id;
        this.wsPending = null;
        this.updateWorkshopConfirm();
        this.refreshWorkshop(true);
      });
      this.wsTabButtons.set(category.id, tab);
      this.wsTabsEl.appendChild(tab);
    }

    this.wsBodyEl = document.createElement('div');
    this.wsBodyEl.className = 'wg-workshop__body';

    const wsFoot = document.createElement('div');
    wsFoot.className = 'wg-workshop__foot';
    wsFoot.textContent = 'Tuning wird pro Auto gespeichert · Preise in $ · ESC schließt';

    // Eigene Meldungszeile im Panel: bleibt auch über dem HUD lesbar (z. B. "Zu wenig Geld").
    this.wsMsgEl = document.createElement('div');
    this.wsMsgEl.className = 'wg-workshop__msg';
    this.wsMsgEl.setAttribute('aria-live', 'polite');

    // v3.9: Drehansicht des Fahrzeugs + Mechaniker-Tipp + Einbau-Fortschrittsbalken.
    this.wsPreviewEl = document.createElement('div');
    this.wsPreviewEl.className = 'wg-workshop__preview';
    this.wsPreviewStage = document.createElement('div');
    this.wsPreviewStage.className = 'wg-workshop__preview-stage';
    this.wsTipEl = document.createElement('div');
    this.wsTipEl.className = 'wg-workshop__tip';
    this.wsTipEl.textContent = WORKSHOP_TIPS[0]!;
    this.wsPreviewEl.append(this.wsPreviewStage, this.wsTipEl);
    this.wsProgressEl = document.createElement('div');
    this.wsProgressEl.className = 'wg-workshop__progress';
    this.wsProgressEl.hidden = true;
    this.wsProgressFill = document.createElement('span');
    this.wsProgressEl.appendChild(this.wsProgressFill);

    // Teile-Shop (v5.2): Vorschau + Kauf erst nach Bestätigung.
    this.wsConfirmEl = document.createElement('div');
    this.wsConfirmEl.className = 'wg-workshop__confirm';
    this.wsConfirmEl.hidden = true;
    this.wsConfirmText = document.createElement('span');
    this.wsConfirmText.className = 'wg-workshop__confirm-text';
    this.wsConfirmBuy = document.createElement('button');
    this.wsConfirmBuy.type = 'button';
    this.wsConfirmBuy.className = 'wg-workshop__confirm-buy';
    this.wsConfirmBuy.textContent = 'Kaufen';
    this.wsConfirmBuy.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.confirmWorkshopPurchase();
    });
    this.wsConfirmCancel = document.createElement('button');
    this.wsConfirmCancel.type = 'button';
    this.wsConfirmCancel.className = 'wg-workshop__confirm-cancel';
    this.wsConfirmCancel.textContent = 'Abbrechen';
    this.wsConfirmCancel.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cancelWorkshopPurchase();
    });
    this.wsConfirmEl.append(this.wsConfirmText, this.wsConfirmBuy, this.wsConfirmCancel);

    this.wsEl.append(wsHead, this.wsTabsEl, this.wsPreviewEl, this.wsProgressEl, this.wsConfirmEl, this.wsMsgEl, this.wsBodyEl, wsFoot);
    options.root.appendChild(this.wsEl);

    window.addEventListener('keydown', this.handleKeyDown);
  }

  /** Laden in Reichweite (für die Eingabe-Priorität Mission > Laden > Taxi-Job). */
  get nearShop(): ShopId | null {
    return this.nearShopId;
  }

  /** true, solange das Laden-Panel offen ist. */
  get isPanelOpen(): boolean {
    return this.openShopId !== null;
  }

  /** Aktuell geöffneter Laden (für einmalige Hinweise, ab v9.5). */
  get activeShop(): ShopId | null {
    return this.openShopId;
  }

  /**
   * Öffnet ein Ladenpanel von der Theke im Innenraum (ohne Nähe-Prüfung).
   * Im Innenraum bleibt das Panel offen, bis der Spieler es schließt.
   */
  openShop(shopId: ShopId, title?: string): void {
    const nextTitle = title ?? null;
    if (this.openShopId === shopId && this.shopTitleOverride === nextTitle) return;
    this.shopTitleOverride = nextTitle;
    this.openPanel(shopId);
  }

  /** true, solange der Spieler in einem Gebäude ist (dann keine Außen-Nähe/Hinweise). */
  setInteriorMode(inside: boolean): void {
    if (this.interiorMode === inside) return;
    this.interiorMode = inside;
    this.nearShopId = null;
    this.hintTimer = 0;
    if (this.hintEl) this.hintEl.hidden = true;
  }

  /** Schließt ein offenes Panel (z. B. bei Neustart). */
  closePanel(): void {
    if (!this.openShopId) return;
    this.openShopId = null;
    this.shopTitleOverride = null;
    this.pendingOption = null;
    this.confirmEl.hidden = true;
    this.panelEl.hidden = true;
    this.wsEl.hidden = true;
    this.renderedKey = '';
    this.wsKey = '';
    this.wsInstalling = false;
    this.wsPending = null;
    this.updateWorkshopConfirm();
    if (this.wsInstallTimer) {
      window.clearTimeout(this.wsInstallTimer);
      this.wsInstallTimer = 0;
    }
    this.wsProgressEl.hidden = true;
    this.wsProgressFill.style.width = '0%';
    this.wsPreview?.dispose();
    this.wsPreview = null;
  }

  /** Startet die Drehansicht beim Öffnen der Werkstatt (leicht, nur bei Bedarf). */
  private startWorkshopPreview(): void {
    this.wsPreview?.dispose();
    this.wsPreviewStage.replaceChildren();
    this.wsPreview = new WorkshopPreview(this.wsPreviewStage);
    this.wsPreview.start();
    if (!this.wsPreview.available) {
      this.wsPreviewStage.textContent = 'Vorschau nicht verfügbar';
    }
  }

  /** Aktualisiert Vorschau und Tipp (Kalle) für das aktuelle Fahrzeug. */
  private updateWorkshopPreview(ctx: WorkshopContext): void {
    const vehicle = ctx.vehicle;
    if (this.wsPreview) {
      if (vehicle) {
        let spec = null;
        try {
          spec = getVehicleSpec(vehicle.specId);
        } catch {
          spec = null;
        }
        this.wsPreview.setVehicle(spec, this.wsPending?.tuning ?? vehicle.tuning);
      } else {
        this.wsPreview.setVehicle(null, null);
      }
    }
    const tip = WORKSHOP_TIPS[this.wsTipIndex % WORKSHOP_TIPS.length]!;
    if (this.wsTipEl.textContent !== tip) this.wsTipEl.textContent = tip;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.1);
    this.elapsed += step;

    // Marker-Puls (nur Skalierung, keine Allokation).
    for (const marker of this.markers) {
      const wave = Math.sin(this.elapsed * 2.6 + marker.phase);
      const scale = 1 + wave * 0.05;
      marker.ring.scale.set(scale, 1, scale);
    }

    if (this.doorMode && !this.interiorMode) {
      // Begehbare Läden: E an der Tür öffnet den Innenraum (Interiors.ts), nicht das Panel.
      this.nearShopId = null;
      if (this.hintEl && !this.hintEl.hidden) this.hintEl.hidden = true;
      return;
    }

    const px = this.playerX();
    const pz = this.playerZ();
    let nearest: ShopDef | null = null;
    let nearestDist = Infinity;
    for (const marker of this.markers) {
      const dist = Math.hypot(marker.def.x - px, marker.def.z - pz);
      if (dist <= marker.def.radius && dist < nearestDist) {
        nearest = marker.def;
        nearestDist = dist;
      }
    }
    const nextNearShopId = nearest ? nearest.id : null;
    if (nextNearShopId !== this.nearShopId) this.hintTimer = 0;
    this.nearShopId = nextNearShopId;
    if (this.hintTimer > 0) this.hintTimer -= step;

    if (this.openShopId) {
      if (!this.interiorMode) {
        const openDef = SHOP_BY_ID[this.openShopId];
        const dist = Math.hypot(openDef.x - px, openDef.z - pz);
        if (dist > openDef.radius + PANEL_CLOSE_MARGIN) {
          this.closePanel();
        }
      }
      if (this.openShopId) {
        this.refreshTimer -= step;
        if (this.refreshTimer <= 0) {
          this.refreshTimer = 0.25;
          this.refreshPanel();
        }
      }
    }

    if (this.input.wasPressed('interact')) {
      if (this.openShopId) {
        // Das große Werkstatt-Panel bedient man per Tipp; E soll dort nichts kaufen.
        if (this.openShopId !== 'workshop') {
          if (this.pendingOption) this.confirmPurchase();
          else this.activateSelected();
        }
      } else if (this.nearShopId) {
        this.openPanel(this.nearShopId);
      }
    }

    this.updateHint();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    for (const marker of this.markers) marker.group.removeFromParent();
    this.markers.length = 0;
    this.ringGeometry.dispose();
    this.beamGeometry.dispose();
    this.signGeometry.dispose();
    for (const texture of this.signTextures) texture.dispose();
    for (const material of this.signMaterials) material.dispose();
    for (const material of this.ringMaterials) material.dispose();
    for (const material of this.beamMaterials) material.dispose();
    this.hintEl.remove();
    this.panelEl.remove();
    this.wsEl.remove();
    this.wsPreview?.dispose();
    this.wsPreview = null;
  }

  // ------------------------------------------------------------ intern

  private playerX(): number {
    const active = this.vehicles.active;
    return active && !active.physics.destroyed ? active.physics.x : this.player.controller.position.x;
  }

  private playerZ(): number {
    const active = this.vehicles.active;
    return active && !active.physics.destroyed ? active.physics.z : this.player.controller.position.z;
  }

  private targetVehicle(): VehicleEntryRef | null {
    const active = this.vehicles.active;
    if (active && !active.physics.destroyed) return active;
    const px = this.player.controller.position.x;
    const pz = this.player.controller.position.z;
    let best: VehicleEntryRef | null = null;
    let bestDist = NEAR_VEHICLE_RANGE;
    for (const entry of this.vehicles.vehicles) {
      if (entry.physics.destroyed) continue;
      const dist = Math.hypot(entry.physics.x - px, entry.physics.z - pz);
      if (dist <= bestDist) {
        best = entry;
        bestDist = dist;
      }
    }
    return best;
  }

  private buildContext(): ShopContext {
    const vehicle = this.targetVehicle();
    const combat = this.player.combat;
    const ammo = {} as Record<WeaponId, { magazine: number; reserve: number }>;
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      const state = combat.getAmmo(id);
      ammo[id] = { magazine: state.magazine, reserve: state.reserve };
    }
    return {
      cash: this.player.controller.cash,
      health: this.player.controller.health,
      maxHealth: 100,
      vehicle: vehicle
        ? {
            health: vehicle.physics.health,
            maxHealth: vehicle.physics.spec.maxHealth,
            color: vehicle.rig.bodyColor,
          }
        : null,
      wantedHeat: this.police.wanted.heat,
      weaponId: combat.weaponId,
      owned: this.save.state.weapons.owned,
      ammo,
      armor: this.player.controller.armor,
      equipment: [...this.save.state.equipment.owned],
      upgrades: { ...this.save.state.equipment.upgrades },
      discountPct: Math.max(0, Math.min(50, this.getDiscountPct())),
    };
  }

  private updateHint(): void {
    if (this.openShopId || !this.nearShopId) {
      if (!this.hintEl.hidden) this.hintEl.hidden = true;
      return;
    }
    // Text nur 5×/s neu berechnen (getShopOptions/buildContext allozieren pro Aufruf).
    if (this.hintTimer > 0) return;
    this.hintTimer = 0.2;
    const def = SHOP_BY_ID[this.nearShopId];
    const options = getShopOptions(def.id, this.buildContext());
    const primary = options.find((option) => option.enabled) ?? options[0];
    let text = `E: ${def.name}`;
    if (primary) {
      text += primary.enabled
        ? ` – ${primary.label.toLowerCase()} (${primary.price} $)`
        : ` – ${primary.reason ?? primary.detail}`;
    }
    if (this.hintEl.textContent !== text) this.hintEl.textContent = text;
    if (this.hintEl.hidden) this.hintEl.hidden = false;
  }

  private openPanel(shopId: ShopId): void {
    this.openShopId = shopId;
    this.selectedIndex = 0;
    this.pendingOption = null;
    this.confirmEl.hidden = true;
    this.refreshTimer = 0.25;
    this.hintEl.hidden = true;
    if (shopId === 'workshop') {
      this.panelEl.hidden = true;
      this.wsEl.hidden = false;
      this.wsKey = '';
      this.wsTipIndex = (this.wsTipIndex + 1) % WORKSHOP_TIPS.length;
      this.wsInstalling = false;
      this.wsPending = null;
      this.updateWorkshopConfirm();
      this.wsProgressEl.hidden = true;
      this.startWorkshopPreview();
      // Gespeichertes Tuning auf das Ziel-Auto anwenden (z. B. nach Fahrzeugwechsel).
      const vehicle = this.targetVehicle();
      if (vehicle) {
        const saved = this.save.state.garage.tuning[vehicle.physics.spec.id];
        if (saved) this.vehicles.setTuning(vehicle, saved);
      }
    } else {
      this.wsEl.hidden = true;
      this.panelEl.hidden = false;
    }
    this.refreshPanel();
    this.audio.playUiClick(660);
  }

  private refreshPanel(): void {
    if (!this.openShopId) return;
    if (this.openShopId === 'workshop') {
      this.refreshWorkshop(false);
      return;
    }
    const def = SHOP_BY_ID[this.openShopId];
    const ctx = this.buildContext();
    this.options = getShopOptions(def.id, ctx);
    if (this.selectedIndex >= this.options.length) this.selectedIndex = 0;
    if (this.pendingOption) {
      const fresh = this.options.find((option) => option.id === this.pendingOption?.id && option.enabled);
      this.pendingOption = fresh ?? null;
      this.updateConfirm();
    }
    this.armoryBtn.hidden = this.openShopId !== 'weaponShop' || !this.openArmory;
    const title = this.shopTitleOverride ?? def.name;
    if (this.titleEl.textContent !== title) this.titleEl.textContent = title;
    const subText = `${def.district} · Bargeld ${formatCash(ctx.cash)}`;
    if (this.subEl.textContent !== subText) this.subEl.textContent = subText;
    // Liste nur neu aufbauen, wenn sich Inhalt oder Auswahl ändert. Sonst wird bei jedem
    // 0,25-s-Refresh das DOM ersetzt und Klicks/Taps auf Touch gehen verloren.
    let key = `${this.selectedIndex}`;
    for (const option of this.options) {
      key += `|${option.id}:${option.enabled ? 1 : 0}:${option.price}:${option.label}:${option.detail}:${option.reason ?? ''}`;
    }
    if (key !== this.renderedKey) this.renderPanel();
  }

  private renderPanel(): void {
    let key = `${this.selectedIndex}`;
    for (const option of this.options) {
      key += `|${option.id}:${option.enabled ? 1 : 0}:${option.price}:${option.label}:${option.detail}:${option.reason ?? ''}`;
    }
    this.renderedKey = key;
    this.listEl.replaceChildren();
    for (let i = 0; i < this.options.length; i += 1) {
      const option = this.options[i]!;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-shop-btn';
      if (i === this.selectedIndex) btn.classList.add('is-selected');
      if (!option.enabled) btn.classList.add('is-disabled');
      const row = document.createElement('span');
      row.className = 'wg-shop-btn__row';
      const label = document.createElement('span');
      label.textContent = option.label;
      const price = document.createElement('span');
      price.className = 'wg-shop-btn__price';
      price.textContent = option.enabled ? formatCash(option.price) : '—';
      row.append(label, price);
      const detail = document.createElement('span');
      detail.className = 'wg-shop-btn__detail';
      detail.textContent = option.enabled ? option.detail : (option.reason ?? option.detail);
      btn.append(row, detail);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.chooseOption(i);
      });
      this.listEl.appendChild(btn);
    }
  }

  private activateSelected(): void {
    this.chooseOption(this.selectedIndex);
  }

  /** Erster Tipp wählt die Option; abgebucht wird erst nach Bestätigung. */
  private chooseOption(index: number): void {
    if (!this.openShopId) return;
    this.selectedIndex = index;
    const option = this.options[index];
    if (!option) return;
    this.pendingOption = null;
    if (!option.enabled) {
      this.audio.playUiClick(180);
      this.notify(option.reason ?? option.detail, 'warning');
      this.updateConfirm();
      this.refreshPanel();
      return;
    }
    const ctx = this.buildContext();
    if (ctx.cash < option.price) {
      this.audio.playUiClick(180);
      const missing = Math.max(1, Math.round(option.price - ctx.cash));
      this.notify(`Zu wenig Geld – es fehlen ${missing} $`, 'warning');
      this.updateConfirm();
      this.refreshPanel();
      return;
    }
    this.pendingOption = option;
    this.audio.playUiClick(660);
    this.updateConfirm();
    this.renderPanel();
  }

  private updateConfirm(): void {
    if (!this.confirmEl) return;
    const pending = this.pendingOption;
    if (!pending) {
      this.confirmEl.hidden = true;
      return;
    }
    this.confirmEl.hidden = false;
    this.confirmTextEl.textContent = `${pending.label} · ${formatCash(pending.price)}`;
    this.confirmBuyBtn.textContent = `Kaufen – ${formatCash(pending.price)}`;
  }

  private confirmPurchase(): void {
    const pending = this.pendingOption;
    if (!this.openShopId || !pending) return;
    const shopId = this.openShopId;
    this.pendingOption = null;
    this.updateConfirm();
    this.buy(shopId, pending.id);
  }

  private cancelPurchase(): void {
    if (!this.pendingOption) return;
    this.pendingOption = null;
    this.updateConfirm();
    this.audio.playUiClick(180);
    this.notify('Kauf abgebrochen', 'info');
    this.renderPanel();
  }

  private buy(shopId: ShopId, optionId: ShopOptionId): void {
    const result = evaluatePurchase(shopId, optionId, this.buildContext());
    if (!result.ok) {
      this.audio.playUiClick(180);
      this.notify(result.message, 'warning');
      this.refreshPanel();
      return;
    }
    this.applyEffect(result.effect);
    if (result.effect.cashDelta !== 0) {
      this.bus.emit('onCashTransaction', {
        label: shopTxLabel(optionId),
        amount: result.effect.cashDelta,
        kind: result.effect.cashDelta < 0 ? 'purchase' : 'sale',
      });
    }
    this.audio.playPickup();
    if (result.effect.sound === 'repair') this.audio.playImpact(0.6, true);
    this.notify(result.message, 'success');
    this.refreshPanel();
  }

  private applyEffect(effect: PurchaseEffect): void {
    const controller = this.player.controller;
    if (effect.cashDelta !== 0) controller.addCash(effect.cashDelta);
    if (effect.health !== undefined) {
      const delta = effect.health - controller.health;
      if (delta > 0) controller.heal(delta);
    }

    const vehicle = this.targetVehicle();
    if (vehicle) {
      const physics = vehicle.physics;
      if (effect.vehicleHealth !== undefined) {
        // Reparatur hebt auch Totalschaden/Motor-aus und Kratzer auf.
        physics.repairTo(effect.vehicleHealth);
      }
      if (effect.vehicleColor !== undefined) {
        vehicle.rig.setBodyColor(effect.vehicleColor);
        this.spawnSpray(physics.x, physics.z, effect.vehicleColor);
      }
      this.save.updateVehicle({
        id: vehicle.id,
        name: physics.spec.name,
        health: physics.health,
        x: physics.x,
        y: 0,
        z: physics.z,
        heading: physics.heading,
        color: vehicle.rig.bodyColor,
      });
    }

    if (effect.wantedHeat !== undefined) {
      this.police.wantedAdapter.load({ heat: effect.wantedHeat, cooldownAt: 0 });
      this.save.updateWanted({
        level: starsForHeat(effect.wantedHeat),
        heat: effect.wantedHeat / 100,
        inPursuit: effect.wantedHeat > 0,
      });
      // Umlackieren = Verkleidung: senkt zusätzlich die Sichtbarkeit der Polizei.
      if (effect.sound === 'spray') this.police.notifyDisguise(25);
    }

    if (effect.owned) {
      this.player.combat.setOwned(effect.owned);
      this.save.updateWeapons({ owned: [...effect.owned] });
    }
    if (effect.ammo) {
      this.player.combat.setAmmo(effect.ammo.weaponId, effect.ammo.magazine, effect.ammo.reserve);
      this.save.setWeaponSlot(effect.ammo.weaponId, effect.ammo.magazine, effect.ammo.reserve);
    }
    if (effect.equip) {
      this.player.combat.equip(effect.equip);
      this.save.updateWeapons({ active: effect.equip });
    }
    if (effect.equipment) {
      this.save.updateEquipment({ owned: [...effect.equipment] });
      this.applyLoadout();
    }
    if (effect.armor !== undefined) {
      // Schwere Weste: bis 150 Schildpunkte; leichte Weste: 100.
      controller.armor = Math.max(0, Math.min(150, effect.armor));
      this.save.updatePlayer({ armor: controller.armor });
    }
    if (effect.upgrade) {
      const prev = this.save.state.equipment.upgrades[effect.upgrade.weaponId] ?? [];
      const next: Partial<Record<WeaponId, WeaponUpgradeId[]>> = {
        ...this.save.state.equipment.upgrades,
        [effect.upgrade.weaponId]: prev.includes(effect.upgrade.upgrade)
          ? [...prev]
          : [...prev, effect.upgrade.upgrade],
      };
      this.save.updateEquipment({ upgrades: next });
      this.applyLoadout();
      // Magazingröße kann sich ändern: aktuelles Magazin nicht über neue Grenze treiben.
      const def = WEAPONS[effect.upgrade.weaponId];
      const state = this.player.combat.getAmmo(effect.upgrade.weaponId);
      this.player.combat.setAmmo(effect.upgrade.weaponId, Math.min(state.magazine, def.magazineSize), state.reserve);
    }

    // Zähler für Erfolge (Tuner, Schrauber, Stammgast).
    const stats = this.save.state.stats;
    if (effect.sound === 'repair') this.save.updateStats({ repairs: stats.repairs + 1 });
    else if (effect.sound === 'spray') this.save.updateStats({ repaints: stats.repaints + 1 });
    else if (effect.sound === 'eat') this.save.updateStats({ hotdogs: stats.hotdogs + 1 });

    this.save.updatePlayer({ cash: controller.cash, health: controller.health });
    this.save.save('manual');
  }

  /** Ausrüstung/Upgrades an Kampfsystem + Spielermodul weitergeben. */
  private applyLoadout(): void {
    const loadout = {
      equipment: [...this.save.state.equipment.owned] as EquipmentId[],
      upgrades: { ...this.save.state.equipment.upgrades } as Partial<Record<WeaponId, readonly WeaponUpgradeId[]>>,
    };
    this.player.combat.setLoadout(loadout);
    this.player.setEquipment(loadout.equipment);
  }

  private spawnSpray(x: number, z: number, color: number): void {
    const r = ((color >> 16) & 255) / 255;
    const g = ((color >> 8) & 255) / 255;
    const b = (color & 255) / 255;
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      this.vfx.spawnSmoke(
        { x: x + Math.cos(angle) * 1.4, y: 0.7, z: z + Math.sin(angle) * 1.4 },
        { count: 2, size: 0.9, life: 1.0, rise: 0.7, brightness: 0.85, speed: 1.3, color: [r, g, b] },
      );
    }
  }

  // ------------------------------------------------------------ Großes Werkstatt-Panel

  private buildWorkshopContext(): WorkshopContext {
    const vehicle = this.targetVehicle();
    const active = this.vehicles.active;
    return {
      cash: this.player.controller.cash,
      vehicle: vehicle
        ? {
            specId: vehicle.physics.spec.id,
            name: vehicle.physics.spec.name,
            health: vehicle.physics.health,
            maxHealth: vehicle.physics.spec.maxHealth,
            color: vehicle.rig.bodyColor,
            tuning: { ...vehicle.physics.tuning },
            flatTireMask: vehicle.physics.tireMask,
          }
        : null,
      ownedVehicles: [...this.save.state.garage.owned],
      currentSpecId: active && !active.physics.destroyed ? active.physics.spec.id : null,
      wantedHeat: this.police.wanted.heat,
    };
  }

  private refreshWorkshop(force: boolean): void {
    if (this.openShopId !== 'workshop') return;
    const ctx = this.buildWorkshopContext();
    const actions = getWorkshopActions(this.wsCategory, ctx);
    const vehicle = ctx.vehicle;
    const carPart = vehicle
      ? `${vehicle.name}: ${describeTuning(vehicle.tuning)}`
      : 'Kein Auto in Reichweite';
    const subText = `Eisenkai · Bargeld ${formatCash(ctx.cash)} · ${carPart}`;
    if (this.wsSubEl.textContent !== subText) this.wsSubEl.textContent = subText;
    this.updateWorkshopPreview(ctx);

    for (const [id, tab] of this.wsTabButtons) {
      const on = id === this.wsCategory;
      if (tab.classList.contains('is-active') !== on) {
        tab.classList.toggle('is-active', on);
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
      }
    }

    let key = `${this.wsCategory}|${this.wsPending?.actionId ?? ''}|${vehicle ? `${vehicle.health}:${vehicle.color}:${vehicle.flatTireMask ?? 0}` : 'none'}|${ctx.cash}|${ctx.ownedVehicles.join(',')}`;
    for (const action of actions) {
      key += `|${action.id}:${action.enabled ? 1 : 0}:${action.current ? 1 : 0}:${action.price}:${action.label}:${action.detail}`;
    }
    if (!force && key === this.wsKey) return;
    this.wsKey = key;
    this.renderWorkshop(actions);
  }

  private renderWorkshop(actions: readonly WorkshopAction[]): void {
    const grid =
      this.wsCategory === 'paint' ||
      this.wsCategory === 'tires' ||
      this.wsCategory === 'rims' ||
      this.wsCategory === 'windows' ||
      this.wsCategory === 'body' ||
      this.wsCategory === 'spoiler' ||
      this.wsCategory === 'skirts' ||
      this.wsCategory === 'scoop' ||
      this.wsCategory === 'underglow' ||
      this.wsCategory === 'exhaustTip' ||
      this.wsCategory === 'decals' ||
      this.wsCategory === 'interior';
    this.wsBodyEl.classList.toggle('is-grid', grid);
    this.wsBodyEl.replaceChildren();

    let lastGroup = '';
    const addGroupLabel = (text: string): void => {
      if (text === lastGroup) return;
      lastGroup = text;
      const label = document.createElement('div');
      label.className = 'wg-workshop__group';
      label.textContent = text;
      this.wsBodyEl.appendChild(label);
    };

    for (const action of actions) {
      if (this.wsCategory === 'paint') {
        if (action.id.startsWith('finish:')) addGroupLabel('Lackart (Preis je Umlackieren)');
        else if (action.id.startsWith('accent:')) addGroupLabel('Zweifarben-Lack (Zweitfarbe)');
        else addGroupLabel('Farbton (22 Töne)');
      } else if (this.wsCategory === 'tires') {
        addGroupLabel(
          action.id.startsWith('spare:')
            ? 'Ersatzreifen'
            : action.id.startsWith('tires:')
              ? 'Reifen'
              : 'Felgenfarbe',
        );
      } else if (this.wsCategory === 'rims') {
        addGroupLabel(action.id.startsWith('rimStyle:') ? 'Felgendesign' : 'Felgengröße');
      } else if (this.wsCategory === 'windows') {
        addGroupLabel('Scheibentönung');
      } else if (this.wsCategory === 'body') {
        addGroupLabel('Bodykit & Anbauteile');
      } else if (this.wsCategory === 'vehicles') {
        addGroupLabel(action.id.startsWith('drive:') ? 'Im Besitz – fahren' : 'Kaufen');
      } else if (this.wsCategory === 'spoiler') {
        addGroupLabel('Heckflügel & Spoiler');
      } else if (this.wsCategory === 'skirts') {
        addGroupLabel('Seitenschweller');
      } else if (this.wsCategory === 'scoop') {
        addGroupLabel('Dachaufsatz & Lufthutze');
      } else if (this.wsCategory === 'underglow') {
        addGroupLabel('Unterbodenlicht (Neon)');
      } else if (this.wsCategory === 'exhaustTip') {
        addGroupLabel('Auspuffblenden');
      } else if (this.wsCategory === 'decals') {
        addGroupLabel('Aufkleber & Streifen');
      } else if (this.wsCategory === 'interior') {
        addGroupLabel('Lenkrad & Sitze');
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-workshop__item';
      if (action.current) btn.classList.add('is-current');
      if (!action.enabled) btn.classList.add('is-disabled');
      if (this.wsPending?.actionId === action.id) btn.classList.add('is-pending');
      if (action.swatch !== undefined) {
        const swatch = document.createElement('span');
        swatch.className = 'wg-workshop__swatch';
        swatch.style.background = `#${action.swatch.toString(16).padStart(6, '0')}`;
        btn.appendChild(swatch);
      }
      const main = document.createElement('span');
      main.className = 'wg-workshop__item-main';
      const row = document.createElement('span');
      row.className = 'wg-workshop__item-row';
      const label = document.createElement('span');
      label.textContent = action.label;
      const price = document.createElement('span');
      price.className = 'wg-workshop__price';
      price.textContent = action.current ? '✓' : action.enabled ? formatCash(action.price) : '—';
      row.append(label, price);
      const detail = document.createElement('span');
      detail.className = 'wg-workshop__item-detail';
      const fx = action.enabled ? workshopEffectText(this.wsCategory, action.id) : '';
      detail.textContent = action.enabled
        ? fx && !action.detail.includes(fx)
          ? `${fx} · ${action.detail}`
          : fx || action.detail
        : (action.reason ?? action.detail);
      main.append(row, detail);
      btn.appendChild(main);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.activateWorkshopAction(action.id);
      });
      this.wsBodyEl.appendChild(btn);
    }
  }

  private setWorkshopMessage(text: string, tone: 'ok' | 'warn'): void {
    this.wsMsgEl.textContent = text;
    this.wsMsgEl.classList.toggle('is-warn', tone === 'warn');
  }

  /** Teile-Shop (v5.2): Teil auswählen → Vorschau + Effekt in Worten → Kauf erst nach Bestätigung. */
  private activateWorkshopAction(actionId: string): void {
    if (this.wsInstalling) return;
    const ctx = this.buildWorkshopContext();
    const result = evaluateWorkshopAction(this.wsCategory, actionId, ctx);
    if (!result.ok) {
      this.audio.playUiClick(180);
      this.setWorkshopMessage(result.message, 'warn');
      this.notify(result.message, 'warning');
      this.refreshWorkshop(true);
      return;
    }
    const actions = getWorkshopActions(this.wsCategory, ctx);
    const action = actions.find((candidate) => candidate.id === actionId);
    if (!action) return;
    // Reines Fahrzeug-Wechseln (schon im Besitz) braucht keine Kaufbestätigung.
    const isDirectDrive = this.wsCategory === 'vehicles' && actionId.startsWith('drive:');
    if (isDirectDrive || action.current) {
      this.wsPending = null;
      this.updateWorkshopConfirm();
      this.runWorkshopInstall(actionId);
      return;
    }
    const effect = workshopEffectText(this.wsCategory, actionId) || action.detail;
    this.wsPending = {
      actionId,
      label: action.label,
      price: action.price,
      effect,
      tuning: result.effect.tuning ?? ctx.vehicle?.tuning ?? null,
    };
    this.updateWorkshopConfirm();
    this.setWorkshopMessage('Vorschau: bitte Kauf bestätigen oder abbrechen.', 'ok');
    this.audio.playUiClick(660);
    this.updateWorkshopPreview(ctx);
    this.refreshWorkshop(true);
  }

  private updateWorkshopConfirm(): void {
    if (!this.wsConfirmEl) return;
    const pending = this.wsPending;
    if (!pending) {
      this.wsConfirmEl.hidden = true;
      return;
    }
    this.wsConfirmEl.hidden = false;
    this.wsConfirmText.textContent = `${pending.label} · ${pending.price > 0 ? `${formatCash(pending.price)} · ` : ''}Effekt: ${pending.effect}`;
    this.wsConfirmBuy.textContent = pending.price > 0 ? `Kaufen – ${formatCash(pending.price)}` : 'Einbauen';
  }

  private confirmWorkshopPurchase(): void {
    const pending = this.wsPending;
    if (!pending || this.wsInstalling) return;
    const actionId = pending.actionId;
    this.wsPending = null;
    this.updateWorkshopConfirm();
    this.runWorkshopInstall(actionId);
  }

  private cancelWorkshopPurchase(): void {
    if (!this.wsPending) return;
    this.wsPending = null;
    this.updateWorkshopConfirm();
    this.setWorkshopMessage('Kauf abgebrochen.', 'warn');
    this.audio.playUiClick(180);
    this.refreshWorkshop(true);
  }

  private runWorkshopInstall(actionId: string): void {
    if (this.wsInstalling) return;
    const result = evaluateWorkshopAction(this.wsCategory, actionId, this.buildWorkshopContext());
    if (!result.ok) {
      this.audio.playUiClick(180);
      this.setWorkshopMessage(result.message, 'warn');
      this.notify(result.message, 'warning');
      this.refreshWorkshop(true);
      return;
    }
    // Kurze Einbaudauer mit Fortschrittsbalken und Werkzeug-/Pressluft-Sound.
    this.wsInstalling = true;
    this.wsProgressEl.hidden = false;
    this.wsProgressFill.style.transition = 'none';
    this.wsProgressFill.style.width = '0%';
    void this.wsProgressFill.offsetWidth;
    this.wsProgressFill.style.transition = 'width 420ms linear';
    this.wsProgressFill.style.width = '100%';
    if (result.effect.sound === 'spray') this.audio.playPneumatic();
    else if (result.effect.sound === 'repair') this.audio.playImpact(0.6, true);
    else this.audio.playWorkshopTool();
    this.setWorkshopMessage('Einbau läuft …', 'ok');
    this.wsInstallTimer = window.setTimeout(() => {
      this.wsInstallTimer = 0;
      this.wsInstalling = false;
      this.wsProgressEl.hidden = true;
      this.wsProgressFill.style.width = '0%';
      if (this.openShopId !== 'workshop') return;
      // Während der Einbaudauer kann sich der Kontostand geändert haben: erneut prüfen.
      const retry = evaluateWorkshopAction(this.wsCategory, actionId, this.buildWorkshopContext());
      if (!retry.ok) {
        this.audio.playUiClick(180);
        this.setWorkshopMessage(retry.message, 'warn');
        this.notify(retry.message, 'warning');
        this.refreshWorkshop(true);
        return;
      }
      this.applyWorkshopEffect(retry.effect);
      this.audio.playPickup();
      this.wsTipIndex = (this.wsTipIndex + 1) % WORKSHOP_TIPS.length;
      this.setWorkshopMessage(retry.message, 'ok');
      this.notify(retry.message, 'success');
      this.refreshWorkshop(true);
    }, 440);
  }

  private applyWorkshopEffect(effect: WorkshopEffect): void {
    const controller = this.player.controller;
    if (effect.cashDelta !== 0) {
      controller.addCash(effect.cashDelta);
      this.bus.emit('onCashTransaction', {
        label:
          effect.stat === 'repair'
            ? 'Werkstatt: Reparatur'
            : effect.stat === 'repaint'
              ? 'Werkstatt: Umlackieren'
              : 'Werkstatt: Kauf',
        amount: effect.cashDelta,
        kind: effect.cashDelta < 0 ? 'purchase' : 'sale',
      });
    }

    const vehicle = this.targetVehicle();
    if (vehicle && (effect.tuning || effect.vehicleHealth !== undefined || effect.repairTires)) {
      const physics = vehicle.physics;
      if (effect.vehicleHealth !== undefined) {
        // Reparatur hebt auch Totalschaden/Motor-aus und Kratzer auf.
        physics.repairTo(effect.vehicleHealth);
      }
      if (effect.repairTires) {
        physics.repairTires();
        vehicle.rig.setFlatTires(0);
      }
      if (effect.tuning) {
        this.vehicles.setTuning(vehicle, effect.tuning);
        this.save.setVehicleTuning(physics.spec.id, effect.tuning);
        if (effect.sound === 'spray') {
          this.spawnSpray(physics.x, physics.z, effect.paintColor ?? vehicle.rig.bodyColor);
        }
      }
      this.save.updateVehicle({
        id: vehicle.id,
        name: physics.spec.name,
        health: physics.health,
        x: physics.x,
        y: 0,
        z: physics.z,
        heading: physics.heading,
        color: vehicle.rig.bodyColor,
      });
    }

    if (effect.wantedHeat !== undefined) {
      this.police.wantedAdapter.load({ heat: effect.wantedHeat, cooldownAt: 0 });
      this.save.updateWanted({
        level: starsForHeat(effect.wantedHeat),
        heat: effect.wantedHeat / 100,
        inPursuit: effect.wantedHeat > 0,
      });
      if (effect.stat === 'repaint' || effect.sound === 'spray') this.police.notifyDisguise(25);
    }

    if (effect.boughtVehicle) this.save.addOwnedVehicle(effect.boughtVehicle);
    if (effect.switchVehicle) this.switchVehicleAtWorkshop(effect.switchVehicle);

    // Zähler für Erfolge (Tuner, Schrauber).
    const stats = this.save.state.stats;
    if (effect.stat === 'repair') this.save.updateStats({ repairs: stats.repairs + 1 });
    else if (effect.stat === 'repaint') this.save.updateStats({ repaints: stats.repaints + 1 });

    this.save.updatePlayer({ cash: controller.cash, health: controller.health });
    this.save.save('manual');
  }

  /** Freien Parkplatz rund um die Werkstatt finden (keine Kollision, kein anderes Auto). */
  private findParkSpot(cx: number, cz: number, exclude: VehicleEntryRef): { x: number; z: number; heading: number } {
    const heading = SHOP_BY_ID.workshop.yaw;
    const offsets: Array<[number, number]> = [
      [8, 4], [8, -4], [12, 0], [12, 8], [12, -8], [8, 8], [8, -8], [14, 4], [14, -4],
    ];
    for (const [dx, dz] of offsets) {
      const x = cx + dx;
      const z = cz + dz;
      if (this.world.colliders.queryCircle(x, z, 2.6).length > 0) continue;
      let blocked = false;
      for (const entry of this.vehicles.vehicles) {
        if (entry === exclude || entry.physics.destroyed) continue;
        if (Math.hypot(entry.physics.x - x, entry.physics.z - z) < 6) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { x, z, heading };
    }
    return { x: cx + 9, z: cz + 5, heading };
  }

  /** Fahrzeug in der Werkstatt wechseln: altes Auto parken, neues herbringen und einsteigen. */
  private switchVehicleAtWorkshop(specId: string): void {
    const def = SHOP_BY_ID.workshop;
    const old = this.targetVehicle();
    let x = this.player.controller.position.x;
    let z = this.player.controller.position.z;
    let heading = def.yaw;
    if (old) {
      x = old.physics.x;
      z = old.physics.z;
      heading = old.physics.heading;
    }
    const savedTuning = sanitizeTuning(this.save.state.garage.tuning[specId]);

    if (old && old.physics.spec.id !== specId) {
      const spot = this.findParkSpot(def.x, def.z, old);
      old.physics.reset(spot.x, spot.z, spot.heading);
      old.physics.health = old.physics.spec.maxHealth;
      old.rig.root.position.set(spot.x, 0, spot.z);
      old.rig.root.rotation.y = spot.heading;
    }

    let target = this.vehicles.vehicles.find(
      (entry) => entry.physics.spec.id === specId && !entry.physics.destroyed,
    );
    if (target && target !== old) {
      target.physics.reset(x, z, heading);
      this.vehicles.setTuning(target, savedTuning);
    } else if (!target) {
      target = this.vehicles.spawnVehicle(specId, x, z, heading, savedTuning);
    }
    if (target) {
      this.vehicles.enterVehicle(target);
      this.player.setOnFoot(false);
    }
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger'): void {
    this.bus.emit('onNotification', { text, tone, durationMs: 2400 });
  }
}
