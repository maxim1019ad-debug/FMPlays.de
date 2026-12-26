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
  /** Angrenzende Staedte, ungerichtet (Landwege und Seeverbindungen). */
  neighbors?: string[];
  /** v6.9: Nachbarn, die nur ueber See verbunden sind (Hafen-Hafen / Festschleife). Landtruppen duerfen sie nicht nutzen. */
  seaNeighbors?: string[];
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
  /** v6.9: Nachbarn, die nur ueber See verbunden sind; Landtruppen duerfen sie nicht nutzen. */
  seaNeighbors?: string[];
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

export interface TradeOffer {
  id: string;
  fromNationId: string;
  toNationId: string;
  goldPerDay: number;
  createdTick: number;
  expiresTick: number;
}

export interface TradeDeal {
  id: string;
  fromNationId: string;
  toNationId: string;
  goldPerDay: number;
  createdTick: number;
  endsTick: number;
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
  /** v7.8: Laufendes Handelsangebot, aktives Handelsabkommen und Abklingzeit. */
  tradeOffer: TradeOffer | null;
  tradeDeal: TradeDeal | null;
  tradeCooldownUntilTick: number;
}

export interface BuildOrder {
  id: string;
  nationId: string;
  cityId: string;
  unit: UnitType;
  ticksLeft: number;
  totalTicks: number;
}

/** v5.16: Truppe, die auf einem Feld (eigene oder Buendnisstadt) nach Wartezeit entsteht. */
export interface SpawnOrder {
  id: string;
  nationId: string;
  cityId: string;
  unit: UnitType;
  ticksLeft: number;
  totalTicks: number;
}

