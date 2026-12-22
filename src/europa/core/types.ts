// Europa-Krone – reine Datentypen fuer die Spiel-Logik (ohne DOM, ohne UI).

export const GAME_SAVE_VERSION = 1;

export type PlayerKind = 'human' | 'ai';

export type UnitType = 'infantry' | 'tank' | 'artillery' | 'aircraft' | 'battleship';
export type UnitCount = Partial<Record<UnitType, number>>;

export type RelationStatus = 'peace' | 'war' | 'allied' | 'pact';

export type SteuerStufe = 'hoch' | 'normal' | 'niedrig';

export type GameEventType =
  | 'start'
  | 'economy'
  | 'build'
  | 'research'
  | 'movement'
  | 'combat'
  | 'capture'
  | 'war'
  | 'alliance'
  | 'peace'
  | 'betrayal'
  | 'annex'
  | 'victory'
  | 'cancelled'
  | 'ereignis'
  | 'info';

// --- Eingabe fuer die Spielerzeugung (kommt spaeter aus src/europa/data/) ---

export interface CityInput {
  id: string;
  name: string;
  population: number;
  /** Start-Stadtstufe 1..10, Standard 1. */
  level?: number;
  /** Start-Verteidigung 1..10, Standard 1. */
  defense?: number;
  harbor?: boolean;
  airport?: boolean;
  /** Angrenzende Staedte (Landwege), ungerichtet. */
  neighbors?: string[];
}

export interface CountryInput {
  id: string;
  name: string;
  color: string;
  cities: CityInput[];
}

export interface PlayerSetup {
  id: string;
  name: string;
  kind: PlayerKind;
  /** Land, das dieser Spieler fuehrt. */
  countryId: string;
}

export interface GameSetup {
  countries: CountryInput[];
  players: PlayerSetup[];
}

// --- Laufender Spielzustand ---

export interface Player {
  id: string;
  name: string;
  kind: PlayerKind;
  nationId: string;
}

export interface CityState {
  id: string;
  name: string;
  /** Urspruengliches Land (auch nach Eroberung unveraendert). */
  countryId: string;
  /** Aktueller Besitzer (Nation = Land-Id). */
  ownerId: string;
  population: number;
  level: number;
  defense: number;
  harbor: boolean;
  airport: boolean;
  neighbors: string[];
  /** Stationierte Truppen (waehrend einer Belagerung leer, dann steht der Rest in der Schlacht). */
  units: UnitCount;
  /** Vertrauen der Stadt 0..100 (Start 70, nach Eroberung 40). */
  vertrauen: number;
  /** Steuerstufe der Stadt (hoch = mehr Geld, weniger Vertrauen). */
  steuer: SteuerStufe;
}

export interface ResearchState {
  techId: string;
  ticksLeft: number;
  totalTicks: number;
}

export interface NationState {
  id: string;
  countryId: string;
  playerId: string;
  name: string;
  color: string;
  money: number;
  manpower: number;
  politicalPower: number;
  technologies: string[];
  research: ResearchState | null;
  /** false = annektiert / ausgeschieden. */
  active: boolean;
  capitalCityId: string;
  /** Ruf 0..100 (50 = Start); friedlich bleiben hebt ihn, Krieg und Verrat senken ihn. */
  reputation: number;
}

export interface BetrayalState {
  byNationId: string;
  startedTick: number;
  endsTick: number;
}

export interface AllianceOffer {
  fromNationId: string;
  toNationId: string;
  createdTick: number;
  expiresTick: number;
}

export interface PeaceOffer {
  id: string;
  fromNationId: string;
  toNationId: string;
  /** Reparationen in Prozent des Geldes des Zahlers (0..MAX_REPARATIONS_PCT). */
  reparationsPct: number;
  createdTick: number;
  expiresTick: number;
}

export interface Relation {
  a: string;
  b: string;
  status: RelationStatus;
  /** Vertrauen 0..100. */
  trust: number;
  sinceTick: number;
  warStartTick: number | null;
  /** Bis zu diesem Tick (einschliesslich) ist keine Kriegserklaerung erlaubt. */
  truceUntilTick: number;
  betrayal: BetrayalState | null;
  allianceOffer: AllianceOffer | null;
  peaceOffers: PeaceOffer[];
  /** Laufendes Angebot fuer einen Nichtangriffspakt. */
  pactOffer: AllianceOffer | null;
  /** Bis zu diesem Tick gilt der Nichtangriffspakt (0 = keiner). */
  pactUntilTick: number;
  /** Bis zu diesem Tick (einschliesslich) ist kein Friedensangebot erlaubt (nach Buendnisbruch). */
  noPeaceUntilTick: number;
  /** Pause, bevor wieder ein Angebot gemacht/beantwortet wird (verhindert Endlosschleifen). */
  peaceCooldownUntilTick: number;
  allianceCooldownUntilTick: number;
  pactCooldownUntilTick: number;
  /** Welche Nation um Buendnis-Hilfe gebeten hat und bis wann. */
  helpRequestedBy: string | null;
  helpRequestedUntilTick: number;
}

export interface BuildOrder {
  id: string;
  nationId: string;
  cityId: string;
  unit: UnitType;
  ticksLeft: number;
  totalTicks: number;
}

export type MissionKind = 'move' | 'attack';

