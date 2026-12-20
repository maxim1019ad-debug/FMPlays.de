/**
 * Handy-App „Bank“ (v9.9): Girokonto, Sparkonto mit Tageszins, Tresor,
 * Kredit mit offener Rate und Immobilien mit Miete und Renovierung.
 * Liest den Spielstand und meldet Aktionen an main zurück.
 */
import type { GameSave } from '../save/SaveManager';
import {
  BANK_ACCOUNT_LABEL,
  LOAN_DAILY_RATE,
  LOAN_MIN_AMOUNT,
  LOAN_PENALTY_MULTIPLIER,
  LOAN_TERM_DAYS,
  MAHNGEBUEHR,
  PROPERTY_DEFS,
  PROPERTY_IDS,
  SAVINGS_DAILY_RATE,
  dailyRentFor,
  loanLimit,
  occupancyFor,
  ownedPropertyIds,
  renovationCostFor,
  type BankAccountId,
  type PropertyId,
} from './bankData';
import './bank.css';

export type BankPhoneAction =
  | { type: 'transfer'; from: BankAccountId; to: BankAccountId; amount: number }
  | { type: 'takeLoan'; amount: number; autoPay: boolean }
  | { type: 'toggleAutoPay'; autoPay: boolean }
  | { type: 'payRate' }
  | { type: 'settleLoan' }
  | { type: 'buyProperty'; id: PropertyId }
  | { type: 'renovate'; id: PropertyId };

