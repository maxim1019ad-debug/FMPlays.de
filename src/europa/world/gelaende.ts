// Gelände-Daten für die 3D-Welt von "Europa-Krone": Berge und Hügel (Alpen, Pyrenäen,
// Karpaten, Skandinavien und weitere), Flüsse als Linienzüge und eine Höhenabfrage.
// Reine Rechenfunktionen ohne DOM, damit Verteilung und Höhe testbar sind.
import {lonLatZuWelt} from './welt';

export type ReliefArt = 'berg' | 'huegel';

export interface ReliefPunkt {
  x: number;
  z: number;
  /** Gipfelhöhe in Metern. */
  hoehe: number;
  /** Fußradius in Metern. */
  radius: number;
  art: ReliefArt;
}

interface Gebirgszug {
  name: string;
  art: ReliefArt;
  /** Mittelpunkt in Längengrad/Breitengrad. */
  lon: number;
  lat: number;
  /** Achsrichtung in der Welt (0 = nach Osten, 90 = nach Süden). */
  achseGrad: number;
  laenge: number;
  breite: number;
  anzahl: number;
  hoeheMin: number;
  hoeheMax: number;
}

/** Einfache Gebirgs- und Hügelzüge Europas (Näherung, in Metern der Spiellandschaft). */
export const GEBIRGSZUEGE: readonly Gebirgszug[] = [
  {name: 'Alpen', art: 'berg', lon: 10.2, lat: 46.6, achseGrad: 8, laenge: 105, breite: 26, anzahl: 58, hoeheMin: 9, hoeheMax: 19},
  {name: 'Pyrenäen', art: 'berg', lon: 0.4, lat: 42.8, achseGrad: -4, laenge: 42, breite: 10, anzahl: 24, hoeheMin: 7, hoeheMax: 14},
  {name: 'Karpaten', art: 'berg', lon: 21.6, lat: 47.4, achseGrad: 35, laenge: 92, breite: 16, anzahl: 38, hoeheMin: 7, hoeheMax: 15},
  {name: 'Skanden', art: 'berg', lon: 12.5, lat: 64.2, achseGrad: 68, laenge: 120, breite: 20, anzahl: 46, hoeheMin: 8, hoeheMax: 17},
  {name: 'Apennin', art: 'berg', lon: 12.4, lat: 42.4, achseGrad: 148, laenge: 48, breite: 8, anzahl: 16, hoeheMin: 5, hoeheMax: 9},
  {name: 'Balkan', art: 'berg', lon: 18.6, lat: 43.4, achseGrad: 140, laenge: 46, breite: 10, anzahl: 14, hoeheMin: 5, hoeheMax: 9},
  {name: 'Island', art: 'berg', lon: -17.2, lat: 64.9, achseGrad: 120, laenge: 26, breite: 14, anzahl: 12, hoeheMin: 5, hoeheMax: 10},
  {name: 'Hochland Nord', art: 'berg', lon: -4.4, lat: 57.2, achseGrad: 60, laenge: 30, breite: 14, anzahl: 12, hoeheMin: 4, hoeheMax: 7},
  {name: 'Zentralmassiv', art: 'huegel', lon: 2.9, lat: 45.2, achseGrad: 10, laenge: 34, breite: 22, anzahl: 20, hoeheMin: 2.4, hoeheMax: 4.2},
  {name: 'Meseta', art: 'huegel', lon: -3.6, lat: 40.4, achseGrad: 15, laenge: 46, breite: 24, anzahl: 22, hoeheMin: 2.2, hoeheMax: 4.0},
  {name: 'Mittelgebirge', art: 'huegel', lon: 9.6, lat: 50.8, achseGrad: 10, laenge: 40, breite: 16, anzahl: 18, hoeheMin: 2.0, hoeheMax: 3.6},
  {name: 'Osteuropa', art: 'huegel', lon: 24.5, lat: 49.6, achseGrad: 20, laenge: 55, breite: 26, anzahl: 18, hoeheMin: 1.8, hoeheMax: 3.2},
];

