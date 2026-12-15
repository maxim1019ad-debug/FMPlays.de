import { useEffect, useState } from 'react';
import { Lock, LogIn, ShieldCheck, Sparkles, UserPlus, X } from 'lucide-react';
import {
  fetchBootstrapStatus,
  loginAccount,
  registerAccount,
  type ServerAccountProfile,
} from '../portal/apiClient';
import type { UserRole } from '../utils/portalLogic';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (account: ServerAccountProfile) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('player');
  const [setupCode, setSetupCode] = useState('');
  const [hasAdmin, setHasAdmin] = useState(true);
  const [serverSetupCodeConfigured, setServerSetupCodeConfigured] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    void fetchBootstrapStatus()
      .then((res) => {
        setHasAdmin(res.hasAdmin);
        setServerSetupCodeConfigured(res.serverSetupCodeConfigured);
      })
      .catch(() => {
        // ignore
      });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Bitte gib Benutzername und Passwort ein.');
      return;
    }

    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await loginAccount(username.trim(), password)
          : await registerAccount(username.trim(), password, role, setupCode.trim() || undefined);
      onAuthenticated(res.account);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="FM Plays Konto"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-sky-400/30 bg-[#0d1726] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-sky-400/15 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/40 bg-[#08101c] text-sky-300">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">
                FM Plays Konto
              </h2>
              <p className="text-xs text-sky-200/75">
                Server-gesicherte Wallets, Freunde &amp; Rang-Speicher
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Konto-Fenster schließen"
            className="rounded-lg border border-sky-400/20 bg-[#122033] p-2 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-sky-400/20 bg-[#08101c] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            data-testid="auth-tab-login"
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-extrabold transition-colors ${
              mode === 'login' ? 'bg-sky-400 text-[#08101c]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Anmelden
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            data-testid="auth-tab-register"
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-extrabold transition-colors ${
              mode === 'register' ? 'bg-sky-400 text-[#08101c]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Registrieren
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-400/40 bg-red-950/60 px-3.5 py-2.5 text-xs font-semibold text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="auth-username" className="block text-xs font-bold text-sky-200 uppercase">
              Benutzername
            </label>
            <input
              id="auth-username"
              type="text"
              minLength={2}
              maxLength={18}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="z.B. FrostRunner"
              data-testid="auth-username-input"
              className="mt-1.5 h-10 w-full rounded-xl border border-sky-400/25 bg-[#08101c] px-3 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-sky-300 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-bold text-sky-200 uppercase">
              Passwort (min. 6 Zeichen)
            </label>
            <input
              id="auth-password"
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              data-testid="auth-password-input"
              className="mt-1.5 h-10 w-full rounded-xl border border-sky-400/25 bg-[#08101c] px-3 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-sky-300 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div className="space-y-3 rounded-xl border border-sky-400/20 bg-[#08101c] p-3">
              <span className="block text-[11px] font-bold text-sky-200/80 uppercase">
                Konto-Typ wählen
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('player')}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-bold transition-colors ${
                    role === 'player'
                      ? 'border-sky-400 bg-sky-400/15 text-white'
                      : 'border-slate-700 bg-[#0d1726] text-slate-300'
                  }`}
                >
                  Spieler
                </button>
                <button
                  type="button"
                  onClick={() => setRole('streamer')}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-left text-xs font-bold transition-colors ${
                    role === 'streamer'
                      ? 'border-fuchsia-400 bg-fuchsia-400/15 text-fuchsia-100'
                      : 'border-slate-700 bg-[#0d1726] text-slate-300'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />
                  Streamer
                </button>
              </div>

              {(!hasAdmin || serverSetupCodeConfigured) && (
                <div>
                  <button
                    type="button"
                    onClick={() => setRole(role === 'admin' ? 'player' : 'admin')}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                      role === 'admin'
                        ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                        : 'border-slate-700 bg-[#0d1726] text-slate-300'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
                      Admin-Konto einrichten
                    </span>
                    <span>{role === 'admin' ? 'Aktiv' : 'Optional'}</span>
                  </button>

                  {role === 'admin' && serverSetupCodeConfigured && (
                    <input
                      type="password"
                      value={setupCode}
                      onChange={(e) => setSetupCode(e.target.value)}
                      placeholder="Server Admin-Setup-Code..."
                      className="mt-2 h-9 w-full rounded-lg border border-amber-400/40 bg-[#0d1726] px-3 text-xs text-white focus:border-amber-300 focus:outline-none"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            data-testid="auth-submit-btn"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-sm font-extrabold text-[#08101c] transition-colors hover:bg-sky-300 disabled:opacity-60"
          >
            {loading
              ? 'Verarbeite...'
              : mode === 'login'
                ? 'Sicher anmelden'
                : 'Konto erstellen'}
          </button>
        </form>
      </div>
    </div>
  );
}
