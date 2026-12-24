// Europa-Krone – Hilfsfunktionen fuer die KI: Kontext, Kraefte, Beziehungen, Truppenauswahl.
import type {CityState, Command, GameState, NationState, Relation, RelationStatus, UnitCount, UnitType} from '../core/types';
import {UNIT_DEFS, UNIT_TYPES, totalUnits} from '../core/balance';
import {attackMultsFor, defenseMultsFor, powerOf} from '../core/combat';
import {cityDistance} from '../core/economy';
import {relationKey} from '../core/diplomacy';
import type {KIProfil} from './typen';
import type {StaerkeRegeln} from './staerken';

/** Arbeitszustand eines KI-Zugs. Der Spielstand selbst wird nicht veraendert. */
export interface BotKontext {
  state: GameState;
  landId: string;
  nation: NationState;
  profil: KIProfil;
  regeln: StaerkeRegeln;
  rng: () => number;
  /** Lokales Budget, damit geplante Befehle sicher ausfuehrbar bleiben. */
  geld: number;
  mannschaft: number;
  pp: number;
  befehle: Command[];
  /** Beziehungsaenderungen, die die geplanten Befehle erst noch bewirken. */
  statusAenderungen: Map<string, RelationStatus>;
  neuVerbuendet: Set<string>;
  forschungLaeuft: boolean;
  /** Zwischenspeicher fuer die Dauer eines Zugs (spart wiederholte Durchlaeufe). */
  cacheStaedte: Map<string, CityState[]>;
  cacheKraft: Map<string, number>;
  cacheKriegsNationen: Set<string> | null;
}

export function erzeugeKontext(
  state: GameState,
  landId: string,
  profil: KIProfil,
  regeln: StaerkeRegeln,
  rng: () => number,
): BotKontext {
  const nation = state.nations[landId];
  return {
    state,
    landId,
    nation,
    profil,
    regeln,
    rng,
    geld: nation.money,
    mannschaft: nation.manpower,
    pp: nation.politicalPower,
    befehle: [],
    statusAenderungen: new Map(),
    neuVerbuendet: new Set(),
    forschungLaeuft: nation.research !== null,
    cacheStaedte: new Map(),
    cacheKraft: new Map(),
    cacheKriegsNationen: null,
  };
}

/** Eigene Staedte mit Zwischenspeicher je Zug. */
export function staedteFuer(k: BotKontext, landId: string = k.landId): CityState[] {
  let liste = k.cacheStaedte.get(landId);
  if (!liste) {
    liste = eigeneStaedte(k.state, landId);
    k.cacheStaedte.set(landId, liste);
  }
  return liste;
}

/** Gesamtkraft einer Nation mit Zwischenspeicher je Zug. */
export function gesamtkraftFuer(k: BotKontext, nationId: string): number {
  const vorhanden = k.cacheKraft.get(nationId);
  if (vorhanden !== undefined) return vorhanden;
  const kraft = nationGesamtkraft(k.state, nationId);
  k.cacheKraft.set(nationId, kraft);
  return kraft;
}

/** Nationen, die mit mindestens einer anderen Nation im Krieg sind (einmalig je Zug). */
export function kriegsNationenFuer(k: BotKontext): Set<string> {
  if (k.cacheKriegsNationen) return k.cacheKriegsNationen;
  const set = new Set<string>();
  for (const key of Object.keys(k.state.relations)) {
    const relation = k.state.relations[key];
    if (relation.status !== 'war') continue;
    if (k.state.nations[relation.a]?.active) set.add(relation.a);
    if (k.state.nations[relation.b]?.active) set.add(relation.b);
  }
  k.cacheKriegsNationen = set;
  return set;
}

/** Eigene Staedte, stabil nach Id sortiert. */
export function eigeneStaedte(state: GameState, landId: string): CityState[] {
  return Object.values(state.cities)
    .filter((city) => city.ownerId === landId)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Beziehung zweier Nationen ohne Seiteneffekt (getRelation wuerde fehlende Eintraege anlegen). */
export function relationZwischen(state: GameState, a: string, b: string): Relation | null {
  return state.relations[relationKey(a, b)] ?? null;
}

/** Status zwischen mir und einer anderen Nation inkl. geplanter Aenderungen. */
export function statusZwischen(k: BotKontext, otherId: string): RelationStatus {
  const geaendert = k.statusAenderungen.get(relationKey(k.landId, otherId));
  if (geaendert) return geaendert;
  return relationZwischen(k.state, k.landId, otherId)?.status ?? 'peace';
}

export function setzeStatus(k: BotKontext, otherId: string, status: RelationStatus): void {
  k.statusAenderungen.set(relationKey(k.landId, otherId), status);
}

/** Alle aktiven anderen Nationen, stabil sortiert. */
export function aktiveAndereNationen(k: BotKontext): string[] {
  return Object.keys(k.state.nations)
    .filter((id) => id !== k.landId && k.state.nations[id]?.active)
    .sort();
}

/** Nationen im Krieg mit mir (laut Spielstand bzw. geplanter Lage). */
export function kriegsGegner(k: BotKontext): string[] {
  return aktiveAndereNationen(k).filter((id) => statusZwischen(k, id) === 'war');
}

/** Hat diese Nation mit jemand anderem als `ausser` Krieg? (Gueltiger Moment fuer Angriffe.) */
export function hatKriegMitAnderem(state: GameState, nationId: string, ausser: string): boolean {
  for (const key of Object.keys(state.relations)) {
    const relation = state.relations[key];
    if (relation.status !== 'war') continue;
    const other = relation.a === nationId ? relation.b : relation.b === nationId ? relation.a : null;
    if (!other || other === ausser) continue;
    const otherNation = state.nations[other];
    if (otherNation && otherNation.active) return true;
  }
  return false;
}

/** Alle Nationen, die an eine eigene Stadt grenzen (einmalig berechnet). */
export function nachbarNationen(state: GameState, landId: string): Set<string> {
  const ergebnis = new Set<string>();
  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== landId) continue;
    for (const neighborId of city.neighbors) {
      const neighbor = state.cities[neighborId];
      if (neighbor && neighbor.ownerId !== landId) ergebnis.add(neighbor.ownerId);
    }
  }
  return ergebnis;
}

