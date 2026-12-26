// Europa-Krone – alle Balance-Zahlen an einem Ort.
// 1 Tick = 1 Spieltag = 75 Sekunden (v8.1; vorher 20 s). Keine Zufallswerte.
// Tempo: 10 Minuten Spielzeit sind so 8 Tage. Jeder Tag hat genug Zeit zum Bauen,
// Ereignisse zu lesen und Truppen zu schicken, ohne dass man ewig wartet.

import type {UnitCount, UnitType} from './types';

// --- Zeit ---

export const TICK_SECONDS = 75;
export const TICKS_PER_DAY = 1;

// --- Startwerte ---

// Startgeld 600 reicht in den ersten 3 Tagen fuer einen Stadtausbau (240) plus
// Verteidigung oder 2 Infanterie, aber nicht fuer Forschung und Ausbau zusammen.
export const START_MONEY = 600;
// 2.000 Mannstaerke = 2 Infanterie sofort; weitere Truppen brauchen Zuwachs.
export const START_MANPOWER = 2000;
export const START_POLITICAL_POWER = 100;
export const MAX_POLITICAL_POWER = 300;
/** Starttruppen: 30 Einheiten Infanterie = 30.000 Soldaten, verteilt auf die Startstaedte. */
export const START_INFANTRY_UNITS = 30;
export const START_CITY_LEVEL = 1;
export const START_DEFENSE_LEVEL = 2;

// --- Einkommen ---

/** Grund-Einkommen pro Tick und Nation. */
export const BASE_INCOME = 15;
/** Einkommen pro Tag je Stadtstufe (Index = Stufe - 1). Zwei Staedte auf Stufe 1 geben 45 Geld/Tag. */
export const CITY_INCOME: readonly number[] = [15, 24, 35, 50, 70, 96, 130, 175, 230, 300];

/** Mannstaerke-Zuwachs pro Tick: Grundwert pro Stadt + je Stadtstufe + Bevoelkerung/15000. */
export const MANPOWER_BASE_PER_CITY = 50;
export const MANPOWER_PER_CITY_LEVEL = 20;
export const MANPOWER_POP_DIVISOR = 20000;

// --- Staedte ---

export const MIN_CITY_LEVEL = 1;
export const MAX_CITY_LEVEL = 10;
export const MIN_DEFENSE_LEVEL = 1;
export const MAX_DEFENSE_LEVEL = 10;

/**
 * Kosten fuer den Ausbau von Stufe L auf L+1 (Index = aktuelle Stufe).
 * Index 0 ist unbenutzt (Stufe 0 gibt es nicht).
 */
export const CITY_UPGRADE_COST: readonly number[] = [0, 240, 360, 540, 780, 1100, 1500, 2100, 2900, 4000];
/** Mannstaerke-Kosten je Stadtausbau (gleich fuer jede Stufe). */
export const CITY_UPGRADE_MANPOWER_COST = 200;

/** Kosten fuer Verteidigung D -> D+1 (Index = aktuelle Verteidigung). */
export const DEFENSE_UPGRADE_COST: readonly number[] = [0, 130, 200, 290, 400, 530, 690, 870, 1070, 1300];
/** Heimvorteil: jeder Verteidiger bekommt diesen Bonus in Prozent. */
export const BASE_DEFENSE_BONUS_PCT = 20;
/** Verteidigungsbonus in Prozent je Verteidigungsstufe (Index = Stufe - 1). */
export const DEFENSE_BONUS_PCT: readonly number[] = [0, 8, 16, 24, 32, 40, 48, 56, 64, 72];
/** Zusaetzlicher Verteidigungsbonus in Prozent je Stadtstufe (Index = Stufe - 1). */
export const CITY_LEVEL_DEFENSE_BONUS_PCT: readonly number[] = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36];

