import { describe, expect, it } from 'vitest';
import { buyVehicle, emptyGarage, ownsVehicle } from './garage.ts';
import {
  ENGINE_BONUS,
  applyTuning,
  emptyCarTuning,
  estimateBrakingDistance,
  estimateHighSpeedYaw,
  estimateRollPeak,
  estimateZeroToHundred,
  hasAnyTuning,
  tuningFor,
  tuningSummary,
} from './tuning.ts';
import { getVehicle } from './vehicles.ts';
import { createVehicleState, makeInput, stepVehicle } from './physics.ts';
import {
  PAINT_COST,
  PAINT_PALETTE,
  TUNING_CATEGORIES,
  TUNING_COSTS,
  TUNING_MAX_LEVEL,
  TUNING_STORAGE_KEY,
  buyPaint,
  buyUpgrade,
  emptyTuning,
  parseTuning,
  serializeTuning,
  tunedSpecFor,
  upgradeCost,
} from './tuning.ts';

describe('Werkstatt v1.25: Kosten und Geldabzug', () => {
  it('hat genau Motor, Reifen, Fahrwerk mit steigenden Kosten bis Stufe 3', () => {
    expect(TUNING_CATEGORIES).toEqual(['engine', 'tires', 'suspension']);
    for (const category of TUNING_CATEGORIES) {
      const costs = TUNING_COSTS[category];
      expect(costs.length).toBe(TUNING_MAX_LEVEL);
      expect(costs[1]).toBeGreaterThan(costs[0]!);
      expect(costs[2]).toBeGreaterThan(costs[1]!);
      expect(upgradeCost(category, 0)).toBe(costs[0]);
      expect(upgradeCost(category, 1)).toBe(costs[1]);
      expect(upgradeCost(category, 2)).toBe(costs[2]);
      expect(upgradeCost(category, 3)).toBeNull();
      expect(upgradeCost(category, 9)).toBeNull();
    }
    expect(TUNING_COSTS.engine[0]).toBeGreaterThanOrEqual(1500);
    expect(TUNING_COSTS.engine[2]).toBeGreaterThanOrEqual(6000);
  });

  it('kauft eine Stufe nur mit genug Geld und zieht den Preis ab', () => {
    const store = emptyTuning();
    const cost = TUNING_COSTS.engine[0]!;
    // Zu wenig: Fehlbetrag nennen, nichts abziehen.
    const poor = buyUpgrade(store, 'rally', 'engine', cost - 200);
    expect(poor.ok).toBe(false);
    if (!poor.ok) {
      expect(poor.reason).toBe('not-enough-money');
      expect(poor.shortfall).toBe(200);
      expect(poor.cost).toBe(cost);
    }
    // Genug: Geld weg, Stufe 1 gespeichert.
    const ok = buyUpgrade(store, 'rally', 'engine', cost + 500);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.money).toBe(500);
      expect(ok.cost).toBe(cost);
      expect(ok.level).toBe(1);
      expect(tuningFor(ok.store, 'rally').engine).toBe(1);
      expect(tuningFor(ok.store, 'rally').tires).toBe(0);
      expect(tuningFor(ok.store, 'rally').suspension).toBe(0);
    }
  });

  it('baut bis Stufe 3 und nicht weiter', () => {
    let store = emptyTuning();
    let money = 100000;
    for (let i = 1; i <= 3; i += 1) {
      const r = buyUpgrade(store, 'floh', 'tires', money);
      expect(r.ok).toBe(true);
      if (r.ok) {
        store = r.store;
        money = r.money;
        expect(r.level).toBe(i);
      }
    }
    expect(tuningFor(store, 'floh').tires).toBe(3);
    expect(money).toBe(100000 - TUNING_COSTS.tires.reduce((a, b) => a + b, 0));
    const maxed = buyUpgrade(store, 'floh', 'tires', 50000);
    expect(maxed.ok).toBe(false);
    if (!maxed.ok) {
      expect(maxed.reason).toBe('max');
      expect(maxed.shortfall).toBe(0);
    }
    const unknown = buyUpgrade(store, 'gibtsnicht' as never, 'engine', 50000);
    expect(unknown.ok).toBe(false);
  });

  it('Lack kostet einmal und wird gespeichert', () => {
    const color = PAINT_PALETTE[0]!.color;
    expect(PAINT_PALETTE.length).toBe(8);
    expect(PAINT_COST).toBeGreaterThan(0);
    const poor = buyPaint(emptyTuning(), 'rally', color, PAINT_COST - 1);
    expect(poor.ok).toBe(false);
    if (!poor.ok) {
      expect(poor.reason).toBe('not-enough-money');
      expect(poor.shortfall).toBe(1);
    }
    const ok = buyPaint(emptyTuning(), 'rally', color, PAINT_COST + 300);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.money).toBe(300);
      expect(tuningFor(ok.store, 'rally').paint).toBe(color);
      // Gleiche Farbe nicht noch einmal kaufen.
      const same = buyPaint(ok.store, 'rally', color, 5000);
      expect(same.ok).toBe(false);
      if (!same.ok) expect(same.reason).toBe('same');
    }
    const bad = buyPaint(emptyTuning(), 'rally', 0x123456, 5000);
    expect(bad.ok).toBe(false);
  });
});

