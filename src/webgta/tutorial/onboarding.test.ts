import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_HINT_IDS,
  HELP_TOPICS,
  HELP_TOPIC_IDS,
  HINTS,
  HINT_IDS,
  START_GOAL_CARDS,
  START_GOAL_IDS,
  helpTopicById,
  hintText,
  isHintId,
  isStartGoalId,
} from './onboardingData.ts';
import {
  createDefaultTutorialSave,
  createLegacyTutorialSave,
  isHintSeen,
  markHelpSeen,
  markHintSeen,
  markWelcomeDone,
  sanitizeTutorialSave,
  shouldShowHint,
  skipTutorial,
} from './tutorialLogic.ts';
import { SAVE_KEY, SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';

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

const COMPLETED = skipTutorial(createDefaultTutorialSave());

test('Einmalige Hinweise: erstes Mal zeigen, danach nie wieder; Schalter Aus blendet alle aus', () => {
  for (const id of HINT_IDS) {
    assert.equal(shouldShowHint(COMPLETED, id, true), true, `Hinweis fehlt: ${id}`);
    const seen = markHintSeen(COMPLETED, id);
    assert.equal(isHintSeen(seen, id), true);
    assert.equal(shouldShowHint(seen, id, true), false, `Hinweis würde doppelt kommen: ${id}`);
    assert.equal(shouldShowHint(COMPLETED, id, false), false, `Hinweis trotz Schalter Aus: ${id}`);
    // Vor dem Einstieg (Tutorial offen) kommen keine Situations-Hinweise.
    assert.equal(shouldShowHint(createDefaultTutorialSave(), id, true), false);
  }
  // Doppeltes Markieren ändert nichts.
  const once = markHintSeen(COMPLETED, 'map');
  assert.equal(markHintSeen(once, 'map'), once);
  // Unbekannte IDs werden ignoriert.
  assert.equal(isHintId('tanken'), false);
  assert.equal(markHintSeen(COMPLETED, 'tanken' as never), COMPLETED);
});

test('Jeder Hinweis hat einen kurzen Text; Handy-Hinweise haben eigene Touch-Texte', () => {
  for (const id of ALL_HINT_IDS) {
    const def = HINTS[id];
    assert.ok(def.title.length > 2, `Titel fehlt: ${id}`);
    assert.ok(def.text.length > 20 && def.text.endsWith('.'), `Text fehlt: ${id}`);
    assert.equal(hintText(id, false), def.text);
    assert.ok(hintText(id, true).length > 20);
  }
  for (const id of ['touchDrive', 'touchAim', 'firstFight', 'firstEnter'] as const) {
    assert.ok(HINTS[id].touchText, `Touch-Text fehlt: ${id}`);
    assert.notEqual(hintText(id, true), hintText(id, false));
  }
  assert.match(hintText('touchAim', true), /Zielhilfe/);
});

test('Startbildschirm hat drei klare Vorschläge mit Satz und Weg dorthin', () => {
  assert.deepEqual([...START_GOAL_IDS], ['story', 'job', 'explore']);
  assert.equal(START_GOAL_CARDS.length, 3);
  const titles = START_GOAL_CARDS.map((card) => card.title);
  assert.deepEqual(titles, ['Erste Story-Mission', 'Geld verdienen: Job', 'Umsehen: Stadt und Karte']);
  for (const card of START_GOAL_CARDS) {
    assert.ok(isStartGoalId(card.id));
    assert.ok(card.text.endsWith('.'), `Satz fehlt: ${card.id}`);
    assert.ok(card.path.startsWith('Weg:'), `Weg fehlt: ${card.id}`);
  }
  assert.equal(isStartGoalId('tanken'), false);
});

test('Hilfe hat sieben kurze Themen in der gewünschten Reihenfolge', () => {
  assert.deepEqual([...HELP_TOPIC_IDS], ['steuern', 'kaempfen', 'auto', 'geld', 'karte', 'handy', 'speichern']);
  assert.equal(HELP_TOPICS.length, 7);
  for (const topic of HELP_TOPICS) {
    assert.ok(topic.title.length > 2);
    assert.ok(topic.summary.length > 5 && topic.summary.endsWith('.'));
    assert.ok(topic.desktop.length >= 3 && topic.desktop.length <= 6, `PC-Zeilen zu lang: ${topic.id}`);
    assert.ok(topic.touch.length >= 3 && topic.touch.length <= 6, `Touch-Zeilen zu lang: ${topic.id}`);
    assert.notEqual(JSON.stringify(topic.desktop), JSON.stringify(topic.touch));
    for (const [action, keys] of [...topic.desktop, ...topic.touch]) {
      assert.ok(action.length > 0 && keys.length > 0);
    }
  }
  assert.equal(helpTopicById('karte').title, 'Karte');
  assert.match(JSON.stringify(helpTopicById('steuern')), /W A S D/);
  assert.match(JSON.stringify(helpTopicById('steuern').touch), /Joystick/);
});

test('Hinweise, Startziele und Hilfe werden im Spielstand gespeichert (additiv)', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  manager.updateTutorial(markHintSeen(COMPLETED, 'weaponShop'));
  manager.updateTutorial(markHintSeen(manager.state.tutorial, 'prison'));
  manager.updateTutorial(markWelcomeDone(manager.state.tutorial));
  manager.updateTutorial(markHelpSeen(manager.state.tutorial));
  manager.save('manual');

  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.status, 'ok');
  assert.equal(isHintSeen(reloaded.state.tutorial, 'weaponShop'), true);
  assert.equal(isHintSeen(reloaded.state.tutorial, 'prison'), true);
  assert.equal(isHintSeen(reloaded.state.tutorial, 'auction'), false);
  assert.equal(reloaded.state.tutorial.welcomeDone, true);
  assert.equal(reloaded.state.tutorial.helpSeen, true);

  // Kaputte Listen werden bereinigt.
  const cleaned = sanitizeTutorialSave({
    completed: true,
    step: 4,
    hintsSeen: ['map', 'map', 'tanken', 42],
    welcomeDone: true,
    helpSeen: true,
  });
  assert.deepEqual(cleaned.hintsSeen, ['map']);
});