/** Stadtstufe, die fuer den Bau von Flugzeugen mindestens noetig ist? Nein: Flughafen genuegt. */
export const AIRPORT_REQUIRED_FOR_AIRCRAFT = true;
export const HARBOR_REQUIRED_FOR_BATTLESHIP = true;

// --- Einheiten ---

export interface UnitDef {
  id: UnitType;
  name: string;
  /** Kurze Rolle: Staerken und Schwaechen fuer die Anzeige. */
  description: string;
  /** Kosten in Geld. */
  money: number;
  /** Kosten in Mannstaerke (Soldaten). */
  manpower: number;
  /** Zaehigkeit je Einheit (Rest-Schaden, den eine Einheit aushaelt). */
  strength: number;
  /** Angriff: Kampfkraft, wenn die Einheit angreift. */
  attack: number;
  /** Verteidigung: Kampfkraft, wenn die Einheit verteidigt. */
  defense: number;
  /** Bauzeit in Ticks. */
  buildTicks: number;
  /** Max. Schritte (Staedte-Hops) fuer Landwege; 2 = Flugzeug. */
  maxHops: number;
  /** Nur von Hafen zu Hafen. */
  harborToHarbor: boolean;
  /** Braucht einen Flughafen in der Zielstadt (Flugzeug). */
  needsAirport: boolean;
  /** Braucht einen Hafen in der Baustadt (Schlachtschiff). */
  needsHarbor: boolean;
  /** Feste Fahrtzeit in Ticks fuer Seeweg (Hafen zu Hafen). */
  seaTicks: number;
}

export const UNIT_DEFS: Record<UnitType, UnitDef> = {
  infantry: {
    id: 'infantry',
    name: 'Infanterie',
    description: 'Billig und schnell. Stark in Städten und beim Verteidigen.',
    money: 50,
    manpower: 1000,
    strength: 10,
    attack: 10,
    defense: 10,
    buildTicks: 2,
    maxHops: 1,
    harborToHarbor: false,
    needsAirport: false,
    needsHarbor: false,
    seaTicks: 0,
  },
  tank: {
    id: 'tank',
    name: 'Panzer',
    description: 'Teuer, stark im offenen Feld. Schwach in Städten und gegen Flugzeuge.',
    money: 200,
    manpower: 500,
    strength: 38,
    attack: 44,
    defense: 32,
    buildTicks: 3,
    maxHops: 1,
    harborToHarbor: false,
    needsAirport: false,
    needsHarbor: false,
    seaTicks: 0,
  },
  artillery: {
    id: 'artillery',
    name: 'Artillerie',
    description: 'Mittel. Stark gegen Verteidigung, langsam. Allein schwach.',
    money: 160,
    manpower: 650,
    strength: 24,
    attack: 34,
    defense: 16,
    buildTicks: 3,
    maxHops: 1,
    harborToHarbor: false,
    needsAirport: false,
    needsHarbor: false,
    seaTicks: 0,
  },
  aircraft: {
    id: 'aircraft',
    name: 'Flugzeug',
    description: 'Teuer und schnell. Stark gegen Panzer und Artillerie. Braucht einen Flughafen.',
    money: 260,
    manpower: 300,
    strength: 36,
    attack: 56,
    defense: 30,
    buildTicks: 4,
    maxHops: 2,
    harborToHarbor: false,
    needsAirport: true,
    needsHarbor: false,
    seaTicks: 0,
  },
  battleship: {
    id: 'battleship',
    name: 'Schlachtschiff',
    description: 'Stark gegen Artillerie. Braucht einen Hafen.',
    money: 400,
    manpower: 1500,
    strength: 60,
    attack: 60,
    defense: 45,
    buildTicks: 6,
    maxHops: 0,
    harborToHarbor: true,
    needsAirport: false,
    needsHarbor: true,
    seaTicks: 2,
  },
};

// --- Kampf-Tabellen: Typ gegen Typ und Stadt-Gelaende ---

