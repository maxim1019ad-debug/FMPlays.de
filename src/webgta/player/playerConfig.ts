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
  /** Höchste Schildkapazität (schwere Schutzweste Stufe 2: 150). */
  maxArmor: 150,
  startHealth: 100,
  startArmor: 0,
  startCash: 300,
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
  /** Ausweichen (Dodge): Tempo, Dauer, Kosten, Abklingzeit. */
  dodgeSpeed: 9.6,
  dodgeDuration: 0.3,
  dodgeStaminaCost: 14,
  dodgeCooldown: 0.85,
  /** Nahkampf-Kombo: Zeitfenster für den nächsten Schlag und Finisher-Faktor. */
  meleeComboWindow: 1.05,
  meleeFinisherMultiplier: 1.75,
  /** Weltgrenze: die Stadt ist 1600 x 1600 m (Rand bei +-800), Ringautobahn bei +-560. */
  worldLimit: 800,
  /** Ostgrenze der erweiterten Welt (Flughafen Neon Bay Regional, ab v3.7). */
  worldLimitMaxX: 1240,
  /** Westgrenze der erweiterten Welt (Landregion Kiefernbrunn, ab v3.3). */
  worldLimitMinX: -1500,
};

/**
 * Startpunkt des Spielers zu Fuss: auf dem Gehweg direkt neben dem Startauto
 * an der Stadtmitte (Marktweg / Neon Bay Boulevard, Naehe zentraler Platz).
 */
export const PLAYER_START = { x: -24, z: 10, yaw: Math.PI };

export type GunKind = 'pistol' | 'smg' | 'shotgun' | 'revolver' | 'rifle' | 'sniper' | 'pdw' | 'carbine';
export type WeaponSoundKind = GunKind | 'melee' | 'throw';
export type AmmoType = 'none' | 'melee' | '9mm' | '44' | 'smg9' | '556' | '762' | '12g' | 'throwable';

export interface WeaponDefinition {
  id: WeaponId;
  slot: number;
  /** Fiktiver Anzeigename (keine echten Marken). */
  name: string;
  shortName: string;
  kind: 'melee' | 'hitscan' | 'projectile' | 'throwable';
  /** Munitionstyp (Anzeige/Shop-Gruppen, z. B. 9mm, 12g, Wurf). */
  ammoType: AmmoType;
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
  /** Ziel-Zoom beim ADS (1 = Standard-Zoom, >1,5 = Zielfernrohr). */
  aimZoom: number;
  /** Projektiltempo in m/s (nur für kind = 'projectile'). */
  projectileSpeed: number;
  automatic: boolean;
  /** Mündungsfeuer-Größe für den VFX-Pool. */
  muzzleSize: number;
  /** Schussgeräusch-Typ für die AudioEngine. */
  sound: WeaponSoundKind | null;
  /** Nahkampf: Stealth-Takedown von hinten möglich (Messer). */
  stealthTakedown?: boolean;
  /** Nahkampf: Finisher-Schaden des dritten Schlags einer Kombo (Faktor). */
  finisherMultiplier?: number;
  /** Wurfwaffe: Brenndauer/Schaden (Molotow) in Sekunden. */
  fuse?: number;
  /** Wurfwaffe: Explosionsradius in Metern. */
  blastRadius?: number;
  /** Wurfwaffe: Explosionsschaden am Zentrum. */
  blastDamage?: number;
  /** Wurfwaffe: Blenddauer (Blendgranate) in Sekunden. */
  blindSeconds?: number;
  /** Wurfwaffe: Rauchdauer (Rauchgranate) in Sekunden. */
  smokeSeconds?: number;
  /** Durchschlag dünner Wände: Faktor auf den Schaden nach der Wand (0/fehlt = kein Durchschlag). */
  penetration?: number;
  /** Beschreibung fürs Ladenmenü. */
  description: string;
}

