import {describe, expect, it} from 'vitest';
import {GAME_SAVE_VERSION, begrenzeMeldungen, standardWichtigkeit, type GameEvent} from '../core/types';
import {createGame, serializeGame, stepTick} from '../core/state';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {SAVE_KEY, type StorageLike} from '../game/storage';
import {ladeSpielstand} from '../game/speicher';
import {
  TEIL_CODE_PRAEFIX,
  dateiName,
  erstelleTeilCode,
  leseSpielstandAusCode,
  leseSpielstandDatei,
  leseTeilCode,
  spielstandAlsDatei,
} from '../game/teilen';
import {verlaufPunkt} from '../statistik/verlauf';
import {starteTutorial} from '../tutorial/schritte';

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

/** Grosser Stand: Routen, Ereignisse inkl. Erfolg/Aufgabe, Forschung, Bau, Verlauf und Einstieg. */
function grosserStand() {
  const game = createGame(buildGameSetup('DE'));
  for (let i = 0; i < 12; i++) stepTick(game);
  const eigene = Object.values(game.cities).filter((c) => c.ownerId === 'DE');
  game.wirtschaft!.routes.push({
    id: 'route-1',
    nationId: 'DE',
    fromCityId: eigene[0].id,
    toCityId: eigene[1].id,
    builtTick: game.tick,
  });
  game.wirtschaft!.occupation[eigene[2].id] = {nationId: 'DE', capturedTick: game.tick};
  game.events.push({
    tick: game.tick,
    type: 'info',
    text: 'Erfolg: Erste Eroberung (Übung mit Umlauten: Äöüß)',
    actorId: 'DE',
    erfolgId: 'erste-eroberung',
  } as unknown as GameEvent);
  game.events.push({
    tick: game.tick,
    type: 'info',
    text: 'Aufgabe erfüllt',
    aufgabeId: 'auf-1',
    belohnungGeld: 100,
    belohnungMacht: 5,
  });
  game.nations.DE.money = 1234.5;
  game.nations.DE.research = {techId: 'infantry1', ticksLeft: 3, totalTicks: 3};
  game.builds.push({id: 'build-1', nationId: 'DE', cityId: eigene[0].id, unit: 'infantry', ticksLeft: 2, totalTicks: 2});
  const verlauf = [verlaufPunkt(5, 9, 640, 30), verlaufPunkt(10, 10, 790, 33)];
  const tutorial = starteTutorial(game, 'DE');
  return {game, verlauf, tutorial};
}

/** Entfernt die Zusatzfelder des Speicherformats (savedAt, savedCountry, tutorial, verlauf) fuer den Vergleich. */
function ohneZusatz<T extends object>(state: T): T {
  const kopie = {...state} as Record<string, unknown>;
  delete kopie.savedAt;
  delete kopie.savedCountry;
  delete kopie.tutorial;
  delete kopie.verlauf;
  return kopie as T;
}

/** Vergleicht den geladenen Stand mit dem Ausgangsstand; die Ereignisliste ist beim Speichern gekuerzt. */
function erwarteGleichenStand(geladen: object, original: {events: GameEvent[]}): void {
  // Beim Laden wird die Wichtigkeit ergaenzt (alte Ereignisse ohne Feld).
  const mitWichtigkeit = original.events.map((event) => ({
    ...event,
    wichtigkeit: event.wichtigkeit ?? standardWichtigkeit(event.type, event.text, event),
  }));
  const behalten = new Set([
    ...begrenzeMeldungen(mitWichtigkeit, 60),
    ...mitWichtigkeit.filter((e) => e.aufgabeId !== undefined || (e as {erfolgId?: string}).erfolgId !== undefined),
  ]);
  const {events: geladeneEreignisse, ...restGeladen} = ohneZusatz(geladen) as Record<string, unknown> & {events: GameEvent[]};
  const {events: _originalEreignisse, ...restOriginal} = ohneZusatz(original);
  expect(geladeneEreignisse).toEqual(mitWichtigkeit.filter((e) => behalten.has(e)));
  expect(restGeladen).toEqual(restOriginal);
}

