/**
 * Banden & Reviere (v4.5): reine Daten und Logik ohne Three/DOM, dadurch deterministisch testbar.
 * - 3 erfundene Straßenbanden in Altstadt Kronenviertel, Neon Strip und Lindenpark
 * - Revier-Übernahme (Mitglieder besiegen → Haltezeit → Revier gehört der Crew)
 * - Respekt/Ruf je Bande mit Freund/Neutral/Feind-Umschaltung
 * - Einnahmen (gedeckelt, nur aktive Spielzeit), Rückeroberung, Banden-Aufträge
 * - Additiver Save unter `gangs` (alte Spielstände laden weiter)
 */
import type { DistrictId } from '../world/types.ts';

/* ------------------------------------------------------------------ Banden */

export type GangId = 'kronen' | 'neon' | 'linden';
export type TerritoryId = 'kronenmarkt' | 'neonstrip' | 'lindenpark';
export type GangStance = 'friendly' | 'neutral' | 'hostile';
export type GangWeaponId = 'pistol' | 'smg' | 'shotgun' | 'bat';
export type ContractKind = 'delivery' | 'race' | 'collect';

export interface GangCarDef {
  name: string;
  /** Fahrzeugtyp (nur für Anzeige und Karosserieform). */
  type: 'limousine' | 'coupe' | 'pickup';
  typeLabel: string;
  bodyColor: number;
  accentColor: number;
}

export interface GangDef {
  id: GangId;
  name: string;
  shortName: string;
  district: DistrictId;
  districtName: string;
  /** Farbe für Karte, Handy und Marker (Hex-String). */
  color: string;
  /** Farbe für Three.js-Materialien. */
  colorHex: number;
  secondaryHex: number;
  /** Outfit-Beschreibung (Jacke, Kopfbedeckung, Akzent). */
  outfitLabel: string;
  jacketHex: number;
  pantsHex: number;
  capHex: number;
  /** Waffen aus dem vorhandenen Arsenal (Anzeigenamen). */
  weapons: readonly GangWeaponId[];
  primaryWeapon: GangWeaponId;
  weaponLabel: string;
  car: GangCarDef;
  motto: string;
}

export const GANGS: Readonly<Record<GangId, GangDef>> = {
  kronen: {
    id: 'kronen',
    name: 'Kronenjungs',
    shortName: 'Kronen',
    district: 'altstadt',
    districtName: 'Altstadt Kronenviertel',
    color: '#ffc76b',
    colorHex: 0xffc76b,
    secondaryHex: 0x2b2118,
    outfitLabel: 'Gold-olive Jacken, schwarze Mützen',
    jacketHex: 0x5a4a24,
    pantsHex: 0x1c1814,
    capHex: 0x141210,
    weapons: ['pistol', 'bat'],
    primaryWeapon: 'pistol',
    weaponLabel: 'Kestrel 9 & Stahlschläger',
    car: {
      name: 'Kronen-Limousine',
      type: 'limousine',
      typeLabel: 'Limousine',
      bodyColor: 0xa8842e,
      accentColor: 0xffc76b,
    },
    motto: 'Der Markt gehört uns – und der ganze Ring.',
  },
  neon: {
    id: 'neon',
    name: 'Neonkobras',
    shortName: 'Kobras',
    district: 'neonstrip',
    districtName: 'Neon Strip',
    color: '#ff5fd2',
    colorHex: 0xff5fd2,
    secondaryHex: 0x1b1030,
    outfitLabel: 'Violett-schwarze Jacken, türkise Bänder',
    jacketHex: 0x2a1742,
    pantsHex: 0x120d1c,
    capHex: 0x22e6ff,
    weapons: ['smg', 'pistol'],
    primaryWeapon: 'smg',
    weaponLabel: 'Vesper MK-2 & Kestrel 9',
    car: {
      name: 'Neon-Coupé',
      type: 'coupe',
      typeLabel: 'Coupé',
      bodyColor: 0x8c1f78,
      accentColor: 0x22e6ff,
    },
    motto: 'Die Meile leuchtet nur für uns.',
  },
  linden: {
    id: 'linden',
    name: 'Lindenwölfe',
    shortName: 'Wölfe',
    district: 'wohnpark',
    districtName: 'Lindenpark',
    color: '#8fe06a',
    colorHex: 0x8fe06a,
    secondaryHex: 0x1d2a1a,
    outfitLabel: 'Waldgrüne Jacken, sandfarbene Kappen',
    jacketHex: 0x2f4527,
    pantsHex: 0x191d15,
    capHex: 0xd9c27a,
    weapons: ['shotgun', 'bat'],
    primaryWeapon: 'shotgun',
    weaponLabel: 'Bellwether 12 & Stahlschläger',
    car: {
      name: 'Linden-Pickup',
      type: 'pickup',
      typeLabel: 'Pickup',
      bodyColor: 0x3f5c34,
      accentColor: 0xd9c27a,
    },
    motto: 'Im Park gelten unsere Regeln.',
  },
};

export const GANG_IDS: readonly GangId[] = ['kronen', 'neon', 'linden'];

export function isGangId(value: unknown): value is GangId {
  return value === 'kronen' || value === 'neon' || value === 'linden';
}

/* ------------------------------------------------------------------ Reviere */

export interface TerritoryVec {
  x: number;
  z: number;
}

