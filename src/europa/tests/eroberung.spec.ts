import {describe, expect, it} from 'vitest';
import {applyCommand, stepTick} from '../core/state';
import {createTestGame} from '../core/testFixture';
import {tonFuerEreignisse} from '../audio/ereignisse';
import {EUROPA_MAP} from '../lib/mapData';
import {erobereStadt, istHauptstadtDesBesitzers, tonFuerEroberung, waehleNeueHauptstadt} from '../game/eroberung';
import {baueStaedteAnzeige} from '../game/laufweltModel';
import {armeLage, bauLage} from '../game/panelModel';
import {buildNationColors} from '../game/uiModel';

/** Krieg Deutschland gegen Frankreich, Auftraege in Paris, ein Angriff aus Paris unterwegs. */
function kriegsLage() {
  const game = createTestGame();
  game.nations.DE.money = 10000;
  game.nations.DE.manpower = 100000;
  game.nations.FR.money = 10000;
  game.nations.FR.manpower = 100000;
  expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
  expect(applyCommand(game, 'p2', {type: 'buildUnit', cityId: 'paris', unit: 'infantry', count: 2}).ok).toBe(true);
  expect(applyCommand(game, 'p2', {type: 'attackCity', fromCityId: 'paris', toCityId: 'berlin', units: {infantry: 1}}).ok).toBe(true);
  return game;
}

