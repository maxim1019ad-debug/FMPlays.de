import * as THREE from 'three';
import { SfxAudio } from '../audio/SfxAudio';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import { VehicleTemplateCache } from '../vehicle/VehicleAssets';
import { VehicleRig } from '../vehicle/VehicleRig';
import { VEHICLE_SPECS } from '../vehicle/vehicleData';
import { vehiclePrice } from '../vehicle/tuning';
import type { World } from '../world';
import {
  AUTOHAUS_DISPLAY,
  AUTOHAUS_NAME,
  AUTOHAUS_OWNER,
  evaluateAutohausAction,
  getAutohausActions,
  type AutohausAction,
  type AutohausContext,
} from './interiorData';

export interface AutohausOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  audio: AudioEngine;
  player: PlayerModule;
  save: SaveManager;
  world: World;
  root: HTMLElement;
}

function formatCash(value: number): string {
  return `$${Math.round(Math.max(0, value)).toLocaleString('de-DE')}`;
}

function makePriceSignTexture(name: string, classLabel: string, price: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(7, 12, 22, 0.95)';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#35d7ff';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 240);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#eaf7ff';
    ctx.font = '800 46px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(name, 256, 60, 460);
    ctx.fillStyle = '#9fb6cc';
    ctx.font = '600 26px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(classLabel, 256, 112, 460);
    ctx.fillStyle = '#35d7ff';
    ctx.font = '800 62px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${price.toLocaleString('de-DE')} $`, 256, 178, 460);
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('AUTOHAUS NEON BAY', 256, 228);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Autohaus "Autohaus Neon Bay" (Inhaber Herr Brandt):
 * - Ausstellung vor dem Haus: 6 echte Fahrzeuge als CC0-GLB mit Preisschildern.
 * - Verkaufs-/Ankaufpanel an der Theke (öffnet aus Interiors.ts).
 * - Kaufen legt das Auto in die bestehende Garage im Spielstand, Verkauf bringt 60 %.
 */
export class Autohaus {
  private readonly opts: AutohausOptions;
  private readonly sfx: SfxAudio;
  private readonly templates = new VehicleTemplateCache();
  private readonly rigs: VehicleRig[] = [];
  private readonly signTextures: THREE.CanvasTexture[] = [];
  private readonly signMaterials: THREE.Material[] = [];
  private readonly signGroup = new THREE.Group();

  private readonly panelEl: HTMLDivElement;
  private readonly subEl: HTMLDivElement;
  private readonly msgEl: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly closeBtn: HTMLButtonElement;

