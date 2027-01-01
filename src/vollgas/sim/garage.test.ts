import { describe, expect, it } from 'vitest';
import {
  DEALER_RETURN_RADIUS,
  GARAGE_STORAGE_KEY,
  STARTER_VEHICLE,
  TEST_DRIVE_MIN_SECONDS,
  TEST_DRIVE_SECONDS,
  buyVehicle,
  dealerStock,
  emptyGarage,
  ownsVehicle,
  parseGarage,
  requiredStarsFor,
  selectVehicle,
  serializeGarage,
  startTestDrive,
  stepTestDrive,
} from './garage.ts';
import { VEHICLES, getVehicle, soundProfileFor } from './vehicles.ts';

describe('Händlerliste und Preise', () => {
  it('hat 17 Fahrzeuge in 9 Klassen mit Preisen von 950 bis 60.000 €', () => {
    expect(VEHICLES.length).toBe(17);
    expect(new Set(VEHICLES.map((v) => v.name)).size).toBe(17);
    expect(new Set(VEHICLES.map((v) => v.id)).size).toBe(17);
    expect(new Set(VEHICLES.map((v) => v.vehicleClass))).toEqual(
      new Set(['Kleinwagen', 'Limousine', 'Sportwagen', 'SUV', 'Geländewagen', 'Van', 'Pickup', 'Motorrad', 'Elektro']),
    );
    expect(dealerStock().length).toBe(17);
    const prices = VEHICLES.map((v) => v.price).filter((p) => p > 0).sort((a, b) => a - b);
    expect(prices[0]).toBeGreaterThanOrEqual(700);
    expect(prices[0]).toBeLessThanOrEqual(1500);
    expect(Math.max(...prices)).toBe(60000);
    // Nach 2 bis 3 leichten Aufträgen (450 bis 600 €) ist das erste Auto drin.
    expect(prices[0]).toBeLessThanOrEqual(3 * 600);
    // Teurere Fahrzeuge von 12.000 bis 60.000 € und alle neun Klassen sind vertreten.
    const newOnes = [getVehicle('keks'), getVehicle('summ'), getVehicle('lore'), getVehicle('brocken'), getVehicle('vulkan'), getVehicle('sturm'), getVehicle('blitz'), getVehicle('sedan'), getVehicle('limo'), getVehicle('suv'), getVehicle('van')];
    for (const v of newOnes) {
      expect(v.price).toBeGreaterThanOrEqual(12000);
      expect(v.price).toBeLessThanOrEqual(60000);
    }
    expect(new Set(newOnes.map((v) => v.vehicleClass))).toEqual(new Set(['Elektro', 'Limousine', 'Pickup', 'Geländewagen', 'Sportwagen', 'Motorrad', 'SUV', 'Van']));
    // Jedes Fahrzeug hat ein eigenes Modell und ein eigenes Rendering.
    for (const v of VEHICLES) expect(v.modelFile).not.toBe('rally.glb');
  });

  it('Startfahrzeug ist gratis und gehört immer dazu', () => {
    expect(getVehicle(STARTER_VEHICLE).price).toBe(0);
    for (const v of VEHICLES) {
      if (v.id === 'rally') expect(v.price).toBe(0);
      else expect(v.price).toBeGreaterThan(0);
    }
  });

  it('Fahrwerte unterscheiden sich wirklich je Fahrzeug', () => {
    const tops = VEHICLES.map((v) => v.maxSpeed);
    const masses = VEHICLES.map((v) => v.mass);
    const torques = VEHICLES.map((v) => v.torquePeak);
    const grips = VEHICLES.map((v) => v.grip);
    expect(new Set(tops).size).toBe(VEHICLES.length);
    expect(new Set(masses).size).toBe(VEHICLES.length);
    expect(new Set(torques).size).toBe(VEHICLES.length);
    expect(new Set(grips).size).toBe(VEHICLES.length);
    // Der Pfeil GT ist der schnellste, Floh 1.2 der schwächste.
    const pfeil = getVehicle('pfeil');
    const floh = getVehicle('floh');
    const bison = getVehicle('bison');
    const rally = getVehicle('rally');
    expect(pfeil.maxSpeed).toBeGreaterThan(bison.maxSpeed);
    expect(bison.maxSpeed).toBeGreaterThan(rally.maxSpeed);
    expect(rally.maxSpeed).toBeGreaterThan(floh.maxSpeed);
    expect(bison.mass).toBeGreaterThan(rally.mass);
    expect(bison.torquePeak).toBeGreaterThan(rally.torquePeak);
    expect(bison.mass).toBeGreaterThan(pfeil.mass);
    expect(pfeil.grip).toBeGreaterThan(bison.grip);
    expect(pfeil.maxSpeed * 3.6).toBeGreaterThan(320);
    expect(floh.maxSpeed * 3.6).toBeLessThan(190);
  });

  it('jede Klasse hat eigenen Motorsound mit eigenem Pitch', () => {
    const profiles = VEHICLES.map((v) => soundProfileFor(v));
    const pitches = new Set(profiles.map((p) => p.pitch));
    expect(pitches.size).toBe(8);
    expect(soundProfileFor(getVehicle('keks')).electric).toBe(true);
    expect(soundProfileFor(getVehicle('keks')).set).toBe('car');
    expect(soundProfileFor(getVehicle('motorcycle')).set).toBe('motorcycle');
    expect(soundProfileFor(getVehicle('bison')).set).toBe('car');
    expect(soundProfileFor(getVehicle('floh')).pitch).toBeLessThan(soundProfileFor(getVehicle('pfeil')).pitch);
    expect(soundProfileFor(getVehicle('floh')).pitch).not.toBe(soundProfileFor(getVehicle('pfeil')).pitch);
  });
});

