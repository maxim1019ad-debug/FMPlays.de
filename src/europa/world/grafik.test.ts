import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GRAFIK_NAMEN,
  GRAFIK_SPEICHER_KEY,
  GRAFIK_STUFEN,
  istMobilGeraet,
  ladeGrafikStufe,
  normalisiereGrafikStufe,
  speichereGrafikStufe,
  standardGrafikStufe,
  werteFuer,
  type GrafikStufe,
} from './grafik.ts';

class FakeStorage {
  daten = new Map<string, string>();
  getItem(key: string): string | null {
    return this.daten.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.daten.set(key, value);
  }
  removeItem(key: string): void {
    this.daten.delete(key);
  }
}

test('Grafik v6.6: vier Stufen in fester Reihenfolge mit deutschen Namen', () => {
  assert.deepEqual([...GRAFIK_STUFEN], ['niedrig', 'mittel', 'hoch', 'ultra']);
  assert.deepEqual(GRAFIK_STUFEN.map((s) => GRAFIK_NAMEN[s]), ['Niedrig', 'Mittel', 'Hoch', 'Ultra']);
  assert.equal(normalisiereGrafikStufe('hoch'), 'hoch');
  assert.equal(normalisiereGrafikStufe('höchste'), null);
  assert.equal(normalisiereGrafikStufe(null), null);
});

test('Grafik v6.6: Standard ist mittel auf dem Handy und hoch auf dem PC', () => {
  assert.equal(standardGrafikStufe(true), 'mittel');
  assert.equal(standardGrafikStufe(false), 'hoch');
  const leer = new FakeStorage();
  assert.equal(ladeGrafikStufe(null, true), 'mittel');
  assert.equal(ladeGrafikStufe(leer, true), 'mittel');
  assert.equal(ladeGrafikStufe(leer, false), 'hoch');
  // Node ohne Fenster gilt als PC.
  assert.equal(istMobilGeraet(), false);
});

test('Grafik v7.0: Download-Fassung startet auf hoch, eigene Wahl bleibt gespeichert', () => {
  assert.equal(standardGrafikStufe(true, true), 'hoch');
  assert.equal(standardGrafikStufe(false, true), 'hoch');
  const leer = new FakeStorage();
  assert.equal(ladeGrafikStufe(leer, true, true), 'hoch');
  assert.equal(ladeGrafikStufe(leer, false, true), 'hoch');
  // Eigene Wahl in den Einstellungen schlaegt den Download-Standard.
  const s = new FakeStorage();
  speichereGrafikStufe(s, 'mittel');
  assert.equal(ladeGrafikStufe(s, false, true), 'mittel');
  // Browser ohne Download-Flag bleibt beim bisherigen Geraetestandard.
  assert.equal(ladeGrafikStufe(leer, true, false), 'mittel');
  assert.equal(ladeGrafikStufe(leer, false, false), 'hoch');
});

test('Grafik v6.6: Stufe wird gespeichert und wieder geladen (auch alte/kompakte Form)', () => {
  const s = new FakeStorage();
  assert.equal(speichereGrafikStufe(s, 'ultra'), true);
  assert.equal(s.getItem(GRAFIK_SPEICHER_KEY), '{"stufe":"ultra"}');
  assert.equal(ladeGrafikStufe(s, true), 'ultra');
  assert.equal(ladeGrafikStufe(s, false), 'ultra');
  s.setItem(GRAFIK_SPEICHER_KEY, '"niedrig"');
  assert.equal(ladeGrafikStufe(s, false), 'niedrig');
  // Kaputte Werte fallen auf den Gerätestandard zurück.
  s.setItem(GRAFIK_SPEICHER_KEY, '{kaputt');
  assert.equal(ladeGrafikStufe(s, true), 'mittel');
  s.setItem(GRAFIK_SPEICHER_KEY, '{"stufe":"mond"}');
  assert.equal(ladeGrafikStufe(s, false), 'hoch');
  assert.equal(speichereGrafikStufe(null, 'hoch'), false);
  assert.equal(speichereGrafikStufe(s, 'Mond' as GrafikStufe), false);
});

