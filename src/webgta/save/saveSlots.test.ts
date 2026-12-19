import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SAVE_KEY,
  SAVE_VERSION,
  SaveManager,
  createDefaultSave,
  type StorageLike,
} from './SaveManager.ts';
import {
  SLOTS_META_KEY,
  SLOT_IDS,
  formatCash,
  formatLastSaved,
  formatPlayTime,
  sanitizeSlotName,
  slotDataKey,
  type SlotId,
} from './saveSlots.ts';
import {
  exportSaveToCode,
  exportSaveToJson,
  parseSaveImport,
} from './saveTransfer.ts';

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

test('Drei Slots: anlegen, laden, überschreiben, umbenennen und löschen', () => {
  const storage = new MemoryStorage();
  let clock = 10_000;
  const manager = new SaveManager({ storage, now: () => clock, browserTimer: false });

  const empty = manager.listSlots();
  assert.equal(empty.length, 3);
  assert.deepEqual(empty.map((slot) => slot.id), [...SLOT_IDS]);
  assert.ok(empty.every((slot) => slot.empty));
  assert.equal(empty[0]!.active, true);
  assert.equal(empty[0]!.name, 'Spielstand 1');
  assert.equal(manager.getActiveSlotId(), 1);

  // Slot 1 anlegen (neues Spiel) mit Name, Geld, Spielzeit und Kapitel.
  clock = 20_000;
  manager.setActiveSlot(1);
  manager.resetProgress();
  manager.updatePlayer({ cash: 1234 });
  manager.updateStats({ playTimeSec: 125 });
  manager.renameSlot(1, '  Meine   Nachtfahrt  ');
  assert.equal(manager.saveToSlot(1), true);
  const slot1 = manager.listSlots()[0]!;
  assert.equal(slot1.empty, false);
  assert.equal(slot1.name, 'Meine Nachtfahrt');
  assert.equal(slot1.cash, 1234);
  assert.equal(slot1.cashLabel, '1.234 $');
  assert.equal(slot1.playTimeSec, 125);
  assert.equal(slot1.playTimeLabel, '2 Min.');
  assert.match(slot1.chapterLabel, /^Kapitel 1/);
  assert.equal(slot1.savedAt, 20_000);
  assert.notEqual(slot1.savedLabel, 'noch nie');

  // Slot 2 anlegen: Slot 1 bleibt unberührt, aktiver Slot wechselt.
  clock = 30_000;
  manager.setActiveSlot(2);
  manager.resetProgress();
  manager.updatePlayer({ cash: 222 });
  assert.equal(manager.saveToSlot(2, 'Zweiter Stand'), true);
  assert.equal(manager.getActiveSlotId(), 2);
  assert.equal(manager.getActiveSlotName(), 'Zweiter Stand');
  const slotsAfter2 = manager.listSlots();
  assert.equal(slotsAfter2[0]!.cash, 1234, 'Slot 1 bleibt erhalten');
  assert.equal(slotsAfter2[1]!.cash, 222);
  assert.equal(slotsAfter2[1]!.active, true);
  assert.equal(slotsAfter2[0]!.active, false);
  assert.equal(slotsAfter2[2]!.empty, true);

  // Slot 1 laden: aktiver Slot wechselt, Daten kommen aus Slot 1.
  const loaded = manager.loadSlot(1);
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.player.cash, 1234);
  assert.equal(manager.getActiveSlotId(), 1);
  assert.equal(manager.state.player.cash, 1234);

  // Leeren Slot laden klappt nicht und ändert den aktiven Slot nicht.
  const missing = manager.loadSlot(3);
  assert.equal(missing.status, 'missing');
  assert.equal(manager.getActiveSlotId(), 1);

  // Überschreiben: Slot 1 mit neuem Stand, Slot 2 bleibt.
  clock = 40_000;
  manager.updatePlayer({ cash: 9999 });
  assert.equal(manager.saveToSlot(1), true);
  assert.equal(manager.listSlots()[0]!.cash, 9999);
  assert.equal(manager.listSlots()[1]!.cash, 222);

  // Umbenennen wird bereinigt und begrenzt.
  assert.equal(manager.renameSlot(1, '  '), 'Spielstand 1');
  assert.equal(sanitizeSlotName('abcdefghijklmnopqrstuvwxyz', 'x').length, 24);
  assert.equal(manager.renameSlot(1, 'Kapitelstand'), 'Kapitelstand');
  assert.equal(manager.listSlots()[0]!.name, 'Kapitelstand');

  // Slot 2 löschen, aktiver Slot 1 bleibt.
  assert.equal(manager.deleteSlot(2), true);
  assert.equal(manager.listSlots()[1]!.empty, true);
  assert.equal(manager.getActiveSlotId(), 1);
  assert.equal(storage.getItem(slotDataKey(2)), null);

  // Slot 3 füllen, dann aktiven Slot 1 löschen: Slot 3 wird aktiv.
  manager.setActiveSlot(3);
  manager.resetProgress();
  manager.updatePlayer({ cash: 333 });
  manager.saveToSlot(3);
  assert.equal(manager.loadSlot(1).status, 'ok');
  assert.equal(manager.deleteSlot(1), true);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(manager.getActiveSlotId(), 3);
  assert.equal(manager.listSlots()[0]!.empty, true);

  // Neu geladener Manager liest aktiven Slot 3 und die Meta-Daten.
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(reloaded.getActiveSlotId(), 3);
  assert.equal(reloaded.state.player.cash, 333);
  assert.ok(storage.getItem(SLOTS_META_KEY));
});

