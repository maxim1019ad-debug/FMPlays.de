import test from 'node:test';
import assert from 'node:assert/strict';
import { WATER_LEVEL, getGroundHeight } from '../world/cityPlan.ts';
import {
  BOAT_SPECS,
  DOCKS,
  airwaterGroundHeight,
  boatWaterLevelAt,
  isBoatWater,
  isLakeBoatWater,
} from './airwaterData.ts';
import { BoatPhysics, IDLE_BOAT_INPUT, waterSurfaceAt } from './boatPhysics.ts';
import { FISH_SPECIES_ORDER } from '../leisure/leisureData.ts';
import { SaveManager, createDefaultSave, createDefaultWaterSportSave, sanitizeSave, sanitizeWaterSportSave } from '../save/SaveManager.ts';
import {
  BOAT_FISH_ORDER,
  BOAT_FISH_SPECIES,
  BOAT_FISHING_MAX_SPEED,
  BOAT_RENTAL_PRICES,
  DIVE_SITE,
  RENTAL_BOAT_IDS,
  RENTAL_STATIONS,
  SMUGGLE,
  SPEEDBOAT_RACE,
  WATERPLAY_MAP_MARKERS,
  rentalStationById,
} from './waterSportData.ts';
import {
  BoatFishingRound,
  DiveSession,
  SmugglingRun,
  SpeedboatRace,
  boatUsable,
  buyBoat,
  dockingAt,
  pickBoatFish,
  recordBoatCatch,
  recordDiveItems,
  recordSmuggle,
  recordSpeedboatRace,
  rentBoat,
  shouldWaterPoliceChase,
  stepWaterPoliceBoat,
} from './waterSportLogic.ts';

const WORLD_GROUND = (x: number, z: number): number => getGroundHeight(x, z);
const BOAT_ENV = {
  waterAt: isBoatWater,
  groundAt: (x: number, z: number) => airwaterGroundHeight(x, z, WORLD_GROUND),
  waterLevelAt: boatWaterLevelAt,
  timeSec: 0,
};

function stepBoat(boat: BoatPhysics, seconds: number, input = IDLE_BOAT_INPUT, dt = 1 / 60): number {
  let t = 0;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    t += dt;
    boat.step(dt, input, { ...BOAT_ENV, timeSec: t });
  }
  return t;
}

/* ------------------------------------------------------------------ 1. Bootsdaten & Miete */

test('Bootsdaten: Ruderboot, Motorboot, kleines Schnellboot und Jetski mit Balancing-Preisen', () => {
  for (const id of RENTAL_BOAT_IDS) {
    const spec = BOAT_SPECS[id];
    assert.ok(spec, `Boot ${id} fehlt`);
    const price = BOAT_RENTAL_PRICES[id];
    assert.ok(price.rent > 0 && price.buy > price.rent, `${id}: Miete kleiner als Kauf`);
    assert.ok(price.rent <= 250 && price.buy <= 9000, `${id}: Preis im Balancing-Rahmen`);
  }
  assert.equal(BOAT_SPECS.rowboat.classLabel, 'Ruderboot');
  assert.equal(BOAT_SPECS.speedboat.classLabel, 'Motorboot');
  assert.equal(BOAT_SPECS.sportboat.classLabel, 'Schnellboot');
  assert.equal(BOAT_SPECS.jetski.classLabel, 'Jetski');
  assert.equal(BOAT_SPECS.rowboat.paddle, true);
  assert.ok(BOAT_SPECS.sportboat.maxSpeed > BOAT_SPECS.speedboat.maxSpeed, 'Schnellboot ist schneller als das Motorboot');

  assert.equal(RENTAL_STATIONS.length, 2);
  assert.ok(rentalStationById('lake') && rentalStationById('harbor'));
  for (const station of RENTAL_STATIONS) {
    // Verleih steht an Land/Steg, nicht mitten im Wasser.
    if (station.id === 'lake') assert.ok(Math.abs(station.x - -1250) < 2 && Math.abs(station.z - -336) < 2);
    if (station.id === 'harbor') assert.ok(Math.abs(station.x - -240) < 2 && station.z > 720);
  }
});

