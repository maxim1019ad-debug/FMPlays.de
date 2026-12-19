import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSAULT_TIMEOUT_SEC,
  CONTRACT_COLLECT_TARGETS,
  CONTRACT_OFFERS as OFFERS,
  GANGS,
  GANG_IDS,
  GANG_ACTIVE_RADIUS,
  GANG_ASSAULT_SQUAD,
  GANG_ATTACK_DAMAGE,
  GANG_ATTACK_INTERVAL,
  GANG_CAR_HEALTH,
  GANG_DESPAWN_RADIUS,
  GANG_MAX_ACTIVE_MEMBERS,
  GANG_MEMBER_HEALTH,
  GANG_PATROL_MEMBERS,
  INCOME_INTERVAL_SEC,
  INCOME_MAX_PER_TICK,
  INCOME_PER_TERRITORY,
  RESPECT_CAPTURE_OTHER,
  RESPECT_CAPTURE_OWNER,
  RESPECT_FRIENDLY,
  RESPECT_HOSTILE,
  RESPECT_MAX,
  RESPECT_MIN,
  RETALIATION_DELAY_SEC,
  TAKEOVER_HOLD_SEC,
  TAKEOVER_KILLS_REQUIRED,
  TERRITORIES,
  TERRITORY_IDS,
  advanceTakeoverHold,
  applyRespect,
  applyRetaliationResult,
  claimTerritoryInSave,
  computeIncomePayout,
  contractOfferById,
  contractOfferForGang,
  contractRespectDelta,
  contractTarget,
  contractNeedsVehicle,
  countOwnedTerritories,
  createDefaultGangSave,
  inTerritory,
  isGangId,
  isHostileWithoutProvocation,
  isTerritoryId,
  ownedTerritoryAt,
  retaliationDue,
  sanitizeGangSave,
  stanceForRespect,
  takeoverPhase,
  territoryOfGang,
} from './gangData.ts';
import { DISTRICTS } from '../world/cityPlan.ts';
import { WEAPONS } from '../player/playerConfig.ts';
import {
  SAVE_KEY,
  SaveManager,
  createDefaultSave,
  sanitizeSave,
  type StorageLike,
} from '../save/SaveManager.ts';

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

/* ------------------------------------------------------------------ Daten */

test('Banden/Reviere: 3 Banden mit eigenen Namen, Farben, Waffen, Autos und je einem anderen Stadtteil', () => {
  assert.equal(GANG_IDS.length, 3);
  assert.equal(TERRITORY_IDS.length, 3);
  const names = new Set<string>();
  const colors = new Set<string>();
  const districts = new Set<string>();
  const cars = new Set<string>();
  for (const id of GANG_IDS) {
    const gang = GANGS[id];
    assert.equal(isGangId(id), true);
    assert.ok(gang.name.length >= 4, id);
    assert.ok(gang.color.startsWith('#') && gang.color.length === 7, id);
    assert.ok(gang.car.name.length > 0 && gang.car.bodyColor >= 0, id);
    assert.ok(gang.weapons.length >= 1, id);
    for (const weapon of gang.weapons) assert.ok(weapon in WEAPONS, `${id}: unbekannte Waffe ${weapon}`);
    assert.ok(gang.weapons.includes(gang.primaryWeapon), id);
    assert.ok(districts.add(gang.district), `${id}: doppelter Stadtteil`);
    assert.ok(gang.district in DISTRICTS, `${id}: Stadtteil fehlt im Stadtplan`);
    names.add(gang.name);
    colors.add(gang.color);
    cars.add(gang.car.name);
    // Eigenes Stammrevier im selben Stadtteil.
    const home = territoryOfGang(id);
    assert.equal(home.gangId, id);
    assert.equal(home.district, gang.district);
  }
  assert.equal(names.size, 3);
  assert.equal(colors.size, 3);
  assert.equal(cars.size, 3);
});

test('Reviere: Zonen, Treffpunkte, Patrouillen und Auto-Runden liegen im Stadtteil und sind endlich', () => {
  for (const id of TERRITORY_IDS) {
    const def = TERRITORIES[id];
    assert.equal(isTerritoryId(id), true);
    const bounds = DISTRICTS[def.district].bounds;
    assert.ok(def.x >= bounds.x0 && def.x <= bounds.x1, `${id} x außerhalb`);
    assert.ok(def.z >= bounds.z0 && def.z <= bounds.z1, `${id} z außerhalb`);
    assert.ok(def.radius >= 30 && def.radius <= 80, `${id} Radius`);
    assert.ok(inTerritory(def, def.hangout.x, def.hangout.z), `${id} Treffpunkt außerhalb`);
    assert.ok(def.patrol.length >= 3, `${id} Patrouille`);
    assert.ok(def.carLoop.length >= 3, `${id} Auto-Runde`);
    for (const p of [...def.patrol, ...def.carLoop]) {
      assert.ok(Math.abs(p.x) <= 800 && Math.abs(p.z) <= 800, `${id} Punkt außerhalb der Karte`);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z));
    }
  }
});

