// Flüsse, Seen und Fjorde der 3D-Karte von "Europa-Krone" (v5.0).
// Echte Wasserflächen als eigenes Netz (ein Zeichenaufruf): Flüsse und Fjorde als
// geschwungene Bänder mit UV-Laufrichtung, Seen als natürliche Ovale.
// Reine Rechenfunktionen ohne DOM, damit Anzahl und Netze testbar sind.
import * as THREE from 'three';
import {EUROPA_MAP} from '../lib/mapData';
import {WELT_SKALA, lonLatZuWelt} from './welt';

/** Kartenstauchung der Längengrade (Ost-West-Faktor). */
const EUROPA_K = EUROPA_MAP.view.k;

/** Höhe der Binnenwasserflächen über dem Boden (Meter). */
export const GEWAESSER_Y = 0.045;
/** Kantenlänge einer Wassertextur-Kachel in Metern. */
export const GEWAESSER_KACHEL_M = 14;
/** v5.10: Flüsse sind schmale, ruhige Wasserlinien (halbe Grundbreite 0,22 m je Breiteneinheit, münden etwas breiter). */
export const FLUSS_BAND_BREITE_M = 0.5;

export interface FlussDat {
  name: string;
  /** Grundbreite in Metern (an der Mündung bis zum 1,8-Fachen). */
  breite: number;
  /** Lauf von der Quelle zur Mündung (Längengrad, Breitengrad). */
  punkte: readonly [number, number][];
}

export interface SeeDat {
  name: string;
  lon: number;
  lat: number;
  /** Halbachsen in Längengrad- bzw. Breitengrad-Anteil. */
  rx: number;
  ry: number;
  /** Drehung in Grad (0 = Ost-West). */
  dreh: number;
}

export interface FjordDat {
  name: string;
  breite: number;
  punkte: readonly [number, number][];
}