export interface TerritoryDef {
  id: TerritoryId;
  gangId: GangId;
  name: string;
  district: DistrictId;
  /** Mittelpunkt der Zone (Weltkoordinaten). */
  x: number;
  z: number;
  /** Radius der Zone in Metern. */
  radius: number;
  /** Treffpunkt der Bande (Auftrags-Annahme). */
  hangout: { x: number; z: number; label: string };
  /** Laufpunkte für patrouillierende Mitglieder. */
  patrol: readonly TerritoryVec[];
  /** Straßenrunde für das Banden-Auto (letzter Punkt → erster Punkt). */
  carLoop: readonly TerritoryVec[];
}

export const TERRITORIES: Readonly<Record<TerritoryId, TerritoryDef>> = {
  kronenmarkt: {
    id: 'kronenmarkt',
    gangId: 'kronen',
    name: 'Kronenmarkt',
    district: 'altstadt',
    x: -40,
    z: -676,
    radius: 52,
    hangout: { x: -40, z: -680, label: 'Kronenmarkt' },
    patrol: [
      { x: -40, z: -680 },
      { x: 0, z: -656 },
      { x: -80, z: -652 },
      { x: -40, z: -700 },
    ],
    carLoop: [
      { x: -80, z: -640 },
      { x: -80, z: -720 },
      { x: 0, z: -720 },
      { x: 0, z: -640 },
    ],
  },
  neonstrip: {
    id: 'neonstrip',
    gangId: 'neon',
    name: 'Neon Strip Allee',
    district: 'neonstrip',
    x: 660,
    z: -60,
    radius: 54,
    hangout: { x: 634, z: -30, label: 'Neon Strip Allee' },
    patrol: [
      { x: 634, z: -30 },
      { x: 634, z: -72 },
      { x: 634, z: 18 },
      { x: 634, z: 58 },
    ],
    carLoop: [
      { x: 640, z: -160 },
      { x: 640, z: 80 },
      { x: 720, z: 80 },
      { x: 720, z: -160 },
    ],
  },
  lindenpark: {
    id: 'lindenpark',
    gangId: 'linden',
    name: 'Lindenpark',
    district: 'wohnpark',
    x: -672,
    z: -30,
    radius: 50,
    hangout: { x: -680, z: -40, label: 'Lindenpark' },
    patrol: [
      { x: -680, z: -40 },
      { x: -660, z: -20 },
      { x: -700, z: -10 },
      { x: -680, z: -70 },
    ],
    carLoop: [
      { x: -640, z: -80 },
      { x: -640, z: 80 },
      { x: -720, z: 80 },
      { x: -720, z: -80 },
    ],
  },
};

export const TERRITORY_IDS: readonly TerritoryId[] = ['kronenmarkt', 'neonstrip', 'lindenpark'];

export function isTerritoryId(value: unknown): value is TerritoryId {
  return value === 'kronenmarkt' || value === 'neonstrip' || value === 'lindenpark';
}

export function territoryOfGang(gangId: GangId): TerritoryDef {
  const id = TERRITORY_IDS.find((tid) => TERRITORIES[tid].gangId === gangId) ?? 'kronenmarkt';
  return TERRITORIES[id];
}

/* ------------------------------------------------------------------ Einfluss & Spieltage */

/** Länge eines Spieltags in Sekunden (wie bei den Firmen). */
export const GAME_DAY_SEC = 1200;
export const INFLUENCE_MAX = 100;
/** Einfluss-Deltas: Bande (negativ = sinkt) und Spieler (positiv = steigt). */
export const INFLUENCE_DELTAS = {
  kill: { gang: -12, player: 8 },
  groupRout: { gang: -15, player: 10 },
  carDestroy: { gang: -6, player: 4 },
  raid: { gang: -40, player: 25 },
  assaultWin: { gang: -20, player: 15 },
  defenseWin: { gang: -10, player: 20 },
} as const;
export type InfluenceEventKind = keyof typeof INFLUENCE_DELTAS;
/** Anzahl Patrouillen-Mitglieder, die eine Gruppe im Revier vertreiben. */
export const GROUP_ROUT_KILLS = 2;
export const GROUP_ROUT_WINDOW_SEC = 40;

/* ------------------------------------------------------------------ Banden-Lager (Überfälle) */

export type RaidCampId = 'neon-lager' | 'linden-lager';
export type RaidStage = 'scout' | 'assault' | 'loot' | 'escape';

export interface RaidCampDef {
  id: RaidCampId;
  name: string;
  gangId: GangId;
  territoryId: TerritoryId;
  /** Lager in der Welt. */
  x: number;
  z: number;
  /** Auskundschaften: Marker am Lagerrand. */
  scout: TerritoryVec & { label: string };
  /** Fluchtpunkt nach der Beute. */
  escape: TerritoryVec & { label: string };
  reward: number;
}

export const RAID_GUARDS = 3;
export const RAID_REWARD = 500;
export const RAID_TIME_LIMIT_SEC = 300;
export const RAID_SCOUT_RADIUS = 11;
export const RAID_LOOT_RADIUS = 6;
export const RAID_ESCAPE_RADIUS = 9;
export const RAID_STAGES: readonly RaidStage[] = ['scout', 'assault', 'loot', 'escape'];

