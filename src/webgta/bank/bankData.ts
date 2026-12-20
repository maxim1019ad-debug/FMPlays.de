import { vehiclePrice } from '../vehicle/tuning';

/**
 * Bank, Kredit und Immobilien (ab v9.9): reine Daten und Logik ohne Three/DOM,
 * damit alles testbar ist.
 *
 * Konten:
 * - Girokonto = Bargeld des Spielers (player.cash, wie bisher).
 * - Sparkonto = Guthaben mit kleiner Tagesverzinsung.
 * - Tresor = Bargeld, das geschützt im Schließfach liegt (0 % Zins).
 *
 * Kredit: feste Laufzeit, Zins pro Spieltag, Rate automatisch oder selbst zahlen.
 * Nicht zahlen führt zu Mahnung, dann doppeltem Zins, dann Pfändung eines Fahrzeugs
 * (nie Rauswurf aus der Wohnung). Ohne Fahrzeug folgt Konkurs: Kredit wird erlassen,
 * der Spieler bekommt Startgeld und eine kurze Kreditsperre – das Spiel bleibt spielbar.
 */

// ------------------------------------------------------------ Konstanten

/** Kleine Tagesverzinsung des Sparkontos (0,1 % pro Spieltag). */
export const SAVINGS_DAILY_RATE = 0.001;
/** Zins des Kredits pro Spieltag auf die Restschuld (1 %). */
export const LOAN_DAILY_RATE = 0.01;
/** Erhöhter Zins nach Mahnung (doppelter Tagessatz). */
export const LOAN_PENALTY_MULTIPLIER = 2;
/** Feste Laufzeit eines Kredits in Spieltagen. */
export const LOAN_TERM_DAYS = 10;
/** Kleinster Kreditbetrag. */
export const LOAN_MIN_AMOUNT = 100;
/** Grund-Kreditlimit ohne Fortschritt und Sicherheiten. */
export const LOAN_BASE_LIMIT = 500;
/** Höchstes Kreditlimit. */
export const LOAN_MAX_LIMIT = 8000;
/** Mahngebühr beim ersten verpassten Tag. */
export const MAHNGEBUEHR = 20;
/** Anteil des Fahrzeugwerts, der bei der Pfändung auf die Schuld angerechnet wird. */
export const REPO_CREDIT_RATE = 0.6;
/** Startgeld nach einem Konkurs (mindestens so viel Bargeld bleibt). */
export const KONKURS_START_CASH = 150;
/** So viele Spieltage ist nach einem Konkurs kein neuer Kredit möglich. */
export const KONKURS_BLOCK_DAYS = 3;
/** Anteil des Fahrzeugwerts, der als Sicherheit fürs Kreditlimit zählt. */
export const COLLATERAL_VEHICLE_RATE = 0.3;
/** Anteil des Immobilienwerts, der als Sicherheit fürs Kreditlimit zählt. */
export const COLLATERAL_PROPERTY_RATE = 0.25;

/** Das Startauto ist immer geschützt (passt zu START_OWNED_VEHICLE in SaveManager). */
export const PROTECTED_START_VEHICLE = 'kestrel240';

// ------------------------------------------------------------ Immobilien

export type PropertyId = 'ladenlokal-altstadt' | 'garage-eisenkai' | 'baugrund-lindenpark';

export interface PropertyDef {
  id: PropertyId;
  name: string;
  kind: 'Ladenlokal' | 'Garage' | 'Baugrund';
  district: string;
  /** Kaufpreis. */
  price: number;
  /** Grundmiete pro Spieltag bei 100 % Auslastung und ohne Renovierung. */
  baseRent: number;
  /** Typische Auslastung der Lage (0..1). */
  occupancy: number;
  /** Kleine Schwankung je Spieltag einstreuen. */
  occupancySeed: number;
  /** Kosten der ersten Renovierungsstufe (jede weitere Stufe kostet mehr). */
  renovationCost: number;
  /** Mietbonus je Renovierungsstufe (0,2 = +20 %). */
  renovationBonus: number;
  /** Auslastungsbonus je Renovierungsstufe. */
  renovationOccupancyBonus: number;
  maxRenovation: number;
  description: string;
}