test('Bootsverleih: Miete für einen Tag, Kauf dauerhaft, zu wenig Geld und alte Spielstände', () => {
  const day = 5;
  const base = createDefaultWaterSportSave();
  assert.equal(boatUsable(base, 'rowboat', day), false, 'Mietboot anfangs gesperrt');
  assert.equal(boatUsable(base, 'sailboat', day), true, 'Segelboot ist kein Mietboot');
  assert.equal(boatUsable(base, 'speedboat', day), false);

  const tooPoor = rentBoat(base, 'rowboat', day, 10);
  assert.equal(tooPoor.ok, false);
  assert.equal(tooPoor.cost, 0);

  const rented = rentBoat(base, 'rowboat', day, 300);
  assert.equal(rented.ok, true);
  assert.equal(rented.cost, BOAT_RENTAL_PRICES.rowboat.rent);
  assert.equal(boatUsable(rented.save, 'rowboat', day), true, 'am Miettag nutzbar');
  assert.equal(boatUsable(rented.save, 'rowboat', day + 1), true, 'einen Spieltag gültig');
  assert.equal(boatUsable(rented.save, 'rowboat', day + 2), false, 'danach abgelaufen');
  assert.equal(boatUsable(rented.save, 'jetksi' as never, day), true, 'unbekannte IDs gelten als frei');
  assert.equal(rentBoat(rented.save, 'rowboat', day, 500).ok, false, 'nicht doppelt mieten');

  const bought = buyBoat(base, 'sportboat', 9000);
  assert.equal(bought.ok, true);
  assert.equal(bought.cost, BOAT_RENTAL_PRICES.sportboat.buy);
  assert.equal(boatUsable(bought.save, 'sportboat', day + 999), true, 'Kauf gilt dauerhaft');
  assert.equal(buyBoat(bought.save, 'sportboat', 9000).ok, false, 'nicht doppelt kaufen');
  assert.equal(buyBoat(base, 'speedboat', 100).ok, false, 'zu wenig Geld');
});

/* ------------------------------------------------------------------ 2. Fahren & Kentern */

test('Fahren: Ruderboot und Schnellboot fahren, Wellensprung und Kentern in zu schneller Kurve', () => {
  // Kiefernsee ist schiffbar, Wasserstand höher als das Meer, Steg bleibt Hindernis.
  assert.equal(isLakeBoatWater(-1250, -250), true);
  assert.equal(isBoatWater(-1250, -250), true);
  assert.equal(isBoatWater(-1250, -300), false, 'Steg im See ist kein Wasser');
  assert.ok(boatWaterLevelAt(-1250, -250) > WATER_LEVEL + 0.1);
  const lakeBoat = new BoatPhysics(BOAT_SPECS.speedboat);
  lakeBoat.reset(-1242, -282, 0);
  stepBoat(lakeBoat, 2);
  const lakeSurface = waterSurfaceAt(lakeBoat.x, lakeBoat.z, 2, 1, boatWaterLevelAt(lakeBoat.x, lakeBoat.z));
  assert.ok(Math.abs(lakeBoat.y - lakeSurface) < 0.5, 'Boot schwimmt auf dem See');

  const rowboat = new BoatPhysics(BOAT_SPECS.rowboat);
  rowboat.reset(-1250, -250, 0);
  stepBoat(rowboat, 4, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  assert.ok(rowboat.speed > 3, `Ruderboot fährt (${rowboat.speed} m/s)`);

  // Wellensprung: bei zügiger Fahrt springt das Boot über Wellenkämme.
  const jumper = new BoatPhysics(BOAT_SPECS.sportboat);
  jumper.reset(300, 760, 0);
  let maxAir = 0;
  let airborneSeen = false;
  let t = 0;
  for (let i = 0; i < 600; i += 1) {
    t += 1 / 60;
    jumper.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false }, { ...BOAT_ENV, timeSec: t });
    if (jumper.airborne) {
      airborneSeen = true;
      const surface = waterSurfaceAt(jumper.x, jumper.z, t, 1, boatWaterLevelAt(jumper.x, jumper.z)) - jumper.spec.draft * 0.18;
      maxAir = Math.max(maxAir, jumper.y - surface);
    }
    if (jumper.z > 800) jumper.reset(300, 760, 0);
  }
  assert.equal(airborneSeen, true, 'Boot springt bei schneller Fahrt über Wellen');
  assert.ok(maxAir > 0.05, `Boot hebt leicht ab (${maxAir} m)`);

  // Kentern bei zu schneller Kurve: nicht zerstört, nur gekippt.
  const boat = new BoatPhysics(BOAT_SPECS.speedboat);
  boat.reset(250, 750, Math.PI / 2);
  stepBoat(boat, 4, { throttle: 1, brake: 0, steer: 0, handbrake: false });
  assert.ok(boat.speedFrac > 0.45, `zügige Fahrt (${boat.speedFrac})`);
  stepBoat(boat, 2.6, { throttle: 1, brake: 0, steer: 1, handbrake: false });
  assert.equal(boat.capsized, true, 'zu schnelle Kurve kentert das Boot');
  assert.equal(boat.destroyed, false, 'Kentern ist nicht tödlich');
  assert.ok(boat.roll > 0.8, 'gekentertes Boot liegt schief');
  assert.ok(boat.health > 0, 'Kentern zerstört das Boot nicht');

  // Sanfte Kurve bei mittlerem Tempo kentert nicht.
  const gentle = new BoatPhysics(BOAT_SPECS.jetski);
  gentle.reset(250, 750, Math.PI / 2);
  stepBoat(gentle, 1.4, { throttle: 0.5, brake: 0, steer: 0, handbrake: false });
  stepBoat(gentle, 1.0, { throttle: 0.5, brake: 0, steer: 0.5, handbrake: false });
  assert.equal(gentle.capsized, false);
});

