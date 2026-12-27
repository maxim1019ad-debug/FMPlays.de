import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Activity,
  Ban,
  CheckCircle2,
  Cpu,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
  UserX,
  Wifi,
} from 'lucide-react';
import { getRankTier } from '../data/catalog';
import {
  adminBanUser,
  adminKickPlayer,
  adminSetUserRole,
  executeAdminCommand,
  fetchAdminOverview,
  fetchAdminWatcherStatus,
  requestAiAutopilotReview,
  type AdminWatcherStatus,
  type AdminOverviewResponse,
  type ServerAccountProfile,
} from '../portal/apiClient';
import { PORTAL_VERSION, type UserRole } from '../utils/portalLogic';
import type {
  AdminCommandAction,
  AdminRuntimeConfig,
} from '../utils/adminRuntimeConfig';
import {
  clearClientErrors,
  getClientErrorSnapshot,
  subscribeToClientErrors,
  type ClientErrorSnapshot,
} from '../utils/errorMonitor';

interface AdminDashboardModalProps {
  authUser: ServerAccountProfile | null;
  onApplyAutoFix: () => void;
  onApplyAdminConfig: (config: AdminRuntimeConfig) => void;
}

function describeAdminAction(action: AdminCommandAction): string {
  switch (action.type) {
    case 'set-graphics-quality':
      return `Grafikqualität → ${action.value}`;
    case 'set-snowfall':
      return `Schneefall → ${action.enabled ? 'an' : 'aus'}`;
    case 'set-event':
      return `${action.event} → ${action.enabled ? 'an' : 'aus'}`;
    case 'set-spawn-rate':
      return `Spawn-Rate → ${action.value}×`;
    case 'set-winter-override':
      return `Winter-Event → ${action.value}`;
    case 'set-announcement':
      return `Ankündigung → ${action.value || '(entfernt)'}`;
  }
}

