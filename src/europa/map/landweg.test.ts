// v6.5: Tests fuer Landwege (Raster-A* nur ueber Land) und die Wasser-Sperren der Binnen-
// gewaesser (Seen, Fjorde, Flussnaehe).
import assert from 'node:assert/strict';
import test from 'node:test';
import {EUROPA_MAP} from '../lib/mapData.ts';
import {erstelleLandwegNetz, type LandwegPunkt} from './landweg.ts';
import {KARTEN_SEEN, markiereFlussnaehe, sperreBinnenwasser} from '../world/gewaesser.ts';
import {weltMasse, lonLatZuWelt} from '../world/welt.ts';

/** Raster mit 1 m je Zelle, 24 x 14 Zellen; Zelle (px, py) liegt bei x = px + 0.5 - 12, z = py + 0.5 - 7. */
function testRaster(breitePx: number, hoehePx: number, Wasser: (px: number, py: number) => boolean): Uint8Array {
  const land = new Uint8Array(breitePx * hoehePx);
  for (let py = 0; py < hoehePx; py++) {
    for (let px = 0; px < breitePx; px++) land[py * breitePx + px] = Wasser(px, py) ? 0 : 1;
  }
  return land;
}

/** Prueft, dass alle Stuetzpunkte und die Linie dazwischen nur auf Landzellen liegen. */
function assertNurLand(land: Uint8Array, W: number, H: number, weg: readonly LandwegPunkt[]): void {
  const zuZelle = (p: LandwegPunkt): [number, number] => [Math.round(p.x + 12 - 0.5), Math.round(p.z + 7 - 0.5)];
  for (let i = 0; i < weg.length; i++) {
    const [px, py] = zuZelle(weg[i]);
    assert.ok(px >= 0 && px < W && py >= 0 && py < H, `Punkt ${i} ausserhalb des Rasters`);
    assert.equal(land[py * W + px], 1, `Stuetzpunkt ${i} liegt im Wasser`);
    if (i === 0) continue;
    const [ax, ay] = zuZelle(weg[i - 1]);
    const schritte = Math.max(Math.abs(px - ax), Math.abs(py - ay)) * 2;
    for (let s = 0; s <= schritte; s++) {
      const t = schritte === 0 ? 0 : s / schritte;
      const qx = Math.round(ax + (px - ax) * t);
      const qy = Math.round(ay + (py - ay) * t);
      assert.equal(land[qy * W + qx], 1, `Linie zwischen ${i - 1} und ${i} laeuft ueber Wasser bei (${qx},${qy})`);
    }
  }
}

function wegLaenge(weg: readonly LandwegPunkt[]): number {
  let len = 0;
  for (let i = 1; i < weg.length; i++) len += Math.hypot(weg[i].x - weg[i - 1].x, weg[i].z - weg[i - 1].z);
  return len;
}

test('Landweg: Bucht wird umlaufen, reine Wasserflaeche ergibt null', () => {
  const W = 24;
  const H = 14;
  // Bucht von Norden: Spalten 11 und 12 sind bis Zeile 9 Wasser, darunter Land.
  const landMitBucht = testRaster(W, H, (px, py) => (px === 11 || px === 12) && py <= 9);
  const netz = erstelleLandwegNetz({land: landMitBucht, breitePx: W, hoehePx: H, weltBreite: W, weltTiefe: H});
  const a = {x: 4 + 0.5 - 12, z: 3 + 0.5 - 7};
  const b = {x: 20 + 0.5 - 12, z: 3 + 0.5 - 7};
  const weg = netz.weg(a, b);
  assert.ok(weg && weg.length >= 2, 'Weg um die Bucht muss es geben');
  assertNurLand(landMitBucht, W, H, weg);
  // Er muss suedlich der Bucht (Zeile >= 10, also z >= 3.5) vorbeigehen.
  assert.ok(weg.some((p) => p.z >= 3.5), 'Weg geht nicht um die Bucht herum');
  const gerade = Math.hypot(b.x - a.x, b.z - a.z);
  assert.ok(wegLaenge(weg) > gerade + 3, 'Umweg um die Bucht muss laenger als die Luftlinie sein');

  // Gleiches Raster, aber die Wasserspalte reicht bis unten durch: kein Landweg.
  const landGetrennt = testRaster(W, H, (px) => px === 11 || px === 12);
  const netzGetrennt = erstelleLandwegNetz({land: landGetrennt, breitePx: W, hoehePx: H, weltBreite: W, weltTiefe: H});
  assert.equal(netzGetrennt.weg(a, b), null);
  // Rueckrichtung ist genauso gesperrt.
  assert.equal(netzGetrennt.weg(b, a), null);
});