describe('Spielstand teilen: Code (teilen.ts)', () => {
  it('frischer Stand: Code erzeugen und wieder einlesen ergibt denselben Stand', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('FR'));
    const text = spielstandAlsDatei(game, HUMAN_PLAYER_ID, new Date(2026, 11, 22, 10, 0));
    const code = erstelleTeilCode(text);
    expect(code.startsWith(TEIL_CODE_PRAEFIX)).toBe(true);
    expect(code.length).toBeLessThan(text.length);

    const geladen = leseSpielstandAusCode(code, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status !== 'ok') return;
    expect(ohneZusatz(geladen.state)).toEqual(ohneZusatz(game));
    expect(geladen.info.nationId).toBe('FR');
    expect(geladen.info.landName).toBe('Frankreich');
    expect(geladen.info.gespeichertAm).toBe(new Date(2026, 11, 22, 10, 0).toISOString());
    expect(geladen.verlauf).toEqual([]);
    // Code lesen fasst den Speicher nicht an (kein Server, alles bleibt lokal).
    expect(storage.getItem(SAVE_KEY)).toBeNull();
  });

  it('grosser Stand mit Routen, Ereignissen, Erfolgen, Verlauf und Einstieg bleibt gleich', () => {
    const {game, verlauf, tutorial} = grosserStand();
    const text = spielstandAlsDatei(game, HUMAN_PLAYER_ID, new Date(2026, 11, 22, 12, 0), verlauf, tutorial);
    const code = erstelleTeilCode(text);
    expect(code.startsWith('EK1-')).toBe(true);

    const geladen = leseSpielstandAusCode(code, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status !== 'ok') return;
    expect(geladen.state.wirtschaft?.routes).toEqual(game.wirtschaft?.routes);
    expect(geladen.state.events.some((e) => (e as unknown as {erfolgId?: string}).erfolgId === 'erste-eroberung')).toBe(true);
    erwarteGleichenStand(geladen.state, game);
    expect(geladen.verlauf).toEqual(verlauf);
    expect(geladen.tutorial).toEqual(tutorial);
    expect(geladen.info.tag).toBe(game.tick + 1);
  });

  it('grosser Zufallstext (voller LZW-Speicher) kommt unveraendert zurueck', () => {
    const game = createGame(buildGameSetup('PL'));
    let wert = 123456789;
    const zeichen = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let text = '';
    for (let i = 0; i < 200_000; i++) {
      wert = (Math.imul(wert, 1103515245) + 12345) >>> 0;
      text += zeichen[wert % zeichen.length];
    }
    game.events.push({tick: 0, type: 'info', text, aufgabeId: 'gross'});
    const json = spielstandAlsDatei(game, HUMAN_PLAYER_ID);
    const code = erstelleTeilCode(json);
    expect(code.length).toBeLessThan(json.length);
    const geladen = leseSpielstandAusCode(code, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status === 'ok') {
      expect(geladen.state.events.find((e) => e.aufgabeId === 'gross')?.text).toBe(text);
      erwarteGleichenStand(geladen.state, game);
    }
  });

  it('Leerzeichen und Zeilenumbrueche im Code stoeren nicht', () => {
    const game = createGame(buildGameSetup('IT'));
    const code = erstelleTeilCode(spielstandAlsDatei(game, HUMAN_PLAYER_ID));
    const umbrochen = `  ${code.slice(0, 40)}\n${code.slice(40, 120)}\r\n${code.slice(120)}  `;
    const geladen = leseSpielstandAusCode(umbrochen, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status === 'ok') expect(ohneZusatz(geladen.state)).toEqual(ohneZusatz(game));
  });

  it('kaputter Code gibt eine klare Meldung und laesst den laufenden Stand unberuehrt', () => {
    const storage = new FakeStorage();
    const laufend = createGame(buildGameSetup('ES'));
    stepTick(laufend);
    const laufendText = spielstandAlsDatei(laufend, HUMAN_PLAYER_ID);
    storage.setItem(SAVE_KEY, laufendText);

    const {game} = grosserStand();
    const code = erstelleTeilCode(spielstandAlsDatei(game, HUMAN_PLAYER_ID));

    // Ein Zeichen in der Mitte kippen.
    const pos = Math.floor(code.length * 0.6);
    const ersatz = code[pos] === 'A' ? 'B' : 'A';
    const gekippt = `${code.slice(0, pos)}${ersatz}${code.slice(pos + 1)}`;
    const kaputt = leseSpielstandAusCode(gekippt, HUMAN_PLAYER_ID);
    expect(kaputt.status).toBe('invalid');
    if (kaputt.status === 'invalid') {
      expect(kaputt.grund).toBe('kaputt');
      expect(kaputt.reason).toMatch(/beschädigt/);
      expect(kaputt.hinweis).toMatch(/bleibt unverändert/);
    }

    // Abgeschnittener Code.
    const kurz = leseSpielstandAusCode(code.slice(0, 200), HUMAN_PLAYER_ID);
    expect(kurz.status).toBe('invalid');

    // Ungueltige Zeichen.
    const falsch = leseSpielstandAusCode('EK1-!!!!!!!!', HUMAN_PLAYER_ID);
    expect(falsch.status).toBe('invalid');
    if (falsch.status === 'invalid') expect(falsch.reason).toMatch(/beschädigt/);

    // Leerer Code.
    const leer = leseSpielstandAusCode('   ', HUMAN_PLAYER_ID);
    expect(leer.status).toBe('invalid');
    if (leer.status === 'invalid') expect(leer.reason).toMatch(/kein Code/);

    // Der laufende Stand im Speicher ist unveraendert und weiter ladbar.
    expect(storage.getItem(SAVE_KEY)).toBe(laufendText);
    const nochDa = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(nochDa.status).toBe('ok');
    if (nochDa.status === 'ok') expect(ohneZusatz(nochDa.state)).toEqual(ohneZusatz(laufend));
  });

  it('fremder Code und Code aus anderer Version werden abgelehnt', () => {
    for (const fremd of ['Hallo zusammen', '{"version":1}', 'https://fmplays.de/europa', 'eyJ2ZXJzaW9uIjoxfQ']) {
      const ergebnis = leseTeilCode(fremd);
      expect(ergebnis.status).toBe('invalid');
      if (ergebnis.status === 'invalid') {
        expect(ergebnis.grund).toBe('fremd');
        expect(ergebnis.reason).toBe('Das ist kein Europa-Krone-Code.');
        expect(ergebnis.hinweis).toMatch(/EK1-/);
      }
      expect(leseSpielstandAusCode(fremd, HUMAN_PLAYER_ID).status).toBe('invalid');
    }
    const andereVersion = leseTeilCode('EK2-ABCDEFGH');
    expect(andereVersion.status).toBe('invalid');
    if (andereVersion.status === 'invalid') {
      expect(andereVersion.grund).toBe('version');
      expect(andereVersion.reason).toMatch(/anderen Version/);
      expect(andereVersion.hinweis).toMatch(/bleibt unverändert/);
    }
  });

  it('alter Stand (ohne Wirtschaft, Ereignisse, Ruf und Pakt-Felder) laedt und wird bereinigt', () => {
    const game = createGame(buildGameSetup('IT'));
    stepTick(game);
    const raw = JSON.parse(serializeGame(game));
    delete raw.wirtschaft;
    delete raw.ereignisse;
    for (const nation of Object.values(raw.nations) as Record<string, unknown>[]) delete nation.reputation;
    for (const relation of Object.values(raw.relations) as Record<string, unknown>[]) {
      delete relation.pactOffer;
      delete relation.pactUntilTick;
      delete relation.noPeaceUntilTick;
      delete relation.peaceCooldownUntilTick;
      delete relation.allianceCooldownUntilTick;
      delete relation.pactCooldownUntilTick;
      delete relation.helpRequestedBy;
      delete relation.helpRequestedUntilTick;
    }
    const alterText = JSON.stringify(raw);
    expect(raw.version).toBe(GAME_SAVE_VERSION);

    const geladen = leseSpielstandAusCode(erstelleTeilCode(alterText), HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status !== 'ok') return;
    expect(geladen.state.wirtschaft).toEqual({routes: [], occupation: {}});
    expect(geladen.state.ereignisse).toBeDefined();
    expect(geladen.state.ereignisse?.aktiv).toEqual([]);
    for (const nation of Object.values(geladen.state.nations)) expect(nation.reputation).toBe(50);
    for (const relation of Object.values(geladen.state.relations)) {
      expect(relation.pactOffer).toBeNull();
      expect(relation.pactUntilTick).toBe(0);
      expect(relation.helpRequestedBy).toBeNull();
    }
    expect(geladen.info.nationId).toBe('IT');
    // Verlauf und Einstieg fehlen im alten Stand: leerer Verlauf, Einstieg gilt als fertig.
    expect(geladen.verlauf).toEqual([]);
    expect(geladen.tutorial.fertig).toBe(true);

    // Auch als Datei laedt der alte Stand.
    const alsDatei = leseSpielstandDatei(alterText, HUMAN_PLAYER_ID);
    expect(alsDatei.status).toBe('ok');
    if (alsDatei.status === 'ok') expect(alsDatei.state).toEqual(geladen.state);
  });

  it('Stand mit fremder Versionsnummer wird mit klarer Meldung abgelehnt', () => {
    const game = createGame(buildGameSetup('PL'));
    const raw = JSON.parse(serializeGame(game));
    raw.version = GAME_SAVE_VERSION - 1;
    const ergebnis = leseSpielstandAusCode(erstelleTeilCode(JSON.stringify(raw)), HUMAN_PLAYER_ID);
    expect(ergebnis.status).toBe('invalid');
    if (ergebnis.status === 'invalid') {
      expect(ergebnis.grund).toBe('version');
      expect(ergebnis.reason).toMatch(/Version/);
      expect(ergebnis.hinweis).toMatch(/Version/);
      expect(ergebnis.hinweis).toMatch(/bleibt unverändert/);
    }
  });
});

