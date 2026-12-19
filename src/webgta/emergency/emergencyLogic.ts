/**
 * Notdienste-Logik (rein rechnerisch, ohne Three/DOM):
 * - Notrufnummern 110 (Polizei) und 112 (Feuerwehr/Krankenwagen)
 * - Brände (Auto, Mülltonne, kleines Gebäude) mit Wasser löschen
 * - Sanitäter versorgen Verletzte, Belohnungen für gefahrene Notdienste
 */

export type EmergencyService = 'police' | 'fire' | 'ambulance';
export type FireKind = 'car' | 'trash' | 'building';
export type EmergencyVehicleKind = 'ambulance' | 'firetruck';

export const EMERGENCY_LABELS: Readonly<Record<EmergencyService, string>> = {
  police: 'Polizei (110)',
  fire: 'Feuerwehr (112)',
  ambulance: 'Krankenwagen (112)',
};

/** Ordnet eine Notrufnummer dem Dienst zu (112 = Feuerwehr/Retten). */
export function serviceForNumber(raw: string): EmergencyService | null {
  const value = String(raw).replace(/[^0-9]/g, '');
  if (value === '110') return 'police';
  if (value === '112') return 'fire';
  return null;
}

export function isValidEmergencyNumber(raw: string): boolean {
  return serviceForNumber(raw) !== null;
}

export interface FireState {
  id: number;
  kind: FireKind;
  x: number;
  y: number;
  z: number;
  health: number;
  maxHealth: number;
  active: boolean;
  age: number;
}

export const FIRE_MAX_HEALTH: Readonly<Record<FireKind, number>> = {
  car: 100,
  trash: 45,
  building: 150,
};

/** Nach dieser Zeit (Sekunden) brennt ein Feuer von selbst aus (verhindert Dauerbrenner). */
export const FIRE_AUTO_BURNOUT_SEC: Readonly<Record<FireKind, number>> = {
  car: 55,
  trash: 32,
  building: 80,
};

/** Wirkungsradius der Feuerwehrleute / des Feuerwehrautos (Meter). */
export const FIRE_SPRAY_RANGE = 14;
/** Löschleistung pro Sekunde (Sanitäter/Feuerwehrmann zu Fuß). */
export const FIRE_SPRAY_POWER = 34;
/** Löschleistung des Feuerwehrautos (Wasserwerfer) pro Sekunde. */
export const FIRETRUCK_SPRAY_POWER = 52;

export function createFire(id: number, kind: FireKind, x: number, y: number, z: number): FireState {
  const max = FIRE_MAX_HEALTH[kind];
  return { id, kind, x, y, z, health: max, maxHealth: max, active: true, age: 0 };
}

/** Ein Tick Feuer: Wasser reduziert die Gesundheit, nach Ablauf der Zeit erlischt es. */
export function stepFire(fire: FireState, dt: number, waterPower = 0): FireState {
  if (!fire.active) return fire;
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
  if (step <= 0) return fire;
  const age = fire.age + step;
  const power = Math.max(0, Number.isFinite(waterPower) ? waterPower : 0);
  const health = Math.max(0, fire.health - power * step);
  const active = health > 0 && age < FIRE_AUTO_BURNOUT_SEC[fire.kind];
  return { ...fire, age, health: active ? health : 0, active };
}

/** Wasserleistung abhängig von der Entfernung zum Brand (0 außerhalb der Reichweite). */
export function waterPowerAt(distance: number, maxPower: number, range = FIRE_SPRAY_RANGE): number {
  if (!Number.isFinite(distance) || distance > range) return 0;
  const falloff = 1 - (Math.max(0, distance) / range) * 0.35;
  return Math.max(0, maxPower * falloff);
}

// ------------------------------------------------------------ Sanitäter

/** Sanitäter heilen in dieser Reichweite (Meter). */
export const PARAMEDIC_RANGE = 2.8;
/** Heilung pro Sekunde am Spieler. */
export const PARAMEDIC_HEAL_RATE = 16;
/** Sanitäter bleiben so lange (Sekunden), wenn kein Patient mehr verletzt ist. */
export const RESPONDER_LINGER_SEC = 22;

export function paramedicHeal(dt: number, range = PARAMEDIC_RANGE): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  void range;
  return PARAMEDIC_HEAL_RATE * Math.min(dt, 0.25);
}

/** Lohnt sich ein Sanitäter-Einsatz noch (Spieler verletzt)? */
export function needsParamedic(health: number, maxHealth = 100): boolean {
  return Number.isFinite(health) && health < maxHealth - 0.5;
}

