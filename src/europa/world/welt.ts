// Weltdaten und Umrechnung für die 3D-Laufwelt von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM) stehen oben, das Malen der Karte unten.
import {EUROPA_MAP} from '../lib/mapData';
import {getLandNeighbors} from '../data/adjacency';

/** Meter pro Karten-Einheit (1 Einheit = 1 Breitengrad). */
export const WELT_SKALA = 20;

/** Meter pro Breitengrad. */
export const METER_PRO_GRAD = WELT_SKALA;

/** Meter pro Längengrad (abhängig von der Stauchung k der Karte). */
export const METER_PRO_LAENGE = WELT_SKALA * EUROPA_MAP.view.k;

export interface WeltMasse {
  /** Breite der Karte in Metern (West-Ost). */
  breite: number;
  /** Tiefe der Karte in Metern (Nord-Süd). */
  tiefe: number;
  /** Halbe Breite in Metern. */
  halbBreite: number;
  /** Halbe Tiefe in Metern. */
  halbTiefe: number;
}

export function weltMasse(): WeltMasse {
  const {lonMin, lonMax, latMin, latMax, k} = EUROPA_MAP.view;
  const breite = (lonMax - lonMin) * k * WELT_SKALA;
  const tiefe = (latMax - latMin) * WELT_SKALA;
  return {breite, tiefe, halbBreite: breite / 2, halbTiefe: tiefe / 2};
}

export interface WeltPunkt {
  x: number;
  z: number;
}

/** Geografische Koordinaten -> Weltkoordinaten in Metern. Norden liegt bei -z. */
export function lonLatZuWelt(lon: number, lat: number): WeltPunkt {
  const {lonMin, latMin, latMax, k} = EUROPA_MAP.view;
  const {halbBreite, halbTiefe} = weltMasse();
  return {
    x: (lon - lonMin) * k * WELT_SKALA - halbBreite,
    z: (latMax - lat) * WELT_SKALA - halbTiefe,
  };
}

/** Weltkoordinaten in Metern -> geografische Koordinaten. */
export function weltZuLonLat(x: number, z: number): {lat: number; lon: number} {
  const {lonMin, latMax, k} = EUROPA_MAP.view;
  const {halbBreite, halbTiefe} = weltMasse();
  return {
    lon: (x + halbBreite) / (k * WELT_SKALA) + lonMin,
    lat: latMax - (z + halbTiefe) / WELT_SKALA,
  };
}

/** Begrenzt einen Weltpunkt auf die Kartenfläche (mit Rand). */
export function begrenzeAufKarte(x: number, z: number, rand = 1): WeltPunkt {
  const {halbBreite, halbTiefe} = weltMasse();
  const mx = Math.max(0, halbBreite - rand);
  const mz = Math.max(0, halbTiefe - rand);
  return {
    x: Math.min(mx, Math.max(-mx, x)),
    z: Math.min(mz, Math.max(-mz, z)),
  };
}

/** Land-ID vereinheitlichen (die Kartendaten nutzen Großbuchstaben, z. B. "DE"). */
export function normalisiereLandId(landId: string): string {
  return String(landId ?? '').trim().toUpperCase();
}

export const STANDARD_LANDFARBE = '#2f7bd6';
const FARB_MUSTER = /^#[0-9a-fA-F]{6}$/;

export function pruefeFarbe(farbe: string | undefined | null, fallback = STANDARD_LANDFARBE): string {
  return typeof farbe === 'string' && FARB_MUSTER.test(farbe) ? farbe : fallback;
}

/** Farbe eines Landes aus den Kartendaten, sonst die Standardfarbe. */
export function landFarbe(landId: string): string {
  const id = normalisiereLandId(landId);
  const land = EUROPA_MAP.countries.find((c) => c.id === id);
  return pruefeFarbe(land?.color, STANDARD_LANDFARBE);
}