test('Balance/Kampfwerte: enge NPC-Grenzen und faire Werte', () => {
  assert.ok(GANG_MAX_ACTIVE_MEMBERS <= 16 && GANG_MAX_ACTIVE_MEMBERS >= 9);
  assert.ok(GANG_PATROL_MEMBERS >= 2 && GANG_PATROL_MEMBERS <= 4);
  assert.ok(TAKEOVER_KILLS_REQUIRED >= 3 && TAKEOVER_KILLS_REQUIRED <= 5);
  assert.equal(GANG_ASSAULT_SQUAD, TAKEOVER_KILLS_REQUIRED);
  assert.ok(GANG_MEMBER_HEALTH >= 40 && GANG_MEMBER_HEALTH <= 90);
  assert.ok(GANG_ATTACK_DAMAGE >= 4 && GANG_ATTACK_DAMAGE <= 12);
  assert.ok(GANG_ATTACK_INTERVAL >= 0.8 && GANG_ATTACK_INTERVAL <= 1.6);
  assert.ok(GANG_CAR_HEALTH >= 80 && GANG_CAR_HEALTH <= 250);
  assert.ok(GANG_ACTIVE_RADIUS <= 180);
  assert.ok(GANG_DESPAWN_RADIUS > GANG_ACTIVE_RADIUS);
  assert.ok(TAKEOVER_HOLD_SEC >= 5 && TAKEOVER_HOLD_SEC <= 20);
  assert.ok(ASSAULT_TIMEOUT_SEC > TAKEOVER_HOLD_SEC);
  assert.ok(RETALIATION_DELAY_SEC >= 180);
});

/* ------------------------------------------------------------------ Respekt */

test('Rufberechnung: Grenzen, Schwellen und Freund/Neutral/Feind', () => {
  assert.equal(RESPECT_MIN, -100);
  assert.equal(RESPECT_MAX, 100);
  assert.ok(RESPECT_HOSTILE < 0 && RESPECT_FRIENDLY > 0);
  assert.equal(applyRespect(0, 25), 25);
  assert.equal(applyRespect(90, 40), RESPECT_MAX);
  assert.equal(applyRespect(-90, -40), RESPECT_MIN);
  assert.equal(applyRespect(10, Number.NaN), 10);
  assert.equal(stanceForRespect(RESPECT_FRIENDLY), 'friendly');
  assert.equal(stanceForRespect(RESPECT_FRIENDLY - 1), 'neutral');
  assert.equal(stanceForRespect(0), 'neutral');
  assert.equal(stanceForRespect(RESPECT_HOSTILE), 'hostile');
  assert.equal(stanceForRespect(RESPECT_HOSTILE - 5), 'hostile');
});

test('Freund/Feind-Umschaltung: freundliche Banden greifen nie an, feindliche nur im eigenen Revier', () => {
  assert.equal(isHostileWithoutProvocation('friendly', true), false);
  assert.equal(isHostileWithoutProvocation('neutral', true), false);
  assert.equal(isHostileWithoutProvocation('hostile', false), false);
  assert.equal(isHostileWithoutProvocation('hostile', true), true);
});

/* ------------------------------------------------------------------ Übernahme */

