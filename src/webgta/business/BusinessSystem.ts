import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { INTERIOR_BY_ID, type InteriorId } from '../gameplay/interiorData';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import {
  BUSINESS_DEFS,
  BUSINESS_ORDER,
  businessForInterior,
  getBusinessView,
  totalPendingBusinessIncome,
  type BusinessActionResult,
  type BusinessId,
  type BusinessSave,
  buyBusiness,
  collectAllBusinesses,
  collectBusiness,
  completeBusinessTask,
  isBusinessId,
  MAX_BUSINESS_LEVEL,
  syncBusinessDays,
  upgradeBusiness,
} from './businessData';
import './business.css';

export interface BusinessSystemOptions {
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  save: SaveManager;
  getDay: () => number;
  getInteriorId: () => InteriorId | null;
  getCash: () => number;
  addCash: (delta: number, label: string) => void;
  isPaused: () => boolean;
  isDialogueOpen: () => boolean;
  isOtherPanelOpen: () => boolean;
  isPlaying: () => boolean;
  isTouch: () => boolean;
  onOpenChange?: (open: boolean) => void;
}

interface ActiveTask {
  id: BusinessId;
  elapsed: number;
  duration: number;
}

const STATION_RADIUS = 2.2;
const TASK_LEAVE_RADIUS = 3.4;

function formatCash(value: number): string {
  return `$${Math.round(Math.max(0, value)).toLocaleString('de-DE')}`;
}

/**
 * Eigene Firmen (ab v5.4): Verwaltung der 6 Betriebe.
 * - Firmen-Übersicht (Knopf „Firmen“ + Firmen-Tresen im Betrieb) mit Kauf, Ausbau, Abholen
 * - Tagesaufgabe am Tresen: E/AKTION startet die Interaktion (10–16 s), nur im Betrieb
 * - Betreten eines eigenen Betriebs holt offene Einnahmen automatisch ab
 * - Speicherung ausschließlich im lokalen Spielstand (kein Server, kein Echtgeld)
 */
export class BusinessSystem {
  private readonly opts: BusinessSystemOptions;
  private readonly fabEl: HTMLButtonElement;
  private readonly fabBadgeEl: HTMLSpanElement;
  private readonly hintEl: HTMLButtonElement;
  private readonly progressEl: HTMLDivElement;
  private readonly progressLabelEl: HTMLDivElement;
  private readonly progressFillEl: HTMLSpanElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelSubEl: HTMLDivElement;
  private readonly panelListEl: HTMLDivElement;
  private readonly panelMsgEl: HTMLParagraphElement;
  private readonly panelCollectAllBtn: HTMLButtonElement;
  private readonly panelCloseBtn: HTMLButtonElement;

