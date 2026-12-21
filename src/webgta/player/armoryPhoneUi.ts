import type { GameSave } from '../save/SaveManager';
import type { WeaponId } from '../core/events';
import { WEAPON_UPGRADES, VEST_ARMOR, equippedVest, type WeaponUpgradeId } from './equipment';
import { weaponEffectLines, type EffectLine } from './armory';
import { WEAPONS } from './playerConfig';
import '../gameplay/armory.css';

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

function effectValue(lines: EffectLine[], id: string): EffectLine | null {
  return lines.find((line) => line.id === id) ?? null;
}

function addRow(parent: HTMLElement, label: string, value: string, good = false): void {
  const row = el('div', 'wg-armapp__row');
  row.append(el('span', 'wg-armapp__label', label));
  row.append(el('span', `wg-armapp__value${good ? ' is-good' : ''}`, value));
  parent.appendChild(row);
}

function addWeaponCard(parent: HTMLElement, state: GameSave, weaponId: WeaponId, slotLabel: string): void {
  const def = WEAPONS[weaponId];
  const loadout = {
    equipment: [...state.equipment.owned],
    upgrades: { ...state.equipment.upgrades },
  };
  const lines = weaponEffectLines(weaponId, loadout);
  const card = el('div', 'wg-armapp__card');
  card.dataset.weapon = weaponId;

  const head = el('div', 'wg-armapp__card-head');
  head.append(el('strong', 'wg-armapp__name', def.name));
  head.append(el('span', 'wg-armapp__slot', slotLabel));
  card.appendChild(head);

  // Anbauteile als kurze Chips.
  const attachments = state.equipment.upgrades[weaponId] ?? [];
  const chips = el('div', 'wg-armapp__attachments');
  if (attachments.length === 0) {
    chips.append(el('span', 'wg-armapp__chip wg-armapp__chip--empty', 'Ohne Anbauteile'));
  } else {
    chips.append(el('span', 'wg-armapp__chip', 'Angebaut'));
    for (const upgrade of attachments) {
      chips.append(el('span', 'wg-armapp__chip', WEAPON_UPGRADES[upgrade as WeaponUpgradeId]?.name ?? upgrade));
    }
  }
  card.appendChild(chips);

  // Munition (nur Schusswaffen/Wurfwaffen).
  const slot = state.weapons.slots[weaponId];
  if (def.kind === 'throwable') {
    addRow(card, 'Stück', `${slot?.reserve ?? 0}`);
  } else if (def.kind !== 'melee') {
    const mag = effectValue(lines, 'magazine');
    const magMax = mag ? mag.value.split(' ')[0] : String(def.magazineSize);
    addRow(card, 'Munition', `${slot?.magazine ?? 0} / ${magMax} · Reserve ${slot?.reserve ?? 0}`);
  }

  // Wirkung in Zahlen (kompakt).
  const damage = effectValue(lines, 'damage');
  if (damage) addRow(card, 'Schaden', damage.value, damage.modified);
  const range = effectValue(lines, 'range');
  if (range) addRow(card, 'Reichweite', range.value, range.modified);
  const pen = effectValue(lines, 'penetration');
  if (pen) addRow(card, 'Durchschlag', pen.value, pen.modified);
  const reload = effectValue(lines, 'reload');
  if (reload) addRow(card, 'Nachladen', reload.value, reload.modified);
  const assist = effectValue(lines, 'aimAssist');
  if (assist && assist.modified) addRow(card, 'Zielhilfe', assist.value, true);
  const noise = effectValue(lines, 'noise');
  if (noise && noise.modified) addRow(card, 'Lärm', noise.value, true);
  const camo = effectValue(lines, 'camo');
  if (camo && camo.modified) addRow(card, 'Tarnfarbe', camo.value, true);

  parent.appendChild(card);
}

/**
 * Handy-App „Ausrüstung“ (ab v9.12): zwei Waffenplätze mit Anbauteilen,
 * Munition und Wirkung in Zahlen, darunter Weste, Helm und Munitionstaschen.
 * Bewusst kompakt und ohne eigene Schaltflächen.
 */
export function renderArmoryPhoneApp(state: GameSave): HTMLElement {
  const wrap = el('div', 'wg-armapp');
  wrap.dataset.section = 'ausruestung';
  wrap.append(el('p', 'wg-armapp__lead', 'Deine zwei Waffenplätze (Taste 1/2). Anpassen und ausrüsten in der Waffenkammer.'));

  const owned: WeaponId[] = state.weapons.owned.filter((id) => id !== 'fists');
  const slots = state.equipment.weaponSlots;
  const shown = new Set<WeaponId>();
  for (let i = 0; i < 2; i += 1) {
    const id = slots[i];
    if (id && WEAPONS[id] && owned.includes(id)) {
      addWeaponCard(wrap, state, id, `Platz ${i + 1}`);
      shown.add(id);
    } else {
      const empty = el('div', 'wg-armapp__card');
      empty.append(el('span', 'wg-armapp__slot', `Platz ${i + 1}`));
      empty.append(el('p', 'wg-armapp__empty', 'Leer – in der Waffenkammer eine Waffe ausrüsten.'));
      wrap.appendChild(empty);
    }
  }

  const rest = owned.filter((id) => !shown.has(id));
  if (rest.length > 0) {
    const names = rest.map((id) => WEAPONS[id].name).join(', ');
    addRow(wrap, 'Weitere Waffen', names);
  }

  const gear = el('div', 'wg-armapp__gear');
  gear.append(el('strong', '', 'Ausrüstung'));
  const ownedEquip = state.equipment.owned;
  const vest = equippedVest(ownedEquip);
  const armor = Math.max(0, Math.round(state.player.armor));
  const gearRow = (label: string, value: string): void => {
    const row = el('div', 'wg-armapp__gear-row');
    row.append(el('span', '', label));
    row.append(el('b', '', value));
    gear.appendChild(row);
  };
  gearRow(
    'Weste',
    vest ? `${vest === 'vest2' ? 'Stufe 2 (schwer)' : 'Stufe 1 (leicht)'} · Schild ${armor}/${VEST_ARMOR[vest]}` : 'keine',
  );
  gearRow('Helm', ownedEquip.includes('helmet') ? 'ja · −20 % Schaden' : 'nein');
  const bags: string[] = [];
  if (ownedEquip.includes('ammoBelt')) bags.push('Munitionsgurt +50 % Reserve');
  if (ownedEquip.includes('ammoPouch')) bags.push('Munitionstaschen +60 % beim Aufsammeln');
  gearRow('Taschen', bags.length > 0 ? bags.join(' · ') : 'keine');
  wrap.appendChild(gear);

  return wrap;
}
