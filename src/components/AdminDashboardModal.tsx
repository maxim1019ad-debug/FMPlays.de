import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  RefreshCw,
  Shield,
  Users,
  UserX,
  Wifi,
} from 'lucide-react';
import { getRankTier } from '../data/catalog';
import {
  adminBanUser,
  adminKickPlayer,
  adminSetUserRole,
  fetchAdminOverview,
  type AdminOverviewResponse,
  type ServerAccountProfile,
} from '../portal/apiClient';
import type { UserRole } from '../utils/portalLogic';

interface AdminDashboardModalProps {
  authUser: ServerAccountProfile | null;
}

export function AdminDashboardModal({ authUser }: AdminDashboardModalProps) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const isAdmin = authUser?.role === 'admin';

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin-Daten konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadOverview();
    const timer = window.setInterval(() => {
      void loadOverview();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [isAdmin, loadOverview]);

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
              FM Plays Admin-Dashboard · V1.2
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
    </main>
  );
}