/** Kopftreffer machen das 1,8-Fache, Körpertreffer das 1-Fache des Waffenschadens. */
export const HEADSHOT_DAMAGE_MULTIPLIER = 1.8;
export const BODY_DAMAGE_MULTIPLIER = 1;
/** Nur dünnere Wände (Meter) lassen sich von großen Kalibern durchschlagen. */
export const THIN_WALL_MAX_THICKNESS = 0.45;

/**
 * Waffenreihenfolge: die ersten vier sind die Schnellplätze 1–4 (Fäuste, Pistole, SMG,
 * Schrotflinte, wie bisher). Danach folgen Messer, Baseballschläger, Revolver,
 * Sturmgewehr, Scharfschützengewehr, Molotowcocktail, Handgranate, Blendgranate.
 */
export const WEAPON_ORDER: readonly WeaponId[] = [
  'fists',
  'pistol',
  'smg',
  'shotgun',
  'knife',
  'bat',
  'revolver',
  'rifle',
  'sniper',
  'molotov',
  'grenade',
  'flashbang',
  'smoke',
  'pdw',
  'carbine',
  'magnum',
  'mp',
  'doublebarrel',
  'marksman',
];

/** Schnellplätze 1–4 (Tasten 1–4). */
export const QUICK_SLOTS: readonly WeaponId[] = ['fists', 'pistol', 'smg', 'shotgun'];

const BASE = {
  kind: 'hitscan' as const,
  spreadBloom: 0.3,
  spreadRecoveryPerSec: 6,
  pellets: 1,
  projectileSpeed: 0,
  automatic: false,
  muzzleSize: 0.42,
};