describe('Tuning wirkt auf die Fahrwerte (v1.25)', () => {
  const base = getVehicle('rally');

  it('Motor bringt exakt +8 / +16 / +25 % Höchsttempo und Beschleunigung', () => {
    expect(ENGINE_BONUS).toEqual([0, 0.08, 0.16, 0.25]);
    for (const level of [1, 2, 3] as const) {
      const tuned = applyTuning(base, { ...emptyCarTuning(), engine: level });
      expect(tuned.maxSpeed).toBeCloseTo(base.maxSpeed * (1 + ENGINE_BONUS[level]), 5);
      expect(tuned.accel).toBeCloseTo(base.accel * (1 + ENGINE_BONUS[level]), 5);
      expect(tuned.torquePeak).toBeCloseTo(base.torquePeak * (1 + ENGINE_BONUS[level]), 5);
      expect(tuned.redline).toBeCloseTo(base.redline * (1 + ENGINE_BONUS[level]), 5);
      expect(tuned.ps).toBe(Math.round(base.ps * (1 + ENGINE_BONUS[level])));
    }
    const tuned = applyTuning(base, { ...emptyCarTuning(), engine: 3 });
    expect(tuned.maxSpeed).toBeCloseTo(base.maxSpeed * 1.25, 5);
    expect(tuned.accel).toBeCloseTo(base.accel * 1.25, 5);
    // Echte Simulation: 0-100 wird messbar schneller.
    expect(estimateZeroToHundred(tuned)).toBeLessThan(estimateZeroToHundred(base) - 0.3);
    // Mehr Stufen = stärker.
    const one = applyTuning(base, { ...emptyCarTuning(), engine: 1 });
    expect(one.maxSpeed).toBeGreaterThan(base.maxSpeed);
    expect(tuned.maxSpeed).toBeGreaterThan(one.maxSpeed);
    expect(tuned.torquePeak).toBeGreaterThan(one.torquePeak);
  });

  it('Reifen verbessern Grip und verkürzen den Bremsweg', () => {
    const tuned = applyTuning(base, { ...emptyCarTuning(), tires: 3 });
    expect(tuned.tire.mu).toBeGreaterThan(base.tire.mu);
    const dryBase = estimateBrakingDistance(base);
    const dryTuned = estimateBrakingDistance(tuned);
    expect(dryTuned).toBeLessThan(dryBase - 0.5);
    // Original bleibt unverändert.
    expect(base.tire.mu).toBe(1.35);
    // Wirkung auch in der echten Physik: Bremsvorgang aus 30 m/s braucht weniger Strecke.
    const stopDistance = (spec: typeof base, wet: boolean) => {
      const s = createVehicleState();
      s.speed = 30;
      s.vz = 30;
      const input = makeInput({ brake: 1 });
      let t = 0;
      while (s.speed > 0.5 && t < 10) {
        stepVehicle(s, input, 1 / 60, spec, { surface: 'road', wet });
        t += 1 / 60;
      }
      return Math.hypot(s.x, s.z);
    };
    expect(stopDistance(tuned, false)).toBeLessThan(stopDistance(base, false) - 1.5);
    // Nässe verlängert auch mit Reifen-Tuning den Bremsweg.
    expect(stopDistance(tuned, true)).toBeGreaterThan(stopDistance(tuned, false) + 1.5);
  });

  it('Fahrwerk reduziert Wanken und stabilisiert hohes Tempo', () => {
    const levels = [0, 1, 2, 3].map((level) => applyTuning(base, { ...emptyCarTuning(), suspension: level }));
    for (const tuned of levels.slice(1)) {
      expect(tuned.chassisDamping!).toBeGreaterThan(1);
      expect(tuned.chassisAntiRoll!).toBeGreaterThan(1);
      expect(tuned.highSpeedStability!).toBeGreaterThan(1);
    }
    // Weniger Seitenneigung bei 80 km/h (echte Simulation).
    const rollBase = estimateRollPeak(base);
    const roll1 = estimateRollPeak(levels[1]!);
    const roll3 = estimateRollPeak(levels[3]!);
    expect(roll1).toBeLessThan(rollBase);
    expect(roll3).toBeLessThan(roll1);
    expect(roll3).toBeLessThan(rollBase * 0.9);
    // Ruhigeres Heck bei 130 km/h nach einem Lenkstoß.
    const yawBase = estimateHighSpeedYaw(base);
    const yaw3 = estimateHighSpeedYaw(levels[3]!);
    expect(yaw3).toBeLessThan(yawBase);
    // Fahrwerk allein ändert 0-100 und Bremsweg nicht.
    expect(estimateZeroToHundred(levels[3]!)).toBe(estimateZeroToHundred(base));
    expect(estimateBrakingDistance(levels[3]!)).toBe(estimateBrakingDistance(base));
  });

  it('bei Nässe bleibt der Grip-Abzug 0,85 auch mit Reifen-Tuning', () => {
    const tuned = applyTuning(base, { ...emptyCarTuning(), tires: 3 });
    const dryRun = createVehicleState();
    const wetRun = createVehicleState();
    const input = makeInput({ throttle: 1 });
    for (let i = 0; i < 120; i += 1) {
      stepVehicle(dryRun, input, 1 / 60, tuned, { surface: 'road', wet: false });
      stepVehicle(wetRun, input, 1 / 60, tuned, { surface: 'road', wet: true });
    }
    expect(wetRun.speed).toBeLessThan(dryRun.speed);
    // Und das Original bleibt bei mu 1,35.
    expect(applyTuning(base, undefined).tire.mu).toBe(base.tire.mu);
  });

  it('Werte gelten nur für das jeweilige Auto', () => {
    const store = buyUpgrade(emptyTuning(), 'rally', 'engine', 10000);
    expect(store.ok).toBe(true);
    if (!store.ok) return;
    const rally = tunedSpecFor(store.store, 'rally');
    const floh = tunedSpecFor(store.store, 'floh');
    expect(rally.torquePeak).toBeGreaterThan(getVehicle('rally').torquePeak);
    expect(floh.torquePeak).toBe(getVehicle('floh').torquePeak);
    expect(rally.maxSpeed).toBeCloseTo(getVehicle('rally').maxSpeed * 1.08, 5);
  });
});

