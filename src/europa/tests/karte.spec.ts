import {describe, expect, it} from 'vitest';
import {normalisiereSuche, sucheStaedte} from '../map/suche';
import {baueAngriffsLinien, linienPunkte, type LinienStadt} from '../map/angriffe';
import {LEGENDE_NACHBARN_MAX, legendeEintraege} from '../map/legende';
import {ansichtAufBereich, ansichtAufStadt, bereichAusRingen, landBereich} from '../map/zoom';
import {schrittTraegheit, tempoAusProben} from '../map/traegheit';
import {EUROPA_MAP, EUROPA_MAP_VIEW} from '../lib/mapData';
import {lonLatToWorld} from '../lib/geo';
import {fitView, zoomLimits, type Bounds, type Insets, type Size} from '../lib/view';
import {applyCommand} from '../core/state';
import {createTestGame} from '../core/testFixture';
import type {GameState} from '../core/types';

const bounds: Bounds = {minX: 0, minY: 0, maxX: 52.33, maxY: 48};
const insets: Insets = {top: 150, right: 8, bottom: 96, left: 8};
const phone: Size = {width: 390, height: 844};

const landNamen: Record<string, string> = Object.fromEntries(EUROPA_MAP.countries.map((c) => [c.id, c.name]));

describe('Stadtsuche (mit/ohne Umlaut, Groß/Klein)', () => {
  it('normalisiert Umlaute, Akzente und Aussprache-Schreibweisen gleich', () => {
    expect(normalisiereSuche('Malmö')).toBe('malmo');
    expect(normalisiereSuche('Malmoe')).toBe('malmo');
    expect(normalisiereSuche('MALMO')).toBe('malmo');
    expect(normalisiereSuche('Düsseldorf')).toBe('dusseldorf');
    expect(normalisiereSuche('Duesseldorf')).toBe('dusseldorf');
    expect(normalisiereSuche('Zürich')).toBe('zurich');
    expect(normalisiereSuche('Šibenik')).toBe('sibenik');
    expect(normalisiereSuche('Weiß')).toBe('weiss');
    // Unsichtbare Steuerzeichen (z. B. in "Granada‎") fallen weg.
    expect(normalisiereSuche('Granada\u200e')).toBe('granada');
  });

  it('findet Malmö mit "Malmo", "Malmoe" und "malmö"', () => {
    for (const eingabe of ['Malmo', 'Malmoe', 'malmö', 'MALMÖ', 'mal']) {
      const treffer = sucheStaedte(EUROPA_MAP.cities, eingabe, landNamen);
      expect(treffer.some((c) => c.name === 'Malmö'), `Suche "${eingabe}"`).toBe(true);
    }
    // Exakter Name steht vorn.
    expect(sucheStaedte(EUROPA_MAP.cities, 'Malmo', landNamen)[0]?.name).toBe('Malmö');
  });

  it('findet Städte mit Akzenten und Sonderzeichen auch ohne Umlaut', () => {
    const namen = (eingabe: string) => sucheStaedte(EUROPA_MAP.cities, eingabe, landNamen).map((c) => c.name);
    expect(namen('Dusseldorf')).toContain('Düsseldorf');
    expect(namen('Duesseldorf')).toContain('Düsseldorf');
    expect(namen('düsseldorf')).toContain('Düsseldorf');
    expect(namen('Zurich')).toContain('Zürich');
    expect(namen('Granada')).toContain('Granada\u200e');
    expect(namen('Sibenik')).toContain('Šibenik');
  });

  it('sucht auch nach Land, begrenzt die Treffer und liefert bei leerer Eingabe nichts', () => {
    const treffer = sucheStaedte(EUROPA_MAP.cities, 'Deutschland', landNamen, 4);
    expect(treffer.length).toBeGreaterThan(0);
    expect(treffer.length).toBeLessThanOrEqual(4);
    expect(treffer.every((c) => c.country === 'DE')).toBe(true);
    expect(sucheStaedte(EUROPA_MAP.cities, '', landNamen)).toEqual([]);
    expect(sucheStaedte(EUROPA_MAP.cities, '   ', landNamen)).toEqual([]);
    expect(sucheStaedte(EUROPA_MAP.cities, 'xyzxyz', landNamen)).toEqual([]);
  });
});

