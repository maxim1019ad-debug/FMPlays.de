// Baut aus der Europakarte (src/europa/data/europa-map.json) eine Spielkonfiguration
// fuer die Spiel-Logik in src/europa/core/.
import type {CityInput, CountryInput, GameSetup, GameState, PlayerSetup} from '../core/types';
import {LAND_BORDERS, SEA_ROUTES} from '../data/adjacency';
import {EUROPA_MAP, citiesOfCountry, type EuropaCity, type EuropaMapData} from '../lib/mapData';
import {hatLandwegZwischenStaedten} from '../map/landwegKarte';

export const HUMAN_PLAYER_ID = 'p-human';

/** Laender ohne Kueste: dort kann kein Hafen und damit kein Schlachtschiff gebaut werden. */
export const LANDLOCKED_COUNTRIES: ReadonlySet<string> = new Set([
  'AD',
  'LU',
  'CH',
  'LI',
  'AT',
  'CZ',
  'SK',
  'HU',
  'MD',
  'BY',
  'RS',
  'XK',
  'MK',
  'SM',
  'VA',
]);

/** So viele der groessten Kuestenstaedte eines Landes bekommen einen Hafen. */
const HARBOR_CITIES_PER_COUNTRY = 3;

/**
 * Staedte direkt am Meer (Stadt-Ids aus europa-map.json) je Land.
 * Nordsee, Ostsee, Atlantik, Mittelmeer und Schwarzes Meer sind abgedeckt; Binnenstaedte
 * wie Berlin, Paris, Warschau oder Wien stehen bewusst nicht auf der Liste.
 * Kuestenlaender ohne Kuestenstadt in den Kartendaten (SI, BA, ME) bekommen keinen Hafen.
 */
export const COASTAL_CITIES: Readonly<Record<string, readonly string[]>> = {
  // Atlantik
  PT: ['c1', 'c2', 'c4', 'c5', 'c7', 'c9'], // Lisbon, Porto, Funchal, Setubal, Portimao, Aveiro
  ES: ['c11', 'c13', 'c14', 'c16'], // Barcelona, Bilbao, Valencia, Malaga
  FR: ['c22', 'c24', 'c26'], // Marseille, Nice, Bordeaux
  IE: ['c287', 'c288', 'c289', 'c290', 'c291', 'c292', 'c293', 'c294'],
  GB: ['c278', 'c283', 'c284', 'c285'], // London, Glasgow, Newcastle, Cardiff
  IS: ['c269', 'c270', 'c271', 'c273', 'c274', 'c276', 'c277'],
  // Nordsee
  DE: ['c55'], // Hamburg
  NL: ['c39', 'c40', 'c41'], // Amsterdam, The Hague, Rotterdam
  BE: ['c31', 'c35'], // Antwerpen, Brugge
  NO: ['c251', 'c252', 'c253', 'c254', 'c258', 'c259'],
  DK: ['c260', 'c261', 'c263', 'c264', 'c268'],
  // Ostsee
  PL: ['c192'], // Gdansk
  SE: ['c242', 'c243', 'c244', 'c249'],
  FI: ['c233', 'c235', 'c236', 'c240'],
  EE: ['c226', 'c230', 'c232'],
  LV: ['c220', 'c222', 'c224'],
  LT: ['c217'], // Klaipeda
  RU: ['c310'], // St. Petersburg
  // Mittelmeer
  MC: ['c29'], // Monaco
  IT: ['c81', 'c84', 'c85', 'c86', 'c87'], // Naples, Salerno, Palermo, Catania, Genoa
  HR: ['c94', 'c95', 'c98', 'c99', 'c101'],
  AL: ['c122', 'c123'], // Durres, Vlore
  GR: ['c131', 'c132', 'c133', 'c134', 'c135', 'c137', 'c139'],
  MT: ['c90'], // Valletta
  TR: ['c297', 'c298', 'c304'], // Istanbul, Izmir, Antalya (auch Schwarzes Meer)
  CY: ['c306', 'c307', 'c308'],
  // Schwarzes Meer
  RO: ['c156'], // Constanta
  BG: ['c142', 'c143'], // Varna, Burgas
  UA: ['c200', 'c205'], // Odessa, Mykolayiv
};