test('Alter Einzelstand (nebelhafen.save.v1) wird beim ersten Start in Slot 1 übernommen', () => {
  const storage = new MemoryStorage();
  const oldSave = {
    version: 1,
    savedAt: 5000,
    player: { x: 11, y: 0, z: -7, heading: 0, health: 85, armor: 10, cash: 4321, stamina: 90 },
    stats: { playTimeSec: 3600 },
    settings: { preset: 'high', volume: 0.4 },
  };
  const rawOld = JSON.stringify(oldSave);
  storage.setItem(SAVE_KEY, rawOld);

  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.status, 'ok');
  assert.equal(manager.getActiveSlotId(), 1);
  const slots = manager.listSlots();
  assert.equal(slots[0]!.empty, false);
  assert.equal(slots[0]!.name, 'Spielstand 1');
  assert.equal(slots[0]!.cash, 4321);
  assert.equal(slots[0]!.playTimeLabel, '1 Std. 0 Min.');
  assert.match(slots[0]!.chapterLabel, /^Kapitel 1/);
  assert.equal(slots[1]!.empty, true);
  assert.equal(slots[2]!.empty, true);
  // Nichts geht verloren: alter Schlüssel bleibt unverändert liegen und Daten sind migriert.
  assert.equal(storage.getItem(SAVE_KEY), rawOld);
  assert.equal(manager.state.player.x, 11);
  assert.equal(manager.state.player.cash, 4321);
  assert.equal(manager.state.version, SAVE_VERSION);
  assert.ok(storage.getItem(SLOTS_META_KEY), 'Slot-Register wird angelegt');

  // Neustart lädt denselben Stand aus Slot 1; Speichern aktualisiert Slot 1.
  manager.updatePlayer({ cash: 5000 });
  assert.equal(manager.save('manual'), true);
  const second = new SaveManager({ storage, browserTimer: false });
  assert.equal(second.status, 'ok');
  assert.equal(second.getActiveSlotId(), 1);
  assert.equal(second.state.player.cash, 5000);

  // Alter Stand mit unbekannter Version bleibt abgelehnt wie bisher.
  const badStorage = new MemoryStorage();
  badStorage.setItem(SAVE_KEY, JSON.stringify({ version: 42, player: { cash: 1 } }));
  const bad = new SaveManager({ storage: badStorage, browserTimer: false });
  assert.equal(bad.status, 'version');
  assert.equal(badStorage.getItem(SAVE_KEY), null);
  assert.ok(bad.listSlots().every((slot) => slot.empty));
});

