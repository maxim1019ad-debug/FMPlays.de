// Länderschrift im Boden der 3D-Laufwelt von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM): Aufteilung des Namens in kurze Schriftzüge
// (3 bis 5 Buchstaben) und deren Verteilung im Land, damit die Schrift auch im
// Handy-Hochformat im Blick liegt und aus 26 m Entfernung lesbar bleibt.
import {EUROPA_MAP} from '../lib/mapData';
import {WELT_SKALA, landFlaeche, type LandFlaeche} from './welt';

/** Kleinste Buchstabenhöhe der Länderschrift (m), dünn und dezent. */
export const LAND_SCHRIFT_MIN_HOEHE = 5;
/** Größte Buchstabenhöhe der Länderschrift (m). */
export const LAND_SCHRIFT_MAX_HOEHE = 13;
/** Größte Breite eines Schriftzugs (m), damit ein Schriftzug in den Blick passt. */
export const LAND_SCHRIFT_MAX_BREITE = 30;

/** Bis zu diesem Kameraabstand (m) ist die Schrift im Nahbereich ganz weg. */
export const LAND_SCHRIFT_NAH_WEG = 30;
/** Ab diesem Kameraabstand (m) ist die Schrift am blassesten. */
export const LAND_SCHRIFT_FERN_BLASS = 220;

export interface LandSchriftDarstellung {
  sichtbar: boolean;
  /** Deckkraft 0 bis 1. */
  deckkraft: number;
  /** Größenfaktor der Schrift (0,85 bis 1,1). */
  groesse: number;
}

/**
 * Schriftgröße und Deckkraft je Kameraabstand (reine Logik): im Nahbereich weg,
 * bei weiter Sicht etwas größer und deutlich blasser, nie ganz unsichtbar.
 */
export function landSchriftDarstellung(abstand: number): LandSchriftDarstellung {
  if (!Number.isFinite(abstand) || abstand <= LAND_SCHRIFT_NAH_WEG) {
    return {sichtbar: false, deckkraft: 0, groesse: 0.85};
  }
  const t = Math.min(1, Math.max(0, (abstand - LAND_SCHRIFT_NAH_WEG) / (LAND_SCHRIFT_FERN_BLASS - LAND_SCHRIFT_NAH_WEG)));
  return {
    sichtbar: true,
    deckkraft: 0.58 - 0.36 * t,
    groesse: 0.85 + 0.25 * t,
  };
}

/** Zeichenbreite je Meter Buchstabenhöhe (fette Schrift) plus Rand links/rechts. */
const ZEICHEN_BREITE = 0.92;
const RAND_BREITE = 0.7;

/** Kurze Namen für sehr lange Ländernamen (bleiben in 2 bis 3 Schriftzüge teilbar). */
const KURZNAMEN: Record<string, string> = {
  BA: 'BOSNIEN',
  GB: 'BRITANNIEN',
  MK: 'MAZEDONIEN',
  VA: 'VATIKAN',
};

export interface LandSchriftSegment {
  text: string;
  /** Mitte des Schriftzugs in Karten-Einheiten (x = (lon - lonMin) * k, y = latMax - lat). */
  cx: number;
  cy: number;
  /** Buchstabenhöhe in Metern (5 bis 13). */
  hoehe: number;
  /** Geschätzte Breite des Schriftzugs in Metern. */
  breite: number;
}

/** Ländername in Großbuchstaben für den Boden (lange Namen gekürzt). */
export function landSchriftText(landId: string, name: string): string {
  return (KURZNAMEN[landId.toUpperCase()] ?? name).toUpperCase();
}

/**
 * Zerlegt einen Namen in 1 bis 3 Schriftzüge zu je 3 bis 5 Buchstaben:
 * 11 bis 15 Buchstaben -> 3 Teile, 7 bis 10 -> 2 Teile, bis 6 -> 1 Teil.
 */
export function teileLandname(text: string): string[] {
  const n = text.length;
  if (n === 0) return [];
  const teile = n >= 11 ? 3 : n >= 7 ? 2 : 1;
  const basis = Math.floor(n / teile);
  const rest = n % teile;
  const out: string[] = [];
  let pos = 0;
  for (let i = 0; i < teile; i++) {
    const laenge = basis + (i < rest ? 1 : 0);
    out.push(text.slice(pos, pos + laenge));
    pos += laenge;
  }
  return out;
}

