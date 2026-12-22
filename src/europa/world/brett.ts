// Die Europa-Karte als natürliches 3D-Brett (v5.0) für die 3D-Welt von "Europa-Krone".
// Alle Länder-Plattformen werden zu je EINEM Netz verschmolzen (Oberseiten, Seitenwände, Kanten),
// darüber liegt EIN gemaltes Bodenbild: Biome (Schnee, Sand, Wiese, Steppe) als Pixelbild mit
// Maserung, weiße Sandstrände an den Küsten, dünne Regionslinien und dicke schwarze Landesgrenzen.
// Die großen Ländernamen liegen auf einer eigenen scharfen Ebene (landnamen3d.ts).
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {parsePath} from '../lib/geo';
import {biomArt, biomFarbe, biomFleckFarbe} from './biome';
import {KARTEN_SEEN} from './gewaesser';
import {REGION_LINIEN, REGION_LINIE_BREITE_M} from './regionen';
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
/** Deckkraft der Landesfarbe über dem Biom (v5.1: kräftige, flache Landesfarben wie im Vorbild). */
export const BRETT_TOENUNG_DECKUNG = 0.94;
/** Breite der schwarzen Landesgrenze in Metern (v5.3: satt und durchgehend wie im Vorbild). */
export const BRETT_GRENZE_M = 2.6;
/** Breite des hellen Sandstrands entlang der Küsten in Metern (nach innen). */
export const BRETT_KUESTEN_SAUM_M = 2.6;
/** Faktor, mit dem die Landesfarbe für gemalte Ländernamen abgedunkelt wird (Alt-Wert). */
export const BRETT_NAME_FAKTOR = 0.6;
/** Anteil Landesfarbe auf den hellen Kacheln der Oberseite. */
export const BRETT_OBEN_TINTE = 0.2;
/** Farbe der Sandstein-Wände unter der Küste. */
export const BRETT_WAND_FARBE = '#d9c59b';
/** Auflösung des Biom-Pixelbilds (Breite in Pixeln, wird auf die Textur hochskaliert). */
export const BIOM_BILD_BREITE = 1024;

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
  /** Seitenwände mit dunklem Fußstreifen, Vertexfarbe = Sandstein mal Bandton. */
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
  const wandFarbe = new THREE.Color(BRETT_WAND_FARBE);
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
      // Sandsteinwände statt Landesfarbe: sieht aus wie eine echte Sandküste.
      seitenTeile.push({geo: teile.seiten, farbe: seitenFarbe(wandFarbe), mitFarbe: true});
      kantenTeile.push({geo: teile.kante, farbe: kantenFarbe(wandFarbe), mitFarbe: false});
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

// --- Pixelbild: Biome, Maserung, Sandstrand ---------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function wertRauschen(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function begrenze01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/**
 * Malt die Biome als Pixelbild (Schnee, Sand, Wiese, Steppe) mit weichen Übergängen,
 * feiner Maserung und weißem Sandstrand entlang der Küsten (nur auf Land).
 * Ohne DOM nicht aufrufbar.
 */