test('Export (Datei/Code) und Import: gültige Stände, Migration alter Versionen, Import in Slot', () => {
  const storage = new MemoryStorage();
  const source = new SaveManager({ storage, now: () => 77_000, browserTimer: false });
  source.setActiveSlot(1);
  source.resetProgress();
  source.updatePlayer({ cash: 9876 });
  source.renameSlot(1, 'Exportstand');
  source.saveToSlot(1);

  // Datei-Export
  const json = exportSaveToJson(source.getSnapshot(), 77_000);
  const parsedJson = JSON.parse(json) as { format: string; save: { player: { cash: number } } };
  assert.equal(parsedJson.format, 'webgta-save');
  assert.equal(parsedJson.save.player.cash, 9876);
  const fromFile = parseSaveImport(json);
  assert.equal(fromFile.ok, true);
  if (!fromFile.ok) return;
  assert.equal(fromFile.save.player.cash, 9876);
  assert.equal(fromFile.migrated, false);
  assert.equal(fromFile.sourceVersion, SAVE_VERSION);

  // Code-Export (kompakt) inkl. Code-Block-Einfassung
  const code = exportSaveToCode(source.getSnapshot());
  assert.equal(parseSaveImport(code).ok, true);
  assert.equal(parseSaveImport('```json\n' + code + '\n```').ok, true);

  // Import in frischen Speicher in Slot 2
  const targetStorage = new MemoryStorage();
  const target = new SaveManager({ storage: targetStorage, browserTimer: false });
  target.setActiveSlot(1);
  target.updatePlayer({ cash: 500 });
  target.saveToSlot(1, 'Alt');
  assert.equal(target.importIntoSlot(2, fromFile.save), true);
  assert.equal(target.getActiveSlotId(), 2);
  const slots = target.listSlots();
  assert.equal(slots[0]!.cash, 500, 'Slot 1 bleibt beim Import unberührt');
  assert.equal(slots[1]!.cash, 9876);
  assert.equal(slots[1]!.active, true);
  const loaded = target.loadSlot(2);
  assert.equal(loaded.status, 'ok');
  assert.equal(loaded.state.player.cash, 9876);

  // Migration: alter Version-1-Stand (roher Spielstand) wird auf aktuelle Version gehoben.
  const legacyExport = JSON.stringify({
    version: 1,
    savedAt: 1000,
    player: { x: 5, y: 0, z: 7, cash: 777, health: 90, armor: 0, heading: 0, stamina: 80 },
    missions: { completed: ['delivery'], failed: [], active: null, checkpointIndex: 0, timeLeftSec: 0 },
    settings: { preset: 'high', volume: 0.4 },
  });
  const migrated = parseSaveImport(legacyExport);
  assert.equal(migrated.ok, true);
  if (!migrated.ok) return;
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.sourceVersion, 1);
  assert.equal(migrated.save.version, SAVE_VERSION);
  assert.equal(migrated.save.player.cash, 777);
  assert.equal(migrated.save.player.x, 5);
  assert.ok(migrated.save.story.completedBeats.includes('ch1-mission-delivery'));
});

test('Ungültige Datei/Code wird beim Import abgelehnt und meldet einen Grund', () => {
  const invalid: Array<[string, string]> = [
    ['', 'leer'],
    ['   ', 'leer'],
    ['kein json', 'kein gültiger'],
    ['{ kaputt', 'kein gültiger'],
    ['[1,2,3]', 'kein'],
    ['"nur text"', 'kein'],
    ['{"foo":1}', 'Versionsfeld'],
    ['{"version":3}', 'Spielerdaten'],
    ['{"version":3,"player":{}}', 'Spielerdaten'],
    ['{"version":3,"player":{"cash":"viel"}}', 'Spielerdaten'],
    ['{"version":99,"player":{"cash":5}}', 'Version'],
    ['{"version":0,"player":{"cash":5}}', 'Version'],
    ['{"format":"webgta-save","save":{"version":3,"player":{"cash":"x"}}}', 'Spielerdaten'],
  ];
  for (const [text, needle] of invalid) {
    const result = parseSaveImport(text);
    assert.equal(result.ok, false, `sollte abgelehnt werden: ${text.slice(0, 40)}`);
    if (result.ok) continue;
    assert.ok(result.error.toLowerCase().includes(needle.toLowerCase()), `Grund für ${text.slice(0, 40)}: ${result.error}`);
  }
  // Gültige Hülle, aber unbekannte Zukunftsversion
  const future = JSON.stringify({ format: 'webgta-save', save: { version: 99, player: { cash: 5 } } });
  assert.equal(parseSaveImport(future).ok, false);
});

test('Format-Helfer für Slot-Übersicht', () => {
  assert.equal(formatPlayTime(0), 'unter 1 Min.');
  assert.equal(formatPlayTime(59), 'unter 1 Min.');
  assert.equal(formatPlayTime(60), '1 Min.');
  assert.equal(formatPlayTime(125), '2 Min.');
  assert.equal(formatPlayTime(3660), '1 Std. 1 Min.');
  assert.equal(formatCash(0), '0 $');
  assert.equal(formatCash(1234567), '1.234.567 $');
  assert.equal(formatLastSaved(0), 'noch nie');
  assert.notEqual(formatLastSaved(1_700_000_000_000), 'noch nie');
  // Export/Import eines neuen Standes enthält alle Pflichtfelder.
  const fresh = createDefaultSave(1000);
  const result = parseSaveImport(exportSaveToJson(fresh, 1000));
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.save.player.cash, fresh.player.cash);
    assert.equal(result.save.version, SAVE_VERSION);
  }
  // Alle drei Slot-Schlüssel sind eindeutig, Slot 1 bleibt der alte Schlüssel.
  const keys = new Set(SLOT_IDS.map((id: SlotId) => slotDataKey(id)));
  assert.equal(keys.size, 3);
  assert.equal(slotDataKey(1), SAVE_KEY);
});
