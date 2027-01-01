import { useMemo, useState } from 'react';
import { ArrowLeft, Star, Trophy } from 'lucide-react';
import { MISSIONS, formatMoney, type BestEntry, type MissionDef, type MissionType, type Progress } from '../sim/missions.ts';
import {
  LEAGUES,
  LEAGUE_IDS,
  leagueProgress,
  leagueStandings,
  type ChampionshipStore,
} from '../sim/championship.ts';

const TYPE_LABEL: Record<MissionType, string> = {
  race: 'Zeitrennen',
  duel: 'Duell',
  drift: 'Drift',
  delivery: 'Lieferung',
  stunt: 'Stuntpark',
  rennen: 'Rennen',
  escape: 'Fluchtfahrt',
  courier: 'Kurier',
};

interface VollgasBestenlisteProps {
  progress: Progress;
  championship: ChampionshipStore;
  onBack: () => void;
}

type SortKey = 'stars' | 'time' | 'points' | 'name';

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: 'stars', label: 'Sterne' },
  { key: 'time', label: 'Zeit' },
  { key: 'points', label: 'Punkte' },
  { key: 'name', label: 'Name' },
];

function timeText(entry: BestEntry | undefined): string {
  if (!entry) return '—';
  if (entry.time !== undefined) return `${entry.time.toFixed(2).replace('.', ',')} s`;
  if (entry.place !== undefined && entry.time === undefined) return `Platz ${entry.place}`;
  return '—';
}

function pointsText(def: MissionDef, entry: BestEntry | undefined): string {
  if (!entry) return '—';
  if (def.type === 'drift' || (def.type === 'stunt' && def.stuntMode === 'airshow')) {
    return entry.points !== undefined ? `${Math.round(entry.points).toLocaleString('de-DE')} P` : '—';
  }
  if (def.type === 'stunt') {
    return entry.distance !== undefined ? `${entry.distance.toFixed(1).replace('.', ',')} m` : '—';
  }
  return '—';
}

function valueText(def: MissionDef, entry: BestEntry | undefined): string {
  if (!entry) return 'Noch kein Eintrag';
  if (def.type === 'drift' || (def.type === 'stunt' && def.stuntMode === 'airshow')) return `Bestpunkte ${pointsText(def, entry)}`;
  if (def.type === 'stunt') return `Beste Weite ${pointsText(def, entry)}`;
  if (def.type === 'rennen') {
    const parts: string[] = [];
    if (entry.place !== undefined) parts.push(`Bester Platz ${entry.place}.`);
    if (entry.time !== undefined) parts.push(`${entry.time.toFixed(2).replace('.', ',')} s`);
    return parts.length > 0 ? parts.join(' · ') : 'Noch kein Eintrag';
  }
  if (entry.time !== undefined) return `Bestzeit ${entry.time.toFixed(2).replace('.', ',')} s`;
  return 'Noch kein Eintrag';
}

