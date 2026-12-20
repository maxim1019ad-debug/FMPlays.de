import assert from 'node:assert/strict';
import test from 'node:test';
import { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import { SAVE_KEY, SaveManager, type StorageLike } from '../save/SaveManager.ts';
import { StoryDirector } from './StoryDirector.ts';
import { getStoryMissionBeats } from './storyData.ts';
import { STORY_MISSION_DEFS } from './missions/storyMissionsData.ts';
import type { StoryMissionId } from './missions/storyMissionTypes.ts';
import type {
  StoryChapterCardBeat,
  StoryChapterStats,
  StoryChapterSummaryBeat,
  StoryDecisionBeat,
  StoryDecisionOptionId,
  StoryDialogueBeat,
  StoryEndingDef,
  StoryEndingId,
  StoryMissionBeat,
  StoryRadioBeat,
  StoryRewardBeat,
  StoryStoryMissionBeat,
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

  lastDialogueLines: readonly string[] = [];
  showDialogue(beat: StoryDialogueBeat | StoryRadioBeat, lineIndex: number): void {
    this.lastDialogueLines = beat.lines;
    this.calls.push(`dialogue:${beat.id}:${lineIndex}`);
  }
  showChapterCard(beat: StoryChapterCardBeat): void {
    this.calls.push(`card:${beat.id}`);
  }
  showMission(beat: StoryMissionBeat | StoryStoryMissionBeat, attempts: number): void {
    this.calls.push(`mission:${beat.id}:${attempts}`);
  }
  showMissionPill(beat: StoryMissionBeat | StoryStoryMissionBeat): void {
    this.calls.push(`pill:${beat.id}`);
  }
  showDecision(beat: StoryDecisionBeat): void {
    this.calls.push(`decision:${beat.id}`);
  }
  showReward(beat: StoryRewardBeat): void {
    this.calls.push(`reward:${beat.id}:${beat.cash}`);
  }
  showChapterSummary(beat: StoryChapterSummaryBeat, stats: StoryChapterStats): void {
    this.calls.push(`summary:${beat.id}:${stats.failures}:${stats.timeSec}`);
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
  activeStoryMission: { id: StoryMissionId | null };
  storyDecisions: Record<string, string>;
  sideProgress: number;
  completedStoryRewards: StoryMissionId[];
  finishedEvents: Array<string | null>;
  emitMission(missionId: string, status: 'started' | 'completed' | 'failed' | 'cancelled'): void;
  emitStoryMission(missionId: StoryMissionId, status: 'started' | 'step' | 'completed' | 'failed' | 'cancelled'): void;
}

function createHarness(saved?: Record<string, unknown>): Harness {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, browserTimer: false });
  if (saved) {
    storage.setItem(SAVE_KEY, JSON.stringify({ version: 2, savedAt: 1, ...saved }));
    save.reload();
  }
  const bus = new EventBus<WebGtaEvents>();
  const activeMission: { id: string | null } = { id: null };
  const activeStoryMission: { id: StoryMissionId | null } = { id: null };
  const h = {
    storage,
    save,
    bus,
    activeMission,
    activeStoryMission,
    storyDecisions: {} as Record<string, string>,
    sideProgress: 0,
    completedStoryRewards: [] as StoryMissionId[],
    finishedEvents: [] as Array<string | null>,
  } as unknown as Harness;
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
    startStoryMission: (missionId) => {
      activeStoryMission.id = missionId;
      bus.emit('onStoryMissionUpdate', {
        missionId,
        status: 'started',
        stepIndex: 0,
        stepTotal: STORY_MISSION_DEFS[missionId].steps.length,
        timeLeftSec: 120,
        message: 'Start',
      });
      return true;
    },
    isStoryMissionActive: () => activeStoryMission.id !== null,
    getStoryMissionDecisions: () => h.storyDecisions,
    getSideProgress: () => h.sideProgress,
    onStoryMissionCompleted: (missionId) => {
      h.completedStoryRewards.push(missionId);
    },
    onStoryFinished: (ending) => {
      h.finishedEvents.push(ending);
    },
    uiFactory: (_root, callbacks) => {
      ui = new FakeUi(callbacks);
      return ui;
    },
  });
  h.ui = ui!;
  h.director = director;
  h.emitMission = (missionId, status) => {
    if (status !== 'started') activeMission.id = null;
    bus.emit('onMissionUpdate', {
      missionId,
      status,
      checkpointIndex: status === 'completed' ? 1 : 0,
      checkpointTotal: 1,
      timeLeftSec: status === 'completed' ? null : 30,
      message: status,
    });
  };
  h.emitStoryMission = (missionId, status) => {
    if (status === 'completed' || status === 'failed' || status === 'cancelled') activeStoryMission.id = null;
    bus.emit('onStoryMissionUpdate', {
      missionId,
      status,
      stepIndex: 0,
      stepTotal: STORY_MISSION_DEFS[missionId].steps.length,
      timeLeftSec: status === 'completed' ? null : 40,
      message: status,
      ...(status === 'completed' ? { rewardCash: STORY_MISSION_DEFS[missionId].reward.cash } : {}),
    });
  };
  return h;
}

