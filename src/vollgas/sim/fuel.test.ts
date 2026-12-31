import { describe, expect, it } from 'vitest';
import { getVehicle } from './vehicles.ts';
import {
  EMPTY_FUEL_LITERS,
  FUEL_STATIONS,
  FUEL_STORAGE_KEY,
  KM_REWARD_EURO,
  KM_REWARD_METERS,
  LOW_FUEL_FRACTION,
  addFuelKm,
  emptyFuelStore,
  formatPrice,
  fuelEntry,
  fuelPercent,
  fuelProfile,
  fuelRateLph,
  fuelUsedLiters,
  isFuelEmpty,
  isFuelLow,
  parseFuelStore,
  rangeKm,
  refuelPlan,
  serializeFuelStore,
  setFuelLiters,
  stationNear,
  stationPrice,
} from './fuel.ts';

const specs = ['motorcycle', 'keks', 'floh', 'rally', 'suv', 'pfeil', 'brocken', 'blitz'] as const;
const spec = (id: (typeof specs)[number]) => getVehicle(id);

describe('Tankverbrauch', () => {
  it('Motorrad ist am sparsamsten, Kleinwagen sparsam, Sportwagen/SUV durstig', () => {
    const rates = specs.map((id) => ({ id, base: fuelProfile(spec(id)).base }));
    const motorcycle = rates.find((r) => r.id === 'motorcycle')!.base;
    const small = rates.find((r) => r.id === 'keks')!.base;
    const sport = rates.find((r) => r.id === 'pfeil')!.base;
    const suv = rates.find((r) => r.id === 'suv')!.base;
    expect(motorcycle).toBeLessThan(small);
    expect(small).toBeLessThan(fuelProfile(spec('rally')).base);
    expect(fuelProfile(spec('rally')).base).toBeLessThan(sport);
    expect(sport).toBeGreaterThan(suv);
    for (const r of rates) expect(r.base).toBeGreaterThan(1);
  });

  it('Verbrauch hängt an Tempo und Gas', () => {
    const s = spec('rally');
    expect(fuelRateLph(s, 20, 1)).toBeGreaterThan(fuelRateLph(s, 20, 0.2));
    expect(fuelRateLph(s, 33, 0.5)).toBeGreaterThan(fuelRateLph(s, 10, 0.5));
    expect(fuelRateLph(s, -5, -1)).toBe(fuelRateLph(s, 0, 0));
    expect(fuelUsedLiters(s, 20, 0.5, 0)).toBe(0);
    expect(fuelUsedLiters(s, 20, 0.5, 36)).toBeCloseTo(fuelRateLph(s, 20, 0.5) * 0.01, 6);
  });

  it('Autobahn bei 120 km/h ist je km sparsamer als Stadt mit Stop-and-go', () => {
    for (const id of ['keks', 'rally', 'suv', 'pfeil', 'motorcycle'] as const) {
      const s = spec(id);
      const highwayPerKm = fuelRateLph(s, 120 / 3.6, 0.35) / 120;
      const cityCruisePerKm = fuelRateLph(s, 25 / 3.6, 0.45) / 25;
      const stopAndGoPerKm = fuelRateLph(s, 15 / 3.6, 0.6) / 15;
      expect(highwayPerKm).toBeLessThan(cityCruisePerKm * 0.85);
      expect(highwayPerKm).toBeLessThan(stopAndGoPerKm);
      expect(fuelRateLph(s, 0, 0)).toBeGreaterThan(0.25);
    }
  });

  it('Reichweite, Tankprozent, Warnleuchte und leerer Tank', () => {
    const s = spec('rally');
    const cap = fuelProfile(s).capacity;
    expect(cap).toBeGreaterThan(20);
    expect(rangeKm(s, cap)).toBeGreaterThan(rangeKm(s, cap / 2));
    expect(rangeKm(s, 0)).toBe(0);
    expect(rangeKm(s, cap)).toBeCloseTo((cap / (fuelProfile(s).base * 1.12)) * 100, 6);
    expect(fuelPercent(s, cap)).toBe(100);
    expect(fuelPercent(s, cap * 0.15)).toBeCloseTo(LOW_FUEL_FRACTION, 5);
    expect(fuelPercent(s, cap * 2)).toBe(100);
    expect(fuelPercent(s, -3)).toBe(0);
    expect(isFuelLow(s, cap * 0.16)).toBe(false);
    expect(isFuelLow(s, cap * 0.15)).toBe(true);
    expect(isFuelLow(s, 0)).toBe(true);
    expect(isFuelEmpty(EMPTY_FUEL_LITERS)).toBe(true);
    expect(isFuelEmpty(0.05)).toBe(false);
    expect(KM_REWARD_EURO).toBe(100);
    expect(KM_REWARD_METERS).toBe(1000);
    expect(FUEL_STORAGE_KEY).toBe('fmplays_vollgas_fuel_v1');
  });
});