/* ------------------------------------------------------------------ 3. Angeln vom Boot */

test('Angeln vom Boot: eigene Fischarten, Auswerfen/Warten/Biss/Ziehen und Spielstand', () => {
  const pierIds = new Set<string>(FISH_SPECIES_ORDER as readonly string[]);
  for (const id of BOAT_FISH_ORDER) {
    const def = BOAT_FISH_SPECIES[id];
    assert.ok(def, `Boot-Fisch ${id} fehlt`);
    assert.equal(pierIds.has(id), false, `${id} ist kein Steg-Fisch`);
    assert.ok(def.pricePerKg > 0 && def.maxKg > def.minKg);
  }
  assert.equal(BOAT_FISH_ORDER.length, 7);

  let seed = 1;
  const rng = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const picked = pickBoatFish(12, 'clear', rng);
  assert.ok(BOAT_FISH_ORDER.includes(picked.id));
  assert.equal(BOAT_FISHING_MAX_SPEED > 0, true);

  const round = new BoatFishingRound();
  assert.equal(round.cast(12, 'clear', rng), true);
  assert.equal(round.phase, 'waiting');
  assert.equal(round.cast(12, 'clear', rng), false, 'nicht doppelt auswerfen');
  assert.equal(round.reel(rng).result, 'tooEarly');
  assert.equal(round.cast(12, 'clear', rng), true);
  let phases: string[] = [];
  for (let i = 0; i < 200 && round.phase === 'waiting'; i += 1) {
    phases.push(round.tick(0.05));
  }
  assert.equal(round.phase, 'bite', 'nach der Wartezeit beißt ein Fisch');
  const res = round.reel(rng);
  assert.equal(res.result, 'caught');
  assert.ok(res.fish && res.fish.price > 0 && res.fish.kg > 0);
  assert.ok(BOAT_FISH_ORDER.includes(res.fish!.species));
  void phases;

  const save = createDefaultWaterSportSave();
  const after = recordBoatCatch(save, res.fish!);
  assert.equal(after.boatFishCaught, 1);
  assert.equal(after.boatFishEarned, res.fish!.price);
  assert.equal(after.boatFishBestKg, res.fish!.kg);

  // Biss verpasst: Fenster läuft ab.
  const miss = new BoatFishingRound();
  miss.cast(12, 'clear', () => 0.5);
  while (miss.phase === 'waiting') miss.tick(0.25);
  let escaped = false;
  for (let i = 0; i < 40 && miss.phase === 'bite'; i += 1) {
    if (miss.tick(0.1) === 'escaped') escaped = true;
  }
  assert.equal(escaped, true);
  assert.equal(miss.reel(rng).result, 'missed');
});

/* ------------------------------------------------------------------ 4. Schmuggel-Auftrag */

