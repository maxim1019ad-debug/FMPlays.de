/**
 * Militärfahrzeuge für Web GTA (v3.4): reine Daten und Logik (ohne Three/DOM, testbar).
 *
 * - Rhino KPz (Kampfpanzer), Falke AH (Kampfhubschrauber), Wolf 4x4 (Militär-Jeep),
 *   Mule LKW (Begleitfahrzeug) als Specs bzw. Flug-Spec.
 * - Waffen: Panzerkanone, Bord-MG, Heli-Raketen (gelenkt), Heli-Bord-MG, Täuschkörper.
 * - Reine Rechenlogik: Turmdrehung, Nachladen/Munition, Explosionsschaden mit Abfall,
 *   Panzerung, Fahndungswärme, Save-Sanitize.
 */
import type { AircraftSpec } from '../airwater/airwaterData';
import type { VehicleSpec } from '../vehicle/vehicleData';
import { starsForHeat } from '../police/wanted';

export type MilitaryGroundId = 'rhino' | 'wolf' | 'mule';
export type MilitaryVehicleId = MilitaryGroundId | 'falkeAH';
export type MilitaryWeaponId = 'tankCannon' | 'jeepMg' | 'heliRockets' | 'heliMg';
export type MilitarySoundId = 'cannon' | 'rocket' | 'mg' | 'flare' | 'reload' | 'track';

/** Fahrzeug-Specs für die bestehende VehicleManager-/Garage-Logik (Panzer, Jeep, LKW). */
export const MILITARY_GROUND_SPECS: Readonly<Record<MilitaryGroundId, VehicleSpec>> = {
  rhino: {
    id: 'rhino',
    profileId: 'tank',
    name: 'Rhino KPz',
    classId: 'military',
    classLabel: 'Kampfpanzer',
    category: 'truck',
    militaryKind: 'tank',
    armor: 0.12,
    glb: '',
    bodyColor: 0x59614a,
    length: 7.6,
    halfWidth: 1.78,
    halfLength: 3.8,
    height: 2.55,
    wheelBase: 4.6,
    maxSpeed: 15,
    reverseSpeed: 5,
    accel: 5.2,
    brake: 14,
    rolling: 2.1,
    drag: 0.038,
    grip: 9.4,
    steering: 0.85,
    driftFactor: 0.3,
    mass: 52000,
    maxHealth: 1600,
    gearCount: 3,
    engineTone: 0.4,
    hasLightbar: false,
    hasRoofSign: false,
    stats: { speed: 1, acceleration: 1, handling: 2 },
    actionHint: 'Turm zeigt aufs Ziel',
  },
  wolf: {
    id: 'wolf',
    profileId: 'offroad',
    name: 'Wolf 4x4',
    classId: 'military',
    classLabel: 'Militär-Jeep',
    category: 'pickup',
    militaryKind: 'jeep',
    armor: 0.45,
    glb: '',
    bodyColor: 0x4d5a3c,
    length: 4.85,
    halfWidth: 1.06,
    halfLength: 2.42,
    height: 2.05,
    wheelBase: 2.95,
    maxSpeed: 44,
    reverseSpeed: 10,
    accel: 17,
    brake: 26,
    rolling: 1.4,
    drag: 0.018,
    grip: 9.3,
    steering: 1,
    driftFactor: 0.95,
    mass: 2600,
    maxHealth: 420,
    gearCount: 5,
    engineTone: 0.72,
    hasLightbar: false,
    hasRoofSign: false,
    stats: { speed: 4, acceleration: 4, handling: 4 },
    seats: 4,
    actionHint: 'Dach-MG',
  },
  mule: {
    id: 'mule',
    profileId: 'lkw',
    name: 'Mule LKW',
    classId: 'military',
    classLabel: 'Militär-LKW',
    category: 'truck',
    militaryKind: 'truck',
    armor: 0.35,
    glb: '',
    bodyColor: 0x4d5a3c,
    length: 7.0,
    halfWidth: 1.3,
    halfLength: 3.5,
    height: 3.2,
    wheelBase: 4.2,
    maxSpeed: 26,
    reverseSpeed: 6,
    accel: 7.2,
    brake: 16,
    rolling: 2,
    drag: 0.03,
    grip: 7.8,
    steering: 0.72,
    driftFactor: 0.6,
    mass: 8200,
    maxHealth: 680,
    gearCount: 5,
    engineTone: 0.55,
    hasLightbar: false,
    hasRoofSign: false,
    stats: { speed: 2, acceleration: 2, handling: 2 },
    seats: 6,
  },
};

