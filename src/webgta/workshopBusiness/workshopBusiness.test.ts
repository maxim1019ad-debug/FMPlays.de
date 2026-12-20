import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { defaultTuning } from '../vehicle/tuning.ts';
import {
  WORKSHOP_BUSINESS,
  buyWorkshopBusiness,
  collectWorkshopIncome,
  createDefaultWorkshopBusinessSave,
  dailyEmployeeIncome,
  evaluateWorkshopService,
  getWorkshopBusinessView,
  hireWorkshopEmployee,
  paintServiceCost,
  repairServiceCost,
  sanitizeWorkshopBusinessSave,
  syncWorkshopBusinessDays,
  tuneServiceCost,
  upgradeWorkshopBusiness,
  workshopBays,
  workshopUpgradeCost,
} from './workshopBusinessData.ts';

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

test('Werkstatt-Betrieb: kaufen, nur einmal, nicht ohne Geld', () => {
  const start = createDefaultWorkshopBusinessSave();
  assert.equal(start.owned, false);
  assert.equal(workshopBays(1), 1);
  assert.ok(workshopBays(2) > workshopBays(1) && workshopBays(3) > workshopBays(2), 'mehr Plätze je Stufe');
  assert.ok(dailyEmployeeIncome(1) < dailyEmployeeIncome(2) && dailyEmployeeIncome(2) < dailyEmployeeIncome(3), 'mehr Verdienst je Stufe');

  const poor = buyWorkshopBusiness(start, 1, 100);
  assert.equal(poor.ok, false);
  assert.equal(poor.cashDelta, 0);
  assert.equal(poor.save.owned, false);

  const bought = buyWorkshopBusiness(start, 1, 10_000);
  assert.equal(bought.ok, true);
  assert.equal(bought.cashDelta, -WORKSHOP_BUSINESS.price);
  assert.equal(bought.save.owned, true);
  assert.equal(bought.save.level, 1);
  assert.equal(start.owned, false, 'alter Stand unverändert');

  const again = buyWorkshopBusiness(bought.save, 1, 99_999);
  assert.equal(again.ok, false);
  assert.equal(again.cashDelta, 0);
});

test('Werkstatt-Betrieb: Ausbaustufen bringen mehr Plätze und mehr Verdienst', () => {
  let save = buyWorkshopBusiness(createDefaultWorkshopBusinessSave(), 1, 50_000).save;
  const poor = upgradeWorkshopBusiness(save, 1, 10);
  assert.equal(poor.ok, false);
  assert.equal(poor.cashDelta, 0);
  assert.equal(poor.save.level, 1);

  const up1 = upgradeWorkshopBusiness(save, 1, 50_000);
  assert.equal(up1.ok, true);
  assert.equal(up1.cashDelta, -WORKSHOP_BUSINESS.upgradeCosts[0]);
  assert.equal(up1.save.level, 2);
  assert.equal(workshopBays(up1.save.level), 2);
  save = up1.save;

  const up2 = upgradeWorkshopBusiness(save, 1, 50_000);
  assert.equal(up2.ok, true);
  assert.equal(up2.cashDelta, -WORKSHOP_BUSINESS.upgradeCosts[1]);
  assert.equal(up2.save.level, 3);
  assert.equal(workshopBays(up2.save.level), 3);
  assert.equal(workshopUpgradeCost(3), null);
  assert.equal(upgradeWorkshopBusiness(up2.save, 1, 99_999).ok, false);

  const unowned = upgradeWorkshopBusiness(createDefaultWorkshopBusinessSave(), 1, 99_999);
  assert.equal(unowned.ok, false);
});