export const PROPERTY_DEFS: readonly PropertyDef[] = [
  {
    id: 'ladenlokal-altstadt',
    name: 'Ladenlokal Altstadt',
    kind: 'Ladenlokal',
    district: 'Altstadt · Kronenviertel',
    price: 4500,
    baseRent: 120,
    occupancy: 0.86,
    occupancySeed: 1,
    renovationCost: 600,
    renovationBonus: 0.2,
    renovationOccupancyBonus: 0.02,
    maxRenovation: 3,
    description: 'Laden an der Kronenallee mit viel Laufkundschaft. Gute Lage, teurer Kauf.',
  },
  {
    id: 'garage-eisenkai',
    name: 'Garage Eisenkai',
    kind: 'Garage',
    district: 'Eisenkai · Hafenstraße',
    price: 2200,
    baseRent: 60,
    occupancy: 0.74,
    occupancySeed: 2,
    renovationCost: 350,
    renovationBonus: 0.2,
    renovationOccupancyBonus: 0.02,
    maxRenovation: 3,
    description: 'Werkstattgarage am Hafen. Solide Nachfrage von Handwerkern.',
  },
  {
    id: 'baugrund-lindenpark',
    name: 'Baugrund Lindenpark',
    kind: 'Baugrund',
    district: 'Lindenpark · Lindenallee',
    price: 1500,
    baseRent: 36,
    occupancy: 0.6,
    occupancySeed: 3,
    renovationCost: 300,
    renovationBonus: 0.2,
    renovationOccupancyBonus: 0.02,
    maxRenovation: 3,
    description: 'Freies Grundstück am Park. Ruhige Lage, dafür günstig im Einstieg.',
  },
];

export const PROPERTY_IDS: readonly PropertyId[] = PROPERTY_DEFS.map((def) => def.id);

export const PROPERTY_BY_ID: Readonly<Record<PropertyId, PropertyDef>> = Object.fromEntries(
  PROPERTY_DEFS.map((def) => [def.id, def]),
) as Record<PropertyId, PropertyDef>;

export function isPropertyId(value: unknown): value is PropertyId {
  return typeof value === 'string' && (PROPERTY_IDS as readonly string[]).includes(value);
}

/** Auslastung eines Objekts an einem Spieltag (0..1), abhängig von Lage und Renovierung. */
export function occupancyFor(def: PropertyDef, day: number, renovation = 0): number {
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.round(day)) : 1;
  const safeRenovation = Math.max(0, Math.min(def.maxRenovation, Math.round(renovation)));
  const phase = ((safeDay * 3 + def.occupancySeed * 5) % 7) - 3; // −3..3
  const raw = def.occupancy + phase * 0.015 + safeRenovation * def.renovationOccupancyBonus;
  return Math.max(0.35, Math.min(0.99, Math.round(raw * 100) / 100));
}

/** Miete eines Objekts an einem Spieltag in Dollar. */
export function dailyRentFor(def: PropertyDef, renovation: number, day: number): number {
  const safeRenovation = Math.max(0, Math.min(def.maxRenovation, Math.round(renovation)));
  const occupancy = occupancyFor(def, day, safeRenovation);
  const multiplier = 1 + safeRenovation * def.renovationBonus;
  return Math.max(0, Math.round(def.baseRent * occupancy * multiplier));
}

/** Kosten der nächsten Renovierung oder null, wenn voll ausgebaut. */
export function renovationCostFor(def: PropertyDef, currentLevel: number): number | null {
  const level = Math.max(0, Math.min(def.maxRenovation, Math.round(currentLevel)));
  if (level >= def.maxRenovation) return null;
  return def.renovationCost * (level + 1);
}

// ------------------------------------------------------------ Kredit

