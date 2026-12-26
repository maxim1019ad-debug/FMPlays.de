// Die Europa-Karte als flaches 3D-Brett (v5.5, Küsten v5.6) für die 3D-Welt von "Europa-Krone".
// Jedes Land ist eine saubere, flache Fläche in klarer Landesfarbe (Vertexfarben, kein Bild,
// keine Flecken). Alle Länder werden zu je EINEM Netz verschmolzen: Oberseiten, Seitenwände
// in dunklerer Landesfarbe, dünne helle Kante und schmale dunkle Grenzlinien als echtes Band
// (scharf, nicht verschmiert). Die großen Ländernamen liegen auf einer eigenen scharfen Ebene.
import * as THREE from 'three';
import {
  baueBand,
  bauePlattform,
  kantenFarbe,
  type Punkt2,
} from './plattformen';

/** v8.0: Abstand der Probe nach außen, um Küste (Wasser) von einer Grenze zwischen Ländern zu trennen. */
const GRENZ_PROBE_M = 1.1;

/** v8.1: Grenzlinie im Laufmodus kraeftiger (1,6 m statt 0,9 m in v8.0), nur zwischen Laendern. */
export const BRETT_GRENZE_M = 1.6;
/** v8.1: Grenzlinie in der Kartenansicht deutlich dicker (4,8 m statt 2,4 m in v8.0), nur zwischen Laendern. */
export const BRETT_GRENZE_KARTE_M = 4.8;
/** Höhe der Grenzlinie über dem Boden (Meter): 6 cm über dem Gelände, dazu polygonOffset und depthWrite: false. */
export const BRETT_GRENZE_Y = 0.06;
/** v5.9: Das breite helle Flachwasser-Band ist weg; das Meer beginnt direkt am Land. Werte bleiben nur für alte Aufrufe stehen. */
export const KUESTE_BREITE_M = 0;
export const KUESTE_Y = 0;
/** v5.16: Heller Rand um eroberte Gebiete (Breite, Hoehe, Farbe). */
export const EROBERT_RAND_M = 0.5;
export const EROBERT_RAND_Y = 0.052;
export const EROBERT_RAND_FARBE = '#fff6dc';
/** v9.0: Kraeftig gruener Rand um verbuendete Laender (auf der Karte sofort erkennbar). */
export const VERBUENDET_RAND_FARBE = '#4dff96';
export const VERBUENDET_RAND_M = 0.9;
export const VERBUENDET_RAND_Y = 0.056;
/** v5.16: Dunkler Streifen-Faktor im Muster eroberter Gebiete (0,74 = 26 % dunkler). */
export const EROBERT_STREIFEN_FAKTOR = 0.74;
/** v7.5: Helle, gestrichelte Trennlinie zwischen gleichfarbigen Nachbarlaendern. */
export const GLEICHFARBEN_GRENZE_BREITE = 0.72;
export const GLEICHFARBEN_GRENZE_Y = 0.058;
export const GLEICHFARBEN_STRICH_M = 2.4;
export const GLEICHFARBEN_LUECKE_M = 1.4;

/** Eckpunkt-Bereich eines Landes in einem verschmolzenen Netz (fuer Umfaerben). */
export interface BrettBereich {
  start: number;
  anzahl: number;
}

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
  /** Oberseiten (Y = 0) mit Vertexfarbe = Landesfarbe. */
  oben: THREE.BufferGeometry;
  /** Seitenwände mit dunklem Fußstreifen, Vertexfarbe = Landesfarbe mal Bandton (28 % dunkler). */
  seiten: THREE.BufferGeometry;
  /** Dünne helle Kante am Rand (6 cm, leichte Aufhellung der Landesfarbe). */
  kante: THREE.BufferGeometry;
  /** Dunkle Grenz- und Küstenlinien für den Laufmodus (Band 0,9 m, flach knapp über dem Boden). */
  grenzen: THREE.BufferGeometry;
  /** v7.2: Dicke schwarze Grenzlinien für die Kartenansicht (Band 2,4 m). */
  grenzenDick: THREE.BufferGeometry;
  /** v5.7: helleres Flachwasser-Band an der Küste (unter der Landesfläche, über dem Meer). */
  kueste: THREE.BufferGeometry;
  /** v5.16: Eckpunkt-Bereiche je Land-ID in oben/seiten/kante (fuer Umfaerben bei Eroberung). */
  bereiche: {
    oben: Record<string, BrettBereich>;
    seiten: Record<string, BrettBereich>;
    kante: Record<string, BrettBereich>;
  };
  /** v5.16: Ursprungs-Ton (Helligkeitsfaktor) je Eckpunkt der Seitenwaende. */
  seitenTon: Float32Array;
  anzahlKloetze: number;
  dreiecke: number;
}

