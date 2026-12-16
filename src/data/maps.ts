export type MapId =
  | 'winter-wonderland'
  | 'berlin'
  | 'paris'
  | 'new-york'
  | 'london'
  | 'muenchen'
  | 'barcelona';

export type GameModeId = 'classic' | 'no-coin' | 'last-runner' | 'speed-rush' | 'training';

export type TrainingBoostKind =
  | 'hoverboard'
  | 'jetpack-short'
  | 'jetpack-long'
  | 'magnet'
  | 'sneakers'
  | 'multiplier'
  | 'ice-boost'
  | 'all';

export interface TrainingConfig {
  /** Grundtempo in m/s (8–44) */
  speed: number;
  /** Schwerkraft in m/s² (10–80, Standard 35) */
  gravity: number;
  /** Sprungkraft-Multiplikator (0.6–2.2) */
  jumpMultiplier: number;
  /** Hindernisse/Züge spawnen */
  obstaclesEnabled: boolean;
  /** Münzen spawnen */
  coinsEnabled: boolean;
  /** Power-Ups, Schlüssel & Mystery-Boxen spawnen */
  powerUpsEnabled: boolean;
  /** Spawn-Rate-Multiplikator (0.5–2.0) */
  spawnRateMultiplier: number;
  /** Unverwundbar: keine Crashes, kein Stolpern, keine Wände */
  godMode: boolean;
}

export const DEFAULT_TRAINING_CONFIG: TrainingConfig = {
  speed: 18,
  gravity: 35,
  jumpMultiplier: 1.15,
  obstaclesEnabled: true,
  coinsEnabled: true,
  powerUpsEnabled: true,
  spawnRateMultiplier: 1,
  godMode: false,
};

export function normalizeTrainingConfig(raw: unknown): TrainingConfig {
  const input = raw && typeof raw === 'object' ? (raw as Partial<TrainingConfig>) : {};
  const clamp = (value: unknown, fallback: number, min: number, max: number): number =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(min, Math.min(max, value))
      : fallback;
  return {
    speed: Number(clamp(input.speed, DEFAULT_TRAINING_CONFIG.speed, 8, 44).toFixed(1)),
    gravity: Number(clamp(input.gravity, DEFAULT_TRAINING_CONFIG.gravity, 10, 80).toFixed(1)),
    jumpMultiplier: Number(
      clamp(input.jumpMultiplier, DEFAULT_TRAINING_CONFIG.jumpMultiplier, 0.6, 2.2).toFixed(2),
    ),
    obstaclesEnabled:
      typeof input.obstaclesEnabled === 'boolean'
        ? input.obstaclesEnabled
        : DEFAULT_TRAINING_CONFIG.obstaclesEnabled,
    coinsEnabled:
      typeof input.coinsEnabled === 'boolean'
        ? input.coinsEnabled
        : DEFAULT_TRAINING_CONFIG.coinsEnabled,
    powerUpsEnabled:
      typeof input.powerUpsEnabled === 'boolean'
        ? input.powerUpsEnabled
        : DEFAULT_TRAINING_CONFIG.powerUpsEnabled,
    spawnRateMultiplier: Number(
      clamp(
        input.spawnRateMultiplier,
        DEFAULT_TRAINING_CONFIG.spawnRateMultiplier,
        0.5,
        2,
      ).toFixed(2),
    ),
    godMode: typeof input.godMode === 'boolean' ? input.godMode : DEFAULT_TRAINING_CONFIG.godMode,
  };
}

export type PowerUpKind =
  | 'jetpack-short'
  | 'jetpack-long'
  | 'magnet'
  | 'sneakers'
  | 'multiplier';

export const KEY_PACK_COST_COINS = 250;
export const KEY_PACK_AMOUNT = 3;
export const HOVERBOARD_PACK_COST_COINS = 150;
export const HOVERBOARD_PACK_AMOUNT = 5;

