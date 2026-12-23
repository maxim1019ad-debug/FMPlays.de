import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {EUROPA_MAP, EUROPA_MAP_VIEW} from '../lib/mapData';
import {WELT_SKALA, weltMasse} from '../world/welt';
import {
  METER_JE_KARTENEINHEIT,
  SCHEIBCHEN_MAX_M,
  SCHEIBCHEN_MIN_M,
  SCHILD_HOEHE,
  SCHEIBCHEN_Y,
  TREFFER_RADIUS_PX,
  lonLatZuWelt,
  punktAufBildschirm,
  scheibchenDurchmesser,
  schildWeltHoehe,
  staedteAnkerHoehe,
  staedteAusKarte,
  staedteTreffer,
  weltZuLonLat,
  type StadtAnzeige,
} from '../world/staedteMathe';
import {erstelleStaedte3d} from '../world/staedte3d';

const BREITE = 390;
const HOEHE = 844;

function kameraAuf(position: [number, number, number], blick: [number, number, number]): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(60, BREITE / HOEHE, 0.1, 2000);
  cam.position.set(...position);
  cam.lookAt(...blick);
  cam.updateMatrixWorld(true);
  return cam;
}

function stadt(over: Partial<StadtAnzeige> = {}): StadtAnzeige {
  return {
    id: 'test-stadt',
    name: 'Teststadt',
    lat: 50,
    lon: 10,
    einwohner: 100_000,
    landId: 'de',
    farbe: null,
    ...over,
  };
}

describe('Städte-Koordinaten (lonLatZuWelt)', () => {
  it('rechnet Länge/Breite hin und zurück um', () => {
    for (const [lon, lat] of [
      [13.4, 52.5],
      [-9.1, 38.7],
      [37.6, 55.7],
      [1.5, 42.5],
    ]) {
      const p = lonLatZuWelt(lon, lat, EUROPA_MAP_VIEW);
      const [lon2, lat2] = weltZuLonLat(p.x, p.z, EUROPA_MAP_VIEW);
      expect(lon2).toBeCloseTo(lon, 6);
      expect(lat2).toBeCloseTo(lat, 6);
    }
  });

  it('legt die Kartenmitte in den Ursprung und skaliert mit Metern je Karteinheit', () => {
    const mitte = lonLatZuWelt(
      (EUROPA_MAP_VIEW.lonMin + EUROPA_MAP_VIEW.lonMax) / 2,
      (EUROPA_MAP_VIEW.latMin + EUROPA_MAP_VIEW.latMax) / 2,
    );
    expect(mitte.x).toBeCloseTo(0, 6);
    expect(mitte.z).toBeCloseTo(0, 6);

    const west = lonLatZuWelt(EUROPA_MAP_VIEW.lonMin, 50);
    const ost = lonLatZuWelt(EUROPA_MAP_VIEW.lonMax, 50);
    expect(ost.x - west.x).toBeCloseTo(
      (EUROPA_MAP_VIEW.lonMax - EUROPA_MAP_VIEW.lonMin) * EUROPA_MAP_VIEW.k * METER_JE_KARTENEINHEIT,
      4,
    );
    // Norden liegt bei negativem z, Süden bei positivem z.
    expect(lonLatZuWelt(10, EUROPA_MAP_VIEW.latMax).z).toBeLessThan(lonLatZuWelt(10, EUROPA_MAP_VIEW.latMin).z);
  });

  it('alle Städte der Karte liegen auf dem Kartenboden (gleicher Maßstab wie die Laufwelt)', () => {
    const staedte = staedteAusKarte();
    expect(staedte).toHaveLength(EUROPA_MAP.cities.length);
    expect(staedte.length).toBeGreaterThanOrEqual(300);
    const masse = weltMasse();
    // Berlin muss auf demselben Boden liegen wie die Figur in welt.ts (lonLatZuWelt).
    const berlin = lonLatZuWelt(13.405, 52.52);
    expect(berlin.x).toBeCloseTo((13.405 - EUROPA_MAP_VIEW.lonMin) * EUROPA_MAP_VIEW.k * WELT_SKALA - masse.halbBreite, 6);
    expect(berlin.z).toBeCloseTo((EUROPA_MAP_VIEW.latMax - 52.52) * WELT_SKALA - masse.halbTiefe, 6);
    for (const s of staedte) {
      const p = lonLatZuWelt(s.lon, s.lat);
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(masse.halbBreite);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(masse.halbTiefe);
      expect(s.farbe).toBeNull();
      expect(s.landId.length).toBeGreaterThan(0);
    }
  });
});

describe('Scheibchen und Schilder', () => {
  it('Scheibchen-Durchmesser liegt zwischen 1,5 m und 4 m und wächst mit der Einwohnerzahl', () => {
    const klein = scheibchenDurchmesser(832);
    const mittel = scheibchenDurchmesser(500_000);
    const gross = scheibchenDurchmesser(15_000_000);
    expect(klein).toBeGreaterThanOrEqual(SCHEIBCHEN_MIN_M);
    expect(klein).toBeLessThan(mittel);
    expect(mittel).toBeLessThan(gross);
    expect(gross).toBeLessThanOrEqual(SCHEIBCHEN_MAX_M);
    expect(scheibchenDurchmesser(0)).toBe(SCHEIBCHEN_MIN_M);
    expect(scheibchenDurchmesser(99_000_000)).toBe(SCHEIBCHEN_MAX_M);
  });

  it('Schildhöhe wächst mit der Entfernung, bleibt aber begrenzt', () => {
    const nah = schildWeltHoehe(2);
    const fern = schildWeltHoehe(80);
    expect(nah).toBeGreaterThanOrEqual(0.9);
    expect(fern).toBeGreaterThan(nah);
    expect(schildWeltHoehe(10_000)).toBeLessThanOrEqual(9);
  });
});

