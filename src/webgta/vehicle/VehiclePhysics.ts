import { clamp, getVehicleSpec, lerp, moveToward, type VehicleSpec } from './vehicleData';
import {
  BUNNY_HOP_GRAVITY,
  BUNNY_HOP_VY,
  canCoupleTrailer,
  stepBucketLift,
  stepPedalStamina,
  stepTrailerPose,
  twoWheelerLean,
  type TrailerPose,
} from './attachments';
import {
  DEFAULT_PERFORMANCE,
  DEFAULT_TUNING,
  type VehiclePerformance,
  type VehicleTuning,
} from './tuning';
import { resolveVehicleProfile, type VehicleClassProfile } from './vehicleClasses';
import { surfaceAt, surfaceFactors, type SurfaceKind } from './surface';
import { VehicleCargo, cargoCapacity, type CargoKind } from './cargo';
import {
  TIRE_BIT,
  flatTireAccelMul,
  flatTireCount,
  flatTirePull,
  flatTireRollingDrag,
  flatTireTopSpeedMul,
  type TireId,
} from './tires';

/** Einfache achsenparallele Kollisionsbox der Stadt (XZ-Ebene). */
export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface VehicleInputState {
  /** 0..1 Gas */
  throttle: number;
  /** 0..1 Bremse / Rückwärts */
  brake: number;
  /** -1 links .. +1 rechts */
  steer: number;
  handbrake: boolean;
  nitro: boolean;
  /** Radlader: Aktion gehalten = Schaufel hebt, loslassen = senkt. */
  bucketHold?: boolean;
}

/** Umgebung für den Physikschritt (Wetter). */
export interface VehicleStepEnv {
  /** Straßennässe 0..1 (Regen). */
  wetness?: number;
  /** Schneedecke 0..1 (Winter: glattere Straßen, längere Bremswege). */
  snow?: number;
  /** Optionaler fester Untergrund (Tests/Debug); sonst Erkennung an der Position. */
  surface?: SurfaceKind | null;
  /** Bodenhöhe (für Steigung/Steigungsverhalten und Höhe über Grund). */
  groundHeight?: (x: number, z: number) => number;
  /** Feste Steigung (Höhe/Länge, positiv = bergauf) für Tests/Debug. */
  slope?: number;
}

export interface VehicleImpact {
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** Aufprallgeschwindigkeit normal zur Wand in m/s. */
  strength: number;
  damage: number;
}

export const IDLE_INPUT: VehicleInputState = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  nitro: false,
};

const FRONT_CIRCLE_OFFSET_FACTOR = 0.3;
const IMPACT_MIN_SPEED = 2.5;
const IDLE_RPM = 850;
const REDLINE_RPM = 6800;
const SHIFT_TIME = 0.28;

/** Drehmomentkurve über die Drehzahl (0 = Leerlauf, 1 = roter Bereich). */
export function torqueCurve(rpmFraction: number): number {
  const x = clamp(rpmFraction, 0, 1);
  return 0.6 + 1.3 * x - 1.0 * x * x;
}

/**
 * Leichtgewichtige Arcade-Fahrphysik mit realistischeren Anteilen (deterministisch, fester Schritt):
 * - Untergrund je Position (Asphalt, Bordstein, Schotter/Sand, Gras, selten Eis) + Regen-Nässe.
 * - Motor mit Drehmomentkurve, Automatikgetriebe (Schaltpunkte, Schaltpause) und Gang-/Drehzahlanzeige.
 * - ABS (Bremskraft begrenzt, Lenkung bleibt erhalten) und Traktionskontrolle (Antrieb begrenzt).
 * - Quergrip/Drift, Handbremse, tempabhängige Lenkung, Kollision gegen AABB-Boxen.
 */
export class VehiclePhysics {
  readonly spec: VehicleSpec;
  /** Klassenprofil (Masse, Leistung, Grip, Federung, Bremsen, Lenkung, Sound). */
  readonly profile: VehicleClassProfile;

  /** Tuning-Optik/Hupe dieses Fahrzeugs (Standard = Serie). */
  tuning: VehicleTuning = { ...DEFAULT_TUNING };
  /** Aus dem Tuning berechnete Fahrwerte (Standard = alle 1 = Serienverhalten). */
  performance: VehiclePerformance = { ...DEFAULT_PERFORMANCE };

  x = 0;
  z = 0;
  heading = 0;
  vx = 0;
  vz = 0;
  /** Höhe über dem Boden (nur Stunt-Sprünge, sonst 0). */
  y = 0;
  /** Höhe des Geländes unter dem Fahrzeug (Bergstraße/Hügel), für Darstellung/Kamera. */
  groundOffset = 0;
  /** Aktuelle Steigung (Höhe/Länge, positiv = bergauf). */
  slope = 0;
  /** Senkrechte Geschwindigkeit in der Luft (m/s). */
  vy = 0;
  /** true während eines Stunt-Sprungs in der Luft. */
  airborne = false;

  /** Aktueller (geglätteter) Lenkwinkel in Radiant, positiv = rechts. */
  steer = 0;
  health: number;
  nitro = 1;
  destroyed = false;

  // Abgeleitete Werte für Darstellung, Audio und Effekte
  vLong = 0;
  vLat = 0;
  speed = 0;
  slip = 0;
  drifting = false;
  braking = false;
  reversing = false;
  nitroActive = false;
  offRoad = false;
  absActive = false;
  tcActive = false;
  /** Aktueller Gang: -1 = Rückwärts, 1..gearCount = Vorwärtsgang. */
  gear = 1;
  rpm = IDLE_RPM;
  /** true während der kurzen Schaltpause. */
  shifting = false;
  /** Zählt jeden Gangwechsel (für Schaltgeräusch/Events). */
  shiftCount = 0;
  /** Erkannter Untergrund an der aktuellen Position. */
  surface: SurfaceKind = 'asphalt';
  /** Aktueller Quergrip-Faktor des Untergrunds (inkl. Nässe). */
  surfaceGrip = 1;
  /** true, wenn das Auto auf Bordstein/Gehweg fährt. */
  onCurb = false;
  /** Ladung (Pick-up/Transporter): Kisten oder Beute, rutscht in schnellen Kurven raus. */
  readonly cargo: VehicleCargo;
  /** true, wenn im letzten Schritt Ladung verloren ging. */
  cargoDroppedLastStep = false;
  /** 0..1: wie locker der Untergrund ist (Staub, Splitt, Sand). */
  surfaceLoose = 0;
  /** Nässe 0..1, falls kein Env übergeben wird. */
  weatherWetness = 0;
  /** Schneedecke 0..1, falls kein Env übergeben wird. */
  weatherSnow = 0;
  /** Platte Reifen als Bit-Maske (fl=1, fr=2, rl=4, rr=8); 0 = alle heil. */
  tireMask = 0;

