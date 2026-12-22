import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {lonLatZuWelt} from '../world/welt';
import {bodenPunktAusBildschirm, landBeiWeltPunkt, landUnterBildschirm} from '../world/landtreffer';

const BREITE = 390;
const HOEHE = 844;

/** Kamera senkrecht von oben (Norden = -z ist oben im Bild), Seitenverhältnis = Bildschirm. */
function kameraSenkrecht(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(50, BREITE / HOEHE, 0.1, 4000);
  cam.position.set(0, 1200, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

function aufBildschirm(x: number, z: number, cam: THREE.Camera): {x: number; y: number} {
  const v = new THREE.Vector3(x, 0, z).project(cam);
  return {x: (v.x * 0.5 + 0.5) * BREITE, y: (-v.y * 0.5 + 0.5) * HOEHE};
}

describe('Land-Plattformen antippen (3D)', () => {
  it('rechnet Bildschirmmitte auf den Bodenpunkt unter der Kamera', () => {
    const cam = kameraSenkrecht();
    const punkt = bodenPunktAusBildschirm(BREITE / 2, HOEHE / 2, BREITE, HOEHE, cam);
    expect(punkt).not.toBeNull();
    expect(punkt!.x).toBeCloseTo(0, 1);
    expect(punkt!.z).toBeCloseTo(0, 1);
    // Blick nach oben (Himmel) trifft keinen Boden.
    const oben = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    oben.position.set(0, 10, 0);
    oben.lookAt(0, 20, 10);
    oben.updateMatrixWorld();
    expect(bodenPunktAusBildschirm(50, 50, 100, 100, oben)).toBeNull();
  });

  it('Weltpunkt in Deutschland ergibt DE, mitten im Atlantik nichts', () => {
    const berlin = lonLatZuWelt(13.405, 52.52);
    expect(landBeiWeltPunkt(berlin.x, berlin.z)).toBe('DE');
    const atlantik = lonLatZuWelt(-20, 40);
    expect(landBeiWeltPunkt(atlantik.x, atlantik.z)).toBeNull();
  });

  it('Bildschirmpunkt über Berlin trifft die deutsche Plattform', () => {
    const cam = kameraSenkrecht();
    const berlin = lonLatZuWelt(13.405, 52.52);
    const px = aufBildschirm(berlin.x, berlin.z, cam);
    expect(landUnterBildschirm(px.x, px.y, BREITE, HOEHE, cam)).toBe('DE');
  });

  it('am Handy großzügig: knapp vor der Küste im Wasser zählt das Land daneben', () => {
    // Kamera tiefer (60 m), damit 30 px etwa 2 m auf der Karte entsprechen.
    const cam = new THREE.PerspectiveCamera(50, BREITE / HOEHE, 0.1, 4000);
    const mitte = lonLatZuWelt(13.405, 54.0);
    cam.position.set(mitte.x, 60, mitte.z);
    cam.up.set(0, 0, -1);
    cam.lookAt(mitte.x, 0, mitte.z);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    // Wasserpunkt vor der Küste bei Greifswald (54,17° N, 13,405° O).
    const wasserWelt = lonLatZuWelt(13.405, 54.17);
    const wasser = aufBildschirm(wasserWelt.x, wasserWelt.z, cam);
    // Ohne Radius kein Land (echter Wasserpunkt) ...
    expect(landUnterBildschirm(wasser.x, wasser.y, BREITE, HOEHE, cam, 0)).toBeNull();
    // ... mit Finger-Radius (30 px) wird die Küste (Deutschland) daneben gefunden.
    expect(landUnterBildschirm(wasser.x, wasser.y, BREITE, HOEHE, cam, 30)).not.toBeNull();
  });
});