/** Kampfhubschrauber "Falke AH" – kompatibel zur vorhandenen Helikopter-Fluglogik. */
export const MILITARY_HELI_SPEC: AircraftSpec = {
  id: 'heli',
  name: 'Falke AH',
  classLabel: 'Kampfhubschrauber',
  kind: 'heli',
  waterCapable: false,
  length: 11.2,
  span: 10.8,
  height: 3.8,
  maxSpeed: 50,
  cruiseSpeed: 30,
  liftOffSpeed: 0,
  stallSpeed: 0,
  accel: 11,
  brake: 8,
  climbRate: 10,
  turnRate: 0.45,
  yawRate: 1.45,
  maxAltitude: 460,
  maxHealth: 520,
  bodyColor: 0x4d5a3c,
};

export interface MilitaryOffer {
  id: MilitaryVehicleId;
  name: string;
  classLabel: string;
  kind: 'ground' | 'air';
  price: number;
  /** Miete für 10 Minuten (Spielzeit). */
  rentPrice: number;
  description: string;
}

export const MILITARY_RENT_SECONDS = 600;

export const MILITARY_OFFERS: readonly MilitaryOffer[] = [
  {
    id: 'wolf',
    name: 'Wolf 4x4',
    classLabel: 'Militär-Jeep',
    kind: 'ground',
    price: 12000,
    rentPrice: 1800,
    description: 'Schnell, robust, Dach-MG mit 150 Schuss',
  },
  {
    id: 'mule',
    name: 'Mule LKW',
    classLabel: 'Militär-LKW',
    kind: 'ground',
    price: 9000,
    rentPrice: 1400,
    description: 'Begleitfahrzeug, viel Panzerung, keine Waffe',
  },
  {
    id: 'rhino',
    name: 'Rhino KPz',
    classLabel: 'Kampfpanzer',
    kind: 'ground',
    price: 45000,
    rentPrice: 6000,
    description: 'Ketten, drehbarer Turm, 24 Granaten, Panzerung',
  },
  {
    id: 'falkeAH',
    name: 'Falke AH',
    classLabel: 'Kampfhubschrauber',
    kind: 'air',
    price: 60000,
    rentPrice: 7500,
    description: 'Raketen mit Zielerfassung, Bord-MG, Täuschkörper',
  },
];

export function getMilitaryOffer(id: string): MilitaryOffer | null {
  return MILITARY_OFFERS.find((offer) => offer.id === id) ?? null;
}

export interface MilitaryWeaponSpec {
  id: MilitaryWeaponId;
  label: string;
  kind: 'cannon' | 'mg' | 'rocket';
  /** Schaden am Einschlagpunkt (bei MG pro Kugel). */
  damage: number;
  /** Explosionsradius in Metern (0 = kein Flächenschaden). */
  blastRadius: number;
  /** Pause zwischen Schüssen bzw. Nachladezeit in Sekunden. */
  reloadSec: number;
  /** Munition pro Ladung/Patronengurt. */
  ammoMax: number;
  /** Schüsse pro Auslösen (MG: Gurt). */
  shotsPerTrigger: number;
  /** Pause zwischen den Schüssen eines Gurtes. */
  burstIntervalSec: number;
  /** Fahndungshitze (0..100) je Schuss/Gurt. */
  heat: number;
  /** Fahndungstext. */
  crimeReason: string;
  /** Reichweite in Metern. */
  range: number;
  /** Rakete: Fluggeschwindigkeit (m/s) und Suchrate (rad/s). */
  projectileSpeed: number;
  homingRate: number;
  lockRange: number;
  lockAngle: number;
}

