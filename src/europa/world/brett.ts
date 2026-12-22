// Die Europa-Karte als gemaltes Brett (v4.0) für die 3D-Welt von "Europa-Krone".
// Alle Länder-Plattformen werden zu je EINEM Netz verschmolzen (Oberseiten, Seitenwände, Kanten),
// darüber liegt EIN Bildspeicher mit Toenung, heller Küstenlinie, dunkler Grenzlinie und
// gemalten Ländernamen (kein HTML, keine Text-Geometrie).
import * as THREE from 'three';
import {parsePath} from '../lib/geo';
import {landSchriftText, punktImLand} from './landnamen';
import {
  KANTE_BREITE,
  bauePlattform,
  kantenFarbe,
  obenFarbe,
  seitenFarbe,
  fussFarbe,
  type Punkt2,
} from './plattformen';
import {WELT_SKALA, weltMasse} from './welt';

/** Breite des gemalten Kartenbilds in Pixeln (Höhe passend zum Seitenverhältnis der Karte). */
export const BRETT_TEXTUR_BREITE = 2048;
/** Deckkraft der Landesfarbe über den hellen Kacheln (leichte Toenung). */
export const BRETT_TOENUNG_DECKUNG = 0.56;
/** Breite der dunklen Grenzlinie in Metern (in der Textur etwa 3 px). */
export const BRETT_GRENZE_M = 1.6;
/** Breite des hellen Küstensaums in Metern (nach innen). */
export const BRETT_KUESTEN_SAUM_M = 2.6;
/** Faktor, mit dem die Landesfarbe für die gemalten Ländernamen abgedunkelt wird. */
export const BRETT_NAME_FAKTOR = 0.6;
/** Anteil Landesfarbe auf den hellen Kacheln der Oberseite. */
export const BRETT_OBEN_TINTE = 0.2;

/** Ein Land auf dem Brett: Umriss in Weltkoordinaten (Meter) und Kartenpfad. */
export interface BrettLand {
  id: string;
  name: string;
  /** Landesfarbe (#rrggbb). */
  farbe: string;
  /** Kartenpfad (SVG-Pfad in Karten-Einheiten wie in EUROPA_MAP). */
  pfad: string;
  /** Ringe in Weltkoordinaten (x rechts, z nach Süden, Meter). */
  ringe: Punkt2[][];
}

export interface BrettNetze {
  /** Oberseiten (Y = 0), helle Kachel-UV (1 Kachel = 2 m), leichte Landestoenung in Vertexfarbe. */
  oben: THREE.BufferGeometry;
  /** Seitenwände mit dunklem Fußstreifen, Vertexfarbe = Landesfarbe mal Bandton. */
  seiten: THREE.BufferGeometry;
  /** Helle Kante am Rand (6 cm). */
  kante: THREE.BufferGeometry;
  anzahlKloetze: number;
  dreiecke: number;
}

interface TeilMitFarbe {
  geo: THREE.BufferGeometry;
  farbe: THREE.Color;
  /** Farbfaktor für den Vertexfarben-Streifen (nur Seitenwand). */
  mitFarbe: boolean;
}