test('Werkstatt-Betrieb: Angestellter bringt pro Spieltag Einnahmen, Abholen zahlt aus', () => {
  let save = buyWorkshopBusiness(createDefaultWorkshopBusinessSave(), 1, 50_000).save;
  // Ohne Angestellten keine Einnahmen.
  const noEmployee = syncWorkshopBusinessDays(save, 3);
  assert.equal(noEmployee.pending, 0);

  const hirePoor = hireWorkshopEmployee(save, 1, 10);
  assert.equal(hirePoor.ok, false);
  const hired = hireWorkshopEmployee(save, 1, 50_000);
  assert.equal(hired.ok, true);
  assert.equal(hired.cashDelta, -WORKSHOP_BUSINESS.employeeHireCost);
  assert.equal(hired.save.employeeHired, true);
  assert.equal(hireWorkshopEmployee(hired.save, 1, 50_000).ok, false, 'nur einmal einstellbar');
  save = hired.save;

  // Tag 1 abgeschlossen → Einnahme Stufe 1 offen.
  const day2 = syncWorkshopBusinessDays(save, 2);
  assert.equal(day2.pending, dailyEmployeeIncome(1));
  assert.equal(day2.totalEarned, dailyEmployeeIncome(1));
  assert.equal(day2.lastSettledDay, 1);

  // Ausbau vor nächstem Tageswechsel: höherer Ertrag.
  const upgraded = upgradeWorkshopBusiness(day2, 2, 50_000).save;
  const day3 = syncWorkshopBusinessDays(upgraded, 3);
  assert.equal(day3.pending, dailyEmployeeIncome(1) + dailyEmployeeIncome(2));
  assert.equal(day3.totalEarned, dailyEmployeeIncome(1) + dailyEmployeeIncome(2));

  const collected = collectWorkshopIncome(day3, 3);
  assert.equal(collected.ok, true);
  assert.equal(collected.cashDelta, day3.pending);
  assert.equal(collected.save.pending, 0);
  assert.equal(collectWorkshopIncome(collected.save, 3).ok, false, 'am selben Tag nichts doppelt');

  // Mehrere Tage auf einmal (Schlafen).
  const jumped = syncWorkshopBusinessDays(collected.save, 6);
  assert.equal(jumped.pending, dailyEmployeeIncome(2) * 3);
  assert.equal(getWorkshopBusinessView(jumped, 6).pending, dailyEmployeeIncome(2) * 3);
  assert.equal(getWorkshopBusinessView(hired.save, 1).employeeIncome, dailyEmployeeIncome(1));

  // Ohne Angestellten nichts abzuholen.
  const unowned = collectWorkshopIncome(createDefaultWorkshopBusinessSave(), 4);
  assert.equal(unowned.ok, false);
  assert.equal(unowned.cashDelta, 0);
});

