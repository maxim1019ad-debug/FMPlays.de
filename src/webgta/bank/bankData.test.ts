import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KONKURS_BLOCK_DAYS,
  KONKURS_START_CASH,
  LOAN_DAILY_RATE,
  LOAN_MIN_AMOUNT,
  LOAN_TERM_DAYS,
  MAHNGEBUEHR,
  PROPERTY_BY_ID,
  PROPERTY_IDS,
  SAVINGS_DAILY_RATE,
  buyProperty,
  createDefaultBankSave,
  dailyRentFor,
  loanInstallment,
  loanLimit,
  occupancyFor,
  ownedPropertyIds,
  payLoanRate,
  renovateProperty,
  renovationCostFor,
  repossessionTarget,
  sanitizeBankSave,
  settleBankDay,
  settleLoanEarly,
  setLoanAutoPay,
  takeLoan,
  transferBankMoney,
  type BankSave,
} from './bankData.ts';
import { SaveManager, createDefaultSave, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { INTERIOR_BY_ID } from '../gameplay/interiorData.ts';
import { vehiclePrice } from '../vehicle/tuning.ts';

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function freshBank(overrides: Partial<BankSave> = {}): BankSave {
  return { ...createDefaultBankSave(), lastDay: 1, ...overrides };
}

function startManualLoan(bank: BankSave, cash: number, amount: number, day: number, limit = 8000) {
  return takeLoan(bank, cash, amount, { day, limit, autoPay: false });
}

// ------------------------------------------------------------ Zinsen

test('Sparkonto: kleine Tagesverzinsung wird jeden Spieltag gutgeschrieben', () => {
  assert.equal(SAVINGS_DAILY_RATE, 0.001);
  const bank = freshBank({ savings: 1000, lastDay: 5 });
  const day6 = settleBankDay(bank, { day: 6, cash: 0, garage: ['kestrel240'] });
  assert.equal(day6.bank.savings, 1001);
  assert.equal(day6.events.some((ev) => ev.type === 'interest' && ev.amount === 1), true);
  // Zins auf Zins: 1001 $ an Tag 7 bringt wieder 1 $.
  const day7 = settleBankDay(day6.bank, { day: 7, cash: 0, garage: ['kestrel240'] });
  assert.equal(day7.bank.savings, 1002);
  // Kleine Beträge bringen keine Cent-Bruchteile.
  const small = settleBankDay(freshBank({ savings: 100, lastDay: 5 }), { day: 6, cash: 0, garage: [] });
  assert.equal(small.bank.savings, 100);
  // Derselbe Spieltag wird nicht doppelt verzinst.
  const again = settleBankDay(day6.bank, { day: 6, cash: 0, garage: [] });
  assert.equal(again.changed, false);
  assert.equal(again.bank.savings, 1001);
});

test('Umbuchen zwischen Girokonto, Sparkonto und Tresor ist kostenlos und prüft den Stand', () => {
  const bank = freshBank({ savings: 50, vault: 25 });
  const toSavings = transferBankMoney(bank, 200, 'giro', 'savings', 150);
  assert.equal(toSavings.ok, true);
  assert.equal(toSavings.cash, 50);
  assert.equal(toSavings.bank.savings, 200);
  const toVault = transferBankMoney(toSavings.bank, toSavings.cash, 'giro', 'vault', 50);
  assert.equal(toVault.ok, true);
  assert.equal(toVault.cash, 0);
  assert.equal(toVault.bank.vault, 75);
  const back = transferBankMoney(toVault.bank, 0, 'vault', 'giro', 75);
  assert.equal(back.ok, true);
  assert.equal(back.cash, 75);
  assert.equal(back.bank.vault, 0);
  const tooMuch = transferBankMoney(back.bank, back.cash, 'giro', 'savings', 500);
  assert.equal(tooMuch.ok, false);
  assert.equal(tooMuch.cash, 75);
  assert.equal(tooMuch.bank.savings, 200);
  const zero = transferBankMoney(back.bank, back.cash, 'giro', 'savings', 0);
  assert.equal(zero.ok, false);
  const same = transferBankMoney(back.bank, back.cash, 'giro', 'giro', 10);
  assert.equal(same.ok, false);
});

// ------------------------------------------------------------ Kredit und Rate

test('Kreditlimit hängt von Fortschritt und Sicherheiten ab', () => {
  const base = loanLimit({ storyBeats: 0, missionsCompleted: 0, vehicles: [], properties: [] });
  assert.equal(base, 500);
  const kestrel = vehiclePrice('kestrel240') ?? 0;
  const withCar = loanLimit({ storyBeats: 0, missionsCompleted: 0, vehicles: ['kestrel240'], properties: [] });
  assert.ok(withCar > base);
  assert.equal(withCar % 50, 0);
  assert.equal(withCar, Math.floor((base + kestrel * 0.3) / 50) * 50);
  const withProgress = loanLimit({
    storyBeats: 5,
    missionsCompleted: 4,
    vehicles: ['kestrel240'],
    properties: ['garage-eisenkai'],
  });
  assert.ok(withProgress > withCar);
  // Obergrenze wird eingehalten.
  const rich = loanLimit({
    storyBeats: 999,
    missionsCompleted: 999,
    vehicles: ['rhino', 'mule', 'wolf', 'viperaRS'],
    properties: [...PROPERTY_IDS],
  });
  assert.equal(rich, 8000);
});

test('Kredit: feste Rate, Zins pro Spieltag, automatische Abbuchung vom Girokonto', () => {
  assert.equal(LOAN_TERM_DAYS, 10);
  assert.equal(LOAN_DAILY_RATE, 0.01);
  const installment = loanInstallment(500, 0.01, 10);
  assert.equal(installment, 53);
  assert.equal(loanInstallment(500, 0, 10), 50);

  const start = takeLoan(freshBank(), 100, 500, { day: 1, limit: 500, autoPay: true });
  assert.equal(start.ok, true);
  assert.equal(start.cash, 600);
  assert.equal(start.bank.loan?.balance, 500);
  assert.equal(start.bank.loan?.installment, 53);
  assert.equal(start.bank.loan?.autoPay, true);
  assert.equal(start.bank.loan?.startDay, 1);
  assert.equal(start.bank.loan?.pendingDue, 0);
  // Kein zweiter Kredit gleichzeitig.
  const second = takeLoan(start.bank, start.cash, 200, { day: 1, limit: 500, autoPay: true });
  assert.equal(second.ok, false);
  // Zu klein oder über Limit wird abgelehnt.
  assert.equal(takeLoan(freshBank(), 0, LOAN_MIN_AMOUNT - 1, { day: 2, limit: 500, autoPay: false }).ok, false);
  assert.equal(takeLoan(freshBank(), 0, 600, { day: 2, limit: 500, autoPay: false }).ok, false);

  // Tag 2: 1 % Zins auf 500 = 5 $, dann wird die Rate 53 $ automatisch abgebucht.
  const day2 = settleBankDay(start.bank, { day: 2, cash: start.cash, garage: ['kestrel240'] });
  assert.equal(day2.cash, 547);
  assert.equal(day2.bank.loan?.balance, 452);
  assert.equal(day2.bank.loan?.paidCount, 1);
  assert.equal(day2.bank.loan?.pendingDue, 0);
  assert.equal(day2.events.some((ev) => ev.type === 'installment-paid' && ev.amount === 53 && ev.auto), true);

  // Ohne genug Geld auf dem Girokonto wird nichts abgebucht und nichts stillschweigend überzogen.
  const poorStart = takeLoan(freshBank({ lastDay: 1 }), 0, 500, { day: 1, limit: 500, autoPay: true });
  const poorDay2 = settleBankDay(poorStart.bank, { day: 2, cash: 0, garage: ['kestrel240'] });
  assert.equal(poorDay2.cash, 0);
  assert.equal(poorDay2.bank.loan?.balance, 505);
  assert.equal(poorDay2.bank.loan?.pendingDue, 53);
  assert.equal(poorDay2.events.some((ev) => ev.type === 'installment-paid'), false);
});

test('Kredit: Rate selbst zahlen, Abbuchung umschalten und vorzeitig ablösen', () => {
  const start = startManualLoan(freshBank(), 100, 500, 1);
  assert.equal(start.ok, true);
  assert.equal(start.bank.loan?.autoPay, false);
  const day2 = settleBankDay(start.bank, { day: 2, cash: start.cash, garage: ['kestrel240'] });
  // Ohne Auto-Abbuchung bleibt die Rate offen, das Geld bleibt auf dem Girokonto.
  assert.equal(day2.cash, 600);
  assert.equal(day2.bank.loan?.balance, 505);
  assert.equal(day2.bank.loan?.pendingDue, 53);
  assert.equal(day2.bank.loan?.dueSinceDay, 2);
  assert.equal(day2.events.some((ev) => ev.type === 'mahnung'), false);

  const tooPoor = payLoanRate(day2.bank, 10);
  assert.equal(tooPoor.ok, false);
  assert.equal(tooPoor.cash, 10);

  const paid = payLoanRate(day2.bank, day2.cash);
  assert.equal(paid.ok, true);
  assert.equal(paid.cash, 547);
  assert.equal(paid.bank.loan?.balance, 452);
  assert.equal(paid.bank.loan?.pendingDue, 0);
  assert.equal(paid.bank.loan?.stage, 0);
  // Gerade nichts fällig.
  assert.equal(payLoanRate(paid.bank, paid.cash).ok, false);

  const toggled = setLoanAutoPay(paid.bank, paid.cash, true);
  assert.equal(toggled.ok, true);
  assert.equal(toggled.bank.loan?.autoPay, true);

  // Vorzeitig ablösen: kostet die ganze Restschuld, beendet den Kredit.
  const settle = settleLoanEarly(paid.bank, 1000);
  assert.equal(settle.ok, true);
  assert.equal(settle.cash, 548);
  assert.equal(settle.bank.loan, null);
  assert.equal(settle.bank.completedLoans, 1);
  assert.equal(settleLoanEarly(settle.bank, 1000).ok, false);
});

// ------------------------------------------------------------ Mahnung und Pfändung

test('Mahnung: verpasste Rate bringt Gebühr, dann doppelten Zins – nie Rauswurf, sondern Pfändung', () => {
  const start = startManualLoan(freshBank(), 0, 3000, 1);
  assert.equal(start.ok, true);
  const garage = ['kestrel240', 'viperaRS', 'cityCab90'];
  const week = ['kestrel240', 'viperaRS', 'cityCab90'];

  // Tag 2: Rate wird fällig, nicht bezahlt.
  const d2 = settleBankDay(start.bank, { day: 2, cash: 0, garage: week });
  assert.equal(d2.bank.loan?.stage, 0);
  assert.equal(d2.bank.loan?.missed, 0);
  assert.ok((d2.bank.loan?.pendingDue ?? 0) > 0);

  // Tag 3: immer noch offen -> Mahnung (Stufe 1) mit Gebühr.
  const d3 = settleBankDay(d2.bank, { day: 3, cash: 0, garage: week });
  assert.equal(d3.bank.loan?.stage, 1);
  assert.equal(d3.bank.loan?.missed, 1);
  assert.equal(d3.events.some((ev) => ev.type === 'mahnung' && ev.fee === MAHNGEBUEHR), true);
  const afterMahnung = d3.bank.loan!.balance;

  // Tag 4: weiter offen -> Mahnstufe 2 (erhöhter Zins).
  const d4 = settleBankDay(d3.bank, { day: 4, cash: 0, garage: week });
  assert.equal(d4.bank.loan?.stage, 2);
  assert.equal(d4.events.some((ev) => ev.type === 'mahnung-erhoeht'), true);
  assert.ok(d4.bank.loan!.balance > afterMahnung);

  // Tag 5: weiter offen -> teuerstes Auto außer dem Startauto wird gepfändet.
  const balanceBeforeRepo = d4.bank.loan!.balance;
  const d5 = settleBankDay(d4.bank, { day: 5, cash: 0, garage: week });
  const repo = d5.events.find((ev) => ev.type === 'repossessed');
  assert.ok(repo && repo.type === 'repossessed');
  assert.equal(repo.specId, 'viperaRS');
  assert.equal(repo.credited, Math.round((vehiclePrice('viperaRS') ?? 0) * 0.6));
  assert.deepEqual(d5.garage, ['kestrel240', 'cityCab90']);
  // Tag 5 bringt 2 % Zins auf die Restschuld, dann wird der Fahrzeugwert angerechnet.
  const expectedBalance = balanceBeforeRepo + Math.round(balanceBeforeRepo * 0.02) - repo.credited;
  assert.equal(d5.bank.loan?.balance, expectedBalance);
  assert.ok(expectedBalance > 0, 'Teilzahlung: Restschuld bleibt offen');
  assert.equal(d5.bank.loan?.stage, 1);
  assert.equal(d5.bank.loan?.missed, 0);
  assert.equal(repossessionTarget(['kestrel240']), null);
  assert.equal(repossessionTarget(garage), 'viperaRS');
  // Die Wohnung bleibt unberührt (kein Rauswurf im Bank-Modul).
  assert.equal(d5.bank.bankruptcies, 0);
});

test('Pfändung reduziert die Schuld nur teilweise, wenn das Auto weniger wert ist als die Restschuld', () => {
  const big = startManualLoan(freshBank(), 0, 7900, 1);
  assert.equal(big.ok, true);
  const garage = ['kestrel240', 'cityCab90'];
  let res = settleBankDay(big.bank, { day: 2, cash: 0, garage });
  res = settleBankDay(res.bank, { day: 3, cash: 0, garage }); // Mahnung
  res = settleBankDay(res.bank, { day: 4, cash: 0, garage }); // erhöhter Zins
  const before = res.bank.loan!.balance;
  res = settleBankDay(res.bank, { day: 5, cash: 0, garage });
  const repo = res.events.find((ev) => ev.type === 'repossessed');
  assert.ok(repo && repo.type === 'repossessed');
  assert.ok(repo.credited > 0 && repo.credited < before);
  // Tag 5 bringt vor der Pfändung noch 2 % Zins auf die Restschuld.
  assert.equal(res.bank.loan?.balance, before + Math.round(before * 0.02) - repo.credited);
  assert.equal(res.bank.loan?.stage, 1);
  assert.equal(res.bank.loan?.missed, 0);
  assert.deepEqual(res.garage, ['kestrel240']);
  // Das Startauto bleibt immer geschützt.
  assert.equal(res.garage.includes('kestrel240'), true);
});

// ------------------------------------------------------------ Konkurs

test('Konkurs ohne Fahrzeug: Kredit erlassen, Startgeld, Kreditsperre – kein Rauswurf', () => {
  const start = startManualLoan(freshBank({ savings: 50 }), 0, 500, 1);
  const garage = ['kestrel240'];
  let res = settleBankDay(start.bank, { day: 2, cash: 0, garage });
  res = settleBankDay(res.bank, { day: 3, cash: 0, garage }); // Mahnung
  res = settleBankDay(res.bank, { day: 4, cash: 0, garage }); // erhöhter Zins
  const debt = res.bank.loan!.balance;
  // Tag 5: Mahnstufe 2, kein Fahrzeug zum Pfänden -> Konkurs.
  res = settleBankDay(res.bank, { day: 5, cash: 0, garage });
  const bankruptcy = res.events.find((ev) => ev.type === 'bankruptcy');
  assert.ok(bankruptcy && bankruptcy.type === 'bankruptcy');
  // Am Konkurstag kommen noch 2 % Zins auf die Schuld, dann wird sie erlassen.
  assert.equal(bankruptcy.cleared, debt + Math.round(debt * 0.02));
  assert.equal(bankruptcy.startCash, KONKURS_START_CASH);
  assert.equal(bankruptcy.blockedUntilDay, 5 + KONKURS_BLOCK_DAYS);
  assert.equal(res.bank.loan, null);
  assert.equal(res.bank.bankruptcies, 1);
  assert.equal(res.bank.blockedUntilDay, 8);
  assert.equal(res.bank.savings, 0);
  assert.equal(res.cash, KONKURS_START_CASH);
  assert.deepEqual(res.garage, ['kestrel240']);
  assert.equal(res.events.some((ev) => ev.type === 'loan-cleared' && ev.reason === 'bankruptcy'), true);

  // Kredit bleibt spielbar: Sperre gilt nur kurz, danach ist ein neuer Kredit möglich.
  const during = takeLoan(res.bank, res.cash, 500, { day: 6, limit: 1000, autoPay: false });
  assert.equal(during.ok, false);
  assert.equal(during.bank.bankruptcies, 1);
  const after = takeLoan(res.bank, res.cash, 500, { day: 8, limit: 1000, autoPay: false });
  assert.equal(after.ok, true);
  assert.equal(after.cash, KONKURS_START_CASH + 500);
});

// ------------------------------------------------------------ Immobilien

test('Immobilien: kaufen, Miete pro Spieltag nach Lage und Auslastung', () => {
  assert.equal(PROPERTY_IDS.length, 3);
  assert.equal(PROPERTY_BY_ID['ladenlokal-altstadt'].kind, 'Ladenlokal');
  assert.equal(PROPERTY_BY_ID['garage-eisenkai'].kind, 'Garage');
  assert.equal(PROPERTY_BY_ID['baugrund-lindenpark'].kind, 'Baugrund');
  const bank = freshBank({ lastDay: 5 });
  const tooPoor = buyProperty(bank, 100, 'ladenlokal-altstadt', 5);
  assert.equal(tooPoor.ok, false);
  assert.equal(tooPoor.cash, 100);

  const bought = buyProperty(bank, 5000, 'garage-eisenkai', 5);
  assert.equal(bought.ok, true);
  assert.equal(bought.cash, 5000 - PROPERTY_BY_ID['garage-eisenkai'].price);
  assert.deepEqual(ownedPropertyIds(bought.bank), ['garage-eisenkai']);
  // Zweimal kaufen geht nicht.
  assert.equal(buyProperty(bought.bank, 9000, 'garage-eisenkai', 5).ok, false);

  const def = PROPERTY_BY_ID['garage-eisenkai'];
  const expectedRent = dailyRentFor(def, 0, 6);
  assert.ok(expectedRent > 0);
  const day6 = settleBankDay(bought.bank, { day: 6, cash: bought.cash, garage: ['kestrel240'] });
  assert.equal(day6.cash, bought.cash + expectedRent);
  assert.equal(day6.events.some((ev) => ev.type === 'rent' && ev.id === 'garage-eisenkai' && ev.amount === expectedRent), true);
  // Am Kauftag selbst gibt es noch keine Miete.
  const day5 = settleBankDay(bought.bank, { day: 5, cash: bought.cash, garage: [] });
  assert.equal(day5.changed, false);

  // Auslastung hängt von der Lage ab und schwankt mit dem Spieltag.
  const laden = PROPERTY_BY_ID['ladenlokal-altstadt'];
  const grund = PROPERTY_BY_ID['baugrund-lindenpark'];
  for (const day of [1, 2, 3, 10, 42]) {
    assert.ok(occupancyFor(laden, day, 0) > occupancyFor(grund, day, 0), `Tag ${day}: Altstadt besser als Lindenpark`);
  }
  const seen = new Set<number>();
  for (let day = 1; day <= 7; day += 1) seen.add(occupancyFor(laden, day, 0));
  assert.ok(seen.size > 1, 'Auslastung schwankt leicht je Spieltag');
  // Hohe Auslastung bringt mehr Miete als niedrige.
  const best = Math.max(...[...seen]);
  const worst = Math.min(...seen);
  assert.ok(best > worst);
});

test('Renovierung kostet Geld, wird teurer und erhöht Miete und Auslastung', () => {
  const def = PROPERTY_BY_ID['baugrund-lindenpark'];
  const bank = freshBank({ lastDay: 3 });
  const bought = buyProperty(bank, 3000, 'baugrund-lindenpark', 3);
  assert.equal(bought.ok, true);
  const cost0 = renovationCostFor(def, 0)!;
  assert.equal(cost0, def.renovationCost);

  // Zu wenig Geld: keine Renovierung.
  const poor = renovateProperty(bought.bank, cost0 - 1, 'baugrund-lindenpark');
  assert.equal(poor.ok, false);
  assert.equal(poor.cash, cost0 - 1);

  const rentBefore = dailyRentFor(def, 0, 8);
  const occBefore = occupancyFor(def, 8, 0);
  const reno = renovateProperty(bought.bank, bought.cash, 'baugrund-lindenpark');
  assert.equal(reno.ok, true);
  assert.equal(reno.cash, bought.cash - cost0);
  assert.equal(reno.bank.properties['baugrund-lindenpark']?.renovation, 1);
  const rentAfter = dailyRentFor(def, 1, 8);
  assert.ok(rentAfter > rentBefore);
  assert.ok(occupancyFor(def, 8, 1) > occBefore);
  // Nächste Stufe kostet mehr.
  assert.equal(renovationCostFor(def, 1), cost0 * 2);

  // Bis zur Maximalstufe ausbauen, danach nicht mehr.
  const second = renovateProperty(reno.bank, 10000, 'baugrund-lindenpark');
  assert.equal(second.ok, true);
  const third = renovateProperty(second.bank, 10000, 'baugrund-lindenpark');
  assert.equal(third.ok, true);
  assert.equal(third.bank.properties['baugrund-lindenpark']?.renovation, def.maxRenovation);
  assert.equal(renovationCostFor(def, def.maxRenovation), null);
  const full = renovateProperty(third.bank, 10000, 'baugrund-lindenpark');
  assert.equal(full.ok, false);
  // Mehr Renovierung bringt mehr Miete am selben Spieltag.
  assert.ok(dailyRentFor(def, 3, 8) > dailyRentFor(def, 1, 8));

  // Miete kommt am nächsten Spieltag aufs Girokonto.
  const settlement = settleBankDay({ ...third.bank, lastDay: 8 }, { day: 9, cash: 0, garage: [] });
  const rent = dailyRentFor(def, def.maxRenovation, 9);
  assert.equal(settlement.cash, rent);
});

// ------------------------------------------------------------ Save

test('Save: alter Spielstand ohne bank bleibt lesbar und startet mit leeren Konten', () => {
  const oldSave = createDefaultSave(1000) as unknown as Record<string, unknown>;
  delete oldSave.bank;
  const clean = sanitizeSave(oldSave);
  assert.deepEqual(clean.bank, createDefaultBankSave());
  assert.equal(clean.player.cash, createDefaultSave(1000).player.cash);
  // Unbekannte Felder überleben weiterhin.
  oldSave.customModData = { version: 9 };
  assert.deepEqual((sanitizeSave(oldSave) as unknown as Record<string, unknown>).customModData, { version: 9 });
});

test('Save: Bankstand wird gespeichert, geladen und beim Laden bereinigt', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.state.bank.loan, null);
  manager.updatePlayer({ cash: 1234 });
  manager.updateBank({
    ...createDefaultBankSave(),
    savings: 900,
    vault: 120,
    lastDay: 4,
    completedLoans: 1,
    properties: { 'ladenlokal-altstadt': { renovation: 2, boughtDay: 3 } },
    loan: {
      principal: 1000,
      balance: 812,
      dailyRate: 0.01,
      termDays: 10,
      installment: 106,
      autoPay: false,
      startDay: 4,
      dueSinceDay: 5,
      pendingDue: 106,
      stage: 1,
      missed: 1,
      paidCount: 0,
    },
  });
  assert.equal(manager.save('bank'), true);
  const loaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.bank.savings, 900);
  assert.equal(loaded.state.bank.vault, 120);
  assert.equal(loaded.state.bank.lastDay, 4);
  assert.equal(loaded.state.bank.completedLoans, 1);
  assert.equal(loaded.state.bank.properties['ladenlokal-altstadt']?.renovation, 2);
  assert.equal(loaded.state.bank.loan?.balance, 812);
  assert.equal(loaded.state.bank.loan?.stage, 1);
  assert.equal(loaded.state.bank.loan?.pendingDue, 106);
  assert.equal(loaded.state.player.cash, 1234);

  // Wieder laden und weiterspielen: Rate zahlen wird gespeichert.
  const paid = payLoanRate(loaded.state.bank, loaded.state.player.cash);
  assert.equal(paid.ok, true);
  loaded.updateBank(paid.bank);
  loaded.updatePlayer({ cash: paid.cash });
  assert.equal(loaded.save('bank'), true);
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.bank.loan?.balance, 706);
  assert.equal(reloaded.state.bank.loan?.stage, 0);
  assert.equal(reloaded.state.player.cash, 1128);
});