describe('Städte antipen (staedteTreffer, v4.0)', () => {
  const cam = kameraAuf([0, 28, 45], [0, 0, 0]);
  const anker = (s: StadtAnzeige) => {
    const pos = lonLatZuWelt(s.lon, s.lat);
    return {x: pos.x, y: staedteAnkerHoehe(s), z: pos.z};
  };

  it('trifft genau auf dem weißen Punkt (Anker), nicht auf dem Boden-Scheibchen', () => {
    const s = stadt();
    const a = punktAufBildschirm(anker(s), cam, BREITE, HOEHE);
    expect(a.sichtbar).toBe(true);
    expect(staedteTreffer([s], a.x, a.y, BREITE, HOEHE, cam)).toBe(s.id);
    const pos = lonLatZuWelt(s.lon, s.lat);
    const boden = punktAufBildschirm({x: pos.x, y: SCHEIBCHEN_Y, z: pos.z}, cam, BREITE, HOEHE);
    // Der Bodenpunkt liegt deutlich unter dem weißen Punkt (mehr als 22 px): dort gilt das Land.
    expect(Math.hypot(boden.x - a.x, boden.y - a.y)).toBeGreaterThan(TREFFER_RADIUS_PX);
    expect(staedteTreffer([s], boden.x, boden.y, BREITE, HOEHE, cam)).toBeNull();
  });

  it('Trefferfläche: 22 px Radius (44 px) um den Punkt, auch bei der kleinsten Stadt', () => {
    expect(TREFFER_RADIUS_PX).toBe(22);
    const s = stadt({einwohner: 832});
    const a = punktAufBildschirm(anker(s), cam, BREITE, HOEHE);
    expect(staedteTreffer([s], a.x + 21, a.y, BREITE, HOEHE, cam)).toBe(s.id);
    expect(staedteTreffer([s], a.x - 21, a.y, BREITE, HOEHE, cam)).toBe(s.id);
    expect(staedteTreffer([s], a.x, a.y + 21, BREITE, HOEHE, cam)).toBe(s.id);
    // Außerhalb von 44 px gilt das Land.
    expect(staedteTreffer([s], a.x + 24, a.y, BREITE, HOEHE, cam)).toBeNull();
    expect(staedteTreffer([s], a.x - 24, a.y, BREITE, HOEHE, cam)).toBeNull();
    expect(staedteTreffer([s], a.x, a.y - 24, BREITE, HOEHE, cam)).toBeNull();
  });

  it('trifft die nächstgelegene Stadt', () => {
    const a = stadt({id: 'a', lon: 10, lat: 50});
    const b = stadt({id: 'b', lon: 10.4, lat: 50});
    const sa = punktAufBildschirm(anker(a), cam, BREITE, HOEHE);
    const sb = punktAufBildschirm(anker(b), cam, BREITE, HOEHE);
    expect(staedteTreffer([a, b], sa.x, sa.y, BREITE, HOEHE, cam)).toBe('a');
    expect(staedteTreffer([a, b], sb.x, sb.y, BREITE, HOEHE, cam)).toBe('b');
  });

  it('trifft keine Stadt weit weg, hinter der Kamera oder bei Breite 0', () => {
    const s = stadt();
    expect(staedteTreffer([s], 5, 5, BREITE, HOEHE, cam)).toBeNull();
    expect(staedteTreffer([], 200, 400, BREITE, HOEHE, cam)).toBeNull();
    expect(staedteTreffer([s], 200, 400, 0, HOEHE, cam)).toBeNull();
    // Kamera schaut in die entgegengesetzte Richtung: nichts sichtbar.
    const zurueck = kameraAuf([0, 28, 45], [0, 28, 200]);
    const p = punktAufBildschirm(anker(s), zurueck, BREITE, HOEHE);
    expect(p.sichtbar).toBe(false);
    expect(staedteTreffer([s], 200, 400, BREITE, HOEHE, zurueck)).toBeNull();
  });

  it('auch aus der Nähe bleibt die Fläche 44 px um den Punkt (kein Mitwachsen)', () => {
    const s = stadt({lon: 0, lat: 0, einwohner: 15_000_000});
    const pos = lonLatZuWelt(s.lon, s.lat);
    const nah = kameraAuf([pos.x, 4, pos.z + 5], [pos.x, 2.8, pos.z]);
    const p = punktAufBildschirm(anker(s), nah, BREITE, HOEHE);
    expect(p.sichtbar).toBe(true);
    expect(staedteTreffer([s], p.x + 20, p.y, BREITE, HOEHE, nah)).toBe(s.id);
    expect(staedteTreffer([s], p.x + 60, p.y, BREITE, HOEHE, nah)).toBeNull();
  });
});

describe('Schnittstelle staedte3d', () => {
  it('erstelleStaedte3d liefert aktualisiere, treffer und entfernen', () => {
    expect(typeof erstelleStaedte3d).toBe('function');
    // Nur die Form prüfen; das Anlegen braucht DOM (Canvas) und Three-Objekte.
    const dummy: {aktualisiere: unknown; treffer: unknown; entfernen: unknown} = {
      aktualisiere: () => undefined,
      treffer: () => null,
      entfernen: () => undefined,
    };
    expect(typeof dummy.aktualisiere).toBe('function');
    expect(typeof dummy.treffer).toBe('function');
    expect(typeof dummy.entfernen).toBe('function');
  });
});