describe('Kaufen und Geldabzug', () => {
  it('kauft nur mit genug Geld und zieht den Preis ab', () => {
    const start = emptyGarage();
    expect(start.owned).toEqual([STARTER_VEHICLE]);
    expect(ownsVehicle(start, 'rally')).toBe(true);
    expect(ownsVehicle(start, 'floh')).toBe(false);

    // Zu wenig Geld: Fehlbetrag nennen, nichts abziehen.
    const poor = buyVehicle(start, 400, 'floh');
    expect(poor.ok).toBe(false);
    if (!poor.ok) {
      expect(poor.reason).toBe('not-enough-money');
      expect(poor.shortfall).toBe(550);
    }

    // Genau genug: klappt, Geld ist weg, Auto gehört dazu und ist aktiv.
    const bought = buyVehicle(start, 950, 'floh');
    expect(bought.ok).toBe(true);
    if (bought.ok) {
      expect(bought.money).toBe(0);
      expect(bought.price).toBe(950);
      expect(bought.garage.owned).toEqual(['rally', 'floh']);
      expect(bought.garage.active).toBe('floh');
    }
  });

  it('kauft kein Fahrzeug doppelt und kein unbekanntes', () => {
    let garage = emptyGarage();
    const first = buyVehicle(garage, 10000, 'coupe90');
    expect(first.ok).toBe(true);
    if (first.ok) garage = first.garage;
    const again = buyVehicle(garage, 10000, 'coupe90');
    expect(again.ok).toBe(false);
    if (!again.ok) {
      expect(again.reason).toBe('owned');
      expect(again.shortfall).toBe(0);
    }
    const unknown = buyVehicle(garage, 999999, 'gibtsnicht' as never);
    expect(unknown.ok).toBe(false);
    // Startfahrzeug lässt sich nicht kaufen.
    const starter = buyVehicle(garage, 1000, 'rally');
    expect(starter.ok).toBe(false);
  });

  it('teuerstes Auto braucht 25.000 €, Fehlbetrag stimmt', () => {
    const r = buyVehicle(emptyGarage(), 19000, 'pfeil');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe('not-enough-money');
      expect(r.shortfall).toBe(6000);
    }
    const rich = buyVehicle(emptyGarage(), 30000, 'pfeil', 12);
    expect(rich.ok).toBe(true);
    if (rich.ok) {
      expect(rich.money).toBe(5000);
      expect(rich.garage.active).toBe('pfeil');
      expect(ownsVehicle(rich.garage, 'pfeil')).toBe(true);
    }
  });

  it('die teuersten Fahrzeuge brauchen zusätzlich Sterne', () => {
    const tiers = [
      ['sturm', 12], ['pfeil', 12], ['brocken', 12], ['suv', 12],
      ['limo', 24], ['vulkan', 24], ['blitz', 40],
    ] as const;
    for (const [id, stars] of tiers) {
      expect(getVehicle(id).requiredStars).toBe(stars);
      expect(requiredStarsFor(id)).toBe(stars);
    }
    for (const id of ['rally', 'floh', 'motorcycle', 'coupe90', 'bison', 'keks', 'sedan', 'van', 'summ', 'lore'] as const) {
      expect(requiredStarsFor(id)).toBe(0);
    }

    // Genug Geld, aber zu wenige Sterne: klare Auskunft, nichts wird abgezogen.
    const locked = buyVehicle(emptyGarage(), 30000, 'pfeil', 7);
    expect(locked.ok).toBe(false);
    if (!locked.ok) {
      expect(locked.reason).toBe('not-enough-stars');
      expect(locked.shortfall).toBe(0);
      expect(locked.missingStars).toBe(5);
      expect(locked.price).toBe(25000);
    }
    // Mit genug Sternen geht der Kauf durch und zieht nur Geld ab.
    const bought = buyVehicle(emptyGarage(), 30000, 'pfeil', 12);
    expect(bought.ok).toBe(true);
    if (bought.ok) {
      expect(bought.money).toBe(5000);
      expect(bought.garage.owned).toEqual(['rally', 'pfeil']);
    }
    const topLocked = buyVehicle(emptyGarage(), 60000, 'blitz', 39);
    expect(topLocked.ok).toBe(false);
    if (!topLocked.ok) {
      expect(topLocked.reason).toBe('not-enough-stars');
      expect(topLocked.missingStars).toBe(1);
    }
    const topBought = buyVehicle(emptyGarage(), 60000, 'blitz', 40);
    expect(topBought.ok).toBe(true);
  });

  it('alte Garagen bleiben erhalten, auch wenn ein Auto Sterne bräuchte', () => {
    const legacy = parseGarage(JSON.stringify({ v: 1, owned: ['rally', 'pfeil'], active: 'pfeil' }));
    expect(legacy.owned).toEqual(['rally', 'pfeil']);
    expect(legacy.active).toBe('pfeil');
    expect(ownsVehicle(legacy, 'pfeil')).toBe(true);
    const again = buyVehicle(legacy, 999999, 'pfeil', 0);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.reason).toBe('owned');
  });

  it('wählt nur Fahrzeuge im Besitz aus', () => {
    const garage = emptyGarage();
    expect(selectVehicle(garage, 'coupe90')).toBe(garage);
    const withFloh = buyVehicle(garage, 5000, 'floh');
    expect(withFloh.ok).toBe(true);
    if (withFloh.ok) {
      const back = selectVehicle(withFloh.garage, 'rally');
      expect(back.active).toBe('rally');
      expect(back.owned).toEqual(['rally', 'floh']);
      // Unbekanntes oder nicht gekauftes bleibt wirkungslos.
      expect(selectVehicle(back, 'pfeil')).toBe(back);
    }
  });
});

