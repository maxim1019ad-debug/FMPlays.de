import type { WeaponId } from '../core/events';
import type { SaveManager } from '../save/SaveManager';
import {
  EQUIPMENT,
  UPGRADE_ORDER,
  WEAPON_UPGRADES,
  upgradeAvailable,
  upgradePrice,
  type EquipmentId,
  type WeaponUpgradeId,
} from '../player/equipment';
import {
  assignWeaponSlot,
  attachmentCatalog,
  buyAttachment,
  buyEquipment,
  equipmentCatalog,
  sellWeapon,
  weaponEffectLines,
  weaponSellPrice,
  type WeaponSlots,
} from '../player/armory';
import { WEAPONS, isGun } from '../player/playerConfig';
import './armory.css';

export interface ArmoryPanelOptions {
  root: HTMLElement;
  save: SaveManager;
  getCash: () => number;
  addCash: (delta: number) => void;
  /** Waffenliste, aktive Waffe oder Anbauteile haben sich geändert. */
  onWeaponsChanged?: (info: { soldWeapon?: WeaponId; active?: WeaponId }) => void;
  /** Ausrüstung geändert (Weste/Helm/Taschen). armor = neuer Schildwert einer Weste. */
  onEquipmentChanged?: (info: { armor?: number }) => void;
  onTransaction?: (label: string, amount: number) => void;
  onNotify: (text: string, tone: 'info' | 'success' | 'warning') => void;
  onSound?: () => void;
  onClose?: () => void;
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

function money(value: number): string {
  return `${Math.round(Math.max(0, value))} $`;
}

/**
 * Waffenkammer (ab v9.12): Waffen ansehen, Anbauteile anbauen, in einen von
 * zwei Waffenplätzen legen und verkaufen; Ausrüstung kaufen (im Waffenladen).
 * Wird zu Hause am Waffenschrank und an der Theke im Waffenladen geöffnet.
 * Reines DOM, Touch-Knöpfe mindestens 44 px, Panel hält Abstand zum HUD.
 */
export class ArmoryPanel {
  private readonly opts: ArmoryPanelOptions;
  private readonly rootEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;
  private readonly subEl: HTMLDivElement;
  private readonly msgEl: HTMLParagraphElement;
  private selected: WeaponId | null = null;
  private shopMode = false;
  private openFlag = false;
  private pendingSell: WeaponId | null = null;
  private message = '';
  private messageTone: 'info' | 'success' | 'warning' = 'info';

  constructor(options: ArmoryPanelOptions) {
    this.opts = options;
    this.rootEl = el('div', 'wg-armory');
    this.rootEl.hidden = true;
    this.rootEl.setAttribute('role', 'dialog');
    this.rootEl.setAttribute('aria-label', 'Waffenkammer');

    const head = el('div', 'wg-armory__head');
    const titleWrap = el('div', 'wg-armory__titlewrap');
    const title = el('div', 'wg-armory__title', 'Waffenkammer');
    this.subEl = el('div', 'wg-armory__sub', '');
    titleWrap.append(title, this.subEl);
    const close = el('button', 'wg-armory__close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Waffenkammer schließen');
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });
    head.append(titleWrap, close);

