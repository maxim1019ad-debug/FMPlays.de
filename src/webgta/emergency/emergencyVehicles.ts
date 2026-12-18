import { VEHICLE_SPECS, type VehicleSpec } from '../vehicle/vehicleData';

/**
 * Zusätzliche Einsatzfahrzeug-Specs (additiv zur Fahrzeugliste, ohne Autohaus/Showcase zu ändern):
 * - policeMoto (Motorrad-Polizei)
 * - swatVan (SWAT-Van)
 * - ambulance (Krankenwagen, vom Spieler fahrbar)
 * - firetruck (Feuerwehrauto, vom Spieler fahrbar)
 * GLBs sind vorhandene CC0-Modelle aus /assets/webgta/vehicles/grab3d/;
 * ohne GLB baut VehicleRig eine prozedurale Karosserie.
 */
export const POLICE_MOTO_ID = 'policeMoto';
export const SWAT_VAN_ID = 'swatVan';
export const AMBULANCE_ID = 'ambulance';
export const FIRETRUCK_ID = 'firetruck';

const EXTRA_SPECS: Readonly<Record<string, VehicleSpec>> = {
  [POLICE_MOTO_ID]: {
    id: POLICE_MOTO_ID,
    name: 'Polizei-Motorrad',
    classId: 'bike',
    classLabel: 'Polizei-Motorrad',
    profileId: 'superbike',
    glb: '/assets/webgta/vehicles/grab3d/motorcycle.glb',
    bodyColor: 0xf2f4f8,
    length: 2.1,
    halfWidth: 0.42,
    halfLength: 1.05,
    height: 1.15,
    wheelBase: 1.4,
    maxSpeed: 46,
    reverseSpeed: 4,
    accel: 18,
    brake: 22,
    rolling: 1.2,
    drag: 0.02,
    grip: 8.6,
    steering: 1.05,
    driftFactor: 1.05,
    mass: 240,
    maxHealth: 55,
    gearCount: 5,
    engineTone: 1.5,
    hasLightbar: true,
    hasRoofSign: false,
    stats: { speed: 5, acceleration: 5, handling: 4 },
  },
  [SWAT_VAN_ID]: {
    id: SWAT_VAN_ID,
    name: 'SWAT-Van',
    classId: 'suv',
    classLabel: 'SWAT-Van',
    profileId: 'van',
    glb: '/assets/webgta/vehicles/grab3d/1990s-minivan.glb',
    bodyColor: 0x141a24,
    length: 5.6,
    halfWidth: 1.08,
    halfLength: 2.8,
    height: 2.3,
    wheelBase: 3.2,
    maxSpeed: 36,
    reverseSpeed: 8,
    accel: 9.5,
    brake: 20,
    rolling: 1.7,
    drag: 0.024,
    grip: 8.8,
    steering: 0.86,
    driftFactor: 0.9,
    mass: 2800,
    maxHealth: 220,
    gearCount: 5,
    engineTone: 0.72,
    hasLightbar: true,
    hasRoofSign: false,
    stats: { speed: 2, acceleration: 3, handling: 2 },
  },
  [AMBULANCE_ID]: {
    id: AMBULANCE_ID,
    name: 'Krankenwagen',
    classId: 'suv',
    classLabel: 'Krankenwagen',
    profileId: 'van',
    glb: '/assets/webgta/vehicles/grab3d/1990s-minivan.glb',
    bodyColor: 0xf4f6f8,
    length: 5.6,
    halfWidth: 1.08,
    halfLength: 2.8,
    height: 2.34,
    wheelBase: 3.2,
    maxSpeed: 36,
    reverseSpeed: 8,
    accel: 9.5,
    brake: 20,
    rolling: 1.7,
    drag: 0.024,
    grip: 8.8,
    steering: 0.88,
    driftFactor: 0.9,
    mass: 2700,
    maxHealth: 160,
    gearCount: 5,
    engineTone: 0.75,
    hasLightbar: true,
    hasRoofSign: false,
    stats: { speed: 2, acceleration: 3, handling: 2 },
  },
  [FIRETRUCK_ID]: {
    id: FIRETRUCK_ID,
    name: 'Feuerwehrauto',
    classId: 'truck',
    classLabel: 'Feuerwehrauto',
    profileId: 'lkw',
    glb: '/assets/webgta/vehicles/grab3d/delivery-truck.glb',
    bodyColor: 0xc41f1f,
    length: 8.4,
    halfWidth: 1.22,
    halfLength: 4.2,
    height: 3.05,
    wheelBase: 4.4,
    maxSpeed: 30,
    reverseSpeed: 6,
    accel: 7.5,
    brake: 18,
    rolling: 1.9,
    drag: 0.03,
    grip: 8.2,
    steering: 0.72,
    driftFactor: 0.85,
    mass: 9000,
    maxHealth: 300,
    gearCount: 4,
    engineTone: 0.55,
    hasLightbar: true,
    hasRoofSign: false,
    stats: { speed: 1, acceleration: 2, handling: 1 },
  },
};

let registered = false;

/** Registriert die Einsatzfahrzeuge einmalig in der Fahrzeugliste (idempotent). */
export function registerEmergencyVehicles(): void {
  if (registered) return;
  registered = true;
  const table = VEHICLE_SPECS as Record<string, VehicleSpec>;
  for (const key of Object.keys(EXTRA_SPECS)) {
    if (!table[key]) table[key] = EXTRA_SPECS[key]!;
  }
}
