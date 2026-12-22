import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BEWEGUNG_FIGUREN,
  FIGUR_HOEHE_M,
  FIGUREN_JE_PAAR,
  PAARE_MAX_STADT,
  TRUPPEN_JE_PAAR,
  bewegungGruppenVersatz,
  figurenFarbe,
  figurenPaare,
  stadtFigurenVersatz,
  truppenKlammer,
} from './staedteTruppen.ts';
import {erstelleFigurGeometrie, erstelleGeruestGeometrie, erstelleKronenGeometrie} from './figuren.ts';
import {LOD_NAH_M, stadtMitHaeusern} from './staedteMathe.ts';

test('Armeen v4.1: je 100 Mann ein Figuren-Paar, hoechstens 6 Paare je Stadt', () => {
  assert.equal(TRUPPEN_JE_PAAR, 100);
  assert.equal(PAARE_MAX_STADT, 6);
  assert.equal(FIGUREN_JE_PAAR, 2);
  assert.equal(figurenPaare(0), 0);
  assert.equal(figurenPaare(99), 0);
  assert.equal(figurenPaare(100), 1);
  assert.equal(figurenPaare(350), 3);
  assert.equal(figurenPaare(600), 6);
  assert.equal(figurenPaare(50_000), 6);
  assert.equal(figurenPaare(NaN), 0);
  assert.equal(figurenPaare(-5), 0);
});

test('Armeen v4.1: Figuren stehen als Paare auf der Suedseite, hoechstens 12 Figuren je Stadt', () => {
  assert.equal(stadtFigurenVersatz(0).length, 0);
  for (let paare = 1; paare <= PAARE_MAX_STADT; paare++) {
    const figuren = stadtFigurenVersatz(paare);
    assert.equal(figuren.length, paare * FIGUREN_JE_PAAR);
    // Jedes Paar: zwei Figuren im Abstand, beide suedlich der Stadtmitte (dz > 0).
    for (let i = 0; i < figuren.length; i += 2) {
      const a = figuren[i];
      const b = figuren[i + 1];
      assert.ok(Math.abs(a.dz - b.dz) < 1e-9);
      assert.ok(Math.abs(a.dx - b.dx) > 0.1 && Math.abs(a.dx - b.dx) < 0.2);
      assert.ok(a.dz > 0 && a.dz < 1.4);
      assert.ok(Math.abs(a.dx) < 0.8);
    }
  }
  assert.equal(stadtFigurenVersatz(99).length, PAARE_MAX_STADT * FIGUREN_JE_PAAR);
  // Zwei Reihen a 3 Paare bei 6 Paaren: die zweite Reihe steht weiter suedlich.
  const sechs = stadtFigurenVersatz(6);
  assert.ok(sechs[0].dz < sechs[6].dz);
});

test('Armeen v4.1: marschierende Gruppe hat 4 Figuren (2 x 2) und eine Figurenhoehe von 8 bis 12 px aus der Naehe', () => {
  assert.equal(BEWEGUNG_FIGUREN, 4);
  const versatz = bewegungGruppenVersatz();
  assert.equal(versatz.length, BEWEGUNG_FIGUREN);
  const dxs = new Set(versatz.map((v) => Math.round(v.dx * 1000)));
  const dzs = new Set(versatz.map((v) => Math.round(v.dz * 1000)));
  assert.equal(dxs.size, 2);
  assert.equal(dzs.size, 2);
  // Sichtbare Hoehe auf dem Handy-Bild (844 px hoch, 60 Grad Blickfeld): aus 5 bis 8 m Entfernung 8 bis 12 px.
  const sichtbar = (abstand: number): number => (FIGUR_HOEHE_M / (2 * abstand * Math.tan((30 * Math.PI) / 180))) * 844;
  assert.ok(sichtbar(5) >= 8 && sichtbar(5) <= 12.5, `5 m: ${sichtbar(5).toFixed(1)} px`);
  assert.ok(sichtbar(8) >= 7.5 && sichtbar(8) <= 12, `8 m: ${sichtbar(8).toFixed(1)} px`);
  assert.ok(sichtbar(5) > sichtbar(8));
});

