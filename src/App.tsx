import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { AdventCalendarModal } from './components/AdventCalendarModal';
import { AuthModal } from './components/AuthModal';
import { FriendsModal } from './components/FriendsModal';
import { GamesHub } from './components/GamesHub';
import { GtaFmGame } from './components/GtaFmGame';
import { MapBuilder } from './components/MapBuilder';
import { MultiplayerModal } from './components/MultiplayerModal';
import { PortalSettings } from './components/PortalSettings';
import { SilvesterHub } from './components/SilvesterHub';
import { SkinsLocker } from './components/SkinsLocker';
import { SnowfallOverlay } from './components/SnowfallOverlay';
import { SubwayLobby } from './components/SubwayLobby';
import { SubwayRunnerGame, type RunCompletionReport } from './components/SubwayRunnerGame';
import { TopNav } from './components/TopNav';
import type { HoverboardItem, SkinOutfitItem } from './data/catalog';
import {
  normalizeMapId,
  normalizeModeId,
  normalizeTrainingConfig,
  type GameModeId,
  type MapId,
  type TrainingConfig,
  type UpgradeId,
} from './data/maps';
import { getSilvesterStatus } from './data/silvester';
import { MultiplayerClient } from './game/multiplayerClient';
import {
  getSeasonalEventSnapshot,
  getWeeklyQuestProgress,
  recordWeeklyQuestProgress,
} from './game/eventEngine';
import { DEFAULT_LIVE_EVENTS, type LiveEventsConfig } from './game/runnerRules';
import {
  buyOrEquipServerBoard,
  buyOrEquipServerSkin,
  buyServerPack,
  buyServerUpgrade,
  claimServerAdventDay,
  claimServerChristmasGift,
  claimServerSilvesterGift,
  consumeServerItem,
  fetchAdminRuntimeConfig,
  fetchCurrentAccount,
  getStoredAdminRuntimeConfig,
  logoutAccount,
  getOfflineSessionAccount,
  isOfflineAccount,
  redeemServerCode,
  submitServerRunReport,
  storeAdminRuntimeConfig,
  syncOfflineAccountFromPortalState,
  type ServerAccountProfile,
} from './portal/apiClient';
import {
  normalizeRoomCode,
  sanitizePlayerName,
  type PodiumEntry,
  type RoomSnapshot,
  type StreamerPrizeConfig,
} from './utils/multiplayerProtocol';
import {
  DEFAULT_PORTAL_STATE,
  STORAGE_KEY,
  buyHoverboardPack,
  buyKeyPack,
  buyOrEquipBoard,
  buyOrEquipSkin,
  buyUpgrade,
  claimAdventDayReward,
  claimChristmasMegaGift,
  claimSilvesterGift,
  consumeHoverboardFromState,
  consumeKeyForRevive,
  creditKeys,
  creditValidatedRunRewards,
  getBoardById,
  getGraphicsTierConfig,
  getSkinById,
  isGtaFmAdmin,
  parsePortalState,
  parseTabParam,
  readStoredPortalStateRaw,
  redeemFrostVaultCode,
  withIntegritySignature,
  type NavTab,
  type PortalSettings as PortalSettingsConfig,
  type PortalState,
  type SubwayGameSettings,
} from './utils/portalLogic';
import { startGlobalErrorMonitor } from './utils/errorMonitor';
import {
  normalizeAdminRuntimeConfig,
  type AdminRuntimeConfig,
} from './utils/adminRuntimeConfig';

type AppScreen = 'portal' | 'lobby' | 'playing' | 'gta-fm';

