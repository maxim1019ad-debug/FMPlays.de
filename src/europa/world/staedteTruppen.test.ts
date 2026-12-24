import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BEWEGUNG_FIGUREN,
  FIGUR_BAND_BREITE,
  FIGUR_BAND_TIEFE,
  EINHEIT_ARTEN,
  FIGUR_HOEHE_M,
  FIGUR_LOD_NAH_M,
  FLUG_HOEHE_M,
  FIGUR_RAND_BREITE,
  FIGUR_RAND_HOEHE,
  FIGUREN_JE_PAAR,
  PAARE_MAX_STADT,
  TRUPPEN_JE_PAAR,
  bewegungGruppenVersatz,
  bewegungsFortschritt,
  figurenFarbe,
  figurenNah,
  einheitKurz,
  einheitName,
  figurHoeheUeberBoden,
  figurSkalierung,
  figurenPaare,
  kompakteZahl,
  stadtFigurenVersatz,
  truppenKlammer,
  verteileFiguren,
} from './staedteTruppen.ts';
import {erstelleEinheitGeometrie, erstelleFigurGeometrie, erstelleGeruestGeometrie} from './figuren.ts';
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

test('Armeen v4.2: marschierende Gruppe hat 4 Figuren (2 x 2) und eine Figurenhoehe von 12 bis 16 px aus der Naehe', () => {
  assert.equal(BEWEGUNG_FIGUREN, 4);
  const versatz = bewegungGruppenVersatz();
  assert.equal(versatz.length, BEWEGUNG_FIGUREN);
  const dxs = new Set(versatz.map((v) => Math.round(v.dx * 1000)));
  const dzs = new Set(versatz.map((v) => Math.round(v.dz * 1000)));
  assert.equal(dxs.size, 2);
  assert.equal(dzs.size, 2);
  // Sichtbare Hoehe auf dem Handy-Bild (844 px hoch, 60 Grad Blickfeld): aus 6 bis 7,5 m Entfernung 12 bis 16 px.
  const sichtbar = (abstand: number): number => (FIGUR_HOEHE_M / (2 * abstand * Math.tan((30 * Math.PI) / 180))) * 844;
  assert.ok(sichtbar(6) >= 12 && sichtbar(6) <= 16, `6 m: ${sichtbar(6).toFixed(1)} px`);
  assert.ok(sichtbar(7.5) >= 12 && sichtbar(7.5) <= 16, `7,5 m: ${sichtbar(7.5).toFixed(1)} px`);
  assert.ok(sichtbar(6) > sichtbar(7.5));
});

test('Armeen v4.2: heller Rand um jede Figur (etwas breiter, nur wenig hoeher)', () => {
  assert.ok(FIGUR_RAND_BREITE > 1.2 && FIGUR_RAND_BREITE < 1.6);
  assert.ok(FIGUR_RAND_HOEHE > 1 && FIGUR_RAND_HOEHE < 1.3);
  // Der Rand steht an derselben Stelle wie die Figur: gleiche Basis (Boden), nur groesser skaliert.
  assert.ok(FIGUR_HOEHE_M * FIGUR_RAND_BREITE > FIGUR_HOEHE_M);
});

test('Armeen v4.2: ab 40 m im Laufmodus nur Farbklecks-Band, in der Karte nie Figuren', () => {
  assert.equal(FIGUR_LOD_NAH_M, 40);
  assert.equal(figurenNah(false, 0), true);
  assert.equal(figurenNah(false, 39.9), true);
  assert.equal(figurenNah(false, FIGUR_LOD_NAH_M), true);
  assert.equal(figurenNah(false, FIGUR_LOD_NAH_M + 0.1), false);
  // Karte: immer aus (auch direkt vor der Kamera).
  assert.equal(figurenNah(true, 0), false);
  assert.equal(figurenNah(false, NaN), false);
  // Das Band ist billig: ein flaches Viereck in der Naehe der Figuren.
  assert.ok(FIGUR_BAND_BREITE >= 0.8 && FIGUR_BAND_BREITE <= 1.4);
  assert.ok(FIGUR_BAND_TIEFE >= 0.2 && FIGUR_BAND_TIEFE <= 0.5);
});

