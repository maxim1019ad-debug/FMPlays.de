import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { AuthModal } from './components/AuthModal';
import { GamesHub } from './components/GamesHub';
import { PortalSettings } from './components/PortalSettings';
import { SnowfallOverlay } from './components/SnowfallOverlay';
import { TopNav } from './components/TopNav';
import { SKINS_CATALOG } from './data/catalog';
import { getSilvesterStatus } from './data/silvester';
import {
  fetchAdminRuntimeConfig,
  fetchCurrentAccount,
  getOfflineSessionAccount,
  getStoredAdminRuntimeConfig,
  logoutAccount,
  storeAdminRuntimeConfig,
  syncOfflineAccountFromPortalState,
  type ServerAccountProfile,
} from './portal/apiClient';
import {
  DEFAULT_PORTAL_STATE,
  STORAGE_KEY,
  getBoardById,
  getGraphicsTierConfig,
  getSkinById,
  parsePortalState,
  parseTabParam,
  readStoredPortalStateRaw,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [authOpen, setAuthOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('login') === '1';
    }
    return false;
  });
  const [authUser, setAuthUser] = useState<ServerAccountProfile | null>(null);

  const [portalState, setPortalState] = useState<PortalState>(() => {
    if (typeof window === 'undefined') return { ...DEFAULT_PORTAL_STATE };
    return parsePortalState(readStoredPortalStateRaw());
  });

  const portalStateRef = useRef(portalState);
  portalStateRef.current = portalState;

  const [adminRuntimeConfig, setAdminRuntimeConfig] = useState<AdminRuntimeConfig>(
    () => getStoredAdminRuntimeConfig(),
  );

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
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(portalState));
    } catch {
      // ignore
    }
    if (authUser) syncOfflineAccountFromPortalState(authUser.id, portalState);
  }, [authUser, portalState]);

  const isAdminUser = authUser?.role === 'admin';
  const effectiveTab: NavTab =
    activeTab === 'admin' && !isAdminUser ? 'home' : activeTab;

  const activeSkin =
    getSkinById(portalState.activeSkinId) ?? SKINS_CATALOG[0];
  const activeBoard = getBoardById(portalState.activeBoardId);
  const now = new Date();
  const month = now.getMonth();
  const winterMonths = month === 10 || month === 11 || month === 0;
  const winterActive =
    adminRuntimeConfig.winterOverride === 'on' ||
    (adminRuntimeConfig.winterOverride === 'auto' && winterMonths);
  const lowSpecMode = portalState.portalSettings.lowSpecMode;
  const silvesterStatus = getSilvesterStatus();
  const snowfallEnabled =
    portalState.portalSettings.snowfallEnabled &&
    !lowSpecMode &&
    (!adminRuntimeConfig.settingsOverride || adminRuntimeConfig.snowfallEnabled) &&
    winterActive;
  const festiveFxEnabled =
    !lowSpecMode && (winterActive || silvesterStatus.festiveSeason || silvesterStatus.unlocked);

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

  const handleApplyAdminConfig = useCallback(
    (next: AdminRuntimeConfig) => {
      const config = normalizeAdminRuntimeConfig(next);
      setAdminRuntimeConfig(config);
      if (config.settingsOverride) {
        handleUpdatePortalSettings({
          graphicsQuality: config.graphicsQuality,
          snowfallEnabled: config.snowfallEnabled,
        });
      }
    },
    [handleUpdatePortalSettings],
  );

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

  const handleLogout = () => {
    void logoutAccount();
    setAuthUser(null);
    if (activeTab === 'admin') {
      setActiveTab('home');
    }
  };

  const handleUpdateGameSettings = useCallback((next: Partial<SubwayGameSettings>) => {
    setPortalState((prev) =>
      withIntegritySignature({
        ...prev,
        gameSettings: { ...prev.gameSettings, ...next },
      }),
    );
  }, []);

  return (
    <div
      className={`relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[#08101c] text-white ${
        lowSpecMode ? 'low-spec-active' : ''
      }`}
    >
      <SnowfallOverlay
        enabled={snowfallEnabled}
        lowQuality={lowSpecMode || portalState.portalSettings.graphicsQuality === 'low'}
        festiveFx={festiveFxEnabled}
        silvesterIntense={silvesterStatus.partyWindowActive}
      />

      <TopNav
        activeTab={effectiveTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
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
        onOpenAuth={() => setAuthOpen(true)}
      />

      {adminRuntimeConfig.announcement && (
        <section className="mx-auto mt-4 w-full max-w-[1440px] px-4 sm:px-6" aria-label="Admin-Ankündigung">
          <p className="rounded-xl border border-fuchsia-400/30 bg-fuchsia-950/30 px-4 py-3 text-sm font-semibold text-fuchsia-100">
            {adminRuntimeConfig.announcement}
          </p>
        </section>
      )}

      {effectiveTab === 'settings' ? (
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
          rankPoints={portalState.rankPoints}
          playerName={portalState.playerName}
          streamerMode={portalState.portalSettings.streamerMode}
          onOpenSettings={() => setActiveTab('settings')}
        />
      )}

      <footer className="relative z-20 mt-auto border-t border-sky-400/15 bg-[#0b1524]/80 px-4 py-4 text-center text-[11px] text-slate-400">
        FMPlays.de · Europa-Krone v0.7 mit flacherem Gelände, dicken Grenzen und Island ist da · weitere Spiele kommen bald.
      </footer>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(acc) => syncAccountFromServer(acc)}
      />
    </div>
  );
}