describe('Zoomgrenzen und Zoom aufs Land', () => {
  it('Zoom aufs Land bleibt in den erlaubten Grenzen und zoomt mindestens um den Mindestfaktor', () => {
    const start = fitView(phone, bounds, insets);
    const limits = zoomLimits(phone, bounds, insets);
    const land: Bounds = {minX: 20, minY: 14, maxX: 30, maxY: 22};
    const ziel = ansichtAufBereich(land, phone, bounds, insets, start);
    expect(ziel.scale).toBeGreaterThanOrEqual(start.scale * 1.6 - 1e-9);
    expect(ziel.scale).toBeLessThanOrEqual(limits.max + 1e-9);
    // Das Land liegt mittig im freien Bereich (Kartenmitte auf Bildschirmmitte).
    const [sx, sy] = [((land.minX + land.maxX) / 2) * ziel.scale + ziel.tx, ((land.minY + land.maxY) / 2) * ziel.scale + ziel.ty];
    expect(sx).toBeCloseTo(insets.left + (phone.width - insets.left - insets.right) / 2, 3);
    expect(sy).toBeCloseTo(insets.top + (phone.height - insets.top - insets.bottom) / 2, 3);
  });

  it('überschreitet die Höchstgrenze nicht und kürzt ein zu großes Land auf die Startansicht', () => {
    const start = fitView(phone, bounds, insets);
    const limits = zoomLimits(phone, bounds, insets);
    let view = start;
    for (let i = 0; i < 10; i++) view = ansichtAufBereich({minX: 25, minY: 20, maxX: 26, maxY: 21}, phone, bounds, insets, view);
    expect(view.scale).toBeCloseTo(limits.max, 6);
    // Ein Land, das größer als die ganze Karte ist, kann nicht unter die Startansicht herauszoomen.
    const riesig = ansichtAufBereich({minX: -100, minY: -100, maxX: 100, maxY: 100}, phone, bounds, insets, start, 0.08, 0);
    expect(riesig.scale).toBeGreaterThanOrEqual(limits.min - 1e-9);
    expect(riesig.scale).toBeLessThanOrEqual(limits.max + 1e-9);
  });

  it('Landbereich kommt aus dem Kartenpfad und ist gültig', () => {
    const land = EUROPA_MAP.countries.find((c) => c.id === 'DE');
    expect(land).toBeDefined();
    const pfadBereich = landBereich(land!.path);
    expect(pfadBereich).not.toBeNull();
    expect(pfadBereich!.maxX).toBeGreaterThan(pfadBereich!.minX);
    expect(pfadBereich!.maxY).toBeGreaterThan(pfadBereich!.minY);
    expect(pfadBereich!.minX).toBeGreaterThanOrEqual(0);
    expect(pfadBereich!.maxY).toBeLessThanOrEqual(bounds.maxY + 1e-6);
    expect(bereichAusRingen([])).toBeNull();
  });

  it('Stadtsuche zoomt auf die Stadt, hält sie mittig und zoomt nie heraus', () => {
    const stadt = EUROPA_MAP.cities.find((c) => c.name === 'Malmö')!;
    const punkt = lonLatToWorld(stadt.lon, stadt.lat, EUROPA_MAP_VIEW);
    const start = fitView(phone, bounds, insets);
    const limits = zoomLimits(phone, bounds, insets);
    const ziel = ansichtAufStadt(punkt, phone, bounds, insets, start);
    expect(ziel.scale).toBeGreaterThan(start.scale);
    expect(ziel.scale).toBeLessThanOrEqual(limits.max + 1e-9);
    const cx = insets.left + (phone.width - insets.left - insets.right) / 2;
    const cy = insets.top + (phone.height - insets.top - insets.bottom) / 2;
    // Stadt liegt mittig, sofern die Karte dort nicht am Rand festhängt.
    expect(punkt[0] * ziel.scale + ziel.tx).toBeCloseTo(cx, 2);
    expect(punkt[1] * ziel.scale + ziel.ty).toBeCloseTo(cy, 2);
    // Schon stark hineingezoomt: Zoomstufe bleibt mindestens gleich.
    const weit = ansichtAufStadt(punkt, phone, bounds, insets, ziel);
    expect(weit.scale).toBeGreaterThanOrEqual(ziel.scale);
    expect(weit.scale).toBeLessThanOrEqual(limits.max + 1e-9);
  });
});