test('Bewegung v4.2: Fortschritt waechst stetig mit dem Tagesanteil (ein Tag = ein Schritt von 1/gesamtTage)', () => {
  // 3 Tage Fahrt, 3 Resttage: am Anfang 0, nach einem halben Tag 1/6, nach einem Tag 1/3.
  assert.equal(bewegungsFortschritt(3, 3, 0), 0);
  assert.ok(Math.abs(bewegungsFortschritt(3, 3, 0.5) - 0.5 / 3) < 1e-12);
  assert.ok(Math.abs(bewegungsFortschritt(3, 3, 1) - 1 / 3) < 1e-12);
  assert.ok(Math.abs(bewegungsFortschritt(2, 3, 0.5) - 1.5 / 3) < 1e-12);
  // Letzter Tag: Resttag 1, Anteil 0,5 -> 5/6; Anteil 1 -> 1 (Ankunft am Ziel).
  assert.ok(Math.abs(bewegungsFortschritt(1, 3, 0.5) - 5 / 6) < 1e-12);
  assert.equal(bewegungsFortschritt(1, 3, 1), 1);
  assert.equal(bewegungsFortschritt(0, 3, 0), 1);
  // Gleichmaessig: gleiche Zeitabstaende ergeben gleiche Ortsabstaende.
  const a = bewegungsFortschritt(3, 3, 0.25);
  const b = bewegungsFortschritt(3, 3, 0.5);
  const c = bewegungsFortschritt(3, 3, 0.75);
  assert.ok(Math.abs(b - a - (c - b)) < 1e-12);
  // Unsinn und Grenzen: nie unter 0, nie ueber 1, immer eine Zahl.
  assert.equal(bewegungsFortschritt(4, 3, 0), 0);
  assert.equal(bewegungsFortschritt(4, 3, 1), 0);
  assert.equal(bewegungsFortschritt(1, 3, 2), 1);
  assert.equal(bewegungsFortschritt(1, 3, -1), 2 / 3);
  assert.ok(Number.isFinite(bewegungsFortschritt(NaN, NaN, NaN)));
  assert.equal(bewegungsFortschritt(0, 0, 0.5), 1);
});

