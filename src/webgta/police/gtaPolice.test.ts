import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SEARCH_ESCALATE_SECONDS,
  SEARCH_ESCALATION_CAP,
  SEARCH_ESCALATION_MAX_CAP,
  UNIT_ESCALATE_SECONDS,
  createSearchEscalationState,
  searchRadiusForLevel,
  stepSearchEscalation,
} from './gtaSearch.ts';
import { HELI_FROM_LEVEL, planEvade, type EvadeInput } from './evade.ts';
import { shouldDeployOfficer, shouldOfficerShootTires } from './onFoot.ts';
import { WantedSystem } from './wanted.ts';
import {
  FLAT_TIRE_REPAIR_PRICE,
  SPARE_TIRE_PRICE,
  evaluateWorkshopAction,
  getWorkshopActions,
  type WorkshopContext,
} from '../gameplay/workshopData.ts';
import { defaultTuning } from '../vehicle/tuning.ts';
import { TIRE_BIT, flatTireCount } from '../vehicle/tires.ts';
import { VehiclePhysics } from '../vehicle/VehiclePhysics.ts';
import { getVehicleSpec } from '../vehicle/vehicleData.ts';

test('Fahndungsradius wächst mit den Sternen', () => {
  assert.equal(searchRadiusForLevel(0), 0);
  const radii = [1, 2, 3, 4, 5].map((level) => searchRadiusForLevel(level));
  for (let i = 1; i < radii.length; i += 1) {
    assert.ok(radii[i]! > radii[i - 1]!, `Stufe ${i + 1} größer als ${i}`);
  }
  assert.equal(searchRadiusForLevel(99), searchRadiusForLevel(5));
  assert.equal(searchRadiusForLevel(-5), 0);
});

test('Suche: länger suchen hebt die Fahndung bis 3 Sterne', () => {
  let state = createSearchEscalationState();
  const base = {
    level: 1,
    units: 0,
    inSight: false,
    heliHolds: false,
    fastEscape: false,
    outOfSearchRadius: false,
    dt: 0.2,
  };
  let escalated = 0;
  for (let i = 0; i < Math.ceil(SEARCH_ESCALATE_SECONDS / 0.2) + 2; i += 1) {
    const step = stepSearchEscalation(state, base);
    state = step.state;
    if (step.escalate) {
      escalated += 1;
      assert.equal(step.reason, 'search');
    }
  }
  assert.equal(escalated, 1, 'genau eine Stufe nach der Suchzeit');
  assert.equal(state.searchTimer < SEARCH_ESCALATE_SECONDS, true);

  // Ab der Such-Obergrenze (3 Sterne) steigt nichts mehr.
  const capStep = stepSearchEscalation(createSearchEscalationState(), {
    ...base,
    level: SEARCH_ESCALATION_CAP,
    units: 9,
    dt: 60,
  });
  assert.equal(capStep.escalate, false);
  assert.equal(capStep.state.searchTimer, 0);
});

test('Suche: mit Sichtkontakt steigt die Fahndung über 3 Sterne bis 5 Sterne (v10.4)', () => {
  let state = createSearchEscalationState();
  const seen = {
    level: SEARCH_ESCALATION_CAP,
    units: 1,
    inSight: true,
    heliHolds: false,
    fastEscape: false,
    outOfSearchRadius: false,
    dt: 0.2,
  };
  let result = stepSearchEscalation(state, seen);
  for (let i = 0; i < Math.ceil(SEARCH_ESCALATE_SECONDS / 0.2) + 2 && !result.escalate; i += 1) {
    state = result.state;
    result = stepSearchEscalation(state, seen);
  }
  assert.equal(result.escalate, true, 'bei Sicht steigt die Suche über 3 Sterne');
  // Ab 5 Sternen ist Schluss.
  const maxStep = stepSearchEscalation(createSearchEscalationState(), {
    ...seen,
    level: SEARCH_ESCALATION_MAX_CAP,
    units: 9,
    dt: 60,
  });
  assert.equal(maxStep.escalate, false);
});

