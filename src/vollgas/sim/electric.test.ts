import { describe, expect, it } from 'vitest';
import { getVehicle, soundProfileFor, type VehicleSpec } from './vehicles.ts';
import { createVehicleState, makeInput, stepVehicle } from './physics.ts';
import {
  CHARGING_STATIONS,
  ELECTRIC_STORAGE_KEY,
  EMPTY_BATTERY_KWH,
  LOW_BATTERY_PERCENT,
  batteryEntry,
  batteryPercent,
  batteryRangeKm,
  chargePlan,
  chargingStationNear,
  electricConsumptionKwh100,
  electricProfile,
  electricRegenKwh,
  electricRegenKw,
  electricUsedKwh,
  emptyElectricStore,
  isBatteryEmpty,
  isBatteryLow,
  isElectricSpec,
  parseElectricStore,
  serializeElectricStore,
  setBatteryKwh,
} from './electric.ts';
import { AUDIO_LEVEL, electricLevel } from '../game/audio.ts';

describe('Elektroautos als eigene Klasse', () => {
  it('zwei Elektroautos mit eigenem Namen, einem Gang und ohne Tankprofil', () => {
    const evs = ['keks', 'summ'].map((id) => getVehicle(id as 'keks' | 'summ'));
    for (const spec of evs) {
      expect(spec.vehicleClass).toBe('Elektro');
      expect(isElectricSpec(spec)).toBe(true);
      expect(spec.gears).toBe(1);
      expect(spec.gearboxLabel).toBe('1-Gang');
      expect(spec.wheeliePower).toBe(0);
      expect(electricProfile(spec)).not.toBeNull();
      expect(electricProfile(spec)!.capacityKwh).toBeGreaterThan(8);
      expect(electricProfile(spec)!.baseKwhPer100).toBeGreaterThan(10);
    }
    expect(evs[0]!.name).not.toBe(evs[1]!.name);
    expect(evs[0]!.modelFile).not.toBe(evs[1]!.modelFile);
    expect(isElectricSpec(getVehicle('rally'))).toBe(false);
    expect(electricProfile(getVehicle('rally'))).toBeNull();
  });

  it('leises Summen ist deutlich leiser als der Verbrennermotor', () => {
    const keks = getVehicle('keks');
    const rally = getVehicle('rally');
    const profile = soundProfileFor(keks);
    expect(profile.electric).toBe(true);
    expect(soundProfileFor(rally).electric).not.toBe(true);
    expect(electricLevel(1, 0.5)).toBe(AUDIO_LEVEL.evFull);
    expect(electricLevel(0, 0)).toBe(AUDIO_LEVEL.evIdle);
    expect(AUDIO_LEVEL.evFull).toBeLessThan(AUDIO_LEVEL.engineFull);
    expect(AUDIO_LEVEL.evCoast).toBeLessThan(AUDIO_LEVEL.engineCoast);
  });

  it('sofort volles Drehmoment, ein Gang, zieht bis nahe an die Höchstgeschwindigkeit', () => {
    const ev = getVehicle('keks');
    const state = createVehicleState();
    const input = makeInput({ throttle: 1 });
    const opts = { surface: 'road' as const, isBlocked: () => false };
    for (let i = 0; i < 120; i += 1) stepVehicle(state, input, 1 / 60, ev, opts);
    expect(state.gear).toBe(1);
    expect(state.shiftTimer).toBe(0);
    // Vergleich mit gleichem Auto als Verbrenner: Elektro zieht unten deutlich stärker.
    const iceLike: VehicleSpec = { ...ev, vehicleClass: 'Limousine' };
    const iceState = createVehicleState();
    for (let i = 0; i < 120; i += 1) stepVehicle(iceState, input, 1 / 60, iceLike, opts);
    expect(state.speed).toBeGreaterThan(iceState.speed * 1.05);

    for (let i = 0; i < 60 * 60; i += 1) stepVehicle(state, input, 1 / 60, ev, opts);
    expect(state.gear).toBe(1);
    expect(state.speed).toBeGreaterThan(ev.maxSpeed * 0.88);
    expect(state.speed).toBeLessThanOrEqual(ev.maxSpeed + 0.5);
  });

  it('Rückwärtsgang geht weiter, danach wieder ein Gang ohne Schaltpause', () => {
    const ev = getVehicle('keks');
    const state = createVehicleState();
    const opts = { surface: 'road' as const, isBlocked: () => false };
    for (let i = 0; i < 30; i += 1) stepVehicle(state, makeInput({ throttle: 1, gearSelector: -1 }), 1 / 60, ev, opts);
    expect(state.gear).toBe(-1);
    for (let i = 0; i < 30; i += 1) stepVehicle(state, makeInput({ throttle: 1, gearSelector: 'D' }), 1 / 60, ev, opts);
    expect(state.gear).toBe(1);
    expect(state.shiftTimer).toBe(0);
  });
});

