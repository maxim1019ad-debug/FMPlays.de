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
  /** v7.2: ISO-2-Code der Flagge (Besitzerland), z. B. "de"; fehlt = Land der Karte. */
  flagge?: string;
  /** Mannstärke der Truppen in der Stadt (v4.1: je 100 Mann ein Figuren-Paar auf dem Brett). */
  maenner?: number;
  /** Resttage der laengsten laufenden Baustelle in der Stadt (v4.1: Geruest mit Restzeit-Schild). */
  baustelle?: number;
  /** v5.16: Truppenarten in der Stadt (Infanterie, Panzer, Artillerie, Flugzeug, Schlachtschiff). */
  einheiten?: Partial<Record<'infantry' | 'tank' | 'artillery' | 'aircraft' | 'battleship', number>>;
}

/**
 * Meter je Karte-Einheit der Europakarte. Muss zur Laufwelt passen (welt.ts: WELT_SKALA);
 * die Karte ist damit etwa 1047 m x 960 m groß, und Städte liegen auf demselben Boden wie die Figur.
 */
export const METER_JE_KARTENEINHEIT = WELT_SKALA;

/** v5.7: Scheibchen-Durchmesser in Metern (kleine weiße Ovale, 1,2 bis 1,8 m breit). */
export const SCHEIBCHEN_MIN_M = 1.2;
export const SCHEIBCHEN_MAX_M = 1.8;

/** Höhe der Scheibchen über dem Boden (verhindert Flackern mit dem Boden). */
export const SCHEIBCHEN_Y = 0.03;

/** Höhe der Schildmitte über dem Boden in Metern. */
export const SCHILD_HOEHE = 2.2;

/** Ab diesem Abstand (Meter) werden Haeuser ausgeblendet (v4.1: weit weg nur Turm und Flagge). */
export const LOD_NAH_M = 70;

/** Haeuser einer Stadt zeichnen? Nur im Laufmodus und nur aus der Naehe (LOD_NAH_M). */
export function stadtMitHaeusern(karteAktiv: boolean, abstand: number): boolean {
  return !karteAktiv && Number.isFinite(abstand) && abstand <= LOD_NAH_M;
}

/** Trefferfläche des Stadt-Labels: 22 px Radius = 44 px Durchmesser um den weißen Punkt. */
export const TREFFER_RADIUS_PX = 22;
/** v8.1: In der Kartenansicht sind die Staedte klein und dicht: nur der Punkt selbst (8 px) trifft eine Stadt. */
export const KARTE_STADT_TREFFER_PX = 8;
/** v9.0: Mit dem Finger trifft in der Karte die naechste Stadt im Umkreis von 40 px (Maus bleibt bei 8 px). */
export const KARTE_STADT_TREFFER_TOUCH_PX = 40;
/** v9.0: Touch-Treffer im Laufmodus (Finger deckt mehr ab als die Maus; Maus bleibt bei 22 px). */
export const TREFFER_RADIUS_TOUCH_PX = 38;
/** Bildschirm-Rechteck eines sichtbaren Stadtschilds (Pille inkl. Versatz). */
export interface SchildFlaeche {
  id: string;
  links: number;
  rechts: number;
  oben: number;
  unten: number;
}
/** Ankerhöhe des Stadt-Labels über dem Boden (Meter, v5.7: schwebt direkt über der weißen Platte). */
export const LABEL_ANKER_MIN_HOEHE = 2.1;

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

/** Ankerhöhe eines Stadtschilds über dem Boden (Meter): v5.7 schwebt es direkt über der Platte. */
export function staedteAnkerHoehe(_stadt: StadtAnzeige): number {
  return Math.max(LABEL_ANKER_MIN_HOEHE, 0.7);
}

/**
 * Welche Stadt liegt unter dem Bildschirmpunkt (x, y)? Geprüft wird nur der weiße Punkt
 * des Stadt-Labels: innerhalb von 22 px (44 px Trefferfläche), sonst gilt das Land (v4.0).
 */
/** Trifft ein sichtbares Stadtschild (Rechteck) den Bildschirmpunkt? Obenliegende zuletzt geprüfte zuerst. */
export function schildTreffer(flaechen: readonly SchildFlaeche[], x: number, y: number): string | null {
  for (let i = flaechen.length - 1; i >= 0; i--) {
    const f = flaechen[i];
    if (x >= f.links && x <= f.rechts && y >= f.oben && y <= f.unten) return f.id;
  }
  return null;
}

export function staedteTreffer(
  staedte: readonly StadtAnzeige[],
  x: number,
  y: number,
  breite: number,
  hoehe: number,
  kamera: THREE.Camera,
  trefferRadiusPx: number = TREFFER_RADIUS_PX,
  schilder: readonly SchildFlaeche[] = [],
): string | null {
  // Ein sichtbares Schild hat Vorrang und lässt den Klick nicht zum Boden durch.
  const schild = schildTreffer(schilder, x, y);
  if (schild) return schild;
  if (!(breite > 0) || !(hoehe > 0) || staedte.length === 0) return null;
  kamera.updateMatrixWorld();
  const radius = Number.isFinite(trefferRadiusPx) ? Math.max(1, trefferRadiusPx) : TREFFER_RADIUS_PX;
  let besteId: string | null = null;
  let besterAbstand = Infinity;
  for (const stadt of staedte) {
    const pos = lonLatZuWelt(stadt.lon, stadt.lat);
    const s = punktAufBildschirm({x: pos.x, y: staedteAnkerHoehe(stadt), z: pos.z}, kamera, breite, hoehe);
    if (!s.sichtbar) continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d <= radius && d < besterAbstand) {
      besterAbstand = d;
      besteId = stadt.id;
    }
  }
  return besteId;
}

const kartenStadtIndex = new Map(EUROPA_MAP.cities.map((c) => [c.id, c]));