/**
 * Wie gut Einheit A gegen Einheit B kaempft (1 = neutral).
 * Angreifer nutzt den Wert A gegen B, Verteidiger den Wert B gegen A.
 */
export const UNIT_EFFECTIVENESS: Record<UnitType, Record<UnitType, number>> = {
  infantry: {infantry: 1.0, tank: 0.8, artillery: 1.3, aircraft: 0.75, battleship: 0.7},
  tank: {infantry: 1.25, tank: 1.0, artillery: 1.35, aircraft: 0.45, battleship: 0.8},
  artillery: {infantry: 1.2, tank: 1.3, artillery: 1.0, aircraft: 0.4, battleship: 1.35},
  aircraft: {infantry: 1.4, tank: 1.7, artillery: 1.6, aircraft: 1.0, battleship: 1.0},
  battleship: {infantry: 0.9, tank: 1.0, artillery: 1.3, aircraft: 0.6, battleship: 1.0},
};

/** Angriffs-Faktor beim Sturm auf eine Stadt (Panzer schwach in Staedten, Artillerie stark gegen Verteidigung). */
export const CITY_ATTACK_FACTORS: Record<UnitType, number> = {
  infantry: 1.0,
  tank: 0.6,
  artillery: 1.25,
  aircraft: 1.0,
  battleship: 1.0,
};

/** Verteidigungs-Faktor in einer Stadt (Infanterie stark, Panzer und Flugzeuge schwach). */
export const CITY_DEFENSE_FACTORS: Record<UnitType, number> = {
  infantry: 1.3,
  tank: 0.75,
  artillery: 0.85,
  aircraft: 0.75,
  battleship: 1.0,
};

/** Zusatz-Faktor fuer Flugzeuge gegen Infanterie in Staedten (Haeuser schuetzen). */
export const AIRCRAFT_VS_INFANTRY_CITY_FACTOR = 0.45;
/** Artillerie ohne Schutz (keine Infanterie/Panzer/Schiff) verteidigt deutlich schwaecher. */
export const ARTILLERY_ALONE_DEFENSE_FACTOR = 0.6;

export const UNIT_TYPES: readonly UnitType[] = ['infantry', 'tank', 'artillery', 'aircraft', 'battleship'];

/** Feste Reihenfolge, in der Verluste abgezogen werden (schwaechste zuerst). */
export const CASUALTY_ORDER: readonly UnitType[] = ['infantry', 'artillery', 'tank', 'aircraft', 'battleship'];

/** Obergrenze fuer Einheiten eines Typs in einer Stadt (Schutz vor Unsinnswerten). */
export const MAX_UNITS_PER_CITY = 1000000;
/** Obergrenze fuer einen einzelnen Bauauftrag. */
export const MAX_BUILD_COUNT = 100;

// --- Kampf ---

/** Anteil der eigenen Kampfkraft, der pro Runde als Schaden beim Gegner ankommt. */
export const COMBAT_ROUND_FACTOR = 0.3;
/** Mindestschaden pro Runde, wenn die eigene Kampfkraft > 0 ist. */
export const COMBAT_MIN_DAMAGE = 1;
/** Sicherheitsgrenze fuer Runden in einer einzelnen Schlacht (deterministisch). */
export const MAX_COMBAT_ROUNDS = 200;

// --- Forschung ---

export interface TechEffect {
  incomePct?: number;
  manpowerPct?: number;
  /** Positive Werte verkuerzen die Bauzeit prozentual (25 = 25 % schneller). */
  buildSpeedPct?: number;
  /** v5.16: Positive Werte verkuerzen Marsch- und Einsatzzeit prozentual (25 = 25 % schneller). */
  marchSpeedPct?: number;
  /** Angriff fuer alle Einheiten. */
  attackPct?: number;
  infantryAttackPct?: number;
  tankAttackPct?: number;
  artilleryAttackPct?: number;
  aircraftAttackPct?: number;
  battleshipAttackPct?: number;
  defensePct?: number;
  /** Negative Werte machen Einheiten billiger. */
  unitCostPct?: number;
  politicalPowerPerTick?: number;
}

