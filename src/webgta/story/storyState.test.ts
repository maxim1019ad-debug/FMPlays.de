import assert from 'node:assert/strict';
import test from 'node:test';
import { STORY_CHAPTERS } from './storyData.ts';
import {
  createDefaultStoryState,
  getCurrentBeat,
  resolveEnding,
  sanitizeStoryState,
  storyReducer,
} from './storyState.ts';
import type { StoryEndingId, StoryState } from './storyTypes.ts';

function playThrough(
  kalle: 'decken' | 'verpfeifen',
  finale: 'aussage' | 'krone' | 'flucht',
): StoryState {
  let state = storyReducer(createDefaultStoryState(), { type: 'start' });
  let guard = 0;
  while (guard < 200) {
    guard += 1;
    const beat = getCurrentBeat(state);
    if (!beat) break;
    if (beat.kind === 'decision') {
      const optionId = beat.decisionId === 'kalle' ? kalle : finale;
      state = storyReducer(state, {
        type: 'choose',
        beatId: beat.id,
        decisionId: beat.decisionId,
        optionId,
      });
    } else if (beat.kind === 'ending') {
      state = storyReducer(state, { type: 'finishEnding', beatId: beat.id, ending: resolveEnding(state.decisions) });
    } else {
      state = storyReducer(state, { type: 'advance', beatId: beat.id });
    }
  }
  return state;
}

test('Startzustand zeigt auf die erste Kapitelkarte', () => {
  const state = createDefaultStoryState();
  const beat = getCurrentBeat(state);
  assert.ok(beat);
  assert.equal(beat!.id, 'ch1-card');
  assert.equal(state.started, false);
  assert.equal(state.finished, false);
  assert.deepEqual(state.completedBeats, []);
  assert.deepEqual(state.endingsSeen, []);
});

test('start setzt started; advance schreitet Beat für Beat fort', () => {
  let state = storyReducer(createDefaultStoryState(), { type: 'start' });
  assert.equal(state.started, true);
  state = storyReducer(state, { type: 'advance', beatId: 'ch1-card' });
  assert.deepEqual(state.completedBeats, ['ch1-card']);
  assert.equal(getCurrentBeat(state)?.id, 'ch1-mara-intro');
  // Falsche Beat-ID wird ignoriert (nur der aktive Beat zählt).
  const unchanged = storyReducer(state, { type: 'advance', beatId: 'ch1-card' });
  assert.equal(unchanged, state);
});

