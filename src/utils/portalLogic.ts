import {
  ADVENT_CHAPTERS,
  FROST_VAULT_CODES,
  getChristmasCountdown,
  getUnlockedAdventMaxDay,
  type AdventDayChapter,
} from '../data/adventCalendar.ts';
import {
  HOVERBOARDS_CATALOG,
  MAIN_GAME,
  SKINS_CATALOG,
  type HoverboardItem,
  type MainGameItem,
  type SkinOutfitItem,
} from '../data/catalog.ts';
import {
  SILVESTER_GIFT_REWARDS,
  getSilvesterStatus,
} from '../data/silvester.ts';
import {
  DEFAULT_TRAINING_CONFIG,
  DEFAULT_UPGRADE_LEVELS,
  HOVERBOARD_PACK_AMOUNT,
  HOVERBOARD_PACK_COST_COINS,
  KEY_PACK_AMOUNT,
  KEY_PACK_COST_COINS,
  UPGRADES_CATALOG,
  getUpgradeCost,
  normalizeMapId,
  normalizeModeId,
  normalizeTrainingConfig,
  type GameModeId,
  type MapId,
  type TrainingConfig,
  type UpgradeId,
  type UpgradeLevels,
} from '../data/maps.ts';

export const PORTAL_VERSION = 'V1.4';

export type NavTab =
  | 'home'
  | 'advent'
  | 'silvester'
  | 'builder'
  | 'shop'
  | 'friends'
  | 'settings'
  | 'admin';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type ViewDistanceTier = 'near' | 'medium' | 'far';
export type UserRole = 'player' | 'streamer' | 'admin';

/**
 * Strikte Admin-Prüfung für den GTA-FM-Bereich (aktuell Admin-Beta).
 * Nur echte, vom Server signierte Admin-Konten kommen durch – lokale Offline-Konten,
 * gesperrte Konten und nicht verifizierte Profile werden immer abgelehnt.
 */
export interface GtaFmAdminCandidate {
  id: string;
  role: UserRole;
  banned?: boolean;
  signatureValid?: boolean;
}

export function isGtaFmAdmin(account: GtaFmAdminCandidate | null | undefined): boolean {
  if (!account) return false;
  if (account.role !== 'admin') return false;
  if (account.banned) return false;
  if (account.signatureValid !== true) return false;
  if (!account.id || account.id.startsWith('local_')) return false;
  return true;
}

export interface GraphicsTierConfig {
  quality: GraphicsQuality;
  label: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowRadius: number;
  maxAnisotropy: number;
  defaultViewDistance: ViewDistanceTier;
  farPlane: number;
  fogScale: number;
  antialias: boolean;
  snowParticlesEnabled: boolean;
  particlesEnabled: boolean;
  reflectionsEnabled: boolean;
  auroraEnabled: boolean;
  environmentIntensity: number;
  snowFlakeRatio: number;
  extraLightsEnabled: boolean;
}

export const GRAPHICS_TIER_PRESETS: Record<GraphicsQuality, GraphicsTierConfig> = {
  low: {
    quality: 'low',
    label: 'Niedrig (60 FPS Fokus · Ältere Laptops)',
    maxPixelRatio: 0.9,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowRadius: 1.0,
    maxAnisotropy: 1,
    defaultViewDistance: 'near',
    farPlane: 170,
    fogScale: 1.45,
    antialias: false,
    snowParticlesEnabled: false,
    particlesEnabled: false,
    reflectionsEnabled: false,
    auroraEnabled: false,
    environmentIntensity: 0.3,
    snowFlakeRatio: 0,
    extraLightsEnabled: false,
  },
  medium: {
    quality: 'medium',
    label: 'Mittel (60 FPS Balance · Schatten & Partikel aus)',
    maxPixelRatio: 1.25,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowRadius: 1.0,
    maxAnisotropy: 4,
    defaultViewDistance: 'medium',
    farPlane: 245,
    fogScale: 1.15,
    antialias: true,
    snowParticlesEnabled: false,
    particlesEnabled: false,
    reflectionsEnabled: false,
    auroraEnabled: false,
    environmentIntensity: 0.42,
    snowFlakeRatio: 0,
    extraLightsEnabled: true,
  },
  high: {
    quality: 'high',
    label: 'Hoch (Echtzeit-Schatten, Reflexionen & Partikel)',
    maxPixelRatio: 1.6,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowRadius: 2.4,
    maxAnisotropy: 8,
    defaultViewDistance: 'far',
    farPlane: 310,
    fogScale: 1.0,
    antialias: true,
    snowParticlesEnabled: true,
    particlesEnabled: true,
    reflectionsEnabled: true,
    auroraEnabled: true,
    environmentIntensity: 0.78,
    snowFlakeRatio: 0.65,
    extraLightsEnabled: true,
  },
  ultra: {
    quality: 'ultra',
    label: 'Ultra (2048px Schatten, Volle PBR-Reflexionen & FX)',
    maxPixelRatio: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowRadius: 3.4,
    maxAnisotropy: 16,
    defaultViewDistance: 'far',
    farPlane: 360,
    fogScale: 0.95,
    antialias: true,
    snowParticlesEnabled: true,
    particlesEnabled: true,
    reflectionsEnabled: true,
    auroraEnabled: true,
    environmentIntensity: 1.0,
    snowFlakeRatio: 1.0,
    extraLightsEnabled: true,
  },
};

export function getGraphicsTierConfig(quality: GraphicsQuality): GraphicsTierConfig {
  return GRAPHICS_TIER_PRESETS[quality] ?? GRAPHICS_TIER_PRESETS.high;
}