// ------------------------------------------------------------ Einsätze & Belohnung

export const EMERGENCY_REWARD: Readonly<Record<EmergencyService, number>> = {
  police: 0,
  fire: 450,
  ambulance: 300,
};

/** Cooldown zwischen zwei Notrufen (Sekunden). */
export const DISPATCH_COOLDOWN_SEC = 6;
/** Ab diesem Tempo gilt der Spieler als Fahrer des Einsatzfahrzeugs (m/s, ruhig genug zum Löschen). */
export const EMERGENCY_DRIVE_MAX_SPEED = 6;
/** Radius, in dem das Einsatzfahrzeug am Einsatzort zählt. */
export const EMERGENCY_SCENE_RANGE = 18;

export function canDispatch(now: number, lastDispatchAt: number, cooldown = DISPATCH_COOLDOWN_SEC): boolean {
  return !Number.isFinite(lastDispatchAt) || now - lastDispatchAt >= cooldown;
}

/** Belohnung für einen abgeschlossenen Einsatz (nur wenn der Spieler das Einsatzfahrzeug gefahren hat). */
export function emergencyReward(service: EmergencyService, playerDrove: boolean): number {
  if (!playerDrove) return 0;
  return EMERGENCY_REWARD[service] ?? 0;
}

// ------------------------------------------------------------ Wachen und Anfahrt (ab v4.6)

/** Dienst, der eine Wache/ein Krankenhaus besitzt. */
export type StationService = 'fire' | 'ambulance' | 'police';

export interface EmergencyStation {
  id: string;
  name: string;
  service: StationService;
  x: number;
  z: number;
}

/** Startpunkte der Notdienste (passend zu den POIs in cityPlan.ts). */
export const EMERGENCY_STATIONS: readonly EmergencyStation[] = [
  { id: 'rettungswache', name: 'Rettungswache Lagune', service: 'fire', x: 200, z: 200 },
  { id: 'neon-medical', name: 'Neon Medical Center', service: 'ambulance', x: -280, z: -280 },
  { id: 'revier-1', name: 'Polizeihauptwache Neon Heights', service: 'police', x: -120, z: -120 },
  { id: 'hafenwache', name: 'Polizei Hafenwache', service: 'police', x: -280, z: 200 },
];

/** Tempo des Einsatzfahrzeugs auf der Anfahrt (Meter pro Sekunde). */
export const EMERGENCY_DRIVE_SPEED = 15;
/** Ab diesem Abstand zum Einsatzort gilt das Fahrzeug als angekommen. */
export const EMERGENCY_ARRIVE_RADIUS = 7;

/** Nächstgelegene Wache für einen Dienst (deterministisch, ohne Weltzugriff). */
export function nearestEmergencyStation(service: StationService, x: number, z: number): EmergencyStation {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeZ = Number.isFinite(z) ? z : 0;
  let best: EmergencyStation | null = null;
  let bestDist = Infinity;
  for (const station of EMERGENCY_STATIONS) {
    if (station.service !== service) continue;
    const dist = Math.hypot(station.x - safeX, station.z - safeZ);
    if (dist < bestDist) {
      best = station;
      bestDist = dist;
    }
  }
  return best ?? EMERGENCY_STATIONS[0]!;
}

export interface DrivePose {
  x: number;
  z: number;
  heading: number;
}

/**
 * Ein kinematischer Anfahrtschritt: fährt gerade auf das Ziel zu.
 * Liefert die neue Pose und `arrived`, sobald der Ankunftsradius erreicht ist.
 */
export function stepEmergencyDrive(
  pose: DrivePose,
  target: { x: number; z: number },
  dt: number,
  speed = EMERGENCY_DRIVE_SPEED,
  arriveRadius = EMERGENCY_ARRIVE_RADIUS,
): { x: number; z: number; heading: number; arrived: boolean } {
  const dx = target.x - pose.x;
  const dz = target.z - pose.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= arriveRadius) {
    return { x: pose.x, z: pose.z, heading: pose.heading, arrived: true };
  }
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0) * Math.max(0, speed);
  const travel = Math.min(step, Math.max(0, dist - arriveRadius));
  const heading = Math.atan2(dx, dz);
  if (dist < 1e-6) return { x: pose.x, z: pose.z, heading, arrived: true };
  const nx = pose.x + (dx / dist) * travel;
  const nz = pose.z + (dz / dist) * travel;
  return { x: nx, z: nz, heading, arrived: dist - travel <= arriveRadius + 1e-6 };
}
