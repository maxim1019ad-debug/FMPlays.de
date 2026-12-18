import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import { SAVE_KEY, SaveManager, type StorageLike } from '../save/SaveManager.ts';
import { StoryDirector } from './StoryDirector.ts';
import type {
  StoryChapterCardBeat,
  StoryDecisionBeat,
  StoryDecisionOptionId,
  StoryDialogueBeat,
  StoryEndingDef,
  StoryEndingId,
  StoryMissionBeat,
  StoryRadioBeat,
} from './storyTypes.ts';
import type { StoryUiCallbacks, StoryUiPort } from './ui/StoryUi.ts';

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  writes = 0;
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (key === SAVE_KEY) this.writes += 1;
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

class FakeUi implements StoryUiPort {
  calls: string[] = [];
  galleryOpen = false;
  private readonly callbacks: StoryUiCallbacks;

  constructor(callbacks: StoryUiCallbacks) {
    this.callbacks = callbacks;
  }

  showDialogue(beat: StoryDialogueBeat | StoryRadioBeat, lineIndex: number): void {
    this.calls.push(`dialogue:${beat.id}:${lineIndex}`);
  }
  showChapterCard(beat: StoryChapterCardBeat): void {
    this.calls.push(`card:${beat.id}`);
  }
  showMission(beat: StoryMissionBeat, attempts: number): void {
    this.calls.push(`mission:${beat.id}:${attempts}`);
  }
  showMissionPill(beat: StoryMissionBeat): void {
    this.calls.push(`pill:${beat.id}`);
  }
  showDecision(beat: StoryDecisionBeat): void {
    this.calls.push(`decision:${beat.id}`);
  }
  showEnding(ending: StoryEndingDef, isNew: boolean): void {
    this.calls.push(`ending:${ending.id}:${isNew ? 'new' : 'old'}`);
  }
  showGallery(endingsSeen: readonly StoryEndingId[], highlight: StoryEndingId | null, canRestart = false): void {
    this.galleryOpen = true;
    this.calls.push(`gallery:${endingsSeen.join('+') || '-'}:${highlight ?? '-'}:${canRestart ? 'restart' : 'no'}`);
  }
  hideAll(): void {
    this.galleryOpen = false;
    this.calls.push('hide');
  }
  isGalleryOpen(): boolean {
    return this.galleryOpen;
  }
  dispose(): void {
    this.calls.push('dispose');
  }

  next(): void {
    this.callbacks.onNext();
  }
  skip(): void {
    this.callbacks.onSkip();
  }
  startMission(): void {
    this.callbacks.onStartMission();
  }
  hideMission(): void {
    this.callbacks.onHideMission();
  }
  reopenMission(): void {
    this.callbacks.onReopenMission();
  }
  skipMission(): void {
    this.callbacks.onSkipMission();
  }
  choose(optionId: StoryDecisionOptionId): void {
    this.callbacks.onChoose(optionId);
  }
  closeGallery(): void {
    this.callbacks.onCloseGallery();
  }
  restartStory(): void {
    this.callbacks.onRestartStory();
  }
  last(): string {
    return this.calls[this.calls.length - 1] ?? '';
  }
}

interface Harness {
  storage: MemoryStorage;
  save: SaveManager;
  bus: EventBus<WebGtaEvents>;
  ui: FakeUi;
  director: StoryDirector;
  activeMission: { id: string | null };
  emitMission(missionId: string, status: 'started' | 'completed' | 'failed' | 'cancelled'): void;
}

function createHarness(completedMissions: readonly string[] = []): Harness {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, browserTimer: false });
  if (completedMissions.length > 0) save.updateMissions({ completed: [...completedMissions] });
  const bus = new EventBus<WebGtaEvents>();
  const activeMission: { id: string | null } = { id: null };
  let ui: FakeUi | null = null;
  const director = new StoryDirector({
    root: {} as HTMLElement,
    bus,
    save,
    startMission: (missionId) => {
      activeMission.id = missionId;
      bus.emit('onMissionUpdate', {
        missionId,
        status: 'started',
        checkpointIndex: 0,
        checkpointTotal: 1,
        timeLeftSec: 60,
        message: 'Start',
      });
      return true;
    },
    isMissionActive: () => activeMission.id !== null,
    uiFactory: (_root, callbacks) => {
      ui = new FakeUi(callbacks);
      return ui;
    },
  });
  const emitMission: Harness['emitMission'] = (missionId, status) => {
    if (status === 'completed' || status === 'failed' || status === 'cancelled') activeMission.id = null;
    bus.emit('onMissionUpdate', {
      missionId,
      status,
      checkpointIndex: status === 'completed' ? 1 : 0,
      checkpointTotal: 1,
      timeLeftSec: status === 'completed' ? null : 30,
      message: status,
    });
  };
  return { storage, save, bus, ui: ui!, director, activeMission, emitMission };
}