  // ------------------------------------------------------------ Neue Fahrzeugarten
  /** Zweirad (Motorrad/Roller/Fahrrad): kippt in Kurven, schmaler. */
  readonly isTwoWheeler: boolean;
  readonly isBicycle: boolean;
  /** Motorrad (Kategorie 'bike'): kippt, enger Wendekreis, Sturz bei Vollbremsung. */
  readonly isMotorcycle: boolean;
  readonly isTrailer: boolean;
  /** true = Motorrad-Fahrer ist gestürzt (Vollbremsung), Fahrzeug liegt kurz am Boden. */
  crashed = false;
  /** Restzeit des Sturzes in Sekunden. */
  crashTimer = 0;
  /** Nur im Sturz-Schritt true (für Benachrichtigung/Effekte). */
  justCrashed = false;
  /** Zeit unter Vollbremsung (für Stoppie/Sturz-Erkennung). */
  stoppieTimer = 0;
  /** Schräglage in Radiant (negativ = rechts), für Rig und Tests. */
  lean = 0;
  /** Fahrrad-Tritt-Ausdauer 0..1. */
  pedalStamina = 1;
  /** true, wenn die Tritt-Ausdauer leer ist und erst regenerieren muss. */
  pedalExhausted = false;
  /** true, wenn in diesem Schritt getreten wird. */
  pedaling = false;
  /** Gabelstapler-Hub 0..1 (weich nachgeführt). */
  lift = 0;
  liftTarget = 0;
  /** Fahrrad: Bunny-Hop gerade in der Luft. */
  bunnyHopActive = false;
  /** Bus: Anzahl aufgenommener Fahrgäste (0..seats). */
  passengers = 0;
  /** Kipplaster-Mulde 0..1 (weich nachgeführt). */
  bedTilt = 0;
  bedTiltTarget = 0;
  /** Bustüren geöffnet. */
  doorsOpen = false;
  /** Sattelzug: Auflieger angekuppelt? */
  trailerCoupled = true;
  /** Position des Aufliegers (auch abgekuppelt). */
  readonly trailerPose: TrailerPose = { x: 0, z: 0, heading: 0 };
  private readonly trailerHalfLength: number;
  /** Meldung für UI/Notification der letzten Sonderfunktion. */
  lastActionMessage = '';

  /** Aufpralle des letzten Schritts (wird nicht neu allokiert). */
  readonly impacts: VehicleImpact[] = [];

  private nitroCooldown = 0;
  private collisionCooldown = 0;
  private shiftTimer = 0;
  private lastAccel = 0;
  /** Leistungsfaktor aus dem aktuellen Schaden (1 = heil). */
  private damagePower = 1;

  constructor(spec: VehicleSpec) {
    this.spec = spec;
    this.profile = resolveVehicleProfile(spec);
    this.health = spec.maxHealth;
    this.cargo = new VehicleCargo(cargoCapacity(spec));
    this.isTwoWheeler = spec.category === 'bike' || spec.category === 'bicycle';
    this.isBicycle = spec.category === 'bicycle';
    this.isMotorcycle = spec.category === 'bike';
    this.isTrailer = spec.category === 'trailer';
    this.trailerHalfLength = spec.trailerSpecId ? getVehicleSpec(spec.trailerSpecId).halfLength : 0;
    this.resetTrailer();
  }

  /** Setzt den Auflieger direkt hinter den Sattelzug. */
  private resetTrailer(): void {
    this.trailerCoupled = true;
    if (!this.spec.trailerSpecId) return;
    const hitchX = this.x - Math.sin(this.heading) * this.spec.halfLength;
    const hitchZ = this.z - Math.cos(this.heading) * this.spec.halfLength;
    this.trailerPose.heading = this.heading;
    this.trailerPose.x = hitchX - Math.sin(this.heading) * this.trailerHalfLength;
    this.trailerPose.z = hitchZ - Math.cos(this.heading) * this.trailerHalfLength;
  }

  reset(x: number, z: number, heading: number): void {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.vx = 0;
    this.vz = 0;
    this.y = 0;
    this.groundOffset = 0;
    this.slope = 0;
    this.vy = 0;
    this.airborne = false;
    this.steer = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.speed = 0;
    this.slip = 0;
    this.drifting = false;
    this.braking = false;
    this.reversing = false;
    this.nitroActive = false;
    this.absActive = false;
    this.tcActive = false;
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.shifting = false;
    this.shiftTimer = 0;
    this.surface = 'asphalt';
    this.surfaceGrip = 1;
    this.onCurb = false;
    this.surfaceLoose = 0;
    this.destroyed = false;
    this.health = this.spec.maxHealth;
    this.tireMask = 0;
    this.nitro = 1;
    this.nitroCooldown = 0;
    this.collisionCooldown = 0;
    this.lastAccel = 0;
    this.lean = 0;
    this.crashed = false;
    this.crashTimer = 0;
    this.justCrashed = false;
    this.stoppieTimer = 0;
    this.pedalStamina = 1;
    this.pedalExhausted = false;
    this.pedaling = false;
    this.lift = 0;
    this.liftTarget = 0;
    this.bunnyHopActive = false;
    this.passengers = 0;
    this.bedTilt = 0;
    this.bedTiltTarget = 0;
    this.doorsOpen = false;
    this.lastActionMessage = '';
    this.cargo.clear();
    this.cargoDroppedLastStep = false;
    this.resetTrailer();
    this.impacts.length = 0;
  }

