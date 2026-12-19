import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, SAVE_KEY, type StorageLike } from '../save/SaveManager.ts';
import {
  SHIFT_DEFS,
  SHIFT_ORDER,
  SHIFT_TIME_LIMIT_SEC,
  createDefaultShiftSave,
  sanitizeShiftSave,
  shiftMapOverview,
  shiftOrderCount,
  shiftPayMultiplier,
  shiftRankForShifts,
  shiftTip,
  shiftsPhoneJobList,
  shiftsToNextRank,
  type ShiftJobId,
} from './shiftsData.ts';
import { ShiftsEngine, type ShiftSignal, type ShiftTickContext } from './shiftsEngine.ts';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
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

function ctxAt(x: number, z: number, overrides: Partial<ShiftTickContext> = {}): ShiftTickContext {
  return {
    x,
    z,
    speed: 0,
    inVehicle: true,
    inJobVehicle: true,
    vehicleDestroyed: false,
    playerDead: false,
    wantedLevel: 0,
    ...overrides,
  };
}

/** Hält am aktuellen Ziel, bis der Schritt weiterläuft (oder Auftrag endet). */
function holdAtTarget(engine: ShiftsEngine, out: ShiftSignal[]): void {
  const target = engine.getTarget();
  assert.ok(target, 'Ziel muss es geben');
  let guard = 0;
  while (engine.isActive && guard < 200) {
    guard += 1;
    const before = `${engine.getActiveInfo()?.ordersDone}|${engine.getActiveInfo()?.stepIndex}`;
    engine.tick(0.05, ctxAt(target.x, target.z), out);
    const info = engine.getActiveInfo();
    if (!info || `${info.ordersDone}|${info.stepIndex}` !== before) break;
  }
}

/** Erledigt alle Aufträge einer Schicht schnell (an jedem Ziel halten). */
function completeShift(engine: ShiftsEngine, out: ShiftSignal[] = []): ShiftSignal[] {
  let guard = 0;
  while (engine.isActive && guard < 40) {
    guard += 1;
    const target = engine.getTarget();
    if (!target) break;
    holdAtTarget(engine, out);
    // Zwischen Zielen etwas fahren (kleine Schritte, damit es kein Teleport ist).
    for (let i = 1; i <= 5; i += 1) engine.tick(0.2, ctxAt(target.x + i * 10, target.z), out);
    for (let i = 4; i >= 1; i -= 1) engine.tick(0.2, ctxAt(target.x + i * 10, target.z), out);
  }
  return out;
}

test('Schicht-Jobs: fünf feste Standorte mit Ansprechpartner, eigenem Fahrzeug und Regeln', () => {
  assert.deepEqual([...SHIFT_ORDER], ['taxi', 'bus', 'courier', 'muell', 'tow']);
  const starts = new Set<string>();
  const vehicles = new Set<string>();
  for (const id of SHIFT_ORDER) {
    const def = SHIFT_DEFS[id];
    assert.ok(def.contactName.length > 0, `${id}: Ansprechpartner`);
    assert.ok(def.contactRole.length > 0, `${id}: Rolle`);
    assert.ok(def.start.label.length > 0, `${id}: Standort`);
    assert.ok(def.vehicleId.length > 0, `${id}: Fahrzeug`);
    assert.ok(def.rules.length > 0, `${id}: Regeln`);
    starts.add(`${def.start.x}|${def.start.z}`);
    vehicles.add(def.vehicleId);
    assert.ok(def.orders.length >= 4);
    assert.ok(def.orders.some((o) => o.minRank === 1));
    assert.ok(def.orders.some((o) => o.minRank > 1), `${id}: bessere Aufträge für höhere Ränge`);
    for (const order of def.orders) assert.ok(order.stops.length >= 2);
  }
  assert.equal(starts.size, 5, 'alle Standorte sind verschieden');
  assert.equal(vehicles.size, 5, 'jeder Job hat sein eigenes Fahrzeug');
  // Eigene Regeln: Bus hält an Haltestellen, Müll sammelt Tonnen, Abschleppen hängt Autos an.
  assert.ok(SHIFT_DEFS.bus.orders.every((o) => o.stops.every((s) => s.kind === 'stop')));
  assert.ok(SHIFT_DEFS.muell.orders.every((o) => o.stops.some((s) => s.kind === 'collect' && s.label.startsWith('Tonnen'))));
  assert.ok(SHIFT_DEFS.tow.orders.every((o) => o.stops[0]!.kind === 'hook' && o.stops.at(-1)!.label.includes('Werkstatt')));
  // Übersicht für die Karte zeigt Standorte, Ansprechpartner und laufende Schicht.
  const overview = shiftMapOverview(createDefaultShiftSave(), 'bus');
  assert.equal(overview.length, 5);
  assert.equal(overview.find((o) => o.id === 'bus')?.active, true);
  assert.equal(overview.find((o) => o.id === 'taxi')?.active, false);
  assert.ok(overview.find((o) => o.id === 'muell')?.contactName.length);
  // Handy-Liste mit Präfix sh-.
  const phone = shiftsPhoneJobList(createDefaultShiftSave(), 'taxi');
  assert.equal(phone.length, 5);
  assert.ok(phone.every((p) => p.id.startsWith('sh-')));
  assert.equal(phone.find((p) => p.id === 'sh-taxi')?.status, 'active');
  assert.ok(phone[0]!.tagline.includes('Rang 1'));
});

