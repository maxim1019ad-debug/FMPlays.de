// Begehbare Flächen der 3D-Welt von "Europa-Krone": jeder Klotz (jede Länder-Platform) ist
// mindestens 1 m hoch, oben flach in Landesfarbe, Seitenwände 20 bis 35 % dunkler,
// helle Kante (4 bis 8 cm) am Rand, dunkler Streifen am Wandfuß.
// Die reinen Bausteine (Geometrie, Farben, Maße) sind ohne Browser testbar.
import * as THREE from 'three';

/** Höhe jedes Plattform-Klotzes in Metern (mindestens 1 m). */
export const PLATTFORM_HOEHE = 1.4;
/** Kantenlänge einer Kachel in Metern (1 Kachel = 2 m). */
export const KACHEL_GROESSE = 2.0;
/** Breite der hellen Kante am Rand in Metern (4 bis 8 cm). */
export const KANTE_BREITE = 0.06;
/** Faktor der Seitenwand-Farbe: 0,72 = 28 % dunkler als die Oberseite. */
export const SEITEN_FAKTOR = 0.72;
/** Faktor des dunklen Streifens am Wandfuß. */
export const FUSS_FAKTOR = 0.42;
/** Höhe des dunklen Streifens am Wandfuß in Metern. */
export const FUSS_HOEHE = 0.22;
/** v5.8: Das Meer liegt bei y = 0; das Land steht als flaches Brett auf Höhe 0 (Wasser wird per polygonOffset dahinter gezeichnet). */
export const WASSER_HOEHE = 0;

/** Ein Punkt in der XZ-Ebene (Meter). */
export interface Punkt2 {
  x: number;
  z: number;
}

/** Dreiecksfläche für die Physik (Weltkoordinaten). */
export interface Flaeche {
  vertices: Float32Array;
  indices: Uint32Array;
}

/** Ein Plattform-Klotz: Netz für die Anzeige und Fläche für die Physik. */
export interface PlattformTeile {
  /** Oberseite (Y = 0), UV in Kacheln (1 = 2 m). */
  oben: THREE.BufferGeometry;
  /** Seitenwände mit Vertexfarben (oben Seitenfarbe, unten dunkler Fußstreifen). */
  seiten: THREE.BufferGeometry;
  /** Helle Kante am Rand (6 cm breit). */
  kante: THREE.BufferGeometry;
  /** Oberseite als Dreiecksfläche für Rapier. */
  flaeche: Flaeche;
}

