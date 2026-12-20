import assert from 'node:assert/strict';
import test from 'node:test';
import { STORY_CHAPTERS } from './storyData.ts';
import { STORY_MISSION_DEFS } from './missions/storyMissionsData.ts';
import {
  createDefaultStoryState,
  getActiveChapterNumber,
  getBeatLines,
  getChapterStats,
  getCurrentBeat,
  getEndingEffects,
  getFreeRoamOpenItems,
  isChapterCompleted,
  isChapterUnlocked,
  isReplayActive,
  migrateStorySave,
  resolveBeatForState,
  resolveEnding,
  sanitizeStoryState,
  storyReducer,
} from './storyState.ts';
import type { StoryEndingId, StoryState } from './storyTypes.ts';

interface PlayOptions {
  kalle?: 'decken' | 'verpfeifen';
  finale?: 'aussage' | 'krone' | 'flucht';
  anklage?: 'buergermeister' | 'kommissar' | 'vince';
  verrat?: 'vince-warnen' | 'vince-ausliefern' | 'selbst-kassieren';
  finale6?: 'stellen' | 'krone' | 'flucht';
  finale8?: 'stellen' | 'deal' | 'flucht';
  finale10?: 'sauber' | 'krone' | 'untertauchen';
  finale12?: 'geld' | 'bleiben';
  sideProgress?: number;
  stopAfterChapter?: number;
}

function playThrough(options: PlayOptions = {}): StoryState {
  const {
    kalle = 'verpfeifen',
    finale = 'aussage',
    anklage = 'kommissar',
    verrat = 'vince-warnen',
    finale6 = 'stellen',
    finale8 = 'deal',
    finale10 = 'sauber',
    finale12 = 'bleiben',
    sideProgress = 0,
    stopAfterChapter,
  } = options;
  let state = storyReducer(createDefaultStoryState(), { type: 'start' });
  let guard = 0;
  while (guard < 400) {
    guard += 1;
    const chapter = STORY_CHAPTERS[state.chapterIndex];
    if (stopAfterChapter !== undefined && chapter && chapter.number > stopAfterChapter) break;
    const beat = getCurrentBeat(state);
    if (!beat) break;
    if (beat.kind === 'decision') {
      const optionId =
        beat.decisionId === 'kalle'
          ? kalle
          : beat.decisionId === 'finale10'
            ? finale10
            : beat.decisionId === 'finale12'
              ? finale12
              : finale;
      state = storyReducer(state, {
        type: 'choose',
        beatId: beat.id,
        decisionId: beat.decisionId,
        optionId,
      });
    } else if (beat.kind === 'storyMission') {
      const def = STORY_MISSION_DEFS[beat.missionId];
      const decisions: Record<string, string> = {};
      if (def.steps.some((step) => step.decision?.key === 'anklage')) decisions.anklage = anklage;
      if (def.steps.some((step) => step.decision?.key === 'verrat')) decisions.verrat = verrat;
      if (def.steps.some((step) => step.decision?.key === 'finale6')) decisions.finale6 = finale6;
      if (def.steps.some((step) => step.decision?.key === 'finale8')) decisions.finale8 = finale8;
      state = storyReducer(state, {
        type: 'completeStoryMission',
        beatId: beat.id,
        missionId: beat.missionId,
        decisions,
      });
    } else if (beat.kind === 'ending') {
      state = storyReducer(state, {
        type: 'finishEnding',
        beatId: beat.id,
        ending: resolveEnding(state.decisions, sideProgress),
      });
    } else {
      state = storyReducer(state, { type: 'advance', beatId: beat.id });
    }
  }
  return state;
}

test('Startzustand zeigt auf die erste Kapitelkarte und hat alle neuen Felder', () => {
  const state = createDefaultStoryState();
  const beat = getCurrentBeat(state);
  assert.ok(beat);
  assert.equal(beat!.id, 'ch1-card');
  assert.equal(state.started, false);
  assert.equal(state.finished, false);
  assert.deepEqual(state.completedBeats, []);
  assert.deepEqual(state.endingsSeen, []);
  assert.deepEqual(state.completedStoryMissions, []);
  assert.deepEqual(state.skippedStoryMissions, []);
  assert.deepEqual(state.chapterTimesSec, {});
  assert.equal(state.replayChapterIndex, null);
  assert.equal(state.replayBeatIndex, 0);
});

test('start setzt started; advance schreitet Beat für Beat fort', () => {
  let state = storyReducer(createDefaultStoryState(), { type: 'start' });
  assert.equal(state.started, true);
  state = storyReducer(state, { type: 'advance', beatId: 'ch1-card' });
  assert.deepEqual(state.completedBeats, ['ch1-card']);
  assert.equal(getCurrentBeat(state)?.id, 'ch1-mara-intro');
  const unchanged = storyReducer(state, { type: 'advance', beatId: 'ch1-card' });
  assert.equal(unchanged, state);
});