test('Übernahme-Logik: Phase wechselt bei 4 Kills → Haltezeit → erobert', () => {
  assert.equal(takeoverPhase(0, 0), 'assault');
  assert.equal(takeoverPhase(TAKEOVER_KILLS_REQUIRED - 1, 999), 'assault');
  assert.equal(takeoverPhase(TAKEOVER_KILLS_REQUIRED, 0), 'holding');
  assert.equal(takeoverPhase(TAKEOVER_KILLS_REQUIRED, TAKEOVER_HOLD_SEC - 0.1), 'holding');
  assert.equal(takeoverPhase(TAKEOVER_KILLS_REQUIRED, TAKEOVER_HOLD_SEC), 'captured');

  // Haltezeit startet erst nach genug Kills, läuft nur im Revier und ist gedeckelt.
  assert.equal(advanceTakeoverHold(0, 1, TAKEOVER_KILLS_REQUIRED - 1, true), 0);
  assert.equal(advanceTakeoverHold(0, 2, TAKEOVER_KILLS_REQUIRED, false), 0);
  assert.equal(advanceTakeoverHold(0, 3, TAKEOVER_KILLS_REQUIRED, true), 3);
  // Außerhalb pausiert die Haltezeit (kein Verlust, kein Fortschritt).
  assert.equal(advanceTakeoverHold(4, 5, TAKEOVER_KILLS_REQUIRED, false), 4);
  assert.equal(advanceTakeoverHold(TAKEOVER_HOLD_SEC - 1, 5, TAKEOVER_KILLS_REQUIRED, true), TAKEOVER_HOLD_SEC);
});

test('Revierübernahme im Save: Besitzer, Zeiten, Respekt und Zähler', () => {
  const fresh = createDefaultGangSave();
  const now = 1200;
  const claimed = claimTerritoryInSave(fresh, 'kronenmarkt', now);
  assert.equal(claimed.territories.kronenmarkt.owner, 'player');
  assert.equal(claimed.territories.kronenmarkt.capturedAt, now);
  assert.equal(claimed.territories.kronenmarkt.lastIncomeAt, now);
  assert.equal(claimed.territories.kronenmarkt.retakeAt, now + RETALIATION_DELAY_SEC);
  assert.equal(claimed.territories.neonstrip.owner, 'gang');
  assert.equal(claimed.respect.kronen, RESPECT_CAPTURE_OWNER);
  assert.equal(claimed.respect.neon, RESPECT_CAPTURE_OTHER);
  assert.equal(claimed.respect.linden, RESPECT_CAPTURE_OTHER);
  assert.equal(claimed.captures, 1);
  // Original bleibt unverändert (immutabel).
  assert.equal(fresh.territories.kronenmarkt.owner, 'gang');
  assert.equal(countOwnedTerritories(claimed.territories), 1);
  assert.equal(ownedTerritoryAt(claimed.territories, TERRITORIES.kronenmarkt.x, TERRITORIES.kronenmarkt.z)?.id, 'kronenmarkt');
  assert.equal(ownedTerritoryAt(claimed.territories, TERRITORIES.neonstrip.x, TERRITORIES.neonstrip.z), null);
});

/* ------------------------------------------------------------------ Einnahmen */

test('Einnahmen-Deckel: nur nach Intervall, 90 $ pro Revier, max 270 $ pro Auszahlung, kein Nachholen', () => {
  assert.equal(INCOME_PER_TERRITORY, 90);
  assert.equal(INCOME_INTERVAL_SEC, 180);
  assert.equal(INCOME_MAX_PER_TICK, 270);
  // Zu früh → keine Auszahlung.
  assert.deepEqual(computeIncomePayout(1, INCOME_INTERVAL_SEC - 1), { due: false, payout: 0, owned: 1 });
  // Genau fällig → ein Revier zahlt 90 $.
  assert.deepEqual(computeIncomePayout(1, INCOME_INTERVAL_SEC), { due: true, payout: 90, owned: 1 });
  // Zwei Reviere → 180 $.
  assert.deepEqual(computeIncomePayout(2, INCOME_INTERVAL_SEC + 50), { due: true, payout: 180, owned: 2 });
  // Drei Reviere → 270 $ (Deckel).
  assert.deepEqual(computeIncomePayout(3, 10_000), { due: true, payout: 270, owned: 3 });
  // Auch manipulierte Werte (viele Reviere, sehr lange Zeit) zahlen nie mehr als der Deckel.
  assert.equal(computeIncomePayout(99, 999_999).payout, INCOME_MAX_PER_TICK);
  // Kein eigenes Revier → nie eine Auszahlung.
  assert.deepEqual(computeIncomePayout(0, 999_999), { due: false, payout: 0, owned: 0 });
  assert.equal(computeIncomePayout(-3, 999_999).due, false);
});

/* ------------------------------------------------------------------ Rückeroberung */

