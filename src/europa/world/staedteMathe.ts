// Reine Mathematik rund um die Städte in der 3D-Laufwelt von "Europa-Krone".
// Ohne Renderer und ohne DOM, damit Trefferprüfung und Koordinaten-Umrechnung testbar sind.
import * as THREE from 'three';
import {EUROPA_MAP, EUROPA_MAP_VIEW} from '../lib/mapData';
import type {MapView} from '../lib/geo';
import {WELT_SKALA} from './welt';

/** Anzeige-Daten einer Stadt in der 3D-Welt (Schnittstelle zum Welt-Chat). */
export interface StadtAnzeige {
  id: string;
  name: string;
  lat: number;
  lon: number;
  einwohner: number;
  landId: string;
  /** Besitzerfarbe (z. B. "#ff0000") oder null für neutrales Weiß. */
  farbe: string | null;
  truppen?: number;
  stufe?: number;
  /** Aktuelle Hauptstadt ihres Besitzers (Goldring und Krone im Label); fehlt = Karten-Hauptstadt. */
  capital?: boolean;
}

/**
 * Meter je Karte-Einheit der Europakarte. Muss zur Laufwelt passen (welt.ts: WELT_SKALA);
 * die Karte ist damit etwa 1047 m x 960 m groß, und Städte liegen auf demselben Boden wie die Figur.
 */
export const METER_JE_KARTENEINHEIT = WELT_SKALA;

/** Scheibchen-Durchmesser in Metern: kleinste und größte Stadt. */
export const SCHEIBCHEN_MIN_M = 1.5;
export const SCHEIBCHEN_MAX_M = 4;

/** Höhe der Scheibchen über dem Boden (verhindert Flackern mit dem Boden). */
export const SCHEIBCHEN_Y = 0.03;

/** Höhe der Schildmitte über dem Boden in Metern. */
export const SCHILD_HOEHE = 2.2;

/** Kleinste Trefferfläche: 22 px Radius = 44 px Durchmesser (Handy-tauglich). */
export const TREFFER_RADIUS_PX = 22;

// Schild-Seitenverhältnis passend zur Atlas-Zelle (112 x 48 px in staedteSchilder.ts).
export const SCHILD_SEITENVERHAELTNIS = 112 / 48;
export const SCHILD_FAKTOR = 0.045;
export const SCHILD_MIN_HOEHE = 0.9;
export const SCHILD_MAX_HOEHE = 9;

export interface WeltPunkt {
  x: number;
  z: number;
}

function kartenMasse(mapView: MapView): {breite: number; hoehe: number} {
  return {
    breite: (mapView.lonMax - mapView.lonMin) * mapView.k,
    hoehe: mapView.latMax - mapView.latMin,
  };
}

/** Längengrad/Breitengrad -> Position auf dem Kartenboden (x rechts, z nach Süden, Ursprung in der Kartenmitte). */
export function lonLatZuWelt(lon: number, lat: number, mapView: MapView = EUROPA_MAP_VIEW): WeltPunkt {
  const {breite, hoehe} = kartenMasse(mapView);
  const wx = (lon - mapView.lonMin) * mapView.k;
  const wy = mapView.latMax - lat;
  return {
    x: (wx - breite / 2) * METER_JE_KARTENEINHEIT,
    z: (wy - hoehe / 2) * METER_JE_KARTENEINHEIT,
  };
}

/** Weltposition auf dem Kartenboden -> Längengrad/Breitengrad. */
export function weltZuLonLat(x: number, z: number, mapView: MapView = EUROPA_MAP_VIEW): [number, number] {
  const {breite, hoehe} = kartenMasse(mapView);
  const wx = x / METER_JE_KARTENEINHEIT + breite / 2;
  const wy = z / METER_JE_KARTENEINHEIT + hoehe / 2;
  return [wx / mapView.k + mapView.lonMin, mapView.latMax - wy];
}

/** Scheibchen-Durchmesser in Metern anhand der Einwohnerzahl (1,5 m bis 4 m, logarithmisch). */
export function scheibchenDurchmesser(einwohner: number): number {
  const minPop = Math.log10(800);
  const maxPop = Math.log10(15_000_000);
  const pop = Math.max(1, Number.isFinite(einwohner) ? einwohner : 1);
  const t = Math.min(1, Math.max(0, (Math.log10(pop) - minPop) / (maxPop - minPop)));
  return SCHEIBCHEN_MIN_M + (SCHEIBCHEN_MAX_M - SCHEIBCHEN_MIN_M) * t;
}