test('Suche: mehr Einheiten heben die Fahndung schneller', () => {
  let state = createSearchEscalationState();
  const input = {
    level: 1,
    units: 3,
    inSight: true,
    heliHolds: false,
    fastEscape: false,
    outOfSearchRadius: false,
    dt: 0.2,
  };
  let result = stepSearchEscalation(state, input);
  for (let i = 0; i < Math.ceil(UNIT_ESCALATE_SECONDS / 0.2) + 2 && !result.escalate; i += 1) {
    state = result.state;
    result = stepSearchEscalation(state, input);
  }
  assert.equal(result.escalate, true);
  assert.equal(result.reason, 'units');

  // Zu wenige Einheiten: kein Einheiten-Trigger, Timer bleibt leer.
  const few = stepSearchEscalation(createSearchEscalationState(), { ...input, units: 1, dt: 1 });
  assert.equal(few.escalate, false);
  assert.equal(few.state.unitTimer, 0);
});

test('Suche: auf der Flucht pausiert die Eskalation', () => {
  const running = { level: 1, units: 5, inSight: false, heliHolds: false, fastEscape: true, outOfSearchRadius: true, dt: 0.2 };
  let state = createSearchEscalationState();
  for (let i = 0; i < 150; i += 1) {
    const step = stepSearchEscalation(state, running);
    state = step.state;
    assert.equal(step.escalate, false);
  }
  assert.equal(state.searchTimer, 0);
  const hidden = stepSearchEscalation(state, { ...running, fastEscape: false });
  assert.equal(hidden.escalate, false);
  assert.equal(hidden.state.searchTimer, 0);
});

const evadeBase: EvadeInput = {
  level: 3,
  inSight: false,
  heliActive: false,
  heliSeesPlayer: false,
  playerOnFoot: false,
  playerSpeed: 28,
  nearestPursuerDist: 120,
  hidden: false,
};

test('Flucht: erst außerhalb des Fahndungsradius gilt schnelle Flucht', () => {
  const radius = searchRadiusForLevel(3);
  assert.equal(planEvade({ ...evadeBase, nearestPursuerDist: radius - 10 }).fastEscape, false);
  const outside = planEvade({ ...evadeBase, nearestPursuerDist: radius + 5 });
  assert.equal(outside.fastEscape, true);
  assert.equal(outside.outOfSearchRadius, true);
  assert.ok(outside.coolRateMul > 1);
  // Mit Heli bringt schnelles Wegfahren nichts.
  const heli = planEvade({
    ...evadeBase,
    level: HELI_FROM_LEVEL,
    nearestPursuerDist: 300,
    heliActive: true,
    heliSeesPlayer: true,
  });
  assert.equal(heli.fastEscape, false);
  assert.equal(heli.heliHolds, true);
  assert.equal(heli.holdCooldown, true);
  // v10.4: Auch wenn der Heli kurz nicht sieht, bleibt die Fahndung, solange er in der Luft ist.
  const searching = planEvade({
    ...evadeBase,
    level: HELI_FROM_LEVEL,
    nearestPursuerDist: 300,
    heliActive: true,
    heliSeesPlayer: false,
  });
  assert.equal(searching.fastEscape, false);
  assert.equal(searching.heliHolds, true);
  assert.equal(searching.holdCooldown, true);
});

test('Flucht: Sterne bauen sich ohne Heli ab, mit Heli nicht', () => {
  const free = new WantedSystem();
  free.addHeat(80, 'Jagd');
  for (let i = 0; i < 180; i += 1) free.update(0.1, false, 'Flucht', { coolRateMul: 2.2 });
  assert.ok(free.heat < 30, 'Flucht baut Sterne ab');

  const heli = new WantedSystem();
  heli.addHeat(80, 'Jagd');
  for (let i = 0; i < 180; i += 1) heli.update(0.1, false, 'Heli', { holdCooldown: true });
  assert.equal(heli.heat, 80, 'Heli hält die Fahndung oben');
});