  private panelOpen = false;
  private panelKey = '';
  private panelRefreshTimer = 0;
  private hintText = '';
  private lastSeenDay = -1;
  private lastInsideId: InteriorId | null = null;
  private task: ActiveTask | null = null;
  private disposed = false;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape' || !this.panelOpen) return;
    event.preventDefault();
    event.stopPropagation();
    this.closeOverview();
  };

  constructor(options: BusinessSystemOptions) {
    this.opts = options;

    // Kleiner Knopf für die Firmen-Übersicht (immer erreichbar, auch außerhalb der Betriebe).
    this.fabEl = document.createElement('button');
    this.fabEl.type = 'button';
    this.fabEl.className = 'wg-biz-open';
    this.fabEl.setAttribute('aria-label', 'Firmen-Übersicht öffnen');
    const fabText = document.createElement('span');
    fabText.textContent = 'Firmen';
    this.fabBadgeEl = document.createElement('span');
    this.fabBadgeEl.className = 'wg-biz-open__badge';
    this.fabBadgeEl.hidden = true;
    this.fabEl.append(fabText, this.fabBadgeEl);
    this.fabEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.panelOpen) this.closeOverview();
      else this.openOverview();
    });
    options.root.appendChild(this.fabEl);

    // Hinweis am Firmen-Tresen (PC: E, Handy: großer Knopf).
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-biz-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.activateStation();
    });
    options.root.appendChild(this.hintEl);

    // Fortschrittsanzeige der Tagesaufgabe.
    this.progressEl = document.createElement('div');
    this.progressEl.className = 'wg-biz-progress';
    this.progressEl.hidden = true;
    this.progressLabelEl = document.createElement('div');
    this.progressLabelEl.className = 'wg-biz-progress__label';
    const bar = document.createElement('div');
    bar.className = 'wg-biz-progress__bar';
    this.progressFillEl = document.createElement('span');
    this.progressFillEl.className = 'wg-biz-progress__fill';
    bar.appendChild(this.progressFillEl);
    this.progressEl.append(this.progressLabelEl, bar);
    options.root.appendChild(this.progressEl);

    // Übersicht aller Betriebe.
    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-biz-panel';
    this.panelEl.hidden = true;
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.setAttribute('aria-label', 'Meine Firmen');

    const head = document.createElement('div');
    head.className = 'wg-biz-panel__head';
    const titleWrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'wg-biz-panel__title';
    title.textContent = 'Meine Firmen';
    this.panelSubEl = document.createElement('div');
    this.panelSubEl.className = 'wg-biz-panel__sub';
    titleWrap.append(title, this.panelSubEl);
    const headBtns = document.createElement('div');
    headBtns.className = 'wg-biz-panel__headbtns';
    this.panelCollectAllBtn = document.createElement('button');
    this.panelCollectAllBtn.type = 'button';
    this.panelCollectAllBtn.className = 'wg-biz-btn wg-biz-btn--collect';
    this.panelCollectAllBtn.textContent = 'Alle abholen';
    this.panelCollectAllBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.activateAll();
    });
    this.panelCloseBtn = document.createElement('button');
    this.panelCloseBtn.type = 'button';
    this.panelCloseBtn.className = 'wg-biz-close';
    this.panelCloseBtn.textContent = '×';
    this.panelCloseBtn.setAttribute('aria-label', 'Firmen-Übersicht schließen');
    this.panelCloseBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeOverview();
    });
    headBtns.append(this.panelCollectAllBtn, this.panelCloseBtn);
    head.append(titleWrap, headBtns);

    this.panelListEl = document.createElement('div');
    this.panelListEl.className = 'wg-biz-panel__list';

    this.panelMsgEl = document.createElement('p');
    this.panelMsgEl.className = 'wg-biz-panel__msg';
    this.panelMsgEl.setAttribute('aria-live', 'polite');

    const foot = document.createElement('div');
    foot.className = 'wg-biz-panel__foot';
    foot.textContent = 'Tagesertrag kommt beim Tageswechsel dazu · Aufgabe am Firmen-Tresen (E/AKTION) = voller Ertrag · alles lokal im Spielstand';

    this.panelEl.append(head, this.panelListEl, this.panelMsgEl, foot);
    options.root.appendChild(this.panelEl);

    window.addEventListener('keydown', this.handleKeyDown);
    this.syncFromSave();
  }

  get isPanelOpen(): boolean {
    return this.panelOpen;
  }

  /** true, solange eine Tagesaufgabe läuft. */
  get isTaskActive(): boolean {
    return this.task !== null;
  }

  /** Nach Laden/Neustart: Zustand aus dem Spielstand übernehmen. */
  syncFromSave(): void {
    this.lastSeenDay = -1;
    this.lastInsideId = null;
    this.task = null;
    this.closeOverview();
    this.hideHint();
    this.hideProgress();
    this.updateFab();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    this.fabEl.remove();
    this.hintEl.remove();
    this.progressEl.remove();
    this.panelEl.remove();
  }

  openOverview(): void {
    if (this.panelOpen || this.disposed) return;
    this.panelOpen = true;
    this.panelEl.hidden = false;
    this.panelMsgEl.textContent = '';
    this.panelKey = '';
    this.hideHint();
    this.refreshPanel(true);
    this.opts.audio.playUiClick(660);
    this.opts.onOpenChange?.(true);
  }

  closeOverview(): void {
    if (!this.panelOpen) return;
    this.panelOpen = false;
    this.panelEl.hidden = true;
    this.opts.onOpenChange?.(false);
    this.opts.audio.playUiClick(420);
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.1);
    const day = this.currentDay();
    this.syncDays(day);

    const insideId = this.opts.getInteriorId();
    if (insideId !== this.lastInsideId) {
      const previous = this.lastInsideId;
      this.lastInsideId = insideId;
      if (this.task && previous !== insideId) this.cancelTask('Aufgabe abgebrochen – Betrieb verlassen');
      const entered = businessForInterior(insideId);
      if (entered) this.onEnterBusiness(entered);
    }

    const paused = this.opts.isPaused() || !this.opts.isPlaying();
    this.updateFab();
    if (paused) {
      this.hideHint();
      return;
    }

    if (this.panelOpen) {
      this.hideHint();
      this.panelRefreshTimer -= step;
      if (this.panelRefreshTimer <= 0) {
        this.panelRefreshTimer = 0.25;
        this.refreshPanel(false);
      }
      return;
    }

    const businessId = businessForInterior(insideId);
    const touch = this.opts.isTouch();
    this.hintEl.classList.toggle('is-touch', touch);

    if (this.task) {
      this.updateTask(step, insideId, touch);
      return;
    }

    if (!businessId || this.opts.isDialogueOpen() || this.opts.isOtherPanelOpen()) {
      this.hideHint();
      return;
    }

    if (!this.isNearStation(businessId)) {
      this.hideHint();
      return;
    }

    const view = getBusinessView(this.saveState(), businessId, day);
    if (view.owned) {
      if (view.taskDoneToday) {
        this.showHint(touch ? 'Firma verwalten' : 'E: Firma verwalten (Übersicht)');
      } else {
        const label = view.def.task.label;
        this.showHint(
          touch
            ? `${label} (${view.def.task.durationSec} s)`
            : `E: Aufgabe – ${label} (${view.def.task.durationSec} s)`,
        );
      }
    } else {
      this.showHint(
        touch
          ? `${view.price} $ · Betrieb kaufen`
          : `E: ${view.price} $ · ${view.def.kindLabel} kaufen (Übersicht)`,
      );
    }

    if (this.opts.input.wasPressed('interact')) {
      this.activateStation();
    }
  }

  /** Aufgabe/Firma am Tresen auslösen (E oder Tippen). */
  private activateStation(): void {
    const businessId = businessForInterior(this.opts.getInteriorId());
    if (!businessId) return;
    const day = this.currentDay();
    const view = getBusinessView(this.saveState(), businessId, day);
    if (view.owned && !view.taskDoneToday) {
      this.startTask(businessId);
    } else {
      this.openOverview();
    }
  }

  // ------------------------------------------------------------ Tagesaufgabe

  private startTask(id: BusinessId): void {
    const day = this.currentDay();
    const synced = syncBusinessDays(this.saveState(), day);
    const view = getBusinessView(synced, id, day);
    if (!view.owned) return;
    if (view.taskDoneToday) {
      this.notify(`Aufgabe heute schon erledigt: ${view.def.task.label}`, 'info');
      return;
    }
    this.task = { id, elapsed: 0, duration: view.def.task.durationSec };
    this.hideHint();
    this.updateProgressUi();
    this.progressEl.hidden = false;
    this.opts.audio.playUiClick(520);
  }

  private updateTask(step: number, insideId: InteriorId | null, touch: boolean): void {
    const task = this.task;
    if (!task) return;
    const def = this.currentDef(task.id);
    if (!def || insideId !== def.interior || !this.isNearStation(task.id, TASK_LEAVE_RADIUS)) {
      this.cancelTask('Aufgabe abgebrochen – am Tresen bleiben');
      return;
    }
    this.hideHint();
    if (this.opts.isDialogueOpen() || this.opts.isOtherPanelOpen()) {
      // Anderes Panel offen: Aufgabe ruht, Fortschritt bleibt.
      return;
    }
    task.elapsed = Math.min(task.duration, task.elapsed + step);
    this.progressEl.classList.toggle('is-touch', touch);
    this.updateProgressUi();
    if (task.elapsed >= task.duration) this.finishTask(task.id);
  }

  private finishTask(id: BusinessId): void {
    const day = this.currentDay();
    const result = completeBusinessTask(this.saveState(), id, day);
    if (!result.ok) {
      this.task = null;
      this.hideProgress();
      this.notify(result.message, 'warning');
      return;
    }
    this.applyState(result.save);
    this.task = null;
    this.hideProgress();
    this.opts.audio.playPickup();
    this.notify(result.message, 'success');
    this.opts.save.save('manual');
    if (this.panelOpen) this.refreshPanel(true);
  }

  private cancelTask(message: string): void {
    if (!this.task) return;
    this.task = null;
    this.hideProgress();
    this.notify(message, 'info');
  }

  private updateProgressUi(): void {
    const task = this.task;
    if (!task) return;
    const def = this.currentDef(task.id);
    if (!def) return;
    const pct = Math.min(100, Math.round((task.elapsed / task.duration) * 100));
    const remaining = Math.max(0, task.duration - task.elapsed);
    this.progressLabelEl.textContent = `${def.name}: ${def.task.label} … noch ${remaining.toFixed(1)} s`;
    this.progressFillEl.style.width = `${pct}%`;
  }

  private hideProgress(): void {
    if (!this.progressEl.hidden) this.progressEl.hidden = true;
    this.progressFillEl.style.width = '0%';
  }

  // ------------------------------------------------------------ Betreten / Einnahmen

  private onEnterBusiness(id: BusinessId): void {
    const day = this.currentDay();
    const state = syncBusinessDays(this.saveState(), day);
    if (state.lastSettledDay !== this.saveState().lastSettledDay) this.applyState(state);
    const view = getBusinessView(state, id, day);
    if (!view.owned) return;
    if (view.pending <= 0) return;
    this.collectBusinessIncome(id, 'enter');
  }

  private collectBusinessIncome(id: BusinessId, source: 'enter' | 'panel'): void {
    const day = this.currentDay();
    const result = collectBusiness(this.saveState(), id, day);
    if (!result.ok) {
      if (source === 'panel') this.notify(result.message, 'info');
      return;
    }
    this.applyResult(result, this.currentDef(id)?.name ?? 'Firma');
    this.opts.audio.playPickup();
    this.notify(
      source === 'enter' ? `${result.message} (beim Betreten eingesammelt)` : result.message,
      'success',
    );
    this.opts.save.save('manual');
    if (this.panelOpen) this.refreshPanel(true);
  }

  private activateAll(): void {
    const day = this.currentDay();
    const result = collectAllBusinesses(this.saveState(), day);
    if (!result.ok) {
      this.setPanelMessage(result.message, true);
      this.opts.audio.playUiClick(180);
      return;
    }
    this.applyResult(result, 'Firmen');
    this.opts.audio.playPickup();
    this.notify(result.message, 'success');
    this.opts.save.save('manual');
    this.setPanelMessage(result.message, false);
    this.refreshPanel(true);
  }

  private buy(id: BusinessId): void {
    const day = this.currentDay();
    const result = buyBusiness(this.saveState(), id, day, this.opts.getCash());
    if (!result.ok) {
      this.reject(result.message);
      return;
    }
    const def = this.currentDef(id);
    this.applyResult(result, def?.name ?? id);
    this.opts.audio.playPickup();
    this.notify(result.message, 'success');
    this.opts.save.save('manual');
    this.setPanelMessage(result.message, false);
    this.refreshPanel(true);
  }

  private upgrade(id: BusinessId): void {
    const day = this.currentDay();
    const result = upgradeBusiness(this.saveState(), id, day, this.opts.getCash());
    if (!result.ok) {
      this.reject(result.message);
      return;
    }
    this.applyResult(result, `${this.currentDef(id)?.name ?? id} Ausbau`);
    this.opts.audio.playPickup();
    this.notify(result.message, 'success');
    this.opts.save.save('manual');
    this.setPanelMessage(result.message, false);
    this.refreshPanel(true);
  }

  private reject(message: string): void {
    this.opts.audio.playUiClick(180);
    this.notify(message, 'warning');
    this.setPanelMessage(message, true);
  }

  private applyResult(result: BusinessActionResult, label: string): void {
    this.applyState(result.save);
    if (result.cashDelta !== 0) {
      this.opts.addCash(result.cashDelta, result.cashDelta > 0 ? `Firma: ${label}` : `Firma: ${label} kaufen`);
    }
  }

  private applyState(state: BusinessSave): void {
    this.opts.save.updateBusinesses(state);
  }

  // ------------------------------------------------------------ Übersicht

  private refreshPanel(force: boolean): void {
    if (!this.panelOpen) return;
    const day = this.currentDay();
    const state = this.syncDaysForView(day);
    const cash = this.opts.getCash();
    const pendingTotal = totalPendingBusinessIncome(state);
    const sub = `Tag ${day} · Bargeld ${formatCash(cash)} · Offen ${formatCash(pendingTotal)}`;
    if (this.panelSubEl.textContent !== sub) this.panelSubEl.textContent = sub;
    this.panelCollectAllBtn.disabled = pendingTotal <= 0;
    this.panelCollectAllBtn.hidden = pendingTotal <= 0;

    const views = BUSINESS_ORDER.map((id) => getBusinessView(state, id, day));
    let key = `${day}|${cash}|${pendingTotal}`;
    for (const view of views) {
      key += `|${view.def.id}:${view.owned ? 1 : 0}:${view.level}:${view.pending}:${view.taskDoneToday ? 1 : 0}:${view.upgradeCost ?? 0}`;
    }
    if (!force && key === this.panelKey) return;
    this.panelKey = key;
    this.panelListEl.replaceChildren();
    for (const view of views) {
      this.panelListEl.appendChild(this.buildBusinessRow(view, cash));
    }
  }

  private buildBusinessRow(view: ReturnType<typeof getBusinessView>, cash: number): HTMLDivElement {
    const { def } = view;
    const row = document.createElement('div');
    row.className = 'wg-biz-row';
    row.dataset.bizId = def.id;
    if (view.owned) row.classList.add('is-owned');

    const head = document.createElement('div');
    head.className = 'wg-biz-row__head';
    const nameWrap = document.createElement('div');
    const kind = document.createElement('div');
    kind.className = 'wg-biz-row__kind';
    kind.textContent = `${def.kindLabel} · ${def.district}`;
    const name = document.createElement('div');
    name.className = 'wg-biz-row__name';
    name.textContent = def.name;
    nameWrap.append(kind, name);
    const badge = document.createElement('span');
    badge.className = 'wg-biz-badge';
    badge.textContent = view.owned ? `Stufe ${view.level}/${MAX_BUSINESS_LEVEL}` : formatCash(view.price);
    if (!view.owned) badge.classList.add('is-price');
    head.append(nameWrap, badge);
    row.appendChild(head);

    const stats = document.createElement('div');
    stats.className = 'wg-biz-row__stats';
    const stat = (label: string, value: string, cls = ''): HTMLDivElement => {
      const el = document.createElement('div');
      el.className = `wg-biz-stat ${cls}`;
      const l = document.createElement('span');
      l.className = 'wg-biz-stat__label';
      l.textContent = label;
      const v = document.createElement('span');
      v.className = 'wg-biz-stat__value';
      v.textContent = value;
      el.append(l, v);
      return el;
    };
    if (view.owned) {
      stats.append(
        stat('Tagesertrag', `${formatCash(view.dailyFull)} mit Aufgabe`),
        stat('Ohne Aufgabe', formatCash(view.dailyReduced), 'is-warn'),
        stat('Offen zum Abholen', formatCash(view.pending), view.pending > 0 ? 'is-ready' : ''),
        stat('Aufgabe heute', view.taskDoneToday ? `✓ ${def.task.label}` : `${def.task.label} offen (${def.task.durationSec} s)`, view.taskDoneToday ? 'is-ok' : 'is-warn'),
      );
    } else {
      stats.append(
        stat('Kaufpreis', formatCash(def.price)),
        stat('Tagesertrag Stufe 1', formatCash(def.income[0]!)),
        stat('Lage', `${INTERIOR_BY_ID[def.interior]?.district ?? def.district} · Tür mit E`),
        stat('Aufgabe', `${def.task.label} (${def.task.durationSec} s)`),
      );
    }
    row.appendChild(stats);

    const actions = document.createElement('div');
    actions.className = 'wg-biz-row__actions';
    if (!view.owned) {
      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'wg-biz-btn wg-biz-btn--buy';
      buyBtn.dataset.bizAction = 'buy';
      buyBtn.textContent = `Kaufen – ${formatCash(def.price)}`;
      const affordable = cash >= def.price;
      buyBtn.disabled = !affordable;
      if (!affordable) buyBtn.title = 'Zu wenig Geld';
      buyBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.buy(def.id);
      });
      actions.appendChild(buyBtn);
    } else {
      const collectBtn = document.createElement('button');
      collectBtn.type = 'button';
      collectBtn.className = 'wg-biz-btn wg-biz-btn--collect';
      collectBtn.dataset.bizAction = 'collect';
      collectBtn.textContent = view.pending > 0 ? `Abholen +${formatCash(view.pending)}` : 'Nichts offen';
      collectBtn.disabled = view.pending <= 0;
      collectBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.collectBusinessIncome(def.id, 'panel');
      });
      actions.appendChild(collectBtn);

      const upgradeBtn = document.createElement('button');
      upgradeBtn.type = 'button';
      upgradeBtn.className = 'wg-biz-btn wg-biz-btn--upgrade';
      upgradeBtn.dataset.bizAction = 'upgrade';
      if (view.upgradeCost === null) {
        upgradeBtn.textContent = 'Maximal ausgebaut';
        upgradeBtn.disabled = true;
      } else {
        const nextIncome = def.income[view.level] ?? view.dailyFull;
        upgradeBtn.textContent = `Ausbau Stufe ${view.level + 1} – ${formatCash(view.upgradeCost)} (+${formatCash(nextIncome)}/Tag)`;
        upgradeBtn.disabled = cash < view.upgradeCost;
        if (upgradeBtn.disabled) upgradeBtn.title = 'Zu wenig Geld';
      }
      upgradeBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.upgrade(def.id);
      });
      actions.appendChild(upgradeBtn);
    }
    row.appendChild(actions);
    return row;
  }

  private setPanelMessage(text: string, warn: boolean): void {
    this.panelMsgEl.textContent = text;
    this.panelMsgEl.classList.toggle('is-warn', warn);
  }

  // ------------------------------------------------------------ Tresen / Hinweise

  private currentDef(id: BusinessId) {
    return BUSINESS_DEFS[id] ?? null;
  }

  private isNearStation(id: BusinessId, radius = STATION_RADIUS): boolean {
    const def = BUSINESS_DEFS[id];
    if (!def) return false;
    if (this.opts.getInteriorId() !== def.interior) return false;
    const interior = INTERIOR_BY_ID[def.interior];
    const pos = this.opts.player.controller.position;
    // Nicht mit Theke (Ladenpanel) oder Ausgang (Verlassen) kollidieren: dort hat E Vorrang.
    if (radius === STATION_RADIUS) {
      const counterFrontZ = -interior.depth / 2 + 3.35;
      const nearCounter = Math.hypot(pos.x, pos.z - counterFrontZ) <= 2.5;
      const exitZ = interior.depth / 2 - 2.4;
      const nearExit = Math.hypot(pos.x, pos.z - exitZ) <= 1.75;
      if (nearCounter || nearExit) return false;
    }
    return Math.hypot(pos.x - def.station.x, pos.z - def.station.z) <= radius;
  }

  private showHint(text: string): void {
    if (this.hintText !== text) {
      this.hintText = text;
      this.hintEl.textContent = text;
    }
    if (this.hintEl.hidden) this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
  }

  private updateFab(): void {
    const visible = this.opts.isPlaying() && !this.opts.isPaused();
    if (this.fabEl.hidden === visible) this.fabEl.hidden = !visible;
    const pending = totalPendingBusinessIncome(this.saveState());
    const showBadge = pending > 0;
    if (this.fabBadgeEl.hidden === showBadge) this.fabBadgeEl.hidden = !showBadge;
    if (showBadge) {
      const label = formatCash(pending);
      if (this.fabBadgeEl.textContent !== label) this.fabBadgeEl.textContent = label;
    }
  }

  // ------------------------------------------------------------ Tagesstand

  private currentDay(): number {
    const value = this.opts.getDay();
    return Math.max(1, Math.floor(Number.isFinite(value) ? value : 1));
  }

  private saveState(): BusinessSave {
    return this.opts.save.state.businesses;
  }

  private syncDays(day: number): void {
    // Nur beim Tageswechsel (oder nach dem Laden) abrechnen – nicht jeden Frame.
    if (day === this.lastSeenDay) return;
    const state = this.saveState();
    const synced = syncBusinessDays(state, day);
    this.lastSeenDay = day;
    if (synced.lastSettledDay !== state.lastSettledDay) {
      this.applyState(synced);
      this.updateFab();
      if (this.panelOpen) this.refreshPanel(true);
    }
  }

  /** Für die Anzeige: Tagesstand ohne zusätzlichen Save-Aufruf, falls schon aktuell. */
  private syncDaysForView(day: number): BusinessSave {
    const state = this.saveState();
    if (state.lastSettledDay === day - 1) {
      this.lastSeenDay = day;
      return state;
    }
    const synced = syncBusinessDays(state, day);
    if (synced.lastSettledDay !== state.lastSettledDay) {
      this.applyState(synced);
      return synced;
    }
    return state;
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning'): void {
    this.opts.bus.emit('onNotification', { text, tone, durationMs: 2800 });
  }

  // ------------------------------------------------------------ Debug

  getDebugState(): Record<string, unknown> {
    const day = this.currentDay();
    const state = this.syncDaysForView(day);
    return {
      day,
      panelOpen: this.panelOpen,
      taskActive: this.task ? { ...this.task } : null,
      lastSettledDay: state.lastSettledDay,
      totalPending: totalPendingBusinessIncome(state),
      totalEarned: state.totalEarned,
      tasksDone: state.tasksDone,
      businesses: BUSINESS_ORDER.map((id) => {
        const view = getBusinessView(state, id, day);
        return {
          id,
          name: view.def.name,
          owned: view.owned,
          level: view.level,
          price: view.def.price,
          upgradeCost: view.upgradeCost,
          dailyFull: view.dailyFull,
          dailyReduced: view.dailyReduced,
          pending: view.pending,
          taskDoneToday: view.taskDoneToday,
          lastTaskDay: view.state.lastTaskDay,
          station: { ...view.def.station },
          interior: view.def.interior,
          door: { x: INTERIOR_BY_ID[view.def.interior].doorX, z: INTERIOR_BY_ID[view.def.interior].doorZ },
        };
      }),
    };
  }

  debugOpen(): void {
    this.openOverview();
  }

  debugClose(): void {
    this.closeOverview();
  }

  debugBuy(id: BusinessId): boolean {
    this.buy(id);
    return this.saveState().businesses[id]?.owned === true;
  }

  debugUpgrade(id: BusinessId): boolean {
    this.upgrade(id);
    return true;
  }

  debugCollect(id: BusinessId): boolean {
    this.collectBusinessIncome(id, 'panel');
    return true;
  }

  debugCollectAll(): boolean {
    this.activateAll();
    return true;
  }

  debugCompleteTask(id: BusinessId): boolean {
    const day = this.currentDay();
    const result = completeBusinessTask(this.saveState(), id, day);
    if (!result.ok) {
      this.notify(result.message, 'warning');
      return false;
    }
    this.applyState(result.save);
    this.notify(result.message, 'success');
    this.opts.save.save('manual');
    if (this.panelOpen) this.refreshPanel(true);
    return true;
  }

  debugStartTask(id: BusinessId): boolean {
    if (!isBusinessId(id)) return false;
    this.startTask(id);
    return this.task?.id === id;
  }

  debugAdvanceTask(seconds: number): boolean {
    if (!this.task) return false;
    const task = this.task;
    task.elapsed = Math.min(task.duration, task.elapsed + Math.max(0, seconds));
    this.updateProgressUi();
    if (task.elapsed >= task.duration) this.finishTask(task.id);
    return true;
  }
}
