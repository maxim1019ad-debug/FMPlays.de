// Baut aus der Europakarte (src/europa/data/europa-map.json) eine Spielkonfiguration
// fuer die Spiel-Logik in src/europa/core/.
import type {CityInput, CountryInput, GameSetup, PlayerSetup} from '../core/types';
import {LAND_BORDERS, SEA_ROUTES} from '../data/adjacency';
import {EUROPA_MAP, citiesOfCountry, type EuropaCity, type EuropaMapData} from '../lib/mapData';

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

/** So viele der groessten Staedte eines Kuestenlandes bekommen einen Hafen. */
const HARBOR_CITIES_PER_COUNTRY = 3;
/** So viele der groessten Staedte eines Landes bekommen einen Flughafen. */
const AIRPORT_CITIES_PER_COUNTRY = 2;

/** Nachbarn je Stadt (ungerichtet, ohne Selbstbezug). */
export type CityGraph = Record<string, string[]>;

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
 */
export function buildCityGraph(map: EuropaMapData = EUROPA_MAP): CityGraph {
  const neighbors = new Map<string, Set<string>>();
  for (const city of map.cities) neighbors.set(city.id, new Set());
  const addEdge = (a: string, b: string): void => {
    if (a === b) return;
    neighbors.get(a)?.add(b);
    neighbors.get(b)?.add(a);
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

  // 3. Seewege (nur Hafenstaedte)
  for (const [aLower, bList] of Object.entries(SEA_ROUTES)) {
    const a = aLower.toUpperCase();
    const from = sortedCountryCities(map, a).slice(0, HARBOR_CITIES_PER_COUNTRY);
    for (const bLower of bList) {
      const b = bLower.toUpperCase();
      // Seewege stehen nur einmal (beim Ausgangsland); doppelte Kanten sind unschädlich.
      const to = sortedCountryCities(map, b).slice(0, HARBOR_CITIES_PER_COUNTRY);
      const pair = closestPair(from, to);
      if (pair) addEdge(pair[0].id, pair[1].id);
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
    addEdge(best.a.id, best.b.id);
    union(best.a.id, best.b.id);
    components -= 1;
  }

  const graph: CityGraph = {};
  for (const [id, set] of neighbors) graph[id] = [...set].sort();
  return graph;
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
  const graph = buildCityGraph(map);

  const countries: CountryInput[] = [];
  const players: PlayerSetup[] = [];
  for (const country of map.countries) {
    const ordered = sortedCountryCities(map, country.id);
    const isCoastal = !LANDLOCKED_COUNTRIES.has(country.id);
    const cities: CityInput[] = ordered.map((city, index) => {
      const input: CityInput = {
        id: city.id,
        name: city.name,
        population: city.pop,
        harbor: isCoastal && index < HARBOR_CITIES_PER_COUNTRY,
        airport: index < AIRPORT_CITIES_PER_COUNTRY,
        neighbors: graph[city.id] ?? [],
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