export interface TechDef {
  id: string;
  name: string;
  description: string;
  cost: number;
  researchTicks: number;
  effect: TechEffect;
}

export const TECHS: readonly TechDef[] = [
  {
    id: 'agriculture',
    name: 'Landwirtschaft',
    description: '+20 % Einkommen',
    cost: 400,
    researchTicks: 5,
    effect: {incomePct: 20},
  },
  {
    id: 'conscription',
    name: 'Wehrpflicht',
    description: '+25 % Mannstaerke-Zuwachs',
    cost: 450,
    researchTicks: 5,
    effect: {manpowerPct: 25},
  },
  {
    id: 'logistics',
    name: 'Logistik',
    description: '-25 % Bauzeit fuer Einheiten',
    cost: 500,
    researchTicks: 6,
    effect: {buildSpeedPct: 25},
  },
  {
    id: 'steel',
    name: 'Stahlindustrie',
    description: '+20 % Angriff fuer Panzer',
    cost: 600,
    researchTicks: 6,
    effect: {tankAttackPct: 20},
  },
  {
    id: 'infantryDoctrine',
    name: 'Infanterie-Doktrin',
    description: '+25 % Angriff fuer Infanterie',
    cost: 450,
    researchTicks: 5,
    effect: {infantryAttackPct: 25},
  },
  {
    id: 'airDoctrine',
    name: 'Luftkriegs-Doktrin',
    description: '+25 % Angriff fuer Flugzeuge',
    cost: 650,
    researchTicks: 6,
    effect: {aircraftAttackPct: 25},
  },
  {
    id: 'navalDoctrine',
    name: 'Seekriegs-Doktrin',
    description: '+25 % Angriff fuer Schlachtschiffe',
    cost: 650,
    researchTicks: 6,
    effect: {battleshipAttackPct: 25},
  },
  {
    id: 'radar',
    name: 'Radar',
    description: '+15 % Verteidigung',
    cost: 550,
    researchTicks: 6,
    effect: {defensePct: 15},
  },
  {
    id: 'totalWar',
    name: 'Totale Mobilmachung',
    description: '+15 % Angriff fuer alle Einheiten',
    cost: 900,
    researchTicks: 10,
    effect: {attackPct: 15},
  },
  {
    id: 'statecraft',
    name: 'Staatskunst',
    description: '+1 politische Macht pro Tick',
    cost: 600,
    researchTicks: 6,
    effect: {politicalPowerPerTick: 1},
  },
  // v5.16: Militaer-Upgrades, die im Militaer-Panel erforscht werden.
  {
    id: 'veteranInfantry',
    name: 'Stärkere Infanterie',
    description: '+30 % Angriff für Infanterie',
    cost: 500,
    researchTicks: 5,
    effect: {infantryAttackPct: 30},
  },
  {
    id: 'heavyArtillery',
    name: 'Bessere Artillerie',
    description: '+30 % Angriff für Artillerie',
    cost: 550,
    researchTicks: 6,
    effect: {artilleryAttackPct: 30},
  },
  {
    id: 'rapidMarch',
    name: 'Schnellere Truppen',
    description: '50 % schnellere Märsche und Einsätze',
    cost: 600,
    researchTicks: 6,
    effect: {marchSpeedPct: 50},
  },
  {
    id: 'fieldFortification',
    name: 'Mehr Verteidigung',
    description: '+20 % Verteidigung',
    cost: 600,
    researchTicks: 6,
    effect: {defensePct: 20},
  },
];

export const TECH_BY_ID: Record<string, TechDef> = Object.fromEntries(TECHS.map((tech) => [tech.id, tech]));

