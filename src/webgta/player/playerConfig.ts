import type { WeaponId } from '../core/events';

/** Abstimmung des Spielers zu Fuss (fiktive Werte, Arcade-tauglich). */
export const PLAYER_TUNING = {
  radius: 0.36,
  standHeight: 1.8,
  crouchHeight: 1.15,
  eyeHeightStand: 1.62,
  eyeHeightCrouch: 1.05,
  walkSpeed: 4.3,
  sprintSpeed: 6.9,
  crouchSpeed: 2.1,
  aimSpeed: 2.7,
  accelGround: 38,
  accelAir: 8,
  frictionGround: 32,
  gravity: 17,
  jumpSpeed: 5.6,
  stepHeight: 0.32,
  maxStamina: 100,
  sprintDrain: 16,
  staminaRegen: 13,
  staminaRegenDelay: 0.55,
  minStaminaToSprint: 6,
  /** Nach leerer Ausdauer erst wieder sprinten, wenn sie sich so weit erholt hat. */
  staminaRecoverThreshold: 30,
  /** Klettern/Vaulting: niedrige Hindernisse mit Sprung überwinden. */
  vault: {
    minHeight: 0.45,
    maxHeight: 1.45,
    reach: 0.45,
    maxDepth: 2.2,
    minApproachCos: 0.5,
    landingMargin: 0.14,
    landingRadiusFactor: 0.9,
  },
  /** Wahrnehmungs-Faktoren für Polizei/NPCs (Ducken = leise, Sprinten = auffällig). */
  crouchStealthFactor: 0.55,
  sprintStealthFactor: 1.2,
  maxHealth: 100,
  maxArmor: 100,
  startHealth: 100,
  startArmor: 0,
  startCash: 500,
  respawnDelay: 3.2,
  /** Langsame Regeneration nur bis zu diesem Anteil der maximalen Gesundheit. */
  regenCap: 50,
  regenRate: 2.5,
  regenDelay: 5.5,
  /** Sturzschaden ab dieser Fallhoehe (Meter). */
  fallSafeHeight: 4.2,
  fallDamagePerMeter: 9,
  maxFallDamage: 120,
  /** Sauerstoff im Wasser. */
  maxOxygen: 100,
  oxygenDrain: 7,
  oxygenRegen: 24,
  drownDamagePerSec: 12,
  /** Wasseroberflaeche der Welt (siehe world/cityPlan.ts WATER_LEVEL). */
  waterLevel: -0.35,
  /** Medkits: Heilmenge, Inventar-Grenze. */
  medkitHeal: 60,
  maxMedkits: 9,
  /** Ragdoll: ab diesem Treffer-Schaden kurz taumeln. */
  ragdollHitThreshold: 25,
  /** Fallschirm. */
  parachuteMinHeight: 6,
  parachuteDescentSpeed: 4.0,
  parachuteSpeed: 5.6,
  parachuteDeployMaxVy: 2,
  /** Wasted: Anteil des Bargelds, der beim Tod verloren geht. */
  wastedCashLoss: 0.1,
  /** Ueberfahrenwerden: Schaden pro m/s Fahrgeschwindigkeit + Grundschaden. */
  vehicleHitBase: 12,
  vehicleHitPerSpeed: 1.8,
  vehicleHitMax: 65,
  vehicleHitMinSpeed: 3.2,
  vehicleHitCooldown: 1.1,
  /** Weltgrenze: die Stadt ist 1600 x 1600 m (Rand bei +-800), Ringautobahn bei +-560. */
  worldLimit: 800,
};

/**
 * Startpunkt des Spielers zu Fuss: auf dem Gehweg direkt neben dem Startauto
 * an der Stadtmitte (Marktweg / Neon Bay Boulevard, Naehe zentraler Platz).
 */
export const PLAYER_START = { x: -24, z: 10, yaw: Math.PI };

export type GunKind = 'pistol' | 'smg' | 'shotgun';

export interface WeaponDefinition {
  id: WeaponId;
  slot: 1 | 2 | 3 | 4;
  /** Fiktiver Anzeigename (keine echten Marken). */
  name: string;
  shortName: string;
  kind: 'melee' | 'hitscan' | 'projectile';
  /** Schaden pro Treffer (bei Schrotflinte pro Schrotkugel). */
  damage: number;
  /** Sekunden zwischen zwei Schüssen. */
  fireInterval: number;
  /** Sekunden für einen kompletten Nachladevorgang. */
  reloadTime: number;
  magazineSize: number;
  startReserve: number;
  maxReserve: number;
  /** Streuung in Grad aus der Hüfte. */
  spreadHip: number;
  /** Streuung in Grad beim Zielen. */
  spreadAim: number;
  /** Zusätzliche Streuung in Grad pro Schuss (läuft wieder ab). */
  spreadBloom: number;
  spreadRecoveryPerSec: number;
  /** Rückstoß in Grad (Pitch nach oben) pro Schuss. */
  recoilPitch: number;
  /** Zufälliger Rückstoß in Grad nach links/rechts. */
  recoilYaw: number;
  /** Anzahl Projektile/Schrotkugeln pro Schuss. */
  pellets: number;
  /** Maximale Reichweite in Metern. */
  range: number;
  /** Ziel-Zoom beim ADS (1 = Standard-Zoom, >1,5 = Zielfernrohr, z. B. Scharfschütze 4×). */
  aimZoom: number;
  /** Projektiltempo in m/s (nur für kind = 'projectile'). */
  projectileSpeed: number;
  automatic: boolean;
  /** Mündungsfeuer-Größe für den VFX-Pool. */
  muzzleSize: number;
  /** Schussgeräusch-Typ für die AudioEngine (nur Schusswaffen). */
  sound: GunKind | null;
}

