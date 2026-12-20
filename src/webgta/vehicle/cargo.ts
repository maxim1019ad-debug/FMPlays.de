/**
 * Ladung für Pick-ups und Transporter (v8.7): reine Daten/Logik, ohne Three/DOM.
 * Kisten oder Beute werden geladen; in zu schnellen Kurven (oder mit Handbremse,
 * auf nasser/verschneiter Straße) rutscht Ladung hinten runter.
 */

export type CargoKind = 'box' | 'loot';

export interface CargoItem {
  kind: CargoKind;
  /** Masse in kg (beeinflusst Beschleunigung und Bremsweg). */
  mass: number;
}

export interface CargoSpecLike {
  classId?: string;
  category?: string;
  profileId?: string;
  cargoSlots?: number;
}

export const BOX_MASS = 42;
export const LOOT_MASS = 30;

/** Wie viele Plätze ein Fahrzeug für Ladung hat (0 = kein Ladeflächen-Fahrzeug). */
export function cargoCapacity(spec: CargoSpecLike): number {
  if (typeof spec.cargoSlots === 'number' && Number.isFinite(spec.cargoSlots)) {
    return Math.max(0, Math.round(spec.cargoSlots));
  }
  // Pick-ups mit offener Pritsche und Transporter/Vans (nicht Busse).
  if (spec.category === 'pickup') return 5;
  if (spec.classId === 'van' || spec.profileId === 'van') return 4;
  return 0;
}

export function canCarryCargo(spec: CargoSpecLike): boolean {
  return cargoCapacity(spec) > 0;
}

export function cargoItem(kind: CargoKind): CargoItem {
  return { kind, mass: kind === 'loot' ? LOOT_MASS : BOX_MASS };
}

export class VehicleCargo {
  readonly items: CargoItem[] = [];
  /** Massen-Faktor 0.75..1 auf die Fahrleistung (voll beladen träger). */
  massFactor = 1;
  /** Wurde im letzten Schritt Ladung verloren? */
  droppedLastStep = false;
  /** Cooldown nach einem Verlust (s), damit nicht alle Kisten im selben Frame fallen. */
  dropCooldown = 0;

  constructor(private readonly capacity: number) {}

  get count(): number {
    return this.items.length;
  }

  get capacityCount(): number {
    return this.capacity;
  }

  get totalMass(): number {
    let sum = 0;
    for (const item of this.items) sum += item.mass;
    return sum;
  }

  /** Lädt eine Kiste oder Beute. true = hat gepasst. */
  load(kind: CargoKind): boolean {
    if (this.items.length >= this.capacity) return false;
    this.items.push(cargoItem(kind));
    this.updateMass(1);
    return true;
  }

  unloadAll(): number {
    const count = this.items.length;
    this.items.length = 0;
    this.updateMass(1);
    return count;
  }

  clear(): void {
    this.items.length = 0;
    this.massFactor = 1;
    this.droppedLastStep = false;
    this.dropCooldown = 0;
  }

  private updateMass(vehicleMass: number): void {
    const ratio = vehicleMass > 0 ? this.totalMass / (vehicleMass * 3.2) : 0;
    this.massFactor = Math.max(0.75, Math.min(1, 1 - ratio));
  }

  /**
   * Prüft die Querbeschleunigung: zu schnell durch die Kurve → eine Ladung fällt runter.
   * `gripMul` ist der Untergrund-Faktor (nass/Schnee deutlich niedriger).
   * Liefert die Anzahl der verlorenen Teile (0 oder 1).
   */
  step(dt: number, lateralAccel: number, gripMul: number, handbrake: boolean, vehicleMass: number): number {
    this.droppedLastStep = false;
    this.updateMass(vehicleMass);
    if (dt > 0) this.dropCooldown = Math.max(0, this.dropCooldown - dt);
    if (this.items.length === 0 || this.dropCooldown > 0) return 0;
    const grip = Math.max(0.2, Math.min(1, Number.isFinite(gripMul) ? gripMul : 1));
    // Trockener Asphalt hält ~9,5 m/s²; nass/Schnee weniger, Handbremse lockert alles.
    let limit = 9.5 * grip;
    if (handbrake) limit *= 0.55;
    if (Math.abs(lateralAccel) > limit) {
      this.items.pop();
      this.dropCooldown = 0.35;
      this.droppedLastStep = true;
      this.updateMass(vehicleMass);
      return 1;
    }
    return 0;
  }
}