test('Schichtablauf: Zeitlimit 6 Minuten, mehrere Aufträge hintereinander, Ziel nur im Job-Fahrzeug', () => {
  const engine = new ShiftsEngine(() => 0);
  assert.equal(SHIFT_TIME_LIMIT_SEC, 420);
  assert.equal(engine.start('taxi'), true);
  assert.equal(engine.start('bus'), false, 'nur eine Schicht gleichzeitig');
  const info0 = engine.getActiveInfo();
  assert.ok(info0);
  assert.equal(info0.timeLeftSec, 420);
  assert.equal(info0.maxOrders, 4, 'Rang 1 hat 4 Aufträge');
  assert.equal(info0.ordersDone, 0);
  const target = engine.getTarget();
  assert.ok(target);

  // Falsches Fahrzeug / zu schnell: kein Fortschritt an der Haltestelle.
  const out: ShiftSignal[] = [];
  for (let i = 0; i < 20; i += 1) engine.tick(0.05, ctxAt(target.x, target.z, { inJobVehicle: false }), out);
  assert.equal(engine.getActiveInfo()?.holdSec, 0);
  for (let i = 0; i < 40; i += 1) engine.tick(0.05, ctxAt(target.x, target.z, { speed: 8 }), out);
  assert.equal(engine.getActiveInfo()?.holdSec, 0);

  // Anhalten am Ziel erledigt den Schritt und startet den nächsten Auftrag.
  holdAtTarget(engine, out);
  assert.equal(engine.getActiveInfo()?.stepIndex, 1);
  holdAtTarget(engine, out);
  assert.equal(engine.getActiveInfo()?.ordersDone, 1);
  assert.equal(engine.getActiveInfo()?.orderIndex, 2);
  assert.ok(out.some((s) => s.type === 'orderComplete'));
  assert.ok(out.some((s) => s.type === 'objective'));

  // Alle Aufträge erledigen: Schicht endet mit Abrechnung.
  completeShift(engine);
  assert.equal(engine.isActive, false);
  const settlement = engine.lastSettlement;
  assert.ok(settlement);
  assert.equal(settlement.reason, 'complete');
  assert.equal(settlement.orders, 4);
  assert.ok(settlement.km > 0);
  assert.equal(settlement.total, settlement.basePay + settlement.rankBonus + settlement.tip);
  assert.equal(settlement.shifts, 1);
});

test('Schichtablauf: Zeit abgelaufen ergibt Abrechnung mit erledigten Aufträgen', () => {
  const engine = new ShiftsEngine(() => 0);
  engine.start('courier');
  const out: ShiftSignal[] = [];
  const target = engine.getTarget()!;
  // Einen Auftrag schnell erledigen, danach die Zeit verstreichen lassen.
  holdAtTarget(engine, out);
  holdAtTarget(engine, out);
  assert.equal(engine.getActiveInfo()?.ordersDone, 1);
  for (let i = 0; i < SHIFT_TIME_LIMIT_SEC + 5 && engine.isActive; i += 1) engine.tick(1.0, ctxAt(0, 0), out);
  assert.equal(engine.isActive, false);
  const settlement = engine.lastSettlement;
  assert.ok(settlement);
  assert.equal(settlement.reason, 'timeout');
  assert.equal(settlement.orders, 1);
  assert.ok(settlement.total > 0);
  assert.ok(out.some((s) => s.type === 'shiftComplete'));
  void target;
});

