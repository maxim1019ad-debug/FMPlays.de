import {describe, expect, it} from 'vitest';
import {applyCommand, createGame} from '../core/state';
import {pushEvent} from '../core/types';
import {createTestGame} from '../core/testFixture';
import {
  aufgabenLage,
  belohneErfuellteAufgaben,
  merkeStadtAntippen,
  starterAktiv,
} from '../game/aufgaben';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {ladeSpielstand, speichereSpielstand} from '../game/speicher';
import {SAVE_KEY, type StorageLike} from '../game/storage';
import {unitBuildOffers} from '../game/uiModel';

class FakeStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function spiel() {
  const game = createTestGame();
  return {game, nation: game.nations.DE, player: 'p1'};
}

/** Schaltet die Anfangs-Kette ab, damit die normale Aufgabenliste geprueft wird. */
function normalSpiel() {
  const s = spiel();
  s.game.tick = 5;
  return s;
}

function aufgabe(game: ReturnType<typeof createTestGame>, id: string) {
  const eintrag = aufgabenLage(game, 'DE').find((a) => a.id === id);
  if (!eintrag) throw new Error(`Aufgabe fehlt: ${id}`);
  return eintrag;
}

describe('Anfangs-Kette (aufgaben.ts)', () => {
  it('startet fuer neue Spieler mit 3 Zielen und geht danach in die normale Liste ueber', () => {
    const {game, nation, player} = spiel();
    expect(starterAktiv(game, 'DE')).toBe(true);
    expect(aufgabenLage(game, 'DE').map((a) => a.id)).toEqual(['start-stadt', 'start-verlegen', 'start-krieg']);
    expect(aufgabenLage(game, 'DE').every((a) => a.starter && !a.erfuellt && !a.belohnt)).toBe(true);

    // Ziel 1: eigene Stadt antippen (wird als Ereignis im Spielstand gemerkt).
    const geldVorher = nation.money;
    expect(merkeStadtAntippen(game, 'DE', 'berlin')).toBe(true);
    expect(merkeStadtAntippen(game, 'DE', 'berlin')).toBe(false);
    expect(aufgabe(game, 'start-stadt').erfuellt).toBe(true);
    expect(belohneErfuellteAufgaben(game, 'DE').map((a) => a.id)).toEqual(['start-stadt']);
    expect(nation.money).toBe(geldVorher + 50);

    // Ziel 2: Truppen verlegen.
    expect(applyCommand(game, player, {type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg', units: {infantry: 1}}).ok).toBe(true);
    expect(aufgabe(game, 'start-verlegen').erfuellt).toBe(true);
    expect(belohneErfuellteAufgaben(game, 'DE').map((a) => a.id)).toEqual(['start-verlegen']);

    // Ziel 3: Krieg erklaeren und angreifen (zwei Teile).
    expect(applyCommand(game, player, {type: 'declareWar', targetNationId: 'PL'}).ok).toBe(true);
    expect(aufgabe(game, 'start-krieg')).toMatchObject({erfuellt: false, fortschritt: 1, fortschrittText: '1/2'});
    expect(applyCommand(game, player, {type: 'attackCity', fromCityId: 'berlin', toCityId: 'warschau', units: {infantry: 1}}).ok).toBe(true);
    expect(aufgabe(game, 'start-krieg')).toMatchObject({erfuellt: true, fortschritt: 2, fortschrittText: '2/2'});
    const machtVorher = nation.politicalPower;
    expect(belohneErfuellteAufgaben(game, 'DE').map((a) => a.id)).toEqual(['start-krieg']);
    expect(nation.politicalPower).toBe(machtVorher + 20);

    // Danach normale Liste mit 7 Zielen.
    expect(starterAktiv(game, 'DE')).toBe(false);
    expect(aufgabenLage(game, 'DE').map((a) => a.id)).toEqual([
      'stadt-stufe3',
      'staedte3',
      'technik',
      'schlacht',
      'frieden',
      'eroberung',
      'tag10',
    ]);
  });

  it('zeigt die Anfangs-Kette nicht mehr in fortgeschrittenen Spielstaenden', () => {
    const {game} = spiel();
    game.tick = 3;
    expect(starterAktiv(game, 'DE')).toBe(false);
    expect(aufgabenLage(game, 'DE').map((a) => a.id)).toContain('tag10');
  });
});

describe('Normale Ziele: nicht erfuellt und erfuellt', () => {
  it('Baue eine Stadt auf Stufe 3', () => {
    const {game} = normalSpiel();
    expect(aufgabe(game, 'stadt-stufe3')).toMatchObject({erfuellt: false, fortschritt: 1, fortschrittText: '1/3'});
    game.cities.berlin.level = 2;
    expect(aufgabe(game, 'stadt-stufe3')).toMatchObject({erfuellt: false, fortschritt: 2, fortschrittText: '2/3'});
    game.cities.berlin.level = 3;
    expect(aufgabe(game, 'stadt-stufe3')).toMatchObject({erfuellt: true, fortschritt: 3, fortschrittText: '3/3'});
  });

  it('Halte 3 Staedte', () => {
    const {game} = normalSpiel();
    expect(aufgabe(game, 'staedte3')).toMatchObject({erfuellt: false, fortschritt: 2, fortschrittText: '2/3'});
    game.cities.paris.ownerId = 'DE';
    expect(aufgabe(game, 'staedte3')).toMatchObject({erfuellt: true, fortschritt: 3, fortschrittText: '3/3'});
  });

  it('Forsche eine Technik', () => {
    const {game, nation} = normalSpiel();
    expect(aufgabe(game, 'technik')).toMatchObject({erfuellt: false, fortschrittText: '0/1'});
    nation.technologies.push('agriculture');
    expect(aufgabe(game, 'technik')).toMatchObject({erfuellt: true, fortschrittText: '1/1'});
  });

  it('Gewinne eine Schlacht (als Angreifer und als Verteidiger)', () => {
    const {game} = normalSpiel();
    expect(aufgabe(game, 'schlacht')).toMatchObject({erfuellt: false, fortschrittText: '0/1'});
    pushEvent(game, 'combat', 'Deutschland beginnt die Schlacht um Paris gegen Frankreich (1 gegen 1).', {
      actorId: 'DE',
      targetId: 'FR',
      cityId: 'paris',
    });
    // Nur begonnen, noch nicht gewonnen.
    expect(aufgabe(game, 'schlacht').erfuellt).toBe(false);
    pushEvent(game, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR', cityId: 'paris'});
    expect(aufgabe(game, 'schlacht')).toMatchObject({erfuellt: true, fortschrittText: '1/1'});

    const verteidigt = normalSpiel();
    expect(aufgabe(verteidigt.game, 'schlacht').erfuellt).toBe(false);
    pushEvent(verteidigt.game, 'combat', 'Frankreich hält Berlin (Verluste: 2 zu 1 Einheiten in dieser Runde).', {
      actorId: 'FR',
      targetId: 'DE',
      cityId: 'berlin',
    });
    expect(aufgabe(verteidigt.game, 'schlacht')).toMatchObject({erfuellt: true, fortschrittText: '1/1'});
  });

  it('Schliesse Frieden (abgelehnte Angebote zaehlen nicht)', () => {
    const {game} = normalSpiel();
    expect(aufgabe(game, 'frieden')).toMatchObject({erfuellt: false, fortschrittText: '0/1'});
    pushEvent(game, 'peace', 'Deutschland lehnt das Friedensangebot von Polen ab.', {actorId: 'DE', targetId: 'PL'});
    expect(aufgabe(game, 'frieden').erfuellt).toBe(false);
    pushEvent(game, 'peace', 'Polen und Deutschland schließen Frieden.', {actorId: 'PL', targetId: 'DE'});
    expect(aufgabe(game, 'frieden')).toMatchObject({erfuellt: true, fortschrittText: '1/1'});
  });

  it('Erobere eine Stadt', () => {
    const {game} = normalSpiel();
    expect(aufgabe(game, 'eroberung')).toMatchObject({erfuellt: false, fortschrittText: '0/1'});
    pushEvent(game, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR', cityId: 'paris'});
    expect(aufgabe(game, 'eroberung')).toMatchObject({erfuellt: true, fortschrittText: '1/1'});
  });

  it('Erreiche Tag 10', () => {
    const {game} = spiel();
    game.tick = 8; // Tag 9
    expect(aufgabe(game, 'tag10')).toMatchObject({erfuellt: false, fortschritt: 9, fortschrittText: '9/10'});
    game.tick = 9; // Tag 10
    expect(aufgabe(game, 'tag10')).toMatchObject({erfuellt: true, fortschritt: 10, fortschrittText: '10/10'});
  });
});

describe('Belohnung nur einmal und Fortschritt beim Weiterspielen', () => {
  it('zahlt die Belohnung genau einmal aus und schreibt sie in die Ereignisliste', () => {
    const {game, nation} = normalSpiel();
    game.cities.berlin.level = 3;
    const geldVorher = nation.money;
    const ereignisseVorher = game.events.length;

    const erste = belohneErfuellteAufgaben(game, 'DE');
    expect(erste.map((a) => a.id)).toEqual(['stadt-stufe3']);
    expect(nation.money).toBe(geldVorher + 150);
    expect(game.events).toHaveLength(ereignisseVorher + 1);
    const ereignis = game.events[game.events.length - 1];
    expect(ereignis.type).toBe('info');
    expect(ereignis.text).toContain('Aufgabe erfüllt: Baue eine Stadt auf Stufe 3');
    expect(ereignis.text).toContain('+150 Geld');
    expect(ereignis.aufgabeId).toBe('stadt-stufe3');
    expect(aufgabe(game, 'stadt-stufe3')).toMatchObject({erfuellt: true, belohnt: true});

    // Zweiter Aufruf zahlt nichts mehr.
    expect(belohneErfuellteAufgaben(game, 'DE')).toEqual([]);
    expect(nation.money).toBe(geldVorher + 150);
  });

  it('belohnt Macht-Ziele einmal und beachtet die Obergrenze', () => {
    const {game, nation} = normalSpiel();
    nation.technologies.push('agriculture');
    nation.politicalPower = 100;
    expect(belohneErfuellteAufgaben(game, 'DE').map((a) => a.id)).toEqual(['technik']);
    expect(nation.politicalPower).toBe(120);
    expect(belohneErfuellteAufgaben(game, 'DE')).toEqual([]);
    expect(nation.politicalPower).toBe(120);

    const zweites = normalSpiel();
    zweites.nation.technologies.push('agriculture');
    zweites.nation.politicalPower = 295;
    belohneErfuellteAufgaben(zweites.game, 'DE');
    expect(zweites.nation.politicalPower).toBe(300);
  });

  it('Fortschritt und Belohnung stimmen nach Speichern und Laden', () => {
    const {game, nation} = normalSpiel();
    game.cities.berlin.level = 3;
    nation.technologies.push('agriculture');
    belohneErfuellteAufgaben(game, 'DE');
    expect(nation.money).toBe(600 + 150);
    // Viele Ereignisse danach: das Belohnungs-Ereignis darf beim Speichern nicht verloren gehen.
    for (let i = 0; i < 120; i++) {
      pushEvent(game, 'info', `Meldung ${i}`);
    }
    const storage = new FakeStorage();
    expect(speichereSpielstand(storage, game, 'p1')).toBe(true);
    const geladen = ladeSpielstand(storage, 'p1');
    expect(geladen.status).toBe('ok');
    if (geladen.status !== 'ok') return;
    const weiter = geladen.state;
    const byId = Object.fromEntries(aufgabenLage(weiter, 'DE').map((a) => [a.id, a]));
    expect(byId['stadt-stufe3']).toMatchObject({erfuellt: true, belohnt: true, fortschrittText: '3/3'});
    expect(byId['technik']).toMatchObject({erfuellt: true, belohnt: true, fortschrittText: '1/1'});
    expect(byId['staedte3'].erfuellt).toBe(false);
    const geldGeladen = weiter.nations.DE.money;
    expect(belohneErfuellteAufgaben(weiter, 'DE')).toEqual([]);
    expect(weiter.nations.DE.money).toBe(geldGeladen);
  });

  it('ein alter Spielstand ohne Aufgaben-Ereignisse bekommt erfuellte Ziele sauber nachgebucht', () => {
    const {game, nation} = normalSpiel();
    game.cities.berlin.level = 3;
    const storage = new FakeStorage();
    // Spielstand ohne Belohnungs-Ereignisse speichern (alte Version).
    speichereSpielstand(storage, game, 'p1');
    const raw = JSON.parse(storage.getItem(SAVE_KEY) as string);
    raw.events = raw.events.filter((e: {aufgabeId?: string}) => e.aufgabeId === undefined);
    storage.setItem(SAVE_KEY, JSON.stringify(raw));
    const geladen = ladeSpielstand(storage, 'p1');
    expect(geladen.status).toBe('ok');
    if (geladen.status !== 'ok') return;
    const geldVorher = geladen.state.nations.DE.money;
    expect(aufgabenLage(geladen.state, 'DE').find((a) => a.id === 'stadt-stufe3')?.erfuellt).toBe(true);
    expect(belohneErfuellteAufgaben(geladen.state, 'DE').map((a) => a.id)).toEqual(['stadt-stufe3']);
    expect(geladen.state.nations.DE.money).toBe(geldVorher + 150);
    expect(geladen.state.nations.DE.money).toBe(nation.money + 150);
  });
});

describe('Hafen-Regel im echten Spiel', () => {
  it('Berlin (Binnenstadt) baut kein Schlachtschiff, Hamburg (Hafen) schon', () => {
    const game = createGame(buildGameSetup('DE'));
    const nation = game.nations.DE;
    nation.money = 10000;
    nation.manpower = 100000;
    const berlin = game.cities.c51;
    const hamburg = game.cities.c55;
    expect(berlin.name).toBe('Berlin');
    expect(hamburg.name).toBe('Hamburg');
    expect(berlin.harbor).toBe(false);
    expect(hamburg.harbor).toBe(true);

    const verboten = applyCommand(game, HUMAN_PLAYER_ID, {type: 'buildUnit', cityId: 'c51', unit: 'battleship'});
    expect(verboten.ok).toBe(false);
    expect(verboten.reason).toContain('Hafen');
    expect(game.builds).toHaveLength(0);

    const offerBerlin = unitBuildOffers(nation, berlin).find((o) => o.unit === 'battleship');
    expect(offerBerlin).toMatchObject({enabled: false, missingHarbor: true});
    expect(offerBerlin?.reason).toContain('Hafen');

    expect(applyCommand(game, HUMAN_PLAYER_ID, {type: 'buildUnit', cityId: 'c55', unit: 'battleship'}).ok).toBe(true);
    const offerHamburg = unitBuildOffers(nation, hamburg).find((o) => o.unit === 'battleship');
    expect(offerHamburg).toMatchObject({enabled: true, missingHarbor: false});
  });
});