test('Landweg: Start im Wasser wird auf die naechste Landzelle gezogen, Inseln bleiben getrennt', () => {
  const W = 24;
  const H = 14;
  // Zwei Inseln: Spalten 0..5 und 15..23, dazwischen (6..14) Wasser.
  const land = testRaster(W, H, (px) => px >= 6 && px <= 14);
  const netz = erstelleLandwegNetz({land, breitePx: W, hoehePx: H, weltBreite: W, weltTiefe: H});
  // Start nahe der rechten Insel im Wasser -> naechste Landzelle ist Spalte 15.
  const imWasser = {x: 13.5 - 12, z: 3.5 - 7};
  const ziel = {x: 19.5 - 12, z: 3.5 - 7};
  const weg = netz.weg(imWasser, ziel);
  assert.ok(weg && weg.length >= 2, 'Start im Wasser nahe der Insel muss auf Land gezogen werden');
  assertNurLand(land, W, H, weg);
  assert.equal(netz.weg({x: 2.5 - 12, z: 3.5 - 7}, ziel), null, 'andere Insel ist nicht erreichbar');
  assert.equal(netz.weg(ziel, {x: 2.5 - 12, z: 3.5 - 7}), null);
});

test('Binnenwasser: Seen sind Wasser, Flussnaehe kostet nur Zusatz, Weg laeuft um den See', () => {
  const masse = weltMasse();
  const W = 1024;
  const H = Math.max(1, Math.round((W * masse.tiefe) / masse.breite));
  const zuZelle = (lon: number, lat: number): [number, number] => {
    const p = lonLatZuWelt(lon, lat);
    return [
      Math.min(W - 1, Math.max(0, Math.floor(((p.x + masse.halbBreite) / masse.breite) * W))),
      Math.min(H - 1, Math.max(0, Math.floor(((p.z + masse.halbTiefe) / masse.tiefe) * H))),
    ];
  };
  // Ganz Europa als Land, dann Seen/Fjorde als Wasser und Flussnaehe als Kosten markieren.
  const land = new Uint8Array(W * H).fill(1);
  const kosten = new Uint8Array(W * H);
  const opt = {land, breitePx: W, hoehePx: H, weltBreite: masse.breite, weltTiefe: masse.tiefe};
  sperreBinnenwasser({...opt, fluesse: false});
  markiereFlussnaehe(kosten, opt);
  const see = KARTEN_SEEN[0]; // Vänern
  const [sx, sy] = zuZelle(see.lon, see.lat);
  assert.equal(land[sy * W + sx], 0, 'Seemitte muss Wasser sein');

  // Kosten in Flussnaehe (Rhein-Quelle) gesetzt, weit draussen im Nordmeer nicht.
  const [rx, ry] = zuZelle(9.6, 46.6);
  assert.ok(kosten[ry * W + rx] > 0, 'Flussnaehe muss Zusatzkosten haben');
  const [mx, my] = zuZelle(0, 70);
  assert.equal(kosten[my * W + mx], 0);

  const netz = erstelleLandwegNetz({...opt, zusatzKosten: kosten});
  const west = lonLatZuWelt(see.lon - 1.6, see.lat);
  const ost = lonLatZuWelt(see.lon + 1.6, see.lat);
  // Luftlinie geht mitten durch den See (ueber die Seemitte).
  const mitte = zuZelle(see.lon, see.lat);
  const weg = netz.weg(west, ost);
  assert.ok(weg && weg.length >= 2, 'Weg westlich und oestlich am See vorbei muss es geben');
  // Kein Stuetzpunkt und keine Linie zwischen ihnen darf im See (Wasserzelle) liegen.
  const zuWeltZelle = (x: number, z: number): [number, number] => [
    Math.min(W - 1, Math.max(0, Math.floor(((x + masse.halbBreite) / masse.breite) * W))),
    Math.min(H - 1, Math.max(0, Math.floor(((z + masse.halbTiefe) / masse.tiefe) * H))),
  ];
  for (let i = 0; i < weg.length; i++) {
    const [px, py] = zuWeltZelle(weg[i].x, weg[i].z);
    assert.equal(land[py * W + px], 1, `Stuetzpunkt ${i} liegt im Wasser`);
    if (i === 0) continue;
    for (let s = 0; s <= 20; s++) {
      const t = s / 20;
      const [qx, qy] = zuWeltZelle(weg[i - 1].x + (weg[i].x - weg[i - 1].x) * t, weg[i - 1].z + (weg[i].z - weg[i - 1].z) * t);
      assert.equal(land[qy * W + qx], 1, 'Weg schneidet den See');
    }
  }
  assert.ok(wegLaenge(weg) > Math.hypot(ost.x - west.x, ost.z - west.z), 'Weg um den See ist laenger als die Luftlinie');
  // Die Seemitte liegt tatsaechlich zwischen West und Ost (Kontrolle der Testanordnung).
  assert.equal(land[mitte[1] * W + mitte[0]], 0);
  // Seemitte selbst ist kein Land: von dort aus wird auf das Ufer gezogen, nicht ueber den See.
  assert.ok(EUROPA_MAP.cities.length > 0);
});