function zeichneBiomBild(
  ctx: CanvasRenderingContext2D,
  breitePx: number,
  hoehePx: number,
  flaechen: readonly BrettLand[],
  saumCtx?: CanvasRenderingContext2D,
): void {
  const bw = Math.max(16, Math.min(BIOM_BILD_BREITE, breitePx));
  const bh = Math.max(16, Math.round((bw * hoehePx) / breitePx));
  const {lonMin, lonMax, latMin, latMax, k} = EUROPA_MAP.view;
  const kartenBreite = (lonMax - lonMin) * k;
  const kartenHoehe = latMax - latMin;
  const meterProPx = (kartenBreite * WELT_SKALA) / bw;

  // Landmaske in derselben Auflösung rastern und auslesen.
  const maske = document.createElement('canvas');
  maske.width = bw;
  maske.height = bh;
  const mctx = maske.getContext('2d', {willReadFrequently: true});
  if (!mctx) return;
  mctx.fillStyle = '#000000';
  mctx.fillRect(0, 0, bw, bh);
  mctx.setTransform(bw / kartenBreite, 0, 0, bh / kartenHoehe, 0, 0);
  mctx.fillStyle = '#ffffff';
  for (const land of flaechen) mctx.fill(new Path2D(land.pfad), 'evenodd');
  const maskenDaten = mctx.getImageData(0, 0, bw, bh).data;

  // Abstand zum Meer (Chamfer-Distanz, 2 Durchläufe): Grundlage für den Sandstrand.
  const unendlich = 1 << 28;
  const dist = new Int32Array(bw * bh);
  for (let i = 0; i < bw * bh; i++) dist[i] = maskenDaten[i * 4] > 128 ? unendlich : 0;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (dist[i] === 0) continue;
      let d = dist[i];
      if (x > 0) d = Math.min(d, dist[i - 1] + 10);
      if (y > 0) d = Math.min(d, dist[i - bw] + 10);
      if (x > 0 && y > 0) d = Math.min(d, dist[i - bw - 1] + 14);
      if (x < bw - 1 && y > 0) d = Math.min(d, dist[i - bw + 1] + 14);
      dist[i] = d;
    }
  }
  for (let y = bh - 1; y >= 0; y--) {
    for (let x = bw - 1; x >= 0; x--) {
      const i = y * bw + x;
      if (dist[i] === 0) continue;
      let d = dist[i];
      if (x < bw - 1) d = Math.min(d, dist[i + 1] + 10);
      if (y < bh - 1) d = Math.min(d, dist[i + bw] + 10);
      if (x < bw - 1 && y < bh - 1) d = Math.min(d, dist[i + bw + 1] + 14);
      if (x > 0 && y < bh - 1) d = Math.min(d, dist[i + bw - 1] + 14);
      dist[i] = d;
    }
  }

  const bild = document.createElement('canvas');
  bild.width = bw;
  bild.height = bh;
  const bctx = bild.getContext('2d');
  if (!bctx) return;
  const image = bctx.createImageData(bw, bh);
  const daten = image.data;
  const sandStrand: [number, number, number] = [241, 227, 186];
  const weisserStrand: [number, number, number] = [255, 250, 237];
  // Eigener Küstensaum (wird erst NACH der Landesfarbe aufgelegt, damit er sichtbar bleibt).
  let saumKlein: HTMLCanvasElement | null = null;
  let saumDaten: Uint8ClampedArray | null = null;
  if (saumCtx) {
    saumKlein = document.createElement('canvas');
    saumKlein.width = bw;
    saumKlein.height = bh;
    const sctx = saumKlein.getContext('2d');
    if (sctx) saumDaten = sctx.createImageData(bw, bh).data;
  }

  for (let y = 0; y < bh; y++) {
    const lat = latMax - ((y + 0.5) / bh) * kartenHoehe;
    for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (dist[i] === 0) continue; // Meer bleibt durchsichtig
      const lon = lonMin + (((x + 0.5) / bw) * kartenBreite) / k;
      // Maserung: zwei Rausch-Ebenen plus feines Korn.
      const n1 = wertRauschen(lon * 2.1, lat * 2.1, 11);
      const n2 = wertRauschen(lon * 7.3, lat * 7.3, 37);
      const n3 = wertRauschen(lon * 19.0, lat * 19.0, 73);
      const variation = begrenze01(0.5 + (n1 - 0.5) * 0.95 + (n2 - 0.5) * 0.4 + (n3 - 0.5) * 0.16);
      const farbe = biomFarbe(lon, lat, variation);
      // Leichte Helligkeitswellen wie bei einer echten Reliefkarte.
      const relief = (wertRauschen(lon * 1.1 + 5, lat * 1.1 + 3, 5) - 0.5) * 14;
      let r = farbe.r + relief;
      let g = farbe.g + relief;
      let b = farbe.b + relief * 0.8;

      // Weißer Sandstrand an der Küste, weich ins Land übergehend.
      const dMeter = (dist[i] / 10) * meterProPx;
      const saumBreite = BRETT_KUESTEN_SAUM_M * 2.0;
      if (dMeter < saumBreite) {
        const t = 1 - dMeter / saumBreite;
        const ziel = t > 0.62 ? weisserStrand : sandStrand;
        const f = begrenze01(t * 1.7);
        r += (ziel[0] - r) * f;
        g += (ziel[1] - g) * f;
        b += (ziel[2] - b) * f;
        if (saumDaten) {
          const so = i * 4;
          const sfarbe = t > 0.4 ? weisserStrand : sandStrand;
          saumDaten[so] = sfarbe[0];
          saumDaten[so + 1] = sfarbe[1];
          saumDaten[so + 2] = sfarbe[2];
          saumDaten[so + 3] = Math.round(255 * begrenze01(t * 1.5) * 0.92);
        }
      }
      const o = i * 4;
      daten[o] = Math.max(0, Math.min(255, r));
      daten[o + 1] = Math.max(0, Math.min(255, g));
      daten[o + 2] = Math.max(0, Math.min(255, b));
      daten[o + 3] = 255;
    }
  }
  bctx.putImageData(image, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bild, 0, 0, breitePx, hoehePx);
  ctx.restore();
  if (saumCtx && saumKlein && saumDaten) {
    const sctx = saumKlein.getContext('2d');
    if (sctx) {
      const sImage = sctx.createImageData(bw, bh);
      sImage.data.set(saumDaten);
      sctx.putImageData(sImage, 0, 0);
      saumCtx.save();
      saumCtx.imageSmoothingEnabled = true;
      saumCtx.imageSmoothingQuality = 'high';
      saumCtx.drawImage(saumKlein, 0, 0, breitePx, hoehePx);
      saumCtx.restore();
    }
  }
}

