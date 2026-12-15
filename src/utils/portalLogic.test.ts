import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADVENT_CHAPTERS,
  CHRISTMAS_EVE_TARGET_MS,
  getChristmasCountdown,
  getUnlockedAdventMaxDay,
} from '../data/adventCalendar';
import {
  signAccountBalance,
  verifyAccountSignature,
} from '../server/security';
import {
  HOVERBOARDS_CATALOG,
  MAIN_GAME,
  SKINS_CATALOG,
  getRankTier,
} from '../data/catalog';
import {
  GAME_MODES,
  HOVERBOARD_PACK_AMOUNT,
  HOVERBOARD_PACK_COST_COINS,
  KEY_PACK_AMOUNT,
  KEY_PACK_COST_COINS,
  MAPS_CATALOG,
  getMagnetRadius,
  getPowerUpDuration,
  normalizeMapId,
  normalizeModeId,
} from '../data/maps';
import {
  MAX_VISIBLE_GHOST_PEERS,
  MULTIPLAYER_SPAWN_STAGGER_SEC,
  computePlacementRank,
  computeStaggeredStartAssignment,
  normalizeRoomCode,
  sanitizePlayerName,
  selectVisibleGhostPeers,
  type RemotePlayerState,
} from './multiplayerProtocol';
import {
  DEFAULT_KEYBINDINGS,
  DEFAULT_PORTAL_STATE,
  PORTAL_VERSION,
  buyHoverboardPack,
  buyKeyPack,
  buyOrEquipBoard,
  buyOrEquipSkin,
  buyUpgrade,
  canBuySkin,
  claimAdventDayReward,
  claimChristmasMegaGift,
  consumeHoverboardFromState,
  consumeKeyForRevive,
  creditKeys,
  creditValidatedRunRewards,
  formatDurationMs,
  formatFmCoins,
  formatKeyCodeLabel,
  formatNormalCoins,
  getEffectiveCameraAndFog,
  getGraphicsTierConfig,
  getReviveKeyCost,
  matchesGameSearch,
  parsePortalState,
  parseTabParam,
  redeemFrostVaultCode,
  validateRunPlausibility,
  verifyStateIntegrity,
  withIntegritySignature,
} from './portalLogic';

test('MAIN_GAME is Subway Surfers: FM Winter V1.2 with Winter Wonderland & 7 city maps', () => {
  assert.equal(MAIN_GAME.title, 'Subway Surfers: FM Winter V1.2');
  assert.equal(MAIN_GAME.statusLabel, 'V1.2');
  assert.equal(PORTAL_VERSION, 'V1.2');
  assert.equal(MAPS_CATALOG.length, 7);
  assert.deepEqual(
    MAPS_CATALOG.map((m) => m.id),
    ['winter-wonderland', 'berlin', 'barcelona', 'paris', 'new-york', 'london', 'muenchen'],
  );
  assert.equal(normalizeMapId('copenhagen'), 'berlin');
  assert.equal(normalizeMapId('neon-night'), 'paris');
  assert.equal(normalizeModeId('no-coin-training'), 'no-coin');

  const noCoinMode = GAME_MODES.find((m) => m.id === 'no-coin')!;
  assert.equal(noCoinMode.allowCoinsToCollect, false);
  assert.equal(noCoinMode.allowRevives, false);
});

test('currency formatting, duration timer formatting, and keybindings work cleanly', () => {
  assert.equal(formatNormalCoins(1250), '1.250 Münzen');
  assert.equal(formatFmCoins(350), '350 FM');
  assert.equal(formatFmCoins(-5), '0 FM');
  assert.equal(formatDurationMs(65.42), '01:05.42');
  assert.equal(formatKeyCodeLabel('Space'), 'Leertaste');
  assert.equal(formatKeyCodeLabel('KeyA'), 'A');
  assert.equal(DEFAULT_KEYBINDINGS.hoverboard, 'Space');
});