test('Entscheidungen werden gespeichert und schreiten fort', () => {
  let state = createDefaultStoryState();
  for (let i = 0; i < 20; i += 1) {
    const beat = getCurrentBeat(state);
    if (!beat || beat.kind === 'decision') break;
    state = storyReducer(state, { type: 'advance', beatId: beat.id });
  }
  const decision = getCurrentBeat(state);
  assert.ok(decision && decision.kind === 'decision');
  if (!decision || decision.kind !== 'decision') return;
  assert.equal(decision.decisionId, 'kalle');
  assert.equal(storyReducer(state, { type: 'advance', beatId: decision.id }), state);
  const invalid = storyReducer(state, {
    type: 'choose',
    beatId: decision.id,
    decisionId: 'kalle',
    optionId: 'aussage',
  });
  assert.equal(invalid, state);
  state = storyReducer(state, {
    type: 'choose',
    beatId: decision.id,
    decisionId: 'kalle',
    optionId: 'verpfeifen',
  });
  assert.equal(state.decisions.kalle, 'verpfeifen');
  assert.ok(state.completedBeats.includes(decision.id));
  assert.equal(getCurrentBeat(state)?.id, 'ch2-outro');
});

test('Kapitel-Freischaltung: 4 erst nach 3, 5 nach 4, 6 nach 5, Neues Spiel beginnt bei Kapitel 1', () => {
  const fresh = createDefaultStoryState();
  assert.equal(isChapterUnlocked(fresh, 0), true);
  assert.equal(isChapterUnlocked(fresh, 3), false);
  assert.equal(isChapterUnlocked(fresh, 4), false);
  assert.equal(isChapterUnlocked(fresh, 5), false);
  assert.equal(getCurrentBeat(fresh)?.id, 'ch1-card');

  const afterCh3 = playThrough({ stopAfterChapter: 3 });
  assert.equal(isChapterCompleted(afterCh3, 2), true);
  assert.equal(isChapterUnlocked(afterCh3, 3), true, 'Kapitel 4 nach Kapitel 3');
  assert.equal(isChapterUnlocked(afterCh3, 4), false, 'Kapitel 5 noch gesperrt');
  assert.equal(isChapterUnlocked(afterCh3, 5), false);

  const afterCh4 = playThrough({ stopAfterChapter: 4 });
  assert.equal(isChapterUnlocked(afterCh4, 4), true, 'Kapitel 5 nach Kapitel 4');
  assert.equal(isChapterUnlocked(afterCh4, 5), false);

  const afterCh5 = playThrough({ stopAfterChapter: 5 });
  assert.equal(isChapterUnlocked(afterCh5, 5), true, 'Kapitel 6 nach Kapitel 5');
  assert.equal(getCurrentBeat(afterCh5)?.id, 'ch6-card');
});

test('resolveEnding: Kapitel-6-Endungen je nach Entscheidung und Nebenjob-Fortschritt', () => {
  // Beide Enden des Finales sowie die weiteren Varianten.
  assert.equal(resolveEnding({ anklage: 'kommissar', finale6: 'stellen' }, 0), 'kronzeuge');
  assert.equal(resolveEnding({ anklage: 'kommissar', finale6: 'stellen' }, 2), 'kronenwaechter');
  assert.equal(resolveEnding({ anklage: 'buergermeister', finale6: 'stellen' }, 5), 'kronenwaechter');
  assert.equal(resolveEnding({ anklage: 'vince', finale6: 'stellen' }, 5), 'kronzeuge');
  assert.equal(resolveEnding({ anklage: 'kommissar', finale6: 'flucht' }, 0), 'lagunenlegende');
  assert.equal(resolveEnding({ anklage: 'kommissar', finale6: 'krone' }, 0), 'neon-koenig');
  // Alte Spielstände ohne finale6: bisherige Logik bleibt erhalten.
  assert.equal(resolveEnding({ kalle: 'verpfeifen', finale: 'aussage' }), 'kronzeuge');
  assert.equal(resolveEnding({ kalle: 'decken', finale: 'krone' }), 'neon-koenig');
  assert.equal(resolveEnding({ kalle: 'decken', finale: 'aussage' }), 'nachtfalter');
  assert.equal(resolveEnding({}), 'nachtfalter');
  // Kapitel 12: zwei Ausgänge.
  assert.equal(resolveEnding({ finale12: 'geld' }), 'beute');
  assert.equal(resolveEnding({ finale12: 'bleiben' }), 'waechter');
});