/** Stadt-Ids, die in einem Land einen Hafen bekommen (hoechstens 3, nur Kuestenstaedte). */
export function harborCitiesForCountry(map: EuropaMapData, countryId: string): Set<string> {
  if (LANDLOCKED_COUNTRIES.has(countryId)) return new Set();
  const coastal = COASTAL_CITIES[countryId];
  if (!coastal || coastal.length === 0) return new Set();
  return new Set(
    sortedCountryCities(map, countryId)
      .filter((city) => coastal.includes(city.id))
      .slice(0, HARBOR_CITIES_PER_COUNTRY)
      .map((city) => city.id),
  );
}
/** v5.16: Flughaefen gibt es nur in der Hauptstadt eines Landes (nicht in jeder Stadt/Werft). */
export const AIRPORT_ONLY_IN_CAPITAL = true;

/** Nachbarn je Stadt (ungerichtet, ohne Selbstbezug). */
export type CityGraph = Record<string, string[]>;

/** v6.9: Seeverbindungen je Stadt (nur die Nachbarn, die ueber See verbunden sind). */
export type CitySeaGraph = Record<string, string[]>;

export interface CityGraphMitSee {
  graph: CityGraph;
  /** v6.9: nur ueber See verbundene Nachbarpaare (Hafen-Hafen und Festschleife). */
  see: CitySeaGraph;
}

/** Entfernung zweier Staedte in Grad (Laenge mit cos(Breite) gestaucht). */
export function cityDistanceDeg(a: Pick<EuropaCity, 'lon' | 'lat'>, b: Pick<EuropaCity, 'lon' | 'lat'>): number {
  const meanLat = (((a.lat + b.lat) / 2) * Math.PI) / 180;
  const dLat = a.lat - b.lat;
  const dLon = (a.lon - b.lon) * Math.cos(meanLat);
  return Math.hypot(dLat, dLon);
}

/** Staedte eines Landes: Hauptstadt zuerst, danach nach Einwohnerzahl. */
export function sortedCountryCities(map: EuropaMapData, countryId: string): EuropaCity[] {
  return citiesOfCountry(map, countryId).slice().sort((a, b) => {
    if (a.capital !== b.capital) return a.capital ? -1 : 1;
    return b.pop - a.pop;
  });
}

/**
 * Strassennetz der Staedte:
 * 1. Innerhalb eines Landes: jede Stadt wird mit ihren zwei naechsten Nachbarstaedten verbunden.
 * 2. Ueber Landgrenzen (adjacency.ts LAND_BORDERS): je Grenze die beiden naechsten Staedte.
 * 3. Ueber See (SEA_ROUTES): je Seeweg die naechsten Hafenstaedte.
 * 4. Festschleife: noch getrennte Teile werden ueber die jeweils naechsten Staedte verbunden.
 * v6.9: Seewege und Festschleife werden als Seeverbindung markiert (fuer Landtruppen gesperrt).
 */
