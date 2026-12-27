import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Gift,
  KeyRound,
  Lock,
  Play,
  Shield,
  Snowflake,
  Sparkles,
} from 'lucide-react';
import {
  ADVENT_CHAPTERS,
  getChristmasCountdown,
  getUnlockedAdventMaxDay,
} from '../data/adventCalendar';
import {
  formatFmCoins,
  formatNormalCoins,
  getAdventMissionProgressValue,
  isAdventMissionComplete,
  type PortalState,
} from '../utils/portalLogic';
import { CoinIcon, FmCoinIcon } from './TopNav';

interface AdventCalendarModalProps {
  portalState: PortalState;
  onClaimDay: (day: number) => Promise<{ ok: boolean; error?: string }>;
  onClaimMegaGift: () => Promise<{ ok: boolean; error?: string }>;
  onRedeemCode: (code: string) => Promise<{ ok: boolean; message: string }>;
  onPlaySubway: () => void;
}

export function AdventCalendarModal({
  portalState,
  onClaimDay,
  onClaimMegaGift,
  onRedeemCode,
  onPlaySubway,
}: AdventCalendarModalProps) {
  const [countdown, setCountdown] = useState(() => getChristmasCountdown());
  const [selectedDay, setSelectedDay] = useState<number>(() =>
    Math.max(1, Math.min(24, getUnlockedAdventMaxDay() || 1)),
  );
  const [vaultCode, setVaultCode] = useState('');
  const [vaultFeedback, setVaultFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [claimFeedback, setClaimFeedback] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown(getChristmasCountdown());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const maxUnlockedDay = getUnlockedAdventMaxDay();
  const activeChapter =
    ADVENT_CHAPTERS.find((c) => c.day === selectedDay) ?? ADVENT_CHAPTERS[0];
  const isDayDateUnlocked = activeChapter.day <= maxUnlockedDay;
  const isDayClaimed = portalState.adventClaimedDays.includes(activeChapter.day);
  const missionValue = getAdventMissionProgressValue(activeChapter, portalState.adventProgress);
  const missionDone = isAdventMissionComplete(activeChapter, portalState.adventProgress);

  const handleVaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onRedeemCode(vaultCode);
    setVaultFeedback({ ok: res.ok, text: res.message });
    if (res.ok) setVaultCode('');
  };

  const handleClaimSelected = async () => {
    setClaimFeedback(null);
    const res = await onClaimDay(activeChapter.day);
    if (!res.ok && res.error) {
      setClaimFeedback(res.error);
    } else if (res.ok) {
      setClaimFeedback(`Belohnung für Türchen ${activeChapter.day} freigeschaltet!`);
    }
  };

  const handleClaimMega = async () => {
    setClaimFeedback(null);
    const res = await onClaimMegaGift();
    if (!res.ok && res.error) {
      setClaimFeedback(res.error);
    } else if (res.ok) {
      setClaimFeedback('Heiligabend-Mega-Geschenk (Skin, Board & 300 FM) erhalten!');
    }
  };

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      {/* Top Countdown & Heiligabend Mega Gift Banner */}
      <section className="rounded-2xl border border-sky-400/30 bg-gradient-to-br from-[#0e2038] via-[#0b1628] to-[#08101c] p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wider text-sky-300 uppercase">
              <Snowflake className="h-4 w-4" />
              <span>24-Kapitel-Story-Adventskalender · V1.6</span>
            </div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Die Jagd nach dem gestohlenen Weihnachtsexpress
            </h1>
            <p className="text-sm text-slate-300">
              Öffne jeden Tag bis Weihnachten ein echtes Story-Kapitel mit FM-Runner, Elf-Technikerin Nova &amp; dem Shadow-Grinch und erfülle die passende Mission in Subway Surfers.
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-amber-400/35 bg-[#08101c]/90 p-4 sm:min-w-[330px]">
            <div className="flex items-center justify-between text-xs font-bold text-amber-300">
              <span className="flex items-center gap-1.5">
                <Gift className="h-4 w-4" />
                Heiligabend · 24.12.2026, 18:00
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {portalState.adventClaimedDays.length}/24 Kapitel
              </span>
            </div>

            {countdown.expired ? (
              <div className="space-y-2">
                <p className="text-sm font-extrabold text-emerald-300">
                  Heiligabend ist da! Das Mega-Geschenk ist entsperrt!
                </p>
                <button
                  type="button"
                  disabled={portalState.christmasGiftClaimed}
                  onClick={() => void handleClaimMega()}
                  data-testid="claim-christmas-mega-gift"
                  className={`w-full rounded-xl px-4 py-2.5 text-xs font-extrabold transition-colors ${
                    portalState.christmasGiftClaimed
                      ? 'border border-emerald-400/40 bg-emerald-950/40 text-emerald-300'
                      : 'bg-amber-400 text-[#08101c] hover:bg-amber-300'
                  }`}
                >
                  {portalState.christmasGiftClaimed
                    ? 'Heiligabend-Mega-Geschenk abgeholt'
                    : 'Heiligabend-Mega-Geschenk abholen (Skin + Eiskristall-Board + 300 FM)'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2 text-center" data-testid="advent-countdown-grid">
                {[
                  { label: 'Tage', value: countdown.days },
                  { label: 'Std', value: countdown.hours },
                  { label: 'Min', value: countdown.minutes },
                  { label: 'Sek', value: countdown.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="rounded-xl border border-sky-400/20 bg-[#0d1726] py-2"
                  >
                    <span className="block font-mono text-xl font-black text-white tabular-nums">
                      {String(unit.value).padStart(2, '0')}
                    </span>
                    <span className="text-[10px] font-bold text-sky-300/80 uppercase">
                      {unit.label}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {!countdown.expired && (
              <p className="text-[11px] text-slate-400">
                Mega-Geschenk am 24.12.: Exklusiver „Heiligabend-Legendär“-Skin, Eiskristall-Hoverboard &amp; +300 FM Münzen.
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: 24-Door Calendar Grid + Frost Vault */}
        <section className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl border border-sky-400/25 bg-[#0d1726] p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold tracking-wider text-sky-200 uppercase">
                Türchen 1 – 24 (Bis {maxUnlockedDay}. Dezember spielbar)
              </h2>
              <span className="text-xs text-slate-400">
                Klicke ein Türchen für Story &amp; Mission
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-6">
              {ADVENT_CHAPTERS.map((chapter) => {
                const dateOpen = chapter.day <= maxUnlockedDay;
                const claimed = portalState.adventClaimedDays.includes(chapter.day);
                const complete = isAdventMissionComplete(chapter, portalState.adventProgress);
                const selected = selectedDay === chapter.day;

                return (
                  <button
                    key={chapter.day}
                    type="button"
                    onClick={() => {
                      setSelectedDay(chapter.day);
                      setClaimFeedback(null);
                    }}
                    data-testid={`advent-door-${chapter.day}`}
                    aria-label={`Türchen ${chapter.day}: ${chapter.title}`}
                    className={`relative flex aspect-square flex-col items-center justify-between rounded-xl border p-2 transition-colors ${
                      selected
                        ? 'border-sky-300 bg-[#173052] shadow-lg'
                        : claimed
                          ? 'border-emerald-400/45 bg-emerald-950/35 hover:border-emerald-300'
                          : dateOpen
                            ? 'border-sky-400/30 bg-[#08101c] hover:border-sky-300'
                            : 'border-slate-800 bg-[#070d16] opacity-75 hover:border-slate-600'
                    }`}
                  >
                    <span className="self-start font-mono text-xs font-black text-white">
                      {chapter.day}
                    </span>

                    <div className="flex flex-col items-center">
                      {!dateOpen ? (
                        <>
                          <Lock className="h-4 w-4 text-slate-500" />
                          <span className="mt-1 font-mono text-[9px] font-bold text-slate-500">
                            {chapter.day}.12.
                          </span>
                        </>
                      ) : claimed ? (
                        <Check className="h-5 w-5 text-emerald-400" />
                      ) : complete ? (
                        <Gift className="h-5 w-5 text-amber-300" />
                      ) : (
                        <BookOpen className="h-4 w-4 text-sky-300" />
                      )}
                    </div>

                    <span className="w-full truncate text-center text-[9px] font-semibold text-slate-300">
                      {chapter.city.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Geheimer Frost-Tresor */}
          <div className="rounded-2xl border border-cyan-400/30 bg-[#0d1726] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-cyan-300" />
                <h2 className="text-sm font-extrabold text-white uppercase">
                  Geheimer Frost-Tresor
                </h2>
              </div>
              <span className="text-[11px] font-mono text-cyan-200/80">
                1x je Code einlösbar
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Löse Community- &amp; Stream-Codes wie <strong className="font-mono text-cyan-300">FROST26</strong>,{' '}
              <strong className="font-mono text-cyan-300">FMWINTER</strong> oder{' '}
              <strong className="font-mono text-cyan-300">SANTA11</strong> für seltene FM Münzen &amp; Boards ein.
            </p>
            <form onSubmit={handleVaultSubmit} className="flex gap-2">
              <input
                type="text"
                value={vaultCode}
                onChange={(e) => setVaultCode(e.target.value.toUpperCase())}
                placeholder="Frost-Tresor-Code eingeben..."
                aria-label="Frost-Tresor-Code"
                data-testid="frost-vault-input"
                className="h-10 flex-1 rounded-xl border border-cyan-400/30 bg-[#08101c] px-3 font-mono text-sm font-bold tracking-wider text-white uppercase placeholder:font-sans placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 focus:border-cyan-300 focus:outline-none"
              />
              <button
                type="submit"
                data-testid="frost-vault-submit"
                className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-extrabold text-[#08101c] hover:bg-cyan-300 whitespace-nowrap"
              >
                Tresor öffnen
              </button>
            </form>
            {vaultFeedback && (
              <div
                data-testid="frost-vault-feedback"
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  vaultFeedback.ok
                    ? 'border-emerald-400/40 bg-emerald-950/50 text-emerald-200'
                    : 'border-red-400/40 bg-red-950/50 text-red-200'
                }`}
              >
                {vaultFeedback.text}
              </div>
            )}
          </div>
        </section>

        {/* Right: Active Story Chapter & Mission Panel */}
        <section className="lg:col-span-5">
          <article className="sticky top-20 rounded-2xl border border-sky-400/30 bg-[#0d1726] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-sky-400/15 pb-3">
              <div>
                <span className="font-mono text-xs font-bold text-sky-300 uppercase">
                  Kapitel {activeChapter.day} · {activeChapter.city}
                </span>
                <h2 className="mt-0.5 font-display text-xl font-extrabold text-white">
                  {activeChapter.title}
                </h2>
              </div>
              {isDayClaimed ? (
                <span className="rounded-lg border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-extrabold text-emerald-300">
                  Abgeholt
                </span>
              ) : !isDayDateUnlocked ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#08101c] px-2.5 py-1 text-[11px] font-bold text-slate-400">
                  <Lock className="h-3 w-3" />
                  {activeChapter.day}.12.
                </span>
              ) : null}
            </div>

            {!isDayDateUnlocked ? (
              <div className="rounded-xl border border-slate-700 bg-[#08101c] p-5 text-center space-y-2">
                <Lock className="mx-auto h-7 w-7 text-slate-400" />
                <p className="text-sm font-bold text-white">
                  Türchen {activeChapter.day} öffnet am {activeChapter.day}. Dezember 2026
                </p>
                <p className="text-xs text-slate-400">
                  Die nächste Etappe der Verfolgungsjagd wird pünktlich um 00:00 Uhr freigeschaltet.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-3 rounded-xl border border-sky-400/15 bg-[#08101c] p-4 text-sm leading-relaxed text-slate-200">
                  {activeChapter.storyParagraphs.map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>

                {/* Mission Progress */}
                <div className="rounded-xl border border-sky-400/20 bg-[#08101c] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-sky-300 uppercase">
                      Gameplay-Mission
                    </span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {Math.min(missionValue, activeChapter.mission.target)} / {activeChapter.mission.target}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-white">
                    {activeChapter.mission.label}
                  </p>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full transition-all duration-300 ${
                        missionDone ? 'bg-emerald-400' : 'bg-sky-400'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((missionValue / activeChapter.mission.target) * 100),
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Rewards */}
                <div className="rounded-xl border border-amber-400/25 bg-[#08101c] p-4 space-y-2">
                  <span className="block text-[11px] font-bold text-amber-300 uppercase">
                    Kapitel-Belohnung
                  </span>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                    {activeChapter.reward.coins && (
                      <span className="inline-flex items-center gap-1.5 text-amber-200">
                        <CoinIcon className="h-3.5 w-3.5" />
                        +{formatNormalCoins(activeChapter.reward.coins)}
                      </span>
                    )}
                    {activeChapter.reward.fmCoins && (
                      <span className="inline-flex items-center gap-1.5 text-cyan-200">
                        <FmCoinIcon className="h-3.5 w-3.5" />
                        +{formatFmCoins(activeChapter.reward.fmCoins)}
                      </span>
                    )}
                    {activeChapter.reward.hoverboards && (
                      <span className="inline-flex items-center gap-1 text-purple-200">
                        <Shield className="h-3.5 w-3.5" />
                        +{activeChapter.reward.hoverboards} Boards
                      </span>
                    )}
                    {activeChapter.reward.keys && (
                      <span className="inline-flex items-center gap-1 text-sky-200">
                        <KeyRound className="h-3.5 w-3.5" />
                        +{activeChapter.reward.keys} Schlüssel
                      </span>
                    )}
                    {activeChapter.reward.badgeLabel && (
                      <span className="inline-flex items-center gap-1 text-emerald-200">
                        <Sparkles className="h-3.5 w-3.5" />
                        Abzeichen „{activeChapter.reward.badgeLabel}“
                      </span>
                    )}
                  </div>
                </div>

                {claimFeedback && (
                  <div className="rounded-xl border border-sky-400/40 bg-sky-950/60 px-3 py-2 text-xs font-semibold text-sky-100">
                    {claimFeedback}
                  </div>
                )}

                <div className="flex flex-wrap gap-2.5">
                  {!isDayClaimed && missionDone ? (
                    <button
                      type="button"
                      onClick={() => void handleClaimSelected()}
                      data-testid="claim-advent-day-btn"
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-xs font-extrabold text-[#08101c] hover:bg-emerald-300"
                    >
                      <Gift className="h-4 w-4" />
                      Belohnung abholen
                    </button>
                  ) : !isDayClaimed ? (
                    <button
                      type="button"
                      onClick={onPlaySubway}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-3 text-xs font-extrabold text-[#08101c] hover:bg-sky-300"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Mission in Subway Surfers spielen
                    </button>
                  ) : (
                    <div className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-950/40 px-4 py-3 text-xs font-extrabold text-emerald-300">
                      <Check className="h-4 w-4" />
                      Kapitel abgeschlossen
                    </div>
                  )}
                </div>
              </>
            )}
          </article>
        </section>
      </div>
    </main>
  );
}