describe('Akku, Verbrauch, Reichweite', () => {
  it('Prozent, Reichweite und Verbrauch rechnen mit der Akkugröße', () => {
    const keks = getVehicle('keks');
    const prof = electricProfile(keks)!;
    expect(batteryPercent(keks, prof.capacityKwh)).toBe(100);
    expect(batteryPercent(keks, prof.capacityKwh / 2)).toBeCloseTo(50, 6);
    expect(batteryPercent(keks, -3)).toBe(0);
    expect(batteryRangeKm(keks, prof.capacityKwh)).toBeCloseTo((prof.capacityKwh / prof.baseKwhPer100) * 100, 6);
    expect(batteryRangeKm(keks, 0)).toBe(0);
    expect(electricConsumptionKwh100(keks, 0, 0)).toBe(prof.baseKwhPer100);
    expect(electricConsumptionKwh100(keks, 20, 1)).toBeGreaterThan(electricConsumptionKwh100(keks, 20, 0.2));
    expect(electricUsedKwh(keks, 20, 0.5, 0)).toBe(0);
    expect(electricUsedKwh(keks, 20, 0.5, 10)).toBeGreaterThan(0);
    expect(batteryRangeKm(keks, 30, 20)).toBeCloseTo(150, 6);
  });

  it('Rekuperation beim Gaswegnehmen und Bremsen, aber nicht bei Gas', () => {
    const keks = getVehicle('keks');
    expect(electricRegenKw(20, 1, 0)).toBe(0);
    expect(electricRegenKw(0, 0, 0)).toBe(0);
    const coast = electricRegenKw(20, 0, 0);
    const brake = electricRegenKw(20, 0, 1);
    expect(coast).toBeGreaterThan(0);
    expect(brake).toBeGreaterThan(coast);
    expect(electricRegenKwh(keks, 20, 0, 0, 1)).toBeGreaterThan(0);
    expect(electricRegenKwh(keks, 20, 1, 0, 1)).toBe(0);
    expect(electricRegenKwh(keks, 20, 0, 1, 1)).toBeCloseTo(electricRegenKw(20, 0, 1) / 3600, 6);
  });

  it('Warnung und leerer Akku', () => {
    const keks = getVehicle('keks');
    const cap = electricProfile(keks)!.capacityKwh;
    expect(isBatteryLow(keks, cap * (LOW_BATTERY_PERCENT / 100))).toBe(true);
    expect(isBatteryLow(keks, cap * ((LOW_BATTERY_PERCENT + 2) / 100))).toBe(false);
    expect(isBatteryEmpty(EMPTY_BATTERY_KWH)).toBe(true);
    expect(isBatteryEmpty(0)).toBe(true);
    expect(isBatteryEmpty(0.2)).toBe(false);
  });

  it('Akkustand speichern und lesen, Müll wird ignoriert', () => {
    const keks = getVehicle('keks');
    const summon = getVehicle('summ');
    let store = emptyElectricStore();
    expect(batteryEntry(store, keks).kwh).toBe(electricProfile(keks)!.capacityKwh);
    store = setBatteryKwh(store, keks, 12.5);
    expect(batteryEntry(store, keks).kwh).toBe(12.5);
    store = setBatteryKwh(store, keks, 999);
    expect(batteryEntry(store, keks).kwh).toBe(electricProfile(keks)!.capacityKwh);
    store = setBatteryKwh(store, keks, -5);
    expect(batteryEntry(store, keks).kwh).toBe(0);
    const parsed = parseElectricStore(serializeElectricStore(setBatteryKwh(emptyElectricStore(), summon, 7.25)));
    expect(batteryEntry(parsed, summon).kwh).toBeCloseTo(7.25, 6);
    expect(batteryEntry(parsed, keks).kwh).toBe(electricProfile(keks)!.capacityKwh);
    expect(parseElectricStore(null).vehicles).toEqual({});
    expect(parseElectricStore('kaputt').vehicles).toEqual({});
    expect(parseElectricStore('{"vehicles":{"gibtsnicht":{"k":5},"rally":{"k":5}}}').vehicles).toEqual({});
    expect(ELECTRIC_STORAGE_KEY).toBe('fmplays_vollgas_electric_v1');
  });
});

