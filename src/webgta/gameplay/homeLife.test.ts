import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';
import { SAFEHOUSE_BY_ID } from './safehouseData.ts';
import { defaultFurnitureLayout, orderFurniture, removeFurnitureItem } from './furnitureData.ts';
import {
  ALARM_PRICE,
  BURGLARY_MAX,
  COFFEE_BUFF_SECONDS,
  COFFEE_SPEED_BONUS,
  FESTIVAL_HEAL,
  FRIDGE_HEAL,
  KETTLE_BUFF_SECONDS,
  MAX_BUFF_SECONDS,
  MOVE_BASE_COST,
  MOVE_COST_PER_BOX,
  RENT_PER_DAY,
  SHOWER_HEAL,
  SINK_HEAL,
  applyDrinkBuff,
  applyFurnitureHeal,
  boxesForItems,
  breakInAlarm,
  breakInHeat,
  buffSpeedMultiplier,
  buyAlarm,
  completeNeighborHelp,
  createDefaultHomeLifeSave,
  festivalSpot,
  furnitureResaleValue,
  furnitureValue,
  hasAlarm,
  helpTaskFor,
  isFestivalTime,
  movingCostFor,
  payRent,
  pickNeighborEvent,
  planMove,
  registerRent,
  rentFor,
  resolveBurglary,
  rollBurglaryDay,
  safehouseArea,
  sanitizeHomeLifeSave,
  settleRentDay,
  summarizeApartments,
  tickBuff,
} from './homeLifeData.ts';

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

test('Miete: Wohnfläche, Miete je Spieltag und Abbuchung am Tageswechsel', () => {
  const bude = SAFEHOUSE_BY_ID['bude-eisenkai'];
  const lagune = SAFEHOUSE_BY_ID['wohnung-lagune'];
  const penthouse = SAFEHOUSE_BY_ID['penthouse-heights'];
  assert.equal(safehouseArea(bude), 63);
  assert.equal(safehouseArea(lagune), 117);
  assert.equal(safehouseArea(penthouse), 234);
  assert.equal(rentFor('bude-eisenkai'), RENT_PER_DAY['bude-eisenkai']);
  assert.ok(rentFor('bude-eisenkai') < rentFor('wohnung-lagune'));
  assert.ok(rentFor('wohnung-lagune') < rentFor('penthouse-heights'));

  // Neue Wohnung an Tag 2 gekauft: keine Sofortmiete, erst an Tag 3.
  const start = registerRent(createDefaultHomeLifeSave(), 'bude-eisenkai', 2);
  const same = settleRentDay(start, ['bude-eisenkai'], 100, 2);
  assert.equal(same.cash, 100);
  assert.equal(same.events.length, 0);
  const next = settleRentDay(same.save, same.owned, same.cash, 3);
  assert.equal(next.cash, 100 - RENT_PER_DAY['bude-eisenkai']);
  assert.equal(next.events[0]?.type, 'paid');
  assert.equal(next.save.rent['bude-eisenkai']?.status, 'ok');
});