export function getEffectiveCameraAndFog(
  quality: GraphicsQuality,
  viewDistance: ViewDistanceTier,
): { farPlane: number; fogScale: number } {
  const tier = getGraphicsTierConfig(quality);
  const viewFar = viewDistance === 'near' ? 170 : viewDistance === 'medium' ? 245 : 340;
  const viewFog = viewDistance === 'near' ? 1.45 : viewDistance === 'medium' ? 1.15 : 1.0;
  return {
    farPlane:
      quality === 'low'
        ? Math.min(tier.farPlane + 25, viewFar)
        : quality === 'ultra'
          ? Math.max(tier.farPlane, viewFar)
          : viewFar,
    fogScale:
      quality === 'low'
        ? Math.max(1.25, viewFog)
        : quality === 'ultra'
          ? viewFog * tier.fogScale
          : viewFog,
  };
}

export interface KeyBindings {
  left: string;
  right: string;
  jump: string;
  slide: string;
  hoverboard: string;
}

export const DEFAULT_KEYBINDINGS: KeyBindings = {
  left: 'KeyA',
  right: 'KeyD',
  jump: 'KeyW',
  slide: 'KeyS',
  hoverboard: 'Space',
};

export interface PortalSettings {
  generalSensitivity: number;
  graphicsQuality: GraphicsQuality;
  audioEnabled: boolean;
  audioVolume: number;
  snowfallEnabled: boolean;
  winterMusicEnabled: boolean;
  streamerMode: boolean;
  /** Performance-Schalter: erzwingt Low-Grafik, wenig Partikel & statische Overlays */
  lowSpecMode: boolean;
}

export interface SubwayGameSettings {
  sensitivity: number;
  viewDistance: ViewDistanceTier;
  speedLimit: number | null;
  keybindings: KeyBindings;
}

export interface AdventMissionProgress {
  bestClassicCoinsInRun: number;
  bestNoCoinSeconds: number;
  totalRoofRolls: number;
  totalIceRailHits: number;
  totalHoverboardUses: number;
  bestSpeedRushDistance: number;
  totalMysteryBoxes: number;
  totalDistance: number;
}

export interface PortalState {
  /** Normale Spiel-Münzen (gesammelt auf den Gleisen) */
  coins: number;
  /** Seltene Premium FM Münzen (Robux/V-Bucks-Niveau) */
  fmCoins: number;
  keys: number;
  hoverboards: number;
  activeSkinId: string;
  ownedSkinIds: string[];
  activeBoardId: string;
  ownedBoardIds: string[];
  selectedMapId: MapId;
  selectedModeId: GameModeId;
  upgradeLevels: UpgradeLevels;
  bestScore: number;
  bestNoCoinTimeSec: number;
  bestNoCoinDistance: number;
  totalRuns: number;
  totalDistance: number;
  rankPoints: number;
  badges: string[];
  redeemedCodes: string[];
  adventClaimedDays: number[];
  adventProgress: AdventMissionProgress;
  christmasGiftClaimed: boolean;
  /** Silvester-Geschenk abgeholt = Map-Builder freigeschaltet */
  silvesterGiftClaimed: boolean;
  trainingConfig: TrainingConfig;
  playerName: string;
  friendId: string;
  portalSettings: PortalSettings;
  gameSettings: SubwayGameSettings;
  /** Integrity signature protecting currencies & unlocks against tampering */
  integrityHash: string;
}

export const DEFAULT_ADVENT_PROGRESS: AdventMissionProgress = {
  bestClassicCoinsInRun: 0,
  bestNoCoinSeconds: 0,
  totalRoofRolls: 0,
  totalIceRailHits: 0,
  totalHoverboardUses: 0,
  bestSpeedRushDistance: 0,
  totalMysteryBoxes: 0,
  totalDistance: 0,
};

export const DEFAULT_PORTAL_SETTINGS: PortalSettings = {
  generalSensitivity: 2.5,
  graphicsQuality: 'high',
  audioEnabled: true,
  audioVolume: 0.85,
  snowfallEnabled: true,
  winterMusicEnabled: true,
  streamerMode: false,
  lowSpecMode: false,
};

export const DEFAULT_GAME_SETTINGS: SubwayGameSettings = {
  sensitivity: 2.5,
  viewDistance: 'far',
  speedLimit: null,
  keybindings: { ...DEFAULT_KEYBINDINGS },
};

function generateGuestFriendId(): string {
  const num = Math.floor(1000 + Math.random() * 8999);
  return `FM-${num}`;
}

function computeIntegrityDigest(canonical: string, pepper: string, prefix: string): string {
  // Deterministic double-round FNV-1a + Murmur-mix checksum (pure sync, Node & Browser compatible)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const input = `${pepper}:${canonical}`;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i * 31);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${prefix}_${part1}${part2}`;
}

export function computeStateIntegrityHash(
  state: Omit<PortalState, 'integrityHash'>,
): string {
  const canonical = JSON.stringify({
    c: state.coins,
    fm: state.fmCoins,
    k: state.keys,
    hb: state.hoverboards,
    skins: [...state.ownedSkinIds].sort(),
    boards: [...state.ownedBoardIds].sort(),
    bs: state.bestScore,
    bnc: state.bestNoCoinTimeSec,
    rp: state.rankPoints,
    codes: [...state.redeemedCodes].sort(),
    adv: [...state.adventClaimedDays].sort((a, b) => a - b),
    cg: state.christmasGiftClaimed,
    sg: state.silvesterGiftClaimed,
  });
  return computeIntegrityDigest(canonical, 'FMPLAYS_V13_INTEGRITY_GUARD', 'v13');
}

/** V1.2-Signatur für die Migration bestehender localStorage-Spielstände. */
export function computeLegacyV12IntegrityHash(
  state: Pick<
    PortalState,
    | 'coins'
    | 'fmCoins'
    | 'keys'
    | 'hoverboards'
    | 'ownedSkinIds'
    | 'ownedBoardIds'
    | 'bestScore'
    | 'bestNoCoinTimeSec'
    | 'rankPoints'
    | 'redeemedCodes'
    | 'adventClaimedDays'
    | 'christmasGiftClaimed'
  >,
): string {
  const canonical = JSON.stringify({
    c: state.coins,
    fm: state.fmCoins,
    k: state.keys,
    hb: state.hoverboards,
    skins: [...state.ownedSkinIds].sort(),
    boards: [...state.ownedBoardIds].sort(),
    bs: state.bestScore,
    bnc: state.bestNoCoinTimeSec,
    rp: state.rankPoints,
    codes: [...state.redeemedCodes].sort(),
    adv: [...state.adventClaimedDays].sort((a, b) => a - b),
    cg: state.christmasGiftClaimed,
  });
  return computeIntegrityDigest(canonical, 'FMPLAYS_V12_INTEGRITY_GUARD', 'v12');
}

