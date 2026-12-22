// Kleine Figuren fuer Armeen und Truppenbewegungen auf dem Brett (v4.1).
// Eine Figur ist ein billiger Kegelstumpf-Koerper mit Kopfspitze (12 Dreiecke, Hoehe 1),
// wird per InstancedMesh mit der Hoehe FIGUR_HOEHE_M skaliert (8 bis 12 px aus der Naehe).
import * as THREE from 'three';
import {FIGUR_HOEHE_M} from './staedteTruppen';

export {FIGUR_HOEHE_M};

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

/** Krone fuer Hauptstaedte (v4.1): Ring mit 5 Zacken, Hoehe 1, Radius 0,5 bis 0,62. */
export function erstelleKronenGeometrie(): THREE.BufferGeometry {
  const p: number[] = [];
  const viereck = (a: number[], b: number[], c: number[], d: number[]): void => {
    p.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const dreieck = (a: number[], b: number[], c: number[]): void => {
    p.push(...a, ...b, ...c);
  };
  const seiten = 8;
  const r0 = 0.5;
  const r1 = 0.58;
  const hBand = 0.34;
  for (let i = 0; i < seiten; i++) {
    const a0 = (i / seiten) * Math.PI * 2;
    const a1 = ((i + 1) / seiten) * Math.PI * 2;
    const u0 = [Math.cos(a0) * r0, 0, Math.sin(a0) * r0];
    const u1 = [Math.cos(a1) * r0, 0, Math.sin(a1) * r0];
    const o0 = [Math.cos(a0) * r1, hBand, Math.sin(a0) * r1];
    const o1 = [Math.cos(a1) * r1, hBand, Math.sin(a1) * r1];
    // Aussenwand: von aussen gesehen gegen den Uhrzeigersinn (a0 nach a1 laeuft rueckwaerts).
    viereck(u1, u0, o0, o1);
  }
  const zacken = 5;
  for (let i = 0; i < zacken; i++) {
    const a = (i / zacken) * Math.PI * 2;
    const cx = Math.cos(a) * r1 * 0.82;
    const cz = Math.sin(a) * r1 * 0.82;
    const q = 0.11;
    const e0 = [cx - q, hBand, cz - q];
    const e1 = [cx + q, hBand, cz - q];
    const e2 = [cx + q, hBand, cz + q];
    const e3 = [cx - q, hBand, cz + q];
    const oben = [cx, 1, cz];
    dreieck(e0, e1, oben);
    dreieck(e1, e2, oben);
    dreieck(e2, e3, oben);
    dreieck(e3, e0, oben);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.computeVertexNormals();
  return geo;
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
