import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STORY_CHAPTERS,
  STORY_ENDINGS,
  STORY_ENDING_ORDER,
  getChapterSummaryBeats,
  getDecisionBeats,
  getMissionBeats,
  getRewardBeats,
  getStoryMissionBeats,
} from './storyData.ts';
import { STORY_MISSION_DEFS, STORY_MISSION_ORDER, getStoryMissionsForChapter } from './missions/storyMissionsData.ts';

test('Story hat 8 Kapitel mit den geforderten Titeln und Missionen', () => {
  assert.equal(STORY_CHAPTERS.length, 8);
  assert.deepEqual(
    STORY_CHAPTERS.map((chapter) => chapter.title),
    [
      'Ankunft in Neon Bay',
      'Offene Rechnungen',
      'Letzte Runde',
      'Kronen und Kugeln',
      'Neon Strip',
      'Finale Lindenpark',
      'Stille Beute',
      'Showdown an der Wache',
    ],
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
  assert.deepEqual(
    STORY_CHAPTERS.map((chapter) => chapter.number),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
});

test('Kapitel 4-8 haben 22 Story-Missionen (6/6/5/3/2) und alle sind als Beat eingebunden', () => {
  assert.equal(STORY_MISSION_ORDER.length, 22);
  assert.ok(STORY_MISSION_ORDER.length >= 20 && STORY_MISSION_ORDER.length <= 24);
  assert.equal(getStoryMissionsForChapter(4).length, 6);
  assert.equal(getStoryMissionsForChapter(5).length, 6);
  assert.equal(getStoryMissionsForChapter(6).length, 5);
  assert.equal(getStoryMissionsForChapter(7).length, 3);
  assert.equal(getStoryMissionsForChapter(8).length, 2);
  const beats = getStoryMissionBeats();
  assert.equal(beats.length, 22);
  assert.deepEqual(
    beats.map((beat) => beat.missionId),
    [...STORY_MISSION_ORDER],
  );
  for (const id of STORY_MISSION_ORDER) {
    const def = STORY_MISSION_DEFS[id];
    assert.equal(def.id, id);
    assert.ok(def.title.length > 2);
    assert.ok(def.briefing.length > 20);
    assert.ok(def.steps.length >= 1);
    assert.ok(def.reward.cash > 0);
    assert.ok(def.timeLimitSec > 30);
  }
  // Jede Story-Mission hat einen Belohnungs-Beat und jedes Kapitel 4-6 einen Abschluss.
  const rewards = getRewardBeats();
  assert.ok(rewards.length >= 15);
  assert.equal(getChapterSummaryBeats().length, 6); // Kapitel 3-8
});

test('Kapitel 4 spielt in der Altstadt, Kapitel 5 am Neon Strip, Kapitel 6 in Lindenpark/Kronenturm/Lagune', () => {
  const ch4 = STORY_CHAPTERS[3]!;
  const ch5 = STORY_CHAPTERS[4]!;
  const ch6 = STORY_CHAPTERS[5]!;
  const text4 = JSON.stringify(ch4);
  const text5 = JSON.stringify(ch5);
  const text6 = JSON.stringify(ch6);
  assert.ok(text4.includes('Altstadt'));
  assert.ok(text4.includes('Marktplatz'));
  assert.ok(text4.includes('Schrotflinte'));
  assert.ok(text4.includes('Motorrad'));
  assert.ok(text5.includes('Casino'));
  assert.ok(text5.includes('Neon Strip'));
  assert.ok(text5.includes('Vince'));
  assert.ok(text6.includes('Lindenpark') || text6.includes('Lindenstadion'));
  assert.ok(text6.includes('Kronenturm'));
  assert.ok(text6.includes('Heli'));
  assert.ok(text6.includes('Lagune'));
});

test('Kapitel 1 hat Kontakt Mara und die Mission Nachtkurier', () => {
  const chapter1 = STORY_CHAPTERS[0]!;
  const speakers = chapter1.beats
    .filter((beat) => beat.kind === 'dialogue' || beat.kind === 'radio')
    .map((beat) => (beat.kind === 'dialogue' || beat.kind === 'radio' ? beat.speaker : ''));
  assert.ok(speakers.includes('Mara'));
  assert.ok(chapter1.beats.some((beat) => beat.kind === 'mission' && beat.missionId === 'delivery'));
});

test('Entscheidungen: Kalle, Finale (Kapitel 3) sowie Anklage, Verrat, Finale6 (in Missionen)', () => {
  const decisions = getDecisionBeats();
  assert.equal(decisions.length, 2);
  assert.deepEqual(decisions.map((beat) => beat.decisionId), ['kalle', 'finale']);
  const kalle = decisions[0]!;
  assert.deepEqual(kalle.options.map((option) => option.id), ['decken', 'verpfeifen']);
  const finale = decisions[1]!;
  assert.deepEqual(finale.options.map((option) => option.id), ['aussage', 'krone', 'flucht']);
  for (const beat of decisions) {
    for (const option of beat.options) {
      assert.ok(option.label.length >= 3);
    }
  }
  // Mission-Entscheidungen haben 2-3 Optionen mit Folgen.
  const missionDecisions = STORY_MISSION_ORDER.flatMap((id) =>
    STORY_MISSION_DEFS[id].steps.filter((step) => step.kind === 'decision'),
  );
  assert.ok(missionDecisions.length >= 3);
  for (const step of missionDecisions) {
    const options = step.decision?.options ?? [];
    assert.ok(options.length >= 2 && options.length <= 3, `${step.decision?.key} hat ${options.length} Optionen`);
    for (const option of options) {
      assert.ok(option.label.length >= 3);
      assert.ok(option.consequence.length > 10);
    }
  }
  assert.deepEqual(
    missionDecisions.map((step) => step.decision?.key),
    ['anklage', 'verrat', 'finale6', 'finale8'],
  );
});

test('Enden: Kronenwaechter, Neon-Koenig, Kronzeuge, Lagunenlegende, Nachtfalter', () => {
  assert.deepEqual(STORY_ENDING_ORDER, [
    'kronenwaechter',
    'neon-koenig',
    'kronzeuge',
    'lagunenlegende',
    'nachtfalter',
  ]);
  assert.equal(STORY_ENDINGS.kronenwaechter.title, 'Kronenwaechter');
  assert.equal(STORY_ENDINGS['neon-koenig'].title, 'Neon-Koenig');
  assert.equal(STORY_ENDINGS.kronzeuge.title, 'Kronzeuge');
  assert.equal(STORY_ENDINGS.lagunenlegende.title, 'Lagunenlegende');
  assert.equal(STORY_ENDINGS.nachtfalter.title, 'Nachtfalter');
  for (const id of STORY_ENDING_ORDER) {
    assert.equal(STORY_ENDINGS[id].id, id);
    assert.ok(STORY_ENDINGS[id].description.length > 20);
  }
});

test('Kapitelkarten dauern 2 bis 4 Sekunden, Radio-Texte vorhanden', () => {
  const cards = STORY_CHAPTERS.flatMap((chapter) => chapter.beats).filter((beat) => beat.kind === 'chapterCard');
  assert.equal(cards.length, 8);
  for (const card of cards) {
    if (card.kind !== 'chapterCard') continue;
    assert.ok(card.durationSec >= 2 && card.durationSec <= 4, `Dauer ${card.durationSec} außerhalb 2–4 s`);
    assert.ok(card.title.length > 0);
  }
  const radioBeats = STORY_CHAPTERS.flatMap((chapter) => chapter.beats).filter((beat) => beat.kind === 'radio');
  assert.ok(radioBeats.length >= 6, 'Radio-Texte fehlen');
  for (const beat of radioBeats) {
    if (beat.kind !== 'radio') continue;
    assert.ok(beat.channel.length > 0);
    assert.ok(beat.lines.length > 0);
    assert.ok(beat.lines.every((line) => line.length > 0));
  }
});

test('Jedes Kapitel hat 2 bis 4 Kamerabewegungen', () => {
  for (const chapter of STORY_CHAPTERS) {
    const moves = chapter.beats.filter((beat) => 'camera' in beat && beat.camera !== undefined);
    assert.ok(
      moves.length >= 2 && moves.length <= 4,
      `Kapitel ${chapter.number} hat ${moves.length} Kamerabewegungen (erlaubt 2–4)`,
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
      if (beat.kind === 'mission' || beat.kind === 'storyMission') {
        assert.ok(beat.briefing.length > 10);
      }
    }
  }
});

test('Kapitel 7 hat Verfolgungsjagd und stillen Einbruch, Kapitel 8 Showdown mit Fahndung und Entscheidung', () => {
  const ch7 = STORY_CHAPTERS[6]!;
  const ch8 = STORY_CHAPTERS[7]!;
  assert.equal(ch7.number, 7);
  assert.equal(ch8.number, 8);
  const steps7 = STORY_MISSION_ORDER.filter((id) => STORY_MISSION_DEFS[id].chapter === 7).flatMap(
    (id) => STORY_MISSION_DEFS[id].steps,
  );
  assert.ok(steps7.some((step) => step.kind === 'chase' && step.chase && step.mode === 'car'), 'Verfolgungsjagd fehlt');
  assert.ok(
    steps7.some((step) => step.kind === 'stealth' && (step.maxWanted ?? 0) === 0),
    'Stiller Einbruch (stealth) fehlt',
  );
  assert.ok(
    STORY_MISSION_ORDER.filter((id) => STORY_MISSION_DEFS[id].chapter === 7).some((id) =>
      STORY_MISSION_DEFS[id].steps.some((step) => step.kind === 'interact'),
    ),
    'Interact im Einbruch fehlt',
  );
  const steps8 = STORY_MISSION_ORDER.filter((id) => STORY_MISSION_DEFS[id].chapter === 8).flatMap(
    (id) => STORY_MISSION_DEFS[id].steps,
  );
  assert.ok(
    steps8.some((step) => step.kind === 'escape' && (step.heat ?? 0) >= 40),
    'Fahndung (escape mit heat) fehlt',
  );
  assert.ok(steps8.some((step) => step.kind === 'shoot'), 'Showdown (shoot) fehlt');
  const finale8 = steps8.find((step) => step.kind === 'decision' && step.decision?.key === 'finale8');
  assert.ok(finale8, 'Entscheidung finale8 fehlt');
  assert.equal(finale8!.decision!.options.length, 3);
  assert.ok(ch7.beats.some((beat) => beat.kind === 'radio' && beat.lines.length > 0));
  assert.ok(ch8.beats.some((beat) => beat.kind === 'radio' && beat.lines.length > 0));
  assert.equal(ch8.beats[ch8.beats.length - 1]!.kind, 'ending');
  assert.equal(STORY_CHAPTERS.flatMap((chapter) => chapter.beats).filter((beat) => beat.kind === 'ending').length, 1);
});
