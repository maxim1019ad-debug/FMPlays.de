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

test('Story hat 12 Kapitel mit den geforderten Titeln und Missionen', () => {
  assert.equal(STORY_CHAPTERS.length, 12);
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
      'Stille Nacht',
      'Das letzte Spiel',
      'Neues Eisenkai',
      'Finale Industriegebiet Ost',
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
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  );
});

test('Kapitel 4-12 haben 28 Story-Missionen (6/6/5/3/2/2/3/1) und alle sind als Beat eingebunden', () => {
  assert.equal(STORY_MISSION_ORDER.length, 28);
  assert.equal(getStoryMissionsForChapter(4).length, 6);
  assert.equal(getStoryMissionsForChapter(5).length, 6);
  assert.equal(getStoryMissionsForChapter(6).length, 5);
  assert.equal(getStoryMissionsForChapter(7).length, 3);
  assert.equal(getStoryMissionsForChapter(8).length, 2);
  assert.equal(getStoryMissionsForChapter(9).length, 0);
  assert.equal(getStoryMissionsForChapter(10).length, 2);
  assert.equal(getStoryMissionsForChapter(11).length, 3);
  assert.equal(getStoryMissionsForChapter(12).length, 1);
  const beats = getStoryMissionBeats();
  assert.equal(beats.length, 28);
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
  assert.equal(getChapterSummaryBeats().length, 10); // Kapitel 3-12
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

test('Entscheidungen: Kalle, Finale (Kapitel 3), Finale10 (Kapitel 10), Finale12 (Kapitel 12) sowie Anklage, Verrat, Finale6, Finale8 (in Missionen)', () => {
  const decisions = getDecisionBeats();
  assert.equal(decisions.length, 4);
  assert.deepEqual(decisions.map((beat) => beat.decisionId), ['kalle', 'finale', 'finale10', 'finale12']);
  const kalle = decisions[0]!;
  assert.deepEqual(kalle.options.map((option) => option.id), ['decken', 'verpfeifen']);
  const finale = decisions[1]!;
  assert.deepEqual(finale.options.map((option) => option.id), ['aussage', 'krone', 'flucht']);
  const finale10 = decisions[2]!;
  assert.deepEqual(finale10.options.map((option) => option.id), ['sauber', 'krone', 'untertauchen']);
  const finale12 = decisions[3]!;
  assert.equal(finale12.decisionId, 'finale12');
  assert.deepEqual(finale12.options.map((option) => option.id), ['geld', 'bleiben']);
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

test('Enden: 5 alte, 3 aus Kapitel 10 und 2 aus Kapitel 12, jedes mit eigener Szene und Effekt', () => {
  assert.deepEqual(STORY_ENDING_ORDER, [
    'kronenwaechter',
    'neon-koenig',
    'kronzeuge',
    'lagunenlegende',
    'nachtfalter',
    'sauber',
    'stadt',
    'untergetaucht',
    'beute',
    'waechter',
  ]);
  assert.equal(STORY_ENDINGS.kronenwaechter.title, 'Kronenwaechter');
  assert.equal(STORY_ENDINGS['neon-koenig'].title, 'Neon-Koenig');
  assert.equal(STORY_ENDINGS.kronzeuge.title, 'Kronzeuge');
  assert.equal(STORY_ENDINGS.lagunenlegende.title, 'Lagunenlegende');
  assert.equal(STORY_ENDINGS.nachtfalter.title, 'Nachtfalter');
  assert.equal(STORY_ENDINGS.sauber.title, 'Sauber raus');
  assert.equal(STORY_ENDINGS.stadt.title, 'Die Stadt gehört dir');
  assert.equal(STORY_ENDINGS.untergetaucht.title, 'Untergetaucht');
  for (const id of STORY_ENDING_ORDER) {
    assert.equal(STORY_ENDINGS[id].id, id);
    assert.ok(STORY_ENDINGS[id].description.length > 20);
    assert.ok(STORY_ENDINGS[id].scene.length >= 2, `${id}: Abschluss-Szene fehlt`);
    assert.ok(STORY_ENDINGS[id].effectText.length > 10, `${id}: Effekttext fehlt`);
  }
  // Die drei Enden aus Kapitel 10 unterscheiden sich in Szene und Effekt.
  const newEndings = ['sauber', 'stadt', 'untergetaucht'] as const;
  assert.equal(new Set(newEndings.map((id) => STORY_ENDINGS[id].scene.join('|'))).size, 3);
  assert.equal(new Set(newEndings.map((id) => STORY_ENDINGS[id].effectText)).size, 3);
  // Kapitel 12: zwei Ausgänge mit eigener Schlusssequenz und eigenem Epilog.
  assert.equal(STORY_ENDINGS.beute.title, 'Beute und raus');
  assert.equal(STORY_ENDINGS.waechter.title, 'Wächter der Stadt');
  assert.ok((STORY_ENDINGS.beute.epilogue ?? '').length > 40);
  assert.ok((STORY_ENDINGS.waechter.epilogue ?? '').length > 40);
  assert.notEqual(STORY_ENDINGS.beute.epilogue, STORY_ENDINGS.waechter.epilogue);
  assert.notEqual(STORY_ENDINGS.beute.scene.join('|'), STORY_ENDINGS.waechter.scene.join('|'));
  assert.notEqual(STORY_ENDINGS.beute.effectText, STORY_ENDINGS.waechter.effectText);
});

test('Kapitelkarten dauern 2 bis 4 Sekunden, Radio-Texte vorhanden', () => {
  const cards = STORY_CHAPTERS.flatMap((chapter) => chapter.beats).filter((beat) => beat.kind === 'chapterCard');
  assert.equal(cards.length, 12);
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
  assert.notEqual(ch8.beats[ch8.beats.length - 1]!.kind, 'ending');
  const ch10 = STORY_CHAPTERS[9]!;
  assert.equal(ch10.beats[ch10.beats.length - 1]!.kind, 'ending');
  assert.equal(STORY_CHAPTERS.flatMap((chapter) => chapter.beats).filter((beat) => beat.kind === 'ending').length, 2);
});

test('Kapitel 9 ist stiller Auftakt mit Reaktionen auf stellen/deal/flucht', () => {
  const ch9 = STORY_CHAPTERS[8]!;
  assert.equal(ch9.number, 9);
  assert.equal(ch9.beats.some((beat) => beat.kind === 'storyMission'), false, 'Kapitel 9 hat keine Mission');
  const reactions = ch9.beats.filter((beat) => beat.kind === 'dialogue' || beat.kind === 'radio');
  assert.ok(reactions.length >= 3, 'mehrere Figuren reagieren');
  for (const beat of reactions) {
    if (beat.kind !== 'dialogue' && beat.kind !== 'radio') continue;
    assert.ok(beat.variants, `${beat.id}: Varianten fehlen`);
    for (const choice of ['stellen', 'deal', 'flucht'] as const) {
      const lines = beat.variants?.[choice];
      assert.ok(lines && lines.length > 0, `${beat.id}: Variante ${choice} fehlt`);
    }
    // Die drei Varianten sind wirklich unterschiedlich.
    const joined = (['stellen', 'deal', 'flucht'] as const).map((c) => beat.variants?.[c]?.join('|') ?? '');
    assert.equal(new Set(joined).size, 3, `${beat.id}: Varianten nicht unterschiedlich`);
  }
});

test('Kapitel 10 ist das Finale: mehrere Phasen, alle Figuren, Funk, Kamera, drei Enden', () => {
  const ch10 = STORY_CHAPTERS[9]!;
  assert.equal(ch10.number, 10);
  const missions = getStoryMissionsForChapter(10);
  assert.equal(missions.length, 2);
  assert.deepEqual(missions.map((m) => m.id), ['ch10-vorbereitung', 'ch10-durchfuehrung']);
  const finale = STORY_MISSION_DEFS['ch10-durchfuehrung'];
  const kinds = new Set(finale.steps.map((s) => s.kind));
  for (const kind of ['reach', 'interact', 'shoot', 'escape'] as const) {
    assert.ok(kinds.has(kind), `Finale-Phase ${kind} fehlt`);
  }
  assert.ok(finale.steps.length >= 5, 'Finale braucht mehrere Phasen');
  const text = JSON.stringify(ch10);
  for (const name of ['Mara', 'Ida', 'Kalle', 'Vince']) assert.ok(text.includes(name), `${name} kommt in Kapitel 10 vor`);
  const radioBeats = ch10.beats.filter((beat) => beat.kind === 'radio');
  assert.ok(radioBeats.length >= 3, 'Funkdialog mit Untertitel fehlt');
  const cameraBeats = ch10.beats.filter((beat) => 'camera' in beat && beat.camera !== undefined);
  assert.ok(cameraBeats.length >= 2, 'Kamerafahrten fehlen');
  const decisionBeat = ch10.beats.find((beat) => beat.kind === 'decision');
  assert.ok(decisionBeat && decisionBeat.kind === 'decision');
  if (decisionBeat && decisionBeat.kind === 'decision') {
    assert.equal(decisionBeat.decisionId, 'finale10');
    assert.deepEqual(decisionBeat.options.map((o) => o.id), ['sauber', 'krone', 'untertauchen']);
  }
  assert.equal(missionKindsIncludeDecision(), false, 'Endentscheidung ist ein Kapitel-Beat, keine Mission');
});

function missionKindsIncludeDecision(): boolean {
  return getStoryMissionsForChapter(10).some((m) => m.steps.some((s) => s.kind === 'decision'));
}

test('Kapitel 11: neuer Besitzer von Eisenkai, drei Missionen (Auto-Verfolgung, Büroeinbruch, Gespräch mit altem Bekannten)', () => {
  const ch11 = STORY_CHAPTERS[10]!;
  assert.equal(ch11.number, 11);
  const missions = getStoryMissionsForChapter(11);
  assert.equal(missions.length, 3);
  assert.deepEqual(missions.map((m) => m.id), ['ch11-verfolgung', 'ch11-einbruch', 'ch11-gespraech']);
  const steps11 = missions.flatMap((m) => m.steps);
  assert.ok(
    steps11.some((step) => step.kind === 'chase' && step.mode === 'car'),
    'Auto-Verfolgung fehlt',
  );
  const einbruch = STORY_MISSION_DEFS['ch11-einbruch'];
  assert.ok(einbruch.steps.some((step) => step.kind === 'stealth' && (step.maxWanted ?? 0) === 0), 'stiller Einbruch fehlt');
  assert.ok(einbruch.steps.some((step) => step.kind === 'interact' && step.label.toLowerCase().includes('baupl')), 'Büro-Unterlagen fehlen');
  const gespraech = STORY_MISSION_DEFS['ch11-gespraech'];
  assert.ok(gespraech.steps.some((step) => step.kind === 'interact'), 'Gespräch fehlt');
  const text11 = JSON.stringify(ch11) + JSON.stringify(missions);
  assert.ok(text11.includes('Eisenkai'));
  assert.ok(text11.includes('Elias Dorn'));
  // Alte Bekannte tauchen wieder auf, kein neuer großer Namensteppich.
  for (const name of ['Mara', 'Kalle']) assert.ok(text11.includes(name), `${name} fehlt in Kapitel 11`);
  const intro = ch11.beats.find((beat) => beat.id === 'ch11-intro');
  assert.ok(intro && intro.kind === 'dialogue');
  if (intro && intro.kind === 'dialogue') {
    for (const ending of ['sauber', 'krone', 'untertauchen'] as const) {
      const lines = intro.variants?.[ending];
      assert.ok(lines && lines.length > 0, `Einstieg für Ende ${ending} fehlt`);
    }
    const joined = (['sauber', 'krone', 'untertauchen'] as const).map((ending) => intro.variants?.[ending]?.join('|') ?? '');
    assert.equal(new Set(joined).size, 3, 'Einstiegssätze sind nicht unterschiedlich');
  }
});

test('Kapitel 12: Finale Industriegebiet Ost, Konfrontation, zwei Ausgänge mit eigener Schlusssequenz', () => {
  const ch12 = STORY_CHAPTERS[11]!;
  assert.equal(ch12.number, 12);
  assert.equal(ch12.beats[ch12.beats.length - 1]!.kind, 'ending');
  const missions = getStoryMissionsForChapter(12);
  assert.equal(missions.length, 1);
  const finale = STORY_MISSION_DEFS['ch12-konfrontation'];
  assert.ok(finale.steps.some((step) => step.kind === 'shoot'), 'Konfrontation fehlt');
  const text12 = JSON.stringify(ch12) + JSON.stringify(finale);
  assert.ok(text12.includes('Industriegebiet Ost'));
  assert.ok(text12.includes('Dorn'));
  const decisionBeat = ch12.beats.find((beat) => beat.kind === 'decision');
  assert.ok(decisionBeat && decisionBeat.kind === 'decision');
  if (decisionBeat && decisionBeat.kind === 'decision') {
    assert.equal(decisionBeat.decisionId, 'finale12');
    assert.deepEqual(decisionBeat.options.map((option) => option.id), ['geld', 'bleiben']);
  }
  const schluss = ch12.beats.find((beat) => beat.id === 'ch12-schluss');
  assert.ok(schluss && schluss.kind === 'dialogue');
  if (schluss && schluss.kind === 'dialogue') {
    for (const choice of ['geld', 'bleiben'] as const) {
      const lines = schluss.variants?.[choice];
      assert.ok(lines && lines.length > 0, `Schlusssequenz ${choice} fehlt`);
    }
    assert.notEqual(schluss.variants?.geld?.join('|'), schluss.variants?.bleiben?.join('|'));
  }
});