test('strict dual-currency separation prevents buying FM premium skins with normal coins', () => {
  const streetClassic = SKINS_CATALOG.find((s) => s.id === 'street-classic')!;
  const cyberSanta = SKINS_CATALOG.find((s) => s.id === 'cyber-santa')!;
  const sledBoard = HOVERBOARDS_CATALOG.find((b) => b.id === 'sled-board')!;

  // DEFAULT_PORTAL_STATE starts with 400 normal coins and 0 FM coins
  assert.equal(DEFAULT_PORTAL_STATE.coins, 400);
  assert.equal(DEFAULT_PORTAL_STATE.fmCoins, 0);
  assert.equal(canBuySkin(DEFAULT_PORTAL_STATE, streetClassic), true);
  assert.equal(canBuySkin(DEFAULT_PORTAL_STATE, cyberSanta), false);

  // Even with 10000 normal coins, FM premium skins/boards cannot be bought without FM coins
  const richNormal = withIntegritySignature({ ...DEFAULT_PORTAL_STATE, coins: 10000, fmCoins: 0 });
  assert.equal(buyOrEquipSkin(richNormal, cyberSanta).ownedSkinIds.includes('cyber-santa'), false);
  assert.equal(buyOrEquipBoard(richNormal, sledBoard).ownedBoardIds.includes('sled-board'), false);

  // With sufficient FM coins, premium skin & board unlock and deduct only fmCoins
  const withFm = withIntegritySignature({ ...DEFAULT_PORTAL_STATE, fmCoins: 400 });
  const boughtSkin = buyOrEquipSkin(withFm, cyberSanta);
  assert.equal(boughtSkin.fmCoins, 400 - cyberSanta.price);
  assert.equal(boughtSkin.coins, withFm.coins);
  assert.equal(boughtSkin.activeSkinId, 'cyber-santa');

  const boughtBoard = buyOrEquipBoard(boughtSkin, sledBoard);
  assert.equal(boughtBoard.fmCoins, 400 - cyberSanta.price - sledBoard.price);
  assert.equal(boughtBoard.activeBoardId, 'sled-board');
});

test('integrity hash rejects tampered localStorage currency states', () => {
  assert.equal(verifyStateIntegrity(DEFAULT_PORTAL_STATE), true);

  const validJson = JSON.stringify(DEFAULT_PORTAL_STATE);
  assert.equal(parsePortalState(validJson).coins, DEFAULT_PORTAL_STATE.coins);

  // Tamper FM coins without updating integrityHash
  const tampered = { ...DEFAULT_PORTAL_STATE, fmCoins: 99999 };
  assert.equal(verifyStateIntegrity(tampered), false);
  const recovered = parsePortalState(JSON.stringify(tampered));
  assert.equal(recovered.fmCoins, 0);
  assert.equal(verifyStateIntegrity(recovered), true);
});

test('anti-cheat plausibility validation blocks impossible coin spikes, speeds, and no-coin cheating', () => {
  assert.equal(
    validateRunPlausibility({
      modeId: 'classic',
      durationSec: 45,
      distance: 900,
      coinsEarned: 120,
      fmDropsEarned: 1,
      maxSpeedKmh: 110,
    }).valid,
    true,
  );

  assert.equal(
    validateRunPlausibility({
      modeId: 'classic',
      durationSec: 10,
      distance: 150,
      coinsEarned: 5000,
      fmDropsEarned: 0,
      maxSpeedKmh: 90,
    }).valid,
    false,
  );

  assert.equal(
    validateRunPlausibility({
      modeId: 'classic',
      durationSec: 30,
      distance: 500,
      coinsEarned: 20,
      fmDropsEarned: 0,
      maxSpeedKmh: 240,
    }).valid,
    false,
  );

  assert.equal(
    validateRunPlausibility({
      modeId: 'no-coin',
      durationSec: 30,
      distance: 500,
      coinsEarned: 1,
      fmDropsEarned: 0,
      maxSpeedKmh: 90,
    }).valid,
    false,
  );

  const rejected = creditValidatedRunRewards(DEFAULT_PORTAL_STATE, {
    modeId: 'classic',
    durationSec: 5,
    distance: 4000,
    score: 999999,
    coinsEarned: 9999,
    fmDropsEarned: 50,
    maxSpeedKmh: 300,
  });
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.state.coins, DEFAULT_PORTAL_STATE.coins);

  const accepted = creditValidatedRunRewards(DEFAULT_PORTAL_STATE, {
    modeId: 'no-coin',
    durationSec: 52.4,
    distance: 920,
    score: 9200,
    coinsEarned: 0,
    fmDropsEarned: 0,
    maxSpeedKmh: 105,
    roofRolls: 6,
  });
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.state.bestNoCoinTimeSec, 52.4);
  assert.equal(accepted.state.adventProgress.totalRoofRolls, 6);
});