export interface LoanState {
  /** Ausgezahlter Betrag beim Abschluss. */
  principal: number;
  /** Restschuld inkl. aufgelaufener Zinsen. */
  balance: number;
  /** Zinssatz pro Spieltag auf die Restschuld (Normalzins). */
  dailyRate: number;
  /** Feste Laufzeit in Spieltagen. */
  termDays: number;
  /** Feste Rate pro Spieltag. */
  installment: number;
  /** true = Rate wird jeden Spieltag automatisch vom Girokonto abgebucht. */
  autoPay: boolean;
  /** Spieltag, an dem der Kredit aufgenommen wurde. */
  startDay: number;
  /** Spieltag, an dem die aktuelle Rate fällig wurde (null = keine offen). */
  dueSinceDay: number | null;
  /** Offene Rate in Dollar (0 = gerade nichts fällig). */
  pendingDue: number;
  /** Mahnstufe: 0 = ok, 1 = Mahnung, 2 = erhöhter Zins. */
  stage: 0 | 1 | 2;
  /** Aufeinanderfolgende verpasste Spieltage. */
  missed: number;
  /** In diesem Kredit pünktlich bezahlte Raten. */
  paidCount: number;
}

export interface PropertyState {
  /** Renovierungsstufe 0..maxRenovation. */
  renovation: number;
  /** Spieltag des Kaufs (Miete ab dem nächsten Spieltag). */
  boughtDay: number;
}

export interface BankSave {
  /** Sparkonto-Guthaben. */
  savings: number;
  /** Bargeld im Tresor. */
  vault: number;
  /** Laufender Kredit oder null. */
  loan: LoanState | null;
  /** Gekaufte Immobilien. */
  properties: Partial<Record<PropertyId, PropertyState>>;
  /** Letzter Spieltag, für den Zinsen, Raten und Miete abgerechnet wurden (0 = noch nie). */
  lastDay: number;
  /** Anzahl der Konkurse (Statistik). */
  bankruptcies: number;
  /** Anzahl vollständig zurückgezahlter Kredite. */
  completedLoans: number;
  /** Ab diesem Spieltag ist wieder ein neuer Kredit möglich (nach Konkurs). */
  blockedUntilDay: number;
}

export function createDefaultBankSave(): BankSave {
  return {
    savings: 0,
    vault: 0,
    loan: null,
    properties: {},
    lastDay: 0,
    bankruptcies: 0,
    completedLoans: 0,
    blockedUntilDay: 0,
  };
}

function cleanInt(value: unknown, min: number, max: number, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitizeLoan(raw: unknown): LoanState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const rec = raw as Record<string, unknown>;
  const principal = cleanInt(rec.principal, 0, 1e8);
  const balance = cleanInt(rec.balance, 0, 1e9);
  if (principal <= 0 || balance <= 0) return null;
  const termDays = cleanInt(rec.termDays, 1, 60, LOAN_TERM_DAYS);
  const dailyRate = typeof rec.dailyRate === 'number' && Number.isFinite(rec.dailyRate)
    ? Math.max(0, Math.min(0.2, rec.dailyRate))
    : LOAN_DAILY_RATE;
  const installment = cleanInt(rec.installment, 1, 1e9, 1);
  const startDay = cleanInt(rec.startDay, 1, 1e7, 1);
  const stageRaw = cleanInt(rec.stage, 0, 2, 0);
  const stage: 0 | 1 | 2 = stageRaw === 2 ? 2 : stageRaw === 1 ? 1 : 0;
  const dueSinceDay = rec.dueSinceDay === null || rec.dueSinceDay === undefined
    ? null
    : cleanInt(rec.dueSinceDay, 1, 1e7, startDay);
  const pendingDue = dueSinceDay === null ? 0 : Math.min(balance, cleanInt(rec.pendingDue, 0, 1e9));
  return {
    principal,
    balance,
    dailyRate,
    termDays,
    installment,
    autoPay: rec.autoPay === true,
    startDay,
    dueSinceDay,
    pendingDue,
    stage,
    missed: cleanInt(rec.missed, 0, 60),
    paidCount: cleanInt(rec.paidCount, 0, 1000),
  };
}