/** Flüsse in Skandinavien, den Alpen und Osteuropa (Näherung). */
export const KARTEN_FLUESSE: readonly FlussDat[] = [
  // Skandinavien
  {name: 'Glomma', breite: 0.6, punkte: [[11.2, 62.5], [11.4, 61.6], [11.0, 60.6], [10.9, 59.8], [11.0, 59.25], [10.9, 59.15]]},
  {name: 'Göta älv', breite: 0.6, punkte: [[12.4, 61.3], [12.9, 60.6], [13.5, 59.8], [13.2, 59.2], [12.6, 58.6], [12.0, 58.35], [11.9, 57.7]]},
  {name: 'Dalälven', breite: 0.55, punkte: [[13.6, 62.0], [14.6, 61.4], [15.4, 60.7], [16.2, 60.2], [17.1, 60.4], [17.3, 60.65]]},
  {name: 'Torne älv', breite: 0.55, punkte: [[20.3, 68.6], [21.5, 67.6], [22.8, 66.6], [23.8, 66.0], [24.2, 65.8], [24.15, 65.75]]},
  {name: 'Ume älv', breite: 0.5, punkte: [[15.4, 65.9], [16.8, 65.4], [18.2, 64.8], [19.4, 64.2], [20.2, 63.85], [20.3, 63.8]]},
  {name: 'Lule älv', breite: 0.55, punkte: [[16.6, 67.2], [17.8, 66.6], [19.0, 66.1], [20.2, 65.6], [21.4, 65.4], [22.0, 65.55]]},
  {name: 'Ångermanälven', breite: 0.5, punkte: [[15.2, 64.9], [16.2, 64.4], [17.2, 63.8], [18.0, 63.3], [18.6, 62.95], [18.7, 62.9]]},
  {name: 'Indalsälven', breite: 0.5, punkte: [[13.6, 63.6], [14.6, 63.3], [15.6, 62.9], [16.4, 62.5], [17.0, 62.3]]},
  {name: 'Oulujoki', breite: 0.45, punkte: [[28.0, 64.6], [27.5, 64.9], [26.8, 65.0], [25.8, 65.05], [25.4, 65.0]]},
  {name: 'Kemijoki', breite: 0.5, punkte: [[28.6, 67.4], [27.6, 66.9], [26.4, 66.5], [25.4, 66.1], [24.6, 65.8], [24.2, 65.75]]},
  // Alpen und Mitteleuropa
  {name: 'Rhein', breite: 0.9, punkte: [[9.6, 46.6], [9.4, 47.1], [9.6, 47.55], [8.6, 47.7], [7.9, 47.55], [7.6, 48.4], [8.3, 49.0], [8.4, 49.5], [7.7, 50.3], [7.0, 50.7], [6.2, 51.4], [5.0, 51.8], [4.2, 51.95]]},
  {name: 'Rhone', breite: 0.8, punkte: [[8.4, 46.5], [7.4, 46.3], [6.4, 46.2], [5.6, 46.0], [4.9, 45.8], [4.75, 45.2], [4.8, 44.5], [4.65, 43.7], [4.6, 43.4]]},
  {name: 'Inn', breite: 0.6, punkte: [[9.85, 46.5], [10.5, 46.9], [11.4, 47.1], [12.2, 47.4], [13.0, 47.55], [13.45, 47.7], [13.5, 48.2], [13.45, 48.55]]},
  {name: 'Po', breite: 0.85, punkte: [[7.1, 44.7], [7.7, 44.95], [8.6, 45.1], [9.7, 45.1], [10.8, 45.05], [11.8, 44.95], [12.4, 44.95], [12.5, 44.95]]},
  {name: 'Etsch', breite: 0.5, punkte: [[10.7, 46.8], [11.1, 46.5], [11.3, 46.0], [11.5, 45.6], [12.2, 45.25], [12.35, 45.2]]},
  {name: 'Ticino', breite: 0.45, punkte: [[8.6, 46.5], [8.85, 46.05], [8.95, 45.7], [9.1, 45.45], [9.15, 45.15]]},
  {name: 'Donau', breite: 1.1, punkte: [[8.3, 48.05], [9.2, 48.1], [10.2, 48.35], [11.4, 48.75], [12.2, 48.9], [13.3, 48.6], [14.3, 48.3], [15.4, 48.35], [16.3, 48.25], [17.2, 48.1], [18.2, 47.8], [18.95, 47.4], [19.05, 46.6], [19.5, 45.9], [20.4, 45.1], [21.3, 44.8], [22.5, 44.55], [23.6, 43.75], [25.0, 43.7], [26.2, 44.1], [27.6, 44.15], [28.1, 44.9], [29.2, 45.2], [29.65, 45.2]]},
  {name: 'Save', breite: 0.6, punkte: [[14.6, 46.35], [15.2, 46.0], [15.9, 45.75], [16.6, 45.35], [17.8, 45.05], [18.6, 45.0], [19.6, 44.85], [20.4, 44.82]]},
  {name: 'Drau', breite: 0.55, punkte: [[11.9, 46.8], [12.8, 46.75], [13.8, 46.6], [14.8, 46.55], [15.6, 46.45], [16.4, 46.35], [17.5, 46.15], [18.6, 45.9], [19.4, 45.55]]},
  {name: 'Theiss', breite: 0.6, punkte: [[24.0, 48.2], [23.2, 47.9], [22.3, 47.6], [21.4, 47.2], [20.6, 46.9], [20.2, 46.25], [20.15, 45.5], [20.5, 45.1], [20.45, 44.9]]},
  {name: 'Elbe', breite: 0.7, punkte: [[15.4, 50.7], [14.4, 50.6], [13.8, 51.0], [12.6, 51.6], [11.7, 52.1], [10.6, 53.0], [10.0, 53.5], [9.2, 53.8], [8.7, 53.9]]},
  // Osteuropa
  {name: 'Wolga', breite: 1.2, punkte: [[33.5, 57.2], [35.9, 57.0], [37.5, 57.2], [39.2, 57.6], [41.0, 57.3], [43.0, 56.4], [45.0, 56.2], [47.5, 56.0], [48.6, 55.3], [48.9, 54.3], [48.4, 53.2], [46.5, 51.8], [45.2, 50.2], [44.6, 48.8], [46.0, 47.8], [47.6, 46.7], [48.1, 46.1], [47.9, 45.8]]},
  {name: 'Kama', breite: 0.8, punkte: [[53.5, 58.2], [54.6, 57.6], [53.8, 56.8], [52.2, 56.2], [51.2, 55.6], [50.2, 55.0], [49.1, 54.9], [49.0, 54.6], [48.9, 54.4]]},
  {name: 'Oka', breite: 0.75, punkte: [[36.0, 52.5], [36.2, 53.4], [37.5, 54.0], [38.8, 54.7], [39.9, 55.2], [40.9, 55.7], [42.0, 55.9], [43.2, 56.1], [44.0, 56.3]]},
  {name: 'Dnepr', breite: 1.05, punkte: [[33.5, 55.8], [32.6, 55.2], [31.0, 54.6], [30.4, 54.0], [30.3, 53.0], [30.5, 52.0], [30.5, 51.2], [30.6, 50.4], [32.0, 49.6], [34.0, 48.8], [35.1, 48.45], [35.0, 47.8], [34.2, 47.2], [33.4, 46.7], [32.6, 46.55]]},
  {name: 'Desna', breite: 0.6, punkte: [[33.4, 53.9], [32.5, 53.2], [32.0, 52.5], [31.4, 51.9], [30.9, 51.4], [30.6, 50.9], [30.55, 50.45]]},
  {name: 'Pripjat', breite: 0.55, punkte: [[27.5, 52.2], [28.6, 52.1], [29.6, 51.9], [30.2, 51.6], [30.45, 51.25], [30.55, 50.9]]},
  {name: 'Don', breite: 0.95, punkte: [[38.3, 53.8], [38.8, 53.0], [39.2, 52.2], [39.9, 51.4], [40.8, 50.8], [41.6, 50.0], [42.5, 49.4], [43.4, 48.9], [42.6, 48.2], [41.5, 47.8], [40.2, 47.3], [39.2, 47.1], [38.9, 47.2]]},
  {name: 'Dnjestr', breite: 0.6, punkte: [[23.5, 49.2], [24.4, 48.8], [25.6, 48.6], [26.6, 48.5], [27.4, 48.3], [28.4, 47.9], [29.2, 47.5], [29.9, 47.1], [30.2, 46.6], [30.4, 46.3]]},
  {name: 'Bug', breite: 0.6, punkte: [[24.6, 49.9], [24.2, 49.4], [24.3, 48.8], [24.8, 48.3], [25.6, 47.9], [26.4, 47.6], [27.4, 47.4], [28.4, 47.1], [29.2, 46.9], [30.1, 46.6], [30.5, 46.5]]},
  {name: 'Weichsel', breite: 0.9, punkte: [[19.0, 49.7], [19.6, 50.1], [20.6, 50.5], [21.4, 50.9], [21.9, 51.5], [21.2, 52.2], [20.4, 52.6], [19.6, 53.0], [18.9, 53.6], [18.8, 54.1], [18.9, 54.4]]},
  {name: 'Oder', breite: 0.7, punkte: [[17.6, 49.9], [18.1, 50.4], [17.9, 51.0], [17.2, 51.5], [16.4, 52.0], [15.5, 52.5], [14.7, 52.9], [14.3, 53.4], [14.25, 53.8]]},
  {name: 'Warthe', breite: 0.55, punkte: [[19.0, 51.6], [18.2, 51.9], [17.4, 52.2], [16.5, 52.4], [15.7, 52.6], [14.7, 52.85], [14.55, 52.95]]},
  {name: 'Memel', breite: 0.55, punkte: [[26.8, 53.6], [25.8, 53.6], [24.9, 53.7], [24.0, 53.9], [23.4, 54.3], [22.6, 54.6], [21.9, 54.9], [21.3, 55.2], [21.1, 55.7]]},
  {name: 'Düna', breite: 0.65, punkte: [[32.5, 56.2], [31.4, 56.1], [30.2, 55.9], [29.2, 55.8], [28.2, 55.85], [27.2, 55.85], [26.5, 55.9], [25.6, 56.1], [24.8, 56.4], [24.2, 56.6], [23.7, 57.05]]},
  {name: 'Pechora', breite: 0.75, punkte: [[58.2, 62.5], [57.2, 63.2], [56.0, 63.8], [55.4, 64.6], [54.4, 65.4], [53.6, 66.2], [53.2, 66.8], [53.0, 67.4], [53.4, 68.2]]},
  {name: 'Nördliche Dwina', breite: 0.7, punkte: [[46.5, 60.5], [45.0, 61.2], [43.6, 61.8], [42.4, 62.4], [41.6, 63.0], [40.9, 63.6], [40.5, 64.2], [40.2, 64.7]]},
  {name: 'Ural', breite: 0.75, punkte: [[59.2, 54.6], [58.6, 53.8], [58.5, 53.0], [58.2, 52.1], [57.4, 51.4], [56.6, 50.9], [55.8, 50.2], [55.1, 49.9], [54.6, 49.6], [53.8, 48.9], [52.8, 48.2], [51.9, 47.6], [51.5, 47.0]]},
  {name: 'Kuban', breite: 0.5, punkte: [[42.4, 43.6], [42.9, 44.3], [42.4, 44.8], [41.4, 45.2], [40.4, 45.4], [39.6, 45.3], [39.1, 45.35]]},
  // Westeuropa
  {name: 'Loire', breite: 0.7, punkte: [[4.2, 44.9], [3.6, 45.6], [3.1, 46.4], [2.4, 47.2], [1.5, 47.5], [0.2, 47.4], [-1.2, 47.3], [-2.1, 47.25]]},
  {name: 'Seine', breite: 0.65, punkte: [[4.7, 47.9], [4.0, 48.3], [3.0, 48.5], [2.3, 48.85], [1.5, 49.15], [0.4, 49.4], [-0.2, 49.45]]},
  {name: 'Garonne', breite: 0.55, punkte: [[0.7, 42.8], [1.2, 43.3], [1.4, 44.0], [0.6, 44.5], [0.0, 44.9], [-0.6, 45.1]]},
  {name: 'Ebro', breite: 0.5, punkte: [[-4.0, 43.0], [-3.0, 42.6], [-1.8, 42.2], [-0.9, 41.6], [0.1, 41.1], [0.9, 40.75]]},
  {name: 'Themse', breite: 0.45, punkte: [[-2.0, 51.7], [-1.2, 51.6], [-0.4, 51.5], [0.1, 51.5], [0.6, 51.45]]},
];