export function buildCityGraphMitSee(map: EuropaMapData = EUROPA_MAP): CityGraphMitSee {
  const neighbors = new Map<string, Set<string>>();
  const see = new Map<string, Set<string>>();
  for (const city of map.cities) {
    neighbors.set(city.id, new Set());
    see.set(city.id, new Set());
  }
  // Eine Verbindung, die schon als Landweg besteht, wird nicht nachtraeglich zur Seeverbindung.
  const addEdge = (a: string, b: string, istSee = false): void => {
    if (a === b) return;
    const sa = neighbors.get(a);
    const sb = neighbors.get(b);
    if (!sa || !sb) return;
    const neu = !sa.has(b);
    sa.add(b);
    sb.add(a);
    if (istSee && neu) {
      see.get(a)?.add(b);
      see.get(b)?.add(a);
    }
  };

  // 1. Innerhalb eines Landes
  for (const country of map.countries) {
    const cities = sortedCountryCities(map, country.id);
    for (const city of cities) {
      const others = cities
        .filter((other) => other.id !== city.id)
        .sort((x, y) => cityDistanceDeg(city, x) - cityDistanceDeg(city, y));
      for (const nearest of others.slice(0, 2)) addEdge(city.id, nearest.id);
    }
  }

  // 2. Landgrenzen
  for (const [aLower, bList] of Object.entries(LAND_BORDERS)) {
    const a = aLower.toUpperCase();
    for (const bLower of bList) {
      const b = bLower.toUpperCase();
      if (a >= b) continue; // jede Grenze nur einmal
      const pair = closestPair(sortedCountryCities(map, a), sortedCountryCities(map, b));
      if (pair) addEdge(pair[0].id, pair[1].id);
    }
  }

  // 3. Seewege (nur echte Hafenstaedte)
  const harborCities = new Map<string, EuropaCity[]>();
  for (const country of map.countries) {
    const ids = harborCitiesForCountry(map, country.id);
    harborCities.set(
      country.id,
      sortedCountryCities(map, country.id).filter((city) => ids.has(city.id)),
    );
  }
  for (const [aLower, bList] of Object.entries(SEA_ROUTES)) {
    const a = aLower.toUpperCase();
    const from = harborCities.get(a) ?? [];
    for (const bLower of bList) {
      const b = bLower.toUpperCase();
      // Seewege stehen nur einmal (beim Ausgangsland); doppelte Kanten sind unschädlich.
      const to = harborCities.get(b) ?? [];
      const pair = closestPair(from, to);
      if (pair) addEdge(pair[0].id, pair[1].id, true);
    }
  }

  // 4. Festschleife: alle Staedte in einer zusammenhaengenden Komponente
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root) as string;
    let cur = id;
    while (parent.get(cur) !== root) {
      const next = parent.get(cur) as string;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  const union = (a: string, b: string): boolean => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return false;
    parent.set(rb, ra);
    return true;
  };
  for (const city of map.cities) parent.set(city.id, city.id);
  for (const [id, set] of neighbors) {
    for (const other of set) union(id, other);
  }
  let components = new Set(map.cities.map((c) => find(c.id))).size;
  while (components > 1) {
    let best: {a: EuropaCity; b: EuropaCity; d: number} | null = null;
    for (const a of map.cities) {
      for (const b of map.cities) {
        if (find(a.id) === find(b.id)) continue;
        const d = cityDistanceDeg(a, b);
        if (!best || d < best.d) best = {a, b, d};
      }
    }
    if (!best) break;
    addEdge(best.a.id, best.b.id, true);
    union(best.a.id, best.b.id);
    components -= 1;
  }

  // v6.9: Fuer die echte Karte entscheidet der Landweg: Eine Kante ist nur dann eine
  // Seeverbindung, wenn es zwischen den beiden Staedten keinen Weg ueber Land gibt
  // (damit fallen auch Kanten innerhalb eines Landes ueber Meer auf, z. B. Kreta).
  if (map === EUROPA_MAP) {
    const byId = new Map(map.cities.map((city) => [city.id, city]));
    for (const set of see.values()) set.clear();
    for (const [id, set] of neighbors) {
      const a = byId.get(id);
      if (!a) continue;
      for (const other of set) {
        if (id >= other) continue;
        const b = byId.get(other);
        if (!b) continue;
        if (!hatLandwegZwischenStaedten(map, a, b)) {
          see.get(id)?.add(other);
          see.get(other)?.add(id);
        }
      }
    }
  }

  const graph: CityGraph = {};
  const seeGraph: CitySeaGraph = {};
  for (const [id, set] of neighbors) graph[id] = [...set].sort();
  for (const [id, set] of see) seeGraph[id] = [...set].sort();
  return {graph, see: seeGraph};
}

/** Nachbarn je Stadt (ungerichtet, ohne Selbstbezug). */
export function buildCityGraph(map: EuropaMapData = EUROPA_MAP): CityGraph {
  return buildCityGraphMitSee(map).graph;
}

let seeCacheFuerKarte: EuropaMapData | null = null;
let seeCache: CitySeaGraph | null = null;

/** v6.9: Seeverbindungen der Karte (einmal berechnet und gemerkt). */
export function seeVerbindungenDerKarte(map: EuropaMapData = EUROPA_MAP): CitySeaGraph {
  if (map === EUROPA_MAP && seeCache && seeCacheFuerKarte === map) return seeCache;
  const see = buildCityGraphMitSee(map).see;
  if (map === EUROPA_MAP) {
    seeCache = see;
    seeCacheFuerKarte = map;
  }
  return see;
}

