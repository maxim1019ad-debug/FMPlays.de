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

/** v5.8: Dicke schwarze Linie (Filzstift) flach auf dem Boden. Im Maßstab 6 m je Karteneinheit sind 0,7 m etwa eine Stadtplattenbreite (das Vorbild nutzt 5 bis 9 m bei viel größerem Maßstab). */
export const BRETT_GRENZE_M = 0.7;
/** Höhe der Grenzlinie über dem Boden (Meter): 6 cm über dem Gelände, dazu polygonOffset und depthWrite: false. */
export const BRETT_GRENZE_Y = 0.06;
/** v5.7: Helleres Flachwasser direkt an der Küste (Bandbreite und Tiefe in Metern). */
export const KUESTE_BREITE_M = 1.3;
export const KUESTE_Y = 0.025;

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
  /** Dunkle Grenz- und Küstenlinien (Band, 60 cm breit, flach knapp über dem Boden). */
  grenzen: THREE.BufferGeometry;
  /** v5.7: helleres Flachwasser-Band an der Küste (unter der Landesfläche, über dem Meer). */
  kueste: THREE.BufferGeometry;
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
  const kuestenBaender: THREE.BufferGeometry[] = [];
  let anzahlKloetze = 0;
  let dreiecke = 0;
  for (const land of flaechen) {
    const landfarbe = new THREE.Color(land.farbe);
    for (const ring of land.ringe) {
      if (ring.length < 3) continue;
      const teile = bauePlattform(ring);
      if (!teile) continue;
      anzahlKloetze += 1;
      obenTeile.push({geo: teile.oben, farbe: brettObenFarbe(landfarbe)});
      // v5.6: Kante in Landesfarbe – die Landesfläche geht direkt bis ans Wasser, kein Sandrand.
      seitenTeile.push({geo: teile.seiten, farbe: landfarbe});
      kantenTeile.push({geo: teile.kante, farbe: kantenFarbe(landfarbe)});
      grenzBaender.push(baueBand(ring, BRETT_GRENZE_M, BRETT_GRENZE_Y));
      kuestenBaender.push(baueBand(ring, KUESTE_BREITE_M, KUESTE_Y));
      dreiecke +=
        (teile.oben.index?.count ?? 0) / 3 +
        (teile.seiten.getAttribute('position').count ?? 0) / 3 +
        (teile.kante.index?.count ?? 0) / 3;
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
  const grenzen = verschmelzeBaender(grenzBaender);
  for (const g of grenzBaender) g.dispose();
  const kueste = verschmelzeBaender(kuestenBaender);
  for (const g of kuestenBaender) g.dispose();
  dreiecke += (grenzen.getIndex()?.count ?? 0) / 3 + (kueste.getIndex()?.count ?? 0) / 3;
  return {
    oben: obenTeile.length > 0 ? verschmelze(obenTeile) : leer(),
    seiten: seitenTeile.length > 0 ? verschmelze(seitenTeile) : leer(),
    kante: kantenTeile.length > 0 ? verschmelze(kantenTeile) : leer(),
    grenzen,
    kueste,
    anzahlKloetze,
    dreiecke: Math.round(dreiecke),
  };
}
