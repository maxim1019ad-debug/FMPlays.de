import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { enableBloom } from '../gfx/Materials';
import type { PlayerModule } from '../player/PlayerModule';
import type { PoliceSystem } from '../police';
import { starsForHeat } from '../police/wanted';
import type { SaveManager } from '../save/SaveManager';
import type { Minimap } from '../ui/Minimap';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { VfxSystem } from '../vfx/VfxSystem';
import type { World } from '../world';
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

  private nearShopId: ShopId | null = null;
  private openShopId: ShopId | null = null;
  private options: ShopOption[] = [];
  private selectedIndex = 0;
  private refreshTimer = 0;
  private hintTimer = 0;
  private renderedKey = '';
  private elapsed = 0;
  private disposed = false;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.openShopId) return;
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      if (this.options.length === 0) return;
      const dir = event.code === 'ArrowDown' ? 1 : -1;
      this.selectedIndex = (this.selectedIndex + dir + this.options.length) % this.options.length;
      this.renderPanel();
    } else if (event.code === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      // Gedrückt gehaltene Enter-Taste darf nicht mehrfach kaufen.
      if (event.repeat) return;
      this.activateSelected();
    } else if (event.code === 'Escape') {
      // Panel schließen; die Pause öffnet erst, wenn kein Panel offen ist (GameUi prüft isPanelOpen).
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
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

    this.ringGeometry = new THREE.TorusGeometry(2.4, 0.16, 8, 36);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.1, 0.1, 9, 8, 1, true);
    this.beamGeometry.translate(0, 4.5, 0);
    this.signGeometry = new THREE.PlaneGeometry(4.4, 1.4);

    for (const def of SHOPS) {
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

    options.minimap.setShops(SHOPS.map((def) => ({ x: def.x, z: def.z, color: def.accent })));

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
    foot.append(tip, this.closeBtn);
    this.panelEl.append(head, this.listEl, foot);
    options.root.appendChild(this.panelEl);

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

  /** Schließt ein offenes Panel (z. B. bei Neustart). */
  closePanel(): void {
    if (!this.openShopId) return;
    this.openShopId = null;
    this.panelEl.hidden = true;
    this.renderedKey = '';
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
      const openDef = SHOP_BY_ID[this.openShopId];
      const dist = Math.hypot(openDef.x - px, openDef.z - pz);
      if (dist > openDef.radius + PANEL_CLOSE_MARGIN) {
        this.closePanel();
      } else {
        this.refreshTimer -= step;
        if (this.refreshTimer <= 0) {
          this.refreshTimer = 0.25;
          this.refreshPanel();
        }
      }
    }

    if (this.input.wasPressed('interact')) {
      if (this.openShopId) {
        this.activateSelected();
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
    const ammo = {
      fists: combat.getAmmo('fists'),
      pistol: combat.getAmmo('pistol'),
      smg: combat.getAmmo('smg'),
      shotgun: combat.getAmmo('shotgun'),
    };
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
    this.refreshTimer = 0.25;
    this.panelEl.hidden = false;
    this.hintEl.hidden = true;
    this.refreshPanel();
    this.audio.playUiClick(660);
  }

  private refreshPanel(): void {
    if (!this.openShopId) return;
    const def = SHOP_BY_ID[this.openShopId];
    const ctx = this.buildContext();
    this.options = getShopOptions(def.id, ctx);
    if (this.selectedIndex >= this.options.length) this.selectedIndex = 0;
    if (this.titleEl.textContent !== def.name) this.titleEl.textContent = def.name;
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
        this.selectedIndex = i;
        this.activateSelected();
      });
      this.listEl.appendChild(btn);
    }
  }

  private activateSelected(): void {
    if (!this.openShopId) return;
    const option = this.options[this.selectedIndex];
    if (!option) return;
    this.buy(this.openShopId, option.id);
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
        physics.health = Math.max(1, Math.min(physics.spec.maxHealth, effect.vehicleHealth));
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

    // Zähler für Erfolge (Tuner, Schrauber, Stammgast).
    const stats = this.save.state.stats;
    if (effect.sound === 'repair') this.save.updateStats({ repairs: stats.repairs + 1 });
    else if (effect.sound === 'spray') this.save.updateStats({ repaints: stats.repaints + 1 });
    else if (effect.sound === 'eat') this.save.updateStats({ hotdogs: stats.hotdogs + 1 });

    this.save.updatePlayer({ cash: controller.cash, health: controller.health });
    this.save.save('manual');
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

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger'): void {
    this.bus.emit('onNotification', { text, tone, durationMs: 2400 });
  }
}
