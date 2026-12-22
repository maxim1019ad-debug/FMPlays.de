import {describe, expect, it} from 'vitest';
import {SIM_SEEDS, simuliereDreiDurchlaeufe, simuliereDurchlauf, type SimErgebnis} from '../sim';

let zwischengespeichert: SimErgebnis[] | null = null;

function dreiLaeufe(): SimErgebnis[] {
  if (!zwischengespeichert) {
    zwischengespeichert = simuliereDreiDurchlaeufe();
  }
  return zwischengespeichert;
}

describe('Automatik-Spieler (Sim-Test, reine Logik)', () => {
  it('drei Durchläufe a 100 Spieltage brauchen zusammen unter 60 Sekunden und liefern Messwerte', () => {
    const start = performance.now();
    const ergebnisse = dreiLaeufe();
    const dauer = performance.now() - start;
    expect(SIM_SEEDS).toEqual([11, 22, 33]);
    expect(ergebnisse).toHaveLength(3);
    expect(dauer).toBeLessThan(60_000);
    expect(ergebnisse.reduce((sum, e) => sum + e.dauerMs, 0)).toBeLessThan(60_000);
    for (const e of ergebnisse) {
      expect(e.landId).toBe('DE');
      expect(e.tage).toBe(100);
      for (const tag of [10, 25, 50, 75, 100]) {
        expect(e.verlauf[tag], `Tag ${tag} fehlt`).toBeDefined();
        expect(e.verlauf[tag].geld).toBeGreaterThanOrEqual(0);
        expect(e.verlauf[tag].staedte).toBeGreaterThanOrEqual(0);
        expect(e.verlauf[tag].truppen).toBeGreaterThanOrEqual(0);
      }
      expect(e.endStaedte).toBeGreaterThan(0);
      expect(e.eroberungenSpieler + e.eroberungenKi).toBeGreaterThan(0);
      expect(e.leerlaufTage).toBeLessThanOrEqual(100);
    }
  }, 90_000);

  it('der Test-Spieler baut, erklärt Krieg, greift an und schließt Frieden', () => {
    const ergebnisse = dreiLaeufe();
    expect(ergebnisse.reduce((sum, e) => sum + e.kriegeErklaert, 0)).toBeGreaterThan(0);
    expect(ergebnisse.reduce((sum, e) => sum + e.angriffeSpieler, 0)).toBeGreaterThan(0);
    expect(ergebnisse.reduce((sum, e) => sum + e.friedenGesamt, 0)).toBeGreaterThan(0);
    // Deutschland startet mit 9 Städten und bleibt aktiv (oder scheidet klar aus).
    expect(ergebnisse.every((e) => e.landName === 'Deutschland')).toBe(true);
  });

  it('ist deterministisch: gleicher Seed liefert dasselbe Ergebnis', () => {
    const a = simuliereDurchlauf({seed: 11, tage: 30});
    const b = simuliereDurchlauf({seed: 11, tage: 30});
    const ohneZeit = (e: SimErgebnis) => ({...e, dauerMs: 0});
    expect(ohneZeit(a)).toEqual(ohneZeit(b));
    expect(a.tage).toBe(30);
  }, 30_000);
});