test('Kapitel 10: jedes der drei alten Enden bleibt erhalten und startet Kapitel 11 mit eigenem Einstiegssatz', () => {
  const combos: Array<PlayOptions & { expected: StoryEndingId }> = [
    { finale10: 'sauber', expected: 'sauber' },
    { finale10: 'krone', expected: 'stadt' },
    { finale10: 'untertauchen', expected: 'untergetaucht' },
  ];
  const entryLines: string[] = [];
  for (const combo of combos) {
    const state = playThrough({ ...combo, stopAfterChapter: 10 });
    assert.equal(state.finished, false, `Ende ${combo.expected}: Story läuft nach Kapitel 10 weiter`);
    assert.equal(state.ending, combo.expected, `Ende ${combo.expected}: ending`);
    assert.deepEqual(state.endingsSeen, [combo.expected]);
    assert.equal(state.started, true);
    assert.equal(state.decisions.finale10, combo.finale10);
    assert.equal(getCurrentBeat(state)?.id, 'ch11-card');
    const intro = storyReducer(state, { type: 'advance', beatId: 'ch11-card' });
    const beat = getCurrentBeat(intro);
    assert.equal(beat?.id, 'ch11-intro');
    const lines = getBeatLines(beat!, state.decisions).join('|');
    assert.ok(lines.length > 20);
    entryLines.push(lines);
  }
  assert.equal(new Set(entryLines).size, 3, 'Einstiegssatz unterscheidet sich je Ende');
});

test('Kapitel 12: beide Ausgänge beenden die Story, alle 28 Story-Missionen und Beats sind erledigt', () => {
  const exits: Array<{ finale12: 'geld' | 'bleiben'; expected: StoryEndingId }> = [
    { finale12: 'geld', expected: 'beute' },
    { finale12: 'bleiben', expected: 'waechter' },
  ];
  for (const exit of exits) {
    const state = playThrough({ finale10: 'sauber', finale12: exit.finale12 });
    assert.equal(state.finished, true, `${exit.expected}: finished`);
    assert.equal(state.ending, exit.expected, `${exit.expected}: ending`);
    assert.deepEqual(state.endingsSeen, ['sauber', exit.expected]);
    assert.equal(state.started, false);
    assert.equal(getCurrentBeat(state), null);
    assert.equal(state.completedStoryMissions.length, 28, 'alle Story-Missionen erledigt');
    assert.equal(state.decisions.finale10, 'sauber');
    assert.equal(state.decisions.finale12, exit.finale12);
    const allBeats = STORY_CHAPTERS.flatMap((chapter) => chapter.beats).map((beat) => beat.id);
    for (const id of allBeats) assert.ok(state.completedBeats.includes(id), `Beat ${id} fehlt`);
  }
});

test('Kapitel 9 reagiert auf die Entscheidung aus Kapitel 8 (stellen/deal/flucht)', () => {
  const state = playThrough({ stopAfterChapter: 8, finale8: 'flucht' });
  const beat = getCurrentBeat(state);
  assert.equal(beat?.id, 'ch9-card');
  // Cursor auf ch9-ida-radio, dann Varianten prüfen.
  const next = storyReducer(state, { type: 'advance', beatId: 'ch9-card' });
  const radio = getCurrentBeat(next);
  assert.equal(radio?.id, 'ch9-ida-radio');
  assert.ok(radio && radio.kind === 'radio');
  if (!radio || radio.kind !== 'radio') return;
  const stellen = getBeatLines(radio, { finale8: 'stellen' }).join(' ');
  const deal = getBeatLines(radio, { finale8: 'deal' }).join(' ');
  const flucht = getBeatLines(radio, { finale8: 'flucht' }).join(' ');
  assert.notEqual(stellen, deal);
  assert.notEqual(deal, flucht);
  assert.ok(stellen.includes('Waffe') || stellen.includes('Akte'));
  assert.ok(deal.includes('Deal'));
  assert.ok(flucht.includes('Streifen') || flucht.includes('Radar'));
  assert.equal(getBeatLines(radio, {}).join(' '), radio.lines.join(' '), 'ohne Entscheidung gelten Standardzeilen');
  const resolved = resolveBeatForState(radio, { finale8: 'deal' });
  assert.ok(resolved.kind === 'radio' && resolved.lines.join(' ').includes('Deal'));
  assert.equal(radio.lines.join(' ').includes('Deal'), false, 'Original bleibt unverändert');
});

