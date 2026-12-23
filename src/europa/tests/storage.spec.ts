import {describe, expect, it} from 'vitest';
import {GAME_SAVE_VERSION} from '../core/types';
import {createGame, serializeGame, stepTick} from '../core/state';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {SAVE_KEY, clearSave, loadGame, saveGame, type StorageLike} from '../game/storage';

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

describe('Spielstand speichern und laden (localStorage)', () => {
  it('leerer Speicher meldet "empty"', () => {
    expect(loadGame(new FakeStorage(), HUMAN_PLAYER_ID)).toEqual({status: 'empty'});
    expect(loadGame(null, HUMAN_PLAYER_ID)).toEqual({status: 'empty'});
  });

  it('speichert und lädt eine Partie unverändert', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('DE'));
    stepTick(game);
    stepTick(game);
    expect(saveGame(storage, game)).toBe(true);
    expect(storage.getItem(SAVE_KEY)).toBe(serializeGame(game));
    const loaded = loadGame(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.state.tick).toBe(2);
      expect(loaded.state.playerNation[HUMAN_PLAYER_ID]).toBe('DE');
      expect(Object.keys(loaded.state.cities)).toHaveLength(327);
      expect(loaded.state.nations.DE.money).toBe(game.nations.DE.money);
    }
  });

  it('weist einen Spielstand mit falscher Version ab und löscht ihn', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('FR'));
    const raw = JSON.parse(serializeGame(game));
    raw.version = GAME_SAVE_VERSION + 1;
    storage.setItem(SAVE_KEY, JSON.stringify(raw));
    const loaded = loadGame(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('invalid');
    if (loaded.status === 'invalid') {
      expect(loaded.reason).toMatch(/Version/);
    }
    expect(storage.getItem(SAVE_KEY)).toBeNull();
  });

  it('weist kaputten JSON-Text ab und löscht ihn', () => {
    const storage = new FakeStorage();
    storage.setItem(SAVE_KEY, '{kaputt');
    const loaded = loadGame(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('invalid');
    expect(storage.getItem(SAVE_KEY)).toBeNull();
  });

  it('weist unvollständige Spielstände ab', () => {
    const storage = new FakeStorage();
    storage.setItem(SAVE_KEY, JSON.stringify({version: GAME_SAVE_VERSION, tick: 0}));
    expect(loadGame(storage, HUMAN_PLAYER_ID).status).toBe('invalid');

    // Gültiges Format, aber ohne den menschlichen Spieler.
    const game = createGame(buildGameSetup('IT'));
    const raw = JSON.parse(serializeGame(game));
    delete raw.players[HUMAN_PLAYER_ID];
    storage.setItem(SAVE_KEY, JSON.stringify(raw));
    const loaded = loadGame(storage, HUMAN_PLAYER_ID);
    expect(loaded.status).toBe('invalid');
    expect(storage.getItem(SAVE_KEY)).toBeNull();
  });

  it('meldet Fehler, wenn der Speicher gesperrt oder voll ist', () => {
    const broken: StorageLike = {
      getItem() {
        throw new Error('gesperrt');
      },
      setItem() {
        throw new Error('voll');
      },
      removeItem() {},
    };
    expect(loadGame(broken, HUMAN_PLAYER_ID).status).toBe('empty');
    const game = createGame(buildGameSetup('ES'));
    expect(saveGame(broken, game)).toBe(false);
    expect(saveGame(null, game)).toBe(false);
  });

  it('clearSave löscht den Eintrag', () => {
    const storage = new FakeStorage();
    const game = createGame(buildGameSetup('PL'));
    saveGame(storage, game);
    clearSave(storage);
    expect(loadGame(storage, HUMAN_PLAYER_ID).status).toBe('empty');
  });
});
