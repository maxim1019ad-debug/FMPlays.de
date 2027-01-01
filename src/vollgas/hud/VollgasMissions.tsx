import { useState } from 'react';
import { CalendarDays, ClipboardList, Flag, Lock, MapPin, Navigation, Play, Star, Timer, Trophy, X } from 'lucide-react';
import {
  MISSIONS,
  dateKey,
  formatMoney,
  getMission,
  isMissionUnlocked,
  nextUnlock,
  totalStars,
  type MissionDef,
  type MissionLevel,
  type MissionType,
  type Progress,
} from '../sim/missions.ts';
import { reputationFor } from '../sim/reputation.ts';
import {
  LEAGUES,
  LEAGUE_IDS,
  canStartLeagueRace,
  leagueLockText,
  leagueProgress,
  leagueStandings,
  leagueUnlocked,
  nextRaceIndex,
  type ChampionshipStore,
  type LeagueId,
} from '../sim/championship.ts';
import {
  challengeProgress,
  dailyChallengeFor,
  normalizeChallenge,
  type ChallengeStore,
} from '../sim/challenges.ts';
import { VollgasBestenliste } from './VollgasBestenliste.tsx';

interface VollgasMissionsProps {
  progress: Progress;
  championship: ChampionshipStore;
  onStartLeagueRace: (leagueId: LeagueId, raceIndex: number) => void;
  challenge: ChallengeStore;
  dailyId: string;
  activeMissionId: string | null;
  previewMissionId: string | null;
  onClose: () => void;
  onNavigate: (id: string) => void;
  onStartNow: (id: string) => void;
  onAbort: (id: string) => void;
}

export const MISSION_TYPE_LABEL: Record<MissionType, string> = {
  race: 'Zeitrennen',
  duel: 'Duell',
  drift: 'Drift',
  delivery: 'Lieferung',
  stunt: 'Stuntpark',
  rennen: 'Rennen',
  escape: 'Fluchtfahrt',
  courier: 'Kurier',
};

const RACE_TRACK_LABEL: Record<string, string> = {
  altstadt: 'Altstadt',
  hafen: 'Hafen',
  stadt: 'Stadtstrecke',
  berg: 'Passstrasse',
};

const LEVEL_STYLE: Record<MissionLevel, string> = {
  leicht: 'border-emerald-300/50 bg-emerald-400/15 text-emerald-200',
  mittel: 'border-amber-300/50 bg-amber-400/15 text-amber-200',
  hart: 'border-rose-300/50 bg-rose-400/15 text-rose-200',
};

/** Kurzes Ziel in Worten für die Auftragskarte. */
export function goalText(def: MissionDef): string {
  switch (def.type) {
    case 'race':
      return `${def.checkpoints ? def.checkpoints.length : def.checkpointsS.length} Ringe in ${def.timeLimit} s`;
    case 'duel':
      return `${def.checkpoints ? def.checkpoints.length : def.checkpointsS.length} Ringe gegen Gegner, ${def.timeLimit} s`;
    case 'drift':
      return `${def.targetPoints ?? def.bronze} Punkte in ${def.timeLimit} s`;
    case 'delivery':
      return `${def.destination?.name ?? 'Ziel'} in ${def.timeLimit} s, Ladung ab ${def.minCargo ?? 70} %`;
    case 'stunt':
      if (def.stuntMode === 'airshow') return `${def.requiredJumps ?? 3} saubere Sprünge, je ab ${(def.minFlightTime ?? 1).toFixed(1).replace('.', ',')} s Flugzeit`;
      if (def.stuntMode === 'container') return `Ohne Berührung über den Container, sauber landen, ab ${def.bronze} m`;
      return `Schanze, sauber landen, ab ${def.bronze} m`;
    case 'rennen':
      return `${def.laps ?? 2} Runden ${RACE_TRACK_LABEL[def.raceTrack ?? ''] ?? ''} · 3 Gegner`;
    case 'escape':
      return `Polizei auf Stufe 3, dann in ${def.timeLimit} s auf Stufe 0 – ohne Bust`;
    case 'courier':
      return `${def.checkpoints?.length ?? 4} Lieferpunkte in ${def.timeLimit} s; Lohn nach Restzeit`;
  }
}