describe('Tankstellen', () => {
  it('mindestens fünf Stationen, zwei in der Stadt, je eine Ost, West und Dorf', () => {
    expect(FUEL_STATIONS.length).toBeGreaterThanOrEqual(5);
    const ids = FUEL_STATIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['nord', 'sued', 'ost', 'west', 'dorf']) expect(ids).toContain(id);
    for (const st of FUEL_STATIONS) {
      expect(st.radius).toBeGreaterThan(5);
      expect(st.priceBase).toBeGreaterThan(1.4);
      expect(st.priceBase).toBeLessThan(2.1);
      expect(st.access.length).toBeGreaterThanOrEqual(2);
      expect(st.name.length).toBeGreaterThan(2);
    }
  });

  it('Preis schwankt leicht mit der Zeit und unterscheidet sich je Station', () => {
    const st = FUEL_STATIONS[0]!;
    const p0 = stationPrice(st, 0);
    const p1 = stationPrice(st, 80);
    expect(p0).not.toBeCloseTo(p1, 5);
    expect(Math.abs(p0 - st.priceBase)).toBeLessThanOrEqual(0.026);
    expect(Math.abs(p1 - st.priceBase)).toBeLessThanOrEqual(0.026);
    const bases = new Set(FUEL_STATIONS.map((s) => s.priceBase));
    expect(bases.size).toBeGreaterThan(1);
    for (const s of FUEL_STATIONS) {
      const p = stationPrice(s, 1000);
      expect(p).toBeGreaterThanOrEqual(1.4);
      expect(p).toBeLessThanOrEqual(2.2);
    }
    expect(formatPrice(1.7)).toBe('1,700');
    expect(formatPrice(1.7346)).toBe('1,735');
  });

  it('stationNear erkennt Nähe zur Station und Preis', () => {
    const st = FUEL_STATIONS[0]!;
    const near = stationNear(st.x + 1, st.z - 1, 30);
    expect(near?.id).toBe(st.id);
    expect(near?.near).toBe(true);
    expect(near?.price).toBeCloseTo(stationPrice(st, 30), 6);
    const far = stationNear(9999, 9999, 30);
    expect(far?.near).toBe(false);
  });

  it('Tanken füllt bis voll und kostet Geld', () => {
    const s = spec('rally');
    const cap = fuelProfile(s).capacity;
    const price = 1.75;
    const empty = refuelPlan(s, 0, price);
    expect(empty.liters).toBe(cap);
    expect(empty.cost).toBe(Math.ceil(cap * price - 1e-9));
    const half = refuelPlan(s, cap / 2, price);
    expect(half.liters).toBeCloseTo(cap / 2, 1);
    expect(half.cost).toBe(Math.ceil(half.liters * price - 1e-9));
    expect(refuelPlan(s, cap, price)).toEqual({ liters: 0, cost: 0 });
    expect(refuelPlan(s, cap - 0.01, price).liters).toBe(0);
    expect(refuelPlan(s, -5, price).liters).toBe(cap);
  });
});

describe('Tankstand pro Fahrzeug', () => {
  it('Default voll, setzen klemmt auf 0..Tankvolumen, km summieren', () => {
    const rally = spec('rally');
    const suv = spec('suv');
    let store = emptyFuelStore();
    expect(fuelEntry(store, rally)).toEqual({ liters: fuelProfile(rally).capacity, kmMeters: 0 });
    store = setFuelLiters(store, rally, 10);
    expect(fuelEntry(store, rally).liters).toBe(10);
    store = setFuelLiters(store, rally, 999);
    expect(fuelEntry(store, rally).liters).toBe(fuelProfile(rally).capacity);
    store = setFuelLiters(store, rally, -4);
    expect(fuelEntry(store, rally).liters).toBe(0);
    store = addFuelKm(store, rally, 1234);
    store = addFuelKm(store, rally, -10);
    store = addFuelKm(store, rally, 766);
    expect(fuelEntry(store, rally).kmMeters).toBe(2000);
    // Anderes Fahrzeug bleibt unberührt.
    expect(fuelEntry(store, suv).liters).toBe(fuelProfile(suv).capacity);
    expect(fuelEntry(store, suv).kmMeters).toBe(0);
  });

  it('localStorage-Format wird gelesen und geschrieben, Müll wird ignoriert', () => {
    const rally = spec('rally');
    let store = setFuelLiters(emptyFuelStore(), rally, 12.5);
    store = addFuelKm(store, rally, 3400);
    const raw = serializeFuelStore(store);
    const parsed = parseFuelStore(raw);
    expect(fuelEntry(parsed, rally).liters).toBe(12.5);
    expect(fuelEntry(parsed, rally).kmMeters).toBe(3400);
    expect(parseFuelStore(null).vehicles).toEqual({});
    expect(parseFuelStore('kaputt').vehicles).toEqual({});
    expect(parseFuelStore('{"vehicles":{"gibtsnicht":{"l":5}}}').vehicles).toEqual({});
    const weird = parseFuelStore('{"vehicles":{"rally":{"l":999,"km":-5},"suv":{"l":"x","km":"y"}}}');
    expect(fuelEntry(weird, rally).liters).toBe(fuelProfile(rally).capacity);
    expect(fuelEntry(weird, rally).kmMeters).toBe(0);
    expect(fuelEntry(weird, spec('suv')).liters).toBe(fuelProfile(spec('suv')).capacity);
  });
});