/** v5.16: Auto-Angriff fuer einen Trupp oder eine Gruppe (Regel-KI schickt guenstige Angriffe). */
export interface AutoAngriffAuftrag {
  id: string;
  nationId: string;
  cityId: string;
  /** "Trupp" fuer alle Truppen der Stadt oder Name einer Gruppe. */
  name: string;
  units: UnitCount;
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

/** Wichtigkeit einer Meldung fuer die Ereignis- und News-Liste. */
export type EventImportance = 'hoch' | 'mittel' | 'niedrig';

/** Art einer zusammengefassten KI-Bau-Meldung. */
export type KiBauArt = 'ausbau' | 'verteidigung' | 'rekrutierung';

export interface GameEvent {
  tick: number;
  type: GameEventType;
  text: string;
  /** hoch = Ereignisse/Krieg/Eroberung, mittel = Geheimdienst/Handel, niedrig = KI-Bau (additiv). */
  wichtigkeit?: EventImportance;
  /** Bei KI-Bau-Meldungen: Art und beteiligte Laender (additiv, fuer Zusammenfassen). */
  kiBauArt?: KiBauArt;
  kiBauLaender?: string[];
  actorId?: string;
  targetId?: string;
  cityId?: string;
  /** Aufgabe, zu der dieses Ereignis gehoert (Fortschritt/Belohnung, additiv). */
  aufgabeId?: string;
  /** Bei Belohnungs-Ereignissen: gezahltes Geld (additiv). */
  belohnungGeld?: number;
  /** Bei Belohnungs-Ereignissen: gezahlte politische Macht (additiv). */
  belohnungMacht?: number;
  /** v7.8: Dieses Ereignis betrifft zusaetzlich diese Nation (z. B. Verbündeter im Krieg). */
  fuerNationId?: string;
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
  /** v5.16: Truppen, die nach Wartezeit auf einem Feld entstehen (additiv). */
  spawns?: SpawnOrder[];
  /** v5.16: Laufende Auto-Angriffe je Trupp/Gruppe (additiv). */
  autoAngriffe?: AutoAngriffAuftrag[];
  /** v6.9: Spielstufe fuer den Spieler (Leicht / Normal / Schwer; alte Spielstaende = Normal). */
  spielstufe?: 'leicht' | 'normal' | 'schwer';
  /** v7.8: Letzter Tag und Absender eines KI-Angebots an den Spieler. */
  kiAngebotLetzterTick?: number;
  kiAngebotVonNation?: string;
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
  | {type: 'offerTrade'; targetNationId: string}
  | {type: 'respondTrade'; targetNationId: string; accept: boolean}
  | {type: 'requestAllianceHelp'; targetNationId: string}
  | {type: 'setSteuer'; cityId: string; stufe: SteuerStufe}
  | {type: 'spawnUnit'; cityId: string; unit: UnitType; count?: number}
  | {type: 'setAutoAngriff'; cityId: string; name: string; units: UnitCount; an: boolean};

export interface CommandResult {
  ok: boolean;
  reason?: string;
}

export interface EventExtra {
  actorId?: string;
  targetId?: string;
  cityId?: string;
  fuerNationId?: string;
  aufgabeId?: string;
  belohnungGeld?: number;
  belohnungMacht?: number;
  /** Ueberschreibt die Standard-Wichtigkeit (meist nicht noetig). */
  wichtigkeit?: EventImportance;
}

/** Obergrenze fuer die Ereignisliste im Speicher (die neuesten bleiben). */
export const MAX_EVENTS = 1000;

/** Obergrenze fuer die Meldungsliste (Anzeige und Spielstand): 60. */
export const MELDUNGS_LISTE_MAX = 60;
/** Feste Plaetze je Wichtigkeit in der Meldungsliste (Summe = MELDUNGS_LISTE_MAX). */
export const MELDUNGS_PLAETZE: Record<EventImportance, number> = {hoch: 20, mittel: 15, niedrig: 25};
/** So viele der neuesten hohen Meldungen bleiben immer sichtbar. */
export const HOCH_MINDESTENS = 3;

/** Standard-Wichtigkeit aus Ereignisart und Zusatzangaben. */
export function standardWichtigkeit(
  type: GameEventType,
  text: string,
  extra: {targetId?: string; wichtigkeit?: EventImportance} = {},
): EventImportance {
  if (extra.wichtigkeit === 'hoch' || extra.wichtigkeit === 'mittel' || extra.wichtigkeit === 'niedrig') {
    return extra.wichtigkeit;
  }
  switch (type) {
    case 'ereignis':
    case 'capture':
    case 'war':
    case 'betrayal':
    case 'annex':
    case 'victory':
      return 'hoch';
    case 'economy':
    case 'combat':
    case 'alliance':
    case 'peace':
      return 'mittel';
    case 'info':
      // Geheimdienst-Meldungen nennen Taeter und Ziel; die uebrigen Info-Zeilen sind leichte Kost.
      return extra.targetId !== undefined ? 'mittel' : 'niedrig';
    default:
      void text;
      return 'niedrig';
  }
}

/**
 * Kuerzt eine Meldungsliste auf hoechstens max Eintraege, ohne hohe Meldungen zu verdraengen.
 * Je Wichtigkeit bleiben feste Plaetze (neueste zuerst); freie Plaetze werden mit den
 * neuesten uebrigen Meldungen gefuellt. Die Reihenfolge (alt -> neu) bleibt erhalten.
 */
export function begrenzeMeldungen<T extends {wichtigkeit?: EventImportance}>(
  events: readonly T[],
  max: number = MELDUNGS_LISTE_MAX,
): T[] {
  const grenze = Math.max(0, Math.floor(max));
  if (events.length <= grenze) return [...events];
  if (grenze === 0) return [];
  const stufe = (event: T): EventImportance => event.wichtigkeit ?? 'niedrig';
  const gewaehlt = new Set<number>();
  const zaehler: Record<EventImportance, number> = {hoch: 0, mittel: 0, niedrig: 0};
  // Neueste zuerst: je Wichtigkeit hoechstens die festen Plaetze.
  for (let i = events.length - 1; i >= 0 && gewaehlt.size < grenze; i--) {
    const art = stufe(events[i]);
    if (zaehler[art] < MELDUNGS_PLAETZE[art]) {
      gewaehlt.add(i);
      zaehler[art] += 1;
    }
  }
  // Freie Plaetze mit den neuesten uebrigen Meldungen auffuellen.
  for (let i = events.length - 1; i >= 0 && gewaehlt.size < grenze; i--) {
    if (!gewaehlt.has(i)) gewaehlt.add(i);
  }
  return [...gewaehlt].sort((a, b) => a - b).map((i) => events[i]);
}

/**
 * Meldung fuer die News-Leiste: neueste Meldung, aber eine hohe Meldung von heute oder
 * gestern geht vor und bleibt dadurch einen Tag laenger stehen.
 */
export function newsMeldung<T extends {tick: number; wichtigkeit?: EventImportance}>(
  events: readonly T[],
  tick: number,
): T | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (event.tick < tick - 1) break;
    if (event.wichtigkeit === 'hoch') return event;
  }
  return events.length > 0 ? events[events.length - 1] : null;
}

/**
 * Letzte Meldungen fuer eine Anzeige (alt -> neu): die neuesten anzahl Eintraege, aber
 * mindestens die neuesten hochReserve hohen Meldungen bleiben sichtbar.
 */
export function letzteMeldungen<T extends {wichtigkeit?: EventImportance}>(
  events: readonly T[],
  anzahl: number,
  hochReserve: number = HOCH_MINDESTENS,
): T[] {
  const n = Math.max(0, Math.floor(anzahl));
  if (n === 0 || events.length === 0) return [];
  const start = Math.max(0, events.length - n);
  const gewaehlt = new Set<number>();
  for (let i = start; i < events.length; i++) gewaehlt.add(i);
  let hohe = [...gewaehlt].filter((i) => events[i].wichtigkeit === 'hoch').length;
  for (let i = start - 1; i >= 0 && hohe < hochReserve; i--) {
    if (events[i].wichtigkeit !== 'hoch') continue;
    let opfer = -1;
    for (const index of [...gewaehlt].sort((a, b) => a - b)) {
      if (events[index].wichtigkeit !== 'hoch') {
        opfer = index;
        break;
      }
    }
    if (opfer < 0) break;
    gewaehlt.delete(opfer);
    gewaehlt.add(i);
    hohe += 1;
  }
  return [...gewaehlt].sort((a, b) => a - b).map((i) => events[i]);
}