/** Bereinigt den Bank-Teil eines Spielstands; alte Stände ohne bank starten leer. */
export function sanitizeBankSave(raw: unknown): BankSave {
  const src = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const properties: Partial<Record<PropertyId, PropertyState>> = {};
  const propsRaw = typeof src.properties === 'object' && src.properties !== null
    ? (src.properties as Record<string, unknown>)
    : {};
  for (const id of PROPERTY_IDS) {
    const entry = propsRaw[id];
    if (typeof entry !== 'object' || entry === null) continue;
    const rec = entry as Record<string, unknown>;
    const def = PROPERTY_BY_ID[id];
    properties[id] = {
      renovation: cleanInt(rec.renovation, 0, def.maxRenovation),
      boughtDay: cleanInt(rec.boughtDay, 1, 1e7, 1),
    };
  }
  return {
    savings: cleanInt(src.savings, 0, 1e9),
    vault: cleanInt(src.vault, 0, 1e9),
    loan: sanitizeLoan(src.loan),
    properties,
    lastDay: cleanInt(src.lastDay, 0, 1e7),
    bankruptcies: cleanInt(src.bankruptcies, 0, 1e6),
    completedLoans: cleanInt(src.completedLoans, 0, 1e6),
    blockedUntilDay: cleanInt(src.blockedUntilDay, 0, 1e7),
  };
}

/** Gekaufte Immobilien-IDs in fester Reihenfolge. */
export function ownedPropertyIds(bank: BankSave): PropertyId[] {
  return PROPERTY_IDS.filter((id) => bank.properties[id] !== undefined);
}

/** Feste Rate für Betrag, Tagessatz und Laufzeit (Annuität, aufgerundet auf ganze Dollar). */
export function loanInstallment(principal: number, dailyRate: number, termDays: number): number {
  const p = Math.max(1, Math.round(principal));
  const n = Math.max(1, Math.round(termDays));
  const r = Math.max(0, dailyRate);
  if (r <= 0) return Math.ceil(p / n);
  const factor = Math.pow(1 + r, n);
  return Math.ceil((p * r * factor) / (factor - 1));
}

export interface LoanLimitInput {
  storyBeats: number;
  missionsCompleted: number;
  vehicles: readonly string[];
  properties: readonly PropertyId[];
}

/** Kreditlimit aus Fortschritt (Story, Missionen) und Sicherheiten (Fahrzeuge, Immobilien). */
export function loanLimit(input: LoanLimitInput): number {
  const beats = Math.max(0, Math.round(Number.isFinite(input.storyBeats) ? input.storyBeats : 0));
  const missions = Math.max(0, Math.round(Number.isFinite(input.missionsCompleted) ? input.missionsCompleted : 0));
  const progressBonus = Math.min(1500, beats * 100 + missions * 25);
  let collateral = 0;
  for (const specId of input.vehicles) {
    collateral += (vehiclePrice(specId) ?? 0) * COLLATERAL_VEHICLE_RATE;
  }
  for (const id of input.properties) {
    const def = PROPERTY_BY_ID[id];
    if (def) collateral += def.price * COLLATERAL_PROPERTY_RATE;
  }
  const raw = LOAN_BASE_LIMIT + progressBonus + collateral;
  return Math.min(LOAN_MAX_LIMIT, Math.floor(raw / 50) * 50);
}

// ------------------------------------------------------------ Aktionen

export interface BankActionResult {
  ok: boolean;
  message: string;
  bank: BankSave;
  cash: number;
}

function fail(bank: BankSave, cash: number, message: string): BankActionResult {
  return { ok: false, message, bank, cash };
}

function cloneBank(bank: BankSave): BankSave {
  return {
    ...bank,
    properties: { ...bank.properties },
    loan: bank.loan ? { ...bank.loan } : null,
  };
}

export type BankAccountId = 'giro' | 'savings' | 'vault';

export const BANK_ACCOUNT_LABEL: Readonly<Record<BankAccountId, string>> = {
  giro: 'Girokonto',
  savings: 'Sparkonto',
  vault: 'Tresor',
};

