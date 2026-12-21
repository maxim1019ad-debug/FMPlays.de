import {describe, expect, it} from 'vitest';
import {
  KAMERA_ABSTAND,
  KAMERA_MAX_ABSTAND,
  KAMERA_MIN_ABSTAND,
  KAMERA_START_NEIGUNG,
  begrenzeAbstand,
  begrenzeNeigung,
  dreheKamera,
  folgePunkt,
  kameraPosition,
  kameraZiel,
  zoomMitRad,
} from '../world/kamera';

describe('Kamera dritte Person', () => {
  it('steht standardmäßig etwa 4 m hinter und 2 m über der Figur', () => {
    const figur = {x: 10, y: 0, z: -5};
    const ziel = kameraZiel(figur);
    const pos = kameraPosition(ziel, {yaw: 0, neigung: KAMERA_START_NEIGUNG, abstand: KAMERA_ABSTAND});
    // yaw = 0: Kamera schaut nach Norden, steht also im Süden (+z) hinter der Figur.
    expect(pos.z - figur.z).toBeCloseTo(KAMERA_ABSTAND, 1);
    expect(pos.x).toBeCloseTo(figur.x, 6);
    expect(pos.y).toBeCloseTo(2.0, 1);
    // Blick leicht nach unten: Kamera ist höher als das Ziel.
    expect(pos.y).toBeGreaterThan(ziel.y);
  });

  it('zoomt per Mausrad zwischen 2 und 8 m', () => {
    let d = KAMERA_ABSTAND;
    for (let i = 0; i < 100; i++) d = zoomMitRad(d, 120);
    expect(d).toBe(KAMERA_MAX_ABSTAND);
    for (let i = 0; i < 100; i++) d = zoomMitRad(d, -120);
    expect(d).toBe(KAMERA_MIN_ABSTAND);
    expect(begrenzeAbstand(0.1)).toBe(2);
    expect(begrenzeAbstand(99)).toBe(8);
    expect(begrenzeAbstand(5)).toBe(5);
    expect(zoomMitRad(4, 0)).toBe(4);
  });

  it('dreht beim Ziehen und begrenzt die Neigung', () => {
    const start = {yaw: 0, neigung: 0, abstand: 4};
    const rechts = dreheKamera(start, 100, 0);
    expect(rechts.yaw).toBeLessThan(0);
    const runter = dreheKamera(start, 0, 100);
    expect(runter.neigung).toBeGreaterThan(0);
    const hoch = dreheKamera(start, 0, -100000);
    expect(hoch.neigung).toBeGreaterThanOrEqual(-0.25);
    const tief = dreheKamera(start, 0, 100000);
    expect(tief.neigung).toBeLessThanOrEqual(1.15);
    expect(begrenzeNeigung(Number.NaN)).toBe(KAMERA_START_NEIGUNG);
  });

  it('die Kameraposition bleibt über dem Boden', () => {
    const ziel = kameraZiel({x: 0, y: 0, z: 0});
    const pos = kameraPosition(ziel, {yaw: 1, neigung: -0.25, abstand: 8});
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
});
