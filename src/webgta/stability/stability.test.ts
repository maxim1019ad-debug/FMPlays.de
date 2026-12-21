import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOADING_RETRY_LABEL,
  LOADING_SLOW_MS,
  LOADING_VERY_SLOW_MS,
  LoadingTracker,
  bootErrorMessage,
  loadingFailureMessage,
  loadingSlowMessage,
  withTimeout,
} from './loading.ts';
import {
  CRASH_LOG_KEY,
  CRASH_LOG_MAX,
  CrashLog,
  classifyCrash,
  crashOverlayCopy,
  describeFailureForPlayer,
  friendlyErrorMessage,
  webglUnavailableMessage,
  type KeyValueStorage,
} from './crashGuard.ts';
import {
  LONG_BACKGROUND_MS,
  NETWORK_BACK_MESSAGE,
  NETWORK_FAILED_MESSAGE,
  NETWORK_OFFLINE_MESSAGE,
  NETWORK_RETRY_LABEL,
  NetworkWatch,
  backgroundReturn,
} from './recovery.ts';
import {
  CORRUPT_BACKUP_KEY as SAVE_CORRUPT_BACKUP_KEY,
  SAFETY_KEY,
  SAVE_KEY,
  SaveManager,
} from '../save/SaveManager.ts';
import { SLOTS_META_KEY } from '../save/saveSlots.ts';

class MemoryStorage implements KeyValueStorage {
  readonly data = new Map<string, string>();
  failWrites = false;
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) {
      const error = new Error('QuotaExceededError: Speicher voll');
      error.name = 'QuotaExceededError';
      throw error;
    }
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

/** Kein Fachbegriff in Spielermeldungen (einfaches Deutsch). */
function assertSimpleGerman(text: string): void {
  assert.ok(text.length > 10, 'Meldung ist zu kurz');
  assert.doesNotMatch(text, /webgl2|error|exception|stack|undefined|null|quota|fetch|localhost|TypeError/i);
}

// ------------------------------------------------------------ Laden

test('Ladebildschirm: echter Fortschritt über Welt, Texturen, Figuren und Systeme', () => {
  const tracker = new LoadingTracker(0);
  assert.equal(tracker.percent, 0);
  assert.equal(tracker.isComplete, false);

  tracker.setStep('engine', 1);
  const afterEngine = tracker.percent;
  tracker.setStep('textures', 0.5);
  const afterTextures = tracker.percent;
  assert.ok(afterTextures > afterEngine && afterTextures < 100);

  tracker.setStep('figures', 0.5);
  tracker.setStep('world', 0.5);
  tracker.setStep('systems', 0.5);
  assert.ok(tracker.percent > afterTextures);
  // Solange nicht alles fertig ist, nie 100 % anzeigen.
  assert.ok(tracker.percent <= 99);

  tracker.completeStep('engine');
  tracker.completeStep('textures');
  tracker.completeStep('figures');
  tracker.completeStep('world');
  tracker.completeStep('systems');
  assert.equal(tracker.isComplete, true);
  assert.equal(tracker.percent, 100);
  assert.equal(tracker.message(), 'Fertig – das Spiel startet.');
  assert.ok(tracker.steps().every((step) => step.state === 'done'));
});

test('Ladebildschirm: ehrliche Meldung, wenn es länger dauert', () => {
  const tracker = new LoadingTracker(0);
  tracker.setStep('world', 0.3);
  assert.equal(tracker.slowMessage(LOADING_SLOW_MS - 1), null);
  assert.equal(loadingSlowMessage(0), null);
  const slow = loadingSlowMessage(LOADING_SLOW_MS);
  assert.ok(slow && /länger als sonst/.test(slow));
  assertSimpleGerman(slow!);
  const verySlow = loadingSlowMessage(LOADING_VERY_SLOW_MS);
  assert.ok(verySlow && /Erneut versuchen/.test(verySlow));
  assertSimpleGerman(verySlow!);
  assert.equal(tracker.message(), 'Welt wird aufgebaut … 22 %'.replace('22', String(tracker.percent)));
});