test('Enden-Effekte und Freie-Spiel-Hinweis sind unterschiedlich', () => {
  const sauber = getEndingEffects('sauber');
  const stadt = getEndingEffects('stadt');
  const unter = getEndingEffects('untergetaucht');
  const neutral = getEndingEffects(null);
  assert.ok(sauber.policeHeatScale < 1 && stadt.policeHeatScale === 1 && unter.policeHeatScale > 1);
  assert.ok(stadt.incomeScale > 1 && sauber.incomeScale === 1 && unter.incomeScale === 1);
  assert.equal(stadt.outfitId, 'koenig');
  assert.equal(unter.outfitId, 'nacht');
  assert.equal(sauber.outfitId, null);
  assert.equal(neutral.policeHeatScale, 1);
  assert.equal(neutral.incomeScale, 1);
  assert.notEqual(sauber.text, stadt.text);
  assert.notEqual(stadt.text, unter.text);
  const beute = getEndingEffects('beute');
  const waechter = getEndingEffects('waechter');
  assert.equal(beute.ending, 'beute');
  assert.equal(waechter.ending, 'waechter');
  assert.ok(beute.incomeScale > 1 && waechter.incomeScale === 1);
  assert.ok(waechter.policeHeatScale < 1 && beute.policeHeatScale > 1);
  assert.notEqual(beute.text, waechter.text);

  const open = getFreeRoamOpenItems({
    sideMissionsDone: 3,
    sideMissionsTotal: 10,
    collectionsFound: 60,
    collectionsTotal: 60,
    businessesOwned: 1,
    businessesTotal: 6,
    racesDone: 2,
    racesTotal: 6,
  });
  assert.equal(open.length, 3);
  assert.ok(open.some((line) => line.includes('Nebenmissionen: 7 offen')));
  assert.ok(open.some((line) => line.includes('Firmen: 5 zu kaufen')));
  assert.ok(open.some((line) => line.includes('Rennen: 4 Strecken offen')));
  assert.equal(open.some((line) => line.includes('Sammlungen')), false, 'fertige Sammlungen nicht nennen');
  assert.deepEqual(
    getFreeRoamOpenItems({
      sideMissionsDone: 10,
      sideMissionsTotal: 10,
      collectionsFound: 60,
      collectionsTotal: 60,
      businessesOwned: 6,
      businessesTotal: 6,
      racesDone: 6,
      racesTotal: 6,
    }),
    [],
  );
});

test('restart setzt Fortschritt zurück, behält aber gesehene Enden', () => {
  const finished = playThrough({ anklage: 'kommissar', finale6: 'flucht', finale10: 'untertauchen' });
  assert.equal(finished.ending, 'waechter');
  assert.deepEqual(finished.endingsSeen, ['untergetaucht', 'waechter']);
  const restarted = storyReducer(finished, { type: 'restart' });
  assert.deepEqual(restarted.endingsSeen, ['untergetaucht', 'waechter']);
  assert.equal(restarted.started, true);
  assert.equal(restarted.finished, false);
  assert.equal(restarted.ending, null);
  assert.deepEqual(restarted.completedBeats, []);
  assert.deepEqual(restarted.completedStoryMissions, []);
  assert.deepEqual(restarted.decisions, {});
  assert.equal(getCurrentBeat(restarted)?.id, 'ch1-card');
  // Zweiter Durchlauf mit anderem Ende ergänzt die Galerie.
  let state = restarted;
  for (let i = 0; i < 400; i += 1) {
    const beat = getCurrentBeat(state);
    if (!beat) break;
    if (beat.kind === 'decision') {
      state = storyReducer(state, {
        type: 'choose',
        beatId: beat.id,
        decisionId: beat.decisionId,
        optionId:
          beat.decisionId === 'kalle'
            ? 'decken'
            : beat.decisionId === 'finale10'
              ? 'krone'
              : beat.decisionId === 'finale12'
                ? 'geld'
                : 'krone',
      });
    } else if (beat.kind === 'storyMission') {
      state = storyReducer(state, {
        type: 'completeStoryMission',
        beatId: beat.id,
        missionId: beat.missionId,
        decisions: { anklage: 'vince', finale6: 'krone' },
      });
    } else if (beat.kind === 'ending') {
      state = storyReducer(state, { type: 'finishEnding', beatId: beat.id, ending: resolveEnding(state.decisions, 0) });
    } else {
      state = storyReducer(state, { type: 'advance', beatId: beat.id });
    }
  }
  assert.equal(state.ending, 'beute');
  assert.deepEqual(state.endingsSeen, ['untergetaucht', 'waechter', 'stadt', 'beute']);
});