/**
 * Malt das Kartenbrett in eine 2D-Zeichenfläche: Biome mit Maserung, weiße Sandstrände,
 * politische Tönung, Sandsaum um Seen, dünne Regionslinien und dicke schwarze Grenzen.
 * Die großen Ländernamen kommen aus landnamen3d.ts. Ohne DOM nicht aufrufbar.
 */
export function zeichneBrett(
  ctx: CanvasRenderingContext2D,
  breitePx: number,
  hoehePx: number,
  flaechen: readonly BrettLand[],
  _optionen: {namen?: boolean} = {},
): void {
  if (!(breitePx > 0) || !(hoehePx > 0)) return;
  const {halbBreite, halbTiefe} = weltMasse();
  const kartenBreite = (2 * halbBreite) / WELT_SKALA;
  const kartenHoehe = (2 * halbTiefe) / WELT_SKALA;
  const sx = breitePx / kartenBreite;
  const sy = hoehePx / kartenHoehe;
  const pxProMeter = sx / WELT_SKALA;
  const {lonMin, latMax, k} = EUROPA_MAP.view;
  const lonLatZuPx = (lon: number, lat: number): [number, number] => [(lon - lonMin) * k * sx, (latMax - lat) * sy];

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
  const landPfad = new Path2D();
  for (const pfad of pfade) landPfad.addPath(pfad);

  // 1. Biome, Maserung und Sandstrand als Pixelbild.
  const saumBild = document.createElement('canvas');
  saumBild.width = breitePx;
  saumBild.height = hoehePx;
  zeichneBiomBild(ctx, breitePx, hoehePx, flaechen, saumBild.getContext('2d') ?? undefined);

  // 2. Landesfarbe als leichte politische Tönung.
  ctx.save();
  ctx.globalAlpha = BRETT_TOENUNG_DECKUNG;
  for (let i = 0; i < flaechen.length; i++) {
    ctx.fillStyle = flaechen[i].farbe;
    ctx.fill(pfade[i], 'evenodd');
  }
  ctx.restore();

  // 2b. Heller Küstensaum über der Landesfarbe (wie im Vorbild entlang der Küste sichtbar).
  ctx.save();
  ctx.drawImage(saumBild, 0, 0);
  ctx.restore();

  // 3. Feine Flecken und Grasspitzen (nur auf Land, per source-atop).
  const rnd = mulberry32(20261222);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const flecken = 0; // v5.1: keine Flecken, flache Landesfarben
  for (let i = 0; i < flecken; i++) {
    const px = rnd() * breitePx;
    const py = rnd() * hoehePx;
    const lon = lonMin + ((px / breitePx) * kartenBreite) / k;
    const lat = latMax - (py / hoehePx) * kartenHoehe;
    const art = biomArt(lon, lat);
    const hell = rnd() > 0.48;
    const fc = biomFleckFarbe(art, hell);
    const r = (1.5 + rnd() * 8) * (breitePx / 2048);
    ctx.fillStyle = `rgba(${Math.round(fc.r)}, ${Math.round(fc.g)}, ${Math.round(fc.b)}, ${(0.05 + rnd() * 0.1).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(px, py, r * (1 + rnd() * 0.7), r, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. Sandsaum um die Seen (der Wasserspiegel selbst kommt aus gewaesser.ts).
  ctx.save();
  ctx.lineWidth = Math.max(1, 0.9 * pxProMeter);
  ctx.strokeStyle = 'rgba(248, 240, 216, 0.65)';
  for (const see of KARTEN_SEEN) {
    const [cx, cy] = lonLatZuPx(see.lon, see.lat);
    const a = see.rx * k * WELT_SKALA * pxProMeter;
    const b = see.ry * WELT_SKALA * pxProMeter;
    if (a < 0.5 && b < 0.5) continue;
    ctx.beginPath();
    ctx.ellipse(cx, cy, a, b, (see.dreh * Math.PI) / 180, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 5. Dünne Regionslinien innerhalb der Länder (auf Land geklippt).
  ctx.save();
  ctx.clip(landPfad, 'evenodd');
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(28, 36, 56, 0.24)'; // v5.3: feine dunkle Regionslinien wie im Vorbild
  ctx.lineWidth = Math.max(1, REGION_LINIE_BREITE_M * pxProMeter);
  for (const linie of REGION_LINIEN) {
    if (linie.punkte.length < 2) continue;
    ctx.beginPath();
    for (let i = 0; i < linie.punkte.length; i++) {
      const [px, py] = lonLatZuPx(linie.punkte[i][0], linie.punkte[i][1]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 6. Dicke, durchgehende schwarze Landesgrenzen (inkl. Küstenlinie).
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#0b0f15'; // v5.3: satte schwarze Grenzen und Küstenlinie
  ctx.lineWidth = Math.max(3, BRETT_GRENZE_M * pxProMeter);
  for (let i = 0; i < flaechen.length; i++) ctx.stroke(pfade[i]);
  ctx.restore();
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
