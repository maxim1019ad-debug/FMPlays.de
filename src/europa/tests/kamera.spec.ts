import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {
  KAMERA_ABSTAND_HOCH,
  KAMERA_ABSTAND_QUER,
  KAMERA_BILD_HOCH_ANTEIL,
  KAMERA_BILD_RECHTS_ANTEIL,
  bildVersatzPixel,
  KAMERA_EMPFINDLICHKEIT_HOCH,
  KAMERA_EMPFINDLICHKEIT_QUER,
  KAMERA_FOV_HOCH,
  KAMERA_FOV_QUER,
  KAMERA_GRAD_PRO_PX_HOCH,
  KAMERA_GRAD_PRO_PX_QUER,
  KAMERA_MAX_ABSTAND,
  KAMERA_MIN_ABSTAND,
  KAMERA_START_NEIGUNG,
  SCHULTER_HOCH,
  SCHULTER_RECHTS,
  KAMERA_MAX_AUSWEICH_HOEHE,
  KAMERA_MINDEST_ABSTAND,
  begrenzeAbstand,
  begrenzeKameraPosition,
  begrenzeNeigung,
  dreheKamera,
  folgePunkt,
  halteMindestAbstand,
  kameraPosition,
  kameraZiel,
  standardAbstand,
  standardFov,
  standardNeigung,
  zoomMitRad,
} from '../world/kamera';