test('Aussteigen: auch bei blockiertem Auto, Sackgasse oder Gebäude', () => {
  const base = { crew: 2, carSpeed: 0, dist: 40, playerOnFoot: false, playerFleeing: false };
  assert.equal(shouldDeployOfficer(base), false);
  assert.equal(shouldDeployOfficer({ ...base, carStuck: true }), true, 'Polizeiauto kommt nicht durch');
  assert.equal(shouldDeployOfficer({ ...base, dist: 26, playerVehicleDisabled: true }), true, 'Spielerauto kaputt');
  assert.equal(shouldDeployOfficer({ ...base, dist: 30, playerInBuilding: true }), true, 'Spieler im Gebäude');
  // Zu weit bleibt zu weit.
  assert.equal(shouldDeployOfficer({ ...base, dist: 60, carStuck: true }), false);
});

test('Polizisten zielen im Auto auf die Reifen', () => {
  assert.equal(shouldOfficerShootTires(2, 10, true, () => 0.1), true);
  assert.equal(shouldOfficerShootTires(2, 10, true, () => 0.95), false, 'nicht jeder Schuss');
  assert.equal(shouldOfficerShootTires(2, 10, false, () => 0.1), false, 'zu Fuß nicht');
  assert.equal(shouldOfficerShootTires(1, 10, true, () => 0.1), false, 'erst ab 2 Sternen');
  assert.equal(shouldOfficerShootTires(3, 30, true, () => 0.1), false, 'außer Reichweite');
});

function tireContext(flatTireMask: number, health = 1000, maxHealth = 1000, cash = 500): WorkshopContext {
  return {
    cash,
    vehicle: {
      specId: 'viperaRS',
      name: 'Vipera RS',
      health,
      maxHealth,
      color: 0xffffff,
      tuning: defaultTuning(),
      flatTireMask,
    },
    ownedVehicles: ['viperaRS'],
    currentSpecId: 'viperaRS',
    wantedHeat: 0,
  };
}

test('Werkstatt: Reparatur und Ersatzreifen machen platte Reifen heil', () => {
  const mask = TIRE_BIT.fl | TIRE_BIT.rr;
  assert.equal(flatTireCount(mask), 2);

  const repairActions = getWorkshopActions('repair', tireContext(mask));
  const repair = repairActions.find((action) => action.id === 'repair');
  assert.ok(repair?.enabled, 'Reifenreparatur geht auch bei vollem Auto');
  assert.equal(repair?.price, 2 * FLAT_TIRE_REPAIR_PRICE);
  const repairResult = evaluateWorkshopAction('repair', 'repair', tireContext(mask));
  assert.equal(repairResult.ok, true);
  assert.equal(repairResult.ok && repairResult.effect.repairTires, true);

  const tireActions = getWorkshopActions('tires', tireContext(mask));
  const spare = tireActions.find((action) => action.id === 'spare:tires');
  assert.ok(spare?.enabled, 'Ersatzreifen verfügbar');
  assert.equal(spare?.price, SPARE_TIRE_PRICE);
  const spareResult = evaluateWorkshopAction('tires', 'spare:tires', tireContext(mask));
  assert.equal(spareResult.ok, true);
  assert.equal(spareResult.ok && spareResult.effect.repairTires, true);
  assert.equal(spareResult.ok && spareResult.effect.cashDelta, -SPARE_TIRE_PRICE);

  // Ohne platte Reifen: Ersatzreifen deaktiviert, Reparatur wie neu.
  const cleanActions = getWorkshopActions('repair', tireContext(0));
  assert.equal(cleanActions.find((action) => action.id === 'repair')?.enabled, false);
  assert.equal(getWorkshopActions('tires', tireContext(0)).find((action) => action.id === 'spare:tires')?.enabled, false);
  assert.equal(evaluateWorkshopAction('tires', 'spare:tires', tireContext(0)).ok, false);
});

test('Fahrphysik: repairTires setzt alle Reifen zurück', () => {
  const physics = new VehiclePhysics(getVehicleSpec('viperaRS'));
  physics.reset(0, 0, 0);
  assert.equal(physics.punctureTire('fl'), true);
  physics.punctureTire('fr');
  assert.equal(physics.flatTireCount, 2);
  physics.repairTires();
  assert.equal(physics.tireMask, 0);
  assert.equal(physics.flatTireCount, 0);
});
