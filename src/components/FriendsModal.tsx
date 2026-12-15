import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, LogIn, Trash2, UserPlus, Users, Wifi, WifiOff, X } from 'lucide-react';
import { getRankTier } from '../data/catalog';
import {
  addFriendByQuery,
  fetchFriendsList,
  removeFriendById,
  type FriendSummary,
  type ServerAccountProfile,
} from '../portal/apiClient';

interface FriendsModalProps {
  open: boolean;
  onClose: () => void;
  authUser: ServerAccountProfile | null;
  localFriendId: string;
  streamerMode?: boolean;
  onOpenAuth: () => void;
  onJoinFriendRoom: (roomCode: string) => void;
  onOpenMultiplayer: () => void;
}

export function FriendsModal({
  open,
  onClose,
  authUser,
  localFriendId,
  streamerMode = false,
  onOpenAuth,
  onJoinFriendRoom,
  onOpenMultiplayer,
}: FriendsModalProps) {
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const loadFriends = useCallback(async () => {
    if (!authUser) {
      setFriends([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchFriendsList();
      setFriends(res.friends);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Freundesliste konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [authUser]);

  useEffect(() => {
    if (!open) return;
    void loadFriends();
  }, [open, loadFriends]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const displayFriendId = authUser?.friendId ?? localFriendId;

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(displayFriendId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setError(null);
    try {
      const res = await addFriendByQuery(query.trim());
      setFriends(res.friends);
      setQuery('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Freund konnte nicht hinzugefügt werden.');
    }
  };

  const handleRemoveFriend = async (id: string) => {
    try {
      const res = await removeFriendById(id);
      setFriends(res.friends);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler beim Entfernen.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Freundesliste"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-4"
    >
      <div className="relative flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-sky-400/30 bg-[#0d1726] shadow-2xl">
        <div className="flex items-center justify-between border-b border-sky-400/15 bg-[#08101c] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/35 bg-[#0d1726] text-sky-300">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                Freunde &amp; Live-Status
              </h2>
              <p className="text-xs text-sky-200/75">
                Teile deine Freundes-ID und springe direkt in offene Lobbys
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Freundesliste schließen"
            className="rounded-lg border border-sky-400/20 bg-[#122033] p-2 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Friend ID Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/25 bg-[#08101c] p-3.5">
            <div>
              <span className="block text-[10px] font-bold tracking-wider text-sky-300/80 uppercase">
                Deine Freundes-ID
              </span>
              <span
                data-testid="my-friend-id"
                className="font-mono text-lg font-extrabold tracking-wider text-white"
              >
                {streamerMode ? 'FM-•••• (Verdeckt)' : displayFriendId}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-[#122033] px-3 py-1.5 text-xs font-bold text-sky-100 hover:bg-[#192c46]"
              >
                {copiedId ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedId ? 'Kopiert' : 'ID kopieren'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMultiplayer();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-extrabold text-[#08101c] hover:bg-sky-300"
              >
                Mega-Lobby
              </button>
            </div>
          </div>

          {!authUser ? (
            <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-6 text-center space-y-3">
              <p className="text-sm font-bold text-white">
                Melde dich an, um Freunde zu speichern &amp; Live-Online-Status zu sehen
              </p>
              <p className="text-xs text-slate-400">
                Mit einem FM Plays Konto kannst du Spieler über Namen oder Freundes-ID hinzufügen und mit 1 Klick in deren laufende Lobby joinen.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-xs font-extrabold text-[#08101c] hover:bg-sky-300"
              >
                <LogIn className="h-4 w-4" />
                Jetzt anmelden / registrieren
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleAddFriend} className="flex gap-2">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name oder Freundes-ID (z.B. FM-1042)..."
                  aria-label="Freund hinzufügen"
                  data-testid="add-friend-input"
                  className="h-10 flex-1 rounded-xl border border-sky-400/25 bg-[#08101c] px-3 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-sky-300 focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="add-friend-submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2 text-xs font-extrabold text-[#08101c] hover:bg-sky-300 whitespace-nowrap"
                >
                  <UserPlus className="h-4 w-4" />
                  Hinzufügen
                </button>
              </form>

              {error && (
                <div className="rounded-xl border border-red-400/40 bg-red-950/60 px-3 py-2 text-xs font-semibold text-red-200">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase">
                  <span>Freunde ({friends.length})</span>
                  {loading && <span>Aktualisiere...</span>}
                </div>

                {friends.length === 0 ? (
                  <div className="rounded-xl border border-sky-400/15 bg-[#08101c] p-5 text-center text-xs text-slate-400">
                    Noch keine Freunde hinzugefügt. Gib oben einen Spielernamen oder eine ID (z.B. FM-1024) ein.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {friends.map((fr) => {
                      const tier = getRankTier(fr.rankPoints);
                      return (
                        <li
                          key={fr.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/20 bg-[#08101c] p-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              {fr.online ? (
                                <Wifi className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                              ) : (
                                <WifiOff className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                              )}
                              <span className="font-bold text-sm text-white truncate">
                                {fr.username}
                              </span>
                              <span className="font-mono text-[11px] text-sky-300/80">
                                {fr.friendId}
                              </span>
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                style={{
                                  backgroundColor: `${tier.colorHex}22`,
                                  color: tier.colorHex,
                                }}
                              >
                                {tier.name}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-400">
                              {fr.online
                                ? `Online · ${fr.currentMode}`
                                : `Zuletzt online: ${new Date(fr.lastSeenAt).toLocaleString('de-DE')}`}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {fr.online && fr.currentRoomCode && (
                              <button
                                type="button"
                                onClick={() => {
                                  onJoinFriendRoom(fr.currentRoomCode!);
                                  onClose();
                                }}
                                className="rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-[#08101c] hover:bg-emerald-300"
                              >
                                Lobby {fr.currentRoomCode} joinen
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleRemoveFriend(fr.id)}
                              aria-label={`${fr.username} entfernen`}
                              className="rounded-lg border border-slate-700 bg-[#122033] p-2 text-slate-400 hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