/** Verschmilzt mehrere Geometrien zu einem Netz (Position, Normale, UV, Vertexfarbe). */
function verschmelze(teile: readonly TeilMitFarbe[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let hatUv = false;
  for (const teil of teile) {
    const g = teil.geo;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const c = g.getAttribute('color');
    if (u) hatUv = true;
    const basis = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) nor.push(n.getX(i), n.getY(i), n.getZ(i));
      else nor.push(0, 1, 0);
      if (u) uv.push(u.getX(i), u.getY(i));
      else uv.push(0, 0);
      const r = c ? c.getX(i) : 1;
      const gg = c ? c.getY(i) : 1;
      const b = c ? c.getZ(i) : 1;
      col.push(r * teil.farbe.r, gg * teil.farbe.g, b * teil.farbe.b);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idx.push(basis + g.index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) idx.push(basis + i);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (hatUv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/** Farbe der Oberseite im Brett-Stil: helle Kacheln mit leichter Landestoenung. */
export function brettObenFarbe(landfarbe: THREE.Color): THREE.Color {
  return new THREE.Color('#f2f3f5').lerp(landfarbe, BRETT_OBEN_TINTE);
}

/** Baut die drei Netze (Oberseiten, Seitenwände, Kanten) für alle Länder als je ein Zeichenaufruf. */
export function baueBrett(flaechen: readonly BrettLand[]): BrettNetze {
  const obenTeile: TeilMitFarbe[] = [];
  const seitenTeile: TeilMitFarbe[] = [];
  const kantenTeile: TeilMitFarbe[] = [];
  let anzahlKloetze = 0;
  let dreiecke = 0;
  for (const land of flaechen) {
    const landfarbe = new THREE.Color(land.farbe);
    for (const ring of land.ringe) {
      if (ring.length < 3) continue;
      const teile = bauePlattform(ring);
      if (!teile) continue;
      anzahlKloetze += 1;
      obenTeile.push({geo: teile.oben, farbe: brettObenFarbe(landfarbe), mitFarbe: false});
      seitenTeile.push({geo: teile.seiten, farbe: seitenFarbe(landfarbe), mitFarbe: true});
      kantenTeile.push({geo: teile.kante, farbe: kantenFarbe(landfarbe), mitFarbe: false});
      dreiecke += (teile.oben.index?.count ?? 0) / 3 + (teile.seiten.getAttribute('position').count ?? 0) / 3 + (teile.kante.index?.count ?? 0) / 3;
    }
  }
  // Teile wieder freigeben (ihre Daten stecken jetzt in den verschmolzenen Netzen).
  for (const t of [...obenTeile, ...seitenTeile, ...kantenTeile]) t.geo.dispose();
  const leer = (): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute([], 3));
    return g;
  };
  return {
    oben: obenTeile.length > 0 ? verschmelze(obenTeile) : leer(),
    seiten: seitenTeile.length > 0 ? verschmelze(seitenTeile) : leer(),
    kante: kantenTeile.length > 0 ? verschmelze(kantenTeile) : leer(),
    anzahlKloetze,
    dreiecke: Math.round(dreiecke),
  };
}

interface Rechteck {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Größtes Ring-Rechteck (Festland) in Karten-Einheiten. */
function festlandRechteck(pfad: string): Rechteck | null {
  let beste: Rechteck | null = null;
  let besteFlaeche = -1;
  for (const ring of parsePath(pfad)) {
    if (ring.length < 3) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const flaeche = (maxX - minX) * (maxY - minY);
    if (flaeche > besteFlaeche) {
      besteFlaeche = flaeche;
      beste = {minX, minY, maxX, maxY};
    }
  }
  return beste;
}

/** Hellt eine Hex-Farbe auf oder dunkelt sie ab (Faktor < 1 = dunkler). */
function farbeMitFaktor(hex: string, faktor: number): string {
  const c = new THREE.Color(hex);
  const s = c.getHexString();
  void s;
  // In sRGB-Raum rechnen, damit der Faktor sichtbar gleichmäßig dunkler macht.
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  const teile = [1, 2, 3].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(m[i], 16) * faktor))));
  return `rgb(${teile[0]}, ${teile[1]}, ${teile[2]})`;
}

/** Zeichnet einen leicht gebogenen Schriftzug (Bogen nach oben wie auf einem Globus). */
function zeichneBogen(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  breiten: readonly number[],
  gesamt: number,
): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let u = -gesamt / 2;
  for (let i = 0; i < text.length; i++) {
    const mitte = u + breiten[i] / 2;
    const a = radius > 1e6 ? 0 : mitte / radius;
    const px = cx + radius * Math.sin(a);
    const py = cy + radius - radius * Math.cos(a);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a);
    ctx.fillText(text[i], 0, 0);
    ctx.restore();
    u += breiten[i];
  }
}