test('Entscheidungen werden gespeichert und schreiten fort', () => {
  let state = createDefaultStoryState();
  // Bis zur Kalle-Entscheidung vorspulen.
  for (let i = 0; i < 20; i += 1) {
    const beat = getCurrentBeat(state);
    if (!beat || beat.kind === 'decision') break;
    state = storyReducer(state, { type: 'advance', beatId: beat.id });
  }
  const decision = getCurrentBeat(state);
  assert.ok(decision && decision.kind === 'decision');
  if (!decision || decision.kind !== 'decision') return;
  assert.equal(decision.decisionId, 'kalle');
  // advance ist bei Entscheidungen nicht erlaubt.
  assert.equal(storyReducer(state, { type: 'advance', beatId: decision.id }), state);
  // Unbekannte Option wird ignoriert.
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

test('Enden: Kronzeuge, Neon-Koenig und Nachtfalter (auffangend)', () => {
  assert.equal(resolveEnding({ kalle: 'verpfeifen', finale: 'aussage' }), 'kronzeuge');
  assert.equal(resolveEnding({ kalle: 'decken', finale: 'krone' }), 'neon-koenig');
  // Alle übrigen Kombinationen laufen im auffangenden Ende Nachtfalter zusammen.
  assert.equal(resolveEnding({ kalle: 'decken', finale: 'aussage' }), 'nachtfalter');
  assert.equal(resolveEnding({ kalle: 'decken', finale: 'flucht' }), 'nachtfalter');
  assert.equal(resolveEnding({ kalle: 'verpfeifen', finale: 'krone' }), 'nachtfalter');
  assert.equal(resolveEnding({ kalle: 'verpfeifen', finale: 'flucht' }), 'nachtfalter');
  assert.equal(resolveEnding({}), 'nachtfalter');
});

test('Kompletter Durchlauf erreicht jedes Ende und trägt es in die Galerie ein', () => {
  const combos: Array<['decken' | 'verpfeifen', 'aussage' | 'krone' | 'flucht', StoryEndingId]> = [
    ['verpfeifen', 'aussage', 'kronzeuge'],
    ['decken', 'krone', 'neon-koenig'],
    ['decken', 'aussage', 'nachtfalter'],
    ['verpfeifen', 'flucht', 'nachtfalter'],
  ];
  for (const [kalle, finale, expected] of combos) {
    const state = playThrough(kalle, finale);
    assert.equal(state.finished, true);
    assert.equal(state.ending, expected);
    assert.deepEqual(state.endingsSeen, [expected]);
    assert.equal(state.started, false);
    assert.equal(getCurrentBeat(state), null);
    const allBeats = STORY_CHAPTERS.flatMap((chapter) => chapter.beats).map((beat) => beat.id);
    for (const id of allBeats) assert.ok(state.completedBeats.includes(id), `Beat ${id} fehlt`);
  }
});

test('restart setzt Fortschritt zurück, behält aber gesehene Enden', () => {
  const finished = playThrough('verpfeifen', 'aussage');
  const restarted = storyReducer(finished, { type: 'restart' });
  assert.deepEqual(restarted.endingsSeen, ['kronzeuge']);
  assert.equal(restarted.started, true);
  assert.equal(restarted.finished, false);
  assert.equal(restarted.ending, null);
  assert.deepEqual(restarted.completedBeats, []);
  assert.deepEqual(restarted.decisions, {});
  assert.equal(getCurrentBeat(restarted)?.id, 'ch1-card');
  // Zweiter Durchlauf mit anderem Ende ergänzt die Galerie.
  let state = restarted;
  for (let i = 0; i < 200; i += 1) {
    const beat = getCurrentBeat(state);
    if (!beat) break;
    if (beat.kind === 'decision') {
      state = storyReducer(state, {
        type: 'choose',
        beatId: beat.id,
        decisionId: beat.decisionId,
        optionId: beat.decisionId === 'kalle' ? 'decken' : 'krone',
      });
    } else if (beat.kind === 'ending') {
      state = storyReducer(state, { type: 'finishEnding', beatId: beat.id, ending: resolveEnding(state.decisions) });
    } else {
      state = storyReducer(state, { type: 'advance', beatId: beat.id });
    }
  }
  assert.equal(state.ending, 'neon-koenig');
  assert.deepEqual(state.endingsSeen, ['kronzeuge', 'neon-koenig']);
});

test('Fehlversuche werden gezählt, Mission überspringen markiert Mission und Beat', () => {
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
  assert.equal(state.attempts[beat.id], 1);
  state = storyReducer(state, { type: 'missionFailed', beatId: beat.id });
  assert.equal(state.attempts[beat.id], 2);
  // Andere Beats dürfen keine Fehlversuche erhalten.
  assert.equal(storyReducer(state, { type: 'missionFailed', beatId: 'ch1-card' }), state);

  state = storyReducer(state, { type: 'skipMission', beatId: beat.id });
  assert.ok(state.skippedMissions.includes('delivery'));
  assert.ok(state.completedBeats.includes(beat.id));
  assert.equal(state.attempts[beat.id], undefined);
  assert.equal(getCurrentBeat(state)?.id, 'ch1-mara-outro');
});

test('Erledigte Missionen werden als erledigte Beats übernommen (Cursor rückt weiter)', () => {
  let state = storyReducer(createDefaultStoryState(), { type: 'start' });
  // Cursor steht auf ch1-card (nicht erledigt), delivery wird von außen als erledigt gemeldet.
  state = storyReducer(state, { type: 'syncCompletedMissions', completed: ['delivery'] });
  assert.ok(state.completedBeats.includes('ch1-mission-delivery'));
  // Cursor bleibt auf dem ersten offenen Beat.
  assert.equal(getCurrentBeat(state)?.id, 'ch1-card');

  // Wenn der Cursor auf einem erledigten Missions-Beat steht, springt er weiter.
  let advanced = createDefaultStoryState();
  for (let i = 0; i < 20; i += 1) {
    const beat = getCurrentBeat(advanced);
    if (!beat || beat.id === 'ch1-mission-delivery') break;
    advanced = storyReducer(advanced, { type: 'advance', beatId: beat.id });
  }
  assert.equal(getCurrentBeat(advanced)?.id, 'ch1-mission-delivery');
  advanced = storyReducer(advanced, { type: 'syncCompletedMissions', completed: ['delivery'] });
  assert.equal(getCurrentBeat(advanced)?.id, 'ch1-mara-outro');
});

test('sanitizeStoryState repariert ungültige Daten und erhält unbekannte Felder', () => {
  const state = sanitizeStoryState(
    {
      started: true,
      chapterIndex: 99,
      beatIndex: -5,
      completedBeats: ['ch1-card', 'gibt-es-nicht', 'ch1-card', 42],
      decisions: { kalle: 'quatsch', finale: 'krone' },
      ending: 'unbekannt',
      endingsSeen: ['nachtfalter', 'falsch', 'nachtfalter'],
      attempts: { 'ch1-mission-delivery': 5, 'ch1-card': 3, foo: 'bar' },
      skippedMissions: ['explosion', 'heist', 'heist'],
      zusatzFeld: 'bleibt',
    },
    ['delivery'],
  );
  assert.equal(state.completedBeats.includes('ch1-card'), true);
  assert.equal(state.completedBeats.includes('gibt-es-nicht'), false);
  assert.equal(state.completedBeats.includes('ch1-mission-delivery'), true);
  assert.deepEqual(state.decisions, { finale: 'krone' });
  assert.equal(state.ending, null);
  assert.deepEqual(state.endingsSeen, ['nachtfalter']);
  assert.equal(state.attempts['ch1-mission-delivery'], 5);
  assert.equal(state.attempts['ch1-card'], undefined);
  assert.equal(state.attempts.foo, undefined);
  assert.deepEqual(state.skippedMissions, ['heist']);
  assert.equal((state as unknown as Record<string, unknown>).zusatzFeld, 'bleibt');
  // Cursor zeigt auf einen gültigen, offenen Beat.
  assert.ok(getCurrentBeat(state));
  assert.equal(state.completedBeats.includes(getCurrentBeat(state)!.id), false);
});