export function bestText(def: MissionDef, entry: Progress['best'][string] | undefined): string | null {
  if (!entry) return null;
  if (def.type === 'drift') return entry.points !== undefined ? `Bestpunkte ${Math.round(entry.points).toLocaleString('de-DE')}` : null;
  if (def.type === 'stunt') {
    if (def.stuntMode === 'airshow') return entry.points !== undefined ? `Bestpunkte ${Math.round(entry.points).toLocaleString('de-DE')}` : null;
    return entry.distance !== undefined ? `Beste Weite ${entry.distance.toFixed(1).replace('.', ',')} m` : null;
  }
  if (def.type === 'rennen') {
    const parts: string[] = [];
    if (entry.place !== undefined) parts.push(`Bester Platz ${entry.place}`);
    if (entry.time !== undefined) parts.push(`Bestzeit ${entry.time.toFixed(2).replace('.', ',')} s`);
    return parts.length > 0 ? parts.join(' · ') : null;
  }
  return entry.time !== undefined ? `Bestzeit ${entry.time.toFixed(2).replace('.', ',')} s` : null;
}

function Stars({ count }: { count: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${count} von 3 Sternen`}>
      {[1, 2, 3].map((i) => (
        <Star
          key={i}
          className={`h-3.5 w-3.5 ${i <= count ? 'fill-amber-300 text-amber-300' : 'text-white/20'}`}
        />
      ))}
    </span>
  );
}

function medalLabel(medal: 'bronze' | 'silber' | 'gold' | undefined): string {
  if (medal === 'gold') return 'Gold';
  if (medal === 'silber') return 'Silber';
  if (medal === 'bronze') return 'Bronze';
  return 'Keine';
}

/** Auftrags-Menü: Liste mit Ziel, Belohnung, Stufe, Bestzeiten/Medaillen und Tages-Auftrag. */
export function VollgasMissions({
  progress,
  championship,
  onStartLeagueRace,
  challenge,
  dailyId,
  activeMissionId,
  previewMissionId,
  onClose,
  onNavigate,
  onStartNow,
  onAbort,
}: VollgasMissionsProps) {
  const stars = totalStars(progress);
  const list = MISSIONS;
  const dailyCandidate = getMission(dailyId);
  const daily = dailyCandidate && isMissionUnlocked(dailyCandidate, stars) ? dailyCandidate : null;
  const unlock = nextUnlock(stars);
  const unlockNames = unlock
    ? MISSIONS.filter((m) => m.requiredStars === unlock.requiredStars).map((m) => m.name).join(', ')
    : '';
  const [view, setView] = useState<'list' | 'best'>('list');
  const rank = reputationFor(stars);
  const today = dateKey(new Date());
  const challengeDef = dailyChallengeFor(today);
  const challengeStore = normalizeChallenge(challenge, today);
  const challengeDone = challengeStore.lastDoneDate === today;
  const challengeStep = challengeProgress(challengeDef, challengeStore, today);
  const challengeUnit = challengeDef.kind === 'clean-landings' ? 'saubere Landungen' : '';

  return (
    <div
      data-testid="vollgas-missions"
      className="absolute inset-0 z-[45] flex overflow-y-auto bg-[#05070a]/80 backdrop-blur-md"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      <section
        aria-label="Aufträge"
        className="m-auto w-full max-w-2xl rounded-3xl border border-white/12 bg-gradient-to-b from-[#15181e]/97 to-[#080a0d]/98 p-4 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200/85">
              <ClipboardList className="h-4 w-4" /> Aufträge
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold italic leading-none tracking-tight text-white sm:text-3xl">
              Geld, Ruhm, Bestzeiten
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {view === 'list' && (
              <button
                type="button"
                onClick={() => setView('best')}
                data-testid="vollgas-best-open"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-300/10 px-3 text-xs font-extrabold text-amber-100 hover:bg-amber-300/20"
              >
                <Trophy className="h-4 w-4" /> Bestenliste
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Aufträge schließen"
              data-testid="vollgas-missions-close"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/12 bg-white/[0.04] text-white/85 hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {view === 'best' ? (
          <VollgasBestenliste progress={progress} championship={championship} onBack={() => setView('list')} />
        ) : (
          <>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span
            data-testid="vollgas-missions-money"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-1.5 font-mono text-sm font-black text-amber-200"
          >
            {formatMoney(progress.money)}
          </span>
          <span
            data-testid="vollgas-missions-stars"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 font-mono text-sm font-black text-white"
          >
            <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" /> {stars} ★
          </span>
          {unlock ? (
            <span data-testid="vollgas-missions-next-unlock" className="text-[11px] font-semibold text-white/65">
              Nächste Freischaltung ab {unlock.requiredStars} ★ (noch {unlock.missing} ★): {unlockNames}
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-emerald-300/80">Alle Aufträge freigeschaltet</span>
          )}
        </div>

        {/* v1.24: Ruf-Level aus echten Sternen */}
        <div data-testid="vollgas-rank" className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white/45">Ruf</p>
            <p className="text-[11px] font-semibold text-white/65">
              <span data-testid="vollgas-rank-name" className="font-extrabold text-amber-100">{rank.name}</span>
              <span className="ml-1.5 font-mono">{stars} ★</span>
            </p>
          </div>
          <div
            data-testid="vollgas-rank-progress"
            role="progressbar"
            aria-valuemin={rank.minStars}
            aria-valuemax={rank.nextMinStars ?? rank.minStars}
            aria-valuenow={Math.min(stars, rank.nextMinStars ?? stars)}
            aria-label={`Fortschritt Ruf ${rank.name}`}
            className="mt-2 h-2 w-full overflow-hidden rounded-full border border-white/10 bg-black/35"
          >
            <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400 transition-[width]" style={{ width: `${Math.round(rank.progress * 100)}%` }} />
          </div>
          <p data-testid="vollgas-rank-next" className="mt-1.5 text-[11px] font-semibold text-white/55">
            {rank.nextMinStars !== null && rank.nextName
              ? `Noch ${rank.remaining} ★ bis ${rank.nextName} (ab ${rank.nextMinStars} ★)`
              : 'Höchste Stufe erreicht · alle Sterne zählen'}
          </p>
        </div>

        {/* v1.24: Tages-Challenge mit Serie */}
        <div
          data-testid="vollgas-challenge"
          data-done={challengeDone ? 'true' : 'false'}
          className={`mt-3 rounded-2xl border px-3 py-2.5 ${challengeDone ? 'border-emerald-300/45 bg-emerald-400/10' : 'border-sky-300/35 bg-sky-400/[0.07]'}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-sky-200/80">Tages-Challenge</p>
            <p data-testid="vollgas-challenge-streak" className="rounded-md border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[10px] font-extrabold text-amber-100">
              Serie: {challengeStore.streak} {challengeStore.streak === 1 ? 'Tag' : 'Tage'}
            </p>
          </div>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0">
              <p data-testid="vollgas-challenge-title" className="text-sm font-extrabold leading-tight text-white">{challengeDef.title}</p>
              <p data-testid="vollgas-challenge-desc" className="mt-0.5 text-[11px] leading-snug text-white/60">{challengeDef.description}</p>
            </div>
            <span data-testid="vollgas-challenge-reward" className="shrink-0 font-mono text-xs font-black text-amber-200">
              {challengeDone ? `Erledigt · +${formatMoney(challengeDef.reward)}` : `Bonus +${formatMoney(challengeDef.reward)}`}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold">
            <span data-testid="vollgas-challenge-progress" className="rounded-md border border-white/12 bg-black/25 px-1.5 py-0.5 font-mono text-white/80">
              {challengeDef.kind === 'clean-landings'
                ? `${challengeStep.current}/${challengeStep.target} ${challengeUnit}`
                : challengeDone ? 'Erledigt' : 'Offen'}
            </span>
            <span className="text-white/45">Serie reißt bei einem Tag Pause um.</span>
          </div>
        </div>

        {/* v1.27: Meisterschaften – drei eigene Kacheln mit Rennen, Tabelle und Titel */}
        <div data-testid="vollgas-leagues" className="mt-4">
          <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-0.5">
            <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-200/85">
              <Trophy className="h-4 w-4" /> Meisterschaften
            </p>
            <p className="text-[10px] font-semibold text-white/50">Je 3 Rennen · Punkte 10 / 7 / 5 / 3</p>
          </div>
          <div className="mt-2 space-y-2">
            {LEAGUE_IDS.map((leagueId) => {
              const def = LEAGUES[leagueId];
              const unlocked = leagueUnlocked(leagueId, stars);
              const league = leagueProgress(championship, leagueId);
              const standings = leagueStandings(leagueId, championship);
              const nextIndex = nextRaceIndex(leagueId, championship);
              return (
                <article
                  key={leagueId}
                  data-testid={`vollgas-league-${leagueId}`}
                  data-locked={unlocked ? 'false' : 'true'}
                  data-title={league.title ? 'true' : 'false'}
                  className={`rounded-2xl border p-3 ${unlocked ? 'border-amber-300/25 bg-white/[0.035]' : 'border-white/[0.07] bg-white/[0.015]'}`}
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="text-base font-extrabold leading-tight text-white">{def.name}</h3>
                    <span className="rounded-md border border-white/12 bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/70">
                      {def.trackName}
                    </span>
                    <span className="ml-auto font-mono text-xs font-black text-amber-200">+{formatMoney(def.prize)}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold text-white/55">
                    Meistertitel: {def.title} · {def.races.length} Rennen
                  </p>
                  {!unlocked ? (
                    <div
                      data-testid={`vollgas-league-${leagueId}-lock`}
                      className="mt-2 flex items-center gap-2 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] px-3 py-2 text-xs font-extrabold text-amber-100"
                    >
                      <Lock className="h-4 w-4 shrink-0" /> {leagueLockText(leagueId, stars)}
                    </div>
                  ) : (
                    <>
                      <div className="mt-2 space-y-1.5">
                        {def.races.map((race, raceIndex) => {
                          const rec = league.races[raceIndex];
                          const isNext = !rec && raceIndex === nextIndex;
                          return (
                            <div
                              key={race.index}
                              data-testid={`vollgas-league-${leagueId}-race-${raceIndex}`}
                              data-state={rec ? 'done' : isNext ? 'next' : 'locked'}
                              className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border px-2.5 py-2 text-[11px] ${
                                rec ? 'border-white/8 bg-black/20' : isNext ? 'border-amber-300/40 bg-amber-300/[0.07]' : 'border-white/[0.06] bg-black/10'
                              }`}
                            >
                              <span className="min-w-0 flex-1 basis-[45%]">
                                <span className="block truncate text-xs font-extrabold text-white">
                                  Rennen {raceIndex + 1} · {race.name}
                                </span>
                                <span className="block text-[10px] font-semibold text-white/45">
                                  {race.laps} {race.laps === 1 ? 'Runde' : 'Runden'} · {race.level}
                                </span>
                              </span>
                              {rec ? (
                                <span data-testid={`vollgas-league-${leagueId}-race-${raceIndex}-result`} className="shrink-0 font-mono text-[10px] font-bold text-emerald-200">
                                  {rec.place}. Platz · +{rec.points} P · {rec.time.toFixed(2).replace('.', ',')} s
                                </span>
                              ) : isNext ? (
                                <button
                                  type="button"
                                  onClick={() => onStartLeagueRace(leagueId, raceIndex)}
                                  data-testid={`vollgas-league-${leagueId}-race-${raceIndex}-start`}
                                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-3 text-xs font-extrabold text-[#1a1206] hover:from-amber-200 hover:to-orange-300"
                                >
                                  <Play className="h-4 w-4" /> Starten
                                </button>
                              ) : (
                                <span data-testid={`vollgas-league-${leagueId}-race-${raceIndex}-locked`} className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold text-white/40">
                                  <Lock className="h-3 w-3" /> Zuerst Rennen {raceIndex} fahren
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div data-testid={`vollgas-league-${leagueId}-table`} className="mt-2 overflow-hidden rounded-xl border border-white/10 bg-black/25">
                        <div className="flex items-center justify-between border-b border-white/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.14em] text-white/45">
                          <span>Gesamtwertung</span>
                          <span>Punkte</span>
                        </div>
                        {standings.map((row) => (
                          <div
                            key={row.key}
                            data-testid={`vollgas-league-${leagueId}-row-${row.key}`}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs ${row.isPlayer ? 'bg-amber-300/10 font-extrabold text-amber-100' : 'text-white/75'}`}
                          >
                            <span className="min-w-0 truncate">
                              <span className="mr-1.5 font-mono text-[10px] text-white/45">{row.place}.</span>
                              {row.name}
                              <span className="ml-1.5 font-mono text-[9px] text-white/35">
                                ({row.racePoints.map((p, i) => (league.races[i] ? p : '–')).join(' · ')})
                              </span>
                            </span>
                            <span className="shrink-0 font-mono font-black">{row.points} P</span>
                          </div>
                        ))}
                      </div>
                      {league.title && (
                        <div data-testid={`vollgas-league-${leagueId}-title`} className="mt-2 flex items-center gap-2 rounded-xl border border-amber-300/45 bg-amber-300/10 px-3 py-2 text-xs font-extrabold text-amber-100">
                          <Trophy className="h-4 w-4 shrink-0 text-amber-300" /> Meistertitel: {def.title} · +{formatMoney(def.prize)} erhalten
                        </div>
                      )}
                      {league.races.every((r) => r !== null) && !league.title && (
                        <p data-testid={`vollgas-league-${leagueId}-no-title`} className="mt-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-[11px] font-semibold text-white/60">
                          Liga beendet · kein Meistertitel. Die Gesamtwertung steht in der Tabelle.
                        </p>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        </div>

        {daily && (
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-amber-300/40 bg-gradient-to-r from-amber-400/15 to-transparent px-3 py-2">
            <CalendarDays className="h-5 w-5 shrink-0 text-amber-300" />
            <div className="min-w-0 text-xs leading-snug">
              <p className="font-extrabold text-amber-100">
                Tages-Auftrag: {daily.name}
                <span className="ml-1.5 rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#1a1206]">zahlt doppelt</span>
              </p>
              <p className="text-white/60">
                {MISSION_TYPE_LABEL[daily.type]} · {daily.reward * 2} € statt {daily.reward} € · jeden Tag ein anderer
              </p>
            </div>
          </div>
        )}

        <div className="mt-3 space-y-2">
          {list.map((def) => {
            const entry = progress.best[def.id];
            const locked = !isMissionUnlocked(def, stars);
            const isDaily = !locked && def.id === dailyId;
            const isActive = !locked && def.id === activeMissionId;
            const isPreview = !locked && def.id === previewMissionId;
            const reward = isDaily ? def.reward * 2 : def.reward;
            const best = bestText(def, entry);
            return (
              <article
                key={def.id}
                data-testid={`vollgas-mission-${def.id}`}
                data-locked={locked ? 'true' : 'false'}
                className={`rounded-2xl border p-3 transition-colors ${
                  locked
                    ? 'border-white/[0.06] bg-white/[0.015] opacity-55 grayscale'
                    : isActive
                      ? 'border-amber-300/70 bg-amber-400/10'
                      : isPreview
                        ? 'border-emerald-300/60 bg-emerald-400/[0.07]'
                        : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-md border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${LEVEL_STYLE[def.level]}`}>
                    {def.level}
                  </span>
                  <span className="rounded-md border border-white/12 bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/70">
                    {MISSION_TYPE_LABEL[def.type]}
                  </span>
                  {locked && (
                    <span
                      data-testid={`vollgas-mission-${def.id}-lock`}
                      className="rounded-md border border-amber-200/40 bg-amber-300/10 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-200"
                    >
                      ab {def.requiredStars} ★
                    </span>
                  )}
                  {isDaily && (
                    <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#1a1206]">
                      Tages-Auftrag ×2
                    </span>
                  )}
                  {isActive && (
                    <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#1a1206]">
                      Läuft
                    </span>
                  )}
                  {isPreview && !isActive && (
                    <span className="rounded-md bg-emerald-300 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#06251a]">
                      Anvisiert
                    </span>
                  )}
                  <span className="ml-auto inline-flex items-center gap-1 font-mono text-sm font-black text-amber-200">
                    {reward} €
                  </span>
                </div>

                <h3 className="mt-1.5 text-base font-extrabold leading-tight text-white">{def.name}</h3>
                <p className="mt-0.5 text-[12px] leading-snug text-white/65">{def.brief}</p>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1 text-white/75">
                    <Flag className="h-3.5 w-3.5 text-amber-300" /> {goalText(def)}
                  </span>
                  <span data-testid={`vollgas-mission-${def.id}-best`} className="inline-flex items-center gap-1.5 text-white/70">
                    {best ? (
                      <>
                        <Timer className="h-3.5 w-3.5 text-sky-300" />
                        <span className="font-mono">{best}</span>
                        <Stars count={entry?.stars ?? 0} />
                        <span className="inline-flex items-center gap-1 text-amber-200/90">
                          <Trophy className="h-3.5 w-3.5" /> {medalLabel(entry?.medal)}
                        </span>
                      </>
                    ) : (
                      <span className="text-white/40">Noch kein Rekord</span>
                    )}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {locked ? (
                    <div
                      data-testid={`vollgas-mission-${def.id}-locked-note`}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs font-extrabold text-white/55"
                    >
                      Gesperrt · ab {def.requiredStars} ★
                    </div>
                  ) : isActive ? (
                    <button
                      type="button"
                      onClick={() => onAbort(def.id)}
                      data-testid={`vollgas-mission-${def.id}-abort`}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300/50 bg-rose-400/15 px-3 text-xs font-extrabold text-rose-100 hover:bg-rose-400/25 sm:flex-none"
                    >
                      <X className="h-4 w-4" /> Abbrechen
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onNavigate(def.id)}
                        data-testid={`vollgas-mission-${def.id}-go`}
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 text-xs font-extrabold text-white/90 hover:bg-white/[0.1]"
                      >
                        <Navigation className="h-4 w-4 text-emerald-300" /> Hinfahren
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartNow(def.id)}
                        data-testid={`vollgas-mission-${def.id}-start`}
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 px-3 text-xs font-extrabold text-[#1a1206] hover:from-amber-200 hover:to-orange-300"
                      >
                        <Play className="h-4 w-4" /> Sofort starten
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-snug text-white/50">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
          „Hinfahren“ markiert den Startpunkt mit einem Pfeil auf der Straße. Bist du dort, beginnt der Auftrag.
          „Sofort starten“ setzt dich direkt an den Start. Abbrechen geht jederzeit über die Auftragsliste oder das HUD.
        </p>
          </>
        )}
      </section>
    </div>
  );
}