export interface MapThemeSpec {
  id: MapId;
  name: string;
  subtitle: string;
  landmarks: string[];
  description: string;
  badge: string;
  isSeasonalWinter?: boolean;
  skyTopHex: number;
  skyMidHex: number;
  skyHorizonHex: number;
  fogHex: number;
  fogDensity: number;
  sunColorHex: number;
  sunPosition?: [number, number, number];
  hemiSkyHex: number;
  hemiGroundHex: number;
  trackTintHex: number;
  wallColorHex: number;
  buildingPalette: number[];
  accentHex: string;
}

export const MAPS_CATALOG: MapThemeSpec[] = [
  {
    id: 'winter-wonderland',
    name: 'Winter Wonderland',
    subtitle: 'Nordpol-Express, Eis-Schienen & Nordlichter',
    landmarks: ['Nordpol-Express', 'Aurora-Himmel'],
    description:
      'Verschneite Gleise, Weihnachtsexpress-Züge mit Lichterketten, Zuckerstangen-Schranken, Eis-Schienen mit Turbo-Boost, Mystery-Geschenkboxen und leuchtende Nordlichter.',
    badge: 'Winter-Special',
    isSeasonalWinter: true,
    skyTopHex: 0x030917,
    skyMidHex: 0x0b2545,
    skyHorizonHex: 0x38bdf8,
    fogHex: 0x0c223d,
    fogDensity: 0.0023,
    sunColorHex: 0xdbeafe,
    sunPosition: [16, 28, 18],
    hemiSkyHex: 0x93c5fd,
    hemiGroundHex: 0x172554,
    trackTintHex: 0xe0f2fe,
    wallColorHex: 0x334155,
    buildingPalette: [0xdbeafe, 0x93c5fd, 0xe2e8f0, 0x64748b, 0x475569],
    accentHex: '#38bdf8',
  },
  {
    id: 'berlin',
    name: 'Berlin',
    subtitle: 'Fernsehturm, Stadtbrücken & Abendlicht',
    landmarks: ['Fernsehturm', 'Stadtbrücken'],
    description:
      'Sause im goldenen Abendlicht durch die Hauptstadt vorbei am glänzenden Fernsehturm am Alexanderplatz, markanten Berliner Stahlbrücken und dem Brandenburger Tor.',
    badge: 'Deutschland',
    skyTopHex: 0x1e3a5f,
    skyMidHex: 0x8b4c65,
    skyHorizonHex: 0xfdba74,
    fogHex: 0xc89578,
    fogDensity: 0.0024,
    sunColorHex: 0xffb36b,
    sunPosition: [-22, 18, 12],
    hemiSkyHex: 0xfed7aa,
    hemiGroundHex: 0x2e2a36,
    trackTintHex: 0xf1f5f9,
    wallColorHex: 0x52525b,
    buildingPalette: [0xd6d3d1, 0xa8a29e, 0xe7e5e4, 0x94a3b8, 0xd97706],
    accentHex: '#facc15',
  },
  {
    id: 'barcelona',
    name: 'Barcelona',
    subtitle: 'Sandstrand, glitzerndes Meer & Sagrada Família',
    landmarks: ['Sandstrand & Meer', 'Sagrada Família'],
    description:
      'Sonnige Mittelmeer-Strecke mit goldenem Sandstrand und glitzerndem Meer direkt neben den Gleisen, Palmen und den Türmen der Sagrada Família.',
    badge: 'Spanien',
    skyTopHex: 0x0284c7,
    skyMidHex: 0x38bdf8,
    skyHorizonHex: 0xfef3c7,
    fogHex: 0xdbeafe,
    fogDensity: 0.0020,
    sunColorHex: 0xfff5d6,
    sunPosition: [22, 36, 14],
    hemiSkyHex: 0xffedd5,
    hemiGroundHex: 0x92400e,
    trackTintHex: 0xfef3c7,
    wallColorHex: 0xb45309,
    buildingPalette: [0xfed7aa, 0xfdba74, 0xfef3c7, 0xfca5a5, 0xe7e5e4],
    accentHex: '#f97316',
  },
  {
    id: 'paris',
    name: 'Paris',
    subtitle: 'Eiffelturm & Haussmann-Boulevards',
    landmarks: ['Eiffelturm', 'Seine-Brücken'],
    description:
      'Abendstimmung über Paris: Der beleuchtete Eiffelturm ragt über cremeweiße Pariser Fassaden und geschwungene Metro-Viadukte.',
    badge: 'Frankreich',
    skyTopHex: 0x312e81,
    skyMidHex: 0x7c3aed,
    skyHorizonHex: 0xfdba74,
    fogHex: 0xf0c9b8,
    fogDensity: 0.0025,
    sunColorHex: 0xffedd5,
    hemiSkyHex: 0xfde68a,
    hemiGroundHex: 0x3b2f3f,
    trackTintHex: 0xf5f3ff,
    wallColorHex: 0x6b635b,
    buildingPalette: [0xf5f0e6, 0xe7dfd1, 0xd6cfc2, 0xcbd5e1],
    accentHex: '#fb923c',
  },
  {
    id: 'new-york',
    name: 'New York',
    subtitle: 'Freiheitsstatue & Wolkenkratzer',
    landmarks: ['Freiheitsstatue', 'Manhattan Skyline'],
    description:
      'Hochhausschluchten in Manhattan, Blick auf die Freiheitsstatue im Hafen und rasante Express-Züge durch das New Yorker Gleisbett.',
    badge: 'USA',
    skyTopHex: 0x0f4c81,
    skyMidHex: 0x38bdf8,
    skyHorizonHex: 0xe0f2fe,
    fogHex: 0xbfe3f7,
    fogDensity: 0.0023,
    sunColorHex: 0xffffff,
    hemiSkyHex: 0xe0f2fe,
    hemiGroundHex: 0x334155,
    trackTintHex: 0xe2e8f0,
    wallColorHex: 0x3f4756,
    buildingPalette: [0x475569, 0x64748b, 0x334155, 0x94a3b8, 0x1e293b],
    accentHex: '#38bdf8',
  },
  {
    id: 'london',
    name: 'London',
    subtitle: 'Big Ben & London Eye',
    landmarks: ['Big Ben', 'London Eye'],
    description:
      'Backstein-Fassaden, roter Doppeldecker-Flair, die leuchtende Turmuhr von Big Ben und das sich drehende Riesenrad London Eye.',
    badge: 'UK',
    skyTopHex: 0x1e3a5f,
    skyMidHex: 0x4b779e,
    skyHorizonHex: 0xdbeafe,
    fogHex: 0xc7d9ea,
    fogDensity: 0.0026,
    sunColorHex: 0xfef3c7,
    hemiSkyHex: 0xdbeafe,
    hemiGroundHex: 0x292524,
    trackTintHex: 0xe2e8f0,
    wallColorHex: 0x57534e,
    buildingPalette: [0x991b1b, 0x7c2d12, 0xb45309, 0xd6d3d1, 0x475569],
    accentHex: '#ef4444',
  },
  {
    id: 'muenchen',
    name: 'München',
    subtitle: 'Frauenkirche & Olympiaturm',
    landmarks: ['Frauenkirche', 'Olympiaturm'],
    description:
      'Weiß-blauer Himmel über Bayern: Vorbei an den markanten Zwillingstürmen der Frauenkirche, dem Olympiaturm und grünen Park-Böschungen.',
    badge: 'Bayern',
    skyTopHex: 0x0284c7,
    skyMidHex: 0x38bdf8,
    skyHorizonHex: 0xfef9c3,
    fogHex: 0xd4eefc,
    fogDensity: 0.0023,
    sunColorHex: 0xfffbeb,
    hemiSkyHex: 0xf0f9ff,
    hemiGroundHex: 0x365314,
    trackTintHex: 0xf8fafc,
    wallColorHex: 0x78716c,
    buildingPalette: [0xfef3c7, 0xfde68a, 0xe7e5e4, 0xd97706, 0x94a3b8],
    accentHex: '#22c55e',
  },
];