export interface Mission {
  id: string;
  nationId: string;
  kind: MissionKind;
  fromCityId: string;
  toCityId: string;
  units: UnitCount;
  ticksLeft: number;
  totalTicks: number;
}

export interface BattleState {
  id: string;
  cityId: string;
  attackerId: string;
  defenderId: string;
  attackerUnits: UnitCount;
  defenderUnits: UnitCount;
  /** Effektive Angriffs-Multiplikatoren je Einheitentyp (inkl. Techs). */
  attackerMults: Record<UnitType, number>;
  /** Effektive Verteidigungs-Multiplikatoren je Einheitentyp (Techs + Bonus). */
  defenderMults: Record<UnitType, number>;
  /** Rest-Schaden, der noch beim Angreifer anliegt. */
  attackerCarry: number;
  /** Rest-Schaden, der noch beim Verteidiger anliegt. */
  defenderCarry: number;
  /** Anzahl bereits gespielter Runden (1 = erste Runde gespielt). */
  round: number;
  startTick: number;
}

export interface GameEvent {
  tick: number;
  type: GameEventType;
  text: string;
  actorId?: string;
  targetId?: string;
  cityId?: string;
  /** Aufgabe, zu der dieses Ereignis gehoert (Fortschritt/Belohnung, additiv). */
  aufgabeId?: string;
  /** Bei Belohnungs-Ereignissen: gezahltes Geld (additiv). */
  belohnungGeld?: number;
  /** Bei Belohnungs-Ereignissen: gezahlte politische Macht (additiv). */
  belohnungMacht?: number;
}

export interface GameState {
  version: number;
  tick: number;
  nextId: number;
  players: Record<string, Player>;
  /** Spieler-Id -> Nation (Land-Id). */
  playerNation: Record<string, string>;
  nations: Record<string, NationState>;
  cities: Record<string, CityState>;
  /** Schluessel: relationKey(a, b) = "a|b" mit a < b. */
  relations: Record<string, Relation>;
  builds: BuildOrder[];
  missions: Mission[];
  battles: BattleState[];
  events: GameEvent[];
  /** Id der Nation, die allein uebrig ist (sonst null). */
  winnerId: string | null;
  /** Handelsrouten und Eroberungs-Dämpfung (additiv; alte Spielstände haben das Feld nicht). */
  wirtschaft?: import('../wirtschaft/wirtschaft').Wirtschaftsstand;
  /** Zufallsereignisse: aktive Folgen, Zaehler und naechster Termin (additiv; alte Spielstaende haben das Feld nicht). */
  ereignisse?: import('../ereignisse/typen').EreignisStand;
}

// --- Befehle ---

export type Command =
  | {type: 'upgradeCity'; cityId: string}
  | {type: 'upgradeDefense'; cityId: string}
  | {type: 'buildUnit'; cityId: string; unit: UnitType; count?: number}
  | {type: 'startResearch'; techId: string}
  | {type: 'moveUnits'; fromCityId: string; toCityId: string; units: UnitCount}
  | {type: 'attackCity'; fromCityId: string; toCityId: string; units: UnitCount}
  | {type: 'declareWar'; targetNationId: string}
  | {type: 'offerAlliance'; targetNationId: string}
  | {type: 'respondAlliance'; targetNationId: string; accept: boolean}
  | {type: 'breakAlliance'; targetNationId: string}
  | {type: 'offerPeace'; targetNationId: string; reparationsPct: number}
  | {type: 'respondPeace'; targetNationId: string; accept: boolean}
  | {type: 'offerPact'; targetNationId: string}
  | {type: 'respondPact'; targetNationId: string; accept: boolean}
  | {type: 'breakPact'; targetNationId: string}
  | {type: 'requestAllianceHelp'; targetNationId: string}
  | {type: 'setSteuer'; cityId: string; stufe: SteuerStufe};

export interface CommandResult {
  ok: boolean;
  reason?: string;
}

export interface EventExtra {
  actorId?: string;
  targetId?: string;
  cityId?: string;
  aufgabeId?: string;
  belohnungGeld?: number;
  belohnungMacht?: number;
}

/** Obergrenze fuer die Ereignisliste im Spielstand (die neuesten bleiben). */
export const MAX_EVENTS = 1000;

/** Haengt ein Ereignis an (deutsche Meldung fuer die Anzeige). */
export function pushEvent(state: GameState, type: GameEventType, text: string, extra: EventExtra = {}): GameEvent {
  const event: GameEvent = {tick: state.tick, type, text};
  if (extra.actorId !== undefined) {
    event.actorId = extra.actorId;
  }
  if (extra.targetId !== undefined) {
    event.targetId = extra.targetId;
  }
  if (extra.cityId !== undefined) {
    event.cityId = extra.cityId;
  }
  if (extra.aufgabeId !== undefined) {
    event.aufgabeId = extra.aufgabeId;
  }
  if (extra.belohnungGeld !== undefined) {
    event.belohnungGeld = extra.belohnungGeld;
  }
  if (extra.belohnungMacht !== undefined) {
    event.belohnungMacht = extra.belohnungMacht;
  }
  state.events.push(event);
  if (state.events.length > MAX_EVENTS) {
    state.events.splice(0, state.events.length - MAX_EVENTS);
  }
  return event;
}

/** Deterministische, fortlaufende Id (kein Zufall). */
export function nextId(state: GameState, prefix: string): string {
  state.nextId += 1;
  return `${prefix}-${state.nextId}`;
}