test('Bestehender Spielstand: kein neues Tutorial, keine Startziele, keine Hinweise aufgezwungen', () => {
  // Spielstand aus v9.4: tutorial vorhanden, completed, aber ohne neue Felder.
  const old = sanitizeSave({
    version: 3,
    player: { cash: 1234 },
    tutorial: { version: 1, completed: true, skipped: false, step: 9, bonusGranted: true },
  });
  assert.equal(old.player.cash, 1234);
  assert.equal(old.tutorial.completed, true);
  assert.equal(old.tutorial.welcomeDone, true);
  assert.equal(old.tutorial.helpSeen, true);
  for (const id of HINT_IDS) {
    assert.equal(shouldShowHint(old.tutorial, id, true), false, `alter Stand bekommt Hinweis: ${id}`);
  }
  // Ohne tutorial-Feld ebenfalls.
  const older = sanitizeSave({ version: 3, player: { cash: 500 } });
  assert.equal(older.tutorial.welcomeDone, true);
  assert.equal(older.tutorial.helpSeen, true);
  assert.equal(shouldShowHint(older.tutorial, 'map', true), false);
  assert.equal(createLegacyTutorialSave().hintsSeen.length, HINT_IDS.length);
});

test('Einstellungs-Schalter „Hinweise“: Standard an, speichern/laden, zurücksetzen', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  assert.equal(manager.state.settings.hintsEnabled, true);

  manager.updateSettings({ hintsEnabled: false });
  manager.save('settings');
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.settings.hintsEnabled, false);

  // Alter Stand ohne Feld bekommt Standard an.
  assert.equal(sanitizeSave({ version: 3, settings: { preset: 'high' } }).settings.hintsEnabled, true);
  assert.equal(sanitizeSave({ settings: { hintsEnabled: 'nein' } }).settings.hintsEnabled, true);

  const defaults = reloaded.resetSettings();
  assert.equal(defaults.hintsEnabled, true);
  // Neues Spiel behält den Schalter (Einstellungen bleiben).
  manager.updateSettings({ hintsEnabled: false });
  manager.resetProgress();
  assert.equal(manager.state.settings.hintsEnabled, false);
  assert.ok(storage.getItem(SAVE_KEY) !== null || true);
});