interface TeilMitFarbe {
  geo: THREE.BufferGeometry;
  farbe: THREE.Color;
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

/** Verschmilzt Bänder (Grenzlinien) zu einem Netz aus Positionen und Indizes. */
function verschmelzeBaender(baender: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const g of baender) {
    const p = g.getAttribute('position');
    const i = g.getIndex();
    const basis = pos.length / 3;
    for (let k = 0; k < p.count; k++) pos.push(p.getX(k), p.getY(k), p.getZ(k));
    if (i) for (let k = 0; k < i.count; k++) idx.push(basis + i.getX(k));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/** v8.0: Punkt-in-Ring-Test (gerade/ungerade Regel, reine Rechnung ohne DOM). */
function punktInRing(x: number, z: number, ring: readonly Punkt2[]): boolean {
  let drin = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) drin = !drin;
  }
  return drin;
}

/**
 * v8.0: Markiert je Ring, welche Kanten eine Grenze zwischen zwei Ländern sind (dort liegt
 * außen sofort anderes Land) und welche Küste sind (außen Wasser). Nur Grenzkanten bekommen
 * die schwarze Linie; so gibt es am Küstenrand keine schwarzen Zacken mehr.
 */
function grenzKantenFilter(ringe: readonly (readonly Punkt2[])[]): Map<readonly Punkt2[], boolean[]> {
  const boxes = ringe.map((ring) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of ring) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    return {minX, maxX, minZ, maxZ};
  });
  const filter = new Map<readonly Punkt2[], boolean[]>();
  for (let r = 0; r < ringe.length; r++) {
    const ring = ringe[r];
    if (ring.length < 3) {
      filter.set(ring, []);
      continue;
    }
    // Gleiche Orientierung wie baueBand, damit die Normale nach außen zeigt.
    let flaeche = 0;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % ring.length];
      flaeche += p.x * q.z - q.x * p.z;
    }
    const orientiert = flaeche >= 0 ? ring : ring.slice().reverse();
    const maske: boolean[] = new Array(ring.length).fill(false);
    for (let i = 0; i < ring.length; i++) {
      const p = orientiert[i];
      const q = orientiert[(i + 1) % orientiert.length];
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-5) continue;
      const nx = dz / len;
      const nz = -dx / len;
      const px = (p.x + q.x) / 2 + nx * GRENZ_PROBE_M;
      const pz = (p.z + q.z) / 2 + nz * GRENZ_PROBE_M;
      let grenze = false;
      for (let k = 0; k < ringe.length && !grenze; k++) {
        if (k === r) continue;
        const box = boxes[k];
        if (px < box.minX || px > box.maxX || pz < box.minZ || pz > box.maxZ) continue;
        if (punktInRing(px, pz, ringe[k])) grenze = true;
      }
      // Index im unorientierten Ring (baueBand orientiert selbst um).
      const original = orientiert === ring ? i : (ring.length - 2 - i + ring.length) % ring.length;
      maske[original] = grenze;
    }
    filter.set(ring, maske);
  }
  return filter;
}

/** Farbe der Oberseite: die klare Landesfarbe selbst (flach, ohne Tönung). */
export function brettObenFarbe(landfarbe: THREE.Color): THREE.Color {
  return landfarbe.clone();
}