function mergeServerAccountIntoPortalState(
  prev: PortalState,
  acc: ServerAccountProfile,
): PortalState {
  return withIntegritySignature({
    ...prev,
    coins: acc.coins,
    fmCoins: acc.fmCoins,
    keys: acc.keys,
    hoverboards: acc.hoverboards,
    activeSkinId: acc.activeSkinId,
    ownedSkinIds: acc.ownedSkinIds,
    activeBoardId: acc.activeBoardId,
    ownedBoardIds: acc.ownedBoardIds,
    upgradeLevels: acc.upgradeLevels,
    bestScore: acc.bestScore,
    bestNoCoinTimeSec: acc.bestNoCoinTimeSec,
    bestNoCoinDistance: acc.bestNoCoinDistance,
    totalRuns: acc.runsPlayed,
    totalDistance: acc.totalDistance,
    rankPoints: acc.rankPoints,
    badges: acc.badges,
    redeemedCodes: acc.redeemedCodes,
    adventClaimedDays: acc.adventClaimedDays,
    adventProgress: acc.adventProgress,
    christmasGiftClaimed: acc.christmasGiftClaimed,
    silvesterGiftClaimed: acc.silvesterGiftClaimed,
    playerName: acc.username,
    friendId: acc.friendId,
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return parseTabParam(params.get('tab'));
    }
    return 'home';
  });

  const [autoStartParam] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('autostart') === '1';
    }
    return false;
  });

  const [inviteRoomCode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return normalizeRoomCode(params.get('room') ?? '');
    }
    return '';
  });

  const [screen, setScreen] = useState<AppScreen>(() => (autoStartParam ? 'playing' : 'portal'));
  const [searchQuery, setSearchQuery] = useState('');
  const [multiplayerOpen, setMultiplayerOpen] = useState<boolean>(() => inviteRoomCode.length >= 4);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authUser, setAuthUser] = useState<ServerAccountProfile | null>(null);

  const [portalState, setPortalState] = useState<PortalState>(() => {
    if (typeof window === 'undefined') return { ...DEFAULT_PORTAL_STATE };
    const base = parsePortalState(readStoredPortalStateRaw());
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');
    const mapParam = params.get('map');
    if (modeParam || mapParam) {
      return withIntegritySignature({
        ...base,
        selectedModeId: modeParam ? normalizeModeId(modeParam) : base.selectedModeId,
        selectedMapId: mapParam ? normalizeMapId(mapParam) : base.selectedMapId,
      });
    }
    return base;
  });

  const portalStateRef = useRef(portalState);
  portalStateRef.current = portalState;
  const authUserRef = useRef(authUser);
  authUserRef.current = authUser;

  const [adminRuntimeConfig, setAdminRuntimeConfig] = useState<AdminRuntimeConfig>(
    () => getStoredAdminRuntimeConfig(),
  );
  const [liveEvents, setLiveEvents] = useState<LiveEventsConfig>(() => ({
    ...DEFAULT_LIVE_EVENTS,
    ...(adminRuntimeConfig.liveEventsOverride ? adminRuntimeConfig.liveEvents : {}),
    spawnRateMultiplier: adminRuntimeConfig.gameplayOverride
      ? adminRuntimeConfig.spawnRateMultiplier
      : 1,
  }));
  const [seasonSnapshot, setSeasonSnapshot] = useState(() => getSeasonalEventSnapshot());
  const [mpConnected, setMpConnected] = useState(false);
  const [mpSelfId, setMpSelfId] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<RoomSnapshot | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [roomStartTick, setRoomStartTick] = useState(0);
  const [blizzardEvent, setBlizzardEvent] = useState<{
    untilMs: number;
    triggeredBy: string;
  } | null>(null);
  const [podiumPayload, setPodiumPayload] = useState<{
    winnerId: string;
    winnerName: string;
    prizeLabel: string;
    podium: PodiumEntry[];
  } | null>(null);

  const mpClient = useMemo(() => new MultiplayerClient(), []);

  const syncAccountFromServer = useCallback((acc: ServerAccountProfile) => {
    setAuthUser(acc);
    setPortalState((prev) => mergeServerAccountIntoPortalState(prev, acc));
  }, []);

  useEffect(() => startGlobalErrorMonitor(), []);

  useEffect(() => {
    let active = true;
    const offlineAccount = getOfflineSessionAccount();
    if (offlineAccount) {
      syncAccountFromServer(offlineAccount);
      return () => {
        active = false;
      };
    }
    // Geräte-Sitzung wiederherstellen: Wenn das HttpOnly-Cookie gültig ist,
    // bleibt man nach Reload oder erneutem Öffnen automatisch angemeldet.
    void fetchCurrentAccount()
      .then((res) => {
        if (active) syncAccountFromServer(res.account);
      })
      .catch(() => {
        // Keine gültige Sitzung auf diesem Gerät – normal als Gast weiter.
      });
    return () => {
      active = false;
    };
  }, [syncAccountFromServer]);

  useEffect(() => {
    const updateEvents = () => setSeasonSnapshot(getSeasonalEventSnapshot());
    const timer = window.setInterval(updateEvents, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    mpClient.setListener({
      onConnectionChange: (connected) => {
        setMpConnected(connected);
      },
      onWelcome: (id) => {
        setMpSelfId(id);
      },
      onRoomState: (room) => {
        setMpRoom(room ? { ...room, players: [...room.players] } : null);
        setMpError(null);
      },
      onRoomStarted: (room) => {
        setPodiumPayload(null);
        setMpRoom({ ...room, players: [...room.players] });
        setMpError(null);
        setMultiplayerOpen(false);
        setScreen('playing');
        setRoomStartTick((prev) => prev + 1);
      },
      onPeerUpdate: () => {
        const latest = mpClient.getRoom();
        if (latest) {
          setMpRoom({ ...latest, players: [...latest.players] });
        }
      },
      onBlizzard: (untilMs, _cooldownUntilMs, triggeredBy) => {
        setBlizzardEvent({ untilMs, triggeredBy });
      },
      onPayout: (payload) => {
        setPodiumPayload(payload);
        if (authUserRef.current) {
          void fetchCurrentAccount()
            .then((res) => syncAccountFromServer(res.account))
            .catch(() => {});
        }
      },
      onKicked: (message) => {
        setMpRoom(null);
        setMpError(message);
        setScreen('lobby');
      },
      onRestored: (room) => {
        setMpRoom({ ...room, players: [...room.players] });
        setMpError(null);
        setMultiplayerOpen(false);
        if (room.status === 'running') {
          setPodiumPayload(null);
          setScreen('playing');
          setRoomStartTick((prev) => prev + 1);
        } else {
          setScreen('lobby');
        }
      },
      onError: (msg) => {
        setMpError(msg);
      },
    });
    mpClient.connect();

    return () => {
      mpClient.dispose();
    };
  }, [mpClient, syncAccountFromServer]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(portalState));
    } catch {
      // ignore
    }
    if (authUser) syncOfflineAccountFromPortalState(authUser.id, portalState);
  }, [authUser, portalState]);

  useEffect(() => {
    if (screen !== 'playing') {
      document.body.dataset.state = screen;
    }
  }, [screen]);

  useEffect(() => {
    const modeLabel =
      screen === 'playing'
        ? `Subway Surfers (${portalState.selectedModeId})`
        : screen === 'gta-fm'
          ? 'GTA FM (Etappe 1)'
          : screen === 'lobby'
            ? 'Subway Lobby'
            : 'FM Plays Portal';
    mpClient.identify(modeLabel);
  }, [screen, portalState.selectedModeId, authUser?.id, mpClient]);

  const isAdminUser = authUser?.role === 'admin';
  const effectiveTab: NavTab =
    activeTab === 'admin' && !isAdminUser ? 'home' : activeTab;
  const gtaFmAdmin = isGtaFmAdmin(authUser);

  // GTA FM ist aktuell eine Admin-Beta: sofort raus, wenn die Admin-Sitzung endet.
  useEffect(() => {
    if (screen === 'gta-fm' && !gtaFmAdmin) {
      setScreen('portal');
      setActiveTab('home');
    }
  }, [screen, gtaFmAdmin]);

  const activeSkin = getSkinById(portalState.activeSkinId);
  const activeBoard = getBoardById(portalState.activeBoardId);
  const winterActive =
    adminRuntimeConfig.winterOverride === 'on' ||
    (adminRuntimeConfig.winterOverride === 'auto' && seasonSnapshot.winterActive);
  const lowSpecMode = portalState.portalSettings.lowSpecMode;
  const silvesterStatus = getSilvesterStatus();
  const snowfallEnabled =
    portalState.portalSettings.snowfallEnabled &&
    !lowSpecMode &&
    (!adminRuntimeConfig.settingsOverride || adminRuntimeConfig.snowfallEnabled) &&
    (winterActive || !seasonSnapshot.winterActive);
  const festiveFxEnabled =
    !lowSpecMode && (winterActive || silvesterStatus.festiveSeason || silvesterStatus.unlocked);

  const handleToggleLiveEvent = (key: keyof LiveEventsConfig) => {
    setLiveEvents((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleBuyOrEquipSkin = (skin: SkinOutfitItem) => {
    setPortalState((prev) => buyOrEquipSkin(prev, skin));
    if (authUser) {
      void buyOrEquipServerSkin(skin.id)
        .then((res) => syncAccountFromServer(res.account))
        .catch(() => {});
    }
  };

  const handleBuyOrEquipBoard = (board: HoverboardItem) => {
    setPortalState((prev) => buyOrEquipBoard(prev, board));
    if (authUser) {
      void buyOrEquipServerBoard(board.id)
        .then((res) => syncAccountFromServer(res.account))
        .catch(() => {});
    }
  };

  const handleBuyUpgrade = (upgradeId: UpgradeId) => {
    setPortalState((prev) => buyUpgrade(prev, upgradeId));
    if (authUser) {
      void buyServerUpgrade(upgradeId)
        .then((res) => syncAccountFromServer(res.account))
        .catch(() => {});
    }
  };

  const handleBuyKeyPack = () => {
    setPortalState((prev) => buyKeyPack(prev));
    if (authUser) {
      void buyServerPack('keys')
        .then((res) => syncAccountFromServer(res.account))
        .catch(() => {});
    }
  };

  const handleBuyHoverboardPack = () => {
    setPortalState((prev) => buyHoverboardPack(prev));
    if (authUser) {
      void buyServerPack('hoverboards')
        .then((res) => syncAccountFromServer(res.account))
        .catch(() => {});
    }
  };

  const lastRunReportPromiseRef = useRef<Promise<void>>(Promise.resolve());

  const handleSubmitRunReport = useCallback(
    (report: RunCompletionReport) => {
      if (report.modeId === 'training') return;
      recordWeeklyQuestProgress(getSeasonalEventSnapshot().rotation, report);
      setSeasonSnapshot(getSeasonalEventSnapshot());
      setPortalState((prev) => {
        const res = creditValidatedRunRewards(prev, report);
        return res.accepted ? res.state : prev;
      });
      if (authUserRef.current) {
        const job = submitServerRunReport(report)
          .then((res) => syncAccountFromServer(res.account))
          .catch(() => {});
        lastRunReportPromiseRef.current = job;
      }
    },
    [syncAccountFromServer],
  );

  const handleCollectKey = useCallback(() => {
    setPortalState((prev) => creditKeys(prev, 1));
  }, []);

  const handleConsumeHoverboard = useCallback((): boolean => {
    const next = consumeHoverboardFromState(portalStateRef.current);
    if (!next) return false;
    portalStateRef.current = next;
    setPortalState(next);
    if (authUserRef.current) {
      void consumeServerItem('hoverboard', 1)
        .then((res) => {
          setAuthUser(res.account);
          setPortalState((prev) =>
            withIntegritySignature({ ...prev, hoverboards: res.account.hoverboards }),
          );
        })
        .catch(() => {});
    }
    return true;
  }, []);

  const handleConsumeKey = useCallback((cost: number): boolean => {
    const next = consumeKeyForRevive(portalStateRef.current, cost);
    if (!next) return false;
    portalStateRef.current = next;
    setPortalState(next);
    if (authUserRef.current) {
      void lastRunReportPromiseRef.current
        .catch(() => {})
        .then(() => consumeServerItem('key', cost))
        .then((res) => {
          setAuthUser(res.account);
          setPortalState((prev) =>
            withIntegritySignature({ ...prev, keys: res.account.keys }),
          );
        })
        .catch(() => {});
    }
    return true;
  }, []);

  const handleClaimAdventDay = async (
    day: number,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (authUser) {
      if (!isOfflineAccount(authUser.id)) {
        try {
          const res = await claimServerAdventDay(day);
          syncAccountFromServer(res.account);
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Fehler beim Abholen.' };
        }
      }
    }
    const res = claimAdventDayReward(portalStateRef.current, day);
    if (res.ok) {
      setPortalState(res.state);
    }
    return { ok: res.ok, error: res.error };
  };

  const handleClaimMegaGift = async (): Promise<{ ok: boolean; error?: string }> => {
    if (authUser) {
      if (!isOfflineAccount(authUser.id)) {
        try {
          const res = await claimServerChristmasGift();
          syncAccountFromServer(res.account);
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Fehler beim Abholen.' };
        }
      }
    }
    const res = claimChristmasMegaGift(portalStateRef.current);
    if (res.ok) {
      setPortalState(res.state);
    }
    return { ok: res.ok, error: res.error };
  };

  const handleClaimSilvesterGift = async (): Promise<{ ok: boolean; error?: string }> => {
    if (authUser) {
      if (!isOfflineAccount(authUser.id)) {
        try {
          const res = await claimServerSilvesterGift();
          syncAccountFromServer(res.account);
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Fehler beim Abholen.' };
        }
      }
    }
    const res = claimSilvesterGift(portalStateRef.current);
    if (res.ok) {
      setPortalState(res.state);
    }
    return { ok: res.ok, error: res.error };
  };

  const handleUpdateTrainingConfig = useCallback((next: Partial<TrainingConfig>) => {
    setPortalState((prev) =>
      withIntegritySignature({
        ...prev,
        trainingConfig: normalizeTrainingConfig({ ...prev.trainingConfig, ...next }),
      }),
    );
  }, []);

  const handleRedeemCode = async (
    code: string,
  ): Promise<{ ok: boolean; message: string }> => {
    if (authUser) {
      if (!isOfflineAccount(authUser.id)) {
        try {
          const res = await redeemServerCode(code);
          syncAccountFromServer(res.account);
          return { ok: true, message: res.message };
        } catch (err) {
          return { ok: false, message: err instanceof Error ? err.message : 'Code ungültig.' };
        }
      }
    }
    const res = redeemFrostVaultCode(portalStateRef.current, code);
    if (res.ok) {
      setPortalState(res.state);
    }
    return { ok: res.ok, message: res.message };
  };

  const handleSelectMap = (mapId: MapId) => {
    setPortalState((prev) => withIntegritySignature({ ...prev, selectedMapId: mapId }));
  };

  const handleSelectMode = (modeId: GameModeId) => {
    setPortalState((prev) => withIntegritySignature({ ...prev, selectedModeId: modeId }));
  };

  const handleChangePlayerName = (name: string) => {
    setPortalState((prev) => withIntegritySignature({ ...prev, playerName: name }));
  };

  const handleUpdatePortalSettings = useCallback((next: Partial<PortalSettingsConfig>) => {
    setPortalState((prev) => {
      const merged = { ...prev.portalSettings, ...next };
      const syncedSensitivity =
        typeof next.generalSensitivity === 'number'
          ? next.generalSensitivity
          : prev.gameSettings.sensitivity;
      const syncedViewDistance =
        next.graphicsQuality !== undefined
          ? getGraphicsTierConfig(next.graphicsQuality).defaultViewDistance
          : prev.gameSettings.viewDistance;
      return withIntegritySignature({
        ...prev,
        portalSettings: merged,
        gameSettings: {
          ...prev.gameSettings,
          sensitivity: syncedSensitivity,
          viewDistance: syncedViewDistance,
        },
      });
    });
  }, []);

  const handleUpdateGameSettings = useCallback((next: Partial<SubwayGameSettings>) => {
    setPortalState((prev) =>
      withIntegritySignature({
        ...prev,
        gameSettings: {
          ...prev.gameSettings,
          ...next,
          keybindings: next.keybindings
            ? { ...prev.gameSettings.keybindings, ...next.keybindings }
            : prev.gameSettings.keybindings,
        },
      }),
    );
  }, []);

  const handleApplyAdminConfig = useCallback((next: AdminRuntimeConfig) => {
    const config = normalizeAdminRuntimeConfig(next);
    setAdminRuntimeConfig(config);
    setLiveEvents((previous) => ({
      ...previous,
      ...(config.liveEventsOverride ? config.liveEvents : {}),
      ...(config.gameplayOverride
        ? { spawnRateMultiplier: config.spawnRateMultiplier }
        : {}),
    }));
    if (config.settingsOverride) {
      handleUpdatePortalSettings({
        graphicsQuality: config.graphicsQuality,
        snowfallEnabled: config.snowfallEnabled,
      });
    }
  }, [handleUpdatePortalSettings]);

  useEffect(() => {
    let active = true;
    void fetchAdminRuntimeConfig()
      .then((config) => {
        if (active) handleApplyAdminConfig(config);
      })
      .catch((error) => {
        console.error('[FMPlays Admin Config] Failed to sync runtime config:', error);
      });
    return () => {
      active = false;
    };
  }, [handleApplyAdminConfig]);

  useEffect(() => {
    try {
      storeAdminRuntimeConfig(adminRuntimeConfig);
    } catch (error) {
      console.error('[FMPlays Admin Config] Failed to store runtime config:', error);
    }
  }, [adminRuntimeConfig]);

  const handleCreateRoom = (isStreamerLobby: boolean, prize: StreamerPrizeConfig | null) => {
    setMpError(null);
    mpClient.createRoom(
      sanitizePlayerName(portalState.playerName),
      activeSkin.id,
      activeBoard.id,
      portalState.selectedMapId,
      portalState.selectedModeId,
      isStreamerLobby,
      prize,
    );
  };

  const handleJoinRoom = (code: string) => {
    setMpError(null);
    mpClient.joinRoom(
      code,
      sanitizePlayerName(portalState.playerName),
      activeSkin.id,
      activeBoard.id,
    );
  };

  const handleListOpenRooms = useCallback(() => mpClient.fetchOpenRooms(), [mpClient]);

  const handleUpdateRoomConfig = (
    mapId: MapId,
    modeId: GameModeId,
    prize?: StreamerPrizeConfig | null,
  ) => {
    setPortalState((prev) =>
      withIntegritySignature({
        ...prev,
        selectedMapId: mapId,
        selectedModeId: modeId,
      }),
    );
    mpClient.updateConfig(mapId, modeId, prize);
  };

  const handleLogout = () => {
    void logoutAccount();
    setAuthUser(null);
    if (screen === 'gta-fm') {
      setScreen('portal');
    }
    if (activeTab === 'admin') {
      setActiveTab('home');
    }
  };

  return (
    <div
      className={`relative min-h-screen w-full overflow-x-hidden bg-[#08101c] text-white flex flex-col ${
        lowSpecMode ? 'low-spec-active' : ''
      }`}
    >
      {screen !== 'playing' && screen !== 'gta-fm' && (
        <SnowfallOverlay
          enabled={snowfallEnabled}
          lowQuality={lowSpecMode || portalState.portalSettings.graphicsQuality === 'low'}
          festiveFx={festiveFxEnabled}
          silvesterIntense={silvesterStatus.partyWindowActive}
        />
      )}

      {screen !== 'playing' && screen !== 'gta-fm' && (
        <TopNav
          activeTab={effectiveTab}
          onSelectTab={(tab) => {
            setScreen('portal');
            setActiveTab(tab);
          }}
          searchQuery={searchQuery}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (screen !== 'portal') setScreen('portal');
          }}
          portalState={portalState}
          activeSkin={activeSkin}
          authUser={authUser}
          streamerMode={portalState.portalSettings.streamerMode}
          onToggleStreamerMode={() =>
            handleUpdatePortalSettings({
              streamerMode: !portalState.portalSettings.streamerMode,
            })
          }
          onToggleLowSpec={() =>
            handleUpdatePortalSettings({ lowSpecMode: !portalState.portalSettings.lowSpecMode })
          }
          onOpenFriends={() => setFriendsOpen(true)}
          onOpenAuth={() => setAuthOpen(true)}
        />
      )}

      {screen === 'portal' && (
        <>
          {adminRuntimeConfig.announcement && (
            <section className="mx-auto mt-4 w-full max-w-[1440px] px-4 sm:px-6" aria-label="Admin-Ankündigung">
              <p className="rounded-xl border border-fuchsia-400/30 bg-fuchsia-950/30 px-4 py-3 text-sm font-semibold text-fuchsia-100">
                {adminRuntimeConfig.announcement}
              </p>
            </section>
          )}
          <section className="mx-auto mt-4 w-full max-w-[1440px] px-4 sm:px-6" aria-label="Saison- und Wochen-Event">
            <div className="flex flex-col gap-2 rounded-xl border border-cyan-400/25 bg-[#0d1726]/95 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <p className="font-bold text-cyan-100">
                {winterActive ? 'Winter-Event aktiv' : 'FMPlays Saison-Planer'}
                {!seasonSnapshot.newYearCountdown.expired && (
                  <span className="ml-2 font-mono text-amber-200">
                    Silvester-Countdown: {seasonSnapshot.newYearCountdown.days}T{' '}
                    {String(seasonSnapshot.newYearCountdown.hours).padStart(2, '0')}:
                    {String(seasonSnapshot.newYearCountdown.minutes).padStart(2, '0')}:
                    {String(seasonSnapshot.newYearCountdown.seconds).padStart(2, '0')}
                  </span>
                )}
              </p>
              <p className="text-slate-300">
                Wochen-Quest: {seasonSnapshot.rotation.quest.title} ·{' '}
                {Math.floor(getWeeklyQuestProgress(seasonSnapshot.rotation))}/
                {seasonSnapshot.rotation.quest.target}
              </p>
            </div>
          </section>
          {effectiveTab === 'advent' ? (
            <AdventCalendarModal
              portalState={portalState}
              onClaimDay={handleClaimAdventDay}
              onClaimMegaGift={handleClaimMegaGift}
              onRedeemCode={handleRedeemCode}
              onPlaySubway={() => setScreen('lobby')}
            />
          ) : effectiveTab === 'silvester' ? (
            <SilvesterHub
              portalState={portalState}
              onClaimGift={handleClaimSilvesterGift}
              onOpenBuilder={() => setActiveTab('builder')}
              onOpenLobby={() => setScreen('lobby')}
            />
          ) : effectiveTab === 'builder' ? (
            <MapBuilder
              unlocked={portalState.silvesterGiftClaimed}
              onGoSilvester={() => setActiveTab('silvester')}
            />
          ) : effectiveTab === 'shop' ? (
            <SkinsLocker
              portalState={portalState}
              onBuyOrEquipSkin={handleBuyOrEquipSkin}
              onBuyOrEquipBoard={handleBuyOrEquipBoard}
              onBuyUpgrade={handleBuyUpgrade}
              onBuyKeyPack={handleBuyKeyPack}
              onBuyHoverboardPack={handleBuyHoverboardPack}
              onGoToHome={() => setActiveTab('home')}
              weeklyRotation={seasonSnapshot.rotation}
            />
          ) : effectiveTab === 'settings' ? (
            <PortalSettings
              portalState={portalState}
              authUser={authUser}
              onChangePlayerName={handleChangePlayerName}
              onUpdatePortalSettings={handleUpdatePortalSettings}
              onOpenAuth={() => setAuthOpen(true)}
              onLogout={handleLogout}
              onOpenAdmin={() => setActiveTab('admin')}
              onAccountUpdate={syncAccountFromServer}
              onResetAll={() => setPortalState({ ...DEFAULT_PORTAL_STATE })}
              onBackToPortal={() => setActiveTab('home')}
            />
          ) : effectiveTab === 'admin' ? (
            <AdminDashboardModal
              authUser={authUser}
              onApplyAdminConfig={handleApplyAdminConfig}
              onApplyAutoFix={() => {
                handleUpdatePortalSettings({ graphicsQuality: 'low', snowfallEnabled: false });
                handleUpdateGameSettings({ viewDistance: 'near' });
              }}
            />
          ) : (
            <GamesHub
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              bestScore={portalState.bestScore}
              bestNoCoinTimeSec={portalState.bestNoCoinTimeSec}
              rankPoints={portalState.rankPoints}
              adventClaimedCount={portalState.adventClaimedDays.length}
              silvesterGiftClaimed={portalState.silvesterGiftClaimed}
              room={mpRoom}
              playerName={portalState.playerName}
              streamerMode={portalState.portalSettings.streamerMode}
              gtaFmAdmin={gtaFmAdmin}
              onOpenAuth={() => setAuthOpen(true)}
              onOpenLobby={() => setScreen('lobby')}
              onOpenGtaFm={() => {
                if (isGtaFmAdmin(authUserRef.current)) setScreen('gta-fm');
              }}
              onOpenAdvent={() => setActiveTab('advent')}
              onOpenSilvester={() => setActiveTab('silvester')}
              onOpenBuilder={() => setActiveTab('builder')}
              onOpenShop={() => setActiveTab('shop')}
              onOpenMultiplayer={() => {
                setMpError(null);
                setMultiplayerOpen(true);
              }}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}
        </>
      )}

      {screen === 'lobby' && (
        <SubwayLobby
          portalState={portalState}
          activeSkin={activeSkin}
          liveEvents={liveEvents}
          room={mpRoom}
          selfId={mpSelfId}
          onToggleLiveEvent={handleToggleLiveEvent}
          onSelectMap={handleSelectMap}
          onSelectMode={handleSelectMode}
          onBuyOrEquipSkin={handleBuyOrEquipSkin}
          onBuyOrEquipBoard={handleBuyOrEquipBoard}
          onBuyUpgrade={handleBuyUpgrade}
          onBuyKeyPack={handleBuyKeyPack}
          onBuyHoverboardPack={handleBuyHoverboardPack}
          onOpenMultiplayer={() => {
            setMpError(null);
            setMultiplayerOpen(true);
          }}
          onStartGame={() => {
            setPodiumPayload(null);
            if (mpRoom && mpSelfId) {
              if (mpRoom.hostId === mpSelfId) {
                mpClient.startMatch();
              } else if (mpRoom.status === 'running') {
                setScreen('playing');
              } else {
                setMpError(null);
                setMultiplayerOpen(true);
              }
              return;
            }
            setScreen('playing');
          }}
          onBackToPortal={() => {
            setScreen('portal');
            setActiveTab('home');
          }}
        />
      )}

      {screen === 'playing' && (
        <SubwayRunnerGame
          activeSkin={activeSkin}
          activeBoard={activeBoard}
          selectedMapId={portalState.selectedMapId}
          selectedModeId={portalState.selectedModeId}
          upgradeLevels={portalState.upgradeLevels}
          keysOwned={portalState.keys}
          hoverboardsOwned={portalState.hoverboards}
          bestNoCoinTimeSec={portalState.bestNoCoinTimeSec}
          portalSettings={portalState.portalSettings}
          gameSettings={portalState.gameSettings}
          trainingConfig={portalState.trainingConfig}
          liveEvents={liveEvents}
          room={mpRoom}
          selfId={mpSelfId}
          roomStartTick={roomStartTick}
          blizzardEvent={blizzardEvent}
          podiumPayload={podiumPayload}
          mpClient={mpClient}
          autoStart={true}
          multiplayerOpen={multiplayerOpen}
          onSelectMap={handleSelectMap}
          onSelectMode={handleSelectMode}
          onUpdatePortalSettings={handleUpdatePortalSettings}
          onUpdateGameSettings={handleUpdateGameSettings}
          onUpdateTrainingConfig={handleUpdateTrainingConfig}
          onOpenMultiplayer={() => {
            setMpError(null);
            setMultiplayerOpen(true);
          }}
          onSubmitRunReport={handleSubmitRunReport}
          onCollectKey={handleCollectKey}
          onConsumeHoverboard={handleConsumeHoverboard}
          onConsumeKey={handleConsumeKey}
          onExitToLobby={() => setScreen('lobby')}
          onExitToPortal={() => {
            setScreen('portal');
            setActiveTab('home');
          }}
        />
      )}

      {screen === 'gta-fm' && gtaFmAdmin && authUser && (
        <GtaFmGame
          adminAccountId={authUser.id}
          playerName={authUser.username || portalState.playerName || 'Runner'}
          audioEnabled={portalState.portalSettings.audioEnabled}
          audioVolume={portalState.portalSettings.audioVolume}
          graphicsQuality={portalState.portalSettings.graphicsQuality}
          lowSpecMode={lowSpecMode}
          onUpdatePortalSettings={handleUpdatePortalSettings}
          onExit={() => {
            setScreen('portal');
            setActiveTab('home');
          }}
        />
      )}

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(acc) => {
          syncAccountFromServer(acc);
          mpClient.identify('FM Plays Portal');
        }}
      />

      <FriendsModal
        open={friendsOpen}
        onClose={() => setFriendsOpen(false)}
        authUser={authUser}
        localFriendId={portalState.friendId}
        streamerMode={portalState.portalSettings.streamerMode}
        onOpenAuth={() => setAuthOpen(true)}
        onJoinFriendRoom={(code) => {
          handleJoinRoom(code);
          setMultiplayerOpen(true);
        }}
        onOpenMultiplayer={() => setMultiplayerOpen(true)}
      />

      <MultiplayerModal
        open={multiplayerOpen}
        onClose={() => setMultiplayerOpen(false)}
        connected={mpConnected}
        selfId={mpSelfId}
        room={mpRoom}
        errorMessage={mpError}
        playerName={portalState.playerName}
        selectedMapId={portalState.selectedMapId}
        selectedModeId={portalState.selectedModeId}
        streamerMode={portalState.portalSettings.streamerMode}
        authUser={authUser}
        initialRoomCode={inviteRoomCode}
        onChangePlayerName={handleChangePlayerName}
        onListOpenRooms={handleListOpenRooms}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onUpdateRoomConfig={handleUpdateRoomConfig}
        onStartRoomMatch={() => {
          setPodiumPayload(null);
          mpClient.startMatch();
        }}
        onLeaveRoom={() => {
          mpClient.leaveRoom();
          setMpRoom(null);
        }}
      />
    </div>
  );
}