function sortNumber(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** v1.24: Bestenliste aller Aufträge, sortierbar, scrollbar, schmal genug für 360 px. */
export function VollgasBestenliste({ progress, championship, onBack }: VollgasBestenlisteProps) {
  const [sort, setSort] = useState<SortKey>('stars');
  const rows = useMemo(() => {
    const list = MISSIONS.map((def) => {
      const entry = progress.best[def.id];
      return { def, entry, stars: entry?.stars ?? 0 };
    });
    list.sort((a, b) => {
      if (sort === 'name') return a.def.name.localeCompare(b.def.name, 'de');
      if (sort === 'stars') {
        return b.stars - a.stars || a.def.name.localeCompare(b.def.name, 'de');
      }
      if (sort === 'time') {
        const at = sortNumber(a.entry?.time, Number.POSITIVE_INFINITY);
        const bt = sortNumber(b.entry?.time, Number.POSITIVE_INFINITY);
        return at - bt || b.stars - a.stars || a.def.name.localeCompare(b.def.name, 'de');
      }
      const ap = sortNumber(a.def.type === 'stunt' && a.def.stuntMode !== 'airshow' ? a.entry?.distance : a.entry?.points, Number.NEGATIVE_INFINITY);
      const bp = sortNumber(b.def.type === 'stunt' && b.def.stuntMode !== 'airshow' ? b.entry?.distance : b.entry?.points, Number.NEGATIVE_INFINITY);
      return bp - ap || b.stars - a.stars || a.def.name.localeCompare(b.def.name, 'de');
    });
    return list;
  }, [progress, sort]);

  const totalStars = rows.reduce((sum, row) => sum + row.stars, 0);
  const withRecord = rows.filter((row) => row.entry).length;
  // v1.27: Meistertitel und Ligen-Wertungen als eigene Einträge in der Bestenliste.
  const leagueRows = LEAGUE_IDS.map((id) => {
    const def = LEAGUES[id];
    const league = leagueProgress(championship, id);
    const standings = leagueStandings(id, championship);
    return { id, def, league, standings };
  }).filter((row) => row.league.races.some((r) => r !== null) || row.league.title);
  const titleCount = leagueRows.filter((row) => row.league.title).length;

  return (
    <div data-testid="vollgas-best-view" className="mt-3 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200/85">
            <Trophy className="h-4 w-4" /> Bestenliste
          </p>
          <h3 className="mt-1 font-display text-xl font-extrabold italic leading-tight text-white">Alle {MISSIONS.length} Aufträge</h3>
          <p data-testid="vollgas-best-summary" className="mt-0.5 text-[11px] font-semibold text-white/60">
            {withRecord} mit Bestwert · {totalStars} ★ gesamt · {formatMoney(progress.money)} auf dem Konto
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          data-testid="vollgas-best-back"
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 text-xs font-extrabold text-white/90 hover:bg-white/[0.1]"
        >
          <ArrowLeft className="h-4 w-4" /> Aufträge
        </button>
      </div>

      <div data-testid="vollgas-best-leagues" className="mt-3 min-w-0 rounded-2xl border border-amber-300/25 bg-amber-300/[0.05] p-2">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-1">
          <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-amber-200/85">
            <Trophy className="h-3.5 w-3.5" /> Meisterschaften
          </p>
          <p data-testid="vollgas-best-titles" className="font-mono text-[10px] font-bold text-amber-100">
            {titleCount} {titleCount === 1 ? 'Meistertitel' : 'Meistertitel'}
          </p>
        </div>
        {leagueRows.length === 0 ? (
          <p className="mt-1 px-1 text-[11px] font-semibold text-white/50">Noch keine Liga beendet – starte im Auftrags-Menü eine Meisterschaft.</p>
        ) : (
          <ol className="mt-1.5 min-w-0 space-y-1.5">
            {leagueRows.map(({ id, def, league, standings }) => {
              const player = standings.find((s) => s.isPlayer);
              return (
                <li
                  key={id}
                  data-testid={`vollgas-best-league-${id}`}
                  data-title={league.title ? 'true' : 'false'}
                  className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-white/8 bg-white/[0.03] px-2.5 py-2 text-[11px]"
                >
                  <span className="min-w-0 flex-1 basis-[42%]">
                    <span className="block truncate text-[13px] font-extrabold leading-tight text-white">{def.name}</span>
                    <span className="mt-0.5 block text-[10px] font-semibold text-white/45">
                      {league.races.filter((r) => r !== null).length}/3 Rennen · {player?.points ?? 0} Punkte
                      {player ? ` · Platz ${player.place}` : ''}
                    </span>
                  </span>
                  {league.title ? (
                    <span data-testid={`vollgas-best-league-${id}-title`} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300/45 bg-amber-300/15 px-1.5 py-0.5 text-[10px] font-black text-amber-100">
                      <Trophy className="h-3 w-3" /> Meistertitel: {def.title}
                    </span>
                  ) : (
                    <span data-testid={`vollgas-best-league-${id}-title`} className="shrink-0 rounded-md border border-white/12 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-bold text-white/60">
                      {league.races.every((r) => r !== null) ? 'Liga beendet' : `Rennen ${league.races.filter((r) => r !== null).length + 1}/3 offen`}
                    </span>
                  )}
                  <span data-testid={`vollgas-best-league-${id}-points`} className="min-w-0 basis-full break-words font-mono text-[10px] font-semibold text-white/65 sm:ml-auto sm:basis-auto sm:text-right">
                    {league.races.map((r, i) => (r ? `R${i + 1}: ${r.place}. · +${r.points} P` : `R${i + 1}: offen`)).join(' · ')}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Sortierung">
        <span className="text-[10px] font-black uppercase tracking-[0.16em] text-white/45">Sortieren</span>
        {SORTS.map((s) => (
          <button
            key={s.key}
            type="button"
            data-testid={`vollgas-best-sort-${s.key}`}
            aria-pressed={sort === s.key}
            onClick={() => setSort(s.key)}
            className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-extrabold ${
              sort === s.key
                ? 'border-amber-300/70 bg-amber-300/20 text-amber-100'
                : 'border-white/12 bg-white/[0.04] text-white/70'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div
        data-testid="vollgas-best-scroll"
        className="vg-scroll mt-2 max-h-[50vh] min-w-0 overflow-y-auto overflow-x-hidden rounded-2xl border border-white/10 bg-black/20 p-1.5 sm:max-h-[56vh]"
      >
        <ol data-testid="vollgas-best-list" className="min-w-0 space-y-1.5">
          {rows.map((row, index) => {
            const { def, entry, stars } = row;
            const racePlace = def.type === 'rennen' && entry?.place !== undefined ? `Platz ${entry.place}` : null;
            return (
              <li
                key={def.id}
                data-testid={`vollgas-best-${def.id}`}
                className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-white/8 bg-white/[0.03] px-2.5 py-2 text-[11px]"
              >
                <span data-testid={`vollgas-best-rank-${def.id}`} className="w-7 shrink-0 font-mono text-xs font-black text-amber-200/90">
                  #{index + 1}
                </span>
                <span className="min-w-0 flex-1 basis-[42%]">
                  <span className="block truncate text-[13px] font-extrabold leading-tight text-white">{def.name}</span>
                  <span className="mt-0.5 block text-[10px] font-semibold text-white/45">
                    {TYPE_LABEL[def.type]}{def.level ? ` · ${def.level}` : ''}
                  </span>
                </span>
                <span data-testid={`vollgas-best-stars-${def.id}`} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300/25 bg-amber-300/10 px-1.5 py-0.5 font-mono font-black text-amber-200">
                  <Star className="h-3 w-3 fill-amber-300 text-amber-300" /> {stars}/3
                </span>
                <span data-testid={`vollgas-best-value-${def.id}`} className="min-w-0 basis-full break-words font-mono text-[11px] font-semibold text-white/75 sm:ml-auto sm:basis-auto sm:text-right">
                  {valueText(def, entry)}
                </span>
                {racePlace && (
                  <span data-testid={`vollgas-best-place-${def.id}`} className="shrink-0 rounded-md border border-sky-300/25 bg-sky-300/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200">
                    {racePlace}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      <p className="mt-2 text-[10px] leading-snug text-white/45">
        Platz {`#1`} ist die aktuelle Sortierung. „Bester Platz“ und Bestzeit kommen aus deinen Rennen; Sterne zählen nur aus echten Aufträgen.
      </p>
    </div>
  );
}