test('Werkstatt-Betrieb: Reparieren, Tunen und Lackieren gegen Geld', () => {
  const base = buyWorkshopBusiness(createDefaultWorkshopBusinessSave(), 1, 50_000).save;
  const tuning = defaultTuning();

  // Ohne Werkstatt keine Leistungen.
  const denied = evaluateWorkshopService(createDefaultWorkshopBusinessSave(), { kind: 'repair', health: 50, maxHealth: 100 }, 9999);
  assert.equal(denied.ok, false);

  // Reparatur: Kosten nach fehlendem Zustand, günstiger mit Ausbaustufe.
  const costL1 = repairServiceCost(40, 100, 1);
  const costL3 = repairServiceCost(40, 100, 3);
  assert.ok(costL1 > 0 && costL3 < costL1, 'Ausbaustufe senkt den Preis');
  assert.equal(repairServiceCost(100, 100, 1), 0);
  const repair = evaluateWorkshopService(base, { kind: 'repair', health: 40, maxHealth: 100 }, 1000);
  assert.equal(repair.ok, true);
  assert.equal(repair.cost, costL1);
  assert.equal(repair.repairTo, 100);
  assert.equal(repair.save.servicesDone, 1);
  assert.equal(repair.save.totalServiceSpent, costL1);
  assert.equal(evaluateWorkshopService(base, { kind: 'repair', health: 40, maxHealth: 100 }, 1).ok, false, 'zu wenig Geld');
  assert.equal(evaluateWorkshopService(base, { kind: 'repair', health: 100, maxHealth: 100 }, 1000).ok, false, 'schon heil');

  // Tuning: Motor, Turbo, Bremsen kosten Geld und erhöhen die Stufe.
  const engine = tuneServiceCost('engine', tuning, 1);
  assert.ok(engine && engine.nextLevel === 1);
  const tuned = evaluateWorkshopService(base, { kind: 'tune', part: 'engine', tuning }, 5000);
  assert.equal(tuned.ok, true);
  assert.equal(tuned.cost, engine!.cost);
  assert.equal(tuned.tuning!.engine, 1);
  assert.equal(tuned.save.servicesDone, 1);
  const turbo = evaluateWorkshopService(base, { kind: 'tune', part: 'turbo', tuning: tuned.tuning! }, 5000);
  assert.equal(turbo.ok, true);
  assert.equal(turbo.tuning!.turbo, 1);
  const brakes = evaluateWorkshopService(base, { kind: 'tune', part: 'brakes', tuning: turbo.tuning! }, 5000);
  assert.equal(brakes.ok, true);
  assert.equal(brakes.tuning!.brakes, 1);
  const maxed = evaluateWorkshopService(base, { kind: 'tune', part: 'engine', tuning: { ...tuning, engine: 3 } }, 9999);
  assert.equal(maxed.ok, false, 'Motorstufe max');

  // Lackieren: cost + Farbe/Finish landen im Tuning.
  const paintCost = paintServiceCost('matte', 1);
  assert.ok(paintCost > 0);
  const painted = evaluateWorkshopService(base, { kind: 'paint', tuning, finish: 'matte', toneId: 'red' }, 5000);
  assert.equal(painted.ok, true);
  assert.equal(painted.cost, paintCost);
  assert.equal(painted.tuning!.finish, 'matte');
  assert.equal(typeof painted.tuning!.color, 'number');
  assert.equal(evaluateWorkshopService(base, { kind: 'paint', tuning, finish: 'metallic' }, 1).ok, false);
});

test('Werkstatt-Betrieb: Save additiv, alte Stände lesbar, Sanitize und Roundtrip', () => {
  const old = sanitizeSave({ version: 3, player: { cash: 1234 } });
  assert.equal(old.workshopBusiness.owned, false);
  assert.equal(old.player.cash, 1234);
  assert.deepEqual(sanitizeWorkshopBusinessSave(undefined), createDefaultWorkshopBusinessSave());

  const cleaned = sanitizeWorkshopBusinessSave({ owned: false, level: 99, employeeHired: true, pending: 900 });
  assert.equal(cleaned.level, 1);
  assert.equal(cleaned.employeeHired, false, 'ohne Werkstatt kein Angestellter');
  assert.equal(cleaned.pending, 0);
  const clamped = sanitizeWorkshopBusinessSave({ owned: true, level: 99, employeeHired: true, pending: 500, servicesDone: 3 });
  assert.equal(clamped.level, 3);
  assert.equal(clamped.pending, 500);
  assert.equal(clamped.servicesDone, 3);

  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false, now: () => 1000 });
  let state = manager.state.workshopBusiness;
  state = buyWorkshopBusiness(state, 1, 100_000).save;
  state = upgradeWorkshopBusiness(state, 1, 100_000).save;
  state = hireWorkshopEmployee(state, 1, 100_000).save;
  state = syncWorkshopBusinessDays(state, 2);
  state = evaluateWorkshopService(state, { kind: 'repair', health: 20, maxHealth: 100 }, 100_000).save;
  manager.updateWorkshopBusiness(state);
  manager.save('manual');

  const reloaded = new SaveManager({ storage, browserTimer: false, now: () => 2000 });
  assert.equal(reloaded.state.workshopBusiness.owned, true);
  assert.equal(reloaded.state.workshopBusiness.level, 2);
  assert.equal(reloaded.state.workshopBusiness.employeeHired, true);
  assert.equal(reloaded.state.workshopBusiness.pending, dailyEmployeeIncome(2));
  assert.equal(reloaded.state.workshopBusiness.servicesDone, 1);
  reloaded.resetGarage();
  assert.equal(reloaded.state.workshopBusiness.owned, false);
});
