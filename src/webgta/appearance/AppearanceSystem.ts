import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { SaveManager } from '../save/SaveManager';
import { CharacterPreview } from './CharacterPreview';
import {
  CLOTHING_ITEMS,
  CLOTHING_SLOT_LABELS,
  CLOTHING_SLOT_ORDER,
  HAIR_COLORS,
  HAIR_STYLES,
  applyOutfitSlot,
  buyOrEquipClothing,
  buyOrEquipHairColor,
  buyOrEquipHairStyle,
  clearOutfitSlot,
  currentLook,
  equipClothing,
  isClothingOwned,
  isHairColorOwned,
  isHairStyleOwned,
  itemsForSlot,
  saveOutfitSlot,
  type ClothingSlot,
  type WardrobeLook,
  type WardrobeSave,
} from './clothingData';
import './appearance.css';

export type AppearanceShopKind = 'clothing' | 'barber';
type WardrobeCategory = ClothingSlot | 'hairStyle' | 'hairColor';

export interface AppearanceSystemOptions {
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  audio: AudioEngine;
  save: SaveManager;
  getCash: () => number;
  /** Bucht Geld aufs Bargeld des Spielers (negativ = Ausgabe). */
  addCash: (delta: number, label: string) => void;
  /** Wird gerufen, wenn sich der Look geändert hat (Figur im Spiel aktualisieren). */
  onLookChange: () => void;
  isTouch?: () => boolean;
  onUiSound?: () => void;
}

interface PendingPurchase {
  kind: 'clothing' | 'hairStyle' | 'hairColor';
  id: string;
  label: string;
  price: number;
}

const CLOTHING_CATEGORIES: readonly { id: WardrobeCategory; label: string }[] = CLOTHING_SLOT_ORDER.map((slot) => ({
  id: slot,
  label: CLOTHING_SLOT_LABELS[slot],
}));
const BARBER_CATEGORIES: readonly { id: WardrobeCategory; label: string }[] = [
  { id: 'hairStyle', label: 'Haarschnitte' },
  { id: 'hairColor', label: 'Haarfarben' },
];

function hex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function cashText(value: number): string {
  return `$${Math.round(Math.max(0, Number.isFinite(value) ? value : 0))}`;
}

/**
 * Bekleidungsgeschäft und Friseur (v5.6): Panel mit Dreh-Vorschau an der 3D-Figur,
 * Auswahl nach Reitern, Kauf erst nach Bestätigung. Besitz, getragener Look,
 * Frisur und die drei Outfit-Plätze liegen im Save (appearance.wardrobe).
 */
export class AppearanceSystem {
  private readonly opts: AppearanceSystemOptions;
  private readonly panelEl: HTMLDivElement;
  private readonly titleEl: HTMLDivElement;
  private readonly subEl: HTMLDivElement;
  private readonly previewStage: HTMLDivElement;
  private readonly animEl: HTMLDivElement;
  private readonly tabsEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly msgEl: HTMLDivElement;
  private readonly confirmEl: HTMLDivElement;
  private readonly confirmTextEl: HTMLSpanElement;
  private readonly confirmBuyEl: HTMLButtonElement;
  private readonly closeBtn: HTMLButtonElement;

