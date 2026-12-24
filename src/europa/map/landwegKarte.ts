// v6.9: Landweg-Netz der Europakarte ohne Browser (reine Rechenfunktionen aus den Kartendaten).
// Baut dieselbe Landmaske wie die Laufwelt (Länderflächen, schmale Lücken geschlossen) und
// sperrt Seen und Fjorde als Wasser. Damit lässt sich ohne DOM prüfen, ob zwischen zwei
// Städten ein Landweg besteht (z. B. für die KI-Regeln: keine Landtruppen über See).
import {EUROPA_MAP, type EuropaCity, type EuropaMapData} from '../lib/mapData';
import {parsePath} from '../lib/geo';
import {lonLatZuWelt, schliesseLandLuecken, weltMasse} from '../world/welt';
import {sperreBinnenwasser} from '../world/gewaesser';
import {erstelleLandwegNetz, type LandwegNetz} from './landweg';

export interface LandwegKarte {
  /** True, wenn es zwischen den beiden Orten einen Weg nur über Land gibt. */
  hatLandweg(von: {lon: number; lat: number}, nach: {lon: number; lat: number}): boolean;
}

/** Rasterbreite der Landmaske (wie in der Laufwelt). */
const KARTE_BREITE_PX = 1024;

let karteCache: LandwegKarte | null = null;
const paarCache = new Map<string, boolean>();

/**
 * Füllt die Länderflächen der Karte in ein Raster (1 = Land). Reine Scanline-Füllung je Ring
 * (gerade-ungerade Regel), dieselbe Kartenfläche wie in der Laufwelt.
 */
function baueLandRaster(map: EuropaMapData): {land: Uint8Array; breite: number; hoehe: number} {
  const masse = weltMasse();
  const breite = KARTE_BREITE_PX;
  const hoehe = Math.max(1, Math.round((breite * masse.tiefe) / masse.breite));
  const {lonMin, lonMax, latMin, latMax, k} = map.view;
  const mapBreite = (lonMax - lonMin) * k;
  const mapHoehe = latMax - latMin;
  const land = new Uint8Array(breite * hoehe);
  const sx = breite / mapBreite;
  const sy = hoehe / mapHoehe;

  for (const country of map.countries) {
    for (const ring of parsePath(country.path)) {
      if (ring.length < 3) continue;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [, ey] of ring) {
        if (ey < minY) minY = ey;
        if (ey > maxY) maxY = ey;
      }
      const y0 = Math.max(0, Math.floor(minY * sy));
      const y1 = Math.min(hoehe - 1, Math.ceil(maxY * sy));
      const xs: number[] = [];
      for (let py = y0; py <= y1; py++) {
        const y = (py + 0.5) / sy;
        xs.length = 0;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const ax = ring[j][0];
          const ay = ring[j][1];
          const bx = ring[i][0];
          const by = ring[i][1];
          if (ay > y !== by > y) {
            xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
          }
        }
        if (xs.length < 2) continue;
        xs.sort((a, b) => a - b);
        for (let n = 0; n + 1 < xs.length; n += 2) {
          let px0 = Math.max(0, Math.ceil(xs[n] * sx - 0.5));
          let px1 = Math.min(breite - 1, Math.floor(xs[n + 1] * sx - 0.5));
          for (; px0 <= px1; px0++) land[py * breite + px0] = 1;
        }
      }
    }
  }
  return {land: schliesseLandLuecken(land, breite, hoehe), breite, hoehe};
}

/** Baut das Landweg-Netz der Karte (einmalig, danach gemerkt). */
export function landwegKarteFuer(map: EuropaMapData = EUROPA_MAP): LandwegKarte {
  if (map === EUROPA_MAP && karteCache) return karteCache;
  const masse = weltMasse();
  const {land, breite, hoehe} = baueLandRaster(map);
  // Seen und Fjorde sind Wasser; Flüsse sperren nicht (nur Zusatzkosten, die hier keine Rolle spielen).
  sperreBinnenwasser({land, breitePx: breite, hoehePx: hoehe, weltBreite: masse.breite, weltTiefe: masse.tiefe, fluesse: false});
  const netz: LandwegNetz = erstelleLandwegNetz({
    land,
    breitePx: breite,
    hoehePx: hoehe,
    weltBreite: masse.breite,
    weltTiefe: masse.tiefe,
  });
  const karte: LandwegKarte = {
    hatLandweg(von, nach) {
      const a = lonLatZuWelt(von.lon, von.lat);
      const b = lonLatZuWelt(nach.lon, nach.lat);
      return netz.weg(a, b) !== null;
    },
  };
  if (map === EUROPA_MAP) karteCache = karte;
  return karte;
}

/** True, wenn die echte Karte zwischen zwei Städten einen Landweg hat (Ergebnis gemerkt). */
export function hatLandwegZwischenStaedten(map: EuropaMapData, a: Pick<EuropaCity, 'id' | 'lon' | 'lat'>, b: Pick<EuropaCity, 'id' | 'lon' | 'lat'>): boolean {
  if (map !== EUROPA_MAP) {
    return landwegKarteFuer(map).hatLandweg(a, b);
  }
  const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
  const vorhanden = paarCache.get(key);
  if (vorhanden !== undefined) return vorhanden;
  const ergebnis = landwegKarteFuer(map).hatLandweg(a, b);
  paarCache.set(key, ergebnis);
  return ergebnis;
}