  private open = false;
  private options: AutohausAction[] = [];
  private selectedIndex = 0;
  private renderedKey = '';
  private refreshTimer = 0;
  private disposed = false;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.open) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
    } else if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      if (this.options.length === 0) return;
      const dir = event.code === 'ArrowDown' ? 1 : -1;
      this.selectedIndex = (this.selectedIndex + dir + this.options.length) % this.options.length;
      this.renderPanel();
    } else if (event.code === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      this.activateSelected();
    }
  };

  constructor(options: AutohausOptions) {
    this.opts = options;
    this.sfx = new SfxAudio(options.audio);

    this.buildDisplay();

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-shop-panel wg-autohaus';
    this.panelEl.hidden = true;
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.setAttribute('aria-label', AUTOHAUS_NAME);

    const head = document.createElement('div');
    head.className = 'wg-shop-panel__head';
    const title = document.createElement('div');
    title.className = 'wg-shop-panel__title';
    title.textContent = AUTOHAUS_NAME;
    this.subEl = document.createElement('div');
    this.subEl.className = 'wg-shop-panel__sub';
    head.append(title, this.subEl);

    const note = document.createElement('div');
    note.className = 'wg-autohaus__note';
    note.textContent = `Inhaber ${AUTOHAUS_OWNER} · Ausstellung vor dem Haus · keine Probefahrt`;

    this.msgEl = document.createElement('div');
    this.msgEl.className = 'wg-autohaus__msg';
    this.msgEl.setAttribute('aria-live', 'polite');

    this.listEl = document.createElement('div');
    this.listEl.className = 'wg-shop-panel__list';

    const foot = document.createElement('div');
    foot.className = 'wg-shop-panel__foot';
    const tip = document.createElement('span');
    tip.className = 'wg-shop-panel__tip';
    tip.textContent = 'Enter = auswählen · Pfeile = wechseln · Verkauf = 60 %';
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
    this.panelEl.append(head, note, this.msgEl, this.listEl, foot);
    options.root.appendChild(this.panelEl);

    window.addEventListener('keydown', this.handleKeyDown);
  }

  get isPanelOpen(): boolean {
    return this.open;
  }

  openPanel(): void {
    if (this.disposed) return;
    this.open = true;
    this.selectedIndex = 0;
    this.renderedKey = '';
    this.msgEl.textContent = '';
    this.msgEl.classList.remove('is-warn', 'is-ok');
    this.panelEl.hidden = false;
    this.refreshTimer = 0.3;
    this.refreshPanel(true);
    this.opts.audio.playUiClick(660);
  }

  closePanel(): void {
    if (!this.open) return;
    this.open = false;
    this.panelEl.hidden = true;
    this.renderedKey = '';
  }

  activateSelected(): void {
    if (!this.open) return;
    const action = this.options[this.selectedIndex];
    if (!action) return;
    this.run(action.id);
  }

  update(dt: number): void {
    if (this.disposed || !this.open) return;
    const step = Math.min(Math.max(dt, 0), 0.1);
    this.refreshTimer -= step;
    if (this.refreshTimer <= 0) {
      this.refreshTimer = 0.3;
      this.refreshPanel(false);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    for (const rig of this.rigs) {
      rig.dispose();
      rig.root.removeFromParent();
    }
    this.rigs.length = 0;
    this.signGroup.removeFromParent();
    for (const material of this.signMaterials) material.dispose();
    for (const texture of this.signTextures) texture.dispose();
    this.panelEl.remove();
    this.sfx.dispose();
  }

  // ------------------------------------------------------------ intern

  private buildDisplay(): void {
    const scene = this.opts.scene;
    this.signGroup.name = 'AutohausDisplay';
    scene.add(this.signGroup);

    for (const car of AUTOHAUS_DISPLAY) {
      const spec = VEHICLE_SPECS[car.specId];
      if (!spec) continue;
      const groundY = this.opts.world.getGroundHeight(car.x, car.z);
      const rig = new VehicleRig(spec);
      rig.root.position.set(car.x, groundY, car.z);
      rig.root.rotation.y = car.heading;
      scene.add(rig.root);
      this.rigs.push(rig);
      if (spec.glb) {
        void this.templates.load(spec.glb, spec).then((template) => {
          if (!template || this.disposed) return;
          rig.applyTemplate(template);
        });
      }

      // Preisschild vor dem Auto (zur Straße ausgerichtet).
      const price = vehiclePrice(car.specId) ?? 0;
      const texture = makePriceSignTexture(spec.name, spec.classLabel, price);
      this.signTextures.push(texture);
      const signMat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, side: THREE.DoubleSide });
      this.signMaterials.push(signMat);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), signMat);
      sign.position.set(car.x - 3.6, groundY + 1.85, car.z);
      sign.rotation.y = -Math.PI / 2;
      this.signGroup.add(sign);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.6, metalness: 0.4 });
      this.signMaterials.push(poleMat);
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 0.08), poleMat);
      pole.position.set(car.x - 3.58, groundY + 0.65, car.z);
      this.signGroup.add(pole);
    }
  }

  private buildContext(): AutohausContext {
    return {
      cash: this.opts.player.controller.cash,
      owned: [...this.opts.save.state.garage.owned],
    };
  }

  private refreshPanel(force: boolean): void {
    if (!this.open) return;
    const ctx = this.buildContext();
    this.options = getAutohausActions(ctx);
    if (this.selectedIndex >= this.options.length) this.selectedIndex = 0;
    const sub = `Bargeld ${formatCash(ctx.cash)} · Garage: ${ctx.owned.length} ${ctx.owned.length === 1 ? 'Auto' : 'Autos'}`;
    if (this.subEl.textContent !== sub) this.subEl.textContent = sub;
    let key = `${this.selectedIndex}`;
    for (const option of this.options) {
      key += `|${option.id}:${option.enabled ? 1 : 0}:${option.price}:${option.detail}`;
    }
    if (!force && key === this.renderedKey) return;
    this.renderPanel();
  }

  private renderPanel(): void {
    let key = `${this.selectedIndex}`;
    for (const option of this.options) {
      key += `|${option.id}:${option.enabled ? 1 : 0}:${option.price}:${option.detail}`;
    }
    this.renderedKey = key;
    this.listEl.replaceChildren();

    const addGroup = (text: string): void => {
      const label = document.createElement('div');
      label.className = 'wg-autohaus__group';
      label.textContent = text;
      this.listEl.appendChild(label);
    };

    let lastKind = '';
    for (let i = 0; i < this.options.length; i += 1) {
      const option = this.options[i]!;
      if (option.kind !== lastKind) {
        lastKind = option.kind;
        addGroup(option.kind === 'buy' ? 'Kaufen (Neuwagen)' : 'Verkaufen (60 % des Kaufpreises)');
      }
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

  private run(actionId: string): void {
    const result = evaluateAutohausAction(actionId, this.buildContext());
    if (!result.ok) {
      this.setMessage(result.message, 'warn');
      this.opts.audio.playUiClick(180);
      this.notify(result.message, 'warning');
      this.refreshPanel(true);
      return;
    }
    const effect = result.effect;
    const controller = this.opts.player.controller;
    if (effect.cashDelta !== 0) {
      controller.addCash(effect.cashDelta);
      this.opts.bus.emit('onCashTransaction', {
        label: effect.sound === 'sell' ? 'Autohaus: Verkauf' : 'Autohaus: Autokauf',
        amount: effect.cashDelta,
        kind: effect.sound === 'sell' ? 'sale' : 'purchase',
      });
    }
    if (effect.addOwned) this.opts.save.addOwnedVehicle(effect.addOwned);
    if (effect.removeOwned) this.opts.save.removeOwnedVehicle(effect.removeOwned);
    this.opts.save.updatePlayer({ cash: controller.cash });
    this.opts.save.save('manual');
    if (effect.sound === 'sell') this.sfx.playCash();
    else this.opts.audio.playPickup();
    this.setMessage(result.message, 'ok');
    this.notify(result.message, 'success');
    this.refreshPanel(true);
  }

  private setMessage(text: string, tone: 'ok' | 'warn'): void {
    this.msgEl.textContent = text;
    this.msgEl.classList.toggle('is-warn', tone === 'warn');
    this.msgEl.classList.toggle('is-ok', tone === 'ok');
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger'): void {
    this.opts.bus.emit('onNotification', { text, tone, durationMs: 2600 });
  }
}