function signedArea(ring: readonly Punkt2[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a / 2;
}

/** Bringt einen Ring in die Reihenfolge, bei der die Außennormale (dz, -dx) ist. */
function orientiere(ring: readonly Punkt2[]): Punkt2[] {
  return signedArea(ring) >= 0 ? ring.slice() : ring.slice().reverse();
}

/** Außennormale der Kante p -> q in der XZ-Ebene. */
function kantenNormale(p: Punkt2, q: Punkt2): Punkt2 {
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  const len = Math.hypot(dx, dz) || 1;
  return {x: dz / len, z: -dx / len};
}

/** Farbe der Oberseite: Länderfarbe, leicht aufgehellt. */
export function obenFarbe(landFarbe: THREE.Color): THREE.Color {
  return landFarbe.clone().lerp(new THREE.Color('#ffffff'), 0.08);
}

/** Farbe der Seitenwand: 28 % dunkler als die Oberseite. */
export function seitenFarbe(landFarbe: THREE.Color): THREE.Color {
  return obenFarbe(landFarbe).multiplyScalar(SEITEN_FAKTOR);
}

/** Farbe des dunklen Streifens am Wandfuß. */
export function fussFarbe(landFarbe: THREE.Color): THREE.Color {
  return obenFarbe(landFarbe).multiplyScalar(FUSS_FAKTOR);
}

/** Farbe der hellen Kante am Rand (v5.6: nur leicht aufgehellt, dünner sauberer Rand). */
export function kantenFarbe(landFarbe: THREE.Color): THREE.Color {
  return obenFarbe(landFarbe).lerp(new THREE.Color('#ffffff'), 0.35);
}

/**
 * Baut einen Plattform-Klotz aus einem Umriss (Ring in Weltkoordinaten, Meter):
 * Oberseite bei Y = 0, Unterkante bei Y = -PLATTFORM_HOEHE, Seitenwände mit Fußstreifen,
 * helle Kante am Rand.
 */
export function bauePlattform(ringEingabe: readonly Punkt2[]): PlattformTeile | null {
  if (ringEingabe.length < 3) return null;
  const ring = orientiere(ringEingabe);

  // --- Oberseite + Physik-Fläche ------------------------------------------
  const kontur = ring.map((p) => new THREE.Vector2(p.x, p.z));
  const dreiecke = THREE.ShapeUtils.triangulateShape(kontur, []);
  const obenPos = new Float32Array(ring.length * 3);
  const obenUv = new Float32Array(ring.length * 2);
  for (let i = 0; i < ring.length; i++) {
    obenPos[i * 3] = ring[i].x;
    obenPos[i * 3 + 1] = 0;
    obenPos[i * 3 + 2] = ring[i].z;
    // 1 Kachel = 2 m.
    obenUv[i * 2] = ring[i].x / KACHEL_GROESSE;
    obenUv[i * 2 + 1] = ring[i].z / KACHEL_GROESSE;
  }
  const obenIdx: number[] = [];
  for (const [a, b, c] of dreiecke) {
    // Normale nach oben (+Y) sicherstellen.
    const pa = ring[a];
    const pb = ring[b];
    const pc = ring[c];
    const ny = (pb.z - pa.z) * (pc.x - pa.x) - (pb.x - pa.x) * (pc.z - pa.z);
    if (ny >= 0) obenIdx.push(a, b, c);
    else obenIdx.push(a, c, b);
  }
  const oben = new THREE.BufferGeometry();
  oben.setAttribute('position', new THREE.BufferAttribute(obenPos, 3));
  oben.setAttribute('uv', new THREE.BufferAttribute(obenUv, 2));
  oben.setIndex(obenIdx);
  oben.computeVertexNormals();
  if (!oben.getAttribute('normal')) {
    // computeVertexNormals setzt bei Flächen normalerweise Normalen; Fallback auf +Y.
    oben.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(obenPos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  }
  const flaeche: Flaeche = {vertices: obenPos, indices: new Uint32Array(obenIdx)};

  // --- Seitenwände mit dunklem Fußstreifen ---------------------------------
  const pos: number[] = [];
  const nor: number[] = [];
  const farb: number[] = [];
  const seitenFarbeWert = seitenFarbe(new THREE.Color('#ffffff')).r;
  const fussFarbeWert = fussFarbe(new THREE.Color('#ffffff')).r;
  const oberKante = 0;
  // v5.7: flache Küste – die Wand reicht nur bis knapp unter die Wasserlinie;
  // der dunkle Fußstreifen liegt am unteren Rand unter Wasser (kein Rand über dem Land).
  const unterKante = WASSER_HOEHE - 0.02;
  const fussOberkante = WASSER_HOEHE - 0.01;
  const wand = (p: Punkt2, q: Punkt2, y0: number, y1: number, ton: number, n: Punkt2): void => {
    const p0 = [p.x, y0, p.z];
    const p1 = [p.x, y1, p.z];
    const q0 = [q.x, y0, q.z];
    const q1 = [q.x, y1, q.z];
    // Dreiecke so drehen, dass die Normale nach außen zeigt.
    const kandidaten = [
      [...p0, ...q0, ...q1],
      [...p0, ...q1, ...p1],
    ];
    for (const d of kandidaten) {
      const ux = d[3] - d[0];
      const uy = d[4] - d[1];
      const uz = d[5] - d[2];
      const vx = d[6] - d[0];
      const vy = d[7] - d[1];
      const vz = d[8] - d[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const zeigtRaus = nx * n.x + nz * n.z >= 0;
      if (zeigtRaus) {
        pos.push(...d);
        nor.push(n.x, 0, n.z, n.x, 0, n.z, n.x, 0, n.z);
        farb.push(ton, ton, ton, ton, ton, ton, ton, ton, ton);
      } else {
        pos.push(d[0], d[1], d[2], d[6], d[7], d[8], d[3], d[4], d[5]);
        nor.push(n.x, 0, n.z, n.x, 0, n.z, n.x, 0, n.z);
        farb.push(ton, ton, ton, ton, ton, ton, ton, ton, ton);
      }
    }
  };
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    if (Math.hypot(q.x - p.x, q.z - p.z) < 1e-5) continue;
    const n = kantenNormale(p, q);
    // Oberer Teil der Wand: Seitenfarbe (28 % dunkler).
    wand(p, q, fussOberkante, oberKante, seitenFarbeWert, n);
    // Dunkler Streifen am Wandfuß.
    wand(p, q, unterKante, fussOberkante, fussFarbeWert, n);
  }
  const seiten = new THREE.BufferGeometry();
  seiten.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  seiten.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  seiten.setAttribute('color', new THREE.Float32BufferAttribute(farb, 3));

  // --- Helle Kante am Rand (Band um den Umriss, 6 cm breit) ----------------
  const kante = baueBand(ring, KANTE_BREITE, 0.012);

  return {oben, seiten, kante, flaeche};
}

/**
 * Flaches Band entlang eines Umrisses (Ring in Weltkoordinaten): nach außen und innen um
 * breite/2 versetzt, auf Höhe y. Wird für die helle Kante und die Grenzlinien genutzt.
 */
export function baueBand(ringEingabe: readonly Punkt2[], breite: number, y = 0.012, kanteBehalten?: (kantenIndex: number) => boolean): THREE.BufferGeometry {
  const ring = orientiere(ringEingabe);
  const kPos: number[] = [];
  const kNor: number[] = [];
  const kUv: number[] = [];
  const kIdx: number[] = [];
  const halb = breite / 2;
  const aussen: Punkt2[] = [];
  const innen: Punkt2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const prev = ring[(i - 1 + ring.length) % ring.length];
    const cur = ring[i];
    const next = ring[(i + 1) % ring.length];
    const n1 = kantenNormale(prev, cur);
    const n2 = kantenNormale(cur, next);
    let mx = n1.x + n2.x;
    let mz = n1.z + n2.z;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-4) {
      mx = n2.x;
      mz = n2.z;
    } else {
      mx /= ml;
      mz /= ml;
    }
    const cosHalb = Math.max(0.5, mx * n2.x + mz * n2.z);
    const versatz = halb / cosHalb;
    aussen.push({x: cur.x + mx * versatz, z: cur.z + mz * versatz});
    innen.push({x: cur.x - mx * versatz, z: cur.z - mz * versatz});
  }
  for (let i = 0; i < ring.length; i++) {
    if (kanteBehalten && !kanteBehalten(i)) continue;
    const j = (i + 1) % ring.length;
    const a = aussen[i];
    const b = aussen[j];
    const c = innen[j];
    const d = innen[i];
    const basis = kPos.length / 3;
    for (const p of [a, b, c, d]) {
      kPos.push(p.x, y, p.z);
      kNor.push(0, 1, 0);
      kUv.push(p.x / KACHEL_GROESSE, p.z / KACHEL_GROESSE);
    }
    // Fläche: außen i -> außen j -> innen j -> innen i, Normale +Y.
    const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
    if (ny >= 0) kIdx.push(basis, basis + 1, basis + 2, basis, basis + 2, basis + 3);
    else kIdx.push(basis, basis + 2, basis + 1, basis, basis + 3, basis + 2);
  }
  const band = new THREE.BufferGeometry();
  band.setAttribute('position', new THREE.Float32BufferAttribute(kPos, 3));
  band.setAttribute('normal', new THREE.Float32BufferAttribute(kNor, 3));
  band.setAttribute('uv', new THREE.Float32BufferAttribute(kUv, 2));
  band.setIndex(kIdx);
  return band;
}