test('Fehlversuche und Überspringen funktionieren für alte Missionen und Story-Missionen', () => {
  let state = createDefaultStoryState();
  for (let i = 0; i < 20; i += 1) {
    const beat = getCurrentBeat(state);
    if (!beat || beat.kind === 'mission') break;
    state = storyReducer(state, { type: 'advance', beatId: beat.id });
  }
  const beat = getCurrentBeat(state);
  assert.ok(beat && beat.kind === 'mission');
  if (!beat || beat.kind !== 'mission') return;
  assert.equal(beat.missionId, 'delivery');
  state = storyReducer(state, { type: 'missionFailed', beatId: beat.id });
  state = storyReducer(state, { type: 'missionFailed', beatId: beat.id });
  assert.equal(state.attempts[beat.id], 2);
  assert.equal(storyReducer(state, { type: 'missionFailed', beatId: 'ch1-card' }), state);
  state = storyReducer(state, { type: 'skipMission', beatId: beat.id });
  assert.ok(state.skippedMissions.includes('delivery'));
  assert.equal(getCurrentBeat(state)?.id, 'ch1-mara-outro');

  // Story-Mission überspringen erst nach Fehlversuchen (Director prüft das; Reducer markiert).
  let storyState = playThrough({ stopAfterChapter: 3 });
  assert.equal(getCurrentBeat(storyState)?.id, 'ch4-card');
  storyState = storyReducer(storyState, { type: 'advance', beatId: 'ch4-card' });
  for (let i = 0; i < 10; i += 1) {
    const current = getCurrentBeat(storyState);
    if (!current || current.kind === 'storyMission') break;
    storyState = storyReducer(storyState, { type: 'advance', beatId: current.id });
  }
  const missionBeat = getCurrentBeat(storyState);
  assert.ok(missionBeat && missionBeat.kind === 'storyMission');
  if (!missionBeat || missionBeat.kind !== 'storyMission') return;
  storyState = storyReducer(storyState, { type: 'missionFailed', beatId: missionBeat.id });
  assert.equal(storyState.attempts[missionBeat.id], 1);
  storyState = storyReducer(storyState, {
    type: 'skipStoryMission',
    beatId: missionBeat.id,
    missionId: missionBeat.missionId,
  });
  assert.ok(storyState.skippedStoryMissions.includes(missionBeat.missionId));
  assert.ok(storyState.completedBeats.includes(missionBeat.id));
  assert.equal(getCurrentBeat(storyState)?.kind, 'reward');
});

test('Erledigte Missionen werden als erledigte Beats übernommen (Cursor rückt weiter)', () => {
  let state = storyReducer(createDefaultStoryState(), { type: 'start' });
  state = storyReducer(state, { type: 'syncCompletedMissions', completed: ['delivery'] });
  assert.ok(state.completedBeats.includes('ch1-mission-delivery'));
  assert.equal(getCurrentBeat(state)?.id, 'ch1-card');
  assert.ok(state.completedStoryMissions.length === 0);
});

test('Kapitel-Wiederholung: Cursor springt ins Kapitel, danach zurück zum alten Stand', () => {
  const finished = playThrough({ anklage: 'kommissar', finale6: 'flucht', finale10: 'untertauchen' });
  assert.equal(finished.finished, true);
  assert.equal(isChapterUnlocked(finished, 3), true);
  let state = storyReducer(finished, { type: 'replayChapter', chapterIndex: 3 });
  assert.equal(isReplayActive(state), true);
  assert.equal(state.replayChapterIndex, 3);
  assert.equal(state.finished, false);
  assert.equal(getCurrentBeat(state)?.id, 'ch4-card');
  assert.equal(getActiveChapterNumber(state), 4);
  // Gesperrtes Kapitel (im frischen Spiel) lässt sich nicht wiederholen.
  const freshAttempt = storyReducer(createDefaultStoryState(), { type: 'replayChapter', chapterIndex: 4 });
  assert.equal(freshAttempt.replayChapterIndex, null);
  assert.equal(freshAttempt.chapterIndex, 0);
  // Durch das ganze Kapitel 4 spielen → danach ist die Wiederholung beendet, Ende bleibt.
  let guard = 0;
  while (isReplayActive(state) && guard < 100) {
    guard += 1;
    const beat = getCurrentBeat(state);
    if (!beat) break;
    if (beat.kind === 'storyMission') {
      state = storyReducer(state, {
        type: 'completeStoryMission',
        beatId: beat.id,
        missionId: beat.missionId,
        decisions: { anklage: 'vince' },
      });
    } else {
      state = storyReducer(state, { type: 'advance', beatId: beat.id });
    }
  }
  assert.equal(isReplayActive(state), false);
  assert.equal(state.replayChapterIndex, null);
  assert.equal(state.chapterIndex, STORY_CHAPTERS.length);
  assert.equal(state.finished, true);
  assert.equal(state.ending, 'waechter');
  // Entscheidung aus der Wiederholung wurde übernommen, Fortschritt bleibt vollständig.
  assert.equal(state.decisions.anklage, 'vince');
});

test('Kapitel-Statistik: Zeit, Fehlversuche und Missionen je Kapitel', () => {
  let state = playThrough({ stopAfterChapter: 3 });
  state = storyReducer(state, { type: 'addChapterTime', chapterId: 'kronen-und-kugeln', seconds: 65.4 });
  const beatBefore = getCurrentBeat(state);
  assert.equal(beatBefore?.id, 'ch4-card');
  state = storyReducer(state, { type: 'advance', beatId: 'ch4-card' });
  // Fehlversuche im Kapitel 4 zählen mit.
  for (let i = 0; i < 10; i += 1) {
    const beat = getCurrentBeat(state);
    if (!beat || beat.kind === 'storyMission') break;
    state = storyReducer(state, { type: 'advance', beatId: beat.id });
  }
  const missionBeat = getCurrentBeat(state)!;
  state = storyReducer(state, { type: 'missionFailed', beatId: missionBeat.id });
  const stats = getChapterStats(state, 3)!;
  assert.equal(stats.chapterLabel, 'Kapitel 4');
  assert.equal(stats.timeSec, 65);
  assert.equal(stats.failures, 1);
  assert.equal(stats.missionsTotal, 6);
  assert.ok(stats.text.includes('Zeit 1:05'));
  assert.ok(stats.text.includes('Fehlversuche 1'));
});