export interface BankPhoneResult {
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

function percent(value: number): string {
  return `${Math.round(value * 100)} %`;
}

/** Zinssatz mit Nachkommastelle, z. B. 0,1 % oder 1 %. */
function ratePercent(value: number): string {
  const pct = value * 100;
  const text = Number.isInteger(pct) ? String(pct) : pct.toFixed(1).replace('.', ',');
  return `${text} %`;
}

export function renderBankPhoneApp(
  state: GameSave,
  onAction?: (action: BankPhoneAction) => BankPhoneResult,
): HTMLElement {
  const wrap = el('div', 'wg-bankapp');
  wrap.dataset.section = 'bank';
  const day = Math.max(1, Math.round(state.time?.day ?? 1));
  const bank = state.bank;
  const cash = Math.max(0, Math.floor(state.player.cash));
  const status = el('p', 'wg-bankapp__status', '');

  const run = (action: BankPhoneAction): void => {
    const res = onAction?.(action);
    status.textContent = res?.message ?? 'Nicht verfügbar';
    status.className = `wg-bankapp__status ${res?.ok ? 'is-ok' : 'is-warn'}`;
  };

  // ---------- Kopf
  const head = el('section', 'wg-bankapp-card wg-bankapp-head');
  head.append(
    el('p', 'wg-bankapp-section-title', 'Kronenbank Altstadt'),
    el('p', 'wg-bankapp-meta', `Spieltag ${day} · Filiale in der Altstadt (Schalter & Tresorraum) · Handy-App Bank`),
  );
  wrap.appendChild(head);

  // ---------- Konten
  const accounts = el('section', 'wg-bankapp-card');
  accounts.appendChild(el('p', 'wg-bankapp-section-title', 'Konten'));
  const savingsInterest = Math.floor(bank.savings * SAVINGS_DAILY_RATE);
  const accountRows: Array<{ id: BankAccountId; value: number; note: string }> = [
    { id: 'giro', value: cash, note: 'Wie bisher: bezahlen, Miete, Einkäufe. Kein Zins.' },
    {
      id: 'savings',
      value: bank.savings,
      note: `Tageszins ${ratePercent(SAVINGS_DAILY_RATE)} pro Spieltag · heute +${money(savingsInterest)}`,
    },
    { id: 'vault', value: bank.vault, note: 'Bargeld sicher verwahrt. Kein Zins. Bleibt bei Pfändung geschützt.' },
  ];
  const list = el('div', 'wg-bankapp-accounts');
  for (const row of accountRows) {
    const item = el('div', 'wg-bankapp-account');
    item.dataset.account = row.id;
    const top = el('div', 'wg-bankapp-row');
    top.append(el('strong', 'wg-bankapp-name', BANK_ACCOUNT_LABEL[row.id]), el('strong', 'wg-bankapp-value', money(row.value)));
    item.append(top, el('p', 'wg-bankapp-meta', row.note));
    list.appendChild(item);
  }
  accounts.appendChild(list);

  const transferBox = el('div', 'wg-bankapp-transfer');
  transferBox.appendChild(el('p', 'wg-bankapp-subtitle', 'Geld umbuchen (kostenlos)'));
  const amountInput = el('input', 'wg-bankapp-input');
  amountInput.type = 'number';
  amountInput.min = '1';
  amountInput.step = '1';
  amountInput.value = '100';
  amountInput.setAttribute('aria-label', 'Betrag in Dollar umbuchen');
  amountInput.dataset.field = 'transferAmount';
  transferBox.appendChild(amountInput);
  const transferButtons = el('div', 'wg-bankapp-actions');
  const transfers: Array<{ from: BankAccountId; to: BankAccountId; label: string }> = [
    { from: 'giro', to: 'savings', label: 'Giro → Spar' },
    { from: 'savings', to: 'giro', label: 'Spar → Giro' },
    { from: 'giro', to: 'vault', label: 'Giro → Tresor' },
    { from: 'vault', to: 'giro', label: 'Tresor → Giro' },
  ];
  for (const entry of transfers) {
    const btn = el('button', 'wg-bankapp-btn', entry.label);
    btn.type = 'button';
    btn.dataset.action = `transfer:${entry.from}:${entry.to}`;
    btn.addEventListener('click', () => {
      run({ type: 'transfer', from: entry.from, to: entry.to, amount: Math.round(Number(amountInput.value)) });
    });
    transferButtons.appendChild(btn);
  }
  transferBox.appendChild(transferButtons);
  accounts.appendChild(transferBox);
  wrap.appendChild(accounts);

  // ---------- Kredit
  const credit = el('section', `wg-bankapp-card${bank.loan?.stage === 2 ? ' is-warn' : ''}`);
  credit.appendChild(el('p', 'wg-bankapp-section-title', 'Kredit'));
  const limit = loanLimit({
    storyBeats: state.story.completedBeats.length,
    missionsCompleted: state.missions.completed.length,
    vehicles: state.garage.owned,
    properties: ownedPropertyIds(bank),
  });
  const loan = bank.loan;
  if (!loan) {
    credit.appendChild(
      el('p', 'wg-bankapp-meta', `Dein Kreditlimit: ${money(limit)} (Grundbetrag + Fortschritt + Sicherheiten: Fahrzeuge und Immobilien zählen mit)`),
    );
    if (day < bank.blockedUntilDay) {
      credit.appendChild(
        el('p', 'wg-bankapp-warn', `Nach einem Konkurs ist ein neuer Kredit erst ab Spieltag ${bank.blockedUntilDay} möglich.`),
      );
    }
    credit.appendChild(
      el(
        'p',
        'wg-bankapp-meta',
        `Feste Laufzeit ${LOAN_TERM_DAYS} Spieltage · Zins ${ratePercent(LOAN_DAILY_RATE)} pro Spieltag auf die Restschuld · feste Rate wird beim Aufnehmen berechnet.`,
      ),
    );
    const loanAmount = el('input', 'wg-bankapp-input');
    loanAmount.type = 'number';
    loanAmount.min = String(LOAN_MIN_AMOUNT);
    loanAmount.max = String(Math.max(LOAN_MIN_AMOUNT, limit));
    loanAmount.step = '50';
    loanAmount.value = String(Math.min(Math.max(LOAN_MIN_AMOUNT, 500), Math.max(LOAN_MIN_AMOUNT, limit)));
    loanAmount.setAttribute('aria-label', 'Kreditbetrag in Dollar');
    loanAmount.dataset.field = 'loanAmount';
    credit.appendChild(loanAmount);
    const autoLabel = el('label', 'wg-bankapp-check');
    const autoBox = el('input');
    autoBox.type = 'checkbox';
    autoBox.dataset.field = 'loanAutoPay';
    autoLabel.append(autoBox, document.createTextNode(' Rate automatisch jeden Spieltag vom Girokonto abbuchen (sonst zahlst du selbst)'));
    credit.appendChild(autoLabel);
    const takeBtn = el('button', 'wg-bankapp-btn is-primary', 'Kredit aufnehmen');
    takeBtn.type = 'button';
    takeBtn.dataset.action = 'takeLoan';
    takeBtn.disabled = day < bank.blockedUntilDay || limit < LOAN_MIN_AMOUNT;
    takeBtn.addEventListener('click', () => {
      run({ type: 'takeLoan', amount: Math.round(Number(loanAmount.value)), autoPay: autoBox.checked });
    });
    credit.appendChild(takeBtn);
  } else {
    const effectiveRate = loan.dailyRate * (loan.stage === 2 ? LOAN_PENALTY_MULTIPLIER : 1);
    const facts = el('div', 'wg-bankapp-facts');
    facts.append(
      el('span', 'wg-bankapp-fact', `Offener Kredit ${money(loan.balance)}`),
      el('span', 'wg-bankapp-fact', `Ursprünglich ${money(loan.principal)}`),
      el('span', 'wg-bankapp-fact', `Feste Rate ${money(loan.installment)}`),
      el('span', 'wg-bankapp-fact', `Laufzeit ${loan.termDays} Spieltage`),
      el('span', 'wg-bankapp-fact', `Zins ${ratePercent(effectiveRate)} pro Spieltag`),
      el('span', 'wg-bankapp-fact', `Bezahlt: ${loan.paidCount} Rate(n)`),
    );
    credit.appendChild(facts);
    if (loan.pendingDue > 0) {
      credit.appendChild(
        el(
          'p',
          loan.stage > 0 ? 'wg-bankapp-warn' : 'wg-bankapp-due',
          `Rate fällig: ${money(loan.pendingDue)} seit Spieltag ${loan.dueSinceDay ?? day}.`,
        ),
      );
    } else {
      credit.appendChild(el('p', 'wg-bankapp-meta', `Gerade ist keine Rate offen. Die nächste Rate (${money(Math.min(loan.installment, loan.balance))}) wird am nächsten Spieltag fällig.`));
    }
    if (loan.stage === 1) {
      credit.appendChild(el('p', 'wg-bankapp-warn', `Mahnung: ${money(MAHNGEBUEHR)} Gebühr sind auf die Schuld gekommen. Nochmal nicht zahlen erhöht die Zinsen.`));
    } else if (loan.stage === 2) {
      credit.appendChild(el('p', 'wg-bankapp-warn', `Erhöhter Zins (${ratePercent(effectiveRate)} pro Spieltag). Nächster Schritt: Pfändung eines Fahrzeugs.`));
    }
    credit.appendChild(
      el(
        'p',
        'wg-bankapp-meta',
        loan.autoPay
          ? `Automatische Abbuchung: AN – jeden Spieltag werden ${money(loan.installment)} vom Girokonto abgebucht.`
          : 'Automatische Abbuchung: AUS – du zahlst die Rate selbst, bevor der Spieltag endet.',
      ),
    );
    const actions = el('div', 'wg-bankapp-actions');
    if (loan.pendingDue > 0) {
      const payBtn = el('button', 'wg-bankapp-btn is-primary', `Rate jetzt zahlen (${money(loan.pendingDue)})`);
      payBtn.type = 'button';
      payBtn.dataset.action = 'payRate';
      payBtn.addEventListener('click', () => run({ type: 'payRate' }));
      actions.appendChild(payBtn);
    }
    const settleBtn = el('button', 'wg-bankapp-btn', `Kredit ablösen (${money(loan.balance)})`);
    settleBtn.type = 'button';
    settleBtn.dataset.action = 'settleLoan';
    settleBtn.addEventListener('click', () => run({ type: 'settleLoan' }));
    actions.appendChild(settleBtn);
    const autoBtn = el('button', 'wg-bankapp-btn', loan.autoPay ? 'Automatische Abbuchung ausschalten' : 'Automatische Abbuchung einschalten');
    autoBtn.type = 'button';
    autoBtn.dataset.action = 'toggleAutoPay';
    autoBtn.addEventListener('click', () => run({ type: 'toggleAutoPay', autoPay: !loan.autoPay }));
    actions.appendChild(autoBtn);
    credit.appendChild(actions);
    credit.appendChild(
      el(
        'p',
        'wg-bankapp-meta',
        `Ablauf, wenn du nicht zahlst: 1. Spieltag Mahnung (+${MAHNGEBUEHR} $), danach doppelter Zins (${ratePercent(loan.dailyRate * LOAN_PENALTY_MULTIPLIER)} pro Spieltag), dann Pfändung eines Fahrzeugs. Ohne Fahrzeug folgt Konkurs: Kredit wird erlassen, du bekommst Startgeld, kein Rauswurf aus der Wohnung.`,
      ),
    );
  }
  wrap.appendChild(credit);

  // ---------- Immobilien
  const estate = el('section', 'wg-bankapp-card');
  estate.append(
    el('p', 'wg-bankapp-section-title', 'Immobilien als Geldanlage'),
    el(
      'p',
      'wg-bankapp-meta',
      'Miete kommt jeden Spieltag automatisch aufs Girokonto. Die Auslastung hängt von der Lage ab und schwankt leicht. Renovierung kostet Geld und erhöht Miete und Auslastung.',
    ),
  );
  for (const id of PROPERTY_IDS) {
    const def = PROPERTY_DEFS.find((entry) => entry.id === id)!;
    const prop = bank.properties[id];
    const card = el('div', `wg-bankapp-property${prop ? ' is-owned' : ''}`);
    card.dataset.property = id;
    const top = el('div', 'wg-bankapp-row');
    top.append(el('strong', 'wg-bankapp-name', def.name), el('span', 'wg-bankapp-pill', def.kind));
    card.appendChild(top);
    card.appendChild(el('p', 'wg-bankapp-meta', `${def.district} · ${def.description}`));
    if (!prop) {
      const occ = occupancyFor(def, day, 0);
      card.appendChild(
        el(
          'p',
          'wg-bankapp-meta',
          `Kaufpreis ${money(def.price)} · Grundmiete ${money(def.baseRent)} pro Spieltag · Auslastung heute ${percent(occ)}`,
        ),
      );
      const buyBtn = el('button', 'wg-bankapp-btn', `Kaufen (${money(def.price)})`);
      buyBtn.type = 'button';
      buyBtn.dataset.action = 'buyProperty';
      buyBtn.disabled = cash < def.price;
      buyBtn.addEventListener('click', () => run({ type: 'buyProperty', id }));
      card.appendChild(buyBtn);
      if (cash < def.price) {
        card.appendChild(el('p', 'wg-bankapp-meta', `Zu wenig Geld (${money(def.price - cash)} fehlen).`));
      }
    } else {
      const occ = occupancyFor(def, day, prop.renovation);
      const rentToday = dailyRentFor(def, prop.renovation, day);
      const rentNext = dailyRentFor(def, prop.renovation, day + 1);
      card.appendChild(
        el(
          'p',
          'wg-bankapp-meta',
          `Auslastung heute ${percent(occ)} · Miete heute ${money(rentToday)} · nächster Spieltag etwa ${money(rentNext)}`,
        ),
      );
      card.appendChild(
        el('p', 'wg-bankapp-meta', `Renovierung Stufe ${prop.renovation}/${def.maxRenovation} · Miete +${percent(prop.renovation * def.renovationBonus)} durch Renovierung`),
      );
      const cost = renovationCostFor(def, prop.renovation);
      if (cost === null) {
        card.appendChild(el('p', 'wg-bankapp-meta', 'Voll ausgebaut.'));
      } else {
        const renovateBtn = el('button', 'wg-bankapp-btn', `Renovieren (${money(cost)}) – Miete +${percent(def.renovationBonus)}`);
        renovateBtn.type = 'button';
        renovateBtn.dataset.action = 'renovate';
        renovateBtn.disabled = cash < cost;
        renovateBtn.addEventListener('click', () => run({ type: 'renovate', id }));
        card.appendChild(renovateBtn);
        if (cash < cost) {
          card.appendChild(el('p', 'wg-bankapp-meta', `Zu wenig Geld (${money(cost - cash)} fehlen).`));
        }
      }
    }
    estate.appendChild(card);
  }
  wrap.appendChild(estate);

  wrap.appendChild(status);
  return wrap;
}