/**
 * Waffen nach Vorgabe: Slot 1 Faust, Slot 2 Pistole, Slot 3 SMG, Slot 4 Schrotflinte.
 * Die Waffen sind fiktiv benannt (Kestrel, Vesper, Bellwether).
 */
export const WEAPON_ORDER: readonly WeaponId[] = ['fists', 'pistol', 'smg', 'shotgun'];

export const WEAPONS: Readonly<Record<WeaponId, WeaponDefinition>> = {
  fists: {
    id: 'fists',
    slot: 1,
    name: 'Fäuste',
    shortName: 'FÄUSTE',
    kind: 'melee',
    damage: 12,
    fireInterval: 0.38,
    reloadTime: 0,
    magazineSize: 0,
    startReserve: 0,
    maxReserve: 0,
    spreadHip: 0,
    spreadAim: 0,
    spreadBloom: 0,
    spreadRecoveryPerSec: 0,
    recoilPitch: 0.6,
    recoilYaw: 0.3,
    pellets: 1,
    range: 2.35,
    aimZoom: 1,
    projectileSpeed: 0,
    automatic: false,
    muzzleSize: 0,
    sound: null,
  },
  pistol: {
    id: 'pistol',
    slot: 2,
    name: 'Kestrel 9',
    shortName: 'KESTREL 9',
    kind: 'hitscan',
    damage: 22,
    fireInterval: 0.2,
    reloadTime: 1.25,
    magazineSize: 12,
    startReserve: 24,
    maxReserve: 120,
    spreadHip: 0.9,
    spreadAim: 0.25,
    spreadBloom: 0.35,
    spreadRecoveryPerSec: 5,
    recoilPitch: 1.5,
    recoilYaw: 0.5,
    pellets: 1,
    range: 120,
    aimZoom: 1.25,
    projectileSpeed: 0,
    automatic: false,
    muzzleSize: 0.42,
    sound: 'pistol',
  },
  smg: {
    id: 'smg',
    slot: 3,
    name: 'Vesper MK-2',
    shortName: 'VESPER MK-2',
    kind: 'projectile',
    damage: 14,
    fireInterval: 0.085,
    reloadTime: 1.65,
    magazineSize: 30,
    startReserve: 120,
    maxReserve: 240,
    spreadHip: 2.2,
    spreadAim: 0.8,
    spreadBloom: 0.28,
    spreadRecoveryPerSec: 6,
    recoilPitch: 0.75,
    recoilYaw: 0.55,
    pellets: 1,
    range: 140,
    aimZoom: 1.1,
    projectileSpeed: 150,
    automatic: true,
    muzzleSize: 0.38,
    sound: 'smg',
  },
  shotgun: {
    id: 'shotgun',
    slot: 4,
    name: 'Bellwether 12',
    shortName: 'BELLWETHER 12',
    kind: 'hitscan',
    damage: 11,
    fireInterval: 0.85,
    reloadTime: 2.1,
    magazineSize: 6,
    startReserve: 24,
    maxReserve: 48,
    spreadHip: 5.6,
    spreadAim: 3.6,
    spreadBloom: 0.8,
    spreadRecoveryPerSec: 4,
    recoilPitch: 4.2,
    recoilYaw: 1.1,
    pellets: 8,
    range: 48,
    aimZoom: 1.15,
    projectileSpeed: 0,
    automatic: false,
    muzzleSize: 0.62,
    sound: 'shotgun',
  },
};

/** Munitions-Pickup: Menge pro Waffe (Reserve). */
export const AMMO_PICKUP_AMOUNTS: Readonly<Record<Exclude<WeaponId, 'fists'>, number>> = {
  pistol: 24,
  smg: 60,
  shotgun: 12,
};

export const DEG_TO_RAD = Math.PI / 180;

export function isGun(weaponId: WeaponId): weaponId is Exclude<WeaponId, 'fists'> {
  return weaponId !== 'fists';
}

export interface WeaponState {
  magazine: number;
  reserve: number;
}

export function createInitialWeaponStates(): Record<WeaponId, WeaponState> {
  return {
    fists: { magazine: 0, reserve: 0 },
    pistol: { magazine: WEAPONS.pistol.magazineSize, reserve: WEAPONS.pistol.startReserve },
    smg: { magazine: WEAPONS.smg.magazineSize, reserve: WEAPONS.smg.startReserve },
    shotgun: { magazine: WEAPONS.shotgun.magazineSize, reserve: WEAPONS.shotgun.startReserve },
  };
}

/** Streuungswinkel in Radiant aus Hüfte/Ziel, Bloom und Bewegung (optional Deckungsfaktor). */
export function computeSpreadAngle(
  weapon: WeaponDefinition,
  aiming: boolean,
  bloom: number,
  moveFactor: number,
  spreadMultiplier = 1,
): number {
  const base = aiming ? weapon.spreadAim : weapon.spreadHip;
  const movement = (aiming ? 0.4 : 1) * Math.min(1, moveFactor) * (weapon.kind === 'melee' ? 0 : 0.8);
  const factor = Number.isFinite(spreadMultiplier) && spreadMultiplier > 0 ? spreadMultiplier : 1;
  return (base + bloom + movement) * DEG_TO_RAD * factor;
}
