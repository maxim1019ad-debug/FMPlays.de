import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUSTED_BASE_SEC,
  VENT_ESCAPE_SEC,
  beginEscape,
  bustedDurationSec,
  formatPrisonTimer,
  prisonBribeCost,
  prisonFine,
  prisonSentenceSec,
  startPrison,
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

  // Timer läuft herunter → nach Ablauf frei (Strafe verbüßt).
  let released: string | null = null;
  for (let i = 0; i < 400 && !released; i += 1) {
    const result = tickPrison(prison, 0.25);
    prison = result.state;
    if (result.event) released = result.event;
  }
  assert.equal(released, 'releasedServed');
  assert.equal(prison.active, false);
  assert.equal(prison.remainingSec, 0);
});

test('Gefängnis: Ausbruch durch den Lüftungsschacht', () => {
  let prison = startPrison(4);
  for (let i = 0; i < 20; i += 1) prison = tickPrison(prison, 0.2).state;
  assert.equal(prison.phase, 'cell');
  const started = beginEscape(prison, 'vent', 0);
  assert.equal(started.ok, true);
  assert.equal(started.cost, 0);
  prison = started.state;
  assert.equal(prison.escape?.method, 'vent');
  // Während des Ausbruchs läuft der Haft-Timer nicht weiter.
  const before = prison.remainingSec;
  prison = tickPrison(prison, 0.5).state;
  assert.equal(prison.remainingSec, before);

  let escaped: string | null = null;
  for (let i = 0; i < Math.ceil(VENT_ESCAPE_SEC / 0.25) + 4 && !escaped; i += 1) {
    const result = tickPrison(prison, 0.25);
    prison = result.state;
    if (result.event) escaped = result.event;
  }
  assert.equal(escaped, 'escapedVent');
  assert.equal(prison.active, false);
});

test('Gefängnis: Wächter bestechen kostet Geld und ist nur mit genug Bargeld möglich', () => {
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
  assert.equal(paid.state.active, false);
});

test('Timer-Formatierung', () => {
  assert.equal(formatPrisonTimer(0), '00:00');
  assert.equal(formatPrisonTimer(65), '01:05');
  assert.equal(formatPrisonTimer(-3), '00:00');
});