describe('Spielstand teilen: Datei (reine Funktionen)', () => {
  it('dateiName nutzt das Datum im Namen', () => {
    expect(dateiName(new Date(2026, 11, 22, 18, 30))).toBe('europa-krone-spielstand-2026-12-22.json');
    expect(dateiName(new Date(2027, 0, 5))).toBe('europa-krone-spielstand-2027-01-05.json');
  });

  it('Export und Import als reine Funktion ergeben denselben Stand', () => {
    const {game, verlauf, tutorial} = grosserStand();
    const jetzt = new Date(2026, 11, 22, 9, 15);
    const inhalt = spielstandAlsDatei(game, HUMAN_PLAYER_ID, jetzt, verlauf, tutorial);
    // Gleicher Inhalt wie im lokalen Speicher.
    expect(JSON.parse(inhalt).savedAt).toBe(jetzt.toISOString());
    expect(JSON.parse(inhalt).savedCountry).toBe('DE');

    const geladen = leseSpielstandDatei(inhalt, HUMAN_PLAYER_ID);
    expect(geladen.status).toBe('ok');
    if (geladen.status !== 'ok') return;
    erwarteGleichenStand(geladen.state, game);
    expect(geladen.verlauf).toEqual(verlauf);
    expect(geladen.tutorial).toEqual(tutorial);
    expect(geladen.info).toEqual({
      nationId: 'DE',
      landName: 'Deutschland',
      tag: game.tick + 1,
      gespeichertAm: jetzt.toISOString(),
    });
  });

  it('kaputte oder fremde Datei gibt eine klare Meldung und aendert nichts', () => {
    const storage = new FakeStorage();
    const laufend = createGame(buildGameSetup('ES'));
    const laufendText = spielstandAlsDatei(laufend, HUMAN_PLAYER_ID);
    storage.setItem(SAVE_KEY, laufendText);

    for (const inhalt of ['', '   ', '{kaputt', 'Hallo', JSON.stringify({version: GAME_SAVE_VERSION, tick: 0})]) {
      const ergebnis = leseSpielstandDatei(inhalt, HUMAN_PLAYER_ID);
      expect(ergebnis.status).toBe('invalid');
      if (ergebnis.status === 'invalid') {
        expect(ergebnis.reason.length).toBeGreaterThan(0);
        expect(ergebnis.hinweis).toMatch(/bleibt unverändert/);
      }
    }
    // Datei mit BOM (manche Windows-Programme) laedt trotzdem.
    const mitBom = leseSpielstandDatei(`\uFEFF${laufendText}`, HUMAN_PLAYER_ID);
    expect(mitBom.status).toBe('ok');
    expect(storage.getItem(SAVE_KEY)).toBe(laufendText);
  });
});
