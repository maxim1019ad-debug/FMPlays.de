import {describe, expect, it} from 'vitest';
import {
  KAMERA_ABSTAND,
  KAMERA_ABSTAND_HOCH,
  KAMERA_ABSTAND_QUER,
  KAMERA_MAX_ABSTAND,
  KAMERA_MIN_ABSTAND,
  KAMERA_START_NEIGUNG,
  KAMERA_START_NEIGUNG_HOCH,
  begrenzeAbstand,
  begrenzeNeigung,
  dreheKamera,
  folgePunkt,
  KAMERA_VORLAUF_HOCH,
  kameraPosition,
  kameraZiel,
  kameraZielVorlauf,
  standardAbstand,
  standardNeigung,
  zoomMitRad,
} from '../world/kamera';

describe('Kamera dritte Person (schräg von oben)', () => {
  it('steht standardmäßig 24 m entfernt und blickt 44 Grad nach unten', () => {
    const figur = {x: 10, y: 0, z: -5};
    const ziel = kameraZiel(figur);
    const pos = kameraPosition(ziel, {yaw: 0, neigung: KAMERA_START_NEIGUNG, abstand: KAMERA_ABSTAND});
    // yaw = 0: Kamera schaut nach Norden, steht also im Süden (+z) hinter der Figur.
    const waagerecht = pos.z - figur.z;
    const hoehe = pos.y - ziel.y;
    expect(Math.hypot(waagerecht, hoehe)).toBeCloseTo(KAMERA_ABSTAND, 1);
    expect(pos.x).toBeCloseTo(figur.x, 6);
    // Neigung 44 Grad: Höhe / waagerechter Abstand = tan(44°).
    expect(hoehe / waagerecht).toBeCloseTo(Math.tan(KAMERA_START_NEIGUNG), 2);
    expect(KAMERA_START_NEIGUNG).toBeCloseTo((44 * Math.PI) / 180, 6);
  });

  it('wählt Abstand und Neigung je Gerät: PC 24 m/44°, Handy quer 28 m/44°, Handy hoch 24 m/52°', () => {
    expect(standardAbstand(1280, 720, false)).toBe(24);
    expect(standardAbstand(844, 390, true)).toBe(KAMERA_ABSTAND_QUER);
    expect(standardAbstand(390, 844, true)).toBe(KAMERA_ABSTAND_HOCH);
    expect(standardAbstand(844, 390, true)).toBe(28);
    expect(standardAbstand(390, 844, true)).toBe(24);
    // Hochformat: Abstand 22 bis 26 m, Neigung 50 bis 55 Grad.
    expect(KAMERA_ABSTAND_HOCH).toBeGreaterThanOrEqual(22);
    expect(KAMERA_ABSTAND_HOCH).toBeLessThanOrEqual(26);
    expect((KAMERA_START_NEIGUNG_HOCH * 180) / Math.PI).toBeGreaterThanOrEqual(50);
    expect((KAMERA_START_NEIGUNG_HOCH * 180) / Math.PI).toBeLessThanOrEqual(55);
    expect(standardNeigung(1280, 720, false)).toBe(KAMERA_START_NEIGUNG);
    expect(standardNeigung(844, 390, true)).toBe(KAMERA_START_NEIGUNG);
    expect(standardNeigung(390, 844, true)).toBe(KAMERA_START_NEIGUNG_HOCH);
  });

  it('Hochformat: Blickziel liegt mit Vorlauf vor der Figur in Blickrichtung', () => {
    const ziel = kameraZiel({x: 10, y: 0, z: -5});
    const mit = kameraZielVorlauf(ziel, 0, KAMERA_VORLAUF_HOCH);
    // yaw = 0: Kamera blickt nach Norden (-z), also liegt das Ziel nördlich der Figur.
    expect(mit.z).toBeCloseTo(ziel.z - KAMERA_VORLAUF_HOCH, 6);
    expect(mit.x).toBeCloseTo(ziel.x, 6);
    expect(KAMERA_VORLAUF_HOCH).toBeGreaterThan(0);
    expect(KAMERA_VORLAUF_HOCH).toBeLessThanOrEqual(5);
  });

  it('zoomt per Mausrad zwischen 15 und 48 m', () => {
    let d = KAMERA_ABSTAND;
    for (let i = 0; i < 100; i++) d = zoomMitRad(d, 120);
    expect(d).toBe(KAMERA_MAX_ABSTAND);
    for (let i = 0; i < 100; i++) d = zoomMitRad(d, -120);
    expect(d).toBe(KAMERA_MIN_ABSTAND);
    expect(KAMERA_MIN_ABSTAND).toBe(15);
    expect(KAMERA_MAX_ABSTAND).toBe(48);
    expect(begrenzeAbstand(0.1)).toBe(15);
    expect(begrenzeAbstand(99)).toBe(48);
    expect(begrenzeAbstand(30)).toBe(30);
    expect(zoomMitRad(24, 0)).toBe(24);
  });

  it('dreht beim Ziehen und begrenzt die Neigung', () => {
    const start = {yaw: 0, neigung: 0.7, abstand: 24};
    const rechts = dreheKamera(start, 100, 0);
    expect(rechts.yaw).toBeLessThan(0);
    const runter = dreheKamera(start, 0, 100);
    expect(runter.neigung).toBeGreaterThan(start.neigung);
    const hoch = dreheKamera(start, 0, -100000);
    expect(hoch.neigung).toBeGreaterThanOrEqual(0.35);
    const tief = dreheKamera(start, 0, 100000);
    expect(tief.neigung).toBeLessThanOrEqual(1.3);
    expect(begrenzeNeigung(Number.NaN)).toBe(KAMERA_START_NEIGUNG);
  });

  it('die Kameraposition bleibt über dem Boden', () => {
    const ziel = kameraZiel({x: 0, y: 0, z: 0});
    const pos = kameraPosition(ziel, {yaw: 1, neigung: -0.25, abstand: 48});
    expect(pos.y).toBeGreaterThanOrEqual(0.5);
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
});
