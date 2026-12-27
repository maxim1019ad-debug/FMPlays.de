import { useState } from 'react';
import {
  ArrowLeft,
  ArrowUpCircle,
  Check,
  Flame,
  KeyRound,
  Lock,
  Magnet,
  MapPin,
  Moon,
  Play,
  Rocket,
  Shield,
  Snowflake,
  Sparkles,
  TrainFront,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import {
  HOVERBOARDS_CATALOG,
  MAIN_GAME,
  SKINS_CATALOG,
  type HoverboardItem,
  type SkinOutfitItem,
} from '../data/catalog';
import {
  GAME_MODES,
  HOVERBOARD_PACK_AMOUNT,
  HOVERBOARD_PACK_COST_COINS,
  KEY_PACK_AMOUNT,
  KEY_PACK_COST_COINS,
  MAPS_CATALOG,
  UPGRADES_CATALOG,
  getMagnetRadius,
  getMapById,
  getModeById,
  getPowerUpDuration,
  getUpgradeCost,
  type GameModeId,
  type MapId,
  type UpgradeId,
  type UpgradeLevels,
} from '../data/maps';
import type { LiveEventsConfig } from '../game/runnerRules';
import type { RoomSnapshot } from '../utils/multiplayerProtocol';
import {
  canBuyBoard,
  canBuySkin,
  formatDurationMs,
  formatFmCoins,
  formatNormalCoins,
  getBoardById,
  type PortalState,
} from '../utils/portalLogic';
import { SkinPortrait } from './SkinPortrait';
import { CoinIcon, FmCoinIcon } from './TopNav';

type LobbyTab = 'track' | 'loadout' | 'upgrades';

interface SubwayLobbyProps {
  portalState: PortalState;
  activeSkin: SkinOutfitItem;
  liveEvents: LiveEventsConfig;
  room: RoomSnapshot | null;
  selfId?: string | null;
  onToggleLiveEvent: (key: keyof LiveEventsConfig) => void;
  onSelectMap: (mapId: MapId) => void;
  onSelectMode: (modeId: GameModeId) => void;
  onBuyOrEquipSkin: (skin: SkinOutfitItem) => void;
  onBuyOrEquipBoard: (board: HoverboardItem) => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onBuyKeyPack: () => void;
  onBuyHoverboardPack: () => void;
  onOpenMultiplayer: () => void;
  onStartGame: () => void;
  onBackToPortal: () => void;
}

function UpgradeIcon({ id, className }: { id: UpgradeId; className?: string }) {
  switch (id) {
    case 'jetpack':
      return <Rocket className={className} />;
    case 'magnet':
      return <Magnet className={className} />;
    case 'sneakers':
      return <Zap className={className} />;
    case 'multiplier':
      return <Sparkles className={className} />;
    case 'hoverboard':
      return <Shield className={className} />;
  }
}

export function SubwayLobby({
  portalState,
  activeSkin,
  liveEvents,
  room,
  selfId = null,
  onToggleLiveEvent,
  onSelectMap,
  onSelectMode,
  onBuyOrEquipSkin,
  onBuyOrEquipBoard,
  onBuyUpgrade,
  onBuyKeyPack,
  onBuyHoverboardPack,
  onOpenMultiplayer,
  onStartGame,
  onBackToPortal,
}: SubwayLobbyProps) {
  const [tab, setTab] = useState<LobbyTab>('track');

  const selectedMap = getMapById(room ? room.mapId : portalState.selectedMapId);
  const selectedMode = getModeById(room ? room.modeId : portalState.selectedModeId);
  const activeBoard = getBoardById(portalState.activeBoardId);
  const isRoomHost = Boolean(room && selfId && room.hostId === selfId);
  const isRoomGuestWaiting = Boolean(room && !isRoomHost && room.status !== 'running');

  return (
    <main className="relative z-20 mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      {/* Top Game Lobby Banner */}
      <section className="rounded-2xl border border-sky-400/30 bg-[#0d1726] p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <button
              type="button"
              onClick={onBackToPortal}
              data-testid="lobby-back-portal-btn"
              className="mt-0.5 inline-flex items-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#122033] px-3 py-2 text-xs font-bold text-slate-200 hover:bg-[#192d47] hover:text-white shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              Portal
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-sky-400 px-2 py-0.5 text-[11px] font-black text-[#08101c] uppercase">
                  Subway Surfers Lobby
                </span>
                <span className="rounded border border-sky-400/25 bg-[#08101c] px-2 py-0.5 text-[11px] font-bold text-slate-200">
                  {selectedMap.name}
                </span>
                <span className="rounded border border-cyan-400/30 bg-[#08101c] px-2 py-0.5 text-[11px] font-bold text-cyan-300">
                  {selectedMode.shortLabel}
                </span>
              </div>
              <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl truncate">
                {MAIN_GAME.title}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-300">
                Wähle aus 7 Maps (inkl. Winter Wonderland &amp; Barcelona), 5 Modi (inkl. Training-Sandbox), deinem Skin &amp; Hoverboard oder starte eine Mega-Lobby.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-3 rounded-xl border border-sky-400/25 bg-[#08101c] px-3.5 py-2 text-xs font-bold">
              <span className="flex items-center gap-1.5 text-amber-200 tabular-nums">
                <CoinIcon className="h-3.5 w-3.5" />
                {portalState.coins.toLocaleString('de-DE')}
              </span>
              <span className="text-slate-600">|</span>
              <span className="flex items-center gap-1.5 text-cyan-200 tabular-nums">
                <FmCoinIcon className="h-3.5 w-3.5" />
                {portalState.fmCoins} FM
              </span>
              <span className="text-slate-600">|</span>
              <span className="flex items-center gap-1 text-purple-300 tabular-nums">
                <Shield className="h-3.5 w-3.5" />
                {portalState.hoverboards}
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenMultiplayer}
              data-testid="lobby-multiplayer-btn"
              className="inline-flex items-center gap-2 rounded-xl border border-sky-400/30 bg-[#122033] px-4 py-3 text-xs font-bold text-white hover:bg-[#192d47] whitespace-nowrap"
            >
              <Users className="h-4 w-4 text-sky-300" />
              {room ? `Lobby ${room.code} (${room.players.length})` : 'Mega-Multiplayer'}
            </button>

            <button
              type="button"
              onClick={onStartGame}
              data-start="true"
              data-testid="lobby-start-game-btn"
              className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-6 py-3 text-sm font-extrabold text-[#08101c] transition-colors hover:bg-sky-300 shadow-lg whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              {isRoomHost
                ? 'Rennen für alle starten'
                : isRoomGuestWaiting
                  ? 'Warte auf Host...'
                  : 'Run starten'}
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-sky-400/15 pt-4">
          <button
            type="button"
            onClick={() => setTab('track')}
            data-testid="lobby-tab-track"
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
              tab === 'track'
                ? 'bg-sky-400 text-[#08101c]'
                : 'border border-sky-400/20 bg-[#08101c] text-slate-300 hover:text-white'
            }`}
          >
            7 Maps &amp; 5 Spielmodi
          </button>
          <button
            type="button"
            onClick={() => setTab('loadout')}
            data-testid="lobby-tab-loadout"
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
              tab === 'loadout'
                ? 'bg-sky-400 text-[#08101c]'
                : 'border border-sky-400/20 bg-[#08101c] text-slate-300 hover:text-white'
            }`}
          >
            Skins &amp; Boards ({activeSkin.name} · {activeBoard.name})
          </button>
          <button
            type="button"
            onClick={() => setTab('upgrades')}
            data-testid="lobby-tab-upgrades"
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
              tab === 'upgrades'
                ? 'bg-sky-400 text-[#08101c]'
                : 'border border-sky-400/20 bg-[#08101c] text-slate-300 hover:text-white'
            }`}
          >
            Upgrades &amp; Vorrat (Spiel-Münzen)
          </button>

          <div className="ml-auto hidden sm:flex items-center gap-3 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              Best: <strong className="font-mono text-white">{portalState.bestScore.toLocaleString('de-DE')}</strong>
            </span>
            <span>·</span>
            <span>
              No-Coin: <strong className="font-mono text-emerald-300">{formatDurationMs(portalState.bestNoCoinTimeSec)}</strong>
            </span>
          </div>
        </div>
      </section>

      {/* TAB 1: Maps & Modes */}
      {tab === 'track' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-6">
            {/* 4 Modes */}
            <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-sky-200">
                1. Spielmodus wählen (5 Modi)
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {GAME_MODES.map((mode) => {
                  const active = portalState.selectedModeId === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onSelectMode(mode.id)}
                      data-testid={`lobby-mode-${mode.id}`}
                      className={`rounded-xl border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-sky-300 bg-[#152946]'
                          : 'border-sky-400/20 bg-[#08101c] hover:border-sky-400/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-extrabold text-white">{mode.name}</span>
                        {active && <Check className="h-4 w-4 text-emerald-400 shrink-0" />}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {mode.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 7 Maps */}
            <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-sky-200">
                  2. Map &amp; Stadt-Umgebung wählen ({MAPS_CATALOG.length} Welten)
                </h2>
                <span className="text-xs text-slate-400">
                  Winter Wonderland · Barcelona Strand · Berlin Brücken
                </span>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {MAPS_CATALOG.map((map) => {
                  const active = portalState.selectedMapId === map.id;
                  const topColor = `#${map.skyTopHex.toString(16).padStart(6, '0')}`;
                  const horizonColor = `#${map.skyHorizonHex.toString(16).padStart(6, '0')}`;
                  return (
                    <button
                      key={map.id}
                      type="button"
                      onClick={() => onSelectMap(map.id)}
                      data-testid={`lobby-map-${map.id}`}
                      className={`flex flex-col justify-between overflow-hidden rounded-xl border text-left transition-colors ${
                        active
                          ? 'border-sky-300 bg-[#152946]'
                          : 'border-sky-400/20 bg-[#08101c] hover:border-sky-400/50'
                      }`}
                    >
                      <div
                        className="flex h-20 w-full flex-col justify-between p-3"
                        style={{
                          background: `linear-gradient(155deg, ${topColor} 0%, ${horizonColor} 100%)`,
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 rounded bg-[#08101c]/85 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                            {map.isSeasonalWinter && <Snowflake className="h-3 w-3 text-cyan-300" />}
                            {map.badge}
                          </span>
                          {active && (
                            <span className="rounded bg-sky-400 px-2 py-0.5 text-[10px] font-black text-[#08101c]">
                              Aktiv
                            </span>
                          )}
                        </div>
                        <span className="text-base font-extrabold text-white drop-shadow">
                          {map.name}
                        </span>
                      </div>

                      <div className="p-3 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                          <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: map.accentHex }} />
                          <span className="truncate">{map.subtitle}</span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-400 line-clamp-2">
                          {map.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right: Live Events & Controls */}
          <div className="lg:col-span-4 space-y-6">
            <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-4">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-sky-200">
                Live-Events für den Run
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onToggleLiveEvent('moreTrains')}
                  data-testid="live-event-moreTrains"
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                    liveEvents.moreTrains
                      ? 'border-amber-400 bg-amber-950/50 text-amber-200'
                      : 'border-sky-400/20 bg-[#08101c] text-slate-300 hover:border-sky-400/50'
                  }`}
                >
                  <TrainFront className="h-3.5 w-3.5 shrink-0" />
                  <span>Mehr Züge</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleLiveEvent('doubleCoins')}
                  data-testid="live-event-doubleCoins"
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                    liveEvents.doubleCoins
                      ? 'border-yellow-400 bg-yellow-950/50 text-yellow-200'
                      : 'border-sky-400/20 bg-[#08101c] text-slate-300 hover:border-sky-400/50'
                  }`}
                >
                  <CoinIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>2x Münzen</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleLiveEvent('nightMode')}
                  data-testid="live-event-nightMode"
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                    liveEvents.nightMode
                      ? 'border-indigo-400 bg-indigo-950/50 text-indigo-200'
                      : 'border-sky-400/20 bg-[#08101c] text-slate-300 hover:border-sky-400/50'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5 shrink-0" />
                  <span>Nacht-Modus</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleLiveEvent('turboPhase')}
                  data-testid="live-event-turboPhase"
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                    liveEvents.turboPhase
                      ? 'border-rose-400 bg-rose-950/50 text-rose-200'
                      : 'border-sky-400/20 bg-[#08101c] text-slate-300 hover:border-sky-400/50'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5 shrink-0" />
                  <span>Turbo-Phase</span>
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-3">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-sky-200">
                Steuerung &amp; V1.6 Features
              </h2>
              <ul className="space-y-2 text-xs text-slate-300">
                <li className="flex items-center justify-between rounded-xl bg-[#08101c] px-3 py-2">
                  <span>Smoother Spurwechsel (Roll-Tilt)</span>
                  <span className="font-mono font-bold text-white">A / D / Pfeile</span>
                </li>
                <li className="flex items-center justify-between rounded-xl bg-[#08101c] px-3 py-2">
                  <span>Zug-Rampen &amp; Zugdach-Rolle</span>
                  <span className="font-mono font-bold text-cyan-300">W / S</span>
                </li>
                <li className="flex items-center justify-between rounded-xl bg-[#08101c] px-3 py-2">
                  <span>3D-Hoverboard (Schockwelle)</span>
                  <span className="font-mono font-bold text-purple-300">Leertaste</span>
                </li>
                <li className="flex items-center justify-between rounded-xl bg-[#08101c] px-3 py-2">
                  <span>Multiplayer-Emotes</span>
                  <span className="font-mono font-bold text-amber-300">1 · 2 · 3</span>
                </li>
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: Skins & Hoverboards */}
      {tab === 'loadout' && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="font-display text-lg font-extrabold text-white">
              Legendäre Hoverboards ({activeBoard.name})
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {HOVERBOARDS_CATALOG.map((board) => {
                const owned = portalState.ownedBoardIds.includes(board.id);
                const equipped = portalState.activeBoardId === board.id;
                const affordable = canBuyBoard(portalState, board);

                return (
                  <article
                    key={board.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 ${
                      equipped ? 'border-cyan-300 bg-[#152946]' : 'border-sky-400/20 bg-[#0d1726]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold" style={{ color: board.accentHex }}>
                          {board.rarityLabel}
                        </span>
                        <span className="font-mono text-xs font-bold text-white">
                          {board.eventExclusive
                            ? 'Exklusiv'
                            : board.price === 0
                              ? 'Basis'
                              : board.currency === 'fm'
                                ? formatFmCoins(board.price)
                                : formatNormalCoins(board.price)}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-base font-extrabold text-white">{board.name}</h3>
                      <p className="mt-1 text-xs text-slate-400">{board.description}</p>
                    </div>
                    <div className="mt-4">
                      {equipped ? (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl border border-cyan-300/40 bg-[#08101c] py-2 text-xs font-bold text-cyan-200"
                        >
                          Ausgerüstet
                        </button>
                      ) : owned ? (
                        <button
                          type="button"
                          onClick={() => onBuyOrEquipBoard(board)}
                          className="w-full rounded-xl bg-white py-2 text-xs font-extrabold text-[#08101c]"
                        >
                          Ausrüsten
                        </button>
                      ) : board.eventExclusive ? (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl border border-amber-400/35 bg-amber-950/35 py-2 text-xs font-bold text-amber-200 cursor-not-allowed"
                        >
                          <Lock className="inline h-3 w-3 mr-1" />
                          {board.id === 'feuerwerk-board'
                            ? 'Nur im Silvester-Geschenk'
                            : 'Nur im Event-Geschenk'}
                        </button>
                      ) : affordable ? (
                        <button
                          type="button"
                          onClick={() => onBuyOrEquipBoard(board)}
                          className="w-full rounded-xl bg-cyan-400 py-2 text-xs font-extrabold text-[#08101c]"
                        >
                          Kaufen ({formatFmCoins(board.price)})
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl border border-slate-700 bg-[#08101c] py-2 text-xs font-semibold text-slate-500 cursor-not-allowed"
                        >
                          <Lock className="inline h-3 w-3 mr-1" />
                          Zu wenig FM
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-lg font-extrabold text-white">
              Runner-Skins ({activeSkin.name})
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SKINS_CATALOG.map((skin) => {
                const isOwned = portalState.ownedSkinIds.includes(skin.id);
                const isEquipped = portalState.activeSkinId === skin.id;
                const affordable = canBuySkin(portalState, skin);

                return (
                  <article
                    key={skin.id}
                    data-testid={`lobby-skin-${skin.id}`}
                    className={`flex flex-col justify-between overflow-hidden rounded-2xl border ${
                      isEquipped ? 'border-sky-300 bg-[#152946]' : 'border-sky-400/20 bg-[#0d1726]'
                    }`}
                  >
                    <div>
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#08101c]">
                        <SkinPortrait skin={skin} />
                      </div>
                      <div className="p-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-base font-extrabold text-white">{skin.name}</h3>
                          <span className="font-mono text-xs font-bold text-slate-200 shrink-0">
                            {skin.price === 0
                              ? 'Kostenlos'
                              : skin.eventExclusive
                                ? skin.id === 'silvester-koenig'
                                  ? '31.12.'
                                  : '24.12.'
                                : skin.currency === 'fm'
                                  ? formatFmCoins(skin.price)
                                  : formatNormalCoins(skin.price)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">{skin.description}</p>
                      </div>
                    </div>

                    <div className="border-t border-sky-400/15 p-3.5">
                      {isEquipped ? (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl border border-sky-300/40 bg-[#08101c] py-2 text-xs font-bold text-white"
                        >
                          Ausgerüstet
                        </button>
                      ) : isOwned ? (
                        <button
                          type="button"
                          onClick={() => onBuyOrEquipSkin(skin)}
                          className="w-full rounded-xl bg-white py-2 text-xs font-extrabold text-[#08101c]"
                        >
                          Ausrüsten
                        </button>
                      ) : affordable ? (
                        <button
                          type="button"
                          onClick={() => onBuyOrEquipSkin(skin)}
                          className="w-full rounded-xl bg-sky-400 py-2 text-xs font-extrabold text-[#08101c]"
                        >
                          Kaufen (
                          {skin.currency === 'fm'
                            ? formatFmCoins(skin.price)
                            : formatNormalCoins(skin.price)}
                          )
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl border border-slate-700 bg-[#08101c] py-2 text-xs font-semibold text-slate-500 cursor-not-allowed"
                        >
                          {skin.eventExclusive
                            ? skin.id === 'silvester-koenig'
                              ? 'Silvester-Exklusiv'
                              : 'Heiligabend-Exklusiv'
                            : 'Gesperrt'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Upgrades & Supply Packs */}
      {tab === 'upgrades' && (
        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <article className="flex items-center justify-between gap-4 rounded-2xl border border-sky-400/30 bg-[#0d1726] p-5">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-sky-400/40 bg-[#08101c]">
                  <KeyRound className="h-6 w-6 text-sky-400" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    {KEY_PACK_AMOUNT}x Rettungs-Schlüssel
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Für Klassik &amp; Speed-Rush. Aktuell: {portalState.keys} Schlüssel.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={portalState.coins < KEY_PACK_COST_COINS}
                onClick={onBuyKeyPack}
                className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-extrabold ${
                  portalState.coins >= KEY_PACK_COST_COINS
                    ? 'bg-sky-400 text-[#08101c] hover:bg-sky-300'
                    : 'cursor-not-allowed border border-slate-700 bg-[#08101c] text-slate-500'
                }`}
              >
                +{KEY_PACK_AMOUNT} ({formatNormalCoins(KEY_PACK_COST_COINS)})
              </button>
            </article>

            <article className="flex items-center justify-between gap-4 rounded-2xl border border-purple-400/30 bg-[#0d1726] p-5">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-purple-400/40 bg-[#08101c]">
                  <Shield className="h-6 w-6 text-purple-300" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    {HOVERBOARD_PACK_AMOUNT}x Hoverboards
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Crash-Schutz &amp; Surfen. Aktuell: {portalState.hoverboards} Boards.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={portalState.coins < HOVERBOARD_PACK_COST_COINS}
                onClick={onBuyHoverboardPack}
                className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-extrabold ${
                  portalState.coins >= HOVERBOARD_PACK_COST_COINS
                    ? 'bg-purple-400 text-[#08101c] hover:bg-purple-300'
                    : 'cursor-not-allowed border border-slate-700 bg-[#08101c] text-slate-500'
                }`}
              >
                +{HOVERBOARD_PACK_AMOUNT} ({formatNormalCoins(HOVERBOARD_PACK_COST_COINS)})
              </button>
            </article>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {UPGRADES_CATALOG.map((spec) => {
              const level = Math.min(spec.maxLevel, Math.max(1, portalState.upgradeLevels[spec.id] ?? 1));
              const cost = getUpgradeCost(spec, level);
              const isMax = cost === null;
              const canAfford = !isMax && portalState.coins >= cost;
              const durationNow = getPowerUpDuration(spec.id, portalState.upgradeLevels);
              const nextLevels: UpgradeLevels = {
                ...portalState.upgradeLevels,
                [spec.id]: Math.min(spec.maxLevel, level + 1),
              };
              const durationNext = getPowerUpDuration(spec.id, nextLevels);

              return (
                <article
                  key={spec.id}
                  className="flex flex-col justify-between rounded-2xl border border-sky-400/20 bg-[#0d1726] p-5"
                >
                  <div>
                    <div className="flex items-center gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-[#08101c]"
                        style={{ borderColor: `${spec.accentHex}66` }}
                      >
                        <UpgradeIcon id={spec.id} className="h-5 w-5 text-white" />
                      </div>
                      <div>
                        <h3 className="text-base font-extrabold text-white">{spec.name}</h3>
                        <span className="font-mono text-xs font-semibold text-slate-400">
                          Level {level} / {spec.maxLevel}
                        </span>
                      </div>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-slate-300">
                      {spec.description}
                    </p>

                    <div className="mt-3 grid grid-cols-5 gap-1.5">
                      {Array.from({ length: spec.maxLevel }).map((_, idx) => (
                        <div
                          key={idx}
                          className="h-2 rounded-sm"
                          style={{
                            backgroundColor: idx < level ? spec.accentHex : '#1e293b',
                          }}
                        />
                      ))}
                    </div>

                    <div className="mt-3 space-y-1 rounded-xl border border-sky-400/15 bg-[#08101c] p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Aktive Dauer</span>
                        <span className="font-mono font-bold text-white">
                          {durationNow.toFixed(1)} s
                          {!isMax && (
                            <span className="ml-1.5 text-emerald-400">→ {durationNext.toFixed(1)} s</span>
                          )}
                        </span>
                      </div>
                      {spec.id === 'magnet' && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Magnet-Reichweite</span>
                          <span className="font-mono font-bold text-white">
                            {getMagnetRadius(portalState.upgradeLevels).toFixed(1)} m
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 border-t border-sky-400/15 pt-3.5">
                    {isMax ? (
                      <div className="flex w-full items-center justify-center rounded-xl border border-emerald-400/35 bg-[#08101c] py-2 text-xs font-extrabold text-emerald-300 uppercase">
                        Max Level erreicht
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onBuyUpgrade(spec.id)}
                        className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold ${
                          canAfford
                            ? 'bg-amber-400 text-[#08101c] hover:bg-amber-300'
                            : 'cursor-not-allowed border border-slate-700 bg-[#08101c] text-slate-500'
                        }`}
                      >
                        <ArrowUpCircle className="h-4 w-4" />
                        <span>Upgrade ({formatNormalCoins(cost)})</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
}
