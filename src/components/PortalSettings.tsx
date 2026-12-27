import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Gauge,
  KeyRound,
  LogIn,
  LogOut,
  Monitor,
  Music,
  Radio,
  RotateCcw,
  Shield,
  Sliders,
  Snowflake,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HOVERBOARDS_CATALOG, SKINS_CATALOG, getRankTier } from '../data/catalog';
import { UPGRADES_CATALOG } from '../data/maps';
import type { ServerAccountProfile } from '../portal/apiClient';
import { claimAdminRole } from '../portal/apiClient';
import {
  PORTAL_VERSION,
  formatDurationMs,
  formatFmCoins,
  formatNormalCoins,
  type GraphicsQuality,
  type PortalSettings as PortalSettingsConfig,
  type PortalState,
} from '../utils/portalLogic';
import { SkinPortrait } from './SkinPortrait';
import { CoinIcon, FmCoinIcon } from './TopNav';

interface PortalSettingsProps {
  portalState: PortalState;
  authUser: ServerAccountProfile | null;
  onChangePlayerName: (name: string) => void;
  onUpdatePortalSettings: (next: Partial<PortalSettingsConfig>) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
  onAccountUpdate: (account: ServerAccountProfile) => void;
  onResetAll: () => void;
  onBackToPortal: () => void;
}

const GRAPHICS_OPTIONS: Array<{
  id: GraphicsQuality;
  label: string;
  detail: string;
}> = [
  {
    id: 'low',
    label: 'Niedrig (60 FPS Fokus · Ältere Laptops)',
    detail:
      'Schatten, Partikel, Reflexionen & Nordlichter aus, Pixel-Ratio max. 0,9x für konstant 60 FPS.',
  },
  {
    id: 'medium',
    label: 'Mittel (60 FPS Balance)',
    detail:
      'Schatten & Partikel für ältere Laptops deaktiviert, Kantenglättung an & mittlere Sichtweite.',
  },
  {
    id: 'high',
    label: 'Hoch (Echtzeit-Schatten & Partikel)',
    detail:
      'Weiche 1024px-Schatten (PCFSoft), PBR-Reflexionen, Nordlichter, Funken & dynamischer Schnee.',
  },
  {
    id: 'ultra',
    label: 'Ultra (Maximale PBR-Grafik & FX)',
    detail:
      '2048px-Echtzeitschatten, volle Reflexionen, Nordlichter, dichte Partikel-Trails & 2x Pixel-Ratio.',
  },
];

