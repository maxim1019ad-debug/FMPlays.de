import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHEAT_DEFS,
  CHEAT_WINDOW_MS,
  CheatDetector,
  normalizeCheatKey,
  type CheatDef,
} from './cheatCodes.ts';

function typeText(detector: CheatDetector, text: string, startMs: number, stepMs = 100): CheatDef | null {
  let hit: CheatDef | null = null;
  let t = startMs;
  for (const ch of text) {
    const result = detector.feed(ch, t);
    if (result) hit = result;
    t += stepMs;
  }
  return hit;
}

test('Geheimcodes: richtige Sequenz wird erkannt (auch mit Praefix und ohne Abstand)', () => {
  assert.equal(typeText(new CheatDetector(), 'GELD', 0)?.id, 'GELD');
  assert.equal(typeText(new CheatDetector(), 'XGELD', 0)?.id, 'GELD');
  assert.equal(typeText(new CheatDetector(), 'REGEN', 0)?.id, 'REGEN');
  assert.equal(typeText(new CheatDetector(), 'STERNE', 0)?.id, 'STERNE');
  assert.equal(typeText(new CheatDetector(), 'SONNE', 0)?.id, 'SONNE');
  assert.equal(typeText(new CheatDetector(), 'ZEIT', 0)?.id, 'ZEIT');
  assert.equal(typeText(new CheatDetector(), 'REPARATUR', 0)?.id, 'REPARATUR');
  assert.equal(typeText(new CheatDetector(), 'NITRO', 0)?.id, 'NITRO');
  assert.equal(CHEAT_DEFS.length, 7);
});

test('Geheimcodes: falsche Sequenz loest nichts aus', () => {
  const detector = new CheatDetector();
  assert.equal(typeText(detector, 'GELX', 0), null);
  assert.equal(typeText(detector, 'D', 500), null);
  assert.equal(typeText(new CheatDetector(), 'PANZER', 0), null);
  assert.equal(typeText(new CheatDetector(), 'GEL', 0), null);
});

test('Geheimcodes: Zeitfenster von 3 Sekunden wird eingehalten', () => {
  const detector = new CheatDetector();
  // "GE" bei 0/100, dann 3100 ms Pause -> Puffer wird geleert, "LD" reicht nicht.
  assert.equal(detector.feed('G', 0), null);
  assert.equal(detector.feed('E', 100), null);
  const late = detector.feed('L', 100 + CHEAT_WINDOW_MS + 100);
  assert.equal(late, null);
  assert.equal(detector.feed('D', 5000), null);
  // Innerhalb des Fensters funktioniert die Sequenz.
  const fast = new CheatDetector();
  assert.equal(fast.feed('G', 0), null);
  assert.equal(fast.feed('E', 1000), null);
  assert.equal(fast.feed('L', 2500), null);
  assert.equal(fast.feed('D', 3000)?.id, 'GELD');
});

test('Geheimcodes: Gross/Klein egal und Umlaute als AE/OE/UE', () => {
  assert.equal(typeText(new CheatDetector(), 'geld', 0)?.id, 'GELD');
  assert.equal(typeText(new CheatDetector(), 'GeLd', 0)?.id, 'GELD');
  assert.equal(normalizeCheatKey('ä'), 'AE');
  assert.equal(normalizeCheatKey('ö'), 'OE');
  assert.equal(normalizeCheatKey('ü'), 'UE');
  assert.equal(normalizeCheatKey('a'), 'A');
  assert.equal(normalizeCheatKey('1'), '');
});

test('Geheimcodes: P in REPARATUR wird als Codeteil erkannt, sonst nicht', () => {
  const detector = new CheatDetector();
  assert.equal(detector.isLeadingToCheat('p', 0), false);
  assert.equal(detector.feed('R', 0), null);
  assert.equal(detector.isLeadingToCheat('p', 100), false);
  assert.equal(detector.feed('E', 100), null);
  assert.equal(detector.isLeadingToCheat('p', 200), true);
  assert.equal(detector.isLeadingToCheat('x', 200), false);
  assert.equal(typeText(detector, 'PARATUR', 200)?.id, 'REPARATUR');
  // Abgelaufenes Zeitfenster: altes "RE" zaehlt nicht mehr, P darf wieder pausieren.
  const stale = new CheatDetector();
  assert.equal(stale.feed('R', 0), null);
  assert.equal(stale.feed('E', 100), null);
  assert.equal(stale.isLeadingToCheat('p', 100 + CHEAT_WINDOW_MS + 100), false);
  // Blockiert (Pause/Fotomodus): kein Codeteil.
  const blocked = new CheatDetector(() => true);
  assert.equal(blocked.isLeadingToCheat('p', 0), false);
});

test('Geheimcodes: in Pause/Menue/Fotomodus blockiert und Puffer geleert', () => {
  let blocked = false;
  const detector = new CheatDetector(() => blocked);
  assert.equal(detector.feed('G', 0), null);
  assert.equal(detector.feed('E', 100), null);
  blocked = true;
  assert.equal(typeText(detector, 'LD', 200), null);
  assert.equal(detector.current, '');
  blocked = false;
  assert.equal(typeText(detector, 'GELD', 400)?.id, 'GELD');
  // Komplett blockiert (z. B. Pause): nichts wird ausgeloest.
  blocked = true;
  assert.equal(typeText(new CheatDetector(() => blocked), 'GELD', 0), null);
});