describe('Kamera dritte Person (nah an der Figur)', () => {
  it('Querformat: 70 Grad Blickwinkel und 8,0 m Abstand (v5.7: tiefer und flacher, Figur links unten)', () => {
    expect(KAMERA_FOV_QUER).toBe(70);
    expect(KAMERA_ABSTAND_QUER).toBe(8.0);
    expect(standardFov(844, 390)).toBe(70);
    expect(standardAbstand(844, 390, true)).toBe(8.0);
    const ziel = kameraZiel({x: 10, y: 0, z: -5});
    const pos = kameraPosition(ziel, {yaw: 0, neigung: KAMERA_START_NEIGUNG, abstand: 5});
    // yaw = 0: Kamera steht im Süden (+z) hinter der Figur, 5 m schräg über dem Blickziel.
    const waagerecht = pos.z - ziel.z;
    const hoehe = pos.y - ziel.y;
    expect(Math.hypot(waagerecht, hoehe)).toBeCloseTo(5, 2);
    expect(pos.x).toBeCloseTo(ziel.x, 6);
    expect(hoehe / waagerecht).toBeCloseTo(Math.tan(KAMERA_START_NEIGUNG), 2);
  });

  it('Hochformat: 80 bis 85 Grad Blickwinkel und 6,5 bis 8 m Abstand (v5.7: flacher Blick)', () => {
    expect(KAMERA_FOV_HOCH).toBeGreaterThanOrEqual(80);
    expect(KAMERA_FOV_HOCH).toBeLessThanOrEqual(85);
    expect(KAMERA_ABSTAND_HOCH).toBeGreaterThanOrEqual(6.5);
    expect(KAMERA_ABSTAND_HOCH).toBeLessThanOrEqual(8);
    expect(standardFov(390, 844)).toBe(KAMERA_FOV_HOCH);
    expect(standardAbstand(390, 844, true)).toBe(KAMERA_ABSTAND_HOCH);
    expect(standardNeigung(390, 844, true)).toBe(KAMERA_START_NEIGUNG);
    // v5.11: Blick 29° nach unten – Horizont bei rund einem Drittel von oben.
    expect((KAMERA_START_NEIGUNG * 180) / Math.PI).toBeCloseTo(29, 6);
    const ziel = {x: 0, y: 0, z: 0};
    const pos = kameraPosition(ziel, {yaw: 0, neigung: KAMERA_START_NEIGUNG, abstand: KAMERA_ABSTAND_HOCH});
    // v5.11: bei 29° Neigung liegt die Kamera über dem Blickziel (1,6 m über den Füßen) rund 5,1 m hoch.
    expect(pos.y).toBeGreaterThan(3.2);
    expect(pos.y).toBeLessThan(3.8);
    expect(pos.y + 1.6).toBeGreaterThan(4.8);
    expect(pos.z).toBeGreaterThan(5.5);
  });

  it('v5.11: Horizont liegt bei rund einem Drittel von oben (Querformat)', () => {
    const h = 720;
    const fov = (KAMERA_FOV_QUER * Math.PI) / 180;
    const neigung = KAMERA_START_NEIGUNG;
    const anteil = 0.5 - Math.tan(neigung) / (2 * Math.tan(fov / 2)) + KAMERA_BILD_HOCH_ANTEIL;
    expect(anteil).toBeGreaterThanOrEqual(0.3);
    expect(anteil).toBeLessThanOrEqual(0.36);
    expect(anteil * h).toBeGreaterThan(0.3 * h - 1);
    expect(anteil * h).toBeLessThan(0.36 * h + 1);
  });

  it('v5.11: Figur steht 32 % links und 24 % unter der Bildmitte (Bildversatz)', () => {
    expect(KAMERA_BILD_RECHTS_ANTEIL).toBe(0.32);
    expect(KAMERA_BILD_HOCH_ANTEIL).toBe(0.24);
    const quer = bildVersatzPixel(1024, 680);
    expect(quer.x).toBeCloseTo(327.68, 6);
    expect(quer.y).toBeCloseTo(-163.2, 6);
    const hoch = bildVersatzPixel(390, 844);
    expect(hoch.x).toBeCloseTo(124.8, 6);
    expect(hoch.y).toBeCloseTo(-202.56, 6);
    // In der echten Projektion landet die Figur 32 % links und 24 % unter der Bildmitte.
    const w = 1024;
    const h = 680;
    const cam = new THREE.PerspectiveCamera(KAMERA_FOV_QUER, w / h, 0.08, 400);
    cam.position.set(0, 5.8, 6.1);
    cam.lookAt(0, 1.6, 0);
    cam.updateMatrixWorld();
    const versatz = bildVersatzPixel(w, h);
    cam.setViewOffset(w, h, versatz.x, versatz.y, w, h);
    const ndc = new THREE.Vector3(0, 1.6, 0).project(cam);
    // NDC -0,64 = 32 % links von der Mitte, NDC -0,48 = 24 % unter der Mitte.
    expect(ndc.x).toBeCloseTo(-0.64, 5);
    expect(ndc.y).toBeCloseTo(-0.48, 5);
    // Ohne Bildversatz steht die Figur genau in der Bildmitte.
    cam.clearViewOffset();
    const mitte = new THREE.Vector3(0, 1.6, 0).project(cam);
    expect(mitte.x).toBeCloseTo(0, 5);
    expect(mitte.y).toBeCloseTo(0, 5);
  });

  it('Schulterblick: 0,5 m rechts und 0,35 m hoch, abschaltbar', () => {
    expect(SCHULTER_RECHTS).toBe(0.5);
    expect(SCHULTER_HOCH).toBe(0.35);
    const ziel = {x: 0, y: 0, z: 0};
    // Kameraposition zum selben Blickziel: Schulterblick verschiebt sie 0,5 m rechts und 0,35 m hoch.
    const ohne = kameraPosition(ziel, {yaw: 0, neigung: KAMERA_START_NEIGUNG, abstand: 5, schulter: false});
    const mit = kameraPosition(ziel, {yaw: 0, neigung: KAMERA_START_NEIGUNG, abstand: 5, schulter: true});
    // yaw = 0: rechts ist +x.
    expect(mit.x - ohne.x).toBeCloseTo(0.5, 6);
    expect(mit.y - ohne.y).toBeCloseTo(0.35, 6);
    expect(mit.z - ohne.z).toBeCloseTo(0, 6);
    // Das Blickziel wandert ebenfalls 0,5 m nach rechts, die Figur steht links im Bild.
    const blickMit = kameraZiel(ziel, {yaw: 0, schulter: true});
    expect(blickMit.x - ziel.x).toBeCloseTo(0.5, 6);
    expect(kameraZiel(ziel, {yaw: 0, schulter: false})).toEqual({x: 0, y: ziel.y + 1.6, z: 0});
  });

  it('rechts wischen dreht 0,45 Grad pro Pixel quer, 0,34 Grad hoch/runter', () => {
    expect(KAMERA_GRAD_PRO_PX_QUER).toBe(0.45);
    expect(KAMERA_GRAD_PRO_PX_HOCH).toBe(0.34);
    expect(KAMERA_EMPFINDLICHKEIT_QUER).toBeCloseTo((0.45 * Math.PI) / 180, 9);
    expect(KAMERA_EMPFINDLICHKEIT_HOCH).toBeCloseTo((0.34 * Math.PI) / 180, 9);
    const start = {yaw: 0, neigung: 0.2, abstand: 5};
    const gedreht = dreheKamera(start, 100, 0);
    expect(((start.yaw - gedreht.yaw) * 180) / Math.PI).toBeCloseTo(45, 6);
    const hoch = dreheKamera(start, 0, 100);
    expect(((hoch.neigung - start.neigung) * 180) / Math.PI).toBeCloseTo(34, 6);
    expect(dreheKamera(start, 0, -100000).neigung).toBe(begrenzeNeigung(-100000));
    expect(dreheKamera(start, 0, 100000).neigung).toBe(begrenzeNeigung(100000));
    expect(begrenzeNeigung(Number.NaN)).toBe(KAMERA_START_NEIGUNG);
  });

  it('zoomt per Mausrad nur zwischen 3,2 und 12 m', () => {
    let d = KAMERA_ABSTAND_QUER;
    for (let i = 0; i < 100; i++) d = zoomMitRad(d, 120);
    expect(d).toBe(KAMERA_MAX_ABSTAND);
    for (let i = 0; i < 100; i++) d = zoomMitRad(d, -120);
    expect(d).toBe(KAMERA_MIN_ABSTAND);
    expect(begrenzeAbstand(0.1)).toBe(KAMERA_MIN_ABSTAND);
    expect(begrenzeAbstand(99)).toBe(KAMERA_MAX_ABSTAND);
    expect(begrenzeAbstand(5)).toBe(5);
    expect(zoomMitRad(5, 0)).toBe(5);
  });

  it('die Kameraposition bleibt über dem Boden', () => {
    const ziel = kameraZiel({x: 0, y: 0, z: 0});
    const pos = kameraPosition(ziel, {yaw: 1, neigung: -0.2, abstand: 8});
    expect(pos.y).toBeGreaterThanOrEqual(0.35);
  });

  it('zieht sanft hinterher und erreicht das Ziel', () => {
    const start = {x: 0, y: 0, z: 0};
    const ziel = {x: 10, y: 0, z: 0};
    const eins = folgePunkt(start, ziel, 1 / 60);
    expect(eins.x).toBeGreaterThan(0);
    expect(eins.x).toBeLessThan(10);
    let p = start;
    for (let i = 0; i < 240; i++) p = folgePunkt(p, ziel, 1 / 60);
    expect(p.x).toBeCloseTo(10, 3);
  });

  it('weicht Hindernissen nach oben aus und hält Mindestabstand 3,2 m (v4.0)', () => {
    const ziel = {x: 0, y: 1, z: 0};
    const pos = {x: 0, y: 2, z: 5};
    // Wand zwischen Figur und Kamera bei z = 2.
    const wand = [{x: 0, z: 2, r: 1.2, h: 6}];
    const frei = begrenzeKameraPosition(ziel, pos, wand);
    // Waagerechter Abstand bleibt: die Kamera weicht nach oben aus statt näher zu rücken.
    expect(frei.z).toBeCloseTo(5, 6);
    expect(frei.x).toBeCloseTo(0, 6);
    // Sichtlinie vom Ziel über die Wand (dort bei 40 % der Strecke) liegt über der Wand.
    const sichtUeberWand = ziel.y + (frei.y - ziel.y) * 0.4;
    expect(sichtUeberWand).toBeGreaterThanOrEqual(wand[0].h + 0.35 - 1e-6);
    expect(frei.y).toBeLessThanOrEqual(ziel.y + KAMERA_MAX_AUSWEICH_HOEHE + 1e-6);
    // Sehr hohe Wand: Deckel greift, Kamera steigt höchstens KAMERA_MAX_AUSWEICH_HOEHE über das Ziel.
    const hoch = begrenzeKameraPosition(ziel, pos, [{x: 0, z: 2, r: 1.2, h: 30}]);
    expect(hoch.y).toBeCloseTo(ziel.y + KAMERA_MAX_AUSWEICH_HOEHE, 6);
    expect(hoch.z).toBeCloseTo(5, 6);
    // Ohne Hindernis bleibt die Kamera unverändert.
    const ohne = begrenzeKameraPosition(ziel, pos, []);
    expect(ohne).toEqual(pos);
    // Mindestabstand 3,2 m.
    expect(KAMERA_MINDEST_ABSTAND).toBe(3.2);
    const nah = halteMindestAbstand(ziel, {x: 0, y: 1, z: 0.2});
    expect(Math.hypot(nah.x - ziel.x, nah.y - ziel.y, nah.z - ziel.z)).toBeCloseTo(3.2, 6);
  });
});
