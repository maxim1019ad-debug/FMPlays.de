import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { SubwayRunnerGame, type RunCompletionReport } from '../components/SubwayRunnerGame';
import {
  DEFAULT_TRAINING_CONFIG,
  DEFAULT_UPGRADE_LEVELS,
  normalizeMapId,
  normalizeModeId,
  type GameModeId,
  type MapId,
} from '../data/maps';
import { MultiplayerClient } from '../game/multiplayerClient';
import { DEFAULT_LIVE_EVENTS } from '../game/runnerRules';
import {
  DEFAULT_GAME_SETTINGS,
  DEFAULT_KEYBINDINGS,
  DEFAULT_PORTAL_SETTINGS,
  getBoardById,
  getSkinById,
  type PortalSettings,
  type SubwayGameSettings,
} from '../utils/portalLogic';
import type { TrainingConfig } from '../data/maps';

function SubwayDownload() {
  const [selectedMapId, setSelectedMapId] = useState<MapId>(() => normalizeMapId(null));
  const [selectedModeId, setSelectedModeId] = useState<GameModeId>(() => normalizeModeId(null));
  const [keysOwned, setKeysOwned] = useState(3);
  const [hoverboardsOwned, setHoverboardsOwned] = useState(4);
  const [bestNoCoinTimeSec] = useState(0);
  const [portalSettings, setPortalSettings] = useState<PortalSettings>({ ...DEFAULT_PORTAL_SETTINGS });
  const [gameSettings, setGameSettings] = useState<SubwayGameSettings>({
    ...DEFAULT_GAME_SETTINGS,
    keybindings: { ...DEFAULT_KEYBINDINGS },
  });
  const [trainingConfig, setTrainingConfig] = useState<TrainingConfig>({ ...DEFAULT_TRAINING_CONFIG });
  const [upgradeLevels] = useState({ ...DEFAULT_UPGRADE_LEVELS });

  // Kein Server im Download-Ordner: der Mehrspieler-Client bleibt unverbunden.
  const mpClient = useMemo(() => new MultiplayerClient(), []);
  useEffect(() => () => mpClient.dispose(), [mpClient]);

  const activeSkin = getSkinById('old-school');
  const activeBoard = getBoardById('standard-board');

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#08101c] text-white">
      <SubwayRunnerGame
        activeSkin={activeSkin}
        activeBoard={activeBoard}
        selectedMapId={selectedMapId}
        selectedModeId={selectedModeId}
        upgradeLevels={upgradeLevels}
        keysOwned={keysOwned}
        hoverboardsOwned={hoverboardsOwned}
        bestNoCoinTimeSec={bestNoCoinTimeSec}
        portalSettings={portalSettings}
        gameSettings={gameSettings}
        trainingConfig={trainingConfig}
        liveEvents={DEFAULT_LIVE_EVENTS}
        room={null}
        selfId={null}
        roomStartTick={0}
        blizzardEvent={null}
        podiumPayload={null}
        mpClient={mpClient}
        autoStart
        multiplayerOpen={false}
        onSelectMap={(mapId) => setSelectedMapId(mapId)}
        onSelectMode={(modeId) => setSelectedModeId(modeId)}
        onUpdatePortalSettings={(next) => setPortalSettings((prev) => ({ ...prev, ...next }))}
        onUpdateGameSettings={(next) =>
          setGameSettings((prev) => ({
            ...prev,
            ...next,
            keybindings: next.keybindings ? { ...prev.keybindings, ...next.keybindings } : prev.keybindings,
          }))
        }
        onUpdateTrainingConfig={(next) => setTrainingConfig((prev) => ({ ...prev, ...next }))}
        onOpenMultiplayer={() => {}}
        onSubmitRunReport={(_report: RunCompletionReport) => {}}
        onCollectKey={() => setKeysOwned((n) => n + 1)}
        onConsumeHoverboard={() => {
          if (hoverboardsOwned <= 0) return false;
          setHoverboardsOwned((n) => n - 1);
          return true;
        }}
        onConsumeKey={(cost) => {
          if (keysOwned < cost) return false;
          setKeysOwned((n) => n - cost);
          return true;
        }}
        onExitToLobby={() => {}}
        onExitToPortal={() => {}}
      />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<SubwayDownload />);