describe('Eroberung (game/eroberung)', () => {
  it('gewonnen: Stadt wechselt Besitzer, Meldung landet in der Ereignisliste', () => {
    const game = kriegsLage();
    const folge = erobereStadt(game, 'paris', 'DE', {infantry: 7}, 'FR');
    expect(folge).not.toBeNull();
    expect(game.cities.paris.ownerId).toBe('DE');
    expect(game.cities.paris.units).toEqual({infantry: 7});
    expect(folge?.meldung).toBe('Deutschland erobert Paris');
    expect(folge?.ereignisText).toBe('Deutschland erobert Paris von Frankreich.');
    const capture = game.events[game.events.length - 1];
    expect(capture).toMatchObject({type: 'capture', text: 'Deutschland erobert Paris von Frankreich.', actorId: 'DE', targetId: 'FR', cityId: 'paris'});
    // Die Meldung ist die letzte in der Liste und damit der Text der News-Leiste.
    expect(game.events[game.events.length - 1]?.text).toContain('Deutschland erobert Paris');
    // Ton: beteiligt und kein Kriegsende -> Angriff; Unbeteiligte bleiben still.
    expect(tonFuerEroberung(folge!, 'DE')).toBe('angriff');
    expect(tonFuerEroberung(folge!, 'FR')).toBe('angriff');
    expect(tonFuerEroberung(folge!, 'PL')).toBeNull();
    expect(tonFuerEroberung(folge!, null)).toBeNull();
  });

  it('verloren: Panel-Wechsel und Ton fuer den Verlierer', () => {
    const game = kriegsLage();
    // Lyon ist nicht die Hauptstadt: kein Goldring-Umzug, keine Annexion.
    const folge = erobereStadt(game, 'lyon', 'DE', {infantry: 3}, 'FR');
    expect(folge?.hauptstadtErobert).toBe(false);
    expect(folge?.neueHauptstadtId).toBeNull();
    expect(folge?.annexion).toBe(false);
    expect(game.nations.FR.capitalCityId).toBe('paris');
    expect(tonFuerEroberung(folge!, 'FR')).toBe('angriff');

    // Verlorene Stadt verschwindet aus den eigenen Panels und taucht beim neuen Besitzer auf.
    const bauFR = bauLage(game, 'FR');
    const bauDE = bauLage(game, 'DE');
    expect(bauFR.staedte.map((s) => s.cityId)).toEqual(['paris']);
    expect(bauDE.staedte.map((s) => s.cityId)).toContain('lyon');
    expect(armeLage(game, 'FR').staedte.map((s) => s.cityId)).toEqual(['paris']);
    expect(armeLage(game, 'DE').staedte.map((s) => s.cityId)).toContain('lyon');
  });

  it('Hauptstadt: Goldring wandert mit, Hauptstadtfarbe und 3D-Anzeige wechseln', () => {
    const game = kriegsLage();
    expect(istHauptstadtDesBesitzers(game, 'paris')).toBe(true);
    const folge = erobereStadt(game, 'paris', 'DE', {infantry: 7}, 'FR');
    expect(folge?.hauptstadtErobert).toBe(true);
    expect(folge?.alteHauptstadtId).toBe('paris');
    // Paris ist keine Hauptstadt mehr; Lyon ist die neue Hauptstadt Frankreichs.
    expect(game.nations.FR.capitalCityId).toBe('lyon');
    expect(folge?.neueHauptstadtId).toBe('lyon');
    expect(folge?.neueHauptstadtName).toBe('Lyon');
    expect(istHauptstadtDesBesitzers(game, 'paris')).toBe(false);
    expect(istHauptstadtDesBesitzers(game, 'lyon')).toBe(true);
    expect(waehleNeueHauptstadt(game, 'FR')?.id).toBe('lyon');

    // 2D/3D-Daten: Farbe und Hauptstadt-Merkmal der Stadt wechseln sofort.
    // Karten-Staedte: c20 = Paris, c21 = Lyon, c51 = Berlin.
    game.cities.c20 = {...game.cities.paris, id: 'c20'};
    game.cities.c21 = {...game.cities.lyon, id: 'c21'};
    game.cities.c51 = {...game.cities.berlin, id: 'c51'};
    game.nations.FR.capitalCityId = 'c21';
    game.nations.DE.capitalCityId = 'c51';
    const farben = buildNationColors(['DE', 'FR', 'PL'], 'DE');
    const anzeige = baueStaedteAnzeige(EUROPA_MAP.cities, game, farben);
    const paris = anzeige.find((s) => s.id === 'c20');
    const lyon = anzeige.find((s) => s.id === 'c21');
    const berlin = anzeige.find((s) => s.id === 'c51');
    expect(paris?.name).toBe('Paris');
    expect(paris?.farbe).toBe(farben.DE);
    expect(paris?.capital).toBe(false);
    expect(lyon?.farbe).toBe(farben.FR);
    expect(lyon?.capital).toBe(true);
    expect(berlin?.farbe).toBe(farben.DE);
    expect(berlin?.capital).toBe(true);
  });

  it('Auftrag bricht ab: Bauauftraege und Truppenauftraege der verlorenen Stadt mit Hinweis', () => {
    const game = kriegsLage();
    const folge = erobereStadt(game, 'paris', 'DE', {infantry: 7}, 'FR');
    expect(folge?.abgebrochen.map((a) => a.art)).toEqual(['bau', 'armee']);
    // Keine Bauauftraege und keine Missionen des alten Besitzers aus Paris mehr offen.
    expect(game.builds.filter((order) => order.nationId === 'FR' && order.cityId === 'paris')).toHaveLength(0);
    expect(game.missions.filter((m) => m.nationId === 'FR' && m.fromCityId === 'paris')).toHaveLength(0);
    // Hinweise stehen in der Ereignisliste (cancelled) und nennen Stadt und neuen Besitzer.
    const abbrueche = game.events.filter((e) => e.type === 'cancelled');
    // 2 Bauauftraege (Infanterie zusammengefasst) + 1 Truppenauftrag = 2 Hinweise.
    expect(abbrueche).toHaveLength(2);
    expect(abbrueche.some((e) => e.text.includes('Bauauftrag in Paris bricht ab') && e.text.includes('Deutschland'))).toBe(true);
    expect(abbrueche.some((e) => e.text.includes('aus Paris bricht ab') && e.text.includes('Deutschland'))).toBe(true);
    // Die Ereignisse stehen vor der Eroberungsmeldung; News-Leiste zeigt die Eroberung.
    expect(game.events[game.events.length - 1]?.type).toBe('capture');
    // Andere Auftraege (Polen) bleiben unberuehrt.
    expect(game.builds.filter((order) => order.nationId === 'PL')).toHaveLength(0);
  });

  it('letzte Stadt: Annexion beendet den Krieg -> Friedens-Ton statt Angriff', () => {
    const game = kriegsLage();
    // Frankreich bleiben nur Lyon (nach Verlust von Paris).
    erobereStadt(game, 'paris', 'DE', {infantry: 7}, 'FR');
    const letzte = erobereStadt(game, 'lyon', 'DE', {infantry: 5}, 'FR');
    expect(letzte?.annexion).toBe(true);
    expect(tonFuerEroberung(letzte!, 'DE')).toBe('frieden');
    expect(tonFuerEroberung(letzte!, 'FR')).toBe('frieden');
  });

  it('Kampf im Tick: gewonnener Angriff erobert die Stadt und zieht alle Folgen nach', () => {
    const game = createTestGame();
    game.cities.berlin.units = {infantry: 30};
    game.cities.paris.units = {}; // Niemand verteidigt Paris: Stadt faellt beim Eintreffen.
    game.nations.DE.money = 10000;
    game.nations.DE.manpower = 100000;
    game.nations.FR.money = 10000;
    game.nations.FR.manpower = 100000;
    expect(applyCommand(game, 'p1', {type: 'declareWar', targetNationId: 'FR'}).ok).toBe(true);
    expect(applyCommand(game, 'p2', {type: 'buildUnit', cityId: 'paris', unit: 'infantry', count: 1}).ok).toBe(true);
    expect(applyCommand(game, 'p1', {type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris', units: {infantry: 20}}).ok).toBe(true);
    stepTick(game);

    expect(game.cities.paris.ownerId).toBe('DE');
    expect(game.events.some((e) => e.type === 'capture' && e.text === 'Deutschland erobert Paris von Frankreich.')).toBe(true);
    // Hauptstadt verloren -> Lyon ist jetzt Frankreichs Hauptstadt.
    expect(game.nations.FR.capitalCityId).toBe('lyon');
    // Bauauftrag in Paris brach ab.
    expect(game.builds.filter((order) => order.cityId === 'paris' && order.nationId === 'FR')).toHaveLength(0);
    expect(game.events.some((e) => e.type === 'cancelled' && e.text.includes('Bauauftrag in Paris bricht ab'))).toBe(true);
    // Panels: Paris ist raus bei Frankreich, dabei bei Deutschland.
    expect(bauLage(game, 'FR').staedte.map((s) => s.cityId)).toEqual(['lyon']);
    expect(bauLage(game, 'DE').staedte.map((s) => s.cityId)).toContain('paris');
  });

  it('Ereignis-Ton: Eroberung klingt als Angriff, Annexion als Frieden (nur ein Ton)', () => {
    const game = kriegsLage();
    const vorher = game.events.length;
    erobereStadt(game, 'paris', 'DE', {infantry: 7}, 'FR');
    const nurEroberung = game.events.slice(vorher);
    expect(tonFuerEreignisse(nurEroberung, 'DE')).toEqual(['angriff']);
    expect(tonFuerEreignisse(nurEroberung, 'PL')).toEqual([]);

    // Letzte Stadt erobern + Annexion im selben Tick: zusammen nur der Friedens-Ton.
    const vorAnnex = game.events.length;
    erobereStadt(game, 'lyon', 'DE', {infantry: 5}, 'FR');
    game.nations.FR.active = false;
    game.events.push({
      tick: game.tick,
      type: 'annex',
      text: 'Deutschland annektiert Frankreich.',
      actorId: 'DE',
      targetId: 'FR',
    });
    const mitAnnex = game.events.slice(vorAnnex);
    expect(mitAnnex.some((e) => e.type === 'capture')).toBe(true);
    expect(mitAnnex.some((e) => e.type === 'annex')).toBe(true);
    expect(tonFuerEreignisse(mitAnnex, 'DE')).toEqual(['frieden']);
  });
});