/** Baut die vier Netze (Oberseiten, Seitenwände, Kanten, Grenzen) für alle Länder. */
export function baueBrett(flaechen: readonly BrettLand[]): BrettNetze {
  const obenTeile: TeilMitFarbe[] = [];
  const seitenTeile: TeilMitFarbe[] = [];
  const kantenTeile: TeilMitFarbe[] = [];
  const grenzBaender: THREE.BufferGeometry[] = [];
  const grenzBreitBaender: THREE.BufferGeometry[] = [];
  const kuestenBaender: THREE.BufferGeometry[] = [];
  const bereiche = {
    oben: {} as Record<string, BrettBereich>,
    seiten: {} as Record<string, BrettBereich>,
    kante: {} as Record<string, BrettBereich>,
  };
  const seitenTonListe: number[] = [];
  let obenVerts = 0;
  let seitenVerts = 0;
  let kanteVerts = 0;
  let anzahlKloetze = 0;
  let dreiecke = 0;
  const alleRinge: readonly (readonly Punkt2[])[] = flaechen.flatMap((land) => land.ringe);
  const grenzFilter = grenzKantenFilter(alleRinge);
  for (const land of flaechen) {
    const landfarbe = new THREE.Color(land.farbe);
    const startO = obenVerts;
    const startS = seitenVerts;
    const startK = kanteVerts;
    for (const ring of land.ringe) {
      if (ring.length < 3) continue;
      const teile = bauePlattform(ring);
      if (!teile) continue;
      anzahlKloetze += 1;
      const obenAnzahl = teile.oben.getAttribute('position').count;
      const seitenAnzahl = teile.seiten.getAttribute('position').count;
      const kanteAnzahl = teile.kante.getAttribute('position').count;
      obenTeile.push({geo: teile.oben, farbe: brettObenFarbe(landfarbe)});
      // v5.6: Kante in Landesfarbe – die Landesfläche geht direkt bis ans Wasser, kein Sandrand.
      seitenTeile.push({geo: teile.seiten, farbe: landfarbe});
      kantenTeile.push({geo: teile.kante, farbe: kantenFarbe(landfarbe)});
      // Ursprungs-Toene der Seitenwand merken (fuer spaeteres Umfaerben bei Eroberung).
      const seitenFarben = teile.seiten.getAttribute('color');
      for (let i = 0; i < seitenAnzahl; i++) seitenTonListe.push(seitenFarben ? seitenFarben.getX(i) : 1);
      obenVerts += obenAnzahl;
      seitenVerts += seitenAnzahl;
      kanteVerts += kanteAnzahl;
      const maske = grenzFilter.get(ring);
      const nurGrenze = maske ? (i: number) => Boolean(maske[i]) : undefined;
      grenzBaender.push(baueBand(ring, BRETT_GRENZE_M, BRETT_GRENZE_Y, nurGrenze));
      grenzBreitBaender.push(baueBand(ring, BRETT_GRENZE_KARTE_M, BRETT_GRENZE_Y, nurGrenze));
      if (KUESTE_BREITE_M > 0) kuestenBaender.push(baueBand(ring, KUESTE_BREITE_M, KUESTE_Y));
      dreiecke += (teile.oben.index?.count ?? 0) / 3 + seitenAnzahl / 3 + (teile.kante.index?.count ?? 0) / 3;
    }
    if (obenVerts > startO) bereiche.oben[land.id] = {start: startO, anzahl: obenVerts - startO};
    if (seitenVerts > startS) bereiche.seiten[land.id] = {start: startS, anzahl: seitenVerts - startS};
    if (kanteVerts > startK) bereiche.kante[land.id] = {start: startK, anzahl: kanteVerts - startK};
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
  const grenzen = verschmelzeBaender(grenzBaender);
  for (const g of grenzBaender) g.dispose();
  const grenzenDick = verschmelzeBaender(grenzBreitBaender);
  for (const g of grenzBreitBaender) g.dispose();
  const kueste = verschmelzeBaender(kuestenBaender);
  for (const g of kuestenBaender) g.dispose();
  dreiecke += (grenzen.getIndex()?.count ?? 0) / 3 + (kueste.getIndex()?.count ?? 0) / 3;
  const oben = obenTeile.length > 0 ? verschmelze(obenTeile) : leer();
  // v5.16: Kennzeichen "erobert" je Eckpunkt der Oberseite (0 = eigen, 1 = erobert -> Muster).
  const aErobert = new Float32Array(oben.getAttribute('position').count);
  oben.setAttribute('aErobert', new THREE.BufferAttribute(aErobert, 1));
  return {
    oben,
    seiten: seitenTeile.length > 0 ? verschmelze(seitenTeile) : leer(),
    kante: kantenTeile.length > 0 ? verschmelze(kantenTeile) : leer(),
    grenzen,
    grenzenDick,
    kueste,
    bereiche,
    seitenTon: new Float32Array(seitenTonListe),
    anzahlKloetze,
    dreiecke: Math.round(dreiecke),
  };
}

/** Gueltige Hex-Farbe (#rrggbb)? */
function istHexFarbe(farbe: unknown): farbe is string {
  return typeof farbe === 'string' && /^#[0-9a-f]{6}$/i.test(farbe);
}

/**
 * v5.16: Faerbt Laender auf dem fertigen Brett neu (Erobererfarbe) und setzt das Merkmal "erobert"
 * fuer das Streifen-Muster. Laender ohne Eintrag behalten ihre Farbe. Gibt true zurueck, wenn
 * mindestens ein Land neu gefaerbt wurde.
 */
export function setzeLandFarben(
  brett: BrettNetze,
  farben: Readonly<Record<string, {farbe: string; erobert?: boolean}>>,
): boolean {
  const obenAttr = brett.oben.getAttribute('color') as THREE.BufferAttribute;
  const seitenAttr = brett.seiten.getAttribute('color') as THREE.BufferAttribute;
  const kanteAttr = brett.kante.getAttribute('color') as THREE.BufferAttribute;
  const erobertAttr = brett.oben.getAttribute('aErobert') as THREE.BufferAttribute;
  let geaendert = false;
  for (const [landId, eintrag] of Object.entries(farben)) {
    if (!eintrag || !istHexFarbe(eintrag.farbe)) continue;
    const col = new THREE.Color(eintrag.farbe);
    const oben = brett.bereiche.oben[landId];
    if (oben && obenAttr) {
      for (let i = oben.start; i < oben.start + oben.anzahl; i++) {
        obenAttr.setXYZ(i, col.r, col.g, col.b);
        erobertAttr?.setX(i, eintrag.erobert ? 1 : 0);
      }
      geaendert = true;
    }
    const seiten = brett.bereiche.seiten[landId];
    if (seiten && seitenAttr) {
      for (let i = seiten.start; i < seiten.start + seiten.anzahl; i++) {
        const ton = brett.seitenTon[i] ?? 1;
        seitenAttr.setXYZ(i, ton * col.r, ton * col.g, ton * col.b);
      }
      geaendert = true;
    }
    const kante = brett.bereiche.kante[landId];
    if (kante && kanteAttr) {
      const kc = kantenFarbe(col);
      for (let i = kante.start; i < kante.start + kante.anzahl; i++) kanteAttr.setXYZ(i, kc.r, kc.g, kc.b);
      geaendert = true;
    }
  }
  if (geaendert) {
    obenAttr.needsUpdate = true;
    if (seitenAttr) seitenAttr.needsUpdate = true;
    if (kanteAttr) kanteAttr.needsUpdate = true;
    if (erobertAttr) erobertAttr.needsUpdate = true;
  }
  return geaendert;
}

/** v5.16: Heller Rand um eroberte Gebiete (breites Band entlang der Umrisse der uebergebenen Laender). */
export function baueErobertRaender(
  flaechen: readonly BrettLand[],
  erobertIds: ReadonlySet<string>,
  breiteM: number = EROBERT_RAND_M,
  y: number = EROBERT_RAND_Y,
): THREE.BufferGeometry {
  const baender: THREE.BufferGeometry[] = [];
  for (const land of flaechen) {
    if (!erobertIds.has(land.id)) continue;
    for (const ring of land.ringe) {
      if (ring.length >= 3) baender.push(baueBand(ring, breiteM, y));
    }
  }
  const geo = verschmelzeBaender(baender);
  for (const g of baender) g.dispose();
  return geo;
}

/**
 * v7.5: Gestrichelte helle Trennlinie entlang der Umrisse der uebergebenen Laender
 * (fuer gleichfarbige Nachbarn, damit die Grenze klar sichtbar ist, auch in der Karte).
 */
export function baueGleichfarbenGrenzen(
  flaechen: readonly BrettLand[],
  markierteIds: ReadonlySet<string>,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const halb = GLEICHFARBEN_GRENZE_BREITE / 2;
  const schritt = GLEICHFARBEN_STRICH_M + GLEICHFARBEN_LUECKE_M;
  const dash = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number): void => {
    const basis = pos.length / 3;
    const y = GLEICHFARBEN_GRENZE_Y;
    pos.push(ax + nx * halb, y, az + nz * halb, ax - nx * halb, y, az - nz * halb);
    pos.push(bx - nx * halb, y, bz - nz * halb, bx + nx * halb, y, bz + nz * halb);
    idx.push(basis, basis + 1, basis + 2, basis, basis + 2, basis + 3);
  };
  for (const land of flaechen) {
    if (!markierteIds.has(land.id)) continue;
    for (const ring of land.ringe) {
      if (ring.length < 3) continue;
      for (let i = 0; i < ring.length; i++) {
        const p1 = ring[i];
        const p2 = ring[(i + 1) % ring.length];
        const dx = p2.x - p1.x;
        const dz = p2.z - p1.z;
        const len = Math.hypot(dx, dz);
        if (len < 1e-4) continue;
        const ux = dx / len;
        const uz = dz / len;
        const nx = -uz;
        const nz = ux;
        for (let start = 0; start < len; start += schritt) {
          const ende = Math.min(len, start + GLEICHFARBEN_STRICH_M);
          dash(p1.x + ux * start, p1.z + uz * start, p1.x + ux * ende, p1.z + uz * ende, nx, nz);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}
