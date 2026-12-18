import assert from 'node:assert/strict';
import test from 'node:test';
import { SaveManager, type StorageLike } from '../save/SaveManager.ts';
import {
  AUTOHAUS_DISPLAY,
  AUTOHAUS_ID,
  AUTOHAUS_OWNER,
  INTERIORS,
  INTERIOR_BY_ID,
  InteriorSession,
  doorExitPosition,
  evaluateAutohausAction,
  findNearbyDoor,
  getAutohausActions,
  interiorSpawn,
  sellPrice,
  type AutohausContext,
} from './interiorData.ts';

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

test('Begehbare Gebäude: Türen für die 3 Läden, Autohaus und 4 weitere Orte', () => {
  const ids = INTERIORS.map((def) => def.id);
  for (const required of ['workshop', 'weaponShop', 'foodStand', 'autohaus', 'lobby', 'cafe', 'harborBar', 'shop247']) {
    assert.ok(ids.includes(required as (typeof ids)[number]), `Gebäude ${required} fehlt`);
  }
  assert.ok(INTERIORS.length >= 8);
  assert.equal(INTERIOR_BY_ID.autohaus.name, 'Autohaus Neon Bay');
  assert.equal(INTERIOR_BY_ID.autohaus.npcName, AUTOHAUS_OWNER);
  assert.equal(AUTOHAUS_OWNER, 'Herr Brandt');
  assert.equal(INTERIOR_BY_ID.workshop.shopId, 'workshop');
  assert.equal(INTERIOR_BY_ID.weaponShop.shopId, 'weaponShop');
  assert.equal(INTERIOR_BY_ID.foodStand.shopId, 'foodStand');
  // Jedes Gebäude hat eigene Maße, eine Tür und einen NPC.
  const sizes = new Set<string>();
  for (const def of INTERIORS) {
    assert.ok(def.width >= 8 && def.depth >= 8 && def.height >= 3, `${def.id}: Maße zu klein`);
    assert.ok(def.npcName.length > 0 && def.radius >= 3);
    sizes.add(def.theme);
  }
  assert.equal(sizes.size, INTERIORS.length, 'jedes Gebäude hat ein eigenes Thema');
});

test('Betreten/Verlassen: Innen/Außen-Zustand, Tür in Reichweite, Position vor der Tür', () => {
  const session = new InteriorSession();
  assert.equal(session.isInside, false);
  assert.equal(session.enter('autohaus'), true);
  assert.equal(session.isInside, true);
  assert.equal(session.insideId, AUTOHAUS_ID);
  // Zweites Betreten ohne Verlassen ist gesperrt.
  assert.equal(session.enter('lobby'), false);
  assert.equal(session.insideId, AUTOHAUS_ID);
  assert.equal(session.leave(), AUTOHAUS_ID);
  assert.equal(session.isInside, false);
  assert.equal(session.leave(), null);

  const autohaus = INTERIOR_BY_ID.autohaus;
  const near = findNearbyDoor(autohaus.doorX + 1, autohaus.doorZ + 0.5);
  assert.equal(near?.id, 'autohaus');
  assert.equal(findNearbyDoor(autohaus.doorX + 40, autohaus.doorZ), null);

  // Verlassen setzt den Spieler vor die Tür (nicht in die Wand).
  const exit = doorExitPosition(autohaus);
  assert.ok(Math.hypot(exit.x - autohaus.doorX, exit.z - autohaus.doorZ) <= 1.5);
  assert.equal(exit.yaw, autohaus.doorYaw);
  // Innenraum-Start liegt innerhalb des Raums.
  const spawn = interiorSpawn(autohaus);
  assert.ok(Math.abs(spawn.x) < autohaus.width / 2);
  assert.ok(Math.abs(spawn.z) < autohaus.depth / 2);
});