test('Mahnung und letzter Spieltag: kein sofortiger Rauswurf, erst danach', () => {
  let save = registerRent(createDefaultHomeLifeSave(), 'wohnung-lagune', 1);
  // Tag 2: Geld reicht nicht -> Mahnung mit letztem Spieltag 3.
  const day2 = settleRentDay(save, ['wohnung-lagune'], 10, 2);
  assert.equal(day2.owned.includes('wohnung-lagune'), true);
  assert.equal(day2.cash, 10);
  const ev = day2.events[0];
  assert.equal(ev?.type, 'mahnung');
  if (ev?.type === 'mahnung') assert.equal(ev.lastDay, 3);
  save = day2.save;
  assert.equal(save.rent['wohnung-lagune']?.status, 'mahnung');
  assert.equal(save.rent['wohnung-lagune']?.lastDay, 3);

  // Tag 3 (letzter Spieltag): immer noch kein Geld -> Wohnung bleibt noch.
  const day3 = settleRentDay(save, day2.owned, 0, 3);
  assert.equal(day3.owned.includes('wohnung-lagune'), true);
  assert.equal(day3.events[0]?.type, 'mahnung');
  save = day3.save;

  // Tag 4: letzter Spieltag vorbei -> Rauswurf.
  const day4 = settleRentDay(save, day3.owned, 0, 4);
  assert.equal(day4.owned.length, 0);
  assert.equal(day4.events[0]?.type, 'evicted');
  assert.equal(day4.save.rent['wohnung-lagune'], undefined);

  // Mahnung manuell zahlen rettet die Wohnung.
  const paid = payRent(save, 'wohnung-lagune', ['wohnung-lagune'], 200, 3);
  assert.equal(paid.ok, true);
  if (!paid.ok) return;
  assert.equal(paid.cash, 200 - RENT_PER_DAY['wohnung-lagune']);
  assert.equal(paid.save.rent['wohnung-lagune']?.status, 'ok');
  // Zu wenig Geld / keine offene Miete.
  const poor = payRent(save, 'wohnung-lagune', ['wohnung-lagune'], 1, 3);
  assert.equal(poor.ok, false);
  if (!poor.ok) assert.equal(poor.reason, 'poor');
  const nothing = payRent(createDefaultHomeLifeSave(), 'wohnung-lagune', ['wohnung-lagune'], 500, 3);
  assert.equal(nothing.ok, false);
  if (!nothing.ok) assert.equal(nothing.reason, 'nothing-due');
});

test('Umzug mit Kisten: Kosten, Möbel ziehen mit, zu große Möbel werden verkauft', () => {
  assert.equal(boxesForItems(0), 1);
  assert.equal(boxesForItems(4), 1);
  assert.equal(boxesForItems(5), 2);
  assert.equal(movingCostFor(9), MOVE_BASE_COST + 3 * MOVE_COST_PER_BOX);

  const fromItems = defaultFurnitureLayout('wohnung-lagune');
  const value = furnitureValue(fromItems);
  assert.ok(value > 0);
  assert.equal(furnitureResaleValue(fromItems), Math.floor(value * 0.5));

  // Umzug in die kleinere Bude: Möbel, die nicht passen, werden verkauft.
  const plan = planMove('wohnung-lagune', 'bude-eisenkai', fromItems, 5000, ['wohnung-lagune', 'bude-eisenkai']);
  assert.equal(plan.ok, true);
  if (!plan.ok) return;
  assert.equal(plan.boxes, boxesForItems(fromItems.length));
  assert.equal(plan.cost, movingCostFor(fromItems.length));
  assert.ok(plan.kept.length > 0);
  assert.ok(plan.kept.length + plan.sold.length === fromItems.length);
  assert.equal(plan.newFromLayout.length, 0);
  assert.equal(plan.newToLayout.length, plan.kept.length);
  assert.equal(plan.cashDelta, -plan.cost + plan.soldValue);
  assert.ok(plan.soldValue <= furnitureResaleValue(fromItems));
  for (const item of plan.kept) {
    assert.ok(item.x !== null);
  }

  // Fehlerfälle: nicht im Besitz, gleiche Wohnung, zu wenig Geld.
  const notOwned = planMove('wohnung-lagune', 'bude-eisenkai', fromItems, 5000, ['wohnung-lagune']);
  assert.equal(notOwned.ok, false);
  if (!notOwned.ok) assert.equal(notOwned.reason, 'not-owned');
  const same = planMove('wohnung-lagune', 'wohnung-lagune', fromItems, 5000, ['wohnung-lagune']);
  assert.equal(same.ok, false);
  if (!same.ok) assert.equal(same.reason, 'same');
  const poor = planMove('wohnung-lagune', 'bude-eisenkai', fromItems, 10, ['wohnung-lagune', 'bude-eisenkai']);
  assert.equal(poor.ok, false);
  if (!poor.ok) assert.equal(poor.reason, 'poor');
});