/** Geld zwischen Girokonto, Sparkonto und Tresor umbuchen (kostenlos, nur ganze Dollar). */
export function transferBankMoney(
  bank: BankSave,
  cash: number,
  from: BankAccountId,
  to: BankAccountId,
  amount: number,
): BankActionResult {
  const safeCash = Math.max(0, Math.floor(cash));
  if (from === to) return fail(bank, safeCash, 'Start- und Zielkonto sind gleich');
  const valid = (id: string): id is BankAccountId => id === 'giro' || id === 'savings' || id === 'vault';
  if (!valid(from) || !valid(to)) return fail(bank, safeCash, 'Unbekanntes Konto');
  const value = Math.round(Number.isFinite(amount) ? amount : 0);
  if (value < 1) return fail(bank, safeCash, 'Bitte einen Betrag ab 1 $ angeben');
  const source = from === 'giro' ? safeCash : from === 'savings' ? bank.savings : bank.vault;
  if (value > source) {
    return fail(bank, safeCash, `Zu wenig Geld auf dem ${BANK_ACCOUNT_LABEL[from]} (${source} $)`);
  }
  const next = cloneBank(bank);
  let nextCash = safeCash;
  if (from === 'giro') nextCash -= value;
  else if (from === 'savings') next.savings -= value;
  else next.vault -= value;
  if (to === 'giro') nextCash += value;
  else if (to === 'savings') next.savings += value;
  else next.vault += value;
  return {
    ok: true,
    message: `${value} $ von ${BANK_ACCOUNT_LABEL[from]} auf ${BANK_ACCOUNT_LABEL[to]} umgebucht`,
    bank: next,
    cash: nextCash,
  };
}

export interface TakeLoanContext {
  day: number;
  limit: number;
  autoPay: boolean;
}

/** Kredit aufnehmen: prüft Limit, bestehenden Kredit und Konkurs-Sperre. */
export function takeLoan(bank: BankSave, cash: number, amount: number, ctx: TakeLoanContext): BankActionResult {
  const safeCash = Math.max(0, Math.floor(cash));
  const day = Math.max(1, Math.round(ctx.day));
  if (bank.loan) return fail(bank, safeCash, 'Es läuft schon ein Kredit. Bitte zuerst zurückzahlen.');
  if (day < bank.blockedUntilDay) {
    return fail(bank, safeCash, `Nach einem Konkurs ist ein neuer Kredit erst ab Spieltag ${bank.blockedUntilDay} möglich`);
  }
  const limit = Math.max(0, Math.floor(ctx.limit));
  const value = Math.round(Number.isFinite(amount) ? amount : 0);
  if (value < LOAN_MIN_AMOUNT) return fail(bank, safeCash, `Kleinster Kredit: ${LOAN_MIN_AMOUNT} $`);
  if (value > limit) return fail(bank, safeCash, `Kreditlimit ${limit} $ – dein Wunsch ist zu hoch`);
  const next = cloneBank(bank);
  const installment = loanInstallment(value, LOAN_DAILY_RATE, LOAN_TERM_DAYS);
  next.loan = {
    principal: value,
    balance: value,
    dailyRate: LOAN_DAILY_RATE,
    termDays: LOAN_TERM_DAYS,
    installment,
    autoPay: ctx.autoPay === true,
    startDay: day,
    dueSinceDay: null,
    pendingDue: 0,
    stage: 0,
    missed: 0,
    paidCount: 0,
  };
  return {
    ok: true,
    message: `Kredit über ${value} $ aufgenommen · Rate ${installment} $ pro Spieltag, ${LOAN_TERM_DAYS} Spieltage Laufzeit`,
    bank: next,
    cash: safeCash + value,
  };
}

/** Automatische Abbuchung der Rate an/aus schalten. */
export function setLoanAutoPay(bank: BankSave, cash: number, autoPay: boolean): BankActionResult {
  const safeCash = Math.max(0, Math.floor(cash));
  if (!bank.loan) return fail(bank, safeCash, 'Kein laufender Kredit');
  const next = cloneBank(bank);
  next.loan!.autoPay = autoPay === true;
  return {
    ok: true,
    message: autoPay
      ? 'Automatische Abbuchung an: die Rate wird jeden Spieltag vom Girokonto abgebucht.'
      : 'Automatische Abbuchung aus: die Rate zahlst du selbst im Handy.',
    bank: next,
    cash: safeCash,
  };
}