/** Zwei Überfälle: Neon Strip (Neonkobras) und Lindenpark (Lindenwölfe). */
export const RAID_CAMPS: readonly RaidCampDef[] = [
  {
    id: 'neon-lager',
    name: 'Neon-Lager',
    gangId: 'neon',
    territoryId: 'neonstrip',
    x: 690,
    z: -88,
    scout: { x: 676, z: -72, label: 'Neon-Lager – Rand auskundschaften' },
    escape: { x: 640, z: 60, label: 'Fluchtpunkt Neon Strip' },
    reward: RAID_REWARD,
  },
  {
    id: 'linden-lager',
    name: 'Linden-Lager',
    gangId: 'linden',
    territoryId: 'lindenpark',
    x: -690,
    z: -50,
    scout: { x: -676, z: -38, label: 'Linden-Lager – Rand auskundschaften' },
    escape: { x: -640, z: -20, label: 'Fluchtpunkt Lindenpark' },
    reward: RAID_REWARD,
  },
];

export const RAID_CAMP_IDS: readonly RaidCampId[] = ['neon-lager', 'linden-lager'];

export function isRaidCampId(value: unknown): value is RaidCampId {
  return value === 'neon-lager' || value === 'linden-lager';
}

export function raidCampById(id: string): RaidCampDef | null {
  return RAID_CAMPS.find((camp) => camp.id === id) ?? null;
}

/** Wiederholbar in einem anderen Lager: das zuletzt überfallene Lager wird nicht sofort wieder angeboten. */
export function nextRaidCampId(lastCampId: string | null | undefined): RaidCampId {
  if (lastCampId === 'neon-lager') return 'linden-lager';
  if (lastCampId === 'linden-lager') return 'neon-lager';
  return 'neon-lager';
}

export function raidObjective(
  camp: RaidCampDef,
  stage: RaidStage,
  guardsDefeated = 0,
  guardsRequired = RAID_GUARDS,
): { x: number; z: number; label: string } {
  if (stage === 'scout') return { x: camp.scout.x, z: camp.scout.z, label: camp.scout.label };
  if (stage === 'assault') {
    return {
      x: camp.x,
      z: camp.z,
      label: `${camp.name} stürmen – Wachen ${Math.min(guardsDefeated, guardsRequired)}/${guardsRequired}`,
    };
  }
  if (stage === 'loot') return { x: camp.x, z: camp.z, label: `${camp.name} – Beute nehmen` };
  return { x: camp.escape.x, z: camp.escape.z, label: camp.escape.label };
}

export function nextRaidStage(stage: RaidStage): RaidStage | null {
  const index = RAID_STAGES.indexOf(stage);
  return index >= 0 && index < RAID_STAGES.length - 1 ? RAID_STAGES[index + 1]! : null;
}

export function raidRadioLine(stage: RaidStage, camp: RaidCampDef): string {
  const gang = GANGS[camp.gangId];
  if (stage === 'scout') return `Funk: „Kundschafte ${camp.name} aus – der Marker sitzt am Lagerrand der ${gang.name}.“`;
  if (stage === 'assault') return `Funk: „Du bist am ${camp.name}. Setz ${RAID_GUARDS} Wachen der ${gang.name} außer Gefecht.“`;
  if (stage === 'loot') return `Funk: „Lager ist ruhig. Nimm die Beute und verschwinde.“`;
  return `Funk: „Beute gesichert! Raus zum Fluchtpunkt, bevor die ${gang.name} aufwacht.“`;
}

export const RAID_RADIO_SUCCESS = 'Funk: „Saubere Arbeit. Lohn ist unterwegs.“';
export const RAID_RADIO_FAILED = 'Funk: „Überfall abgebrochen. Wir versuchen es später nochmal.“';

/* ------------------------------------------------------------------ Balance / Kampfwerte */

export const RESPECT_MIN = -100;
export const RESPECT_MAX = 100;
/** Ab diesem Respekt gilt eine Bande als freundlich (kein Angriff, Gruß). */
export const RESPECT_FRIENDLY = 40;
/** Ab diesem Respekt (oder darunter) gilt eine Bande als feindlich. */
export const RESPECT_HOSTILE = -30;

export const RESPECT_KILL_MEMBER = -10;
export const RESPECT_TAUNT = -3;
export const RESPECT_CONTRACT = 10;
export const RESPECT_RIVAL_CONTRACT = -6;
export const RESPECT_KILL_DEBTOR = -4;
export const RESPECT_CAR_DESTROY = -4;
export const RESPECT_DEFENSE_WIN = -4;
export const RESPECT_CAPTURE_OWNER = -25;
export const RESPECT_CAPTURE_OTHER = 5;
export const RESPECT_RAID_CAMP = -10;

/** Anzahl Bandenmitglieder, die im Revier besiegt werden müssen. */
export const TAKEOVER_KILLS_REQUIRED = 4;
/** Haltezeit im Revier nach dem letzten Treffer (Sekunden). */
export const TAKEOVER_HOLD_SEC = 10;
/** Zeitlimit für einen Revierangriff, bevor er verfällt (Sekunden, 150 für Touch-Steuerung). */
export const ASSAULT_TIMEOUT_SEC = 150;
export const CAPTURE_REWARD = 200;