describe('Tuning speichern pro Auto', () => {
  it('eigener Schlüssel, Stände pro Auto bleiben nach Neuladen', () => {
    expect(TUNING_STORAGE_KEY).toBe('fmplays_vollgas_tuning_v1');
    let store = emptyTuning();
    let money = 100000;
    const e = buyUpgrade(store, 'rally', 'engine', money);
    if (e.ok) { store = e.store; money = e.money; }
    const t = buyUpgrade(store, 'keks', 'tires', money);
    if (t.ok) { store = t.store; money = t.money; }
    const p = buyPaint(store, 'keks', PAINT_PALETTE[2]!.color, money);
    if (p.ok) { store = p.store; money = p.money; }
    const s = buyUpgrade(store, 'keks', 'suspension', money);
    if (s.ok) { store = s.store; money = s.money; }

    const raw = serializeTuning(store);
    const loaded = parseTuning(raw);
    expect(loaded).toEqual(store);
    expect(tuningFor(loaded, 'rally')).toMatchObject({ engine: 1, tires: 0, suspension: 0, paint: null });
    expect(tuningFor(loaded, 'keks')).toMatchObject({ engine: 0, tires: 1, suspension: 1, paint: PAINT_PALETTE[2]!.color });
    expect(tuningFor(loaded, 'blitz')).toEqual({ engine: 0, tires: 0, suspension: 0, paint: null });
    // Werkstatt-Zustand für das Fahrzeug-Panel.
    expect(hasAnyTuning(tuningFor(loaded, 'rally'))).toBe(true);
    expect(tuningSummary(tuningFor(loaded, 'rally'))).toBe('Motor 1/3 · Reifen 0/3 · Fahrwerk 0/3');
    expect(tuningSummary(tuningFor(loaded, 'keks'))).toContain('Reifen 1/3');
    expect(tuningSummary(tuningFor(loaded, 'keks'))).toContain('Fahrwerk 1/3');
    expect(tuningSummary(tuningFor(loaded, 'keks'))).toContain('Lack Ozeanblau');
    expect(tuningSummary(tuningFor(loaded, 'blitz'))).toBe('Serie');
  });

  it('kaputte Daten und alte v1.24-Stände (Getriebe/Bremsen) wandern sicher', () => {
    expect(parseTuning(null)).toEqual({});
    expect(parseTuning('kein json')).toEqual({});
    expect(parseTuning('{"cars":{"gibtsnicht":{"engine":3},"rally":{"engine":99,"tires":-2,"gearbox":2,"brakes":"x","paint":"rot"}}}')).toEqual({
      rally: { engine: 3, tires: 0, suspension: 0, paint: null },
    });
    // Alter Stand: Getriebe 2 und Bremsen 1 werden zu Motor 2 und Reifen 1 (jeweils das höhere Level).
    const oldColor = PAINT_PALETTE[2]!.color;
    expect(parseTuning(`{"v":1,"cars":{"keks":{"engine":1,"tires":0,"gearbox":2,"brakes":1,"paint":${oldColor}}}}`)).toEqual({
      keks: { engine: 2, tires: 1, suspension: 0, paint: oldColor },
    });
    const raw = serializeTuning({ rally: { ...emptyCarTuning(), engine: 2 }, gibtsnicht: emptyCarTuning() });
    expect(JSON.parse(raw).cars).toEqual({ rally: { engine: 2, tires: 0, suspension: 0, paint: null } });
  });
});