/** Malt den Ländernamen eines Landes groß und leicht gebogen in die Landesfläche (Karten-Einheiten → Pixel). */
function zeichneLandname(
  ctx: CanvasRenderingContext2D,
  land: BrettLand,
  breitePx: number,
  hoehePx: number,
  kartenBreite: number,
  kartenHoehe: number,
): void {
  const text = landSchriftText(land.id, land.name);
  if (!text) return;
  const rechteck = festlandRechteck(land.pfad);
  if (!rechteck) return;
  const bboxW = rechteck.maxX - rechteck.minX;
  const bboxH = rechteck.maxY - rechteck.minY;
  if (bboxW <= 0 || bboxH <= 0) return;
  const sx = breitePx / kartenBreite;
  const sy = hoehePx / kartenHoehe;
  const s = Math.min(sx, sy);
  const wPx = bboxW * s;
  const hPx = bboxH * s;
  const mitteX = ((rechteck.minX + rechteck.maxX) / 2) * sx;
  const mitteY = ((rechteck.minY + rechteck.maxY) / 2) * sy;
  const zeichen = [...text];
  const farbe = farbeMitFaktor(land.farbe, BRETT_NAME_FAKTOR);
  // Schriftgröße: höchstens 34 % der Landes­höhe und so, dass der Name in 88 % der Breite passt.
  let fontPx = Math.min(hPx * 0.34, (wPx * 0.88) / (text.length * 0.66), 54);
  fontPx = Math.max(9, fontPx);
  const imLand = (px: number, py: number): boolean => {
    const ex = px / sx;
    const ey = py / sy;
    return punktImLand(land.pfad, ex, ey);
  };
  ctx.save();
  ctx.fillStyle = farbe;
  for (const faktor of [1, 0.82, 0.66, 0.52, 0.4]) {
    const fp = Math.max(8, fontPx * faktor);
    ctx.font = `800 ${fp.toFixed(1)}px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif`;
    const breiten = zeichen.map((z) => ctx.measureText(z).width);
    const gesamt = breiten.reduce((a, b) => a + b, 0);
    if (gesamt > wPx * 0.95) continue;
    const bogen = gesamt * 0.07;
    const radius = (gesamt * gesamt) / (8 * bogen);
    for (const versatz of [0, -0.1, 0.1, -0.2, 0.2, 0.3, -0.3]) {
      const cy = mitteY + bboxH * sy * versatz;
      // Alle Buchstabenmitten müssen im Land liegen.
      let drin = 0;
      let u = -gesamt / 2;
      for (let i = 0; i < zeichen.length; i++) {
        const m = u + breiten[i] / 2;
        const a = m / radius;
        const px = mitteX + radius * Math.sin(a);
        const py = cy + radius - radius * Math.cos(a);
        if (imLand(px, py)) drin += 1;
        u += breiten[i];
      }
      if (drin < zeichen.length) continue;
      zeichneBogen(ctx, text, mitteX, cy, radius, breiten, gesamt);
      ctx.restore();
      return;
    }
  }
  ctx.restore();
}

/**
 * Malt das Kartenbrett in eine 2D-Zeichenfläche: Landesfarbe als Toenung, heller Küstensaum
 * (nach innen), dunkle Grenzlinie und die Ländernamen. Ohne DOM in Node nicht aufrufbar.
 */