/** Aktive Bandenmitglieder (gesamt und pro Revier) – eng begrenzt für Handy-FPS. */
export const GANG_MAX_ACTIVE_MEMBERS = 16;
export const GANG_PATROL_MEMBERS = 3;
/** In einem eigenen Revier sind weniger Feinde unterwegs. */
export const GANG_OWNED_PATROL_MEMBERS = 1;
export const GANG_ASSAULT_SQUAD = TAKEOVER_KILLS_REQUIRED;
/** Innerhalb dieses Radius um ein Revier werden Mitglieder/Autos simuliert. */
export const GANG_ACTIVE_RADIUS = 150;
/** Ab diesem Abstand zum Spieler werden Mitglieder/Autos entfernt. */
export const GANG_DESPAWN_RADIUS = 210;

export const GANG_MEMBER_HEALTH = 65;
export const GANG_MEMBER_RADIUS = 0.85;
export const GANG_MEMBER_WALK_SPEED = 1.5;
/** Lauf-Tempo: langsamer als der Spieler-Sprint (6,9 m/s), damit man zu Fuß entkommen kann. */
export const GANG_MEMBER_RUN_SPEED = 3.1;
export const GANG_ATTACK_RANGE = 20;
export const GANG_ATTACK_INTERVAL = 1.5;
export const GANG_ATTACK_DAMAGE = 6;
/**
 * Trefferchance der Banden-Fernkampfschüsse (0..1). Vorher traf jeder Schuss zu 100 %;
 * mit mehreren Schützen war das auf dem Handy nicht überlebbar. 0,55 ≈ jeder zweite Schuss trifft.
 */
export const GANG_ATTACK_HIT_CHANCE = 0.55;
export const GANG_MELEE_RANGE = 2.2;
export const GANG_MELEE_DAMAGE = 7;
export const GANG_VEHICLE_RAM_DAMAGE = 26;
export const GANG_VEHICLE_RAM_SPEED = 4.5;
export const GANG_CAR_HEALTH = 150;
export const GANG_CAR_SPEED = 6.5;
export const GANG_CAR_RADIUS = 2.4;
export const TAUNT_RANGE = 4.5;
export const TAUNT_AGGRO_SEC = 40;
export const ASSAULT_AGGRO_SEC = 180;
export const FRIENDLY_GREET_RANGE = 11;
export const FRIENDLY_GREET_COOLDOWN_SEC = 45;

/** Einnahmen: alle 3 Minuten aktive Spielzeit 90 $ pro eigenes Revier, gedeckelt auf 270 $. */
export const INCOME_INTERVAL_SEC = 180;
export const INCOME_PER_TERRITORY = 90;
export const INCOME_MAX_PER_TICK = INCOME_PER_TERRITORY * TERRITORY_IDS.length;
/** Zusätzliche Abkühlung der Fahndung pro Sekunde im eigenen Revier. */
export const OWNED_HEAT_COOL_BONUS = 0.9;

/** Rückeroberung: nach 3 Spieltagen versucht die Bande, ein Revier zurückzuholen (Wellen). */
export const RETALIATION_DELAY_SEC = GAME_DAY_SEC * 3;
export const RETALIATION_WAVE_SIZE = 2;
export const RETALIATION_WAVE_COUNT = 2;
export const RETALIATION_WAVE_SEC = 90;
export const RETALIATION_TRIGGER_RADIUS = 115;
export const RETALIATION_CANCEL_RADIUS = 230;

/** Wellengröße: jede weitere Welle hat einen Angreifer mehr. */
export function retaliationWaveSize(waveIndex: number): number {
  const safe = Math.max(0, Math.floor(Number.isFinite(waveIndex) ? waveIndex : 0));
  return RETALIATION_WAVE_SIZE + safe;
}

/* ------------------------------------------------------------------ Speicher (additiv) */

export type TerritoryOwner = 'gang' | 'player';

export interface TerritorySave {
  owner: TerritoryOwner;
  /** Spielzeit (s) der Übernahme (0 = nie). */
  capturedAt: number;
  /** Spielzeit (s) der letzten Einnahme-Auszahlung. */
  lastIncomeAt: number;
  /** Spielzeit (s), ab der die Bande zurückerobern darf (0 = nie). */
  retakeAt: number;
  /** Einfluss der Bande (0..100). Bei 0 gehört das Revier dem Spieler. */
  gangInfluence: number;
  /** Einfluss des Spielers (0..100). */
  playerInfluence: number;
}

export interface GangSave {
  respect: Record<GangId, number>;
  territories: Record<TerritoryId, TerritorySave>;
  /** Spielzeit der letzten globalen Einnahme-Prüfung. */
  lastIncomeAt: number;
  incomeTotal: number;
  captures: number;
  contractsDone: number;
  contractsFailed: number;
  defenseWins: number;
  /** Überfälle auf Bandenlager (ab v6.1). */
  raidsDone: number;
  raidsFailed: number;
  groupsRouted: number;
  lastRaidCampId: string | null;
}

export function defaultTerritorySave(): TerritorySave {
  return { owner: 'gang', capturedAt: 0, lastIncomeAt: 0, retakeAt: 0, gangInfluence: INFLUENCE_MAX, playerInfluence: 0 };
}