export const WEAPONS: Readonly<Record<WeaponId, WeaponDefinition>> = {
  fists: {
    ...BASE,
    id: 'fists',
    slot: 1,
    name: 'Fäuste',
    shortName: 'FÄUSTE',
    kind: 'melee',
    ammoType: 'melee',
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
    range: 2.35,
    aimZoom: 1,
    muzzleSize: 0,
    sound: null,
    finisherMultiplier: 1.5,
    description: 'Schnelle Schläge, dritter Schlag als Finisher.',
  },
  pistol: {
    ...BASE,
    id: 'pistol',
    slot: 2,
    name: 'Kestrel 9',
    shortName: 'KESTREL 9',
    ammoType: '9mm',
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
    range: 120,
    aimZoom: 1.25,
    sound: 'pistol',
    description: 'Solide 9-mm-Pistole für jede Lage.',
  },
  smg: {
    ...BASE,
    id: 'smg',
    slot: 3,
    name: 'Vesper MK-2',
    shortName: 'VESPER MK-2',
    kind: 'projectile',
    ammoType: 'smg9',
    damage: 14,
    fireInterval: 0.085,
    reloadTime: 1.65,
    magazineSize: 30,
    startReserve: 120,
    maxReserve: 240,
    spreadHip: 2.2,
    spreadAim: 0.8,
    spreadBloom: 0.28,
    recoilPitch: 0.75,
    recoilYaw: 0.55,
    range: 140,
    aimZoom: 1.1,
    projectileSpeed: 150,
    automatic: true,
    muzzleSize: 0.38,
    sound: 'smg',
    description: 'Maschinenpistole mit hoher Feuerrate.',
  },
  shotgun: {
    ...BASE,
    id: 'shotgun',
    slot: 4,
    name: 'Bellwether 12',
    shortName: 'BELLWETHER 12',
    ammoType: '12g',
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
    muzzleSize: 0.62,
    sound: 'shotgun',
    description: 'Schrotflinte für kurze Distanz, 8 Kugeln pro Schuss.',
  },
  knife: {
    ...BASE,
    id: 'knife',
    slot: 5,
    name: 'Klingenmesser',
    shortName: 'MESSER',
    kind: 'melee',
    ammoType: 'melee',
    damage: 34,
    fireInterval: 0.32,
    reloadTime: 0,
    magazineSize: 0,
    startReserve: 0,
    maxReserve: 0,
    spreadHip: 0,
    spreadAim: 0,
    spreadBloom: 0,
    spreadRecoveryPerSec: 0,
    recoilPitch: 0.4,
    recoilYaw: 0.2,
    range: 2.1,
    aimZoom: 1,
    muzzleSize: 0,
    sound: 'melee',
    stealthTakedown: true,
    finisherMultiplier: 1.9,
    description: 'Schnelle Klinge. Von hinten ein lautloser Stealth-Takedown.',
  },
  bat: {
    ...BASE,
    id: 'bat',
    slot: 6,
    name: 'Stahlschläger',
    shortName: 'SCHLÄGER',
    kind: 'melee',
    ammoType: 'melee',
    damage: 46,
    fireInterval: 0.62,
    reloadTime: 0,
    magazineSize: 0,
    startReserve: 0,
    maxReserve: 0,
    spreadHip: 0,
    spreadAim: 0,
    spreadBloom: 0,
    spreadRecoveryPerSec: 0,
    recoilPitch: 0.9,
    recoilYaw: 0.4,
    range: 2.6,
    aimZoom: 1,
    muzzleSize: 0,
    sound: 'melee',
    finisherMultiplier: 2.1,
    description: 'Schwerer Baseballschläger mit weitem Schwung und Finisher.',
  },
  revolver: {
    ...BASE,
    id: 'revolver',
    slot: 7,
    name: 'Blackwood .44',
    shortName: 'BLACKWOOD',
    ammoType: '44',
    damage: 58,
    fireInterval: 0.52,
    reloadTime: 2.0,
    magazineSize: 6,
    startReserve: 18,
    maxReserve: 60,
    spreadHip: 1.1,
    spreadAim: 0.3,
    spreadBloom: 0.9,
    spreadRecoveryPerSec: 5,
    recoilPitch: 3.6,
    recoilYaw: 0.9,
    range: 90,
    aimZoom: 1.3,
    muzzleSize: 0.55,
    sound: 'revolver',
    penetration: 0.25,
    description: 'Revolver mit starkem Einzelschuss und kräftigem Rückstoß. Durchschlägt dünne Wände.',
  },
  rifle: {
    ...BASE,
    id: 'rifle',
    slot: 8,
    name: 'Falke AR',
    shortName: 'FALKE AR',
    ammoType: '556',
    damage: 26,
    fireInterval: 0.105,
    reloadTime: 1.9,
    magazineSize: 30,
    startReserve: 90,
    maxReserve: 210,
    spreadHip: 1.9,
    spreadAim: 0.45,
    spreadBloom: 0.32,
    spreadRecoveryPerSec: 7,
    recoilPitch: 1.35,
    recoilYaw: 0.6,
    range: 160,
    aimZoom: 1.5,
    automatic: true,
    muzzleSize: 0.5,
    sound: 'rifle',
    penetration: 0.35,
    description: 'Sturmgewehr: präzise auf mittlere Distanz, vollautomatisch. Durchschlägt dünne Wände.',
  },
  sniper: {
    ...BASE,
    id: 'sniper',
    slot: 9,
    name: 'Silberblick 7',
    shortName: 'SILBERBLICK',
    ammoType: '762',
    damage: 140,
    fireInterval: 1.25,
    reloadTime: 2.6,
    magazineSize: 5,
    startReserve: 15,
    maxReserve: 35,
    spreadHip: 4.5,
    spreadAim: 0.05,
    spreadBloom: 1.6,
    spreadRecoveryPerSec: 3.5,
    recoilPitch: 5.5,
    recoilYaw: 1.0,
    range: 320,
    aimZoom: 4.0,
    muzzleSize: 0.68,
    sound: 'sniper',
    penetration: 0.6,
    description: 'Präzisionsgewehr mit Zielfernrohr (4× Zoom) für weite Distanzen. Durchschlägt dünne Wände.',
  },
  molotov: {
    ...BASE,
    id: 'molotov',
    slot: 10,
    name: 'Molotowcocktail',
    shortName: 'MOLOTOW',
    kind: 'throwable',
    ammoType: 'throwable',
    damage: 0,
    fireInterval: 0.8,
    reloadTime: 0,
    magazineSize: 0,
    startReserve: 2,
    maxReserve: 6,
    spreadHip: 0,
    spreadAim: 0,
    spreadBloom: 0,
    spreadRecoveryPerSec: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    range: 22,
    aimZoom: 1,
    muzzleSize: 0,
    sound: 'throw',
    fuse: 0,
    blastRadius: 3.4,
    blastDamage: 18,
    description: 'Wurf mit Bogenanzeige: brennt eine Fläche für einige Sekunden.',
  },
  grenade: {
    ...BASE,
    id: 'grenade',
    slot: 11,
    name: 'Handgranate',
    shortName: 'GRANATE',
    kind: 'throwable',
    ammoType: 'throwable',
    damage: 0,
    fireInterval: 0.9,
    reloadTime: 0,
    magazineSize: 0,
    startReserve: 2,
    maxReserve: 6,
    spreadHip: 0,
    spreadAim: 0,
    spreadBloom: 0,
    spreadRecoveryPerSec: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    range: 24,
    aimZoom: 1,
    muzzleSize: 0,
    sound: 'throw',
    fuse: 2.2,
    blastRadius: 6.5,
    blastDamage: 95,
    description: 'Wurf mit Bogenanzeige: explodiert nach kurzer Zündzeit im Umkreis.',
  },
  flashbang: {
    ...BASE,
    id: 'flashbang',
    slot: 12,
    name: 'Blendgranate',
    shortName: 'BLENDGRANATE',
    kind: 'throwable',
    ammoType: 'throwable',
    damage: 0,
    fireInterval: 0.8,
    reloadTime: 0,
    magazineSize: 0,
    startReserve: 2,
    maxReserve: 6,
    spreadHip: 0,
    spreadAim: 0,
    spreadBloom: 0,
    spreadRecoveryPerSec: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    range: 22,
    aimZoom: 1,
    muzzleSize: 0,
    sound: 'throw',
    fuse: 1.4,
    blastRadius: 7,
    blastDamage: 0,
    blindSeconds: 3,
    description: 'Wurf mit Bogenanzeige: blendet Gegner in der Nähe kurz.',
  },
  smoke: {
    ...BASE,
    id: 'smoke',
    slot: 13,
    name: 'Rauchgranate',
    shortName: 'RAUCH',
    kind: 'throwable',
    ammoType: 'throwable',
    damage: 0,
    fireInterval: 0.85,
    reloadTime: 0,
    magazineSize: 0,
    startReserve: 2,
    maxReserve: 6,
    spreadHip: 0,
    spreadAim: 0,
    spreadBloom: 0,
    spreadRecoveryPerSec: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    range: 20,
    aimZoom: 1,
    muzzleSize: 0,
    sound: 'throw',
    fuse: 1.1,
    blastRadius: 6.5,
    blastDamage: 0,
    smokeSeconds: 8,
    description: 'Wurf mit Bogenanzeige: dichter Rauch blockiert Sicht und Polizei-Feuer für einige Sekunden.',
  },
  pdw: {
    ...BASE,
    id: 'pdw',
    slot: 14,
    name: 'Wespe P-9',
    shortName: 'WESPE P-9',
    kind: 'projectile',
    ammoType: 'smg9',
    damage: 12,
    fireInterval: 0.068,
    reloadTime: 1.35,
    magazineSize: 24,
    startReserve: 96,
    maxReserve: 216,
    spreadHip: 1.7,
    spreadAim: 0.65,
    spreadBloom: 0.2,
    spreadRecoveryPerSec: 8,
    recoilPitch: 0.5,
    recoilYaw: 0.35,
    range: 105,
    aimZoom: 1.1,
    projectileSpeed: 165,
    automatic: true,
    muzzleSize: 0.32,
    sound: 'pdw',
    description: 'Kompakte Maschinenpistole: sehr schnell, kaum Rückstoß, mobil – auch für Drive-by.',
  },
  carbine: {
    ...BASE,
    id: 'carbine',
    slot: 15,
    name: 'Luchs K-5',
    shortName: 'LUCHS K-5',
    ammoType: '556',
    damage: 38,
    fireInterval: 0.24,
    reloadTime: 1.7,
    magazineSize: 12,
    startReserve: 48,
    maxReserve: 144,
    spreadHip: 1.3,
    spreadAim: 0.2,
    spreadBloom: 0.75,
    spreadRecoveryPerSec: 6.5,
    recoilPitch: 1.9,
    recoilYaw: 0.55,
    range: 150,
    aimZoom: 1.65,
    muzzleSize: 0.46,
    sound: 'carbine',
    penetration: 0.3,
    description: 'Halbautomatischer Karabiner: präzise Einzelschüsse auf mittlere Distanz. Durchschlägt dünne Wände.',
  },
  magnum: {
    ...BASE,
    id: 'magnum',
    slot: 16,
    name: 'Donner .45',
    shortName: 'DONNER .45',
    ammoType: '44',
    damage: 40,
    fireInterval: 0.34,
    reloadTime: 1.55,
    magazineSize: 8,
    startReserve: 24,
    maxReserve: 72,
    spreadHip: 1.3,
    spreadAim: 0.3,
    spreadBloom: 0.6,
    spreadRecoveryPerSec: 5.5,
    recoilPitch: 2.8,
    recoilYaw: 0.8,
    range: 110,
    aimZoom: 1.3,
    muzzleSize: 0.5,
    sound: 'revolver',
    penetration: 0.25,
    description: 'Schwere Halbautomatik-Pistole: harter Einzelschuss, kräftiger Rückstoß. Durchschlägt dünne Wände.',
  },
  mp: {
    ...BASE,
    id: 'mp',
    slot: 17,
    name: 'Borke MP-9',
    shortName: 'BORKE MP-9',
    kind: 'projectile',
    ammoType: 'smg9',
    damage: 19,
    fireInterval: 0.115,
    reloadTime: 1.55,
    magazineSize: 20,
    startReserve: 80,
    maxReserve: 200,
    spreadHip: 1.5,
    spreadAim: 0.5,
    spreadBloom: 0.4,
    spreadRecoveryPerSec: 6,
    recoilPitch: 1.15,
    recoilYaw: 0.6,
    range: 135,
    aimZoom: 1.2,
    projectileSpeed: 160,
    automatic: true,
    muzzleSize: 0.4,
    sound: 'smg',
    description: 'Robuste Maschinenpistole: ruhigeres Dauerfeuer, mehr Schaden pro Schuss als die Vesper.',
  },
  doublebarrel: {
    ...BASE,
    id: 'doublebarrel',
    slot: 18,
    name: 'Kiefer 12',
    shortName: 'KIEFER 12',
    ammoType: '12g',
    damage: 13,
    fireInterval: 0.42,
    reloadTime: 1.8,
    magazineSize: 2,
    startReserve: 16,
    maxReserve: 32,
    spreadHip: 6.4,
    spreadAim: 4.2,
    spreadBloom: 1.0,
    spreadRecoveryPerSec: 3.5,
    recoilPitch: 5.0,
    recoilYaw: 1.3,
    pellets: 10,
    range: 34,
    aimZoom: 1.1,
    muzzleSize: 0.64,
    sound: 'shotgun',
    description: 'Kurze Doppellauf-Schrotflinte: zwei schnelle Schüsse mit 10 Kugeln, dann Nachladen.',
  },
  marksman: {
    ...BASE,
    id: 'marksman',
    slot: 19,
    name: 'Reiher M-14',
    shortName: 'REIHER M-14',
    ammoType: '762',
    damage: 62,
    fireInterval: 0.42,
    reloadTime: 2.1,
    magazineSize: 10,
    startReserve: 30,
    maxReserve: 90,
    spreadHip: 2.6,
    spreadAim: 0.12,
    spreadBloom: 0.9,
    spreadRecoveryPerSec: 5.5,
    recoilPitch: 2.6,
    recoilYaw: 0.7,
    range: 210,
    aimZoom: 2.2,
    muzzleSize: 0.58,
    sound: 'rifle',
    penetration: 0.55,
    description: 'Halbautomatisches Gewehr: starke Einzelschüsse auf weite Distanz. Durchschlägt dünne Wände.',
  },
};

