// Weltdaten und Umrechnung für die 3D-Laufwelt von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM) stehen oben, das Malen der Karte unten.
import {EUROPA_MAP} from '../lib/mapData';
import {parsePath} from '../lib/geo';
import {getLandNeighbors} from '../data/adjacency';

/** Meter pro Karten-Einheit (1 Einheit = 1 Breitengrad, v5.7: dichte Welt, rund 6 m). */
export const WELT_SKALA = 6;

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

/** v8.0: Liegt der Punkt auf der Kartenfläche (mit Rand)? Nur der äußere Kartenrand blockt. */
export function istAufKartenFlaeche(x: number, z: number, rand = 1): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const {halbBreite, halbTiefe} = weltMasse();
  return Math.abs(x) <= halbBreite - rand && Math.abs(z) <= halbTiefe - rand;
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

/**
 * v5.16: Pastellfarbene Länderfarben mit 12 klar getrennten Farbtönen (Rot, Apricot, Beige,
 * Limette, Grün, Türkis, Blau, Indigo, Violett, Orchidee, Pink, Rosé). So bleiben Nachbarn
 * auch bei vielen Ländern unterscheidbar.
 */
export const LAND_PALETTE = [
  '#f2a6ab',
  '#f3c39a',
  '#f0e0a8',
  '#d6e8a0',
  '#9bd3a8',
  '#93cfc0',
  '#a4d2ec',
  '#aeb9eb',
  '#c3b0ea',
  '#d6b0e8',
  '#eab0d5',
  '#e0b4c4',
] as const;