export function createDefaultGangSave(): GangSave {
  return {
    respect: { kronen: 0, neon: 0, linden: 0 },
    territories: {
      kronenmarkt: defaultTerritorySave(),
      neonstrip: defaultTerritorySave(),
      lindenpark: defaultTerritorySave(),
    },
    lastIncomeAt: 0,
    incomeTotal: 0,
    captures: 0,
    contractsDone: 0,
    contractsFailed: 0,
    defenseWins: 0,
    raidsDone: 0,
    raidsFailed: 0,
    groupsRouted: 0,
    lastRaidCampId: null,
  };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export function clampRespect(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(RESPECT_MAX, Math.max(RESPECT_MIN, value)));
}

export function sanitizeGangSave(raw: unknown): GangSave {
  const source = asRecord(raw);
  const respectRaw = asRecord(source.respect);
  const respect = {
    kronen: clampRespect(clampNumber(respectRaw.kronen, 0, RESPECT_MIN, RESPECT_MAX)),
    neon: clampRespect(clampNumber(respectRaw.neon, 0, RESPECT_MIN, RESPECT_MAX)),
    linden: clampRespect(clampNumber(respectRaw.linden, 0, RESPECT_MIN, RESPECT_MAX)),
  };
  const territoriesRaw = asRecord(source.territories);
  const territories = {} as Record<TerritoryId, TerritorySave>;
  for (const id of TERRITORY_IDS) {
    const entry = asRecord(territoriesRaw[id]);
    const owner: TerritoryOwner = entry.owner === 'player' ? 'player' : 'gang';
    const capturedAt = Math.round(clampNumber(entry.capturedAt, 0, 0, 1e9));
    // Altbestand ohne Einfluss: Besitz leitet den Einfluss ab (Spieler = 0/100, Bande = 100/0).
    const hasGangInfluence = typeof entry.gangInfluence === 'number' && Number.isFinite(entry.gangInfluence);
    const hasPlayerInfluence = typeof entry.playerInfluence === 'number' && Number.isFinite(entry.playerInfluence);
    let gangInfluence = hasGangInfluence
      ? Math.round(clampNumber(entry.gangInfluence, owner === 'player' ? 0 : INFLUENCE_MAX, 0, INFLUENCE_MAX))
      : owner === 'player'
        ? 0
        : INFLUENCE_MAX;
    let playerInfluence = hasPlayerInfluence
      ? Math.round(clampNumber(entry.playerInfluence, owner === 'player' ? INFLUENCE_MAX : 0, 0, INFLUENCE_MAX))
      : owner === 'player'
        ? INFLUENCE_MAX
        : 0;
    if (owner === 'player') {
      gangInfluence = 0;
      playerInfluence = Math.max(1, playerInfluence);
    } else {
      gangInfluence = Math.max(1, gangInfluence);
      playerInfluence = Math.min(INFLUENCE_MAX - 1, playerInfluence);
    }
    territories[id] = {
      owner,
      capturedAt: owner === 'player' ? capturedAt : 0,
      lastIncomeAt: owner === 'player' ? Math.round(clampNumber(entry.lastIncomeAt, capturedAt, 0, 1e9)) : 0,
      retakeAt: owner === 'player' ? Math.round(clampNumber(entry.retakeAt, 0, 0, 1e9)) : 0,
      gangInfluence,
      playerInfluence,
    };
  }
  const lastRaidRaw = source.lastRaidCampId;
  return {
    respect,
    territories,
    lastIncomeAt: Math.round(clampNumber(source.lastIncomeAt, 0, 0, 1e9)),
    incomeTotal: Math.round(clampNumber(source.incomeTotal, 0, 0, 1e9)),
    captures: Math.round(clampNumber(source.captures, 0, 0, 1e6)),
    contractsDone: Math.round(clampNumber(source.contractsDone, 0, 0, 1e6)),
    contractsFailed: Math.round(clampNumber(source.contractsFailed, 0, 0, 1e6)),
    defenseWins: Math.round(clampNumber(source.defenseWins, 0, 0, 1e6)),
    raidsDone: Math.round(clampNumber(source.raidsDone, 0, 0, 1e6)),
    raidsFailed: Math.round(clampNumber(source.raidsFailed, 0, 0, 1e6)),
    groupsRouted: Math.round(clampNumber(source.groupsRouted, 0, 0, 1e6)),
    lastRaidCampId: isRaidCampId(lastRaidRaw) ? lastRaidRaw : null,
  };
}

/* ------------------------------------------------------------------ Respekt / Haltung */

export function stanceForRespect(respect: number): GangStance {
  const r = clampRespect(respect);
  if (r >= RESPECT_FRIENDLY) return 'friendly';
  if (r <= RESPECT_HOSTILE) return 'hostile';
  return 'neutral';
}

/** Addiert einen Respekt-Wert und begrenzt ihn auf -100..100. */
export function applyRespect(current: number, delta: number): number {
  return clampRespect(clampRespect(current) + (Number.isFinite(delta) ? delta : 0));
}

export const STANCE_LABELS: Readonly<Record<GangStance, string>> = {
  friendly: 'Freundlich',
  neutral: 'Neutral',
  hostile: 'Feindlich',
};

/** Greift die Bande ohne Provokation an? Freundliche Banden nie, feindliche im eigenen Revier. */
export function isHostileWithoutProvocation(stance: GangStance, inGangTerritory: boolean): boolean {
  return stance === 'hostile' && inGangTerritory;
}

/* ------------------------------------------------------------------ Revier-Übernahme */

