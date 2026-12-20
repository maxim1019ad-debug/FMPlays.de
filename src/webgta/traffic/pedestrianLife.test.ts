import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TRANSIT_STOPS,
  accidentReaction,
  activityForPhase,
  crimeReaction,
  dayLifeInfo,
  dayPhaseFor,
  groupComposition,
  groupPauseCooldown,
  groupStopDuration,
  honkStartles,
  nearestTransitStop,
  pedestrianLimitFor,
  pickGroupKind,
} from './pedestrianLife';

test('Tagesablauf: Arbeit morgens, Imbiss mittags, Kneipe abends, wenig + Betrunkene nachts', () => {
  assert.equal(dayPhaseFor(8), 'morning');
  assert.equal(dayPhaseFor(12.5), 'midday');
  assert.equal(dayPhaseFor(19), 'evening');
  assert.equal(dayPhaseFor(2), 'night');
  assert.equal(dayPhaseFor(23.5), 'night');

  assert.equal(activityForPhase('morning'), 'work');
  assert.equal(activityForPhase('midday'), 'midday');
  assert.equal(activityForPhase('evening'), 'evening');
  assert.equal(activityForPhase('night'), 'night');
  assert.equal(activityForPhase('evening', 'jogger'), 'stroll');

  const night = dayLifeInfo(2);
  const midday = dayLifeInfo(12.5);
  assert.ok(night.densityMul < midday.densityMul * 0.6, 'nachts müssen deutlich weniger Leute unterwegs sein');
  assert.ok(night.drunkChance > midday.drunkChance * 5, 'nachts mehr Betrunkene');
  assert.ok(pedestrianLimitFor(40, 2) < pedestrianLimitFor(40, 12.5));
  assert.ok(dayLifeInfo(8).commuterChance > dayLifeInfo(12.5).commuterChance, 'morgens mehr Pendler');
  assert.ok(dayLifeInfo(19).commuterChance > dayLifeInfo(12.5).commuterChance, 'abends mehr Pendler');
});

test('Gruppen: Paare, Freunde, Familien mit Kinderwagen, Hund, Jogger, Radfahrer', () => {
  assert.equal(groupComposition('single').adults, 1);
  assert.equal(groupComposition('couple').adults, 2);
  assert.equal(groupComposition('friends').adults, 3);
  const family = groupComposition('family');
  assert.equal(family.adults, 2);
  assert.equal(family.child, true);
  assert.equal(family.stroller, true);
  assert.equal(groupComposition('dog').dog, true);
  assert.ok(groupComposition('jogger').speedMul > 1.7);
  assert.ok(groupComposition('cyclist').speedMul > 2.5);
  assert.equal(groupComposition('cyclist').bike, true);

  // Alle Arten kommen über einen Bereich von Rollwerten vor.
  const seen = new Set<string>();
  for (let i = 0; i < 100; i += 1) seen.add(pickGroupKind(i / 100, 'midday'));
  for (const kind of ['single', 'couple', 'friends', 'family', 'dog', 'jogger', 'cyclist']) {
    assert.ok(seen.has(kind), `Gruppenart fehlt: ${kind}`);
  }
  // Nachts dominieren Einzelgänger/Paare.
  const nightSingles = [0.05, 0.2, 0.4].every((r) => pickGroupKind(r, 'night') === 'single' || pickGroupKind(r, 'night') === 'couple');
  assert.equal(nightSingles, true);
});

test('Plausch-Dauer und Pause sind begrenzt und deterministisch', () => {
  assert.equal(groupStopDuration(0), 4);
  assert.equal(groupStopDuration(1), 9);
  assert.ok(groupPauseCooldown(0) >= 8);
  assert.ok(groupPauseCooldown(1) <= 24);
});

test('Reaktionen: Hupe erschreckt, Unfall löst Flucht/Schaulustige/Filmen aus, Zeugen rufen Polizei', () => {
  assert.equal(honkStartles(3), true);
  assert.equal(honkStartles(40), false);

  assert.equal(accidentReaction(5, 0.99), 'flee', 'direkt am Unfall fliehen');
  assert.equal(accidentReaction(20, 0.1), 'flee');
  assert.equal(accidentReaction(20, 0.5), 'film');
  assert.equal(accidentReaction(20, 0.75), 'gawk');
  assert.equal(accidentReaction(20, 0.95), 'none');
  assert.equal(accidentReaction(60, 0.5), 'none');

  assert.equal(crimeReaction(5, 0.99), 'flee');
  assert.equal(crimeReaction(18, 0.2), 'call');
  assert.equal(crimeReaction(18, 0.6), 'flee');
  assert.equal(crimeReaction(18, 0.95), 'none');
  assert.equal(crimeReaction(80, 0.1), 'none');
});

test('Haltestellen: Busse und U-Bahn-Stationen sind auffindbar', () => {
  assert.ok(TRANSIT_STOPS.some((s) => s.kind === 'bus'));
  assert.ok(TRANSIT_STOPS.some((s) => s.kind === 'train'));
  const stop = nearestTransitStop(0, -120, 20);
  assert.ok(stop !== null);
  assert.equal(stop!.kind, 'bus');
  assert.equal(nearestTransitStop(0, 5000, 50), null);
});