const LEGACY_MAP_MIGRATION: Record<string, MapId> = {
  australia: 'new-york',
  copenhagen: 'berlin',
  'neon-night': 'paris',
  'harbour-express': 'london',
};

export function normalizeMapId(mapId: string | null | undefined): MapId {
  if (!mapId) return 'winter-wonderland';
  const direct = MAPS_CATALOG.find((m) => m.id === mapId);
  if (direct) return direct.id;
  return LEGACY_MAP_MIGRATION[mapId] ?? 'winter-wonderland';
}

export function getMapById(mapId: string): MapThemeSpec {
  const normalized = normalizeMapId(mapId);
  return MAPS_CATALOG.find((m) => m.id === normalized) ?? MAPS_CATALOG[0];
}

export interface GameModeSpec {
  id: GameModeId;
  name: string;
  shortLabel: string;
  description: string;
  allowCoinsToCollect: boolean;
  allowMagnet: boolean;
  allowRevives: boolean;
  isMultiplayerFocus?: boolean;
  /** Sandbox/Training: keine Rewards, keine Rangliste, freie Einstellungen */
  isSandbox?: boolean;
}

export const GAME_MODES: GameModeSpec[] = [
  {
    id: 'classic',
    name: 'Klassik (Endlos)',
    shortLabel: 'Klassik',
    description:
      'Endlose Highscore-Jagd mit Münzen, Jetpacks, Magnet, Eis-Schienen, Mystery-Boxen und steigendem Tempo.',
    allowCoinsToCollect: true,
    allowMagnet: true,
    allowRevives: true,
  },
  {
    id: 'no-coin',
    name: 'No-Coin-Modus',
    shortLabel: 'No-Coin',
    description:
      'Live-Timer (MM:SS.ms) & persönlicher Best-Rekord. Komplett ohne Schlüssel/Wiederbelebung: 1 Münze oder 1 Crash = Sofort-Ende!',
    allowCoinsToCollect: false,
    allowMagnet: false,
    allowRevives: false,
  },
  {
    id: 'last-runner',
    name: 'Last Runner Standing',
    shortLabel: 'Last Runner',
    description:
      'Kompetitives Multiplayer-Ausscheidungsrennen mit Live-Platzierung, Spectator-Kamera, 3D-Podium & Rang-Punkten.',
    allowCoinsToCollect: true,
    allowMagnet: true,
    allowRevives: false,
    isMultiplayerFocus: true,
  },
  {
    id: 'speed-rush',
    name: 'Speed-Rush',
    shortLabel: 'Speed-Rush',
    description:
      'Direkt hohes Starttempo (86 km/h) und extrem schnelle Beschleunigung bis 150 km/h für kurze Adrenalin-Runs.',
    allowCoinsToCollect: true,
    allowMagnet: true,
    allowRevives: true,
  },
  {
    id: 'training',
    name: 'Training (Sandbox)',
    shortLabel: 'Training',
    description:
      'Freie Sandbox: Tempo, Schwerkraft, Sprunghöhe, Hindernisse/Münzen/Power-Ups, God-Mode, Respawn und alle Boosts testen — ohne Rewards oder Risiko.',
    allowCoinsToCollect: true,
    allowMagnet: true,
    allowRevives: false,
    isSandbox: true,
  },
];