export type TakeoverPhase = 'assault' | 'holding' | 'captured';

export function takeoverPhase(defeated: number, holdSec: number): TakeoverPhase {
  if (defeated < TAKEOVER_KILLS_REQUIRED) return 'assault';
  if (holdSec >= TAKEOVER_HOLD_SEC) return 'captured';
  return 'holding';
}

/**
 * Haltezeit-Fortschritt: läuft nur, wenn genug Mitglieder besiegt sind und der Spieler
 * im Revier steht. Außerhalb pausiert die Zeit, ohne Fortschritt beginnt sie von vorn.
 */
export function advanceTakeoverHold(
  holdSec: number,
  dt: number,
  defeated: number,
  playerInZone: boolean,
): number {
  const safeHold = Number.isFinite(holdSec) ? Math.max(0, holdSec) : 0;
  if (defeated < TAKEOVER_KILLS_REQUIRED) return 0;
  if (!playerInZone) return Math.min(TAKEOVER_HOLD_SEC, safeHold);
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  return Math.min(TAKEOVER_HOLD_SEC, safeHold + step);
}

export function inTerritory(def: TerritoryDef, x: number, z: number, extra = 0): boolean {
  const dx = x - def.x;
  const dz = z - def.z;
  const r = def.radius + extra;
  return dx * dx + dz * dz <= r * r;
}

export function ownedTerritoryAt(
  territories: Readonly<Record<TerritoryId, TerritorySave>>,
  x: number,
  z: number,
): TerritoryDef | null {
  for (const id of TERRITORY_IDS) {
    const def = TERRITORIES[id];
    if (territories[id].owner === 'player' && inTerritory(def, x, z)) return def;
  }
  return null;
}

export function countOwnedTerritories(territories: Readonly<Record<TerritoryId, TerritorySave>>): number {
  return TERRITORY_IDS.filter((id) => territories[id].owner === 'player').length;
}

/** Übernahme in den Save schreiben (Respekt-Werte werden mit übernommen). */
export function claimTerritoryInSave(
  save: GangSave,
  territoryId: TerritoryId,
  nowSec: number,
): GangSave {
  const def = TERRITORIES[territoryId];
  const respect = { ...save.respect };
  respect[def.gangId] = applyRespect(respect[def.gangId], RESPECT_CAPTURE_OWNER);
  for (const other of GANG_IDS) {
    if (other !== def.gangId) respect[other] = applyRespect(respect[other], RESPECT_CAPTURE_OTHER);
  }
  const now = Math.max(0, Number.isFinite(nowSec) ? Math.round(nowSec) : 0);
  return {
    ...save,
    respect,
    captures: save.captures + 1,
    territories: {
      ...save.territories,
      [territoryId]: {
        owner: 'player',
        capturedAt: now,
        lastIncomeAt: now,
        retakeAt: now + RETALIATION_DELAY_SEC,
        gangInfluence: 0,
        playerInfluence: INFLUENCE_MAX,
      },
    },
  };
}

/* ------------------------------------------------------------------ Einnahmen (gedeckelt) */

export interface IncomeResult {
  due: boolean;
  payout: number;
  owned: number;
}

/**
 * Einnahmen-Prüfung: zahlt höchstens einmal pro Intervall (kein Nachholen mehrerer
 * Intervalle → kein Offline-/AFK-Exploit) und deckelt die Summe pro Auszahlung.
 */
export function computeIncomePayout(
  ownedTerritories: number,
  secondsSinceLastPayout: number,
  intervalSec = INCOME_INTERVAL_SEC,
  perTerritory = INCOME_PER_TERRITORY,
  maxPerTick = INCOME_MAX_PER_TICK,
): IncomeResult {
  const owned = Math.max(0, Math.floor(Number.isFinite(ownedTerritories) ? ownedTerritories : 0));
  const elapsed = Number.isFinite(secondsSinceLastPayout) ? secondsSinceLastPayout : 0;
  if (owned <= 0 || elapsed < intervalSec) return { due: false, payout: 0, owned };
  const payout = Math.min(Math.max(0, maxPerTick), owned * Math.max(0, perTerritory));
  return { due: payout > 0, payout, owned };
}

/* ------------------------------------------------------------------ Rückeroberung */

export function retaliationDue(
  territory: TerritorySave,
  nowSec: number,
  stance: GangStance,
  enabled: boolean,
): boolean {
  if (!enabled) return false;
  if (territory.owner !== 'player') return false;
  if (stance === 'friendly') return false;
  return territory.retakeAt > 0 && nowSec >= territory.retakeAt;
}

/** Ergebnis einer Rückeroberungs-Welle in den Save schreiben. */
export function applyRetaliationResult(
  save: GangSave,
  territoryId: TerritoryId,
  outcome: 'defended' | 'lost',
  nowSec: number,
): GangSave {
  const def = TERRITORIES[territoryId];
  const now = Math.max(0, Number.isFinite(nowSec) ? Math.round(nowSec) : 0);
  if (outcome === 'defended') {
    const respect = { ...save.respect };
    respect[def.gangId] = applyRespect(respect[def.gangId], RESPECT_DEFENSE_WIN);
    return {
      ...save,
      respect,
      defenseWins: save.defenseWins + 1,
      territories: {
        ...save.territories,
        [territoryId]: {
          ...save.territories[territoryId],
          retakeAt: now + RETALIATION_DELAY_SEC,
          gangInfluence: 0,
          playerInfluence: applyInfluenceCap(save.territories[territoryId].playerInfluence + INFLUENCE_DELTAS.defenseWin.player),
        },
      },
    };
  }
  return {
    ...save,
    territories: {
      ...save.territories,
      [territoryId]: defaultTerritorySave(),
    },
  };
}