export const MILITARY_WEAPONS: Readonly<Record<MilitaryWeaponId, MilitaryWeaponSpec>> = {
  tankCannon: {
    id: 'tankCannon',
    label: '120-mm-Kanone',
    kind: 'cannon',
    damage: 190,
    blastRadius: 11,
    reloadSec: 2.8,
    ammoMax: 24,
    shotsPerTrigger: 1,
    burstIntervalSec: 0,
    heat: 26,
    crimeReason: 'Panzerkanone abgefeuert',
    range: 130,
    projectileSpeed: 160,
    homingRate: 0,
    lockRange: 130,
    lockAngle: 0.35,
  },
  jeepMg: {
    id: 'jeepMg',
    label: 'Dach-MG',
    kind: 'mg',
    damage: 16,
    blastRadius: 0,
    reloadSec: 2.4,
    ammoMax: 150,
    shotsPerTrigger: 6,
    burstIntervalSec: 0.085,
    heat: 8,
    crimeReason: 'Militär-MG abgefeuert',
    range: 75,
    projectileSpeed: 180,
    homingRate: 0,
    lockRange: 75,
    lockAngle: 0.6,
  },
  heliRockets: {
    id: 'heliRockets',
    label: 'Lenkraketen',
    kind: 'rocket',
    damage: 165,
    blastRadius: 10,
    reloadSec: 2.2,
    ammoMax: 12,
    shotsPerTrigger: 1,
    burstIntervalSec: 0,
    heat: 22,
    crimeReason: 'Rakete aus Kampfhubschrauber abgefeuert',
    range: 190,
    projectileSpeed: 105,
    homingRate: 2.0,
    lockRange: 150,
    lockAngle: 0.42,
  },
  heliMg: {
    id: 'heliMg',
    label: 'Bord-MG',
    kind: 'mg',
    damage: 11,
    blastRadius: 0,
    reloadSec: 2.0,
    ammoMax: 240,
    shotsPerTrigger: 8,
    burstIntervalSec: 0.07,
    heat: 6,
    crimeReason: 'Bord-MG des Kampfhubschraubers abgefeuert',
    range: 95,
    projectileSpeed: 190,
    homingRate: 0,
    lockRange: 95,
    lockAngle: 0.6,
  },
};

/** Täuschkörper (Flares) gegen Verfolger. */
export const FLARE_CHARGES_MAX = 3;
export const FLARE_COOLDOWN_SEC = 9;
export const FLARE_HEAT_RELIEF = 10;

/** Kurzer Winkel auf (-PI, PI]. */
export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/** Dreht einen Winkel mit begrenzter Geschwindigkeit (rad/s) auf den Zielwinkel zu (kürzester Weg). */
export function rotateTurretToward(current: number, target: number, rateRadPerSec: number, dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(rateRadPerSec) || rateRadPerSec <= 0) return current;
  const diff = normalizeAngle(target - current);
  const step = rateRadPerSec * dt;
  if (Math.abs(diff) <= step) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(diff) * step);
}

/** Lokaler Turmwinkel (relativ zum Rumpf), der auf einen Welt-Zielwinkel zeigt. */
export function turretLocalYaw(hullHeading: number, worldTargetYaw: number): number {
  return normalizeAngle(worldTargetYaw - hullHeading);
}

/** Schaden nach Panzerung: armor = 1 ungepanzert, 0.12 = Panzer (kaum Schaden durch Kugeln). */
export function damageAfterArmor(amount: number, armor: number | undefined): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const factor = armor === undefined || !Number.isFinite(armor) ? 1 : Math.min(1, Math.max(0.02, armor));
  return amount * factor;
}

/** Flächenschaden mit Abfall über den Radius (Zentrum = maximal, Rand = 0). */
export function blastDamageAt(distance: number, radius: number, maxDamage: number): number {
  if (!Number.isFinite(distance) || !Number.isFinite(radius) || radius <= 0) return 0;
  if (distance >= radius) return 0;
  const d = Math.max(0, distance);
  const falloff = Math.pow(1 - d / radius, 1.15);
  return Math.max(0, maxDamage * falloff);
}

/** Fahndungswärme einer Waffe (begrenzt auf 0..100). */
export function wantedHeatForWeapon(weaponId: MilitaryWeaponId, currentHeat: number): number {
  const spec = MILITARY_WEAPONS[weaponId];
  const base = Number.isFinite(currentHeat) ? Math.max(0, currentHeat) : 0;
  return Math.min(100, base + spec.heat);
}

/** Erwartete Sterne (0..5) nach einem Schuss – für HUD/Hinweise und Tests. */
export function wantedStarsAfterShot(currentHeat: number, weaponId: MilitaryWeaponId): number {
  return starsForHeat(wantedHeatForWeapon(weaponId, currentHeat));
}

// ------------------------------------------------------------ Munition / Nachladen

/**
 * Waffenzustand: Munition, Nachladezeit und MG-Gurt.
 * Kein Dauerfeuer: nach jedem Schuss/Gurt läuft ein Nachladen (reloadTimer).
 */
export class WeaponAmmoState {
  readonly spec: MilitaryWeaponSpec;
  ammo: number;
  reloadTimer = 0;
  burstRemaining = 0;
  burstTimer = 0;
  private queuedBursts = 0;

  constructor(spec: MilitaryWeaponSpec, ammo?: number) {
    this.spec = spec;
    this.ammo = Math.max(0, Math.min(spec.ammoMax, ammo ?? spec.ammoMax));
  }

  get reloading(): boolean {
    return this.reloadTimer > 0;
  }

  get reloadProgress(): number {
    if (this.spec.reloadSec <= 0) return 1;
    return this.reloadTimer <= 0 ? 1 : 1 - this.reloadTimer / this.spec.reloadSec;
  }