/** v7.4: Shop-Upgrades. Sie laufen ueber dasselbe technologies-Feld wie Forschungen,
 *  stehen aber nicht in TECHS und tauchen daher nicht im Forschungs-Panel auf. */
export const SHOP_TECHS: readonly TechDef[] = [
    {
      id: 'shopWirtschaft',
      name: 'Wirtschafts-Ausbau',
      description: '+12 % Gold pro Tag',
      cost: 0,
      researchTicks: 0,
      effect: {incomePct: 12},
    },
    {
      id: 'shopAngriff',
      name: 'Stärkere Truppen',
      description: '+10 % Angriff',
      cost: 0,
      researchTicks: 0,
      effect: {attackPct: 10},
    },
    {
      id: 'shopRekrutierung',
      name: 'Schnellere Rekrutierung',
      description: '+25 % Bautempo',
      cost: 0,
      researchTicks: 0,
      effect: {buildSpeedPct: 25},
    },
    {
      id: 'shopVerteidigung',
      name: 'Mehr Verteidigung',
      description: '+15 % Verteidigung',
      cost: 0,
      researchTicks: 0,
      effect: {defensePct: 15},
    },
    {
      id: 'shopGoldMacht',
      name: 'Gold gegen Macht',
      description: 'Sofort +50 Politische Macht',
      cost: 0,
      researchTicks: 0,
      effect: {},
    }
];

export const SHOP_TECH_BY_ID: Record<string, TechDef> = Object.fromEntries(SHOP_TECHS.map((tech) => [tech.id, tech]));


/** v5.16: Technologien, die im Militaer-Panel zum Erforschen angeboten werden. */
export const MILITAER_TECH_IDS: readonly string[] = [
  'veteranInfantry',
  'heavyArtillery',
  'rapidMarch',
  'fieldFortification',
];

/** Forschungszeit-Bonus gibt es nicht; Forschung laeuft immer volle Zeit. */
export const MAX_TECH_TICKS = 1000;

// --- Politik / Diplomatie ---

export const POLITICAL_POWER_PER_TICK = 1;
export const PP_COST_DECLARE_WAR = 30;
export const PP_COST_OFFER_ALLIANCE = 15;
export const PP_COST_BREAK_ALLIANCE = 50;
export const PP_COST_OFFER_PEACE = 10;
export const PP_COST_OFFER_PACT = 10;
export const PP_COST_BREAK_PACT = 25;
export const PP_COST_ASK_HELP = 15;

/** Vorbereitungszeit fuer einen Buendnisbruch in Ticks (60 Sekunden). */
export const ALLIANCE_BREAK_PREP_TICKS = 60;
/** Waffenruhe nach einem Friedensvertrag: so viele Ticks keine neue Kriegserklaerung. */
export const TRUCE_TICKS = 5;
/** Angebote (Buendnis/Frieden/Pakt) verfallen nach so vielen Ticks. */
export const OFFER_EXPIRE_TICKS = 60;
/** v7.8: KI-Angebote an den Spieler verfallen nach so vielen Tagen und kommen nicht zu oft. */
export const KI_ANGEBOT_FRIST_TICKS = 3;
export const KI_ANGEBOT_PAUSE_TICKS = 4;
/** v7.8: Handelsabkommen. */
export const TRADE_GOLD_PER_DAY = 10;
/** v9.0: Sofort-Gold beim Abschluss eines Handelsabkommens (für beide Seiten). */
export const TRADE_SIGNING_GOLD = 20;
export const TRADE_DURATION_TICKS = 5;
export const TRADE_OFFER_EXPIRE_TICKS = 3;
export const TRADE_COOLDOWN_TICKS = 8;
export const MIN_TRUST_FOR_TRADE = 5;
/** So viele Ticks gilt ein Nichtangriffspakt. */
export const PACT_DURATION_TICKS = 30;
/** Nach einem Buendnisbruch fuehrt der Verratene so viele Ticks Krieg ohne Friedensangebot. */
export const ALLIANCE_BETRAYAL_WAR_TICKS = 30;
/** Nach einem abgelehnten Friedensangebot Pause, bevor dieselbe KI wieder anfragt. */
export const PEACE_REJECT_COOLDOWN_TICKS = 12;