describe('Linien-Punkte für Angriffe', () => {
  const staedte: Record<string, LinienStadt> = {
    berlin: {id: 'berlin', lon: 13.4, lat: 52.52, ownerId: 'DE'},
    hamburg: {id: 'hamburg', lon: 9.99, lat: 53.55, ownerId: 'DE'},
    paris: {id: 'paris', lon: 2.35, lat: 48.86, ownerId: 'FR'},
    lyon: {id: 'lyon', lon: 4.84, lat: 45.76, ownerId: 'FR'},
  };
  const farben = {DE: '#ffd45c', FR: '#3b82f6'};

  it('baut für eine Belagerung eine Linie von der nächsten Angreiferstadt zum Ziel', () => {
    const linien = baueAngriffsLinien(
      [{id: 'b1', cityId: 'paris', attackerId: 'DE', defenderId: 'FR'}],
      staedte,
      EUROPA_MAP_VIEW,
      farben,
    );
    expect(linien).toHaveLength(1);
    const linie = linien[0];
    // Hamburg liegt (auf der gestauchten Karte) näher an Paris als Berlin.
    expect(linie.vonStadtId).toBe('hamburg');
    expect(linie.von).toEqual(lonLatToWorld(9.99, 53.55, EUROPA_MAP_VIEW));
    expect(linie.nach).toEqual(lonLatToWorld(2.35, 48.86, EUROPA_MAP_VIEW));
    expect(linie.angreiferFarbe).toBe('#ffd45c');
    expect(linie.verteidigerFarbe).toBe('#3b82f6');
  });

  it('lässt Belagerungen ohne Angreiferstadt oder ohne Zielstadt weg', () => {
    expect(baueAngriffsLinien([], staedte, EUROPA_MAP_VIEW, farben)).toEqual([]);
    const ohneStadt = baueAngriffsLinien(
      [{id: 'b2', cityId: 'paris', attackerId: 'PL', defenderId: 'FR'}],
      staedte,
      EUROPA_MAP_VIEW,
      farben,
    );
    expect(ohneStadt).toEqual([]);
    const ohneZiel = baueAngriffsLinien(
      [{id: 'b3', cityId: 'unbekannt', attackerId: 'DE', defenderId: 'FR'}],
      staedte,
      EUROPA_MAP_VIEW,
      farben,
    );
    expect(ohneZiel).toEqual([]);
  });

  it('kürzt die Linie an beiden Enden und setzt eine kleine Pfeilspitze ans Ziel', () => {
    const punkte = linienPunkte([0, 0], [100, 0], 8, 10, 12, 8);
    expect(punkte).not.toBeNull();
    expect(punkte!.start[0]).toBeCloseTo(8, 6);
    expect(punkte!.start[1]).toBeCloseTo(0, 6);
    // Spitze zeigt zum Ziel, 10 px davor.
    expect(punkte!.spitze[0][0]).toBeCloseTo(90, 6);
    expect(punkte!.spitze[0][1]).toBeCloseTo(0, 6);
    // Flügel liegen 12 px zurück und je 4 px nach oben/unten.
    expect(punkte!.spitze[1][0]).toBeCloseTo(78, 6);
    expect(punkte!.spitze[2][0]).toBeCloseTo(78, 6);
    expect(Math.abs(punkte!.spitze[1][1])).toBeCloseTo(4, 6);
    expect(Math.abs(punkte!.spitze[2][1])).toBeCloseTo(4, 6);
    // Das Linienende liegt zwischen Start und Pfeilspitze, nicht hinter der Spitze.
    expect(punkte!.linienEnde[0]).toBeGreaterThan(punkte!.start[0]);
    expect(punkte!.linienEnde[0]).toBeLessThan(punkte!.spitze[0][0]);
    // Sehr kurze Strecke: keine Linie.
    expect(linienPunkte([0, 0], [10, 0], 8, 10, 12, 8)).toBeNull();
    expect(linienPunkte([5, 5], [5, 5])).toBeNull();
  });

  it('Pfeilspitze stimmt auch bei schräger Strecke (rechter Winkel zur Linie)', () => {
    const punkte = linienPunkte([10, 10], [110, 110], 0, 0, 10, 8)!;
    const [spitze, links, rechts] = punkte.spitze;
    const basisMitte = [(links[0] + rechts[0]) / 2, (links[1] + rechts[1]) / 2];
    const richtung = [spitze[0] - basisMitte[0], spitze[1] - basisMitte[1]];
    const fluegel = [links[0] - rechts[0], links[1] - rechts[1]];
    expect(richtung[0] * fluegel[0] + richtung[1] * fluegel[1]).toBeCloseTo(0, 6);
    expect(Math.hypot(fluegel[0], fluegel[1])).toBeCloseTo(8, 6);
    expect(Math.hypot(richtung[0], richtung[1])).toBeCloseTo(10, 6);
  });
});