test('Ladeabbruch: hängende Datei blockiert nicht, Fehler wird gemeldet und „Erneut versuchen“ angeboten', async () => {
  // Hängende Datei: withTimeout lehnt nach Ablauf ab, das Laden geht weiter.
  const hanging = new Promise<string>(() => undefined);
  const started = Date.now();
  await assert.rejects(withTimeout(hanging, 30, 'hängt.glb'), /Zeitüberschreitung/);
  assert.ok(Date.now() - started < 1000);
  // Schnelle Datei kommt normal durch.
  assert.equal(await withTimeout(Promise.resolve('ok'), 50, 'schnell.glb'), 'ok');

  const tracker = new LoadingTracker(0);
  tracker.setStep('textures', 0.5);
  tracker.reportFailure('hängt.glb', 'model');
  tracker.reportFailure('hängt.glb', 'model');
  tracker.reportFailure('textur.webp', 'texture');
  assert.equal(tracker.failedCount, 2, 'doppelte Dateien werden nur einmal gezählt');
  const notice = tracker.failureNotice();
  assert.ok(notice && /2 Dateien konnten nicht geladen werden/.test(notice));
  assertSimpleGerman(notice!);
  assert.match(tracker.message(), /Ersatz-Modellen/);
  assert.equal(loadingFailureMessage(1), '1 Datei konnte nicht geladen werden. Das Spiel läuft mit einfachen Ersatz-Modellen weiter.');
  assert.equal(LOADING_RETRY_LABEL, 'Erneut versuchen');

  // Startfehler in einfachem Deutsch.
  const msg = bootErrorMessage(new Error('WebGL context creation failed'));
  assertSimpleGerman(msg);
  assert.match(msg, /3D-Grafik/);

  // Echte Startfehler: kurze technische Info + Hinweis auf den Fehlerspeicher statt „Internetverbindung“.
  const detail = bootErrorMessage(new ReferenceError("Cannot access 'vt' before initialization"));
  assert.match(detail, /ReferenceError/);
  assert.match(detail, /webgta\.crashlog\.v1/);
  assert.doesNotMatch(detail, /Internetverbindung/);
  assert.ok(detail.length < 480);
});

// ------------------------------------------------------------ Fehlerfang

test('Fehlerfang: Fehler werden in einfachem Deutsch gemeldet, ohne Fachbegriffe', () => {
  assert.equal(classifyCrash(new Error('RangeError: Array buffer allocation failed')), 'memory');
  assert.equal(classifyCrash(new Error('WebGL context lost')), 'webgl');
  assert.equal(classifyCrash(new Error('Failed to fetch')), 'network');
  assert.equal(classifyCrash(new Error('QuotaExceededError: storage full')), 'storage');
  assert.equal(classifyCrash(new Error('irgendwas')), 'unknown');

  for (const kind of ['memory', 'webgl', 'network', 'storage', 'unknown'] as const) {
    const message = friendlyErrorMessage(kind);
    assertSimpleGerman(message);
    const copy = crashOverlayCopy(kind);
    assert.equal(copy.continueLabel, 'Weiterspielen (letzter Speicherpunkt)');
    assert.equal(copy.reloadLabel, 'Neu laden');
    assert.ok(copy.note.includes('Spielstand bleibt erhalten'));
    assertSimpleGerman(copy.title.replace('Fehler', 'Problem'));
  }
  assertSimpleGerman(webglUnavailableMessage());
  assertSimpleGerman(describeFailureForPlayer(new Error('TypeError: cannot read x')));
});