  private preview: CharacterPreview | null = null;
  private mode: AppearanceShopKind | null = null;
  private category: WardrobeCategory = 'top';
  private pending: PendingPurchase | null = null;
  private barberTimer = 0;
  private barberBusy = false;
  private renderedKey = '';
  private disposed = false;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.mode) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
    }
  };

  constructor(options: AppearanceSystemOptions) {
    this.opts = options;

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-wardrobe';
    this.panelEl.hidden = true;
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.setAttribute('aria-label', 'Kleidung und Frisur');

    const head = document.createElement('div');
    head.className = 'wg-wardrobe__head';
    const titleWrap = document.createElement('div');
    this.titleEl = document.createElement('div');
    this.titleEl.className = 'wg-wardrobe__title';
    this.subEl = document.createElement('div');
    this.subEl.className = 'wg-wardrobe__sub';
    titleWrap.append(this.titleEl, this.subEl);
    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.className = 'wg-wardrobe__close';
    this.closeBtn.textContent = 'Schließen';
    this.closeBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
    });
    head.append(titleWrap, this.closeBtn);

    const main = document.createElement('div');
    main.className = 'wg-wardrobe__main';
    this.previewStage = document.createElement('div');
    this.previewStage.className = 'wg-wardrobe__preview';
    this.animEl = document.createElement('div');
    this.animEl.className = 'wg-wardrobe__anim';
    this.animEl.hidden = true;
    this.animEl.innerHTML = '<span class="wg-wardrobe__scissors">✂</span><span class="wg-wardrobe__anim-text">Haarschnitt läuft …</span>';
    this.previewStage.appendChild(this.animEl);

    const right = document.createElement('div');
    right.className = 'wg-wardrobe__right';
    this.tabsEl = document.createElement('div');
    this.tabsEl.className = 'wg-wardrobe__tabs';
    this.tabsEl.setAttribute('role', 'tablist');
    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'wg-wardrobe__body';
    right.append(this.tabsEl, this.bodyEl);
    main.append(this.previewStage, right);

    this.confirmEl = document.createElement('div');
    this.confirmEl.className = 'wg-wardrobe__confirm';
    this.confirmEl.hidden = true;
    this.confirmTextEl = document.createElement('span');
    this.confirmTextEl.className = 'wg-wardrobe__confirm-text';
    this.confirmBuyEl = document.createElement('button');
    this.confirmBuyEl.type = 'button';
    this.confirmBuyEl.className = 'wg-wardrobe__buy';
    this.confirmBuyEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.confirmPending();
    });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'wg-wardrobe__cancel';
    cancel.textContent = 'Abbrechen';
    cancel.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cancelPending();
    });
    this.confirmEl.append(this.confirmTextEl, this.confirmBuyEl, cancel);

    this.msgEl = document.createElement('div');
    this.msgEl.className = 'wg-wardrobe__msg';
    this.msgEl.setAttribute('aria-live', 'polite');

    const foot = document.createElement('div');
    foot.className = 'wg-wardrobe__foot';
    foot.textContent = 'Vorschau dreht sich · Kauf erst nach Bestätigung · alles wird gespeichert · ESC schließt';

    this.panelEl.append(head, main, this.confirmEl, this.msgEl, foot);
    options.root.appendChild(this.panelEl);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  get isPanelOpen(): boolean {
    return this.mode !== null;
  }

  get currentMode(): AppearanceShopKind | null {
    return this.mode;
  }

  openShop(kind: AppearanceShopKind, title?: string): void {
    if (this.disposed) return;
    if (this.mode === kind) return;
    this.mode = kind;
    this.pending = null;
    this.barberBusy = false;
    this.animEl.hidden = true;
    this.category = kind === 'clothing' ? 'top' : 'hairStyle';
    this.titleEl.textContent = title ?? (kind === 'clothing' ? 'Bekleidungsgeschäft' : 'Friseur');
    this.msgEl.textContent = '';
    this.msgEl.classList.remove('is-warn');
    this.renderedKey = '';
    this.panelEl.hidden = false;

    this.preview?.dispose();
    this.previewStage.querySelector('canvas')?.remove();
    this.preview = new CharacterPreview(this.previewStage);
    this.preview.start();
    if (!this.preview.available) {
      const note = document.createElement('div');
      note.className = 'wg-wardrobe__no-preview';
      note.textContent = 'Vorschau nicht verfügbar';
      this.previewStage.appendChild(note);
    }
    this.updatePreview();
    this.renderTabs();
    this.refresh(true);
    this.opts.onUiSound?.();
    this.opts.audio.playUiClick(660);
  }

  closePanel(): void {
    if (!this.mode) return;
    this.mode = null;
    this.panelEl.hidden = true;
    this.pending = null;
    this.confirmEl.hidden = true;
    this.barberBusy = false;
    if (this.barberTimer) {
      window.clearTimeout(this.barberTimer);
      this.barberTimer = 0;
    }
    this.animEl.hidden = true;
    this.preview?.dispose();
    this.preview = null;
    this.renderedKey = '';
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.closePanel();
    window.removeEventListener('keydown', this.handleKeyDown);
    this.panelEl.remove();
  }

  // ------------------------------------------------------------ intern

  private cash(): number {
    return this.opts.getCash();
  }

  private stagedLook(): WardrobeLook {
    const wardrobe = this.opts.save.state.appearance.wardrobe;
    const look = currentLook(wardrobe);
    const pending = this.pending;
    if (!pending) return look;
    if (pending.kind === 'clothing') {
      const item = CLOTHING_ITEMS.find((entry) => entry.id === pending.id);
      if (!item) return look;
      if (item.slot === 'jacket') return { ...look, jacket: item.id };
      if (item.slot === 'hat') return { ...look, hat: item.id };
      return { ...look, [item.slot]: item.id };
    }
    if (pending.kind === 'hairStyle') {
      return { ...look, hairStyle: pending.id as WardrobeLook['hairStyle'] };
    }
    return { ...look, hairColor: pending.id };
  }

  private updatePreview(): void {
    this.preview?.setLook(this.stagedLook());
  }

  private setMessage(text: string, tone: 'ok' | 'warn'): void {
    this.msgEl.textContent = text;
    this.msgEl.classList.toggle('is-warn', tone === 'warn');
  }

  private renderTabs(): void {
    const categories = this.mode === 'barber' ? BARBER_CATEGORIES : CLOTHING_CATEGORIES;
    this.tabsEl.replaceChildren();
    for (const category of categories) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `wg-wardrobe__tab${category.id === this.category ? ' is-active' : ''}`;
      tab.textContent = category.label;
      tab.dataset.category = category.id;
      tab.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (this.barberBusy || this.category === category.id) return;
        this.category = category.id;
        this.pending = null;
        this.updatePreview();
        this.renderTabs();
        this.updateConfirm();
        this.refresh(true);
      });
      this.tabsEl.appendChild(tab);
    }
  }

  private refresh(force: boolean): void {
    if (!this.mode) return;
    const wardrobe = this.opts.save.state.appearance.wardrobe;
    const cash = this.cash();
    const sub = `${this.mode === 'clothing' ? 'Umkleide' : 'Salon'} · Bargeld ${cashText(cash)}`;
    if (this.subEl.textContent !== sub) this.subEl.textContent = sub;

    const entries = this.entriesFor(wardrobe);
    let key = `${this.mode}|${this.category}|${this.pending?.id ?? ''}|${cash}|${wardrobe.custom ? 1 : 0}`;
    for (const entry of entries) {
      key += `|${entry.id}:${entry.owned ? 1 : 0}:${entry.active ? 1 : 0}`;
    }
    key += `|${wardrobe.owned.join(',')}|${wardrobe.ownedHairStyles.join(',')}|${wardrobe.ownedHairColors.join(',')}`;
    if (!force && key === this.renderedKey) return;
    this.renderedKey = key;
    this.renderBody(entries);
    this.updateConfirm();
  }

  private entriesFor(
    wardrobe: WardrobeSave,
  ): Array<{ id: string; label: string; price: number; color: number; owned: boolean; active: boolean; detail: string }> {
    const pendingClothing = this.pending?.kind === 'clothing' ? this.pending.id : null;
    if (this.category === 'hairStyle') {
      const activeId = this.pending?.kind === 'hairStyle' ? this.pending.id : wardrobe.hairStyle;
      return HAIR_STYLES.map((style) => ({
        id: style.id,
        label: style.name,
        price: style.price,
        color: style.id === 'bald' ? 0x9a8a7a : 0x3a2a1e,
        owned: isHairStyleOwned(wardrobe, style.id),
        active: activeId === style.id,
        detail: `${style.description} · ${style.price} $`,
      }));
    }
    if (this.category === 'hairColor') {
      const activeId = this.pending?.kind === 'hairColor' ? this.pending.id : wardrobe.hairColor;
      return HAIR_COLORS.map((color) => ({
        id: color.id,
        label: color.name,
        price: color.price,
        color: color.color,
        owned: isHairColorOwned(wardrobe, color.id),
        active: activeId === color.id,
        detail: `${color.name} · ${color.price} $`,
      }));
    }
    const slot = this.category as ClothingSlot;
    const pendingInSlot = pendingClothing !== null && this.itemSlot(pendingClothing) === slot;
    const activeId = pendingInSlot ? pendingClothing : wardrobe.equipped[slot];
    return itemsForSlot(slot).map((item) => ({
      id: item.id,
      label: item.name,
      price: item.price,
      color: item.color,
      owned: isClothingOwned(wardrobe, item.id),
      active: activeId === item.id,
      detail: `${item.name} · ${item.price} $`,
    }));
  }

  private itemSlot(itemId: string): ClothingSlot | null {
    return CLOTHING_ITEMS.find((item) => item.id === itemId)?.slot ?? null;
  }

  private renderBody(
    entries: Array<{ id: string; label: string; price: number; color: number; owned: boolean; active: boolean; detail: string }>,
  ): void {
    this.bodyEl.replaceChildren();
    if (this.category === 'jacket' || this.category === 'hat') {
      const none = document.createElement('button');
      none.type = 'button';
      none.className = 'wg-wardrobe__item wg-wardrobe__item--none';
      const equipped = this.category === 'jacket'
        ? this.opts.save.state.appearance.wardrobe.equipped.jacket
        : this.opts.save.state.appearance.wardrobe.equipped.hat;
      if (equipped === null && !(this.pending && this.pending.kind === 'clothing' && this.itemSlot(this.pending.id) === this.category)) {
        none.classList.add('is-active');
      }
      none.dataset.item = 'none';
      const label = document.createElement('span');
      label.className = 'wg-wardrobe__item-label';
      label.textContent = this.category === 'jacket' ? 'Ohne Jacke' : 'Ohne Hut';
      none.appendChild(label);
      none.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (this.barberBusy) return;
        this.pending = null;
        this.applyWardrobe(equipClothing(this.opts.save.state.appearance.wardrobe, null, this.category as ClothingSlot), 0);
        this.setMessage(this.category === 'jacket' ? 'Jacke abgelegt.' : 'Hut abgelegt.', 'ok');
      });
      this.bodyEl.appendChild(none);
    }
    for (const entry of entries) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-wardrobe__item';
      if (entry.active) btn.classList.add('is-active');
      if (this.pending?.id === entry.id) btn.classList.add('is-pending');
      if (!entry.owned) btn.classList.add('is-buy');
      btn.dataset.item = entry.id;

      const swatch = document.createElement('span');
      swatch.className = 'wg-wardrobe__swatch';
      swatch.style.background = hex(entry.color);
      if (this.category === 'hairStyle') {
        swatch.textContent = entry.id === 'bald' ? '○' : entry.id === 'mohawk' ? '▲' : entry.id === 'long' ? '║' : entry.id === 'bun' ? '●' : '■';
      }
      const label = document.createElement('span');
      label.className = 'wg-wardrobe__item-label';
      label.textContent = entry.label;
      const price = document.createElement('span');
      price.className = 'wg-wardrobe__item-price';
      price.textContent = entry.owned ? (entry.active ? '✓' : 'Besitz') : cashText(entry.price);
      btn.append(swatch, label, price);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.selectEntry(entry.id);
      });
      this.bodyEl.appendChild(btn);
    }
  }

  private selectEntry(id: string): void {
    if (!this.mode || this.barberBusy) return;
    const wardrobe = this.opts.save.state.appearance.wardrobe;
    if (this.category === 'hairStyle') {
      this.selectHair(id, 'hairStyle', wardrobe);
      return;
    }
    if (this.category === 'hairColor') {
      this.selectHair(id, 'hairColor', wardrobe);
      return;
    }
    const item = CLOTHING_ITEMS.find((entry) => entry.id === id);
    if (!item) return;
    if (isClothingOwned(wardrobe, id)) {
      this.pending = null;
      this.updatePreview();
      this.applyWardrobe(equipClothing(wardrobe, id), 0);
      this.setMessage(`${item.name} angezogen.`, 'ok');
      return;
    }
    // Nicht im Besitz: nur Vorschau an der Figur, Kauf erst nach Bestätigung.
    this.pending = { kind: 'clothing', id, label: item.name, price: item.price };
    this.updatePreview();
    this.setMessage(`Vorschau: ${item.name} wird an der Figur gezeigt – bitte Kauf bestätigen oder abbrechen.`, 'ok');
    this.opts.onUiSound?.();
    this.refresh(true);
  }

  private selectHair(id: string, kind: 'hairStyle' | 'hairColor', wardrobe: WardrobeSave): void {
    const def = kind === 'hairStyle'
      ? HAIR_STYLES.find((entry) => entry.id === id)
      : HAIR_COLORS.find((entry) => entry.id === id);
    if (!def) return;
    const owned = kind === 'hairStyle' ? isHairStyleOwned(wardrobe, id) : isHairColorOwned(wardrobe, id);
    if (owned) {
      this.pending = null;
      this.updatePreview();
      if (kind === 'hairStyle') {
        const result = buyOrEquipHairStyle(wardrobe, id, this.cash(), true);
        this.startBarberAnimation(result.wardrobe, result.message, 0);
      } else {
        const result = buyOrEquipHairColor(wardrobe, id, this.cash(), true);
        this.applyWardrobe(result.wardrobe, 0);
        this.setMessage(result.message, 'ok');
      }
      return;
    }
    this.pending = { kind, id, label: def.name, price: def.price };
    this.updatePreview();
    this.setMessage(`Vorschau: ${def.name} – bitte Kauf bestätigen oder abbrechen.`, 'ok');
    this.opts.onUiSound?.();
    this.refresh(true);
  }

  private updateConfirm(): void {
    const pending = this.pending;
    if (!pending || this.barberBusy) {
      this.confirmEl.hidden = true;
      return;
    }
    this.confirmEl.hidden = false;
    this.confirmTextEl.textContent = `Vorschau: ${pending.label} · ${cashText(pending.price)}`;
    this.confirmBuyEl.textContent = `Kaufen – ${cashText(pending.price)}`;
  }

  private cancelPending(): void {
    if (!this.pending || this.barberBusy) return;
    this.pending = null;
    this.updatePreview();
    this.setMessage('Kauf abgebrochen.', 'warn');
    this.opts.onUiSound?.();
    this.refresh(true);
  }

  private confirmPending(): void {
    const pending = this.pending;
    if (!pending || this.barberBusy || !this.mode) return;
    const wardrobe = this.opts.save.state.appearance.wardrobe;
    const cash = this.cash();
    if (pending.kind === 'clothing') {
      const result = buyOrEquipClothing(wardrobe, pending.id, cash, true);
      if (!result.ok) {
        this.setMessage(result.message, 'warn');
        this.opts.bus.emit('onNotification', { text: result.message, tone: 'warning', durationMs: 1800 });
        this.refresh(true);
        return;
      }
      this.pending = null;
      this.updatePreview();
      this.applyWardrobe(result.wardrobe, result.cashDelta, `Kleidung: ${pending.label}`);
      this.setMessage(result.message, 'ok');
      return;
    }
    if (pending.kind === 'hairStyle') {
      const result = buyOrEquipHairStyle(wardrobe, pending.id, cash, true);
      if (!result.ok) {
        this.setMessage(result.message, 'warn');
        this.opts.bus.emit('onNotification', { text: result.message, tone: 'warning', durationMs: 1800 });
        this.refresh(true);
        return;
      }
      this.pending = null;
      this.startBarberAnimation(result.wardrobe, result.message, result.cashDelta);
      return;
    }
    const result = buyOrEquipHairColor(wardrobe, pending.id, cash, true);
    if (!result.ok) {
      this.setMessage(result.message, 'warn');
      this.opts.bus.emit('onNotification', { text: result.message, tone: 'warning', durationMs: 1800 });
      this.refresh(true);
      return;
    }
    this.pending = null;
    this.updatePreview();
    this.applyWardrobe(result.wardrobe, result.cashDelta, `Friseur: ${pending.label}`);
    this.setMessage(result.message, 'ok');
  }

  /** Kurze Friseur-Animation im Laden, danach wird der neue Schnitt angewendet. */
  private startBarberAnimation(nextWardrobe: WardrobeSave, message: string, cashDelta: number): void {
    this.barberBusy = true;
    this.confirmEl.hidden = true;
    this.animEl.hidden = false;
    this.animEl.classList.remove('is-run');
    void this.animEl.offsetWidth;
    this.animEl.classList.add('is-run');
    this.setMessage('Haarschnitt läuft …', 'ok');
    this.refresh(true);
    if (this.barberTimer) window.clearTimeout(this.barberTimer);
    this.barberTimer = window.setTimeout(() => {
      this.barberTimer = 0;
      this.barberBusy = false;
      this.animEl.hidden = true;
      this.animEl.classList.remove('is-run');
      this.applyWardrobe(nextWardrobe, cashDelta, 'Friseur: Haarschnitt', true);
      this.setMessage(message, 'ok');
    }, 1400);
  }

  private applyWardrobe(wardrobe: WardrobeSave, cashDelta: number, label?: string, keepMessage = false): void {
    const save = this.opts.save;
    save.updateWardrobe(wardrobe);
    if (cashDelta !== 0) {
      this.opts.addCash(cashDelta, label ?? 'Kleidung');
    }
    save.save('manual');
    this.opts.onLookChange();
    this.updatePreview();
    if (!keepMessage) this.refresh(true);
    else this.refresh(true);
    if (!this.pending) this.confirmEl.hidden = true;
  }

  // ------------------------------------------------------------ Outfit-Plätze (nur für Debug/Tests der Logik)

  saveSlot(index: number): void {
    const result = saveOutfitSlot(this.opts.save.state.appearance.wardrobe, index);
    if (!result.ok) return;
    this.opts.save.updateWardrobe(result.wardrobe);
    this.opts.save.save('manual');
    this.opts.onLookChange();
    this.setMessage(result.message, 'ok');
    this.refresh(true);
  }

  applySlot(index: number): void {
    const result = applyOutfitSlot(this.opts.save.state.appearance.wardrobe, index);
    if (!result.ok) return;
    this.applyWardrobe(result.wardrobe, 0, `Outfit ${index + 1}`);
    this.setMessage(result.message, 'ok');
  }

  clearSlot(index: number): void {
    const next = clearOutfitSlot(this.opts.save.state.appearance.wardrobe, index);
    this.opts.save.updateWardrobe(next);
    this.opts.save.save('manual');
    this.refresh(true);
  }

  /** Debug/Tests: Reiter wählen und Eintrag antippen (wie ein Klick im Panel). */
  debugSelect(category: WardrobeCategory, id: string): boolean {
    if (!this.mode) return false;
    const valid = this.mode === 'barber'
      ? category === 'hairStyle' || category === 'hairColor'
      : (CLOTHING_SLOT_ORDER as readonly string[]).includes(category);
    if (!valid) return false;
    if (this.category !== category) {
      this.category = category;
      this.pending = null;
      this.renderTabs();
    }
    this.selectEntry(id);
    return true;
  }

  debugConfirm(): boolean {
    if (!this.pending) return false;
    this.confirmPending();
    return true;
  }

  debugCancel(): boolean {
    if (!this.pending) return false;
    this.cancelPending();
    return true;
  }

  getDebugState(): {
    open: boolean;
    mode: AppearanceShopKind | null;
    category: WardrobeCategory;
    pending: PendingPurchase | null;
    look: WardrobeLook;
    owned: string[];
    slots: Array<WardrobeLook | null>;
  } | null {
    const wardrobe = this.opts.save.state.appearance.wardrobe;
    return {
      open: this.isPanelOpen,
      mode: this.mode,
      category: this.category,
      pending: this.pending ? { ...this.pending } : null,
      look: currentLook(wardrobe),
      owned: [...wardrobe.owned],
      slots: wardrobe.slots.map((slot) => (slot ? { ...slot } : null)),
    };
  }
}