test('Armeen v4.1: Figur und Geruest sind billig (Dreiecke) und stehen auf dem Boden', () => {
  const figur = erstelleFigurGeometrie();
  const figurP = figur.getAttribute('position');
  assert.equal(figurP.count, 12 * 3);
  figur.computeBoundingBox();
  const fb = figur.boundingBox!;
  assert.ok(Math.abs(fb.min.y) < 1e-6);
  assert.ok(Math.abs(fb.max.y - 1) < 1e-6);
  assert.ok(figur.getAttribute('normal').count === figurP.count);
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


test('v5.16: grosse Zahlen kompakt und lesbar (50.000 -> "50k")', () => {
  assert.equal(kompakteZahl(0), '0');
  assert.equal(kompakteZahl(7), '7');
  assert.equal(kompakteZahl(950), '950');
  assert.equal(kompakteZahl(1000), '1k');
  assert.equal(kompakteZahl(1250), '1,3k');
  assert.equal(kompakteZahl(9500), '9,5k');
  assert.equal(kompakteZahl(50_000), '50k');
  assert.equal(kompakteZahl(999_000), '999k');
  assert.equal(kompakteZahl(1_000_000), '1M');
  assert.equal(kompakteZahl(1_250_000), '1,3M');
  assert.equal(kompakteZahl(2_000_000_000), '2Mrd');
  assert.equal(kompakteZahl(NaN), '0');
  // Klammer am Stadtschild bleibt bei kleinen Zahlen wie bisher, grosse werden kompakt.
  assert.equal(truppenKlammer(50000), '(50k)');
  assert.equal(truppenKlammer(6), '(6)');
});

test('v5.16: Truppenarten haben kurze Namen, eigene Groesse und Flugzeuge fliegen oben', () => {
  assert.equal(einheitKurz('infantry'), 'Inf');
  assert.equal(einheitKurz('tank'), 'Panzer');
  assert.equal(einheitKurz('artillery'), 'Art');
  assert.equal(einheitKurz('aircraft'), 'Flug');
  assert.equal(einheitKurz('battleship'), 'Schiff');
  assert.equal(einheitName('artillery'), 'Artillerie');
  assert.equal(EINHEIT_ARTEN.length, 5);
  for (const art of EINHEIT_ARTEN) {
    if (art === 'aircraft') {
      assert.ok(FLUG_HOEHE_M >= 1.5, 'Flugzeuge fliegen deutlich ueber dem Boden');
      assert.equal(figurHoeheUeberBoden(art), FLUG_HOEHE_M);
      assert.ok(figurHoeheUeberBoden(art, true) > 0, 'auch in der Karte ueber dem Boden');
    } else {
      assert.equal(figurHoeheUeberBoden(art), 0);
    }
    assert.ok(figurSkalierung(art) > 0);
  }
});

test('v5.16: jede Truppenart hat eine andere Klotz-Geometrie', () => {
  const dreiecke = new Map<string, number>();
  for (const art of EINHEIT_ARTEN) {
    const geo = erstelleEinheitGeometrie(art);
    const p = geo.getAttribute('position');
    assert.ok(p.count > 0 && p.count % 3 === 0);
    geo.computeBoundingBox();
    const b = geo.boundingBox!;
    assert.ok(b.min.y >= -1e-6, `${art}: Fuss auf dem Boden`);
    assert.ok(b.max.y <= 1.2 && b.max.y > 0.3, `${art}: Hoehe passt`);
    assert.ok(Number.isFinite(b.min.x) && Number.isFinite(b.max.x));
    dreiecke.set(art, p.count / 3);
  }
  // Infanterie bleibt die billige 12-Dreiecke-Figur, die anderen Arten sind verschieden.
  assert.equal(dreiecke.get('infantry'), 12);
  assert.ok((dreiecke.get('tank') ?? 0) > 12);
  assert.ok((dreiecke.get('aircraft') ?? 0) > 12);
  assert.ok((dreiecke.get('artillery') ?? 0) > 12);
  // Flugzeug ist breit (Fluegel), Panzer kompakt, Schiff lang.
  const groesse = (art: (typeof EINHEIT_ARTEN)[number]) => {
    const geo = erstelleEinheitGeometrie(art);
    geo.computeBoundingBox();
    return geo.boundingBox!;
  };
  const flug = groesse('aircraft');
  const schiff = groesse('battleship');
  assert.ok(flug.max.x - flug.min.x > 0.9, 'Fluegelspannweite');
  assert.ok(schiff.max.z - schiff.min.z > 0.9, 'Schiffslaenge');
});

test('v5.16: Figurplaetze werden auf die Truppenarten verteilt', () => {
  assert.deepEqual(verteileFiguren(null, 4), ['infantry', 'infantry', 'infantry', 'infantry']);
  assert.deepEqual(verteileFiguren({}, 0), []);
  assert.deepEqual(verteileFiguren({artillery: 50000}, 4), ['artillery', 'artillery', 'artillery', 'artillery']);
  // Gemischt: jede vorhandene Art bekommt mindestens eine Figur, der Rest nach Anzahl.
  const gemischt = verteileFiguren({infantry: 1, tank: 9}, 6);
  assert.equal(gemischt.length, 6);
  assert.equal(gemischt.filter((a) => a === 'tank').length, 5);
  assert.equal(gemischt.filter((a) => a === 'infantry').length, 1);
  // Mehr Arten als Plaetze: die groessten zuerst.
  assert.deepEqual(verteileFiguren({infantry: 1, aircraft: 5, artillery: 3}, 2), ['artillery', 'aircraft'].sort((a, b) => EINHEIT_ARTEN.indexOf(a as never) - EINHEIT_ARTEN.indexOf(b as never)));
  // Summe stimmt immer.
  for (const plaetze of [1, 2, 3, 6, 12]) assert.equal(verteileFiguren({infantry: 2, tank: 1, aircraft: 4}, plaetze).length, plaetze);
});