describe('Legenden-Auswahl', () => {
  function gameMitNachbarn(): GameState {
    const game = createTestGame();
    for (const [id, name, countryId] of [
      ['AT', 'Österreich', 'AT'],
      ['CH', 'Schweiz', 'CH'],
      ['CZ', 'Tschechien', 'CZ'],
      ['NL', 'Niederlande', 'NL'],
    ] as const) {
      game.nations[id] = {...game.nations.FR, id, name, countryId, playerId: `p${id}`, color: '#64748b'};
    }
    return game;
  }

  it('zeigt bei Frieden das eigene Land und höchstens 5 Nachbarn mit Farbe', () => {
    const game = gameMitNachbarn();
    const lage = legendeEintraege(game, 'DE', {DE: '#ffd45c', FR: '#3b82f6', PL: '#ef4444'});
    expect(lage.modus).toBe('nachbarn');
    expect(lage.titel).toBe('Deine Nachbarn');
    expect(lage.eintraege[0]).toMatchObject({id: 'DE', status: 'eigen', farbe: '#ffd45c', statusText: 'Dein Land'});
    expect(lage.eintraege.length).toBeLessThanOrEqual(1 + LEGENDE_NACHBARN_MAX);
    const nachbarn = lage.eintraege.slice(1);
    expect(nachbarn.length).toBe(5);
    expect(nachbarn.every((e) => e.status === 'nachbar')).toBe(true);
    expect(nachbarn.find((e) => e.id === 'FR')?.farbe).toBe('#3b82f6');
    expect(new Set(nachbarn.map((e) => e.id)).size).toBe(nachbarn.length);
    expect(nachbarn.some((e) => e.id === 'DE')).toBe(false);
  });

  it('zeigt bei Krieg die Kriegsparteien statt der Nachbarn', () => {
    const game = gameMitNachbarn();
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'PL'}).ok).toBe(true);
    const lage = legendeEintraege(game, 'DE', {DE: '#ffd45c', FR: '#3b82f6', PL: '#ef4444'});
    expect(lage.modus).toBe('krieg');
    expect(lage.titel).toBe('Kriegsparteien');
    expect(lage.eintraege.map((e) => e.id)).toEqual(['DE', 'FR', 'PL']);
    expect(lage.eintraege.map((e) => e.status)).toEqual(['eigen', 'krieg', 'krieg']);
    expect(lage.eintraege.map((e) => e.statusText)).toEqual(['Dein Land', 'Krieg', 'Krieg']);
    expect(lage.eintraege[1].farbe).toBe('#3b82f6');
    expect(lage.eintraege[2].farbe).toBe('#ef4444');
  });

  it('markiert Verbündete und kommt ohne Spielstand klar', () => {
    const game = gameMitNachbarn();
    game.relations['DE|FR'] = {
      a: 'DE',
      b: 'FR',
      status: 'allied',
      trust: 80,
      sinceTick: 0,
      warStartTick: null,
      truceUntilTick: 0,
      betrayal: null,
      allianceOffer: null,
      peaceOffers: [],
    };
    const lage = legendeEintraege(game, 'DE', {});
    expect(lage.eintraege.find((e) => e.id === 'FR')).toMatchObject({status: 'buendnis', statusText: 'Verbündet'});
    expect(legendeEintraege(null, 'DE', {})).toEqual({modus: 'leer', titel: 'Legende', eintraege: []});
    expect(legendeEintraege(game, null, {})).toEqual({modus: 'leer', titel: 'Legende', eintraege: []});
  });
});