/** Art einer KI-Bau-Meldung anhand des Textes (sonst null). */
function kiBauArtFuer(type: GameEventType, text: string): KiBauArt | null {
  if (type !== 'build') return null;
  if (text.includes(' auf Stufe ') && text.endsWith(' aus.')) return 'ausbau';
  if (text.includes('verstärkt die Verteidigung')) return 'verteidigung';
  if (text.endsWith(' fertig.') || text.includes(' Ticks Bauzeit)')) return 'rekrutierung';
  return null;
}

function kiBauText(art: KiBauArt, anzahl: number, detail: string): string {
  if (anzahl <= 1) return detail;
  switch (art) {
    case 'ausbau':
      return `${anzahl} Länder bauen aus.`;
    case 'verteidigung':
      return `${anzahl} Länder verstärken die Verteidigung.`;
    case 'rekrutierung':
      return `${anzahl} Länder rekrutieren.`;
  }
}

function istKiNation(state: GameState, nationId: string | undefined): boolean {
  if (!nationId) return false;
  const nation = state.nations[nationId];
  if (!nation) return false;
  return state.players[nation.playerId]?.kind === 'ai';
}

/** So viele der neuesten hohen Meldungen bleiben auch im vollen Speicher erhalten. */
export const SPEICHER_HOCH_RESERVE = 50;

/** Haengt ein Ereignis an (deutsche Meldung fuer die Anzeige). */
export function pushEvent(state: GameState, type: GameEventType, text: string, extra: EventExtra = {}): GameEvent {
  const wichtigkeit = standardWichtigkeit(type, text, extra);
  const kiBauArt = kiBauArtFuer(type, text);
  const kiBau = kiBauArt !== null && extra.actorId !== undefined && istKiNation(state, extra.actorId);
  if (kiBau && kiBauArt && extra.actorId) {
    // KI-Bauereignisse: hoechstens eine Meldung je Land und Tag.
    for (let i = state.events.length - 1; i >= 0; i--) {
      const vorhanden = state.events[i];
      if (vorhanden.tick !== state.tick) break;
      if (vorhanden.kiBauArt && vorhanden.kiBauLaender?.includes(extra.actorId)) {
        return vorhanden;
      }
    }
    // Gleiche Bauart am selben Tag zusammenfassen (z. B. "3 Länder bauen aus.").
    for (let i = state.events.length - 1; i >= 0; i--) {
      const vorhanden = state.events[i];
      if (vorhanden.tick !== state.tick) break;
      if (vorhanden.kiBauArt === kiBauArt && vorhanden.kiBauLaender) {
        if (!vorhanden.kiBauLaender.includes(extra.actorId)) {
          vorhanden.kiBauLaender.push(extra.actorId);
          vorhanden.text = kiBauText(kiBauArt, vorhanden.kiBauLaender.length, vorhanden.text);
        }
        return vorhanden;
      }
    }
  }
  const event: GameEvent = {tick: state.tick, type, text, wichtigkeit};
  if (kiBau && kiBauArt && extra.actorId) {
    event.kiBauArt = kiBauArt;
    event.kiBauLaender = [extra.actorId];
  }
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
  if (extra.fuerNationId !== undefined) {
    event.fuerNationId = extra.fuerNationId;
  }
  if (extra.belohnungMacht !== undefined) {
    event.belohnungMacht = extra.belohnungMacht;
  }
  state.events.push(event);
  if (state.events.length > MAX_EVENTS) {
    // Aelteste Meldungen zuerst entfernen, aber die neuesten hohen nicht verdraengen.
    const ueberzaehlig = state.events.length - MAX_EVENTS;
    let hoheGesamt = 0;
    for (const vorhanden of state.events) {
      if (vorhanden.wichtigkeit === 'hoch') hoheGesamt += 1;
    }
    let entfernen = ueberzaehlig;
    let hoheEntfernbar = Math.max(0, hoheGesamt - SPEICHER_HOCH_RESERVE);
    const behalten: GameEvent[] = [];
    for (const vorhanden of state.events) {
      if (entfernen > 0 && vorhanden.wichtigkeit !== 'hoch') {
        entfernen -= 1;
        continue;
      }
      if (entfernen > 0 && hoheEntfernbar > 0) {
        hoheEntfernbar -= 1;
        entfernen -= 1;
        continue;
      }
      behalten.push(vorhanden);
    }
    state.events = behalten;
  }
  return event;
}

/** Deterministische, fortlaufende Id (kein Zufall). */
export function nextId(state: GameState, prefix: string): string {
  state.nextId += 1;
  return `${prefix}-${state.nextId}`;
}
