import assert from 'node:assert/strict';
import test from 'node:test';
import { getSeasonalEventSnapshot, getWeeklyRotation } from './eventEngine';

test('season engine activates winter dates and counts down to local New Year end', () => {
  const winter = getSeasonalEventSnapshot(new Date(2026, 11, 15, 12, 0, 0));
  assert.equal(winter.winterActive, true);
  assert.equal(winter.newYearCountdown.expired, false);

  const newYearEve = getSeasonalEventSnapshot(new Date(2026, 11, 31, 23, 59, 58));
  assert.equal(newYearEve.newYearCountdown.seconds, 1);
  const expired = getSeasonalEventSnapshot(new Date(2026, 11, 31, 23, 59, 59));
  assert.equal(expired.newYearCountdown.expired, true);
});

test('weekly shop and quest rotations are stable within the week and change by week', () => {
  const monday = getWeeklyRotation(new Date('2026-01-05T00:00:00.000Z'));
  const sunday = getWeeklyRotation(new Date('2026-01-11T23:59:59.000Z'));
  const nextMonday = getWeeklyRotation(new Date('2026-01-12T00:00:00.000Z'));
  assert.equal(monday.weekId, sunday.weekId);
  assert.notEqual(monday.quest.id, nextMonday.quest.id);
  assert.notDeepEqual(monday.skinIds, nextMonday.skinIds);
});
