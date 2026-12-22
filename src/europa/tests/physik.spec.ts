import {beforeAll, describe, expect, it} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {CharakterPhysik, ladeRapier, type PhysikOptionen} from '../world/physik';
import {LAUF_TEMPO, START_ZEIT, STOPP_ZEIT, STUFEN_HOEHE} from '../world/bewegung';

beforeAll(async () => {
  await ladeRapier();
});

function neuePhysik(extra: Partial<PhysikOptionen> = {}): CharakterPhysik {
  return new CharakterPhysik({
    start: {x: 0, y: 0, z: 0},
    ...extra,
  });
}

function laufe(p: CharakterPhysik, eingabe: {vor: number; rechts: number}, sekunden: number, dt = 1 / 60, springen = false) {
  const schritte = Math.round(sekunden / dt);
  let s = p.schritt(eingabe, 0, dt, springen);
  for (let i = 1; i < schritte; i++) s = p.schritt(eingabe, 0, dt, false);
  return s;
}

describe('Rapier-Charakter-Controller', () => {
  it('steht auf der Plattform bei Y = 0', () => {
    const p = neuePhysik();
    const s = laufe(p, {vor: 0, rechts: 0}, 0.5);
    expect(s.amBoden).toBe(true);
    expect(s.y).toBeCloseTo(0, 2);
    p.entferne();
  });

  it('läuft 5,4 m/s, startet in 0,18 s und stoppt in 0,35 s', () => {
    const p = neuePhysik();
    laufe(p, {vor: 0, rechts: 0}, 0.2);
    // Nach START_ZEIT volles Tempo.
    laufe(p, {vor: 0, rechts: 1}, START_ZEIT);
    expect(p.tempo()).toBeCloseTo(LAUF_TEMPO, 1);
    const vorStopp = p.position().x;
    laufe(p, {vor: 0, rechts: 0}, STOPP_ZEIT + 0.05);
    expect(p.tempo()).toBeLessThan(0.05);
    const nachStopp = p.position().x;
    // Nach dem Stopp keine Bewegung mehr.
    laufe(p, {vor: 0, rechts: 0}, 0.3);
    expect(p.position().x).toBeCloseTo(nachStopp, 2);
    // In 1 s vollem Lauf etwa 5 m zurückgelegt (nicht 16 m oder 24 m).
    p.springeZu(0, 0, 0);
    laufe(p, {vor: 0, rechts: 0}, 0.1);
    const start = p.position().x;
    laufe(p, {vor: 0, rechts: 1}, 1);
    const strecke = p.position().x - start;
    expect(strecke).toBeGreaterThan(4.6);
    expect(strecke).toBeLessThan(5.2);
    expect(vorStopp).toBeGreaterThan(0);
    p.entferne();
  });

  it('steigt Stufen bis 0,30 m hoch und bleibt an höheren Kanten hängen', () => {
    // Stufe 0,28 m hoch (unter der Grenze 0,30 m).
    const p = neuePhysik({
      zusaetzlicheKollider: (welt) => {
        const b = welt.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(3, 0.14, 0));
        welt.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.14, 3), b);
      },
    });
    // 0,8 s reichen bis auf die Stufe (nach 1,3 s wäre die Figur über die 2 m breite Stufe hinaus).
    laufe(p, {vor: 0, rechts: 1}, 0.8);
    expect(p.position().x).toBeGreaterThan(2.3);
    expect(p.position().x).toBeLessThan(4);
    expect(p.position().y).toBeCloseTo(0.28, 2);
    p.entferne();

    // Kante 0,45 m hoch (über 0,30 m): die Figur kommt nicht hoch.
    const hoch = neuePhysik({
      zusaetzlicheKollider: (welt) => {
        const b = welt.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(3, 0.225, 0));
        welt.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.225, 3), b);
      },
    });
    laufe(hoch, {vor: 0, rechts: 1}, 1.3);
    expect(hoch.position().x).toBeLessThan(2.0);
    expect(hoch.position().y).toBeLessThan(STUFEN_HOEHE);
    hoch.entferne();
  });

  it('läuft Hänge bis 45 Grad hoch und nicht steilere', () => {
    const rampe = (grad: number): Partial<PhysikOptionen> => ({
      zusaetzlicheKollider: (welt) => {
        const rad = (grad * Math.PI) / 180;
        const quer = new RAPIER.Quaternion(0, 0, Math.sin(rad / 2), Math.cos(rad / 2));
        const b = welt
          .createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(3 * Math.cos(rad), 3 * Math.sin(rad) - 0.1, 0).setRotation(quer));
        welt.createCollider(RAPIER.ColliderDesc.cuboid(3, 0.1, 3), b);
      },
    });
    const flach = neuePhysik(rampe(40));
    laufe(flach, {vor: 0, rechts: 1}, 1.0);
    expect(flach.position().y).toBeGreaterThan(0.5);
    expect(flach.position().x).toBeGreaterThan(1.2);
    flach.entferne();

    const steil = neuePhysik(rampe(60));
    laufe(steil, {vor: 0, rechts: 1}, 1.0);
    expect(steil.position().y).toBeLessThan(0.4);
    steil.entferne();
  });

  it('springt und landet wieder auf der Plattform', () => {
    const p = neuePhysik();
    laufe(p, {vor: 0, rechts: 0}, 0.2);
    let s = p.schritt({vor: 0, rechts: 0}, 0, 1 / 60, true);
    let maxY = 0;
    for (let i = 0; i < 120; i++) {
      s = p.schritt({vor: 0, rechts: 0}, 0, 1 / 60, false);
      maxY = Math.max(maxY, s.y);
      if (s.amBoden && i > 5) break;
    }
    expect(maxY).toBeGreaterThan(0.6);
    expect(maxY).toBeLessThan(1.6);
    expect(p.position().y).toBeCloseTo(0, 2);
    expect(p.amBoden()).toBe(true);
    p.entferne();
  });

  it('läuft nicht von der Küste ins Wasser (istErlaubt = Land)', () => {
    // Land nur bis x = 3.
    const p = neuePhysik({istErlaubt: (x, z) => x <= 3 && Math.abs(z) < 20});
    laufe(p, {vor: 0, rechts: 1}, 1.5);
    expect(p.position().x).toBeLessThanOrEqual(3.001);
    expect(p.position().y).toBeCloseTo(0, 2);
    // Seitlich an der Küste entlanglaufen geht weiter.
    const zVor = p.position().z;
    laufe(p, {vor: 1, rechts: 0}, 0.5);
    expect(p.position().z).toBeLessThan(zVor - 0.5);
    p.entferne();
  });

  it('Hindernisse (Häuser, Türme) blockieren die Figur', () => {
    const p = neuePhysik({hindernisse: [{x: 3, z: 0, r: 1, h: 6}]});
    laufe(p, {vor: 0, rechts: 1}, 1.5);
    const pos = p.position();
    expect(Math.hypot(pos.x - 3, pos.z - 0)).toBeGreaterThan(1.1);
    expect(pos.x).toBeLessThan(3);
    p.entferne();
  });
});
