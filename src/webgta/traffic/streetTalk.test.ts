import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStreetTalk, makeStreetSpeaker, type StreetTalkContext } from './streetTalk';

function ctx(over: Partial<StreetTalkContext> = {}): StreetTalkContext {
  return {
    pedId: 'ped-1',
    x: -160,
    z: -160,
    hours: 8,
    kind: 'single',
    drunk: false,
    lookIndex: 0,
    ...over,
  };
}

test('Gespräch: Begrüßung und Antworten passen zu Tageszeit und Ort', () => {
  const morning = buildStreetTalk(ctx({ hours: 8 }));
  const night = buildStreetTalk(ctx({ hours: 2 }));
  const evening = buildStreetTalk(ctx({ hours: 19 }));
  assert.equal(morning.speaker.district, 'Neon Heights');
  assert.notEqual(morning.nodes.start!.text, night.nodes.start!.text);
  assert.ok(evening.nodes.start!.text.length > 5);
  assert.ok(morning.nodes.smalltalk!.text.length > 5);

  // Tageszeit-Antworten unterscheiden sich (morgens Arbeit vs. mittags Imbiss/Café).
  const midday = buildStreetTalk(ctx({ hours: 12, pedId: 'ped-1' }));
  assert.notEqual(morning.nodes.smalltalk!.text, midday.nodes.smalltalk!.text);
});

test('Gespräch: manche Leute haben Tipps, manche kennen Gerüchte über Hehler und Rennen', () => {
  let tipCount = 0;
  let rumorFence = 0;
  let rumorRace = 0;
  const seenRumorTexts: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    const talk = buildStreetTalk(ctx({ pedId: `ped-${i}`, hours: 18 }));
    if (talk.hasTip) {
      tipCount += 1;
      assert.ok(talk.nodes.tip, 'Tipp-Knoten fehlt');
      assert.ok(talk.nodes.start!.options.some((o) => o.next === 'tip'));
    }
    if (talk.knowsRumor) {
      assert.ok(talk.nodes.rumor, 'Gerücht-Knoten fehlt');
      const text = talk.nodes.rumor!.text;
      seenRumorTexts.push(text);
      if (talk.rumorKind === 'fence') rumorFence += 1;
      else rumorRace += 1;
    }
    // Jede Option zeigt auf einen vorhandenen Knoten.
    for (const node of Object.values(talk.nodes)) {
      for (const option of node.options) {
        assert.ok(talk.nodes[option.next], `ungültiger Knoten ${option.next}`);
      }
    }
    // Jedes Gespräch hat genau einen Beenden-Knoten ohne Optionen.
    assert.equal(talk.nodes.bye!.options.length, 0);
  }
  assert.ok(tipCount > 5, 'zu wenige Tipps');
  assert.ok(rumorFence > 0, 'kein Hehler-Gerücht');
  assert.ok(rumorRace > 0, 'kein Renn-Gerücht');
  assert.ok(seenRumorTexts.some((t) => /Hehler/i.test(t) || /Hafenkai|Eisenkai/i.test(t)));
  assert.ok(seenRumorTexts.some((t) => /Rennen|Rennfahrer/i.test(t)));
});

test('Gespräch: Sprecherdaten ohne Spielstand und Betrunkene werden angekündigt', () => {
  const speaker = makeStreetSpeaker(ctx({ hours: 2, drunk: true, kind: 'couple' }));
  assert.ok(speaker.id.startsWith('street-'));
  assert.ok(/angeheitert/i.test(speaker.role));
  assert.ok(speaker.dialogue.nodes.start);
  // Gleicher Fußgänger am gleichen Ort liefert gleiches Gespräch (deterministisch).
  const a = buildStreetTalk(ctx({ pedId: 'ped-x' }));
  const b = buildStreetTalk(ctx({ pedId: 'ped-x' }));
  assert.equal(a.speaker.name, b.speaker.name);
  assert.equal(a.nodes.start!.text, b.nodes.start!.text);
});