export interface ReliefOptionen {
  staedte: readonly {x: number; z: number}[];
  istLand: (x: number, z: number) => boolean;
  halbBreite: number;
  halbTiefe: number;
  rng: () => number;
  /** Anteil der Punkte (Handy z. B. 0,6; PC 1). */
  faktor?: number;
}

/** v5.7: Leichte Hügel statt riesiger Berge – Längen und Höhen passend zum Maßstab 6 m. */
export const RELIEF_LAENGE_FAKTOR = 0.3;
export const RELIEF_HOEHE_FAKTOR = 0.16;

/** Verteilt Berge und Hügel deterministisch auf Land und mit Abstand zu Städten. */
export function verteileRelief(opt: ReliefOptionen): ReliefPunkt[] {
  const {staedte, istLand, halbBreite, halbTiefe, rng} = opt;
  const faktor = opt.faktor ?? 1;
  const punkte: ReliefPunkt[] = [];
  for (const zug of GEBIRGSZUEGE) {
    const ziel = Math.max(3, Math.round(zug.anzahl * faktor));
    const mitte = lonLatZuWelt(zug.lon, zug.lat);
    const a = (zug.achseGrad * Math.PI) / 180;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const laenge = zug.laenge * RELIEF_LAENGE_FAKTOR;
    const breite = zug.breite * RELIEF_LAENGE_FAKTOR;
    let gesetzt = 0;
    for (let versuch = 0; versuch < ziel * 8 && gesetzt < ziel; versuch++) {
      const s = (rng() * 2 - 1) * (laenge / 2);
      // Seitliche Streuung: zwei Zufallszahlen ergeben eine Dreiecksverteilung um die Achse.
      const t = (rng() + rng() - 1) * (breite / 2);
      const x = mitte.x + s * cosA - t * sinA;
      const z = mitte.z + s * sinA + t * cosA;
      if (Math.abs(x) > halbBreite - 3 || Math.abs(z) > halbTiefe - 3) continue;
      if (!istLand(x, z)) continue;
      const rand = 1 - Math.min(1, Math.abs(s) / (laenge / 2));
      const hoehe = (zug.hoeheMin + (zug.hoeheMax - zug.hoeheMin) * rng()) * (0.72 + 0.28 * rand) * RELIEF_HOEHE_FAKTOR;
      const radius = zug.art === 'berg' ? Math.max(0.35, hoehe * (0.6 + rng() * 0.25)) : Math.max(0.4, hoehe * (1.7 + rng() * 0.6));
      let zuNah = false;
      for (const stadt of staedte) {
        if (Math.hypot(stadt.x - x, stadt.z - z) < 2.8 + radius) {
          zuNah = true;
          break;
        }
      }
      if (zuNah) continue;
      // Nicht auf einem bereits gesetzten Gipfel desselben Zuges liegen.
      let ueberlappt = false;
      for (let i = punkte.length - 1; i >= 0 && i >= punkte.length - 12; i--) {
        const p = punkte[i];
        if (Math.hypot(p.x - x, p.z - z) < (p.radius + radius) * 0.55) {
          ueberlappt = true;
          break;
        }
      }
      if (ueberlappt) continue;
      punkte.push({x, z, hoehe, radius, art: zug.art});
      gesetzt += 1;
    }
  }
  return punkte;
}

/** Geländehöhe an einem Punkt (0 ohne Relief, sonst Gipfelhöhe mit linearem Abfall zum Fuß). */
export function reliefHoehe(x: number, z: number, punkte: readonly ReliefPunkt[]): number {
  let hoehe = 0;
  for (const p of punkte) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d >= p.radius) continue;
    const h = p.hoehe * (1 - d / p.radius);
    if (h > hoehe) hoehe = h;
  }
  return hoehe;
}

/** v5.8: die eine Geländehöhen-Funktion. Sie gibt exakt die Höhe der gezeichneten Relief-Dreiecke zurück (0 auf flachem Land, Gipfelhöhe am Hügel/Berg). Städte, Schilder, Grenzen und Avatar nutzen sie. */
export function terrainY(x: number, z: number, punkte: readonly ReliefPunkt[]): number {
  return reliefHoehe(x, z, punkte);
}

interface Fluss {
  name: string;
  punkte: readonly [number, number][];
}