    this.bodyEl = el('div', 'wg-armory__body');
    this.msgEl = el('p', 'wg-armory__msg', '');
    this.rootEl.append(head, this.bodyEl, this.msgEl);
    options.root.appendChild(this.rootEl);
    // Escape schließt nur die Waffenkammer (nicht das Pausenmenü dahinter).
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.openFlag || event.code !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        this.close();
      },
      true,
    );
  }

  get isOpen(): boolean {
    return this.openFlag;
  }

  open(shopMode: boolean): void {
    this.shopMode = shopMode;
    this.openFlag = true;
    this.pendingSell = null;
    this.message = '';
    this.messageTone = 'info';
    this.rootEl.hidden = false;
    const owned = this.opts.save.state.weapons.owned;
    if (!this.selected || !owned.includes(this.selected)) {
      const slots = this.opts.save.state.equipment.weaponSlots;
      this.selected = slots[0] ?? slots[1] ?? owned.find((id) => id !== 'fists') ?? null;
    }
    this.render();
    this.opts.onSound?.();
  }

  close(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.pendingSell = null;
    this.rootEl.hidden = true;
    this.opts.onSound?.();
    this.opts.onClose?.();
  }

  private setMessage(text: string, tone: 'info' | 'success' | 'warning'): void {
    this.message = text;
    this.messageTone = tone;
    this.msgEl.textContent = text;
    this.msgEl.className = `wg-armory__msg is-${tone}`;
  }

  private loadout() {
    return this.opts.save.loadout;
  }

  private render(): void {
    const save = this.opts.save;
    const cash = this.opts.getCash();
    const owned = save.state.weapons.owned;
    const slots = save.state.equipment.weaponSlots;
    const upgrades = save.state.equipment.upgrades;
    const equipOwned = save.state.equipment.owned;

    this.subEl.textContent = `${this.shopMode ? 'Im Waffenladen' : 'Zu Hause'} · Bargeld ${money(cash)}`;
    this.msgEl.textContent = this.message;
    this.msgEl.className = `wg-armory__msg is-${this.messageTone}`;

    const fragment = document.createDocumentFragment();

    // Zwei Waffenplätze (Taste 1/2 im Spiel).
    const slotBar = el('div', 'wg-armory__slots');
    for (let i = 0; i < 2; i += 1) {
      const id = slots[i];
      const chip = el('div', `wg-armory__slot${id ? ' is-filled' : ''}`);
      chip.append(el('span', 'wg-armory__slot-label', `Platz ${i + 1}`));
      chip.append(el('strong', 'wg-armory__slot-name', id ? WEAPONS[id].name : 'leer'));
      slotBar.appendChild(chip);
    }
    fragment.appendChild(slotBar);

    // Waffenliste.
    const weaponIds = owned.filter((id) => id !== 'fists' && id in WEAPONS);
    if (weaponIds.length === 0) {
      fragment.appendChild(
        el('p', 'wg-armory__empty', 'Noch keine Waffe im Besitz. Waffen und Munition kaufst du im Waffenladen an der Theke.'),
      );
      this.bodyEl.replaceChildren(fragment);
      return;
    }
    if (!this.selected || !weaponIds.includes(this.selected)) {
      this.selected = slots[0] ?? slots[1] ?? weaponIds[0] ?? null;
    }
    const weaponId = this.selected as WeaponId;
    const def = WEAPONS[weaponId];

    const chips = el('div', 'wg-armory__weapons');
    for (const id of weaponIds) {
      const btn = el('button', `wg-armory__weapon${id === weaponId ? ' is-active' : ''}`);
      btn.type = 'button';
      btn.textContent = WEAPONS[id].name;
      btn.dataset.weapon = id;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.selected = id;
        this.pendingSell = null;
        this.opts.onSound?.();
        this.render();
      });
      chips.appendChild(btn);
    }
    fragment.appendChild(chips);

    // Gewählte Waffe: Name, Plätze, Verkauf.
    const detail = el('div', 'wg-armory__detail');
    const detailHead = el('div', 'wg-armory__detail-head');
    detailHead.append(el('strong', 'wg-armory__weapon-name', def.name));
    const inSlot = slots.indexOf(weaponId);
    detailHead.append(
      el('span', 'wg-armory__weapon-tag', inSlot >= 0 ? `Platz ${inSlot + 1}` : 'nicht ausgerüstet'),
    );
    detail.appendChild(detailHead);
    detail.appendChild(el('p', 'wg-armory__desc', def.description));

    const effectGrid = el('div', 'wg-armory__effects');
    for (const line of weaponEffectLines(weaponId, this.loadout())) {
      const row = el('div', `wg-armory__effect${line.modified ? ' is-modified' : ''}`);
      row.append(el('span', 'wg-armory__effect-label', line.label));
      row.append(el('strong', 'wg-armory__effect-value', line.value));
      effectGrid.appendChild(row);
    }
    detail.appendChild(effectGrid);

    const actions = el('div', 'wg-armory__actions');
    for (let i = 0; i < 2; i += 1) {
      const assigned = slots[i] === weaponId;
      const equipBtn = el(
        'button',
        `wg-armory__btn${assigned ? ' is-active' : ''}`,
        assigned ? `In Platz ${i + 1} ✓` : `In Platz ${i + 1}`,
      );
      equipBtn.type = 'button';
      equipBtn.dataset.action = `slot${i + 1}`;
      equipBtn.disabled = assigned;
      equipBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.equipSlot(i as 0 | 1, weaponId);
      });
      actions.appendChild(equipBtn);
    }
    if (inSlot >= 0) {
      const clearBtn = el('button', 'wg-armory__btn', 'Platz leeren');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.equipSlot(inSlot as 0 | 1, null);
      });
      actions.appendChild(clearBtn);
    }
    const sellPrice = weaponSellPrice(weaponId, upgrades);
    const selling = this.pendingSell === weaponId;
    const sellBtn = el(
      'button',
      `wg-armory__btn wg-armory__btn--sell${selling ? ' is-danger' : ''}`,
      selling ? `Wirklich verkaufen? +${money(sellPrice)}` : `Verkaufen (+${money(sellPrice)})`,
    );
    sellBtn.type = 'button';
    sellBtn.dataset.action = 'sell';
    sellBtn.disabled = sellPrice <= 0;
    sellBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.pendingSell !== weaponId) {
        this.pendingSell = weaponId;
        this.setMessage(`Verkauf bestätigen: ${def.name} bringt ${money(sellPrice)} (55 % Waffe, 50 % Anbauteile).`, 'warning');
        this.opts.onSound?.();
        this.render();
        return;
      }
      this.sell(weaponId);
    });
    actions.appendChild(sellBtn);
    detail.appendChild(actions);
    fragment.appendChild(detail);

    // Anbauteile.
    fragment.appendChild(el('div', 'wg-armory__section', 'Anbauteile'));
    const attachments = el('div', 'wg-armory__list');
    const catalog = upgradeAvailable(weaponId, 'scope') || upgradeAvailable(weaponId, 'camo')
      ? attachmentCatalog(weaponId, this.loadout(), owned)
      : [];
    if (catalog.length === 0) {
      attachments.appendChild(el('p', 'wg-armory__hint', 'Für diese Waffe gibt es keine Anbauteile.'));
    }
    for (const item of catalog) {
      const row = el('div', `wg-armory__item${item.owned ? ' is-owned' : ''}`);
      const info = el('div', 'wg-armory__item-info');
      info.append(el('strong', 'wg-armory__item-name', item.name));
      info.append(el('span', 'wg-armory__item-effect', item.effect));
      // Beschreibung nur bei nicht angebauten Teilen als kleiner Zusatz.
      if (!item.owned) info.append(el('span', 'wg-armory__item-desc', item.description));
      row.appendChild(info);
      if (item.owned) {
        row.appendChild(el('span', 'wg-armory__badge', 'Angebaut ✓'));
      } else {
        const buyBtn = el('button', 'wg-armory__buy', `Anbauen · ${money(item.price)}`);
        buyBtn.type = 'button';
        buyBtn.dataset.attachment = item.id;
        const affordable = isGun(weaponId) || item.id === 'camo' ? cash >= item.price : true;
        buyBtn.disabled = !item.enabled || !affordable;
        if (!affordable) buyBtn.textContent = `Zu wenig Geld · ${money(item.price)}`;
        buyBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.buyAttachment(weaponId, item.id);
        });
        row.appendChild(buyBtn);
      }
      attachments.appendChild(row);
    }
    fragment.appendChild(attachments);

    // Ausrüstung: Weste mit Stufen, Helm, Munitionstaschen.
    fragment.appendChild(el('div', 'wg-armory__section', 'Ausrüstung'));
    if (!this.shopMode) {
      fragment.appendChild(el('p', 'wg-armory__hint', 'Ausrüstung kaufst du im Waffenladen an der Theke (Ammu-Neon, Eisen & Oel).'));
    }
    const equipList = el('div', 'wg-armory__list');
    const armor = save.state.player.armor;
    for (const item of equipmentCatalog(equipOwned, armor)) {
      if (item.id === 'vest' && equipOwned.includes('vest2')) continue;
      const row = el('div', `wg-armory__item${item.owned ? ' is-owned' : ''}`);
      const info = el('div', 'wg-armory__item-info');
      info.append(el('strong', 'wg-armory__item-name', item.name));
      info.append(el('span', 'wg-armory__item-effect', item.effect));
      row.appendChild(info);
      if (item.owned) {
        row.appendChild(el('span', 'wg-armory__badge', 'Im Besitz ✓'));
      } else if (this.shopMode) {
        const buyBtn = el('button', 'wg-armory__buy', `Kaufen · ${money(item.price)}`);
        buyBtn.type = 'button';
        buyBtn.dataset.equipment = item.id;
        if (cash < item.price) {
          buyBtn.disabled = true;
          buyBtn.textContent = `Zu wenig Geld · ${money(item.price)}`;
        }
        buyBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.buyEquip(item.id);
        });
        row.appendChild(buyBtn);
      }
      equipList.appendChild(row);
    }
    fragment.appendChild(equipList);

    this.bodyEl.replaceChildren(fragment);
  }

  private equipSlot(index: 0 | 1, weaponId: WeaponId | null): void {
    const save = this.opts.save;
    const slots: WeaponSlots = save.state.equipment.weaponSlots;
    const next = assignWeaponSlot(slots, save.state.weapons.owned, index, weaponId);
    save.updateEquipment({ weaponSlots: next });
    save.save('manual');
    this.pendingSell = null;
    this.opts.onWeaponsChanged?.({});
    this.setMessage(
      weaponId
        ? `${WEAPONS[weaponId].name} in Platz ${index + 1} gelegt (Taste ${index + 1}).`
        : `Platz ${index + 1} geleert.`,
      'success',
    );
    this.opts.onSound?.();
    this.render();
  }

  private buyAttachment(weaponId: WeaponId, upgrade: WeaponUpgradeId): void {
    const save = this.opts.save;
    const result = buyAttachment(
      this.opts.getCash(),
      save.state.weapons.owned,
      save.state.equipment.upgrades,
      weaponId,
      upgrade,
    );
    if (!result.ok) {
      this.setMessage(result.message, 'warning');
      this.opts.onSound?.();
      this.render();
      return;
    }
    save.updateEquipment({ upgrades: result.upgrades });
    this.opts.addCash(result.cashDelta);
    this.opts.onTransaction?.(`Waffenkammer: ${WEAPON_UPGRADES[upgrade].name} ${WEAPONS[weaponId].name}`, result.cashDelta);
    save.save('manual');
    this.opts.onWeaponsChanged?.({});
    this.setMessage(result.message, 'success');
    this.opts.onSound?.();
    this.render();
  }

  private sell(weaponId: WeaponId): void {
    const save = this.opts.save;
    const result = sellWeapon({
      owned: save.state.weapons.owned,
      upgrades: save.state.equipment.upgrades,
      slots: save.state.equipment.weaponSlots,
      active: save.state.weapons.active,
      weaponId,
    });
    this.pendingSell = null;
    if (!result.ok) {
      this.setMessage(result.message, 'warning');
      this.render();
      return;
    }
    save.updateEquipment({ upgrades: result.upgrades, weaponSlots: result.slots });
    save.updateWeapons({ owned: result.owned, active: result.active });
    this.opts.addCash(result.cashDelta);
    this.opts.onTransaction?.(`Waffenkammer: ${WEAPONS[weaponId].name} verkauft`, result.cashDelta);
    save.save('manual');
    this.opts.onWeaponsChanged?.({ soldWeapon: weaponId, active: result.active });
    this.selected = result.slots[0] ?? result.slots[1] ?? result.owned.find((id) => id !== 'fists') ?? null;
    this.setMessage(result.message, 'success');
    this.opts.onSound?.();
    this.render();
  }

  private buyEquip(equipId: EquipmentId): void {
    const save = this.opts.save;
    if (!this.shopMode) {
      this.setMessage('Ausrüstung kaufst du im Waffenladen.', 'warning');
      this.render();
      return;
    }
    const result = buyEquipment(this.opts.getCash(), save.state.equipment.owned, equipId);
    if (!result.ok) {
      this.setMessage(result.message, 'warning');
      this.opts.onSound?.();
      this.render();
      return;
    }
    save.updateEquipment({ owned: result.equipment });
    this.opts.addCash(result.cashDelta);
    if (result.armor !== undefined) {
      save.updatePlayer({ armor: Math.min(150, result.armor) });
      this.opts.onEquipmentChanged?.({ armor: Math.min(150, result.armor) });
    } else {
      this.opts.onEquipmentChanged?.({});
    }
    this.opts.onTransaction?.(`Waffenkammer: ${EQUIPMENT[equipId].name}`, result.cashDelta);
    save.save('manual');
    this.setMessage(result.message, 'success');
    this.opts.onSound?.();
    this.render();
  }
}

/** Anbauteile als Liste (für Tests/Debug). */
export function armoryAttachmentIds(weaponId: WeaponId): WeaponUpgradeId[] {
  return UPGRADE_ORDER.filter((id) => upgradeAvailable(weaponId, id));
}

/** Preis eines Anbauteils (Kurzform für Anzeigen). */
export function armoryAttachmentPrice(weaponId: WeaponId, upgrade: WeaponUpgradeId): number {
  return upgradePrice(weaponId, upgrade);
}