describe('Ladestationen', () => {
  it('drei Stationen verteilt in Stadt, Autobahnrast und Dorf, mit eigenem Namen', () => {
    expect(CHARGING_STATIONS.length).toBe(3);
    expect(new Set(CHARGING_STATIONS.map((s) => s.id)).size).toBe(3);
    expect(new Set(CHARGING_STATIONS.map((s) => s.name)).size).toBe(3);
    for (const st of CHARGING_STATIONS) {
      expect(st.radius).toBeGreaterThan(8);
      expect(st.pricePerKwh).toBeGreaterThan(1);
      expect(st.pricePerKwh).toBeLessThan(3);
      expect(st.kwhPerSec).toBeGreaterThan(2);
      expect(st.access.length).toBeGreaterThanOrEqual(2);
    }
    // Weit voneinander entfernt (nicht alle am selben Ort).
    for (let i = 0; i < CHARGING_STATIONS.length; i += 1) {
      for (let j = i + 1; j < CHARGING_STATIONS.length; j += 1) {
        const a = CHARGING_STATIONS[i]!;
        const b = CHARGING_STATIONS[j]!;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(100);
      }
    }
    // In der Nähe der Station öffnet das Panel, weit weg nicht.
    const st = CHARGING_STATIONS[0]!;
    expect(chargingStationNear(st.x + 1, st.z - 1)?.near).toBe(true);
    expect(chargingStationNear(9999, 9999)?.near).toBe(false);
    expect(chargingStationNear(st.x, st.z)?.name).toBe(st.name);
  });

  it('Laden kostet 20 bis 40 € und dauert einige Sekunden, voll ist voll', () => {
    const keks = getVehicle('keks');
    const cap = electricProfile(keks)!.capacityKwh;
    const st = CHARGING_STATIONS[0]!;
    const empty = chargePlan(keks, 0, st.pricePerKwh, st.kwhPerSec);
    expect(empty.kwh).toBeGreaterThan(0);
    expect(empty.cost).toBeGreaterThanOrEqual(20);
    expect(empty.cost).toBeLessThanOrEqual(40);
    expect(empty.durationSec).toBeGreaterThanOrEqual(2.5);
    expect(empty.durationSec).toBeLessThanOrEqual(12);
    const half = chargePlan(keks, cap / 2, st.pricePerKwh, st.kwhPerSec);
    expect(half.kwh).toBeCloseTo(cap / 2, 0);
    expect(half.cost).toBeGreaterThanOrEqual(20);
    expect(half.cost).toBeLessThanOrEqual(40);
    expect(half.durationSec).toBeGreaterThan(1);
    expect(chargePlan(keks, cap, st.pricePerKwh, st.kwhPerSec)).toEqual({ kwh: 0, cost: 0, durationSec: 0 });
    expect(chargePlan(keks, cap - 0.01, st.pricePerKwh, st.kwhPerSec).kwh).toBe(0);
    const summon = getVehicle('summ');
    const small = chargePlan(summon, 0, 0.54, 6.6);
    expect(small.cost).toBeGreaterThanOrEqual(20);
    expect(small.cost).toBeLessThanOrEqual(40);
    // Nicht sofort voll: mindestens 2,5 Sekunden.
    expect(small.durationSec).toBeGreaterThan(2);
  });
});