test('sanitizeStoryState repariert ungültige Daten und erhält unbekannte Felder', () => {
  const state = sanitizeStoryState(
    {
      started: true,
      chapterIndex: 99,
      beatIndex: -5,
      completedBeats: ['ch1-card', 'gibt-es-nicht', 'ch1-card', 42],
      decisions: { kalle: 'quatsch', finale: 'krone', anklage: 'kommissar', finale6: 'flucht', verrat: 'falsch' },
      ending: 'unbekannt',
      endingsSeen: ['nachtfalter', 'falsch', 'nachtfalter'],
      attempts: { 'ch1-mission-delivery': 5, 'ch1-card': 3, foo: 'bar' },
      skippedMissions: ['explosion', 'heist', 'heist'],
      completedStoryMissions: ['ch4-fluesterpost', 'gibt-es-nicht', 'ch4-fluesterpost'],
      skippedStoryMissions: ['ch5-verrat', 'quatsch'],
      chapterTimesSec: { 'kronen-und-kugeln': 42.55, unbekannt: 5, kaputt: 'x' },
      zusatzFeld: 'bleibt',
    },
    ['delivery'],
  );
  assert.equal(state.completedBeats.includes('ch1-card'), true);
  assert.equal(state.completedBeats.includes('gibt-es-nicht'), false);
  assert.equal(state.completedBeats.includes('ch1-mission-delivery'), true);
  assert.deepEqual(state.decisions, { finale: 'krone', anklage: 'kommissar', finale6: 'flucht' });
  assert.equal(state.ending, null);
  assert.deepEqual(state.endingsSeen, ['nachtfalter']);
  assert.equal(state.attempts['ch1-mission-delivery'], 5);
  assert.equal(state.attempts['ch1-card'], undefined);
  assert.equal(state.attempts.foo, undefined);
  assert.deepEqual(state.skippedMissions, ['heist']);
  assert.deepEqual(state.completedStoryMissions, ['ch4-fluesterpost']);
  assert.deepEqual(state.skippedStoryMissions, ['ch5-verrat']);
  assert.deepEqual(state.chapterTimesSec, { 'kronen-und-kugeln': 42.6 });
  assert.equal((state as unknown as Record<string, unknown>).zusatzFeld, 'bleibt');
  assert.ok(getCurrentBeat(state));
  assert.equal(state.completedBeats.includes(getCurrentBeat(state)!.id), false);
});

test('Save-Migration: alter abgeschlossener 3-Kapitel-Spielstand lädt weiter, Ende bleibt, Story läuft ab Kapitel 4 weiter', () => {
  // So sah ein Spielstand nach Kapitel 3 in v2.9 aus.
  const oldChapters = STORY_CHAPTERS.slice(0, 3);
  const oldBeats: string[] = [];
  for (const chapter of oldChapters) for (const beat of chapter.beats) oldBeats.push(beat.id);
  oldBeats.push('ch3-ending'); // Beat existiert im neuen Datenmodell nicht mehr
  const oldSave = {
    started: false,
    finished: true,
    chapterIndex: 3,
    beatIndex: 0,
    completedBeats: oldBeats,
    decisions: { kalle: 'verpfeifen', finale: 'aussage' },
    ending: 'kronzeuge',
    endingsSeen: ['kronzeuge'],
    attempts: {},
    skippedMissions: [],
    altesFeld: 'bleibt',
  };
  const migrated = migrateStorySave(oldSave, ['delivery', 'shadow', 'heist', 'race', 'escape']);
  // Das alte Ende bleibt erhalten, die Story läuft aber additiv bei Kapitel 4 weiter.
  assert.equal(migrated.finished, false);
  assert.equal(migrated.started, true);
  assert.equal(migrated.ending, 'kronzeuge');
  assert.deepEqual(migrated.endingsSeen, ['kronzeuge']);
  assert.deepEqual(migrated.decisions, { kalle: 'verpfeifen', finale: 'aussage' });
  // Neue Felder additiv ergänzt.
  assert.deepEqual(migrated.completedStoryMissions, []);
  assert.deepEqual(migrated.skippedStoryMissions, []);
  assert.deepEqual(migrated.chapterTimesSec, {});
  assert.equal(migrated.replayChapterIndex, null);
  assert.equal((migrated as unknown as Record<string, unknown>).altesFeld, 'bleibt');
  // Kapitel 4 ist freigeschaltet, Kapitel 5 ff. erst danach; Cursor steht auf ch4-card.
  assert.equal(isChapterUnlocked(migrated, 3), true);
  assert.equal(isChapterUnlocked(migrated, 4), false);
  assert.equal(isChapterCompleted(migrated, 0), true);
  assert.equal(getCurrentBeat(migrated)?.id, 'ch4-card');
  // Unbekannter Alt-Beat wurde entfernt, gültige blieben.
  assert.equal(migrated.completedBeats.includes('ch3-ending'), false);
  assert.equal(migrated.completedBeats.includes('ch3-decision-finale'), true);
});