test('Schmuggel-Auftrag: Container aufnehmen, rechtzeitig abliefern oder Zeit läuft ab', () => {
  assert.ok(Math.hypot(SMUGGLE.pickup.x - SMUGGLE.drop.x, SMUGGLE.pickup.z - SMUGGLE.drop.z) > 200, 'weite Fahrt zur Übergabe');
  assert.ok(isBoatWater(SMUGGLE.pickup.x, SMUGGLE.pickup.z), 'Aufnahme im Hafenwasser');
  assert.ok(isBoatWater(SMUGGLE.drop.x, SMUGGLE.drop.z), 'Übergabe im Wasser');

  const run = new SmugglingRun();
  assert.equal(run.start(), true);
  assert.equal(run.status, 'carrying');
  assert.equal(run.start(), false, 'nicht doppelt starten');
  assert.equal(run.tick(10), null);
  assert.ok(run.timeLeft < SMUGGLE.timeLimitSec);
  const reward = run.deliver();
  assert.equal(reward, SMUGGLE.reward);
  assert.equal(run.status, 'done');
  assert.equal(run.deliver(), 0, 'nur einmal abliefern');

  const save = recordSmuggle(createDefaultWaterSportSave());
  assert.equal(save.smuggled, 1);
  assert.equal(save.smugglingEarned, SMUGGLE.reward);

  const slow = new SmugglingRun();
  slow.start();
  assert.equal(slow.tick(SMUGGLE.timeLimitSec + 1), 'expired');
  assert.equal(slow.status, 'failed');
  assert.equal(slow.deliver(), 0);
});

/* ------------------------------------------------------------------ 5. Schnellboot-Rennen */

test('Bootsrennen: drei Gegner, Checkpoints im Wasser, Sieg mit Bestzeit und Niederlage', () => {
  assert.equal(SPEEDBOAT_RACE.requiredBoat, 'sportboat');
  assert.equal(SPEEDBOAT_RACE.opponents.length, 3, 'drei Gegner');
  for (const cp of SPEEDBOAT_RACE.checkpoints) {
    assert.ok(isBoatWater(cp.x, cp.z), `Renn-Ring ${cp.x},${cp.z} liegt im Wasser`);
  }

  // Schneller Spieler: alle Ringe zügig abfahren → Platz 1, Belohnung, Save.
  const race = new SpeedboatRace();
  assert.equal(race.start(), true);
  const cp0 = SPEEDBOAT_RACE.checkpoints[0]!;
  for (let i = 0; i < 40; i += 1) race.step(0.1, cp0.x, cp0.z);
  assert.equal(race.status, 'running');
  let finished = false;
  let rank = 0;
  let reward = 0;
  for (let i = 1; i < SPEEDBOAT_RACE.checkpoints.length; i += 1) {
    const cp = SPEEDBOAT_RACE.checkpoints[i]!;
    // 2 s Fahrt je Abschnitt
    for (let s = 0; s < 20 && !finished; s += 1) {
      const res = race.step(0.1, cp.x, cp.z);
      if (res.finished) {
        finished = true;
        rank = res.rank;
        reward = res.reward;
      }
    }
  }
  assert.equal(finished, true, 'Rennen endet nach dem letzten Ring');
  assert.equal(race.status, 'finished');
  assert.equal(rank, 1, 'schneller Spieler gewinnt');
  assert.equal(reward, SPEEDBOAT_RACE.reward);
  assert.ok(race.finishTime !== null && race.finishTime > 0);
  const save = recordSpeedboatRace(createDefaultWaterSportSave(), rank === 1, race.finishTime);
  assert.equal(save.boatRaceWins, 1);
  assert.equal(save.boatRaceBestSec, race.finishTime);

  // Langsamer Spieler: Gegner sind längst im Ziel → nur Platz 4, keine Siegprämie.
  const slow = new SpeedboatRace();
  slow.start();
  for (let i = 0; i < 1200; i += 1) slow.step(0.1, cp0.x - 40, cp0.z);
  assert.equal(slow.status, 'running', 'Zeitlimit läuft noch nicht ab');
  assert.ok(slow.opponents.every((o) => o.finishedAt !== null), 'alle drei Gegner sind im Ziel');
  let slowRank = 0;
  let slowReward = -1;
  let done = false;
  for (let i = 0; i < SPEEDBOAT_RACE.checkpoints.length && !done; i += 1) {
    const cp = SPEEDBOAT_RACE.checkpoints[i]!;
    const res = slow.step(0.1, cp.x, cp.z);
    if (res.finished) {
      slowRank = res.rank;
      slowReward = res.reward;
      done = true;
    }
  }
  assert.equal(done, true);
  assert.equal(slowRank, 4);
  assert.equal(slowReward, 0);
  const lost = recordSpeedboatRace(save, false, slow.finishTime);
  assert.equal(lost.boatRaceWins, 1, 'Niederlage zählt keinen Sieg');
  assert.ok(lost.boatRaceBestSec !== null && lost.boatRaceBestSec <= save.boatRaceBestSec!);

  // Gegner-Positionen liegen auf der Strecke.
  const race2 = new SpeedboatRace();
  race2.start();
  for (let i = 0; i < 800; i += 1) race2.step(0.1, cp0.x, cp0.z);
  const pose = race2.opponentPose(0);
  assert.ok(pose && isBoatWater(pose.x, pose.z));
});