  /** Motor läuft (bei Totalschaden aus). */
  get engineOn(): boolean {
    return !this.destroyed;
  }

  /** Leistungsfaktor aus dem Schaden: 100 % = 1,0; kurz vor Totalschaden ~0,58. */
  get damagePowerFactor(): number {
    if (this.destroyed) return 0;
    const frac = clamp(this.health / Math.max(1, this.spec.maxHealth), 0, 1);
    return 0.58 + 0.42 * frac;
  }

  /** Sichtbarer Schadensgrad: 0 heil, 1 Kratzer, 2 stark, 3 kritisch (bis Totalschaden). */
  get damageTier(): number {
    if (this.destroyed || this.health <= 0) return 3;
    const frac = this.health / Math.max(1, this.spec.maxHealth);
    if (frac < 0.25) return 3;
    if (frac < 0.5) return 2;
    if (frac < 0.75) return 1;
    return 0;
  }

  /** Lädt Ladung (nur Pick-ups/Transporter mit Ladefläche). true = hat gepasst. */
  loadCargo(kind: CargoKind = 'box'): boolean {
    const loaded = this.cargo.load(kind);
    if (loaded) {
      this.lastActionMessage = `${kind === 'loot' ? 'Beute' : 'Kiste'} geladen (${this.cargo.count}/${this.cargo.capacityCount})`;
    }
    return loaded;
  }

  /** Lädt die ganze Ladung ab. Liefert die Anzahl. */
  unloadCargo(): number {
    const count = this.cargo.unloadAll();
    if (count > 0) this.lastActionMessage = `${count} Ladung abgeladen`;
    return count;
  }

  /** Reparatur (Werkstatt): setzt Schaden, Motor, Reifen und Kratzer zurück. */
  repairTo(health: number): void {
    this.health = clamp(Number.isFinite(health) ? health : this.spec.maxHealth, 1, this.spec.maxHealth);
    this.destroyed = false;
    this.nitroActive = false;
    this.braking = false;
    this.drifting = false;
    this.slip = 0;
    this.absActive = false;
    this.tcActive = false;
    this.crashed = false;
    this.crashTimer = 0;
    this.stoppieTimer = 0;
  }

  /** Abschleppen: richtet ein Wrack notdürftig auf einen Teil seiner Gesundheit her. */
  recoverFromWreck(fraction = 0.35): void {
    const frac = clamp(Number.isFinite(fraction) ? fraction : 0.35, 0.1, 1);
    this.repairTo(Math.max(1, this.spec.maxHealth * frac));
    this.vx = 0;
    this.vz = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.speed = 0;
    this.steer = 0;
    this.gear = 1;
    this.lastActionMessage = 'Abgeschleppt und notdürftig repariert';
  }

  /**
   * Sonderfunktion (Taste X / Touch-Knopf AKTION):
   * Gabel heben/senken, Mulde kippen, Bustüren, Auflieger kuppeln/abkuppeln.
   */
  triggerAction(): boolean {
    const spec = this.spec;
    if (this.destroyed || this.isTrailer) return false;
    // Pick-up/Transporter: Kiste laden (wenn Platz) oder die Ladung abladen.
    if (cargoCapacity(spec) > 0) {
      if (this.cargo.count > 0) {
        this.unloadCargo();
        return true;
      }
      if (this.loadCargo('box')) return true;
      this.lastActionMessage = 'Ladefläche voll';
      return true;
    }
    if (spec.hasBucket) {
      this.lastActionMessage = this.liftTarget > 0.5 ? 'Schaufel senken (loslassen)' : 'Schaufel heben (Aktion halten)';
      return true;
    }
    if (spec.hasLift) {
      this.liftTarget = this.liftTarget > 0.5 ? 0 : 1;
      this.lastActionMessage = this.liftTarget > 0.5 ? 'Gabel hebt' : 'Gabel senkt';
      return true;
    }
    if (spec.hasTipper) {
      this.bedTiltTarget = this.bedTiltTarget > 0.5 ? 0 : 1;
      this.lastActionMessage = this.bedTiltTarget > 0.5 ? 'Mulde kippt hoch' : 'Mulde fährt runter';
      return true;
    }
    if (spec.doorCount && spec.doorCount > 0) {
      this.doorsOpen = !this.doorsOpen;
      this.lastActionMessage = this.doorsOpen ? 'Türen geöffnet' : 'Türen geschlossen';
      return true;
    }
    if (spec.trailerSpecId) {
      if (this.trailerCoupled) {
        this.trailerCoupled = false;
        this.lastActionMessage = 'Auflieger abgekuppelt';
        return true;
      }
      const hitchX = this.x - Math.sin(this.heading) * spec.halfLength;
      const hitchZ = this.z - Math.cos(this.heading) * spec.halfLength;
      if (canCoupleTrailer(this.trailerPose, hitchX, hitchZ)) {
        this.trailerCoupled = true;
        this.lastActionMessage = 'Auflieger angekuppelt';
        return true;
      }
      this.lastActionMessage = 'Zu weit weg zum Ankuppeln';
      return false;
    }
    return false;
  }

  /** Hilfstext für die Sonderfunktion (leer = keine). */
  get actionHint(): string {
    return this.spec.actionHint ?? '';
  }

  /** Fahrrad-Bunny-Hop: kurzer Absprung am Boden (nur Fahrräder). */
  hop(): boolean {
    if (!this.isBicycle || this.destroyed || this.bunnyHopActive || this.y > 0.02) return false;
    this.bunnyHopActive = true;
    this.airborne = true;
    this.vy = BUNNY_HOP_VY;
    return true;
  }

  /** Bus: nimmt einen Fahrgast auf, wenn Plätze frei sind. */
  boardPassenger(): boolean {
    const seats = this.spec.seats ?? 0;
    if (seats <= 0 || this.passengers >= seats) return false;
    this.passengers += 1;
    return true;
  }

  /** Beschleunigung (m/s²) für die visuelle Nickbewegung der Karosserie. */
  get longitudinalAccel(): number {
    return this.lastAccel;
  }

