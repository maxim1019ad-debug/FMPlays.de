import {describe, expect, it} from 'vitest';
import {
  ABBREMSUNG,
  BESCHLEUNIGUNG,
  DREH_TEMPO,
  FIGUR_HOEHE,
  FIGUR_RADIUS,
  HAENGE_GRAD,
  KAPSEL_HALBHOEHE,
  LAUF_TEMPO,
  SCHWERKRAFT,
  SPRUNG_HOEHE,
  START_ZEIT,
  STOPP_ZEIT,
  STUFEN_HOEHE,
  beschleunigeGeschwindigkeit,
  maximaleSprunghoehe,
  naechsterBlickYaw,
  richtungAusEingabe,
  sprungGeschwindigkeit,
} from '../world/bewegung';

describe('Bewegung relativ zur Kamera', () => {
  it('vorwärts läuft dorthin, wohin die Kamera schaut', () => {
    const n = richtungAusEingabe({vor: 1, rechts: 0}, 0);
    expect(n.x).toBeCloseTo(0, 6);
    expect(n.z).toBeCloseTo(-1, 6);
    const w = richtungAusEingabe({vor: 1, rechts: 0}, Math.PI / 2);
    expect(w.x).toBeCloseTo(-1, 6);
    expect(w.z).toBeCloseTo(0, 6);
    const s = richtungAusEingabe({vor: 1, rechts: 0}, Math.PI);
    expect(s.x).toBeCloseTo(0, 6);
    expect(s.z).toBeCloseTo(1, 6);
  });

  it('rechts läuft quer zur Blickrichtung und Diagonalen sind nicht schneller', () => {
    const r = richtungAusEingabe({vor: 0, rechts: 1}, 0);
    expect(r.x).toBeCloseTo(1, 6);
    expect(r.z).toBeCloseTo(0, 6);
    const d = richtungAusEingabe({vor: 1, rechts: 1}, 0);
    expect(Math.hypot(d.x, d.z)).toBeCloseTo(1, 6);
  });
});

describe('Tempo, Anfahren, Stoppen, Drehen', () => {
  it('läuft 5,0 bis 5,6 m/s', () => {
    expect(LAUF_TEMPO).toBeGreaterThanOrEqual(5.0);
    expect(LAUF_TEMPO).toBeLessThanOrEqual(5.6);
    expect(LAUF_TEMPO).toBe(5.4);
  });

  it('startet in 0,15 bis 0,20 s auf volles Tempo', () => {
    expect(START_ZEIT).toBeGreaterThanOrEqual(0.15);
    expect(START_ZEIT).toBeLessThanOrEqual(0.2);
    expect(BESCHLEUNIGUNG).toBeCloseTo(LAUF_TEMPO / START_ZEIT, 6);
    // Nach 0,18 s ist volles Tempo erreicht.
    let v = {x: 0, z: 0};
    const ziel = {x: LAUF_TEMPO, z: 0};
    for (let i = 0; i < 11; i++) v = beschleunigeGeschwindigkeit(v, ziel, 0.18 / 11);
    expect(v.x).toBeCloseTo(LAUF_TEMPO, 3);
    // Nach 0,10 s noch nicht ganz.
    let halb = {x: 0, z: 0};
    for (let i = 0; i < 6; i++) halb = beschleunigeGeschwindigkeit(halb, ziel, 0.10 / 6);
    expect(halb.x).toBeLessThan(LAUF_TEMPO * 0.7);
  });

  it('stoppt in 0,30 bis 0,40 s', () => {
    expect(STOPP_ZEIT).toBeGreaterThanOrEqual(0.3);
    expect(STOPP_ZEIT).toBeLessThanOrEqual(0.4);
    expect(ABBREMSUNG).toBeCloseTo(LAUF_TEMPO / STOPP_ZEIT, 6);
    let v = {x: LAUF_TEMPO, z: 0};
    for (let i = 0; i < 9; i++) v = beschleunigeGeschwindigkeit(v, {x: 0, z: 0}, 0.35 / 9);
    expect(Math.hypot(v.x, v.z)).toBeCloseTo(0, 3);
    let v2 = {x: LAUF_TEMPO, z: 0};
    for (let i = 0; i < 5; i++) v2 = beschleunigeGeschwindigkeit(v2, {x: 0, z: 0}, 0.25 / 5);
    expect(v2.x).toBeGreaterThan(1);
  });

  it('dreht mit 10 rad/s', () => {
    expect(DREH_TEMPO).toBe(10);
    // In 0,1 s sind höchstens 1 rad Drehung drin.
    const nach = naechsterBlickYaw(0, Math.PI, 0.1);
    expect(nach).toBeCloseTo(1, 6);
    const fast = naechsterBlickYaw(0, 0.4, 0.1);
    expect(fast).toBeCloseTo(0.4, 6);
    // Kürzester Weg über die Nahtstelle pi -> -pi.
    const naht = naechsterBlickYaw(3.0, -3.0, 0.01);
    expect(naht).toBeCloseTo(3.1, 6);
  });
});

describe('Springen und Figurmaße', () => {
  it('springt niedrig mit Schwerkraft 24', () => {
    expect(SCHWERKRAFT).toBe(24);
    const v0 = sprungGeschwindigkeit();
    expect(v0).toBeCloseTo(Math.sqrt(2 * SCHWERKRAFT * SPRUNG_HOEHE), 6);
    expect(maximaleSprunghoehe(v0)).toBeCloseTo(SPRUNG_HOEHE, 6);
    expect(SPRUNG_HOEHE).toBeGreaterThan(0.5);
    expect(SPRUNG_HOEHE).toBeLessThan(1.6);
  });

  it('Figur 1,8 m hoch, Kapsel passt dazu, Stufen bis 0,30 m, Hänge bis 45 Grad', () => {
    expect(FIGUR_HOEHE).toBe(1.8);
    expect(2 * (KAPSEL_HALBHOEHE + FIGUR_RADIUS)).toBeCloseTo(FIGUR_HOEHE, 6);
    expect(FIGUR_RADIUS).toBeGreaterThan(0.2);
    expect(FIGUR_RADIUS).toBeLessThan(0.5);
    expect(STUFEN_HOEHE).toBe(0.3);
    expect(HAENGE_GRAD).toBe(45);
  });
});