export function withIntegritySignature(
  state: Omit<PortalState, 'integrityHash'> | PortalState,
): PortalState {
  const { ...rest } = state;
  const clean: Omit<PortalState, 'integrityHash'> = {
    coins: Math.max(0, Math.floor(rest.coins)),
    fmCoins: Math.max(0, Math.floor(rest.fmCoins)),
    keys: Math.max(0, Math.floor(rest.keys)),
    hoverboards: Math.max(0, Math.floor(rest.hoverboards)),
    activeSkinId: rest.activeSkinId,
    ownedSkinIds: rest.ownedSkinIds,
    activeBoardId: rest.activeBoardId,
    ownedBoardIds: rest.ownedBoardIds,
    selectedMapId: rest.selectedMapId,
    selectedModeId: rest.selectedModeId,
    upgradeLevels: rest.upgradeLevels,
    bestScore: Math.max(0, Math.floor(rest.bestScore)),
    bestNoCoinTimeSec: Math.max(0, Number(rest.bestNoCoinTimeSec.toFixed(2))),
    bestNoCoinDistance: Math.max(0, Math.floor(rest.bestNoCoinDistance)),
    totalRuns: Math.max(0, Math.floor(rest.totalRuns)),
    totalDistance: Math.max(0, Math.floor(rest.totalDistance)),
    rankPoints: Math.max(0, Math.floor(rest.rankPoints)),
    badges: rest.badges,
    redeemedCodes: rest.redeemedCodes,
    adventClaimedDays: rest.adventClaimedDays,
    adventProgress: rest.adventProgress,
    christmasGiftClaimed: Boolean(rest.christmasGiftClaimed),
    silvesterGiftClaimed: Boolean(rest.silvesterGiftClaimed),
    trainingConfig: normalizeTrainingConfig(rest.trainingConfig ?? DEFAULT_TRAINING_CONFIG),
    playerName: rest.playerName,
    friendId: rest.friendId,
    portalSettings: rest.portalSettings,
    gameSettings: rest.gameSettings,
  };
  return {
    ...clean,
    integrityHash: computeStateIntegrityHash(clean),
  };
}

export function verifyStateIntegrity(state: PortalState): boolean {
  if (!state.integrityHash) return false;
  return state.integrityHash === computeStateIntegrityHash(state);
}

const RAW_DEFAULT_STATE: Omit<PortalState, 'integrityHash'> = {
  coins: 400,
  fmCoins: 0,
  keys: 3,
  hoverboards: 4,
  activeSkinId: 'old-school',
  ownedSkinIds: ['old-school'],
  activeBoardId: 'standard-board',
  ownedBoardIds: ['standard-board'],
  selectedMapId: 'winter-wonderland',
  selectedModeId: 'classic',
  upgradeLevels: { ...DEFAULT_UPGRADE_LEVELS },
  bestScore: 0,
  bestNoCoinTimeSec: 0,
  bestNoCoinDistance: 0,
  totalRuns: 0,
  totalDistance: 0,
  rankPoints: 0,
  badges: [],
  redeemedCodes: [],
  adventClaimedDays: [],
  adventProgress: { ...DEFAULT_ADVENT_PROGRESS },
  christmasGiftClaimed: false,
  silvesterGiftClaimed: false,
  trainingConfig: { ...DEFAULT_TRAINING_CONFIG },
  playerName: 'Runner',
  friendId: 'FM-1024',
  portalSettings: { ...DEFAULT_PORTAL_SETTINGS },
  gameSettings: {
    ...DEFAULT_GAME_SETTINGS,
    keybindings: { ...DEFAULT_KEYBINDINGS },
  },
};

export const DEFAULT_PORTAL_STATE: PortalState = withIntegritySignature(RAW_DEFAULT_STATE);

export const STORAGE_KEY = 'fmplays_v1_2_portal_state';

