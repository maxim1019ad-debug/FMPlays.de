import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SAVE_KEY,
  SAVE_VERSION,
  SaveManager,
  createDefaultSave,
  sanitizeSave,
  type StorageLike,
} from '../save/SaveManager.ts';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

test('Save: justice ist additiv und alte v2.8-Spielstände laden weiter', () => {
  assert.equal(SAVE_VERSION, 3);
  assert.equal(SAVE_KEY, 'nebelhafen.save.v1');
  const fresh = createDefaultSave();
  assert.equal(fresh.justice.arrests, 0);
  assert.equal(fresh.justice.prison, null);

  // Alter Spielstand ohne justice-Feld (v2.8-Form) bleibt gültig.
  const legacy = {
    version: 2,
    savedAt: 123,
    player: { x: 10, y: 0, z: 20, heading: 0, health: 80, armor: 10, cash: 1234, stamina: 90, medkits: 1 },
    wanted: { level: 2, heat: 0.3, inPursuit: true },
    phone: { messages: [], contacts: [{ id: 'mara', name: 'Mara', role: 'Barista', info: 'Tipp' }], waypoint: null, transactions: [] },
    airwater: { boatRaceWins: 1 },
  };
  const loaded = sanitizeSave(legacy);
  assert.equal(loaded.player.cash, 1234);
  assert.equal(loaded.wanted.level, 2);
  assert.equal(loaded.justice.arrests, 0);
  assert.equal(loaded.justice.prison, null);
  assert.equal(loaded.phone.contacts.length, 1);
  assert.equal(loaded.airwater.boatRaceWins, 1);
});

test('Save: Gefängnis-Zustand und Einsatzzahlen werden gespeichert und geladen', () => {
  const storage = new MemoryStorage();
  const first = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  first.updateJustice({
    arrests: 2,
    escapes: 1,
    bribes: 1,
    finesPaid: 400,
    emergencyJobs: 3,
    emergencyEarnings: 1050,
    prison: {
      active: true,
      level: 3,
      phase: 'cell',
      remainingSec: 25,
      fine: 500,
      sentenceSec: 36,
      escapeMethod: null,
      escapeProgressSec: 0,
    },
  });
  assert.equal(first.save('manual'), true);

  const second = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  const state = second.state.justice;
  assert.equal(second.status, 'ok');
  assert.equal(state.arrests, 2);
  assert.equal(state.escapes, 1);
  assert.equal(state.finesPaid, 400);
  assert.equal(state.emergencyJobs, 3);
  assert.equal(state.emergencyEarnings, 1050);
  assert.equal(state.prison?.active, true);
  assert.equal(state.prison?.remainingSec, 25);
  assert.equal(state.prison?.fine, 500);

  // Ungültige Werte werden bereinigt.
  const cleaned = sanitizeSave({ justice: { arrests: -5, prison: { active: true, level: 99, remainingSec: 'x' } } });
  assert.equal(cleaned.justice.arrests, 0);
  assert.equal(cleaned.justice.prison?.level, 5);
});