export function normalizeModeId(modeId: string | null | undefined): GameModeId {
  if (
    modeId === 'classic' ||
    modeId === 'no-coin' ||
    modeId === 'last-runner' ||
    modeId === 'speed-rush' ||
    modeId === 'training'
  ) {
    return modeId;
  }
  if (modeId === 'no-coin-training') return 'no-coin';
  return 'classic';
}

export function getModeById(modeId: string): GameModeSpec {
  const normalized = normalizeModeId(modeId);
  return GAME_MODES.find((m) => m.id === normalized) ?? GAME_MODES[0];
}

export type UpgradeId = 'jetpack' | 'magnet' | 'sneakers' | 'multiplier' | 'hoverboard';

export interface UpgradeSpec {
  id: UpgradeId;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  baseDurationSec: number;
  durationPerLevelSec: number;
  accentHex: string;
}

export const UPGRADES_CATALOG: UpgradeSpec[] = [
  {
    id: 'jetpack',
    name: 'Jetpack (Kurz & Lang)',
    description: 'Fliege hoch über alle Züge hinweg — verlängert Kurz- & Extra-Lang-Jetpacks.',
    maxLevel: 5,
    baseCost: 150,
    costStep: 150,
    baseDurationSec: 6,
    durationPerLevelSec: 2,
    accentHex: '#f97316',
  },
  {
    id: 'magnet',
    name: 'Münz-Magnet',
    description: 'Zieht alle nahen Spiel-Münzen automatisch auf deiner Spur an.',
    maxLevel: 5,
    baseCost: 150,
    costStep: 150,
    baseDurationSec: 8,
    durationPerLevelSec: 2,
    accentHex: '#ef4444',
  },
  {
    id: 'sneakers',
    name: 'Super-Sneakers',
    description: 'Riesige Sprungkraft — springe direkt vom Boden auf jeden Zug.',
    maxLevel: 5,
    baseCost: 120,
    costStep: 130,
    baseDurationSec: 8,
    durationPerLevelSec: 2,
    accentHex: '#22c55e',
  },
  {
    id: 'multiplier',
    name: '2x Multiplikator',
    description: 'Verdoppelt deinen laufenden Score-Zuwachs auf den Gleisen.',
    maxLevel: 5,
    baseCost: 180,
    costStep: 170,
    baseDurationSec: 10,
    durationPerLevelSec: 2.5,
    accentHex: '#38bdf8',
  },
  {
    id: 'hoverboard',
    name: 'Hoverboard-Schild',
    description: 'Verlängert dein aktives Hoverboard beim Surfen (Leertaste / Doppeltipp).',
    maxLevel: 5,
    baseCost: 200,
    costStep: 200,
    baseDurationSec: 20,
    durationPerLevelSec: 4,
    accentHex: '#a855f7',
  },
];

