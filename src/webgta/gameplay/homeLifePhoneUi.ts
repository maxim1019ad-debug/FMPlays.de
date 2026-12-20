/**
 * Handy-App „Wohnung“ (v9.3): Wohnfläche, Miete je Spieltag, Möbelwert,
 * Mietstatus mit Mahnung, Alarmanlage, Zuhause wählen und Umzug mit Kisten.
 * Liest den Spielstand und meldet Aktionen an main zurück.
 */
import type { GameSave } from '../save/SaveManager';
import type { SafehouseId } from './safehouseData';
import {
  ALARM_PRICE,
  boxesForItems,
  movingCostFor,
  summarizeApartments,
} from './homeLifeData';
import './homeLife.css';

export type HomePhoneAction =
  | { type: 'payRent'; id: SafehouseId }
  | { type: 'setHome'; id: SafehouseId }
  | { type: 'move'; from: SafehouseId; to: SafehouseId }
  | { type: 'buyAlarm'; id: SafehouseId };

export interface HomePhoneResult {
  ok: boolean;
  message: string;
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
  return `${Math.round(value)} $`;
}

export function renderHomePhoneApp(
  state: GameSave,
  onAction?: (action: HomePhoneAction) => HomePhoneResult,
): HTMLElement {
  const wrap = el('div', 'wg-homeapp');
  wrap.dataset.section = 'home';
  const day = Math.max(1, Math.round(state.time?.day ?? 1));
  const owned = state.safehouses.owned;
  const last = state.safehouses.last;
  const summaries = summarizeApartments(owned, last, state.furniture.layouts, state.homeLife);
  const status = el('p', 'wg-homeapp__status', '');

  const head = el('section', 'wg-homeapp-card wg-homeapp-head');
  head.append(
    el('p', 'wg-homeapp-section-title', 'Meine Wohnungen'),
    el('p', 'wg-homeapp-meta', `Spieltag ${day} · Konto ${money(state.player.cash)} · Miete wird jeden Spieltag abgebucht`),
  );
  wrap.appendChild(head);

  if (summaries.length === 0) {
    wrap.appendChild(
      el('p', 'wg-homeapp-empty', 'Du besitzt noch keine Wohnung. Kauf eine Wohnungstür in der Stadt.'),
    );
    wrap.appendChild(status);
    return wrap;
  }

  for (const home of summaries) {
    const card = el('section', `wg-homeapp-card${home.home ? ' is-home' : ''}${home.rentStatus === 'mahnung' ? ' is-warn' : ''}`);
    card.dataset.house = home.id;
    const top = el('div', 'wg-homeapp-row');
    top.append(
      el('strong', 'wg-homeapp-name', home.name),
      el('span', `wg-homeapp-pill${home.home ? ' is-home' : ''}`, home.home ? 'Zuhause' : home.district),
    );
    card.appendChild(top);

    const facts = el('div', 'wg-homeapp-facts');
    facts.append(
      el('span', 'wg-homeapp-fact', `${home.areaSqm} m²`),
      el('span', 'wg-homeapp-fact', `Miete ${money(home.rentPerDay)}/Tag`),
      el('span', 'wg-homeapp-fact', `${home.furnitureCount} Möbel`),
      el('span', 'wg-homeapp-fact', `Möbelwert ${money(home.furnitureValue)}`),
    );
    card.appendChild(facts);

    const rentLine =
      home.rentStatus === 'mahnung'
        ? `Mahnung! Miete offen. Letzter Spieltag: ${home.lastDay ?? day + 1}.`
        : `Miete bezahlt für Spieltag ${day}.`;
    card.appendChild(
      el('p', `wg-homeapp-rent${home.rentStatus === 'mahnung' ? ' is-warn' : ''}`, rentLine),
    );
    card.appendChild(
      el('p', 'wg-homeapp-meta', home.alarm ? 'Alarmanlage: eingebaut' : 'Alarmanlage: keine (Einbruch kostet mehr)'),
    );

    const actions = el('div', 'wg-homeapp-actions');
    if (home.rentStatus === 'mahnung') {
      const pay = el('button', 'wg-homeapp-btn is-primary', `Miete zahlen (${money(home.rentPerDay)})`);
      pay.type = 'button';
      pay.dataset.action = 'payRent';
      pay.dataset.house = home.id;
      pay.addEventListener('click', () => {
        const res = onAction?.({ type: 'payRent', id: home.id });
        status.textContent = res?.message ?? 'Nicht verfügbar';
        status.className = `wg-homeapp__status ${res?.ok ? 'is-ok' : 'is-warn'}`;
      });
      actions.appendChild(pay);
    }
    if (!home.home) {
      const setHome = el('button', 'wg-homeapp-btn', 'Als Zuhause');
      setHome.type = 'button';
      setHome.dataset.action = 'setHome';
      setHome.dataset.house = home.id;
      setHome.addEventListener('click', () => {
        const res = onAction?.({ type: 'setHome', id: home.id });
        status.textContent = res?.message ?? 'Nicht verfügbar';
        status.className = `wg-homeapp__status ${res?.ok ? 'is-ok' : 'is-warn'}`;
      });
      actions.appendChild(setHome);
    }
    if (!home.alarm) {
      const alarm = el('button', 'wg-homeapp-btn', `Alarmanlage (${money(ALARM_PRICE)})`);
      alarm.type = 'button';
      alarm.dataset.action = 'buyAlarm';
      alarm.dataset.house = home.id;
      alarm.addEventListener('click', () => {
        const res = onAction?.({ type: 'buyAlarm', id: home.id });
        status.textContent = res?.message ?? 'Nicht verfügbar';
        status.className = `wg-homeapp__status ${res?.ok ? 'is-ok' : 'is-warn'}`;
      });
      actions.appendChild(alarm);
    }
    card.appendChild(actions);

    // Umzug: nur von der aktuellen Zuhause-Wohnung in eine andere eigene Wohnung.
    if (home.home) {
      const others = summaries.filter((entry) => entry.id !== home.id);
      if (others.length > 0) {
        const moveBox = el('div', 'wg-homeapp-moves');
        moveBox.appendChild(el('p', 'wg-homeapp-section-title', 'Umzug mit Kisten'));
        const itemCount = state.furniture.layouts[home.id]?.length ?? 0;
        const boxes = boxesForItems(itemCount);
        const cost = movingCostFor(itemCount);
        moveBox.appendChild(
          el(
            'p',
            'wg-homeapp-meta',
            `${boxes} Kiste(n) · Umzugskosten ${money(cost)} · Möbel ziehen mit, was nicht passt wird verkauft`,
          ),
        );
        for (const target of others) {
          const btn = el('button', 'wg-homeapp-btn', `Umzug nach ${target.name} (${money(cost)})`);
          btn.type = 'button';
          btn.dataset.action = 'move';
          btn.dataset.from = home.id;
          btn.dataset.to = target.id;
          btn.addEventListener('click', () => {
            const res = onAction?.({ type: 'move', from: home.id, to: target.id });
            status.textContent = res?.message ?? 'Nicht verfügbar';
            status.className = `wg-homeapp__status ${res?.ok ? 'is-ok' : 'is-warn'}`;
          });
          moveBox.appendChild(btn);
        }
        card.appendChild(moveBox);
      }
    }
    wrap.appendChild(card);
  }
  wrap.appendChild(status);
  return wrap;
}
