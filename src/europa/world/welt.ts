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

/** Matte, helle Länderfarben für die 3D-Karte (wie im Vorbild). */
export const LAND_PALETTE = ['#e06970', '#57b39b', '#e0c372', '#7b9fe0', '#a293dd', '#e8a374'] as const;

/** Feste Farben für die Länder, die im Vorbild klar zu sehen sind (Schweden, Norwegen, Finnland, Russland). */
const LAND_FESTFARBEN: Readonly<Record<string, string>> = {
  SE: '#a293dd',
  NO: '#e0c372',
  FI: '#7b9fe0',
  RU: '#e06970',
};

let paletteCache: Map<string, string> | null = null;

/**
 * Kräftige Farbe je Land: Nachbarländer bekommen möglichst verschiedene Farben
 * aus LAND_PALETTE (greedy, deterministisch).
 */
export function landPaletteFarbe(landId: string): string {
  const id = normalisiereLandId(landId);
  if (!paletteCache) {
    paletteCache = new Map();
    const degree = new Map<string, number>();
    for (const land of EUROPA_MAP.countries) {
      degree.set(land.id, getLandNeighbors(land.id.toLowerCase()).length);
    }
    // Feste Vorbildfarben zuerst eintragen, damit Nachbarländer sie meiden.
    for (const [id, farbe] of Object.entries(LAND_FESTFARBEN)) paletteCache.set(id, farbe);
    const order = EUROPA_MAP.countries
      .slice()
      .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.id.localeCompare(b.id));
    for (const land of order) {
      if (paletteCache.has(land.id)) continue;
      const used = new Set<string>();
      for (const nachbar of getLandNeighbors(land.id.toLowerCase())) {
        const farbe = paletteCache.get(nachbar.toUpperCase());
        if (farbe) used.add(farbe);
      }
      let wahl: string | undefined = LAND_PALETTE.find((farbe) => !used.has(farbe));
      if (!wahl) {
        // Alle sechs Farben bei Nachbarn belegt: die am seltensten genutzte nehmen.
        let beste: string = LAND_PALETTE[0];
        let besteZahl = Infinity;
        for (const farbe of LAND_PALETTE) {
          let zahl = 0;
          for (const nachbar of getLandNeighbors(land.id.toLowerCase())) {
            if (paletteCache.get(nachbar.toUpperCase()) === farbe) zahl += 1;
          }
          if (zahl < besteZahl) {
            besteZahl = zahl;
            beste = farbe;
          }
        }
        wahl = beste;
      }
      paletteCache.set(land.id, wahl);
    }
  }
  return paletteCache.get(id) ?? LAND_PALETTE[0];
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

export const WASSER_FARBE = '#2378c4';
export const WASSER_STRUKTUR = '#5bb3f0';
export const KUESTEN_SAUM = '#4da6e8';
export const KUESTEN_KONTUR = '#101418';
export const NACHBAR_GRAU = '#8d939c';
export const GRENZEN_FARBE = '#111111';

export interface LandFlaeche {
  /** Grenzen in Karten-Einheiten (x = (lon - lonMin) * k, y = latMax - lat). */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
}