function payLoanDue(bank: BankSave, cash: number, auto: boolean): BankActionResult | null {
  const loan = bank.loan;
  if (!loan) return null;
  const due = Math.min(loan.pendingDue, loan.balance);
  if (due <= 0) return null;
  const next = cloneBank(bank);
  const l = next.loan!;
  const nextCash = Math.max(0, Math.floor(cash)) - due;
  l.balance -= due;
  l.pendingDue = 0;
  l.dueSinceDay = null;
  l.missed = 0;
  l.stage = 0;
  l.paidCount += 1;
  let message = `Rate ${due} $ bezahlt${auto ? ' (automatisch abgebucht)' : ''}`;
  if (l.balance <= 0) {
    next.loan = null;
    next.completedLoans += 1;
    message = `Kredit vollständig zurückgezahlt (${due} $ Rate).`;
  }
  return { ok: true, message, bank: next, cash: nextCash };
}

/** Fällige Rate selbst von der Bank abbuchen (Handy oder Schalter). */
export function payLoanRate(bank: BankSave, cash: number): BankActionResult {
  const safeCash = Math.max(0, Math.floor(cash));
  if (!bank.loan) return fail(bank, safeCash, 'Kein laufender Kredit');
  if (bank.loan.pendingDue <= 0) return fail(bank, safeCash, 'Gerade ist keine Rate fällig');
  if (safeCash < bank.loan.pendingDue) {
    return fail(bank, safeCash, `Zu wenig Geld auf dem Girokonto (${bank.loan.pendingDue - safeCash} $ fehlen)`);
  }
  return payLoanDue(bank, safeCash, false)!;
}

/** Kredit vorzeitig in einer Summe zurückzahlen. */
export function settleLoanEarly(bank: BankSave, cash: number): BankActionResult {
  const safeCash = Math.max(0, Math.floor(cash));
  if (!bank.loan) return fail(bank, safeCash, 'Kein laufender Kredit');
  const balance = bank.loan.balance;
  if (balance <= 0) return fail(bank, safeCash, 'Kein laufender Kredit');
  if (safeCash < balance) {
    return fail(bank, safeCash, `Zu wenig Geld zum Ablösen (${balance} $ offen)`);
  }
  const next = cloneBank(bank);
  next.loan = null;
  next.completedLoans += 1;
  return {
    ok: true,
    message: `Kredit abgelöst: ${balance} $ bezahlt, du bist schuldenfrei.`,
    bank: next,
    cash: safeCash - balance,
  };
}

/** Immobilie kaufen (nur wenn noch nicht im Besitz und genug Geld da ist). */
export function buyProperty(bank: BankSave, cash: number, id: string, day: number): BankActionResult {
  const safeCash = Math.max(0, Math.floor(cash));
  if (!isPropertyId(id)) return fail(bank, safeCash, 'Unbekannte Immobilie');
  const def = PROPERTY_BY_ID[id];
  if (bank.properties[id]) return fail(bank, safeCash, `${def.name} gehört dir schon`);
  if (safeCash < def.price) {
    return fail(bank, safeCash, `Zu wenig Geld (${def.price - safeCash} $ fehlen)`);
  }
  const next = cloneBank(bank);
  next.properties[id] = { renovation: 0, boughtDay: Math.max(1, Math.round(day)) };
  return {
    ok: true,
    message: `${def.name} gekauft (−${def.price} $). Miete kommt ab dem nächsten Spieltag.`,
    bank: next,
    cash: safeCash - def.price,
  };
}