test('Armeen v4.1: Figur, Krone und Geruest sind billig (Dreiecke) und stehen auf dem Boden', () => {
  const figur = erstelleFigurGeometrie();
  const figurP = figur.getAttribute('position');
  assert.equal(figurP.count, 12 * 3);
  figur.computeBoundingBox();
  const fb = figur.boundingBox!;
  assert.ok(Math.abs(fb.min.y) < 1e-6);
  assert.ok(Math.abs(fb.max.y - 1) < 1e-6);
  assert.ok(figur.getAttribute('normal').count === figurP.count);
  const krone = erstelleKronenGeometrie();
  const kroneP = krone.getAttribute('position');
  assert.ok(kroneP.count / 3 <= 60, `Krone: ${kroneP.count / 3} Dreiecke`);
  krone.computeBoundingBox();
  assert.ok(Math.abs(krone.boundingBox!.min.y) < 1e-6);
  assert.ok(Math.abs(krone.boundingBox!.max.y - 1) < 1e-6);
  const geruest = erstelleGeruestGeometrie();
  const geruestP = geruest.getAttribute('position');
  assert.ok(geruestP.count / 3 <= 120, `Geruest: ${geruestP.count / 3} Dreiecke`);
  geruest.computeBoundingBox();
  assert.ok(Math.abs(geruest.boundingBox!.min.y) < 1e-6);
  assert.ok(Math.abs(geruest.boundingBox!.max.y - 1) < 0.02);
  // Mit 317 Staedten a 12 Figuren bleibt die Figur-Geometrie unter 50.000 Dreiecken.
  assert.ok(317 * PAARE_MAX_STADT * FIGUREN_JE_PAAR * (figurP.count / 3) < 50_000);
});

test('Armeen v4.1: Figurfarbe bleibt auf dem Scheibchen in Landesfarbe sichtbar', () => {
  const lum = (hex: string): number => {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  };
  // Dunkles Rot wird heller, helles Weiss etwas dunkler.
  const dunkel = figurenFarbe('#8b1a1a');
  const hell = figurenFarbe('#f5f7fa');
  assert.match(dunkel, /^#[0-9a-f]{6}$/);
  assert.match(hell, /^#[0-9a-f]{6}$/);
  assert.ok(lum(dunkel) > lum('#8b1a1a') + 0.15, `dunkel aufgehellt: ${dunkel}`);
  assert.ok(lum(hell) < lum('#f5f7fa') - 0.15, `hell abgedunkelt: ${hell}`);
  // Ohne Farbe (neutral) und bei Unsinn kommt ein gueltiger Wert heraus.
  assert.match(figurenFarbe(null), /^#[0-9a-f]{6}$/);
  assert.match(figurenFarbe('rot'), /^#[0-9a-f]{6}$/);
});

test('Armeen v4.1: Karten-Klammer "(N)" nur bei Truppen groesser 0', () => {
  assert.equal(truppenKlammer(6), '(6)');
  assert.equal(truppenKlammer(1), '(1)');
  assert.equal(truppenKlammer(0), null);
  assert.equal(truppenKlammer(undefined), null);
  assert.equal(truppenKlammer(null), null);
  assert.equal(truppenKlammer(NaN), null);
});

test('Leistung v4.1: LOD zeigt Haeuser nur im Laufmodus und nur aus der Naehe (sonst nur Turm und Flagge)', () => {
  assert.equal(LOD_NAH_M, 70);
  assert.equal(stadtMitHaeusern(false, 0), true);
  assert.equal(stadtMitHaeusern(false, LOD_NAH_M), true);
  assert.equal(stadtMitHaeusern(false, LOD_NAH_M + 0.1), false);
  // In der Kartenansicht (ganz raus) nie Haeuser.
  assert.equal(stadtMitHaeusern(true, 0), false);
  assert.equal(stadtMitHaeusern(false, NaN), false);
});