describe('Kauf der neuen Autos', () => {
  it('alle 6 neuen Autos sind im Händler und kaufbar', () => {
    const ids = ['keks', 'lore', 'brocken', 'vulkan', 'sturm', 'blitz'] as const;
    let garage = emptyGarage();
    let money = 1000000;
    for (const id of ids) {
      const spec = getVehicle(id);
      expect(spec.price).toBeGreaterThanOrEqual(12000);
      expect(spec.price).toBeLessThanOrEqual(60000);
      const res = buyVehicle(garage, spec.price, id, 99);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.money).toBe(0);
        expect(res.garage.active).toBe(id);
        expect(ownsVehicle(res.garage, id)).toBe(true);
        garage = res.garage;
      }
      money -= spec.price;
    }
    expect(garage.owned.length).toBe(7);
    // Endziel kostet 60.000 € und braucht viele Aufträge.
    const poor = buyVehicle(emptyGarage(), 59999, 'blitz', 99);
    expect(poor.ok).toBe(false);
    if (!poor.ok) expect(poor.shortfall).toBe(1);
    const noStars = buyVehicle(emptyGarage(), 60000, 'blitz', 39);
    expect(noStars.ok).toBe(false);
    if (!noStars.ok) expect(noStars.reason).toBe('not-enough-stars');
    // Ein neues Auto fährt auch mit echten Physikwerten.
    const blitz = getVehicle('blitz');
    const state = createVehicleState();
    for (let i = 0; i < 180; i += 1) stepVehicle(state, makeInput({ throttle: 1 }), 1 / 60, blitz, { surface: 'road', isBlocked: () => false });
    expect(state.speed).toBeGreaterThan(20);
    // Und mit Motor-Tuning läuft das neue Auto exakt 25 % schneller (Höchsttempo).
    const tunedBlitz = applyTuning(blitz, { ...emptyCarTuning(), engine: 3 });
    expect(estimateZeroToHundred(tunedBlitz)).toBeLessThanOrEqual(estimateZeroToHundred(blitz) + 0.05);
    expect(tunedBlitz.maxSpeed).toBeCloseTo(blitz.maxSpeed * 1.25, 5);
    expect(estimateZeroToHundred(blitz)).toBeLessThan(estimateZeroToHundred(getVehicle('rally')));
    expect(estimateZeroToHundred(getVehicle('keks'))).toBeGreaterThan(estimateZeroToHundred(getVehicle('rally')));
  });
});
