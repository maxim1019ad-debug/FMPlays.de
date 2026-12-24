import {describe, expect, it} from 'vitest';
import {JOYSTICK_RADIUS, JOYSTICK_TOTZONE, istJoystickZone, joystickVektor, joystickWinkelGrad, kameraZugDelta} from '../world/eingabe';

describe('Joystick', () => {
  it('bleibt in der Totzone still', () => {
    const w = joystickVektor(2, -3);
    expect(w.x).toBe(0);
    expect(w.y).toBe(0);
    expect(w.laenge).toBe(0);
  });

  it('oben ist vorwärts, rechts ist rechts', () => {
    const oben = joystickVektor(0, -JOYSTICK_RADIUS);
    expect(oben.y).toBeCloseTo(1, 6);
    expect(oben.x).toBeCloseTo(0, 6);
    expect(oben.laenge).toBeCloseTo(1, 6);

    const rechts = joystickVektor(JOYSTICK_RADIUS, 0);
    expect(rechts.x).toBeCloseTo(1, 6);
    expect(rechts.y).toBeCloseTo(0, 6);
  });

  it('begrenzt die Länge auf 1, auch wenn der Finger weit weg ist', () => {
    const w = joystickVektor(500, 500);
    expect(w.laenge).toBeCloseTo(1, 6);
    expect(Math.hypot(w.x, w.y)).toBeCloseTo(1, 6);
    expect(w.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(w.y).toBeCloseTo(-Math.SQRT1_2, 6);
  });

  it('läuft weich an: kleine Auslenkung ergibt kleinen Wert', () => {
    const klein = joystickVektor(0, -JOYSTICK_RADIUS * (JOYSTICK_TOTZONE + 0.05));
    expect(klein.laenge).toBeGreaterThan(0);
    expect(klein.laenge).toBeLessThan(0.2);
    expect(klein.y).toBeGreaterThan(0);
  });

  it('Winkel: 0° oben, 90° rechts, 180° unten', () => {
    expect(joystickWinkelGrad(joystickVektor(0, -JOYSTICK_RADIUS))).toBeCloseTo(0, 5);
    expect(joystickWinkelGrad(joystickVektor(JOYSTICK_RADIUS, 0))).toBeCloseTo(90, 5);
    expect(Math.abs(joystickWinkelGrad(joystickVektor(0, JOYSTICK_RADIUS)))).toBeCloseTo(180, 5);
    expect(joystickWinkelGrad({x: 0, y: 0, laenge: 0})).toBe(0);
  });

  it('Joystick-Zone: links unten am Handy, nicht rechts und nicht oben', () => {
    // Hochformat 390 x 844: links unten frei, rechts und oben Kamera.
    expect(istJoystickZone(80, 700, 390, 844)).toBe(true);
    expect(istJoystickZone(160, 420, 390, 844)).toBe(true);
    expect(istJoystickZone(280, 700, 390, 844)).toBe(false);
    expect(istJoystickZone(80, 200, 390, 844)).toBe(false);
    // Querformat 844 x 390: linke untere Ecke ja, rechte Hälfte nein.
    expect(istJoystickZone(90, 330, 844, 390)).toBe(true);
    expect(istJoystickZone(500, 330, 844, 390)).toBe(false);
    expect(istJoystickZone(90, 90, 844, 390)).toBe(false);
    expect(istJoystickZone(Number.NaN, 300, 390, 844)).toBe(false);
    expect(istJoystickZone(10, 10, 0, 0)).toBe(false);
  });
});

describe('Kamera-Zug mit Maus (v6.9)', () => {
  it('ohne Zeiger-Sperre zaehlt der Unterschied der Zeigerposition', () => {
    expect(kameraZugDelta(false, {x: 50, y: 50}, {x: 4, y: -2})).toEqual({dx: 4, dy: -2});
  });

  it('mit Zeiger-Sperre zaehlt die relative Mausbewegung (auch wenn die Position stehen bleibt)', () => {
    // Gesperrter Zeiger: clientX/clientY bleiben gleich, movementX/Y liefern die Drehung.
    expect(kameraZugDelta(true, {x: 12, y: -3}, {x: 0, y: 0})).toEqual({dx: 12, dy: -3});
    expect(kameraZugDelta(true, {x: -30, y: 8}, {x: 0, y: 0})).toEqual({dx: -30, dy: 8});
  });

  it('fehlende oder kaputte Relativwerte ergeben keine Drehung', () => {
    expect(kameraZugDelta(true, {x: Number.NaN, y: Number.POSITIVE_INFINITY}, {x: 0, y: 0})).toEqual({dx: 0, dy: 0});
  });
});
