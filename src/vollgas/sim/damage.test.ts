import { describe, expect, it } from 'vitest';
import { getVehicle } from './vehicles.ts';
import { applyTuning, emptyCarTuning, estimateZeroToHundred } from './tuning.ts';
import {
  DAMAGE_MIN_IMPACT_KMH,
  DAMAGE_STORAGE_KEY,
  IMPACT_DAMAGE_FACTOR,
  REPAIR_COST_PER_PERCENT,
  applyDamageToSpec,
  applyImpactDamage,
  conditionFor,
  damageForImpact,
  damageLevel,
  damageModifiers,
  emptyDamageStore,
  initialStallState,
  parseDamageStore,
  repairQuote,
  repairVehicle,
  serializeDamageStore,
  stepStallState,
  type DamageStore,
} from './damage.ts';

describe('Schadensmodell v1.26', () => {
  it('legt einen eigenen Speicher pro Fahrzeug an und liest ihn sicher', () => {
    expect(DAMAGE_STORAGE_KEY).toBe('fmplays_vollgas_damage_v1');
    expect(conditionFor(emptyDamageStore(), 'rally')).toBe(100);
    const raw = serializeDamageStore({ rally: 62.4, keks: 0, blitz: 100, gibtsnicht: 40 });
    expect(JSON.parse(raw)).toEqual({ v: 1, cars: { rally: 62, keks: 0 } });
    expect(parseDamageStore(raw)).toEqual({ rally: 62, keks: 0 });
    expect(parseDamageStore(null)).toEqual({});
    expect(parseDamageStore('kein json')).toEqual({});
    expect(parseDamageStore('{"cars":{"gibtsnicht":40,"rally":999,"keks":-5,"blitz":"kaputt"}}')).toEqual({ keks: 0 });
  });

  it('macht keinen Schaden unter 15 km/h Aufprall', () => {
    expect(DAMAGE_MIN_IMPACT_KMH).toBe(15);
    for (const kind of ['wall', 'traffic', 'police', 'landing'] as const) {
      expect(damageForImpact(0, kind)).toBe(0);
      expect(damageForImpact(10, kind)).toBe(0);
      expect(damageForImpact(14.9, kind)).toBe(0);
      expect(damageForImpact(15, kind)).toBe(0);
    }
    const untouched = emptyDamageStore();
    const res = applyImpactDamage(untouched, 'rally', 14, 'wall');
    expect(res.damage).toBe(0);
    expect(res.condition).toBe(100);
    expect(res.store).toBe(untouched);
  });

  it('skaliert den Schaden mit Aufprallart und Geschwindigkeit', () => {
    expect(IMPACT_DAMAGE_FACTOR.wall).toBeGreaterThan(IMPACT_DAMAGE_FACTOR.police);
    expect(IMPACT_DAMAGE_FACTOR.police).toBeGreaterThan(IMPACT_DAMAGE_FACTOR.traffic);
    // Wand: 50 km/h -> 32 %, 100 km/h -> 77 %.
    expect(damageForImpact(50, 'wall')).toBe(32);
    expect(damageForImpact(100, 'wall')).toBe(77);
    expect(damageForImpact(50, 'traffic')).toBe(25);
    expect(damageForImpact(50, 'police')).toBe(28);
    expect(damageForImpact(50, 'landing')).toBe(30);
    // Höheres Tempo = mehr Schaden, nie unter 1 Prozentpunkt ab 15 km/h.
    expect(damageForImpact(80, 'wall')).toBeGreaterThan(damageForImpact(40, 'wall'));
    expect(damageForImpact(16, 'traffic')).toBe(1);
  });

  it('sammelt Schaden bis 0 % und nie darunter', () => {
    let store = emptyDamageStore();
    const first = applyImpactDamage(store, 'rally', 50, 'wall');
    expect(first.damage).toBe(32);
    expect(first.condition).toBe(68);
    store = first.store;
    expect(conditionFor(store, 'rally')).toBe(68);
    expect(conditionFor(store, 'keks')).toBe(100);
    const second = applyImpactDamage(store, 'rally', 90, 'wall');
    expect(second.condition).toBe(0);
    expect(second.damage).toBe(68);
    store = second.store;
    const third = applyImpactDamage(store, 'rally', 90, 'wall');
    expect(third.damage).toBe(0);
    expect(third.condition).toBe(0);
  });
});