test('Trinkgeld: schnell = voll, mittel = anteilig, langsam = keins', () => {
  assert.equal(shiftTip(80, 80, 45), 45);
  assert.equal(shiftTip(72, 80, 45), 45, 'ab 90 % Restzeit voll');
  const half = shiftTip(52, 80, 45); // 65 % Restzeit -> (0.65-0.4)/0.5 = 0.5
  assert.equal(half, 23);
  assert.equal(shiftTip(30, 80, 45), 0, 'unter 40 % Restzeit kein Trinkgeld');
  assert.equal(shiftTip(0, 80, 45), 0);

  // Schnelle Fahrt bringt Trinkgeld, langsame Fahrt nicht.
  const fast = new ShiftsEngine(() => 0);
  fast.start('taxi');
  const fastOut: ShiftSignal[] = [];
  holdAtTarget(fast, fastOut);
  holdAtTarget(fast, fastOut);
  const fastInfo = fast.getActiveInfo();
  assert.ok(fastInfo);
  const fastTipSignal = fastOut.find((s) => s.type === 'orderComplete');
  assert.ok(fastTipSignal && fastTipSignal.type === 'orderComplete' && fastTipSignal.tip > 0);

  const slow = new ShiftsEngine(() => 0);
  slow.start('taxi');
  const slowOut: ShiftSignal[] = [];
  // Absichtlich lange warten, bevor der erste Auftrag abgeschlossen wird.
  const firstTarget = slow.getTarget()!;
  for (let i = 0; i < 60; i += 1) slow.tick(1, ctxAt(firstTarget.x, firstTarget.z, { inJobVehicle: false }), slowOut);
  holdAtTarget(slow, slowOut);
  holdAtTarget(slow, slowOut);
  const slowTipSignal = slowOut.find((s) => s.type === 'orderComplete');
  assert.ok(slowTipSignal && slowTipSignal.type === 'orderComplete');
  assert.equal(slowTipSignal.tip, 0, 'langsame Fahrt: kein Trinkgeld');
  assert.ok(slow.getActiveInfo()!.basePay > 0);
});

test('Abrechnung: Fahrten, Kilometer, Trinkgeld, Lohn und Rangbonus stimmen', () => {
  const engine = new ShiftsEngine(() => 0);
  engine.start('tow');
  const out: ShiftSignal[] = [];
  completeShift(engine, out);
  const s = engine.lastSettlement!;
  assert.equal(s.jobId, 'tow');
  assert.equal(s.orders, 4);
  assert.ok(s.basePay > 0);
  assert.ok(s.tip > 0);
  assert.ok(s.km > 0);
  assert.equal(s.rankBonus, 0, 'Rang 1 hat noch keinen Bonus');
  assert.equal(s.total, s.basePay + s.tip + s.rankBonus);
  assert.equal(s.rankAfter, 1);
  assert.equal(s.shiftsToNextRank, 2);
  const completion = out.find((x) => x.type === 'shiftComplete');
  assert.ok(completion && completion.type === 'shiftComplete');
  assert.equal(completion.settlement.total, s.total);
});

test('Rang: nach 3 Schichten Rang 2 mit mehr Lohn und mehr Aufträgen, nach 8 Rang 3', () => {
  assert.equal(shiftRankForShifts(0), 1);
  assert.equal(shiftRankForShifts(2), 1);
  assert.equal(shiftRankForShifts(3), 2);
  assert.equal(shiftRankForShifts(7), 2);
  assert.equal(shiftRankForShifts(8), 3);
  assert.ok(shiftPayMultiplier(2) > shiftPayMultiplier(1));
  assert.ok(shiftPayMultiplier(3) > shiftPayMultiplier(2));
  assert.equal(shiftOrderCount(1), 4);
  assert.equal(shiftOrderCount(2), 5);
  assert.equal(shiftOrderCount(3), 6);
  assert.equal(shiftsToNextRank(0, 1), 3);
  assert.equal(shiftsToNextRank(3, 2), 5);
  assert.equal(shiftsToNextRank(8, 3), 0);

  const engine = new ShiftsEngine(() => 0);
  // Zwei Schichten: noch Rang 1.
  for (let i = 0; i < 2; i += 1) {
    engine.start('muell');
    completeShift(engine);
    assert.equal(engine.getProgress('muell').rank, 1);
  }
  // Dritte Schicht: Aufstieg auf Rang 2.
  engine.start('muell');
  completeShift(engine);
  assert.equal(engine.getProgress('muell').shifts, 3);
  assert.equal(engine.getProgress('muell').rank, 2);
  assert.equal(engine.lastSettlement?.rankUp, true);
  assert.equal(engine.lastSettlement?.rankAfter, 2);

  // Rang 2: mehr Lohn (Rangbonus) und 5 Aufträge.
  engine.start('muell');
  const info = engine.getActiveInfo()!;
  assert.equal(info.maxOrders, 5);
  assert.equal(info.rankLabel, 'Rang 2 · Fahrer');
  completeShift(engine);
  assert.ok((engine.lastSettlement?.rankBonus ?? 0) > 0, 'Rangbonus ab Rang 2');
  assert.equal(engine.getProgress('muell').rank, 2);

  // Bus bleibt unabhängig: eigener Rang je Job.
  assert.equal(engine.getProgress('bus').rank, 1);
  assert.equal(engine.getProgress('bus').shifts, 0);

  // Bis Rang 3 (8 Schichten).
  let guard = 0;
  while (engine.getProgress('muell').shifts < 8 && guard < 10) {
    guard += 1;
    engine.start('muell');
    completeShift(engine);
  }
  assert.equal(engine.getProgress('muell').shifts, 8);
  assert.equal(engine.getProgress('muell').rank, 3);
  engine.start('muell');
  assert.equal(engine.getActiveInfo()?.maxOrders, 6);
});

