import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUSTED_BASE_SEC,
  VENT_CRAWL_SPEED,
  VENT_TUNNEL_LENGTH,
  advanceVentCrawl,
  beginEscape,
  bustedDurationSec,
  formatPrisonTimer,
  openVentShaft,
  prisonBribeCost,
  prisonFine,
  prisonSentenceSec,
  startPrison,
  startVentCrawl,
  tickPrison,
  type PrisonState,
} from './justice.ts';

test('Busted-Dauer hängt von Sternen und Situation ab', () => {
  const base = bustedDurationSec({ level: 1, armed: false, resisted: false, inVehicle: false });
  assert.equal(base, BUSTED_BASE_SEC);
  const armed = bustedDurationSec({ level: 1, armed: true, resisted: false, inVehicle: false });
  assert.ok(armed > base, 'Waffe in der Hand verlängert');
  const resisted = bustedDurationSec({ level: 1, armed: false, resisted: true, inVehicle: false });
  assert.ok(resisted > base, 'Widerstand verlängert');
  const car = bustedDurationSec({ level: 1, armed: false, resisted: false, inVehicle: true });
  assert.ok(car > base, 'im Auto dauert es länger');
  const high = bustedDurationSec({ level: 5, armed: false, resisted: false, inVehicle: false });
  assert.ok(high > base, 'ab 3 Sternen dauert es länger');
});

test('Gefängnis: Strafe, Timer und Freilassung nach Verbüßen', () => {
  assert.equal(prisonSentenceSec(1), 20);
  assert.equal(prisonSentenceSec(5), 52);
  assert.ok(prisonFine(5) > prisonFine(1));
  assert.ok(prisonBribeCost(3) >= 100);

  let prison = startPrison(2);
  assert.equal(prison.active, true);
  assert.equal(prison.phase, 'scene');
  assert.equal(prison.fine, prisonFine(2));

  // Ausbruch ist während der Szene noch nicht möglich.
  const early = beginEscape(prison, 'vent', 9999);
  assert.equal(early.ok, false);

  // Szene läuft ab → Zelle.
  let event = null;
  for (let i = 0; i < 20; i += 1) {
    const result = tickPrison(prison, 0.2);
    prison = result.state;
    if (result.event) event = result.event;
  }
  assert.equal(event, 'sceneDone');
  assert.equal(prison.phase, 'cell');

  // Timer läuft herunter → Türen öffnen sich (Strafe verbüßt), aber kein Auto-Entkommen:
  // der Spieler ist erst frei, wenn er selbst hinausgeht (release im PrisonSystem).
  let released: string | null = null;
  for (let i = 0; i < 400 && !released; i += 1) {
    const result = tickPrison(prison, 0.25);
    prison = result.state;
    if (result.event) released = result.event;
  }
  assert.equal(released, 'releasedServed');
  assert.equal(prison.active, true);
  assert.equal(prison.remainingSec, 0);
  assert.equal(prison.cellDoorOpen, true);
  assert.equal(prison.exitOpen, true);
  // Danach ändert der Timer nichts mehr.
  const after = tickPrison(prison, 1);
  assert.equal(after.event, null);
  assert.equal(after.state.active, true);
});

test('Gefängnis: Ausbruch durch den Lüftungsschacht ist selbst spielbar (kein Auto-Escape)', () => {
  let prison = startPrison(4);
  for (let i = 0; i < 20; i += 1) prison = tickPrison(prison, 0.2).state;
  assert.equal(prison.phase, 'cell');

  // Schacht ist noch zu → Kriechen nicht möglich.
  const earlyCrawl = startVentCrawl(prison);
  assert.equal(earlyCrawl.ok, false);

  // Spieler öffnet den Schacht selbst.
  const opened = openVentShaft(prison);
  assert.equal(opened.ok, true);
  prison = opened.state;
  assert.equal(prison.ventOpen, true);

  // Dann kriecht er selbst los.
  const started = beginEscape(prison, 'vent', 0);
  assert.equal(started.ok, true);
  assert.equal(started.cost, 0);
  prison = started.state;
  assert.equal(prison.escape?.method, 'vent');

  // Während des Kriechens läuft der Haft-Timer nicht weiter und nichts passiert von allein.
  const before = prison.remainingSec;
  for (let i = 0; i < 40; i += 1) {
    const result = tickPrison(prison, 0.25);
    prison = result.state;
    assert.equal(result.event, null);
  }
  assert.equal(prison.remainingSec, before);
  assert.equal(prison.active, true);
  assert.equal(prison.escape?.progressSec, 0);

  // Spieler bewegt sich Meter für Meter vorwärts; erst am Ende ist er im Flur (noch nicht frei).
  let escaped: string | null = null;
  let guard = 0;
  while (!escaped && guard < 200) {
    const result = advanceVentCrawl(prison, VENT_CRAWL_SPEED * 0.25);
    prison = result.state;
    escaped = result.event;
    guard += 1;
  }
  assert.equal(escaped, 'escapedVent');
  assert.equal(prison.active, true, 'Im Flur noch nicht frei – muss selbst hinauslaufen');
  assert.equal(prison.escape, null);
  assert.ok(VENT_TUNNEL_LENGTH > 5);
});

test('Gefängnis: Wächter bestechen kostet Geld und öffnet Türen (Freilassung erst beim Hinausgehen)', () => {
  let prison: PrisonState = startPrison(3);
  for (let i = 0; i < 20; i += 1) prison = tickPrison(prison, 0.2).state;
  const cost = prison.bribeCost;
  const poor = beginEscape(prison, 'bribe', cost - 1);
  assert.equal(poor.ok, false);
  assert.equal(poor.state.active, true);
  const paid = beginEscape(prison, 'bribe', cost + 50);
  assert.equal(paid.ok, true);
  assert.equal(paid.event, 'releasedBribe');
  assert.equal(paid.cost, cost);
  assert.equal(paid.state.bribePaid, true);
  assert.equal(paid.state.cellDoorOpen, true);
  assert.equal(paid.state.exitOpen, true);
  assert.equal(paid.state.active, true, 'Spieler läuft selbst hinaus');
  // Timer steht nach bezahlter Bestechung.
  const before = paid.state.remainingSec;
  const ticked = tickPrison(paid.state, 1);
  assert.equal(ticked.state.remainingSec, before);
});

test('Timer-Formatierung', () => {
  assert.equal(formatPrisonTimer(0), '00:00');
  assert.equal(formatPrisonTimer(65), '01:05');
  assert.equal(formatPrisonTimer(-3), '00:00');
});