test('Save: kaputte Bankdaten werden abgefangen', () => {
  const cleaned = sanitizeBankSave({
    savings: -50,
    vault: 'viel',
    lastDay: -3,
    bankruptcies: 9999999,
    properties: { 'ladenlokal-altstadt': { renovation: 99, boughtDay: 0 }, 'haus-frei': { renovation: 1 } },
    loan: { principal: 500, balance: 0, installment: 50 },
  });
  assert.equal(cleaned.savings, 0);
  assert.equal(cleaned.vault, 0);
  assert.equal(cleaned.lastDay, 0);
  assert.equal(cleaned.loan, null);
  assert.equal(cleaned.properties['ladenlokal-altstadt']?.renovation, PROPERTY_BY_ID['ladenlokal-altstadt'].maxRenovation);
  assert.equal((cleaned.properties as Record<string, unknown>)['haus-frei'], undefined);
  assert.equal(sanitizeBankSave(null).savings, 0);
  assert.equal(sanitizeBankSave('kaputt').loan, null);
});

// ------------------------------------------------------------ Filiale

test('Bankfiliale in der Altstadt ist begehbar und öffnet am Schalter die Bank-App', () => {
  const bank = INTERIOR_BY_ID.bank;
  assert.ok(bank);
  assert.equal(bank.bankBranch, true);
  assert.equal(bank.theme, 'bank');
  assert.equal(bank.district.startsWith('Altstadt'), true);
  assert.ok(bank.doorZ < -560, 'Tür liegt im Altstadt-Band');
  assert.ok(bank.width >= 20 && bank.depth >= 14, 'genug Platz für Schalter und Tresorraum');
});
