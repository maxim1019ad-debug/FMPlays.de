/**
 * Vollgas v0.7: Garage und Autohändler (reine Logik, ohne Three.js).
 * Kauf, Geldabzug, Garage-Persistenz und Probefahrt sind hier testbar.
 */
import { VEHICLES, getVehicle, parseVehicleId, type VehicleId } from './vehicles.ts';

export const GARAGE_STORAGE_KEY = 'fmplays_vollgas_garage_v1';
export const STARTER_VEHICLE: VehicleId = 'rally';
/** Dauer einer Probefahrt in Sekunden. */
export const TEST_DRIVE_SECONDS = 45;
/** So lange muss die Probefahrt laufen, bevor die Rückkehr zum Händler sie beendet. */
export const TEST_DRIVE_MIN_SECONDS = 2.5;
/** Ab diesem Abstand zum Hof gilt man als zurück beim Händler. */
export const DEALER_RETURN_RADIUS = 12;

export interface Garage {
  /** Gekaufte Fahrzeuge; das Startfahrzeug ist immer dabei. */
  owned: VehicleId[];
  /** Aktives Fahrzeug (immer in owned). */
  active: VehicleId;
}

export function emptyGarage(): Garage {
  return { owned: [STARTER_VEHICLE], active: STARTER_VEHICLE };
}

/** Liest die Garage aus localStorage-Text; alte oder kaputte Daten fallen auf das Startfahrzeug zurück. */
export function parseGarage(raw: string | null): Garage {
  if (!raw) return emptyGarage();
  try {
    const data = JSON.parse(raw) as { owned?: unknown; active?: unknown };
    const owned: VehicleId[] = [STARTER_VEHICLE];
    if (Array.isArray(data.owned)) {
      for (const entry of data.owned) {
        if (typeof entry !== 'string') continue;
        const id = parseVehicleId(entry, STARTER_VEHICLE);
        if ((getVehicle(id).id === id) && !owned.includes(id)) owned.push(id);
      }
    }
    const activeRaw = typeof data.active === 'string' ? parseVehicleId(data.active, STARTER_VEHICLE) : STARTER_VEHICLE;
    const active = owned.includes(activeRaw) ? activeRaw : STARTER_VEHICLE;
    return { owned, active };
  } catch {
    return emptyGarage();
  }
}

export function serializeGarage(garage: Garage): string {
  return JSON.stringify({ v: 1, owned: garage.owned, active: garage.active });
}

export function ownsVehicle(garage: Garage, id: VehicleId): boolean {
  return id === STARTER_VEHICLE || garage.owned.includes(id);
}

export type BuyResult =
  | { ok: true; garage: Garage; money: number; price: number }
  | { ok: false; reason: 'owned' | 'not-enough-money' | 'not-enough-stars' | 'unknown'; shortfall: number; missingStars: number; price: number };

/** v1.24: Mindeststerne für ein Fahrzeug (0, wenn keine Sperre gilt). */
export function requiredStarsFor(id: VehicleId): number {
  return getVehicle(id).requiredStars ?? 0;
}

/** Kauft ein Fahrzeug, wenn Geld und (falls nötig) Sterne reichen. Das neue Auto wird sofort aktiv. */
export function buyVehicle(garage: Garage, money: number, id: VehicleId, stars = 0): BuyResult {
  const spec = getVehicle(id);
  if (spec.id !== id) return { ok: false, reason: 'unknown', shortfall: 0, missingStars: 0, price: 0 };
  const price = spec.price;
  if (ownsVehicle(garage, id)) return { ok: false, reason: 'owned', shortfall: 0, missingStars: 0, price };
  const funds = Math.max(0, Math.floor(Number.isFinite(money) ? money : 0));
  const starCount = Math.max(0, Math.floor(Number.isFinite(stars) ? stars : 0));
  const requiredStars = spec.requiredStars ?? 0;
  const missingStars = Math.max(0, requiredStars - starCount);
  if (funds < price) {
    return { ok: false, reason: 'not-enough-money', shortfall: price - funds, missingStars, price };
  }
  if (starCount < requiredStars) {
    return { ok: false, reason: 'not-enough-stars', shortfall: 0, missingStars, price };
  }
  return {
    ok: true,
    garage: { owned: [...garage.owned, id], active: id },
    money: funds - price,
    price,
  };
}

/** Wechselt das aktive Fahrzeug, aber nur auf ein Fahrzeug im Besitz. */
export function selectVehicle(garage: Garage, id: VehicleId): Garage {
  if (!ownsVehicle(garage, id)) return garage;
  if (garage.active === id) return garage;
  const owned = garage.owned.includes(id) ? garage.owned : [...garage.owned, id];
  return { owned, active: id };
}

export interface TestDrive {
  vehicleId: VehicleId;
  /** Fahrzeug, auf das nach der Probefahrt zurückgewechselt wird. */
  previous: VehicleId;
  timeLeft: number;
  elapsed: number;
  /** War der Fahrer schon außerhalb des Händlerbereichs? Erst dann zählt Rückkehr. */
  leftDealer: boolean;
}

/** Startet eine Probefahrt (nur für nicht gekaufte Fahrzeuge sinnvoll). */
export function startTestDrive(id: VehicleId, current: VehicleId): TestDrive | null {
  const spec = getVehicle(id);
  if (spec.id !== id) return null;
  return { vehicleId: id, previous: current, timeLeft: TEST_DRIVE_SECONDS, elapsed: 0, leftDealer: false };
}

export interface TestDriveStep {
  test: TestDrive | null;
  done: boolean;
  reason?: 'time' | 'returned';
}

/** Ein Bild der Probefahrt: Zeit läuft, Rückkehr zum Hof oder Ablauf beendet sie. */
export function stepTestDrive(test: TestDrive, dt: number, atDealer: boolean): TestDriveStep {
  const elapsed = test.elapsed + Math.max(0, dt);
  const timeLeft = Math.max(0, test.timeLeft - Math.max(0, dt));
  const leftDealer = test.leftDealer || !atDealer;
  const next: TestDrive = { ...test, elapsed, timeLeft, leftDealer };
  if (timeLeft <= 0) return { test: null, done: true, reason: 'time' };
  if (leftDealer && atDealer && elapsed >= TEST_DRIVE_MIN_SECONDS) return { test: null, done: true, reason: 'returned' };
  return { test: next, done: false };
}

/** Fahrzeuge, die im Händler zum Verkauf stehen (alle 6, auch das Startfahrzeug zur Übersicht). */
export function dealerStock(): VehicleId[] {
  return VEHICLES.map((v) => v.id);
}