function playToEnd(h: Harness, kalle: StoryDecisionOptionId, finale: StoryDecisionOptionId): void {
  for (let guard = 0; guard < 100; guard += 1) {
    const debug = h.director.getDebugState();
    const beatId = debug.activeBeatId;
    if (!beatId) break;
    const kind = debug.beatKind;
    if (kind === 'chapterCard') {
      h.director.update(5);
    } else if (kind === 'dialogue' || kind === 'radio') {
      h.ui.skip();
    } else if (kind === 'mission') {
      const missionId =
        beatId === 'ch1-mission-delivery'
          ? 'delivery'
          : beatId === 'ch2-mission-shadow'
            ? 'shadow'
            : beatId === 'ch2-mission-heist'
              ? 'heist'
              : beatId === 'ch3-mission-race'
                ? 'race'
                : 'escape';
      h.ui.startMission();
      assert.equal(h.activeMission.id, missionId);
      h.emitMission(missionId, 'completed');
    } else if (kind === 'decision') {
      h.ui.choose(beatId === 'ch2-decision-kalle' ? kalle : finale);
    } else if (kind === 'ending') {
      h.ui.next();
    }
  }
}

test('Kapitelkarte läuft 2–4 s, Dialoge blättern, gespeichert wird nur an Beat-Grenzen', () => {
  const h = createHarness();
  h.director.continueStory();
  assert.equal(h.ui.last(), 'card:ch1-card');
  assert.equal(h.storage.writes, 0, 'Start ist keine Beat-Grenze');

  h.director.update(2.0);
  assert.equal(h.director.getDebugState().activeBeatId, 'ch1-card');
  assert.equal(h.storage.writes, 0);
  h.director.update(1.0);
  assert.equal(h.ui.last(), 'dialogue:ch1-mara-intro:0');
  assert.equal(h.storage.writes, 1, 'Kapitelkarte beendet = Beat-Grenze');
  assert.ok(h.save.state.story.completedBeats.includes('ch1-card'));

  // Weiter blättert nur zur nächsten Zeile – kein Save, kein neuer Beat.
  h.ui.next();
  assert.equal(h.ui.last(), 'dialogue:ch1-mara-intro:1');
  assert.equal(h.director.getDebugState().activeBeatId, 'ch1-mara-intro');
  assert.equal(h.storage.writes, 1);

  // Überspringen nimmt denselben Pfad wie Weiter (finishScene).
  h.ui.skip();
  assert.equal(h.ui.last(), 'dialogue:ch1-mara-brief:0');
  assert.equal(h.storage.writes, 2);
  assert.ok(h.save.state.story.completedBeats.includes('ch1-mara-intro'));
  assert.equal(h.director.getDebugState().activeBeatId, 'ch1-mara-brief');
});