/** Bekannte Seen in Skandinavien, den Alpen und Osteuropa (Näherung). */
export const KARTEN_SEEN: readonly SeeDat[] = [
  // Schweden
  {name: 'Vänern', lon: 13.1, lat: 58.9, rx: 0.9, ry: 0.55, dreh: 25},
  {name: 'Vättern', lon: 14.55, lat: 58.35, rx: 0.22, ry: 1.0, dreh: 12},
  {name: 'Mälaren', lon: 16.8, lat: 59.5, rx: 0.55, ry: 0.17, dreh: 8},
  {name: 'Hjälmaren', lon: 15.75, lat: 59.25, rx: 0.35, ry: 0.12, dreh: 0},
  {name: 'Siljan', lon: 14.6, lat: 61.0, rx: 0.26, ry: 0.22, dreh: 0},
  {name: 'Storsjön', lon: 14.4, lat: 63.2, rx: 0.3, ry: 0.24, dreh: 20},
  {name: 'Torneträsk', lon: 19.0, lat: 68.35, rx: 0.5, ry: 0.12, dreh: 15},
  // Finnland
  {name: 'Saimaa', lon: 28.3, lat: 61.3, rx: 0.9, ry: 0.5, dreh: 20},
  {name: 'Päijänne', lon: 25.6, lat: 61.6, rx: 0.22, ry: 0.7, dreh: -18},
  {name: 'Inari', lon: 27.5, lat: 69.0, rx: 0.35, ry: 0.25, dreh: 10},
  {name: 'Oulujärvi', lon: 27.2, lat: 64.3, rx: 0.35, ry: 0.2, dreh: 0},
  {name: 'Pielinen', lon: 29.6, lat: 63.25, rx: 0.16, ry: 0.45, dreh: -10},
  // Russland
  {name: 'Ladogasee', lon: 31.5, lat: 60.8, rx: 0.85, ry: 1.05, dreh: 0},
  {name: 'Onegasee', lon: 35.5, lat: 61.7, rx: 0.75, ry: 1.0, dreh: -10},
  {name: 'Peipussee', lon: 27.5, lat: 58.7, rx: 0.25, ry: 0.75, dreh: 8},
  {name: 'Ilmensee', lon: 31.3, lat: 58.2, rx: 0.25, ry: 0.2, dreh: 0},
  {name: 'Weißer See', lon: 37.8, lat: 60.2, rx: 0.5, ry: 0.4, dreh: 0},
  {name: 'Rybinsker See', lon: 38.8, lat: 58.4, rx: 0.55, ry: 0.35, dreh: 20},
  // Alpen und Mitteleuropa
  {name: 'Genfersee', lon: 6.5, lat: 46.45, rx: 0.55, ry: 0.11, dreh: -8},
  {name: 'Bodensee', lon: 9.2, lat: 47.65, rx: 0.3, ry: 0.12, dreh: 0},
  {name: 'Lago Maggiore', lon: 8.65, lat: 45.95, rx: 0.06, ry: 0.28, dreh: 0},
  {name: 'Comer See', lon: 9.3, lat: 46.0, rx: 0.07, ry: 0.25, dreh: -22},
  {name: 'Gardasee', lon: 10.7, lat: 45.65, rx: 0.08, ry: 0.28, dreh: -12},
  {name: 'Neusiedler See', lon: 16.75, lat: 47.8, rx: 0.16, ry: 0.07, dreh: 0},
  {name: 'Plattensee', lon: 17.9, lat: 46.85, rx: 0.55, ry: 0.11, dreh: 15},
  {name: 'Naratsch', lon: 26.7, lat: 54.9, rx: 0.2, ry: 0.16, dreh: 0},
  // Norwegen
  {name: 'Mjøsa', lon: 10.7, lat: 60.7, rx: 0.12, ry: 0.45, dreh: 0},
];