/** Umschließendes Rechteck eines SVG-Pfads (nur M/L-Punkte) in Karten-Einheiten. */
export function landFlaeche(pfadText: string): LandFlaeche | null {
  const zahlen = pfadText.match(/-?\d+(?:\.\d+)?/g);
  if (!zahlen || zahlen.length < 4) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const n = zahlen.length - (zahlen.length % 2);
  for (let i = 0; i < n; i += 2) {
    const x = Number(zahlen[i]);
    const y = Number(zahlen[i + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return {minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2};
}

/** Karten-Einheit -> Weltkoordinaten (Meter). */
export function kartenEinheitZuWelt(ex: number, ey: number): WeltPunkt {
  const {halbBreite, halbTiefe} = weltMasse();
  return {x: ex * WELT_SKALA - halbBreite, z: ey * WELT_SKALA - halbTiefe};
}

/**
 * Prüft, ob ein Weltpunkt auf einem Land der Karte liegt (nicht im Wasser).
 * Nutzt eine kleine Masken-Zeichenfläche; ohne DOM immer false.
 */
export function erstelleLandPruefer(breitePx = 1024): (x: number, z: number) => boolean {
  if (typeof document === 'undefined') return () => false;
  const masse = weltMasse();
  const hoehePx = Math.max(1, Math.round((breitePx * masse.tiefe) / masse.breite));
  const canvas = document.createElement('canvas');
  canvas.width = breitePx;
  canvas.height = hoehePx;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) return () => false;
  const {lonMin, lonMax, latMin, latMax, k} = EUROPA_MAP.view;
  const mapBreite = (lonMax - lonMin) * k;
  const mapHoehe = latMax - latMin;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, breitePx, hoehePx);
  ctx.setTransform(breitePx / mapBreite, 0, 0, hoehePx / mapHoehe, 0, 0);
  ctx.fillStyle = '#ffffff';
  for (const land of EUROPA_MAP.countries) {
    ctx.fill(new Path2D(land.path));
  }
  const daten = ctx.getImageData(0, 0, breitePx, hoehePx).data;
  return (x: number, z: number): boolean => {
    if (Math.abs(x) > masse.halbBreite || Math.abs(z) > masse.halbTiefe) return false;
    const px = Math.floor(((x + masse.halbBreite) / (masse.halbBreite * 2)) * breitePx);
    const py = Math.floor(((z + masse.halbTiefe) / (masse.halbTiefe * 2)) * hoehePx);
    if (px < 0 || py < 0 || px >= breitePx || py >= hoehePx) return false;
    return daten[(py * breitePx + px) * 4] > 128;
  };
}

export interface KartenOptionen {
  landId: string;
  farbe: string;
  /** true: Wasser bleibt durchsichtig (darunter liegt die animierte Wasserfläche). */
  transparentesWasser?: boolean;
}

/**
 * Malt die Europakarte in einen 2D-Kontext (Canvas): Wasser, graue Nachbarländer,
 * alle Länder in kräftigen Farben, das eigene Land in `farbe`, dicke schwarze Grenzen
 * und ein heller Küstensaum.
 * Die Zeichenfläche ist für das Kartenverhältnis (Breite x Tiefe) gedacht.
 */
export function zeichneKarte(ctx: CanvasRenderingContext2D, breitePx: number, hoehePx: number, opt: KartenOptionen): void {
  const {lonMin, lonMax, latMin, latMax, k} = EUROPA_MAP.view;
  const mapBreite = (lonMax - lonMin) * k;
  const mapHoehe = latMax - latMin;
  const s = Math.min(breitePx / mapBreite, hoehePx / mapHoehe);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (opt.transparentesWasser) {
    if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, breitePx, hoehePx);
  } else {
    ctx.fillStyle = WASSER_FARBE;
    ctx.fillRect(0, 0, breitePx, hoehePx);
  }
  ctx.setTransform(s, 0, 0, s, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const eigeneId = normalisiereLandId(opt.landId);
  const eigeneFarbe = pruefeFarbe(opt.farbe);
  const grau = new Set(nachbarLaender(eigeneId));
  grau.delete(eigeneId);

  // Angrenzende Länder außerhalb der Karte (Nordafrika, Naher Osten) in Grau.
  const pfade: {path: string; fill: string}[] = [];
  for (const nachbar of EUROPA_MAP.neighbors) {
    pfade.push({path: nachbar.path, fill: NACHBAR_GRAU});
  }
  for (const land of EUROPA_MAP.countries) {
    const fill = land.id === eigeneId ? eigeneFarbe : grau.has(land.id) ? NACHBAR_GRAU : landPaletteFarbe(land.id);
    pfade.push({path: land.path, fill});
  }

  // 1. Dicke schwarze Außenkontur um alles Land.
  ctx.strokeStyle = KUESTEN_KONTUR;
  ctx.lineWidth = 0.62;
  for (const p of pfade) ctx.stroke(new Path2D(p.path));
  // 2. Heller Küstensaum.
  ctx.strokeStyle = KUESTEN_SAUM;
  ctx.lineWidth = 0.44;
  for (const p of pfade) ctx.stroke(new Path2D(p.path));
  // 3. Länderflächen mit dicken schwarzen Grenzen.
  for (const p of pfade) {
    const pfad = new Path2D(p.path);
    ctx.fillStyle = p.fill;
    ctx.fill(pfad);
    ctx.strokeStyle = GRENZEN_FARBE;
    ctx.lineWidth = 0.12;
    ctx.stroke(pfad);
  }

  ctx.restore();
}