/** Reparationen bei Frieden: hoechstens 75 % des Geldes des Zahlers. */
export const MAX_REPARATIONS_PCT = 75;

export const START_TRUST = 50;
export const MIN_TRUST_FOR_ALLIANCE = 20;
export const TRUST_ON_DECLARE_WAR = -30;
export const TRUST_ON_ALLIANCE = 15;
export const TRUST_ON_BREAK_ALLIANCE = -50;
export const TRUST_ON_PEACE = 5;
export const TRUST_ON_PACT = 5;
export const TRUST_ON_BREAK_PACT = -30;
/** Alle anderen Nationen verlieren so viel Vertrauen zum Buendnisbrecher. */
export const TRUST_PENALTY_BETRAYAL_OTHERS = -10;

// --- Ruf (0..100) ---

export const START_REPUTATION = 50;
export const MIN_REPUTATION = 0;
export const MAX_REPUTATION = 100;
/** Alle so vielen Ticks steigt der Ruf im Frieden bzw. sinkt im Krieg. */
export const REPUTATION_STEP_TICKS = 5;
export const REPUTATION_PEACE_GAIN = 1;
export const REPUTATION_WAR_LOSS = 1;
export const REPUTATION_ON_DECLARE_WAR = -8;
export const REPUTATION_ON_BREAK_ALLIANCE = -20;
export const REPUTATION_ON_BREAK_PACT = -10;
export const REPUTATION_ON_PEACE = 3;
export const REPUTATION_ON_PACT = 2;
/** Ab diesem Ruf gilt ein Land als geachtet (KI nimmt Angebote eher an). */
export const REPUTATION_HIGH = 65;
/** Unter diesem Ruf gilt ein Land als unzuverlaessig (KI schliesst sich zusammen). */
export const REPUTATION_LOW = 30;
export const MIN_TRUST_FOR_PACT = 10;

// --- KI-Diplomatie ---
export const AI_DIPLO_INTERVAL_TICKS = 4;
export const AI_PEACE_OFFER_INTERVAL_TICKS = 7;
export const AI_OFFER_COOLDOWN_TICKS = 15;
/** So lange darf ein Krieg dauern, bis die KI von sich aus Frieden anbietet. */
export const AI_WAR_LONG_TICKS = 20;
/** Ist die KI so viel schwaecher, bietet sie Frieden an. */
export const AI_PEACE_WHEN_LOSING_RATIO = 0.7;
/** Ist die KI so viel staerker, lehnt sie Frieden vom Gegner ab. */
export const AI_REJECT_PEACE_WHEN_AHEAD_RATIO = 1.35;
export const AI_HELP_REQUEST_TICKS = 10;

// --- Krieg / Eroberung ---

/** Beute bei einer eroberten Stadt: Grundwert plus Betrag je Stadtstufe. */
export const CONQUEST_LOOT_BASE = 100;
export const CONQUEST_LOOT_PER_CITY_LEVEL = 40;
/** Besatzung kostet Truppen: so viel Prozent der Rest-Kampfkraft gehen beim Einmarsch verloren. */
export const CONQUEST_OCCUPATION_LOSS_PCT = 10;

/** Ein Krieg ist gratis; jeder weitere gleichzeitige Krieg kostet Einkommen (unzufriedene Buerger). */
export const WAR_EXHAUSTION_FREE_WARS = 1;
export const WAR_EXHAUSTION_PENALTY_PCT = 20;
export const WAR_EXHAUSTION_MAX_PCT = 50;

// --- KI-Kriegsregeln (Kernregeln, gelten fuer alle KI-Laender) ---