/** Sind die Laender ueber mindestens eine Stadtnachbarschaft verbunden? */
export function sindNachbarn(state: GameState, a: string, b: string): boolean {
  return nachbarNationen(state, a).has(b);
}

/** Grenzstadt: mindestens ein Nachbar gehoert einer anderen aktiven Nation. */
export function istGrenzstadt(state: GameState, city: CityState): boolean {
  for (const neighborId of city.neighbors) {
    const neighbor = state.cities[neighborId];
    if (!neighbor || neighbor.ownerId === city.ownerId) continue;
    const owner = state.nations[neighbor.ownerId];
    if (owner && owner.active) return true;
  }
  return false;
}

/** Kampfkraft der in einer Stadt stehenden Truppen bei einem Angriff (inkl. Techs). */
export function angriffskraft(state: GameState, nationId: string, units: UnitCount): number {
  const nation = state.nations[nationId];
  if (!nation || totalUnits(units) === 0) return 0;
  return powerOf(units, attackMultsFor(nation.technologies));
}

/** Verteidigungskraft einer Stadt (Truppen, Techs des Besitzers, Stadt- und Verteidigungsstufe). */
export function stadtVerteidigungskraft(state: GameState, city: CityState): number {
  const owner = state.nations[city.ownerId];
  const techs = owner ? owner.technologies : [];
  return powerOf(city.units, defenseMultsFor(techs, city));
}

/** Gesamte Angriffskraft aller Staedte einer Nation (grobe Machtschätzung). */
export function nationGesamtkraft(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  if (!nation) return 0;
  let sum = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== nationId) continue;
    sum += powerOf(city.units, attackMultsFor(nation.technologies));
  }
  return sum;
}

/** Einheiten, die eine Stadt erreichen koennen (gleiche Regeln wie in core/economy.ts). */
export function einheitErreicht(state: GameState, from: CityState, to: CityState, unit: UnitType): boolean {
  const def = UNIT_DEFS[unit];
  if (def.harborToHarbor) {
    return from.harbor && to.harbor;
  }
  // v6.9: Landtruppen nur ueber Landwege; Flugzeuge duerfen ueber See-Kanten fliegen.
  const distance = cityDistance(state, from.id, to.id, def.maxHops, !def.needsAirport);
  if (distance < 1) return false;
  if (def.needsAirport && !to.airport) return false;
  return true;
}

/**
 * Waehlt Truppen fuer einen Angriff oder eine Verlegung aus.
 * aggressiv = true (schwach): alles mitnehmen.
 * aggressiv = false (mittel/stark): rund zwei Drittel senden, Rest als Heimatschutz behalten.
 */
export function waehleTruppen(state: GameState, from: CityState, to: CityState, aggressiv: boolean): UnitCount {
  const verfuegbar: UnitCount = {};
  for (const type of UNIT_TYPES) {
    const count = from.units[type] ?? 0;
    if (count > 0 && einheitErreicht(state, from, to, type)) {
      verfuegbar[type] = count;
    }
  }
  const gesamt = totalUnits(verfuegbar);
  if (gesamt === 0) return {};
  if (aggressiv || gesamt === 1) return verfuegbar;

  const auswahl: UnitCount = {};
  let gesendet = 0;
  for (const type of UNIT_TYPES) {
    const count = verfuegbar[type] ?? 0;
    if (count <= 0) continue;
    let send = Math.ceil((count * 2) / 3);
    if (send >= count) send = count - 1;
    if (send > 0) {
      auswahl[type] = send;
      gesendet += send;
    }
  }
  if (gesendet === 0) {
    const erster = UNIT_TYPES.find((type) => (verfuegbar[type] ?? 0) > 0);
    if (erster) auswahl[erster] = 1;
  }
  return auswahl;
}

/** Gesamtzahl eigener Einheiten in allen eigenen Staedten. */
export function truppenGesamt(state: GameState, nationId: string): number {
  let sum = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) sum += totalUnits(city.units);
  }
  return sum;
}

/** Ist das Profil (Stufe/Persoenlichkeit) eines Landes in den uebergebenen Daten enthalten? */
export function profilSchluessel(profil: KIProfil): string {
  return `${profil.staerke}|${profil.persoenlichkeit}`;
}