/* ------------------------------------------------------------------ Banden-Aufträge */

export interface ContractOfferDef {
  id: string;
  gangId: GangId;
  kind: ContractKind;
  title: string;
  kindLabel: string;
  tagline: string;
  /** Start-/Zielpunkt (Lieferung: Abholung; Rennen: erster Checkpoint; Eintreiber: Ziel). */
  start: TerritoryVec;
  /** Nur Lieferung: Abgabeort. */
  dropoff?: TerritoryVec & { label: string };
  /** Nur Rennen: Checkpoints in Reihenfolge. */
  checkpoints?: readonly (TerritoryVec & { label: string })[];
  /** Nur Eintreiber: Zielort mit rivalisierenden Schuldnern. */
  collectPoint?: TerritoryVec & { label: string };
  rivalGangId: GangId | null;
  timeLimitSec: number;
  reward: number;
}

export const CONTRACT_DELIVERY_REWARD = 260;
export const CONTRACT_RACE_REWARD = 340;
export const CONTRACT_COLLECT_REWARD = 300;
export const CONTRACT_DELIVERY_TIME_SEC = 150;
export const CONTRACT_RACE_TIME_SEC = 110;
export const CONTRACT_COLLECT_TIME_SEC = 140;
export const CONTRACT_PICKUP_RADIUS = 8;
export const CONTRACT_DROPOFF_RADIUS = 10;
export const CONTRACT_CHECKPOINT_RADIUS = 13;
export const CONTRACT_COLLECT_SPAWN_RADIUS = 70;
export const CONTRACT_COLLECT_TARGETS = 2;

export const CONTRACT_OFFERS: readonly ContractOfferDef[] = [
  {
    id: 'kronen-delivery',
    gangId: 'kronen',
    kind: 'delivery',
    title: 'Vorratslieferung',
    kindLabel: 'Lieferung',
    tagline: 'Hol die Kiste am Kronenmarkt ab und bring sie mit dem Auto zum Hafenkai Eisenkai.',
    start: { x: TERRITORIES.kronenmarkt.hangout.x, z: TERRITORIES.kronenmarkt.hangout.z },
    dropoff: { x: -240, z: 560, label: 'Hafenkai Eisenkai' },
    rivalGangId: null,
    timeLimitSec: CONTRACT_DELIVERY_TIME_SEC,
    reward: CONTRACT_DELIVERY_REWARD,
  },
  {
    id: 'neon-race',
    gangId: 'neon',
    kind: 'race',
    title: 'Bandenrennen Neon Strip',
    kindLabel: 'Rennen',
    tagline: 'Fahr mit einem Auto vier Checkpoints rund um den Neon Strip ab – schneller als die Zeit.',
    start: { x: 640, z: -160 },
    checkpoints: [
      { x: 640, z: -160, label: 'Checkpoint 1 – Nordende' },
      { x: 640, z: 80, label: 'Checkpoint 2 – Strip' },
      { x: 720, z: 80, label: 'Checkpoint 3 – Ostseite' },
      { x: 720, z: -160, label: 'Checkpoint 4 – Casino-Nord' },
    ],
    rivalGangId: null,
    timeLimitSec: CONTRACT_RACE_TIME_SEC,
    reward: CONTRACT_RACE_REWARD,
  },
  {
    id: 'linden-collect',
    gangId: 'linden',
    kind: 'collect',
    title: 'Schuldeintreiber',
    kindLabel: 'Eintreiben',
    tagline: 'Zwei Schuldner der Kronenjungs zahlen nicht – treib die Schuld am Kronenmarkt ein.',
    start: { x: -160, z: -640 },
    collectPoint: { x: -160, z: -640, label: 'Kronenmarkt – Schuldner' },
    rivalGangId: 'kronen',
    timeLimitSec: CONTRACT_COLLECT_TIME_SEC,
    reward: CONTRACT_COLLECT_REWARD,
  },
];

export function contractOfferById(id: string): ContractOfferDef | null {
  return CONTRACT_OFFERS.find((offer) => offer.id === id) ?? null;
}

export function contractOfferForGang(gangId: GangId): ContractOfferDef {
  return CONTRACT_OFFERS.find((offer) => offer.gangId === gangId) ?? CONTRACT_OFFERS[0]!;
}

export interface ContractTarget {
  x: number;
  z: number;
  label: string;
}

/**
 * Aktuelles Navigationsziel eines Auftrags:
 * - delivery: Stage 0 = Abholung, Stage 1 = Abgabe
 * - race: Stage = Index des nächsten Checkpoints
 * - collect: immer der Schuldner-Ort
 */
