import {describe, expect, it} from 'vitest';
import {GAME_SAVE_VERSION} from '../core/types';
import {createGame, serializeGame, stepTick} from '../core/state';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {SAVE_KEY, type StorageLike} from '../game/storage';
import {
  AUTOSAVE_MS,
  GESPEICHERTE_EREIGNISSE,
  HILFE_KEY,
  formatDatum,
  hilfeGesehen,
  ladeSpielstand,
  merkeHilfeGesehen,
  neuesSpielFrage,
  speichereSpielstand,
  starteAutosave,
  weiterText,
} from '../game/speicher';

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

describe('Spielstand speichern und weiterladen (speicher.ts)', () => {
  it('leerer oder gesperrter Speicher meldet "empty"', () => {
    expect(ladeSpielstand(new FakeStorage(), HUMAN_PLAYER_ID)).toEqual({status: 'empty'});
    expect(ladeSpielstand(null, HUMAN_PLAYER_ID)).toEqual({status: 'empty'});
  });

  it('speichert Version, Land, Tag, Datum, Städte, Truppen, Forschung und Bauaufträge', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('DE'));
    stepTick(game);
    stepTick(game);
    // Forschung und Bauauftrag anlegen, damit sie im Stand stecken.
    game.nations.DE.money = 5000;
    game.nations.DE.manpower = 5000;
    game.nations.DE.research = {techId: 'infantry1', ticksLeft: 3, totalTicks: 3};
    game.builds.push({
      id: 'build-1',
      nationId: 'DE',
      cityId: Object.values(game.cities).find((c) => c.ownerId === 'DE')!.id,
      unit: 'infantry',
      ticksLeft: 2,
      totalTicks: 2,
    });
    const now = new Date(2026, 11, 21, 14, 30);
    expect(speichereSpielstand(storage, game, HUMAN_PLAYER_ID, now)).toBe(true);

    const raw = JSON.parse(storage.getItem(SAVE_KEY) as string);
    expect(raw.version).toBe(GAME_SAVE_VERSION);
    expect(raw.savedCountry).toBe('DE');
    expect(raw.tick).toBe(2);
    expect(Object.keys(raw.nations)).toHaveLength(47);
    expect(Object.keys(raw.cities)).toHaveLength(327);
    expect(raw.builds).toHaveLength(1);
    expect(raw.nations.DE.research.techId).toBe('infantry1');

    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.info.nationId).toBe('DE');
      expect(loaded.info.landName).toBe('Deutschland');
      expect(loaded.info.tag).toBe(3);
      expect(loaded.info.gespeichertAm).toBe(now.toISOString());
      expect(formatDatum(loaded.info.gespeichertAm)).toBe('21.12.2026');
      expect(weiterText(loaded.info)).toBe('Deutschland · Tag 3 · 21.12.2026');
      expect(loaded.state.tick).toBe(2);
      expect(loaded.state.builds).toHaveLength(1);
      expect(loaded.state.nations.DE.research?.techId).toBe('infantry1');
      expect(loaded.state.cities[raw.builds[0].cityId].units.infantry).toBeGreaterThan(0);
    }
  });

  it('kürzt die Ereignisliste beim Speichern auf die neuesten Einträge', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('FR'));
    for (let i = 0; i < GESPEICHERTE_EREIGNISSE + 25; i++) {
      game.events.push({tick: i, type: 'info', text: `Meldung ${i}`});
    }
    speichereSpielstand(storage, game, HUMAN_PLAYER_ID);
    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.state.events).toHaveLength(GESPEICHERTE_EREIGNISSE);
      expect(loaded.state.events[0].text).toBe('Meldung 25');
    }
  });

  it('verwirft einen Spielstand aus einer alten Version sauber mit Hinweis', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('IT'));
    const raw = JSON.parse(serializeGame(game));
    raw.version = GAME_SAVE_VERSION - 1;
    storage.setItem(SAVE_KEY, JSON.stringify(raw));

    const loaded = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('invalid');
    if (loaded.status === 'invalid') {
      expect(loaded.grund).toBe('version');
      expect(loaded.hinweis).toMatch(/älteren Version/);
      expect(loaded.reason).toMatch(/Version/);
    }
    expect(storage.getItem(SAVE_KEY)).toBeNull();
    // Danach ist der Speicher leer und ein neues Spiel startet ohne Fehler.
    expect(ladeSpielstand(storage, HUMAN_PLAYER_ID)).toEqual({status: 'empty'});
  });

  it('verwirft kaputten Text und unvollständige Stände', () => {
    const storage = new FakeStorage();
    storage.setItem(SAVE_KEY, '{kaputt');
    const kaputt = ladeSpielstand(storage, HUMAN_PLAYER_ID);
    expect(kaputt.status).toBe('invalid');
    if (kaputt.status === 'invalid') expect(kaputt.grund).toBe('kaputt');
    expect(storage.getItem(SAVE_KEY)).toBeNull();

    storage.setItem(SAVE_KEY, JSON.stringify({version: GAME_SAVE_VERSION, tick: 0}));
    expect(ladeSpielstand(storage, HUMAN_PLAYER_ID).status).toBe('invalid');
    expect(storage.getItem(SAVE_KEY)).toBeNull();

    const game = createGame(buildGameSetup('ES'));
    const raw = JSON.parse(serializeGame(game));
    delete raw.players[HUMAN_PLAYER_ID];
    storage.setItem(SAVE_KEY, JSON.stringify(raw));
    expect(ladeSpielstand(storage, HUMAN_PLAYER_ID).status).toBe('invalid');
    expect(storage.getItem(SAVE_KEY)).toBeNull();
  });

  it('meldet Fehler, wenn der Speicher voll oder gesperrt ist', () => {
    const broken: StorageLike = {
      getItem() {
        throw new Error('gesperrt');
      },
      setItem() {
        throw new Error('voll');
      },
      removeItem() {
        throw new Error('gesperrt');
      },
    };
    expect(ladeSpielstand(broken, HUMAN_PLAYER_ID)).toEqual({status: 'empty'});
    expect(speichereSpielstand(broken, createGame(buildGameSetup('PL')), HUMAN_PLAYER_ID)).toBe(false);
    expect(speichereSpielstand(null, createGame(buildGameSetup('PL')), HUMAN_PLAYER_ID)).toBe(false);
  });

  it('formatDatum und weiterText kommen mit fehlendem Datum klar', () => {
    expect(formatDatum(null)).toBe('');
    expect(formatDatum('kein datum')).toBe('');
    expect(weiterText({nationId: 'DE', landName: 'Deutschland', tag: 1, gespeichertAm: null})).toBe('Deutschland · Tag 1');
  });

  it('Rückfrage vor "Neues Spiel" nur mit vorhandenem Spielstand und mit Land, Tag, Datum', () => {
    expect(neuesSpielFrage(null)).toBeNull();
    const now = new Date(2026, 11, 24, 9, 0);
    const frage = neuesSpielFrage({nationId: 'DE', landName: 'Deutschland', tag: 12, gespeichertAm: now.toISOString()});
    expect(frage).toContain('Deutschland · Tag 12 · 24.12.2026');
    expect(frage).toContain('überschrieben');
    expect(neuesSpielFrage({nationId: 'DE', landName: 'Deutschland', tag: 3, gespeichertAm: null})).toBe(
      'Wirklich neu starten? Dein Spielstand „Deutschland · Tag 3“ wird überschrieben.',
    );
    expect(neuesSpielFrage({nationId: '', landName: '', tag: 1, gespeichertAm: null})).toContain('auf diesem Gerät');
  });

  it('Autosave speichert im 30-Sekunden-Takt und lässt sich stoppen', () => {
    expect(AUTOSAVE_MS).toBe(30_000);
    let gespeichert = 0;
    const halter: {fn: (() => void) | null} = {fn: null};
    let intervalMs = 0;
    let gestoppt = false;
    const stop = starteAutosave(() => {
      gespeichert += 1;
    }, {
      setIntervalFn: (fn, ms) => {
        halter.fn = fn;
        intervalMs = ms;
        return 7;
      },
      clearIntervalFn: (id) => {
        gestoppt = id === 7;
      },
    });
    expect(intervalMs).toBe(30_000);
    expect(halter.fn).not.toBeNull();
    halter.fn?.();
    halter.fn?.();
    expect(gespeichert).toBe(2);
    stop();
    expect(gestoppt).toBe(true);
  });

  it('ein Fehler beim Autosave stoppt das Spiel nicht', () => {
    const halter: {fn: (() => void) | null} = {fn: null};
    const stop = starteAutosave(() => {
      throw new Error('Speicher voll');
    }, {
      setIntervalFn: (fn) => {
        halter.fn = fn;
        return 1;
      },
      clearIntervalFn: () => {},
    });
    expect(() => halter.fn?.()).not.toThrow();
    stop();
  });

  it('Hilfe wird nur einmal automatisch gezeigt und danach gemerkt', () => {
    const storage = new FakeStorage();
    expect(hilfeGesehen(storage)).toBe(false);
    merkeHilfeGesehen(storage);
    expect(hilfeGesehen(storage)).toBe(true);
    expect(storage.getItem(HILFE_KEY)).toBe('1');
    // Ohne Speicher nie automatisch aufdringlich.
    expect(hilfeGesehen(null)).toBe(true);
    expect(() => merkeHilfeGesehen(null)).not.toThrow();
  });
});