/** Munitions-Pickup: Menge pro Waffe (Reserve). */
export const AMMO_PICKUP_AMOUNTS: Readonly<Record<WeaponId, number>> = {
  fists: 0,
  pistol: 24,
  smg: 60,
  shotgun: 12,
  knife: 0,
  bat: 0,
  revolver: 12,
  rifle: 45,
  sniper: 6,
  molotov: 1,
  grenade: 1,
  flashbang: 1,
  smoke: 1,
  pdw: 48,
  carbine: 24,
  magnum: 16,
  mp: 40,
  doublebarrel: 8,
  marksman: 20,
};

export const DEG_TO_RAD = Math.PI / 180;

export function isMelee(weaponId: WeaponId): boolean {
  return WEAPONS[weaponId].kind === 'melee';
}

export function isThrowable(weaponId: WeaponId): boolean {
  return WEAPONS[weaponId].kind === 'throwable';
}

/** Schusswaffe (Hitscan/Projektil) mit Magazin und Nachladen. */
export function isGun(weaponId: WeaponId): weaponId is Exclude<WeaponId, 'fists'> {
  const kind = WEAPONS[weaponId].kind;
  return kind === 'hitscan' || kind === 'projectile';
}

/** Alle Waffen mit Magazin/Reserve (Schusswaffen und Wurfwaffen). */
export function usesAmmo(weaponId: WeaponId): boolean {
  return isGun(weaponId) || isThrowable(weaponId);
}