test('Save: Rang und Schichten bleiben erhalten, alte Stände starten bei Rang 1, Reset räumt auf', () => {
  const storage = new MemoryStorage();
  // Alter Stand ohne shifts-Feld (Version 2).
  storage.setItem(
    SAVE_KEY,
    JSON.stringify({
      version: 2,
      savedAt: 123,
      player: { x: 10, y: 0, z: 20, heading: 0, health: 90, armor: 10, cash: 777, stamina: 80, medkits: 1 },
      missions: { completed: ['race'], failed: [], active: null, checkpointIndex: 0, timeLeftSec: 0, packageCondition: 100 },
      stats: { missionsCompleted: 1 },
    }),
  );
  const old = new SaveManager({ storage, browserTimer: false, now: () => 1000 });
  const loaded = old.load();
  assert.equal(loaded.status, 'ok');
  assert.deepEqual(loaded.state.shifts, createDefaultShiftSave());
  for (const id of SHIFT_ORDER) {
    assert.equal(loaded.state.shifts.jobs[id].rank, 1, `${id}: alter Stand startet bei Rang 1`);
    assert.equal(loaded.state.shifts.jobs[id].shifts, 0);
  }
  old.dispose();

  const manager = new SaveManager({ storage, browserTimer: false, now: () => 2000 });
  const save = createDefaultShiftSave();
  save.jobs.bus = { shifts: 8, rank: 3, orders: 42, tips: 310, bestPay: 640 };
  save.jobs.taxi = { shifts: 2, rank: 2, orders: 7, tips: 80, bestPay: 400 };
  manager.updateShifts(save);
  assert.equal(manager.save('mission'), true);
  const raw = JSON.parse(storage.getItem(SAVE_KEY)!) as Record<string, unknown>;
  assert.ok(raw.shifts, 'shifts im Save');
  manager.dispose();

  const reloaded = new SaveManager({ storage, browserTimer: false, now: () => 3000 });
  const result = reloaded.reload();
  assert.equal(result.status, 'ok');
  assert.equal(result.state.shifts.jobs.bus.rank, 3);
  assert.equal(result.state.shifts.jobs.bus.shifts, 8);
  assert.equal(result.state.shifts.jobs.bus.bestPay, 640);
  assert.equal(result.state.shifts.jobs.taxi.rank, 2);
  // Manipulierte Werte werden begrenzt: Rang 2 bei 0 Schichten bleibt nicht unter Rang 1, Rang 99 wird 3.
  const cleaned = sanitizeShiftSave({ jobs: { taxi: { shifts: 0, rank: 99 }, bus: { shifts: 3, rank: 0 } } });
  assert.equal(cleaned.jobs.taxi.rank, 3);
  assert.equal(cleaned.jobs.bus.rank, 2);
  // Neues Spiel setzt Schicht-Fortschritt zurück.
  reloaded.resetGarage();
  assert.deepEqual(reloaded.state.shifts, createDefaultShiftSave());
  reloaded.dispose();
});

test('Engine laden: restore übernimmt Fortschritt und startet keine alte Schicht', () => {
  const engine = new ShiftsEngine(() => 0);
  engine.start('bus');
  const save = createDefaultShiftSave();
  save.jobs.bus = { shifts: 3, rank: 2, orders: 10, tips: 120, bestPay: 500 };
  engine.restore({ jobs: { bus: save.jobs.bus } });
  assert.equal(engine.isActive, false);
  assert.deepEqual(engine.getProgress('bus'), save.jobs.bus);
  assert.equal(engine.getProgress('taxi').rank, 1);
  assert.equal(engine.serialize().jobs.bus.rank, 2);
  const jobs: ShiftJobId[] = [...SHIFT_ORDER];
  assert.equal(jobs.length, 5);
  engine.start('bus');
  assert.equal(engine.getActiveInfo()?.maxOrders, 5);
});