/** Landnachbarn innerhalb Europas als Großbuchstaben-IDs. */
export function nachbarLaender(landId: string): string[] {
  return getLandNeighbors(normalisiereLandId(landId).toLowerCase()).map((id) => id.toUpperCase());
}

/** Startpunkt eines Landes:Koordinaten der Hauptstadt oder Kartenmitte. */
export function startPunktFuerLand(landId: string): {lat: number; lon: number} {
  const id = normalisiereLandId(landId);
  const stadt = EUROPA_MAP.cities.find((c) => c.country === id && c.capital);
  if (stadt) return {lat: stadt.lat, lon: stadt.lon};
  const land = EUROPA_MAP.countries.find((c) => c.id === id);
  if (land) {
    const eigene = EUROPA_MAP.cities.find((c) => c.country === land.id);
    if (eigene) return {lat: eigene.lat, lon: eigene.lon};
  }
  const {latMin, latMax, lonMin, lonMax} = EUROPA_MAP.view;
  return {lat: (latMin + latMax) / 2, lon: (lonMin + lonMax) / 2};
}

export const WASSER_FARBE = '#1f4e78';
export const NACHBAR_GRAU = '#8d939c';
export const GRENZEN_FARBE = '#17202b';

export interface KartenOptionen {
  landId: string;
  farbe: string;
}

/**
 * Malt die Europakarte in einen 2D-Kontext (Canvas): Wasser, graue Nachbarländer,
 * alle Länder in ihren Farben, das eigene Land in `farbe`, Nachbarländer des eigenen Landes grau.
 * Die Zeichenfläche ist für das Kartenverhältnis (Breite x Tiefe) gedacht.
 */
export function zeichneKarte(ctx: CanvasRenderingContext2D, breitePx: number, hoehePx: number, opt: KartenOptionen): void {
  const {lonMin, lonMax, latMin, latMax, k} = EUROPA_MAP.view;
  const mapBreite = (lonMax - lonMin) * k;
  const mapHoehe = latMax - latMin;
  const s = Math.min(breitePx / mapBreite, hoehePx / mapHoehe);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = WASSER_FARBE;
  ctx.fillRect(0, 0, breitePx, hoehePx);
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const eigeneId = normalisiereLandId(opt.landId);
  const eigeneFarbe = pruefeFarbe(opt.farbe);
  const grau = new Set(nachbarLaender(eigeneId));
  grau.delete(eigeneId);

  // Angrenzende Länder außerhalb der Karte (Nordafrika, Naher Osten) in Grau.
  ctx.fillStyle = NACHBAR_GRAU;
  ctx.strokeStyle = GRENZEN_FARBE;
  ctx.lineWidth = 0.12;
  for (const nachbar of EUROPA_MAP.neighbors) {
    const pfad = new Path2D(nachbar.path);
    ctx.fill(pfad);
    ctx.stroke(pfad);
  }

  // Länder der Karte in Reihenfolge zeichnen (kleine Länder liegen oben).
  for (const land of EUROPA_MAP.countries) {
    if (land.id === eigeneId) continue;
    const pfad = new Path2D(land.path);
    ctx.fillStyle = grau.has(land.id) ? NACHBAR_GRAU : land.color;
    ctx.fill(pfad);
    ctx.strokeStyle = GRENZEN_FARBE;
    ctx.lineWidth = 0.12;
    ctx.stroke(pfad);
  }

  // Eigenes Land zuletzt, damit es über Nachbarn liegt.
  const eigenes = EUROPA_MAP.countries.find((c) => c.id === eigeneId);
  if (eigenes) {
    const pfad = new Path2D(eigenes.path);
    ctx.fillStyle = eigeneFarbe;
    ctx.fill(pfad);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.26;
    ctx.stroke(pfad);
    ctx.strokeStyle = GRENZEN_FARBE;
    ctx.lineWidth = 0.1;
    ctx.stroke(pfad);
  }

  ctx.restore();
}
