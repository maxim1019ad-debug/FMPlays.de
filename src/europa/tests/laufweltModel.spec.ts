import {describe, expect, it} from 'vitest';
import {createGame} from '../core/state';
import {buildGameSetup} from '../game/setup';
import {buildNationColors} from '../game/uiModel';
import {
  LAUFWELT_STANDARD_LAND,
  baueStaedteAnzeige,
  laufweltLandId,
  maennerAnzahl,
  startStadtFuerLaufwelt,
  truppenAnzahl,
} from '../game/laufweltModel';
import {EUROPA_MAP} from '../lib/mapData';

describe('Laufwelt-Daten (laufweltModel)', () => {
  it('summiert die Truppen einer Stadt', () => {
    expect(truppenAnzahl({})).toBe(0);
    expect(truppenAnzahl({infantry: 3, tank: 2})).toBe(5);
  });

  it('rechnet die Mannstärke der Truppen aus der Einheitentabelle (v4.1)', () => {
    expect(maennerAnzahl({})).toBe(0);
    expect(maennerAnzahl({infantry: 3, tank: 1})).toBe(3500);
    expect(maennerAnzahl({aircraft: 1})).toBe(300);
    // Reine Anzeige: die Zahl der Einheiten bleibt, wie sie ist.
    const units = {infantry: 2, artillery: 1};
    maennerAnzahl(units);
    expect(units).toEqual({infantry: 2, artillery: 1});
  });

  it('liefert Figuren-Grundlage (Mannstärke) und Resttage der Baustelle je Stadt (v4.1)', () => {
    const game = createGame(buildGameSetup('DE'));
    const colors = buildNationColors(Object.keys(game.nations), 'DE');
    const berlin = game.cities[game.nations.DE.capitalCityId];
    berlin.units = {infantry: 3, tank: 1};
    game.builds = [
      {id: 'b1', nationId: 'DE', cityId: berlin.id, unit: 'infantry', ticksLeft: 2, totalTicks: 2},
      {id: 'b2', nationId: 'DE', cityId: berlin.id, unit: 'tank', ticksLeft: 5, totalTicks: 3},
    ];
    const eintrag = baueStaedteAnzeige(EUROPA_MAP.cities, game, colors).find((s) => s.id === berlin.id);
    expect(eintrag?.maenner).toBe(3500);
    expect(eintrag?.baustelle).toBe(5); // laengste laufende Bauzeit in der Stadt
    const ohneBau = baueStaedteAnzeige(EUROPA_MAP.cities, game, colors).find((s) => s.id !== berlin.id && s.baustelle !== undefined);
    expect(ohneBau).toBeUndefined();
    game.builds = [];
    expect(baueStaedteAnzeige(EUROPA_MAP.cities, game, colors).find((s) => s.id === berlin.id)?.baustelle).toBeUndefined();
    // Ohne Spielstand keine Figuren, keine Baustelle.
    const frei = baueStaedteAnzeige(EUROPA_MAP.cities, null, {});
    expect(frei.every((s) => s.maenner === undefined && s.baustelle === undefined)).toBe(true);
  });

  it('Städte zeigen Besitzerfarbe, Stufe und Truppen wie das Stadtpanel', () => {
    const game = createGame(buildGameSetup('DE'));
    const colors = buildNationColors(Object.keys(game.nations), 'DE');
    const berlin = game.cities[game.nations.DE.capitalCityId];
    berlin.level = 4;
    berlin.units = {infantry: 3, tank: 1};

    const anzeige = baueStaedteAnzeige(EUROPA_MAP.cities, game, colors);
    expect(anzeige).toHaveLength(EUROPA_MAP.cities.length);
    const eintrag = anzeige.find((s) => s.id === berlin.id);
    expect(eintrag).toMatchObject({farbe: colors.DE, stufe: 4, truppen: 4, landId: 'DE', name: berlin.name});

    // Besitzerwechsel: Farbe kommt aus dem Spielstand, nicht aus der Karte.
    berlin.ownerId = 'FR';
    const nachWechsel = baueStaedteAnzeige(EUROPA_MAP.cities, game, colors).find((s) => s.id === berlin.id);
    expect(nachWechsel?.farbe).toBe(colors.FR);
  });

  it('ohne Spielstand bleiben die Städte neutral', () => {
    const anzeige = baueStaedteAnzeige(EUROPA_MAP.cities, null, {});
    expect(anzeige).toHaveLength(EUROPA_MAP.cities.length);
    expect(anzeige.every((s) => s.farbe === null && s.truppen === undefined && s.stufe === undefined)).toBe(true);
  });

  it('Startpunkt: zuletzt gewählte Stadt vor eigener Hauptstadt, sonst Kartenmitte', () => {
    const mitte = {lat: 50, lon: 10};
    const berlin = startStadtFuerLaufwelt('DE', EUROPA_MAP.cities, null, mitte);
    expect(berlin.lat).toBeCloseTo(52.52, 1);
    expect(berlin.lon).toBeCloseTo(13.405, 1);

    const paris = EUROPA_MAP.cities.find((c) => c.name === 'Paris');
    if (!paris) throw new Error('Paris fehlt');
    expect(startStadtFuerLaufwelt('DE', EUROPA_MAP.cities, paris.id, mitte)).toEqual({lat: paris.lat, lon: paris.lon});

    expect(startStadtFuerLaufwelt('XX', EUROPA_MAP.cities, null, mitte)).toEqual(mitte);
  });

  it('Land für die Laufwelt: eigenes Land im Spiel, sonst angetipptes Land oder Deutschland', () => {
    expect(laufweltLandId('game', 'FR', 'IT')).toBe('FR');
    expect(laufweltLandId('view', null, 'IT')).toBe('IT');
    expect(laufweltLandId('view', null, null)).toBe(LAUFWELT_STANDARD_LAND);
  });
});