export function zeichneBrett(
  ctx: CanvasRenderingContext2D,
  breitePx: number,
  hoehePx: number,
  flaechen: readonly BrettLand[],
  optionen: {namen?: boolean} = {},
): void {
  if (!(breitePx > 0) || !(hoehePx > 0)) return;
  const {halbBreite, halbTiefe} = weltMasse();
  const kartenBreite = (2 * halbBreite) / WELT_SKALA;
  const kartenHoehe = (2 * halbTiefe) / WELT_SKALA;
  const sx = breitePx / kartenBreite;
  const sy = hoehePx / kartenHoehe;
  const pxProMeter = sx / WELT_SKALA;

  ctx.clearRect(0, 0, breitePx, hoehePx);

  // Umrisse als Pfade (Karten-Einheiten → Pixel).
  const pfade = flaechen.map((land) => {
    const pfad = new Path2D();
    for (const ring of parsePath(land.pfad)) {
      if (ring.length < 3) continue;
      pfad.moveTo(ring[0][0] * sx, ring[0][1] * sy);
      for (let i = 1; i < ring.length; i++) pfad.lineTo(ring[i][0] * sx, ring[i][1] * sy);
      pfad.closePath();
    }
    return pfad;
  });

  // 1. Landesfarbe als leichte Toenung über den hellen Kacheln.
  ctx.save();
  ctx.globalAlpha = BRETT_TOENUNG_DECKUNG;
  for (let i = 0; i < flaechen.length; i++) {
    ctx.fillStyle = flaechen[i].farbe;
    ctx.fill(pfade[i], 'evenodd');
  }
  ctx.restore();

  // 2. Heller Küstensaum, nur nach innen (in die Landesfläche geklippt).
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255, 249, 232, 0.82)';
  ctx.lineWidth = 2 * BRETT_KUESTEN_SAUM_M * pxProMeter;
  for (let i = 0; i < flaechen.length; i++) {
    ctx.save();
    ctx.clip(pfade[i], 'evenodd');
    ctx.stroke(pfade[i]);
    ctx.restore();
  }
  ctx.restore();

  // 3. Dunkle Grenzlinie (2 bis 4 px in der Textur, aus der Ferne deutlich).
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20, 26, 34, 0.8)';
  ctx.lineWidth = Math.max(2, BRETT_GRENZE_M * pxProMeter);
  for (let i = 0; i < flaechen.length; i++) ctx.stroke(pfade[i]);
  ctx.restore();

  // 4. Ländernamen (gemalt, leicht gebogen, in abgedunkelter Landesfarbe).
  if (optionen.namen !== false) {
    for (const land of flaechen) zeichneLandname(ctx, land, breitePx, hoehePx, kartenBreite, kartenHoehe);
  }
}

/** Legt den Bildspeicher des Bretts an (2048 px breit, Höhe im Kartenverhältnis). Ohne DOM null. */
export function erstelleBrettTextur(flaechen: readonly BrettLand[]): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const {breite, tiefe} = weltMasse();
  const hoehePx = Math.round((BRETT_TEXTUR_BREITE * tiefe) / breite);
  const canvas = document.createElement('canvas');
  canvas.width = BRETT_TEXTUR_BREITE;
  canvas.height = hoehePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  zeichneBrett(ctx, BRETT_TEXTUR_BREITE, hoehePx, flaechen);
  const textur = new THREE.CanvasTexture(canvas);
  textur.colorSpace = THREE.SRGBColorSpace;
  textur.anisotropy = 4;
  textur.generateMipmaps = true;
  textur.minFilter = THREE.LinearMipmapLinearFilter;
  textur.magFilter = THREE.LinearFilter;
  textur.wrapS = THREE.ClampToEdgeWrapping;
  textur.wrapT = THREE.ClampToEdgeWrapping;
  return textur;
}

/** Maße des Bretts für Tests und Doku. */
export const BRETT_MASSE = {
  BRETT_TEXTUR_BREITE,
  BRETT_TOENUNG_DECKUNG,
  BRETT_GRENZE_M,
  BRETT_KUESTEN_SAUM_M,
  BRETT_NAME_FAKTOR,
  BRETT_OBEN_TINTE,
  KANTE_BREITE,
  obenFarbe,
  fussFarbe,
} as const;
