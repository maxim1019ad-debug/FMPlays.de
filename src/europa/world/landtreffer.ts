// Treffer-Erkennung für Länder-Plattformen in der 3D-Welt von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM): Bildschirmpunkt -> Bodenpunkt (Y = 0) -> Land.
// Für Finger wird großzügig geprüft: Mitte zuerst, dann ein Ring rundherum.
import * as THREE from 'three';
import {hitTestCountry, lonLatToWorld, type Point} from '../lib/geo';
import {EUROPA_MAP, EUROPA_MAP_VIEW} from '../lib/mapData';
import {weltZuLonLat} from './welt';

/** Standard-Trefferradius am Handy (Pixel) um den Fingerspitzenpunkt. */
export const LAND_TREFFER_RADIUS_TOUCH = 30;
/** Trefferradius mit der Maus (Pixel). */
export const LAND_TREFFER_RADIUS_MAUS = 8;

const strahl = new THREE.Vector3();

/** Trifft der Bildschirmpunkt (x, y) den Boden (Y = 0)? Gibt den Weltpunkt zurück. */
export function bodenPunktAusBildschirm(
  x: number,
  y: number,
  breite: number,
  hoehe: number,
  kamera: THREE.Camera,
): {x: number; z: number} | null {
  if (!(breite > 0) || !(hoehe > 0)) return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  kamera.updateMatrixWorld();
  const ndcX = (x / breite) * 2 - 1;
  const ndcY = -((y / hoehe) * 2 - 1);
  strahl.set(ndcX, ndcY, 0.5).unproject(kamera);
  const dx = strahl.x - kamera.position.x;
  const dy = strahl.y - kamera.position.y;
  const dz = strahl.z - kamera.position.z;
  if (!(dy < -0.0001)) return null;
  const t = -kamera.position.y / dy;
  if (!(t > 0) || !Number.isFinite(t)) return null;
  return {x: kamera.position.x + dx * t, z: kamera.position.z + dz * t};
}

/** Welches Land liegt an diesem Weltpunkt (x/z in Metern)? */
export function landBeiWeltPunkt(x: number, z: number, cache?: Map<string, Point[][]>): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const {lon, lat} = weltZuLonLat(x, z);
  const [wx, wy] = lonLatToWorld(lon, lat, EUROPA_MAP_VIEW);
  return hitTestCountry(EUROPA_MAP.countries, wx, wy, cache)?.id ?? null;
}

/**
 * Land unter einem Bildschirmpunkt. Mit radiusPx > 0 werden zusätzlich Punkte im Umkreis
 * geprüft (Finger sind ungenauer als die Maus); die Mitte hat Vorrang.
 */
export function landUnterBildschirm(
  x: number,
  y: number,
  breite: number,
  hoehe: number,
  kamera: THREE.Camera,
  radiusPx = 0,
  cache?: Map<string, Point[][]>,
): string | null {
  const mitte = bodenPunktAusBildschirm(x, y, breite, hoehe, kamera);
  if (!mitte) return null;
  const direkt = landBeiWeltPunkt(mitte.x, mitte.z, cache);
  if (direkt || !(radiusPx > 0)) return direkt;
  // Ringe von innen nach außen: erst halber Radius, dann voller Radius.
  for (const faktor of [0.5, 1]) {
    const r = radiusPx * faktor;
    for (let i = 0; i < 8; i++) {
      const winkel = (i / 8) * Math.PI * 2;
      const p = bodenPunktAusBildschirm(x + Math.cos(winkel) * r, y + Math.sin(winkel) * r, breite, hoehe, kamera);
      if (!p) continue;
      const land = landBeiWeltPunkt(p.x, p.z, cache);
      if (land) return land;
    }
  }
  return null;
}