export function contractTarget(offer: ContractOfferDef, stage: number): ContractTarget | null {
  if (offer.kind === 'delivery') {
    if (stage <= 0) return { x: offer.start.x, z: offer.start.z, label: 'Abholung: Vorräte' };
    if (!offer.dropoff) return null;
    return { x: offer.dropoff.x, z: offer.dropoff.z, label: `Abgabe: ${offer.dropoff.label}` };
  }
  if (offer.kind === 'race') {
    const list = offer.checkpoints ?? [];
    const cp = list[Math.max(0, Math.min(list.length - 1, Math.floor(stage)))];
    if (!cp) return null;
    return { x: cp.x, z: cp.z, label: cp.label };
  }
  if (!offer.collectPoint) return null;
  return { x: offer.collectPoint.x, z: offer.collectPoint.z, label: offer.collectPoint.label };
}

/** Braucht der aktuelle Auftragsschritt ein Fahrzeug? */
export function contractNeedsVehicle(offer: ContractOfferDef, stage: number): boolean {
  if (offer.kind === 'race') return true;
  if (offer.kind === 'delivery') return stage >= 1;
  return false;
}

export function contractKindLabel(kind: ContractKind): string {
  if (kind === 'delivery') return 'Lieferung';
  if (kind === 'race') return 'Rennen';
  return 'Eintreiben';
}

/** Respekt-Änderung eines abgeschlossenen Auftrags als Paar (Auftraggeber, Rivale). */
export function contractRespectDelta(offer: ContractOfferDef): Array<{ gangId: GangId; delta: number }> {
  const list: Array<{ gangId: GangId; delta: number }> = [
    { gangId: offer.gangId, delta: RESPECT_CONTRACT },
  ];
  if (offer.rivalGangId) list.push({ gangId: offer.rivalGangId, delta: RESPECT_RIVAL_CONTRACT });
  return list;
}

/* ------------------------------------------------------------------ Einfluss-Kontrolle (v6.1) */

export function applyInfluenceCap(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(INFLUENCE_MAX, Math.max(0, value)));
}

export interface InfluenceResult {
  save: GangSave;
  gangInfluence: number;
  playerInfluence: number;
  /** Wahr, wenn der Einfluss der Bande in diesem Schritt auf 0 gefallen ist. */
  captured: boolean;
}

/**
 * Einfluss-Änderung in einem Revier: senkt den Banden-Einfluss, hebt den Spieler-Einfluss.
 * Fällt der Banden-Einfluss auf 0 (oder darunter), gehört das Revier dem Spieler
 * (Übernahme inkl. Respekt, Zähler und Rückeroberungs-Frist).
 */
export function applyInfluenceEvent(
  save: GangSave,
  territoryId: TerritoryId,
  kind: InfluenceEventKind,
  nowSec: number,
): InfluenceResult {
  const entry = save.territories[territoryId];
  if (!entry) return { save, gangInfluence: 0, playerInfluence: 0, captured: false };
  const delta = INFLUENCE_DELTAS[kind] ?? { gang: 0, player: 0 };
  if (entry.owner === 'player') {
    const playerInfluence = applyInfluenceCap(entry.playerInfluence + Math.max(0, delta.player));
    const next: GangSave = {
      ...save,
      territories: {
        ...save.territories,
        [territoryId]: { ...entry, owner: 'player', gangInfluence: 0, playerInfluence: Math.max(1, playerInfluence) },
      },
    };
    return { save: next, gangInfluence: 0, playerInfluence: Math.max(1, playerInfluence), captured: false };
  }
  const gangInfluence = applyInfluenceCap(entry.gangInfluence + delta.gang);
  const playerInfluence = Math.min(INFLUENCE_MAX - 1, applyInfluenceCap(entry.playerInfluence + Math.max(0, delta.player)));
  if (gangInfluence <= 0) {
    const claimed = claimTerritoryInSave(save, territoryId, nowSec);
    const capturedEntry: TerritorySave = { ...claimed.territories[territoryId], gangInfluence: 0, playerInfluence: INFLUENCE_MAX };
    return {
      save: { ...claimed, territories: { ...claimed.territories, [territoryId]: capturedEntry } },
      gangInfluence: 0,
      playerInfluence: INFLUENCE_MAX,
      captured: true,
    };
  }
  const next: GangSave = {
    ...save,
    territories: {
      ...save.territories,
      [territoryId]: { ...entry, gangInfluence, playerInfluence },
    },
  };
  return { save: next, gangInfluence, playerInfluence, captured: false };
}

/** Erfolgreicher Überfall: Einfluss-Verlust im Revier, Respekt-Verlust, Zähler und letztes Lager. */
export function applyRaidVictory(save: GangSave, campId: string, nowSec: number): InfluenceResult {
  const camp = raidCampById(campId);
  if (!camp) {
    const entry = save.territories.kronenmarkt;
    return { save, gangInfluence: entry.gangInfluence, playerInfluence: entry.playerInfluence, captured: false };
  }
  const result = applyInfluenceEvent(save, camp.territoryId, 'raid', nowSec);
  const respect = { ...result.save.respect };
  respect[camp.gangId] = applyRespect(respect[camp.gangId], RESPECT_RAID_CAMP);
  const next: GangSave = {
    ...result.save,
    respect,
    raidsDone: result.save.raidsDone + 1,
    lastRaidCampId: camp.id,
  };
  return { ...result, save: next };
}

/** Fehlgeschlagener/abgebrochener Überfall: nur der Fehlversuch wird gezählt. */
export function applyRaidFailure(save: GangSave): GangSave {
  return { ...save, raidsFailed: save.raidsFailed + 1 };
}