test('Fehlerfang: Absturz-Log speichert, begrenzt und leert das Protokoll', () => {
  const storage = new MemoryStorage();
  let now = 1000;
  const log = new CrashLog(storage, () => now);
  assert.deepEqual(log.read(), []);
  const entry = log.record({ error: new TypeError('x is undefined'), where: 'window.error' });
  now = 2000;
  log.record({ error: 'Out of memory', where: 'renderer' });
  assert.equal(entry.kind, 'unknown');
  assertSimpleGerman(entry.message);
  assert.ok(entry.detail.includes('TypeError'));
  const entries = log.read();
  assert.equal(entries.length, 2);
  assert.equal(entries[0]!.kind, 'memory', 'neuester Eintrag steht oben');
  assert.equal(entries[0]!.at, 2000);

  // Viele Fehler: Liste bleibt begrenzt.
  for (let i = 0; i < CRASH_LOG_MAX + 5; i += 1) log.record({ error: new Error(`Fehler ${i}`), where: 'test' });
  assert.equal(log.read().length, CRASH_LOG_MAX);
  assert.ok(storage.getItem(CRASH_LOG_KEY)?.includes('"kind"'));
  // Defektes Protokoll wird nicht zum Absturz.
  storage.setItem(CRASH_LOG_KEY, '{kaputt');
  assert.deepEqual(log.read(), []);
  storage.setItem(CRASH_LOG_KEY, JSON.stringify([entry]));
  log.clear();
  assert.equal(storage.getItem(CRASH_LOG_KEY), null);
  // Ohne Speicher (Privatmodus) funktioniert das Log trotzdem.
  const noStorage = new CrashLog(null);
  assert.doesNotThrow(() => noStorage.record({ error: 'x', where: 'test' }));
  assert.deepEqual(noStorage.read(), []);
});

// ------------------------------------------------------------ Spielstand

test('Beschädigter Spielstand wird gemeldet und nicht überschrieben', () => {
  const storage = new MemoryStorage();
  storage.setItem(SLOTS_META_KEY, JSON.stringify({ version: 1, activeSlot: 1, names: { 1: 'Test', 2: 'Spielstand 2', 3: 'Spielstand 3' } }));
  const corruptRaw = '{"version":3,"player": kaputt';
  storage.setItem(SAVE_KEY, corruptRaw);

  const manager = new SaveManager({ storage, browserTimer: false, now: () => 5000 });
  assert.equal(manager.status, 'corrupt');
  assert.equal(manager.hasSave(), false);
  // Rohdaten bleiben liegen und werden zusätzlich gesichert.
  assert.equal(storage.getItem(SAVE_KEY), corruptRaw);
  assert.equal(storage.getItem(SAVE_CORRUPT_BACKUP_KEY), corruptRaw);
  assert.equal(manager.hasCorruptBackup(), true);
  const loaded = manager.load();
  assert.equal(loaded.status, 'corrupt');
  assert.match(loaded.message, /gesichert und nicht überschrieben/);
  assertSimpleGerman(loaded.message);
  // Auch ein späteres Speichern überschreibt die Sicherung des beschädigten Stands nicht.
  manager.updatePlayer({ cash: 123 });
  assert.equal(manager.save('manual'), true);
  assert.equal(storage.getItem(SAVE_CORRUPT_BACKUP_KEY), corruptRaw);
  assert.notEqual(storage.getItem(SAVE_KEY), corruptRaw);
});