test('Save-Migration: alter nach Kapitel 6 beendeter Spielstand lädt weiter und setzt bei Kapitel 7 fort', () => {
  // So sah ein Spielstand nach dem alten Finale (6 Kapitel) aus.
  const oldChapters = STORY_CHAPTERS.slice(0, 6);
  const oldBeats: string[] = [];
  for (const chapter of oldChapters) for (const beat of chapter.beats) oldBeats.push(beat.id);
  oldBeats.push('ch6-ending'); // alter Ending-Beat, jetzt Teil von Kapitel 8
  const oldSave = {
    started: false,
    finished: true,
    chapterIndex: 6,
    beatIndex: 0,
    completedBeats: oldBeats,
    decisions: { anklage: 'kommissar', finale6: 'stellen' },
    ending: 'kronenwaechter',
    endingsSeen: ['kronenwaechter'],
    attempts: {},
    skippedMissions: [],
    completedStoryMissions: [],
    skippedStoryMissions: [],
    chapterTimesSec: {},
  };
  const migrated = migrateStorySave(oldSave);
  assert.equal(migrated.ending, 'kronenwaechter');
  assert.deepEqual(migrated.endingsSeen, ['kronenwaechter']);
  assert.equal(migrated.finished, false);
  assert.equal(migrated.started, true);
  assert.equal(getCurrentBeat(migrated)?.id, 'ch7-card');
  assert.equal(isChapterUnlocked(migrated, 6), true);
  assert.equal(isChapterUnlocked(migrated, 7), false);
  assert.equal(migrated.completedBeats.includes('ch6-ending'), false);
  // Ein vollständig bis Kapitel 12 gespielter Stand bleibt finished und behält beide Enden in der Galerie.
  const complete = playThrough({ anklage: 'kommissar', finale6: 'stellen', sideProgress: 3, finale8: 'stellen', finale10: 'krone', finale12: 'bleiben' });
  assert.equal(complete.finished, true);
  assert.equal(complete.decisions.finale8, 'stellen');
  assert.equal(complete.decisions.finale10, 'krone');
  assert.equal(complete.decisions.finale12, 'bleiben');
  const roundTrip = sanitizeStoryState(complete);
  assert.equal(roundTrip.finished, true);
  assert.equal(roundTrip.ending, 'waechter');
  assert.deepEqual(roundTrip.endingsSeen, ['stadt', 'waechter']);
  assert.equal(getCurrentBeat(roundTrip), null);
});

test('Save-Migration: alter nach Kapitel 10 beendeter Spielstand startet bei Kapitel 11 und behält sein Ende', () => {
  const oldChapters = STORY_CHAPTERS.slice(0, 10);
  const oldBeats: string[] = [];
  for (const chapter of oldChapters) for (const beat of chapter.beats) oldBeats.push(beat.id);
  const oldMissions = Object.keys(STORY_MISSION_DEFS).filter((id) => {
    const chapter = Number(id.slice(2, 4));
    return chapter >= 4 && chapter <= 10;
  });
  for (const ending of ['sauber', 'stadt', 'untergetaucht'] as const) {
    const finale10 = ending === 'sauber' ? 'sauber' : ending === 'stadt' ? 'krone' : 'untertauchen';
    const oldSave = {
      started: false,
      finished: true,
      chapterIndex: 10,
      beatIndex: 0,
      completedBeats: oldBeats,
      decisions: { kalle: 'verpfeifen', finale: 'aussage', anklage: 'kommissar', verrat: 'vince-warnen', finale6: 'stellen', finale8: 'deal', finale10 },
      ending,
      endingsSeen: [ending],
      attempts: {},
      skippedMissions: [],
      completedStoryMissions: oldMissions,
      skippedStoryMissions: [],
      chapterTimesSec: {},
    };
    const migrated = migrateStorySave(oldSave, ['delivery']);
    assert.equal(migrated.finished, false, `Ende ${ending}: Story läuft additiv weiter`);
    assert.equal(migrated.started, true);
    assert.equal(migrated.ending, ending, 'altes Ende bleibt erhalten');
    assert.deepEqual(migrated.endingsSeen, [ending]);
    assert.equal(getCurrentBeat(migrated)?.id, 'ch11-card');
    assert.equal(migrated.chapterIndex, 10);
    assert.equal(isChapterUnlocked(migrated, 10), true);
    assert.equal(isChapterUnlocked(migrated, 11), false, 'Kapitel 12 erst nach Kapitel 11');
    // Kapitel 11 startet für jedes alte Ende mit passendem Einstiegssatz.
    const introState = storyReducer(migrated, { type: 'advance', beatId: 'ch11-card' });
    assert.equal(getCurrentBeat(introState)?.id, 'ch11-intro');
  }
});

