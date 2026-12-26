// Reine Helfer fuer die 3D-Laufansicht von "Europa-Krone": Städte-Anzeige, Startpunkt und Land.
// Ohne DOM und ohne Three.js, damit die Daten testbar sind.
import {UNIT_DEFS} from '../core/balance';
import type {GameState, UnitCount, UnitType} from '../core/types';
import type {EuropaCity} from '../lib/mapData';
import type {StadtAnzeige} from '../world/staedteMathe';

/** Land, dessen Karte und Figur in der freien Karte (ohne Spiel) genutzt werden. */
export const LAUFWELT_STANDARD_LAND = 'DE';

/** Summe aller in einer Stadt stehenden Truppen (für das Schild in der 3D-Welt). */
export function truppenAnzahl(units: UnitCount): number {
  let summe = 0;
  for (const wert of Object.values(units)) {
    if (typeof wert === 'number' && Number.isFinite(wert) && wert > 0) summe += wert;
  }
  return summe;
}

/**
 * Mannstärke der Truppen einer Stadt (v4.1): Summe aus Anzahl mal Mann je Einheit
 * laut Einheitentabelle (1 Infanterie = 1000 Mann, 1 Panzer = 500 Mann usw.).
 * Reine Anzeige, die Spielregeln bleiben unberührt.
 */
export function maennerAnzahl(units: UnitCount): number {
  let summe = 0;
  for (const art of Object.keys(units) as UnitType[]) {
    const anzahl = units[art];
    const def = UNIT_DEFS[art];
    if (typeof anzahl === 'number' && Number.isFinite(anzahl) && anzahl > 0 && def) summe += anzahl * def.manpower;
  }
  return summe;
}

/**
 * Baut die Anzeige-Daten für erstelleStaedte3d.
 * Mit Spielstand: aktueller Besitzer (Farbe), Stufe und Truppenzahl wie im Stadtpanel.
 * Ohne Spielstand (freie Karte): neutrale Städte ohne Farbe, Stufe und Truppen.
 */
export function baueStaedteAnzeige(
  cities: readonly EuropaCity[],
  game: GameState | null,
  nationColors: Record<string, string>,
): StadtAnzeige[] {
  return cities.map((city) => {
    const basis: StadtAnzeige = {
      id: city.id,
      name: city.name,
      lat: city.lat,
      lon: city.lon,
      einwohner: city.pop,
      landId: city.country,
      farbe: null,
      capital: city.capital,
    };
    const cityState = game?.cities[city.id];
    if (!cityState) return basis;
    // Hauptstadt des aktuellen Besitzers: nach einer Eroberung wandert der Goldring mit.
    const owner = game?.nations[cityState.ownerId];
    // Baustelle (v4.1): laufende Bauauftraege der Stadt, Restzeit = laengste Bauzeit in Tagen.
    let resttage = 0;
    for (const bau of game?.builds ?? []) {
      if (bau.cityId === city.id && bau.ticksLeft > resttage) resttage = bau.ticksLeft;
    }
    return {
      ...basis,
      name: cityState.name || city.name,
      einwohner: cityState.population > 0 ? cityState.population : city.pop,
      farbe: nationColors[cityState.ownerId] ?? null,
      truppen: truppenAnzahl(cityState.units),
      maenner: maennerAnzahl(cityState.units),
      einheiten: {...cityState.units},
      baustelle: resttage > 0 ? resttage : undefined,
      stufe: cityState.level,
      capital: owner ? owner.capitalCityId === city.id : false,
      flagge: cityState.ownerId,
    };
  });
}

/** Startpunkt der Figur: zuletzt gewählte Stadt, sonst Hauptstadt des Landes, sonst Kartenmitte. */
export function startStadtFuerLaufwelt(
  landId: string,
  cities: readonly EuropaCity[],
  gewaehlteStadtId: string | null,
  kartenMitte: {lat: number; lon: number},
): {lat: number; lon: number} {
  const gewaehlt = gewaehlteStadtId ? cities.find((c) => c.id === gewaehlteStadtId) : undefined;
  if (gewaehlt) return {lat: gewaehlt.lat, lon: gewaehlt.lon};
  const land = landId.toUpperCase();
  const hauptstadt = cities.find((c) => c.country === land && c.capital) ?? cities.find((c) => c.country === land);
  if (hauptstadt) return {lat: hauptstadt.lat, lon: hauptstadt.lon};
  return kartenMitte;
}

/**
 * Land und Figurfarbe für die Laufansicht: im Spiel das eigene Land,
 * in der freien Karte das angetippte Land (sonst Deutschland).
 */
export function laufweltLandId(
  mode: 'game' | 'view',
  humanNationId: string | null,
  highlightedCountry: string | null,
): string {
  if (mode === 'game' && humanNationId) return humanNationId;
  return highlightedCountry ?? LAUFWELT_STANDARD_LAND;
}