/** Renovierung bezahlen: kostet Geld und erhöht Miete und Auslastung. */
export function renovateProperty(bank: BankSave, cash: number, id: string): BankActionResult {
  const safeCash = Math.max(0, Math.floor(cash));
  if (!isPropertyId(id)) return fail(bank, safeCash, 'Unbekannte Immobilie');
  const def = PROPERTY_BY_ID[id];
  const prop = bank.properties[id];
  if (!prop) return fail(bank, safeCash, `${def.name} gehört dir nicht`);
  const cost = renovationCostFor(def, prop.renovation);
  if (cost === null) return fail(bank, safeCash, `${def.name} ist voll ausgebaut`);
  if (safeCash < cost) return fail(bank, safeCash, `Zu wenig Geld (${cost - safeCash} $ fehlen)`);
  const next = cloneBank(bank);
  const level = prop.renovation + 1;
  next.properties[id] = { ...prop, renovation: level };
  return {
    ok: true,
    message: `${def.name} renoviert (Stufe ${level}, −${cost} $): mehr Miete und bessere Auslastung.`,
    bank: next,
    cash: safeCash - cost,
  };
}

// ------------------------------------------------------------ Tagesabrechnung

export type BankEvent =
  | { type: 'interest'; amount: number }
  | { type: 'rent'; id: PropertyId; amount: number }
  | { type: 'installment-paid'; amount: number; auto: boolean }
  | { type: 'mahnung'; fee: number; due: number }
  | { type: 'mahnung-erhoeht'; balance: number }
  | { type: 'repossessed'; specId: string; value: number; credited: number }
  | { type: 'loan-cleared'; reason: 'paid' | 'repossessed' | 'bankruptcy' }
  | { type: 'bankruptcy'; cleared: number; startCash: number; blockedUntilDay: number };

export interface BankDayContext {
  day: number;
  cash: number;
  /** Fahrzeuge in der Garage (Spec-IDs). */
  garage: readonly string[];
}

export interface BankDayResult {
  bank: BankSave;
  cash: number;
  garage: string[];
  events: BankEvent[];
  changed: boolean;
}

/** Fahrzeug, das bei der Pfändung zuerst dran ist (wertvollstes Auto außer dem Startauto). */
export function repossessionTarget(garage: readonly string[]): string | null {
  let best: string | null = null;
  let bestValue = -1;
  for (const specId of garage) {
    if (specId === PROTECTED_START_VEHICLE) continue;
    const value = vehiclePrice(specId) ?? 0;
    if (value > bestValue) {
      bestValue = value;
      best = specId;
    }
  }
  return best;
}

/**
 * Tageswechsel: Sparkonto-Zinsen, Kreditrate (automatisch oder offen), Mahnung/Zins/Pfändung/Konkurs
 * und Mieteinnahmen der Immobilien. Idempotent je Spieltag.
 */
