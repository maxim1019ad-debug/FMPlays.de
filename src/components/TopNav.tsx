import {
  CalendarHeart,
  Download,
  EyeOff,
  Gauge,
  Gift,
  KeyRound,
  LogIn,
  Radio,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { SkinOutfitItem } from '../data/catalog';
import type { ServerAccountProfile } from '../portal/apiClient';
import {
  PORTAL_VERSION,
  formatFmCoins,
  formatNormalCoins,
  type NavTab,
  type PortalState,
} from '../utils/portalLogic';
import { SkinPortrait } from './SkinPortrait';

interface TopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  portalState: PortalState;
  activeSkin: SkinOutfitItem;
  authUser: ServerAccountProfile | null;
  streamerMode: boolean;
  onToggleStreamerMode: () => void;
  onToggleLowSpec: () => void;
  onOpenFriends: () => void;
  onOpenAuth: () => void;
}

export function CoinIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="10" fill="#FACC15" stroke="#FEF08A" strokeWidth="1.2" />
      <circle cx="12" cy="12" r="7" stroke="#854D0E" strokeOpacity="0.35" strokeWidth="1" />
      <path
        d="M12 7.2V16.8M9.5 10.2C9.5 8.8 10.6 8 12 8C13.5 8 14.5 8.8 14.5 10C14.5 11.4 12.8 11.8 11.5 12.2C10.2 12.6 9.4 13.1 9.4 14.3C9.4 15.5 10.5 16.2 12 16.2C13.5 16.2 14.6 15.4 14.6 14.1"
        stroke="#78350F"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FmCoinIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <polygon
        points="12,2 21,7 21,17 12,22 3,17 3,7"
        fill="#22D3EE"
        stroke="#BAE6FD"
        strokeWidth="1.3"
      />
      <polygon points="12,5 18,8.5 18,15.5 12,19 6,15.5 6,8.5" fill="#083344" fillOpacity="0.35" />
      <path
        d="M7.8 15V9H11.6M7.8 12H10.8M12.8 15V10L14.5 12.6L16.2 10V15"
        stroke="#ECFEFF"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TopNav({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  portalState,
  activeSkin,
  authUser,
  streamerMode,
  onToggleStreamerMode,
  onToggleLowSpec,
  onOpenFriends,
  onOpenAuth,
}: TopNavProps) {
  const isAdmin = authUser?.role === 'admin';
  const lowSpecMode = portalState.portalSettings.lowSpecMode;
  const navItems: Array<{ id: NavTab; label: string }> = [
    { id: 'home', label: 'Spiele' },
    { id: 'advent', label: 'Adventskalender' },
    { id: 'silvester', label: 'Silvester' },
    ...(isAdmin ? [{ id: 'builder' as const, label: 'Builder' }] : []),
    { id: 'shop', label: 'Shop' },
    { id: 'friends', label: 'Freunde' },
    { id: 'settings', label: 'Einstellungen' },
    ...(isAdmin ? [{ id: 'admin' as const, label: 'Admin' }] : []),
  ];

  const shownName = streamerMode
    ? 'Streamer-HUD'
    : authUser?.username ?? portalState.playerName ?? 'Runner';

  return (
    <header className="sticky top-0 z-40 border-b border-sky-400/20 bg-[#0b1524]/95">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-1.5 px-2.5 sm:gap-4 sm:px-6">
        {/* Zone 1: Winter Brand + Single-line Nav */}
        <div className="flex items-center gap-2 sm:gap-5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-1.5 sm:gap-2 text-left whitespace-nowrap shrink-0 rounded py-1 pr-0.5 sm:pr-1 transition-opacity hover:opacity-90"
            aria-label="FM Plays Startseite"
          >
            <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-sky-300/60 bg-gradient-to-br from-sky-400 to-cyan-200 text-[#08101c] shadow-sm">
              <Snowflake className="h-3.5 w-3.5 sm:h-4 sm:w-4 stroke-[2.4]" />
            </span>
            <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white">
              FM Plays
            </span>
            <span className="rounded border border-sky-300/40 bg-sky-400/15 px-1 sm:px-1.5 py-0.5 font-mono text-[9px] sm:text-[10px] font-extrabold text-sky-200">
              {PORTAL_VERSION}
            </span>
          </button>

          <nav aria-label="Hauptnavigation" role="tablist" className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`nav-tab-${item.id}`}
                  onClick={() => {
                    if (item.id === 'friends') {
                      onOpenFriends();
                    } else {
                      onSelectTab(item.id);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 rounded-lg ${
                    isActive
                      ? 'bg-sky-400 text-[#08101c]'
                      : 'text-slate-300 hover:bg-[#132238] hover:text-white'
                  }`}
                >
                  {item.id === 'advent' && <CalendarHeart className="h-3.5 w-3.5" />}
                  {item.id === 'silvester' && <Gift className="h-3.5 w-3.5" />}
                  {item.id === 'builder' && <Sparkles className="h-3.5 w-3.5" />}
                  {item.id === 'shop' && <ShoppingBag className="h-3.5 w-3.5" />}
                  {item.id === 'friends' && <Users className="h-3.5 w-3.5" />}
                  {item.id === 'settings' && <Settings className="h-3.5 w-3.5" />}
                  {item.id === 'admin' && <Shield className="h-3.5 w-3.5 text-amber-300" />}
                  <span>{item.label}</span>
                </button>
              );
            })}
            <a
              href="/downloads"
              data-testid="nav-download"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-300 no-underline transition-colors hover:bg-[#132238] hover:text-white whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </a>
          </nav>
        </div>

        {/* Zone 2: Search */}
        <div className="hidden xl:block flex-1 max-w-xs">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (activeTab !== 'home') {
                  onSelectTab('home');
                }
              }}
              placeholder="Spiel suchen..."
              aria-label="Spiele durchsuchen"
              className="h-8 w-full rounded-lg border border-sky-400/20 bg-[#08101c] pl-8 pr-7 text-xs text-white placeholder:text-slate-500 focus:border-sky-300 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Suche leeren"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Zone 3: Dual Currencies, Streamer Toggle & Account */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={() => onSelectTab('admin')}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300/70 bg-amber-300 px-2.5 py-1.5 text-[11px] font-black text-[#08101c] shadow-[0_0_16px_rgba(252,211,77,0.22)] hover:bg-amber-200 sm:px-3"
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Admin-Dashboard</span>
              <span className="sm:hidden">Admin</span>
            </button>
          )}
          {/* Low-Spec Performance Switch */}
          <button
            type="button"
            onClick={onToggleLowSpec}
            data-testid="topnav-lowspec-toggle"
            aria-pressed={lowSpecMode}
            title="Low-Spec-Modus: erzwingt Low-Grafik, schaltet Schnee, Feuerwerk & Partikel ab"
            className={`hidden md:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0 ${
              lowSpecMode
                ? 'border-amber-300 bg-amber-400 text-[#08101c]'
                : 'border-amber-400/30 bg-[#08101c] text-amber-200/80 hover:text-amber-100'
            }`}
          >
            <Gauge className="h-3.5 w-3.5" />
            <span>{lowSpecMode ? 'Low-Spec AN' : 'Low-Spec'}</span>
          </button>

          {/* Streamer-Modus Switch */}
          <button
            type="button"
            onClick={onToggleStreamerMode}
            data-testid="topnav-streamer-toggle"
            aria-pressed={streamerMode}
            title="Streamer-Modus umschalten (verdeckt sensible Infos & aktiviert Streamer-HUD)"
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0 ${
              streamerMode
                ? 'border-fuchsia-400/60 bg-fuchsia-950/60 text-fuchsia-200'
                : 'border-sky-400/20 bg-[#08101c] text-slate-300 hover:text-white'
            }`}
          >
            {streamerMode ? <EyeOff className="h-3.5 w-3.5" /> : <Radio className="h-3.5 w-3.5" />}
            <span>{streamerMode ? 'Streamer-HUD' : 'Streamer'}</span>
          </button>

          {/* Keys */}
          <div
            className="hidden md:flex items-center gap-1 rounded-lg border border-sky-400/25 bg-[#08101c] px-2 py-1.5"
            aria-label={`Schlüssel: ${portalState.keys}`}
          >
            <KeyRound className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            <span className="font-mono text-xs font-bold text-sky-200 tabular-nums whitespace-nowrap">
              {portalState.keys}
            </span>
          </div>

          {/* Normale Spiel-Münzen */}
          <div
            data-testid="topnav-normal-coins"
            className="flex items-center gap-1 sm:gap-1.5 rounded-lg border border-amber-400/30 bg-[#08101c] px-1.5 py-1 sm:px-2.5 sm:py-1.5"
            aria-label={`Spiel-Münzen: ${formatNormalCoins(portalState.coins)}`}
          >
            <CoinIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="font-mono text-[11px] sm:text-xs font-bold text-amber-200 tabular-nums whitespace-nowrap">
              {portalState.coins.toLocaleString('de-DE')}
            </span>
          </div>

          {/* Seltene FM Münzen */}
          <div
            data-testid="topnav-fm-coins"
            className="flex items-center gap-1 sm:gap-1.5 rounded-lg border border-cyan-400/40 bg-[#08101c] px-1.5 py-1 sm:px-2.5 sm:py-1.5"
            aria-label={`FM Münzen: ${formatFmCoins(portalState.fmCoins)}`}
          >
            <FmCoinIcon className="h-3.5 w-3.5 shrink-0" />
            <span className="font-mono text-[11px] sm:text-xs font-bold text-cyan-200 tabular-nums whitespace-nowrap">
              {portalState.fmCoins.toLocaleString('de-DE')} FM
            </span>
          </div>

          {/* Account / Auth Button */}
          <button
            type="button"
            onClick={authUser ? () => onSelectTab('settings') : onOpenAuth}
            data-testid="topnav-account-btn"
            aria-label={authUser ? 'Konto & Einstellungen öffnen' : 'Anmelden oder Registrieren'}
            className="flex items-center gap-1 sm:gap-2 rounded-lg border border-sky-400/25 bg-[#122033] px-1.5 py-1 sm:px-2.5 sm:py-1 text-xs font-bold text-white transition-colors hover:bg-[#192d47] whitespace-nowrap shrink-0"
          >
            <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border border-sky-300/40 bg-[#08101c]">
              <SkinPortrait skin={activeSkin} iconClassName="h-3.5 w-3.5 text-slate-400" />
            </span>
            <span className="hidden sm:inline max-w-[96px] truncate">{shownName}</span>
            {!authUser && <LogIn className="h-3.5 w-3.5 text-sky-300 shrink-0" />}
            {isAdmin && <Shield className="h-3.5 w-3.5 text-amber-300 shrink-0" />}
          </button>
        </div>
      </div>

      {/* Mobile Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        role="tablist"
        className="nav-mobil flex lg:hidden border-t border-sky-400/15 bg-[#08101c] px-1 overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                if (item.id === 'friends') {
                  onOpenFriends();
                } else {
                  onSelectTab(item.id);
                }
              }}
              className={`flex-1 px-1.5 py-2.5 text-center text-[10px] sm:px-2 sm:text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                isActive
                  ? 'border-sky-300 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          );
        })}
        <a
          href="/downloads"
          data-testid="nav-download-mobil"
          className="flex-1 px-1.5 py-2.5 text-center text-[10px] sm:px-2 sm:text-[11px] font-bold text-slate-300 no-underline transition-colors hover:text-white whitespace-nowrap shrink-0 border-b-2 border-transparent"
        >
          Download
        </a>
      </nav>
    </header>
  );
}
