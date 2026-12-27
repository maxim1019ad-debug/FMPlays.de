import {
  ArrowLeft,
  ArrowUpCircle,
  Check,
  Gift,
  KeyRound,
  Lock,
  Magnet,
  Rocket,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  HOVERBOARDS_CATALOG,
  SKINS_CATALOG,
  type HoverboardItem,
  type SkinOutfitItem,
} from '../data/catalog';
import {
  HOVERBOARD_PACK_AMOUNT,
  HOVERBOARD_PACK_COST_COINS,
  KEY_PACK_AMOUNT,
  KEY_PACK_COST_COINS,
  UPGRADES_CATALOG,
  getMagnetRadius,
  getPowerUpDuration,
  getUpgradeCost,
  type UpgradeId,
  type UpgradeLevels,
} from '../data/maps';
import {
  canBuyBoard,
  canBuySkin,
  formatFmCoins,
  formatNormalCoins,
  type PortalState,
} from '../utils/portalLogic';
import type { WeeklyRotation } from '../game/eventEngine';
import { SkinPortrait } from './SkinPortrait';
import { CoinIcon, FmCoinIcon } from './TopNav';

interface SkinsLockerProps {
  portalState: PortalState;
  onBuyOrEquipSkin: (skin: SkinOutfitItem) => void;
  onBuyOrEquipBoard: (board: HoverboardItem) => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onBuyKeyPack: () => void;
  onBuyHoverboardPack: () => void;
  onGoToHome: () => void;
  weeklyRotation: WeeklyRotation;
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

export function SkinsLocker({
  portalState,
  onBuyOrEquipSkin,
  onBuyOrEquipBoard,
  onBuyUpgrade,
  onBuyKeyPack,
  onBuyHoverboardPack,
  onGoToHome,
  weeklyRotation,
}: SkinsLockerProps) {
  const premiumSkins = SKINS_CATALOG.filter((s) => s.currency === 'fm');
  const standardSkins = SKINS_CATALOG.filter((s) => s.currency === 'coins');

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-8">
      {/* Header & Dual Currency Overview (Zero cheat buttons!) */}
      <header className="flex flex-col gap-4 border-b border-sky-400/20 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <span className="font-mono text-xs font-bold tracking-wider text-cyan-300 uppercase">
            FM Plays Premium- &amp; Standard-Shop · V1.6
          </span>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Skins, Legendäre Hoverboards &amp; Upgrades
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Strikte Währungstrennung: <strong className="text-amber-300">Spiel-Münzen</strong> für Basis-Skins &amp; Power-Up-Upgrades — extrem seltene{' '}
            <strong className="text-cyan-300">FM Münzen</strong> für exklusive Premium-Skins &amp; Winter-Boards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-[#0d1726] px-3.5 py-2">
            <CoinIcon className="h-4 w-4" />
            <span className="font-mono text-xs font-extrabold text-amber-200 tabular-nums">
              {formatNormalCoins(portalState.coins)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-[#0d1726] px-3.5 py-2">
            <FmCoinIcon className="h-4 w-4" />
            <span className="font-mono text-xs font-extrabold text-cyan-200 tabular-nums">
              {formatFmCoins(portalState.fmCoins)}
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToHome}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#122033] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#192d47] whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Zurück zu Spiele
          </button>
        </div>
      </header>

      {/* SECTION 1: FM Münzen Premium Skins (Roblox / Fortnite Vibe) */}
      <section aria-label="FM Münzen Premium Skins" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-extrabold text-white">
              Premium FM-Münzen-Shop (Skins)
            </h2>
            <p className="text-xs text-cyan-200/80">
              Erhalte FM Münzen über Adventskalender-Meilensteine, Frost-Tresor-Codes, Streamer-Siege oder extrem seltene Mystery-Drops (&lt;0,2 %).
            </p>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {premiumSkins.map((skin) => {
            const isOwned = portalState.ownedSkinIds.includes(skin.id);
            const isEquipped = portalState.activeSkinId === skin.id;
            const affordable = canBuySkin(portalState, skin);

            return (
              <article
                key={skin.id}
                data-testid={`skin-card-${skin.id}`}
                className={`flex flex-col justify-between overflow-hidden rounded-2xl border transition-colors ${
                  isEquipped
                    ? 'border-cyan-300 bg-[#12253f]'
                    : 'border-cyan-400/25 bg-[#0d1726]'
                }`}
              >
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#08101c]">
                    <SkinPortrait skin={skin} />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0d1726] via-transparent to-black/25" />
                    <div className="absolute left-3 top-3">
                      <span
                        className="rounded-md border px-2.5 py-1 text-[10px] font-extrabold uppercase"
                        style={{
                          borderColor: `${skin.accentHex}66`,
                          backgroundColor: '#08101ce0',
                          color: skin.accentHex,
                        }}
                      >
                        {skin.rarityLabel}
                      </span>
                      {weeklyRotation.skinIds.includes(skin.id) && (
                        <span className="ml-1 rounded-md border border-amber-300/50 bg-amber-950/80 px-2 py-1 text-[10px] font-extrabold text-amber-200">
                          Wochen-Shop
                        </span>
                      )}
                    </div>
                    {isEquipped && (
                      <div className="absolute right-3 top-3 rounded-md bg-cyan-300 px-2.5 py-1 text-[11px] font-black text-[#08101c]">
                        Aktiv
                      </div>
                    )}
                  </div>

                  <div className="p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-lg font-extrabold text-white">{skin.name}</h3>
                      <span className="font-mono text-xs font-extrabold text-cyan-300 tabular-nums shrink-0">
                        {skin.eventExclusive
                          ? skin.id === 'silvester-koenig'
                            ? '31.12. Exklusiv'
                            : '24.12. Exklusiv'
                          : formatFmCoins(skin.price)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      {skin.description}
                    </p>
                  </div>
                </div>

                <div className="border-t border-sky-400/15 p-4 pt-3">
                  {isEquipped ? (
                    <button
                      type="button"
                      disabled
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/40 bg-[#173052] px-4 py-2.5 text-xs font-bold text-white"
                    >
                      <Check className="h-4 w-4 text-cyan-300" />
                      Ausgerüstet
                    </button>
                  ) : isOwned ? (
                    <button
                      type="button"
                      onClick={() => onBuyOrEquipSkin(skin)}
                      className="w-full rounded-xl bg-white px-4 py-2.5 text-xs font-extrabold text-[#08101c] hover:bg-slate-200"
                    >
                      Ausrüsten
                    </button>
                  ) : skin.eventExclusive ? (
                    <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-950/35 px-4 py-2.5 text-xs font-bold text-amber-200">
                      <Gift className="h-4 w-4" />
                      {skin.id === 'silvester-koenig'
                        ? 'Nur im Silvester-Geschenk'
                        : 'Nur im Heiligabend-Mega-Geschenk'}
                    </div>
                  ) : affordable ? (
                    <button
                      type="button"
                      onClick={() => onBuyOrEquipSkin(skin)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-2.5 text-xs font-extrabold text-[#08101c] hover:bg-cyan-300"
                    >
                      <FmCoinIcon className="h-3.5 w-3.5" />
                      Kaufen ({formatFmCoins(skin.price)})
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#08101c] px-4 py-2.5 text-xs font-semibold text-slate-500 cursor-not-allowed"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Zu wenig FM ({formatFmCoins(skin.price)})
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: Legendäre & Basis-Hoverboards */}
      <section aria-label="Hoverboards mit Trail & Aura" className="space-y-4">
        <h2 className="font-display text-xl font-extrabold text-white">
          Legendäre Hoverboards (Leuchtende Trails &amp; Auren)
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HOVERBOARDS_CATALOG.map((board) => {
            const owned = portalState.ownedBoardIds.includes(board.id);
            const equipped = portalState.activeBoardId === board.id;
            const affordable = canBuyBoard(portalState, board);

            return (
              <article
                key={board.id}
                data-testid={`board-card-${board.id}`}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                  equipped
                    ? 'border-cyan-300 bg-[#12253f]'
                    : 'border-sky-400/20 bg-[#0d1726]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded px-2 py-0.5 text-[10px] font-extrabold uppercase"
                      style={{
                        backgroundColor: `${board.accentHex}22`,
                        color: board.accentHex,
                      }}
                    >
                      {board.rarityLabel}
                    </span>
                    {weeklyRotation.boardIds.includes(board.id) && (
                      <span className="rounded border border-amber-300/40 bg-amber-950/50 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                        Wochen-Shop
                      </span>
                    )}
                    <span className="font-mono text-xs font-extrabold text-white">
                      {board.eventExclusive
                        ? 'Exklusiv'
                        : board.price === 0
                          ? 'Basis'
                          : board.currency === 'fm'
                            ? formatFmCoins(board.price)
                            : formatNormalCoins(board.price)}
                    </span>
                  </div>
                  <div
                    className="my-3 h-3 w-full rounded-full"
                    style={{
                      background: `linear-gradient(90deg, ${board.accentHex}, #ffffff)`,
                    }}
                  />
                  <h3 className="text-base font-extrabold text-white">{board.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {board.description}
                  </p>
                </div>

                <div className="mt-4 border-t border-sky-400/15 pt-3">
                  {equipped ? (
                    <button
                      type="button"
                      disabled
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-300/40 bg-[#173052] py-2 text-xs font-bold text-white"
                    >
                      <Check className="h-3.5 w-3.5 text-cyan-300" />
                      Aktiv ausgerüstet
                    </button>
                  ) : owned ? (
                    <button
                      type="button"
                      onClick={() => onBuyOrEquipBoard(board)}
                      className="w-full rounded-xl bg-white py-2 text-xs font-extrabold text-[#08101c] hover:bg-slate-200"
                    >
                      Ausrüsten
                    </button>
                  ) : board.eventExclusive ? (
                    <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-950/35 py-2 text-xs font-bold text-amber-200">
                      <Gift className="h-3.5 w-3.5" />
                      {board.id === 'feuerwerk-board'
                        ? 'Nur im Silvester-Geschenk'
                        : 'Nur im Event-Geschenk'}
                    </div>
                  ) : affordable ? (
                    <button
                      type="button"
                      onClick={() => onBuyOrEquipBoard(board)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-cyan-400 py-2 text-xs font-extrabold text-[#08101c] hover:bg-cyan-300"
                    >
                      <FmCoinIcon className="h-3.5 w-3.5" />
                      Kaufen ({formatFmCoins(board.price)})
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#08101c] py-2 text-xs font-semibold text-slate-500 cursor-not-allowed"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Zu wenig FM
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: Standard Shop (Normale Spiel-Münzen: Basis-Skins, Vorrat & Upgrades) */}
      <section aria-label="Standard Shop mit Spiel-Münzen" className="space-y-5">
        <div className="border-t border-sky-400/20 pt-6">
          <h2 className="font-display text-xl font-extrabold text-white">
            Standard-Shop (Normale Spiel-Münzen)
          </h2>
          <p className="text-xs text-slate-400">
            Mit regulär auf der Strecke gesammelten Münzen kaufst du Basis-Skins, Rettungs-Schlüssel, Hoverboard-Vorrat &amp; Power-Up-Upgrades.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {standardSkins.map((skin) => {
            const isOwned = portalState.ownedSkinIds.includes(skin.id);
            const isEquipped = portalState.activeSkinId === skin.id;
            const affordable = canBuySkin(portalState, skin);

            return (
              <article
                key={skin.id}
                data-testid={`skin-card-${skin.id}`}
                className={`flex flex-col justify-between overflow-hidden rounded-2xl border transition-colors ${
                  isEquipped ? 'border-amber-300 bg-[#142238]' : 'border-sky-400/20 bg-[#0d1726]'
                }`}
              >
                <div>
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#08101c]">
                    <SkinPortrait skin={skin} />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0d1726] via-transparent to-black/20" />
                  </div>
                  <div className="p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-base font-extrabold text-white">
                        {skin.name}
                        {weeklyRotation.skinIds.includes(skin.id) && (
                          <span className="ml-1 rounded border border-amber-300/40 bg-amber-950/50 px-1.5 py-0.5 align-middle text-[9px] font-bold text-amber-200">
                            Wochen-Shop
                          </span>
                        )}
                      </h3>
                      <span className="font-mono text-xs font-bold text-amber-200 tabular-nums shrink-0">
                        {skin.price === 0 ? 'Kostenlos' : formatNormalCoins(skin.price)}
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
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-[#173052] py-2 text-xs font-bold text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Ausgerüstet
                    </button>
                  ) : isOwned ? (
                    <button
                      type="button"
                      onClick={() => onBuyOrEquipSkin(skin)}
                      className="w-full rounded-xl bg-white py-2 text-xs font-extrabold text-[#08101c] hover:bg-slate-200"
                    >
                      Ausrüsten
                    </button>
                  ) : affordable ? (
                    <button
                      type="button"
                      onClick={() => onBuyOrEquipSkin(skin)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2 text-xs font-extrabold text-[#08101c] hover:bg-amber-300"
                    >
                      <CoinIcon className="h-3.5 w-3.5" />
                      Kaufen ({formatNormalCoins(skin.price)})
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#08101c] py-2 text-xs font-semibold text-slate-500 cursor-not-allowed"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Zu wenig Münzen
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Supply Packs */}
        <div className="grid gap-5 sm:grid-cols-2">
          <article className="flex items-center justify-between gap-4 rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-sky-400/40 bg-[#08101c]">
                <KeyRound className="h-6 w-6 text-sky-400" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {KEY_PACK_AMOUNT}x Rettungs-Schlüssel
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Nur im Klassik- &amp; Speed-Rush-Modus (im No-Coin-Modus deaktiviert). Aktuell: {portalState.keys}.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={portalState.coins < KEY_PACK_COST_COINS}
              onClick={onBuyKeyPack}
              data-testid="buy-key-pack"
              className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-colors ${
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
                  Surfe über die Gleise &amp; erhalte Crash-Schutz. Aktuell: {portalState.hoverboards} Boards.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={portalState.coins < HOVERBOARD_PACK_COST_COINS}
              onClick={onBuyHoverboardPack}
              data-testid="buy-hoverboard-pack"
              className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-colors ${
                portalState.coins >= HOVERBOARD_PACK_COST_COINS
                  ? 'bg-purple-400 text-[#08101c] hover:bg-purple-300'
                  : 'cursor-not-allowed border border-slate-700 bg-[#08101c] text-slate-500'
              }`}
            >
              +{HOVERBOARD_PACK_AMOUNT} ({formatNormalCoins(HOVERBOARD_PACK_COST_COINS)})
            </button>
          </article>
        </div>

        {/* Power-Up Upgrades */}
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
                data-testid={`upgrade-card-${spec.id}`}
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
                        style={{ backgroundColor: idx < level ? spec.accentHex : '#1e293b' }}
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
                      data-testid={`buy-upgrade-${spec.id}`}
                      className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-colors ${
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
      </section>
    </main>
  );
}