test('Möbelfunktionen: Kühlschrank, Dusche, Waschbecken, Kaffee/Tee-Bonus', () => {
  assert.equal(applyFurnitureHeal(50, FRIDGE_HEAL).health, 50 + FRIDGE_HEAL);
  assert.equal(applyFurnitureHeal(50, SHOWER_HEAL).healed, SHOWER_HEAL);
  assert.equal(applyFurnitureHeal(50, SINK_HEAL).healed, SINK_HEAL);
  assert.equal(applyFurnitureHeal(100, FRIDGE_HEAL).healed, 0);
  assert.equal(applyFurnitureHeal(95, SHOWER_HEAL).health, 100);

  const tea = applyDrinkBuff(0, 'kettle');
  assert.equal(tea.buffSec, KETTLE_BUFF_SECONDS);
  const coffee = applyDrinkBuff(tea.buffSec, 'coffee');
  assert.equal(coffee.buffSec, COFFEE_BUFF_SECONDS);
  // Wird nicht kürzer und nicht über die Obergrenze.
  assert.equal(applyDrinkBuff(coffee.buffSec, 'kettle').buffSec, COFFEE_BUFF_SECONDS);
  assert.equal(applyDrinkBuff(MAX_BUFF_SECONDS, 'coffee').buffSec, MAX_BUFF_SECONDS);
  assert.equal(buffSpeedMultiplier(0), 1);
  assert.equal(buffSpeedMultiplier(10), 1 + COFFEE_SPEED_BONUS);
  assert.equal(tickBuff(10, 4), 6);
  assert.equal(tickBuff(2, 10), 0);
});

test('Nachbarn: Klopfen, Lärmbeschwerde, Hilfe-Aufgabe, Nachbarschaftsfest', () => {
  const def = SAFEHOUSE_BY_ID['bude-eisenkai'];
  // Fernseher laut nach 22 Uhr -> Beschwerde.
  const noise = pickNeighborEvent(2, 23, { tvOn: true }, def);
  assert.equal(noise?.kind, 'noise');
  assert.match(noise!.text, /laut/);
  // Tagsüber TV an: keine Lärmbeschwerde.
  assert.notEqual(pickNeighborEvent(2, 15, { tvOn: true }, def)?.kind, 'noise');

  // Festtag (jeder 3. Spieltag) 14-20 Uhr im Hof.
  assert.equal(isFestivalTime(3, 15), true);
  assert.equal(isFestivalTime(4, 15), false);
  assert.equal(isFestivalTime(3, 22), false);
  const festival = pickNeighborEvent(3, 16, { tvOn: false }, def);
  assert.equal(festival?.kind, 'festival');
  const spot = festivalSpot(def);
  assert.ok(Math.hypot(spot.x - def.doorX, spot.z - def.doorZ) > 3);
  assert.equal(FESTIVAL_HEAL, 15);

  // Bestimmte Ereignisse sind deterministisch.
  assert.deepEqual(pickNeighborEvent(5, 12, { tvOn: false }, def), pickNeighborEvent(5, 12, { tvOn: false }, def));
  const kinds = new Set<string | undefined>();
  for (let day = 4; day <= 12; day += 1) {
    if (isFestivalTime(day, 12)) continue;
    kinds.add(pickNeighborEvent(day, 12, { tvOn: false }, def)?.kind);
  }
  assert.ok(kinds.has('knock') || kinds.has('help'));

  // Hilfe-Aufgabe: Ziel nahe der Tür, Belohnung im Rahmen.
  const help = helpTaskFor(5, def);
  assert.ok(help.reward >= 20 && help.reward <= 30);
  assert.ok(Math.hypot(help.offsetX, help.offsetZ) <= def.radius);
  const before = createDefaultHomeLifeSave();
  const after = completeNeighborHelp(before, help.reward);
  assert.equal(after.helpDone, before.helpDone + 1);
});