/** Schildhöhe in Metern: bleibt aus der Ferne lesbar, wird aus der Nähe aber nicht riesig. */
export function schildWeltHoehe(abstandMeter: number): number {
  return Math.min(SCHILD_MAX_HOEHE, Math.max(SCHILD_MIN_HOEHE, Math.max(0, abstandMeter) * SCHILD_FAKTOR));
}

/** Stadt-Daten aus der Europakarte als Anzeige-Liste (neutral, ohne Truppen). */
export function staedteAusKarte(): StadtAnzeige[] {
  return EUROPA_MAP.cities.map((c) => ({
    id: c.id,
    name: c.name,
    lat: c.lat,
    lon: c.lon,
    einwohner: c.pop,
    landId: c.country,
    farbe: null,
  }));
}

export interface BildschirmPunkt {
  x: number;
  y: number;
  sichtbar: boolean;
  /** Abstand der Kamera zum Weltpunkt in Metern. */
  abstand: number;
}

const viewVec = new THREE.Vector3();

/** Projiziert einen Weltpunkt auf den Bildschirm (Pixel, oben links = 0,0). */
export function punktAufBildschirm(
  welt: {x: number; y: number; z: number},
  kamera: THREE.Camera,
  breite: number,
  hoehe: number,
): BildschirmPunkt {
  viewVec.set(welt.x, welt.y, welt.z).applyMatrix4(kamera.matrixWorldInverse);
  if (viewVec.z >= -0.001) {
    return {x: 0, y: 0, sichtbar: false, abstand: 0};
  }
  const e = kamera.projectionMatrix.elements;
  const cx = e[0] * viewVec.x + e[4] * viewVec.y + e[8] * viewVec.z + e[12];
  const cy = e[1] * viewVec.x + e[5] * viewVec.y + e[9] * viewVec.z + e[13];
  const cw = e[3] * viewVec.x + e[7] * viewVec.y + e[11] * viewVec.z + e[15];
  if (cw <= 0.000001) {
    return {x: 0, y: 0, sichtbar: false, abstand: 0};
  }
  const abstand = Math.hypot(
    welt.x - kamera.position.x,
    welt.y - kamera.position.y,
    welt.z - kamera.position.z,
  );
  return {
    x: ((cx / cw) * 0.5 + 0.5) * breite,
    y: (1 - ((cy / cw) * 0.5 + 0.5)) * hoehe,
    sichtbar: true,
    abstand,
  };
}

/** Pixel je Meter in der Entfernung des Punktes (nur für Perspektivkameras, sonst 0). */
function pixelJeMeter(kamera: THREE.Camera, abstand: number, hoehe: number): number {
  const persp = kamera as THREE.PerspectiveCamera;
  if (!Number.isFinite(persp.fov) || !(persp.fov > 0)) return 0;
  const f = hoehe / (2 * Math.tan((persp.fov * Math.PI) / 360));
  return f / Math.max(0.1, abstand);
}

/**
 * Welche Stadt liegt unter dem Bildschirmpunkt (x, y)?
 * Geprüft werden Scheibchen auf dem Boden und das Schild darüber. Die Trefferfläche
 * ist mindestens 44 px im Durchmesser (Radius 22 px) und wächst mit Scheibchen/Schild.
 */
export function staedteTreffer(
  staedte: readonly StadtAnzeige[],
  x: number,
  y: number,
  breite: number,
  hoehe: number,
  kamera: THREE.Camera,
  trefferRadiusPx: number = TREFFER_RADIUS_PX,
): string | null {
  if (!(breite > 0) || !(hoehe > 0) || staedte.length === 0) return null;
  kamera.updateMatrixWorld();
  const mindestRadius = Math.max(TREFFER_RADIUS_PX, trefferRadiusPx);
  let besteId: string | null = null;
  let besterAbstand = Infinity;

  for (const stadt of staedte) {
    const pos = lonLatZuWelt(stadt.lon, stadt.lat);
    const durchmesser = scheibchenDurchmesser(stadt.einwohner);
    const punkte = [
      {x: pos.x, y: SCHEIBCHEN_Y, z: pos.z},
      {x: pos.x, y: SCHILD_HOEHE, z: pos.z},
    ];
    for (let i = 0; i < punkte.length; i++) {
      const s = punktAufBildschirm(punkte[i], kamera, breite, hoehe);
      if (!s.sichtbar) continue;
      const pxProMeter = pixelJeMeter(kamera, s.abstand, hoehe);
      const scheibchenRadius = (durchmesser / 2) * pxProMeter;
      const schildRadius = i === 1 ? (schildWeltHoehe(s.abstand) / 2) * pxProMeter : 0;
      const radius = Math.max(mindestRadius, scheibchenRadius, schildRadius);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= radius && d < besterAbstand) {
        besterAbstand = d;
        besteId = stadt.id;
      }
    }
  }
  return besteId;
}