/** Ab diesem Spieltag darf eine KI-Krieg fuehren. Starke frueher, schwache spaeter. */
export const AI_WAR_START_DAY: Record<'schwach' | 'mittel' | 'stark', number> = {
  stark: 5,
  mittel: 6,
  schwach: 9,
};
export type AiStaerke = keyof typeof AI_WAR_START_DAY;
/** KI mit KI-Verbuendetem laesst den Spieler bis zu diesem Tag in Ruhe (kein sofortiges Ueberrennen). */
export const AI_ALLIED_WAR_START_DAY = 10;
/** So viel staerker muss die KI an der Grenze sein, bevor sie einen Krieg beginnt. */
export const AI_WAR_READY_RATIO = 1.15;
/** So viel staerker muss eine angreifende KI-Stadt sein, um einen Angriff zu befehlen. */
export const AI_ATTACK_RATIO = 1.05;
/** Eine KI beginnt nur dann einen neuen Krieg, wenn das Ziel noch in keinem anderen Krieg steckt. */
export const AI_MAX_WARS_ON_TARGET = 1;

// --- Sieg ---

/** Siegbedingung: letzte aktive Nation (bzw. Nation mit mindestens einer Stadt). */
export const VICTORY_RULE = 'last-nation-standing';

// --- Hilfsfunktionen fuer Einheiten-Mengen ---

export function emptyUnits(): UnitCount {
  return {};
}

export function unitCount(units: UnitCount, type: UnitType): number {
  return units[type] ?? 0;
}

export function addUnits(target: UnitCount, add: UnitCount): UnitCount {
  for (const type of UNIT_TYPES) {
    const amount = add[type] ?? 0;
    if (amount !== 0) {
      target[type] = (target[type] ?? 0) + amount;
    }
  }
  return target;
}

/** Zieht Einheiten ab, wenn genug vorhanden sind. true = abgezogen. */
export function subtractUnits(target: UnitCount, remove: UnitCount): boolean {
  for (const type of UNIT_TYPES) {
    if ((remove[type] ?? 0) > (target[type] ?? 0)) {
      return false;
    }
  }
  for (const type of UNIT_TYPES) {
    const amount = remove[type] ?? 0;
    if (amount !== 0) {
      const left = (target[type] ?? 0) - amount;
      if (left > 0) {
        target[type] = left;
      } else {
        delete target[type];
      }
    }
  }
  return true;
}

export function totalUnits(units: UnitCount): number {
  let sum = 0;
  for (const type of UNIT_TYPES) {
    sum += units[type] ?? 0;
  }
  return sum;
}

/** Nur positive ganze Zahlen erlaubt; leere Eingabe ist ungueltig. */
export function normalizeUnitSelection(units: unknown): {ok: true; units: UnitCount} | {ok: false; reason: string} {
  if (typeof units !== 'object' || units === null || Array.isArray(units)) {
    return {ok: false, reason: 'Ungueltige Truppenangabe.'};
  }
  const raw = units as Record<string, unknown>;
  const result: UnitCount = {};
  for (const key of Object.keys(raw)) {
    if (!UNIT_TYPES.includes(key as UnitType)) {
      return {ok: false, reason: `Unbekannter Einheitentyp: ${key}.`};
    }
    const value = raw[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > MAX_UNITS_PER_CITY) {
      return {ok: false, reason: `Ungueltige Anzahl fuer ${key}.`};
    }
    result[key as UnitType] = value;
  }
  if (totalUnits(result) <= 0) {
    return {ok: false, reason: 'Keine Truppen ausgewaehlt.'};
  }
  return {ok: true, units: result};
}

// --- Tabellen-Helfer ---

export function clampCityLevel(level: number): number {
  if (!Number.isFinite(level)) {
    return MIN_CITY_LEVEL;
  }
  return Math.min(MAX_CITY_LEVEL, Math.max(MIN_CITY_LEVEL, Math.floor(level)));
}