/** Fjorde an der norwegischen Küste (breite Wasserzungen ins Land). */
export const KARTEN_FJORDE: readonly FjordDat[] = [
  {name: 'Sognefjord', breite: 0.62, punkte: [[4.9, 61.05], [5.6, 61.0], [6.2, 61.05], [6.9, 61.1], [7.6, 60.95]]},
  {name: 'Hardangerfjord', breite: 0.5, punkte: [[5.4, 59.95], [6.0, 60.05], [6.6, 60.15], [7.2, 60.2]]},
  {name: 'Trondheimsfjord', breite: 0.52, punkte: [[9.4, 63.55], [10.2, 63.55], [10.9, 63.65], [11.5, 63.75]]},
  {name: 'Nordfjord', breite: 0.45, punkte: [[5.2, 61.95], [5.8, 61.9], [6.5, 61.95], [7.1, 62.0]]},
  {name: 'Geirangerfjord', breite: 0.4, punkte: [[6.6, 62.6], [7.2, 62.55], [7.7, 62.15], [7.9, 62.05]]},
  {name: 'Lysefjord', breite: 0.32, punkte: [[5.9, 58.9], [6.2, 59.0], [6.5, 59.05], [6.9, 59.1]]},
];

export interface PunktXZ {
  x: number;
  z: number;
}