  /** true, wenn gerade geschossen werden darf (nicht am Nachladen, Munition da). */
  get ready(): boolean {
    return this.reloadTimer <= 0 && this.ammo > 0 && this.burstRemaining === 0;
  }

  /** Auslösen: startet Schuss oder MG-Gurt. */
  trigger(): boolean {
    if (!this.ready) return false;
    this.ammo -= 1;
    if (this.spec.shotsPerTrigger > 1) {
      this.burstRemaining = Math.min(this.spec.shotsPerTrigger - 1, this.ammo);
      this.burstTimer = 0;
      this.queuedBursts = 1;
      // Nachladen beginnt, sobald der Gurt durch ist (siehe step).
      if (this.burstRemaining === 0) this.startReload();
      return true;
    }
    this.startReload();
    return true;
  }

  /** Laufender MG-Gurt: liefert true, wenn in diesem Schritt ein weiterer Schuss fällig ist. */
  stepBurst(dt: number): boolean {
    if (this.burstRemaining <= 0) return false;
    this.burstTimer -= dt;
    if (this.burstTimer > 0) return false;
    this.burstTimer = Math.max(0.001, this.spec.burstIntervalSec);
    if (this.ammo <= 0) {
      this.burstRemaining = 0;
      this.startReload();
      return false;
    }
    this.ammo -= 1;
    this.burstRemaining -= 1;
    if (this.burstRemaining <= 0) this.startReload();
    return true;
  }

  startReload(): void {
    this.reloadTimer = Math.max(0, this.spec.reloadSec);
    this.burstRemaining = 0;
    void this.queuedBursts;
  }

  step(dt: number): void {
    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - Math.max(0, dt));
    }
  }

  /** Am Stützpunkt auffüllen. */
  refill(): void {
    this.ammo = this.spec.ammoMax;
    this.reloadTimer = 0;
    this.burstRemaining = 0;
  }

  /** Nachschub in der Nähe: nur Munition ergänzen (kein Reload-Reset). */
  resupply(): void {
    this.ammo = this.spec.ammoMax;
  }
}

// ------------------------------------------------------------ Save

export interface MilitarySave {
  /** Falke AH gekauft (gilt nicht für Miete). */
  heliOwned: boolean;
  shotsFired: number;
  explosions: number;
  purchases: number;
  rentals: number;
}

export function createDefaultMilitarySave(): MilitarySave {
  return { heliOwned: false, shotsFired: 0, explosions: 0, purchases: 0, rentals: 0 };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function safeCount(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(1e9, Math.round(n)));
}

export function sanitizeMilitarySave(raw: unknown): MilitarySave {
  const source = asRecord(raw);
  return {
    heliOwned: source.heliOwned === true,
    shotsFired: safeCount(source.shotsFired),
    explosions: safeCount(source.explosions),
    purchases: safeCount(source.purchases),
    rentals: safeCount(source.rentals),
  };
}

// ------------------------------------------------------------ Stützpunkt

/** Militaria-Bunker am nördlichen Stadtrand (an der Nord-Süd-Achse x = 240, außerhalb der Ringautobahn). */
export interface MilitaryOutpostDef {
  name: string;
  x: number;
  z: number;
  heading: number;
  heliPadOffsetX: number;
  heliPadOffsetZ: number;
  pads: ReadonlyArray<{ x: number; z: number; heading: number }>;
  interactRadius: number;
  heliEnterRadius: number;
  resupplyRadius: number;
}

export const MILITARY_OUTPOST: MilitaryOutpostDef = {
  name: 'Militaria-Bunker',
  /** Ankerpunkt des Bunkers (Festwert; wird beim Start auf freien Boden gesetzt). */
  x: 268,
  z: -716,
  heading: Math.PI,
  /** Helipad östlich vom Bunker (relativ). */
  heliPadOffsetX: 14,
  heliPadOffsetZ: 4,
  /** Kauf-/Mietplätze für Bodenfahrzeuge (relativ, westlich/südlich). */
  pads: [
    { x: -9, z: 8, heading: Math.PI / 2 },
    { x: -9, z: 15, heading: Math.PI / 2 },
    { x: -9, z: 22, heading: Math.PI / 2 },
  ] as ReadonlyArray<{ x: number; z: number; heading: number }>,
  interactRadius: 7.5,
  heliEnterRadius: 7.5,
  resupplyRadius: 26,
};

export type MilitaryVehicleLookup = {
  ground: Readonly<Record<string, VehicleSpec>>;
  heli: AircraftSpec;
};