test('Rückeroberung: nur eigene Reviere, abschaltbar, nie bei freundlicher Bande', () => {
  const fresh = createDefaultGangSave();
  const claimed = claimTerritoryInSave(fresh, 'lindenpark', 500);
  const terr = claimed.territories.lindenpark;
  assert.equal(retaliationDue(terr, 500 + RETALIATION_DELAY_SEC - 1, 'neutral', true), false);
  assert.equal(retaliationDue(terr, 500 + RETALIATION_DELAY_SEC, 'neutral', true), true);
  assert.equal(retaliationDue(terr, 500 + RETALIATION_DELAY_SEC, 'hostile', true), true);
  // Freundliche Bande = Waffenstillstand → keine Rückeroberung.
  assert.equal(retaliationDue(terr, 500 + RETALIATION_DELAY_SEC, 'friendly', true), false);
  // Einstellung aus → keine Rückeroberung.
  assert.equal(retaliationDue(terr, 500 + RETALIATION_DELAY_SEC, 'neutral', false), false);
  // Fremdes Revier → nie.
  assert.equal(retaliationDue(fresh.territories.kronenmarkt, 999_999, 'hostile', true), false);
});

test('Rückeroberung-Ergebnis: verteidigt verlängert Frist, verloren fällt an die Bande zurück', () => {
  const claimed = claimTerritoryInSave(createDefaultGangSave(), 'neonstrip', 1000);
  const beforeRespect = claimed.respect.neon;
  const defended = applyRetaliationResult(claimed, 'neonstrip', 'defended', 1400);
  assert.equal(defended.territories.neonstrip.owner, 'player');
  assert.equal(defended.territories.neonstrip.retakeAt, 1400 + RETALIATION_DELAY_SEC);
  assert.equal(defended.defenseWins, 1);
  assert.ok(defended.respect.neon < beforeRespect, 'Respekt sinkt bei Verteidigung');
  const lost = applyRetaliationResult(claimed, 'neonstrip', 'lost', 1400);
  assert.equal(lost.territories.neonstrip.owner, 'gang');
  assert.equal(lost.territories.neonstrip.capturedAt, 0);
  assert.equal(lost.territories.neonstrip.retakeAt, 0);
  assert.equal(lost.defenseWins, 0);
});

/* ------------------------------------------------------------------ Aufträge */

test('Banden-Aufträge: 3 verschiedene Arten mit Lohn, Zeitlimit, Zielen und Respektfolgen', () => {
  assert.equal(OFFERS.length, 3);
  const kinds = new Set(OFFERS.map((o) => o.kind));
  assert.deepEqual([...kinds].sort(), ['collect', 'delivery', 'race']);
  const gangs = new Set(OFFERS.map((o) => o.gangId));
  assert.equal(gangs.size, 3);
  for (const gangId of GANG_IDS) {
    const offer = contractOfferForGang(gangId);
    assert.equal(offer.gangId, gangId);
    assert.equal(contractOfferById(offer.id)?.id, offer.id);
    assert.ok(offer.reward >= 250 && offer.reward <= 600, offer.id);
    assert.ok(offer.timeLimitSec >= 90 && offer.timeLimitSec <= 180, offer.id);
    assert.ok(offer.tagline.length > 10);
    assert.ok(contractTarget(offer, 0) !== null);
  }
  assert.equal(contractOfferById('gibt-es-nicht'), null);

  const delivery = OFFERS.find((o) => o.kind === 'delivery')!;
  assert.equal(contractNeedsVehicle(delivery, 0), false);
  assert.equal(contractNeedsVehicle(delivery, 1), true);
  const pickup = contractTarget(delivery, 0)!;
  const dropoff = contractTarget(delivery, 1)!;
  assert.deepEqual({ x: pickup.x, z: pickup.z }, delivery.start);
  assert.equal(dropoff.x, delivery.dropoff!.x);
  assert.notDeepEqual({ x: pickup.x, z: pickup.z }, { x: dropoff.x, z: dropoff.z });

  const race = OFFERS.find((o) => o.kind === 'race')!;
  assert.equal(contractNeedsVehicle(race, 0), true);
  assert.equal(race.checkpoints?.length, 4);
  assert.equal(contractTarget(race, 2)!.x, race.checkpoints![2]!.x);
  assert.equal(contractTarget(race, 99)!.label, race.checkpoints![3]!.label);

  const collect = OFFERS.find((o) => o.kind === 'collect')!;
  assert.equal(CONTRACT_COLLECT_TARGETS, 2);
  assert.ok(collect.rivalGangId && collect.rivalGangId !== collect.gangId, 'Rivale ist eine andere Bande');
  assert.equal(contractNeedsVehicle(collect, 0), false);
  assert.equal(contractTarget(collect, 0)!.x, collect.collectPoint!.x);
  const deltas = contractRespectDelta(collect);
  assert.ok(deltas.some((d) => d.gangId === collect.gangId && d.delta > 0));
  assert.ok(deltas.some((d) => d.gangId === collect.rivalGangId && d.delta < 0));
});