test('Grafik v6.6: Stufen unterscheiden sich messbar (Schatten, Objekte, Sicht, Wasser, Schilder)', () => {
  for (const mobil of [true, false]) {
    const n = werteFuer('niedrig', mobil);
    const m = werteFuer('mittel', mobil);
    const h = werteFuer('hoch', mobil);
    const u = werteFuer('ultra', mobil);

    // Schatten: niedrig aus, mittel/hoch/ultra an; Karte wächst.
    assert.equal(n.schatten, false);
    assert.equal(m.schatten, true);
    assert.equal(h.schatten, true);
    assert.equal(u.schatten, true);
    assert.ok(m.schattenKarte < h.schattenKarte && h.schattenKarte < u.schattenKarte);

    // Objekte: Bäume und Wolken steigen mit der Stufe (streng).
    assert.ok(n.baeume < m.baeume && m.baeume < h.baeume && h.baeume < u.baeume, `Bäume ${mobil}`);
    assert.equal(n.wolken, 0);
    assert.equal(m.wolken, 8);
    assert.ok(m.wolken < h.wolken && h.wolken < u.wolken);
    assert.equal(n.dekoSchatten, false);
    assert.equal(n.baumSchatten, false);

    // Sicht: Kamera und Nebel werden weiter; Dunst bleibt in allen Stufen.
    assert.ok(n.sichtweite < m.sichtweite && m.sichtweite < h.sichtweite && h.sichtweite < u.sichtweite);
    assert.ok(n.nebelFern < m.nebelFern && m.nebelFern < h.nebelFern && h.nebelFern < u.nebelFern);
    assert.ok(n.nebelNah < n.nebelFern);

    // Wasser: niedrig ohne Glanz, hoch/ultra feiner, ultra mit stärkster Spiegelung.
    assert.equal(n.wasserSpiegel, 0);
    assert.equal(n.wasserWellen, 0);
    assert.equal(m.wasserSpiegel, 1);
    assert.ok(m.wasserWellen < h.wasserWellen && h.wasserWellen < u.wasserWellen);
    assert.ok(m.wasserSpiegel < h.wasserSpiegel && h.wasserSpiegel < u.wasserSpiegel);

    // Schilder, Bewegungen und LOD steigen; Auflösung niedrig < mittel <= hoch/ultra.
    assert.ok(n.labelsLauf < m.labelsLauf && m.labelsLauf < h.labelsLauf && h.labelsLauf < u.labelsLauf);
    assert.ok(n.labelsKarte < m.labelsKarte && m.labelsKarte < h.labelsKarte && h.labelsKarte < u.labelsKarte);
    assert.ok(n.bewegungsSchilder < m.bewegungsSchilder && m.bewegungsSchilder < h.bewegungsSchilder && h.bewegungsSchilder < u.bewegungsSchilder);
    assert.ok(n.bewegungen < m.bewegungen && m.bewegungen < h.bewegungen && h.bewegungen < u.bewegungen);
    assert.ok(n.hausLod < m.hausLod && m.hausLod < h.hausLod && h.hausLod < u.hausLod);
    assert.ok(n.figurNah < m.figurNah && m.figurNah < h.figurNah && h.figurNah < u.figurNah);
    assert.ok(n.pixelRatio < m.pixelRatio && m.pixelRatio < h.pixelRatio);
    assert.equal(m.pixelRatio, 1.5);
    assert.equal(h.pixelRatio, 2);
    assert.equal(u.pixelRatio, 2);
    assert.equal(n.kantenGlaettung, false);
    assert.equal(m.kantenGlaettung, true);
  }
  // Mittel entspricht dem bisherigen Stand (Handy 600, PC 900 Bäume, 8 Wolken, Sicht 70..360).
  assert.equal(werteFuer('mittel', true).baeume, 600);
  assert.equal(werteFuer('mittel', false).baeume, 900);
  assert.equal(werteFuer('mittel', true).nebelNah, 70);
  assert.equal(werteFuer('mittel', true).nebelFern, 360);
  assert.equal(werteFuer('mittel', true).sichtweite, 600);
  assert.equal(werteFuer('mittel', true).pixelRatio, 1.5);
  // Unbekannte Stufe fällt auf mittel zurück.
  assert.equal(werteFuer('cap' as GrafikStufe, true).stufe, 'mittel');
});