export function readStoredPortalStateRaw(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function formatNormalCoins(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  return `${safeAmount.toLocaleString('de-DE')} Münzen`;
}

export function formatFmCoins(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  return `${safeAmount.toLocaleString('de-DE')} FM`;
}

export function formatDurationMs(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatKeyCodeLabel(code: string): string {
  if (code === 'Space') return 'Leertaste';
  if (code === 'ArrowUp') return 'Pfeil Hoch';
  if (code === 'ArrowDown') return 'Pfeil Runter';
  if (code === 'ArrowLeft') return 'Pfeil Links';
  if (code === 'ArrowRight') return 'Pfeil Rechts';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export function getReviveKeyCost(revivesUsedInRun: number): number {
  const n = Math.max(0, Math.min(6, Math.floor(revivesUsedInRun)));
  return Math.pow(2, n);
}

export function getSkinById(
  skinId: string,
  skins: SkinOutfitItem[] = SKINS_CATALOG,
): SkinOutfitItem {
  return skins.find((skin) => skin.id === skinId) ?? skins[0];
}

export function getBoardById(
  boardId: string,
  boards: HoverboardItem[] = HOVERBOARDS_CATALOG,
): HoverboardItem {
  return boards.find((b) => b.id === boardId) ?? boards[0];
}

export function canBuySkin(state: PortalState, skin: SkinOutfitItem): boolean {
  if (state.ownedSkinIds.includes(skin.id)) return false;
  if (skin.eventExclusive) return false;
  return skin.currency === 'fm' ? state.fmCoins >= skin.price : state.coins >= skin.price;
}

export function buyOrEquipSkin(state: PortalState, skin: SkinOutfitItem): PortalState {
  if (state.ownedSkinIds.includes(skin.id)) {
    return withIntegritySignature({
      ...state,
      activeSkinId: skin.id,
    });
  }
  if (skin.eventExclusive) return state;

  if (skin.currency === 'fm') {
    if (state.fmCoins < skin.price) return state;
    return withIntegritySignature({
      ...state,
      fmCoins: state.fmCoins - skin.price,
      ownedSkinIds: [...state.ownedSkinIds, skin.id],
      activeSkinId: skin.id,
    });
  }

  if (state.coins < skin.price) return state;
  return withIntegritySignature({
    ...state,
    coins: state.coins - skin.price,
    ownedSkinIds: [...state.ownedSkinIds, skin.id],
    activeSkinId: skin.id,
  });
}

export function canBuyBoard(state: PortalState, board: HoverboardItem): boolean {
  if (state.ownedBoardIds.includes(board.id)) return false;
  if (board.eventExclusive) return false;
  return board.currency === 'fm' ? state.fmCoins >= board.price : state.coins >= board.price;
}

export function buyOrEquipBoard(state: PortalState, board: HoverboardItem): PortalState {
  if (state.ownedBoardIds.includes(board.id)) {
    return withIntegritySignature({
      ...state,
      activeBoardId: board.id,
    });
  }
  if (board.eventExclusive) return state;

  if (board.currency === 'fm') {
    if (state.fmCoins < board.price) return state;
    return withIntegritySignature({
      ...state,
      fmCoins: state.fmCoins - board.price,
      ownedBoardIds: [...state.ownedBoardIds, board.id],
      activeBoardId: board.id,
    });
  }

  if (state.coins < board.price) return state;
  return withIntegritySignature({
    ...state,
    coins: state.coins - board.price,
    ownedBoardIds: [...state.ownedBoardIds, board.id],
    activeBoardId: board.id,
  });
}

export function buyUpgrade(state: PortalState, upgradeId: UpgradeId): PortalState {
  const spec = UPGRADES_CATALOG.find((u) => u.id === upgradeId);
  if (!spec) return state;
  const currentLvl = state.upgradeLevels[upgradeId] ?? 1;
  const cost = getUpgradeCost(spec, currentLvl);
  if (cost === null || state.coins < cost) return state;

  return withIntegritySignature({
    ...state,
    coins: state.coins - cost,
    upgradeLevels: {
      ...state.upgradeLevels,
      [upgradeId]: currentLvl + 1,
    },
  });
}

export function buyKeyPack(state: PortalState): PortalState {
  if (state.coins < KEY_PACK_COST_COINS) return state;
  return withIntegritySignature({
    ...state,
    coins: state.coins - KEY_PACK_COST_COINS,
    keys: state.keys + KEY_PACK_AMOUNT,
  });
}

export function buyHoverboardPack(state: PortalState): PortalState {
  if (state.coins < HOVERBOARD_PACK_COST_COINS) return state;
  return withIntegritySignature({
    ...state,
    coins: state.coins - HOVERBOARD_PACK_COST_COINS,
    hoverboards: state.hoverboards + HOVERBOARD_PACK_AMOUNT,
  });
}

export function creditKeys(state: PortalState, amount = 1): PortalState {
  const delta = Number.isFinite(amount) ? Math.max(0, Math.min(3, Math.floor(amount))) : 0;
  if (delta <= 0) return state;
  return withIntegritySignature({
    ...state,
    keys: state.keys + delta,
  });
}

export function consumeHoverboardFromState(state: PortalState): PortalState | null {
  if (state.hoverboards <= 0) return null;
  return withIntegritySignature({
    ...state,
    hoverboards: state.hoverboards - 1,
  });
}

export function consumeKeyForRevive(state: PortalState, keyCost: number): PortalState | null {
  const cost = Math.max(1, Math.floor(keyCost));
  if (state.keys < cost) return null;
  return withIntegritySignature({
    ...state,
    keys: state.keys - cost,
  });
}

export interface RunPlausibilityInput {
  modeId: GameModeId;
  durationSec: number;
  distance: number;
  coinsEarned: number;
  fmDropsEarned: number;
  maxSpeedKmh: number;
}

export interface PlausibilityResult {
  valid: boolean;
  reason?: string;
}

/**
 * Anti-Cheat Plausibility Check:
 * Blocks impossible coin surges, impossible velocities, and excessive rare FM drops.
 */
export function validateRunPlausibility(input: RunPlausibilityInput): PlausibilityResult {
  const dur = Math.max(0.5, Number.isFinite(input.durationSec) ? input.durationSec : 0.5);
  const dist = Number.isFinite(input.distance) ? input.distance : -1;
  const coins = Number.isFinite(input.coinsEarned) ? input.coinsEarned : -1;
  const fm = Number.isFinite(input.fmDropsEarned) ? input.fmDropsEarned : -1;
  const spd = Number.isFinite(input.maxSpeedKmh) ? input.maxSpeedKmh : -1;

  if (input.modeId === 'training') {
    return { valid: false, reason: 'Training-Sandbox zählt nicht für Rewards oder Ranglisten' };
  }
  if (dist < 0 || coins < 0 || fm < 0 || spd < 0) {
    return { valid: false, reason: 'Negative Werte blockiert' };
  }
  if (spd > 175) {
    return { valid: false, reason: 'Unplausible Maximalgeschwindigkeit (>175 km/h)' };
  }
  const maxAllowedDistance = dur * 52 + 45;
  if (dist > maxAllowedDistance) {
    return { valid: false, reason: 'Unplausibler Distanzsprung erkannt' };
  }
  if (input.modeId === 'no-coin' && coins > 0) {
    return { valid: false, reason: 'Münzen im No-Coin-Modus unzulässig' };
  }
  const maxAllowedCoins = Math.floor(dur * 28 + 30);
  if (coins > maxAllowedCoins) {
    return { valid: false, reason: 'Unplausibler Münz-Sprung blockiert' };
  }
  if (fm > 2) {
    return { valid: false, reason: 'Unplausible FM-Münz-Drops blockiert' };
  }
  return { valid: true };
}

export function creditValidatedRunRewards(
  state: PortalState,
  input: {
    modeId: GameModeId;
    durationSec: number;
    distance: number;
    score: number;
    coinsEarned: number;
    fmDropsEarned: number;
    maxSpeedKmh: number;
    roofRolls?: number;
    iceRailHits?: number;
    hoverboardUses?: number;
    mysteryBoxes?: number;
    isContinuation?: boolean;
    totalScore?: number;
    totalDurationSec?: number;
    totalCoinsInRun?: number;
    totalDistanceInRun?: number;
  },
): { state: PortalState; accepted: boolean; reason?: string } {
  const check = validateRunPlausibility(input);
  if (!check.valid) {
    return { state, accepted: false, reason: check.reason };
  }

  const safeCoins = Math.max(0, Math.floor(input.coinsEarned));
  const safeFm = Math.max(0, Math.floor(input.fmDropsEarned));
  const safeDist = Math.max(0, Math.floor(input.distance));
  const safeScore = Math.max(0, Math.floor(input.score));
  const safeDur = Math.max(0, Number(input.durationSec.toFixed(2)));

  const totalScoreVal = Math.max(safeScore, Math.floor(input.totalScore ?? safeScore));
  const totalDurVal = Math.max(safeDur, Number((input.totalDurationSec ?? safeDur).toFixed(2)));
  const totalCoinsVal = Math.max(safeCoins, Math.floor(input.totalCoinsInRun ?? safeCoins));
  const totalDistVal = Math.max(safeDist, Math.floor(input.totalDistanceInRun ?? safeDist));

  const prevAdv = state.adventProgress;
  const nextAdv: AdventMissionProgress = {
    bestClassicCoinsInRun: Math.max(
      prevAdv.bestClassicCoinsInRun,
      input.modeId === 'classic' || input.modeId === 'speed-rush' ? totalCoinsVal : 0,
    ),
    bestNoCoinSeconds: Math.max(
      prevAdv.bestNoCoinSeconds,
      input.modeId === 'no-coin' ? totalDurVal : 0,
    ),
    totalRoofRolls: prevAdv.totalRoofRolls + Math.max(0, Math.floor(input.roofRolls ?? 0)),
    totalIceRailHits: prevAdv.totalIceRailHits + Math.max(0, Math.floor(input.iceRailHits ?? 0)),
    totalHoverboardUses:
      prevAdv.totalHoverboardUses + Math.max(0, Math.floor(input.hoverboardUses ?? 0)),
    bestSpeedRushDistance: Math.max(
      prevAdv.bestSpeedRushDistance,
      input.modeId === 'speed-rush' ? totalDistVal : 0,
    ),
    totalMysteryBoxes: prevAdv.totalMysteryBoxes + Math.max(0, Math.floor(input.mysteryBoxes ?? 0)),
    totalDistance: prevAdv.totalDistance + safeDist,
  };

  const nextState = withIntegritySignature({
    ...state,
    coins: state.coins + safeCoins,
    fmCoins: state.fmCoins + safeFm,
    bestScore: Math.max(state.bestScore, totalScoreVal),
    bestNoCoinTimeSec:
      input.modeId === 'no-coin'
        ? Math.max(state.bestNoCoinTimeSec, totalDurVal)
        : state.bestNoCoinTimeSec,
    bestNoCoinDistance:
      input.modeId === 'no-coin'
        ? Math.max(state.bestNoCoinDistance, totalDistVal)
        : state.bestNoCoinDistance,
    totalRuns: state.totalRuns + (input.isContinuation ? 0 : 1),
    totalDistance: state.totalDistance + safeDist,
    adventProgress: nextAdv,
  });

  return { state: nextState, accepted: true };
}

export function getAdventMissionProgressValue(
  chapter: AdventDayChapter,
  progress: AdventMissionProgress,
): number {
  switch (chapter.mission.metric) {
    case 'classic-coins':
      return progress.bestClassicCoinsInRun;
    case 'no-coin-seconds':
      return Math.floor(progress.bestNoCoinSeconds);
    case 'roof-rolls':
      return progress.totalRoofRolls;
    case 'ice-rail-hits':
      return progress.totalIceRailHits;
    case 'hoverboard-uses':
      return progress.totalHoverboardUses;
    case 'speed-rush-distance':
      return progress.bestSpeedRushDistance;
    case 'mystery-boxes':
      return progress.totalMysteryBoxes;
    case 'total-distance':
      return progress.totalDistance;
  }
}

export function isAdventMissionComplete(
  chapter: AdventDayChapter,
  progress: AdventMissionProgress,
): boolean {
  return getAdventMissionProgressValue(chapter, progress) >= chapter.mission.target;
}

export function claimAdventDayReward(
  state: PortalState,
  day: number,
  now: Date = new Date(),
): { state: PortalState; ok: boolean; error?: string } {
  const maxDay = getUnlockedAdventMaxDay(now);
  if (day < 1 || day > 24 || day > maxDay) {
    return { state, ok: false, error: `Türchen ${day} ist erst am ${day}. Dezember freigeschaltet.` };
  }
  if (state.adventClaimedDays.includes(day)) {
    return { state, ok: false, error: 'Belohnung bereits abgeholt.' };
  }
  const chapter = ADVENT_CHAPTERS.find((c) => c.day === day);
  if (!chapter) return { state, ok: false, error: 'Kapitel nicht gefunden.' };
  if (!isAdventMissionComplete(chapter, state.adventProgress)) {
    return { state, ok: false, error: 'Schließe zuerst die Mission dieses Kapitels ab!' };
  }

  const r = chapter.reward;
  const nextBoards = r.unlockBoardId && !state.ownedBoardIds.includes(r.unlockBoardId)
    ? [...state.ownedBoardIds, r.unlockBoardId]
    : state.ownedBoardIds;
  const nextSkins = r.unlockSkinId && !state.ownedSkinIds.includes(r.unlockSkinId)
    ? [...state.ownedSkinIds, r.unlockSkinId]
    : state.ownedSkinIds;
  const nextBadges = r.badgeLabel && !state.badges.includes(r.badgeLabel)
    ? [...state.badges, r.badgeLabel]
    : state.badges;

  return {
    ok: true,
    state: withIntegritySignature({
      ...state,
      coins: state.coins + (r.coins ?? 0),
      fmCoins: state.fmCoins + (r.fmCoins ?? 0),
      hoverboards: state.hoverboards + (r.hoverboards ?? 0),
      keys: state.keys + (r.keys ?? 0),
      ownedBoardIds: nextBoards,
      ownedSkinIds: nextSkins,
      badges: nextBadges,
      adventClaimedDays: [...state.adventClaimedDays, day],
    }),
  };
}

export function claimChristmasMegaGift(
  state: PortalState,
  nowMs: number = Date.now(),
): { state: PortalState; ok: boolean; error?: string } {
  const cd = getChristmasCountdown(nowMs);
  if (!cd.expired) {
    return {
      state,
      ok: false,
      error: 'Das Heiligabend-Mega-Geschenk öffnet am 24.12.2026 um 18:00 Uhr!',
    };
  }
  if (state.christmasGiftClaimed) {
    return { state, ok: false, error: 'Heiligabend-Mega-Geschenk bereits abgeholt.' };
  }

  const nextSkins = state.ownedSkinIds.includes('heiligabend-legendaer')
    ? state.ownedSkinIds
    : [...state.ownedSkinIds, 'heiligabend-legendaer'];
  const nextBoards = state.ownedBoardIds.includes('ice-crystal-board')
    ? state.ownedBoardIds
    : [...state.ownedBoardIds, 'ice-crystal-board'];

  return {
    ok: true,
    state: withIntegritySignature({
      ...state,
      fmCoins: state.fmCoins + 300,
      coins: state.coins + 1000,
      ownedSkinIds: nextSkins,
      activeSkinId: 'heiligabend-legendaer',
      ownedBoardIds: nextBoards,
      activeBoardId: 'ice-crystal-board',
      christmasGiftClaimed: true,
    }),
  };
}

export function claimSilvesterGift(
  state: PortalState,
  nowMs: number = Date.now(),
): { state: PortalState; ok: boolean; error?: string } {
  const status = getSilvesterStatus(nowMs);
  if (!status.unlocked) {
    return {
      state,
      ok: false,
      error: 'Das Silvester-Geschenk öffnet am 31.12.2026 um 00:00 Uhr!',
    };
  }
  if (state.silvesterGiftClaimed) {
    return { state, ok: false, error: 'Silvester-Geschenk bereits abgeholt.' };
  }

  const r = SILVESTER_GIFT_REWARDS;
  const nextSkins = state.ownedSkinIds.includes(r.unlockSkinId)
    ? state.ownedSkinIds
    : [...state.ownedSkinIds, r.unlockSkinId];
  const nextBoards = state.ownedBoardIds.includes(r.unlockBoardId)
    ? state.ownedBoardIds
    : [...state.ownedBoardIds, r.unlockBoardId];
  const nextBadges = state.badges.includes(r.badgeLabel)
    ? state.badges
    : [...state.badges, r.badgeLabel];

  return {
    ok: true,
    state: withIntegritySignature({
      ...state,
      fmCoins: state.fmCoins + r.fmCoins,
      coins: state.coins + r.coins,
      hoverboards: state.hoverboards + r.hoverboards,
      keys: state.keys + r.keys,
      ownedSkinIds: nextSkins,
      activeSkinId: r.unlockSkinId,
      ownedBoardIds: nextBoards,
      activeBoardId: r.unlockBoardId,
      badges: nextBadges,
      silvesterGiftClaimed: true,
    }),
  };
}

export function redeemFrostVaultCode(
  state: PortalState,
  rawCode: string,
): { state: PortalState; ok: boolean; message: string } {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { state, ok: false, message: 'Bitte gib einen Frost-Tresor-Code ein.' };
  }
  const reward = FROST_VAULT_CODES[code];
  if (!reward) {
    return { state, ok: false, message: `Code "${code}" ist ungültig oder abgelaufen.` };
  }
  if (state.redeemedCodes.includes(code)) {
    return { state, ok: false, message: `Code "${code}" wurde bereits eingelöst (max. 1x pro Account).` };
  }

  return {
    ok: true,
    message: `${reward.title}: +${reward.fmCoins} FM, +${reward.coins} Münzen, +${reward.hoverboards} Boards!`,
    state: withIntegritySignature({
      ...state,
      coins: state.coins + reward.coins,
      fmCoins: state.fmCoins + reward.fmCoins,
      hoverboards: state.hoverboards + reward.hoverboards,
      keys: state.keys + reward.keys,
      redeemedCodes: [...state.redeemedCodes, code],
    }),
  };
}

export function matchesGameSearch(game: MainGameItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    game.title.toLowerCase().includes(q) ||
    game.genre.toLowerCase().includes(q) ||
    game.studio.toLowerCase().includes(q) ||
    game.statusLabel.toLowerCase().includes(q)
  );
}

export function parseTabParam(raw: string | null): NavTab {
  if (raw === 'advent') return 'advent';
  if (raw === 'silvester') return 'silvester';
  if (raw === 'builder') return 'builder';
  if (raw === 'shop') return 'shop';
  if (raw === 'friends') return 'friends';
  if (raw === 'settings') return 'settings';
  if (raw === 'admin') return 'admin';
  return 'home';
}

export function parsePortalState(raw: string | null): PortalState {
  const cloneDefault = (): PortalState =>
    withIntegritySignature({
      ...RAW_DEFAULT_STATE,
      friendId: generateGuestFriendId(),
      upgradeLevels: { ...DEFAULT_UPGRADE_LEVELS },
      adventProgress: { ...DEFAULT_ADVENT_PROGRESS },
      trainingConfig: { ...DEFAULT_TRAINING_CONFIG },
      portalSettings: { ...DEFAULT_PORTAL_SETTINGS },
      gameSettings: {
        ...DEFAULT_GAME_SETTINGS,
        keybindings: { ...DEFAULT_KEYBINDINGS },
      },
    });

  if (!raw) {
    return cloneDefault();
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PortalState>;
    const validSkinIds = new Set(SKINS_CATALOG.map((s) => s.id));
    const validBoardIds = new Set(HOVERBOARDS_CATALOG.map((b) => b.id));

    const ownedSkinIds = Array.isArray(parsed.ownedSkinIds)
      ? Array.from(
          new Set([
            'old-school',
            ...parsed.ownedSkinIds.filter(
              (id): id is string => typeof id === 'string' && validSkinIds.has(id),
            ),
          ]),
        )
      : ['old-school'];

    const activeSkinId =
      typeof parsed.activeSkinId === 'string' && ownedSkinIds.includes(parsed.activeSkinId)
        ? parsed.activeSkinId
        : 'old-school';

    const ownedBoardIds = Array.isArray(parsed.ownedBoardIds)
      ? Array.from(
          new Set([
            'standard-board',
            ...parsed.ownedBoardIds.filter(
              (id): id is string => typeof id === 'string' && validBoardIds.has(id),
            ),
          ]),
        )
      : ['standard-board'];

    const activeBoardId =
      typeof parsed.activeBoardId === 'string' && ownedBoardIds.includes(parsed.activeBoardId)
        ? parsed.activeBoardId
        : 'standard-board';

    const coins =
      typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) && parsed.coins >= 0
        ? Math.floor(parsed.coins)
        : RAW_DEFAULT_STATE.coins;

    const fmCoins =
      typeof parsed.fmCoins === 'number' && Number.isFinite(parsed.fmCoins) && parsed.fmCoins >= 0
        ? Math.floor(parsed.fmCoins)
        : 0;

    const keys =
      typeof parsed.keys === 'number' && Number.isFinite(parsed.keys) && parsed.keys >= 0
        ? Math.floor(parsed.keys)
        : RAW_DEFAULT_STATE.keys;

    const hoverboards =
      typeof parsed.hoverboards === 'number' &&
      Number.isFinite(parsed.hoverboards) &&
      parsed.hoverboards >= 0
        ? Math.floor(parsed.hoverboards)
        : RAW_DEFAULT_STATE.hoverboards;

    const selectedMapId: MapId = normalizeMapId(parsed.selectedMapId);
    const selectedModeId: GameModeId = normalizeModeId(parsed.selectedModeId);

    const upgradeLevels: UpgradeLevels = { ...DEFAULT_UPGRADE_LEVELS };
    if (parsed.upgradeLevels && typeof parsed.upgradeLevels === 'object') {
      for (const spec of UPGRADES_CATALOG) {
        const val = parsed.upgradeLevels[spec.id];
        if (typeof val === 'number' && Number.isFinite(val)) {
          upgradeLevels[spec.id] = Math.min(spec.maxLevel, Math.max(1, Math.floor(val)));
        }
      }
    }

    const bestScore =
      typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) && parsed.bestScore >= 0
        ? Math.floor(parsed.bestScore)
        : 0;

    const bestNoCoinTimeSec =
      typeof parsed.bestNoCoinTimeSec === 'number' &&
      Number.isFinite(parsed.bestNoCoinTimeSec) &&
      parsed.bestNoCoinTimeSec >= 0
        ? Number(parsed.bestNoCoinTimeSec.toFixed(2))
        : 0;

    const bestNoCoinDistance =
      typeof parsed.bestNoCoinDistance === 'number' &&
      Number.isFinite(parsed.bestNoCoinDistance) &&
      parsed.bestNoCoinDistance >= 0
        ? Math.floor(parsed.bestNoCoinDistance)
        : 0;

    const totalRuns =
      typeof parsed.totalRuns === 'number' && Number.isFinite(parsed.totalRuns) && parsed.totalRuns >= 0
        ? Math.floor(parsed.totalRuns)
        : 0;

    const totalDistance =
      typeof parsed.totalDistance === 'number' && Number.isFinite(parsed.totalDistance) && parsed.totalDistance >= 0
        ? Math.floor(parsed.totalDistance)
        : 0;

    const rankPoints =
      typeof parsed.rankPoints === 'number' && Number.isFinite(parsed.rankPoints) && parsed.rankPoints >= 0
        ? Math.floor(parsed.rankPoints)
        : 0;

    const badges = Array.isArray(parsed.badges)
      ? parsed.badges.filter((b): b is string => typeof b === 'string')
      : [];

    const redeemedCodes = Array.isArray(parsed.redeemedCodes)
      ? parsed.redeemedCodes.filter((c): c is string => typeof c === 'string')
      : [];

    const adventClaimedDays = Array.isArray(parsed.adventClaimedDays)
      ? parsed.adventClaimedDays.filter(
          (d): d is number => typeof d === 'number' && d >= 1 && d <= 24,
        )
      : [];

    const rawAdv = parsed.adventProgress ?? ({} as Partial<AdventMissionProgress>);
    const adventProgress: AdventMissionProgress = {
      bestClassicCoinsInRun: Math.max(0, Math.floor(rawAdv.bestClassicCoinsInRun ?? 0)),
      bestNoCoinSeconds: Math.max(0, Number(rawAdv.bestNoCoinSeconds ?? 0)),
      totalRoofRolls: Math.max(0, Math.floor(rawAdv.totalRoofRolls ?? 0)),
      totalIceRailHits: Math.max(0, Math.floor(rawAdv.totalIceRailHits ?? 0)),
      totalHoverboardUses: Math.max(0, Math.floor(rawAdv.totalHoverboardUses ?? 0)),
      bestSpeedRushDistance: Math.max(0, Math.floor(rawAdv.bestSpeedRushDistance ?? 0)),
      totalMysteryBoxes: Math.max(0, Math.floor(rawAdv.totalMysteryBoxes ?? 0)),
      totalDistance: Math.max(0, Math.floor(rawAdv.totalDistance ?? 0)),
    };

    const christmasGiftClaimed = Boolean(parsed.christmasGiftClaimed);
    const silvesterGiftClaimed = Boolean(parsed.silvesterGiftClaimed);
    const trainingConfig: TrainingConfig = normalizeTrainingConfig(parsed.trainingConfig);

    const playerName =
      typeof parsed.playerName === 'string' && parsed.playerName.trim().length > 0
        ? parsed.playerName.trim().slice(0, 18)
        : 'Runner';

    const friendId =
      typeof parsed.friendId === 'string' && /^FM-\d{4,6}$/.test(parsed.friendId)
        ? parsed.friendId
        : generateGuestFriendId();

    const ps = parsed.portalSettings ?? ({} as Partial<PortalSettings>);
    const portalSettings: PortalSettings = {
      generalSensitivity:
        typeof ps.generalSensitivity === 'number' && Number.isFinite(ps.generalSensitivity)
          ? Math.max(0.5, Math.min(5, ps.generalSensitivity))
          : DEFAULT_PORTAL_SETTINGS.generalSensitivity,
      graphicsQuality:
        ps.graphicsQuality === 'low' ||
        ps.graphicsQuality === 'medium' ||
        ps.graphicsQuality === 'high' ||
        ps.graphicsQuality === 'ultra'
          ? ps.graphicsQuality
          : DEFAULT_PORTAL_SETTINGS.graphicsQuality,
      audioEnabled:
        typeof ps.audioEnabled === 'boolean' ? ps.audioEnabled : DEFAULT_PORTAL_SETTINGS.audioEnabled,
      audioVolume:
        typeof ps.audioVolume === 'number' && Number.isFinite(ps.audioVolume)
          ? Math.max(0, Math.min(1, ps.audioVolume))
          : DEFAULT_PORTAL_SETTINGS.audioVolume,
      snowfallEnabled:
        typeof ps.snowfallEnabled === 'boolean'
          ? ps.snowfallEnabled
          : DEFAULT_PORTAL_SETTINGS.snowfallEnabled,
      winterMusicEnabled:
        typeof ps.winterMusicEnabled === 'boolean'
          ? ps.winterMusicEnabled
          : DEFAULT_PORTAL_SETTINGS.winterMusicEnabled,
      streamerMode:
        typeof ps.streamerMode === 'boolean' ? ps.streamerMode : DEFAULT_PORTAL_SETTINGS.streamerMode,
      lowSpecMode:
        typeof ps.lowSpecMode === 'boolean' ? ps.lowSpecMode : DEFAULT_PORTAL_SETTINGS.lowSpecMode,
    };

    const gs = parsed.gameSettings ?? ({} as Partial<SubwayGameSettings>);
    const kb = gs.keybindings ?? ({} as Partial<KeyBindings>);
    const gameSettings: SubwayGameSettings = {
      sensitivity:
        typeof gs.sensitivity === 'number' && Number.isFinite(gs.sensitivity)
          ? Math.max(0.5, Math.min(5, gs.sensitivity))
          : portalSettings.generalSensitivity,
      viewDistance:
        gs.viewDistance === 'near' || gs.viewDistance === 'medium' || gs.viewDistance === 'far'
          ? gs.viewDistance
          : DEFAULT_GAME_SETTINGS.viewDistance,
      speedLimit:
        typeof gs.speedLimit === 'number' && Number.isFinite(gs.speedLimit)
          ? Math.max(16, Math.min(42, gs.speedLimit))
          : null,
      keybindings: {
        left: typeof kb.left === 'string' && kb.left ? kb.left : DEFAULT_KEYBINDINGS.left,
        right: typeof kb.right === 'string' && kb.right ? kb.right : DEFAULT_KEYBINDINGS.right,
        jump: typeof kb.jump === 'string' && kb.jump ? kb.jump : DEFAULT_KEYBINDINGS.jump,
        slide: typeof kb.slide === 'string' && kb.slide ? kb.slide : DEFAULT_KEYBINDINGS.slide,
        hoverboard:
          typeof kb.hoverboard === 'string' && kb.hoverboard
            ? kb.hoverboard
            : DEFAULT_KEYBINDINGS.hoverboard,
      },
    };

    const candidate: PortalState = {
      coins,
      fmCoins,
      keys,
      hoverboards,
      activeSkinId,
      ownedSkinIds,
      activeBoardId,
      ownedBoardIds,
      selectedMapId,
      selectedModeId,
      upgradeLevels,
      bestScore,
      bestNoCoinTimeSec,
      bestNoCoinDistance,
      totalRuns,
      totalDistance,
      rankPoints,
      badges,
      redeemedCodes,
      adventClaimedDays,
      adventProgress,
      christmasGiftClaimed,
      silvesterGiftClaimed,
      trainingConfig,
      playerName,
      friendId,
      portalSettings,
      gameSettings,
      integrityHash: typeof parsed.integrityHash === 'string' ? parsed.integrityHash : '',
    };

    // V1.3-Signatur prüfen; bestehende V1.2-Spielstände werden verlustfrei migriert.
    if (!verifyStateIntegrity(candidate)) {
      const legacyValid =
        typeof parsed.integrityHash === 'string' &&
        parsed.integrityHash === computeLegacyV12IntegrityHash(candidate);
      if (!legacyValid) {
        return cloneDefault();
      }
      return withIntegritySignature(candidate);
    }

    return candidate;
  } catch {
    return cloneDefault();
  }
}

export { MAIN_GAME };
