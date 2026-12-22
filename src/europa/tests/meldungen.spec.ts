import {describe, expect, it} from 'vitest';
import {deserializeGame, serializeGame, stepTick} from '../core/state';
import {
  HOCH_MINDESTENS,
  MELDUNGS_LISTE_MAX,
  begrenzeMeldungen,
  letzteMeldungen,
  newsMeldung,
  pushEvent,
} from '../core/types';
import {createTestGame} from '../core/testFixture';
import {createGame} from '../core/state';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {GESPEICHERTE_EREIGNISSE, ladeSpielstand, speichereSpielstand} from '../game/speicher';
import {SAVE_KEY, type StorageLike} from '../game/storage';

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

function niedrigeMeldung(game: ReturnType<typeof createTestGame>, index: number): void {
  // Meldungen des Menschen werden nicht zusammengefasst: jede bleibt einzeln.
  pushEvent(game, 'build', `Deutschland baut Teststadt ${index} aus.`, {actorId: 'DE'});
}

describe('Meldungen: Wichtigkeit, feste Plaetze und Zusammenfassung', () => {
  it('vergibt die Wichtigkeit nach Regel: hoch, mittel, niedrig', () => {
    const game = createTestGame();
    game.events = [];
    expect(pushEvent(game, 'ereignis', 'Grippewelle in Deutschland.', {actorId: 'DE'}).wichtigkeit).toBe('hoch');
    expect(pushEvent(game, 'ereignis', 'Aufstand in Lyon (Frankreich).', {actorId: 'FR'}).wichtigkeit).toBe('hoch');
    expect(pushEvent(game, 'war', 'Polen erklärt Deutschland den Krieg.', {actorId: 'PL', targetId: 'DE'}).wichtigkeit).toBe('hoch');
    expect(pushEvent(game, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR'}).wichtigkeit).toBe('hoch');
    expect(pushEvent(game, 'betrayal', 'Deutschland bricht den Nichtangriffspakt mit Polen.', {actorId: 'DE', targetId: 'PL'}).wichtigkeit).toBe('hoch');
    // Handel (Wirtschaft) und Geheimdienst sind mittel.
    expect(pushEvent(game, 'economy', 'Deutschland baut Handelsroute Berlin – Hamburg (40 Geld).', {actorId: 'DE'}).wichtigkeit).toBe('mittel');
    expect(
      pushEvent(game, 'info', 'Deutschland: Ausspähung in Paris gelungen.', {actorId: 'DE', targetId: 'FR', cityId: 'paris'}).wichtigkeit,
    ).toBe('mittel');
    // KI-Bau und sonstige Info-Zeilen sind niedrig.
    expect(pushEvent(game, 'build', 'Deutschland baut Berlin auf Stufe 2 aus.', {actorId: 'DE'}).wichtigkeit).toBe('niedrig');
    expect(pushEvent(game, 'info', 'Deutschland (KI) rekrutiert 1 Infanterie in Berlin.', {actorId: 'DE'}).wichtigkeit).toBe('niedrig');
  });

  it('3 hohe Meldungen bleiben nach 50 niedrigen erhalten, Reihenfolge und Grenze 60 stimmen', () => {
    const game = createTestGame();
    game.events = [];
    pushEvent(game, 'ereignis', 'Grippewelle in Deutschland.', {actorId: 'DE'});
    pushEvent(game, 'war', 'Polen erklärt Deutschland den Krieg.', {actorId: 'PL', targetId: 'DE'});
    pushEvent(game, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR'});
    for (let i = 0; i < 50; i++) niedrigeMeldung(game, i);
    expect(game.events).toHaveLength(53);
    const nach50 = begrenzeMeldungen(game.events);
    expect(nach50).toHaveLength(53);
    expect(nach50.slice(0, 3).map((e) => e.text)).toEqual([
      'Grippewelle in Deutschland.',
      'Polen erklärt Deutschland den Krieg.',
      'Deutschland erobert Paris von Frankreich.',
    ]);
    expect(nach50.map((e) => e.wichtigkeit).slice(0, 3)).toEqual(['hoch', 'hoch', 'hoch']);

    for (let i = 50; i < 90; i++) niedrigeMeldung(game, i);
    const begrenzt = begrenzeMeldungen(game.events);
    expect(begrenzt).toHaveLength(MELDUNGS_LISTE_MAX);
    expect(begrenzt).toHaveLength(60);
    // Die hohen Meldungen sind nicht verdraengt und stehen weiter in alter Reihenfolge.
    const hohe = begrenzt.filter((e) => e.wichtigkeit === 'hoch');
    expect(hohe.map((e) => e.text)).toEqual([
      'Grippewelle in Deutschland.',
      'Polen erklärt Deutschland den Krieg.',
      'Deutschland erobert Paris von Frankreich.',
    ]);
    // Alles ist chronologisch sortiert wie in der Quelle.
    const indez = begrenzt.map((e) => game.events.indexOf(e));
    expect([...indez].sort((a, b) => a - b)).toEqual(indez);
    // Neueste niedrige Meldung bleibt erhalten.
    expect(begrenzt[begrenzt.length - 1].text).toBe('Deutschland baut Teststadt 89 aus.');
  });

  it('auch bei vielen hohen Meldungen bleiben die neuesten 3 sicher und die Liste bei 60', () => {
    const game = createTestGame();
    game.events = [];
    for (let i = 0; i < 70; i++) {
      pushEvent(game, 'war', `Kriegsrunde ${i}.`, {actorId: 'PL', targetId: 'DE'});
    }
    const begrenzt = begrenzeMeldungen(game.events);
    expect(begrenzt).toHaveLength(60);
    expect(begrenzt[begrenzt.length - 1].text).toBe('Kriegsrunde 69.');
    expect(begrenzt.filter((e) => e.wichtigkeit === 'hoch').length).toBeGreaterThanOrEqual(HOCH_MINDESTENS);
  });

  it('im vollen Speicher (1000) verdraengen niedrige Meldungen die hohe nicht', () => {
    const game = createTestGame();
    game.events = [];
    pushEvent(game, 'ereignis', 'Grippewelle in Deutschland.', {actorId: 'DE'});
    for (let i = 0; i < 1100; i++) niedrigeMeldung(game, i);
    expect(game.events).toHaveLength(1000);
    expect(game.events.some((e) => e.text === 'Grippewelle in Deutschland.' && e.wichtigkeit === 'hoch')).toBe(true);
    expect(game.events[game.events.length - 1].text).toBe('Deutschland baut Teststadt 1099 aus.');
  });

  it('KI-Bau: eine Meldung pro Land und Tag, gleiche Art wird zusammengefasst', () => {
    const game = createTestGame();
    game.events = [];
    pushEvent(game, 'build', 'Frankreich baut Paris auf Stufe 3 aus.', {actorId: 'FR', cityId: 'paris'});
    // Zweite Meldung desselben Landes am selben Tag wird verworfen.
    pushEvent(game, 'build', 'Frankreich baut Lyon auf Stufe 2 aus.', {actorId: 'FR', cityId: 'lyon'});
    // Anderes KI-Land mit gleicher Bauart wird zusammengefasst.
    pushEvent(game, 'build', 'Polen baut Warschau auf Stufe 2 aus.', {actorId: 'PL', cityId: 'warschau'});
    expect(game.events).toHaveLength(1);
    expect(game.events[0].text).toBe('2 Länder bauen aus.');
    expect(game.events[0].wichtigkeit).toBe('niedrig');
    // Andere Bauart fuer Frankreich am selben Tag: keine zweite Meldung fuer das Land.
    pushEvent(game, 'build', 'Frankreich baut 1 Infanterie in Paris (2 Ticks Bauzeit).', {actorId: 'FR', cityId: 'paris'});
    expect(game.events).toHaveLength(1);
    // Polen steht heute schon in der Meldung: eine weitere Meldung desselben Landes entfaellt.
    pushEvent(game, 'build', 'Polen verstärkt die Verteidigung von Danzig auf Stufe 3.', {actorId: 'PL', cityId: 'danzig'});
    expect(game.events).toHaveLength(1);
    // Einzelnes KI-Land behaelt seine genaue Meldung (eigene Partie, nur Polen baut).
    const einzel = createTestGame();
    einzel.events = [];
    pushEvent(einzel, 'build', 'Polen verstärkt die Verteidigung von Danzig auf Stufe 3.', {actorId: 'PL', cityId: 'danzig'});
    expect(einzel.events).toHaveLength(1);
    expect(einzel.events[0].text).toBe('Polen verstärkt die Verteidigung von Danzig auf Stufe 3.');
    expect(einzel.events[0].kiBauLaender).toEqual(['PL']);
    // Der Mensch wird nicht zusammengefasst und nicht begrenzt.
    pushEvent(game, 'build', 'Deutschland baut Berlin auf Stufe 2 aus.', {actorId: 'DE', cityId: 'berlin'});
    pushEvent(game, 'build', 'Deutschland baut Hamburg auf Stufe 2 aus.', {actorId: 'DE', cityId: 'hamburg'});
    expect(game.events).toHaveLength(3);
    expect(game.events[1].text).toBe('Deutschland baut Berlin auf Stufe 2 aus.');
    expect(game.events[2].text).toBe('Deutschland baut Hamburg auf Stufe 2 aus.');
    expect(game.events[1].kiBauArt).toBeUndefined();
    // Am naechsten Tag darf dasselbe KI-Land wieder melden.
    game.tick += 1;
    pushEvent(game, 'build', 'Frankreich baut Paris auf Stufe 4 aus.', {actorId: 'FR', cityId: 'paris'});
    expect(game.events).toHaveLength(4);
    expect(game.events[3].kiBauArt).toBe('ausbau');
    expect(game.events[3].kiBauLaender).toEqual(['FR']);
  });

  it('KI-Bau im echten Tick: hoechstens eine Rekrutierungs-Meldung je KI-Land und Tag', () => {
    const game = createTestGame();
    game.events = [];
    pushEvent(game, 'build', 'Frankreich baut 1 Infanterie in Paris (2 Ticks Bauzeit).', {actorId: 'FR', cityId: 'paris'});
    pushEvent(game, 'build', 'Polen baut 1 Panzer in Warschau (3 Ticks Bauzeit).', {actorId: 'PL', cityId: 'warschau'});
    pushEvent(game, 'build', 'Polen stellt 1 Panzer in Warschau fertig.', {actorId: 'PL', cityId: 'warschau'});
    expect(game.events).toHaveLength(1);
    expect(game.events[0].text).toBe('2 Länder rekrutieren.');
  });

  it('News-Leiste: hohe Meldung geht vor und bleibt einen Tag laenger stehen', () => {
    const game = createTestGame();
    game.events = [];
    game.tick = 5;
    pushEvent(game, 'ereignis', 'Aufstand in Lyon (Frankreich).', {actorId: 'FR'});
    expect(newsMeldung(game.events, 5)?.text).toBe('Aufstand in Lyon (Frankreich).');
    // Niedrige Meldungen am selben Tag verdraengen die hohe nicht.
    niedrigeMeldung(game, 1);
    niedrigeMeldung(game, 2);
    expect(newsMeldung(game.events, 5)?.text).toBe('Aufstand in Lyon (Frankreich).');
    // Einen Tag spaeter steht die hohe Meldung weiter oben, danach kommt die neueste.
    game.tick = 6;
    niedrigeMeldung(game, 3);
    expect(newsMeldung(game.events, 6)?.text).toBe('Aufstand in Lyon (Frankreich).');
    game.tick = 7;
    niedrigeMeldung(game, 4);
    expect(newsMeldung(game.events, 7)?.text).toBe('Deutschland baut Teststadt 4 aus.');
    // Neue hohe Meldung geht wieder vor.
    pushEvent(game, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR'});
    niedrigeMeldung(game, 5);
    expect(newsMeldung(game.events, 7)?.text).toBe('Deutschland erobert Paris von Frankreich.');
  });

  it('letzte Meldungen fuer die Anzeige halten die neuesten hohen sichtbar', () => {
    const game = createTestGame();
    game.events = [];
    pushEvent(game, 'ereignis', 'Grippewelle in Deutschland.', {actorId: 'DE'});
    for (let i = 0; i < 20; i++) niedrigeMeldung(game, i);
    const sichtbar = letzteMeldungen(game.events, 5);
    expect(sichtbar).toHaveLength(5);
    expect(sichtbar[0].text).toBe('Grippewelle in Deutschland.');
    expect(sichtbar.slice(1).map((e) => e.text)).toEqual([
      'Deutschland baut Teststadt 16 aus.',
      'Deutschland baut Teststadt 17 aus.',
      'Deutschland baut Teststadt 18 aus.',
      'Deutschland baut Teststadt 19 aus.',
    ]);
  });

  it('Spielstand: hohe Meldungen bleiben beim Speichern erhalten, Grenze 60', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('DE'));
    game.events = [];
    pushEvent(game, 'ereignis', 'Grippewelle in Deutschland.', {actorId: 'DE'});
    pushEvent(game, 'capture', 'Deutschland erobert Paris von Frankreich.', {actorId: 'DE', targetId: 'FR'});
    for (let i = 0; i < GESPEICHERTE_EREIGNISSE + 25; i++) niedrigeMeldung(game, i);
    expect(speichereSpielstand(storage, game, HUMAN_PLAYER_ID)).toBe(true);
    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.state.events).toHaveLength(GESPEICHERTE_EREIGNISSE);
      expect(loaded.state.events[0].text).toBe('Grippewelle in Deutschland.');
      expect(loaded.state.events[1].text).toBe('Deutschland erobert Paris von Frankreich.');
      expect(loaded.state.events[2].text).toBe('Deutschland baut Teststadt 27 aus.');
      expect(loaded.state.events[loaded.state.events.length - 1].text).toBe('Deutschland baut Teststadt 84 aus.');
    }
  });

  it('alter Spielstand mit alter Liste ohne Wichtigkeit laedt weiter', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('DE'));
    stepTick(game);
    game.events = [
      {tick: 0, type: 'ereignis', text: 'Grippewelle in Deutschland: Truppen wachsen langsamer.', actorId: 'DE'},
      {tick: 0, type: 'build', text: 'Deutschland baut Berlin auf Stufe 2 aus.', actorId: 'DE', cityId: 'berlin'},
      {tick: 1, type: 'economy', text: 'Deutschland baut Handelsroute Berlin – Hamburg (40 Geld).', actorId: 'DE'},
      {tick: 1, type: 'info', text: 'Deutschland: Ausspähung gelungen.', actorId: 'DE', targetId: 'FR'},
      {tick: 1, type: 'info', text: 'Erfolg erreicht: Erster Sieg', actorId: 'DE'},
    ];
    const roh = JSON.parse(serializeGame(game));
    for (const event of roh.events) {
      delete event.wichtigkeit;
      delete event.kiBauArt;
      delete event.kiBauLaender;
    }
    storage.setItem(SAVE_KEY, JSON.stringify(roh));
    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') return;
    expect(loaded.state.events.map((e) => e.text)).toEqual(game.events.map((e) => e.text));
    expect(loaded.state.events.map((e) => e.wichtigkeit)).toEqual(['hoch', 'niedrig', 'mittel', 'mittel', 'niedrig']);
    // Auch direkt ueber deserializeGame: Reihenfolge bleibt, Wichtigkeit wird ergaenzt.
    const direkt = deserializeGame(JSON.stringify(roh));
    expect(direkt.events.map((e) => e.wichtigkeit)).toEqual(['hoch', 'niedrig', 'mittel', 'mittel', 'niedrig']);
  });
});
