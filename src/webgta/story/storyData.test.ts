import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STORY_CHAPTERS,
  STORY_ENDINGS,
  STORY_ENDING_ORDER,
  getDecisionBeats,
  getMissionBeats,
} from './storyData';

test('Story hat 3 Kapitel mit den geforderten Titeln und Missionen', () => {
  assert.equal(STORY_CHAPTERS.length, 3);
  assert.deepEqual(
    STORY_CHAPTERS.map((chapter) => chapter.title),
    ['Ankunft in Neon Bay', 'Offene Rechnungen', 'Letzte Runde'],
  );
  assert.deepEqual(
    getMissionBeats().map((beat) => [beat.missionId, beat.title]),
    [
      ['delivery', 'Nachtkurier'],
      ['shadow', 'Schattenfahrt'],
      ['heist', 'Heisse Ware'],
      ['race', 'Kuestenjagd'],
      ['escape', 'Schmutzige Fracht'],
    ],
  );
});

test('Kapitel 1 hat Kontakt Mara und die Mission Nachtkurier', () => {
  const chapter1 = STORY_CHAPTERS[0]!;
  const speakers = chapter1.beats
    .filter((beat) => beat.kind === 'dialogue' || beat.kind === 'radio')
    .map((beat) => (beat.kind === 'dialogue' || beat.kind === 'radio' ? beat.speaker : ''));
  assert.ok(speakers.includes('Mara'));
  assert.ok(chapter1.beats.some((beat) => beat.kind === 'mission' && beat.missionId === 'delivery'));
});

test('2 Entscheidungen: bei Kalle und finale Entscheidung', () => {
  const decisions = getDecisionBeats();
  assert.equal(decisions.length, 2);
  assert.deepEqual(decisions.map((beat) => beat.decisionId), ['kalle', 'finale']);
  const kalle = decisions[0]!;
  assert.deepEqual(kalle.options.map((option) => option.id), ['decken', 'verpfeifen']);
  const finale = decisions[1]!;
  assert.deepEqual(finale.options.map((option) => option.id), ['aussage', 'krone', 'flucht']);
  // Jede Option hat einen Button-Text.
  for (const beat of decisions) {
    for (const option of beat.options) {
      assert.ok(option.label.length >= 3);
    }
  }
});

test('3 Enden: Kronzeuge, Neon-Koenig und Nachtfalter (auffangend)', () => {
  assert.deepEqual(STORY_ENDING_ORDER, ['kronzeuge', 'neon-koenig', 'nachtfalter']);
  assert.equal(STORY_ENDINGS.kronzeuge.title, 'Kronzeuge');
  assert.equal(STORY_ENDINGS['neon-koenig'].title, 'Neon-Koenig');
  assert.equal(STORY_ENDINGS.nachtfalter.title, 'Nachtfalter');
  for (const id of STORY_ENDING_ORDER) {
    assert.equal(STORY_ENDINGS[id].id, id);
    assert.ok(STORY_ENDINGS[id].description.length > 20);
  }
});

test('Kapitelkarten dauern 2 bis 4 Sekunden, Radio-Texte vorhanden', () => {
  const cards = STORY_CHAPTERS.flatMap((chapter) => chapter.beats).filter((beat) => beat.kind === 'chapterCard');
  assert.equal(cards.length, 3);
  for (const card of cards) {
    if (card.kind !== 'chapterCard') continue;
    assert.ok(card.durationSec >= 2 && card.durationSec <= 4, `Dauer ${card.durationSec} außerhalb 2–4 s`);
    assert.ok(card.title.length > 0);
  }
  const radioBeats = STORY_CHAPTERS.flatMap((chapter) => chapter.beats).filter((beat) => beat.kind === 'radio');
  assert.ok(radioBeats.length >= 3, 'Radio-Texte fehlen');
  for (const beat of radioBeats) {
    if (beat.kind !== 'radio') continue;
    assert.ok(beat.channel.length > 0);
    assert.ok(beat.lines.length > 0);
    assert.ok(beat.lines.every((line) => line.length > 0));
  }
});

test('Jedes Kapitel hat 2 bis 3 Kamerabewegungen', () => {
  for (const chapter of STORY_CHAPTERS) {
    const moves = chapter.beats.filter(
      (beat) => 'camera' in beat && beat.camera !== undefined,
    );
    assert.ok(
      moves.length >= 2 && moves.length <= 3,
      `Kapitel ${chapter.number} hat ${moves.length} Kamerabewegungen (erlaubt 2–3)`,
    );
    for (const beat of moves) {
      const move = 'camera' in beat ? beat.camera : undefined;
      assert.ok(move);
      if (!move) continue;
      assert.ok(move.durationSec > 0);
      assert.ok(move.id.length > 0);
    }
  }
});

test('Beat-IDs sind eindeutig und Dialoge haben Text', () => {
  const ids = new Set<string>();
  for (const chapter of STORY_CHAPTERS) {
    for (const beat of chapter.beats) {
      assert.ok(!ids.has(beat.id), `Doppelte Beat-ID ${beat.id}`);
      ids.add(beat.id);
      if (beat.kind === 'dialogue' || beat.kind === 'radio') {
        assert.ok(beat.lines.length > 0);
        assert.ok(beat.lines.every((line) => line.trim().length > 0));
      }
      if (beat.kind === 'mission') {
        assert.ok(beat.briefing.length > 10);
      }
    }
  }
});

