import { useEffect, useState } from 'react';
import {
  Check,
  Gift,
  Lock,
  Play,
  Sparkles,
  Unlock,
  Zap,
} from 'lucide-react';
import {
  SILVESTER_GIFT_REWARDS,
  getSilvesterStatus,
} from '../data/silvester';
import { PORTAL_VERSION, type PortalState } from '../utils/portalLogic';

interface SilvesterHubProps {
  portalState: PortalState;
  isAdmin: boolean;
  onClaimGift: () => Promise<{ ok: boolean; error?: string }>;
  onOpenBuilder: () => void;
  onOpenLobby: () => void;
}

function CountdownGrid({
  days,
  hours,
  minutes,
  seconds,
  tone = 'sky',
}: {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  tone?: 'sky' | 'amber';
}) {
  const units = [
    { label: 'Tage', value: days },
    { label: 'Std', value: hours },
    { label: 'Min', value: minutes },
    { label: 'Sek', value: seconds },
  ];
  return (
    <div className="grid grid-cols-4 gap-2 text-center">
      {units.map((unit) => (
        <div
          key={unit.label}
          className={`rounded-xl border py-2.5 ${
            tone === 'amber'
              ? 'border-amber-400/30 bg-[#0d1726]'
              : 'border-sky-400/25 bg-[#08101c]'
          }`}
        >
          <span className="block font-mono text-2xl font-black text-white tabular-nums">
            {String(unit.value).padStart(2, '0')}
          </span>
          <span
            className={`text-[10px] font-bold uppercase ${
              tone === 'amber' ? 'text-amber-300/80' : 'text-sky-300/80'
            }`}
          >
            {unit.label}
          </span>
        </div>
      ))}
    </div>
  );
}