describe('Trägheit beim Schieben', () => {
  it('schätzt das Tempo aus den letzten Bewegungen', () => {
    const tempo = tempoAusProben([
      {x: 0, y: 0, t: 0},
      {x: 100, y: 50, t: 50},
      {x: 120, y: 60, t: 70},
      {x: 140, y: 70, t: 80},
    ]);
    expect(tempo.vx).toBeCloseTo(140 / 80, 6);
    expect(tempo.vy).toBeCloseTo(70 / 80, 6);
    // Alte Proben außerhalb des Zeitfensters zählen nicht.
    const alt = tempoAusProben([
      {x: 0, y: 0, t: 0},
      {x: 500, y: 500, t: 10},
      {x: 520, y: 510, t: 200},
      {x: 530, y: 515, t: 210},
    ]);
    expect(alt.vx).toBeCloseTo(1, 6);
    expect(tempoAusProben([])).toEqual({vx: 0, vy: 0});
    expect(tempoAusProben([{x: 1, y: 1, t: 5}])).toEqual({vx: 0, vy: 0});
  });

  it('läuft mit abnehmendem Tempo aus und stoppt irgendwann', () => {
    let tempo = {vx: 1.2, vy: -0.6};
    let summeX = 0;
    let summeY = 0;
    let schritte = 0;
    let aktiv = true;
    while (aktiv && schritte < 600) {
      const schritt = schrittTraegheit(tempo, 16.67);
      expect(Math.abs(schritt.vx)).toBeLessThanOrEqual(Math.abs(tempo.vx));
      summeX += schritt.dx;
      summeY += schritt.dy;
      tempo = {vx: schritt.vx, vy: schritt.vy};
      aktiv = schritt.aktiv;
      schritte += 1;
    }
    expect(aktiv).toBe(false);
    expect(schritte).toBeGreaterThan(5);
    expect(schritte).toBeLessThan(600);
    expect(summeX).toBeGreaterThan(0);
    expect(summeY).toBeLessThan(0);
    // Ohne Zeit vergeht nichts.
    const nullSchritt = schrittTraegheit({vx: 1, vy: 0}, 0);
    expect(nullSchritt.dx).toBe(0);
    expect(nullSchritt.dy).toBe(0);
    // Große Sprünge (z. B. Tab hing) werden auf 50 ms begrenzt.
    const sprung = schrittTraegheit({vx: 1, vy: 0}, 5000);
    expect(sprung.dx).toBeLessThan(50);
  });
});