/* ------------------------------------------------------------------ 6. Tauchen */

test('Tauchen: Sauerstoff, Wrackteile und Kiste bergen, Belohnung einmalig', () => {
  assert.ok(isLakeBoatWater(DIVE_SITE.x, DIVE_SITE.z), 'Tauchstelle liegt im See');
  assert.equal(DIVE_SITE.items.length, 4);
  assert.ok(DIVE_SITE.items.some((item) => item.id === 'kiste'));

  const dive = new DiveSession([]);
  assert.equal(dive.start(), true);
  assert.equal(dive.remainingItems().length, 4);
  for (const item of DIVE_SITE.items) {
    assert.equal(dive.collect(item.id), true, `${item.id} bergbar`);
  }
  assert.equal(dive.collect('wrack-1'), false, 'nicht doppelt bergen');
  assert.equal(dive.remainingItems().length, 0);

  const first = recordDiveItems(createDefaultWaterSportSave(), dive.collected);
  assert.equal(first.allFound, true);
  assert.equal(first.reward, DIVE_SITE.reward);
  assert.equal(first.save.wreckParts.length, 4);
  assert.equal(first.save.diveRewardClaimed, true);
  const second = recordDiveItems(first.save, dive.collected);
  assert.equal(second.reward, 0, 'Belohnung nur einmal');

  // Sauerstoff läuft ab: automatisch aufgetaucht, nicht tödlich.
  const short = new DiveSession(['wrack-1']);
  short.start();
  assert.equal(short.remainingItems().length, 3);
  let surfaced = false;
  for (let i = 0; i < 400 && !surfaced; i += 1) {
    if (short.step(0.25) === 'oxygen') surfaced = true;
  }
  assert.equal(surfaced, true);
  assert.equal(short.active, false);
  assert.equal(short.surfacedByOxygen, true);
  assert.equal(short.oxygen, 0);

  // Teil bergen verbraucht Sauerstoff.
  const cost = new DiveSession([]);
  cost.start();
  const before = cost.oxygen;
  cost.collect('wrack-1');
  assert.ok(cost.oxygen < before);
  cost.surface();
  assert.equal(cost.active, false);
});

/* ------------------------------------------------------------------ 7. Polizei, Anlegen, Karte */