export function settleBankDay(bank: BankSave, ctx: BankDayContext): BankDayResult {
  const day = Math.max(1, Math.round(ctx.day));
  const startCash = Math.max(0, Math.floor(Number.isFinite(ctx.cash) ? ctx.cash : 0));
  const garage = [...ctx.garage];
  // Erster Lauf eines Spielstands: nur Ausgangspunkt merken, keine rückwirkenden Buchungen.
  if (bank.lastDay === 0) {
    return { bank: { ...cloneBank(bank), lastDay: day }, cash: startCash, garage, events: [], changed: true };
  }
  if (day <= bank.lastDay) {
    return { bank, cash: startCash, garage, events: [], changed: false };
  }
  const next = cloneBank(bank);
  let cash = startCash;
  const events: BankEvent[] = [];

  const removePending = (loan: LoanState): void => {
    loan.pendingDue = 0;
    loan.dueSinceDay = null;
  };

  const payPending = (loan: LoanState, auto: boolean): void => {
    const due = Math.min(loan.pendingDue, loan.balance);
    cash -= due;
    loan.balance -= due;
    loan.paidCount += 1;
    loan.missed = 0;
    loan.stage = 0;
    removePending(loan);
    events.push({ type: 'installment-paid', amount: due, auto });
    if (loan.balance <= 0) {
      next.loan = null;
      next.completedLoans += 1;
      events.push({ type: 'loan-cleared', reason: 'paid' });
    }
  };

  const declareBankruptcy = (loan: LoanState, d: number): void => {
    const cleared = loan.balance;
    const fromSavings = Math.min(next.savings, cleared);
    next.savings -= fromSavings;
    next.loan = null;
    next.bankruptcies += 1;
    next.blockedUntilDay = d + KONKURS_BLOCK_DAYS;
    const startCash = cash < KONKURS_START_CASH ? KONKURS_START_CASH - cash : 0;
    cash += startCash;
    events.push({ type: 'bankruptcy', cleared, startCash, blockedUntilDay: next.blockedUntilDay });
    events.push({ type: 'loan-cleared', reason: 'bankruptcy' });
  };

  const missDue = (loan: LoanState, d: number): boolean => {
    loan.missed += 1;
    if (loan.stage === 0) {
      loan.stage = 1;
      loan.balance += MAHNGEBUEHR;
      events.push({ type: 'mahnung', fee: MAHNGEBUEHR, due: Math.min(loan.pendingDue, loan.balance) });
      return false;
    }
    if (loan.stage === 1) {
      loan.stage = 2;
      events.push({ type: 'mahnung-erhoeht', balance: loan.balance });
      return false;
    }
    // Mahnstufe 2 und weiter nicht gezahlt: Fahrzeug pfänden.
    const target = repossessionTarget(garage);
    if (!target) {
      declareBankruptcy(loan, d);
      return true;
    }
    const value = vehiclePrice(target) ?? 0;
    const credited = Math.min(loan.balance, Math.max(0, Math.round(value * REPO_CREDIT_RATE)));
    loan.balance -= credited;
    const index = garage.indexOf(target);
    if (index >= 0) garage.splice(index, 1);
    events.push({ type: 'repossessed', specId: target, value, credited });
    loan.missed = 0;
    loan.stage = 1;
    removePending(loan);
    if (loan.balance <= 0) {
      next.loan = null;
      next.completedLoans += 1;
      events.push({ type: 'loan-cleared', reason: 'repossessed' });
    }
    return true;
  };

  for (let d = next.lastDay + 1; d <= day; d += 1) {
    // 1. Sparkonto-Tageszins
    if (next.savings > 0) {
      const interest = Math.floor(next.savings * SAVINGS_DAILY_RATE);
      if (interest > 0) {
        next.savings += interest;
        events.push({ type: 'interest', amount: interest });
      }
    }

    // 2. Kredit
    let clearedThisDay = false;
    if (next.loan && next.loan.balance > 0 && d > next.loan.startDay) {
      const loan = next.loan;
      const rate = loan.dailyRate * (loan.stage === 2 ? LOAN_PENALTY_MULTIPLIER : 1);
      const interest = Math.round(loan.balance * rate);
      if (interest > 0) loan.balance += interest;

      if (loan.pendingDue > 0) {
        if (loan.autoPay && cash >= loan.pendingDue) {
          payPending(loan, true);
          if (loan.balance <= 0) clearedThisDay = true;
        } else {
          const removed = missDue(loan, d);
          if (removed) clearedThisDay = true;
        }
      }
      // Neue Rate nur, wenn der Kredit noch läuft und heute nichts offen/verpasst wurde.
      if (next.loan && !clearedThisDay && next.loan.pendingDue === 0 && next.loan.balance > 0) {
        const active = next.loan;
        const endDay = active.startDay + active.termDays;
        active.pendingDue = d > endDay ? active.balance : Math.min(active.installment, active.balance);
        active.dueSinceDay = d;
        if (active.autoPay && cash >= active.pendingDue) {
          payPending(active, true);
        }
      }
      // Kredit kann durch Zahlung oder Konkurs beendet sein.
      if (next.loan && next.loan.balance <= 0) {
        next.loan = null;
        next.completedLoans += 1;
        events.push({ type: 'loan-cleared', reason: 'paid' });
      }
    }

    // 3. Mieteinnahmen der Immobilien
    for (const id of PROPERTY_IDS) {
      const prop = next.properties[id];
      if (!prop || d <= prop.boughtDay) continue;
      const rent = dailyRentFor(PROPERTY_BY_ID[id], prop.renovation, d);
      if (rent <= 0) continue;
      cash += rent;
      events.push({ type: 'rent', id, amount: rent });
    }
  }

  next.lastDay = day;
  return { bank: next, cash, garage, events, changed: true };
}