/** Grobe Flussläufe in Längengrad/Breitengrad (Näherung). */
export const FLUESSE: readonly Fluss[] = [
  {name: 'Rhein', punkte: [[8.5, 47.6], [7.6, 48.6], [8.3, 49.5], [7.0, 50.7], [6.2, 51.5], [4.2, 51.9]]},
  {name: 'Donau', punkte: [[9.0, 48.2], [11.5, 48.8], [13.5, 48.5], [16.4, 48.2], [18.9, 47.6], [19.0, 46.0], [20.5, 45.0], [22.5, 44.5], [25.0, 44.0], [27.9, 44.2], [29.0, 45.2]]},
  {name: 'Wolga', punkte: [[37.5, 57.0], [39.0, 57.5], [43.5, 56.3], [48.0, 55.8], [48.5, 54.3], [46.0, 51.5], [44.5, 48.7], [47.5, 46.5], [48.0, 46.0]]},
  {name: 'Dnepr', punkte: [[33.0, 55.5], [30.5, 54.0], [30.5, 52.0], [30.5, 50.4], [35.0, 48.5], [34.5, 47.0], [32.5, 46.6]]},
  {name: 'Elbe', punkte: [[15.3, 50.7], [14.4, 50.6], [13.8, 51.0], [12.5, 51.7], [11.6, 52.2], [10.0, 53.5], [9.9, 53.7], [8.7, 53.9]]},
  {name: 'Loire', punkte: [[4.0, 45.0], [3.2, 46.5], [1.5, 47.5], [0.0, 47.4], [-1.5, 47.3], [-2.2, 47.2]]},
  {name: 'Weichsel', punkte: [[19.0, 49.8], [19.9, 50.1], [21.5, 51.0], [21.2, 52.2], [19.5, 53.0], [18.9, 54.0], [18.7, 54.4]]},
  {name: 'Po', punkte: [[7.5, 44.9], [9.0, 45.1], [10.5, 45.0], [12.0, 45.0], [12.4, 44.9]]},
  {name: 'Rhone', punkte: [[8.2, 46.2], [6.2, 46.2], [4.9, 45.8], [4.8, 44.5], [4.6, 43.7]]},
  {name: 'Seine', punkte: [[4.0, 48.3], [2.8, 48.6], [2.3, 48.9], [1.5, 49.2], [0.2, 49.4]]},
  {name: 'Oder', punkte: [[17.5, 50.0], [17.9, 51.0], [16.5, 52.0], [14.6, 52.8], [14.2, 53.4]]},
];

export interface FlussWelt {
  name: string;
  punkte: {x: number; z: number}[];
}

/** Flüsse in Weltkoordinaten (Meter). */
export function fluesseAlsWelten(): FlussWelt[] {
  return FLUESSE.map((f) => ({
    name: f.name,
    punkte: f.punkte.map(([lon, lat]) => lonLatZuWelt(lon, lat)),
  }));
}

/** Bandbreite eines Flusses in Metern (halbe Breite). */
export const FLUSS_BREITE = 0.32;

/**
 * Flüsse als flache Bänder (Dreiecke in XZ) für ein einziges Mesh.
 * Gibt Dreieckspositionen zurück: je Segment 2 Dreiecke (6 Eckpunkte mit x/z).
 */
export function flussBaender(breite = FLUSS_BREITE): Float32Array {
  const out: number[] = [];
  for (const fluss of fluesseAlsWelten()) {
    const p = fluss.punkte;
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i];
      const b = p[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const laenge = Math.hypot(dx, dz);
      if (laenge < 0.001) continue;
      const nx = (-dz / laenge) * breite;
      const nz = (dx / laenge) * breite;
      const a1 = [a.x + nx, a.z + nz];
      const a2 = [a.x - nx, a.z - nz];
      const b1 = [b.x + nx, b.z + nz];
      const b2 = [b.x - nx, b.z - nz];
      out.push(a1[0], a1[1], a2[0], a2[1], b1[0], b1[1]);
      out.push(a2[0], a2[1], b2[0], b2[1], b1[0], b1[1]);
    }
  }
  return new Float32Array(out);
}