describe('Garage speichern und laden', () => {
  it('behält gekaufte Fahrzeuge und das aktive Fahrzeug nach dem Neuladen', () => {
    expect(GARAGE_STORAGE_KEY).toBe('fmplays_vollgas_garage_v1');
    let garage = emptyGarage();
    for (const [id, money] of [['floh', 2000], ['motorcycle', 5000], ['coupe90', 10000]] as const) {
      const r = buyVehicle(garage, money, id);
      expect(r.ok).toBe(true);
      if (r.ok) garage = r.garage;
    }
    garage = selectVehicle(garage, 'motorcycle');
    const raw = serializeGarage(garage);
    const loaded = parseGarage(raw);
    expect(loaded).toEqual(garage);
    expect(loaded.owned).toEqual(['rally', 'floh', 'motorcycle', 'coupe90']);
    expect(loaded.active).toBe('motorcycle');
  });

  it('fällt bei Müll sicher auf das Startfahrzeug zurück', () => {
    expect(parseGarage(null)).toEqual({ owned: ['rally'], active: 'rally' });
    expect(parseGarage('kein json')).toEqual({ owned: ['rally'], active: 'rally' });
    expect(parseGarage('{"owned":["coupe90","coupe90","gibtsnicht",5],"active":"pfeil"}')).toEqual({
      owned: ['rally', 'coupe90'],
      active: 'rally',
    });
    expect(parseGarage('{"owned":"alle","active":7}')).toEqual({ owned: ['rally'], active: 'rally' });
    // Aktives Fahrzeug nicht im Besitz: zurück aufs Startfahrzeug.
    expect(parseGarage('{"owned":["floh"],"active":"bison"}')).toEqual({ owned: ['rally', 'floh'], active: 'rally' });
    // Startfahrzeug wird immer ergänzt.
    expect(parseGarage('{"owned":["floh"],"active":"floh"}')).toEqual({ owned: ['rally', 'floh'], active: 'floh' });
  });
});