export function PortalSettings({
  portalState,
  authUser,
  onChangePlayerName,
  onUpdatePortalSettings,
  onOpenAuth,
  onLogout,
  onOpenAdmin,
  onAccountUpdate,
  onResetAll,
  onBackToPortal,
}: PortalSettingsProps) {
  const [nameInput, setNameInput] = useState(portalState.playerName);
  const [nameSaved, setNameSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [adminSetupCode, setAdminSetupCode] = useState('');
  const [adminClaimStatus, setAdminClaimStatus] = useState<string | null>(null);
  const [adminClaimLoading, setAdminClaimLoading] = useState(false);

  const activeSkin =
    SKINS_CATALOG.find((s) => s.id === portalState.activeSkinId) ?? SKINS_CATALOG[0];
  const activeBoard =
    HOVERBOARDS_CATALOG.find((b) => b.id === portalState.activeBoardId) ?? HOVERBOARDS_CATALOG[0];
  const rankTier = getRankTier(portalState.rankPoints);
  const isStreamerMode = portalState.portalSettings.streamerMode;

  const handleSaveName = () => {
    const cleaned = nameInput.trim().slice(0, 18) || 'Runner';
    setNameInput(cleaned);
    onChangePlayerName(cleaned);
    setNameSaved(true);
    window.setTimeout(() => setNameSaved(false), 1600);
  };

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1260px] px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      <header className="flex flex-col gap-4 border-b border-sky-400/20 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-sky-400 px-2 py-0.5 font-mono text-xs font-black text-[#08101c]">
              {PORTAL_VERSION}
            </span>
            <span className="text-xs font-medium text-sky-200/75">
              {authUser
                ? `Server-Konto (${isStreamerMode ? 'FM-••••' : authUser.friendId})`
                : 'Signierter Gast-Speicher'}
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Portal-Einstellungen &amp; Konto
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Passe Grafik-Qualität (60 FPS), Winter-Effekte, Streamer-Modus und dein gesichertes FM-Plays-Konto an.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToPortal}
          className="inline-flex items-center gap-2 rounded-xl border border-sky-400/25 bg-[#122033] px-4 py-2 text-xs font-bold text-white hover:bg-[#192d47] whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
          Zurück zur Startseite
        </button>
      </header>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Account, Dual Wallet, Stats & Unlocks */}
        <section className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 overflow-hidden rounded-xl border border-sky-400/35 bg-[#08101c]">
                  <SkinPortrait skin={activeSkin} iconClassName="h-6 w-6 text-slate-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold text-white">
                      {isStreamerMode
                        ? 'Streamer-HUD (Verdeckt)'
                        : authUser
                          ? authUser.username
                          : portalState.playerName}
                    </h2>
                    <span
                      className="rounded px-2 py-0.5 text-[10px] font-extrabold"
                      style={{
                        backgroundColor: `${rankTier.colorHex}22`,
                        color: rankTier.colorHex,
                      }}
                    >
                      {rankTier.name}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Freundes-ID:{' '}
                    <span className="font-mono text-sky-300">
                      {isStreamerMode ? 'FM-••••' : portalState.friendId}
                    </span>{' '}
                    · Board: <span className="text-white">{activeBoard.name}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {authUser ? (
                  <>
                    {authUser.role === 'admin' && (
                      <button
                        type="button"
                        onClick={onOpenAdmin}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-950/50 px-3 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-900"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        Admin-Dashboard
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onLogout}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#08101c] px-3 py-2 text-xs font-bold text-slate-200 hover:text-white"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Abmelden
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    data-testid="settings-open-auth-btn"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 py-2 text-xs font-extrabold text-[#08101c] hover:bg-sky-300"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Anmelden / Registrieren
                  </button>
                )}
              </div>
            </div>

            {!authUser && (
              <div className="flex flex-wrap items-end gap-2 border-t border-sky-400/15 pt-4">
                <div className="flex-1 min-w-[200px]">
                  <label htmlFor="portal-player-name" className="block text-xs font-bold text-slate-400 uppercase">
                    Anzeigename (Lobby &amp; Multiplayer)
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <User className="h-4 w-4 text-slate-500 shrink-0" />
                    <input
                      id="portal-player-name"
                      type="text"
                      maxLength={18}
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      className="h-9 flex-1 rounded-xl border border-sky-400/25 bg-[#08101c] px-3 text-sm font-semibold text-white focus:border-sky-300 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSaveName}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-400 px-4 text-xs font-extrabold text-[#08101c] hover:bg-sky-300 whitespace-nowrap"
                >
                  {nameSaved ? <Check className="h-3.5 w-3.5" /> : null}
                  {nameSaved ? 'Gespeichert' : 'Speichern'}
                </button>
              </div>
            )}

            {authUser && authUser.role !== 'admin' && (
              <form
                className="rounded-xl border border-amber-400/35 bg-amber-950/20 p-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  setAdminClaimStatus(null);
                  setAdminClaimLoading(true);
                  try {
                    const result = await claimAdminRole(adminSetupCode);
                    onAccountUpdate(result.account);
                    setAdminClaimStatus('Admin-Rechte erfolgreich aktiviert.');
                    setAdminSetupCode('');
                  } catch (error) {
                    setAdminClaimStatus(error instanceof Error ? error.message : 'Admin-Verifizierung fehlgeschlagen.');
                  } finally {
                    setAdminClaimLoading(false);
                  }
                }}
              >
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-amber-100">
                  <KeyRound className="h-4 w-4 text-amber-300" />
                  Admin-Rechte freischalten (Setup-Code)
                </h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  <input
                    type="password"
                    value={adminSetupCode}
                    onChange={(event) => setAdminSetupCode(event.target.value)}
                    aria-label="Admin-Setup-Code"
                    placeholder="Admin-Setup-Code eingeben"
                    className="h-10 min-w-[220px] flex-1 rounded-lg border border-amber-400/35 bg-[#08101c] px-3 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={adminClaimLoading || !adminSetupCode.trim()}
                    className="rounded-lg bg-amber-300 px-4 py-2 text-xs font-extrabold text-[#08101c] disabled:opacity-50"
                  >
                    {adminClaimLoading ? 'Prüfe…' : 'Als Admin verifizieren'}
                  </button>
                </div>
                {adminClaimStatus && <p role="status" className="mt-2 text-xs text-amber-100">{adminClaimStatus}</p>}
              </form>
            )}

            {/* Dual Wallet & Inventory (Strictly read-only; no coin cheats!) */}
            <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-4">
              <div className="rounded-xl border border-amber-400/25 bg-[#08101c] p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                  <CoinIcon className="h-3.5 w-3.5" />
                  Spiel-Münzen
                </span>
                <p className="mt-1 font-mono text-base font-extrabold text-amber-200 tabular-nums">
                  {formatNormalCoins(portalState.coins)}
                </p>
              </div>
              <div className="rounded-xl border border-cyan-400/35 bg-[#08101c] p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                  <FmCoinIcon className="h-3.5 w-3.5" />
                  FM Münzen (Selten)
                </span>
                <p className="mt-1 font-mono text-base font-extrabold text-cyan-200 tabular-nums">
                  {formatFmCoins(portalState.fmCoins)}
                </p>
              </div>
              <div className="rounded-xl border border-sky-400/25 bg-[#08101c] p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                  <KeyRound className="h-3.5 w-3.5 text-sky-400" />
                  Schlüssel
                </span>
                <p className="mt-1 font-mono text-base font-extrabold text-sky-200 tabular-nums">
                  {portalState.keys}
                </p>
              </div>
              <div className="rounded-xl border border-purple-400/25 bg-[#08101c] p-3">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                  <Shield className="h-3.5 w-3.5 text-purple-300" />
                  Hoverboards
                </span>
                <p className="mt-1 font-mono text-base font-extrabold text-purple-200 tabular-nums">
                  {portalState.hoverboards}
                </p>
              </div>
            </div>
          </div>

          {/* Statistics */}
          <div className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
              <Trophy className="h-4 w-4 text-amber-400" />
              Spieler-Statistiken
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3">
                <span className="text-[11px] text-slate-400">Highscore</span>
                <p className="mt-1 font-mono text-base font-extrabold text-white tabular-nums">
                  {portalState.bestScore.toLocaleString('de-DE')}
                </p>
              </div>
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3">
                <span className="text-[11px] text-slate-400">No-Coin Best</span>
                <p className="mt-1 font-mono text-base font-extrabold text-emerald-300 tabular-nums">
                  {portalState.bestNoCoinTimeSec > 0 ? formatDurationMs(portalState.bestNoCoinTimeSec) : '00:00.00'}
                </p>
              </div>
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3">
                <span className="text-[11px] text-slate-400">Gespielte Runs</span>
                <p className="mt-1 font-mono text-base font-extrabold text-white tabular-nums">
                  {portalState.totalRuns}
                </p>
              </div>
              <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3">
                <span className="text-[11px] text-slate-400">Rang-Punkte</span>
                <p className="mt-1 font-mono text-base font-extrabold text-cyan-300 tabular-nums">
                  {portalState.rankPoints} RP
                </p>
              </div>
            </div>
          </div>

          {/* Upgrades & Badges */}
          <div className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-4">
            <h2 className="text-base font-extrabold text-white">
              Power-Up-Stufen &amp; Abzeichen
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {UPGRADES_CATALOG.map((upg) => (
                <div
                  key={upg.id}
                  className="flex items-center justify-between rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-slate-200 truncate">{upg.name}</span>
                  <span className="font-mono font-bold text-white shrink-0">
                    Lv.{portalState.upgradeLevels[upg.id] ?? 1}/{upg.maxLevel}
                  </span>
                </div>
              ))}
            </div>
            {portalState.badges.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-sky-400/15 pt-3">
                {portalState.badges.map((b) => (
                  <span
                    key={b}
                    className="rounded-lg border border-amber-400/35 bg-amber-950/40 px-2.5 py-1 text-xs font-bold text-amber-200"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Graphics, Winter FX, Streamer Mode, Audio */}
        <section className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-5">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
              <Sliders className="h-4 w-4 text-sky-400" />
              Grafik (60 FPS), Low-Spec &amp; Silvester-Optionen
            </h2>

            {/* Low-Spec Performance Switch */}
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
                portalState.portalSettings.lowSpecMode
                  ? 'border-amber-300/70 bg-amber-950/40'
                  : 'border-sky-400/15 bg-[#08101c]'
              }`}
            >
              <div>
                <span className="flex items-center gap-2 text-xs font-extrabold text-slate-100">
                  <Gauge
                    className={`h-4 w-4 ${
                      portalState.portalSettings.lowSpecMode ? 'text-amber-300' : 'text-sky-300'
                    }`}
                  />
                  Low-Spec-Modus (Performance-Schalter)
                </span>
                <p className="mt-1 text-[11px] leading-snug text-slate-400">
                  Erzwingt niedrige Grafikstufe, weniger Pixel, keine Schatten/Partikel und schaltet
                  Schnee, Feuerwerk, Konfetti &amp; Glitzer-Animationen ab.
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-lowspec-btn"
                onClick={() =>
                  onUpdatePortalSettings({
                    lowSpecMode: !portalState.portalSettings.lowSpecMode,
                  })
                }
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                  portalState.portalSettings.lowSpecMode
                    ? 'bg-amber-400 text-[#08101c]'
                    : 'border border-slate-700 bg-[#122033] text-slate-300'
                }`}
              >
                {portalState.portalSettings.lowSpecMode ? 'AN' : 'Aus'}
              </button>
            </div>

            {/* Graphics Quality */}
            <div>
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                <Monitor className="h-3.5 w-3.5 text-emerald-400" />
                Grafik-Stufe
              </span>
              <div className="mt-2 space-y-2">
                {GRAPHICS_OPTIONS.map((opt) => {
                  const active =
                    !portalState.portalSettings.lowSpecMode &&
                    portalState.portalSettings.graphicsQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdatePortalSettings({ graphicsQuality: opt.id, lowSpecMode: false })
                      }
                      data-testid={`graphics-tier-${opt.id}`}
                      className={`w-full rounded-xl border p-3 text-left transition-colors ${
                        active
                          ? 'border-sky-300 bg-[#152946]'
                          : 'border-sky-400/20 bg-[#08101c] hover:border-sky-400/50'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold text-white">
                        <span>{opt.label}</span>
                        {active && <Check className="h-4 w-4 text-emerald-400 shrink-0" />}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{opt.detail}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Snowfall, Winter Music & Streamer Mode Toggles */}
            <div className="space-y-2.5 border-t border-sky-400/15 pt-4">
              <div className="flex items-center justify-between rounded-xl border border-sky-400/15 bg-[#08101c] px-3.5 py-2.5">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <Snowflake className="h-4 w-4 text-sky-300" />
                  Schneefall (Portal &amp; 3D-Strecke)
                </span>
                <button
                  type="button"
                  data-testid="toggle-snowfall-btn"
                  onClick={() =>
                    onUpdatePortalSettings({
                      snowfallEnabled: !portalState.portalSettings.snowfallEnabled,
                    })
                  }
                  className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                    portalState.portalSettings.snowfallEnabled
                      ? 'bg-sky-400 text-[#08101c]'
                      : 'border border-slate-700 bg-[#122033] text-slate-400'
                  }`}
                >
                  {portalState.portalSettings.snowfallEnabled ? 'Ein' : 'Aus'}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-sky-400/15 bg-[#08101c] px-3.5 py-2.5">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <Music className="h-4 w-4 text-amber-300" />
                  Winter-Soundtrack (Glöckchen)
                </span>
                <button
                  type="button"
                  data-testid="toggle-winter-music-btn"
                  onClick={() =>
                    onUpdatePortalSettings({
                      winterMusicEnabled: !portalState.portalSettings.winterMusicEnabled,
                    })
                  }
                  className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                    portalState.portalSettings.winterMusicEnabled
                      ? 'bg-amber-400 text-[#08101c]'
                      : 'border border-slate-700 bg-[#122033] text-slate-400'
                  }`}
                >
                  {portalState.portalSettings.winterMusicEnabled ? 'Ein' : 'Aus'}
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-fuchsia-400/20 bg-[#08101c] px-3.5 py-2.5">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <Radio className="h-4 w-4 text-fuchsia-300" />
                  Streamer-Modus (Sensible Infos verdecken)
                </span>
                <button
                  type="button"
                  data-testid="toggle-streamer-mode-btn"
                  onClick={() =>
                    onUpdatePortalSettings({
                      streamerMode: !portalState.portalSettings.streamerMode,
                    })
                  }
                  className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                    portalState.portalSettings.streamerMode
                      ? 'bg-fuchsia-400 text-[#08101c]'
                      : 'border border-slate-700 bg-[#122033] text-slate-400'
                  }`}
                >
                  {portalState.portalSettings.streamerMode ? 'Aktiv' : 'Aus'}
                </button>
              </div>
            </div>

            {/* Sensitivity & Audio */}
            <div className="space-y-4 border-t border-sky-400/15 pt-4">
              <div>
                <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                  <span>Steuerungsempfindlichkeit</span>
                  <span className="font-mono text-white">
                    {portalState.portalSettings.generalSensitivity.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={5}
                  step={0.5}
                  value={portalState.portalSettings.generalSensitivity}
                  onChange={(e) =>
                    onUpdatePortalSettings({ generalSensitivity: Number(e.target.value) })
                  }
                  aria-label="Steuerungsempfindlichkeit"
                  className="mt-2 w-full accent-sky-400 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                  {portalState.portalSettings.audioEnabled ? (
                    <Volume2 className="h-4 w-4 text-sky-400" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-slate-500" />
                  )}
                  Portal- &amp; Spiel-Audio
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePortalSettings({
                      audioEnabled: !portalState.portalSettings.audioEnabled,
                    })
                  }
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                    portalState.portalSettings.audioEnabled
                      ? 'bg-emerald-400 text-[#08101c]'
                      : 'border border-slate-700 bg-[#08101c] text-slate-400'
                  }`}
                >
                  {portalState.portalSettings.audioEnabled ? 'Aktiv' : 'Stumm'}
                </button>
              </div>
            </div>
          </div>

          {/* Local Save Reset */}
          <div className="rounded-2xl border border-sky-400/20 bg-[#0d1726] p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-white">Lokalen Gast-Speicher zurücksetzen</p>
              <p className="text-[11px] text-slate-400">
                Setzt lokale Gast-Einstellungen &amp; Cache zurück.
              </p>
            </div>
            {confirmReset ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setConfirmReset(false);
                  }}
                  className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-red-400"
                >
                  Ja, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-slate-700 bg-[#08101c] px-2.5 py-1.5 text-xs font-semibold text-slate-300"
                >
                  Abbrechen
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#08101c] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-red-950/60 hover:text-red-200 shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Zurücksetzen
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
