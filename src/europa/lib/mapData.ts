// Kartendaten und kleine Hilfsfunktionen für "Europa-Krone".
import rawData from '../data/europa-map.json';
import type {MapView} from './geo';

export interface EuropaCountry {
  id: string;
  name: string;
  color: string;
  pop: number;
  path: string;
}

export interface EuropaNeighbor {
  name: string;
  path: string;
}

export interface EuropaCity {
  id: string;
  name: string;
  country: string;
  lon: number;
  lat: number;
  pop: number;
  capital: boolean;
}

export interface EuropaMapData {
  version: string;
  view: MapView;
  countries: EuropaCountry[];
  neighbors: EuropaNeighbor[];
  cities: EuropaCity[];
}

export const EUROPA_MAP: EuropaMapData = rawData as EuropaMapData;

export const EUROPA_MAP_VIEW: MapView = EUROPA_MAP.view;

export function getCountry(data: EuropaMapData, id: string | null | undefined): EuropaCountry | undefined {
  if (!id) return undefined;
  return data.countries.find((c) => c.id === id);
}

export function citiesOfCountry(data: EuropaMapData, id: string): EuropaCity[] {
  return data.cities.filter((c) => c.country === id);
}

/** Flaggen-Emoji aus dem Ländercode (z. B. DE -> 🇩🇪). Fällt bei unbekanntem Code auf den Code zurück. */
export function flagEmoji(code: string): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return upper;
  const base = 0x1f1e6;
  const letters = [...upper].map((ch) => ch.charCodeAt(0) - 65);
  // Regionale Indikatoren gibt es nur für Buchstaben A-Z; Kosovo (XK) hat kein eigenes Emoji.
  if (upper === 'XK') return upper;
  return String.fromCodePoint(base + letters[0], base + letters[1]);
}

/** Einwohnerzahl auf Deutsch, kurz: "84,5 Mio.", "529.000", "832". */
export function formatPopulation(pop: number): string {
  if (pop >= 1_000_000) {
    const mio = pop / 1_000_000;
    const text = mio >= 10 ? Math.round(mio).toString() : mio.toFixed(1).replace('.', ',');
    return `${text} Mio.`;
  }
  if (pop >= 100_000) {
    return `${Math.round(pop / 1000)}.000`;
  }
  return Math.round(pop).toLocaleString('de-DE');
}