  /** Schießt einen Reifen platt. true = war vorher noch heil. */
  punctureTire(tire: TireId): boolean {
    const bit = TIRE_BIT[tire];
    if ((this.tireMask & bit) !== 0) return false;
    this.tireMask |= bit;
    return true;
  }

  isTireFlat(tire: TireId): boolean {
    return (this.tireMask & TIRE_BIT[tire]) !== 0;
  }

  /** Repariert alle Reifen (Werkstatt oder Ersatzreifen). */
  repairTires(): void {
    this.tireMask = 0;
  }

  get flatTireCount(): number {
    return flatTireCount(this.tireMask);
  }

  step(
    dt: number,
    input: VehicleInputState,
    colliders: readonly ColliderBox[],
    env?: VehicleStepEnv,
  ): void {
    this.impacts.length = 0;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const spec = this.spec;
    const profile = this.profile;
    const safeDt = clamp(dt, 0.0001, 0.05);
    const perf = this.performance;

    // ---------------------------------------------------------- Untergrund / Wetter
    const wetness = clamp(
      Number.isFinite(env?.wetness) ? (env!.wetness as number) : this.weatherWetness,
      0,
      1,
    );
    const snow = clamp(
      Number.isFinite(env?.snow) ? (env!.snow as number) : this.weatherSnow,
      0,
      1,
    );
    const forced = env?.surface ?? null;
    const sample = forced
      ? { kind: forced, ...surfaceFactors(forced, wetness, snow) }
      : surfaceAt(this.x, this.z, wetness, snow);
    this.surface = sample.kind;
    this.surfaceGrip = sample.gripMul;
    this.onCurb = sample.bump;
    this.surfaceLoose = sample.loose;
    this.offRoad = sample.kind !== 'asphalt' && sample.kind !== 'curb';
    // Offroader/SUV greifen auf Schotter/Sand/Gras deutlich besser.
    const offRoadBonus =
      sample.kind === 'gravel' || sample.kind === 'grass' ? profile.offRoadGrip : 1;
    const gripSurface = sample.gripMul * offRoadBonus;
    const tractionSurface = sample.tractionMul * (sample.kind === 'gravel' || sample.kind === 'grass' ? Math.sqrt(offRoadBonus) : 1);

    // Schaden: Leistungsverlust bei beschädigtem Fahrzeug, Motor aus bei Totalschaden.
    this.damagePower = this.damagePowerFactor;
    const damageFrac = this.destroyed ? 0 : clamp(this.health / Math.max(1, spec.maxHealth), 0, 1);
    const cargoMul = this.cargo.massFactor;

    // Plattfuß: weniger Topspeed, weniger Antrieb, mehr Rollwiderstand und Seitenzug.
    const flatMask = this.tireMask & 15;
    const flatCount = flatTireCount(flatMask);
    const flatPull = flatTirePull(flatMask);
    const effMaxSpeed =
      spec.maxSpeed * perf.topSpeedMul * profile.topSpeedMul * sample.topSpeedMul * flatTireTopSpeedMul(flatMask) * this.damagePower * cargoMul;
    const nitroThrust = 1.8 * perf.nitroThrustMul;
    const nitroTop = 1.14 * perf.nitroTopMul;

    let throttle = this.destroyed ? 0 : clamp(input.throttle, 0, 1);
    if (this.isBicycle) {
      const pedalState = { stamina: this.pedalStamina, exhausted: this.pedalExhausted };
      const pedal = stepPedalStamina(pedalState, safeDt, throttle);
      this.pedalStamina = pedalState.stamina;
      this.pedalExhausted = pedalState.exhausted;
      this.pedaling = pedal.pedaling;
      if (pedal.justExhausted) this.lastActionMessage = 'Außer Puste – kurz rollen lassen';
      throttle *= pedal.powerScale;
    } else {
      this.pedaling = false;
    }
    this.justCrashed = false;
    if (this.crashed) {
      this.crashTimer -= safeDt;
      if (this.crashTimer <= 0) {
        this.crashed = false;
        this.crashTimer = 0;
        this.stoppieTimer = 0;
      }
    }
    let brake = this.destroyed ? 0 : clamp(input.brake, 0, 1);
    let steerInput = this.destroyed ? 0 : clamp(input.steer, -1, 1);
    let handbrake = !this.destroyed && input.handbrake;
    if (this.crashed) {
      throttle = 0;
      brake = 0;
      steerInput = 0;
      handbrake = false;
    }

    if (this.collisionCooldown > 0) this.collisionCooldown -= safeDt;
    if (this.nitroCooldown > 0) this.nitroCooldown -= safeDt;

    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    // Steigung aus Bodenhöhe vor/hinter dem Fahrzeug (positive Steigung = bergauf).
    let slope = Number.isFinite(env?.slope) ? clamp(env!.slope as number, -0.4, 0.4) : 0;
    if (env?.groundHeight && !Number.isFinite(env.slope)) {
      const hAhead = env.groundHeight(this.x + sinH * 2.2, this.z + cosH * 2.2);
      const hBehind = env.groundHeight(this.x - sinH * 2.2, this.z - cosH * 2.2);
      if (Number.isFinite(hAhead) && Number.isFinite(hBehind)) slope = clamp((hAhead - hBehind) / 4.4, -0.4, 0.4);
    }
    this.slope = slope;
    if (env?.groundHeight) {
      const ground = env.groundHeight(this.x, this.z);
      this.groundOffset = Number.isFinite(ground) ? ground : 0;
    } else {
      this.groundOffset = 0;
    }
    // Vorwärts = +Z bei heading 0, rechts = -X.
    let vLong = this.vx * sinH + this.vz * cosH;
    let vLat = this.vx * -cosH + this.vz * sinH;
    const absLong = Math.abs(vLong);

    // Motorrad: Vollbremsung bei Tempo kann zum Sturz über das Vorderrad führen (Stoppie).
    if (this.isMotorcycle && !this.crashed && !this.destroyed) {
      if (brake >= 0.85 && vLong > 16) {
        this.stoppieTimer += safeDt;
        if (this.stoppieTimer >= 0.35) {
          this.crashed = true;
          this.crashTimer = 1.6;
          this.stoppieTimer = 0;
          this.justCrashed = true;
          this.health = Math.max(1, this.health - 12);
          vLong *= 0.4;
          vLat = 0;
          this.lastActionMessage = 'Sturz bei Vollbremsung';
          brake = 0;
          steerInput = 0;
        }
      } else {
        this.stoppieTimer = 0;
      }
    }

    // ---------------------------------------------------------- Lenkung (tempabhängig)
    const speedFrac = clamp(absLong / effMaxSpeed, 0, 1);
    // Motorrad: enger Wendekreis durch extra Lenkeinschlag.
    const steerFactor = spec.steering * perf.steerMul * profile.steerMul * (this.isMotorcycle ? 1.22 : 1);
    const maxSteer = lerp(0.58, 0.13, Math.pow(speedFrac, 0.65)) * steerFactor;
    const targetSteer = steerInput * maxSteer;
    // v8.7: weicheres Einlenken (Lenkung folgt sanft statt ruckartig).
    const steerRate = lerp(3.4, 1.7, speedFrac) * (0.85 + 0.15 * profile.steerMul);
    this.steer = moveToward(this.steer, targetSteer, steerRate * safeDt);
    if (steerInput === 0) {
      this.steer = moveToward(this.steer, 0, steerRate * 1.35 * safeDt);
    }

    // ---------------------------------------------------------- Nitro
    const wantNitro = !this.destroyed && input.nitro && this.nitro > 0.02 && vLong > 1 && this.nitroCooldown <= 0;
    this.nitroActive = wantNitro;
    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - 0.26 * perf.nitroDrainMul * safeDt);
      if (this.nitro <= 0) {
        this.nitroActive = false;
        this.nitroCooldown = 1.2 * perf.nitroCooldownMul;
      }
    } else {
      this.nitro = Math.min(1, this.nitro + 0.055 * perf.nitroRegenMul * safeDt);
    }

    // ---------------------------------------------------------- Automatikgetriebe
    const gearInfo = this.updateGear(safeDt, absLong, effMaxSpeed, throttle);
    const torque = gearInfo.shifting ? 0.35 : torqueCurve(gearInfo.rpmFrac);

    // ---------------------------------------------------------- Längsrichtung
    // Steigung: bergauf weniger Spitze und zusätzliche Hangabtriebskraft, bergab mehr Schub.
    const uphill = Math.max(0, slope);
    const slopeTopMul = 1 - Math.min(0.45, uphill * 1.8);
    const topSpeed = effMaxSpeed * (this.nitroActive ? nitroTop : 1) * slopeTopMul;
    // ABS: Bremskraft wird auf die Haftgrenze begrenzt, das Auto bleibt lenkbar.
    // v8.7: kräftigeres Bremsen (besser spürbar), Schaden senkt die Bremsleistung leicht.
    const absLimit = 13.5 * perf.brakeMul * profile.brakeMul * sample.tractionMul;
    const brakeFull =
      spec.brake * perf.brakeMul * profile.brakeMul * (0.72 + 0.28 * sample.tractionMul) * (flatCount > 0 ? 0.8 : 1) *
      (0.7 + 0.3 * damageFrac) * cargoMul;
    const brakePower = Math.min(brakeFull, absLimit * 1.05);
    let accel = 0;
    let absActive = false;
    let tcActive = false;
    this.braking = false;
    this.reversing = false;

    // Traktionsgrenze für den Antrieb (TC begrenzt Durchdrehen auf losem Boden/Nässe).
    let tractionLimit =
      spec.accel * perf.accelMul * profile.powerMul * tractionSurface * this.damagePower * cargoMul *
      (this.nitroActive ? 1.7 : 1.12);
    if (Math.abs(vLat) > 2.5) {
      tractionLimit *= clamp(1 - Math.abs(vLat) / 22, 0.45, 1);
    }

    if (throttle > 0) {
      if (vLong < -0.6) {
        // Bremsassistenz beim Rollen rückwärts.
        accel += Math.min(brakeFull, absLimit) * throttle;
        this.braking = true;
      } else {
        const power =
          spec.accel * perf.accelMul * profile.powerMul * (this.nitroActive ? nitroThrust : 1) * flatTireAccelMul(flatMask) *
          this.damagePower * cargoMul;
        const curve = Math.max(0, 1 - Math.max(vLong, 0) / topSpeed);
        const wantAccel = power * throttle * torque * (0.32 + 0.68 * curve);
        if (wantAccel > tractionLimit && throttle > 0.05) {
          tcActive = true;
          accel += tractionLimit;
        } else {
          accel += wantAccel;
        }
      }
    }
    if (brake > 0) {
      if (vLong > 0.6) {
        // Bremsassistenz: kräftig verzögern, kein sofortiges Umkehren.
        accel -= brakePower * brake;
        this.braking = true;
        if (spec.brake * perf.brakeMul * profile.brakeMul * brake > absLimit * 1.05 && vLong > 2) {
          absActive = true;
        }
      } else {
        this.reversing = true;
        const reverseFrac = clamp(Math.abs(Math.min(vLong, 0)) / spec.reverseSpeed, 0, 1);
        const wantRev =
          spec.accel * perf.accelMul * profile.powerMul * 0.55 * brake * (1 - reverseFrac) * torque * this.damagePower * cargoMul;
        const revLimit = spec.accel * perf.accelMul * profile.powerMul * tractionSurface * 1.12 * this.damagePower * cargoMul;
        accel -= Math.min(wantRev, revLimit);
        if (wantRev > revLimit && brake > 0.05) tcActive = true;
      }
    }
    if (handbrake) {
      // Handbremse bremst nur leicht, damit der Drift auf nasser/verschneiter Straße trägt.
      accel -= Math.sign(vLong) * brakeFull * 0.16;
      if (vLong > 0.6) this.braking = true;
    }
    // Schwerkraft entlang der Steigung (bergauf bremsen, bergab beschleunigen).
    if (Math.abs(slope) > 0.001) {
      accel -= 9.81 * slope * 1.55;
    }

    // Rollwiderstand (untergrundabhängig) bremst bis auf 0, plus geschwindigkeitsabhängige Dämpfung.
    const prevLong = vLong;
    let nextLong = vLong + accel * safeDt;
    // Platte Reifen rollen deutlich schwerer.
    if (flatCount > 0 && Math.abs(nextLong) > 0.15) {
      nextLong = moveToward(nextLong, 0, flatTireRollingDrag(flatMask) * safeDt);
    }
    const dragLoss = spec.drag * Math.abs(nextLong) * safeDt;
    if (throttle === 0 && brake === 0) {
      nextLong = moveToward(
        nextLong,
        0,
        (spec.rolling * sample.rollingMul + spec.drag * Math.abs(nextLong)) * safeDt,
      );
    } else {
      nextLong = moveToward(nextLong, 0, dragLoss);
    }
    // Sauberer Rückwärtsgang: erst ganz zum Stehen kommen, dann erst rückwärts rollen.
    if (prevLong > 0.05 && nextLong < 0) nextLong = 0;
    if (prevLong < -0.05 && nextLong > 0 && throttle === 0) nextLong = 0;
    if (this.crashed) {
      // Gestürztes Motorrad rutscht aus und steht schnell.
      nextLong = moveToward(Math.max(0, nextLong), 0, 18 * safeDt);
      this.braking = false;
      this.reversing = false;
    }
    if (handbrake && throttle === 0 && ((prevLong > 0 && nextLong < 0) || (prevLong < 0 && nextLong > 0))) {
      nextLong = 0;
    }
    const slopeMax = effMaxSpeed * (this.nitroActive ? Math.max(1.16, nitroTop) : 1.16) * slopeTopMul;
    nextLong = clamp(
      nextLong,
      -spec.reverseSpeed * (0.7 + 0.3 * sample.tractionMul),
      slopeMax,
    );
    this.lastAccel = (nextLong - vLong) / safeDt;
    vLong = nextLong;
    this.absActive = absActive;
    this.tcActive = tcActive;

    // ---------------------------------------------------------- Querrichtung / Drift
    const gripNow = clamp(gripSurface, 0.2, 1);
    const lowGrip = 1 - gripNow;
    let gripRate = spec.grip * perf.gripMul * profile.gripMul * gripSurface;
    // Handbremse: auf trockener Straße bleibt etwas Grip, auf nassem/schneebedecktem Belag bricht das Heck deutlich leichter aus.
    if (handbrake) gripRate *= Math.max(0.06, 0.34 - 0.26 * lowGrip);
    // Bei sehr niedrigem Tempo stabilisieren (kein Rutschen im Stand).
    if (absLong < 1.2) gripRate = Math.max(gripRate, spec.grip * perf.gripMul * profile.gripMul * 3);
    vLat *= Math.exp(-gripRate * safeDt);
    // Plattfuß zieht das Auto zur Seite (rechte Reifen platt → nach rechts).
    if (flatCount > 0 && flatPull !== 0 && absLong > 1.2) {
      const pullDir = vLong >= 0 ? 1 : -1;
      vLat += flatPull * 1.9 * pullDir * safeDt;
    }
    vLat = clamp(vLat, -26, 26);

    // ---------------------------------------------------------- Gieren
    const driftFactor = spec.driftFactor * (0.6 + 0.4 * profile.driftFactor);
    let yawRate = 0;
    if (absLong > 0.45) {
      let yawGain = 1;
      if (handbrake && absLong > 3) {
        // Handbremse: auf nasser/verschneiter Straße dreht das Heck deutlich stärker aus.
        yawGain = (1.4 + 1.4 * lowGrip) * driftFactor;
      } else {
        yawGain = 1 + clamp(Math.abs(vLat) / 26, 0, 0.3) * (driftFactor - 1);
      }
      // Auf glattem Grund (Eis/Nässe) folgt das Auto dem Lenkrad träger.
      const surfaceSteer = 0.55 + 0.45 * gripNow;
      yawRate = -(vLong / spec.wheelBase) * Math.tan(this.steer) * yawGain * surfaceSteer;
      const motoYaw = this.isMotorcycle ? 1.5 : 1;
      const maxYaw = handbrake
        ? 2.4
        : clamp((13.5 * perf.steerMul * profile.steerMul * surfaceSteer * motoYaw) / Math.max(absLong, 1), 0, 2.4 * perf.steerMul * profile.steerMul * motoYaw);
      yawRate = clamp(yawRate, -maxYaw, maxYaw);
    }
    // Einseitig platte Reifen ziehen auch die Fahrtrichtung schief.
    if (flatCount > 0 && flatPull !== 0 && absLong > 1.2) {
      const pullDir = vLong >= 0 ? 1 : -1;
      yawRate += -flatPull * 0.24 * pullDir * clamp(absLong / 12, 0, 1);
    }
    this.heading += yawRate * safeDt;
    if (this.heading > Math.PI) this.heading -= Math.PI * 2;
    if (this.heading < -Math.PI) this.heading += Math.PI * 2;

    // Ladung: zu viel Querbeschleunigung in der Kurve → eine Kiste/Beute rutscht raus.
    const lateralAccel = Math.abs(vLong * yawRate) + Math.abs(this.vLat) * 0.5;
    this.cargo.step(safeDt, lateralAccel, gripSurface, handbrake, spec.mass);
    this.cargoDroppedLastStep = this.cargo.droppedLastStep;
    if (this.cargoDroppedLastStep) {
      this.lastActionMessage = 'Ladung verrutscht – zu schnell durch die Kurve!';
    }

    // Zweirad: Schräglage in Kurven (weich nachgeführt); gestürzt liegt es am Boden.
    if (this.isTwoWheeler) {
      const maxLean = this.isBicycle
        ? 0.2
        : this.spec.bikeStyle === 'superbike'
          ? 0.46
          : this.spec.bikeStyle === 'upright'
            ? 0.42
            : this.spec.bikeStyle === 'scooter'
              ? 0.28
              : 0.36;
      const speedRef = this.isBicycle ? 4 : 7;
      const targetLean = this.crashed ? 1.15 : twoWheelerLean(this.steer, Math.abs(vLong), maxLean, speedRef);
      this.lean += (targetLean - this.lean) * (1 - Math.exp(-safeDt * (this.crashed ? 10 : 8)));
    } else {
      this.lean = 0;
    }

    // Weltgeschwindigkeit mit der ALTEN Blickrichtung zusammensetzen: die Drehung des
    // Fahrzeugs erzeugt dadurch Quergeschwindigkeit (vLat), die der Grip abbaut → Drift.
    this.vx = sinH * vLong + -cosH * vLat;
    this.vz = cosH * vLong + sinH * vLat;
    const nSin = Math.sin(this.heading);
    const nCos = Math.cos(this.heading);

    // Geschwindigkeitsbegrenzung (Sicherheitsnetz).
    const maxAllowed = effMaxSpeed * Math.max(1.2, nitroTop);
    const speedSq = this.vx * this.vx + this.vz * this.vz;
    if (speedSq > maxAllowed * maxAllowed) {
      const scale = maxAllowed / Math.sqrt(speedSq);
      this.vx *= scale;
      this.vz *= scale;
    }

    // ---------------------------------------------------------- Position + Kollision
    this.x += this.vx * safeDt;
    this.z += this.vz * safeDt;
    this.resolveCollisions(colliders);
    if (env?.groundHeight) {
      const ground = env.groundHeight(this.x, this.z);
      this.groundOffset = Number.isFinite(ground) ? ground : 0;
    }

    // Auflieger folgt der Sattelkupplung; Gabel/Mulde fahren weich zum Ziel.
    if (spec.trailerSpecId && this.trailerCoupled) {
      const hitchX = this.x - Math.sin(this.heading) * spec.halfLength;
      const hitchZ = this.z - Math.cos(this.heading) * spec.halfLength;
      stepTrailerPose(this.trailerPose, hitchX, hitchZ, this.trailerHalfLength);
    }
    if (spec.hasLift) this.lift = moveToward(this.lift, this.liftTarget, 0.45 * safeDt);
    if (spec.hasBucket) {
      this.lift = stepBucketLift(this.lift, safeDt, input.bucketHold === true && !this.destroyed);
      this.liftTarget = this.lift > 0.001 ? 1 : 0;
    }
    if (spec.hasTipper) this.bedTilt = moveToward(this.bedTilt, this.bedTiltTarget, 0.5 * safeDt);
    // Fahrrad-Bunny-Hop: senkrechte Bewegung in der Luft, dann Landung.
    if (this.bunnyHopActive) {
      this.y += this.vy * safeDt;
      this.vy -= BUNNY_HOP_GRAVITY * safeDt;
      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.airborne = false;
        this.bunnyHopActive = false;
      }
    }

    // ---------------------------------------------------------- Abgeleitete Werte
    this.vLong = this.vx * nSin + this.vz * nCos;
    this.vLat = this.vx * -nCos + this.vz * nSin;
    this.speed = Math.hypot(this.vx, this.vz);
    const lateralSlip = clamp(Math.abs(this.vLat) / 8, 0, 1);
    const handbrakeSlip = handbrake && this.speed > 4 ? 0.4 : 0;
    // Kräftiges Bremsen erzeugt hörbares Reifenquietschen (spürbares Bremsen).
    const brakeSlip = this.braking && Math.abs(vLong) > 4 ? clamp(brake * 0.55 * clamp(Math.abs(vLong) / 16, 0.25, 1), 0, 0.55) : 0;
    const looseSlip = sample.loose * clamp(this.speed / 25, 0, 0.25);
    this.slip = clamp(lateralSlip + handbrakeSlip + brakeSlip + looseSlip, 0, 1);
    this.drifting =
      !this.destroyed && this.speed > 4.5 && (Math.abs(this.vLat) > 1.6 || (handbrake && this.speed > 5) || (this.braking && this.speed > 8 && Math.abs(this.vLat) > 0.8));

    // Gang/Drehzahl nach der Bewegung nachführen (Anzeige/Audio).
    this.updateGearRpmOnly(this.speed, effMaxSpeed, throttle);
  }

  /** Gangwechsel mit Hysterese; liefert Drehzahlanteil und Schaltpause für das Drehmoment. */
  private updateGear(
    dt: number,
    speed: number,
    topSpeed: number,
    throttle: number,
  ): { rpmFrac: number; shifting: boolean } {
    const gearCount = Math.max(1, Math.round(this.spec.gearCount));
    let shifting = false;
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      shifting = true;
    }
    const ratio = clamp(speed / Math.max(1, topSpeed), 0, 1.25);
    let targetGear = this.gear;
    if (this.vLong < -0.2) {
      targetGear = -1;
    } else if (this.gear < 1) {
      targetGear = 1;
    } else if (this.shiftTimer <= 0) {
      if (ratio * gearCount >= this.gear) {
        // Schaltpunkt hoch: Ende des aktuellen Gangbands.
        if (this.gear < gearCount) targetGear = this.gear + 1;
      } else {
        const downThreshold = (this.gear - 1) / gearCount - 0.05;
        if (this.gear > 1 && ratio < downThreshold) targetGear = this.gear - 1;
      }
    }
    if (targetGear !== this.gear) {
      this.gear = targetGear;
      this.shiftCount += 1;
      this.shiftTimer = SHIFT_TIME * (this.performance.shiftTimeMul ?? 1);
      shifting = true;
    }
    this.shifting = shifting;
    const rpmFrac = this.rpmFraction(ratio, gearCount, speed);
    const targetRpm = IDLE_RPM + rpmFrac * (REDLINE_RPM - IDLE_RPM) * 0.92 + clamp(throttle, 0, 1) * 220;
    this.rpm = lerp(this.rpm, targetRpm, 1 - Math.exp(-dt * 14));
    return { rpmFrac, shifting };
  }

  private updateGearRpmOnly(speed: number, topSpeed: number, throttle: number): void {
    const gearCount = Math.max(1, Math.round(this.spec.gearCount));
    const ratio = clamp(speed / Math.max(1, topSpeed), 0, 1.25);
    const rpmFrac = this.rpmFraction(ratio, gearCount, speed);
    const targetRpm = IDLE_RPM + rpmFrac * (REDLINE_RPM - IDLE_RPM) * 0.92 + clamp(throttle, 0, 1) * 220;
    this.rpm = lerp(this.rpm, targetRpm, 0.22);
  }

  private rpmFraction(ratio: number, gearCount: number, speed: number): number {
    if (this.gear <= 0) {
      return clamp(speed / Math.max(1, this.spec.reverseSpeed), 0, 1) * 0.8;
    }
    const lo = (this.gear - 1) / gearCount;
    const hi = this.gear / gearCount;
    return clamp((ratio - lo) / Math.max(0.01, hi - lo), 0, 1);
  }

  /** Schaden von außen (z. B. Waffen). Löst bei 0 HP die Explosion aus. */
  applyDamage(amount: number): void {
    if (this.destroyed || !Number.isFinite(amount) || amount <= 0) return;
    // Panzerung (z. B. Panzer 0.12): normale Kugeln/Aufpralle richten kaum Schaden an.
    const armor = this.spec.armor;
    const effective = armor === undefined ? amount : amount * Math.min(1, Math.max(0.02, armor));
    this.health = Math.max(0, this.health - effective);
    if (this.health <= 0) {
      this.detonate();
    }
  }

  private detonate(): void {
    this.destroyed = true;
    this.nitroActive = false;
    this.braking = false;
    this.drifting = false;
    this.slip = 0;
    this.absActive = false;
    this.tcActive = false;
    this.vx *= 0.15;
    this.vz *= 0.15;
  }

  private resolveCollisions(colliders: readonly ColliderBox[]): void {
    if (colliders.length === 0) return;
    const spec = this.spec;
    const radius = spec.halfWidth + 0.18;
    const offset = spec.wheelBase * FRONT_CIRCLE_OFFSET_FACTOR;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);

    // Drei Kollisionskreise (vorne, Mitte, hinten): mit nur zwei Kreisen blieben dünne
    // Pfosten/Laternen zwischen den Kreisen „hängen“ und das Auto war rückwärts festgefahren.
    for (let c = -1; c <= 1; c += 1) {
      for (let i = 0; i < colliders.length; i += 1) {
        // Kreiszentrum jeweils aus der AKTUELLEN Position berechnen: sonst würden mehrere
        // Kreise desselben Fahrzeugs denselben Box-Überlapp mit veralteten Koordinaten
        // mehrfach vollständig hinausschieben (Auto wird über die Box katapultiert).
        const cx = this.x + fx * offset * c;
        const cz = this.z + fz * offset * c;
        const box = colliders[i]!;
        if (cx + radius < box.minX || cx - radius > box.maxX || cz + radius < box.minZ || cz - radius > box.maxZ) {
          continue;
        }
        // Nächster Punkt auf der Box zum Kreiszentrum.
        const nearestX = clamp(cx, box.minX, box.maxX);
        const nearestZ = clamp(cz, box.minZ, box.maxZ);
        const dx = cx - nearestX;
        const dz = cz - nearestZ;
        const dist = Math.hypot(dx, dz);
        let nx: number;
        let nz: number;
        let penetration: number;
        if (dist < 0.0001) {
          // Kreiszentrum liegt in der Box: über die kleinste Seite hinausdrücken.
          const left = cx - box.minX;
          const right = box.maxX - cx;
          const top = cz - box.minZ;
          const bottom = box.maxZ - cz;
          const min = Math.min(left, right, top, bottom);
          if (min === left) {
            nx = -1;
            nz = 0;
            penetration = left + radius;
          } else if (min === right) {
            nx = 1;
            nz = 0;
            penetration = right + radius;
          } else if (min === top) {
            nx = 0;
            nz = -1;
            penetration = top + radius;
          } else {
            nx = 0;
            nz = 1;
            penetration = bottom + radius;
          }
        } else {
          nx = dx / dist;
          nz = dz / dist;
          penetration = radius - dist;
        }
        // Push für beide Kreise auf die Fahrzeugmitte übertragen.
        this.x += nx * penetration;
        this.z += nz * penetration;
        // Geschwindigkeit in Normalenrichtung entfernen (leicht abprallend).
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          const strength = -vn;
          this.vx -= vn * nx * 1.12;
          this.vz -= vn * nz * 1.12;
          // Seitliche Reibung an der Wand.
          this.vx *= 0.985;
          this.vz *= 0.985;
          if (strength > IMPACT_MIN_SPEED && this.collisionCooldown <= 0 && !this.destroyed) {
            this.collisionCooldown = 0.28;
            const damage = clamp((strength - 2) * 1.5 * (spec.mass / 1400), 0, 36);
            const armor = spec.armor;
            const effectiveDamage = armor === undefined ? damage : damage * Math.min(1, Math.max(0.02, armor));
            this.health = Math.max(0, this.health - effectiveDamage);
            const impact: VehicleImpact = {
              x: cx - nx * radius,
              z: cz - nz * radius,
              nx,
              nz,
              strength,
              damage,
            };
            this.impacts.push(impact);
            if (this.health <= 0) {
              this.detonate();
            }
          }
        }
      }
    }
  }
}

/** Reine Hilfsfunktion: Drehzahl aus Geschwindigkeit und Gang (für Motor/Audio/Tests). */
export function computeRpm(
  speed: number,
  maxSpeed: number,
  gearCount: number,
  throttle: number,
  idleRpm = IDLE_RPM,
  redlineRpm = REDLINE_RPM,
): { rpm: number; gear: number } {
  const ratio = clamp(Math.abs(speed) / Math.max(1, maxSpeed), 0, 1.1);
  const gearFloat = Math.min(gearCount - 1, Math.floor(ratio * gearCount));
  const inGear = clamp(ratio * gearCount - gearFloat, 0, 1);
  const load = clamp(throttle, 0, 1);
  const rpm = idleRpm + inGear * (redlineRpm - idleRpm) * (0.82 + load * 0.18) + load * 250;
  return { rpm, gear: gearFloat + 1 };
}