/**
 * v6.9: Traegt die Seeverbindungen der Karte in einen geladenen Spielstand ein.
 * Alte Spielstaende kennen das Feld `seaNeighbors` noch nicht; ohne Nachtrag wuerden
 * Landtruppen dort weiter ueber See-Kanten laufen koennen.
 */
export function ergaenzeSeeNachbarn(state: GameState, map: EuropaMapData = EUROPA_MAP): void {
  const see = seeVerbindungenDerKarte(map);
  for (const city of Object.values(state.cities)) {
    if (!Array.isArray(city.seaNeighbors)) city.seaNeighbors = [];
    for (const nachbarId of see[city.id] ?? []) {
      const nachbar = state.cities[nachbarId];
      if (!nachbar || !city.neighbors.includes(nachbarId)) continue;
      if (!city.seaNeighbors.includes(nachbarId)) city.seaNeighbors.push(nachbarId);
      if (!Array.isArray(nachbar.seaNeighbors)) nachbar.seaNeighbors = [];
      if (!nachbar.seaNeighbors.includes(city.id)) nachbar.seaNeighbors.push(city.id);
    }
  }
}

function closestPair(from: EuropaCity[], to: EuropaCity[]): [EuropaCity, EuropaCity] | null {
  let best: {a: EuropaCity; b: EuropaCity; d: number} | null = null;
  for (const a of from) {
    for (const b of to) {
      const d = cityDistanceDeg(a, b);
      if (!best || d < best.d) best = {a, b, d};
    }
  }
  return best ? [best.a, best.b] : null;
}

/** Prueft, ob alle Staedte ueber Nachbarschaften verbunden sind; liefert die Anzahl der Teile. */
export function countCityGraphComponents(map: EuropaMapData, graph: CityGraph): number {
  const seen = new Set<string>();
  let components = 0;
  for (const city of map.cities) {
    if (seen.has(city.id)) continue;
    components += 1;
    const stack = [city.id];
    seen.add(city.id);
    while (stack.length > 0) {
      const id = stack.pop() as string;
      for (const next of graph[id] ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
  }
  return components;
}

/**
 * Erzeugt die Spielkonfiguration: alle 47 Laender der Karte, der Spieler fuehrt
 * `playerCountryId`, die uebrigen 46 Laender werden von der KI gefuehrt.
 */
export function buildGameSetup(playerCountryId: string, map: EuropaMapData = EUROPA_MAP): GameSetup {
  const playerCountry = map.countries.find((c) => c.id === playerCountryId);
  if (!playerCountry) {
    throw new Error(`Unbekanntes Land: ${playerCountryId}`);
  }
  const {graph, see} = buildCityGraphMitSee(map);

  const countries: CountryInput[] = [];
  const players: PlayerSetup[] = [];
  for (const country of map.countries) {
    const ordered = sortedCountryCities(map, country.id);
    const harborIds = harborCitiesForCountry(map, country.id);
    const cities: CityInput[] = ordered.map((city, index) => {
      const input: CityInput = {
        id: city.id,
        name: city.name,
        population: city.pop,
        harbor: harborIds.has(city.id),
        airport: AIRPORT_ONLY_IN_CAPITAL ? Boolean(city.capital) : index === 0,
        neighbors: graph[city.id] ?? [],
        seaNeighbors: see[city.id] ?? [],
      };
      return input;
    });
    countries.push({
      id: country.id,
      name: country.name,
      color: country.color,
      cities,
    });
    if (country.id === playerCountryId) {
      players.push({id: HUMAN_PLAYER_ID, name: 'Spieler', kind: 'human', countryId: country.id});
    } else {
      players.push({id: `ai-${country.id.toLowerCase()}`, name: `${country.name} (KI)`, kind: 'ai', countryId: country.id});
    }
  }

  return {countries, players};
}

/** Wie viele Einheiten insgesamt in einer Stadt stehen duerfen (nur fuer Anzeige). */
export function cityNeighborCount(graph: CityGraph, cityId: string): number {
  return graph[cityId]?.length ?? 0;
}