describe('Folgen nach Schwellen', () => {
  it('ordnet die Stufen korrekt zu', () => {
    expect(damageLevel(100)).toBe('none');
    expect(damageLevel(80)).toBe('none');
    expect(damageLevel(79)).toBe('light');
    expect(damageLevel(50)).toBe('light');
    expect(damageLevel(49)).toBe('heavy');
    expect(damageLevel(25)).toBe('heavy');
    expect(damageLevel(24)).toBe('critical');
    expect(damageLevel(10)).toBe('critical');
    expect(damageLevel(9)).toBe('dead');
    expect(damageLevel(0)).toBe('dead');
  });

  it('ab 80 % keine Einbußen, darunter Leistung und Lenkung sinken', () => {
    const full = damageModifiers(100);
    expect(full).toMatchObject({ powerFactor: 1, maxSpeedFactor: 1, steerFactor: 1, smoke: 0, stall: false });
    expect(damageModifiers(80)).toEqual(full);
    const light = damageModifiers(70);
    expect(light.powerFactor).toBeLessThan(1);
    expect(light.steerFactor).toBeLessThan(1);
    expect(light.maxSpeedFactor).toBeLessThan(1);
    const heavy = damageModifiers(49);
    expect(heavy.maxSpeedFactor).toBeLessThanOrEqual(0.65);
    expect(heavy.maxSpeedFactor).toBeLessThan(light.maxSpeedFactor - 0.25);
    expect(heavy.steerFactor).toBeLessThan(light.steerFactor - 0.15);
    const critical = damageModifiers(20);
    expect(critical.powerFactor).toBeLessThan(heavy.powerFactor);
  });

  it('macht ab unter 25 % Qualm, der bei mehr Schaden dichter wird', () => {
    expect(damageModifiers(25).smoke).toBe(0);
    const at24 = damageModifiers(24).smoke;
    const at10 = damageModifiers(10).smoke;
    const at0 = damageModifiers(0).smoke;
    expect(at24).toBeGreaterThan(0);
    expect(at10).toBeGreaterThan(at24);
    expect(at0).toBeGreaterThan(at10);
    expect(damageModifiers(20).stall).toBe(false);
    expect(damageModifiers(5).stall).toBe(true);
  });

  it('bremst die echte Physik: 0-100 und Höchsttempo bei 50 % Schaden', () => {
    const base = getVehicle('rally');
    const clean = applyDamageToSpec(base, 100);
    expect(clean).toBe(base);
    expect(damageModifiers(100).powerFactor).toBe(1);
    const light = damageModifiers(50);
    expect(light.powerFactor).toBeLessThan(1);
    expect(light.powerFactor).toBeGreaterThan(damageModifiers(49).powerFactor);
    const half = applyDamageToSpec(base, 49);
    expect(half.maxSpeed).toBeCloseTo(base.maxSpeed * 0.62, 5);
    expect(half.steerMax).toBeCloseTo(base.steerMax * 0.62, 5);
    expect(half.torquePeak).toBeCloseTo(base.torquePeak * 0.62, 5);
    expect(half.accel).toBeCloseTo(base.accel * 0.62, 5);
    expect(half.ps).toBe(Math.round(base.ps * 0.62));
    const zeroBase = estimateZeroToHundred(base);
    const zeroHalf = estimateZeroToHundred(half);
    expect(zeroHalf).toBeGreaterThan(zeroBase + 1);
    // Ein getuntes Auto verliert bei Schaden ebenfalls, bleibt aber stärker als ein kaputtes Serienauto.
    const tuned = applyTuning(base, { ...emptyCarTuning(), engine: 2 });
    const tunedHalf = applyDamageToSpec(tuned, 49);
    expect(tunedHalf.maxSpeed).toBeCloseTo(tuned.maxSpeed * 0.62, 5);
    expect(tunedHalf.maxSpeed).toBeGreaterThan(half.maxSpeed);
    // Unter 25 % bleibt das Tempo weiter gedrosselt.
    expect(applyDamageToSpec(base, 5).maxSpeed).toBeCloseTo(base.maxSpeed * 0.4, 5);
  });

  it('stottert unter 10 % und geht bei zu viel Gas aus (kein Reset)', () => {
    const base = getVehicle('rally');
    expect(damageModifiers(5).stall).toBe(true);
    // Über 10 % stottert nichts.
    const healthy = stepStallState(initialStallState(), 50, 1, 0.1);
    expect(healthy.throttle).toBe(1);
    expect(healthy.cutoff).toBe(false);
    // Unter 10 %: Gas über 55 % stottert erst, dann geht der Motor aus.
    let state = initialStallState();
    let cut = false;
    let stuttered = false;
    for (let i = 0; i < 50; i += 1) {
      const step = stepStallState(state, 5, 1, 1 / 60);
      state = step.state;
      if (step.stuttering) stuttered = true;
      if (step.cutoff) {
        cut = true;
        expect(step.throttle).toBe(0);
        break;
      }
    }
    expect(stuttered).toBe(true);
    expect(cut).toBe(true);
    // Gas gehalten: Motor bleibt aus, Auto rollt (Gas 0).
    const held = stepStallState(state, 5, 1, 1);
    expect(held.cutoff).toBe(true);
    expect(held.throttle).toBe(0);
    // Gas loslassen: nach 0,35 s startet der Motor wieder.
    let released = held.state;
    for (let i = 0; i < 25; i += 1) {
      const step = stepStallState(released, 5, 0, 1 / 60);
      released = step.state;
      if (!step.cutoff) {
        expect(step.throttle).toBe(0);
        break;
      }
    }
    expect(released.cutoff).toBe(false);
    // Die Physik bleibt beim Ausrollen erhalten: ohne Gas wird das Auto langsamer, ohne Reset.
    const half = applyDamageToSpec(base, 49);
    expect(half.maxSpeed).toBeLessThan(base.maxSpeed);
  });
});