/** Buchstabenhöhe in Metern: größer bei kurzen Schriftzügen, immer 5 bis 13 m. */
export function landSchriftHoehe(bboxBreiteM: number, bboxHoeheM: number, textLaenge: number): number {
  const faktor = Math.max(1, textLaenge) * ZEICHEN_BREITE + RAND_BREITE;
  const h = Math.min(bboxBreiteM / faktor, bboxHoeheM * 0.45, LAND_SCHRIFT_MAX_BREITE / faktor);
  return Math.min(LAND_SCHRIFT_MAX_HOEHE, Math.max(LAND_SCHRIFT_MIN_HOEHE, h));
}

/** Geschätzte Breite eines Schriftzugs in Metern. */
export function landSchriftBreite(textLaenge: number, hoehe: number): number {
  return hoehe * (Math.max(1, textLaenge) * ZEICHEN_BREITE + RAND_BREITE);
}

interface KartenPunkt {
  x: number;
  y: number;
}

const ringCache = new Map<string, KartenPunkt[][]>();

function pfadRinge(pfad: string): KartenPunkt[][] {
  const vorhanden = ringCache.get(pfad);
  if (vorhanden) return vorhanden;
  const ringe: KartenPunkt[][] = [];
  const teile = pfad.split(/[Mm]/).slice(1);
  for (const teil of teile) {
    const zahlen = teil.match(/-?\d+(?:\.\d+)?/g);
    if (!zahlen || zahlen.length < 6) continue;
    const ring: KartenPunkt[] = [];
    const n = zahlen.length - (zahlen.length % 2);
    for (let i = 0; i < n; i += 2) ring.push({x: Number(zahlen[i]), y: Number(zahlen[i + 1])});
    ringe.push(ring);
  }
  ringCache.set(pfad, ringe);
  return ringe;
}

/** True, wenn der Kartenpunkt (x, y) im Land-Pfad liegt (Strahl-Test, auch Inseln/Löcher). */
export function punktImLand(pfad: string, x: number, y: number): boolean {
  let drin = false;
  for (const ring of pfadRinge(pfad)) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i];
      const b = ring[j];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) drin = !drin;
    }
  }
  return drin;
}

/** Größtes Teilgebiet (Festland) eines Landes: umschließendes Rechteck in Karten-Einheiten. */
function hauptFlaeche(pfad: string): LandFlaeche | null {
  let beste: LandFlaeche | null = null;
  let besteFlaeche = -1;
  for (const ring of pfadRinge(pfad)) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const flaeche = (maxX - minX) * (maxY - minY);
    if (flaeche > besteFlaeche) {
      besteFlaeche = flaeche;
      beste = {minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2};
    }
  }
  return beste;
}

function findePlatz(
  pfad: string,
  flaeche: LandFlaeche,
  zielX: number,
  zielY: number,
  gewaehlt: {x: number; y: number; breiteM: number}[],
  breiteM: number,
): {x: number; y: number} | null {
  const w = flaeche.maxX - flaeche.minX;
  const h = flaeche.maxY - flaeche.minY;
  const kandidaten: {x: number; y: number; abstand: number}[] = [];
  for (let ix = -12; ix <= 12; ix++) {
    for (let iy = -12; iy <= 12; iy++) {
      const x = flaeche.cx + (ix / 12) * w * 0.44;
      const y = flaeche.cy + (iy / 12) * h * 0.44;
      const dx = (x - zielX) * WELT_SKALA;
      const dy = (y - zielY) * WELT_SKALA;
      kandidaten.push({x, y, abstand: Math.hypot(dx, dy)});
    }
  }
  kandidaten.sort((a, b) => a.abstand - b.abstand);
  // Abstand zu den schon gesetzten Schriftzügen: erst großzügig, dann knapper.
  // Überlappende Schriftzüge werden nie gesetzt (lieber einen weglassen).
  for (const anteil of [0.6, 0.45, 0.3, 0.2]) {
    for (const k of kandidaten) {
      if (!punktImLand(pfad, k.x, k.y)) continue;
      let zuNah = false;
      for (const g of gewaehlt) {
        const mindest = (anteil * (breiteM + g.breiteM)) / 2 / WELT_SKALA;
        if (Math.hypot((g.x - k.x) * WELT_SKALA, (g.y - k.y) * WELT_SKALA) < mindest) {
          zuNah = true;
          break;
        }
      }
      if (zuNah) continue;
      return {x: k.x, y: k.y};
    }
  }
  return null;
}

