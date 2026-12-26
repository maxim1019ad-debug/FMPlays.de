import * as THREE from 'three';
import {describe, expect, it} from 'vitest';
import {
  LABEL_ATLAS_BREITE,
  LABEL_ATLAS_HOEHE,
  LABEL_FERN_ZOOM,
  LABEL_HOEHE_PX,
  LABEL_KARTE_MAX,
  LABEL_MAX,
  LABEL_PUNKT_PX,
  LABEL_SCHRIFT_PX,
  LABEL_SKALA,
  LABEL_TREFFER_PX,
  erstelleLabelAtlas,
  erstelleLabelNetz,
  erstelleTextAtlas,
  labelWichtigkeit,
  nurHauptstaedte,
  waehleSichtbareLabels,
  type LabelAtlas,
  type LabelKandidat,
} from '../world/staedteLabels';
import {
  KARTE_STADT_TREFFER_PX,
  KARTE_STADT_TREFFER_TOUCH_PX,
  TREFFER_RADIUS_PX,
  lonLatZuWelt,
  staedteAnkerHoehe,
  staedteTreffer,
  type StadtAnzeige,
} from '../world/staedteMathe';

const flaeche = {links: 6, rechts: 384, oben: 64, unten: 740};

function kand(index: number, x: number, y: number, wichtigkeit: number): LabelKandidat {
  return {index, x, y, links: -10, rechts: 70, hoehe: 24, wichtigkeit};
}

describe('Stadttreffer v8.1 (Karte: nur der Stadtpunkt, nicht die halbe Karte)', () => {
  it('trifft in der Karte mit der Maus nur 8 px, mit dem Finger 40 px (v9.0), im Laufen 22 px', () => {
    expect(KARTE_STADT_TREFFER_PX).toBeLessThan(TREFFER_RADIUS_PX);
    expect(KARTE_STADT_TREFFER_PX).toBeGreaterThanOrEqual(4);
    expect(KARTE_STADT_TREFFER_TOUCH_PX).toBeGreaterThanOrEqual(38);
    expect(KARTE_STADT_TREFFER_TOUCH_PX).toBeLessThanOrEqual(42);
    const stadt: StadtAnzeige = {id: 'berlin', name: 'Berlin', lat: 52.52, lon: 13.405, einwohner: 3_700_000, landId: 'DE', farbe: '#ffd45c'};
    const w = lonLatZuWelt(stadt.lon, stadt.lat);
    const kamera = new THREE.PerspectiveCamera(50, 1280 / 720, 0.1, 2000);
    kamera.position.set(w.x, 40, w.z);
    kamera.up.set(0, 0, -1);
    kamera.lookAt(w.x, 0, w.z);
    kamera.updateMatrixWorld();
    const p = new THREE.Vector3(w.x, staedteAnkerHoehe(stadt), w.z).project(kamera);
    const sx = ((p.x + 1) / 2) * 1280;
    const sy = ((1 - p.y) / 2) * 720;
    expect(staedteTreffer([stadt], sx, sy, 1280, 720, kamera, KARTE_STADT_TREFFER_PX, [])).toBe('berlin');
    // 15 px daneben: im Laufen noch Treffer (22 px), in der Karte freie Flaeche (kein Treffer).
    expect(staedteTreffer([stadt], sx + 15, sy, 1280, 720, kamera, TREFFER_RADIUS_PX, [])).toBe('berlin');
    expect(staedteTreffer([stadt], sx + 15, sy, 1280, 720, kamera, KARTE_STADT_TREFFER_PX, [])).toBeNull();
    // v9.0: Finger trifft die naechste Stadt im 40-px-Umkreis (deutlich mehr als 24 px).
    expect(staedteTreffer([stadt], sx + 15, sy, 1280, 720, kamera, KARTE_STADT_TREFFER_TOUCH_PX, [])).toBe('berlin');
    expect(staedteTreffer([stadt], sx + 34, sy, 1280, 720, kamera, KARTE_STADT_TREFFER_TOUCH_PX, [])).toBe('berlin');
    expect(staedteTreffer([stadt], sx + 43, sy, 1280, 720, kamera, KARTE_STADT_TREFFER_TOUCH_PX, [])).toBeNull();
  });
});