test('Sicherheit: Einbruch kostet etwas Geld, Alarmanlage hilft, Polizei wird gerufen', () => {
  const withoutAlarm = resolveBurglary(1000, false);
  assert.ok(withoutAlarm.loss > 0 && withoutAlarm.loss <= BURGLARY_MAX);
  assert.ok(withoutAlarm.loss < 1000, 'nicht das ganze Hab und Gut');
  assert.equal(withoutAlarm.alarmTriggered, false);
  assert.equal(withoutAlarm.heat, 0);
  assert.equal(withoutAlarm.neighborCallsPolice, true);
  assert.match(withoutAlarm.message, /Polizei/);

  const withAlarm = resolveBurglary(1000, true);
  assert.ok(withAlarm.loss < withoutAlarm.loss);
  assert.equal(withAlarm.alarmTriggered, true);
  assert.ok(withAlarm.heat > 0);
  assert.equal(withAlarm.neighborCallsPolice, true);

  // Wenig Bargeld: Verlust nie größer als das Geld.
  assert.ok(resolveBurglary(5, false).loss <= 5);
  assert.ok(resolveBurglary(5, true).loss <= 5);

  // Einbruchswurf: nicht an Tag 1, deterministisch, mit Abklingzeit.
  assert.equal(rollBurglaryDay(1, createDefaultHomeLifeSave(), 0), false);
  const hits: number[] = [];
  for (let day = 2; day <= 60; day += 1) if (rollBurglaryDay(day, createDefaultHomeLifeSave(), 0)) hits.push(day);
  assert.ok(hits.length > 0);
  assert.equal(rollBurglaryDay(hits[0]! + 1, { ...createDefaultHomeLifeSave(), burglaryDay: hits[0]! }, 0), false);

  // Alarmanlage kaufen.
  const save = createDefaultHomeLifeSave();
  const poor = buyAlarm(save, 'bude-eisenkai', ['bude-eisenkai'], ALARM_PRICE - 1);
  assert.equal(poor.ok, false);
  const bought = buyAlarm(save, 'bude-eisenkai', ['bude-eisenkai'], 1000);
  assert.equal(bought.ok, true);
  if (bought.ok) {
    assert.equal(bought.cash, 1000 - ALARM_PRICE);
    assert.equal(hasAlarm(bought.save, 'bude-eisenkai'), true);
    assert.equal(buyAlarm(bought.save, 'bude-eisenkai', ['bude-eisenkai'], 1000).ok, false);
  }

  // Tür aufbrechen: teure Wohnungen haben Alarmanlage.
  assert.equal(breakInAlarm(SAFEHOUSE_BY_ID['bude-eisenkai']), false);
  assert.equal(breakInAlarm(SAFEHOUSE_BY_ID['wohnung-lagune']), true);
  assert.equal(breakInAlarm(SAFEHOUSE_BY_ID['penthouse-heights']), true);
  assert.equal(breakInHeat(SAFEHOUSE_BY_ID['bude-eisenkai']), 0);
  assert.ok(breakInHeat(SAFEHOUSE_BY_ID['wohnung-lagune']) > 0);
});

test('Anzeige: Wohnungsgröße, Miete, Möbelwert und Mietstatus fürs Handy', () => {
  let save = registerRent(createDefaultHomeLifeSave(), 'bude-eisenkai', 1);
  const layout = defaultFurnitureLayout('bude-eisenkai');
  save = { ...save, rent: { ...save.rent, 'bude-eisenkai': { day: 2, status: 'mahnung', lastDay: 3, overdue: 1 } } };
  const summary = summarizeApartments(['bude-eisenkai'], 'bude-eisenkai', { 'bude-eisenkai': layout }, save);
  assert.equal(summary.length, 1);
  const item = summary[0]!;
  assert.equal(item.areaSqm, 63);
  assert.equal(item.rentPerDay, RENT_PER_DAY['bude-eisenkai']);
  assert.equal(item.furnitureCount, layout.length);
  assert.equal(item.furnitureValue, furnitureValue(layout));
  assert.equal(item.resaleValue, furnitureResaleValue(layout));
  assert.equal(item.rentStatus, 'mahnung');
  assert.equal(item.lastDay, 3);
  assert.equal(item.home, true);
  assert.equal(item.alarm, false);
});