/** Städte eines Landes in Karten-Einheiten, größte zuerst. */
function landStaedte(landId: string): {x: number; y: number}[] {
  const id = landId.toUpperCase();
  const {lonMin, latMax, k} = EUROPA_MAP.view;
  return EUROPA_MAP.cities
    .filter((c) => c.country === id)
    .slice()
    .sort((a, b) => b.pop - a.pop)
    .map((c) => ({x: (c.lon - lonMin) * k, y: latMax - c.lat}));
}

/** Wählt bis zu n Städte aus, die möglichst weit auseinander liegen (große zuerst). */
function waehleStaedte(staedte: {x: number; y: number}[], n: number): {x: number; y: number}[] {
  for (const mindestM of [40, 25, 12, 0]) {
    const gewaehlt: {x: number; y: number}[] = [];
    for (const s of staedte) {
      if (gewaehlt.length >= n) break;
      if (gewaehlt.some((g) => Math.hypot((g.x - s.x) * WELT_SKALA, (g.y - s.y) * WELT_SKALA) < mindestM)) continue;
      gewaehlt.push(s);
    }
    if (gewaehlt.length >= n) return gewaehlt;
  }
  return staedte.slice(0, n);
}

/** Richtungen für einen Schriftzug neben einer Stadt (zuerst nach Norden, dann ringsum). */
const STADT_RICHTUNGEN: [number, number][] = [
  [0, -1],
  [-0.707, -0.707],
  [0.707, -0.707],
  [-1, 0],
  [1, 0],
  [0, 1],
];

/**
 * Schriftzüge eines Landes: bei großen Ländern 2 bis 3 Stücke zu 3 bis 5 Buchstaben.
 * Sie liegen an verschiedenen Stellen im Land (an den größten Städten, sonst entlang
 * der längeren Landesachse verteilt) und jeweils innerhalb der Landesgrenzen.
 */
export function landSchriftSegmente(
  landId: string,
  name: string,
  pfad: string,
  flaeche: LandFlaeche | null = landFlaeche(pfad),
): LandSchriftSegment[] {
  if (!flaeche) return [];
  // Inseln und Außengebiete verzerren das Rechteck: Schrift am Festland ausrichten.
  const festland = hauptFlaeche(pfad) ?? flaeche;
  const bboxW = (festland.maxX - festland.minX) * WELT_SKALA;
  const bboxH = (festland.maxY - festland.minY) * WELT_SKALA;
  if (bboxW < 9 || bboxH < 9) return [];
  const text = landSchriftText(landId, name);
  const teile = teileLandname(text);
  const n = teile.length;
  const bboxBreiteKarte = festland.maxX - festland.minX;
  const bboxHoeheKarte = festland.maxY - festland.minY;
  const langsX = bboxW >= bboxH;
  const staedte = n >= 2 ? waehleStaedte(landStaedte(landId), n) : [];
  const nutzeStaedte = n >= 2 && staedte.length >= n;
  const versatz = 10 / WELT_SKALA;
  const segmente: LandSchriftSegment[] = [];
  const gewaehlt: {x: number; y: number; breiteM: number}[] = [];
  for (let i = 0; i < n; i++) {
    const teil = teile[i];
    const hoehe = landSchriftHoehe(bboxW, bboxH, teil.length);
    const breite = landSchriftBreite(teil.length, hoehe);
    let zielX: number;
    let zielY: number;
    if (nutzeStaedte) {
      const stadt = staedte[i];
      zielX = stadt.x;
      zielY = stadt.y;
      // Schriftzug etwas neben die Stadt legen, damit die Stadt frei bleibt.
      for (const [dx, dy] of STADT_RICHTUNGEN) {
        const px = stadt.x + dx * versatz;
        const py = stadt.y + dy * versatz;
        if (punktImLand(pfad, px, py)) {
          zielX = px;
          zielY = py;
          break;
        }
      }
    } else {
      const anteil = n === 1 ? 0 : i / (n - 1) - 0.5;
      const quer = n === 1 ? 0 : (i % 2 === 0 ? -1 : 1) * 0.16;
      zielX = festland.cx + (langsX ? anteil * 0.5 * bboxBreiteKarte : quer * bboxBreiteKarte);
      zielY = festland.cy + (langsX ? quer * bboxHoeheKarte : anteil * 0.5 * bboxHoeheKarte);
    }
    const platz = findePlatz(pfad, festland, zielX, zielY, gewaehlt, breite);
    if (!platz) continue;
    gewaehlt.push({x: platz.x, y: platz.y, breiteM: breite});
    segmente.push({text: teil, cx: platz.x, cy: platz.y, hoehe, breite});
  }
  return segmente;
}
