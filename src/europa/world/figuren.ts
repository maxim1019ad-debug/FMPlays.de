// Kleine Figuren fuer Armeen und Truppenbewegungen auf dem Brett (v4.1).
// Eine Figur ist ein billiger Kegelstumpf-Koerper mit Kopfspitze (12 Dreiecke, Hoehe 1),
// wird per InstancedMesh mit der Hoehe FIGUR_HOEHE_M skaliert (8 bis 12 px aus der Naehe).
// v5.16: Je Truppenart eine eigene Klotz-Geometrie (Infanterie, Panzer, Artillerie, Flugzeug,
// Schlachtschiff). Alle stehen mit dem Fuss auf y = 0 und passen in 1 x 1 x 1.
import * as THREE from 'three';
import type {UnitType} from '../core/types';
import {FIGUR_HOEHE_M} from './staedteTruppen';

export {FIGUR_HOEHE_M};

/** Baut ein Teil (Quader) fuer eine Einheit: Groesse, Mittelpunkt, Drehung in Bogenmass. */
function quaderTeil(
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rotX, rotY, rotZ));
  m.setPosition(cx, cy, cz);
  geo.applyMatrix4(m);
  return geo;
}

/** Verschmilzt mehrere Geometrien mit Position, Normale und Index zu einer Geometrie. */
function verschmelzeGeos(teile: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const g of teile) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const basis = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) nor.push(n.getX(i), n.getY(i), n.getZ(i));
      else nor.push(0, 1, 0);
    }
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(basis + ix.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(basis + i);
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

const KORPER_BREIT = 0.36;
const KORPER_SCHMAL = 0.2;
const KORPER_HOEHE = 0.6;
const KOPF_BREIT = 0.27;

/**
 * Figur mit Fuss auf y = 0 und Spitze bei y = 1 (Grundflaeche 0,72 x 0,72).
 * 8 Dreiecke fuer den Koerper (4 Waende) und 4 fuer den Kopf (4 Seiten zur Spitze).
 */
export function erstelleFigurGeometrie(): THREE.BufferGeometry {
  const p: number[] = [];
  const viereck = (a: number[], b: number[], c: number[], d: number[]): void => {
    p.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const dreieck = (a: number[], b: number[], c: number[]): void => {
    p.push(...a, ...b, ...c);
  };
  const b = KORPER_BREIT;
  const s = KORPER_SCHMAL;
  const h = KORPER_HOEHE;
  // Untere Ecken (im Kreis, von oben gesehen): A hinten rechts, B vorn rechts, C vorn links, D hinten links.
  const A = [b, 0, b];
  const B = [b, 0, -b];
  const C = [-b, 0, -b];
  const D = [-b, 0, b];
  const A2 = [s, h, s];
  const B2 = [s, h, -s];
  const C2 = [-s, h, -s];
  const D2 = [-s, h, s];
  viereck(A, B, B2, A2);
  viereck(B, C, C2, B2);
  viereck(C, D, D2, C2);
  viereck(D, A, A2, D2);
  const k = KOPF_BREIT;
  const KA = [k, h, k];
  const KB = [k, h, -k];
  const KC = [-k, h, -k];
  const KD = [-k, h, k];
  const spitze = [0, 1, 0];
  dreieck(KA, KB, spitze);
  dreieck(KB, KC, spitze);
  dreieck(KC, KD, spitze);
  dreieck(KD, KA, spitze);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * v5.16: Klotz-Geometrie je Truppenart. Alle stehen mit dem Fuss auf y = 0, passen in 1 x 1 x 1
 * und haben eine klar verschiedene Silhouette: Kegel (Infanterie), Panzer mit Turm und Rohr,
 * Artillerie mit Raedern und steilem Rohr, Flugzeug mit Fluegeln, Schiff mit Aufbauten.
 */
export function erstelleEinheitGeometrie(art: UnitType): THREE.BufferGeometry {
  switch (art) {
    case 'tank':
      return verschmelzeGeos([
        quaderTeil(0, 0.2, 0, 0.82, 0.28, 0.95), // Wanne
        quaderTeil(0, 0.43, 0.06, 0.44, 0.18, 0.46), // Turm
        quaderTeil(0, 0.44, -0.48, 0.1, 0.1, 0.52), // Rohr nach vorne
      ]);
    case 'artillery':
      return verschmelzeGeos([
        quaderTeil(0, 0.18, 0.08, 0.5, 0.2, 0.78), // Lafette
        quaderTeil(-0.3, 0.2, 0.14, 0.14, 0.4, 0.4), // Rad links
        quaderTeil(0.3, 0.2, 0.14, 0.14, 0.4, 0.4), // Rad rechts
        quaderTeil(0, 0.5, -0.26, 0.12, 0.12, 0.86, -0.5), // steiles Rohr
      ]);
    case 'aircraft':
      return verschmelzeGeos([
        quaderTeil(0, 0.42, 0, 0.2, 0.2, 1.0), // Rumpf
        quaderTeil(0, 0.44, 0.05, 1.12, 0.07, 0.32), // Fluegel
        quaderTeil(0, 0.62, 0.42, 0.07, 0.28, 0.22), // Seitenleitwerk
        quaderTeil(0, 0.5, 0.44, 0.5, 0.06, 0.18), // Hoehenleitwerk
      ]);
    case 'battleship':
      return verschmelzeGeos([
        quaderTeil(0, 0.14, 0, 0.46, 0.28, 1.08), // Rumpf
        quaderTeil(0, 0.14, -0.63, 0.24, 0.28, 0.24, 0, Math.PI / 4), // Bug
        quaderTeil(0, 0.4, 0.06, 0.28, 0.26, 0.42), // Aufbauten
        quaderTeil(0, 0.42, -0.32, 0.2, 0.14, 0.24), // Turm vorne
      ]);
    case 'infantry':
    default:
      return erstelleFigurGeometrie();
  }
}

/** Geruest einer Baustelle (v4.1): 4 Pfosten, 2 Querbalken, 1 Plattform; Grundflaeche 1 x 1, Hoehe 1. */
export function erstelleGeruestGeometrie(): THREE.BufferGeometry {
  const p: number[] = [];
  const n: number[] = [];
  const quader = (cx: number, cy: number, cz: number, w: number, h: number, d: number): void => {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const y0 = cy - h / 2;
    const y1 = cy + h / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    const flaeche = (a: number[], b: number[], c: number[], e: number[], nx: number, ny: number, nz: number): void => {
      p.push(...a, ...b, ...c, ...a, ...c, ...e);
      for (let i = 0; i < 6; i++) n.push(nx, ny, nz);
    };
    flaeche([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0);
    flaeche([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0);
    flaeche([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1);
    flaeche([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1);
    flaeche([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0);
    flaeche([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0);
  };
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) quader(sx * 0.42, 0.5, sz * 0.42, 0.1, 1, 0.1);
  }
  quader(0, 0.45, 0.42, 0.9, 0.08, 0.08);
  quader(0, 0.45, -0.42, 0.9, 0.08, 0.08);
  quader(0, 0.45, 0, 0.08, 0.08, 0.9);
  quader(0, 0.97, 0, 0.96, 0.08, 0.96);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  return geo;
}
