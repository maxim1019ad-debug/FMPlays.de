import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAdminCommandActions,
  DEFAULT_ADMIN_RUNTIME_CONFIG,
  validateAdminCommandAction,
} from './adminRuntimeConfig';

test('admin allowlist applies persistent runtime and event values', () => {
  const actions = [
    validateAdminCommandAction({ type: 'set-event', event: 'doubleCoins', enabled: true }),
    validateAdminCommandAction({ type: 'set-spawn-rate', value: 1.4 }),
    validateAdminCommandAction({ type: 'set-winter-override', value: 'off' }),
    validateAdminCommandAction({ type: 'set-announcement', value: '  Winter startet!  ' }),
  ];
  const updated = applyAdminCommandActions({ ...DEFAULT_ADMIN_RUNTIME_CONFIG }, actions);
  assert.equal(updated.liveEvents.doubleCoins, true);
  assert.equal(updated.spawnRateMultiplier, 1.4);
  assert.equal(updated.winterOverride, 'off');
  assert.equal(updated.announcement, 'Winter startet!');
});

test('admin allowlist rejects unsupported privileges and out-of-range values', () => {
  assert.throws(() =>
    validateAdminCommandAction({ type: 'set-player-balance', value: 100000 }),
  );
  assert.throws(() =>
    validateAdminCommandAction({ type: 'set-spawn-rate', value: 9 }),
  );
});
