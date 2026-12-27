import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CloudSnow,
  Crown,
  Eye,
  Gauge,
  Home,
  Keyboard,
  KeyRound,
  Magnet,
  Monitor,
  Music,
  Pause,
  Play,
  Rocket,
  RotateCcw,
  Shield,
  Sliders,
  Snowflake,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { HoverboardItem, SkinOutfitItem } from '../data/catalog';
import {
  DEFAULT_TRAINING_CONFIG,
  GAME_MODES,
  MAPS_CATALOG,
  getMapById,
  getModeById,
  type GameModeId,
  type MapId,
  type TrainingBoostKind,
  type TrainingConfig,
  type UpgradeLevels,
} from '../data/maps';
import type { MultiplayerClient } from '../game/multiplayerClient';
import {
  DEFAULT_LIVE_EVENTS,
  type LiveEventsConfig,
} from '../game/runnerRules';
import {
  SubwayRunnerEngine,
  type EngineRunConfig,
  type RunnerHudSnapshot,
} from '../game/SubwayRunnerEngine';
import {
  computePlacementRank,
  computeStaggeredStartAssignment,
  type EmoteSymbol,
  type PodiumEntry,
  type RoomSnapshot,
} from '../utils/multiplayerProtocol';
import {
  DEFAULT_KEYBINDINGS,
  formatDurationMs,
  formatKeyCodeLabel,
  getReviveKeyCost,
  type GraphicsQuality,
  type KeyBindings,
  type PortalSettings,
  type SubwayGameSettings,
  type ViewDistanceTier,
} from '../utils/portalLogic';
import { CoinIcon, FmCoinIcon } from './TopNav';

export interface RunCompletionReport {
  modeId: GameModeId;
  durationSec: number;
  distance: number;
  score: number;
  coinsEarned: number;
  fmDropsEarned: number;
  maxSpeedKmh: number;
  keysCollected: number;
  roofRolls: number;
  iceRailHits: number;
  hoverboardUses: number;
  mysteryBoxes: number;
  isContinuation?: boolean;
  totalScore?: number;
  totalDurationSec?: number;
  totalCoinsInRun?: number;
  totalDistanceInRun?: number;
}

interface SubwayRunnerGameProps {
  activeSkin: SkinOutfitItem;
  activeBoard: HoverboardItem;
  selectedMapId: MapId;
  selectedModeId: GameModeId;
  upgradeLevels: UpgradeLevels;
  keysOwned: number;
  hoverboardsOwned: number;
  bestNoCoinTimeSec: number;
  portalSettings: PortalSettings;
  gameSettings: SubwayGameSettings;
  trainingConfig: TrainingConfig;
  liveEvents: LiveEventsConfig;
  room: RoomSnapshot | null;
  selfId: string | null;
  roomStartTick: number;
  blizzardEvent: { untilMs: number; triggeredBy: string } | null;
  podiumPayload: {
    winnerId: string;
    winnerName: string;
    prizeLabel: string;
    podium: PodiumEntry[];
  } | null;
  mpClient: MultiplayerClient;
  autoStart?: boolean;
  multiplayerOpen: boolean;
  onSelectMap: (mapId: MapId) => void;
  onSelectMode: (modeId: GameModeId) => void;
  onUpdatePortalSettings: (next: Partial<PortalSettings>) => void;
  onUpdateGameSettings: (next: Partial<SubwayGameSettings>) => void;
  onUpdateTrainingConfig: (next: Partial<TrainingConfig>) => void;
  onOpenMultiplayer: () => void;
  onSubmitRunReport: (report: RunCompletionReport) => void;
  onCollectKey: () => void;
  onConsumeHoverboard: () => boolean;
  onConsumeKey: (cost: number) => boolean;
  onExitToLobby: () => void;
  onExitToPortal: () => void;
}

const VIEW_DISTANCE_OPTIONS: Array<{
  id: ViewDistanceTier;
  label: string;
  desc: string;
}> = [
  { id: 'near', label: 'Nah (60 FPS)', desc: 'Sparsam & schnell' },
  { id: 'medium', label: 'Mittel', desc: 'Ausgewogen' },
  { id: 'far', label: 'Fern', desc: 'Volle Wahrzeichen' },
];

const GRAPHICS_QUALITY_OPTIONS: Array<{
  id: GraphicsQuality;
  label: string;
  desc: string;
}> = [
  { id: 'low', label: 'Niedrig', desc: '60 FPS · FX aus' },
  { id: 'medium', label: 'Mittel', desc: 'Schatten & FX aus' },
  { id: 'high', label: 'Hoch', desc: '1024px Schatten · FX' },
  { id: 'ultra', label: 'Ultra', desc: '2048px · Volle PBR' },
];

const KEYBIND_ACTIONS: Array<{
  key: keyof KeyBindings;
  label: string;
}> = [
  { key: 'left', label: 'Links ausweichen' },
  { key: 'right', label: 'Rechts ausweichen' },
  { key: 'jump', label: 'Springen' },
  { key: 'slide', label: 'Ducken / Rollen' },
  { key: 'hoverboard', label: 'Hoverboard aktivieren' },
];

function pct(remaining: number, max: number): number {
  if (max <= 0 || remaining <= 0) return 0;
  return Math.max(4, Math.min(100, Math.round((remaining / max) * 100)));
}