export interface WeaponState {
  magazine: number;
  reserve: number;
}

export function createInitialWeaponStates(): Record<WeaponId, WeaponState> {
  const states = {} as Record<WeaponId, WeaponState>;
  for (const id of WEAPON_ORDER) {
    const def = WEAPONS[id];
    states[id] = { magazine: def.kind === 'throwable' ? 0 : def.magazineSize, reserve: def.startReserve };
  }
  return states;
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

/**
 * Stealth-Takedown: Angreifer schaut in dieselbe Richtung wie das Ziel (steht also hinter ihm)
 * und das Ziel ist nicht alarmiert. `attackerYaw`/`targetFacingYaw` wie Kamera-Yaw (sin/cos).
 */
export function isBehindTarget(
  attackerYaw: number,
  targetFacingYaw: number,
  toleranceRad = 1.05,
): boolean {
  if (!Number.isFinite(attackerYaw) || !Number.isFinite(targetFacingYaw)) return false;
  const diff = Math.atan2(Math.sin(attackerYaw - targetFacingYaw), Math.cos(attackerYaw - targetFacingYaw));
  return Math.abs(diff) <= toleranceRad;
}

export function canStealthTakedown(
  weaponId: WeaponId,
  attackerYaw: number,
  target: { facingYaw?: number; aware?: boolean; alive?: boolean },
): boolean {
  if (!WEAPONS[weaponId].stealthTakedown) return false;
  if (target.alive === false || target.aware === true) return false;
  if (typeof target.facingYaw !== 'number') return false;
  return isBehindTarget(attackerYaw, target.facingYaw);
}

/** Nahkampf-Kombo: Schaden für den wievielten Schlag (0,1,2 = Finisher). */
export function meleeComboDamage(weapon: WeaponDefinition, _comboIndex: number, isFinisher: boolean): number {
  const base = weapon.damage;
  if (!isFinisher) return base;
  const mult = weapon.finisherMultiplier ?? 1.5;
  return base * mult;
}

export function weaponSlotLabel(weaponId: WeaponId): string {
  return WEAPONS[weaponId].shortName;
}