test('Autohaus: Kaufen zieht Geld ab und legt das Auto in die Garage', () => {
  const ctx: AutohausContext = { cash: 5000, owned: ['kestrel240'] };
  const actions = getAutohausActions(ctx);
  const buy = actions.find((action) => action.id === 'buy:viperaRS');
  assert.ok(buy && buy.enabled && buy.price === 4000);
  // Bereits besessene Autos werden nicht zum Kauf angeboten.
  assert.equal(actions.some((action) => action.id === 'buy:kestrel240'), false);

  const result = evaluateAutohausAction('buy:viperaRS', ctx);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.effect.cashDelta, -4000);
    assert.equal(result.effect.addOwned, 'viperaRS');
    assert.equal(result.effect.removeOwned, undefined);
  }
});

test('Autohaus: Zu wenig Geld verhindert den Kauf', () => {
  const ctx: AutohausContext = { cash: 100, owned: ['kestrel240'] };
  const actions = getAutohausActions(ctx);
  const buy = actions.find((action) => action.id === 'buy:kestrel240');
  assert.equal(buy, undefined);
  const locked = actions.find((action) => action.id === 'buy:viperaRS');
  assert.ok(locked && locked.enabled === false && locked.reason === 'Zu wenig Geld');
  const result = evaluateAutohausAction('buy:viperaRS', ctx);
  assert.equal(result.ok, false);
});

test('Autohaus: Verkaufen bringt 60 % und das letzte Auto bleibt geschützt', () => {
  assert.equal(sellPrice(4000), 2400);
  assert.equal(sellPrice(800), 480);
  assert.equal(sellPrice(1400), 840);

  const onlyOne: AutohausContext = { cash: 500, owned: ['kestrel240'] };
  const lastActions = getAutohausActions(onlyOne);
  const lastSell = lastActions.find((action) => action.id === 'sell:kestrel240');
  assert.ok(lastSell);
  assert.equal(lastSell?.enabled, false);
  assert.equal(lastSell?.reason, 'Das letzte Auto darf nicht verkauft werden');
  const blocked = evaluateAutohausAction('sell:kestrel240', onlyOne);
  assert.equal(blocked.ok, false);

  const two: AutohausContext = { cash: 500, owned: ['kestrel240', 'viperaRS'] };
  const sell = evaluateAutohausAction('sell:viperaRS', two);
  assert.equal(sell.ok, true);
  if (sell.ok) {
    assert.equal(sell.effect.cashDelta, 2400);
    assert.equal(sell.effect.removeOwned, 'viperaRS');
    assert.equal(sell.effect.addOwned, undefined);
  }
});

test('Ausstellung: 4 bis 6 echte Autos mit Preisen', () => {
  assert.ok(AUTOHAUS_DISPLAY.length >= 4 && AUTOHAUS_DISPLAY.length <= 6);
  const specs = new Set(AUTOHAUS_DISPLAY.map((car) => car.specId));
  assert.equal(specs.size, AUTOHAUS_DISPLAY.length);
});

test('Speichern: gekauftes Auto bleibt in der Garage, Verkauf wird gespeichert', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  manager.resetProgress();
  manager.addOwnedVehicle('viperaRS');
  manager.updatePlayer({ cash: 900 });
  manager.save('manual');

  const reloaded = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  const loaded = reloaded.reload();
  assert.equal(loaded.status, 'ok');
  assert.ok(loaded.state.garage.owned.includes('viperaRS'));
  assert.ok(loaded.state.garage.owned.includes('kestrel240'));
  assert.equal(loaded.state.player.cash, 900);

  // Verkauf entfernt das Auto und speichert den neuen Stand.
  assert.equal(reloaded.removeOwnedVehicle('viperaRS'), true);
  assert.equal(reloaded.state.garage.owned.includes('viperaRS'), false);
  // Das letzte Auto lässt sich nicht verkaufen.
  assert.equal(reloaded.removeOwnedVehicle('kestrel240'), false);
  assert.deepEqual(reloaded.state.garage.owned, ['kestrel240']);
  reloaded.save('manual');
  const again = new SaveManager({ storage, now: () => 3000, browserTimer: false });
  assert.deepEqual(again.reload().state.garage.owned, ['kestrel240']);
});