export function SubwayRunnerGame({
  activeSkin,
  activeBoard,
  selectedMapId,
  selectedModeId,
  upgradeLevels,
  keysOwned,
  hoverboardsOwned,
  bestNoCoinTimeSec,
  portalSettings,
  gameSettings,
  trainingConfig = DEFAULT_TRAINING_CONFIG,
  liveEvents = DEFAULT_LIVE_EVENTS,
  room,
  selfId,
  roomStartTick,
  blizzardEvent,
  podiumPayload,
  mpClient,
  autoStart = false,
  multiplayerOpen,
  onSelectMap,
  onSelectMode,
  onUpdatePortalSettings,
  onUpdateGameSettings,
  onUpdateTrainingConfig,
  onOpenMultiplayer,
  onSubmitRunReport,
  onCollectKey,
  onConsumeHoverboard,
  onConsumeKey,
  onExitToLobby,
  onExitToPortal,
}: SubwayRunnerGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SubwayRunnerEngine | null>(null);
  const reportedThisRunRef = useRef(false);
  const submittedTotalsRef = useRef({
    hasSubmittedOnce: false,
    durationSec: 0,
    distance: 0,
    coins: 0,
    fmDrops: 0,
    keys: 0,
    roofRolls: 0,
    iceRailHits: 0,
    hoverboardUses: 0,
    mysteryBoxes: 0,
  });

  const resetSubmittedTotals = useCallback(() => {
    submittedTotalsRef.current = {
      hasSubmittedOnce: false,
      durationSec: 0,
      distance: 0,
      coins: 0,
      fmDrops: 0,
      keys: 0,
      roofRolls: 0,
      iceRailHits: 0,
      hoverboardUses: 0,
      mysteryBoxes: 0,
    };
  }, []);

  const onSubmitRunReportRef = useRef(onSubmitRunReport);
  onSubmitRunReportRef.current = onSubmitRunReport;
  const onCollectKeyRef = useRef(onCollectKey);
  onCollectKeyRef.current = onCollectKey;
  const onConsumeHoverboardRef = useRef(onConsumeHoverboard);
  onConsumeHoverboardRef.current = onConsumeHoverboard;
  const onConsumeKeyRef = useRef(onConsumeKey);
  onConsumeKeyRef.current = onConsumeKey;
  const activeSkinIdRef = useRef(activeSkin.id);
  activeSkinIdRef.current = activeSkin.id;
  const activeBoardIdRef = useRef(activeBoard.id);
  activeBoardIdRef.current = activeBoard.id;
  const roomRef = useRef(room);
  roomRef.current = room;
  const selfIdRef = useRef(selfId);
  selfIdRef.current = selfId;
  const lastHandledRoomStartTickRef = useRef<number>(autoStart ? roomStartTick : 0);

  const [muted, setMuted] = useState(!portalSettings.audioEnabled);
  const [modMenuOpen, setModMenuOpen] = useState(false);
  const modMenuResumeOnCloseRef = useRef(false);
  const [bindingTarget, setBindingTarget] = useState<keyof KeyBindings | null>(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  const effectiveMapId = room ? room.mapId : selectedMapId;
  const effectiveModeId = room ? room.modeId : selectedModeId;
  const isHost = Boolean(room && selfId && room.hostId === selfId);
  const isGuestInRoom = Boolean(room && !isHost);
  const hasIceCrown = Boolean(
    room && selfId && room.players.find((p) => p.id === selfId)?.hasIceCrown,
  );

  const [hud, setHud] = useState<RunnerHudSnapshot>({
    phase: autoStart ? 'playing' : 'title',
    score: 0,
    distance: 0,
    runTimeSec: 0,
    coinsCollected: 0,
    fmDropsEarned: 0,
    keysCollected: 0,
    keysOwned,
    revivesUsedInRun: 0,
    speedKmh: 58,
    maxSpeedKmh: 58,
    mapId: effectiveMapId,
    modeId: effectiveModeId,
    mapLoaded: false,
    mapError: null,
    hoverboardActive: false,
    hoverboardTimer: 0,
    hoverboardMaxTimer: 20,
    hoverboardCooldownTimer: 0,
    hoverboardCooldownMax: 5,
    hoverboardsOwned,
    reviveShieldActive: false,
    iceBoostTimer: 0,
    jetpackTimer: 0,
    jetpackVariant: 'none',
    jetpackMaxTimer: 0,
    magnetTimer: 0,
    magnetMaxTimer: 0,
    sneakersTimer: 0,
    sneakersMaxTimer: 0,
    multiplierTimer: 0,
    multiplierMaxTimer: 0,
    stumbleActive: false,
    guardClose: false,
    staggerCountdownSec: 0,
    turboActive: liveEvents.turboPhase,
    blizzardActive: false,
    statusBanner: null,
    gameOverReason: 'Kollision auf der Strecke',
    coinMistakes: 0,
    coinsDodged: 0,
    cleanStreak: 0,
    bestCleanStreak: 0,
    roofRolls: 0,
    iceRailHits: 0,
    hoverboardUses: 0,
    mysteryBoxes: 0,
    spectatingTargetName: null,
    trainingGodMode: false,
    liveX: 0,
    liveY: 0,
    liveLane: 0,
  });

  useEffect(() => {
    if (!room?.isStreamerLobby || !isHost) return;
    const t = window.setInterval(() => setNowTickMs(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [room?.isStreamerLobby, isHost]);

  const getMySpawnAssignment = useCallback(() => {
    const activeRoom = roomRef.current;
    if (!activeRoom || !selfId) {
      return { spawnDelaySec: 0, spawnLane: 0 as const };
    }
    const idx = activeRoom.players.findIndex((p) => p.id === selfId);
    if (idx < 0) {
      return { spawnDelaySec: 0, spawnLane: 0 as const };
    }
    const peer = activeRoom.players[idx];
    if (
      typeof peer.spawnDelaySec === 'number' &&
      (peer.spawnLane === -1 || peer.spawnLane === 0 || peer.spawnLane === 1)
    ) {
      return {
        spawnDelaySec: peer.spawnDelaySec,
        spawnLane: peer.spawnLane,
      };
    }
    return computeStaggeredStartAssignment(idx);
  }, [selfId]);

  const buildRunConfig = useCallback(
    (overrideMapId?: MapId, overrideModeId?: GameModeId): EngineRunConfig => {
      const mId = overrideMapId ?? effectiveMapId;
      const mdId = overrideModeId ?? effectiveModeId;
      const spawn = getMySpawnAssignment();
      return {
        mapId: mId,
        modeId: mdId,
        upgradeLevels,
        boardId: activeBoard.id,
        seed: roomRef.current?.seed,
        graphicsQuality: portalSettings.lowSpecMode ? 'low' : portalSettings.graphicsQuality,
        viewDistance: gameSettings.viewDistance,
        sensitivity: gameSettings.sensitivity,
        audioEnabled: portalSettings.audioEnabled && !muted,
        snowParticlesEnabled: portalSettings.snowfallEnabled,
        winterMusicEnabled: portalSettings.winterMusicEnabled,
        speedLimit: gameSettings.speedLimit,
        spawnRateMultiplier: liveEvents.spawnRateMultiplier,
        keybindings: gameSettings.keybindings,
        liveEvents,
        spawnDelaySec: roomRef.current ? spawn.spawnDelaySec : 0,
        spawnLane: roomRef.current ? spawn.spawnLane : 0,
        hasIceCrown,
        trainingConfig,
      };
    },
    [
      effectiveMapId,
      effectiveModeId,
      upgradeLevels,
      activeBoard.id,
      portalSettings.graphicsQuality,
      portalSettings.lowSpecMode,
      portalSettings.audioEnabled,
      portalSettings.snowfallEnabled,
      portalSettings.winterMusicEnabled,
      gameSettings.viewDistance,
      gameSettings.sensitivity,
      gameSettings.speedLimit,
      gameSettings.keybindings,
      muted,
      liveEvents,
      trainingConfig,
      getMySpawnAssignment,
      hasIceCrown,
    ],
  );

  const submitReportOnce = useCallback((snapshot: RunnerHudSnapshot) => {
    if (reportedThisRunRef.current) return;
    reportedThisRunRef.current = true;
    // Training-Sandbox ist rein lokal: keine Coins, FM, Keys oder Ranglisten-Rewards.
    if (snapshot.modeId === 'training') return;
    const prev = submittedTotalsRef.current;
    const isContinuation = prev.hasSubmittedOnce;
    const deltaDuration = Math.max(0.5, Number((snapshot.runTimeSec - prev.durationSec).toFixed(2)));
    const deltaDistance = Math.max(0, snapshot.distance - prev.distance);
    const deltaCoins = Math.max(0, snapshot.coinsCollected - prev.coins);
    const deltaFmDrops = Math.max(0, snapshot.fmDropsEarned - prev.fmDrops);
    const deltaKeys = Math.max(0, snapshot.keysCollected - prev.keys);
    const deltaRoofRolls = Math.max(0, snapshot.roofRolls - prev.roofRolls);
    const deltaIceRails = Math.max(0, snapshot.iceRailHits - prev.iceRailHits);
    const deltaBoards = Math.max(0, snapshot.hoverboardUses - prev.hoverboardUses);
    const deltaBoxes = Math.max(0, snapshot.mysteryBoxes - prev.mysteryBoxes);

    submittedTotalsRef.current = {
      hasSubmittedOnce: true,
      durationSec: snapshot.runTimeSec,
      distance: snapshot.distance,
      coins: snapshot.coinsCollected,
      fmDrops: snapshot.fmDropsEarned,
      keys: snapshot.keysCollected,
      roofRolls: snapshot.roofRolls,
      iceRailHits: snapshot.iceRailHits,
      hoverboardUses: snapshot.hoverboardUses,
      mysteryBoxes: snapshot.mysteryBoxes,
    };

    onSubmitRunReportRef.current({
      modeId: snapshot.modeId,
      durationSec: isContinuation ? deltaDuration : snapshot.runTimeSec,
      distance: isContinuation ? deltaDistance : snapshot.distance,
      score: snapshot.score,
      coinsEarned: isContinuation ? deltaCoins : snapshot.coinsCollected,
      fmDropsEarned: isContinuation ? deltaFmDrops : snapshot.fmDropsEarned,
      maxSpeedKmh: snapshot.maxSpeedKmh,
      keysCollected: isContinuation ? deltaKeys : snapshot.keysCollected,
      roofRolls: isContinuation ? deltaRoofRolls : snapshot.roofRolls,
      iceRailHits: isContinuation ? deltaIceRails : snapshot.iceRailHits,
      hoverboardUses: isContinuation ? deltaBoards : snapshot.hoverboardUses,
      mysteryBoxes: isContinuation ? deltaBoxes : snapshot.mysteryBoxes,
      isContinuation,
      totalScore: snapshot.score,
      totalDurationSec: snapshot.runTimeSec,
      totalCoinsInRun: snapshot.coinsCollected,
      totalDistanceInRun: snapshot.distance,
    });
  }, []);

  useEffect(() => {
    document.body.dataset.state = hud.phase;
    return () => {
      document.body.dataset.state = 'lobby';
    };
  }, [hud.phase]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialConfig = buildRunConfig();

    const engine = new SubwayRunnerEngine(
      container,
      activeSkin.id,
      hoverboardsOwned,
      keysOwned,
      initialConfig,
      {
        onHudUpdate: (snapshot: RunnerHudSnapshot) => {
          setHud(snapshot);
          if (roomRef.current && snapshot.phase === 'playing') {
            mpClient.sendPlayerState({
              x: snapshot.liveX,
              y: snapshot.liveY,
              lane: snapshot.liveLane,
              distance: snapshot.distance,
              score: snapshot.score,
              coins: snapshot.coinsCollected,
              alive: true,
              stumble: snapshot.stumbleActive,
              jetpack: snapshot.jetpackTimer > 0,
              hoverboard: snapshot.hoverboardActive,
              skinId: activeSkinIdRef.current,
              boardId: activeBoardIdRef.current,
            });
          }
        },
        onGameOver: (snapshot: RunnerHudSnapshot) => {
          setHud(snapshot);
          submitReportOnce(snapshot);

          const activeRoom = roomRef.current;
          if (activeRoom) {
            mpClient.sendPlayerState(
              {
                x: snapshot.liveX,
                y: snapshot.liveY,
                lane: snapshot.liveLane,
                distance: snapshot.distance,
                score: snapshot.score,
                coins: snapshot.coinsCollected,
                alive: false,
                stumble: false,
                jetpack: false,
                hoverboard: false,
                skinId: activeSkinIdRef.current,
                boardId: activeBoardIdRef.current,
                finishedReason: snapshot.gameOverReason,
              },
              true,
            );
            // In Last Runner Standing, enter Spectator Camera if other players remain alive!
            const anyAliveOther = activeRoom.players.some(
              (p) => p.alive && (!selfIdRef.current || p.id !== selfIdRef.current),
            );
            if (snapshot.modeId === 'last-runner' && anyAliveOther) {
              engine.enterSpectatorMode();
            }
          }
        },
        onConsumeHoverboard: () => onConsumeHoverboardRef.current(),
        onCollectKey: () => onCollectKeyRef.current(),
        onConsumeKey: (cost: number) => onConsumeKeyRef.current(cost),
        onEmote: (emote: EmoteSymbol) => {
          if (roomRef.current) {
            mpClient.sendEmote(emote);
          }
        },
      },
    );
    engineRef.current = engine;

    if (autoStart) {
      reportedThisRunRef.current = false;
      resetSubmittedTotals();
      engine.startRun(initialConfig);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Mount WebGL canvas once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.syncInventory(hoverboardsOwned, keysOwned);
  }, [hoverboardsOwned, keysOwned]);

  useEffect(() => {
    if (engineRef.current) {
      void engineRef.current.setSkin(activeSkin.id);
    }
  }, [activeSkin.id]);

  const buildRunConfigRef = useRef(buildRunConfig);
  buildRunConfigRef.current = buildRunConfig;

  useEffect(() => {
    engineRef.current?.setRunConfig(buildRunConfig());
  }, [buildRunConfig]);

  useEffect(() => {
    if (!engineRef.current) return;
    if (room) {
      engineRef.current.updateRemotePlayers(room.players, selfId);
    } else {
      engineRef.current.updateRemotePlayers([], null);
    }
  }, [room, selfId]);

  useEffect(() => {
    if (roomStartTick === 0 || roomStartTick === lastHandledRoomStartTickRef.current) {
      return;
    }
    const activeRoom = roomRef.current;
    if (!activeRoom || !engineRef.current) return;
    lastHandledRoomStartTickRef.current = roomStartTick;
    reportedThisRunRef.current = false;
    resetSubmittedTotals();
    engineRef.current.startRun(buildRunConfigRef.current(activeRoom.mapId, activeRoom.modeId));
  }, [roomStartTick, resetSubmittedTotals]);

  useEffect(() => {
    if (!blizzardEvent || !engineRef.current) return;
    engineRef.current.triggerBlizzard(blizzardEvent.untilMs, blizzardEvent.triggeredBy);
  }, [blizzardEvent]);

  useEffect(() => {
    if (!podiumPayload || !engineRef.current) return;
    engineRef.current.showWinnerPodium(podiumPayload.podium);
  }, [podiumPayload]);

  useEffect(() => {
    engineRef.current?.setMuted(muted || !portalSettings.audioEnabled);
  }, [muted, portalSettings.audioEnabled]);

  useEffect(() => {
    if (!bindingTarget) return;
    const onCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setBindingTarget(null);
        return;
      }
      onUpdateGameSettings({
        keybindings: {
          ...gameSettings.keybindings,
          [bindingTarget]: e.code,
        },
      });
      setBindingTarget(null);
    };
    window.addEventListener('keydown', onCapture, true);
    return () => window.removeEventListener('keydown', onCapture, true);
  }, [bindingTarget, gameSettings.keybindings, onUpdateGameSettings]);

  const handleStartOrRestart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (roomRef.current) {
      if (selfId && roomRef.current.hostId === selfId) {
        mpClient.startMatch();
      }
      return;
    }
    reportedThisRunRef.current = false;
    resetSubmittedTotals();
    engineRef.current?.startRun(buildRunConfig());
  }, [selfId, mpClient, buildRunConfig, resetSubmittedTotals]);

  const handleResume = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.resumeRun();
  }, []);

  const handlePause = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.pauseRun();
  }, []);

  const handleActivateHoverboard = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.activateHoverboard();
  }, []);

  const handleSendEmote = useCallback((emote: EmoteSymbol) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.triggerLocalEmote(emote);
  }, []);

  const activeModeSpec = getModeById(effectiveModeId);
  const reviveKeyCost = getReviveKeyCost(hud.revivesUsedInRun);

  const handleReviveWithKey = useCallback(() => {
    if (!activeModeSpec.allowRevives) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (!engineRef.current) return;
    const cost = getReviveKeyCost(hud.revivesUsedInRun);
    if (engineRef.current.reviveWithKey(cost)) {
      reportedThisRunRef.current = false;
    }
  }, [activeModeSpec.allowRevives, hud.revivesUsedInRun]);

  const persistProgressBeforeLeave = useCallback(() => {
    const snap = engineRef.current?.getSnapshot();
    if (snap && snap.distance > 0) {
      submitReportOnce(snap);
    }
  }, [submitReportOnce]);

  const handleExitToLobby = useCallback(() => {
    persistProgressBeforeLeave();
    setModMenuOpen(false);
    modMenuResumeOnCloseRef.current = false;
    engineRef.current?.setMenuOpen(false);
    onExitToLobby();
  }, [persistProgressBeforeLeave, onExitToLobby]);

  const handleExitToPortal = useCallback(() => {
    persistProgressBeforeLeave();
    setModMenuOpen(false);
    modMenuResumeOnCloseRef.current = false;
    engineRef.current?.setMenuOpen(false);
    onExitToPortal();
  }, [persistProgressBeforeLeave, onExitToPortal]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || multiplayerOpen || bindingTarget) return;
      if (hud.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStartOrRestart();
      } else if (hud.phase === 'gameover' && e.code === 'KeyR' && activeModeSpec.allowRevives) {
        e.preventDefault();
        handleReviveWithKey();
      } else if (e.code === 'KeyM') {
        setMuted((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hud.phase,
    multiplayerOpen,
    bindingTarget,
    activeModeSpec.allowRevives,
    handleStartOrRestart,
    handleReviveWithKey,
  ]);

  const handleTitleSelectMap = (mapId: MapId) => {
    if (isGuestInRoom) return;
    onSelectMap(mapId);
    if (isHost && room) {
      mpClient.updateConfig(mapId, room.modeId, room.prize);
    }
  };

  const handleTitleSelectMode = (modeId: GameModeId) => {
    if (isGuestInRoom) return;
    onSelectMode(modeId);
    if (isHost && room) {
      mpClient.updateConfig(room.mapId, modeId, room.prize);
    }
  };

  const handleOpenModMenu = useCallback(() => {
    setBindingTarget(null);
    const phase = engineRef.current?.getSnapshot().phase;
    modMenuResumeOnCloseRef.current = phase === 'playing';
    engineRef.current?.setMenuOpen(true);
    setModMenuOpen(true);
    if (phase === 'playing') engineRef.current?.pauseRun();
  }, []);

  const handleCloseModMenu = useCallback(() => {
    setBindingTarget(null);
    setModMenuOpen(false);
    engineRef.current?.setMenuOpen(false);
    if (modMenuResumeOnCloseRef.current) {
      modMenuResumeOnCloseRef.current = false;
      engineRef.current?.resumeRun();
    }
  }, []);

  const handleInGameRespawn = useCallback(() => {
    setBindingTarget(null);
    setModMenuOpen(false);
    modMenuResumeOnCloseRef.current = false;
    engineRef.current?.setMenuOpen(false);
    handleStartOrRestart();
  }, [handleStartOrRestart]);

  const handleTrainingRespawn = useCallback(() => {
    setBindingTarget(null);
    setModMenuOpen(false);
    modMenuResumeOnCloseRef.current = false;
    engineRef.current?.setMenuOpen(false);
    reportedThisRunRef.current = true;
    engineRef.current?.startRun(buildRunConfig(effectiveMapId, 'training'));
  }, [buildRunConfig, effectiveMapId]);

  const handleTrainingBoost = useCallback((kind: TrainingBoostKind) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.applyTrainingBoost(kind);
  }, []);

  const handleInGameMapSelect = useCallback(
    (mapId: MapId) => {
      if (isGuestInRoom) return;
      onSelectMap(mapId);
      if (isHost && room) {
        mpClient.updateConfig(mapId, room.modeId, room.prize);
      }
      persistProgressBeforeLeave();
      reportedThisRunRef.current = false;
      resetSubmittedTotals();
      engineRef.current?.setMenuOpen(false);
      engineRef.current?.startRun(buildRunConfig(mapId, effectiveModeId));
      setModMenuOpen(false);
    },
    [isGuestInRoom, onSelectMap, isHost, room, mpClient, effectiveModeId, buildRunConfig, resetSubmittedTotals, persistProgressBeforeLeave],
  );

  const handleInGameModeSelect = useCallback(
    (modeId: GameModeId) => {
      if (isGuestInRoom) return;
      onSelectMode(modeId);
      if (isHost && room) {
        mpClient.updateConfig(room.mapId, modeId, room.prize);
      }
      persistProgressBeforeLeave();
      reportedThisRunRef.current = false;
      resetSubmittedTotals();
      engineRef.current?.setMenuOpen(false);
      engineRef.current?.startRun(buildRunConfig(effectiveMapId, modeId));
      setModMenuOpen(false);
    },
    [isGuestInRoom, onSelectMode, isHost, room, mpClient, effectiveMapId, buildRunConfig, resetSubmittedTotals, persistProgressBeforeLeave],
  );

  const activeMap = getMapById(effectiveMapId);
  const sortedPeers = room
    ? room.players
        .map((p) =>
          selfId && p.id === selfId
            ? {
                ...p,
                distance: Math.max(p.distance, hud.distance),
                alive: hud.phase === 'playing' ? true : p.alive,
              }
            : p,
        )
        .sort((a, b) => {
          if (a.alive !== b.alive) return a.alive ? -1 : 1;
          return b.distance - a.distance;
        })
    : [];
  const placement = room
    ? computePlacementRank(room.players, selfId, hud.distance, hud.phase === 'playing')
    : null;

  const blizzardCooldownSec = room?.blizzardCooldownUntil
    ? Math.max(0, Math.ceil((room.blizzardCooldownUntil - nowTickMs) / 1000))
    : 0;

  const hasBottomPowerUps =
    hud.jetpackTimer > 0 ||
    hud.magnetTimer > 0 ||
    hud.sneakersTimer > 0 ||
    hud.multiplierTimer > 0 ||
    hud.iceBoostTimer > 0 ||
    hud.hoverboardActive ||
    hud.hoverboardCooldownTimer > 0 ||
    hud.hoverboardsOwned > 0;

  const displayedNoCoinBest = bestNoCoinTimeSec;

  return (
    <div className="fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-[#08101c] select-none">
      {/* WebGL Canvas Container (never use backdrop-filter over canvas!) */}
      <div
        ref={mountRef}
        data-testid="runner-webgl-canvas"
        className="absolute inset-0 h-full w-full"
      />

      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
        {/* === PLAYING & SPECTATING HUD === */}
        {(hud.phase === 'playing' || hud.phase === 'spectating') && (
          <>
            <div className="flex items-start justify-between gap-3">
              {/* Top-left: FM Menü + Score/Distance + Multiplayer Live Ranking */}
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenModMenu}
                    data-testid="in-game-mod-menu-btn"
                    aria-label="FM Menü öffnen"
                    className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-sky-400/60 bg-[#08101c]/95 px-3 py-1.5 text-xs font-black text-white shadow-lg hover:bg-sky-400 hover:text-[#08101c]"
                  >
                    <Sliders className="h-3.5 w-3.5 text-sky-300" />
                    <span>FM Menü</span>
                  </button>
                  <span className="rounded-lg border border-sky-400/30 bg-[#08101c]/92 px-2.5 py-1 text-[11px] font-mono font-bold text-slate-100">
                    {activeMap.name} · {activeModeSpec.shortLabel}
                  </span>
                  {hud.iceBoostTimer > 0 && (
                    <span className="rounded-lg border border-cyan-300/70 bg-cyan-950/90 px-2 py-1 text-[10px] font-black text-cyan-200 uppercase">
                      Eis-Boost
                    </span>
                  )}
                </div>

                <div
                  className="rounded-xl border border-sky-400/25 bg-[#08101c]/92 px-3.5 py-2 shadow-lg"
                  data-testid="runner-hud-score"
                >
                  <div className="flex items-baseline gap-4">
                    <div>
                      <span className="block text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        Score {hud.multiplierTimer > 0 ? '(2x)' : ''}
                      </span>
                      <span className="text-xl font-extrabold text-white tabular-nums sm:text-2xl">
                        {hud.score.toLocaleString('de-DE')}
                      </span>
                    </div>
                    <div className="border-l border-sky-400/20 pl-3.5">
                      <span className="block text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        Distanz
                      </span>
                      <span className="font-mono text-base font-bold text-sky-200 tabular-nums sm:text-lg">
                        {hud.distance} m
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live Placement & Survivors in Multiplayer */}
                {room && placement && (
                  <div
                    data-testid="mp-live-standings"
                    className="w-60 rounded-xl border border-sky-400/30 bg-[#08101c]/92 p-2.5 text-xs shadow-lg"
                  >
                    <div className="mb-1.5 flex items-center justify-between border-b border-sky-400/15 pb-1 text-[11px] font-extrabold">
                      <span className="text-amber-300">
                        Platz {placement.rank} / {placement.totalCount}
                      </span>
                      <span className="text-emerald-300">
                        Am Leben: {placement.aliveCount} / {placement.totalCount}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {sortedPeers.slice(0, 4).map((p, idx) => (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between ${
                            p.id === selfId ? 'font-extrabold text-white' : 'text-slate-300'
                          }`}
                        >
                          <span className="truncate">
                            {idx + 1}. {p.hasIceCrown ? '❄️ ' : ''}
                            {p.name}
                            {!p.alive ? ' (Aus)' : ''}
                          </span>
                          <span className="font-mono tabular-nums">
                            {Math.round(p.distance)} m
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Top-Center: No-Coin Live Timer + Best / Spectator / Alerts */}
              <div className="flex flex-col items-center gap-1.5">
                {effectiveModeId === 'no-coin' && (
                  <div
                    data-testid="no-coin-live-timer"
                    className="rounded-xl border border-red-400/60 bg-[#08101c]/95 px-4 py-2 text-center shadow-xl"
                  >
                    <span className="block font-mono text-2xl font-black tracking-tight text-white tabular-nums sm:text-3xl">
                      {formatDurationMs(hud.runTimeSec)}
                    </span>
                    <span className="block font-mono text-[11px] font-bold text-amber-300 tabular-nums">
                      Best: {formatDurationMs(displayedNoCoinBest)}
                    </span>
                  </div>
                )}

                {effectiveModeId === 'training' && (
                  <div
                    data-testid="training-hud-badge"
                    className="rounded-lg border border-emerald-400/60 bg-[#08101c]/95 px-3 py-1 text-[11px] font-extrabold text-emerald-200 shadow-lg"
                  >
                    🧪 Training-Sandbox {hud.trainingGodMode ? '· God-Mode AN' : '· God-Mode AUS'}
                  </div>
                )}

                {hud.phase === 'spectating' && (
                  <div
                    data-testid="spectator-hud-banner"
                    className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-sky-400/60 bg-[#08101c]/95 px-4 py-2 text-xs shadow-xl"
                  >
                    <Eye className="h-4 w-4 text-sky-300" />
                    <span className="font-extrabold text-white">
                      Zuschauer: {hud.spectatingTargetName ?? 'Letzte Runner'}
                    </span>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.cycleSpectatorTarget(false)}
                      className="rounded-lg bg-sky-400 px-2.5 py-1 text-[11px] font-extrabold text-[#08101c] hover:bg-sky-300"
                    >
                      Wechseln
                    </button>
                  </div>
                )}

                {hud.staggerCountdownSec > 0 && (
                  <div
                    data-testid="mp-stagger-countdown"
                    className="rounded-lg border border-sky-400/70 bg-[#08101c]/95 px-4 py-1.5 text-xs font-extrabold text-sky-200 shadow-lg"
                  >
                    Start-Schutz: {hud.staggerCountdownSec.toFixed(1)} s
                  </div>
                )}

                {(hud.stumbleActive || hud.guardClose) && (
                  <div className="rounded-lg border border-amber-400/70 bg-[#08101c]/95 px-3.5 py-1.5 text-xs font-extrabold text-amber-300 shadow-lg">
                    Stolpern! Bodyguard direkt hinter dir!
                  </div>
                )}

                {hud.statusBanner && (
                  <div className="rounded-lg border border-sky-400/40 bg-[#08101c]/95 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg">
                    {hud.statusBanner}
                  </div>
                )}
              </div>

              {/* Top-Right: Coins, Keys, FM Drops, Streamer Controls & Quick Buttons */}
              <div className="pointer-events-auto flex flex-col items-end gap-2 shrink-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {activeModeSpec.allowRevives && (
                    <div
                      className="flex items-center gap-1 rounded-xl border border-sky-400/35 bg-[#08101c]/92 px-2 py-1.5 sm:px-3 shadow-lg"
                      data-testid="runner-hud-keys"
                      aria-label={`Schlüssel: ${keysOwned}`}
                    >
                      <KeyRound className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                      <span className="font-mono text-xs font-bold text-sky-200 tabular-nums sm:text-sm">
                        {keysOwned}
                      </span>
                    </div>
                  )}

                  <div
                    className="flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-[#08101c]/92 px-2.5 py-1.5 sm:px-3 shadow-lg"
                    data-testid="runner-hud-coins"
                    aria-label={`Gesammelte Spiel-Münzen: ${hud.coinsCollected}`}
                  >
                    <CoinIcon className="h-4 w-4 shrink-0" />
                    <span className="font-mono text-xs font-bold text-amber-200 tabular-nums sm:text-sm">
                      +{hud.coinsCollected}
                    </span>
                  </div>

                  {hud.fmDropsEarned > 0 && (
                    <div className="flex items-center gap-1 rounded-xl border border-cyan-400/50 bg-[#08101c]/92 px-2.5 py-1.5 shadow-lg">
                      <FmCoinIcon className="h-4 w-4 shrink-0" />
                      <span className="font-mono text-xs font-extrabold text-cyan-200">
                        +{hud.fmDropsEarned} FM
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setMuted((prev) => !prev);
                    }}
                    aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400/25 bg-[#08101c]/92 text-slate-200 hover:bg-[#122033] hover:text-white"
                  >
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handlePause();
                    }}
                    aria-label="Spiel pausieren"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400/25 bg-[#08101c]/92 text-slate-200 hover:bg-[#122033] hover:text-white"
                  >
                    <Pause className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      handleExitToLobby();
                    }}
                    className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#08101c]/92 px-3 text-xs font-bold text-white hover:bg-[#122033]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Lobby
                  </button>
                </div>

                {/* Live Streamer Blizzard Event Button (Host in Streamer Lobby) */}
                {room && room.isStreamerLobby && isHost && (
                  <button
                    type="button"
                    disabled={blizzardCooldownSec > 0}
                    onClick={() => mpClient.triggerBlizzard()}
                    data-testid="streamer-blizzard-btn"
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold shadow-lg transition-colors ${
                      blizzardCooldownSec > 0
                        ? 'cursor-not-allowed border-slate-700 bg-[#08101c]/90 text-slate-400'
                        : 'border-cyan-300 bg-cyan-400 text-[#08101c] hover:bg-cyan-300'
                    }`}
                  >
                    <CloudSnow className="h-3.5 w-3.5" />
                    {blizzardCooldownSec > 0
                      ? `Schneesturm (${blizzardCooldownSec}s)`
                      : 'Schneesturm-Event auslösen'}
                  </button>
                )}

                {/* Multiplayer Quick Emotes (Keys 1 / 2 / 3) */}
                {room && (
                  <div className="flex items-center gap-1 rounded-xl border border-sky-400/25 bg-[#08101c]/92 p-1">
                    {(['🎅', '❄️', '🔥'] as EmoteSymbol[]).map((em, idx) => (
                      <button
                        key={em}
                        type="button"
                        tabIndex={-1}
                        onClick={() => handleSendEmote(em)}
                        title={`Emote ${em} (Taste ${idx + 1})`}
                        className="rounded-lg px-2 py-1 text-sm hover:bg-[#122033]"
                      >
                        {em}
                        <span className="ml-0.5 font-mono text-[9px] text-slate-400">{idx + 1}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom HUD: Power-Ups & Controls */}
            <div className="flex flex-col items-center gap-2">
              {hasBottomPowerUps && (
                <div
                  data-testid="bottom-powerup-dock"
                  className="pointer-events-auto flex flex-wrap items-center justify-center gap-2"
                >
                  {hud.iceBoostTimer > 0 && (
                    <div className="min-w-[126px] rounded-xl border border-cyan-300/70 bg-[#08101c]/95 px-3 py-2 shadow-lg">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-cyan-200">
                        <span className="inline-flex items-center gap-1">
                          <Snowflake className="h-3.5 w-3.5" />
                          Eis-Boost
                        </span>
                        <span className="font-mono tabular-nums">{hud.iceBoostTimer}s</span>
                      </div>
                    </div>
                  )}

                  {hud.jetpackTimer > 0 && (
                    <div className="min-w-[132px] rounded-xl border border-orange-400/70 bg-[#08101c]/95 px-3 py-2 shadow-lg">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-orange-300">
                        <span className="inline-flex items-center gap-1">
                          <Rocket className="h-3.5 w-3.5" />
                          {hud.jetpackVariant === 'long' ? 'XL-Jetpack' : 'Jetpack'}
                        </span>
                        <span className="font-mono tabular-nums">{hud.jetpackTimer}s</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-orange-400"
                          style={{ width: `${pct(hud.jetpackTimer, hud.jetpackMaxTimer || hud.jetpackTimer)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {hud.magnetTimer > 0 && (
                    <div className="min-w-[122px] rounded-xl border border-red-400/70 bg-[#08101c]/95 px-3 py-2 shadow-lg">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-red-300">
                        <span className="inline-flex items-center gap-1">
                          <Magnet className="h-3.5 w-3.5" />
                          Magnet
                        </span>
                        <span className="font-mono tabular-nums">{hud.magnetTimer}s</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-red-400"
                          style={{ width: `${pct(hud.magnetTimer, hud.magnetMaxTimer || hud.magnetTimer)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {hud.sneakersTimer > 0 && (
                    <div className="min-w-[126px] rounded-xl border border-emerald-400/70 bg-[#08101c]/95 px-3 py-2 shadow-lg">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-emerald-300">
                        <span className="inline-flex items-center gap-1">
                          <Zap className="h-3.5 w-3.5" />
                          Sneakers
                        </span>
                        <span className="font-mono tabular-nums">{hud.sneakersTimer}s</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-emerald-400"
                          style={{ width: `${pct(hud.sneakersTimer, hud.sneakersMaxTimer || hud.sneakersTimer)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {hud.multiplierTimer > 0 && (
                    <div className="min-w-[122px] rounded-xl border border-sky-400/70 bg-[#08101c]/95 px-3 py-2 shadow-lg">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-sky-300">
                        <span className="inline-flex items-center gap-1">
                          <Sparkles className="h-3.5 w-3.5" />
                          2x Score
                        </span>
                        <span className="font-mono tabular-nums">{hud.multiplierTimer}s</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-sky-400"
                          style={{ width: `${pct(hud.multiplierTimer, hud.multiplierMaxTimer || hud.multiplierTimer)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {hud.hoverboardActive ? (
                    <div
                      data-testid="hud-hoverboard-active"
                      className="min-w-[148px] rounded-xl border border-purple-400/80 bg-[#08101c]/95 px-3 py-2 shadow-lg"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-purple-300">
                        <span className="inline-flex items-center gap-1">
                          <Shield className="h-3.5 w-3.5" />
                          {activeBoard.name}
                        </span>
                        <span className="font-mono tabular-nums">{hud.hoverboardTimer}s</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-purple-400"
                          style={{ width: `${pct(hud.hoverboardTimer, hud.hoverboardMaxTimer || 20)}%` }}
                        />
                      </div>
                    </div>
                  ) : hud.hoverboardCooldownTimer > 0 ? (
                    <div className="min-w-[148px] rounded-xl border border-amber-400/70 bg-[#08101c]/95 px-3 py-2 shadow-lg">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-amber-300">
                        <span>Board Cooldown</span>
                        <span className="font-mono tabular-nums">{hud.hoverboardCooldownTimer.toFixed(1)}s</span>
                      </div>
                    </div>
                  ) : (
                    hud.hoverboardsOwned > 0 && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          handleActivateHoverboard();
                        }}
                        data-testid="activate-hoverboard-btn"
                        className="inline-flex items-center gap-2 rounded-xl border border-purple-400/60 bg-[#08101c]/95 px-3.5 py-2 text-xs font-extrabold text-purple-200 shadow-lg hover:bg-[#122033]"
                      >
                        <Shield className="h-3.5 w-3.5 text-purple-300" />
                        <span>
                          {activeBoard.name} ({hud.hoverboardsOwned}) ·{' '}
                          <span className="hidden sm:inline">
                            [{formatKeyCodeLabel(gameSettings.keybindings.hoverboard)}]
                          </span>
                          <span className="sm:hidden">Doppeltipp</span>
                        </span>
                      </button>
                    )
                  )}
                </div>
              )}

              <div className="flex w-full items-center justify-between gap-2 text-[11px] font-semibold text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">
                <span className="hidden sm:inline">
                  {formatKeyCodeLabel(gameSettings.keybindings.left)}/{formatKeyCodeLabel(gameSettings.keybindings.right)}: Spur ·{' '}
                  {formatKeyCodeLabel(gameSettings.keybindings.jump)}: Sprung ·{' '}
                  {formatKeyCodeLabel(gameSettings.keybindings.slide)}: Rolle ·{' '}
                  {formatKeyCodeLabel(gameSettings.keybindings.hoverboard)}: Board
                </span>
                <span className="sm:hidden">Wischen · Doppeltipp: Board</span>
                <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                  {activeMap.name} · {hud.speedKmh} km/h
                </span>
              </div>
            </div>
          </>
        )}

        {/* === PAUSED MODAL === */}
        {hud.phase === 'paused' && !modMenuOpen && (
          <div className="pointer-events-auto m-auto w-full max-w-sm rounded-2xl border border-sky-400/30 bg-[#0d1726] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-extrabold text-white">Pausiert</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-sky-400/20 bg-[#08101c] p-3">
              <div>
                <span className="block text-[11px] text-slate-400">Distanz</span>
                <span className="font-mono text-lg font-bold text-white tabular-nums">{hud.distance} m</span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-400">Spiel-Münzen</span>
                <span className="font-mono text-lg font-bold text-amber-200 tabular-nums">+{hud.coinsCollected}</span>
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleResume}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-extrabold text-[#08101c] hover:bg-sky-300"
              >
                <Play className="h-4 w-4 fill-current" />
                Fortsetzen
              </button>
              {!isGuestInRoom && (
                <button
                  type="button"
                  onClick={handleStartOrRestart}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/25 bg-[#122033] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#192d47]"
                >
                  <RotateCcw className="h-4 w-4" />
                  {isHost ? 'Rennen für alle neu starten' : 'Neustart'}
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenModMenu}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/35 bg-[#08101c] px-4 py-2.5 text-sm font-bold text-cyan-200 hover:bg-[#122033]"
              >
                <Sliders className="h-4 w-4" />
                FM Menü &amp; Grafik
              </button>
              <button
                type="button"
                onClick={handleExitToLobby}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
                Zurück zur Lobby
              </button>
            </div>
          </div>
        )}

        {/* === GAME OVER & WINNER PODIUM MODAL === */}
        {hud.phase === 'gameover' && (
          <div className="pointer-events-auto m-auto w-full max-w-md rounded-2xl border border-sky-400/30 bg-[#0d1726] p-6 text-center shadow-2xl">
            <span className="text-xs font-bold tracking-wider text-sky-300 uppercase">
              Run beendet · {activeMap.name} · {activeModeSpec.shortLabel}
            </span>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-white">
              {podiumPayload ? `Sieger: ${podiumPayload.winnerName}` : hud.gameOverReason}
            </h2>

            {podiumPayload && (
              <div
                data-testid="mp-winner-podium-card"
                className="mt-4 rounded-xl border border-amber-400/40 bg-[#08101c] p-3.5 text-left space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-extrabold text-amber-300">
                  <span className="flex items-center gap-1.5">
                    <Crown className="h-4 w-4" />
                    3D-Sieger-Podium (Top 3)
                  </span>
                  <span>Preis: {podiumPayload.prizeLabel}</span>
                </div>
                <div className="space-y-1 text-xs">
                  {podiumPayload.podium.map((entry) => (
                    <div key={entry.playerId} className="flex items-center justify-between text-white">
                      <span className="font-bold">
                        {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : '🥉'} {entry.name}
                      </span>
                      <span className="font-mono text-cyan-200">
                        {entry.distance} m · +{entry.rankPointsAwarded} RP
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {effectiveModeId === 'no-coin' ? (
              <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-xl border border-red-400/35 bg-[#08101c] p-3.5">
                <div>
                  <span className="block text-[11px] text-slate-400">Zeit</span>
                  <span className="font-mono text-lg font-black text-white tabular-nums">
                    {formatDurationMs(hud.runTimeSec)}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">Best</span>
                  <span className="font-mono text-lg font-bold text-amber-300 tabular-nums">
                    {formatDurationMs(displayedNoCoinBest)}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">Distanz</span>
                  <span className="font-mono text-lg font-bold text-emerald-300 tabular-nums">
                    {hud.distance} m
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-xl border border-sky-400/20 bg-[#08101c] p-3.5">
                <div>
                  <span className="block text-[11px] text-slate-400">Score</span>
                  <span className="text-lg font-extrabold text-white tabular-nums">
                    {hud.score.toLocaleString('de-DE')}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">Distanz</span>
                  <span className="font-mono text-lg font-bold text-white tabular-nums">
                    {hud.distance} m
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">Spiel-Münzen</span>
                  <span className="font-mono text-lg font-bold text-amber-200 tabular-nums">
                    +{hud.coinsCollected}
                  </span>
                </div>
              </div>
            )}

            {/* Key Revive ONLY when allowRevives === true (strictly hidden in No-Coin & Last-Runner) */}
            {activeModeSpec.allowRevives ? (
              <div className="mt-4 rounded-xl border border-sky-400/35 bg-[#08101c] p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-sky-300">
                    <KeyRound className="h-4 w-4" />
                    Schlüssel: {keysOwned}
                  </span>
                  <span className="text-[11px] text-slate-400">Räumt Züge frei</span>
                </div>
                <button
                  type="button"
                  disabled={keysOwned < reviveKeyCost}
                  onClick={handleReviveWithKey}
                  data-testid="revive-with-key-btn"
                  className={`mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold ${
                    keysOwned >= reviveKeyCost
                      ? 'bg-sky-400 text-[#08101c] hover:bg-sky-300'
                      : 'cursor-not-allowed border border-slate-700 bg-[#122033] text-slate-500'
                  }`}
                >
                  <KeyRound className="h-4 w-4" />
                  {keysOwned >= reviveKeyCost
                    ? `Mit ${reviveKeyCost} Schlüssel retten! [R]`
                    : `Nicht genug Schlüssel (${keysOwned} / ${reviveKeyCost})`}
                </button>
              </div>
            ) : (
              <div
                data-testid="no-revive-notice"
                className="mt-4 rounded-xl border border-red-400/30 bg-red-950/35 px-3 py-2 text-xs font-bold text-red-200"
              >
                <AlertTriangle className="inline h-3.5 w-3.5 mr-1.5" />
                {effectiveModeId === 'no-coin'
                  ? 'No-Coin-Modus: Keine Wiederbelebung möglich!'
                  : effectiveModeId === 'training'
                    ? 'Training-Sandbox: Kein Einsatz – starte jederzeit kostenlos neu!'
                    : 'Last Runner Standing: Ausgeschieden!'}
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
              {isGuestInRoom ? (
                <button
                  type="button"
                  onClick={onOpenMultiplayer}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-extrabold text-[#08101c] hover:bg-sky-300"
                >
                  <Users className="h-4 w-4" />
                  Multiplayer
                </button>
              ) : (
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStartOrRestart}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-extrabold text-[#08101c] hover:bg-sky-300"
                >
                  <RotateCcw className="h-4 w-4" />
                  {isHost ? 'Neues Rennen starten' : 'Nochmal'}
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenModMenu}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-sky-400/35 bg-[#122033] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#192d47]"
              >
                <Sliders className="h-4 w-4" />
                FM Menü
              </button>
              <button
                type="button"
                onClick={handleExitToLobby}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#08101c] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#122033]"
              >
                <ArrowLeft className="h-4 w-4" />
                Lobby
              </button>
            </div>
          </div>
        )}
      </div>

      {/* === IN-GAME FM MENÜ === */}
      {modMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="FM Menü"
          data-testid="fm-menu-modal"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
        >
          <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-sky-400/30 bg-[#0d1726] shadow-2xl">
            <div className="flex items-center justify-between border-b border-sky-400/15 bg-[#08101c] px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-400 text-[#08101c] font-black text-sm">
                  FM
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-white">
                    Subway Surfers V1.6 · FM Menü
                  </h2>
                  <p className="text-xs text-slate-400">
                    Grafik-Upgrade, Low-Spec, Training-Sandbox, Tasten, Maps &amp; Modi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseModMenu}
                aria-label="FM Menü schließen"
                className="rounded-lg border border-sky-400/20 bg-[#122033] p-2 text-slate-300 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {!isGuestInRoom && (
                  <button
                    type="button"
                    onClick={handleInGameRespawn}
                    data-testid="fm-menu-respawn-btn"
                    className="flex items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-950/50 px-3 py-3 text-xs font-extrabold text-sky-200 hover:bg-sky-900"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {isHost ? 'Match neu starten' : 'Neustart'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExitToLobby}
                  data-testid="fm-menu-lobby-btn"
                  className="flex items-center justify-center gap-2 rounded-xl border border-sky-400/25 bg-[#122033] px-3 py-3 text-xs font-bold text-white hover:bg-[#192d47]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Zurück zur Lobby
                </button>
                <button
                  type="button"
                  onClick={handleExitToPortal}
                  data-testid="fm-menu-portal-btn"
                  className="flex items-center justify-center gap-2 rounded-xl border border-red-400/35 bg-red-950/40 px-3 py-3 text-xs font-bold text-red-200 hover:bg-red-900"
                >
                  <Home className="h-4 w-4" />
                  Portal verlassen
                </button>
              </div>

              {/* Graphics + Winter Toggles */}
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-200 uppercase">
                  <Monitor className="h-4 w-4 text-emerald-400" />
                  Grafik-Qualität (60 FPS Fokus)
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {GRAPHICS_QUALITY_OPTIONS.map((opt) => {
                    const active =
                      !portalSettings.lowSpecMode && portalSettings.graphicsQuality === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`fm-menu-graphics-${opt.id}`}
                        onClick={() =>
                          onUpdatePortalSettings({ graphicsQuality: opt.id, lowSpecMode: false })
                        }
                        className={`rounded-xl border p-2.5 text-left ${
                          active
                            ? 'border-sky-300 bg-[#152946] text-white'
                            : 'border-sky-400/20 bg-[#0d1726] text-slate-300'
                        }`}
                      >
                        <p className="text-xs font-extrabold">{opt.label}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
                  <button
                    type="button"
                    data-testid="fm-menu-lowspec-toggle"
                    onClick={() =>
                      onUpdatePortalSettings({ lowSpecMode: !portalSettings.lowSpecMode })
                    }
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                      portalSettings.lowSpecMode
                        ? 'border-amber-300 bg-amber-400 text-[#08101c]'
                        : 'border-slate-700 bg-[#0d1726] text-slate-300'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Gauge className="h-3.5 w-3.5" />
                      Low-Spec
                    </span>
                    <span>{portalSettings.lowSpecMode ? 'AN' : 'Aus'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePortalSettings({ snowfallEnabled: !portalSettings.snowfallEnabled })
                    }
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                      portalSettings.snowfallEnabled
                        ? 'border-sky-300 bg-[#152946] text-white'
                        : 'border-slate-700 bg-[#0d1726] text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Snowflake className="h-3.5 w-3.5 text-sky-300" />
                      3D-Schnee
                    </span>
                    <span>{portalSettings.snowfallEnabled ? 'An' : 'Aus'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePortalSettings({
                        winterMusicEnabled: !portalSettings.winterMusicEnabled,
                      })
                    }
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                      portalSettings.winterMusicEnabled
                        ? 'border-amber-300 bg-amber-950/40 text-amber-200'
                        : 'border-slate-700 bg-[#0d1726] text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Music className="h-3.5 w-3.5 text-amber-300" />
                      Glöckchen-Musik
                    </span>
                    <span>{portalSettings.winterMusicEnabled ? 'An' : 'Aus'}</span>
                  </button>
                </div>

                <div className="border-t border-sky-400/15 pt-3 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-200 uppercase">
                    <Eye className="h-4 w-4 text-purple-400" />
                    Sichtweite
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {VIEW_DISTANCE_OPTIONS.map((opt) => {
                      const active = gameSettings.viewDistance === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateGameSettings({ viewDistance: opt.id })}
                          className={`rounded-xl border p-2.5 text-left ${
                            active
                              ? 'border-sky-300 bg-[#152946] text-white'
                              : 'border-sky-400/20 bg-[#0d1726] text-slate-300'
                          }`}
                        >
                          <p className="text-xs font-extrabold">{opt.label}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* V1.3 Training-Sandbox */}
              <div
                data-testid="fm-menu-training-section"
                className="rounded-xl border border-emerald-400/30 bg-[#08101c] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-200 uppercase">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    Training-Sandbox (frei einstellbar)
                  </div>
                  {effectiveModeId === 'training' ? (
                    <span className="rounded-lg border border-emerald-400/40 bg-emerald-950/50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-200">
                      Aktiv · {hud.trainingGodMode ? 'God-Mode AN' : 'God-Mode AUS'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={isGuestInRoom}
                      onClick={() => handleInGameModeSelect('training')}
                      data-testid="fm-menu-start-training-btn"
                      className="rounded-lg bg-emerald-400 px-3 py-1.5 text-[11px] font-extrabold text-[#08101c] hover:bg-emerald-300 disabled:opacity-50"
                    >
                      Training starten
                    </button>
                  )}
                </div>

                {effectiveModeId === 'training' ? (
                  <>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="rounded-xl border border-emerald-400/20 bg-[#0d1726] p-3">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-200">
                          <span>Tempo</span>
                          <span className="font-mono text-emerald-300">
                            {trainingConfig.speed.toFixed(1)} m/s ·{' '}
                            {Math.round(trainingConfig.speed * 3.6)} km/h
                          </span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={44}
                          step={0.5}
                          value={trainingConfig.speed}
                          onChange={(e) =>
                            onUpdateTrainingConfig({ speed: Number(e.target.value) })
                          }
                          aria-label="Training Tempo"
                          data-testid="training-speed-slider"
                          className="mt-2 w-full accent-emerald-400 cursor-pointer"
                        />
                      </div>
                      <div className="rounded-xl border border-emerald-400/20 bg-[#0d1726] p-3">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-200">
                          <span>Schwerkraft</span>
                          <span className="font-mono text-emerald-300">
                            {trainingConfig.gravity.toFixed(0)} m/s²
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={80}
                          step={1}
                          value={trainingConfig.gravity}
                          onChange={(e) =>
                            onUpdateTrainingConfig({ gravity: Number(e.target.value) })
                          }
                          aria-label="Training Schwerkraft"
                          data-testid="training-gravity-slider"
                          className="mt-2 w-full accent-emerald-400 cursor-pointer"
                        />
                      </div>
                      <div className="rounded-xl border border-emerald-400/20 bg-[#0d1726] p-3">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-200">
                          <span>Sprungkraft</span>
                          <span className="font-mono text-emerald-300">
                            {trainingConfig.jumpMultiplier.toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.6}
                          max={2.2}
                          step={0.05}
                          value={trainingConfig.jumpMultiplier}
                          onChange={(e) =>
                            onUpdateTrainingConfig({ jumpMultiplier: Number(e.target.value) })
                          }
                          aria-label="Training Sprungkraft"
                          data-testid="training-jump-slider"
                          className="mt-2 w-full accent-emerald-400 cursor-pointer"
                        />
                      </div>
                      <div className="rounded-xl border border-emerald-400/20 bg-[#0d1726] p-3">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-200">
                          <span>Spawn-Rate</span>
                          <span className="font-mono text-emerald-300">
                            {trainingConfig.spawnRateMultiplier.toFixed(1)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={2}
                          step={0.1}
                          value={trainingConfig.spawnRateMultiplier}
                          onChange={(e) =>
                            onUpdateTrainingConfig({
                              spawnRateMultiplier: Number(e.target.value),
                            })
                          }
                          aria-label="Training Spawn-Rate"
                          data-testid="training-spawnrate-slider"
                          className="mt-2 w-full accent-emerald-400 cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {([
                        ['godMode', 'God-Mode', trainingConfig.godMode],
                        ['obstaclesEnabled', 'Hindernisse', trainingConfig.obstaclesEnabled],
                        ['coinsEnabled', 'Münzen', trainingConfig.coinsEnabled],
                        ['powerUpsEnabled', 'Power-Ups', trainingConfig.powerUpsEnabled],
                      ] as Array<[keyof TrainingConfig, string, boolean]>).map(([key, label, on]) => (
                        <button
                          key={key}
                          type="button"
                          data-testid={`training-toggle-${key}`}
                          onClick={() => onUpdateTrainingConfig({ [key]: !on })}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-[11px] font-extrabold ${
                            on
                              ? 'border-emerald-300 bg-emerald-950/60 text-emerald-200'
                              : 'border-slate-700 bg-[#0d1726] text-slate-400'
                          }`}
                        >
                          <span>{label}</span>
                          <span>{on ? 'AN' : 'Aus'}</span>
                        </button>
                      ))}
                    </div>

                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-300">
                        Boosts &amp; Mod-Effekte testen (kostenlos)
                      </span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {([
                          ['hoverboard', 'Hoverboard'],
                          ['jetpack-short', 'Jetpack'],
                          ['jetpack-long', 'XL-Jetpack'],
                          ['magnet', 'Magnet'],
                          ['sneakers', 'Sneakers'],
                          ['multiplier', '2x Score'],
                          ['ice-boost', 'Eis-Boost'],
                          ['all', 'Alle Boosts'],
                        ] as Array<[TrainingBoostKind, string]>).map(([kind, label]) => (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => handleTrainingBoost(kind)}
                            data-testid={`training-boost-${kind}`}
                            className="rounded-lg border border-purple-400/35 bg-purple-950/30 px-2.5 py-1.5 text-[11px] font-bold text-purple-100 hover:bg-purple-900/40"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-emerald-400/15 pt-2.5">
                      <button
                        type="button"
                        onClick={handleTrainingRespawn}
                        data-testid="training-respawn-btn"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-2 text-[11px] font-extrabold text-[#08101c] hover:bg-emerald-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Respawn
                      </button>
                      <span className="text-[11px] text-slate-400">
                        Änderungen wirken sofort. Respawn setzt Strecke &amp; Timer zurück.
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    Eigener Sandbox-Modus: Speed, Schwerkraft, Sprunghöhe, Hindernisse/Münzen/
                    Power-Ups an/aus, Spawn-Rate, God-Mode, Respawn und alle Boosts testen – ohne
                    Rewards oder Risiko.
                  </p>
                )}
              </div>

              {/* Sensitivity & Speed Limit */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                    <span className="uppercase">Empfindlichkeit</span>
                    <span className="font-mono text-sky-300">{gameSettings.sensitivity.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={5}
                    step={0.5}
                    value={gameSettings.sensitivity}
                    onChange={(e) => onUpdateGameSettings({ sensitivity: Number(e.target.value) })}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>

                <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                    <span className="flex items-center gap-1.5 uppercase">
                      <Gauge className="h-4 w-4 text-sky-400" />
                      Tempo-Limit
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateGameSettings({
                          speedLimit: gameSettings.speedLimit === null ? 28 : null,
                        })
                      }
                      className="rounded-md border border-sky-400/30 bg-[#0d1726] px-2 py-0.5 text-[11px] font-bold text-sky-300"
                    >
                      {gameSettings.speedLimit === null
                        ? 'Unbegrenzt'
                        : `${Math.round(gameSettings.speedLimit * 3.6)} km/h`}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={18}
                    max={36}
                    step={2}
                    disabled={gameSettings.speedLimit === null}
                    value={gameSettings.speedLimit ?? 28}
                    onChange={(e) => onUpdateGameSettings({ speedLimit: Number(e.target.value) })}
                    className="w-full accent-sky-400 cursor-pointer disabled:opacity-40"
                  />
                </div>
              </div>

              {/* Keybindings */}
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-bold text-slate-200 uppercase">
                    <Keyboard className="h-4 w-4 text-amber-400" />
                    Tastenbelegung
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateGameSettings({ keybindings: { ...DEFAULT_KEYBINDINGS } })}
                    className="text-[11px] font-semibold text-slate-400 hover:text-white"
                  >
                    Standard
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {KEYBIND_ACTIONS.map((action) => {
                    const capturing = bindingTarget === action.key;
                    const code = gameSettings.keybindings[action.key];
                    return (
                      <div
                        key={action.key}
                        className="flex items-center justify-between rounded-lg border border-sky-400/15 bg-[#0d1726] px-3 py-2"
                      >
                        <span className="text-xs font-semibold text-slate-300">{action.label}</span>
                        <button
                          type="button"
                          onClick={() => setBindingTarget(capturing ? null : action.key)}
                          className={`rounded-md border px-2.5 py-1 font-mono text-xs font-bold ${
                            capturing
                              ? 'border-amber-400 bg-amber-400 text-[#08101c]'
                              : 'border-sky-400/30 bg-[#08101c] text-white'
                          }`}
                        >
                          {capturing ? 'Taste...' : formatKeyCodeLabel(code)}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quick Map & Mode Switcher */}
              <div>
                <span className="block text-xs font-bold tracking-wide text-slate-300 uppercase">
                  Map wechseln
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {MAPS_CATALOG.map((map) => {
                    const active = effectiveMapId === map.id;
                    return (
                      <button
                        key={map.id}
                        type="button"
                        disabled={isGuestInRoom}
                        onClick={() => handleInGameMapSelect(map.id)}
                        className={`rounded-xl border p-2 text-left text-xs ${
                          active
                            ? 'border-sky-300 bg-[#152946] text-white font-bold'
                            : 'border-sky-400/20 bg-[#08101c] text-slate-300'
                        } ${isGuestInRoom ? 'opacity-60 cursor-not-allowed' : ''}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="truncate">{map.name}</span>
                          {active && <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-bold tracking-wide text-slate-300 uppercase">
                  Spielmodus wechseln
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {GAME_MODES.map((mode) => {
                    const active = effectiveModeId === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        disabled={isGuestInRoom}
                        onClick={() => handleInGameModeSelect(mode.id)}
                        className={`rounded-xl border p-2 text-left text-xs ${
                          active
                            ? 'border-sky-300 bg-[#152946] text-white font-bold'
                            : 'border-sky-400/20 bg-[#08101c] text-slate-300'
                        } ${isGuestInRoom ? 'opacity-60 cursor-not-allowed' : ''}`}
                      >
                        {mode.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseModMenu}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-sm font-extrabold text-[#08101c] hover:bg-sky-300"
              >
                <Play className="h-4 w-4 fill-current" />
                Weiterspielen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