/* ------------------------------------------------------------------ Save-Migration */

test('Save: gangs additiv, alte Spielstände ohne gangs laden weiter (Standardwerte)', () => {
  const fresh = createDefaultGangSave();
  assert.deepEqual(fresh.respect, { kronen: 0, neon: 0, linden: 0 });
  assert.equal(fresh.captures, 0);
  assert.equal(fresh.incomeTotal, 0);
  assert.equal(countOwnedTerritories(fresh.territories), 0);

  // Altes Save ohne gangs-Feld → Standardwerte, nichts bricht.
  const legacy = sanitizeSave({ version: 2, player: { cash: 1234 } });
  assert.deepEqual(legacy.gangs, fresh);
  assert.equal(legacy.settings.gangRetaliation, true);

  // Neues Save: Werte bleiben erhalten.
  const saved = sanitizeSave({
    version: 2,
    gangs: {
      respect: { kronen: -45, neon: 55, linden: 250 },
      territories: {
        kronenmarkt: { owner: 'player', capturedAt: 300, lastIncomeAt: 480, retakeAt: 600 },
        neonstrip: { owner: 'gang', capturedAt: 123, lastIncomeAt: 99, retakeAt: 50 },
      },
      lastIncomeAt: 480,
      incomeTotal: 270,
      captures: 1,
      contractsDone: 2,
      contractsFailed: 1,
      defenseWins: 3,
    },
    settings: { gangRetaliation: false },
  });
  assert.equal(saved.gangs.respect.kronen, -45);
  assert.equal(saved.gangs.respect.neon, 55);
  assert.equal(saved.gangs.respect.linden, 100, 'Respekt wird auf 100 begrenzt');
  assert.equal(saved.gangs.territories.kronenmarkt.owner, 'player');
  assert.equal(saved.gangs.territories.kronenmarkt.retakeAt, 600);
  assert.equal(saved.gangs.territories.neonstrip.owner, 'gang');
  assert.equal(saved.gangs.territories.neonstrip.capturedAt, 0);
  assert.equal(saved.gangs.incomeTotal, 270);
  assert.equal(saved.gangs.contractsDone, 2);
  assert.equal(saved.gangs.defenseWins, 3);
  assert.equal(saved.settings.gangRetaliation, false);
});

test('SaveManager: Standard-Save enthält gangs, updateGangs und Einstellung werden gespeichert', () => {
  const def = createDefaultSave(1000);
  assert.deepEqual(def.gangs, createDefaultGangSave());
  assert.equal(def.settings.gangRetaliation, true);
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateGangs({ respect: { kronen: 12, neon: 0, linden: 0 }, contractsDone: 1 });
  manager.updateSettings({ gangRetaliation: false });
  manager.save('manual');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}');
  assert.equal(raw.gangs.respect.kronen, 12);
  assert.equal(raw.gangs.contractsDone, 1);
  assert.equal(raw.settings.gangRetaliation, false);
  // Neu laden → Werte bleiben.
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.gangs.respect.kronen, 12);
  assert.equal(reloaded.state.settings.gangRetaliation, false);
});

test('sanitizeGangSave: kaputte Werte werden sicher begrenzt', () => {
  const cleaned = sanitizeGangSave({
    respect: { kronen: 'viel', neon: -999, linden: 42.7 },
    territories: { kronenmarkt: { owner: 'player', capturedAt: -5, lastIncomeAt: -9, retakeAt: 1e12 } },
    incomeTotal: -50,
    captures: 2.9,
    contractsDone: 'x',
  });
  assert.equal(cleaned.respect.kronen, 0);
  assert.equal(cleaned.respect.neon, RESPECT_MIN);
  assert.equal(cleaned.respect.linden, 43);
  assert.equal(cleaned.territories.kronenmarkt.owner, 'player');
  assert.equal(cleaned.territories.kronenmarkt.capturedAt, 0);
  assert.equal(cleaned.incomeTotal, 0);
  assert.equal(cleaned.captures, 3);
  assert.equal(cleaned.contractsDone, 0);
  assert.equal(cleaned.territories.neonstrip.owner, 'gang');
  assert.deepEqual(sanitizeGangSave(null), createDefaultGangSave());
});