describe('Reparatur in der Werkstatt', () => {
  it('berechnet 40 € pro fehlendem Prozentpunkt', () => {
    expect(REPAIR_COST_PER_PERCENT).toBe(40);
    expect(repairQuote(100)).toEqual({ cost: 0, missingPercent: 0 });
    expect(repairQuote(60)).toEqual({ cost: 1600, missingPercent: 40 });
    expect(repairQuote(0)).toEqual({ cost: 4000, missingPercent: 100 });
    expect(repairQuote(99)).toEqual({ cost: 40, missingPercent: 1 });
  });

  it('repariert nur mit genug Geld und setzt auf 100 %', () => {
    const store = { rally: 60 };
    const poor = repairVehicle(store, 'rally', 1599);
    expect(poor.ok).toBe(false);
    if (!poor.ok) {
      expect(poor.reason).toBe('not-enough-money');
      expect(poor.shortfall).toBe(1);
      expect(poor.cost).toBe(1600);
    }
    expect(conditionFor(store, 'rally')).toBe(60);
    const ok = repairVehicle(store, 'rally', 5000);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.cost).toBe(1600);
      expect(ok.money).toBe(3400);
      expect(conditionFor(ok.store, 'rally')).toBe(100);
      expect(ok.store).toEqual({});
    }
    const again = repairVehicle(ok.ok ? ok.store : store, 'rally', 5000);
    expect(again.ok).toBe(false);
    if (!again.ok) {
      expect(again.reason).toBe('not-needed');
      expect(again.cost).toBe(0);
    }
    const unknown = repairVehicle(store, 'gibtsnicht' as never, 5000);
    expect(unknown.ok).toBe(false);
  });

  it('lässt andere Fahrzeuge unrepariert und speichert getrennt', () => {
    let store: DamageStore = { rally: 48, keks: 81 };
    const res = repairVehicle(store, 'rally', 10000);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    store = res.store;
    expect(conditionFor(store, 'rally')).toBe(100);
    expect(conditionFor(store, 'keks')).toBe(81);
    expect(parseDamageStore(serializeDamageStore(store))).toEqual({ keks: 81 });
    const impact = applyImpactDamage(store, 'keks', 50, 'wall');
    expect(impact.condition).toBe(49);
    expect(conditionFor(impact.store, 'rally')).toBe(100);
  });
});