/** Feste Pastellfarben für die Länder im Norden (Schweden, Norwegen, Finnland, Russland). */
const LAND_FESTFARBEN: Readonly<Record<string, string>> = {
  SE: '#bfb0ec',
  NO: '#f0dfae',
  FI: '#cbe7ab',
  RU: '#f4a3a7',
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
        // Alle Farben bei Nachbarn belegt: die am seltensten genutzte nehmen.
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
    // v5.16: Nachbesserung – kein Land teilt sich eine Farbe mit einem Landnachbarn.
    const cache = paletteCache;
    for (let runde = 0; runde < 4; runde++) {
      let geaendert = false;
      for (const land of EUROPA_MAP.countries) {
        if (LAND_FESTFARBEN[land.id]) continue;
        const meine = cache.get(land.id);
        const nachbarn = getLandNeighbors(land.id.toLowerCase())
          .map((n) => cache.get(n.toUpperCase()))
          .filter((f): f is string => Boolean(f));
        if (!meine || !nachbarn.includes(meine)) continue;
        const belegt = new Set<string>(nachbarn);
        // Auch die Farben der Nachbarn der Nachbarn meiden, damit der Abstand klar bleibt.
        for (const n of getLandNeighbors(land.id.toLowerCase())) {
          for (const nn of getLandNeighbors(n)) {
            const f = cache.get(nn.toUpperCase());
            if (f) belegt.add(f);
          }
        }
        const wahl = LAND_PALETTE.find((f) => !belegt.has(f)) ?? LAND_PALETTE.find((f) => !nachbarn.includes(f));
        if (wahl && wahl !== meine) {
          cache.set(land.id, wahl);
          geaendert = true;
        }
      }
      if (!geaendert) break;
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

export const WASSER_FARBE = '#3f9fe6';
export const WASSER_STRUKTUR = '#bfe8ff';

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

/** v5.7: Winzige Insel-Reste bleiben weg (dichte Welt: Schwelle passt zum Maßstab 6 m). */
export const MIN_INSEL_FLAECHE_M2 = 1.5;

function ringFlaeche(ring: readonly {x: number; z: number}[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    a += p.x * q.z - q.x * p.z;
  }
  return Math.abs(a) / 2;
}

/**
 * Filtert winzige Ringe (unter MIN_INSEL_FLAECHE_M2) heraus, damit keine losen Platten
 * über dem Meer stehen. Der größte Ring eines Landes bleibt immer (auch Zwergstaaten).
 * Die Ringe sind in Weltmetern (x rechts, z nach Süden).
 */
export function filtereKleineRinge<T extends readonly {x: number; z: number}[]>(ringe: readonly T[]): T[] {
  if (ringe.length <= 1) return ringe.slice();
  let groesster = ringe[0];
  let groessteFlaeche = ringFlaeche(ringe[0]);
  for (const ring of ringe) {
    const flaeche = ringFlaeche(ring);
    if (flaeche > groessteFlaeche) {
      groessteFlaeche = flaeche;
      groesster = ring;
    }
  }
  return ringe.filter((ring) => ring === groesster || ringFlaeche(ring) >= MIN_INSEL_FLAECHE_M2);
}

/**
 * Prüft, ob ein Weltpunkt auf einem Land der Karte liegt (nicht im Wasser).
 * Nutzt eine kleine Masken-Zeichenfläche; ohne DOM immer false.
 * v5.6: Winzige Insel-Reste werden auch hier weggelassen (wie auf dem Brett).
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
    const ringe = parsePath(land.path)
      .filter((ring) => ring.length >= 3)
      .map((ring) => ring.map(([ex, ey]) => ({x: ex * WELT_SKALA, z: ey * WELT_SKALA})));
    for (const ring of filtereKleineRinge(ringe)) {
      const teile = ring.map((p) => `${p.x / WELT_SKALA} ${p.z / WELT_SKALA}`);
      ctx.fill(new Path2D(`M${teile.join('L')}Z`));
    }
  }
  const daten = ctx.getImageData(0, 0, breitePx, hoehePx).data;
  const roh = new Uint8Array(breitePx * hoehePx);
  for (let i = 0; i < roh.length; i++) roh[i] = daten[i * 4] > 128 ? 1 : 0;
  // v5.16: Schmale Lücken zwischen zwei Ländern (1 bis 2 Pixel, rund 0,6 m) schließen,
  // damit die Figur über Ländergrenzen laufen kann. Die offene Küste bleibt, wo sie ist.
  const land = schliesseLandLuecken(roh, breitePx, hoehePx);
  return (x: number, z: number): boolean => {
    if (Math.abs(x) > masse.halbBreite || Math.abs(z) > masse.halbTiefe) return false;
    const px = Math.floor(((x + masse.halbBreite) / (masse.halbBreite * 2)) * breitePx);
    const py = Math.floor(((z + masse.halbTiefe) / (masse.halbTiefe * 2)) * hoehePx);
    if (px < 0 || py < 0 || px >= breitePx || py >= hoehePx) return false;
    return land[py * breitePx + px] === 1;
  };
}

/**
 * v5.16: Schließt schmale Wasser-Lücken in der Landmaske (Morphologisches Schließen mit
 * Radius 1 Pixel). Füllt nur Spalten bis 2 Pixel Breite, die von Land umschlossen sind;
 * breites Wasser und die offene Küste bleiben unverändert. Die Eingabe bleibt unberührt.
 */
export function schliesseLandLuecken(land: Uint8Array, breite: number, hoehe: number): Uint8Array {
  const n = breite * hoehe;
  const temp = new Uint8Array(n);
  const weit = new Uint8Array(n);
  const nahe = new Uint8Array(n);
  const rand = (wert: number): number => (wert ? 1 : 0);
  // 1) Verbreitern waagerecht
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const i = y * breite + x;
      temp[i] = land[i] || (x > 0 && land[i - 1]) || (x + 1 < breite && land[i + 1]) ? 1 : 0;
    }
  }
  // 2) Verbreitern senkrecht
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const i = y * breite + x;
      weit[i] = temp[i] || (y > 0 && temp[i - breite]) || (y + 1 < hoehe && temp[i + breite]) ? 1 : 0;
    }
  }
  // 3) Abtragen waagerecht
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const i = y * breite + x;
      const links = x > 0 ? weit[i - 1] : 1;
      const rechts = x + 1 < breite ? weit[i + 1] : 1;
      temp[i] = rand(weit[i] && links && rechts);
    }
  }
  // 4) Abtragen senkrecht
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      const i = y * breite + x;
      const oben = y > 0 ? temp[i - breite] : 1;
      const unten = y + 1 < hoehe ? temp[i + breite] : 1;
      nahe[i] = rand(temp[i] && oben && unten);
    }
  }
  return nahe;
}