describe('Stadtschilder v4.0 (ein Atlas, ein Netz)', () => {
  it('Maße liegen in der Vorgabe: Höhe 20 bis 26 px, Schrift 13 bis 16 px fett, Punkt 8 bis 10 px, 44 px Trefferfläche', () => {
    expect(LABEL_HOEHE_PX).toBeGreaterThanOrEqual(20);
    expect(LABEL_HOEHE_PX).toBeLessThanOrEqual(26);
    expect(LABEL_SCHRIFT_PX).toBeGreaterThanOrEqual(13);
    expect(LABEL_SCHRIFT_PX).toBeLessThanOrEqual(16);
    expect(LABEL_PUNKT_PX).toBeGreaterThanOrEqual(8);
    expect(LABEL_PUNKT_PX).toBeLessThanOrEqual(10);
    expect(LABEL_TREFFER_PX * 2).toBe(44);
    // v5.7: größerer Atlas für 327 Städte (plus Truppenzahl-Fassung).
    expect(LABEL_ATLAS_BREITE).toBe(4096);
    expect(LABEL_ATLAS_HOEHE).toBe(1536);
    expect(LABEL_SKALA).toBeGreaterThan(1);
    expect(LABEL_MAX).toBeLessThanOrEqual(60);
    expect(LABEL_KARTE_MAX).toBeGreaterThanOrEqual(LABEL_MAX);
  });

  it('Wichtigkeit: Hauptstadt vor großer Stadt vor Rest', () => {
    expect(labelWichtigkeit(true, 1000)).toBeGreaterThan(labelWichtigkeit(false, 15_000_000));
    expect(labelWichtigkeit(false, 500_000)).toBeGreaterThan(labelWichtigkeit(false, 50_000));
    expect(labelWichtigkeit(false, 50_000)).toBeGreaterThan(labelWichtigkeit(false, 0));
    expect(labelWichtigkeit(false, NaN)).toBe(0);
  });

  it('aus der Ferne nur Hauptstädte', () => {
    expect(LABEL_FERN_ZOOM).toBeGreaterThan(1);
    expect(nurHauptstaedte(true, 1)).toBe(true);
    expect(nurHauptstaedte(true, 1.4)).toBe(true);
    expect(nurHauptstaedte(true, 2)).toBe(false);
    expect(nurHauptstaedte(false, 1)).toBe(false);
    expect(nurHauptstaedte(false, 2)).toBe(false);
  });

  it('Überlappung: wichtigstes Schild bleibt am Anker, Verlierer rücken nach oben (v5.7)', () => {
    // Zwei Schilder übereinander: die Hauptstadt gewinnt den Anker, die größere Stadt daneben bleibt;
    // das verdeckte Schild rückt eine Schildhöhe nach oben, statt zu verschwinden.
    const gross = kand(1, 100, 300, 5_000_000);
    const haupt = kand(2, 110, 305, labelWichtigkeit(true, 50_000));
    const daneben = kand(3, 250, 300, 1_000_000);
    const versatz = new Map<number, number>();
    const sicht = waehleSichtbareLabels([gross, haupt, daneben], flaeche, 40, undefined, undefined, versatz);
    expect(sicht).toContain(2);
    expect(sicht).toContain(3);
    expect(sicht).toContain(1);
    // Reihenfolge: wichtigstes zuerst.
    expect(sicht[0]).toBe(2);
    // Die Hauptstadt bleibt am Anker, das verdeckte Schild rückt nach oben.
    expect(versatz.get(2) ?? 0).toBe(0);
    expect(versatz.get(1) ?? 0).toBeLessThan(0);
    expect(versatz.get(3) ?? 0).toBeLessThanOrEqual(0);
  });

  it('zeigt höchstens maxAnzahl Schilder und blendet Schilder außerhalb der Fläche aus', () => {
    const liste: LabelKandidat[] = [];
    for (let i = 0; i < 80; i++) liste.push(kand(i, 20 + (i % 5) * 72, 90 + Math.floor(i / 5) * 30, 1000 - i));
    const versatz = new Map<number, number>();
    const sicht = waehleSichtbareLabels(liste, flaeche, 10, undefined, undefined, versatz);
    expect(sicht.length).toBe(10);
    // Keine zwei sichtbaren Schilder überlappen (auch nicht nach dem Hochrücken).
    const orte = sicht.map((i) => ({...liste[i], y: liste[i].y + (versatz.get(i) ?? 0)}));
    for (let a = 0; a < orte.length; a++) {
      for (let b = a + 1; b < orte.length; b++) {
        const A = orte[a];
        const B = orte[b];
        const ueberlappt = A.x + A.links - 2 < B.x + B.rechts && A.x + A.rechts + 2 > B.x + B.links && Math.abs(A.y - B.y) < A.hoehe + 2;
        expect(ueberlappt).toBe(false);
      }
    }
    // Ganz oben (über der Fläche) und ganz unten wird nichts gesetzt.
    expect(waehleSichtbareLabels([kand(0, 100, 20, 10), kand(1, 100, 800, 10)], flaeche, 10)).toEqual([]);
  });

  it('Netz: EIN Flächennetz für alle Schilder, je Stadt normale und Truppen-Fassung (v4.1)', () => {
    const eintraege = [0, 1, 2].map(() => ({u0: 0, v0: 0, u1: 0.1, v1: 0.05, linksPx: -9, rechtsPx: 61, hoehePx: 24}));
    const truppen = [0, 1, 2].map((i) => (i === 1 ? {u0: 0, v0: 0, u1: 0.2, v1: 0.05, linksPx: -9, rechtsPx: 95, hoehePx: 24} : null));
    const atlas: LabelAtlas = {textur: null as unknown as THREE.CanvasTexture, eintraege, eintraegeTruppen: truppen, anzahl: 3, entfernen(): void {}};
    const anker = new Float32Array([0, 2.8, 0, 10, 2.8, 0, 20, 2.8, 0]);
    const netz = erstelleLabelNetz(atlas, anker);
    const geo = netz.mesh.geometry;
    expect(geo.getAttribute('position').count).toBe(24);
    expect(geo.getIndex()?.count).toBe(36);
    expect(netz.mesh.frustumCulled).toBe(false);
    expect((netz.mesh.material as THREE.ShaderMaterial).transparent).toBe(true);
    expect((netz.mesh.material as THREE.ShaderMaterial).depthTest).toBe(false);
    // Alle Schilder hängen am selben Netz (ein Zeichenaufruf).
    expect(netz.mesh).toBeInstanceOf(THREE.Mesh);
    // Sichtbarkeitswert je Eckpunkt (8 je Stadt: 4 normal, 4 mit Truppenzahl).
    expect(netz.sicht.length).toBe(24);
    expect(Array.from(netz.sicht)).toEqual(new Array(24).fill(0));
    expect(geo.getAttribute('aSicht').count).toBe(24);
    netz.setzeSicht(1, true);
    expect(Array.from(netz.sicht.slice(8, 12))).toEqual([1, 1, 1, 1]);
    expect(Array.from(netz.sicht.slice(12, 16))).toEqual([0, 0, 0, 0]);
    // Fassung mit Truppenzahl: normale Fassung aus, breite Fassung an (95 px rechts).
    netz.setzeSicht(1, true, true);
    expect(Array.from(netz.sicht.slice(8, 12))).toEqual([0, 0, 0, 0]);
    expect(Array.from(netz.sicht.slice(12, 16))).toEqual([1, 1, 1, 1]);
    expect(netz.sicht[0]).toBe(0);
    netz.setzeSicht(9, true); // außerhalb: kein Fehler
    netz.sichtUebertragen();
    netz.setzeAufloesung(390, 844);
    expect(((netz.mesh.material as THREE.ShaderMaterial).uniforms.uAufloesung.value as THREE.Vector2).x).toBe(390);
  });

  it('Truppenzahl nur wenn Platz ist: erst breite Fassung, Verlierer bekommen das normale Schild (v4.1)', () => {
    // Zwei Städte: links (b, x 60) und rechts (c, x 140). Mit Truppenzahl (95 px breit) überlappt
    // b das wichtigere c (131 bis 235), normal (61 px breit, bis 121) nicht.
    const b = {...kand(1, 60, 300, 10), links: -9, rechts: 61};
    const c = {...kand(3, 140, 300, 20), links: -9, rechts: 61};
    const mit: LabelKandidat[] = [
      {...b, rechts: 95, truppen: true},
      {...c, rechts: 95, truppen: true},
    ];
    const belegt: {links: number; rechts: number; oben: number; unten: number}[] = [];
    // Die breite Fassung mit Truppenzahl bleibt streng (ohne Versatz): wer überlappt, wird ausgeblendet.
    const sichtMit = waehleSichtbareLabels(mit, flaeche, 70, belegt);
    expect(sichtMit).toEqual([3]);
    expect(belegt.length).toBe(1);
    const rest = waehleSichtbareLabels([b], flaeche, 70 - sichtMit.length, belegt);
    expect(rest).toEqual([1]);
    expect(belegt.length).toBe(2);
    // Ohne belegte Flächen (Laufmodus) gibt es nur die normale Fassung, beide haben Platz.
    expect(waehleSichtbareLabels([b, c], flaeche, 70)).toEqual([3, 1]);
  });

  it('Atlas braucht DOM (in Node null), leere Stadtliste ist erlaubt', () => {
    expect(erstelleLabelAtlas([{name: 'Berlin', farbe: null, capital: true}])).toBeNull();
    expect(erstelleTextAtlas(['noch 1 Tag'])).toBeNull();
  });
});
