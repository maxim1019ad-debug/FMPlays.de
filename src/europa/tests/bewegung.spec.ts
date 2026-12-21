import {describe, expect, it} from 'vitest';
import {
  FIGUR_RADIUS,
  LAUF_TEMPO,
  SCHWERKRAFT,
  SPRUNG_HOEHE,
  maximaleSprunghoehe,
  richtungAusEingabe,
  schrittBewegung,
  sprungGeschwindigkeit,
  traegendeHoehe,
  type Kasten,
  type Koerper,
} from '../world/bewegung';

const leer: Koerper = {x: 0, y: 0, z: 0, vy: 0, amBoden: true};

describe('Bewegung relativ zur Kamera', () => {
  it('vorwärts läuft dorthin, wohin die Kamera schaut', () => {
    // yaw = 0: Kamera schaut nach Norden (-z).
    const n = richtungAusEingabe({vor: 1, rechts: 0}, 0);
    expect(n.x).toBeCloseTo(0, 6);
    expect(n.z).toBeCloseTo(-1, 6);
    // yaw = pi/2: Kamera schaut nach Westen (-x).
    const w = richtungAusEingabe({vor: 1, rechts: 0}, Math.PI / 2);
    expect(w.x).toBeCloseTo(-1, 6);
    expect(w.z).toBeCloseTo(0, 6);
    // yaw = pi: Kamera schaut nach Süden (+z).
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

  it('läuft 16 m pro Sekunde', () => {
    let k = {...leer};
    const dt = 1 / 60;
    for (let i = 0; i < 60; i++) {
      k = schrittBewegung(k, {vor: 1, rechts: 0}, 0, dt, false, []).koerper;
    }
    expect(Math.hypot(k.x, k.z)).toBeCloseTo(LAUF_TEMPO, 1);
    expect(k.amBoden).toBe(true);
    expect(k.y).toBeCloseTo(0, 6);
  });
});

describe('Springen', () => {
  it('erreicht mit Schwerkraft 24 m/s² etwa 2,6 m Höhe', () => {
    expect(SCHWERKRAFT).toBe(24);
    expect(SPRUNG_HOEHE).toBe(2.6);
    expect(LAUF_TEMPO).toBe(16);
    const v0 = sprungGeschwindigkeit();
    expect(v0).toBeCloseTo(Math.sqrt(2 * SCHWERKRAFT * SPRUNG_HOEHE), 6);
    expect(maximaleSprunghoehe(v0)).toBeCloseTo(2.6, 6);

    let k: Koerper = {...leer};
    let maxY = 0;
    const dt = 1 / 240;
    const erster = schrittBewegung(k, {vor: 0, rechts: 0}, 0, dt, true, []);
    k = erster.koerper;
    expect(k.amBoden).toBe(false);
    for (let i = 0; i < 240 * 2; i++) {
      k = schrittBewegung(k, {vor: 0, rechts: 0}, 0, dt, false, []).koerper;
      maxY = Math.max(maxY, k.y);
      if (k.amBoden) break;
    }
    expect(maxY).toBeGreaterThan(2.45);
    expect(maxY).toBeLessThan(2.7);
    expect(k.amBoden).toBe(true);
    expect(k.y).toBeCloseTo(0, 6);
  });

  it('springt nicht in der Luft ein zweites Mal', () => {
    let k = schrittBewegung(leer, {vor: 0, rechts: 0}, 0, 1 / 60, true, []).koerper;
    const vyVorher = k.vy;
    k = schrittBewegung(k, {vor: 0, rechts: 0}, 0, 1 / 60, true, []).koerper;
    expect(k.vy).toBeLessThan(vyVorher);
  });
});

describe('Kollision mit Kästen', () => {
  const kasten: Kasten = {x: 3, z: 0, halbX: 1, halbZ: 1, unten: 0, oben: 1.2};

  it('läuft nicht durch einen Kasten hindurch', () => {
    let k: Koerper = {x: 0, y: 0, z: 0, vy: 0, amBoden: true};
    for (let i = 0; i < 120; i++) {
      k = schrittBewegung(k, {vor: 0, rechts: 1}, 0, 1 / 60, false, [kasten]).koerper;
    }
    // Der Kasten reicht von x=2 bis x=4; die Figur bleibt mit ihrem Radius davor stehen.
    expect(k.x).toBeLessThanOrEqual(2 - FIGUR_RADIUS + 1e-6);
    expect(k.x).toBeGreaterThan(1.3);
  });

  it('kann auf einen Kasten springen und steht dann oben', () => {
    let k: Koerper = {x: 0.8, y: 0, z: 0, vy: 0, amBoden: true};
    k = schrittBewegung(k, {vor: 0, rechts: 1}, 0, 1 / 60, true, [kasten]).koerper;
    // In der Luft nach rechts laufen, bis die Figur über dem Kasten ist.
    for (let i = 0; i < 15; i++) {
      k = schrittBewegung(k, {vor: 0, rechts: 1}, 0, 1 / 60, false, [kasten]).koerper;
    }
    for (let i = 0; i < 240; i++) {
      k = schrittBewegung(k, {vor: 0, rechts: 0}, 0, 1 / 60, false, [kasten]).koerper;
      if (k.amBoden) break;
    }
    expect(k.y).toBeCloseTo(1.2, 6);
    expect(k.amBoden).toBe(true);
    expect(traegendeHoehe(k.x, k.z, FIGUR_RADIUS, [kasten], k.y)).toBeCloseTo(1.2, 6);
  });

  it('fällt neben dem Kasten wieder auf den Boden', () => {
    const k = schrittBewegung({x: -5, y: 3, z: 0, vy: 0, amBoden: false}, {vor: 0, rechts: 0}, 0, 1 / 60, false, [kasten]).koerper;
    expect(k.y).toBeGreaterThan(0);
  });
});