export function AdminDashboardModal({
  authUser,
  onApplyAutoFix,
  onApplyAdminConfig,
}: AdminDashboardModalProps) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<'overview' | 'autopilot'>('overview');
  const [monitor, setMonitor] = useState<ClientErrorSnapshot>(() => getClientErrorSnapshot());
  const [aiReview, setAiReview] = useState<{ coder: string; reviewer: string; secondCheck: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [adminCommand, setAdminCommand] = useState('');
  const [commandLoading, setCommandLoading] = useState(false);
  const [commandResult, setCommandResult] = useState<{
    summary: string;
    actions: AdminCommandAction[];
  } | null>(null);
  const [watcherStatus, setWatcherStatus] = useState<AdminWatcherStatus | null>(null);
  const [safeModeEnabled, setSafeModeEnabled] = useState(false);
  const [autopilotLogs, setAutopilotLogs] = useState<Array<Record<string, unknown>>>([]);

  const isAdmin = authUser?.role === 'admin';

  const loadOverview = useCallback(async (silent = false) => {
    if (!isAdmin) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setOverview(data);
      const watcher = await fetchAdminWatcherStatus();
      setWatcherStatus(watcher);
      setAutopilotLogs(watcher.autopilotLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin-Daten konnten nicht geladen werden.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadOverview();
    const timer = window.setInterval(() => {
      void loadOverview(true);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [isAdmin, loadOverview]);

  useEffect(() => subscribeToClientErrors(setMonitor), []);

  const handleAutoFix = async () => {
    onApplyAutoFix();
    setActionNotice('Grafik-Safe-Mode aktiviert: niedrige Grafikqualität, kurze Sichtweite und Schneefall deaktiviert.');
    setError(null);
    setAiLoading(true);
    try {
      const result = await requestAiAutopilotReview({
        fps: monitor.fps,
        errors: monitor.errors.slice(-20),
      });
      setAiReview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'KI-Prüfung fehlgeschlagen.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAdminCommand = async () => {
    if (!adminCommand.trim()) return;
    setCommandLoading(true);
    setError(null);
    setCommandResult(null);
    try {
      const result = await executeAdminCommand(adminCommand);
      onApplyAdminConfig(result.config);
      setAutopilotLogs(result.logs);
      setCommandResult({ summary: result.summary, actions: result.actions });
      setActionNotice('Admin-Befehl gespeichert und sofort angewendet.');
      setAdminCommand('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin-Befehl konnte nicht ausgeführt werden.');
    } finally {
      setCommandLoading(false);
    }
  };

  const runQuickCommand = async (command: string): Promise<boolean> => {
    setCommandLoading(true);
    setError(null);
    try {
      const result = await executeAdminCommand(command);
      onApplyAdminConfig(result.config);
      setAutopilotLogs(result.logs);
      setCommandResult({ summary: result.summary, actions: result.actions });
      setActionNotice('Schnellbefehl gespeichert und live angewendet.');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Schnellbefehl fehlgeschlagen.');
      return false;
    } finally {
      setCommandLoading(false);
    }
  };

  if (!isAdmin) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center p-6 text-center">
        <AlertTriangle className="h-10 w-10 text-red-400 mb-3" />
        <h1 className="font-display text-xl font-extrabold text-white">Zugriff verweigert</h1>
        <p className="mt-1 text-xs text-slate-400">
          Dieser Bereich ist ausschließlich für autorisierte FM Plays Administratoren sichtbar.
        </p>
      </main>
    );
  }

  const handleBanToggle = async (targetId: string, currentlyBanned: boolean) => {
    try {
      await adminBanUser(targetId, !currentlyBanned);
      setActionNotice(!currentlyBanned ? 'Account gesperrt.' : 'Sperre aufgehoben.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.');
    }
  };

  const handleRoleChange = async (targetId: string, role: UserRole) => {
    try {
      await adminSetUserRole(targetId, role);
      setActionNotice(`Rolle auf "${role}" aktualisiert.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rollenänderung fehlgeschlagen.');
    }
  };

  const handleKick = async (roomCode: string, playerId: string, playerName: string) => {
    try {
      await adminKickPlayer(roomCode, playerId);
      setActionNotice(`${playerName} aus Lobby ${roomCode} gekickt.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kick fehlgeschlagen.');
    }
  };

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      <header className="flex flex-col gap-4 border-b border-amber-400/25 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-white">
              FM Plays Admin-Dashboard · {PORTAL_VERSION}
            </h1>
            <p className="text-xs text-amber-200/80">
              Live-Moderation, Online-Monitoring &amp; Streamer-Lobbys (Anti-Cheat aktiv · Kein Münz-Generator)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-sky-400/30 bg-[#122033] px-4 py-2 text-xs font-bold text-white hover:bg-[#192d47] shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Live aktualisieren
        </button>
      </header>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-950/60 px-4 py-3 text-xs font-semibold text-red-200">
          {error}
        </div>
      )}
      {actionNotice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/60 px-4 py-3 text-xs font-semibold text-emerald-200">
          {actionNotice}
        </div>
      )}

      <nav className="flex flex-wrap gap-2" aria-label="Admin-Dashboard Bereiche">
        <button
          type="button"
          onClick={() => setActivePanel('overview')}
          className={`rounded-lg px-3 py-2 text-xs font-bold ${activePanel === 'overview' ? 'bg-sky-400 text-[#08101c]' : 'border border-sky-400/25 bg-[#0d1726] text-slate-200'}`}
        >
          Übersicht
        </button>
        <button
          type="button"
          onClick={() => setActivePanel('autopilot')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${activePanel === 'autopilot' ? 'bg-amber-300 text-[#08101c]' : 'border border-amber-300/30 bg-[#0d1726] text-amber-100'}`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          KI Auto-Pilot &amp; Wächter
        </button>
      </nav>

      {activePanel === 'overview' ? (
      <>
      {/* Live Metrics */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5">
          <span className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase">
            <Users className="h-4 w-4 text-sky-400" />
            Registrierte Accounts gesamt
          </span>
          <p data-testid="admin-total-accounts" className="mt-2 font-mono text-3xl font-black text-white tabular-nums">
            {overview?.totalAccounts ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-400/30 bg-[#0d1726] p-5">
          <span className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase">
            <Wifi className="h-4 w-4 text-emerald-400" />
            Aktuell online in FM Plays
          </span>
          <p data-testid="admin-online-count" className="mt-2 font-mono text-3xl font-black text-emerald-300 tabular-nums">
            {overview?.onlineCount ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-fuchsia-400/30 bg-[#0d1726] p-5">
          <span className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase">
            <Shield className="h-4 w-4 text-fuchsia-300" />
            Aktive Lobbys / Streamer-Events
          </span>
          <p className="mt-2 font-mono text-3xl font-black text-fuchsia-200 tabular-nums">
            {overview?.activeLobbies.length ?? 0}
          </p>
        </div>
      </section>

      {/* Active Lobbies Moderation */}
      <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-3">
        <h2 className="text-sm font-extrabold text-white uppercase">
          Aktive Streamer- &amp; Multiplayer-Lobbys ({overview?.activeLobbies.length ?? 0})
        </h2>

        {!overview || overview.activeLobbies.length === 0 ? (
          <p className="rounded-xl border border-sky-400/15 bg-[#08101c] p-4 text-xs text-slate-400">
            Aktuell keine offenen Multiplayer-Lobbys aktiv.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {overview.activeLobbies.map((lobby) => (
              <div
                key={lobby.code}
                className="rounded-xl border border-sky-400/25 bg-[#08101c] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-black text-white">{lobby.code}</span>
                    {lobby.isStreamerLobby && (
                      <span className="rounded bg-fuchsia-500/25 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                        Streamer: {lobby.streamerName}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-sky-300">
                    {lobby.mapId} · {lobby.modeId} · {lobby.status}
                  </span>
                </div>
                {lobby.prizeLabel && (
                  <p className="text-xs font-bold text-amber-300">
                    Gewinner-Preis: {lobby.prizeLabel}
                  </p>
                )}
                <ul className="space-y-1.5 max-h-36 overflow-y-auto">
                  {lobby.players.map((pl) => (
                    <li
                      key={pl.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0d1726] px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-semibold text-white truncate">
                        {pl.name} {pl.isHost ? '(Host)' : ''} {pl.alive ? '' : '· Aus'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleKick(lobby.code, pl.id, pl.name)}
                        className="inline-flex items-center gap-1 rounded bg-red-950/60 px-2 py-0.5 text-[11px] font-bold text-red-300 hover:bg-red-900"
                      >
                        <UserX className="h-3 w-3" />
                        Kicken
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Registered Players Table */}
      <section className="rounded-2xl border border-sky-400/25 bg-[#0d1726] overflow-hidden">
        <div className="border-b border-sky-400/15 px-5 py-4">
          <h2 className="text-sm font-extrabold text-white uppercase">
            Spielerliste, Online-Status, Runden &amp; Rang
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-sky-400/15 bg-[#08101c] text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-3">Spieler / ID</th>
                <th className="px-4 py-3">Status &amp; Modus</th>
                <th className="px-4 py-3">Zuletzt online</th>
                <th className="px-4 py-3">Runden &amp; Rang</th>
                <th className="px-4 py-3">Rolle</th>
                <th className="px-4 py-3 text-right">Moderation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {(overview?.players ?? []).map((p) => {
                const tier = getRankTier(p.rankPoints);
                const isSelf = p.id === authUser.id;
                return (
                  <tr key={p.id} className="hover:bg-[#111e33]">
                    <td className="px-4 py-3">
                      <div className="font-bold text-white">{p.username}</div>
                      <div className="font-mono text-[11px] text-sky-300/80">{p.friendId}</div>
                    </td>
                    <td className="px-4 py-3">
                      {p.banned ? (
                        <span className="rounded bg-red-500/20 px-2 py-0.5 text-[11px] font-bold text-red-300">
                          Gesperrt
                        </span>
                      ) : p.online ? (
                        <span className="text-emerald-300 font-bold">
                          Online · {p.currentMode}
                        </span>
                      ) : (
                        <span className="text-slate-400">Offline</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">
                      {new Date(p.lastSeenAt).toLocaleString('de-DE')}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono font-bold text-white">{p.runsPlayed} Runden</span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span style={{ color: tier.colorHex }} className="font-bold">
                        {tier.name} ({p.rankPoints})
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Rolle für ${p.username}`}
                        disabled={isSelf}
                        value={p.role}
                        onChange={(e) => void handleRoleChange(p.id, e.target.value as UserRole)}
                        className="h-8 rounded-lg border border-slate-700 bg-[#08101c] px-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <option value="player">Spieler</option>
                        <option value="streamer">Streamer</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => void handleBanToggle(p.id, p.banned)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-40 ${
                          p.banned
                            ? 'bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900'
                            : 'bg-red-950/60 text-red-300 hover:bg-red-900'
                        }`}
                      >
                        {p.banned ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Entsperren
                          </>
                        ) : (
                          <>
                            <Ban className="h-3.5 w-3.5" />
                            Sperren
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      </>
      ) : (
        <section className="space-y-5 rounded-2xl border border-amber-300/25 bg-[#0d1726] p-5">
          <div className="space-y-3 rounded-xl border border-fuchsia-400/25 bg-[#08101c] p-4">
            <div>
              <h2 className="text-sm font-extrabold text-white">Admin-Befehl ausführen</h2>
              <p className="mt-1 text-xs text-slate-400">
                Freitext für Grafik, Schneefall, Wintermodus, erlaubte Live-Events, Spawn-Rate und Portal-Ankündigung.
                Die Aktion wird serverseitig geprüft und gespeichert.
              </p>
            </div>
            <textarea
              value={adminCommand}
              onChange={(event) => setAdminCommand(event.target.value.slice(0, 500))}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                  event.preventDefault();
                  void handleAdminCommand();
                }
              }}
              maxLength={500}
              rows={3}
              placeholder="z. B. „Aktiviere doppelte Münzen und setze die Spawn-Rate auf 1,2.“"
              aria-label="Admin-Freitextbefehl"
              className="w-full resize-y rounded-xl border border-sky-400/25 bg-[#0d1726] p-3 text-sm text-white placeholder:text-slate-500 focus:border-sky-300 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">Nur freigegebene Konfigurationen; keine Code- oder Shell-Ausführung.</span>
              <button
                type="button"
                onClick={() => void handleAdminCommand()}
                disabled={commandLoading || !adminCommand.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-400 px-4 py-2.5 text-xs font-extrabold text-[#08101c] hover:bg-fuchsia-300 disabled:opacity-50"
              >
                <Sparkles className={`h-4 w-4 ${commandLoading ? 'animate-pulse' : ''}`} />
                {commandLoading ? 'Prüfe & wende an…' : 'Befehl ausführen'}
              </button>
            </div>
            {commandResult && (
              <div role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-950/30 p-3">
                <p className="text-sm font-bold text-emerald-200">{commandResult.summary}</p>
                <ul className="mt-2 space-y-1 text-xs text-slate-200">
                  {commandResult.actions.map((action, index) => (
                    <li key={`${action.type}-${index}`}>✓ {describeAdminAction(action)}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-white">
                <Activity className="h-5 w-5 text-amber-300" />
                Live-Fehlerwächter
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Browserfehler und unbehandelte Promises werden lokal erfasst. Der Fix aktiviert einen reversiblen Grafik-Safe-Mode.
              </p>
            </div>
            <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 ${monitor.fps > 0 && monitor.fps < 30 ? 'border-red-400/40 bg-red-950/40 text-red-200' : 'border-emerald-400/30 bg-emerald-950/30 text-emerald-200'}`}>
              <Cpu className="h-4 w-4" />
              <span className="font-mono text-lg font-black">{monitor.fps || '—'} FPS</span>
            </div>
          </header>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-sky-400/25 bg-[#08101c] p-3 text-xs">
              <span className="text-slate-400">Neon-Datenbank</span>
              <p className={`mt-1 font-extrabold ${watcherStatus?.database ? 'text-emerald-300' : 'text-red-300'}`}>
                {watcherStatus?.database ? 'Verbunden' : 'Nicht verbunden'}
              </p>
            </div>
            <div className="rounded-xl border border-sky-400/25 bg-[#08101c] p-3 text-xs">
              <span className="text-slate-400">Registrierte Spieler</span>
              <p className="mt-1 font-mono text-lg font-black text-white">{watcherStatus?.registeredPlayers ?? '—'}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const nextEnabled = !safeModeEnabled;
                void runQuickCommand(nextEnabled ? 'Aktiviere den Grafik-Safe-Mode mit performanter Grafik.' : 'Aktiviere Normalmodus.')
                  .then((success) => {
                    if (success) setSafeModeEnabled(nextEnabled);
                  });
              }}
              className={`rounded-xl border p-3 text-left text-xs font-extrabold ${safeModeEnabled ? 'border-amber-300/50 bg-amber-950/30 text-amber-200' : 'border-sky-400/25 bg-[#08101c] text-slate-200'}`}
            >
              Auto-Safe-Mode: {safeModeEnabled ? 'Ein' : 'Aus'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={commandLoading} onClick={() => void runQuickCommand('Aktiviere Wintermodus mit Schnee.')} className="rounded-lg border border-sky-300/30 bg-sky-950/30 px-3 py-2 text-xs font-bold text-sky-100 disabled:opacity-50">Wintermodus</button>
            <button type="button" disabled={commandLoading} onClick={() => void runQuickCommand('Aktiviere doppelte Coins.')} className="rounded-lg border border-amber-300/30 bg-amber-950/30 px-3 py-2 text-xs font-bold text-amber-100 disabled:opacity-50">2× Coins</button>
            <button type="button" disabled={commandLoading} onClick={() => void runQuickCommand('Aktiviere Normalmodus.')} className="rounded-lg border border-slate-500/40 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 disabled:opacity-50">Normalmodus</button>
          </div>

          {watcherStatus?.errors?.length ? (
            <div className="rounded-xl border border-red-400/25 bg-red-950/20 p-3">
              <h3 className="text-xs font-extrabold text-red-200">Letzte Fehlerberichte</h3>
              <ul className="mt-2 space-y-1 text-xs text-slate-300">
                {watcherStatus.errors.slice(0, 5).map((entry) => (
                  <li key={entry.id}>{entry.source}: {entry.message} {entry.fps !== null ? `(${entry.fps} FPS)` : ''}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3">
            <h3 className="text-xs font-extrabold text-slate-200">Auto-Pilot-Verlauf (letzte 20)</h3>
            {autopilotLogs.length ? (
              <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto">
                {autopilotLogs.map((entry, index) => (
                  <li key={String(entry.id ?? index)} className="border-t border-slate-800 pt-2 text-xs">
                    <p className="font-semibold text-slate-200">{String(entry.aiSummary ?? 'Admin-Befehl ausgeführt')}</p>
                    <p className="mt-0.5 text-slate-400">{String(entry.commandText ?? '')} · {String(entry.providerUsed ?? '')}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-xs text-slate-500">Noch keine Auto-Pilot-Befehle in dieser Sitzung geladen.</p>}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleAutoFix()}
              disabled={aiLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-xs font-extrabold text-[#08101c] hover:bg-amber-200 disabled:opacity-60"
            >
              <Sparkles className={`h-4 w-4 ${aiLoading ? 'animate-pulse' : ''}`} />
              {aiLoading ? 'Prüfe mit KI-Team…' : '1-Klick-Auto-Fix'}
            </button>
            <button
              type="button"
              onClick={clearClientErrors}
              className="rounded-xl border border-slate-600 bg-[#08101c] px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-[#142237]"
            >
              Fehlerliste leeren
            </button>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-300">
              Gesammelte Fehler ({monitor.errors.length})
            </h3>
            {monitor.errors.length === 0 ? (
              <p className="rounded-xl border border-emerald-400/20 bg-emerald-950/20 p-3 text-xs text-emerald-200">
                Keine Browserfehler seit dem Laden dieser Seite erfasst.
              </p>
            ) : (
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {[...monitor.errors].reverse().map((entry) => (
                  <li key={entry.id} className="rounded-xl border border-red-400/20 bg-red-950/20 p-3">
                    <div className="flex flex-wrap justify-between gap-2 text-[10px] font-bold text-red-200">
                      <span>{entry.type}</span>
                      <time dateTime={new Date(entry.time).toISOString()}>
                        {new Date(entry.time).toLocaleTimeString('de-DE')}
                      </time>
                    </div>
                    <p className="mt-1 break-words text-xs text-slate-200">{entry.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {aiReview && (
            <div className="grid gap-3 lg:grid-cols-3">
              {([
                ['Coder · Gemini', aiReview.coder],
                ['Reviewer · Groq', aiReview.reviewer],
                ['Zweit-Check · OpenRouter', aiReview.secondCheck],
              ] as const).map(([title, text]) => (
                <article key={title} className="rounded-xl border border-sky-400/20 bg-[#08101c] p-3">
                  <h3 className="text-xs font-extrabold text-sky-200">{title}</h3>
                  <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-300">{text || 'Keine Antwort erhalten.'}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