test('24-chapter advent calendar enforces dates, missions, Frost Vault 1x limit, and Christmas Eve Mega Gift', () => {
  assert.equal(ADVENT_CHAPTERS.length, 24);
  const dec14 = new Date(2026, 11, 14, 12, 0, 0);
  assert.equal(getUnlockedAdventMaxDay(dec14), 14);

  // Future door (Day 20 on Dec 14) blocked
  const futureAttempt = claimAdventDayReward(DEFAULT_PORTAL_STATE, 20, dec14);
  assert.equal(futureAttempt.ok, false);

  // Day 1 blocked before mission complete
  const incompleteAttempt = claimAdventDayReward(DEFAULT_PORTAL_STATE, 1, dec14);
  assert.equal(incompleteAttempt.ok, false);

  // Complete Day 1 mission via run stats -> claim Day 1 reward cleanly
  const progressed = creditValidatedRunRewards(DEFAULT_PORTAL_STATE, {
    modeId: 'classic',
    durationSec: 30,
    distance: 550,
    score: 6000,
    coinsEarned: 45,
    fmDropsEarned: 0,
    maxSpeedKmh: 90,
  }).state;
  const claimedDay1 = claimAdventDayReward(progressed, 1, dec14);
  assert.equal(claimedDay1.ok, true);
  assert.ok(claimedDay1.state.adventClaimedDays.includes(1));
  assert.ok(claimedDay1.state.coins > progressed.coins);

  // Double-claim blocked
  assert.equal(claimAdventDayReward(claimedDay1.state, 1, dec14).ok, false);

  // Geheimer Frost-Tresor codes (1x per account)
  const redeemed = redeemFrostVaultCode(claimedDay1.state, 'frost26');
  assert.equal(redeemed.ok, true);
  assert.equal(redeemed.state.fmCoins, claimedDay1.state.fmCoins + 65);
  assert.equal(redeemFrostVaultCode(redeemed.state, 'FROST26').ok, false);

  // Heiligabend Mega-Geschenk locked before 24.12.2026 18:00, unlocked after
  const beforeEve = CHRISTMAS_EVE_TARGET_MS - 60_000;
  assert.equal(getChristmasCountdown(beforeEve).expired, false);
  assert.equal(claimChristmasMegaGift(redeemed.state, beforeEve).ok, false);

  const afterEve = CHRISTMAS_EVE_TARGET_MS + 5_000;
  assert.equal(getChristmasCountdown(afterEve).expired, true);
  const megaClaimed = claimChristmasMegaGift(redeemed.state, afterEve);
  assert.equal(megaClaimed.ok, true);
  assert.ok(megaClaimed.state.ownedSkinIds.includes('heiligabend-legendaer'));
  assert.ok(megaClaimed.state.ownedBoardIds.includes('ice-crystal-board'));
  assert.equal(megaClaimed.state.fmCoins, redeemed.state.fmCoins + 300);

  // Every chapter 1..24 must have 4-6 sentences
  for (const ch of ADVENT_CHAPTERS) {
    const joined = ch.storyParagraphs.join(' ');
    const sentences = joined
      .split(/(?<=[.!?])[“"»]?\s+(?=[A-ZÄÖÜ„])/)
      .filter((s) => s.trim().length > 0);
    assert.ok(
      sentences.length >= 4 && sentences.length <= 6,
      `Day ${ch.day} expected 4-6 sentences, got ${sentences.length}`,
    );
  }
});

test('continuation run reports avoid double-counting totalRuns and HMAC rejects server balance tampering', () => {
  const firstSegment = creditValidatedRunRewards(DEFAULT_PORTAL_STATE, {
    modeId: 'classic',
    durationSec: 25,
    distance: 420,
    score: 4200,
    coinsEarned: 30,
    fmDropsEarned: 0,
    maxSpeedKmh: 92,
  });
  assert.equal(firstSegment.accepted, true);
  assert.equal(firstSegment.state.totalRuns, 1);

  const continued = creditValidatedRunRewards(firstSegment.state, {
    modeId: 'classic',
    durationSec: 20,
    distance: 350,
    score: 7900,
    coinsEarned: 22,
    fmDropsEarned: 0,
    maxSpeedKmh: 102,
    isContinuation: true,
    totalScore: 7900,
    totalDurationSec: 45,
    totalCoinsInRun: 52,
    totalDistanceInRun: 770,
  });
  assert.equal(continued.accepted, true);
  assert.equal(continued.state.totalRuns, 1);
  assert.equal(continued.state.coins, DEFAULT_PORTAL_STATE.coins + 52);
  assert.equal(continued.state.bestScore, 7900);

  const payload = {
    id: 'usr_test_1',
    coins: 400,
    fmCoins: 20,
    keys: 3,
    hoverboards: 4,
    rankPoints: 120,
    ownedSkinIds: ['old-school'],
    ownedBoardIds: ['standard-board'],
  };
  const sig = signAccountBalance(payload);
  assert.equal(verifyAccountSignature(payload, sig), true);
  assert.equal(verifyAccountSignature({ ...payload, fmCoins: 999 }, sig), false);
  assert.equal(verifyAccountSignature({ ...payload, coins: 99999 }, sig), false);
});

test('upgrades, key packs, and hoverboard packs deduct normal coins accurately', () => {
  assert.equal(getReviveKeyCost(0), 1);
  assert.equal(getReviveKeyCost(1), 2);
  assert.equal(getReviveKeyCost(2), 4);

  const baseShort = getPowerUpDuration('jetpack-short', DEFAULT_PORTAL_STATE.upgradeLevels);
  const baseLong = getPowerUpDuration('jetpack-long', DEFAULT_PORTAL_STATE.upgradeLevels);
  assert.ok(baseLong > baseShort * 2);

  const upgraded = buyUpgrade(DEFAULT_PORTAL_STATE, 'jetpack');
  assert.equal(upgraded.upgradeLevels.jetpack, 2);
  assert.equal(upgraded.coins, 250);
  assert.ok(getMagnetRadius({ ...DEFAULT_PORTAL_STATE.upgradeLevels, magnet: 3 }) > getMagnetRadius(DEFAULT_PORTAL_STATE.upgradeLevels));

  const boughtKeys = buyKeyPack(DEFAULT_PORTAL_STATE);
  assert.equal(boughtKeys.keys, DEFAULT_PORTAL_STATE.keys + KEY_PACK_AMOUNT);
  assert.equal(boughtKeys.coins, DEFAULT_PORTAL_STATE.coins - KEY_PACK_COST_COINS);

  const boughtBoards = buyHoverboardPack(boughtKeys);
  assert.equal(boughtBoards.hoverboards, DEFAULT_PORTAL_STATE.hoverboards + HOVERBOARD_PACK_AMOUNT);
  assert.equal(boughtBoards.coins, boughtKeys.coins - HOVERBOARD_PACK_COST_COINS);

  const pickedUp = creditKeys(DEFAULT_PORTAL_STATE, 2);
  assert.equal(pickedUp.keys, DEFAULT_PORTAL_STATE.keys + 2);
  assert.ok(consumeKeyForRevive(pickedUp, 2));
  assert.ok(consumeHoverboardFromState(DEFAULT_PORTAL_STATE));
});

test('scalable mega-multiplayer ghost culling caps visible peers at 8 and ranks accurately', () => {
  const p0 = computeStaggeredStartAssignment(0);
  const p1 = computeStaggeredStartAssignment(1);
  const p2 = computeStaggeredStartAssignment(2);
  assert.equal(p0.spawnDelaySec, 0);
  assert.equal(p1.spawnDelaySec, MULTIPLAYER_SPAWN_STAGGER_SEC);
  assert.notEqual(p0.spawnLane, p1.spawnLane);
  assert.notEqual(p1.spawnLane, p2.spawnLane);

  const fakeLobby: RemotePlayerState[] = Array.from({ length: 120 }, (_, i) => ({
    id: `p-${i}`,
    name: `Runner-${i}`,
    skinId: 'old-school',
    boardId: 'standard-board',
    isHost: i === 0,
    connected: true,
    alive: i < 100, // 20 eliminated
    x: 0,
    y: 0,
    lane: 0,
    distance: 500 + (i - 50) * 1.5,
    score: 5000,
    coins: 10,
    stumble: false,
    jetpack: false,
    finishedReason: i < 100 ? null : 'crash',
    spawnDelaySec: 0,
    spawnLane: 0,
  }));

  const visible = selectVisibleGhostPeers(fakeLobby, 'p-50', 500, MAX_VISIBLE_GHOST_PEERS);
  assert.equal(visible.length, MAX_VISIBLE_GHOST_PEERS);
  assert.equal(visible.some((p) => p.id === 'p-50'), false);
  assert.equal(visible.every((p) => p.alive), true);

  const placement = computePlacementRank(fakeLobby, 'p-50', 500, true);
  assert.equal(placement.totalCount, 120);
  assert.equal(placement.aliveCount, 100);
  assert.ok(placement.rank >= 1 && placement.rank <= 100);
});

test('graphics tiers disable shadows and particles on low/medium and enable full effects on high/ultra', () => {
  const low = getGraphicsTierConfig('low');
  const med = getGraphicsTierConfig('medium');
  const high = getGraphicsTierConfig('high');
  const ultra = getGraphicsTierConfig('ultra');

  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.particlesEnabled, false);
  assert.equal(low.snowParticlesEnabled, false);
  assert.equal(low.extraLightsEnabled, false);
  assert.equal(low.auroraEnabled, false);

  assert.equal(med.shadowsEnabled, false);
  assert.equal(med.particlesEnabled, false);
  assert.equal(med.snowParticlesEnabled, false);
  assert.equal(med.auroraEnabled, false);

  assert.equal(high.shadowsEnabled, true);
  assert.equal(high.shadowMapSize, 1024);
  assert.equal(high.particlesEnabled, true);
  assert.equal(high.snowParticlesEnabled, true);
  assert.equal(high.reflectionsEnabled, true);
  assert.equal(high.auroraEnabled, true);

  assert.equal(ultra.shadowsEnabled, true);
  assert.equal(ultra.shadowMapSize, 2048);
  assert.equal(ultra.maxPixelRatio, 2.0);
  assert.equal(ultra.particlesEnabled, true);
  assert.equal(ultra.snowParticlesEnabled, true);
  assert.equal(ultra.reflectionsEnabled, true);
  assert.equal(ultra.auroraEnabled, true);

  const camLow = getEffectiveCameraAndFog('low', 'far');
  const camHigh = getEffectiveCameraAndFog('high', 'far');
  const camUltra = getEffectiveCameraAndFog('ultra', 'far');
  assert.ok(camHigh.farPlane > camLow.farPlane);
  assert.ok(camUltra.farPlane > camHigh.farPlane);

  assert.equal(parseTabParam('advent'), 'advent');
  assert.equal(parseTabParam('admin'), 'admin');
  assert.equal(normalizeRoomCode(' fm-win9 '), 'FMWIN9');
  assert.equal(sanitizePlayerName('   '), 'Runner');
  assert.equal(matchesGameSearch(MAIN_GAME, 'Winter'), true);
  assert.equal(getRankTier(2600).name, 'FM-Champion');
});