export type UpgradeLevels = Record<UpgradeId, number>;

export const DEFAULT_UPGRADE_LEVELS: UpgradeLevels = {
  jetpack: 1,
  magnet: 1,
  sneakers: 1,
  multiplier: 1,
  hoverboard: 1,
};

export function getUpgradeCost(spec: UpgradeSpec, currentLevel: number): number | null {
  if (currentLevel >= spec.maxLevel) return null;
  return spec.baseCost + (currentLevel - 1) * spec.costStep;
}

export function getPowerUpDuration(
  id: UpgradeId | PowerUpKind,
  levels: UpgradeLevels,
): number {
  if (id === 'jetpack-short') {
    const lvl = Math.min(5, Math.max(1, levels.jetpack ?? 1));
    return 4.5 + (lvl - 1) * 0.75;
  }
  if (id === 'jetpack-long') {
    const lvl = Math.min(5, Math.max(1, levels.jetpack ?? 1));
    return 12.0 + (lvl - 1) * 2.0;
  }
  const spec = UPGRADES_CATALOG.find((u) => u.id === id);
  if (!spec) return 8;
  const lvl = Math.min(spec.maxLevel, Math.max(1, levels[spec.id] ?? 1));
  return spec.baseDurationSec + (lvl - 1) * spec.durationPerLevelSec;
}

export function getMagnetRadius(levels: UpgradeLevels): number {
  const lvl = Math.min(5, Math.max(1, levels.magnet ?? 1));
  return 5.8 + (lvl - 1) * 2.1;
}