function katmullRom(p0: PunktXZ, p1: PunktXZ, p2: PunktXZ, p3: PunktXZ, t: number): PunktXZ {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number): number =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return {x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z)};
}

/** Glättet einen Linienzug (Catmull-Rom) und setzt etwa alle `abstandM` Meter einen Punkt. */
export function glaetteLinie(punkte: readonly PunktXZ[], abstandM = 3): PunktXZ[] {
  if (punkte.length < 2) return punkte.slice();
  const out: PunktXZ[] = [];
  for (let i = 0; i < punkte.length - 1; i++) {
    const p1 = punkte[i];
    const p2 = punkte[i + 1];
    const p0 = i > 0 ? punkte[i - 1] : p1;
    const p3 = i + 2 < punkte.length ? punkte[i + 2] : p2;
    const dist = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const schritte = Math.max(1, Math.ceil(dist / abstandM));
    for (let s = 0; s < schritte; s++) out.push(katmullRom(p0, p1, p2, p3, s / schritte));
  }
  out.push(punkte[punkte.length - 1]);
  return out;
}

function lonLatPunkte(punkte: readonly [number, number][]): PunktXZ[] {
  return punkte.map(([lon, lat]) => lonLatZuWelt(lon, lat));
}

/** Breitet einen Linienzug zu einem Band aus (Breite nimmt entlang des Laufs zu). */
function bandPunkte(
  punkte: readonly PunktXZ[],
  breiteAn: (t: number) => number,
  ziel: {pos: number[]; uv: number[]; idx: number[]},
): number {
  if (punkte.length < 2) return 0;
  // Länge und Streckenanteile.
  const teile: number[] = [];
  let gesamt = 0;
  for (let i = 0; i < punkte.length - 1; i++) {
    const d = Math.hypot(punkte[i + 1].x - punkte[i].x, punkte[i + 1].z - punkte[i].z);
    teile.push(d);
    gesamt += d;
  }
  if (gesamt < 0.5) return 0;
  const basis = ziel.pos.length / 3;
  let lauf = 0;
  for (let i = 0; i < punkte.length; i++) {
    const prev = punkte[Math.max(0, i - 1)];
    const next = punkte[Math.min(punkte.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const t = i / (punkte.length - 1);
    const halb = breiteAn(t) / 2;
    const nx = -dz * halb;
    const nz = dx * halb;
    const p = punkte[i];
    ziel.pos.push(p.x + nx, 0, p.z + nz, p.x - nx, 0, p.z - nz);
    const u = lauf / GEWAESSER_KACHEL_M;
    ziel.uv.push(u, 0, u, 1);
    if (i > 0) lauf += teile[i - 1];
    if (i < punkte.length - 1) {
      const a = basis + i * 2;
      ziel.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return punkte.length - 1;
}

/** Teilt einen Linienzug an Wasserläufen in Landstücke (nur was auf Land liegt bleibt). */
export function nurAufLand(punkte: readonly PunktXZ[], istLand: (x: number, z: number) => boolean): PunktXZ[][] {
  const runs: PunktXZ[][] = [];
  let aktuell: PunktXZ[] = [];
  for (const p of punkte) {
    if (istLand(p.x, p.z)) {
      aktuell.push(p);
    } else {
      if (aktuell.length >= 2) runs.push(aktuell);
      aktuell = [];
    }
  }
  if (aktuell.length >= 2) runs.push(aktuell);
  return runs;
}

/** Baut das See-Oval (leicht unregelmäßig) in Weltkoordinaten. */
export function seeRing(see: SeeDat): PunktXZ[] {
  const mitte = lonLatZuWelt(see.lon, see.lat);
  const a = see.rx * WELT_SKALA * EUROPA_K;
  const b = see.ry * WELT_SKALA;
  const phi = (see.dreh * Math.PI) / 180;
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  let saat = 0;
  for (let i = 0; i < see.name.length; i++) saat = (saat * 31 + see.name.charCodeAt(i)) % 997;
  const ring: PunktXZ[] = [];
  const segmente = 22;
  for (let i = 0; i < segmente; i++) {
    const w = (i / segmente) * Math.PI * 2;
    const wackeln = 1 + 0.1 * Math.sin(3 * w + saat) + 0.06 * Math.sin(5 * w + saat * 0.37);
    const ex = Math.cos(w) * a * wackeln;
    const ey = Math.sin(w) * b * wackeln;
    ring.push({
      x: mitte.x + ex * cosP - ey * sinP,
      z: mitte.z - (ex * sinP + ey * cosP),
    });
  }
  return ring;
}

export interface GewaesserNetz {
  geo: THREE.BufferGeometry;
  dreiecke: number;
  fluesse: number;
  seen: number;
  fjorde: number;
}

/**
 * Baut EIN Netz für alle Flüsse, Seen und Fjorde (Wasserflächen bei GEWAESSER_Y).
 * Flüsse werden mit `istLand` auf Landstücke begrenzt; Seen und Fjorde liegen fest.
 */
export function baueGewaesserNetz(
  istLand?: (x: number, z: number) => boolean,
  optionen: {ohneFluesse?: boolean} = {},
): GewaesserNetz {
  const ziel = {pos: [] as number[], uv: [] as number[], idx: [] as number[]};
  let fluesse = 0;
  let seen = 0;
  let fjorde = 0;

  // v9.0: Flusslinien werden nicht mehr gezeichnet – sie wirkten auf der Karte wie
  // eine blaue Handelslinie. Flüsse bleiben für Landwege (Flussnähe) erhalten, Seen und Fjorde bleiben sichtbar.
  for (const fluss of KARTEN_FLUESSE) {
    if (optionen.ohneFluesse) break;
    const roh = glaetteLinie(lonLatPunkte(fluss.punkte), 1.5);
    const runs = istLand ? nurAufLand(roh, istLand) : [roh];
    let gezeichnet = false;
    for (const run of runs) {
      const gesamt = run.reduce((s, p, i) => (i === 0 ? 0 : s + Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z)), 0);
      if (gesamt < 3) continue;
      // v5.10: schmaler als vorher (0,22 statt 0,45), damit Flüsse nicht wie Gräben wirken.
      const segmente = bandPunkte(run, (t) => 0.22 * fluss.breite * (0.6 + 0.6 * t), ziel);
      if (segmente > 0) gezeichnet = true;
    }
    if (gezeichnet) fluesse += 1;
  }

  for (const fjord of KARTEN_FJORDE) {
    const punkte = glaetteLinie(lonLatPunkte(fjord.punkte), 1.5);
    if (bandPunkte(punkte, (t) => 0.45 * fjord.breite * (1.0 - 0.55 * t), ziel) > 0) fjorde += 1;
  }

  for (const see of KARTEN_SEEN) {
    const mitte = lonLatZuWelt(see.lon, see.lat);
    if (istLand && !istLand(mitte.x, mitte.z)) continue;
    const ring = seeRing(see);
    const basis = ziel.pos.length / 3;
    ziel.pos.push(mitte.x, 0, mitte.z);
    ziel.uv.push(mitte.x / GEWAESSER_KACHEL_M, mitte.z / GEWAESSER_KACHEL_M);
    for (const p of ring) {
      ziel.pos.push(p.x, 0, p.z);
      ziel.uv.push(p.x / GEWAESSER_KACHEL_M, p.z / GEWAESSER_KACHEL_M);
    }
    for (let i = 0; i < ring.length; i++) {
      const a = basis + 1 + i;
      const b = basis + 1 + ((i + 1) % ring.length);
      ziel.idx.push(basis, a, b);
    }
    seen += 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(ziel.pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(ziel.uv, 2));
  geo.setIndex(ziel.idx);
  geo.computeVertexNormals();
  return {geo, dreiecke: ziel.idx.length / 3, fluesse, seen, fjorde};
}

/** v6.5: Rasterdaten für die Land-/Wassermaske beim Suchen von Landwegen. */
export interface BinnenwasserRaster {
  /** 1 = Land, 0 = Wasser (Weltkoordinaten wie in der Landmaske). */
  land: Uint8Array;
  breitePx: number;
  hoehePx: number;
  weltBreite: number;
  weltTiefe: number;
  /** Seen sperren (default true). */
  seen?: boolean;
  /** Fjorde sperren (default true). */
  fjorde?: boolean;
  /** Flüsse sperren (default true). */
  fluesse?: boolean;
}

/**
 * v6.5: Setzt Seen, Fjorde und Flüsse als Wasser (0) in die Landmaske, damit Truppen
 * nicht über Binnengewässer marschieren. Flüsse und Fjorde sind schmale Bänder; gesperrt
 * wird eine Zelle, wenn ihr Mittelpunkt im Band liegt, plus eine halbe Zelle Rand.
 */
export function sperreBinnenwasser(r: BinnenwasserRaster): void {
  const W = r.breitePx;
  const H = r.hoehePx;
  const halbB = r.weltBreite / 2;
  const halbT = r.weltTiefe / 2;
  const zellX = r.weltBreite / W;
  const zellZ = r.weltTiefe / H;
  const rand = 0.55 * Math.max(zellX, zellZ);
  const sperreKreis = (x: number, z: number, radius: number): void => {
    const x0 = Math.max(0, Math.floor((x - radius + halbB) / zellX - 0.5));
    const x1 = Math.min(W - 1, Math.ceil((x + radius + halbB) / zellX - 0.5));
    const y0 = Math.max(0, Math.floor((z - radius + halbT) / zellZ - 0.5));
    const y1 = Math.min(H - 1, Math.ceil((z + radius + halbT) / zellZ - 0.5));
    for (let py = y0; py <= y1; py++) {
      const cz = (py + 0.5) * zellZ - halbT;
      for (let px = x0; px <= x1; px++) {
        const cx = (px + 0.5) * zellX - halbB;
        if (Math.hypot(cx - x, cz - z) <= radius) r.land[py * W + px] = 0;
      }
    }
  };
  const sperreBand = (punkte: readonly PunktXZ[], breiteAn: (t: number) => number): void => {
    if (punkte.length < 2) return;
    let gesamt = 0;
    for (let i = 0; i < punkte.length - 1; i++) gesamt += Math.hypot(punkte[i + 1].x - punkte[i].x, punkte[i + 1].z - punkte[i].z);
    if (gesamt <= 0) return;
    const schritt = 0.35 * Math.min(zellX, zellZ);
    let lauf = 0;
    for (let i = 0; i < punkte.length - 1; i++) {
      const a = punkte[i];
      const b = punkte[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const anzahl = Math.max(1, Math.ceil(len / schritt));
      for (let s = 0; s < anzahl; s++) {
        const u = (s + 0.5) / anzahl;
        const t = (lauf + len * u) / gesamt;
        sperreKreis(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u, breiteAn(t) / 2 + rand);
      }
      lauf += len;
    }
  };
  const punktInRing = (x: number, z: number, ring: readonly PunktXZ[]): boolean => {
    let drin = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i];
      const b = ring[j];
      if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) drin = !drin;
    }
    return drin;
  };
  if (r.fluesse !== false) {
    for (const fluss of KARTEN_FLUESSE) {
      const roh = glaetteLinie(lonLatPunkte(fluss.punkte), 0.5);
      sperreBand(roh, (t) => 0.22 * fluss.breite * (0.6 + 0.6 * t));
    }
  }
  if (r.fjorde !== false) {
    for (const fjord of KARTEN_FJORDE) {
      const roh = glaetteLinie(lonLatPunkte(fjord.punkte), 0.5);
      sperreBand(roh, (t) => 0.45 * fjord.breite * (1.0 - 0.55 * t));
    }
  }
  if (r.seen !== false) {
    for (const see of KARTEN_SEEN) {
      const ring = seeRing(see);
      let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
      for (const p of ring) {
        if (p.x < minx) minx = p.x;
        if (p.x > maxx) maxx = p.x;
        if (p.z < minz) minz = p.z;
        if (p.z > maxz) maxz = p.z;
      }
      const x0 = Math.max(0, Math.floor((minx + halbB) / zellX - 0.5));
      const x1 = Math.min(W - 1, Math.ceil((maxx + halbB) / zellX - 0.5));
      const y0 = Math.max(0, Math.floor((minz + halbT) / zellZ - 0.5));
      const y1 = Math.min(H - 1, Math.ceil((maxz + halbT) / zellZ - 0.5));
      for (let py = y0; py <= y1; py++) {
        const cz = (py + 0.5) * zellZ - halbT;
        for (let px = x0; px <= x1; px++) {
          const cx = (px + 0.5) * zellX - halbB;
          if (punktInRing(cx, cz, ring)) r.land[py * W + px] = 0;
        }
      }
    }
  }
}

/**
 * v6.5: Merkt Zellen in Flussnähe als Zusatzkosten für die Landweg-Suche. Flüsse sind nur
 * 0,15 bis 0,3 m breite Linien; die Truppen weichen ihnen aus und kreuzen sie höchstens kurz.
 * Gesperrt werden sie nicht, sonst wären viele Städte nicht mehr erreichbar.
 */
export function markiereFlussnaehe(kosten: Uint8Array, r: BinnenwasserRaster, wert = 18): void {
  const W = r.breitePx;
  const H = r.hoehePx;
  const halbB = r.weltBreite / 2;
  const halbT = r.weltTiefe / 2;
  const zellX = r.weltBreite / W;
  const zellZ = r.weltTiefe / H;
  const rand = 0.55 * Math.max(zellX, zellZ);
  const merke = (x: number, z: number, radius: number): void => {
    const x0 = Math.max(0, Math.floor((x - radius + halbB) / zellX - 0.5));
    const x1 = Math.min(W - 1, Math.ceil((x + radius + halbB) / zellX - 0.5));
    const y0 = Math.max(0, Math.floor((z - radius + halbT) / zellZ - 0.5));
    const y1 = Math.min(H - 1, Math.ceil((z + radius + halbT) / zellZ - 0.5));
    for (let py = y0; py <= y1; py++) {
      const cz = (py + 0.5) * zellZ - halbT;
      for (let px = x0; px <= x1; px++) {
        const cx = (px + 0.5) * zellX - halbB;
        if (Math.hypot(cx - x, cz - z) > radius) continue;
        const i = py * W + px;
        if (kosten[i] < wert) kosten[i] = wert;
      }
    }
  };
  for (const fluss of KARTEN_FLUESSE) {
    const punkte = glaetteLinie(lonLatPunkte(fluss.punkte), 0.5);
    let gesamt = 0;
    for (let i = 0; i < punkte.length - 1; i++) gesamt += Math.hypot(punkte[i + 1].x - punkte[i].x, punkte[i + 1].z - punkte[i].z);
    if (gesamt <= 0) continue;
    const schritt = 0.35 * Math.min(zellX, zellZ);
    let lauf = 0;
    for (let i = 0; i < punkte.length - 1; i++) {
      const a = punkte[i];
      const b = punkte[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const anzahl = Math.max(1, Math.ceil(len / schritt));
      for (let s = 0; s < anzahl; s++) {
        const u = (s + 0.5) / anzahl;
        const t = (lauf + len * u) / gesamt;
        merke(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u, (0.22 * fluss.breite * (0.6 + 0.6 * t)) / 2 + rand);
      }
      lauf += len;
    }
  }
}

/** Nur die Lage der Wasserflächen (ohne Three.js-Netz) für Tests und Doku. */
export function gewaesserUebersicht(): {fluesse: string[]; seen: string[]; fjorde: string[]} {
  return {
    fluesse: KARTEN_FLUESSE.map((f) => f.name),
    seen: KARTEN_SEEN.map((s) => s.name),
    fjorde: KARTEN_FJORDE.map((f) => f.name),
  };
}