describe('Probefahrt', () => {
  it('läuft begrenzte Zeit und wechselt danach zurück, ohne Geld abzuziehen', () => {
    expect(TEST_DRIVE_SECONDS).toBe(45);
    const test = startTestDrive('pfeil', 'rally');
    expect(test).not.toBeNull();
    expect(test!.vehicleId).toBe('pfeil');
    expect(test!.previous).toBe('rally');
    expect(test!.timeLeft).toBe(45);

    // Nach 10 s läuft sie noch, Zeit ist weniger.
    let cur = test!;
    for (let i = 0; i < 100; i += 1) {
      const step = stepTestDrive(cur, 0.1, false);
      expect(step.done).toBe(false);
      cur = step.test!;
    }
    expect(cur.timeLeft).toBeCloseTo(35, 5);
    expect(cur.previous).toBe('rally');

    // Ablauf nach 45 s: vorbei, previous unverändert.
    let ended: { done: boolean; reason?: string } = { done: false };
    for (let i = 0; i < 400 && !ended.done; i += 1) {
      const step = stepTestDrive(cur, 0.1, false);
      ended = { done: step.done, reason: step.reason };
      if (step.test) cur = step.test;
      else break;
    }
    expect(ended.done).toBe(true);
    expect(ended.reason).toBe('time');
  });

  it('endet vorzeitig, wenn man zum Händler zurückkommt', () => {
    expect(TEST_DRIVE_MIN_SECONDS).toBeGreaterThan(0);
    expect(DEALER_RETURN_RADIUS).toBeGreaterThan(5);
    let test = startTestDrive('bison', 'coupe90')!;
    // Am Hof starten und dort bleiben: läuft weiter, kein sofortiges Ende.
    let step = stepTestDrive(test, 0.5, true);
    expect(step.done).toBe(false);
    test = step.test!;
    for (let i = 0; i < 30; i += 1) {
      step = stepTestDrive(test, 0.1, true);
      expect(step.done).toBe(false);
      if (step.test) test = step.test;
    }
    // Erst rausfahren, dann zurückkommen: vorbei mit Grund "returned".
    for (let i = 0; i < 10; i += 1) {
      step = stepTestDrive(test, 0.1, false);
      if (step.test) test = step.test;
    }
    expect(step.done).toBe(false);
    for (let i = 0; i < 40; i += 1) {
      step = stepTestDrive(test, 0.1, true);
      if (step.test) test = step.test;
    }
    expect(step.done).toBe(true);
    expect(step.reason).toBe('returned');
    expect(test.previous).toBe('coupe90');
  });

  it('Probefahrt für unbekanntes Fahrzeug gibt es nicht', () => {
    expect(startTestDrive('gibtsnicht' as never, 'rally')).toBeNull();
  });
});