test('Wasserschutzpolizei nur bei Fahndung im Hafen, Anlegen am Steg, Kartenmarker', () => {
  // Alltag: keine Fahndung → kein Polizeiboot.
  assert.equal(shouldWaterPoliceChase(0, true, -240, 760), false);
  // Fahndung + Boot + Hafenbereich → Verfolgung.
  assert.equal(shouldWaterPoliceChase(1, true, -240, 760), true);
  // Außerhalb des Hafens oder zu Fuß → keine Verfolgung.
  assert.equal(shouldWaterPoliceChase(2, true, 300, 760), false);
  assert.equal(shouldWaterPoliceChase(2, false, -240, 760), false);
  assert.equal(shouldWaterPoliceChase(-1, true, -240, 760), false);

  let pose = { x: -320, z: 790, heading: 0, speed: 0 };
  const startDist = Math.hypot(pose.x - -240, pose.z - 760);
  for (let i = 0; i < 120; i += 1) {
    pose = stepWaterPoliceBoat(pose, -240, 760, 0.1, 19, 1.5);
  }
  const endDist = Math.hypot(pose.x - -240, pose.z - 760);
  assert.ok(endDist < startDist - 5, `Polizeiboot fährt hinterher (${startDist} → ${endDist})`);

  // Anlegen: langsam am Steg.
  const slowDock = dockingAt(-240, 752, 1.2, DOCKS);
  assert.equal(slowDock.docked, true);
  assert.equal(slowDock.dock?.id, 'dock-hafen-mitte');
  assert.equal(dockingAt(-240, 752, 8, DOCKS).docked, false, 'zu schnell zum Anlegen');
  assert.equal(dockingAt(300, 760, 0.5, DOCKS).docked, false, 'weit weg vom Steg');
  assert.equal(dockingAt(-1250, -292, 0.4, DOCKS).docked, true, 'Steg Kiefernsee');

  // Kartenmarker: Freizeit und Umland.
  const cats = new Set(WATERPLAY_MAP_MARKERS.map((m) => m.category));
  assert.deepEqual([...cats].sort(), ['leisure', 'umland']);
  assert.ok(WATERPLAY_MAP_MARKERS.some((m) => m.label === 'Bootsverleih Kiefernsee' && m.category === 'umland'));
  assert.ok(WATERPLAY_MAP_MARKERS.some((m) => m.label === 'Bootsverleih Hafenkai' && m.category === 'leisure'));
  assert.ok(WATERPLAY_MAP_MARKERS.some((m) => /Steg/.test(m.label)));
  assert.ok(WATERPLAY_MAP_MARKERS.some((m) => /Tauchstelle/.test(m.label) && m.category === 'umland'));
});

/* ------------------------------------------------------------------ 8. Save */

class MemoryStorage {
  private map = new Map<string, string>();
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

test('Save: Wasser-Spielteil wird gespeichert, geladen, bereinigt und ist abwärtskompatibel', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.deepEqual(manager.state.waterSport.ownedBoats, []);
  assert.equal(manager.state.waterSport.smuggled, 0);
  assert.equal(manager.state.waterSport.boatRaceBestSec, null);

  manager.updateWaterSport({
    ownedBoats: ['rowboat', 'quatsch'],
    rentedUntil: { jetski: 7, speedboat: 'x' } as unknown as Record<string, number>,
    boatFishCaught: 3,
    boatFishBestKg: 4.25,
    boatFishEarned: 120,
    smuggled: 2,
    smugglingEarned: 960,
    boatRaceWins: 1,
    boatRaceBestSec: 54.3,
    wreckParts: ['wrack-1', 'kiste', 'falsch'],
    diveCount: 2,
    diveRewardClaimed: false,
    policeBoatChases: 1,
  });
  manager.save('waterSport');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.deepEqual(reloaded.state.waterSport.ownedBoats, ['rowboat']);
  assert.equal(reloaded.state.waterSport.rentedUntil.jetski, 7);
  assert.equal(reloaded.state.waterSport.rentedUntil.speedboat, undefined);
  assert.equal(reloaded.state.waterSport.boatFishCaught, 3);
  assert.equal(reloaded.state.waterSport.boatFishBestKg, 4.25);
  assert.equal(reloaded.state.waterSport.smuggled, 2);
  assert.equal(reloaded.state.waterSport.boatRaceBestSec, 54.3);
  assert.deepEqual(reloaded.state.waterSport.wreckParts, ['wrack-1', 'kiste']);
  assert.equal(reloaded.state.waterSport.policeBoatChases, 1);

  // Alter Spielstand ohne waterSport lädt weiter und bekommt Standardwerte.
  const old = sanitizeSave({ version: 2, player: { cash: 1234 } });
  assert.equal(old.player.cash, 1234);
  assert.deepEqual(old.waterSport, createDefaultWaterSportSave());
  assert.ok(createDefaultSave(0).waterSport);

  const broken = sanitizeWaterSportSave({
    ownedBoats: 'rowboat',
    rentedUntil: null,
    boatFishCaught: -5,
    boatRaceBestSec: 'x',
    wreckParts: 5,
    diveRewardClaimed: 'yes',
  });
  assert.deepEqual(broken.ownedBoats, []);
  assert.deepEqual(broken.rentedUntil, {});
  assert.equal(broken.boatFishCaught, 0);
  assert.equal(broken.boatRaceBestSec, null);
  assert.deepEqual(broken.wreckParts, []);
  assert.equal(broken.diveRewardClaimed, false);
});