test('Save: Wohnungsalltag bleibt erhalten, alte Spielstände laden Standardwerte', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  manager.resetProgress();
  manager.updatePlayer({ cash: 3000 });
  manager.addOwnedSafehouse('bude-eisenkai');
  manager.updateHomeLife(registerRent(manager.state.homeLife, 'bude-eisenkai', 1));
  const bought = buyAlarm(manager.state.homeLife, 'bude-eisenkai', ['bude-eisenkai'], 3000);
  assert.equal(bought.ok, true);
  if (bought.ok) manager.updateHomeLife({ ...bought.save, buffSec: 90, helpDone: 2 });
  const res = settleRentDay(manager.state.homeLife, ['bude-eisenkai'], 0, 2);
  manager.updateHomeLife(res.save);
  manager.save('safehouse');

  const reloaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.state.homeLife.rent['bude-eisenkai']?.status, 'mahnung');
  assert.equal(reloaded.state.homeLife.rent['bude-eisenkai']?.lastDay, 3);
  assert.equal(hasAlarm(reloaded.state.homeLife, 'bude-eisenkai'), true);
  assert.equal(reloaded.state.homeLife.buffSec, 90);
  assert.equal(reloaded.state.homeLife.helpDone, 2);

  // Alter Spielstand ohne homeLife: Standardwerte.
  const dirty = sanitizeSave({ version: 2, safehouses: { owned: ['bude-eisenkai'], last: 'bude-eisenkai' } });
  assert.deepEqual(dirty.homeLife, createDefaultHomeLifeSave());
  assert.deepEqual(sanitizeHomeLifeSave(undefined), createDefaultHomeLifeSave());
  assert.deepEqual(sanitizeHomeLifeSave({ alarm: ['bude-eisenkai', 'quatsch'], buffSec: 9999 }), {
    rent: {},
    alarm: ['bude-eisenkai'],
    buffSec: 600,
    lastEventDay: 0,
    helpDone: 0,
    burglaryDay: 0,
  });

  // Rauswurf entfernt die Wohnung aus dem Besitz.
  manager.setOwnedSafehouses(['wohnung-lagune'], 'bude-eisenkai');
  assert.equal(manager.state.safehouses.owned.includes('bude-eisenkai'), false);
  assert.equal(manager.ownsSafehouse('bude-eisenkai'), false);

  // Umzug verschiebt Möbel im Spielstand.
  manager.addOwnedSafehouse('bude-eisenkai');
  const ordered = orderFurniture(
    SAFEHOUSE_BY_ID['bude-eisenkai'],
    manager.getFurnitureLayout('bude-eisenkai'),
    'plant',
    'oliv',
    500,
  );
  assert.equal(ordered.ok, true);
  if (ordered.ok) manager.setFurnitureLayout('bude-eisenkai', ordered.items);
  const before = manager.getFurnitureLayout('wohnung-lagune');
  const plan = planMove(
    'wohnung-lagune',
    'bude-eisenkai',
    removeFurnitureItem(before, 'std-wohnung-lagune-poster'),
    5000,
    manager.state.safehouses.owned,
  );
  assert.equal(plan.ok, true);
  if (plan.ok) {
    manager.setFurnitureLayout('bude-eisenkai', plan.newToLayout);
    manager.setFurnitureLayout('wohnung-lagune', plan.newFromLayout);
  }
  assert.equal(manager.getFurnitureLayout('wohnung-lagune').length, 0);
  assert.equal(manager.getFurnitureLayout('bude-eisenkai').length, plan.ok ? plan.newToLayout.length : -1);
});