test('Mission: 2 Fehlversuche, dann Mission überspringen; Free Roam über Ausblenden', () => {
  const h = createHarness();
  h.director.continueStory();
  h.director.update(5); // Karte
  h.ui.skip(); // Dialog 1
  h.ui.skip(); // Funk
  assert.equal(h.ui.last(), 'mission:ch1-mission-delivery:0');

  // Free Roam: Panel ausblenden → Pill, wieder öffnen.
  h.ui.hideMission();
  assert.equal(h.ui.last(), 'pill:ch1-mission-delivery');
  h.ui.reopenMission();
  assert.equal(h.ui.last(), 'mission:ch1-mission-delivery:0');

  // Erster Fehlversuch.
  h.ui.startMission();
  assert.equal(h.ui.last(), 'pill:ch1-mission-delivery');
  const writesBeforeFail = h.storage.writes;
  h.emitMission('delivery', 'failed');
  assert.equal(h.ui.last(), 'mission:ch1-mission-delivery:1');
  assert.equal(h.storage.writes, writesBeforeFail, 'Fehlversuch ist keine Beat-Grenze');

  // Vor 2 Fehlversuchen ist Überspringen wirkungslos.
  h.ui.skipMission();
  assert.equal(h.director.getDebugState().activeBeatId, 'ch1-mission-delivery');
  assert.equal(h.save.state.story.skippedMissions.length, 0);

  // Zweiter Fehlversuch → Überspringen wird angeboten und funktioniert.
  h.ui.startMission();
  h.emitMission('delivery', 'failed');
  assert.equal(h.ui.last(), 'mission:ch1-mission-delivery:2');
  h.ui.skipMission();
  assert.equal(h.ui.last(), 'dialogue:ch1-mara-outro:0');
  assert.equal(h.director.getDebugState().activeBeatId, 'ch1-mara-outro');
  assert.deepEqual(h.save.state.story.skippedMissions, ['delivery']);
  assert.ok(h.save.state.story.completedBeats.includes('ch1-mission-delivery'));
  assert.equal(h.storage.writes, writesBeforeFail + 1);
});

test('Kompletter Durchlauf: Entscheidungen, Ende Kronzeuge, Galerie und Neustart', () => {
  const h = createHarness();
  h.director.continueStory();
  playToEnd(h, 'verpfeifen', 'aussage');
  const final = h.director.getDebugState();
  assert.equal(final.state.ending, 'kronzeuge');
  assert.equal(final.state.finished, true);
  assert.deepEqual(final.state.endingsSeen, ['kronzeuge']);
  assert.equal(h.ui.last(), 'gallery:kronzeuge:kronzeuge:restart');
  assert.equal(h.ui.isGalleryOpen(), true);
  assert.equal(h.save.state.story.ending, 'kronzeuge');

  // Enden-Galerie öffnen/schließen über Director.
  h.ui.closeGallery();
  h.director.openGallery();
  assert.equal(h.ui.last(), 'gallery:kronzeuge:kronzeuge:restart');

  // Story neu spielen: Enden bleiben erhalten, Fortschritt beginnt von vorn.
  h.ui.restartStory();
  assert.equal(h.ui.last(), 'card:ch1-card');
  assert.equal(h.save.state.story.started, true);
  assert.equal(h.save.state.story.finished, false);
  assert.deepEqual(h.save.state.story.endingsSeen, ['kronzeuge']);
  assert.deepEqual(h.save.state.story.completedBeats, []);
});

test('Ende Neon-Koenig und Nachtfalter (auffangend) werden korrekt aufgelöst', () => {
  const koenig = createHarness();
  koenig.director.continueStory();
  playToEnd(koenig, 'decken', 'krone');
  assert.equal(koenig.save.state.story.ending, 'neon-koenig');
  assert.equal(koenig.ui.last(), 'gallery:neon-koenig:neon-koenig:restart');

  const falter = createHarness();
  falter.director.continueStory();
  playToEnd(falter, 'verpfeifen', 'krone');
  assert.equal(falter.save.state.story.ending, 'nachtfalter');
  assert.equal(falter.ui.last(), 'gallery:nachtfalter:nachtfalter:restart');
});

test('Bereits erledigte Missionen werden beim Fortsetzen automatisch übersprungen', () => {
  const h = createHarness(['delivery']);
  h.director.continueStory();
  h.director.update(5); // Karte
  h.ui.skip(); // Mara intro
  h.ui.skip(); // Funk
  // delivery ist erledigt → Beat wird übersprungen, ohne Missions-Panel zu zeigen.
  assert.equal(h.ui.calls.includes('mission:ch1-mission-delivery:0'), false);
  assert.equal(h.ui.last(), 'dialogue:ch1-mara-outro:0');
  assert.ok(h.save.state.story.completedBeats.includes('ch1-mission-delivery'));
  assert.equal(h.save.state.story.skippedMissions.length, 0);
});
