import type { AudioEngine } from '../core/AudioEngine.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import { PAINT_TONES } from '../vehicle/tuning.ts';
import {
  WORKSHOP_BUSINESS,
  WORKSHOP_LEVEL_LABELS,
  buyWorkshopBusiness,
  collectWorkshopIncome,
  evaluateWorkshopService,
  getWorkshopBusinessView,
  hireWorkshopEmployee,
  paintServiceCost,
  repairServiceCost,
  syncWorkshopBusinessDays,
  tuneServiceCost,
  upgradeWorkshopBusiness,
  type WorkshopBusinessSave,
  type WorkshopServiceRequest,
} from './workshopBusinessData.ts';
import './workshopBusiness.css';

export interface WorkshopBusinessSystemOptions {
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  getDay: () => number;
  getCash: () => number;
  addCash: (delta: number, label: string) => void;
  isPaused: () => boolean;
  isBlocked: () => boolean;
  onOpenChange: (open: boolean) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Nächstes Fahrzeug in Reichweite: aktives Auto oder das nächste im Umkreis von 12 m. */
function findServiceVehicle(vehicles: VehicleManager, px: number, pz: number): { entry: NonNullable<VehicleManager['active']>; distance: number } | null {
  if (vehicles.active) return { entry: vehicles.active, distance: 0 };
  let best: { entry: NonNullable<VehicleManager['active']>; distance: number } | null = null;
  for (const entry of vehicles.vehicles) {
    if (entry.physics.destroyed) continue;
    const d = Math.hypot(entry.physics.x - px, entry.physics.z - pz);
    if (d <= 12 && (!best || d < best.distance)) best = { entry, distance: d };
  }
  return best;
}

/**
 * Werkstatt als eigener Betrieb (v7.5):
 * - Knopf „Werkstatt“ öffnet Kauf/Ausbau/Angestellter/Abholen und Leistungen.
 * - Reparieren, Tunen, Lackieren gegen Geld am Auto in Reichweite/aktiven Auto.
 * - Angestellter bringt pro Spieltag Einnahmen (offen abholen).
 */
export class WorkshopBusinessSystem {
  private readonly o: WorkshopBusinessSystemOptions;
  private readonly fabEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private panelOpen = false;
  private message = '';
  private lastDay = -1;
  private disposed = false;
  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(options: WorkshopBusinessSystemOptions) {
    this.o = options;
    this.fabEl = el('button', 'wg-wshop-fab', 'Werkstatt');
    this.fabEl.type = 'button';
    this.fabEl.setAttribute('aria-label', 'Werkstatt Hafenkai öffnen');
    this.fabEl.dataset.wgWorkshopFab = 'true';
    this.fabEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.panelOpen) this.closePanel();
      else this.openPanel();
    });
    options.root.appendChild(this.fabEl);

    this.panelEl = el('div', 'wg-wshop-panel');
    this.panelEl.dataset.wgWorkshopPanel = 'true';
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.setAttribute('aria-label', WORKSHOP_BUSINESS.name);
    this.panelEl.hidden = true;
    this.panelEl.addEventListener('click', (event) => this.handleClick(event));
    options.root.appendChild(this.panelEl);

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && this.panelOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.closePanel();
      }
    };
    window.addEventListener('keydown', this.onKeyDown, true);
    this.syncDay(false);
  }

  private get save(): SaveManager {
    return this.o.save;
  }

  get isPanelOpen(): boolean {
    return this.panelOpen;
  }

  syncFromSave(): void {
    if (this.disposed) return;
    this.closePanel();
    this.message = '';
    this.lastDay = -1;
    this.syncDay(false);
  }

  openPanel(): void {
    if (this.disposed || this.panelOpen) return;
    if (this.o.isPaused()) return;
    this.syncDay(true);
    this.panelOpen = true;
    this.panelEl.hidden = false;
    this.o.onOpenChange(true);
    this.o.audio.playUiClick(760);
    this.render();
  }

  closePanel(): void {
    if (!this.panelOpen) return;
    this.panelOpen = false;
    this.panelEl.hidden = true;
    this.panelEl.replaceChildren();
    this.o.onOpenChange(false);
  }

  update(_dt: number): void {
    if (this.disposed) return;
    this.syncDay(false);
    if (this.panelOpen && (this.o.isPaused() || this.o.isBlocked())) this.closePanel();
  }

  /** Tageswechsel: Einnahmen des Angestellten offen gutschreiben (nicht still auszahlen). */
  private syncDay(render: boolean): void {
    const day = this.o.getDay();
    if (day === this.lastDay) return;
    const before = this.save.state.workshopBusiness;
    const synced = syncWorkshopBusinessDays(before, day);
    this.lastDay = day;
    if (
      synced.pending !== before.pending ||
      synced.lastSettledDay !== before.lastSettledDay ||
      synced.totalEarned !== before.totalEarned
    ) {
      this.save.updateWorkshopBusiness(synced);
    }
    if (render && this.panelOpen) this.render();
  }

  getDebugState(): Record<string, unknown> {
    const day = this.o.getDay();
    const view = getWorkshopBusinessView(this.save.state.workshopBusiness, day);
    const vehicle = findServiceVehicle(this.o.vehicles, this.o.player.controller.position.x, this.o.player.controller.position.z);
    return {
      panelOpen: this.panelOpen,
      day,
      cash: this.o.getCash(),
      message: this.message,
      view,
      save: { ...this.save.state.workshopBusiness },
      vehicle: vehicle
        ? {
            id: vehicle.entry.id,
            specId: vehicle.entry.physics.spec.id,
            name: vehicle.entry.physics.spec.name,
            health: vehicle.entry.physics.health,
            maxHealth: vehicle.entry.physics.spec.maxHealth,
            tuning: { ...vehicle.entry.physics.tuning },
          }
        : null,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.fabEl.remove();
    this.panelEl.remove();
  }

  private handleClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const button = target?.closest<HTMLButtonElement>('button[data-action]');
    if (!button || button.disabled) return;
    event.preventDefault();
    const action = button.dataset.action ?? '';
    const id = button.dataset.id ?? '';
    this.o.audio.playUiClick(960);
    const day = this.o.getDay();
    const cash = this.o.getCash();

    if (action === 'close') {
      this.closePanel();
      return;
    }
    if (action === 'buy') {
      const result = buyWorkshopBusiness(this.save.state.workshopBusiness, day, cash);
      this.applyBusinessResult(result);
      return;
    }
    if (action === 'upgrade') {
      const result = upgradeWorkshopBusiness(this.save.state.workshopBusiness, day, cash);
      this.applyBusinessResult(result);
      return;
    }
    if (action === 'hire') {
      const result = hireWorkshopEmployee(this.save.state.workshopBusiness, day, cash);
      this.applyBusinessResult(result);
      return;
    }
    if (action === 'collect') {
      const result = collectWorkshopIncome(this.save.state.workshopBusiness, day);
      if (result.ok) {
        this.save.updateWorkshopBusiness(result.save);
        this.o.addCash(result.cashDelta, 'Werkstatt: Einnahmen abgeholt');
        this.save.save('auto');
        this.o.audio.playPickup();
      }
      this.message = result.message;
      this.render();
      return;
    }
    if (action === 'service') {
      this.performService(id);
      return;
    }
  }

  private applyBusinessResult(result: { ok: boolean; message: string; cashDelta: number; save: WorkshopBusinessSave }): void {
    if (result.ok) {
      this.save.updateWorkshopBusiness(result.save);
      if (result.cashDelta !== 0) {
        this.o.addCash(result.cashDelta, result.cashDelta < 0 ? 'Werkstatt Hafenkai' : 'Werkstatt: Einnahmen');
      }
      this.save.save('auto');
      this.o.audio.playPickup();
    }
    this.message = result.message;
    this.render();
  }

  private performService(kind: string): void {
    const pos = this.o.player.controller.position;
    const found = findServiceVehicle(this.o.vehicles, pos.x, pos.z);
    if (!found) {
      this.message = 'Kein Auto in Reichweite – stell dich mit deinem Auto zur Werkstatt.';
      this.render();
      return;
    }
    const entry = found.entry;
    const physics = entry.physics;
    const save = this.save.state.workshopBusiness;
    let request: WorkshopServiceRequest;
    if (kind === 'repair') {
      request = { kind: 'repair', health: physics.health, maxHealth: physics.spec.maxHealth };
    } else if (kind === 'engine' || kind === 'turbo' || kind === 'brakes') {
      request = { kind: 'tune', part: kind, tuning: physics.tuning };
    } else if (kind === 'paint') {
      const tone = PAINT_TONES[(save.servicesDone + save.level) % PAINT_TONES.length]!;
      request = { kind: 'paint', tuning: physics.tuning, finish: save.servicesDone % 3 === 0 ? 'gloss' : save.servicesDone % 3 === 1 ? 'metallic' : 'matte', toneId: tone.id };
    } else {
      return;
    }
    const result = evaluateWorkshopService(save, request, this.o.getCash());
    if (!result.ok) {
      this.message = result.message;
      this.render();
      return;
    }
    this.save.updateWorkshopBusiness(result.save);
    this.o.addCash(-result.cost, `Werkstatt: ${kind === 'repair' ? 'Reparatur' : kind === 'paint' ? 'Lackierung' : 'Tuning'}`);
    if (result.repairTo !== undefined) {
      physics.health = Math.min(physics.spec.maxHealth, result.repairTo);
      physics.destroyed = false;
      entry.explodedHandled = false;
    }
    if (result.tuning) {
      this.o.vehicles.setTuning(entry, result.tuning);
      if (result.tuning.color !== null) entry.rig.setBodyColor(result.tuning.color);
      this.save.setVehicleTuning(physics.spec.id, result.tuning);
    }
    this.save.save('auto');
    this.o.audio.playPickup();
    this.message = result.message;
    this.o.bus.emit('onNotification', { text: `Werkstatt: ${result.message}`, tone: 'success', durationMs: 2800 });
    this.render();
  }

  private render(): void {
    if (!this.panelOpen) return;
    const day = this.o.getDay();
    const cash = this.o.getCash();
    const save = this.save.state.workshopBusiness;
    const view = getWorkshopBusinessView(save, day);
    const vehicle = findServiceVehicle(this.o.vehicles, this.o.player.controller.position.x, this.o.player.controller.position.z);

    const head = el('div', 'wg-wshop-panel__head');
    const titles = el('div', 'wg-wshop-panel__titles');
    titles.append(el('span', 'wg-wshop-panel__title', WORKSHOP_BUSINESS.name));
    titles.append(el('span', 'wg-wshop-panel__sub', `${WORKSHOP_BUSINESS.district} · Spieltag ${day}`));
    const closeBtn = el('button', 'wg-wshop-close', '✕');
    closeBtn.type = 'button';
    closeBtn.dataset.action = 'close';
    closeBtn.setAttribute('aria-label', 'Schließen');
    head.append(titles, closeBtn);

    const body = el('div', 'wg-wshop-body');
    if (this.message) body.append(el('div', 'wg-wshop-msg', this.message));

    if (!view.owned) {
      body.append(el('p', 'wg-wshop-note', `Kauf die Werkstatt für $${WORKSHOP_BUSINESS.price}. Danach reparierst, tunst und lackierst du deine Autos günstiger und stellst einen Angestellten ein, der pro Spieltag Einnahmen bringt.`));
      const buy = el('button', `wg-wshop-btn wg-wshop-btn--primary`, `Werkstatt kaufen · $${WORKSHOP_BUSINESS.price}`);
      buy.type = 'button';
      buy.dataset.action = 'buy';
      if (cash < WORKSHOP_BUSINESS.price) {
        buy.disabled = true;
        buy.textContent = `Zu wenig Geld (${WORKSHOP_BUSINESS.price} $)`;
      }
      body.append(buy);
    } else {
      const status = el('div', 'wg-wshop-status');
      status.append(el('span', 'wg-wshop-status__line', `Stufe ${view.level}: ${WORKSHOP_LEVEL_LABELS[view.level - 1] ?? ''}`));
      status.append(el('span', 'wg-wshop-status__line', `Stellplätze: ${view.bays} · Angestellter: ${view.employeeHired ? `aktiv (${view.employeeIncome} $ pro Spieltag)` : 'nicht eingestellt'}`));
      status.append(el('span', 'wg-wshop-status__line', `Offene Einnahmen: $${view.pending} · insgesamt verdient: $${view.totalEarned} · Leistungen: ${view.servicesDone}`));
      body.append(status);

      const bizBtns = el('div', 'wg-wshop-btns');
      if (view.upgradeCost !== null) {
        const up = el('button', 'wg-wshop-btn', `Ausbauen · $${view.upgradeCost} (${view.bays + 1} Plätze, ${WORKSHOP_BUSINESS.employeeIncome[Math.min(2, view.level)]} $/Tag)`);
        up.type = 'button';
        up.dataset.action = 'upgrade';
        up.disabled = cash < view.upgradeCost;
        bizBtns.append(up);
      } else {
        bizBtns.append(el('span', 'wg-wshop-max', 'Maximal ausgebaut (3 Plätze)'));
      }
      if (!view.employeeHired) {
        const hire = el('button', 'wg-wshop-btn', `Angestellten einstellen · $${WORKSHOP_BUSINESS.employeeHireCost}`);
        hire.type = 'button';
        hire.dataset.action = 'hire';
        hire.disabled = cash < WORKSHOP_BUSINESS.employeeHireCost;
        bizBtns.append(hire);
      }
      if (view.pending > 0) {
        const collect = el('button', 'wg-wshop-btn wg-wshop-btn--primary', `Einnahmen abholen · +$${view.pending}`);
        collect.type = 'button';
        collect.dataset.action = 'collect';
        bizBtns.append(collect);
      }
      body.append(bizBtns);

      body.append(el('h3', 'wg-wshop-section', 'Leistungen am Auto'));
      if (!vehicle) {
        body.append(el('p', 'wg-wshop-empty', 'Kein Auto in Reichweite. Stell dich mit deinem Auto hierher oder setz dich hinein.'));
      } else {
        const info = el('div', 'wg-wshop-vehicle');
        const healthPct = Math.round((vehicle.entry.physics.health / Math.max(1, vehicle.entry.physics.spec.maxHealth)) * 100);
        info.append(el('span', 'wg-wshop-vehicle__name', `${vehicle.entry.physics.spec.name} · Zustand ${healthPct} %`));
        const repairCost = repairServiceCost(vehicle.entry.physics.health, vehicle.entry.physics.spec.maxHealth, view.level);
        const engine = tuneServiceCost('engine', vehicle.entry.physics.tuning, view.level);
        const turbo = tuneServiceCost('turbo', vehicle.entry.physics.tuning, view.level);
        const brakes = tuneServiceCost('brakes', vehicle.entry.physics.tuning, view.level);
        const paintCost = paintServiceCost('metallic', view.level);
        const serviceButtons: Array<[string, string, number | null]> = [
          ['repair', repairCost > 0 ? `Reparieren · $${repairCost}` : 'Voll repariert', repairCost > 0 ? repairCost : null],
          ['engine', engine ? `Motor Stufe ${engine.nextLevel} · $${engine.cost}` : 'Motor max.', engine ? engine.cost : null],
          ['turbo', turbo ? `Turbo Stufe ${turbo.nextLevel} · $${turbo.cost}` : 'Turbo max.', turbo ? turbo.cost : null],
          ['brakes', brakes ? `Bremsen Stufe ${brakes.nextLevel} · $${brakes.cost}` : 'Bremsen max.', brakes ? brakes.cost : null],
          ['paint', `Lackieren · $${paintCost}`, paintCost],
        ];
        const row = el('div', 'wg-wshop-btns');
        for (const [kind, label, cost] of serviceButtons) {
          const btn = el('button', 'wg-wshop-btn wg-wshop-btn--service', label);
          btn.type = 'button';
          btn.dataset.action = 'service';
          btn.dataset.id = kind;
          if (cost === null || cash < cost) btn.disabled = true;
          row.append(btn);
        }
        info.append(row);
        body.append(info);
      }
    }

    const foot = el('div', 'wg-wshop-foot');
    foot.append(el('span', 'wg-wshop-cash', `Bargeld: $${Math.round(cash)}`));
    foot.append(el('span', 'wg-wshop-foot__hint', 'Einnahmen des Angestellten landen beim Tageswechsel als offener Betrag und werden beim Abholen ausgezahlt.'));
    this.panelEl.replaceChildren(head, body, foot);
  }
}
