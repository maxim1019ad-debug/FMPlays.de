import type { GraphicsQuality } from './portalLogic.ts';

export type AdminLiveEventKey = 'turboPhase' | 'doubleCoins' | 'nightMode' | 'moreTrains';

export interface AdminRuntimeConfig {
  graphicsQuality: GraphicsQuality;
  snowfallEnabled: boolean;
  settingsOverride: boolean;
  liveEvents: Record<AdminLiveEventKey, boolean>;
  liveEventsOverride: boolean;
  spawnRateMultiplier: number;
  gameplayOverride: boolean;
  winterOverride: 'auto' | 'on' | 'off';
  announcement: string;
}

export type AdminCommandAction =
  | { type: 'set-graphics-quality'; value: GraphicsQuality }
  | { type: 'set-snowfall'; enabled: boolean }
  | { type: 'set-event'; event: AdminLiveEventKey; enabled: boolean }
  | { type: 'set-spawn-rate'; value: number }
  | { type: 'set-winter-override'; value: AdminRuntimeConfig['winterOverride'] }
  | { type: 'set-announcement'; value: string };

export const DEFAULT_ADMIN_RUNTIME_CONFIG: AdminRuntimeConfig = {
  graphicsQuality: 'high',
  snowfallEnabled: true,
  settingsOverride: false,
  liveEvents: {
    turboPhase: false,
    doubleCoins: false,
    nightMode: false,
    moreTrains: false,
  },
  liveEventsOverride: false,
  spawnRateMultiplier: 1,
  gameplayOverride: false,
  winterOverride: 'auto',
  announcement: '',
};

const GRAPHICS_QUALITIES = ['low', 'medium', 'high', 'ultra'] as const;
const LIVE_EVENT_KEYS: AdminLiveEventKey[] = [
  'turboPhase',
  'doubleCoins',
  'nightMode',
  'moreTrains',
];

export function validateAdminCommandAction(value: unknown): AdminCommandAction {
  if (!value || typeof value !== 'object') throw new Error('Ungültige Admin-Aktion.');
  const action = value as Record<string, unknown>;

  if (
    action.type === 'set-graphics-quality' &&
    typeof action.value === 'string' &&
    GRAPHICS_QUALITIES.includes(action.value as GraphicsQuality)
  ) {
    return { type: action.type, value: action.value as GraphicsQuality };
  }
  if (action.type === 'set-snowfall' && typeof action.enabled === 'boolean') {
    return { type: action.type, enabled: action.enabled };
  }
  if (
    action.type === 'set-event' &&
    typeof action.event === 'string' &&
    LIVE_EVENT_KEYS.includes(action.event as AdminLiveEventKey) &&
    typeof action.enabled === 'boolean'
  ) {
    return {
      type: action.type,
      event: action.event as AdminLiveEventKey,
      enabled: action.enabled,
    };
  }
  if (
    action.type === 'set-spawn-rate' &&
    typeof action.value === 'number' &&
    Number.isFinite(action.value) &&
    action.value >= 0.6 &&
    action.value <= 2
  ) {
    return { type: action.type, value: action.value };
  }
  if (
    action.type === 'set-winter-override' &&
    (action.value === 'auto' || action.value === 'on' || action.value === 'off')
  ) {
    return { type: action.type, value: action.value };
  }
  if (action.type === 'set-announcement' && typeof action.value === 'string') {
    const text = action.value.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180);
    return { type: action.type, value: text };
  }

  throw new Error('Aktion oder Wert ist nicht freigegeben.');
}

export function applyAdminCommandActions(
  current: AdminRuntimeConfig,
  actions: AdminCommandAction[],
): AdminRuntimeConfig {
  return actions.reduce<AdminRuntimeConfig>((config, action) => {
    switch (action.type) {
      case 'set-graphics-quality':
        return { ...config, graphicsQuality: action.value, settingsOverride: true };
      case 'set-snowfall':
        return { ...config, snowfallEnabled: action.enabled, settingsOverride: true };
      case 'set-event':
        return {
          ...config,
          liveEvents: { ...config.liveEvents, [action.event]: action.enabled },
          liveEventsOverride: true,
        };
      case 'set-spawn-rate':
        return { ...config, spawnRateMultiplier: action.value, gameplayOverride: true };
      case 'set-winter-override':
        return { ...config, winterOverride: action.value };
      case 'set-announcement':
        return { ...config, announcement: action.value };
    }
  }, current);
}

export function normalizeAdminRuntimeConfig(value: unknown): AdminRuntimeConfig {
  if (!value || typeof value !== 'object') return { ...DEFAULT_ADMIN_RUNTIME_CONFIG };
  const record = value as Record<string, unknown>;
  const actions: AdminCommandAction[] = [];
  const candidates: unknown[] = [
    { type: 'set-graphics-quality', value: record.graphicsQuality },
    { type: 'set-snowfall', enabled: record.snowfallEnabled },
    { type: 'set-spawn-rate', value: record.spawnRateMultiplier },
    { type: 'set-winter-override', value: record.winterOverride },
    { type: 'set-announcement', value: record.announcement },
  ];
  if (record.liveEvents && typeof record.liveEvents === 'object') {
    for (const [event, enabled] of Object.entries(record.liveEvents)) {
      candidates.push({ type: 'set-event', event, enabled });
    }
  }
  for (const candidate of candidates) {
    try {
      actions.push(validateAdminCommandAction(candidate));
    } catch {
      continue;
    }
  }
  const config = applyAdminCommandActions({ ...DEFAULT_ADMIN_RUNTIME_CONFIG }, actions);
  return {
    ...config,
    settingsOverride:
      typeof record.settingsOverride === 'boolean'
        ? record.settingsOverride
        : config.settingsOverride,
    liveEventsOverride:
      typeof record.liveEventsOverride === 'boolean'
        ? record.liveEventsOverride
        : config.liveEventsOverride,
    gameplayOverride:
      typeof record.gameplayOverride === 'boolean'
        ? record.gameplayOverride
        : config.gameplayOverride,
  };
}
