import type { DayPhase } from '../gfx/dayCycle';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';

/** Vektor ohne Three-Abhängigkeit (serialisierbar, testbar). */
export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export type MissionStatus = 'started' | 'checkpoint' | 'completed' | 'failed' | 'cancelled';

export type WeaponId =
  | 'fists'
  | 'pistol'
  | 'smg'
  | 'shotgun'
  | 'knife'
  | 'bat'
  | 'revolver'
  | 'rifle'
  | 'sniper'
  | 'molotov'
  | 'grenade'
  | 'flashbang'
  | 'smoke'
  | 'pdw'
  | 'carbine'
  | 'magnum'
  | 'mp'
  | 'doublebarrel'
  | 'marksman';

export type WantedOutcome = 'none' | 'busted' | 'wasted';

/**
 * Zentrale Event-Verträge. Die Pflicht-Events der Spezifikation:
 * onVehicleEnter, onWantedChange, onMissionUpdate, onWeaponFire, onDamage, onTimeChange.
 */
export interface WebGtaEvents {
  // Fahrzeuge
  onVehicleEnter: { vehicleId: string; playerId: string; vehicleClass: string };
  onVehicleExit: { vehicleId: string; playerId: string };
  onVehicleDamage: { vehicleId: string; health: number; maxHealth: number; amount: number };
  onVehicleExplode: { vehicleId: string; position: Vec3Like };
  onVehicleNitro: { vehicleId: string; active: boolean };
  /** Fahrzeug-Ansicht umgeschaltet (außen/innen). */
  onCarViewChange: { view: 'exterior' | 'interior' };
  /** Fahrzeug-Kamera umgeschaltet (Nah/Mittel/Fern/Ego/Kino). */
  onCarCameraModeChange: { mode: 'near' | 'medium' | 'far' | 'ego' | 'cinematic' };

  // Fahndung
  onWantedChange: {
    level: number;
    previousLevel: number;
    heat: number;
    inPursuit: boolean;
    reason: string;
  };
  onWantedOutcome: { outcome: Exclude<WantedOutcome, 'none'>; position: Vec3Like; fine: number };

  // Missionen
  onMissionUpdate: {
    missionId: string;
    status: MissionStatus;
    checkpointIndex: number;
    checkpointTotal: number;
    timeLeftSec: number | null;
    message: string;
  };

  // Story-Missionen Kapitel 4–6 (eigener Zustandsautomat, additiv)
  onStoryMissionUpdate: {
    missionId: string;
    status: 'started' | 'step' | 'decision' | 'decisionMade' | 'completed' | 'failed' | 'cancelled';
    stepIndex: number;
    stepTotal: number;
    timeLeftSec: number | null;
    message: string;
    rewardCash?: number;
  };

  // Nebenstory „Landluft“ rund um Kiefernbrunn (eigener Zustandsautomat, additiv ab v3.8)
  onLandStoryUpdate: {
    missionId: string;
    status: 'started' | 'step' | 'decision' | 'decisionMade' | 'completed' | 'failed' | 'cancelled';
    stepIndex: number;
    stepTotal: number;
    timeLeftSec: number | null;
    message: string;
    rewardCash?: number;
  };

  // Kampf
  onWeaponFire: {
    weaponId: WeaponId;
    ammoInMagazine: number;
    origin: Vec3Like;
    direction: Vec3Like;
    hit: boolean;
    /** Schalldämpfer angebaut: leiser, weniger Polizei-Aufmerksamkeit (ab v9.12). */
    silenced?: boolean;
  };
  onWeaponChange: { weaponId: WeaponId; ammoInMagazine: number; reserveAmmo: number };
  /** Nachladen gestartet/beendet (für den sichtbaren Nachladebalken im HUD). */
  onReload: { weaponId: WeaponId; reloading: boolean; durationSec: number };
  onDamage: {
    targetId: string;
    targetKind: 'player' | 'npc' | 'vehicle' | 'prop';
    amount: number;
    health: number;
    sourceId: string;
    position: Vec3Like;
  };
  onPickup: { kind: 'cash' | 'health' | 'armor' | 'ammo' | 'weapon'; amount: number; label: string };

  // Spieler
  onPlayerRespawn: { position: Vec3Like; reason: 'hospital' | 'police' | 'mission' };
  onPlayerStatsChange: {
    health: number;
    armor: number;
    /** Schildkapazität der getragenen Weste (100 leicht, 150 schwer). */
    maxArmor?: number;
    stamina: number;
    cash: number;
    oxygen?: number;
    medkits?: number;
  };

  // Zeit & Grafik
  onTimeChange: { hours: number; phase: DayPhase; nightFactor: number; day: number };
  onPresetChange: { preset: GraphicsPresetName };

  // Sonstiges
  /** Geldbuchung fürs Handy-Konto (Käufe, Verkäufe, Strafen, Belohnungen). */
  onCashTransaction: {
    label: string;
    amount: number;
    kind: 'purchase' | 'sale' | 'fine' | 'reward' | 'other';
  };
  onNotification: { text: string; tone: 'info' | 'success' | 'warning' | 'danger'; durationMs?: number };
  /** Handy-Hinweis: Vibration beim Öffnen, Klingeln z. B. beim Auto-Rufen. */
  onPhoneCue: { kind: 'vibrate' | 'ring' };
  onAudioUnlock: { ready: boolean };
}
