import {describe, expect, it} from 'vitest';
import {BAEUME_MOBIL, BAEUME_PC} from '../world/baeume';
import {DEKO_HAEUSER_MOBIL, DEKO_HAEUSER_PC, HAUS_ABSTAND_STADT, schattenAnzahl, verteileDecoHaeuser} from '../world/deko';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Deko v4.0 (Häuser und weiche Schattenkreise)', () => {
  it('Anzahlen liegen in der Vorgabe: 150 bis 400 Häuser, 500 bis 1500 Bäume', () => {
    expect(DEKO_HAEUSER_MOBIL).toBeGreaterThanOrEqual(150);
    expect(DEKO_HAEUSER_MOBIL).toBeLessThanOrEqual(400);
    expect(DEKO_HAEUSER_PC).toBeGreaterThanOrEqual(150);
    expect(DEKO_HAEUSER_PC).toBeLessThanOrEqual(400);
    expect(BAEUME_MOBIL).toBeGreaterThanOrEqual(500);
    expect(BAEUME_MOBIL).toBeLessThanOrEqual(1500);
    expect(BAEUME_PC).toBeGreaterThanOrEqual(500);
    expect(BAEUME_PC).toBeLessThanOrEqual(1500);
  });

  it('Häuser nur auf Land, nicht in Städten und nicht im Wasser', () => {
    const staedte = [
      {x: -40, z: 0, r: 6},
      {x: 30, z: 25, r: 5},
    ];
    // Land ist alles mit x < 20, der Osten (x >= 20) ist Wasser.
    const istLand = (x: number, _z: number): boolean => x < 20;
    const haeuser = verteileDecoHaeuser({
      anzahl: 220,
      staedte,
      istLand,
      halbBreite: 80,
      halbTiefe: 60,
      rng: rng(42),
    });
    expect(haeuser.length).toBe(220);
    for (const h of haeuser) {
      expect(istLand(h.x, h.z)).toBe(true);
      expect(Math.abs(h.x)).toBeLessThanOrEqual(80);
      expect(Math.abs(h.z)).toBeLessThanOrEqual(60);
      for (const s of staedte) {
        expect(Math.hypot(h.x - s.x, h.z - s.z)).toBeGreaterThanOrEqual(s.r + HAUS_ABSTAND_STADT - 1e-9);
      }
      expect(h.w).toBeGreaterThan(0.5);
      expect(h.h).toBeGreaterThan(0.5);
      expect(h.farbe).toMatch(/^#[0-9a-f]{6}$/i);
      expect(h.dachFarbe).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('gleicher Zufall ergibt dieselben Häuser, wenig Wasser ergibt weniger Häuser', () => {
    const opt = {
      anzahl: 100,
      staedte: [],
      istLand: (x: number) => x < 0,
      halbBreite: 40,
      halbTiefe: 40,
      rng: rng(7),
    };
    const a = verteileDecoHaeuser(opt);
    const b = verteileDecoHaeuser({...opt, rng: rng(7)});
    expect(a).toEqual(b);
    // Fast nur Wasser: es kommen weniger als bestellt zusammen, kein Fehler.
    const wenig = verteileDecoHaeuser({...opt, istLand: (x: number, z: number) => x > -2 && x < 2 && z > -2 && z < 2, rng: rng(9)});
    expect(wenig.length).toBeLessThan(100);
    expect(wenig.every((h) => h.x > -2 && h.x < 2 && h.z > -2 && h.z < 2)).toBe(true);
    // Anzahl 0: keine Häuser.
    expect(verteileDecoHaeuser({...opt, anzahl: 0})).toEqual([]);
  });

  it('Schattenkreise: einer je Baum und Haus (ein Zeichenaufruf)', () => {
    expect(schattenAnzahl(900, 220)).toBe(1120);
    expect(schattenAnzahl(1400, 360)).toBe(1760);
    expect(schattenAnzahl(0, 0)).toBe(0);
  });
});