test('Save-Migration: alter nach Kapitel 8 beendeter Spielstand lädt weiter und setzt bei Kapitel 9 fort', () => {
  // So sah ein Spielstand vor Kapitel 9/10 aus (8 Kapitel, altes Ende).
  const chapters8 = STORY_CHAPTERS.slice(0, 8);
  const beats8: string[] = [];
  for (const chapter of chapters8) for (const beat of chapter.beats) beats8.push(beat.id);
  beats8.push('ch8-ending');
  const oldSave = {
    started: false,
    finished: true,
    chapterIndex: 8,
    beatIndex: 0,
    completedBeats: beats8,
    decisions: { kalle: 'verpfeifen', finale: 'aussage', anklage: 'kommissar', verrat: 'vince-warnen', finale6: 'stellen', finale8: 'deal' },
    ending: 'kronenwaechter',
    endingsSeen: ['kronenwaechter', 'kronzeuge'],
    attempts: {},
    skippedMissions: [],
    completedStoryMissions: Object.keys(STORY_MISSION_DEFS).filter(
      (id) => id.startsWith('ch4') || id.startsWith('ch5') || id.startsWith('ch6') || id.startsWith('ch7') || id.startsWith('ch8'),
    ),
    skippedStoryMissions: [],
    chapterTimesSec: {},
  };
  // Der alte Ending-Beat von Kapitel 8 existiert nicht mehr (jetzt ch10-ending).
  const migrated = migrateStorySave(oldSave);
  assert.equal(migrated.finished, false, 'alter Stand läuft additiv weiter');
  assert.equal(migrated.started, true);
  assert.equal(migrated.ending, 'kronenwaechter', 'altes Ende bleibt erhalten');
  assert.deepEqual(migrated.endingsSeen, ['kronenwaechter', 'kronzeuge']);
  assert.equal(getCurrentBeat(migrated)?.id, 'ch9-card');
  assert.equal(isChapterUnlocked(migrated, 8), true);
  assert.equal(isChapterUnlocked(migrated, 9), false, 'Kapitel 10 erst nach Kapitel 9');
  // Neue Entscheidung finale10 fehlt noch → alte Ende-Logik bleibt gültig.
  assert.equal(resolveEnding(migrated.decisions, 2), 'kronenwaechter');
  assert.equal(resolveEnding(migrated.decisions, 0), 'kronzeuge');
  // Neues Ende aus Kapitel 10 überlebt Speichern/Laden und wird in der Galerie geführt.
  const fresh = playThrough({ finale10: 'untertauchen' });
  const restored = sanitizeStoryState(JSON.parse(JSON.stringify(fresh)));
  assert.equal(restored.finished, true);
  assert.equal(restored.ending, 'waechter');
  assert.equal(restored.decisions.finale10, 'untertauchen');
  assert.equal(restored.decisions.finale12, 'bleiben');
  assert.ok(restored.endingsSeen.includes('untergetaucht'));
  assert.ok(restored.endingsSeen.includes('waechter'));
});

test('Save-Migration: alter laufender Spielstand (Kapitel 2) lädt weiter und bekommt neue Felder', () => {
  const ch1Beats = STORY_CHAPTERS[0]!.beats.map((beat) => beat.id);
  const migrated = sanitizeStoryState(
    {
      started: true,
      finished: false,
      chapterIndex: 1,
      beatIndex: 0,
      completedBeats: ch1Beats,
      decisions: { kalle: 'decken' },
      ending: null,
      endingsSeen: [],
      attempts: {},
      skippedMissions: [],
    },
    ['delivery'],
  );
  assert.equal(migrated.started, true);
  assert.equal(migrated.finished, false);
  assert.equal(migrated.chapterIndex, 1);
  assert.equal(getCurrentBeat(migrated)?.id, 'ch2-card');
  assert.deepEqual(migrated.completedStoryMissions, []);
  assert.equal(isChapterUnlocked(migrated, 3), false);
  assert.equal(isChapterUnlocked(migrated, 1), true);

  // Fehlendes Story-Feld (Version-1-Spielstand) → sauberer Startzustand.
  const fresh = migrateStorySave(undefined, ['delivery']);
  assert.equal(fresh.chapterIndex, 0);
  assert.ok(fresh.completedBeats.includes('ch1-mission-delivery'));
  assert.deepEqual(fresh.completedStoryMissions, []);
});