export function clampDefenseLevel(level: number): number {
  if (!Number.isFinite(level)) {
    return MIN_DEFENSE_LEVEL;
  }
  return Math.min(MAX_DEFENSE_LEVEL, Math.max(MIN_DEFENSE_LEVEL, Math.floor(level)));
}

/** Einkommen einer Stadt mit dieser Stufe (ohne Techs). */
export function cityIncome(level: number): number {
  return CITY_INCOME[clampCityLevel(level) - 1];
}

/** Kosten fuer den naechsten Ausbau; null wenn bereits Maximalstufe. */
export function cityUpgradeCost(currentLevel: number): number | null {
  const level = clampCityLevel(currentLevel);
  if (level >= MAX_CITY_LEVEL) {
    return null;
  }
  return CITY_UPGRADE_COST[level];
}

/** Kosten fuer die naechste Verteidigungsstufe; null wenn bereits Maximalstufe. */
export function defenseUpgradeCost(currentDefense: number): number | null {
  const level = clampDefenseLevel(currentDefense);
  if (level >= MAX_DEFENSE_LEVEL) {
    return null;
  }
  return DEFENSE_UPGRADE_COST[level];
}

/** Verteidigungsbonus in Prozent aus Verteidigungsstufe + Stadtstufe (ohne Techs). */
export function cityDefenseBonusPct(defenseLevel: number, cityLevel: number): number {
  return (
    BASE_DEFENSE_BONUS_PCT +
    DEFENSE_BONUS_PCT[clampDefenseLevel(defenseLevel) - 1] +
    CITY_LEVEL_DEFENSE_BONUS_PCT[clampCityLevel(cityLevel) - 1]
  );
}

/** Summe eines Tech-Effekts ueber alle erforschten Technologien. */
export function techTotal(technologies: readonly string[], ...keys: (keyof TechEffect)[]): number {
  let sum = 0;
  for (const techId of technologies) {
    const tech = TECH_BY_ID[techId] ?? SHOP_TECH_BY_ID[techId];
    if (!tech) {
      continue;
    }
    for (const key of keys) {
      sum += tech.effect[key] ?? 0;
    }
  }
  return sum;
}

/** Angriffs-Multiplikator einer Nation fuer einen Einheitentyp (>= 1). */
export function unitAttackMultiplier(technologies: readonly string[], unit: UnitType): number {
  const specificKey = `${unit}AttackPct` as keyof TechEffect;
  const pct = techTotal(technologies, 'attackPct', specificKey);
  return 1 + pct / 100;
}

/** v5.16: Marsch- oder Einsatzzeit in Ticks inkl. Marsch-Tech (mindestens 1). */
export function unitMarchTicks(technologies: readonly string[], baseTicks: number): number {
  const pct = Math.max(-90, techTotal(technologies, 'marchSpeedPct'));
  return Math.max(1, Math.floor((baseTicks * 100) / (100 + pct)));
}

/** Bauzeit einer Einheit in Ticks inkl. Logistik-Tech (mindestens 1). */
export function unitBuildTicks(technologies: readonly string[], unit: UnitType): number {
  const base = UNIT_DEFS[unit].buildTicks;
  const speedPct = Math.max(-90, techTotal(technologies, 'buildSpeedPct'));
  return Math.max(1, Math.ceil((base * 100) / (100 + speedPct)));
}

/** Einheitenkosten inkl. Kosten-Tech (mindestens 1 Geld). */
export function unitCost(technologies: readonly string[], unit: UnitType): {money: number; manpower: number} {
  const def = UNIT_DEFS[unit];
  const costPct = Math.max(-90, techTotal(technologies, 'unitCostPct'));
  return {
    money: Math.max(1, Math.ceil((def.money * (100 + costPct)) / 100)),
    manpower: def.manpower,
  };
}