test('Sicherheitsspeicher: automatische Kopie zusätzlich zum Slot und Wiederherstellen', () => {
  const storage = new MemoryStorage();
  let clock = 1000;
  const manager = new SaveManager({ storage, browserTimer: false, now: () => clock });
  manager.updatePlayer({ cash: 777 });
  assert.equal(manager.hasUnsavedChanges(), true, 'Änderung ist noch nicht gespeichert');
  clock = 2000;
  assert.equal(manager.save('auto'), true);
  assert.equal(manager.hasUnsavedChanges(), false);
  assert.equal(manager.hasSafetySave(), true);
  assert.ok(storage.getItem(SAFETY_KEY)?.includes('777'));

  manager.updatePlayer({ cash: 111 });
  assert.equal(manager.hasUnsavedChanges(), true);
  const restored = manager.restoreSafetySave();
  assert.equal(restored.status, 'ok');
  assert.equal(restored.state.player.cash, 777, 'Sicherheitskopie stellt den letzten Speicherpunkt her');

  // Defekte Sicherheitskopie: Fallback auf den aktiven Slot.
  manager.updatePlayer({ cash: 222 });
  manager.save('auto');
  storage.setItem(SAFETY_KEY, '{kaputt');
  const fallback = manager.restoreSafetySave();
  assert.equal(fallback.status, 'ok');
  assert.equal(fallback.state.player.cash, 222);

  // Voller Speicher: klarer Fehler, kein Absturz.
  const kinds: string[] = [];
  manager.onWriteError((kind) => kinds.push(kind));
  manager.updatePlayer({ cash: 333 });
  storage.failWrites = true;
  assert.equal(manager.save('auto'), false);
  assert.deepEqual(kinds, ['quota']);
  assert.equal(manager.hasUnsavedChanges(), true, 'nicht gespeicherter Stand bleibt als ungespeichert markiert');
});

// ------------------------------------------------------------ Netz & Hintergrund

test('Netzabbruch im Mehrspieler: klare Meldung, Wiederholen, kein Einfrieren', () => {
  const watch = new NetworkWatch(true);
  assert.equal(watch.status, 'online');
  assert.equal(watch.message(), null);

  let result = watch.setOnline(false, 1000);
  assert.deepEqual(result, { changed: true, recovered: false });
  assert.equal(watch.status, 'offline');
  assert.equal(watch.offlineSince, 1000);
  assert.equal(watch.message(), NETWORK_OFFLINE_MESSAGE);
  assert.ok(watch.showRetryButton());
  assertSimpleGerman(NETWORK_OFFLINE_MESSAGE);

  // „Erneut verbinden“ ohne Netz: klare Meldung, kein Versuch.
  const noNet = watch.requestRetry(2000);
  assert.equal(noNet.canTry, false);
  assert.match(noNet.message, /noch nicht wieder online/);
  assertSimpleGerman(noNet.message);

  // Netz zurück: Erholung melden.
  result = watch.setOnline(true, 3000);
  assert.deepEqual(result, { changed: true, recovered: true });
  assert.equal(watch.status, 'online');
  assert.equal(watch.offlineSince, 0);
  assert.equal(NETWORK_RETRY_LABEL, 'Erneut verbinden');
  assertSimpleGerman(NETWORK_BACK_MESSAGE);

  // Erneuter Versuch mit Netz, aber Raum weg: nach 3 Fehlversuchen abgebrochen.
  const retry = watch.requestRetry(4000);
  assert.equal(retry.canTry, true);
  assert.equal(watch.noteAttempt(false), 'retrying');
  assert.equal(watch.noteAttempt(false), 'retrying');
  assert.equal(watch.noteAttempt(false), 'failed');
  assert.equal(watch.message(), NETWORK_FAILED_MESSAGE);
  assertSimpleGerman(NETWORK_FAILED_MESSAGE);
  assert.equal(watch.noteAttempt(true), 'online');
  assert.equal(watch.failureCount, 0);
});

test('Langer Hintergrund-Aufenthalt wird erkannt und sauber gemeldet', () => {
  const short = backgroundReturn(LONG_BACKGROUND_MS - 1);
  assert.equal(short.long, false);
  assert.equal(short.message, null);
  const long = backgroundReturn(LONG_BACKGROUND_MS + 5000);
  assert.equal(long.long, true);
  assert.ok(long.message && /im Hintergrund/.test(long.message));
  assert.ok(long.message && /läuft jetzt an der letzten Stelle weiter/.test(long.message));
  assertSimpleGerman(long.message!);
  assert.match(backgroundReturn(180000).message ?? '', /3 Minuten/);
});