export function SilvesterHub({
  portalState,
  isAdmin,
  onClaimGift,
  onOpenBuilder,
  onOpenLobby,
}: SilvesterHubProps) {
  const [status, setStatus] = useState(() => getSilvesterStatus());
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setStatus(getSilvesterStatus()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const r = SILVESTER_GIFT_REWARDS;
  const claimed = portalState.silvesterGiftClaimed;
  const unlocked = status.unlocked;
  const newYear = status.newYearCountdown;

  const handleClaim = async () => {
    if (claiming || claimed || !unlocked) return;
    setClaiming(true);
    setFeedback(null);
    const res = await onClaimGift();
    setClaiming(false);
    if (res.ok) {
      setFeedback({
        ok: true,
        text: isAdmin
          ? 'Silvester-Geschenk abgeholt! Map-Builder ist jetzt freigeschaltet.'
          : 'Silvester-Geschenk abgeholt!',
      });
    } else if (res.error) {
      setFeedback({ ok: false, text: res.error });
    }
  };

  return (
    <main className="relative z-20 mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-amber-400/35 bg-gradient-to-br from-[#2a0b1e] via-[#160f2e] to-[#08101c] p-5 sm:p-7 shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-fuchsia-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-10 bottom-0 h-48 w-48 rounded-full bg-amber-400/20 blur-3xl"
        />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-gradient-to-r from-amber-400 to-rose-400 px-2.5 py-0.5 text-xs font-black text-[#08101c] uppercase">
                <Sparkles className="h-3.5 w-3.5" />
                FM Plays {PORTAL_VERSION} · Silvester-Event
              </span>
              <span className="rounded-md border border-sky-400/30 bg-[#08101c]/80 px-2 py-0.5 text-[11px] font-bold text-sky-200">
                31.12.2026 · 00:00 Uhr
              </span>
            </div>
            <h1 className="font-display text-3xl font-black tracking-tight sm:text-5xl">
              <span className="silvester-shimmer-text">Silvester 2026/27</span>
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Feuerwerk, Konfetti und Jahreswechsel-Countdown auf FMPlays.de: Hol dir das fette
              Silvester-Geschenk mit exklusivem Skin, Feuerwerk-Board, Coins &amp; FM Münzen
              {isAdmin ? (
                <>
                  {' '}und schalte damit den <strong className="text-white">Roblox-Style Map-Builder</strong> für
                  jedes Game frei.
                </>
              ) : '.'}
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              {isAdmin && (
                <button
                  type="button"
                  onClick={onOpenBuilder}
                  data-testid="silvester-open-builder-btn"
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-colors ${
                    claimed
                      ? 'bg-sky-400 text-[#08101c] hover:bg-sky-300'
                      : 'border border-sky-400/30 bg-[#122033] text-sky-200 hover:bg-[#192d47]'
                  }`}
                >
                  {claimed ? <Sparkles className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  {claimed ? 'Map-Builder öffnen' : 'Map-Builder'}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenLobby}
                className="inline-flex items-center gap-2 rounded-xl border border-sky-400/25 bg-[#08101c] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#122033]"
              >
                <Play className="h-4 w-4 fill-current" />
                Subway Surfers spielen
              </button>
            </div>
          </div>

          <div className="w-full rounded-2xl border border-amber-400/35 bg-[#08101c]/90 p-4 sm:min-w-[320px] lg:w-auto">
            <div className="flex items-center justify-between text-xs font-extrabold text-amber-300">
              <span className="flex items-center gap-1.5">
                <Zap className="h-4 w-4" />
                Countdown bis Neujahr
              </span>
              <span className="font-mono text-[11px] text-slate-400">31.12.2026 · 23:59:59</span>
            </div>
            <div className="mt-3">
              {newYear.expired ? (
                <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/40 px-4 py-4 text-center">
                  <p className="text-lg font-black text-emerald-300">Frohes neues Jahr 2027!</p>
                  <p className="mt-1 text-xs text-emerald-100/80">
                    Das Silvester-Geschenk bleibt abholbar.
                  </p>
                </div>
              ) : (
                <CountdownGrid
                  days={newYear.days}
                  hours={newYear.hours}
                  minutes={newYear.minutes}
                  seconds={newYear.seconds}
                  tone="amber"
                />
              )}
            </div>
            <p className="mt-3 text-[11px] leading-snug text-slate-400">
              {status.partyWindowActive
                ? 'Feuerwerk-Hauptfenster aktiv! Genieße die Show und hol dir dein Geschenk.'
                : 'Feuerwerk & Konfetti laufen ab dem 30.12. in voller Stärke – im Low-Spec-Modus bleibt alles flüssig.'}
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Gift Card */}
        <section className="lg:col-span-7">
          <div className="relative overflow-hidden rounded-2xl border border-amber-400/35 bg-gradient-to-br from-[#1b1330] via-[#0d1726] to-[#08101c] p-5 sm:p-6 shadow-xl">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
                  <Gift className="h-4 w-4" />
                  Silvester-Geschenk
                </span>
                <h2 className="mt-1 font-display text-2xl font-extrabold text-white">
                  Mega-Geschenk zum Jahreswechsel
                </h2>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-300">
                  Einmalig pro Account abholbar – ab dem 31.12.2026 um 00:00 Uhr. Enthält den
                  exklusiven Silvester-Skin, das Feuerwerk-Board und satte Vorräte.
                  {isAdmin ? ' Zusätzlich schaltet es den Map-Builder dauerhaft frei.' : ''}
                </p>
              </div>
              <span
                className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                  claimed
                    ? 'border border-emerald-400/40 bg-emerald-950/50 text-emerald-300'
                    : unlocked
                      ? 'border border-amber-400/50 bg-amber-950/60 text-amber-200'
                      : 'border border-slate-700 bg-[#08101c] text-slate-300'
                }`}
              >
                {claimed ? 'Abgeholt' : unlocked ? 'Jetzt abholbar' : 'Ab 31.12.2026'}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[
                { label: 'Skin', value: 'Silvester-König', accent: 'text-amber-200' },
                { label: 'Hoverboard', value: 'Feuerwerk-Board', accent: 'text-rose-200' },
                { label: 'Spiel-Münzen', value: `+${r.coins.toLocaleString('de-DE')}`, accent: 'text-amber-200' },
                { label: 'FM Münzen', value: `+${r.fmCoins} FM`, accent: 'text-cyan-200' },
                { label: 'Boards & Keys', value: `+${r.hoverboards} Boards · +${r.keys} Keys`, accent: 'text-purple-200' },
                { label: isAdmin ? 'Badge & Builder' : 'Badge', value: isAdmin ? `${r.badgeLabel} · Map-Builder` : r.badgeLabel, accent: 'text-emerald-200' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-sky-400/20 bg-[#08101c]/80 px-3 py-2.5"
                >
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {item.label}
                  </span>
                  <span className={`mt-0.5 block text-xs font-extrabold ${item.accent}`}>
                    {item.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-5 space-y-3">
              {claimed ? (
                <div className="flex flex-col gap-2.5 rounded-xl border border-emerald-400/40 bg-emerald-950/35 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                    <div>
                      <p className="text-sm font-extrabold text-emerald-200">
                        {isAdmin
                          ? 'Silvester-Geschenk abgeholt – Map-Builder ist freigeschaltet!'
                          : 'Silvester-Geschenk abgeholt!'}
                      </p>
                      <p className="text-xs text-emerald-100/75">
                        Alle Belohnungen wurden deinem Konto gutgeschrieben.
                      </p>
                    </div>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={onOpenBuilder}
                      data-testid="silvester-builder-cta"
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-extrabold text-[#08101c] hover:bg-emerald-300"
                    >
                      <Sparkles className="h-4 w-4" />
                      Builder starten
                    </button>
                  )}
                </div>
              ) : unlocked ? (
                <button
                  type="button"
                  disabled={claiming}
                  onClick={() => void handleClaim()}
                  data-testid="claim-silvester-gift"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 px-5 py-3.5 text-sm font-black text-[#08101c] shadow-lg transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  <Gift className="h-5 w-5" />
                  {claiming
                    ? 'Geschenk wird geöffnet...'
                    : isAdmin
                      ? 'Silvester-Geschenk jetzt abholen (inkl. Map-Builder-Freischaltung)'
                      : 'Silvester-Geschenk jetzt abholen'}
                </button>
              ) : (
                <div className="rounded-xl border border-sky-400/25 bg-[#08101c] p-4">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-sky-200">
                    <Lock className="h-4 w-4 text-amber-300" />
                    Geschenk öffnet am 31.12.2026 um 00:00 Uhr
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300">
                    Noch{' '}
                    <strong className="font-mono text-amber-200">
                      {status.giftUnlockCountdown.days}T{' '}
                      {String(status.giftUnlockCountdown.hours).padStart(2, '0')}:
                      {String(status.giftUnlockCountdown.minutes).padStart(2, '0')}:
                      {String(status.giftUnlockCountdown.seconds).padStart(2, '0')}
                    </strong>{' '}
                    – danach kannst du das Geschenk{isAdmin ? ' und den Map-Builder' : ''} abholen.
                  </p>
                  <button
                    type="button"
                    disabled
                    data-testid="claim-silvester-gift"
                    className="mt-3 flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#122033] px-4 py-3 text-sm font-extrabold text-slate-500"
                  >
                    <Lock className="h-4 w-4" />
                    Noch gesperrt – öffnet an Silvester
                  </button>
                </div>
              )}

              {feedback && (
                <div
                  data-testid="silvester-feedback"
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                    feedback.ok
                      ? 'border-emerald-400/40 bg-emerald-950/50 text-emerald-200'
                      : 'border-red-400/40 bg-red-950/50 text-red-200'
                  }`}
                >
                  {feedback.text}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Unlock Steps & Map Builder Teaser */}
        <aside className="lg:col-span-5 space-y-4">
          {isAdmin && (
          <div className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5 space-y-3.5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-sky-200">
              <Unlock className="h-4 w-4" />
              So schaltest du den Map-Builder frei
            </h2>
            <ol className="space-y-2.5 text-xs text-slate-300">
              <li className="flex items-start gap-2.5 rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 font-mono text-[11px] font-black text-[#08101c]">
                  1
                </span>
                <span>
                  Silvester-Geschenk ab 31.12.2026 um 00:00 Uhr abholen.
                  {claimed && <strong className="ml-1 text-emerald-300">Erledigt!</strong>}
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-400 font-mono text-[11px] font-black text-[#08101c]">
                  2
                </span>
                <span>
                  Map-Builder öffnen und Teile setzen, verschieben, drehen, löschen, speichern,
                  laden und direkt testen.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-sky-400/15 bg-[#08101c] px-3 py-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-400 font-mono text-[11px] font-black text-[#08101c]">
                  3
                </span>
                <span>
                  Maps gelten für <strong className="text-white">jedes Game</strong> auf FMPlays.de:
                  Subway Surfers, FM Motocross, FM Obby, FM Racing &amp; alle künftigen Spiele über
                  das gemeinsame Schema v1.
                </span>
              </li>
            </ol>
          </div>
          )}

          <div className="rounded-2xl border border-fuchsia-400/25 bg-[#0d1726] p-5 space-y-2.5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-fuchsia-200">
              <Sparkles className="h-4 w-4" />
              Silvester-Stimmung im Portal
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Feuerwerk, Konfetti, Glitzer-Countdown und festliche Lichter begleiten dich durch
              Portal, Lobby und Silvester-Event. Auf schwachen Geräten schaltest du mit einem Klick
              den <strong className="text-white">Low-Spec-Modus</strong> ein – oben in der Leiste
              oder in den Einstellungen.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
