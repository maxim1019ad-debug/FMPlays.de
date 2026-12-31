import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { VOLLGAS_ASSET_BASE } from '../shared/constants.ts';
import {
  DEFAULT_VEHICLE_ID,
  VEHICLES,
  VEHICLE_IDS,
  cycleVehicle,
  formatSpeedKmh,
  formatTopSpeed,
  getVehicle,
  parseMoodId,
  parseVehicleId,
  vehicleModelUrl,
} from './vehicles.ts';

const PUBLIC_DIR = path.resolve(import.meta.dirname, '../../../public');

describe('Fahrzeugauswahl', () => {
  it('hat mindestens ein Auto und ein Motorrad', () => {
    expect(VEHICLES.length).toBeGreaterThanOrEqual(2);
    expect(VEHICLES.some((v) => v.kind === 'car')).toBe(true);
    expect(VEHICLES.some((v) => v.kind === 'motorcycle')).toBe(true);
    expect(VEHICLE_IDS).toEqual(['rally', 'floh', 'motorcycle', 'coupe90', 'bison', 'pfeil', 'keks', 'summ', 'lore', 'brocken', 'vulkan', 'sturm', 'blitz', 'sedan', 'limo', 'suv', 'van']);
    expect(VEHICLES.length).toBe(17);
    expect(VEHICLES.filter((v) => v.vehicleClass === 'Elektro').length).toBe(2);
    expect(VEHICLES.filter((v) => v.kind === 'motorcycle').length).toBe(2);
    expect(new Set(VEHICLES.map((v) => v.id)).size).toBe(VEHICLES.length);
    expect(new Set(VEHICLES.map((v) => v.name)).size).toBe(VEHICLES.length);
  });

  it('benutzt keine echten Fahrzeugmarken', () => {
    const forbidden = [
      'bmw', 'audi', 'volkswagen', 'vw', 'mercedes', 'benz', 'ferrari', 'porsche', 'toyota',
      'honda', 'yamaha', 'suzuki', 'ktm', 'ford', 'tesla', 'dodge', 'chevrolet', 'nissan',
      'subaru', 'mitsubishi', 'mazda', 'fiat', 'renault', 'peugeot', 'lamborghini', 'ducati',
      'harley', 'opel', 'seat', 'skoda', 'volvo', 'jaguar', 'lotus', 'bugatti', 'mclaren',
    ];
    for (const vehicle of VEHICLES) {
      const text = `${vehicle.name} ${vehicle.tagline}`.toLowerCase();
      for (const brand of forbidden) {
        expect(text.includes(brand), `${vehicle.name} enthält ${brand}`).toBe(false);
      }
    }
  });

  it('liefert jedes Fahrzeug und fällt bei Unsinn zurück', () => {
    expect(getVehicle('motorcycle').kind).toBe('motorcycle');
    expect(getVehicle('rally').name).toBe('Gipfel GT');
    expect(getVehicle('coupe90').name).toBe('Seitenwind RS');
    expect(parseVehicleId('coupe90')).toBe('coupe90');
    expect(parseVehicleId('motorcycle')).toBe('motorcycle');
    expect(parseVehicleId('gibtsnicht')).toBe(DEFAULT_VEHICLE_ID);
    expect(parseVehicleId(null)).toBe(DEFAULT_VEHICLE_ID);
    expect(parseVehicleId('', 'motorcycle')).toBe('motorcycle');
  });

  it('wechselt zyklisch vorwärts und rückwärts', () => {
    expect(cycleVehicle('rally', 1)).toBe('floh');
    expect(cycleVehicle('floh', 1)).toBe('motorcycle');
    expect(cycleVehicle('pfeil', 1)).toBe('keks');
    expect(cycleVehicle('rally', -1)).toBe('van');
    expect(cycleVehicle('coupe90', -1)).toBe('motorcycle');
  });

  it('formatiert Tempo und Höchstgeschwindigkeit', () => {
    expect(formatSpeedKmh(0)).toBe(0);
    expect(formatSpeedKmh(10)).toBe(36);
    expect(formatSpeedKmh(-27.7778)).toBe(100);
    expect(formatSpeedKmh(27.9)).toBe(100);
    expect(formatTopSpeed(getVehicle('rally'))).toBe('248 km/h');
    expect(formatTopSpeed(getVehicle('coupe90'))).toBe('284 km/h');
    expect(formatTopSpeed(getVehicle('motorcycle'))).toBe('220 km/h');
  });

  it('liest Tag und Abend aus Text', () => {
    expect(parseMoodId('evening')).toBe('evening');
    expect(parseMoodId('day')).toBe('day');
    expect(parseMoodId('nacht')).toBe('day');
    expect(parseMoodId(undefined)).toBe('day');
  });

  it('alle Modell-Dateien liegen im Repo unter public/vollgas/models', () => {
    for (const vehicle of VEHICLES) {
      expect(vehicle.modelFile.endsWith('.glb')).toBe(true);
      expect(vehicleModelUrl(vehicle)).toBe(`${VOLLGAS_ASSET_BASE}/models/${vehicle.modelFile}`);
      const file = path.join(PUBLIC_DIR, 'vollgas', 'models', vehicle.modelFile);
      expect(existsSync(file), `${file} fehlt`).toBe(true);
      const lod = path.join(PUBLIC_DIR, 'vollgas', 'models', vehicle.lodFile);
      expect(existsSync(lod), `${lod} fehlt`).toBe(true);
      const render = path.join(PUBLIC_DIR, 'vollgas', 'renders', vehicle.renderFile);
      expect(existsSync(render), `${render} fehlt`).toBe(true);
      expect(vehicle.driveLabel).toMatch(/^(Front|Heck|Allrad)$/);
    }
  });
});