interface PlayOptions {
  kalle?: StoryDecisionOptionId;
  finale?: StoryDecisionOptionId;
  anklage?: string;
  verrat?: string;
  finale6?: string;
  finale8?: string;
  finale10?: StoryDecisionOptionId;
  finale12?: StoryDecisionOptionId;
  sideProgress?: number;
  /** Beim Erreichen dieses Beats anhalten (er bleibt aktiv). */
  stopAtBeatId?: string;
}

const OLD_MISSION_BY_BEAT: Record<string, string> = {
  'ch1-mission-delivery': 'delivery',
  'ch2-mission-shadow': 'shadow',
  'ch2-mission-heist': 'heist',
  'ch3-mission-race': 'race',
  'ch3-mission-escape': 'escape',
};
const STORY_MISSION_BY_BEAT = new Map(getStoryMissionBeats().map((beat) => [beat.id, beat.missionId]));

function playToEnd(h: Harness, options: PlayOptions = {}): void {
  const { kalle = 'verpfeifen', finale = 'aussage', anklage = 'kommissar', verrat = 'vince-warnen', finale6 = 'stellen', finale8 = 'deal', finale10 = 'sauber', finale12 = 'bleiben', sideProgress = 0 } = options;
  h.sideProgress = sideProgress;
  for (let guard = 0; guard < 400; guard += 1) {
    const debug = h.director.getDebugState();
    const beatId = debug.activeBeatId;
    if (!beatId) break;
    if (beatId === options.stopAtBeatId) break;
    const kind = debug.beatKind;
    if (kind === 'chapterCard') {
      h.director.update(5);
    } else if (kind === 'dialogue' || kind === 'radio') {
      h.ui.skip();
    } else if (kind === 'mission') {
      const missionId = OLD_MISSION_BY_BEAT[beatId]!;
      h.ui.startMission();
      assert.equal(h.activeMission.id, missionId);
      h.emitMission(missionId, 'completed');
    } else if (kind === 'storyMission') {
      const missionId = STORY_MISSION_BY_BEAT.get(beatId)!;
      const def = STORY_MISSION_DEFS[missionId];
      h.storyDecisions = {};
      if (def.steps.some((step) => step.decision?.key === 'anklage')) h.storyDecisions.anklage = anklage;
      if (def.steps.some((step) => step.decision?.key === 'verrat')) h.storyDecisions.verrat = verrat;
      if (def.steps.some((step) => step.decision?.key === 'finale6')) h.storyDecisions.finale6 = finale6;
      if (def.steps.some((step) => step.decision?.key === 'finale8')) h.storyDecisions.finale8 = finale8;
      h.ui.startMission();
      assert.equal(h.activeStoryMission.id, missionId);
      h.emitStoryMission(missionId, 'completed');
    } else if (kind === 'decision') {
      h.ui.choose(
        beatId === 'ch2-decision-kalle'
          ? kalle
          : beatId === 'ch10-decision'
            ? finale10
            : beatId === 'ch12-decision'
              ? finale12
              : finale,
      );
    } else if (kind === 'reward' || kind === 'chapterSummary') {
      h.ui.next();
    } else if (kind === 'ending') {
      h.ui.next();
    } else {
      break;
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
  assert.ok((h.save.state.story.chapterTimesSec.ankunft ?? 0) >= 3, 'Kapitelzeit wird gutgeschrieben');

  h.ui.next();
  assert.equal(h.ui.last(), 'dialogue:ch1-mara-intro:1');
  assert.equal(h.director.getDebugState().activeBeatId, 'ch1-mara-intro');
  assert.equal(h.storage.writes, 1);

  h.ui.skip();
  assert.equal(h.ui.last(), 'dialogue:ch1-mara-brief:0');
  assert.equal(h.storage.writes, 2);
  assert.ok(h.save.state.story.completedBeats.includes('ch1-mara-intro'));
  assert.equal(h.director.getDebugState().activeBeatId, 'ch1-mara-brief');
});

test('Mission: 2 Fehlversuche, dann Mission überspringen; Free Roam über Ausblenden', () => {
  const h = createHarness();
  h.director.continueStory();
  h.director.update(5);
  h.ui.skip();
  h.ui.skip();
  assert.equal(h.ui.last(), 'mission:ch1-mission-delivery:0');

  h.ui.hideMission();
  assert.equal(h.ui.last(), 'pill:ch1-mission-delivery');
  h.ui.reopenMission();
  assert.equal(h.ui.last(), 'mission:ch1-mission-delivery:0');

  h.ui.startMission();
  assert.equal(h.ui.last(), 'pill:ch1-mission-delivery');
  const writesBeforeFail = h.storage.writes;
  h.emitMission('delivery', 'failed');
  assert.equal(h.ui.last(), 'mission:ch1-mission-delivery:1');
  assert.equal(h.storage.writes, writesBeforeFail, 'Fehlversuch ist keine Beat-Grenze');

  h.ui.skipMission();
  assert.equal(h.director.getDebugState().activeBeatId, 'ch1-mission-delivery');
  assert.equal(h.save.state.story.skippedMissions.length, 0);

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

test('Kompletter Durchlauf über 12 Kapitel: Story-Missionen, Belohnungen, Statistik, Ende Wächter der Stadt', () => {
  const h = createHarness();
  h.director.continueStory();
  playToEnd(h, { kalle: 'verpfeifen', finale: 'aussage', anklage: 'kommissar', finale6: 'stellen', sideProgress: 2, finale10: 'sauber', finale12: 'bleiben' });
  const final = h.director.getDebugState();
  assert.equal(final.state.ending, 'waechter');
  assert.deepEqual(final.state.endingsSeen, ['sauber', 'waechter']);
  assert.equal(final.state.finished, true);
  assert.equal(final.state.completedStoryMissions.length, 28);
  assert.deepEqual(final.state.decisions.anklage, 'kommissar');
  assert.deepEqual(final.state.decisions.finale6, 'stellen');
  assert.deepEqual(final.state.decisions.finale10, 'sauber');
  assert.deepEqual(final.state.decisions.finale12, 'bleiben');
  assert.equal(h.completedStoryRewards.length, 28, 'jede Story-Mission löst die Belohnung aus');
  assert.ok(h.ui.calls.includes('ending:sauber:new'), 'altes Kapitel-10-Ende bleibt erhalten');
  assert.ok(h.ui.calls.includes('ending:waechter:new'), 'Kapitel-12-Ende wird gezeigt');
  assert.ok(h.ui.calls.some((call) => call.startsWith('reward:ch4-reward-schrotflinte:700')));
  assert.ok(h.ui.calls.some((call) => call.startsWith('summary:ch4-summary:')));
  assert.ok(h.ui.calls.some((call) => call.startsWith('summary:ch6-summary:')));
  assert.ok(h.ui.calls.some((call) => call.startsWith('summary:ch7-summary:')));
  assert.ok(h.ui.calls.some((call) => call.startsWith('summary:ch8-summary:')));
  assert.ok(h.ui.calls.some((call) => call.startsWith('summary:ch9-summary:')));
  assert.ok(h.ui.calls.some((call) => call.startsWith('summary:ch10-summary:')));
  assert.ok(h.ui.calls.some((call) => call.startsWith('summary:ch11-summary:')));
  assert.ok(h.ui.calls.some((call) => call.startsWith('summary:ch12-summary:')));
  assert.equal(h.ui.last(), 'gallery:sauber+waechter:waechter:restart');
  assert.equal(h.ui.isGalleryOpen(), true);
  assert.equal(h.save.state.story.ending, 'waechter');
  assert.deepEqual(h.finishedEvents, ['waechter'], 'Ende meldet sich einmal für den Effekt im freien Spiel');
  assert.equal(final.endingEffect.policeHeatScale, 0.85);

  // Enden-Galerie öffnen/schließen über Director.
  h.ui.closeGallery();
  h.director.openGallery();
  assert.equal(h.ui.last(), 'gallery:sauber+waechter:waechter:restart');

  // Story neu spielen: Enden bleiben erhalten, Fortschritt beginnt von vorn.
  h.ui.restartStory();
  assert.equal(h.ui.last(), 'card:ch1-card');
  assert.equal(h.save.state.story.started, true);
  assert.equal(h.save.state.story.finished, false);
  assert.deepEqual(h.save.state.story.endingsSeen, ['sauber', 'waechter']);
  assert.deepEqual(h.save.state.story.completedBeats, []);
  assert.deepEqual(h.save.state.story.completedStoryMissions, []);
});

test('Kapitel 10 löst die drei alten Enden mit eigenem Effekt auf und die Story läuft danach weiter', () => {
  const stadt = createHarness();
  stadt.director.continueStory();
  playToEnd(stadt, { finale10: 'krone', stopAtBeatId: 'ch12-card' });
  assert.equal(stadt.save.state.story.ending, 'stadt');
  assert.equal(stadt.save.state.story.finished, false, 'Story läuft nach Kapitel 10 weiter');
  assert.deepEqual(stadt.save.state.story.endingsSeen, ['stadt']);
  assert.ok(stadt.ui.calls.includes('ending:stadt:new'));
  assert.equal(stadt.ui.last(), 'card:ch12-card');
  assert.deepEqual(stadt.finishedEvents, []);
  assert.equal(stadt.director.getDebugState().endingEffect.incomeScale, 1.25);
  assert.equal(stadt.director.getDebugState().endingEffect.outfitId, 'koenig');

  const unter = createHarness();
  unter.director.continueStory();
  playToEnd(unter, { finale10: 'untertauchen', stopAtBeatId: 'ch12-card' });
  assert.equal(unter.save.state.story.ending, 'untergetaucht');
  assert.deepEqual(unter.save.state.story.endingsSeen, ['untergetaucht']);
  assert.ok(unter.ui.calls.includes('ending:untergetaucht:new'));
  assert.equal(unter.ui.last(), 'card:ch12-card');
  assert.equal(unter.director.getDebugState().endingEffect.policeHeatScale, 1.15);
  assert.equal(unter.director.getDebugState().endingEffect.outfitId, 'nacht');
});

test('Kapitel 11 startet nach jedem der drei Enden mit eigenem Einstiegssatz', () => {
  const entries: string[] = [];
  for (const finale10 of ['sauber', 'krone', 'untertauchen'] as const) {
    const h = createHarness();
    h.director.continueStory();
    playToEnd(h, { finale10, stopAtBeatId: 'ch11-intro' });
    assert.equal(h.director.getDebugState().activeBeatId, 'ch11-intro');
    assert.equal(h.director.getDebugState().state.chapterIndex, 10);
    assert.equal(h.director.getDebugState().state.ending, finale10 === 'krone' ? 'stadt' : finale10 === 'sauber' ? 'sauber' : 'untergetaucht');
    entries.push(h.ui.lastDialogueLines.join('|'));
  }
  assert.equal(new Set(entries).size, 3, 'Einstiegssatz je Ende unterschiedlich');
  assert.ok(entries[0]!.includes('sauber raus'));
  assert.ok(entries[1]!.includes('Stadt gehört dir'));
  assert.ok(entries[2]!.includes('verschwinden'));
});

test('Kapitel 12: beide Ausgänge über den Director mit eigener Galerie und eigenem Effekt', () => {
  const exits: Array<{ choice: 'geld' | 'bleiben'; ending: 'beute' | 'waechter'; scale: number; outfit: string | null }> = [
    { choice: 'geld', ending: 'beute', scale: 1.1, outfit: null },
    { choice: 'bleiben', ending: 'waechter', scale: 0.85, outfit: null },
  ];
  for (const exit of exits) {
    const h = createHarness();
    h.director.continueStory();
    playToEnd(h, { finale10: 'sauber', finale12: exit.choice });
    assert.equal(h.save.state.story.ending, exit.ending);
    assert.equal(h.save.state.story.finished, true);
    assert.deepEqual(h.save.state.story.endingsSeen, ['sauber', exit.ending]);
    assert.equal(h.ui.last(), `gallery:sauber+${exit.ending}:${exit.ending}:restart`);
    assert.deepEqual(h.finishedEvents, [exit.ending]);
    assert.ok(h.ui.calls.includes(`ending:${exit.ending}:new`));
    const effect = h.director.getDebugState().endingEffect;
    if (exit.choice === 'geld') assert.ok(effect.incomeScale > 1 && effect.policeHeatScale > 1);
    else assert.ok(effect.policeHeatScale < 1 && effect.incomeScale === 1);
  }
});

test('Kapitel 9 zeigt Figuren-Reaktionen passend zur Kapitel-8-Entscheidung', () => {
  const h = createHarness();
  h.director.continueStory();
  playToEnd(h, { finale8: 'flucht', stopAtBeatId: 'ch9-ida-radio' });
  assert.ok(h.ui.lastDialogueLines.join(' ').includes('Streifen'), 'Flucht-Reaktion von Ida');
  const firstLines = [...h.ui.lastDialogueLines];
  h.ui.skip();
  assert.equal(h.director.getDebugState().activeBeatId, 'ch9-mara');
  assert.ok(h.ui.lastDialogueLines.join(' ').includes('abgehauen'), 'Flucht-Reaktion von Mara');
  assert.notDeepEqual(h.ui.lastDialogueLines, firstLines);

  const deal = createHarness();
  deal.director.continueStory();
  playToEnd(deal, { finale8: 'deal', stopAtBeatId: 'ch9-mara' });
  assert.ok(deal.ui.lastDialogueLines.join(' ').includes('Deal'), 'Deal-Reaktion von Mara');
});

test('Bereits erledigte Missionen werden beim Fortsetzen automatisch übersprungen', () => {
  const h = createHarness({ missions: { completed: ['delivery'], failed: [], active: null, checkpointIndex: 0, timeLeftSec: 0, packageCondition: 100, shadowTargetX: null, shadowTargetZ: null, shadowTargetHeading: null, shadowTargetArrived: false } });
  h.director.continueStory();
  h.director.update(5);
  h.ui.skip();
  h.ui.skip();
  assert.equal(h.ui.calls.includes('mission:ch1-mission-delivery:0'), false);
  assert.equal(h.ui.last(), 'dialogue:ch1-mara-outro:0');
  assert.ok(h.save.state.story.completedBeats.includes('ch1-mission-delivery'));
  assert.equal(h.save.state.story.skippedMissions.length, 0);
});

test('Kapitel 4 startet nach Kapitel 3 sauber: Karte, Dialog, erste Mission, Fehlschlag, Überspringen', () => {
  const h = createHarness();
  h.director.continueStory();
  // Kapitel 1-3 komplett durchspielen, bis die Kapitel-4-Karte erscheint.
  playToEnd(h, { stopAtBeatId: 'ch4-card' });
  const debug = h.director.getDebugState();
  assert.equal(debug.activeBeatId, 'ch4-card');
  assert.equal(debug.state.chapterIndex, 3, 'Kapitel 4 ist freigeschaltet und aktiv');
  assert.equal(h.ui.last(), 'card:ch4-card');
  assert.equal(h.save.state.story.completedStoryMissions.length, 0);

  // Karte → Dialoge → erste Story-Mission (Flüsterpost).
  h.director.update(5);
  for (let i = 0; i < 6; i += 1) {
    const d = h.director.getDebugState();
    if (d.beatKind === 'storyMission') break;
    playSingleBeat(h);
  }
  let d = h.director.getDebugState();
  assert.equal(d.beatKind, 'storyMission');
  assert.equal(d.activeBeatId, 'ch4-mission-fluesterpost');
  assert.equal(h.ui.last(), 'mission:ch4-mission-fluesterpost:0');

  // Start über den Director (Mission-Panel → Pill).
  h.ui.startMission();
  assert.equal(h.activeStoryMission.id, 'ch4-fluesterpost');
  assert.equal(h.ui.last(), 'pill:ch4-mission-fluesterpost');

  // Fehlschlag: Versuch zählt hoch, Panel kehrt zurück, kein Save an dieser Grenze.
  const writesBefore = h.storage.writes;
  h.emitStoryMission('ch4-fluesterpost', 'failed');
  assert.equal(h.ui.last(), 'mission:ch4-mission-fluesterpost:1');
  assert.equal(h.storage.writes, writesBefore);
  // Zweiter Fehlschlag → Überspringen → Belohnungskarte.
  h.ui.startMission();
  h.emitStoryMission('ch4-fluesterpost', 'failed');
  h.ui.skipMission();
  assert.equal(h.ui.last(), 'reward:ch4-reward-fluesterpost:450');
  assert.deepEqual(h.save.state.story.skippedStoryMissions, ['ch4-fluesterpost']);

  // Erfolgreiche Mission: Belohnung wird angewendet, Belohnungskarte erscheint, Folgeschritt rückt vor.
  h.ui.next();
  d = h.director.getDebugState();
  assert.ok(d.state.completedBeats.includes('ch4-reward-fluesterpost'));
  for (let i = 0; i < 6; i += 1) {
    const cur = h.director.getDebugState();
    if (cur.activeBeatId === 'ch4-mission-kalte-spur') break;
    playSingleBeat(h);
  }
  const before = h.completedStoryRewards.length;
  h.ui.startMission();
  assert.equal(h.activeStoryMission.id, 'ch4-kalte-spur');
  h.emitStoryMission('ch4-kalte-spur', 'completed');
  assert.equal(h.completedStoryRewards.length, before + 1);
  assert.equal(h.completedStoryRewards[h.completedStoryRewards.length - 1], 'ch4-kalte-spur');
  assert.ok(h.save.state.story.completedStoryMissions.includes('ch4-kalte-spur'));
  assert.equal(h.ui.last(), 'reward:ch4-reward-kalte-spur:550');
  assert.equal(h.storage.writes > writesBefore, true);
});

test('Kapitel-Wiederholung über den Director: abgeschlossenes Kapitel erneut spielbar', () => {
  const h = createHarness();
  h.director.continueStory();
  playToEnd(h, { anklage: 'kommissar', finale6: 'flucht', finale10: 'untertauchen', finale12: 'geld' });
  assert.equal(h.save.state.story.finished, true);
  assert.equal(h.director.replayChapter(4), true, 'Kapitel 5 wiederholbar');
  assert.equal(h.ui.last(), 'card:ch5-card');
  assert.equal(h.director.getDebugState().replayChapterIndex, 4);
  // Gesperrtes Kapitel gibt es nicht mehr (Story beendet = alle frei); ungültiger Index wird abgelehnt.
  assert.equal(h.director.replayChapter(99), false);
  // Kapitel 5 durchspielen → danach ist die Galerie wieder da.
  let guard = 0;
  while (guard < 100) {
    guard += 1;
    const d = h.director.getDebugState();
    if (d.replayChapterIndex === null) break;
    playSingleBeat(h);
  }
  assert.equal(h.director.getDebugState().replayChapterIndex, null);
  assert.equal(h.ui.isGalleryOpen(), true);
  assert.equal(h.save.state.story.ending, 'beute');
});

/** Spielt genau einen Beat ab (für gezielte Kapitel-Tests). */
function playSingleBeat(h: Harness): void {
  const debug = h.director.getDebugState();
  const beatId = debug.activeBeatId;
  if (!beatId) {
    if (h.save.state.story.replayChapterIndex !== null || !h.save.state.story.finished) h.director.continueStory();
    const cta = h.director.getDebugState();
    if (cta.beatKind === 'chapterCard') h.director.update(5);
    return;
  }
  const kind = debug.beatKind;
  if (kind === 'chapterCard') {
    h.director.update(5);
  } else if (kind === 'dialogue' || kind === 'radio') {
    h.ui.skip();
  } else if (kind === 'mission') {
    const missionId = OLD_MISSION_BY_BEAT[beatId]!;
    h.ui.startMission();
    h.emitMission(missionId, 'completed');
  } else if (kind === 'storyMission') {
    const missionId = STORY_MISSION_BY_BEAT.get(beatId)!;
    h.storyDecisions = {};
    h.ui.startMission();
    h.emitStoryMission(missionId, 'completed');
  } else if (kind === 'decision') {
    h.ui.choose(
      beatId === 'ch2-decision-kalle'
        ? 'verpfeifen'
        : beatId === 'ch10-decision'
          ? 'sauber'
          : beatId === 'ch12-decision'
            ? 'bleiben'
            : 'aussage',
    );
  } else if (kind === 'reward' || kind === 'chapterSummary' || kind === 'ending') {
    h.ui.next();
  }
}
